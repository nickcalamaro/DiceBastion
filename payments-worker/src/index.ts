/**
 * Dice Bastion - Payments Worker
 * 
 * Handles ALL SumUp payment integration:
 * - OAuth token management
 * - Customer creation
 * - Checkout creation
 * - Payment verification
 * - Payment instrument (card) tokenization
 * - Recurring charges
 * - Webhook signature verification
 * 
 * Business logic (memberships, events, shop) stays in main worker.
 */

import { Hono } from 'hono'
import { cors } from 'hono/cors'

type Bindings = {
	DB: D1Database
	SUMUP_CLIENT_ID: string
	SUMUP_CLIENT_SECRET: string
	SUMUP_MERCHANT_CODE: string
	SUMUP_WEBHOOK_SECRET: string
	SUMUP_REFRESH_TOKEN?: string
	INTERNAL_SECRET: string
	CURRENCY?: string
	// Google Pay (direct integration via SumUp gateway tokenization).
	// GOOGLE_PAY_ENABLED='true' shows the button on checkout; environment is 'TEST'
	// until Google approves production access, then 'PRODUCTION' + merchant id.
	GOOGLE_PAY_ENABLED?: string
	GOOGLE_PAY_ENVIRONMENT?: string
	GOOGLE_PAY_MERCHANT_ID?: string
	GOOGLE_PAY_MERCHANT_NAME?: string
}

const app = new Hono<{ Bindings: Bindings }>()

/**
 * Constant-time string comparison to prevent timing attacks on the internal secret.
 */
function timingSafeEqual(a: string, b: string): boolean {
	const encoder = new TextEncoder()
	const aBytes = encoder.encode(a)
	const bBytes = encoder.encode(b)
	// XOR all bytes; non-zero length difference is folded in via the initial seed
	const len = Math.max(aBytes.length, bBytes.length)
	let result = aBytes.length ^ bBytes.length
	for (let i = 0; i < len; i++) {
		result |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0)
	}
	return result === 0
}

// Request logging middleware — intentionally omits headers to avoid leaking secrets in logs
app.use('/*', async (c, next) => {
	console.log('Request received:', {
		method: c.req.method,
		path: c.req.path
	})
	await next()
})

// CORS middleware — restricted to the main worker origin; this is an internal service
app.use('/*', cors({
	origin: ['https://dicebastion-memberships.ncalamaro.workers.dev', 'https://dicebastion.com', 'https://www.dicebastion.com'],
	allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
	allowHeaders: ['Content-Type', 'Authorization', 'X-Internal-Secret'],
}))

// Internal authentication middleware
app.use('/internal/*', async (c, next) => {
	const secret = c.req.header('X-Internal-Secret')
	if (!secret || !c.env.INTERNAL_SECRET || !timingSafeEqual(secret, c.env.INTERNAL_SECRET)) {
		console.warn('Auth failed for path:', c.req.path)
		return c.json({ error: 'Unauthorized' }, 401)
	}
	await next()
})

// ==================== SUMUP HELPER FUNCTIONS ====================

interface SumUpTokenResponse {
	access_token: string
	token_type: string
	expires_in: number
	scope: string
	refresh_token?: string
}

/**
 * SumUp ROTATES refresh tokens: every grant_type=refresh_token response carries a new
 * refresh_token and invalidates the one presented. The current token is therefore kept
 * in the shared D1 database (worker_secrets table); the static SUMUP_REFRESH_TOKEN
 * secret is only the bootstrap value. The rotated token is persisted BEFORE the access
 * token is used, so a crash mid-request never loses it.
 */
const SUMUP_REFRESH_TOKEN_KEY = 'sumup_refresh_token'

// In-memory access-token cache. SumUp access tokens live ~3600 s; reuse until 5 min early.
let _sumupTokenCache: { token: string | null; expiresAt: number } = { token: null, expiresAt: 0 }
// Single-flight: parallel requests in this isolate share one token exchange instead of
// racing each other with the same refresh token.
let _sumupTokenInFlight: Promise<SumUpTokenResponse> | null = null

async function ensureSecretsTable(env: Bindings): Promise<void> {
	await env.DB.prepare(`
		CREATE TABLE IF NOT EXISTS worker_secrets (
			key TEXT PRIMARY KEY,
			value TEXT NOT NULL,
			updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
		)
	`).run()
}

async function getStoredRefreshToken(env: Bindings): Promise<string | null> {
	try {
		await ensureSecretsTable(env)
		const row = await env.DB.prepare('SELECT value FROM worker_secrets WHERE key = ?')
			.bind(SUMUP_REFRESH_TOKEN_KEY)
			.first<{ value: string }>()
		return row?.value || null
	} catch (e: any) {
		console.warn('[SumUp] could not read stored refresh token, using secret fallback:', e?.message || e)
		return null
	}
}

