/**
 * Admin shop POS: record cash / bank-transfer sales and list recent orders.
 */
(function (global) {
  let productsCache = [];
  let lines = [];
  let lineSeq = 1;
  // Orders-tab sale form: "products" lists regular shop products, "cards" lists
  // only card products (is_card) with a search box to narrow the long card list.
  let posMode = 'products';
  let cardSearchTerm = '';

  function escapeHtml(s) {
    if (s == null) return '';
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatGbp(pence) {
    const n = (Number(pence) || 0) / 100;
    return new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(n);
  }

  function formatWhen(iso) {
    const d = new Date(String(iso || '').includes('T') || String(iso || '').includes(' ')
      ? String(iso).replace(' ', 'T')
      : iso);
    if (Number.isNaN(d.getTime())) return String(iso || '').slice(0, 16);
    return d.toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function methodLabel(method, channel) {
    const m = String(method || '').toLowerCase();
    if (m === 'cash') return 'Cash';
    if (m === 'bank_transfer') return 'Bank transfer';
    if (m === 'store_credit') return 'Store credit';
    if (m === 'pay_later') return 'Pay later';
    if (m === 'cardmarket') return 'Cardmarket sale';
    if (m === 'sumup') return channel === 'pos' ? 'SumUp (POS)' : 'SumUp';
    return m || '—';
  }

  function channelLabel(channel) {
    if (channel === 'pos') return 'POS';
    if (channel === 'online') return 'Online';
    return channel || '—';
  }

  function isCard(p) {
    return Number(p.is_card) === 1 || p.card_listing_id != null;
  }

  function listedProducts() {
    return productsCache.filter(function (p) {
      if (Number(p.is_active) !== 1 || (p.catalog_status || 'listed') === 'archived') return false;
      return posMode === 'cards' ? isCard(p) : !isCard(p);
    });
  }

  function visibleProducts() {
    const list = listedProducts();
    const term = cardSearchTerm.trim().toLowerCase();
    if (posMode !== 'cards' || !term) return list;
    return list.filter(function (p) {
      return [p.name, p.slug, p.category, p.summary, p.description].some(function (v) {
        return String(v || '').toLowerCase().includes(term);
      });
    });
  }

  function renderProductOptions(selectedId) {
    const opts = ['<option value="">Select ' + (posMode === 'cards' ? 'card' : 'product') + '…</option>'];
    visibleProducts().forEach(function (p) {
      const stock = Number(p.stock_quantity) || 0;
      const sel = Number(selectedId) === Number(p.id) ? ' selected' : '';
      opts.push(
        '<option value="' + p.id + '"' + sel + '>' +
        escapeHtml(p.name) + ' — ' + formatGbp(p.price) + ' (' + stock + ' in stock)' +
        '</option>'
      );
    });
    return opts.join('');
  }

  function lineTotalPence(line) {
    const qty = Math.max(0, parseInt(line.quantity, 10) || 0);
    const unit = Math.max(0, parseInt(line.unit_price_pence, 10) || 0);
    return qty * unit;
  }

  function cartTotalPence() {
    return lines.reduce(function (sum, line) { return sum + lineTotalPence(line); }, 0);
  }

  function renderLines() {
    const wrap = document.getElementById('pos-lines');
    const totalEl = document.getElementById('pos-cart-total');
    if (!wrap) return;

    if (!lines.length) {
      wrap.innerHTML = '<p class="admin-text-muted">No lines yet. Add a product below.</p>';
      if (totalEl) totalEl.textContent = formatGbp(0);
      return;
    }

    wrap.innerHTML = lines.map(function (line) {
      return (
        '<div class="admin-flex admin-mb-1" style="flex-wrap: wrap; align-items: end; gap: 0.75rem;" data-line-id="' + line.id + '">' +
          '<div style="flex: 2; min-width: 180px;">' +
            '<label class="form-label">Product</label>' +
            '<select class="form-select pos-product" data-line-id="' + line.id + '">' +
              renderProductOptions(line.product_id) +
            '</select>' +
          '</div>' +
          '<div style="width: 5rem;">' +
            '<label class="form-label">Qty</label>' +
            '<input type="number" class="form-input pos-qty" data-line-id="' + line.id + '" min="1" max="999" value="' + escapeHtml(line.quantity) + '">' +
          '</div>' +
          '<div style="width: 7rem;">' +
            '<label class="form-label">Unit (£)</label>' +
            '<input type="number" class="form-input pos-unit" data-line-id="' + line.id + '" min="0" step="0.01" value="' + (Number(line.unit_price_pence) / 100).toFixed(2) + '">' +
          '</div>' +
          '<div style="min-width: 5rem;">' +
            '<label class="form-label">Line</label>' +
            '<div class="admin-text-small" style="padding: 0.6rem 0;">' + formatGbp(lineTotalPence(line)) + '</div>' +
          '</div>' +
          '<div>' +
            '<button type="button" class="btn btn-secondary pos-remove" data-line-id="' + line.id + '">Remove</button>' +
          '</div>' +
        '</div>'
      );
    }).join('');

    if (totalEl) totalEl.textContent = formatGbp(cartTotalPence());
  }

  function findLine(id) {
    return lines.find(function (l) { return String(l.id) === String(id); });
  }

  function onProductChange(lineId, productId) {
    const line = findLine(lineId);
    if (!line) return;
    const product = productsCache.find(function (p) { return Number(p.id) === Number(productId); });
    line.product_id = productId ? Number(productId) : null;
    if (product) {
      line.unit_price_pence = Number(product.price) || 0;
      line.catalogue_price_pence = Number(product.price) || 0;
    }
    renderLines();
  }

  function bindLineEvents() {
    const wrap = document.getElementById('pos-lines');
    if (!wrap || wrap._posBound) return;
    wrap._posBound = true;
    wrap.addEventListener('change', function (e) {
      const t = e.target;
      const lineId = t.getAttribute('data-line-id');
      if (!lineId) return;
      if (t.classList.contains('pos-product')) {
        onProductChange(lineId, t.value);
      }
    });
    wrap.addEventListener('input', function (e) {
      const t = e.target;
      const lineId = t.getAttribute('data-line-id');
      if (!lineId) return;
      const line = findLine(lineId);
      if (!line) return;
      if (t.classList.contains('pos-qty')) {
        line.quantity = Math.max(1, parseInt(t.value, 10) || 1);
      }
      if (t.classList.contains('pos-unit')) {
        const pounds = parseFloat(t.value);
        line.unit_price_pence = Number.isFinite(pounds) ? Math.round(pounds * 100) : 0;
      }
      const totalEl = document.getElementById('pos-cart-total');
      if (totalEl) totalEl.textContent = formatGbp(cartTotalPence());
      const row = t.closest('[data-line-id]');
      if (row) {
        const lineLabel = row.querySelector('.admin-text-small');
        if (lineLabel) lineLabel.textContent = formatGbp(lineTotalPence(line));
      }
    });
    wrap.addEventListener('click', function (e) {
      const btn = e.target.closest('.pos-remove');
      if (!btn) return;
      const lineId = btn.getAttribute('data-line-id');
      lines = lines.filter(function (l) { return String(l.id) !== String(lineId); });
      renderLines();
    });
  }

  function addLine() {
    lines.push({
      id: lineSeq++,
      product_id: null,
      quantity: 1,
      unit_price_pence: 0,
      catalogue_price_pence: 0
    });
    renderLines();
  }

  function setStatus(msg, isError) {
    const el = document.getElementById('pos-status');
    if (!el) return;
    el.textContent = msg || '';
    el.style.color = isError ? 'rgb(var(--color-primary-700))' : 'rgb(var(--color-neutral-600))';
  }

  async function loadProducts(apiBase, sessionToken) {
    const res = await fetch(apiBase + '/admin/products', {
      headers: { 'X-Session-Token': sessionToken }
    });
    if (!res.ok) throw new Error('Failed to load products');
    const data = await res.json();
    productsCache = data.products || data || [];
    if (!Array.isArray(productsCache)) productsCache = [];
  }

  function showDeliveredChecked() {
    const el = document.getElementById('orders-show-delivered');
    return !!(el && el.checked);
  }

  function payLaterOnlyChecked() {
    const el = document.getElementById('orders-pay-later-only');
    return !!(el && el.checked);
  }

  function syncCustomerNameLabel() {
    const payLater = document.getElementById('pos-payment-method')?.value === 'pay_later';
    const label = document.getElementById('pos-customer-name-label');
    const input = document.getElementById('pos-customer-name');
    if (label) label.textContent = payLater ? 'Customer name' : 'Customer name (optional)';
    if (input) input.placeholder = payLater ? 'Name' : 'Walk-in';
  }

  function usableCustomerName(value) {
    const name = String(value || '').trim().replace(/\s+/g, ' ');
    if (name.length < 2 || name.length > 200) return '';
    if (/^walk[\s-]?in$/i.test(name)) return '';
    return name;
  }

  function askCustomerName(prefill) {
    return new Promise(function (resolve) {
      let settled = false;
      const finish = function (value) {
        if (settled) return;
        settled = true;
        resolve(value);
      };
      if (!global.Modal || typeof global.Modal.form !== 'function') {
        finish(global.prompt('Customer name for this pay later order', prefill || ''));
        return;
      }
      const modal = global.Modal.form({
        title: 'Customer name',
        size: 'sm',
        submitText: 'Mark pay later',
        formContent:
          '<p class="admin-text-muted">Pay later orders need the customer\'s name.</p>' +
          '<label class="form-label" for="pay-later-name">Name</label>' +
          '<input id="pay-later-name" name="name" class="form-input" autocomplete="name" value="' + escapeHtml(prefill || '') + '">',
        validate: function (form) {
          const input = form.querySelector('[name="name"]');
          if (!usableCustomerName(input && input.value)) return 'Enter the customer\'s name.';
          return null;
        },
        onSubmit: function (formData) {
          finish(String(formData.get('name') || '').trim());
          modal.close();
        }
      });
      modal.options.onClose = function () { finish(null); };
    });
  }

  const DELIVERY_PAYMENT_METHODS = [
    ['cash', 'Cash'],
    ['bank_transfer', 'Bank transfer'],
    ['sumup', 'SumUp'],
    ['store_credit', 'Store credit'],
    ['cardmarket', 'Cardmarket sale (cards only)']
  ];

  function normaliseDeliveryPaymentMethod(value) {
    const m = String(value || '').toLowerCase().trim();
    return DELIVERY_PAYMENT_METHODS.some(function (pair) { return pair[0] === m; }) ? m : null;
  }

  function askDeliveryPaymentMethod() {
    return new Promise(function (resolve) {
      let settled = false;
      const finish = function (value) {
        if (settled) return;
        settled = true;
        resolve(value);
      };
      if (!global.Modal || typeof global.Modal.form !== 'function') {
        finish(normaliseDeliveryPaymentMethod(global.prompt('Payment method for this pay later order (cash, bank_transfer, sumup, store_credit)', '')));
        return;
      }
      const modal = global.Modal.form({
        title: 'Payment method',
        size: 'sm',
        submitText: 'Mark delivered',
        formContent:
          '<p class="admin-text-muted">This pay later order needs a payment method before it can be marked delivered.</p>' +
          '<label class="form-label" for="delivered-payment-method">How did the customer pay?</label>' +
          '<select id="delivered-payment-method" name="payment_method" class="form-select">' +
          '<option value="">Select payment method…</option>' +
          DELIVERY_PAYMENT_METHODS.map(function (pair) {
            return '<option value="' + pair[0] + '">' + pair[1] + '</option>';
          }).join('') +
          '</select>',
        validate: function (form) {
          const input = form.querySelector('[name="payment_method"]');
          if (!normaliseDeliveryPaymentMethod(input && input.value)) return 'Choose a payment method.';
          return null;
        },
        onSubmit: function (formData) {
          finish(normaliseDeliveryPaymentMethod(formData.get('payment_method')));
          modal.close();
        }
      });
      modal.options.onClose = function () { finish(null); };
    });
  }

  function deliveryLabel(status) {
    return String(status || 'undelivered').toLowerCase() === 'delivered' ? 'Delivered' : 'Undelivered';
  }

  function renderOrders(orders, apiBase, sessionToken) {
    const list = document.getElementById('orders-list');
    if (!list) return;
    if (!orders.length) {
      let empty = 'No undelivered shop orders.';
      if (payLaterOnlyChecked() && showDeliveredChecked()) empty = 'No pay later shop orders.';
      else if (payLaterOnlyChecked()) empty = 'No undelivered pay later orders.';
      else if (showDeliveredChecked()) empty = 'No shop orders found.';
      list.innerHTML = '<p class="admin-text-muted">' + empty + '</p>';
      return;
    }
    list.innerHTML = (
      '<div class="table-wrapper"><div style="overflow-x: auto;"><table>' +
      '<thead><tr>' +
      '<th>When</th><th>Order</th><th>Customer</th><th>Channel</th><th>Method</th><th>Items</th><th style="text-align:right;">Total</th><th>Delivery</th><th></th>' +
      '</tr></thead><tbody>' +
      orders.map(function (o) {
        const items = (o.items || []).map(function (it) {
          return escapeHtml(it.product_name) + ' ×' + escapeHtml(it.quantity);
        }).join('; ') || '—';
        const isDelivered = String(o.delivery_status || '').toLowerCase() === 'delivered';
        const isPayLater = Number(o.pay_later) === 1;
        const deliveryAction = isDelivered
          ? '<button type="button" class="btn btn-secondary pos-mark-undelivered" data-order-id="' + o.id + '">Mark undelivered</button>'
          : '<button type="button" class="btn btn-primary pos-mark-delivered" data-order-id="' + o.id + '" data-pay-later="' + (isPayLater ? '1' : '0') + '">Mark delivered</button>';
        const payLaterAction = isPayLater
          ? '<button type="button" class="btn btn-secondary pos-clear-pay-later" data-order-id="' + o.id + '">Clear pay later</button>'
          : '<button type="button" class="btn btn-secondary pos-mark-pay-later" data-order-id="' + o.id + '" data-customer-name="' + escapeHtml(o.name || '') + '">Pay later</button>';
        const methodIsPayLater = String(o.payment_method || '').toLowerCase() === 'pay_later';
        const method = escapeHtml(methodLabel(o.payment_method, o.sale_channel)) +
          (isPayLater && !methodIsPayLater ? '<br><span class="admin-text-muted admin-text-small">Pay later</span>' : '');
        return (
          '<tr>' +
          '<td>' + escapeHtml(formatWhen(o.completed_at || o.created_at)) + '</td>' +
          '<td><code>' + escapeHtml(o.order_number) + '</code></td>' +
          '<td>' + escapeHtml(o.name || '') + '<br><span class="admin-text-muted admin-text-small">' + escapeHtml(o.email || '') + '</span></td>' +
          '<td>' + escapeHtml(channelLabel(o.sale_channel)) + '</td>' +
          '<td>' + method + '</td>' +
          '<td class="admin-text-small">' + items + '</td>' +
          '<td style="text-align:right;">' + formatGbp(o.total) + '</td>' +
          '<td>' + escapeHtml(deliveryLabel(o.delivery_status)) + '</td>' +
          '<td><div class="admin-flex" style="flex-wrap: wrap; gap: 0.4rem;">' + deliveryAction + payLaterAction + '</div></td>' +
          '</tr>'
        );
      }).join('') +
      '</tbody></table></div></div>'
    );

    list.querySelectorAll('.pos-mark-delivered, .pos-mark-undelivered').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        const id = btn.getAttribute('data-order-id');
        const next = btn.classList.contains('pos-mark-delivered') ? 'delivered' : 'undelivered';
        if (next === 'delivered' && btn.getAttribute('data-pay-later') === '1') {
          const method = await askDeliveryPaymentMethod();
          if (!method) return;
          markDeliveryStatus(apiBase, sessionToken, id, next, method);
          return;
        }
        markDeliveryStatus(apiBase, sessionToken, id, next);
      });
    });
    list.querySelectorAll('.pos-mark-pay-later, .pos-clear-pay-later').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const id = btn.getAttribute('data-order-id');
        const enable = btn.classList.contains('pos-mark-pay-later');
        markPayLater(apiBase, sessionToken, id, enable, btn.getAttribute('data-customer-name') || '');
      });
    });
  }

  async function markDeliveryStatus(apiBase, sessionToken, orderId, deliveryStatus, paymentMethod) {
    try {
      const body = { delivery_status: deliveryStatus };
      if (paymentMethod) body.payment_method = paymentMethod;
      const res = await fetch(apiBase + '/admin/orders/' + encodeURIComponent(orderId) + '/delivery-status', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Session-Token': sessionToken
        },
        body: JSON.stringify(body)
      });
      const data = await res.json().catch(function () { return {}; });
      if (!res.ok) throw new Error(data.message || data.error || res.statusText);
      await loadOrders(apiBase, sessionToken);
    } catch (err) {
      const list = document.getElementById('orders-list');
      if (list) {
        const note = document.createElement('p');
        note.className = 'admin-text-muted';
        note.textContent = 'Could not update delivery status: ' + String(err.message || err);
        list.prepend(note);
      }
    }
  }

  async function markPayLater(apiBase, sessionToken, orderId, enable, currentName) {
    try {
      const body = { pay_later: enable };
      if (enable && !usableCustomerName(currentName)) {
        const entered = await askCustomerName('');
        const name = usableCustomerName(entered);
        if (!name) return;
        body.name = name;
      }
      const res = await fetch(apiBase + '/admin/orders/' + encodeURIComponent(orderId) + '/pay-later', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Session-Token': sessionToken
        },
        body: JSON.stringify(body)
      });
      const data = await res.json().catch(function () { return {}; });
      if (!res.ok) throw new Error(data.message || data.error || res.statusText);
      await loadOrders(apiBase, sessionToken);
    } catch (err) {
      const list = document.getElementById('orders-list');
      if (list) {
        const note = document.createElement('p');
        note.className = 'admin-text-muted';
        note.textContent = 'Could not update pay later: ' + String(err.message || err);
        list.prepend(note);
      }
    }
  }

  async function loadOrders(apiBase, sessionToken) {
    const list = document.getElementById('orders-list');
    if (list) list.innerHTML = '<p class="admin-text-muted">Loading orders…</p>';
    const qs = new URLSearchParams({ limit: '50' });
    if (showDeliveredChecked()) qs.set('include_delivered', '1');
    if (payLaterOnlyChecked()) qs.set('pay_later', '1');
    const res = await fetch(apiBase + '/admin/orders?' + qs.toString(), {
      headers: { 'X-Session-Token': sessionToken }
    });
    if (!res.ok) throw new Error('Failed to load orders');
    const data = await res.json();
    renderOrders(data.orders || [], apiBase, sessionToken);
  }

  async function submitSale(apiBase, sessionToken) {
    const paymentMethod = document.getElementById('pos-payment-method')?.value;
    const name = document.getElementById('pos-customer-name')?.value?.trim() || '';
    const email = document.getElementById('pos-customer-email')?.value?.trim() || '';
    const notes = document.getElementById('pos-notes')?.value?.trim() || '';

    const payLater = paymentMethod === 'pay_later';
    const cardmarket = paymentMethod === 'cardmarket';
    if (paymentMethod !== 'cash' && paymentMethod !== 'bank_transfer' && !payLater && !cardmarket) {
      setStatus('Choose cash, bank transfer, pay later, or cardmarket sale.', true);
      return;
    }
    if (payLater && !usableCustomerName(name)) {
      setStatus('Pay later needs the customer\'s name.', true);
      return;
    }

    const payloadItems = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line.product_id) {
        setStatus('Each line needs a product.', true);
        return;
      }
      const qty = parseInt(line.quantity, 10) || 0;
      if (qty < 1) {
        setStatus('Quantity must be at least 1.', true);
        return;
      }
      payloadItems.push({
        product_id: line.product_id,
        quantity: qty,
        unit_price_pence: Math.max(0, parseInt(line.unit_price_pence, 10) || 0)
      });
    }
    if (!payloadItems.length) {
      setStatus('Add at least one product line.', true);
      return;
    }
    if (cardmarket) {
      const nonCard = payloadItems.some(function (item) {
        const p = productsCache.find(function (c) { return Number(c.id) === Number(item.product_id); });
        return !p || !isCard(p);
      });
      if (nonCard) {
        setStatus('A cardmarket sale can only contain trading cards — remove non-card lines or pick another payment method.', true);
        return;
      }
    }

    const btn = document.getElementById('pos-submit-btn');
    if (btn) btn.disabled = true;
    setStatus('Recording sale…');

    try {
      const res = await fetch(apiBase + '/admin/shop/pos-sale', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Session-Token': sessionToken
        },
        body: JSON.stringify({
          payment_method: paymentMethod,
          name: name || undefined,
          email: email || undefined,
          notes: notes || undefined,
          items: payloadItems
        })
      });
      const data = await res.json().catch(function () { return {}; });
      if (!res.ok) {
        const msg = data.message || data.error || res.statusText;
        setStatus('Sale failed: ' + msg, true);
        return;
      }
      setStatus('Sale recorded: ' + (data.order_number || 'ok'));
      lines = [];
      renderLines();
      const nameEl = document.getElementById('pos-customer-name');
      const emailEl = document.getElementById('pos-customer-email');
      const notesEl = document.getElementById('pos-notes');
      if (nameEl) nameEl.value = '';
      if (emailEl) emailEl.value = '';
      if (notesEl) notesEl.value = '';
      await loadProducts(apiBase, sessionToken);
      await loadOrders(apiBase, sessionToken);
    } catch (err) {
      setStatus('Sale failed: ' + String(err.message || err), true);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function bindPosModeTabs() {
    const buttons = document.querySelectorAll('.pos-mode-btn');
    buttons.forEach(function (btn) {
      if (btn._posModeBound) return;
      btn._posModeBound = true;
      btn.addEventListener('click', function () {
        posMode = btn.getAttribute('data-pos-mode') === 'cards' ? 'cards' : 'products';
        buttons.forEach(function (b) {
          b.classList.toggle('active', b === btn);
        });
        const search = document.getElementById('pos-card-search');
        if (search) search.style.display = posMode === 'cards' ? '' : 'none';
        renderLines();
      });
    });
    const search = document.getElementById('pos-card-search');
    if (search && !search._posSearchBound) {
      search._posSearchBound = true;
      search.addEventListener('input', function () {
        cardSearchTerm = search.value || '';
        renderLines();
      });
    }
  }

  async function init(apiBase, sessionToken) {
    bindLineEvents();
    bindPosModeTabs();
    const addBtn = document.getElementById('pos-add-line-btn');
    const submitBtn = document.getElementById('pos-submit-btn');
    const showDelivered = document.getElementById('orders-show-delivered');
    const payLaterOnly = document.getElementById('orders-pay-later-only');
    const paymentMethod = document.getElementById('pos-payment-method');
    if (paymentMethod && !paymentMethod._posBound) {
      paymentMethod._posBound = true;
      paymentMethod.addEventListener('change', syncCustomerNameLabel);
    }
    syncCustomerNameLabel();
    if (addBtn && !addBtn._posBound) {
      addBtn._posBound = true;
      addBtn.addEventListener('click', function () { addLine(); });
    }
    if (submitBtn && !submitBtn._posBound) {
      submitBtn._posBound = true;
      submitBtn.addEventListener('click', function () { submitSale(apiBase, sessionToken); });
    }
    function reloadOrders() {
      loadOrders(apiBase, sessionToken).catch(function () {
        const list = document.getElementById('orders-list');
        if (list) list.innerHTML = '<p class="admin-text-muted">Could not load orders.</p>';
      });
    }
    if (showDelivered && !showDelivered._posBound) {
      showDelivered._posBound = true;
      showDelivered.addEventListener('change', reloadOrders);
    }
    if (payLaterOnly && !payLaterOnly._posBound) {
      payLaterOnly._posBound = true;
      payLaterOnly.addEventListener('change', reloadOrders);
    }
    setStatus('Loading products…');
    try {
      await loadProducts(apiBase, sessionToken);
      if (!lines.length) addLine();
      else renderLines();
      setStatus('');
    } catch (err) {
      setStatus('Could not load products: ' + String(err.message || err), true);
    }
    try {
      await loadOrders(apiBase, sessionToken);
    } catch (err) {
      const list = document.getElementById('orders-list');
      if (list) list.innerHTML = '<p class="admin-text-muted">Could not load orders.</p>';
    }
  }

  global.ShopPosAdmin = {
    init: init,
    loadOrders: loadOrders,
    refresh: init
  };
})(typeof window !== 'undefined' ? window : globalThis);
