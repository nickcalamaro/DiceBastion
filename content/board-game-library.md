---
title: "Board Games in Gibraltar"
description: "Play board games in Gibraltar at Dice Bastion. Weekly board game events at Casemates Vaults. Browse our library of strategy, party and family games."
summary: "Weekly board game events in Gibraltar at Dice Bastion, Casemates Vaults. Browse our board game library."
layout: "board-game-library"
images:
  - /img/boardgamelibrary.jpg
keywords:
  - board games Gibraltar
  - Gibraltar board game club
  - weekly board game events Gibraltar
  - board game night Gibraltar
  - play board games Gibraltar
  - board game library Gibraltar
  - Dice Bastion
  - tabletop games Gibraltar
  - strategy games
  - party games
  - family games
type: "page"
showHero: false
showDate: false
showReadingTime: false
---

<style>
.text-muted {
  color: rgb(var(--color-neutral-600));
}
.dark .text-muted {
  color: rgb(var(--color-neutral-300));
}
.game-image-btn {
  transition: transform 0.2s, box-shadow 0.2s;
}
.game-image-btn:hover {
  transform: scale(1.03);
}
.game-name-btn {
  transition: color 0.2s;
}
.game-name-btn:hover {
  color: rgb(var(--color-primary-600));
}
.dark .game-name-btn:hover {
  color: rgb(var(--color-primary-400));
}
</style>

## Play Board Games in Gibraltar

We run regular board game events at **Unit 23a Casemates Vaults, Casemates Square**. Check the [events calendar](/events/) to see what's on and come along. New players are always welcome.

Browse the library below to see what we have, then join us at the next event to play. If you'd like to support us, you can also check out our [membership options](/memberships/) for discounts on events and free venue access.

<div class="page-container not-prose" id="board-game-library">
  <p id="library-stats" style="margin: 0 0 1rem; font-size: 0.95rem; color: rgb(var(--color-neutral-500));">Loading library...</p>
  <div style="display: flex; gap: 1rem; flex-wrap: wrap; align-items: center; margin-bottom: 2rem;">
    <input type="text" id="search-games" class="form-input" placeholder="Search games..." style="flex: 1; min-width: 250px; width: auto;" />
    <select id="sort-games" class="form-select" style="width: auto; cursor: pointer;">
      <option value="name-asc">Name (A-Z)</option>
      <option value="name-desc">Name (Z-A)</option>
      <option value="thumbs-desc">Most Popular</option>
      <option value="recent">Recently Added</option>
    </select>
  </div>
  <div id="loading-state" style="text-align: center; padding: 4rem 0;">
    <p class="text-muted">Loading board game library...</p>
  </div>
  <div id="error-state" style="display: none; text-align: center; padding: 4rem 0;">
    <p class="text-muted">Failed to load board game library. Please try again later.</p>
  </div>
  <div id="games-grid" style="display: none; flex-direction: column; gap: 1.5rem;"></div>
  <div id="no-results" style="display: none; text-align: center; padding: 4rem 0;">
    <p class="text-muted">No games found matching your search.</p>
  </div>
</div>

**Board games in Gibraltar: Dice Bastion hosts weekly board game events at Casemates Vaults.** Whether you're looking for a board game club in Gibraltar, a regular game night, or just a place to play, you're in the right place.

## Board Game Events in Gibraltar

Beyond our regular game nights, we host board game days and special events throughout the year. Everything is listed on our [events page](/events/).

Browse our board game library at Dice Bastion Gibraltar. Every game here is available to play at our weekly events. [See upcoming events](/events/).

<script src="/js/modal.js"></script>

