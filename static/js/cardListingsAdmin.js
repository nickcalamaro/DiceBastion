/**
 * Cards-for-sale admin module (admin dashboard "Cards" tab).
 * Drag-and-drop a ManaBox CSV export, import it via POST /admin/cards/import,
 * then manage listings (price edit locks the price) and review import history.
 */
(function (global) {
  let pendingFile = null;

  function $(id) { return document.getElementById(id); }

  function escapeHtml(s) {
    if (s == null) return '';
    return String(s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
  }

  function api(path, options) {
    return window.utils.adminFetchJson(path, options || {});
  }

  function setStatus(message, kind) {
    const el = $('card-csv-status');
    if (!el) return;
    el.style.display = message ? 'block' : 'none';
    el.textContent = message || '';
    const colors = {
      info: { bg: 'rgba(var(--color-primary-50), 0.5)', color: 'rgb(var(--color-neutral-800))' },
      ok: { bg: '#ecfdf5', color: '#065f46' },
      warn: { bg: '#fffbeb', color: '#92400e' },
      err: { bg: '#fee2e2', color: '#991b1b' }
    };
    const c = colors[kind] || colors.info;
    el.style.background = c.bg;
    el.style.color = c.color;
  }

  function fmtPrice(pence) {
    if (pence == null || pence === '') return 'POA';
    return '£' + (Number(pence) / 100).toFixed(2);
  }

  function looksLikeCsvName(name) {
    return /\.csv$/i.test(String(name || ''));
  }

  function pickFile(file) {
    if (!file) return;
    if (!looksLikeCsvName(file.name) && file.type && !/csv/i.test(file.type)) {
      setStatus('That does not look like a CSV file (' + file.name + ').', 'err');
      return;
    }
    pendingFile = file;
    const label = $('card-csv-file-label');
    if (label) label.textContent = file.name + ' (' + Math.max(1, Math.round(file.size / 1024)) + ' KB) — Import to apply';
    setStatus('File selected: ' + file.name + '. Press "Import CSV" to process it.', 'info');
  }

  async function importPending() {
    if (!pendingFile) {
      setStatus('Drop a ManaBox CSV export first.', 'err');
      return;
    }
    const btn = $('card-csv-import-btn');
    if (btn) btn.disabled = true;
    try {
      const text = await pendingFile.text();
      if (!text.trim()) {
        setStatus('The file is empty.', 'err');
        return;
      }
      setStatus('Importing ' + pendingFile.name + '…', 'info');
      const result = await api('/admin/cards/import', {
        method: 'POST',
        headers: { 'Content-Type': 'text/csv' },
        body: text
      });
      const errors = Array.isArray(result.errors) ? result.errors : [];
      const updated = Number(result.rows_updated) || 0;
      const added = Number(result.rows_added) || 0;
      let msg = `${updated} card${updated === 1 ? '' : 's'} updated, ${added} card${added === 1 ? '' : 's'} added` +
        (result.rows_skipped ? `, ${result.rows_skipped} skipped` : '') +
        ` (from ${pendingFile.name}, ${result.rows_seen} row${result.rows_seen === 1 ? '' : 's'} seen).`;
      if (errors.length) msg += '\n' + errors.slice(0, 20).join('\n');
      setStatus(msg, errors.length ? (result.rows_upserted ? 'warn' : 'err') : 'ok');
      await loadListings();
      await loadImports();
    } catch (e) {
      setStatus('Import failed: ' + (e && e.message ? e.message : e), 'err');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function loadListings() {
    const container = $('card-listings-list');
    if (!container) return;
    container.innerHTML = '<p class="admin-text-muted">Loading…</p>';
    try {
      const data = await api('/admin/cards/listings');
      renderListings(data.listings || []);
    } catch (e) {
      container.innerHTML = '<p class="admin-text-muted">Could not load listings: ' + escapeHtml(e.message || e) + '</p>';
    }
  }

  function renderListings(listings) {
    const container = $('card-listings-list');
    if (!listings.length) {
      container.innerHTML = '<p class="admin-text-muted">No cards listed yet. Import a ManaBox CSV above.</p>';
      return;
    }
    const rows = listings.map(l => {
      const priceInput = l.ask_price_pence != null
        ? (Number(l.ask_price_pence) / 100).toFixed(2)
        : '';
      return `<tr data-id="${l.id}">
<td>${l.image_url ? `<img src="${escapeHtml(l.image_url)}" alt="" style="width:36px;height:50px;object-fit:contain;">` : ''}</td>
<td>${escapeHtml(l.name)}<br><small class="admin-text-small">${escapeHtml([l.set_code, l.collector_number].filter(Boolean).join(' · '))}${l.foil ? ' · foil' : ''} · ${escapeHtml(l.condition)} · ${escapeHtml(l.language)} · qty ${l.quantity}</small></td>
<td><input type="number" step="0.01" min="0" class="form-input card-price-input" value="${priceInput}" placeholder="POA" style="max-width: 7rem;" ${l.ask_price_locked ? 'title="Manually priced (locked)"' : ''}></td>
<td>${l.ask_price_locked ? '<span class="team-tag team-tag-primary">locked</span> ' : ''}${l.is_active ? '' : '<span class="team-tag team-tag-neutral">hidden</span>'}</td>
<td>
<button type="button" class="btn btn-secondary card-save-btn" style="padding: 0.25rem 0.75rem;">Save price</button>
<button type="button" class="btn btn-secondary card-del-btn" style="padding: 0.25rem 0.75rem;">Remove</button>
</td>
</tr>`;
    }).join('');
    container.innerHTML = `<div style="overflow-x:auto;"><table class="admin-table" style="width:100%; border-collapse: collapse;">
<thead><tr><th></th><th>Card</th><th>Ask (GBP)</th><th></th><th></th></tr></thead>
<tbody>${rows}</tbody></table></div>`;

    container.querySelectorAll('tr[data-id]').forEach(tr => {
      const id = tr.dataset.id;
      tr.querySelector('.card-save-btn')?.addEventListener('click', async () => {
        const val = tr.querySelector('.card-price-input')?.value;
        const pence = val === '' || val == null ? null : Math.round(parseFloat(val) * 100);
        try {
          await api(`/admin/cards/listings/${id}`, {
            method: 'PATCH',
            body: JSON.stringify({ ask_price_pence: pence })
          });
          await loadListings();
        } catch (e) {
          alert('Save failed: ' + (e.message || e));
        }
      });
      tr.querySelector('.card-del-btn')?.addEventListener('click', async () => {
        const name = tr.querySelector('td:nth-child(2)')?.textContent?.trim() || ('#' + id);
        if (!confirm('Remove this listing from the shop?\n\n' + name)) return;
        try {
          await api(`/admin/cards/listings/${id}`, { method: 'DELETE' });
          await loadListings();
        } catch (e) {
          alert('Remove failed: ' + (e.message || e));
        }
      });
    });
  }

  async function loadImports() {
    const container = $('card-imports-list');
    if (!container) return;
    container.innerHTML = '<p class="admin-text-muted">Loading…</p>';
    try {
      const data = await api('/admin/cards/imports');
      const imports = data.imports || [];
      if (!imports.length) {
        container.innerHTML = '<p class="admin-text-muted">No imports yet.</p>';
        return;
      }
      container.innerHTML = `<div style="overflow-x:auto;"><table style="width:100%; border-collapse: collapse; font-size: 0.875rem;">
<thead><tr><th>When</th><th>File</th><th>Rows</th><th>Status</th><th>Notes</th></tr></thead>
<tbody>${imports.slice(0, 50).map(i => `<tr>
<td style="white-space:nowrap;">${escapeHtml((i.created_at || '').replace('T', ' ').slice(0, 16))}</td>
<td>${escapeHtml(i.file_names || '')}</td>
<td>${i.rows_upserted}/${i.rows_seen}${i.rows_skipped ? ` (${i.rows_skipped} skipped)` : ''}${i.rows_updated != null ? ` — ${i.rows_updated} updated, ${i.rows_added} added` : ''}</td>
<td>${escapeHtml(i.status)}</td>
<td>${escapeHtml(i.errors || '')}</td>
</tr>`).join('')}</tbody></table></div>`;
    } catch (e) {
      container.innerHTML = '<p class="admin-text-muted">Could not load imports: ' + escapeHtml(e.message || e) + '</p>';
    }
  }

  async function loadSettings() {
    const input = $('card-fx-rate');
    if (!input) return;
    try {
      const data = await api('/admin/cards/settings');
      input.value = Number(data.gbp_per_eur) > 0 ? data.gbp_per_eur : '';
    } catch (e) {
      const status = $('card-fx-status');
      if (status) status.textContent = 'Could not load the rate: ' + (e.message || e);
    }
  }

  async function saveSettings() {
    const input = $('card-fx-rate');
    const status = $('card-fx-status');
    if (!input) return;
    const value = parseFloat(input.value);
    if (!Number.isFinite(value) || value <= 0 || value > 100) {
      if (status) status.textContent = 'Enter a rate between 0.01 and 100.';
      return;
    }
    try {
      const data = await api('/admin/cards/settings', {
        method: 'PUT',
        body: JSON.stringify({ gbp_per_eur: value })
      });
      if (status) status.textContent = 'Saved. New imports price EUR cards at ×' + data.gbp_per_eur + '.';
    } catch (e) {
      if (status) status.textContent = 'Save failed: ' + (e.message || e);
    }
  }

  function init() {
    const drop = $('card-csv-drop');
    const fileInput = $('card-csv-file');
    if (drop) {
      ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => {
        e.preventDefault();
        drop.classList.add('card-drop-active');
      }));
      ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => {
        e.preventDefault();
        drop.classList.remove('card-drop-active');
      }));
      drop.addEventListener('drop', e => {
        const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        pickFile(file);
      });
      drop.addEventListener('click', () => fileInput && fileInput.click());
    }
    fileInput?.addEventListener('change', () => pickFile(fileInput.files && fileInput.files[0]));
    $('card-csv-import-btn')?.addEventListener('click', importPending);
    $('card-fx-save-btn')?.addEventListener('click', saveSettings);
    $('card-listings-refresh-btn')?.addEventListener('click', loadListings);
    $('card-imports-refresh-btn')?.addEventListener('click', loadImports);
    loadListings();
    loadImports();
    loadSettings();
  }

  global.CardListingsAdmin = { init, load: () => { loadListings(); loadImports(); loadSettings(); } };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(typeof window !== 'undefined' ? window : globalThis);
