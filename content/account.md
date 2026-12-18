---
title: "My Account"
layout: "account"
type: "account"
showHero: false
showDate: false
showReadingTime: false
---

<!-- Shared Utilities -->
<script src="/js/utils.js"></script>
<script src="/js/modal.js"></script>

<script src="https://gateway.sumup.com/gateway/ecom/card/v2/sdk.js"></script>

<div id="account-page" style="max-width: 900px; margin: 3rem auto; padding: 0 1rem;">
<!-- Loading State -->
<div id="loading-state" style="text-align: center; padding: 4rem 0;">
<div style="font-size: 3rem; margin-bottom: 1rem;">⏳</div>
<p class="text-muted">Loading your account...</p>
</div>

<!-- Not Logged In State -->
<div id="not-logged-in-state" style="display: none; text-align: center; padding: 4rem 0;">
<div style="font-size: 3rem; margin-bottom: 1rem;">🔒</div>
<h2>Please Log In</h2>
<p class="text-muted" style="margin-bottom: 2rem;">
You need to be logged in to view your account.
</p>
<a href="/login" style="padding: 0.75rem 1.5rem; background: rgb(var(--color-primary-600)); color: white; border: none; border-radius: 6px; font-weight: 600; text-decoration: none; display: inline-block;">
Go to Login
</a>
</div>

<!-- Account Content -->
<div id="account-content" style="display: none;">
<!-- Header -->
<div style="margin-bottom: 2rem;">
<h1 style="margin: 0 0 0.5rem 0;">My Account</h1>
<p id="user-email" class="text-muted" style="margin: 0;"></p>
</div>

<!-- Membership Status -->
<div id="membership-section" class="card">
<h2 class="card-header">Membership Status</h2>
<div id="membership-active" style="display: none;">
<div style="display: flex; align-items: center; gap: 1rem; margin-bottom: 1rem;">
    <span style="font-size: 2rem;">✅</span>
    <div>
    <div style="font-size: 1.25rem; font-weight: 600; color: rgb(var(--color-primary-600));" id="membership-plan"></div>
    <div class="text-muted" style="font-size: 0.875rem;">Active Member</div>
    </div>
</div>
<div class="card-section">
    <div class="card-grid">
    <div>
        <div class="card-label">Valid Until</div>
        <div class="card-value" id="membership-end-date"></div>
    </div>
    <div>
        <div class="card-label">Auto-Renewal</div>
        <div class="card-value" id="membership-auto-renew"></div>
    </div>
    </div>
</div>

<!-- Auto-Renewal Management -->
<div id="auto-renewal-controls" style="margin-top: 1.5rem; padding: 1rem; border-radius: 8px; border: 1px solid rgb(var(--color-neutral-200));">
    <!-- Enable Auto-Renewal (shown when disabled) -->    <div id="enable-auto-renewal-section" style="display: none;">
    <div style="display: flex; align-items: start; gap: 1rem;">
        <div style="font-size: 1.5rem;">🔄</div>
        <div style="flex: 1;">        <h3 style="margin: 0 0 0.5rem 0; font-size: 1rem; font-weight: 600;">Enable Auto-Renewal</h3>
        <p class="text-muted" style="margin: 0 0 1rem 0; font-size: 0.875rem;">
            Set up automatic renewal to ensure uninterrupted access. <strong>You'll be asked to save your payment details.</strong> Your card will not be charged until <span id="renewal-date-enable"></span>. You can cancel anytime before then.
        </p>        <button id="enable-auto-renewal-btn" style="padding: 0.5rem 1rem; background: rgb(var(--color-primary-600)); color: white; border: none; border-radius: 6px; font-weight: 600; cursor: pointer; font-size: 0.875rem;">
            Enable Auto-Renewal
        </button>
        <!-- SumUp Payment Widget Container -->
        <div id="sumup-payment-container" style="display: none; margin-top: 1.5rem;">
            <h4 style="margin: 0 0 1rem 0; font-size: 0.875rem; font-weight: 600;">Add Payment Method</h4>
            <div id="sumup-card-widget"></div>
        </div>
        </div>
    </div>
    </div>

<!-- Cancel Auto-Renewal (shown when enabled) -->
<div id="cancel-auto-renewal-section" style="display: none;">
<div style="display: flex; align-items: start; gap: 1rem;">
<div style="font-size: 1.5rem;">✅</div>
<div style="flex: 1;">
<h3 style="margin: 0 0 0.5rem 0; font-size: 1rem; font-weight: 600;">Auto-Renewal Active</h3>
<p class="text-muted" style="margin: 0 0 1rem 0; font-size: 0.875rem;">
    Your membership will automatically renew when it expires. <strong>If you cancel, your membership will remain active until <span id="cancel-expiry-date"></span>.</strong>
</p>
<button id="cancel-auto-renewal-btn" style="padding: 0.5rem 1rem; background: rgb(var(--color-neutral-600)); color: white; border: none; border-radius: 6px; font-weight: 600; cursor: pointer; font-size: 0.875rem;">
    Cancel Auto-Renewal
</button>
</div>
</div>
</div>

<!-- Status Message -->
<div id="auto-renewal-message" style="display: none; margin-top: 1rem; padding: 0.75rem; border-radius: 6px; font-size: 0.875rem;"></div>
</div>

<!-- Change Membership Plan -->
<div id="change-plan-section" style="display: none; margin-top: 1.5rem; padding: 1rem; border-radius: 8px; border: 1px solid rgb(var(--color-neutral-200));">
<h3 style="margin: 0 0 0.5rem 0; font-size: 1rem; font-weight: 600;">Change Membership Plan</h3>
<p class="text-muted" style="margin: 0 0 0.25rem 0; font-size: 0.875rem;">
    Switch to a different plan. Your plan changes on <strong id="change-plan-expiry-date"></strong>, when your current membership ends, and your card will be charged the new plan price on that date.
</p>
<p style="margin: 0 0 1rem 0; font-size: 0.875rem; color: rgb(var(--color-primary-700));">
    <strong>Changing your membership tier will set your account to auto-renew. This can be configured in your account settings.</strong>
</p>
<div style="display: flex; gap: 0.75rem; flex-wrap: wrap; align-items: center;">
    <label for="change-plan-select" style="font-size: 0.875rem; font-weight: 600;">New plan</label>
    <select id="change-plan-select" class="form-input" style="width: auto;"></select>
    <button id="change-plan-btn" class="btn btn-primary" style="padding: 0.5rem 1rem; font-size: 0.875rem;">
    Change Plan
    </button>
</div>
<!-- SumUp Payment Widget Container (shown when no card is on file) -->
<div id="sumup-change-plan-container" style="display: none; margin-top: 1.5rem;">
    <h4 style="margin: 0 0 1rem 0; font-size: 0.875rem; font-weight: 600;">Add Payment Method</h4>
    <div id="sumup-change-plan-widget"></div>
</div>
<div id="change-plan-message" style="display: none; margin-top: 1rem; padding: 0.75rem; border-radius: 6px; font-size: 0.875rem;"></div>
</div>
<!-- Payment Failed Notice -->
<div id="payment-failed-section" style="display: none; margin-top: 1.5rem; padding: 1rem; border-radius: 8px; background: #fee2e2; border: 1px solid #fca5a5;">
  <div style="display: flex; align-items: start; gap: 1rem;">
    <div style="font-size: 1.5rem; flex-shrink: 0;">⚠️</div>
    <div style="flex: 1;">
      <h3 style="margin: 0 0 0.5rem 0; font-size: 1rem; font-weight: 600; color: #991b1b;">Renewal Payment Failed</h3>
      <p style="margin: 0 0 1rem 0; font-size: 0.875rem; color: #7f1d1d;" id="payment-failed-message"></p>
      <div style="display: flex; gap: 0.75rem; flex-wrap: wrap;">
        <button id="retry-payment-btn" style="padding: 0.5rem 1rem; background: #dc2626; color: white; border: none; border-radius: 6px; font-weight: 600; cursor: pointer; font-size: 0.875rem;">
          Retry Payment
        </button>
        <button id="update-card-btn" style="padding: 0.5rem 1rem; background: white; color: #991b1b; border: 1px solid #fca5a5; border-radius: 6px; font-weight: 600; cursor: pointer; font-size: 0.875rem;">
          Update Card Details
        </button>
      </div>
      <div id="sumup-card-update-container" style="display: none; margin-top: 1.5rem;">
        <h4 style="margin: 0 0 1rem 0; font-size: 0.875rem; font-weight: 600;">Enter New Card Details</h4>
        <div id="sumup-card-update-widget"></div>
      </div>
    </div>
  </div>
  <div id="payment-action-message" style="display: none; margin-top: 1rem; padding: 0.75rem; border-radius: 6px; font-size: 0.875rem;"></div>