async function storeRefreshToken(env: Bindings, token: string): Promise<void> {
	try {
		await ensureSecretsTable(env)
		await env.DB.prepare(`
			INSERT INTO worker_secrets (key, value, updated_at)
			VALUES (?, ?, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
			ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
		`).bind(SUMUP_REFRESH_TOKEN_KEY, token).run()
	} catch (e: any) {
		// Non-fatal for this request (the access token still works); the next exchange would
		// fail with invalid_grant and need scripts/sumup-reauth.mjs, so log loudly.
		console.error('[SumUp] FAILED to persist rotated refresh token to D1:', e?.message || e)
	}
}

/** Perform one token exchange. Throws an error carrying .status/.body on HTTP failure. */
async function requestSumUpToken(env: Bindings, scopes: string, refreshToken: string | null): Promise<SumUpTokenResponse> {
	const params = new URLSearchParams()

	// If a refresh token is available, use the refresh_token grant. When using
	// refresh_token, the originally authorized scopes apply, so no 'scope' param is set.
	if (refreshToken) {
		params.set('grant_type', 'refresh_token')
		params.set('client_id', env.SUMUP_CLIENT_ID)
		params.set('client_secret', env.SUMUP_CLIENT_SECRET)
		params.set('refresh_token', refreshToken)
	} else {
		// Fallback to client_credentials grant
		params.set('grant_type', 'client_credentials')
		params.set('client_id', env.SUMUP_CLIENT_ID)
		params.set('client_secret', env.SUMUP_CLIENT_SECRET)
		params.set('scope', scopes)
	}

	const res = await fetch('https://api.sumup.com/token', {
		method: 'POST',
		headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
		body: params.toString()
	})
	const txt = await res.text()

	if (!res.ok) {
		const err: any = new Error(`SumUp token error (${res.status}): ${txt}`)
		err.status = res.status
		err.body = txt
		throw err
	}

	return JSON.parse(txt) as SumUpTokenResponse
}

/**
 * Get SumUp OAuth token
 * Supports two flows:
 * 1. Authorization Code (with refresh_token) - refresh token is rotated on every use and
 *    the replacement is persisted to D1, so this survives SumUp's single-use rotation.
 * 2. Client Credentials - stateless fallback when no refresh token is configured.
 */
export async function sumupToken(env: Bindings, scopes: string): Promise<SumUpTokenResponse> {
	// Reuse the cached access token until 5 min before expiry.
	if (_sumupTokenCache.token && Date.now() < _sumupTokenCache.expiresAt) {
		return { access_token: _sumupTokenCache.token, token_type: 'Bearer', expires_in: 0, scope: '' }
	}
	if (_sumupTokenInFlight) return _sumupTokenInFlight

	_sumupTokenInFlight = (async () => {
		try {
			// Prefer the rotated token stored in D1; fall back to the static secret.
			let refreshToken = await getStoredRefreshToken(env)
			if (!refreshToken) refreshToken = env.SUMUP_REFRESH_TOKEN || null

			const isInvalidGrant = (e: any) =>
				(e?.status === 400 || e?.status === 401) && /invalid_grant/i.test(String(e?.body || e?.message || ''))

			let json: SumUpTokenResponse | null = null
			let lastErr: any = null
			try {
				json = await requestSumUpToken(env, scopes, refreshToken)
			} catch (e: any) {
				lastErr = e
				// The presented token was rejected (SumUp returns 400 or 401 invalid_grant,
				// e.g. "Expired refresh token" or a token consumed by a concurrent request).
				// Retry with any other token we know about: the D1-stored rotated token
				// (another isolate may have consumed ours and stored the replacement) and the
				// static secret (the D1 entry may itself be stale/expired).
				if (refreshToken && isInvalidGrant(e)) {
					const candidates = [...new Set(
						[(await getStoredRefreshToken(env)), env.SUMUP_REFRESH_TOKEN].filter(
							(t): t is string => !!t && t !== refreshToken
						)
					)]
					for (const candidate of candidates) {
						try {
							refreshToken = candidate
							json = await requestSumUpToken(env, scopes, refreshToken)
							lastErr = null
							break
						} catch (e2: any) {
							lastErr = e2
							if (!isInvalidGrant(e2)) throw e2
						}
					}
				}
				if (!json) {
					if (lastErr && isInvalidGrant(lastErr)) {
						throw new Error(
							'SumUp refresh token rejected (invalid_grant — expired or already used) for every known token. ' +
							'Re-run scripts/sumup-reauth.mjs and `wrangler secret put SUMUP_REFRESH_TOKEN`, ' +
							'and clear any stale row: wrangler d1 execute dicebastion --remote --command "DELETE FROM worker_secrets WHERE key = \'sumup_refresh_token\'". ' +
							'Original error: ' + lastErr.message
						)
					}
					throw lastErr
				}
			}

			// Persist the rotated refresh token BEFORE the access token is used anywhere.
			if (refreshToken && json.refresh_token && json.refresh_token !== refreshToken) {
				await storeRefreshToken(env, json.refresh_token)
				console.log('[SumUp] rotated refresh token persisted to D1')
			}

			// Log the scopes we got
			const grantType = refreshToken ? 'refresh_token' : 'client_credentials'
			const granted = (json.scope || '').split(/\s+/).filter(Boolean)
			const required = scopes.split(/\s+/).filter(Boolean)

			console.log('✅ SumUp token obtained:', {
				grantType,
				requestedScopes: required,
				grantedScopes: granted,
				hasAllScopes: required.every(s => granted.includes(s))
			})

			// Check for missing scopes
			const missing = required.filter(s => !granted.includes(s))
			if (missing.length > 0) {
				if (refreshToken) {
					// For refresh tokens, just warn - the token has whatever scopes were originally granted
					console.warn('⚠️ Refresh token has different scopes than requested (this is normal):', {
						requested: required,
						granted,
						note: 'Refresh tokens use the scopes from the original authorization'
					})
					// Don't throw error - just log and continue
				} else {
					throw new Error(`SumUp OAuth token missing required scopes: ${missing.join(', ')} (granted: [${granted.join(', ')}])`)
				}
			}

			_sumupTokenCache = {
				token: json.access_token,
				expiresAt: Date.now() + Math.max(60, (json.expires_in || 3600) - 300) * 1000 // refresh 5 min early
			}
			return json
		} finally {
			_sumupTokenInFlight = null
		}
	})()

	return _sumupTokenInFlight
}

