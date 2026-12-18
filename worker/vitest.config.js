import { defineWorkersConfig } from '@cloudflare/vitest-pool-workers/config'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

export default defineWorkersConfig({
  test: {
    poolOptions: {
      workers: {
        wrangler: { configPath: path.resolve(__dirname, '../wrangler.toml') },
        miniflare: {
          // Enable in-memory D1 database for testing
          d1Databases: ['DB'],
          // Test-only bindings for admin API auth
          bindings: {
            ADMIN_KEY: 'test-admin-key'
          },
          // Mock the PAYMENTS service binding for tests
          serviceBindings: {
            PAYMENTS: async (request) => {
              // Simple mock payment service that returns success for tests
              const url = new URL(request.url)
              const path = url.pathname
              
              // Mock responses for common payment endpoints
              if (path.includes('/checkout')) {
                return new Response(JSON.stringify({
                  id: 'test-checkout-id',
                  checkoutId: 'test-checkout-id',
                  orderRef: 'test-order-ref'
                }), {
                  headers: { 'Content-Type': 'application/json' }
                })
              }

              if (path.includes('/internal/charge')) {
                let orderRef = 'test'
                try {
                  const body = await request.clone().json()
                  orderRef = body.orderRef || 'test'
                } catch { /* keep default */ }
                return new Response(JSON.stringify({
                  id: `pay-${orderRef}`,
                  status: 'PAID'
                }), {
                  headers: { 'Content-Type': 'application/json' }
                })
              }

              // Payment status lookup used by fetchPayment() in confirm flows
              if (path.includes('/internal/payment/')) {
                const checkoutId = path.split('/').pop()
                return new Response(JSON.stringify({
                  id: `pay-fetch-${checkoutId}`,
                  status: 'PAID',
                  amount: 10,
                  currency: 'GBP',
                  transactions: [{ status: 'PAID' }]
                }), {
                  headers: { 'Content-Type': 'application/json' }
                })
              }

              // Card tokenization lookup used by savePaymentInstrument()
              if (path.includes('/internal/payment-instrument')) {
                return new Response(JSON.stringify({
                  instrument_id: 'test-instrument-id'
                }), {
                  headers: { 'Content-Type': 'application/json' }
                })
              }

              return new Response(JSON.stringify({ ok: true }), {
                headers: { 'Content-Type': 'application/json' }
              })
            }
          }
        },
      },
    },
  },
})