<script>
(async function() {
  const gamesGrid = document.getElementById('games-grid');
  const loadingState = document.getElementById('loading-state');
  const errorState = document.getElementById('error-state');
  const noResults = document.getElementById('no-results');
  const searchInput = document.getElementById('search-games');
  const sortSelect = document.getElementById('sort-games');
  const libraryStats = document.getElementById('library-stats');

  const API_BASE = 'https://dicebastiongames-9ze9m.bunny.run/api/boardgames';

  let allGames = [];
  let filteredGames = [];

  async function loadBoardGames() {
    try {
      const response = await fetch(API_BASE);
      if (!response.ok) {
        throw new Error(`Failed to fetch: ${response.status}`);
      }

      const data = await response.json();

      // Map Bunny Database fields to frontend format.
      // Names and short descriptions come from regex-extracted XML and can
      // contain encoded entities, so decode them at the boundary.
      allGames = (data.games || []).map(game => ({
        id: game.id,
        name: decodeEntities(game.name),
        description: game.description,
        shortDescription: decodeEntities(game.short_description),
        imageUrl: game.image_url,
        thumbs: game.thumbs || 0,
        postdate: game.post_date
      }));

      filteredGames = [...allGames];

      // Update stats
      const lastUpdated = data.games[0]?.updated_at
        ? new Date(data.games[0].updated_at).toLocaleDateString()
        : new Date().toLocaleDateString();
      libraryStats.textContent = `${allGames.length} games • Last updated: ${lastUpdated}`;

      loadingState.style.display = 'none';
      renderGames();
    } catch (error) {
      console.error('Error loading board games:', error);
      loadingState.style.display = 'none';
      errorState.style.display = 'block';
    }
  }

  // Decode HTML/XML entities repeatedly until the text stabilises.
  // BGG double-encodes some characters (e.g. &amp;mdash;), so a single
  // pass leaves entities like &mdash; visible in the UI.
  function decodeEntities(text) {
    let result = String(text ?? '');
    for (let i = 0; i < 4; i++) {
      const ta = document.createElement('textarea');
      ta.innerHTML = result;
      const decoded = ta.value;
      if (decoded === result) break;
      result = decoded;
    }
    return result;
  }

  // Escape text for safe insertion into innerHTML templates.
  function escapeHtml(text) {
    return String(text ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // Strip raw HTML tags and BBCode, then decode entities.
  // Modal text is always inserted via textContent, so no HTML injection is possible.
  function cleanDescription(text) {
    if (!text) return '';
    const stripped = String(text)
      .replace(/<[^>]*>/g, '')
      .replace(/\[\/?[a-zA-Z]+[^\]]*\]/g, '');
    return decodeEntities(stripped).trim();
  }

  function openImageModal(imageUrl, gameName) {
    const modal = new Modal({
      title: gameName,
      size: 'lg',
      content: ''
    });
    modal.open();

    const img = document.createElement('img');
    img.src = imageUrl;
    img.alt = gameName;
    img.style.cssText = 'max-width: 100%; max-height: 70vh; width: auto; height: auto; display: block; margin: 0 auto; border-radius: 8px;';
    modal.getBody().appendChild(img);
  }

  async function openDescriptionModal(game) {
    const modal = new Modal({
      title: game.name,
      size: 'lg',
      content: '<p class="text-muted" style="text-align: center; padding: 2rem 0;">Loading description...</p>',
      footer: '<a href="/bookings/" class="btn btn-primary" style="width: 100%;">Book a table and play</a>'
    });
    modal.open();

    // Try the API first (serves cached descriptions, fetches from BGG on demand).
    // Fall back to local data if the endpoint is unreachable.
    let text = '';
    try {
      const res = await fetch(`${API_BASE}/${game.id}/description`);
      if (res.ok) {
        const data = await res.json();
        text = data.description || data.fallback || '';
      }
    } catch (err) {
      console.warn('Description endpoint unreachable, using local data:', err);
    }
    if (!text) {
      text = game.description || game.shortDescription || '';
    }

    const cleaned = cleanDescription(text);
    if (!cleaned) {
      modal.setContent('<p class="text-muted">No description available for this game yet.</p>');
      return;
    }

    // Scrollable description area; the footer button stays visible below it.
    modal.setContent('');
    const div = document.createElement('div');
    div.style.cssText = 'max-height: calc(90vh - 240px); overflow-y: auto; line-height: 1.7; white-space: pre-wrap; padding-right: 0.5rem;';
    div.textContent = cleaned;
    modal.getBody().appendChild(div);
  }

  function createGameCard(game) {
    const card = document.createElement('div');
    card.className = 'card';
    card.style.flexDirection = 'row';
    card.style.gap = '1.5rem';
    card.style.alignItems = 'flex-start';

    const imageUrl = game.imageUrl || '/img/default-boardgame.jpg';
    const bggUrl = `https://boardgamegeek.com/boardgame/${game.id}`;
    const displayDescription = game.shortDescription || '';
    const safeName = escapeHtml(game.name);

    card.innerHTML = `
      <button type="button" class="game-image-btn" data-image-url="${imageUrl}" data-game-name="${safeName}" title="View full image" style="flex-shrink: 0; width: 150px; height: 150px; background: rgb(var(--color-neutral-100)); border: none; border-radius: 8px; overflow: hidden; display: flex; align-items: center; justify-content: center; cursor: pointer; padding: 0;">
        <img
          src="${imageUrl}"
          alt="${safeName}"
          loading="lazy"
          style="width: 100%; height: 100%; object-fit: contain;"
          onerror="if(!this.dataset.retry){this.dataset.retry='1';this.src=this.src.replace('.png','.jpg')}else{this.src='/img/default-boardgame.jpg'}"
        />
      </button>
      <div style="flex: 1; display: flex; flex-direction: column; min-width: 0;">
        <h3 class="card-title" style="margin: 0 0 0.5rem;">
          <button type="button" class="game-name-btn" data-game-id="${game.id}" data-game-name="${safeName}" title="Read description" style="background: none; border: none; padding: 0; font: inherit; color: inherit; cursor: pointer; text-align: left;">${safeName}</button>
        </h3>
        ${displayDescription ? `
          <p class="text-muted" style="margin: 0.5rem 0; font-size: 0.9rem; line-height: 1.5;">
            ${escapeHtml(displayDescription)}
          </p>
        ` : ''}
        <div style="margin-top: auto; padding-top: 1rem; display: flex; align-items: center; gap: 1rem; flex-wrap: wrap;">
          ${game.thumbs > 0 ? `<span class="text-muted" style="font-size: 0.85rem;">${game.thumbs} thumbs</span>` : ''}
          <button
            type="button"
            class="read-more-modal-btn link"
            data-game-id="${game.id}"
            data-game-name="${safeName}"
            style="background: none; border: none; padding: 0; font: inherit; font-size: 0.85rem; font-weight: 600; cursor: pointer;"
          >
            Read more
          </button>
          <a
            href="${bggUrl}"
            target="_blank"
            rel="noopener noreferrer"
            class="btn btn-primary btn-sm"
            style="margin-left: auto;"
          >
            View on BGG
          </a>
        </div>
      </div>
    `;

    return card;
  }

  function renderGames() {
    gamesGrid.innerHTML = '';

    if (filteredGames.length === 0) {
      gamesGrid.style.display = 'none';
      noResults.style.display = 'block';
      return;
    }

    noResults.style.display = 'none';
    gamesGrid.style.display = 'flex';

    filteredGames.forEach(game => {
      gamesGrid.appendChild(createGameCard(game));
    });
  }

  function filterAndSort() {
    const searchTerm = searchInput.value.toLowerCase();
    const sortBy = sortSelect.value;

    // Filter - search in name, description, and body
    filteredGames = allGames.filter(game =>
      game.name.toLowerCase().includes(searchTerm) ||
      (game.description && game.description.toLowerCase().includes(searchTerm)) ||
      (game.body && game.body.toLowerCase().includes(searchTerm))
    );

    // Sort
    filteredGames.sort((a, b) => {
      switch(sortBy) {
        case 'name-desc':
          return b.name.localeCompare(a.name);
        case 'thumbs-desc':
          return (b.thumbs || 0) - (a.thumbs || 0);
        case 'recent':
          return new Date(b.postdate || 0) - new Date(a.postdate || 0);
        case 'name-asc':
        default:
          return a.name.localeCompare(b.name);
      }
    });

    renderGames();
  }

  // Event listeners
  searchInput.addEventListener('input', filterAndSort);
  sortSelect.addEventListener('change', filterAndSort);

  // Handle image and description modal triggers
  gamesGrid.addEventListener('click', (e) => {
    const imageBtn = e.target.closest('.game-image-btn');
    if (imageBtn) {
      openImageModal(imageBtn.dataset.imageUrl, imageBtn.dataset.gameName);
      return;
    }
    const descTrigger = e.target.closest('.game-name-btn, .read-more-modal-btn');
    if (descTrigger) {
      const game = allGames.find(g => String(g.id) === String(descTrigger.dataset.gameId));
      if (game) openDescriptionModal(game);
    }
  });

  // Load games on page load
  loadBoardGames();
})();
</script>
