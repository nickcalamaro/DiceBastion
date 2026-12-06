import { describe, it, expect, vi, afterEach } from 'vitest'

/**
 * End-to-end test of POST /internal/checkout through the worker app with SumUp mocked:
 * token exchange (with rotation) -> checkout creation. Guards against regressions in
 * the refresh-token persistence flow when creating checkouts (drinks/shop/events).
 */

function makeFakeDb() {
	const store = new Map<string, string>()
	return {
		store,
		prepare(sql: string) {
			return {
				run: async () => ({ meta: { changes: 1 } }),
				first: async () => null,
				bind(...args: any[]) {
					return {
						run: async () => {
							if (sql.includes('INSERT INTO worker_secrets')) store.set(String(args[0]), String(args[1]))
							return { meta: { changes: 1 } }
						},
						first: async () => {
							if (sql.includes('SELECT value FROM worker_secrets')) {
								const v = store.get(String(args[0]))
								return v ? { value: v } : null
							}
							return null
						},
					}
				},
			}
		},
	}
}

afterEach(() => {
	vi.unstubAllGlobals()
})

describe('POST /internal/checkout (SumUp mocked)', () => {
	it('exchanges the refresh token (persisting rotation) and creates a checkout', async () => {
		const db = makeFakeDb()
		const env = {
			DB: db as any,
			SUMUP_CLIENT_ID: 'cid',
			SUMUP_CLIENT_SECRET: 'secret',
			SUMUP_MERCHANT_CODE: 'MUZHYEAH',
			SUMUP_WEBHOOK_SECRET: 'wh',
			SUMUP_REFRESH_TOKEN: 'R1',
			INTERNAL_SECRET: 'internal',
		} as any

		const fetchMock = vi.fn(async (url: any, init: any) => {
			const u = String(url)
			if (u === 'https://api.sumup.com/token') {
				return new Response(JSON.stringify({
					access_token: 'A1', token_type: 'Bearer', expires_in: 3600,
					scope: 'payments payment_instruments', refresh_token: 'R2'
				}), { status: 200 })
			}
			if (u === 'https://api.sumup.com/v0.1/checkouts') {
				const body = JSON.parse(String(init.body))
				expect(init.headers?.Authorization ?? init.headers?.authorization).toBe('Bearer A1')
				return new Response(JSON.stringify({ id: 'checkout-123', status: 'PENDING', ...body }), { status: 200 })
			}
			throw new Error('unexpected fetch: ' + u)
		})
		vi.stubGlobal('fetch', fetchMock)

		vi.resetModules()
		const mod = await import('../src/index')
		const app = mod.default

		const res = await app.fetch(
			new Request('https://payments/internal/checkout', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json', 'X-Internal-Secret': 'internal' },
				body: JSON.stringify({
					amount: 4.5, currency: 'GBP', orderRef: 'ORD-test',
					description: 'drinks', redirectUrl: 'https://dicebastion.com/thank-you',
					webhookUrl: 'https://dicebastion.com/api/webhooks/sumup'
				})
			}),
			env,
			{} as any
		)
		expect(res.status).toBe(200)
		const json: any = await res.json()
		expect(json.id).toBe('checkout-123')
		// Rotated refresh token must have been persisted to D1 during the exchange
		expect(db.store.get('sumup_refresh_token')).toBe('R2')
	})

	it('returns 500 with the token error message when SumUp rejects the refresh token', async () => {
		const db = makeFakeDb()
		const env = {
			DB: db as any,
			SUMUP_CLIENT_ID: 'cid',
			SUMUP_CLIENT_SECRET: 'secret',
			SUMUP_MERCHANT_CODE: 'MUZHYEAH',
			SUMUP_WEBHOOK_SECRET: 'wh',
			SUMUP_REFRESH_TOKEN: 'R-stale',
			INTERNAL_SECRET: 'internal',
		} as any

		vi.stubGlobal('fetch', vi.fn(async () =>
			new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 })
		))

		vi.resetModules()
		const mod = await import('../src/index')

		const res = await mod.default.fetch(
			new Request('https://payments/internal/checkout', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json', 'X-Internal-Secret': 'internal' },
				body: JSON.stringify({ amount: 4.5, currency: 'GBP', orderRef: 'ORD-test', description: 'drinks' })
			}),
			env,
			{} as any
		)
		expect(res.status).toBe(500)
		const json: any = await res.json()
		expect(String(json.error)).toMatch(/invalid_grant/)
	})
})
