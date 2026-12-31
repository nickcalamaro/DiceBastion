import { Hono } from 'hono'
import bcrypt from 'bcryptjs'
import { createHmac } from 'crypto'
import { calculateNextOccurrence, processUpcomingEvents } from './utils/recurring.js'
import {
  assertBookableEventRow,
  ensureEventSeriesSchema,
  fetchPublicUpcomingEvents,
  listSeriesSessions,
  materializeAllActiveSeries,
  materializeSeriesSessions,
  mergeTemplateWithSession,
  previewOccurrenceDates,
  resolvePublicEventBySlug,
  syncFutureSessionsFromTemplate
} from './utils/event-series.js'
import { getEventReminderEmail } from './email-templates/event-reminder.js'
import {
  createCheckout,
  getOrCreateSumUpCustomer,
  fetchPayment,
  getPaymentConfig,
  processGooglePayCheckout,
  savePaymentInstrument,
  chargePaymentInstrument,
  verifyWebhook,
  listPayouts
} from './payments-client.js'
import {
  getStoreCreditBalance,
  listStoreCreditLedger,
  computeCreditSplit,
  settleStoreCredit
} from './store-credit.js'
import {
  buildBuybackListPdf,
  buybackAccountSetupCopy,
  buybackListQuoteCopy,
  createStaffBuybackCase,
  tradeInEmailOverrides,
  getBuybackCaseDetail,
  issueBuybackCredit,
  listBuybackCases,
  parseBuybackPounds,
  prepareBuybackAccept,
  prepareBuybackOffer,
  prepareBuybackReject,
  priceTradeInCsv,
  saveBuybackAccept,
  saveBuybackOffer,
  saveBuybackReject,
  tradeInOfferNote
} from './buyback-admin.js'
import {
  listBuybackMeta,
  searchBuybackCards,
  listBuybackPrints,
  buybackCardFailure,
  BUYBACK_CONDITIONS,
  BUYBACK_LANGUAGES,
  isRiftboundSearchConfigured
} from './buyback-cards.js'
import {
  ensureLedgerSchema,
  ensureOrderPayLaterColumns,
  usableCustomerName,
  recordOrderCosts,
  receiveStock,
  writeOffStock,
  paidTicketEventSql,
  buildPnl,
  buildBalanceSheet,
  createImportSession,
  updateImportSession,
  listImportSessions,
  getImportSession,
  addImportLine,
  addImportLinesBatch,
  addPreInvoiceItems,
  removeImportLine,
  setImportLinesBundle,
  parseLedgerDate,
  parsePence,
  getBooksStartDate,
  listOwedToOwner,
  repayOwnerOwed,
  repayOwnerOwedBatch,
  owedItemReceiptKey,
  todayIso,
  cleanReceiptKey,
  EXPENSE_CATEGORIES,
  PAID_FROM,
  OWNER_ACCOUNTS
} from './shop-ledger.js'
import { buildAccountsPack, buildAccountsSummaryPdf } from './accounts-pack.js'
import { collectClubSales } from './accounts-sales.js'
import { buildClubInvoicePdf } from './club-invoice.js'
import { buildPayoutReceiptPack } from './payout-receipt.js'
import { cleanSummaryNote } from './accounts-summary.js'
import { registerInvoiceImportRoutes } from './invoice-import.js'
import { registerAdminImageProxyRoute } from './admin-image-proxy.js'
import {
  registerCardListingRoutes,
  ensureCardProductSchema,
  isCardProductRow,
  syncProductToListing,
  parseListingCsv,
  upsertListings,
  recordImport,
  updateImport
} from './card-listings.js'
import { scryfallImageUrlAtSize } from './mtgjson-import.js'

// Replace generic cors with strict configurable CORS + debug logging
const app = new Hono()
app.use('*', async (c, next) => {
  const allowed = (c.env.ALLOWED_ORIGIN || '').split(',').map(s=>s.trim()).filter(Boolean)
  const origin = c.req.header('Origin')
  const debugMode = ['1','true','yes'].includes(String(c.req.query('debug') || c.env.DEBUG || '').toLowerCase())
  
  // Allow 'null' origin for local file testing (file:// protocol)
  let allowOrigin = ''
  if (origin === 'null' && c.env.ALLOW_LOCAL_TESTING === 'true') {
    allowOrigin = '*'  // Allow any origin for local testing
  } else if (origin && (allowed.includes(origin) || (origin.startsWith('http://localhost:') || origin.startsWith('http://127.0.0.1:')))) {
    // Allow configured origins OR any localhost/127.0.0.1 origin for development
    allowOrigin = origin
  }
  
  if (allowOrigin) {
    c.res.headers.set('Access-Control-Allow-Origin', allowOrigin)
    if (allowOrigin !== '*') {
      c.res.headers.set('Access-Control-Allow-Credentials', 'true')
    }
  }
  c.res.headers.set('Vary','Origin')
  c.res.headers.set('Access-Control-Allow-Headers','Content-Type, Idempotency-Key, X-Session-Token, X-Admin-Key, X-Mistral-Api-Key')
  c.res.headers.set('Access-Control-Allow-Methods','GET,POST,PUT,DELETE,OPTIONS')
  if (debugMode) {
    try { console.log('CORS', { origin, allowOrigin, allowed }) } catch {}
    c.res.headers.set('X-Debug-Origin', origin || '')
    c.res.headers.set('X-Debug-Allow', allowOrigin || '')
  }
  if (c.req.method === 'OPTIONS') return c.body(null, 204)
  await next()
})

/** Shared session cookie so shop.dicebastion.com can see logins from dicebastion.com */
function setSessionCookie(c, sessionToken, maxAgeSec = 7 * 24 * 60 * 60) {
  const secure = 'Secure; '
  c.header(
    'Set-Cookie',
    `db_session=${encodeURIComponent(sessionToken)}; Domain=.dicebastion.com; Path=/; ${secure}SameSite=Lax; Max-Age=${maxAgeSec}`,
    { append: true }
  )
}

function clearSessionCookie(c) {
  c.header(
    'Set-Cookie',
    'db_session=; Domain=.dicebastion.com; Path=/; Secure; SameSite=Lax; Max-Age=0',
    { append: true }
  )
}

// Payment/auth-sensitive endpoints must never be cached by the browser, the user's
// ISP, captive-portal/corporate proxies, or any intermediary. These return dynamic
// per-request state (e.g. a checkout that is "PENDING" then later "active"). A cached
// "PENDING" response was being replayed to the confirmation polling loop on some
// networks, so the client never observed the final success — which is why a signup
// only completed after switching to mobile data (a different cache path).
// Strict no-store also aligns with PCI-DSS guidance for cardholder/auth responses.
function isNoStorePath(path) {
  // Membership status lookups are per-user/live and must not be cached.
  if (path === '/membership/status') return true
  // Every payment/registration confirmation + card-setup endpoint returns state
  // that transitions over time (PENDING -> active/failed). Matches the various
  // */confirm, /confirm-payment, and /api/bookings/confirm/:ref routes.
  if (path.includes('/confirm')) return true
  return false
}
function applyBrowserSecurityHeaders(headers) {
  headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
  headers.set('X-Content-Type-Options', 'nosniff')
  headers.set('X-Frame-Options', 'SAMEORIGIN')
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
}

app.use('*', async (c, next) => {
  await next()
  applyBrowserSecurityHeaders(c.res.headers)
  if (isNoStorePath(c.req.path)) {
    c.res.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
    c.res.headers.set('Pragma', 'no-cache')
    c.res.headers.set('Expires', '0')
  }
})

// Helpers
const addMonths = (date, months) => {
  const d = new Date(date)
  const day = d.getUTCDate()
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months + 1, 0))
  const clampedDay = Math.min(day, target.getUTCDate())
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, clampedDay, d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()))
}

const toIso = (d) => new Date(d).toISOString()

/** RFC 4648 base64 for Uint8Array (avoids Workers btoa Latin1 quirks on large/binary strings). */
const _B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
function base64EncodeBytes (bytes) {
  const len = bytes.length
  let out = ''
  let i = 0
  for (; i + 3 <= len; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2]
    out += _B64[(n >> 18) & 63] + _B64[(n >> 12) & 63] + _B64[(n >> 6) & 63] + _B64[n & 63]
  }
  const remainder = len - i
  if (remainder === 1) {
    const n = bytes[i] << 16
    out += _B64[(n >> 18) & 63] + _B64[(n >> 12) & 63] + '=='
  } else if (remainder === 2) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8)
    out += _B64[(n >> 18) & 63] + _B64[(n >> 12) & 63] + _B64[(n >> 6) & 63] + '='
  }
  return out
}

// ============================================================================
// GOOGLE INDEXING API - JWT Auth + URL Notification
// ============================================================================

/**
 * In-memory cache for the Google OAuth2 access token.
 * Tokens are valid for ~3600 s; we refresh 5 min early.
 */
let _googleTokenCache = { token: null, expiresAt: 0 }

/**
 * Base64url-encode a string or ArrayBuffer (no padding).
 */
function b64url(input) {
  const bytes = typeof input === 'string'
    ? new TextEncoder().encode(input)
    : new Uint8Array(input)
  return base64EncodeBytes(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/**
 * Import a PEM-encoded RSA private key for RS256 signing (Web Crypto).
 */
async function importPrivateKey(pem) {
  const stripped = pem
    .replace(/-----BEGIN PRIVATE KEY-----/, '')
    .replace(/-----END PRIVATE KEY-----/, '')
    .replace(/\s/g, '')
  const binaryDer = Uint8Array.from(atob(stripped), c => c.charCodeAt(0))
  return crypto.subtle.importKey(
    'pkcs8',
    binaryDer.buffer,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  )
}

/**
 * Build and sign a Google-style JWT (RS256).
 * @returns {string} Compact JWS  (header.payload.signature)
 */
async function buildJWT(clientEmail, privateKeyPem) {
  const now = Math.floor(Date.now() / 1000)
  const header = { alg: 'RS256', typ: 'JWT' }
  const payload = {
    iss: clientEmail,
    scope: 'https://www.googleapis.com/auth/indexing',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600
  }
  const unsigned = b64url(JSON.stringify(header)) + '.' + b64url(JSON.stringify(payload))
  const key = await importPrivateKey(privateKeyPem)
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned))
  return unsigned + '.' + b64url(sig)
}

/**
 * Exchange a signed JWT for a short-lived OAuth2 access token.
 * Caches the token in memory until 5 min before expiry.
 */
async function getGoogleAccessToken(env) {
  if (_googleTokenCache.token && Date.now() < _googleTokenCache.expiresAt) {
    return _googleTokenCache.token
  }

  let sa
  try {
    sa = JSON.parse(env.GOOGLE_SA_KEY)
  } catch (e) {
    throw new Error(
      'GOOGLE_SA_KEY must be valid JSON (paste the full service account .json). Parse error: ' + (e.message || e)
    )
  }
  if (!sa.client_email || !sa.private_key) {
    throw new Error('GOOGLE_SA_KEY JSON must include client_email and private_key')
  }
  const jwt = await buildJWT(sa.client_email, sa.private_key)

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${jwt}`
  })

  if (!res.ok) {
    const txt = await res.text()
    throw new Error(`Google token exchange failed (${res.status}): ${txt}`)
  }

  const data = await res.json()
  _googleTokenCache = {
    token: data.access_token,
    expiresAt: Date.now() + (data.expires_in - 300) * 1000  // refresh 5 min early
  }
  return data.access_token
}

/**
 * Notify Google Indexing API about a URL change.
 * @param {Object} env  - Worker env (needs GOOGLE_SA_KEY secret)
 * @param {string} url  - The fully-qualified page URL
 * @param {string} type - 'URL_UPDATED' | 'URL_DELETED'
 * @returns {{ ok: boolean, status: number, body: any }}
 */
async function notifyGoogleIndexing(env, url, type = 'URL_UPDATED') {
  try {
    const token = await getGoogleAccessToken(env)
    const res = await fetch('https://indexing.googleapis.com/v3/urlNotifications:publish', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ url, type })
    })
    const raw = await res.text()
    let body
    try {
      body = raw ? JSON.parse(raw) : {}
    } catch {
      body = { parseError: true, raw: raw.slice(0, 500) }
    }
    console.log(`Google Indexing [${type}] ${url} → ${res.status}`, JSON.stringify(body))
    return { ok: res.ok, status: res.status, body }
  } catch (err) {
    console.error('Google Indexing error:', err)
    return { ok: false, status: 0, body: { error: err.message || String(err) } }
  }
}

/** Canonical sitemap URLs (also listed in layouts/robots.txt and shop/static/robots.txt). */
const SEO_SITEMAP_URLS = {
  main: 'https://dicebastion.com/sitemap.xml',
  events: 'https://dicebastion.com/events/sitemap.xml',
  eventImages: 'https://dicebastion.com/events/sitemap-images.xml',
  blog: 'https://dicebastion.com/posts/sitemap.xml',
  blogImages: 'https://dicebastion.com/posts/sitemap-images.xml',
  shopIndex: 'https://shop.dicebastion.com/sitemap.xml',
  shopProducts: 'https://shop.dicebastion.com/products/sitemap.xml',
  shopProductImages: 'https://shop.dicebastion.com/products/sitemap-images.xml'
}

function getShopProductUrl(slug) {
  const value = String(slug || '').trim()
  return value ? `https://shop.dicebastion.com/products/${encodeURIComponent(value)}` : ''
}

function categorySlug(name) {
  return normalizeCategoryLabel(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function parseProductCategories(categoryValue) {
  return [...new Set(
    String(categoryValue || '')
      .split(',')
      .map(c => c.trim())
      .filter(Boolean)
  )]
}

function getShopCategoryUrl(categoryName) {
  const slug = categorySlug(categoryName)
  return slug ? `https://shop.dicebastion.com/products/category/${slug}` : ''
}

function getShopCategoryUrls(categoryValue) {
  return parseProductCategories(categoryValue)
    .map(getShopCategoryUrl)
    .filter(Boolean)
}

const PRODUCT_CATEGORY_META_CACHE_TTL_MS = 30 * 1000
const CATEGORY_META_CACHE_EMPTY = () => ({ expiresAt: 0, value: null })
let productCategoryMetaCache = {
  shop: CATEGORY_META_CACHE_EMPTY(),
  cards: CATEGORY_META_CACHE_EMPTY()
}

function invalidateProductCategoryMetaCache() {
  productCategoryMetaCache = {
    shop: CATEGORY_META_CACHE_EMPTY(),
    cards: CATEGORY_META_CACHE_EMPTY()
  }
}

/** Prefer HTTPS and absolute URLs for crawlers (Google Images, Open Graph). */
function ensureAbsoluteImageUrl(url, baseUrl) {
  const trimmed = String(url || '').trim()
  if (!trimmed) return ''
  if (trimmed.startsWith('//')) return `https:${trimmed}`
  if (/^http:\/\//i.test(trimmed)) return trimmed.replace(/^http:\/\//i, 'https://')
  if (/^https:\/\//i.test(trimmed)) return trimmed
  if (trimmed.startsWith('/')) return `${String(baseUrl).replace(/\/$/, '')}${trimmed}`
  return trimmed
}

function escapeXmlSitemapText(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function isGenericSeoFallbackImage(url) {
  return /\/img\/(DB_Logo|default-event|og-image)\./i.test(url)
}

function extractImgUrlsFromHtml(html) {
  if (!html || !html.includes('<img')) return []
  const urls = []
  const re = /<img\b[^>]*\bsrc=(["'])([^"']+)\1/gi
  let match
  while ((match = re.exec(html))) {
    urls.push(match[2])
  }
  return urls
}

function collectEventImageUrls(event, siteUrl) {
  const seen = new Set()
  const out = []
  const add = (raw) => {
    const abs = ensureAbsoluteImageUrl(raw, siteUrl)
    if (!abs || seen.has(abs) || isGenericSeoFallbackImage(abs)) return
    seen.add(abs)
    out.push(abs)
  }
  add(event.seo_image)
  add(event.image_url_hero)
  add(event.image_url)
  add(event.image_url_card)
  return out
}

function resolveEventPrimaryImage(event, siteUrl) {
  const images = collectEventImageUrls(event, siteUrl)
  if (images.length) return images[0]
  return `${siteUrl}/img/default-event.jpg`
}

/**
 * When event artwork is replaced, keep seo_image in sync if it was empty or still
 * pointed at previous/auto-filled main/card/hero URLs. Custom seo_image URLs that
 * are not event export filenames are left alone.
 */
function looksLikeEventArtworkExportUrl(url) {
  return /(?:^|[\/_-])event-(?:main|card|hero)\.(?:jpe?g|png|webp)(?:$|\?)/i.test(String(url || ''))
}

function resolveSeoImageOnArtworkChange(current, incomingSeoImage, imageUrl, imageUrlCard, imageUrlHero) {
  let finalSeo = (incomingSeoImage || '').trim() || null
  const newHero = (imageUrlHero || '').trim() || null
  const artworkNow = [imageUrl, imageUrlCard, imageUrlHero]
    .map((u) => (u || '').trim())
    .filter(Boolean)

  if (!finalSeo && newHero) return newHero

  // Already-broken rows: seo_image still points at an old auto-filled export URL
  // while main/card/hero have moved on. Fix on save without requiring a re-upload.
  if (finalSeo && newHero && !artworkNow.includes(finalSeo) && looksLikeEventArtworkExportUrl(finalSeo)) {
    return newHero
  }

  if (!current || !newHero) return finalSeo

  const oldHero = (current.image_url_hero || '').trim() || null
  if (newHero === oldHero) return finalSeo

  const previousArtwork = [current.image_url, current.image_url_card, current.image_url_hero]
    .map((u) => (u || '').trim())
    .filter(Boolean)

  if (!finalSeo || previousArtwork.includes(finalSeo)) {
    return newHero
  }
  return finalSeo
}

const PRODUCT_GALLERY_LIMIT = 8

function parseProductGalleryUrls(raw) {
  let list = raw
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (!trimmed) return []
    try {
      list = JSON.parse(trimmed)
    } catch {
      return []
    }
  }
  if (!Array.isArray(list)) return []
  const seen = new Set()
  const out = []
  for (const item of list) {
    const url = String(item || '').trim()
    if (!/^https?:\/\//i.test(url) || url.length > 500 || seen.has(url)) continue
    seen.add(url)
    out.push(url)
    if (out.length >= PRODUCT_GALLERY_LIMIT) break
  }
  return out
}

function galleryUrlsExcludingPrimary(imageUrl, rawGallery) {
  const primary = String(imageUrl || '').trim()
  return parseProductGalleryUrls(rawGallery).filter((url) => url !== primary)
}

function serializeProductGallery(imageUrl, rawGallery) {
  const urls = galleryUrlsExcludingPrimary(imageUrl, rawGallery)
  return urls.length ? JSON.stringify(urls) : null
}

/** Main image, then admin gallery images. Description photos stay in the body. */
function productPageImageUrls(product, shopUrl) {
  const seen = new Set()
  const out = []
  const add = (raw) => {
    const abs = ensureAbsoluteImageUrl(raw, shopUrl)
    if (!abs || seen.has(abs) || isGenericSeoFallbackImage(abs)) return
    seen.add(abs)
    out.push(abs)
  }
  add(product?.image_url)
  for (const src of parseProductGalleryUrls(product?.gallery_urls)) add(src)
  return out
}

function collectProductImageUrls(product, shopUrl) {
  const seen = new Set()
  const out = []
  const add = (raw) => {
    const abs = ensureAbsoluteImageUrl(raw, shopUrl)
    if (!abs || seen.has(abs) || isGenericSeoFallbackImage(abs)) return
    seen.add(abs)
    out.push(abs)
  }
  add(product.image_url)
  for (const src of parseProductGalleryUrls(product.gallery_urls)) add(src)
  for (const src of extractImgUrlsFromHtml(product.full_description)) add(src)
  for (const src of extractImgUrlsFromHtml(product.summary)) add(src)
  for (const src of extractImgUrlsFromHtml(product.description)) add(src)
  return out
}

async function deleteUnusedProductImages(env, previousUrls, keepUrls) {
  const keep = new Set((keepUrls || []).map((url) => String(url || '').trim()).filter(Boolean))
  const removed = new Set()
  for (const url of previousUrls || []) {
    const trimmed = String(url || '').trim()
    if (!trimmed || keep.has(trimmed) || removed.has(trimmed)) continue
    removed.add(trimmed)
    const key = extractImageKey(trimmed)
    if (!key || !env.IMAGES) continue
    try {
      await env.IMAGES.delete(key)
    } catch (err) {
      console.error('Failed to delete image:', err)
    }
  }
}

function resolveProductPrimaryImage(product, shopUrl) {
  const images = collectProductImageUrls(product, shopUrl)
  if (images.length) return images[0]
  return `${shopUrl}/img/og-image.png`
}

function toTitleCase(str) {
  return String(str || '').replace(
    /\w\S*/g,
    (text) => text.charAt(0).toUpperCase() + text.substring(1).toLowerCase()
  )
}

function normalizeCategoryLabel(raw) {
  const trimmed = String(raw || '').trim().replace(/\s+/g, ' ')
  return trimmed ? toTitleCase(trimmed) : ''
}

function categoryMatchKey(raw) {
  return normalizeCategoryLabel(raw).toLowerCase()
}

function parseProductCategoryNames(categoryField) {
  const seen = new Set()
  const out = []
  for (const part of String(categoryField || '').split(',')) {
    const name = normalizeCategoryLabel(part)
    const key = name.toLowerCase()
    if (!name || seen.has(key)) continue
    seen.add(key)
    out.push(name)
  }
  return out
}

function normalizeProductCategoryField(raw) {
  return parseProductCategoryNames(raw).join(', ')
}

function withNormalizedProductCategory(product) {
  if (!product) return product
  const category = normalizeProductCategoryField(product.category)
  return { ...product, category: category || null }
}

function productBelongsToCategory(product, categoryName) {
  const wanted = categoryMatchKey(categoryName)
  if (!wanted) return false
  return parseProductCategoryNames(product.category).some((c) => c.toLowerCase() === wanted)
}

/** Walk-in /drinks menu items — keep purchasable via /drinks, hide from shop.dicebastion.com */
function isDrinksCategoryName(categoryName) {
  return categoryMatchKey(categoryName) === 'drinks'
}

function isDrinksProduct(product) {
  return productBelongsToCategory(product, 'Drinks')
}

/**
 * Attach card_listings metadata (foil, rarity, condition, language, set,
 * ask price) to products rows that are cards. Used by the cards shop page
 * (/api/products?cards=1 and /api/products/:id) so cards render with their
 * badges just like the old /cards/for-sale catalogue did.
 */
async function attachCardMeta(db, rows) {
  const list = rows || []
  const cardRows = list.filter((r) => r && r.card_listing_id != null)
  if (!cardRows.length) return list
  const ids = [...new Set(cardRows.map((r) => Number(r.card_listing_id)))]
  const { results: listings } = await db.prepare(
    `SELECT id, foil, rarity, condition, language, set_code, set_name, collector_number, ask_price_pence, notes
     FROM card_listings WHERE id IN (${ids.map(() => '?').join(',')})`
  ).bind(...ids).all()
  const byId = new Map((listings || []).map((l) => [Number(l.id), l]))
  return list.map((r) => {
    if (!r || r.card_listing_id == null) return r
    const l = byId.get(Number(r.card_listing_id))
    if (!l) return { ...r, is_card: 1 }
    return {
      ...r,
      is_card: 1,
      // Serve the 672x936 variant: stored card images are 146px webp thumbs
      // (fine for buyback search), so resolve the CDN size on read.
      image_url: scryfallImageUrlAtSize(r.image_url, 'large') || r.image_url,
      foil: !!l.foil,
      rarity: l.rarity,
      condition: l.condition,
      language: l.language,
      set_code: l.set_code,
      set_name: l.set_name,
      collector_number: l.collector_number,
      ask_price_pence: l.ask_price_pence,
      card_notes: l.notes,
      price_on_request: !(Number(r.price) > 0)
    }
  })
}

/** Price-on-request cards (no ask price) cannot be bought online, only via POS. */
function rejectPriceOnRequestCard(product) {
  if (isCardProductRow(product) && !(Number(product.price) > 0)) return true
  return false
}

/** Bar walk-ins from /drinks. Shop checkout sets sale_channel; these rows leave it empty. */
function isDrinksWalkInOrder(order) {
  if (!order) return false
  const email = String(order.email || '').trim().toLowerCase()
  const name = String(order.name || '').trim()
  const channel = String(order.sale_channel || '').trim()
  return channel === '' && (name === 'Walk-in' || email === 'walk-in')
}

function defaultCategoryDescription(categoryName) {
  return `Browse ${categoryName} in Gibraltar at Dice Bastion — board games, Magic: The Gathering (MTG), trading cards, miniatures, and gaming accessories. Local collection available.`
}

function isProductInStock(product) {
  return (Number(product?.stock_quantity) || 0) > 0
}

/** Share/Google preview: prefer first in-stock product in catalogue order. */
function resolveCategoryPreviewImage(products, shopUrl) {
  const list = products || []
  const first = list.find(isProductInStock) || list[0]
  if (!first) return `${shopUrl}/img/og-image.png`
  return resolveProductPrimaryImage(first, shopUrl)
}

function resolveCategorySeo(categoryName, products, meta, shopUrl) {
  const shop = shopUrl || 'https://shop.dicebastion.com'
  const title = String(meta?.seo_title || '').trim() || `${categoryName} | Dice Bastion Shop, Gibraltar`
  const description = String(meta?.seo_description || '').trim() || defaultCategoryDescription(categoryName)
  const customImage = ensureAbsoluteImageUrl(meta?.seo_image, shop)
  const image = customImage || resolveCategoryPreviewImage(products, shop)
  return { title, description, image }
}

function clampSeoText(raw, maxLen) {
  const text = String(raw || '').trim()
  if (!text) return ''
  return text.length > maxLen ? text.slice(0, maxLen).trim() : text
}

const SHOP_SEO_BOT_UA = /googlebot|google-inspectiontool|google-structured-data-testing-tool|google-read-aloud|storebot-google|bingbot|slurp|duckduckbot|baiduspider|yandexbot|facebookexternalhit|facebot|twitterbot|linkedinbot|whatsapp|telegrambot|discordbot|applebot|semrushbot|ahrefsbot|mj12bot|dotbot|petalbot|bytespider|gptbot|chatgpt|anthropic|claude|crawler|spider|bot\/|crawl/

function buildUrlsetSitemapXml(urlEntries) {
  const urls = []
  for (const e of urlEntries || []) {
    if (!e?.loc) continue
    const parts = [`    <loc>${escapeXmlSitemapText(e.loc)}</loc>`]
    if (e.lastmod) parts.push(`    <lastmod>${escapeXmlSitemapText(e.lastmod)}</lastmod>`)
    if (e.changefreq) parts.push(`    <changefreq>${escapeXmlSitemapText(e.changefreq)}</changefreq>`)
    if (e.priority != null && e.priority !== '') parts.push(`    <priority>${escapeXmlSitemapText(String(e.priority))}</priority>`)
    urls.push(`  <url>\n${parts.join('\n')}\n  </url>`)
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>`
}

function buildSitemapIndexXml(sitemapLocs) {
  const items = (sitemapLocs || []).map(
    (loc) => `  <sitemap>\n    <loc>${escapeXmlSitemapText(loc)}</loc>\n  </sitemap>`
  )
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${items.join('\n')}\n</sitemapindex>`
}

function buildImageSitemapXml(entries) {
  const urls = []
  for (const entry of entries) {
    if (!entry.images?.length) continue
    const imageEntries = entry.images
      .map(
        (loc) =>
          `    <image:image>\n      <image:loc>${escapeXmlSitemapText(loc)}</image:loc>\n      <image:title>${escapeXmlSitemapText(entry.title)}</image:title>\n    </image:image>`
      )
      .join('\n')
    urls.push(`  <url>\n    <loc>${escapeXmlSitemapText(entry.pageUrl)}</loc>\n${imageEntries}\n  </url>`)
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urls.join('\n')}
</urlset>`
}

/**
 * Ask Google to recrawl a sitemap (same mechanism as daily seo_freshness cron).
 * Blog does this implicitly by uploading a fresh sitemap.xml to CDN on every publish.
 */
/**
 * Default IndexNow key. Public (it is hosted at /{key}.txt), so a constant is fine;
 * override per-environment with the INDEXNOW_KEY var if rotated. The hosted key file
 * MUST contain exactly this value on every host we submit (dicebastion.com + shop).
 */
const DEFAULT_INDEXNOW_KEY = '4d1ce8a5701f9b2c6e3a7d0f8b1c4e92'

function getIndexNowKey(env) {
  return String(env?.INDEXNOW_KEY || DEFAULT_INDEXNOW_KEY).trim()
}

/**
 * Push URLs to IndexNow (Bing, Yandex, Seznam, Naver, and other participating engines).
 * This is the real-time "push" protocol that replaced Google's deprecated sitemap-ping
 * endpoint. Requests are grouped per host because IndexNow requires host + keyLocation
 * to match the submitted URLs. Returns { ok, results } and never throws.
 *
 * NOTE: Google does NOT consume IndexNow. Google discovery relies on accurate sitemap
 * <lastmod> + Search Console; the Google Indexing API only officially supports
 * JobPosting / BroadcastEvent pages, so we treat it as best-effort only.
 */
async function submitToIndexNow(env, urls) {
  const key = getIndexNowKey(env)
  const clean = [...new Set((urls || []).filter(Boolean))]
  if (!key || clean.length === 0) return { ok: false, skipped: true, results: [] }

  const byHost = new Map()
  for (const u of clean) {
    try {
      const host = new URL(u).host
      if (!byHost.has(host)) byHost.set(host, [])
      byHost.get(host).push(u)
    } catch { /* skip invalid URL */ }
  }

  const results = []
  for (const [host, urlList] of byHost) {
    try {
      const res = await fetch('https://api.indexnow.org/indexnow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({
          host,
          key,
          keyLocation: `https://${host}/${key}.txt`,
          urlList
        })
      })
      console.log(`[IndexNow] ${host} (${urlList.length} url) → ${res.status}`)
      // 200 = accepted, 202 = accepted/pending verification. Both are success.
      // 429 = throttled: IndexNow rate-limits by IP and Cloudflare's shared egress
      // IPs get throttled quickly; the URL was almost certainly already accepted from
      // a recent publish/cron push, so treat it as a soft-success (not a hard failure).
      const throttled = res.status === 429
      results.push({ host, status: res.status, ok: res.ok || throttled, throttled, count: urlList.length })
    } catch (err) {
      console.error(`[IndexNow] submit failed for ${host}:`, err)
      results.push({ host, ok: false, status: 0, error: err.message || String(err), count: urlList.length })
    }
  }
  return { ok: results.length > 0 && results.every(r => r.ok), results }
}

/**
 * Fire-and-forget content-changed notification for create/update/delete of
 * events, products and blog posts. Pushes the real page URL(s) to IndexNow
 * (fast, works for Bing/Yandex/etc.) and best-effort to Google's Indexing API.
 * Google's primary discovery still comes from the accurate-lastmod sitemaps.
 */
function notifyContentSeoAsync(ctx, env, { urls = [], indexingUrl = null, indexingType = 'URL_UPDATED' } = {}) {
  if (!ctx?.waitUntil) return
  ctx.waitUntil((async () => {
    const targets = [...new Set([...(urls || []), indexingUrl].filter(Boolean))]
    if (targets.length) await submitToIndexNow(env, targets)
    if (indexingUrl && env.GOOGLE_SA_KEY) {
      await notifyGoogleIndexing(env, indexingUrl, indexingType)
    }
  })().catch(err => console.error('[SEO] Content SEO notify failed:', err)))
}

// Rate limiting storage (in-memory for this worker instance)
const checkoutRateLimits = new Map()
const membershipCheckoutRateLimits = new Map()
const eventCheckoutRateLimits = new Map()
const donationCheckoutRateLimits = new Map()
const supportContactRateLimits = new Map()
const eventRegistrationRateLimits = new Map()
const sameDayContactsRateLimits = new Map()

// Rate limiting helper function
function checkRateLimit(ip, rateLimitMap, limit, windowMinutes) {
  const now = Date.now()
  const windowMs = windowMinutes * 60 * 1000
  
  if (rateLimitMap.has(ip)) {
    const [timestamp, count] = rateLimitMap.get(ip)
    
    // Reset count if outside the time window
    if (now - timestamp > windowMs) {
      rateLimitMap.set(ip, [now, 1])
      return true
    }
    
    // Check if limit exceeded
    if (count >= limit) {
      return false
    }
    
    // Increment count
    rateLimitMap.set(ip, [timestamp, count + 1])
    return true
  }
  
  // First request from this IP
  rateLimitMap.set(ip, [now, 1])
  return true
}

// ==================== WEBHOOK VERIFICATION MOVED TO PAYMENTS WORKER ====================
// verifySumUpWebhookSignature() has been removed - webhooks are now verified via
// the payments worker's /internal/verify-webhook endpoint
// ==================== END ====================

/**
 * Check if a webhook has already been processed to prevent duplicates
 * @param {Object} db - Database connection
 * @param {string} webhookId - Webhook identifier
 * @param {string} entityType - Type of entity (membership, ticket, etc)
 * @param {number} entityId - Entity ID
 * @returns {boolean} True if duplicate, false if new
 */
async function checkAndMarkWebhookProcessed(db, webhookId, entityType, entityId) {
  try {
    // Check if this webhook has already been processed
    const existing = await db.prepare(
      'SELECT * FROM webhook_logs WHERE webhook_id = ? AND entity_type = ? AND entity_id = ?'
    ).bind(webhookId, entityType, entityId).first()
    
    if (existing) {
      console.log(`Duplicate webhook detected (ID: ${webhookId}, Type: ${entityType}, Entity: ${entityId})`)
      return true // Already processed
    }
    
    // Mark this webhook as processed
    await db.prepare(
      'INSERT INTO webhook_logs (webhook_id, entity_type, entity_id, payload) VALUES (?, ?, ?, ?)'
    ).bind(webhookId, entityType, entityId, JSON.stringify({ webhookId, entityType, entityId })).run()
    
    return false // Not a duplicate
  } catch (error) {
    console.error('Error checking webhook duplicate:', error)
    return false // Continue processing if there's an error
  }
}

/**
 * Extract image key from R2 URL
 * @param {string} url - Full R2 URL
 * @returns {string|null} Image key or null
 */
function extractImageKey(url) {
  if (!url) return null
  // Extract the key from a URL like "https://pub-xxx.r2.dev/images/filename.jpg"
  const match = url.match(/\/images\/(.+)$/)
  return match ? `images/${match[1]}` : null
}

// ============================================================================
// DATABASE HELPERS - Schema & Migration Utilities
// ============================================================================

/**
 * Get cached schema information for database queries
 * @returns {Object} Schema configuration with table and column names
 */
let __schemaCache
async function getSchema(db){
  if (__schemaCache) return __schemaCache
  // Current schema uses user_id for all foreign keys
  const fkColumn = 'user_id'
  const identityTable = 'users'
  const idColumn = 'user_id'
  __schemaCache = { fkColumn, identityTable, idColumn }
  return __schemaCache
}

/**
 * One-time migration: copy payment data from memberships/tickets to transactions table
 * @param {Object} db - Database connection
 */
async function migrateToTransactions(db) {
  try {
    // Check if migration already ran
    const check = await db.prepare('SELECT COUNT(*) as count FROM transactions').first()
    if (check && check.count > 0) {
      console.log('Transactions table already has data, skipping migration')
      return
    }
    
    console.log('Starting migration to transactions table...')
    
    // Migrate memberships
    const memberships = await db.prepare(`
      SELECT id, user_id, email, name, order_ref, checkout_id, payment_id, amount, currency, 
             payment_status, idempotency_key, consent_at, created_at
      FROM memberships
      WHERE order_ref IS NOT NULL OR checkout_id IS NOT NULL
    `).all()
    
    for (const m of (memberships.results || [])) {
      await db.prepare(`
        INSERT INTO transactions (transaction_type, reference_id, user_id, email, name, order_ref, 
                                  checkout_id, payment_id, amount, currency, payment_status, 
                                  idempotency_key, consent_at, created_at)
        VALUES ('membership', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).bind(
        m.id, m.user_id, m.email, m.name, m.order_ref, m.checkout_id, m.payment_id,
        m.amount, m.currency, m.payment_status, m.idempotency_key, m.consent_at,
        m.created_at || toIso(new Date())
      ).run().catch(e => console.error('Failed to migrate membership', m.id, e))
    }
    
    // Migrate tickets
    const tickets = await db.prepare(`
      SELECT id, user_id, order_ref, checkout_id, payment_id, amount, currency,
             payment_status, idempotency_key, consent_at, created_at
      FROM tickets
      WHERE order_ref IS NOT NULL OR checkout_id IS NOT NULL
    `).all()
    
    for (const t of (tickets.results || [])) {
      // Get email/name from user if available
      let email = null, name = null
      if (t.user_id) {
        const user = await db.prepare('SELECT email, name FROM users WHERE user_id = ?').bind(t.user_id).first()
        email = user?.email
        name = user?.name
      }
      
      await db.prepare(`
        INSERT INTO transactions (transaction_type, reference_id, user_id, email, name, order_ref,
                                  checkout_id, payment_id, amount, currency, payment_status,
                                  idempotency_key, consent_at, created_at)
        VALUES ('ticket', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).bind(
        t.id, t.user_id, email, name, t.order_ref, t.checkout_id, t.payment_id,
        t.amount, t.currency, t.payment_status, t.idempotency_key, t.consent_at,
        t.created_at || toIso(new Date())
      ).run().catch(e => console.error('Failed to migrate ticket', t.id, e))
    }
    
    console.log(`Migrated ${memberships.results?.length || 0} memberships and ${tickets.results?.length || 0} tickets to transactions`)
  } catch (e) {
    console.error('Migration to transactions failed:', e)
  }
}

// ============================================================================
// USER & IDENTITY MANAGEMENT
// ============================================================================

async function hasUsedFreeTrial(db, userId) {
  // Only count trials that were actually activated — pending/failed checkout attempts must not block retries.
  const row = await db.prepare(`
    SELECT 1 FROM memberships
    WHERE user_id = ? AND is_free_trial = 1
      AND status IN ('active', 'expired')
    LIMIT 1
  `).bind(userId).first()
  return !!row
}

/** Cancel abandoned free-trial checkout attempts so users can retry after card failure. */
async function abandonPendingFreeTrialAttempts(db, userId) {
  const pending = await db.prepare(`
    SELECT m.id AS membership_id, t.id AS transaction_id
    FROM memberships m
    JOIN transactions t ON t.reference_id = m.id
    WHERE m.user_id = ? AND m.status = 'pending'
      AND t.transaction_type = 'free_trial'
      AND t.payment_status = 'pending'
  `).bind(userId).all()
  const rows = pending.results || []
  if (!rows.length) return 0
  const now = toIso(new Date())
  for (const row of rows) {
    // memberships.status CHECK only allows pending/active/expired — delete never-activated rows
    await db.prepare(`
      DELETE FROM memberships WHERE id = ? AND status = 'pending'
    `).bind(row.membership_id).run()
    await db.prepare(`
      UPDATE transactions SET payment_status = 'abandoned', updated_at = ?
      WHERE id = ? AND payment_status = 'pending'
    `).bind(now, row.transaction_id).run()
  }
  return rows.length
}

/**
 * Stop post-trial cron charges for a user. Clears trial scheduling flags on the
 * membership that was just paid and expires any other active free-trial rows
 * (e.g. manual checkout creates a new membership while the trial row stays active).
 */
async function clearFreeTrialChargeScheduling(db, { userId, activeMembershipId = null }) {
  if (activeMembershipId) {
    await db.prepare(`
      UPDATE memberships
      SET is_free_trial = 0, trial_end_date = NULL, renewal_failed_at = NULL, renewal_attempts = 0
      WHERE id = ? AND is_free_trial = 1
    `).bind(activeMembershipId).run()
  }

  const binds = [userId]
  let excludeSql = ''
  if (activeMembershipId) {
    excludeSql = ' AND id != ?'
    binds.push(activeMembershipId)
  }
  binds.push(userId)
  // Only expire orphaned trial rows — never a membership that already has a paid charge.
  await db.prepare(`
    UPDATE memberships
    SET is_free_trial = 0, trial_end_date = NULL, status = 'expired',
        renewal_failed_at = NULL, renewal_attempts = 0
    WHERE user_id = ? AND is_free_trial = 1 AND status = 'active'${excludeSql}
      AND id NOT IN (
        SELECT reference_id FROM transactions
        WHERE user_id = ?
          AND payment_status = 'PAID'
          AND transaction_type IN ('renewal', 'membership_charge', 'membership')
      )
  `).bind(...binds).run()
}

/**
 * Find user by email (case-insensitive)
 * @param {Object} db - Database connection
 * @param {string} email - User email
 * @returns {Object|null} User object or null if not found
 */
async function findIdentityByEmail(db, email){
  const s = await getSchema(db)
  // Use case-insensitive email lookup
  const row = await db.prepare(`SELECT * FROM ${s.identityTable} WHERE LOWER(email) = LOWER(?)`).bind(email).first()
  if (!row) return null
  if (typeof row.id === 'undefined') row.id = row[s.idColumn]
  return row
}

/**
 * Get existing user or create new one
 * @param {Object} db - Database connection
 * @param {string} email - User email
 * @param {string} name - User name
 * @returns {Object} User object
 */
async function getOrCreateIdentity(db, email, name){
  const s = await getSchema(db)
  // Normalize email to lowercase for case-insensitive comparison
  const normalizedEmail = email?.toLowerCase()
  
  let existing = await db.prepare(`SELECT * FROM ${s.identityTable} WHERE LOWER(email) = LOWER(?)`).bind(email).first()
  if (existing){ 
    if (typeof existing.id === 'undefined') existing.id = existing[s.idColumn]; 
    return existing 
  }
  
  // Store the original email but use normalized version for lookups
  await db.prepare(`INSERT INTO ${s.identityTable} (email, name) VALUES (?, ?)`).bind(email, name || null).run()
  existing = await db.prepare(`SELECT * FROM ${s.identityTable} WHERE LOWER(email) = LOWER(?)`).bind(email).first()
  if (existing && typeof existing.id === 'undefined') existing.id = existing[s.idColumn]
  return existing
}

/**
 * Get user's active membership
 * @param {Object} db - Database connection  
 * @param {number} identityId - User ID
 * @returns {Object|null} Active membership or null
 */
async function getActiveMembership(db, identityId) {
  const now = new Date().toISOString()
  return await db.prepare(`SELECT * FROM memberships WHERE user_id = ? AND status = "active" AND end_date >= ? ORDER BY end_date DESC LIMIT 1`).bind(identityId, now).first()
}

/**
 * When a membership activates for a user (purchase, plan change), retire any
 * OTHER active membership rows. Leaving the previous row active would let the
 * renewal cron charge the superseded plan alongside the new one.
 */
async function supersedeOtherActiveMemberships(db, userId, keepId) {
  const res = await db.prepare(`
    UPDATE memberships
    SET status = 'expired', auto_renew = 0
    WHERE user_id = ? AND status = 'active' AND id != ?
  `).bind(userId, keepId).run()
  if (res?.meta?.changes) {
    console.log(`[supersede] Retired ${res.meta.changes} other active membership(s) for user ${userId} (kept membership ${keepId})`)
  }
}

/**
 * Fetch pricing and details for a membership plan
 * @param {Object} db - Database connection
 * @param {string} planCode - Plan code (monthly, quarterly, annual)
 * @returns {Object|null} Service details or null
 */
async function getServiceForPlan(db, planCode) {
  return await db.prepare('SELECT * FROM services WHERE code = ? AND active = 1 LIMIT 1').bind(planCode).first()
}

// ============================================================================
// SHARED PAYMENT CONFIRMATION HELPERS
// ============================================================================

/**
 * Check if a SumUp checkout is paid/completed.
 * For SETUP_RECURRING_PAYMENT checkouts, the top-level status may stay 'PENDING'
 * while the actual transaction status is inside the transactions[] array.
 */
function isCheckoutPaid(payment) {
  if (!payment) return false
  // Standard check: top-level status
  if (payment.status === 'PAID' || payment.status === 'SUCCESSFUL') return true
  // For tokenization checkouts, check transactions array for a successful entry
  if (payment.transactions && Array.isArray(payment.transactions)) {
    const hasSuccessfulTx = payment.transactions.some(
      t => t.status === 'SUCCESSFUL' || t.status === 'PAID'
    )
    if (hasSuccessfulTx) {
      console.log('[isCheckoutPaid] Top-level status is', payment.status, 'but found successful transaction in transactions[]')
      return true
    }
  }
  return false
}

/** True when SumUp has finished and the card was declined / checkout expired — not 3DS-in-flight. */
function isCheckoutFailed(payment) {
  if (!payment || isCheckoutPaid(payment)) return false
  const status = String(payment.status || '').toUpperCase()
  if (status === 'FAILED' || status === 'DECLINED' || status === 'EXPIRED') return true
  const txs = payment.transactions
  if (!Array.isArray(txs) || !txs.length) return false
  return txs.every(t => {
    const s = String(t?.status || '').toUpperCase()
    return s === 'FAILED' || s === 'DECLINED'
  })
}

/** Pull SumUp transaction_code from checkout response (top-level or transactions[]). */
function extractSumUpTransactionCode(payment) {
  if (!payment) return null
  if (payment.transaction_code) return String(payment.transaction_code)
  const txs = payment.transactions
  if (!Array.isArray(txs) || !txs.length) return null
  const paid = txs.find(t => (t.status === 'SUCCESSFUL' || t.status === 'PAID') && t.transaction_code)
  if (paid?.transaction_code) return String(paid.transaction_code)
  const any = txs.find(t => t.transaction_code)
  return any?.transaction_code ? String(any.transaction_code) : null
}

/** transaction_code from widget onResponse body (available before confirm poll). */
function transactionCodeFromSumUpBody(sumupBody) {
  if (!sumupBody || typeof sumupBody !== 'object') return null
  return sumupBody.transaction_code ? String(sumupBody.transaction_code) : null
}

/** Server-side SCA hint: auth_code on a transaction usually means card auth ran (incl. 3DS). */
function inferScaFromPayment(payment) {
  const txs = payment?.transactions
  if (!Array.isArray(txs) || !txs.length) return null
  return txs.some(t => t.auth_code || t.authCode) ? 1 : 0
}

async function markTransactionScaFired(db, orderRef) {
  if (!orderRef) return
  await db.prepare(`
    UPDATE transactions SET sca_fired = 1, updated_at = ? WHERE order_ref = ?
  `).bind(toIso(new Date()), orderRef).run()
}

async function updateTransactionPaymentMeta(db, { transactionId, orderRef, payment, sumupBody } = {}) {
  const code = extractSumUpTransactionCode(payment) || transactionCodeFromSumUpBody(sumupBody)
  const serverSca = payment ? inferScaFromPayment(payment) : null
  const sets = ['updated_at = ?']
  const binds = [toIso(new Date())]
  if (code) {
    sets.push('sumup_transaction_code = COALESCE(sumup_transaction_code, ?)')
    binds.push(code)
  }
  if (serverSca === 1) {
    sets.push('sca_fired = 1')
  } else if (serverSca === 0) {
    sets.push('sca_fired = COALESCE(sca_fired, 0)')
  }
  if (!code && serverSca == null) return
  let sql
  if (transactionId != null) {
    binds.push(transactionId)
    sql = `UPDATE transactions SET ${sets.join(', ')} WHERE id = ?`
  } else if (orderRef) {
    binds.push(orderRef)
    sql = `UPDATE transactions SET ${sets.join(', ')} WHERE order_ref = ?`
  } else {
    return
  }
  await db.prepare(sql).bind(...binds).run()
  console.log('[TransactionMeta]', {
    transactionId: transactionId ?? null,
    orderRef: orderRef ?? null,
    sumup_transaction_code: code || null,
    sca_fired: serverSca
  })
}

/**
 * Charge the real membership amount after a SETUP_RECURRING_PAYMENT tokenization checkout.
 * Returns { ok: true, paymentId } or { ok: false, status, paymentId }.
 */
async function chargeMembershipAfterTokenization(env, db, { identityId, membershipId, membership, instrumentId, transaction }) {
  // Unique ref per attempt — SumUp rejects duplicate checkout_reference values.
  const chargeOrderRef = `${transaction.order_ref}-charge-${crypto.randomUUID().slice(0, 8)}`
  const chargeDesc = `Dice Bastion ${membership.plan} membership payment`
  const chargeAmount = transaction.amount
  const chargeCurrency = transaction.currency || 'GBP'

  let chargeResult
  try {
    chargeResult = await chargePaymentInstrument(
      env, identityId, instrumentId, chargeAmount, chargeCurrency, chargeOrderRef, chargeDesc
    )
  } catch (chargeError) {
    console.error('[chargeMembershipAfterTokenization] Charge error:', chargeError)
    return { ok: false, status: 'FAILED' }
  }

  if (!chargeResult || !isCheckoutPaid(chargeResult)) {
    console.error('[chargeMembershipAfterTokenization] Charge not paid:', chargeResult?.status)
    return { ok: false, status: chargeResult?.status || 'FAILED', paymentId: chargeResult?.id || null }
  }

  await db.prepare(`
    INSERT INTO transactions (transaction_type, reference_id, user_id, email, name, order_ref,
                              payment_id, amount, currency, payment_status, created_at)
    VALUES ('membership_charge', ?, ?, ?, ?, ?, ?, ?, ?, 'PAID', ?)
  `).bind(
    membershipId, identityId, transaction.email, transaction.name,
    chargeOrderRef, chargeResult.id, chargeAmount, chargeCurrency, toIso(new Date())
  ).run()

  return { ok: true, paymentId: chargeResult.id }
}

/**
 * Activate a membership: compute dates, update DB, optionally save payment instrument
 * and charge the real amount (tokenization flow).
 * Returns { endDate, instrumentId, actualPaymentId } on success.
 */
async function activateMembership(db, env, { membershipId, membership, paymentId, checkoutId, transaction }) {
  const svc = await getServiceForPlan(db, membership.plan)
  if (!svc) throw new Error('plan_not_configured')
  
  const identityId = membership.user_id
  const memberActive = await getActiveMembership(db, identityId)
  const baseStart = memberActive ? new Date(memberActive.end_date) : new Date()
  const months = Number(svc.months || 0)
  const end = addMonths(baseStart, months)
  
  let instrumentId = null
  let actualPaymentId = paymentId
  if (membership.auto_renew === 1) {
    instrumentId = await savePaymentInstrument(db, identityId, checkoutId || paymentId, env)
    if (instrumentId) console.log('[activateMembership] Saved payment instrument:', instrumentId)
    
    // After tokenization, charge the real amount using the saved instrument.
    // The SETUP_RECURRING_PAYMENT checkout authorized and instantly reimbursed the amount —
    // this is the actual charge that collects payment.
    if (instrumentId && transaction) {
      console.log(`[activateMembership] Charging real amount £${transaction.amount} via instrument ${instrumentId}`)
      const charge = await chargeMembershipAfterTokenization(env, db, {
        identityId, membershipId, membership, instrumentId, transaction
      })
      if (!charge.ok) {
        throw new Error(`membership_charge_failed:${charge.status || 'FAILED'}`)
      }
      actualPaymentId = charge.paymentId
      console.log('[activateMembership] Real charge successful:', actualPaymentId)
    }
  }
  
  await db.prepare(
    'UPDATE memberships SET status = "active", start_date = ?, end_date = ?, payment_id = ?, payment_instrument_id = ? WHERE id = ?'
  ).bind(toIso(baseStart), toIso(end), actualPaymentId, instrumentId, membershipId).run()

  await supersedeOtherActiveMemberships(db, identityId, membershipId)

  await clearFreeTrialChargeScheduling(db, { userId: identityId, activeMembershipId: membershipId })

  return { startDate: toIso(baseStart), endDate: toIso(end), instrumentId, actualPaymentId }
}

/**
 * Activate a ticket and increment event ticket count.
 * Also updates the related transaction row.
 */
/**
 * Returns false when another request (webhook vs browser confirm) already activated
 * the ticket, so callers can skip tickets_sold and confirmation emails.
 */
async function activateTicket(db, { ticketId, eventId, transactionId, paymentId }) {
  const claim = await db.prepare('UPDATE tickets SET status = "active" WHERE id = ? AND status != "active"').bind(ticketId).run()
  if (!claim?.meta?.changes) return false
  await db.batch([
    db.prepare('UPDATE transactions SET payment_status = "PAID", payment_id = ?, updated_at = ? WHERE id = ?')
      .bind(paymentId, toIso(new Date()), transactionId),
    db.prepare('UPDATE events SET tickets_sold = tickets_sold + 1 WHERE event_id = ? AND (capacity IS NULL OR tickets_sold < capacity)')
      .bind(eventId)
  ])
  return true
}

/**
 * Confirm a paid single-event ticket purchase (order ref `EVT-{eventId}-{uuid}`).
 *
 * Single source of truth shared by the `/events/confirm` browser redirect and the
 * SumUp webhook so both paths behave identically. Validates the SumUp payment,
 * activates the ticket, marks the transaction PAID, increments tickets_sold and
 * sends the customer + admin emails. Idempotent: re-running for an already-active
 * ticket is a no-op success.
 *
 * @param {D1Database} db
 * @param {object} env
 * @param {{ orderRef: string, payment?: object|null }} opts
 *   - payment: a pre-fetched SumUp checkout (webhook path). When omitted/null the
 *     payment is fetched from SumUp using the transaction's checkout_id.
 * @returns {Promise<object>} Normalised result. `ok` indicates activation/idempotent
 *   success. On failure, `notPaid` flags a non-terminal/declined payment, while
 *   `error` + `httpStatus` describe hard failures (not found / mismatch / sold out).
 */
async function confirmTicketPurchase(db, env, { orderRef, payment = null }) {
  const transaction = await db.prepare('SELECT * FROM transactions WHERE order_ref = ? AND transaction_type = "ticket"').bind(orderRef).first()
  if (!transaction) {
    console.log('[confirmTicket] Transaction not found for orderRef:', orderRef)
    return { ok: false, error: 'order_not_found', httpStatus: 404 }
  }

  const ticket = await db.prepare('SELECT * FROM tickets WHERE id = ?').bind(transaction.reference_id).first()
  if (!ticket) {
    console.log('[confirmTicket] Ticket not found for reference_id:', transaction.reference_id)
    return { ok: false, error: 'ticket_not_found', httpStatus: 404 }
  }

  const ev = await db.prepare('SELECT * FROM events WHERE event_id = ?').bind(ticket.event_id).first()
  if (!ev) {
    console.log('[confirmTicket] Event not found for event_id:', ticket.event_id)
    return { ok: false, error: 'event_not_found', httpStatus: 404 }
  }

  // Idempotent: already activated (e.g. redirect + webhook race, or webhook retry).
  if (ticket.status === 'active') {
    console.log('[confirmTicket] Ticket already active:', ticket.id)
    return { ok: true, alreadyActive: true, transaction, ticket, event: ev }
  }

  const creditAppliedPence = Math.max(0, Number(transaction.credit_applied_pence) || 0)
  const cardChargedPence = transaction.card_charged_pence != null
    ? Math.max(0, Number(transaction.card_charged_pence))
    : null
  const creditOnly = creditAppliedPence > 0 && cardChargedPence === 0

  let paymentIdForActivation = null

  if (creditOnly) {
    paymentIdForActivation = `CREDIT-${orderRef}`
  } else {
    // Resolve the payment. Redirect path fetches here; webhook passes the verified payload.
    let pmt = payment
    if (!pmt) {
      try {
        pmt = await fetchPayment(env, transaction.checkout_id)
        console.log('[confirmTicket] SumUp payment status:', pmt?.status, 'checkout_id:', transaction.checkout_id)
      } catch (err) {
        console.error('[confirmTicket] Failed to fetch payment from SumUp:', err)
        return { ok: false, error: 'verify_failed', httpStatus: 400 }
      }
    }

    // SumUp may leave checkout.status as PENDING while transactions[] holds SUCCESSFUL/PAID.
    if (!isCheckoutPaid(pmt)) {
      const currentStatus = pmt?.status || 'PENDING'
      const txStatuses = pmt?.transactions?.map(t => t.status) || []
      const hasFailed = txStatuses.includes('FAILED') || currentStatus === 'FAILED'
      const hasDeclined = txStatuses.includes('DECLINED') || currentStatus === 'DECLINED'
      console.log('[confirmTicket] Payment not paid, status:', currentStatus, 'txStatuses:', txStatuses)
      if (creditAppliedPence > 0 && transaction.user_id && isCheckoutFailed(pmt)) {
        await settleTicketCredit(db, { userId: transaction.user_id, ticketId: ticket.id, orderRef, targetPence: 0 })
          .catch(err => console.error('[confirmTicket] credit release failed:', err))
      }
      return { ok: false, notPaid: true, status: hasFailed ? 'FAILED' : hasDeclined ? 'DECLINED' : currentStatus }
    }

    // Verify card charge against expected remainder (or full amount for legacy rows).
    const expectedCardPounds = cardChargedPence != null
      ? cardChargedPence / 100
      : Number(transaction.amount)
    if (pmt.amount != expectedCardPounds || (transaction.currency && pmt.currency !== transaction.currency)) {
      console.log('[confirmTicket] Payment mismatch - payment:', pmt.amount, pmt.currency, 'expected card:', expectedCardPounds, transaction.currency)
      return { ok: false, error: 'payment_mismatch', httpStatus: 400 }
    }
    paymentIdForActivation = pmt.id
  }

  // Capacity check
  if (ev.capacity && ev.tickets_sold >= ev.capacity) {
    if (creditAppliedPence > 0 && transaction.user_id) {
      await settleTicketCredit(db, { userId: transaction.user_id, ticketId: ticket.id, orderRef, targetPence: 0 })
        .catch(err => console.error('[confirmTicket] credit release failed:', err))
    }
    return { ok: false, error: 'sold_out', httpStatus: 409 }
  }

  if (creditAppliedPence > 0 && transaction.user_id) {
    const debit = await settleTicketCredit(db, {
      userId: transaction.user_id,
      ticketId: ticket.id,
      orderRef,
      targetPence: creditAppliedPence
    })
    if (!debit.ok) {
      console.error('[confirmTicket] credit debit failed:', debit.error, orderRef)
      if (creditOnly) return { ok: false, error: 'insufficient_credit', httpStatus: 409 }
      // Card already captured: issue the ticket and let staff recover the credit shortfall.
      await alertStoreCreditShortfall(env, {
        reference: orderRef,
        userId: transaction.user_id,
        creditPence: creditAppliedPence,
        error: debit.error,
        relatedId: ticket.id,
        relatedType: 'ticket'
      })
    }
  }

  // Activate ticket + mark transaction PAID + increment tickets_sold (atomic batch).
  const claimed = await activateTicket(db, { ticketId: ticket.id, eventId: ticket.event_id, transactionId: transaction.id, paymentId: paymentIdForActivation })
  if (!claimed) {
    console.log('[confirmTicket] Ticket activated concurrently, skipping emails:', ticket.id)
    return { ok: true, alreadyActive: true, transaction, ticket, event: ev }
  }
  console.log('[confirmTicket] Activated ticket', ticket.id, 'for order', orderRef)

  // Confirmation email (non-blocking — payment already captured + ticket active).
  const user = await db.prepare('SELECT * FROM users WHERE user_id = ?').bind(transaction.user_id).first()
  let emailSent = false
  if (user) {
    try {
      const eventForEmail = eventRowForTicketEmail(ev)
      const emailContent = getTicketConfirmationEmail(eventForEmail, user, transaction)
      await sendEmail(env, {
        to: user.email,
        ...emailContent,
        emailType: 'event_ticket_confirmation',
        relatedId: ticket.id,
        relatedType: 'ticket',
        metadata: { event_id: ev.id, event_name: ev.event_name }
      })
      emailSent = true
      console.log('[confirmTicket] Confirmation email sent to:', user.email)
    } catch (emailError) {
      console.error('[confirmTicket] Failed to send confirmation email:', emailError)
    }
  }

  // Admin notification (non-blocking).
  try {
    const adminEmailContent = getAdminNotificationEmail('event_ticket', {
      eventName: ev.event_name,
      customerName: user?.name || 'Customer',
      customerEmail: user?.email || transaction.email,
      amount: transaction.amount,
      eventDate: ev.event_datetime,
      ticketId: ticket.id,
      orderRef: transaction.order_ref
    })
    await sendEmail(env, {
      to: 'admin@dicebastion.com',
      ...adminEmailContent,
      emailType: 'admin_event_notification',
      relatedId: ticket.id,
      relatedType: 'ticket',
      metadata: { event_id: ev.id, event_name: ev.event_name }
    })
    console.log('[confirmTicket] Admin notification sent')
  } catch (adminEmailError) {
    console.error('[confirmTicket] Failed to send admin notification:', adminEmailError)
  }

  return { ok: true, transaction, ticket, event: ev, user, emailSent }
}

/**
 * Send membership welcome + event ticket emails for a bundle purchase.
 * Returns true if both sent successfully.
 */
async function sendBundleEmails(env, db, { membership, membershipId, endDate, ticket, event, transaction, user }) {
  if (!user) return false
  try {
    // Membership welcome email
    const updatedMembership = { ...membership, end_date: endDate }
    const membershipEmailContent = getWelcomeEmail(updatedMembership, user, membership.auto_renew === 1)
    await sendEmail(env, {
      to: user.email,
      ...membershipEmailContent,
      emailType: 'membership_welcome',
      relatedId: membershipId,
      relatedType: 'membership',
      metadata: { plan: membership.plan, auto_renew: membership.auto_renew }
    })
    
    // Event ticket confirmation email
    const eventForEmail = eventRowForTicketEmail(event)
    const ticketEmailContent = getTicketConfirmationEmail(eventForEmail, user, transaction)
    await sendEmail(env, {
      to: user.email,
      ...ticketEmailContent,
      emailType: 'event_ticket_confirmation',
      relatedId: ticket.id,
      relatedType: 'ticket',
      metadata: { event_id: event.event_id, event_name: event.event_name }
    })
    
    console.log('[sendBundleEmails] Both emails sent to:', user.email)
    return true
  } catch (err) {
    console.error('[sendBundleEmails] Failed:', err)
    return false
  }
}

/**
 * Send admin notification for a bundle purchase.
 */
async function sendBundleAdminNotification(env, { membership, membershipId, event, ticket, transaction, user }) {
  try {
    const adminEmailContent = getAdminNotificationEmail('bundle_purchase', {
      membershipPlan: membership.plan,
      eventName: event.event_name,
      customerName: user?.name || 'Customer',
      customerEmail: user?.email || transaction.email,
      amount: transaction.amount,
      autoRenew: membership.auto_renew === 1,
      membershipId,
      ticketId: ticket.id,
      orderRef: transaction.order_ref
    })
    await sendEmail(env, {
      to: 'admin@dicebastion.com',
      ...adminEmailContent,
      emailType: 'admin_bundle_notification',
      relatedId: membershipId,
      relatedType: 'membership',
      metadata: { ticket_id: ticket.id, event_id: event.event_id }
    })
  } catch (err) {
    console.error('[sendBundleAdminNotification] Failed:', err)
  }
}

/**
 * Resolve the bundle records (transaction, membership, ticket, event) from an orderRef.
 * Returns null on error, otherwise { transaction, membership, ticket, event, identityId, membershipId, eventId }.
 */
async function resolveBundleRecords(db, orderRef) {
  const transaction = await db.prepare(
    'SELECT * FROM transactions WHERE order_ref = ? AND transaction_type = "event_membership_bundle"'
  ).bind(orderRef).first()
  if (!transaction) return null
  
  const membershipId = transaction.reference_id
  const identityId = transaction.user_id
  
  const membership = await db.prepare('SELECT * FROM memberships WHERE id = ?').bind(membershipId).first()
  if (!membership) return null
  
  // Extract event_id from order_ref (format: BUNDLE-{eventId}-{uuid})
  const orderParts = orderRef.split('-')
  const eventId = orderParts[1] ? parseInt(orderParts[1]) : null
  if (!eventId) return null
  
  const ticket = await db.prepare(
    'SELECT * FROM tickets WHERE event_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 1'
  ).bind(eventId, identityId).first()
  if (!ticket) return null
  
  const event = await db.prepare('SELECT * FROM events WHERE event_id = ?').bind(eventId).first()
  if (!event) return null
  
  return { transaction, membership, ticket, event, identityId, membershipId, eventId }
}

/**
 * Full bundle confirmation: activate membership + ticket, send emails, send admin notification.
 * Returns { ok, endDate, emailSent, user } or throws.
 */
async function confirmBundlePurchase(db, env, { bundle, paymentId, checkoutId }) {
  const { transaction, membership, ticket, event, identityId, membershipId, eventId } = bundle
  
  // Activate membership (pass transaction for charge-after-tokenization)
  const { endDate, instrumentId, actualPaymentId } = await activateMembership(db, env, {
    membershipId,
    membership,
    paymentId,
    checkoutId: checkoutId || paymentId,
    transaction: {
      amount: transaction.amount,
      currency: transaction.currency || 'GBP',
      order_ref: transaction.order_ref,
      email: transaction.email,
      name: transaction.name
    }
  })
  
  // Activate ticket + update transaction + increment tickets_sold
  // Use actualPaymentId so the ticket references the real charge, not the £0.01 tokenization
  await activateTicket(db, {
    ticketId: ticket.id,
    eventId,
    transactionId: transaction.id,
    paymentId: actualPaymentId || paymentId
  })
  
  console.log(`[confirmBundlePurchase] Activated membership ${membershipId} and ticket ${ticket.id} for user ${identityId}`)
  
  // Get user for emails
  const user = await db.prepare('SELECT * FROM users WHERE user_id = ?').bind(identityId).first()
  
  // Send customer emails
  const emailSent = await sendBundleEmails(env, db, {
    membership, membershipId, endDate,
    ticket, event, transaction, user
  })
  
  // Send admin notification
  await sendBundleAdminNotification(env, { membership, membershipId, event, ticket, transaction, user })
  
  // User needs account setup if they don't have a password yet (created via checkout, not registration)
  const needsAccountSetup = !user?.password_hash
  
  return { ok: true, endDate, emailSent, user, instrumentId, needsAccountSetup }
}

// ============================================================================
// PAYMENT INSTRUMENT MANAGEMENT
// ============================================================================

// ==================== PAYMENT FUNCTIONS MOVED TO PAYMENTS WORKER ====================
// The following functions have been moved to payments-worker and are now called via
// the payments-client.js module:
// - sumupToken() → Removed, handled by payments worker
// - getOrCreateSumUpCustomer() → Now imported from payments-client.js
// - createCheckout() → Now imported from payments-client.js
// - fetchPayment() → Now imported from payments-client.js
// - savePaymentInstrument() → Now imported from payments-client.js
// - chargePaymentInstrument() → Now imported from payments-client.js
// ==================== END MOVED FUNCTIONS ====================

/**
 * Get user's active payment instrument
 * @param {Object} db - Database connection
 * @param {number} userId - User ID
 * @returns {Object|null} Payment instrument or null
 */
async function getActivePaymentInstrument(db, userId) {
  return await db.prepare('SELECT * FROM payment_instruments WHERE user_id = ? AND is_active = 1 ORDER BY created_at DESC LIMIT 1')
    .bind(userId).first()
}

/**
 * Distinguish a genuine gateway decline from a system/transport error.
 *
 * The payments worker returns HTTP 402 ("Payment not successful") ONLY when the
 * card was actually presented to SumUp and declined. Anything else — 5xx, network
 * failures, token/customer/checkout creation errors — means no charge ever reached
 * the card, so we must never tell the member that their payment failed.
 */
function isGenuineDecline(err) {
  return !!err && err.status === 402
}

/**
 * SumUp refused the saved card token itself (deactivated card, expired or removed
 * instrument). The payments worker surfaces this as a 500, but it is not transient:
 * retrying never succeeds, so it must take the failure path that disables
 * auto-renewal and asks the member to update their card.
 */
function isPaymentMethodRejected(err) {
  return /"param"\s*:\s*"token"/i.test(String(err?.message || ''))
}

/**
 * A renewal charge could not be attempted at the gateway (system/transport error).
 * No money was touched, so we DON'T email the member and DON'T burn a renewal
 * attempt — we just log it so the next cron run retries cleanly.
 * @returns {Object} {success:false, error, systemError:true}
 */
async function handleRenewalSystemError(db, membership, amount, currency, error) {
  const msg = String(error?.message || error)
  console.error(`[renewal] System error for membership ${membership.id} — no charge attempted at gateway: ${msg}`)
  try {
    await db.prepare('INSERT INTO renewal_log (membership_id, attempt_date, status, error_message, amount, currency) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(membership.id, toIso(new Date()), 'error', `system_error: ${msg}`, String(amount), currency).run()
  } catch (e) {
    console.error(`[renewal] Failed to log system error for membership ${membership.id}:`, e)
  }
  return { success: false, error: msg, systemError: true }
}

/**
 * Process automatic renewal for a membership
 * @param {Object} db - Database connection
 * @param {Object} membership - Membership record
 * @param {Object} env - Environment variables
 * @returns {Object} {success, error, newEndDate, paymentId, attempts}
 */
async function processMembershipRenewal(db, membership, env) {
  const s = await getSchema(db)
  const userId = membership.user_id
  
  // Get payment instrument
  const instrument = await getActivePaymentInstrument(db, userId)
  if (!instrument) {
    await db.prepare('UPDATE memberships SET renewal_failed_at = ?, renewal_attempts = renewal_attempts + 1 WHERE id = ?')
      .bind(toIso(new Date()), membership.id).run()
    await db.prepare('INSERT INTO renewal_log (membership_id, attempt_date, status, error_message) VALUES (?, ?, ?, ?)')
      .bind(membership.id, toIso(new Date()), 'failed', 'No active payment instrument').run()
    return { success: false, error: 'no_instrument' }
  }
  
  // Get service details
  const svc = await getServiceForPlan(db, membership.plan)
  if (!svc) {
    return { success: false, error: 'plan_not_found' }
  }
  
  const amount = Number(svc.amount)
  const currency = svc.currency || env.CURRENCY || 'GBP'
  const orderRef = `RENEWAL-${membership.id}-${crypto.randomUUID()}`

  // ── Step 1: Attempt the charge ──────────────────────────────────────────
  // Keep charge in its own try/catch so that post-success DB/email errors
  // can never accidentally trigger a "Payment failed" email.
  let payment
  try {
    payment = await chargePaymentInstrument(
      env,
      userId,
      instrument.instrument_id,
      amount,
      currency,
      orderRef,
      `Renewal: Dice Bastion ${membership.plan} membership`
    )
  } catch (e) {
    // Only a genuine gateway decline (HTTP 402) is a real, failed payment attempt
    // that should notify the member. System/transport errors never reached the
    // card, so they must not produce a "payment failed" email or burn an attempt.
    if (isGenuineDecline(e) || isPaymentMethodRejected(e)) {
      return await handleRenewalFailure(db, env, membership, instrument, amount, currency, e, orderRef)
    }
    return await handleRenewalSystemError(db, membership, amount, currency, e)
  }

  // Charge returned but status is not paid — use isCheckoutPaid() to also
  // inspect the transactions[] array for SumUp recurring-charge responses
  // that carry top-level PENDING but a successful transaction inside.
  if (!payment || !isCheckoutPaid(payment)) {
    // Build decline details from the payment object so handleRenewalFailure
    // can detect token errors and store SumUp references.
    const txs = Array.isArray(payment?.transactions) ? payment.transactions : []
    const failedTxs = txs.filter((t) => t?.status === 'FAILED')
    const declineParts = failedTxs.map((t) =>
      [t.result_code ?? t.resultCode, t.response_code ?? t.responseCode, t.error_code ?? t.errorCode, t.error_message ?? t.errorMessage]
        .filter(Boolean).join(': ')
    ).filter(Boolean)
    const statusErr = new Error(
      `Payment not successful: ${payment?.status || 'UNKNOWN'}${declineParts.length > 0 ? ` (${declineParts.join('; ')})` : ''}`
    )
    statusErr.status = 402
    statusErr.declineDetails = {
      declineReason: declineParts.join('; ') || null,
      checkoutId: payment?.id || null,
      transactionCodes: txs.map((t) => t.transaction_code).filter(Boolean),
      transactionResults: failedTxs.map((t) => ({
        id: t.id || null,
        status: t.status || null,
        transactionCode: t.transaction_code || null,
        resultCode: t.result_code ?? t.resultCode ?? null,
        responseCode: t.response_code ?? t.responseCode ?? null,
        authCode: t.auth_code ?? t.authCode ?? null,
        errorCode: t.error_code ?? t.errorCode ?? null,
        errorMessage: t.error_message ?? t.errorMessage ?? null
      }))
    }
    return await handleRenewalFailure(db, env, membership, instrument, amount, currency, statusErr, orderRef)
  }

  // ── Step 2: Payment succeeded – extend membership & notify ─────────────
  // Errors here are logged but must NEVER send a failure email because the
  // money has already been collected.
  const months = Number(svc.months || 0)
  const currentEnd = new Date(membership.end_date)
  const newEnd = addMonths(currentEnd, months)

  try {
    // Update membership
    await db.prepare(`
      UPDATE memberships 
      SET end_date = ?, 
          renewal_failed_at = NULL, 
          renewal_attempts = 0,
          renewal_warning_sent = 0,
          is_free_trial = 0,
          trial_end_date = NULL
      WHERE id = ?
    `).bind(toIso(newEnd), membership.id).run()
  } catch (e) {
    console.error(`[renewal] CRITICAL – payment ${payment.id} succeeded but membership ${membership.id} update failed:`, e)
  }

  try {
    // Create transaction record for renewal
    const user = await db.prepare('SELECT email, name FROM users WHERE user_id = ?').bind(userId).first()
    await db.prepare(`
      INSERT INTO transactions (transaction_type, reference_id, user_id, email, name, order_ref,
                                payment_id, amount, currency, payment_status)
      VALUES ('renewal', ?, ?, ?, ?, ?, ?, ?, ?, 'PAID')
    `).bind(membership.id, userId, user?.email, user?.name, orderRef, payment.id, String(amount), currency).run()
  } catch (e) {
    console.error(`[renewal] Failed to insert transaction record for payment ${payment.id}:`, e)
  }

  try {
    // Log renewal attempt
    await db.prepare('INSERT INTO renewal_log (membership_id, attempt_date, status, payment_id, amount, currency) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(membership.id, toIso(new Date()), 'success', payment.id, String(amount), currency).run()
  } catch (e) {
    console.error(`[renewal] Failed to insert renewal_log for payment ${payment.id}:`, e)
  }

  // Send renewal success email
  try {
    const user = await db.prepare('SELECT email, name FROM users WHERE user_id = ?').bind(userId).first()
    if (user) {
      // Merge the actual charged amount into the membership object so the email
      // always shows the correct price even if the stored column was null.
      const membershipForEmail = { ...membership, amount: String(amount) }
      const emailContent = getRenewalSuccessEmail(membershipForEmail, user, toIso(newEnd))
      await sendEmail(env, { 
        to: user.email, 
        ...emailContent,
        emailType: 'membership_renewal_success',
        relatedId: membership.id,
        relatedType: 'membership',
        metadata: { plan: membership.plan, new_end_date: toIso(newEnd) }
      })
    }
  } catch (e) {
    console.error(`[renewal] Failed to send success email for payment ${payment.id}:`, e)
  }

  return { success: true, newEndDate: toIso(newEnd), paymentId: payment.id }
}

/**
 * Handle a genuine renewal charge failure (a real, declined payment attempt).
 * Only called when the card was actually presented to the gateway and rejected —
 * NOT for system/transport errors (see handleRenewalSystemError). Records the
 * failed attempt in `transactions` so every outcome email maps 1:1 to a real
 * payment attempt.
 */
async function handleRenewalFailure(db, env, membership, instrument, amount, currency, error, orderRef = null) {
  const userId = membership.user_id
  const currentAttempts = (membership.renewal_attempts || 0) + 1
  const errorMessage = String(error.message || error)

  // Extract structured decline details from the payments worker error (if available).
  // These carry the actual SumUp decline codes (result_code, response_code, error_code).
  const declineDetails = error?.declineDetails || null
  const checkoutId = declineDetails?.checkoutId || null
  const transactionCodes = declineDetails?.transactionCodes || []
  const sumupTransactionCode = transactionCodes.length > 0 ? transactionCodes[0] : null

  // Determine if this is a card/token error that will never succeed on retry.
  // Check structured decline codes first, then fall back to message keyword matching.
  const TOKEN_ERROR_CODES = new Set([
    'EXPIRED_CARD', 'INVALID_CARD', 'CARD_EXPIRED', 'INVALID_TOKEN',
    'TOKEN_EXPIRED', 'TOKEN_INVALID', 'CARD_DECLINED', 'DO_NOT_HONOR',
    'LOST_CARD', 'STOLEN_CARD', 'RESTRICTED_CARD', 'CARD_NOT_ACTIVE'
  ])
  let isTokenError = false
  if (declineDetails?.transactionResults?.length > 0) {
    for (const tx of declineDetails.transactionResults) {
      const codes = [tx.resultCode, tx.responseCode, tx.errorCode].filter(Boolean)
      if (codes.some(c => TOKEN_ERROR_CODES.has(String(c).toUpperCase()))) {
        isTokenError = true
        break
      }
      // Also check error messages for card-specific decline text
      const errMsg = String(tx.errorMessage || '').toLowerCase()
      if (errMsg.includes('expired') || errMsg.includes('invalid card') || 
          errMsg.includes('card declined') || errMsg.includes('do not honor')) {
        isTokenError = true
        break
      }
    }
  }
  // Fallback: keyword match on the error message (legacy behaviour)
  if (!isTokenError) {
    isTokenError = errorMessage.toLowerCase().includes('invalid') || 
                   errorMessage.toLowerCase().includes('expired') ||
                   errorMessage.toLowerCase().includes('token') ||
                   errorMessage.toLowerCase().includes('card')
  }

  // Log the error
  await db.prepare('UPDATE memberships SET renewal_failed_at = ?, renewal_attempts = ? WHERE id = ?')
    .bind(toIso(new Date()), currentAttempts, membership.id).run()
  await db.prepare('INSERT INTO renewal_log (membership_id, attempt_date, status, error_message, amount, currency) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(membership.id, toIso(new Date()), 'failed', errorMessage, String(amount), currency).run()

  // Record the declined attempt as a transaction so the failure email always
  // corresponds to a real payment attempt in the transactions table.
  // Store checkout_id and sumup_transaction_code so the decline can be looked up in SumUp.
  try {
    const failOrderRef = orderRef || `RENEWAL-FAIL-${membership.id}-${crypto.randomUUID()}`
    const txUser = await db.prepare('SELECT email, name FROM users WHERE user_id = ?').bind(userId).first()
    await db.prepare(`
      INSERT INTO transactions (transaction_type, reference_id, user_id, email, name, order_ref,
                                checkout_id, sumup_transaction_code, amount, currency, payment_status)
      VALUES ('renewal', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'FAILED')
    `).bind(membership.id, userId, txUser?.email || null, txUser?.name || null, failOrderRef,
            checkoutId, sumupTransactionCode, String(amount), currency).run()
  } catch (e) {
    console.error(`[renewal] Failed to record FAILED transaction for membership ${membership.id}:`, e)
  }

  // If token error, deactivate the instrument
  if (isTokenError) {
    console.log(`Deactivating expired/invalid payment instrument ${instrument.instrument_id} for user ${userId}`)
    await db.prepare('UPDATE payment_instruments SET is_active = 0 WHERE instrument_id = ?')
      .bind(instrument.instrument_id).run()

    // Disable auto-renewal since payment method is invalid
    await db.prepare('UPDATE memberships SET auto_renew = 0 WHERE id = ?')
      .bind(membership.id).run()
  }

  // Get user for email notification
  const user = await db.prepare('SELECT * FROM users WHERE user_id = ?').bind(userId).first()

  // If token error or 3rd failure, send final notice
  if ((isTokenError || currentAttempts >= 3) && user) {
    // Ensure auto-renew is disabled
    await db.prepare('UPDATE memberships SET auto_renew = 0 WHERE id = ?').bind(membership.id).run()

    const emailContent = isTokenError 
      ? getExpiredPaymentMethodEmail(membership, user)
      : getRenewalFailedFinalEmail(membership, user)

    await sendEmail(env, { 
      to: user.email, 
      ...emailContent,
      emailType: isTokenError ? 'payment_method_expired' : 'membership_renewal_final_failed',
      relatedId: membership.id,
      relatedType: 'membership',
      metadata: { plan: membership.plan, attempts: currentAttempts, token_error: isTokenError }
    }).catch(err => {
      console.error('Renewal failure email error:', err)
    })
  } else if (user) {
    // Send regular failure notification (attempts 1 or 2)
    const emailContent = getRenewalFailedEmail(membership, user, currentAttempts)
    await sendEmail(env, { 
      to: user.email, 
      ...emailContent,
      emailType: 'membership_renewal_failed',
      relatedId: membership.id,
      relatedType: 'membership',
      metadata: { plan: membership.plan, attempt_number: currentAttempts }
    }).catch(err => {
      console.error('Renewal failed email error:', err)
    })
  }

  return { success: false, error: errorMessage, attempts: currentAttempts, token_error: isTokenError }
}

// ============================================================================
// SECURITY & VALIDATION
// ============================================================================

/**
 * Detect if request is from local development environment
 * @param {Object} c - Hono context
 * @returns {boolean} True if local development
 */
function isLocalDevelopment(c) {
  const origin = c.req.header('Origin') || ''
  const referer = c.req.header('Referer') || ''
  
  // Check if request is coming from localhost frontend
  return origin.includes('localhost') || 
         origin.includes('127.0.0.1') ||
         referer.includes('localhost') || 
         referer.includes('127.0.0.1') ||
         c.env.ENVIRONMENT === 'development' ||
         c.env.ENVIRONMENT === 'local'
}

/**
 * Verify Cloudflare Turnstile captcha token
 * @param {Object} env - Environment variables
 * @param {string} token - Turnstile token
 * @param {string} ip - Client IP address
 * @param {boolean} debug - Enable debug logging
 * @param {Object} context - Request context for local dev detection
 * @returns {boolean} True if verification successful
 */
async function verifyTurnstile(env, token, ip, debug, context = null){
  if (!env.TURNSTILE_SECRET) { if (debug) console.log('turnstile: secret missing -> bypass'); return true }
  
  // Auto-bypass for local development
  if (context && isLocalDevelopment(context)) {
    if (debug) console.log('turnstile: local development detected -> bypass')
    return true
  }
  
  if (!token) { if (debug) console.log('turnstile: missing token'); return false }
  
  // Auto-bypass for localhost/127.0.0.1 (local development)
  if (ip === '127.0.0.1' || ip === '::1' || ip === 'localhost') {
    if (debug) console.log('turnstile: localhost detected -> bypass')
    return true
  }
  
  // Allow test bypass for local development
  if (token === 'test-bypass' && env.ALLOW_TEST_BYPASS === 'true') {
    if (debug) console.log('turnstile: test-bypass token accepted')
    return true
  }
  
  const form = new URLSearchParams(); form.set('secret', env.TURNSTILE_SECRET); form.set('response', token); if (ip) form.set('remoteip', ip)
  let res, j = {};
  try {
    res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method:'POST', body: form })
    j = await res.json().catch(()=>({}))
  } catch (e) {
    if (debug) console.log('turnstile: siteverify fetch error', String(e))
    return false
  }
  if (debug) console.log('turnstile: siteverify', { status: res?.status, success: j?.['success'], errors: j?.['error-codes'], hostname: j?.hostname })
  return !!j.success
}

// Validation regex patterns
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const EVT_UUID_RE = /^EVT-\d+-[0-9a-f\-]{36}$/i
const ORD_UUID_RE = /^ORD-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const BUNDLE_UUID_RE = /^BUNDLE-\d+-[0-9a-f\-]{36}$/i
const DON_UUID_RE = /^DON-[A-Za-z0-9_-]+-[0-9a-f\-]{36}$/i

function isTelemetryOrderRef(ref) {
  if (!ref || typeof ref !== 'string') return false
  return UUID_RE.test(ref) || EVT_UUID_RE.test(ref) || ORD_UUID_RE.test(ref) ||
    BUNDLE_UUID_RE.test(ref) || DON_UUID_RE.test(ref)
}

/**
 * Clamp string to maximum length
 * @param {string} v - String to clamp
 * @param {number} max - Maximum length
 * @returns {string} Clamped string
 */
function clampStr(v, max){ return (v||'').substring(0, max) }

/**
 * Resolve logged-in user from X-Session-Token. Returns null if missing/invalid.
 * @param {D1Database} db
 * @param {string|null|undefined} sessionToken
 */
async function getSessionUser(db, sessionToken) {
  const token = String(sessionToken || '').trim()
  if (!token) return null
  const row = await db.prepare(`
    SELECT u.user_id, u.email, u.name, u.is_admin, u.is_active, u.store_credit_pence
    FROM user_sessions us
    JOIN users u ON us.user_id = u.user_id
    WHERE us.session_token = ? AND us.expires_at > datetime('now') AND u.is_active = 1
  `).bind(token).first()
  if (!row) return null
  return {
    user_id: row.user_id,
    email: row.email,
    name: row.name,
    is_admin: row.is_admin === 1,
    store_credit_pence: Math.max(0, Number(row.store_credit_pence) || 0)
  }
}

function settleTicketCredit(db, { userId, ticketId, orderRef, targetPence }) {
  return settleStoreCredit(db, {
    userId,
    targetPence,
    spendType: 'event_spend',
    referenceType: 'ticket',
    referenceId: String(ticketId),
    keyPrefix: 'event_spend',
    note: `Event ticket ${orderRef}`,
    nowIso: toIso(new Date())
  })
}

function settleShopOrderCredit(db, { userId, orderNumber, targetPence }) {
  return settleStoreCredit(db, {
    userId,
    targetPence,
    spendType: 'shop_spend',
    referenceType: 'order',
    referenceId: String(orderNumber),
    keyPrefix: 'shop_spend',
    note: `Shop order ${orderNumber}`,
    nowIso: toIso(new Date())
  })
}

/** Card was captured but the matching credit could not be taken (released and spent elsewhere). */
async function alertStoreCreditShortfall(env, { reference, userId, creditPence, error, relatedId, relatedType }) {
  try {
    await sendEmail(env, {
      to: env.BUYBACK_NOTIFY_EMAIL || 'admin@dicebastion.com',
      subject: `Store credit debit failed after card payment — ${reference}`,
      text: `${reference} was paid by card but store credit debit failed (${error}). Credit intended: ${creditPence} pence for user ${userId}. Adjust manually.`,
      html: `<p><strong>${escapeHtml(reference)}</strong> was paid by card but store credit debit failed (<code>${escapeHtml(String(error))}</code>).</p><p>Credit intended: ${creditPence} pence for user ${userId}. Adjust manually.</p>`,
      emailType: 'admin_credit_debit_failed',
      relatedId,
      relatedType
    })
  } catch (mailErr) {
    console.error('[store credit] shortfall alert email failed:', mailErr)
  }
}


const PLAYMAT_ATTACHMENT_MAX_FILES = 5
const PLAYMAT_ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024
const PLAYMAT_ATTACHMENT_MAX_TOTAL_BYTES = 15 * 1024 * 1024
const PLAYMAT_ATTACHMENT_TYPES = new Set(['image/png', 'image/jpeg', 'application/pdf'])
const PLAYMAT_ATTACHMENT_EXT = /\.(png|jpe?g|pdf)$/i
const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/

function estimateBase64Bytes(b64) {
  const len = String(b64 || '').replace(/\s+/g, '').length
  if (!len) return 0
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0
  return Math.max(0, Math.floor((len * 3) / 4) - padding)
}

function sanitizeAttachmentFilename(name, index) {
  const cleaned = String(name || '')
    .replace(/[^\w.\- ()[\]]+/g, '_')
    .replace(/^\.+/, '')
    .slice(0, 120)
  return cleaned || `attachment-${index + 1}`
}

/**
 * Validate playmat commission attachments for MailerSend.
 * Expects [{ filename, content (base64), contentType? }].
 */
function parsePlaymatAttachments(rawList) {
  if (!Array.isArray(rawList)) {
    return { error: 'invalid_attachment', message: 'Attachments must be sent as a list.' }
  }
  if (rawList.length > PLAYMAT_ATTACHMENT_MAX_FILES) {
    return {
      error: 'too_many_attachments',
      message: `Please attach no more than ${PLAYMAT_ATTACHMENT_MAX_FILES} files.`
    }
  }

  const attachments = []
  let totalBytes = 0

  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i] || {}
    const filename = sanitizeAttachmentFilename(item.filename, i)
    const content = String(item.content || '').replace(/\s+/g, '')
    const contentType = String(item.contentType || '').toLowerCase()

    if (!content || !BASE64_RE.test(content) || content.length % 4 !== 0) {
      return { error: 'invalid_attachment', message: `"${filename}" could not be read.` }
    }
    if (!PLAYMAT_ATTACHMENT_TYPES.has(contentType) && !PLAYMAT_ATTACHMENT_EXT.test(filename)) {
      return {
        error: 'invalid_attachment',
        message: `"${filename}" is not supported. Use PNG, JPG, or PDF.`
      }
    }

    const byteLength = estimateBase64Bytes(content)
    if (byteLength <= 0 || byteLength > PLAYMAT_ATTACHMENT_MAX_BYTES) {
      return {
        error: 'attachment_too_large',
        message: `"${filename}" is over 5 MB. Please choose a smaller file.`
      }
    }
    totalBytes += byteLength
    if (totalBytes > PLAYMAT_ATTACHMENT_MAX_TOTAL_BYTES) {
      return {
        error: 'attachment_too_large',
        message: 'Attachments total more than 15 MB. Please remove some files.'
      }
    }

    attachments.push({
      filename,
      content,
      disposition: 'attachment'
    })
  }

  return { attachments }
}

/** Canonical public site origin for SumUp 3DS redirect_url and email links. */
function siteUrl(env) {
  return String(env.SITE_URL || 'https://dicebastion.com').replace(/\/+$/, '')
}

/** Shop origin — 3DS redirect_url must return to shop.dicebastion.com, not the main site. */
function shopUrl(env) {
  return String(env.SHOP_URL || 'https://shop.dicebastion.com').replace(/\/+$/, '')
}

// ============================================================================
// EMAIL SYSTEM - MailerSend Integration & Templates
// ============================================================================

/**
 * Log sent email to history database for tracking
 * @param {Object} db - Database connection
 * @param {Object} emailData - Email metadata
 * @returns {Object} {success, error}
 */
async function logEmailHistory(db, emailData) {
  try {
    await db.prepare(`
      INSERT INTO email_history (
        email_type, recipient_email, recipient_name, subject, template_used,
        related_id, related_type, status, error_message, metadata
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      emailData.email_type,
      emailData.recipient_email,
      emailData.recipient_name || null,
      emailData.subject,
      emailData.template_used,
      emailData.related_id || null,
      emailData.related_type || null,
      emailData.status || 'sent',
      emailData.error_message || null,
      emailData.metadata ? JSON.stringify(emailData.metadata) : null
    ).run()
    
    return { success: true }
  } catch (e) {
    console.error('Email history logging error:', e)
    return { success: false, error: String(e) }
  }
}

/**
 * Send email via MailerSend API
 * @param {Object} env - Environment variables
 * @param {Object} params - Email parameters
 * @returns {Object} {success, error, skipped}
 */
async function sendEmail(env, { to, subject, html, text, attachments = null, emailType = 'transactional', relatedId = null, relatedType = null, metadata = null, replyTo = null, sendAt = null }) {
  if (!env.MAILERSEND_API_KEY) {
    console.warn('MAILERSEND_API_KEY not configured, skipping email')
    return { skipped: true }
  }
  
  try {
    const body = {
      from: { email: env.MAILERSEND_FROM_EMAIL || 'noreply@dicebastion.com', name: env.MAILERSEND_FROM_NAME || 'Dice Bastion' },
      to: [{ email: to }],
      subject,
      html,
      text: text || html.replace(/<[^>]*>/g, '')
    }

    // Reply-To makes the email look like it comes from a real person
    if (replyTo) {
      body.reply_to = typeof replyTo === 'string' ? { email: replyTo } : replyTo
    }

    // MailerSend native scheduling: Unix timestamp, max 72 hours from now.
    // Only set when the caller provides a future sendAt value.
    if (sendAt && sendAt > Math.floor(Date.now() / 1000)) {
      body.send_at = sendAt
    }
    
    // Add attachments if provided (MailerSend: filename + base64 content)
    if (attachments && Array.isArray(attachments) && attachments.length > 0) {
      body.attachments = attachments.map((att) => ({
        filename: att.filename,
        content: att.content,
        disposition: att.disposition || 'attachment',
        ...(att.id ? { id: att.id } : {})
      }))
    }
    
    const res = await fetch('https://api.mailersend.com/v1/email', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${env.MAILERSEND_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    })
    
    if (!res.ok) {
      const txt = await res.text()
      console.error('MailerSend error:', txt)
      
      // Log failed email attempt
      await logEmailHistory(env.DB, {
        email_type: emailType,
        recipient_email: to,
        subject: subject,
        template_used: emailType,
        related_id: relatedId,
        related_type: relatedType,
        status: 'failed',
        error_message: txt,
        metadata: metadata
      })
      
      return { success: false, error: txt }
    }
    
    // Consume the response body to prevent stalled response warning
    await res.text()
    
    // Log successful email
    await logEmailHistory(env.DB, {
      email_type: emailType,
      recipient_email: to,
      subject: subject,
      template_used: emailType,
      related_id: relatedId,
      related_type: relatedType,
      status: 'sent',
      metadata: metadata
    })
    
    return { success: true }
  } catch (e) {
    console.error('Email send error:', e)
    
    // Log failed email attempt
    await logEmailHistory(env.DB, {
      email_type: emailType,
      recipient_email: to,
      subject: subject,
      template_used: emailType,
      related_id: relatedId,
      related_type: relatedType,
      status: 'failed',
      error_message: String(e),
      metadata: metadata
    })
    
    return { success: false, error: String(e) }
  }
}

/**
 * Strip Quill editor artefacts that must not reach email clients.
 * Called by wrapNewsletterHtml before the body is embedded in the template.
 */
function cleanNewsletterBody(html) {
  const cleaned = html
    // data-card blobs are large redundant attribute copies Quill adds to BlockEmbeds
    .replace(/ data-card="[^"]*"/g, '')
    // contenteditable is a browser-only attribute
    .replace(/ contenteditable="[^"]*"/g, '')
    // Keep each embed's class alongside the inline style so the mobile media query in
    // wrapNewsletterHtml can target the embeds (classes are inert otherwise in email)
    .replace(/class="nl-event-card-embed"/g,
      'class="nl-event-card-embed" style="margin:24px 0;background:#f8f9ff;border:1px solid #dde0fa;border-radius:12px;overflow:hidden;display:block;"')
    .replace(/class="nl-product-card-embed"/g,
      'class="nl-product-card-embed" style="margin:24px 0;background:#f8f9ff;border:1px solid #dde0fa;border-radius:12px;overflow:hidden;display:block;"')
    // Replace the calendar-embed class (no stylesheet in email) with its margin
    .replace(/class="nl-calendar-embed"/g, 'class="nl-calendar-embed" style="margin:24px 0;"')
    // Button-link and copy-box embeds: the inner HTML is already inline-styled, the outer
    // div only needs its margin
    .replace(/class="nl-btn-embed"/g, 'class="nl-btn-embed" style="text-align:center;margin:20px 0;"')
    .replace(/class="nl-copy-embed"/g, 'class="nl-copy-embed" style="margin:20px 0;"')
    // Copy box inner: ship the stacked layout inline (label and code full width on top,
    // full-width Shop now button below) so it holds in every mail client, including ones that
    // strip <style> or ignore media queries. The wide-screen media query in
    // wrapNewsletterHtml (NL_WIDE_CSS) restores the side-by-side row on desktop.
    .replace(/class="nl-copy-inner" style="[^"]*"/g,
      'class="nl-copy-inner" style="padding:14px 18px;background:#f8f9ff;border:1px dashed #b9c0f2;border-radius:10px;text-align:center;"')
    // The CTA is a plain link: mail clients strip <script>, so a real button can never work in
    // an email. Normalise any copy-box button/link (including older draft markup) to the
    // Shop now anchor.
    .replace(/<(button|a)\b[^>]*class="nl-copy-btn"[^>]*>[\s\S]*?<\/\1>/gi,
      '<a href="https://shop.dicebastion.com/" target="_blank" rel="noopener" class="nl-copy-btn" style="display:block;width:100%;box-sizing:border-box;margin-top:10px;padding:12px 14px;font-size:15px;font-weight:600;color:#ffffff;background:#2563eb;border:1px solid #2563eb;border-radius:8px;text-decoration:none;text-align:center;">Shop now</a>')
    // Strip Quill formatting classes (ql-align, ql-indent, etc.) — no stylesheet in email
    .replace(/ class="ql-[^"]*"/g, '')
    // Quill inserts <p><br></p> for every blank line the user types.
    .replace(/<p[^>]*>\s*<br\s*\/?>\s*<\/p>/gi, '');
  return normalizeEmailImages(cleaned);
}

/**
 * Make every loose <img> in a newsletter body responsive so wide pasted/linked images cannot
 * overflow (and get clipped by) the fixed-width email shell. Drops fixed pixel width/height
 * attributes (which Outlook/Gmail honour and which force overflow) and caps the rendered size
 * with max-width:100%;height:auto. Images that are part of our generated event/calendar embeds
 * use object-fit cropping at a deliberate size and are left untouched.
 */
function normalizeEmailImages(html) {
  return String(html || '').replace(/<img\b[^>]*>/gi, (tag) => {
    if (/object-fit\s*:/i.test(tag)) return tag;
    let out = tag.replace(/\s(?:width|height)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
    const responsive = 'display:block;max-width:100%;height:auto;';
    const styleMatch = out.match(/\sstyle\s*=\s*"([^"]*)"/i);
    if (styleMatch) {
      const merged = styleMatch[1].replace(/\s*;?\s*$/, '') + ';' + responsive;
      out = out.replace(/\sstyle\s*=\s*"[^"]*"/i, ' style="' + merged + '"');
    } else {
      out = out.replace(/<img\b/i, '<img style="' + responsive + '"');
    }
    return out;
  });
}

/**
 * Narrow-screen (<=680px, i.e. anything narrower than the 680px email shell) rules for the
 * newsletter email. Class hooks (nl-shell, nl-header, nl-body, nl-card-body, nl-copy-code, ...)
 * survive into the email because cleanNewsletterBody keeps the embed classes next to their
 * inline styles. The copy box needs no rules here: cleanNewsletterBody ships it stacked inline.
 * On narrow screens the subject title takes the full width and card/button links become
 * full-width tap targets.
 */
const NL_MOBILE_CSS = '@media only screen and (max-width:680px){'
  + '.ec-cell{display:block!important;width:100%!important;padding:0 0 12px 0!important;}'
  + '.nl-shell{padding:12px 8px!important;}'
  + '.nl-header{padding:24px 20px 20px 20px!important;}'
  + '.nl-subject{font-size:22px!important;max-width:100%!important;}'
  + '.nl-body{padding:20px!important;font-size:15px!important;}'
  + '.nl-footer{padding:16px 20px!important;}'
  + '.nl-card-body{padding:14px 16px 16px 16px!important;}'
  + '.nl-card-body h3{font-size:16px!important;}'
  + '.nl-card-btn{display:block!important;text-align:center!important;}'
  + '.nl-btn-embed a{display:block!important;text-align:center!important;box-sizing:border-box!important;}'
  + '.nl-copy-code{display:block;margin-top:2px!important;font-size:18px!important;overflow-wrap:anywhere!important;}'
  + '}'

/**
 * Wide-screen (>=681px) rules: restore the copy box's side-by-side row (label and code left,
 * Shop now button right) on desktop. The stacked layout is the inline default, so these
 * overrides need !important to beat the inline styles in clients that do support media queries.
 */
const NL_WIDE_CSS = '@media only screen and (min-width:681px){'
  + '.nl-copy-inner{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:12px!important;flex-wrap:wrap!important;text-align:left!important;}'
  + '.nl-copy-btn{display:inline-block!important;width:auto!important;box-sizing:content-box!important;margin-left:auto!important;margin-top:0!important;padding:8px 14px!important;font-size:13px!important;}'
  + '}'

/**
 * Wrap newsletter body HTML in a full email template
 */
function wrapNewsletterHtml(bodyHtml, subject, unsubscribeUrl = null) {
  const cleaned = cleanNewsletterBody(bodyHtml);
  const pReset = 'p{margin:0 0 14px 0;padding:0;}'
    + 'h1{font-size:26px;font-weight:800;color:#111827;margin:0 0 16px 0;line-height:1.25;}'
    + 'h2{font-size:20px;font-weight:700;color:#111827;margin:0 0 12px 0;line-height:1.3;}'
    + 'h3{font-size:17px;font-weight:700;color:#111827;margin:0 0 10px 0;line-height:1.35;}'
    + 'ul,ol{margin:0 0 14px 0;padding-left:1.5em;}li{margin:0 0 5px 0;}'
    + 'a{color:#4f46e5;}hr{border:none;border-top:1px solid #e5e7eb;margin:24px 0;}';
  return '<!DOCTYPE html><html lang="en"><head>'
    + '<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">'
    + '<title>' + subject + '</title>'
    + '<style>' + pReset + NL_MOBILE_CSS + NL_WIDE_CSS + '</style>'
    + '</head>'
    + '<body style="margin:0;padding:0;background:#f0f0f8;font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Arial,sans-serif;color:#1a1a1a;">'
    + '<div class="nl-shell" style="max-width:680px;margin:0 auto;padding:24px 16px;">'
    + '<div style="background:#ffffff;border-radius:16px;border:1px solid #dde0fa;overflow:hidden;">'
    + '<div style="background:linear-gradient(155deg,#2d1f8a 0%,#4f46e5 100%);">'
    + '<div class="nl-header" style="padding:36px 32px 32px 32px;">'
    + '<div style="font-size:11px;font-weight:700;letter-spacing:0.16em;text-transform:uppercase;color:rgba(255,255,255,0.6);margin-bottom:12px;">Dice Bastion</div>'
    + '<div class="nl-subject" style="font-size:26px;font-weight:800;color:#ffffff;line-height:1.25;letter-spacing:-0.02em;max-width:480px;">' + subject.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;') + '</div>'
    + '</div></div>'
    + '<div class="nl-body" style="padding:32px;line-height:1.75;font-size:16px;color:#1a1a1a;">' + cleaned + '</div>'
    + '<div class="nl-footer" style="padding:20px 32px;background:#f8f8fc;border-top:1px solid #ebebf5;font-size:12px;color:#9ca3af;line-height:1.6;">'
    + '<p style="margin:0 0 6px 0;">You\'re receiving this as a Dice Bastion member who signed up for updates.</p>'
    + (unsubscribeUrl
        ? '<p style="margin:0;"><a href="' + unsubscribeUrl + '" style="color:#9ca3af;text-decoration:underline;">Unsubscribe</a> &middot; <a href="https://dicebastion.com/account" style="color:#9ca3af;text-decoration:underline;">Manage preferences</a></p>'
        : '<p style="margin:0;"><a href="https://dicebastion.com/account" style="color:#9ca3af;text-decoration:underline;">Manage email preferences</a></p>')
    + '</div>'
    + '</div>'
    + '</div></body></html>';
}

/**
 * Convert HTML email body to a clean plain-text alternative.
 * Runs regex-only (no DOM) so it works inside a Cloudflare Worker.
 */
function htmlToPlainText(html) {
  let t = html;
  // Headings
  t = t.replace(/<h1[^>]*>([\.\s\S]*?)<\/h1>/gi, (_, s) => '\n\n' + _stripTags(s).toUpperCase() + '\n');
  t = t.replace(/<h2[^>]*>([\.\s\S]*?)<\/h2>/gi, (_, s) => '\n\n' + _stripTags(s).toUpperCase() + '\n');
  t = t.replace(/<h3[^>]*>([\.\s\S]*?)<\/h3>/gi, (_, s) => '\n\n' + _stripTags(s).toUpperCase() + '\n');
  // Links: preserve both label and URL
  t = t.replace(/<a[^>]+href="([^"]*)"[^>]*>([\.\s\S]*?)<\/a>/gi, (_, url, label) => {
    const l = _stripTags(label).trim();
    return (url && url !== l && !url.startsWith('#')) ? l + ' (' + url + ')' : l;
  });
  // Block elements
  t = t.replace(/<\/p>/gi, '\n\n');
  t = t.replace(/<p[^>]*>/gi, '');
  t = t.replace(/<br\s*\/?>/gi, '\n');
  t = t.replace(/<li[^>]*>([\.\s\S]*?)<\/li>/gi, (_, s) => '\n- ' + _stripTags(s).trim());
  t = t.replace(/<\/?[uod]l[^>]*>/gi, '\n');
  t = t.replace(/<hr[^>]*>/gi, '\n\n---\n\n');
  // Copy-box buttons are meaningless in plain text; the code text itself is kept
  t = t.replace(/<button[^>]*>[\s\S]*?<\/button>/gi, '');
  // Strip all remaining tags
  t = _stripTags(t);
  // Decode common HTML entities
  t = t.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ');
  return t.replace(/\n{3,}/g, '\n\n').trim();
}

function _stripTags(html) {
  return (html || '').replace(/<[^>]+>/g, '');
}

/**
 * Add UTM tracking parameters to URL
 * @param {string} url - Base URL
 * @param {string} source - UTM source
 * @param {string} medium - UTM medium  
 * @param {string} campaign - UTM campaign (optional)
 * @returns {string} URL with UTM parameters
 */
function addUtmParams(url, source = 'email', medium = 'transactional', campaign = null) {
  try {
    const baseUrl = new URL(url.startsWith('http') ? url : `https://${url}`)
    baseUrl.searchParams.set('utm_source', source)
    baseUrl.searchParams.set('utm_medium', medium)
    if (campaign) baseUrl.searchParams.set('utm_campaign', campaign)
    return baseUrl.toString()
  } catch (e) {
    console.error('UTM parameter error:', e)
    return url
  }
}

/**
 * Handle email preferences opt-in for new users
 * @param {Object} db - Database connection
 * @param {number} userId - User ID
 * @param {boolean} marketingConsent - Whether user consented to marketing emails
 */
async function handleEmailPreferencesOptIn(db, userId, marketingConsent) {
  if (!marketingConsent) return
  
  const now = toIso(new Date())
  // Check if user already has preferences
  const existingPrefs = await db.prepare(`
    SELECT * FROM email_preferences WHERE user_id = ?
  `).bind(userId).first()
  
  // Only create/update if no existing consent or explicitly opting in
  if (!existingPrefs || !existingPrefs.consent_given) {
    await db.prepare(`
      INSERT OR REPLACE INTO email_preferences 
      (user_id, essential_emails, marketing_emails, consent_given, consent_date, last_updated)
      VALUES (?, 1, 1, 1, ?, ?)
    `).bind(userId, now, now).run()
  }
}

// ============================================================================
// EMAIL TEMPLATE HELPERS - Shared Components
// ============================================================================

// Shared constants
const PLAN_NAMES = { monthly: 'Monthly', quarterly: 'Quarterly', annual: 'Annual' }

/**
 * Format price with currency symbol
 * @param {string|number} amount - Price amount
 * @param {string} currency - Currency code (GBP, EUR, USD)
 * @returns {string} Formatted price
 */
function formatPrice(amount, currency = 'GBP') {
  const num = typeof amount === 'string' ? parseFloat(amount) : Number(amount)
  const symbols = { GBP: '£', EUR: '€', USD: '$' }
  if (amount == null || isNaN(num)) return `${symbols[currency] || currency}?.??`
  return `${symbols[currency] || currency}${num.toFixed(2)}`
}

/**
 * Format date in British format
 * @param {Date|string} date - Date to format
 * @param {boolean} includeDay - Include day of week
 * @returns {string} Formatted date
 */
function formatDate(date, includeDay = false) {
  const d = typeof date === 'string' ? new Date(date) : date
  const options = { year: 'numeric', month: 'long', day: 'numeric' }
  if (includeDay) options.weekday = 'long'
  return d.toLocaleDateString('en-GB', options)
}

/**
 * Base email template with consistent styling
 * @param {Object} params - Template parameters
 * @returns {string} Complete HTML email
 */
function createEmailTemplate({ headerTitle, headerColor = '#5374a5', headerGradient = null, content, footerText = null }) {
  const gradient = headerGradient || `linear-gradient(135deg, #b2c6df 0%, ${headerColor} 100%)`
  const footer = footerText || 'This is an automated email from Dice Bastion.<br>If you need help, contact us at admin@dicebastion.com'
  
  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <style>
        body {
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
          line-height: 1.6;
          color: #333;
          max-width: 600px;
          margin: 0 auto;
          padding: 20px;
        }
        .header {
          background: ${gradient};
          color: white;
          padding: 30px 20px;
          text-align: center;
          border-radius: 8px 8px 0 0;
        }
        .content {
          background: #ffffff;
          padding: 30px;
          border: 1px solid #e5e7eb;
          border-top: none;
        }
        .button {
          display: inline-block;
          padding: 12px 30px;
          background: ${headerColor};
          color: white !important;
          text-decoration: none;
          border-radius: 6px;
          font-weight: 600;
          margin: 20px 0;
        }
        .highlight {
          background: #e0f2fe;
          border-left: 4px solid #0284c7;
          padding: 15px;
          margin: 20px 0;
          border-radius: 4px;
        }
        .warning {
          background: #fef3c7;
          border-left: 4px solid #f59e0b;
          padding: 15px;
          margin: 20px 0;
          border-radius: 4px;
        }
        .alert {
          background: #fee2e2;
          border-left: 4px solid #dc2626;
          padding: 15px;
          margin: 20px 0;
          border-radius: 4px;
        }
        .success {
          background: #d1fae5;
          border-left: 4px solid #10b981;
          padding: 15px;
          margin: 20px 0;
          border-radius: 4px;
        }
        .footer {
          text-align: center;
          color: #6b7280;
          font-size: 14px;
          margin-top: 30px;
          padding-top: 20px;
          border-top: 1px solid #e5e7eb;
        }
        .link-text {
          word-break: break-all;
          color: #6b7280;
          font-size: 12px;
          margin-top: 10px;
        }
      </style>
    </head>
    <body>
      <div class="header">
        <h1 style="margin: 0;">${headerTitle}</h1>
      </div>
      <div class="content">
        ${content}
        <div class="footer">
          <p>${footer}</p>
        </div>
      </div>
    </body>
    </html>
  `
}

// Generate admin notification email
function getAdminNotificationEmail(purchaseType, details) {
  // Format price - amounts are stored as strings in pounds (e.g., "30.00")
  const formatPrice = (amount) => {
    const num = typeof amount === 'string' ? parseFloat(amount) : amount
    return `£${num.toFixed(2)}`
  }

  // Format plan code (e.g. 'monthly') to display name (e.g. 'Monthly Membership')
  const formatPlanName = (plan) => {
    if (!plan) return 'Membership'
    return plan.charAt(0).toUpperCase() + plan.slice(1) + ' Membership'
  }
  
  let subject, htmlContent, textContent
  
  switch (purchaseType) {
    case 'membership':
      subject = `📈 New Membership Purchase: ${formatPlanName(details.plan)}`
      htmlContent = `
        <h2>New Membership Purchase</h2>
        <p><strong>Plan:</strong> ${formatPlanName(details.plan)}</p>
        <p><strong>Customer:</strong> ${details.customerName} (${details.customerEmail})</p>
        <p><strong>Amount:</strong> ${formatPrice(details.amount)}</p>
        <p><strong>Auto-Renewal:</strong> ${details.autoRenew ? 'Yes' : 'No'}</p>
        <p><strong>Purchase Date:</strong> ${new Date().toLocaleString('en-GB')}</p>
        <p><strong>Membership ID:</strong> ${details.membershipId}</p>
        <p><strong>Order Reference:</strong> ${details.orderRef}</p>
      `
      textContent = `
New Membership Purchase

Plan: ${formatPlanName(details.plan)}
Customer: ${details.customerName} (${details.customerEmail})
Amount: ${formatPrice(details.amount)}
Auto-Renewal: ${details.autoRenew ? 'Yes' : 'No'}
Purchase Date: ${new Date().toLocaleString('en-GB')}
Membership ID: ${details.membershipId}
Order Reference: ${details.orderRef}
      `.trim()
      break
    
    case 'shop_order':
      subject = `🛒 New Shop Order: ${details.orderNumber}`
      const itemsHtml = details.items.map(item =>
        `<li>${item.product_name} x ${item.quantity} - ${formatPrice(item.subtotal / 100)}</li>`
      ).join('')

      htmlContent = `
        <h2>New Shop Order</h2>
        <p><strong>Order Number:</strong> ${details.orderNumber}</p>
        <p><strong>Customer:</strong> ${details.customerName} (${details.customerEmail})</p>
        ${details.discountPence > 0 ? `<p><strong>Discount:</strong> −${formatPrice(details.discountPence / 100)}${details.promoCodeApplied ? ` (code ${String(details.promoCodeApplied).replace(/</g,'')})` : ''}</p>` : ''}
        <p><strong>Total Amount:</strong> ${formatPrice(details.total)}</p>
        <p><strong>Delivery Method:</strong> ${details.deliveryMethod}</p>
        ${details.orderNotes ? `<p><strong>Customer notes:</strong> ${String(details.orderNotes).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').slice(0, 800)}</p>` : ''}
        ${details.shippingPlain ? `<p><strong>Ship to:</strong></p><p style="margin:0;">${String(details.shippingPlain).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\r?\n/g, '<br>')}</p>` : ''}
        <p><strong>Purchase Date:</strong> ${new Date().toLocaleString('en-GB')}</p>
        <p><strong>Items Ordered:</strong></p>
        <ul>${itemsHtml}</ul>
      `
      textContent = `
New Shop Order

Order Number: ${details.orderNumber}
Customer: ${details.customerName} (${details.customerEmail})
${details.discountPence > 0 ? `Discount: −${formatPrice(details.discountPence / 100)}${details.promoCodeApplied ? ` (${details.promoCodeApplied})` : ''}\n` : ''}
Total Amount: ${formatPrice(details.total)}
Delivery Method: ${details.deliveryMethod}
Purchase Date: ${new Date().toLocaleString('en-GB')}
${details.shippingPlain ? `Ship to:\n${details.shippingPlain}\n` : ''}

Items Ordered:
${details.items.map(item => `• ${item.product_name} x ${item.quantity} - ${formatPrice(item.subtotal / 100)}`).join('\n')}
      `.trim()
      break
      case 'event_ticket':
      subject = `🎟️ New Event Ticket Purchase: ${details.eventName}`
      htmlContent = `
        <h2>New Event Ticket Purchase</h2>
        <p><strong>Event:</strong> ${details.eventName}</p>
        <p><strong>Customer:</strong> ${details.customerName} (${details.customerEmail})</p>
        <p><strong>Amount:</strong> ${formatPrice(details.amount)}</p>
        ${details.paymentMethod ? `<p><strong>Payment:</strong> ${details.paymentMethod}</p>` : ''}
        <p><strong>Event Date:</strong> ${new Date(details.eventDate).toLocaleString('en-GB')}</p>
        <p><strong>Purchase Date:</strong> ${new Date().toLocaleString('en-GB')}</p>
        <p><strong>Ticket ID:</strong> ${details.ticketId}</p>
        <p><strong>Order Reference:</strong> ${details.orderRef}</p>
      `
      textContent = `
New Event Ticket Purchase

Event: ${details.eventName}
Customer: ${details.customerName} (${details.customerEmail})
Amount: ${formatPrice(details.amount)}
${details.paymentMethod ? `Payment: ${details.paymentMethod}\n` : ''}Event Date: ${new Date(details.eventDate).toLocaleString('en-GB')}
Purchase Date: ${new Date().toLocaleString('en-GB')}
Ticket ID: ${details.ticketId}
Order Reference: ${details.orderRef}
      `.trim()
      break
    
    case 'event_registration':
      subject = `📝 New Event Registration: ${details.eventName}`
      htmlContent = `
        <h2>New Event Registration</h2>
        <p><strong>Event:</strong> ${details.eventName}</p>
        <p><strong>Attendee:</strong> ${details.customerName} (${details.customerEmail})</p>
        <p><strong>Event Type:</strong> Free Event</p>
        <p><strong>Event Date:</strong> ${new Date(details.eventDate).toLocaleString('en-GB')}</p>
        <p><strong>Registration Date:</strong> ${new Date().toLocaleString('en-GB')}</p>
        <p><strong>Ticket ID:</strong> ${details.ticketId}</p>
      `
      textContent = `
New Event Registration

Event: ${details.eventName}
Attendee: ${details.customerName} (${details.customerEmail})
Event Type: Free Event
Event Date: ${new Date(details.eventDate).toLocaleString('en-GB')}
Registration Date: ${new Date().toLocaleString('en-GB')}
Ticket ID: ${details.ticketId}
      `.trim()
      break
    
    case 'bundle_purchase':
      subject = `🎁 New Bundle Purchase: ${formatPlanName(details.membershipPlan)} + ${details.eventName}`
      htmlContent = `
        <h2>New Membership + Event Bundle Purchase</h2>
        <p><strong>Membership Plan:</strong> ${formatPlanName(details.membershipPlan)}</p>
        <p><strong>Event:</strong> ${details.eventName}</p>
        <p><strong>Customer:</strong> ${details.customerName} (${details.customerEmail})</p>
        <p><strong>Total Amount:</strong> ${formatPrice(details.amount)}</p>
        <p><strong>Auto-Renewal:</strong> ${details.autoRenew ? 'Yes' : 'No'}</p>
        <p><strong>Purchase Date:</strong> ${new Date().toLocaleString('en-GB')}</p>
        <p><strong>Membership ID:</strong> ${details.membershipId}</p>
        <p><strong>Ticket ID:</strong> ${details.ticketId}</p>
        <p><strong>Order Reference:</strong> ${details.orderRef}</p>
      `
      textContent = `
New Membership + Event Bundle Purchase

Membership Plan: ${formatPlanName(details.membershipPlan)}
Event: ${details.eventName}
Customer: ${details.customerName} (${details.customerEmail})
Total Amount: ${formatPrice(details.amount)}
Auto-Renewal: ${details.autoRenew ? 'Yes' : 'No'}
Purchase Date: ${new Date().toLocaleString('en-GB')}
Membership ID: ${details.membershipId}
Ticket ID: ${details.ticketId}
Order Reference: ${details.orderRef}
      `.trim()
      break
    
    default:
      subject = `💰 New Purchase Notification`
      htmlContent = `
        <h2>New Purchase Notification</h2>
        <p><strong>Type:</strong> ${purchaseType}</p>
        <p><strong>Customer:</strong> ${details.customerName} (${details.customerEmail})</p>
        <p><strong>Amount:</strong> ${formatPrice(details.amount)}</p>
        <p><strong>Purchase Date:</strong> ${new Date().toLocaleString('en-GB')}</p>
      `
      textContent = `
New Purchase Notification

Type: ${purchaseType}
Customer: ${details.customerName} (${details.customerEmail})
Amount: ${formatPrice(details.amount)}
Purchase Date: ${new Date().toLocaleString('en-GB')}
      `.trim()
  }
  
  return {
    subject: `🔔 ADMIN ALERT: ${subject}`,
    html: `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <title>${subject}</title>
        <style>
          body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
          .header { background: #dc2626; color: white; padding: 1rem; text-align: center; }
          .content { padding: 1rem; }
          .footer { margin-top: 1rem; padding: 1rem; background: #f3f4f6; text-align: center; font-size: 0.9rem; color: #666; }
          .alert-badge { display: inline-block; background: #dc2626; color: white; padding: 0.25rem 0.75rem; border-radius: 4px; font-size: 0.875rem; font-weight: bold; }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>🔔 DICE BASTION ADMIN ALERT</h1>
          <div class="alert-badge">NEW PURCHASE</div>
        </div>
        <div class="content">
          ${htmlContent}
          <p style="margin-top: 1.5rem; font-size: 0.9rem; color: #666;">
            This is an automated notification from Dice Bastion. 
            Please do not reply to this email.
          </p>
        </div>
        <div class="footer">
          <p>© ${new Date().getFullYear()} Dice Bastion Gibraltar | Admin Dashboard: <a href="https://dicebastion.com/admin">dicebastion.com/admin</a></p>
        </div>
      </body>
      </html>
    `,
    text: `ADMIN ALERT: ${textContent}\n\nThis is an automated notification from Dice Bastion.`
  }
}

// ============================================================================
// EMAIL TEMPLATES - Using Shared Components
// ============================================================================

function getRenewalSuccessEmail(membership, user, newEndDate) {
  const planName = PLAN_NAMES[membership.plan] || membership.plan
  const content = `
    <p>Hi ${user.name || 'there'},</p>
    <p>Great news! Your <strong>${planName} Membership</strong> has been automatically renewed.</p>
    <ul>
      <li><strong>Plan:</strong> ${planName}</li>
      <li><strong>Amount:</strong> ${formatPrice(membership.amount)}</li>
      <li><strong>New End Date:</strong> ${formatDate(newEndDate)}</li>
    </ul>
    <p>Your membership will continue uninterrupted. If you wish to cancel auto-renewal, you can do so from your <a href="${addUtmParams('https://dicebastion.com/account', 'email', 'transactional', 'membership_renewal')}">account page</a>.</p>
    <p>Thank you for being a valued member!</p>
    <p>— The Dice Bastion Team</p>
  `
  
  return {
    subject: `Your Dice Bastion ${planName} Membership Has Been Renewed`,
    html: createEmailTemplate({ headerTitle: 'Membership Renewed! 🎉', content, headerColor: '#10b981', headerGradient: 'linear-gradient(135deg, #10b981 0%, #059669 100%)' })
  }
}

function getUpcomingRenewalEmail(membership, user, daysUntil) {
  const planName = PLAN_NAMES[membership.plan] || membership.plan
  const content = `
    <p>Hi ${user.name || 'there'},</p>
    <p>This is a friendly reminder that your <strong>${planName} Membership</strong> will automatically renew on <strong>${formatDate(membership.end_date)}</strong>.</p>
    <p><strong>Your membership details:</strong></p>
    <ul>
      <li>Plan: ${planName}</li>
      <li>Renewal Date: ${formatDate(membership.end_date)}</li>
      <li>Payment Method: Card ending in ${membership.payment_instrument_last_4 || '••••'}</li>
    </ul>
    <p>Your card will be charged automatically, and your membership will continue uninterrupted.</p>
    <p><strong>Need to make changes?</strong></p>
    <ul>
      <li>Update your payment method at <a href="${addUtmParams('https://dicebastion.com/memberships', 'email', 'transactional', 'renewal_reminder')}">dicebastion.com/memberships</a></li>
      <li><a href="${addUtmParams('https://dicebastion.com/account', 'email', 'transactional', 'renewal_reminder')}">Manage your membership</a> from your account page</li>
    </ul>
    <p>Thank you for being part of the Dice Bastion community!</p>
    <p>— The Dice Bastion Team</p>
  `
  
  return {
    subject: `Dice Bastion: Your ${planName} Membership Renews in ${daysUntil} Days`,
    html: createEmailTemplate({ headerTitle: 'Upcoming Renewal', content }),
    text: `Hi ${user.name || 'there'},\n\nYour ${planName} Membership will automatically renew on ${formatDate(membership.end_date)}.\n\nYour card will be charged automatically. To manage your membership, visit dicebastion.com/account.\n\nThank you!\n— The Dice Bastion Team`
  }
}

function getMembershipExpiryWarningEmail(membership, user, daysUntil, isSponsored = false) {
  const planName = PLAN_NAMES[membership.plan] || membership.plan
  const urgency = daysUntil <= 1 ? 'today' : `in ${daysUntil} day${daysUntil !== 1 ? 's' : ''}`
  const sponsoredNote = isSponsored ? `
    <p>Your current membership was kindly funded by another community member through our sponsored membership scheme — we hope you've enjoyed the benefits!</p>
  ` : ''
  const renewalOptions = isSponsored ? `
    <p>If you still need a sponsored membership, <a href="${addUtmParams('https://dicebastion.com/memberships', 'email', 'transactional', 'expiry_warning')}#other-options-section">click here</a> to see whether any are available. Alternatively, if you'd like to sign up for a standard membership, our plans are available <a href="${addUtmParams('https://dicebastion.com/memberships', 'email', 'transactional', 'expiry_warning')}">here</a>.</p>
  ` : `
    <ul>
      <li>Renew now at <a href="${addUtmParams('https://dicebastion.com/memberships', 'email', 'transactional', 'expiry_warning')}">dicebastion.com/memberships</a></li>
      <li>You can also opt into auto-renewal during checkout so this never happens again</li>
      <li><a href="${addUtmParams('https://dicebastion.com/account', 'email', 'transactional', 'expiry_warning')}">Manage your membership</a> from your account page</li>
    </ul>
  `
  const content = `
    <p>Hi ${user.name || 'there'},</p>
    <p>This is a friendly heads-up that your <strong>${planName} Membership</strong> expires <strong>${urgency}</strong> on <strong>${formatDate(membership.end_date)}</strong>.</p>
    ${sponsoredNote}
    <div class="warning">
      <strong>Your membership is not set to auto-renew.</strong>
      <p style="margin: 8px 0 0 0;">Once it expires you'll lose member benefits unless you renew.</p>
    </div>
    <p><strong>To keep your membership going:</strong></p>
    ${renewalOptions}
    <p>Questions? Reach us at <a href="mailto:support@dicebastion.com">support@dicebastion.com</a></p>
    <p>— The Dice Bastion Team</p>
  `
  return {
    subject: `Reminder: Your Dice Bastion ${planName} Membership Expires ${urgency}`,
    html: createEmailTemplate({ headerTitle: 'Membership Expiring Soon', content, headerColor: '#f59e0b', headerGradient: 'linear-gradient(135deg, #fbbf24 0%, #f59e0b 100%)' }),
    text: `Hi ${user.name || 'there'},\n\nYour ${planName} Membership expires ${urgency} on ${formatDate(membership.end_date)}.\n\n${isSponsored ? 'If you still need a sponsored membership, visit dicebastion.com/memberships to see whether any are available. Alternatively, our standard membership plans are available at the same page.' : 'Renew at dicebastion.com/memberships to keep your access.'}\n\n— The Dice Bastion Team`
  }
}

function getRenewalFailedEmail(membership, user, attemptNumber = 1) {
  const planName = PLAN_NAMES[membership.plan] || membership.plan
  const attemptsRemaining = 3 - attemptNumber
  const content = `
    <p>Hi ${user.name || 'there'},</p>
    <p>We attempted to automatically renew your <strong>${planName} Membership</strong>, but the payment was unsuccessful.</p>
    <div class="warning">
      <strong>⚠️ Important:</strong> Your membership expires on <strong>${formatDate(membership.end_date)}</strong>.
    </div>
    ${attemptsRemaining > 0 ? `
      <p>We will automatically retry ${attemptsRemaining} more time${attemptsRemaining > 1 ? 's' : ''} before your expiration date. However, to ensure uninterrupted access, please update your payment method now.</p>
    ` : ''}
    <p><strong>What to do next:</strong></p>
    <ul>
      <li><strong>Recommended:</strong> <a href="${addUtmParams('https://dicebastion.com/account', 'email', 'transactional', 'payment_failed')}">Visit your account page</a> to retry the payment or update your card details</li>
      <li>Or purchase a new membership at <a href="${addUtmParams('https://dicebastion.com/memberships', 'email', 'transactional', 'payment_failed')}">dicebastion.com/memberships</a></li>
      <li>Contact us if you need help: <a href="mailto:support@dicebastion.com">support@dicebastion.com</a></li>
    </ul>
    <p><strong>Common reasons for payment failure:</strong></p>
    <ul>
      <li>Card expired or was replaced</li>
      <li>Insufficient funds</li>
      <li>Card was reported lost/stolen</li>
      <li>Bank declined the charge</li>
    </ul>
    <p>Thank you for your understanding!</p>
    <p>— The Dice Bastion Team</p>
  `
  
  return {
    subject: `Action Required: Dice Bastion Membership Renewal Failed (Attempt ${attemptNumber}/3)`,
    html: createEmailTemplate({ headerTitle: '⚠️ Payment Failed', content, headerColor: '#f59e0b', headerGradient: 'linear-gradient(135deg, #fbbf24 0%, #f59e0b 100%)' }),
    text: `Hi ${user.name || 'there'},\n\nWe attempted to renew your ${planName} Membership, but the payment failed (attempt ${attemptNumber}/3).\n\nYour membership expires on ${formatDate(membership.end_date)}.\n\nPlease update your payment method at dicebastion.com/memberships to avoid interruption.\n\n— The Dice Bastion Team`
  }
}

function getRenewalFailedFinalEmail(membership, user) {
  const planName = PLAN_NAMES[membership.plan] || membership.plan
  const content = `
    <p>Hi ${user.name || 'there'},</p>
    <p>After 3 unsuccessful attempts to charge your payment method, we've <strong>disabled auto-renewal</strong> for your ${planName} Membership.</p>
    <div class="alert">
      <strong>⚠️ Your membership expires on ${formatDate(membership.end_date)}</strong>
      <p style="margin: 8px 0 0 0;">It will not automatically renew.</p>
    </div>
    <p><strong>What to do now:</strong></p>
    <ul>
      <li><strong>Option 1:</strong> <a href="${addUtmParams('https://dicebastion.com/account', 'email', 'transactional', 'auto_renewal_disabled')}">Update your card and re-enable auto-renewal</a> from your account page</li>
      <li><strong>Option 2:</strong> Purchase a new membership at <a href="${addUtmParams('https://dicebastion.com/memberships', 'email', 'transactional', 'auto_renewal_disabled')}">dicebastion.com/memberships</a></li>
      <li><strong>Need help?</strong> Email us at <a href="mailto:support@dicebastion.com">support@dicebastion.com</a></li>
    </ul>
    <p>We'd love to keep you as a member! If you're experiencing payment issues, please reach out and we'll help resolve them.</p>
    <p>— The Dice Bastion Team</p>
  `
  
  return {
    subject: `Urgent: Dice Bastion Membership Auto-Renewal Disabled`,
    html: createEmailTemplate({ headerTitle: '⚠️ Auto-Renewal Disabled', content, headerColor: '#dc2626', headerGradient: 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)' }),
    text: `Hi ${user.name || 'there'},\n\nAfter 3 unsuccessful payment attempts, we've disabled auto-renewal for your ${planName} Membership.\n\nYour membership expires on ${formatDate(membership.end_date)} and will NOT automatically renew.\n\nTo continue your membership, purchase a new one at dicebastion.com/memberships or contact us to re-enable auto-renewal.\n\n— The Dice Bastion Team`
  }
}

function getExpiredPaymentMethodEmail(membership, user) {
  const planName = PLAN_NAMES[membership.plan] || membership.plan
  const content = `
    <p>Hi ${user.name || 'there'},</p>
    <p>We attempted to renew your ${planName} Membership, but <strong>your saved payment method is no longer valid</strong>.</p>
    <p>This could happen if your card:</p>
    <ul>
      <li>Has expired</li>
      <li>Was cancelled or replaced by your bank</li>
      <li>Has insufficient funds</li>
    </ul>
    <div class="warning">
      <strong>⚠️ Auto-renewal has been disabled</strong>
      <p style="margin: 8px 0 0 0;">Your membership will expire on <strong>${formatDate(membership.end_date)}</strong> unless you take action.</p>
    </div>
    <p><strong>To continue your membership:</strong></p>
    <ol>
      <li><a href="${addUtmParams('https://dicebastion.com/account', 'email', 'transactional', 'payment_method_expired')}">Go to your account page</a> to update your card and re-enable auto-renewal</li>
      <li>Or purchase a new membership at <a href="${addUtmParams('https://dicebastion.com/memberships', 'email', 'transactional', 'payment_method_expired')}">dicebastion.com/memberships</a></li>
    </ol>
    <p><strong>Need help?</strong> Contact us at <a href="mailto:support@dicebastion.com">support@dicebastion.com</a></p>
    <p>We'd love to keep you as a member!</p>
    <p>— The Dice Bastion Team</p>
  `
  
  return {
    subject: `Action Required: Update Your Payment Method - Dice Bastion`,
    html: createEmailTemplate({ headerTitle: '💳 Update Payment Method', content }),
    text: `Hi ${user.name || 'there'},\n\nWe couldn't renew your ${planName} Membership because your saved payment method is no longer valid.\n\nAuto-renewal has been disabled. Your membership expires on ${formatDate(membership.end_date)}.\n\nTo continue: Visit dicebastion.com/memberships and purchase a new membership with your updated payment details.\n\nNeed help? Email support@dicebastion.com\n\n— The Dice Bastion Team`
  }
}

// ============================================================================
// FREE TRIAL EMAIL TEMPLATES
// ============================================================================

function getFreeTrialWelcomeEmail(membership, user, service) {
  const planName = PLAN_NAMES[membership.plan] || membership.plan
  const chargeDate = formatDate(membership.trial_end_date)
  const amount = formatPrice(service.amount, service.currency || 'GBP')
  const content = `
    <p>Hi ${user.name || 'there'},</p>
    <p>Welcome to Dice Bastion! Your <strong>1-month free trial</strong> of the <strong>${planName} Membership</strong> has started.</p>
    <div class="success">
      <strong>Your trial details:</strong>
      <ul style="margin: 10px 0;">
        <li><strong>Plan:</strong> ${planName}</li>
        <li><strong>Trial ends:</strong> ${chargeDate}</li>
        <li><strong>First charge:</strong> ${amount} on ${chargeDate}</li>
        <li><strong>Auto-Renewal:</strong> Enabled</li>
      </ul>
    </div>
    <p>Your card has been saved but <strong>you will not be charged during the trial</strong>. We'll send you a reminder 2 days before your trial ends.</p>
    <p>After the trial, your ${planName} membership will renew automatically so you never lose access. You can cancel anytime from your <a href="${addUtmParams('https://dicebastion.com/account', 'email', 'transactional', 'free_trial_welcome')}">account page</a>.</p>
    <div class="success">
      <strong>Member Benefits:</strong>
      <ul style="margin: 10px 0;">
        <li>Free access to table bookings</li>
        <li>Support our events and community</li>
        <li>Discounted event tickets</li>
        <li>And much more!</li>
      </ul>
    </div>
    <p>See you at the club!</p>
    <p>— The Dice Bastion Team</p>
  `
  return {
    subject: `Your Dice Bastion Free Trial Has Started!`,
    html: createEmailTemplate({
      headerTitle: 'Welcome to Your Free Trial! 🎉',
      content,
      headerColor: '#10b981',
      headerGradient: 'linear-gradient(135deg, #10b981 0%, #059669 100%)'
    }),
    text: `Hi ${user.name || 'there'},\n\nYour 1-month free trial of the ${planName} Membership has started!\n\nYour card will not be charged during the trial. Your first charge of ${amount} will be on ${chargeDate}.\n\nWe'll send you a reminder 2 days before. You can cancel anytime at dicebastion.com/account.\n\nSee you at the club!\n— The Dice Bastion Team`
  }
}

function getFreeTrialEndingEmail(membership, user, daysUntil) {
  const planName = PLAN_NAMES[membership.plan] || membership.plan
  const chargeDate = formatDate(membership.trial_end_date || membership.end_date)
  const amount = formatPrice(membership.amount, membership.currency || 'GBP')
  const content = `
    <p>Hi ${user.name || 'there'},</p>
    <p>Your <strong>free trial</strong> of the <strong>${planName} Membership</strong> ends in <strong>${daysUntil} day${daysUntil !== 1 ? 's' : ''}</strong>.</p>
    <div class="warning">
      <strong>What happens next:</strong>
      <p style="margin: 8px 0 0 0;">On <strong>${chargeDate}</strong>, your saved card${membership.payment_instrument_last_4 ? ` ending in ${membership.payment_instrument_last_4}` : ''} will be charged <strong>${amount}</strong> for your ${planName} membership. Your membership will then renew automatically.</p>
    </div>
    <p><strong>Want to make changes?</strong></p>
    <ul>
      <li>To cancel before you're charged, visit your <a href="${addUtmParams('https://dicebastion.com/account', 'email', 'transactional', 'free_trial_ending')}">account page</a> and disable auto-renewal</li>
      <li>To change your plan or payment method, visit <a href="${addUtmParams('https://dicebastion.com/memberships', 'email', 'transactional', 'free_trial_ending')}">dicebastion.com/memberships</a></li>
    </ul>
    <p>We hope you've enjoyed your trial! If you have any questions, reach us at <a href="mailto:support@dicebastion.com">support@dicebastion.com</a>.</p>
    <p>— The Dice Bastion Team</p>
  `
  return {
    subject: `Your Dice Bastion Free Trial Ends in ${daysUntil} Day${daysUntil !== 1 ? 's' : ''}`,
    html: createEmailTemplate({
      headerTitle: 'Your Free Trial is Ending Soon',
      content,
      headerColor: '#f59e0b',
      headerGradient: 'linear-gradient(135deg, #fbbf24 0%, #f59e0b 100%)'
    }),
    text: `Hi ${user.name || 'there'},\n\nYour free trial of the ${planName} Membership ends in ${daysUntil} day${daysUntil !== 1 ? 's' : ''}.\n\nOn ${chargeDate}, your card will be charged ${amount} for your ${planName} membership.\n\nTo cancel before you're charged, visit dicebastion.com/account and disable auto-renewal.\n\nQuestions? Contact support@dicebastion.com\n\n— The Dice Bastion Team`
  }
}

function getFreeTrialChargedEmail(membership, user, newEndDate) {
  const planName = PLAN_NAMES[membership.plan] || membership.plan
  const amount = formatPrice(membership.amount, membership.currency || 'GBP')
  const content = `
    <p>Hi ${user.name || 'there'},</p>
    <p>Your free trial has ended, and your <strong>${planName} Membership</strong> is now fully active!</p>
    <div class="success">
      <strong>Your membership details:</strong>
      <ul style="margin: 10px 0;">
        <li><strong>Plan:</strong> ${planName}</li>
        <li><strong>Amount charged:</strong> ${amount}</li>
        <li><strong>Valid until:</strong> ${formatDate(newEndDate)}</li>
        <li><strong>Auto-Renewal:</strong> Enabled</li>
      </ul>
    </div>
    <p>Your membership will automatically renew before expiration. You can manage this at any time from your <a href="${addUtmParams('https://dicebastion.com/account', 'email', 'transactional', 'free_trial_charged')}">account page</a>.</p>
    <p>Thank you for being a valued member!</p>
    <p>— The Dice Bastion Team</p>
  `
  return {
    subject: `Your Dice Bastion ${planName} Membership is Now Active!`,
    html: createEmailTemplate({
      headerTitle: `${planName} Membership Active! 🎉`,
      content,
      headerColor: '#10b981',
      headerGradient: 'linear-gradient(135deg, #10b981 0%, #059669 100%)'
    }),
    text: `Hi ${user.name || 'there'},\n\nYour free trial has ended and your ${planName} Membership is now fully active!\n\nAmount charged: ${amount}\nValid until: ${formatDate(newEndDate)}\nAuto-Renewal: Enabled\n\nManage your membership at dicebastion.com/account.\n\nThank you!\n— The Dice Bastion Team`
  }
}

function getPasswordResetEmail(userName, resetLink) {
  const content = `
    <p>Hi ${userName},</p>
    <p>We received a request to reset your password for your Dice Bastion account.</p>
    <p>Click the button below to choose a new password:</p>
    <div style="text-align: center;">
      <a href="${resetLink}" class="button">Reset Password</a>
    </div>
    <p class="link-text">Or copy and paste this link into your browser:<br>${resetLink}</p>
    <div class="warning">
      <strong>⏰ This link will expire in 1 hour</strong> for security reasons.
    </div>
    <p><strong>Didn't request a password reset?</strong><br>
    If you didn't request this, you can safely ignore this email. Your password will not be changed.</p>
  `
  
  return createEmailTemplate({ headerTitle: '🔑 Reset Your Password', content })
}

// Account creation invitation email (sent after event purchase/registration)
function getAccountCreationInviteEmail(userName, userEmail, setupLink) {
  const content = `
    <p>Hi ${userName},</p>
    <p>Thanks for registering for our event! We'd love to make your experience even better by creating a Dice Bastion account for you.</p>
    <div class="highlight">
      <strong>✨ With a Dice Bastion account, you can:</strong>
      <ul style="margin: 10px 0;">
        <li>View all your event registrations in one place</li>
        <li>Access exclusive member benefits and discounts</li>
        <li>Manage your profile and preferences</li>
        <li>Get early access to new events</li>
      </ul>
    </div>
    <p><strong>Create your account in seconds:</strong></p>
    <p>Just click the button below and choose a password for your account (${userEmail}).</p>
    <div style="text-align: center;">
      <a href="${setupLink}" class="button">Create My Account</a>
    </div>
    <p class="link-text">Or copy and paste this link into your browser:<br>${setupLink}</p>
    <p style="color: #6b7280; font-size: 14px; margin-top: 30px;">
      <strong>Not interested?</strong> No worries! You can still attend the event. This is completely optional.
    </p>
  `
  
  return createEmailTemplate({ headerTitle: '🎉 One More Step!', content })
}

// Generate .ics calendar file content with Gibraltar timezone (Europe/Gibraltar)
function generateIcsCalendar(event) {
  const eventDateTime = new Date(event.event_datetime)
  
  // Format datetime for ICS with timezone (YYYYMMDDTHHMMSS)
  // Gibraltar uses Europe/Gibraltar timezone (CET/CEST)
  const formatIcsDateWithTz = (date) => {
    const year = date.getUTCFullYear()
    const month = String(date.getUTCMonth() + 1).padStart(2, '0')
    const day = String(date.getUTCDate()).padStart(2, '0')
    const hours = String(date.getUTCHours()).padStart(2, '0')
    const minutes = String(date.getUTCMinutes()).padStart(2, '0')
    const seconds = String(date.getUTCSeconds()).padStart(2, '0')
    return `${year}${month}${day}T${hours}${minutes}${seconds}`
  }
  
  // Assume event is 2 hours long if no end time specified
  const endDateTime = new Date(eventDateTime.getTime() + (2 * 60 * 60 * 1000))
  
  const location = event.location || 'Gibraltar Warhammer Club, Gibraltar'
  const description = event.description ? event.description.replace(/\n/g, '\\n').replace(/,/g, '\\,') : `Join us for ${event.event_name}`
  
  // Include timezone information in the calendar
  return `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Dice Bastion//Events Calendar//EN
CALSCALE:GREGORIAN
METHOD:PUBLISH
BEGIN:VTIMEZONE
TZID:Europe/Gibraltar
BEGIN:DAYLIGHT
TZOFFSETFROM:+0100
TZOFFSETTO:+0200
DTSTART:19700329T020000
RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU
TZNAME:CEST
END:DAYLIGHT
BEGIN:STANDARD
TZOFFSETFROM:+0200
TZOFFSETTO:+0100
DTSTART:19701025T030000
RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU
TZNAME:CET
END:STANDARD
END:VTIMEZONE
BEGIN:VEVENT
UID:event-${event.event_id}@dicebastion.com
DTSTAMP:${formatIcsDateWithTz(new Date())}Z
DTSTART;TZID=Europe/Gibraltar:${formatIcsDateWithTz(eventDateTime)}
DTEND;TZID=Europe/Gibraltar:${formatIcsDateWithTz(endDateTime)}
SUMMARY:${event.event_name}
DESCRIPTION:${description}
LOCATION:${location}
STATUS:CONFIRMED
SEQUENCE:0
END:VEVENT
END:VCALENDAR`
}

function getTicketConfirmationEmail(event, user, transaction) {
  const eventDateTime = new Date(event.event_datetime)
  const eventDate = eventDateTime.toLocaleDateString('en-GB', { 
    weekday: 'long', 
    year: 'numeric', 
    month: 'long', 
    day: 'numeric' 
  })
  const eventTime = eventDateTime.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  const amount = transaction.amount || '0.00'
  const currency = transaction.currency || 'GBP'
  const sym = currency === 'GBP' ? '£' : currency === 'EUR' ? '€' : '$'
  const isFree = !transaction.order_ref || amount === '0.00'
  
  // Generate calendar attachment (UTF-8 bytes → base64 without btoa Latin1 restrictions)
  const icsContent = generateIcsCalendar(event)
  const icsBytes = new TextEncoder().encode(icsContent)
  const icsBase64 = base64EncodeBytes(icsBytes)
  
  if (isFree) {
    // Free event registration email
    const content = `
      <p>Hi ${user.name || 'there'},</p>
      <p>Thank you for registering for <strong>${event.event_name}</strong>!</p>
      
      <h3>Event Details:</h3>
      <ul>
        <li><strong>Event:</strong> ${event.event_name}</li>
        <li><strong>Date:</strong> ${eventDate}</li>
        <li><strong>Time:</strong> ${eventTime}</li>
        <li><strong>Location:</strong> ${event.location ? event.location : '<a href="https://www.google.com/maps/place/Gibraltar+Warhammer+Club/data=!4m2!3m1!1s0x0:0x6942154652d2cbe?sa=X&ved=1t:2428&ictx=111">Gibraltar Warhammer Club</a>'}</li>
        ${event.description ? `<li><strong>Description:</strong> ${event.description}</li>` : ''}
      </ul>
      
      ${event.additional_info ? `<div class="highlight"><strong>📌 Important Information:</strong><p style="margin: 8px 0 0 0;">${event.additional_info}</p></div>` : ''}
      
      <p>We've attached a calendar invite for your convenience. See you there!</p>
      <p>— The Dice Bastion Team</p>
    `
    
    return {
      subject: `Registration Confirmed: ${event.event_name}`,
      html: createEmailTemplate({ 
        headerTitle: `You're Registered! 🎉`, 
        content,
        headerColor: '#10b981',
        headerGradient: 'linear-gradient(135deg, #10b981 0%, #059669 100%)'
      }),
      text: `You're Registered!

Hi ${user.name || 'there'},

Thank you for registering for ${event.event_name}!

EVENT DETAILS:
- Event: ${event.event_name}
- Date: ${eventDate}
- Time: ${eventTime}
- Location: ${event.location || 'Gibraltar Warhammer Club'}
${event.description ? `- Description: ${event.description}` : ''}

${event.additional_info ? `Important Information: ${event.additional_info}` : ''}

See you there!

— The Dice Bastion Team`,
      attachments: [{
        filename: `${event.event_name.replace(/[^a-z0-9]/gi, '_')}.ics`,
        content: icsBase64,
        encoding: 'base64',
        contentType: 'text/calendar'
      }]
    }
  }
  
  // Paid event ticket confirmation email
  const content = `
    <p>Hi ${user.name || 'there'},</p>
    <p>Thank you for purchasing a ticket to <strong>${event.event_name}</strong>!</p>
    
    <h3>Event Details:</h3>
    <ul>
      <li><strong>Event:</strong> ${event.event_name}</li>
      <li><strong>Date:</strong> ${eventDate}</li>
      <li><strong>Time:</strong> ${eventTime}</li>
      <li><strong>Location:</strong> ${event.location ? event.location : '<a href="https://www.google.com/maps/place/Gibraltar+Warhammer+Club/data=!4m2!3m1!1s0x0:0x6942154652d2cbe?sa=X&ved=1t:2428&ictx=111">Gibraltar Warhammer Club</a>'}</li>
      ${event.description ? `<li><strong>Description:</strong> ${event.description}</li>` : ''}
    </ul>
    
    <h3>Payment Details:</h3>
    <ul>
      <li><strong>Amount Paid:</strong> ${formatPrice(amount, currency)}</li>
      <li><strong>Order Reference:</strong> ${transaction.order_ref}</li>
    </ul>
    
    <div class="success">
      <strong>✓ Payment Confirmed</strong>
      <p style="margin: 8px 0 0 0;">Please bring this email or show your order reference at the event check-in.</p>
    </div>
    
    ${event.additional_info ? `<div class="highlight"><strong>📌 Important Information:</strong><p style="margin: 8px 0 0 0;">${event.additional_info}</p></div>` : ''}
    
    <p>We've attached a calendar invite for your convenience. Looking forward to seeing you there!</p>
    <p>— The Dice Bastion Team</p>
  `
  
  return {
    subject: `Ticket Confirmed: ${event.event_name}`,
    html: createEmailTemplate({ 
      headerTitle: 'Ticket Confirmed! 🎟️', 
      content,
      headerColor: '#10b981',
      headerGradient: 'linear-gradient(135deg, #10b981 0%, #059669 100%)'
    }),
    text: `Your Ticket is Confirmed!

Hi ${user.name || 'there'},

Thank you for purchasing a ticket to ${event.event_name}!

EVENT DETAILS:
- Event: ${event.event_name}
- Date: ${eventDate}
- Time: ${eventTime}
- Location: ${event.location || 'Gibraltar Warhammer Club'}
${event.description ? `- Description: ${event.description}` : ''}

PAYMENT DETAILS:
- Amount Paid: ${formatPrice(amount, currency)}
- Order Reference: ${transaction.order_ref}

Please bring this email or show your order reference at the event check-in.

${event.additional_info ? `Important Information: ${event.additional_info}` : ''}

Looking forward to seeing you there!

— The Dice Bastion Team`,
    attachments: [{
      filename: `${event.event_name.replace(/[^a-z0-9]/gi, '_')}.ics`,
      content: icsBase64,
      encoding: 'base64',
      contentType: 'text/calendar'
    }]
  }
}

function getWelcomeEmail(membership, user, autoRenew) {
  const planName = PLAN_NAMES[membership.plan] || membership.plan
  const content = `
    <p>Hi ${user.name || 'there'},</p>
    <p>Thank you for becoming a <strong>${planName} Member</strong>!</p>
    <ul>
      <li><strong>Plan:</strong> ${planName}</li>
      <li><strong>Valid Until:</strong> ${formatDate(membership.end_date)}</li>
      <li><strong>Auto-Renewal:</strong> ${autoRenew ? 'Enabled ✓' : 'Disabled'}</li>
    </ul>
    ${autoRenew ? '<p>Your membership will automatically renew before expiration. You can manage this at any time from your <a href="' + addUtmParams('https://dicebastion.com/account', 'email', 'transactional', 'welcome') + '">account page</a>.</p>' : '<p>Remember to renew your membership before it expires to continue enjoying member benefits!</p>'}
    <div class="success">
      <strong>🎲 Member Benefits:</strong>
      <ul style="margin: 10px 0;">
        <li>Discounted event tickets</li>
        <li>Priority booking for tournaments</li>
        <li>Exclusive member events</li>
        <li>And much more!</li>
      </ul>
    </div>
    <p>See you at the club!</p>
    <p>— The Dice Bastion Team</p>
  `
  
  return {
    subject: `Welcome to Dice Bastion ${planName} Membership!`,
    html: createEmailTemplate({ 
      headerTitle: `Welcome to ${planName} Membership! 🎉`, 
      content,
      headerColor: '#10b981',
      headerGradient: 'linear-gradient(135deg, #10b981 0%, #059669 100%)'
    })
  }
}

/**
 * Plan change confirmation email.
 * Sent when an active member switches plan (e.g. quarterly to annual). The plan
 * switches immediately; the new plan price is charged on the expiry date.
 */
function getPlanChangeEmail({ plan, previousPlan, user, chargeDate, amount, currency }) {
  const newPlanName = PLAN_NAMES[plan] || plan
  const previousPlanName = PLAN_NAMES[previousPlan] || previousPlan
  const content = `
    <p>Hi ${user.name || 'there'},</p>
    <p>You've changed your membership plan from <strong>${previousPlanName}</strong> to <strong>${newPlanName}</strong>.</p>
    <ul>
      <li><strong>New Plan:</strong> ${newPlanName}</li>
      <li><strong>Plan Changes On:</strong> ${formatDate(chargeDate)}</li>
      <li><strong>Card Charged On:</strong> ${formatDate(chargeDate)}${amount ? ` (${formatPrice(amount, currency)})` : ''}</li>
      <li><strong>Auto-Renewal:</strong> Enabled</li>
    </ul>
    <p>You will not be charged today. Your new plan takes effect when your current membership ends, and your card will be charged the ${newPlanName} price on that date.</p>
    <p>You can manage auto-renewal at any time from your <a href="${addUtmParams('https://dicebastion.com/account', 'email', 'transactional', 'plan_change')}">account page</a>.</p>
    <p>See you at the club!</p>
    <p>— The Dice Bastion Team</p>
  `

  return {
    subject: `Your Dice Bastion membership changes to ${newPlanName} on ${formatDate(chargeDate)}`,
    html: createEmailTemplate({
      headerTitle: `You're moving to the ${newPlanName} plan`,
      content,
      headerColor: '#2563eb',
      headerGradient: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)'
    })
  }
}

/**
 * Send the plan change confirmation email without blocking the HTTP response.
 */
async function sendPlanChangeEmail(env, { membershipId, userId, plan, previousPlan, chargeDate, amount, currency }) {
  try {
    const user = await env.DB.prepare('SELECT * FROM users WHERE user_id = ?').bind(userId).first()
    if (!user) return
    const emailContent = getPlanChangeEmail({ plan, previousPlan, user, chargeDate, amount, currency })
    await sendEmail(env, {
      to: user.email,
      ...emailContent,
      emailType: 'membership_plan_change',
      relatedId: membershipId,
      relatedType: 'membership',
      metadata: { previous_plan: previousPlan, new_plan: plan, charge_date: chargeDate }
    })
  } catch (emailError) {
    console.error('[plan-change-email] Failed to send plan change email:', emailError)
  }
}

// ============================================================================
// GENERAL USER LOGIN/LOGOUT ENDPOINTS (for all users)
// ============================================================================

// Public registration endpoint - creates new users or completes setup for users without passwords
app.post('/register', async c => {
  try {
    console.log('[User Register] Request received')
    const { email, name, password } = await c.req.json()
    console.log('[User Register] Email:', email, '| Name:', name)
    
    if (!email || !name || !password) {
      console.log('[User Register] Missing required fields')
      return c.json({ error: 'email_name_and_password_required' }, 400)
    }
    
    if (password.length < 8) {
      console.log('[User Register] Password too short')
      return c.json({ error: 'password_too_short', message: 'Password must be at least 8 characters' }, 400)
    }
    
    // Check if user already exists
    console.log('[User Register] Checking if user exists...')
    const existingUser = await c.env.DB.prepare(`
      SELECT user_id, email, name, password_hash, is_active
      FROM users
      WHERE LOWER(email) = LOWER(?)
    `).bind(email).first()
    
    const now = new Date().toISOString()
    let userId

    if (existingUser) {
      if (existingUser.password_hash) {
        // Full account already exists — user must log in or reset password
        console.log('[User Register] User already exists with password')
        return c.json({ 
          error: 'user_already_exists', 
          message: 'An account with this email already exists. Please login instead.' 
        }, 409)
      }

      // Stub account created by a checkout (no password) — complete the registration
      console.log('[User Register] Completing stub account for user', existingUser.user_id)
      const passwordHash = await bcrypt.hash(password, 10)
      await c.env.DB.prepare(`
        UPDATE users SET password_hash = ?, name = ?, is_active = 1, updated_at = ? WHERE user_id = ?
      `).bind(passwordHash, name, now, existingUser.user_id).run()
      userId = existingUser.user_id
    } else {
      // Brand new user
      console.log('[User Register] Creating new user')
      const passwordHash = await bcrypt.hash(password, 10)
      const result = await c.env.DB.prepare(`
        INSERT INTO users (email, name, password_hash, is_admin, is_active, created_at, updated_at)
        VALUES (?, ?, ?, 0, 1, ?, ?)
      `).bind(email, name, passwordHash, now, now).run()
      userId = result.meta.last_row_id
    }
    
    // Create session for auto-login
    const sessionToken = crypto.randomUUID()
    const sessionNow = new Date()
    const expiresAt = new Date(sessionNow.getTime() + 7 * 24 * 60 * 60 * 1000) // 7 days
    
    await c.env.DB.prepare(`
      INSERT INTO user_sessions (user_id, session_token, created_at, expires_at, last_activity)
      VALUES (?, ?, ?, ?, ?)
    `).bind(
      userId,
      sessionToken,
      toIso(sessionNow),
      toIso(expiresAt),
      toIso(sessionNow)
    ).run()
    
    console.log('[User Register] New user created, session created')
    setSessionCookie(c, sessionToken)
    return c.json({
      success: true,
      session_token: sessionToken,
      user: {
        id: userId,
        email: email,
        name: name,
        is_admin: false
      }
    })
  } catch (error) {
    console.error('[User Register] ERROR:', error)
    console.error('[User Register] Stack:', error.stack)
    return c.json({ error: 'internal_error', message: error.message }, 500)
  }
})

// General login endpoint - works for both admin and non-admin users
app.post('/login', async c => {
  try {
    console.log('[User Login] Request received')
    const { email, password } = await c.req.json()
    console.log('[User Login] Email:', email)
    
    if (!email || !password) {
      console.log('[User Login] Missing email or password')
      return c.json({ error: 'email_and_password_required' }, 400)
    }
    
    // Find user by email (any active user, not just admins)
    console.log('[User Login] Querying database for user...')
    const user = await c.env.DB.prepare(`
      SELECT user_id, email, password_hash, name, is_admin, is_active
      FROM users
      WHERE email = ? AND is_active = 1
    `).bind(email).first()
    
    if (!user) {
      console.log('[User Login] User not found or inactive')
      return c.json({ error: 'invalid_credentials' }, 401)
    }
    
    console.log('[User Login] User found:', user.email, '| Admin:', user.is_admin === 1)
    
    // Verify password
    console.log('[User Login] Verifying password...')
    const passwordMatch = await bcrypt.compare(password, user.password_hash)
    if (!passwordMatch) {
      console.log('[User Login] Password mismatch')
      return c.json({ error: 'invalid_credentials' }, 401)
    }
    
    console.log('[User Login] Password verified')
    
    // Create session token
    const sessionToken = crypto.randomUUID()
    const now = new Date()
    const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000) // 7 days
    
    console.log('[User Login] Storing session...')
    // Store session
    await c.env.DB.prepare(`
      INSERT INTO user_sessions (user_id, session_token, created_at, expires_at, last_activity)
      VALUES (?, ?, ?, ?, ?)
    `).bind(
      user.user_id,
      sessionToken,
      toIso(now),
      toIso(expiresAt),
      toIso(now)
    ).run()
    
    console.log('[User Login] Success! Session created for', user.email)
    setSessionCookie(c, sessionToken)
    return c.json({
      success: true,
      session_token: sessionToken,
      user: {
        id: user.user_id,
        email: user.email,
        name: user.name,
        is_admin: user.is_admin === 1
      }
    })
  } catch (error) {
    console.error('[User Login] ERROR:', error)
    console.error('[User Login] Stack:', error.stack)
    return c.json({ error: 'internal_error', message: error.message }, 500)
  }
})

// Password reset request endpoint
app.post('/password-reset/request', async c => {
  try {
    console.log('[Password Reset] Request received')
    const { email } = await c.req.json()
    
    if (!email) {
      return c.json({ error: 'email_required' }, 400)
    }
    
    console.log('[Password Reset] Email:', email)
      // Find user by email
    const user = await c.env.DB.prepare(`
      SELECT user_id, email, name
      FROM users
      WHERE email = ? AND is_active = 1
    `).bind(email).first()
      // Always return success for security (don't reveal if user exists)
    // But only send email if user actually exists
    if (user) {
      console.log('[Password Reset] User found, generating reset token')
      
      // Generate a secure reset token
      const resetToken = crypto.randomUUID() + '-' + crypto.randomUUID()
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000) // 1 hour expiry
      
      // Store the reset token in password_reset_tokens table
      await c.env.DB.prepare(`
        INSERT INTO password_reset_tokens (user_id, token, expires_at, used, created_at)
        VALUES (?, ?, ?, 0, ?)
      `).bind(user.user_id, resetToken, expiresAt.toISOString(), new Date().toISOString()).run()
      
      // Generate reset link
      const resetLink = `https://dicebastion.com/reset-password?token=${resetToken}`
      
      // Send password reset email
      const emailHtml = getPasswordResetEmail(user.name || user.email, resetLink)
      
      await sendEmail(c.env, {
        to: user.email,
        subject: 'Reset Your Dice Bastion Password',
        html: emailHtml,
        emailType: 'password_reset',
        relatedId: user.user_id,
        relatedType: 'user'
      })
      
      console.log('[Password Reset] Reset email sent to', user.email)
    } else {
      console.log('[Password Reset] User not found, but returning success for security')
    }
    
    return c.json({ success: true })
  } catch (error) {
    console.error('[Password Reset] ERROR:', error)
    return c.json({ error: 'internal_error' }, 500)
  }
})

// Password reset confirmation endpoint
app.post('/password-reset/confirm', async c => {
  try {
    console.log('[Password Reset Confirm] Request received')
    const { token, newPassword } = await c.req.json()
    
    if (!token || !newPassword) {
      return c.json({ error: 'token_and_password_required' }, 400)
    }
    
    if (newPassword.length < 8) {
      return c.json({ error: 'password_too_short' }, 400)
    }
    
    console.log('[Password Reset Confirm] Validating token')
    
    // Find valid reset token
    const resetRecord = await c.env.DB.prepare(`
      SELECT prt.id, prt.user_id, prt.expires_at, prt.used, u.email
      FROM password_reset_tokens prt
      JOIN users u ON prt.user_id = u.user_id
      WHERE prt.token = ? AND prt.used = 0
    `).bind(token).first()
    
    if (!resetRecord) {
      console.log('[Password Reset Confirm] Invalid or already used token')
      return c.json({ error: 'invalid_token' }, 404)
    }
    
    // Check if token has expired
    const expiresAt = new Date(resetRecord.expires_at)
    if (expiresAt < new Date()) {
      console.log('[Password Reset Confirm] Token has expired')
      return c.json({ error: 'token_expired' }, 400)
    }
    
    console.log('[Password Reset Confirm] Token valid, hashing new password')
    
    // Hash the new password
    const passwordHash = await bcrypt.hash(newPassword, 10)
    
    // Update user's password
    await c.env.DB.prepare(`
      UPDATE users
      SET password_hash = ?, updated_at = ?
      WHERE user_id = ?
    `).bind(passwordHash, new Date().toISOString(), resetRecord.user_id).run()
    
    // Mark token as used
    await c.env.DB.prepare(`
      UPDATE password_reset_tokens
      SET used = 1
      WHERE id = ?
    `).bind(resetRecord.id).run()
    
    // Invalidate all existing sessions for this user (for security)
    await c.env.DB.prepare(`
      DELETE FROM user_sessions WHERE user_id = ?
    `).bind(resetRecord.user_id).run()
    
    console.log('[Password Reset Confirm] Password reset successful for', resetRecord.email)
    
    return c.json({ success: true })
  } catch (error) {
    console.error('[Password Reset Confirm] ERROR:', error)
    return c.json({ error: 'internal_error' }, 500)
  }
})

// ============================================================================
// ACCOUNT SETUP AFTER EVENT REGISTRATION (for users without passwords)
// ============================================================================

// Check if user needs account setup (called after event registration/purchase)
app.get('/account-setup/check', async c => {
  try {
    const email = c.req.query('email')
    
    if (!email) {
      return c.json({ error: 'email_required' }, 400)
    }
    
    // Find user by email
    const user = await c.env.DB.prepare(`
      SELECT user_id, email, name
      FROM users
      WHERE email = ? AND is_active = 1
    `).bind(email).first()
    
    if (!user) {
      return c.json({ needsSetup: false, reason: 'user_not_found' })
    }
    
    // All users now have passwords - no setup needed via this flow
    return c.json({ 
      needsSetup: false,
      email: user.email,
      name: user.name
    })
  } catch (error) {
    console.error('[Account Setup Check] ERROR:', error)
    return c.json({ error: 'internal_error' }, 500)
  }
})

// Request account setup (generates token and sends email)
app.post('/account-setup/request', async c => {
  try {
    const { email, source } = await c.req.json()

    if (!email) {
      return c.json({ error: 'email_required' }, 400)
    }

    const user = await findIdentityByEmail(c.env.DB, email)
    if (!user || user.password_hash) {
      return c.json({ success: true })
    }

    const resetToken = crypto.randomUUID() + '-' + crypto.randomUUID()
    const tokenExpiry = toIso(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000))
    await c.env.DB.prepare(`
      INSERT INTO password_reset_tokens (user_id, token, expires_at, used, email_sent, source, created_at)
      VALUES (?, ?, ?, 0, 1, ?, ?)
    `).bind(user.user_id || user.id, resetToken, tokenExpiry, source || 'modal', toIso(new Date())).run()

    return c.json({ success: true, token: resetToken })
  } catch (error) {
    console.error('[Account Setup Request] ERROR:', error)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.post('/account-setup/complete', async c => {
  try {
    const { token, password, consent_essential, consent_marketing } = await c.req.json()

    if (!token || !password) {
      return c.json({ error: 'missing_fields' }, 400)
    }
    if (password.length < 8) {
      return c.json({ error: 'password_too_short', message: 'Password must be at least 8 characters' }, 400)
    }

    const resetRecord = await c.env.DB.prepare(`
      SELECT prt.id, prt.user_id, prt.expires_at, prt.used, u.email, u.password_hash
      FROM password_reset_tokens prt
      JOIN users u ON prt.user_id = u.user_id
      WHERE prt.token = ? AND prt.used = 0
    `).bind(token).first()

    if (!resetRecord) {
      return c.json({ error: 'invalid_token', message: 'This setup link is invalid or has already been used.' }, 400)
    }

    if (new Date(resetRecord.expires_at) < new Date()) {
      return c.json({ error: 'token_expired', message: 'This setup link has expired. Please request a new one.' }, 400)
    }

    if (resetRecord.password_hash) {
      return c.json({ error: 'account_exists', message: 'This account already has a password. Please log in instead.' }, 400)
    }

    const passwordHash = await bcrypt.hash(password, 10)
    await c.env.DB.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE user_id = ?')
      .bind(passwordHash, toIso(new Date()), resetRecord.user_id).run()

    await c.env.DB.prepare('UPDATE password_reset_tokens SET used = 1 WHERE id = ?')
      .bind(resetRecord.id).run()

    if (consent_marketing !== undefined) {
      await handleEmailPreferencesOptIn(c.env.DB, resetRecord.user_id, !!consent_marketing)
    }

    console.log(`[Account Setup Complete] Password set for user ${resetRecord.user_id}`)
    return c.json({ success: true })
  } catch (error) {
    console.error('[Account Setup Complete] ERROR:', error)
    return c.json({ error: 'internal_error' }, 500)
  }
})

// General logout endpoint - works for all users
app.post('/logout', async c => {
  try {
    const sessionToken = c.req.header('X-Session-Token')
    
    if (!sessionToken) {
      return c.json({ error: 'no_session_token' }, 400)
    }
    
    // Delete the session
    await c.env.DB.prepare(`
      DELETE FROM user_sessions WHERE session_token = ?
    `).bind(sessionToken).run()
    
    console.log('[Logout] Session invalidated')
    clearSessionCookie(c)
    return c.json({ success: true })
  } catch (error) {
    console.error('[Logout] ERROR:', error)
    return c.json({ error: 'internal_error' }, 500)  }
})

// Get user account information
app.get('/account/info', async c => {
  try {
    const sessionToken = c.req.header('X-Session-Token')
    
    if (!sessionToken) {
      return c.json({ error: 'no_session_token' }, 401)
    }
    
    // Get session and user
    const session = await c.env.DB.prepare(`
      SELECT us.*, u.user_id, u.email, u.name, u.is_admin, u.created_at as user_created_at,
             u.store_credit_pence
      FROM user_sessions us
      JOIN users u ON us.user_id = u.user_id
      WHERE us.session_token = ? AND us.expires_at > datetime('now')
    `).bind(sessionToken).first()
    
    if (!session) {
      return c.json({ error: 'invalid_session' }, 401)
    }
      const userId = session.user_id
    
    // Get active membership (based on status column, not date)
    const membership = await c.env.DB.prepare(`
      SELECT * FROM memberships 
      WHERE user_id = ? AND status = 'active'
      ORDER BY end_date DESC LIMIT 1
    `).bind(userId).first()
    
    // Get all memberships history
    const membershipsHistory = await c.env.DB.prepare(`
      SELECT * FROM memberships 
      WHERE user_id = ? 
      ORDER BY created_at DESC
      LIMIT 10
    `).bind(userId).all()
    
    // Get event tickets (paginated) — page sizes are server-side caps
    const TICKETS_PAGE_SIZE = 5
    const ORDERS_PAGE_SIZE = 10
    const ticketsPage = Math.max(1, parseInt(c.req.query('tickets_page'), 10) || 1)
    const ordersPage = Math.max(1, parseInt(c.req.query('orders_page'), 10) || 1)
    const ticketsTotalRow = await c.env.DB.prepare(
      'SELECT COUNT(*) AS n FROM tickets WHERE user_id = ?'
    ).bind(userId).first()
    const ticketsTotal = Number(ticketsTotalRow?.n) || 0
    const tickets = await c.env.DB.prepare(`
      SELECT t.*, e.event_name, e.event_datetime, e.location, e.slug
      FROM tickets t
      JOIN events e ON t.event_id = e.event_id
      WHERE t.user_id = ?
      ORDER BY e.event_datetime DESC
      LIMIT ? OFFSET ?
    `).bind(userId, TICKETS_PAGE_SIZE, (ticketsPage - 1) * TICKETS_PAGE_SIZE).all()

    // Get shop orders (paginated, 10 per page) with their product lines.
    // Guest checkouts store user_id NULL, so link via the users email join:
    // an order belongs to this account when it carries the user_id directly
    // or its email matches the account email while unlinked.
    const ordersTotalRow = await c.env.DB.prepare(`
      SELECT COUNT(*) AS n FROM orders o
      JOIN users u ON LOWER(u.email) = LOWER(o.email)
      WHERE u.user_id = ? AND (o.user_id = ? OR o.user_id IS NULL)
    `).bind(userId, userId).first()
    const ordersTotal = Number(ordersTotalRow?.n) || 0
    const orders = await c.env.DB.prepare(`
      SELECT o.* FROM orders o
      JOIN users u ON LOWER(u.email) = LOWER(o.email)
      WHERE u.user_id = ? AND (o.user_id = ? OR o.user_id IS NULL)
      ORDER BY o.created_at DESC
      LIMIT ? OFFSET ?
    `).bind(userId, userId, ORDERS_PAGE_SIZE, (ordersPage - 1) * ORDERS_PAGE_SIZE).all()
    const orderRows = orders.results || []
    const itemsByOrder = new Map()
    if (orderRows.length) {
      const orderItemRows = await c.env.DB.prepare(`
        SELECT oi.order_id, oi.product_name, oi.quantity, oi.subtotal, p.image_url, p.slug AS product_slug
        FROM order_items oi
        LEFT JOIN products p ON p.id = oi.product_id
        WHERE oi.order_id IN (${orderRows.map(() => '?').join(',')})
        ORDER BY oi.id ASC
      `).bind(...orderRows.map(o => o.id)).all()
      for (const item of orderItemRows.results || []) {
        if (!itemsByOrder.has(item.order_id)) itemsByOrder.set(item.order_id, [])
        itemsByOrder.get(item.order_id).push(item)
      }
    }
    const ordersWithItems = orderRows.map(o => ({ ...o, items: itemsByOrder.get(o.id) || [] }))

    const storeCreditPence = Math.max(0, Number(session.store_credit_pence) || 0)
    const creditLedger = await listStoreCreditLedger(c.env.DB, userId, 20)
    
    // Get email preferences
    let emailPrefs = await c.env.DB.prepare(`
      SELECT * FROM email_preferences WHERE user_id = ?
    `).bind(userId).first()
    
    // If no preferences exist, create default ones
    if (!emailPrefs) {
      emailPrefs = {
        essential_emails: 1,
        marketing_emails: 0,
        consent_given: 0
      }
    }

    // Get active payment instrument so the account page can show saved card info
    const paymentInstrument = membership ? await c.env.DB.prepare(`
      SELECT instrument_id, last_4, card_type, created_at FROM payment_instruments
      WHERE user_id = ? AND is_active = 1 ORDER BY created_at DESC LIMIT 1
    `).bind(userId).first() : null
    
    return c.json({
      success: true,
      user: {
        id: session.user_id,
        email: session.email,
        name: session.name,
        is_admin: session.is_admin === 1,
        member_since: session.user_created_at
      },
      membership: membership || null,
      payment_instrument: paymentInstrument || null,
      memberships_history: membershipsHistory.results || [],
      tickets: tickets.results || [],
      tickets_page: ticketsPage,
      tickets_total: ticketsTotal,
      tickets_page_size: TICKETS_PAGE_SIZE,
      orders: ordersWithItems,
      orders_page: ordersPage,
      orders_total: ordersTotal,
      orders_page_size: ORDERS_PAGE_SIZE,
      store_credit_pence: storeCreditPence,
      store_credit_ledger: creditLedger,
      email_preferences: emailPrefs
    })
  } catch (error) {
    console.error('[Account Info] ERROR:', error)
    return c.json({ error: 'internal_error' }, 500)
  }
})

// Update email preferences
app.post('/account/email-preferences', async c => {
  try {
    const sessionToken = c.req.header('X-Session-Token')
    
    if (!sessionToken) {
      return c.json({ error: 'no_session_token' }, 401)
    }
    
    // Get session
    const session = await c.env.DB.prepare(`
      SELECT user_id FROM user_sessions 
      WHERE session_token = ? AND expires_at > datetime('now')
    `).bind(sessionToken).first()
    
    if (!session) {
      return c.json({ error: 'invalid_session' }, 401)
    }
    
    const { marketing_emails } = await c.req.json()
    const now = new Date().toISOString()
    
    // Upsert email preferences
    await c.env.DB.prepare(`
      INSERT INTO email_preferences (user_id, marketing_emails, consent_given, consent_date, last_updated)
      VALUES (?, ?, 1, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        marketing_emails = excluded.marketing_emails,
        consent_given = 1,
        consent_date = COALESCE(consent_date, excluded.consent_date),
        last_updated = excluded.last_updated
    `).bind(session.user_id, marketing_emails ? 1 : 0, now, now).run()
    
    return c.json({ success: true })
  } catch (error) {
    console.error('[Email Preferences] ERROR:', error)
    return c.json({ error: 'internal_error' }, 500)
  }
})

// Change password
app.post('/account/change-password', async c => {
  try {
    const sessionToken = c.req.header('X-Session-Token')
    
    if (!sessionToken) {
      return c.json({ error: 'no_session_token' }, 401)
    }
    
    // Get session and user
    const session = await c.env.DB.prepare(`
      SELECT us.user_id, u.email, u.password_hash
      FROM user_sessions us
      JOIN users u ON us.user_id = u.user_id
      WHERE us.session_token = ? AND us.expires_at > datetime('now')
    `).bind(sessionToken).first()
    
    if (!session) {
      return c.json({ error: 'invalid_session' }, 401)
    }
    
    const { currentPassword, newPassword } = await c.req.json()
    
    // Validate input
    if (!currentPassword || !newPassword) {
      return c.json({ error: 'Missing required fields' }, 400)
    }
    
    if (newPassword.length < 8) {
      return c.json({ error: 'New password must be at least 8 characters long' }, 400)
    }
    
    // Verify current password
    const currentPasswordMatch = await bcrypt.compare(currentPassword, session.password_hash)
    if (!currentPasswordMatch) {
      return c.json({ error: 'Current password is incorrect' }, 400)
    }
    
    // Hash new password
    const newPasswordHash = await bcrypt.hash(newPassword, 10)
    const now = new Date().toISOString()
    
    // Update password
    await c.env.DB.prepare(`
      UPDATE users 
      SET password_hash = ?, updated_at = ?
      WHERE user_id = ?
    `).bind(newPasswordHash, now, session.user_id).run()
    
    console.log('[Password Change] Password updated for user:', session.email)
    
    return c.json({ 
      success: true, 
      message: 'Password updated successfully!' 
    })
  } catch (error) {
    console.error('[Password Change] ERROR:', error)
    return c.json({ error: 'internal_error' }, 500)
  }
})

// Enable auto-renewal for user's active membership
app.post('/account/enable-auto-renewal', async c => {
  try {
    const sessionToken = c.req.header('X-Session-Token')
    
    if (!sessionToken) {
      return c.json({ error: 'no_session_token' }, 401)
    }
    
    // Get session
    const session = await c.env.DB.prepare(`
      SELECT us.user_id, u.email, u.name 
      FROM user_sessions us
      JOIN users u ON us.user_id = u.user_id
      WHERE us.session_token = ? AND us.expires_at > datetime('now')
    `).bind(sessionToken).first()
    
    if (!session) {
      return c.json({ error: 'invalid_session' }, 401)
    }
    
    // Get active membership (check status column only, not date)
    const membership = await c.env.DB.prepare(`
      SELECT * FROM memberships 
      WHERE user_id = ? AND status = 'active'
      ORDER BY end_date DESC LIMIT 1
    `).bind(session.user_id).first()
    
    if (!membership) {
      return c.json({ error: 'no_active_membership' }, 404)
    }
    
    if (membership.auto_renew === 1) {
      return c.json({ error: 'auto_renewal_already_enabled' }, 400)
    }
      // Check if user has a saved payment method
    const paymentInstrument = await c.env.DB.prepare(`
      SELECT * FROM payment_instruments      WHERE user_id = ? AND is_active = 1
      ORDER BY created_at DESC LIMIT 1
    `).bind(session.user_id).first()
    
    if (!paymentInstrument) {
      // Create a card tokenization checkout (no charge, just saves the card)
      const orderRef = `AUTO-RENEWAL-SETUP-${session.user_id}-${Date.now()}`
      const customerId = `USER-${session.user_id}`
        try {
        // First, ensure the customer exists in SumUp
        const customerResponse = await c.env.PAYMENTS.fetch('https://payments/internal/customer', {
          method: 'POST',
          headers: { 
            'Content-Type': 'application/json',
            'X-Internal-Secret': c.env.INTERNAL_SECRET
          },
          body: JSON.stringify({
            user_id: session.user_id,
            email: session.email,
            name: session.name
          })
        })
        
        if (!customerResponse.ok) {
          const error = await customerResponse.text()
          console.error('[Enable Auto-Renewal] Customer creation failed:', error)
          throw new Error('Failed to create customer')
        }
        
        // Now create the checkout for card tokenization
        // Use service binding instead of HTTP URL for better performance and reliability
        const checkoutResponse = await c.env.PAYMENTS.fetch('https://payments/internal/checkout', {
          method: 'POST',
          headers: { 
            'Content-Type': 'application/json',
            'X-Internal-Secret': c.env.INTERNAL_SECRET
          },
          body: JSON.stringify({
            amount: 0, // No charge for card tokenization
            currency: 'GBP',
            orderRef,
            description: 'Setup payment method for auto-renewal',
            savePaymentInstrument: true,
            customerId
          })
        })
        
        if (!checkoutResponse.ok) {
          const error = await checkoutResponse.text()
          console.error('[Enable Auto-Renewal] Checkout creation failed - Status:', checkoutResponse.status)
          console.error('[Enable Auto-Renewal] Checkout creation failed - Response:', error)
          throw new Error('Failed to create checkout')
        }        const checkout = await checkoutResponse.json()
        
        // No need to store payment_setups record - the webhook will handle saving 
        // the payment instrument when payment completes
        
        // Return checkout details for frontend to open payment popup
        return c.json({
          success: false,
          requires_payment_setup: true,
          checkout_id: checkout.id,
          order_ref: orderRef,
          message: 'Please add a payment method to enable auto-renewal'
        })
      } catch (error) {
        console.error('[Enable Auto-Renewal] Checkout error:', error)
        throw error
      }
    }
    
    // User has a payment method - enable auto-renewal
    await c.env.DB.prepare(`
      UPDATE memberships 
      SET auto_renew = 1, renewal_attempts = 0, payment_instrument_id = ?
      WHERE id = ?
    `).bind(paymentInstrument.instrument_id, membership.id).run()
    
    console.log(`[Auto-Renewal] Enabled for user ${session.user_id}, membership ${membership.id}`)
    
    const endDate = new Date(membership.end_date)
    const formattedEndDate = endDate.toLocaleDateString('en-GB', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    })
    
    return c.json({ 
      success: true,
      message: `Auto-renewal enabled successfully. Your card ending in ${paymentInstrument.last_4} will not be charged until ${formattedEndDate}.`,
      end_date: membership.end_date,
      card_last_4: paymentInstrument.last_4
    })
  } catch (error) {
    console.error('[Enable Auto-Renewal] ERROR:', error)
    return c.json({ error: 'internal_error' }, 500)
  }
})

// Confirm payment method setup
app.get('/account/confirm-payment-setup', async c => {
  try {
    const orderRef = c.req.query('orderRef')
    const sessionToken = c.req.header('X-Session-Token')
    
    if (!sessionToken) {
      return c.json({ error: 'no_session_token' }, 401)
    }
    
    if (!orderRef) {
      return c.json({ error: 'order_ref_required' }, 400)
    }
      // Get session
    const session = await c.env.DB.prepare(`
      SELECT us.user_id FROM user_sessions us
      WHERE us.session_token = ? AND us.expires_at > datetime('now')
    `).bind(sessionToken).first()
    
    if (!session) {
      return c.json({ error: 'invalid_session' }, 401)
    }
    
    // Check if a payment instrument was saved for this user
    // The webhook should have already saved it after payment completed
    const instrument = await c.env.DB.prepare(`
      SELECT * FROM payment_instruments 
      WHERE user_id = ? AND is_active = 1
      ORDER BY created_at DESC LIMIT 1
    `).bind(session.user_id).first()
    
    if (instrument) {
      // Payment instrument exists - enable auto-renewal
      const membership = await c.env.DB.prepare(`
        SELECT * FROM memberships 
        WHERE user_id = ? AND status = 'active'
        ORDER BY end_date DESC LIMIT 1
      `).bind(session.user_id).first()
      
      if (membership) {
        // Always reset failure state and link new instrument — covers both
        // fresh enable-auto-renewal and replace-card-after-failure flows.
        await c.env.DB.prepare(`
          UPDATE memberships 
          SET auto_renew = 1, renewal_attempts = 0, renewal_failed_at = NULL, payment_instrument_id = ?
          WHERE id = ?
        `).bind(instrument.instrument_id, membership.id).run()
      }
      
      return c.json({
        success: true,
        status: 'completed',
        card_last_4: instrument.last_4,
        card_type: instrument.card_type
      })
    }
    
    // No payment instrument found yet - payment might still be pending
    return c.json({ success: false, status: 'pending' })
  } catch (error) {
    console.error('[Confirm Payment Setup] ERROR:', error)
    return c.json({ error: 'internal_error' }, 500)
  }
})

// Cancel auto-renewal (disable for user's active membership)
app.post('/account/cancel-auto-renewal', async c => {
  try {
    const sessionToken = c.req.header('X-Session-Token')
    
    if (!sessionToken) {
      return c.json({ error: 'no_session_token' }, 401)
    }
    
    // Get session
    const session = await c.env.DB.prepare(`
      SELECT us.user_id, u.email, u.name 
      FROM user_sessions us
      JOIN users u ON us.user_id = u.user_id
      WHERE us.session_token = ? AND us.expires_at > datetime('now')
    `).bind(sessionToken).first()
    
    if (!session) {
      return c.json({ error: 'invalid_session' }, 401)
    }
    
    // Get active membership (check status column only, not date)
    const membership = await c.env.DB.prepare(`
      SELECT * FROM memberships 
      WHERE user_id = ? AND status = 'active'
      ORDER BY end_date DESC LIMIT 1
    `).bind(session.user_id).first()
    
    if (!membership) {
      return c.json({ error: 'no_active_membership' }, 404)
    }
    
    if (membership.auto_renew === 0) {
      return c.json({ error: 'auto_renewal_not_enabled' }, 400)
    }
    
    // Disable auto-renewal
    await c.env.DB.prepare(`
      UPDATE memberships 
      SET auto_renew = 0 
      WHERE id = ?
    `).bind(membership.id).run()
    
    console.log(`[Auto-Renewal] Cancelled for user ${session.user_id}, membership ${membership.id}`)
    
    // Format the end date for the response
    const endDate = new Date(membership.end_date)
    const formattedEndDate = endDate.toLocaleDateString('en-GB', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    })
    
    return c.json({
      success: true,
      message: `Auto-renewal cancelled. Your membership will remain active until ${formattedEndDate}.`,
      end_date: membership.end_date
    })
  } catch (error) {
    console.error('[Cancel Auto-Renewal] ERROR:', error)
    return c.json({ error: 'internal_error' }, 500)
  }
})

// Change membership plan for the user's active membership (e.g. quarterly to annual).
// The plan switches on the existing membership row and the new plan price is charged
// on the expiry date by the renewal cron — nothing is charged today. Auto-renewal is
// enabled as part of the change (the account page tells the member). When no saved
// card exists, a card-setup checkout is created first and the plan change is applied
// only once the card is saved (see /account/change-plan/confirm).
app.post('/account/change-plan', async c => {
  try {
    const sessionToken = c.req.header('X-Session-Token')
    if (!sessionToken) return c.json({ error: 'no_session_token' }, 401)

    const session = await c.env.DB.prepare(`
      SELECT us.user_id, u.email, u.name
      FROM user_sessions us
      JOIN users u ON us.user_id = u.user_id
      WHERE us.session_token = ? AND us.expires_at > datetime('now')
    `).bind(sessionToken).first()
    if (!session) return c.json({ error: 'invalid_session' }, 401)

    const { plan } = await c.req.json()
    if (!plan || typeof plan !== 'string' || !PLAN_NAMES[plan]) {
      return c.json({ error: 'unknown_plan' }, 400)
    }

    const membership = await c.env.DB.prepare(`
      SELECT * FROM memberships
      WHERE user_id = ? AND status = 'active'
      ORDER BY end_date DESC LIMIT 1
    `).bind(session.user_id).first()
    if (!membership) return c.json({ error: 'no_active_membership' }, 404)
    if (membership.is_free_trial === 1) {
      return c.json({ error: 'free_trial_not_supported', message: 'Plan changes are not available during a free trial.' }, 400)
    }
    if (plan === membership.plan) {
      return c.json({ error: 'same_plan', message: 'You are already on this plan.' }, 400)
    }

    const svc = await getServiceForPlan(c.env.DB, plan)
    if (!svc) return c.json({ error: 'plan_not_available' }, 400)
    const currency = svc.currency || 'GBP'
    const chargeDate = membership.end_date

    const instrument = await getActivePaymentInstrument(c.env.DB, session.user_id)

    if (instrument) {
      // Saved card on file: switch the plan now. The renewal cron charges the new
      // plan price on the expiry date (end_date stays unchanged).
      await c.env.DB.prepare(`
        UPDATE memberships
        SET plan = ?, auto_renew = 1, renewal_attempts = 0, renewal_failed_at = NULL,
            renewal_warning_sent = 0
        WHERE id = ?
      `).bind(plan, membership.id).run()

      console.log(`[change-plan] User ${session.user_id} switched plan ${membership.plan} -> ${plan} (membership ${membership.id}), charged at expiry ${chargeDate}`)

      await sendPlanChangeEmail(c.env, {
        membershipId: membership.id,
        userId: session.user_id,
        plan,
        previousPlan: membership.plan,
        chargeDate,
        amount: svc.amount,
        currency
      })

      return c.json({
        success: true,
        plan,
        charge_date: chargeDate,
        amount: svc.amount,
        currency,
        message: `Your plan changes to ${PLAN_NAMES[plan]} on ${formatDate(chargeDate)}, when your current membership ends and your card is charged ${formatPrice(svc.amount, currency)}.`
      })
    }

    // No saved card: create a card-setup checkout. The plan change is applied once
    // the card is saved so the expiry charge can run (see /account/change-plan/confirm).
    const orderRef = `PLANCHANGE-${membership.id}-${crypto.randomUUID()}`
    let checkout
    try {
      const customerId = await getOrCreateSumUpCustomer(c.env, { id: session.user_id, email: session.email, name: session.name })
      checkout = await createCheckout(c.env, {
        amount: 0,
        currency,
        orderRef,
        title: `Dice Bastion ${plan} membership`,
        description: `Card setup for ${plan} membership plan change`,
        savePaymentInstrument: true,
        customerId,
        redirectUrl: `${siteUrl(c.env)}/account`
      })
    } catch (err) {
      console.error('[change-plan] Checkout creation failed:', err)
      return c.json({ error: 'checkout_failed', message: 'We could not start the card setup. Please try again in a minute.' }, 502)
    }
    if (!checkout?.id) {
      console.error('[change-plan] Checkout missing id:', checkout)
      return c.json({ error: 'checkout_failed', message: 'We could not start the card setup. Please try again in a minute.' }, 502)
    }

    await c.env.DB.prepare(`
      INSERT INTO transactions (transaction_type, reference_id, user_id, email, name, order_ref,
                                checkout_id, amount, currency, payment_status, consent_at)
      VALUES ('membership', ?, ?, ?, ?, ?, ?, '0', ?, 'pending', ?)
    `).bind(membership.id, session.user_id, session.email, session.name, orderRef, checkout.id,
            currency, toIso(new Date())).run()

    console.log('[change-plan] Card setup required for plan change:', { orderRef, plan, userId: session.user_id })
    return c.json({
      success: false,
      requires_payment_setup: true,
      checkout_id: checkout.id,
      order_ref: orderRef,
      plan,
      charge_date: chargeDate,
      amount: svc.amount,
      currency,
      message: `Your plan changes to ${PLAN_NAMES[plan]} on ${formatDate(chargeDate)}. Please add your payment method below so we can charge it on that date.`
    })
  } catch (error) {
    console.error('[Change Plan] ERROR:', error)
    return c.json({ error: 'internal_error' }, 500)
  }
})

// Finalise a plan change started through /account/change-plan when the member had
// no saved card. Verifies the card-setup checkout, saves the card, then applies the
// plan change and switches auto-renewal on so the renewal cron charges the new plan
// on the expiry date.
app.get('/account/change-plan/confirm', async c => {
  try {
    const sessionToken = c.req.header('X-Session-Token')
    if (!sessionToken) return c.json({ error: 'no_session_token' }, 401)

    const session = await c.env.DB.prepare(`
      SELECT us.user_id FROM user_sessions us
      WHERE us.session_token = ? AND us.expires_at > datetime('now')
    `).bind(sessionToken).first()
    if (!session) return c.json({ error: 'invalid_session' }, 401)

    const orderRef = c.req.query('orderRef')
    const plan = c.req.query('plan')
    if (!orderRef || !orderRef.startsWith('PLANCHANGE-')) {
      return c.json({ error: 'invalid_order_ref' }, 400)
    }
    if (!plan || !PLAN_NAMES[plan]) {
      return c.json({ error: 'unknown_plan' }, 400)
    }

    const transaction = await c.env.DB.prepare(`
      SELECT * FROM transactions
      WHERE order_ref = ? AND transaction_type = 'membership' AND user_id = ?
    `).bind(orderRef, session.user_id).first()
    if (!transaction) return c.json({ error: 'order_not_found' }, 404)

    const membership = await c.env.DB.prepare('SELECT * FROM memberships WHERE id = ?').bind(transaction.reference_id).first()
    if (!membership) return c.json({ error: 'membership_not_found' }, 404)

    // Already finalised (e.g. poll retried after success)
    if (transaction.payment_status === 'PAID') {
      return c.json({
        success: true,
        status: 'completed',
        plan: membership.plan,
        charge_date: membership.end_date
      })
    }

    let payment
    try { payment = await fetchPayment(c.env, transaction.checkout_id) }
    catch (e) {
      console.error('[change-plan/confirm] Fetch payment failed:', e)
      return c.json({ success: false, status: 'pending' })
    }

    if (!isCheckoutPaid(payment)) {
      const currentStatus = payment?.status || 'PENDING'
      const txStatuses = payment?.transactions?.map(t => t.status) || []
      const hasFailed = txStatuses.includes('FAILED') || currentStatus === 'FAILED'
      const hasDeclined = txStatuses.includes('DECLINED') || currentStatus === 'DECLINED'
      if (hasFailed || hasDeclined) {
        await c.env.DB.prepare(`
          UPDATE transactions SET payment_status = ?, updated_at = ? WHERE id = ?
        `).bind(hasDeclined ? 'DECLINED' : 'FAILED', toIso(new Date()), transaction.id).run()
        return c.json({
          success: false,
          status: hasDeclined ? 'DECLINED' : 'FAILED',
          message: 'Your card was declined. Please try a different card.'
        })
      }
      return c.json({ success: false, status: 'pending' })
    }

    // Card setup checkout authorised and released — save the card
    const instrumentId = await savePaymentInstrument(c.env.DB, session.user_id, transaction.checkout_id, c.env)
    if (!instrumentId) {
      console.error('[change-plan/confirm] Failed to save payment instrument')
      return c.json({ success: false, status: 'failed', message: 'We could not save your card. Please try again.' })
    }

    const svc = await getServiceForPlan(c.env.DB, plan)
    const previousPlan = membership.plan

    // Apply the plan change and switch auto-renewal on; the renewal cron charges
    // the new plan price on the expiry date.
    await c.env.DB.prepare(`
      UPDATE memberships
      SET plan = ?, auto_renew = 1, renewal_attempts = 0, renewal_failed_at = NULL,
          renewal_warning_sent = 0, payment_instrument_id = ?
      WHERE id = ?
    `).bind(plan, instrumentId, membership.id).run()

    await c.env.DB.prepare(`
      UPDATE transactions SET payment_status = 'PAID', payment_id = ?, updated_at = ? WHERE id = ?
    `).bind(payment.id, toIso(new Date()), transaction.id).run()

    console.log(`[change-plan/confirm] User ${session.user_id} plan change ${previousPlan} -> ${plan} confirmed with saved card (membership ${membership.id})`)

    await sendPlanChangeEmail(c.env, {
      membershipId: membership.id,
      userId: session.user_id,
      plan,
      previousPlan,
      chargeDate: membership.end_date,
      amount: svc ? svc.amount : null,
      currency: svc ? svc.currency : 'GBP'
    })

    return c.json({
      success: true,
      status: 'completed',
      plan,
      charge_date: membership.end_date,
      message: `Your plan changes to ${PLAN_NAMES[plan]} on ${formatDate(membership.end_date)}, when your current membership ends and your card is charged${svc ? ' ' + formatPrice(svc.amount, svc.currency || 'GBP') : ''}.`
    })
  } catch (error) {
    console.error('[Change Plan Confirm] ERROR:', error)
    return c.json({ error: 'internal_error' }, 500)
  }
})

// User-initiated retry of a failed renewal charge
app.post('/account/retry-renewal', async c => {
  try {
    const sessionToken = c.req.header('X-Session-Token')
    if (!sessionToken) return c.json({ error: 'no_session_token' }, 401)

    const session = await c.env.DB.prepare(`
      SELECT us.user_id FROM user_sessions us
      WHERE us.session_token = ? AND us.expires_at > datetime('now')
    `).bind(sessionToken).first()
    if (!session) return c.json({ error: 'invalid_session' }, 401)

    const membership = await c.env.DB.prepare(`
      SELECT * FROM memberships WHERE user_id = ? AND status = 'active'
      ORDER BY end_date DESC LIMIT 1
    `).bind(session.user_id).first()
    if (!membership) return c.json({ error: 'no_active_membership', message: 'No active membership found.' }, 404)

    if (!membership.renewal_failed_at) {
      return c.json({ error: 'no_failed_renewal', message: 'No failed renewal to retry.' }, 400)
    }
    if (membership.renewal_attempts >= 3) {
      return c.json({ error: 'max_attempts_reached', message: 'Maximum retry attempts reached. Please update your card details.' }, 400)
    }

    const instrument = await getActivePaymentInstrument(c.env.DB, session.user_id)
    if (!instrument) {
      return c.json({ error: 'no_payment_method', message: 'No saved payment method found. Please add a card first.' }, 400)
    }

    console.log(`[Account Retry] User ${session.user_id} retrying renewal for membership ${membership.id}`)
    const result = await processMembershipRenewal(c.env.DB, membership, c.env)

    if (result.success) {
      return c.json({ success: true, message: 'Payment successful! Your membership has been renewed.', new_end_date: result.newEndDate })
    } else {
      return c.json({ success: false, message: 'Payment failed. Please update your card details and try again.', error: result.error }, 402)
    }
  } catch (error) {
    console.error('[Account Retry Renewal] ERROR:', error)
    return c.json({ error: 'internal_error', message: 'An error occurred. Please try again.' }, 500)
  }
})

// User-initiated card replacement — creates a £0 tokenization checkout
app.post('/account/update-payment-method', async c => {
  try {
    const sessionToken = c.req.header('X-Session-Token')
    if (!sessionToken) return c.json({ error: 'no_session_token' }, 401)

    const session = await c.env.DB.prepare(`
      SELECT us.user_id, u.email, u.name FROM user_sessions us
      JOIN users u ON us.user_id = u.user_id
      WHERE us.session_token = ? AND us.expires_at > datetime('now')
    `).bind(sessionToken).first()
    if (!session) return c.json({ error: 'invalid_session' }, 401)

    const membership = await c.env.DB.prepare(`
      SELECT * FROM memberships WHERE user_id = ? AND status = 'active'
      ORDER BY end_date DESC LIMIT 1
    `).bind(session.user_id).first()
    if (!membership) return c.json({ error: 'no_active_membership' }, 404)

    const orderRef = `CARD-UPDATE-${session.user_id}-${Date.now()}`
    const customerId = `USER-${session.user_id}`

    // Ensure SumUp customer exists
    const customerResponse = await c.env.PAYMENTS.fetch('https://payments/internal/customer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Internal-Secret': c.env.INTERNAL_SECRET },
      body: JSON.stringify({ user_id: session.user_id, email: session.email, name: session.name })
    })
    if (!customerResponse.ok) throw new Error('Failed to create customer')

    // £0 tokenization checkout — saves card without charging
    const checkoutResponse = await c.env.PAYMENTS.fetch('https://payments/internal/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Internal-Secret': c.env.INTERNAL_SECRET },
      body: JSON.stringify({
        amount: 0,
        currency: 'GBP',
        orderRef,
        description: 'Update saved payment method',
        savePaymentInstrument: true,
        customerId
      })
    })
    if (!checkoutResponse.ok) throw new Error('Failed to create checkout')

    const checkout = await checkoutResponse.json()
    return c.json({ success: true, checkout_id: checkout.id, order_ref: orderRef })
  } catch (error) {
    console.error('[Update Payment Method] ERROR:', error)
    return c.json({ error: 'internal_error', message: error.message }, 500)
  }
})

// ============================================================================
// LEGACY ADMIN ENDPOINTS (kept for backward compatibility - redirect to universal endpoints)
// ============================================================================

// Admin login - legacy endpoint, redirects to universal /login
app.post('/admin/login', async c => {
  // Just call the universal login endpoint
  return app.fetch(new Request(new URL('/login', c.req.url), {
    method: 'POST',
    headers: c.req.raw.headers,
    body: c.req.raw.body
  }), c.env)
})

// Admin logout - legacy endpoint, redirects to universal /logout
app.post('/admin/logout', async c => {
  // Just call the universal logout endpoint
  return app.fetch(new Request(new URL('/logout', c.req.url), {
    method: 'POST',
    headers: c.req.raw.headers,
    body: c.req.raw.body
  }), c.env)
})

// Admin session verification endpoint
app.get('/admin/verify', async c => {
  try {
    const sessionToken = c.req.header('X-Session-Token')
    
    if (!sessionToken) {
      return c.json({ error: 'no_session_token' }, 401)
    }
    
    const now = toIso(new Date())
    const session = await c.env.DB.prepare(`
      SELECT s.*, u.email, u.name, u.is_admin, u.is_active
      FROM user_sessions s
      JOIN users u ON s.user_id = u.user_id
      WHERE s.session_token = ? AND s.expires_at > ? AND u.is_active = 1 AND u.is_admin = 1
    `).bind(sessionToken, now).first()
    
    if (!session) {
      return c.json({ error: 'invalid_session' }, 401)
    }
    
    // Update last activity
    await c.env.DB.prepare(`
      UPDATE user_sessions SET last_activity = ? WHERE session_token = ?
    `).bind(now, sessionToken).run()
    
    return c.json({
      success: true,
      user: {
        id: session.user_id,
        email: session.email,
        name: session.name,
        is_admin: true
      }
    })
  } catch (error) {
    console.error('[Admin Verify] ERROR:', error)
    return c.json({ error: 'internal_error' }, 500)
  }
})

// ============================================================================
// ADMIN EVENT MANAGEMENT ENDPOINTS
// ============================================================================

// Middleware: Require admin authentication (session-based or legacy admin key)
async function requireAdmin(c, next) {
  // Try session-based auth first
  const sessionToken = c.req.header('X-Session-Token')
  if (sessionToken) {
    const now = toIso(new Date())
    const session = await c.env.DB.prepare(`
      SELECT s.*, u.email, u.name, u.is_admin, u.is_active
      FROM user_sessions s
      JOIN users u ON s.user_id = u.user_id
      WHERE s.session_token = ? AND s.expires_at > ? AND u.is_active = 1 AND u.is_admin = 1
    `).bind(sessionToken, now).first()
    
    if (session) {
      c.set('adminUser', { id: session.user_id, email: session.email, name: session.name })
      return await next()
    }
  }
  
  // Fallback to legacy admin key (for backward compatibility)
  const adminKey = c.req.header('X-Admin-Key')
  if (adminKey && adminKey === c.env.ADMIN_KEY) {
    c.set('adminUser', { legacy: true })
    return await next()
  }
  
  return c.json({ error: 'unauthorized' }, 401)
}

const ACCOUNTS_OWNER_EMAIL = 'ncalamaro@gmail.com'
const ACCOUNTS_ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function isAccountsOwnerEmail(email) {
  return String(email || '').trim().toLowerCase() === ACCOUNTS_OWNER_EMAIL
}

async function requireAccountsOwner(c, next) {
  const user = c.get('adminUser')
  if (!isAccountsOwnerEmail(user?.email)) {
    return c.json({ error: 'forbidden' }, 403)
  }
  return next()
}

function parseAccountsIsoDate(value) {
  const s = String(value || '').trim()
  if (!ACCOUNTS_ISO_DATE_RE.test(s)) return null
  const [y, m, d] = s.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null
  return s
}

// Client-side payment telemetry beacon.
// The SumUp card widget runs entirely in the browser, so card-auth failures (3DS/SCA
// declines, cancellations, widget load errors) never reach our server unless we report
// them. The front-end calls this on every widget onResponse so we have a server-side
// trail in Cloudflare logs even when the customer abandons and never hits a confirm poll.
app.post('/client-payment-log', async (c) => {
  try {
    const clip = (v, n = 500) => {
      if (v == null) return v
      const s = typeof v === 'string' ? v : JSON.stringify(v)
      return s.length > n ? s.slice(0, n) + '…[truncated]' : s
    }
    let body = {}
    try { body = await c.req.json() } catch { body = {} }
    const type = String(body.type || '').toLowerCase()
    const orderRef = typeof body.orderRef === 'string' ? body.orderRef.trim() : ''
    const txCode = transactionCodeFromSumUpBody(body.sumupBody)
    const scaEvent = (type === 'auth-screen' || type === 'sent' || body.sca === true) ? (type || 'sca') : null

    if (orderRef && isTelemetryOrderRef(orderRef)) {
      try {
        if (scaEvent) await markTransactionScaFired(c.env.DB, orderRef)
        if (txCode) await updateTransactionPaymentMeta(c.env.DB, { orderRef, sumupBody: body.sumupBody })
      } catch (dbErr) {
        console.error('[ClientPaymentLog] DB update failed:', dbErr)
      }
    }

    console.log('[ClientPaymentLog]', JSON.stringify({
      flow: clip(body.flow, 40),
      type: clip(body.type, 40),
      stage: clip(body.stage, 60),
      orderRef: clip(orderRef, 80),
      checkoutId: clip(body.checkoutId, 80),
      plan: clip(body.plan, 40),
      message: clip(body.message, 300),
      transaction_code: clip(txCode, 40),
      sca_event: scaEvent,
      sumupBody: clip(body.sumupBody, 800),
      ip: c.req.header('CF-Connecting-IP') || null,
      ua: clip(c.req.header('User-Agent'), 200)
    }))
  } catch (e) {
    console.error('[ClientPaymentLog] failed to record beacon:', e)
  }
  // Always 204 — telemetry must never block the payment UX.
  return c.body(null, 204)
})

// Membership checkout with idempotency + Turnstile
app.post('/membership/checkout', async (c) => {
  try {
    const ip = c.req.header('CF-Connecting-IP')
    const debugMode = ['1','true','yes'].includes(String(c.req.query('debug') || c.env.DEBUG || '').toLowerCase())
      // Rate limiting: 3 requests per minute per IP (more restrictive for memberships)
    if (!checkRateLimit(ip, membershipCheckoutRateLimits, 3, 1)) {
      return c.json({ error: 'rate_limit_exceeded', message: 'Too many membership checkout requests. Please try again in a minute.' }, 429)
    }
    
    const idem = c.req.header('Idempotency-Key')?.trim()
    const { email, name, plan, privacyConsent, marketingConsent, turnstileToken, autoRenew, amount: customAmount } = await c.req.json()
    if (!email || !plan) return c.json({ error: 'missing_fields' }, 400)
    if (!EMAIL_RE.test(email) || email.length > 320) return c.json({ error:'invalid_email' },400)
    if (!privacyConsent) return c.json({ error: 'privacy_consent_required' }, 400)
    if (name && name.length > 200) return c.json({ error:'name_too_long' },400)
    // Cloudflare Turnstile check disabled on payment endpoints (was failing) — uncomment to re-enable:
    // const tsOk = await verifyTurnstile(c.env, turnstileToken, ip, debugMode, c)
    // if (!tsOk) return c.json({ error:'turnstile_failed' },403)
    
    const ident = await getOrCreateIdentity(c.env.DB, email, clampStr(name,200))
    const svc = await getServiceForPlan(c.env.DB, plan)
    
    // Allow custom amount override for testing (works with any valid plan)
    // This lets you test with £1 instead of the full plan price
    let amount, currency
    if (customAmount) {
      // Custom amount provided - use it (for testing purposes)
      amount = Number(customAmount)
      currency = 'GBP'
      if (!Number.isFinite(amount) || amount <= 0) return c.json({ error:'invalid_amount' },400)
      console.log(`Using custom test amount: £${amount} for plan: ${plan}`)
    } else {
      // Normal flow - use service pricing
      if (!svc) return c.json({ error: 'unknown_plan' }, 400)
      amount = Number(svc.amount)
      if (!Number.isFinite(amount) || amount <= 0) return c.json({ error:'invalid_amount' },400)
      currency = svc.currency || c.env.CURRENCY || 'GBP'
    }
    const s = await getSchema(c.env.DB)

    // Ensure schema is up to date
    await migrateToTransactions(c.env.DB)

    // Idempotency check in transactions table (same key = same checkout for double-submit protection)
    const order_ref = crypto.randomUUID()
    if (idem){
      const existing = await c.env.DB.prepare(`
        SELECT t.*, m.id as membership_id, m.plan as membership_plan FROM transactions t
        JOIN memberships m ON m.id = t.reference_id
        WHERE t.transaction_type = 'membership' AND t.user_id = ? AND t.idempotency_key = ?
        ORDER BY t.id DESC LIMIT 1
      `).bind(ident.id, idem).first()
      if (existing && existing.checkout_id){
        if (existing.membership_plan && existing.membership_plan !== plan) {
          console.warn('[membership/checkout] Idempotency key reused with different plan:', { idem, existingPlan: existing.membership_plan, requestedPlan: plan })
          return c.json({ error: 'idempotency_plan_mismatch' }, 409)
        }
        console.log('[membership/checkout] Idempotent reuse:', {
          orderRef: existing.order_ref,
          sumupCheckoutId: existing.checkout_id,
          idempotencyKey: idem,
          plan
        })
        return c.json({ orderRef: existing.order_ref, checkoutId: existing.checkout_id, reused: true })
      }
    }    // Auto-renewal is always enabled — users get a 7-day reminder email before renewal
    const autoRenewValue = 1
    
    // Insert minimal membership record (business logic only)
    const cols = ['user_id', 'plan','status','auto_renew','order_ref']
    const vals = [ident.id, plan,'pending', autoRenewValue, order_ref]
    const placeholders = cols.map(()=>'?').join(',')
    const mResult = await c.env.DB.prepare(`INSERT INTO memberships (${cols.join(',')}) VALUES (${placeholders}) RETURNING id`).bind(...vals).first()
    const membershipId = mResult?.id || (await c.env.DB.prepare('SELECT last_insert_rowid() as id').first()).id

    let checkout
    let customerId = null
    try {
      // Create or get SumUp customer if auto-renewal enabled
      if (autoRenewValue === 1) {
        customerId = await getOrCreateSumUpCustomer(c.env, ident)
        console.log('Using SumUp customer ID for auto-renewal:', customerId)
      }
      
      // For auto-renewal: use SETUP_RECURRING_PAYMENT checkout with the real amount.
      // SumUp auths the amount and instantly reimburses it (auth hold released).
      // The real membership charge is made after card tokenization using the saved instrument.
      checkout = await createCheckout(c.env, { 
        amount, 
        currency, 
        orderRef: order_ref, 
        title: `Dice Bastion ${plan} membership`, 
        description: autoRenewValue === 1 ? `Card setup for ${plan} membership` : `Membership for ${plan}`,
        savePaymentInstrument: autoRenewValue === 1,
        customerId,
        redirectUrl: `${siteUrl(c.env)}/memberships/?orderRef=${encodeURIComponent(order_ref)}`
      })
    } catch (err) {
      console.error('sumup checkout error', err)
      return c.json({ error: 'sumup_checkout_failed', message: String(err?.message || err) }, 502)
    }
    if (!checkout.id) {
      console.error('membership checkout missing id', checkout)
      return c.json({ error: 'sumup_missing_id' }, 502)
    }
    // Store payment details in transactions table
    // order_ref is sent to SumUp as checkout_reference; checkout.id is the SumUp checkout UUID for the widget
    console.log('[membership/checkout] Created checkout:', {
      orderRef: order_ref,
      sumupCheckoutId: checkout.id,
      idempotencyKey: idem || null,
      plan,
      userId: ident.id,
      amount,
      currency
    })
    await c.env.DB.prepare(`
      INSERT INTO transactions (transaction_type, reference_id, user_id, email, name, order_ref, 
                                checkout_id, amount, currency, payment_status, idempotency_key, consent_at)
      VALUES ('membership', ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)
    `).bind(membershipId, ident.id, email, clampStr(name,200), order_ref, checkout.id, 
            String(amount), currency, idem || null, toIso(new Date())).run()
    console.log('Transaction record created successfully')
    
    // Handle email preferences opt-in
    await handleEmailPreferencesOptIn(c.env.DB, ident.id, marketingConsent)
    
    return c.json({ 
      orderRef: order_ref, 
      checkoutId: checkout.id,
      membershipId,
      userId: ident.id,
      amount,
      currency,
      customerId: customerId || null
    })
  } catch (e) {
    const debugMode = ['1','true','yes'].includes(String(c.req.query('debug') || c.env.DEBUG || '').toLowerCase())
    console.error('membership checkout error', e)
    return c.json(debugMode ? { error: 'internal_error', detail: String(e), stack: String(e?.stack||'') } : { error: 'internal_error' }, 500)
  }
})

// ============================================================================
// FREE TRIAL MEMBERSHIP
// ============================================================================

app.post('/membership/free-trial/checkout', async (c) => {
  try {
    const ip = c.req.header('CF-Connecting-IP')
    const debugMode = ['1','true','yes'].includes(String(c.req.query('debug') || c.env.DEBUG || '').toLowerCase())
    if (!checkRateLimit(ip, membershipCheckoutRateLimits, 3, 1)) {
      return c.json({ error: 'rate_limit_exceeded', message: 'Too many requests. Please try again in a minute.' }, 429)
    }

    const idem = c.req.header('Idempotency-Key')?.trim()
    const { email, name, plan, privacyConsent, turnstileToken } = await c.req.json()
    if (!email || !plan) return c.json({ error: 'missing_fields' }, 400)
    if (!EMAIL_RE.test(email) || email.length > 320) return c.json({ error: 'invalid_email' }, 400)
    if (!privacyConsent) return c.json({ error: 'privacy_consent_required' }, 400)
    if (name && name.length > 200) return c.json({ error: 'name_too_long' }, 400)
    // Cloudflare Turnstile check disabled on payment endpoints (was failing) — uncomment to re-enable:
    // const tsOk = await verifyTurnstile(c.env, turnstileToken, ip, debugMode, c)
    // if (!tsOk) return c.json({ error: 'turnstile_failed' }, 403)

    const ident = await getOrCreateIdentity(c.env.DB, email, clampStr(name, 200))

    const alreadyTrialed = await hasUsedFreeTrial(c.env.DB, ident.id)
    if (alreadyTrialed) {
      return c.json({ error: 'free_trial_already_used', message: 'You have already used your free trial. Please purchase a standard membership.' }, 400)
    }

    const activeExisting = await getActiveMembership(c.env.DB, ident.id)
    if (activeExisting) {
      return c.json({ error: 'already_active', message: 'You already have an active membership.' }, 400)
    }

    await abandonPendingFreeTrialAttempts(c.env.DB, ident.id)

    const svc = await getServiceForPlan(c.env.DB, plan)
    if (!svc) return c.json({ error: 'unknown_plan' }, 400)
    const amount = Number(svc.amount)
    if (!Number.isFinite(amount) || amount <= 0) return c.json({ error: 'invalid_amount' }, 400)
    const currency = svc.currency || c.env.CURRENCY || 'GBP'
    // SETUP_RECURRING auth uses the full plan price (instantly reimbursed by SumUp). Optional
    // FREE_TRIAL_SETUP_AUTH_AMOUNT env override is for dev/testing only.
    const setupOverride = Number(c.env.FREE_TRIAL_SETUP_AUTH_AMOUNT)
    const setupAuthAmount = Number.isFinite(setupOverride) && setupOverride > 0 ? setupOverride : amount

    await migrateToTransactions(c.env.DB)

    const order_ref = crypto.randomUUID()
    if (idem) {
      const existing = await c.env.DB.prepare(`
        SELECT t.*, m.id as membership_id FROM transactions t
        JOIN memberships m ON m.id = t.reference_id
        WHERE t.transaction_type = 'free_trial' AND t.user_id = ? AND t.idempotency_key = ?
        ORDER BY t.id DESC LIMIT 1
      `).bind(ident.id, idem).first()
      if (existing && existing.checkout_id) {
        return c.json({ orderRef: existing.order_ref, checkoutId: existing.checkout_id, reused: true })
      }
    }

    const cols = ['user_id', 'plan', 'status', 'auto_renew', 'order_ref']
    const vals = [ident.id, plan, 'pending', 1, order_ref]
    const placeholders = cols.map(() => '?').join(',')
    const mResult = await c.env.DB.prepare(`INSERT INTO memberships (${cols.join(',')}) VALUES (${placeholders}) RETURNING id`).bind(...vals).first()
    const membershipId = mResult?.id || (await c.env.DB.prepare('SELECT last_insert_rowid() as id').first()).id

    let checkout
    let customerId = null
    try {
      customerId = await getOrCreateSumUpCustomer(c.env, ident)
      checkout = await createCheckout(c.env, {
        amount: setupAuthAmount,
        currency,
        orderRef: order_ref,
        title: `Dice Bastion ${plan} membership free trial`,
        description: `Card setup for ${plan} membership free trial`,
        savePaymentInstrument: true,
        customerId,
        isFreeTrialSetup: true,
        redirectUrl: `${siteUrl(c.env)}/free-trial/?orderRef=${encodeURIComponent(order_ref)}`
      })
      console.log('[free-trial/checkout] Recurring setup auth amount:', {
        plan,
        planAmount: amount,
        setupAuthAmount,
        orderRef: order_ref
      })
    } catch (err) {
      await c.env.DB.prepare('DELETE FROM memberships WHERE id = ? AND status = ?').bind(membershipId, 'pending').run()
      console.error('free trial checkout error', err)
      return c.json({ error: 'sumup_checkout_failed', message: String(err?.message || err) }, 502)
    }
    if (!checkout.id) {
      await c.env.DB.prepare('DELETE FROM memberships WHERE id = ? AND status = ?').bind(membershipId, 'pending').run()
      console.error('free trial checkout missing id', checkout)
      return c.json({ error: 'sumup_missing_id' }, 502)
    }

    await c.env.DB.prepare(`
      INSERT INTO transactions (transaction_type, reference_id, user_id, email, name, order_ref,
                                checkout_id, amount, currency, payment_status, idempotency_key, consent_at)
      VALUES ('free_trial', ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)
    `).bind(membershipId, ident.id, email, clampStr(name, 200), order_ref, checkout.id,
            String(amount), currency, idem || null, toIso(new Date())).run()

    await handleEmailPreferencesOptIn(c.env.DB, ident.id, false)

    return c.json({
      orderRef: order_ref,
      checkoutId: checkout.id,
      membershipId,
      userId: ident.id,
      amount,
      setupAuthAmount,
      currency,
      customerId: customerId || null,
      isFreeTrial: true
    })
  } catch (e) {
    const debugMode = ['1','true','yes'].includes(String(c.req.query('debug') || c.env.DEBUG || '').toLowerCase())
    console.error('free trial checkout error', e)
    return c.json(debugMode ? { error: 'internal_error', detail: String(e), stack: String(e?.stack || '') } : { error: 'internal_error' }, 500)
  }
})

/**
 * Same-day booking WhatsApp contacts (names + wa.me URLs only; stored in Worker secret).
 * Set via: wrangler secret put BOOKING_SAME_DAY_WHATSAPP
 * JSON: [{"name":"Nicky","url":"https://wa.me/+34711042604"}, ...]
 */
function parseBookingSameDayWhatsapp(env) {
  const raw = env.BOOKING_SAME_DAY_WHATSAPP
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    const list = Array.isArray(parsed) ? parsed : (parsed.contacts || [])
    return list
      .filter((c) => c && typeof c.name === 'string' && typeof c.url === 'string')
      .map((c) => ({
        name: String(c.name).trim(),
        url: String(c.url).trim()
      }))
      .filter((c) => c.name && /^https:\/\/wa\.me\/\+[0-9]+$/.test(c.url))
  } catch (e) {
    console.error('[bookings/same-day-contacts] invalid BOOKING_SAME_DAY_WHATSAPP JSON:', e)
    return []
  }
}

app.post('/bookings/same-day-contacts', async (c) => {
  try {
    const ip = c.req.header('CF-Connecting-IP')
    if (!checkRateLimit(ip, sameDayContactsRateLimits, 10, 1)) {
      return c.json({
        error: 'rate_limit_exceeded',
        message: 'Too many requests. Please wait a minute and try again.'
      }, 429)
    }

    const body = await c.req.json().catch(() => ({}))
    if (body.website) return c.json({ contacts: [] })

    const email = clampStr(body.email, 320).toLowerCase()
    const turnstileToken = body.turnstileToken

    if (!email || !EMAIL_RE.test(email)) {
      return c.json({ error: 'email_required', message: 'A valid member email is required.' }, 400)
    }

    const tsOk = await verifyTurnstile(c.env, turnstileToken, ip, false, c)
    if (!tsOk) {
      return c.json({
        error: 'turnstile_failed',
        message: 'Security check failed. Please refresh and try again.'
      }, 403)
    }

    const ident = await findIdentityByEmail(c.env.DB, email)
    if (!ident) {
      return c.json({ error: 'membership_required', message: 'Active membership is required.' }, 403)
    }
    const active = await getActiveMembership(c.env.DB, ident.id)
    if (!active) {
      return c.json({ error: 'membership_required', message: 'Active membership is required.' }, 403)
    }

    return c.json({ contacts: parseBookingSameDayWhatsapp(c.env) })
  } catch (e) {
    console.error('[bookings/same-day-contacts] error:', e)
    return c.json({ error: 'internal_error', message: 'Could not load contact options.' }, 500)
  }
})

app.get('/membership/status', async (c) => {
  const email = c.req.query('email')
  if (!email) return c.json({ error: 'email required' }, 400)
  const ident = await findIdentityByEmail(c.env.DB, email)
  if (!ident) return c.json({ active: false })
  const active = await getActiveMembership(c.env.DB, ident.id)
  if (!active) return c.json({ active: false })
  return c.json({ active: true, plan: active.plan, endDate: active.end_date })
})

// Expose active plans/prices for frontend labeling
app.get('/membership/plans', async (c) => {
  const rows = await c.env.DB.prepare('SELECT code, name, description, amount, currency, months FROM services WHERE active = 1 ORDER BY id').all()
  return c.json({ plans: rows.results || [] })
})

// Check if an email has an active membership
app.get('/membership/check', async (c) => {
  const email = c.req.query('email')
  if (!email || !EMAIL_RE.test(email)) {
    return c.json({ hasActiveMembership: false })
  }
  
  try {
    const user = await c.env.DB.prepare('SELECT user_id FROM users WHERE email = ?').bind(email).first()
    if (!user) {
      return c.json({ hasActiveMembership: false })
    }
    
    const membership = await getActiveMembership(c.env.DB, user.user_id)
    return c.json({ hasActiveMembership: membership !== null })
  } catch (e) {
    console.error('[membership/check] Error:', e)
    return c.json({ hasActiveMembership: false })
  }
})

app.get('/membership/confirm', async (c) => {
  const orderRef = c.req.query('orderRef')
  console.log('=== /membership/confirm called with orderRef:', orderRef)
  if (!orderRef || !UUID_RE.test(orderRef)) return c.json({ ok:false, error:'invalid_orderRef' },400)
  
  // Get transaction record
  console.log('Querying transactions table for order_ref:', orderRef)
  const transaction = await c.env.DB.prepare('SELECT * FROM transactions WHERE order_ref = ? AND transaction_type = "membership"').bind(orderRef).first()
  console.log('Transaction query result:', transaction ? 'FOUND' : 'NOT FOUND', transaction)
  if (!transaction) return c.json({ ok:false, error:'order_not_found' },404)
  
  // Get membership record
  const pending = await c.env.DB.prepare('SELECT * FROM memberships WHERE id = ?').bind(transaction.reference_id).first()
  if (!pending) return c.json({ ok:false, error:'membership_not_found' },404)
  if (pending.status === 'active') {
    // Get user details for account setup check
    const user = await c.env.DB.prepare('SELECT * FROM users WHERE user_id = ?').bind(pending.user_id).first()
    
    // Get card details if auto-renewal is enabled
    let cardLast4 = null
    if (pending.auto_renew === 1 && pending.payment_instrument_id) {
      const instrument = await c.env.DB.prepare('SELECT last_4 FROM payment_instruments WHERE instrument_id = ?')
        .bind(pending.payment_instrument_id).first()
      cardLast4 = instrument?.last_4 || null
    }
    
    // All users now have passwords from registration
    
    return c.json({ 
      ok: true, 
      status: 'already_active',
      plan: pending.plan,
      endDate: pending.end_date,
      amount: transaction.amount,
      currency: transaction.currency || 'GBP',
      autoRenew: pending.auto_renew === 1,
      cardLast4,
      userEmail: user?.email || transaction.email
    })
  }
  
  // Verify payment with SumUp
  let payment; 
  try { payment = await fetchPayment(c.env, transaction.checkout_id) } 
  catch { return c.json({ ok:false, error:'verify_failed' },400) }
  
  if (!isCheckoutPaid(payment)) {
    const currentStatus = payment?.status || 'PENDING'
    const txStatuses = payment?.transactions?.map(t => t.status) || []
    const hasFailed = txStatuses.includes('FAILED') || currentStatus === 'FAILED'
    const hasDeclined = txStatuses.includes('DECLINED') || currentStatus === 'DECLINED'
    console.log('[membership/confirm] Payment not yet paid, status:', currentStatus, 'txStatuses:', txStatuses)

    if (hasFailed || hasDeclined) {
      await c.env.DB.prepare(`
        UPDATE transactions SET payment_status = ?, updated_at = ? WHERE id = ?
      `).bind(hasDeclined ? 'DECLINED' : 'FAILED', toIso(new Date()), transaction.id).run()
    }
    await updateTransactionPaymentMeta(c.env.DB, { transactionId: transaction.id, payment })
    const failedMeta = await c.env.DB.prepare(
      'SELECT sumup_transaction_code, sca_fired FROM transactions WHERE id = ?'
    ).bind(transaction.id).first()
    console.log('[membership/confirm] Payment failed:', {
      orderRef,
      status: currentStatus,
      txStatuses,
      sumup_transaction_code: failedMeta?.sumup_transaction_code || null,
      sca_fired: failedMeta?.sca_fired ?? null
    })

    return c.json({ 
      ok: false, 
      status: hasFailed ? 'FAILED' : hasDeclined ? 'DECLINED' : currentStatus,
      message: hasFailed ? 'Payment failed. Please check your card details and try again.' :
               hasDeclined ? 'Your card was declined. Please use a different payment method.' :
               'Payment is still processing.'
    })
  }

  await updateTransactionPaymentMeta(c.env.DB, { transactionId: transaction.id, payment })
  
  // For tokenization checkouts (SETUP_RECURRING_PAYMENT), the payment amount is a minimal auth (£1)
  // The real amount will be charged separately using the saved payment instrument
  const isTokenizationCheckout = payment.purpose === 'SETUP_RECURRING_PAYMENT'
  
  // Verify amount/currency (skip for tokenization - real charge happens after card is saved)
  if (!isTokenizationCheckout) {
    if (payment.amount != Number(transaction.amount) || (transaction.currency && payment.currency !== transaction.currency)) {
      return c.json({ ok:false, error:'payment_mismatch' },400)
    }
  }
    const s = await getSchema(c.env.DB)
  const identityId = pending.user_id
  const activeExisting = await getActiveMembership(c.env.DB, identityId)
  const svc = await getServiceForPlan(c.env.DB, pending.plan)
  if (!svc) return c.json({ ok:false, error:'plan_not_configured' },400)
  const months = Number(svc.months || 0)
  const baseStart = activeExisting ? new Date(activeExisting.end_date) : new Date()
  const end = addMonths(baseStart, months)
    // Save payment instrument for auto-renewal ONLY if auto_renew is enabled
  let instrumentId = null
  let actualPaymentId = payment.id // Default to the setup payment
    if (pending.auto_renew === 1) {
    instrumentId = await savePaymentInstrument(c.env.DB, identityId, transaction.checkout_id, c.env)
    
    // If we used SETUP_RECURRING_PAYMENT, SumUp will refund the initial charge
    // We need to make an actual charge using the saved payment instrument
    if (instrumentId && payment.purpose === 'SETUP_RECURRING_PAYMENT') {
      console.log('Setup payment detected - charging saved instrument for actual membership payment')
      const charge = await chargeMembershipAfterTokenization(c.env, c.env.DB, {
        identityId,
        membershipId: pending.id,
        membership: pending,
        instrumentId,
        transaction
      })
      if (!charge.ok) {
        console.error('[membership/confirm] Real charge failed:', charge.status)
        return c.json({
          ok: false,
          status: charge.status === 'DECLINED' ? 'DECLINED' : 'FAILED',
          message: charge.status === 'DECLINED'
            ? 'Your card was declined. Please use a different payment method.'
            : 'Payment failed. Please check your card details and try again.'
        })
      }
      actualPaymentId = charge.paymentId
      console.log('Successfully charged saved instrument:', actualPaymentId)
    }
  }
  
  // Update membership status
  await c.env.DB.prepare(`
    UPDATE memberships
    SET status = "active",
        start_date = ?,
        end_date = ?,
        payment_instrument_id = ?
    WHERE id = ?
  `).bind(toIso(baseStart), toIso(end), instrumentId, pending.id).run()

  await supersedeOtherActiveMemberships(c.env.DB, identityId, pending.id)

  await clearFreeTrialChargeScheduling(c.env.DB, { userId: identityId, activeMembershipId: pending.id })

    // Update transaction status
  await c.env.DB.prepare(`
    UPDATE transactions 
    SET payment_status = "PAID",
        payment_id = ?,
        updated_at = ?
    WHERE id = ?
  `).bind(actualPaymentId, toIso(new Date()), transaction.id).run()

  const paidMeta = await c.env.DB.prepare(
    'SELECT sumup_transaction_code, sca_fired FROM transactions WHERE id = ?'
  ).bind(transaction.id).first()
  console.log('[membership/confirm] Payment succeeded:', {
    orderRef,
    payment_id: actualPaymentId,
    sumup_transaction_code: paidMeta?.sumup_transaction_code || null,
    sca_fired: paidMeta?.sca_fired ?? null
  })
  
  // Get user details and send welcome email (don't block if email fails)
  const user = await c.env.DB.prepare('SELECT * FROM users WHERE user_id = ?').bind(identityId).first()
  let emailSent = false
  if (user) {
    try {
      const updatedMembership = { ...pending, end_date: toIso(end) }
      const emailContent = getWelcomeEmail(updatedMembership, user, pending.auto_renew === 1)
      await sendEmail(c.env, { 
        to: user.email, 
        ...emailContent,
        emailType: 'membership_welcome',
        relatedId: pending.id,
        relatedType: 'membership',
        metadata: { plan: pending.plan, auto_renew: pending.auto_renew }
      })
      emailSent = true
      console.log('[membership/confirm] Welcome email sent successfully to:', user.email)
    } catch (emailError) {
      console.error('[membership/confirm] Failed to send welcome email:', emailError)
      // Don't fail the transaction - payment succeeded and membership is active
    }
  }
  // Send admin notification
  try {
    const adminEmailContent = getAdminNotificationEmail('membership', {
      plan: pending.plan,
      customerName: user?.name || 'Customer',
      customerEmail: user?.email || 'unknown@example.com',
      amount: transaction.amount,
      autoRenew: pending.auto_renew === 1,
      membershipId: pending.id,
      orderRef: transaction.order_ref
    })
    
    await sendEmail(c.env, { 
      to: 'admin@dicebastion.com',
      ...adminEmailContent,
      emailType: 'admin_membership_notification',
      relatedId: pending.id,
      relatedType: 'membership',
      metadata: { plan: pending.plan, amount: transaction.amount }
    })
    console.log('[membership/confirm] Admin notification sent successfully')
  } catch (adminEmailError) {
    console.error('[membership/confirm] Failed to send admin notification:', adminEmailError)
    // Don't fail the main transaction if admin email fails
  }
  
  // Get payment instrument details for display
  let cardLast4 = null
  if (instrumentId) {
    const instrument = await c.env.DB.prepare('SELECT last_4 FROM payment_instruments WHERE instrument_id = ? AND user_id = ?')
      .bind(instrumentId, identityId).first()
    cardLast4 = instrument?.last_4 || null
  }
  
  // All users now have passwords from registration
  
  return c.json({ 
    ok: true, 
    status: 'active',
    plan: pending.plan,
    endDate: toIso(end),
    amount: transaction.amount,
    currency: transaction.currency || 'GBP',
    autoRenew: pending.auto_renew === 1,
    cardLast4,
    userEmail: user?.email || transaction.email,
    emailSent,  // Let frontend know if welcome email was sent
    needsAccountSetup: !user?.password_hash
  })
})

// ============================================================================
// FREE TRIAL CONFIRM
// ============================================================================

app.get('/membership/free-trial/confirm', async (c) => {
  const orderRef = c.req.query('orderRef')
  if (!orderRef || !UUID_RE.test(orderRef)) return c.json({ ok: false, error: 'invalid_orderRef' }, 400)

  const transaction = await c.env.DB.prepare('SELECT * FROM transactions WHERE order_ref = ? AND transaction_type = "free_trial"').bind(orderRef).first()
  if (!transaction) return c.json({ ok: false, error: 'order_not_found' }, 404)

  const pending = await c.env.DB.prepare('SELECT * FROM memberships WHERE id = ?').bind(transaction.reference_id).first()
  if (!pending) return c.json({ ok: false, error: 'membership_not_found' }, 404)
  if (pending.status === 'active') {
    const user = await c.env.DB.prepare('SELECT * FROM users WHERE user_id = ?').bind(pending.user_id).first()
    let cardLast4 = null
    if (pending.payment_instrument_id) {
      const instrument = await c.env.DB.prepare('SELECT last_4 FROM payment_instruments WHERE instrument_id = ?')
        .bind(pending.payment_instrument_id).first()
      cardLast4 = instrument?.last_4 || null
    }
    return c.json({
      ok: true,
      status: 'already_active',
      plan: pending.plan,
      endDate: pending.end_date,
      trialEndDate: pending.trial_end_date,
      isFreeTrial: true,
      autoRenew: true,
      cardLast4,
      userEmail: user?.email || transaction.email
    })
  }

  let payment
  try { payment = await fetchPayment(c.env, transaction.checkout_id) }
  catch { return c.json({ ok: false, error: 'verify_failed' }, 400) }

  if (!isCheckoutPaid(payment)) {
    const currentStatus = payment?.status || 'PENDING'
    const txStatuses = payment?.transactions?.map(t => t.status) || []
    const hasFailed = txStatuses.includes('FAILED') || currentStatus === 'FAILED'
    const hasDeclined = txStatuses.includes('DECLINED') || currentStatus === 'DECLINED'
    if ((hasFailed || hasDeclined) && pending.status === 'pending') {
      const now = toIso(new Date())
      await c.env.DB.prepare(`
        DELETE FROM memberships WHERE id = ? AND status = 'pending'
      `).bind(pending.id).run()
      await c.env.DB.prepare(`
        UPDATE transactions SET payment_status = 'failed', updated_at = ?
        WHERE id = ? AND payment_status = 'pending'
      `).bind(now, transaction.id).run()
    }
    await updateTransactionPaymentMeta(c.env.DB, { transactionId: transaction.id, payment })
    const failedMeta = await c.env.DB.prepare(
      'SELECT sumup_transaction_code, sca_fired FROM transactions WHERE id = ?'
    ).bind(transaction.id).first()
    console.log('[free-trial/confirm] Payment failed:', {
      orderRef,
      status: currentStatus,
      txStatuses,
      sumup_transaction_code: failedMeta?.sumup_transaction_code || null,
      sca_fired: failedMeta?.sca_fired ?? null
    })
    return c.json({
      ok: false,
      status: hasFailed ? 'FAILED' : hasDeclined ? 'DECLINED' : currentStatus,
      message: hasFailed ? 'Card verification failed. Please check your card details and try again.' :
               hasDeclined ? 'Your card was declined. Please use a different payment method.' :
               'Card verification is still processing.'
    })
  }

  await updateTransactionPaymentMeta(c.env.DB, { transactionId: transaction.id, payment })

  const identityId = pending.user_id
  const svc = await getServiceForPlan(c.env.DB, pending.plan)
  if (!svc) return c.json({ ok: false, error: 'plan_not_configured' }, 400)

  let instrumentId = null
  instrumentId = await savePaymentInstrument(c.env.DB, identityId, transaction.checkout_id, c.env)

  const now = new Date()
  const trialEnd = addMonths(now, 1)

  await c.env.DB.prepare(`
    UPDATE memberships
    SET status = 'active',
        start_date = ?,
        end_date = ?,
        is_free_trial = 1,
        trial_end_date = ?,
        auto_renew = 1,
        payment_instrument_id = ?
    WHERE id = ?
  `).bind(toIso(now), toIso(trialEnd), toIso(trialEnd), instrumentId, pending.id).run()

  await c.env.DB.prepare(`
    UPDATE transactions
    SET payment_status = 'PAID',
        payment_id = ?,
        updated_at = ?
    WHERE id = ?
  `).bind(payment.id, toIso(now), transaction.id).run()

  const paidMeta = await c.env.DB.prepare(
    'SELECT sumup_transaction_code, sca_fired FROM transactions WHERE id = ?'
  ).bind(transaction.id).first()
  console.log('[free-trial/confirm] Payment succeeded:', {
    orderRef,
    payment_id: payment.id,
    sumup_transaction_code: paidMeta?.sumup_transaction_code || null,
    sca_fired: paidMeta?.sca_fired ?? null
  })

  const user = await c.env.DB.prepare('SELECT * FROM users WHERE user_id = ?').bind(identityId).first()
  let emailSent = false
  if (user) {
    try {
      const updatedMembership = { ...pending, end_date: toIso(trialEnd), trial_end_date: toIso(trialEnd) }
      const emailContent = getFreeTrialWelcomeEmail(updatedMembership, user, svc)
      await sendEmail(c.env, {
        to: user.email,
        ...emailContent,
        emailType: 'free_trial_welcome',
        relatedId: pending.id,
        relatedType: 'membership',
        metadata: { plan: pending.plan, trial_end_date: toIso(trialEnd) }
      })
      emailSent = true
    } catch (emailError) {
      console.error('[free-trial/confirm] Failed to send welcome email:', emailError)
    }
  }

  try {
    const adminEmailContent = getAdminNotificationEmail('membership', {
      plan: pending.plan,
      customerName: user?.name || 'Customer',
      customerEmail: user?.email || 'unknown@example.com',
      amount: '0.00 (Free Trial)',
      autoRenew: true,
      membershipId: pending.id,
      orderRef: transaction.order_ref
    })
    await sendEmail(c.env, {
      to: 'admin@dicebastion.com',
      ...adminEmailContent,
      emailType: 'admin_free_trial_notification',
      relatedId: pending.id,
      relatedType: 'membership',
      metadata: { plan: pending.plan, is_free_trial: true }
    })
  } catch (adminEmailError) {
    console.error('[free-trial/confirm] Failed to send admin notification:', adminEmailError)
  }

  let cardLast4 = null
  if (instrumentId) {
    const instrument = await c.env.DB.prepare('SELECT last_4 FROM payment_instruments WHERE instrument_id = ? AND user_id = ?')
      .bind(instrumentId, identityId).first()
    cardLast4 = instrument?.last_4 || null
  }

  return c.json({
    ok: true,
    status: 'active',
    plan: pending.plan,
    endDate: toIso(trialEnd),
    trialEndDate: toIso(trialEnd),
    isFreeTrial: true,
    autoRenew: true,
    cardLast4,
    userEmail: user?.email || transaction.email,
    emailSent,
    needsAccountSetup: !user?.password_hash
  })
})

// ============================================================================
// SPONSORED MEMBERSHIPS
// ============================================================================

/**
 * Confirm a sponsorship payment and add it to the pool.
 * Shared by GET /membership/sponsor/confirm and the SumUp webhook.
 * @returns {{ ok: true, status: string, message: string, alreadyConfirmed?: boolean }}
 */
async function confirmSponsorshipPayment(db, env, orderRef, paymentOverride = null) {

  const transaction = await db.prepare(
    `SELECT * FROM transactions WHERE order_ref = ? AND transaction_type = 'sponsorship'`
  ).bind(orderRef).first()
  if (!transaction) {
    return { ok: false, error: 'order_not_found', status: 404 }
  }

  const sm = await db.prepare(
    `SELECT * FROM sponsored_memberships WHERE id = ?`
  ).bind(transaction.reference_id).first()
  if (!sm) {
    return { ok: false, error: 'sponsorship_not_found', status: 404 }
  }

  if (sm.status === 'available') {
    return { ok: true, status: 'active', message: 'Sponsorship already active', alreadyConfirmed: true }
  }
  if (sm.status !== 'pending') {
    return { ok: false, error: 'invalid_sponsorship_status', status: 409, sponsorshipStatus: sm.status }
  }

  // Backfill user_id on legacy rows that were created before identity linking.
  if (!transaction.user_id && transaction.email) {
    const ident = await getOrCreateIdentity(db, transaction.email, transaction.name || null)
    if (ident?.id) {
      await db.prepare('UPDATE transactions SET user_id = ?, updated_at = ? WHERE id = ?')
        .bind(ident.id, toIso(new Date()), transaction.id).run()
      transaction.user_id = ident.id
    }
  }

  let payment = paymentOverride
  if (!payment) {
    try {
      payment = await fetchPayment(env, transaction.checkout_id)
    } catch {
      return { ok: false, error: 'verify_failed', status: 400 }
    }
  }

  if (!isCheckoutPaid(payment)) {
    const currentStatus = payment?.status || 'PENDING'
    const txStatuses = payment?.transactions?.map(t => t.status) || []
    const hasFailed = txStatuses.includes('FAILED') || currentStatus === 'FAILED'
    const hasDeclined = txStatuses.includes('DECLINED') || currentStatus === 'DECLINED'
    return {
      ok: false,
      error: 'payment_not_paid',
      status: hasFailed ? 'FAILED' : hasDeclined ? 'DECLINED' : currentStatus,
      message: hasFailed ? 'Payment failed. Please try again.' :
               hasDeclined ? 'Your card was declined.' : 'Payment is still processing.'
    }
  }

  const paymentId = payment.id || payment.payment_id || null
  const now = toIso(new Date())

  await db.batch([
    db.prepare(`UPDATE sponsored_memberships SET status = 'available' WHERE id = ?`).bind(sm.id),
    db.prepare(`
      UPDATE transactions SET payment_status = 'PAID', payment_id = ?, updated_at = ? WHERE id = ?
    `).bind(paymentId, now, transaction.id)
  ])

  return {
    ok: true,
    status: 'active',
    message: 'Thank you! Your sponsorship has been added to the pool.'
  }
}

/**
 * GET /membership/sponsor/pool
 * Returns the number of available sponsored memberships.
 */
app.get('/membership/sponsor/pool', async (c) => {
  try {
    const row = await c.env.DB.prepare(
      `SELECT COUNT(*) as available FROM sponsored_memberships WHERE status = 'available'`
    ).first()
    return c.json({ available: Number(row?.available || 0) })
  } catch (e) {
    console.error('[sponsor/pool] Error:', e)
    return c.json({ available: 0 })
  }
})

/**
 * POST /membership/sponsor/checkout
 * Purchase a sponsorship — creates a SumUp checkout at the quarterly plan price.
 * Does NOT create a membership for the buyer; instead creates a sponsored_membership record.
 */
const sponsorCheckoutRateLimits = new Map()

app.post('/membership/sponsor/checkout', async (c) => {
  try {
    const ip = c.req.header('CF-Connecting-IP')
    const debugMode = ['1','true','yes'].includes(String(c.req.query('debug') || c.env.DEBUG || '').toLowerCase())
    if (!checkRateLimit(ip, sponsorCheckoutRateLimits, 3, 1)) {
      return c.json({ error: 'rate_limit_exceeded', message: 'Too many requests. Please try again in a minute.' }, 429)
    }

    const idem = c.req.header('Idempotency-Key')?.trim()
    const { email, name, privacyConsent, turnstileToken } = await c.req.json()
    if (!email) return c.json({ error: 'missing_fields' }, 400)
    if (!EMAIL_RE.test(email) || email.length > 320) return c.json({ error: 'invalid_email' }, 400)
    if (!privacyConsent) return c.json({ error: 'privacy_consent_required' }, 400)

    // Cloudflare Turnstile check disabled on payment endpoints (was failing) — uncomment to re-enable:
    // const tsOk = await verifyTurnstile(c.env, turnstileToken, ip, debugMode, c)
    // if (!tsOk) return c.json({ error: 'turnstile_failed' }, 403)

    const ident = await getOrCreateIdentity(c.env.DB, email, clampStr(name, 200))
    if (!ident?.id) return c.json({ error: 'identity_error' }, 500)

    // Use the quarterly plan price
    const svc = await getServiceForPlan(c.env.DB, 'quarterly')
    if (!svc) return c.json({ error: 'plan_not_configured' }, 400)
    const amount = Number(svc.amount)
    const currency = svc.currency || 'GBP'

    const order_ref = crypto.randomUUID()

    // Idempotency check (aligned with membership/ticket checkout flows)
    if (idem) {
      const existing = await c.env.DB.prepare(
        `SELECT t.order_ref, t.checkout_id FROM transactions t
         JOIN sponsored_memberships sm ON sm.id = t.reference_id
         WHERE t.transaction_type = 'sponsorship' AND t.user_id = ? AND t.idempotency_key = ?
         ORDER BY t.id DESC LIMIT 1`
      ).bind(ident.id, idem).first()
      if (existing?.checkout_id) {
        return c.json({ orderRef: existing.order_ref, checkoutId: existing.checkout_id, reused: true })
      }
    }

    let checkout
    try {
      checkout = await createCheckout(c.env, {
        amount,
        currency,
        orderRef: order_ref,
        title: 'Dice Bastion – Sponsor a Membership',
        description: 'Quarterly sponsored membership for a community member',
        savePaymentInstrument: false
      })
    } catch (err) {
      console.error('[sponsor/checkout] SumUp error:', err)
      return c.json({ error: 'sumup_checkout_failed', message: String(err?.message || err) }, 502)
    }
    if (!checkout.id) return c.json({ error: 'sumup_missing_id' }, 502)

    // Create pending sponsored_membership record
    const smResult = await c.env.DB.prepare(
      `INSERT INTO sponsored_memberships (purchased_by_email, purchased_by_name, order_ref, amount_paid, status)
       VALUES (?, ?, ?, ?, 'pending') RETURNING id`
    ).bind(email, name || null, order_ref, amount).first()
    const smId = smResult?.id

    // Create transaction record
    await c.env.DB.prepare(
      `INSERT INTO transactions (transaction_type, reference_id, user_id, email, name, order_ref,
                                 checkout_id, amount, currency, payment_status, idempotency_key, consent_at)
       VALUES ('sponsorship', ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
    ).bind(smId, ident.id, email, clampStr(name, 200) || null, order_ref, checkout.id,
           String(amount), currency, idem || null, toIso(new Date())).run()

    return c.json({ orderRef: order_ref, checkoutId: checkout.id })
  } catch (e) {
    console.error('[sponsor/checkout] Error:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

/**
 * GET /membership/sponsor/confirm?orderRef=...
 * Polled by the frontend after SumUp reports success.
 * Verifies payment and marks the sponsored_membership as 'available'.
 */
app.get('/membership/sponsor/confirm', async (c) => {
  const orderRef = c.req.query('orderRef')
  if (!orderRef || !UUID_RE.test(orderRef)) return c.json({ ok: false, error: 'invalid_orderRef' }, 400)

  try {
    const result = await confirmSponsorshipPayment(c.env.DB, c.env, orderRef)
    if (!result.ok) {
      const httpStatus = result.status && typeof result.status === 'number' ? result.status : 400
      return c.json({
        ok: false,
        error: result.error,
        status: typeof result.status === 'string' ? result.status : undefined,
        message: result.message
      }, httpStatus === 404 || httpStatus === 409 ? httpStatus : 400)
    }
    return c.json({ ok: true, status: result.status, message: result.message })
  } catch (e) {
    console.error('[sponsor/confirm] Error:', e)
    return c.json({ ok: false, error: 'internal_error' }, 500)
  }
})

/**
 * POST /membership/sponsor/claim
 * Allows a user without a membership to claim one from the sponsored pool.
 */
app.post('/membership/sponsor/claim', async (c) => {
  try {
    const ip = c.req.header('CF-Connecting-IP')
    const debugMode = ['1','true','yes'].includes(String(c.req.query('debug') || c.env.DEBUG || '').toLowerCase())
    const { email, name, privacyConsent, turnstileToken } = await c.req.json()

    if (!email) return c.json({ error: 'email_required' }, 400)
    if (!EMAIL_RE.test(email) || email.length > 320) return c.json({ error: 'invalid_email' }, 400)
    if (!privacyConsent) return c.json({ error: 'privacy_consent_required' }, 400)

    // Cloudflare Turnstile check disabled on payment endpoints (was failing) — uncomment to re-enable:
    // const tsOk = await verifyTurnstile(c.env, turnstileToken, ip, debugMode, c)
    // if (!tsOk) return c.json({ error: 'turnstile_failed' }, 403)

    // Check user doesn't already have an active membership
    const ident = await getOrCreateIdentity(c.env.DB, email, name || null)
    const activeMembership = await getActiveMembership(c.env.DB, ident.id)
    if (activeMembership) {
      return c.json({ error: 'already_member', message: 'You already have an active membership.' }, 409)
    }

    // Check pool availability
    const poolRow = await c.env.DB.prepare(
      `SELECT id FROM sponsored_memberships WHERE status = 'available' ORDER BY id ASC LIMIT 1`
    ).first()
    if (!poolRow) {
      return c.json({ error: 'none_available', message: 'No sponsored memberships are currently available. Please check back later.' }, 409)
    }

    // Get quarterly plan details for membership duration
    const svc = await getServiceForPlan(c.env.DB, 'quarterly')
    if (!svc) return c.json({ error: 'plan_not_configured' }, 400)
    const months = Number(svc.months || 3)

    // Calculate membership dates
    const now = new Date()
    const end = addMonths(now, months)
    const order_ref = crypto.randomUUID()

    // Create membership record for the claimant
    const mResult = await c.env.DB.prepare(
      `INSERT INTO memberships (user_id, plan, status, start_date, end_date, auto_renew, order_ref)
       VALUES (?, 'quarterly', 'active', ?, ?, 0, ?) RETURNING id`
    ).bind(ident.id, toIso(now), toIso(end), order_ref).first()
    const membershipId = mResult?.id

    // Claim the sponsorship record
    await c.env.DB.prepare(
      `UPDATE sponsored_memberships
       SET status = 'claimed', claimed_by_user_id = ?, claimed_at = ?
       WHERE id = ?`
    ).bind(ident.id, toIso(now), poolRow.id).run()

    // Send welcome email (best-effort)
    try {
      const user = await c.env.DB.prepare('SELECT * FROM users WHERE user_id = ?').bind(ident.id).first()
      if (user) {
        const updatedMembership = { plan: 'quarterly', end_date: toIso(end), auto_renew: 0 }
        const emailContent = getWelcomeEmail(updatedMembership, user, false)
        await sendEmail(c.env, {
          to: user.email,
          ...emailContent,
          emailType: 'membership_welcome',
          relatedId: membershipId,
          relatedType: 'membership',
          metadata: { plan: 'quarterly', sponsored: true }
        })

        // If this is a brand-new user (no password set), send an account setup email
        // so they can log in to view and manage their membership.
        if (!user.password_hash) {
          try {
            const resetToken = crypto.randomUUID() + '-' + crypto.randomUUID()
            const tokenExpiry = toIso(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)) // 7-day window
            await c.env.DB.prepare(`
              INSERT INTO password_reset_tokens (user_id, token, expires_at, used, email_sent, source, created_at)
              VALUES (?, ?, ?, 0, 1, 'modal', ?)
            `).bind(user.user_id, resetToken, tokenExpiry, toIso(now)).run()

            const setupLink = `https://dicebastion.com/reset-password?token=${resetToken}`
            const setupEmailHtml = getAccountCreationInviteEmail(user.name || user.email, user.email, setupLink)
            await sendEmail(c.env, {
              to: user.email,
              subject: 'One More Step – Set Up Your Dice Bastion Account',
              html: setupEmailHtml,
              emailType: 'account_setup_invite',
              relatedId: user.user_id,
              relatedType: 'user',
              metadata: { source: 'sponsored_claim' }
            })
            console.log(`[sponsor/claim] Account setup email sent to new user ${user.email}`)
          } catch (setupErr) {
            console.error('[sponsor/claim] Failed to send account setup email:', setupErr)
          }
        }
      }
    } catch (emailError) {
      console.error('[sponsor/claim] Failed to send welcome email:', emailError)
    }

    return c.json({
      ok: true,
      message: 'Your sponsored membership has been activated.',
      endDate: toIso(end),
      orderRef: order_ref
    })
  } catch (e) {
    console.error('[sponsor/claim] Error:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

// ============================================================================
// END SPONSORED MEMBERSHIPS
// ============================================================================

app.post('/webhooks/sumup', async (c) => {
  const payload = await c.req.json()
  const paymentId = payload?.id
  
  // Verify webhook via payments worker
  try {
    const isValid = await verifyWebhook(c.env, payload)
    if (!isValid) {
      console.warn('Invalid webhook payload')
      return c.json({ error: 'invalid_webhook' }, 401)
    }
  } catch (e) {
    console.error('Webhook verification error:', e)
    return c.json({ error: 'verification_failed' }, 500)
  }
  
  if (!paymentId) return c.json({ ok: false }, 400)

  // Fetch + verify the payment BEFORE marking the webhook processed. SumUp can emit
  // webhooks on non-terminal states; recording those would dedupe (and drop) the later
  // PAID event. Activation is idempotent in every branch, so deferring the mark is safe.
  // SumUp's payload is only { event_type, id }, so the order ref and currency come from
  // the API rather than the (unauthenticated) request body.
  let payment
  try { payment = await fetchPayment(c.env, paymentId) } catch (e) { return c.json({ ok: false, error: 'verify_failed' }, 400) }
  const orderRef = payment?.checkout_reference
  const currency = payment?.currency
  if (!orderRef) return c.json({ ok: false, error: 'missing_checkout_reference' }, 400)
  if (!isCheckoutPaid(payment)) return c.json({ ok: true })

  // Detect if this is a bundle purchase (BUNDLE-{eventId}-{uuid})
  const isBundle = orderRef.startsWith('BUNDLE-')
  const isShopOrder = orderRef.startsWith('ORD-')
  const isDonation = orderRef.startsWith('DON-')
  // Standalone paid event ticket (EVT-{eventId}-{uuid})
  const isTicket = EVT_UUID_RE.test(orderRef)

  const sponsorshipTx = !isBundle && !isShopOrder && !isDonation && !isTicket
    ? await c.env.DB.prepare(
        `SELECT id FROM transactions WHERE order_ref = ? AND transaction_type = 'sponsorship' LIMIT 1`
      ).bind(orderRef).first()
    : null
  const isSponsorship = !!sponsorshipTx

  // Check for duplicate webhook processing (only paid webhooks reach here)
  const webhookId = `${paymentId}-${orderRef}`
  const entityType = isBundle ? 'bundle' : isShopOrder ? 'shop_order' : isDonation ? 'donation' : isTicket ? 'ticket' : isSponsorship ? 'sponsorship' : 'membership'
  const isDuplicate = await checkAndMarkWebhookProcessed(c.env.DB, webhookId, entityType, orderRef)
  if (isDuplicate) {
    console.log(`Duplicate ${entityType} webhook received, skipping processing`)
    return c.json({ ok: true, status: 'already_processed' })
  }

  // ==================== BUNDLE PURCHASE WEBHOOK ====================
  if (isBundle) {
    console.log('[webhook-bundle] Processing bundle order:', orderRef)

    const bundle = await resolveBundleRecords(c.env.DB, orderRef)
    if (!bundle) {
      console.error('[webhook-bundle] Could not resolve bundle records for:', orderRef)
      return c.json({ ok: false, error: 'bundle_records_not_found' }, 404)
    }

    // If already fully activated, skip
    if (bundle.membership.status === 'active' && bundle.ticket.status === 'active') {
      console.log('[webhook-bundle] Already active, skipping')
      return c.json({ ok: true, status: 'already_active' })
    }

    try {
      await confirmBundlePurchase(c.env.DB, c.env, { bundle, paymentId, checkoutId: bundle.transaction.checkout_id })
      console.log('[webhook-bundle] Bundle confirmed for order:', orderRef)
    } catch (err) {
      console.error('[webhook-bundle] Failed to confirm bundle:', err)
      return c.json({ ok: false, error: err.message }, 400)
    }

    return c.json({ ok: true })
  }

  // ==================== SHOP ORDER WEBHOOK ====================
  if (isShopOrder) {
    console.log('[webhook-shop] Processing shop order:', orderRef)
    const shopOrderRow = await c.env.DB.prepare('SELECT * FROM orders WHERE order_number = ?').bind(orderRef).first()
    if (!shopOrderRow) {
      console.warn('[webhook-shop] Order not found for checkout reference:', orderRef)
      return c.json({ ok: true })
    }
    if (isDrinksWalkInOrder(shopOrderRow)) {
      console.log('[webhook-drinks] Processing drinks order:', orderRef)
      try {
        const outcome = await completePaidDrinksOrder(c.env.DB, shopOrderRow, paymentId)
        console.log('[webhook-drinks] Completed drinks order', shopOrderRow.id, outcome)
      } catch (err) {
        console.error('[webhook-drinks] Failed to complete drinks order:', err)
        return c.json({ ok: false, error: String(err?.message || err) }, 400)
      }
      return c.json({ ok: true })
    }
    try {
      const outcome = await completePaidShopOrder(c.env.DB, c.env, shopOrderRow, paymentId)
      console.log('[webhook-shop] Completed shop order', shopOrderRow.id, outcome)
    } catch (err) {
      console.error('[webhook-shop] Failed to complete shop order:', err)
      return c.json({ ok: false, error: String(err?.message || err) }, 400)
    }
    return c.json({ ok: true })
  }

  // ==================== SPONSORSHIP WEBHOOK ====================
  if (isSponsorship) {
    console.log('[webhook-sponsorship] Processing sponsorship order:', orderRef)
    try {
      const result = await confirmSponsorshipPayment(c.env.DB, c.env, orderRef, payment)
      if (!result.ok && result.error !== 'payment_not_paid') {
        console.error('[webhook-sponsorship] Confirm failed:', result.error, orderRef)
        return c.json({ ok: false, error: result.error }, result.status === 404 ? 404 : 400)
      }
      if (result.ok) {
        console.log('[webhook-sponsorship] Sponsorship confirmed for order:', orderRef)
      }
    } catch (err) {
      console.error('[webhook-sponsorship] Failed to confirm sponsorship:', err)
      return c.json({ ok: false, error: String(err?.message || err) }, 400)
    }
    return c.json({ ok: true })
  }

  // ==================== EVENT TICKET WEBHOOK ====================
  // Standalone paid tickets are confirmed server-side here (independent of whether
  // the buyer returns to the /events/confirm thank-you page). Uses the same
  // confirmTicketPurchase() helper as the redirect, so both paths stay in sync.
  if (isTicket) {
    console.log('[webhook-ticket] Processing event ticket order:', orderRef)
    try {
      const result = await confirmTicketPurchase(c.env.DB, c.env, { orderRef, payment })
      if (!result.ok) {
        if (result.notPaid) {
          // Webhook fired on a non-terminal/declined state — ack and wait for the paid event.
          console.log('[webhook-ticket] Payment not paid yet, status:', result.status)
          return c.json({ ok: true, status: result.status })
        }
        console.error('[webhook-ticket] Confirm failed:', result.error, orderRef)
        return c.json({ ok: false, error: result.error }, result.httpStatus || 400)
      }
      console.log('[webhook-ticket] Ticket confirmed for order:', orderRef, result.alreadyActive ? '(already active)' : '')
    } catch (err) {
      console.error('[webhook-ticket] Failed to confirm ticket:', err)
      return c.json({ ok: false, error: String(err?.message || err) }, 400)
    }
    return c.json({ ok: true })
  }

  // ==================== DONATION WEBHOOK ====================
  if (isDonation) {
    console.log('[webhook-donation] Processing donation:', orderRef)
    const donation = await c.env.DB.prepare('SELECT * FROM donations WHERE order_ref = ?').bind(orderRef).first()
    if (!donation) {
      console.warn('[webhook-donation] Donation not found:', orderRef)
      return c.json({ ok: true })
    }
    try {
      const outcome = await completePaidDonation(c.env, donation, payment.id || paymentId, payment)
      console.log('[webhook-donation] Completed donation', donation.id, outcome)
    } catch (err) {
      console.error('[webhook-donation] Failed to complete donation:', err)
      return c.json({ ok: false, error: String(err?.message || err) }, 400)
    }
    return c.json({ ok: true })
  }

  // ==================== REGULAR MEMBERSHIP WEBHOOK ====================
  const pending = await c.env.DB.prepare('SELECT * FROM memberships WHERE order_ref = ?').bind(orderRef).first()
  if (!pending) return c.json({ ok: false, error: 'order_not_found' }, 404)

  // Already activated by the browser confirm path — charging again would double-bill
  if (pending.status === 'active') {
    console.log('[webhook] Membership already active, skipping:', orderRef)
    return c.json({ ok: true, status: 'already_active' })
  }

  const svc = await getServiceForPlan(c.env.DB, pending.plan)
  if (!svc) return c.json({ ok: false, error: 'plan_not_configured' }, 400)
  if (currency && svc.currency && currency !== svc.currency) return c.json({ ok: false, error: 'currency_mismatch' }, 400)
  const now = new Date()
  const s = await getSchema(c.env.DB)
  const identityId = pending.user_id

  // ==================== FREE TRIAL WEBHOOK PATH ====================
  const trialTxForWebhook = await c.env.DB.prepare(`
    SELECT id FROM transactions WHERE order_ref = ? AND transaction_type = 'free_trial' LIMIT 1
  `).bind(orderRef).first()
  if (trialTxForWebhook) {
    console.log('[webhook-free-trial] Processing free trial activation for order:', orderRef)
    const instrumentId = await savePaymentInstrument(c.env.DB, identityId, paymentId, c.env)
    const trialEnd = addMonths(now, 1)

    await c.env.DB.prepare(`
      UPDATE memberships
      SET status = 'active', start_date = ?, end_date = ?, is_free_trial = 1,
          trial_end_date = ?, auto_renew = 1, payment_id = ?, payment_instrument_id = ?
      WHERE id = ?
    `).bind(toIso(now), toIso(trialEnd), toIso(trialEnd), paymentId, instrumentId, pending.id).run()

    const trialTx = await c.env.DB.prepare('SELECT * FROM transactions WHERE order_ref = ? AND transaction_type = "free_trial"').bind(orderRef).first()
    if (trialTx) {
      await c.env.DB.prepare('UPDATE transactions SET payment_status = "PAID", payment_id = ?, updated_at = ? WHERE id = ?')
        .bind(paymentId, toIso(now), trialTx.id).run()
    }

    const user = await c.env.DB.prepare('SELECT * FROM users WHERE user_id = ?').bind(identityId).first()
    if (user) {
      try {
        const updatedMembership = { ...pending, end_date: toIso(trialEnd), trial_end_date: toIso(trialEnd) }
        const emailContent = getFreeTrialWelcomeEmail(updatedMembership, user, svc)
        await sendEmail(c.env, {
          to: user.email,
          ...emailContent,
          emailType: 'free_trial_welcome',
          relatedId: pending.id,
          relatedType: 'membership',
          metadata: { plan: pending.plan, trial_end_date: toIso(trialEnd) }
        })
      } catch (err) { console.error('[webhook-free-trial] Email failed:', err) }
    }
    return c.json({ ok: true })
  }

  // ==================== STANDARD MEMBERSHIP WEBHOOK PATH ====================
  const memberActive = await getActiveMembership(c.env.DB, identityId)
  const baseStart = memberActive ? new Date(memberActive.end_date) : now
  const months = Number(svc.months || 0)
  const start = baseStart
  const end = addMonths(baseStart, months)
  // Get the transaction record to find the real payment amount
  const transaction = await c.env.DB.prepare('SELECT * FROM transactions WHERE order_ref = ? AND transaction_type = "membership"').bind(orderRef).first()
  
  let actualPaymentId = paymentId
  let instrumentId = null
  
  // Save payment instrument and charge actual amount if auto-renewal is enabled
  if (pending.auto_renew === 1) {
    console.log('[webhook] Auto-renewal enabled, saving payment instrument for checkout:', paymentId)
    instrumentId = await savePaymentInstrument(c.env.DB, identityId, paymentId, c.env)
    if (instrumentId) {
      console.log('[webhook] Payment instrument saved successfully:', instrumentId)
      
      // If tokenization checkout, charge the real amount with the saved instrument
      if (payment.purpose === 'SETUP_RECURRING_PAYMENT' && transaction) {
        console.log('[webhook] Tokenization detected - charging saved instrument for actual membership payment')
        const charge = await chargeMembershipAfterTokenization(c.env, c.env.DB, {
          identityId,
          membershipId: pending.id,
          membership: pending,
          instrumentId,
          transaction
        })
        if (!charge.ok) {
          console.error('[webhook] Real charge failed — leaving membership pending:', charge.status)
          return c.json({ ok: true, status: 'charge_failed', chargeStatus: charge.status })
        }
        actualPaymentId = charge.paymentId
        console.log('[webhook] Successfully charged saved instrument:', actualPaymentId)
      }
    } else {
      console.warn('[webhook] Failed to save payment instrument, but membership activation will continue')
    }
  }
  
  // Activate membership with correct payment ID and instrument
  await c.env.DB.prepare('UPDATE memberships SET status = "active", start_date = ?, end_date = ?, payment_id = ?, payment_instrument_id = ? WHERE id = ?')
    .bind(toIso(start), toIso(end), actualPaymentId, instrumentId, pending.id).run()

  await supersedeOtherActiveMemberships(c.env.DB, identityId, pending.id)

  await clearFreeTrialChargeScheduling(c.env.DB, { userId: identityId, activeMembershipId: pending.id })
  
  // Send welcome email (critical - works even if user closed browser)
  const user = await c.env.DB.prepare('SELECT * FROM users WHERE user_id = ?').bind(identityId).first()
  if (user) {
    const updatedMembership = { ...pending, end_date: toIso(end) }
    const emailContent = getWelcomeEmail(updatedMembership, user, pending.auto_renew === 1)
    await sendEmail(c.env, {
      to: user.email,
      ...emailContent,
      emailType: 'membership_welcome',
      relatedId: pending.id,
      relatedType: 'membership',
      metadata: { plan: pending.plan, auto_renew: pending.auto_renew }
    }).catch(err => {
      console.error('Webhook email failed:', err)
      // Don't fail webhook if email fails
    })
  }
    // Send admin notification
  try {
    const adminEmailContent = getAdminNotificationEmail('membership', {
      plan: pending.plan,
      customerName: user?.name || 'Customer',
      customerEmail: user?.email || 'unknown@example.com',
      amount: transaction ? transaction.amount : payment.amount,
      autoRenew: pending.auto_renew === 1,
      membershipId: pending.id,
      orderRef: orderRef
    })
    
    await sendEmail(c.env, { 
      to: 'admin@dicebastion.com',
      ...adminEmailContent,
      emailType: 'admin_membership_notification',
      relatedId: pending.id,
      relatedType: 'membership',
      metadata: { plan: pending.plan, amount: transaction ? transaction.amount : payment.amount }
    }).catch(err => {
      console.error('Webhook admin email failed:', err)
      // Don't fail webhook if admin email fails
    })
  } catch (adminEmailError) {
    console.error('Failed to send admin notification for membership (webhook):', adminEmailError)
  }
  
  return c.json({ ok: true })
})

// ============================================================================
// PUBLIC EVENT ENDPOINTS
// ============================================================================

/** Legacy virtual recurring rows only; materialized sessions use stored event_datetime. */
function eventRowForTicketEmail(ev) {
  const eventForEmail = { ...ev }
  if (Number(ev.is_recurring) === 1 && (ev.series_id == null || ev.series_id === '')) {
    const nextOccurrence = calculateNextOccurrence(ev, new Date())
    if (nextOccurrence) eventForEmail.event_datetime = nextOccurrence.toISOString()
  }
  return eventForEmail
}

function gibraltarOffsetLabel(date) {
  const name = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Gibraltar',
    timeZoneName: 'longOffset',
    hour: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(date).find(p => p.type === 'timeZoneName')?.value || ''
  const match = name.match(/([+-])(\d{1,2})(?::(\d{2}))?/)
  if (!match) return '+01:00'
  return `${match[1]}${match[2].padStart(2, '0')}:${match[3] || '00'}`
}

/** Sessions are stored as UTC instants; one-off admin times are naive wall-clock values. */
function formatPublicEventSchedule(dt, endTime) {
  const raw = String(dt || '').trim()
  if (!raw) return { dateStr: '', timeStr: '', startDateISO: '', endDateISO: '' }
  const zoned = /(?:Z|[+-]\d{2}:\d{2})$/i.test(raw)
  const wall = raw.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/)
  const instant = zoned
    ? new Date(raw)
    : wall
      ? new Date(Date.UTC(+wall[1], +wall[2] - 1, +wall[3], +wall[4], +wall[5], +(wall[6] || 0)))
      : new Date(raw)
  if (Number.isNaN(instant.getTime())) return { dateStr: '', timeStr: '', startDateISO: raw, endDateISO: '' }
  const zone = zoned ? 'Europe/Gibraltar' : 'UTC'
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    weekday: 'long',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(instant)
  const get = (type) => parts.find(p => p.type === type)?.value || ''
  const monthName = instant.toLocaleDateString('en-GB', { month: 'long', timeZone: zone })
  const datePart = `${get('year')}-${get('month')}-${get('day')}`
  const timeStr = `${get('hour')}:${get('minute')}`
  const offset = gibraltarOffsetLabel(instant)
  const endClock = String(endTime || '').trim().slice(0, 5)
  let endDateISO = `${datePart}T${endClock}:00${offset}`
  if (!/^\d{2}:\d{2}$/.test(endClock)) {
    const end = new Date(instant.getTime() + 4 * 60 * 60 * 1000)
    const endParts = new Intl.DateTimeFormat('en-GB', {
      timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
    }).formatToParts(end)
    const g = (type) => endParts.find(p => p.type === type)?.value || '00'
    endDateISO = `${g('year')}-${g('month')}-${g('day')}T${g('hour')}:${g('minute')}:${g('second')}${gibraltarOffsetLabel(end)}`
  }
  return {
    dateStr: `${get('weekday')}, ${Number(get('day'))} ${monthName} ${get('year')}`,
    timeStr,
    startDateISO: `${datePart}T${timeStr}:${get('second') || '00'}${offset}`,
    endDateISO
  }
}

/**
 * Generate an indexable SEO landing page for a shared event link.
 * Contains OG / Twitter / Schema.org metadata for rich previews,
 * plus a lightweight visible page so Google can index it (no redirect).
 * Real users click through or get taken to the full events page via JS.
 */
function generateEventSeoPage(event) {
  const e = s => (s || '').replace(/[<>"]/g, '');
  const site = 'https://dicebastion.com';
  const title = e(event.title || event.event_name || 'Event');
  const slug = event.slug || '';
  const dt = event.event_datetime || '';
  const endTime = event.end_time || '';  // HH:MM format
  const loc = e(event.location || 'Gibraltar Warhammer Club');
  const eventImages = collectEventImageUrls(event, site);
  const img = resolveEventPrimaryImage(event, site);
  const raw = event.seo_description || event.description || '';
  const desc = e(raw.length > 160 ? raw.substring(0, 157) + '...' : raw);
  const fullDesc = e(raw);
  const url = `${site}/events/${slug}`;
  const eventsPage = `${site}/events?open=${encodeURIComponent(slug)}`;
  const priceNum = Number(event.non_membership_price) || 0;
  const priceDisplay = priceNum.toFixed(2);
  const isFree = priceNum === 0;
  const memberPriceNum = Number(event.membership_price) || 0;
  const memberPriceDisplay = memberPriceNum.toFixed(2);
  // Only surface a distinct member price when it actually differs from the standard price.
  const hasMemberPrice = !isFree && memberPriceNum !== priceNum;
  const memberPriceLabel = memberPriceNum === 0 ? 'Free for members' : `£${memberPriceDisplay} members`;
  const organiserName = e(event.seo_organizer || event.organiser || 'Dice Bastion');

  const schedule = formatPublicEventSchedule(dt, endTime);
  const dateStr = schedule.dateStr;
  const timeStr = schedule.timeStr;
  const startDateISO = schedule.startDateISO || dt;
  const endDateISO = schedule.endDateISO;

  // Build Google-compliant Event structured data (JSON-LD)
  // https://developers.google.com/search/docs/appearance/structured-data/event
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'Event',
    'name': title,
    'description': fullDesc || desc,
    'startDate': startDateISO,
    'eventStatus': 'https://schema.org/EventScheduled',
    'eventAttendanceMode': 'https://schema.org/OfflineEventAttendanceMode',
    'location': {
      '@type': 'Place',
      'name': loc,
      'address': {
        '@type': 'PostalAddress',
        'streetAddress': 'Unit 23a Casemates Vaults',
        'addressLocality': 'Gibraltar',
        'postalCode': 'GX11 1AA',
        'addressCountry': 'GI'
      }
    },
    'image': eventImages.length ? eventImages : [img],
    'url': url,
    'offers': hasMemberPrice
      ? [
          {
            '@type': 'Offer',
            'name': 'Member',
            'url': url,
            'price': memberPriceNum,
            'priceCurrency': 'GBP',
            'availability': 'https://schema.org/InStock',
            'validFrom': event.created_at || new Date().toISOString()
          },
          {
            '@type': 'Offer',
            'name': 'Standard',
            'url': url,
            'price': priceNum,
            'priceCurrency': 'GBP',
            'availability': 'https://schema.org/InStock',
            'validFrom': event.created_at || new Date().toISOString()
          }
        ]
      : {
          '@type': 'Offer',
          'url': url,
          'price': priceNum,
          'priceCurrency': 'GBP',
          'availability': 'https://schema.org/InStock',
          'validFrom': event.created_at || new Date().toISOString()
        },
    'organizer': {
      '@type': 'Organization',
      'name': organiserName,
      'url': site
    }
  };

  // Add endDate if end_time is provided (Google strongly recommends this)
  if (endDateISO) {
    schema.endDate = endDateISO;
  }

  // Format end time for display
  let endTimeStr = '';
  if (endTime) {
    try {
      const [h, m] = endTime.split(':');
      endTimeStr = `${h.padStart(2, '0')}:${m.padStart(2, '0')}`;
    } catch {}
  }

  return `<!DOCTYPE html><html lang="en"><head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>${title} | Dice Bastion</title>
<meta name="description" content="${desc}">
<meta property="og:type" content="event"><meta property="og:url" content="${url}">
<meta property="og:title" content="${title}"><meta property="og:description" content="${desc}">
<meta property="og:image" content="${img}"><meta property="og:image:alt" content="${title}">
<meta property="og:site_name" content="Dice Bastion">
<meta property="event:start_time" content="${startDateISO}"><meta property="event:location" content="${loc}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${desc}"><meta name="twitter:image" content="${img}">
<meta name="twitter:image:alt" content="${title}">
<script type="application/ld+json">${JSON.stringify(schema)}</script>
<link rel="canonical" href="${url}">
<link rel="sitemap" type="application/xml" title="Event Image Sitemap" href="${site}/events/sitemap-images.xml">
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#1a1a2e;color:#e0e0e0;min-height:100vh;display:flex;flex-direction:column;align-items:center}
.header{width:100%;padding:1rem 1.5rem;background:#16162a;text-align:center;border-bottom:1px solid #2a2a4a}
.header a{color:#e0e0e0;text-decoration:none;font-size:1.1rem;font-weight:600}
.card{max-width:640px;width:100%;margin:2rem auto;background:#16162a;border-radius:16px;overflow:hidden;border:1px solid #2a2a4a}
.card img{width:100%;height:auto;display:block;max-height:360px;object-fit:cover}
.card-body{padding:1.5rem}
h1{font-size:1.5rem;margin-bottom:.75rem;color:#fff}
.desc{color:#b0b0c0;line-height:1.6;margin-bottom:1.25rem}
.meta{display:flex;flex-wrap:wrap;gap:1rem;margin-bottom:1.5rem}
.meta-item{display:flex;flex-direction:column;gap:.15rem}
.meta-label{font-size:.75rem;text-transform:uppercase;letter-spacing:.05em;color:#808090}
.meta-value{font-size:.95rem;color:#e0e0e0}
.badge{display:inline-block;padding:.2rem .6rem;border-radius:6px;font-size:.8rem;font-weight:600}
.badge-free{background:#064e3b;color:#6ee7b7}
.badge-paid{background:#4a2c0a;color:#fbbf24}
.badge-member{background:#1e3a5f;color:#7cc4fb}
.cta{display:inline-block;padding:.75rem 2rem;background:#7c3aed;color:#fff;text-decoration:none;border-radius:10px;font-weight:600;font-size:1rem;transition:background .2s}
.cta:hover{background:#6d28d9}
.footer{margin-top:auto;padding:1.5rem;text-align:center;font-size:.85rem;color:#606070}
.footer a{color:#a78bfa;text-decoration:none}
</style>
</head><body>
<div class="header"><a href="${site}">Dice Bastion</a></div>
<div class="card">
${img ? `<img src="${img}" alt="${title}" width="885" height="300" loading="eager" decoding="async" fetchpriority="high">` : ''}
<div class="card-body">
<h1>${title}</h1>
${fullDesc ? `<p class="desc">${fullDesc}</p>` : ''}
<div class="meta">
${dateStr ? `<div class="meta-item"><span class="meta-label">Date</span><span class="meta-value">${dateStr}</span></div>` : ''}
${timeStr ? `<div class="meta-item"><span class="meta-label">Time</span><span class="meta-value">${timeStr}${endTimeStr ? ` – ${endTimeStr}` : ''}</span></div>` : ''}
${loc ? `<div class="meta-item"><span class="meta-label">Location</span><span class="meta-value">${loc}</span></div>` : ''}
<div class="meta-item"><span class="meta-label">Price</span><span class="meta-value">${isFree ? '<span class="badge badge-free">Free</span>' : `<span class="badge badge-paid">£${priceDisplay}</span>${hasMemberPrice ? ` <span class="badge badge-member">${memberPriceLabel}</span>` : ''}`}</span></div>
</div>
<a class="cta" href="${eventsPage}">View Event &amp; Register</a>
</div>
</div>
<div class="footer"><a href="${site}/events/">← All Events</a></div>
</body></html>`;
}

// Get all active events (public endpoint)
app.get('/events', async c => {
  try {
    await ensureEventSeriesSchema(c.env.DB)
    const { materialized, legacyTemplates } = await fetchPublicUpcomingEvents(c.env.DB)
    const legacy = processUpcomingEvents(legacyTemplates)
    const combined = [...materialized, ...legacy].sort(
      (a, b) => new Date(a.event_datetime) - new Date(b.event_datetime)
    )
    return c.json(combined)
  } catch (err) {
    console.error('Error fetching events:', err)
    return c.json({ error: 'failed_to_fetch_events' }, 500)  }
})

// Confirm ticket purchase - MUST come before /events/:slug route!
app.get('/events/confirm', async c => {
  try {
    const orderRef = c.req.query('orderRef')
    if (!orderRef) return c.json({ ok:false, error:'invalid_orderRef' },400)
    
    // Check if this is a bundle purchase (BUNDLE-{eventId}-{uuid})
    const isBundle = orderRef.startsWith('BUNDLE-')
    
    if (isBundle) {
      // Handle membership + event bundle confirmation
      const bundle = await resolveBundleRecords(c.env.DB, orderRef)
      if (!bundle) return c.json({ ok:false, error:'bundle_records_not_found' },404)

      const { transaction, membership, ticket, event, membershipId } = bundle

      // If already activated, return success with details for the thank-you page
      if (membership.status === 'active' && ticket.status === 'active') {
        return c.json({ 
          ok: true, 
          status: 'already_active',
          isBundle: true,
          membershipPlan: membership.plan,
          membershipEndDate: membership.end_date,
          eventName: event.event_name,
          eventDate: event.event_datetime,
          amount: transaction.amount,
          currency: transaction.currency || 'GBP'
        })
      }

      // Verify payment
      let payment
      try { 
        payment = await fetchPayment(c.env, transaction.checkout_id)
      } catch (err) { 
        return c.json({ ok:false, error:'verify_failed' },400) 
      }

      if (!isCheckoutPaid(payment)) {
        const currentStatus = payment?.status || 'PENDING'
        // Check if any transaction has a terminal failure state
        const txStatuses = payment?.transactions?.map(t => t.status) || []
        const hasFailed = txStatuses.includes('FAILED') || currentStatus === 'FAILED'
        const hasDeclined = txStatuses.includes('DECLINED') || currentStatus === 'DECLINED'
        return c.json({ 
          ok: false, 
          status: hasFailed ? 'FAILED' : hasDeclined ? 'DECLINED' : currentStatus,
          message: hasFailed ? 'Payment failed. Please try again.' :
                   hasDeclined ? 'Your card was declined. Please use a different payment method.' :
                   'Payment is still processing.'
        })
      }

      // Activate membership + ticket, send emails, admin notification
      try {
        const result = await confirmBundlePurchase(c.env.DB, c.env, {
          bundle, paymentId: payment.id, checkoutId: transaction.checkout_id
        })

        return c.json({ 
          ok: true, 
          status: 'active',
          isBundle: true,
          membershipPlan: membership.plan,
          membershipEndDate: result.endDate,
          autoRenew: membership.auto_renew === 1,
          eventName: event.event_name,
          eventDate: event.event_datetime,
          amount: transaction.amount,
          currency: transaction.currency || 'GBP',
          userEmail: result.user?.email || transaction.email,
          emailSent: result.emailSent,
          needsAccountSetup: result.needsAccountSetup
        })
      } catch (err) {
        console.error('[events/confirm] Bundle confirmation failed:', err)
        return c.json({ ok:false, error: err.message },400)
      }
    }
    
    // Check if this is a free event registration (REG-{eventId}-{ticketId}) or paid ticket (EVT-{eventId}-{uuid})
    const isRegistration = orderRef.startsWith('REG-')
    
    if (isRegistration) {
      // Handle free event registration confirmation
      // Format: REG-{eventId}-{ticketId}
      const parts = orderRef.split('-')
      if (parts.length !== 3) return c.json({ ok:false, error:'invalid_orderRef' },400)
      
      const ticketId = parseInt(parts[2], 10)
      if (isNaN(ticketId)) return c.json({ ok:false, error:'invalid_orderRef' },400)
      
      // Get ticket record
      const ticket = await c.env.DB.prepare('SELECT * FROM tickets WHERE id = ?').bind(ticketId).first()
      if (!ticket) {
        console.log('[events/confirm] Registration ticket not found for id:', ticketId)
        return c.json({ ok:false, error:'ticket_not_found' },404)
      }
      
      console.log('[events/confirm] Registration ticket found:', { id: ticket.id, status: ticket.status, event_id: ticket.event_id })
      
      // Get event details
      const ev = await c.env.DB.prepare('SELECT event_name, event_datetime, is_recurring, recurrence_pattern, series_id FROM events WHERE event_id = ?').bind(ticket.event_id).first()
      if (!ev) return c.json({ ok:false, error:'event_not_found' },404)
      
      const displayDate = eventRowForTicketEmail(ev).event_datetime
      
      return c.json({ 
        ok: true, 
        status: 'active',
        eventName: ev.event_name,
        eventDate: displayDate,
        ticketCount: 1,
        amount: '0.00',
        currency: 'GBP',
        isFree: true
      })
    }
    
    // Handle paid ticket confirmation
    if (!EVT_UUID_RE.test(orderRef)) return c.json({ ok:false, error:'invalid_orderRef' },400)

    // Shared confirmation logic (same code path as the SumUp webhook).
    const result = await confirmTicketPurchase(c.env.DB, c.env, { orderRef })

    if (!result.ok) {
      if (result.notPaid) {
        return c.json({
          ok: false,
          status: result.status,
          message: result.status === 'FAILED' ? 'Payment failed. Please check your card details and try again.' :
                   result.status === 'DECLINED' ? 'Your card was declined. Please use a different payment method.' :
                   'Payment is still processing.'
        })
      }
      return c.json({ ok: false, error: result.error }, result.httpStatus || 400)
    }

    const ev = result.event
    const displayDate = eventRowForTicketEmail(ev).event_datetime

    // Idempotent re-confirm (already active): return the lightweight shape.
    if (result.alreadyActive) {
      return c.json({
        ok: true,
        status: 'already_active',
        eventName: ev.event_name,
        eventDate: displayDate,
        ticketCount: 1,
        amount: result.transaction.amount,
        currency: result.transaction.currency || 'GBP'
      })
    }

    return c.json({
      ok: true,
      status: 'active',
      eventName: ev.event_name,
      eventDate: displayDate,
      ticketCount: 1,
      amount: result.transaction.amount,
      currency: result.transaction.currency || 'GBP',
      userEmail: result.user?.email || result.transaction.email,
      emailSent: result.emailSent,  // Let frontend know if confirmation email was sent
      needsAccountSetup: !result.user?.password_hash
    })
  } catch (error) {
    console.error('[events/confirm] EXCEPTION:', error)
    return c.json({ ok: false, error: 'internal_error', message: error.message, stack: error.stack }, 500)
  }
})

// Dynamic sitemap for event URLs (so Google can discover them)
function formatEventSitemapLastMod(event, today, thirtyDaysAgo) {
  let lastmod
  if (event.updated_at) {
    lastmod = new Date(event.updated_at).toISOString().split('T')[0]
  } else if (event.created_at) {
    lastmod = new Date(event.created_at).toISOString().split('T')[0]
  } else if (event.event_datetime) {
    lastmod = new Date(event.event_datetime).toISOString().split('T')[0]
  } else {
    lastmod = today
  }
  const lastmodDate = new Date(lastmod)
  if (event.is_recurring || lastmodDate < thirtyDaysAgo) {
    lastmod = today
  }
  return lastmod
}

function buildEventsSitemapXml(events) {
  const site = 'https://dicebastion.com'
  const today = new Date().toISOString().split('T')[0]
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
  const rows = events || []

  let indexLastmod = today
  for (const e of rows) {
    const lm = formatEventSitemapLastMod(e, today, thirtyDaysAgo)
    if (lm > indexLastmod) indexLastmod = lm
  }

  const urls = [
    `  <url>\n    <loc>${site}/events/</loc>\n    <lastmod>${indexLastmod}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.9</priority>\n  </url>`
  ]

  for (const e of rows) {
    const lastmod = formatEventSitemapLastMod(e, today, thirtyDaysAgo)
    urls.push(
      `  <url>\n    <loc>${site}/events/${encodeURIComponent(e.slug)}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>\n  </url>`
    )
  }

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>`
}

app.get('/events/sitemap.xml', async c => {
  try {
    await ensureEventSeriesSchema(c.env.DB)
    const { results } = await c.env.DB.prepare(`
      SELECT slug, event_datetime, updated_at, created_at, is_recurring, series_id
      FROM events
      WHERE is_active = 1
        AND slug IS NOT NULL
        AND TRIM(slug) != ''
        AND (series_id IS NULL OR series_id = '')
        AND (
          is_recurring = 1
          OR event_datetime >= datetime('now')
        )
      ORDER BY event_datetime ASC
    `).all()

    const xml = buildEventsSitemapXml(results || [])

    return new Response(xml, {
      status: 200,
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'public, max-age=300, s-maxage=300',
      }
    })
  } catch (err) {
    console.error('Sitemap error:', err)
    return new Response('<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>', {
      status: 200,
      headers: { 'Content-Type': 'application/xml' }
    })
  }
})

const XML_SITEMAP_RESPONSE_HEADERS = {
  'Content-Type': 'application/xml; charset=utf-8',
  'Cache-Control': 'public, max-age=300, s-maxage=300'
}

const EMPTY_IMAGE_SITEMAP_XML = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"></urlset>'

async function fetchBlogSitemapEntries(env) {
  const blogApi = String(env.BLOG_API_URL || 'https://dicebastionblogger-yvfyf.bunny.run').replace(/\/+$/, '')
  const res = await fetch(`${blogApi}/posts/sitemap-entries.json`, {
    headers: { Accept: 'application/json', 'User-Agent': 'DiceBastion-sitemap/1' }
  })
  if (!res.ok) throw new Error(`blog sitemap entries ${res.status}`)
  const data = await res.json()
  return Array.isArray(data?.urls) ? data.urls : []
}

async function fetchBlogImageSitemapEntries(env) {
  const blogApi = String(env.BLOG_API_URL || 'https://dicebastionblogger-yvfyf.bunny.run').replace(/\/+$/, '')
  const res = await fetch(`${blogApi}/posts/sitemap-image-entries.json`, {
    headers: { Accept: 'application/json', 'User-Agent': 'DiceBastion-sitemap/1' }
  })
  if (!res.ok) throw new Error(`blog image sitemap entries ${res.status}`)
  const data = await res.json()
  return Array.isArray(data?.entries) ? data.entries : []
}

/** Blog sitemap index — GSC type "Sitemap Index" (like shop.dicebastion.com/sitemap.xml). */
app.get('/posts/sitemap-index.xml', async c => {
  const site = 'https://dicebastion.com'
  const xml = buildSitemapIndexXml([
    `${site}/posts/sitemap.xml`,
    `${site}/posts/sitemap-images.xml`
  ])
  return new Response(xml, { status: 200, headers: XML_SITEMAP_RESPONSE_HEADERS })
})

/** Blog page sitemap — built in Worker (same XML path as /events/sitemap.xml). */
app.get('/posts/sitemap.xml', async c => {
  try {
    const urls = await fetchBlogSitemapEntries(c.env)
    const xml = buildUrlsetSitemapXml(urls)
    return new Response(xml, { status: 200, headers: XML_SITEMAP_RESPONSE_HEADERS })
  } catch (err) {
    console.error('[posts sitemap] error:', err)
    return new Response(
      '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>',
      { status: 200, headers: XML_SITEMAP_RESPONSE_HEADERS }
    )
  }
})

/** Blog image sitemap — built in Worker (same XML path as /events/sitemap-images.xml). */
app.get('/posts/sitemap-images.xml', async c => {
  try {
    const entries = await fetchBlogImageSitemapEntries(c.env)
    const xml = buildImageSitemapXml(entries)
    return new Response(xml, { status: 200, headers: XML_SITEMAP_RESPONSE_HEADERS })
  } catch (err) {
    console.error('[posts sitemap-images] error:', err)
    return new Response(EMPTY_IMAGE_SITEMAP_XML, { status: 200, headers: XML_SITEMAP_RESPONSE_HEADERS })
  }
})

app.get('/events/sitemap-images.xml', async c => {
  try {
    const site = 'https://dicebastion.com'
    const { results } = await c.env.DB.prepare(`
      SELECT slug, event_name, seo_image, image_url, image_url_card, image_url_hero
      FROM events
      WHERE is_active = 1
        AND slug IS NOT NULL
        AND TRIM(slug) != ''
        AND (event_datetime >= datetime('now') OR is_recurring = 1)
      ORDER BY event_datetime ASC
    `).all()

    const entries = (results || []).map((event) => ({
      pageUrl: `${site}/events/${encodeURIComponent(event.slug)}`,
      title: event.event_name || event.slug,
      images: collectEventImageUrls(event, site)
    }))

    const xml = buildImageSitemapXml(entries)

    return new Response(xml, {
      status: 200,
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'public, max-age=300, s-maxage=300',
      }
    })
  } catch (err) {
    console.error('Event image sitemap error:', err)
    return new Response('<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"></urlset>', {
      status: 200,
      headers: { 'Content-Type': 'application/xml; charset=utf-8' }
    })
  }
})

// Get single event by slug (public endpoint)
// Serves SEO HTML for browsers (crawlers, shared links), JSON for API calls
app.get('/events/:slug', async c => {
  try {
    const slug = c.req.param('slug')
    
    if (!slug || slug.includes('.')) {
      return c.json({ error: 'not_found' }, 404)
    }

    await ensureEventSeriesSchema(c.env.DB)
    const resolved = await resolvePublicEventBySlug(c.env.DB, slug)
    const accept = c.req.header('Accept') || ''
    const wantsHtml = accept.includes('text/html') && !accept.includes('application/json')
    const host = c.req.header('Host') || ''
    if (resolved.error === 'not_found') {
      // Inactive (cancelled/archived) events get a 410 so Google deindexes and
      // stops recrawling; unknown slugs get a clean 404. A redirect to /events/
      // would be treated as a soft 404.
      const row = await c.env.DB.prepare('SELECT is_active FROM events WHERE slug = ?').bind(slug).first()
      if (row && Number(row.is_active) === 0) {
        return new Response(await gonePageBody('main'), {
          status: 410,
          headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=86400' }
        })
      }
      if (wantsHtml) {
        return new Response(notFoundPageHtml('event', 'https://dicebastion.com/events/', 'View all events'), {
          status: 404,
          headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=3600' }
        })
      }
      return c.json({ error: 'not_found' }, 404)
    }
    // Deindex ended/past events the same way as removed products: a 410 on the
    // URL itself (a redirect would be a soft 404). HTML clients and bots get the
    // real /410 page; API clients keep the JSON error.
    if (resolved.error === 'event_ended') {
      if (wantsHtml || host.includes('dicebastion.com')) {
        return new Response(await gonePageBody('main'), {
          status: 410,
          headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=86400' }
        })
      }
      return c.json({ error: 'event_ended' }, 404)
    }

    const publicEvent = resolved.event
    const isPastOneOff = publicEvent && !Number(publicEvent.is_recurring) &&
      publicEvent.event_datetime && new Date(publicEvent.event_datetime) < new Date()
    if (isPastOneOff) {
      if (wantsHtml || host.includes('dicebastion.com')) {
        return new Response(await gonePageBody('main'), {
          status: 410,
          headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=86400' }
        })
      }
      return c.json({ error: 'event_ended' }, 404)
    }
    if (wantsHtml || host.includes('dicebastion.com')) {
      const html = generateEventSeoPage(publicEvent)
      return new Response(html, {
        status: 200,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-cache, must-revalidate',
        }
      })
    }

    return c.json(publicEvent)
  } catch (err) {
    console.error('Error fetching event:', err)
    return c.json({ error: 'failed_to_fetch_event' }, 500)
  }
})

// Create free event registration (no payment required)
app.post('/events/:id/register', async c => {
  try {
    const id = c.req.param('id')
    if (!id || isNaN(Number(id))) return c.json({ error:'invalid_event_id' },400)
    const evId = Number(id)
    const ip = c.req.header('CF-Connecting-IP')
    const debugMode = ['1','true','yes'].includes(String(c.req.query('debug') || c.env.DEBUG || '').toLowerCase())
    
    // Rate limiting: 5 requests per minute per IP
    if (!checkRateLimit(ip, eventCheckoutRateLimits, 5, 1)) {
      return c.json({ error: 'rate_limit_exceeded', message: 'Too many registration requests. Please try again in a minute.' }, 429)
    }
    
    const { email, name, turnstileToken } = await c.req.json()
    if (!email) return c.json({ error:'email_required' },400)
    if (!EMAIL_RE.test(email)) return c.json({ error:'invalid_email' },400)
    if (!name || name.trim().length === 0) return c.json({ error:'name_required' },400)
    if (name && name.length > 200) return c.json({ error:'name_too_long' },400)

    // Turnstile verification (optional – donate page skips it)
    // Cloudflare Turnstile check disabled (was failing) — uncomment to re-enable:
    // if (turnstileToken) {
    //   const tsOk = await verifyTurnstile(c.env, turnstileToken, ip, debugMode, c)
    //   if (!tsOk) return c.json({ error:'turnstile_failed' },403)
    // }

    const ev = await c.env.DB.prepare('SELECT * FROM events WHERE event_id = ?').bind(evId).first()
    if (!ev) return c.json({ error:'event_not_found' },404)

    const bookable = await assertBookableEventRow(c.env.DB, ev)
    if (!bookable.ok) {
      return c.json({ error: bookable.error, message: bookable.message }, 400)
    }
    
    // Get or create identity to check membership status
    const ident = await getOrCreateIdentity(c.env.DB, email, clampStr(name,200))
    if (!ident || typeof ident.id === 'undefined' || ident.id === null) {
      console.error('identity missing id', ident)
      return c.json({ error:'identity_error' },500)
    }
    
    // Check user's membership status and calculate applicable price
    const isActive = !!(await getActiveMembership(c.env.DB, ident.id))
    const memberPrice = Number(ev.membership_price || 0)
    const nonMemberPrice = Number(ev.non_membership_price || 0)
    const applicablePrice = isActive ? memberPrice : nonMemberPrice
    
    // Only allow free registration if user's applicable price is 0
    if (applicablePrice > 0) {
      return c.json({ error:'event_requires_payment', message: `This event costs £${applicablePrice.toFixed(2)} for you. Please use the checkout flow.` },400)
    }
    
    if (ev.capacity && ev.tickets_sold >= ev.capacity) {
      return c.json({ error:'event_full' },409)
    }

    const s = await getSchema(c.env.DB)
    await migrateToTransactions(c.env.DB)
    
    // Multiple registrations are now allowed - duplicate check removed// Create ticket record with status 'active' (no payment needed)
    const colParts = ['event_id', 'user_id', 'status', 'created_at']
    const bindVals = [evId, ident.id, 'active', toIso(new Date())]
    
    const placeholders = colParts.map(()=>'?').join(',')
    const ticketResult = await c.env.DB.prepare(
      `INSERT INTO tickets (${colParts.join(',')}) VALUES (${placeholders}) RETURNING id`
    ).bind(...bindVals).first()
    const ticketId = ticketResult?.id || (await c.env.DB.prepare('SELECT last_insert_rowid() as id').first()).id

    console.log('[FREE EVENT REGISTRATION] Ticket created with ID:', ticketId)

    // Increment tickets_sold count
    await c.env.DB.prepare(
      'UPDATE events SET tickets_sold = tickets_sold + 1 WHERE event_id = ? AND (capacity IS NULL OR tickets_sold < capacity)'
    ).bind(evId).run()
    
    const eventForEmail = eventRowForTicketEmail(ev)
    
    const emailContent = getTicketConfirmationEmail(eventForEmail, ident, {
      email, 
      name: ident.name || name,
      amount: '0.00',
      currency: 'GBP',
      order_ref: null  // No order ref for free registrations
    })
    
    console.log('[FREE EVENT REGISTRATION] Sending email to:', email)
    
    await sendEmail(c.env, {
      to: email, 
      ...emailContent,
      emailType: 'event_registration_confirmation',
      relatedId: ticketId,
      relatedType: 'ticket',
      metadata: { event_id: evId, event_name: ev.event_name }
    })
      // Send admin notification
    try {
      const adminEmailContent = getAdminNotificationEmail('event_registration', {
        eventName: ev.event_name,
        customerName: ident.name || 'Customer',
        customerEmail: email,
        eventDate: ev.event_datetime,
        ticketId: ticketId,
        isFree: true
      })
      
      console.log('[FREE EVENT REGISTRATION] Sending admin notification')
      
      await sendEmail(c.env, { 
        to: 'admin@dicebastion.com',
        ...adminEmailContent,
        emailType: 'admin_event_notification',
        relatedId: ticketId,
        relatedType: 'ticket',
        metadata: { event_id: evId, event_name: ev.event_name }
      })
    } catch (adminEmailError) {
      console.error('Failed to send admin notification for event registration:', adminEmailError)
      // Don't fail the main registration if admin email fails
    }
      console.log('[FREE EVENT REGISTRATION] Registration complete, returning ticketId:', ticketId)
    
    // All users now have passwords from registration
    
    return c.json({ 
      success: true,
      registered: true,
      eventName: ev.event_name,
      eventDate: ev.event_datetime,
      ticketId: ticketId,
      userEmail: email,
      needsAccountSetup: !ident.password_hash
    })
  } catch (e) {
    const debugMode = ['1','true','yes'].includes(String(c.req.query('debug') || c.env.DEBUG || '').toLowerCase())
    console.error('event registration error', e)
    return c.json(debugMode ? { error:'internal_error', detail: String(e), stack: String(e?.stack||'') } : { error:'internal_error' },500)
  }
})

// ============================================================================
// ADMIN MEMBERSHIP MANAGEMENT ENDPOINT
// ============================================================================

// Get memberships (admin only)
app.get('/admin/memberships', async c => {
  try {
    const sessionToken = c.req.header('X-Session-Token')
    
    if (!sessionToken) {
      return c.json({ error: 'no_session_token' }, 401)
    }
    
    const now = toIso(new Date())
    const session = await c.env.DB.prepare(`
      SELECT s.*, u.is_admin, u.is_active
      FROM user_sessions s
      JOIN users u ON s.user_id = u.user_id
      WHERE s.session_token = ? AND s.expires_at > ? AND u.is_active = 1 AND u.is_admin = 1
    `).bind(sessionToken, now).first()
    
    if (!session) {
      return c.json({ error: 'unauthorized' }, 401)
    }
    
    // Get filter parameter
    const url = new URL(c.req.url)
    const filter = url.searchParams.get('filter') || 'all'
      // Build query based on filter
    let whereClause = ''
    const thirtyDaysFromNow = toIso(new Date(Date.now() + 1 * 24 * 60 * 60 * 1000))
    
    if (filter === 'active') {
      whereClause = `WHERE m.status = 'active' AND m.end_date > '${now}'`
    } else if (filter === 'expiring') {
      whereClause = `WHERE m.status = 'active' AND m.end_date > '${now}' AND m.end_date <= '${thirtyDaysFromNow}'`
    } else if (filter === 'expired') {
      whereClause = `WHERE m.status = 'active' AND m.end_date <= '${now}'`
    } else {
      whereClause = `WHERE m.status IN ('active', 'pending')`
    }
    
    // Get memberships with user details
    const memberships = await c.env.DB.prepare(`
      SELECT 
        m.id,
        m.user_id,
        m.plan,
        m.status,
        m.start_date,
        m.end_date,
        m.auto_renew,
        m.amount,
        m.currency,
        m.order_ref,
        u.email,
        u.name
      FROM memberships m
      JOIN users u ON m.user_id = u.user_id
      ${whereClause}
      ORDER BY m.end_date ASC
    `).all()
    
    // Calculate stats
    const statsData = await c.env.DB.prepare(`
      SELECT 
        COUNT(CASE WHEN status = 'active' AND end_date > ? THEN 1 END) as total_active,
        COUNT(CASE WHEN status = 'active' AND end_date > ? AND end_date <= ? THEN 1 END) as expiring_soon,
        COUNT(CASE WHEN auto_renew = 1 AND status = 'active' AND end_date > ? THEN 1 END) as auto_renew_count,
        SUM(CASE 
          WHEN status = 'active' AND end_date > ? THEN 
            CASE 
              WHEN plan = 'monthly' THEN 10.00
              WHEN plan = 'quarterly' THEN 8.33
              WHEN plan = 'annual' THEN 7.50
              ELSE 0 
            END
          ELSE 0 
        END) as monthly_revenue
      FROM memberships
    `).bind(now, now, thirtyDaysFromNow, now, now).first()
    
    const stats = {
      total_active: statsData.total_active || 0,
      expiring_soon: statsData.expiring_soon || 0,
      auto_renew_count: statsData.auto_renew_count || 0,
      monthly_revenue: statsData.monthly_revenue ? Math.round(statsData.monthly_revenue * 100) / 100 : 0
    }
    
    return c.json({
      success: true,
      memberships: memberships.results || [],
      stats
    })
    
  } catch (error) {
    console.error('Error fetching memberships:', error)
    return c.json({ 
      success: false, 
      error: error.message 
    }, 500)  }
})

// ============================================================================
// ADMIN RECENT ACTIVITY ENDPOINT
// ============================================================================

app.get('/admin/recent-activity', requireAdmin, async c => {
  try {
    const db = c.env.DB
    const url = new URL(c.req.url)
    const days = Math.min(Math.max(parseInt(url.searchParams.get('days') || '30', 10) || 30, 1), 90)
    const limit = Math.min(Math.max(parseInt(url.searchParams.get('limit') || '100', 10) || 100, 1), 200)
    const since = `datetime('now', '-${days} days')`

    async function runActivityQuery(sql) {
      try {
        const rows = await db.prepare(sql).all()
        return rows.results || []
      } catch (e) {
        console.warn('[admin/recent-activity] sub-query failed:', e.message)
        return []
      }
    }

    // D1 limits compound SELECT to 5 UNION terms — run separate queries and merge in JS.
    const chunks = await Promise.all([
      runActivityQuery(`
        SELECT 'account_created' AS activity_type, u.created_at AS occurred_at,
          u.email AS email, u.name AS name, NULL AS detail, NULL AS amount, NULL AS currency, u.user_id AS ref_id
        FROM users u WHERE datetime(u.created_at) >= ${since}
      `),
      runActivityQuery(`
        SELECT 'membership_new' AS activity_type, COALESCE(m.start_date, m.created_at) AS occurred_at,
          u.email, u.name, m.plan AS detail, m.amount, m.currency, m.id AS ref_id
        FROM memberships m JOIN users u ON m.user_id = u.user_id
        WHERE m.status = 'active' AND m.start_date IS NOT NULL
          AND datetime(COALESCE(m.start_date, m.created_at)) >= ${since}
      `),
      runActivityQuery(`
        SELECT 'membership_expired' AS activity_type, m.end_date AS occurred_at,
          u.email, u.name, m.plan AS detail, NULL AS amount, NULL AS currency, m.id AS ref_id
        FROM memberships m JOIN users u ON m.user_id = u.user_id
        WHERE m.end_date IS NOT NULL AND datetime(m.end_date) < datetime('now')
          AND datetime(m.end_date) >= ${since}
      `),
      runActivityQuery(`
        SELECT 'event_purchase' AS activity_type, tr.created_at AS occurred_at,
          COALESCE(tr.email, u.email) AS email, COALESCE(tr.name, u.name) AS name,
          e.event_name AS detail, tr.amount, tr.currency, tr.id AS ref_id
        FROM transactions tr
        LEFT JOIN tickets t ON tr.reference_id = t.id
        LEFT JOIN events e ON t.event_id = e.event_id
        LEFT JOIN users u ON tr.user_id = u.user_id
        WHERE tr.transaction_type IN ('ticket', 'event_membership_bundle')
          AND UPPER(COALESCE(tr.payment_status, '')) = 'PAID'
          AND datetime(tr.created_at) >= ${since}
      `),
      runActivityQuery(`
        SELECT 'event_registration' AS activity_type, t.created_at AS occurred_at,
          u.email, u.name, e.event_name AS detail, NULL AS amount, NULL AS currency, t.id AS ref_id
        FROM tickets t
        JOIN users u ON t.user_id = u.user_id
        JOIN events e ON t.event_id = e.event_id
        LEFT JOIN transactions tr ON tr.reference_id = t.id
          AND tr.transaction_type IN ('ticket', 'event_membership_bundle')
          AND UPPER(COALESCE(tr.payment_status, '')) = 'PAID'
        WHERE t.status = 'active' AND tr.id IS NULL AND datetime(t.created_at) >= ${since}
      `),
      runActivityQuery(`
        SELECT 'shop_order' AS activity_type, COALESCE(o.completed_at, o.created_at) AS occurred_at,
          o.email, o.name, o.order_number AS detail, CAST(o.total AS TEXT) AS amount, o.currency, o.id AS ref_id
        FROM orders o
        WHERE UPPER(COALESCE(o.payment_status, '')) = 'PAID'
          AND datetime(COALESCE(o.completed_at, o.created_at)) >= ${since}
      `),
      runActivityQuery(`
        SELECT 'donation' AS activity_type, tr.created_at AS occurred_at,
          tr.email, tr.name, d.campaign AS detail, tr.amount, tr.currency, tr.id AS ref_id
        FROM transactions tr
        LEFT JOIN donations d ON d.order_ref = tr.order_ref
        WHERE tr.transaction_type = 'donation'
          AND UPPER(COALESCE(tr.payment_status, '')) = 'PAID'
          AND datetime(tr.created_at) >= ${since}
      `),
      runActivityQuery(`
        SELECT 'sponsorship' AS activity_type, COALESCE(sm.claimed_at, sm.purchased_at) AS occurred_at,
          COALESCE(u.email, sm.purchased_by_email) AS email,
          COALESCE(u.name, sm.purchased_by_name) AS name,
          CASE WHEN sm.status = 'claimed' THEN 'claimed' ELSE 'purchased' END AS detail,
          CAST(sm.amount_paid AS TEXT) AS amount, 'GBP' AS currency, sm.id AS ref_id
        FROM sponsored_memberships sm
        LEFT JOIN users u ON sm.claimed_by_user_id = u.user_id
        WHERE sm.status IN ('available', 'claimed')
          AND datetime(COALESCE(sm.claimed_at, sm.purchased_at)) >= ${since}
      `)
    ])

    const merged = chunks.flat().sort((a, b) => {
      const ta = Date.parse(a.occurred_at || '') || 0
      const tb = Date.parse(b.occurred_at || '') || 0
      return tb - ta
    })

    const activities = merged.slice(0, limit).map(row => {
      let displayAmount = null
      if (row.amount != null && row.amount !== '') {
        const n = parseFloat(row.amount)
        if (row.activity_type === 'shop_order') {
          displayAmount = Number.isFinite(n) ? (n / 100).toFixed(2) : null
        } else if (Number.isFinite(n)) {
          displayAmount = n.toFixed(2)
        }
      }
      return {
        ...row,
        display_amount: displayAmount,
        currency: row.currency || 'GBP'
      }
    })

    return c.json({ success: true, activities, days, limit })
  } catch (error) {
    console.error('[admin/recent-activity] ERROR:', error)
    return c.json({ error: 'internal_error', message: error.message }, 500)
  }
})

// ============================================================================
// ADMIN CRON JOB LOGS ENDPOINT
// ============================================================================

// Get cron job logs (admin only)
app.get('/admin/cron-logs', async c => {
  try {
    const sessionToken = c.req.header('X-Session-Token')
    
    if (!sessionToken) {
      return c.json({ error: 'no_session_token' }, 401)
    }
    
    const now = toIso(new Date())
    const session = await c.env.DB.prepare(`
      SELECT s.*, u.is_admin, u.is_active
      FROM user_sessions s
      JOIN users u ON s.user_id = u.user_id
      WHERE s.session_token = ? AND s.expires_at > ? AND u.is_active = 1 AND u.is_admin = 1
    `).bind(sessionToken, now).first()
    
    if (!session) {
      return c.json({ error: 'unauthorized' }, 401)
    }
    
    // Get query parameters
    const url = new URL(c.req.url)
    const jobName = url.searchParams.get('job_name') // Optional filter by job name
    const limit = parseInt(url.searchParams.get('limit') || '100')
    const offset = parseInt(url.searchParams.get('offset') || '0')
    
    // Build query
    let query = `
      SELECT 
        log_id,
        job_name,
        started_at,
        completed_at,
        status,
        records_processed,
        records_succeeded,
        records_failed,
        error_message,
        details
      FROM cron_job_log
    `
    const params = []
    
    if (jobName) {
      query += ` WHERE job_name = ?`
      params.push(jobName)
    }
    
    query += ` ORDER BY started_at DESC LIMIT ? OFFSET ?`
    params.push(limit, offset)
    
    const logs = await c.env.DB.prepare(query).bind(...params).all()
    
    // Get summary stats for each job type
    const summaryQuery = `
      SELECT 
        job_name,
        COUNT(*) as total_runs,
        SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed,
        SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed,
        SUM(CASE WHEN status = 'partial' THEN 1 ELSE 0 END) as partial,
        MAX(started_at) as last_run,
        SUM(records_processed) as total_processed,
        SUM(records_succeeded) as total_succeeded,
        SUM(records_failed) as total_failed
      FROM cron_job_log
      WHERE started_at > datetime('now', '-7 days')
      GROUP BY job_name
    `
    const summary = await c.env.DB.prepare(summaryQuery).all()
    
    return c.json({
      success: true,
      logs: logs.results || [],
      summary: summary.results || [],
      pagination: {
        limit,
        offset,
        count: logs.results?.length || 0
      }
    })
  } catch (error) {
    console.error('[Cron Logs] ERROR:', error)
    return c.json({ error: 'internal_error', message: error.message }, 500)  }
})

// ============================================================================
// ADMIN ACCOUNTS (owner-only sales report)
// ============================================================================

app.get('/admin/accounts/sales', requireAdmin, requireAccountsOwner, async c => {
  try {
    const url = new URL(c.req.url)
    const from = parseAccountsIsoDate(url.searchParams.get('from'))
    const to = parseAccountsIsoDate(url.searchParams.get('to'))
    if (!from || !to) {
      return c.json({ error: 'invalid_date_range' }, 400)
    }
    if (from > to) {
      return c.json({ error: 'from_after_to' }, 400)
    }
    const fromMs = Date.parse(`${from}T00:00:00Z`)
    const toMs = Date.parse(`${to}T00:00:00Z`)
    if (toMs - fromMs > 400 * 24 * 60 * 60 * 1000) {
      return c.json({ error: 'range_too_long' }, 400)
    }
    return c.json(await collectClubSales(c.env.DB, from, to))
  } catch (error) {
    console.error('[admin/accounts/sales] ERROR:', error)
    return c.json({ error: 'internal_error' }, 500)
  }
})

/** Club invoice PDF for a period: drinks, memberships, renewals, bundle parts, donations. */
app.get('/admin/accounts/invoice', requireAdmin, requireAccountsOwner, async c => {
  try {
    const url = new URL(c.req.url)
    const from = parseAccountsIsoDate(url.searchParams.get('from'))
    const to = parseAccountsIsoDate(url.searchParams.get('to'))
    if (!from || !to) {
      return c.json({ error: 'invalid_date_range' }, 400)
    }
    if (from > to) {
      return c.json({ error: 'from_after_to' }, 400)
    }
    const sales = await collectClubSales(c.env.DB, from, to)
    const pdf = buildClubInvoicePdf(sales)
    return new Response(pdf, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="dicebastion-club-invoice-${from}-to-${to}.pdf"`
      }
    })
  } catch (error) {
    console.error('[admin/accounts/invoice] ERROR:', error)
    return c.json({ error: 'internal_error' }, 500)
  }
})

/** Pull SumUp payout fees into D1 for the selected date range (owner Accounts). */
app.post('/admin/accounts/sync-sumup-fees', requireAdmin, requireAccountsOwner, async c => {
  try {
    const body = await c.req.json().catch(() => ({}))
    const from = parseAccountsIsoDate(body.from || c.req.query('from'))
    const to = parseAccountsIsoDate(body.to || c.req.query('to'))
    if (!from || !to) {
      return c.json({ error: 'invalid_date_range' }, 400)
    }
    if (from > to) {
      return c.json({ error: 'from_after_to' }, 400)
    }
    const result = await syncSumUpPayouts(c.env, from, to)
    return c.json({ success: true, ...result })
  } catch (error) {
    console.error('[admin/accounts/sync-sumup-fees] ERROR:', error)
    return c.json({ error: 'sync_failed', message: String(error?.message || error) }, 502)
  }
})

// ============================================================================
// SHOP AND EVENTS ACCOUNTS (stock batches, bills, expenses, P&L, balance sheet)
// ============================================================================

const LEDGER_ERROR_STATUS = {
  product_not_found: 404,
  bill_not_found: 404,
  session_not_found: 404,
  line_not_found: 404,
  insufficient_stock: 409,
  line_already_used: 409,
  unsupported_file: 415,
  missing_settlement: 400,
  missing_foreign_cost: 400,
  invalid_settlement: 400,
  zero_foreign_total: 400,
  allocation_failed: 400,
  missing_receipt: 400,
  receipt_not_found: 404,
  invalid_kind: 400,
  invalid_id: 400,
  invalid_item: 400,
  no_items: 400,
  not_found: 404,
  not_owed_to_owner: 409
}

function ledgerText(value, max) {
  const s = String(value == null ? '' : value).trim()
  return s ? s.slice(0, max) : null
}

function ledgerPaid(body) {
  const paidDate = body.paid_date === null || body.paid_date === '' ? null : parseLedgerDate(body.paid_date)
  if (body.paid_date && !paidDate) return { error: 'invalid_paid_date' }
  const paidFrom = paidDate ? (PAID_FROM.includes(body.paid_from) ? body.paid_from : 'bank') : null
  return { paidDate, paidFrom }
}

// Any admin can receive stock so new deliveries are costed; reports stay owner-only.
app.post('/admin/stock/receive', requireAdmin, async c => {
  try {
    const body = await c.req.json().catch(() => ({}))
    const result = await receiveStock(c.env.DB, body)
    if (result.error) return c.json(result, LEDGER_ERROR_STATUS[result.error] || 400)
    invalidateProductCategoryMetaCache()
    return c.json({ success: true, ...result })
  } catch (e) {
    console.error('[stock/receive] ERROR:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.post('/admin/stock/write-off', requireAdmin, requireAccountsOwner, async c => {
  try {
    const body = await c.req.json().catch(() => ({}))
    const result = await writeOffStock(c.env.DB, body)
    if (result.error) return c.json(result, LEDGER_ERROR_STATUS[result.error] || 400)
    invalidateProductCategoryMetaCache()
    return c.json({ success: true, ...result })
  } catch (e) {
    console.error('[stock/write-off] ERROR:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

/** Undo a manual write-off: the items go back into stock (and their batch) and the movement is removed. */
app.post('/admin/stock/write-offs/:id/undo', requireAdmin, requireAccountsOwner, async c => {
  try {
    const id = parseInt(c.req.param('id'), 10)
    if (!id) return c.json({ error: 'invalid_id' }, 400)
    await ensureLedgerSchema(c.env.DB)
    const movement = await c.env.DB.prepare(`
      SELECT id, product_id, quantity, lot_id, reason
      FROM stock_movements
      WHERE id = ? AND movement_type = 'write_off'
    `).bind(id).first()
    if (!movement) return c.json({ error: 'write_off_not_found' }, 404)
    if (String(movement.reason || '').startsWith('Event use')) {
      return c.json({
        error: 'event_write_off',
        message: 'Event use write-offs come from a receipt import. Remove that import line to undo it.'
      }, 400)
    }
    const now = toIso(new Date())
    const statements = [
      c.env.DB.prepare('UPDATE products SET stock_quantity = stock_quantity + ?, updated_at = ? WHERE id = ?')
        .bind(Number(movement.quantity) || 0, now, movement.product_id),
      c.env.DB.prepare('DELETE FROM stock_movements WHERE id = ?').bind(id)
    ]
    if (movement.lot_id) {
      statements.push(
        c.env.DB.prepare('UPDATE stock_lots SET quantity_remaining = quantity_remaining + ? WHERE id = ?')
          .bind(Number(movement.quantity) || 0, movement.lot_id)
      )
    }
    await c.env.DB.batch(statements)
    invalidateProductCategoryMetaCache()
    const product = await c.env.DB.prepare('SELECT id, name, stock_quantity FROM products WHERE id = ?')
      .bind(movement.product_id).first()
    return c.json({ success: true, product: product || null })
  } catch (e) {
    console.error('[stock/write-offs/undo] ERROR:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.get('/admin/stock/lots', requireAdmin, requireAccountsOwner, async c => {
  try {
    await ensureLedgerSchema(c.env.DB)
    const productId = parseInt(c.req.query('product_id') || '', 10)
    const onlyRemaining = c.req.query('remaining') === '1'
    const where = []
    const binds = []
    if (productId > 0) { where.push('l.product_id = ?'); binds.push(productId) }
    if (onlyRemaining) where.push('l.quantity_remaining > 0')
    const { results } = await c.env.DB.prepare(`
      SELECT l.*, p.name AS product_name, b.reference AS bill_reference, b.paid_date AS bill_paid_date
      FROM stock_lots l
      LEFT JOIN products p ON p.id = l.product_id
      LEFT JOIN supplier_bills b ON b.id = l.supplier_bill_id
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY l.received_date DESC, l.id DESC
      LIMIT 500
    `).bind(...binds).all()
    return c.json({ lots: results || [] })
  } catch (e) {
    console.error('[stock/lots] ERROR:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.get('/admin/finance/bills', requireAdmin, requireAccountsOwner, async c => {
  try {
    await ensureLedgerSchema(c.env.DB)
    const unpaidOnly = c.req.query('status') === 'unpaid'
    const { results } = await c.env.DB.prepare(`
      SELECT b.*,
        COALESCE((SELECT SUM(l.quantity_received * l.unit_cost_pence) FROM stock_lots l WHERE l.supplier_bill_id = b.id), 0) AS stock_pence,
        (SELECT COUNT(*) FROM stock_lots l WHERE l.supplier_bill_id = b.id) AS lot_count
      FROM supplier_bills b
      ${unpaidOnly ? 'WHERE b.paid_date IS NULL' : ''}
      ORDER BY b.bill_date DESC, b.id DESC
      LIMIT 500
    `).all()
    return c.json({ bills: results || [] })
  } catch (e) {
    console.error('[finance/bills] ERROR:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.post('/admin/finance/bills', requireAdmin, requireAccountsOwner, async c => {
  try {
    await ensureLedgerSchema(c.env.DB)
    const body = await c.req.json().catch(() => ({}))
    const supplier = ledgerText(body.supplier, 200)
    const billDate = parseLedgerDate(body.bill_date)
    const total = parsePence(body.total_pence)
    if (!supplier) return c.json({ error: 'missing_supplier' }, 400)
    if (!billDate) return c.json({ error: 'invalid_bill_date' }, 400)
    if (total == null) return c.json({ error: 'invalid_total' }, 400)
    const paid = ledgerPaid(body)
    if (paid.error) return c.json(paid, 400)
    const row = await c.env.DB.prepare(`
      INSERT INTO supplier_bills (supplier, bill_date, reference, total_pence, paid_date, paid_from, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id
    `).bind(supplier, billDate, ledgerText(body.reference, 200), total, paid.paidDate, paid.paidFrom, ledgerText(body.notes, 1000)).first()
    return c.json({ success: true, id: row.id })
  } catch (e) {
    console.error('[finance/bills POST] ERROR:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.put('/admin/finance/bills/:id', requireAdmin, requireAccountsOwner, async c => {
  try {
    await ensureLedgerSchema(c.env.DB)
    const id = parseInt(c.req.param('id'), 10)
    const body = await c.req.json().catch(() => ({}))
    const updates = []
    const binds = []
    if (body.supplier !== undefined) {
      const supplier = ledgerText(body.supplier, 200)
      if (!supplier) return c.json({ error: 'missing_supplier' }, 400)
      updates.push('supplier = ?'); binds.push(supplier)
    }
    if (body.bill_date !== undefined) {
      const d = parseLedgerDate(body.bill_date)
      if (!d) return c.json({ error: 'invalid_bill_date' }, 400)
      updates.push('bill_date = ?'); binds.push(d)
    }
    if (body.total_pence !== undefined) {
      const t = parsePence(body.total_pence)
      if (t == null) return c.json({ error: 'invalid_total' }, 400)
      updates.push('total_pence = ?'); binds.push(t)
    }
    if (body.reference !== undefined) { updates.push('reference = ?'); binds.push(ledgerText(body.reference, 200)) }
    if (body.notes !== undefined) { updates.push('notes = ?'); binds.push(ledgerText(body.notes, 1000)) }
    if (body.paid_date !== undefined) {
      const paid = ledgerPaid(body)
      if (paid.error) return c.json(paid, 400)
      updates.push('paid_date = ?', 'paid_from = ?'); binds.push(paid.paidDate, paid.paidFrom)
    }
    if (!updates.length) return c.json({ error: 'no_fields_to_update' }, 400)
    const res = await c.env.DB.prepare(`UPDATE supplier_bills SET ${updates.join(', ')} WHERE id = ?`).bind(...binds, id).run()
    if (!Number(res.meta?.changes ?? 0)) return c.json({ error: 'bill_not_found' }, 404)
    return c.json({ success: true })
  } catch (e) {
    console.error('[finance/bills PUT] ERROR:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

function parseExpenseBody(body, partial) {
  const out = {}
  if (!partial || body.expense_date !== undefined) {
    out.expense_date = parseLedgerDate(body.expense_date)
    if (!out.expense_date) return { error: 'invalid_expense_date' }
  }
  if (!partial || body.category !== undefined) {
    if (!EXPENSE_CATEGORIES.includes(body.category)) return { error: 'invalid_category' }
    out.category = body.category
  }
  if (!partial || body.amount_pence !== undefined) {
    out.amount_pence = parsePence(body.amount_pence)
    if (out.amount_pence == null) return { error: 'invalid_amount' }
  }
  if (!partial || body.description !== undefined) out.description = ledgerText(body.description, 500)
  if (!partial || body.paid_date !== undefined) {
    const paid = ledgerPaid(body)
    if (paid.error) return paid
    out.paid_date = paid.paidDate
    out.paid_from = paid.paidFrom
  }
  if (body.receipt_key !== undefined) {
    const key = cleanReceiptKey(body.receipt_key)
    if (key === undefined) return { error: 'invalid_receipt' }
    out.receipt_key = key
  }
  if (body.require_receipt) {
    if (!out.receipt_key) return { error: 'missing_receipt' }
    if (!out.description) return { error: 'missing_description' }
  }
  return out
}

app.get('/admin/finance/expenses', requireAdmin, requireAccountsOwner, async c => {
  try {
    await ensureLedgerSchema(c.env.DB)
    const { results } = await c.env.DB.prepare(`
      SELECT be.*
      FROM business_expenses be
      ORDER BY be.expense_date DESC, be.id DESC
      LIMIT 500
    `).all()
    // Manual write-offs (event use lines already appear as event_goods expenses from their import)
    const { results: writeOffs } = await c.env.DB.prepare(`
      SELECT sm.id, sm.product_id, p.name AS product_name, sm.quantity, sm.unit_cost_pence,
             sm.quantity * sm.unit_cost_pence AS cost_pence, sm.occurred_at, sm.reason, sm.lot_id,
             sm.tag
      FROM stock_movements sm
      LEFT JOIN products p ON p.id = sm.product_id
      WHERE sm.movement_type = 'write_off'
        AND sm.reason NOT LIKE 'Event use%'
      ORDER BY sm.id DESC
      LIMIT 200
    `).all()
    return c.json({ expenses: results || [], write_offs: writeOffs || [], categories: EXPENSE_CATEGORIES })
  } catch (e) {
    console.error('[finance/expenses] ERROR:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.post('/admin/finance/expenses', requireAdmin, requireAccountsOwner, async c => {
  try {
    await ensureLedgerSchema(c.env.DB)
    const parsed = parseExpenseBody(await c.req.json().catch(() => ({})), false)
    if (parsed.error) return c.json(parsed, 400)
    const row = await c.env.DB.prepare(`
      INSERT INTO business_expenses (expense_date, category, description, amount_pence, paid_date, paid_from, receipt_key)
      VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id
    `).bind(parsed.expense_date, parsed.category, parsed.description, parsed.amount_pence, parsed.paid_date, parsed.paid_from, parsed.receipt_key || null).first()
    return c.json({ success: true, id: row.id })
  } catch (e) {
    console.error('[finance/expenses POST] ERROR:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.put('/admin/finance/expenses/:id', requireAdmin, requireAccountsOwner, async c => {
  try {
    await ensureLedgerSchema(c.env.DB)
    const id = parseInt(c.req.param('id'), 10)
    const existing = await c.env.DB.prepare('SELECT import_line_id FROM business_expenses WHERE id = ?').bind(id).first()
    if (!existing) return c.json({ error: 'expense_not_found' }, 404)
    if (existing.import_line_id) return c.json({ error: 'expense_from_import', message: 'This expense comes from goods for events on an import. Remove that import line to change it.' }, 400)
    const parsed = parseExpenseBody(await c.req.json().catch(() => ({})), true)
    if (parsed.error) return c.json(parsed, 400)
    const cols = Object.keys(parsed)
    if (!cols.length) return c.json({ error: 'no_fields_to_update' }, 400)
    const res = await c.env.DB.prepare(
      `UPDATE business_expenses SET ${cols.map(k => `${k} = ?`).join(', ')} WHERE id = ?`
    ).bind(...cols.map(k => parsed[k]), id).run()
    if (!Number(res.meta?.changes ?? 0)) return c.json({ error: 'expense_not_found' }, 404)
    return c.json({ success: true })
  } catch (e) {
    console.error('[finance/expenses PUT] ERROR:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.delete('/admin/finance/expenses/:id', requireAdmin, requireAccountsOwner, async c => {
  try {
    await ensureLedgerSchema(c.env.DB)
    const id = parseInt(c.req.param('id'), 10)
    const existing = await c.env.DB.prepare('SELECT import_line_id FROM business_expenses WHERE id = ?').bind(id).first()
    if (existing && existing.import_line_id) {
      return c.json({ error: 'expense_from_import', message: 'This expense comes from goods for events on an import. Remove that import line to change it.' }, 400)
    }
    await c.env.DB.prepare('DELETE FROM business_expenses WHERE id = ?').bind(id).run()
    return c.json({ success: true })
  } catch (e) {
    console.error('[finance/expenses DELETE] ERROR:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

function parseOwnerMovementBody(body) {
  const movementDate = parseLedgerDate(body.movement_date)
  if (!movementDate) return { error: 'invalid_date' }
  if (body.type !== 'capital_in' && body.type !== 'drawing') return { error: 'invalid_type' }
  const amount = parsePence(body.amount_pence)
  if (!amount) return { error: 'invalid_amount' }
  return {
    movement_date: movementDate,
    type: body.type,
    account: OWNER_ACCOUNTS.includes(body.account) ? body.account : 'bank',
    amount_pence: amount,
    notes: ledgerText(body.notes, 500)
  }
}

app.get('/admin/finance/owner-movements', requireAdmin, requireAccountsOwner, async c => {
  try {
    await ensureLedgerSchema(c.env.DB)
    const { results } = await c.env.DB.prepare(
      'SELECT * FROM owner_movements ORDER BY movement_date DESC, id DESC LIMIT 500'
    ).all()
    return c.json({ movements: results || [] })
  } catch (e) {
    console.error('[finance/owner-movements] ERROR:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.post('/admin/finance/owner-movements', requireAdmin, requireAccountsOwner, async c => {
  try {
    await ensureLedgerSchema(c.env.DB)
    const m = parseOwnerMovementBody(await c.req.json().catch(() => ({})))
    if (m.error) return c.json(m, 400)
    const row = await c.env.DB.prepare(`
      INSERT INTO owner_movements (movement_date, type, account, amount_pence, notes)
      VALUES (?, ?, ?, ?, ?) RETURNING id
    `).bind(m.movement_date, m.type, m.account, m.amount_pence, m.notes).first()
    return c.json({ success: true, id: row.id })
  } catch (e) {
    console.error('[finance/owner-movements POST] ERROR:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.put('/admin/finance/owner-movements/:id', requireAdmin, requireAccountsOwner, async c => {
  try {
    await ensureLedgerSchema(c.env.DB)
    const m = parseOwnerMovementBody(await c.req.json().catch(() => ({})))
    if (m.error) return c.json(m, 400)
    const res = await c.env.DB.prepare(`
      UPDATE owner_movements SET movement_date = ?, type = ?, account = ?, amount_pence = ?, notes = ? WHERE id = ?
    `).bind(m.movement_date, m.type, m.account, m.amount_pence, m.notes, parseInt(c.req.param('id'), 10)).run()
    if (!Number(res.meta?.changes ?? 0)) return c.json({ error: 'movement_not_found' }, 404)
    return c.json({ success: true })
  } catch (e) {
    console.error('[finance/owner-movements PUT] ERROR:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.delete('/admin/finance/owner-movements/:id', requireAdmin, requireAccountsOwner, async c => {
  try {
    await ensureLedgerSchema(c.env.DB)
    await c.env.DB.prepare('DELETE FROM owner_movements WHERE id = ?').bind(parseInt(c.req.param('id'), 10)).run()
    return c.json({ success: true })
  } catch (e) {
    console.error('[finance/owner-movements DELETE] ERROR:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.get('/admin/finance/owed-to-owner', requireAdmin, requireAccountsOwner, async c => {
  try {
    return c.json(await listOwedToOwner(c.env.DB))
  } catch (e) {
    console.error('[finance/owed-to-owner] ERROR:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

/** Marks an owner-paid invoice or expense as repaid from the business bank. */
app.post('/admin/finance/owed-to-owner/:kind/:id/repay', requireAdmin, requireAccountsOwner, async c => {
  try {
    const body = await c.req.json().catch(() => ({}))
    const result = await repayOwnerOwed(c.env.DB, c.req.param('kind'), parseInt(c.req.param('id'), 10), body.paid_date)
    if (result.error) return c.json(result, LEDGER_ERROR_STATUS[result.error] || 400)
    return c.json(result)
  } catch (e) {
    console.error('[finance/owed-to-owner repay] ERROR:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

/**
 * Repays selected owner-owed invoices/expenses in one payout and generates a
 * payout receipt: a PDF with the payout details in a zip with each constituent
 * item's stored receipt attached. The zip is stored in the receipts bucket.
 */
app.post('/admin/finance/owed-to-owner/repay-batch', requireAdmin, requireAccountsOwner, async c => {
  try {
    const body = await c.req.json().catch(() => ({}))
    const wanted = Array.isArray(body.items) ? body.items : []
    const owed = await listOwedToOwner(c.env.DB)
    const selected = (owed.items || []).filter(item =>
      wanted.some(x => x && x.kind === item.kind && parseInt(x.id, 10) === item.id))
    if (!selected.length) return c.json({ error: 'no_items' }, 400)
    const result = await repayOwnerOwedBatch(c.env.DB, selected, body.paid_date)
    if (result.error) return c.json(result, LEDGER_ERROR_STATUS[result.error] || 400)

    const details = []
    for (const item of selected) {
      details.push({ ...item, receipt_key: await owedItemReceiptKey(c.env.DB, item.kind, item.id) })
    }
    const totalPence = selected.reduce((sum, item) => sum + (Number(item.amount_pence) || 0), 0)
    const pack = await buildPayoutReceiptPack(c.env.IMAGES, {
      paidDate: result.paid_date,
      totalPence,
      items: details
    })
    let receipt = null
    if (pack && c.env.IMAGES) {
      const key = `receipts/payout-${Date.now()}.zip`
      await c.env.IMAGES.put(key, pack.data, { httpMetadata: { contentType: 'application/zip' } })
      const base = c.env.R2_PUBLIC_URL ? `${c.env.R2_PUBLIC_URL}/${key}` : `/r2-placeholder/${key}`
      receipt = { key, url: base, files: pack.files }
    }
    return c.json({ success: true, paid_date: result.paid_date, repaid: result.repaid, total_pence: totalPence, receipt })
  } catch (e) {
    console.error('[finance/owed-to-owner repay-batch] ERROR:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.get('/admin/finance/pnl', requireAdmin, requireAccountsOwner, async c => {
  try {
    const from = parseLedgerDate(c.req.query('from'))
    const to = parseLedgerDate(c.req.query('to'))
    if (!from || !to) return c.json({ error: 'invalid_date_range' }, 400)
    if (from > to) return c.json({ error: 'from_after_to' }, 400)
    return c.json(await buildPnl(c.env.DB, from, to))
  } catch (e) {
    console.error('[finance/pnl] ERROR:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.get('/admin/finance/balance-sheet', requireAdmin, requireAccountsOwner, async c => {
  try {
    const asOf = parseLedgerDate(c.req.query('as_of')) || todayIso()
    return c.json(await buildBalanceSheet(c.env.DB, asOf))
  } catch (e) {
    console.error('[finance/balance-sheet] ERROR:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.get('/admin/finance/settings', requireAdmin, requireAccountsOwner, async c => {
  try {
    await ensureLedgerSchema(c.env.DB)
    return c.json({ books_start_date: await getBooksStartDate(c.env.DB) })
  } catch (e) {
    console.error('[finance/settings] ERROR:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.put('/admin/finance/settings', requireAdmin, requireAccountsOwner, async c => {
  try {
    await ensureLedgerSchema(c.env.DB)
    const body = await c.req.json().catch(() => ({}))
    const start = parseLedgerDate(body.books_start_date)
    if (!start) return c.json({ error: 'invalid_books_start_date' }, 400)
    await c.env.DB.prepare(`
      INSERT INTO finance_settings (key, value) VALUES ('books_start_date', ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `).bind(start).run()
    return c.json({ success: true, books_start_date: start })
  } catch (e) {
    console.error('[finance/settings PUT] ERROR:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

// One receipt (supplier, date, file) and the stock lines added to it.
app.get('/admin/finance/import-sessions', requireAdmin, requireAccountsOwner, async c => {
  try {
    return c.json({ sessions: await listImportSessions(c.env.DB) })
  } catch (e) {
    console.error('[finance/import-sessions] ERROR:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.post('/admin/finance/import-sessions', requireAdmin, requireAccountsOwner, async c => {
  try {
    const body = await c.req.json().catch(() => ({}))
    const result = await createImportSession(c.env.DB, body)
    if (result.error) return c.json(result, LEDGER_ERROR_STATUS[result.error] || 400)
    return c.json({ success: true, ...result })
  } catch (e) {
    console.error('[finance/import-sessions POST] ERROR:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.get('/admin/finance/import-sessions/:id', requireAdmin, requireAccountsOwner, async c => {
  try {
    const id = parseInt(c.req.param('id'), 10)
    const result = await getImportSession(c.env.DB, id)
    if (!result) return c.json({ error: 'session_not_found' }, 404)
    return c.json(result)
  } catch (e) {
    console.error('[finance/import-sessions GET] ERROR:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.put('/admin/finance/import-sessions/:id', requireAdmin, requireAccountsOwner, async c => {
  try {
    const id = parseInt(c.req.param('id'), 10)
    const body = await c.req.json().catch(() => ({}))
    const result = await updateImportSession(c.env.DB, id, body)
    if (result.error) return c.json(result, LEDGER_ERROR_STATUS[result.error] || 400)
    return c.json(result)
  } catch (e) {
    console.error('[finance/import-sessions PUT] ERROR:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.post('/admin/finance/import-sessions/:id/lines', requireAdmin, requireAccountsOwner, async c => {
  try {
    const id = parseInt(c.req.param('id'), 10)
    const body = await c.req.json().catch(() => ({}))
    const result = await addImportLine(c.env.DB, id, body)
    if (result.error) return c.json(result, LEDGER_ERROR_STATUS[result.error] || 400)
    invalidateProductCategoryMetaCache()
    return c.json({ success: true, ...result })
  } catch (e) {
    console.error('[finance/import-sessions lines POST] ERROR:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.post('/admin/finance/import-sessions/:id/lines/batch', requireAdmin, requireAccountsOwner, async c => {
  try {
    const id = parseInt(c.req.param('id'), 10)
    const body = await c.req.json().catch(() => ({}))
    const result = await addImportLinesBatch(c.env.DB, id, body)
    if (result.error) return c.json(result, LEDGER_ERROR_STATUS[result.error] || 400)
    invalidateProductCategoryMetaCache()
    return c.json({ success: true, ...result })
  } catch (e) {
    console.error('[finance/import-sessions lines batch POST] ERROR:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

// Items entered before the supplier invoice arrives: products and stock with no cost
// yet. The invoice import links the cost back by EAN (addImportLine opens_existing_stock).
app.post('/admin/finance/pre-invoice-items', requireAdmin, requireAccountsOwner, async c => {
  try {
    const body = await c.req.json().catch(() => ({}))
    const result = await addPreInvoiceItems(c.env.DB, body)
    if (result.error) return c.json(result, LEDGER_ERROR_STATUS[result.error] || 400)
    invalidateProductCategoryMetaCache()
    return c.json({ success: true, ...result })
  } catch (e) {
    console.error('[finance/pre-invoice-items POST] ERROR:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.put('/admin/finance/import-sessions/:id/bundle', requireAdmin, requireAccountsOwner, async c => {
  try {
    const id = parseInt(c.req.param('id'), 10)
    const body = await c.req.json().catch(() => ({}))
    const result = await setImportLinesBundle(c.env.DB, id, body)
    if (result.error) return c.json(result, LEDGER_ERROR_STATUS[result.error] || 400)
    return c.json(result)
  } catch (e) {
    console.error('[finance/import-sessions bundle PUT] ERROR:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.delete('/admin/finance/import-sessions/:id/lines/:lineId', requireAdmin, requireAccountsOwner, async c => {
  try {
    const id = parseInt(c.req.param('id'), 10)
    const lineId = parseInt(c.req.param('lineId'), 10)
    const result = await removeImportLine(c.env.DB, id, lineId)
    if (result.error) return c.json(result, LEDGER_ERROR_STATUS[result.error] || 400)
    invalidateProductCategoryMetaCache()
    return c.json(result)
  } catch (e) {
    console.error('[finance/import-sessions lines DELETE] ERROR:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

registerAdminImageProxyRoute(app, { requireAdmin })

registerInvoiceImportRoutes(app, { requireAdmin, requireAccountsOwner })
registerCardListingRoutes(app, { requireAdmin })

app.post('/admin/finance/receipts', requireAdmin, requireAccountsOwner, async c => {
  try {
    const { file, filename } = await c.req.json().catch(() => ({}))
    const match = String(file || '').match(/^data:([a-z0-9.+-]+\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/)
    if (!match) return c.json({ error: 'invalid_file' }, 400)
    const contentType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase()
    const extensions = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'application/pdf': 'pdf' }
    const ext = extensions[contentType]
    if (!ext) return c.json({ error: 'unsupported_file' }, 415)
    if (!c.env.IMAGES) return c.json({ error: 'storage_not_configured' }, 500)

    const binary = atob(match[2].replace(/\s/g, ''))
    if (binary.length > 8 * 1024 * 1024) return c.json({ error: 'file_too_large' }, 413)
    const buffer = Uint8Array.from(binary, ch => ch.charCodeAt(0))
    const safeName = String(filename || 'receipt').replace(/[^a-z0-9._-]+/gi, '-').slice(0, 40) || 'receipt'
    const key = `receipts/${Date.now()}-${safeName}.${ext}`
    await c.env.IMAGES.put(key, buffer, { httpMetadata: { contentType } })
    const publicUrl = c.env.R2_PUBLIC_URL ? `${c.env.R2_PUBLIC_URL}/${key}` : `/r2-placeholder/${key}`
    return c.json({ success: true, url: publicUrl, key })
  } catch (e) {
    console.error('[finance/receipts] ERROR:', e)
    return c.json({ error: 'upload_failed' }, 500)
  }
})

app.get('/admin/finance/receipts/:kind/:id', requireAdmin, requireAccountsOwner, async c => {
  try {
    await ensureLedgerSchema(c.env.DB)
    const kind = c.req.param('kind')
    const id = parseInt(c.req.param('id'), 10)
    const table = kind === 'import' ? 'stock_import_sessions' : kind === 'expense' ? 'business_expenses' : null
    if (!table || !id) return c.json({ error: 'receipt_not_found' }, 404)
    const row = await c.env.DB.prepare(`SELECT receipt_key FROM ${table} WHERE id = ?`).bind(id).first()
    if (!row?.receipt_key || !c.env.IMAGES) return c.json({ error: 'receipt_not_found' }, 404)
    const object = await c.env.IMAGES.get(row.receipt_key)
    if (!object) return c.json({ error: 'receipt_not_found' }, 404)
    const ext = String(row.receipt_key).split('.').pop() || 'bin'
    return new Response(object.body, {
      headers: {
        'Content-Type': object.httpMetadata?.contentType || 'application/octet-stream',
        'Content-Disposition': `inline; filename="receipt-${kind}-${id}.${ext}"`
      }
    })
  } catch (e) {
    console.error('[finance/receipts GET] ERROR:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

async function accountsPackRequest(c) {
  const body = c.req.method === 'GET' ? {} : await c.req.json().catch(() => ({}))
  const from = parseLedgerDate(body.from || c.req.query('from'))
  const to = parseLedgerDate(body.to || c.req.query('to'))
  if (!from || !to || from > to) return { error: 'invalid_date' }
  const raw = body.notes || {}
  return {
    from,
    to,
    notes: {
      finances: cleanSummaryNote(raw.finances),
      events: cleanSummaryNote(raw.events),
      sales: cleanSummaryNote(raw.sales)
    }
  }
}

app.get('/admin/finance/accounts-pack', requireAdmin, requireAccountsOwner, async c => {
  try {
    const request = await accountsPackRequest(c)
    if (request.error) return c.json(request, 400)
    const zip = await buildAccountsPack(c.env.DB, c.env.IMAGES, request.from, request.to, request.notes)
    return new Response(zip, {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="dicebastion-accounts-${request.from}-to-${request.to}.zip"`
      }
    })
  } catch (e) {
    console.error('[finance/accounts-pack] ERROR:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.post('/admin/finance/accounts-pack', requireAdmin, requireAccountsOwner, async c => {
  try {
    const request = await accountsPackRequest(c)
    if (request.error) return c.json(request, 400)
    const zip = await buildAccountsPack(c.env.DB, c.env.IMAGES, request.from, request.to, request.notes)
    return new Response(zip, {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="dicebastion-accounts-${request.from}-to-${request.to}.zip"`
      }
    })
  } catch (e) {
    console.error('[finance/accounts-pack POST] ERROR:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.post('/admin/finance/accounts-summary', requireAdmin, requireAccountsOwner, async c => {
  try {
    const request = await accountsPackRequest(c)
    if (request.error) return c.json(request, 400)
    const pdf = await buildAccountsSummaryPdf(c.env.DB, request.from, request.to, request.notes)
    return new Response(pdf, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="dicebastion-accounts-${request.from}-to-${request.to}.pdf"`
      }
    })
  } catch (e) {
    console.error('[finance/accounts-summary] ERROR:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

// ============================================================================
// ADMIN EVENT MANAGEMENT ENDPOINTS
// ============================================================================

app.get('/admin/events', requireAdmin, async c => {
  try {
    await ensureEventSeriesSchema(c.env.DB)
    const { results: rows } = await c.env.DB.prepare(`
      SELECT
        event_id AS id,
        event_name AS title,
        slug,
        event_datetime,
        is_active,
        is_recurring,
        series_id,
        recurrence_pattern,
        recurrence_end_date,
        capacity,
        tickets_sold,
        requires_purchase,
        location,
        image_url,
        image_url_card,
        membership_price,
        non_membership_price
      FROM events
      WHERE (series_id IS NULL OR series_id = '')
      ORDER BY is_recurring DESC, event_datetime ASC
    `).all()

    const events = []
    for (const row of rows || []) {
      if (Number(row.is_recurring) === 1) {
        const sessions = await listSeriesSessions(c.env.DB, row.id, { limit: 24 })
        const nextSession = (sessions || [])
          .filter(s => s.is_active === 1 && new Date(s.event_datetime) >= new Date())
          .sort((a, b) => new Date(a.event_datetime) - new Date(b.event_datetime))[0] || null
        events.push({
          type: 'series',
          ...row,
          next_session: nextSession,
          sessions
        })
      } else {
        events.push({ type: 'one_off', ...row, sessions: [] })
      }
    }

    return c.json({ success: true, events })
  } catch (e) {
    console.error('Admin list events error:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.get('/admin/events/:id/sessions', requireAdmin, async c => {
  try {
    const id = c.req.param('id')
    await ensureEventSeriesSchema(c.env.DB)
    const template = await c.env.DB.prepare(
      'SELECT event_id, event_name, is_recurring FROM events WHERE event_id = ?'
    ).bind(id).first()
    if (!template || Number(template.is_recurring) !== 1) {
      return c.json({ error: 'not_a_series' }, 400)
    }
    const sessions = await listSeriesSessions(c.env.DB, id, { limit: 100 })
    const preview = previewOccurrenceDates(
      await c.env.DB.prepare('SELECT * FROM events WHERE event_id = ?').bind(id).first(),
      8
    ).map(d => d.toISOString())
    return c.json({ success: true, sessions, preview_dates: preview })
  } catch (e) {
    console.error('Admin list sessions error:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.post('/admin/events/sessions/:sessionId/cancel', requireAdmin, async c => {
  try {
    const sessionId = c.req.param('sessionId')
    await ensureEventSeriesSchema(c.env.DB)
    const row = await c.env.DB.prepare(
      'SELECT event_id, series_id FROM events WHERE event_id = ?'
    ).bind(sessionId).first()
    if (!row || !row.series_id) {
      return c.json({ error: 'not_a_session' }, 400)
    }
    await c.env.DB.prepare(
      'UPDATE events SET is_active = 0, updated_at = ? WHERE event_id = ?'
    ).bind(toIso(new Date()), sessionId).run()
    return c.json({ success: true })
  } catch (e) {
    console.error('Cancel session error:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

// Get single event by ID (admin only)
app.get('/admin/events/:id', requireAdmin, async c => {
  try {
    const id = c.req.param('id')
    
    const event = await c.env.DB.prepare(`
      SELECT 
        event_id as id,
        event_name as title,
        slug,
        organiser,
        description,
        full_description,
        seo_description,
        seo_organizer,
        seo_image,
        event_datetime,
        location,
        membership_price,
        non_membership_price,
        capacity,
        tickets_sold,
        image_url,
        image_url_card,
        image_url_hero,
        requires_purchase,
        is_active,
        is_recurring,
        recurrence_pattern,
        recurrence_end_date,
        end_time,
        series_id
      FROM events 
      WHERE event_id = ?
    `).bind(id).first()
    
    if (!event) {
      return c.json({ error: 'event_not_found' }, 404)
    }
    
    return c.json(event)
  } catch (err) {
    console.error('Error fetching event:', err)
    return c.json({ error: 'failed_to_fetch_event' }, 500)
  }
})

// Create new event (admin only)
app.post('/admin/events', requireAdmin, async c => {
  try {
    await ensureEventSeriesSchema(c.env.DB)
    const { title, slug, organiser, description, full_description, seo_description, seo_organizer, seo_image, event_date, time, end_time, membership_price, non_membership_price, max_attendees, location, image_url, image_url_card, image_url_hero, requires_purchase, is_active, is_recurring, recurrence_pattern, recurrence_end_date } = await c.req.json()
    
    if (!title || !slug || !event_date) {
      return c.json({ error: 'missing_required_fields' }, 400)
    }
    
    // Combine date and time
    const datetime = time ? `${event_date}T${time}:00` : `${event_date}T00:00:00`
    const resolvedSeoImage = resolveSeoImageOnArtworkChange(
      null,
      seo_image,
      image_url,
      image_url_card,
      image_url_hero
    )
    
    const result = await c.env.DB.prepare(`
      INSERT INTO events (event_name, slug, organiser, description, full_description, seo_description, seo_organizer, seo_image, event_datetime, location, membership_price, non_membership_price, capacity, tickets_sold, image_url, image_url_card, image_url_hero, requires_purchase, is_active, is_recurring, recurrence_pattern, recurrence_end_date, end_time)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      title,
      slug,
      organiser || null,
      description || null,
      full_description || null,
      seo_description || null,
      seo_organizer || null,
      resolvedSeoImage,
      datetime,
      location || null,
      membership_price || 0,
      non_membership_price || 0,
      max_attendees || null,
      image_url || null,
      image_url_card || null,
      image_url_hero || null,
      requires_purchase !== undefined ? requires_purchase : 1,
      is_active !== undefined ? is_active : 1,
      is_recurring || 0,
      recurrence_pattern || null,
      recurrence_end_date || null,
      end_time || null
    ).run()

    if (slug) {
      const eventUrl = `https://dicebastion.com/events/${encodeURIComponent(slug)}`
      notifyContentSeoAsync(c.executionCtx, c.env, { urls: [eventUrl], indexingUrl: eventUrl })
    }

    const newId = result.meta.last_row_id
      || (await c.env.DB.prepare('SELECT event_id FROM events WHERE slug = ?').bind(slug).first())?.event_id
    if (Number(is_recurring) === 1 && newId) {
      await materializeSeriesSessions(c.env.DB, newId)
    }

    return c.json({ success: true, id: newId })
  } catch (e) {
    console.error('Create event error:', e)
    if (e.message && e.message.includes('UNIQUE constraint')) {
      return c.json({ error: 'slug_already_exists' }, 400)
    }
    return c.json({ error: 'internal_error', detail: String(e?.message || e) }, 500)
  }
})

// Update event (admin only)
app.put('/admin/events/:id', requireAdmin, async c => {
  try {
    await ensureEventSeriesSchema(c.env.DB)
    const id = c.req.param('id')
    const { title, slug, organiser, description, full_description, seo_description, seo_organizer, seo_image, event_date, time, end_time, membership_price, non_membership_price, max_attendees, location, image_url, image_url_card, image_url_hero, requires_purchase, is_active, is_recurring, recurrence_pattern, recurrence_end_date } = await c.req.json()
    
    if (!title || !slug || !event_date) {
      return c.json({ error: 'missing_required_fields' }, 400)
    }
    
    // Combine date and time
    const datetime = time ? `${event_date}T${time}:00` : `${event_date}T00:00:00`

    const current = await c.env.DB.prepare(
      'SELECT seo_image, image_url, image_url_card, image_url_hero FROM events WHERE event_id = ?'
    ).bind(id).first()
    const resolvedSeoImage = resolveSeoImageOnArtworkChange(
      current,
      seo_image,
      image_url,
      image_url_card,
      image_url_hero
    )
    
    await c.env.DB.prepare(`
      UPDATE events 
      SET event_name = ?, slug = ?, organiser = ?, description = ?, full_description = ?, seo_description = ?, seo_organizer = ?, seo_image = ?, event_datetime = ?, location = ?, membership_price = ?, non_membership_price = ?, capacity = ?, image_url = ?, image_url_card = ?, image_url_hero = ?, requires_purchase = ?, is_active = ?, is_recurring = ?, recurrence_pattern = ?, recurrence_end_date = ?, end_time = ?, updated_at = ?
      WHERE event_id = ?
    `).bind(
      title,
      slug,
      organiser || null,
      description || null,
      full_description || null,
      seo_description || null,
      seo_organizer || null,
      resolvedSeoImage,
      datetime,
      location || null,
      membership_price || 0,
      non_membership_price || 0,
      max_attendees || null,
      image_url || null,
      image_url_card || null,
      image_url_hero || null,
      requires_purchase !== undefined ? requires_purchase : 1,
      is_active !== undefined ? is_active : 1,
      is_recurring || 0,
      recurrence_pattern || null,
      recurrence_end_date || null,
      end_time || null,
      toIso(new Date()),
      id
    ).run()

    if (slug) {
      const eventUrl = `https://dicebastion.com/events/${encodeURIComponent(slug)}`
      notifyContentSeoAsync(c.executionCtx, c.env, { urls: [eventUrl], indexingUrl: eventUrl })
    }

    if (Number(is_recurring) === 1) {
      await materializeSeriesSessions(c.env.DB, id)
      await syncFutureSessionsFromTemplate(c.env.DB, id)
    }

    return c.json({ success: true })
  } catch (e) {
    console.error('Update event error:', e)
    if (e.message && e.message.includes('UNIQUE constraint')) {
      return c.json({ error: 'slug_already_exists' }, 400)
    }
    return c.json({ error: 'internal_error', detail: String(e?.message || e) }, 500)
  }
})

// Delete event (admin only)
app.delete('/admin/events/:id', requireAdmin, async c => {
  try {
    const id = c.req.param('id')
    const force = c.req.query('force') === 'true'
    
    // Check if event exists
    const event = await c.env.DB.prepare('SELECT event_id, event_name, slug, tickets_sold FROM events WHERE event_id = ?').bind(id).first()
    if (!event) {
      return c.json({ error: 'not_found' }, 404)
    }
    
    // Check if event has tickets sold (only count active/confirmed tickets)
    const ticketHolders = await c.env.DB.prepare(`
      SELECT
        COALESCE(NULLIF(TRIM(tr.name), ''), u.name) AS name,
        CASE
          WHEN lower(COALESCE(NULLIF(TRIM(tr.email), ''), u.email, '')) = 'walk-in@dicebastion.local' THEN ''
          ELSE COALESCE(NULLIF(TRIM(tr.email), ''), u.email)
        END AS email,
        COUNT(DISTINCT t.id) AS ticket_count
      FROM tickets t
      JOIN users u ON t.user_id = u.user_id
      LEFT JOIN transactions tr ON tr.reference_id = t.id AND tr.transaction_type = 'ticket'
      WHERE t.event_id = ? AND t.status = 'active'
      GROUP BY 1, 2
    `).bind(id).all()
    
    const confirmedTicketCount = ticketHolders.results?.reduce((sum, holder) => sum + holder.ticket_count, 0) || 0
    
    if (confirmedTicketCount > 0 && !force) {
      return c.json({ 
        error: 'has_tickets',
        event_name: event.event_name,
        tickets_sold: confirmedTicketCount,
        ticket_holders: ticketHolders.results || []
      }, 400)
    }
    
    // Force delete: remove all tickets (including pending ones), then the event
    if (force) {
      await c.env.DB.prepare('DELETE FROM tickets WHERE event_id = ?').bind(id).run()
    }
    
    await c.env.DB.prepare('DELETE FROM events WHERE event_id = ?').bind(id).run()

    if (event.slug) {
      const eventUrl = `https://dicebastion.com/events/${encodeURIComponent(event.slug)}`
      notifyContentSeoAsync(c.executionCtx, c.env, { urls: [eventUrl], indexingUrl: eventUrl, indexingType: 'URL_DELETED' })
    }

    return c.json({ success: true })
  } catch (e) {
    console.error('Delete event error:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

// Get event registrations (admin only)
app.get('/admin/events/:id/registrations', requireAdmin, async c => {
  try {
    const id = c.req.param('id')
    if (!id || isNaN(Number(id))) return c.json({ error:'invalid_event_id' },400)
    const evId = Number(id)
    await ensureTransactionPaymentMethod(c.env.DB)
    
    // Get event details
    const event = await c.env.DB.prepare('SELECT * FROM events WHERE event_id = ?').bind(evId).first()
    if (!event) {
      return c.json({ error: 'event_not_found' }, 404)
    }
    
    // Get all tickets/registrations for this event
    const registrations = await c.env.DB.prepare(`
      SELECT 
        t.id,
        t.user_id,
        t.status,
        tr.amount,
        tr.currency,
        tr.payment_status,
        t.created_at,
        CASE
          WHEN lower(COALESCE(NULLIF(TRIM(tr.email), ''), u.email, '')) = 'walk-in@dicebastion.local' THEN ''
          ELSE COALESCE(NULLIF(TRIM(tr.email), ''), u.email)
        END AS email,
        COALESCE(NULLIF(TRIM(tr.name), ''), u.name) AS name,
        tr.order_ref,
        tr.payment_id,
        tr.payment_method
      FROM tickets t
      LEFT JOIN users u ON t.user_id = u.user_id
      LEFT JOIN transactions tr ON tr.reference_id = t.id AND tr.transaction_type = 'ticket'
      WHERE t.event_id = ?
      ORDER BY t.created_at DESC
    `).bind(evId).all()
    
    return c.json({ 
      success: true,
      event: {
        id: event.event_id,
        name: event.event_name,
        date: event.event_datetime,
        capacity: event.capacity,
        tickets_sold: event.tickets_sold,
        requires_purchase: event.requires_purchase
      },
      registrations: registrations.results || []
    })
  } catch (e) {
    console.error('Get event registrations error:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

// Get all event registrations summary (admin only)
app.get('/admin/registrations', requireAdmin, async c => {
  try {
    // Get all events with registration counts
    const events = await c.env.DB.prepare(`
      SELECT 
        e.event_id,
        e.event_name,
        e.event_datetime,
        e.capacity,
        e.tickets_sold,
        e.requires_purchase,
        e.is_active,
        e.is_recurring,
        e.recurrence_pattern,
        COUNT(t.id) as total_registrations,
        SUM(CASE WHEN t.status = 'active' THEN 1 ELSE 0 END) as confirmed_registrations,
        SUM(CASE WHEN t.status = 'pending' THEN 1 ELSE 0 END) as pending_registrations
      FROM events e
      LEFT JOIN tickets t ON e.event_id = t.event_id
      WHERE (e.event_datetime >= datetime('now', '-7 days') OR e.is_recurring = 1)
        AND e.is_active = 1
      GROUP BY e.event_id
      ORDER BY e.event_datetime ASC
    `).all()
    
    // For recurring events, calculate the next occurrence
    const processedEvents = (events.results || []).map(event => {
      if (event.is_recurring === 1) {
        const nextOccurrence = calculateNextOccurrence(event, new Date())
        if (nextOccurrence) {
          return {
            ...event,
            event_datetime: nextOccurrence.toISOString()
          }
        }
      }
      return event
    })

    processedEvents.sort((a, b) => {
      const ta = Date.parse(a.event_datetime)
      const tb = Date.parse(b.event_datetime)
      return (Number.isNaN(ta) ? Infinity : ta) - (Number.isNaN(tb) ? Infinity : tb)
    })
    
    return c.json({ 
      success: true,
      events: processedEvents
    })
  } catch (e) {
    console.error('Get registrations summary error:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

// Create ticket checkout with idempotency + Turnstile
app.post('/events/:id/checkout', async c => {
  try {
    const id = c.req.param('id')
    if (!id || isNaN(Number(id))) return c.json({ error:'invalid_event_id' },400)
    const evId = Number(id)
    const ip = c.req.header('CF-Connecting-IP')
    const debugMode = ['1','true','yes'].includes(String(c.req.query('debug') || c.env.DEBUG || '').toLowerCase())
    
    // Rate limiting: 5 requests per minute per IP (same as shop checkout)
    if (!checkRateLimit(ip, eventCheckoutRateLimits, 5, 1)) {
      return c.json({ error: 'rate_limit_exceeded', message: 'Too many event checkout requests. Please try again in a minute.' }, 429)
    }
    
    const idem = c.req.header('Idempotency-Key')?.trim()
    const body = await c.req.json()
    const { email, name, privacyConsent, marketingConsent, turnstileToken } = body
    if (!email) return c.json({ error:'email_required' },400)
    if (!EMAIL_RE.test(email)) return c.json({ error:'invalid_email' },400)
    if (!privacyConsent) return c.json({ error:'privacy_consent_required' },400)
    if (name && name.length > 200) return c.json({ error:'name_too_long' },400)
    // Cloudflare Turnstile check disabled on payment endpoints (was failing) — uncomment to re-enable:
    // const tsOk = await verifyTurnstile(c.env, turnstileToken, ip, debugMode, c)
    // if (!tsOk) return c.json({ error:'turnstile_failed' },403)

    const ev = await c.env.DB.prepare('SELECT * FROM events WHERE event_id = ?').bind(evId).first()
    if (!ev) return c.json({ error:'event_not_found' },404)
    const bookable = await assertBookableEventRow(c.env.DB, ev)
    if (!bookable.ok) {
      return c.json({ error: bookable.error, message: bookable.message }, 400)
    }
    if (ev.capacity && ev.tickets_sold >= ev.capacity) return c.json({ error:'sold_out' },409)

    const sessionUser = await getSessionUser(c.env.DB, c.req.header('X-Session-Token'))
    const ident = sessionUser
      ? { id: sessionUser.user_id, email: sessionUser.email, name: sessionUser.name || clampStr(name, 200) }
      : await getOrCreateIdentity(c.env.DB, email, clampStr(name,200))
    if (!ident || typeof ident.id === 'undefined' || ident.id === null) {
      console.error('identity missing id', ident)
      return c.json({ error:'identity_error' },500)
    }
    // Guests never apply credit; logged-in users opt in by default.
    const applyCreditRequested = body.apply_store_credit !== false && !!sessionUser

    const isActive = !!(await getActiveMembership(c.env.DB, ident.id))
    const amount = Number(isActive ? ev.membership_price : ev.non_membership_price)
    if (!Number.isFinite(amount)) return c.json({ error:'invalid_amount' },400)
    if (amount <= 0) return c.json({ error:'invalid_amount' },400)
    const currency = c.env.CURRENCY || 'GBP'
    const amountDuePence = Math.round(amount * 100)

    let creditAppliedPence = 0
    let cardDuePence = amountDuePence
    if (sessionUser && applyCreditRequested) {
      await releaseAbandonedCreditReservations(c.env.DB, c.env, { userId: sessionUser.user_id, olderThanMinutes: 2, limit: 5 })
        .catch(err => console.error('[events/checkout] credit release sweep failed:', err))
      const balance = await getStoreCreditBalance(c.env.DB, sessionUser.user_id)
      const split = computeCreditSplit(amountDuePence, balance, true)
      creditAppliedPence = split.creditAppliedPence
      cardDuePence = split.cardDuePence
    }

    if (cardDuePence > 0 && cardDuePence < SHOP_MIN_PAYMENT_PENCE) {
      return c.json({
        error: 'card_charge_below_minimum',
        message: 'Card charge would be under £1.00. Use enough store credit to cover the ticket in full, or pay the full amount by card.'
      }, 400)
    }

    await migrateToTransactions(c.env.DB)

    const order_ref = `EVT-${evId}-${crypto.randomUUID()}`
    
    // Idempotency check in transactions table
    if (idem){
      const existing = await c.env.DB.prepare(`
        SELECT t.*, ti.id as ticket_id, ti.status as ticket_status FROM transactions t
        JOIN tickets ti ON ti.id = t.reference_id
        WHERE t.transaction_type = 'ticket' AND t.user_id = ? AND t.idempotency_key = ?
        ORDER BY t.id DESC LIMIT 1
      `).bind(ident.id, idem).first()
      const existingCardDue = existing?.card_charged_pence
      const isCreditOnlyReuse =
        existing &&
        Number(existing.credit_applied_pence || 0) > 0 &&
        existingCardDue != null &&
        Number(existingCardDue) === 0
      if (existing && (existing.checkout_id || isCreditOnlyReuse)){
        if (isCreditOnlyReuse && existing.ticket_status !== 'active') {
          const confirm = await confirmTicketPurchase(c.env.DB, c.env, { orderRef: existing.order_ref, payment: null })
          if (!confirm.ok) {
            return c.json({ error: confirm.error || 'credit_activation_failed' }, confirm.httpStatus || 500)
          }
        }
        return c.json({
          orderRef: existing.order_ref,
          checkoutId: existing.checkout_id || null,
          reused: true,
          paid_with_credit_only: isCreditOnlyReuse,
          credit_applied_pence: Number(existing.credit_applied_pence || 0),
          card_charged_pence: Number(existingCardDue != null ? existingCardDue : Math.round(Number(existing.amount) * 100))
        })
      }
    }

    const colParts = ['event_id', 'user_id', 'status', 'created_at']
    const bindVals = [evId, ident.id, 'pending', toIso(new Date())]
    
    const placeholders = colParts.map(()=>'?').join(',')
    const ticketResult = await c.env.DB.prepare(`INSERT INTO tickets (${colParts.join(',')}) VALUES (${placeholders}) RETURNING id`).bind(...bindVals).first()
    const ticketId = ticketResult?.id || (await c.env.DB.prepare('SELECT last_insert_rowid() as id').first()).id

    let checkoutId = null
    if (cardDuePence > 0) {
      let checkout
      try {
        // redirectUrl recovers activation if the SumUp widget is unmounted mid-3DS
        // (e.g. user switches email and starts a second checkout while the first charges).
        checkout = await createCheckout(c.env, {
          amount: cardDuePence / 100,
          currency,
          orderRef: order_ref,
          title: ev.event_name,
          description: `Ticket for ${ev.event_name}` + (creditAppliedPence > 0 ? ` (store credit £${(creditAppliedPence / 100).toFixed(2)})` : ''),
          redirectUrl: `${siteUrl(c.env)}/thank-you?orderRef=${encodeURIComponent(order_ref)}`,
          // Webhooks are only enabled for flows whose activation is race-safe against the
          // browser confirm. Membership/bundle activation charges a saved card and is not.
          webhookUrl: `${siteUrl(c.env)}/api/webhooks/sumup`
        })
      } catch (e) {
        console.error('SumUp checkout failed for event', evId, e)
        return c.json({ error:'sumup_checkout_failed', message:String(e?.message||e) },502)
      }
      if (!checkout.id) {
        console.error('event checkout missing id', checkout)
        return c.json({ error: 'sumup_missing_id' }, 502)
      }
      checkoutId = checkout.id
    }
    
    await c.env.DB.prepare(`
      INSERT INTO transactions (transaction_type, reference_id, user_id, email, name, order_ref,
                                checkout_id, amount, currency, payment_status, idempotency_key,
                                credit_applied_pence, card_charged_pence)
      VALUES ('ticket', ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)
    `).bind(ticketId, ident.id, email, clampStr(name,200), order_ref, checkoutId,
            String(amount), currency, idem || null, creditAppliedPence, cardDuePence).run()
    
    await handleEmailPreferencesOptIn(c.env.DB, ident.id, marketingConsent)

    if (creditAppliedPence > 0) {
      const debit = await settleTicketCredit(c.env.DB, {
        userId: ident.id,
        ticketId,
        orderRef: order_ref,
        targetPence: creditAppliedPence
      })
      if (!debit.ok) {
        await c.env.DB.prepare(
          `UPDATE transactions SET payment_status = 'FAILED', updated_at = ? WHERE order_ref = ?`
        ).bind(toIso(new Date()), order_ref).run()
        return c.json({ error: 'insufficient_credit', message: 'Store credit could not be applied.' }, 409)
      }
    }

    if (cardDuePence === 0) {
      const confirm = await confirmTicketPurchase(c.env.DB, c.env, { orderRef: order_ref, payment: null })
      if (!confirm.ok) {
        return c.json({ error: confirm.error || 'credit_activation_failed' }, confirm.httpStatus || 500)
      }
      return c.json({
        orderRef: order_ref,
        checkoutId: null,
        paid_with_credit_only: true,
        credit_applied_pence: creditAppliedPence,
        card_charged_pence: 0
      })
    }
    
    return c.json({
      orderRef: order_ref,
      checkoutId,
      credit_applied_pence: creditAppliedPence,
      card_charged_pence: cardDuePence
    })
  } catch (e) {
    const debugMode = ['1','true','yes'].includes(String(c.req.query('debug') || c.env.DEBUG || '').toLowerCase())
    console.error('events checkout error', e)
    return c.json(debugMode ? { error:'internal_error', detail: String(e), stack: String(e?.stack||'') } : { error:'internal_error' },500)
  }
})

// Create ticket + membership bundle checkout
app.post('/events/:id/checkout-with-membership', async c => {
  try {
    const id = c.req.param('id')
    if (!id || isNaN(Number(id))) return c.json({ error:'invalid_event_id' },400)
    const evId = Number(id)
    const ip = c.req.header('CF-Connecting-IP')
    const debugMode = ['1','true','yes'].includes(String(c.req.query('debug') || c.env.DEBUG || '').toLowerCase())
    
    // Rate limiting
    if (!checkRateLimit(ip, eventCheckoutRateLimits, 5, 1)) {
      return c.json({ error: 'rate_limit_exceeded', message: 'Too many checkout requests. Please try again in a minute.' }, 429)
    }
    
    const idem = c.req.header('Idempotency-Key')?.trim()
    const { email, name, privacyConsent, marketingConsent, turnstileToken, membershipPlan, autoRenew } = await c.req.json()
    if (!email) return c.json({ error:'email_required' },400)
    if (!EMAIL_RE.test(email)) return c.json({ error:'invalid_email' },400)
    if (!privacyConsent) return c.json({ error:'privacy_consent_required' },400)
    if (!membershipPlan) return c.json({ error:'membership_plan_required' },400)
    if (name && name.length > 200) return c.json({ error:'name_too_long' },400)
    // Cloudflare Turnstile check disabled on payment endpoints (was failing) — uncomment to re-enable:
    // const tsOk = await verifyTurnstile(c.env, turnstileToken, ip, debugMode, c)
    // if (!tsOk) return c.json({ error:'turnstile_failed' },403)

    const ev = await c.env.DB.prepare('SELECT * FROM events WHERE event_id = ?').bind(evId).first()
    if (!ev) return c.json({ error:'event_not_found' },404)
    const bookable = await assertBookableEventRow(c.env.DB, ev)
    if (!bookable.ok) {
      return c.json({ error: bookable.error, message: bookable.message }, 400)
    }
    if (ev.capacity && ev.tickets_sold >= ev.capacity) return c.json({ error:'sold_out' },409)

    // Get the membership service/plan
    const svc = await getServiceForPlan(c.env.DB, membershipPlan)
    if (!svc || svc.active !== 1) return c.json({ error:'invalid_membership_plan' },400)

    const ident = await getOrCreateIdentity(c.env.DB, email, clampStr(name,200))
    if (!ident || typeof ident.id === 'undefined' || ident.id === null) {
      console.error('identity missing id', ident)
      return c.json({ error:'identity_error' },500)
    }

    // Calculate combined price: membership + member event price
    const membershipAmount = Number(svc.amount || 0)
    const eventAmount = Number(ev.membership_price || 0) // Always use member price for bundle
    const totalAmount = membershipAmount + eventAmount
    
    if (!Number.isFinite(totalAmount) || totalAmount <= 0) return c.json({ error:'invalid_amount' },400)
    const currency = c.env.CURRENCY || 'GBP'

    const s = await getSchema(c.env.DB)
    await migrateToTransactions(c.env.DB)

    const order_ref = `BUNDLE-${evId}-${crypto.randomUUID()}`
    
    // Idempotency check
    if (idem){
      const existing = await c.env.DB.prepare(`
        SELECT * FROM transactions
        WHERE transaction_type = 'event_membership_bundle' AND user_id = ? AND idempotency_key = ?
        ORDER BY id DESC LIMIT 1
      `).bind(ident.id, idem).first()
      if (existing && existing.checkout_id){
        return c.json({ orderRef: existing.order_ref, checkoutId: existing.checkout_id, reused: true })
      }
    }

    // Auto-renewal is always enabled — users get a 7-day reminder email before renewal
    const autoRenewValue = 1
    
    // Create pending membership record
    const membershipResult = await c.env.DB.prepare(`
      INSERT INTO memberships (user_id, plan, status, auto_renew, order_ref)
      VALUES (?, ?, 'pending', ?, ?) RETURNING id
    `).bind(ident.id, membershipPlan, autoRenewValue, order_ref).first()
    const membershipId = membershipResult?.id || (await c.env.DB.prepare('SELECT last_insert_rowid() as id').first()).id

    // Create pending ticket record
    const ticketResult = await c.env.DB.prepare(`
      INSERT INTO tickets (event_id, user_id, status, created_at)
      VALUES (?, ?, 'pending', ?) RETURNING id
    `).bind(evId, ident.id, toIso(new Date())).first()
    const ticketId = ticketResult?.id || (await c.env.DB.prepare('SELECT last_insert_rowid() as id').first()).id

    let checkout
    let customerId = null
    try {
      // Create or get SumUp customer for card tokenization (auto-renewal is always enabled)
      customerId = await getOrCreateSumUpCustomer(c.env, ident)
      console.log('[Bundle Checkout] Using SumUp customer ID:', customerId)

      // Use tokenization checkout — SumUp auths the real amount and instantly reimburses it.
      // The real bundle amount is charged separately after the card is saved.
      checkout = await createCheckout(c.env, { 
        amount: totalAmount, 
        currency, 
        orderRef: order_ref, 
        title: `${membershipPlan} Membership + ${ev.event_name}`,
        description: `Card setup for ${membershipPlan} membership + ${ev.event_name} bundle`,
        savePaymentInstrument: true,
        customerId
      })
    } catch (e) {
      console.error('SumUp checkout failed for bundle', e)
      return c.json({ error:'sumup_checkout_failed', message:String(e?.message||e) },502)
    }
    if (!checkout.id) {
      console.error('bundle checkout missing id', checkout)
      return c.json({ error: 'sumup_missing_id' }, 502)
    }
    
    // Store transaction with both membership and ticket IDs
    // Note: We use reference_id for membership_id, and store ticket_id in the order_ref prefix (BUNDLE-{eventId}-{uuid})
    // The ticket can be looked up via event_id + user_id when needed
    await c.env.DB.prepare(`
      INSERT INTO transactions (transaction_type, reference_id, user_id, email, name, order_ref,
                                checkout_id, amount, currency, payment_status, idempotency_key)
      VALUES ('event_membership_bundle', ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)
    `).bind(
      membershipId, // Primary reference is membership
      ident.id, 
      email, 
      clampStr(name,200), 
      order_ref, 
      checkout.id,
      String(totalAmount), 
      currency, 
      idem || null
    ).run()
    
    // Also store the ticket_id association for easy lookup during confirmation
    // We'll look it up using: event_id + user_id + status='pending' when processing the bundle confirmation
    console.log(`[Bundle Checkout] Linked: membership_id=${membershipId}, ticket_id=${ticketId}, event_id=${evId}`)
    
    // Handle email preferences opt-in
    await handleEmailPreferencesOptIn(c.env.DB, ident.id, marketingConsent)
    
    console.log(`[Bundle Checkout] Created for user ${ident.id}: membership ${membershipId}, ticket ${ticketId}, total £${totalAmount}`)
    
    return c.json({ 
      orderRef: order_ref, 
      checkoutId: checkout.id,
      membershipId,
      ticketId,
      totalAmount,
      currency
    })
  } catch (e) {
    const debugMode = ['1','true','yes'].includes(String(c.req.query('debug') || c.env.DEBUG || '').toLowerCase())
    console.error('bundle checkout error', e)
    return c.json(debugMode ? { error:'internal_error', detail: String(e), stack: String(e?.stack||'') } : { error:'internal_error' },500)
  }
})

// Production guard: /_debug/* exposes schema and payment internals, so it is hidden
// unless DEBUG mode is on or a valid admin key is supplied. Returns 404 otherwise.
app.use('/_debug/*', async (c, next) => {
  const debugEnabled = ['1','true','yes'].includes(String(c.env.DEBUG || '').toLowerCase())
  const adminKey = c.req.header('X-Admin-Key')
  const hasAdminKey = !!adminKey && !!c.env.ADMIN_KEY && adminKey === c.env.ADMIN_KEY
  if (!debugEnabled && !hasAdminKey) return c.notFound()
  await next()
})

// Optional tiny debug endpoint
app.get('/_debug/ping', c => {
  const origin = c.req.header('Origin') || ''
  const allowed = (c.env.ALLOWED_ORIGIN || '').split(',').map(s=>s.trim()).filter(Boolean)
  const allow = allowed.includes(origin) ? origin : (allowed[0] || '')
  return c.json({ ok:true, origin, allow, allowed })
})

// Debug endpoint to test event/transaction lookup
app.get('/_debug/event-confirm/:orderRef', async c => {
  const orderRef = c.req.param('orderRef')
  
  const transaction = await c.env.DB.prepare('SELECT * FROM transactions WHERE order_ref = ? AND transaction_type = "ticket"').bind(orderRef).first()
  if (!transaction) return c.json({ error: 'transaction_not_found' })
  
  const ticket = await c.env.DB.prepare('SELECT * FROM tickets WHERE id = ?').bind(transaction.reference_id).first()
  if (!ticket) return c.json({ error: 'ticket_not_found' })
  
  const event = await c.env.DB.prepare('SELECT * FROM events WHERE event_id = ?').bind(ticket.event_id).first()
  
  return c.json({
    transaction,
    ticket,
    event: event || null,
    event_found: !!event
  })
})

// Debug endpoint to check SumUp payment status
app.get('/_debug/sumup-payment/:checkoutId', async c => {
  const checkoutId = c.req.param('checkoutId')
  
  try {
    const payment = await fetchPayment(c.env, checkoutId)
    return c.json({
      checkout_id: checkoutId,
      payment_status: payment?.status,
      payment_amount: payment?.amount,
      payment_currency: payment?.currency,
      payment_full: payment
    })
  } catch (err) {
    return c.json({
      error: 'failed_to_fetch',
      message: err.message
    }, 500)
  }
})

// Debug schema inspector
app.get('/_debug/schema', async c => {
  try {
    const s = await getSchema(c.env.DB)
    const memberships = await c.env.DB.prepare('PRAGMA table_info(memberships)').all().catch(()=>({ results: [] }))
    const tickets = await c.env.DB.prepare('PRAGMA table_info(tickets)').all().catch(()=>({ results: [] }))
    const tables = await c.env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().catch(()=>({ results: [] }))
    const ticketFkCol = 'user_id'
    return c.json({ ok:true, schema: s, ticketFkCol, tables: tables.results||[], memberships: memberships.results||[], tickets: tickets.results||[] })
  } catch (e) {
    return c.json({ ok:false, error: String(e) }, 500)
  }
})

// === Auto-Renewal Management Endpoints ===

// Get auto-renewal status for a user
app.get('/membership/auto-renewal', async (c) => {
  const email = c.req.query('email')
  if (!email || !EMAIL_RE.test(email)) return c.json({ error: 'invalid_email' }, 400)
  
  const ident = await findIdentityByEmail(c.env.DB, email)
  if (!ident) return c.json({ enabled: false, hasPaymentMethod: false })
  
  const membership = await getActiveMembership(c.env.DB, ident.id)
  if (!membership) return c.json({ enabled: false, hasPaymentMethod: false })
  
  const instrument = await getActivePaymentInstrument(c.env.DB, ident.id)
  
  return c.json({
    enabled: membership.auto_renew === 1,
    hasPaymentMethod: !!instrument,
    paymentMethod: instrument ? {
      cardType: instrument.card_type,
      last4: instrument.last_4,
      expiryMonth: instrument.expiry_month,
      expiryYear: instrument.expiry_year
    } : null,
    membershipEndDate: membership.end_date,
    plan: membership.plan
  })
})

// Toggle auto-renewal on/off
app.post('/membership/auto-renewal/toggle', async (c) => {
  try {
    const { email, enabled } = await c.req.json()
    if (!email || !EMAIL_RE.test(email)) return c.json({ error: 'invalid_email' }, 400)
    if (typeof enabled !== 'boolean') return c.json({ error: 'enabled must be boolean' }, 400)
    
    const ident = await findIdentityByEmail(c.env.DB, email)
    if (!ident) return c.json({ error: 'user_not_found' }, 404)
    
    const membership = await getActiveMembership(c.env.DB, ident.id)
    if (!membership) return c.json({ error: 'no_active_membership' }, 404)
    
    await c.env.DB.prepare('UPDATE memberships SET auto_renew = ? WHERE id = ?')
      .bind(enabled ? 1 : 0, membership.id).run()
    
    return c.json({ ok: true, enabled })
  } catch (e) {
    console.error('Toggle auto-renewal error:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

// Remove saved payment method (disables auto-renewal)
app.post('/membership/payment-method/remove', async (c) => {
  try {
    const { email } = await c.req.json()
    if (!email || !EMAIL_RE.test(email)) return c.json({ error: 'invalid_email' }, 400)
    
    const ident = await findIdentityByEmail(c.env.DB, email)
    if (!ident) return c.json({ error: 'user_not_found' }, 404)
      // Deactivate all payment instruments
    await c.env.DB.prepare('UPDATE payment_instruments SET is_active = 0 WHERE user_id = ?')
      .bind(ident.id).run()
    
    // Disable auto-renewal for active memberships
    await c.env.DB.prepare('UPDATE memberships SET auto_renew = 0, payment_instrument_id = NULL WHERE user_id = ? AND status = "active"')
      .bind(ident.id).run()
    
    return c.json({ ok: true })
  } catch (e) {
    console.error('Remove payment method error:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

// Manually retry a failed renewal (useful after user updates payment method)
app.post('/membership/retry-renewal', requireAdmin, async (c) => {
  try {
    const { email } = await c.req.json()
    if (!email || !EMAIL_RE.test(email)) return c.json({ error: 'invalid_email' }, 400)
    
    const ident = await findIdentityByEmail(c.env.DB, email)
    if (!ident) return c.json({ error: 'user_not_found' }, 404)
    
    // Find membership with failed renewal
    const membership = await getActiveMembership(c.env.DB, ident.id)
    if (!membership) return c.json({ error: 'no_active_membership' }, 404)
    
    if (!membership.renewal_failed_at && membership.renewal_attempts === 0) {
      return c.json({ error: 'no_failed_renewal', message: 'No failed renewal attempts found' }, 400)
    }
    
    console.log(`Manual retry for membership ${membership.id}`)
    
    // Reset attempts and try renewal
    await c.env.DB.prepare('UPDATE memberships SET renewal_attempts = 0 WHERE id = ?').bind(membership.id).run()
    const result = await processMembershipRenewal(c.env.DB, membership, c.env)
    
    return c.json({ 
      ok: true, 
      success: result.success,
      message: result.success ? 'Renewal successful' : 'Renewal failed',
      details: result
    })
  } catch (e) {
    console.error('Manual renewal retry error:', e)
    return c.json({ error: 'internal_error', details: String(e) }, 500)
  }
})

// Test endpoint to manually trigger renewal for a specific user (by email or user_id)
app.get('/test/renew-user', requireAdmin, async (c) => {
  const email = c.req.query('email')
  const userIdParam = c.req.query('user_id')
  if (!email && !userIdParam) return c.json({ error: 'email or user_id required' }, 400)

  try {
    let userId
    if (userIdParam) {
      userId = Number(userIdParam)
      if (!Number.isInteger(userId)) return c.json({ error: 'invalid_user_id' }, 400)
      const user = await c.env.DB.prepare('SELECT user_id FROM users WHERE user_id = ?').bind(userId).first()
      if (!user) return c.json({ error: 'user_not_found' }, 404)
    } else {
      const ident = await findIdentityByEmail(c.env.DB, email)
      if (!ident) return c.json({ error: 'user_not_found' }, 404)
      userId = ident.id
    }

    // Find active membership with auto-renewal
    const membership = await c.env.DB.prepare(`
      SELECT * FROM memberships 
      WHERE user_id = ?
        AND status = 'active' 
        AND auto_renew = 1
      LIMIT 1
    `).bind(userId).first()
    
    if (!membership) {
      return c.json({ error: 'no_auto_renew_membership' }, 404)
    }
    
    console.log('Manually triggering renewal for membership:', membership.id)
    const result = await processMembershipRenewal(c.env.DB, membership, c.env)
    
    return c.json({ 
      success: result.success, 
      membership_id: membership.id,
      result 
    })
  } catch (e) {
    console.error('Manual renewal test error:', e)
    return c.json({ error: String(e), stack: String(e.stack || '') }, 500)
  }
})

// Test endpoint to manually trigger event reminders
app.get('/test/event-reminders', requireAdmin, async (c) => {
  try {
    console.log('Manually triggering event reminders cron job...')
    await processEventReminders(c.env)
    
    return c.json({ 
      success: true,
      message: 'Event reminders processed. Check logs for details.'
    })
  } catch (e) {
    console.error('Manual event reminders error:', e)
    return c.json({ error: String(e), stack: String(e.stack || '') }, 500)
  }
})

// Test endpoint to manually trigger auto-renewals
app.get('/test/auto-renewals', requireAdmin, async (c) => {
  try {
    console.log('Manually triggering auto-renewals cron job...')
    await processAutoRenewals(c.env)
    
    return c.json({ 
      success: true,
      message: 'Auto-renewals processed. Check logs for details.'
    })
  } catch (e) {
    console.error('Manual auto-renewals error:', e)
    return c.json({ error: String(e), stack: String(e.stack || '') }, 500)
  }
})

// Test endpoint to manually trigger delayed account setup emails
app.get('/test/delayed-emails', requireAdmin, async (c) => {
  try {
    console.log('Manually triggering delayed account setup emails cron job...')
    await processDelayedAccountSetupEmails(c.env)
    
    return c.json({ 
      success: true,
      message: 'Delayed account setup emails processed. Check logs for details.'
    })
  } catch (e) {
    console.error('Manual delayed emails error:', e)
    return c.json({ error: String(e), stack: String(e.stack || '') }, 500)
  }
})


// ============================================================================
// PRODUCT & SHOP API ENDPOINTS
// ============================================================================

// ---------- Product SEO Page Generator ----------
// Produces a rich HTML landing page with Product JSON-LD for Google Shopping,
// Open Graph tags for social sharing, and BreadcrumbList for SERP breadcrumbs.
// https://developers.google.com/search/docs/appearance/structured-data/product
function stripProductSeoHtml(html) {
  return String(html || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim()
}

function productPlainDescription(product) {
  const summaryPlain = stripProductSeoHtml(product?.summary)
  const descriptionPlain = stripProductSeoHtml(product?.description)
  const fullPlain = stripProductSeoHtml(product?.full_description)
  return summaryPlain || descriptionPlain || fullPlain ||
    'Available from Dice Bastion in Gibraltar — board games, Magic: The Gathering (MTG), trading cards, miniatures, and accessories. Local collection available.'
}

function buildProductShellSeo(product) {
  const shop = 'https://shop.dicebastion.com'
  const title = `${product.name || 'Product'} | Dice Bastion Shop, Gibraltar`
  return {
    title,
    canonical: getShopProductUrl(product.slug || ''),
    description: clampSeoText(productPlainDescription(product), 160),
    ogType: 'product',
    ogImage: resolveProductPrimaryImage(product, shop)
  }
}

function appendProductGtinSchema(schema, product) {
  const gtinDigits = String(product?.ean || '').replace(/\D/g, '')
  if (gtinDigits.length === 13) schema.gtin13 = gtinDigits
  else if (gtinDigits.length === 12) schema.gtin12 = gtinDigits
  else if (gtinDigits.length === 8) schema.gtin8 = gtinDigits
  else if (product?.slug) schema.mpn = product.slug
}

function renderProductPageGallery(images, escapedName) {
  const e = (s) => String(s || '').replace(/[<>"&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '"': '&quot;', '&': '&amp;' }[c]))
  if (!images.length) return ''
  if (images.length === 1) {
    return `<img src="${e(images[0])}" alt="${escapedName}" loading="eager" decoding="async" fetchpriority="high">`
  }
  const slides = images.map((src, i) => {
    const active = i === 0 ? ' is-active' : ''
    const loading = i === 0 ? 'eager' : 'lazy'
    const priority = i === 0 ? ' fetchpriority="high"' : ''
    return `<img class="gallery-slide${active}" src="${e(src)}" alt="${escapedName}" loading="${loading}" decoding="async"${priority}>`
  }).join('')
  return `<div class="gallery" data-gallery>
<button type="button" class="gallery-nav gallery-prev" aria-label="Previous image"><span class="gallery-chevron"></span></button>
${slides}
<button type="button" class="gallery-nav gallery-next" aria-label="Next image"><span class="gallery-chevron"></span></button>
<span class="gallery-status" aria-live="polite">1 / ${images.length}</span>
</div>
<script>
(function () {
  var root = document.querySelector('[data-gallery]');
  if (!root) return;
  var slides = root.querySelectorAll('.gallery-slide');
  var status = root.querySelector('.gallery-status');
  var i = 0;
  function show(n) {
    i = (n + slides.length) % slides.length;
    for (var s = 0; s < slides.length; s++) slides[s].classList.toggle('is-active', s === i);
    if (status) status.textContent = (i + 1) + ' / ' + slides.length;
  }
  root.querySelector('.gallery-prev').addEventListener('click', function () { show(i - 1); });
  root.querySelector('.gallery-next').addEventListener('click', function () { show(i + 1); });
})();
</script>`
}

function generateProductSeoPage(product, allCategories) {
  const e = s => (s || '').replace(/[<>"&]/g, c => ({'<':'&lt;','>':'&gt;','"':'&quot;','&':'&amp;'}[c]));
  const shop = 'https://shop.dicebastion.com';
  const name = e(product.name || 'Product');
  const slug = product.slug || '';
  const productImages = collectProductImageUrls(product, shop);
  const pageImages = productPageImageUrls(product, shop);
  const img = resolveProductPrimaryImage(product, shop);
  const galleryHtml = renderProductPageGallery(pageImages, name);
  const plainForMeta = productPlainDescription(product);
  const descTrunc = plainForMeta.length > 160 ? plainForMeta.substring(0, 157) + '...' : plainForMeta;
  const desc = e(descTrunc);
  const bodyHtml = product.full_description || product.description || product.summary || '';
  const url = getShopProductUrl(slug);
  const shopModalUrl = url;
  const priceNum = (Number(product.price) || 0) / 100;
  const priceDisplay = priceNum.toFixed(2);
  const inStock = (product.stock_quantity || 0) > 0;
  const isPreorder = product.release_date && new Date(product.release_date) > new Date();
  const ogAvailability = isPreorder ? 'preorder' : inStock ? 'in stock' : 'out of stock';
  const categories = parseProductCategoryNames(product.category);
  const primaryCategory = categories[0] || 'Tabletop Gaming';

  // Google Product structured data (JSON-LD)
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    'name': product.name || 'Product',
    'description': plainForMeta,
    'image': productImages.length ? (productImages.length === 1 ? productImages[0] : productImages) : img,
    'url': url,
    'sku': slug,
    'itemCondition': 'https://schema.org/NewCondition',
    'category': primaryCategory,
    'brand': {
      '@type': 'Brand',
      'name': 'Dice Bastion'
    },
    'offers': {
      '@type': 'Offer',
      'url': url,
      'priceCurrency': product.currency || 'GBP',
      'price': priceNum,
      'availability': isPreorder
        ? 'https://schema.org/PreOrder'
        : inStock
          ? 'https://schema.org/InStock'
          : 'https://schema.org/OutOfStock',
      'seller': {
        '@type': 'Organization',
        'name': 'Dice Bastion',
        'url': shop,
        'areaServed': { '@type': 'Country', 'name': 'Gibraltar' }
      },
      'shippingDetails': {
        '@type': 'OfferShippingDetails',
        'shippingDestination': {
          '@type': 'DefinedRegion',
          'addressCountry': 'GI'
        },
        'deliveryTime': {
          '@type': 'ShippingDeliveryTime',
          'handlingTime': { '@type': 'QuantitativeValue', 'minValue': 0, 'maxValue': 1, 'unitCode': 'DAY' },
          'transitTime': { '@type': 'QuantitativeValue', 'minValue': 0, 'maxValue': 1, 'unitCode': 'DAY' }
        },
        'shippingRate': { '@type': 'MonetaryAmount', 'value': '0', 'currency': 'GBP' }
      },
      'hasMerchantReturnPolicy': {
        '@type': 'MerchantReturnPolicy',
        'applicableCountry': 'GI',
        'returnPolicyCategory': 'https://schema.org/MerchantReturnFiniteReturnWindow',
        'merchantReturnDays': 14,
        'returnMethod': 'https://schema.org/ReturnInStore'
      }
    }
  };

  if (isPreorder && product.release_date) {
    schema.offers.availabilityStarts = product.release_date;
  }
  appendProductGtinSchema(schema, product);

  // BreadcrumbList for SERP breadcrumbs
  const breadcrumbs = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    'itemListElement': [
      { '@type': 'ListItem', 'position': 1, 'name': 'Shop', 'item': shop },
      ...(categories[0] ? [{ '@type': 'ListItem', 'position': 2, 'name': categories[0], 'item': getShopCategoryUrl(categories[0]) }] : []),
      { '@type': 'ListItem', 'position': categories[0] ? 3 : 2, 'name': product.name || 'Product' }
    ]
  };

  // Format release date for pre-orders
  let releaseDateStr = '';
  if (isPreorder && product.release_date) {
    try {
      releaseDateStr = new Date(product.release_date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    } catch {}
  }

  return `<!DOCTYPE html><html lang="en"><head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>${name} | Dice Bastion Shop, Gibraltar</title>
<meta name="description" content="${desc}">
<meta property="og:type" content="product"><meta property="og:url" content="${url}">
<meta property="og:title" content="${name}"><meta property="og:description" content="${desc}">
<meta property="og:image" content="${img}"><meta property="og:image:alt" content="${name}">
<meta property="og:site_name" content="Dice Bastion Shop">
<meta property="product:price:amount" content="${priceDisplay}"><meta property="product:price:currency" content="${product.currency || 'GBP'}">
<meta property="product:availability" content="${ogAvailability}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${name}">
<meta name="twitter:description" content="${desc}"><meta name="twitter:image" content="${img}">
<meta name="twitter:image:alt" content="${name}">
<script type="application/ld+json">${JSON.stringify(schema)}</script>
<script type="application/ld+json">${JSON.stringify(breadcrumbs)}</script>
<link rel="canonical" href="${url}">
<link rel="sitemap" type="application/xml" title="Product Image Sitemap" href="${shop}/products/sitemap-images.xml">
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#1a1a2e;color:#e0e0e0;min-height:100vh;display:flex;flex-direction:column;align-items:center}
.header{width:100%;padding:1rem 1.5rem;background:#16162a;text-align:center;border-bottom:1px solid #2a2a4a}
.header a{color:#e0e0e0;text-decoration:none;font-size:1.1rem;font-weight:600}
.breadcrumb{max-width:640px;width:100%;margin:1rem auto 0;padding:0 1rem;font-size:.8rem;color:#808090}
.breadcrumb a{color:#a78bfa;text-decoration:none}
.breadcrumb a:hover{text-decoration:underline}
.card{max-width:640px;width:100%;margin:1rem auto 2rem;background:#16162a;border-radius:16px;overflow:hidden;border:1px solid #2a2a4a}
.card img{width:100%;height:auto;display:block;max-height:400px;object-fit:cover}
.card-body{padding:1.5rem}
h1{font-size:1.5rem;margin-bottom:.75rem;color:#fff}
.desc{color:#b0b0c0;line-height:1.6;margin-bottom:1.25rem}
.meta{display:flex;flex-wrap:wrap;gap:1rem;margin-bottom:1.5rem}
.meta-item{display:flex;flex-direction:column;gap:.15rem}
.meta-label{font-size:.75rem;text-transform:uppercase;letter-spacing:.05em;color:#808090}
.meta-value{font-size:.95rem;color:#e0e0e0}
.price{font-size:1.75rem;font-weight:700;color:#a78bfa;margin-bottom:1rem}
.badge{display:inline-block;padding:.2rem .6rem;border-radius:6px;font-size:.8rem;font-weight:600}
.badge-stock{background:#064e3b;color:#6ee7b7}
.badge-out{background:#4a1c1c;color:#f87171}
.badge-preorder{background:#4a2c0a;color:#fbbf24}
.categories{display:flex;flex-wrap:wrap;gap:.5rem;margin-bottom:1.25rem}
.cat-tag{padding:.25rem .75rem;background:#2a2a4a;border-radius:6px;font-size:.8rem;color:#c0c0d0;text-decoration:none}
.cat-tag:hover{background:#3a3a5a}
.cta{display:inline-block;padding:.75rem 2rem;background:#7c3aed;color:#fff;text-decoration:none;border-radius:10px;font-weight:600;font-size:1rem;transition:background .2s}
.cta:hover{background:#6d28d9}
.cta-disabled{background:#4a4a5a;cursor:not-allowed}
.gallery{position:relative;background:#12121f}
.card .gallery-slide{width:100%;height:auto;display:none;max-height:400px;object-fit:contain;background:#12121f}
.card .gallery-slide.is-active{display:block}
.gallery-nav{position:absolute;top:50%;transform:translateY(-50%);width:2.25rem;height:2.25rem;border-radius:999px;border:1px solid #3a3a5a;background:rgba(22,22,42,.9);cursor:pointer;z-index:1;display:flex;align-items:center;justify-content:center;padding:0}
.gallery-nav:hover{border-color:#a78bfa}
.gallery-prev{left:.65rem}
.gallery-next{right:.65rem}
.gallery-chevron{display:block;width:.45rem;height:.45rem;border-top:2px solid #e0e0e0;border-right:2px solid #e0e0e0}
.gallery-prev .gallery-chevron{transform:rotate(-135deg);margin-left:.15rem}
.gallery-next .gallery-chevron{transform:rotate(45deg);margin-right:.15rem}
.gallery-status{position:absolute;left:50%;bottom:.65rem;transform:translateX(-50%);font-size:.75rem;font-weight:600;color:#e0e0e0;background:rgba(22,22,42,.9);border:1px solid #3a3a5a;border-radius:999px;padding:.12rem .5rem}
.footer{margin-top:auto;padding:1.5rem;text-align:center;font-size:.85rem;color:#606070}
.footer a{color:#a78bfa;text-decoration:none}
</style>
</head><body>
<div class="header"><a href="${shop}">Dice Bastion Shop</a></div>
<div class="breadcrumb">
<a href="${shop}">Shop</a>${categories[0] ? ` › <a href="${getShopCategoryUrl(categories[0])}">${e(categories[0])}</a>` : ''} › ${name}
</div>
<div class="card">
${galleryHtml}
<div class="card-body">
<h1>${name}</h1>
${categories.length > 0 ? `<div class="categories">${categories.map(c => `<a class="cat-tag" href="${getShopCategoryUrl(c)}">${e(c)}</a>`).join('')}</div>` : ''}
<div class="price">£${priceDisplay}</div>
${bodyHtml ? `<div class="desc">${bodyHtml}</div>` : `<div class="desc">${e(plainForMeta)}</div>`}
<div class="meta">
<div class="meta-item"><span class="meta-label">Availability</span><span class="meta-value">${isPreorder ? `<span class="badge badge-preorder">Pre-order · ${releaseDateStr}</span>` : inStock ? `<span class="badge badge-stock">${product.stock_quantity} in stock</span>` : '<span class="badge badge-out">Out of stock</span>'}</span></div>
<div class="meta-item"><span class="meta-label">Pickup</span><span class="meta-value">Local collection</span></div>
</div>
<p class="desc" style="margin-top:0.5rem;font-size:0.9rem;">Opens this product in the Dice Bastion shop.</p>
<a class="${inStock || isPreorder ? 'cta' : 'cta cta-disabled'}" href="${shopModalUrl}">${isPreorder ? 'Pre-order in shop' : inStock ? 'Open in shop' : 'Out of Stock'}</a>
</div>
</div>
<div class="footer"><a href="${shop}">Back to Shop</a></div>
</body></html>`;
}

// Admin intro is plain text; a blank line starts a new paragraph.
function introParagraphsHtml(intro) {
  return String(intro || '')
    .split(/\n\s*\n/)
    .map((para) => para.trim())
    .filter(Boolean)
    .map((para) => `<p class="cat-intro">${escapeHtml(para)}</p>`)
    .join('\n')
}

// ---------- Product Category SEO Page ----------
function generateCategorySeoPage(categoryName, products, seoMeta) {
  const e = s => (s || '').replace(/[<>"&]/g, c => ({'<':'&lt;','>':'&gt;','"':'&quot;','&':'&amp;'}[c]));
  const shop = 'https://shop.dicebastion.com';
  const catDisplay = e(categoryName);
  const url = getShopCategoryUrl(categoryName);
  const seo = resolveCategorySeo(categoryName, products, seoMeta, shop);
  const title = e(seo.title);
  const desc = seo.description;
  const ogImage = seo.image;
  const firstProduct = products[0];

  // CollectionPage + ItemList schema
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    'name': seo.title,
    'description': desc,
    'url': url,
    'image': ogImage,
    'primaryImageOfPage': ogImage,
    'mainEntity': {
      '@type': 'ItemList',
      'numberOfItems': products.length,
      'itemListElement': products.map((p, i) => ({
        '@type': 'ListItem',
        'position': i + 1,
        'url': getShopProductUrl(p.slug),
        'name': p.name,
        'image': resolveProductPrimaryImage(p, shop)
      }))
    }
  };

  const breadcrumbs = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    'itemListElement': [
      { '@type': 'ListItem', 'position': 1, 'name': 'Shop', 'item': shop },
      { '@type': 'ListItem', 'position': 2, 'name': categoryName, 'item': url }
    ]
  };

  const productCards = products.map(p => {
    const price = ((Number(p.price) || 0) / 100).toFixed(2);
    const cardImg = resolveProductPrimaryImage(p, shop);
    const productUrl = getShopProductUrl(p.slug);
    return `<a href="${productUrl}" class="cat-product-card">
<img src="${e(cardImg)}" alt="${e(p.name)}" loading="lazy" decoding="async">
<div class="cat-product-info"><span class="cat-product-name">${e(p.name)}</span><span class="cat-product-price">£${price}</span></div></a>`;
  }).join('\n');

  const descMeta = e(desc.length > 160 ? desc.substring(0, 157) + '...' : desc);
  const previewAlt = firstProduct?.name
    ? `${catDisplay} — ${e(firstProduct.name)}`
    : catDisplay;

  return `<!DOCTYPE html><html lang="en"><head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>${title}</title>
<meta name="description" content="${descMeta}">
<meta property="og:type" content="website"><meta property="og:url" content="${url}">
<meta property="og:title" content="${title}"><meta property="og:description" content="${descMeta}">
<meta property="og:site_name" content="Dice Bastion Shop">
<meta property="og:image" content="${e(ogImage)}"><meta property="og:image:alt" content="${previewAlt}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${descMeta}">
<meta name="twitter:image" content="${e(ogImage)}"><meta name="twitter:image:alt" content="${previewAlt}">
<script type="application/ld+json">${JSON.stringify(schema)}</script>
<script type="application/ld+json">${JSON.stringify(breadcrumbs)}</script>
<link rel="canonical" href="${url}">
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#1a1a2e;color:#e0e0e0;min-height:100vh;display:flex;flex-direction:column;align-items:center}
.header{width:100%;padding:1rem 1.5rem;background:#16162a;text-align:center;border-bottom:1px solid #2a2a4a}
.header a{color:#e0e0e0;text-decoration:none;font-size:1.1rem;font-weight:600}
.breadcrumb{max-width:900px;width:100%;margin:1rem auto 0;padding:0 1rem;font-size:.8rem;color:#808090}
.breadcrumb a{color:#a78bfa;text-decoration:none}
.cat-heading{max-width:900px;width:100%;margin:1rem auto;padding:0 1rem}
.cat-heading h1{font-size:2rem;color:#fff}
.cat-heading p{color:#808090;margin-top:.25rem}
.cat-heading .cat-intro{color:#c0c0d0;line-height:1.6;margin-top:.75rem;max-width:70ch}
.cat-hero{max-width:900px;width:100%;margin:0 auto 0.5rem;padding:0 1rem}
.cat-hero img{width:100%;max-height:360px;object-fit:cover;border-radius:12px;border:1px solid #2a2a4a;display:block}
.cta{display:inline-block;margin-top:1rem;padding:.65rem 1.5rem;background:#7c3aed;color:#fff;text-decoration:none;border-radius:10px;font-weight:600}
.cat-grid{max-width:900px;width:100%;margin:1rem auto 2rem;padding:0 1rem;display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:1.25rem}
.cat-product-card{background:#16162a;border:1px solid #2a2a4a;border-radius:12px;overflow:hidden;text-decoration:none;color:#e0e0e0;transition:transform .2s,border-color .2s}
.cat-product-card:hover{transform:translateY(-4px);border-color:#7c3aed}
.cat-product-card img{width:100%;height:180px;object-fit:cover;display:block}
.cat-product-img-placeholder{width:100%;height:180px;background:#2a2a4a}
.cat-product-info{padding:1rem;display:flex;flex-direction:column;gap:.25rem}
.cat-product-name{font-weight:600;font-size:.95rem}
.cat-product-price{color:#a78bfa;font-weight:700}
.footer{margin-top:auto;padding:1.5rem;text-align:center;font-size:.85rem;color:#606070}
.footer a{color:#a78bfa;text-decoration:none}
</style>
</head><body>
<div class="header"><a href="${shop}">Dice Bastion Shop</a></div>
<div class="breadcrumb"><a href="${shop}">Shop</a> › ${catDisplay}</div>
${ogImage ? `<div class="cat-hero"><img src="${e(ogImage)}" alt="${previewAlt}"></div>` : ''}
<div class="cat-heading">
<h1>${catDisplay}</h1>
${introParagraphsHtml(seoMeta?.intro)}
<p>${products.length} product${products.length !== 1 ? 's' : ''}</p>
<a class="cta" href="${url}">Open category in shop</a>
</div>
<div class="cat-grid">${productCards}</div>
<div class="footer"><a href="${shop}">Back to Shop</a></div>
</body></html>`;
}

/** YYYY-MM-DD for product sitemap <lastmod> (D1 may return ISO string or unix ms). */
function formatProductSitemapLastMod(updatedAt) {
  if (updatedAt == null || updatedAt === '') return ''
  let d
  if (typeof updatedAt === 'number') {
    d = new Date(updatedAt > 1e12 ? updatedAt : updatedAt * 1000)
  } else {
    const s = String(updatedAt)
    d = new Date(s.includes('T') ? s : s.replace(' ', 'T'))
  }
  if (Number.isNaN(d.getTime())) return ''
  return `<lastmod>${d.toISOString().slice(0, 10)}</lastmod>`
}

// ---------- Product Sitemap ----------
app.get('/products/sitemap.xml', async c => {
  try {
    await ensureCardProductSchema(c.env.DB)
    const { results } = await c.env.DB.prepare(`
      SELECT slug, updated_at, category, stock_quantity FROM products
      WHERE is_active = 1
        AND IFNULL(is_card, 0) = 0
        AND COALESCE(catalog_status, 'listed') != 'archived'
        AND slug IS NOT NULL AND TRIM(slug) != ''
      ORDER BY updated_at DESC
    `).all()

    const shop = 'https://shop.dicebastion.com'
    const shopProducts = (results || []).filter((p) => !isDrinksProduct(p))

    // Category lastmod: newest of its products' updates and its own admin SEO edit
    const { results: categoryRows } = await c.env.DB.prepare(
      'SELECT name, updated_at FROM product_categories'
    ).all().catch(() => ({ results: [] }))
    const categoryEditedAt = new Map(
      (categoryRows || []).map((row) => [categoryMatchKey(row.name), row.updated_at])
    )
    const categoryLastMod = new Map()
    shopProducts.forEach(p => {
      parseProductCategoryNames(p.category).forEach(c => {
        if (isDrinksCategoryName(c)) return
        const prev = categoryLastMod.get(c) || categoryEditedAt.get(categoryMatchKey(c))
        if (!prev || String(p.updated_at || '') > String(prev)) {
          categoryLastMod.set(c, p.updated_at)
        } else {
          categoryLastMod.set(c, prev)
        }
      })
    })

    let xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
<url><loc>${shop}</loc><changefreq>daily</changefreq><priority>1.0</priority></url>`

    // Product pages
    for (const p of shopProducts) {
      const lastmod = formatProductSitemapLastMod(p.updated_at)
      const priority = isProductInStock(p) ? '0.8' : '0.5'
      xml += `\n<url><loc>${getShopProductUrl(p.slug)}</loc>${lastmod}<changefreq>weekly</changefreq><priority>${priority}</priority></url>`
    }

    // Category pages
    for (const [cat, updatedAt] of categoryLastMod) {
      const lastmod = formatProductSitemapLastMod(updatedAt)
      xml += `\n<url><loc>${getShopCategoryUrl(cat)}</loc>${lastmod}<changefreq>weekly</changefreq><priority>0.6</priority></url>`
    }

    xml += '\n</urlset>'

    return new Response(xml, {
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'public, max-age=300, s-maxage=300',
      }
    })
  } catch (err) {
    console.error('Product sitemap error:', err)
    return new Response('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>', {
      headers: { 'Content-Type': 'application/xml' }
    })
  }
})

app.get('/products/sitemap-images.xml', async c => {
  try {
    await ensureProductImportSchema(c.env.DB)
    await ensureCardProductSchema(c.env.DB)
    const shop = 'https://shop.dicebastion.com'
    const { results } = await c.env.DB.prepare(`
      SELECT slug, name, image_url, gallery_urls, summary, description, full_description, category
      FROM products
      WHERE is_active = 1
        AND IFNULL(is_card, 0) = 0
        AND COALESCE(catalog_status, 'listed') != 'archived'
        AND slug IS NOT NULL AND TRIM(slug) != ''
      ORDER BY name ASC
    `).all()

    const shopProducts = (results || []).filter((p) => !isDrinksProduct(p))

    const entries = shopProducts.map((product) => ({
      pageUrl: getShopProductUrl(product.slug),
      title: product.name || product.slug,
      images: collectProductImageUrls(product, shop)
    }))

    const firstByCategory = new Map()
    for (const product of shopProducts) {
      for (const cat of parseProductCategoryNames(product.category)) {
        if (isDrinksCategoryName(cat)) continue
        if (!firstByCategory.has(cat)) firstByCategory.set(cat, product)
      }
    }
    for (const [cat, product] of firstByCategory) {
      const preview = resolveCategoryPreviewImage([product], shop)
      if (!preview) continue
      entries.push({
        pageUrl: getShopCategoryUrl(cat),
        title: cat,
        images: [preview]
      })
    }

    const xml = buildImageSitemapXml(entries)

    return new Response(xml, {
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'public, max-age=300, s-maxage=300',
      }
    })
  } catch (err) {
    console.error('Product image sitemap error:', err)
    return new Response('<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"></urlset>', {
      headers: { 'Content-Type': 'application/xml; charset=utf-8' }
    })
  }
})

const SHOP_SHELL_CACHE = { expiresAt: 0, html: '' }

async function loadShopShellHtml(env) {
  if (SHOP_SHELL_CACHE.html && Date.now() < SHOP_SHELL_CACHE.expiresAt) return SHOP_SHELL_CACHE.html
  const pagesBase = String(env?.SHOP_PAGES_ORIGIN || 'https://dicebastion-shop.pages.dev').replace(/\/+$/, '')
  try {
    const res = await fetch(`${pagesBase}/`, {
      headers: { Accept: 'text/html', 'User-Agent': 'DiceBastion-shop-shell/1' }
    })
    if (!res.ok) return ''
    const html = await res.text()
    SHOP_SHELL_CACHE.html = html
    SHOP_SHELL_CACHE.expiresAt = Date.now() + 60 * 1000
    return html
  } catch (err) {
    console.error('[shop shell]', err)
    return ''
  }
}

// Crawlers and share bots get the full SEO page; this shell is only what a person's browser shows.
function applyShopShellSeo(html, { title, canonical, description, ogType, ogImage }) {
  let out = String(html || '')
    .replace(/<title>[^<]*<\/title>/i, `<title>${escapeHtml(title)}</title>`)
    .replace(/(<link rel="canonical" href=")[^"]*(")/i, `$1${escapeHtml(canonical)}$2`)

  if (description) {
    const descEsc = escapeHtml(description)
    out = out
      .replace(/(<meta name="description" content=")[^"]*(")/i, `$1${descEsc}$2`)
      .replace(/(<meta property="og:description" content=")[^"]*(")/i, `$1${descEsc}$2`)
      .replace(/(<meta name="twitter:description" content=")[^"]*(")/i, `$1${descEsc}$2`)
      .replace(/(<meta property="og:title" content=")[^"]*(")/i, `$1${escapeHtml(title)}$2`)
      .replace(/(<meta name="twitter:title" content=")[^"]*(")/i, `$1${escapeHtml(title)}$2`)
      .replace(/(<meta property="og:url" content=")[^"]*(")/i, `$1${escapeHtml(canonical)}$2`)
      .replace(/(<meta name="twitter:url" content=")[^"]*(")/i, `$1${escapeHtml(canonical)}$2`)
  }
  if (ogType) {
    out = out.replace(/(<meta property="og:type" content=")[^"]*(")/i, `$1${escapeHtml(ogType)}$2`)
  }
  if (ogImage) {
    const imgEsc = escapeHtml(ogImage)
    out = out.replace(/(<meta property="og:image" content=")[^"]*(")/i, `$1${imgEsc}$2`)
    out = out.replace(/(<meta name="twitter:image" content=")[^"]*(")/i, `$1${imgEsc}$2`)
  }
  return out
}

function shopSeoHtmlResponse(html, cacheSeconds) {
  return new Response(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': `public, max-age=${cacheSeconds}, s-maxage=${cacheSeconds}`
    }
  })
}

// ---------- Category SEO route (must be before /products/:slug) ----------
app.get('/products/category/:name', async c => {
  try {
    let requested = c.req.param('name') || ''
    try { requested = decodeURIComponent(requested) } catch (_) { /* already decoded */ }
    const slug = categorySlug(requested)
    if (slug === 'drinks') {
      return Response.redirect('https://dicebastion.com/drinks/', 302)
    }

    await ensureCardProductSchema(c.env.DB)
    const [{ results: activeProducts }, categoryList] = await Promise.all([
      c.env.DB.prepare(`
        SELECT id, name, slug, summary, description, full_description, price, currency, stock_quantity, image_url, category, release_date
        FROM products WHERE is_active = 1 AND IFNULL(is_card, 0) = 0
        ORDER BY CASE WHEN COALESCE(stock_quantity, 0) > 0 THEN 0 ELSE 1 END,
                 name COLLATE NOCASE ASC
      `).all(),
      listProductCategoryMeta(c.env.DB)
    ])

    const results = (activeProducts || []).filter((product) => !isDrinksProduct(product))
    const canonicalName = results
      .flatMap((product) => parseProductCategoryNames(product.category))
      .find((name) => categorySlug(name) === slug)
    if (!canonicalName) {
      return Response.redirect('https://shop.dicebastion.com/', 302)
    }

    if (requested !== slug) {
      const dest = new URL(`https://shop.dicebastion.com/products/category/${slug}`)
      const q = c.req.query('q')
      if (q) dest.searchParams.set('q', q)
      return Response.redirect(dest.toString(), 301)
    }

    const catProducts = results.filter((product) => productBelongsToCategory(product, canonicalName))
    const seoMeta = (categoryList || []).find((row) => categoryMatchKey(row.name) === categoryMatchKey(canonicalName)) || null
    const host = c.req.header('Host') || ''
    const ua = (c.req.header('User-Agent') || '').toLowerCase()
    const isBot = SHOP_SEO_BOT_UA.test(ua)
    const seoHtml = generateCategorySeoPage(canonicalName, catProducts, seoMeta)

    if (!host.includes('shop.dicebastion.com') || isBot) {
      return shopSeoHtmlResponse(seoHtml, 600)
    }

    const shell = await loadShopShellHtml(c.env)
    if (!shell) return shopSeoHtmlResponse(seoHtml, 60)
    const categorySeo = resolveCategorySeo(canonicalName, catProducts, seoMeta, 'https://shop.dicebastion.com')
    return shopSeoHtmlResponse(applyShopShellSeo(shell, {
      title: categorySeo.title,
      canonical: getShopCategoryUrl(canonicalName),
      description: clampSeoText(categorySeo.description, 160),
      ogType: 'website',
      ogImage: categorySeo.image
    }), 60)
  } catch (err) {
    console.error('Category page error:', err)
    return c.json({ error: 'internal_error' }, 500)
  }
})

// ---------- Product SEO route (by slug) ----------
// The real 410 page lives in the Hugo sites (content/410.md and
// shop/content/410.md) and is served at /410 on each site by the Pages origin.
// Removed event/product URLs answer with a 410 status (so Google deindexes
// them) and use that same page as the body, fetched from the origin and cached.
const GONE_PAGE_CACHE = { main: { html: '', expiresAt: 0 }, shop: { html: '', expiresAt: 0 } }
async function gonePageBody(site) {
  const url = site === 'shop' ? 'https://shop.dicebastion.com/410/' : 'https://dicebastion.com/410/'
  const entry = GONE_PAGE_CACHE[site]
  if (entry.html && Date.now() < entry.expiresAt) return entry.html
  try {
    const res = await fetch(url, { headers: { 'User-Agent': 'DiceBastion-worker/1', Accept: 'text/html' } })
    if (res.ok) {
      const html = await res.text()
      GONE_PAGE_CACHE[site] = { html, expiresAt: Date.now() + 5 * 60 * 1000 }
      return html
    }
  } catch (_) { /* fall through to minimal body */ }
  const noun = site === 'shop' ? 'product' : 'event'
  const home = site === 'shop' ? 'https://shop.dicebastion.com/' : 'https://dicebastion.com/'
  const label = site === 'shop' ? 'Back to the shop' : 'Back to Dice Bastion'
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>No longer available</title></head><body><p>This ${noun} is no longer available. <a href="${home}">${label}</a></p></body></html>`
}

function notFoundPageHtml(kind, homeUrl, homeLabel) {
  const noun = kind === 'event' ? 'event' : 'product'
  const title = noun.charAt(0).toUpperCase() + noun.slice(1)
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} not found | Dice Bastion</title></head><body style="font-family:system-ui,sans-serif;background:#1a1a2e;color:#e0e0e0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:2rem"><h1 style="font-size:1.4rem">Sorry, this ${noun} could not be found</h1><p style="color:#808090;margin:.75rem 0 1.25rem">The page you were looking for does not exist.</p><p><a style="color:#a78bfa" href="${homeUrl}">${homeLabel}</a></p></body></html>`
}

app.get('/products/:slug', async (c, next) => {
  try {
    const slug = c.req.param('slug')
    // Pure numeric IDs are handled by the JSON API route below
    if (!slug || slug === 'category' || slug.includes('.') || /^\d+$/.test(slug)) return next()

    await ensureCardProductSchema(c.env.DB)
    const product = await c.env.DB.prepare(
      'SELECT * FROM products WHERE slug = ? AND is_active = 1 AND IFNULL(is_card, 0) = 0'
    ).bind(slug).first()
    if (!product || isDrinksProduct(product)) {
      // Permanently removed products (archived/deactivated) get a 410 so Google
      // deindexes them and stops recrawling; unknown slugs get a clean 404.
      // Redirecting these to the shop home would be treated as a soft 404.
      const anyRow = await c.env.DB.prepare(
        'SELECT is_active, catalog_status FROM products WHERE slug = ?'
      ).bind(slug).first()
      if (anyRow && (Number(anyRow.is_active) === 0 || (anyRow.catalog_status || 'listed') === 'archived')) {
        return new Response(await gonePageBody('shop'), {
          status: 410,
          headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=86400' }
        })
      }
      if (!anyRow) {
        return new Response(notFoundPageHtml('product', 'https://shop.dicebastion.com/', 'Back to the shop'), {
          status: 404,
          headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=3600' }
        })
      }
      return Response.redirect('https://shop.dicebastion.com/', 302)
    }

    const host = c.req.header('Host') || ''
    const accept = c.req.header('Accept') || ''
    const wantsHtml = accept.includes('text/html') && !accept.includes('application/json')

    // Bots get the indexable product page. People get the shop at the same URL,
    // with the product modal opened by the shop script.
    const ua = (c.req.header('User-Agent') || '').toLowerCase()
    const isBot = SHOP_SEO_BOT_UA.test(ua)
    if (!host.includes('shop.dicebastion.com') && !wantsHtml && !isBot) {
      return c.json(product)
    }
    if (!host.includes('shop.dicebastion.com') || isBot) {
      return shopSeoHtmlResponse(generateProductSeoPage(product), 300)
    }

    const shell = await loadShopShellHtml(c.env)
    if (!shell) return shopSeoHtmlResponse(generateProductSeoPage(product), 60)
    const productShellSeo = buildProductShellSeo(product)
    return shopSeoHtmlResponse(applyShopShellSeo(shell, productShellSeo), 60)
  } catch (err) {
    console.error('Product slug error:', err)
    return c.json({ error: 'internal_error' }, 500)
  }
})

function stripProductHtmlToText(html) {
  return String(html || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

function abridgeProductCardText(product, maxLen = 140) {
  const summary = String(product?.summary || '').trim()
  if (summary) return summary
  const raw =
    stripProductHtmlToText(product?.full_description) ||
    String(product?.description || '').trim()
  if (!raw) return ''
  if (raw.length <= maxLen) return raw
  const sliced = raw.slice(0, maxLen)
  const lastSpace = sliced.lastIndexOf(' ')
  return ((lastSpace > 80 ? sliced.slice(0, lastSpace) : sliced).trim()) + '...'
}

function toPublicCatalogueProduct(product) {
  const normalized = withNormalizedProductCategory(product)
  const preview = abridgeProductCardText(normalized)
  const { full_description, ...rest } = normalized
  return { ...rest, preview }
}

function sortCatalogueProducts(rows) {
  return [...(rows || [])].sort((a, b) => {
    const sa = isProductInStock(a) ? 0 : 1
    const sb = isProductInStock(b) ? 0 : 1
    if (sa !== sb) return sa - sb
    return String(a.name || '').localeCompare(String(b.name || ''), 'en', { sensitivity: 'base' })
  })
}

// Get all active products (public), optionally filtered by category.
// Default is the regular shop catalogue: card products (is_card = 1) and
// drinks are excluded. ?cards=1 returns only card products, with their
// card_listings metadata attached, for the /cards/ page.
app.get('/products', async (c) => {
  try {
    await ensureCardProductSchema(c.env.DB)
    const cards = c.req.query('cards') === '1'
    const category = c.req.query('category')
    let sql = `SELECT id, name, slug, description, summary, full_description, price, currency, stock_quantity, image_url, category, is_active, release_date, is_card, card_listing_id
      FROM products WHERE is_active = 1 AND IFNULL(is_card, 0) = ?`
    sql += ` ORDER BY CASE WHEN COALESCE(stock_quantity, 0) > 0 THEN 0 ELSE 1 END, name COLLATE NOCASE ASC`
    const products = await c.env.DB.prepare(sql).bind(cards ? 1 : 0).all()
    let rows = products.results || []
    if (cards) {
      rows = await attachCardMeta(c.env.DB, rows)
    }
    if (category) {
      rows = rows.filter((p) => productBelongsToCategory(p, category))
    } else if (!cards) {
      // Default catalogue is the online shop — exclude drinks (sold via /drinks only)
      rows = rows.filter((p) => !isDrinksProduct(p))
    }
    return c.json(sortCatalogueProducts(rows).map(toPublicCatalogueProduct))
  } catch (e) {
    console.error('Get products error:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

async function ensureProductCategoriesSchema(db) {
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS product_categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      featured INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      keywords TEXT,
      seo_title TEXT,
      seo_description TEXT,
      seo_image TEXT,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )
  `).run()
  for (const col of ['seo_title', 'seo_description', 'seo_image', 'intro']) {
    try {
      await db.prepare(`ALTER TABLE product_categories ADD COLUMN ${col} TEXT`).run()
    } catch (_) {
      // Column already exists
    }
  }
}

function normalizeCategoryKeywords(raw) {
  const parts = String(raw || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)
  const seen = new Set()
  const out = []
  for (const part of parts) {
    const key = part.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(part)
  }
  return out.join(', ')
}

async function runDbBatch(db, statements, chunkSize = 50) {
  for (let i = 0; i < statements.length; i += chunkSize) {
    const chunk = statements.slice(i, i + chunkSize)
    if (chunk.length) await db.batch(chunk)
  }
}

async function canonicalizeStoredProductCategories(db) {
  const rewriteTag = (raw) => {
    const trimmed = String(raw || '').trim().replace(/\s+/g, ' ')
    if (!trimmed) return ''
    const lower = trimmed.toLowerCase().replace(/-/g, ' ')
    if (lower === 'board game' || lower === 'board games') return 'Board Games'
    return toTitleCase(trimmed)
  }
  const rewriteField = (raw) => {
    const seen = new Set()
    const out = []
    for (const part of String(raw || '').split(',')) {
      const name = rewriteTag(part)
      const key = name.toLowerCase()
      if (!name || seen.has(key)) continue
      seen.add(key)
      out.push(name)
    }
    return out.join(', ')
  }

  const products = await db.prepare(`
    SELECT id, category FROM products
    WHERE category IS NOT NULL AND TRIM(category) != ''
  `).all()
  const productStmts = []
  for (const row of products.results || []) {
    const next = rewriteField(row.category)
    const prev = String(row.category || '')
    if (next === prev) continue
    productStmts.push(
      db.prepare('UPDATE products SET category = ? WHERE id = ?').bind(next || null, row.id)
    )
  }
  await runDbBatch(db, productStmts)

  await ensureProductCategoriesSchema(db)
  const metaRows = await db.prepare(`
    SELECT id, name, featured, sort_order, keywords, seo_title, seo_description, seo_image, intro
    FROM product_categories
  `).all()
  const groups = new Map()
  for (const row of metaRows.results || []) {
    const canon = rewriteTag(row.name)
    if (!canon) continue
    const key = canon.toLowerCase()
    if (!groups.has(key)) groups.set(key, { canon, rows: [] })
    groups.get(key).rows.push(row)
  }

  const now = toIso(new Date())
  const metaStmts = []
  for (const { canon, rows } of groups.values()) {
    const canonRow = rows.find((r) => r.name === canon)
    const keep = canonRow || rows[0]
    const others = rows.filter((r) => r.id !== keep.id)
    const featured = rows.some((r) => Number(r.featured)) ? 1 : 0
    const sortOrder = Math.min(...rows.map((r) => Number(r.sort_order) || 0))
    const keywords = normalizeCategoryKeywords(
      rows.map((r) => r.keywords).filter(Boolean).join(', ')
    )
    const seoTitle = rows.map((r) => String(r.seo_title || '').trim()).find(Boolean) || null
    const seoDescription = rows.map((r) => String(r.seo_description || '').trim()).find(Boolean) || null
    const seoImage = rows.map((r) => String(r.seo_image || '').trim()).find(Boolean) || null
    const intro = rows.map((r) => String(r.intro || '').trim()).find(Boolean) || null

    const needsUpdate =
      keep.name !== canon ||
      others.length > 0 ||
      Number(keep.featured) !== featured ||
      (Number(keep.sort_order) || 0) !== sortOrder ||
      String(keep.keywords || '') !== String(keywords || '') ||
      String(keep.seo_title || '') !== String(seoTitle || '') ||
      String(keep.seo_description || '') !== String(seoDescription || '') ||
      String(keep.seo_image || '') !== String(seoImage || '') ||
      String(keep.intro || '') !== String(intro || '')

    for (const other of others) {
      metaStmts.push(db.prepare('DELETE FROM product_categories WHERE id = ?').bind(other.id))
    }
    if (needsUpdate) {
      metaStmts.push(
        db.prepare(`
          UPDATE product_categories
          SET name = ?, featured = ?, sort_order = ?, keywords = ?, seo_title = ?, seo_description = ?, seo_image = ?, intro = ?, updated_at = ?
          WHERE id = ?
        `).bind(
          canon,
          featured,
          sortOrder,
          keywords || null,
          seoTitle,
          seoDescription,
          seoImage,
          intro,
          now,
          keep.id
        )
      )
    }
  }
  await runDbBatch(db, metaStmts)
  invalidateProductCategoryMetaCache()
}

let categoryCanonicalizePromise = null
async function ensureCategoriesCanonicalized(db) {
  if (!categoryCanonicalizePromise) {
    categoryCanonicalizePromise = canonicalizeStoredProductCategories(db).catch((err) => {
      categoryCanonicalizePromise = null
      console.error('[categories] canonicalize:', err)
    })
  }
  await categoryCanonicalizePromise
}

function scheduleCategoryCanonicalize(c) {
  if (c.executionCtx && typeof c.executionCtx.waitUntil === 'function') {
    c.executionCtx.waitUntil(ensureCategoriesCanonicalized(c.env.DB))
  }
}

function collectProductCategoryNames(productRows) {
  const counts = new Map()
  for (const product of productRows || []) {
    for (const name of parseProductCategoryNames(product.category)) {
      counts.set(name, (counts.get(name) || 0) + 1)
    }
  }
  return counts
}

async function listProductCategoryMeta(db, { cards = false } = {}) {
  const cacheKey = cards ? 'cards' : 'shop'
  const cached = productCategoryMetaCache[cacheKey]
  if (cached?.value && cached.expiresAt > Date.now()) {
    return cached.value
  }
  await ensureProductCategoriesSchema(db)
  await ensureCardProductSchema(db)
  const products = await db.prepare(`
    SELECT category FROM products
    WHERE is_active = 1 AND IFNULL(is_card, 0) = ?
  `).bind(cards ? 1 : 0).all()
  const counts = collectProductCategoryNames(products.results || [])
  const metaRows = await db.prepare(`
    SELECT id, name, featured, sort_order, keywords, seo_title, seo_description, seo_image, intro, created_at, updated_at
    FROM product_categories
    ORDER BY featured DESC, sort_order ASC, name COLLATE NOCASE ASC
  `).all()
  const metaByLower = new Map()
  for (const row of metaRows.results || []) {
    const key = categoryMatchKey(row.name)
    if (!key) continue
    const existing = metaByLower.get(key)
    if (!existing || (Number(row.featured) && !Number(existing.featured))) {
      metaByLower.set(key, row)
    }
  }

  const names = new Set([
    ...counts.keys(),
    ...(metaRows.results || []).map((r) => normalizeCategoryLabel(r.name)).filter(Boolean)
  ])
  const categories = [...names].map(name => {
    const meta = metaByLower.get(categoryMatchKey(name))
    return {
      name,
      product_count: counts.get(name) || 0,
      featured: meta ? !!Number(meta.featured) : false,
      sort_order: meta ? Number(meta.sort_order) || 0 : 0,
      keywords: meta?.keywords || '',
      seo_title: meta?.seo_title || '',
      seo_description: meta?.seo_description || '',
      seo_image: meta?.seo_image || '',
      intro: meta?.intro || '',
      id: meta?.id || null
    }
  }).sort((a, b) => {
    if (a.featured !== b.featured) return a.featured ? -1 : 1
    if (a.featured && b.featured && a.sort_order !== b.sort_order) return a.sort_order - b.sort_order
    if (a.product_count !== b.product_count) return b.product_count - a.product_count
    return a.name.localeCompare(b.name)
  })

  productCategoryMetaCache[cacheKey] = {
    expiresAt: Date.now() + PRODUCT_CATEGORY_META_CACHE_TTL_MS,
    value: categories
  }
  return categories
}

// Public category metadata for shop chips + keyword search.
// ?cards=1 returns the categories used by card products (for the /cards/ page).
app.get('/product-categories', async (c) => {
  try {
    const cards = c.req.query('cards') === '1'
    const categories = await listProductCategoryMeta(c.env.DB, { cards })
    return c.json({
      categories: categories
        .filter((row) => cards || !isDrinksCategoryName(row.name))
        .map(({ name, featured, sort_order, keywords, product_count, seo_title, seo_description, seo_image, intro }) => ({
        name,
        featured,
        sort_order,
        keywords,
        product_count,
        seo_title,
        seo_description,
        seo_image,
        intro
      }))
    })
  } catch (e) {
    console.error('[product-categories] list:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.get('/admin/product-categories', requireAdmin, async (c) => {
  try {
    const categories = await listProductCategoryMeta(c.env.DB)
    return c.json({ categories })
  } catch (e) {
    console.error('[admin/product-categories] list:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.put('/admin/product-categories', requireAdmin, async (c) => {
  try {
    await ensureProductCategoriesSchema(c.env.DB)
    const body = await c.req.json()
    const name = normalizeCategoryLabel(body.name)
    if (!name || name.length > 120) {
      return c.json({ error: 'invalid_name' }, 400)
    }
    const featured = body.featured ? 1 : 0
    const sortOrder = Math.max(0, Math.min(9999, parseInt(body.sort_order, 10) || 0))
    const keywords = normalizeCategoryKeywords(body.keywords)
    const seoTitle = clampSeoText(body.seo_title, 120) || null
    const seoDescription = clampSeoText(body.seo_description, 320) || null
    const seoImageRaw = String(body.seo_image || '').trim()
    const seoImage = seoImageRaw
      ? (ensureAbsoluteImageUrl(seoImageRaw, 'https://shop.dicebastion.com') || null)
      : null
    const intro = clampSeoText(body.intro, 2000) || null
    const now = toIso(new Date())
    invalidateProductCategoryMetaCache()

    const existingMeta = await c.env.DB.prepare('SELECT id, name FROM product_categories').all()
    for (const row of existingMeta.results || []) {
      if (categoryMatchKey(row.name) === name.toLowerCase() && row.name !== name) {
        await c.env.DB.prepare('DELETE FROM product_categories WHERE id = ?').bind(row.id).run()
      }
    }

    await c.env.DB.prepare(`
      INSERT INTO product_categories (name, featured, sort_order, keywords, seo_title, seo_description, seo_image, intro, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(name) DO UPDATE SET
        featured = excluded.featured,
        sort_order = excluded.sort_order,
        keywords = excluded.keywords,
        seo_title = excluded.seo_title,
        seo_description = excluded.seo_description,
        seo_image = excluded.seo_image,
        intro = excluded.intro,
        updated_at = excluded.updated_at
    `).bind(name, featured, sortOrder, keywords || null, seoTitle, seoDescription, seoImage, intro, now, now).run()

    const categoryUrl = getShopCategoryUrl(name)
    if (categoryUrl) {
      notifyContentSeoAsync(c.executionCtx, c.env, {
        urls: [categoryUrl],
        indexingUrl: categoryUrl
      })
    }
    scheduleCategoryCanonicalize(c)
    const categories = await listProductCategoryMeta(c.env.DB)
    return c.json({ success: true, categories })
  } catch (e) {
    console.error('[admin/product-categories] upsert:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

// ====== Featured shop cards (top-of-shop section on shop.dicebastion.com) ======

const SHOP_FEATURED_SLOTS = 4
const SHOP_ORIGIN_DEFAULT = 'https://shop.dicebastion.com'

async function ensureShopFeaturedCardsSchema(db) {
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS shop_featured_cards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slot INTEGER NOT NULL UNIQUE,
      kind TEXT NOT NULL CHECK (kind IN ('product', 'category')),
      ref TEXT NOT NULL,
      custom_name TEXT,
      image_url TEXT,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )
  `).run()
}

async function readShopFeaturedCards(db) {
  await ensureShopFeaturedCardsSchema(db)
  const rows = await db.prepare(`
    SELECT slot, kind, ref, custom_name, image_url
    FROM shop_featured_cards
    ORDER BY slot ASC
  `).all()
  return rows.results || []
}

// Public: resolved cards for the shop homepage. Missing/inactive refs are skipped.
app.get('/shop-featured', async (c) => {
  try {
    const shopOrigin = SHOP_ORIGIN_DEFAULT
    await ensureCardProductSchema(c.env.DB)
    const rows = await readShopFeaturedCards(c.env.DB)
    const meta = await listProductCategoryMeta(c.env.DB)
    const metaByKey = new Map(meta.map((m) => [categoryMatchKey(m.name), m]))
    const cards = []
    for (const row of rows) {
      const slot = Number(row.slot)
      const kind = String(row.kind || '')
      const customName = clampSeoText(row.custom_name, 120)
      const customImage = ensureAbsoluteImageUrl(row.image_url, shopOrigin)
      if (kind === 'product') {
        const pid = parseInt(row.ref, 10)
        if (!Number.isFinite(pid) || pid <= 0) continue
        const product = await c.env.DB.prepare(
          'SELECT id, name, slug, image_url, is_active, is_card FROM products WHERE id = ?'
        ).bind(pid).first()
        if (!product || Number(product.is_active) !== 1) continue
        const slug = String(product.slug || '').trim()
        if (!slug) continue
        const isCard = Number(product.is_card) === 1
        cards.push({
          slot,
          kind: 'product',
          product_id: product.id,
          slug,
          is_card: isCard,
          name: customName || String(product.name || ''),
          image_url: customImage || ensureAbsoluteImageUrl(product.image_url, shopOrigin),
          href: (isCard ? '/cards/?product=' : '/products/') + encodeURIComponent(slug)
        })
      } else if (kind === 'category') {
        const name = normalizeCategoryLabel(row.ref)
        if (!name || isDrinksCategoryName(name)) continue
        const catMeta = metaByKey.get(categoryMatchKey(name))
        if (!catMeta) continue
        const displayName = catMeta.name
        let image = customImage || ensureAbsoluteImageUrl(catMeta.seo_image, shopOrigin)
        if (!image) {
          const products = await c.env.DB.prepare(
            'SELECT id, name, slug, image_url, stock_quantity, category FROM products WHERE is_active = 1 AND IFNULL(is_card, 0) = 0'
          ).all()
          const inCategory = (products.results || []).filter((p) => productBelongsToCategory(p, displayName))
          const ordered = sortCatalogueProducts(inCategory)
          const withImage = ordered.find((p) => p.image_url && isProductInStock(p)) || ordered.find((p) => p.image_url)
          image = withImage ? ensureAbsoluteImageUrl(withImage.image_url, shopOrigin) : ''
        }
        cards.push({
          slot,
          kind: 'category',
          category: displayName,
          name: customName || displayName,
          image_url: image,
          href: '/products/category/' + categorySlug(displayName)
        })
      }
    }
    return c.json({ cards })
  } catch (e) {
    console.error('[shop-featured] list:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.get('/admin/shop-featured', requireAdmin, async (c) => {
  try {
    const cards = await readShopFeaturedCards(c.env.DB)
    return c.json({ cards })
  } catch (e) {
    console.error('[admin/shop-featured] list:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.put('/admin/shop-featured', requireAdmin, async (c) => {
  try {
    await ensureShopFeaturedCardsSchema(c.env.DB)
    const body = await c.req.json()
    const input = Array.isArray(body.cards) ? body.cards : []
    if (input.length > SHOP_FEATURED_SLOTS) {
      return c.json({ error: 'too_many_cards' }, 400)
    }
    const meta = await listProductCategoryMeta(c.env.DB)
    const metaKeys = new Set(meta.map((m) => categoryMatchKey(m.name)).filter(Boolean))
    const now = toIso(new Date())
    const statements = [c.env.DB.prepare('DELETE FROM shop_featured_cards')]
    for (let i = 0; i < input.length; i++) {
      const card = input[i] || {}
      const kind = String(card.kind || '')
      const refRaw = String(card.ref == null ? '' : card.ref).trim()
      if (!refRaw) continue
      if (kind !== 'product' && kind !== 'category') {
        return c.json({ error: 'invalid_kind', slot: i }, 400)
      }
      let ref
      if (kind === 'product') {
        const pid = parseInt(refRaw, 10)
        if (!Number.isFinite(pid) || pid <= 0) {
          return c.json({ error: 'invalid_ref', slot: i }, 400)
        }
        const exists = await c.env.DB.prepare('SELECT id FROM products WHERE id = ?').bind(pid).first()
        if (!exists) {
          return c.json({ error: 'product_not_found', slot: i }, 400)
        }
        ref = String(pid)
      } else {
        ref = normalizeCategoryLabel(refRaw)
        if (!ref || !metaKeys.has(categoryMatchKey(ref))) {
          return c.json({ error: 'category_not_found', slot: i }, 400)
        }
      }
      const customName = clampSeoText(card.custom_name, 120) || null
      const imageRaw = String(card.image_url || '').trim()
      const imageUrl = imageRaw ? (ensureAbsoluteImageUrl(imageRaw, SHOP_ORIGIN_DEFAULT) || null) : null
      statements.push(
        c.env.DB.prepare(
          `INSERT INTO shop_featured_cards (slot, kind, ref, custom_name, image_url, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).bind(i, kind, ref, customName, imageUrl, now, now)
      )
    }
    await c.env.DB.batch(statements)
    const cards = await readShopFeaturedCards(c.env.DB)
    return c.json({ success: true, cards })
  } catch (e) {
    console.error('[admin/shop-featured] save:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

// Get single product by ID or slug (public)
app.get('/products/:id', async (c) => {
  try {
    const id = c.req.param('id')
    await ensureCardProductSchema(c.env.DB)

    // Try to find by ID first, then by slug. Card products are included here:
    // this is the detail API behind the /cards/ page modal.
    let product
    if (/^\d+$/.test(id)) {
      product = await c.env.DB.prepare('SELECT * FROM products WHERE id = ? AND is_active = 1').bind(id).first()
    }

    if (!product) {
      product = await c.env.DB.prepare('SELECT * FROM products WHERE slug = ? AND is_active = 1').bind(id).first()
    }

    if (!product) {
      return c.json({ error: 'product_not_found' }, 404)
    }

    const [withMeta] = await attachCardMeta(c.env.DB, [product])
    return c.json(withNormalizedProductCategory(withMeta))
  } catch (e) {
    console.error('Get product error:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

function normalizeProductEan(raw) {
  const digits = String(raw == null ? '' : raw).replace(/\D/g, '')
  if (digits.length < 8 || digits.length > 14) return null
  return digits
}

function productNamesMatch(a, b) {
  const norm = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ')
  return norm(a) === norm(b)
}

function pickEditorialField(archived, incoming) {
  const a = String(archived == null ? '' : archived).trim()
  if (a) return archived
  if (incoming == null || incoming === '') return archived == null ? null : archived
  return incoming
}

function isListedInShopRow(row) {
  if (!row) return false
  return Number(row.is_active) === 1 && (row.catalog_status || 'listed') !== 'archived'
}

function nameMismatchPayload(existing, incomingName) {
  if (!existing || productNamesMatch(existing.name, incomingName)) return null
  return {
    name_mismatch: true,
    previous_name: existing.name,
    incoming_name: incomingName
  }
}

async function findProductForImport(db, { ean, slug }) {
  if (ean) {
    const byEan = await db.prepare(`
      SELECT * FROM products
      WHERE ean = ?
      ORDER BY CASE WHEN COALESCE(catalog_status, 'listed') = 'archived' THEN 0 ELSE 1 END,
               CASE WHEN is_active = 0 THEN 0 ELSE 1 END,
               id DESC
      LIMIT 1
    `).bind(ean).first()
    if (byEan) return { product: byEan, via: 'ean' }
  }
  if (slug) {
    const bySlug = await db.prepare(`
      SELECT * FROM products
      WHERE slug = ?
      ORDER BY CASE WHEN COALESCE(catalog_status, 'listed') = 'archived' THEN 0 ELSE 1 END,
               CASE WHEN is_active = 0 THEN 0 ELSE 1 END,
               id DESC
      LIMIT 1
    `).bind(slug).first()
    if (bySlug) return { product: bySlug, via: 'slug' }
  }
  return null
}

async function ensureProductImportSchema(db) {
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS product_imports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      label TEXT NOT NULL,
      source_filename TEXT,
      created_at TEXT NOT NULL,
      created_by TEXT,
      product_count INTEGER DEFAULT 0,
      cleaned_at TEXT
    )
  `).run()
  for (const sql of [
    'ALTER TABLE products ADD COLUMN import_batch_id INTEGER',
    'ALTER TABLE products ADD COLUMN ean TEXT',
    "ALTER TABLE products ADD COLUMN catalog_status TEXT DEFAULT 'listed'",
    'ALTER TABLE products ADD COLUMN gallery_urls TEXT'
  ]) {
    try {
      await db.prepare(sql).run()
    } catch (_) {
      // Column already exists
    }
  }
  try {
    await db.prepare('CREATE INDEX IF NOT EXISTS idx_products_ean ON products (ean)').run()
  } catch (_) { /* ignore */ }
  try {
    await db.prepare('CREATE INDEX IF NOT EXISTS idx_products_catalog_status ON products (catalog_status)').run()
  } catch (_) { /* ignore */ }
  try {
    await db.prepare(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_products_ean_unique
      ON products (ean)
      WHERE ean IS NOT NULL AND TRIM(ean) != ''
    `).run()
  } catch (_) { /* ignore */ }
}

async function getImportBatchSaleStats(db, batchId) {
  const products = await db.prepare(`
    SELECT id, name, slug, is_active, catalog_status, category
    FROM products
    WHERE import_batch_id = ?
  `).bind(batchId).all()
  const list = products.results || []
  if (!list.length) {
    return { products: [], soldIds: new Set(), unsoldIds: [] }
  }

  const soldRows = await db.prepare(`
    SELECT DISTINCT oi.product_id AS product_id
    FROM order_items oi
    WHERE oi.product_id IN (
      SELECT id FROM products WHERE import_batch_id = ?
    )
  `).bind(batchId).all()
  const soldIds = new Set((soldRows.results || []).map(r => Number(r.product_id)))
  const unsoldIds = list.filter(p => !soldIds.has(Number(p.id))).map(p => Number(p.id))
  return { products: list, soldIds, unsoldIds }
}

// Create a CSV import batch so products can be cleaned up later
app.post('/admin/product-imports', requireAdmin, async (c) => {
  try {
    await ensureProductImportSchema(c.env.DB)
    const body = await c.req.json().catch(() => ({}))
    const label = String(body.label || '').trim() || `Import ${new Date().toISOString().slice(0, 10)}`
    const sourceFilename = String(body.source_filename || '').trim() || null
    const now = toIso(new Date())
    const result = await c.env.DB.prepare(`
      INSERT INTO product_imports (label, source_filename, created_at, created_by, product_count)
      VALUES (?, ?, ?, ?, 0)
    `).bind(label, sourceFilename, now, null).run()
    return c.json({ success: true, id: result.meta.last_row_id, label })
  } catch (e) {
    console.error('Create product import error:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

// List import batches with sold / unsold counts
app.get('/admin/product-imports', requireAdmin, async (c) => {
  try {
    await ensureProductImportSchema(c.env.DB)
    const batches = await c.env.DB.prepare(`
      SELECT id, label, source_filename, created_at, product_count, cleaned_at
      FROM product_imports
      WHERE cleaned_at IS NULL
      ORDER BY id DESC
      LIMIT 100
    `).all()
    const rows = batches.results || []
    const enriched = []
    for (const batch of rows) {
      const stats = await getImportBatchSaleStats(c.env.DB, batch.id)
      enriched.push({
        ...batch,
        total_products: stats.products.length,
        sold_count: stats.soldIds.size,
        unsold_count: stats.unsoldIds.length,
        active_count: stats.products.filter(p => isListedInShopRow(p)).length,
        archived_count: stats.products.filter(p => (p.catalog_status || 'listed') === 'archived').length
      })
    }
    return c.json({ imports: enriched })
  } catch (e) {
    console.error('List product imports error:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

// Cleanup an import: archive all products in the batch (keep in DB, hide from shop)
app.post('/admin/product-imports/:id/cleanup', requireAdmin, async (c) => {
  try {
    await ensureProductImportSchema(c.env.DB)
    const batchId = parseInt(c.req.param('id'), 10)
    if (!Number.isFinite(batchId)) {
      return c.json({ error: 'invalid_id' }, 400)
    }

    const batch = await c.env.DB.prepare('SELECT * FROM product_imports WHERE id = ?').bind(batchId).first()
    if (!batch) {
      return c.json({ error: 'not_found' }, 404)
    }

    const stats = await getImportBatchSaleStats(c.env.DB, batchId)
    const now = toIso(new Date())
    let archived = 0

    if (stats.products.length) {
      await c.env.DB.prepare(`
        DELETE FROM cart_items
        WHERE product_id IN (SELECT id FROM products WHERE import_batch_id = ?)
      `).bind(batchId).run().catch(() => {})

      const seoUrls = []
      let firstProductUrl = null
      for (const p of stats.products) {
        if (!p.slug) continue
        const productUrl = getShopProductUrl(p.slug)
        if (!firstProductUrl) firstProductUrl = productUrl
        seoUrls.push(productUrl, ...getShopCategoryUrls(p.category))
      }
      if (seoUrls.length) {
        notifyContentSeoAsync(c.executionCtx, c.env, {
          urls: seoUrls,
          indexingUrl: firstProductUrl,
          indexingType: 'URL_DELETED'
        })
      }

      const upd = await c.env.DB.prepare(`
        UPDATE products
        SET is_active = 0, catalog_status = 'archived', updated_at = ?
        WHERE import_batch_id = ?
      `).bind(now, batchId).run()
      archived = upd.meta?.changes || stats.products.length
    }

    const remaining = await c.env.DB.prepare(`
      SELECT COUNT(*) AS c FROM products WHERE import_batch_id = ?
    `).bind(batchId).first()

    await c.env.DB.prepare(`
      UPDATE product_imports
      SET cleaned_at = ?, product_count = ?
      WHERE id = ?
    `).bind(now, Number(remaining?.c) || 0, batchId).run()

    invalidateProductCategoryMetaCache()

    return c.json({
      success: true,
      archived,
      sold_count: stats.soldIds.size,
      unsold_count: stats.unsoldIds.length,
      remaining_products: Number(remaining?.c) || 0
    })
  } catch (e) {
    console.error('Cleanup product import error:', e)
    return c.json({ error: 'internal_error', message: e.message }, 500)
  }
})

async function refreshImportBatchProductCount(db, batchId) {
  if (!Number.isFinite(batchId)) return
  await db.prepare(`
    UPDATE product_imports
    SET product_count = (
      SELECT COUNT(*) FROM products WHERE import_batch_id = ?
    )
    WHERE id = ?
  `).bind(batchId, batchId).run().catch(() => {})
}

function uniqueConstraintError(e) {
  const msg = String(e?.message || '')
  if (!msg.includes('UNIQUE constraint')) return null
  if (/ean/i.test(msg)) return 'ean_already_exists'
  return 'slug_already_exists'
}

// All products for admin (including inactive and archived). Do not canonicalize here —
// that rewrite used to run on GET and could stall D1 until the browser gave up.
app.get('/admin/products', requireAdmin, async (c) => {
  try {
    await ensureProductImportSchema(c.env.DB)
    await ensureCardProductSchema(c.env.DB)
    await ensureLedgerSchema(c.env.DB)
    const products = await c.env.DB.prepare(`
      SELECT p.id, p.name, p.slug, p.description, p.summary, p.full_description, p.price, p.currency, p.stock_quantity, p.image_url, p.gallery_urls, p.category, p.is_active, p.release_date, p.created_at, p.ean, p.catalog_status, p.import_batch_id, p.is_card, p.card_listing_id,
             IFNULL(p.cost_tracked, 0) AS cost_tracked,
             COALESCE(lots.stock_value_pence, 0) AS stock_value_pence
      FROM products p
      LEFT JOIN (
        SELECT product_id, SUM(quantity_remaining * unit_cost_pence) AS stock_value_pence
        FROM stock_lots
        GROUP BY product_id
      ) lots ON lots.product_id = p.id
      ORDER BY p.name ASC
    `).all()
    return c.json((products.results || []).map(withNormalizedProductCategory))
  } catch (e) {
    console.error('Admin list products error:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

// Create or restore a product (CSV import restores archived rows by EAN / slug)
app.post('/admin/products', requireAdmin, async (c) => {
  try {
    await ensureProductImportSchema(c.env.DB)
    await ensureLedgerSchema(c.env.DB)
    const body = await c.req.json()
    const {
      name, slug, description, summary, full_description, price, currency,
      stock_quantity, image_url, category, release_date, import_batch_id, ean: rawEan
    } = body
    const openingCost = body.opening_stock && body.opening_stock.unit_cost_pence != null && body.opening_stock.unit_cost_pence !== ''
      ? body.opening_stock
      : null
    if (openingCost && parsePence(openingCost.unit_cost_pence) == null) {
      return c.json({ error: 'invalid_unit_cost' }, 400)
    }
    if (openingCost && !String(openingCost.supplier || '').trim()) {
      return c.json({ error: 'missing_supplier' }, 400)
    }

    if (!name || !slug || price === undefined) {
      return c.json({ error: 'missing_required_fields' }, 400)
    }

    const now = toIso(new Date())
    const batchId = import_batch_id != null && import_batch_id !== ''
      ? parseInt(String(import_batch_id), 10)
      : null
    const ean = normalizeProductEan(rawEan)
    const incomingCategory = normalizeProductCategoryField(category) || null
    const mismatch = (existing) => nameMismatchPayload(existing, name) || {}

    const match = await findProductForImport(c.env.DB, { ean, slug })
    if (match?.product) {
      const existing = match.product
      if (isListedInShopRow(existing)) {
        return c.json({
          success: true,
          action: 'skipped',
          reason: match.via === 'ean' ? 'ean_already_listed' : 'slug_already_exists',
          product_id: existing.id,
          ...mismatch(existing)
        })
      }

      const restoredName = String(existing.name || '').trim() ? existing.name : name
      const restoredCategory = pickEditorialField(existing.category, incomingCategory)
      const restoredDescription = pickEditorialField(existing.description, description)
      const restoredSummary = pickEditorialField(existing.summary, summary)
      const restoredFull = pickEditorialField(existing.full_description, full_description)
      const restoredImage = image_url || existing.image_url || null
      const restoredEan = ean || normalizeProductEan(existing.ean)
      const previousBatchId = existing.import_batch_id != null
        ? parseInt(String(existing.import_batch_id), 10)
        : null

      await c.env.DB.prepare(`
        UPDATE products SET
          name = ?,
          description = ?,
          summary = ?,
          full_description = ?,
          price = ?,
          currency = ?,
          stock_quantity = ?,
          image_url = ?,
          category = ?,
          release_date = ?,
          import_batch_id = ?,
          ean = ?,
          is_active = 1,
          catalog_status = 'listed',
          updated_at = ?
        WHERE id = ?
      `).bind(
        restoredName,
        restoredDescription || null,
        restoredSummary || null,
        restoredFull || null,
        price,
        currency || existing.currency || 'GBP',
        Number(existing.cost_tracked) ? (Number(existing.stock_quantity) || 0) : (stock_quantity || 0),
        restoredImage,
        restoredCategory,
        release_date || null,
        Number.isFinite(batchId) ? batchId : (Number.isFinite(previousBatchId) ? previousBatchId : null),
        restoredEan,
        now,
        existing.id
      ).run()

      if (Number.isFinite(batchId)) await refreshImportBatchProductCount(c.env.DB, batchId)
      if (Number.isFinite(previousBatchId) && previousBatchId !== batchId) {
        await refreshImportBatchProductCount(c.env.DB, previousBatchId)
      }

      const productSlug = existing.slug || slug
      if (productSlug) {
        const productUrl = getShopProductUrl(productSlug)
        const categoryUrls = getShopCategoryUrls(restoredCategory)
        notifyContentSeoAsync(c.executionCtx, c.env, { urls: [productUrl, ...categoryUrls], indexingUrl: productUrl })
      }
      invalidateProductCategoryMetaCache()
      scheduleCategoryCanonicalize(c)

      return c.json({
        success: true,
        action: 'restored',
        restored_via: match.via,
        product_id: existing.id,
        ...mismatch(existing)
      })
    }

    const galleryJson = body.gallery_urls === undefined ? null : serializeProductGallery(image_url, body.gallery_urls)

    const result = await c.env.DB.prepare(`
      INSERT INTO products (name, slug, description, summary, full_description, price, currency, stock_quantity, image_url, gallery_urls, category, release_date, import_batch_id, ean, catalog_status, is_active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'listed', 1, ?, ?)
    `).bind(
      name,
      slug,
      description || null,
      summary || null,
      full_description || null,
      price,
      currency || 'GBP',
      openingCost ? 0 : (stock_quantity || 0),
      image_url || null,
      galleryJson,
      incomingCategory,
      release_date || null,
      Number.isFinite(batchId) ? batchId : null,
      ean,
      now,
      now
    ).run()

    const newProductId = result.meta.last_row_id
    let openingStock = null
    if (openingCost && Number(stock_quantity) > 0) {
      openingStock = await receiveStock(c.env.DB, {
        ...openingCost,
        product_id: newProductId,
        quantity: stock_quantity
      })
      if (openingStock.error) {
        console.error('Opening stock batch failed:', openingStock.error, newProductId)
      }
    }

    if (Number.isFinite(batchId)) await refreshImportBatchProductCount(c.env.DB, batchId)

    if (slug) {
      const productUrl = getShopProductUrl(slug)
      const categoryUrls = getShopCategoryUrls(category)
      notifyContentSeoAsync(c.executionCtx, c.env, { urls: [productUrl, ...categoryUrls], indexingUrl: productUrl })
    }
    invalidateProductCategoryMetaCache()
    scheduleCategoryCanonicalize(c)

    return c.json({
      success: true,
      action: 'created',
      product_id: newProductId,
      ...(openingStock ? { opening_stock: openingStock } : {})
    })
  } catch (e) {
    console.error('Create product error:', e)
    const uniqueErr = uniqueConstraintError(e)
    if (uniqueErr) return c.json({ error: uniqueErr }, 400)
    return c.json({ error: 'internal_error' }, 500)
  }
})


// Update product (admin only)
app.put('/admin/products/:id', requireAdmin, async (c) => {
  try {
    await ensureProductImportSchema(c.env.DB)
    const id = c.req.param('id')
    await ensureLedgerSchema(c.env.DB)
    const body = await c.req.json()
    const { name, slug, description, summary, full_description, price, currency, image_url, category, is_active, release_date, ean, gallery_urls } = body
    let { stock_quantity } = body
    const previousProduct = await c.env.DB.prepare('SELECT slug, category, image_url, gallery_urls, cost_tracked FROM products WHERE id = ?')
      .bind(id).first()
    // The stock count is the sellable quantity and may be amended by hand (for example a
    // physical count differs from the invoice). The accounts never read it: COGS and
    // stock value come from stock_lots / stock_movements, so a manual edit cannot move
    // cost in the accounts. Only Receive stock / Write off change the batches themselves.
    if (stock_quantity !== undefined) {
      const qty = Number(stock_quantity)
      if (!Number.isInteger(qty) || qty < 0 || qty > 1000000) return c.json({ error: 'invalid_stock_quantity' }, 400)
      stock_quantity = qty
    }
    
    const updates = []
    const binds = []
    
    if (name !== undefined) { updates.push('name = ?'); binds.push(name) }
    if (slug !== undefined) { updates.push('slug = ?'); binds.push(slug) }
    if (description !== undefined) { updates.push('description = ?'); binds.push(description) }
    if (summary !== undefined) { updates.push('summary = ?'); binds.push(summary) }
    if (full_description !== undefined) { updates.push('full_description = ?'); binds.push(full_description) }
    if (price !== undefined) { updates.push('price = ?'); binds.push(price) }
    if (currency !== undefined) { updates.push('currency = ?'); binds.push(currency) }
    if (stock_quantity !== undefined) { updates.push('stock_quantity = ?'); binds.push(stock_quantity) }
    if (image_url !== undefined) { updates.push('image_url = ?'); binds.push(image_url) }
    if (category !== undefined) { updates.push('category = ?'); binds.push(normalizeProductCategoryField(category) || null) }
    if (is_active !== undefined) {
      updates.push('is_active = ?')
      binds.push(is_active ? 1 : 0)
      if (is_active) {
        updates.push('catalog_status = ?')
        binds.push('listed')
      }
    }
    if (release_date !== undefined) { updates.push('release_date = ?'); binds.push(release_date) }
    if (ean !== undefined) { updates.push('ean = ?'); binds.push(normalizeProductEan(ean)) }
    if (gallery_urls !== undefined) {
      const nextPrimary = image_url !== undefined ? image_url : previousProduct?.image_url
      updates.push('gallery_urls = ?')
      binds.push(serializeProductGallery(nextPrimary, gallery_urls))
    }

    const cleanupImages = image_url !== undefined || gallery_urls !== undefined
    const nextPrimary = cleanupImages
      ? (image_url !== undefined ? image_url : previousProduct?.image_url)
      : null
    const nextGallery = cleanupImages
      ? (gallery_urls !== undefined
          ? galleryUrlsExcludingPrimary(nextPrimary, gallery_urls)
          : galleryUrlsExcludingPrimary(nextPrimary, previousProduct?.gallery_urls))
      : null
    
    if (updates.length === 0) {
      return c.json({ error: 'no_fields_to_update' }, 400)
    }
    
    updates.push('updated_at = ?')
    binds.push(toIso(new Date()))
    binds.push(id)
    
    await c.env.DB.prepare(`
      UPDATE products SET ${updates.join(', ')} WHERE id = ?
    `).bind(...binds).run()

    // Card products mirror their card_listings row — push the edit back so the
    // Cards tab and the /cards/ page stay in sync (price edits lock the ask price).
    await syncProductToListing(c.env.DB, Number(id), { name, price, stock_quantity, is_active })
      .catch((e) => console.error('[admin/products] card listing sync-back failed:', e))

    if (cleanupImages) {
      await deleteUnusedProductImages(
        c.env,
        [previousProduct?.image_url, ...parseProductGalleryUrls(previousProduct?.gallery_urls)],
        [nextPrimary, ...nextGallery]
      )
    }

    const productSlug = slug || previousProduct?.slug || (await c.env.DB.prepare('SELECT slug FROM products WHERE id = ?').bind(id).first())?.slug
    if (productSlug) {
      const productUrl = getShopProductUrl(productSlug)
      const categoryUrls = [...new Set([
        ...getShopCategoryUrls(previousProduct?.category),
        ...getShopCategoryUrls(category !== undefined ? category : previousProduct?.category)
      ])]
      notifyContentSeoAsync(c.executionCtx, c.env, { urls: [productUrl, ...categoryUrls], indexingUrl: productUrl })
    }
    invalidateProductCategoryMetaCache()
    scheduleCategoryCanonicalize(c)

    return c.json({ success: true })
  } catch (e) {
    console.error('Update product error:', e)
    const uniqueErr = uniqueConstraintError(e)
    if (uniqueErr) return c.json({ error: uniqueErr }, 400)
    return c.json({ error: 'internal_error' }, 500)
  }
})

// Delete product (admin only - soft delete by setting is_active = 0)
app.delete('/admin/products/:id', requireAdmin, async (c) => {
  try {
    await ensureProductImportSchema(c.env.DB)
    const id = c.req.param('id')
    
    const product = await c.env.DB.prepare('SELECT image_url, gallery_urls, slug, category FROM products WHERE id = ?')
      .bind(id).first()

    if (product) {
      await deleteUnusedProductImages(
        c.env,
        [product.image_url, ...parseProductGalleryUrls(product.gallery_urls)],
        []
      )
    }
    
    await c.env.DB.prepare('UPDATE products SET is_active = 0, updated_at = ? WHERE id = ?')
      .bind(toIso(new Date()), id)
      .run()

    // Deleting a card product also deactivates its card listing.
    await syncProductToListing(c.env.DB, Number(id), { is_active: false })
      .catch((e) => console.error('[admin/products] card listing sync-back failed:', e))

    if (product?.slug) {
      const productUrl = getShopProductUrl(product.slug)
      const categoryUrls = getShopCategoryUrls(product.category)
      notifyContentSeoAsync(c.executionCtx, c.env, { urls: [productUrl, ...categoryUrls], indexingUrl: productUrl, indexingType: 'URL_DELETED' })
    }
    invalidateProductCategoryMetaCache()
    
    return c.json({ success: true })
  } catch (e) {
    console.error('Delete product error:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

// Upload image to R2 (admin only)
app.post('/admin/images', requireAdmin, async (c) => {
  try {
    const { image, filename } = await c.req.json().catch(() => ({}))

    const match = String(image || '').match(/^data:([a-z0-9.+-]+\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i)
    if (!match) {
      return c.json({ error: 'invalid_image', message: 'Expected a base64 data URL (image/jpeg or image/png).' }, 400)
    }

    let contentType = match[1].toLowerCase()
    if (contentType === 'image/jpg') contentType = 'image/jpeg'
    const allowed = ['image/jpeg', 'image/png', 'image/webp']
    if (!allowed.includes(contentType)) {
      return c.json({ error: 'unsupported_image', message: 'Use JPEG, PNG, or WebP.' }, 415)
    }

    if (!c.env.IMAGES) {
      console.error('R2 bucket not configured')
      return c.json({ error: 'storage_not_configured' }, 500)
    }

    const binary = atob(match[2].replace(/\s/g, ''))
    if (binary.length > 6 * 1024 * 1024) {
      return c.json({ error: 'image_too_large', message: 'Image exceeds 6 MB limit.' }, 413)
    }
    const buffer = Uint8Array.from(binary, (ch) => ch.charCodeAt(0))

    const ext = contentType === 'image/png' ? 'png' : contentType === 'image/webp' ? 'webp' : 'jpg'
    const safeStem = String(filename || 'product-image')
      .replace(/\.(jpe?g|png|webp)$/i, '')
      .replace(/[^a-z0-9._-]+/gi, '-')
      .slice(0, 60) || 'product-image'
    const key = `images/${Date.now()}-${safeStem}.${ext}`

    await c.env.IMAGES.put(key, buffer, {
      httpMetadata: { contentType }
    })

    let publicUrl
    if (c.env.R2_PUBLIC_URL) {
      publicUrl = `${c.env.R2_PUBLIC_URL}/${key}`
    } else {
      publicUrl = `/r2-placeholder/${key}`
      console.warn('R2_PUBLIC_URL not configured. Set this environment variable to enable public image access.')
    }

    console.log('Image uploaded successfully:', key)
    return c.json({
      success: true,
      url: publicUrl,
      key
    })
  } catch (e) {
    console.error('Image upload error:', e)
    return c.json({ error: 'upload_failed', details: String(e?.message || e).slice(0, 400) }, 500)
  }
})

// Shop orders only (excludes /drinks walk-ins). Default: undelivered.
app.get('/admin/orders', requireAdmin, async (c) => {
  try {
    const limitRaw = parseInt(c.req.query('limit') || '50', 10)
    const limit = Math.min(200, Math.max(1, Number.isFinite(limitRaw) ? limitRaw : 50))
    await ensureOrderPayLaterColumns(c.env.DB)
    const includeDelivered = ['1', 'true', 'yes'].includes(String(c.req.query('include_delivered') || '').toLowerCase())
    const payLaterOnly = ['1', 'true', 'yes'].includes(String(c.req.query('pay_later') || '').toLowerCase())
    const deliveryFilter = includeDelivered
      ? ''
      : `AND LOWER(COALESCE(delivery_status, 'undelivered')) = 'undelivered'`
    const payLaterFilter = payLaterOnly ? `AND IFNULL(o.pay_later, 0) = 1` : ''

    // Exclude /drinks walk-ins (Walk-in + not POS). Include online shop + admin POS.
    const shopOnlySql = `
      NOT (
        (o.name = 'Walk-in' OR lower(o.email) = 'walk-in')
        AND IFNULL(o.sale_channel, '') != 'pos'
      )
    `
    // Fulfillment list: paid orders only (failed/abandoned checkouts stay in D1 but are not real sales).
    const paidOnlySql = `UPPER(COALESCE(o.payment_status, '')) = 'PAID'`

    const ordersResult = await c.env.DB.prepare(`
      SELECT o.id, o.order_number, o.email, o.name, o.status, o.subtotal, o.tax, o.shipping, o.total, o.currency,
             o.payment_status, o.payment_method, o.sale_channel, o.discount_pence, o.promo_code_applied,
             o.notes, o.created_at, o.updated_at, o.completed_at,
             COALESCE(o.delivery_status, 'undelivered') AS delivery_status,
             IFNULL(o.pay_later, 0) AS pay_later, o.delivered_at
      FROM orders o
      WHERE ${shopOnlySql}
        AND ${paidOnlySql}
        ${deliveryFilter}
        ${payLaterFilter}
      ORDER BY datetime(COALESCE(o.completed_at, o.created_at)) DESC
      LIMIT ?
    `).bind(limit).all()
    const orders = ordersResult.results || []
    if (!orders.length) {
      return c.json({ orders: [], include_delivered: includeDelivered, pay_later_only: payLaterOnly })
    }

    const ids = orders.map(o => o.id)
    const placeholders = ids.map(() => '?').join(',')
    const itemsResult = await c.env.DB.prepare(`
      SELECT order_id, product_id, product_name, quantity, unit_price, subtotal
      FROM order_items
      WHERE order_id IN (${placeholders})
      ORDER BY id ASC
    `).bind(...ids).all()
    const byOrder = new Map()
    for (const item of itemsResult.results || []) {
      const list = byOrder.get(item.order_id) || []
      list.push(item)
      byOrder.set(item.order_id, list)
    }

    return c.json({
      include_delivered: includeDelivered,
      pay_later_only: payLaterOnly,
      orders: orders.map(o => ({
        ...o,
        items: byOrder.get(o.id) || []
      }))
    })
  } catch (e) {
    console.error('Get orders error:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

/** Payment methods accepted when a pay later order is marked delivered (how the customer finally paid). */
const DELIVERY_PAYMENT_METHODS = ['cash', 'bank_transfer', 'sumup', 'store_credit', 'cardmarket']

/** Mark a shop order as delivered (or undelivered). A pay later order can only be marked delivered with a payment method. */
app.post('/admin/orders/:id/delivery-status', requireAdmin, async (c) => {
  try {
    const id = parseInt(c.req.param('id'), 10)
    if (!id) return c.json({ error: 'invalid_id' }, 400)
    const body = await c.req.json().catch(() => ({}))
    const status = String(body.delivery_status || body.status || 'delivered').toLowerCase().trim()
    if (status !== 'delivered' && status !== 'undelivered') {
      return c.json({ error: 'invalid_delivery_status' }, 400)
    }

    await ensureOrderPayLaterColumns(c.env.DB)
    const order = await c.env.DB.prepare(`
      SELECT id, sale_channel, name, email, IFNULL(pay_later, 0) AS pay_later
      FROM orders WHERE id = ?
    `).bind(id).first()
    if (!order) return c.json({ error: 'not_found' }, 404)
    const isDrinks =
      (order.name === 'Walk-in' || String(order.email || '').toLowerCase() === 'walk-in') &&
      String(order.sale_channel || '') !== 'pos'
    if (isDrinks) {
      return c.json({ error: 'not_shop_order', message: 'Drinks orders are not managed here' }, 400)
    }

    let deliveryPaymentMethod = null
    if (status === 'delivered' && Number(order.pay_later) === 1) {
      const method = String(body.payment_method || '').toLowerCase().trim()
      if (!method) {
        return c.json({
          error: 'payment_method_required',
          message: 'Choose the payment method before marking a pay later order delivered.'
        }, 400)
      }
      if (!DELIVERY_PAYMENT_METHODS.includes(method)) {
        return c.json({
          error: 'invalid_payment_method',
          message: 'Choose cash, bank transfer, SumUp, store credit, or cardmarket sale.'
        }, 400)
      }
      if (method === 'cardmarket') {
        const nonCard = await c.env.DB.prepare(`
          SELECT COUNT(*) AS n FROM order_items oi
          JOIN products p ON p.id = oi.product_id
          WHERE oi.order_id = ? AND IFNULL(p.is_card, 0) = 0
        `).bind(id).first()
        if (Number(nonCard?.n || 0) > 0) {
          return c.json({
            error: 'cardmarket_cards_only',
            message: 'A cardmarket sale can only contain trading cards.'
          }, 400)
        }
      }
      deliveryPaymentMethod = method
    }

    const now = toIso(new Date())
    await c.env.DB.prepare(`
      UPDATE orders
      SET delivery_status = ?,
          delivered_at = CASE WHEN ? = 'delivered' THEN ? ELSE NULL END,
          payment_method = COALESCE(?, payment_method),
          updated_at = ?
      WHERE id = ?
    `).bind(status, status, now, deliveryPaymentMethod, now, id).run()

    const updated = await c.env.DB.prepare(`
      SELECT id, order_number, delivery_status, payment_method, updated_at FROM orders WHERE id = ?
    `).bind(id).first()
    return c.json({ success: true, order: updated })
  } catch (e) {
    console.error('[admin/orders/delivery-status] Error:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

/** Mark a paid shop order as pay later, or clear that flag. Stock is unchanged. */
app.post('/admin/orders/:id/pay-later', requireAdmin, async (c) => {
  try {
    const id = parseInt(c.req.param('id'), 10)
    if (!id) return c.json({ error: 'invalid_id' }, 400)
    const body = await c.req.json().catch(() => ({}))
    const enable = body.pay_later === true || body.pay_later === 1 || String(body.pay_later || '').toLowerCase() === 'true'
    const disable = body.pay_later === false || body.pay_later === 0 || String(body.pay_later || '').toLowerCase() === 'false'
    if (!enable && !disable) {
      return c.json({ error: 'invalid_pay_later', message: 'pay_later must be true or false' }, 400)
    }

    await ensureOrderPayLaterColumns(c.env.DB)
    const order = await c.env.DB.prepare(`
      SELECT id, sale_channel, name, email, payment_status, delivery_status, delivered_at, completed_at
      FROM orders WHERE id = ?
    `).bind(id).first()
    if (!order) return c.json({ error: 'not_found' }, 404)
    const isDrinks =
      (order.name === 'Walk-in' || String(order.email || '').toLowerCase() === 'walk-in') &&
      String(order.sale_channel || '') !== 'pos'
    if (isDrinks) {
      return c.json({ error: 'not_shop_order', message: 'Drinks orders are not managed here' }, 400)
    }
    if (String(order.payment_status || '').toUpperCase() !== 'PAID') {
      return c.json({ error: 'not_paid', message: 'Only paid orders can be marked pay later' }, 400)
    }

    const now = toIso(new Date())
    if (!enable) {
      await c.env.DB.prepare(`
        UPDATE orders SET pay_later = 0, updated_at = ? WHERE id = ?
      `).bind(now, id).run()
    } else {
      const sentName = body.name != null && String(body.name).trim() !== ''
      const provided = sentName ? usableCustomerName(body.name) : null
      if (sentName && !provided) {
        return c.json({
          error: 'invalid_customer_name',
          message: 'Enter the customer name. Walk-in is not enough for a pay later order.'
        }, 400)
      }
      const name = provided || usableCustomerName(order.name)
      if (!name) {
        return c.json({
          error: 'customer_name_required',
          message: 'Enter the customer name before marking this order pay later.'
        }, 400)
      }
      const alreadyDelivered = String(order.delivery_status || '').toLowerCase() === 'delivered'
      const deliveredAt = alreadyDelivered
        ? (order.delivered_at || order.completed_at || now)
        : null
      await c.env.DB.prepare(`
        UPDATE orders
        SET pay_later = 1, name = ?, delivered_at = ?, updated_at = ?
        WHERE id = ?
      `).bind(name, deliveredAt, now, id).run()
    }

    const updated = await c.env.DB.prepare(`
      SELECT id, order_number, name, IFNULL(pay_later, 0) AS pay_later, delivery_status, delivered_at, updated_at
      FROM orders WHERE id = ?
    `).bind(id).first()
    return c.json({ success: true, order: updated })
  } catch (e) {
    console.error('[admin/orders/pay-later] Error:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

/**
 * Record an in-person shop sale (cash, bank transfer, pay later, or cardmarket
 * sale for card-only carts).
 * POST /admin/shop/pos-sale
 */
app.post('/admin/shop/pos-sale', requireAdmin, async (c) => {
  try {
    const body = await c.req.json()
    const paymentMethod = String(body.payment_method || '').toLowerCase().trim()
    const payLater = paymentMethod === 'pay_later'
    const cardmarket = paymentMethod === 'cardmarket'
    if (paymentMethod !== 'cash' && paymentMethod !== 'bank_transfer' && !payLater && !cardmarket) {
      return c.json({ error: 'invalid_payment_method', message: 'Choose cash, bank transfer, pay later, or cardmarket sale.' }, 400)
    }
    const rawItems = Array.isArray(body.items) ? body.items : []
    if (!rawItems.length) {
      return c.json({ error: 'no_items', message: 'Add at least one product line' }, 400)
    }

    await ensureOrderPayLaterColumns(c.env.DB)
    const now = toIso(new Date())
    const givenName = usableCustomerName(body.name)
    if (payLater && !givenName) {
      return c.json({
        error: 'customer_name_required',
        message: 'Enter the customer name. Walk-in is not enough for a pay later order.'
      }, 400)
    }
    const name = givenName || clampStr(body.name || '', 200) || 'Walk-in'
    const email = clampStr(String(body.email || '').trim().toLowerCase() || 'walk-in', 320)
    const notes = body.notes ? clampStr(String(body.notes), 1000) : null

    const lineSpecs = []
    for (const raw of rawItems) {
      const productId = parseInt(raw.product_id ?? raw.id, 10)
      const quantity = parseInt(raw.quantity ?? raw.qty, 10)
      if (!productId || productId <= 0) {
        return c.json({ error: 'invalid_product_id' }, 400)
      }
      if (!quantity || quantity <= 0 || quantity > 999) {
        return c.json({ error: 'invalid_quantity', product_id: productId }, 400)
      }
      let unitOverride = null
      if (raw.unit_price_pence != null && raw.unit_price_pence !== '') {
        unitOverride = parseInt(raw.unit_price_pence, 10)
        if (!Number.isFinite(unitOverride) || unitOverride < 0) {
          return c.json({ error: 'invalid_unit_price', product_id: productId }, 400)
        }
      }
      lineSpecs.push({ productId, quantity, unitOverride })
    }

    const ids = [...new Set(lineSpecs.map(l => l.productId))]
    const { results: products } = await c.env.DB.prepare(
      `SELECT id, name, price, currency, stock_quantity, is_active, catalog_status, IFNULL(is_card, 0) AS is_card
       FROM products WHERE id IN (${ids.map(() => '?').join(',')})`
    ).bind(...ids).all()
    const productMap = new Map((products || []).map(p => [p.id, p]))
    if (cardmarket && (products || []).some(p => !Number(p.is_card))) {
      return c.json({
        error: 'cardmarket_cards_only',
        message: 'A cardmarket sale can only contain trading cards — remove non-card products from the cart.'
      }, 400)
    }

    const orderItemsPayload = []
    let catalogueSubtotal = 0
    let chargedSubtotal = 0
    let currency = 'GBP'

    for (const spec of lineSpecs) {
      const product = productMap.get(spec.productId)
      if (!product) {
        return c.json({ error: 'product_not_found', product_id: spec.productId }, 404)
      }
      if (!Number(product.is_active) || (product.catalog_status || 'listed') === 'archived') {
        return c.json({ error: 'product_unavailable', product_id: spec.productId, message: product.name }, 400)
      }
      const stock = Number(product.stock_quantity) || 0
      if (stock < spec.quantity) {
        return c.json({
          error: 'insufficient_stock',
          product_id: spec.productId,
          message: `${product.name}: only ${stock} in stock`,
          stock
        }, 400)
      }
      const cataloguePrice = Number(product.price) || 0
      const unitPrice = spec.unitOverride != null ? spec.unitOverride : cataloguePrice
      const lineSubtotal = unitPrice * spec.quantity
      catalogueSubtotal += cataloguePrice * spec.quantity
      chargedSubtotal += lineSubtotal
      currency = product.currency || currency
      orderItemsPayload.push({
        product_id: product.id,
        product_name: product.name,
        quantity: spec.quantity,
        unit_price: unitPrice,
        subtotal: lineSubtotal
      })
    }

    const discountPence = Math.max(0, catalogueSubtotal - chargedSubtotal)
    const orderNumber = `ORD-${crypto.randomUUID()}`

    const insertOrder = await c.env.DB.prepare(`
      INSERT INTO orders (
        order_number, email, name, status,
        subtotal, tax, shipping, total, currency,
        payment_status, payment_method, sale_channel,
        notes, discount_pence, delivery_status, pay_later,
        created_at, updated_at, completed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      orderNumber,
      email,
      name,
      'completed',
      chargedSubtotal,
      0,
      0,
      chargedSubtotal,
      currency,
      'PAID',
      paymentMethod,
      'pos',
      notes,
      discountPence,
      'undelivered',
      payLater ? 1 : 0,
      now,
      now,
      now
    ).run()

    const orderId = insertOrder.meta?.last_row_id
    if (!orderId) {
      return c.json({ error: 'order_creation_failed' }, 500)
    }

    const batchStatements = orderItemsPayload.map(r =>
      c.env.DB.prepare(`
        INSERT INTO order_items (order_id, product_id, product_name, quantity, unit_price, subtotal)
        VALUES (?, ?, ?, ?, ?, ?)
      `).bind(orderId, r.product_id, r.product_name, r.quantity, r.unit_price, r.subtotal)
    )
    if (batchStatements.length) await c.env.DB.batch(batchStatements)

    const stock = await decrementOrderStock(c.env.DB, orderId, now)
    if (!stock.ok) {
      // Sale already committed; surface failure so admin can reconcile stock manually
      console.error('[pos-sale] stock decrement failed', stock.failedProductId, orderNumber)
      return c.json({
        error: 'stock_update_failed',
        message: 'Order was recorded but stock could not be fully updated. Check inventory.',
        order_number: orderNumber,
        order_id: orderId,
        failed_product_id: stock.failedProductId
      }, 409)
    }

    try {
      const adminContent = getAdminNotificationEmail('shop_order', {
        orderNumber,
        customerName: name,
        customerEmail: email,
        total: chargedSubtotal / 100,
        discountPence,
        promoCodeApplied: '',
        deliveryMethod: `POS (${paymentMethod === 'bank_transfer' ? 'bank transfer' : paymentMethod === 'pay_later' ? 'pay later' : paymentMethod === 'cardmarket' ? 'cardmarket sale' : 'cash'})`,
        orderNotes: notes || '',
        shippingPlain: '',
        items: orderItemsPayload
      })
      await sendEmail(c.env, {
        to: 'admin@dicebastion.com',
        ...adminContent,
        emailType: 'admin_shop_pos_sale',
        relatedId: orderId,
        relatedType: 'order',
        metadata: { order_number: orderNumber, payment_method: paymentMethod }
      })
    } catch (adminErr) {
      console.error('[pos-sale] Admin notification failed:', adminErr)
    }

    const order = await c.env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(orderId).first()
    return c.json({
      success: true,
      order_number: orderNumber,
      order,
      items: orderItemsPayload
    })
  } catch (e) {
    console.error('[admin/shop/pos-sale] Error:', e)
    return c.json({ error: 'internal_error', message: String(e?.message || e) }, 500)
  }
})

/** Shared mailbox for door tickets that are not tied to a member account. */
const DOOR_TICKET_EMAIL = 'walk-in@dicebastion.local'

const MANUAL_EVENT_SALE_SQL = `
  datetime(e.event_datetime) >= datetime('now', '-1 month')
  AND (IFNULL(e.is_active, 0) = 1 OR datetime(e.event_datetime) < datetime('now'))
  AND ${paidTicketEventSql('e')}
  AND NOT (
    IFNULL(e.is_recurring, 0) = 1
    AND (e.series_id IS NULL OR e.series_id = '')
    AND EXISTS (SELECT 1 FROM events s WHERE s.series_id = e.event_id)
  )
`

function doorTicketPayLabel(method) {
  if (method === 'cash') return 'Cash'
  if (method === 'bank_transfer') return 'Bank transfer'
  if (method === 'sumup') return 'SumUp'
  return method
}

async function ensureTransactionPaymentMethod(db) {
  try {
    await db.prepare('ALTER TABLE transactions ADD COLUMN payment_method TEXT').run()
  } catch (_) {
    /* column already exists */
  }
}

/**
 * Paid ticket events an admin can sell a door ticket for: still open, or held in the past month.
 * Member price may be zero. Events with no ticket price are left out.
 * GET /admin/shop/event-sale-options
 */
app.get('/admin/shop/event-sale-options', requireAdmin, async (c) => {
  try {
    await ensureEventSeriesSchema(c.env.DB)
    const { results } = await c.env.DB.prepare(`
      SELECT e.event_id, e.event_name, e.event_datetime, e.capacity, e.tickets_sold,
             e.membership_price, e.non_membership_price, e.is_active
      FROM events e
      WHERE ${MANUAL_EVENT_SALE_SQL}
      ORDER BY e.event_datetime ASC
    `).all()

    const nowIso = toIso(new Date())
    const { results: memberRows } = await c.env.DB.prepare(`
      SELECT u.user_id, u.name, u.email, m.plan
      FROM memberships m
      JOIN users u ON u.user_id = m.user_id
      WHERE m.status = 'active' AND m.end_date >= ? AND IFNULL(u.is_active, 1) = 1
      ORDER BY m.end_date DESC
    `).bind(nowIso).all()

    const seen = new Set()
    const members = []
    for (const row of memberRows || []) {
      if (seen.has(row.user_id)) continue
      seen.add(row.user_id)
      members.push({
        user_id: row.user_id,
        name: row.name || '',
        email: row.email || '',
        plan: row.plan || ''
      })
    }
    members.sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email, 'en', { sensitivity: 'base' }))

    return c.json({ success: true, events: results || [], members })
  } catch (e) {
    console.error('[admin/shop/event-sale-options] Error:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

/**
 * Record a door ticket (cash, bank transfer, or SumUp).
 * Member price when an active member is selected; otherwise the typed name pays the standard price.
 * POST /admin/shop/event-sale
 */
app.post('/admin/shop/event-sale', requireAdmin, async (c) => {
  try {
    const body = await c.req.json()
    const paymentMethod = String(body.payment_method || '').toLowerCase().trim()
    if (paymentMethod !== 'cash' && paymentMethod !== 'bank_transfer' && paymentMethod !== 'sumup') {
      return c.json({ error: 'invalid_payment_method', message: 'Choose cash, bank transfer, or SumUp.' }, 400)
    }
    const eventId = parseInt(body.event_id, 10)
    if (!eventId || eventId <= 0) {
      return c.json({ error: 'invalid_event', message: 'Choose an event.' }, 400)
    }
    const existingMember = body.existing_member === true || body.existing_member === 1 || String(body.existing_member) === 'true'

    await ensureEventSeriesSchema(c.env.DB)
    await ensureTransactionPaymentMethod(c.env.DB)

    const ev = await c.env.DB.prepare(`
      SELECT e.*
      FROM events e
      WHERE e.event_id = ?
        AND ${MANUAL_EVENT_SALE_SQL}
    `).bind(eventId).first()
    if (!ev) {
      return c.json({ error: 'event_not_eligible', message: 'Choose a paid ticket event that is open, or from the past month.' }, 400)
    }
    const bookable = await assertBookableEventRow(c.env.DB, ev)
    if (!bookable.ok) {
      return c.json({ error: bookable.error, message: bookable.message }, 400)
    }

    let userId
    let attendeeName
    let attendeeEmail
    let price
    if (existingMember) {
      userId = parseInt(body.user_id, 10)
      if (!userId || userId <= 0) {
        return c.json({ error: 'member_required', message: 'Choose a member.' }, 400)
      }
      const user = await c.env.DB.prepare(
        'SELECT user_id, name, email FROM users WHERE user_id = ? AND IFNULL(is_active, 1) = 1'
      ).bind(userId).first()
      if (!user) {
        return c.json({ error: 'member_not_found', message: 'That member could not be found.' }, 404)
      }
      const membership = await getActiveMembership(c.env.DB, userId)
      if (!membership) {
        return c.json({ error: 'not_active_member', message: 'That person does not have an active membership.' }, 400)
      }
      attendeeName = clampStr(user.name || user.email, 200)
      attendeeEmail = user.email
      price = Number(ev.membership_price)
    } else {
      attendeeName = clampStr(String(body.name || '').trim(), 200)
      if (!attendeeName) {
        return c.json({ error: 'name_required', message: 'Enter their name.' }, 400)
      }
      const ident = await getOrCreateIdentity(c.env.DB, DOOR_TICKET_EMAIL, 'Walk-in')
      if (!ident || ident.id == null) {
        return c.json({ error: 'identity_error' }, 500)
      }
      userId = ident.id
      attendeeEmail = ''
      price = Number(ev.non_membership_price)
    }

    if (!Number.isFinite(price) || price < 0) {
      return c.json({ error: 'invalid_amount' }, 400)
    }
    const amountPounds = Math.round(price * 100) / 100
    const amountStr = amountPounds.toFixed(2)
    const amountPence = Math.round(amountPounds * 100)
    const now = toIso(new Date())
    const orderRef = `EVT-${ev.event_id}-${crypto.randomUUID()}`

    const ticketResult = await c.env.DB.prepare(
      `INSERT INTO tickets (event_id, user_id, status, created_at) VALUES (?, ?, 'active', ?) RETURNING id`
    ).bind(ev.event_id, userId, now).first()
    const ticketId = ticketResult?.id
    if (!ticketId) {
      return c.json({ error: 'ticket_creation_failed' }, 500)
    }

    const tx = await c.env.DB.prepare(`
      INSERT INTO transactions (
        transaction_type, reference_id, user_id, email, name, order_ref,
        payment_id, amount, currency, payment_status, payment_method,
        credit_applied_pence, card_charged_pence, updated_at
      ) VALUES ('ticket', ?, ?, ?, ?, ?, ?, ?, 'GBP', 'PAID', ?, 0, ?, ?)
      RETURNING id
    `).bind(
      ticketId,
      userId,
      attendeeEmail,
      attendeeName,
      orderRef,
      `POS-${paymentMethod}-${orderRef}`,
      amountStr,
      paymentMethod,
      paymentMethod === 'sumup' ? amountPence : 0,
      now
    ).first()

    const sold = await c.env.DB.prepare(
      'UPDATE events SET tickets_sold = tickets_sold + 1 WHERE event_id = ? AND (capacity IS NULL OR tickets_sold < capacity)'
    ).bind(ev.event_id).run()
    if (!sold?.meta?.changes) {
      if (tx?.id) await c.env.DB.prepare('DELETE FROM transactions WHERE id = ?').bind(tx.id).run()
      await c.env.DB.prepare('DELETE FROM tickets WHERE id = ?').bind(ticketId).run()
      return c.json({ error: 'sold_out', message: 'This event is full.' }, 409)
    }

    if (existingMember && attendeeEmail) {
      try {
        const eventForEmail = eventRowForTicketEmail(ev)
        const emailContent = getTicketConfirmationEmail(eventForEmail, { name: attendeeName, email: attendeeEmail }, {
          amount: amountStr,
          currency: 'GBP',
          order_ref: orderRef
        })
        await sendEmail(c.env, {
          to: attendeeEmail,
          ...emailContent,
          emailType: 'event_ticket_confirmation',
          relatedId: ticketId,
          relatedType: 'ticket',
          metadata: { event_id: ev.event_id, event_name: ev.event_name, payment_method: paymentMethod, source: 'door' }
        })
      } catch (emailErr) {
        console.error('[event-sale] Confirmation email failed:', emailErr)
      }
    }

    try {
      const adminEmailContent = getAdminNotificationEmail('event_ticket', {
        eventName: ev.event_name,
        customerName: attendeeName,
        customerEmail: existingMember ? attendeeEmail : 'Door sale',
        amount: amountStr,
        paymentMethod: doorTicketPayLabel(paymentMethod),
        eventDate: ev.event_datetime,
        ticketId,
        orderRef
      })
      await sendEmail(c.env, {
        to: 'admin@dicebastion.com',
        ...adminEmailContent,
        emailType: 'admin_event_notification',
        relatedId: ticketId,
        relatedType: 'ticket',
        metadata: { event_id: ev.event_id, event_name: ev.event_name, payment_method: paymentMethod, source: 'door' }
      })
    } catch (adminErr) {
      console.error('[event-sale] Admin notification failed:', adminErr)
    }

    return c.json({
      success: true,
      ticket_id: ticketId,
      order_ref: orderRef,
      event_name: ev.event_name,
      name: attendeeName,
      amount: amountStr,
      payment_method: paymentMethod,
      member: existingMember
    })
  } catch (e) {
    console.error('[admin/shop/event-sale] Error:', e)
    return c.json({ error: 'internal_error', message: String(e?.message || e) }, 500)
  }
})

function normalizeIncomingPromoRules(body) {
  if (body.rules && typeof body.rules === 'object') {
    const r = body.rules
    return {
      require_active_membership: !!r.require_active_membership,
      product_ids: Array.isArray(r.product_ids)
        ? r.product_ids.map(x => parseInt(String(x), 10)).filter(n => n > 0)
        : [],
      categories: Array.isArray(r.categories) ? r.categories.map(s => String(s).trim()).filter(Boolean) : [],
      apply_scope: r.apply_scope === 'whole_subtotal_if_any_match' ? 'whole_subtotal_if_any_match' : 'eligible_lines'
    }
  }
  const ids = String(body.product_ids_csv || body.product_ids || '')
    .split(/[,\s]+/)
    .map(s => parseInt(s.trim(), 10))
    .filter(n => n > 0)
  const cats = String(body.categories_csv || body.categories || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)
  return {
    require_active_membership: !!body.require_active_membership,
    product_ids: ids,
    categories: cats,
    apply_scope: body.apply_scope === 'whole_subtotal_if_any_match' ? 'whole_subtotal_if_any_match' : 'eligible_lines'
  }
}

function normalizeDiscountTypeStored(t) {
  const s = String(t || '').toLowerCase()
  if (s === 'percent' || s === 'percentage') return 'percent'
  if (s === 'fixed_pence' || s === 'fixed') return 'fixed_pence'
  return null
}

app.get('/admin/promo-codes', requireAdmin, async c => {
  try {
    const rows = await c.env.DB.prepare('SELECT * FROM promo_codes ORDER BY datetime(created_at) DESC').all()
    return c.json({ promo_codes: rows.results || [] })
  } catch (e) {
    console.error('[admin/promo-codes] list:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.post('/admin/promo-codes', requireAdmin, async c => {
  try {
    const body = await c.req.json()
    const code = normalizePromoCodeInput(body.code)
    if (!code) return c.json({ error: 'code_required' }, 400)

    const dtype = normalizeDiscountTypeStored(body.discount_type)
    if (!dtype) return c.json({ error: 'invalid_discount_type' }, 400)

    const dval = parseInt(String(body.discount_value), 10)
    if (!Number.isFinite(dval) || dval <= 0) return c.json({ error: 'invalid_discount_value' }, 400)
    if (dtype === 'percent' && dval > 100) return c.json({ error: 'percent_too_high' }, 400)

    const rulesObj = normalizeIncomingPromoRules(body)
    const rulesJson = JSON.stringify(rulesObj)
    const active = body.active === 0 || body.active === false ? 0 : 1
    const maxUses = body.max_uses != null && body.max_uses !== '' ? parseInt(String(body.max_uses), 10) : null
    const minSub =
      body.min_subtotal_pence != null && body.min_subtotal_pence !== ''
        ? parseInt(String(body.min_subtotal_pence), 10)
        : null

    const now = toIso(new Date())
    const startsAt = body.starts_at ? clampStr(String(body.starts_at), 40) : null
    const endsAt = body.ends_at ? clampStr(String(body.ends_at), 40) : null
    const label = body.label ? clampStr(String(body.label), 120) : null

    const ins = await c.env.DB
      .prepare(
        `
      INSERT INTO promo_codes (
        code, label, discount_type, discount_value, rules_json, active,
        starts_at, ends_at, max_uses, min_subtotal_pence, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `
      )
      .bind(
        code,
        label,
        dtype,
        dval,
        rulesJson,
        active,
        startsAt,
        endsAt,
        Number.isFinite(maxUses) ? maxUses : null,
        Number.isFinite(minSub) ? minSub : null,
        now,
        now
      )
      .run()

    return c.json({ success: true, id: ins.meta?.last_row_id })
  } catch (e) {
    console.error('[admin/promo-codes] create:', e)
    if (String(e?.message || e).includes('UNIQUE')) return c.json({ error: 'code_already_exists' }, 400)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.put('/admin/promo-codes/:id', requireAdmin, async c => {
  try {
    const id = parseInt(c.req.param('id'), 10)
    if (!(id > 0)) return c.json({ error: 'invalid_id' }, 400)

    const existing = await c.env.DB.prepare('SELECT id FROM promo_codes WHERE id = ?').bind(id).first()
    if (!existing) return c.json({ error: 'not_found' }, 404)

    const body = await c.req.json()
    const updates = []
    const binds = []

    if (body.code != null) {
      const nc = normalizePromoCodeInput(body.code)
      if (!nc) return c.json({ error: 'invalid_code' }, 400)
      updates.push('code = ?')
      binds.push(nc)
    }
    if (body.label !== undefined) {
      updates.push('label = ?')
      binds.push(body.label ? clampStr(String(body.label), 120) : null)
    }
    if (body.discount_type != null) {
      const dtype = normalizeDiscountTypeStored(body.discount_type)
      if (!dtype) return c.json({ error: 'invalid_discount_type' }, 400)
      updates.push('discount_type = ?')
      binds.push(dtype)
    }
    if (body.discount_value != null) {
      const v = parseInt(String(body.discount_value), 10)
      if (!Number.isFinite(v) || v <= 0) return c.json({ error: 'invalid_discount_value' }, 400)
      updates.push('discount_value = ?')
      binds.push(v)
    }
    if (
      body.rules != null ||
      body.require_active_membership != null ||
      body.product_ids_csv != null ||
      body.categories_csv != null
    ) {
      const rulesObj = normalizeIncomingPromoRules({ ...body, rules: body.rules || undefined })
      updates.push('rules_json = ?')
      binds.push(JSON.stringify(rulesObj))
    }
    if (body.active !== undefined) {
      updates.push('active = ?')
      binds.push(body.active === 0 || body.active === false ? 0 : 1)
    }
    if (body.starts_at !== undefined) {
      updates.push('starts_at = ?')
      binds.push(body.starts_at ? clampStr(String(body.starts_at), 40) : null)
    }
    if (body.ends_at !== undefined) {
      updates.push('ends_at = ?')
      binds.push(body.ends_at ? clampStr(String(body.ends_at), 40) : null)
    }
    if (body.max_uses !== undefined) {
      const m = body.max_uses !== null && body.max_uses !== '' ? parseInt(String(body.max_uses), 10) : null
      updates.push('max_uses = ?')
      binds.push(Number.isFinite(m) ? m : null)
    }
    if (body.min_subtotal_pence !== undefined) {
      const m =
        body.min_subtotal_pence !== null && body.min_subtotal_pence !== ''
          ? parseInt(String(body.min_subtotal_pence), 10)
          : null
      updates.push('min_subtotal_pence = ?')
      binds.push(Number.isFinite(m) ? m : null)
    }

    if (!updates.length) return c.json({ error: 'no_updates' }, 400)
    updates.push('updated_at = ?')
    binds.push(toIso(new Date()))
    binds.push(id)

    await c.env.DB.prepare(`UPDATE promo_codes SET ${updates.join(', ')} WHERE id = ?`).bind(...binds).run()
    return c.json({ success: true })
  } catch (e) {
    console.error('[admin/promo-codes] update:', e)
    if (String(e?.message || e).includes('UNIQUE')) return c.json({ error: 'code_already_exists' }, 400)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.delete('/admin/promo-codes/:id', requireAdmin, async c => {
  try {
    const id = parseInt(c.req.param('id'), 10)
    if (!(id > 0)) return c.json({ error: 'invalid_id' }, 400)
    await c.env.DB.prepare('DELETE FROM promo_codes WHERE id = ?').bind(id).run()
    return c.json({ success: true })
  } catch (e) {
    console.error('[admin/promo-codes] delete:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

// ============================================================================
// GOOGLE INDEXING API - Admin Endpoints
// ============================================================================

// Manually push a single URL to search engines.
// Primary: IndexNow (Bing/Yandex/etc., real-time). Best-effort: Google Indexing API.
app.post('/admin/indexing/notify', requireAdmin, async (c) => {
  try {
    const { url, type } = await c.req.json()
    if (!url) return c.json({ error: 'url_required' }, 400)

    const indexNow = await submitToIndexNow(c.env, [url])

    let google = null
    if (c.env.GOOGLE_SA_KEY) {
      google = await notifyGoogleIndexing(c.env, url, type || 'URL_UPDATED')
    }

    // "ok" is true if EITHER mechanism accepted the URL. IndexNow (Bing/Yandex/etc.)
    // is best-effort and frequently 429s on Cloudflare's shared egress IP; Google's
    // Indexing API succeeding is what matters for Search Console. Always 200 so the
    // browser sees JSON.
    return c.json({
      ok: indexNow.ok || !!(google && google.ok),
      indexnow: indexNow,
      google: google || { skipped: true, reason: 'google_sa_key_not_configured' }
    }, 200)
  } catch (e) {
    console.error('Admin indexing notify error:', e)
    return c.json({ ok: false, status: 0, body: { error: e.message || String(e) } }, 200)
  }
})

// Batch push – accepts an array of URLs (max 100).
app.post('/admin/indexing/batch', requireAdmin, async (c) => {
  try {
    const { urls, type } = await c.req.json()
    if (!Array.isArray(urls) || urls.length === 0) return c.json({ error: 'urls_array_required' }, 400)
    if (urls.length > 100) return c.json({ error: 'max_100_urls_per_batch' }, 400)

    const indexNow = await submitToIndexNow(c.env, urls)

    let google = null
    if (c.env.GOOGLE_SA_KEY) {
      const results = await Promise.allSettled(
        urls.map(u => notifyGoogleIndexing(c.env, u, type || 'URL_UPDATED'))
      )
      google = results.map((r, i) => ({
        url: urls[i],
        ...(r.status === 'fulfilled' ? r.value : { ok: false, status: 0, body: { error: r.reason?.message } })
      }))
    }

    // ok if IndexNow accepted OR at least one Google submission succeeded.
    const googleAnyOk = Array.isArray(google) && google.some(g => g && g.ok)
    return c.json({
      ok: indexNow.ok || googleAnyOk,
      total: urls.length,
      indexnow: indexNow,
      google: google || { skipped: true, reason: 'google_sa_key_not_configured' }
    })
  } catch (e) {
    console.error('Admin batch indexing error:', e)
    return c.json({ ok: false, error: e.message || String(e) }, 200)
  }
})

// Check indexing status for a URL
app.get('/admin/indexing/status', requireAdmin, async (c) => {
  try {
    const url = c.req.query('url')
    if (!url) return c.json({ error: 'url_query_param_required' }, 400)
    if (!c.env.GOOGLE_SA_KEY) return c.json({ error: 'google_sa_key_not_configured' }, 500)

    const token = await getGoogleAccessToken(c.env)
    const res = await fetch(
      `https://indexing.googleapis.com/v3/urlNotifications/metadata?url=${encodeURIComponent(url)}`,
      { headers: { Authorization: `Bearer ${token}` } }
    )
    const body = await res.json()
    return c.json({ ok: res.ok, status: res.status, body }, res.ok ? 200 : 502)
  } catch (e) {
    console.error('Indexing status error:', e)
    return c.json({ error: e.message }, 500)
  }
})

// ============================================================================
// ADMIN NEWSLETTER ENDPOINTS
// ============================================================================

/**
 * GET /admin/newsletter/recipients
 * Returns the count of users opted in to marketing emails
 */
app.get('/admin/newsletter/recipients', requireAdmin, async c => {
  try {
    const result = await c.env.DB.prepare(`
      SELECT COUNT(*) as count
      FROM email_preferences ep
      JOIN users u ON ep.user_id = u.user_id
      WHERE ep.marketing_emails = 1 AND ep.consent_given = 1 AND u.is_active = 1
    `).first()
    return c.json({ count: result?.count ?? 0 })
  } catch (e) {
    console.error('[Newsletter] recipients error:', e)
    return c.json({ error: e.message }, 500)
  }
})

/**
 * GET /admin/newsletter/events
 * Returns active upcoming events for embedding in newsletters
 */
app.get('/admin/newsletter/events', requireAdmin, async c => {
  try {
    await ensureEventSeriesSchema(c.env.DB)
    const { materialized, legacyTemplates } = await fetchPublicUpcomingEvents(c.env.DB)
    const legacy = processUpcomingEvents(legacyTemplates, { limit: 10 })
    const combined = [...materialized, ...legacy]
      .sort((a, b) => new Date(a.event_datetime) - new Date(b.event_datetime))
      .slice(0, 10)
    return c.json(combined)
  } catch (e) {
    console.error('[Newsletter] events error:', e)
    return c.json({ error: e.message }, 500)
  }
})

// ============================================================================
// SHARED: Newsletter campaign send logic (HTTP endpoint + cron scheduler)
// ============================================================================

/**
 * Fetches all opted-in recipients, sends per-recipient with unsubscribe token,
 * and optionally marks a newsletter_drafts record as 'sent'.
 */
async function sendNewsletterCampaign(env, subject, html, draftId = null, sendAt = null) {
  const { results: recipients } = await env.DB.prepare(`
    SELECT u.email, u.name, ep.user_id
    FROM email_preferences ep
    JOIN users u ON ep.user_id = u.user_id
    WHERE ep.marketing_emails = 1 AND ep.consent_given = 1 AND u.is_active = 1
  `).all()

  if (!recipients || recipients.length === 0) {
    if (draftId) {
      await env.DB.prepare(`
        UPDATE newsletter_drafts
        SET status = 'sent', sent_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'),
            recipients_count = 0, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
        WHERE id = ?
      `).bind(draftId).run()
    }
    return { success: true, sent: 0, failed: 0, total: 0, message: 'No eligible recipients found.' }
  }

  const plainText = htmlToPlainText(html)
  const replyTo = env.MAILERSEND_REPLY_TO || env.MAILERSEND_FROM_EMAIL || 'hello@dicebastion.com'
  const tokenExpiry = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString()
  let sent = 0
  let failed = 0
  const errors = []

  for (const r of recipients) {
    const token = crypto.randomUUID().replace(/-/g, '')
    try {
      await env.DB.prepare(
        'INSERT INTO newsletter_unsub_tokens (user_id, token, expires_at) VALUES (?, ?, ?)'
      ).bind(r.user_id, token, tokenExpiry).run()
    } catch (tokenErr) {
      console.error('[Newsletter] Failed to create unsub token for', r.email, tokenErr)
    }
    const unsubscribeUrl = `https://dicebastion.com/unsubscribe?token=${token}`
    const fullHtml = wrapNewsletterHtml(html, subject, unsubscribeUrl)
    const result = await sendEmail(env, {
      to: r.email,
      subject,
      html: fullHtml,
      text: plainText,
      replyTo,
      emailType: 'newsletter',
      metadata: JSON.stringify({ campaign: 'newsletter', draftId }),
      sendAt
    })
    if (result.success || result.skipped) {
      sent++
    } else {
      failed++
      errors.push({ email: r.email, error: result.error })
    }
  }

  if (draftId) {
    await env.DB.prepare(`
      UPDATE newsletter_drafts
      SET status = 'sent', sent_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'),
          recipients_count = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
      WHERE id = ?
    `).bind(sent, draftId).run()
  }

  console.log(`[Newsletter] Sent: ${sent}, Failed: ${failed}`)
  return { success: true, total: recipients.length, sent, failed, errors }
}

// ============================================================================
// NEWSLETTER SCHEMA + WELCOME EMAIL
// ============================================================================

/** Create the newsletter tables if missing (self-healing; cheap to call per request). */
async function ensureNewsletterSchema(db) {
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS newsletter_drafts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      subject TEXT NOT NULL DEFAULT '',
      html TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'draft',
      scheduled_for TEXT,
      sent_at TEXT,
      recipients_count INTEGER,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )
  `).run()
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS newsletter_unsub_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      token TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )
  `).run()
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS newsletter_welcome (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      subject TEXT NOT NULL DEFAULT '',
      html TEXT NOT NULL DEFAULT '',
      enabled INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )
  `).run()
}

/** Load the singleton welcome-email config row (null when never saved). */
async function getWelcomeEmailConfig(db) {
  await ensureNewsletterSchema(db)
  return db.prepare('SELECT id, subject, html, enabled, updated_at FROM newsletter_welcome WHERE id = 1').first()
}

/**
 * Best-effort welcome email to a newly subscribed user. Never throws.
 * Uses the same wrap/pipeline as newsletters, with a single-use unsubscribe link.
 */
async function sendWelcomeEmail(env, userId, email) {
  try {
    const cfg = await getWelcomeEmailConfig(env.DB)
    if (!cfg || !Number(cfg.enabled) || !String(cfg.subject || '').trim() || !String(cfg.html || '').trim()) {
      return { skipped: true }
    }
    const token = crypto.randomUUID().replace(/-/g, '')
    const tokenExpiry = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString()
    try {
      await env.DB.prepare(
        'INSERT INTO newsletter_unsub_tokens (user_id, token, expires_at) VALUES (?, ?, ?)'
      ).bind(userId, token, tokenExpiry).run()
    } catch (tokenErr) {
      console.error('[Welcome] Failed to create unsub token for', email, tokenErr)
    }
    const unsubscribeUrl = `https://dicebastion.com/unsubscribe?token=${token}`
    const fullHtml = wrapNewsletterHtml(String(cfg.html), String(cfg.subject), unsubscribeUrl)
    return await sendEmail(env, {
      to: email,
      subject: String(cfg.subject),
      html: fullHtml,
      text: htmlToPlainText(String(cfg.html)),
      replyTo: env.MAILERSEND_REPLY_TO || env.MAILERSEND_FROM_EMAIL || 'hello@dicebastion.com',
      emailType: 'welcome_email',
      metadata: JSON.stringify({ campaign: 'welcome', userId })
    })
  } catch (e) {
    console.error('[Welcome] send error:', e)
    return { success: false, error: String(e) }
  }
}

/**
 * GET /admin/newsletter/welcome
 * Returns the welcome-email config (defaults when never saved).
 */
app.get('/admin/newsletter/welcome', requireAdmin, async c => {
  try {
    const row = await getWelcomeEmailConfig(c.env.DB)
    return c.json(row || { id: 1, subject: '', html: '', enabled: 1, updated_at: null })
  } catch (e) {
    console.error('[Newsletter] welcome get error:', e)
    return c.json({ error: e.message }, 500)
  }
})

/**
 * PUT /admin/newsletter/welcome
 * Upserts the singleton welcome-email config. Body: any of { subject, html, enabled }.
 */
app.put('/admin/newsletter/welcome', requireAdmin, async c => {
  try {
    const body = await c.req.json().catch(() => ({}))
    await ensureNewsletterSchema(c.env.DB)
    const subject = body.subject !== undefined ? String(body.subject) : null
    const html = body.html !== undefined ? String(body.html) : null
    const enabled = body.enabled !== undefined ? (body.enabled ? 1 : 0) : null
    const existing = await c.env.DB.prepare('SELECT id FROM newsletter_welcome WHERE id = 1').first()
    if (existing) {
      const setClauses = []
      const args = []
      if (subject !== null) { setClauses.push('subject = ?'); args.push(subject) }
      if (html !== null) { setClauses.push('html = ?'); args.push(html) }
      if (enabled !== null) { setClauses.push('enabled = ?'); args.push(enabled) }
      if (setClauses.length === 0) return c.json({ error: 'No fields to update' }, 400)
      setClauses.push("updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')")
      args.push(1)
      await c.env.DB.prepare(`UPDATE newsletter_welcome SET ${setClauses.join(', ')} WHERE id = ?`).bind(...args).run()
    } else {
      await c.env.DB.prepare(
        'INSERT INTO newsletter_welcome (id, subject, html, enabled) VALUES (1, ?, ?, ?)'
      ).bind(subject ?? '', html ?? '', enabled ?? 1).run()
    }
    const row = await c.env.DB.prepare('SELECT id, subject, html, enabled, updated_at FROM newsletter_welcome WHERE id = 1').first()
    return c.json(row)
  } catch (e) {
    console.error('[Newsletter] welcome update error:', e)
    return c.json({ error: e.message }, 500)
  }
})

/**
 * POST /admin/newsletter/welcome/test-send
 * Sends a single test copy of the configured welcome email. Body: { to }
 */
app.post('/admin/newsletter/welcome/test-send', requireAdmin, async c => {
  try {
    const body = await c.req.json().catch(() => ({}))
    const to = String(body.to || '').trim().toLowerCase()
    if (!to || !EMAIL_RE.test(to)) {
      return c.json({ error: 'A valid test recipient email is required.' }, 400)
    }
    const cfg = await getWelcomeEmailConfig(c.env.DB)
    if (!cfg || !String(cfg.subject || '').trim() || !String(cfg.html || '').trim()) {
      return c.json({ error: 'Configure and save the welcome email subject and body first.' }, 400)
    }
    const unsubscribeUrl = 'https://dicebastion.com/unsubscribe'
    const fullHtml = wrapNewsletterHtml(String(cfg.html), String(cfg.subject), unsubscribeUrl)
    const result = await sendEmail(c.env, {
      to,
      subject: `[TEST] ${cfg.subject}`,
      html: fullHtml,
      text: htmlToPlainText(String(cfg.html)),
      replyTo: c.env.MAILERSEND_REPLY_TO || c.env.MAILERSEND_FROM_EMAIL || 'hello@dicebastion.com',
      emailType: 'welcome_email_test',
      metadata: JSON.stringify({ campaign: 'welcome-test', to })
    })
    if (result.success || result.skipped) {
      return c.json({ success: true, to, skipped: !!result.skipped })
    }
    return c.json({ error: result.error || 'Send failed' }, 500)
  } catch (e) {
    console.error('[Newsletter] welcome test-send error:', e)
    return c.json({ error: e.message }, 500)
  }
})

/**
 * POST /admin/newsletter/welcome/send
 * Manually sends the configured welcome email to specific addresses — for subscribers who
 * joined before the welcome email was configured. Only existing, marketing-opted-in users
 * are sent to. Body: { emails: string[] }
 */
app.post('/admin/newsletter/welcome/send', requireAdmin, async c => {
  try {
    const body = await c.req.json().catch(() => ({}))
    const emails = Array.isArray(body.emails) ? body.emails : []
    if (emails.length === 0) return c.json({ error: 'emails array required' }, 400)
    const cfg = await getWelcomeEmailConfig(c.env.DB)
    if (!cfg || !String(cfg.subject || '').trim() || !String(cfg.html || '').trim()) {
      return c.json({ error: 'Welcome email is not configured yet — save a subject and body first.' }, 400)
    }
    const results = []
    for (const raw of emails.slice(0, 50)) {
      const email = String(raw || '').trim().toLowerCase()
      if (!EMAIL_RE.test(email)) { results.push({ email: String(raw || ''), status: 'invalid_email' }); continue }
      const user = await c.env.DB.prepare('SELECT user_id FROM users WHERE LOWER(email) = LOWER(?)').bind(email).first()
      if (!user) { results.push({ email, status: 'no_user' }); continue }
      const prefs = await c.env.DB.prepare('SELECT marketing_emails FROM email_preferences WHERE user_id = ?').bind(user.user_id).first()
      if (!prefs || Number(prefs.marketing_emails) !== 1) { results.push({ email, status: 'not_subscribed' }); continue }
      const r = await sendWelcomeEmail(c.env, user.user_id, email)
      const ok = r && (r.success || r.skipped)
      results.push({
        email,
        status: ok ? (r.skipped ? 'skipped' : 'sent') : 'error',
        ...(r && r.error ? { error: String(r.error).slice(0, 200) } : {})
      })
    }
    return c.json({ success: true, results })
  } catch (e) {
    console.error('[Newsletter] welcome send error:', e)
    return c.json({ error: e.message }, 500)
  }
})

// ============================================================================
// ADMIN NEWSLETTER DRAFTS CRUD
// ============================================================================

/**
 * GET /admin/newsletters
 * Lists all newsletter drafts, scheduled newsletters, and recently sent (cap 50)
 */
app.get('/admin/newsletters', requireAdmin, async c => {
  try {
    const { results } = await c.env.DB.prepare(`
      SELECT id, subject, status, scheduled_for, sent_at, recipients_count, created_at, updated_at
      FROM newsletter_drafts
      ORDER BY
        CASE status WHEN 'draft' THEN 0 WHEN 'scheduled' THEN 1 WHEN 'failed' THEN 2 ELSE 3 END,
        updated_at DESC
      LIMIT 50
    `).all()
    return c.json(results ?? [])
  } catch (e) {
    console.error('[Newsletter] list error:', e)
    return c.json({ error: e.message }, 500)
  }
})

/**
 * POST /admin/newsletters
 * Creates a new newsletter draft. Body: { subject, html }
 */
app.post('/admin/newsletters', requireAdmin, async c => {
  try {
    const { subject, html } = await c.req.json()
    const result = await c.env.DB.prepare(`
      INSERT INTO newsletter_drafts (subject, html) VALUES (?, ?)
    `).bind(subject ?? '', html ?? '').run()
    return c.json({ id: result.meta.last_row_id, success: true }, 201)
  } catch (e) {
    console.error('[Newsletter] create error:', e)
    return c.json({ error: e.message }, 500)
  }
})

/**
 * GET /admin/newsletters/:id
 * Fetches a single newsletter draft including full HTML body
 */
app.get('/admin/newsletters/:id', requireAdmin, async c => {
  try {
    const id = c.req.param('id')
    const row = await c.env.DB.prepare(
      'SELECT * FROM newsletter_drafts WHERE id = ?'
    ).bind(id).first()
    if (!row) return c.json({ error: 'Not found' }, 404)
    return c.json(row)
  } catch (e) {
    console.error('[Newsletter] get error:', e)
    return c.json({ error: e.message }, 500)
  }
})

/**
 * PUT /admin/newsletters/:id
 * Updates a draft. Accepts any combination of: { subject, html, status, scheduled_for }
 * Cannot edit a newsletter that has already been sent.
 */
app.put('/admin/newsletters/:id', requireAdmin, async c => {
  try {
    const id = c.req.param('id')
    const existing = await c.env.DB.prepare(
      'SELECT id, status FROM newsletter_drafts WHERE id = ?'
    ).bind(id).first()
    if (!existing) return c.json({ error: 'Not found' }, 404)
    if (existing.status === 'sent') return c.json({ error: 'Cannot edit a sent newsletter' }, 400)
    const body = await c.req.json()
    const setClauses = []
    const args = []
    if (body.subject !== undefined) { setClauses.push('subject = ?'); args.push(body.subject) }
    if (body.html !== undefined) { setClauses.push('html = ?'); args.push(body.html) }
    if (body.status !== undefined) { setClauses.push('status = ?'); args.push(body.status) }
    if (body.scheduled_for !== undefined) { setClauses.push('scheduled_for = ?'); args.push(body.scheduled_for) }
    if (setClauses.length === 0) return c.json({ error: 'No fields to update' }, 400)
    setClauses.push("updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')")
    args.push(id)
    await c.env.DB.prepare(
      `UPDATE newsletter_drafts SET ${setClauses.join(', ')} WHERE id = ?`
    ).bind(...args).run()
    return c.json({ success: true })
  } catch (e) {
    console.error('[Newsletter] update error:', e)
    return c.json({ error: e.message }, 500)
  }
})

/**
 * DELETE /admin/newsletters/:id
 * Deletes a draft or scheduled newsletter. Cannot delete sent newsletters.
 */
app.delete('/admin/newsletters/:id', requireAdmin, async c => {
  try {
    const id = c.req.param('id')
    const existing = await c.env.DB.prepare(
      'SELECT id, status FROM newsletter_drafts WHERE id = ?'
    ).bind(id).first()
    if (!existing) return c.json({ error: 'Not found' }, 404)
    if (existing.status === 'sent') return c.json({ error: 'Cannot delete a sent newsletter' }, 400)
    await c.env.DB.prepare('DELETE FROM newsletter_drafts WHERE id = ?').bind(id).run()
    return c.json({ success: true })
  } catch (e) {
    console.error('[Newsletter] delete error:', e)
    return c.json({ error: e.message }, 500)
  }
})

/**
 * POST /admin/newsletters/:id/send
 * Sends a saved newsletter immediately to all opted-in recipients.
 * Marks the draft as 'sent' on success.
 */
app.post('/admin/newsletters/:id/send', requireAdmin, async c => {
  try {
    const id = c.req.param('id')
    const draft = await c.env.DB.prepare(
      'SELECT * FROM newsletter_drafts WHERE id = ?'
    ).bind(id).first()
    if (!draft) return c.json({ error: 'Not found' }, 404)
    if (draft.status === 'sent') return c.json({ error: 'This newsletter has already been sent' }, 400)
    if (!draft.subject?.trim() || !draft.html?.trim()) {
      return c.json({ error: 'Draft has no subject or body' }, 400)
    }
    const result = await sendNewsletterCampaign(c.env, draft.subject, draft.html, Number(id))
    return c.json(result)
  } catch (e) {
    console.error('[Newsletter] send-draft error:', e)
    return c.json({ error: e.message }, 500)
  }
})

/**
 * POST /admin/newsletter/test-send
 * Sends a single test copy of the supplied subject/body to one address (no draft,
 * no recipient list, no unsubscribe token). Uses the same wrap + send pipeline as the
 * real campaign so the test reflects exactly what subscribers would receive.
 */
app.post('/admin/newsletter/test-send', requireAdmin, async c => {
  try {
    const body = await c.req.json().catch(() => ({}))
    const subject = (body.subject || '').trim()
    const html = (body.html || '').trim()
    const to = (body.to || '').trim().toLowerCase()

    if (!subject || !html) {
      return c.json({ error: 'A subject and body are required for a test send.' }, 400)
    }
    if (!to || !EMAIL_RE.test(to)) {
      return c.json({ error: 'A valid test recipient email is required.' }, 400)
    }

    const plainText = htmlToPlainText(html)
    const replyTo = c.env.MAILERSEND_REPLY_TO || c.env.MAILERSEND_FROM_EMAIL || 'hello@dicebastion.com'
    // Test sends are not tied to a subscriber, so use a generic (non-functional) unsubscribe link.
    const unsubscribeUrl = 'https://dicebastion.com/unsubscribe'
    const testBanner = '<div style="background:#fef3c7;color:#92400e;padding:8px 12px;border-radius:6px;font-size:13px;line-height:1.4;margin-bottom:16px;text-align:center;font-family:Arial,Helvetica,sans-serif;">TEST SEND &mdash; this is a preview copy and was not sent to subscribers.</div>'
    const fullHtml = wrapNewsletterHtml(testBanner + html, subject, unsubscribeUrl)

    const result = await sendEmail(c.env, {
      to,
      subject: `[TEST] ${subject}`,
      html: fullHtml,
      text: plainText,
      replyTo,
      emailType: 'newsletter',
      metadata: JSON.stringify({ campaign: 'newsletter-test', to })
    })

    if (result.success || result.skipped) {
      return c.json({ success: true, to, skipped: !!result.skipped })
    }
    return c.json({ error: result.error || 'Send failed' }, 500)
  } catch (e) {
    console.error('[Newsletter] test-send error:', e)
    return c.json({ error: e.message }, 500)
  }
})

// ============================================================================
// PUBLIC: Newsletter unsubscribe via magic link (no login required)
// ============================================================================

/**
 * GET /unsubscribe?token=<token>
 * Public endpoint — no auth required.
 * Validates the single-use token, removes marketing consent, returns JSON.
 * The dicebastion.com/unsubscribe Hugo page calls this and renders the result.
 */
async function handleUnsubscribe(c) {
  const token = c.req.query('token')

  if (!token) {
    return c.json({ success: false, error: 'missing_token' }, 400)
  }

  try {
    const row = await c.env.DB.prepare(`
      SELECT t.id, t.user_id, t.used, t.expires_at
      FROM newsletter_unsub_tokens t
      WHERE t.token = ?
    `).bind(token).first()

    if (!row) {
      return c.json({ success: false, error: 'invalid_token' }, 404)
    }

    if (row.used) {
      // Idempotent — already unsubscribed
      return c.json({ success: true, already: true })
    }

    const now = new Date().toISOString()
    if (row.expires_at < now) {
      return c.json({ success: false, error: 'expired_token' }, 410)
    }

    // Remove marketing consent
    await c.env.DB.prepare(`
      UPDATE email_preferences
      SET marketing_emails = 0, consent_given = 0, last_updated = ?
      WHERE user_id = ?
    `).bind(now, row.user_id).run()

    // Mark token used (single-use)
    await c.env.DB.prepare(`
      UPDATE newsletter_unsub_tokens SET used = 1 WHERE id = ?
    `).bind(row.id).run()

    return c.json({ success: true })
  } catch (e) {
    console.error('[Unsubscribe] error:', e)
    return c.json({ success: false, error: 'server_error' }, 500)
  }
}
app.get('/unsubscribe', handleUnsubscribe)
app.get('/unsubscribe/', handleUnsubscribe)

// ============================================================================
// PUBLIC: Support contact form
// ============================================================================

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

app.post('/support/contact', async (c) => {
  try {
    const ip = c.req.header('CF-Connecting-IP')
    if (!checkRateLimit(ip, supportContactRateLimits, 3, 1)) {
      return c.json({
        error: 'rate_limit_exceeded',
        message: 'Too many messages sent. Please wait a minute and try again.'
      }, 429)
    }

    const body = await c.req.json()
    if (body.website) return c.json({ ok: true })

    const trimmedName = clampStr(body.name, 200)
    const trimmedEmail = clampStr(body.email, 320).toLowerCase()
    const trimmedMessage = clampStr(body.message, 5000)
    const trimmedCategory = clampStr(body.category || 'general', 50)
    const turnstileToken = body.turnstileToken

    if (!trimmedName) return c.json({ error: 'name_required', message: 'Please enter your name.' }, 400)
    if (!trimmedEmail || !EMAIL_RE.test(trimmedEmail)) {
      return c.json({ error: 'invalid_email', message: 'Please enter a valid email address.' }, 400)
    }
    if (trimmedMessage.length < 10) {
      return c.json({ error: 'message_too_short', message: 'Please enter a message of at least 10 characters.' }, 400)
    }

    const isPlaymatCommission = trimmedCategory === 'custom_playmat'
    let mailAttachments = null
    if (isPlaymatCommission && Array.isArray(body.attachments) && body.attachments.length) {
      const parsed = parsePlaymatAttachments(body.attachments)
      if (parsed.error) {
        return c.json({ error: parsed.error, message: parsed.message }, 400)
      }
      mailAttachments = parsed.attachments
    }

    const tsOk = await verifyTurnstile(c.env, turnstileToken, ip, false, c)
    if (!tsOk) {
      return c.json({ error: 'turnstile_failed', message: 'Security check failed. Please refresh and try again.' }, 403)
    }

    const supportTo = isPlaymatCommission
      ? (c.env.PLAYMAT_COMMISSION_EMAIL || 'caleb@dicebastion.com')
      : (c.env.SUPPORT_CONTACT_EMAIL || 'contact@dicebastion.com')
    const categoryLabels = {
      general: 'General enquiry',
      membership: 'Membership',
      events: 'Events',
      bookings: 'Table bookings',
      website: 'Website / technical issue',
      custom_playmat: 'Custom playmat commission',
      other: 'Other'
    }
    const categoryLabel = categoryLabels[trimmedCategory] || categoryLabels.general
    const submittedAt = new Date().toLocaleString('en-GB', { timeZone: 'Europe/Gibraltar' })
    const subject = isPlaymatCommission
      ? `[Custom playmat] ${trimmedName}`
      : `[Dice Bastion Support] ${categoryLabel} - ${trimmedName}`
    const introLine = isPlaymatCommission
      ? 'You received a new custom playmat commission request from the shop.'
      : 'You received a new message from the Dice Bastion support form.'
    const attachmentNote = mailAttachments?.length
      ? `<p><strong>Attachments:</strong> ${mailAttachments.length} file${mailAttachments.length === 1 ? '' : 's'} included with this email.</p>`
      : ''
    const html = `
      <!DOCTYPE html>
      <html>
      <head><meta charset="UTF-8"></head>
      <body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;line-height:1.6;color:#333;max-width:600px;margin:0 auto;padding:20px;">
        <div style="background:linear-gradient(135deg,#b2c6df 0%,#5374a5 100%);color:white;padding:24px 20px;text-align:center;border-radius:8px 8px 0 0;">
          <h1 style="margin:0;font-size:1.4rem;">${isPlaymatCommission ? 'New playmat commission' : 'New support message'}</h1>
        </div>
        <div style="background:#ffffff;padding:24px;border:1px solid #e5e7eb;border-top:none;">
          <p>${introLine}</p>
          <div style="background:#e0f2fe;border-left:4px solid #0284c7;padding:15px;margin:16px 0;">
            <p style="margin:0 0 8px;"><strong>From:</strong> ${escapeHtml(trimmedName)} &lt;${escapeHtml(trimmedEmail)}&gt;</p>
            <p style="margin:0 0 8px;"><strong>Category:</strong> ${escapeHtml(categoryLabel)}</p>
            <p style="margin:0;"><strong>Submitted:</strong> ${escapeHtml(submittedAt)} (Gibraltar time)</p>
          </div>
          <p><strong>Message:</strong></p>
          <p style="white-space:pre-wrap;">${escapeHtml(trimmedMessage)}</p>
          ${attachmentNote}
          <p style="color:#666;font-size:0.9rem;">Reply directly to this email to respond to the sender.</p>
        </div>
      </body>
      </html>
    `.trim()
    const text = [
      isPlaymatCommission
        ? 'New custom playmat commission from shop.dicebastion.com'
        : 'New support message from dicebastion.com/support',
      '',
      `From: ${trimmedName} <${trimmedEmail}>`,
      `Category: ${categoryLabel}`,
      `Submitted: ${submittedAt} (Gibraltar time)`,
      '',
      'Message:',
      trimmedMessage,
      ...(mailAttachments?.length
        ? ['', `Attachments: ${mailAttachments.map((a) => a.filename).join(', ')}`]
        : [])
    ].join('\n')

    const sent = await sendEmail(c.env, {
      to: supportTo,
      subject,
      html,
      text,
      attachments: mailAttachments,
      replyTo: { email: trimmedEmail, name: trimmedName },
      emailType: isPlaymatCommission ? 'playmat_commission' : 'support_contact',
      metadata: {
        category: trimmedCategory,
        senderEmail: trimmedEmail,
        attachmentCount: mailAttachments?.length || 0
      }
    })
    if (!sent?.success) {
      return c.json({
        error: 'send_failed',
        message: 'Could not send your message. Please try again later.'
      }, 502)
    }

    return c.json({ ok: true })
  } catch (e) {
    console.error('[support/contact] error:', e)
    return c.json({ error: 'internal_error', message: 'Something went wrong. Please try again.' }, 500)
  }
})

app.post('/events/register', async (c) => {
  try {
    const ip = c.req.header('CF-Connecting-IP')
    if (!checkRateLimit(ip, eventRegistrationRateLimits, 3, 5)) {
      return c.json({
        error: 'rate_limit_exceeded',
        message: 'Too many submissions. Please wait a few minutes and try again.'
      }, 429)
    }

    const body = await c.req.json()
    if (body.website) return c.json({ ok: true })

    const trimmedName = clampStr(body.name, 200)
    const trimmedEmail = clampStr(body.email, 320).toLowerCase()
    const trimmedPhone = clampStr(body.phone, 40)
    const trimmedEventType = clampStr(body.eventType, 20)
    const trimmedDetails = clampStr(body.eventDetails, 8000)
    const turnstileToken = body.turnstileToken

    if (!trimmedName) {
      return c.json({ error: 'name_required', message: 'Please enter your name.' }, 400)
    }
    if (!trimmedEmail || !EMAIL_RE.test(trimmedEmail)) {
      return c.json({ error: 'invalid_email', message: 'Please enter a valid email address.' }, 400)
    }
    if (!trimmedPhone || trimmedPhone.replace(/\D/g, '').length < 6) {
      return c.json({ error: 'invalid_phone', message: 'Please enter a valid phone number.' }, 400)
    }

    const eventTypeLabels = {
      member: 'Members Event',
      private: 'Private Event',
      public: 'Public Event'
    }
    const eventTypeLabel = eventTypeLabels[trimmedEventType]
    if (!eventTypeLabel) {
      return c.json({ error: 'invalid_event_type', message: 'Please select an event type.' }, 400)
    }

    // Cloudflare Turnstile check disabled on event registration (was failing) — uncomment to re-enable:
    // const tsOk = await verifyTurnstile(c.env, turnstileToken, ip, false, c)
    // if (!tsOk) {
    //   return c.json({
    //     error: 'turnstile_failed',
    //     message: 'Security check failed. Please refresh and try again.'
    //   }, 403)
    // }

    const eventsTo = c.env.EVENT_REGISTRATION_EMAIL || 'admin@dicebastion.com'
    const submittedAt = new Date().toLocaleString('en-GB', { timeZone: 'Europe/Gibraltar' })
    const subject = `[GWC Event Registration] ${eventTypeLabel} — ${trimmedName}`
    const html = `
      <!DOCTYPE html>
      <html>
      <head><meta charset="UTF-8"></head>
      <body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;line-height:1.6;color:#333;max-width:600px;margin:0 auto;padding:20px;">
        <div style="background:linear-gradient(135deg,#b2c6df 0%,#5374a5 100%);color:white;padding:24px 20px;text-align:center;border-radius:8px 8px 0 0;">
          <h1 style="margin:0;font-size:1.4rem;">New event registration</h1>
        </div>
        <div style="background:#ffffff;padding:24px;border:1px solid #e5e7eb;border-top:none;">
          <p>A member has submitted an event registration from the events policy page.</p>
          <div style="background:#e0f2fe;border-left:4px solid #0284c7;padding:15px;margin:16px 0;">
            <p style="margin:0 0 8px;"><strong>Name:</strong> ${escapeHtml(trimmedName)}</p>
            <p style="margin:0 0 8px;"><strong>Email:</strong> ${escapeHtml(trimmedEmail)}</p>
            <p style="margin:0 0 8px;"><strong>Phone:</strong> ${escapeHtml(trimmedPhone)}</p>
            <p style="margin:0 0 8px;"><strong>Event type:</strong> ${escapeHtml(eventTypeLabel)}</p>
            <p style="margin:0;"><strong>Submitted:</strong> ${escapeHtml(submittedAt)} (Gibraltar time)</p>
          </div>
          <p><strong>Event details:</strong></p>
          <p style="white-space:pre-wrap;">${escapeHtml(trimmedDetails)}</p>
          <p style="color:#666;font-size:0.9rem;">Reply directly to this email to respond to the organiser.</p>
        </div>
      </body>
      </html>
    `.trim()
    const text = [
      'New event registration from dicebastion.com/events-policy',
      '',
      `Name: ${trimmedName}`,
      `Email: ${trimmedEmail}`,
      `Phone: ${trimmedPhone}`,
      `Event type: ${eventTypeLabel}`,
      `Submitted: ${submittedAt} (Gibraltar time)`,
      '',
      'Event details:',
      trimmedDetails
    ].join('\n')

    const sent = await sendEmail(c.env, {
      to: eventsTo,
      subject,
      html,
      text,
      replyTo: { email: trimmedEmail, name: trimmedName },
      emailType: 'event_registration',
      metadata: { eventType: trimmedEventType, senderEmail: trimmedEmail }
    })
    if (!sent?.success) {
      return c.json({
        error: 'send_failed',
        message: 'Could not send your registration. Please try again later.'
      }, 502)
    }

    return c.json({ ok: true })
  } catch (e) {
    console.error('[events/register] error:', e)
    return c.json({ error: 'internal_error', message: 'Something went wrong. Please try again.' }, 500)
  }
})

// PUBLIC: Newsletter subscribe
// ============================================================================

/**
 * POST /newsletter/subscribe
 * Public endpoint — handles four cases:
 *  1. X-Session-Token present + already subscribed  → { status: 'already_subscribed' }
 *  2. X-Session-Token present + not yet subscribed  → opt in, { status: 'subscribed' }
 *  3. No token, email matches an existing account   → { status: 'registered_user' }
 *  4. No token, brand-new email                     → create identity + opt in, { status: 'subscribed', new_account: true }
 *
 * Body (unauthenticated): { email: string, name?: string, consent: true }
 */
app.post('/newsletter/subscribe', async c => {
  try {
    const sessionToken = c.req.header('X-Session-Token')
    const now = new Date().toISOString()

    // ── Case 1 & 2: Logged-in user ────────────────────────────────────────
    if (sessionToken) {
      const session = await c.env.DB.prepare(`
        SELECT us.user_id FROM user_sessions us
        WHERE us.session_token = ? AND us.expires_at > datetime('now')
      `).bind(sessionToken).first()

      if (!session) return c.json({ error: 'invalid_session' }, 401)

      const prefs = await c.env.DB.prepare(
        'SELECT marketing_emails FROM email_preferences WHERE user_id = ?'
      ).bind(session.user_id).first()

      if (prefs && prefs.marketing_emails === 1) {
        return c.json({ status: 'already_subscribed' })
      }

      await c.env.DB.prepare(`
        INSERT INTO email_preferences (user_id, marketing_emails, consent_given, consent_date, last_updated)
        VALUES (?, 1, 1, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
          marketing_emails = 1,
          consent_given = 1,
          consent_date = COALESCE(consent_date, excluded.consent_date),
          last_updated = excluded.last_updated
      `).bind(session.user_id, now, now).run()

      // Newly subscribed: send the configured welcome email (best-effort, never blocks)
      const userRow = await c.env.DB.prepare('SELECT email FROM users WHERE user_id = ?').bind(session.user_id).first()
      if (userRow && userRow.email) {
        const welcome = sendWelcomeEmail(c.env, session.user_id, userRow.email)
        try { c.executionCtx.waitUntil(welcome) } catch (_) { await welcome }
      }

      return c.json({ status: 'subscribed' })
    }

    // ── Case 3 & 4: Unauthenticated ───────────────────────────────────────
    const body = await c.req.json()
    const { email, name, consent } = body

    if (!email) return c.json({ error: 'email_required' }, 400)
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return c.json({ error: 'invalid_email' }, 400)
    if (!consent) return c.json({ error: 'consent_required' }, 400)

    // Check if this email already has a registered account
    const existingUser = await c.env.DB.prepare(
      'SELECT user_id FROM users WHERE LOWER(email) = LOWER(?)'
    ).bind(email).first()

    if (existingUser) {
      // Case 3: Don't reveal subscription status — just tell them to log in
      return c.json({ status: 'registered_user' })
    }

    // Case 4: New subscriber — create minimal identity and opt in
    const ident = await getOrCreateIdentity(c.env.DB, email, name ? name.trim().substring(0, 200) : null)
    if (!ident || !ident.id) {
      return c.json({ error: 'identity_error' }, 500)
    }

    await c.env.DB.prepare(`
      INSERT INTO email_preferences (user_id, marketing_emails, consent_given, consent_date, last_updated)
      VALUES (?, 1, 1, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        marketing_emails = 1,
        consent_given = 1,
        consent_date = COALESCE(consent_date, excluded.consent_date),
        last_updated = excluded.last_updated
    `).bind(ident.id, now, now).run()

    // New subscriber: send the configured welcome email (best-effort, never blocks)
    const welcome = sendWelcomeEmail(c.env, ident.id, email)
    try { c.executionCtx.waitUntil(welcome) } catch (_) { await welcome }

    return c.json({ status: 'subscribed', new_account: true })
  } catch (e) {
    console.error('[Newsletter Subscribe] error:', e)
    return c.json({ error: 'server_error' }, 500)
  }
})

/**
 * POST /admin/newsletter/send
 * Body: { subject: string, html: string }
 * Sends newsletter to all opted-in marketing recipients
 */
app.post('/admin/newsletter/send', requireAdmin, async c => {
  try {
    const { subject, html } = await c.req.json()
    if (!subject?.trim() || !html?.trim()) {
      return c.json({ error: 'subject and html are required' }, 400)
    }
    const result = await sendNewsletterCampaign(c.env, subject, html)
    return c.json(result)
  } catch (e) {
    console.error('[Newsletter] send error:', e)
    return c.json({ error: e.message }, 500)
  }
})

// ============================================================================
// CRON JOB: Scheduled newsletter dispatch
// ============================================================================

/**
 * Queries newsletter_drafts for any rows with status='scheduled' whose
 * scheduled_for timestamp is now or in the past, then sends each one.
 */
async function processScheduledNewsletters(env) {
  const jobName = 'scheduled_newsletters'
  const startedAt = new Date().toISOString()
  console.log(`[CRON] Starting ${jobName} at ${startedAt}`)

  let processed = 0
  let succeeded = 0
  let failed = 0

  try {
    await ensureNewsletterSchema(env.DB)
    // Widen window to 72 hours — anything within that range can be handed to
    // MailerSend's native send_at scheduling for precise delivery time.
    // Newsletters further than 72 h away are skipped until the cron run that
    // falls within the window (typically the day before).
    const { results: due } = await env.DB.prepare(`
      SELECT * FROM newsletter_drafts
      WHERE status = 'scheduled'
        AND scheduled_for <= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+72 hours')
    `).all()

    if (!due || due.length === 0) {
      console.log('[CRON] No scheduled newsletters within 72h window')
      await logCronJob(env.DB, jobName, 'completed', {
        started_at: startedAt,
        records_processed: 0,
        records_succeeded: 0,
        records_failed: 0
      })
      return
    }

    const nowMs = Date.now()

    for (const draft of due) {
      processed++
      try {
        // If the scheduled time is still in the future, pass it as a Unix
        // timestamp so MailerSend delivers at the exact minute rather than
        // immediately. If it's already past due, send immediately (sendAt=null).
        const scheduledMs = new Date(draft.scheduled_for).getTime()
        const sendAt = scheduledMs > nowMs ? Math.floor(scheduledMs / 1000) : null
        if (sendAt) {
          console.log(`[CRON] Scheduling newsletter id=${draft.id} via MailerSend at ${draft.scheduled_for}`)
        } else {
          console.log(`[CRON] Sending overdue newsletter id=${draft.id} immediately`)
        }
        await sendNewsletterCampaign(env, draft.subject, draft.html, draft.id, sendAt)
        succeeded++
      } catch (e) {
        failed++
        console.error(`[CRON] Failed to send newsletter id=${draft.id}:`, e)
        await env.DB.prepare(
          `UPDATE newsletter_drafts SET status = 'failed', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`
        ).bind(draft.id).run().catch(() => {})
      }
    }

    await logCronJob(env.DB, jobName, failed > 0 ? 'partial' : 'completed', {
      started_at: startedAt,
      records_processed: processed,
      records_succeeded: succeeded,
      records_failed: failed
    })
  } catch (e) {
    console.error(`[CRON] ${jobName} error:`, e)
    await logCronJob(env.DB, jobName, 'failed', {
      started_at: startedAt,
      records_processed: processed,
      records_succeeded: succeeded,
      records_failed: failed,
      extra: { error: e.message }
    }).catch(() => {})
    throw e
  }
}

// ============================================================================
// CRON JOB: Daily SEO freshness – IndexNow push + best-effort Indexing API
// ============================================================================

/**
 * Re-pushes recently-changed event + product URLs so freshness signals keep flowing
 * even if a publish-time push was missed.
 * Primary: IndexNow (Bing/Yandex/Seznam/Naver — real-time). Google discovers via the
 * accurate-lastmod sitemaps + Search Console; the Indexing API is attempted best-effort
 * only (it officially supports JobPosting / BroadcastEvent, so Google may ignore it).
 * Sunday = full active sweep; other days = last 48h delta. ~200 URL/day budget, events first.
 * Cron schedule: worker wrangler.toml [triggers] crons (daily 02:00 UTC).
 */
async function processSeoFreshness(env) {
  const jobName = 'seo_freshness'
  const startedAt = new Date().toISOString()
  console.log(`[CRON] Starting ${jobName} at ${startedAt}`)

  let processed = 0
  let succeeded = 0
  let failed = 0
  let prodProcessed = 0
  let prodSucceeded = 0
  let prodFailed = 0
  let catProcessed = 0
  let catSucceeded = 0
  let catFailed = 0

  try {
    const dayOfWeek = new Date().getUTCDay()

    // --- Events: Sunday = all active; else last 48h ---
    let events
    if (dayOfWeek === 0) {
      const { results } = await env.DB.prepare(`
        SELECT slug FROM events
        WHERE is_active = 1
          AND slug IS NOT NULL AND TRIM(slug) != ''
          AND (event_datetime >= datetime('now') OR is_recurring = 1)
      `).all()
      events = results || []
      console.log(`[SEO] Sunday full sweep: ${events.length} active events`)
    } else {
      const { results } = await env.DB.prepare(`
        SELECT slug FROM events
        WHERE is_active = 1
          AND slug IS NOT NULL AND TRIM(slug) != ''
          AND (event_datetime >= datetime('now') OR is_recurring = 1)
          AND updated_at >= datetime('now', '-48 hours')
      `).all()
      events = results || []
      console.log(`[SEO] Daily delta: ${events.length} recently updated events`)
    }

    const eventCap = 100
    const eventBatch = events.slice(0, eventCap)
    const eventUrls = eventBatch.map(e => `https://dicebastion.com/events/${encodeURIComponent(e.slug)}`)
    processed = eventBatch.length

    // --- Shop products: remaining budget toward ~200/day total with events ---
    const shopBudget = Math.max(0, 200 - eventBatch.length)
    let products = []
    if (shopBudget > 0) {
      await ensureCardProductSchema(env.DB)
      const since = dayOfWeek === 0 ? null : "AND updated_at >= datetime('now', '-48 hours')"
      const { results } = await env.DB.prepare(`
        SELECT slug, category FROM products
        WHERE is_active = 1 AND IFNULL(is_card, 0) = 0
          AND COALESCE(catalog_status, 'listed') != 'archived'
          AND slug IS NOT NULL AND TRIM(slug) != ''
          ${since || ''}
        ORDER BY updated_at DESC
      `).all()
      products = (results || []).filter((p) => !isDrinksProduct(p)).slice(0, shopBudget)
      console.log(`[SEO] Shop products to notify: ${products.length} (budget ${shopBudget})`)
    }
    const productUrls = products.map(p => getShopProductUrl(p.slug)).filter(Boolean)
    prodProcessed = products.length

    const categoryBudget = Math.max(0, shopBudget - products.length)
    let categoryNames = []
    if (categoryBudget > 0) {
      const since = dayOfWeek === 0 ? null : "AND updated_at >= datetime('now', '-48 hours')"
      const { results } = await env.DB.prepare(`
        SELECT category FROM products
        WHERE is_active = 1
          AND IFNULL(is_card, 0) = 0
          AND COALESCE(catalog_status, 'listed') != 'archived'
          AND COALESCE(show_in_shop, 1) = 1
          ${since || ''}
        ORDER BY updated_at DESC
      `).all()
      categoryNames = [...new Set(
        (results || []).flatMap(row => parseProductCategories(row.category))
      )].filter((name) => !isDrinksCategoryName(name)).slice(0, categoryBudget)
      console.log(`[SEO] Shop categories to notify: ${categoryNames.length} (budget ${categoryBudget})`)
    }
    const categoryUrls = categoryNames.map(getShopCategoryUrl).filter(Boolean)
    catProcessed = categoryUrls.length

    // 1. IndexNow — real-time push to Bing/Yandex/Seznam/Naver (replaces the
    //    deprecated Google sitemap-ping endpoint, which now 404s and does nothing).
    //    Google itself discovers via the accurate-lastmod sitemaps + Search Console.
    const indexNowEvents = eventUrls.length ? await submitToIndexNow(env, eventUrls) : { ok: true, results: [] }
    const indexNowProducts = productUrls.length ? await submitToIndexNow(env, productUrls) : { ok: true, results: [] }
    const indexNowCategories = categoryUrls.length ? await submitToIndexNow(env, categoryUrls) : { ok: true, results: [] }
    if (indexNowEvents.ok) succeeded = eventBatch.length; else failed = eventBatch.length
    if (indexNowProducts.ok) prodSucceeded = products.length; else prodFailed = products.length
    if (indexNowCategories.ok) catSucceeded = categoryUrls.length; else catFailed = categoryUrls.length

    // 2. Google Indexing API (best-effort only — officially supports JobPosting /
    //    BroadcastEvent, so Google may ignore these; we still attempt it when configured).
    let googleAttempted = 0
    if (env.GOOGLE_SA_KEY) {
      for (const url of [...eventUrls, ...productUrls, ...categoryUrls]) {
        try {
          await notifyGoogleIndexing(env, url, 'URL_UPDATED')
          googleAttempted++
        } catch (err) {
          console.error(`[SEO] Google index notify error for ${url}:`, err)
        }
      }
    }

    const totalProcessed = processed + prodProcessed + catProcessed
    const totalSucceeded = succeeded + prodSucceeded + catSucceeded
    const totalFailed = failed + prodFailed + catFailed

    await logCronJob(env.DB, jobName, totalFailed === 0 ? 'completed' : 'partial', {
      started_at: startedAt,
      records_processed: totalProcessed,
      records_succeeded: totalSucceeded,
      records_failed: totalFailed,
      extra: {
        day: dayOfWeek === 0 ? 'sunday_sweep' : 'daily_delta',
        mechanism: 'indexnow_primary',
        events: { processed, indexnow_ok: indexNowEvents.ok },
        products: { processed: prodProcessed, indexnow_ok: indexNowProducts.ok },
        categories: { processed: catProcessed, indexnow_ok: indexNowCategories.ok },
        google_indexing_attempts: googleAttempted
      }
    })
  } catch (err) {
    console.error(`[CRON] ${jobName} FAILED:`, err)
    await logCronJob(env.DB, jobName, 'failed', {
      started_at: startedAt,
      records_processed: processed + prodProcessed + catProcessed,
      records_succeeded: succeeded + prodSucceeded + catSucceeded,
      records_failed: failed + prodFailed + catFailed,
      error_message: err.message
    })
    throw err
  }
}

// ============================================================================
// HELPER FUNCTIONS FOR CRON JOBS
// ============================================================================

/**
 * Log cron job execution to database
 */
async function logCronJob(db, jobName, status, details = {}) {
  try {
    const completedAt = status !== 'running' ? new Date().toISOString() : null
    
    await db.prepare(`
      INSERT INTO cron_job_log (
        job_name, started_at, completed_at, status,
        records_processed, records_succeeded, records_failed,
        error_message, details
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      jobName,
      details.started_at || new Date().toISOString(),
      completedAt,
      status,
      details.records_processed || 0,
      details.records_succeeded || 0,
      details.records_failed || 0,
      details.error_message || null,
      details.extra ? JSON.stringify(details.extra) : null
    ).run()
  } catch (err) {
    console.error(`[logCronJob] Failed to log ${jobName}:`, err)
  }
}

// ============================================================================
// CRON JOB: Auto-renewal processing
// ============================================================================

/**
 * Process auto-renewals and membership warnings
 * This function handles:
 * 1. Sending renewal warnings (3 days before)
 * 2. Processing renewals for expiring memberships
 * 3. Marking expired memberships
 */
async function processAutoRenewals(env) {
  const jobName = 'auto_renewals'
  const startedAt = new Date().toISOString()
  
  console.log(`[CRON] Starting ${jobName} at ${startedAt}`)
  
  let processed = 0
  let succeeded = 0
  let failed = 0
  let warningsSent = 0
  let expired = 0
  const errors = []
  
  try {
    const now = new Date()
    const today = toIso(now)
    
    // Calculate dates for warnings (3 days from now)
    const warningDate = new Date(now.getTime() + (3 * 24 * 60 * 60 * 1000))
    const warningDateStr = toIso(warningDate)
    
    // Grace period: allow renewals for memberships that expired in the last 3 days.
    // The cron runs once per day and will attempt up to 3 times, so the grace window
    // must be at least 3 days to match the renewal_attempts < 3 cap.
    const gracePeriodStart = new Date(now.getTime() - (3 * 24 * 60 * 60 * 1000))
    const gracePeriodStartStr = toIso(gracePeriodStart)
    
    // ========================================================================
    // STEP 0a: Send free trial ending reminder emails (2 days before charge)
    // ========================================================================
    console.log(`[CRON] Step 0a: Checking for free trials needing ending reminders...`)
    let trialRemindersSent = 0

    try {
      const trialReminderDate = new Date(now.getTime() + (2 * 24 * 60 * 60 * 1000))
      const trialReminderDateStr = toIso(trialReminderDate)

      const trialReminders = await env.DB.prepare(`
        SELECT
          m.id, m.user_id, m.plan, m.end_date, m.trial_end_date, m.payment_instrument_id,
          u.email, u.name
        FROM memberships m
        JOIN users u ON m.user_id = u.user_id
        WHERE m.is_free_trial = 1
          AND m.status = 'active'
          AND (m.trial_reminder_sent = 0 OR m.trial_reminder_sent IS NULL)
          AND DATE(m.trial_end_date) <= DATE(?)
          AND DATE(m.trial_end_date) >= DATE(?)
      `).bind(trialReminderDateStr, today).all()

      console.log(`[CRON] Found ${trialReminders.results?.length || 0} free trials needing reminders`)

      for (const trial of (trialReminders.results || [])) {
        try {
          const instrument = await getActivePaymentInstrument(env.DB, trial.user_id)
          const svc = await getServiceForPlan(env.DB, trial.plan)
          const daysUntil = Math.max(1, Math.round((new Date(trial.trial_end_date) - now) / (24 * 60 * 60 * 1000)))
          const trialForEmail = {
            ...trial,
            amount: svc ? svc.amount : null,
            currency: svc ? (svc.currency || 'GBP') : 'GBP',
            payment_instrument_last_4: instrument?.last_4 || null
          }
          const emailContent = getFreeTrialEndingEmail(trialForEmail, trial, daysUntil)
          await sendEmail(env, {
            to: trial.email,
            ...emailContent,
            emailType: 'free_trial_ending_reminder',
            relatedId: trial.id,
            relatedType: 'membership',
            metadata: { plan: trial.plan, days_until_charge: daysUntil }
          })
          await env.DB.prepare('UPDATE memberships SET trial_reminder_sent = 1 WHERE id = ?').bind(trial.id).run()
          trialRemindersSent++
          console.log(`[CRON] Trial reminder sent for membership ${trial.id} (${trial.email})`)
        } catch (err) {
          console.error(`[CRON] Failed to send trial reminder for membership ${trial.id}:`, err)
          errors.push({ membership_id: trial.id, email: trial.email, action: 'trial_reminder', error: err.message })
        }
      }
    } catch (err) {
      console.error('[CRON] Step 0a (trial reminders) failed:', err)
      errors.push({ action: 'trial_reminders_batch', error: err.message })
    }

    // ========================================================================
    // STEP 0b: Process free trial end charges
    // ========================================================================
    console.log(`[CRON] Step 0b: Checking for free trials to charge...`)
    let trialChargesProcessed = 0
    let trialChargesSucceeded = 0
    let trialChargesFailed = 0

    try {
      const trialCharges = await env.DB.prepare(`
        SELECT
          m.id, m.user_id, m.plan, m.end_date, m.trial_end_date,
          m.renewal_attempts, m.amount,
          u.email, u.name
        FROM memberships m
        JOIN users u ON m.user_id = u.user_id
        WHERE m.is_free_trial = 1
          AND m.status = 'active'
          AND m.auto_renew = 1
          AND DATE(m.trial_end_date) <= DATE(?)
          AND DATE(m.trial_end_date) >= DATE(?)
          AND (m.renewal_attempts < 3 OR m.renewal_attempts IS NULL)
      `).bind(today, gracePeriodStartStr).all()

      trialChargesProcessed = trialCharges.results?.length || 0
      console.log(`[CRON] Found ${trialChargesProcessed} free trials to charge`)

      for (const trial of (trialCharges.results || [])) {
        try {
          // User may have paid manually after a failed trial charge — don't charge again.
          const currentActive = await getActiveMembership(env.DB, trial.user_id)
          if (currentActive && currentActive.id !== trial.id) {
            console.log(`[CRON] Skipping trial charge for membership ${trial.id} — user ${trial.user_id} has active membership ${currentActive.id}`)
            await clearFreeTrialChargeScheduling(env.DB, { userId: trial.user_id, activeMembershipId: currentActive.id })
            continue
          }

          const paidSinceTrial = await env.DB.prepare(`
            SELECT 1 FROM transactions
            WHERE user_id = ?
              AND payment_status = 'PAID'
              AND transaction_type IN ('membership', 'membership_charge', 'renewal')
              AND datetime(created_at) >= datetime(?)
            LIMIT 1
          `).bind(trial.user_id, trial.trial_end_date).first()
          if (paidSinceTrial) {
            console.log(`[CRON] Skipping trial charge for membership ${trial.id} — user ${trial.user_id} already paid since trial end`)
            await clearFreeTrialChargeScheduling(env.DB, { userId: trial.user_id, activeMembershipId: trial.id })
            continue
          }

          const instrument = await getActivePaymentInstrument(env.DB, trial.user_id)
          if (!instrument) {
            await env.DB.prepare('UPDATE memberships SET renewal_failed_at = ?, renewal_attempts = COALESCE(renewal_attempts, 0) + 1 WHERE id = ?')
              .bind(toIso(now), trial.id).run()
            await env.DB.prepare('INSERT INTO renewal_log (membership_id, attempt_date, status, error_message) VALUES (?, ?, ?, ?)')
              .bind(trial.id, toIso(now), 'failed', 'No active payment instrument for trial charge').run()
            trialChargesFailed++
            continue
          }

          const svc = await getServiceForPlan(env.DB, trial.plan)
          if (!svc) {
            console.error(`[CRON] Plan not found for trial membership ${trial.id}`)
            trialChargesFailed++
            continue
          }

          const amount = Number(svc.amount)
          const currency = svc.currency || env.CURRENCY || 'GBP'
          const orderRef = `TRIAL-CHARGE-${trial.id}-${crypto.randomUUID()}`

          let payment
          try {
            payment = await chargePaymentInstrument(
              env, trial.user_id, instrument.instrument_id,
              amount, currency, orderRef,
              `Dice Bastion ${trial.plan} membership (post-trial)`
            )
          } catch (e) {
            // Genuine decline → notify + count the attempt. System error → no
            // charge reached the card, so don't email or burn an attempt; retry next run.
            if (isGenuineDecline(e) || isPaymentMethodRejected(e)) {
              await handleRenewalFailure(env.DB, env, trial, instrument, amount, currency, e, orderRef)
              trialChargesFailed++
            } else {
              await handleRenewalSystemError(env.DB, trial, amount, currency, e)
            }
            continue
          }

          if (!payment || !isCheckoutPaid(payment)) {
            const txs = Array.isArray(payment?.transactions) ? payment.transactions : []
            const failedTxs = txs.filter((t) => t?.status === 'FAILED')
            const declineParts = failedTxs.map((t) =>
              [t.result_code ?? t.resultCode, t.response_code ?? t.responseCode, t.error_code ?? t.errorCode, t.error_message ?? t.errorMessage]
                .filter(Boolean).join(': ')
            ).filter(Boolean)
            const statusErr = new Error(
              `Trial charge not successful: ${payment?.status || 'UNKNOWN'}${declineParts.length > 0 ? ` (${declineParts.join('; ')})` : ''}`
            )
            statusErr.status = 402
            statusErr.declineDetails = {
              declineReason: declineParts.join('; ') || null,
              checkoutId: payment?.id || null,
              transactionCodes: txs.map((t) => t.transaction_code).filter(Boolean),
              transactionResults: failedTxs.map((t) => ({
                id: t.id || null,
                status: t.status || null,
                transactionCode: t.transaction_code || null,
                resultCode: t.result_code ?? t.resultCode ?? null,
                responseCode: t.response_code ?? t.responseCode ?? null,
                authCode: t.auth_code ?? t.authCode ?? null,
                errorCode: t.error_code ?? t.errorCode ?? null,
                errorMessage: t.error_message ?? t.errorMessage ?? null
              }))
            }
            await handleRenewalFailure(env.DB, env, trial, instrument, amount, currency, statusErr, orderRef)
            trialChargesFailed++
            continue
          }

          const months = Number(svc.months || 0)
          const trialEndDate = new Date(trial.trial_end_date)
          const newEnd = addMonths(trialEndDate, months)

          await env.DB.prepare(`
            UPDATE memberships
            SET is_free_trial = 0,
                trial_end_date = NULL,
                end_date = ?,
                renewal_failed_at = NULL,
                renewal_attempts = 0,
                renewal_warning_sent = 0,
                trial_reminder_sent = 0
            WHERE id = ?
          `).bind(toIso(newEnd), trial.id).run()

          await env.DB.prepare(`
            INSERT INTO transactions (transaction_type, reference_id, user_id, email, name, order_ref,
                                      payment_id, amount, currency, payment_status)
            VALUES ('membership_charge', ?, ?, ?, ?, ?, ?, ?, ?, 'PAID')
          `).bind(trial.id, trial.user_id, trial.email, trial.name, orderRef, payment.id, String(amount), currency).run()

          await env.DB.prepare('INSERT INTO renewal_log (membership_id, attempt_date, status, payment_id, amount, currency) VALUES (?, ?, ?, ?, ?, ?)')
            .bind(trial.id, toIso(now), 'success', payment.id, String(amount), currency).run()

          try {
            const trialForEmail = { ...trial, amount: String(amount), currency }
            const emailContent = getFreeTrialChargedEmail(trialForEmail, trial, toIso(newEnd))
            await sendEmail(env, {
              to: trial.email,
              ...emailContent,
              emailType: 'free_trial_charged',
              relatedId: trial.id,
              relatedType: 'membership',
              metadata: { plan: trial.plan, new_end_date: toIso(newEnd) }
            })
          } catch (emailErr) {
            console.error(`[CRON] Failed to send trial charged email for membership ${trial.id}:`, emailErr)
          }

          trialChargesSucceeded++
          console.log(`[CRON] Successfully charged trial membership ${trial.id}`)
        } catch (err) {
          trialChargesFailed++
          console.error(`[CRON] Exception processing trial charge for membership ${trial.id}:`, err)
          errors.push({ membership_id: trial.id, email: trial.email, action: 'trial_charge', error: err.message })
        }
      }
    } catch (err) {
      console.error('[CRON] Step 0b (trial charges) failed:', err)
      errors.push({ action: 'trial_charges_batch', error: err.message })
    }

    // ========================================================================
    // STEP 1: Send renewal warnings (3 days before expiry)
    // ========================================================================
    console.log(`[CRON] Step 1: Checking for memberships needing renewal warnings...`)
    
    const warningMemberships = await env.DB.prepare(`
      SELECT 
        m.id,
        m.user_id,
        m.plan,
        m.end_date,
        u.email,
        u.name
      FROM memberships m
      JOIN users u ON m.user_id = u.user_id
      WHERE DATE(m.end_date) <= DATE(?)
        AND DATE(m.end_date) >= DATE(?)
        AND m.auto_renew = 1
        AND m.status = 'active'
        AND (m.is_free_trial = 0 OR m.is_free_trial IS NULL)
        AND (m.renewal_warning_sent = 0 OR m.renewal_warning_sent IS NULL)
    `).bind(warningDateStr, today).all()
    
    console.log(`[CRON] Found ${warningMemberships.results?.length || 0} memberships needing warnings`)
    
    for (const membership of (warningMemberships.results || [])) {
      try {
        // Get payment instrument info for warning email
        const instrument = await getActivePaymentInstrument(env.DB, membership.user_id)
        const membershipWithInstrument = {
          ...membership,
          payment_instrument_last_4: instrument?.last_4 || null
        }
        
        const daysUntil = Math.max(1, Math.round((new Date(membership.end_date) - now) / (24 * 60 * 60 * 1000)))
        const emailContent = getUpcomingRenewalEmail(membershipWithInstrument, membership, daysUntil)
        await sendEmail(env, {
          to: membership.email,
          ...emailContent,
          emailType: 'membership_renewal_reminder',
          relatedId: membership.id,
          relatedType: 'membership',
          metadata: { plan: membership.plan, days_until_renewal: daysUntil }
        })
        
        // Mark warning as sent
        await env.DB.prepare('UPDATE memberships SET renewal_warning_sent = 1 WHERE id = ?')
          .bind(membership.id).run()
        
        warningsSent++
        console.log(`[CRON] Warning sent for membership ${membership.id} (${membership.email})`)
      } catch (err) {
        console.error(`[CRON] Failed to send warning for membership ${membership.id}:`, err)
        errors.push({
          membership_id: membership.id,
          email: membership.email,
          action: 'warning_email',
          error: err.message
        })
      }
    }
    
    // ========================================================================
    // STEP 1b: Send expiry warnings to non-auto-renewing members (3 days notice)
    // ========================================================================
    console.log(`[CRON] Step 1b: Checking for non-auto-renew memberships needing expiry warnings...`)

    const expiryWarningDate = new Date(now.getTime() + (3 * 24 * 60 * 60 * 1000))
    const expiryWarningDateStr = toIso(expiryWarningDate)

    const expiryWarningMemberships = await env.DB.prepare(`
      SELECT 
        m.id,
        m.user_id,
        m.plan,
        m.end_date,
        m.order_ref,
        u.email,
        u.name,
        CASE WHEN sm.id IS NOT NULL THEN 1 ELSE 0 END as is_sponsored
      FROM memberships m
      JOIN users u ON m.user_id = u.user_id
      LEFT JOIN sponsored_memberships sm ON sm.claimed_by_user_id = m.user_id AND sm.status = 'claimed'
      WHERE DATE(m.end_date) <= DATE(?)
        AND DATE(m.end_date) >= DATE(?)
        AND m.auto_renew = 0
        AND m.status = 'active'
        AND (m.renewal_warning_sent = 0 OR m.renewal_warning_sent IS NULL)
    `).bind(expiryWarningDateStr, today).all()

    console.log(`[CRON] Found ${expiryWarningMemberships.results?.length || 0} non-auto-renew memberships needing expiry warnings`)

    for (const membership of (expiryWarningMemberships.results || [])) {
      try {
        const daysLeft = Math.max(0, Math.round((new Date(membership.end_date) - now) / (24 * 60 * 60 * 1000)))
        const emailContent = getMembershipExpiryWarningEmail(membership, membership, daysLeft, !!membership.is_sponsored)
        await sendEmail(env, {
          to: membership.email,
          ...emailContent,
          emailType: 'membership_expiry_warning',
          relatedId: membership.id,
          relatedType: 'membership',
          metadata: { plan: membership.plan, days_until_expiry: daysLeft }
        })

        await env.DB.prepare('UPDATE memberships SET renewal_warning_sent = 1 WHERE id = ?')
          .bind(membership.id).run()

        warningsSent++
        console.log(`[CRON] Expiry warning sent for non-auto-renew membership ${membership.id} (${membership.email})`)
      } catch (err) {
        console.error(`[CRON] Failed to send expiry warning for membership ${membership.id}:`, err)
        errors.push({
          membership_id: membership.id,
          email: membership.email,
          action: 'expiry_warning_email',
          error: err.message
        })
      }
    }

    // ========================================================================
    // STEP 2: Process renewals for memberships expiring today or past-due
    // ========================================================================
    console.log(`[CRON] Step 2: Checking for memberships to renew...`)
      const renewalMemberships = await env.DB.prepare(`
      SELECT 
        m.id,
        m.user_id,
        m.plan,
        m.end_date,
        m.renewal_attempts,
        m.amount,
        u.email,
        u.name
      FROM memberships m
      JOIN users u ON m.user_id = u.user_id
      WHERE DATE(m.end_date) <= DATE(?)
        AND DATE(m.end_date) >= DATE(?)
        AND m.auto_renew = 1
        AND m.status = 'active'
        AND (m.is_free_trial = 0 OR m.is_free_trial IS NULL)
        AND (m.renewal_attempts < 3 OR m.renewal_attempts IS NULL)
    `).bind(today, gracePeriodStartStr).all()
    
    processed = renewalMemberships.results?.length || 0
    console.log(`[CRON] Found ${processed} memberships to renew (including grace period)`)
    
    // Process each renewal using the existing processMembershipRenewal function
    for (const membership of (renewalMemberships.results || [])) {
      try {
        console.log(`[CRON] Processing renewal for membership ${membership.id} (${membership.email})`)
        const result = await processMembershipRenewal(env.DB, membership, env)
        
        if (result.success) {
          succeeded++
          console.log(`[CRON] ✓ Successfully renewed membership ${membership.id}`)
        } else {
          failed++
          errors.push({
            membership_id: membership.id,
            email: membership.email,
            action: 'renewal',
            error: result.error,
            attempts: result.attempts
          })
          console.error(`[CRON] ✗ Failed to renew membership ${membership.id}: ${result.error}`)
        }
      } catch (err) {
        failed++
        errors.push({
          membership_id: membership.id,
          email: membership.email,
          action: 'renewal',
          error: err.message
        })
        console.error(`[CRON] ✗ Exception renewing membership ${membership.id}:`, err)
      }
    }
      // ========================================================================
    // STEP 3: Mark expired memberships
    // ========================================================================
    console.log(`[CRON] Step 3: Checking for expired memberships...`)
    
    // First, expire memberships without auto-renewal that have passed their end_date
    const expiredNoAutoRenewResult = await env.DB.prepare(`
      UPDATE memberships
      SET status = 'expired'
      WHERE end_date < ?
        AND status = 'active'
        AND auto_renew = 0
    `).bind(today).run()
    
    const expiredNoAutoRenew = expiredNoAutoRenewResult.meta?.changes || 0
    console.log(`[CRON] Marked ${expiredNoAutoRenew} non-auto-renewing memberships as expired`)
    
    // Then, expire memberships with auto-renewal that have exhausted all attempts
    // OR have been stuck past their grace period with any failed attempt.
    const expiredGracePeriodResult = await env.DB.prepare(`
      UPDATE memberships
      SET status = 'expired'
      WHERE end_date < ?
        AND status = 'active'
        AND auto_renew = 1
        AND (renewal_attempts >= 3 OR (renewal_failed_at IS NOT NULL AND renewal_attempts > 0))
    `).bind(gracePeriodStartStr).run()
    
    const expiredGracePeriod = expiredGracePeriodResult.meta?.changes || 0
    console.log(`[CRON] Marked ${expiredGracePeriod} auto-renewal memberships as expired (grace period ended)`)

    // Anything still active with auto-renew past the grace window only ever hit system
    // errors, so the member was never told. The renewal query no longer reaches it;
    // expire it, stop auto-renew, and ask staff to contact the member.
    const { results: stuckRenewals } = await env.DB.prepare(`
      SELECT m.id, m.user_id, m.plan, m.end_date, u.email, u.name,
             (SELECT error_message FROM renewal_log rl WHERE rl.membership_id = m.id ORDER BY rl.id DESC LIMIT 1) AS last_error
      FROM memberships m
      JOIN users u ON u.user_id = m.user_id
      WHERE m.end_date < ? AND m.status = 'active' AND m.auto_renew = 1
    `).bind(gracePeriodStartStr).all()
    for (const m of stuckRenewals || []) {
      await env.DB.prepare(`UPDATE memberships SET status = 'expired', auto_renew = 0 WHERE id = ? AND status = 'active'`)
        .bind(m.id).run()
    }
    if (stuckRenewals?.length) {
      const lines = stuckRenewals.map(m =>
        `Membership ${m.id} (${m.plan}) for ${m.name || ''} <${m.email}>, user ${m.user_id}, ended ${m.end_date}. Last error: ${m.last_error || 'none logged'}`
      )
      await sendEmail(env, {
        to: 'admin@dicebastion.com',
        subject: `${stuckRenewals.length} membership renewal(s) could not be attempted and have expired`,
        text: `These auto-renewing memberships passed their grace period without a successful renewal. The member was not emailed, so please contact them.\n\n${lines.join('\n')}`,
        html: `<p>These auto-renewing memberships passed their grace period without a successful renewal. The member was not emailed, so please contact them.</p><ul>${lines.map(l => `<li>${escapeHtml(l)}</li>`).join('')}</ul>`,
        emailType: 'admin_renewal_stuck_expired',
        relatedType: 'membership',
        metadata: { membership_ids: stuckRenewals.map(m => m.id) }
      }).catch(err => console.error('[CRON] Stuck renewal alert email failed:', err))
    }
    console.log(`[CRON] Expired ${stuckRenewals?.length || 0} auto-renewal memberships that never reached the gateway`)

    expired = expiredNoAutoRenew + expiredGracePeriod + (stuckRenewals?.length || 0)
    console.log(`[CRON] Total memberships marked as expired: ${expired}`)

    // ========================================================================
    // STEP 3b: Clean up stale pending sponsored membership checkouts
    // ========================================================================
    console.log(`[CRON] Step 3b: Cleaning up stale pending sponsored memberships...`)
    const staleCutoff = toIso(new Date(now.getTime() - 24 * 60 * 60 * 1000)) // 24 hours ago
    const staleCleanupResult = await env.DB.prepare(`
      UPDATE sponsored_memberships
      SET status = 'refunded'
      WHERE status = 'pending'
        AND purchased_at < ?
    `).bind(staleCutoff).run()
    const staleCount = staleCleanupResult.meta?.changes || 0
    if (staleCount > 0) {
      console.log(`[CRON] Cleaned up ${staleCount} stale pending sponsored membership checkout(s)`)
      // Also mark their transactions as abandoned
      await env.DB.prepare(`
        UPDATE transactions
        SET payment_status = 'abandoned', updated_at = ?
        WHERE transaction_type = 'sponsorship'
          AND payment_status = 'pending'
          AND created_at < ?
      `).bind(toIso(now), staleCutoff).run()
    }

    // ========================================================================
    // STEP 3c: Clean up stale pending free trial checkouts
    // ========================================================================
    console.log(`[CRON] Step 3c: Cleaning up stale pending free trial memberships...`)
    const staleFreeTrialResult = await env.DB.prepare(`
      DELETE FROM memberships
      WHERE status = 'pending'
        AND id IN (
          SELECT reference_id FROM transactions
          WHERE transaction_type = 'free_trial'
            AND payment_status = 'pending'
            AND created_at < ?
        )
    `).bind(staleCutoff).run()
    const staleFreeTrialCount = staleFreeTrialResult.meta?.changes || 0
    if (staleFreeTrialCount > 0) {
      console.log(`[CRON] Cleaned up ${staleFreeTrialCount} stale pending free trial checkout(s)`)
      await env.DB.prepare(`
        UPDATE transactions
        SET payment_status = 'abandoned', updated_at = ?
        WHERE transaction_type = 'free_trial'
          AND payment_status = 'pending'
          AND created_at < ?
      `).bind(toIso(now), staleCutoff).run()
    }

    // ========================================================================
    // STEP 3d: Clean up stale pending plan-change card setups
    // ========================================================================
    console.log(`[CRON] Step 3d: Cleaning up stale pending plan-change card setups...`)
    const stalePlanChangeResult = await env.DB.prepare(`
      UPDATE transactions
      SET payment_status = 'abandoned', updated_at = ?
      WHERE transaction_type = 'membership'
        AND payment_status = 'pending'
        AND order_ref LIKE 'PLANCHANGE-%'
        AND created_at < ?
    `).bind(toIso(now), staleCutoff).run()
    const stalePlanChangeCount = stalePlanChangeResult.meta?.changes || 0
    if (stalePlanChangeCount > 0) {
      console.log(`[CRON] Cleaned up ${stalePlanChangeCount} stale pending plan-change card setup(s)`)
    }

    // Log final results
    console.log(`[CRON] ${jobName} summary:`)
    console.log(`  - Trial reminders sent: ${trialRemindersSent}`)
    console.log(`  - Trial charges: ${trialChargesSucceeded}/${trialChargesProcessed} succeeded, ${trialChargesFailed} failed`)
    console.log(`  - Warnings sent: ${warningsSent}`)
    console.log(`  - Renewals processed: ${processed}`)
    console.log(`  - Renewals succeeded: ${succeeded}`)
    console.log(`  - Renewals failed: ${failed}`)
    console.log(`  - Memberships expired: ${expired}`)
    
    try {
      await logCronJob(env.DB, jobName, (failed > 0 || trialChargesFailed > 0) ? 'partial' : 'completed', {
        started_at: startedAt,
        records_processed: processed + trialChargesProcessed,
        records_succeeded: succeeded + trialChargesSucceeded,
        records_failed: failed + trialChargesFailed,
        extra: {
          warnings_sent: warningsSent,
          trial_reminders_sent: trialRemindersSent,
          trial_charges_processed: trialChargesProcessed,
          trial_charges_succeeded: trialChargesSucceeded,
          trial_charges_failed: trialChargesFailed,
          expired_count: expired,
          errors: errors.length > 0 ? errors : undefined
        }
      })
    } catch (logErr) {
      console.error(`[CRON] ${jobName} - Failed to log success:`, logErr)
    }
    
  } catch (err) {
    console.error(`[CRON] ${jobName} failed:`, err)
    try {
      await logCronJob(env.DB, jobName, 'failed', {
        started_at: startedAt,
        records_processed: processed,
        records_succeeded: succeeded,
        records_failed: failed,
        error_message: err.message,
        extra: {
          warnings_sent: warningsSent,
          expired_count: expired,
          errors: errors.length > 0 ? errors : undefined
        }
      })
    } catch (logErr) {
      console.error(`[CRON] ${jobName} - Failed to log error:`, logErr)
    }
  }
}

/**
 * Materialize upcoming sessions for all active recurring series (legacy + ongoing).
 */
async function processEventSeriesMaterialization(env) {
  const jobName = 'event_series_materialize'
  const startedAt = new Date().toISOString()
  console.log(`[CRON] Starting ${jobName} at ${startedAt}`)
  try {
    await ensureEventSeriesSchema(env.DB)
    const result = await materializeAllActiveSeries(env.DB)
    await logCronJob(env.DB, jobName, 'completed', {
      started_at: startedAt,
      records_processed: result.series,
      records_succeeded: result.created,
      records_failed: 0,
      extra: result
    })
  } catch (e) {
    console.error(`[CRON] ${jobName} failed:`, e)
    await logCronJob(env.DB, jobName, 'failed', {
      started_at: startedAt,
      records_processed: 0,
      records_succeeded: 0,
      records_failed: 1,
      extra: { error: String(e?.message || e) }
    })
    throw e
  }
}

/**
 * Process event reminders
 * Sends reminder emails for upcoming events
 */
async function processEventReminders(env) {
  const jobName = 'event_reminders'
  const startedAt = new Date().toISOString()
  
  console.log(`[CRON] Starting ${jobName} at ${startedAt}`)
  
  let processed = 0
  let succeeded = 0
  let failed = 0
  const errors = []
  
  try {    // Find events happening tomorrow (24-hour reminder)
    const tomorrow = new Date()
    tomorrow.setDate(tomorrow.getDate() + 1)
    const tomorrowDate = tomorrow.toISOString().split('T')[0]
    
    // Note: events table uses event_name, not title; also no event_time column
    const upcomingEvents = await env.DB.prepare(`
      SELECT 
        e.event_id,
        e.event_name as title,
        e.event_datetime,
        COUNT(t.id) as ticket_count
      FROM events e
      LEFT JOIN tickets t ON e.event_id = t.event_id AND t.status IN ('confirmed', 'active')
      WHERE DATE(e.event_datetime) = ?
        AND e.is_active = 1
      GROUP BY e.event_id
    `).bind(tomorrowDate).all()
    
    processed = upcomingEvents.results?.length || 0
    console.log(`[CRON] Found ${processed} events with reminders to send`)
    
    if (processed === 0) {
      await logCronJob(env.DB, jobName, 'completed', {
        started_at: startedAt,
        records_processed: 0,
        records_succeeded: 0,
        records_failed: 0
      })
      return
    }      // Process reminders for each event
    for (const event of upcomingEvents.results) {
      try {        // Get attendees for this event
        const attendees = await env.DB.prepare(`
          SELECT 
            t.id as ticket_id,
            t.user_id,
            t.status,
            u.email,
            u.name,
            tr.order_ref
          FROM tickets t
          JOIN users u ON t.user_id = u.user_id
          LEFT JOIN transactions tr ON tr.reference_id = t.id AND tr.transaction_type = 'ticket'
          WHERE t.event_id = ?
            AND t.status IN ('confirmed', 'active')
        `).bind(event.event_id).all()
        
        const attendeeCount = attendees.results?.length || 0
        console.log(`[CRON] Sending ${attendeeCount} reminders for event: ${event.title}`)
        
        if (attendeeCount === 0) {
          console.log(`[CRON] No attendees found for event ${event.event_id}`)
          succeeded++
          continue
        }
        
        // Get full event details
        const fullEvent = await env.DB.prepare(`
          SELECT * FROM events WHERE event_id = ?
        `).bind(event.event_id).first()
        
        if (!fullEvent) {
          throw new Error(`Event ${event.event_id} not found`)
        }
        
        // Send reminder email to each attendee
        let emailsSent = 0
        let emailsFailed = 0
          for (const attendee of attendees.results) {
          try {
            console.log(`[CRON] Generating email for ${attendee.email}...`)
            const emailContent = getEventReminderEmail(fullEvent, attendee, attendee)
            console.log(`[CRON] Email content generated, subject: ${emailContent.subject}`)
            
            const emailResult = await sendEmail(env, {
              to: attendee.email,
              ...emailContent,
              emailType: 'event_reminder',
              relatedId: attendee.ticket_id,
              relatedType: 'ticket',
              metadata: { 
                event_id: event.event_id, 
                event_name: fullEvent.event_name,
                event_date: fullEvent.event_datetime
              }
            })
            
            console.log(`[CRON] Email send result:`, emailResult)
            
            if (emailResult.success === false) {
              throw new Error(emailResult.error || 'Email send failed')
            }
            
            if (emailResult.skipped) {
              throw new Error('Email skipped - MAILERSEND_API_KEY not configured')
            }
            
            emailsSent++
            console.log(`[CRON] ✓ Sent reminder to ${attendee.email} for event ${event.title}`)
          } catch (emailErr) {
            emailsFailed++
            console.error(`[CRON] ✗ Failed to send reminder to ${attendee.email}:`, emailErr.message || emailErr)
            console.error(`[CRON] Error stack:`, emailErr.stack)
          }
        }
        
        console.log(`[CRON] Event ${event.title}: ${emailsSent} sent, ${emailsFailed} failed`)
        
        if (emailsFailed === 0) {
          succeeded++
        } else if (emailsSent > 0) {
          // Partial success
          succeeded++
          failed++
          errors.push({
            event_id: event.event_id,
            title: event.title,
            error: `${emailsFailed} of ${attendeeCount} emails failed`
          })
        } else {
          // Total failure
          failed++
          errors.push({
            event_id: event.event_id,
            title: event.title,
            error: `All ${attendeeCount} emails failed`
          })
        }
      } catch (err) {
        failed++
        errors.push({
          event_id: event.event_id,
          title: event.title,
          error: err.message
        })
        console.error(`[CRON] Failed to process reminders for event ${event.event_id}:`, err)
      }
    }
    
    try {
      await logCronJob(env.DB, jobName, failed > 0 ? 'partial' : 'completed', {
        started_at: startedAt,
        records_processed: processed,
        records_succeeded: succeeded,
        records_failed: failed,
        extra: { errors: errors.length > 0 ? errors : undefined }
      })
    } catch (logErr) {
      console.error(`[CRON] ${jobName} - Failed to log success:`, logErr)
    }
    
  } catch (err) {
    console.error(`[CRON] ${jobName} failed:`, err)
    try {
      await logCronJob(env.DB, jobName, 'failed', {
        started_at: startedAt,
        records_processed: processed,
        records_succeeded: succeeded,
        records_failed: failed,
        error_message: err.message,
        extra: { errors: errors.length > 0 ? errors : undefined }
      })
    } catch (logErr) {
      console.error(`[CRON] ${jobName} - Failed to log error:`, logErr)
    }
  }
}

/**
 * Process delayed account setup emails
 * Sends account setup invitation emails for tokens that were created
 * from the modal flow but the user never completed account setup.
 * Runs daily at 2 AM as part of the scheduled cron jobs.
 */
async function processDelayedAccountSetupEmails(env) {
  const jobName = 'delayed_account_setup_emails'
  const startedAt = new Date().toISOString()
  
  console.log(`[CRON] Starting ${jobName} at ${startedAt}`)
  
  let processed = 0
  let succeeded = 0
  let failed = 0
  const errors = []
  
  try {
    // Find tokens that:
    // 1. Haven't been used (used = 0) - user didn't complete account setup
    // 2. Email hasn't been sent yet (email_sent = 0)
    // 3. Haven't expired yet
    // 4. Source is 'modal' (only send delayed emails for modal flow)
    const now = new Date().toISOString()
    
    const pendingTokens = await env.DB.prepare(`
      SELECT prt.id, prt.token, prt.user_id, u.email, u.name
      FROM password_reset_tokens prt
      JOIN users u ON prt.user_id = u.user_id
      WHERE prt.used = 0
        AND prt.email_sent = 0
        AND prt.expires_at > ?
        AND prt.source = 'modal'
    `).bind(now).all()
    
    processed = pendingTokens.results?.length || 0
    console.log(`[CRON] Found ${processed} account setup emails to send`)
    
    if (processed === 0) {
      await logCronJob(env.DB, jobName, 'completed', {
        started_at: startedAt,
        records_processed: 0,
        records_succeeded: 0,
        records_failed: 0
      })
      return
    }
    
    // Send email for each pending token
    for (const tokenRecord of pendingTokens.results) {
      try {
        const setupLink = `https://dicebastion.com/reset-password?token=${tokenRecord.token}`
        const emailHtml = getAccountCreationInviteEmail(tokenRecord.name || tokenRecord.email, tokenRecord.email, setupLink)
        
        await sendEmail(env, {
          to: tokenRecord.email,
          subject: '🎉 One More Step - Create Your Dice Bastion Account',
          html: emailHtml,
          emailType: 'account_setup_invite',
          relatedId: tokenRecord.user_id,
          relatedType: 'user'
        })
        
        // Mark email as sent
        await env.DB.prepare(`
          UPDATE password_reset_tokens
          SET email_sent = 1
          WHERE id = ?
        `).bind(tokenRecord.id).run()
        
        succeeded++
        console.log(`[CRON] ✓ Sent delayed account setup email to ${tokenRecord.email}`)
      } catch (err) {
        failed++
        errors.push({
          user_id: tokenRecord.user_id,
          email: tokenRecord.email,
          error: err.message
        })
        console.error(`[CRON] ✗ Failed to send delayed email to ${tokenRecord.email}:`, err)
      }
    }
    
    try {
      await logCronJob(env.DB, jobName, failed > 0 ? 'partial' : 'completed', {
        started_at: startedAt,
        records_processed: processed,
        records_succeeded: succeeded,
        records_failed: failed,
        extra: { errors: errors.length > 0 ? errors : undefined }
      })
    } catch (logErr) {
      console.error(`[CRON] ${jobName} - Failed to log success:`, logErr)
    }
    
  } catch (err) {
    console.error(`[CRON] ${jobName} failed:`, err)
    try {
      await logCronJob(env.DB, jobName, 'failed', {
        started_at: startedAt,
        records_processed: processed,
        records_succeeded: succeeded,
        records_failed: failed,
        error_message: err.message,
        extra: { errors: errors.length > 0 ? errors : undefined }
      })
    } catch (logErr) {
      console.error(`[CRON] ${jobName} - Failed to log error:`, logErr)
    }
  }
}

// ==================== DONATION ENDPOINTS ====================

/**
 * Get donation totals and public messages for a campaign
 * GET /donations/wall?campaign=pokemon-day-2026 (slug retained for historical D1 rows)
 */
app.get('/donations/wall', async c => {
  try {
    const campaign = c.req.query('campaign') || 'pokemon-day-2026'

    // Get total raised
    const totalResult = await c.env.DB.prepare(`
      SELECT COALESCE(SUM(CAST(amount AS REAL)), 0) as total_raised,
             COUNT(*) as donation_count
      FROM donations
      WHERE campaign = ? AND payment_status = 'PAID'
    `).bind(campaign).first()

    // Get public messages (only where donor opted in)
    const messages = await c.env.DB.prepare(`
      SELECT
        CASE WHEN show_name = 1 THEN donor_name ELSE NULL END as name,
        CASE WHEN show_message = 1 THEN message ELSE NULL END as message,
        amount,
        currency,
        created_at
      FROM donations
      WHERE campaign = ? AND payment_status = 'PAID'
        AND (show_name = 1 OR show_message = 1)
      ORDER BY created_at DESC
      LIMIT 50
    `).bind(campaign).all()

    return c.json({
      ok: true,
      campaign,
      total_raised: Number(totalResult?.total_raised || 0).toFixed(2),
      donation_count: totalResult?.donation_count || 0,
      messages: messages?.results || []
    })
  } catch (error) {
    console.error('[donations/wall] Error:', error)
    return c.json({ ok: false, error: 'internal_error' }, 500)
  }
})

/** Mark a donation paid and send the donor and admin emails once. */
async function completePaidDonation(env, donation, paymentId, payment) {
  const nowIso = toIso(new Date())
  const updateResult = await env.DB.prepare(`
    UPDATE donations
    SET payment_status = 'PAID', payment_id = COALESCE(?, payment_id), updated_at = ?
    WHERE id = ? AND UPPER(COALESCE(payment_status, '')) != 'PAID'
  `).bind(paymentId || null, nowIso, donation.id).run()
  const changed = Number(updateResult.meta?.changes ?? 0)

  await env.DB.prepare(`
    UPDATE transactions
    SET payment_status = 'PAID', payment_id = COALESCE(?, payment_id), updated_at = ?
    WHERE order_ref = ? AND UPPER(COALESCE(payment_status, '')) != 'PAID'
  `).bind(paymentId || null, nowIso, donation.order_ref).run()

  if (payment) {
    try {
      await updateTransactionPaymentMeta(env.DB, { orderRef: donation.order_ref, payment })
    } catch (metaErr) {
      console.error('[donations] transaction code not stored:', metaErr)
    }
  }

  if (!changed) return { alreadyCompleted: true }

  const orderRef = donation.order_ref
  try {
    await sendEmail(env, {
      to: 'admin@dicebastion.com',
      subject: `New Donation: £${donation.amount} - Dice Bastion and the Gibraltar Warhammer Club`,
      html: `<h2>New Donation Received!</h2>
             <p><strong>Amount:</strong> £${donation.amount}</p>
             <p><strong>Donor:</strong> ${donation.donor_name || 'Anonymous'}</p>
             <p><strong>Email:</strong> ${donation.donor_email || 'Not provided'}</p>
             <p><strong>Message:</strong> ${donation.message || 'No message'}</p>
             <p><strong>Order Ref:</strong> ${orderRef}</p>`,
      text: `New Donation: £${donation.amount} from ${donation.donor_name || 'Anonymous'}`,
      emailType: 'admin_donation_notification',
      relatedId: donation.id,
      relatedType: 'donation'
    })
  } catch (emailError) {
    console.error('[donations] Failed to send admin notification:', emailError)
  }

  if (donation.donor_email) {
    try {
      const donorDisplayName = donation.donor_name || 'there'
      await sendEmail(env, {
        to: donation.donor_email,
        subject: 'Thank you for your donation to Dice Bastion and the Gibraltar Warhammer Club',
        html: `<h2>Thank you for your generosity, ${donorDisplayName}!</h2>
               <p>We've received your donation of <strong>&pound;${donation.amount}</strong> to Dice Bastion and the Gibraltar Warhammer Club.</p>
               <p>Your support helps us improve the club and keep a welcoming space for tabletop gaming in Gibraltar.</p>
               <p><strong>Donation details:</strong></p>
               <ul>
                 <li>Amount: &pound;${donation.amount}</li>
                 <li>Purpose: club improvements (Aircon &amp; venue fund)</li>
                 <li>Reference: ${orderRef}</li>
               </ul>
               <p>If you have any questions, feel free to get in touch at <a href="mailto:admin@dicebastion.com">admin@dicebastion.com</a>.</p>
               <p>Thanks again,<br>Dice Bastion and the Gibraltar Warhammer Club</p>`,
        text: `Thank you for your generosity, ${donorDisplayName}!\n\nWe've received your donation of £${donation.amount} to Dice Bastion and the Gibraltar Warhammer Club.\n\nYour support helps us improve the club and keep a welcoming space for tabletop gaming in Gibraltar.\n\nDonation details:\n- Amount: £${donation.amount}\n- Purpose: club improvements (Aircon & venue fund)\n- Reference: ${orderRef}\n\nIf you have any questions, feel free to get in touch at admin@dicebastion.com.\n\nThanks again,\nDice Bastion and the Gibraltar Warhammer Club`,
        emailType: 'donation_thank_you',
        relatedId: donation.id,
        relatedType: 'donation'
      })
    } catch (emailError) {
      console.error('[donations] Failed to send donor thank-you email:', emailError)
    }
  }

  return { alreadyCompleted: false }
}

/**
 * Create a donation checkout
 * POST /donations/checkout
 */
app.post('/donations/checkout', async c => {
  try {
    const ip = c.req.header('CF-Connecting-IP')
    const debugMode = ['1','true','yes'].includes(String(c.req.query('debug') || c.env.DEBUG || '').toLowerCase())

    // Rate limiting: 5 requests per minute per IP
    if (!checkRateLimit(ip, donationCheckoutRateLimits, 5, 1)) {
      return c.json({ error: 'rate_limit_exceeded', message: 'Too many donation requests. Please try again in a minute.' }, 429)
    }

    const idem = c.req.header('Idempotency-Key')?.trim()
    const { amount, name, email, message, showName, showMessage, privacyConsent, turnstileToken } = await c.req.json()

    // Validate amount
    const donationAmount = Number(amount)
    if (!donationAmount || donationAmount < 1 || donationAmount > 10000) {
      return c.json({ error: 'invalid_amount', message: 'Please enter an amount between £1 and £10,000.' }, 400)
    }

    // Privacy consent required
    if (!privacyConsent) return c.json({ error: 'privacy_consent_required' }, 400)

    // Validate optional fields
    if (name && name.length > 200) return c.json({ error: 'name_too_long' }, 400)
    if (email && !EMAIL_RE.test(email)) return c.json({ error: 'invalid_email' }, 400)
    if (message && message.length > 500) return c.json({ error: 'message_too_long' }, 400)

    // Turnstile verification (optional – donate page skips it)
    // Cloudflare Turnstile check disabled (was failing) — uncomment to re-enable:
    // if (turnstileToken) {
    //   const tsOk = await verifyTurnstile(c.env, turnstileToken, ip, debugMode, c)
    //   if (!tsOk) return c.json({ error: 'turnstile_failed' }, 403)
    // }

    const currency = c.env.CURRENCY || 'GBP'
    const campaign = 'pokemon-day-2026'
    const order_ref = `DON-${campaign}-${crypto.randomUUID()}`

    // Idempotency: only reuse a pending checkout when email is known AND amount matches.
    // Otherwise a user who first tried £5 (abandoned) then chose £20 would still get the £5 SumUp checkout.
    if (idem && email && String(email).trim()) {
      const em = String(email).trim()
      const existing = await c.env.DB.prepare(`
        SELECT * FROM donations WHERE order_ref LIKE 'DON-%' AND donor_email = ?
          AND payment_status = 'pending'
          AND ABS(CAST(amount AS REAL) - ?) < 0.005
        ORDER BY id DESC LIMIT 1
      `).bind(em, donationAmount).first()
      if (existing && existing.checkout_id) {
        return c.json({ orderRef: existing.order_ref, checkoutId: existing.checkout_id, reused: true })
      }
    }

    // Create SumUp checkout
    let checkout
    try {
      checkout = await createCheckout(c.env, {
        amount: donationAmount,
        currency,
        orderRef: order_ref,
        title: 'Dice Bastion and the Gibraltar Warhammer Club donation',
        description: `Donation of £${donationAmount.toFixed(2)} to Dice Bastion and the Gibraltar Warhammer Club (club improvements fund)`,
        // 3DS sends the donor back here. Without redirect_url the card widget
        // reports a failure while the bank challenge is still unfinished.
        redirectUrl: `${siteUrl(c.env)}/donations/?orderRef=${encodeURIComponent(order_ref)}`,
        webhookUrl: `${siteUrl(c.env)}/api/webhooks/sumup`
      })
    } catch (e) {
      console.error('[donations/checkout] SumUp checkout failed:', e)
      return c.json({ error: 'sumup_checkout_failed', message: String(e?.message || e) }, 502)
    }

    if (!checkout.id) {
      console.error('[donations/checkout] Missing checkout ID:', checkout)
      return c.json({ error: 'sumup_missing_id' }, 502)
    }

    // Insert donation record
    await c.env.DB.prepare(`
      INSERT INTO donations (donor_name, donor_email, message, amount, currency, order_ref,
                             checkout_id, payment_status, show_name, show_message, campaign, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)
    `).bind(
      clampStr(name, 200) || null,
      email || null,
      clampStr(message, 500) || null,
      String(donationAmount.toFixed(2)),
      currency,
      order_ref,
      checkout.id,
      showName ? 1 : 0,
      showMessage ? 1 : 0,
      campaign,
      toIso(new Date())
    ).run()

    // Also store in transactions table for unified tracking
    await c.env.DB.prepare(`
      INSERT INTO transactions (transaction_type, user_id, email, name, order_ref,
                                checkout_id, amount, currency, payment_status, idempotency_key, created_at)
      VALUES ('donation', NULL, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)
    `).bind(
      email || null,
      clampStr(name, 200) || null,
      order_ref,
      checkout.id,
      String(donationAmount.toFixed(2)),
      currency,
      idem || null,
      toIso(new Date())
    ).run()

    return c.json({ orderRef: order_ref, checkoutId: checkout.id })
  } catch (e) {
    console.error('[donations/checkout] Error:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

/**
 * Confirm a donation payment
 * GET /donations/confirm?orderRef=DON-...
 */
app.get('/donations/confirm', async c => {
  try {
    const orderRef = c.req.query('orderRef')
    if (!orderRef || !orderRef.startsWith('DON-')) {
      return c.json({ ok: false, error: 'invalid_orderRef' }, 400)
    }

    // Look up donation
    const donation = await c.env.DB.prepare('SELECT * FROM donations WHERE order_ref = ?').bind(orderRef).first()
    if (!donation) {
      return c.json({ ok: false, error: 'donation_not_found' }, 404)
    }

    // Already confirmed
    if (donation.payment_status === 'PAID') {
      return c.json({
        ok: true,
        status: 'already_active',
        amount: donation.amount,
        currency: donation.currency || 'GBP',
        donorName: donation.show_name ? donation.donor_name : null
      })
    }

    // Verify payment with SumUp
    let payment
    try {
      payment = await fetchPayment(c.env, donation.checkout_id)
      console.log('[donations/confirm] SumUp payment status:', payment?.status, 'checkout_id:', donation.checkout_id)
    } catch (err) {
      console.error('[donations/confirm] Failed to fetch payment:', err)
      return c.json({ ok: false, error: 'verify_failed' }, 400)
    }

    if (!isCheckoutPaid(payment)) {
      // One failed card attempt must not abort the checkout while bank verification is still pending.
      if (isCheckoutFailed(payment)) {
        const status = String(payment?.status || '').toUpperCase()
        const declined = status === 'DECLINED'
        return c.json({
          ok: false,
          status: declined ? 'DECLINED' : 'FAILED',
          message: declined
            ? 'Your card was declined. Please try a different payment method.'
            : 'Payment failed. Please try again.'
        })
      }
      return c.json({
        ok: false,
        status: payment?.status || 'PENDING',
        message: 'Payment is still processing.'
      })
    }

    console.log('[donations/confirm] Payment verified as paid (top-level or transactions[])')
    await completePaidDonation(c.env, donation, payment.id, payment)

    return c.json({
      ok: true,
      status: 'active',
      amount: donation.amount,
      currency: donation.currency || 'GBP',
      donorName: donation.show_name ? donation.donor_name : null
    })
  } catch (error) {
    console.error('[donations/confirm] Error:', error)
    return c.json({ ok: false, error: 'internal_error' }, 500)
  }
})

/**
 * Dice Bastion shop order emails (buyer + admin MailerSend) and payment completion logic.
 */

function pennyToMoneyLine(pence) {
  return `£${(Number(pence || 0) / 100).toFixed(2)}`
}

function parseOrderShippingSnippet(raw) {
  if (!raw) return ''
  try {
    const addr = typeof raw === 'string' ? JSON.parse(raw) : raw
    if (!addr || typeof addr !== 'object') return ''
    const parts = [
      addr.line1,
      addr.line2,
      `${addr.city || ''}${addr.city && addr.postcode ? ', ' : ''}${addr.postcode || ''}`,
      addr.country
    ].filter(Boolean)
    return parts.map(p => String(p)).join('\n').replace(/\n/g, '<br>')
  } catch {
    return ''
  }
}

function formatPlainShipping(raw) {
  if (!raw) return ''
  try {
    const addr = typeof raw === 'string' ? JSON.parse(raw) : raw
    if (!addr || typeof addr !== 'object') return ''
    return [
      addr.line1,
      addr.line2,
      [addr.city, addr.postcode].filter(Boolean).join(', '),
      addr.country
    ].filter(Boolean).join('\n')
  } catch {
    return ''
  }
}

function buildShopBuyerEmail(order, items) {
  const isDelivery = !!order.shipping_address
  const deliveryLabel = isDelivery
    ? 'Local delivery (£4)'
    : 'Local collection (free). We\'ll arrange a time with you, usually within 24 hours.'
  const disc = Number(order.discount_pence || 0)

  const itemsRows = (items || []).map(item => `
    <tr>
      <td style="padding:0.65rem;border-bottom:1px solid #e5e7eb;">${item.product_name}</td>
      <td style="padding:0.65rem;border-bottom:1px solid #e5e7eb;text-align:center;">${item.quantity}</td>
      <td style="padding:0.65rem;border-bottom:1px solid #e5e7eb;text-align:right;">${pennyToMoneyLine(item.subtotal)}</td>
    </tr>
  `).join('')

  const shippingBlock = parseOrderShippingSnippet(order.shipping_address)
  const plainShip = formatPlainShipping(order.shipping_address)
  const humanNotes = String(order.notes || '').replace(/^\[delivery:[^\]]+\]\s*/, '').trim()

  const content = `
    <p>Hi ${order.name || 'there'},</p>
    <p>Thank you for your Dice Bastion shop order.</p>

    <p><strong>Order number:</strong> ${order.order_number}<br/>
    <strong>Delivery:</strong> ${deliveryLabel}</p>

    ${shippingBlock ? `<p><strong>Delivery address</strong></p><p>${shippingBlock}</p>` : ''}

    ${humanNotes ? `<p><strong>Your notes</strong><br/>${humanNotes.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').slice(0, 600)}</p>` : ''}

    <table style="width:100%;border-collapse:collapse;margin-top:1rem;margin-bottom:1rem;">
      <thead>
        <tr style="background:#f3f4f6;">
          <th style="text-align:left;padding:0.65rem;border-bottom:2px solid #e5e7eb;">Item</th>
          <th style="text-align:center;padding:0.65rem;border-bottom:2px solid #e5e7eb;">Qty</th>
          <th style="text-align:right;padding:0.65rem;border-bottom:2px solid #e5e7eb;">Subtotal</th>
        </tr>
      </thead>
      <tbody>${itemsRows}</tbody>
    </table>

    <p style="margin:0.25rem 0;"><strong>Subtotal:</strong> ${pennyToMoneyLine(order.subtotal)}</p>
    ${disc > 0 ? `<p style="margin:0.25rem 0;"><strong>Promotion${order.promo_code_applied ? ` (${String(order.promo_code_applied).slice(0, 40)})` : ''}:</strong> −${pennyToMoneyLine(disc)}</p>` : ''}
    <p style="margin:0.25rem 0;"><strong>Shipping:</strong> ${order.shipping ? pennyToMoneyLine(order.shipping) : 'FREE'}</p>
    <p style="margin:0.25rem 0;"><strong>Total:</strong> ${pennyToMoneyLine(order.total)}</p>

    <p>${isDelivery
      ? 'We\'ll be in touch about delivery.'
      : 'We\'ll arrange a collection time with you, usually within 24 hours.'
    } Questions? Reply to this email or contact <a href="mailto:admin@dicebastion.com">admin@dicebastion.com</a>.</p>
    <p>— The Dice Bastion Team</p>
  `

  const textLines = [
    `Hi ${order.name || 'there'},`,
    '',
    `Your order ${order.order_number} is confirmed.`,
    `Delivery: ${isDelivery ? 'Local delivery' : 'Local collection (we\'ll arrange a time with you, usually within 24 hours)'}`,
    ...(plainShip ? ['', plainShip] : []),
    ...(humanNotes ? ['', humanNotes.slice(0, 800)] : []),
    '',
    ...(items || []).map(i => `• ${i.product_name} x ${i.quantity} — ${pennyToMoneyLine(i.subtotal)}`),
    '',
    `Subtotal: ${pennyToMoneyLine(order.subtotal)}`,
    ...(disc > 0 ? [`Discount: −${pennyToMoneyLine(disc)}${order.promo_code_applied ? ` (${order.promo_code_applied})` : ''}`] : []),
    `Shipping: ${order.shipping ? pennyToMoneyLine(order.shipping) : 'FREE'}`,
    `Total: ${pennyToMoneyLine(order.total)}`,
    '',
    `— Dice Bastion`
  ]

  return {
    subject: `Order confirmed — ${order.order_number}`,
    html: createEmailTemplate({
      headerTitle: 'Shop order confirmed',
      content,
      headerColor: '#2563eb',
      headerGradient: 'linear-gradient(135deg, #2563eb 0%, #1e40af 100%)'
    }),
    text: textLines.join('\n')
  }
}

/**
 * Decrement product stock for all lines on an order.
 * Returns { ok, failedProductId } — fails if any line cannot be fulfilled.
 */
async function decrementOrderStock(db, orderId, nowIso = toIso(new Date())) {
  const itemsQuery = await db.prepare('SELECT * FROM order_items WHERE order_id = ?').bind(orderId).all()
  const itemRows = itemsQuery.results || []
  for (const item of itemRows) {
    const q = Number(item.quantity) || 0
    if (q <= 0) continue
    const updateResult = await db.prepare(`
      UPDATE products
      SET stock_quantity = stock_quantity - ?,
          updated_at = ?
      WHERE id = ? AND stock_quantity >= ?
    `).bind(q, nowIso, item.product_id, q).run()
    if (!Number(updateResult.meta?.changes ?? 0)) {
      return { ok: false, failedProductId: item.product_id }
    }
  }
  try {
    await recordOrderCosts(db, orderId, nowIso)
  } catch (e) {
    console.error('[ledger] cost of goods sold not recorded for order', orderId, e)
  }
  return { ok: true, failedProductId: null }
}

/** Mark a /drinks walk-in paid. No shop email: the address is the placeholder "walk-in". */
async function completePaidDrinksOrder(db, orderRow, paymentId) {
  const nowIso = toIso(new Date())
  const updateResult = await db.prepare(`
    UPDATE orders
    SET status = 'completed',
        payment_status = 'PAID',
        payment_id = COALESCE(?, payment_id),
        payment_method = COALESCE(payment_method, 'sumup'),
        updated_at = ?
    WHERE id = ?
      AND UPPER(COALESCE(payment_status, '')) != 'PAID'
  `).bind(paymentId || null, nowIso, orderRow.id).run()
  return { alreadyCompleted: !Number(updateResult.meta?.changes ?? 0) }
}

/**
 * Release store credit held by checkouts that were never paid. A checkout found paid on
 * SumUp is completed instead; one with a card attempt still in flight (3DS) is left alone.
 * A late payment on a released checkout re-debits through the normal completion path.
 *
 * @param {{ userId?: number|null, olderThanMinutes: number, limit?: number }} opts
 */
async function releaseAbandonedCreditReservations(db, env, { userId = null, olderThanMinutes, limit = 25 }) {
  const cutoff = `-${Math.max(0, Math.floor(olderThanMinutes))} minutes`
  const userClause = userId ? 'AND user_id = ?' : ''
  const userArgs = userId ? [userId] : []
  const inFlight = pmt => (pmt?.transactions || []).some(t => String(t?.status || '').toUpperCase() === 'PENDING')
  const summary = { orders_released: 0, orders_completed: 0, tickets_released: 0, tickets_completed: 0 }

  const { results: orders } = await db.prepare(`
    SELECT * FROM orders
    WHERE credit_applied_pence > 0 AND user_id IS NOT NULL
      AND IFNULL(status, '') NOT IN ('completed', 'cancelled')
      AND julianday(created_at) < julianday('now', ?)
      ${userClause}
    ORDER BY id LIMIT ?
  `).bind(cutoff, ...userArgs, limit).all()

  for (const order of orders || []) {
    try {
      let pmt = null
      if (order.checkout_id) {
        pmt = await fetchPayment(env, order.checkout_id)
        if (isCheckoutPaid(pmt)) {
          await completePaidShopOrder(db, env, order, pmt.id || pmt.payment_id || order.payment_id)
          summary.orders_completed++
          continue
        }
        if (inFlight(pmt)) continue
      } else {
        const outcome = await completePaidShopOrder(db, env, order, `CREDIT-${order.order_number}`)
        if (!outcome?.creditError) {
          summary.orders_completed++
          continue
        }
      }
      const released = await settleShopOrderCredit(db, { userId: order.user_id, orderNumber: order.order_number, targetPence: 0 })
      if (!released.ok) continue
      await db.prepare(`
        UPDATE orders SET status = 'cancelled', payment_status = 'failed', updated_at = ?
        WHERE id = ? AND IFNULL(status, '') != 'completed'
      `).bind(toIso(new Date()), order.id).run()
      summary.orders_released++
    } catch (err) {
      console.error('[credit sweep] order', order.order_number, err)
    }
  }

  const { results: txs } = await db.prepare(`
    SELECT * FROM transactions
    WHERE transaction_type = 'ticket' AND credit_applied_pence > 0 AND user_id IS NOT NULL
      AND UPPER(IFNULL(payment_status, '')) NOT IN ('PAID', 'FAILED')
      AND julianday(created_at) < julianday('now', ?)
      ${userClause}
    ORDER BY id LIMIT ?
  `).bind(cutoff, ...userArgs, limit).all()

  for (const tx of txs || []) {
    try {
      let pmt = null
      if (tx.checkout_id) {
        pmt = await fetchPayment(env, tx.checkout_id)
        if (inFlight(pmt) && !isCheckoutPaid(pmt)) continue
      }
      if (!tx.checkout_id || isCheckoutPaid(pmt)) {
        const confirm = await confirmTicketPurchase(db, env, { orderRef: tx.order_ref, payment: pmt })
        if (confirm.ok) {
          summary.tickets_completed++
          continue
        }
      }
      const released = await settleTicketCredit(db, { userId: tx.user_id, ticketId: tx.reference_id, orderRef: tx.order_ref, targetPence: 0 })
      if (!released.ok) continue
      await db.prepare(`
        UPDATE transactions SET payment_status = 'FAILED', updated_at = ?
        WHERE id = ? AND UPPER(IFNULL(payment_status, '')) != 'PAID'
      `).bind(toIso(new Date()), tx.id).run()
      summary.tickets_released++
    } catch (err) {
      console.error('[credit sweep] ticket', tx.order_ref, err)
    }
  }

  return summary
}

async function completePaidShopOrder(db, env, orderRow, paymentId) {
  const orderId = orderRow.id
  const nowIso = toIso(new Date())
  const creditApplied = Math.max(0, Number(orderRow.credit_applied_pence) || 0)
  const userId = orderRow.user_id != null ? Number(orderRow.user_id) : null

  // Settle the reserved credit (re-debits if a decline or the abandonment sweep released it).
  // If the card is already paid and the credit has since been spent, still complete the
  // order and alert staff — never leave a charged order pending.
  if (creditApplied > 0 && userId) {
    const debit = await settleShopOrderCredit(db, {
      userId,
      orderNumber: orderRow.order_number,
      targetPence: creditApplied
    })
    if (!debit.ok) {
      console.error('[shop] store credit debit failed:', debit.error, orderRow.order_number)
      const looksLikeCardPaid = paymentId && !String(paymentId).startsWith('CREDIT-')
      if (!looksLikeCardPaid) {
        return { alreadyCompleted: false, creditError: debit.error || 'credit_debit_failed' }
      }
      await alertStoreCreditShortfall(env, {
        reference: `Order ${orderRow.order_number}`,
        userId,
        creditPence: creditApplied,
        error: debit.error,
        relatedId: orderId,
        relatedType: 'order'
      })
    }
  }

  const updateResult = await db.prepare(`
    UPDATE orders
    SET status = 'completed',
        payment_status = 'PAID',
        payment_id = ?,
        payment_method = COALESCE(payment_method, 'sumup'),
        sale_channel = COALESCE(sale_channel, 'online'),
        updated_at = ?,
        completed_at = COALESCE(completed_at, ?)
    WHERE id = ?
      AND IFNULL(status, '') != 'completed'
  `).bind(paymentId || orderRow.payment_id || `CREDIT-${orderRow.order_number}`, nowIso, nowIso, orderId).run()

  const changed = Number(updateResult.meta?.changes ?? 0)
  if (!changed) {
    return { alreadyCompleted: true }
  }

  if (Number(orderRow.promo_code_id) > 0) {
    try {
      await db.prepare('UPDATE promo_codes SET uses_count = uses_count + 1 WHERE id = ?').bind(Number(orderRow.promo_code_id)).run()
    } catch (e) {
      console.error('[shop] promo uses_count bump:', e)
    }
  }

  const stock = await decrementOrderStock(db, orderId, nowIso)
  if (!stock.ok) {
    console.error('[shop] stock decrement failed for product', stock.failedProductId, 'order', orderId)
  }

  const refreshed = await db.prepare('SELECT * FROM orders WHERE id = ?').bind(orderId).first()
  if (!refreshed) return { alreadyCompleted: false }

  const items = await db.prepare('SELECT * FROM order_items WHERE order_id = ?').bind(orderId).all()

  const shippingPlain = formatPlainShipping(refreshed?.shipping_address)
  try {
    const buyerContent = buildShopBuyerEmail(refreshed, items.results || [])
    await sendEmail(env, {
      to: refreshed.email,
      ...buyerContent,
      emailType: 'shop_order_confirmation',
      relatedId: orderId,
      relatedType: 'order',
      metadata: { order_number: refreshed.order_number }
    })
  } catch (buyerErr) {
    console.error('[shop] Buyer confirmation email failed:', buyerErr)
  }

  try {
    const adminContent = getAdminNotificationEmail('shop_order', {
      orderNumber: refreshed.order_number,
      customerName: refreshed.name,
      customerEmail: refreshed.email,
      total: Number(refreshed.total || 0) / 100,
      discountPence: Number(refreshed.discount_pence || 0),
      promoCodeApplied: refreshed.promo_code_applied || '',
      deliveryMethod: refreshed.shipping_address ? 'Local delivery' : 'Local collection',
      orderNotes: String(refreshed.notes || '').replace(/^\[delivery:[^\]]+\]\s*/, '').trim(),
      shippingPlain,
      items: items.results || []
    })
    await sendEmail(env, {
      to: 'admin@dicebastion.com',
      ...adminContent,
      emailType: 'admin_shop_order',
      relatedId: orderId,
      relatedType: 'order',
      metadata: { order_number: refreshed.order_number }
    })
  } catch (adminErr) {
    console.error('[shop] Admin notification email failed:', adminErr)
  }

  return { alreadyCompleted: false }
}

/** Minimum card charge after discounts (SumUp GBP). */
const SHOP_MIN_PAYMENT_PENCE = 100

/** SumUp description max is 254 (255+ returns INVALID/description). Keep headroom. */
const SHOP_CHECKOUT_DESC_MAX = 150

/**
 * Human-readable SumUp checkout description for shop orders (shown in SumUp portal).
 * @param {Array<{ product_name?: string, name?: string, quantity?: number }>} items
 */
function formatShopCheckoutDescription(items, { deliveryMethod, promoCode } = {}) {
  const lines = (items || []).map(item => {
    const qty = Math.max(1, Number(item.quantity) || 1)
    const name = clampStr(item.product_name || item.name || 'Item', 60).trim() || 'Item'
    return `${qty}x ${name}`
  })
  let suffix = ''
  if (deliveryMethod === 'delivery') suffix += ' · Delivery'
  else if (deliveryMethod === 'collection') suffix += ' · Collection'
  if (promoCode) suffix += ` · Promo: ${clampStr(promoCode, 30)}`

  const prefix = 'Dice Bastion Shop: '
  if (!lines.length) return clampStr(`Dice Bastion Shop order${suffix}`, SHOP_CHECKOUT_DESC_MAX)

  const included = []
  for (let i = 0; i < lines.length; i++) {
    const remaining = lines.length - i - 1
    const more = remaining > 0 ? `, +${remaining} more` : ''
    const candidate = `${prefix}${[...included, lines[i]].join(', ')}${more}${suffix}`
    if (candidate.length > SHOP_CHECKOUT_DESC_MAX && included.length) break
    included.push(lines[i])
  }
  const omitted = lines.length - included.length
  const desc = `${prefix}${included.join(', ')}${omitted ? `, +${omitted} more` : ''}${suffix}`
  return clampStr(desc, SHOP_CHECKOUT_DESC_MAX)
}

/**
 * Extendable promo rules JSON (persisted):
 * require_active_membership?: boolean — checkout email must have active Dice Bastion membership
 * product_ids?: number[] — if non-empty, only these catalog IDs are eligible for the discount base
 * categories?: string[] — if non-empty, product.category must contain one tag (comma-separated catalog field)
 * apply_scope?: 'eligible_lines' | 'whole_subtotal_if_any_match' —
 *    eligible_lines (default): % or fixed applies only to matched lines' subtotal
 *    whole_subtotal_if_any_match: matched lines unlock discount on entire basket subtotal
 */
function safeParsePromoRules(rawJson) {
  const base = {
    require_active_membership: false,
    product_ids: [],
    categories: [],
    apply_scope: 'eligible_lines'
  }
  if (!rawJson || typeof rawJson !== 'string') return base
  try {
    const o = JSON.parse(rawJson)
    if (typeof o !== 'object' || !o) return base
    if (typeof o.require_active_membership === 'boolean') base.require_active_membership = o.require_active_membership
    if (Array.isArray(o.product_ids)) {
      base.product_ids = o.product_ids.map(n => parseInt(String(n), 10)).filter(n => n > 0)
    }
    if (Array.isArray(o.categories)) {
      base.categories = o.categories.map(c => String(c).trim()).filter(Boolean)
    }
    if (o.apply_scope === 'whole_subtotal_if_any_match') base.apply_scope = 'whole_subtotal_if_any_match'
    return base
  } catch {
    return base
  }
}

function normalizePromoCodeInput(code) {
  return String(code || '').trim().toUpperCase().replace(/\s+/g, '').slice(0, 64)
}

function productMatchesPromoScopes(productId, categoryStr, rules) {
  const pidList = rules.product_ids
  const catList = rules.categories
  const hasPid = pidList?.length > 0
  const hasCat = catList?.length > 0
  if (!hasPid && !hasCat) return true
  const pidOk =
    !hasPid ||
    pidList.includes(Number(productId))
  let catOk =
    !hasCat
  if (!catOk && categoryStr) {
    const tags = parseProductCategoryNames(categoryStr)
    catOk = catList.some((c) => tags.some((t) => t.toLowerCase() === categoryMatchKey(c)))
  }
  if (!hasPid) return catOk
  if (!hasCat) return pidOk
  return pidOk && catOk
}

async function emailHasActiveMembershipForShopPromo(db, email) {
  const em = String(email || '').trim().toLowerCase()
  if (!em) return false
  const user = await db.prepare('SELECT user_id FROM users WHERE LOWER(email) = ?').bind(em).first()
  if (!user) return false
  const m = await getActiveMembership(db, user.user_id)
  return !!m
}

/**
 * Validates promo and computes discount against built line items + full subtotal.
 * @returns {Promise<{ ok: boolean, discountPence?: number, promoRow?: Object, promoCodeSnap?: string, error?: string }>}
 */
async function validateAndComputeShopPromo(db, { promoCodeInput, checkoutEmail, orderLines, subtotalPence, nowIso }) {
  const code = normalizePromoCodeInput(promoCodeInput)
  if (!code) return { ok: false, error: 'missing_promo_code' }

  const row = await db.prepare(
    'SELECT * FROM promo_codes WHERE upper(code) = ? AND active = 1'
  ).bind(code).first()
  if (!row) return { ok: false, error: 'promo_not_found' }

  const now = nowIso || toIso(new Date())
  if (row.starts_at && String(row.starts_at) > now) return { ok: false, error: 'promo_not_started' }
  if (row.ends_at && String(row.ends_at) < now) return { ok: false, error: 'promo_expired' }

  const maxUses = row.max_uses != null ? Number(row.max_uses) : null
  if (Number.isFinite(maxUses) && maxUses >= 0 && Number(row.uses_count || 0) >= maxUses) {
    return { ok: false, error: 'promo_max_uses' }
  }

  const minSub = row.min_subtotal_pence != null ? Number(row.min_subtotal_pence) : null
  if (Number.isFinite(minSub) && minSub > 0 && subtotalPence < minSub) {
    return { ok: false, error: 'promo_min_subtotal_not_met' }
  }

  const rules = safeParsePromoRules(row.rules_json)
  if (rules.require_active_membership) {
    const okMem = await emailHasActiveMembershipForShopPromo(db, checkoutEmail)
    if (!okMem) return { ok: false, error: 'promo_membership_required' }
  }

  let eligibleSubtotal = 0
  for (const line of orderLines) {
    if (productMatchesPromoScopes(line.product_id, line.category, rules)) {
      eligibleSubtotal += Number(line.subtotal) || 0
    }
  }

  const baseSubtotal =
    rules.apply_scope === 'whole_subtotal_if_any_match' && eligibleSubtotal > 0
      ? subtotalPence
      : eligibleSubtotal

  if (baseSubtotal <= 0) {
    return { ok: false, error: 'promo_no_eligible_lines' }
  }

  const dtype = String(row.discount_type || '').toLowerCase()
  const dval = Number(row.discount_value)
  let discountPence = 0
  if (dtype === 'percent' || dtype === 'percentage') {
    if (!Number.isFinite(dval) || dval <= 0 || dval > 100) return { ok: false, error: 'promo_invalid_config' }
    discountPence = Math.floor((baseSubtotal * dval) / 100)
  } else if (dtype === 'fixed_pence' || dtype === 'fixed') {
    if (!Number.isFinite(dval) || dval <= 0) return { ok: false, error: 'promo_invalid_config' }
    discountPence = Math.min(Math.floor(dval), baseSubtotal)
  } else {
    return { ok: false, error: 'promo_invalid_config' }
  }

  discountPence = Math.max(0, Math.min(discountPence, subtotalPence))
  if (discountPence <= 0) return { ok: false, error: 'promo_zero_discount' }

  return {
    ok: true,
    discountPence,
    promoRow: row,
    promoCodeSnap: row.code
  }
}

// ==================== BUYBACK (TCG → store credit) ====================

const buybackSearchRateLimits = new Map()
const buybackSubmitRateLimits = new Map()
const buybackAcceptRateLimits = new Map()

const BUYBACK_CONDITION_CODES = new Set(BUYBACK_CONDITIONS.map(c => c.code))
const BUYBACK_LANGUAGE_CODES = new Set(BUYBACK_LANGUAGES.map(l => l.code))

app.get('/buyback/meta', async c => {
  const sessionUser = await getSessionUser(c.env.DB, c.req.header('X-Session-Token'))
  if (!sessionUser) return c.json({ error: 'login_required' }, 401)
  return c.json({
    ok: true,
    ...listBuybackMeta(c.env),
    store_credit_pence: sessionUser.store_credit_pence
  })
})

app.get('/buyback/cards/search', async c => {
  try {
    const sessionUser = await getSessionUser(c.env.DB, c.req.header('X-Session-Token'))
    if (!sessionUser) return c.json({ error: 'login_required' }, 401)

    const ip = c.req.header('CF-Connecting-IP')
    if (!checkRateLimit(ip, buybackSearchRateLimits, 80, 1)) {
      return c.json({ error: 'rate_limit_exceeded' }, 429)
    }

    const game = String(c.req.query('game') || '').toLowerCase()
    const q = String(c.req.query('q') || '')
    if (game === 'riftbound' && !isRiftboundSearchConfigured(c.env)) {
      return c.json({
        error: 'riftbound_not_configured',
        message: 'Riftbound card search is not available yet. Magic: The Gathering is available now.'
      }, 503)
    }

    const results = await searchBuybackCards(c.env, game, q)
    return c.json({ ok: true, results })
  } catch (e) {
    console.error('[buyback/search]', e)
    const failure = buybackCardFailure(e, 'search_failed')
    return c.json(failure.body, failure.status)
  }
})

app.get('/buyback/cards/prints', async c => {
  try {
    const sessionUser = await getSessionUser(c.env.DB, c.req.header('X-Session-Token'))
    if (!sessionUser) return c.json({ error: 'login_required' }, 401)

    const ip = c.req.header('CF-Connecting-IP')
    if (!checkRateLimit(ip, buybackSearchRateLimits, 80, 1)) {
      return c.json({ error: 'rate_limit_exceeded' }, 429)
    }

    const game = String(c.req.query('game') || '').toLowerCase()
    const id = String(c.req.query('id') || '')
    const prints = await listBuybackPrints(c.env, game, id)
    return c.json({ ok: true, prints })
  } catch (e) {
    console.error('[buyback/prints]', e)
    const failure = buybackCardFailure(e, 'prints_failed')
    return c.json(failure.body, failure.status)
  }
})

app.get('/buyback/cases', async c => {
  try {
    const sessionUser = await getSessionUser(c.env.DB, c.req.header('X-Session-Token'))
    if (!sessionUser) return c.json({ error: 'login_required' }, 401)

    const { results } = await c.env.DB.prepare(`
      SELECT id, status, agreed_value_pence, staff_comments, customer_notes,
             created_at, updated_at, quoted_at, resolved_at,
             (SELECT COUNT(*) FROM buyback_case_items i WHERE i.case_id = buyback_cases.id) AS item_count
      FROM buyback_cases
      WHERE user_id = ?
      ORDER BY created_at DESC
      LIMIT 25
    `).bind(sessionUser.user_id).all()

    const cases = (results || []).map(row => ({
      id: row.id,
      status: row.status,
      agreed_value_pence: row.agreed_value_pence,
      item_count: row.item_count,
      created_at: row.created_at,
      quoted_at: row.quoted_at,
      resolved_at: row.resolved_at,
      rejection_message: row.status === 'rejected' ? row.staff_comments : null,
      offer_note: (row.status === 'quoted' || row.status === 'accepted') ? row.staff_comments : null
    }))
    return c.json({ ok: true, cases })
  } catch (e) {
    console.error('[buyback/cases]', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.post('/buyback/cases/:id/accept', async c => {
  try {
    const sessionUser = await getSessionUser(c.env.DB, c.req.header('X-Session-Token'))
    if (!sessionUser) return c.json({ error: 'login_required' }, 401)

    const ip = c.req.header('CF-Connecting-IP')
    if (!checkRateLimit(ip, buybackAcceptRateLimits, 10, 1)) {
      return c.json({ error: 'rate_limit_exceeded', message: 'Too many attempts. Please try again in a minute.' }, 429)
    }

    const prepared = await prepareBuybackAccept(c.env.DB, {
      caseId: c.req.param('id'),
      userId: sessionUser.user_id
    })
    if (!prepared.ok) {
      const messages = {
        not_found: 'That list could not be found.',
        already_accepted: 'You have already agreed to this offer.',
        no_offer: 'There is no offer to agree to on this list.'
      }
      const status = prepared.error === 'not_found' ? 404 : 409
      return c.json({ error: prepared.error, message: messages[prepared.error] || 'That offer could not be accepted.' }, status)
    }

    const sent = await sendBuybackCustomerEmail(c.env, {
      to: 'admin@dicebastion.com',
      copy: prepared.copy,
      caseId: prepared.case.id,
      emailType: 'buyback_offer_accepted',
      replyTo: sessionUser.email
    })
    if (!emailWentOut(sent)) {
      return c.json({
        error: 'email_failed',
        message: 'We could not email the shop, so your answer was not saved. Please try again.'
      }, 502)
    }

    const saved = await saveBuybackAccept(c.env.DB, {
      caseId: prepared.case.id,
      userId: sessionUser.user_id,
      nowIso: toIso(new Date())
    })
    if (!saved.ok) {
      return c.json({
        error: saved.error || 'case_changed',
        message: 'The shop was emailed, but the list could not be updated. Refresh the page before agreeing again.'
      }, 409)
    }
    return c.json({ ok: true, case: { id: saved.case.id, status: saved.case.status, agreed_value_pence: saved.case.agreed_value_pence } })
  } catch (e) {
    console.error('[buyback/accept]', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.post('/buyback/cases', async c => {
  try {
    const sessionUser = await getSessionUser(c.env.DB, c.req.header('X-Session-Token'))
    if (!sessionUser) return c.json({ error: 'login_required' }, 401)

    const ip = c.req.header('CF-Connecting-IP')
    if (!checkRateLimit(ip, buybackSubmitRateLimits, 5, 1)) {
      return c.json({ error: 'rate_limit_exceeded' }, 429)
    }

    const body = await c.req.json().catch(() => ({}))
    if (!body.tos_accepted) {
      return c.json({ error: 'tos_required', message: 'You must accept the buyback terms before submitting.' }, 400)
    }

    const items = Array.isArray(body.items) ? body.items : []
    if (!items.length || items.length > 100) {
      return c.json({ error: 'invalid_items', message: 'Submit between 1 and 100 cards.' }, 400)
    }

    const customerNotes = clampStr(body.customer_notes || '', 2000)
    const now = toIso(new Date())
    const normalized = []
    const games = new Set()

    for (const raw of items) {
      const game = String(raw.game_system || '').toLowerCase()
      if (!['mtg', 'riftbound'].includes(game)) {
        return c.json({ error: 'invalid_game', message: 'Each item must be mtg or riftbound.' }, 400)
      }
      if (game === 'riftbound' && !isRiftboundSearchConfigured(c.env)) {
        return c.json({
          error: 'riftbound_not_configured',
          message: 'Riftbound buyback submissions are not available until card search is configured.'
        }, 503)
      }
      const cardName = clampStr(raw.card_name || '', 200).trim()
      if (!cardName) return c.json({ error: 'card_name_required' }, 400)
      const condition = String(raw.condition || 'EX').toUpperCase()
      const language = String(raw.language || 'EN').toUpperCase()
      if (!BUYBACK_CONDITION_CODES.has(condition)) {
        return c.json({ error: 'invalid_condition' }, 400)
      }
      if (!BUYBACK_LANGUAGE_CODES.has(language)) {
        return c.json({ error: 'invalid_language' }, 400)
      }
      games.add(game)
      normalized.push({
        game_system: game,
        external_id: clampStr(raw.external_id || '', 120) || null,
        card_name: cardName,
        set_code: clampStr(raw.set_code || '', 40) || null,
        set_name: clampStr(raw.set_name || '', 120) || null,
        collector_number: clampStr(raw.collector_number || '', 40) || null,
        image_url: clampStr(raw.image_url || '', 500) || null,
        condition,
        language,
        notes: clampStr(raw.notes || '', 500) || null
      })
    }

    const insertCase = await c.env.DB.prepare(`
      INSERT INTO buyback_cases (
        user_id, status, tos_accepted_at, game_systems_json, customer_notes, created_at, updated_at
      ) VALUES (?, 'submitted', ?, ?, ?, ?, ?)
    `).bind(
      sessionUser.user_id,
      now,
      JSON.stringify([...games]),
      customerNotes || null,
      now,
      now
    ).run()

    const caseId = insertCase.meta?.last_row_id
    if (!caseId) return c.json({ error: 'case_creation_failed' }, 500)

    const stmts = normalized.map(item =>
      c.env.DB.prepare(`
        INSERT INTO buyback_case_items (
          case_id, game_system, external_id, card_name, set_code, set_name,
          collector_number, image_url, condition, language, notes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).bind(
        caseId,
        item.game_system,
        item.external_id,
        item.card_name,
        item.set_code,
        item.set_name,
        item.collector_number,
        item.image_url,
        item.condition,
        item.language,
        item.notes,
        now
      )
    )
    await c.env.DB.batch(stmts)

    const notifyTo = c.env.BUYBACK_NOTIFY_EMAIL || c.env.SUPPORT_CONTACT_EMAIL || 'admin@dicebastion.com'
    const itemLines = normalized
      .slice(0, 40)
      .map((it, i) => {
        const printing = [
          it.set_name,
          it.set_code ? String(it.set_code).toUpperCase() : '',
          it.collector_number ? `#${it.collector_number}` : ''
        ].filter(Boolean).join(' ')
        return `${i + 1}. [${it.game_system}] ${it.card_name} (${it.condition}/${it.language})${printing ? `, ${printing}` : ''}`
      })
      .join('\n')
    const more = normalized.length > 40 ? `\n…and ${normalized.length - 40} more` : ''

    try {
      await sendEmail(c.env, {
        to: notifyTo,
        subject: `Buyback case #${caseId} from ${sessionUser.email}`,
        text: [
          `New buyback submission #${caseId}`,
          `User: ${sessionUser.name || ''} <${sessionUser.email}> (id ${sessionUser.user_id})`,
          `Games: ${[...games].join(', ')}`,
          `Items: ${normalized.length}`,
          customerNotes ? `Customer notes: ${customerNotes}` : '',
          '',
          itemLines + more,
          '',
          'Review it under Trade-ins in the admin dashboard.'
        ].filter(Boolean).join('\n'),
        html: `<p><strong>New buyback submission #${caseId}</strong></p>
<p>User: ${escapeHtml(clampStr(sessionUser.name || '', 80))} &lt;${escapeHtml(sessionUser.email)}&gt; (id ${sessionUser.user_id})</p>
<p>Games: ${[...games].join(', ')} · Items: ${normalized.length}</p>
${customerNotes ? `<p>Customer notes: ${escapeHtml(customerNotes)}</p>` : ''}
<pre style="white-space:pre-wrap;font-size:13px;">${escapeHtml(itemLines + more)}</pre>
<p>Review the list under Trade-ins in the admin dashboard.</p>`,
        emailType: 'buyback_case_submitted',
        relatedId: caseId,
        relatedType: 'buyback_case',
        metadata: { case_id: caseId, user_id: sessionUser.user_id }
      })
    } catch (mailErr) {
      console.error('[buyback] staff notify failed:', mailErr)
    }

    return c.json({
      ok: true,
      case_id: caseId,
      status: 'submitted',
      item_count: normalized.length,
      message: 'Thanks, we have your list. We will look through it and email you an offer within a few days.'
    })
  } catch (e) {
    console.error('[buyback/cases POST]', e)
    return c.json({ error: 'internal_error', message: String(e?.message || e) }, 500)
  }
})

const BUYBACK_ADMIN_ERRORS = {
  case_closed: 'This list is already finished, so an offer cannot be sent.',
  invalid_amount: 'Enter an amount in pounds, such as 12.50. The most we can add here is £20,000.',
  invalid_note: 'The note is too long. Keep it under 2,000 characters.',
  offer_required: 'Send an offer before adding store credit.',
  already_completed: 'Store credit has already been added for this list.',
  already_rejected: 'This list has already been rejected.',
  invalid_message: 'Write a short message for the customer, at least 10 characters.',
  not_found: 'That list could not be found.',
  case_changed: 'The email was sent, but the list changed before it could be updated. Refresh it before trying again.',
  email_failed: 'The email did not send, so the list was left unchanged.',
  invalid_rate: 'Enter a trade-in rate from 30 to 150.',
  invalid_fx: 'Enter how many pounds one unit of the file currency is worth, such as 0.85.',
  empty_csv: 'That file has no cards.',
  bad_csv: 'Use a ManaBox card list. It needs Name, Quantity and Purchase price columns.',
  mixed_currency: 'Every row in the file needs the same purchase currency.',
  no_prices: 'None of the rows have a purchase price, so there is nothing to offer.',
  too_many_rows: 'This file has more than 400 cards. Split it and import the parts separately.',
  total_too_high: 'This offer is above £20,000. Lower the rate or split the list.',
  invalid_email: 'Enter the customer email address.',
  customer_not_found: 'That member could not be found.',
  csv_too_large: 'That file is too large.',
  invalid_email_draft: 'The email draft needs to be at least 10 characters and under 8,000.',
  invalid_subject: 'Keep the subject under 140 characters.'
}

function buybackAdminError(result, fallbackStatus = 400) {
  const error = result?.error || 'internal_error'
  const status = error === 'not_found' ? 404
    : error === 'email_failed' ? 502
    : ['case_closed', 'offer_required', 'already_completed', 'already_rejected', 'case_changed'].includes(error) ? 409
    : fallbackStatus
  return { body: { error, message: BUYBACK_ADMIN_ERRORS[error] || 'That action could not be completed.' }, status }
}

function buybackReplyTo(env) {
  return env.SUPPORT_CONTACT_EMAIL || env.MAILERSEND_FROM_EMAIL || 'admin@dicebastion.com'
}

async function sendBuybackCustomerEmail(env, { to, copy, caseId, emailType, replyTo = null }) {
  const html = createEmailTemplate({
    headerTitle: copy.headerTitle,
    content: copy.htmlInner
  })
  return sendEmail(env, {
    to,
    subject: copy.subject,
    text: copy.text,
    html,
    replyTo: replyTo || buybackReplyTo(env),
    emailType,
    relatedId: caseId,
    relatedType: 'buyback_case'
  })
}

function emailWentOut(result) {
  return !!(result && result.success === true)
}

function buybackCustomerEmail(value) {
  const email = String(value || '').trim()
  if (email.length < 3 || email.length > 200) return ''
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return ''
  return email
}

app.get('/admin/buyback/customers', requireAdmin, async c => {
  try {
    const q = String(c.req.query('q') || '').trim().slice(0, 80)
    if (q.length < 2) return c.json({ ok: true, customers: [] })
    const like = `%${q.replace(/[%_]/g, '')}%`
    const { results } = await c.env.DB.prepare(`
      SELECT user_id, name, email
      FROM users
      WHERE LOWER(email) LIKE LOWER(?) OR LOWER(IFNULL(name, '')) LIKE LOWER(?)
      ORDER BY name
      LIMIT 15
    `).bind(like, like).all()
    return c.json({ ok: true, customers: results || [] })
  } catch (e) {
    console.error('[admin/buyback] customers', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.post('/admin/buyback/cases/import', requireAdmin, async c => {
  try {
    const body = await c.req.json().catch(() => ({}))
    const csv = String(body.csv || '')
    if (csv.length > 1_000_000) {
      const err = buybackAdminError({ error: 'csv_too_large' })
      return c.json(err.body, err.status)
    }
    const priced = priceTradeInCsv(csv, {
      ratePercent: body.rate_percent,
      gbpPerUnit: body.gbp_per_unit
    })
    if (!priced.ok) {
      const err = buybackAdminError(priced)
      return c.json(err.body, err.status)
    }
    const previewCopy = buybackListQuoteCopy({
      name: body.name,
      amountPence: priced.totalPence,
      ratePercent: priced.ratePercent,
      currency: priced.currency,
      gbpPerUnit: priced.gbpPerUnit,
      lines: priced.lines
    })
    if (body.send !== true) {
      return c.json({
        ok: true,
        preview: true,
        currency: priced.currency,
        rate_percent: priced.ratePercent,
        gbp_per_unit: priced.gbpPerUnit,
        total_pence: priced.totalPence,
        line_count: priced.lineCount,
        card_count: priced.cardCount,
        email_subject: previewCopy.subject,
        email_draft: previewCopy.draft,
        lines: priced.lines.map(line => ({
          card_name: line.card_name,
          set_name: line.set_name,
          set_code: line.set_code,
          collector_number: line.collector_number,
          condition: line.condition,
          language: line.language,
          quantity: line.quantity,
          list_price: line.list_price,
          offer_pence: line.offer_pence,
          notes: line.notes
        }))
      })
    }
    const overrides = tradeInEmailOverrides(body)
    if (!overrides.ok) {
      const err = buybackAdminError(overrides)
      return c.json(err.body, err.status)
    }

    let user = null
    const userId = Number(body.user_id)
    if (Number.isInteger(userId) && userId > 0) {
      user = await c.env.DB.prepare('SELECT user_id, email, name FROM users WHERE user_id = ?').bind(userId).first()
      if (!user) {
        const err = buybackAdminError({ error: 'customer_not_found' })
        return c.json(err.body, err.status)
      }
    } else {
      const email = buybackCustomerEmail(body.email)
      if (!email) {
        const err = buybackAdminError({ error: 'invalid_email' })
        return c.json(err.body, err.status)
      }
      const name = String(body.name || '').trim().slice(0, 80)
      user = await getOrCreateIdentity(c.env.DB, email, name)
    }
    const ownerId = Number(user.user_id || user.id)
    const now = toIso(new Date())
    const created = await createStaffBuybackCase(c.env.DB, { userId: ownerId, priced, nowIso: now })
    if (!created.ok) {
      const err = buybackAdminError(created)
      return c.json(err.body, err.status)
    }

    const copy = buybackListQuoteCopy({
      name: user.name,
      amountPence: priced.totalPence,
      caseId: created.caseId,
      ratePercent: priced.ratePercent,
      currency: priced.currency,
      gbpPerUnit: priced.gbpPerUnit,
      lines: priced.lines,
      message: overrides.message,
      subject: overrides.subject
    })
    let sent = null
    try {
      sent = await sendBuybackCustomerEmail(c.env, {
        to: user.email,
        copy,
        caseId: created.caseId,
        emailType: 'buyback_offer'
      })
    } catch (mailErr) {
      console.error('[admin/buyback] import email', mailErr)
    }
    if (!emailWentOut(sent)) {
      return c.json({
        ok: true,
        email_sent: false,
        case_id: created.caseId,
        message: 'The list was saved, but the email did not send. Open the list and use Send offer.'
      })
    }
    const saved = await saveBuybackOffer(c.env.DB, {
      caseId: created.caseId,
      amountPence: priced.totalPence,
      note: tradeInOfferNote(priced),
      nowIso: now
    })
    if (!saved.ok) {
      const err = buybackAdminError(saved)
      return c.json(err.body, err.status)
    }
    return c.json({ ok: true, email_sent: true, case_id: created.caseId, case: saved.case })
  } catch (e) {
    console.error('[admin/buyback] import', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

async function sendBuybackAccountSetup(env, db, user, caseId) {
  const resetToken = crypto.randomUUID() + '-' + crypto.randomUUID()
  const now = new Date()
  const tokenExpiry = toIso(new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000))
  const created = toIso(now)
  try {
    await db.prepare(`
      INSERT INTO password_reset_tokens (user_id, token, expires_at, used, email_sent, source, created_at)
      VALUES (?, ?, ?, 0, 1, 'buyback', ?)
    `).bind(user.user_id, resetToken, tokenExpiry, created).run()
  } catch (_) {
    await db.prepare(`
      INSERT INTO password_reset_tokens (user_id, token, expires_at, used, created_at)
      VALUES (?, ?, ?, 0, ?)
    `).bind(user.user_id, resetToken, tokenExpiry, created).run()
  }
  const setupLink = `${siteUrl(env)}/reset-password?token=${resetToken}`
  const copy = buybackAccountSetupCopy({ name: user.name, email: user.email, setupLink })
  const sent = await sendBuybackCustomerEmail(env, {
    to: user.email,
    copy,
    caseId,
    emailType: 'buyback_account_setup'
  })
  return emailWentOut(sent)
}

app.get('/admin/buyback/cases', requireAdmin, async c => {
  try {
    const cases = await listBuybackCases(c.env.DB, { status: String(c.req.query('status') || '') })
    return c.json({ ok: true, cases })
  } catch (e) {
    console.error('[admin/buyback] list', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.get('/admin/buyback/cases/:id/pdf', requireAdmin, async c => {
  try {
    const detail = await getBuybackCaseDetail(c.env.DB, c.req.param('id'))
    if (!detail) return c.json({ error: 'not_found', message: BUYBACK_ADMIN_ERRORS.not_found }, 404)
    const pdf = buildBuybackListPdf(detail)
    return new Response(pdf, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="trade-in-${detail.case.id}.pdf"`
      }
    })
  } catch (e) {
    console.error('[admin/buyback] pdf', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.get('/admin/buyback/cases/:id', requireAdmin, async c => {
  try {
    const detail = await getBuybackCaseDetail(c.env.DB, c.req.param('id'))
    if (!detail) return c.json({ error: 'not_found', message: BUYBACK_ADMIN_ERRORS.not_found }, 404)
    return c.json({ ok: true, ...detail })
  } catch (e) {
    console.error('[admin/buyback] detail', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.post('/admin/buyback/cases/:id/offer', requireAdmin, async c => {
  try {
    const body = await c.req.json().catch(() => ({}))
    const amountPence = parseBuybackPounds(body.amount)
    const prepared = await prepareBuybackOffer(c.env.DB, {
      caseId: c.req.param('id'),
      amountPence,
      note: body.note
    })
    if (!prepared.ok) {
      const err = buybackAdminError(prepared)
      return c.json(err.body, err.status)
    }
    const sent = await sendBuybackCustomerEmail(c.env, {
      to: prepared.case.user_email,
      copy: prepared.copy,
      caseId: prepared.case.id,
      emailType: 'buyback_offer'
    })
    if (!emailWentOut(sent)) {
      const err = buybackAdminError({ error: 'email_failed' })
      return c.json(err.body, err.status)
    }
    const saved = await saveBuybackOffer(c.env.DB, {
      caseId: prepared.case.id,
      amountPence: prepared.amountPence,
      note: prepared.note,
      nowIso: toIso(new Date())
    })
    if (!saved.ok) {
      const err = buybackAdminError(saved)
      return c.json(err.body, err.status)
    }
    return c.json({ ok: true, email_sent: true, case: saved.case })
  } catch (e) {
    console.error('[admin/buyback] offer', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.post('/admin/buyback/cases/:id/reject', requireAdmin, async c => {
  try {
    const body = await c.req.json().catch(() => ({}))
    const prepared = await prepareBuybackReject(c.env.DB, {
      caseId: c.req.param('id'),
      message: body.message
    })
    if (!prepared.ok) {
      const err = buybackAdminError(prepared)
      return c.json(err.body, err.status)
    }
    const sent = await sendBuybackCustomerEmail(c.env, {
      to: prepared.case.user_email,
      copy: prepared.copy,
      caseId: prepared.case.id,
      emailType: 'buyback_reject'
    })
    if (!emailWentOut(sent)) {
      const err = buybackAdminError({ error: 'email_failed' })
      return c.json(err.body, err.status)
    }
    const saved = await saveBuybackReject(c.env.DB, {
      caseId: prepared.case.id,
      message: prepared.message,
      nowIso: toIso(new Date())
    })
    if (!saved.ok) {
      const err = buybackAdminError(saved)
      return c.json(err.body, err.status)
    }
    return c.json({ ok: true, email_sent: true, case: saved.case })
  } catch (e) {
    console.error('[admin/buyback] reject', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.post('/admin/buyback/cases/:id/credit', requireAdmin, async c => {
  try {
    // Accepts JSON { amount, csv?, filename? } or multipart/form-data with an
    // `amount` field and an optional `csv` file — the ManaBox export of the
    // cards actually received, imported into card_listings (and synced onto
    // the shop) when the trade-in is finalised.
    const contentType = c.req.header('content-type') || ''
    let amountRaw
    let csvText = null
    let csvName = 'trade-in.csv'
    if (contentType.includes('multipart/form-data')) {
      const fd = await c.req.formData().catch(() => null)
      if (!fd) return c.json({ error: 'bad_multipart' }, 400)
      amountRaw = fd.get('amount')
      const f = fd.get('csv')
      if (f && typeof f === 'object' && typeof f.text === 'function') {
        csvText = await f.text()
        csvName = String(f.name || csvName).slice(0, 200)
      } else if (typeof f === 'string' && f.trim()) {
        csvText = f
      }
    } else {
      const body = await c.req.json().catch(() => ({}))
      amountRaw = body.amount
      if (body.csv && String(body.csv).trim()) {
        csvText = String(body.csv)
        csvName = String(body.filename || csvName).slice(0, 200)
      }
    }
    const admin = c.get('adminUser')
    const caseId = c.req.param('id')
    const issued = await issueBuybackCredit(c.env.DB, {
      caseId,
      amountPence: parseBuybackPounds(amountRaw),
      createdBy: admin?.email || 'admin',
      nowIso: toIso(new Date())
    })
    if (!issued.ok) {
      const err = buybackAdminError(issued)
      return c.json(err.body, err.status)
    }
    // Finalised with a card list: import the received cards as listings.
    let importResult = null
    if (!issued.already && csvText && csvText.trim()) {
      const parsed = parseListingCsv(csvText)
      if (!parsed.ok) {
        importResult = { error: parsed.error }
      } else {
        const importId = await recordImport(c.env, {
          sender: admin?.email || 'admin',
          recipient: `buyback_case:${caseId}`,
          subject: `Trade-in case #${caseId} — ${csvName}`,
          channel: 'tradein',
          file_names: [csvName],
          status: 'processing'
        })
        const result = await upsertListings(c.env, parsed.lines, { source: 'tradein', importId })
        const errors = [...(parsed.errors || []), ...(result.errors || [])]
        await updateImport(c.env, importId, {
          rows_seen: parsed.lines.length,
          rows_upserted: result.upserted,
          rows_skipped: result.skipped,
          rows_added: result.added,
          rows_updated: result.updated,
          status: errors.length ? 'partial' : 'ok',
          errors
        })
        importResult = {
          import_id: importId,
          rows_seen: parsed.lines.length,
          rows_added: result.added,
          rows_updated: result.updated,
          rows_skipped: result.skipped,
          errors
        }
      }
    }
    let emailSent = true
    let accountSetupSent = null
    if (!issued.already && issued.copy && issued.case?.user_email) {
      try {
        const sent = await sendBuybackCustomerEmail(c.env, {
          to: issued.case.user_email,
          copy: issued.copy,
          caseId: issued.case.id,
          emailType: 'buyback_credit'
        })
        emailSent = emailWentOut(sent)
      } catch (mailErr) {
        console.error('[admin/buyback] credit email', mailErr)
        emailSent = false
      }
      let setupUser = null
      try {
        const user = await c.env.DB.prepare(
          'SELECT user_id, email, name, password_hash FROM users WHERE user_id = ?'
        ).bind(issued.case.user_id).first()
        if (user && !user.password_hash) setupUser = user
      } catch (lookupErr) {
        console.error('[admin/buyback] account lookup', lookupErr)
      }
      if (setupUser) {
        try {
          accountSetupSent = await sendBuybackAccountSetup(c.env, c.env.DB, setupUser, issued.case.id)
        } catch (setupErr) {
          console.error('[admin/buyback] account setup', setupErr)
          accountSetupSent = false
        }
      }
    }
    return c.json({
      ok: true,
      already: !!issued.already,
      email_sent: issued.already ? null : emailSent,
      account_setup_sent: accountSetupSent,
      case: issued.case,
      import: importResult
    })
  } catch (e) {
    console.error('[admin/buyback] credit', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

// ==================== SHOP CHECKOUT ====================

const shopCheckoutRateLimits = new Map()
const shopPromoQuoteRateLimits = new Map()

app.post('/shop/promo/quote', async c => {
  try {
    const ip = c.req.header('CF-Connecting-IP')
    if (!checkRateLimit(ip, shopPromoQuoteRateLimits, 30, 1)) {
      return c.json({ error: 'rate_limit_exceeded', message: 'Too many requests. Try again shortly.' }, 429)
    }

    const body = await c.req.json().catch(() => ({}))
    const { email, items, promo_code: promoCodeRaw, delivery_method: deliveryMethod } = body

    if (!items?.length) {
      return c.json({ error: 'missing_items' }, 400)
    }
    if (!['collection', 'delivery'].includes(deliveryMethod || '')) {
      return c.json({ error: 'invalid_delivery_method' }, 400)
    }

    const checkoutEmail = clampStr(email || '', 320).trim()
    if (email && (!EMAIL_RE.test(checkoutEmail) || checkoutEmail.length > 320)) {
      return c.json({ error: 'invalid_email' }, 400)
    }

    const orderLines = []
    let subtotal = 0
    let resolvedCurrency = null

    for (const item of items) {
      const productId = parseInt(item.product_id ?? item.id, 10)
      const quantity = Math.min(99, Math.max(1, parseInt(item.quantity, 10) || 1))
      if (!(productId > 0)) return c.json({ error: 'invalid_item' }, 400)

      const product = await c.env.DB.prepare(
        'SELECT id, name, price, currency, stock_quantity, category, is_card, card_listing_id FROM products WHERE id = ? AND is_active = 1'
      ).bind(productId).first()
      if (!product) return c.json({ error: `product_not_found: ${productId}` }, 400)
      if (rejectPriceOnRequestCard(product)) {
        return c.json({ error: `price_on_request: ${product.name}`, message: `${product.name} has no online price — ask in store.` }, 400)
      }
      const stockQty = Number(product.stock_quantity || 0)
      if (stockQty < quantity) {
        return c.json({ error: `insufficient_stock: ${product.name}` }, 400)
      }

      const cur = product.currency || 'GBP'
      if (resolvedCurrency === null) resolvedCurrency = cur
      else if (cur !== resolvedCurrency) return c.json({ error: 'mixed_currency_not_supported' }, 400)

      const unitPrice = Number(product.price)
      const lineSubtotal = unitPrice * quantity
      subtotal += lineSubtotal
      orderLines.push({
        product_id: product.id,
        product_name: product.name,
        quantity,
        unit_price: unitPrice,
        subtotal: lineSubtotal,
        category: normalizeProductCategoryField(product.category) || ''
      })
    }

    const shippingPence = deliveryMethod === 'delivery' ? 400 : 0
    const now = toIso(new Date())

    if (!normalizePromoCodeInput(promoCodeRaw)) {
      return c.json({
        ok: true,
        promo_applied: false,
        subtotal_pence: subtotal,
        discount_pence: 0,
        shipping_pence: shippingPence,
        total_pence: subtotal + shippingPence
      })
    }

    const promo = await validateAndComputeShopPromo(c.env.DB, {
      promoCodeInput: promoCodeRaw,
      checkoutEmail,
      orderLines,
      subtotalPence: subtotal,
      nowIso: now
    })

    if (!promo.ok) {
      return c.json({
        ok: false,
        promo_applied: false,
        error: promo.error,
        subtotal_pence: subtotal,
        shipping_pence: shippingPence,
        total_pence: subtotal + shippingPence
      }, 400)
    }

    const rawTotal = subtotal + shippingPence - promo.discountPence
    const totalAfter = rawTotal >= SHOP_MIN_PAYMENT_PENCE ? rawTotal : null
    return c.json({
      ok: true,
      promo_applied: true,
      promo_label: promo.promoRow?.label || promo.promoCodeSnap,
      subtotal_pence: subtotal,
      discount_pence: promo.discountPence,
      shipping_pence: shippingPence,
      total_pence: totalAfter,
      total_below_minimum: totalAfter == null,
      minimum_total_pence: SHOP_MIN_PAYMENT_PENCE
    })
  } catch (e) {
    console.error('[shop/promo/quote] Error:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

app.post('/shop/checkout', async c => {
  try {
    const ip = c.req.header('CF-Connecting-IP')
    if (!checkRateLimit(ip, shopCheckoutRateLimits, 8, 1)) {
      return c.json({ error: 'rate_limit_exceeded', message: 'Too many checkout attempts. Try again shortly.' }, 429)
    }

    const body = await c.req.json().catch(() => ({}))
    const {
      email,
      name,
      items,
      shipping_address: shippingAddressRaw,
      delivery_method: deliveryMethod,
      notes,
      consent_at: consentAt,
      promo_code: promoCodeRaw
    } = body

    if (!email || !name || !items?.length || !consentAt) {
      return c.json({ error: 'missing_required_fields' }, 400)
    }
    if (!['collection', 'delivery'].includes(deliveryMethod || '')) {
      return c.json({ error: 'invalid_delivery_method' }, 400)
    }
    if (deliveryMethod === 'delivery' && (!shippingAddressRaw || !shippingAddressRaw.line1)) {
      return c.json({ error: 'shipping_address_required_for_delivery' }, 400)
    }
    if (!EMAIL_RE.test(email) || String(email).length > 320) {
      return c.json({ error: 'invalid_email' }, 400)
    }

    const orderItemsPayload = []
    const promoLines = []
    let subtotal = 0
    let resolvedCurrency = null

    for (const item of items) {
      const productId = parseInt(item.product_id ?? item.id, 10)
      const quantity = Math.min(99, Math.max(1, parseInt(item.quantity, 10) || 1))
      if (!(productId > 0)) return c.json({ error: 'invalid_item' }, 400)

      const product = await c.env.DB.prepare(
        'SELECT id, name, price, currency, stock_quantity, category, is_card, card_listing_id FROM products WHERE id = ? AND is_active = 1'
      ).bind(productId).first()
      if (!product) return c.json({ error: `product_not_found: ${productId}` }, 400)
      if (rejectPriceOnRequestCard(product)) {
        return c.json({ error: `price_on_request: ${product.name}`, message: `${product.name} has no online price — ask in store.` }, 400)
      }
      const stockQty = Number(product.stock_quantity || 0)
      if (stockQty < quantity) {
        return c.json({ error: `insufficient_stock: ${product.name}` }, 400)
      }

      const cur = product.currency || 'GBP'
      if (resolvedCurrency === null) resolvedCurrency = cur
      else if (cur !== resolvedCurrency) return c.json({ error: 'mixed_currency_not_supported' }, 400)

      const unitPrice = Number(product.price)
      const lineSubtotal = unitPrice * quantity
      subtotal += lineSubtotal
      orderItemsPayload.push({
        product_id: product.id,
        product_name: product.name,
        quantity,
        unit_price: unitPrice,
        subtotal: lineSubtotal
      })
      promoLines.push({
        product_id: product.id,
        category: normalizeProductCategoryField(product.category) || '',
        subtotal: lineSubtotal
      })
    }

    const shippingPence = deliveryMethod === 'delivery' ? 400 : 0
    const taxPence = 0
    const now = toIso(new Date())

    let discountPence = 0
    let promoRowId = null
    let promoCodeSnap = null

    if (normalizePromoCodeInput(promoCodeRaw)) {
      const promo = await validateAndComputeShopPromo(c.env.DB, {
        promoCodeInput: promoCodeRaw,
        checkoutEmail: clampStr(email, 320).trim(),
        orderLines: promoLines,
        subtotalPence: subtotal,
        nowIso: now
      })
      if (!promo.ok) {
        return c.json({ error: promo.error, message: promo.error }, 400)
      }
      discountPence = promo.discountPence
      promoRowId = promo.promoRow?.id ?? null
      promoCodeSnap = promo.promoCodeSnap || null
    }

    let totalPence = subtotal + shippingPence + taxPence - discountPence
    if (totalPence < 0) totalPence = 0

    const sessionUser = await getSessionUser(c.env.DB, c.req.header('X-Session-Token'))
    const applyCreditRequested = body.apply_store_credit !== false && !!sessionUser
    let creditAppliedPence = 0
    let cardDuePence = totalPence

    if (sessionUser && applyCreditRequested) {
      await releaseAbandonedCreditReservations(c.env.DB, c.env, { userId: sessionUser.user_id, olderThanMinutes: 2, limit: 5 })
        .catch(err => console.error('[shop/checkout] credit release sweep failed:', err))
      const balance = await getStoreCreditBalance(c.env.DB, sessionUser.user_id)
      const split = computeCreditSplit(totalPence, balance, true)
      creditAppliedPence = split.creditAppliedPence
      cardDuePence = split.cardDuePence
    }

    // Card path still requires SumUp minimum when charging a card.
    if (cardDuePence > 0 && cardDuePence < SHOP_MIN_PAYMENT_PENCE) {
      return c.json({
        error: 'checkout_total_below_minimum',
        message: `Card charge must be at least £${(SHOP_MIN_PAYMENT_PENCE / 100).toFixed(2)}. Adjust items or use enough store credit to cover the order in full.`,
        minimum_pence: SHOP_MIN_PAYMENT_PENCE,
        computed_total_pence: totalPence,
        card_due_pence: cardDuePence,
        credit_applied_pence: creditAppliedPence
      }, 400)
    }
    // Credit-only is allowed for any positive total; zero-total after promo is not a valid paid order.
    if (cardDuePence === 0 && totalPence <= 0) {
      return c.json({
        error: 'checkout_total_below_minimum',
        message: `Order total must be at least £${(SHOP_MIN_PAYMENT_PENCE / 100).toFixed(2)} after promotions.`,
        minimum_pence: SHOP_MIN_PAYMENT_PENCE,
        computed_total_pence: totalPence
      }, 400)
    }
    if (cardDuePence > 0 && totalPence < SHOP_MIN_PAYMENT_PENCE && creditAppliedPence === 0) {
      return c.json({
        error: 'checkout_total_below_minimum',
        message: `Order total must be at least £${(SHOP_MIN_PAYMENT_PENCE / 100).toFixed(2)} after promotions. Reduce the discount or add items.`,
        minimum_pence: SHOP_MIN_PAYMENT_PENCE,
        computed_total_pence: totalPence
      }, 400)
    }

    const currencyResolved = resolvedCurrency || 'GBP'

    const orderNumber = `ORD-${crypto.randomUUID()}`
    const notesExtra = `[delivery:${deliveryMethod}]${notes ? ` ${clampStr(notes, 500)}` : ''}`
    const shipJson = shippingAddressRaw ? JSON.stringify({
      line1: clampStr(shippingAddressRaw.line1, 180),
      line2: clampStr(shippingAddressRaw.line2 || '', 180),
      city: clampStr(shippingAddressRaw.city, 120),
      postcode: clampStr(shippingAddressRaw.postcode, 40),
      country: clampStr(shippingAddressRaw.country || 'GI', 4)
    }) : null

    const checkoutEmail = clampStr(email, 320).trim()
    const orderUserId = sessionUser?.user_id ?? null

    let checkoutId = null
    if (cardDuePence > 0) {
      const checkout = await createCheckout(c.env, {
        amount: cardDuePence / 100,
        currency: currencyResolved,
        orderRef: orderNumber,
        title: `Dice Bastion Shop – ${orderItemsPayload.length} item(s)`,
        description: formatShopCheckoutDescription(orderItemsPayload, {
          deliveryMethod,
          promoCode: promoCodeSnap
        }),
        redirectUrl: `${shopUrl(c.env)}/order-confirmation?order=${encodeURIComponent(orderNumber)}&email=${encodeURIComponent(checkoutEmail)}`,
        webhookUrl: `${siteUrl(c.env)}/api/webhooks/sumup`
      })
      if (!checkout?.id) return c.json({ error: 'sumup_checkout_failed' }, 502)
      checkoutId = checkout.id
    }

    const insertOrder = await c.env.DB.prepare(`
      INSERT INTO orders (
        order_number, user_id, email, name, status,
        subtotal, tax, shipping, total, currency,
        payment_status, checkout_id,
        shipping_address, billing_address, notes,
        promo_code_id, discount_pence, promo_code_applied,
        credit_applied_pence, card_charged_pence,
        payment_method, sale_channel, delivery_status,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      orderNumber,
      orderUserId,
      clampStr(email, 320).trim(),
      clampStr(name, 200),
      'pending',
      subtotal,
      taxPence,
      shippingPence,
      totalPence,
      resolvedCurrency,
      'pending',
      checkoutId,
      shipJson,
      shipJson,
      clampStr(notesExtra, 1000),
      promoRowId,
      discountPence,
      promoCodeSnap,
      creditAppliedPence,
      cardDuePence,
      cardDuePence === 0 ? 'store_credit' : 'sumup',
      'online',
      'undelivered',
      now,
      now
    ).run()

    const orderId = insertOrder.meta?.last_row_id
    if (!orderId) {
      console.error('[shop/checkout] INSERT returned no row id')
      return c.json({ error: 'order_creation_failed' }, 500)
    }

    const batchStatements = orderItemsPayload.map(r =>
      c.env.DB.prepare(`
        INSERT INTO order_items (order_id, product_id, product_name, quantity, unit_price, subtotal)
        VALUES (?, ?, ?, ?, ?, ?)
      `).bind(orderId, r.product_id, r.product_name, r.quantity, r.unit_price, r.subtotal)
    )
    if (batchStatements.length) await c.env.DB.batch(batchStatements)

    // Reserve store credit at checkout create; completion re-settles, decline or abandonment releases.
    if (creditAppliedPence > 0 && orderUserId) {
      const debit = await settleShopOrderCredit(c.env.DB, {
        userId: orderUserId,
        orderNumber,
        targetPence: creditAppliedPence
      })
      if (!debit.ok) {
        await c.env.DB.prepare(
          `UPDATE orders SET status = 'cancelled', payment_status = 'failed', updated_at = ? WHERE id = ?`
        ).bind(now, orderId).run()
        return c.json({ error: 'insufficient_credit', message: 'Store credit could not be applied. Refresh and try again.' }, 409)
      }
    }

    // Credit-only: complete immediately (no SumUp widget).
    if (cardDuePence === 0) {
      const orderRow = await c.env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(orderId).first()
      await completePaidShopOrder(c.env.DB, c.env, orderRow, `CREDIT-${orderNumber}`)
      return c.json({
        success: true,
        order_number: orderNumber,
        checkoutId: null,
        paid_with_credit_only: true,
        discount_pence: discountPence,
        promo_applied: !!promoCodeSnap,
        credit_applied_pence: creditAppliedPence,
        card_charged_pence: 0
      })
    }

    return c.json({
      success: true,
      order_number: orderNumber,
      checkoutId,
      currency: currencyResolved,
      discount_pence: discountPence,
      promo_applied: !!promoCodeSnap,
      credit_applied_pence: creditAppliedPence,
      card_charged_pence: cardDuePence
    })
  } catch (e) {
    console.error('[shop/checkout] Error:', e)
    return c.json({ error: 'internal_error', message: String(e?.message || e) }, 500)
  }
})

app.post('/shop/confirm-payment/:orderNumber', async c => {
  try {
    const orderNumber = c.req.param('orderNumber')
    if (!orderNumber) return c.json({ error: 'missing_order' }, 400)

    const orderRow = await c.env.DB.prepare('SELECT * FROM orders WHERE order_number = ?').bind(orderNumber).first()
    if (!orderRow) return c.json({ error: 'order_not_found' }, 404)

    if (orderRow.status === 'completed' && ['paid', 'PAID'].includes(String(orderRow.payment_status || '').toUpperCase())) {
      return c.json({ success: true, status: 'completed', order: orderRow })
    }

    // Credit-only orders have no SumUp checkout.
    const cardDue = orderRow.card_charged_pence != null
      ? Number(orderRow.card_charged_pence)
      : null
    if (!orderRow.checkout_id && Number(orderRow.credit_applied_pence || 0) > 0 && (cardDue === 0 || cardDue === null)) {
      if (orderRow.status === 'cancelled') {
        return c.json({ success: false, status: 'failed', message: 'Store credit could not be applied to this order.', order: orderRow })
      }
      const outcome = await completePaidShopOrder(c.env.DB, c.env, orderRow, orderRow.payment_id || `CREDIT-${orderNumber}`)
      if (outcome?.creditError) {
        return c.json({ success: false, status: 'failed', message: 'Store credit could not be applied to this order.', order: orderRow })
      }
      const updatedCreditOrder = await c.env.DB.prepare('SELECT * FROM orders WHERE order_number = ?').bind(orderNumber).first()
      return c.json({ success: true, status: 'completed', order: updatedCreditOrder })
    }

    let payment
    try {
      payment = await fetchPayment(c.env, orderRow.checkout_id)
    } catch (err) {
      console.error('[shop/confirm-payment] fetchPayment:', err)
      return c.json({ success: false, status: 'pending', order: orderRow })
    }

    if (isCheckoutFailed(payment)) {
      const nowFailed = toIso(new Date())
      await c.env.DB.prepare(
        `UPDATE orders SET payment_status = ?, updated_at = ? WHERE order_number = ? AND LOWER(COALESCE(payment_status,'')) NOT IN ('paid','completed')`
      ).bind('failed', nowFailed, orderNumber).run()
      const failedOrder = await c.env.DB.prepare('SELECT * FROM orders WHERE order_number = ?').bind(orderNumber).first()
      // Release reserved credit; a later successful retry on this checkout takes it again.
      if (failedOrder && Number(failedOrder.credit_applied_pence || 0) > 0 && failedOrder.user_id &&
          String(failedOrder.status || '') !== 'completed') {
        try {
          await settleShopOrderCredit(c.env.DB, { userId: failedOrder.user_id, orderNumber, targetPence: 0 })
        } catch (restoreErr) {
          console.error('[shop/confirm-payment] credit release failed:', restoreErr)
        }
      }
      return c.json({
        success: false,
        status: 'failed',
        message: 'Payment was declined. Your card has not been charged.',
        order: failedOrder
      })
    }

    if (!payment || !isCheckoutPaid(payment)) {
      return c.json({ success: false, status: 'pending', order: orderRow })
    }

    await completePaidShopOrder(c.env.DB, c.env, orderRow, payment.id || payment.payment_id || orderRow.payment_id)

    const updatedOrder = await c.env.DB.prepare('SELECT * FROM orders WHERE order_number = ?').bind(orderNumber).first()
    return c.json({ success: true, status: 'completed', order: updatedOrder })
  } catch (e) {
    console.error('[shop/confirm-payment] Error:', e)
    return c.json({ error: 'internal_error', message: String(e?.message || e) }, 500)
  }
})

// ==================== GOOGLE PAY (direct, via SumUp gateway tokenization) ====================

/**
 * Public payment-method config for the storefront.
 * GET /payment-config (reached as /api/payment-config)
 * Fail closed: the storefront hides Google Pay when config is unavailable.
 */
app.get('/payment-config', async c => {
  try {
    const cfg = await getPaymentConfig(c.env)
    return c.json(cfg)
  } catch (e) {
    console.error('[payment-config] Error:', e)
    return c.json({ googlePay: { enabled: false } })
  }
})

const shopGooglePayRateLimits = new Map()

/**
 * Process a shop order's SumUp checkout with a Google Pay PaymentData response.
 * POST /shop/pay-google/:orderNumber (reached as /api/shop/pay-google/:orderNumber)
 * Body: { email, paymentData }
 *
 * The browser mints PaymentData via the Google Pay API (gateway 'sumup'); this
 * route forwards it to the payments worker, which PUTs it to SumUp's
 * process-checkout API (payment_type 'google_pay'). Order completion reuses the
 * existing completePaidShopOrder flow (same as confirm-payment and the webhook).
 */
app.post('/shop/pay-google/:orderNumber', async c => {
  try {
    const ip = c.req.header('CF-Connecting-IP')
    if (!checkRateLimit(ip, shopGooglePayRateLimits, 10, 5)) {
      return c.json({ error: 'rate_limit_exceeded', message: 'Too many payment attempts. Try again shortly.' }, 429)
    }

    const orderNumber = c.req.param('orderNumber')
    if (!orderNumber) return c.json({ error: 'missing_order' }, 400)

    const body = await c.req.json().catch(() => ({}))
    const email = String(body.email || '').trim().toLowerCase()
    const paymentData = body.paymentData
    if (!email || !paymentData || typeof paymentData !== 'object') {
      return c.json({ error: 'missing_required_fields' }, 400)
    }
    const token = paymentData?.paymentMethodData?.tokenizationData?.token
    if (!token || typeof token !== 'string') {
      return c.json({ error: 'missing_payment_token' }, 400)
    }

    const orderRow = await c.env.DB.prepare('SELECT * FROM orders WHERE order_number = ?').bind(orderNumber).first()
    if (!orderRow) return c.json({ error: 'order_not_found' }, 404)
    if (String(orderRow.email || '').toLowerCase() !== email) {
      return c.json({ error: 'unauthorized' }, 401)
    }
    if (!orderRow.checkout_id) {
      return c.json({ error: 'no_checkout', message: 'This order has no card payment to complete.' }, 400)
    }
    if (String(orderRow.status || '') === 'completed' || ['paid', 'PAID'].includes(String(orderRow.payment_status || '').toUpperCase())) {
      return c.json({ success: true, status: 'completed', order: orderRow })
    }

    // Retry-safe: if the checkout already moved to PAID (double-click, or the
    // webhook beat us to it), complete the order instead of re-processing.
    try {
      const existing = await fetchPayment(c.env, orderRow.checkout_id)
      if (isCheckoutPaid(existing)) {
        await completePaidShopOrder(c.env.DB, c.env, orderRow, existing.id || existing.payment_id || orderRow.payment_id)
        const updated = await c.env.DB.prepare('SELECT * FROM orders WHERE order_number = ?').bind(orderNumber).first()
        return c.json({ success: true, status: 'completed', order: updated })
      }
    } catch (err) {
      console.error('[shop/pay-google] pre-check fetchPayment failed (continuing):', err?.message || err)
    }

    const amount = Math.max(0, Number(orderRow.card_charged_pence || 0)) / 100
    const currency = orderRow.currency || 'GBP'
    if (!(amount > 0)) {
      return c.json({ error: 'invalid_amount' }, 400)
    }

    let payment
    try {
      payment = await processGooglePayCheckout(c.env, orderRow.checkout_id, paymentData, amount, currency)
    } catch (err) {
      // 402 = genuine gateway decline; anything else is a system/transport error.
      if (err && err.status === 402) {
        console.error('[shop/pay-google] declined:', orderNumber, err.message)
        return c.json({
          success: false,
          status: 'failed',
          message: 'Payment was declined. Your card has not been charged.',
          decline_reason: err.declineDetails?.declineReason || null
        }, 402)
      }
      console.error('[shop/pay-google] processing error:', orderNumber, err)
      return c.json({ success: false, status: 'error', message: 'Payment could not be processed. Please try again or pay by card.' }, 502)
    }

    if (!isCheckoutPaid(payment)) {
      return c.json({ success: false, status: 'pending', message: 'Payment is still processing.' })
    }

    await completePaidShopOrder(c.env.DB, c.env, orderRow, payment.id || payment.payment_id || orderRow.payment_id)
    const updatedOrder = await c.env.DB.prepare('SELECT * FROM orders WHERE order_number = ?').bind(orderNumber).first()
    return c.json({ success: true, status: 'completed', order: updatedOrder })
  } catch (e) {
    console.error('[shop/pay-google] Error:', e)
    return c.json({ error: 'internal_error', message: String(e?.message || e) }, 500)
  }
})

app.get('/shop/order/:orderNumber', async c => {
  try {
    const orderNumber = c.req.param('orderNumber')
    const emailQ = (c.req.query('email') || '').trim().toLowerCase()
    const row = await c.env.DB.prepare('SELECT * FROM orders WHERE order_number = ?').bind(orderNumber).first()
    if (!row) return c.json({ error: 'not_found' }, 404)
    if (emailQ && String(row.email || '').toLowerCase() !== emailQ) {
      return c.json({ error: 'unauthorized' }, 401)
    }

    const itemList = await c.env.DB.prepare('SELECT product_id, product_name, quantity, unit_price, subtotal FROM order_items WHERE order_id = ?').bind(row.id).all()

    return c.json({
      ...row,
      items: itemList.results || [],
      payment_status: String(row.payment_status || '').toLowerCase(),
      status: row.status || 'pending'
    })
  } catch (e) {
    console.error('[shop/order] Error:', e)
    return c.json({ error: 'internal_error' }, 500)
  }
})

// ==================== PRODUCT ORDERS ====================

app.post('/orders/checkout', async c => {
  try {
    const { email, name, items } = await c.req.json()
    if (!items?.length) return c.json({ error: 'invalid_request' }, 400)

    // Let the DB do the math — one query to validate items and compute the total
    const ids = items.map(i => parseInt(i.id)).filter(n => n > 0)
    if (!ids.length) return c.json({ error: 'no_items' }, 400)

    // Build a temp map of requested quantities (capped 1-10)
    const qtyMap = {}
    for (const { id, qty } of items) { qtyMap[parseInt(id)] = Math.min(10, Math.max(1, parseInt(qty) || 0)) }

    const { results: products } = await c.env.DB.prepare(
      `SELECT id, name, price, currency FROM products WHERE id IN (${ids.map(() => '?').join(',')}) AND is_active = 1`
    ).bind(...ids).all()
    if (!products.length) return c.json({ error: 'no_valid_items' }, 400)

    const currency = products[0].currency
    const orderNumber = `ORD-${crypto.randomUUID()}`
    const orderItems = products.map(p => ({ product_id: p.id, product_name: p.name, quantity: qtyMap[p.id], unit_price: p.price, subtotal: p.price * qtyMap[p.id] }))
    const total = orderItems.reduce((s, r) => s + r.subtotal, 0)

    const checkout = await createCheckout(c.env, {
      amount: total / 100,
      currency,
      orderRef: orderNumber,
      title: `Dice Bastion Shop – ${orderItems.length} item(s)`,
      description: formatShopCheckoutDescription(orderItems),
      // 3DS sends the customer back here. Without redirect_url the card widget
      // reports a failure while the bank challenge is still unfinished.
      redirectUrl: `${siteUrl(c.env)}/thank-you?orderRef=${encodeURIComponent(orderNumber)}&type=drinks`,
      webhookUrl: `${siteUrl(c.env)}/api/webhooks/sumup`
    })
    if (!checkout?.id) return c.json({ error: 'checkout_failed' }, 502)

    // Use defaults for email/name since orders table has NOT NULL constraints
    // (drinks orders don't collect customer info)
    const orderEmail = email || 'walk-in'
    const orderName = clampStr(name || '', 200) || 'Walk-in'

    const batch = [
      c.env.DB.prepare(`INSERT INTO orders (
        order_number, email, name, subtotal, total, currency, checkout_id, payment_status,
        payment_method
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(orderNumber, orderEmail, orderName, total, total, currency, checkout.id, 'pending', 'sumup'),
      ...orderItems.map(r =>
        c.env.DB.prepare('INSERT INTO order_items (order_id, product_id, product_name, quantity, unit_price, subtotal) VALUES ((SELECT id FROM orders WHERE order_number = ?), ?, ?, ?, ?, ?)')
          .bind(orderNumber, r.product_id, r.product_name, r.quantity, r.unit_price, r.subtotal))
    ]
    await c.env.DB.batch(batch)

    return c.json({ orderNumber, checkoutId: checkout.id })
  } catch (e) {
    console.error('orders/checkout error', e)
    return c.json({ error: 'internal_error', message: String(e?.message || e) }, 500)
  }
})

app.get('/orders/confirm', async c => {
  const ref = c.req.query('orderRef')
  if (!ref) return c.json({ error: 'missing_ref' }, 400)

  const order = await c.env.DB.prepare(
    'SELECT id, email, name, sale_channel, checkout_id, payment_status FROM orders WHERE order_number = ?'
  ).bind(ref).first()
  if (!order) return c.json({ error: 'not_found' }, 404)
  if (String(order.payment_status || '').toUpperCase() === 'PAID') return c.json({ ok: true, status: 'active' })

  const payment = await fetchPayment(c.env, order.checkout_id)
  if (!isCheckoutPaid(payment)) return c.json({ ok: false, status: payment?.status || 'PENDING' })

  if (isDrinksWalkInOrder(order)) {
    await completePaidDrinksOrder(c.env.DB, order, payment.id)
  } else {
    await c.env.DB.prepare(`UPDATE orders SET payment_status = ?, payment_id = ?, status = ?,
      payment_method = COALESCE(payment_method, 'sumup'),
      updated_at = ? WHERE order_number = ?`)
      .bind('PAID', payment.id, 'completed', toIso(new Date()), ref).run()
  }

  return c.json({ ok: true, status: 'active' })
})

/**
 * Upsert SumUp payout rows from payments-worker into D1.
 * @returns {{ upserted: number, fee_pence: number, start_date: string, end_date: string }}
 */
async function syncSumUpPayouts(env, startDate, endDate) {
  const result = await listPayouts(env, startDate, endDate)
  const payouts = Array.isArray(result?.payouts) ? result.payouts : []
  const nowIso = toIso(new Date())
  let upserted = 0
  let feePence = 0

  for (const row of payouts) {
    const sumupId = Number(row.id)
    if (!Number.isFinite(sumupId) || sumupId <= 0) continue
    const payoutDate = String(row.date || '').slice(0, 10)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(payoutDate)) continue
    const amountPence = Math.round(Number(row.amount || 0) * 100)
    const fee = Math.round(Number(row.fee || 0) * 100)

    await env.DB.prepare(`
      INSERT INTO sumup_payouts (
        sumup_id, type, amount_pence, fee_pence, currency, payout_date,
        status, reference, transaction_code, synced_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(sumup_id) DO UPDATE SET
        type = excluded.type,
        amount_pence = excluded.amount_pence,
        fee_pence = excluded.fee_pence,
        currency = excluded.currency,
        payout_date = excluded.payout_date,
        status = excluded.status,
        reference = excluded.reference,
        transaction_code = excluded.transaction_code,
        synced_at = excluded.synced_at
    `).bind(
      sumupId,
      String(row.type || 'PAYOUT'),
      amountPence,
      fee,
      String(row.currency || 'GBP'),
      payoutDate,
      row.status != null ? String(row.status) : null,
      row.reference != null ? String(row.reference) : null,
      row.transaction_code != null ? String(row.transaction_code) : null,
      nowIso
    ).run()
    upserted += 1
    feePence += fee
  }

  return { upserted, fee_pence: feePence, start_date: startDate, end_date: endDate }
}

async function processSumUpPayoutSync(env) {
  const jobName = 'sync_sumup_payouts'
  const end = new Date()
  const start = new Date(end.getTime() - 35 * 24 * 60 * 60 * 1000)
  const startDate = start.toISOString().slice(0, 10)
  const endDate = end.toISOString().slice(0, 10)
  try {
    const result = await syncSumUpPayouts(env, startDate, endDate)
    await logCronJob(env.DB, jobName, 'completed', {
      records_processed: result.upserted,
      records_succeeded: result.upserted,
      records_failed: 0,
      extra: result
    })
    return result
  } catch (e) {
    console.error('[CRON] sync_sumup_payouts failed:', e)
    await logCronJob(env.DB, jobName, 'failed', {
      records_processed: 0,
      records_succeeded: 0,
      records_failed: 1,
      extra: { error: String(e?.message || e), start_date: startDate, end_date: endDate }
    })
    throw e
  }
}

/**
 * Main scheduled handler - runs all cron jobs
 * Scheduled to run daily at 2 AM UTC (see wrangler.toml [triggers] crons).
 * Includes sitemap pings + optional Indexing API for events and shop products.
 */
async function handleScheduled(event, env, ctx) {
  const runStarted = new Date().toISOString()
  console.log('============================================')
  console.log('Scheduled cron triggered at:', runStarted)
  console.log('============================================')
  
  const jobResults = {
    scheduled_newsletters: null,
    auto_renewals: null,
    event_series_materialize: null,
    event_reminders: null,
    delayed_account_setup_emails: null,
    seo_freshness: null,
    sync_sumup_payouts: null,
    store_credit_release: null
  }
  
  // Run all cron jobs sequentially, catching errors individually
  try {
    await processScheduledNewsletters(env)
    jobResults.scheduled_newsletters = 'completed'
  } catch (e) {
    console.error('[CRON MASTER] Scheduled newsletters failed:', e)
    jobResults.scheduled_newsletters = 'failed'
  }

  try {
    await processAutoRenewals(env)
    jobResults.auto_renewals = 'completed'
  } catch (e) {
    console.error('[CRON MASTER] Auto renewals failed:', e)
    jobResults.auto_renewals = 'failed'
    // Individual job already logged its own error
  }
  
  try {
    await processEventSeriesMaterialization(env)
    jobResults.event_series_materialize = 'completed'
  } catch (e) {
    console.error('[CRON MASTER] Event series materialization failed:', e)
    jobResults.event_series_materialize = 'failed'
  }

  try {
    await processEventReminders(env)
    jobResults.event_reminders = 'completed'
  } catch (e) {
    console.error('[CRON MASTER] Event reminders failed:', e)
    jobResults.event_reminders = 'failed'
    // Individual job already logged its own error
  }
  
  try {
    await processDelayedAccountSetupEmails(env)
    jobResults.delayed_account_setup_emails = 'completed'
  } catch (e) {
    console.error('[CRON MASTER] Delayed account setup emails failed:', e)
    jobResults.delayed_account_setup_emails = 'failed'
    // Individual job already logged its own error
  }

  try {
    await processSeoFreshness(env)
    jobResults.seo_freshness = 'completed'
  } catch (e) {
    console.error('[CRON MASTER] SEO freshness failed:', e)
    jobResults.seo_freshness = 'failed'
  }

  try {
    await processSumUpPayoutSync(env)
    jobResults.sync_sumup_payouts = 'completed'
  } catch (e) {
    console.error('[CRON MASTER] SumUp payout sync failed:', e)
    jobResults.sync_sumup_payouts = 'failed'
  }

  try {
    const released = await releaseAbandonedCreditReservations(env.DB, env, { olderThanMinutes: 60, limit: 100 })
    console.log('[CRON] Store credit reservations:', released)
    jobResults.store_credit_release = 'completed'
  } catch (e) {
    console.error('[CRON MASTER] Store credit release failed:', e)
    jobResults.store_credit_release = 'failed'
  }
  
  console.log('============================================')
  console.log('All cron jobs completed at:', new Date().toISOString())
  console.log('Job Results:', jobResults)
  console.log('============================================')
  
  // Log the master cron run
  const allSucceeded = Object.values(jobResults).every(r => r === 'completed')
  const jobCount = Object.keys(jobResults).length
    try {
    await logCronJob(env.DB, 'cron_master', allSucceeded ? 'completed' : 'partial', {
      started_at: runStarted,
      records_processed: jobCount,
      records_succeeded: Object.values(jobResults).filter(r => r === 'completed').length,
      records_failed: Object.values(jobResults).filter(r => r === 'failed').length,
      extra: jobResults
    })
  } catch (logErr) {
    console.error('[CRON MASTER] Failed to log master run:', logErr)
  }
}

export default {
  /**
   * Custom fetch handler to separate route-intercepted requests
   * from normal API requests (workers.dev domain).
   *
   * dicebastion.com/events/*         → Event SEO pages / origin pass-through
   * dicebastion.com/posts/*          → Blog HTML proxied from Bunny CDN
   * shop.dicebastion.com/products/*  → Product SEO pages / origin pass-through
   *
   * Calling fetch(request) OUTSIDE Hono guarantees Cloudflare sends to origin,
   * avoiding the recursion issue that happens with fetch(c.req.raw) inside Hono handlers.
   */
  async fetch(request, env, ctx) {
    const url = new URL(request.url)
    const host = request.headers.get('Host') || ''
    const pathNorm = url.pathname.replace(/\/+$/, '') || '/'

    // OpenText/Webroot (and similar filters) flag sites that serve HTML/APIs over HTTP.
    if (url.protocol === 'http:') {
      url.protocol = 'https:'
      return Response.redirect(url.toString(), 301)
    }

    // Bookings API lives on Bunny Edge Script; proxy same-origin so mobile browsers
    // do not block cross-origin fetches to *.bunny.run (shows as "Failed to load table types").
    // POST /api/bookings has no trailing segment — must match exactly, not only /api/bookings/*.
    // /api/bookings/same-day-contacts stays on this worker (memberships), not Bunny.
    const isBookingsBunnyRoute =
      url.pathname === '/api/bookings' ||
      (url.pathname.startsWith('/api/bookings/') &&
        url.pathname !== '/api/bookings/same-day-contacts')
    if (
      (host === 'dicebastion.com' || host === 'www.dicebastion.com') &&
      isBookingsBunnyRoute
    ) {
      const bookingsBase = String(env.BOOKINGS_API_URL || 'https://dicebastionbookings-ofbbu.bunny.run').replace(/\/+$/, '')
      const targetUrl = `${bookingsBase}${url.pathname}${url.search}`
      const headers = new Headers(request.headers)
      headers.delete('host')
      try {
        const res = await fetch(targetUrl, {
          method: request.method,
          headers,
          body: request.method !== 'GET' && request.method !== 'HEAD' ? request.body : undefined,
          redirect: 'manual'
        })
        return new Response(res.body, {
          status: res.status,
          statusText: res.statusText,
          headers: res.headers
        })
      } catch (e) {
        console.error('[bookings proxy]', targetUrl, e)
        return new Response(JSON.stringify({ error: 'Booking service unavailable' }), {
          status: 502,
          headers: { 'Content-Type': 'application/json' }
        })
      }
    }

    // Same-origin API on site + shop — avoids cross-origin fetches to workers.dev
    // (workers.dev currently 404s; Safari/Edge also block some cross-origin cases).
    if (
      (host === 'dicebastion.com' ||
        host === 'www.dicebastion.com' ||
        host === 'shop.dicebastion.com') &&
      url.pathname.startsWith('/api/')
    ) {
      const proxyUrl = new URL(request.url)
      proxyUrl.pathname = url.pathname.slice(4) || '/'
      return app.fetch(new Request(proxyUrl.toString(), request), env, ctx)
    }

    // Hugo writes /pages-sitemap.xml to Pages; shop custom domain only routed /products/* to Worker → 404.
    // Proxy from Pages project host (see SHOP_PAGES_ORIGIN) so GSC can read the child sitemap.
    if (host.includes('shop.dicebastion.com') && pathNorm === '/pages-sitemap.xml') {
      const pagesBase = String(env.SHOP_PAGES_ORIGIN || 'https://dicebastion-shop.pages.dev').replace(/\/+$/, '')
      const target = `${pagesBase}/pages-sitemap.xml`
      try {
        const res = await fetch(target, {
          headers: {
            Accept: 'application/xml, text/xml, */*',
            'User-Agent': request.headers.get('User-Agent') || 'DiceBastion-sitemap-proxy/1'
          }
        })
        const body = await res.arrayBuffer()
        return new Response(body, {
          status: res.status,
          headers: {
            'Content-Type': 'application/xml; charset=utf-8',
            'Cache-Control': 'public, max-age=300'
          }
        })
      } catch (e) {
        console.error('[pages-sitemap proxy]', e)
        return new Response('<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>', {
          status: 502,
          headers: { 'Content-Type': 'application/xml; charset=utf-8' }
        })
      }
    }

    // ====== SHOP: shop.dicebastion.com/products/* ======
    if (host.includes('shop.dicebastion.com') && url.pathname.startsWith('/products')) {
      const trimmed = url.pathname.replace(/\/+$/, '')
      const parts = trimmed.split('/')  // ['', 'products', ...]

      // /products/sitemap.xml → Hono serves dynamic sitemap
      if (url.pathname === '/products/sitemap.xml' || url.pathname === '/products/sitemap-images.xml') {
        return app.fetch(request, env, ctx)
      }

      // /products/category/:slug → Hono serves the category page
      if (parts[2] === 'category' && parts.length >= 4 && parts[3]) {
        return app.fetch(request, env, ctx)
      }

      // /products/:slug → Hono serves the product page
      const slug = parts.length === 3 ? parts[2] : null
      if (slug && !slug.includes('.')) {
        return app.fetch(request, env, ctx)
      }

      // Everything else → pass to Cloudflare Pages origin, inject crawlable links
      try {
        await ensureCardProductSchema(env.DB)
        const [originRes, { results: activeProducts }] = await Promise.all([
          fetch(request),
          env.DB.prepare(`
            SELECT slug, name, category FROM products
            WHERE is_active = 1 AND IFNULL(is_card, 0) = 0 AND slug IS NOT NULL
            ORDER BY name ASC
          `).all()
        ])

        const ct = originRes.headers.get('content-type') || ''
        if (!ct.includes('text/html') || !activeProducts || activeProducts.length === 0) {
          return originRes
        }

        let html = await originRes.text()

        const shopProducts = activeProducts.filter((p) => !isDrinksProduct(p))

        // Collect categories
        const categories = new Set()
        shopProducts.forEach(p => {
          parseProductCategoryNames(p.category).forEach(c => {
            if (!isDrinksCategoryName(c)) categories.add(c)
          })
        })

        const productLinks = shopProducts.map(p =>
          `<a href="/products/${encodeURIComponent(p.slug)}">${p.name}</a>`
        ).join('\n          ')

        const categoryLinks = [...categories].map(c =>
          `<a href="/products/category/${categorySlug(c)}">${c}</a>`
        ).join('\n          ')

        const navBlock = `
      <nav aria-label="Products" style="padding:1.5rem 1rem;text-align:center;font-size:0.85rem;color:#888;border-top:1px solid rgba(128,128,128,0.2)">
        ${categoryLinks ? `<p style="margin-bottom:0.5rem;font-weight:600;color:#aaa">Categories</p>
        <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:0.5rem 1.25rem;margin-bottom:1rem">${categoryLinks}</div>` : ''}
        <p style="margin-bottom:0.5rem;font-weight:600;color:#aaa">All Products</p>
        <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:0.5rem 1.25rem">
          ${productLinks}
        </div>
      </nav>`

        html = html.replace('</body>', navBlock + '\n</body>')

        return new Response(html, {
          status: originRes.status,
          headers: originRes.headers
        })
      } catch (e) {
        return fetch(request)
      }
    }

    // ====== BLOG: dicebastion.com/posts/* → Bunny CDN pre-rendered HTML ======
    if (host.includes('dicebastion.com') && !host.includes('shop.') && url.pathname.startsWith('/posts')) {
      const cdnBase = String(env.BUNNY_CDN_URL || 'https://dicebastion.b-cdn.net').replace(/\/+$/, '')
      const trimmed = url.pathname.replace(/\/+$/, '') || '/'
      const parts = trimmed.split('/')

      async function proxyBlogCdn(storagePath) {
        const target = `${cdnBase}/${storagePath.replace(/^\/+/, '')}`
        try {
          const res = await fetch(target, {
            headers: { Accept: request.headers.get('Accept') || '*/*' }
          })
          if (!res.ok) {
            return new Response('Not found', { status: res.status === 404 ? 404 : 502 })
          }
          const headers = new Headers(res.headers)
          headers.set('Cache-Control', 'public, max-age=300, s-maxage=600')
          return new Response(res.body, { status: res.status, headers })
        } catch (e) {
          console.error('[posts proxy]', e)
          return new Response('Blog unavailable', { status: 502 })
        }
      }

      if (
        url.pathname === '/posts/sitemap.xml' ||
        url.pathname === '/posts/sitemap-images.xml' ||
        url.pathname === '/posts/sitemap-index.xml'
      ) {
        return app.fetch(request, env, ctx)
      }

      if (parts.length >= 4 && parts[2] === 'tag' && parts[3]) {
        return proxyBlogCdn(`blog/posts/tag/${encodeURIComponent(parts[3])}/index.html`)
      }

      if (parts.length >= 4 && parts[2] === 'author' && parts[3]) {
        return proxyBlogCdn(`blog/posts/author/${encodeURIComponent(parts[3])}/index.html`)
      }

      const slug = parts.length === 3 ? parts[2] : null
      if (slug && !slug.includes('.')) {
        return proxyBlogCdn(`blog/posts/${encodeURIComponent(slug)}/index.html`)
      }

      if (trimmed === '/posts' || trimmed === '/posts/index.html') {
        return proxyBlogCdn('blog/posts/index.html')
      }
    }

    // ====== EVENTS: dicebastion.com/events/* ======
    if (host.includes('dicebastion.com') && !host.includes('shop.') && url.pathname.startsWith('/events')) {

      // Extract slug from /events/:slug (strip trailing slash first)
      const trimmed = url.pathname.replace(/\/+$/, '')   // /events/foo/ → /events/foo
      const parts = trimmed.split('/')                   // ['', 'events', 'foo']
      const slug = parts.length === 3 ? parts[2] : null  // 'foo' or null

      // sitemap.xml → let Hono serve the dynamic sitemap
      if (url.pathname === '/events/sitemap.xml' || url.pathname === '/events/sitemap-images.xml') {
        return app.fetch(request, env, ctx)
      }

      // Valid event slug → let Hono serve SEO page (or JSON for API callers)
      if (slug && !slug.includes('.')) {
        return app.fetch(request, env, ctx)
      }

      // Everything else (/events/, /events/index.html, /events/page/2, etc.)
      // → fetch from origin, inject crawlable event links for SEO
      try {
        const [originRes, { results: activeEvents }] = await Promise.all([
          fetch(request),
          env.DB.prepare(`
            SELECT slug, event_name FROM events
            WHERE is_active = 1
              AND slug IS NOT NULL
              AND TRIM(slug) != ''
              AND (series_id IS NULL OR series_id = '')
              AND (
                is_recurring = 1
                OR event_datetime >= datetime('now')
              )
            ORDER BY event_datetime ASC
          `).all()
        ])

        // Only inject into HTML responses
        const ct = originRes.headers.get('content-type') || ''
        if (!ct.includes('text/html') || !activeEvents || activeEvents.length === 0) {
          return originRes
        }

        let html = await originRes.text()

        // Build a crawlable nav block (visible, unobtrusive footer nav)
        const links = activeEvents.map(e =>
          `<a href="/events/${encodeURIComponent(e.slug)}">${e.event_name}</a>`
        ).join('\n          ')

        const navBlock = `
      <nav aria-label="Upcoming events" style="padding:1.5rem 1rem;text-align:center;font-size:0.85rem;color:#888;border-top:1px solid rgba(128,128,128,0.2)">
        <p style="margin-bottom:0.5rem;font-weight:600;color:#aaa">Upcoming Events</p>
        <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:0.5rem 1.25rem">
          ${links}
        </div>
      </nav>`

        // Inject before </body>
        html = html.replace('</body>', navBlock + '\n</body>')

        return new Response(html, {
          status: originRes.status,
          headers: originRes.headers
        })
      } catch (e) {
        // On any failure, fall through to origin without modification
        return fetch(request)
      }
    }

    // Non-route requests (workers.dev API calls, etc.) → normal Hono handling
    return app.fetch(request, env, ctx)
  },

  scheduled: handleScheduled
}
