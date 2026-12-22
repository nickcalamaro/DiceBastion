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

**Board games in Gibraltar: Dice Bastion hosts weekly board game events at Casemates Vaults.** Whether you're looking for a board game club in Gibraltar, a regular game night, or just a place to play, you're in the right place.

## Play Board Games in Gibraltar

We run regular board game events at **Unit 23a Casemates Vaults, Casemates Square**. Check the [events calendar](/events/) to see what's on and come along. New players are always welcome.

Browse the library below to see what we have, then join us at the next event to play. If you'd like to support us, you can also check out our [membership options](/memberships/) for discounts on events and free venue access.

## Board Game Events in Gibraltar

Beyond our regular game nights, we host board game days and special events throughout the year. Everything is listed on our [events page](/events/).

<style>
.text-muted {
  color: rgb(var(--color-neutral-600));
}
.dark .text-muted {
  color: rgb(var(--color-neutral-300));
}
</style>

<div id="board-game-library" style="max-width: 1200px; margin: 2rem auto; padding: 0 1rem;">
    <p id="library-description" class="text-muted" style="font-size: 1.1rem; max-width: 800px; margin: 0 auto;">
      Browse our board game library at Dice Bastion Gibraltar. Every game here is available to play at our weekly events. <a href="/events/" class="link">See upcoming events</a>.
    </p>
    <p id="library-stats" style="margin-top: 1rem; font-size: 0.95rem; color: rgb(var(--color-neutral-500));">
      Loading library...
    </p>
  </div>

  <!-- Search and Filter -->
  <div style="margin-bottom: 2rem;">
    <div style="display: flex; gap: 1rem; flex-wrap: wrap; align-items: center;">
      <input 
        type="text" 
        id="search-games" 
        placeholder="Search games..."
        style="flex: 1; min-width: 250px; padding: 0.75rem 1rem; border: 1px solid rgb(var(--color-neutral-300)); border-radius: 8px; font-size: 1rem;"
      />
      <select 
        id="sort-games"
        style="padding: 0.75rem 1rem; border: 1px solid rgb(var(--color-neutral-300)); border-radius: 8px; font-size: 1rem; cursor: pointer;"
      >
        <option value="name-asc">Name (A-Z)</option>
        <option value="name-desc">Name (Z-A)</option>
        <option value="thumbs-desc">Most Popular</option>
        <option value="recent">Recently Added</option>
      </select>
    </div>
  </div>

  <!-- Loading State -->
  <div id="loading-state" style="text-align: center; padding: 4rem 0;">
    <div style="font-size: 3rem; margin-bottom: 1rem;">⏳</div>
    <p class="text-muted">Loading board game library...</p>
  </div>

  <!-- Error State -->
  <div id="error-state" style="display: none; text-align: center; padding: 4rem 0;">
    <div style="font-size: 3rem; margin-bottom: 1rem;">⚠️</div>
    <p class="text-muted">Failed to load board game library. Please try again later.</p>
  </div>

  <!-- Games Grid -->
  <div id="games-grid" style="display: none; display: flex; flex-direction: column; gap: 1.5rem;">
    <!-- Games will be populated here -->
  </div>

  <!-- No Results -->
  <div id="no-results" style="display: none; text-align: center; padding: 4rem 0;">
    <div style="font-size: 3rem; margin-bottom: 1rem;">🔍</div>
    <p class="text-muted">No games found matching your search.</p>
  </div>
</div>

<script src="/js/modal.js"></script>