/**
 * Get or create SumUp customer
 * Returns null if customer creation fails (e.g., insufficient scopes)
 */
async function getOrCreateSumUpCustomer(env: Bindings, user: { user_id: number; email: string; name?: string }): Promise<string | null> {
	try {
		const { access_token } = await sumupToken(env, 'payments payment_instruments')
		const customerId = `USER-${user.user_id}`

		// Check if customer exists
		const checkRes = await fetch(`https://api.sumup.com/v0.1/customers/${customerId}`, {
			headers: {
				'Authorization': `Bearer ${access_token}`,
				'Content-Type': 'application/json'
			}
		})

		if (checkRes.ok) {
			console.log('Customer already exists:', customerId)
			return customerId
		}

		// Create customer
		const createRes = await fetch('https://api.sumup.com/v0.1/customers', {
			method: 'POST',
			headers: {
				'Authorization': `Bearer ${access_token}`,
				'Content-Type': 'application/json'
			},
			body: JSON.stringify({
				customer_id: customerId,
				personal_details: {
					email: user.email,
					first_name: user.name ? user.name.split(' ')[0] : 'Customer',
					last_name: user.name ? user.name.split(' ').slice(1).join(' ') || 'Member' : 'Member'
				}
			})
		})

		if (!createRes.ok) {
			const txt = await createRes.text()
			console.error('Failed to create SumUp customer:', createRes.status, txt)
			
			// If it's a scope issue, warn but don't fail
			if (createRes.status === 403) {
				console.warn('⚠️ Cannot create SumUp customer due to insufficient OAuth scopes. Card tokenization may still work without customer ID.')
				return null
			}
			
			throw new Error(`Failed to create SumUp customer (${createRes.status}): ${txt}`)
		}

		const customer = await createRes.json() as { customer_id: string }
		console.log('Created SumUp customer:', customerId)
		return customer.customer_id
	} catch (error: any) {
		// If scope error, return null and let checkout proceed without customer
		if (error.message && error.message.includes('missing required scopes')) {
			console.warn('⚠️ Skipping customer creation due to missing OAuth scopes. Proceeding with checkout anyway.')
			return null
		}
		throw error
	}
}

/**
 * Verify SumUp webhook authenticity
 * 
 * Note: SumUp does NOT provide webhook signature verification.
 * Instead, we verify by:
 * 1. Checking the payment exists in SumUp API
 * 2. Verifying checkout_reference matches our order
 * 3. Rate limiting webhook endpoint
 * 
 * This function is kept for compatibility but returns true
 * The actual verification happens when we fetch the payment from SumUp API
 */
function verifySumUpWebhook(payload: any): boolean {
	// SumUp sends only { event_type, id }; checkout_reference is resolved from the API.
	if (!payload || !payload.id) {
		console.warn('Invalid webhook payload: missing required fields')
		return false
	}
	
	// Validation passes - actual payment verification happens via SumUp API
	return true
}

// ==================== PUBLIC API ENDPOINTS ====================

/**
 * Health check
 */
app.get('/health', (c) => {
	return c.json({ status: 'ok', service: 'payments-worker' })
})

/**
 * Public payment-method config for the storefront (proxied by the main worker).
 * GET /internal/payment-config
 *
 * gatewayMerchantId is the SumUp merchant code — Google Pay tokens are minted
 * for this gateway. The SumUp merchant code is not a secret (it is already
 * checked into wrangler.toml and appears in checkout references).
 */
app.get('/internal/payment-config', (c) => {
	const environment = String(c.env.GOOGLE_PAY_ENVIRONMENT || 'TEST').toUpperCase() === 'PRODUCTION'
		? 'PRODUCTION'
		: 'TEST'
	return c.json({
		googlePay: {
			enabled: String(c.env.GOOGLE_PAY_ENABLED || '').toLowerCase() === 'true',
			environment,
			merchantId: c.env.GOOGLE_PAY_MERCHANT_ID || '',
			merchantName: c.env.GOOGLE_PAY_MERCHANT_NAME || 'Dice Bastion',
			gateway: 'sumup',
			gatewayMerchantId: c.env.SUMUP_MERCHANT_CODE
		}
	})
})

