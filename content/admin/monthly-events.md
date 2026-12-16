---
title: "Monthly Events Report"
layout: "single"
showHero: false
showDate: false
---

<script src="/js/utils.js?v=20261031c"></script>

<div id="report-auth-guard" style="text-align: center; padding: 3rem;">
  <p style="color: rgb(var(--color-neutral-500));">Checking authentication...</p>
</div>

<div id="report-content" style="display: none; max-width: 900px; margin: 3rem auto; padding: 0 1rem;">

  <div style="margin-bottom: 2rem;">
    <a href="/admin/" style="color: rgb(var(--color-primary-600)); text-decoration: underline;">Back to Admin Dashboard</a>
  </div>

  <h1 style="margin-top: 0;">Monthly Events Report</h1>
  <p style="color: rgb(var(--color-neutral-600));">Top 3 events of each month by paid tickets, plus monthly totals: tickets, revenue, event profit, event spend, and net after event spend. October to December 2026, with December to date. Event spend is one line item covering all event goods, costs, and event write-offs. The cash flow section at the bottom shows where we are at from the books start date, with money out broken down into cost of goods sold, unsold goods, and other costs.</p>

  <div id="report-body">
    <p style="color: rgb(var(--color-neutral-500));">Loading report...</p>
  </div>

</div>

<style>
.report-stat { flex: 1 1 130px; padding: 0.75rem 1rem; background: rgb(var(--color-neutral-100)); border: 1px solid rgb(var(--color-neutral-200)); border-radius: 8px; }
.dark .report-stat { background: rgb(var(--color-neutral-800)); border-color: rgb(var(--color-neutral-700)); }
.report-stat-label { font-size: 0.75rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: rgb(var(--color-neutral-500)); }
.dark .report-stat-label { color: rgb(var(--color-neutral-400)); }
.report-stat-value { font-size: 1.3rem; font-weight: 700; color: rgb(var(--color-neutral-900)); }
.dark .report-stat-value { color: rgb(var(--color-neutral-100)); }
</style>

