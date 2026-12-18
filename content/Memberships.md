---

title: Memberships
herostyle: "background"
showDate: false
showPagination: false

---

<!-- Shared Utilities -->
<script src="/js/utils.js?v=4"></script>
<script src="/js/modal.js?v=4"></script>

<!-- Component Styles -->
<link rel="stylesheet" href="/css/forms.css">

<meta name="description" content="Become a member of Dice Bastion Gibraltar and enjoy local discounts, free venue access, and exclusive support for our board game, card game, RPG, and wargame events.">

<b>Gibraltar Dice Bastion is part of the Gibraltar Warhammer Club, and we're completely funded by our members!</b>

If you'd like to support us, get free bookings for game tables, and a whole range of other benefits, please consider becoming a member!

For those able to give a bit more, or for those of you who can't afford a membership right now, please check out our <a href="#other-options-section" id="other-options-link" class="link">other membership options</a>.

<p style="margin: 1rem 0 0;">
  <a href="#benefits" id="membership-benefits-btn" class="btn btn-secondary">
    View local discounts
  </a>
</p>

  <div class="plans-grid" id="membership-plans">
  <!-- Monthly -->
  <div class="plan-card" data-plan="monthly">
    <div class="plan-label">Most flexible</div>
    <h3 class="plan-name">Monthly</h3>
    <div class="plan-price">
      <span class="currency">£</span><span class="amount" data-price-for="monthly">10.00</span>
      <span class="plan-price-period">/month</span>
    </div>
    <ul class="plan-features">
      <li>Free access to table bookings</li>
      <li>Support our events and community</li>
      <li>Discounts on club events</li>

  </ul>
  <button class="plan-cta" data-plan="monthly">
    Join Monthly
  </button>
</div>

  <!-- Quarterly (Most popular) -->
  <div class="plan-card plan-card-featured" data-plan="quarterly">
    <div class="plan-badge">Most popular</div>
    <h3 class="plan-name">Quarterly</h3>
    <div class="plan-price">
      <span class="currency">£</span><span class="amount" data-price-for="quarterly">25.00</span>
      <span class="plan-price-period">/quarter</span>
    </div>
    <ul class="plan-features">
      <li>Free table bookings</li>
      <li>Local discounts (see details)</li>
      <li>Discounts on club events</li>
      <li>Free drinks at selected events</li>
    </ul>
    <button class="plan-cta" data-plan="quarterly">
      Join Quarterly
    </button>
  </div>

  <!-- Annual -->
  <div class="plan-card" data-plan="annual">
    <div class="plan-label">Best value</div>
    <h3 class="plan-name">Annual</h3>
    <div class="plan-price">
      <span class="currency">£</span><span class="amount" data-price-for="annual">90.00</span>
      <span class="plan-price-period">/year</span>
    </div>
    <ul class="plan-features">
      <li>All quarterly benefits</li>
      <li>10% cheaper than paying quarterly</li>
    </ul>
    <button class="plan-cta" data-plan="annual">
      Join Annual
    </button>
  </div>




</div>


<!-- ===== OTHER MEMBERSHIP OPTIONS (collapsible) ===== -->
<div id="other-options-section" style="margin: 2.5rem 0 0;">
  <button id="other-options-toggle" type="button"
    class="btn btn-secondary btn-full"
    style="display: flex; align-items: center; justify-content: space-between; gap: 0.5rem;"
    aria-expanded="false"
    aria-controls="other-options-panel">
    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24"
         fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
         stroke-linejoin="round" style="flex-shrink:0;">
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
      <circle cx="9" cy="7" r="4"/>
      <path d="M23 21v-2a4 4 0 0 0-3-3.87"/>
      <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
    </svg>
    Other Membership Options
    <svg id="other-options-chevron" xmlns="http://www.w3.org/2000/svg" width="16" height="16"
         viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"
         stroke-linecap="round" stroke-linejoin="round"
         style="transition: transform 0.2s; flex-shrink: 0;">
      <polyline points="6 9 12 15 18 9"></polyline>
    </svg>
  </button>

  <div id="other-options-panel" style="display: none; margin-top: 1rem;">
    <div id="sponsor-alert" style="display: none; margin-bottom: 1rem;"></div>

<div class="plans-grid" style="margin-top: 0; grid-template-columns: repeat(2, 1fr);">

<!-- Sponsor a Membership -->
<div class="plan-card" id="sponsor-card">
  <div class="plan-label">Give back</div>
  <h3 class="plan-name">Sponsor a Membership</h3>
  <div class="plan-price">
    <span class="currency">£</span><span id="sponsor-price-amount">25.00</span>
    <span class="plan-price-period">/quarter</span>
  </div>
  <ul class="plan-features">
    <li>Funds a quarterly membership for someone who can't afford one</li>
    <li>Helps keep our club inclusive for everyone</li>
    <li>Your generosity is greatly appreciated</li>
  </ul>
  <button class="plan-cta" id="sponsor-cta-btn" type="button">
    Sponsor a Membership
  </button>
</div>

<!-- Sponsored Membership (claim) -->
<div class="plan-card" id="sponsored-claim-card">
  <div class="plan-label">Community supported</div>
  <h3 class="plan-name">Sponsored Membership</h3>
  <div class="plan-price" style="color: rgb(var(--color-success-600));">
    FREE
    <span class="plan-price-period">&nbsp;</span>
  </div>
  <ul class="plan-features">
    <li>Quarterly membership for those with limited financial means</li>
    <li>All standard membership benefits</li>
    <li>Funded by generous community members</li>
  </ul>
  <div id="sponsored-pool-status" style="margin-bottom: 0.75rem; font-size: 0.875rem;
        color: rgb(var(--color-neutral-600));">Checking availability…</div>
  <button class="plan-cta" id="sponsored-claim-btn" type="button">
    Claim Sponsored Membership
  </button>
</div>

</div><!-- /.plans-grid -->

<div class="plan-card" id="free-trial-card" style="margin-top: 1rem;">
  <div class="plan-label">Try first</div>
  <h3 class="plan-name">Free Trial</h3>
  <div class="plan-price" style="color: rgb(var(--color-success-600));">
    1 month free
    <span class="plan-price-period">&nbsp;</span>
  </div>
  <ul class="plan-features">
    <li>One month of full membership access at no charge</li>
    <li>Choose the plan you would continue with after the trial</li>
    <li>No membership charge until the trial ends — cancel anytime</li>
  </ul>
  <a href="/free-trial/" class="plan-cta" style="display: block; text-align: center; text-decoration: none; box-sizing: border-box;">
    Start Free Trial
  </a>
</div>

  </div><!-- /#other-options-panel -->
</div><!-- /collapsible wrapper -->

<!-- Sponsor Purchase Modal -->
<div id="sponsor-modal-container"></div>

<!-- Sponsored Claim Modal -->
<div id="sponsored-claim-modal-container"></div>


<div class="footer-info">
  <span>Secure checkout powered by SumUp</span>
  <span class="footer-divider" aria-hidden="true"></span>
  <span>Auto-renewal included · Cancel anytime</span>
</div>

<!-- Simple footer with member login placeholder -->
<div id="membership-cta-footer" class="text-center" style="margin: 1.5rem auto;">
  <a href="/login" class="link">Already a member? Log in here.</a>