</div>
</div></div>
<div id="membership-inactive" style="display: none;">
<div id="membership-inactive-expired" style="display: none; text-align: center; padding: 2rem;">
<div style="font-size: 3rem; margin-bottom: 1rem;">⏳</div>
<h3 style="margin-top: 0; margin-bottom: 0.5rem;">Membership Expired</h3>
<p class="text-muted" style="margin-bottom: 1.5rem;">
    Your <span id="expired-membership-plan"></span> expired on <strong id="expired-membership-date"></strong>.
</p>
<a href="/memberships" style="padding: 0.75rem 1.5rem; background: rgb(var(--color-primary-600)); color: white; border: none; border-radius: 6px; font-weight: 600; text-decoration: none; display: inline-block;">
    Renew Membership
</a>
<div id="reactivate-section" style="display: none; margin-top: 1.5rem; padding: 1rem; border: 1px solid rgb(var(--color-neutral-200)); border-radius: 8px; text-align: left;">
    <h4 style="margin: 0 0 0.5rem 0; font-size: 1rem; font-weight: 600;">Reactivate your membership</h4>
    <p class="text-muted" style="margin: 0 0 0.5rem 0; font-size: 0.875rem;" id="reactivate-description"></p>
    <p style="margin: 0 0 1rem 0; font-size: 0.875rem;" id="reactivate-card-info"></p>
    <div style="display: flex; gap: 0.75rem; flex-wrap: wrap;">
        <button id="reactivate-saved-card-btn" style="padding: 0.5rem 1rem; background: rgb(var(--color-primary-600)); color: white; border: none; border-radius: 6px; font-weight: 600; cursor: pointer; font-size: 0.875rem;">
            Reactivate with saved card
        </button>
        <button id="reactivate-new-card-btn" style="padding: 0.5rem 1rem; background: white; color: rgb(var(--color-primary-700)); border: 1px solid rgb(var(--color-primary-600)); border-radius: 6px; font-weight: 600; cursor: pointer; font-size: 0.875rem;">
            Use a different card
        </button>
    </div>
    <div id="sumup-reactivate-container" style="display: none; margin-top: 1.5rem;">
        <h4 style="margin: 0 0 1rem 0; font-size: 0.875rem; font-weight: 600;">Enter your card details</h4>
        <div id="sumup-reactivate-widget"></div>
    </div>
    <div id="reactivate-message" style="display: none; margin-top: 1rem; padding: 0.75rem; border-radius: 6px; font-size: 0.875rem;"></div>
</div>
</div>
<div id="membership-inactive-new" style="display: none; text-align: center; padding: 2rem;">
<div style="font-size: 3rem; margin-bottom: 1rem;">🎫</div>
<h3 style="margin-top: 0; margin-bottom: 0.5rem;">No Active Membership</h3>
<p class="text-muted" style="margin-bottom: 1.5rem;">
    Join us and get access to exclusive member benefits!
</p>
<a href="/memberships" style="padding: 0.75rem 1.5rem; background: rgb(var(--color-primary-600)); color: white; border: none; border-radius: 6px; font-weight: 600; text-decoration: none; display: inline-block;">
    Become a Member
</a>
</div>
</div>
</div>

<!-- Protected Sections (Email, Password, Tickets, Orders) -->
<!-- These sections are only rendered after successful authentication -->
<div id="protected-content" style="display: none;">

<!-- Email Preferences -->
<div class="card">
<h2 class="card-header">Email Preferences</h2>
<div class="card-section" style="display: flex; align-items: start; gap: 1rem; margin-bottom: 1rem;">
<input type="checkbox" id="essential-emails" checked disabled style="margin-top: 0.25rem;">
<div style="flex: 1;">
    <label for="essential-emails" class="card-label" style="display: block; margin-bottom: 0.25rem; text-transform: none; font-size: 1rem;">Essential Emails</label>
    <p class="text-muted" style="margin: 0; font-size: 0.875rem;">
    Order confirmations, event tickets, and account updates (required)
    </p>
</div>
</div>
<div class="card-section" style="display: flex; align-items: start; gap: 1rem;">
<input type="checkbox" id="marketing-emails" style="margin-top: 0.25rem;">
<div style="flex: 1;">
    <label for="marketing-emails" class="card-label" style="display: block; margin-bottom: 0.25rem; text-transform: none; font-size: 1rem;">Newsletter</label>
    <p class="text-muted" style="margin: 0; font-size: 0.875rem;">
    The Dice Bastion newsletter: upcoming events, game nights, new arrivals, and special offers. You can unsubscribe at any time.
    </p>
</div>
</div>
<div id="email-prefs-message" style="display: none; margin-top: 1rem; padding: 0.75rem; border-radius: 6px; font-size: 0.875rem;"></div>
</div>

<!-- Change Password -->
<div class="card">
<h2 class="card-header">Change Password</h2>
<form id="change-password-form">
<div class="form-group">
    <label for="current-password" class="form-label">Current Password</label>
    <input 
    type="password" 
    id="current-password" 
    required 
    autocomplete="current-password"
    class="form-input">
</div>

<div class="form-group">
    <label for="new-password" class="form-label">New Password</label>
    <input 
    type="password" 
    id="new-password" 
    required 
    minlength="8"
    autocomplete="new-password"
    class="form-input">
    <small class="admin-text-small">Must be at least 8 characters long</small>
</div>

<div class="form-group">
    <label for="confirm-new-password" class="form-label">Confirm New Password</label>
    <input 
    type="password" 
    id="confirm-new-password" 
    required 
    minlength="8"
    autocomplete="new-password"
    class="form-input">
</div>

<button 
    type="submit" 
    id="change-password-btn"
    class="btn btn-primary">
    Update Password
</button>

<div id="password-change-message" style="display: none; margin-top: 1rem; padding: 0.75rem; border-radius: 6px; font-size: 0.875rem;"></div>
</form>
</div>

<!-- Store Credit -->
<div class="card" id="store-credit-section">
<h2 class="card-header">Store Credit</h2>
<div style="margin-bottom: 1rem;">
<div class="card-label">Available balance</div>
<div class="card-value" id="store-credit-balance" style="font-size: 1.5rem; font-weight: 700; color: rgb(var(--color-primary-600));">£0.00</div>
<p class="text-muted" style="margin: 0.5rem 0 0; font-size: 0.875rem;">
Store credit can be used for shop purchases and event tickets. It cannot be used for memberships. Currently we are only able to provide store credits for rare cards and above. If you have any bulk you would like to give away, speak to us at one of our events. 
</p>
</div>
<div id="store-credit-ledger"></div>
</div>

<!-- Event Tickets -->
<div class="card">
<h2 class="card-header">My Event Tickets</h2>
<div id="tickets-list"></div>
<div id="tickets-pagination" style="display: flex; justify-content: center; align-items: center; gap: 0.75rem; margin-top: 0.75rem;"></div>
</div>

<!-- Shop Orders -->
<div class="card">
<h2 class="card-header">Shop Orders</h2>
<div id="orders-list"></div>
<div id="orders-pagination" style="display: flex; justify-content: center; align-items: center; gap: 0.75rem; margin-top: 0.75rem;"></div>
</div>

</div>
<!-- End Protected Content -->
</div>
</div>