// ==================== INTERNAL API ENDPOINTS ====================

/**
 * Create SumUp checkout
 * POST /internal/checkout
 */
app.post('/internal/checkout', async (c) => {
	try {
		const body = await c.req.json<{
			amount: number
			currency: string
			orderRef: string
			description: string
			savePaymentInstrument?: boolean
			customerId?: string
			isFreeTrialSetup?: boolean
			redirectUrl?: string
			webhookUrl?: string
		}>()
		
		const { amount, currency, orderRef, description, savePaymentInstrument, customerId, isFreeTrialSetup, redirectUrl, webhookUrl } = body

		const { access_token } = await sumupToken(c.env, savePaymentInstrument ? 'payments payment_instruments' : 'payments')
		
		const checkoutBody: any = {
			checkout_reference: orderRef,
			merchant_code: c.env.SUMUP_MERCHANT_CODE,
			description
		}

		// Required for 3DS browser redirects — without this, the card widget can navigate
		// away during SCA and the customer lands back on the page with no orderRef context.
		if (redirectUrl) {
			checkoutBody.redirect_url = redirectUrl
		}

		// SumUp POSTs CHECKOUT_STATUS_CHANGED to return_url; without it no webhook is ever sent.
		if (webhookUrl) {
			checkoutBody.return_url = webhookUrl
		}

		// For card tokenization, use SETUP_RECURRING_PAYMENT purpose. The auth hold is
		// instantly reimbursed by SumUp regardless of amount.
		//
		// Auth amount policy: always authorize the FULL plan price for SETUP_RECURRING_PAYMENT
		// (memberships and free trials). SumUp reimburses instantly; the customer is not charged
		// during a free trial. Low-value £1 "verification" auths were introduced 2026-06-05 and
		// caused a spike in issuer declines (no auth_code, no mandate) — reverted 2026-06-08 after
		// production data showed full-price auths succeed where £1 failed (USER-109/171/168).
		if (savePaymentInstrument && customerId) {
			const authAmount = Number(amount) || 1.00
			checkoutBody.amount = authAmount
			checkoutBody.currency = currency
			checkoutBody.purpose = 'SETUP_RECURRING_PAYMENT'
			checkoutBody.customer_id = customerId
			console.log('[Checkout] Creating tokenization checkout (auth + instant reimburse):', JSON.stringify({
				...checkoutBody,
				checkout_reference: orderRef,
				isFreeTrialSetup: !!isFreeTrialSetup,
				authAmount,
				note: 'checkout_reference is our orderRef; SumUp checkout id returned after create'
			}))
		} else {
			// Regular payment (no card saving) — use the provided amount
			checkoutBody.amount = Number(amount)
			checkoutBody.currency = currency
			console.log('[Checkout] Creating regular payment checkout:', JSON.stringify({
				...checkoutBody,
				checkout_reference: orderRef,
				note: 'checkout_reference is our orderRef; SumUp checkout id returned after create'
			}))
		}

		const res = await fetch('https://api.sumup.com/v0.1/checkouts', {
			method: 'POST',
			headers: {
				'Authorization': `Bearer ${access_token}`,
				'Content-Type': 'application/json'
			},
			body: JSON.stringify(checkoutBody)
		})

		if (!res.ok) {
			const txt = await res.text()
			console.error('[Checkout] SumUp error:', txt)
			throw new Error(`Create checkout failed: ${txt}`)
		}

		const json: any = await res.json()
		if (!json || !json.id) {
			throw new Error('missing_checkout_id')
		}

		console.log('[Checkout] SumUp checkout created:', {
			sumup_checkout_id: json.id,
			checkout_reference: orderRef,
			status: json.status,
			purpose: json.purpose || null
		})

		return c.json(json)
	} catch (error: any) {
		console.error('Checkout creation error:', error)
		return c.json({ error: error.message || 'Checkout creation failed' }, 500)
	}
})

/**
 * Get or create SumUp customer
 * POST /internal/customer
 */
app.post('/internal/customer', async (c) => {
	try {
		const body = await c.req.json<{
			user_id: number
			email: string
			name?: string
		}>()

		const customerId = await getOrCreateSumUpCustomer(c.env, body)
		return c.json({ customer_id: customerId })
	} catch (error: any) {
		console.error('Customer creation error:', error)
		return c.json({ error: error.message || 'Customer creation failed' }, 500)
	}
})

/**
 * Fetch payment details
 * GET /internal/payment/:checkoutId
 */