</div>
</section>


<script>
(function() {
  const API_BASE = utils.getApiBase();
  const PAYMENT_SUPPORT_NOTE = '<p class="payment-support-note" style="margin:1rem 0 0;font-size:0.875rem;color:rgb(var(--color-neutral-600));text-align:center;line-height:1.5;">Experiencing issues or have some feedback for us? <a href="/support/" style="color:rgb(var(--color-primary-600));">Please drop us a message.</a></p>';
  const TS_SITE_KEY = '0x4AAAAAACAB4xlOnW3S8K0k';
  const IS_LOCALHOST = window.location.hostname === 'localhost' ||
                       window.location.hostname === '127.0.0.1' ||
                       window.location.hostname === '0.0.0.0';

  function openMembershipBenefitsModal() {
    if (window.location.hash !== '#benefits') {
      history.replaceState(null, '', '#benefits');
    }
    const modal = new Modal({
      title: 'Local member discounts',
      size: 'md',
      content: `
        <div class="modal-prose">
          <p>In addition to receiving free table bookings and discounts on events, our Quarterly and Annual Members are eligible for the following discounts at participating local businesses. Once you sign up, you'll be provided with a membership card to claim these discounts.</p>
          <ul style="margin: 1rem 0 0; padding-left: 1.25rem; color: rgb(var(--color-neutral-700)); line-height: 1.7;">
            <li style="margin-bottom: 0.5rem;">- <strong>20% discount</strong>  at Domino's (excluding buffet and special offers)</li>
            <li style="margin-bottom: 0.5rem;">- <strong>10% discount</strong>  on Warhammer purchases at Euphoria and Vijay</li>
            <li style="margin-bottom: 0.5rem;">- <strong>10% discount</strong>  on modelling equipment and pre-orders at Imperial Newsagents</li>
            <li style="margin-bottom: 0.5rem;">- <strong>5% discount</strong>  on board games at Euphoria, Vijay, Music Corner, and Toy Corner</li>
            <li style="margin-bottom: 0.5rem;">- <strong>5% discount</strong>  on Warhammer purchases at Imperial Newsagents</li>
          </ul>
          <p style="margin-top: 1rem; font-size: 0.9rem; color: rgb(var(--color-neutral-600));">Discounts are subject to the terms of each participating business and may change over time.</p>
        </div>
      `,
      footer: `
        <button type="button" class="modal-btn modal-btn-primary db-benefits-ok" style="width: 100%;">
          Close
        </button>
      `,
      onClose: () => {
        if (window.location.hash === '#benefits') {
          history.replaceState(null, '', window.location.pathname + window.location.search);
        }
      }
    });
    modal.open();
    modal.contentEl.querySelector('.db-benefits-ok').addEventListener('click', () => modal.close());
  }

  const benefitsBtn = document.getElementById('membership-benefits-btn');
  if (benefitsBtn) {
    benefitsBtn.addEventListener('click', (e) => {
      e.preventDefault();
      openMembershipBenefitsModal();
    });
  }

  if (window.location.hash === '#benefits') {
    openMembershipBenefitsModal();
  }

  window.addEventListener('hashchange', () => {
    if (window.location.hash === '#benefits') {
      openMembershipBenefitsModal();
    }
  });

  // ── Collapsible toggle ──────────────────────────────────────────────────
  const toggleBtn = document.getElementById('other-options-toggle');
  const panel     = document.getElementById('other-options-panel');
  const chevron   = document.getElementById('other-options-chevron');

  // ── Inline 'other membership options' link ──────────────────────────────
  const inlineLink = document.getElementById('other-options-link');
  if (inlineLink) {
    inlineLink.addEventListener('click', (e) => {
      e.preventDefault();
      const isOpen = panel.style.display !== 'none';
      if (!isOpen) {
        panel.style.display = 'block';
        chevron.style.transform = 'rotate(180deg)';
        toggleBtn.setAttribute('aria-expanded', 'true');
        loadSponsorPool();
      }
      document.getElementById('other-options-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  toggleBtn.addEventListener('click', () => {
    const open = panel.style.display !== 'none';
    panel.style.display = open ? 'none' : 'block';
    chevron.style.transform = open ? '' : 'rotate(180deg)';
    toggleBtn.setAttribute('aria-expanded', String(!open));
    if (!open) loadSponsorPool();
  });

  if (window.location.hash === '#other-options-section') {
    panel.style.display = 'block';
    chevron.style.transform = 'rotate(180deg)';
    toggleBtn.setAttribute('aria-expanded', 'true');
    loadSponsorPool();
    setTimeout(() => {
      document.getElementById('other-options-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 200);
  }

  // ── Pool availability ───────────────────────────────────────────────────
  let sponsorPoolCount = null; // null = not yet loaded

  async function loadSponsorPool() {
    const poolStatus = document.getElementById('sponsored-pool-status');
    try {
      const resp = await fetch(`${API_BASE}/membership/sponsor/pool`);
      const data = await resp.json();
      const n = data.available || 0;
      sponsorPoolCount = n;
      if (n > 0) {
        poolStatus.textContent = `${n} sponsored membership${n === 1 ? '' : 's'} available`;
        poolStatus.style.color = 'rgb(var(--color-success-600))';
      } else {
        poolStatus.textContent = 'None currently available – check back soon!';
        poolStatus.style.color = 'rgb(var(--color-neutral-500))';
      }
    } catch {
      sponsorPoolCount = 0;
      poolStatus.textContent = 'Unable to check availability right now.';
    }
  }

  // Also load the annual plan price for the sponsor card
  async function loadSponsorPrice() {
    try {
      const resp = await fetch(`${API_BASE}/membership/plans`);
      const data = await resp.json();
      const quarterly = (data.plans || []).find(p => p.code === 'quarterly');
      if (quarterly) {
        document.getElementById('sponsor-price-amount').textContent = quarterly.amount || '25.00';
      }
    } catch { /* silently ignore */ }
  }
  loadSponsorPrice();

  // ── Shared helper ───────────────────────────────────────────────────────
  function showSponsorAlert(msg, type) {
    const el = document.getElementById('sponsor-alert');
    el.className = `alert alert-${type}`;
    el.textContent = msg;
    el.style.display = 'block';
  }
  function hideSponsorAlert() {
    document.getElementById('sponsor-alert').style.display = 'none';
  }
  function newIdempotencyKey() {
    try { return crypto.randomUUID(); } catch { return String(Date.now()) + '-' + Math.random().toString(36).slice(2); }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // SPONSOR PURCHASE FLOW
  // ══════════════════════════════════════════════════════════════════════════

  let sponsorModal = null;

  document.getElementById('sponsor-cta-btn').addEventListener('click', openSponsorInfoModal);

  function openSponsorInfoModal() {
    const infoModal = new Modal({
      title: 'Sponsor a Membership',
      size: 'md',
      closeOnBackdrop: true,
      content: `
        <div class="modal-prose">
          <p>Dice Bastion and the Gibraltar Warhammer Club are funded primarily by our members, and so we kindly request that all those using the club on a regular basis become paying members. Despite that, we appreciate that not everyone has the same financial means.</p><br>
          <p>Because of that, we're letting those who can afford to give a bit more the option to purchase this 'sponsored membership' which will allow others to use the club at no extra cost.</p><br>
          <p>If you have any other ideas how we can continue to improve our club and make our community as inclusive as possible, please let us know at <a href="mailto:contact@dicebastion.com" class="modal-link">contact@dicebastion.com</a></p><br>
          <p><strong>Thank you for all your support!</strong></p>
        </div>
        <button id="sponsor-info-proceed" type="button" class="modal-btn modal-btn-primary">
          Continue to Checkout
        </button>
      `,
      onClose: () => {
        if (sponsorModal === infoModal) sponsorModal = null;
      }
    });
    sponsorModal = infoModal;
    infoModal.open();
    infoModal.querySelector('#sponsor-info-proceed').addEventListener('click', () => {
      infoModal.close();
      openSponsorCheckoutModal();
    });
  }

  function openSponsorCheckoutModal() {
    const user = utils.session.getUser();
    const isLoggedIn = user && user.email;

    const guestForm = `
      <div id="sp-guest-step" style="display: ${isLoggedIn ? 'none' : 'block'};">
        <div class="modal-form-group">
          <label for="sp-name" class="modal-form-label">Full name</label>
          <input id="sp-name" type="text" placeholder="Your full name" class="modal-form-input">
        </div>
        <div class="modal-form-group">
          <label for="sp-email" class="modal-form-label">Email</label>
          <input id="sp-email" type="email" placeholder="you@example.com" class="modal-form-input">
        </div>
        <div class="modal-checkbox-group">
          <input id="sp-privacy" type="checkbox" class="modal-checkbox">
          <label for="sp-privacy" class="modal-checkbox-label">
            I agree to the <a href="/privacy-policy/" target="_blank" rel="noopener" class="modal-link">Privacy Policy</a>.
          </label>
        </div>
        <div class="modal-section">
          <div class="modal-help-text">Security check</div>
          <div id="sp-ts"></div>
        </div>
        <button id="sp-continue" type="button" class="modal-btn modal-btn-primary modal-section">Continue to Payment</button>
      </div>
    `;

    const loggedForm = `
      <div id="sp-logged-step" style="display: ${isLoggedIn ? 'block' : 'none'};">
        <div class="modal-info-box">
          <p class="modal-info-label">Purchasing as:</p>
          <p class="modal-info-value">${isLoggedIn ? user.email : ''}</p>
        </div>
        <div class="modal-section">
          <div class="modal-help-text">Security check</div>
          <div id="sp-ts-logged"></div>
        </div>
        <button id="sp-continue-logged" type="button" class="modal-btn modal-btn-primary modal-section">Continue to Payment</button>
        <div class="modal-section" style="text-align: center;">
          <button id="sp-use-different" type="button" class="modal-btn-secondary modal-text-link-btn">
            Use a different email address
          </button>
        </div>
      </div>
    `;

    const checkoutModal = new Modal({
      title: 'Sponsor a Membership – Checkout',
      size: 'md',
      closeOnBackdrop: false,
      content: `
        ${guestForm}
        ${loggedForm}
        <div id="sp-sumup-card" class="modal-widget-container"></div>
        <div id="sp-error" class="modal-error"></div>
        ${PAYMENT_SUPPORT_NOTE}
      `,
      onClose: () => {
        if (sponsorModal === checkoutModal) sponsorModal = null;
      }
    });
    sponsorModal = checkoutModal;
    checkoutModal.open();

    // Render Turnstile
    if (isLoggedIn) {
      setTimeout(() => window.utils.renderTurnstile('sp-ts-logged', TS_SITE_KEY, { skipOnLocalhost: IS_LOCALHOST }), 100);
    } else {
      setTimeout(() => window.utils.renderTurnstile('sp-ts', TS_SITE_KEY, { skipOnLocalhost: IS_LOCALHOST }), 100);
    }

    // Wire up buttons
    const guestContinue  = checkoutModal.querySelector('#sp-continue');
    const loggedContinue = checkoutModal.querySelector('#sp-continue-logged');
    const useDiff        = checkoutModal.querySelector('#sp-use-different');

    if (guestContinue)  guestContinue.addEventListener('click',  handleSponsorGuestContinue);
    if (loggedContinue) loggedContinue.addEventListener('click', handleSponsorLoggedContinue);
    if (useDiff) {
      useDiff.addEventListener('click', () => {
        checkoutModal.querySelector('#sp-guest-step').style.display  = 'block';
        checkoutModal.querySelector('#sp-logged-step').style.display = 'none';
        setTimeout(() => window.utils.renderTurnstile('sp-ts', TS_SITE_KEY, { skipOnLocalhost: IS_LOCALHOST }), 100);
      });
    }
  }

  function showSponsorError(msg) {
    const el = sponsorModal && sponsorModal.querySelector('#sp-error');
    if (el) { el.textContent = msg; el.style.display = 'block'; }
  }
  function clearSponsorError() {
    const el = sponsorModal && sponsorModal.querySelector('#sp-error');
    if (el) { el.textContent = ''; el.style.display = 'none'; }
  }

  async function handleSponsorGuestContinue() {
    if (!sponsorModal) {
      showSponsorAlert('Checkout session expired. Please start again.', 'error');
      return;
    }
    const email   = (sponsorModal.querySelector('#sp-email')?.value || '').trim();
    const name    = (sponsorModal.querySelector('#sp-name')?.value  || '').trim();
    const consent = sponsorModal.querySelector('#sp-privacy')?.checked;
    if (!name)    { showSponsorError('Please enter your full name.'); return; }
    if (!email || !/^\S+@\S+\.\S+$/.test(email)) { showSponsorError('Please enter a valid email.'); return; }
    if (!consent) { showSponsorError('Please agree to the Privacy Policy.'); return; }
    const token = await window.utils.getTurnstileToken('sp-ts', null, IS_LOCALHOST);
    await doSponsorCheckout(email, name, consent, token);
  }

  async function handleSponsorLoggedContinue() {
    const user = utils.session.getUser();
    if (!user?.email) { showSponsorError('Session expired. Please refresh.'); return; }
    const token = await window.utils.getTurnstileToken('sp-ts-logged', null, IS_LOCALHOST);
    await doSponsorCheckout(user.email, user.name || '', true, token);
  }

  async function doSponsorCheckout(email, name, privacyConsent, turnstileToken) {
    if (!sponsorModal) {
      showSponsorAlert('Checkout session expired. Please start again.', 'error');
      return;
    }
    try {
      clearSponsorError();
      const resp = await fetch(`${API_BASE}/membership/sponsor/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': newIdempotencyKey() },
        body: JSON.stringify({ email, name, privacyConsent, turnstileToken })
      });
      const data = await resp.json();
      if (!resp.ok) { showSponsorError(data.message || data.error || 'Checkout failed.'); return; }

      // Hide form steps, show SumUp widget
      const guestStep  = sponsorModal.querySelector('#sp-guest-step');
      const loggedStep = sponsorModal.querySelector('#sp-logged-step');
      const cardEl     = sponsorModal.querySelector('#sp-sumup-card');
      if (guestStep)  guestStep.style.display  = 'none';
      if (loggedStep) loggedStep.style.display = 'none';
      if (cardEl)     { cardEl.style.display = 'block'; cardEl.innerHTML = ''; }

      await window.utils.loadSumUpSdk();
      await SumUpCard.mount({
        id: 'sp-sumup-card',
        checkoutId: data.checkoutId,
        locale: 'en-GB',
        country: 'GB',
        onResponse: async (type) => {
          clearSponsorError();
          const t = String(type || '').toLowerCase();
          if (t === 'success') {
            await confirmSponsorOrder(data.orderRef);
          } else if (t === 'error' || t === 'fail') {
            showSponsorError('Payment failed. Please try again.');
          } else if (t === 'cancel') {
            showSponsorError('Payment cancelled.');
          }
        }
      });
    } catch (e) {
      console.error('[sponsor checkout]', e);
      showSponsorError('Could not start checkout. Please try again.');
    }
  }

  async function confirmSponsorOrder(orderRef) {
    await window.utils.pollPaymentConfirmation('/membership/sponsor/confirm', orderRef, {
      pollInterval: 3000,
      maxAttempts: 20,
      onSuccess: () => {
        if (sponsorModal) { sponsorModal.close(); sponsorModal = null; }
        showSponsorAlert('🎉 Thank you! Your sponsored membership has been added to the pool.', 'success');
        loadSponsorPool();
        window.scrollTo({ top: document.getElementById('sponsor-alert').offsetTop - 80, behavior: 'smooth' });
      },
      onError: (msg) => showSponsorError(msg),
      onTimeout: () => {
        if (sponsorModal) { sponsorModal.close(); sponsorModal = null; }
        showSponsorAlert('Your payment is being processed — we\'ll add the sponsorship to the pool shortly. Thank you!', 'info');
      }
    });
  }

  // ══════════════════════════════════════════════════════════════════════════
  // SPONSORED MEMBERSHIP CLAIM FLOW
  // ══════════════════════════════════════════════════════════════════════════

  let claimModal = null;

  document.getElementById('sponsored-claim-btn').addEventListener('click', () => {
    // If pool is empty (or finished loading and is 0), show unavailability modal
    if (sponsorPoolCount !== null && sponsorPoolCount <= 0) {
      const noPoolModal = new Modal({
        title: 'No Sponsored Memberships Available',
        size: 'sm',
        closeOnBackdrop: true,
        content: `
          <div class="modal-prose" style="margin-bottom: 0;">
            <p>Unfortunately we don't have any sponsored memberships available at the moment.</p>
            <p>If you'd like access to club facilities please contact us at
               <a href="mailto:contact@dicebastion.com" class="modal-link">contact@dicebastion.com</a></p>
          </div>
        `
      });
      noPoolModal.open();
      return;
    }
    openClaimDisclaimerModal();
  });

  function openClaimDisclaimerModal() {
    const disclaimerModal = new Modal({
      title: 'Sponsored Membership',
      size: 'md',
      closeOnBackdrop: true,
      content: `
        <div class="modal-prose">
          <p>Dice Bastion and the Gibraltar Warhammer Club are funded primarily by our members, and so we kindly request that all those using the club on a regular basis become paying members. Despite that, we appreciate that not everyone has the same financial means and these sponsored memberships have been provided by other members to ensure that everyone has a welcoming and inclusive space to play their favourite games.</p><br>
          <p>Your information will solely be shared with the GWC Committee for administrative purposes and this sponsored membership entitles you to all the standard benefits.</p><br>
          <p>If you ever need any support, please feel free to reach out to us confidentially at <a href="mailto:contact@dicebastion.com" class="modal-link">contact@dicebastion.com</a>.</p><br>
          <p><strong>Happy gaming!</strong></p>
        </div>
        <button id="claim-info-proceed" type="button" class="modal-btn modal-btn-primary">
          I understand – Claim my Membership
        </button>
      `,
      onClose: () => {
        if (claimModal === disclaimerModal) claimModal = null;
      }
    });
    claimModal = disclaimerModal;
    disclaimerModal.open();
    disclaimerModal.querySelector('#claim-info-proceed').addEventListener('click', () => {
      disclaimerModal.close();
      openClaimFormModal();
    });
  }

  function openClaimFormModal() {
    const user = utils.session.getUser();
    const isLoggedIn = user && user.email;

    const guestForm = `
      <div id="cl-guest-step" style="display: ${isLoggedIn ? 'none' : 'block'};">
        <div class="modal-form-group">
          <label for="cl-name" class="modal-form-label">Full name</label>
          <input id="cl-name" type="text" placeholder="Your full name" class="modal-form-input">
        </div>
        <div class="modal-form-group">
          <label for="cl-email" class="modal-form-label">Email</label>
          <input id="cl-email" type="email" placeholder="you@example.com" class="modal-form-input">
        </div>
        <div class="modal-checkbox-group">
          <input id="cl-privacy" type="checkbox" class="modal-checkbox">
          <label for="cl-privacy" class="modal-checkbox-label">
            I agree to the <a href="/privacy-policy/" target="_blank" rel="noopener" class="modal-link">Privacy Policy</a>.
          </label>
        </div>
        <div class="modal-section">
          <div class="modal-help-text">Security check</div>
          <div id="cl-ts"></div>
        </div>
        <button id="cl-continue" type="button" class="modal-btn modal-btn-primary modal-section">Claim Membership</button>
      </div>
    `;

    const loggedForm = `
      <div id="cl-logged-step" style="display: ${isLoggedIn ? 'block' : 'none'};">
        <div class="modal-info-box">
          <p class="modal-info-label">Claiming as:</p>
          <p class="modal-info-value">${isLoggedIn ? user.email : ''}</p>
        </div>
        <div class="modal-section">
          <div class="modal-help-text">Security check</div>
          <div id="cl-ts-logged"></div>
        </div>
        <button id="cl-continue-logged" type="button" class="modal-btn modal-btn-primary modal-section">Claim Membership</button>
        <div class="modal-section" style="text-align: center;">
          <button id="cl-use-different" type="button" class="modal-btn-secondary modal-text-link-btn">
            Use a different email address
          </button>
        </div>
      </div>
    `;

    const formModal = new Modal({
      title: 'Claim your Sponsored Membership',
      size: 'md',
      closeOnBackdrop: false,
      content: `
        ${guestForm}
        ${loggedForm}
        <div id="cl-error" class="modal-error"></div>
      `,
      onClose: () => {
        if (claimModal === formModal) claimModal = null;
      }
    });
    claimModal = formModal;
    formModal.open();

    // Render Turnstile
    if (isLoggedIn) {
      setTimeout(() => window.utils.renderTurnstile('cl-ts-logged', TS_SITE_KEY, { skipOnLocalhost: IS_LOCALHOST }), 100);
    } else {
      setTimeout(() => window.utils.renderTurnstile('cl-ts', TS_SITE_KEY, { skipOnLocalhost: IS_LOCALHOST }), 100);
    }

    const guestContinue  = formModal.querySelector('#cl-continue');
    const loggedContinue = formModal.querySelector('#cl-continue-logged');
    const useDiff        = formModal.querySelector('#cl-use-different');

    if (guestContinue)  guestContinue.addEventListener('click',  handleClaimGuest);
    if (loggedContinue) loggedContinue.addEventListener('click', handleClaimLogged);
    if (useDiff) {
      useDiff.addEventListener('click', () => {
        formModal.querySelector('#cl-guest-step').style.display  = 'block';
        formModal.querySelector('#cl-logged-step').style.display = 'none';
        setTimeout(() => window.utils.renderTurnstile('cl-ts', TS_SITE_KEY, { skipOnLocalhost: IS_LOCALHOST }), 100);
      });
    }
  }

  function showClaimError(msg) {
    const el = claimModal && claimModal.querySelector('#cl-error');
    if (el) { el.textContent = msg; el.style.display = 'block'; }
  }
  function clearClaimError() {
    const el = claimModal && claimModal.querySelector('#cl-error');
    if (el) { el.textContent = ''; el.style.display = 'none'; }
  }

  async function handleClaimGuest() {
    const email   = (claimModal.querySelector('#cl-email')?.value || '').trim();
    const name    = (claimModal.querySelector('#cl-name')?.value  || '').trim();
    const consent = claimModal.querySelector('#cl-privacy')?.checked;
    if (!name)    { showClaimError('Please enter your full name.'); return; }
    if (!email || !/^\S+@\S+\.\S+$/.test(email)) { showClaimError('Please enter a valid email.'); return; }
    if (!consent) { showClaimError('Please agree to the Privacy Policy.'); return; }
    const token = await window.utils.getTurnstileToken('cl-ts', null, IS_LOCALHOST);
    await doClaimMembership(email, name, consent, token);
  }

  async function handleClaimLogged() {
    const user = utils.session.getUser();
    if (!user?.email) { showClaimError('Session expired. Please refresh.'); return; }
    const token = await window.utils.getTurnstileToken('cl-ts-logged', null, IS_LOCALHOST);
    await doClaimMembership(user.email, user.name || '', true, token);
  }

  async function doClaimMembership(email, name, privacyConsent, turnstileToken) {
    try {
      clearClaimError();
      const btn = claimModal.querySelector('#cl-continue, #cl-continue-logged');
      if (btn) { btn.disabled = true; btn.textContent = 'Processing…'; }

      const resp = await fetch(`${API_BASE}/membership/sponsor/claim`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, name, privacyConsent, turnstileToken })
      });
      const data = await resp.json();

      if (!resp.ok) {
        if (btn) { btn.disabled = false; btn.textContent = 'Claim Membership'; }
        const knownErrors = {
          already_member: 'You already have an active membership.',
          none_available: 'No sponsored memberships are currently available. Please check back later.',
          turnstile_failed: 'Security check failed. Please refresh and try again.'
        };
        showClaimError(knownErrors[data.error] || data.message || 'Something went wrong. Please try again.');
        return;
      }

      // Success!
      if (claimModal) { claimModal.close(); claimModal = null; }
      showSponsorAlert('🎉 Your sponsored quarterly membership has been activated! Check your email for confirmation.', 'success');
      loadSponsorPool();
      window.scrollTo({ top: document.getElementById('sponsor-alert').offsetTop - 80, behavior: 'smooth' });
    } catch (e) {
      console.error('[claim membership]', e);
      const btn = claimModal && claimModal.querySelector('#cl-continue, #cl-continue-logged');
      if (btn) { btn.disabled = false; btn.textContent = 'Claim Membership'; }
      showClaimError('Something went wrong. Please try again.');
    }
  }

})();
</script>


<script>
(function(){
  const API_BASE = utils.getApiBase();
  const PAYMENT_SUPPORT_NOTE = '<p class="payment-support-note" style="margin:1rem 0 0;font-size:0.875rem;color:rgb(var(--color-neutral-600));text-align:center;line-height:1.5;">Experiencing issues or have some feedback for us? <a href="/support/" style="color:rgb(var(--color-primary-600));">Please drop us a message.</a></p>';
  const TS_SITE_KEY = '0x4AAAAAACAB4xlOnW3S8K0k';
  
  // Detect if we're running on localhost
  const IS_LOCALHOST = window.location.hostname === 'localhost' || 
                       window.location.hostname === '127.0.0.1' ||
                       window.location.hostname === '0.0.0.0';

  const qs = new URLSearchParams(window.location.search);
  const orderRef = qs.get('orderRef');
  const plansGrid = document.getElementById('membership-plans') || document.querySelector('.plans-grid');
  const PENDING_PAYMENT_KEY = 'db_pending_membership_payment';

  let membershipModal = null;
  let pendingPlan = null;
  /** One idempotency key per modal open — prevents duplicate SumUp checkouts on double-click Continue */
  let modalIdempotencyKey = null;
  let checkoutInProgress = false;
  /** Set after checkout API succeeds; reused if Continue is clicked again before paying */
  let activeCheckout = null;

  function savePendingPayment(orderRef, checkoutId) {
    try {
      sessionStorage.setItem(PENDING_PAYMENT_KEY, JSON.stringify({ orderRef, checkoutId, ts: Date.now() }));
    } catch (_) {}
  }

  function clearPendingPayment() {
    try { sessionStorage.removeItem(PENDING_PAYMENT_KEY); } catch (_) {}
  }

  function getPendingPayment() {
    try {
      const raw = sessionStorage.getItem(PENDING_PAYMENT_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data?.orderRef || Date.now() - (data.ts || 0) > 2 * 60 * 60 * 1000) {
        clearPendingPayment();
        return null;
      }
      return data;
    } catch (_) { return null; }
  }

  function displayPaymentError(msg) {
    const message = msg || 'Payment error. Please try again.';
    if (membershipModal) {
      showError(message);
    } else if (window.Modal) {
      Modal.alert({ title: 'Payment could not be completed', message, buttonText: 'OK' });
    } else {
      alert(message);
    }
  }

  function unmountSumUpWidget() {
    if (window.SumUpCard && window.SumUpCard.unmount) {
      try { window.SumUpCard.unmount({ id: 'sumup-card' }); } catch (_) {}
    }
    const sumupCardEl = membershipModal ? membershipModal.querySelector('#sumup-card') : null;
    if (sumupCardEl) sumupCardEl.innerHTML = '';
  }

  function showVerifyingSpinner() {
    const sumupCardEl = membershipModal ? membershipModal.querySelector('#sumup-card') : null;
    if (!sumupCardEl) return;
    sumupCardEl.innerHTML = `
      <div style="text-align:center; padding: 2rem 1rem;">
        <div class="modal-status-title">Confirming your payment…</div>
        <div class="modal-muted-text">Please wait while we verify with our payment provider.</div>
        <div class="spinner" style="border: 3px solid rgba(128,128,128,0.2); border-left-color: rgb(var(--color-primary-500)); border-radius: 50%; width: 28px; height: 28px; animation: spin 1s linear infinite; margin: 1rem auto 0;"></div>
      </div>
    `;
  }

  /** After a failed/cancelled card attempt, return to the Continue step so a fresh checkout can be created. */
  async function resetToContinueStep() {
    await stopScaWatcher();
    regenerateCheckoutSession();
    unmountSumUpWidget();
    if (!membershipModal) return;
    const emailStepEl = membershipModal.querySelector('#sumup-email-step');
    const loggedStepEl = membershipModal.querySelector('#sumup-logged-step');
    const sumupCardEl = membershipModal.querySelector('#sumup-card');
    const user = getLoggedInUser();
    const isLoggedIn = !!(user && user.email);
    if (sumupCardEl) sumupCardEl.style.display = 'none';
    if (emailStepEl) emailStepEl.style.display = isLoggedIn ? 'none' : 'block';
    if (loggedStepEl) loggedStepEl.style.display = isLoggedIn ? 'block' : 'none';
    setContinueButtonsDisabled(false);
  }

  function newIdempotencyKey(){ try { return crypto.randomUUID(); } catch { return String(Date.now())+'-'+Math.random().toString(36).slice(2); } }

  function resetCheckoutSession() {
    modalIdempotencyKey = newIdempotencyKey();
    checkoutInProgress = false;
    activeCheckout = null;
  }

  /** After a failed/cancelled card attempt, SumUp checkout is dead — need a fresh session */
  function regenerateCheckoutSession() {
    modalIdempotencyKey = newIdempotencyKey();
    checkoutInProgress = false;
    activeCheckout = null;
  }

  function setContinueButtonsDisabled(disabled) {
    if (!membershipModal) return;
    membershipModal.querySelectorAll('#modal-continue, #modal-continue-logged').forEach(btn => {
      btn.disabled = disabled;
      btn.setAttribute('aria-busy', disabled ? 'true' : 'false');
    });
  }

  function formatDateOnly(iso){ try { const d=new Date(iso); return d.toLocaleDateString(); } catch { return iso; } }
  
  function showActiveGuard(endDate){
    Modal.alert({
      title: 'You\'re already a member',
      message: `Your membership is active until <strong>${formatDateOnly(endDate)}</strong>. To switch to a different plan, you can <a href="/account">change your membership plan from your account page</a>. You can also renew when it expires.`,
      buttonText: 'OK'
    });
  }
  
  function getLoggedInUser() {
    return utils.session.getUser();
  }
  
  function clearError(){
    const err = membershipModal ? membershipModal.querySelector('#sumup-error') : null;
    if (err) { err.textContent = ''; err.style.display = 'none'; }
  }
  
  function showError(msg){
    const err = membershipModal ? membershipModal.querySelector('#sumup-error') : null;
    if (err) { err.textContent = msg || 'Payment error. Please try again.'; err.style.display = 'block'; }
  }
  
  function closeModal() {
    stopScaWatcher();
    if (membershipModal) {
      const sumupCardEl = membershipModal.querySelector('#sumup-card');
      if (sumupCardEl) sumupCardEl.innerHTML = '';
      
      // Note: Turnstile cleanup happens automatically on next render via element replacement
      
      membershipModal.close();
      membershipModal = null;
    }
    resetCheckoutSession();
  }
  
  function openModal(){
    resetCheckoutSession();
    const user = getLoggedInUser();
    const isLoggedIn = user && user.email;
    
    // Build modal content based on login status
    const guestForm = `
      <div id="sumup-email-step" style="display: ${isLoggedIn ? 'none' : 'block'};">
        <div class="modal-form-group">
          <label for="modal-name" class="modal-form-label">Full name</label>
          <input id="modal-name" type="text" placeholder="Your full name" class="modal-form-input">
        </div>

        <div class="modal-form-group">
          <label for="modal-email" class="modal-form-label">Email</label>
          <input id="modal-email" type="email" placeholder="you@example.com" class="modal-form-input">
        </div>

        <div class="modal-checkbox-group">
          <input id="modal-privacy" type="checkbox" class="modal-checkbox">
          <label for="modal-privacy" class="modal-checkbox-label">
            I agree to the
            <a href="/privacy-policy/" target="_blank" rel="noopener" class="modal-link">Privacy Policy</a>.
          </label>
        </div>

        <div class="modal-info-box modal-info-box-sm">
          <p><strong>Auto-renewal is included</strong> — your membership will renew automatically so you never lose access. We'll email you 7 days before each renewal. You can cancel anytime from your <a href="/account/" class="modal-link">account page</a>.</p>
        </div>

        <div class="modal-section">
          <div class="modal-help-text">Security check</div>
          <div id="mship-ts" data-sitekey="0x4AAAAAACAB4xlOnW3S8K0k" data-size="flexible"></div>
        </div>

        <button id="modal-continue" type="button" class="modal-btn modal-btn-primary modal-section">Continue</button>
      </div>
    `;
    
    const loggedInForm = `
      <div id="sumup-logged-step" style="display: ${isLoggedIn ? 'block' : 'none'};">
        <div class="modal-info-box">
          <p class="modal-info-label modal-info-label-lg">Purchasing membership as:</p>
          <p class="modal-info-value modal-info-value-lg" id="modal-user-email">${isLoggedIn ? user.email : ''}</p>
        </div>
        
        <div class="modal-info-box modal-info-box-sm">
          <p><strong>Auto-renewal is included</strong> — your membership will renew automatically so you never lose access. We'll email you 7 days before each renewal. You can cancel anytime from your <a href="/account/" class="modal-link">account page</a>.</p>
        </div>

        <div class="modal-section">
          <div class="modal-help-text">Security check</div>
          <div id="mship-ts-logged" data-sitekey="0x4AAAAAACAB4xlOnW3S8K0k" data-size="flexible"></div>
        </div>

        <button id="modal-continue-logged" type="button" class="modal-btn modal-btn-primary modal-section">Continue to Payment</button>
        
        <div class="modal-section" style="text-align: center;">
          <button id="modal-use-different" type="button" class="modal-btn-secondary modal-text-link-btn">
            Use a different email address
          </button>
        </div>
      </div>
    `;
    
    membershipModal = new Modal({
      title: 'Complete your membership',
      size: 'md',
      closeOnBackdrop: false,
      content: `
        ${guestForm}
        ${loggedInForm}
        <div id="sumup-card" class="modal-widget-container"></div>
        <p id="sumup-sca-note" class="modal-muted-text" style="display:none; margin:0.75rem 0 0; padding:0.75rem 1rem; border-left:3px solid rgb(var(--color-primary-600)); background:rgba(var(--color-primary-50), 0.5);">Waiting for your bank to confirm the payment. Complete any verification shown above or in your banking app, and keep this window open.</p>
        <div id="sumup-error" class="modal-error"></div>
        ${PAYMENT_SUPPORT_NOTE}
      `,
      onClose: closeModal
    });
    
    membershipModal.open();
    
    // Render Turnstile programmatically (respects localhost skip)
    if (isLoggedIn) {
      setTimeout(() => {
        window.utils.renderTurnstile('mship-ts-logged', TS_SITE_KEY, { skipOnLocalhost: IS_LOCALHOST });
      }, 100);
    } else {
      setTimeout(() => {
        window.utils.renderTurnstile('mship-ts', TS_SITE_KEY, { skipOnLocalhost: IS_LOCALHOST });
      }, 100);
    }
    
    window.utils.loadTurnstileSdk().catch(()=>{});
    // Setup event listeners for guest flow
    const modalNameEl = membershipModal.querySelector('#modal-name');
    const modalEmailEl = membershipModal.querySelector('#modal-email');
    const privacyEl = membershipModal.querySelector('#modal-privacy');
    const modalContinueBtn = membershipModal.querySelector('#modal-continue');
    
    [modalNameEl, modalEmailEl, privacyEl].forEach(el=>{
      if(!el) return;
      const ev = el.type==='checkbox' ? 'change' : 'input';
      el.addEventListener(ev, clearError);
    });
    
    if (modalContinueBtn) modalContinueBtn.addEventListener('click', handleContinue);
    if (modalNameEl && !isLoggedIn) modalNameEl.focus();
    
    // Setup event listeners for logged-in flow
    const modalContinueLoggedBtn = membershipModal.querySelector('#modal-continue-logged');
    const useDifferentBtn = membershipModal.querySelector('#modal-use-different');
    
    if (modalContinueLoggedBtn) modalContinueLoggedBtn.addEventListener('click', handleContinueLogged);
    if (useDifferentBtn) {
      useDifferentBtn.addEventListener('click', () => {
        // Switch to guest flow
        const guestStep = membershipModal.querySelector('#sumup-email-step');
        const loggedStep = membershipModal.querySelector('#sumup-logged-step');
        if (guestStep) guestStep.style.display = 'block';
        if (loggedStep) loggedStep.style.display = 'none';
        
        // Render Turnstile for guest form
        setTimeout(() => {
          window.utils.renderTurnstile('mship-ts', TS_SITE_KEY, { skipOnLocalhost: IS_LOCALHOST });
        }, 100);
        
        if (modalNameEl) modalNameEl.focus();
      });
    }
  }

  async function getTurnstileToken(isLoggedIn){ 
    const elId = isLoggedIn ? 'mship-ts-logged' : 'mship-ts';
    return await window.utils.getTurnstileToken(elId, null, IS_LOCALHOST);
  }

  function onMembershipConfirmed(ref, data) {
    paymentConfirmed = true;
    clearPendingPayment();
    // Store in sessionStorage for thank-you page if account setup needed
    if (data.needsAccountSetup) {
      sessionStorage.setItem('pendingAccountSetup', JSON.stringify({
        email: data.userEmail,
        eventName: null,  // Not an event
        isMembership: true
      }));
    }
    
    // Log if email failed but still redirect - payment succeeded
    if (!data.emailSent) {
      console.warn('[Memberships] Payment succeeded but email failed. User:', data.userEmail);
    }
    
    // Redirect to thank-you page (even if email pending)
    const redirectUrl = '/thank-you?orderRef=' + encodeURIComponent(ref) + 
      (data.emailSent === false ? '&emailPending=1' : '');
    console.log('[confirmOrder] Redirecting to:', redirectUrl);
    window.location.href = redirectUrl;
  }

  let scaWatcher = null;
  let paymentConfirmed = false;

  function setScaNote(visible) {
    const note = membershipModal ? membershipModal.querySelector('#sumup-sca-note') : null;
    if (note) note.style.display = visible ? 'block' : 'none';
  }

  async function stopScaWatcher() {
    const w = scaWatcher;
    scaWatcher = null;
    setScaNote(false);
    if (w) await w.stop();
  }

  // The widget does not always report the outcome of a 3DS challenge, so confirm server-side.
  // /membership/confirm charges the saved card, so this must be stopped before confirmOrder runs.
  function startScaWatcher(ref) {
    if (scaWatcher) return;
    setScaNote(true);
    scaWatcher = window.utils.watchScaPayment('/membership/confirm', ref, {
      onPaid: (data) => {
        scaWatcher = null;
        setScaNote(false);
        onMembershipConfirmed(ref, data);
      },
      onFailed: async (msg) => {
        scaWatcher = null;
        clearPendingPayment();
        await resetToContinueStep();
        displayPaymentError(msg);
      }
    });
  }

  async function confirmOrder(ref, pollOptions = {}){ 
    console.log('[confirmOrder] Starting payment confirmation for orderRef:', ref);
    const result = await window.utils.pollPaymentConfirmation('/membership/confirm', ref, {
      pollInterval: pollOptions.pollInterval,
      maxAttempts: pollOptions.maxAttempts,
      onSuccess: (data) => {
        console.log('[confirmOrder] Payment confirmed successfully:', data);
        onMembershipConfirmed(ref, data);
      },
      onError: (errorMsg) => {
        console.error('[confirmOrder] Payment failed:', errorMsg);
        displayPaymentError(errorMsg);
      },
      onTimeout: () => {
        console.log('[confirmOrder] Payment polling timed out, redirecting with processing flag');
        // Payment is processing - webhook will complete it
        // Redirect to thank-you with processing flag
        window.location.href = '/thank-you?orderRef=' + encodeURIComponent(ref) + '&processing=1';
      }
    });
    
    console.log('[confirmOrder] Poll result:', result);
    return result !== null; 
  }

  async function checkActiveMembership(email){ 
    try { 
      const r = await fetch(`${API_BASE}/membership/status?email=${encodeURIComponent(email)}&_=${Date.now()}`, { cache: 'no-store' }); 
      const d = await r.json(); 
      if (d && d.active && d.endDate) {
        // Cache membership status for other pages
        utils.session.setMembershipStatus(d);
        return { active:true, endDate:d.endDate, plan:d.plan }; 
      } 
    } catch(_){} 
    utils.session.setMembershipStatus(null);
    return { active:false }; 
  }

  async function handleWidgetResponse(type, body, ref, checkoutId) {
    console.log('SumUp onResponse:', type, body);
    try {
      window.utils.logPaymentEvent({
        flow: 'membership',
        type: type,
        stage: 'widget_onResponse',
        orderRef: ref,
        checkoutId: checkoutId,
        message: (body && body.message) || null,
        sumupBody: body
      });
    } catch (_) {}

    const t = String(type || '').toLowerCase();
    if (paymentConfirmed) return;
    if (t === 'auth-screen' || t === 'sent') {
      savePendingPayment(ref, checkoutId);
      startScaWatcher(ref);
      return;
    }

    clearError();
    await stopScaWatcher();
    if (paymentConfirmed) return;
    if (t === 'success') {
      const bodyStatus = String((body && body.status) || '').toUpperCase();
      if (bodyStatus === 'FAILED' || bodyStatus === 'DECLINED') {
        clearPendingPayment();
        await resetToContinueStep();
        displayPaymentError('Payment failed. Please check your card details and try again.');
        return;
      }
      showVerifyingSpinner();
      savePendingPayment(ref, checkoutId);
      const ok = await confirmOrder(ref, { pollInterval: 3000, maxAttempts: 20 });
      if (ok) {
        clearPendingPayment();
      } else {
        await resetToContinueStep();
      }
      return;
    }
    if (t === 'error' || t === 'fail') {
      clearPendingPayment();
      await resetToContinueStep();
      displayPaymentError((body && body.message) || 'Payment failed. Please try again.');
      return;
    }
    if (t === 'cancel') {
      clearPendingPayment();
      await resetToContinueStep();
      displayPaymentError('Payment cancelled.');
      return;
    }
    console.log('SumUp intermediate state:', type, body);
  }

  async function mountSumUpWidget(checkoutId, ref){
    try {
      clearError();
      savePendingPayment(ref, checkoutId);
      paymentConfirmed = false;
      console.log('[mountSumUpWidget] orderRef (checkout_reference):', ref, 'sumupCheckoutId:', checkoutId);
      unmountSumUpWidget();
      const emailStepEl = membershipModal ? membershipModal.querySelector('#sumup-email-step') : null;
      const loggedStepEl = membershipModal ? membershipModal.querySelector('#sumup-logged-step') : null;
      const sumupCardEl = membershipModal ? membershipModal.querySelector('#sumup-card') : null;
      if (emailStepEl) emailStepEl.style.display = 'none';
      if (loggedStepEl) loggedStepEl.style.display = 'none';
      if (sumupCardEl) { sumupCardEl.style.display = 'block'; sumupCardEl.innerHTML = ''; }
      setContinueButtonsDisabled(true);
      await window.utils.loadSumUpSdk();
      await SumUpCard.mount({
        id:'sumup-card',
        checkoutId,
        locale: 'en-GB',
        country: 'GB',
        onResponse: (type, body) => handleWidgetResponse(type, body, ref, checkoutId)
      });
    } catch (e) {
      clearPendingPayment();
      await resetToContinueStep();
      displayPaymentError('Could not load payment widget.');
    }
  }

  async function startCheckout(plan, email, name, privacyConsent, autoRenew, isLoggedIn = false){ 
    if (checkoutInProgress) {
      console.log('[startCheckout] Ignored — checkout already in progress');
      return;
    }
    if (activeCheckout) {
      console.log('[startCheckout] Reusing checkout in this modal session:', activeCheckout);
      await mountSumUpWidget(activeCheckout.checkoutId, activeCheckout.orderRef);
      return;
    }
    checkoutInProgress = true;
    setContinueButtonsDisabled(true);
    try { 
      clearError(); 
      const token = await getTurnstileToken(isLoggedIn); 
      if (!modalIdempotencyKey) modalIdempotencyKey = newIdempotencyKey();
      console.log('[startCheckout] plan:', plan, 'idempotencyKey:', modalIdempotencyKey);
      const resp = await fetch(`${API_BASE}/membership/checkout`, { 
        method:'POST', 
        headers:{ 
          'Content-Type':'application/json', 
          'Idempotency-Key': modalIdempotencyKey
        }, 
        body: JSON.stringify({ email, name, plan, privacyConsent, autoRenew, turnstileToken: token }) 
      }); 
      const data = await resp.json(); 
      if(!resp.ok){ 
        const msg = data?.message || data?.error || 'Unknown error'; 
        showError(`Checkout failed: ${msg}`); 
        return; 
      } 
      if(data.checkoutId){ 
        activeCheckout = { checkoutId: data.checkoutId, orderRef: data.orderRef };
        if (data.reused) console.log('[startCheckout] Server returned existing checkout (idempotent)');
        console.log('[startCheckout] orderRef:', data.orderRef, 'sumupCheckoutId:', data.checkoutId);
        await mountSumUpWidget(data.checkoutId, data.orderRef); 
        return; 
      } 
      showError('Failed to create in-page checkout.'); 
    } catch(e){ 
      showError('Checkout error.'); 
    } finally {
      checkoutInProgress = false;
      if (!activeCheckout) setContinueButtonsDisabled(false);
    }
  }

  async function handleContinue(){
    if (checkoutInProgress) return;
    const modalNameEl = membershipModal ? membershipModal.querySelector('#modal-name') : null;
    const modalEmailEl = membershipModal ? membershipModal.querySelector('#modal-email') : null;
    const privacyEl = membershipModal ? membershipModal.querySelector('#modal-privacy') : null;
    const email=(modalEmailEl&&modalEmailEl.value||'').trim();
    const name=(modalNameEl&&modalNameEl.value||'').trim();
    const consent=!!(privacyEl&&privacyEl.checked);
    const autoRenew = true; // Always enabled
    
    if(!name){ showError('Please enter your full name.'); return; }
    if(!email || !/^\S+@\S+\.\S+$/.test(email)){ showError('Please enter a valid email.'); return; }
    if(!consent){ showError('Please agree to the Privacy Policy to continue.'); return; }
    if(!pendingPlan){ showError('Please select a membership plan.'); return; }
    
    const status = await checkActiveMembership(email);
    if (status.active) { showActiveGuard(status.endDate); return; }
    
    clearError();
    await startCheckout(pendingPlan, email, name, consent, autoRenew, false);
  }
  
  async function handleContinueLogged(){
    if (checkoutInProgress) return;
    const user = getLoggedInUser();
    if (!user || !user.email) {
      showError('Session expired. Please refresh and try again.');
      return;
    }
    
    const autoRenew = true; // Always enabled
    
    if(!pendingPlan){ showError('Please select a membership plan.'); return; }
    
    const status = await checkActiveMembership(user.email);
    if (status.active) { showActiveGuard(status.endDate); return; }
    
    clearError();
    // For logged-in users, privacy consent is implicitly agreed (they have an account)
    await startCheckout(pendingPlan, user.email, user.name || '', true, autoRenew, true);
  }

  plansGrid && plansGrid.addEventListener('click', (e)=>{ 
    const btn = e.target.closest('button.plan-cta[data-plan]'); 
    if(!btn) return; 
    pendingPlan = btn.dataset.plan; 
    const planName = btn.textContent || 'Membership';
    openModal(planName); 
  });

  async function populatePlans(){ try { const resp = await fetch(`${API_BASE}/membership/plans`); const data = await resp.json(); const plans=(data&&data.plans)||[]; const byCode=Object.fromEntries(plans.map(p=>[p.code,p])); const sym=c=>({GBP:'£',EUR:'€',USD:'$'})[String(c||'').toUpperCase()]||''; document.querySelectorAll('[data-price-for]').forEach(span=>{ const code=span.getAttribute('data-price-for'); const svc=byCode[code]; if(!svc) return; span.textContent = svc.amount || ''; const currencyEl = span.parentElement?.querySelector('.currency'); if(currencyEl && svc.currency) currencyEl.textContent = sym(svc.currency); }); } catch(e){} }

  (async()=>{
    populatePlans();
    const pending = getPendingPayment();
    const resumeRef = orderRef || pending?.orderRef;
    if (resumeRef) {
      let resumeBanner = document.getElementById('membership-resume-banner');
      if (!resumeBanner && plansGrid) {
        resumeBanner = document.createElement('div');
        resumeBanner.id = 'membership-resume-banner';
        resumeBanner.style.cssText = 'text-align:center;padding:2rem 1rem;margin:1rem 0;background:rgb(var(--color-neutral-100));border-radius:8px;';
        resumeBanner.innerHTML = '<p><strong>Confirming your payment…</strong> Please wait.</p>';
        plansGrid.parentElement.insertBefore(resumeBanner, plansGrid);
      }
      const ok = await confirmOrder(resumeRef, { pollInterval: 3000, maxAttempts: 20 });
      if (ok) clearPendingPayment();
      resumeBanner?.remove();
      const url = new URL(window.location.href);
      url.searchParams.delete('orderRef');
      url.searchParams.delete('checkout_id');
      window.history.replaceState({}, '', url);
    }
  })();
})();
</script>