<script>
(function() {
const API_BASE = utils.getApiBase();

const loadingState = document.getElementById('loading-state');
const notLoggedInState = document.getElementById('not-logged-in-state');
const accountContent = document.getElementById('account-content');

const MEMBERSHIP_PLAN_NAMES = {
monthly: 'Monthly Membership',
quarterly: 'Quarterly Membership',
annual: 'Annual Membership'
};

function getMostRecentExpiredMembership(history) {
if (!Array.isArray(history)) return null;
const expired = history.filter(m => m.status === 'expired' && m.end_date);
if (!expired.length) return null;
return expired.sort((a, b) => new Date(b.end_date) - new Date(a.end_date))[0];
}

function formatMembershipDate(isoDate) {
return new Date(isoDate).toLocaleDateString('en-GB', {
year: 'numeric',
month: 'long',
day: 'numeric'
});
}

async function loadAccountData() {
const sessionToken = utils.session.get();

if (!sessionToken) {
loadingState.style.display = 'none';
notLoggedInState.style.display = 'block';
return;
}
try {
console.log('Fetching account info...');
const response = await fetch(`${API_BASE}/account/info?tickets_page=${ticketsPage}&orders_page=${ordersPage}`, {
headers: {
    'X-Session-Token': sessionToken
}
});

console.log('Response status:', response.status);

if (!response.ok) {
if (response.status === 401) {
    // Session expired
    console.log('Session expired, logging out');
    utils.session.clear(); // Use centralized clear method
    loadingState.style.display = 'none';
    notLoggedInState.style.display = 'block';
    return;
}
const errorData = await response.json().catch(() => ({}));
console.error('API error:', errorData);
throw new Error('Failed to load account data');
}

// Show protected content only after successful authentication
const protectedContent = document.getElementById('protected-content');
if (protectedContent) {
    protectedContent.style.display = 'block';
}
const data = await response.json();
console.log('Account data received:', data);

if (data.success) {
renderAccountData(data);
loadingState.style.display = 'none';
accountContent.style.display = 'block';
} else {
throw new Error(data.error || 'Unknown error');
}
} catch (error) {
console.error('Error loading account:', error);
loadingState.innerHTML = `
<div style="font-size: 3rem; margin-bottom: 1rem;">⚠️</div>
<p style="color: rgb(var(--color-neutral-600));" class="dark:text-neutral-300">Failed to load account data. Please try again.</p>
<button onclick="location.reload()" style="margin-top: 1rem; padding: 0.75rem 1.5rem; background: rgb(var(--color-primary-600)); color: white; border: none; border-radius: 6px; cursor: pointer; font-weight: 600;">
    Retry
</button>
`;
}
}
function renderAccountData(data) {
console.log('Rendering account data:', data);

// User email
const userEmailEl = document.getElementById('user-email');
if (userEmailEl) {
userEmailEl.textContent = data.user.email;
}

// Membership status
const membershipActiveEl = document.getElementById('membership-active');
const membershipInactiveEl = document.getElementById('membership-inactive');

if (data.membership && membershipActiveEl && membershipInactiveEl) {
membershipActiveEl.style.display = 'block';
membershipInactiveEl.style.display = 'none';

const isFreeTrial = data.membership.is_free_trial === 1;

const membershipPlanEl = document.getElementById('membership-plan');
const membershipSubtitleEl = membershipActiveEl.querySelector('.text-muted');
const validUntilLabel = membershipActiveEl.querySelector('.card-label');
if (membershipPlanEl) {
if (isFreeTrial) {
    membershipPlanEl.textContent = 'Free Trial';
    if (membershipSubtitleEl) membershipSubtitleEl.textContent = `${MEMBERSHIP_PLAN_NAMES[data.membership.plan] || data.membership.plan} — Trial`;
} else {
    membershipPlanEl.textContent = MEMBERSHIP_PLAN_NAMES[data.membership.plan] || data.membership.plan;
    if (membershipSubtitleEl) membershipSubtitleEl.textContent = 'Active Member';
}
}

const endDate = new Date(data.membership.end_date);
const membershipEndDateEl = document.getElementById('membership-end-date');
if (validUntilLabel && isFreeTrial) {
validUntilLabel.textContent = 'Trial Expires';
} else if (validUntilLabel) {
validUntilLabel.textContent = 'Valid Until';
}
if (membershipEndDateEl) {
membershipEndDateEl.textContent = endDate.toLocaleDateString('en-GB', {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
});
}

const membershipAutoRenewEl = document.getElementById('membership-auto-renew');
if (membershipAutoRenewEl) {
if (isFreeTrial) {
    membershipAutoRenewEl.textContent = data.membership.auto_renew ? 'Active — charges after trial' : 'Cancelled';
} else {
    membershipAutoRenewEl.textContent = data.membership.auto_renew ? 'Enabled' : 'Disabled';
}
}

// Show/hide auto-renewal controls based on current state
const autoRenewalControls = document.getElementById('auto-renewal-controls');
const enableSection = document.getElementById('enable-auto-renewal-section');
const cancelSection = document.getElementById('cancel-auto-renewal-section');
const cancelExpiryDate = document.getElementById('cancel-expiry-date');

if (autoRenewalControls) {
autoRenewalControls.style.display = 'block';
}

// Adapt cancel section UI for free trial
const cancelSectionTitle = cancelSection ? cancelSection.querySelector('h3') : null;
const cancelSectionDesc = cancelSection ? cancelSection.querySelector('p') : null;
const cancelSectionIcon = cancelSection ? cancelSection.querySelector('div[style*="flex"] > div:first-child') : null;
const cancelAutoRenewalBtn = document.getElementById('cancel-auto-renewal-btn');

if (data.membership.auto_renew) {
// Auto-renewal is enabled - show cancel option
if (enableSection) enableSection.style.display = 'none';
if (cancelSection) {
    cancelSection.style.display = 'block';
    if (cancelExpiryDate) {
    cancelExpiryDate.textContent = endDate.toLocaleDateString('en-GB', {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
    });
    }
    if (isFreeTrial) {
    if (cancelSectionIcon) cancelSectionIcon.textContent = '🎁';
    if (cancelSectionTitle) cancelSectionTitle.textContent = 'Free Trial Active';
    if (cancelSectionDesc) cancelSectionDesc.innerHTML = `Your free trial is active until <strong><span id="cancel-expiry-date">${endDate.toLocaleDateString('en-GB', { year: 'numeric', month: 'long', day: 'numeric' })}</span></strong>. After that, your saved card will be charged for your chosen plan. <strong>If you cancel, your trial will remain active until the end date but you will not be charged.</strong>`;
    if (cancelAutoRenewalBtn) cancelAutoRenewalBtn.textContent = 'Cancel Free Trial';
    } else {
    if (cancelSectionIcon) cancelSectionIcon.textContent = '✅';
    if (cancelSectionTitle) cancelSectionTitle.textContent = 'Auto-Renewal Active';
    if (cancelAutoRenewalBtn) cancelAutoRenewalBtn.textContent = 'Cancel Auto-Renewal';
    }
}
} else {
// Auto-renewal is disabled - show enable option
if (cancelSection) cancelSection.style.display = 'none';
if (enableSection) {
    enableSection.style.display = 'block';
    // Set the renewal date in the enable section
    const renewalDateEnable = document.getElementById('renewal-date-enable');
    if (renewalDateEnable) {
    renewalDateEnable.textContent = endDate.toLocaleDateString('en-GB', {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
    });
    }
}
}

// Store free trial flag for use by event listeners
window.__membershipIsFreeTrial = isFreeTrial;

// Payment failed notice
const paymentFailedSection = document.getElementById('payment-failed-section');
const paymentFailedMessage = document.getElementById('payment-failed-message');
if (paymentFailedSection) {
if (data.membership.renewal_attempts > 0 && data.membership.renewal_failed_at) {
    paymentFailedSection.style.display = 'block';
    const failedAttempts = data.membership.renewal_attempts;
    const attemptsLeft = 3 - failedAttempts;
    if (attemptsLeft > 0) {
    paymentFailedMessage.textContent = `Our last automatic payment attempt failed (attempt ${failedAttempts} of 3). We'll retry automatically, but you can also retry now or update your card details below.`;
    } else {
    paymentFailedMessage.textContent = 'All 3 automatic renewal attempts have failed. Please update your card details to keep your membership active.';
    }
} else {
    paymentFailedSection.style.display = 'none';
}
}

// Change plan section (hidden during free trials)
const changePlanSection = document.getElementById('change-plan-section');
if (changePlanSection) {
if (isFreeTrial) {
    changePlanSection.style.display = 'none';
} else {
    changePlanSection.style.display = 'block';
    const changePlanExpiryEl = document.getElementById('change-plan-expiry-date');
    if (changePlanExpiryEl) {
    changePlanExpiryEl.textContent = endDate.toLocaleDateString('en-GB', {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
    });
    }
    populateChangePlanOptions(data.membership.plan);

    // Reset any in-flight UI from a previous change attempt
    const changePlanBtn = document.getElementById('change-plan-btn');
    if (changePlanBtn) {
    changePlanBtn.disabled = false;
    changePlanBtn.textContent = 'Change Plan';
    changePlanBtn.style.display = 'inline-block';
    }
    const changePlanSumup = document.getElementById('sumup-change-plan-container');
    if (changePlanSumup) {
    changePlanSumup.style.display = 'none';
    }
}
}
} else if (membershipActiveEl && membershipInactiveEl) {
membershipActiveEl.style.display = 'none';
membershipInactiveEl.style.display = 'block';

const expiredSection = document.getElementById('membership-inactive-expired');
const newSection = document.getElementById('membership-inactive-new');
const expiredMembership = getMostRecentExpiredMembership(data.memberships_history);

if (expiredMembership && expiredSection && newSection) {
expiredSection.style.display = 'block';
newSection.style.display = 'none';
const planEl = document.getElementById('expired-membership-plan');
const dateEl = document.getElementById('expired-membership-date');
const planName = MEMBERSHIP_PLAN_NAMES[expiredMembership.plan] || expiredMembership.plan;
if (planEl) {
    planEl.textContent = planName;
}
if (dateEl) {
    dateEl.textContent = formatMembershipDate(expiredMembership.end_date);
}

// Reactivation panel: offer the saved card (if any) or a new card
const reactivateSection = document.getElementById('reactivate-section');
if (reactivateSection) {
    reactivateSection.style.display = 'block';
    const descEl = document.getElementById('reactivate-description');
    if (descEl) {
        descEl.textContent = `Reactivate your ${planName} membership now. We will charge one ${planName} payment today and your membership will be active immediately.`;
    }
    const cardInfoEl = document.getElementById('reactivate-card-info');
    const savedCardBtn = document.getElementById('reactivate-saved-card-btn');
    if (data.payment_instrument) {
        if (cardInfoEl) cardInfoEl.textContent = `Saved card: ${data.payment_instrument.card_type || 'Card'} ending in ${data.payment_instrument.last_4}`;
        if (savedCardBtn) savedCardBtn.style.display = 'inline-block';
    } else {
        if (cardInfoEl) cardInfoEl.textContent = 'No saved card on file. You can add one below.';
        if (savedCardBtn) savedCardBtn.style.display = 'none';
    }
}
} else if (expiredSection && newSection) {
expiredSection.style.display = 'none';
newSection.style.display = 'block';
}

// Hide auto-renewal controls if no active membership
const autoRenewalControls = document.getElementById('auto-renewal-controls');
if (autoRenewalControls) {
autoRenewalControls.style.display = 'none';
}

// Hide change plan controls if no active membership
const changePlanSectionInactive = document.getElementById('change-plan-section');
if (changePlanSectionInactive) {
changePlanSectionInactive.style.display = 'none';
}
}

// Email preferences
const marketingCheckbox = document.getElementById('marketing-emails');
if (marketingCheckbox && data.email_preferences) {
marketingCheckbox.checked = data.email_preferences.marketing_emails === 1;
// Set up email preference listener after the checkbox is populated
setupEmailPreferenceListener();
}

// Set up auto-renewal listeners
setupAutoRenewalListeners();

// Set up change plan listeners
setupChangePlanListeners();

// Set up renewal failure listeners
setupRenewalFailureListeners();

// Set up reactivation listeners (expired membership panel)
setupReactivationListeners();

// Tickets
renderTickets(data.tickets, data.tickets_page, data.tickets_total, data.tickets_page_size);
bindPager('tickets-pagination', () => ticketsPage, (p) => { ticketsPage = p; });

// Store credit
renderStoreCredit(data.store_credit_pence, data.store_credit_ledger);

// Orders
renderOrders(data.orders, data.orders_page, data.orders_total, data.orders_page_size);
bindPager('orders-pagination', () => ordersPage, (p) => { ordersPage = p; });
}
function formatPence(pence) {
const n = Number(pence) || 0;
return '£' + (n / 100).toFixed(2);
}
function renderStoreCredit(balancePence, ledger) {
const balEl = document.getElementById('store-credit-balance');
const listEl = document.getElementById('store-credit-ledger');
if (balEl) balEl.textContent = formatPence(balancePence);
if (!listEl) return;
if (!ledger || !ledger.length) {
listEl.innerHTML = '<p class="card-empty" style="margin:0;">No credit activity yet.</p>';
return;
}
const typeLabels = {
buyback_credit: 'Buyback credit',
shop_spend: 'Shop purchase',
event_spend: 'Event ticket',
adjustment: 'Adjustment',
void: 'Void / reversal'
};
listEl.innerHTML = `
<div class="card-label" style="margin-bottom:0.5rem;">Recent activity</div>
<ul style="list-style:none; padding:0; margin:0;">
${ledger.map(row => {
const delta = Number(row.delta_pence) || 0;
const colour = delta >= 0 ? 'rgb(22, 163, 74)' : 'rgb(var(--color-neutral-700))';
const sign = delta >= 0 ? '+' : '';
const when = row.created_at ? new Date(row.created_at).toLocaleDateString('en-GB', { year:'numeric', month:'short', day:'numeric' }) : '';
const label = typeLabels[row.entry_type] || row.entry_type;
const note = row.note ? `<div class="text-muted" style="font-size:0.75rem;">${String(row.note).replace(/</g,'&lt;')}</div>` : '';
return `<li style="padding:0.65rem 0; border-bottom:1px solid rgb(var(--color-neutral-200)); display:flex; justify-content:space-between; gap:1rem;">
<div><div style="font-weight:600; font-size:0.875rem;">${label}</div>${note}<div class="text-muted" style="font-size:0.75rem;">${when}</div></div>
<div style="font-weight:700; color:${colour}; white-space:nowrap;">${sign}${formatPence(delta)}</div>
</li>`;
}).join('')}
</ul>`;
}
// Pagination state for tickets and orders (page sizes come from the API: 5 tickets, 10 orders)
let ticketsPage = 1;
let ordersPage = 1;

function pagerHtml(page, total, pageSize) {
const size = pageSize || 10;
const totalPages = Math.max(1, Math.ceil(total / size));
if (total <= size) return '';
const prevDisabled = page <= 1 ? ' disabled' : '';
const nextDisabled = page >= totalPages ? ' disabled' : '';
return '<button type="button" class="btn btn-secondary btn-sm" data-page="prev"' + prevDisabled + '>Previous</button>' +
'<span style="font-size: 0.875rem; color: rgb(var(--color-neutral-500));">Page ' + page + ' of ' + totalPages + '</span>' +
'<button type="button" class="btn btn-secondary btn-sm" data-page="next"' + nextDisabled + '>Next</button>';
}

function bindPager(elId, getPage, setPage) {
const el = document.getElementById(elId);
if (!el || el.getAttribute('data-bound') === '1') return;
el.setAttribute('data-bound', '1');
el.addEventListener('click', function (e) {
    const btn = e.target.closest('[data-page]');
    if (!btn || btn.disabled) return;
    const p = getPage();
    if (btn.getAttribute('data-page') === 'prev') setPage(Math.max(1, p - 1));
    if (btn.getAttribute('data-page') === 'next') setPage(p + 1);
    loadAccountData();
});
}

function renderTickets(tickets, page, total, pageSize) {
const ticketsList = document.getElementById('tickets-list');
const pager = document.getElementById('tickets-pagination');

if (!ticketsList) {
console.error('tickets-list element not found');
return;
}

if (!tickets || tickets.length === 0) {
ticketsList.innerHTML = `
<p class="card-empty">
    No event tickets yet. <a href="/events" style="color: rgb(var(--color-primary-600)); font-weight: 600;">Browse upcoming events</a>
</p>
`;
if (pager) pager.innerHTML = '';
return;
}

ticketsList.innerHTML = tickets.map(ticket => {
const eventDate = new Date(ticket.event_datetime);
const isPast = eventDate < new Date();
const when = eventDate.toLocaleDateString('en-GB', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' }) +
    ' at ' + eventDate.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const safeSlug = String(ticket.slug || '').replace(/'/g, "\\'");
const safeDate = String(ticket.event_datetime || '').replace(/'/g, "\\'");

return `
<div class="card-list-item">
    <div style="display: flex; justify-content: space-between; align-items: start; gap: 1rem; flex-wrap: wrap;">
    <div style="flex: 1; min-width: 200px;">
        <h3 style="margin: 0 0 0.5rem 0; font-size: 1.125rem;">
        <a href="#" onclick="openAccountEventModal('${safeSlug}', '${safeDate}'); return false;" style="color: rgb(var(--color-primary-600)); text-decoration: none; cursor: pointer;">${ticket.event_name}</a>
        </h3>
        <div class="card-label" style="margin-bottom: 0.5rem;">${when}</div>
        ${ticket.location ? `<div class="card-label">${ticket.location}</div>` : ''}
    </div>
    <div style="text-align: right;">
        <div class="card-label" style="${isPast ? 'color: rgb(var(--color-neutral-500));' : 'color: rgb(var(--color-primary-600));'}">${isPast ? 'Past Event' : 'Upcoming'}</div>
        ${ticket.payment_status ? `<div style="font-size: 0.75rem; color: rgb(var(--color-neutral-500)); margin-top: 0.25rem;">${ticket.payment_status}</div>` : ''}
    </div>
    </div>
</div>
`;
}).join('');
if (pager) pager.innerHTML = pagerHtml(page || 1, total || 0, pageSize);
}
function renderOrders(orders, page, total, pageSize) {
const ordersList = document.getElementById('orders-list');
const pager = document.getElementById('orders-pagination');

if (!ordersList) {
console.error('orders-list element not found');
return;
}

if (!orders || orders.length === 0) {
ordersList.innerHTML = `
<p class="card-empty">
    No shop orders yet. <a href="/shop" style="color: rgb(var(--color-primary-600)); font-weight: 600;">Visit the shop</a>
</p>
`;
if (pager) pager.innerHTML = '';
return;
}

ordersList.innerHTML = orders.map(order => {
const orderDate = new Date(order.created_at);
const total = (order.total / 100).toFixed(2);

const statusColours = {
pending: 'rgb(var(--color-neutral-500))',
processing: 'rgb(var(--color-neutral-600))',
shipped: 'rgb(var(--color-primary-600))',
delivered: 'rgb(var(--color-success-700))',
cancelled: 'rgb(var(--color-neutral-500))'
};

const items = Array.isArray(order.items) ? order.items : [];
const itemsHtml = items.length ? `
    <ul style="list-style: none; padding: 0; margin: 0.5rem 0 0;">
    ${items.map(item => {
        const name = String(item.product_name || 'Item').replace(/</g, '&lt;');
        const lineTotal = ((Number(item.subtotal) || 0) / 100).toFixed(2);
        const link = item.product_slug ? `<a href="/products/${encodeURIComponent(item.product_slug)}/" style="color: rgb(var(--color-primary-600)); text-decoration: none;">${name}</a>` : name;
        return `<li style="font-size: 0.875rem; color: rgb(var(--color-neutral-600)); padding: 0.15rem 0;">${link} &times; ${Number(item.quantity) || 1} — £${lineTotal}</li>`;
    }).join('')}
    </ul>` : '';

const deliveryLabel = order.delivery_status && order.delivery_status !== order.status
    ? `<div style="font-size: 0.75rem; color: rgb(var(--color-neutral-500)); margin-top: 0.25rem;">Delivery: ${String(order.delivery_status).replace(/</g, '&lt;')}</div>`
    : '';

return `
<div class="card-list-item">
    <div style="display: flex; justify-content: space-between; align-items: start; gap: 1rem; flex-wrap: wrap;">
    <div style="flex: 1; min-width: 200px;">
        <div style="font-weight: 600; margin-bottom: 0.25rem;">Order #${order.order_number}</div>
        <div class="card-label">
        ${orderDate.toLocaleDateString('en-GB', { year: 'numeric', month: 'short', day: 'numeric' })}
        </div>
        ${itemsHtml}
    </div>
    <div style="text-align: right;">
        <div class="card-value" style="margin-bottom: 0.25rem;">£${total}</div>
        <div class="card-label" style="color: ${statusColours[order.status] || statusColours.pending};">${order.status || 'Pending'}</div>
        ${deliveryLabel}
    </div>
    </div>
</div>
`;
}).join('');
if (pager) pager.innerHTML = pagerHtml(page || 1, total || 0, pageSize);
}
// Load account data on page load
loadAccountData();

// Handle newsletter preference changes (set up after page loads)
function setupEmailPreferenceListener() {
const marketingCheckbox = document.getElementById('marketing-emails');
if (!marketingCheckbox) return;

marketingCheckbox.addEventListener('change', async (e) => {
const sessionToken = localStorage.getItem('admin_session');
const messageEl = document.getElementById('email-prefs-message');

try {
const response = await fetch(`${API_BASE}/account/email-preferences`, {
    method: 'POST',
    headers: {
    'Content-Type': 'application/json',
    'X-Session-Token': sessionToken
    },
    body: JSON.stringify({
    marketing_emails: e.target.checked
    })
});

if (response.ok) {
    messageEl.textContent = 'Email preferences updated successfully!';
    messageEl.style.background = '#d1fae5';
    messageEl.style.color = '#065f46';
    messageEl.style.display = 'block';
    
    setTimeout(() => {
    messageEl.style.display = 'none';
    }, 3000);
} else {
    throw new Error('Failed to update preferences');
}
} catch (error) {
console.error('Error updating preferences:', error);
messageEl.textContent = 'Failed to update preferences. Please try again.';
messageEl.style.background = '#fee2e2';
messageEl.style.color = '#991b1b';
messageEl.style.display = 'block';

// Revert checkbox
e.target.checked = !e.target.checked;
}
});
}

// Handle auto-renewal enable/cancel
function setupAutoRenewalListeners() {
const enableBtn = document.getElementById('enable-auto-renewal-btn');
const cancelBtn = document.getElementById('cancel-auto-renewal-btn');
const messageEl = document.getElementById('auto-renewal-message');

if (enableBtn) {
enableBtn.addEventListener('click', async () => {
const sessionToken = localStorage.getItem('admin_session');
const originalText = enableBtn.textContent;

try {
    // Disable button and show loading state
    enableBtn.disabled = true;
    enableBtn.textContent = 'Processing...';
    
    const response = await fetch(`${API_BASE}/account/enable-auto-renewal`, {
    method: 'POST',
    headers: {
        'Content-Type': 'application/json',
        'X-Session-Token': sessionToken
    }
    });

    const data = await response.json();

    if (response.ok && data.success) {
    // Auto-renewal enabled successfully (user already had a payment method)
    messageEl.textContent = data.message || 'Auto-renewal enabled successfully!';
    messageEl.style.background = '#d1fae5';
    messageEl.style.color = '#065f46';
    messageEl.style.display = 'block';
    
    // Reload account data to update UI
    setTimeout(() => {
        loadAccountData();
    }, 1500);    } else if (data.requires_payment_setup) {
    // User needs to add a payment method - show SumUp widget
    messageEl.textContent = 'Please add your payment method below...';
    messageEl.style.background = '#dbeafe';
    messageEl.style.color = '#1e40af';
    messageEl.style.display = 'block';
    
    // Show SumUp payment container
    const sumupContainer = document.getElementById('sumup-payment-container');
    if (sumupContainer) {
        sumupContainer.style.display = 'block';
    }
    
    // Hide the enable button
    enableBtn.style.display = 'none';
    
    // Mount SumUp card widget
    try {
        await window.utils.loadSumUpSdk();
        window.sumUpCardInstance = await SumUpCard.mount({
        id: 'sumup-card-widget',
        checkoutId: data.checkout_id,
        locale: 'en-GB',
        country: 'GB',
        onResponse: async (type, body) => {
            console.log('SumUp response:', type, body);
            
            // Handle final states only - keep widget visible for intermediate states
            if (type === 'success') {
            messageEl.textContent = 'Verifying payment method...';
            messageEl.style.background = '#dbeafe';
            messageEl.style.color = '#1e40af';
            
            // Hide the widget
            if (sumupContainer) {
                sumupContainer.style.display = 'none';
            }
            
            // Poll for confirmation
            let attempts = 0;
            const maxAttempts = 30; // 30 seconds
            const pollInterval = setInterval(async () => {
                attempts++;
                
                try {
                const confirmResponse = await fetch(
                    `${API_BASE}/account/confirm-payment-setup?orderRef=${data.order_ref}`,
                    {
                    headers: { 'X-Session-Token': sessionToken }
                    }
                );
                
                const confirmData = await confirmResponse.json();
                
                if (confirmData.success && confirmData.status === 'completed') {
                    clearInterval(pollInterval);
                    
                    messageEl.textContent = 'Auto-renewal enabled successfully!';
                    messageEl.style.background = '#d1fae5';
                    messageEl.style.color = '#065f46';
                    
                    // Reload to show updated state
                    setTimeout(() => {
                    loadAccountData();
                    }, 1500);
                } else if (confirmData.success === false || confirmData.status === 'failed') {
                    clearInterval(pollInterval);
                    messageEl.textContent = confirmData.message || 'Payment verification failed. Please try again.';
                    messageEl.style.background = '#fee2e2';
                    messageEl.style.color = '#991b1b';
                    
                    enableBtn.disabled = false;
                    enableBtn.textContent = originalText;
                    enableBtn.style.display = 'block';
                } else if (attempts >= maxAttempts) {
                    clearInterval(pollInterval);
                    messageEl.textContent = 'Setup timed out. Please refresh and try again.';
                    messageEl.style.background = '#fee2e2';
                    messageEl.style.color = '#991b1b';
                    
                    enableBtn.disabled = false;
                    enableBtn.textContent = originalText;
                    enableBtn.style.display = 'block';
                }
                } catch (e) {
                console.error('Error polling payment setup:', e);
                if (attempts >= maxAttempts) {
                    clearInterval(pollInterval);
                    messageEl.textContent = 'Error verifying payment. Please refresh and try again.';
                    messageEl.style.background = '#fee2e2';
                    messageEl.style.color = '#991b1b';
                    
                    enableBtn.disabled = false;
                    enableBtn.textContent = originalText;
                    enableBtn.style.display = 'block';
                }
                }
            }, 1000);
            } else if (type === 'error' || type === 'fail') {
            // Payment failed - hide widget and show error
            messageEl.textContent = `Payment error: ${body.message || 'Unknown error'}`;
            messageEl.style.background = '#fee2e2';
            messageEl.style.color = '#991b1b';
            
            enableBtn.disabled = false;
            enableBtn.textContent = originalText;
            enableBtn.style.display = 'block';
            
            if (sumupContainer) {
                sumupContainer.style.display = 'none';
            }
            } else if (type === 'cancel') {
            // User cancelled the payment - hide widget and allow retry
            messageEl.textContent = 'Payment cancelled. Please try again when ready.';
            messageEl.style.background = '#fef3c7';
            messageEl.style.color = '#92400e';
            
            enableBtn.disabled = false;
            enableBtn.textContent = originalText;
            enableBtn.style.display = 'block';
            
            if (sumupContainer) {
                sumupContainer.style.display = 'none';
            }
            } else {
            // Intermediate state (e.g., verification check) - keep widget visible
            console.log('SumUp intermediate state:', type, body);
            messageEl.textContent = 'Please complete the verification above...';
            messageEl.style.background = '#dbeafe';
            messageEl.style.color = '#1e40af';
            messageEl.style.display = 'block';
            // Keep widget visible - don't hide sumupContainer
            }
        }
        });
    } catch (sdkError) {
        console.error('SumUp SDK error:', sdkError);
        messageEl.textContent = 'Failed to load payment form. Please refresh and try again.';
        messageEl.style.background = '#fee2e2';
        messageEl.style.color = '#991b1b';
        
        enableBtn.disabled = false;
        enableBtn.textContent = originalText;
    }
    } else {
    throw new Error(data.message || data.error || 'Failed to enable auto-renewal');
    }
} catch (error) {
    console.error('Error enabling auto-renewal:', error);
    messageEl.textContent = 'Failed to enable auto-renewal. Please try again or contact support.';
    messageEl.style.background = '#fee2e2';
    messageEl.style.color = '#991b1b';
    messageEl.style.display = 'block';
    
    // Re-enable button
    enableBtn.disabled = false;
    enableBtn.textContent = originalText;
}
});
}

if (cancelBtn) {
cancelBtn.addEventListener('click', async () => {
const isTrial = window.__membershipIsFreeTrial;
const modalOpts = isTrial
    ? {
        title: 'Cancel Free Trial',
        message: 'Are you sure you want to cancel your free trial? You will <strong>not be charged</strong>, but you will lose access to all member benefits when your trial ends. Your trial will remain active until its expiry date.',
        confirmText: 'Cancel Free Trial',
        cancelText: 'Keep My Trial',
        confirmStyle: 'danger'
    }
    : {
        title: 'Cancel Auto-Renewal',
        message: 'Are you sure you want to cancel auto-renewal? Your membership will remain active until it expires, but will not renew automatically.',
        confirmText: 'Cancel Auto-Renewal',
        cancelText: 'Keep Auto-Renewal'
    };

// Modal.confirm uses callbacks, wrap in a promise
const userConfirmed = await new Promise(resolve => {
    Modal.confirm({
    ...modalOpts,
    onConfirm: () => resolve(true),
    onCancel: () => resolve(false)
    });
});
if (!userConfirmed) {
    return;
}

const sessionToken = localStorage.getItem('admin_session');
const originalText = cancelBtn.textContent;

try {
    cancelBtn.disabled = true;
    cancelBtn.textContent = 'Processing...';
    
    const response = await fetch(`${API_BASE}/account/cancel-auto-renewal`, {
    method: 'POST',
    headers: {
        'Content-Type': 'application/json',
        'X-Session-Token': sessionToken
    }
    });

    const data = await response.json();

    if (response.ok && data.success) {
    messageEl.textContent = isTrial
        ? (data.message || 'Free trial cancellation confirmed. You will not be charged.')
        : (data.message || 'Auto-renewal cancelled successfully.');
    messageEl.style.background = '#d1fae5';
    messageEl.style.color = '#065f46';
    messageEl.style.display = 'block';
    
    setTimeout(() => {
        loadAccountData();
    }, 1500);
    } else {
    throw new Error(data.error || (isTrial ? 'Failed to cancel free trial' : 'Failed to cancel auto-renewal'));
    }
} catch (error) {
    console.error('Error cancelling:', error);
    messageEl.textContent = isTrial
    ? 'Failed to cancel free trial. Please try again or contact support.'
    : 'Failed to cancel auto-renewal. Please try again or contact support.';
    messageEl.style.background = '#fee2e2';
    messageEl.style.color = '#991b1b';
    messageEl.style.display = 'block';
    cancelBtn.disabled = false;
    cancelBtn.textContent = originalText;
}
});
}
}

// Handle membership plan changes (e.g. quarterly to annual)
let membershipPlansCache = null;

async function fetchMembershipPlans() {
if (membershipPlansCache) return membershipPlansCache;
try {
    const resp = await fetch(`${API_BASE}/membership/plans`);
    const data = await resp.json();
    membershipPlansCache = (data && data.plans) || [];
} catch (e) {
    console.error('Error fetching membership plans:', e);
    membershipPlansCache = [];
}
return membershipPlansCache;
}

async function populateChangePlanOptions(currentPlan) {
const selectEl = document.getElementById('change-plan-select');
if (!selectEl) return;
const plans = await fetchMembershipPlans();
const options = plans.filter(p => p.code !== currentPlan);
if (!options.length) {
    selectEl.innerHTML = '';
    selectEl.style.display = 'none';
    return;
}
const sym = c => ({ GBP: '£', EUR: '€', USD: '$' })[String(c || '').toUpperCase()] || '';
selectEl.style.display = '';
selectEl.innerHTML = options.map(p =>
    `<option value="${p.code}">${MEMBERSHIP_PLAN_NAMES[p.code] || p.name || p.code} — ${sym(p.currency)}${p.amount}</option>`
).join('');
}

function setupChangePlanListeners() {
const changeBtn = document.getElementById('change-plan-btn');
const selectEl = document.getElementById('change-plan-select');
const messageEl = document.getElementById('change-plan-message');
const sumupContainer = document.getElementById('sumup-change-plan-container');
if (!changeBtn || !selectEl || !messageEl) return;

// renderAccountData runs on every reload; bind only once
if (changeBtn.dataset.changePlanBound === '1') return;
changeBtn.dataset.changePlanBound = '1';

function showChangePlanMessage(text, kind) {
    const colors = {
    info: ['#dbeafe', '#1e40af'],
    ok: ['#d1fae5', '#065f46'],
    err: ['#fee2e2', '#991b1b']
    };
    const c = colors[kind] || colors.info;
    messageEl.textContent = text;
    messageEl.style.background = c[0];
    messageEl.style.color = c[1];
    messageEl.style.display = 'block';
}

function resetChangePlanButton() {
    changeBtn.disabled = false;
    changeBtn.textContent = 'Change Plan';
    changeBtn.style.display = 'inline-block';
}

changeBtn.addEventListener('click', async () => {
    const sessionToken = utils.session.get();
    const plan = selectEl.value;
    if (!plan || !sessionToken) return;

    const planLabel = selectEl.options[selectEl.selectedIndex] ? selectEl.options[selectEl.selectedIndex].textContent : plan;
    const userConfirmed = await new Promise(resolve => {
    Modal.confirm({
        title: 'Change Membership Plan',
        message: `Change your membership to ${planLabel}? Your plan changes when your current membership ends and your card will be charged the new plan price on that date. You will not be charged today. Changing your membership tier will set your account to auto-renew. This can be configured in your account settings.`,
        confirmText: 'Change Plan',
        cancelText: 'Keep Current Plan',
        onConfirm: () => resolve(true),
        onCancel: () => resolve(false)
    });
    });
    if (!userConfirmed) return;

    try {
    changeBtn.disabled = true;
    changeBtn.textContent = 'Processing...';
    showChangePlanMessage('Processing...', 'info');

    const response = await fetch(`${API_BASE}/account/change-plan`, {
        method: 'POST',
        headers: {
        'Content-Type': 'application/json',
        'X-Session-Token': sessionToken
        },
        body: JSON.stringify({ plan })
    });

    const data = await response.json();

    if (response.ok && data.success) {
        // Saved card on file: plan switched, charged at expiry
        resetChangePlanButton();
        showChangePlanMessage(data.message || 'Your plan has been changed.', 'ok');
        setTimeout(() => {
        loadAccountData();
        }, 1500);
        return;
    }

    if (data.requires_payment_setup) {
        // No saved card: collect one via the SumUp widget, then confirm
        showChangePlanMessage(data.message || 'Please add your payment method below to complete the plan change.', 'info');
        if (sumupContainer) {
        sumupContainer.style.display = 'block';
        }
        changeBtn.style.display = 'none';

        try {
        await window.utils.loadSumUpSdk();
        await SumUpCard.mount({
            id: 'sumup-change-plan-widget',
            checkoutId: data.checkout_id,
            locale: 'en-GB',
            country: 'GB',
            onResponse: async (type, body) => {
            if (type === 'success') {
                showChangePlanMessage('Verifying card and processing payment...', 'info');
                if (sumupContainer) {
                sumupContainer.style.display = 'none';
                }
                let attempts = 0;
                const maxAttempts = 30;
                const pollInterval = setInterval(async () => {
                attempts++;
                try {
                    const confirmResponse = await fetch(
                    `${API_BASE}/account/change-plan/confirm?orderRef=${encodeURIComponent(data.order_ref)}&plan=${encodeURIComponent(plan)}`,
                    { headers: { 'X-Session-Token': sessionToken } }
                    );
                    const confirmData = await confirmResponse.json();

                    if (confirmData.success && confirmData.status === 'completed') {
                    clearInterval(pollInterval);
                    showChangePlanMessage(confirmData.message || 'Your plan has been changed. Your card will be charged the new plan price when your current membership ends.', 'ok');
                    setTimeout(() => {
                        loadAccountData();
                    }, 1500);
                    } else if (confirmData.success === false || confirmData.status === 'FAILED' || confirmData.status === 'DECLINED') {
                    clearInterval(pollInterval);
                    showChangePlanMessage(confirmData.message || 'Payment failed. Please try a different card.', 'err');
                    resetChangePlanButton();
                    } else if (attempts >= maxAttempts) {
                    clearInterval(pollInterval);
                    showChangePlanMessage('Setup timed out. Please refresh and try again.', 'err');
                    resetChangePlanButton();
                    }
                } catch (e) {
                    console.error('Error polling plan change confirmation:', e);
                    if (attempts >= maxAttempts) {
                    clearInterval(pollInterval);
                    showChangePlanMessage('Error verifying payment. Please refresh and try again.', 'err');
                    resetChangePlanButton();
                    }
                }
                }, 1000);
            } else if (type === 'error' || type === 'fail') {
                showChangePlanMessage(`Card error: ${body && body.message ? body.message : 'Please try again.'}`, 'err');
                if (sumupContainer) {
                sumupContainer.style.display = 'none';
                }
                resetChangePlanButton();
            } else if (type === 'cancel') {
                showChangePlanMessage('Payment cancelled. Please try again when ready.', 'err');
                if (sumupContainer) {
                sumupContainer.style.display = 'none';
                }
                resetChangePlanButton();
            }
            }
        });
        } catch (sdkError) {
        console.error('SumUp SDK error:', sdkError);
        showChangePlanMessage('Failed to load payment form. Please refresh and try again.', 'err');
        if (sumupContainer) {
            sumupContainer.style.display = 'none';
        }
        resetChangePlanButton();
        }
        return;
    }

    showChangePlanMessage(data.message || data.error || 'We could not change your plan. Please try again.', 'err');
    resetChangePlanButton();
    } catch (error) {
    console.error('Error changing plan:', error);
    showChangePlanMessage('We could not change your plan. Please try again or contact support.', 'err');
    resetChangePlanButton();
    }
});
}

// Handle retry payment and update card for failed renewals
function setupRenewalFailureListeners() {
const retryBtn = document.getElementById('retry-payment-btn');
const updateCardBtn = document.getElementById('update-card-btn');
const actionMessageEl = document.getElementById('payment-action-message');

if (retryBtn) {
    retryBtn.addEventListener('click', async () => {
    const sessionToken = utils.session.get();
    const originalText = retryBtn.textContent.trim();
    try {
        retryBtn.disabled = true;
        retryBtn.textContent = 'Processing...';
        const response = await fetch(`${API_BASE}/account/retry-renewal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Session-Token': sessionToken }
        });
        const data = await response.json();
        if (response.ok && data.success) {
        Modal.alert({
            title: '🎉 Payment Successful!',
            message: 'Your membership has been renewed. Everything is good to go!',
            buttonText: 'Great, thanks!',
            onClose: () => loadAccountData()
        });
        } else {
        throw new Error(data.message || data.error || 'Payment failed. Please try updating your card details.');
        }
    } catch (error) {
        actionMessageEl.textContent = error.message;
        actionMessageEl.style.background = '#fee2e2';
        actionMessageEl.style.color = '#991b1b';
        actionMessageEl.style.display = 'block';
        retryBtn.disabled = false;
        retryBtn.textContent = originalText;
    }
    });
}

if (updateCardBtn) {
    updateCardBtn.addEventListener('click', async () => {
    const sessionToken = utils.session.get();
    const originalText = updateCardBtn.textContent.trim();
    try {
        updateCardBtn.disabled = true;
        updateCardBtn.textContent = 'Loading...';
        const response = await fetch(`${API_BASE}/account/update-payment-method`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Session-Token': sessionToken }
        });
        const data = await response.json();
        if (response.ok && data.success) {
        const updateContainer = document.getElementById('sumup-card-update-container');
        if (updateContainer) updateContainer.style.display = 'block';
        updateCardBtn.style.display = 'none';
        actionMessageEl.textContent = 'Please enter your new card details below.';
        actionMessageEl.style.background = '#dbeafe';
        actionMessageEl.style.color = '#1e40af';
        actionMessageEl.style.display = 'block';
        try {
            await window.utils.loadSumUpSdk();
            window.sumUpCardUpdateInstance = await SumUpCard.mount({
            id: 'sumup-card-update-widget',
            checkoutId: data.checkout_id,
            locale: 'en-GB',
            country: 'GB',
            onResponse: async (type, body) => {
                if (type === 'success') {
                actionMessageEl.textContent = 'Verifying new card...';
                actionMessageEl.style.background = '#dbeafe';
                actionMessageEl.style.color = '#1e40af';
                if (updateContainer) updateContainer.style.display = 'none';
                let attempts = 0;
                const maxAttempts = 30;
                const pollInterval = setInterval(async () => {
                    attempts++;
                    try {
                    const confirmResponse = await fetch(
                        `${API_BASE}/account/confirm-payment-setup?orderRef=${data.order_ref}`,
                        { headers: { 'X-Session-Token': sessionToken } }
                    );
                    const confirmData = await confirmResponse.json();
                    if (confirmData.success && confirmData.status === 'completed') {
                        clearInterval(pollInterval);
                        Modal.alert({
                        title: '✅ Card Updated!',
                        message: `Your new card ending in ${confirmData.card_last_4 || '••••'} has been saved. We'll retry your renewal payment automatically.`,
                        buttonText: 'Done',
                        onClose: () => loadAccountData()
                        });
                    } else if (confirmData.success === false || confirmData.status === 'failed') {
                        clearInterval(pollInterval);
                        actionMessageEl.textContent = confirmData.message || 'Card verification failed. Please try again.';
                        actionMessageEl.style.background = '#fee2e2';
                        actionMessageEl.style.color = '#991b1b';
                        updateCardBtn.disabled = false;
                        updateCardBtn.textContent = originalText;
                        updateCardBtn.style.display = 'block';
                    } else if (attempts >= maxAttempts) {
                        clearInterval(pollInterval);
                        actionMessageEl.textContent = 'Setup timed out. Please refresh and try again.';
                        actionMessageEl.style.background = '#fee2e2';
                        actionMessageEl.style.color = '#991b1b';
                        updateCardBtn.disabled = false;
                        updateCardBtn.textContent = originalText;
                        updateCardBtn.style.display = 'block';
                    }
                    } catch (e) {
                    if (attempts >= maxAttempts) {
                        clearInterval(pollInterval);
                        actionMessageEl.textContent = 'Error verifying card. Please refresh and try again.';
                        actionMessageEl.style.background = '#fee2e2';
                        actionMessageEl.style.color = '#991b1b';
                        updateCardBtn.disabled = false;
                        updateCardBtn.textContent = originalText;
                        updateCardBtn.style.display = 'block';
                    }
                    }
                }, 1000);
                } else if (type === 'error' || type === 'fail') {
                actionMessageEl.textContent = `Card error: ${body?.message || 'Please try again.'}`;
                actionMessageEl.style.background = '#fee2e2';
                actionMessageEl.style.color = '#991b1b';
                updateCardBtn.disabled = false;
                updateCardBtn.textContent = originalText;
                updateCardBtn.style.display = 'block';
                if (updateContainer) updateContainer.style.display = 'none';
                } else if (type === 'cancel') {
                actionMessageEl.textContent = 'Card update cancelled.';
                actionMessageEl.style.background = '#fef3c7';
                actionMessageEl.style.color = '#92400e';
                updateCardBtn.disabled = false;
                updateCardBtn.textContent = originalText;
                updateCardBtn.style.display = 'block';
                if (updateContainer) updateContainer.style.display = 'none';
                } else {
                actionMessageEl.textContent = 'Please complete the card verification above...';
                actionMessageEl.style.background = '#dbeafe';
                actionMessageEl.style.color = '#1e40af';
                }
            }
            });
        } catch (sdkError) {
            actionMessageEl.textContent = 'Failed to load payment form. Please refresh and try again.';
            actionMessageEl.style.background = '#fee2e2';
            actionMessageEl.style.color = '#991b1b';
            updateCardBtn.disabled = false;
            updateCardBtn.textContent = originalText;
        }
        } else {
        throw new Error(data.error || 'Failed to start card update. Please try again.');
        }
    } catch (error) {
        actionMessageEl.textContent = error.message;
        actionMessageEl.style.background = '#fee2e2';
        actionMessageEl.style.color = '#991b1b';
        actionMessageEl.style.display = 'block';
        updateCardBtn.disabled = false;
        updateCardBtn.textContent = originalText;
    }
    });
}
}

