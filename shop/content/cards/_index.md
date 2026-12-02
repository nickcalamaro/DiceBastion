---
title: "Cards for sale"
description: "Magic: The Gathering singles from the Dice Bastion collection, listed for sale. Search the catalogue and get in touch to buy."
url: "/cards/"
---

<style>
.cards-intro {
  color: rgb(var(--color-neutral-600));
  max-width: 46rem;
  margin-bottom: 1.25rem;
}
.cards-toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  align-items: center;
  margin-bottom: 1.25rem;
}
.cards-search {
  flex: 1 1 16rem;
  padding: 0.6rem 0.8rem;
  border: 1px solid rgba(var(--color-neutral-400), 0.6);
  border-radius: 8px;
  background: rgb(var(--color-neutral-50));
  color: rgb(var(--color-neutral-900));
  font-size: 0.95rem;
}
.cards-count {
  color: rgb(var(--color-neutral-600));
  font-size: 0.875rem;
}
.cards-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
  gap: 1rem;
}
.card-tile {
  border: 1px solid rgba(var(--color-neutral-300), 0.7);
  border-radius: 10px;
  overflow: hidden;
  background: rgb(var(--color-neutral-50));
  display: flex;
  flex-direction: column;
}
.card-tile__imgwrap {
  aspect-ratio: 5 / 7;
  background: rgb(var(--color-neutral-200));
  display: flex;
  align-items: center;
  justify-content: center;
}
.card-tile__img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.card-tile__ph {
  color: rgb(var(--color-neutral-500));
  font-size: 0.8rem;
  padding: 0.5rem;
  text-align: center;
}
.card-tile__body {
  padding: 0.6rem 0.7rem 0.75rem;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  flex: 1;
}
.card-tile__name {
  font-weight: 700;
  color: rgb(var(--color-neutral-900));
  font-size: 0.9rem;
  line-height: 1.25;
}
.card-tile__meta {
  color: rgb(var(--color-neutral-600));
  font-size: 0.75rem;
}
.card-tile__badges {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  margin-top: 0.15rem;
}
.card-tile__badge {
  font-size: 0.68rem;
  font-weight: 600;
  padding: 0.1rem 0.4rem;
  border-radius: 999px;
  background: rgba(var(--color-primary-100), 0.9);
  color: rgb(var(--color-primary-700));
}
.card-tile__badge--foil {
  background: rgba(var(--color-secondary-100, var(--color-primary-100)), 0.9);
}
.card-tile__price {
  margin-top: auto;
  padding-top: 0.4rem;
  font-weight: 700;
  color: rgb(var(--color-neutral-900));
  font-size: 0.95rem;
}
.cards-empty, .cards-error {
  color: rgb(var(--color-neutral-600));
  padding: 2rem 0;
  text-align: center;
}
.cards-error { color: rgb(var(--color-error-600, #b91c1c)); }
.cards-more {
  display: block;
  margin: 1.25rem auto 0;
}
</style>

<p class="cards-intro">
  These Magic: The Gathering singles are from our own collection and are for sale.
  Search by card name, then contact us to buy. Cards are sold as pictured, in the
  condition shown.
</p>

<div class="cards-toolbar">
  <input id="cards-q" class="cards-search" type="search" placeholder="Search by card name" aria-label="Search by card name" />
  <span id="cards-count" class="cards-count"></span>
</div>

<div id="cards-grid" class="cards-grid" aria-live="polite"></div>
<p id="cards-empty" class="cards-empty" style="display:none">No cards match that search.</p>
<p id="cards-error" class="cards-error" style="display:none">The card list could not be loaded. Please try again later.</p>
<button id="cards-more" class="btn btn-secondary cards-more" style="display:none">Load more</button>

<script>
(function () {
  const API_BASE = (window.utils && window.utils.getApiBase(true)) || 'https://dicebastion.com/api';
  const PAGE_SIZE = 100;
  const CONDITIONS = {
    MT: 'Mint', NM: 'Near Mint', EX: 'Excellent', GD: 'Good',
    LP: 'Light Played', PL: 'Played', PO: 'Poor'
  };
  const state = { q: '', offset: 0, total: null, loading: false, done: false };

  const grid = document.getElementById('cards-grid');
  const countEl = document.getElementById('cards-count');
  const emptyEl = document.getElementById('cards-empty');
  const errorEl = document.getElementById('cards-error');
  const moreBtn = document.getElementById('cards-more');
  const qInput = document.getElementById('cards-q');

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function formatPrice(pence) {
    if (pence == null) return 'Price on request';
    const n = Number(pence);
    return '£' + (n / 100).toFixed(2);
  }

  function tile(l) {
    const badges = [];
    if (l.foil) badges.push('<span class="card-tile__badge card-tile__badge--foil">Foil</span>');
    if (l.rarity) badges.push('<span class="card-tile__badge">' + escapeHtml(l.rarity) + '</span>');
    const meta = [l.set_name || l.set_code, l.collector_number ? '#' + l.collector_number : '']
      .filter(Boolean).join(' · ');
    const sub = [CONDITIONS[l.condition] || l.condition, l.language, l.quantity > 1 ? 'x' + l.quantity : '']
      .filter(Boolean).join(' · ');
    const img = l.image_url
      ? '<img class="card-tile__img" loading="lazy" src="' + escapeHtml(l.image_url) + '" alt="' + escapeHtml(l.name) + '" />'
      : '<span class="card-tile__ph">No image</span>';
    return '' +
      '<article class="card-tile">' +
        '<div class="card-tile__imgwrap">' + img + '</div>' +
        '<div class="card-tile__body">' +
          '<span class="card-tile__name">' + escapeHtml(l.name) + '</span>' +
          (meta ? '<span class="card-tile__meta">' + escapeHtml(meta) + '</span>' : '') +
          (sub ? '<span class="card-tile__meta">' + escapeHtml(sub) + '</span>' : '') +
          (badges.length ? '<span class="card-tile__badges">' + badges.join('') + '</span>' : '') +
          (l.notes ? '<span class="card-tile__meta">' + escapeHtml(l.notes) + '</span>' : '') +
          '<span class="card-tile__price">' + escapeHtml(formatPrice(l.ask_price_pence)) + '</span>' +
        '</div>' +
      '</article>';
  }

  async function load(reset) {
    if (state.loading || state.done) return;
    state.loading = true;
    moreBtn.style.display = 'none';
    try {
      if (reset) {
        state.offset = 0;
        state.done = false;
        state.total = null;
        grid.innerHTML = '';
      }
      const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(state.offset) });
      if (state.q) params.set('q', state.q);
      const res = await fetch(API_BASE + '/cards/for-sale?' + params.toString());
      if (!res.ok) throw new Error('http ' + res.status);
      const body = await res.json();
      state.total = body.total;
      state.offset += (body.listings || []).length;
      if (!body.listings || !body.listings.length) {
        state.done = true;
      }
      grid.insertAdjacentHTML('beforeend', (body.listings || []).map(tile).join(''));
      countEl.textContent = state.total != null ? state.total + ' card' + (state.total === 1 ? '' : 's') : '';
      emptyEl.style.display = (state.offset === 0 && (!body.listings || !body.listings.length)) ? 'block' : 'none';
      errorEl.style.display = 'none';
      moreBtn.style.display = (!state.done && state.offset < state.total) ? 'block' : 'none';
    } catch (e) {
      errorEl.style.display = 'block';
    } finally {
      state.loading = false;
    }
  }

  let debounce = null;
  qInput.addEventListener('input', () => {
    clearTimeout(debounce);
    debounce = setTimeout(() => {
      state.q = qInput.value.trim();
      load(true);
    }, 300);
  });
  moreBtn.addEventListener('click', () => load(false));

  load(true);
})();
</script>
