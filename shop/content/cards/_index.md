---
title: "Cards for sale - Dice Bastion"
description: "Magic: The Gathering singles from the Dice Bastion collection, listed for sale. Search the catalogue by card name or set and add cards to your cart."
url: "/cards/"
---

<link rel="stylesheet" href="/css/shop.css">
<div id="shop-app">
  <div class="shop-header">
    <h1>Cards for sale</h1>
    <p>Magic: The Gathering singles from the Dice Bastion collection. Search by card name or set, filter by set, and add cards to your cart — they check out together with everything else in the <a href="/">shop</a>.</p>
  </div>

  <!-- Search Bar (same search as the shop homepage) -->
  <div class="search-container">
    <div class="search-input-wrapper">
      <label for="search-input" class="visually-hidden">Search cards</label>
      <input type="text" id="search-input" placeholder="Search cards by name, set, or keyword..."
             class="search-input" autocomplete="off" enterkeyhint="search">
    </div>
  </div>

  <div id="category-filter" class="category-filter">
    <a href="/cards/" class="category-btn active" data-category="">All Cards</a>
  </div>
  <nav id="seo-category-links" class="seo-crawl-links" aria-label="Card sets"></nav>
  <div id="shop-category-intro" class="shop-category-intro" hidden></div>

  <div class="shop-results-toolbar">
    <p id="shop-results-count" class="shop-results-count" aria-live="polite"></p>
  </div>

  <div id="product-grid" class="product-grid">
    <div class="loading">Loading cards...</div>
  </div>
  <div id="shop-load-more" class="shop-load-more" hidden>
    <div id="shop-scroll-sentinel" class="shop-scroll-sentinel" aria-hidden="true"></div>
    <p id="shop-load-status" class="shop-load-status"></p>
    <button type="button" id="shop-load-more-btn" class="shop-load-more-btn">Load more cards</button>
  </div>
</div>

<div id="cart-toast" class="cart-toast" role="status" aria-live="polite" aria-hidden="true"></div>

<!-- Product Detail Modal -->
<div id="product-modal" class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-product-title" hidden>
<div class="modal-content">
<button type="button" class="modal-close" id="modal-close-btn" aria-label="Close card details">&times;</button>
<div id="modal-body"></div>
</div>
</div>

<script src="/js/shopCategories.js"></script>
<script>window.SHOP_PAGE_MODE = 'cards';</script>
<script src="/js/shopApp.js"></script>
