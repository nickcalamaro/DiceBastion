import { expect, test, describe, beforeAll } from 'vitest'
import { env, SELF } from 'cloudflare:test'

const SESSION_TOKEN = 'test-admin-session-token'

async function setupTestDatabase() {
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS users (
      user_id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      name TEXT,
      is_admin INTEGER DEFAULT 0,
      is_active INTEGER DEFAULT 1
    )
  `).run()
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS user_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      session_token TEXT UNIQUE NOT NULL,
      expires_at TEXT NOT NULL
    )
  `).run()
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_number TEXT,
      email TEXT,
      name TEXT,
      status TEXT,
      subtotal INTEGER,
      tax INTEGER,
      shipping INTEGER,
      total INTEGER,
      currency TEXT DEFAULT 'GBP',
      payment_status TEXT,
      payment_method TEXT,
      sale_channel TEXT,
      delivery_status TEXT DEFAULT 'undelivered',
      pay_later INTEGER DEFAULT 0,
      delivered_at TEXT,
      created_at TEXT,
      updated_at TEXT,
      completed_at TEXT
    )
  `).run()

  await env.DB.prepare(
    "INSERT OR IGNORE INTO users (user_id, email, name, is_admin, is_active) VALUES (1, 'admin@test.local', 'Admin', 1, 1)"
  ).run()
  await env.DB.prepare(
    "INSERT OR IGNORE INTO user_sessions (user_id, session_token, expires_at) VALUES (1, ?, '2999-01-01T00:00:00.000Z')"
  ).bind(SESSION_TOKEN).run()
}

async function insertOrder(overrides = {}) {
  const order = {
    order_number: 'ORD-TEST',
    email: 'customer@test.local',
    name: 'Test Customer',
    status: 'completed',
    subtotal: 1000,
    tax: 0,
    shipping: 0,
    total: 1000,
    currency: 'GBP',
    payment_status: 'PAID',
    payment_method: 'sumup',
    sale_channel: 'online',
    delivery_status: 'undelivered',
    pay_later: 0,
    created_at: '2026-11-30T10:00:00.000Z',
    updated_at: '2026-11-30T10:00:00.000Z',
    completed_at: '2026-11-30T10:00:00.000Z',
    ...overrides
  }
  const keys = Object.keys(order)
  const result = await env.DB.prepare(
    `INSERT INTO orders (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`
  ).bind(...keys.map(k => order[k])).run()
  return result.meta.last_row_id
}

async function postDeliveryStatus(id, body) {
  const request = new Request(`https://test/admin/orders/${id}/delivery-status`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Session-Token': SESSION_TOKEN
    },
    body: JSON.stringify(body)
  })
  return SELF.fetch(request)
}

async function getOrder(id) {
  return env.DB.prepare('SELECT delivery_status, delivered_at, payment_method, pay_later FROM orders WHERE id = ?').bind(id).first()
}

beforeAll(async () => {
  await setupTestDatabase()
})

describe('POST /admin/orders/:id/delivery-status with pay later orders', () => {
  test('rejects marking a pay later order delivered without a payment method', async () => {
    const id = await insertOrder({ pay_later: 1, payment_method: 'pay_later', sale_channel: 'pos', name: 'Ada Lovelace', email: 'ada@test.local' })
    const response = await postDeliveryStatus(id, { delivery_status: 'delivered' })
    expect(response.status).toBe(400)
    const data = await response.json()
    expect(data.error).toBe('payment_method_required')
    const order = await getOrder(id)
    expect(order.delivery_status).toBe('undelivered')
    expect(order.delivered_at).toBeNull()
  })

  test('rejects pay_later itself as the delivery payment method', async () => {
    const id = await insertOrder({ pay_later: 1, payment_method: 'pay_later', sale_channel: 'pos', name: 'Ada Lovelace', email: 'ada@test.local' })
    const response = await postDeliveryStatus(id, { delivery_status: 'delivered', payment_method: 'pay_later' })
    expect(response.status).toBe(400)
    const data = await response.json()
    expect(data.error).toBe('invalid_payment_method')
    const order = await getOrder(id)
    expect(order.delivery_status).toBe('undelivered')
  })

  test('marks a pay later order delivered with a payment method and records it', async () => {
    const id = await insertOrder({ pay_later: 1, payment_method: 'pay_later', sale_channel: 'pos', name: 'Ada Lovelace', email: 'ada@test.local' })
    const response = await postDeliveryStatus(id, { delivery_status: 'delivered', payment_method: 'cash' })
    expect(response.status).toBe(200)
    const data = await response.json()
    expect(data.success).toBe(true)
    expect(data.order.delivery_status).toBe('delivered')
    expect(data.order.payment_method).toBe('cash')
    const order = await getOrder(id)
    expect(order.delivery_status).toBe('delivered')
    expect(order.delivered_at).toBeTruthy()
    expect(order.payment_method).toBe('cash')
    expect(Number(order.pay_later)).toBe(1)
  })

  test('accepts bank transfer, sumup and store credit as delivery payment methods', async () => {
    for (const method of ['bank_transfer', 'sumup', 'store_credit']) {
      const id = await insertOrder({ pay_later: 1, payment_method: 'pay_later', sale_channel: 'pos', name: 'Grace Hopper', email: 'grace@test.local' })
      const response = await postDeliveryStatus(id, { delivery_status: 'delivered', payment_method: method })
      expect(response.status).toBe(200)
      const order = await getOrder(id)
      expect(order.delivery_status).toBe('delivered')
      expect(order.payment_method).toBe(method)
    }
  })

  test('does not require a payment method for a non pay later order', async () => {
    const id = await insertOrder({ pay_later: 0, payment_method: 'sumup' })
    const response = await postDeliveryStatus(id, { delivery_status: 'delivered' })
    expect(response.status).toBe(200)
    const order = await getOrder(id)
    expect(order.delivery_status).toBe('delivered')
    expect(order.payment_method).toBe('sumup')
  })

  test('does not require a payment method when marking a pay later order undelivered', async () => {
    const id = await insertOrder({ pay_later: 1, delivery_status: 'delivered', delivered_at: '2026-11-30T12:00:00.000Z' })
    const response = await postDeliveryStatus(id, { delivery_status: 'undelivered' })
    expect(response.status).toBe(200)
    const order = await getOrder(id)
    expect(order.delivery_status).toBe('undelivered')
    expect(order.delivered_at).toBeNull()
  })

  test('rejects unauthenticated requests', async () => {
    const id = await insertOrder({ pay_later: 1 })
    const request = new Request(`https://test/admin/orders/${id}/delivery-status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ delivery_status: 'delivered', payment_method: 'cash' })
    })
    const response = await SELF.fetch(request)
    expect(response.status).toBe(401)
  })
})