app.get('/internal/payment/:checkoutId', async (c) => {
	try {
		const checkoutId = c.req.param('checkoutId')
		const { access_token } = await sumupToken(c.env, 'payments')

		const res = await fetch(`https://api.sumup.com/v0.1/checkouts/${checkoutId}`, {
			headers: { Authorization: `Bearer ${access_token}` }
		})

		if (!res.ok) {
			const txt = await res.text()
			console.error('[Payment] SumUp API error:', res.status, txt)
			throw new Error(`Failed to fetch payment (${res.status}): ${txt}`)
		}

		const payment: any = await res.json()
		const txs = (payment.transactions || []) as any[]
		const failedTx = txs.filter((t: any) => t?.status === 'FAILED')
		const failedDetails = failedTx.map((t: any) => ({
			id: t.id,
			status: t.status,
			transaction_code: t.transaction_code ?? null,
			result_code: t.result_code ?? t.resultCode ?? null,
			response_code: t.response_code ?? t.responseCode ?? null,
			auth_code: t.auth_code ?? t.authCode ?? null,
			error_code: t.error_code ?? t.errorCode ?? null,
			error_message: t.error_message ?? t.errorMessage ?? null
		}))
		const transactionCodes = txs.map((t: any) => t.transaction_code).filter(Boolean)
		console.log('[Payment] Retrieved checkout:', {
			sumup_checkout_id: checkoutId,
			checkout_reference: payment.checkout_reference || null,
			status: payment.status,
			purpose: payment.purpose || 'none',
			transactionCount: txs.length,
			txStatuses: txs.map((t: any) => t.status),
			transaction_codes: transactionCodes,
			hasInstrument: !!payment.payment_instrument,
			failedTxDetails: failedDetails
		})
		// When a checkout is not cleanly paid, dump the full raw transactions + top-level
		// failure fields. SumUp surfaces decline reasons under varying keys (and sometimes
		// only on the transaction objects), so capture everything to diagnose real-customer
		// failures rather than guessing which field holds the reason.
		const hasSuccess = txs.some((t: any) => t?.status === 'SUCCESSFUL' || t?.status === 'PAID')
		const isPaid = payment.status === 'PAID' || payment.status === 'SUCCESSFUL' || hasSuccess
		if (!isPaid) {
			console.log('[Payment] NON-PAID checkout full detail:', JSON.stringify({
				sumup_checkout_id: checkoutId,
				checkout_reference: payment.checkout_reference || null,
				status: payment.status,
				purpose: payment.purpose || null,
				customer_id: payment.customer_id || null,
				date: payment.date || null,
				valid_until: payment.valid_until || null,
				status_reason: payment.status_reason ?? payment.statusReason ?? null,
				transactions: txs
			}))
		}
		return c.json(payment)
	} catch (error: any) {
		console.error('Fetch payment error:', error)
		return c.json({ error: error.message || 'Failed to fetch payment' }, 500)
	}
})

/**
 * Process a SumUp checkout with a Google Pay PaymentData response.
 * POST /internal/checkout/:checkoutId/google-pay
 *
 * Body: { paymentData, amount, currency }
 * paymentData is the resolved value of PaymentsClient.loadPaymentData() from the
 * browser; SumUp decrypts the gateway token (gateway 'sumup') and charges the
 * checkout. See https://developer.sumup.com/online-payments/apm/google-pay
 *
 * Decline responses mirror /internal/charge (402 + decline_reason) so the main
 * worker can surface the reason to the customer.
 */
app.post('/internal/checkout/:checkoutId/google-pay', async (c) => {
	try {
		const checkoutId = c.req.param('checkoutId')
		const body = await c.req.json<{
			paymentData: any
			amount: number
			currency: string
		}>()

		if (!body.paymentData || typeof body.paymentData !== 'object') {
			return c.json({ error: 'missing_payment_data' }, 400)
		}
		const token = body.paymentData?.paymentMethodData?.tokenizationData?.token
		if (!token || typeof token !== 'string') {
			return c.json({ error: 'missing_payment_token' }, 400)
		}

		const { access_token } = await sumupToken(c.env, 'payments')

		const paymentBody = {
			payment_type: 'google_pay',
			amount: Number(body.amount),
			currency: body.currency,
			google_pay: body.paymentData
		}

		const paymentRes = await fetch(`https://api.sumup.com/v0.1/checkouts/${checkoutId}`, {
			method: 'PUT',
			headers: {
				'Authorization': `Bearer ${access_token}`,
				'Content-Type': 'application/json'
			},
			body: JSON.stringify(paymentBody)
		})

		const respText = await paymentRes.text()
		let payment: any = null
		try { payment = JSON.parse(respText) } catch { /* non-JSON error body */ }

		if (!paymentRes.ok) {
			console.error('[GooglePay] SumUp process error:', paymentRes.status, respText)
			return c.json({
				error: `Google Pay processing failed (${paymentRes.status})`,
				checkout_id: checkoutId,
				detail: payment || respText
			}, 502)
		}

		const txs = ((payment && payment.transactions) || []) as any[]
		console.log('[GooglePay] Processed checkout:', {
			checkoutId,
			status: payment?.status,
			txStatuses: txs.map((t: any) => t?.status)
		})

		if (!isCheckoutPaid(payment)) {
			const failedDetails = txs.filter((t: any) => t?.status === 'FAILED').map((t: any) => ({
				id: t.id,
				status: t.status,
				transaction_code: t.transaction_code ?? null,
				result_code: t.result_code ?? t.resultCode ?? null,
				response_code: t.response_code ?? t.responseCode ?? null,
				auth_code: t.auth_code ?? t.authCode ?? null,
				error_code: t.error_code ?? t.errorCode ?? null,
				error_message: t.error_message ?? t.errorMessage ?? null
			}))
			console.error('[GooglePay] NON-PAID full detail:', JSON.stringify({
				checkoutId,
				status: payment?.status,
				status_reason: payment?.status_reason ?? payment?.statusReason ?? null,
				transactions: txs
			}))
			const declineReason = failedDetails
				.map((d: any) => [d.result_code, d.response_code, d.error_code, d.error_message].filter(Boolean).join(': '))
				.filter(Boolean)
				.join('; ')
			return c.json({
				error: declineReason || 'Payment not successful',
				status: payment?.status || 'UNKNOWN',
				decline_reason: declineReason || null,
				checkout_id: checkoutId,
				transaction_codes: txs.map((t: any) => t.transaction_code).filter(Boolean),
				payment
			}, 402)
		}

		return c.json(payment)
	} catch (error: any) {
		console.error('Google Pay processing error:', error)
		return c.json({ error: error.message || 'Google Pay processing failed' }, 500)
	}
})