<script>
(async function() {
  const gamesGrid = document.getElementById('games-grid');
  const loadingState = document.getElementById('loading-state');
  const errorState = document.getElementById('error-state');
  const noResults = document.getElementById('no-results');
  const searchInput = document.getElementById('search-games');
  const sortSelect = document.getElementById('sort-games');
  const libraryDescription = document.getElementById('library-description');
  const libraryStats = document.getElementById('library-stats');

  let allGames = [];
  let filteredGames = [];

  async function loadBoardGames() {
    try {
      // Fetch from Bunny Edge Script API
      const apiUrl = 'https://dicebastiongames-9ze9m.bunny.run/api/boardgames';
      
      const response = await fetch(apiUrl);
      if (!response.ok) {
        throw new Error(`Failed to fetch: ${response.status}`);
      }
      
      const data = await response.json();
      
      // Map Bunny Database fields to frontend format
      allGames = (data.games || []).map(game => ({
        id: game.id,
        name: game.name,
        description: game.description,
        shortDescription: game.short_description,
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

  function createGameCard(game) {
    const card = document.createElement('div');
    card.className = 'card';
    card.style.display = 'flex';
    card.style.gap = '1.5rem';
    card.style.alignItems = 'start';
    
    const imageUrl = game.imageUrl || '/img/default-boardgame.jpg';
    
    const bggUrl = `https://boardgamegeek.com/boardgame/${game.id}`;
    
    // Use shortDescription from geeklist body (text in curly braces)
    const displayDescription = game.shortDescription || '';
    
    // Strip HTML tags and BBCode from full description for modal
    const cleanFullDescription = game.description 
      ? game.description
          .replace(/<[^>]*>/g, '') // Remove HTML tags
          .replace(/\[b\]|\[\/b\]/gi, '') // Remove [b] and [/b]
          .replace(/\[i\]|\[\/i\]/gi, '') // Remove [i] and [/i]
          .replace(/\[u\]|\[\/u\]/gi, '') // Remove [u] and [/u]
          .replace(/\[color=[^\]]+\]|\[\/color\]/gi, '') // Remove [color=...] and [/color]
          .replace(/\[size=[^\]]+\]|\[\/size\]/gi, '') // Remove [size=...] and [/size]
          .replace(/\[url=[^\]]+\]|\[\/url\]/gi, '') // Remove [url=...] and [/url]
          .replace(/\[img\]|\[\/img\]/gi, '') // Remove [img] and [/img]
          .replace(/&[^;]+;/g, ' ') // Remove HTML entities
          .trim() 
      : '';
    
    card.innerHTML = `
      <div style="flex-shrink: 0; width: 150px; height: 150px; background: rgb(var(--color-neutral-100)); border-radius: 8px; overflow: hidden; display: flex; align-items: center; justify-content: center;">
        <img 
          src="${imageUrl}" 
          alt="${game.name}"
          loading="lazy"
          style="width: 100%; height: 100%; object-fit: contain;"
          onerror="if(!this.dataset.retry){this.dataset.retry='1';this.src=this.src.replace('.png','.jpg')}else{this.src='/img/default-boardgame.jpg'}"
        />
      </div>
      <div style="flex: 1; display: flex; flex-direction: column;">
        <h3 class="card-header" style="margin: 0 0 0.5rem 0;">
          ${game.name}
        </h3>
        ${displayDescription ? `
          <p class="text-muted" style="margin: 0.5rem 0; font-size: 0.9rem; line-height: 1.5;">
            ${displayDescription}
          </p>
        ` : ''}
        <div style="margin-top: auto; padding-top: 1rem; display: flex; align-items: center; gap: 1rem; flex-wrap: wrap;">
          ${game.thumbs > 0 ? `<span class="text-muted" style="font-size: 0.85rem;">👍 ${game.thumbs}</span>` : ''}
          ${cleanFullDescription ? `
            <button 
              class="read-more-modal-btn" 
              style="background: none; border: none; color: rgb(var(--color-primary-600)); font-size: 0.85rem; font-weight: 600; cursor: pointer; padding: 0.25rem 0; text-decoration: underline;"
              data-game-id="${game.id}"
              data-game-name="${game.name.replace(/"/g, '&quot;')}"
              data-full-description="${cleanFullDescription.replace(/"/g, '&quot;')}"
            >
              Read more
            </button>
          ` : ''}
          <a 
            href="${bggUrl}" 
            target="_blank" 
            rel="noopener noreferrer"
            style="display: inline-block; padding: 0.5rem 1rem; background: rgb(var(--color-primary-600)); color: white; border-radius: 6px; text-decoration: none; font-size: 0.875rem; font-weight: 600; transition: background 0.2s; margin-left: auto;"
            onmouseover="this.style.background='rgb(var(--color-primary-700))'"
            onmouseout="this.style.background='rgb(var(--color-primary-600))'"
          >
            View on BGG →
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
    gamesGrid.style.display = 'grid';
    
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
  
  // Handle read more modal button clicks
  gamesGrid.addEventListener('click', (e) => {
    if (e.target.classList.contains('read-more-modal-btn')) {
      const button = e.target;
      const gameName = button.getAttribute('data-game-name');
      const fullDescription = button.getAttribute('data-full-description');
      
      const modal = new Modal({
        title: gameName,
        content: `<p style="line-height: 1.6; color: rgb(var(--color-neutral-700)); white-space: pre-wrap;">${fullDescription}</p>`,
        size: 'lg'
      });
      modal.open();
    }
  });

  // Load games on page load
  loadBoardGames();
})();
</script>
