import { describe, it, expect, vi, afterEach } from 'vitest'

/**
 * Tests for the Google Pay direct-integration endpoints:
 * - GET  /internal/payment-config              (storefront config, fail-closed)
 * - POST /internal/checkout/:id/google-pay     (SumUp process-checkout with payment_type 'google_pay')
 *
 * SumUp is mocked at the fetch layer, same pattern as checkout-flow.spec.ts.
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

function makeEnv(overrides: Record<string, any> = {}) {
	return {
		DB: makeFakeDb() as any,
		SUMUP_CLIENT_ID: 'cid',
		SUMUP_CLIENT_SECRET: 'secret',
		SUMUP_MERCHANT_CODE: 'MUZHYEAH',
		SUMUP_WEBHOOK_SECRET: 'wh',
		SUMUP_REFRESH_TOKEN: 'R1',
		INTERNAL_SECRET: 'internal',
		...overrides
	} as any
}

async function importApp() {
	vi.resetModules()
	const mod = await import('../src/index')
	return mod.default
}

function authedRequest(url: string, init: RequestInit = {}) {
	return new Request(url, {
		...init,
		headers: {
			'Content-Type': 'application/json',
			'X-Internal-Secret': 'internal',
			...(init.headers || {})
		}
	})
}

function mockSumUpToken(fetchMock: vi.Mock) {
	fetchMock.mockImplementation(async (url: any, init: any) => {
		const u = String(url)
		if (u === 'https://api.sumup.com/token') {
			return new Response(JSON.stringify({
				access_token: 'A1', token_type: 'Bearer', expires_in: 3600,
				scope: 'payments', refresh_token: 'R2'
			}), { status: 200 })
		}
		throw new Error('unexpected fetch: ' + u + ' ' + (init?.method || 'GET'))
	})
}

afterEach(() => {
	vi.unstubAllGlobals()
})

describe('GET /internal/payment-config', () => {
	it('fails closed: disabled + TEST environment by default', async () => {
		const app = await importApp()
		const res = await app.fetch(
			authedRequest('https://payments/internal/payment-config'),
			makeEnv(),
			{} as any
		)
		expect(res.status).toBe(200)
		const json: any = await res.json()
		expect(json.googlePay.enabled).toBe(false)
		expect(json.googlePay.environment).toBe('TEST')
		expect(json.googlePay.gateway).toBe('sumup')
		expect(json.googlePay.gatewayMerchantId).toBe('MUZHYEAH')
		expect(json.googlePay.merchantId).toBe('')
	})

	it('reflects GOOGLE_PAY_* env vars when set', async () => {
		const app = await importApp()
		const res = await app.fetch(
			authedRequest('https://payments/internal/payment-config'),
			makeEnv({
				GOOGLE_PAY_ENABLED: 'true',
				GOOGLE_PAY_ENVIRONMENT: 'PRODUCTION',
				GOOGLE_PAY_MERCHANT_ID: '12345678901234567890',
				GOOGLE_PAY_MERCHANT_NAME: 'Dice Bastion'
			}),
			{} as any
		)
		expect(res.status).toBe(200)
		const json: any = await res.json()
		expect(json.googlePay.enabled).toBe(true)
		expect(json.googlePay.environment).toBe('PRODUCTION')
		expect(json.googlePay.merchantId).toBe('12345678901234567890')
		expect(json.googlePay.merchantName).toBe('Dice Bastion')
	})

	it('rejects callers without the internal secret', async () => {
		const app = await importApp()
		const res = await app.fetch(
			new Request('https://payments/internal/payment-config'),
			makeEnv(),
			{} as any
		)
		expect(res.status).toBe(401)
	})
})

describe('POST /internal/checkout/:checkoutId/google-pay', () => {
	const paymentData = {
		apiVersion: 2,
		apiVersionMinor: 0,
		paymentMethodData: {
			description: 'Visa •••• 1111',
			tokenizationData: { type: 'PAYMENT_GATEWAY', token: 'google-token-data' },
			type: 'CARD',
			info: { cardNetwork: 'VISA', cardDetails: '1111' }
		}
	}

	it('rejects requests without a payment token', async () => {
		const app = await importApp()
		const res = await app.fetch(
			authedRequest('https://payments/internal/checkout/checkout-123/google-pay', {
				method: 'POST',
				body: JSON.stringify({ paymentData: { apiVersion: 2 }, amount: 4.5, currency: 'GBP' })
			}),
			makeEnv(),
			{} as any
		)
		expect(res.status).toBe(400)
		const json: any = await res.json()
		expect(json.error).toBe('missing_payment_token')
	})

	it('processes the checkout with payment_type google_pay and returns the paid checkout', async () => {
		const fetchMock = vi.fn(async (url: any, init: any) => {
			const u = String(url)
			if (u === 'https://api.sumup.com/token') {
				return new Response(JSON.stringify({
					access_token: 'A1', token_type: 'Bearer', expires_in: 3600,
					scope: 'payments', refresh_token: 'R2'
				}), { status: 200 })
			}
			if (u === 'https://api.sumup.com/v0.1/checkouts/checkout-123' && init?.method === 'PUT') {
				const body = JSON.parse(String(init.body))
				expect(body.payment_type).toBe('google_pay')
				expect(body.amount).toBe(4.5)
				expect(body.currency).toBe('GBP')
				expect(body.google_pay).toEqual(paymentData)
				expect(init.headers?.Authorization ?? init.headers?.authorization).toBe('Bearer A1')
				return new Response(JSON.stringify({
					id: 'checkout-123',
					status: 'PAID',
					transactions: [{ id: 'tx-1', status: 'SUCCESSFUL', transaction_code: 'TC1' }]
				}), { status: 200 })
			}
			throw new Error('unexpected fetch: ' + u)
		})
		vi.stubGlobal('fetch', fetchMock)

		const app = await importApp()
		const res = await app.fetch(
			authedRequest('https://payments/internal/checkout/checkout-123/google-pay', {
				method: 'POST',
				body: JSON.stringify({ paymentData, amount: 4.5, currency: 'GBP' })
			}),
			makeEnv(),
			{} as any
		)
		expect(res.status).toBe(200)
		const json: any = await res.json()
		expect(json.status).toBe('PAID')
	})

	it('returns 402 with decline details when SumUp does not mark the checkout paid', async () => {
		const fetchMock = vi.fn(async (url: any, init: any) => {
			const u = String(url)
			if (u === 'https://api.sumup.com/token') {
				return new Response(JSON.stringify({
					access_token: 'A1', token_type: 'Bearer', expires_in: 3600,
					scope: 'payments', refresh_token: 'R2'
				}), { status: 200 })
			}
			if (u === 'https://api.sumup.com/v0.1/checkouts/checkout-123' && init?.method === 'PUT') {
				return new Response(JSON.stringify({
					id: 'checkout-123',
					status: 'FAILED',
					transactions: [{
						id: 'tx-1', status: 'FAILED', transaction_code: 'TC1',
						result_code: 'DECLINED', response_code: '05', error_message: 'Do not honour'
					}]
				}), { status: 200 })
			}
			throw new Error('unexpected fetch: ' + u)
		})
		vi.stubGlobal('fetch', fetchMock)

		const app = await importApp()
		const res = await app.fetch(
			authedRequest('https://payments/internal/checkout/checkout-123/google-pay', {
				method: 'POST',
				body: JSON.stringify({ paymentData, amount: 4.5, currency: 'GBP' })
			}),
			makeEnv(),
			{} as any
		)
		expect(res.status).toBe(402)
		const json: any = await res.json()
		expect(json.checkout_id).toBe('checkout-123')
		expect(String(json.decline_reason)).toMatch(/DECLINED/)
		expect(json.transaction_codes).toEqual(['TC1'])
	})

	it('rejects callers without the internal secret', async () => {
		const app = await importApp()
		const res = await app.fetch(
			new Request('https://payments/internal/checkout/checkout-123/google-pay', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ paymentData, amount: 4.5, currency: 'GBP' })
			}),
			makeEnv(),
			{} as any
		)
		expect(res.status).toBe(401)
	})
})
