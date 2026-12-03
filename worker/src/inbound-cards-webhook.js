/**
 * Smart mailbox webhook ingress (MailerSend Inbound Routes).
 *
 * MailerSend receives mail for the secret address on the inbound subdomain
 * (in.dicebastion.com, MX inbound.mailersend.net) and POSTs the parsed message
 * to POST /api/inbound/cards/:secret. The :secret path segment is
 * CARDS_INBOUND_WEBHOOK_SECRET — the bearer capability, same idea as the email
 * recipient address. CARDS_INBOUND_ALLOWED_SENDERS optionally restricts senders.
 *
 * Accepts the MailerSend "inbound.message" payload: data.attachments[]
 * (base64 content) and/or data.raw (raw MIME, parsed with postal-mime), plus a
 * plain-text body that itself is a CSV.
 */

import PostalMime from 'postal-mime'
import { importCsvParts } from './card-listings.js'
import { base64ToBytes, csvPartsFromAttachments, extractCsvParts, looksLikeCsv, notifyImportResult, senderAllowed } from './inbound-cards-email.js'

function secretMatches(provided, expected) {
  const a = String(provided || '')
  const b = String(expected || '')
  if (!b || a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

/** HMAC-SHA256 hex of `text` keyed by `secret` (MailerSend "Signature" header scheme). */
async function hmacSha256Hex(secret, text) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text))
  return Array.from(new Uint8Array(sig), b => b.toString(16).padStart(2, '0')).join('')
}

// Per developers.mailersend.com/api/v1/email/inbound, the save-time test ping is
// signed with this fixed test secret instead of the route's forward secret.
const MAILERSEND_TEST_SIGNING_SECRET = 'test_Am3L1GuOIc4blLUuHqAPxxwkZaJyEk8G'

async function signatureOk(rawBody, signature, forwardSecret, isTestPing) {
  if (!signature) return false
  if (secretMatches(await hmacSha256Hex(forwardSecret, rawBody), signature)) return true
  if (isTestPing) return secretMatches(await hmacSha256Hex(MAILERSEND_TEST_SIGNING_SECRET, rawBody), signature)
  return false
}

function decodeBase64ToText(value) {
  const s = String(value || '').replace(/\s+/g, '')
  // Tolerate payloads that already carry plain text rather than base64
  if (!/^[A-Za-z0-9+/=]+$/.test(s) || s.length % 4 !== 0) return String(value || '')
  try {
    const bin = atob(s)
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    return new TextDecoder().decode(bytes)
  } catch (_) {
    return String(value || '')
  }
}

function firstEmail(value) {
  if (!value) return ''
  if (typeof value === 'string') return value
  if (value.email) return String(value.email)
  if (Array.isArray(value.data) && value.data[0]?.email) return String(value.data[0].email)
  if (Array.isArray(value) && value[0]?.email) return String(value[0].email)
  return ''
}

function bytesToBase64(bytes) {
  let bin = ''
  const CHUNK = 0x8000
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK))
  }
  return btoa(bin)
}

/** Convert a multipart/form-data inbound POST (Mailgun route / SendGrid
 *  Inbound Parse style) into the same shape partsFromPayload expects:
 *  file fields -> attachments (base64 content), raw/body-mime -> data.raw. */
async function multipartToPayload(fd) {
  const get = k => {
    const v = fd.get(k)
    return typeof v === 'string' ? v : ''
  }
  const attachments = []
  for (const [key, val] of fd.entries()) {
    if (val && typeof val === 'object' && typeof val.arrayBuffer === 'function') {
      const bytes = new Uint8Array(await val.arrayBuffer())
      attachments.push({
        name: val.name || key,
        type: val.type || 'application/octet-stream',
        content: bytesToBase64(bytes)
      })
    }
  }
  const raw = get('raw') || get('body-mime') || get('message')
  const fromRaw = get('from') || get('sender')
  const fromEmail = (fromRaw.match(/[\w.+-]+@[\w.-]+/) || [fromRaw])[0]
  const toRaw = get('recipient') || get('to')
  const toEmail = (toRaw.match(/[\w.+-]+@[\w.-]+/) || [toRaw])[0]
  return {
    type: 'inbound.message',
    data: {
      object: 'message',
      from: { email: fromEmail },
      sender: { email: fromEmail },
      recipients: { to: { data: [{ email: toEmail }] } },
      rcptTo: [{ email: toEmail }],
      subject: get('subject'),
      text: get('stripped-text') || get('text') || get('body-plain'),
      raw: raw || undefined,
      attachments
    }
  }
}