/**
 * Fetch the most recent payment/checkout for an order reference.
 * GET /internal/payment-by-reference/:orderRef
 * Used as a fallback when the SumUp checkout id was not stored on our row.
 */
app.get('/internal/payment-by-reference/:orderRef', async (c) => {
	try {
		const orderRef = c.req.param('orderRef')
		const { access_token } = await sumupToken(c.env, 'payments')

		const res = await fetch(
			`https://api.sumup.com/v0.1/checkouts?checkout_reference=${encodeURIComponent(orderRef)}`,
			{ headers: { Authorization: `Bearer ${access_token}` } }
		)

		if (!res.ok) {
			const txt = await res.text()
			console.error('[PaymentByRef] SumUp API error:', res.status, txt)
			throw new Error(`Failed to fetch payment (${res.status}): ${txt}`)
		}

		const checkouts: any = await res.json()
		const list = Array.isArray(checkouts) ? checkouts : []
		if (list.length === 0) {
			return c.json({ error: 'checkout_not_found' }, 404)
		}

		// Prefer a paid checkout if present, otherwise the most recent one.
		const isPaid = (p: any) =>
			p?.status === 'PAID' ||
			p?.status === 'SUCCESSFUL' ||
			(Array.isArray(p?.transactions) &&
				p.transactions.some((t: any) => t?.status === 'SUCCESSFUL' || t?.status === 'PAID'))
		const payment = list.find(isPaid) || list[list.length - 1]

		console.log('[PaymentByRef] Resolved checkout:', {
			checkout_reference: orderRef,
			sumup_checkout_id: payment?.id || null,
			status: payment?.status,
			matches: list.length
		})

		return c.json(payment)
	} catch (error: any) {
		console.error('Fetch payment by reference error:', error)
		return c.json({ error: error.message || 'Failed to fetch payment' }, 500)
	}
})

/**
 * Diagnostic: fetch full merchant transaction detail by transaction code or internal id.
 * The merchant transactions API surfaces decline/status fields that the checkout object omits.
 * GET /internal/transaction?code=TAAA3KBFXZG  (or ?id=<internal_id>)
 */
app.get('/internal/transaction', async (c) => {
	try {
		const code = c.req.query('code')
		const internalId = c.req.query('id')
		if (!code && !internalId) {
			return c.json({ error: 'missing code or id query param' }, 400)
		}
		const { access_token } = await sumupToken(c.env, 'transactions.history payments')

		const qs = code
			? `transaction_code=${encodeURIComponent(code)}`
			: `id=${encodeURIComponent(internalId as string)}`
		const res = await fetch(`https://api.sumup.com/v0.1/me/transactions?${qs}`, {
			headers: { Authorization: `Bearer ${access_token}` }
		})

		const txt = await res.text()
		if (!res.ok) {
			console.error('[Transaction] SumUp API error:', res.status, txt)
			return c.json({ error: `sumup_${res.status}`, detail: txt }, 502)
		}

		let data: any
		try { data = JSON.parse(txt) } catch { data = txt }
		console.log('[Transaction] Detail:', JSON.stringify(data))
		return c.json(data)
	} catch (error: any) {
		console.error('Transaction detail error:', error)
		return c.json({ error: error.message || 'Failed to fetch transaction' }, 500)
	}
})

/**
 * Save payment instrument (card tokenization)
 * POST /internal/payment-instrument
 */