<script>
(function () {
  const guard = document.getElementById('report-auth-guard');
  const content = document.getElementById('report-content');
  const body = document.getElementById('report-body');

  const today = new Date().toISOString().slice(0, 10);
  // The cash flow section runs to the end of December 2026 (after the Dune Secret
  // Lairs release on 18 Dec), while the monthly cards stay "to date".
  const CASHFLOW_TO = '2026-12-31';
  const MONTHS = [
    { label: 'October 2026', from: '2026-10-01', to: '2026-10-31' },
    { label: 'November 2026', from: '2026-11-01', to: '2026-11-30' }
  ];
  if (today >= '2026-12-01') {
    MONTHS.push({ label: 'December 2026 (to date)', from: '2026-12-01', to: today > '2026-12-31' ? '2026-12-31' : today });
  }

  function gbp(pence) {
    const n = (Number(pence) || 0) / 100;
    const sign = n < 0 ? '-' : '';
    return sign + '£' + Math.abs(n).toFixed(2);
  }

  function niceDate(iso) {
    const d = String(iso || '').slice(0, 10);
    if (!d) return '';
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const parts = d.split('-');
    return parts[2] + ' ' + (months[Number(parts[1]) - 1] || parts[1]) + ' ' + parts[0];
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // One line item for all event spend: event goods, event costs, and event-tagged write-offs.
  function eventSpend(pnl) {
    const e = pnl.expenses || {};
    const goods = Number(e.event_goods_pence) || 0;
    const writeOffs = Number(e.event_write_offs_pence) || 0;
    const costs = ((e.by_category || []).find(function (c) { return c.category === 'event_costs'; }) || {}).amount_pence || 0;
    return goods + writeOffs + (Number(costs) || 0);
  }

  function renderMonth(month, pnl) {
    const all = pnl.events || [];
    const events = all
      .slice()
      .sort(function (a, b) {
        return (Number(b.tickets) - Number(a.tickets)) ||
          (Number(b.revenue_pence) - Number(a.revenue_pence)) ||
          String(a.event_datetime || '').localeCompare(String(b.event_datetime || ''));
      })
      .slice(0, 3);

    const totals = all.reduce(function (acc, ev) {
      acc.tickets += Number(ev.tickets) || 0;
      acc.revenue += Number(ev.revenue_pence) || 0;
      acc.profit += Number(ev.profit_pence) || 0;
      return acc;
    }, { tickets: 0, revenue: 0, profit: 0 });

    const spend = eventSpend(pnl);
    const net = totals.profit - spend;

    function stat(label, value) {
      return '<div class="report-stat"><div class="report-stat-label">' + esc(label) + '</div>' +
        '<div class="report-stat-value">' + esc(value) + '</div></div>';
    }

    let rows = events.map(function (ev, i) {
      return '<tr>' +
        '<td style="padding: 0.5rem 0.75rem; border-bottom: 1px solid rgb(var(--color-neutral-200));">' + (i + 1) + '</td>' +
        '<td style="padding: 0.5rem 0.75rem; border-bottom: 1px solid rgb(var(--color-neutral-200));">' + esc(ev.name) + '</td>' +
        '<td style="padding: 0.5rem 0.75rem; border-bottom: 1px solid rgb(var(--color-neutral-200)); white-space: nowrap;">' + esc(niceDate(ev.event_datetime)) + '</td>' +
        '<td style="padding: 0.5rem 0.75rem; border-bottom: 1px solid rgb(var(--color-neutral-200)); text-align: right;">' + (Number(ev.tickets) || 0) + '</td>' +
        '<td style="padding: 0.5rem 0.75rem; border-bottom: 1px solid rgb(var(--color-neutral-200)); text-align: right;">' + gbp(ev.revenue_pence) + '</td>' +
        '<td style="padding: 0.5rem 0.75rem; border-bottom: 1px solid rgb(var(--color-neutral-200)); text-align: right;">' + gbp(ev.profit_pence) + '</td>' +
        '</tr>';
    }).join('');

    if (!rows) {
      rows = '<tr><td colspan="6" style="padding: 0.75rem; color: rgb(var(--color-neutral-500));">No events with paid tickets in this month.</td></tr>';
    }

    return '<section style="margin-bottom: 2.5rem; padding: 1.5rem; background: rgb(var(--color-neutral-50)); border: 1px solid rgb(var(--color-neutral-200)); border-radius: 12px;">' +
      '<h2 style="margin-top: 0;">' + esc(month.label) + '</h2>' +
      '<div style="overflow-x: auto;">' +
      '<table style="width: 100%; border-collapse: collapse; font-size: 0.95rem;">' +
      '<thead><tr>' +
      '<th style="padding: 0.5rem 0.75rem; border-bottom: 2px solid rgb(var(--color-neutral-300)); text-align: left;">#</th>' +
      '<th style="padding: 0.5rem 0.75rem; border-bottom: 2px solid rgb(var(--color-neutral-300)); text-align: left;">Event</th>' +
      '<th style="padding: 0.5rem 0.75rem; border-bottom: 2px solid rgb(var(--color-neutral-300)); text-align: left;">Date</th>' +
      '<th style="padding: 0.5rem 0.75rem; border-bottom: 2px solid rgb(var(--color-neutral-300)); text-align: right;">Tickets</th>' +
      '<th style="padding: 0.5rem 0.75rem; border-bottom: 2px solid rgb(var(--color-neutral-300)); text-align: right;">Revenue</th>' +
      '<th style="padding: 0.5rem 0.75rem; border-bottom: 2px solid rgb(var(--color-neutral-300)); text-align: right;">Profit</th>' +
      '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<div style="display: flex; flex-wrap: wrap; gap: 0.75rem; margin-top: 1.25rem;">' +
      stat('Events', all.length) +
      stat('Tickets', totals.tickets) +
      stat('Revenue', gbp(totals.revenue)) +
      stat('Event profit', gbp(totals.profit)) +
      stat('Event spend', gbp(spend)) +
      stat('Net after spend', gbp(net)) +
      '</div></section>';
  }

  function renderCashFlow(settings, sheet, pnl) {
    const from = settings.books_start_date || sheet.books_start_date || '';
    const moneyIn = Number(sheet.money_in_pence) || 0;
    const moneyOut = Number(sheet.money_out_pence) || 0;
    const cashGenerated = moneyIn - moneyOut;
    // Money out already includes what was paid for unsold goods, so the split below is
    // informational: it partitions money out, it is not subtracted again.
    const stock = Number(sheet.assets && sheet.assets.stock_at_cost_pence) || 0;
    const cogs = Number(pnl && pnl.cost_of_goods_sold_pence) || 0;
    const otherOut = moneyOut - cogs - stock;
    const unpaid = (Number(sheet.liabilities && sheet.liabilities.unpaid_supplier_bills_pence) || 0) +
      (Number(sheet.liabilities && sheet.liabilities.unpaid_expenses_pence) || 0);
    const creditOwed = Number(sheet.liabilities && sheet.liabilities.store_credit_owed_pence) || 0;
    const position = cashGenerated - unpaid - creditOwed;
    // Cards held for resale are an asset at the lower of import cost and ask price (IAS 2);
    // they are not part of the cash flow, and sold cards are already revenue.
    const cardsAsset = Number(sheet.assets && sheet.assets.cards_at_cost_or_nrv_pence) || 0;

    function line(label, pence, opts) {
      const o = opts || {};
      const style = 'padding: 0.5rem 0.75rem; border-bottom: 1px solid rgb(var(--color-neutral-200));' +
        (o.bold ? ' font-weight: 700;' : '') + (o.indent ? ' padding-left: 2rem;' : '');
      return '<tr>' +
        '<td style="' + style + '">' + esc(label) + '</td>' +
        '<td style="' + style + ' text-align: right; white-space: nowrap;">' + gbp(pence) + '</td>' +
        '</tr>';
    }

    return '<section style="margin-bottom: 2.5rem; padding: 1.5rem; background: rgb(var(--color-neutral-50)); border: 1px solid rgb(var(--color-neutral-200)); border-radius: 12px;">' +
      '<h2 style="margin-top: 0;">Cash flow since ' + esc(niceDate(from)) + ' to ' + esc(niceDate(sheet.as_of)) + '</h2>' +
      '<p style="margin-top: 0; color: rgb(var(--color-neutral-600)); font-size: 0.875rem;">Cash view from the books start date, not profit: money actually in and out. Money out is split into cost of goods sold, unsold goods still in stock, and other costs. Cards held for resale are listed below as an asset at the lower of import cost and ask price; they do not change the cash flow.</p>' +
      '<div style="overflow-x: auto;">' +
      '<table style="width: 100%; border-collapse: collapse; font-size: 0.95rem;"><tbody>' +
      line('Money in (shop sales and event tickets, after fees and store credit)', moneyIn) +
      line('Money out (supplier bills and expenses paid)', -moneyOut, { bold: true }) +
      line('Cost of goods sold', -cogs, { indent: true }) +
      line('Unsold goods (stock at cost)', -stock, { indent: true }) +
      line('Other costs (expenses, fees, bill extras)', -otherOut, { indent: true }) +
      line('Cash generated', cashGenerated, { bold: true }) +
      line('Unpaid supplier bills and expenses', -unpaid) +
      line('Store credit owed to customers', -creditOwed) +
      line('Where we are at', position, { bold: true }) +
      line('Cards on hand at lower of cost or ask price (asset, not in cash flow)', cardsAsset) +
      '</tbody></table></div></section>';
  }

  async function loadReport() {
    try {
      const sections = [];
      for (const month of MONTHS) {
        const pnl = await window.utils.adminFetchJson('/admin/finance/pnl?from=' + month.from + '&to=' + month.to);
        sections.push(renderMonth(month, pnl));
      }
      const settings = await window.utils.adminFetchJson('/admin/finance/settings');
      const sheet = await window.utils.adminFetchJson('/admin/finance/balance-sheet?as_of=' + CASHFLOW_TO);
      const from = settings.books_start_date || sheet.books_start_date || '2026-01-01';
      const pnl = await window.utils.adminFetchJson('/admin/finance/pnl?from=' + from + '&to=' + CASHFLOW_TO);
      sections.push(renderCashFlow(settings, sheet, pnl));
      body.innerHTML = sections.join('');
    } catch (e) {
      body.innerHTML = '<p style="color: rgb(var(--color-neutral-600));">Could not load the report: ' + esc(e && e.message ? e.message : e) + '</p>';
    }
  }

  async function checkAuth() {
    const token = window.utils.session.get();
    if (!token) {
      guard.innerHTML = '<p style="color: rgb(var(--color-neutral-600));">Access denied. <a href="/admin/" style="color: rgb(var(--color-primary-600)); text-decoration: underline;">Login to admin</a></p>';
      return;
    }
    try {
      await window.utils.adminFetchJson('/admin/verify');
      guard.style.display = 'none';
      content.style.display = 'block';
      loadReport();
    } catch (e) {
      guard.innerHTML = '<p style="color: rgb(var(--color-neutral-600));">Session expired or not authorized. <a href="/admin/" style="color: rgb(var(--color-primary-600)); text-decoration: underline;">Login to admin</a></p>';
    }
  }

  checkAuth();
})();
</script>
