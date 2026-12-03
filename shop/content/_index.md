---
title: "Dice Bastion Shop - Gibraltar board games, trading cards and accessories"
description: "Shop board games, Magic: The Gathering (MTG), trading cards, and accessories in Gibraltar."
---

<link rel="stylesheet" href="/lib/splide/splide.min.css">
<link rel="stylesheet" href="/css/shop.css">
<div id="shop-app">
  <!-- Featured products/categories (no heading; managed in admin Products tab) -->
  <div id="featured-grid" class="product-grid featured-grid" hidden></div>

  <div class="shop-header">
    <h1>Welcome to the Dice Bastion Shop</h1>
    <p>Browse our collection in Gibraltar: board games, <strong>Magic: The Gathering</strong> (MTG), trading cards, miniatures, dice, and gaming accessories. Singles from our card collection are on the <a href="/cards/">cards page</a>.</p>
  </div>

  <!-- Search Bar -->
  <div class="search-container">
    <div class="search-input-wrapper">
      <label for="search-input" class="visually-hidden">Search products</label>
      <input type="text" id="search-input" placeholder="Search products by name or keyword..."
             class="search-input" autocomplete="off" enterkeyhint="search">
    </div>
  </div>

  <div id="category-filter" class="category-filter">
    <a href="/" class="category-btn active" data-category="">All Products</a>
  </div>
  <nav id="seo-category-links" class="seo-crawl-links" aria-label="Shop categories"></nav>
  <div id="shop-category-intro" class="shop-category-intro" hidden></div>

  <div class="shop-results-toolbar">
    <p id="shop-results-count" class="shop-results-count" aria-live="polite"></p>
  </div>

  <div id="product-grid" class="product-grid">
    <div class="loading">Loading products...</div>
  </div>
  <div id="shop-load-more" class="shop-load-more" hidden>
    <div id="shop-scroll-sentinel" class="shop-scroll-sentinel" aria-hidden="true"></div>
    <p id="shop-load-status" class="shop-load-status"></p>
    <button type="button" id="shop-load-more-btn" class="shop-load-more-btn">Load more products</button>
  </div>
</div>

<div id="cart-toast" class="cart-toast" role="status" aria-live="polite" aria-hidden="true"></div>

<!-- Product Detail Modal -->
<div id="product-modal" class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-product-title" hidden>
<div class="modal-content">
<button type="button" class="modal-close" id="modal-close-btn" aria-label="Close product details">&times;</button>
<div id="modal-body"></div>
</div>
</div>

<script src="/js/shopCategories.js"></script>
<script src="/lib/splide/splide.min.js"></script>
<script>window.SHOP_PAGE_MODE = 'shop';</script>
<script src="/js/shopApp.js"></script>
