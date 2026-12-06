import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

/**
 * Regression tests for SumUp refresh-token rotation.
 *
 * SumUp invalidates the presented refresh token on every grant_type=refresh_token
 * exchange and returns a new one. sumupToken() must persist the replacement to D1
 * (worker_secrets) before using the access token, and must prefer the stored token
 * over the static SUMUP_REFRESH_TOKEN secret on later calls.
 */

function makeFakeDb() {
	const store = new Map<string, string>()
	const db = {
		store,
		prepare(sql: string) {
			return {
				// CREATE TABLE IF NOT EXISTS ... .run() (no bind)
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
	return db
}

function makeEnv(db: ReturnType<typeof makeFakeDb>, refreshSecret = 'R1') {
	return {
		DB: db as any,
		SUMUP_CLIENT_ID: 'cid',
		SUMUP_CLIENT_SECRET: 'secret',
		SUMUP_MERCHANT_CODE: 'M',
		SUMUP_WEBHOOK_SECRET: 'wh',
		SUMUP_REFRESH_TOKEN: refreshSecret,
		INTERNAL_SECRET: 'internal',
	} as any
}

type FetchCall = { url: string; refreshToken: string | null; grantType: string | null }

/** Install a fetch mock; handler receives the parsed call and returns [status, body]. */
function mockSumUpTokenEndpoint(handler: (call: FetchCall, callIndex: number) => [number, any]) {
	const calls: FetchCall[] = []
	const mock = vi.fn(async (url: any, init: any) => {
		const params = new URLSearchParams(String(init?.body || ''))
		const call: FetchCall = {
			url: String(url),
			refreshToken: params.get('refresh_token'),
			grantType: params.get('grant_type'),
		}
		calls.push(call)
		const [status, body] = handler(call, calls.length - 1)
		return new Response(JSON.stringify(body), { status })
	})
	vi.stubGlobal('fetch', mock)
	return { calls, mock }
}

async function importFresh() {
	vi.resetModules()
	const mod = await import('../src/index')
	return mod
}

beforeEach(() => {
	vi.unstubAllGlobals()
})

afterEach(() => {
	vi.unstubAllGlobals()
})

describe('sumupToken refresh-token rotation', () => {
	it('uses the secret on first exchange, then persists and uses the rotated token', async () => {
		const db = makeFakeDb()
		const env = makeEnv(db)
		const { calls } = mockSumUpTokenEndpoint((call, i) => {
			if (i === 0) return [200, { access_token: 'A1', token_type: 'Bearer', expires_in: 3600, scope: 'payments payment_instruments', refresh_token: 'R2' }]
			return [200, { access_token: 'A2', token_type: 'Bearer', expires_in: 3600, scope: 'payments payment_instruments', refresh_token: 'R3' }]
		})

		// First module instance: bootstrap from the static secret
		let mod = await importFresh()
		const t1 = await mod.sumupToken(env, 'payments')
		expect(t1.access_token).toBe('A1')
		expect(calls[0].grantType).toBe('refresh_token')
		expect(calls[0].refreshToken).toBe('R1')
		expect(db.store.get('sumup_refresh_token')).toBe('R2')

		// Access token is cached: no new exchange within the same isolate
		await mod.sumupToken(env, 'payments')
		expect(calls.length).toBe(1)

		// Fresh isolate (module reload = empty in-memory cache): must use the ROTATED
		// token from D1, not the stale static secret
		mod = await importFresh()
		const t2 = await mod.sumupToken(env, 'payments')
		expect(t2.access_token).toBe('A2')
		expect(calls.length).toBe(2)
		expect(calls[1].refreshToken).toBe('R2')
		expect(db.store.get('sumup_refresh_token')).toBe('R3')
	})

	it('retries once with the D1-stored token when a concurrent request consumed ours (invalid_grant)', async () => {
		const db = makeFakeDb()
		const env = makeEnv(db)
		const { calls } = mockSumUpTokenEndpoint((call, i) => {
			if (i === 0) {
				// Simulate another isolate rotating the token between our read and our exchange
				db.store.set('sumup_refresh_token', 'R-rotated')
				return [400, { error: 'invalid_grant', error_description: 'Invalid refresh token' }]
			}
			return [200, { access_token: 'A-ok', token_type: 'Bearer', expires_in: 3600, scope: 'payments', refresh_token: 'R-next' }]
		})

		const mod = await importFresh()
		const t = await mod.sumupToken(env, 'payments')
		expect(t.access_token).toBe('A-ok')
		expect(calls.length).toBe(2)
		expect(calls[0].refreshToken).toBe('R1') // stale secret first
		expect(calls[1].refreshToken).toBe('R-rotated') // then the stored rotated token
		expect(db.store.get('sumup_refresh_token')).toBe('R-next')
	})

	it('falls back to the static secret on 401 "Expired refresh token" when the D1-stored token is stale', async () => {
		const db = makeFakeDb()
		db.store.set('sumup_refresh_token', 'R-stale-d1') // stale entry takes precedence initially
		const env = makeEnv(db, 'R-fresh-secret')
		const { calls } = mockSumUpTokenEndpoint((call, i) => {
			if (i === 0) return [401, { error: 'invalid_grant', error_description: 'Expired refresh token.' }]
			return [200, { access_token: 'A-ok', token_type: 'Bearer', expires_in: 3600, scope: 'payments', refresh_token: 'R-next' }]
		})

		const mod = await importFresh()
		const t = await mod.sumupToken(env, 'payments')
		expect(t.access_token).toBe('A-ok')
		expect(calls[0].refreshToken).toBe('R-stale-d1') // D1 entry tried first
		expect(calls[1].refreshToken).toBe('R-fresh-secret') // then the secret
		expect(db.store.get('sumup_refresh_token')).toBe('R-next')
	})

	it('throws a clear re-auth error when the refresh token is rejected and nothing is stored', async () => {
		const db = makeFakeDb()
		const env = makeEnv(db)
		mockSumUpTokenEndpoint(() => [400, { error: 'invalid_grant' }])

		const mod = await importFresh()
		await expect(mod.sumupToken(env, 'payments')).rejects.toThrow(/invalid_grant.*sumup-reauth/s)
	})

	it('falls back to client_credentials when no refresh token is configured anywhere', async () => {
		const db = makeFakeDb()
		const env = makeEnv(db, '') // no secret
		const { calls } = mockSumUpTokenEndpoint(() => [200, { access_token: 'CC1', token_type: 'Bearer', expires_in: 3600, scope: 'payments' }])

		const mod = await importFresh()
		const t = await mod.sumupToken(env, 'payments')
		expect(t.access_token).toBe('CC1')
		expect(calls[0].grantType).toBe('client_credentials')
		expect(calls[0].refreshToken).toBeNull()
	})
})