app.post('/internal/payment-instrument', async (c) => {
	try {
		const body = await c.req.json<{
			userId: number
			checkoutId: string
		}>()

		const { userId, checkoutId } = body
		const { access_token } = await sumupToken(c.env, 'payments payment_instruments')

		// Get the checkout details
		const checkoutRes = await fetch(`https://api.sumup.com/v0.1/checkouts/${checkoutId}`, {
			headers: { Authorization: `Bearer ${access_token}` }
		})

		if (!checkoutRes.ok) {
			console.error('Failed to fetch checkout:', checkoutRes.status, await checkoutRes.text())
			return c.json({ error: 'Failed to fetch checkout' }, 500)		}

		const checkout: any = await checkoutRes.json()
		console.log('Checkout response for tokenization:', JSON.stringify(checkout))

		// With purpose=SETUP_RECURRING_PAYMENT, the payment_instrument should be in the response
		if (!checkout.payment_instrument) {
			console.warn('No payment_instrument found in checkout response')
			return c.json({ error: 'No payment instrument found' }, 400)
		}

		const instrument = checkout.payment_instrument
		const instrumentId = instrument.token || instrument.id

		if (!instrumentId) {
			console.error('Payment instrument missing token/id')
			return c.json({ error: 'Payment instrument missing token/id' }, 400)
		}

		// Fetch card details from Payment Instruments API
		let cardType: string | null = null
		let last4: string | null = null
		try {
			const customerId = `USER-${userId}`
			const instrumentsRes = await fetch(`https://api.sumup.com/v0.1/customers/${customerId}/payment-instruments`, {
				headers: { Authorization: `Bearer ${access_token}` }
			})
			
			if (instrumentsRes.ok) {
				const instrumentsData: any = await instrumentsRes.json()
				const savedInstrument = instrumentsData.find((i: any) => i.token === instrumentId)

				if (savedInstrument && savedInstrument.card) {
					cardType = savedInstrument.card.type || null
					last4 = savedInstrument.card.last_4_digits || null
					console.log('Found card details:', { cardType, last4 })
				}
			}
		} catch (e: any) {
			console.warn('Error fetching payment instruments:', e.message)
		}

		// Save to database
		const now = new Date().toISOString()

		// Deactivate old instruments
		await c.env.DB.prepare('UPDATE payment_instruments SET is_active = 0 WHERE user_id = ?')
			.bind(userId).run()

		// Save new instrument
		await c.env.DB.prepare(`
			INSERT INTO payment_instruments (user_id, instrument_id, card_type, last_4, created_at, updated_at, is_active)
			VALUES (?, ?, ?, ?, ?, ?, 1)
			ON CONFLICT(user_id, instrument_id) DO UPDATE SET 
				card_type = COALESCE(?, card_type),
				last_4 = COALESCE(?, last_4),
				is_active = 1, 
				updated_at = ?
		`).bind(userId, instrumentId, cardType, last4, now, now, cardType, last4, now).run()

		console.log('Successfully saved payment instrument:', instrumentId)
		return c.json({
			success: true,
			instrument_id: instrumentId,
			card_type: cardType,
			last_4: last4
		})
	} catch (error: any) {
		console.error('Save payment instrument error:', error)
		return c.json({ error: error.message || 'Failed to save payment instrument' }, 500)
	}
})

/**
 * Check if a SumUp checkout response represents a successful payment.
 */
function isCheckoutPaid(payment: any): boolean {
	if (!payment) return false
	if (payment.status === 'PAID' || payment.status === 'SUCCESSFUL') return true
	if (payment.transactions && Array.isArray(payment.transactions)) {
		return payment.transactions.some(
			(t: any) => t.status === 'SUCCESSFUL' || t.status === 'PAID'
		)
	}
	return false
}

/**
 * Charge a saved payment instrument
 * POST /internal/charge
 */
