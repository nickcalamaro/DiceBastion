---
title: "Order Confirmation"
---

<div id="order-confirmation-page">
<div class="confirmation-container">
<div id="confirmation-loading" class="loading-state">
<div class="spinner"></div>
<h2>Checking your order status...</h2>
<p>Please wait while we confirm your payment.</p>
</div>

<div id="confirmation-success" style="display: none;">
<div class="success-icon">✓</div>
<h1>Thank You for Your Order!</h1>
<p class="subtitle">Your order has been successfully placed</p>

<div class="order-details-card">
<h2>Order Details</h2>
<div class="detail-row">
<span class="label">Order Number:</span>
<span class="value" id="order-number">-</span>
</div>
<div class="detail-row">
<span class="label">Order Date:</span>
<span class="value" id="order-date">-</span>
</div>
<div class="detail-row">
<span class="label">Total:</span>
<span class="value" id="order-total">-</span>
</div>
<div class="detail-row">
<span class="label">Email:</span>
<span class="value" id="order-email">-</span>
</div>
</div>

<div class="info-box">
<h3>What's Next?</h3>
<ul>
<li>- You'll receive an order confirmation email shortly</li>
<li>- We'll prepare your items for shipping/pickup</li>
<li>- You'll be notified when your order is ready to collect</li>
</ul>
<p>In the meantime, please contact us if you have any questions!</p>
</div>

<div class="actions">
<a href="/" class="btn btn-primary">Continue Shopping</a>
<a href="https://dicebastion.com" class="btn btn-secondary">Back to Main Site</a>
</div>
</div>

<div id="confirmation-pending" style="display: none;">
<div class="pending-icon">⏱️</div>
<h1>Payment Pending</h1>
<p class="subtitle">We're still waiting for payment confirmation</p>

<div class="info-box warning">
<h3>Your Order Status</h3>
<p>Your order has been created but payment hasn't been confirmed yet. This is normal and can take a few minutes.</p>
<p><strong>Order Number:</strong> <span id="pending-order-number">-</span></p>
</div>

<div class="actions">
<button onclick="checkOrderStatus()" class="btn btn-primary">Refresh Status</button>
<a href="/" class="btn btn-secondary">Back to Shop</a>
</div>
</div>

<div id="confirmation-error" style="display: none;">
<div class="error-icon">⚠️</div>
<h1>Unable to Confirm Order</h1>
<p class="subtitle">We couldn't find your order or there was an error</p>

<div class="info-box error">
<h3>What to do?</h3>
<ul>
<li>Check your email for order confirmation</li>
<li>Wait a few minutes and refresh this page</li>
<li>Contact us at contact@dicebastion.com with your order details</li>
</ul>
</div>

<div class="actions">
<a href="/cart" class="btn btn-primary">Back to Cart</a>
<a href="/" class="btn btn-secondary">Back to Shop</a>
</div>
</div>

<div id="confirmation-failed" style="display: none;">
<h1>Payment unsuccessful</h1>
<p class="subtitle">Your card was not charged</p>

<div class="info-box error">
<h3>What happened?</h3>
<p>The payment was declined by the card issuer. This is often a 3D Secure check that did not complete, or the bank blocking the charge.</p>
<p><strong>Order Number:</strong> <span id="failed-order-number">-</span></p>
<p>You can return to checkout and try again with the same or a different card.</p>
</div>

<div class="actions">
<a href="/checkout/?_dbv=1" class="btn btn-primary" id="checkout-retry-link">Try again</a>
<script>
(function () {
  var a = document.getElementById('checkout-retry-link');
  if (a) a.href = '/checkout/?_dbv=' + Date.now();
})();
</script>
<a href="/" class="btn btn-secondary">Back to Shop</a>
</div>
</div>
</div>
</div>

<style>
#order-confirmation-page {
  padding: 2rem 1rem;
}

#order-confirmation-page .confirmation-container {
  max-width: 700px;
  margin: 2rem auto;
  text-align: center;
}

#order-confirmation-page .loading-state {
  padding: 4rem 2rem;
}

#order-confirmation-page .spinner {
  width: 60px;
  height: 60px;
  border: 5px solid rgb(var(--color-neutral-200));
  border-top-color: rgb(var(--color-primary-600));
  border-radius: 50%;
  animation: spin 1s linear infinite;
  margin: 0 auto 1.5rem;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

#order-confirmation-page .success-icon,
#order-confirmation-page .pending-icon,
#order-confirmation-page .error-icon {
  width: 80px;
  height: 80px;
  margin: 0 auto 1.5rem;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 3rem;
  border-radius: 50%;
}