// Reactivation flow for expired memberships: charge the saved card, or mount the
// SumUp widget for a new card and charge after tokenization confirms.
function setupReactivationListeners() {
const savedBtn = document.getElementById('reactivate-saved-card-btn');
const newBtn = document.getElementById('reactivate-new-card-btn');
const messageEl = document.getElementById('reactivate-message');
const sumupContainer = document.getElementById('sumup-reactivate-container');

function showMessage(text, kind) {
    if (!messageEl) return;
    const colors = {
        info: ['#dbeafe', '#1e40af'],
        ok: ['#d1fae5', '#065f46'],
        err: ['#fee2e2', '#991b1b'],
        warn: ['#fef3c7', '#92400e']
    };
    const c = colors[kind] || colors.info;
    messageEl.textContent = text;
    messageEl.style.background = c[0];
    messageEl.style.color = c[1];
    messageEl.style.display = 'block';
}

async function startReactivation(newCard) {
    const sessionToken = utils.session.get();
    try {
        showMessage('Processing...', 'info');
        const response = await fetch(`${API_BASE}/account/reactivate-membership`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Session-Token': sessionToken },
            body: JSON.stringify({ new_card: newCard })
        });
        const data = await response.json();

        if (response.ok && data.success) {
            const until = data.new_end_date
                ? ` until ${new Date(data.new_end_date).toLocaleDateString('en-GB', { year: 'numeric', month: 'long', day: 'numeric' })}`
                : '';
            Modal.alert({
                title: 'Membership reactivated',
                message: `Payment successful. Your membership is active again${until}.`,
                buttonText: 'Done',
                onClose: () => loadAccountData()
            });
            return;
        }

        if (data.requires_payment_setup) {
            showMessage('Please add your card details below. You will be charged today to reactivate your membership.', 'info');
            if (sumupContainer) sumupContainer.style.display = 'block';
            await window.utils.loadSumUpSdk();
            window.sumUpReactivateInstance = await SumUpCard.mount({
                id: 'sumup-reactivate-widget',
                checkoutId: data.checkout_id,
                locale: 'en-GB',
                country: 'GB',
                onResponse: async (type, body) => {
                    if (type === 'success') {
                        showMessage('Verifying card and processing payment...', 'info');
                        if (sumupContainer) sumupContainer.style.display = 'none';
                        let attempts = 0;
                        const maxAttempts = 30;
                        const pollInterval = setInterval(async () => {
                            attempts++;
                            try {
                                const confirmResponse = await fetch(
                                    `${API_BASE}/account/confirm-payment-setup?orderRef=${data.order_ref}`,
                                    { headers: { 'X-Session-Token': sessionToken } }
                                );
                                const confirmData = await confirmResponse.json();
                                if (confirmData.success && confirmData.status === 'completed') {
                                    clearInterval(pollInterval);
                                    const until = confirmData.new_end_date
                                        ? ` until ${new Date(confirmData.new_end_date).toLocaleDateString('en-GB', { year: 'numeric', month: 'long', day: 'numeric' })}`
                                        : '';
                                    Modal.alert({
                                        title: 'Membership reactivated',
                                        message: `Your card was saved and payment was successful. Your membership is active again${until}.`,
                                        buttonText: 'Done',
                                        onClose: () => loadAccountData()
                                    });
                                } else if (confirmData.success === false || confirmData.status === 'failed') {
                                    clearInterval(pollInterval);
                                    showMessage(confirmData.message || 'Payment failed. Please try a different card.', 'err');
                                } else if (attempts >= maxAttempts) {
                                    clearInterval(pollInterval);
                                    showMessage('Setup timed out. Please refresh and try again.', 'err');
                                }
                            } catch (e) {
                                if (attempts >= maxAttempts) {
                                    clearInterval(pollInterval);
                                    showMessage('Error verifying payment. Please refresh and try again.', 'err');
                                }
                            }
                        }, 1000);
                    } else if (type === 'error' || type === 'fail') {
                        showMessage(`Card error: ${body?.message || 'Please try again.'}`, 'err');
                        if (sumupContainer) sumupContainer.style.display = 'none';
                    } else if (type === 'cancel') {
                        showMessage('Card entry cancelled. You can try again when ready.', 'warn');
                        if (sumupContainer) sumupContainer.style.display = 'none';
                    } else {
                        showMessage('Please complete the verification above...', 'info');
                    }
                }
            });
            return;
        }

        throw new Error(data.message || data.error || 'Reactivation failed. Please try again.');
    } catch (error) {
        showMessage(error.message || 'Reactivation failed. Please try again or contact support.', 'err');
    }
}