app.post('/internal/charge', async (c) => {
	try {
		const body = await c.req.json<{
			userId: number
			instrumentId: string
			amount: number
			currency: string
			orderRef: string
			description: string
		}>()

		const { userId, instrumentId, amount, currency, orderRef, description } = body
		const { access_token } = await sumupToken(c.env, 'payments payment_instruments')

		// Verify customer exists
		const customerId = `USER-${userId}`
		const customerCheckRes = await fetch(`https://api.sumup.com/v0.1/customers/${customerId}`, {
			headers: {
				'Authorization': `Bearer ${access_token}`,
				'Content-Type': 'application/json'
			}
		})

		if (!customerCheckRes.ok) {
			console.log(`Customer ${customerId} not found, attempting to create...`)

			// Get user details
			const user = await c.env.DB.prepare('SELECT email, name FROM users WHERE user_id = ?')
				.bind(userId).first()

			if (!user) {
				throw new Error(`User ${userId} not found in database`)
			}

			// Create customer
			await getOrCreateSumUpCustomer(c.env, { user_id: userId, email: user.email as string, name: user.name as string })
		}

		// Create checkout
		const checkoutBody = {
			amount: Number(amount),
			currency,
			checkout_reference: orderRef,
			merchant_code: c.env.SUMUP_MERCHANT_CODE,
			description
		}

		const checkoutRes = await fetch('https://api.sumup.com/v0.1/checkouts', {
			method: 'POST',
			headers: {
				'Authorization': `Bearer ${access_token}`,
				'Content-Type': 'application/json'
			},
			body: JSON.stringify(checkoutBody)
		})

		if (!checkoutRes.ok) {
			const txt = await checkoutRes.text()
			throw new Error(`Checkout creation failed: ${txt}`)		}

		const checkout: any = await checkoutRes.json()
		console.log('Created checkout for recurring charge:', checkout.id)

		// Process payment with saved token
		const paymentBody = {
			payment_type: 'card',
			token: instrumentId,
			customer_id: customerId
		}

		const paymentRes = await fetch(`https://api.sumup.com/v0.1/checkouts/${checkout.id}`, {
			method: 'PUT',
			headers: {
				'Authorization': `Bearer ${access_token}`,
				'Content-Type': 'application/json'
			},
			body: JSON.stringify(paymentBody)
		})

		if (!paymentRes.ok) {
			const txt = await paymentRes.text()
			throw new Error(`Payment processing failed: ${txt}`)		}

		const payment: any = await paymentRes.json()
		console.log('Processed recurring payment:', payment.id, payment.status, {
			txStatuses: payment.transactions?.map((t: any) => t.status) || []
		})

		if (!isCheckoutPaid(payment)) {
			const txs = (payment.transactions || []) as any[]
			const failedTx = txs.filter((t: any) => t?.status === 'FAILED')
			const failedDetails = failedTx.map((t: any) => ({
				id: t.id,
				status: t.status,
				transaction_code: t.transaction_code ?? null,
				result_code: t.result_code ?? t.resultCode ?? null,
				response_code: t.response_code ?? t.responseCode ?? null,
				auth_code: t.auth_code ?? t.authCode ?? null,
				error_code: t.error_code ?? t.errorCode ?? null,
				error_message: t.error_message ?? t.errorMessage ?? null
			}))
			console.error('Recurring charge not paid:', {
				checkoutId: checkout.id,
				orderRef,
				status: payment.status,
				txStatuses: txs.map((t: any) => t.status),
				failedTxDetails: failedDetails
			})
			// Dump full raw detail so decline reasons are captured in worker logs.
			console.error('[Charge] NON-PAID full detail:', JSON.stringify({
				checkoutId: checkout.id,
				orderRef,
				status: payment.status,
				status_reason: payment.status_reason ?? payment.statusReason ?? null,
				transactions: txs
			}))
			// Build a descriptive error message from the decline details.
			const declineReason = failedDetails
				.map((d: any) => [d.result_code, d.response_code, d.error_code, d.error_message].filter(Boolean).join(': '))
				.filter(Boolean)
				.join('; ')
			return c.json({
				error: declineReason || 'Payment not successful',
				status: payment.status || 'UNKNOWN',
				decline_reason: declineReason || null,
				checkout_id: checkout.id,
				transaction_codes: txs.map((t: any) => t.transaction_code).filter(Boolean),
				payment
			}, 402)
		}

		return c.json(payment)
	} catch (error: any) {
		console.error('Charge payment instrument error:', error)
		return c.json({ error: error.message || 'Payment charge failed' }, 500)
	}
})

/**
 * List merchant payouts (includes fee per payout record).
 * GET /internal/payouts?start_date=YYYY-MM-DD&end_date=YYYY-MM-DD
 *
 * SumUp: GET /v1.0/merchants/{merchant_code}/payouts
 * Scopes: user.profile | user.profile_readonly | payouts.read
 */
app.get('/internal/payouts', async (c) => {
	try {
		const startDate = c.req.query('start_date')
		const endDate = c.req.query('end_date')
		if (!startDate || !endDate) {
			return c.json({ error: 'missing start_date or end_date (YYYY-MM-DD)' }, 400)
		}
		if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
			return c.json({ error: 'invalid_date_format' }, 400)
		}
		if (startDate > endDate) {
			return c.json({ error: 'start_after_end' }, 400)
		}

		const { access_token } = await sumupToken(c.env, 'user.profile_readonly payments')
		const merchantCode = c.env.SUMUP_MERCHANT_CODE
		const qs = new URLSearchParams({
			start_date: startDate,
			end_date: endDate,
			format: 'json',
			order: 'asc',
			limit: '9999'
		})
		const res = await fetch(
			`https://api.sumup.com/v1.0/merchants/${encodeURIComponent(merchantCode)}/payouts?${qs}`,
			{ headers: { Authorization: `Bearer ${access_token}` } }
		)
		const txt = await res.text()
		if (!res.ok) {
			console.error('[Payouts] SumUp API error:', res.status, txt)
			return c.json({ error: `sumup_${res.status}`, detail: txt }, 502)
		}

		let data: any
		try {
			data = JSON.parse(txt)
		} catch {
			return c.json({ error: 'invalid_sumup_json', detail: txt }, 502)
		}

		const payouts = Array.isArray(data) ? data : (Array.isArray(data?.items) ? data.items : [])
		return c.json({ payouts, start_date: startDate, end_date: endDate })
	} catch (error: any) {
		console.error('Payouts list error:', error)
		return c.json({ error: error.message || 'Failed to fetch payouts' }, 500)
	}
})

/**
 * Verify webhook payload
 * POST /internal/verify-webhook
 * 
 * Note: SumUp doesn't provide signature verification
 * We validate the payload structure and verify payment via API
 */
app.post('/internal/verify-webhook', async (c) => {
	try {
		const payload = await c.req.json()

		const isValid = verifySumUpWebhook(payload)
		return c.json({ valid: isValid })
	} catch (error: any) {
		console.error('Webhook verification error:', error)
		return c.json({ error: error.message || 'Webhook verification failed' }, 500)
	}
})

export default app