#order-confirmation-page .success-icon {
  background: rgb(16, 185, 129);
  color: white;
}

#order-confirmation-page .pending-icon {
  background: rgb(var(--color-primary-100));
  color: rgb(var(--color-primary-700));
}

#order-confirmation-page .error-icon {
  background: rgb(254, 226, 226);
  color: rgb(220, 38, 38);
}

#order-confirmation-page h1 {
  font-size: 2rem;
  margin-bottom: 0.5rem;
  color: rgb(var(--color-neutral-800));
}

#order-confirmation-page .subtitle {
  font-size: 1.125rem;
  color: rgb(var(--color-neutral-600));
  margin-bottom: 2rem;
}

#order-confirmation-page .order-details-card {
  background: rgb(var(--color-neutral));
  border: 1px solid rgb(var(--color-neutral-200));
  border-radius: 12px;
  padding: 2rem;
  margin: 2rem 0;
  text-align: left;
}

#order-confirmation-page .order-details-card h2 {
  font-size: 1.25rem;
  margin-bottom: 1.5rem;
  color: rgb(var(--color-neutral-800));
}

#order-confirmation-page .detail-row {
  display: flex;
  justify-content: space-between;
  padding: 0.75rem 0;
  border-bottom: 1px solid rgb(var(--color-neutral-200));
}

#order-confirmation-page .detail-row:last-child {
  border-bottom: none;
}

#order-confirmation-page .detail-row .label {
  font-weight: 600;
  color: rgb(var(--color-neutral-700));
}

#order-confirmation-page .detail-row .value {
  color: rgb(var(--color-neutral-800));
}

#order-confirmation-page .info-box {
  background: rgb(var(--color-primary-50));
  border: 1px solid rgb(var(--color-primary-200));
  border-radius: 12px;
  padding: 1.5rem;
  margin: 2rem 0;
  text-align: left;
}

#order-confirmation-page .info-box.warning {
  background: rgb(254, 243, 199);
  border-color: rgb(252, 211, 77);
}

#order-confirmation-page .info-box.error {
  background: rgb(254, 226, 226);
  border-color: rgb(252, 165, 165);
}

#order-confirmation-page .info-box h3 {
  font-size: 1.125rem;
  margin-bottom: 1rem;
  color: rgb(var(--color-neutral-800));
}

#order-confirmation-page .info-box ul {
  list-style: none;
  padding: 0;
  margin: 0;
}

#order-confirmation-page .info-box li {
  padding: 0.5rem 0;
  color: rgb(var(--color-neutral-700));
}

#order-confirmation-page .actions {
  display: flex;
  gap: 1rem;
  margin-top: 2rem;
  flex-wrap: wrap;
  justify-content: center;
}

#order-confirmation-page .btn {
  flex: 1;
  min-width: 200px;
  padding: 0.875rem 1.5rem;
  border: none;
  border-radius: 8px;
  font-size: 1rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
  text-align: center;
  text-decoration: none;
  display: inline-block;
}

#order-confirmation-page .btn-primary {
  background: rgb(var(--color-primary-600));
  color: white;
}

#order-confirmation-page .btn-primary:hover {
  background: rgb(var(--color-primary-700));
  transform: translateY(-1px);
}

#order-confirmation-page .btn-secondary {
  background: rgb(var(--color-neutral-100));
  color: rgb(var(--color-neutral-700));
  border: 1px solid rgb(var(--color-neutral-300));
}

#order-confirmation-page .btn-secondary:hover {
  background: rgb(var(--color-neutral-200));
}

@media (max-width: 768px) {
  #order-confirmation-page .actions {
    flex-direction: column;
  }

  #order-confirmation-page .btn {
    width: 100%;
  }
}
</style>

<script>
const API_BASE = 'https://dicebastion.com/api';

function getUrlParams() {
const params = new URLSearchParams(window.location.search);
return {
order: params.get('order'),
email: params.get('email')
};
}

function formatPrice(pence) {
return '£' + (pence / 100).toFixed(2);
}

function formatDate(isoString) {
const date = new Date(isoString);
return date.toLocaleDateString('en-GB', {
year: 'numeric',
month: 'long',
day: 'numeric',
hour: '2-digit',
minute: '2-digit'
});
}

function hideAllConfirmationStates() {
document.getElementById('confirmation-loading').style.display = 'none';
document.getElementById('confirmation-success').style.display = 'none';
document.getElementById('confirmation-pending').style.display = 'none';
document.getElementById('confirmation-error').style.display = 'none';
const failedEl = document.getElementById('confirmation-failed');
if (failedEl) failedEl.style.display = 'none';
}

