/**
 * Payout receipt for repaying the owner: a PDF with the payout details plus a zip
 * that also carries the stored receipt file of each constituent invoice/expense.
 */

import { buildTextPdf, pushWrapped } from './text-pdf.js'
import { zipStore } from './zip-store.js'

const gbp = (pence) => `£${((Number(pence) || 0) / 100).toFixed(2)}`

/**
 * @param {{ paidDate: string, totalPence: number, items: { kind: string, label: string|null, reference: string|null, item_date: string, amount_pence: number, receipt_key: string|null }[] }} payout
 */
export function buildPayoutReceiptPdf(payout) {
  const items = []
  items.push({ text: 'Payout receipt', size: 18, bold: true, gap: 24 })
  items.push({ text: 'Repayment to the owner from the Dice Bastion bank account', size: 12, gap: 18 })
  items.push({ text: `Paid back on: ${payout.paidDate}`, gap: 24 })

  items.push({ text: 'Item', bold: true, amount: 'Amount', gap: 15 })
  items.push({ rule: true, gap: 12 })
  for (const item of payout.items) {
    const kind = item.kind === 'invoice' ? 'Invoice' : 'Expense'
    const ref = item.reference ? ` (${item.reference})` : ''
    items.push({
      text: `${item.item_date}  ${kind}  ${item.label || ''}${ref}`,
      amount: gbp(item.amount_pence),
      gap: 14
    })
  }
  items.push({ rule: true, gap: 12 })
  items.push({ text: 'Total paid back', bold: true, amount: gbp(payout.totalPence), gap: 20 })

  const attached = payout.items.filter(i => i.receipt_key)
  if (attached.length) {
    pushWrapped(items, `Attached in this zip: the stored receipt file for each of the ${attached.length} invoice(s)/expense(s) above that has one on file.`, { size: 10, gap: 13, width: 92 })
  } else {
    pushWrapped(items, 'No receipt files are on file for these items, so none are attached.', { size: 10, gap: 13, width: 92 })
  }
  return buildTextPdf(items)
}

/**
 * Builds the downloadable payout pack: payout-receipt.pdf plus each constituent
 * receipt pulled from the bucket. Returns null when no bucket is available.
 * @param {{ get: Function } | null | undefined} bucket R2 bucket (env.IMAGES)
 */
export async function buildPayoutReceiptPack(bucket, payout) {
  const files = [{ name: 'payout-receipt.pdf', data: buildPayoutReceiptPdf(payout) }]
  const attached = []
  for (const item of payout.items) {
    if (!item.receipt_key || !bucket || typeof bucket.get !== 'function') continue
    const object = await bucket.get(item.receipt_key)
    if (!object) continue
    const bytes = new Uint8Array(await object.arrayBuffer())
    const name = `receipts/${item.kind}-${item.id}-${String(item.receipt_key).split('/').pop()}`
    files.push({ name, data: bytes })
    attached.push(name)
  }
  return { data: zipStore(files), files: ['payout-receipt.pdf', ...attached], attached }
}