if (savedBtn) {
    savedBtn.addEventListener('click', async () => {
        savedBtn.disabled = true;
        await startReactivation(false);
        savedBtn.disabled = false;
    });
}

if (newBtn) {
    newBtn.addEventListener('click', async () => {
        newBtn.disabled = true;
        await startReactivation(true);
        newBtn.disabled = false;
    });
}
}

// Password change functionality
function setupPasswordChangeListener() {
const form = document.getElementById('change-password-form');
const messageEl = document.getElementById('password-change-message');
const submitBtn = document.getElementById('change-password-btn');

if (!form || !messageEl || !submitBtn) return;

form.addEventListener('submit', async (e) => {
e.preventDefault();
messageEl.style.display = 'none';

const currentPassword = document.getElementById('current-password').value;
const newPassword = document.getElementById('new-password').value;
const confirmNewPassword = document.getElementById('confirm-new-password').value;

// Validation
if (newPassword.length < 8) {
    messageEl.textContent = 'New password must be at least 8 characters long';
    messageEl.style.background = '#fee2e2';
    messageEl.style.color = '#991b1b';
    messageEl.style.display = 'block';
    return;
}

if (newPassword !== confirmNewPassword) {
    messageEl.textContent = 'New passwords do not match';
    messageEl.style.background = '#fee2e2';
    messageEl.style.color = '#991b1b';
    messageEl.style.display = 'block';
    return;
}

if (currentPassword === newPassword) {
    messageEl.textContent = 'New password must be different from current password';
    messageEl.style.background = '#fee2e2';
    messageEl.style.color = '#991b1b';
    messageEl.style.display = 'block';
    return;
}

const sessionToken = utils.session.get();
const originalText = submitBtn.textContent;

try {
    submitBtn.disabled = true;
    submitBtn.textContent = 'Updating...';

    const response = await fetch(`${API_BASE}/account/change-password`, {
    method: 'POST',
    headers: {
        'Content-Type': 'application/json',
        'X-Session-Token': sessionToken
    },
    body: JSON.stringify({
        currentPassword,
        newPassword
    })
    });

    // Handle non-JSON responses
    let data;
    const contentType = response.headers.get('content-type');
    if (contentType && contentType.includes('application/json')) {
    data = await response.json();
    } else {
    // Not JSON - likely an error page or the endpoint doesn't exist
    const text = await response.text();
    console.error('Non-JSON response:', text);
    throw new Error('This feature is not yet available. Please contact support to change your password.');
    }

    if (response.ok && data.success) {
    messageEl.textContent = data.message || 'Password updated successfully!';
    messageEl.style.background = '#d1fae5';
    messageEl.style.color = '#065f46';
    messageEl.style.display = 'block';

    // Clear form
    form.reset();

    // Re-enable button after delay
    setTimeout(() => {
        submitBtn.disabled = false;
        submitBtn.textContent = originalText;
    }, 2000);
    } else {
    throw new Error(data.error || 'Failed to update password');
    }
} catch (error) {
    console.error('Error changing password:', error);
    messageEl.textContent = error.message || 'Failed to update password. Please try again.';
    messageEl.style.background = '#fee2e2';
    messageEl.style.color = '#991b1b';
    messageEl.style.display = 'block';

    submitBtn.disabled = false;
    submitBtn.textContent = originalText;
}
});
}

