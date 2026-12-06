/**
 * Club invoice PDF for a period: category lines (drinks, memberships, renewals,
 * bundle membership parts, donations) with gross, SumUp fee and net, plus totals.
 */

import { buildTextPdf, pushWrapped } from './text-pdf.js'

export const CLUB_CATEGORY_LABELS = {
  membership_monthly: 'Membership (monthly)',
  membership_quarterly: 'Membership (quarterly)',
  membership_annual: 'Membership (annual)',
  membership: 'Membership',
  bundle_monthly: 'Bundle membership only (monthly)',
  bundle_quarterly: 'Bundle membership only (quarterly)',
  bundle_annual: 'Bundle membership only (annual)',
  bundle: 'Bundle membership only',
  renewal: 'Renewal',
  donation: 'Donation',
  drinks: 'Drinks'
}

export function clubCategoryLabel(raw) {
  return CLUB_CATEGORY_LABELS[raw] || raw || 'Other'
}

const gbp = (n) => `£${(Number(n) || 0).toFixed(2)}`

/** @param {Awaited<ReturnType<import('./accounts-sales.js').collectClubSales>>} sales */
export function buildClubInvoicePdf(sales) {
  const items = []
  items.push({ text: 'Invoice', size: 18, bold: true, gap: 24 })
  items.push({ text: 'Dice Bastion club accounts', size: 13, bold: true, gap: 18 })
  items.push({ text: `Period: ${sales.from} to ${sales.to}`, gap: 15 })
  items.push({ text: `Issued: ${new Date().toISOString().slice(0, 10)}`, gap: 24 })

  items.push({ text: 'Sales by category', size: 12, bold: true, gap: 18 })
  items.push({ text: 'Category', bold: true, amount: 'Gross', gap: 15 })
  items.push({ rule: true, gap: 12 })
  for (const row of sales.categories) {
    items.push({
      text: `${clubCategoryLabel(row.category)} (${row.quantity})`,
      amount: gbp(row.total_pounds),
      gap: 14
    })
  }
  items.push({ rule: true, gap: 12 })
  items.push({ text: 'Total gross', bold: true, amount: gbp(sales.totals.total_pounds), gap: 15 })
  items.push({ text: 'SumUp fees', amount: `-${gbp(sales.totals.sumup_fees_pounds)}`, gap: 15 })
  items.push({ text: 'Total net payable', bold: true, amount: gbp(sales.totals.net_payout), gap: 20 })

  const fees = sales.sumup_fees || {}
  pushWrapped(items, `Sales counted on the day they were paid. Net is gross minus the SumUp fee on each sale. Fees matched to synced SumUp payouts: ${gbp(fees.actual_pounds || 0)} on ${fees.actual_lines || 0} sale(s); estimated at the effective SumUp rate on ${fees.estimated_lines || 0} sale(s); no fee data yet for ${fees.unknown_lines || 0} sale(s). Line-item detail is in the CSV download on the club accounts tab.`, { size: 10, gap: 13, width: 92 })

  return buildTextPdf(items)
}
