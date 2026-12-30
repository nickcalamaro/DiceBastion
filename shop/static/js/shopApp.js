// Shop initialization. Loaded by both the shop homepage (SHOP_PAGE_MODE='shop')
// and the cards page /cards/ (SHOP_PAGE_MODE='cards'); the cards page is the
// same catalogue UI fed by /api/products?cards=1 instead of the full shop.
const API_BASE = 'https://dicebastion.com/api';
const CARDS_MODE = window.SHOP_PAGE_MODE === 'cards';
const HOME_PATH = CARDS_MODE ? '/cards/' : '/';
const ALL_BUTTON_LABEL = CARDS_MODE ? 'All Cards' : 'All Products';

const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 220;
const SCROLL_LOAD_MARGIN = '480px 0px';

let allProducts = [];
let categoryMeta = [];
let categoryMetaByName = new Map();
let currentFilter = null;
let shopCategoryNames = [];
let currentSearchTerm = '';
let visibleCount = PAGE_SIZE;
let searchDebounceTimer = null;
let lastModalFocus = null;
let productGalleryNav = null;
let loadMoreObserver = null;
let loadMoreQueued = false;

function categoryDisplay(name) {
  return (window.ShopCategories && ShopCategories.display(name)) || String(name || '').trim();
}

function categoryKey(name) {
  return (window.ShopCategories && ShopCategories.key(name)) || String(name || '').trim().toLowerCase();
}

function categoryPath(name) {
  const slug = ShopCategories.slug(name);
  return CARDS_MODE ? '/cards/?category=' + slug : '/products/category/' + slug;
}

function readShopLocation() {
  const params = new URLSearchParams(window.location.search);
  if (CARDS_MODE) {
    // /cards/ is a single Hugo page; state lives in the query string.
    return {
      category: params.get('category') || '',
      product: params.get('product') || '',
      q: params.get('q') || ''
    };
  }
  const path = window.location.pathname;
  const cat = path.match(/^\/products\/category\/([^/]+)/);
  const prod = !cat && path.match(/^\/products\/([^/]+)/);
  return {
    category: cat ? cat[1] : '',
    product: prod ? prod[1] : '',
    q: params.get('q') || ''
  };
}

function categoryFromSlug(slug) {
  return shopCategoryNames.find(name => ShopCategories.slug(name) === slug) || null;
}

function listUrl() {
  if (CARDS_MODE) {
    const params = new URLSearchParams();
    if (currentFilter) params.set('category', ShopCategories.slug(currentFilter));
    if (currentSearchTerm) params.set('q', currentSearchTerm);
    const qs = params.toString();
    return '/cards/' + (qs ? '?' + qs : '');
  }
  const path = currentFilter ? categoryPath(currentFilter) : '/';
  return currentSearchTerm ? path + '?q=' + encodeURIComponent(currentSearchTerm) : path;
}

function categoryTags(raw) {
  if (window.ShopCategories) return ShopCategories.parseField(raw);
  return String(raw || '').split(',').map(c => c.trim()).filter(Boolean);
}

function categoriesSame(a, b) {
  if (window.ShopCategories) return ShopCategories.same(a, b);
  return categoryKey(a) === categoryKey(b) && !!categoryKey(a);
}

function relatedCategoryLinksHtml(product) {
  const tags = categoryTags(product && product.category)
    .map(function (name) { return categoryDisplay(name); })
    .filter(Boolean)
    .slice(0, 3);
  if (!tags.length) return '';
  const links = tags.map(function (cat) {
    const label = escapeHtml(cat);
    const href = categoryPath(cat);
    return '<li><a href="' + href + '" class="category-btn" data-category="' + label + '">' + label + '</a></li>';
  }).join('');
  return (
    '<nav class="modal-related" aria-label="Explore more like this:">' +
      '<h3 class="modal-related-title">Explore more like this:</h3>' +
      '<ul class="modal-related-tags">' + links + '</ul>' +
    '</nav>'
  );
}

function bindModalRelatedLinks() {
  const modalBody = document.getElementById('modal-body');
  if (!modalBody) return;
  modalBody.querySelectorAll('.modal-related-tags a[data-category]').forEach(function (a) {
    a.addEventListener('click', function (e) {
      if (e.defaultPrevented) return;
      if (e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      const cat = a.getAttribute('data-category');
      closeProductModal();
      filterByCategory(cat || null);
    });
  });
}

function loadCart() {
  if (typeof ShopCartStorage !== 'undefined') {
    return ShopCartStorage.load();
  }
  try {
    const stored = localStorage.getItem('shop_cart');
    return stored ? JSON.parse(stored) : [];
  } catch (_) {
    return [];
  }
}

function saveCart(cart) {
  const data = Array.isArray(cart) ? cart : [];
  if (typeof ShopCartStorage !== 'undefined') {
    ShopCartStorage.save(data);
    return;
  }
  localStorage.setItem('shop_cart', JSON.stringify(data));
  updateCartBadge();
}

// Update cart badge in header
function updateCartBadge() {
  const cart = loadCart();
  const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0);
  
  // Dispatch event for header to listen to
  const event = new CustomEvent('cartUpdated', { detail: { count: totalItems } });
  window.dispatchEvent(event);
}

// Format price
function formatPrice(pence) {
  return '£' + (pence / 100).toFixed(2);
}

const CONDITION_LABELS = {
  MT: 'Mint', NM: 'Near Mint', EX: 'Excellent', GD: 'Good',
  LP: 'Light Played', PL: 'Played', PO: 'Poor'
};

// Cards without an ask price are price-on-request: shown, but not buyable online
function isPriceOnRequest(product) {
  return !!(product && product.is_card && !(Number(product.price) > 0));
}

function displayPrice(product) {
  return isPriceOnRequest(product) ? 'Price on request' : formatPrice(product.price);
}

function cardBadgesHtml(product) {
  if (!product || !product.is_card) return '';
  const badges = [];
  if (product.foil) badges.push('<span class="product-card-badge product-card-badge--foil">Foil</span>');
  if (product.rarity) badges.push('<span class="product-card-badge">' + escapeHtml(product.rarity) + '</span>');
  const conditionLabel = CONDITION_LABELS[product.condition] || product.condition;
  if (conditionLabel) badges.push('<span class="product-card-badge">' + escapeHtml(conditionLabel) + '</span>');
  if (product.language) badges.push('<span class="product-card-badge">' + escapeHtml(product.language) + '</span>');
  if (!badges.length) return '';
  return '<div class="product-card-badges">' + badges.join('') + '</div>';
}

function cardModalMetaHtml(product) {
  if (!product || !product.is_card) return '';
  const meta = [product.set_name, product.collector_number ? '#' + product.collector_number : '']
    .filter(Boolean).join(' · ');
  return (meta
    ? '<div style="color: rgb(var(--color-neutral-600)); margin: -0.5rem 0 1rem;">' + escapeHtml(meta) + '</div>'
    : '') + cardBadgesHtml(product);
}

