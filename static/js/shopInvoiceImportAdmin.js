/**
 * Finance tab: supplier invoice PDF import → editable preview → stock import session.
 */
(function (global) {
  const MISTRAL_KEY_STORAGE = 'dicebastion_mistral_api_key';
  const DEFAULT_MULTIPLIER = 1.3;

  let rows = [];
  let productByEan = {};
  let productList = [];
  let nextRowId = 0;
  let busy = false;
  let invoiceCurrency = 'GBP';

  function isForeignInvoice() {
    return invoiceCurrency && String(invoiceCurrency).toUpperCase() !== 'GBP';
  }

  function normalizeInvoiceCurrencyCode(raw) {
    const c = String(raw || 'GBP').trim().toUpperCase();
    return /^[A-Z]{3}$/.test(c) ? c : 'GBP';
  }

  function foreignMinorFromUnitNet(unitNet) {
    const u = parseEuAmount(unitNet);
    if (u == null) return null;
    return Math.round(u * 100);
  }

  function rowForeignMinor(r) {
    if (r.unit_foreign_minor != null && Number.isFinite(Number(r.unit_foreign_minor))) {
      return Math.round(Number(r.unit_foreign_minor));
    }
    return foreignMinorFromUnitNet(r.unit_net);
  }

  function syncRowCostFields(r) {
    if (isForeignInvoice()) {
      r.unit_foreign_minor = rowForeignMinor(r);
      r.unit_cost_pence = null;
    } else {
      r.unit_foreign_minor = null;
      r.unit_cost_pence = unitCostPence(r.unit_net);
    }
  }

  function settlementGbpPenceFromDom() {
    const node = el('invoice-import-settlement-gbp');
    if (!node) return null;
    const p = parseFloat(node.value);
    if (!Number.isFinite(p) || p <= 0) return null;
    return Math.round(p * 100);
  }

  function updateSettlementFieldVisibility() {
    const wrap = el('invoice-import-settlement-wrap');
    if (wrap) wrap.style.display = isForeignInvoice() ? '' : 'none';
  }

  function foreignGoodsTotalMinor(lines) {
    return lines.reduce(function (sum, r) {
      const fm = rowForeignMinor(r);
      const q = parseInt(r.quantity, 10) || 0;
      if (fm == null || q <= 0) return sum;
      return sum + fm * q;
    }, 0);
  }

  function costColumnLabel() {
    return isForeignInvoice() ? ('Cost (' + invoiceCurrency + ')') : 'Cost ea';
  }

  function formatForeignMajor(minor) {
    if (minor == null) return '';
    return (Number(minor) / 100).toFixed(2);
  }

  function el(id) {
    return document.getElementById(id);
  }

  function esc(s) {
    return window.utils.escapeHtml(s);
  }

  function parseEuAmount(raw) {
    if (raw == null || raw === '') return null;
    let s = String(raw).trim().replace(/\u00a0/g, ' ').replace(/€/g, '').trim();
    if (!s) return null;
    if (s.includes(',') && s.includes('.')) s = s.replace(/\./g, '').replace(',', '.');
    else if (s.includes(',')) s = s.replace(',', '.');
    const n = parseFloat(s);
    return Number.isFinite(n) ? n : null;
  }

  function retailPricePence(unitNet, multiplier) {
    const m = Number(multiplier);
    if (!Number.isFinite(m) || m <= 0) return null;
    const u = parseEuAmount(unitNet);
    if (u == null) return null;
    return Math.ceil(u * m) * 100;
  }

  function unitCostPence(unitNet) {
    const u = parseEuAmount(unitNet);
    if (u == null) return null;
    return Math.round(u * 100);
  }

  function normalizeEan(e) {
    return String(e || '').replace(/\D/g, '');
  }

  /** Sets a row's EAN and re-matches it to a product already in the shop with that EAN. */
  function setRowEan(row, raw, byEan) {
    const ean = normalizeEan(raw);
    if (ean === normalizeEan(row.ean)) return;
    row.ean = ean;
    const catalog = byEan || productByEan;
    const existing = ean ? catalog[ean] : null;
    row.existing_listed = !!(existing && (existing.catalog_status || 'listed') === 'listed' && Number(existing.is_active) === 1);
    row.existing_product_id = existing ? existing.id : null;
    row.override_listing = false;
    if (ean && ean.length !== 8 && ean.length < 12) {
      row.notes = ['EAN ' + ean + ' looks too short; barcodes have 8, 12, 13 or 14 digits'];
    } else if (existing) {
      row.notes = ['EAN matches ' + existing.name + ' in the shop'];
    } else {
      row.notes = [];
    }
  }

  async function api(path, options) {
    return window.utils.adminFetchJson(path, options || {});
  }

  async function apiNdjson(path, options, onProgress) {
    const base = window.utils.getApiBase();
    const token = window.sessionToken || localStorage.getItem('admin_session') || '';
    const timeoutMs = Number(options.timeoutMs) || 0;
    const controller = timeoutMs > 0 ? new AbortController() : null;
    const timer = controller ? setTimeout(function () { controller.abort(); }, timeoutMs) : null;
    let res;
    try {
      res = await fetch(base + path, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/x-ndjson',
          'X-Session-Token': token
        },
        body: options.body,
        signal: controller ? controller.signal : undefined
      });
    } catch (e) {
      if (timer) clearTimeout(timer);
      if (e && e.name === 'AbortError') {
        throw new Error('The server did not respond in time. Enrichment was stopped so the page would not stay waiting.');
      }
      throw e;
    }
    const contentType = String(res.headers.get('content-type') || '');
    if (contentType.indexOf('ndjson') === -1) {
      if (timer) clearTimeout(timer);
      const data = await res.json().catch(function () { return {}; });
      if (!res.ok) throw new Error(data.message || data.error || res.statusText || 'Request failed');
      return data;
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    let result = null;
    try {
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        buf += decoder.decode(chunk.value, { stream: true });
        let nl = buf.indexOf('\n');
        while (nl >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          nl = buf.indexOf('\n');
          if (!line) continue;
          let event;
          try { event = JSON.parse(line); } catch (parseErr) { continue; }
          if (event.type === 'progress') {
            if (onProgress) onProgress(event.message || '');
          } else if (event.type === 'result') {
            result = event.data;
          } else if (event.type === 'error') {
            throw new Error(event.message || event.error || 'Enrichment failed');
          }
        }
      }
    } finally {
      if (timer) clearTimeout(timer);
    }
    if (!result) throw new Error('Enrichment ended without a result.');
    return result;
  }

  function readFileAsDataUrl(file) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(new Error('Could not read file.')); };
      reader.readAsDataURL(file);
    });
  }

  function effectiveDisposition(r) {
    if (!r) return 'shop';
    if (r.disposition === 'split_child') return r.child_disposition || 'shop';
    return r.disposition || 'shop';
  }

  function isShopLine(r) {
    const d = effectiveDisposition(r);
    return d === 'shop';
  }

  function isEventLine(r) {
    return effectiveDisposition(r) === 'event_write_off';
  }

  /** Optional normalisation for display only; harmonised batches use Family # only. */
  function productVariantFamilyKey(row) {
    return String(row && row.name || '').trim().slice(0, 160);
  }

  function familyHintForSet(setRows) {
    const fam = setRows.length ? parseProductFamily(setRows[0].product_family) : null;
    if (fam != null) {
      return 'Product family identifier ' + fam + ' (' + setRows.length + ' lines, one harmonised listing set)';
    }
    return truncateLabel(setRows[0] && setRows[0].name, 120);
  }

  /** The distributor bundle a family was split from, when every row shares one parent. */
  function bundleForSet(setRows) {
    if (!setRows || !setRows.length) return null;
    const parentId = setRows[0].parent_id;
    if (parentId == null) return null;
    if (!setRows.every(function (r) { return r.parent_id === parentId; })) return null;
    const parent = rowById(parentId);
    if (!parent) return null;
    return { name: parent.name || '', ean: parent.ean || null, sku: parent.sku || '' };
  }

  function setUsesExplicitProductFamily(setRows) {
    return (setRows || []).some(function (r) { return parseProductFamily(r.product_family) != null; });
  }

  function familyLineResultForRow(row, data) {
    const resultByEan = {};
    const byName = {};
    (data.lines || []).forEach(function (line) {
      const e = normalizeEan(line.ean);
      if (e) resultByEan[e] = line;
      const nk = String(line.name || '').trim().toLowerCase();
      if (nk) byName[nk] = line;
    });
    const e = normalizeEan(row.ean);
    if (e && resultByEan[e]) return resultByEan[e];
    const rowKey = String(row.name || '').trim().toLowerCase();
    if (rowKey && byName[rowKey]) return byName[rowKey];
    return null;
  }

  function parseProductFamily(raw) {
    if (raw == null || raw === '') return null;
    const n = parseInt(String(raw).trim(), 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  }

  function maxProductFamilyId() {
    let max = 0;
    rows.forEach(function (r) {
      const n = parseProductFamily(r.product_family);
      if (n != null && n > max) max = n;
    });
    return max;
  }

  function nextProductFamilyId() {
    return maxProductFamilyId() + 1;
  }

  function rowShowsCategoryPicker(r) {
    return isShopLine(r) || (r && r.disposition === 'split_parent');
  }

  var FAMILY_ENRICHMENT_MAX_LINES = 48;

  function pushFamilySetChunks(sets, group, familyNumber) {
    if (group.length < 2) {
      group.forEach(function (r) {
        sets.push({ setId: 'single-' + r.id, mode: 'single', rows: [r] });
      });
      return;
    }
    var hint = familyHintForSet(group);
    var partCount = Math.ceil(group.length / FAMILY_ENRICHMENT_MAX_LINES);
    for (var i = 0; i < group.length; i += FAMILY_ENRICHMENT_MAX_LINES) {
      var part = Math.floor(i / FAMILY_ENRICHMENT_MAX_LINES) + 1;
      var chunk = group.slice(i, i + FAMILY_ENRICHMENT_MAX_LINES);
      sets.push({
        setId: 'pf-' + familyNumber + (partCount > 1 ? '-part-' + part : ''),
        mode: 'family',
        rows: chunk,
        familyNumber: familyNumber,
        part: part,
        partCount: partCount,
        familyHint: hint
      });
    }
  }

  function syncEnrichFlagForRow(row) {
    if (!row) return;
    if (!rowCanOfferEnrichment(row)) row.enrich = false;
  }

  function defaultEnrichForNewRow(row) {
    row.enrich = rowCanOfferEnrichment(row);
  }

  function buildListingSets(targets) {
    const sets = [];
    const byFamilyNum = {};
    const byExplicit = {};
    const noFamily = [];
    targets.forEach(function (r) {
      const fam = parseProductFamily(r.product_family);
      if (fam != null) {
        if (!byFamilyNum[fam]) byFamilyNum[fam] = [];
        byFamilyNum[fam].push(r);
      } else if (r.listing_set_id) {
        if (!byExplicit[r.listing_set_id]) byExplicit[r.listing_set_id] = [];
        byExplicit[r.listing_set_id].push(r);
      } else {
        noFamily.push(r);
      }
    });
    Object.keys(byFamilyNum).sort(function (a, b) { return Number(a) - Number(b); }).forEach(function (num) {
      pushFamilySetChunks(sets, byFamilyNum[num], num);
    });
    Object.keys(byExplicit).forEach(function (sid) {
      pushFamilySetChunks(sets, byExplicit[sid], sid);
    });
    noFamily.forEach(function (r) {
      sets.push({ setId: 'single-' + r.id, mode: 'single', rows: [r] });
    });
    return sets;
  }

  function describeEnrichPlan(sets) {
    let familySets = 0;
    let singleSets = 0;
    let familyLines = 0;
    sets.forEach(function (s) {
      if (s.mode === 'family') {
        familySets += 1;
        familyLines += s.rows.length;
      } else {
        singleSets += 1;
      }
    });
    return { familySets: familySets, singleSets: singleSets, familyLines: familyLines };
  }

  function appendEnrichPlanLog(sets) {
    const plan = describeEnrichPlan(sets);
    appendLog(
      'Plan: ' + plan.familySets + ' harmonised batch(es) (' + plan.familyLines + ' lines), ' +
      plan.singleSets + ' individual line(s).'
    );
    if (plan.singleSets > 0 && plan.familySets === 0) {
      appendLog(
        'No harmonised batches — enter the same Family # on lines that should share copy and images, then Enrich selected again.'
      );
    }
    sets.forEach(function (s, idx) {
      if (s.mode === 'family') {
        var names = s.rows.map(function (r) { return truncateLabel(r.name, 48); });
        var shown = names.slice(0, 8).join('; ');
        var more = names.length > 8 ? ' (+' + (names.length - 8) + ' more)' : '';
        var title = 'Family #' + s.familyNumber + ' · ' + s.rows.length + ' lines';
        if (s.partCount > 1) {
          title += ' · part ' + s.part + ' of ' + s.partCount;
        }
        appendLog('  Batch ' + (idx + 1) + ': ' + title);
        appendLog('    ' + shown + more);
        if (s.partCount > 1 && s.part === 1) {
          appendLog(
            '    This Family # has more than ' + FAMILY_ENRICHMENT_MAX_LINES +
            ' lines, so it is sent as separate parts. Lines that should stay together need the same Family # and a smaller group.'
          );
        }
      } else {
        appendLog('  Batch ' + (idx + 1) + ': single line · ' + truncateLabel(s.rows[0].name, 72));
      }
    });
  }

  function enrichSetPreviewLabel(sets) {
    return sets.map(function (s) {
      if (s.mode === 'family') {
        const pfMatch = String(s.setId || '').match(/^pf-(\d+)/);
        if (pfMatch) {
          return 'Family #' + pfMatch[1] + ' (' + s.rows.length + ' lines, harmonised)';
        }
        return 'Auto family (' + s.rows.length + ' lines, harmonised)';
      }
      return 'Single: ' + truncateLabel(s.rows[0].name, 36);
    }).join('; ');
  }

  function assignProductFamilyToSelected() {
    const picked = rows.filter(function (r) {
      return r.enrich && rowCanOfferEnrichment(r);
    });
    if (picked.length < 2) {
      setStatus('Tick Enrich on at least 2 shop lines to assign one product family.', 'warn');
      return;
    }
    const familyId = nextProductFamilyId();
    picked.forEach(function (r) {
      r.product_family = familyId;
      r.listing_set_id = null;
    });
    setStatus('Assigned family #' + familyId + ' to ' + picked.length + ' lines. Run Enrich selected once.', 'ok');
    renderPreview();
  }

  function clearProductFamilyForRow(id) {
    const row = rowById(id);
    if (!row) return;
    row.product_family = null;
    renderPreview();
  }

  function applyFamilyLineToRow(row, lineData, meta) {
    if (lineData.error) {
      row.notes = ['Family enrich: ' + lineData.error];
      return false;
    }
    if (lineData.display_name) row.name = String(lineData.display_name).trim().slice(0, 200);
    row.summary = lineData.summary || '';
    row.description = lineData.description || '';
    if (lineData.image_url) {
      row.source_image_url = lineData.image_url;
      row.source_image_confidence = lineData.confidence != null ? Number(lineData.confidence) : null;
      row.source_product_verified = lineData.product_verified === true;
    }
    row.notes = ['Listing enriched (harmonised family set)'];
    if (lineData.image_url) {
      row.notes[0] += '; image from ' + imageSourceLabel(lineData.image_source, true);
      if (lineData.image_vision === 'match') row.notes[0] += ' (visually confirmed)';
      else if (lineData.image_vision === 'no_match') row.notes[0] += ' (vision could not confirm this product)';
    }
    return true;
  }

  const IMAGE_SOURCE_LABELS = {
    isbn_cover: 'book cover by EAN (Open Library)',
    code_page: 'page showing this EAN or item no.',
    mistral_url: 'image URL from search results',
    source_page: 'cited product page',
    cited_page: 'cited page with this barcode',
    range_link: 'variant page linked from range page',
    pattern_lookup: 'variant page on the family image site',
    search_result: 'search result thumbnail',
    shop_catalogue: 'manufacturer shop catalogue'
  };

  function imageSourceLabel(source, hasImage) {
    if (!hasImage) return 'MISSING';
    return IMAGE_SOURCE_LABELS[source] || source || 'yes';
  }

  function logFamilyEnrichReport(set, data, ok, setRows) {
    const dbg = data && data.debug ? data.debug : null;
    logProgress('[invoice-import] family set finished', {
      set_id: set.setId,
      lines: setRows.length,
      ok: ok,
      web_searches: dbg && dbg.web_searches,
      cited_pages: dbg && dbg.cited_pages,
      images_ok: dbg && dbg.images_ok,
      images_ms: dbg && dbg.images_ms,
      line_details: dbg && dbg.lines,
      copy_claims: dbg && dbg.copy_claims,
      vision_checks: dbg && dbg.vision_checks
    });
    if (dbg) {
      appendLog(
        'Family summary: ' + (dbg.web_searches != null ? dbg.web_searches : '?') + ' web search(es), ' +
        (dbg.cited_pages != null ? dbg.cited_pages : '?') + ' search result(s), ' +
        (dbg.lines_catalogue != null ? dbg.lines_catalogue + ' from shop catalogue, ' : '') +
        (dbg.line_facts != null ? dbg.line_facts : '?') + ' line fact(s), copy ' +
        (dbg.copy_ms != null ? Math.round(dbg.copy_ms / 1000) + 's' : '?') +
        (dbg.copy_claims ? ', claims ' + dbg.copy_claims.supported + ' of ' + dbg.copy_claims.total + ' source-checked' : '') +
        (dbg.copy_claims && dbg.copy_claims.unsupported ? ' (' + dbg.copy_claims.unsupported + ' not found)' : '') +
        ', image pattern ' +
        (dbg.image_pattern || 'none') + ', images ' +
        (dbg.images_ok != null ? dbg.images_ok : '?') + ' of ' + setRows.length +
        (dbg.vision_checks != null ? ', ' + dbg.vision_checks + ' vision-checked' : '') +
        (dbg.images_ms != null ? ' in ' + Math.round(dbg.images_ms / 1000) + 's' : '')
      );
    }
  }

  async function enrichFamilySetInternal(set, quiet, onSearchLimit) {
    const setRows = set.rows;
    setRows.forEach(function (r) { r.copy_pending = true; });
    renderPreview();
    const familyId = setRows.length ? parseProductFamily(setRows[0].product_family) : null;
    appendLog(
      'Harmonised family enrich starting: Family #' + (familyId != null ? familyId : '?') +
      ', ' + setRows.length + ' lines · research, then copy, then images · ' + (set.setId || '')
    );
    logProgress('[invoice-import] harmonised family batch', {
      lines: setRows.length,
      set_id: set.setId,
      product_family: familyId
    });
    try {
      const data = await apiNdjson('/admin/invoice-import/enrich-family', {
        timeoutMs: 10 * 60 * 1000,
        body: JSON.stringify({
          lines: setRows.map(function (r) {
            return { name: r.name, ean: r.ean || null, sku: r.sku || null };
          }),
          family_hint: set.familyHint || familyHintForSet(setRows),
          product_family: familyId,
          bundle: bundleForSet(setRows)
        })
      }, function (message) { appendLog(message); });
      const resultByEan = {};
      (data.lines || []).forEach(function (line) {
        const e = normalizeEan(line.ean);
        if (e) resultByEan[e] = line;
      });
      let ok = 0;
      const failedRows = [];
      setRows.forEach(function (row) {
        const lineData = familyLineResultForRow(row, data);
        if (lineData && !lineData.error && applyFamilyLineToRow(row, lineData, data)) ok++;
        else {
          const errMsg = lineData && lineData.error ? String(lineData.error) : 'no matching result';
          row.notes = ['Family enrich: ' + errMsg];
          failedRows.push(row);
        }
      });
      if (failedRows.length) {
        appendLog(
          'Family enrich failed for ' + failedRows.length + ' of ' + setRows.length +
          ' line(s). Not retrying and not switching those lines to individual enrich.'
        );
      }
      logFamilyEnrichReport(set, data, ok, setRows);
      appendLog('Family set OK: ' + ok + ' of ' + setRows.length + ' line(s)' +
        (data.web_search_ms != null ? ' (' + Math.round(data.web_search_ms / 1000) + 's web search)' : ''));
      await autoSaveSuggestedImages(setRows);
      return ok;
    } catch (e) {
      if (typeof onSearchLimit === 'function') onSearchLimit(e.message);
      appendLog('Family enrich failed (' + setRows.length + ' lines): ' + e.message);
      setRows.forEach(function (r) {
        if (r.copy_pending) r.notes = ['Family enrich failed: ' + e.message];
      });
      return 0;
    } finally {
      setRows.forEach(function (r) { r.copy_pending = false; });
      renderPreview();
    }
  }

  function rowCanOfferEnrichment(r) {
    if (!r || !isShopLine(r)) return false;
    if (r.existing_listed && !r.override_listing) return false;
    if (r.link_product_id) return false;
    return true;
  }

  function rowEligibleForEnrichment(r) {
    return rowCanOfferEnrichment(r) && r.enrich === true;
  }

  function parentHasChildren(parentId) {
    return rows.some(function (x) {
      return x.parent_id === parentId && x.disposition === 'split_child';
    });
  }

  function childrenOfParent(parentId) {
    return rows
      .filter(function (x) {
        return x.parent_id === parentId && x.disposition === 'split_child';
      })
      .sort(function (a, b) { return a.id - b.id; });
  }

  function rowsInDisplayOrder() {
    const out = [];
    const emittedChild = new Set();
    rows.forEach(function (r) {
      if (r.disposition === 'split_child') return;
      out.push(r);
      if (r.disposition === 'split_parent') {
        childrenOfParent(r.id).forEach(function (c) {
          out.push(c);
          emittedChild.add(c.id);
        });
      }
    });
    rows.forEach(function (r) {
      if (r.disposition === 'split_child' && !emittedChild.has(r.id)) out.push(r);
    });
    return out;
  }

  function truncateLabel(name, maxLen) {
    const s = String(name || '').trim();
    if (s.length <= maxLen) return s;
    return s.slice(0, maxLen - 1) + '\u2026';
  }

  function rowGroupClass(r) {
    if (r.disposition === 'split_parent' && parentHasChildren(r.id)) {
      return ' invoice-import-row-parent invoice-import-row-group-start';
    }
    if (r.disposition === 'split_child') {
      const siblings = childrenOfParent(r.parent_id);
      const last = siblings.length ? siblings[siblings.length - 1].id === r.id : true;
      return ' invoice-import-row-child' + (last ? ' invoice-import-row-group-end' : '');
    }
    return '';
  }

  function removeSplitChildren(parentId) {
    const id = Number(parentId);
    rows = rows.filter(function (r) { return Number(r.parent_id) !== id; });
    const parent = rowById(id);
    if (parent) parent.include = true;
    setStatus('Split lines removed. You can expand again or change disposition.', 'info');
    renderPreview();
  }

  function allocateSplitUnitCosts(parentUnitCostPence, parentQuantity, childQuantities) {
    const total = parentUnitCostPence * parentQuantity;
    const sumQty = childQuantities.reduce(function (a, b) { return a + b; }, 0);
    if (!sumQty || total == null) return childQuantities.map(function () { return null; });
    const perUnit = Math.round(total / sumQty);
    return childQuantities.map(function (q) { return q > 0 ? perUnit : null; });
  }

  function setStatus(msg, kind) {
    const node = el('invoice-import-status');
    if (!node) return;
    node.style.display = msg ? 'block' : 'none';
    node.textContent = msg || '';
    const colors = {
      info: { bg: 'rgba(var(--color-primary-50), 0.5)', color: 'rgb(var(--color-neutral-800))' },
      ok: { bg: '#ecfdf5', color: '#065f46' },
      warn: { bg: '#fffbeb', color: '#92400e' },
      err: { bg: '#fee2e2', color: '#991b1b' }
    };
    const c = colors[kind] || colors.info;
    node.style.background = c.bg;
    node.style.color = c.color;
  }

  function appendLog(line) {
    const log = el('invoice-import-log');
    if (!log) return;
    const p = document.createElement('p');
    p.className = 'admin-text-small';
    p.style.margin = '0.25rem 0';
    p.textContent = line;
    log.appendChild(p);
    log.scrollTop = log.scrollHeight;
  }

  /** Browser console progress (DevTools); always on during long OCR/enrichment runs. */
  function logProgress(message, detail) {
    const ts = new Date().toISOString().slice(11, 19);
    if (detail !== undefined) {
      console.log('[invoice-import ' + ts + ']', message, detail);
    } else {
      console.log('[invoice-import ' + ts + ']', message);
    }
  }

  function multiplierValue() {
    const raw = el('invoice-import-multiplier') && el('invoice-import-multiplier').value;
    const n = parseFloat(raw);
    return Number.isFinite(n) && n > 0 ? n : DEFAULT_MULTIPLIER;
  }

  function indexProducts(list) {
    productByEan = {};
    productList = Array.isArray(list) ? list : [];
    productList.forEach(function (p) {
      const e = normalizeEan(p.ean);
      if (e) productByEan[e] = p;
    });
    if (global.ShopCategoryPicker && typeof ShopCategoryPicker.seedShopCategoryCatalog === 'function') {
      ShopCategoryPicker.seedShopCategoryCatalog(list);
    }
  }

  function newRowId() {
    nextRowId += 1;
    return nextRowId;
  }

  function buildRowsFromParse(data) {
    const mult = multiplierValue();
    nextRowId = 0;
    return (data.lines || []).map(function (line) {
      const ean = normalizeEan(line.ean);
      const existing = ean ? productByEan[ean] : null;
      const listed = existing && (existing.catalog_status || 'listed') === 'listed' && Number(existing.is_active) === 1;
      const unit = line.unit_net_price;
      const rowObj = {
        id: newRowId(),
        include: true,
        enrich: false,
        disposition: 'shop',
        parent_id: null,
        child_disposition: 'shop',
        name: String(line.name || '').trim(),
        ean: ean,
        sku: line.sku ? String(line.sku).trim() : '',
        quantity: parseInt(line.quantity, 10) || 0,
        unit_net: unit,
        unit_cost_pence: null,
        price_pence: retailPricePence(unit, mult),
        price_manual: false,
        cost_manual: false,
        category: '',
        summary: '',
        description: '',
        image_url: '',
        source_image_url: '',
        source_image_confidence: null,
        source_product_verified: false,
        image_pending: false,
        copy_pending: false,
        existing_listed: !!listed,
        existing_product_id: existing ? existing.id : null,
        override_listing: false,
        link_product_id: null,
        link_product_name: '',
        link_filter: '',
        inspire_product_ids: [],
        inspire_filter: '',
        notes: [],
        split_text: '',
        split_default_qty: 1,
        split_default_price_pence: null,
        split_child_disposition: 'shop',
        listing_set_id: null,
        product_family: null,
        unit_foreign_minor: null
      };
      syncRowCostFields(rowObj);
      defaultEnrichForNewRow(rowObj);
      return rowObj;
    });
  }

  function recalcPrices() {
    const mult = multiplierValue();
    rows.forEach(function (r) {
      if (isShopLine(r) && !r.price_manual && (!r.existing_listed || r.override_listing)) {
        r.price_pence = retailPricePence(r.unit_net, mult);
      }
      const skipCost = r.disposition === 'split_parent' && parentHasChildren(r.id);
      if (!r.cost_manual && !skipCost) {
        if (isForeignInvoice()) {
          r.unit_foreign_minor = rowForeignMinor(r);
          r.unit_cost_pence = null;
        } else {
          r.unit_cost_pence = unitCostPence(r.unit_net);
          r.unit_foreign_minor = null;
        }
      }
    });
  }

  function syncRowFieldsFromDom() {
    const host = el('invoice-import-preview');
    if (!host) return;
    host.querySelectorAll('.invoice-import-ean').forEach(function (node) {
      const row = rowById(node.getAttribute('data-id'));
      if (row) setRowEan(row, node.value);
    });
    host.querySelectorAll('.invoice-import-price').forEach(function (node) {
      const row = rowById(node.getAttribute('data-id'));
      if (!row) return;
      const p = parseFloat(node.value);
      if (Number.isFinite(p)) row.price_pence = Math.round(p * 100);
    });
    host.querySelectorAll('.invoice-import-cost').forEach(function (node) {
      const row = rowById(node.getAttribute('data-id'));
      if (!row) return;
      const p = parseFloat(node.value);
      if (Number.isFinite(p)) {
        row.unit_cost_pence = Math.round(p * 100);
        row.unit_net = p;
        row.cost_manual = true;
      }
    });
    host.querySelectorAll('.invoice-import-cost-foreign').forEach(function (node) {
      const row = rowById(node.getAttribute('data-id'));
      if (!row) return;
      const p = parseFloat(node.value);
      if (Number.isFinite(p)) {
        row.unit_foreign_minor = Math.round(p * 100);
        row.unit_net = p;
        row.unit_cost_pence = null;
        row.cost_manual = true;
      }
    });
    host.querySelectorAll('.invoice-import-product-family').forEach(function (node) {
      const row = rowById(node.getAttribute('data-id'));
      if (!row) return;
      const raw = String(node.value || '').trim();
      if (!raw) {
        row.product_family = null;
        return;
      }
      const n = parseProductFamily(raw);
      row.product_family = n;
    });
  }

  const INVOICE_PRICE_STEP_GBP = 0.5;

  function snapInvoicePriceGbp(raw) {
    const p = parseFloat(raw);
    if (!Number.isFinite(p) || p < 0) return null;
    return Math.round(p * 2) / 2;
  }

  function applyInvoiceImportTabOrder(host) {
    if (!host) return;
    const stops = [];
    host.querySelectorAll('tbody tr').forEach(function (tr) {
      function pick(selector) {
        tr.querySelectorAll(selector).forEach(function (el) {
          if (el.disabled) return;
          stops.push(el);
        });
      }
      if (tr.hasAttribute('data-row')) {
        pick('.invoice-import-name');
        pick('.invoice-import-ean');
        pick('.invoice-import-qty');
        pick('.invoice-import-cost');
        pick('.invoice-import-cost-foreign');
        pick('.invoice-import-price');
        pick('.invoice-import-product-family');
        pick('.invoice-import-cat-input');
        pick('.invoice-import-summary');
        pick('.invoice-import-description');
      } else if (tr.hasAttribute('data-split-panel')) {
        pick('.invoice-import-split-text');
        pick('.invoice-import-split-default-qty');
        pick('.invoice-import-split-default-price');
        pick('.invoice-import-split-child-disp');
      }
    });
    host.querySelectorAll('input, select, textarea, button').forEach(function (el) {
      el.tabIndex = -1;
    });
    stops.forEach(function (el, index) {
      el.tabIndex = index + 1;
    });
  }

  function mountCategoryPickers(host, rowByIdFn, showsPickerFn) {
    if (!host || !global.ShopCategoryPicker) return;
    ShopCategoryPicker.unmountAll(host);
    host.querySelectorAll('.invoice-import-category-mount').forEach(function (cell) {
      const id = cell.getAttribute('data-row-id');
      const row = (rowByIdFn || rowById)(id);
      if (!row || !(showsPickerFn || rowShowsCategoryPicker)(row)) return;
      ShopCategoryPicker.mount(cell, {
        rowId: id,
        category: row.category,
        catalog: global.allCategories,
        maxTags: 3,
        onChange: function (normalized) {
          row.category = normalized;
        }
      });
    });
  }

  function rowsEligibleForImport() {
    return rows.filter(function (r) {
      if (!r.include) return false;
      if (r.disposition === 'split_parent') {
        if (parentHasChildren(r.id)) return false;
        return rowReadyForImport(r);
      }
      return rowReadyForImport(r);
    });
  }

  function rowReadyForImport(r) {
    if (!r || r.quantity < 1) return false;
    if (isForeignInvoice()) {
      if (rowForeignMinor(r) == null) return false;
    } else if (r.unit_cost_pence == null) {
      return false;
    }
    if (r.disposition === 'split_parent' && parentHasChildren(r.id)) return false;

    if (isEventLine(r)) {
      if (r.existing_product_id) return true;
      return !!String(r.name || '').trim();
    }

    if (!isShopLine(r)) return false;

    // Linked to an existing product: the stock is added to it, no new listing is needed.
    if (r.link_product_id) return true;

    if (r.existing_listed && !r.override_listing) {
      return !!r.existing_product_id;
    }
    if (r.existing_listed && r.override_listing) {
      return !!r.existing_product_id && r.price_pence > 0;
    }
    return r.price_pence > 0 && !!r.image_url;
  }

  function importBlockerMessage() {
    const supplier = String(el('invoice-import-supplier') && el('invoice-import-supplier').value || '').trim();
    const receivedDate = el('invoice-import-received-date') && el('invoice-import-received-date').value;
    if (!supplier) return 'Enter supplier to enable import.';
    if (!receivedDate) return 'Enter receipt date to enable import.';
    const included = rows.filter(function (r) { return r.include; });
    if (!included.length) return 'Select at least one line to import.';
    const valid = rowsEligibleForImport();
    if (!valid.length) {
      return 'Shop lines need sell price and a saved product image (Review and crop a suggested image, or upload your own). Event lines need a product name. Split bundles need child rows or another disposition.';
    }
    if (isForeignInvoice() && !settlementGbpPenceFromDom()) {
      return 'Enter the amount paid in GBP for this invoice (bank settlement).';
    }
    return '';
  }

  function revokeSuggestedThumbBlob(row) {
    if (row && row._suggested_thumb_blob) {
      URL.revokeObjectURL(row._suggested_thumb_blob);
      row._suggested_thumb_blob = null;
    }
  }

  function hydrateSuggestedImageThumbs(host, rowByIdFn) {
    if (!host || !window.utils || typeof window.utils.adminProxyImageObjectUrl !== 'function') return;
    host.querySelectorAll('.invoice-import-suggested-thumb[data-id]').forEach(function (node) {
      const row = (rowByIdFn || rowById)(node.getAttribute('data-id'));
      if (!row || !row.source_image_url || row.image_url) return;
      if (node.getAttribute('data-loaded') === row.source_image_url) return;
      node.setAttribute('data-loaded', 'pending');
      revokeSuggestedThumbBlob(row);
      window.utils.adminProxyImageObjectUrl(row.source_image_url)
        .then(function (blobUrl) {
          if (!row.source_image_url || row.image_url) {
            URL.revokeObjectURL(blobUrl);
            return;
          }
          row._suggested_thumb_blob = blobUrl;
          node.innerHTML =
            '<img src="' + esc(blobUrl) + '" alt="" style="width:48px;height:48px;object-fit:contain;background:#fff;border-radius:4px;border:2px dashed rgb(var(--color-primary-400));">' +
            '<span class="admin-text-small admin-text-muted" style="display:block;font-size:0.6875rem;margin-top:0.1rem;">Suggested</span>';
          node.setAttribute('data-loaded', row.source_image_url);
        })
        .catch(function (err) {
          node.innerHTML = '<span class="admin-text-small admin-text-muted" title="' + esc(err.message || 'failed') + '">Preview failed</span>';
          node.removeAttribute('data-loaded');
        });
    });
  }

  function rowThumbHtml(r, shop) {
    if (!shop) return '<span class="admin-text-small">N/A</span>';
    if (r.image_url) {
      return (
        '<img src="' + esc(r.image_url) + '" alt="" style="width:48px;height:48px;object-fit:contain;background:#fff;border-radius:4px;">'
      );
    }
    if (r.source_image_url) {
      return (
        '<div class="invoice-import-suggested-thumb" data-id="' + r.id + '" title="Suggested source — not saved until you review and crop">' +
        '<span class="admin-text-small admin-text-muted" style="font-size:0.6875rem;">Loading…</span></div>'
      );
    }
    return '<span class="admin-text-muted">—</span>';
  }

  function dispositionOptions(r) {
    const opts = [
      ['shop', 'Shop stock'],
      ['event_write_off', 'Event use'],
      ['split_parent', 'Split bundle']
    ];
    if (r.disposition === 'split_child') {
      return (
        '<span class="admin-text-small">Split child</span>' +
        '<select class="form-select invoice-import-child-disp" data-id="' + r.id + '" style="margin-top:0.25rem;">' +
        '<option value="shop"' + (r.child_disposition === 'shop' ? ' selected' : '') + '>Shop</option>' +
        '<option value="event_write_off"' + (r.child_disposition === 'event_write_off' ? ' selected' : '') + '>Event</option>' +
        '</select>'
      );
    }
    return (
      '<select class="form-select invoice-import-disposition" data-id="' + r.id + '">' +
      opts.map(function (pair) {
        return '<option value="' + pair[0] + '"' + (r.disposition === pair[0] ? ' selected' : '') + '>' + esc(pair[1]) + '</option>';
      }).join('') +
      '</select>'
    );
  }

  function seedSplitDefaultPriceFromParent(row) {
    if (!row || row.disposition !== 'split_parent') return;
    if (row.split_default_price_pence != null && row.split_default_price_pence > 0) return;
    const mult = multiplierValue();
    const fromParent =
      row.price_pence != null && row.price_pence > 0
        ? row.price_pence
        : retailPricePence(row.unit_net, mult);
    if (fromParent != null && fromParent > 0) row.split_default_price_pence = fromParent;
  }

  function splitDefaultPricePoundsDisplay(r) {
    const pence =
      r.split_default_price_pence != null && r.split_default_price_pence > 0
        ? r.split_default_price_pence
        : null;
    if (pence != null) return (pence / 100).toFixed(2);
    seedSplitDefaultPriceFromParent(r);
    if (r.split_default_price_pence != null && r.split_default_price_pence > 0) {
      return (r.split_default_price_pence / 100).toFixed(2);
    }
    return '';
  }

  function syncSplitDraftsFromDom() {
    const host = el('invoice-import-preview');
    if (!host) return;
    host.querySelectorAll('.invoice-import-split-text').forEach(function (node) {
      const row = rowById(node.getAttribute('data-id'));
      if (row) row.split_text = node.value;
    });
    host.querySelectorAll('.invoice-import-split-default-qty').forEach(function (node) {
      const row = rowById(node.getAttribute('data-id'));
      if (row) row.split_default_qty = parseInt(node.value, 10) || 1;
    });
    host.querySelectorAll('.invoice-import-split-default-price').forEach(function (node) {
      const row = rowById(node.getAttribute('data-id'));
      if (!row) return;
      const snapped = snapInvoicePriceGbp(node.value);
      row.split_default_price_pence =
        snapped != null && snapped >= 0 ? Math.round(snapped * 100) : null;
    });
    host.querySelectorAll('.invoice-import-split-child-disp').forEach(function (node) {
      const row = rowById(node.getAttribute('data-id'));
      if (row) row.split_child_disposition = node.value;
    });
  }

  function splitPanelRowHtml(r) {
    const childCount = rows.filter(function (x) { return x.parent_id === r.id; }).length;
    if (r.disposition !== 'split_parent') return '';
    if (childCount) {
      return (
        '<tr data-split-panel="' + r.id + '" class="invoice-import-split-panel">' +
        '<td colspan="11" class="invoice-import-split-panel-cell">' +
        '<span class="admin-text-small">' + childCount + ' split line(s) grouped below.</span> ' +
        '<button type="button" class="btn btn-secondary btn-sm invoice-import-split-remove" data-id="' + r.id + '">Remove split lines</button>' +
        '</td></tr>'
      );
    }
    seedSplitDefaultPriceFromParent(r);
    const defQty = r.split_default_qty != null ? r.split_default_qty : 1;
    const defPrice = splitDefaultPricePoundsDisplay(r);
    return (
      '<tr data-split-panel="' + r.id + '">' +
      '<td colspan="11" style="padding:0.75rem;background:rgba(var(--color-neutral-100),0.6);border-bottom:1px solid rgb(var(--color-neutral-200));">' +
      '<p class="admin-text-small" style="margin:0 0 0.5rem;"><strong>Split this line:</strong> paste distributor pick-list or bundle detail for <em>' + esc(r.name) + '</em>.</p>' +
      '<p class="admin-text-small admin-text-muted" style="margin:0 0 0.75rem;">Child lines share the next product family # for harmonised enrichment. Categories on this row copy to each child. Enrichment uses the name when there is no EAN, so keep names accurate before you tick Enrich.</p>' +
      '<label class="form-label" for="invoice-import-split-text-' + r.id + '">Bundle line text</label>' +
      '<textarea id="invoice-import-split-text-' + r.id + '" class="form-input invoice-import-split-text" data-id="' + r.id + '" rows="6" style="width:100%;font-family:inherit;">' + esc(r.split_text || '') + '</textarea>' +
      '<div class="admin-grid-2" style="margin-top:0.75rem;max-width:36rem;">' +
      '<div><label class="form-label">Default qty per line</label>' +
      '<input type="number" min="1" class="form-input invoice-import-split-default-qty" data-id="' + r.id + '" value="' + esc(defQty) + '"></div>' +
      '<div><label class="form-label">Default sell price (£)</label>' +
      '<input type="number" min="0" step="0.5" class="form-input invoice-import-split-default-price" data-id="' + r.id + '" value="' + esc(defPrice) + '" style="max-width:8rem;"></div>' +
      '<div><label class="form-label">Default child disposition</label>' +
      '<select class="form-select invoice-import-split-child-disp" data-id="' + r.id + '">' +
      '<option value="shop"' + (r.split_child_disposition === 'shop' ? ' selected' : '') + '>Shop stock</option>' +
      '<option value="event_write_off"' + (r.split_child_disposition === 'event_write_off' ? ' selected' : '') + '>Event use</option>' +
      '</select></div></div>' +
      '<div class="admin-flex" style="gap:0.5rem;margin-top:0.75rem;flex-wrap:wrap;">' +
      '<button type="button" class="btn btn-primary btn-sm invoice-import-split-expand" data-id="' + r.id + '">Expand lines</button>' +
      '</div></td></tr>'
    );
  }

  /**
   * Search over the full product list (the same list /admin/#products searches), matching
   * name, EAN or id. No result cap: the filter narrows the list, so every product is reachable.
   */
  function productSearchMatches(filter, excludeIds) {
    const q = String(filter || '').trim().toLowerCase();
    const excluded = excludeIds || new Set();
    return productList.filter(function (p) {
      if (p.catalog_status === 'archived') return false;
      if (excluded.has(Number(p.id))) return false;
      if (!q) return true;
      return String(p.name || '').toLowerCase().indexOf(q) !== -1
        || String(p.ean || '').indexOf(q) !== -1
        || String(p.id) === q;
    });
  }

  /**
   * Above this many products an unfiltered picker would bloat the page (one select per invoice
   * row), so it starts as a search box and fills on focus/typing. Filtered results are never capped.
   */
  const PICKER_FULL_LIST_LIMIT = 200;

  /** Initial options for a picker select: full list for small catalogs, search placeholder otherwise. */
  function pickerInitialOptions(r, filter, optionsFn) {
    if (String(filter || '').trim()) return optionsFn(r, filter);
    if (productList.length > PICKER_FULL_LIST_LIMIT) return '<option value="">Type to search…</option>';
    return optionsFn(r, '');
  }

  /** Options for the "link to existing product" picker on a row; the current link stays selected even when filtered out. */
  function linkOptionsHtml(r, filter) {
    const matches = productSearchMatches(filter);
    let html = '<option value="">New product (no link)</option>';
    const linkedId = Number(r.link_product_id) || 0;
    if (linkedId && !matches.some(function (p) { return Number(p.id) === linkedId; })) {
      const linked = productList.find(function (p) { return Number(p.id) === linkedId; });
      html += '<option value="' + linkedId + '" selected>' + esc((linked && linked.name) || r.link_product_name || ('Product ' + linkedId)) + ' (linked)</option>';
    }
    if (!matches.length && !linkedId) html += '<option value="">No matching products</option>';
    matches.forEach(function (p) {
      const sel = Number(p.id) === linkedId ? ' selected' : '';
      html += '<option value="' + p.id + '"' + sel + '>' + esc(p.name) + ' (id ' + p.id + ', ' + (Number(p.stock_quantity) || 0) + ' in stock)' + (p.ean ? ' ' + esc(p.ean) : '') + '</option>';
    });
    return html;
  }

  /** Options for the "add inspiration product" picker; already-added products are excluded. */
  function inspireOptionsHtml(r, filter) {
    const chosen = new Set((r.inspire_product_ids || []).map(Number));
    const matches = productSearchMatches(filter, chosen);
    let html = '<option value="">Add product…</option>';
    if (!matches.length) html += '<option value="">No matching products</option>';
    matches.forEach(function (p) {
      html += '<option value="' + p.id + '">' + esc(p.name) + (p.ean ? ' ' + esc(p.ean) : '') + '</option>';
    });
    return html;
  }

  /** Chips of the existing products whose copy will inspire this row's enrichment (max 5). */
  function inspireChipsHtml(r) {
    const ids = r.inspire_product_ids || [];
    if (!ids.length) return '';
    return '<div class="admin-flex" style="gap:0.25rem;flex-wrap:wrap;margin-top:0.25rem;">' +
      ids.map(function (pid) {
        const prod = productList.find(function (p) { return Number(p.id) === Number(pid); });
        const label = prod ? String(prod.name) : ('Product ' + pid);
        return '<span class="admin-text-small" style="border:1px solid rgb(var(--color-neutral-300));border-radius:999px;padding:0.1rem 0.5rem;background:rgba(var(--color-primary-50),0.5);">' +
          esc(label) +
          ' <button type="button" class="invoice-import-inspire-remove" data-id="' + r.id + '" data-pid="' + Number(pid) + '" title="Remove inspiration product" style="border:none;background:none;cursor:pointer;padding:0;">×</button></span>';
      }).join('') +
      '</div>';
  }

  function renderPreview() {
    const host = el('invoice-import-preview');
    const importBtn = el('invoice-import-commit');
    if (!host) return;

    syncSplitDraftsFromDom();
    syncRowFieldsFromDom();
    recalcPrices();
    const valid = rowsEligibleForImport();
    const included = rows.filter(function (r) { return r.include; });
    const blocker = importBlockerMessage();

    if (!rows.length) {
      host.innerHTML = '<p class="admin-text-muted">Upload a PDF and parse to see line items.</p>';
      if (importBtn) importBtn.disabled = true;
      return;
    }

    const body = rowsInDisplayOrder().map(function (r) {
      const shop = isShopLine(r);
      const readOnlyShop = shop && r.existing_listed && !r.override_listing;
      const linkedShop = shop && !!r.link_product_id;
      const inspireCount = (r.inspire_product_ids || []).length;
      const isChild = r.disposition === 'split_child';
      const isParentWithKids = r.disposition === 'split_parent' && parentHasChildren(r.id);
      const parentRow = isChild ? rowById(r.parent_id) : null;
      const parentName = parentRow ? parentRow.name : '';
      const groupClass = rowGroupClass(r);
      const thumb = rowThumbHtml(r, shop && !linkedShop);
      let nameCell = (readOnlyShop || linkedShop)
        ? esc(r.name) + ' <span class="admin-text-small">' + (linkedShop ? '(linked to ' + esc(r.link_product_name || ('product ' + r.link_product_id)) + ')' : '(existing)') + '</span>'
        : '<input type="text" class="form-input invoice-import-name" data-id="' + r.id + '" value="' + esc(r.name) + '" style="min-width:12rem;">';
      if (isChild && parentName) {
        nameCell =
          '<span class="admin-text-small invoice-import-child-label">Split line</span> ' +
          '<span class="admin-text-muted admin-text-small">from ' + esc(truncateLabel(parentName, 48)) + '</span>' +
          '<div style="margin-top:0.25rem;">' + nameCell + '</div>';
      }
      const offerEnrich = rowCanOfferEnrichment(r);
      if (isChild && !r.ean && offerEnrich) {
        nameCell +=
          '<p class="admin-text-small admin-text-muted" style="margin:0.35rem 0 0;">No EAN, so enrichment searches by this name. Enter the EAN below if you have it, or make the name accurate before ticking Enrich.</p>';
      }
      if (offerEnrich && parseProductFamily(r.product_family) != null) {
        nameCell +=
          '<p class="admin-text-small admin-text-muted" style="margin:0.35rem 0 0;">Product family #' + esc(String(r.product_family)) + ' · ' +
          '<button type="button" class="btn btn-secondary btn-sm invoice-import-clear-family" data-id="' + r.id + '">Clear</button></p>';
      } else if (offerEnrich && r.listing_set_id) {
        nameCell +=
          '<p class="admin-text-small admin-text-muted" style="margin:0.35rem 0 0;">Linked listing set (legacy) · ' +
          '<button type="button" class="btn btn-secondary btn-sm invoice-import-unlink-set" data-id="' + r.id + '">Unlink</button></p>';
      }
      const enrichCell = offerEnrich
        ? '<input type="checkbox" class="invoice-import-enrich" data-id="' + r.id + '"' + (r.enrich ? ' checked' : '') + ' aria-label="Enrich listing for ' + esc(r.name) + '">'
        : '<span class="admin-text-muted">—</span>';
      const pricePounds = r.price_pence != null ? (r.price_pence / 100).toFixed(2) : '';
      const priceCell = !shop || linkedShop
        ? '<span class="admin-text-muted">—</span>'
        : (readOnlyShop
          ? '£' + esc(pricePounds)
          : '<input type="number" min="0" step="0.5" class="form-input invoice-import-price" data-id="' + r.id + '" value="' + esc(pricePounds) + '" style="width:5rem;">');
      const costPounds = r.unit_cost_pence != null ? (r.unit_cost_pence / 100).toFixed(2) : '';
      const costForeign = formatForeignMajor(rowForeignMinor(r));
      const costCell = isForeignInvoice()
        ? '<input type="number" min="0" step="0.01" class="form-input invoice-import-cost-foreign" data-id="' + r.id + '" value="' + esc(costForeign) + '" style="width:5rem;">'
        : '<input type="number" min="0" step="0.01" class="form-input invoice-import-cost" data-id="' + r.id + '" value="' + esc(costPounds) + '" style="width:5rem;">';
      const genCopyDisabled = r.copy_pending ? ' disabled' : '';
      const reviewCropLabel = r.image_url ? 'Adjust crop' : 'Review and crop';
      const reviewCropBtn = r.source_image_url && shop && !readOnlyShop && !linkedShop
        ? '<button type="button" class="btn btn-secondary btn-sm invoice-import-adjust-crop" data-id="' + r.id + '">' + reviewCropLabel + '</button>'
        : '';
      const discardSourceBtn = r.source_image_url && shop && !readOnlyShop && !linkedShop && !r.image_url
        ? '<button type="button" class="btn btn-secondary btn-sm invoice-import-discard-source" data-id="' + r.id + '">Discard suggestion</button>'
        : '';
      const shopExtras = shop && !readOnlyShop && !linkedShop
        ? (
          '<div style="margin-top:0.35rem;">' +
          '<input type="text" class="form-input invoice-import-summary" data-id="' + r.id + '" value="' + esc(r.summary) + '" placeholder="Summary (shop card and SEO meta)" style="min-width:14rem;margin-bottom:0.25rem;">' +
          '<textarea class="form-input invoice-import-description" data-id="' + r.id + '" rows="2" placeholder="Description" style="min-width:14rem;font-size:0.8125rem;">' + esc(r.description) + '</textarea>' +
          '<div class="admin-text-small" style="margin-top:0.25rem;">' +
          inspireChipsHtml(r) +
          (inspireCount < 5
            ? '<label>Inspire copy from existing product <input type="text" class="form-input invoice-import-inspire-filter" data-id="' + r.id + '" placeholder="Name, EAN or id" value="' + esc(r.inspire_filter || '') + '" style="width:8.5rem;display:inline-block;padding:0.2rem 0.4rem;"></label> ' +
              '<select class="form-select invoice-import-inspire" data-id="' + r.id + '" style="max-width:15rem;">' + pickerInitialOptions(r, r.inspire_filter, inspireOptionsHtml) + '</select>'
            : '<div class="admin-text-muted">Up to 5 inspiration products.</div>') +
          '<div class="admin-text-muted" style="margin-top:0.15rem;">Optional. Their summaries and descriptions can shape the wording of this new product\'s listing; facts still come from web sources.</div>' +
          '</div>' +
          '<div class="admin-flex" style="gap:0.35rem;flex-wrap:wrap;margin-top:0.25rem;">' +
          '<button type="button" class="btn btn-secondary btn-sm invoice-import-upload" data-id="' + r.id + '">Upload image</button>' +
          reviewCropBtn +
          discardSourceBtn +
          '<button type="button" class="btn btn-secondary btn-sm invoice-import-gen-copy" data-id="' + r.id + '"' + genCopyDisabled + '>Enrich listing</button>' +
          '</div></div>'
        )
        : '';
      let splitHint = '';
      if (isParentWithKids) {
        splitHint = '<span class="admin-text-small invoice-import-parent-badge">Bundle parent (not imported)</span>';
      }
      const categoryCell = rowShowsCategoryPicker(r)
        ? '<div class="invoice-import-category-mount" data-row-id="' + r.id + '" style="min-width:11rem;"></div>'
        : '<span class="admin-text-muted">—</span>';
      const familyVal = r.product_family != null ? String(r.product_family) : '';
      const familyCell = offerEnrich
        ? (
          '<input type="number" min="1" step="1" class="form-input invoice-import-product-family" data-id="' + r.id + '" value="' + esc(familyVal) + '" placeholder="#" title="Same number = one harmonised family enrich" style="width:3.5rem;">'
        )
        : '<span class="admin-text-muted">—</span>';
      let notesText = r.notes.join('; ');
      if (r.copy_pending) notesText = notesText ? notesText + '; Enriching listing…' : 'Enriching listing…';
      else if (r.image_pending) notesText = notesText ? notesText + '; Framing image…' : 'Framing image…';
      const parentAttr = isChild ? ' data-parent-id="' + r.parent_id + '"' : '';
      return (
        '<tr data-row="' + r.id + '"' + parentAttr + ' class="' + groupClass.trim() + '">' +
        '<td style="padding:0.35rem;vertical-align:top;"><input type="checkbox" class="invoice-import-include" data-id="' + r.id + '"' + (r.include ? ' checked' : '') + (isParentWithKids ? ' disabled' : '') + '></td>' +
        '<td style="padding:0.35rem;vertical-align:top;text-align:center;">' + enrichCell + '</td>' +
        '<td style="padding:0.35rem;vertical-align:top;">' + dispositionOptions(r) + splitHint + '</td>' +
        '<td style="padding:0.35rem;vertical-align:top;">' + thumb + '</td>' +
        '<td style="padding:0.35rem;vertical-align:top;"' + (isChild ? ' class="invoice-import-child-product"' : '') + '>' + nameCell +
          '<div class="admin-text-small" style="margin-top:0.25rem;"><label>EAN <input type="text" inputmode="numeric" class="form-input invoice-import-ean" data-id="' + r.id + '" value="' + esc(r.ean || '') + '" placeholder="Enter EAN" aria-label="EAN for ' + esc(r.name) + '" style="width:9.5rem;display:inline-block;padding:0.2rem 0.4rem;"></label> · SKU ' + esc(r.sku || '—') + '</div>' +
          (shop && r.existing_listed ? '<label class="admin-text-small"><input type="checkbox" class="invoice-import-override" data-id="' + r.id + '"' + (r.override_listing ? ' checked' : '') + '> Override listing fields</label>' : '') +
          (shop && !readOnlyShop
            ? '<div class="admin-text-small" style="margin-top:0.25rem;">' +
              '<label>Link to existing product <input type="text" class="form-input invoice-import-link-filter" data-id="' + r.id + '" placeholder="Name, EAN or id" value="' + esc(r.link_filter || '') + '" style="width:8.5rem;display:inline-block;padding:0.2rem 0.4rem;"></label> ' +
              '<select class="form-select invoice-import-link" data-id="' + r.id + '" style="max-width:15rem;">' + pickerInitialOptions(r, r.link_filter, linkOptionsHtml) + '</select>' +
              (linkedShop ? ' <button type="button" class="btn btn-secondary btn-sm invoice-import-unlink" data-id="' + r.id + '">Unlink</button>' : '') +
              '<div class="admin-text-muted" style="margin-top:0.15rem;">Linked lines just add this stock to the chosen product; no new listing is created.</div>' +
              '</div>'
            : '') +
          shopExtras +
        '</td>' +
        '<td style="padding:0.35rem;vertical-align:top;"><input type="number" min="1" class="form-input invoice-import-qty" data-id="' + r.id + '" value="' + esc(r.quantity) + '" style="width:4rem;"></td>' +
        '<td style="padding:0.35rem;vertical-align:top;">' + costCell + '</td>' +
        '<td style="padding:0.35rem;vertical-align:top;">' + priceCell + '</td>' +
        '<td style="padding:0.35rem;vertical-align:top;text-align:center;">' + familyCell + '</td>' +
        '<td style="padding:0.35rem;vertical-align:top;">' + categoryCell + '</td>' +
        '<td style="padding:0.35rem;vertical-align:top;" class="admin-text-small">' + esc(notesText) + '</td>' +
        '</tr>' + splitPanelRowHtml(r)
      );
    }).join('');

    const enrichTargets = rows.filter(rowEligibleForEnrichment);
    const enrichPlanHtml = enrichTargets.length
      ? (
        '<p class="admin-text-small" style="margin:0 0 0.5rem;"><strong>Will enrich as:</strong> ' +
        esc(enrichSetPreviewLabel(buildListingSets(enrichTargets))) +
        '</p>' +
        '<p style="margin:0 0 0.75rem;">' +
        '<button type="button" class="btn btn-secondary btn-sm" id="invoice-import-assign-family">Assign next family # to enrich-selected lines</button>' +
        '</p>'
      )
      : '';

    const foreignSummaryHtml = isForeignInvoice() && rows.length
      ? (function () {
        const importLines = rows.filter(function (r) { return r.include && r.disposition !== 'split_parent'; });
        const foreignTotal = foreignGoodsTotalMinor(importLines) / 100;
        const settlement = settlementGbpPenceFromDom();
        let rateNote = '';
        if (settlement && foreignTotal > 0) {
          rateNote = ' · effective rate ≈ £' + (settlement / 100 / foreignTotal).toFixed(4) + ' per 1 ' + invoiceCurrency;
        }
        return '<p class="admin-text-small" style="margin:0 0 0.75rem;">Invoice currency: <strong>' + esc(invoiceCurrency) +
          '</strong> · goods total ' + esc(foreignTotal.toFixed(2)) + ' ' + esc(invoiceCurrency) +
          (settlement ? ' · GBP paid £' + (settlement / 100).toFixed(2) + rateNote : '') + '</p>';
      })()
      : '';

    host.innerHTML =
      '<p class="admin-text-muted" style="margin:0 0 0.75rem;">' +
      rows.length + ' line(s) · ' + included.length + ' selected · ' + valid.length + ' ready to import</p>' +
      foreignSummaryHtml +
      enrichPlanHtml +
      '<div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:0.875rem;">' +
      '<thead><tr style="text-align:left;border-bottom:2px solid rgb(var(--color-neutral-300));">' +
      '<th style="padding:0.35rem;">Inc</th><th style="padding:0.35rem;" title="Run listing enrichment on checked shop lines">Enrich</th><th style="padding:0.35rem;">Disposition</th><th style="padding:0.35rem;">Img</th><th style="padding:0.35rem;">Product</th>' +
      '<th style="padding:0.35rem;">Qty</th><th style="padding:0.35rem;">' + esc(costColumnLabel()) + '</th><th style="padding:0.35rem;">Sell</th>' +
      '<th style="padding:0.35rem;" title="Same integer = one harmonised enrich batch (copy and images)">Family</th>' +
      '<th style="padding:0.35rem;">Category</th><th style="padding:0.35rem;">Notes</th>' +
      '</tr></thead><tbody>' + body + '</tbody></table></div>' +
      (blocker && included.length
        ? '<p class="admin-text-small admin-text-muted" style="margin:0.75rem 0 0;">' + esc(blocker) + '</p>'
        : '') +
      (function () {
        const notReady = included.filter(function (r) { return valid.indexOf(r) === -1; });
        if (!notReady.length) return '';
        const names = notReady.slice(0, 8).map(function (r) { return r.name || r.ean || ('row ' + r.id); }).join('; ');
        return '<p class="admin-text-small" style="margin:0.5rem 0 0;color:#92400e;background:#fffbeb;padding:0.35rem 0.5rem;border-radius:4px;">' +
          esc(notReady.length + ' selected line(s) will NOT be imported: ' + names + (notReady.length > 8 ? '; …' : '')) +
          ' — they need a quantity and cost; new shop products also need a sell price and a saved image, and a split bundle needs expanded child lines or another disposition.' +
          '</p>';
      })();

    if (importBtn) {
      importBtn.disabled = busy || valid.length === 0 || !!blocker;
      importBtn.textContent = valid.length
        ? 'Import ' + valid.length + ' item' + (valid.length === 1 ? '' : 's')
        : 'Import items';
    }
    const enrichBtn = el('invoice-import-enrich-selected');
    if (enrichBtn) {
      enrichBtn.disabled = busy || rows.some(function (r) { return r.copy_pending; });
    }
    mountCategoryPickers(host);
    hydrateSuggestedImageThumbs(host);
    updateSettlementFieldVisibility();
    applyInvoiceImportTabOrder(host);
  }

  function rowById(id) {
    return rows.find(function (r) { return Number(r.id) === Number(id); });
  }

  function bindPreviewEvents() {
    const host = el('invoice-import-preview');
    if (!host || host._invoiceImportBound) return;
    host._invoiceImportBound = true;

    host.addEventListener('click', function (e) {
      const uploadBtn = e.target.closest('.invoice-import-upload');
      if (uploadBtn) {
        const id = uploadBtn.getAttribute('data-id');
        const fileInput = el('invoice-import-row-file');
        if (fileInput) {
          fileInput._rowId = id;
          fileInput.click();
        }
        return;
      }
      const adjustBtn = e.target.closest('.invoice-import-adjust-crop');
      if (adjustBtn) {
        openAdjustCropForRow(adjustBtn.getAttribute('data-id'));
        return;
      }
      const discardBtn = e.target.closest('.invoice-import-discard-source');
      if (discardBtn) {
        const row = rowById(discardBtn.getAttribute('data-id'));
        if (row) {
          revokeSuggestedThumbBlob(row);
          row.source_image_url = '';
          row.source_image_confidence = null;
          row.source_product_verified = false;
          row.notes = ['Suggested source image discarded'];
          logProgress('Source image discarded', { name: row.name });
          renderPreview();
        }
        return;
      }
      if (e.target.closest('#invoice-import-assign-family')) {
        assignProductFamilyToSelected();
        return;
      }
      const clearFamilyBtn = e.target.closest('.invoice-import-clear-family');
      if (clearFamilyBtn) {
        clearProductFamilyForRow(clearFamilyBtn.getAttribute('data-id'));
        return;
      }
      const unlinkBtn = e.target.closest('.invoice-import-unlink-set');
      if (unlinkBtn) {
        const row = rowById(unlinkBtn.getAttribute('data-id'));
        if (row) {
          row.listing_set_id = null;
          renderPreview();
        }
        return;
      }
      const unlinkLinkBtn = e.target.closest('.invoice-import-unlink');
      if (unlinkLinkBtn) {
        const row = rowById(unlinkLinkBtn.getAttribute('data-id'));
        if (row) {
          row.link_product_id = null;
          row.link_product_name = '';
          row.notes = ['Link removed; this line will create a new product'];
          renderPreview();
        }
        return;
      }
      const inspireRemoveBtn = e.target.closest('.invoice-import-inspire-remove');
      if (inspireRemoveBtn) {
        const row = rowById(inspireRemoveBtn.getAttribute('data-id'));
        const pid = Number(inspireRemoveBtn.getAttribute('data-pid'));
        if (row) {
          row.inspire_product_ids = (row.inspire_product_ids || []).filter(function (x) { return Number(x) !== pid; });
          renderPreview();
        }
        return;
      }
      const splitExpandBtn = e.target.closest('.invoice-import-split-expand');
      if (splitExpandBtn) {
        expandSplitForRow(splitExpandBtn.getAttribute('data-id'));
        return;
      }
      const splitRemoveBtn = e.target.closest('.invoice-import-split-remove');
      if (splitRemoveBtn) {
        const pid = splitRemoveBtn.getAttribute('data-id');
        if (global.Modal && typeof Modal.confirm === 'function') {
          Modal.confirm({
            title: 'Remove split lines',
            message: 'Remove all split lines for this bundle? You can expand it again afterwards.',
            confirmText: 'Remove',
            confirmStyle: 'danger',
            onConfirm: function () { removeSplitChildren(pid); }
          });
        } else if (window.confirm('Remove all split lines for this bundle?')) {
          removeSplitChildren(pid);
        }
        return;
      }
      const genBtn = e.target.closest('.invoice-import-gen-copy');
      if (genBtn) {
        if (genBtn.disabled) return;
        generateCopyForRow(genBtn.getAttribute('data-id'));
        return;
      }
    });

    host.addEventListener('change', function (e) {
      const t = e.target;
      const id = t.getAttribute('data-id');
      if (!id) return;
      const row = rowById(id);
      if (!row) return;
      if (t.classList.contains('invoice-import-include')) {
        row.include = t.checked;
        renderPreview();
        return;
      }
      if (t.classList.contains('invoice-import-ean')) {
        setRowEan(row, t.value);
        renderPreview();
        return;
      }
      if (t.classList.contains('invoice-import-enrich')) {
        row.enrich = t.checked;
        renderPreview();
        return;
      }
      if (t.classList.contains('invoice-import-disposition')) {
        row.disposition = t.value;
        if (row.disposition === 'split_parent' || row.disposition === 'event_write_off') {
          row.enrich = false;
        } else if (row.disposition === 'shop') {
          row.enrich = true;
        }
        syncEnrichFlagForRow(row);
        if (row.disposition === 'split_parent') {
          seedSplitDefaultPriceFromParent(row);
          if (parentHasChildren(row.id)) row.include = false;
        }
        renderPreview();
        return;
      }
      if (t.classList.contains('invoice-import-child-disp')) {
        row.child_disposition = t.value;
        if (row.child_disposition === 'event_write_off') {
          row.enrich = false;
        } else if (row.child_disposition === 'shop') {
          row.enrich = true;
        }
        syncEnrichFlagForRow(row);
        renderPreview();
        return;
      }
      if (t.classList.contains('invoice-import-override')) {
        row.override_listing = t.checked;
        renderPreview();
        return;
      }
      if (t.classList.contains('invoice-import-link')) {
        const pid = parseInt(t.value, 10);
        if (pid > 0) {
          const prod = productList.find(function (p) { return Number(p.id) === pid; });
          row.link_product_id = pid;
          row.link_product_name = prod ? String(prod.name) : ('Product ' + pid);
          row.notes = ['Linked to ' + row.link_product_name + ': the stock from this line is added to that product'];
        } else {
          row.link_product_id = null;
          row.link_product_name = '';
          row.notes = [];
        }
        renderPreview();
        return;
      }
      if (t.classList.contains('invoice-import-inspire')) {
        const pid = parseInt(t.value, 10);
        if (pid > 0 && (row.inspire_product_ids || []).length < 5 && !(row.inspire_product_ids || []).some(function (x) { return Number(x) === pid; })) {
          row.inspire_product_ids = (row.inspire_product_ids || []).concat([pid]);
        }
        renderPreview();
        return;
      }
      if (t.classList.contains('invoice-import-name')) {
        row.name = t.value;
        return;
      }
      if (t.classList.contains('invoice-import-qty')) {
        row.quantity = parseInt(t.value, 10) || 0;
        return;
      }
      if (t.classList.contains('invoice-import-cost')) {
        const p = parseFloat(t.value);
        row.cost_manual = true;
        row.unit_cost_pence = Number.isFinite(p) ? Math.round(p * 100) : null;
        row.unit_net = Number.isFinite(p) ? p : row.unit_net;
        return;
      }
      if (t.classList.contains('invoice-import-cost-foreign')) {
        const p = parseFloat(t.value);
        row.cost_manual = true;
        row.unit_foreign_minor = Number.isFinite(p) ? Math.round(p * 100) : null;
        row.unit_cost_pence = null;
        row.unit_net = Number.isFinite(p) ? p : row.unit_net;
        return;
      }
      if (t.classList.contains('invoice-import-price')) {
        const snapped = snapInvoicePriceGbp(t.value);
        if (snapped != null) {
          t.value = snapped.toFixed(2);
          row.price_manual = true;
          row.price_pence = Math.round(snapped * 100);
        }
        return;
      }
      if (t.classList.contains('invoice-import-product-family')) {
        const raw = String(t.value || '').trim();
        row.product_family = raw ? parseProductFamily(raw) : null;
        return;
      }
      if (t.classList.contains('invoice-import-summary')) {
        row.summary = t.value;
        return;
      }
      if (t.classList.contains('invoice-import-split-text')) {
        row.split_text = t.value;
        return;
      }
      if (t.classList.contains('invoice-import-split-default-qty')) {
        row.split_default_qty = parseInt(t.value, 10) || 1;
        return;
      }
      if (t.classList.contains('invoice-import-split-default-price')) {
        const snapped = snapInvoicePriceGbp(t.value);
        if (snapped != null) {
          t.value = snapped.toFixed(2);
          row.split_default_price_pence = Math.round(snapped * 100);
        } else {
          row.split_default_price_pence = null;
        }
        return;
      }
      if (t.classList.contains('invoice-import-split-child-disp')) {
        row.split_child_disposition = t.value;
        return;
      }
    });

    host.addEventListener('keydown', function (e) {
      const t = e.target;
      if (!t.classList || !t.classList.contains('invoice-import-price')) return;
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      const row = rowById(t.getAttribute('data-id'));
      const base = snapInvoicePriceGbp(t.value);
      const current = base != null ? base : 0;
      const next = e.key === 'ArrowUp'
        ? current + INVOICE_PRICE_STEP_GBP
        : Math.max(0, current - INVOICE_PRICE_STEP_GBP);
      t.value = next.toFixed(2);
      if (row) {
        row.price_manual = true;
        row.price_pence = Math.round(next * 100);
      }
    });

    // Focus a search box: fill its picker with the (unfiltered or current) full list if it only holds the placeholder.
    host.addEventListener('focusin', function (e) {
      const t = e.target;
      if (!t.classList || !t.getAttribute) return;
      const id = t.getAttribute('data-id');
      if (!id) return;
      const row = rowById(id);
      if (!row) return;
      if (t.classList.contains('invoice-import-link-filter')) {
        const select = host.querySelector('.invoice-import-link[data-id="' + id + '"]');
        if (select && select.options.length <= 1) select.innerHTML = linkOptionsHtml(row, row.link_filter || '');
      } else if (t.classList.contains('invoice-import-inspire-filter')) {
        const select = host.querySelector('.invoice-import-inspire[data-id="' + id + '"]');
        if (select && select.options.length <= 1) select.innerHTML = inspireOptionsHtml(row, row.inspire_filter || '');
      }
    });

    host.addEventListener('input', function (e) {
      const t = e.target;
      const id = t.getAttribute('data-id');
      if (t.classList.contains('invoice-import-link-filter')) {
        const row = rowById(id);
        const select = host.querySelector('.invoice-import-link[data-id="' + id + '"]');
        if (row) row.link_filter = t.value;
        if (row && select) select.innerHTML = linkOptionsHtml(row, t.value);
        return;
      }
      if (t.classList.contains('invoice-import-inspire-filter')) {
        const row = rowById(id);
        const select = host.querySelector('.invoice-import-inspire[data-id="' + id + '"]');
        if (row) row.inspire_filter = t.value;
        if (row && select) select.innerHTML = inspireOptionsHtml(row, t.value);
        return;
      }
      if (t.classList.contains('invoice-import-description')) {
        const row = rowById(id);
        if (row) row.description = t.value;
      }
      if (t.classList.contains('invoice-import-split-text')) {
        const row = rowById(id);
        if (row) row.split_text = t.value;
      }
      if (t.classList.contains('invoice-import-price')) {
        const row = rowById(id);
        if (!row) return;
        row.price_manual = true;
        const snapped = snapInvoicePriceGbp(t.value);
        if (snapped != null) row.price_pence = Math.round(snapped * 100);
      }
      if (t.classList.contains('invoice-import-cost')) {
        const row = rowById(id);
        if (!row) return;
        row.cost_manual = true;
        const p = parseFloat(t.value);
        if (Number.isFinite(p)) {
          row.unit_cost_pence = Math.round(p * 100);
          row.unit_net = p;
        }
      }
      if (t.classList.contains('invoice-import-cost-foreign')) {
        const row = rowById(id);
        if (!row) return;
        row.cost_manual = true;
        const p = parseFloat(t.value);
        if (Number.isFinite(p)) {
          row.unit_foreign_minor = Math.round(p * 100);
          row.unit_cost_pence = null;
          row.unit_net = p;
        }
      }
    });
  }

  /** The shared crop modal uploads product crops itself and returns the stored URL; older callers pass a data URL. */
  function uploadCroppedProductImage(row, croppedImage, successNote, hooks) {
    const render = (hooks && hooks.render) || renderPreview;
    row.image_pending = true;
    render();
    const value = String(croppedImage || '');
    const alreadyStored = /^https?:\/\//i.test(value) || value.indexOf('/r2-placeholder/') === 0;
    if (!alreadyStored) logProgress('Uploading cropped product image to storage…', { name: row.name });
    const stored = alreadyStored
      ? Promise.resolve(value)
      : window.utils.uploadAdminImage(value, 'invoice-product.jpg');
    return stored
      .then(function (url) {
        revokeSuggestedThumbBlob(row);
        row.image_url = url;
        row.notes = [successNote || 'Product image saved'];
        logProgress('Product image saved to storage', { name: row.name, url: url });
      })
      .catch(function (err) {
        row.notes = ['Upload failed: ' + err.message];
      })
      .finally(function () {
        row.image_pending = false;
        render();
      });
  }

  function bindRowFileInput() {
    const fileInput = el('invoice-import-row-file');
    if (!fileInput || fileInput._bound) return;
    fileInput._bound = true;
    fileInput.addEventListener('change', function () {
      const file = fileInput.files && fileInput.files[0];
      const rowId = fileInput._rowId;
      fileInput.value = '';
      if (!file || !rowId) return;
      const row = rowById(rowId);
      if (!row || typeof global.showCropModal !== 'function') return;
      global.showCropModal(file, function (croppedImage) {
        uploadCroppedProductImage(row, croppedImage);
      }, 336 / 220, 'product');
    });
  }

  /**
   * Frames the suggested source image in the shop product frame and saves it, so no review is needed.
   * The source stays on the row, so Adjust crop and Upload image can still replace it.
   */
  async function autoSaveSuggestedImage(row, hooks) {
    if (!row || !row.source_image_url || row.image_url) return false;
    if (!window.utils || !window.utils.productImage) return false;
    const log = (hooks && hooks.log) || appendLog;
    row.image_pending = true;
    const baseNote = row.notes && row.notes[0] ? row.notes[0] : 'Listing enriched';
    try {
      const framed = await window.utils.productImage.exportProductImageFromUrl(row.source_image_url);
      const url = await window.utils.uploadAdminImage(framed, 'invoice-product.jpg');
      revokeSuggestedThumbBlob(row);
      row.image_url = url;
      row.notes = [baseNote + '; image saved (Adjust crop or Upload image to change it)'];
      return true;
    } catch (e) {
      row.notes = [baseNote + '; image could not be saved automatically (' + e.message + '), use Review and crop'];
      log('Image auto-save failed: ' + row.name + ' · ' + e.message);
      return false;
    } finally {
      row.image_pending = false;
    }
  }

  async function autoSaveSuggestedImages(targetRows, hooks) {
    const log = (hooks && hooks.log) || appendLog;
    const render = (hooks && hooks.render) || renderPreview;
    const pending = (targetRows || []).filter(function (r) { return r.source_image_url && !r.image_url; });
    if (!pending.length) return;
    log('Saving ' + pending.length + ' suggested image(s) to the shop…');
    render();
    let saved = 0;
    let next = 0;
    async function worker() {
      while (next < pending.length) {
        const row = pending[next++];
        if (await autoSaveSuggestedImage(row, hooks)) saved++;
        render();
      }
    }
    const workers = [];
    for (let i = 0; i < Math.min(3, pending.length); i++) workers.push(worker());
    await Promise.all(workers);
    log('Images saved: ' + saved + ' of ' + pending.length + (saved < pending.length ? ' (the rest need Review and crop)' : ''));
  }

  async function openAdjustCropForRow(id, hooks) {
    const getRow = (hooks && hooks.rowById) || rowById;
    const setSt = (hooks && hooks.setStatus) || setStatus;
    const render = (hooks && hooks.render) || renderPreview;
    const row = getRow(id);
    if (!row || !row.source_image_url || typeof global.showCropModal !== 'function') return;
    if (!window.utils || !window.utils.productImage) {
      setSt('Product image tools are not loaded.', 'warn');
      return;
    }
    logProgress('Loading suggested image for review (not uploaded yet)…', { name: row.name });
    row.image_pending = true;
    render();
    try {
      const framed = await window.utils.productImage.exportProductImageFromUrl(row.source_image_url);
      row.image_pending = false;
      render();
      global.showCropModal(framed, function (croppedImage) {
        uploadCroppedProductImage(row, croppedImage, 'Product image saved after review', hooks);
      }, 336 / 220, 'product');
    } catch (e) {
      row.image_pending = false;
      setSt('Could not load source image for crop: ' + e.message, 'err');
      logProgress('Review crop failed to load source', { name: row.name, error: e.message });
      render();
    }
  }

  function applyEnrichmentApiResult(row, data) {
    if (data.display_name) row.name = String(data.display_name).trim().slice(0, 200);
    row.summary = data.summary || '';
    row.description = data.description || '';
    if (data.image_url) {
      row.source_image_url = data.image_url;
      row.source_image_confidence = data.confidence != null ? Number(data.confidence) : null;
      row.source_product_verified = data.product_verified === true;
    }
    const secs = data.duration_ms != null ? Math.round(data.duration_ms / 1000) : null;
    const srcLabel = 'web research';
    const searches = data.web_searches != null ? ', ' + data.web_searches + ' search' + (data.web_searches === 1 ? '' : 'es') : '';
    let note = 'Listing enriched (' + srcLabel + searches + (secs != null ? ', ' + secs + 's' : '') + ')';
    if (data.copy_claims && data.copy_claims.total) {
      note += '; copy claims ' + data.copy_claims.supported + ' of ' + data.copy_claims.total + ' source-checked';
      if (data.copy_verified === false && data.unsupported_claims && data.unsupported_claims.length) {
        note += ' (' + data.unsupported_claims.length + ' not found on source pages)';
      }
    }
    if (data.image_url) {
      note += '; image from ' + imageSourceLabel(data.image_source, true);
      if (data.image_vision === 'match') note += ' (visually confirmed)';
      else if (data.image_vision === 'no_match') note += ' (vision could not confirm this product)';
    } else if (data.image_rejected) {
      note += '; no image found (' + data.image_rejected + ')';
    }
    if (row.inspire_product_ids && row.inspire_product_ids.length) {
      const names = row.inspire_product_ids.map(function (pid) {
        const prod = productList.find(function (p) { return Number(p.id) === Number(pid); });
        return prod ? String(prod.name) : ('product ' + pid);
      });
      note += '; wording inspired by ' + names.join(', ');
    }
    row.notes = [note];
    return { secs: secs, srcLabel: srcLabel };
  }

  async function generateCopyForRowInternal(row, quiet, batchMeta, onSearchLimit, hooks) {
    if (!row || row.copy_pending) return false;
    const setSt = (hooks && hooks.setStatus) || setStatus;
    const log = (hooks && hooks.log) || appendLog;
    const render = (hooks && hooks.render) || renderPreview;
    row.copy_pending = true;
    render();
    const batchLabel = batchMeta && batchMeta.total
      ? '(' + batchMeta.index + '/' + batchMeta.total + ') '
      : '';
    const started = Date.now();
    logProgress('Enrichment started ' + batchLabel + row.name, {
      ean: row.ean || null,
      category: row.category || null
    });
    try {
      if (!quiet) {
        setSt('Enriching listing (research, copy and revision can take a few minutes)…', 'info');
      }
      const data = await apiNdjson('/admin/invoice-import/generate-copy', {
        timeoutMs: 8 * 60 * 1000,
        body: JSON.stringify({
          name: row.name,
          ean: row.ean || null,
          sku: row.sku || null,
          category: row.category || null,
          inspire_product_ids: (row.inspire_product_ids || []).map(function (x) { return parseInt(x, 10); }).filter(function (x) { return x > 0; }).slice(0, 5)
        })
      }, function (message) { log(message); });
      const meta = applyEnrichmentApiResult(row, data);
      if (data.image_url && !row.image_url) await autoSaveSuggestedImages([row], hooks);
      logProgress('Enrichment API done ' + batchLabel + row.name, {
        ms: Date.now() - started,
        copy_source: data.copy_source,
        web_searches: data.web_searches != null ? data.web_searches : null,
        copy_verified: data.copy_verified != null ? data.copy_verified : null,
        unsupported_claims: data.unsupported_claims ? data.unsupported_claims.length : 0,
        source_copy_count: data.source_copy_count != null ? data.source_copy_count : null,
        source_url: data.source_url || null,
        suggested_image: !!data.image_url,
        image_source: data.image_source || null,
        image_vision: data.image_vision || null,
        image_rejected: data.image_rejected || null,
        product_verified: data.product_verified,
        saved_to_storage: !!row.image_url
      });
      if (data.image_url && !row.image_url) {
        logProgress('Suggested source image not saved (use Review and crop to save)', {
          name: row.name,
          confidence: data.confidence,
          product_verified: data.product_verified
        });
      }
      if (!quiet) {
        setSt(
          'Listing updated for: ' + row.name +
          (meta.secs != null ? ' (' + meta.secs + 's, ' + meta.srcLabel + ')' : ''),
          'ok'
        );
      }
      if (data.web_search_ms != null) {
        log(
          (quiet ? row.name + ': ' : 'Enrichment timing: ') +
          'web search ' + Math.round(data.web_search_ms / 1000) + 's, total ' + (meta.secs || '?') + 's'
        );
      } else if (quiet) {
        log('Enrichment OK: ' + row.name + (row.source_image_url && !row.image_url ? ' (suggested image)' : '') + (row.image_url ? ' (saved)' : ''));
      }
      logProgress('Enrichment complete ' + batchLabel + row.name, {
        ms: Date.now() - started,
        has_shop_image: !!row.image_url
      });
      return true;
    } catch (e) {
      logProgress('Enrichment failed ' + batchLabel + row.name, {
        ms: Date.now() - started,
        error: e.message
      });
      if (!quiet) {
        setSt('Listing enrichment failed: ' + e.message, 'err');
      }
      if (typeof onSearchLimit === 'function') onSearchLimit(e.message);
      log('Enrichment failed: ' + row.name + ' — ' + e.message);
      return false;
    } finally {
      row.copy_pending = false;
      render();
    }
  }

  async function enrichSelectedRows() {
    const targets = rows.filter(rowEligibleForEnrichment);
    if (!targets.length) {
      setStatus('No lines selected for enrichment. Tick Enrich on shop lines first.', 'warn');
      return;
    }
    const sets = buildListingSets(targets);
    busy = true;
    renderPreview();
    logProgress('Enrichment batch starting', {
      lines: targets.length,
      sets: sets.length,
      plan: describeEnrichPlan(sets)
    });
    appendLog('Enriching ' + targets.length + ' line(s) in ' + sets.length + ' batch(es)…');
    appendEnrichPlanLog(sets);
    const batchStarted = Date.now();
    let ok = 0;
    let haltBatch = false;
    function noteSearchLimit(message) {
      if (haltBatch) return;
      if (!/refused further web searches|web_search rate limit/i.test(String(message || ''))) return;
      haltBatch = true;
      appendLog('Stopped the rest of this batch. ' + message);
    }
    try {
      for (let si = 0; si < sets.length; si++) {
        if (haltBatch) break;
        const set = sets[si];
        if (set.mode === 'family') {
          setStatus(
            'Harmonised family set (' + (si + 1) + ' of ' + sets.length + '): ' + set.rows.length + ' lines…',
            'info'
          );
          ok += await enrichFamilySetInternal(set, true, noteSearchLimit);
        } else {
          const r = set.rows[0];
          appendLog('Single-line enrich (not harmonised): ' + r.name);
          setStatus(
            'Enriching single (' + (si + 1) + ' of ' + sets.length + '): ' + r.name + '…',
            'info'
          );
          logProgress('Single-line enrich started', { name: r.name, ean: r.ean || null, set: set.setId });
          const success = await generateCopyForRowInternal(r, true, {
            index: si + 1,
            total: sets.length
          }, noteSearchLimit);
          if (success) ok++;
        }
      }
      logProgress('Enrichment batch finished', {
        ok: ok,
        total: targets.length,
        ms: Date.now() - batchStarted
      });
      setStatus(
        'Listing enrichment finished for ' + ok + ' of ' + targets.length + ' selected line(s). Review images before import.',
        ok ? 'ok' : 'warn'
      );
    } finally {
      busy = false;
      renderPreview();
    }
  }

  async function generateCopyForRow(id) {
    const row = rowById(id);
    if (!row) return;
    if (!rowCanOfferEnrichment(row)) {
      setStatus('This line is not eligible for listing enrichment.', 'warn');
      return;
    }
    await generateCopyForRowInternal(row, false);
  }

  async function expandSplitForRow(parentId) {
    syncSplitDraftsFromDom();
    const parent = rowById(parentId);
    if (!parent || parent.disposition !== 'split_parent') return;
    if (parentHasChildren(parent.id)) {
      const ok = window.confirm('Replace existing split children for this line?');
      if (!ok) return;
      rows = rows.filter(function (r) { return r.parent_id !== parent.id; });
    }
    const text = String(parent.split_text || '').trim();
    const defaultQty = parseInt(parent.split_default_qty, 10) || 1;
    const childDisp = parent.split_child_disposition || 'shop';
    if (!text) {
      setStatus('Paste bundle line text in the split panel for this row first.', 'warn');
      return;
    }
    busy = true;
    setStatus('Expanding bundle lines for: ' + parent.name + '…', 'info');
    renderPreview();
    try {
      const data = await api('/admin/invoice-import/expand-split', {
        method: 'POST',
        body: JSON.stringify({
          text: text,
          default_quantity: defaultQty
        })
      });
      const childLines = data.lines || [];
      const qtys = childLines.map(function (l) { return l.quantity || defaultQty; });
      const parentUnit = isForeignInvoice() ? rowForeignMinor(parent) : parent.unit_cost_pence;
      const unitCosts = allocateSplitUnitCosts(parentUnit, parent.quantity, qtys);
      const mult = multiplierValue();
      const defaultSellPence =
        parent.split_default_price_pence != null && parent.split_default_price_pence > 0
          ? parent.split_default_price_pence
          : null;
      const parentIndex = rows.findIndex(function (r) { return r.id === parent.id; });
      const bundleFamilyId = nextProductFamilyId();
      const parentCategory = parent.category || '';
      const newChildren = [];
      childLines.forEach(function (line, i) {
        const ean = normalizeEan(line.ean);
        const existing = ean ? productByEan[ean] : null;
        const listed = existing && (existing.catalog_status || 'listed') === 'listed' && Number(existing.is_active) === 1;
        const unitPence = unitCosts[i];
        const unitNet = unitPence != null ? unitPence / 100 : parent.unit_net;
        const childRow = {
          id: newRowId(),
          include: true,
          enrich: false,
          disposition: 'split_child',
          parent_id: parent.id,
          child_disposition: childDisp,
          name: line.name,
          ean: ean,
          sku: line.sku || '',
          quantity: qtys[i],
          unit_net: unitNet,
          unit_cost_pence: isForeignInvoice() ? null : unitPence,
          unit_foreign_minor: isForeignInvoice() ? unitPence : null,
          price_pence:
            defaultSellPence != null
              ? defaultSellPence
              : retailPricePence(unitNet, mult),
          price_manual: defaultSellPence != null,
          cost_manual: true,
          category: parentCategory,
          summary: '',
          description: '',
          image_url: '',
          source_image_url: '',
          source_image_confidence: null,
          source_product_verified: false,
          image_pending: false,
          copy_pending: false,
          existing_listed: !!listed,
          existing_product_id: existing ? existing.id : null,
          override_listing: false,
          link_product_id: null,
          link_product_name: '',
          link_filter: '',
          inspire_product_ids: [],
          inspire_filter: '',
          notes: ['Split from ' + parent.name],
          split_text: '',
          split_default_qty: 1,
          split_default_price_pence: null,
          split_child_disposition: 'shop',
          listing_set_id: null,
          product_family: bundleFamilyId
        };
        childRow.enrich = childDisp === 'shop';
        newChildren.push(childRow);
      });
      if (parentIndex >= 0) {
        rows.splice(parentIndex + 1, 0, ...newChildren);
      } else {
        rows.push.apply(rows, newChildren);
      }
      parent.include = false;
      setStatus('Added ' + childLines.length + ' split line(s) for ' + parent.name + ' (family #' + bundleFamilyId + ').', 'ok');
      renderPreview();
    } catch (e) {
      setStatus('Split failed: ' + e.message, 'err');
    } finally {
      busy = false;
      renderPreview();
    }
  }

  /** Loads /admin/products into productByEan (and seeds the category picker catalog); returns the EAN map. */
  async function loadProductsIndex() {
    try {
      const list = await api('/admin/products');
      indexProducts(Array.isArray(list) ? list : []);
    } catch (_) {
      indexProducts([]);
    }
    return productByEan;
  }

  async function loadProductsForMatch() {
    await loadProductsIndex();
  }

  async function parseInvoice() {
    setStatus('Preparing invoice…', 'info');
    const fileInput = el('invoice-import-pdf');
    const file = fileInput && fileInput.files && fileInput.files[0];
    if (!file) {
      setStatus('Choose a PDF invoice first.', 'warn');
      return;
    }
    busy = true;
    setStatus('Running Mistral OCR…', 'info');
    el('invoice-import-log').innerHTML = '';
    logProgress('Parse started', { file: file.name, size_kb: Math.round(file.size / 1024) });
    try {
      const dataUrl = await readFileAsDataUrl(file);
      await loadProductsForMatch();
      logProgress('OCR request sending…');
      const ocrStarted = Date.now();
      const data = await api('/admin/invoice-import/parse', {
        method: 'POST',
        body: JSON.stringify({ pdf_base64: dataUrl })
      });
      logProgress('OCR finished', {
        ms: Date.now() - ocrStarted,
        lines: (data.lines || []).length,
        supplier: data.supplier_name || null
      });
      if (data.supplier_name && el('invoice-import-supplier') && !el('invoice-import-supplier').value.trim()) {
        el('invoice-import-supplier').value = data.supplier_name;
      }
      if (data.invoice_reference && el('invoice-import-reference') && !el('invoice-import-reference').value.trim()) {
        el('invoice-import-reference').value = data.invoice_reference;
      }
      if (data.invoice_date && el('invoice-import-received-date') && !el('invoice-import-received-date').value) {
        el('invoice-import-received-date').value = data.invoice_date;
      }
      invoiceCurrency = normalizeInvoiceCurrencyCode(data.currency);
      updateSettlementFieldVisibility();
      rows = buildRowsFromParse(data);
      renderPreview();
      setStatus(
        'Parsed ' + rows.length + ' line(s). Set disposition and splits, tick Enrich on shop lines, then Enrich selected.',
        'ok'
      );
    } catch (e) {
      logProgress('Parse failed', { error: e.message });
      setStatus('Parse failed: ' + e.message, 'err');
    } finally {
      busy = false;
      renderPreview();
    }
  }

  function sessionPaidBody() {
    const paidFrom = el('invoice-import-paid-from') && el('invoice-import-paid-from').value;
    const received = el('invoice-import-received-date') && el('invoice-import-received-date').value;
    return {
      paid_from: paidFrom || null,
      paid_date: paidFrom ? ((el('invoice-import-paid-date') && el('invoice-import-paid-date').value) || received) : null
    };
  }

  async function uploadReceipt(file) {
    const dataUrl = await readFileAsDataUrl(file);
    const data = await api('/admin/finance/receipts', {
      method: 'POST',
      body: JSON.stringify({ file: dataUrl, filename: file.name })
    });
    return data;
  }

  function withBundle(payload, r) {
    const parent = r.disposition === 'split_child' ? rowById(r.parent_id) : null;
    if (parent) {
      payload.bundle_name = parent.name;
      payload.bundle_ean = parent.ean || null;
      payload.bundle_quantity = parent.quantity || null;
    }
    return payload;
  }

  function buildLinePayload(r) {
    return withBundle(buildLinePayloadBase(r), r);
  }

  function buildLinePayloadBase(r) {
    if (global.ShopImportLinePayload) {
      return ShopImportLinePayload.fromInvoiceRow(r, {
        isEventLine: isEventLine,
        isForeignInvoice: isForeignInvoice,
        foreignMinor: rowForeignMinor
      });
    }
    const payload = {
      entry_method: 'manual',
      quantity: r.quantity,
      ean: r.ean || null
    };
    if (isForeignInvoice()) {
      payload.unit_foreign_minor = rowForeignMinor(r);
    } else {
      payload.unit_cost_pence = r.unit_cost_pence;
    }
    if (isEventLine(r)) {
      payload.disposition = 'event_write_off';
      if (r.existing_product_id) {
        payload.product_id = r.existing_product_id;
      } else {
        payload.name = r.name;
      }
      return payload;
    }
    if (r.link_product_id) {
      payload.product_id = parseInt(r.link_product_id, 10);
      return payload;
    }
    if (r.existing_listed && !r.override_listing) {
      payload.product_id = r.existing_product_id;
      return payload;
    }
    payload.name = r.name;
    payload.price_pence = r.price_pence;
    payload.category = global.ShopCategories
      ? ShopCategories.normalizeField(r.category)
      : r.category;
    payload.summary = (r.summary || r.name).slice(0, 500);
    if (r.description) payload.description = r.description;
    if (r.image_url) payload.image_url = r.image_url;
    if (r.existing_listed && r.override_listing) {
      payload.product_id = r.existing_product_id;
    }
    return payload;
  }

  async function importRows() {
    const supplier = String(el('invoice-import-supplier') && el('invoice-import-supplier').value || '').trim();
    const receivedDate = el('invoice-import-received-date') && el('invoice-import-received-date').value;
    if (!supplier || !receivedDate) {
      setStatus('Supplier and receipt date are required.', 'warn');
      return;
    }
    const toImport = rowsEligibleForImport();
    if (!toImport.length) {
      setStatus(importBlockerMessage() || 'No valid rows to import.', 'warn');
      return;
    }
    if (isForeignInvoice() && !settlementGbpPenceFromDom()) {
      setStatus('Enter the amount paid in GBP for this invoice.', 'warn');
      return;
    }
    const file = el('invoice-import-pdf') && el('invoice-import-pdf').files && el('invoice-import-pdf').files[0];
    if (!file) {
      setStatus('Choose the invoice PDF. It is saved as the receipt for this import.', 'warn');
      return;
    }

    const costField = isForeignInvoice() ? 'unit_foreign_minor' : 'unit_cost_pence';
    const noCost = toImport.filter(function (r) {
      const v = buildLinePayload(r)[costField];
      return !(Number.isInteger(v) && v >= 0);
    });
    if (noCost.length) {
      setStatus(
        noCost.length + ' line(s) have no unit cost: ' +
        noCost.slice(0, 5).map(function (r) { return r.name; }).join('; ') +
        (noCost.length > 5 ? '; …' : '') + '. Enter a cost for each before importing.',
        'warn'
      );
      return;
    }

    busy = true;
    el('invoice-import-log').innerHTML = '';
    setStatus('Creating import session…', 'info');
    renderPreview();

    try {
      const uploaded = await uploadReceipt(file);

      const sessionBody = Object.assign({
        supplier: supplier,
        received_date: receivedDate,
        reference: (el('invoice-import-reference') && el('invoice-import-reference').value) || null,
        notes: (el('invoice-import-notes') && el('invoice-import-notes').value) || 'Supplier invoice import',
        receipt_url: uploaded.url,
        receipt_key: uploaded.key,
        invoice_currency: invoiceCurrency
      }, sessionPaidBody());
      if (isForeignInvoice()) {
        sessionBody.settlement_amount_pence = settlementGbpPenceFromDom();
      }
      const session = await api('/admin/finance/import-sessions', {
        method: 'POST',
        body: JSON.stringify(sessionBody)
      });

      const sessionId = session.id;
      appendLog('Session #' + sessionId + ' created.');

      const linePayloads = toImport.map(function (r) { return buildLinePayload(r); });
      let batch;
      try {
        batch = await api('/admin/finance/import-sessions/' + sessionId + '/lines/batch', {
          method: 'POST',
          body: JSON.stringify({ lines: linePayloads })
        });
        (batch.lines || []).forEach(function (_line, i) {
          appendLog('Added: ' + toImport[i].name + (isEventLine(toImport[i]) ? ' (event write-off)' : ''));
        });
      } catch (e) {
        appendLog('Batch import failed: ' + e.message);
        throw e;
      }

      // Only existing products being updated get the amend pop-up; newly created
      // products simply get the invoiced quantity as their stock.
      const amended = {};
      (batch.lines || []).forEach(function (res, i) {
        if (!res || res.created_product || res.event_write_off || !res.product_id) return;
        amended[String(res.product_id)] = {
          product_id: res.product_id,
          name: res.product_name || toImport[i].name,
          stock_quantity: Number(res.stock_quantity) || 0
        };
      });
      const amendList = Object.keys(amended).map(function (k) { return amended[k]; });
      if (amendList.length && global.ShopFinance && typeof global.ShopFinance.openAmendStockQuantity === 'function') {
        global.ShopFinance.openAmendStockQuantity(amendList);
      }

      setStatus('Import finished. Open the stock import session below to review.', 'ok');
      if (global.ShopFinance && typeof ShopFinance.refreshImportSessions === 'function') {
        ShopFinance.refreshImportSessions(sessionId);
      }
    } catch (e) {
      setStatus('Import failed: ' + e.message, 'err');
    } finally {
      busy = false;
      renderPreview();
    }
  }

  function bind() {
    if (bind._done) return;
    bind._done = true;
    bindPreviewEvents();
    bindRowFileInput();
    const on = function (id, evt, fn) {
      const node = el(id);
      if (node) node.addEventListener(evt, fn);
    };
    on('invoice-import-parse', 'click', parseInvoice);
    on('invoice-import-enrich-selected', 'click', enrichSelectedRows);
    on('invoice-import-multiplier', 'change', renderPreview);
    on('invoice-import-supplier', 'input', renderPreview);
    on('invoice-import-received-date', 'change', renderPreview);
    on('invoice-import-settlement-gbp', 'input', renderPreview);
    on('invoice-import-commit', 'click', importRows);
  }

  function init() {
    if (!el('invoice-import-card')) return;
    bind();
    sessionStorage.removeItem(MISTRAL_KEY_STORAGE);
    if (el('invoice-import-multiplier') && !el('invoice-import-multiplier').value) {
      el('invoice-import-multiplier').value = String(DEFAULT_MULTIPLIER);
    }
    updateSettlementFieldVisibility();
    if (el('invoice-import-received-date') && !el('invoice-import-received-date').value) {
      const d = new Date();
      el('invoice-import-received-date').value =
        d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }
  }

  global.ShopInvoiceImportAdmin = {
    init: init,
    // Shared listing-row blocks, reused by the pre-invoice card (shopPreInvoiceAdmin.js).
    // Row helpers take the same row field names; DOM-bound ones accept optional hooks
    // ({ setStatus, log, render, rowById }) so another card can supply its own.
    api: api,
    apiNdjson: apiNdjson,
    normalizeEan: normalizeEan,
    imageSourceLabel: imageSourceLabel,
    applyEnrichmentApiResult: applyEnrichmentApiResult,
    setRowEan: setRowEan,
    rowThumbHtml: rowThumbHtml,
    revokeSuggestedThumbBlob: revokeSuggestedThumbBlob,
    hydrateSuggestedImageThumbs: hydrateSuggestedImageThumbs,
    mountCategoryPickers: mountCategoryPickers,
    autoSaveSuggestedImage: autoSaveSuggestedImage,
    autoSaveSuggestedImages: autoSaveSuggestedImages,
    uploadCroppedProductImage: uploadCroppedProductImage,
    openAdjustCropForRow: openAdjustCropForRow,
    generateCopyForRowInternal: generateCopyForRowInternal,
    applyInvoiceImportTabOrder: applyInvoiceImportTabOrder,
    loadProductsIndex: loadProductsIndex
  };
})(typeof window !== 'undefined' ? window : globalThis);