async function checkOrderStatus() {
const { order, email } = getUrlParams();

if (!order) {
showError();
return;
}

try {
let attempts = 0;
const maxAttempts = 20;

while (attempts < maxAttempts) {
const confirmResponse = await fetch(`${API_BASE}/shop/confirm-payment/${encodeURIComponent(order)}`, {
method: 'POST'
});

if (confirmResponse.ok) {
const confirmData = await confirmResponse.json();
if (confirmData.status === 'completed') {
showSuccess(confirmData.order);
clearCart();
return;
}
if (confirmData.status === 'failed') {
showFailed(confirmData.order || { order_number: order });
return;
}
}

attempts++;
if (attempts < maxAttempts) {
await new Promise(resolve => setTimeout(resolve, 3000));
}
}

showPending({ order_number: order });

} catch (error) {
console.error('Order status check error:', error);
showError();
}
}

function showSuccess(orderData) {
hideAllConfirmationStates();
document.getElementById('order-number').textContent = orderData.order_number;
document.getElementById('order-date').textContent = formatDate(orderData.created_at);
document.getElementById('order-total').textContent = formatPrice(orderData.total);
document.getElementById('order-email').textContent = orderData.email;
document.getElementById('confirmation-success').style.display = 'block';
renderGoogleCustomerReviewsOptIn(orderData);
}

function showPending(orderData) {
hideAllConfirmationStates();
document.getElementById('pending-order-number').textContent = orderData.order_number;
document.getElementById('confirmation-pending').style.display = 'block';
}

function showFailed(orderData) {
hideAllConfirmationStates();
const num = document.getElementById('failed-order-number');
if (num) num.textContent = orderData.order_number || '-';
document.getElementById('confirmation-failed').style.display = 'block';
}

function showError() {
hideAllConfirmationStates();
document.getElementById('confirmation-error').style.display = 'block';
}

function clearCart() {
if (typeof ShopCartStorage !== 'undefined') ShopCartStorage.clear(); else {
localStorage.removeItem('shop_cart');
localStorage.removeItem('shop_cart_expires_at');
window.dispatchEvent(new CustomEvent('cartUpdated', { detail: { count: 0 } }));
}
}

window.checkOrderStatus = checkOrderStatus;

document.addEventListener('DOMContentLoaded', function() {
checkOrderStatus();
});
</script>

<!-- BEGIN GCR Opt-in Module Code -->
<script>
window.___gcfg = { lang: 'en-GB' };
window.__gcrSurveyReady = false;
window.__gcrRendered = false;

window.renderOptIn = function() {
  window.gapi.load('surveyoptin', function() {
    window.__gcrSurveyReady = true;
    renderGoogleCustomerReviewsOptIn();
  });
};

// Called from showSuccess() with the confirmed order, and again from
// renderOptIn() when the Google script finishes loading after that.
// Renders at most once, and only when both the order and the survey
// library are ready.
function renderGoogleCustomerReviewsOptIn(orderData) {
  if (orderData) {
    window.__gcrOrder = {
      order_id: String(orderData.order_number),
      email: orderData.email,
      delivery_country: gcrDeliveryCountry(orderData),
      estimated_delivery_date: gcrEstimatedDeliveryDate(orderData)
    };
  }
  if (!window.__gcrSurveyReady || !window.__gcrOrder || window.__gcrRendered) return;
  window.__gcrRendered = true;
  window.gapi.surveyoptin.render({
    merchant_id: 5933089581,
    order_id: window.__gcrOrder.order_id,
    email: window.__gcrOrder.email,
    delivery_country: window.__gcrOrder.delivery_country,
    estimated_delivery_date: window.__gcrOrder.estimated_delivery_date,
    opt_in_style: 'CENTER_DIALOG'
  });
}

function gcrDeliveryCountry(orderData) {
  try {
    var addr = JSON.parse(orderData.shipping_address || 'null');
    if (addr && addr.country) return String(addr.country).trim().toUpperCase();
  } catch (e) {}
  // Collection orders have no shipping address; pickup is in Gibraltar.
  return 'GI';
}

function gcrEstimatedDeliveryDate(orderData) {
  var d = orderData.created_at ? new Date(orderData.created_at) : new Date();
  if (isNaN(d.getTime())) d = new Date();
  d.setUTCDate(d.getUTCDate() + 2);
  return d.toISOString().slice(0, 10);
}
</script>
<script src="https://apis.google.com/js/platform.js?onload=renderOptIn" async defer></script>
<!-- END GCR Opt-in Module Code -->
