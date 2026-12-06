/**
 * Club accounts: paid sales for a period (drinks, memberships, renewals, bundle
 * membership parts, donations) with SumUp fees actual where a payout matches and
 * estimated at the effective rate otherwise. Shared by the report endpoint and
 * the club invoice PDF.
 */

import { loadSumUpFeeContext } from './shop-ledger.js'

function accountsPounds(value) {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

/**
 * @param {object} db D1 database
 * @param {string} from ISO date, inclusive
 * @param {string} to ISO date, inclusive
 */
export async function collectClubSales(db, from, to) {
  const dateSql = (alias) =>
    `strftime('%Y-%m-%d', ${alias}.created_at) >= ? AND strftime('%Y-%m-%d', ${alias}.created_at) <= ?`
  const paidSql = (alias) => `UPPER(COALESCE(${alias}.payment_status, '')) = 'PAID'`

  async function runLines(sql) {
    try {
      const rows = await db.prepare(sql).bind(from, to).all()
      return rows.results || []
    } catch (e) {
      console.warn('[accounts/sales] query failed:', e.message)
      return []
    }
  }

  const chunks = await Promise.all([
    runLines(`
      SELECT t.id AS id, t.created_at AS created_at,
        CASE m.plan
          WHEN 'monthly' THEN 'membership_monthly'
          WHEN 'quarterly' THEN 'membership_quarterly'
          WHEN 'annual' THEN 'membership_annual'
          ELSE 'membership'
        END AS category,
        t.amount * 1.0 AS amount_pounds,
        t.amount * 1.0 AS charged_pounds,
        t.sumup_transaction_code AS tx_code,
        'sumup' AS payment_method
      FROM memberships m
      JOIN transactions t ON t.order_ref = m.order_ref
      WHERE t.transaction_type = 'membership'
        AND ${paidSql('t')}
        AND ${dateSql('t')}
    `),
    runLines(`
      SELECT t.id AS id, t.created_at AS created_at,
        'renewal' AS category,
        t.amount * 1.0 AS amount_pounds,
        t.amount * 1.0 AS charged_pounds,
        t.sumup_transaction_code AS tx_code,
        'sumup' AS payment_method
      FROM transactions t
      WHERE t.transaction_type = 'renewal'
        AND ${paidSql('t')}
        AND ${dateSql('t')}
    `),
    runLines(`
      SELECT t.id AS id, t.created_at AS created_at,
        'donation' AS category,
        t.amount * 1.0 AS amount_pounds,
        t.amount * 1.0 AS charged_pounds,
        t.sumup_transaction_code AS tx_code,
        'sumup' AS payment_method
      FROM transactions t
      WHERE t.transaction_type = 'donation'
        AND ${paidSql('t')}
        AND ${dateSql('t')}
    `),
    // Event+membership bundles: count membership plan price only (£10/£25/£90), not the event ticket.
    runLines(`
      SELECT t.id AS id, t.created_at AS created_at,
        CASE m.plan
          WHEN 'monthly' THEN 'bundle_monthly'
          WHEN 'quarterly' THEN 'bundle_quarterly'
          WHEN 'annual' THEN 'bundle_annual'
          ELSE 'bundle'
        END AS category,
        CASE m.plan
          WHEN 'monthly' THEN 10
          WHEN 'quarterly' THEN 25
          WHEN 'annual' THEN 90
          ELSE t.amount * 1.0
        END AS amount_pounds,
        t.amount * 1.0 AS charged_pounds,
        t.sumup_transaction_code AS tx_code,
        'sumup' AS payment_method
      FROM memberships m
      JOIN transactions t ON t.order_ref = m.order_ref
      WHERE t.transaction_type = 'event_membership_bundle'
        AND ${paidSql('t')}
        AND ${dateSql('t')}
    `),
    // /drinks walk-ins (SumUp at the bar). Admin POS may also use Walk-in defaults but sets sale_channel='pos'.
    runLines(`
      SELECT o.id AS id, o.created_at AS created_at,
        'drinks' AS category,
        o.total / 100.0 AS amount_pounds,
        o.total / 100.0 AS charged_pounds,
        NULL AS tx_code,
        COALESCE(NULLIF(o.payment_method, ''), 'sumup') AS payment_method
      FROM orders o
      WHERE ${paidSql('o')}
        AND (o.name = 'Walk-in' OR lower(o.email) = 'walk-in')
        AND IFNULL(o.sale_channel, '') != 'pos'
        AND ${dateSql('o')}
    `)
  ])
  const rows = chunks.flat()

  // Exact fees: SumUp payout rows are per transaction (amount_pence is net of fee_pence).
  // Lines with no matching payout row (drinks orders store no transaction code) are estimated.
  const { feeByCode, estimateRate } = await loadSumUpFeeContext(db, rows.map(r => r.tx_code))

  const round2 = (n) => Math.round(n * 100) / 100
  const lineItems = rows.map(row => {
    const amount = round2(accountsPounds(row.amount_pounds))
    const charged = accountsPounds(row.charged_pounds) || amount
    const method = String(row.payment_method || 'sumup').toLowerCase()
    let fee = 0
    let feeBasis = 'none'
    if (method === 'sumup') {
      const code = row.tx_code ? String(row.tx_code) : null
      if (code && feeByCode.has(code)) {
        // Bundles: SumUp charged the full bundle, so apportion the fee to the membership part.
        fee = round2((feeByCode.get(code) / 100) * (charged > 0 ? amount / charged : 1))
        feeBasis = 'actual'
      } else if (estimateRate != null) {
        fee = round2(amount * estimateRate)
        feeBasis = 'estimated'
      } else {
        feeBasis = 'unknown'
      }
    }
    return {
      id: row.id,
      created_at: row.created_at,
      category: row.category || 'other',
      payment_method: method,
      amount_pounds: amount,
      fee_pounds: fee,
      fee_basis: feeBasis,
      net_payout: round2(amount - fee)
    }
  }).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))

  const grouped = new Map()
  for (const item of lineItems) {
    const prev = grouped.get(item.category) || { category: item.category, quantity: 0, total_pounds: 0, fee_pounds: 0, net_payout: 0 }
    prev.quantity += 1
    prev.total_pounds += item.amount_pounds
    prev.fee_pounds += item.fee_pounds
    prev.net_payout += item.net_payout
    grouped.set(item.category, prev)
  }

  const categories = [...grouped.values()]
    .map(row => ({
      ...row,
      total_pounds: round2(row.total_pounds),
      fee_pounds: round2(row.fee_pounds),
      net_payout: round2(row.net_payout)
    }))
    .sort((a, b) => a.category.localeCompare(b.category))

  const sumBy = (key, basis) => round2(lineItems
    .filter(r => !basis || r.fee_basis === basis)
    .reduce((sum, r) => sum + r[key], 0))
  const countBasis = (basis) => lineItems.filter(r => r.fee_basis === basis).length

  return {
    from,
    to,
    categories,
    line_items: lineItems,
    sumup_fees: {
      pounds: sumBy('fee_pounds'),
      actual_pounds: sumBy('fee_pounds', 'actual'),
      estimated_pounds: sumBy('fee_pounds', 'estimated'),
      actual_lines: countBasis('actual'),
      estimated_lines: countBasis('estimated'),
      unknown_lines: countBasis('unknown'),
      estimate_rate: estimateRate
    },
    totals: {
      quantity: lineItems.length,
      total_pounds: sumBy('amount_pounds'),
      sumup_fees_pounds: sumBy('fee_pounds'),
      net_payout: sumBy('net_payout')
    }
  }
}