/** Undo &#039; / &amp; etc. so re-escaping for HTML does not show entities literally. */
function decodeHtmlEntities(text) {
  if (text == null || text === '') return '';
  const d = document.createElement('div');
  d.innerHTML = String(text);
  return d.textContent || d.innerText || '';
}

function escapeHtml(text) {
  if (text == null || text === '') return '';
  const d = document.createElement('div');
  d.textContent = decodeHtmlEntities(text);
  return d.innerHTML;
}

function stripHtmlToText(html) {
  if (!html) return '';
  try {
    const parsed = new DOMParser().parseFromString(String(html), 'text/html');
    return (parsed.body.textContent || '').replace(/\s+/g, ' ').trim();
  } catch (_) {
    return String(html).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  }
}

function sanitizeProductHtml(html) {
  if (!html) return '';
  let parsed;
  try {
    parsed = new DOMParser().parseFromString(String(html), 'text/html');
  } catch (_) {
    return escapeHtml(stripHtmlToText(html));
  }
  const forbidden = new Set([
    'SCRIPT', 'IFRAME', 'OBJECT', 'EMBED', 'LINK', 'META', 'STYLE',
    'FORM', 'INPUT', 'BUTTON', 'TEXTAREA', 'SELECT', 'BASE'
  ]);
  parsed.body.querySelectorAll('*').forEach(el => {
    if (forbidden.has(el.tagName)) {
      el.remove();
      return;
    }
    [...el.attributes].forEach(attr => {
      const name = attr.name.toLowerCase();
      const val = String(attr.value || '');
      if (name.startsWith('on') || name === 'srcdoc' || name === 'xlink:href') {
        el.removeAttribute(attr.name);
        return;
      }
      if ((name === 'href' || name === 'src' || name === 'poster') &&
          /^\s*(javascript|data|vbscript):/i.test(val)) {
        el.removeAttribute(attr.name);
      }
    });
  });
  return parsed.body.innerHTML;
}

