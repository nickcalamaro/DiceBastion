/**
 * Shop and events accounts (owner-only tab) plus Receive stock / Write off dialogs.
 * Kept outside Hugo markdown to avoid Goldmark mangling.
 *
 * ShopFinance.init({ apiBase, token, isOwner, onStockChanged }) once; ShopFinance.load() when the tab opens.
 */
(function (global) {
  const EXPENSE_LABELS = {
    event_costs: 'Event costs',
    event_goods: 'Event costs',
    postage: 'Postage and delivery',
    packaging: 'Packaging',
    supplies: 'Supplies',
    software: 'Software and subscriptions',
    other: 'Other'
  };
  const PAID_FROM_LABELS = { bank: 'Bank', cash: 'Cash', owner: "Owner's bank" };
  const ERROR_MESSAGES = {
    invalid_quantity: 'Enter a quantity of 1 or more.',
    invalid_unit_cost: 'Enter a valid cost per unit.',
    missing_supplier: 'Enter the supplier.',
    insufficient_stock: 'There is not enough stock to write off that many.',
    product_not_cost_tracked: 'This product has no cost batches yet.',
    bill_not_found: 'That supplier bill no longer exists.',
    invalid_bill_date: 'Enter a valid bill date.',
    invalid_total: 'Enter a valid bill total.',
    invalid_expense_date: 'Enter a valid expense date.',
    invalid_category: 'Choose a category.',
    invalid_amount: 'Enter a valid amount greater than zero.',
    invalid_paid_date: 'Enter a valid paid date.',
    invalid_date: 'Enter a valid date.',
    invalid_type: 'Choose money in or money out.',
    invalid_books_start_date: 'Enter a valid start date.',
    forbidden: 'This is only available to the accounts owner.',
    session_not_found: 'That import session no longer exists.',
    line_not_found: 'That line no longer exists.',
    line_already_used: 'Some of that stock has already been sold or written off, so the line cannot be removed.',
    missing_name: 'Enter the product name.',
    missing_price: 'Enter the selling price.',
    ean_already_exists: 'That EAN is already used by another product.',
    invalid_receipt: 'The receipt link is not valid.',
    missing_receipt: 'Add a photo or PDF of the receipt.',
    missing_description: 'Enter a description.',
    receipt_not_found: 'That receipt is not on file.',
    invalid_file: 'Choose a photo or PDF of the receipt.',
    unsupported_file: 'Receipts must be a JPEG, PNG, WEBP, GIF or PDF.',
    file_too_large: 'That receipt is larger than 8 MB.',
    upload_failed: 'The receipt could not be uploaded.',
    not_owed_to_owner: 'This is no longer owed to the owner.',
    not_found: 'That invoice or expense no longer exists.',
    invalid_kind: 'Unknown item kind.'
  };

  let opts = null;
  let bound = false;
  let pnlData = null;
  let bsData = null;
  let bills = [];
  let expenses = [];
  let owedToOwner = null;
  let writeOffs = [];
  let sessions = [];
  let openSessionId = null;
  let sessionLines = [];
  let productChoices = null;

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------

  function el(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function gbp(pence) {
    return new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format((Number(pence) || 0) / 100);
  }

  function pct(ratio) {
    return ratio == null || !Number.isFinite(ratio) ? '-' : (ratio * 100).toFixed(1) + '%';
  }

  function toPence(value) {
    const s = String(value == null ? '' : value).trim();
    if (s === '') return null;
    const n = Number(s);
    if (!Number.isFinite(n) || n < 0) return null;
    return Math.round(n * 100);
  }

  function pad(n) { return String(n).padStart(2, '0'); }

  function isoDate(d) {
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function today() { return isoDate(new Date()); }

  function formatDate(iso) {
    if (!iso) return '-';
    const d = new Date(String(iso).slice(0, 10) + 'T12:00:00');
    if (isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function setStatus(text) {
    const s = el('finance-status');
    if (s) s.textContent = text || '';
  }

  function errorText(data, fallback) {
    return (data && ERROR_MESSAGES[data.error]) || (data && data.error) || fallback || 'Something went wrong.';
  }

  async function api(path, options) {
    const o = options || {};
    const headers = { 'X-Session-Token': opts.token() || '' };
    if (o.body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(opts.apiBase() + path, {
      method: o.method || 'GET',
      headers: headers,
      body: o.body !== undefined ? JSON.stringify(o.body) : undefined
    });
    const data = await res.json().catch(function () { return {}; });
    if (!res.ok) {
      const err = new Error(errorText(data, res.statusText));
      err.data = data;
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function downloadCsv(filename, rows) {
    const text = rows.map(function (r) {
      return r.map(function (v) { return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; }).join(',');
    }).join('\n');
    const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function poundsCsv(pence) { return ((Number(pence) || 0) / 100).toFixed(2); }

  const NUM = 'text-align: right; white-space: nowrap;';

  function table(head, rowsHtml, emptyText, footHtml) {
    return '<div class="table-wrapper"><div style="overflow-x: auto;"><table><thead><tr>' +
      head.map(function (h) {
        return '<th' + (h.num ? ' style="' + NUM + '"' : '') + '>' + (h.raw ? h.label : esc(h.label)) + '</th>';
      }).join('') +
      '</tr></thead><tbody>' +
      (rowsHtml || '<tr><td colspan="' + head.length + '" class="admin-text-center admin-text-muted" style="padding: 1.5rem;">' + esc(emptyText || 'Nothing yet.') + '</td></tr>') +
      '</tbody>' + (footHtml ? '<tfoot>' + footHtml + '</tfoot>' : '') + '</table></div></div>';
  }

  function statementRow(label, pence, opts2) {
    const o = opts2 || {};
    const style = o.total ? 'font-weight: 600; border-top: 2px solid rgb(var(--color-neutral-300));' : '';
    const indent = o.indent ? 'padding-left: 1.5rem;' : '';
    return '<tr style="' + style + '"><td style="' + indent + '">' + esc(label) + '</td><td style="' + NUM + '">' +
      (pence == null ? '' : esc(gbp(pence))) + (o.note ? ' <span class="admin-text-small admin-text-muted">' + esc(o.note) + '</span>' : '') +
      '</td></tr>';
  }

  function statementHeading(label) {
    return '<tr><td colspan="2" style="font-weight: 600; padding-top: 1rem; color: rgb(var(--color-neutral-900));">' + esc(label) + '</td></tr>';
  }

  function paidSelect(name, value) {
    const v = value || '';
    return '<select name="' + name + '" class="modal-form-input">' +
      '<option value=""' + (v === '' ? ' selected' : '') + '>Not paid yet</option>' +
      '<option value="bank"' + (v === 'bank' ? ' selected' : '') + '>Paid from bank</option>' +
      '<option value="cash"' + (v === 'cash' ? ' selected' : '') + '>Paid in cash</option>' +
      '<option value="owner"' + (v === 'owner' ? ' selected' : '') + '>Owner\'s bank</option>' +
      '</select>';
  }

  function field(label, inputHtml, hint) {
    return '<div class="modal-form-group"><label class="modal-form-label">' + esc(label) + '</label>' + inputHtml +
      (hint ? '<small class="admin-text-small" style="display: block; margin-top: 0.25rem;">' + esc(hint) + '</small>' : '') +
      '</div>';
  }

  const WRITE_OFF_TAGS = [
    ['events', 'Events'],
    ['damaged_goods', 'Damaged goods'],
    ['lost', 'Lost'],
    ['prizes', 'Prizes'],
    ['other', 'Other']
  ];
  const WRITE_OFF_TAG_LABELS = {};
  WRITE_OFF_TAGS.forEach(function (pair) { WRITE_OFF_TAG_LABELS[pair[0]] = pair[1]; });

  function writeOffTagOptionsHtml(selected) {
    return WRITE_OFF_TAGS.map(function (pair) {
      return '<option value="' + pair[0] + '"' + (pair[0] === selected ? ' selected' : '') + '>' + pair[1] + '</option>';
    }).join('');
  }

  function statusText(paidDate, paidFrom) {
    if (!paidDate) return '<span style="color: rgb(180, 83, 9); font-weight: 600;">Unpaid</span>';
    return esc((PAID_FROM_LABELS[paidFrom] || 'Paid') + ', ' + formatDate(paidDate));
  }

  function smallBtn(cls, id, label, extra) {
    return '<button type="button" class="btn btn-secondary ' + cls + '" data-id="' + id + '"' + (extra ? ' ' + extra : '') + ' style="padding: 0.25rem 0.6rem; font-size: 0.8125rem; margin: 0 0.25rem 0.25rem 0;">' + esc(label) + '</button>';
  }

  // -------------------------------------------------------------------------
  // P&L
  // -------------------------------------------------------------------------

  async function runPnl() {
    const from = el('finance-pnl-from').value;
    const to = el('finance-pnl-to').value;
    if (!from || !to) { setStatus('Choose a from and to date for the P&L.'); return; }
    const btn = el('finance-pnl-run');
    btn.disabled = true;
    setStatus('Loading P&L...');
    try {
      pnlData = await api('/admin/finance/pnl?from=' + encodeURIComponent(from) + '&to=' + encodeURIComponent(to));
      renderPnl();
      setStatus('');
    } catch (e) {
      setStatus('Could not load the P&L. ' + e.message);
    } finally {
      btn.disabled = false;
    }
  }

  function renderPnl() {
    const d = pnlData;
    el('finance-stat-revenue').textContent = gbp(d.revenue.total_pence);
    el('finance-stat-gross').textContent = gbp(d.gross_profit_pence);
    el('finance-stat-expenses').textContent = gbp(d.expenses.total_pence);
    el('finance-stat-net').textContent = gbp(d.net_profit_pence);
    el('finance-pnl-csv').disabled = false;

    const feeNote = d.fee_info.estimated ? 'partly estimated' : '';
    let rows = '';
    rows += statementHeading('Revenue');
    rows += statementRow('Product sales', d.revenue.product_sales_pence, { indent: true });
    rows += statementRow('Shipping charged', d.revenue.shipping_pence, { indent: true });
    rows += statementRow('Event tickets', d.revenue.event_tickets_pence, { indent: true });
    rows += statementRow('Total revenue', d.revenue.total_pence, { total: true });
    rows += statementRow('Cost of goods sold', -d.cost_of_goods_sold_pence);
    rows += statementRow('Gross profit', d.gross_profit_pence, { total: true, note: 'margin ' + pct(d.gross_margin) });
    rows += statementHeading('Expenses');
    rows += statementRow('SumUp fees', -d.expenses.sumup_fees_pence, { indent: true, note: feeNote });
    // All event spending is one bucket: goods for events from imports, event costs, and event-tagged write-offs.
    const eventCosts = (d.expenses.event_goods_pence || 0) + (d.expenses.event_write_offs_pence || 0) +
      (d.expenses.by_category || []).reduce(function (s, c) { return s + (c.category === 'event_costs' ? Number(c.amount_pence) || 0 : 0); }, 0);
    const discarded = d.expenses.stock_write_offs_pence || 0;
    if (eventCosts) rows += statementRow('Event costs', -eventCosts, { indent: true });
    if (discarded) rows += statementRow('Stock written off', -discarded, { indent: true });
    d.expenses.by_category.forEach(function (c) {
      if (c.category === 'event_goods' || c.category === 'event_costs') return;
      rows += statementRow(EXPENSE_LABELS[c.category] || c.category, -c.amount_pence, { indent: true });
    });
    if (d.expenses.supplier_bill_extras_pence) {
      rows += statementRow('Supplier bill costs not in stock', -d.expenses.supplier_bill_extras_pence, { indent: true, note: 'delivery charges or bills without stock received' });
    }
    if (d.expenses.card_buyback_credit_pence) {
      rows += statementRow('Cards bought for store credit', -d.expenses.card_buyback_credit_pence, { indent: true });
    }
    if (d.expenses.store_credit_adjustments_pence) {
      rows += statementRow('Store credit adjustments', -d.expenses.store_credit_adjustments_pence, { indent: true });
    }
    rows += statementRow('Total expenses', -d.expenses.total_pence, { total: true });
    rows += statementRow('Net profit', d.net_profit_pence, { total: true });

    let html = '<div class="table-wrapper admin-mb-2"><div style="overflow-x: auto;"><table><tbody>' + rows + '</tbody></table></div></div>';

    const notes = [];
    notes.push(d.counts.shop_orders + ' shop order' + (d.counts.shop_orders === 1 ? '' : 's') + ' and ' + d.counts.tickets + ' ticket sale' + (d.counts.tickets === 1 ? '' : 's') + ' counted.');
    if (d.excluded_untracked.lines) {
      notes.push(d.excluded_untracked.lines + ' sale line' + (d.excluded_untracked.lines === 1 ? '' : 's') + ' of older stock with no recorded cost (' + gbp(d.excluded_untracked.pence) + ') left out.');
    }
    if (d.counts.uncosted_units) {
      notes.push(d.counts.uncosted_units + ' unit' + (d.counts.uncosted_units === 1 ? ' was' : 's were') + ' sold with no stock batch left, so their cost is recorded as zero. Receive stock for those products to fix future sales.');
    }
    if (d.fee_info.estimated) {
      notes.push('SumUp fees on ' + d.fee_info.estimated + ' sale' + (d.fee_info.estimated === 1 ? '' : 's') + ' are estimated at ' + pct(d.fee_info.estimate_rate) + '. Sync SumUp fees in Club accounts for exact figures where possible.');
    }
    if (d.fee_info.unknown) {
      notes.push(d.fee_info.unknown + ' SumUp sale' + (d.fee_info.unknown === 1 ? ' has' : 's have') + ' no fee because no SumUp payouts are synced yet.');
    }
    if (d.books_start_date > d.from) notes.push('Sales before the books start date (' + formatDate(d.books_start_date) + ') are not counted.');
    html += '<p class="admin-text-small admin-text-muted admin-mb-2">' + notes.map(esc).join(' ') + '</p>';

    html += '<h4 class="admin-section-heading" style="font-size: 1rem;">By product</h4>';
    html += table(
      [{ label: 'Product' }, { label: 'Units', num: true }, { label: 'Revenue', num: true }, { label: 'Cost', num: true }, { label: 'Gross profit', num: true }, { label: 'Margin', num: true }],
      d.products.map(function (p) {
        return '<tr><td>' + esc(p.name) + (p.uncosted_units ? ' <span class="admin-text-small admin-text-muted">' + p.uncosted_units + ' with no cost</span>' : '') + '</td>' +
          '<td style="' + NUM + '">' + esc(p.units) + '</td>' +
          '<td style="' + NUM + '">' + esc(gbp(p.revenue_pence)) + '</td>' +
          '<td style="' + NUM + '">' + esc(gbp(p.cogs_pence)) + '</td>' +
          '<td style="' + NUM + '">' + esc(gbp(p.gross_profit_pence)) + '</td>' +
          '<td style="' + NUM + '">' + esc(pct(p.revenue_pence ? p.gross_profit_pence / p.revenue_pence : null)) + '</td></tr>';
      }).join(''),
      'No product sales with a recorded cost in this range.'
    );

    html += '<h4 class="admin-section-heading" style="font-size: 1rem; margin-top: 1.5rem;">By event</h4>';
    html += table(
      [{ label: 'Event' }, { label: 'Date' }, { label: 'Tickets', num: true }, { label: 'Revenue', num: true }, { label: 'SumUp fees', num: true }, { label: 'Costs', num: true }, { label: 'Profit', num: true }],
      d.events.map(function (e) {
        return '<tr><td>' + esc(e.name) + '</td><td style="white-space: nowrap;">' + esc(formatDate(e.event_datetime)) + '</td>' +
          '<td style="' + NUM + '">' + esc(e.tickets) + '</td>' +
          '<td style="' + NUM + '">' + esc(gbp(e.revenue_pence)) + '</td>' +
          '<td style="' + NUM + '">' + esc(gbp(e.fee_pence)) + '</td>' +
          '<td style="' + NUM + '">' + esc(gbp(e.cost_pence)) + '</td>' +
          '<td style="' + NUM + '">' + esc(gbp(e.profit_pence)) + '</td></tr>';
      }).join(''),
      'No ticket sales or event costs in this range.'
    );

    el('finance-pnl-body').innerHTML = html;
  }

  function downloadPnlCsv() {
    const d = pnlData;
    if (!d) return;
    const rows = [['Profit and loss', d.from + ' to ' + d.to], [], ['Line', 'GBP']];
    rows.push(['Product sales', poundsCsv(d.revenue.product_sales_pence)]);
    rows.push(['Shipping charged', poundsCsv(d.revenue.shipping_pence)]);
    rows.push(['Event tickets', poundsCsv(d.revenue.event_tickets_pence)]);
    rows.push(['Total revenue', poundsCsv(d.revenue.total_pence)]);
    rows.push(['Cost of goods sold', poundsCsv(-d.cost_of_goods_sold_pence)]);
    rows.push(['Gross profit', poundsCsv(d.gross_profit_pence)]);
    rows.push(['SumUp fees', poundsCsv(-d.expenses.sumup_fees_pence)]);
    const eventCosts = (d.expenses.event_goods_pence || 0) + (d.expenses.event_write_offs_pence || 0) +
      (d.expenses.by_category || []).reduce(function (s, c) { return s + (c.category === 'event_costs' ? Number(c.amount_pence) || 0 : 0); }, 0);
    const discarded = d.expenses.stock_write_offs_pence || 0;
    if (eventCosts) rows.push(['Event costs', poundsCsv(-eventCosts)]);
    if (discarded) rows.push(['Stock written off', poundsCsv(-discarded)]);
    d.expenses.by_category.forEach(function (c) {
      if (c.category === 'event_goods' || c.category === 'event_costs') return;
      rows.push([EXPENSE_LABELS[c.category] || c.category, poundsCsv(-c.amount_pence)]);
    });
    rows.push(['Supplier bill costs not in stock', poundsCsv(-d.expenses.supplier_bill_extras_pence)]);
    rows.push(['Cards bought for store credit', poundsCsv(-(d.expenses.card_buyback_credit_pence || 0))]);
    rows.push(['Store credit adjustments', poundsCsv(-(d.expenses.store_credit_adjustments_pence || 0))]);
    rows.push(['Total expenses', poundsCsv(-d.expenses.total_pence)]);
    rows.push(['Net profit', poundsCsv(d.net_profit_pence)]);
    rows.push([]);
    rows.push(['Product', 'Units', 'Revenue', 'Cost', 'Gross profit']);
    d.products.forEach(function (p) {
      rows.push([p.name, p.units, poundsCsv(p.revenue_pence), poundsCsv(p.cogs_pence), poundsCsv(p.gross_profit_pence)]);
    });
    rows.push([]);
    rows.push(['Event', 'Date', 'Tickets', 'Revenue', 'SumUp fees', 'Costs', 'Profit']);
    d.events.forEach(function (e) {
      rows.push([e.name, String(e.event_datetime || '').slice(0, 10), e.tickets, poundsCsv(e.revenue_pence), poundsCsv(e.fee_pence), poundsCsv(e.cost_pence), poundsCsv(e.profit_pence)]);
    });
    downloadCsv('dicebastion-shop-events-pnl-' + d.from + '-to-' + d.to + '.csv', rows);
  }

  function dateRange() {
    const from = el('finance-pnl-from') && el('finance-pnl-from').value;
    const to = el('finance-pnl-to') && el('finance-pnl-to').value;
    if (!from || !to || from > to) return null;
    return { from: from, to: to };
  }

  function inSelectedDates(value) {
    const range = dateRange();
    if (!range || !value) return false;
    const date = String(value).slice(0, 10);
    return date >= range.from && date <= range.to;
  }

  function receiptCell(kind, id, key, url) {
    if (key) return smallBtn(kind === 'import' ? 'finance-session-receipt' : 'finance-expense-receipt', id, 'View receipt');
    if (url) return '<a href="' + esc(url) + '" target="_blank" rel="noopener">View receipt</a>';
    return '<span class="admin-text-muted">No receipt</span>';
  }

  function renderReceipts() {
    const list = el('finance-receipts-list');
    if (!list) return;
    const range = dateRange();
    if (!range) {
      list.innerHTML = '<p class="admin-text-muted">Choose the from and to dates to see receipts.</p>';
      return;
    }
    const imports = sessions.filter(function (s) { return inSelectedDates(s.received_date); });
    const costs = expenses.filter(function (x) { return inSelectedDates(x.expense_date); });
    let html = '<h4 class="admin-section-heading" style="font-size: 1rem;">Stock imports</h4>';
    html += table(
      [{ label: 'Date' }, { label: 'Supplier' }, { label: 'Amount', num: true }, { label: 'Receipt' }],
      imports.map(function (s) {
        return '<tr><td style="white-space: nowrap;">' + esc(formatDate(s.received_date)) + '</td>' +
          '<td>' + esc(s.supplier) + '</td>' +
          '<td style="' + NUM + '">' + esc(gbp(s.stock_pence)) + '</td>' +
          '<td>' + receiptCell('import', s.id, s.receipt_key, s.receipt_url) + '</td></tr>';
      }).join(''),
      'No stock imports in these dates.'
    );
    html += '<h4 class="admin-section-heading" style="font-size: 1rem;">Expenses</h4>';
    html += table(
      [{ label: 'Date' }, { label: 'Description' }, { label: 'Amount', num: true }, { label: 'Receipt' }],
      costs.map(function (x) {
        return '<tr><td style="white-space: nowrap;">' + esc(formatDate(x.expense_date)) + '</td>' +
          '<td>' + esc(x.description || EXPENSE_LABELS[x.category] || x.category) + '</td>' +
          '<td style="' + NUM + '">' + esc(gbp(x.amount_pence)) + '</td>' +
          '<td>' + receiptCell('expense', x.id, x.receipt_key, null) + '</td></tr>';
      }).join(''),
      'No expenses in these dates.'
    );
    list.innerHTML = html;
  }

  function summaryNotes() {
    return {
      finances: (el('finance-notes-finances') && el('finance-notes-finances').value) || '',
      events: (el('finance-notes-events') && el('finance-notes-events').value) || '',
      sales: (el('finance-notes-sales') && el('finance-notes-sales').value) || ''
    };
  }

  async function downloadAccountsFile(path, filename, button, statusText) {
    const range = dateRange();
    if (!range) {
      setStatus('Choose the from and to dates first.');
      return;
    }
    if (button) button.disabled = true;
    setStatus(statusText);
    try {
      const res = await fetch(opts.apiBase() + path, {
        method: 'POST',
        headers: {
          'X-Session-Token': opts.token() || '',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ from: range.from, to: range.to, notes: summaryNotes() })
      });
      if (!res.ok) {
        const data = await res.json().catch(function () { return {}; });
        throw new Error(errorText(data, 'Could not build the accounts file.'));
      }
      const blob = await res.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename + range.from + '-to-' + range.to + (path.indexOf('summary') >= 0 ? '.pdf' : '.zip');
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(a.href);
      setStatus('Download started.');
    } catch (err) {
      setStatus(err.message);
    } finally {
      if (button) button.disabled = false;
    }
  }

  function downloadAccountsPack() {
    return downloadAccountsFile('/admin/finance/accounts-pack', 'dicebastion-accounts-', el('finance-accounts-pack'), 'Building the accounts pack.');
  }

  function downloadSummaryPdf() {
    return downloadAccountsFile('/admin/finance/accounts-summary', 'dicebastion-accounts-', el('finance-summary-pdf'), 'Building the summary PDF.');
  }

  // -------------------------------------------------------------------------
  // Balance sheet
  // -------------------------------------------------------------------------

  async function runBalanceSheet() {
    const asOf = el('finance-bs-asof').value || today();
    const btn = el('finance-bs-run');
    btn.disabled = true;
    try {
      bsData = await api('/admin/finance/balance-sheet?as_of=' + encodeURIComponent(asOf));
      renderBalanceSheet();
    } catch (e) {
      setStatus('Could not load the balance sheet. ' + e.message);
    } finally {
      btn.disabled = false;
    }
  }

  function renderBalanceSheet() {
    const d = bsData;
    el('finance-bs-csv').disabled = false;
    let rows = '';
    rows += statementHeading('Assets');
    const bundles = d.stock_bundles || [];
    rows += statementRow('Stock at cost', d.assets.stock_at_cost_pence, {
      indent: true,
      note: bundles.length ? 'includes ' + gbp(d.assets.stock_from_bundles_pence || 0) + ' from split bundles, listed below' : ''
    });
    rows += statementRow('Money generated', d.assets.money_generated_pence, { indent: true });
    rows += statementRow('Total assets', d.assets.total_pence, { total: true });
    rows += statementHeading('Liabilities');
    rows += statementRow('Unpaid supplier bills', d.liabilities.unpaid_supplier_bills_pence, { indent: true });
    rows += statementRow('Unpaid expenses', d.liabilities.unpaid_expenses_pence, { indent: true });
    if (d.liabilities.store_credit_owed_pence || d.liabilities.store_credit_customer_balances_pence) {
      rows += statementRow('Store credit owed to customers', d.liabilities.store_credit_owed_pence, {
        indent: true,
        note: 'customer balances: £' + ((d.liabilities.store_credit_customer_balances_pence || 0) / 100).toFixed(2)
      });
    }
    rows += statementRow('Total liabilities', d.liabilities.total_pence, { total: true });
    rows += statementRow('Net assets', d.net_assets_pence, { total: true });

    el('finance-bs-body').innerHTML =
      '<p class="admin-text-small admin-text-muted">As of ' + esc(formatDate(d.as_of)) + '.</p>' +
      '<div class="table-wrapper admin-mb-1"><div style="overflow-x: auto;"><table><tbody>' + rows + '</tbody></table></div></div>' +
      '<p class="admin-text-small admin-text-muted">Money generated is shop sales, and event ticket money on the day the event takes place, after fees and store credit, less every bill and expense that has been paid. It can be negative. Net assets is stock plus that figure, less unpaid bills, unpaid expenses and store credit.</p>' +
      bundleStockHtml(bundles);
  }

  function bundleLabel(b) {
    return (b.quantity ? b.quantity + ' x ' : '') + b.name + (b.ean ? ' (EAN ' + b.ean + ')' : '');
  }

  function bundleStockHtml(bundles) {
    if (!bundles.length) return '';
    return '<h4 class="admin-section-heading" style="font-size: 1rem;">Stock from split bundles</h4>' +
      '<p class="admin-text-small admin-text-muted">Bundles bought on one invoice line and split into the products sold in the shop. Their cost is spread across the products below, and the products on hand are part of stock at cost.</p>' +
      bundles.map(function (b) {
        return '<p class="admin-text-small" style="margin: 1rem 0 0.5rem;"><strong>' + esc(bundleLabel(b)) + '</strong><br>' +
          esc(b.supplier + ', ' + formatDate(b.received_date)) + ' · bought for ' + esc(gbp(b.cost_pence)) +
          ' · ' + esc(gbp(b.on_hand_pence)) + ' on hand</p>' +
          table(
            [{ label: 'Product' }, { label: 'Bought', num: true }, { label: 'Sold', num: true }, { label: 'Written off', num: true },
              { label: 'On hand', num: true }, { label: 'Cost each', num: true }, { label: 'On hand at cost', num: true }],
            b.contents.map(function (c) {
              return '<tr><td>' + esc(c.name) + (c.ean ? ' <span class="admin-text-small admin-text-muted">' + esc(c.ean) + '</span>' : '') + '</td>' +
                '<td style="' + NUM + '">' + c.quantity + '</td>' +
                '<td style="' + NUM + '">' + c.sold + '</td>' +
                '<td style="' + NUM + '">' + c.written_off + '</td>' +
                '<td style="' + NUM + '">' + c.on_hand + '</td>' +
                '<td style="' + NUM + '">' + esc(gbp(c.unit_cost_pence)) + '</td>' +
                '<td style="' + NUM + '">' + esc(gbp(c.on_hand_pence)) + '</td></tr>';
            }).join(''),
            'No products recorded.'
          );
      }).join('');
  }

  function downloadBsCsv() {
    const d = bsData;
    if (!d) return;
    const rows = [
      ['Balance sheet as of', d.as_of],
      [],
      ['Line', 'GBP'],
      ['Stock at cost', poundsCsv(d.assets.stock_at_cost_pence)],
      ['Of which from split bundles', poundsCsv(d.assets.stock_from_bundles_pence || 0)],
      ['Money generated', poundsCsv(d.assets.money_generated_pence)],
      ['Total assets', poundsCsv(d.assets.total_pence)],
      ['Unpaid supplier bills', poundsCsv(d.liabilities.unpaid_supplier_bills_pence)],
      ['Unpaid expenses', poundsCsv(d.liabilities.unpaid_expenses_pence)],
      ['Store credit owed to customers', poundsCsv(d.liabilities.store_credit_owed_pence || 0)],
      ['Total liabilities', poundsCsv(d.liabilities.total_pence)],
      ['Net assets', poundsCsv(d.net_assets_pence)]
    ];
    const bundles = d.stock_bundles || [];
    if (bundles.length) {
      rows.push([], ['Stock from split bundles'], ['Bundle', 'Supplier', 'Date', 'Product', 'EAN', 'Bought', 'Sold', 'Written off', 'On hand', 'Cost each GBP', 'On hand at cost GBP']);
      bundles.forEach(function (b) {
        b.contents.forEach(function (c) {
          rows.push([bundleLabel(b), b.supplier, b.received_date, c.name, c.ean || '', c.quantity, c.sold, c.written_off, c.on_hand,
            poundsCsv(c.unit_cost_pence), poundsCsv(c.on_hand_pence)]);
        });
      });
    }
    downloadCsv('dicebastion-shop-events-balance-sheet-' + d.as_of + '.csv', rows);
  }

  // -------------------------------------------------------------------------
  // Supplier bills
  // -------------------------------------------------------------------------

  async function loadBills() {
    const unpaid = el('finance-bills-unpaid') && el('finance-bills-unpaid').checked;
    try {
      const data = await api('/admin/finance/bills' + (unpaid ? '?status=unpaid' : ''));
      bills = data.bills || [];
      renderBills();
    } catch (e) {
      el('finance-bills-list').innerHTML = '<p class="admin-text-muted">Could not load supplier bills. ' + esc(e.message) + '</p>';
    }
  }

  function renderBills() {
    el('finance-bills-list').innerHTML = table(
      [{ label: 'Date' }, { label: 'Supplier' }, { label: 'Reference' }, { label: 'Total', num: true }, { label: 'Stock received', num: true }, { label: 'Status' }, { label: '' }],
      bills.map(function (b) {
        return '<tr><td style="white-space: nowrap;">' + esc(formatDate(b.bill_date)) + '</td>' +
          '<td>' + esc(b.supplier) + '</td><td>' + esc(b.reference || '') + '</td>' +
          '<td style="' + NUM + '">' + esc(gbp(b.total_pence)) + '</td>' +
          '<td style="' + NUM + '">' + esc(gbp(b.stock_pence)) + (b.lot_count ? ' <span class="admin-text-small admin-text-muted">' + b.lot_count + ' batch' + (b.lot_count === 1 ? '' : 'es') + '</span>' : '') + '</td>' +
          '<td>' + statusText(b.paid_date, b.paid_from) + '</td>' +
          '<td style="white-space: nowrap;">' + (b.paid_date ? '' : smallBtn('finance-bill-pay', b.id, 'Mark paid')) + smallBtn('finance-bill-edit', b.id, 'Edit') + '</td></tr>';
      }).join(''),
      'No supplier bills yet. Bills are created when you start an import session or receive stock.'
    );
  }

  function openBillForm(bill) {
    const b = bill || {};
    Modal.form({
      title: bill ? 'Edit supplier bill' : 'Add supplier bill',
      submitText: bill ? 'Save bill' : 'Add bill',
      formContent:
        field('Supplier', '<input name="supplier" class="modal-form-input" required value="' + esc(b.supplier || '') + '">') +
        field('Bill date', '<input type="date" name="bill_date" class="modal-form-input" required value="' + esc(b.bill_date || today()) + '">') +
        field('Reference', '<input name="reference" class="modal-form-input" value="' + esc(b.reference || '') + '" placeholder="Invoice number">') +
        field('Total (£)', '<input type="number" step="0.01" min="0" name="total" class="modal-form-input" required value="' + (bill ? (b.total_pence / 100).toFixed(2) : '') + '">',
          'If this is more than the stock received on it (for example a delivery charge), the difference is counted as an expense.') +
        field('Paid', paidSelect('paid_from', b.paid_date ? b.paid_from : '')) +
        field('Paid date', '<input type="date" name="paid_date" class="modal-form-input" value="' + esc(b.paid_date || '') + '">', 'Leave blank to use the bill date.') +
        field('Notes', '<input name="notes" class="modal-form-input" value="' + esc(b.notes || '') + '">'),
      onSubmit: async function (fd, modal) {
        const total = toPence(fd.get('total'));
        if (total == null) throw new Error(ERROR_MESSAGES.invalid_total);
        const paidFrom = fd.get('paid_from');
        const body = {
          supplier: fd.get('supplier'),
          bill_date: fd.get('bill_date'),
          reference: fd.get('reference'),
          total_pence: total,
          notes: fd.get('notes'),
          paid_from: paidFrom || null,
          paid_date: paidFrom ? (fd.get('paid_date') || fd.get('bill_date')) : null
        };
        await api('/admin/finance/bills' + (bill ? '/' + bill.id : ''), { method: bill ? 'PUT' : 'POST', body: body });
        modal.close();
        refreshAfterChange();
      }
    });
  }

  // -------------------------------------------------------------------------
  // Owed to the owner
  // -------------------------------------------------------------------------

  async function loadOwedToOwner() {
    const listEl = el('finance-owed-list');
    if (!listEl) return;
    try {
      owedToOwner = await api('/admin/finance/owed-to-owner');
      renderOwedToOwner();
    } catch (e) {
      listEl.innerHTML = '<p class="admin-text-muted">Could not load amounts owed to the owner. ' + esc(e.message) + '</p>';
    }
  }

  function renderOwedToOwner() {
    const d = owedToOwner || { items: [], total_pence: 0, invoice_pence: 0, expense_pence: 0 };
    const rows = (d.items || []).map(function (item) {
      const kindLabel = item.kind === 'invoice' ? 'Invoice' : 'Expense';
      const detail = item.kind === 'invoice'
        ? esc(item.label || '') + (item.reference ? ' <span class="admin-text-small admin-text-muted">' + esc(item.reference) + '</span>' : '')
        : esc((EXPENSE_LABELS[item.category] || item.category || '') + (item.label ? ' - ' + item.label : ''));
      return '<tr><td style="text-align: center;"><input type="checkbox" class="checkbox-input finance-owed-check" data-kind="' + esc(item.kind) + '" data-id="' + item.id + '"></td>' +
        '<td style="white-space: nowrap;">' + esc(formatDate(item.item_date)) + '</td>' +
        '<td>' + kindLabel + '</td>' +
        '<td>' + detail + '</td>' +
        '<td style="' + NUM + '">' + esc(gbp(item.amount_pence)) + '</td>' +
        '<td>' + esc("Owner's bank, " + formatDate(item.paid_date)) + '</td></tr>';
    }).join('');
    const summary = (d.items && d.items.length)
      ? '<p class="admin-text-small admin-mb-1">Total owed to the owner: <strong>' + esc(gbp(d.total_pence)) + '</strong>' +
        ' <span class="admin-text-muted">(' + esc(gbp(d.invoice_pence)) + ' invoices, ' + esc(gbp(d.expense_pence)) + ' expenses)</span> &mdash; tick items and choose Mark as paid to repay them.</p>'
      : '';
    const head = [{ label: '<input type="checkbox" id="finance-owed-check-all" class="checkbox-input" title="Select all">', raw: true }, { label: 'Date' }, { label: 'Kind' }, { label: 'Item' }, { label: 'Amount', num: true }, { label: 'Paid by' }];
    const foot = (d.items && d.items.length)
      ? '<tr><td></td><td colspan="3" style="font-weight: 600;">Total owed to the owner</td>' +
        '<td style="' + NUM + '; font-weight: 600;">' + esc(gbp(d.total_pence)) + '</td><td></td></tr>'
      : '';
    el('finance-owed-list').innerHTML = summary + table(
      head,
      rows,
      "Nothing owed to the owner. Invoices and expenses marked as paid from the owner's bank appear here.",
      foot
    );
    updateOwedMarkPaidButton();
  }

  function checkedOwedItems() {
    const items = [];
    document.querySelectorAll('.finance-owed-check:checked').forEach(function (box) {
      const item = owedToOwner && (owedToOwner.items || []).find(function (x) {
        return x.kind === box.getAttribute('data-kind') && String(x.id) === box.getAttribute('data-id');
      });
      if (item) items.push(item);
    });
    return items;
  }

  function updateOwedMarkPaidButton() {
    const btn = el('finance-owed-mark-paid');
    if (btn) btn.disabled = checkedOwedItems().length === 0;
  }

  function openRepayOwedBatch(items) {
    if (!items || !items.length) return;
    const total = items.reduce(function (s, x) { return s + (Number(x.amount_pence) || 0); }, 0);
    Modal.form({
      title: 'Mark as paid',
      submitText: 'Mark as paid',
      size: 'sm',
      formContent:
        field('Paid back date', '<input type="date" name="paid_date" class="modal-form-input" required value="' + today() + '">',
          "The selected items are then counted as paid from DiceBastion's bank on this date.") +
        '<p class="admin-text-small admin-text-muted">' + items.length + ' item(s), total <strong>' + esc(gbp(total)) + '</strong>. A payout receipt with their receipts attached is generated.</p>',
      onSubmit: async function (fd, modal) {
        const data = await api('/admin/finance/owed-to-owner/repay-batch', {
          method: 'POST',
          body: { paid_date: fd.get('paid_date'), items: items.map(function (x) { return { kind: x.kind, id: x.id }; }) }
        });
        modal.close();
        const status = el('finance-status');
        if (data.receipt && data.receipt.url) {
          setStatus('Paid back ' + gbp(data.total_pence) + ' on ' + data.paid_date + '. Payout receipt: ');
          const link = document.createElement('a');
          link.href = data.receipt.url;
          link.textContent = 'Download payout receipt (zip with the item receipts)';
          link.target = '_blank';
          link.rel = 'noopener';
          if (status) status.appendChild(link);
        } else {
          setStatus('Paid back ' + gbp(data.total_pence) + ' on ' + data.paid_date + '.');
        }
        refreshAfterChange();
      }
    });
  }

  function openMarkPaid(kind, row) {
    Modal.form({
      title: 'Mark as paid',
      submitText: 'Mark paid',
      size: 'sm',
      formContent:
        field('Paid date', '<input type="date" name="paid_date" class="modal-form-input" required value="' + today() + '">') +
        field('Paid from', '<select name="paid_from" class="modal-form-input"><option value="bank">Bank</option><option value="cash">Cash</option><option value="owner">Owner\'s bank</option></select>'),
      onSubmit: async function (fd, modal) {
        const path = kind === 'bill' ? '/admin/finance/bills/' : '/admin/finance/expenses/';
        await api(path + row.id, { method: 'PUT', body: { paid_date: fd.get('paid_date'), paid_from: fd.get('paid_from') } });
        modal.close();
        refreshAfterChange();
      }
    });
  }

  // -------------------------------------------------------------------------
  // Expenses
  // -------------------------------------------------------------------------

  async function loadExpenses() {
    try {
      const data = await api('/admin/finance/expenses');
      expenses = data.expenses || [];
      writeOffs = data.write_offs || [];
      renderExpenses();
      renderReceipts();
    } catch (e) {
      el('finance-expenses-list').innerHTML = '<p class="admin-text-muted">Could not load expenses. ' + esc(e.message) + '</p>';
    }
  }

  function renderExpenses() {
    el('finance-expenses-list').innerHTML = table(
      [{ label: 'Date' }, { label: 'Category' }, { label: 'Description' }, { label: 'Amount', num: true }, { label: 'Status' }, { label: '' }],
      expenses.map(function (x) {
        return '<tr><td style="white-space: nowrap;">' + esc(formatDate(x.expense_date)) + '</td>' +
          '<td>' + esc(EXPENSE_LABELS[x.category] || x.category) + '</td>' +
          '<td>' + esc(x.description || '') + '</td>' +
          '<td style="' + NUM + '">' + esc(gbp(x.amount_pence)) + '</td>' +
          '<td>' + (x.import_line_id ? 'Included in the supplier bill' : statusText(x.paid_date, x.paid_from)) + '</td>' +
          '<td style="white-space: nowrap;">' + (x.import_line_id ? '' : (x.paid_date ? '' : smallBtn('finance-expense-pay', x.id, 'Mark paid')) +
          (x.receipt_key ? smallBtn('finance-expense-receipt', x.id, 'View receipt') : '') +
          smallBtn('finance-expense-edit', x.id, 'Edit') + smallBtn('finance-expense-delete', x.id, 'Delete')) + '</td></tr>';
      }).join(''),
      'No expenses recorded yet.'
    ) + renderWriteOffs();
  }

  function renderWriteOffs() {
    return '<h4 class="admin-section-heading" style="font-size: 1rem;">Stock write-offs</h4>' +
      '<p class="admin-text-small admin-text-muted admin-mb-1">Written off at cost and tagged. They are counted as "Stock written off" in the profit and loss for their date.</p>' +
      table(
        [{ label: 'Date' }, { label: 'Product' }, { label: 'Qty', num: true }, { label: 'Tag' }, { label: 'Reason' }, { label: 'Cost', num: true }, { label: '' }],
        writeOffs.map(function (w) {
          return '<tr><td style="white-space: nowrap;">' + esc(formatDate(w.occurred_at)) + '</td>' +
            '<td>' + esc(w.product_name || ('Product ' + w.product_id)) + '</td>' +
            '<td style="' + NUM + '">' + esc(w.quantity) + '</td>' +
            '<td>' + esc(WRITE_OFF_TAG_LABELS[w.tag] || w.tag || 'Other') + '</td>' +
            '<td>' + esc(w.reason || '') + '</td>' +
            '<td style="' + NUM + '">' + esc(gbp(w.cost_pence)) + '</td>' +
            '<td style="white-space: nowrap;">' + smallBtn('finance-writeoff-undo', w.id, 'Undo') + '</td></tr>';
        }).join(''),
        'No stock write-offs recorded yet.'
      );
  }

  function openExpenseForm(expense) {
    const x = expense || {};
    const categoryOptions = Object.keys(EXPENSE_LABELS).map(function (k) {
      return '<option value="' + k + '"' + (x.category === k ? ' selected' : '') + '>' + esc(EXPENSE_LABELS[k]) + '</option>';
    }).join('');
    Modal.form({
      title: expense ? 'Edit expense' : 'Add expense',
      submitText: expense ? 'Save expense' : 'Add expense',
      formContent:
        field('Date', '<input type="date" name="expense_date" class="modal-form-input" required value="' + esc(x.expense_date || today()) + '">') +
        field('Category', '<select name="category" class="modal-form-input">' + categoryOptions + '</select>', 'Event costs is the bucket for everything spent on events.') +
        field('Description', '<input name="description" class="modal-form-input" value="' + esc(x.description || '') + '" placeholder="e.g. Prize support for tournament">') +
        field('Amount (£)', '<input type="number" step="0.01" min="0" name="amount" class="modal-form-input" required value="' + (expense ? (x.amount_pence / 100).toFixed(2) : '') + '">') +
        field('Paid', paidSelect('paid_from', x.paid_date ? x.paid_from : 'bank')) +
        field('Paid date', '<input type="date" name="paid_date" class="modal-form-input" value="' + esc(x.paid_date || '') + '">', 'Leave blank to use the expense date.') +
        field('Receipt photo or PDF', '<input type="file" name="receipt" accept="image/*,application/pdf" class="modal-form-input">', 'Optional. Kept with this expense.'),
      onSubmit: async function (fd, modal) {
        const amount = toPence(fd.get('amount'));
        if (!amount) throw new Error(ERROR_MESSAGES.invalid_amount);
        const paidFrom = fd.get('paid_from');
        const body = {
          expense_date: fd.get('expense_date'),
          category: fd.get('category'),
          description: fd.get('description'),
          amount_pence: amount,
          paid_from: paidFrom || null,
          paid_date: paidFrom ? (fd.get('paid_date') || fd.get('expense_date')) : null
        };
        const file = fd.get('receipt');
        if (file && file.size) {
          const uploaded = await uploadReceipt(file);
          body.receipt_key = uploaded.key;
        }
        await api('/admin/finance/expenses' + (expense ? '/' + expense.id : ''), { method: expense ? 'PUT' : 'POST', body: body });
        modal.close();
        refreshAfterChange();
      }
    });
  }

  function openOtherExpenseForm() {
    Modal.form({
      title: 'Other expense',
      submitText: 'Add expense',
      formContent:
        field('Date', '<input type="date" name="expense_date" class="modal-form-input" required value="' + today() + '">') +
        field('Amount (£)', '<input type="number" step="0.01" min="0" name="amount" class="modal-form-input" required>') +
        field('Description', '<input name="description" class="modal-form-input" required placeholder="What was this for?">') +
        field('Receipt photo or PDF', '<input type="file" name="receipt" accept="image/*,application/pdf" class="modal-form-input" required>', 'Required. Recorded as paid from the bank on this date.'),
      onSubmit: async function (fd, modal) {
        const amount = toPence(fd.get('amount'));
        if (!amount) throw new Error(ERROR_MESSAGES.invalid_amount);
        const description = String(fd.get('description') || '').trim();
        if (!description) throw new Error(ERROR_MESSAGES.missing_description);
        const file = fd.get('receipt');
        if (!file || !file.size) throw new Error(ERROR_MESSAGES.missing_receipt);
        const uploaded = await uploadReceipt(file);
        await api('/admin/finance/expenses', {
          method: 'POST',
          body: {
            expense_date: fd.get('expense_date'),
            category: 'other',
            description: description,
            amount_pence: amount,
            paid_from: 'bank',
            paid_date: fd.get('expense_date'),
            receipt_key: uploaded.key,
            require_receipt: true
          }
        });
        modal.close();
        refreshAfterChange();
      }
    });
  }

  // -------------------------------------------------------------------------
  // Stock batches
  // -------------------------------------------------------------------------

  async function loadLots() {
    const remaining = el('finance-lots-remaining') && el('finance-lots-remaining').checked;
    try {
      const data = await api('/admin/stock/lots' + (remaining ? '?remaining=1' : ''));
      const lots = data.lots || [];
      el('finance-lots-list').innerHTML = table(
        [{ label: 'Received' }, { label: 'Product' }, { label: 'Supplier' }, { label: 'Received qty', num: true }, { label: 'Left', num: true }, { label: 'Unit cost', num: true }, { label: 'Value left', num: true }],
        lots.map(function (l) {
          return '<tr><td style="white-space: nowrap;">' + esc(formatDate(l.received_date)) + '</td>' +
            '<td>' + esc(l.product_name || ('Product ' + l.product_id)) + '</td>' +
            '<td>' + esc(l.supplier || '') + '</td>' +
            '<td style="' + NUM + '">' + esc(l.quantity_received) + '</td>' +
            '<td style="' + NUM + '">' + esc(l.quantity_remaining) + '</td>' +
            '<td style="' + NUM + '">' + esc(gbp(l.unit_cost_pence)) + '</td>' +
            '<td style="' + NUM + '">' + esc(gbp(l.quantity_remaining * l.unit_cost_pence)) + '</td></tr>';
        }).join(''),
        remaining ? 'No stock batches with stock left.' : 'No stock batches yet.'
      );
    } catch (e) {
      el('finance-lots-list').innerHTML = '<p class="admin-text-muted">Could not load stock batches. ' + esc(e.message) + '</p>';
    }
  }

  // -------------------------------------------------------------------------
  // Receive stock and write off (product list)
  // -------------------------------------------------------------------------

  async function openReceiveStock(product) {
    if (!product || !opts) return;
    const owner = opts.isOwner();
    let unpaidBills = [];
    if (owner) {
      try {
        unpaidBills = (await api('/admin/finance/bills?status=unpaid')).bills || [];
      } catch (e) {
        unpaidBills = [];
      }
    }
    const billOptions = '<option value="">Create a new bill for this stock</option>' + unpaidBills.map(function (b) {
      return '<option value="' + b.id + '">' + esc(b.supplier) + ', ' + esc(formatDate(b.bill_date)) + ', ' + esc(gbp(b.total_pence)) + (b.reference ? ' (' + esc(b.reference) + ')' : '') + '</option>';
    }).join('');

    const modal = Modal.form({
      title: 'Receive stock: ' + product.name,
      submitText: 'Add stock',
      formContent:
        field('Quantity received', '<input type="number" name="quantity" min="1" step="1" class="modal-form-input" required>') +
        field('Cost per unit (£)', '<input type="number" name="unit_cost" min="0" step="0.01" class="modal-form-input" required>', 'What you paid per item, including any discount from the supplier.') +
        field('Supplier', '<input name="supplier" class="modal-form-input" autocomplete="off">') +
        field('Date received', '<input type="date" name="received_date" class="modal-form-input" required value="' + today() + '">') +
        (owner ? field('Supplier bill', '<select name="supplier_bill_id" class="modal-form-input">' + billOptions + '</select>', 'Choose an existing unpaid bill if this delivery is part of one.') : '') +
        '<div data-new-bill>' +
          field('Paid', paidSelect('paid_from', '')) +
          field('Invoice reference', '<input name="reference" class="modal-form-input">') +
        '</div>',
      onSubmit: async function (fd, m) {
        const unitCost = toPence(fd.get('unit_cost'));
        if (unitCost == null) throw new Error(ERROR_MESSAGES.invalid_unit_cost);
        const billId = fd.get('supplier_bill_id') || null;
        if (!billId && !String(fd.get('supplier') || '').trim()) throw new Error(ERROR_MESSAGES.missing_supplier);
        const paidFrom = fd.get('paid_from');
        const received = await api('/admin/stock/receive', {
          method: 'POST',
          body: {
            product_id: product.id,
            quantity: parseInt(fd.get('quantity'), 10),
            unit_cost_pence: unitCost,
            supplier: fd.get('supplier'),
            received_date: fd.get('received_date'),
            supplier_bill_id: billId,
            paid: !!paidFrom,
            paid_from: paidFrom || null,
            reference: fd.get('reference')
          }
        });
        m.close();
        if (opts.onStockChanged) opts.onStockChanged();
        if (owner && el('finance-tab') && el('finance-tab').style.display !== 'none') refreshAfterChange();
        if (received.stock_quantity != null) {
          openAmendStockQuantity([{ product_id: product.id, name: product.name, stock_quantity: received.stock_quantity }]);
        }
      }
    });

    const billSelect = modal.querySelector('select[name="supplier_bill_id"]');
    const newBill = modal.querySelector('[data-new-bill]');
    if (billSelect && newBill) {
      billSelect.addEventListener('change', function () {
        newBill.style.display = billSelect.value ? 'none' : '';
      });
    }
  }

  function openWriteOff(product) {
    if (!product || !opts) return;
    Modal.form({
      title: 'Write off stock: ' + product.name,
      submitText: 'Write off',
      size: 'sm',
      formContent:
        '<p class="admin-text-small" style="margin-top: 0;">Removes items from stock at their recorded cost (oldest batch first), for example damaged, lost or used for events. ' + esc(product.stock_quantity) + ' in stock.</p>' +
        field('Quantity', '<input type="number" name="quantity" min="1" step="1" max="' + esc(product.stock_quantity) + '" class="modal-form-input" required>') +
        field('Tag', '<select name="tag" class="modal-form-input" required>' + writeOffTagOptionsHtml('other') + '</select>', 'Tags the write-off in the accounts, for example events or damaged goods.') +
        field('Reason', '<input name="reason" class="modal-form-input" required placeholder="e.g. Damaged box">') +
        field('Date', '<input type="date" name="date" class="modal-form-input" value="' + today() + '">'),
      onSubmit: async function (fd, m) {
        await api('/admin/stock/write-off', {
          method: 'POST',
          body: {
            product_id: product.id,
            quantity: parseInt(fd.get('quantity'), 10),
            tag: fd.get('tag'),
            reason: fd.get('reason'),
            date: fd.get('date')
          }
        });
        m.close();
        if (opts.onStockChanged) opts.onStockChanged();
      }
    });
  }

  /**
   * Optional pop-up after stock was added: amend the shop stock count for each product.
   * Only products.stock_quantity changes; the accounts keep costing sales from the
   * stock batches (lots), so the counts in the accounts do not move.
   */
  function openAmendStockQuantity(items) {
    items = (items || []).filter(function (it) { return it && Number(it.product_id) > 0; });
    if (!items.length || typeof Modal === 'undefined' || typeof Modal.form !== 'function') return;
    const fields = items.map(function (it) {
      const qty = Number(it.stock_quantity) || 0;
      return field(
        esc(it.name || ('Product ' + it.product_id)) + ' — in stock now: ' + qty,
        '<input type="number" min="0" max="1000000" step="1" name="stock_' + it.product_id + '" class="modal-form-input" value="' + qty + '">'
      );
    }).join('');
    Modal.form({
      title: 'Amend stock quantity?',
      submitText: 'Save quantities',
      cancelText: 'Skip',
      size: 'sm',
      formContent:
        '<p class="admin-text-small" style="margin-top: 0;">The receipt did not change the shop stock count. Set it here if the physical count is different. This only changes the sellable count; the accounts keep costing sales from the invoiced stock batches, so nothing in the accounts moves.</p>' +
        fields,
      onSubmit: async function (fd, modal) {
        for (const it of items) {
          const v = parseInt(fd.get('stock_' + it.product_id), 10);
          if (Number.isInteger(v) && v >= 0 && v !== (Number(it.stock_quantity) || 0)) {
            await api('/admin/products/' + it.product_id, {
              method: 'PUT',
              body: JSON.stringify({ stock_quantity: v })
            });
          }
        }
        modal.close();
        if (opts && opts.onStockChanged) opts.onStockChanged();
        refreshAfterChange();
      }
    });
  }

  // -------------------------------------------------------------------------
  // Settings, loading and wiring
  // -------------------------------------------------------------------------

  async function loadSettings() {
    try {
      const data = await api('/admin/finance/settings');
      el('finance-books-start').value = data.books_start_date || '';
    } catch (e) {
      setStatus('Could not load settings. ' + e.message);
    }
  }

  async function saveSettings() {
    const value = el('finance-books-start').value;
    try {
      await api('/admin/finance/settings', { method: 'PUT', body: { books_start_date: value } });
      setStatus('Books start date saved.');
      refreshReports();
    } catch (e) {
      setStatus('Could not save the start date. ' + e.message);
    }
  }

  function refreshReports() {
    if (pnlData) runPnl();
    runBalanceSheet();
  }

  function refreshAfterChange() {
    loadBills();
    loadExpenses();
    loadLots();
    loadSessions();
    loadOwedToOwner();
    if (openSessionId) loadSession(openSessionId);
    productChoices = null;
    if (opts.onStockChanged) opts.onStockChanged();
    refreshReports();
  }

  function confirmDelete(message, onConfirm) {
    Modal.confirm({
      title: 'Delete',
      message: esc(message),
      confirmText: 'Delete',
      confirmStyle: 'danger',
      onConfirm: async function () {
        try {
          await onConfirm();
          refreshAfterChange();
        } catch (e) {
          Modal.alert({ title: 'Not deleted', message: esc(e.message) });
        }
      }
    });
  }

  function findById(list, id) {
    return list.find(function (r) { return Number(r.id) === Number(id); }) || null;
  }

  // -------------------------------------------------------------------------
  // Stock import sessions
  // -------------------------------------------------------------------------

  function readFile(file) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(new Error('Could not read that file.')); };
      reader.readAsDataURL(file);
    });
  }

  async function uploadReceipt(file) {
    const dataUrl = await readFile(file);
    return api('/admin/finance/receipts', { method: 'POST', body: { file: dataUrl, filename: file.name } });
  }

  async function viewReceipt(kind, id) {
    const tab = window.open('', '_blank');
    try {
      const res = await fetch(opts.apiBase() + '/admin/finance/receipts/' + kind + '/' + id, {
        headers: { 'X-Session-Token': opts.token() || '' }
      });
      if (!res.ok) {
        if (tab) tab.close();
        const data = await res.json().catch(function () { return {}; });
        throw new Error(errorText(data, 'Could not open the receipt.'));
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      if (tab) tab.location = url;
      else window.open(url, '_blank');
    } catch (err) {
      if (tab) tab.close();
      throw err;
    }
  }

  function sessionPaidBody(fd, dateFallback) {
    const paidFrom = fd.get('paid_from');
    return {
      paid_from: paidFrom || null,
      paid_date: paidFrom ? (fd.get('paid_date') || dateFallback) : null
    };
  }

  async function loadSessions() {
    const list = el('finance-sessions-list');
    if (!list) return;
    try {
      const data = await api('/admin/finance/import-sessions');
      sessions = data.sessions || [];
      renderReceipts();
      if (openSessionId) return;
      list.innerHTML = table(
        [{ label: 'Date' }, { label: 'Supplier' }, { label: 'Reference' }, { label: 'Items', num: true }, { label: 'Cost', num: true }, { label: 'Receipt' }, { label: '' }],
        sessions.map(function (s) {
          const receipt = s.receipt_key
            ? smallBtn('finance-session-receipt', s.id, 'View receipt')
            : (s.receipt_url
              ? '<a href="' + esc(s.receipt_url) + '" target="_blank" rel="noopener">View</a>'
              : '<span class="admin-text-muted">None</span>');
          return '<tr><td style="white-space: nowrap;">' + esc(formatDate(s.received_date)) + '</td>' +
            '<td>' + esc(s.supplier) + '</td><td>' + esc(s.reference || '') + '</td>' +
            '<td style="' + NUM + '">' + (Number(s.line_count) || 0) + '</td>' +
            '<td style="' + NUM + '">' + esc(gbp(s.stock_pence)) + '</td>' +
            '<td>' + receipt + '</td>' +
            '<td>' + smallBtn('finance-session-open', s.id, 'Open') + '</td></tr>';
        }).join(''),
        'No import sessions yet. Start one when you have a supplier receipt to enter.'
      );
    } catch (e) {
      list.innerHTML = '<p class="admin-text-muted">Could not load import sessions. ' + esc(e.message) + '</p>';
    }
  }

  function closeSessionPanel() {
    openSessionId = null;
    const panel = el('finance-session-panel');
    if (panel) { panel.style.display = 'none'; panel.innerHTML = ''; }
    const list = el('finance-sessions-list');
    if (list) list.style.display = '';
    const btn = el('finance-session-new');
    if (btn) btn.style.display = '';
    loadSessions();
  }

  function openSession(id) {
    openSessionId = id;
    const list = el('finance-sessions-list');
    if (list) list.style.display = 'none';
    const btn = el('finance-session-new');
    if (btn) btn.style.display = 'none';
    const panel = el('finance-session-panel');
    if (panel) {
      panel.style.display = '';
      panel.innerHTML = '<p class="admin-text-muted">Loading session...</p>';
    }
    loadSession(id);
  }

  async function loadSession(id) {
    if (String(openSessionId) !== String(id)) return;
    try {
      const data = await api('/admin/finance/import-sessions/' + id);
      if (String(openSessionId) !== String(id)) return;
      renderSession(data.session, data.lines || []);
    } catch (e) {
      const panel = el('finance-session-panel');
      if (panel) panel.innerHTML = '<p class="admin-text-muted">' + esc(e.message) + '</p>';
    }
  }

  function renderSession(session, lines) {
    const panel = el('finance-session-panel');
    if (!panel) return;
    const total = lines.reduce(function (sum, line) { return sum + (Number(line.quantity) || 0) * (Number(line.unit_cost_pence) || 0); }, 0);
    const currency = String(session.invoice_currency || 'GBP').toUpperCase();
    const foreignSession = currency !== 'GBP';
    const settlementNote = foreignSession && session.settlement_amount_pence != null
      ? '<p class="admin-text-small admin-text-muted">Invoice currency ' + esc(currency) +
        '. GBP settlement ' + esc(gbp(session.settlement_amount_pence)) +
        (session.foreign_goods_total_minor != null
          ? ' · goods total ' + (Number(session.foreign_goods_total_minor) / 100).toFixed(2) + ' ' + esc(currency)
          : '') +
        '.</p>'
      : '';
    const costEachLabel = foreignSession ? ('Cost (' + currency + ')') : 'Cost each';
    sessionLines = lines;
    const tableHeaders = foreignSession
      ? [{ label: 'Pick' }, { label: 'Item' }, { label: 'How' }, { label: 'Qty', num: true }, { label: costEachLabel, num: true }, { label: 'Cost each (GBP)', num: true }, { label: 'Line cost (GBP)', num: true }, { label: '' }]
      : [{ label: 'Pick' }, { label: 'Item' }, { label: 'How' }, { label: 'Qty', num: true }, { label: 'Cost each', num: true }, { label: 'Line cost', num: true }, { label: '' }];
    const receipt = session.receipt_key
      ? '<p class="admin-text-small"><button type="button" class="btn btn-secondary btn-sm" id="finance-session-receipt-open">View receipt</button></p>'
      : (session.receipt_url
        ? '<p class="admin-text-small"><a href="' + esc(session.receipt_url) + '" target="_blank" rel="noopener">View receipt</a></p>'
        : '');
    panel.innerHTML =
      '<button type="button" id="finance-session-back" class="btn btn-secondary admin-mb-1">Back to sessions</button>' +
      '<h3 class="admin-section-heading">' + esc(session.supplier) + ', ' + esc(formatDate(session.received_date)) + '</h3>' +
      '<form id="finance-session-header" class="admin-mb-2">' +
        '<div class="admin-flex" style="flex-wrap: wrap; align-items: end;">' +
          '<div><label class="form-label" for="finance-session-supplier">Supplier</label>' +
            '<input id="finance-session-supplier" name="supplier" class="form-input" required value="' + esc(session.supplier) + '"></div>' +
          '<div><label class="form-label" for="finance-session-date">Date</label>' +
            '<input id="finance-session-date" type="date" name="received_date" class="form-input" required value="' + esc(session.received_date) + '"></div>' +
          '<div><label class="form-label" for="finance-session-reference">Reference</label>' +
            '<input id="finance-session-reference" name="reference" class="form-input" value="' + esc(session.reference || '') + '" placeholder="Invoice number"></div>' +
        '</div>' +
        '<div class="admin-flex admin-mb-1" style="flex-wrap: wrap; align-items: end; margin-top: 0.75rem;">' +
          '<div><label class="form-label" for="finance-session-paid">Paid</label>' +
            paidSelect('paid_from', session.paid_date ? session.paid_from : '').replace('modal-form-input', 'form-input') + '</div>' +
          '<div><label class="form-label" for="finance-session-paid-date">Paid date</label>' +
            '<input id="finance-session-paid-date" type="date" name="paid_date" class="form-input" value="' + esc(session.paid_date || '') + '"></div>' +
          '<div><label class="form-label" for="finance-session-notes">Notes</label>' +
            '<input id="finance-session-notes" name="notes" class="form-input" value="' + esc(session.notes || '') + '"></div>' +
        '</div>' +
        '<div><label class="form-label" for="finance-session-receipt">Receipt photo or PDF</label>' +
          '<input id="finance-session-receipt" type="file" name="receipt" accept="image/*,application/pdf" class="form-input"></div>' +
        receipt +
        '<button type="submit" class="btn btn-secondary" style="margin-top: 0.75rem;">Save receipt details</button>' +
      '</form>' +
      '<div class="admin-flex admin-mb-1">' +
        '<button type="button" id="finance-session-add-manual" class="btn btn-primary">Add item</button>' +
        '<button type="button" id="finance-session-bundle" class="btn btn-secondary">Record picked items as a bundle</button>' +
      '</div>' +
      '<p class="admin-text-small admin-text-muted">When one invoice line was a bundle split into several products, pick those products and record the bundle. The balance sheet then lists them under that bundle.</p>' +
      settlementNote +
      '<p class="admin-text-small admin-mb-1">' + lines.length + ' item' + (lines.length === 1 ? '' : 's') + ', ' + esc(gbp(total)) + ' at cost (GBP).</p>' +
      table(
        tableHeaders,
        lines.map(function (line) {
          const how = Number(line.event_use) ? 'For events' : (line.entry_method === 'barcode' ? 'Barcode' : 'Manual');
          const foreignCell = foreignSession && line.unit_foreign_minor != null
            ? '<td style="' + NUM + '">' + (Number(line.unit_foreign_minor) / 100).toFixed(2) + '</td>'
            : '';
          const gbpCells = foreignSession
            ? '<td style="' + NUM + '">' + esc(gbp(line.unit_cost_pence)) + '</td>' +
              '<td style="' + NUM + '">' + esc(gbp((Number(line.quantity) || 0) * (Number(line.unit_cost_pence) || 0))) + '</td>'
            : '<td style="' + NUM + '">' + esc(gbp(line.unit_cost_pence)) + '</td>' +
              '<td style="' + NUM + '">' + esc(gbp((Number(line.quantity) || 0) * (Number(line.unit_cost_pence) || 0))) + '</td>';
          return '<tr><td><input type="checkbox" class="checkbox-input finance-session-line-pick" value="' + line.id + '" aria-label="Pick ' + esc(line.product_name || line.name) + '"></td>' +
            '<td>' + esc(line.product_name || line.name) + (line.ean ? ' <span class="admin-text-small admin-text-muted">' + esc(line.ean) + '</span>' : '') +
            (line.bundle_name ? '<br><span class="admin-text-small admin-text-muted">From bundle: ' + esc(bundleLabel({ name: line.bundle_name, ean: line.bundle_ean, quantity: line.bundle_quantity })) + '</span>' : '') +
            '</td>' +
            '<td>' + how + '</td>' +
            '<td style="' + NUM + '">' + (Number(line.quantity) || 0) + '</td>' +
            foreignCell +
            gbpCells +
            '<td>' + (Number(line.removable) ? smallBtn('finance-session-line-remove', line.id, 'Remove', Number(line.event_use) ? 'data-event="1"' : '') : '') + '</td></tr>';
        }).join(''),
        'No items yet. Add each product from this receipt.'
      );
    panel.style.display = '';

    const form = panel.querySelector('#finance-session-header');
    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      const fd = new FormData(form);
      const submit = form.querySelector('button[type="submit"]');
      submit.disabled = true;
      try {
        let receiptUrl = session.receipt_url || null;
        let receiptKey;
        const file = fd.get('receipt');
        if (file && file.size) {
          const uploaded = await uploadReceipt(file);
          receiptUrl = uploaded.url;
          receiptKey = uploaded.key;
        }
        const body = Object.assign({
          supplier: fd.get('supplier'),
          received_date: fd.get('received_date'),
          reference: fd.get('reference'),
          notes: fd.get('notes'),
          receipt_url: receiptUrl
        }, sessionPaidBody(fd, fd.get('received_date')));
        if (receiptKey) body.receipt_key = receiptKey;
        await api('/admin/finance/import-sessions/' + session.id, { method: 'PUT', body: body });
        setStatus('Receipt details saved.');
        refreshAfterChange();
      } catch (err) {
        setStatus(err.message);
        submit.disabled = false;
      }
    });
  }

  function openBundleForm() {
    const picked = Array.prototype.map.call(
      document.querySelectorAll('.finance-session-line-pick:checked'),
      function (box) { return parseInt(box.value, 10); }
    );
    if (!picked.length) {
      setStatus('Pick the products that came in the bundle first.');
      return;
    }
    const first = (sessionLines || []).find(function (line) { return Number(line.id) === picked[0]; }) || {};
    Modal.form({
      title: 'Record bundle',
      submitText: 'Save bundle',
      size: 'sm',
      formContent:
        '<p class="admin-text-small" style="margin-top: 0;">' + picked.length + ' product' + (picked.length === 1 ? '' : 's') + ' picked.</p>' +
        field('Bundle name', '<input name="bundle_name" class="modal-form-input" value="' + esc(first.bundle_name || '') + '">',
          'As written on the invoice. Leave blank to remove these products from their bundle.') +
        field('Bundle EAN', '<input name="bundle_ean" class="modal-form-input" inputmode="numeric" value="' + esc(first.bundle_ean || '') + '">', 'Optional.') +
        field('Bundles bought', '<input type="number" name="bundle_quantity" min="1" step="1" class="modal-form-input" value="' + esc(first.bundle_quantity || '') + '">', 'Optional.'),
      onSubmit: async function (fd, modal) {
        await api('/admin/finance/import-sessions/' + openSessionId + '/bundle', {
          method: 'PUT',
          body: {
            line_ids: picked,
            bundle_name: fd.get('bundle_name'),
            bundle_ean: fd.get('bundle_ean'),
            bundle_quantity: fd.get('bundle_quantity')
          }
        });
        modal.close();
        setStatus(String(fd.get('bundle_name') || '').trim() ? 'Bundle saved.' : 'Products removed from their bundle.');
        refreshAfterChange();
      }
    });
  }

  function openSessionForm() {
    Modal.form({
      title: 'New import session',
      submitText: 'Start session',
      size: 'lg',
      formContent:
        field('Supplier', '<input name="supplier" class="modal-form-input" required>') +
        field('Date on the receipt', '<input type="date" name="received_date" class="modal-form-input" required value="' + today() + '">') +
        field('Reference', '<input name="reference" class="modal-form-input" placeholder="Invoice number">') +
        field('Receipt photo or PDF', '<input type="file" name="receipt" accept="image/*,application/pdf" class="modal-form-input" required>', 'Required. This file is kept with the import.') +
        field('Paid', paidSelect('paid_from', '')) +
        field('Paid date', '<input type="date" name="paid_date" class="modal-form-input">', 'Leave blank to use the receipt date.') +
        field('Notes', '<input name="notes" class="modal-form-input">'),
      onSubmit: async function (fd, modal) {
        const supplier = String(fd.get('supplier') || '').trim();
        if (!supplier) throw new Error(ERROR_MESSAGES.missing_supplier);
        const file = fd.get('receipt');
        if (!file || !file.size) throw new Error(ERROR_MESSAGES.missing_receipt);
        const uploaded = await uploadReceipt(file);
        const created = await api('/admin/finance/import-sessions', {
          method: 'POST',
          body: Object.assign({
            supplier: supplier,
            received_date: fd.get('received_date'),
            reference: fd.get('reference'),
            notes: fd.get('notes'),
            receipt_url: uploaded.url,
            receipt_key: uploaded.key
          }, sessionPaidBody(fd, fd.get('received_date')))
        });
        modal.close();
        refreshAfterChange();
        openSession(created.id);
      }
    });
  }

  async function loadProductChoices() {
    if (productChoices) return productChoices;
    const data = await api('/admin/products');
    productChoices = Array.isArray(data) ? data : [];
    return productChoices;
  }

  function productOptions(products, filter) {
    const q = String(filter || '').trim().toLowerCase();
    // Full list, no cap: the filter is the search (same pattern as /admin/#products).
    const matches = products.filter(function (p) {
      if (p.catalog_status === 'archived') return false;
      if (!q) return true;
      return String(p.name || '').toLowerCase().indexOf(q) !== -1
        || String(p.ean || '').indexOf(q) !== -1
        || String(p.id) === q;
    });
    if (!matches.length) return '<option value="">No matching products</option>';
    return matches.map(function (p) {
      const stock = Number(p.stock_quantity) || 0;
      return '<option value="' + p.id + '">' + esc(p.name) + ' (id ' + p.id + ', ' + stock + ' in stock)' + (p.ean ? ' ' + esc(p.ean) : '') + '</option>';
    }).join('');
  }

  function qtyCostFields() {
    return field('Quantity', '<input type="number" min="1" step="1" name="quantity" class="modal-form-input" required value="1">') +
      field('Cost each (£)', '<input type="number" min="0" step="0.01" name="unit_cost" class="modal-form-input" required>', 'What you paid the supplier for one unit, not the selling price.');
  }

  async function submitSessionLine(body, modal) {
    const quantity = parseInt(body.quantity, 10);
    const unitCost = toPence(body.unit_cost);
    if (!quantity || quantity < 1) throw new Error(ERROR_MESSAGES.invalid_quantity);
    if (unitCost == null) throw new Error(ERROR_MESSAGES.invalid_unit_cost);
    const payload = global.ShopImportLinePayload
      ? ShopImportLinePayload.fromFinanceModal({
        entry_method: body.entry_method,
        quantity: quantity,
        unit_cost_pence: unitCost,
        product_id: body.product_id || null,
        ean: body.ean || null,
        name: body.name || null,
        price_pence: body.price != null && body.price !== '' ? toPence(body.price) : null,
        category: body.category || null,
        summary: body.summary || null,
        description: body.description || null,
        image_url: body.image_url || null,
        disposition: body.disposition || null
      })
      : {
        entry_method: body.entry_method,
        quantity: quantity,
        unit_cost_pence: unitCost,
        product_id: body.product_id || null,
        ean: body.ean || null,
        name: body.name || null,
        price_pence: body.price != null && body.price !== '' ? toPence(body.price) : null,
        category: body.category || null,
        summary: body.summary || null,
        description: body.description || null,
        image_url: body.image_url || null,
        disposition: body.disposition || null
      };
    if (body.disposition === 'event_write_off') payload.disposition = 'event_write_off';
    if (!payload.product_id && payload.price_pence == null && body.needs_price) throw new Error(ERROR_MESSAGES.missing_price);
    const result = await api('/admin/finance/import-sessions/' + openSessionId + '/lines', { method: 'POST', body: payload });
    modal.close();
    const copy = result.filled_copy || [];
    const filledText = copy.indexOf('summary') !== -1 || copy.indexOf('full_description') !== -1;
    if (result.event_write_off) {
      setStatus('Added as an event expense. It is charged at cost and is not in shop stock.');
    } else if (result.created_product) {
      setStatus(filledText
        ? 'New product added to the shop and to this receipt, including the summary and description.'
        : 'New product added to the shop and to this receipt.');
    } else if (result.opens_existing_stock) {
      const sold = Number(result.backfilled_units) || 0;
      setStatus(sold
        ? 'Linked to the existing product. ' + sold + ' already sold ' + (sold === 1 ? 'unit is' : 'units are') + ' costed from this receipt. The shop stock count is unchanged.'
        : 'Linked to the existing product. No earlier sales needed a cost. The shop stock count is unchanged.');
    } else if (Number(result.backfilled_units) > 0) {
      setStatus('Cost batch recorded on the existing product; the shop stock count is unchanged. ' + result.backfilled_units + ' sold ' + (Number(result.backfilled_units) === 1 ? 'unit now has' : 'units now have') + ' a cost from this receipt.');
    } else if (result.matched_existing) {
      setStatus(filledText || copy.indexOf('price') !== -1
        ? 'Cost batch recorded, and the selling price, summary or description you entered was saved on the product. The shop stock count is unchanged.'
        : 'That product is already in the shop, so the receipt cost was linked to it. The shop stock count is unchanged.');
    } else setStatus('Item added to this receipt.');
    refreshAfterChange();
    // Only for existing products being updated; new products get the invoiced stock.
    if (result.stock_quantity != null && !result.created_product && !result.event_write_off) {
      openAmendStockQuantity([{
        product_id: result.product_id,
        name: result.product_name,
        stock_quantity: result.stock_quantity
      }]);
    }
  }

  function openSessionLine() {
    if (!openSessionId) return;
    openManualLine();
  }

  async function openManualLine() {
    let products = [];
    try {
      products = await loadProductChoices();
    } catch (e) {
      Modal.alert({ title: 'Products', message: esc(e.message) });
      return;
    }
    const modal = Modal.form({
      title: 'Add manually',
      submitText: 'Add to receipt',
      size: 'lg',
      formContent:
        '<div class="session-line-existing">' +
          field('Find a product', '<input class="modal-form-input session-line-filter" placeholder="Name, EAN, or product id">') +
          '<select name="product_id" class="modal-form-input session-line-products" size="6">' + productOptions(products, '') + '</select>' +
          '<p class="admin-text-small admin-text-muted">The receipt stores the cost and links it to this product. Sales that had no cost yet pick it up, including sales before the receipt date (pre-orders). The number in stock stays as it is.</p>' +
        '</div>' +
        '<label class="checkbox-label" style="display: flex; gap: 0.5rem; align-items: center; margin: 0.75rem 0;">' +
          '<input type="checkbox" name="new_product" class="checkbox-input session-line-new-toggle"> This is a new product' +
        '</label>' +
        '<div class="session-line-new" style="display: none;">' +
          field('Product name', '<input name="name" class="modal-form-input">') +
          field('EAN', '<input name="ean" class="modal-form-input" inputmode="numeric">', 'Optional. Stored on a new product so a later import can match it.') +
          field('Category', '<input name="category" class="modal-form-input">') +
        '</div>' +
        field('Use', '<select name="use" class="modal-form-input session-line-use"><option value="shop">Shop stock</option><option value="event">Used for events</option></select>', 'Used for events is charged as an expense at cost. It does not stay in shop stock.') +
        '<div class="session-line-shop">' +
          field('Selling price (£)', '<input type="number" min="0" step="0.01" name="price" class="modal-form-input">', 'The price you will charge in the shop. Filled in for a new product, and updates an existing one when you enter it.') +
          field('Summary', '<textarea name="summary" rows="2" class="modal-form-input"></textarea>') +
          field('Description', '<textarea name="description" rows="5" class="modal-form-input"></textarea>') +
        '</div>' +
        qtyCostFields(),
      onSubmit: async function (fd, m) {
        const isNew = fd.get('new_product') === 'on';
        const forEvents = fd.get('use') === 'event';
        if (!isNew && !fd.get('product_id')) throw new Error('Choose a product, or mark this as a new product.');
        if (isNew && !String(fd.get('name') || '').trim()) throw new Error(ERROR_MESSAGES.missing_name);
        await submitSessionLine({
          entry_method: 'manual',
          quantity: fd.get('quantity'),
          unit_cost: fd.get('unit_cost'),
          product_id: isNew ? null : fd.get('product_id'),
          ean: isNew ? fd.get('ean') : null,
          name: isNew ? fd.get('name') : null,
          price: forEvents ? null : fd.get('price'),
          category: isNew ? fd.get('category') : null,
          summary: forEvents ? null : fd.get('summary'),
          description: forEvents ? null : fd.get('description'),
          needs_price: isNew && !forEvents,
          disposition: forEvents ? 'event_write_off' : null
        }, m);
      }
    });
    const select = modal.querySelector('.session-line-products');
    modal.querySelector('.session-line-filter').addEventListener('input', function (e) {
      select.innerHTML = productOptions(products, e.target.value);
    });
    modal.querySelector('.session-line-new-toggle').addEventListener('change', function (e) {
      const showNew = e.target.checked;
      modal.querySelector('.session-line-new').style.display = showNew ? '' : 'none';
      modal.querySelector('.session-line-existing').style.display = showNew ? 'none' : '';
    });
    modal.querySelector('.session-line-use').addEventListener('change', function (e) {
      modal.querySelector('.session-line-shop').style.display = e.target.value === 'event' ? 'none' : '';
    });
  }

  function bind() {
    if (bound) return;
    bound = true;
    const on = function (id, evt, fn) { const node = el(id); if (node) node.addEventListener(evt, fn); };
    on('finance-pnl-run', 'click', runPnl);
    on('finance-pnl-csv', 'click', downloadPnlCsv);
    on('finance-bs-run', 'click', runBalanceSheet);
    on('finance-bs-csv', 'click', downloadBsCsv);
    on('finance-books-start-save', 'click', saveSettings);
    on('finance-bill-add', 'click', function () { openBillForm(null); });
    on('finance-expense-add', 'click', function () { openExpenseForm(null); });
    on('finance-expense-other', 'click', function () { openOtherExpenseForm(); });
    on('finance-accounts-pack', 'click', downloadAccountsPack);
    on('finance-summary-pdf', 'click', downloadSummaryPdf);
    on('finance-bills-unpaid', 'change', loadBills);
    on('finance-lots-remaining', 'change', loadLots);
    on('finance-session-new', 'click', function () { openSessionForm(); });
    on('finance-owed-mark-paid', 'click', function () { openRepayOwedBatch(checkedOwedItems()); });
    const owedTab = el('finance-tab');
    if (owedTab) {
      owedTab.addEventListener('change', function (e) {
        const t = e.target;
        if (!t || !owedTab.contains(t)) return;
        if (t.classList.contains('finance-owed-check')) updateOwedMarkPaidButton();
        else if (t.id === 'finance-owed-check-all') {
          document.querySelectorAll('.finance-owed-check').forEach(function (box) { box.checked = t.checked; });
          updateOwedMarkPaidButton();
        }
      });
    }
    on('finance-pnl-from', 'change', renderReceipts);
    on('finance-pnl-to', 'change', renderReceipts);

    const tab = el('finance-tab');
    if (tab) {
      tab.addEventListener('click', function (e) {
        const btn = e.target.closest('button');
        if (!btn || !tab.contains(btn)) return;
        if (btn.id === 'finance-session-back') { closeSessionPanel(); return; }
        if (btn.id === 'finance-session-add-manual') { openSessionLine(); return; }
        if (btn.id === 'finance-session-bundle') { openBundleForm(); return; }
        if (btn.id === 'finance-session-receipt-open') {
          viewReceipt('import', openSessionId).catch(function (err) { setStatus(err.message); });
          return;
        }
        const id = btn.getAttribute('data-id');
        if (!id) return;
        if (btn.classList.contains('finance-bill-pay')) openMarkPaid('bill', findById(bills, id));
        else if (btn.classList.contains('finance-bill-edit')) openBillForm(findById(bills, id));
        else if (btn.classList.contains('finance-expense-pay')) openMarkPaid('expense', findById(expenses, id));
        else if (btn.classList.contains('finance-expense-edit')) openExpenseForm(findById(expenses, id));
        else if (btn.classList.contains('finance-expense-receipt')) viewReceipt('expense', id).catch(function (err) { setStatus(err.message); });
        else if (btn.classList.contains('finance-expense-delete')) {
          confirmDelete('Delete this expense?', function () { return api('/admin/finance/expenses/' + id, { method: 'DELETE' }); });
        } else if (btn.classList.contains('finance-writeoff-undo')) {
          confirmDelete('Undo this write-off? The items go back into stock and the cost leaves the accounts.', function () {
            return api('/admin/stock/write-offs/' + id + '/undo', { method: 'POST' });
          });
        } else if (btn.classList.contains('finance-session-open')) openSession(id);
        else if (btn.classList.contains('finance-session-receipt')) viewReceipt('import', id).catch(function (err) { setStatus(err.message); });
        else if (btn.classList.contains('finance-session-line-remove')) {
          const message = btn.getAttribute('data-event') === '1'
            ? 'Remove this event expense from the receipt? Its cost will leave the accounts.'
            : 'Remove this item from the receipt and from stock?';
          confirmDelete(message, function () {
            return api('/admin/finance/import-sessions/' + openSessionId + '/lines/' + id, { method: 'DELETE' });
          });
        }
      });
    }
  }

  function init(options) {
    opts = options;
    bind();
    const now = new Date();
    if (el('finance-pnl-from') && !el('finance-pnl-from').value) {
      el('finance-pnl-from').value = isoDate(new Date(now.getFullYear(), now.getMonth(), 1));
    }
    if (el('finance-pnl-to') && !el('finance-pnl-to').value) el('finance-pnl-to').value = today();
    if (el('finance-bs-asof') && !el('finance-bs-asof').value) el('finance-bs-asof').value = today();
  }

  async function load() {
    if (!opts || !opts.isOwner()) return;
    await loadSettings();
    runPnl();
    runBalanceSheet();
    loadBills();
    loadExpenses();
    loadLots();
    loadSessions();
    loadOwedToOwner();
  }

  global.ShopFinance = {
    init: init,
    load: load,
    openReceiveStock: openReceiveStock,
    openWriteOff: openWriteOff,
    openAmendStockQuantity: openAmendStockQuantity,
    refreshImportSessions: function (sessionId) {
      refreshAfterChange();
      if (sessionId) openSession(sessionId);
    }
  };
})(window);