async function partsFromPayload(data) {
  const attachments = data.attachments || (data.email && data.email.attachments) || []
  // Accept .csv names, csv MIME types, zips containing a CSV, and any attachment
  // whose content sniffs as a ManaBox CSV — clients label .csv variously
  // (text/comma-separated-values, application/octet-stream, text/plain).
  const parts = await csvPartsFromAttachments(attachments, {
    decodeText: decodeBase64ToText,
    decodeBytes: base64ToBytes
  })
  if (!parts.length && data.raw) {
    try {
      const parsed = await new PostalMime().parse(String(data.raw))
      parts.push(...await extractCsvParts(parsed))
    } catch (e) {
      console.error('[inbound-cards-webhook] raw MIME parse failed:', e)
    }
  }
  if (!parts.length && data.text && looksLikeCsv(String(data.text))) {
    parts.push({ filename: 'message-body.csv', text: String(data.text) })
  }
  return parts
}

export function registerInboundCardsWebhook(app) {
  app.post('/inbound/cards/:secret', async (c) => {
    const expected = String(c.env.CARDS_INBOUND_WEBHOOK_SECRET || '')
    if (!expected || !secretMatches(c.req.param('secret'), expected)) {
      return c.json({ error: 'unauthorized' }, 401)
    }

    // Two ingress shapes are accepted at this URL:
    // 1. MailerSend inbound routes: JSON body + "Signature" HMAC header.
    // 2. Raw-MIME inbound providers that POST multipart/form-data (Mailgun
    //    routes, SendGrid Inbound Parse): file parts become attachments, the
    //    "raw"/"body-mime" field becomes data.raw. These providers cannot
    //    HMAC-sign the way MailerSend does, so for them the unguessable URL
    //    secret + sender whitelist are the gate (a provider signing key can
    //    be layered on later if needed).
    const contentType = c.req.header('Content-Type') || ''
    let body
    if (contentType.includes('multipart/form-data')) {
      let fd
      try {
        fd = await c.req.formData()
      } catch (_) {
        return c.json({ error: 'bad_multipart' }, 400)
      }
      // Mailgun signs its webhooks: signature = HMAC-SHA256(signing_key, timestamp + token).
      // If a signing key is configured and the fields are present, require a valid one.
      const mgKey = String(c.env.MAILGUN_WEBHOOK_SIGNING_KEY || '')
      const ts = fd.get('timestamp')
      const token = fd.get('token')
      const sig = fd.get('signature')
      if (mgKey && ts && token && sig) {
        const expected = await hmacSha256Hex(mgKey, `${ts}${token}`)
        if (!secretMatches(expected, String(sig))) return c.json({ error: 'bad_signature' }, 401)
      }
      body = await multipartToPayload(fd)
      if (!body) return c.json({ error: 'bad_multipart' }, 400)
    } else {
      const rawBody = await c.req.text()
      try {
        body = JSON.parse(rawBody)
      } catch (_) {
        return c.json({ error: 'bad_json' }, 400)
      }
      if (!body || typeof body !== 'object') return c.json({ error: 'bad_json' }, 400)

      // If the route's forward signing secret is configured, require a valid
      // MailerSend "Signature" header (HMAC-SHA256 hex over the raw body).
      const forwardSecret = String(c.env.CARDS_INBOUND_FORWARD_SECRET || '')
      if (forwardSecret) {
        const isTestPing = body.type === 'webhook.test'
        const ok = await signatureOk(rawBody, c.req.header('Signature') || '', forwardSecret, isTestPing)
        if (!ok) return c.json({ error: 'bad_signature' }, 401)
      }
    }

    // MailerSend validates the webhook URL with a test ping before saving the
    // route; it must return 2xx (see developers.mailersend.com/api/v1/email/inbound)
    if (body.type === 'webhook.test') return c.json({ ok: true })

    const data = body.data && typeof body.data === 'object' ? body.data : body
    const from = String(firstEmail(data.from) || firstEmail(data.sender) || '').trim().toLowerCase()
    const to = String(firstEmail(data.recipients?.to) || (data.rcptTo?.[0]?.email || '') || '').trim().toLowerCase()
    const subject = String(data.subject || '')

    if (!(await senderAllowed(c.env, from))) {
      return c.json({ error: 'sender_not_allowed' }, 403)
    }

    const parts = await partsFromPayload(data)
    if (!parts.length) {
      const result = await importCsvParts(c.env, [], { sender: from, recipient: to, subject, channel: 'webhook', source: 'email_import' })
      await notifyImportResult(c.env, { from, subject, expected: to || 'inbound webhook', result, errorText: 'No CSV found. Attach a ManaBox export (.csv, or .zip it if your mail client\'s CSV type is rejected), or paste the CSV into the message body.' })
      return c.json({ ok: false, error: 'no_csv' })
    }

    const result = await importCsvParts(c.env, parts, {
      sender: from, recipient: to, subject, channel: 'webhook', source: 'email_import'
    })
    await notifyImportResult(c.env, { from, subject, expected: to || 'inbound webhook', result })
    return c.json({
      ok: result.status !== 'error',
      status: result.status,
      rows_seen: result.rowsSeen,
      rows_upserted: result.rowsUpserted,
      rows_skipped: result.rowsSkipped,
      errors: result.errors
    })
  })
}