/** Fix double-escaped entities in stored HTML (e.g. &amp;#039; → '). */
function normalizeProductHtml(html) {
  if (!html) return '';
  let out = String(html);
  // Only unwind amp-prefixed entities; leave real markup alone
  for (let i = 0; i < 3 && /&amp;(#\d+|#x[0-9a-f]+|[a-z]+);/i.test(out); i++) {
    out = out.replace(/&amp;((?:#\d+|#x[0-9a-f]+|[a-z]+);)/gi, '&$1');
  }
  return out;
}

function productCardPreview(product) {
  const summary = typeof product.summary === 'string' ? product.summary.trim() : '';
  if (summary) return escapeHtml(summary);

  const preview = typeof product.preview === 'string' ? product.preview.trim() : '';
  if (preview) return escapeHtml(preview);

  const fromFull = stripHtmlToText(product.full_description);
  const fromShort =
    typeof product.description === 'string' ? product.description.trim() : '';
  const raw = fromFull || fromShort;
  if (!raw) return '';

  const maxLen = 140;
  if (raw.length <= maxLen) return escapeHtml(raw);
  const sliced = raw.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(' ');
  const truncated = (lastSpace > 80 ? sliced.slice(0, lastSpace) : sliced).trim();
  return escapeHtml(truncated) + '...';
}

function productImageSrc(url) {
  if (url == null) return '';
  const trimmed = String(url).trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  return '';
}

// cards.scryfall.io encodes the image size as the first path segment
// (thumb 146w / display 672w for webp, small / large for jpg). Offer both so
// grid tiles stay light while the modal renders the full-resolution image.
function scryfallSrcset(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' || !u.hostname.endsWith('.scryfall.io')) return '';
    const seg = u.pathname.split('/').filter(Boolean);
    const known = ['thumb', 'crop', 'grid', 'display', 'art', 'small', 'normal', 'large', 'art_crop', 'border_crop', 'png'];
    if (!seg.length || known.indexOf(seg[0]) === -1) return '';
    const ext = (seg[seg.length - 1].split('.').pop() || '').toLowerCase();
    const smallSeg = ext === 'webp' ? 'thumb' : 'small';
    if (seg[0] === smallSeg) return '';
    const fullW = ({ display: 672, large: 672, png: 745, normal: 488, grid: 488, crop: 480, art_crop: 672, border_crop: 672 })[seg[0]] || 672;
    const smallUrl = new URL(url);
    smallUrl.pathname = '/' + [smallSeg].concat(seg.slice(1)).join('/');
    return `${smallUrl.toString()} 146w, ${u.toString()} ${fullW}w`;
  } catch (e) {
    return '';
  }
}

function productImageHtml(url, altHtml, className, extraStyle) {
  const src = productImageSrc(url);
  if (!src) {
    return `<div class="${className || 'product-image'} product-image-placeholder" aria-hidden="true"></div>`;
  }
  const styleAttr = extraStyle ? ` style="${extraStyle}"` : '';
  const cls = className ? ` class="${className}"` : '';
  const srcset = scryfallSrcset(src);
  const srcsetAttr = srcset ? ` srcset="${escapeHtml(srcset)}" sizes="(max-width: 700px) 45vw, 240px"` : '';
  return `<img src="${escapeHtml(src)}" alt="${altHtml || ''}"${cls}${styleAttr}${srcsetAttr} loading="lazy" referrerpolicy="no-referrer" onerror="this.onerror=null;this.removeAttribute('src');this.classList.add('product-image-placeholder');">`;
}

function productGalleryUrls(product) {
  const urls = [];
  const add = function (raw) {
    const src = productImageSrc(raw);
    if (!src || urls.indexOf(src) !== -1) return;
    urls.push(src);
  };
  add(product && product.image_url);
  let extra = product && product.gallery_urls;
  if (typeof extra === 'string' && extra.trim()) {
    try { extra = JSON.parse(extra); } catch (e) { extra = []; }
  }
  if (Array.isArray(extra)) extra.forEach(add);
  return urls;
}

function wireProductGallery(urls, productName) {
  productGalleryNav = null;
  if (!urls || urls.length < 2) return;
  const root = document.getElementById('product-gallery');
  const img = root && root.querySelector('.product-gallery-image');
  const status = root && root.querySelector('.product-gallery-status');
  if (!img) return;
  let index = 0;
  const name = productName || '';
  function show(next) {
    index = (next + urls.length) % urls.length;
    img.src = urls[index];
    img.alt = name + ', image ' + (index + 1) + ' of ' + urls.length;
    if (status) status.textContent = (index + 1) + ' / ' + urls.length;
  }
  root.querySelector('.product-gallery-prev').addEventListener('click', function () { show(index - 1); });
  root.querySelector('.product-gallery-next').addEventListener('click', function () { show(index + 1); });
  show(0);
  productGalleryNav = function (delta) { show(index + delta); };
}

let toastHideTimer = null;

function showToast(message, options) {
  const el = document.getElementById('cart-toast');
  if (!el) return;
  const opts = options || {};
  clearTimeout(toastHideTimer);
  el.setAttribute('aria-hidden', 'false');
  let html = escapeHtml(message);
  if (opts.actionHref) {
    html +=
      ' <a class="cart-toast-link" href="' +
      encodeURI(opts.actionHref) +
      '">' +
      escapeHtml(opts.actionLabel || 'View cart') +
      '</a>';
  }
  el.innerHTML = html;
  requestAnimationFrame(() => el.classList.add('visible'));
  toastHideTimer = setTimeout(() => {
    el.classList.remove('visible');
    el.setAttribute('aria-hidden', 'true');
  }, opts.durationMs || 4200);
}

function remainingForProduct(product) {
  if (!product) return 0;
  const cart = loadCart();
  const line = cart.find(item => item.id === product.id);
  const inCart = line ? line.quantity : 0;
  return Math.max(0, product.stock_quantity - inCart);
}

/** Public stock label: hide high stock on cards; cap modal at "3+". */
function formatPublicStock(qty, { hideWhenPlenty = false } = {}) {
  const n = Number(qty) || 0;
  if (n <= 0) return { text: 'Out of stock', className: 'out' };
  if (n >= 3) {
    if (hideWhenPlenty) return { text: '', className: '' };
    return { text: '3+ in stock', className: '' };
  }
  return { text: `${n} in stock`, className: 'low' };
}

function addProductToCart(product, requestedQty, options) {
  const opts = options || {};
  if (!product || product.stock_quantity === 0 || isPriceOnRequest(product)) return 0;

  let cart = loadCart();
  const existing = cart.find(item => item.id === product.id);
  const inCart = existing ? existing.quantity : 0;
  const room = product.stock_quantity - inCart;

  let want = requestedQty !== undefined ? Number(requestedQty) : 1;
  want = Math.floor(want);
  if (!Number.isFinite(want) || want < 1) want = 1;

  const toAdd = Math.min(want, room);
  if (toAdd < 1) {
    showToast(
      'You already have all available units of this product in your cart.',
      { durationMs: 3600 }
    );
    return 0;
  }

  const isPreorder =
    !!(product.release_date && new Date(product.release_date) > new Date());

  if (existing) {
    existing.quantity += toAdd;
  } else {
    cart.push({
      id: product.id,
      name: product.name,
      price: product.price,
      quantity: toAdd,
      stock_quantity: product.stock_quantity,
      image_url: product.image_url || '',
      is_preorder: isPreorder,
      release_date: product.release_date || ''
    });
  }

  saveCart(cart);

  if (!opts.silentToast) {
    let msg =
      toAdd === 1
        ? `Added "${product.name}" to your cart.`
        : `Added ${toAdd} x "${product.name}" to your cart.`;
    if (toAdd < want) {
      msg += ` (${toAdd} is the maximum you can add.)`;
    }
    showToast(msg, { actionHref: '/cart', actionLabel: 'View cart' });
  }

  if (opts.feedbackButton) flashAddedButton(opts.feedbackButton);
  return toAdd;
}

function flashAddedButton(btn) {
  if (!btn) return;
  const prev = btn.textContent;
  btn.textContent = '✓ Added';
  btn.classList.add('added');
  clearTimeout(btn._addedFlashT);
  btn._addedFlashT = setTimeout(() => {
    btn.textContent = prev;
    btn.classList.remove('added');
  }, 1600);
}

function clampGridQtyInput(input, product) {
  if (!input || !product) return;
  const maxSel = Math.max(1, remainingForProduct(product));
  let v = parseInt(input.value, 10);
  if (!Number.isFinite(v) || v < 1) v = 1;
  input.value = Math.min(v, maxSel);
  const wrap = input.closest('.qty-stepper');
  if (!wrap) return;
  v = parseInt(input.value, 10) || 1;
  const dec = wrap.querySelector('[data-action="dec"]');
  const inc = wrap.querySelector('[data-action="inc"]');
  if (dec) dec.disabled = v <= 1;
  if (inc) inc.disabled = v >= maxSel;
}

function renderQuickAddBlock(product) {
  const soldOut = product.stock_quantity === 0;
  const room = remainingForProduct(product);
  if (isPriceOnRequest(product)) {
    return `<div class="product-quick-add">
      <button type="button" class="add-to-cart-btn" disabled>Price on request</button>
    </div>`;
  }
  if (soldOut) {
    return `<div class="product-quick-add">
      <button type="button" class="add-to-cart-btn" disabled>Out of stock</button>
    </div>`;
  }
  if (room <= 0) {
    return `<div class="product-quick-add">
      <button type="button" class="add-to-cart-btn" disabled>Maximum in cart</button>
    </div>`;
  }
  return `<div class="product-quick-add">
    <div class="qty-stepper" data-product-id="${product.id}">
      <button type="button" class="qty-stepper-btn" data-action="dec" aria-label="Decrease quantity">−</button>
      <input type="number" class="qty-stepper-input" min="1" max="${room}" value="1" aria-label="Quantity" />
      <button type="button" class="qty-stepper-btn" data-action="inc" aria-label="Increase quantity">+</button>
    </div>
    <button type="button" class="add-to-cart-btn" data-product-id="${product.id}">Add to cart</button>
  </div>`;
}

function wireModalCartUI(product) {
  const qtyInput = document.getElementById('modal-qty-input');
  const addBtn = document.getElementById('modal-add-btn');
  const successBox = document.getElementById('modal-add-success');
  if (!qtyInput || !addBtn || !successBox) return;

  const dec = document.getElementById('modal-qty-dec');
  const inc = document.getElementById('modal-qty-inc');
  const successLine = document.getElementById('modal-add-success-line');

  function clampModalQty() {
    const r = remainingForProduct(product);
    if (product.stock_quantity === 0 || r < 1) {
      qtyInput.value = '1';
      if (dec) dec.disabled = true;
      if (inc) inc.disabled = true;
      addBtn.disabled = true;
      return;
    }
    let v = parseInt(qtyInput.value, 10);
    if (!Number.isFinite(v) || v < 1) v = 1;
    qtyInput.value = Math.min(v, r);
    v = parseInt(qtyInput.value, 10);
    if (dec) dec.disabled = v <= 1;
    if (inc) inc.disabled = v >= r;
    addBtn.disabled = false;
  }

  const stepBy = delta => {
    successBox.hidden = true;
    let v = parseInt(qtyInput.value, 10) || 1;
    qtyInput.value = v + delta;
    clampModalQty();
  };

  if (dec) dec.addEventListener('click', () => stepBy(-1));
  if (inc) inc.addEventListener('click', () => stepBy(1));
  qtyInput.addEventListener('change', () => {
    successBox.hidden = true;
    clampModalQty();
  });

  addBtn.addEventListener('click', () => {
    successBox.hidden = true;
    const want = parseInt(qtyInput.value, 10) || 1;
    const added = addProductToCart(product, want, { silentToast: true });
    if (added > 0) {
      flashAddedButton(addBtn);
      successLine.textContent =
        added === 1
          ? 'Added 1 item to your cart.'
          : `Added ${added} items to your cart.`;
      successBox.hidden = false;
      clampModalQty();
      refreshProductCardActions(product);
      let msg =
        added === 1
          ? `Added "${product.name}" to your cart.`
          : `Added ${added} x "${product.name}" to your cart.`;
      if (added < want) msg += ` (${added} is the maximum you can add.)`;
      showToast(msg, { actionHref: '/cart', actionLabel: 'View cart' });
    }
  });

  clampModalQty();
}

function bindProductGridActions() {
  const grid = document.getElementById('product-grid');
  if (!grid || grid.dataset.cartBound === '1') return;
  grid.dataset.cartBound = '1';

  grid.addEventListener('change', function (e) {
    const input = e.target.closest ? e.target.closest('.qty-stepper-input') : null;
    if (!input || !grid.contains(input)) return;
    const wrap = input.closest('.qty-stepper');
    if (!wrap) return;
    const pid = parseInt(wrap.dataset.productId, 10);
    const product = allProducts.find(p => p.id === pid);
    if (product) clampGridQtyInput(input, product);
  });

  grid.addEventListener('click', function (e) {
    const card = e.target.closest('.product-card');

    const stepBtn = e.target.closest('.qty-stepper-btn');
    if (stepBtn && card) {
      e.preventDefault();
      e.stopPropagation();
      const wrap = stepBtn.closest('.qty-stepper');
      if (!wrap) return;
      const pid = parseInt(wrap.dataset.productId, 10);
      const product = allProducts.find(p => p.id === pid);
      if (!product) return;
      const input = wrap.querySelector('.qty-stepper-input');
      if (!input) return;
      let v = parseInt(input.value, 10) || 1;
      const maxSel = Math.max(1, remainingForProduct(product));
      if (stepBtn.dataset.action === 'inc') {
        input.value = Math.min(v + 1, maxSel);
      } else {
        input.value = Math.max(1, v - 1);
      }
      clampGridQtyInput(input, product);
      return;
    }

    const addBtn = e.target.closest('.add-to-cart-btn[data-product-id]');
    if (addBtn && card) {
      e.preventDefault();
      e.stopPropagation();
      const pid = parseInt(addBtn.dataset.productId, 10);
      const product = allProducts.find(p => p.id === pid);
      if (!product || product.stock_quantity === 0) return;
      const row = card.querySelector('.qty-stepper-input');
      const qtyRaw = row ? parseInt(row.value, 10) : 1;
      const qty = Math.max(1, Number.isFinite(qtyRaw) ? qtyRaw : 1);
      const added = addProductToCart(product, qty, { feedbackButton: addBtn });
      if (added > 0) {
        refreshProductCardActions(product);
      }
      return;
    }

    // Soft-open product modal (no full reload). Keep href="/products/slug" for SEO
    // and for ctrl/cmd/middle-click → real Worker SEO URL.
    const link = e.target.closest('a.product-card-link');
    if (link && grid.contains(link)) {
      if (e.defaultPrevented) return;
      if (e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      const pid = parseInt(link.getAttribute('data-product-id'), 10);
      const slug = link.getAttribute('data-product-slug') || '';
      if (Number.isFinite(pid) && pid > 0) {
        showProductDetail(pid, slug);
      }
    }
  });
}

// Featured products/categories cards at the top of the shop (set in admin Products tab)
async function loadFeaturedCards() {
  if (CARDS_MODE) return; // featured row is shop-home only
  const grid = document.getElementById('featured-grid');
  if (!grid) return;
  try {
    const res = await fetch(`${API_BASE}/shop-featured`);
    if (!res.ok) throw new Error('shop_featured_http_' + res.status);
    const data = await res.json();
    renderFeaturedCards(Array.isArray(data.cards) ? data.cards : []);
  } catch (error) {
    console.error('Failed to load featured cards:', error);
    grid.hidden = true;
    grid.innerHTML = '';
    document.body.classList.remove('shop-home-featured');
  }
}

function featuredCardHtml(card) {
  const nameHtml = escapeHtml(card.name || '');
  let href;
  let attrs;
  if (card.kind === 'category') {
    const cat = categoryDisplay(card.category || card.name || '');
    href = card.href || categoryPath(cat);
    attrs = `data-featured-kind="category" data-category="${escapeHtml(cat)}"`;
  } else {
    href = card.href || ('/products/' + encodeURIComponent(card.slug || ''));
    attrs = `data-featured-kind="product" data-product-id="${parseInt(card.product_id, 10) || 0}" data-product-slug="${escapeHtml(card.slug || '')}"`;
  }
  return `
<div class="product-card featured-card">
    <a href="${escapeHtml(href)}" class="product-card-link featured-card-link" ${attrs}>
      <div class="featured-card-name">${nameHtml}</div>
      ${productImageHtml(card.image_url, nameHtml, 'product-image')}
    </a>
</div>
  `;
}

let featuredSplide = null;

// Basic carousel: 4 across on desktop, 2 on tablets, one swipeable row on mobiles
function mountFeaturedSplide() {
  const grid = document.getElementById('featured-grid');
  if (!window.Splide || !grid) return;
  if (featuredSplide) {
    featuredSplide.destroy();
    featuredSplide = null;
  }
  featuredSplide = new Splide('#featured-grid', {
    type: 'slide',
    perPage: 4,
    perMove: 1,
    gap: '1.5rem',
    arrows: false,
    pagination: false,
    speed: 400,
    breakpoints: {
      900: { perPage: 2, gap: '1rem', pagination: true },
      540: { perPage: 1, gap: '0.75rem', pagination: true, padding: { left: '0.25rem', right: '0.25rem' } }
    }
  });
  featuredSplide.mount();
}

function renderFeaturedCards(cards) {
  const grid = document.getElementById('featured-grid');
  if (!grid) return;
  const valid = (cards || []).filter(c => c && c.name && c.href);
  if (!valid.length) {
    grid.hidden = true;
    grid.innerHTML = '';
    document.body.classList.remove('shop-home-featured');
    return;
  }
  const useSplide = !!window.Splide;
  grid.classList.toggle('splide', useSplide);
  if (useSplide) {
    grid.innerHTML =
      '<div class="splide__track"><ul class="splide__list">' +
      valid.map(c => '<li class="splide__slide">' + featuredCardHtml(c) + '</li>').join('') +
      '</ul></div>';
  } else {
    grid.innerHTML = valid.map(featuredCardHtml).join('');
  }
  grid.hidden = false;
  document.body.classList.add('shop-home-featured');
  if (useSplide) mountFeaturedSplide();
}

// Scroll past the category chips to the filtered products
function scrollToProductGrid() {
  const grid = document.getElementById('product-grid');
  if (!grid) return;
  grid.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
}

// Same behaviour as the catalogue: product card opens the product modal, category card filters the shop
function bindFeaturedGrid() {
  const grid = document.getElementById('featured-grid');
  if (!grid || grid.dataset.bound === '1') return;
  grid.dataset.bound = '1';
  grid.addEventListener('click', function (e) {
    const link = e.target.closest('a.featured-card-link');
    if (!link || !grid.contains(link)) return;
    if (e.defaultPrevented) return;
    if (e.button !== 0) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (link.dataset.featuredKind === 'category') {
      filterByCategory(link.getAttribute('data-category') || null);
      scrollToProductGrid();
      return;
    }
    const pid = parseInt(link.getAttribute('data-product-id'), 10);
    const slug = link.getAttribute('data-product-slug') || '';
    if (Number.isFinite(pid) && pid > 0) {
      showProductDetail(pid, slug);
    }
  });
}

// Load products from API
async function loadProducts() {
  try {
    const cardsSuffix = CARDS_MODE ? '?cards=1' : '';
    const [productsRes, categoriesRes] = await Promise.all([
      fetch(`${API_BASE}/products${cardsSuffix}`),
      fetch(`${API_BASE}/product-categories${cardsSuffix}`)
    ]);
    if (!productsRes.ok) throw new Error('products_http_' + productsRes.status);
    const productsBody = await productsRes.json();
    if (!Array.isArray(productsBody)) {
      // API returned an error object (or something unexpected) — surface it
      // instead of silently rendering an empty catalogue.
      throw new Error('products_not_a_list: ' + JSON.stringify(productsBody).slice(0, 200));
    }
    allProducts = productsBody;

    let meta = [];
    try {
      if (categoriesRes.ok) {
        const catData = await categoriesRes.json();
        meta = Array.isArray(catData.categories) ? catData.categories : [];
      }
    } catch (_) {
      meta = [];
    }
    categoryMeta = meta;
    categoryMetaByName = new Map();
    meta.forEach(row => {
      const key = categoryKey(row.name);
      if (key) categoryMetaByName.set(key, row);
    });

    buildCategoryFilter(allProducts);
  } catch (error) {
    console.error('Failed to load products:', error);
    document.getElementById('product-grid').innerHTML =
      '<div class="loading">Failed to load ' + (CARDS_MODE ? 'cards' : 'products') + '. Please try again later.</div>';
    const countEl = document.getElementById('shop-results-count');
    if (countEl) countEl.textContent = '';
    updateLoadMoreUi(0, 0);
  }
}

function categoryButtonHtml(cat) {
  const label = escapeHtml(cat);
  const href = categoryPath(cat);
  return `<a href="${href}" class="category-btn" data-category="${label}">${label}</a>`;
}

function buildSeoCategoryLinks(categories) {
  const nav = document.getElementById('seo-category-links');
  if (!nav) return;
  nav.innerHTML = categories
    .map(cat => {
      const label = escapeHtml(cat);
      return `<a href="${categoryPath(cat)}">${label}</a>`;
    })
    .join('');
}

// Build category filter menu (featured first; top 5 visible; rest behind Show more)
function buildCategoryFilter(products) {
  const categoryCount = {};

  products.forEach(product => {
    categoryTags(product.category).forEach(name => {
      categoryCount[name] = (categoryCount[name] || 0) + 1;
    });
  });

  const discovered = Object.keys(categoryCount);
  const metaNames = categoryMeta.map(m => categoryDisplay(m.name)).filter(Boolean);
  const allNames = [...new Set([...discovered, ...metaNames])].filter(name => categoryCount[name] > 0);

  const sortedCategories = allNames.sort((a, b) => {
    const ma = categoryMetaByName.get(categoryKey(a));
    const mb = categoryMetaByName.get(categoryKey(b));
    const fa = !!(ma && ma.featured);
    const fb = !!(mb && mb.featured);
    if (fa !== fb) return fa ? -1 : 1;
    if (fa && fb) {
      const oa = Number(ma.sort_order) || 0;
      const ob = Number(mb.sort_order) || 0;
      if (oa !== ob) return oa - ob;
    }
    const ca = categoryCount[a] || 0;
    const cb = categoryCount[b] || 0;
    if (ca !== cb) return cb - ca;
    return a.localeCompare(b);
  });

  shopCategoryNames = sortedCategories;
  const topCategories = sortedCategories.slice(0, 5);
  const extraCategories = sortedCategories.slice(5);

  buildSeoCategoryLinks(sortedCategories);

  const filterContainer = document.getElementById('category-filter');
  const parts = [
    '<a href="' + HOME_PATH + '" class="category-btn active" data-category="">' + ALL_BUTTON_LABEL + '</a>'
  ];

  topCategories.forEach(cat => {
    parts.push(categoryButtonHtml(cat));
  });

  if (extraCategories.length > 0) {
    parts.push(
      `<button type="button" class="category-toggle-btn" id="category-toggle-btn" aria-expanded="false" aria-controls="category-filter-extra">Show more</button>`
    );
    parts.push(
      `<div id="category-filter-extra" class="category-filter-extra" hidden>${extraCategories.map(categoryButtonHtml).join('')}</div>`
    );
  }

  filterContainer.innerHTML = parts.join('');
}

function parseCategoryKeywords(raw) {
  return String(raw || '')
    .split(',')
    .map(s => s.trim().toLowerCase())
    .filter(Boolean);
}

function productMatchesSearch(product, term) {
  if (!term) return true;
  const words = term.split(/\s+/).filter(Boolean);
  if (!words.length) return true;

  const name = String(product.name || '').toLowerCase();
  const summary = String(product.summary || '').toLowerCase();
  const preview = String(product.preview || '').toLowerCase();
  const description = String(product.description || '').toLowerCase();

  // Card metadata (set, collector number, rarity, condition, language) from the
  // card_listings join on /api/products?cards=1
  const cardFields = [product.set_name, product.set_code, product.collector_number, product.rarity, product.condition, product.language]
    .map((v) => String(v || '').toLowerCase());

  const cats = categoryTags(product.category);
  const catNames = cats.map((c) => c.toLowerCase());
  const catKeywords = [];
  for (const cat of cats) {
    const meta = categoryMetaByName.get(categoryKey(cat));
    if (!meta) continue;
    catKeywords.push(...parseCategoryKeywords(meta.keywords));
  }

  // Every word must match somewhere (words may match different fields and do
  // not need to be adjacent); a word missing entirely filters the product out.
  return words.every((word) =>
    name.includes(word) ||
    summary.includes(word) ||
    preview.includes(word) ||
    description.includes(word) ||
    cardFields.some((v) => v.includes(word)) ||
    catNames.some((c) => c.includes(word)) ||
    catKeywords.some((kw) => kw.startsWith(word) || (word.length >= kw.length && word.startsWith(kw)))
  );
}

function bindCategoryFilter() {
  const filterContainer = document.getElementById('category-filter');
  if (!filterContainer || filterContainer.dataset.bound === '1') return;
  filterContainer.dataset.bound = '1';
  filterContainer.addEventListener('click', function (e) {
    const toggle = e.target.closest('#category-toggle-btn');
    if (toggle && filterContainer.contains(toggle)) {
      e.preventDefault();
      toggleCategoryExtras();
      return;
    }
    const btn = e.target.closest('.category-btn');
    if (!btn || !filterContainer.contains(btn)) return;
    e.preventDefault();
    const cat = btn.getAttribute('data-category') || '';
    filterByCategory(cat || null, btn);
  });
}

function handleSearchInput() {
  const input = document.getElementById('search-input');
  currentSearchTerm = input ? input.value.toLowerCase().trim() : '';
  applyFilters({ resetList: true });
  const modal = document.getElementById('product-modal');
  if (modal && modal.classList.contains('active')) return;
  syncShopUrl();
}

function scheduleSearch() {
  clearTimeout(searchDebounceTimer);
  searchDebounceTimer = setTimeout(handleSearchInput, SEARCH_DEBOUNCE_MS);
}

function sortProductsForCatalogue(products) {
  return products.slice().sort((a, b) => {
    const sa = (Number(a.stock_quantity) || 0) > 0 ? 0 : 1;
    const sb = (Number(b.stock_quantity) || 0) > 0 ? 0 : 1;
    if (sa !== sb) return sa - sb;
    return String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base' });
  });
}

function getFilteredProducts() {
  let filteredProducts = allProducts.slice();

  if (currentSearchTerm) {
    filteredProducts = filteredProducts.filter(product =>
      productMatchesSearch(product, currentSearchTerm)
    );
  }

  if (currentFilter) {
    filteredProducts = filteredProducts.filter(product =>
      categoryTags(product.category).some(c => categoriesSame(c, currentFilter))
    );
  }

  return sortProductsForCatalogue(filteredProducts);
}

function renderCategoryIntro() {
  const el = document.getElementById('shop-category-intro');
  if (!el) return;
  const meta = currentFilter && categoryMetaByName.get(categoryKey(currentFilter));
  const paragraphs = String((meta && meta.intro) || '')
    .split(/\n\s*\n/)
    .map(p => p.trim())
    .filter(Boolean);
  el.innerHTML = paragraphs.map(p => '<p>' + escapeHtml(p) + '</p>').join('');
  el.hidden = !paragraphs.length;
}

// Very short fade/slide whenever the list is re-filtered
function animateGridOnFilter() {
  const grid = document.getElementById('product-grid');
  if (!grid || prefersReducedMotion()) return;
  grid.classList.remove('filter-animate');
  void grid.offsetWidth;
  grid.classList.add('filter-animate');
}

function applyFilters({ resetList = false } = {}) {
  if (resetList) visibleCount = PAGE_SIZE;
  renderCategoryIntro();
  renderProducts(getFilteredProducts());
  animateGridOnFilter();
}

function prefersReducedMotion() {
  return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

function updateLoadMoreUi(shown, total) {
  const wrap = document.getElementById('shop-load-more');
  const status = document.getElementById('shop-load-status');
  const btn = document.getElementById('shop-load-more-btn');
  if (!wrap) return;

  const hasMore = shown > 0 && shown < total;
  wrap.hidden = !hasMore;
  if (status) {
    status.textContent = hasMore ? 'Scroll for more products' : '';
  }
  if (btn) {
    btn.hidden = !hasMore;
    btn.disabled = !hasMore;
  }
}

function loadMoreProducts() {
  if (loadMoreQueued) return;
  const list = getFilteredProducts();
  if (visibleCount >= list.length) {
    updateLoadMoreUi(Math.min(visibleCount, list.length), list.length);
    return;
  }
  loadMoreQueued = true;
  visibleCount = Math.min(visibleCount + PAGE_SIZE, list.length);
  renderProducts(list, { append: true });
  loadMoreQueued = false;
}

function bindInfiniteScroll() {
  const btn = document.getElementById('shop-load-more-btn');
  if (btn && btn.dataset.bound !== '1') {
    btn.dataset.bound = '1';
    btn.addEventListener('click', function () {
      loadMoreProducts();
    });
  }

  const sentinel = document.getElementById('shop-scroll-sentinel');
  if (!sentinel || loadMoreObserver || typeof IntersectionObserver === 'undefined') return;
  if (prefersReducedMotion()) return;

  loadMoreObserver = new IntersectionObserver(
    function (entries) {
      if (!entries.some(function (entry) { return entry.isIntersecting; })) return;
      loadMoreProducts();
    },
    { root: null, rootMargin: SCROLL_LOAD_MARGIN, threshold: 0 }
  );
  loadMoreObserver.observe(sentinel);
}

function toggleCategoryExtras(forceOpen) {
  const extra = document.getElementById('category-filter-extra');
  const toggle = document.getElementById('category-toggle-btn');
  if (!extra || !toggle) return;

  const shouldOpen = typeof forceOpen === 'boolean'
    ? forceOpen
    : !extra.classList.contains('is-open');

  extra.classList.toggle('is-open', shouldOpen);
  extra.hidden = !shouldOpen;
  toggle.setAttribute('aria-expanded', shouldOpen ? 'true' : 'false');
  toggle.textContent = shouldOpen ? 'Show less' : 'Show more';
}

function setActiveCategoryButton(category) {
  const target = category || '';
  document.querySelectorAll('.category-btn').forEach(btn => {
    const btnCat = btn.getAttribute('data-category') || '';
    const isAll = !btnCat && !target;
    btn.classList.toggle('active', isAll || (!!target && categoriesSame(btnCat, target)));
  });

  if (category) {
    const activeBtn = [...document.querySelectorAll('.category-btn')].find(btn =>
      categoriesSame(btn.getAttribute('data-category'), category)
    );
    if (activeBtn && activeBtn.closest('#category-filter-extra')) {
      toggleCategoryExtras(true);
    }
  }
}

function syncShopUrl() {
  history.replaceState(null, '', listUrl());
}

function clearShopSearch() {
  clearTimeout(searchDebounceTimer);
  searchDebounceTimer = null;
  currentSearchTerm = '';
  const input = document.getElementById('search-input');
  if (input) input.value = '';
}

function filterByCategory(category, btnElement, { syncUrl = true } = {}) {
  currentFilter = category ? categoryDisplay(category) : null;
  clearShopSearch();
  if (btnElement) {
    document.querySelectorAll('.category-btn').forEach(btn => btn.classList.remove('active'));
    btnElement.classList.add('active');
  } else {
    setActiveCategoryButton(currentFilter);
  }
  applyFilters({ resetList: true });
  if (syncUrl) {
    syncShopUrl();
  }
}

function productCardHtml(product) {
  const isPreorder =
    product.release_date && new Date(product.release_date) > new Date();
  const releaseDate = isPreorder
    ? new Date(product.release_date).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'long',
        year: 'numeric'
      })
    : null;

  const nameHtml = escapeHtml(product.name || '');
  const summaryHtml = productCardPreview(product);
  const quickAdd = renderQuickAddBlock(product);
  const slugRaw = product.slug || '';
  const slugAttr = escapeHtml(slugRaw);
  const slugHref = (CARDS_MODE ? '/cards/?product=' : '/products/') + encodeURIComponent(slugRaw);
  const outOfStock = (Number(product.stock_quantity) || 0) === 0 && !isPreorder;

  return `
<div class="product-card${outOfStock ? ' product-card--out-of-stock' : ''}">
    <a href="${slugHref}"
       class="product-card-link"
       data-product-id="${product.id}"
       data-product-slug="${slugAttr}">
    ${productImageHtml(product.image_url, nameHtml, 'product-image')}
      ${
        isPreorder
          ? `<div style="position: absolute; top: 10px; left: 10px; background: rgb(var(--color-primary-600)); color: white; padding: 0.25rem 0.75rem; border-radius: 4px; font-size: 0.75rem; font-weight: 600;">PRE-ORDER</div>`
          : ''
      }
      <div class="product-content">
        <div class="product-name">${nameHtml}</div>
        <div class="product-description">${summaryHtml}</div>
        ${cardBadgesHtml(product)}
        ${
          isPreorder
            ? `<div style="font-size: 0.875rem; color: rgb(var(--color-primary-600)); margin: 0.5rem 0; font-weight: 500;">Available ${releaseDate}</div>`
            : ''
        }
        <div class="product-footer">
          <div>
            <div class="product-price">${displayPrice(product)}</div>
            ${(() => {
              const stock = formatPublicStock(product.stock_quantity, {
                hideWhenPlenty: true
              });
              if (!stock.text) return '';
              return `<div class="product-stock ${stock.className}">${stock.text}</div>`;
            })()}
          </div>
        </div>
      </div>
    </a>
    <div class="product-card-actions">
      ${quickAdd}
    </div>
</div>
  `;
}

function refreshProductCardActions(product) {
  if (!product) return;
  const grid = document.getElementById('product-grid');
  if (!grid) return;
  const stepper = grid.querySelector('.qty-stepper[data-product-id="' + product.id + '"]');
  const card = stepper
    ? stepper.closest('.product-card')
    : grid.querySelector('.product-card-link[data-product-id="' + product.id + '"]')?.closest('.product-card');
  const actions = card && card.querySelector('.product-card-actions');
  if (!actions) return;
  actions.innerHTML = renderQuickAddBlock(product);
  const input = actions.querySelector('.qty-stepper-input');
  if (input) clampGridQtyInput(input, product);
}

function clampRenderedCards(grid, items) {
  items.forEach(p => {
    const row = grid.querySelector(
      `.qty-stepper[data-product-id="${p.id}"] .qty-stepper-input`
    );
    if (row) clampGridQtyInput(row, p);
  });
}

function renderProducts(products, options) {
  const opts = options || {};
  const grid = document.getElementById('product-grid');
  const countEl = document.getElementById('shop-results-count');
  const list = products || [];
  const hasFilters = !!(currentSearchTerm || currentFilter);
  const append = !!opts.append && grid.querySelector('.product-card');

  if (!list.length) {
    if (countEl) countEl.textContent = '';
    updateLoadMoreUi(0, 0);
    if (hasFilters) {
      grid.innerHTML = `
      <div class="empty-state">
        <h2>${CARDS_MODE ? 'No matching cards' : 'No matching products'}</h2>
        <p>Try a different search or category.</p>
        <button type="button" class="category-btn" id="shop-clear-filters">Clear filters</button>
      </div>
    `;
      document.getElementById('shop-clear-filters')?.addEventListener('click', function () {
        currentSearchTerm = '';
        currentFilter = null;
        visibleCount = PAGE_SIZE;
        const input = document.getElementById('search-input');
        if (input) input.value = '';
        setActiveCategoryButton(null);
        applyFilters({ resetList: true });
        syncShopUrl();
      });
    } else {
      grid.innerHTML = `
      <div class="empty-state">
        <h2>${CARDS_MODE ? 'No cards available yet' : 'No products available yet'}</h2>
        <p>Check back soon for new ${CARDS_MODE ? 'cards' : 'items'}!</p>
      </div>
    `;
    }
    return;
  }

  if (visibleCount < 1) visibleCount = PAGE_SIZE;
  if (visibleCount > list.length) visibleCount = list.length;

  const alreadyShown = append ? grid.querySelectorAll('.product-card').length : 0;
  const start = append ? alreadyShown : 0;
  const pageItems = list.slice(start, visibleCount);

  if (countEl) {
    countEl.textContent =
      'Showing ' + visibleCount + ' of ' + list.length;
  }

  if (append && pageItems.length) {
    grid.insertAdjacentHTML('beforeend', pageItems.map(productCardHtml).join(''));
    clampRenderedCards(grid, pageItems);
  } else {
    grid.innerHTML = list.slice(0, visibleCount).map(productCardHtml).join('');
    clampRenderedCards(grid, list.slice(0, visibleCount));
  }

  updateLoadMoreUi(visibleCount, list.length);
  scheduleFillViewport();
}

function scheduleFillViewport() {
  if (prefersReducedMotion()) return;
  requestAnimationFrame(function () {
    const wrap = document.getElementById('shop-load-more');
    const sentinel = document.getElementById('shop-scroll-sentinel');
    if (!wrap || wrap.hidden || !sentinel) return;
    const rect = sentinel.getBoundingClientRect();
    if (rect.top <= window.innerHeight + 480) loadMoreProducts();
  });
}

// Show product detail modal
window.showProductDetail = async function (productId, slug) {
  try {
    const response = await fetch(`${API_BASE}/products/${productId}`);
    if (!response.ok) throw new Error('product_http_' + response.status);
    const product = await response.json();
    if (!product || product.error) throw new Error('product_not_found');

    const productSlug = slug || product.slug;
    if (productSlug) {
      history.replaceState(null, '', (CARDS_MODE ? '/cards/?product=' : '/products/') + encodeURIComponent(productSlug));
    }

    const isPreorder =
      product.release_date && new Date(product.release_date) > new Date();
    const releaseDate = isPreorder
      ? new Date(product.release_date).toLocaleDateString('en-GB', {
          day: 'numeric',
          month: 'long',
          year: 'numeric'
        })
      : null;

    const modal = document.getElementById('product-modal');
    const modalBody = document.getElementById('modal-body');
    const nameHtml = escapeHtml(product.name || '');
    const room = remainingForProduct(product);
    const galleryUrls = productGalleryUrls(product);
    let modalImageHtml = '';
    if (galleryUrls.length > 1) {
      modalImageHtml = `
<div class="product-gallery" id="product-gallery">
<img class="product-gallery-image" src="${escapeHtml(galleryUrls[0])}" alt="${nameHtml}" referrerpolicy="no-referrer">
<button type="button" class="product-gallery-nav product-gallery-prev" aria-label="Previous image"><span class="product-gallery-chevron"></span></button>
<button type="button" class="product-gallery-nav product-gallery-next" aria-label="Next image"><span class="product-gallery-chevron"></span></button>
<span class="product-gallery-status" aria-live="polite">1 / ${galleryUrls.length}</span>
</div>`;
    } else {
      modalImageHtml = productImageSrc(product.image_url)
        ? productImageHtml(
            product.image_url,
            nameHtml,
            '',
            'width: 100%; max-height: 400px; object-fit: contain; border-radius: 8px; margin-bottom: 1.5rem; background: rgb(var(--color-neutral-100));'
          )
        : '';
    }

    const richHtml = product.full_description
      ? sanitizeProductHtml(normalizeProductHtml(product.full_description))
      : product.summary
        ? `<p>${escapeHtml(product.summary)}</p>`
        : '';

    let actionsHtml;
    if (isPriceOnRequest(product)) {
      actionsHtml = `<button type="button" class="add-to-cart-btn" disabled style="width: 100%; padding: 1rem; font-size: 1.1rem;">Price on request</button>`;
    } else if (product.stock_quantity === 0) {
      actionsHtml = `<button type="button" class="add-to-cart-btn" disabled style="width: 100%; padding: 1rem; font-size: 1.1rem;">Out of stock</button>`;
    } else if (room <= 0) {
      actionsHtml = `<button type="button" class="add-to-cart-btn" disabled style="width: 100%; padding: 1rem; font-size: 1.1rem;">Maximum in cart</button>`;
    } else {
      actionsHtml = `
        <div class="modal-product-actions">
          <div class="qty-stepper">
            <button type="button" class="qty-stepper-btn" id="modal-qty-dec" aria-label="Decrease quantity">−</button>
            <input type="number" class="qty-stepper-input" id="modal-qty-input" min="1" max="${room}" value="1" aria-label="Quantity" />
            <button type="button" class="qty-stepper-btn" id="modal-qty-inc" aria-label="Increase quantity">+</button>
          </div>
          <button type="button" class="add-to-cart-btn" id="modal-add-btn" style="width: auto; padding: 1rem 1.25rem; font-size: 1.1rem;">Add to cart</button>
          <div id="modal-add-success" class="modal-add-success" hidden role="status">
            <span id="modal-add-success-line"></span>
            <div class="modal-add-success-actions">
              <button type="button" id="modal-keep-shopping" style="padding: 0.5rem 1rem; border-radius: 8px; border: 1px solid rgb(var(--color-neutral-300)); background: rgb(var(--color-neutral-100)); cursor: pointer; font-weight: 600; color: rgb(var(--color-neutral-800));">Keep shopping</button>
              <a href="/cart" style="padding: 0.5rem 1rem; border-radius: 8px; display: inline-block; text-decoration: none; background: rgb(var(--color-primary-600)); color: white; font-weight: 600;">View cart</a>
            </div>
          </div>
        </div>`;
    }

    modalBody.innerHTML = `
<div style="padding: 2rem;">
${modalImageHtml}
${isPreorder ? `<div style="display: inline-block; background: rgb(var(--color-primary-600)); color: white; padding: 0.5rem 1rem; border-radius: 6px; font-size: 0.875rem; font-weight: 600; margin-bottom: 1rem;">PRE-ORDER</div>` : ''}
<h2 id="modal-product-title" style="margin: 0 0 1rem 0; color: rgb(var(--color-neutral-800));">${nameHtml}</h2>
${cardModalMetaHtml(product)}
${isPreorder ? `<div style="font-size: 1rem; color: rgb(var(--color-primary-600)); margin-bottom: 1rem; font-weight: 500;">Available from ${releaseDate}</div>` : ''}
<div style="font-size: 2rem; font-weight: 700; color: rgb(var(--color-primary-600)); margin-bottom: 1rem;">${displayPrice(product)}</div>
<div style="margin-bottom: 1rem; color: rgb(var(--color-neutral-600));">
<strong>Stock:</strong> ${escapeHtml(formatPublicStock(product.stock_quantity).text)}
</div>
${richHtml ? `<div style="line-height: 1.6; margin-bottom: 1.5rem; color: rgb(var(--color-neutral-700));">${richHtml}</div>` : ''}
${relatedCategoryLinksHtml(product)}
${actionsHtml}
</div>`;

    lastModalFocus = document.activeElement;
    modal.hidden = false;
    modal.classList.add('active');
    document.body.style.overflow = 'hidden';
    document.getElementById('modal-close-btn')?.focus();
    bindModalRelatedLinks();
    wireProductGallery(galleryUrls, product.name || '');
    if (product.stock_quantity > 0 && room > 0) {
      wireModalCartUI(product);
      document.getElementById('modal-keep-shopping')?.addEventListener('click', () => closeProductModal());
    }
  } catch (error) {
    console.error('Failed to load product details:', error);
  }
};
window.closeProductModal = function() {
  const modal = document.getElementById('product-modal');
  if (modal) {
    modal.classList.remove('active');
    modal.hidden = true;
  }
  document.body.style.overflow = '';
  productGalleryNav = null;
  if (lastModalFocus && typeof lastModalFocus.focus === 'function') {
    lastModalFocus.focus();
  }
  lastModalFocus = null;
  syncShopUrl();
};

function applyShopStateFromUrl() {
  const loc = readShopLocation();
  const pageParam = parseInt(new URLSearchParams(window.location.search).get('page'), 10);
  currentFilter = loc.category ? categoryFromSlug(loc.category) : null;
  currentSearchTerm = loc.q.toLowerCase();
  visibleCount = pageParam > 1 ? pageParam * PAGE_SIZE : PAGE_SIZE;

  const input = document.getElementById('search-input');
  if (input) input.value = loc.q;

  setActiveCategoryButton(currentFilter);
  applyFilters();
  return loc;
}

// Close modal on background click
document.addEventListener('click', function(e) {
if (e.target.id === 'product-modal') {
closeProductModal();
}
});

document.addEventListener('keydown', function (e) {
  const modal = document.getElementById('product-modal');
  if (!modal || !modal.classList.contains('active')) return;
  if (e.key === 'Escape') {
    closeProductModal();
    return;
  }
  if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && productGalleryNav) {
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    e.preventDefault();
    productGalleryNav(e.key === 'ArrowLeft' ? -1 : 1);
  }
});

document.addEventListener('DOMContentLoaded', async function() {
  bindProductGridActions();
  bindCategoryFilter();
  bindInfiniteScroll();
  bindFeaturedGrid();

  const searchInput = document.getElementById('search-input');
  if (searchInput) {
    searchInput.addEventListener('input', scheduleSearch);
  }
  document.getElementById('modal-close-btn')?.addEventListener('click', function () {
    closeProductModal();
  });

  const initialTasks = [loadProducts()];
  if (!CARDS_MODE) initialTasks.push(loadFeaturedCards());
  await Promise.all(initialTasks);
  updateCartBadge();

  // Always render, even when the catalogue is empty — otherwise the grid
  // stays on "Loading..." until the first filter click.
  const loc = applyShopStateFromUrl();
  const match = loc.product && allProducts.find(p => p.slug === loc.product);
  if (match) showProductDetail(match.id, match.slug);
});