// Initialize password change listener
setupPasswordChangeListener();

// Event modal functions - reuse existing modal with modifications
window.openAccountEventModal = async function(eventSlug, eventDatetime) {
  try {
    // Fetch event details from API using slug
    const response = await fetch(`${API_BASE}/events/${eventSlug}`);
    if (!response.ok) throw new Error('Failed to load event');
    
    const event = await response.json();
    if (!event) return;
    
    // Use the existing openEventModal function
    if (typeof openEventModal === 'function') {
      openEventModal(event.id, [event]);
      
      // After modal opens, hide the purchase section and add registration badge
      setTimeout(() => {
        const purchaseSection = document.querySelector('.event-purchase');
        if (purchaseSection) {
          purchaseSection.innerHTML = `
            <div style="padding: 1rem; background: rgb(var(--color-primary-50)); border: 1px solid rgb(var(--color-primary-200)); border-radius: 8px; text-align: center;">
              <div style="font-size: 1.25rem; font-weight: 700; color: rgb(var(--color-primary-700)); margin-bottom: 0.5rem;">✓ You're Registered!</div>
              <p style="margin: 0; color: rgb(var(--color-neutral-600));" class="dark:text-neutral-300">We'll send you a reminder before the event.</p>
            </div>
          `;
        }
      }, 0);
    }
  } catch (error) {
    console.error('Error loading event:', error);
    // Events that have already taken place are no longer listed; say so instead of a generic error
    const isPast = eventDatetime ? new Date(eventDatetime) < new Date() : false;
    if (isPast) {
      Modal.alert({ title: 'Event unavailable', message: 'This event is no longer available.' });
    } else {
      Modal.alert({ title: 'Error', message: 'Failed to load event details. Please try again.' });
    }
  }
};

// formatEventDate is already defined in eventModal.html, no need to redefine

})();
</script>
