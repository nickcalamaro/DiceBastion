---
title: "Admin Dashboard"
layout: "single"
showHero: false
showDate: false
---

<!-- Shared Utilities -->
<script src="/js/utils.js?v=20261031c"></script>
<script src="/js/modal.js"></script>
<script src="/js/shopCategories.js"></script>
<script src="/js/shopCategoryPicker.js?v=20261031c"></script>
<script src="/js/shopImportLinePayload.js?v=20261101a"></script>
<script src="/js/productCsvImport.js?v=20260831a"></script>
<script src="/js/shopCategoryAdmin.js?v=20260817b"></script>
<script src="/js/shopProductAdmin.js?v=20261002a"></script>
<script src="/js/shopFeaturedAdmin.js?v=20261125a"></script>
<script src="/js/shopPosAdmin.js?v=20261205a"></script>
<script src="/js/eventPosAdmin.js?v=20261109a"></script>
<script src="/js/shopFinanceAdmin.js?v=20261201c"></script>
<script src="/js/shopInvoiceImportAdmin.js?v=20261111e"></script>
<script src="/js/shopPreInvoiceAdmin.js?v=20261127a"></script>
<script src="/js/buybackAdmin.js?v=20261205a"></script>
<script src="/js/cardListingsAdmin.js?v=20261205a"></script>
<script src="/js/richTextEditor.js"></script>

<!-- Cropper.js for image cropping -->
<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/cropperjs/1.6.1/cropper.min.css">
<script src="https://cdnjs.cloudflare.com/ajax/libs/cropperjs/1.6.1/cropper.min.js"></script>

<style>
/* Admin Dashboard - Minimal Custom Styles */
/* Inherits from forms.css, only unique admin components */

.admin-container { max-width: 450px; margin: 5rem auto; padding: 0 1rem; }
.admin-wide-container { max-width: 600px; margin: 5rem auto; padding: 0 1rem; }
.admin-grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; min-width: 0; }
.admin-grid-3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 1rem; min-width: 0; }
.admin-grid-2 > *, .admin-grid-3 > * { min-width: 0; }
.admin-flex { display: flex; gap: 1rem; min-width: 0; }
.admin-flex-center { display: flex; gap: 1rem; justify-content: center; flex-wrap: wrap; }
.admin-flex-between { display: flex; justify-content: space-between; align-items: center; }
.admin-text-center { text-align: center; }
.admin-text-small { color: rgb(var(--color-neutral-500)); font-size: 0.875rem; }
.dark .admin-text-small { color: rgb(var(--color-neutral-400)); }
.admin-mb-1 { margin-bottom: 1rem; }
.admin-mb-2 { margin-bottom: 2rem; }
.admin-mt-0 { margin-top: 0; }
.admin-m-0 { margin: 0; }
.admin-icon-lg { font-size: 3rem; margin-bottom: 1rem; }

/* Rich Text Editor */
.admin-editor { border: 1px solid rgb(var(--color-neutral-300)); border-radius: 6px; min-height: 200px; background: white; }
.dark .admin-editor { background: rgb(var(--color-neutral-800)); border-color: rgb(var(--color-neutral-600)); }
.admin-editor-toolbar { border-bottom: 1px solid rgb(var(--color-neutral-200)); padding: 0.5rem; background: rgb(var(--color-neutral-50)); display: flex; gap: 0.5rem; flex-wrap: wrap; }
.dark .admin-editor-toolbar { background: rgb(var(--color-neutral-900)); border-bottom-color: rgb(var(--color-neutral-700)); }
.admin-editor-btn { padding: 0.5rem; border: 1px solid rgb(var(--color-neutral-300)); background: white; border-radius: 4px; cursor: pointer; transition: background-color 0.2s; }
.dark .admin-editor-btn { background: rgb(var(--color-neutral-800)); border-color: rgb(var(--color-neutral-600)); color: rgb(var(--color-neutral-200)); }
.admin-editor-btn:hover { background: rgb(var(--color-neutral-100)); }
.dark .admin-editor-btn:hover { background: rgb(var(--color-neutral-700)); }
.admin-editor-content { padding: 1rem; min-height: 150px; outline: none; font-family: inherit; color: rgb(var(--color-neutral-900)); }
.dark .admin-editor-content { color: rgb(var(--color-neutral-100)); }

/* Tabs */
.admin-tab-bar { border-bottom: 2px solid rgb(var(--color-neutral-200)); margin-bottom: 2rem; }
.dark .admin-tab-bar { border-bottom-color: rgb(var(--color-neutral-700)); }
.admin-tab-btn { padding: 1rem 2rem; background: none; border: none; border-bottom: 3px solid transparent; cursor: pointer; font-weight: 600; color: rgb(var(--color-neutral-600)); transition: color 0.2s, border-color 0.2s; }
.dark .admin-tab-btn { color: rgb(var(--color-neutral-400)); }
.admin-tab-btn:hover { color: rgb(var(--color-neutral-800)); }
.dark .admin-tab-btn:hover { color: rgb(var(--color-neutral-200)); }
.admin-tab-btn.active { border-bottom-color: rgb(var(--color-primary-600)); color: rgb(var(--color-primary-600)); }
.dark .admin-tab-btn.active { border-bottom-color: rgb(var(--color-primary-400)); color: rgb(var(--color-primary-400)); }
.pos-mode-btn.active { background: rgb(var(--color-primary-600)); border-color: rgb(var(--color-primary-600)); color: #fff; }
.dark .pos-mode-btn.active { background: rgb(var(--color-primary-500)); border-color: rgb(var(--color-primary-500)); color: #fff; }
.card-drop-zone { border: 2px dashed rgb(var(--color-neutral-300)); border-radius: 8px; padding: 2rem; text-align: center; cursor: pointer; color: rgb(var(--color-neutral-600)); transition: border-color 0.2s, background-color 0.2s; }
.dark .card-drop-zone { border-color: rgb(var(--color-neutral-600)); }
.card-drop-zone:hover, .card-drop-zone.card-drop-active { border-color: rgb(var(--color-primary-600)); background: rgba(var(--color-primary-50), 0.5); }
.dark .card-drop-zone:hover, .dark .card-drop-zone.card-drop-active { border-color: rgb(var(--color-primary-400)); }

.activity-type-filter-solo { cursor: pointer; }
.activity-type-filter-solo:hover,
.activity-type-filter-solo:focus { color: rgb(var(--color-primary-600)); text-decoration: underline; text-underline-offset: 2px; outline: none; }

/* Deep-link section headings (e.g. /admin#bookings-upcoming) */
.admin-section-heading { scroll-margin-top: 5rem; margin: 0 0 1rem 0; font-size: 1.125rem; display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; }
.admin-section-heading .admin-permalink { font-size: 0.75rem; font-weight: 500; color: rgb(var(--color-neutral-400)); text-decoration: none; opacity: 0.65; }
.admin-section-heading .admin-permalink:hover { opacity: 1; text-decoration: underline; color: rgb(var(--color-primary-600)); }
.admin-jump-links { display: flex; flex-wrap: wrap; gap: 0.35rem 1rem; margin-bottom: 1.25rem; padding: 0.65rem 1rem; background: rgb(var(--color-neutral-50)); border: 1px solid rgb(var(--color-neutral-200)); border-radius: 8px; font-size: 0.875rem; }
.dark .admin-jump-links { background: rgb(var(--color-neutral-900)); border-color: rgb(var(--color-neutral-700)); }
.admin-jump-links a { color: rgb(var(--color-primary-600)); text-decoration: none; }
.admin-jump-links a:hover { text-decoration: underline; }
/* Schedule greens/reds — Blowfish scheme has no --color-success/danger tokens */
#bookings-tab {
  --sch-green-50: 240, 253, 244;
  --sch-green-100: 220, 252, 231;
  --sch-green-200: 167, 243, 208;
  --sch-green-300: 110, 231, 183;
  --sch-green-500: 16, 185, 129;
  --sch-green-600: 5, 150, 105;
  --sch-green-700: 4, 120, 87;
  --sch-green-800: 6, 95, 70;
  --sch-green-900: 6, 78, 59;
  --sch-red-50: 254, 242, 242;
  --sch-red-100: 254, 226, 226;
  --sch-red-200: 254, 202, 202;
  --sch-red-300: 252, 165, 165;
  --sch-red-500: 239, 68, 68;
  --sch-red-600: 220, 38, 38;
  --sch-red-700: 185, 28, 28;
  --sch-red-800: 153, 27, 27;
  --sch-red-900: 127, 29, 29;
}
.admin-schedule-legend { display: flex; flex-wrap: wrap; gap: 0.5rem 1rem; margin: 0 0 1rem 0; padding: 0; list-style: none; }
.admin-schedule-legend li { display: flex; align-items: center; gap: 0.4rem; font-size: 0.75rem; font-weight: 600; color: rgb(var(--color-neutral-600)); }
.dark .admin-schedule-legend li { color: rgb(var(--color-neutral-400)); }
.admin-schedule-legend-swatch { width: 0.65rem; height: 0.65rem; border-radius: 2px; flex-shrink: 0; }
.admin-schedule-legend-swatch--event { background: rgb(var(--sch-green-500)); }
.admin-schedule-legend-swatch--booking { background: rgb(var(--color-primary-500)); }
.admin-schedule-legend-swatch--block { background: rgb(var(--sch-red-500)); }
.admin-schedule-month { display: flex; align-items: center; gap: 0.85rem; margin: 1.35rem 0 0.65rem; }
.admin-schedule-month:first-child { margin-top: 0; }
.admin-schedule-month-label { font-size: 0.9375rem; font-weight: 700; color: rgb(var(--color-neutral-800)); white-space: nowrap; letter-spacing: -0.01em; }
.dark .admin-schedule-month-label { color: rgb(var(--color-neutral-100)); }
.admin-schedule-month-line { flex: 1; height: 1px; background: rgb(var(--color-neutral-200)); }
.dark .admin-schedule-month-line { background: rgb(var(--color-neutral-700)); }
.admin-schedule-list { display: flex; flex-direction: column; gap: 0.5rem; }
.admin-schedule-row {
  display: grid;
  grid-template-columns: 76px 1fr auto;
  gap: 1rem;
  align-items: start;
  padding: 0.85rem 1rem;
  border: 1px solid rgb(var(--color-neutral-200));
  border-radius: 10px;
  background: rgb(var(--color-neutral-50));
  border-left-width: 4px;
}
.dark .admin-schedule-row { background: rgb(var(--color-neutral-900)); border-color: rgb(var(--color-neutral-700)); }
.admin-schedule-row--event { border-left-color: rgb(var(--sch-green-500)); }
.dark .admin-schedule-row--event { border-left-color: rgb(var(--sch-green-500)); }
.admin-schedule-row--booking { border-left-color: rgb(var(--color-primary-500)); }
.dark .admin-schedule-row--booking { border-left-color: rgb(var(--color-primary-500)); }
.admin-schedule-row--block { border-left-color: rgb(var(--sch-red-500)); }
.dark .admin-schedule-row--block { border-left-color: rgb(var(--sch-red-500)); }
.admin-schedule-date-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 76px;
  padding: 0.4rem 0.35rem;
  border-radius: 8px;
  background: rgb(var(--color-neutral));
  border: 1px solid rgb(var(--color-neutral-200));
  line-height: 1.15;
}
.dark .admin-schedule-date-box { background: rgb(var(--color-neutral-800)); border-color: rgb(var(--color-neutral-600)); }
.admin-schedule-date-dow { font-size: 0.6875rem; font-weight: 600; text-transform: uppercase; color: rgb(var(--color-neutral-500)); margin-bottom: 0.15rem; }
.admin-schedule-date-day { font-size: 1.625rem; font-weight: 700; color: rgb(var(--color-neutral-800)); }
.dark .admin-schedule-date-day { color: rgb(var(--color-neutral-100)); }
.admin-schedule-date-month { font-size: 0.75rem; font-weight: 600; color: rgb(var(--color-neutral-600)); margin-top: 0.1rem; }
.dark .admin-schedule-date-month { color: rgb(var(--color-neutral-400)); }
.admin-schedule-body-title { font-weight: 600; font-size: 1rem; margin: 0 0 0.25rem 0; color: rgb(var(--color-neutral-900)); }
.dark .admin-schedule-body-title { color: rgb(var(--color-neutral-100)); }
.admin-schedule-body-subtitle { font-size: 0.8125rem; font-weight: 400; color: rgb(var(--color-neutral-600)); line-height: 1.4; margin: -0.1rem 0 0.35rem 0; }
.dark .admin-schedule-body-subtitle { color: rgb(var(--color-neutral-400)); }
.admin-schedule-body-meta { font-size: 0.8125rem; color: rgb(var(--color-neutral-600)); line-height: 1.45; margin: 0; }
.dark .admin-schedule-body-meta { color: rgb(var(--color-neutral-400)); }
.admin-schedule-badge { display: inline-block; font-size: 0.6875rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.03em; padding: 0.15rem 0.45rem; border-radius: 4px; margin-right: 0.35rem; vertical-align: middle; }
.admin-schedule-badge--event { background: rgb(var(--sch-green-50)); color: rgb(var(--sch-green-700)); }
.dark .admin-schedule-badge--event { background: rgba(var(--sch-green-900), 0.25); color: rgb(var(--sch-green-300)); }
.admin-schedule-badge--booking { background: rgb(var(--color-primary-50)); color: rgb(var(--color-primary-700)); }
.dark .admin-schedule-badge--booking { background: rgba(var(--color-primary-900), 0.25); color: rgb(var(--color-primary-300)); }
.admin-schedule-badge--block { background: rgb(var(--sch-red-50)); color: rgb(var(--sch-red-700)); }
.dark .admin-schedule-badge--block { background: rgba(var(--sch-red-900), 0.25); color: rgb(var(--sch-red-300)); }
.admin-schedule-actions { display: flex; flex-direction: column; gap: 0.35rem; align-items: flex-end; }
@media (max-width: 640px) {
  .admin-schedule-row { grid-template-columns: 64px 1fr; }
  .admin-schedule-actions { grid-column: 1 / -1; flex-direction: row; justify-content: flex-end; }
}

/* Info/category containers */
.admin-info-box { background: rgb(var(--color-neutral-100)); padding: 1.5rem; border-radius: 8px; margin-bottom: 1.5rem; }
.dark .admin-info-box { background: rgb(var(--color-neutral-900)); }
.admin-category-container { display: flex; flex-wrap: wrap; gap: 0.5rem; min-height: 2rem; padding: 0.5rem; border: 1px solid rgb(var(--color-neutral-200)); border-radius: 6px; background: rgb(var(--color-neutral-50)); overflow: hidden; }
.admin-category-container > span { max-width: 100%; overflow-wrap: anywhere; }
.dark .admin-category-container { background: rgb(var(--color-neutral-900)); border-color: rgb(var(--color-neutral-700)); }
.admin-category-combobox { position: relative; min-width: 0; }
.admin-category-combobox-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0.5rem; align-items: stretch; }
.admin-category-suggest { position: absolute; left: 0; right: 0; top: calc(100% + 0.25rem); z-index: 30; max-height: 16rem; overflow-x: hidden; overflow-y: auto; margin: 0; padding: 0.25rem 0; list-style: none; background: #fff; border: 1px solid rgb(var(--color-neutral-300)); border-radius: 6px; box-shadow: 0 8px 24px rgba(0,0,0,0.12); }
.dark .admin-category-suggest { background: rgb(var(--color-neutral-800)); border-color: rgb(var(--color-neutral-600)); }
.admin-category-suggest[hidden] { display: none; }
.admin-category-suggest-item, .admin-category-suggest-empty { display: block; width: 100%; text-align: left; padding: 0.5rem 0.75rem; border: none; background: none; color: rgb(var(--color-neutral-800)); font: inherit; cursor: pointer; overflow-wrap: anywhere; }
.dark .admin-category-suggest-item, .dark .admin-category-suggest-empty { color: rgb(var(--color-neutral-100)); }
.admin-category-suggest-empty { cursor: default; color: rgb(var(--color-neutral-500)); }
.admin-category-suggest-item:hover, .admin-category-suggest-item.is-active { background: rgb(var(--color-primary-50)); color: rgb(var(--color-primary-800)); }
.dark .admin-category-suggest-item:hover, .dark .admin-category-suggest-item.is-active { background: rgba(var(--color-primary-900), 0.35); color: rgb(var(--color-primary-200)); }
.admin-category-suggest-create { font-weight: 600; }
.admin-category-suggest-recent { font-weight: 600; }
#shop-category-select { max-width: 100%; }

/* Item cards (extends forms.css .card) */
.item-card { background: rgb(var(--color-neutral)); border: 1px solid rgb(var(--color-neutral-200)); border-radius: 8px; padding: 1.5rem; margin-bottom: 1rem; }
.dark .item-card { background: rgb(var(--color-neutral-800)); border-color: rgb(var(--color-neutral-700)); }
.item-card h3 { margin-top: 0; margin-bottom: 0.5rem; color: rgb(var(--color-neutral-900)); }
.dark .item-card h3 { color: rgb(var(--color-neutral-100)); }
.item-actions { display: flex; gap: 0.5rem; margin-top: 1rem; }
.shop-featured-preview { width: 120px; height: 80px; object-fit: contain; border-radius: 6px; background: rgb(var(--color-neutral-100)); border: 1px solid rgb(var(--color-neutral-200)); }
.dark .shop-featured-preview { background: rgb(var(--color-neutral-900)); border-color: rgb(var(--color-neutral-700)); }

/* Recurring fields container */
.recurring-container { padding: 1rem; background: rgb(var(--color-neutral-50)); border-radius: 6px; border: 1px solid rgb(var(--color-neutral-200)); }
.dark .recurring-container { background: rgb(var(--color-neutral-900)); border-color: rgb(var(--color-neutral-700)); }

/* Collapsible SEO section */
.seo-toggle-btn { display: flex; align-items: center; gap: 0.5rem; background: none; border: 1px solid rgb(var(--color-neutral-200)); border-radius: 6px; padding: 0.625rem 1rem; cursor: pointer; font-weight: 600; font-size: 0.875rem; color: rgb(var(--color-neutral-600)); width: 100%; transition: all 0.2s; }
.dark .seo-toggle-btn { border-color: rgb(var(--color-neutral-700)); color: rgb(var(--color-neutral-400)); }
.seo-toggle-btn:hover { background: rgb(var(--color-neutral-50)); color: rgb(var(--color-neutral-800)); }
.dark .seo-toggle-btn:hover { background: rgb(var(--color-neutral-900)); color: rgb(var(--color-neutral-200)); }
.seo-toggle-btn .seo-chevron { transition: transform 0.2s; font-size: 0.75rem; }
.seo-toggle-btn.is-open .seo-chevron { transform: rotate(90deg); }
.seo-section-body { display: none; padding: 1rem; margin-top: 0.5rem; background: rgb(var(--color-neutral-50)); border-radius: 6px; border: 1px solid rgb(var(--color-neutral-200)); }
.dark .seo-section-body { background: rgb(var(--color-neutral-900)); border-color: rgb(var(--color-neutral-700)); }
.seo-section-body.is-open { display: block; }
.seo-info-banner { display: flex; gap: 0.5rem; padding: 0.625rem 0.75rem; background: rgb(var(--color-primary-50)); border: 1px solid rgb(var(--color-primary-200)); border-radius: 6px; margin-bottom: 1rem; font-size: 0.813rem; color: rgb(var(--color-primary-700)); line-height: 1.4; }
.dark .seo-info-banner { background: rgba(var(--color-primary-900), 0.2); border-color: rgba(var(--color-primary-700), 0.4); color: rgb(var(--color-primary-300)); }
.seo-tooltip-trigger { display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; border-radius: 50%; background: rgb(var(--color-neutral-200)); color: rgb(var(--color-neutral-600)); font-size: 0.7rem; font-weight: 700; cursor: help; position: relative; flex-shrink: 0; }
.dark .seo-tooltip-trigger { background: rgb(var(--color-neutral-700)); color: rgb(var(--color-neutral-300)); }
.seo-tooltip-trigger .seo-tooltip { display: none; position: absolute; bottom: calc(100% + 8px); left: 50%; transform: translateX(-50%); width: 280px; padding: 0.75rem; background: rgb(var(--color-neutral-900)); color: rgb(var(--color-neutral-100)); border-radius: 8px; font-size: 0.78rem; font-weight: 400; line-height: 1.5; box-shadow: 0 4px 16px rgba(0,0,0,0.25); z-index: 100; text-align: left; }
.seo-tooltip-trigger:hover .seo-tooltip, .seo-tooltip-trigger:focus .seo-tooltip { display: block; }
.seo-tooltip::after { content: ''; position: absolute; top: 100%; left: 50%; transform: translateX(-50%); border: 6px solid transparent; border-top-color: rgb(var(--color-neutral-900)); }

/* Stat cards */
.stat-card { border-radius: 12px; padding: 1.5rem; color: white; }
.stat-card-label { font-size: 0.875rem; opacity: 0.9; margin-bottom: 0.5rem; }
.stat-card-value { font-size: 2rem; font-weight: 700; }

/* Table container */
.table-wrapper { background: rgb(var(--color-neutral)); border: 1px solid rgb(var(--color-neutral-200)); border-radius: 12px; overflow: hidden; }
.dark .table-wrapper { background: rgb(var(--color-neutral-800)); border-color: rgb(var(--color-neutral-700)); }
.table-wrapper table { width: 100%; border-collapse: collapse; }
.table-wrapper thead { background: rgb(var(--color-neutral-100)); }
.dark .table-wrapper thead { background: rgb(var(--color-neutral-900)); }
.table-wrapper th { padding: 1rem; text-align: left; font-weight: 600; border-bottom: 1px solid rgb(var(--color-neutral-200)); color: rgb(var(--color-neutral-900)); }
.dark .table-wrapper th { border-bottom-color: rgb(var(--color-neutral-700)); color: rgb(var(--color-neutral-100)); }
.table-wrapper td { padding: 1rem; border-bottom: 1px solid rgb(var(--color-neutral-100)); color: rgb(var(--color-neutral-900)); }
.dark .table-wrapper td { border-bottom-color: rgb(var(--color-neutral-800)); color: rgb(var(--color-neutral-100)); }

/* Image cropper */
.image-preview { max-width: 200px; max-height: 200px; border-radius: 6px; margin-top: 0.5rem; }
.product-gallery-admin-list { display: flex; flex-direction: column; gap: 0.75rem; margin-top: 0.75rem; }
.product-gallery-admin-item { display: flex; gap: 0.75rem; align-items: center; }
.product-gallery-admin-item img { width: 96px; height: 64px; object-fit: contain; background: rgb(var(--color-neutral-100)); border-radius: 6px; margin: 0; }
.product-gallery-admin-actions { display: flex; flex-wrap: wrap; gap: 0.4rem; }
.product-gallery-admin-actions .btn { padding: 0.35rem 0.7rem; font-size: 0.85rem; }
/* Event export previews: fixed frame + cover so card/hero match how they render on site */
.event-export-thumb { margin-top: 0.5rem; border-radius: 6px; overflow: hidden; background: rgb(var(--color-neutral-200)); }
.dark .event-export-thumb { background: rgb(var(--color-neutral-700)); }
.event-export-thumb--main { width: 200px; aspect-ratio: 800 / 379; }
.event-export-thumb--card { width: 200px; aspect-ratio: 400 / 238; }
.event-export-thumb--hero { width: 200px; aspect-ratio: 885 / 300; }
.event-export-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; margin: 0; max-width: none; max-height: none; }
#crop-modal { display: none; position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.8); z-index: 9999; align-items: center; justify-content: center; }
#crop-modal.is-open { display: flex; }
.crop-container { background: white; border-radius: 12px; padding: 1rem 2rem 2rem 2rem; max-width: 90vw; max-height: 90vh; display: flex; flex-direction: column; overflow-y: auto; }
.dark .crop-container { background: rgb(var(--color-neutral-800)); color: rgb(var(--color-neutral-100)); }
.crop-container h2 { margin-top: 0; margin-bottom: 1rem; }
.crop-image-container { max-height: 50vh; margin: 1rem 0; overflow: hidden; position: relative; }
.crop-image-container.eyedropper-active { cursor: crosshair !important; }
.crop-image-container.eyedropper-active .cropper-face, .crop-image-container.eyedropper-active .cropper-point, .crop-image-container.eyedropper-active .cropper-line { cursor: crosshair !important; }
.crop-bg-row { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; }
.crop-bg-btn { padding: 0.375rem 0.75rem; background: rgb(var(--color-neutral-100)); border: 1px solid rgb(var(--color-neutral-300)); border-radius: 6px; cursor: pointer; font-size: 0.813rem; transition: all 0.15s; }
.dark .crop-bg-btn { background: rgb(var(--color-neutral-700)); border-color: rgb(var(--color-neutral-600)); color: rgb(var(--color-neutral-200)); }
.crop-bg-btn:hover { background: rgb(var(--color-neutral-200)); }
.dark .crop-bg-btn:hover { background: rgb(var(--color-neutral-600)); }
.crop-bg-btn.active { background: rgb(var(--color-primary-600)); color: white; border-color: rgb(var(--color-primary-600)); }
.crop-bg-swatch { display: inline-block; width: 20px; height: 20px; border-radius: 4px; border: 2px solid rgb(var(--color-neutral-300)); vertical-align: middle; }
</style>

<div id="admin-page">
<!-- Login Form -->
<div id="login-container" class="admin-container">
<h1 class="admin-text-center admin-mb-2">Admin Login</h1>
<form id="login-form" class="card card-centered">
<div class="form-group">
<label for="admin-email" class="form-label">Email</label>
<input type="email" id="admin-email" required autocomplete="email" class="form-input">
</div>
<div class="form-group">
<label for="admin-password" class="form-label">Password</label>
<input type="password" id="admin-password" required autocomplete="current-password" class="form-input">
</div>
<button type="submit" class="btn btn-primary btn-full">
Login
</button>
<div id="login-error" class="alert alert-error" style="display: none;"></div>
</form>
</div>

<!-- Non-Admin Message -->
<div id="non-admin-container" class="admin-wide-container" style="display: none;">
<div class="card card-centered admin-text-center">
<div class="admin-icon-lg">🔒</div>
<h2 class="admin-mt-0 admin-mb-1">Admin Access Required</h2>
<p style="color: rgb(var(--color-neutral-600)); margin-bottom: 1.5rem;">
You're logged in as <strong id="non-admin-email-display"></strong>, but you don't have admin privileges.
</p>
<div class="admin-info-box">
<p class="admin-m-0" style="color: rgb(var(--color-neutral-700));">
<span class="dark:text-neutral-300">If you need to manage products, events, or orders, please contact our team to request admin access.</span>
</p>
</div>
<div class="admin-flex-center">
<a href="/" class="btn btn-primary" style="text-decoration: none;">
Go to Home
</a>
<a href="/events" class="btn btn-secondary" style="text-decoration: none;">
Browse Events
</a>
<button id="non-admin-logout-btn" class="btn btn-secondary">
Logout
</button>
</div>
</div>
</div>

<!-- Admin Dashboard -->
<div id="admin-dashboard" style="display: none;">
<div class="admin-flex-between admin-mb-2">
  <h1 class="admin-m-0">Admin Dashboard</h1>
  <div class="admin-flex">
    <a href="/admin/docs/" class="link" style="display: flex; align-items: center; gap: 0.5rem;">
      📚 <span>Developer Docs</span>
    </a>
    <button id="logout-btn" class="btn btn-secondary btn-sm">
      Logout
    </button>
  </div>
</div>

<!-- Tabs -->
<div class="admin-tab-bar">
<button class="admin-tab-btn tab-btn active" data-tab="activity">Recent Activity</button>
<button class="admin-tab-btn tab-btn" data-tab="products">Products</button>
<button class="admin-tab-btn tab-btn" data-tab="cards">Cards</button>
<button class="admin-tab-btn tab-btn" data-tab="shop-promos">Shop promo codes</button>
<button class="admin-tab-btn tab-btn" data-tab="events">Events</button>
<button class="admin-tab-btn tab-btn" data-tab="registrations">Registrations</button>
<button class="admin-tab-btn tab-btn" data-tab="orders">Orders</button>
<button class="admin-tab-btn tab-btn" data-tab="trade-ins">Trade-ins</button>
<button class="admin-tab-btn tab-btn" data-tab="memberships">Memberships</button>
<button class="admin-tab-btn tab-btn" data-tab="accounts" id="accounts-tab-btn" style="display: none;">Club accounts</button>
<button class="admin-tab-btn tab-btn" data-tab="finance" id="finance-tab-btn" style="display: none;">Shop and events accounts</button>
<button class="admin-tab-btn tab-btn" data-tab="bookings">Bookings & Calendar</button>
<button class="admin-tab-btn tab-btn" data-tab="cron">Cron Jobs</button>
<button class="admin-tab-btn tab-btn" data-tab="newsletter">Newsletter</button>
<button class="admin-tab-btn tab-btn" data-tab="blog">Blog</button>
</div>

<nav class="admin-jump-links admin-mb-2" aria-label="Admin sections">
<span style="color: rgb(var(--color-neutral-500));">Quick links:</span>
<a href="#activity">Activity</a>
<a href="#products">Products</a>
<a href="#shop-promos">Shop promos</a>
<a href="#events">Events</a>
<a href="#registrations">Registrations</a>
<a href="#orders">Orders</a>
<a href="#trade-ins">Trade-ins</a>
<a href="#memberships">Memberships</a>
<a href="#accounts" id="accounts-jump-link" style="display: none;">Club accounts</a>
<a href="#finance" id="finance-jump-link" style="display: none;">Shop and events accounts</a>
<a href="#bookings">Bookings</a>
<a href="#bookings-upcoming">Upcoming</a>
<a href="#cron">Cron</a>
<a href="#newsletter">Newsletter</a>
<a href="#blog">Blog</a>
<a href="#blog-authors">Authors</a>
</nav>

<!-- Recent Activity Tab -->
<div id="activity-tab" class="tab-content">
<div class="admin-flex-between admin-mb-2">
<h2 id="admin-section-activity" class="admin-section-heading admin-m-0">Recent Activity <a href="#activity" class="admin-permalink" aria-label="Link to activity">#</a></h2>
<div class="admin-flex">
<select id="activity-days-filter" onchange="loadRecentActivity()" class="form-select" style="padding: 0.5rem 1rem; font-size: 0.875rem;">
<option value="7">Last 7 days</option>
<option value="30" selected>Last 30 days</option>
<option value="60">Last 60 days</option>
<option value="90">Last 90 days</option>
</select>
<button id="refresh-activity-btn" onclick="loadRecentActivity()" class="btn btn-primary btn-sm">
Refresh
</button>
</div>
</div>
<p class="admin-text-muted admin-mb-1">Memberships, event tickets, shop orders, account sign-ups, and more — newest first.</p>
<div id="activity-type-filters" class="admin-mb-2" style="display: flex; flex-wrap: wrap; gap: 0.75rem 1.25rem; align-items: center;">
<label class="activity-type-filter-label-wrap" style="display: flex; align-items: center; gap: 0.4rem; cursor: pointer; font-size: 0.875rem;">
<input type="checkbox" class="checkbox-input activity-type-filter" data-activity-type="account_created" checked>
<span class="activity-type-filter-solo" data-activity-type="account_created" role="button" tabindex="0">Account created</span>
</label>
<label class="activity-type-filter-label-wrap" style="display: flex; align-items: center; gap: 0.4rem; cursor: pointer; font-size: 0.875rem;">
<input type="checkbox" class="checkbox-input activity-type-filter" data-activity-type="membership_new" checked>
<span class="activity-type-filter-solo" data-activity-type="membership_new" role="button" tabindex="0">New membership</span>
</label>
<label class="activity-type-filter-label-wrap" style="display: flex; align-items: center; gap: 0.4rem; cursor: pointer; font-size: 0.875rem;">
<input type="checkbox" class="checkbox-input activity-type-filter" data-activity-type="membership_expired" checked>
<span class="activity-type-filter-solo" data-activity-type="membership_expired" role="button" tabindex="0">Membership expired</span>
</label>
<label class="activity-type-filter-label-wrap" style="display: flex; align-items: center; gap: 0.4rem; cursor: pointer; font-size: 0.875rem;">
<input type="checkbox" class="checkbox-input activity-type-filter" data-activity-type="event_purchase" checked>
<span class="activity-type-filter-solo" data-activity-type="event_purchase" role="button" tabindex="0">Event ticket</span>
</label>
<label class="activity-type-filter-label-wrap" style="display: flex; align-items: center; gap: 0.4rem; cursor: pointer; font-size: 0.875rem;">
<input type="checkbox" class="checkbox-input activity-type-filter" data-activity-type="event_registration" checked>
<span class="activity-type-filter-solo" data-activity-type="event_registration" role="button" tabindex="0">Event registration</span>
</label>
<label class="activity-type-filter-label-wrap" style="display: flex; align-items: center; gap: 0.4rem; cursor: pointer; font-size: 0.875rem;">
<input type="checkbox" class="checkbox-input activity-type-filter" data-activity-type="table_booking" checked>
<span class="activity-type-filter-solo" data-activity-type="table_booking" role="button" tabindex="0">Table booking</span>
</label>
<label class="activity-type-filter-label-wrap" style="display: flex; align-items: center; gap: 0.4rem; cursor: pointer; font-size: 0.875rem;">
<input type="checkbox" class="checkbox-input activity-type-filter" data-activity-type="shop_order" checked>
<span class="activity-type-filter-solo" data-activity-type="shop_order" role="button" tabindex="0">Shop order</span>
</label>
<label class="activity-type-filter-label-wrap" style="display: flex; align-items: center; gap: 0.4rem; cursor: pointer; font-size: 0.875rem;">
<input type="checkbox" class="checkbox-input activity-type-filter" data-activity-type="donation" checked>
<span class="activity-type-filter-solo" data-activity-type="donation" role="button" tabindex="0">Donation</span>
</label>
<label class="activity-type-filter-label-wrap" style="display: flex; align-items: center; gap: 0.4rem; cursor: pointer; font-size: 0.875rem;">
<input type="checkbox" class="checkbox-input activity-type-filter" data-activity-type="sponsorship" checked>
<span class="activity-type-filter-solo" data-activity-type="sponsorship" role="button" tabindex="0">Sponsorship</span>
</label>
</div>
<div class="table-wrapper">
<div style="overflow-x: auto;">
<table>
<thead>
<tr>
<th>When</th>
<th>Type</th>
<th>Person</th>
<th>Details</th>
<th>Amount</th>
</tr>
</thead>
<tbody id="activity-list">
<tr>
<td colspan="5" class="admin-text-center admin-text-muted" style="padding: 3rem;">
Loading activity...
</td>
</tr>
</tbody>
</table>
</div>
</div>
</div>

<!-- Products Tab -->
<div id="products-tab" class="tab-content" style="display: none;">
<div class="card card-compact admin-mb-2">
<h2 class="admin-section-heading admin-mt-0">Import products from CSV</h2>
<p class="admin-text-muted" style="margin: 0 0 1rem; font-size: 0.9375rem; max-width: 52rem;">
Expects BNW-style columns:
<code>Title</code>,
<code>Price</code> (pounds),
<code>Manufacturer</code>,
<code>Type</code>,
<code>Description</code>,
<code>Image_URL</code>,
<code>EAN</code> (also accepts Barcode, GTIN, or ISBN),
and optional <code>Preorder Date</code>
(future dates mark the product as a pre-order; blank or past dates are ignored).
Type and Manufacturer become category labels (up to 3). EANs are stored on each product. If an EAN matches an archived import, that listing is restored with its categories, description, and summary. A notice is shown when the CSV title does not match the stored name. Products already in the shop are skipped.
Each import is saved as a batch so you can hide the catalogue after the sale period without deleting rows.
</p>
<div class="admin-grid-2 admin-mb-1" style="align-items: end;">
<div>
<label class="form-label" for="csv-import-file">CSV file</label>
<input type="file" id="csv-import-file" accept=".csv,text/csv" class="form-input">
</div>
<div>
<label class="form-label" for="csv-import-stock">Default stock</label>
<input type="number" id="csv-import-stock" value="0" min="0" class="form-input">
</div>
</div>
<div class="admin-mb-1">
<label class="form-label" for="csv-import-label">Import label</label>
<input type="text" id="csv-import-label" class="form-input" placeholder="e.g. BNW Free League week — March">
<small class="admin-text-small">Used in Manage imports when cleaning up after the sale period</small>
</div>
<div class="admin-flex admin-mb-1" style="gap: 0.75rem; flex-wrap: wrap;">
<button type="button" id="csv-preview-btn" class="btn btn-secondary">Parse / preview</button>
<button type="button" id="csv-import-btn" class="btn btn-primary" disabled>Import products</button>
</div>
<div id="csv-import-status" class="admin-mb-1" style="display: none; padding: 0.75rem 1rem; border-radius: 6px; font-size: 0.9375rem;"></div>
<div id="csv-import-preview" style="overflow-x: auto;"></div>
<div id="csv-import-results" class="admin-mb-1"></div>
</div>

<div class="card card-compact admin-mb-2">
<h2 class="admin-section-heading admin-mt-0">Manage imports</h2>
<p class="admin-text-muted" style="margin: 0 0 1rem; font-size: 0.9375rem; max-width: 52rem;">
Cleanup hides every product in the batch from the shop and marks them <strong>archived</strong>. Rows stay in the database (including sold order history). Re-importing the same EAN restores categories, description, and summary from that archived listing.
</p>
<div class="admin-flex admin-mb-1" style="gap: 0.75rem;">
<button type="button" id="csv-imports-refresh-btn" class="btn btn-secondary">Refresh imports</button>
</div>
<div id="product-imports-list"><p class="admin-text-muted">Loading…</p></div>
</div>

<div class="card card-compact admin-mb-2">
<h2 class="admin-section-heading admin-mt-0">Shop categories</h2>
<p class="admin-text-muted" style="margin: 0 0 1rem; font-size: 0.9375rem; max-width: 52rem;">
Feature a category to pin it on the shop. Keywords help shop search. SEO fields control Google and share previews; leave them blank to use defaults.
</p>
<div class="admin-grid-2 admin-mb-1" style="align-items: end;">
<div>
<label class="form-label" for="shop-category-select">Category</label>
<select id="shop-category-select" class="form-select">
<option value="">Loading categories…</option>
</select>
</div>
<div>
<button type="button" id="shop-categories-refresh-btn" class="btn btn-secondary">Refresh</button>
</div>
</div>
<div id="shop-categories-editor"><p class="admin-text-muted" style="margin:0;">Select a category to edit featured order, search keywords, and SEO.</p></div>
</div>

<div class="card card-compact admin-mb-2">
<h2 class="admin-section-heading admin-mt-0">Featured products and categories</h2>
<p class="admin-text-muted" style="margin: 0 0 1rem; font-size: 0.9375rem; max-width: 52rem;">
Four cards shown at the top of the shop page, with no heading. Pick a product or a category for each card. Leave the display name or image blank to use the product name and image, or the category name and featured image.
</p>
<div id="shop-featured-slots"><p class="admin-text-muted" style="margin:0;">Loading featured cards…</p></div>
<div class="admin-flex admin-mb-1" style="gap: 0.75rem; flex-wrap: wrap; margin-top: 1rem;">
<button type="button" id="shop-featured-refresh-btn" class="btn btn-secondary">Refresh</button>
<button type="button" id="shop-featured-save-btn" class="btn btn-primary">Save featured</button>
</div>
<div id="shop-featured-status" class="admin-mb-1" style="display: none; padding: 0.75rem 1rem; border-radius: 6px; font-size: 0.9375rem;"></div>
</div>

<div class="card card-compact">
<h2 id="product-form-title" class="admin-section-heading">Add New Product</h2>
<form id="product-form">
<input type="hidden" id="product-id">

<div class="admin-grid-2 admin-mb-1">
<div>
<label class="form-label">Product Name *</label>
<input type="text" id="product-name" required class="form-input">
</div>
<div>
<label class="form-label">URL Slug *</label>
<input type="text" id="product-slug" required class="form-input">
<small class="admin-text-small">Auto-generated from name</small>
</div>
</div>

<div class="admin-mb-1">
<label class="form-label">EAN</label>
<input type="text" id="product-ean" class="form-input" inputmode="numeric" autocomplete="off">
<small class="admin-text-small">Optional. Used to match this product when the same EAN is imported again from a CSV.</small>
</div>

<div class="admin-mb-1">
<label class="form-label">Summary</label>
<textarea id="product-summary" rows="2" placeholder="Brief description shown on product cards" class="form-textarea"></textarea>
<small class="admin-text-small">Short text displayed on product cards</small>
</div>

<div class="admin-mb-1">
<label class="form-label">Full Description</label>
<div class="admin-editor">
<div class="admin-editor-toolbar">
<button type="button" onclick="formatText('bold')" class="admin-editor-btn" style="font-weight: bold;">B</button>
<button type="button" onclick="formatText('italic')" class="admin-editor-btn" style="font-style: italic;">I</button>
<button type="button" onclick="formatText('underline')" class="admin-editor-btn" style="text-decoration: underline;">U</button>
<button type="button" onclick="formatText('insertUnorderedList')" class="admin-editor-btn">• List</button>
<button type="button" onclick="insertLink()" class="admin-editor-btn">🔗 Link</button>
</div>
<div id="description-content" contenteditable="true" class="admin-editor-content" placeholder="Detailed product description with formatting..."></div>
</div>
<small class="admin-text-small">Rich text shown in product details modal</small>
</div>

<div class="admin-grid-3 admin-mb-1">
<div>
<label class="form-label">Price (£) *</label>
<input type="number" id="product-price" step="0.01" required class="form-input">
</div>
<div>
<label class="form-label">Stock Quantity *</label>
<input type="number" id="product-stock" required class="form-input">
<small id="product-stock-tracked-note" class="admin-text-small" style="display: none;">Stock for this product is tracked in cost batches. Change it with Receive stock, a stock import session, or Write off.</small>
</div>
</div>

<div id="product-cost-fields" class="admin-mb-1" style="padding: 0.75rem 1rem; border-left: 3px solid rgb(var(--color-primary-500)); background: rgba(var(--color-primary-50), 0.5); border-radius: 4px;">
<p class="form-label" style="margin-top: 0;">What you paid for this stock</p>
<div class="admin-grid-3">
<div>
<label class="form-label" for="product-cost">Cost per unit (£)</label>
<input type="number" id="product-cost" step="0.01" min="0" class="form-input" placeholder="e.g. 18.50">
</div>
<div>
<label class="form-label" for="product-supplier">Supplier</label>
<input type="text" id="product-supplier" class="form-input" autocomplete="off" placeholder="e.g. Asmodee UK">
</div>
<div>
<label class="form-label" for="product-cost-paid">Paid</label>
<select id="product-cost-paid" class="form-select">
<option value="">Not paid yet</option>
<option value="bank">Paid from bank</option>
<option value="cash">Paid in cash</option>
<option value="owner">Owner's bank</option>
</select>
</div>
</div>
<small class="admin-text-small">Used for Shop and events accounts. The stock quantity above becomes the first stock batch at this cost. Leave the cost blank to skip cost tracking.</small>
</div>

<div class="admin-mb-1">
<label class="form-label" for="category-input">Categories (up to 3)</label>
<div id="category-tags" class="admin-category-container"></div>
<div class="admin-category-combobox">
<div class="admin-category-combobox-row">
<input type="text" id="category-input" class="form-input" placeholder="Search or type a category" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="category-suggest" aria-autocomplete="list">
<button type="button" id="category-add-btn" class="btn btn-primary">Add</button>
</div>
<ul id="category-suggest" class="admin-category-suggest" hidden></ul>
</div>
<small class="admin-text-small">Type to filter existing categories, or add a new name</small>
</div>

<div class="admin-mb-1">
<label class="form-label">Image URL</label>
<input type="url" id="product-image" placeholder="https://..." class="form-input">
<p class="blog-help-text" style="margin-top:0.35rem;">Main image for the shop list, cart, and link previews. It is also the first image on the product page.</p>
<small class="admin-text-small">Or upload an image below</small>
</div>

<div class="admin-mb-1">
<label class="form-label">Upload Image</label>
<input type="file" id="product-image-upload" accept="image/*" class="form-input">
<div id="product-image-preview" style="margin-top: 0.5rem;"></div>
</div>

<div class="admin-mb-1">
<label class="form-label">More images</label>
<p class="blog-help-text" style="margin-top:0.35rem;">Extra images appear on the product page. Use the buttons there to move between them.</p>
<input type="file" id="product-gallery-upload" accept="image/*" class="form-input">
<div class="admin-flex" style="margin-top: 0.75rem; align-items: center;">
<input type="url" id="product-gallery-url" placeholder="https://..." class="form-input">
<button type="button" id="product-gallery-add" class="btn btn-secondary">Add image</button>
</div>
<div id="product-gallery-list" class="product-gallery-admin-list"></div>
</div>

<div class="checkbox-group admin-mb-1">
<input type="checkbox" id="product-active" checked class="checkbox-input">
<label for="product-active" class="checkbox-label">Active (visible in shop)</label>
</div>

<div class="checkbox-group admin-mb-1">
<input type="checkbox" id="product-preorder" onchange="togglePreorderDate()" class="checkbox-input">
<label for="product-preorder" class="checkbox-label">This is a pre-order item</label>
</div>

<div id="preorder-date-container" class="admin-mb-1" style="display: none;">
<label class="form-label">Expected Release Date</label>
<input type="date" id="product-release-date" class="form-input">
</div>

<div class="checkbox-group admin-mb-1">
<input type="checkbox" id="product-create-more" class="checkbox-input">
<label for="product-create-more" class="checkbox-label">Create more (after adding, keep these details filled for another product)</label>
</div>

<div class="admin-flex">
<button type="submit" class="btn btn-primary" style="flex: 1;">
<span id="product-submit-text">Add Product</span>
</button>
<button type="button" id="cancel-product-edit" class="btn btn-secondary" style="display: none;">Cancel</button>
</div>
</form>
</div>

<h2 id="admin-section-products" class="admin-section-heading">Products <a href="#products" class="admin-permalink" aria-label="Link to products">#</a></h2>
<div class="admin-mb-1">
<label class="form-label" for="admin-product-search">Search products</label>
<input type="search" id="admin-product-search" class="form-input" placeholder="Name, slug, EAN, or category" autocomplete="off">
<label class="form-label" for="admin-show-archived" style="display:flex;align-items:center;gap:0.5rem;margin-top:0.75rem;font-weight:400;">
<input type="checkbox" id="admin-show-archived" class="checkbox-input">
Show archived import products
</label>
</div>
<p id="admin-product-count" class="admin-text-small"></p>
<div id="products-list"></div>
<div id="admin-product-pagination" class="admin-product-pagination"></div>
</div>

<!-- Cards for sale Tab -->
<div id="cards-tab" class="tab-content" style="display: none;">
<div class="card card-compact admin-mb-2">
<h2 class="admin-section-heading admin-mt-0">Import cards from a ManaBox CSV</h2>
<p class="admin-text-muted" style="margin: 0 0 1rem; font-size: 0.9375rem; max-width: 52rem;">
Drag a ManaBox collection export (<code>.csv</code>) onto the box below (or click to browse).
Required columns: <code>Name</code>, <code>Quantity</code>. Rows upsert by ManaBox ID (or Scryfall ID + foil + condition + language), so re-importing an updated export updates prices and quantities and never unlists cards — the result line tells you how many cards were updated vs added. Prices always reprice to the CSV baseline (purchase price × EUR→GBP rate) on import, even after a manual edit below. Listed cards appear on <strong>shop.dicebastion.com/cards/</strong>. Limits: 1 MB and 400 rows per file.
</p>
<div class="admin-flex admin-mb-1" style="gap: 0.75rem; align-items: end; flex-wrap: wrap;">
<div>
<label class="form-label" for="card-fx-rate">EUR → GBP rate (baseline ask price multiplier)</label>
<input type="number" id="card-fx-rate" class="form-input" step="0.001" min="0.01" max="100" style="max-width: 8rem;" placeholder="0.85">
</div>
<button type="button" id="card-fx-save-btn" class="btn btn-secondary">Save rate</button>
<span id="card-fx-status" class="admin-text-small"></span>
</div>
<div id="card-csv-drop" class="card-drop-zone admin-mb-1">
Drop a ManaBox CSV export here, or click to browse
<input type="file" id="card-csv-file" accept=".csv,text/csv" style="display: none;">
</div>
<p id="card-csv-file-label" class="admin-text-small admin-mb-1">No file selected</p>
<div class="admin-flex admin-mb-1" style="gap: 0.75rem; flex-wrap: wrap;">
<button type="button" id="card-csv-import-btn" class="btn btn-primary">Import CSV</button>
</div>
<div id="card-csv-status" class="admin-mb-1" style="display: none; padding: 0.75rem 1rem; border-radius: 6px; font-size: 0.9375rem; white-space: pre-wrap;"></div>
</div>

<div class="card card-compact admin-mb-2">
<h2 class="admin-section-heading admin-mt-0">Listed cards</h2>
<div class="admin-flex admin-mb-1" style="gap: 0.75rem;">
<button type="button" id="card-listings-refresh-btn" class="btn btn-secondary">Refresh</button>
</div>
<div id="card-listings-list"><p class="admin-text-muted">Loading…</p></div>
</div>

<div class="card card-compact admin-mb-2">
<h2 class="admin-section-heading admin-mt-0">Import history</h2>
<div class="admin-flex admin-mb-1" style="gap: 0.75rem;">
<button type="button" id="card-imports-refresh-btn" class="btn btn-secondary">Refresh</button>
</div>
<div id="card-imports-list"><p class="admin-text-muted">Loading…</p></div>
</div>
</div>

<!-- Shop promo codes (checkout on shop.dicebastion.com) -->
<div id="shop-promos-tab" class="tab-content" style="display: none;">
<div class="admin-info-box admin-mb-2">
<p class="admin-m-0" style="color: rgb(var(--color-neutral-700));">
These codes apply at <strong>shop.dicebastion.com</strong> checkout. Rules live in <code>rules_json</code> (members-only, product IDs, categories, <code>apply_scope</code>).
</p>
</div>
<div class="card card-compact admin-mb-2">
<h2 id="admin-section-shop-promos" class="admin-section-heading admin-mt-0">New / edit promo code <a href="#shop-promos" class="admin-permalink" aria-label="Link to shop promos">#</a></h2>
<form id="shop-promo-form">
<input type="hidden" id="shop-promo-id">
<div class="admin-grid-2 admin-mb-1">
<div>
<label class="form-label" for="shop-promo-code">Code (customer enters) *</label>
<input type="text" id="shop-promo-code" required class="form-input" placeholder="SAVE10" autocomplete="off">
<small class="admin-text-small">Stored uppercase; spaces stripped</small>
</div>
<div>
<label class="form-label" for="shop-promo-label">Admin label</label>
<input type="text" id="shop-promo-label" class="form-input" placeholder="Spring sale">
</div>
</div>
<div class="admin-grid-2 admin-mb-1">
<div>
<label class="form-label" for="shop-promo-discount-type">Discount type *</label>
<select id="shop-promo-discount-type" class="form-input">
<option value="percent">Percent off eligible amount</option>
<option value="fixed_pence">Fixed amount (pence) off eligible amount</option>
</select>
</div>
<div>
<label class="form-label" for="shop-promo-discount-value">Discount value *</label>
<input type="number" id="shop-promo-discount-value" required min="1" value="10" class="form-input">
<small class="admin-text-small" id="shop-promo-value-hint">Percent (1–100) or whole pence (£1 = 100)</small>
</div>
</div>
<div class="admin-grid-2 admin-mb-1">
<div>
<label class="form-label" for="shop-promo-starts">Starts at (optional)</label>
<input type="datetime-local" id="shop-promo-starts" class="form-input">
</div>
<div>
<label class="form-label" for="shop-promo-ends">Ends at (optional)</label>
<input type="datetime-local" id="shop-promo-ends" class="form-input">
</div>
</div>
<div class="admin-grid-2 admin-mb-1">
<div>
<label class="form-label" for="shop-promo-max-uses">Max redemptions</label>
<input type="number" id="shop-promo-max-uses" min="0" class="form-input" placeholder="Unlimited">
</div>
<div>
<label class="form-label" for="shop-promo-min-subtotal">Minimum subtotal (pence)</label>
<input type="number" id="shop-promo-min-subtotal" min="0" class="form-input" placeholder="None">
</div>
</div>
<div class="checkbox-group admin-mb-1">
<input type="checkbox" id="shop-promo-active" checked class="checkbox-input">
<label for="shop-promo-active" class="checkbox-label">Active (visible at checkout)</label>
</div>
<div class="checkbox-group admin-mb-1">
<input type="checkbox" id="shop-promo-require-member" class="checkbox-input">
<label for="shop-promo-require-member" class="checkbox-label">Require active Dice Bastion membership (checkout email must match a member)</label>
</div>
<div class="admin-mb-1">
<label class="form-label" for="shop-promo-product-ids">Restrict to product IDs (comma-separated)</label>
<input type="text" id="shop-promo-product-ids" class="form-input" placeholder="e.g. 12, 44">
<small class="admin-text-small">Leave empty for all products</small>
</div>
<div class="admin-mb-1">
<label class="form-label" for="shop-promo-categories">Restrict to categories (comma-separated)</label>
<input type="text" id="shop-promo-categories" class="form-input" placeholder="e.g. Miniatures, Dice">
<small class="admin-text-small">Must match product category tags exactly</small>
</div>
<div class="admin-mb-1">
<label class="form-label" for="shop-promo-apply-scope">Apply scope</label>
<select id="shop-promo-apply-scope" class="form-input">
<option value="eligible_lines">Eligible lines only</option>
<option value="whole_subtotal_if_any_match">Whole basket subtotal if any line matches</option>
</select>
</div>
<div class="admin-flex">
<button type="submit" id="shop-promo-save-btn" class="btn btn-primary">Save promo code</button>
<button type="button" id="shop-promo-cancel-btn" class="btn btn-secondary" style="display: none;">Cancel edit</button>
</div>
</form>
</div>
<h2>Existing codes</h2>
<div id="shop-promo-list"></div>
</div>

<!-- Events Tab -->
<div id="events-tab" class="tab-content" style="display: none;">
<div class="card card-compact">
<h2 id="event-form-title" class="admin-section-heading">Add New Event</h2>
<form id="event-form">
<input type="hidden" id="event-id">

<div class="form-group">
<label class="form-label">Event Title *</label>
<input type="text" id="event-title" required class="form-input">
</div>

<div class="form-group">
<label class="form-label">Organised By</label>
<input type="text" id="event-organiser" placeholder="e.g., John Smith, Gaming Club" class="form-input">
<small class="admin-text-small">Person or group organising this event (optional)</small>
</div>

<div class="form-group">
<label class="form-label">URL Slug *</label>
<input type="text" id="event-slug" required class="form-input" style="font-family: monospace;">
<small class="admin-text-small">Auto-generated from title, used in URL</small>
</div>

<div class="form-group">
<label class="form-label">Summary</label>
<textarea id="event-description" rows="3" class="form-textarea" placeholder="Short description for event cards..."></textarea>
<small class="admin-text-small">Brief summary shown on events listing</small>
</div>

<div class="form-group admin-mb-1">
<button type="button" class="seo-toggle-btn" onclick="toggleSeoSection()">
<span class="seo-chevron">▶</span> 🔍 Google Event SEO Settings
</button>
<div id="seo-section-body" class="seo-section-body">
<div class="seo-info-banner">
<span>ℹ️</span>
<span>These fields control how your event appears in Google Search results and social media previews. All fields are optional — sensible defaults are used when empty.</span>
</div>

<div class="form-group">
<label class="form-label">SEO Description</label>
<textarea id="event-seo-description" rows="2" maxlength="160" class="form-textarea" placeholder="Custom description for search engines and social previews..."></textarea>
<small class="admin-text-small">Max 160 chars. Falls back to Summary if empty. Used for meta description, Open Graph & Twitter Cards.</small>
</div>

<div class="form-group">
<div style="display: flex; align-items: center; gap: 0.375rem;">
<label class="form-label" style="margin-bottom: 0;">Organizer Name Override</label>
<span class="seo-tooltip-trigger" tabindex="0">?
<span class="seo-tooltip">By default the Google schema uses the <strong>Organised By</strong> field above. If that's empty it defaults to <strong>Dice Bastion</strong>. Use this field only if you need a different name specifically for Google's event schema (e.g. a more formal organisation name).</span>
</span>
</div>
<input type="text" id="event-seo-organizer" class="form-input" placeholder="Leave empty to use Organised By field or 'Dice Bastion'">
<small class="admin-text-small">Overrides schema.org organizer.name for Google Event markup only.</small>
</div>

<div class="form-group">
<div style="display: flex; align-items: center; gap: 0.375rem;">
<label class="form-label" style="margin-bottom: 0;">SEO Image Override</label>
<span class="seo-tooltip-trigger" tabindex="0">?
<span class="seo-tooltip"><strong>Google Image Guidelines:</strong><br>• Minimum width: 720px (1920px recommended)<br>• Minimum 50K total pixels (w×h)<br>• Provide 16:9, 4:3 and/or 1:1 ratios<br>• Must be crawlable (not blocked by robots.txt)<br>• Use .jpg, .png or .webp format<br><br>The event's uploaded image is used by default. Only set this if you want a different image for Google.</span>
</span>
</div>
<input type="url" id="event-seo-image" class="form-input" placeholder="Leave empty to use hero image">
<small class="admin-text-small">Used for Google Images and link previews. Leave blank to use the hero image automatically (all event image sizes are listed in the image sitemap).</small>
</div>

<div class="form-group" style="margin-bottom: 0;">
<label class="form-label">Location Preview</label>
<div style="padding: 0.5rem 0.75rem; background: rgb(var(--color-neutral-100)); border-radius: 6px; font-size: 0.875rem; color: rgb(var(--color-neutral-600));">
<span id="seo-location-preview">Gibraltar Warhammer Club</span> · Unit 23a Casemates Vaults, Gibraltar, GX11 1AA
</div>
<small class="admin-text-small">Location name comes from the Location field below (defaults to "Gibraltar Warhammer Club"). Address is fixed to Unit 23a Casemates Vaults.</small>
</div>
</div>
</div>

<div class="form-group">
<label class="form-label">Full Description</label>
<div id="event-description-editor" class="admin-editor">
<div class="admin-editor-toolbar">
<button type="button" onclick="formatEventText('bold')" class="admin-editor-btn" style="font-weight: bold;">B</button>
<button type="button" onclick="formatEventText('italic')" class="admin-editor-btn" style="font-style: italic;">I</button>
<button type="button" onclick="formatEventText('underline')" class="admin-editor-btn" style="text-decoration: underline;">U</button>
<button type="button" onclick="formatEventText('insertUnorderedList')" class="admin-editor-btn">• List</button>
<button type="button" onclick="insertEventLink()" class="admin-editor-btn">🔗 Link</button>
</div>
<div id="event-full-description" contenteditable="true" class="admin-editor-content" placeholder="Detailed event information..."></div>
</div>
<small class="admin-text-small">Rich text shown on event detail page</small>
</div>

<div id="one-time-date-fields" class="admin-grid-2 admin-mb-1">
  <div class="form-group">
    <label class="form-label">Date *</label>
    <input type="date" id="event-date" required class="form-input">
  </div>
  <div style="display: flex; gap: 0.75rem;">
    <div class="form-group" style="flex: 1;">
      <label class="form-label">Start Time</label>
      <input type="time" id="event-time" class="form-input">
    </div>
    <div class="form-group" style="flex: 1;">
      <label class="form-label">End Time</label>
      <input type="time" id="event-end-time" class="form-input">
    </div>
  </div>
</div>

<div class="form-group">
  <div class="checkbox-group admin-mb-1">
    <input type="checkbox" id="event-is-recurring" onchange="toggleRecurringFields()" class="checkbox-input">
    <label for="event-is-recurring" class="checkbox-label" style="font-weight: 600;">Recurring Event</label>
  </div>
  
  <div id="recurring-fields" class="recurring-container" style="display: none;">
    <div class="admin-grid-2 admin-mb-1">
      <div class="form-group">
        <label class="form-label">Recurrence Type</label>
        <select id="recurrence-type" onchange="updateRecurrenceFields()" class="form-select">
          <option value="weekly">Weekly</option>
          <option value="monthly_day">Monthly (by day)</option>
          <option value="monthly_date">Monthly (by date)</option>
        </select>
      </div>
      <div class="form-group">
        <label class="form-label">Time *</label>
        <input type="time" id="recurring-time" class="form-input">
      </div>
      <div class="form-group">
        <label class="form-label">End Time</label>
        <input type="time" id="recurring-end-time" class="form-input">
      </div>
    </div>

<div id="weekly-fields" class="form-group" style="display: none;">
    <label class="form-label">Day of Week</label>
    <select id="weekly-day" class="form-select">
    <option value="1">Monday</option>
    <option value="2">Tuesday</option>
    <option value="3">Wednesday</option>
    <option value="4">Thursday</option>
    <option value="5">Friday</option>
    <option value="6">Saturday</option>
    <option value="0">Sunday</option>
    </select>
</div>

<div id="monthly-day-fields" style="display: none;">
    <div class="admin-grid-2 admin-mb-1">
    <div class="form-group">
        <label class="form-label">Week of Month</label>
        <select id="monthly-week" class="form-select">
        <option value="1">First</option>
        <option value="2">Second</option>
        <option value="3">Third</option>
        <option value="4">Fourth</option>
        <option value="5">Last</option>
        </select>
    </div>
    <div class="form-group">
        <label class="form-label">Day of Week</label>
        <select id="monthly-day" class="form-select">
        <option value="1">Monday</option>
        <option value="2">Tuesday</option>
        <option value="3">Wednesday</option>
        <option value="4">Thursday</option>
        <option value="5">Friday</option>
        <option value="6">Saturday</option>
        <option value="0">Sunday</option>
        </select>
    </div>
    </div>
</div>

<div id="monthly-date-fields" class="form-group" style="display: none;">
    <label class="form-label">Day of Month</label>
    <input type="number" id="monthly-date" min="1" max="31" placeholder="15" class="form-input">
</div>

<div class="form-group">
    <label class="form-label">End Date (optional)</label>
    <input type="date" id="recurrence-end-date" class="form-input">
    <small class="admin-text-small">Leave empty for indefinite recurrence</small>
</div>

<div id="recurrence-preview" class="form-group" style="display: none;">
  <label class="form-label">Upcoming dates (preview)</label>
  <ul id="recurrence-preview-list" class="admin-text-small" style="margin: 0; padding-left: 1.25rem; color: rgb(var(--color-neutral-600));"></ul>
</div>

<div id="series-sessions-panel" class="form-group" style="display: none;">
  <label class="form-label">Materialized sessions</label>
  <p class="admin-text-small admin-mb-1">Each session has its own ticket list and capacity. Cancelling hides it from the public calendar.</p>
  <div id="series-sessions-table" class="admin-card" style="padding: 0; overflow: hidden;"></div>
</div>
</div>
</div>

<div class="checkbox-group admin-mb-1">
  <input type="checkbox" id="event-block-table-bookings" class="checkbox-input">
  <label for="event-block-table-bookings" class="checkbox-label" style="font-weight: 600;">Block table bookings during this event</label>
</div>
<p id="event-block-bookings-hint" class="admin-text-small admin-mb-1" style="margin-top: -0.5rem;">
  Uses the same blocked-time slots as Bookings &amp; Calendar. One-off events block that date; recurring events block each occurrence in the next 12 weeks (or until the recurrence end date).
</p>

<div class="checkbox-group admin-mb-1">
  <input type="checkbox" id="event-requires-purchase" checked onchange="toggleEventPricing()" class="checkbox-input">
  <label for="event-requires-purchase" class="checkbox-label" style="font-weight: 600;">Requires Ticket Purchase</label>
</div>

<div id="event-pricing-fields">
<div class="admin-grid-3 admin-mb-1">
<div>
<label class="form-label">Member Price (£) *</label>
<input type="number" id="event-member-price" step="0.01" required class="form-input">
</div>
<div>
<label class="form-label">Non-Member Price (£) *</label>
<input type="number" id="event-nonmember-price" step="0.01" required class="form-input">
</div>
<div>
<label class="form-label">Max Attendees</label>
<input type="number" id="event-max-attendees" class="form-input">
</div>
</div>
</div>

<div class="form-group">
<label class="form-label">Location</label>
<input type="text" id="event-location" placeholder="Gibraltar Warhammer Club" class="form-input">
</div>

<div class="form-group">
<label class="form-label">Image URL</label>
<input type="url" id="event-image" placeholder="https://..." class="form-input">
<small class="admin-text-small">Or upload below — one crop keeps the main image at upload resolution (max 4096px), plus 1200×714 (cards) and 2655×900 (modal hero).</small>
<input type="hidden" id="event-image-card" value="">
<input type="hidden" id="event-image-hero" value="">
</div>

<div class="form-group">
<label class="form-label">Upload Image</label>
<input type="file" id="event-image-upload" accept="image/*" class="form-input">
<div id="event-image-preview" style="margin-top: 0.5rem;"></div>
</div>

<div class="checkbox-group admin-mb-1">
<input type="checkbox" id="event-active" checked class="checkbox-input">
<label for="event-active" class="checkbox-label">Active (visible on website)</label>
</div>

<div class="admin-flex">
<button type="submit" class="btn btn-primary" style="flex: 1;">
<span id="event-submit-text">Add Event</span>
</button>
<button type="button" id="cancel-event-edit" class="btn btn-secondary" style="display: none;">Cancel</button>
</div>
</form>
</div>

<h2 id="admin-section-events" class="admin-section-heading">Events <a href="#events" class="admin-permalink" aria-label="Link to events list">#</a></h2>
<div id="events-list"></div>
</div>

<!-- Registrations Tab -->
<div id="registrations-tab" class="tab-content" style="display: none;">
<h2 id="admin-section-registrations" class="admin-section-heading">Event Registrations <a href="#registrations" class="admin-permalink" aria-label="Link to registrations">#</a></h2>
<p style="color: rgb(var(--color-neutral-600)); margin-bottom: 2rem;">View and manage event registrations and ticket purchases</p>
<div id="registrations-list"></div>
</div>

<!-- Orders Tab -->
<div id="orders-tab" class="tab-content" style="display: none;">
<h2 id="admin-section-orders" class="admin-section-heading">Record in-person sale <a href="#orders" class="admin-permalink" aria-label="Link to orders">#</a></h2>
<p class="admin-text-muted admin-mb-1">Cash, bank transfer, pay later, or cardmarket sale (cards only) for the shop. Adjust the unit price for discounts. Stock is reduced when the sale is saved. Pay later needs a customer name and stays out of the shop accounts until the order is marked delivered.</p>
<div class="admin-flex admin-mb-2" style="align-items: center; gap: 0.5rem; flex-wrap: wrap;">
  <div class="admin-flex" style="gap: 0.5rem;">
    <button type="button" class="btn btn-secondary pos-mode-btn active" data-pos-mode="products">Products</button>
    <button type="button" class="btn btn-secondary pos-mode-btn" data-pos-mode="cards">Cards</button>
  </div>
  <input type="search" id="pos-card-search" class="form-input" placeholder="Search cards by name, set, or collector number" autocomplete="off" style="display: none; max-width: 24rem;">
</div>
<div class="admin-mb-2" style="padding: 1rem; border: 1px solid rgb(var(--color-neutral-200)); border-radius: 8px;">
<div class="admin-grid-2 admin-mb-1">
<div>
<label class="form-label" for="pos-payment-method">Payment method</label>
<select id="pos-payment-method" class="form-select">
<option value="cash">Cash</option>
<option value="bank_transfer">Bank transfer</option>
<option value="pay_later">Pay later</option>
<option value="cardmarket">Cardmarket sale (cards only)</option>
</select>
</div>
<div>
<label class="form-label">Cart total</label>
<div id="pos-cart-total" style="font-size: 1.25rem; font-weight: 600; padding: 0.5rem 0;">£0.00</div>
</div>
</div>
<div class="admin-grid-2 admin-mb-1">
<div>
<label class="form-label" for="pos-customer-name" id="pos-customer-name-label">Customer name (optional)</label>
<input type="text" id="pos-customer-name" class="form-input" placeholder="Walk-in" autocomplete="name">
</div>
<div>
<label class="form-label" for="pos-customer-email">Customer email (optional)</label>
<input type="email" id="pos-customer-email" class="form-input" placeholder="walk-in" autocomplete="email">
</div>
</div>
<div class="admin-mb-1">
<label class="form-label" for="pos-notes">Notes (optional)</label>
<input type="text" id="pos-notes" class="form-input" placeholder="e.g. bulk discount, invoice ref">
</div>
<div id="pos-lines" class="admin-mb-1"></div>
<div class="admin-flex" style="flex-wrap: wrap; align-items: center;">
<button type="button" id="pos-add-line-btn" class="btn btn-secondary">Add line</button>
<button type="button" id="pos-submit-btn" class="btn btn-primary">Record sale</button>
</div>
<p id="pos-status" class="admin-text-small admin-mb-0" style="margin-top: 0.75rem;"></p>
</div>
<h3 class="admin-section-heading">Event ticket</h3>
<p class="admin-text-muted admin-mb-1">Door sales for a paid ticket event that is open, or from the past month. Free events are left out. Member entry can still be free. Tick existing member to use the member price and pick them from the list. Otherwise type their name. The ticket is marked paid.</p>
<div class="admin-mb-2" style="padding: 1rem; border: 1px solid rgb(var(--color-neutral-200)); border-radius: 8px;">
<div class="admin-mb-1">
<label class="form-label" for="event-pos-event">Event</label>
<select id="event-pos-event" class="form-select">
<option value="">Loading events…</option>
</select>
</div>
<div class="admin-grid-2 admin-mb-1">
<div>
<label class="form-label" for="event-pos-payment">Payment method</label>
<select id="event-pos-payment" class="form-select">
<option value="cash">Cash</option>
<option value="bank_transfer">Bank transfer</option>
<option value="sumup">SumUp</option>
</select>
</div>
<div>
<label class="form-label">Ticket price</label>
<div id="event-pos-price" style="padding: 0.5rem 0;">Choose an event to see the ticket price.</div>
</div>
</div>
<div class="admin-mb-1">
<label class="admin-text-small" style="display: flex; align-items: center; gap: 0.4rem; cursor: pointer;">
<input type="checkbox" id="event-pos-existing-member">
Existing member
</label>
</div>
<div id="event-pos-member-wrap" class="admin-mb-1" style="display: none;">
<label class="form-label" for="event-pos-member">Member</label>
<select id="event-pos-member" class="form-select">
<option value="">Select member…</option>
</select>
</div>
<div id="event-pos-name-wrap" class="admin-mb-1">
<label class="form-label" for="event-pos-name">Name</label>
<input type="text" id="event-pos-name" class="form-input" placeholder="Name on the ticket" autocomplete="name">
</div>
<button type="button" id="event-pos-submit" class="btn btn-primary">Record ticket</button>
<p id="event-pos-status" class="admin-text-small admin-mb-0" style="margin-top: 0.75rem;"></p>
</div>
<div class="admin-flex-between admin-mb-1" style="flex-wrap: wrap; align-items: center; gap: 0.75rem;">
<h3 class="admin-section-heading admin-m-0">Shop orders</h3>
<label class="admin-text-small" style="display: flex; align-items: center; gap: 0.4rem; cursor: pointer;">
<input type="checkbox" id="orders-pay-later-only">
Pay later only
</label>
<label class="admin-text-small" style="display: flex; align-items: center; gap: 0.4rem; cursor: pointer;">
<input type="checkbox" id="orders-show-delivered">
Show delivered
</label>
</div>
<p class="admin-text-muted admin-mb-1">Undelivered, paid shop orders only by default (online + POS). Failed or abandoned checkouts are hidden. Drinks sales are not listed here. Pay later still takes the stock when the order is paid, and stays out of the shop accounts until marked delivered. A customer name is required, and marking a pay later order delivered asks for the payment method the customer used.</p>
<div id="orders-list"></div>
</div>

<!-- Trade-ins Tab -->
<div id="trade-ins-tab" class="tab-content" style="display: none;">
<h2 id="admin-section-trade-ins" class="admin-section-heading">Trade-ins <a href="#trade-ins" class="admin-permalink" aria-label="Link to trade-ins">#</a></h2>
<p class="admin-text-muted admin-mb-1">Lists customers have sent in, and lists you add for them from a card file. Email an offer, then deliver the trade-in to add store credit.</p>
<div id="buyback-admin-root"></div>
</div>

<!-- Club Accounts Tab (owner-only) -->
<div id="accounts-tab" class="tab-content" style="display: none;">
<div class="admin-flex-between admin-mb-2">
<h2 id="admin-section-accounts" class="admin-section-heading admin-m-0">Club accounts <a href="#accounts" class="admin-permalink" aria-label="Link to accounts">#</a></h2>
</div>
<p class="admin-text-muted admin-mb-1">Paid sales for the selected dates: drinks, memberships, membership renewals, the membership part of event bundles, and donations. Shop orders and event tickets are reported in Shop and events accounts. Net is gross minus the SumUp fee on each sale. Fees come from synced SumUp payouts where the sale can be matched; otherwise they are estimated at the effective SumUp rate and marked as estimated.</p>
<div class="admin-flex admin-mb-2" style="flex-wrap: wrap; align-items: end;">
<div>
<label class="form-label" for="accounts-from">From</label>
<input type="date" id="accounts-from" class="form-input">
</div>
<div>
<label class="form-label" for="accounts-to">To</label>
<input type="date" id="accounts-to" class="form-input">
</div>
<button type="button" id="accounts-run-btn" class="btn btn-primary">Run report</button>
<button type="button" id="accounts-sync-fees-btn" class="btn btn-secondary">Sync SumUp fees</button>
<button type="button" id="accounts-csv-btn" class="btn btn-secondary" disabled>Download CSV</button>
<button type="button" id="accounts-invoice-btn" class="btn btn-secondary">Download invoice (PDF)</button>
</div>
<p id="accounts-status" class="admin-text-small admin-mb-1"></p>
<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 1rem; margin-bottom: 1.5rem;">
<div class="stat-card" style="background: rgb(var(--color-primary-700));">
<div class="stat-card-label">Line items</div>
<div class="stat-card-value" id="accounts-stat-qty">-</div>
</div>
<div class="stat-card" style="background: rgb(var(--color-primary-600));">
<div class="stat-card-label">Gross</div>
<div class="stat-card-value" id="accounts-stat-gross">-</div>
</div>
<div class="stat-card" style="background: rgb(var(--color-neutral-600));">
<div class="stat-card-label">SumUp fees</div>
<div class="stat-card-value" id="accounts-stat-fees">-</div>
</div>
<div class="stat-card" style="background: rgb(var(--color-neutral-700));">
<div class="stat-card-label">Net (gross − SumUp fees)</div>
<div class="stat-card-value" id="accounts-stat-net">-</div>
</div>
</div>
<h3 class="admin-section-heading">Sales by category</h3>
<div class="table-wrapper admin-mb-2">
<div style="overflow-x: auto;">
<table>
<thead>
<tr>
<th>Category</th>
<th style="text-align: right;">Qty</th>
<th style="text-align: right;">Gross</th>
<th style="text-align: right;">SumUp fees</th>
<th style="text-align: right;">Net</th>
</tr>
</thead>
<tbody id="accounts-category-list">
<tr>
<td colspan="5" class="admin-text-center admin-text-muted" style="padding: 2rem;">Choose dates and run the report.</td>
</tr>
</tbody>
</table>
</div>
</div>
<h3 class="admin-section-heading">Line items</h3>
<div class="table-wrapper">
<div style="overflow-x: auto;">
<table>
<thead>
<tr>
<th>Date</th>
<th>Category</th>
<th>Method</th>
<th style="text-align: right;">Gross</th>
<th style="text-align: right;">SumUp fee</th>
<th style="text-align: right;">Net</th>
</tr>
</thead>
<tbody id="accounts-line-list">
<tr>
<td colspan="6" class="admin-text-center admin-text-muted" style="padding: 2rem;">Choose dates and run the report.</td>
</tr>
</tbody>
</table>
</div>
</div>
</div>

<!-- Shop and Events Accounts Tab (owner-only) -->
<div id="finance-tab" class="tab-content" style="display: none;">
<div class="admin-flex-between admin-mb-2">
<h2 id="admin-section-finance" class="admin-section-heading admin-m-0">Shop and events accounts <a href="#finance" class="admin-permalink" aria-label="Link to shop and events accounts">#</a></h2>
</div>
<p class="admin-text-muted admin-mb-1">Profit and loss and balance sheet for shop products and event tickets. Event ticket income is counted on the day the event takes place. Shop sales count only for products with a recorded cost (added with a cost, or restocked with Receive stock); older stock without a cost is left out and shown as excluded. Drinks, memberships and donations stay in Club accounts. Cost of goods sold uses the oldest stock batch first. Download accounts pack uses these dates and includes the statements, each import line, expenses, events, the receipt files, and a summary PDF. Download summary PDF is that report on its own.</p>
<div class="admin-flex admin-mb-2" style="flex-wrap: wrap; align-items: end;">
<div>
<label class="form-label" for="finance-books-start">Books start date</label>
<input type="date" id="finance-books-start" class="form-input">
</div>
<button type="button" id="finance-books-start-save" class="btn btn-secondary">Save start date</button>
<small class="admin-text-small" style="flex-basis: 100%;">Shop sales and ticket sales before this date are not counted.</small>
</div>
<p id="finance-status" class="admin-text-small admin-mb-1" role="status" aria-live="polite"></p>

<div id="invoice-import-card" class="card card-compact admin-mb-2">
<h3 id="admin-section-finance-invoice-import" class="admin-section-heading">Supplier invoice import</h3>
<p class="admin-text-muted admin-mb-1" style="max-width: 52rem;">
Upload a supplier invoice PDF. Mistral OCR parses line items into an editable preview. Workflow: set disposition (split bundles or event use first), tick <strong>Enrich</strong> on shop lines you want, then run <strong>Enrich selected</strong> once. Similar product lines are enriched as one harmonised set; unique SKUs use a single line each. For invoices in euros (or other non-GBP currency), costs are shown in invoice currency; enter <strong>Amount paid (GBP)</strong> before import so stock and COGS use your actual bank settlement, allocated across lines by foreign value. Sell prices still use the multiplier on invoice unit net (unchanged). Suggested images are preview-only until you use Review and crop or Upload image.
</p>
<div class="admin-grid-2 admin-mb-1" style="align-items: end;">
<div>
<label class="form-label" for="invoice-import-multiplier">Shop price multiplier</label>
<input type="number" id="invoice-import-multiplier" class="form-input" min="0.1" step="0.05" value="1.3">
<small class="admin-text-small">Sell price = unit net × multiplier, rounded up to whole £</small>
</div>
<div>
<label class="form-label" for="invoice-import-pdf">Invoice PDF</label>
<input type="file" id="invoice-import-pdf" accept="application/pdf,.pdf" class="form-input" required>
<small class="admin-text-small">Required. This file is saved as the receipt for the import.</small>
</div>
</div>
<div class="admin-flex admin-mb-1" style="gap: 0.75rem; flex-wrap: wrap;">
<button type="button" id="invoice-import-parse" class="btn btn-primary">Parse invoice</button>
<button type="button" id="invoice-import-enrich-selected" class="btn btn-secondary">Enrich selected</button>
<button type="button" id="invoice-import-commit" class="btn btn-primary" disabled>Import items</button>
<input type="file" id="invoice-import-row-file" accept="image/*" style="display:none" aria-hidden="true">
</div>
<div id="invoice-import-status" class="admin-mb-1" style="display: none; padding: 0.75rem 1rem; border-radius: 6px; font-size: 0.9375rem;"></div>
<h4 class="admin-section-heading" style="font-size: 1rem;">Supplier receipt</h4>
<div class="admin-grid-2 admin-mb-1">
<div>
<label class="form-label" for="invoice-import-supplier">Supplier *</label>
<input type="text" id="invoice-import-supplier" class="form-input" required>
</div>
<div>
<label class="form-label" for="invoice-import-received-date">Receipt date *</label>
<input type="date" id="invoice-import-received-date" class="form-input" required>
</div>
<div>
<label class="form-label" for="invoice-import-reference">Reference</label>
<input type="text" id="invoice-import-reference" class="form-input" placeholder="Invoice / proforma number">
</div>
<div>
<label class="form-label" for="invoice-import-paid-from">Paid from</label>
<select id="invoice-import-paid-from" class="form-select">
<option value="">Unpaid</option>
<option value="bank">Bank</option>
<option value="cash">Cash</option>
<option value="owner">Owner's bank</option>
</select>
</div>
<div>
<label class="form-label" for="invoice-import-paid-date">Paid date</label>
<input type="date" id="invoice-import-paid-date" class="form-input">
</div>
<div>
<label class="form-label" for="invoice-import-notes">Notes</label>
<input type="text" id="invoice-import-notes" class="form-input">
</div>
<div id="invoice-import-settlement-wrap" style="display: none;">
<label class="form-label" for="invoice-import-settlement-gbp">Amount paid (GBP) *</label>
<input type="number" id="invoice-import-settlement-gbp" class="form-input" min="0" step="0.01" placeholder="Bank settlement for this invoice">
<small class="admin-text-small">Required for non-GBP invoices. Stock costs in accounts are allocated from this total in proportion to each line’s invoice currency amount.</small>
</div>
</div>
<div id="invoice-import-preview" class="admin-mb-1"></div>
<div id="invoice-import-log" class="admin-mb-1" style="max-height: 12rem; overflow-y: auto;"></div>
</div>

<div id="pre-invoice-card" class="card card-compact admin-mb-2">
<h3 id="admin-section-finance-pre-invoice" class="admin-section-heading">Add products before the invoice arrives</h3>
<p class="admin-text-muted admin-mb-1" style="max-width: 52rem;">
No invoice yet? Add each item with its product name, EAN, stock quantity and categories. Tick <strong>Enrich</strong> on the items you want, then run <strong>Enrich selected</strong> once to research the listing (summary, description and image), exactly like the invoice import above, and edit any field yourself. Items are saved as unpriced products that stay hidden from the shop. When the invoice arrives, import it as usual: lines with the same EAN match these products and add the cost and receipt, so the stock is linked back without counting it twice.
</p>
<div class="admin-flex admin-mb-1" style="gap: 0.75rem; flex-wrap: wrap;">
<button type="button" id="pre-invoice-add-row" class="btn btn-secondary">Add item</button>
<button type="button" id="pre-invoice-enrich-selected" class="btn btn-secondary">Enrich selected</button>
<button type="button" id="pre-invoice-save" class="btn btn-primary" disabled>Save items</button>
<input type="file" id="pre-invoice-row-file" accept="image/*" style="display:none" aria-hidden="true">
</div>
<div id="pre-invoice-status" class="admin-mb-1" style="display: none; padding: 0.75rem 1rem; border-radius: 6px; font-size: 0.9375rem;"></div>
<div id="pre-invoice-preview" class="admin-mb-1"></div>
<div id="pre-invoice-log" class="admin-mb-1" style="max-height: 12rem; overflow-y: auto;"></div>
</div>

<h3 id="admin-section-finance-imports" class="admin-section-heading">Stock import sessions</h3>
<p class="admin-text-muted admin-mb-1">One session is one receipt. Add a new product, or choose one already in the shop. The receipt records the cost you paid. An existing product keeps its current stock count, and sales on or after the receipt date are costed from that receipt.</p>
<button type="button" id="finance-session-new" class="btn btn-primary admin-mb-1">New import session</button>
<div id="finance-sessions-list" class="admin-mb-2"></div>
<div id="finance-session-panel" class="admin-mb-2" style="display: none;"></div>

<h3 id="admin-section-finance-pnl" class="admin-section-heading">Profit and loss</h3>
<div class="admin-flex admin-mb-2" style="flex-wrap: wrap; align-items: end;">
<div>
<label class="form-label" for="finance-pnl-from">From</label>
<input type="date" id="finance-pnl-from" class="form-input">
</div>
<div>
<label class="form-label" for="finance-pnl-to">To</label>
<input type="date" id="finance-pnl-to" class="form-input">
</div>
<button type="button" id="finance-pnl-run" class="btn btn-primary">Run P&amp;L</button>
<button type="button" id="finance-pnl-csv" class="btn btn-secondary" disabled>Download CSV</button>
<button type="button" id="finance-accounts-pack" class="btn btn-secondary">Download accounts pack</button>
<button type="button" id="finance-summary-pdf" class="btn btn-secondary">Download summary PDF</button>
</div>
<div class="admin-grid-2 admin-mb-1">
<div>
<label class="form-label" for="finance-notes-finances">Finances notes</label>
<textarea id="finance-notes-finances" class="form-input" rows="2"></textarea>
</div>
<div>
<label class="form-label" for="finance-notes-events">Events notes</label>
<textarea id="finance-notes-events" class="form-input" rows="2"></textarea>
</div>
<div>
<label class="form-label" for="finance-notes-sales">Sales notes</label>
<textarea id="finance-notes-sales" class="form-input" rows="2"></textarea>
</div>
</div>
<p class="admin-text-small admin-text-muted admin-mb-1">Notes are printed on the summary PDF. Leave a box blank for a blank notes line.</p>
<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 1rem; margin-bottom: 1.5rem;">
<div class="stat-card" style="background: rgb(var(--color-primary-700));">
<div class="stat-card-label">Revenue</div>
<div class="stat-card-value" id="finance-stat-revenue">-</div>
</div>
<div class="stat-card" style="background: rgb(var(--color-primary-600));">
<div class="stat-card-label">Gross profit</div>
<div class="stat-card-value" id="finance-stat-gross">-</div>
</div>
<div class="stat-card" style="background: rgb(var(--color-neutral-600));">
<div class="stat-card-label">Expenses</div>
<div class="stat-card-value" id="finance-stat-expenses">-</div>
</div>
<div class="stat-card" style="background: rgb(var(--color-neutral-700));">
<div class="stat-card-label">Net profit</div>
<div class="stat-card-value" id="finance-stat-net">-</div>
</div>
</div>
<div id="finance-pnl-body" class="admin-mb-2"><p class="admin-text-muted">Choose dates and run the P&amp;L.</p></div>

<h3 id="admin-section-finance-receipts" class="admin-section-heading">Receipts</h3>
<p class="admin-text-small admin-text-muted admin-mb-1">Stock imports and expenses for the dates above. View receipt opens the file.</p>
<div id="finance-receipts-list" class="admin-mb-2"></div>

<h3 id="admin-section-finance-balance" class="admin-section-heading">Balance sheet</h3>
<div class="admin-flex admin-mb-2" style="flex-wrap: wrap; align-items: end;">
<div>
<label class="form-label" for="finance-bs-asof">As of</label>
<input type="date" id="finance-bs-asof" class="form-input">
</div>
<button type="button" id="finance-bs-run" class="btn btn-primary">Run balance sheet</button>
<button type="button" id="finance-bs-csv" class="btn btn-secondary" disabled>Download CSV</button>
</div>
<div id="finance-bs-body" class="admin-mb-2"><p class="admin-text-muted">Choose a date and run the balance sheet.</p></div>

<h3 id="admin-section-finance-bills" class="admin-section-heading">Supplier bills</h3>
<div class="admin-flex admin-mb-1" style="flex-wrap: wrap; align-items: center;">
<button type="button" id="finance-bill-add" class="btn btn-primary">Add supplier bill</button>
<label class="checkbox-label" style="display: inline-flex; gap: 0.5rem; align-items: center;"><input type="checkbox" id="finance-bills-unpaid" class="checkbox-input"> Unpaid only</label>
</div>
<div id="finance-bills-list" class="admin-mb-2"></div>

<h3 id="admin-section-finance-owed" class="admin-section-heading">Owed to the owner</h3>
<p class="admin-text-small admin-text-muted admin-mb-1">Invoices and expenses paid from the owner's account. Tick the ones to repay and choose Mark as paid once DiceBastion's bank has reimbursed you; they then count as paid from the bank, and a payout receipt with their receipts attached is generated.</p>
<div class="admin-flex admin-mb-1" style="flex-wrap: wrap; align-items: center;">
<button type="button" id="finance-owed-mark-paid" class="btn btn-primary" disabled>Mark as paid</button>
</div>
<div id="finance-owed-list" class="admin-mb-2"></div>

<h3 id="admin-section-finance-expenses" class="admin-section-heading">Expenses</h3>
<div class="admin-flex admin-mb-1">
<button type="button" id="finance-expense-add" class="btn btn-primary">Add expense</button>
<button type="button" id="finance-expense-other" class="btn btn-secondary">Other expense</button>
</div>
<div id="finance-expenses-list" class="admin-mb-2"></div>

<h3 id="admin-section-finance-batches" class="admin-section-heading">Stock batches</h3>
<div class="admin-flex admin-mb-1">
<label class="checkbox-label" style="display: inline-flex; gap: 0.5rem; align-items: center;"><input type="checkbox" id="finance-lots-remaining" class="checkbox-input" checked> Only batches with stock left</label>
</div>
<div id="finance-lots-list"></div>
</div>

<!-- Memberships Tab -->
<div id="memberships-tab" class="tab-content" style="display: none;">
<div class="admin-flex-between admin-mb-2">
<h2 id="admin-section-memberships" class="admin-section-heading admin-m-0">Active Memberships <a href="#memberships" class="admin-permalink" aria-label="Link to memberships">#</a></h2>
<div class="admin-flex">
<select id="membership-filter" onchange="loadMemberships()" class="form-select" style="padding: 0.5rem 1rem; font-size: 0.875rem;">
<option value="all">All Memberships</option>
<option value="active">Active Only</option>
<option value="expiring">Expiring Soon (30 days)</option>
<option value="expired">Expired</option>
</select>
<button id="refresh-memberships-btn" onclick="loadMemberships()" class="btn btn-primary btn-sm">
🔄 Refresh
</button>
</div>
</div>

<!-- Membership Stats -->
<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 1rem; margin-bottom: 2rem;">
<div class="stat-card" style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);">
<div class="stat-card-label">Total Active</div>
<div class="stat-card-value" id="stat-active">-</div>
</div>
<div class="stat-card" style="background: linear-gradient(135deg, #f093fb 0%, #f5576c 100%);">
<div class="stat-card-label">Expiring Soon</div>
<div class="stat-card-value" id="stat-expiring">-</div>
</div>
<div class="stat-card" style="background: linear-gradient(135deg, #4facfe 0%, #00f2fe 100%);">
<div class="stat-card-label">Monthly Revenue</div>
<div class="stat-card-value" id="stat-monthly-revenue">-</div>
</div>
<div class="stat-card" style="background: linear-gradient(135deg, #43e97b 0%, #38f9d7 100%);">
<div class="stat-card-label">Auto-Renewal</div>
<div class="stat-card-value" id="stat-auto-renew">-</div>
</div>
</div>

<!-- Memberships Table -->
<div class="table-wrapper">
<div style="overflow-x: auto;">
<table>
<thead>
<tr>
<th>Member</th>
<th>Email</th>
<th>Plan</th>
<th>Start Date</th>
<th>Expiry Date</th>
<th>Days Left</th>
<th>Status</th>
<th>Auto-Renew</th>
</tr>
</thead>
<tbody id="memberships-list">
<tr>
<td colspan="8" style="padding: 3rem; text-align: center; color: rgb(var(--color-neutral-500));">
Loading memberships...
</td>
</tr>
</tbody>
</table>
</div>
</div>
</div>

<!-- Bookings & Calendar Tab -->
<div id="bookings-tab" class="tab-content" style="display: none;">
<div class="admin-flex-between admin-mb-2">
<h2 id="admin-section-bookings" class="admin-section-heading admin-m-0">📅 Bookings &amp; Calendar <a href="#bookings" class="admin-permalink" aria-label="Link to bookings tab">#</a></h2>
<div class="admin-flex">
<button id="create-block-btn" class="btn btn-primary" onclick="showCreateBlockModal()">
+ Block Time
</button>
<button id="refresh-bookings-btn" class="btn btn-secondary btn-sm" onclick="loadBookingsAndCalendar()">
🔄 Refresh
</button>
</div>
</div>

<nav class="admin-jump-links" aria-label="Bookings sections">
<span style="color: rgb(var(--color-neutral-500));">Jump to:</span>
<a href="#bookings-schedule">Schedule settings</a>
<a href="#bookings-upcoming">Upcoming</a>
<a href="#bookings-calendar">Week view</a>
</nav>

<section id="admin-section-bookings-schedule" class="card card-compact admin-mb-2">
<h3 class="admin-section-heading admin-mt-0">Schedule settings <a href="#bookings-schedule" class="admin-permalink" aria-label="Link to schedule settings">#</a></h3>
<p class="admin-text-small admin-mb-1">Default opening hours apply every day. Add rules to restrict certain weekdays (for example Tuesday and Thursday from 6pm only).</p>
<div id="booking-schedule-config-status" class="admin-text-small admin-mb-1">Loading schedule settings…</div>
<form id="booking-schedule-config-form" class="form-container" style="display: none;">
<div class="form-row">
<div class="form-group">
<label for="booking-start-hour" class="form-label">Default start hour</label>
<input type="number" id="booking-start-hour" class="form-input" min="0" max="23" required>
</div>
<div class="form-group">
<label for="booking-end-hour" class="form-label">Default end hour</label>
<input type="number" id="booking-end-hour" class="form-input" min="1" max="24" required>
</div>
<div class="form-group">
<label for="booking-slot-duration" class="form-label">Slot duration (hours)</label>
<input type="number" id="booking-slot-duration" class="form-input" min="1" max="12" required>
</div>
<div class="form-group">
<label for="booking-max-bookings" class="form-label">Max simultaneous bookings</label>
<input type="number" id="booking-max-bookings" class="form-input" min="1" max="50" required>
</div>
</div>
<h4 class="admin-section-heading" style="font-size: 1rem;">Day-specific hour rules</h4>
<div id="booking-day-rules-list"></div>
<button type="button" class="btn btn-secondary btn-sm admin-mb-1" onclick="addBookingDayHourRuleRow()">Add day rule</button>
<div class="form-actions">
<button type="submit" class="btn btn-primary">Save schedule settings</button>
</div>
</form>
</section>

<section id="admin-section-bookings-upcoming" class="card card-compact admin-mb-2">
<span id="admin-section-bookings-blocks" class="admin-permalink" style="position:absolute;visibility:hidden;" aria-hidden="true"></span>
<h3 class="admin-section-heading admin-mt-0">Upcoming schedule <a href="#bookings-upcoming" class="admin-permalink" aria-label="Link to upcoming schedule">#</a></h3>
<p class="admin-text-small admin-mb-1">Everything from now onward, sorted by date.</p>
<ul class="admin-schedule-legend" aria-label="Schedule colour key">
<li><span class="admin-schedule-legend-swatch admin-schedule-legend-swatch--event" aria-hidden="true"></span> Events</li>
<li><span class="admin-schedule-legend-swatch admin-schedule-legend-swatch--booking" aria-hidden="true"></span> Table bookings</li>
<li><span class="admin-schedule-legend-swatch admin-schedule-legend-swatch--block" aria-hidden="true"></span> Blocked time</li>
</ul>
<div id="bookings-schedule-content">
<p class="admin-text-small" style="text-align: center; padding: 1.5rem;">Loading schedule…</p>
</div>

</section>

<!-- Calendar Week View -->
<section id="admin-section-bookings-calendar" class="card card-compact admin-mb-2">
<h3 class="admin-section-heading admin-mt-0">🗓️ Week view <a href="#bookings-calendar" class="admin-permalink" aria-label="Link to week calendar">#</a></h3>
<div id="calendar-nav" class="admin-flex-between admin-mb-1">
<button id="prev-week-btn" class="btn btn-secondary btn-sm" onclick="changeWeek(-1)">
← Previous
</button>
<h3 id="week-display" class="admin-m-0" style="font-size: 1.1rem;"></h3>
<button id="next-week-btn" class="btn btn-secondary btn-sm" onclick="changeWeek(1)">
Next →
</button>
</div>
<div id="calendar-grid" style="display: grid; gap: 1rem;">
<!-- Days will be populated by JavaScript -->
</div>
</section>


</div>

<!-- Cron Jobs Tab -->
<div id="cron-tab" class="tab-content" style="display: none;">
<div class="admin-flex-between admin-mb-2">
<h2 id="admin-section-cron" class="admin-section-heading admin-m-0">Automated Jobs <a href="#cron" class="admin-permalink" aria-label="Link to cron jobs">#</a></h2>
<div class="admin-flex">
<button id="sync-board-games-btn" onclick="syncBoardGames()" class="btn btn-sm" style="background: rgb(var(--color-secondary-600));">
🎲 Sync Board Games
</button>
<button id="refresh-cron-btn" onclick="loadCronLogs()" class="btn btn-primary btn-sm">
🔄 Refresh
</button>
</div>
</div>

<!-- Job Filter -->
<div class="form-group">
<label for="cron-job-filter" class="form-label" style="display: inline; margin-right: 0.5rem;">Filter by Job:</label>
<select id="cron-job-filter" onchange="loadCronLogs()" class="form-select" style="display: inline-block; width: auto;">
<option value="">All Jobs</option>
<option value="auto_renewals">Auto Renewals</option>
<option value="event_reminders">Event Reminders</option>
<option value="payment_reconciliation">Payment Reconciliation</option>
<option value="bgg_board_games_sync">Board Games Sync</option>
</select>
</div>

<!-- Summary Cards -->
<div id="cron-summary" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 1rem; margin-bottom: 2rem;">
<!-- Will be populated by JavaScript -->
</div>

<!-- Cron Logs Table -->
<div class="table-wrapper">
<div style="overflow-x: auto;">
<table>
<thead>
<tr>
<th>Job Name</th>
<th>Started</th>
<th>Duration</th>
<th>Status</th>
<th>Processed</th>
<th>Success</th>
<th>Failed</th>
<th>Details</th>
</tr>
</thead>
<tbody id="cron-logs-table">
<tr>
<td colspan="8" style="padding: 2rem; text-align: center; color: rgb(var(--color-neutral-500));">
Loading cron job logs...
</td>
</tr>
</tbody>
</table>
</div>
</div>

<!-- Pagination -->
<div id="cron-pagination" style="margin-top: 1rem; display: flex; justify-content: space-between; align-items: center;">
<!-- Will be populated by JavaScript -->
</div>
</div>

<!-- Newsletter Tab -->
<div id="newsletter-tab" class="tab-content" style="display: none;">
<div class="admin-flex-between admin-mb-2">
<h2 id="admin-section-newsletter" class="admin-section-heading admin-m-0">Newsletter Builder <a href="#newsletter" class="admin-permalink" aria-label="Link to newsletter">#</a></h2>
<div style="display:flex;gap:0.75rem;align-items:center;">
  <button type="button" id="nl-newsletters-btn" onclick="nlToggleNewslettersPanel()" class="btn btn-secondary btn-sm">Saved Newsletters</button>
  <div id="nl-recipient-badge" class="nl-badge">Loading recipients...</div>
</div>
</div>

<!-- Saved Newsletters Panel -->
<div id="nl-newsletters-panel" class="nl-newsletters-panel" style="display:none;">
  <div id="nl-newsletters-list">
    <div style="text-align:center;padding:1.5rem;color:rgb(var(--color-neutral-500));">Loading...</div>
  </div>
</div>

<!-- Active draft / editing banner -->
<div id="nl-active-banner" class="nl-draft-banner nl-banner-restored" style="display:none;">
  <span id="nl-active-banner-msg"></span>
  <div style="display:flex;gap:0.5rem;align-items:center;flex-shrink:0;">
    <button type="button" onclick="nlNewDraft()" class="nl-draft-discard-btn">New newsletter</button>
  </div>
</div>

<div class="card card-compact admin-mb-2">
<div class="form-group">
<label class="form-label">Subject Line</label>
<input type="text" id="nl-subject" class="form-input" placeholder="e.g. This Month at Dice Bastion">
</div>

<div class="form-group">
<label class="form-label">Email Body</label>
<div id="nl-quill-wrap">
<div id="nl-toolbar">
<span class="ql-formats"><select class="ql-header"><option selected></option><option value="1">Heading 1</option><option value="2">Heading 2</option><option value="3">Heading 3</option></select></span>
<span class="ql-formats"><button class="ql-bold"></button><button class="ql-italic"></button><button class="ql-underline"></button></span>
<span class="ql-formats"><button class="ql-list" value="bullet"></button><button class="ql-list" value="ordered"></button></span>
<span class="ql-formats"><button class="ql-link"></button></span>
<span class="ql-formats nl-extra-fmts"><button type="button" onclick="nlInsertDivider()" class="nl-tb-btn">Divider</button><button type="button" onclick="nlInsertButton()" class="nl-tb-btn">Button</button><button type="button" onclick="nlInsertCopyBox()" class="nl-tb-btn">Copy Box</button><button type="button" onclick="openNlProductPicker()" class="nl-tb-btn nl-tb-product-btn">Insert Product</button><button type="button" onclick="openNlEventPicker()" class="nl-tb-btn nl-tb-event-btn">Insert Event</button><button type="button" onclick="openNlCalendarPicker()" class="nl-tb-btn nl-tb-calendar-btn">Event Calendar</button></span>
</div>
<div id="nl-editor"></div>
</div>
<small class="admin-text-small">Tip: Type # / ## / ### then Space for headings, - or * then Space for bullets. Ctrl+B bold, Ctrl+I italic. The toolbar buttons add a divider, a button link, or a copy box (for promo codes readers can copy).</small>
</div>
</div>

<div class="admin-flex" style="justify-content: flex-end; gap: 1rem; flex-wrap: wrap; align-items: center;">
<span id="nl-draft-status" class="nl-draft-status"></span>
<button onclick="clearNewsletter()" class="btn btn-secondary">Clear</button>
<button onclick="previewNewsletter()" class="btn btn-secondary">Preview</button>
<button onclick="nlServerSaveDraft()" class="btn btn-secondary" id="nl-save-draft-btn">Save Draft</button>
<button onclick="sendNewsletterTest()" class="btn btn-secondary" id="nl-test-btn">Send Test</button>
<button onclick="nlOpenScheduleModal()" class="btn btn-secondary" id="nl-schedule-btn">Schedule</button>
<button onclick="sendNewsletter()" class="btn btn-primary" id="nl-send-btn">Send Now</button>
</div>
<div id="nl-send-result" style="display: none;"></div>
</div>

<!-- Welcome Email (sent automatically to new subscribers) -->
<div class="card card-compact admin-mb-2" style="margin-top:1.5rem;">
<div class="admin-flex-between admin-mb-2">
<h3 class="admin-section-heading admin-m-0" style="font-size:1.1rem;">Welcome Email <span class="admin-text-muted" style="font-weight:400;">(sent automatically to new subscribers)</span></h3>
<div class="checkbox-group" style="margin:0;"><input type="checkbox" id="wl-enabled" class="checkbox-input" checked><label for="wl-enabled" class="checkbox-label">Enabled</label></div>
</div>
<div class="form-group">
<label class="form-label" for="wl-subject">Subject Line</label>
<input type="text" id="wl-subject" class="form-input" placeholder="e.g. Welcome to the Dice Bastion newsletter">
</div>
<div class="form-group">
<label class="form-label">Email Body</label>
<div id="wl-quill-wrap">
<div id="wl-toolbar">
<span class="ql-formats"><select class="ql-header"><option selected></option><option value="1">Heading 1</option><option value="2">Heading 2</option><option value="3">Heading 3</option></select></span>
<span class="ql-formats"><button class="ql-bold"></button><button class="ql-italic"></button><button class="ql-underline"></button></span>
<span class="ql-formats"><button class="ql-list" value="bullet"></button><button class="ql-list" value="ordered"></button></span>
<span class="ql-formats"><button class="ql-link"></button></span>
<span class="ql-formats nl-extra-fmts"><button type="button" onclick="nlInsertDivider(wlQuill)" class="nl-tb-btn">Divider</button><button type="button" onclick="nlInsertButton(wlQuill)" class="nl-tb-btn">Button</button><button type="button" onclick="nlInsertCopyBox(wlQuill)" class="nl-tb-btn">Copy Box</button><button type="button" onclick="openNlProductPicker(wlQuill)" class="nl-tb-btn nl-tb-product-btn">Insert Product</button><button type="button" onclick="openNlEventPicker(wlQuill)" class="nl-tb-btn nl-tb-event-btn">Insert Event</button><button type="button" onclick="openNlCalendarPicker(wlQuill)" class="nl-tb-btn nl-tb-calendar-btn">Event Calendar</button></span>
</div>
<div id="wl-editor"></div>
</div>
<small class="admin-text-small">Same editor as the newsletter builder above: the toolbar adds a divider, a button link, a promo code box, a product card, an event card, or an event calendar.</small>
</div>
<div class="admin-flex" style="justify-content: flex-end; gap: 1rem; flex-wrap: wrap; align-items: center;">
<span id="wl-status" class="nl-draft-status"></span>
<button onclick="previewWelcome()" class="btn btn-secondary">Preview</button>
<button onclick="sendWelcomeTest()" class="btn btn-secondary" id="wl-test-btn">Send Test</button>
<button onclick="saveWelcome()" class="btn btn-primary" id="wl-save-btn">Save Welcome Email</button>
</div>
</div>

<!-- Event Picker Modal -->
<div id="nl-event-picker" class="nl-modal" style="display: none;">
<div class="nl-modal-box">
<div class="admin-flex-between admin-mb-2">
<h3 class="admin-m-0">Insert Upcoming Event</h3>
<button onclick="closeNlEventPicker()" class="btn btn-secondary btn-sm">Cancel</button>
</div>
<div id="nl-event-picker-list">
<div style="text-align: center; padding: 1.5rem; color: rgb(var(--color-neutral-500));">Loading events...</div>
</div>
</div>
</div>

<!-- Product Picker Modal -->
<div id="nl-product-picker" class="nl-modal" style="display: none;">
<div class="nl-modal-box" style="max-width: 640px;">
<div class="admin-flex-between admin-mb-2">
<h3 class="admin-m-0">Insert Product</h3>
<button onclick="closeNlProductPicker()" class="btn btn-secondary btn-sm">Cancel</button>
</div>
<input type="text" id="nl-product-search" class="form-input admin-mb-2" placeholder="Search products by name or EAN..." oninput="renderNlProductPickerList(this.value)">
<div id="nl-product-picker-list">
<div style="text-align: center; padding: 1.5rem; color: rgb(var(--color-neutral-500));">Loading products...</div>
</div>
</div>
</div>

<!-- Calendar Picker Modal -->
<div id="nl-calendar-picker" class="nl-modal" style="display: none;">
<div class="nl-modal-box">
<div class="admin-flex-between admin-mb-2">
<h3 class="admin-m-0">Insert Event Calendar</h3>
<button onclick="closeNlCalendarPicker()" class="btn btn-secondary btn-sm">Cancel</button>
</div>
<p style="font-size:0.875rem;color:rgb(var(--color-neutral-500));margin:0 0 1rem 0;">Select events to include. They appear in date order, two per row, showing the event image and date.</p>
<div id="nl-calendar-picker-list">
<div style="text-align: center; padding: 1.5rem; color: rgb(var(--color-neutral-500));">Loading events...</div>
</div>
<div style="margin-top:1.25rem;display:flex;gap:0.75rem;justify-content:flex-end;flex-wrap:wrap;align-items:center;">
<button onclick="nlCalendarToggleAll()" class="btn btn-secondary btn-sm" id="nl-cal-toggle-all-btn">Deselect All</button>
<button onclick="insertNlCalendarBlock()" class="btn btn-primary">Insert Calendar</button>
</div>
</div>
</div>

<!-- Preview Modal -->
<div id="nl-preview-modal" class="nl-modal" style="display: none;">
<div class="nl-modal-box" style="max-width: min(900px, 96vw); width: 100%;">
<div class="admin-flex-between" style="margin-bottom: 1rem;">
<h3 class="admin-m-0">Email Preview</h3>
<button onclick="closeNlPreview()" class="btn btn-secondary btn-sm">Close</button>
</div>
<iframe id="nl-preview-frame" style="width: 100%; height: min(82vh, 700px); border: 1px solid rgb(var(--color-neutral-300)); border-radius: 8px; background: white;"></iframe>
</div>
</div>

<!-- Schedule Modal -->
<div id="nl-schedule-modal" class="nl-modal" style="display: none;">
<div class="nl-modal-box" style="max-width:440px;">
<div class="admin-flex-between admin-mb-2">
<h3 class="admin-m-0">Schedule Newsletter</h3>
<button onclick="nlCloseScheduleModal()" class="btn btn-secondary btn-sm">Cancel</button>
</div>
<p style="font-size:0.875rem;color:rgb(var(--color-neutral-500));margin:0 0 1.25rem 0;">Choose when to send this newsletter. The daily job at 2 AM UTC will dispatch it automatically.</p>
<div class="form-group">
<label class="form-label">Send At</label>
<input type="datetime-local" id="nl-schedule-datetime" class="form-input">
</div>
<div style="display:flex;gap:0.75rem;justify-content:flex-end;margin-top:1.25rem;">
<button onclick="nlCloseScheduleModal()" class="btn btn-secondary">Cancel</button>
<button onclick="nlConfirmSchedule()" class="btn btn-primary" id="nl-schedule-confirm-btn">Schedule</button>
</div>
</div>
</div>
</div>

<!-- Blog Tab -->
<div id="blog-tab" class="tab-content" style="display: none;">
<div id="blog-health-banner" class="blog-health-banner" style="display:none;"></div>
<div class="admin-flex-between admin-mb-2">
<h2 id="admin-section-blog" class="admin-section-heading admin-m-0">Blog <a href="#blog" class="admin-permalink" aria-label="Link to blog">#</a></h2>
<div style="display:flex;gap:0.75rem;align-items:center;">
  <button type="button" onclick="blogNewPost()" class="btn btn-secondary btn-sm">New Post</button>
  <span id="blog-status-badge" class="nl-badge" style="display:none;"></span>
</div>
</div>

<div class="admin-grid-2 admin-mb-2" style="gap: 1.5rem; align-items: start;">
<div class="card card-compact">
<h3 class="admin-m-0 admin-mb-1">Posts</h3>
<div id="blog-posts-list">
  <div class="blog-empty-text" style="text-align:center;padding:1.5rem;">Loading...</div>
</div>
</div>

<div class="card card-compact">
<input type="hidden" id="blog-post-id">
<div class="admin-grid-2 admin-mb-1">
<div>
<label class="form-label">Title *</label>
<input type="text" id="blog-title" class="form-input" placeholder="Post title">
</div>
<div>
<label class="form-label">URL Slug *</label>
<input type="text" id="blog-slug" class="form-input" style="font-family: monospace;">
</div>
</div>

<div class="admin-mb-1">
<label class="form-label">Excerpt</label>
<textarea id="blog-excerpt" rows="2" class="form-textarea" placeholder="Short summary for list cards"></textarea>
</div>

<div class="admin-grid-2 admin-mb-1">
<div>
<label class="form-label">Publish Date</label>
<input type="datetime-local" id="blog-published-at" class="form-input">
</div>
<div></div>
</div>

<div class="admin-grid-2 admin-mb-1">
<div>
<label class="form-label">Card image</label>
<p class="blog-help-text">Shown on blog list cards. Crop to 400×238.</p>
<button type="button" onclick="document.getElementById('blog-card-upload').click()" class="btn btn-secondary btn-sm">Upload &amp; crop card</button>
<input type="file" id="blog-card-upload" accept="image/*" style="display:none;">
<input type="url" id="blog-featured-image-card" class="form-input" placeholder="Or paste card image URL" style="margin-top:0.5rem;">
<div id="blog-card-preview" style="margin-top:0.5rem;"></div>
</div>
<div>
<label class="form-label">Cover image</label>
<p class="blog-help-text">Wide hero at the top of the post. Crop to 885×300.</p>
<button type="button" onclick="document.getElementById('blog-cover-upload').click()" class="btn btn-secondary btn-sm">Upload &amp; crop cover</button>
<input type="file" id="blog-cover-upload" accept="image/*" style="display:none;">
<input type="hidden" id="blog-featured-image" value="">
<input type="url" id="blog-featured-image-hero" class="form-input" placeholder="Or paste cover image URL" style="margin-top:0.5rem;">
<div id="blog-cover-preview" style="margin-top:0.5rem;"></div>
</div>
</div>

<div class="admin-grid-2 admin-mb-1">
<div>
<label class="form-label">SEO Description</label>
<input type="text" id="blog-seo-description" class="form-input">
</div>
<div>
<label class="form-label">SEO Image URL</label>
<p class="blog-help-text">Used for Google Images and link previews. Leave blank to use the cover image automatically.</p>
<input type="url" id="blog-seo-image" class="form-input" placeholder="https://... (optional)">
</div>
</div>

<div class="admin-mb-1">
<label class="form-label">Tags</label>
<div id="blog-tags-chips" class="admin-category-container"></div>
<div class="admin-flex" style="margin-top:0.5rem;">
<input type="text" id="blog-tags-input" list="blog-tags-suggestions" placeholder="Add tag..." class="form-input" style="flex:1;">
<button type="button" onclick="blogAddChip('tags')" class="btn btn-primary" style="padding:0.75rem 1.5rem;">Add</button>
</div>
<datalist id="blog-tags-suggestions"></datalist>
</div>

<div class="admin-mb-1">
<label class="form-label">Categories</label>
<div id="blog-categories-chips" class="admin-category-container"></div>
<div class="admin-flex" style="margin-top:0.5rem;">
<input type="text" id="blog-categories-input" list="blog-categories-suggestions" placeholder="Add category..." class="form-input" style="flex:1;">
<button type="button" onclick="blogAddChip('categories')" class="btn btn-primary" style="padding:0.75rem 1.5rem;">Add</button>
</div>
<datalist id="blog-categories-suggestions"></datalist>
</div>

<div class="admin-mb-1">
<label class="form-label">Series</label>
<div id="blog-series-chips" class="admin-category-container"></div>
<div class="admin-flex" style="margin-top:0.5rem;">
<input type="text" id="blog-series-input" list="blog-series-suggestions" placeholder="Add series..." class="form-input" style="flex:1;">
<button type="button" onclick="blogAddChip('series')" class="btn btn-primary" style="padding:0.75rem 1.5rem;">Add</button>
</div>
<datalist id="blog-series-suggestions"></datalist>
</div>

<div class="admin-mb-1">
<label class="form-label">Authors</label>
<div id="blog-authors-chips" class="admin-category-container"></div>
<div class="admin-flex" style="margin-top:0.5rem;">
<input type="text" id="blog-authors-input" list="blog-authors-suggestions" placeholder="Author slug (e.g. nick)" class="form-input" style="flex:1;">
<button type="button" onclick="blogAddChip('authors')" class="btn btn-primary" style="padding:0.75rem 1.5rem;">Add</button>
</div>
<datalist id="blog-authors-suggestions"></datalist>
<div id="blog-author-meta-panel" class="blog-meta-panel" style="display:none;">
  <p class="blog-help-text">New author — add their display name here, then set photo and bio in the <strong>Authors</strong> section below.</p>
  <div>
    <label class="form-label">Display name</label>
    <input type="text" id="blog-author-name" class="form-input">
  </div>
</div>
</div>

<div class="form-group">
<label class="form-label">Post Body</label>
<div id="blog-quill-wrap">
<div id="blog-toolbar">
<span class="ql-formats"><select class="ql-header"><option selected></option><option value="1">Heading 1</option><option value="2">Heading 2</option><option value="3">Heading 3</option></select></span>
<span class="ql-formats"><button class="ql-bold"></button><button class="ql-italic"></button><button class="ql-underline"></button></span>
<span class="ql-formats"><button class="ql-list" value="bullet"></button><button class="ql-list" value="ordered"></button></span>
<span class="ql-formats"><button class="ql-link"></button></span>
</div>
<div class="blog-media-bar">
<span class="blog-media-bar-label">Body images</span>
<button type="button" onclick="blogInsertImageUpload()" class="btn btn-secondary btn-sm">Upload image</button>
<button type="button" onclick="blogInsertImageUrl()" class="btn btn-secondary btn-sm">Paste URL</button>
<input type="file" id="blog-inline-image-upload" accept="image/*" style="display:none;">
</div>
<div id="blog-editor"></div>
</div>
</div>

<div class="admin-flex" style="justify-content:flex-end;gap:1rem;flex-wrap:wrap;align-items:center;margin-top:1rem;">
<span id="blog-save-status" class="nl-draft-status"></span>
<button type="button" onclick="blogPreview()" class="btn btn-secondary">Preview</button>
<button type="button" onclick="blogSaveDraft()" class="btn btn-secondary" id="blog-save-btn">Save Draft</button>
<button type="button" onclick="blogPublish()" class="btn btn-primary" id="blog-publish-btn">Publish</button>
<button type="button" onclick="blogSyncCdn()" class="btn btn-secondary" id="blog-sync-cdn-btn">Rebuild CDN</button>
<button type="button" onclick="blogUnpublish()" class="btn btn-secondary" id="blog-unpublish-btn" style="display:none;">Unpublish</button>
<button type="button" onclick="blogDeletePost()" class="btn btn-secondary" id="blog-delete-btn" style="display:none;">Delete</button>
</div>
<div id="blog-action-result" style="display:none;margin-top:1rem;"></div>
</div>
</div>

<div class="card card-compact admin-mb-2" style="margin-top:1.5rem;">
<h3 id="admin-section-blog-authors" class="admin-m-0 admin-mb-1">Authors <a href="#blog-authors" class="admin-permalink" aria-label="Link to authors">#</a></h3>
<p class="blog-help-text blog-help-text--spaced">Profile photos and bios appear on article bylines and each author&apos;s page at <code>/posts/author/slug/</code>.</p>

<div class="admin-grid-2" style="gap:1.5rem;align-items:start;">
<div>
<div class="admin-flex-between admin-mb-1">
<strong style="font-size:0.95rem;">All authors</strong>
<button type="button" onclick="blogNewAuthor()" class="btn btn-secondary btn-sm">Add author</button>
</div>
<div id="blog-authors-admin-list">
  <div class="blog-empty-text" style="text-align:center;padding:1rem;">Loading...</div>
</div>
</div>

<div id="blog-author-admin-form" class="card card-compact blog-author-form" style="display:none;">
<input type="hidden" id="blog-author-admin-editing" value="0">
<div class="admin-mb-1">
<label class="form-label">Slug *</label>
<input type="text" id="blog-author-admin-slug" class="form-input" placeholder="e.g. nick" style="font-family:monospace;">
<small class="admin-text-small">Used in URLs: /posts/author/<em>slug</em>/</small>
</div>
<div class="admin-mb-1">
<label class="form-label">Display name *</label>
<input type="text" id="blog-author-admin-name" class="form-input" placeholder="Nick Calamaro">
</div>
<div class="admin-mb-1">
<label class="form-label">Profile photo</label>
<button type="button" onclick="document.getElementById('blog-author-avatar-upload').click()" class="btn btn-secondary btn-sm">Upload &amp; crop photo</button>
<input type="file" id="blog-author-avatar-upload" accept="image/*" style="display:none;">
<input type="url" id="blog-author-admin-image" class="form-input" placeholder="Or paste image URL" style="margin-top:0.5rem;">
<div id="blog-author-admin-preview" style="margin-top:0.5rem;"></div>
</div>
<div class="admin-mb-1">
<label class="form-label">Short bio</label>
<textarea id="blog-author-admin-bio" rows="4" class="form-textarea" placeholder="A few sentences about this author…"></textarea>
</div>
<div class="form-group">
<label class="form-label">Custom HTML (author page only)</label>
<textarea id="blog-author-admin-custom-html" rows="5" class="form-textarea" placeholder="Optional embeds (e.g. Ko-fi widget). Shown on /posts/author/slug/ below the profile." style="font-family:monospace;font-size:0.85rem;"></textarea>
<p class="admin-text-small admin-m-0">Trusted HTML only — scripts and widgets are allowed. Leave blank to hide.</p>
</div>
<div class="admin-flex" style="gap:0.75rem;flex-wrap:wrap;">
<button type="button" onclick="blogSaveAuthor()" class="btn btn-primary" id="blog-author-save-btn">Save author</button>
<button type="button" onclick="blogCancelAuthorEdit()" class="btn btn-secondary">Cancel</button>
<button type="button" onclick="blogDeleteAuthor()" class="btn btn-secondary" id="blog-author-delete-btn" style="display:none;">Delete</button>
</div>
<div id="blog-author-admin-result" style="display:none;margin-top:0.75rem;font-size:0.9rem;"></div>
</div>
</div>
</div>

<div id="blog-preview-modal" class="nl-modal" style="display:none;">
<div class="nl-modal-box" style="max-width:min(900px,96vw);width:100%;">
<div class="admin-flex-between" style="margin-bottom:1rem;">
<h3 class="admin-m-0">Post Preview</h3>
<button onclick="blogClosePreview()" class="btn btn-secondary btn-sm">Close</button>
</div>
<iframe id="blog-preview-frame" style="width:100%;height:min(82vh,700px);border:1px solid rgb(var(--color-neutral-300));border-radius:8px;background:white;"></iframe>
</div>
</div>
</div>

</div>

<style>
/* Button styles for dynamically generated items */
.btn-edit { padding: 0.5rem 1rem; background: rgb(var(--color-primary-600)); color: white; border: none; border-radius: 6px; cursor: pointer; transition: all 0.2s; }
.dark .btn-edit { background: rgb(var(--color-primary-500)); }
.btn-edit:hover { background: rgb(var(--color-primary-700)); }
.dark .btn-edit:hover { background: rgb(var(--color-primary-600)); }
.btn-duplicate { padding: 0.5rem 1rem; background: rgb(var(--color-neutral-600)); color: white; border: none; border-radius: 6px; cursor: pointer; transition: all 0.2s; }
.dark .btn-duplicate { background: rgb(var(--color-neutral-500)); }
.btn-duplicate:hover { background: rgb(var(--color-neutral-700)); }
.dark .btn-duplicate:hover { background: rgb(var(--color-neutral-600)); }
.btn-delete { padding: 0.5rem 1rem; background: rgb(var(--color-neutral-200)); border: none; border-radius: 6px; cursor: pointer; transition: all 0.2s; }
.dark .btn-delete { background: rgb(var(--color-neutral-700)); color: rgb(var(--color-neutral-200)); }
.btn-delete:hover { background: #fee; color: #c00; }
.dark .btn-delete:hover { background: rgba(220, 38, 38, 0.2); color: #fca5a5; }
.btn-receive-stock { padding: 0.5rem 1rem; background: rgb(var(--color-primary-600)); color: white; border: none; border-radius: 6px; cursor: pointer; transition: all 0.2s; }
.btn-receive-stock:hover { background: rgb(var(--color-primary-700)); }
.btn-write-off { padding: 0.5rem 1rem; background: rgb(var(--color-neutral-200)); border: none; border-radius: 6px; cursor: pointer; transition: all 0.2s; }
.dark .btn-write-off { background: rgb(var(--color-neutral-700)); color: rgb(var(--color-neutral-200)); }
.btn-write-off:hover { background: rgb(var(--color-neutral-300)); }
.btn-index { padding: 0.5rem 1rem; background: #059669; color: white; border: none; border-radius: 6px; cursor: pointer; transition: all 0.2s; font-size: 0.85rem; }
.dark .btn-index { background: #10b981; }
.btn-index:hover { background: #047857; }
.dark .btn-index:hover { background: #059669; }
.btn-index:disabled { opacity: 0.5; cursor: not-allowed; }
.btn-copy { padding: 0.5rem 1rem; background: rgb(var(--color-neutral-200)); color: rgb(var(--color-neutral-800)); border: none; border-radius: 6px; cursor: pointer; transition: all 0.2s; font-size: 0.85rem; font-weight: 600; }
.dark .btn-copy { background: rgb(var(--color-neutral-700)); color: rgb(var(--color-neutral-200)); }
.btn-copy:hover { background: rgb(var(--color-neutral-300)); }
.dark .btn-copy:hover { background: rgb(var(--color-neutral-600)); }

/* Newsletter Builder */
.nl-badge { display: inline-flex; align-items: center; gap: 0.5rem; padding: 0.5rem 1rem; background: rgb(var(--color-primary-50)); border: 1px solid rgb(var(--color-primary-200)); border-radius: 8px; font-size: 0.875rem; font-weight: 600; color: rgb(var(--color-primary-700)); }
.dark .nl-badge { background: rgba(var(--color-primary-900), 0.2); border-color: rgba(var(--color-primary-700), 0.4); color: rgb(var(--color-primary-300)); }
.nl-tb-btn { padding: 4px 10px; font-size: 0.8rem; border: 1px solid rgb(var(--color-neutral-300)); background: white; border-radius: 4px; cursor: pointer; font-weight: 500; color: rgb(var(--color-neutral-700)); line-height: 1.4; }
.dark .nl-tb-btn { background: rgb(var(--color-neutral-800)); border-color: rgb(var(--color-neutral-600)); color: rgb(var(--color-neutral-300)); }
.nl-tb-btn:hover { background: rgb(var(--color-neutral-100)); }
.dark .nl-tb-btn:hover { background: rgb(var(--color-neutral-700)); }
.nl-tb-product-btn { background: rgb(var(--color-primary-600)) !important; color: white !important; border-color: rgb(var(--color-primary-600)) !important; }
.nl-tb-product-btn:hover { background: rgb(var(--color-primary-700)) !important; }
.nl-tb-event-btn { background: rgb(var(--color-secondary-600)) !important; color: white !important; border-color: rgb(var(--color-secondary-600)) !important; }
.nl-tb-event-btn:hover { background: rgb(var(--color-secondary-700)) !important; }
.nl-tb-calendar-btn { background: #312e81 !important; color: white !important; border-color: #312e81 !important; }
.nl-tb-calendar-btn:hover { background: #3730a3 !important; }
.nl-extra-fmts { border-left: 1px solid rgb(var(--color-neutral-200)); padding-left: 8px; margin-left: 4px; display: inline-flex; gap: 4px; align-items: center; vertical-align: middle; }
.dark .nl-extra-fmts { border-left-color: rgb(var(--color-neutral-700)); }
/* Quill snow forces every toolbar <button> to float:left; width:28px; height:24px, which clumps the
   custom buttons into 28px slivers. Re-assert their box with ID-scoped selectors (which beat
   .ql-snow .ql-toolbar button) and lay the toolbar out as wrapping flex rows. */
#nl-quill-wrap #nl-toolbar, #wl-quill-wrap #wl-toolbar { display: flex; flex-wrap: wrap; align-items: center; row-gap: 6px; }
#nl-toolbar .ql-formats, #wl-toolbar .ql-formats { display: inline-flex !important; align-items: center; margin-right: 12px; }
#nl-toolbar .nl-extra-fmts, #wl-toolbar .nl-extra-fmts { display: inline-flex !important; margin-right: 0; }
#nl-toolbar .nl-tb-btn, #wl-toolbar .nl-tb-btn {
  float: none; width: auto; height: auto; display: inline-block;
  padding: 4px 10px; font-size: 0.8rem; line-height: 1.4;
  border: 1px solid rgb(var(--color-neutral-300)); border-radius: 4px;
  background: white; color: rgb(var(--color-neutral-700));
  font-weight: 500; cursor: pointer; white-space: nowrap; position: relative;
}
#nl-toolbar .nl-tb-btn:hover, #wl-toolbar .nl-tb-btn:hover { background: rgb(var(--color-neutral-100)); }
.dark #nl-toolbar .nl-tb-btn, .dark #wl-toolbar .nl-tb-btn { background: rgb(var(--color-neutral-800)); border-color: rgb(var(--color-neutral-600)); color: rgb(var(--color-neutral-300)); }
.dark #nl-toolbar .nl-tb-btn:hover, .dark #wl-toolbar .nl-tb-btn:hover { background: rgb(var(--color-neutral-700)); }
.nl-btn-embed, .nl-copy-embed { margin: 20px 0; }
#nl-editor .nl-copy-btn, #wl-editor .nl-copy-btn { cursor: pointer; }
/* Narrow editor viewport: promo code and card titles take the full width, copy button and
   card buttons drop below as full-width blocks (matches the small-screen email layout) */
@media only screen and (max-width:680px){
  #nl-editor .nl-copy-inner, #wl-editor .nl-copy-inner{flex-direction:column!important;align-items:stretch!important;gap:10px!important;text-align:center!important;}
  #nl-editor .nl-copy-code, #wl-editor .nl-copy-code{font-size:18px!important;overflow-wrap:anywhere!important;}
  #nl-editor .nl-copy-btn, #wl-editor .nl-copy-btn{width:100%!important;box-sizing:border-box!important;padding:12px 14px!important;font-size:15px!important;}
  #nl-editor .nl-btn-embed a, #wl-editor .nl-btn-embed a{display:block!important;text-align:center!important;box-sizing:border-box!important;}
  #nl-editor .nl-card-btn, #wl-editor .nl-card-btn{display:block!important;text-align:center!important;}
}
.nl-modal { position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.6); z-index: 9999; display: flex; align-items: center; justify-content: center; padding: 1rem; }
.nl-modal-box { background: rgb(var(--color-neutral)); border-radius: 12px; padding: 1.5rem; max-width: 560px; width: 100%; max-height: 80vh; overflow-y: auto; }
.dark .nl-modal-box { background: rgb(var(--color-neutral-800)); }
.nl-event-pick-card { border: 1px solid rgb(var(--color-neutral-200)); border-radius: 8px; padding: 0.75rem; display: flex; gap: 0.75rem; align-items: center; cursor: pointer; transition: all 0.15s; margin-bottom: 0.5rem; }
.dark .nl-event-pick-card { border-color: rgb(var(--color-neutral-700)); }
.nl-event-pick-card:hover { border-color: rgb(var(--color-primary-400)); background: rgb(var(--color-primary-50)); }
.dark .nl-event-pick-card:hover { background: rgba(var(--color-primary-900), 0.2); }
.nl-event-pick-img { width: 64px; height: 48px; object-fit: cover; border-radius: 4px; flex-shrink: 0; background: rgb(var(--color-neutral-100)); }
.nl-event-pick-title { font-weight: 600; font-size: 0.9rem; color: rgb(var(--color-neutral-900)); }
.dark .nl-event-pick-title { color: rgb(var(--color-neutral-100)); }
.nl-event-pick-date { font-size: 0.8rem; color: rgb(var(--color-neutral-500)); margin-top: 2px; }
.nl-draft-status { font-size: 0.8rem; color: rgb(var(--color-neutral-400)); font-style: italic; transition: opacity 0.4s; }
.nl-draft-status.saved { color: rgb(var(--color-success-600)); font-style: normal; }
.nl-draft-banner { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: 11px 15px; border-radius: 8px; margin-bottom: 1rem; font-size: 0.875rem; flex-wrap: wrap; }
.nl-draft-banner.nl-banner-restored { background: #f0fdf4; border: 1px solid #bbf7d0; color: #166534; }
.nl-draft-banner.nl-banner-available { background: #eff6ff; border: 1px solid #bfdbfe; color: #1e40af; }
.dark .nl-draft-banner.nl-banner-restored { background: rgba(22,101,52,0.15); border-color: rgba(134,239,172,0.25); color: rgb(var(--color-success-300)); }
.dark .nl-draft-banner.nl-banner-available { background: rgba(30,64,175,0.12); border-color: rgba(147,197,253,0.3); color: rgb(var(--color-primary-300)); }
.nl-draft-discard-btn { background: none; border: none; cursor: pointer; font-size: 0.8rem; text-decoration: underline; padding: 0; opacity: 0.75; color: inherit; }
.nl-draft-discard-btn:hover { opacity: 1; }
/* Saved newsletters panel */
.nl-newsletters-panel { background: rgb(var(--color-neutral-50)); border: 1px solid rgb(var(--color-neutral-200)); border-radius: 10px; padding: 1rem; margin-bottom: 1rem; max-height: 360px; overflow-y: auto; }
.dark .nl-newsletters-panel { background: rgb(var(--color-neutral-800)); border-color: rgb(var(--color-neutral-700)); }
.nl-saved-item { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: 0.75rem 0.875rem; border: 1px solid rgb(var(--color-neutral-200)); border-radius: 8px; margin-bottom: 0.5rem; background: white; flex-wrap: wrap; }
.nl-saved-item:last-child { margin-bottom: 0; }
.dark .nl-saved-item { background: rgb(var(--color-neutral-900)); border-color: rgb(var(--color-neutral-700)); }
.nl-saved-item-active { border-color: rgb(var(--color-primary-400)); background: rgb(var(--color-primary-50)) !important; }
.dark .nl-saved-item-active { border-color: rgba(var(--color-primary-500),0.5); background: rgba(var(--color-primary-900),0.25) !important; }
.nl-saved-item-subject { font-weight: 600; font-size: 0.9rem; color: rgb(var(--color-neutral-900)); margin-bottom: 3px; }
.dark .nl-saved-item-subject { color: rgb(var(--color-neutral-100)); }
.nl-saved-item-meta { font-size: 0.78rem; color: rgb(var(--color-neutral-500)); }
.nl-saved-item-actions { display: flex; gap: 0.5rem; flex-shrink: 0; flex-wrap: wrap; }
.nl-status-badge { display: inline-block; padding: 2px 8px; border-radius: 12px; font-size: 0.72rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; }
.nl-status-draft { background: rgb(var(--color-neutral-200)); color: rgb(var(--color-neutral-600)); }
.nl-status-scheduled { background: #dbeafe; color: #1d4ed8; }
.nl-status-sent { background: #dcfce7; color: #15803d; }
.nl-status-failed { background: #fee2e2; color: #dc2626; }
.dark .nl-status-draft { background: rgb(var(--color-neutral-700)); color: rgb(var(--color-neutral-300)); }
.dark .nl-status-scheduled { background: rgba(29,78,216,0.2); color: #93c5fd; }
.dark .nl-status-sent { background: rgba(21,128,61,0.2); color: #86efac; }
.dark .nl-status-failed { background: rgba(220,38,38,0.2); color: #fca5a5; }
.nl-send-result { padding: 1rem 1.25rem; border-radius: 8px; margin-top: 1rem; font-size: 0.9rem; }
.nl-send-result.nl-success { background: rgb(var(--color-success-50)); border: 1px solid rgb(var(--color-success-200)); color: rgb(var(--color-success-700)); }
.nl-send-result.nl-error { background: rgb(var(--color-danger-50)); border: 1px solid rgb(var(--color-danger-200)); color: rgb(var(--color-danger-700)); }
#nl-quill-wrap, #blog-quill-wrap { border: 1px solid rgb(var(--color-neutral-300)); border-radius: 6px; overflow: hidden; }
.dark #nl-quill-wrap, .dark #blog-quill-wrap { border-color: rgb(var(--color-neutral-600)); }
#nl-quill-wrap .ql-toolbar.ql-snow, #blog-quill-wrap .ql-toolbar.ql-snow { background: rgb(var(--color-neutral-50)); border: none; border-bottom: 1px solid rgb(var(--color-neutral-200)); flex-wrap: wrap; padding: 6px 8px; }
.dark #nl-quill-wrap .ql-toolbar.ql-snow, .dark #blog-quill-wrap .ql-toolbar.ql-snow { background: rgb(var(--color-neutral-900)); border-bottom-color: rgb(var(--color-neutral-700)); }
.blog-media-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.75rem;
  padding: 0.625rem 0.875rem;
  background: rgb(var(--color-neutral-50));
  border-bottom: 1px solid rgb(var(--color-neutral-200));
}
.dark .blog-media-bar {
  background: rgb(var(--color-neutral-900));
  border-bottom-color: rgb(var(--color-neutral-700));
}
.blog-media-bar-label {
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: rgb(var(--color-neutral-500));
  margin-right: 0.125rem;
  white-space: nowrap;
}
.blog-media-bar .btn {
  white-space: nowrap;
  flex-shrink: 0;
}
#nl-quill-wrap .ql-container.ql-snow, #blog-quill-wrap .ql-container.ql-snow { border: none; font-family: inherit; }
#nl-quill-wrap .ql-editor, #blog-quill-wrap .ql-editor { min-height: 300px; font-size: 1rem; line-height: 1.7; padding: 1rem; color: rgb(var(--color-neutral-900)); }
#blog-quill-wrap .ql-editor img {
  display: block;
  width: 100%;
  max-width: 100%;
  height: auto;
  border-radius: 10px;
  margin: 0;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.06);
}
#blog-quill-wrap .ql-editor .blog-inline-figure {
  margin: 1.75rem 0;
  padding: 0;
  cursor: pointer;
  border-radius: 10px;
  transition: box-shadow 0.15s ease;
}
#blog-quill-wrap .ql-editor .blog-inline-figure:hover {
  box-shadow: 0 0 0 2px rgb(var(--color-primary-400));
}
#blog-quill-wrap .ql-editor .blog-inline-figure img {
  pointer-events: none;
}
#blog-quill-wrap .ql-editor .blog-inline-figure figcaption {
  margin-top: 0.5rem;
  font-size: 0.9rem;
  font-style: italic;
  color: rgb(var(--color-neutral-500));
  text-align: center;
  line-height: 1.5;
}
.dark #nl-quill-wrap .ql-editor, .dark #blog-quill-wrap .ql-editor { color: rgb(var(--color-neutral-100)); background: rgb(var(--color-neutral-800)); }
.dark #nl-quill-wrap .ql-stroke, .dark #blog-quill-wrap .ql-stroke { stroke: rgb(var(--color-neutral-400)) !important; }
.dark #nl-quill-wrap .ql-fill, .dark #blog-quill-wrap .ql-fill { fill: rgb(var(--color-neutral-400)) !important; }
.dark #nl-quill-wrap .ql-picker, .dark #blog-quill-wrap .ql-picker { color: rgb(var(--color-neutral-300)); }
.dark #nl-quill-wrap .ql-picker-options, .dark #blog-quill-wrap .ql-picker-options { background: rgb(var(--color-neutral-800)); border-color: rgb(var(--color-neutral-600)); color: rgb(var(--color-neutral-200)); }

/* Blog admin tab — dark mode */
.blog-health-banner {
  margin-bottom: 1rem;
  padding: 0.875rem 1rem;
  border-radius: 8px;
  border: 1px solid rgb(var(--color-neutral-300));
  background: rgb(var(--color-neutral-50));
  color: rgb(var(--color-neutral-800));
  font-size: 0.95rem;
}
.dark .blog-health-banner {
  background: rgb(var(--color-neutral-800));
  border-color: rgb(var(--color-neutral-600));
  color: rgb(var(--color-neutral-200));
}
.blog-health-banner--warning {
  border-color: rgb(var(--color-primary-300));
  background: rgb(var(--color-primary-50));
  color: rgb(var(--color-primary-900));
}
.dark .blog-health-banner--warning {
  background: rgba(var(--color-primary-900), 0.25);
  border-color: rgba(var(--color-primary-500), 0.45);
  color: rgb(var(--color-primary-200));
}
.blog-help-text {
  margin: 0 0 0.5rem;
  font-size: 0.85rem;
  color: rgb(var(--color-neutral-500));
}
.blog-help-text--spaced {
  margin-bottom: 1rem;
  font-size: 0.9rem;
}
.dark .blog-help-text {
  color: rgb(var(--color-neutral-400));
}
.dark .blog-help-text strong {
  color: rgb(var(--color-neutral-100));
}
.blog-meta-panel {
  margin-top: 1rem;
  padding: 1rem;
  border: 1px solid rgb(var(--color-neutral-200));
  border-radius: 8px;
}
.dark .blog-meta-panel {
  background: rgb(var(--color-neutral-900));
  border-color: rgb(var(--color-neutral-600));
}
.dark .blog-author-form {
  background: rgb(var(--color-neutral-800)) !important;
}
.dark #blog-tab {
  color: rgb(var(--color-neutral-100));
}
.dark #blog-tab h2,
.dark #blog-tab h3,
.dark #blog-tab .admin-section-heading {
  color: rgb(var(--color-neutral-100));
}
.dark #blog-tab .item-card strong {
  color: rgb(var(--color-neutral-100));
}
.dark #blog-tab code {
  color: rgb(var(--color-primary-300));
  background: rgba(var(--color-neutral-700), 0.6);
  padding: 0.1em 0.35em;
  border-radius: 4px;
}
.blog-post-slug-meta {
  font-size: 0.875rem;
  color: rgb(var(--color-neutral-600));
  margin-top: 0.25rem;
}
.blog-post-date {
  font-size: 0.8rem;
  color: rgb(var(--color-neutral-500));
  margin-top: 0.25rem;
}
.dark .blog-post-slug-meta {
  color: rgb(var(--color-neutral-400));
}
.dark .blog-post-date {
  color: rgb(var(--color-neutral-500));
}
.blog-post-status--published {
  color: #059669;
  font-weight: 600;
}
.blog-post-status--draft {
  color: #64748b;
  font-weight: 600;
}
.dark .blog-post-status--published {
  color: #34d399;
}
.dark .blog-post-status--draft {
  color: rgb(var(--color-neutral-400));
}
.blog-author-slug {
  font-size: 0.8rem;
  color: rgb(var(--color-neutral-500));
  font-family: monospace;
}
.blog-author-bio-preview {
  font-size: 0.8rem;
  color: rgb(var(--color-neutral-500));
  margin-top: 0.25rem;
  line-height: 1.4;
}
.dark .blog-author-slug,
.dark .blog-author-bio-preview {
  color: rgb(var(--color-neutral-400));
}
.blog-empty-text {
  color: rgb(var(--color-neutral-500));
}
.dark .blog-empty-text {
  color: rgb(var(--color-neutral-400));
}
.blog-admin-result {
  margin-top: 0.75rem;
  font-size: 0.9rem;
}
.blog-admin-result--success {
  color: #059669;
}
.blog-admin-result--error {
  color: #b91c1c;
}
.dark .blog-admin-result--success {
  color: rgb(var(--color-success-400));
}
.dark .blog-admin-result--error {
  color: rgb(var(--color-danger-400));
}
.dark .nl-send-result.nl-success {
  background: rgba(var(--color-success-900), 0.2);
  border-color: rgba(var(--color-success-700), 0.35);
  color: rgb(var(--color-success-300));
}
.dark .nl-send-result.nl-error {
  background: rgba(var(--color-danger-900), 0.2);
  border-color: rgba(var(--color-danger-700), 0.35);
  color: rgb(var(--color-danger-300));
}
.dark .nl-draft-status.saved {
  color: rgb(var(--color-success-400));
}
/* Quill body — override pasted inline dark text in dark mode */
.dark #blog-quill-wrap .ql-editor :where(p, li, ol, ul, span, div, blockquote, h1, h2, h3, h4, h5, h6, strong, em, b, i, u) {
  color: rgb(var(--color-neutral-100)) !important;
}
.dark #blog-quill-wrap .ql-editor a {
  color: rgb(var(--color-primary-400)) !important;
}
.dark #blog-quill-wrap .ql-editor .blog-inline-figure figcaption {
  color: rgb(var(--color-neutral-400)) !important;
}
.dark #blog-quill-wrap .ql-editor.ql-blank::before {
  color: rgb(var(--color-neutral-500));
}

.nl-event-card-embed, .nl-product-card-embed { margin: 16px 0; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden; }
.nl-event-card-embed .nl-event-card-img-wrap { background: #f1f5f9; line-height: 0; font-size: 0; }
.nl-event-card-embed .nl-event-card-img-wrap img { width: 100%; height: auto; display: block; }
/* Keep loose pasted/linked images inside the editor frame (mirrors the email shell) */
#nl-editor .ql-editor img, #wl-editor .ql-editor img { max-width: 100%; height: auto; }
.nl-calendar-embed { margin: 16px 0; padding: 16px; background: #f8f9ff; border: 1px solid #dde0fa; border-radius: 10px; overflow: hidden; }
.nl-cal-check-card { border: 1px solid rgb(var(--color-neutral-200)); border-radius: 8px; padding: 0.625rem 0.875rem; display: flex; gap: 0.75rem; align-items: flex-start; margin-bottom: 0.5rem; cursor: pointer; transition: background 0.15s; }
.dark .nl-cal-check-card { border-color: rgb(var(--color-neutral-700)); }
.nl-cal-check-card:hover { background: rgb(var(--color-primary-50)); }
.dark .nl-cal-check-card:hover { background: rgba(var(--color-primary-900), 0.2); }
.nl-cal-check-card input[type="checkbox"] { flex-shrink: 0; accent-color: rgb(var(--color-primary-600)); width: 16px; height: 16px; margin-top: 3px; }
.nl-cal-card-title { font-weight: 600; font-size: 0.9rem; color: rgb(var(--color-neutral-900)); }
.dark .nl-cal-card-title { color: rgb(var(--color-neutral-100)); }
.nl-cal-card-date { font-size: 0.8rem; color: rgb(var(--color-neutral-500)); margin-top: 2px; }
</style>

<!-- Image Crop Modal -->
<div id="crop-modal">
<div class="crop-container">
<h2>Crop Image</h2>
<div class="crop-image-container">
<img id="crop-image" style="max-width: 100%;">
</div>
<div style="display: flex; flex-direction: column; gap: 1rem; margin-bottom: 1rem;">
<div style="display: flex; align-items: center; gap: 0.5rem;">
<label style="font-weight: 600; font-size: 0.875rem; min-width: 60px;">🔍 Zoom:</label>
<input type="range" id="crop-zoom" min="10" max="200" value="100" step="5" style="flex: 1; max-width: 300px;">
<span id="crop-zoom-value" style="font-size: 0.875rem; color: rgb(var(--color-neutral-600)); min-width: 50px;">100%</span>
</div>
<div style="display: flex; gap: 0.5rem; flex-wrap: wrap;">
<button id="crop-center-h" style="padding: 0.5rem 1rem; background: rgb(var(--color-neutral-100)); border: 1px solid rgb(var(--color-neutral-300)); border-radius: 6px; cursor: pointer;">↔️ Center H</button>
<button id="crop-center-v" style="padding: 0.5rem 1rem; background: rgb(var(--color-neutral-100)); border: 1px solid rgb(var(--color-neutral-300)); border-radius: 6px; cursor: pointer;">↕️ Center V</button>
<button id="crop-reset" style="padding: 0.5rem 1rem; background: rgb(var(--color-neutral-100)); border: 1px solid rgb(var(--color-neutral-300)); border-radius: 6px; cursor: pointer;">🔄 Reset</button>
<span style="padding: 0.5rem; color: rgb(var(--color-neutral-600)); font-size: 0.875rem; align-self: center;">💡 Drag crop box beyond image to extend background</span>
</div>
<div class="crop-bg-row">
<label style="font-weight: 600; font-size: 0.875rem; min-width: 60px;">🎨 Fill:</label>
<button type="button" class="crop-bg-btn active" data-bg="auto">Auto</button>
<button type="button" class="crop-bg-btn" data-bg="white">White</button>
<button type="button" class="crop-bg-btn" data-bg="pick" id="crop-bg-pick">🔍 Pick from image</button>
<span id="crop-bg-swatch" class="crop-bg-swatch" style="background: #ffffff; display: none;" title="Sampled colour"></span>
<span id="crop-bg-pick-hint" style="font-size: 0.78rem; color: rgb(var(--color-neutral-500)); display: none;">Click anywhere on the image to sample</span>
</div>
</div>
<div class="crop-actions">
<button id="crop-cancel" style="padding: 0.75rem 1.5rem; background: rgb(var(--color-neutral-200)); border: none; border-radius: 6px; cursor: pointer;">Cancel</button>
<button id="crop-confirm" style="padding: 0.75rem 1.5rem; background: rgb(var(--color-primary-600)); color: white; border: none; border-radius: 6px; cursor: pointer;">Crop & Upload</button>
</div>
</div>
</div>

<script>
const API_BASE = utils.getApiBase();
const BOOKINGS_API = 'https://dicebastionbookings-ofbbu.bunny.run';
const BLOG_API_BASE = (window.__BLOG_API_BASE || 'https://dicebastionblogger-yvfyf.bunny.run').replace(/\/+$/, '');
let sessionToken = null;
let currentUser = null;
let uploadedProductImage = null;
const PRODUCT_GALLERY_LIMIT = 8;
let productGalleryUrls = [];
/** After crop upload: { image_url, image_url_card, image_url_hero } or null */
let uploadedEventBundle = null;
let editingShopPromoId = null;

function adminJsonHeaders() {
return { 'Content-Type': 'application/json', 'X-Session-Token': sessionToken };
}

function escapeHtmlPromo(s) {
if (s == null) return '';
return String(s)
.replace(/&/g, '&amp;')
.replace(/</g, '&lt;')
.replace(/>/g, '&gt;')
.replace(/"/g, '&quot;');
}

function parseAdminGalleryUrls(raw) {
if (Array.isArray(raw)) {
return raw.map(function (url) { return String(url || '').trim(); }).filter(function (url) {
return /^https?:\/\//i.test(url);
});
}
if (typeof raw === 'string' && raw.trim()) {
try { return parseAdminGalleryUrls(JSON.parse(raw)); } catch (e) { return []; }
}
return [];
}

function renderProductGallery() {
const list = document.getElementById('product-gallery-list');
if (!list) return;
if (!productGalleryUrls.length) {
list.innerHTML = '';
return;
}
list.innerHTML = productGalleryUrls.map(function (url, i) {
const earlierDisabled = i === 0 ? ' disabled' : '';
const laterDisabled = i === productGalleryUrls.length - 1 ? ' disabled' : '';
return '<div class="product-gallery-admin-item">' +
'<img src="' + escapeHtmlPromo(url) + '" alt="" referrerpolicy="no-referrer">' +
'<div class="product-gallery-admin-actions">' +
'<button type="button" class="btn btn-secondary" data-gallery-earlier="' + i + '"' + earlierDisabled + '>Earlier</button>' +
'<button type="button" class="btn btn-secondary" data-gallery-later="' + i + '"' + laterDisabled + '>Later</button>' +
'<button type="button" class="btn btn-secondary" data-gallery-remove="' + i + '">Remove</button>' +
'</div></div>';
}).join('');
}

function addProductGalleryUrl(raw) {
const url = String(raw || '').trim();
if (!/^https?:\/\//i.test(url)) {
alert('Enter an image URL starting with https://');
return false;
}
const main = (uploadedProductImage || document.getElementById('product-image').value || '').trim();
if (main && url === main) {
alert('That image is already the main product image.');
return false;
}
if (productGalleryUrls.indexOf(url) !== -1) return true;
if (productGalleryUrls.length >= PRODUCT_GALLERY_LIMIT) {
alert('You can add up to 8 extra images.');
return false;
}
productGalleryUrls.push(url);
renderProductGallery();
return true;
}

function isoToDatetimeLocalPromo(iso) {
if (!iso) return '';
const d = new Date(iso);
if (Number.isNaN(d.getTime())) return '';
const pad = n => String(n).padStart(2, '0');
return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function parseShopPromoRulesJson(raw) {
try {
const o = typeof raw === 'string' ? JSON.parse(raw) : raw;
return o && typeof o === 'object' ? o : {};
} catch (_) {
return {};
}
}

function shopPromoRulesToFormFields(rulesRaw) {
const r = parseShopPromoRulesJson(rulesRaw);
document.getElementById('shop-promo-require-member').checked = !!r.require_active_membership;
document.getElementById('shop-promo-product-ids').value = Array.isArray(r.product_ids)
? r.product_ids.join(', ')
: '';
document.getElementById('shop-promo-categories').value = Array.isArray(r.categories)
? r.categories.join(', ')
: '';
document.getElementById('shop-promo-apply-scope').value =
r.apply_scope === 'whole_subtotal_if_any_match'
? 'whole_subtotal_if_any_match'
: 'eligible_lines';
}

async function loadShopPromoCodes() {
const host = document.getElementById('shop-promo-list');
if (!host || !sessionToken) return;
try {
const res = await fetch(`${API_BASE}/admin/promo-codes`, { headers: { 'X-Session-Token': sessionToken } });
if (!res.ok) throw new Error('list failed');
const data = await res.json();
const rows = data.promo_codes || [];
if (!rows.length) {
host.innerHTML = '<p style="color: rgb(var(--color-neutral-500));">No promo codes yet.</p>';
return;
}
host.innerHTML = rows.map(p => {
const rr = parseShopPromoRulesJson(p.rules_json);
const flags = [];
if (rr.require_active_membership) flags.push('members only');
if ((rr.product_ids || []).length) flags.push(`${rr.product_ids.length} products`);
if ((rr.categories || []).length) flags.push(`${rr.categories.length} categories`);
const disc = String(p.discount_type).includes('fixed')
? `${p.discount_value}p off`
: `${p.discount_value}% off`;
return `
<div class="item-card">
<div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:0.75rem;align-items:center;">
<div>
<h3 class="admin-m-0">${escapeHtmlPromo(p.code)}${p.label ? ' — ' + escapeHtmlPromo(p.label) : ''}</h3>
<p style="margin:0.35rem 0 0;font-size:0.875rem;color:rgb(var(--color-neutral-600));">${escapeHtmlPromo(disc)} · Uses ${Number(p.uses_count) || 0}${p.max_uses != null ? ' / ' + p.max_uses : ''}${Number(p.active) === 1 ? '' : ' · inactive'}</p>
${flags.length ? `<p style="margin:0.35rem 0 0;font-size:0.8rem;color:rgb(var(--color-primary-600));">${escapeHtmlPromo(flags.join(' · '))}</p>` : ''}
</div>
<div class="item-actions" style="margin-top:0;">
<button type="button" class="btn btn-secondary btn-sm" onclick="editShopPromo(${p.id})">Edit</button>
<button type="button" class="btn btn-secondary btn-sm" onclick="deleteShopPromo(${p.id}, ${JSON.stringify(String(p.code))})" style="color:#b91c1c;">Delete</button>
</div>
</div>
</div>`;
}).join('');
} catch (e) {
console.error(e);
host.innerHTML = '<p style="color:#c00;">Could not load promo codes.</p>';
}
}

function resetShopPromoForm() {
editingShopPromoId = null;
document.getElementById('shop-promo-form').reset();
document.getElementById('shop-promo-id').value = '';
document.getElementById('shop-promo-active').checked = true;
document.getElementById('shop-promo-require-member').checked = false;
document.getElementById('shop-promo-product-ids').value = '';
document.getElementById('shop-promo-categories').value = '';
document.getElementById('shop-promo-apply-scope').value = 'eligible_lines';
document.getElementById('shop-promo-discount-value').value = '10';
document.getElementById('shop-promo-cancel-btn').style.display = 'none';
}

async function editShopPromo(id) {
try {
const res = await fetch(`${API_BASE}/admin/promo-codes`, { headers: { 'X-Session-Token': sessionToken } });
const data = await res.json();
const p = (data.promo_codes || []).find(row => Number(row.id) === Number(id));
if (!p) {
alert('Promo not found');
return;
}
editingShopPromoId = id;
document.getElementById('shop-promo-id').value = id;
document.getElementById('shop-promo-code').value = p.code;
document.getElementById('shop-promo-label').value = p.label || '';
document.getElementById('shop-promo-discount-type').value = String(p.discount_type).includes('fixed')
? 'fixed_pence'
: 'percent';
document.getElementById('shop-promo-discount-value').value = String(p.discount_value);
document.getElementById('shop-promo-active').checked = Number(p.active) === 1;
document.getElementById('shop-promo-starts').value = isoToDatetimeLocalPromo(p.starts_at);
document.getElementById('shop-promo-ends').value = isoToDatetimeLocalPromo(p.ends_at);
document.getElementById('shop-promo-max-uses').value =
p.max_uses != null && p.max_uses !== '' ? String(p.max_uses) : '';
document.getElementById('shop-promo-min-subtotal').value =
p.min_subtotal_pence != null && p.min_subtotal_pence !== ''
? String(p.min_subtotal_pence)
: '';
shopPromoRulesToFormFields(p.rules_json);
document.getElementById('shop-promo-cancel-btn').style.display = 'inline-block';
document.getElementById('shop-promo-form').scrollIntoView({ behavior: 'smooth' });
const hint = document.getElementById('shop-promo-value-hint');
if (hint) {
hint.textContent = document.getElementById('shop-promo-discount-type').value === 'fixed_pence'
? 'Whole pence (e.g. 500 = £5.00) off eligible amount.'
: 'Percent (1–100) off eligible amount.';
}
} catch (e) {
console.error(e);
alert('Failed to load promo');
}
}

async function deleteShopPromo(id, codeStr) {
if (!confirm('Delete promo "' + codeStr + '"? This cannot be undone.')) return;
try {
const res = await fetch(`${API_BASE}/admin/promo-codes/${id}`, {
method: 'DELETE',
headers: { 'X-Session-Token': sessionToken }
});
if (!res.ok) throw new Error();
loadShopPromoCodes();
if (Number(editingShopPromoId) === Number(id)) resetShopPromoForm();
} catch (_) {
alert('Delete failed');
}
}

document.getElementById('shop-promo-discount-type')?.addEventListener('change', e => {
const hint = document.getElementById('shop-promo-value-hint');
if (!hint) return;
hint.textContent =
e.target.value === 'fixed_pence'
? 'Whole pence (e.g. 500 = £5.00) off eligible amount.'
: 'Percent (1–100) off eligible amount.';
});

document.getElementById('shop-promo-cancel-btn')?.addEventListener('click', () => resetShopPromoForm());

document.getElementById('shop-promo-form')?.addEventListener('submit', async e => {
e.preventDefault();
function dtInputToIso(val) {
if (!val) return null;
const d = new Date(val);
return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
const pidStr = document.getElementById('shop-promo-product-ids').value;
const catStr = document.getElementById('shop-promo-categories').value;
const ids = pidStr.split(/[\s,]+/).map(x => parseInt(String(x).trim(), 10)).filter(n => n > 0);
const cats = catStr.split(',').map(x => String(x).trim()).filter(Boolean);
const payload = {
code: document.getElementById('shop-promo-code').value,
label: document.getElementById('shop-promo-label').value.trim() || null,
discount_type: document.getElementById('shop-promo-discount-type').value,
discount_value: parseInt(String(document.getElementById('shop-promo-discount-value').value), 10),
active: document.getElementById('shop-promo-active').checked ? 1 : 0,
starts_at: dtInputToIso(document.getElementById('shop-promo-starts').value),
ends_at: dtInputToIso(document.getElementById('shop-promo-ends').value),
max_uses: document.getElementById('shop-promo-max-uses').value
? parseInt(document.getElementById('shop-promo-max-uses').value, 10)
: null,
min_subtotal_pence: document.getElementById('shop-promo-min-subtotal').value
? parseInt(document.getElementById('shop-promo-min-subtotal').value, 10)
: null,
rules: {
require_active_membership: document.getElementById('shop-promo-require-member').checked,
product_ids: ids,
categories: cats,
apply_scope:
document.getElementById('shop-promo-apply-scope').value === 'whole_subtotal_if_any_match'
? 'whole_subtotal_if_any_match'
: 'eligible_lines'
}
};
const btn = document.getElementById('shop-promo-save-btn');
btn.disabled = true;
try {
const url =
editingShopPromoId != null
? `${API_BASE}/admin/promo-codes/${editingShopPromoId}`
: `${API_BASE}/admin/promo-codes`;
const method = editingShopPromoId != null ? 'PUT' : 'POST';
const res = await fetch(url, {
method,
headers: adminJsonHeaders(),
body: JSON.stringify(payload)
});
const j = await res.json().catch(() => ({}));
if (!res.ok) throw new Error(j.error || res.statusText);
resetShopPromoForm();
await loadShopPromoCodes();
alert('Promo saved.');
} catch (err) {
alert('Save failed: ' + String(err.message || err));
} finally {
btn.disabled = false;
}
});

// Auth
function checkAuth() {
sessionToken = utils.session.get();
currentUser = utils.session.getUser();

if (sessionToken && currentUser) {
// Check if user is admin
if (currentUser.is_admin) {
// Optimistically show dashboard while verifying
document.getElementById('login-container').style.display = 'none';
document.getElementById('non-admin-container').style.display = 'none';
document.getElementById('admin-dashboard').style.display = 'block';
loadProducts();
loadProductImports();
loadShopCategories();
loadRecentActivity();
loadEvents();
loadOrders();
loadRegistrations();
loadCronLogs();
loadShopPromoCodes();
revealAccountsTabIfOwner();
if (window.ShopInvoiceImportAdmin) ShopInvoiceImportAdmin.init();
if (window.ShopPreInvoiceAdmin) ShopPreInvoiceAdmin.init();
handleAdminHash();
// Verify session is still valid in background
verifySession();
} else {
// User is logged in but not an admin - show message
showNonAdminMessage(currentUser);
}
} else {
// No session, show login
document.getElementById('login-container').style.display = 'block';
document.getElementById('non-admin-container').style.display = 'none';
document.getElementById('admin-dashboard').style.display = 'none';
}
}

function showNonAdminMessage(user) {
document.getElementById('login-container').style.display = 'none';
document.getElementById('admin-dashboard').style.display = 'none';
document.getElementById('non-admin-container').style.display = 'block';
document.getElementById('non-admin-email-display').textContent = user.email;
}

async function verifySession() {
try {
const res = await fetch(`${API_BASE}/admin/verify`, {
headers: { 'X-Session-Token': sessionToken }
});

if (!res.ok) {
// Session expired or invalid - redirect to login
utils.session.clear();
sessionToken = null;
currentUser = null;
document.getElementById('login-container').style.display = 'block';
document.getElementById('admin-dashboard').style.display = 'none';
} else {
const data = await res.json().catch(() => ({}));
if (data.user) {
currentUser = data.user;
localStorage.setItem('admin_user', JSON.stringify(currentUser));
}
revealAccountsTabIfOwner();
if (window.ShopInvoiceImportAdmin) ShopInvoiceImportAdmin.init();
if (window.ShopPreInvoiceAdmin) ShopPreInvoiceAdmin.init();
}
// If OK, dashboard is already showing - do nothing
} catch (err) {
console.error('Session verification error:', err);
document.getElementById('login-container').style.display = 'block';
}
}

document.getElementById('login-form').addEventListener('submit', async (e) => {
e.preventDefault();
const email = document.getElementById('admin-email').value;
const password = document.getElementById('admin-password').value;
const errorEl = document.getElementById('login-error');

try {
const res = await fetch(`${API_BASE}/admin/login`, {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify({ email, password })
});

const data = await res.json();

if (res.ok && data.success) {
sessionToken = data.session_token;
currentUser = data.user;
localStorage.setItem('admin_session', sessionToken);
localStorage.setItem('admin_user', JSON.stringify(currentUser));
localStorage.setItem('admin_token', sessionToken); // For docs auth guard

      // Trigger login event for footer update
      window.dispatchEvent(new Event('userLoggedIn'));
      
      document.getElementById('login-container').style.display = 'none';
      document.getElementById('admin-dashboard').style.display = 'block';
      loadProducts();
      loadProductImports();
      loadShopCategories();
      loadRecentActivity();
      loadEvents();
      loadOrders();
loadRegistrations();
loadCronLogs();
      loadShopPromoCodes();
      revealAccountsTabIfOwner();
      if (window.ShopInvoiceImportAdmin) ShopInvoiceImportAdmin.init();
if (window.ShopPreInvoiceAdmin) ShopPreInvoiceAdmin.init();
      handleAdminHash();
} else {
errorEl.textContent = data.error === 'invalid_credentials' ? 'Invalid email or password' : 'Login failed';
errorEl.style.display = 'block';
}
} catch (err) {
console.error('Login error:', err);
errorEl.textContent = 'Login failed. Please try again.';
errorEl.style.display = 'block';
}
});

document.getElementById('logout-btn').addEventListener('click', async () => {
if (sessionToken) {
await fetch(`${API_BASE}/admin/logout`, {
method: 'POST',
headers: { 'X-Session-Token': sessionToken }
});
}

utils.session.clear();
sessionToken = null;
currentUser = null;

// Trigger logout event for footer update
window.dispatchEvent(new Event('userLoggedOut'));

document.getElementById('login-container').style.display = 'block';
document.getElementById('admin-dashboard').style.display = 'none';
document.getElementById('non-admin-container').style.display = 'none';
});

// Non-admin logout button
document.getElementById('non-admin-logout-btn')?.addEventListener('click', async () => {
if (sessionToken) {
await fetch(`${API_BASE}/logout`, {
method: 'POST',
headers: { 'X-Session-Token': sessionToken }
});
}

localStorage.removeItem('admin_session');
localStorage.removeItem('admin_user');
localStorage.removeItem('admin_token');
sessionToken = null;
currentUser = null;

// Trigger logout event for footer update
window.dispatchEvent(new Event('userLoggedOut'));

// Redirect to home
window.location.href = '/';
});

// Rich Text Editor Functions
function formatText(command) {
document.execCommand(command, false, null);
document.getElementById('description-content').focus();
}

function insertLink() {
const url = prompt('Enter URL:');
if (url) {
document.execCommand('createLink', false, url);
document.getElementById('description-content').focus();
}
}

// Event Rich Text Editor Functions
function formatEventText(command) {
document.execCommand(command, false, null);
document.getElementById('event-full-description').focus();
}

function insertEventLink() {
  const url = prompt('Enter URL:');
  if (url) {
    document.execCommand('createLink', false, url);
    document.getElementById('event-full-description').focus();
  }
}

// Recurring Events UI
function toggleRecurringFields() {
  const isRecurring = document.getElementById('event-is-recurring').checked;
  const fields = document.getElementById('recurring-fields');
  const dateFields = document.getElementById('one-time-date-fields');
  const dateField = document.getElementById('event-date');
  const recurringTime = document.getElementById('recurring-time');
  
  fields.style.display = isRecurring ? 'block' : 'none';
  dateFields.style.display = isRecurring ? 'none' : 'grid';
  dateField.required = !isRecurring;
  
  // Toggle required on recurring-time based on visibility
  if (recurringTime) {
    recurringTime.required = isRecurring;
  }
  
  if (isRecurring) {
    updateRecurrenceFields();
    updateRecurrencePreview();
  } else {
    const preview = document.getElementById('recurrence-preview');
    if (preview) preview.style.display = 'none';
    const panel = document.getElementById('series-sessions-panel');
    if (panel) panel.style.display = 'none';
  }
}

function updateRecurrencePreview() {
  const isRecurring = document.getElementById('event-is-recurring').checked;
  const wrap = document.getElementById('recurrence-preview');
  const list = document.getElementById('recurrence-preview-list');
  if (!wrap || !list || !isRecurring) return;
  wrap.style.display = 'block';
  try {
    const pattern = JSON.parse(getRecurrencePattern());
    const time = pattern.time || '00:00';
    const dates = [];
    let cursor = new Date();
    for (let i = 0; i < 8; i++) {
      const next = computeNextOccurrenceClient(pattern, cursor);
      if (!next) break;
      dates.push(next);
      cursor = new Date(next);
      cursor.setDate(cursor.getDate() + 1);
    }
    list.innerHTML = dates.length
      ? dates.map(d => `<li>${d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} at ${time}</li>`).join('')
      : '<li>No upcoming dates in the next 12 weeks</li>';
  } catch (_) {
    list.innerHTML = '<li>Set recurrence options to preview dates</li>';
  }
}

function computeNextOccurrenceClient(pattern, fromDate) {
  const from = new Date(fromDate);
  const time = String(pattern.time || '00:00');
  const [h, m] = time.split(':').map(Number);
  if (pattern.type === 'weekly') {
    const target = Number(pattern.day);
    const d = new Date(from);
    let add = (target - d.getDay() + 7) % 7;
    if (add === 0 && (d.getHours() > h || (d.getHours() === h && d.getMinutes() >= m))) add = 7;
    d.setDate(d.getDate() + add);
    d.setHours(h, m, 0, 0);
    return d;
  }
  if (pattern.type === 'monthly_date') {
    const day = Number(pattern.date);
    const d = new Date(from.getFullYear(), from.getMonth(), day, h, m, 0, 0);
    if (d <= from) d.setMonth(d.getMonth() + 1);
    return d;
  }
  if (pattern.type === 'monthly_day') {
    return getNthWeekdayOfMonth(from.getFullYear(), from.getMonth(), Number(pattern.week), Number(pattern.day));
  }
  return null;
}

async function loadSeriesSessionsPanel(templateId) {
  const panel = document.getElementById('series-sessions-panel');
  const table = document.getElementById('series-sessions-table');
  if (!panel || !table || !templateId) {
    if (panel) panel.style.display = 'none';
    return;
  }
  try {
    const res = await fetch(`${API_BASE}/admin/events/${templateId}/sessions`, {
      headers: { 'X-Session-Token': sessionToken }
    });
    if (!res.ok) {
      panel.style.display = 'none';
      return;
    }
    const data = await res.json();
    const sessions = data.sessions || [];
    panel.style.display = 'block';
    if (!sessions.length) {
      table.innerHTML = '<p class="admin-text-small" style="padding: 1rem;">No sessions yet — save the series to generate upcoming sessions.</p>';
      return;
    }
    table.innerHTML = `
      <table style="width:100%; border-collapse: collapse; font-size: 0.875rem;">
        <thead>
          <tr style="background: rgb(var(--color-neutral-100)); text-align: left;">
            <th style="padding: 0.65rem 1rem;">Date</th>
            <th style="padding: 0.65rem 1rem;">Tickets</th>
            <th style="padding: 0.65rem 1rem;">Status</th>
            <th style="padding: 0.65rem 1rem;"></th>
          </tr>
        </thead>
        <tbody>
          ${sessions.map(s => {
            const dt = new Date(s.event_datetime);
            const cap = s.capacity != null ? s.capacity : '∞';
            const sold = s.tickets_sold || 0;
            const active = s.is_active === 1;
            return `<tr style="border-top: 1px solid rgb(var(--color-neutral-200));">
              <td style="padding: 0.65rem 1rem;">${dt.toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</td>
              <td style="padding: 0.65rem 1rem;">${sold} / ${cap}</td>
              <td style="padding: 0.65rem 1rem;">${active ? 'Active' : 'Cancelled'}</td>
              <td style="padding: 0.65rem 1rem; text-align: right;">
                ${active ? `<button type="button" class="admin-btn-secondary admin-btn-sm" onclick="cancelSeriesSession(${s.id})">Cancel session</button>` : ''}
              </td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>`;
  } catch (err) {
    console.error('loadSeriesSessionsPanel', err);
    panel.style.display = 'none';
  }
}

async function cancelSeriesSession(sessionId) {
  if (!confirm('Cancel this session? It will be hidden from the public events list.')) return;
  try {
    const res = await fetch(`${API_BASE}/admin/events/sessions/${sessionId}/cancel`, {
      method: 'POST',
      headers: { 'X-Session-Token': sessionToken }
    });
    if (!res.ok) throw new Error('cancel_failed');
    const templateId = document.getElementById('event-id').value;
    await loadSeriesSessionsPanel(templateId);
    loadEvents();
  } catch (err) {
    alert('Could not cancel session: ' + err.message);
  }
}

function updateRecurrenceFields() {
  const type = document.getElementById('recurrence-type').value;
  
  document.getElementById('weekly-fields').style.display = type === 'weekly' ? 'block' : 'none';
  document.getElementById('monthly-day-fields').style.display = type === 'monthly_day' ? 'block' : 'none';
  document.getElementById('monthly-date-fields').style.display = type === 'monthly_date' ? 'block' : 'none';
  updateRecurrencePreview();
}

function getRecurrencePattern() {
  const type = document.getElementById('recurrence-type').value;
  const time = document.getElementById('recurring-time').value || '00:00';
  
  const pattern = { type, time };
  
  switch (type) {
    case 'weekly':
      pattern.day = parseInt(document.getElementById('weekly-day').value);
      break;
    case 'monthly_day':
      pattern.week = parseInt(document.getElementById('monthly-week').value);
      pattern.day = parseInt(document.getElementById('monthly-day').value);
      break;
    case 'monthly_date':
      pattern.date = parseInt(document.getElementById('monthly-date').value);
      break;
  }
  
  return JSON.stringify(pattern);
}

function formatDateYmd(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addHoursToTimeString(timeStr, hours) {
  const parts = String(timeStr || '00:00').split(':');
  const h = parseInt(parts[0], 10) || 0;
  const m = parseInt(parts[1], 10) || 0;
  const total = h * 60 + m + hours * 60;
  const nh = Math.floor(total / 60) % 24;
  const nm = total % 60;
  return String(nh).padStart(2, '0') + ':' + String(nm).padStart(2, '0');
}

function getNthWeekdayOfMonth(year, month, week, dayOfWeek) {
  if (week === 5) {
    const last = new Date(year, month + 1, 0);
    while (last.getDay() !== dayOfWeek) last.setDate(last.getDate() - 1);
    return last;
  }
  const first = new Date(year, month, 1);
  const offset = (dayOfWeek - first.getDay() + 7) % 7;
  const day = 1 + offset + (week - 1) * 7;
  const candidate = new Date(year, month, day);
  if (candidate.getMonth() !== month) return null;
  return candidate;
}

function listRecurringOccurrenceDates(pattern, recurrenceEndDate) {
  const dates = [];
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const horizon = new Date(start);
  horizon.setDate(horizon.getDate() + 84);
  const end = recurrenceEndDate ? new Date(recurrenceEndDate + 'T23:59:59') : horizon;
  const limit = end < horizon ? end : horizon;

  if (pattern.type === 'weekly') {
    for (let d = new Date(start); d <= limit; d.setDate(d.getDate() + 1)) {
      if (d.getDay() === pattern.day) dates.push(formatDateYmd(d));
    }
    return dates;
  }

  if (pattern.type === 'monthly_date') {
    let cursor = new Date(start.getFullYear(), start.getMonth(), 1);
    while (cursor <= limit) {
      const year = cursor.getFullYear();
      const month = cursor.getMonth();
      const lastDay = new Date(year, month + 1, 0).getDate();
      const day = Math.min(pattern.date, lastDay);
      const occ = new Date(year, month, day);
      if (occ >= start && occ <= limit) dates.push(formatDateYmd(occ));
      cursor.setMonth(cursor.getMonth() + 1);
    }
    return dates;
  }

  if (pattern.type === 'monthly_day') {
    let cursor = new Date(start.getFullYear(), start.getMonth(), 1);
    while (cursor <= limit) {
      const occ = getNthWeekdayOfMonth(cursor.getFullYear(), cursor.getMonth(), pattern.week, pattern.day);
      if (occ && occ >= start && occ <= limit) dates.push(formatDateYmd(occ));
      cursor.setMonth(cursor.getMonth() + 1);
    }
    return dates;
  }

  return dates;
}

function getEventBlockSlotsFromForm() {
  const isRecurring = document.getElementById('event-is-recurring').checked;
  const startTime = isRecurring
    ? document.getElementById('recurring-time').value
    : document.getElementById('event-time').value;
  let endTime = isRecurring
    ? document.getElementById('recurring-end-time').value
    : document.getElementById('event-end-time').value;

  if (!startTime) {
    return { error: 'A start time is required to block table bookings.' };
  }
  if (!endTime) {
    endTime = addHoursToTimeString(startTime, 3);
  }
  if (endTime <= startTime) {
    return { error: 'End time must be after start time to create a table booking block.' };
  }

  const slots = [];
  if (!isRecurring) {
    const block_date = document.getElementById('event-date').value;
    if (!block_date) return { error: 'Event date is required.' };
    slots.push({ block_date, start_time: startTime, end_time: endTime });
    return { slots };
  }

  const recurrenceEnd = document.getElementById('recurrence-end-date').value || null;
  const pattern = JSON.parse(getRecurrencePattern());
  const dates = listRecurringOccurrenceDates(pattern, recurrenceEnd);
  if (!dates.length) {
    return { error: 'No upcoming recurring dates found to block in the next 12 weeks.' };
  }
  for (const block_date of dates) {
    slots.push({ block_date, start_time: startTime, end_time: endTime });
  }
  return { slots };
}

function eventBookingBlockReason(eventId, title) {
  return `Event #${eventId}: ${String(title || 'Event').trim()}`.slice(0, 240);
}

// Admin calls to the bookings API must carry the session token; the edge
// script verifies it against the main worker (/admin/verify).
function bookingsAdminHeaders(extra = {}) {
  return sessionToken ? { ...extra, 'Authorization': 'Bearer ' + sessionToken } : extra;
}

async function createBookingTimeBlock(blockData) {
  const response = await fetch(`${BOOKINGS_API}/api/bookings/blocks`, {
    method: 'POST',
    headers: bookingsAdminHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(blockData)
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || 'Failed to create time block');
  }
  return response.json();
}

async function deleteBookingTimeBlock(blockId) {
  // Event sync deletes "Event #..." blocks; the edge script allows any verified
  // admin to delete those, so send the session token for verification.
  await fetch(`${BOOKINGS_API}/api/bookings/blocks/${blockId}`, { method: 'DELETE', headers: bookingsAdminHeaders() });
}

async function deleteBookingBlocksForEvent(eventId) {
  const res = await fetch(`${BOOKINGS_API}/api/bookings/blocks`, { headers: bookingsAdminHeaders() });
  if (!res.ok) return;
  const data = await res.json();
  const prefix = `Event #${eventId}:`;
  const matches = (data.blocks || []).filter(b => String(b.reason || '').startsWith(prefix));
  await Promise.all(matches.map(b => deleteBookingTimeBlock(b.id)));
}

async function eventHasTableBookingBlocks(eventId) {
  const res = await fetch(`${BOOKINGS_API}/api/bookings/blocks`, { headers: bookingsAdminHeaders() });
  if (!res.ok) return false;
  const data = await res.json();
  const prefix = `Event #${eventId}:`;
  return (data.blocks || []).some(b => String(b.reason || '').startsWith(prefix));
}

async function syncEventTableBookingBlocks({ eventId, eventTitle, shouldBlock }) {
  if (!eventId) return { created: 0 };
  await deleteBookingBlocksForEvent(eventId);
  if (!shouldBlock) return { created: 0 };

  const schedule = getEventBlockSlotsFromForm();
  if (schedule.error) throw new Error(schedule.error);

  const userStatus = utils.session.getUserStatus();
  const reason = eventBookingBlockReason(eventId, eventTitle);
  const created_by = userStatus.user?.email || 'admin';

  for (const slot of schedule.slots) {
    await createBookingTimeBlock({ ...slot, reason, created_by });
  }
  return { created: schedule.slots.length };
}

function setRecurrencePattern(patternJson) {
  if (!patternJson) return;
  
  try {
    const pattern = JSON.parse(patternJson);
    document.getElementById('recurrence-type').value = pattern.type;
    if (pattern.time) {
      document.getElementById('recurring-time').value = pattern.time;
    }
    updateRecurrenceFields();
    
    switch (pattern.type) {
      case 'weekly':
        document.getElementById('weekly-day').value = pattern.day;
        break;
      case 'monthly_day':
        document.getElementById('monthly-week').value = pattern.week;
        document.getElementById('monthly-day').value = pattern.day;
        break;
      case 'monthly_date':
        document.getElementById('monthly-date').value = pattern.date;
        break;
    }
  } catch (e) {
    console.error('Error parsing recurrence pattern:', e);
  }
}

function toggleEventPricing() {
const checkbox = document.getElementById('event-requires-purchase');
const pricingFields = document.getElementById('event-pricing-fields');
const memberPrice = document.getElementById('event-member-price');
const nonMemberPrice = document.getElementById('event-nonmember-price');

if (checkbox.checked) {
pricingFields.style.display = 'block';
memberPrice.required = true;
nonMemberPrice.required = true;
} else {
pricingFields.style.display = 'none';
memberPrice.required = false;
nonMemberPrice.required = false;
memberPrice.value = '';
nonMemberPrice.value = '';
document.getElementById('event-max-attendees').value = '';
}
}

function toggleSeoSection() {
  const body = document.getElementById('seo-section-body');
  const btn = body?.previousElementSibling;
  body?.classList.toggle('is-open');
  btn?.classList.toggle('is-open');
}

// Keep the SEO location preview in sync with the Location field
document.getElementById('event-location')?.addEventListener('input', (e) => {
  const preview = document.getElementById('seo-location-preview');
  if (preview) preview.textContent = e.target.value || 'Gibraltar Warhammer Club';
});

// Image Cropping
let cropper = null;
let currentCropCallback = null;
let currentAspectRatio = 336 / 220;
/** 'event' = multi-size pack; 'blog-card' | 'blog-cover' | 'blog-inline' | 'blog-author' = single blog image; 'product' = single product image */
let currentCropKind = 'product';
let cropBgMode = 'auto';   // 'auto' | 'white' | 'pick'
let cropBgPickedCol = null; // hex string when mode is 'pick'

/** Cap long-edge of the event crop; below this we keep the upload’s native crop resolution. */
const EVENT_IMAGE_MASTER_MAX = 4096;
/** Each export: DB field key, pixel size, R2 filename suffix. Extend here + matching DB column + API + layout.
 * Main uses the full master crop. Card/hero are 3× CSS slots (400×238 / 885×300) for sharp retina. */
const EVENT_IMAGE_EXPORT_SPECS = [
  /** Full-resolution main (same pixels as master crop after fillHeight compose). */
  { key: 'image_url', filename: 'event-main.jpg', fit: 'fillHeight', useMasterSize: true },
  /** Full artwork visible in card slot; never side-crop wide art. */
  { key: 'image_url_card', w: 1200, h: 714, filename: 'event-card.jpg', fit: 'contain' },
  /** Hero stays contain so the full crop stays visible on the wide frame. */
  { key: 'image_url_hero', w: 2655, h: 900, filename: 'event-hero.jpg', fit: 'contain' }
];

const BLOG_CARD_SPEC = { w: 400, h: 238, filename: 'blog-card.jpg', fit: 'contain' };
const BLOG_COVER_SPEC = { w: 885, h: 300, filename: 'blog-cover.jpg', fit: 'contain' };
/** 16:9 landscape — full text column width at 1× (960px), common blog embed ratio */
const BLOG_INLINE_SPEC = { w: 960, h: 540, filename: 'blog-inline.jpg' };
const BLOG_AUTHOR_SPEC = { w: 400, h: 400, filename: 'author-avatar.jpg' };

const MULTI_SIZE_CROP_SPECS = {
  event: EVENT_IMAGE_EXPORT_SPECS,
};

/** Tight axis-aligned bbox of sufficiently opaque pixels, or null if none. */
function getOpaqueBoundingBox(canvas, alphaThreshold = 24) {
  const w = canvas.width;
  const h = canvas.height;
  const data = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < h; y++) {
    const row = y * w * 4;
    for (let x = 0; x < w; x++) {
      if (data[row + x * 4 + 3] > alphaThreshold) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX) return null;
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

/**
 * Opaque artwork rect on the master (alpha-weighted). No flush-to-full shortcut — margin size
 * flows through to how much extra zoom fillHeight needs vs pure contain.
 */
function getExportFitSourceRect(canvas) {
  const cw = canvas.width;
  const ch = canvas.height;
  const bbox = getOpaqueBoundingBox(canvas);
  if (!bbox || bbox.w * bbox.h < cw * ch * 0.02) {
    return { sx: 0, sy: 0, sw: cw, sh: ch };
  }
  return { sx: bbox.x, sy: bbox.y, sw: bbox.w, sh: bbox.h };
}

function containCenterOnCanvasRegion(sourceCanvas, sx, sy, sw, sh, targetW, targetH) {
  const scale = Math.min(targetW / sw, targetH / sh);
  const dw = Math.round(sw * scale);
  const dh = Math.round(sh * scale);
  const c = document.createElement('canvas');
  c.width = targetW;
  c.height = targetH;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, targetW, targetH);
  const ox = Math.floor((targetW - dw) / 2);
  const oy = Math.floor((targetH - dh) / 2);
  ctx.drawImage(sourceCanvas, sx, sy, sw, sh, ox, oy, dw, dh);
  return c;
}

/**
 * Uniform scale, centered: never less than contain; add zoom only until the artwork fills the
 * target height (so no transparent band top/bottom). If contain already touches top and bottom,
 * scale stays at contain (no extra zoom). Wider than target width → horizontal crop only.
 */
function fillHeightMinCenterOnCanvasRegion(sourceCanvas, sx, sy, sw, sh, targetW, targetH) {
  const sContain = Math.min(targetW / sw, targetH / sh);
  const sFillHeight = targetH / sh;
  const scale = Math.max(sContain, sFillHeight);
  const dw = Math.round(sw * scale);
  const dh = Math.round(sh * scale);
  const c = document.createElement('canvas');
  c.width = targetW;
  c.height = targetH;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, targetW, targetH);
  const ox = Math.floor((targetW - dw) / 2);
  const oy = Math.floor((targetH - dh) / 2);
  ctx.drawImage(sourceCanvas, sx, sy, sw, sh, ox, oy, dw, dh);
  return c;
}

/** Mean RGB of opaque pixels — used when flattening transparent pixels before blur/JPEG. */
function averageOpaqueRgb(canvas) {
  return ProductImageExport.averageOpaqueRgb(canvas);
}

function hexToRgb(hex) {
  return ProductImageExport.hexToRgb(hex);
}

function flattenTransparentWithFill(src, rgb) {
  return ProductImageExport.flattenTransparentWithFill(src, rgb);
}

function resolveCropFillRgb(croppedCanvas, cropBgMode, cropBgPickedCol) {
  return ProductImageExport.resolveCropFillRgb(croppedCanvas, cropBgMode, cropBgPickedCol);
}

function exportTightSubjectJpeg(sourceCanvas, sx, sy, sw, sh, maxW, maxH, cropBgMode, cropBgPickedCol) {
  return ProductImageExport.exportTightSubjectJpeg(
    sourceCanvas, sx, sy, sw, sh, maxW, maxH, cropBgMode, cropBgPickedCol
  );
}

function composeBlurredBackgroundJpeg(croppedCanvas, targetWidth, targetHeight, cropBgMode, cropBgPickedCol) {
  return ProductImageExport.composeBlurredBackgroundJpeg(
    croppedCanvas, targetWidth, targetHeight, cropBgMode, cropBgPickedCol
  );
}

// Background fill mode buttons
document.querySelectorAll('.crop-bg-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.crop-bg-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    cropBgMode = btn.dataset.bg;
    const swatch = document.getElementById('crop-bg-swatch');
    const hint = document.getElementById('crop-bg-pick-hint');
    const container = document.querySelector('.crop-image-container');
    if (cropBgMode === 'pick') {
      hint.style.display = 'inline';
      container.classList.add('eyedropper-active');
      if (cropBgPickedCol) { swatch.style.background = cropBgPickedCol; swatch.style.display = 'inline-block'; }
    } else {
      hint.style.display = 'none';
      container.classList.remove('eyedropper-active');
      if (cropBgMode === 'white') { swatch.style.background = '#ffffff'; swatch.style.display = 'inline-block'; }
      else { swatch.style.display = 'none'; }
    }
  });
});

// Eyedropper: click on crop preview to sample a pixel colour
document.querySelector('.crop-image-container').addEventListener('click', (e) => {
  if (cropBgMode !== 'pick' || !cropper) return;
  // Get the displayed image canvas from Cropper
  const imgData = cropper.getImageData();
  const canvasData = cropper.getCanvasData();
  // Convert click coords to image pixel coords
  const rect = e.currentTarget.getBoundingClientRect();
  const clickX = e.clientX - rect.left;
  const clickY = e.clientY - rect.top;
  const imgX = Math.round((clickX - canvasData.left) / canvasData.width * imgData.naturalWidth);
  const imgY = Math.round((clickY - canvasData.top) / canvasData.height * imgData.naturalHeight);
  if (imgX < 0 || imgY < 0 || imgX >= imgData.naturalWidth || imgY >= imgData.naturalHeight) return;
  // Sample the pixel from a temporary canvas
  const tmpCanvas = document.createElement('canvas');
  tmpCanvas.width = imgData.naturalWidth;
  tmpCanvas.height = imgData.naturalHeight;
  const tmpCtx = tmpCanvas.getContext('2d');
  tmpCtx.drawImage(document.getElementById('crop-image'), 0, 0);
  const px = tmpCtx.getImageData(imgX, imgY, 1, 1).data;
  cropBgPickedCol = `#${((1<<24)+(px[0]<<16)+(px[1]<<8)+px[2]).toString(16).slice(1)}`;
  const swatch = document.getElementById('crop-bg-swatch');
  swatch.style.background = cropBgPickedCol;
  swatch.style.display = 'inline-block';
  document.getElementById('crop-bg-pick-hint').textContent = `Sampled: ${cropBgPickedCol}`;
});

function showCropModal(source, callback, aspectRatio = 336 / 220, cropKind = 'product') {
  currentAspectRatio = aspectRatio;
  currentCropKind = cropKind;

  function openCropUi(dataUrl) {
    const img = document.getElementById('crop-image');
    img.src = dataUrl;
    document.getElementById('crop-modal').classList.add('is-open');
    currentCropCallback = callback;

// Destroy existing cropper if any
if (cropper) {
cropper.destroy();
}

// Initialize cropper with specified aspect ratio
// viewMode: 0 allows cropping beyond image boundaries
cropper = new Cropper(img, {
aspectRatio: aspectRatio,
viewMode: 0,
autoCropArea: 1,
responsive: true,
background: true,
zoomOnWheel: false, // Disable default wheel zoom to add custom behavior
ready: function() {
// Set initial zoom to 100%
const imageData = this.cropper.getImageData();
const containerData = this.cropper.getContainerData();
const initialRatio = Math.min(
containerData.width / imageData.naturalWidth,
containerData.height / imageData.naturalHeight
);
this.cropper.zoomTo(initialRatio);
}
});

// Add custom wheel zoom that always zooms from center
const cropImageContainer = document.querySelector('.crop-image-container');
cropImageContainer.addEventListener('wheel', (e) => {
if (cropper) {
e.preventDefault();
const imageData = cropper.getImageData();
const containerData = cropper.getContainerData();
const currentRatio = imageData.width / imageData.naturalWidth;
const delta = e.deltaY > 0 ? -0.1 : 0.1;
const newRatio = currentRatio + (currentRatio * delta);
const baseRatio = Math.min(
containerData.width / imageData.naturalWidth,
containerData.height / imageData.naturalHeight
);
// Limit zoom between 10% and 200% of base ratio
const minRatio = baseRatio * 0.1;
const maxRatio = baseRatio * 2;
const clampedRatio = Math.max(minRatio, Math.min(maxRatio, newRatio));
// Zoom to center of container
const centerX = containerData.width / 2;
const centerY = containerData.height / 2;
cropper.zoomTo(clampedRatio, { x: centerX, y: centerY });
// Update slider
const percentage = Math.round((clampedRatio / baseRatio) * 100);
document.getElementById('crop-zoom').value = percentage;
document.getElementById('crop-zoom-value').textContent = percentage + '%';
    }
  }, { once: true });
  }

  if (typeof source === 'string' && (source.startsWith('data:') || source.startsWith('blob:'))) {
    openCropUi(source);
    return;
  }

  const reader = new FileReader();
  reader.onload = (e) => {
    openCropUi(e.target.result);
  };
  reader.readAsDataURL(source);
}

document.getElementById('crop-zoom').addEventListener('input', (e) => {
if (cropper) {
const percentage = parseFloat(e.target.value);
const imageData = cropper.getImageData();
const containerData = cropper.getContainerData();
// Calculate base ratio to fit image in container
const baseRatio = Math.min(
containerData.width / imageData.naturalWidth,
containerData.height / imageData.naturalHeight
);
// Apply zoom percentage relative to base ratio
const zoomRatio = baseRatio * (percentage / 100);
cropper.zoomTo(zoomRatio);
document.getElementById('crop-zoom-value').textContent = percentage + '%';
}
});

document.getElementById('crop-center-h').addEventListener('click', () => {
if (cropper) {
const containerData = cropper.getContainerData();
const cropBoxData = cropper.getCropBoxData();

// Center horizontally only
cropper.setCropBoxData({
left: (containerData.width - cropBoxData.width) / 2,
});
}
});

document.getElementById('crop-center-v').addEventListener('click', () => {
if (cropper) {
const containerData = cropper.getContainerData();
const cropBoxData = cropper.getCropBoxData();

// Center vertically only
cropper.setCropBoxData({
top: (containerData.height - cropBoxData.height) / 2,
});
}
});

document.getElementById('crop-reset').addEventListener('click', () => {
if (cropper) {
cropper.reset();
document.getElementById('crop-zoom').value = 100;
document.getElementById('crop-zoom-value').textContent = '100%';
}
});

document.getElementById('crop-cancel').addEventListener('click', () => {
document.getElementById('crop-modal').classList.remove('is-open');
if (cropper) {
cropper.destroy();
cropper = null;
}
currentCropCallback = null;
// Reset fill mode
cropBgMode = 'auto';
cropBgPickedCol = null;
document.querySelectorAll('.crop-bg-btn').forEach(b => b.classList.remove('active'));
document.querySelector('.crop-bg-btn[data-bg="auto"]').classList.add('active');
document.getElementById('crop-bg-swatch').style.display = 'none';
document.getElementById('crop-bg-pick-hint').style.display = 'none';
document.querySelector('.crop-image-container').classList.remove('eyedropper-active');
});

document.getElementById('crop-confirm').addEventListener('click', async () => {
  if (!cropper || !currentCropCallback) return;

  const closeCropModal = () => {
    document.getElementById('crop-modal').classList.remove('is-open');
    if (cropper) {
      cropper.destroy();
      cropper = null;
    }
    currentCropCallback = null;
    cropBgMode = 'auto';
    cropBgPickedCol = null;
  };

  try {
    if (currentCropKind === 'blog-inline' || currentCropKind === 'blog-author') {
      const spec = currentCropKind === 'blog-author' ? BLOG_AUTHOR_SPEC : BLOG_INLINE_SPEC;
      const croppedCanvas = cropper.getCroppedCanvas({
        width: spec.w,
        height: spec.h,
        imageSmoothingEnabled: true,
        imageSmoothingQuality: 'high',
        fillColor: currentCropKind === 'blog-author' ? '#ffffff' : '#ffffff'
      });
      if (!croppedCanvas) {
        Modal.alert({ title: 'Crop Error', message: 'Could not read the cropped image.' });
        return;
      }
      const dataUrl = croppedCanvas.toDataURL('image/jpeg', 0.88);
      try {
        const uploadName = currentCropKind === 'blog-author'
          ? `avatar-${Date.now()}.jpg`
          : `inline-${Date.now()}.jpg`;
        const url = await blogUploadImageToBunny(
          dataUrl,
          uploadName,
          currentCropKind === 'blog-author' ? blogAuthorImageSubpath() : null
        );
        currentCropCallback(url);
        closeCropModal();
      } catch (inlineErr) {
        Modal.alert({ title: 'Upload Failed', message: inlineErr.message || 'Failed to upload image.' });
        console.error('Inline upload error:', inlineErr);
      }
      return;
    }

    if (currentCropKind === 'blog-card' || currentCropKind === 'blog-cover') {
      const spec = currentCropKind === 'blog-card' ? BLOG_CARD_SPEC : BLOG_COVER_SPEC;
      const masterCropped = cropper.getCroppedCanvas({
        width: spec.w * 2,
        height: spec.h * 2,
        imageSmoothingEnabled: true,
        imageSmoothingQuality: 'high',
        fillColor: 'transparent'
      });
      if (!masterCropped) {
        Modal.alert({ title: 'Crop Error', message: 'Could not read the cropped image.' });
        return;
      }
      const fitRect = getExportFitSourceRect(masterCropped);
      const dataUrl = exportTightSubjectJpeg(
        masterCropped,
        fitRect.sx,
        fitRect.sy,
        fitRect.sw,
        fitRect.sh,
        spec.w,
        spec.h,
        cropBgMode,
        cropBgPickedCol
      );
      try {
        const url = await blogUploadImageToBunny(dataUrl, spec.filename);
        currentCropCallback(url);
        closeCropModal();
      } catch (uploadErr) {
        Modal.alert({ title: 'Upload Failed', message: uploadErr.message || 'Failed to upload image.' });
        console.error('Upload error:', uploadErr);
      }
      return;
    }

    if (currentCropKind === 'event') {
      const exportSpecs = MULTI_SIZE_CROP_SPECS.event;
      // Preserve source crop resolution (up to EVENT_IMAGE_MASTER_MAX). Forcing a small
      // width/height here was why event images looked softer than the uploaded file.
      const masterCropped = cropper.getCroppedCanvas({
        maxWidth: EVENT_IMAGE_MASTER_MAX,
        maxHeight: EVENT_IMAGE_MASTER_MAX,
        imageSmoothingEnabled: true,
        imageSmoothingQuality: 'high',
        fillColor: 'transparent'
      });
      if (!masterCropped) {
        Modal.alert({ title: 'Crop Error', message: 'Could not read the cropped image.' });
        return;
      }
      const fitRect = getExportFitSourceRect(masterCropped);
      const batchId = Date.now();
      const bundle = {};
      for (const spec of exportSpecs) {
        const targetW = spec.useMasterSize ? masterCropped.width : spec.w;
        const targetH = spec.useMasterSize ? masterCropped.height : spec.h;
        let dataUrl;
        if (spec.fit === 'contain') {
          // Tight artwork, no padding band — CSS ::before is the only background.
          dataUrl = exportTightSubjectJpeg(
            masterCropped,
            fitRect.sx,
            fitRect.sy,
            fitRect.sw,
            fitRect.sh,
            targetW,
            targetH,
            cropBgMode,
            cropBgPickedCol
          );
        } else {
          const sized = fillHeightMinCenterOnCanvasRegion(
            masterCropped,
            fitRect.sx,
            fitRect.sy,
            fitRect.sw,
            fitRect.sh,
            targetW,
            targetH
          );
          dataUrl = composeBlurredBackgroundJpeg(sized, targetW, targetH, cropBgMode, cropBgPickedCol);
        }
        try {
          const uploadUrl = await adminUploadImageToR2(dataUrl, `${batchId}-${spec.filename}`);
          bundle[spec.key] = uploadUrl;
        } catch (uploadErr) {
          Modal.alert({ title: 'Upload Failed', message: uploadErr.message || 'Failed to upload an image variant.' });
          console.error('Upload error:', uploadErr);
          return;
        }
      }
      bundle._masterW = masterCropped.width;
      bundle._masterH = masterCropped.height;
      currentCropCallback(bundle);
      closeCropModal();
      return;
    }

    // Product (or other single-size) crop
    let targetWidth, targetHeight;
    if (Math.abs(currentAspectRatio - (800 / 379)) < 0.01) {
      targetWidth = 800;
      targetHeight = 379;
    } else {
      targetWidth = 672;
      targetHeight = 440;
    }

    const croppedCanvas = cropper.getCroppedCanvas({
      width: targetWidth,
      height: targetHeight,
      imageSmoothingEnabled: true,
      imageSmoothingQuality: 'high',
      fillColor: 'transparent'
    });

    const croppedImage = composeBlurredBackgroundJpeg(
      croppedCanvas, targetWidth, targetHeight, cropBgMode, cropBgPickedCol
    );

    const url = await utils.uploadAdminImage(croppedImage, 'product-image.jpg');
    currentCropCallback(url);
    closeCropModal();
  } catch (err) {
    Modal.alert({ title: 'Error', message: 'Error uploading image. Please try again.' });
    console.error('Upload error:', err);
  }
});

// Tabs & deep links (e.g. /admin#bookings-upcoming, /admin#events)
const ADMIN_TABS = ['activity', 'products', 'shop-promos', 'events', 'registrations', 'orders', 'trade-ins', 'memberships', 'accounts', 'finance', 'bookings', 'cron', 'newsletter', 'blog'];
const ACCOUNTS_OWNER_EMAIL = 'ncalamaro@gmail.com';
let accountsReportRows = [];

function isAccountsOwnerClient() {
  const email = (currentUser && currentUser.email ? currentUser.email : '').trim().toLowerCase();
  return email === ACCOUNTS_OWNER_EMAIL;
}

const SUPER_ADMIN_USER_ID = 1;

// Super-admin: user_id 1 / ncalamaro@gmail.com. Gates booking-block deletion
// in the bookings tool (enforced server-side by the bookings edge script).
function isSuperAdminClient() {
  if (!currentUser) return false;
  const email = (currentUser.email || '').trim().toLowerCase();
  return Number(currentUser.id) === SUPER_ADMIN_USER_ID || email === ACCOUNTS_OWNER_EMAIL;
}

function revealAccountsTabIfOwner() {
  const show = isAccountsOwnerClient();
  const btn = document.getElementById('accounts-tab-btn');
  const jump = document.getElementById('accounts-jump-link');
  if (btn) btn.style.display = show ? '' : 'none';
  if (jump) jump.style.display = show ? '' : 'none';
  const financeBtn = document.getElementById('finance-tab-btn');
  const financeJump = document.getElementById('finance-jump-link');
  if (financeBtn) financeBtn.style.display = show ? '' : 'none';
  if (financeJump) financeJump.style.display = show ? '' : 'none';
  if (show) setDefaultAccountsDates();
}

function padAccountsDate(n) {
  return String(n).padStart(2, '0');
}

function formatAccountsIsoDate(d) {
  return `${d.getFullYear()}-${padAccountsDate(d.getMonth() + 1)}-${padAccountsDate(d.getDate())}`;
}

function setDefaultAccountsDates() {
  const fromEl = document.getElementById('accounts-from');
  const toEl = document.getElementById('accounts-to');
  if (!fromEl || !toEl) return;
  if (fromEl.value && toEl.value) return;
  const now = new Date();
  const firstThisMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const lastPrev = new Date(firstThisMonth.getTime() - 1);
  const firstPrev = new Date(lastPrev.getFullYear(), lastPrev.getMonth(), 1);
  fromEl.value = formatAccountsIsoDate(firstPrev);
  toEl.value = formatAccountsIsoDate(lastPrev);
}

function accountsCategoryLabel(raw) {
  const map = {
    membership_monthly: 'Membership (monthly)',
    membership_quarterly: 'Membership (quarterly)',
    membership_annual: 'Membership (annual)',
    membership: 'Membership',
    bundle_monthly: 'Bundle membership only (monthly)',
    bundle_quarterly: 'Bundle membership only (quarterly)',
    bundle_annual: 'Bundle membership only (annual)',
    bundle: 'Bundle membership only',
    renewal: 'Renewal',
    donation: 'Donation',
    drinks: 'Drinks'
  };
  return map[raw] || raw;
}

function accountsMethodLabel(raw) {
  const m = String(raw || '').toLowerCase();
  if (m === 'cash') return 'Cash';
  if (m === 'bank_transfer') return 'Bank transfer';
  if (m === 'store_credit') return 'Store credit';
  if (m === 'sumup') return 'SumUp';
  return m || '—';
}

function formatAccountsGbp(n) {
  return new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(Number(n) || 0);
}

function formatAccountsWhen(iso) {
  const d = new Date(String(iso || '').includes('T') || String(iso || '').includes(' ') ? String(iso).replace(' ', 'T') : iso);
  if (Number.isNaN(d.getTime())) return String(iso || '').slice(0, 16);
  return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function escapeAccountsHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function loadAccountsReport() {
  if (!isAccountsOwnerClient() || !sessionToken) return;
  const from = document.getElementById('accounts-from')?.value;
  const to = document.getElementById('accounts-to')?.value;
  const status = document.getElementById('accounts-status');
  const runBtn = document.getElementById('accounts-run-btn');
  const csvBtn = document.getElementById('accounts-csv-btn');
  if (!from || !to) {
    if (status) status.textContent = 'Choose a from and to date.';
    return;
  }
  if (runBtn) runBtn.disabled = true;
  if (status) status.textContent = 'Loading…';
  try {
    const res = await fetch(`${API_BASE}/admin/accounts/sales?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, {
      headers: { 'X-Session-Token': sessionToken }
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 403) {
      revealAccountsTabIfOwner();
      if (status) status.textContent = 'This report is not available for this account.';
      return;
    }
    if (!res.ok) throw new Error(data.error || res.statusText);

    const categories = data.categories || [];
    const lines = data.line_items || [];
    accountsReportRows = lines;
    const totals = data.totals || {};

    document.getElementById('accounts-stat-qty').textContent = String(totals.quantity || 0);
    document.getElementById('accounts-stat-gross').textContent = formatAccountsGbp(totals.total_pounds);
    const feesEl = document.getElementById('accounts-stat-fees');
    if (feesEl) feesEl.textContent = formatAccountsGbp(totals.sumup_fees_pounds ?? data.sumup_fees?.pounds ?? 0);
    document.getElementById('accounts-stat-net').textContent = formatAccountsGbp(totals.net_payout);

    const num = 'text-align: right; white-space: nowrap;';
    const catBody = document.getElementById('accounts-category-list');
    if (!categories.length) {
      catBody.innerHTML = '<tr><td colspan="5" class="admin-text-center admin-text-muted" style="padding: 2rem;">No paid sales in this range.</td></tr>';
    } else {
      catBody.innerHTML = categories.map(row => `
        <tr>
          <td>${escapeAccountsHtml(accountsCategoryLabel(row.category))}</td>
          <td style="${num}">${escapeAccountsHtml(row.quantity)}</td>
          <td style="${num}">${escapeAccountsHtml(formatAccountsGbp(row.total_pounds))}</td>
          <td style="${num}">${escapeAccountsHtml(formatAccountsGbp(row.fee_pounds))}</td>
          <td style="${num}">${escapeAccountsHtml(formatAccountsGbp(row.net_payout))}</td>
        </tr>
      `).join('') + `
        <tr>
          <td><strong>Total</strong></td>
          <td style="${num}"><strong>${escapeAccountsHtml(totals.quantity || 0)}</strong></td>
          <td style="${num}"><strong>${escapeAccountsHtml(formatAccountsGbp(totals.total_pounds))}</strong></td>
          <td style="${num}"><strong>${escapeAccountsHtml(formatAccountsGbp(totals.sumup_fees_pounds))}</strong></td>
          <td style="${num}"><strong>${escapeAccountsHtml(formatAccountsGbp(totals.net_payout))}</strong></td>
        </tr>`;
    }

    const lineBody = document.getElementById('accounts-line-list');
    if (!lines.length) {
      lineBody.innerHTML = '<tr><td colspan="6" class="admin-text-center admin-text-muted" style="padding: 2rem;">No paid sales in this range.</td></tr>';
    } else {
      lineBody.innerHTML = lines.map(row => {
        const feeNote = row.fee_basis === 'estimated' ? ' <span class="admin-text-muted admin-text-small">est.</span>'
          : row.fee_basis === 'unknown' ? ' <span class="admin-text-muted admin-text-small">not synced</span>' : '';
        return `
        <tr>
          <td style="white-space: nowrap;">${escapeAccountsHtml(formatAccountsWhen(row.created_at))}</td>
          <td>${escapeAccountsHtml(accountsCategoryLabel(row.category))}</td>
          <td>${escapeAccountsHtml(accountsMethodLabel(row.payment_method))}</td>
          <td style="${num}">${escapeAccountsHtml(formatAccountsGbp(row.amount_pounds))}</td>
          <td style="${num}">${escapeAccountsHtml(formatAccountsGbp(row.fee_pounds))}${feeNote}</td>
          <td style="${num}">${escapeAccountsHtml(formatAccountsGbp(row.net_payout))}</td>
        </tr>`;
      }).join('');
    }

    if (csvBtn) csvBtn.disabled = !lines.length;
    const feeInfo = data.sumup_fees || {};
    let statusMsg = `${lines.length} line item${lines.length === 1 ? '' : 's'} from ${from} to ${to}.`;
    if (feeInfo.actual_lines) {
      statusMsg += ` Actual SumUp fees on ${feeInfo.actual_lines} sale${feeInfo.actual_lines === 1 ? '' : 's'} (${formatAccountsGbp(feeInfo.actual_pounds)}).`;
    }
    if (feeInfo.estimated_lines) {
      const pct = (Number(feeInfo.estimate_rate || 0) * 100).toFixed(2);
      statusMsg += ` Estimated at ${pct}% on ${feeInfo.estimated_lines} sale${feeInfo.estimated_lines === 1 ? '' : 's'} (${formatAccountsGbp(feeInfo.estimated_pounds)}).`;
    }
    if (feeInfo.unknown_lines) {
      statusMsg += ` No SumUp payout data synced yet, so ${feeInfo.unknown_lines} sale${feeInfo.unknown_lines === 1 ? ' has' : 's have'} no fee. Use Sync SumUp fees.`;
    }
    if (status) status.textContent = statusMsg;
  } catch (err) {
    console.error('Accounts report error:', err);
    if (status) status.textContent = 'Could not load the report. ' + String(err.message || err);
  } finally {
    if (runBtn) runBtn.disabled = false;
  }
}

async function syncAccountsSumUpFees() {
  if (!isAccountsOwnerClient() || !sessionToken) return;
  const from = document.getElementById('accounts-from')?.value;
  const to = document.getElementById('accounts-to')?.value;
  const status = document.getElementById('accounts-status');
  const syncBtn = document.getElementById('accounts-sync-fees-btn');
  if (!from || !to) {
    if (status) status.textContent = 'Choose a from and to date before syncing fees.';
    return;
  }
  if (syncBtn) syncBtn.disabled = true;
  if (status) status.textContent = 'Syncing SumUp payout fees…';
  try {
    const res = await fetch(`${API_BASE}/admin/accounts/sync-sumup-fees`, {
      method: 'POST',
      headers: adminJsonHeaders(),
      body: JSON.stringify({ from, to })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || data.error || res.statusText);
    if (status) {
      status.textContent = `Synced ${data.upserted || 0} payout row(s); fees in range ≈ ${formatAccountsGbp((data.fee_pence || 0) / 100)}. Reloading report…`;
    }
    await loadAccountsReport();
  } catch (err) {
    console.error('SumUp fee sync error:', err);
    if (status) status.textContent = 'Fee sync failed. ' + String(err.message || err);
  } finally {
    if (syncBtn) syncBtn.disabled = false;
  }
}

async function downloadAccountsInvoice() {
  const status = document.getElementById('accounts-status');
  const from = document.getElementById('accounts-from')?.value;
  const to = document.getElementById('accounts-to')?.value;
  if (!from || !to) {
    if (status) status.textContent = 'Choose a from and to date for the invoice.';
    return;
  }
  try {
    const res = await fetch(`${API_BASE}/admin/accounts/invoice?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, {
      headers: { 'X-Session-Token': sessionToken }
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || res.statusText);
    }
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `dicebastion-club-invoice-${from}-to-${to}.pdf`;
    a.click();
    URL.revokeObjectURL(a.href);
    if (status) status.textContent = `Invoice for ${from} to ${to} downloaded.`;
  } catch (err) {
    console.error('Invoice download error:', err);
    if (status) status.textContent = 'Could not download the invoice. ' + String(err.message || err);
  }
}

function downloadAccountsCsv() {
  if (!accountsReportRows.length) return;
  const header = ['date', 'category', 'payment_method', 'gross_pounds', 'sumup_fee_pounds', 'fee_basis', 'net_pounds'];
  const lines = [header.join(',')].concat(accountsReportRows.map(row => {
    const cells = [
      row.created_at,
      accountsCategoryLabel(row.category),
      accountsMethodLabel(row.payment_method),
      Number(row.amount_pounds).toFixed(2),
      Number(row.fee_pounds || 0).toFixed(2),
      row.fee_basis || '',
      Number(row.net_payout ?? row.amount_pounds).toFixed(2)
    ];
    return cells.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',');
  }));
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  const from = document.getElementById('accounts-from')?.value || 'from';
  const to = document.getElementById('accounts-to')?.value || 'to';
  a.href = URL.createObjectURL(blob);
  a.download = `dicebastion-club-accounts-${from}-to-${to}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function scrollToAdminSection(sectionId) {
  const el = document.getElementById(sectionId);
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function switchAdminTab(tab, options = {}) {
  if ((tab === 'accounts' || tab === 'finance') && !isAccountsOwnerClient()) return false;
  const btn = document.querySelector(`.tab-btn[data-tab="${tab}"]`);
  if (!btn) return false;
  document.querySelectorAll('.tab-btn').forEach(b => {
    b.classList.remove('active');
    b.style.borderBottomColor = 'transparent';
    b.style.color = 'rgb(var(--color-neutral-600))';
  });
  btn.classList.add('active');
  btn.style.borderBottomColor = 'rgb(var(--color-primary-600))';
  btn.style.color = 'rgb(var(--color-primary-600))';
  document.querySelectorAll('.tab-content').forEach(c => c.style.display = 'none');
  const panel = document.getElementById(tab + '-tab');
  if (panel) panel.style.display = 'block';
  if (tab === 'activity') loadRecentActivity();
  if (tab === 'bookings') loadBookingsAndCalendar();
  if (tab === 'memberships') loadMemberships();
  if (tab === 'orders') loadOrders();
  if (tab === 'cards' && window.CardListingsAdmin) window.CardListingsAdmin.load();
  if (tab === 'trade-ins') {
    const tradeRoot = document.getElementById('buyback-admin-root');
    if (!window.BuybackAdmin) {
      if (tradeRoot) tradeRoot.textContent = 'Trade-in tools failed to load. Refresh the page.';
    } else {
      BuybackAdmin.init({ apiBase: API_BASE, token: () => sessionToken });
      BuybackAdmin.load();
    }
  }
  if (tab === 'accounts') loadAccountsReport();
  if (tab === 'finance' && window.ShopFinance) ShopFinance.load();
  if (tab === 'newsletter') {
    loadNewsletterRecipients();
    loadNewsletterEvents();
    nlInitEditor();
    wlInitEditor();
    wlLoad();
  }
  if (tab === 'blog') {
    blogInitTab();
  }
  if (tab === 'shop-promos') loadShopPromoCodes();
  if (tab === 'products') {
    loadShopCategories();
    if (window.ShopFeaturedAdmin) ShopFeaturedAdmin.load();
  }
  if (options.sectionId) {
    setTimeout(() => scrollToAdminSection(options.sectionId), 80);
  }
  return true;
}

function handleAdminHash() {
  const raw = (location.hash || '').replace(/^#/, '');
  if (!raw) return;
  if (document.getElementById('admin-dashboard').style.display === 'none') return;
  let tab = null;
  let sectionId = null;
  if (ADMIN_TABS.includes(raw)) {
    tab = raw;
  } else {
    for (const t of ADMIN_TABS) {
      if (raw === t || raw.startsWith(t + '-')) {
        tab = t;
        if (raw !== t) sectionId = 'admin-section-' + raw;
        break;
      }
    }
  }
  if (!tab) return;
  switchAdminTab(tab, { sectionId });
}

window.addEventListener('hashchange', handleAdminHash);

document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const tab = btn.dataset.tab;
    if (tab) history.replaceState(null, '', '#' + tab);
    switchAdminTab(tab);
  });
});

document.getElementById('accounts-run-btn')?.addEventListener('click', () => loadAccountsReport());
document.getElementById('accounts-sync-fees-btn')?.addEventListener('click', () => syncAccountsSumUpFees());
document.getElementById('accounts-csv-btn')?.addEventListener('click', () => downloadAccountsCsv());
document.getElementById('accounts-invoice-btn')?.addEventListener('click', () => downloadAccountsInvoice());

if (window.ShopFinance) {
  ShopFinance.init({
    apiBase: () => API_BASE,
    token: () => sessionToken || (utils.session && utils.session.get()) || '',
    isOwner: () => isAccountsOwnerClient(),
    onStockChanged: () => loadProducts()
  });
}
if (window.ShopInvoiceImportAdmin) {
  ShopInvoiceImportAdmin.init();
}
if (window.ShopPreInvoiceAdmin) {
  ShopPreInvoiceAdmin.init();
}

// Image Upload Handlers
document.getElementById('product-image-upload').addEventListener('change', (e) => {
const file = e.target.files[0];
if (file) {
showCropModal(file, (croppedImage) => {
uploadedProductImage = croppedImage;
document.getElementById('product-image-preview').innerHTML = 
`<img src="${croppedImage}" class="image-preview" alt="Preview">`;
});
}
});

document.getElementById('product-gallery-upload').addEventListener('change', (e) => {
const file = e.target.files[0];
e.target.value = '';
if (!file) return;
if (productGalleryUrls.length >= PRODUCT_GALLERY_LIMIT) {
alert('You can add up to 8 extra images.');
return;
}
showCropModal(file, (url) => {
addProductGalleryUrl(url);
});
});

document.getElementById('product-gallery-add').addEventListener('click', () => {
const input = document.getElementById('product-gallery-url');
if (addProductGalleryUrl(input.value)) input.value = '';
});

document.getElementById('product-gallery-url').addEventListener('keydown', (e) => {
if (e.key !== 'Enter') return;
e.preventDefault();
if (addProductGalleryUrl(e.target.value)) e.target.value = '';
});

document.getElementById('product-gallery-list').addEventListener('click', (e) => {
const earlier = e.target.closest('[data-gallery-earlier]');
const later = e.target.closest('[data-gallery-later]');
const remove = e.target.closest('[data-gallery-remove]');
if (earlier && !earlier.disabled) {
const i = Number(earlier.getAttribute('data-gallery-earlier'));
if (i > 0) {
const swapped = productGalleryUrls[i - 1];
productGalleryUrls[i - 1] = productGalleryUrls[i];
productGalleryUrls[i] = swapped;
renderProductGallery();
}
} else if (later && !later.disabled) {
const i = Number(later.getAttribute('data-gallery-later'));
if (i < productGalleryUrls.length - 1) {
const swapped = productGalleryUrls[i + 1];
productGalleryUrls[i + 1] = productGalleryUrls[i];
productGalleryUrls[i] = swapped;
renderProductGallery();
}
} else if (remove) {
productGalleryUrls.splice(Number(remove.getAttribute('data-gallery-remove')), 1);
renderProductGallery();
}
});

document.getElementById('event-image-upload').addEventListener('change', (e) => {
const file = e.target.files[0];
if (file) {
showCropModal(file, (bundle) => {
  // Capture previous artwork URLs before overwriting — used to refresh seo_image
  // when it was auto-filled from the old hero/main/card (SEO pages prefer seo_image).
  const prevMain = (document.getElementById('event-image')?.value || '').trim();
  const prevCard = (document.getElementById('event-image-card')?.value || '').trim();
  const prevHero = (document.getElementById('event-image-hero')?.value || '').trim();
  uploadedEventBundle = bundle;
  document.getElementById('event-image').value = bundle.image_url || '';
  document.getElementById('event-image-card').value = bundle.image_url_card || '';
  document.getElementById('event-image-hero').value = bundle.image_url_hero || '';
  const eventSeoImage = document.getElementById('event-seo-image');
  if (eventSeoImage && bundle.image_url_hero) {
    const currentSeo = eventSeoImage.value.trim();
    const previousArtwork = [prevMain, prevCard, prevHero].filter(Boolean);
    const seoWasEmptyOrPreviousArtwork = !currentSeo || previousArtwork.includes(currentSeo);
    if (seoWasEmptyOrPreviousArtwork) {
      eventSeoImage.value = bundle.image_url_hero;
    }
  }
  document.getElementById('event-image-preview').innerHTML =
    `<div style="display:flex;gap:0.5rem;flex-wrap:wrap;align-items:flex-start;">
      <div><div style="font-size:0.7rem;color:rgb(var(--color-neutral-500));">Main ${bundle._masterW || '?'}×${bundle._masterH || '?'} (full)</div><div class="event-export-thumb event-export-thumb--main"><img src="${bundle.image_url}" alt="Main"></div></div>
      <div><div style="font-size:0.7rem;color:rgb(var(--color-neutral-500));">Card 1200×714</div><div class="event-export-thumb event-export-thumb--card"><img src="${bundle.image_url_card}" alt="Card"></div></div>
      <div><div style="font-size:0.7rem;color:rgb(var(--color-neutral-500));">Hero 2655×900</div><div class="event-export-thumb event-export-thumb--hero"><img src="${bundle.image_url_hero}" alt="Hero"></div></div>
    </div>`;
}, 800 / 379, 'event');
}
});

// Products

let adminProductsList = [];

let csvImportRows = [];



function slugifyProductName(name) {

  if (window.ProductCsvImport) return ProductCsvImport.slugifyProductName(name);

  return String(name || '')

    .toLowerCase()

    .replace(/[^a-z0-9]+/g, '-')

    .replace(/^-+|-+$/g, '');

}



function escapeCsvHtml(s) {

  if (window.ProductCsvImport) return ProductCsvImport.escapeHtml(s);

  if (typeof utils !== 'undefined' && utils.escapeHtml) return utils.escapeHtml(s);

  return escapeHtmlPromo(s);

}



function mapCsvRowToProduct(row, defaults) {

  return ProductCsvImport.mapBnwRowToProduct(row, Object.assign({}, defaults, {

    existingProducts: adminProductsList

  }));

}



function setCsvStatus(message, kind) {

  const el = document.getElementById('csv-import-status');

  if (!el) return;

  el.style.display = message ? 'block' : 'none';

  el.textContent = message || '';

  const colors = {

    info: { bg: 'rgba(var(--color-primary-50), 0.5)', color: 'rgb(var(--color-neutral-800))' },

    ok: { bg: '#ecfdf5', color: '#065f46' },

    warn: { bg: '#fffbeb', color: '#92400e' },

    err: { bg: '#fee2e2', color: '#991b1b' }

  };

  const c = colors[kind] || colors.info;

  el.style.background = c.bg;

  el.style.color = c.color;

}



function renderCsvPreview(mappedRows) {

  const host = document.getElementById('csv-import-preview');

  const importBtn = document.getElementById('csv-import-btn');

  if (!host) return;



  const validCount = mappedRows.filter(r => r.valid).length;

  const restoreCount = mappedRows.filter(r => r.valid && r.restore).length;

  const importableCount = mappedRows.filter(

    r => r.valid && !r.skip

  ).length;



  if (!mappedRows.length) {

    host.innerHTML = '<p class="admin-text-muted">No data rows found.</p>';

    if (importBtn) {

      importBtn.disabled = true;

      importBtn.textContent = 'Import products';

    }

    return;

  }



  const rowsHtml = mappedRows.map((r, idx) => {

    const img = r.preview.imageUrl

      ? `<img src="${escapeCsvHtml(r.preview.imageUrl)}" alt="" referrerpolicy="no-referrer" loading="lazy" style="width:48px;height:48px;object-fit:contain;background:rgb(var(--color-neutral-100));border-radius:4px;" onerror="this.style.display='none'">`

      : '<span class="admin-text-muted">—</span>';

    return `<tr style="border-bottom:1px solid rgb(var(--color-neutral-200));">

      <td style="padding:0.5rem;vertical-align:top;">${idx + 1}</td>

      <td style="padding:0.5rem;vertical-align:top;">${img}</td>

      <td style="padding:0.5rem;vertical-align:top;"><strong>${escapeCsvHtml(r.preview.name)}</strong><div class="admin-text-small">${escapeCsvHtml(r.preview.slug)}</div><div class="admin-text-small">${escapeCsvHtml(r.preview.ean ? 'EAN ' + r.preview.ean : 'No EAN')}</div></td>

      <td style="padding:0.5rem;vertical-align:top;font-size:0.875rem;">${escapeCsvHtml(r.preview.category || '—')}</td>

      <td style="padding:0.5rem;vertical-align:top;">${escapeCsvHtml(r.preview.priceLabel)}</td>

      <td style="padding:0.5rem;vertical-align:top;font-size:0.875rem;">${escapeCsvHtml(r.preview.preorderLabel || '—')}</td>

      <td style="padding:0.5rem;vertical-align:top;font-size:0.8rem;color:${r.valid ? 'rgb(var(--color-neutral-600))' : '#991b1b'};">${escapeCsvHtml(r.notes.join('; ') || 'Ready')}</td>

    </tr>`;

  }).join('');



  host.innerHTML = `

    <p class="admin-text-muted" style="margin:0 0 0.75rem;font-size:0.9375rem;">

      ${mappedRows.length} row(s) parsed · ${validCount} valid · ${importableCount} to import${restoreCount ? ' · ' + restoreCount + ' restored from archive' : ''}

    </p>

    <table style="width:100%;border-collapse:collapse;font-size:0.9375rem;">

      <thead>

        <tr style="text-align:left;border-bottom:2px solid rgb(var(--color-neutral-300));">

          <th style="padding:0.5rem;">#</th>

          <th style="padding:0.5rem;">Image</th>

          <th style="padding:0.5rem;">Product</th>

          <th style="padding:0.5rem;">Categories</th>

          <th style="padding:0.5rem;">Price</th>

          <th style="padding:0.5rem;">Preorder</th>

          <th style="padding:0.5rem;">Notes</th>

        </tr>

      </thead>

      <tbody>${rowsHtml}</tbody>

    </table>`;



  if (importBtn) {

    importBtn.disabled = importableCount === 0;

    importBtn.textContent = importableCount

      ? `Import ${importableCount} product${importableCount === 1 ? '' : 's'}${restoreCount ? ' (' + restoreCount + ' from archive)' : ''}`

      : 'Import products';

  }

}



async function previewCsvImport() {

  if (!window.ProductCsvImport) {

    setCsvStatus('CSV helper failed to load. Refresh the page.', 'err');

    return;

  }

  const fileInput = document.getElementById('csv-import-file');

  const file = fileInput?.files?.[0];

  const results = document.getElementById('csv-import-results');

  if (results) results.innerHTML = '';



  if (!file) {

    setCsvStatus('Choose a CSV file first.', 'err');

    csvImportRows = [];

    renderCsvPreview([]);

    return;

  }



  const stock = parseInt(document.getElementById('csv-import-stock')?.value || '0', 10);

  const defaults = { stock: Number.isFinite(stock) && stock >= 0 ? stock : 0 };



  try {

    const text = await file.text();

    const objects = ProductCsvImport.csvRowsToObjects(ProductCsvImport.parseCsvText(text));

    const headers = objects[0] ? Object.keys(objects[0]) : [];

    const missing = ['Title', 'Price'].filter(h => !headers.includes(h));

    if (missing.length) {

      setCsvStatus(`Missing required column(s): ${missing.join(', ')}. Found: ${headers.join(', ') || '(none)'}`, 'err');

      csvImportRows = [];

      renderCsvPreview([]);

      return;

    }



    csvImportRows = objects.map(row => mapCsvRowToProduct(row, defaults));

    const sample = csvImportRows[0]?.preview?.name || '';

    setCsvStatus(`Parsed ${csvImportRows.length} product row(s). First title: "${sample}". Review the preview, then import.`, 'info');

    renderCsvPreview(csvImportRows);



    const labelEl = document.getElementById('csv-import-label');

    if (labelEl && !labelEl.value.trim()) {

      labelEl.value = file.name.replace(/\.csv$/i, '') + ' — ' + new Date().toISOString().slice(0, 10);

    }

  } catch (err) {

    console.error(err);

    setCsvStatus('Failed to parse CSV file.', 'err');

    csvImportRows = [];

    renderCsvPreview([]);

  }

}



async function runCsvImport() {

  if (!window.ProductCsvImport) {

    setCsvStatus('CSV helper failed to load. Refresh the page.', 'err');

    return;

  }

  const importBtn = document.getElementById('csv-import-btn');

  const previewBtn = document.getElementById('csv-preview-btn');

  const results = document.getElementById('csv-import-results');

  if (!csvImportRows.length) {

    setCsvStatus('Parse a CSV file before importing.', 'err');

    return;

  }



  const file = document.getElementById('csv-import-file')?.files?.[0];

  const label =

    document.getElementById('csv-import-label')?.value?.trim() ||

    (file ? file.name : 'CSV import');



  if (importBtn) {

    importBtn.disabled = true;

    importBtn.textContent = 'Creating import batch...';

  }

  if (previewBtn) previewBtn.disabled = true;



  let batchId = null;

  try {

    const batchRes = await fetch(`${API_BASE}/admin/product-imports`, {

      method: 'POST',

      headers: {

        'Content-Type': 'application/json',

        'X-Session-Token': sessionToken

      },

      body: JSON.stringify({

        label,

        source_filename: file?.name || null

      })

    });

    const batchData = await batchRes.json().catch(() => ({}));

    if (!batchRes.ok || !batchData.id) {

      setCsvStatus('Failed to create import batch: ' + (batchData.error || batchRes.status), 'err');

      if (importBtn) {

        importBtn.disabled = false;

        importBtn.textContent = 'Import products';

      }

      if (previewBtn) previewBtn.disabled = false;

      return;

    }

    batchId = batchData.id;

  } catch (err) {

    console.error(err);

    setCsvStatus('Failed to create import batch (network error). Is the Worker deployed?', 'err');

    if (importBtn) {

      importBtn.disabled = false;

      importBtn.textContent = 'Import products';

    }

    if (previewBtn) previewBtn.disabled = false;

    return;

  }



  const toImport = csvImportRows.filter(r => r.valid && !r.skip);

  let created = 0;

  let restored = 0;

  let skipped = csvImportRows.filter(r => r.valid && r.skip).length;

  let failed = 0;

  const detailLines = csvImportRows.filter(r => r.valid && r.skip).map(r =>

    'Skipped ' + r.payload.name + (r.skipReason ? ' (' + r.skipReason + ')' : '')

  );

  const nameMismatchLines = [];



  for (let i = 0; i < toImport.length; i++) {

    const row = toImport[i];

    const payload = { ...row.payload, import_batch_id: batchId };

    setCsvStatus(`Importing ${i + 1} of ${toImport.length}: ${payload.name}`, 'info');



    try {

      const response = await fetch(`${API_BASE}/admin/products`, {

        method: 'POST',

        headers: {

          'Content-Type': 'application/json',

          'X-Session-Token': sessionToken

        },

        body: JSON.stringify(payload)

      });



      if (response.ok) {

        const data = await response.json().catch(() => ({}));

        if (data.name_mismatch) {

          nameMismatchLines.push(

            payload.name + ' (stored as "' + (data.previous_name || row.matchedName || '') + '"' +

            (payload.ean ? ', EAN ' + payload.ean : '') + ')'

          );

        }

        if (data.action === 'skipped') {

          skipped++;

          detailLines.push(`Skipped ${payload.name} (${data.reason === 'ean_already_listed' ? 'EAN already in shop' : 'slug exists'})`);

        } else if (data.action === 'restored') {

          restored++;

          detailLines.push(`Restored ${payload.name}` + (data.name_mismatch ? ' (name differs from stored listing)' : ''));

          if (payload.category) {

            payload.category.split(',').forEach(cat => addCategoryTag(cat));

          }

        } else {

          created++;

          detailLines.push(`Created ${payload.name}`);

          if (payload.category) {

            payload.category.split(',').forEach(cat => addCategoryTag(cat));

          }

        }

      } else {

        const error = await response.json().catch(() => ({}));

        if (error.error === 'slug_already_exists' || error.error === 'ean_already_exists') {

          skipped++;

          detailLines.push(`Skipped ${payload.name} (${error.error === 'ean_already_exists' ? 'EAN exists' : 'slug exists'})`);

        } else {

          failed++;

          detailLines.push(`Failed ${payload.name}: ${error.error || response.status}`);

        }

      }

    } catch (err) {

      failed++;

      detailLines.push(`Failed ${payload.name}: network error`);

      console.error(err);

    }

  }



  csvImportRows.forEach(r => {

    if (r.valid && r.nameMismatch && r.matchedName && !nameMismatchLines.some(line => line.indexOf(r.payload.name) === 0)) {

      nameMismatchLines.push(r.payload.name + ' (stored as "' + r.matchedName + '"' + (r.payload.ean ? ', EAN ' + r.payload.ean : '') + ')');

    }

  });



  const summary = `Import #${batchId} finished: ${created} created, ${restored} restored, ${skipped} skipped, ${failed} failed.` +

    (nameMismatchLines.length ? ' ' + nameMismatchLines.length + ' name mismatch' + (nameMismatchLines.length === 1 ? '' : 'es') + ' to review.' : '');

  setCsvStatus(summary, failed ? 'err' : (nameMismatchLines.length ? 'warn' : 'ok'));

  if (results) {

    const mismatchHtml = nameMismatchLines.length

      ? `<p style="margin:0 0 0.75rem;color:#92400e;font-size:0.9375rem;"><strong>Name mismatch:</strong> the CSV title did not match the stored product.</p><ul style="margin:0 0 1rem;padding-left:1.25rem;color:#92400e;font-size:0.875rem;">${

        nameMismatchLines.map(line => `<li>${escapeCsvHtml(line)}</li>`).join('')

      }</ul>`

      : '';

    results.innerHTML = mismatchHtml + `<ul style="margin:0;padding-left:1.25rem;color:rgb(var(--color-neutral-700));font-size:0.875rem;">${

      detailLines.map(line => `<li>${escapeCsvHtml(line)}</li>`).join('')

    }</ul>`;

  }



  await loadProducts();

  renderExistingCategories();

  await loadProductImports();



  const stock = parseInt(document.getElementById('csv-import-stock')?.value || '0', 10) || 0;

  if (file) {

    try {

      const text = await file.text();

      const objects = ProductCsvImport.csvRowsToObjects(ProductCsvImport.parseCsvText(text));

      csvImportRows = objects.map(row => mapCsvRowToProduct(row, { stock }));

      renderCsvPreview(csvImportRows);

    } catch (_) {

      /* keep previous preview */

    }

  }



  if (importBtn) {

    const remaining = csvImportRows.filter(

      r => r.valid && !r.skip

    ).length;

    importBtn.disabled = remaining === 0;

    importBtn.textContent = remaining

      ? `Import ${remaining} product${remaining === 1 ? '' : 's'}`

      : 'Import products';

  }

  if (previewBtn) previewBtn.disabled = false;

}



async function loadProductImports() {

  const host = document.getElementById('product-imports-list');

  if (!host) return;

  try {

    const res = await fetch(`${API_BASE}/admin/product-imports`, {

      headers: { 'X-Session-Token': sessionToken }

    });

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {

      host.innerHTML = `<p class="admin-text-muted">Could not load imports (${escapeCsvHtml(data.error || res.status)}). Deploy the Worker if this is a new endpoint.</p>`;

      return;

    }

    const imports = (data.imports || []).filter(batch => !batch.cleaned_at);

    if (!imports.length) {

      host.innerHTML = '<p class="admin-text-muted">No CSV import batches waiting for cleanup.</p>';

      return;

    }

    host.innerHTML = imports.map(batch => {

      const cleaned = batch.cleaned_at

        ? `Cleaned ${escapeCsvHtml(String(batch.cleaned_at).slice(0, 10))}`

        : 'Not cleaned';

      const canCleanup = Number(batch.unsold_count) > 0 || Number(batch.active_count) > 0;

      return `<div class="item-card" style="margin-bottom:0.75rem;">

        <div style="flex:1;">

          <h3 style="margin:0 0 0.35rem;">${escapeCsvHtml(batch.label)} <span class="admin-text-small">#${batch.id}</span></h3>

          <p class="admin-text-muted" style="margin:0;font-size:0.875rem;">

            Created ${escapeCsvHtml(String(batch.created_at || '').slice(0, 10))}

            ${batch.source_filename ? ' · ' + escapeCsvHtml(batch.source_filename) : ''}

            · ${Number(batch.total_products) || 0} products

            · ${Number(batch.sold_count) || 0} sold

            · ${Number(batch.unsold_count) || 0} unsold

            · ${Number(batch.active_count) || 0} listed in shop

            · ${cleaned}

          </p>

        </div>

        <div class="item-actions">

          <button type="button" class="btn-delete csv-cleanup-btn" ${canCleanup ? '' : 'disabled'}

            data-id="${Number(batch.id) || 0}"

            data-label="${escapeCsvHtml(batch.label || '')}"

            data-unsold="${Number(batch.unsold_count) || 0}"

            data-sold="${Number(batch.sold_count) || 0}">

            Clean up import

          </button>

        </div>

      </div>`;

    }).join('');

  } catch (err) {

    console.error(err);

    host.innerHTML = '<p class="admin-text-muted">Failed to load import batches.</p>';

  }

}



async function cleanupProductImport(id, label, unsoldCount, soldCount) {

  const total = (Number(unsoldCount) || 0) + (Number(soldCount) || 0);

  const ok = confirm(

    'Hide import "' + label + '" from the shop?\n\n' +

    'All ' + total + ' product(s) in this batch will be archived: kept in the database, hidden from the store.\n' +

    (soldCount ? soldCount + ' sold product(s) stay linked to order history.\n' : '') +

    '\nRe-importing the same EAN later will restore categories, description, and summary.'

  );

  if (!ok) return;

  try {

    const res = await fetch(`${API_BASE}/admin/product-imports/${id}/cleanup`, {

      method: 'POST',

      headers: { 'X-Session-Token': sessionToken }

    });

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {

      alert('Cleanup failed: ' + (data.message || data.error || res.status));

      return;

    }

    alert(

      'Import archived.\nHidden from shop: ' + (data.archived || 0) +

      '\nStill in database: ' + (data.remaining_products || 0)

    );

    await loadProducts();

    await loadProductImports();

  } catch (err) {

    console.error(err);

    alert('Cleanup failed (network error)');

  }

}



document.getElementById('product-name').addEventListener('input', (e) => {

const slug = slugifyProductName(e.target.value);

document.getElementById('product-slug').value = slug;

});



document.getElementById('csv-preview-btn')?.addEventListener('click', () => {

  previewCsvImport();

});



document.getElementById('csv-import-btn')?.addEventListener('click', () => {

  runCsvImport();

});



document.getElementById('csv-imports-refresh-btn')?.addEventListener('click', () => {
  loadProductImports();
});

document.getElementById('product-imports-list')?.addEventListener('click', (e) => {
  const btn = e.target.closest('.csv-cleanup-btn');
  if (!btn || btn.disabled) return;
  cleanupProductImport(
    Number(btn.getAttribute('data-id')),
    btn.getAttribute('data-label') || '',
    Number(btn.getAttribute('data-unsold')) || 0,
    Number(btn.getAttribute('data-sold')) || 0
  );
});

document.getElementById('csv-import-file')?.addEventListener('change', () => {

  csvImportRows = [];

  const preview = document.getElementById('csv-import-preview');

  const results = document.getElementById('csv-import-results');

  if (preview) preview.innerHTML = '';

  if (results) results.innerHTML = '';

  const importBtn = document.getElementById('csv-import-btn');

  if (importBtn) {

    importBtn.disabled = true;

    importBtn.textContent = 'Import products';

  }

  setCsvStatus('', 'info');

});



// Category management
let selectedCategories = [];
let allCategories = new Set();
window.selectedCategories = selectedCategories;
window.allCategories = allCategories;

function categoryDisplay(name) {
  return (window.ShopCategories && ShopCategories.display(name)) || String(name || '').trim();
}

function categoryKey(name) {
  return (window.ShopCategories && ShopCategories.key(name)) || String(name || '').trim().toLowerCase();
}

function addCategoryTag(raw) {
  const t = categoryDisplay(raw);
  if (t) allCategories.add(t);
  return t;
}

function addCategory() {
const input = document.getElementById('category-input');
const category = categoryDisplay(input.value);
  
if (!category) return;
  
if (selectedCategories.length >= 3) {
alert('Maximum 3 categories allowed');
return;
}
  
if (selectedCategories.some(c => categoryKey(c) === categoryKey(category))) {
alert('Category already added');
return;
}
  
selectedCategories.push(category);
allCategories.add(category);
input.value = '';
renderCategoryTags();
renderExistingCategories();
if (window.ShopProductAdmin && typeof ShopProductAdmin.closeCategorySuggest === 'function') {
  ShopProductAdmin.closeCategorySuggest();
}
}

function removeCategory(category) {
selectedCategories = selectedCategories.filter(c => c !== category);
window.selectedCategories = selectedCategories;
renderCategoryTags();
renderExistingCategories();
}

function renderCategoryTags() {
const container = document.getElementById('category-tags');
if (selectedCategories.length === 0) {
container.innerHTML = '<span style="color: rgb(var(--color-neutral-400)); font-size: 0.875rem;">No categories selected</span>';
return;
}
  
container.innerHTML = selectedCategories.map(cat => `
<span style="display: inline-flex; align-items: center; gap: 0.5rem; padding: 0.5rem 0.75rem; background: rgb(var(--color-primary-600)); color: white; border-radius: 6px; font-size: 0.875rem;">
${cat}
<button type="button" onclick="removeCategory('${cat}')" style="background: none; border: none; color: white; cursor: pointer; padding: 0; font-size: 1.25rem; line-height: 1;">&times;</button>
</span>
`).join('');
}

function renderExistingCategories() {
  if (window.ShopProductAdmin && typeof ShopProductAdmin.renderCategorySuggest === 'function') {
    ShopProductAdmin.renderCategorySuggest();
  }
}

function addExistingCategory(category) {
const name = categoryDisplay(category);
if (!name) return;
if (selectedCategories.length >= 3) {
alert('Maximum 3 categories allowed');
return;
}
if (selectedCategories.some(c => categoryKey(c) === categoryKey(name))) {
return;
}
selectedCategories.push(name);
renderCategoryTags();
renderExistingCategories();
if (window.ShopProductAdmin && typeof ShopProductAdmin.closeCategorySuggest === 'function') {
  ShopProductAdmin.closeCategorySuggest();
}
}

// Allow Enter key to add category
document.addEventListener('DOMContentLoaded', () => {
const categoryAddBtn = document.getElementById('category-add-btn');
if (categoryAddBtn) {
categoryAddBtn.addEventListener('click', (e) => {
e.preventDefault();
addCategory();
});
}
});

function togglePreorderDate() {
const preorderCheckbox = document.getElementById('product-preorder');
const dateContainer = document.getElementById('preorder-date-container');
dateContainer.style.display = preorderCheckbox.checked ? 'block' : 'none';
if (!preorderCheckbox.checked) {
document.getElementById('product-release-date').value = '';
}
}

async function loadProducts() {
const list = document.getElementById('products-list');
if (list) list.innerHTML = '<p class="admin-text-muted">Loading products…</p>';
const controller = new AbortController();
const timer = setTimeout(function () { controller.abort(); }, 20000);
try {
const token = sessionToken || (utils.session && utils.session.get()) || '';
let res = await fetch(`${API_BASE}/admin/products`, {
  headers: { 'X-Session-Token': token },
  signal: controller.signal
});
if (res.status === 404) {
  res = await fetch(`${API_BASE}/products`, { signal: controller.signal });
}
const products = await res.json().catch(() => null);
if (!res.ok || !Array.isArray(products)) {
  console.error('Load products error:', res.status, products);
  if (list) list.innerHTML = '<p class="admin-text-muted">Could not load products' + (res.status ? ' (' + res.status + ')' : '') + '.</p>';
  return;
}
adminProductsList = products;

if (window.ShopProductAdmin && typeof ShopProductAdmin.render === 'function') {
  ShopProductAdmin.render(adminProductsList);
} else if (list) {
  list.innerHTML = adminProductsList.length
    ? '<p class="admin-text-muted">' + adminProductsList.length + ' products loaded.</p>'
    : '<p class="admin-text-muted">No products yet</p>';
}

adminProductsList.forEach(p => {
if ((p.catalog_status || 'listed') === 'archived') return;
if (p.category) {
p.category.split(',').forEach(cat => addCategoryTag(cat));
}
});
window.allCategories = allCategories;
renderExistingCategories();
} catch (err) {
console.error('Load products error:', err);
if (list) {
  const timedOut = err && (err.name === 'AbortError' || /aborted/i.test(String(err)));
  list.innerHTML = timedOut
    ? '<p class="admin-text-muted">Could not load products (timed out). Redeploy the Worker if this persists.</p>'
    : '<p class="admin-text-muted">Could not load products.</p>';
}
} finally {
clearTimeout(timer);
}
}

document.getElementById('product-form').addEventListener('submit', async (e) => {
e.preventDefault();
const id = document.getElementById('product-id').value;
const imageUrl = uploadedProductImage || document.getElementById('product-image').value;
const preorderChecked = document.getElementById('product-preorder').checked;
const releaseDate = preorderChecked ? document.getElementById('product-release-date').value : null;

const data = {
name: document.getElementById('product-name').value,
slug: document.getElementById('product-slug').value,
ean: document.getElementById('product-ean').value,
summary: document.getElementById('product-summary').value,
full_description: document.getElementById('description-content').innerHTML,
price: Math.round(parseFloat(document.getElementById('product-price').value) * 100),
stock_quantity: parseInt(document.getElementById('product-stock').value),
category: window.ShopCategories ? ShopCategories.normalizeField(selectedCategories.join(',')) : selectedCategories.join(','),
image_url: imageUrl,
gallery_urls: productGalleryUrls.slice(),
is_active: document.getElementById('product-active').checked ? 1 : 0,
release_date: releaseDate
};

const costRaw = document.getElementById('product-cost').value.trim();
if (!id && costRaw !== '') {
  const unitCost = Math.round(parseFloat(costRaw) * 100);
  const supplier = document.getElementById('product-supplier').value.trim();
  const paidFrom = document.getElementById('product-cost-paid').value;
  if (!Number.isFinite(unitCost) || unitCost < 0) {
    alert('Enter a valid cost per unit, or leave it blank.');
    return;
  }
  if (!supplier) {
    alert('Enter the supplier for this stock, or leave the cost blank.');
    return;
  }
  data.opening_stock = {
    unit_cost_pence: unitCost,
    supplier,
    paid: !!paidFrom,
    paid_from: paidFrom || null,
    received_date: formatAccountsIsoDate(new Date())
  };
}

try {
const url = id ? `${API_BASE}/admin/products/${id}` : `${API_BASE}/admin/products`;
const method = id ? 'PUT' : 'POST';

const res = await fetch(url, {
method,
headers: {
'Content-Type': 'application/json',
'X-Session-Token': sessionToken
},
body: JSON.stringify(data)
});

if (res.ok) {
const createMore = !id && document.getElementById('product-create-more') && document.getElementById('product-create-more').checked;
if (createMore) {
  document.getElementById('product-id').value = '';
  setProductFormAddMode();
  scrollToProductForm();
} else {
  resetProductForm();
}
loadProducts();
if (typeof loadShopCategories === 'function') loadShopCategories();
} else {
const errBody = await res.json().catch(() => ({}));
if (errBody.error === 'ean_already_exists') {
alert('That EAN is already used on another product.');
} else if (errBody.error === 'slug_already_exists') {
alert('That URL slug is already used on another product.');
} else {
alert('Failed to save product');
}
}
} catch (err) {
alert('Error saving product');
}
});

document.getElementById('cancel-product-edit').addEventListener('click', () => {
resetProductForm();
});

function scrollToProductForm() {
const heading = document.getElementById('product-form-title');
if (heading && heading.scrollIntoView) {
  heading.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
}

function setProductStockTracked(tracked) {
const stockInput = document.getElementById('product-stock');
stockInput.readOnly = !!tracked;
document.getElementById('product-stock-tracked-note').style.display = tracked ? 'block' : 'none';
}

function setProductFormAddMode() {
document.getElementById('product-form-title').textContent = 'Add New Product';
document.getElementById('product-submit-text').textContent = 'Add Product';
document.getElementById('cancel-product-edit').style.display = 'none';
document.getElementById('product-cost-fields').style.display = 'block';
setProductStockTracked(false);
}

function setProductFormEditMode() {
document.getElementById('product-form-title').textContent = 'Edit Product';
document.getElementById('product-submit-text').textContent = 'Update Product';
document.getElementById('cancel-product-edit').style.display = 'block';
document.getElementById('product-cost-fields').style.display = 'none';
}

function resetProductForm() {
document.getElementById('product-form').reset();
document.getElementById('product-id').value = '';
document.getElementById('description-content').innerHTML = '';
setProductFormAddMode();
document.getElementById('product-image-preview').innerHTML = '';
document.getElementById('product-preorder').checked = false;
document.getElementById('product-release-date').value = '';
document.getElementById('preorder-date-container').style.display = 'none';
selectedCategories = [];
window.selectedCategories = selectedCategories;
renderCategoryTags();
renderExistingCategories();
uploadedProductImage = null;
productGalleryUrls = [];
renderProductGallery();
const uploadInput = document.getElementById('product-image-upload');
if (uploadInput) uploadInput.value = '';
}

function fillProductFormFromProduct(product) {
document.getElementById('product-name').value = product.name;
document.getElementById('product-slug').value = product.slug;
document.getElementById('product-ean').value = product.ean || '';
document.getElementById('product-summary').value = product.summary || '';
document.getElementById('description-content').innerHTML = product.full_description || '';
document.getElementById('product-price').value = (product.price / 100).toFixed(2);
document.getElementById('product-stock').value = product.stock_quantity;
document.getElementById('product-image').value = product.image_url || '';
document.getElementById('product-active').checked = product.is_active === 1;

selectedCategories = product.category
  ? (window.ShopCategories ? ShopCategories.parseField(product.category) : product.category.split(',').map(c => c.trim()).filter(Boolean))
  : [];
window.selectedCategories = selectedCategories;
renderCategoryTags();
renderExistingCategories();

if (product.release_date) {
document.getElementById('product-preorder').checked = true;
document.getElementById('product-release-date').value = product.release_date;
document.getElementById('preorder-date-container').style.display = 'block';
} else {
document.getElementById('product-preorder').checked = false;
document.getElementById('product-release-date').value = '';
document.getElementById('preorder-date-container').style.display = 'none';
}

if (product.image_url) {
document.getElementById('product-image-preview').innerHTML =
`<img src="${product.image_url}" class="image-preview" alt="Current">`;
} else {
document.getElementById('product-image-preview').innerHTML = '';
}
uploadedProductImage = null;
productGalleryUrls = parseAdminGalleryUrls(product.gallery_urls);
renderProductGallery();
const uploadInput = document.getElementById('product-image-upload');
if (uploadInput) uploadInput.value = '';
}

function getAdminProductById(id) {
return (adminProductsList || []).find(p => Number(p.id) === Number(id));
}

async function editProduct(id) {
try {
const product = getAdminProductById(id);
if (!product) return;

document.getElementById('product-id').value = product.id;
fillProductFormFromProduct(product);
setProductFormEditMode();
setProductStockTracked(Number(product.cost_tracked) === 1);
scrollToProductForm();
} catch (err) {
alert('Error loading product');
}
}

function duplicateProduct(id) {
try {
const product = getAdminProductById(id);
if (!product) return;

document.getElementById('product-id').value = '';
fillProductFormFromProduct(product);
setProductFormAddMode();
scrollToProductForm();
} catch (err) {
alert('Error duplicating product');
}
}

window.duplicateProduct = duplicateProduct;

async function deleteProduct(id, name) {
if (!confirm(`Delete product "${name}"?`)) return;

try {
const res = await fetch(`${API_BASE}/admin/products/${id}`, {
method: 'DELETE',
headers: { 'X-Session-Token': sessionToken }
});

if (res.ok) {
loadProducts();
} else {
alert('Failed to delete product');
}
} catch (err) {
alert('Error deleting product');
}
}

// Events
document.getElementById('event-title').addEventListener('input', (e) => {
const slug = e.target.value
.toLowerCase()
.replace(/[^a-z0-9]+/g, '-')
.replace(/^-+|-+$/g, '');
document.getElementById('event-slug').value = slug;
});

async function loadEvents() {
try {
const res = await fetch(`${API_BASE}/admin/events`, {
  headers: { 'X-Session-Token': sessionToken }
});
const payload = await res.json();
const events = payload.events || [];
const list = document.getElementById('events-list');
const now = Date.now();
const upcoming = [];
const undated = [];
events.forEach(event => {
  const when = adminListEventTime(event);
  if (when === null) return;
  if (when === undefined) undated.push(event);
  else if (when >= now) upcoming.push(event);
});
upcoming.sort((a, b) => adminListEventTime(a) - adminListEventTime(b));

if (!upcoming.length && !undated.length) {
list.innerHTML = '<p style="color: rgb(var(--color-neutral-500));">No upcoming events</p>';
return;
}

const months = [];
const byMonth = new Map();
upcoming.forEach(event => {
  const when = new Date(adminListEventTime(event));
  const key = when.getFullYear() + '-' + String(when.getMonth() + 1).padStart(2, '0');
  if (!byMonth.has(key)) {
    byMonth.set(key, {
      label: when.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }),
      events: []
    });
    months.push(key);
  }
  byMonth.get(key).events.push(event);
});

let html = months.map((key, index) => {
  const group = byMonth.get(key);
  return '<h3 class="' + (index === 0 ? 'admin-mt-0' : 'admin-mt-3') + '">' + group.label + '</h3>' +
    group.events.map(renderAdminEventCard).join('');
}).join('');
if (undated.length) {
  html += '<h3 class="admin-mt-3">Date not set</h3>' + undated.map(renderAdminEventCard).join('');
}
list.innerHTML = html;
} catch (err) {
console.error('Load events error:', err);
}
}

document.getElementById('event-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = document.getElementById('event-id').value;
  const imageUrl = uploadedEventBundle?.image_url || document.getElementById('event-image').value.trim();
  const imageUrlCard = uploadedEventBundle?.image_url_card ?? (document.getElementById('event-image-card').value.trim() || null);
  const imageUrlHero = uploadedEventBundle?.image_url_hero ?? (document.getElementById('event-image-hero').value.trim() || null);
  const requiresPurchase = document.getElementById('event-requires-purchase').checked;
  const isRecurring = document.getElementById('event-is-recurring').checked;

  const data = {
    title: document.getElementById('event-title').value,
    slug: document.getElementById('event-slug').value,
    organiser: document.getElementById('event-organiser').value,
    description: document.getElementById('event-description').value,
    seo_description: document.getElementById('event-seo-description').value,
    seo_organizer: document.getElementById('event-seo-organizer').value,
    seo_image: document.getElementById('event-seo-image').value,
    full_description: document.getElementById('event-full-description').innerHTML,
    event_date: isRecurring ? '2025-01-01' : document.getElementById('event-date').value,
    time: isRecurring ? document.getElementById('recurring-time').value : document.getElementById('event-time').value,
    end_time: isRecurring ? document.getElementById('recurring-end-time').value : document.getElementById('event-end-time').value,
    requires_purchase: requiresPurchase ? 1 : 0,
    membership_price: requiresPurchase ? parseFloat(document.getElementById('event-member-price').value) : 0,
    non_membership_price: requiresPurchase ? parseFloat(document.getElementById('event-nonmember-price').value) : 0,
    max_attendees: requiresPurchase ? (parseInt(document.getElementById('event-max-attendees').value) || null) : null,
    location: document.getElementById('event-location').value,
    image_url: imageUrl || null,
    image_url_card: imageUrlCard || null,
    image_url_hero: imageUrlHero || null,
    is_active: document.getElementById('event-active').checked ? 1 : 0,
    is_recurring: isRecurring ? 1 : 0,
    recurrence_pattern: isRecurring ? getRecurrencePattern() : null,
    recurrence_end_date: isRecurring ? (document.getElementById('recurrence-end-date').value || null) : null
  };

  try {
    const url = id ? `${API_BASE}/admin/events/${id}` : `${API_BASE}/admin/events`;
    const method = id ? 'PUT' : 'POST';

    const res = await fetch(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'X-Session-Token': sessionToken
      },
      body: JSON.stringify(data)
    });

    if (res.ok) {
      const saved = await res.json().catch(() => ({}));
      const eventId = id || saved.id;
      let blockNote = '';
      try {
        const shouldBlock = document.getElementById('event-block-table-bookings').checked;
        const blockResult = await syncEventTableBookingBlocks({
          eventId,
          eventTitle: data.title,
          shouldBlock
        });
        if (shouldBlock && blockResult.created > 0) {
          blockNote = ` ${blockResult.created} table booking block${blockResult.created === 1 ? '' : 's'} created.`;
        }
      } catch (blockErr) {
        blockNote = ' Warning: table booking blocks could not be updated — ' + blockErr.message;
      }

      document.getElementById('event-form').reset();
      document.getElementById('event-id').value = '';
      document.getElementById('event-form-title').textContent = 'Add New Event';
      document.getElementById('event-submit-text').textContent = 'Add Event';
      document.getElementById('cancel-event-edit').style.display = 'none';
      document.getElementById('event-image-preview').innerHTML = '';
      document.getElementById('event-full-description').innerHTML = '';
      document.getElementById('event-seo-organizer').value = '';
      document.getElementById('event-seo-image').value = '';
      document.getElementById('event-image-card').value = '';
      document.getElementById('event-image-hero').value = '';
      await loadSeriesSessionsPanel(null);
uploadedEventBundle = null;
loadEvents();
alert('Event saved successfully!' + blockNote);
} else {
const error = await res.json();
alert('Failed to save event: ' + (error.detail || error.error || error.message || 'Unknown error'));
}
} catch (err) {
alert('Error saving event: ' + err.message);
}
});

document.getElementById('event-image')?.addEventListener('input', () => {
  const v = document.getElementById('event-image').value.trim();
  if (!uploadedEventBundle || v !== uploadedEventBundle.image_url) {
    uploadedEventBundle = null;
    document.getElementById('event-image-card').value = '';
    document.getElementById('event-image-hero').value = '';
  }
});

document.getElementById('cancel-event-edit').addEventListener('click', () => {
document.getElementById('event-form').reset();
document.getElementById('event-id').value = '';
document.getElementById('event-slug').value = '';
document.getElementById('event-full-description').innerHTML = '';
document.getElementById('event-seo-description').value = '';
document.getElementById('event-seo-organizer').value = '';
document.getElementById('event-seo-image').value = '';
document.getElementById('event-end-time').value = '';
document.getElementById('recurring-end-time').value = '';
document.getElementById('event-requires-purchase').checked = true;
document.getElementById('event-block-table-bookings').checked = false;
document.getElementById('event-pricing-fields').style.display = 'block';
document.getElementById('event-form-title').textContent = 'Add New Event';
document.getElementById('event-submit-text').textContent = 'Add Event';
document.getElementById('cancel-event-edit').style.display = 'none';
document.getElementById('event-image-preview').innerHTML = '';
document.getElementById('event-image-card').value = '';
document.getElementById('event-image-hero').value = '';
const seoBody = document.getElementById('seo-section-body');
const seoBtn = seoBody?.previousElementSibling;
if (seoBody) seoBody.classList.remove('is-open');
if (seoBtn) seoBtn.classList.remove('is-open');
uploadedEventBundle = null;
});

async function editEvent(id) {
  try {
    const res = await fetch(`${API_BASE}/admin/events/${id}`, {
      headers: { 'X-Session-Token': sessionToken }
    });
    const data = await res.json();
    const event = data.event || data;

    document.getElementById('event-id').value = event.id || event.event_id;
    document.getElementById('event-title').value = event.title || event.event_name;
    document.getElementById('event-slug').value = event.slug || '';
    document.getElementById('event-organiser').value = event.organiser || '';
    document.getElementById('event-description').value = event.description || '';
    document.getElementById('event-seo-description').value = event.seo_description || '';
    document.getElementById('event-seo-organizer').value = event.seo_organizer || '';
    document.getElementById('event-seo-image').value = event.seo_image || '';
    if (event.seo_description || event.seo_organizer || event.seo_image) {
      const seoBody = document.getElementById('seo-section-body');
      const seoBtn = seoBody?.previousElementSibling;
      if (seoBody) seoBody.classList.add('is-open');
      if (seoBtn) seoBtn.classList.add('is-open');
    }
    document.getElementById('event-full-description').innerHTML = event.full_description || '';

    // Parse datetime (treat as local time, not UTC)
    if (event.event_datetime) {
      // Split the ISO string directly without Date parsing to avoid timezone conversion
      const datetimeStr = event.event_datetime.replace('Z', ''); // Remove Z if present
      const [eventDate, eventTime] = datetimeStr.split('T');
      document.getElementById('event-date').value = eventDate;
      document.getElementById('event-time').value = eventTime ? eventTime.slice(0, 5) : '';
      if (event.is_recurring === 1) {
        document.getElementById('recurring-time').value = eventTime ? eventTime.slice(0, 5) : '';
      }
    }

    // Set end time
    if (event.end_time) {
      document.getElementById('event-end-time').value = event.end_time.slice(0, 5);
      document.getElementById('recurring-end-time').value = event.end_time.slice(0, 5);
    } else {
      document.getElementById('event-end-time').value = '';
      document.getElementById('recurring-end-time').value = '';
    }

    document.getElementById('event-location').value = event.location || '';
    document.getElementById('event-image').value = event.image_url || '';
    document.getElementById('event-image-card').value = event.image_url_card || '';
    document.getElementById('event-image-hero').value = event.image_url_hero || '';

    // Pricing
    const requiresPurchase = event.requires_purchase === 1;
    document.getElementById('event-requires-purchase').checked = requiresPurchase;
    toggleEventPricing();

    if (requiresPurchase) {
      document.getElementById('event-member-price').value = event.membership_price || '';
      document.getElementById('event-nonmember-price').value = event.non_membership_price || '';
      document.getElementById('event-max-attendees').value = event.capacity || '';
    }

    document.getElementById('event-active').checked = event.is_active === 1;

    // Recurring event fields
    const isRecurring = event.is_recurring === 1;
    document.getElementById('event-is-recurring').checked = isRecurring;
    toggleRecurringFields();
    
    if (isRecurring && event.recurrence_pattern) {
      setRecurrencePattern(event.recurrence_pattern);
    }
    
    if (event.recurrence_end_date) {
      document.getElementById('recurrence-end-date').value = event.recurrence_end_date;
    }

    if (isRecurring) {
      updateRecurrencePreview();
      await loadSeriesSessionsPanel(id);
    } else {
      await loadSeriesSessionsPanel(null);
    }

    if (event.image_url) {
      const card = event.image_url_card || event.image_url;
      const hero = event.image_url_hero || event.image_url;
      document.getElementById('event-image-preview').innerHTML =
        `<div style="display:flex;gap:0.5rem;flex-wrap:wrap;align-items:flex-start;">
          <div><div style="font-size:0.7rem;color:rgb(var(--color-neutral-500));">Main</div><div class="event-export-thumb event-export-thumb--main"><img src="${event.image_url}" alt="Current"></div></div>
          <div><div style="font-size:0.7rem;color:rgb(var(--color-neutral-500));">Card</div><div class="event-export-thumb event-export-thumb--card"><img src="${card}" alt="Card"></div></div>
          <div><div style="font-size:0.7rem;color:rgb(var(--color-neutral-500));">Hero</div><div class="event-export-thumb event-export-thumb--hero"><img src="${hero}" alt="Hero"></div></div>
        </div>`;
    }

    document.getElementById('event-form-title').textContent = 'Edit Event';
    document.getElementById('event-submit-text').textContent = 'Update Event';
    document.getElementById('cancel-event-edit').style.display = 'block';
    document.getElementById('event-block-table-bookings').checked = await eventHasTableBookingBlocks(id);
    document.getElementById('event-form').scrollIntoView({ behavior: 'smooth' });
  } catch (err) {
    alert('Error loading event: ' + err.message);
  }
}

async function deleteEvent(id, title) {
  // First confirmation
  Modal.confirm({
    title: 'Delete Event',
    message: `Are you sure you want to delete "${utils.escapeHtml(title)}"?`,
    confirmText: 'Delete',
    confirmStyle: 'danger',
    onConfirm: async () => {
      try {
        const res = await fetch(`${API_BASE}/admin/events/${id}`, {
          method: 'DELETE',
          headers: { 'X-Session-Token': sessionToken }
        });

        if (res.ok) {
          loadEvents();
        } else {
          const data = await res.json();
          
          // Event has tickets - show warning with ticket holders
          if (data.error === 'has_tickets') {
            const ticketHolders = data.ticket_holders || [];
            const ticketCount = data.tickets_sold || 0;
            
            let message = `<div style="margin-bottom: 1rem;">
              <p style="color: #dc2626; font-weight: 600; margin-bottom: 0.75rem;">
                ⚠️ WARNING: "${utils.escapeHtml(data.event_name)}" has ${ticketCount} ticket(s) sold.
              </p>
              <p style="margin-bottom: 0.75rem;">The following users have purchased tickets:</p>
              <ul style="margin: 0.5rem 0; padding-left: 1.5rem;">
                ${ticketHolders.map(holder => 
                  `<li>${utils.escapeHtml(holder.name)} (${utils.escapeHtml(holder.email)}) - ${holder.ticket_count} ticket(s)</li>`
                ).join('')}
              </ul>
              <p style="color: #dc2626; margin-top: 1rem;">
                🗑️ If you delete this event, ALL ${ticketCount} ticket(s) will be permanently deleted.
              </p>
            </div>`;
            
            Modal.confirm({
              title: 'Confirm Deletion',
              message: message,
              confirmText: 'Delete Event & Tickets',
              cancelText: 'Cancel',
              confirmStyle: 'danger',
              size: 'md',
              onConfirm: async () => {
                // Force delete with all tickets
                const forceRes = await fetch(`${API_BASE}/admin/events/${id}?force=true`, {
                  method: 'DELETE',
                  headers: { 'X-Session-Token': sessionToken }
                });
                
                if (forceRes.ok) {
                  Modal.alert({
                    title: 'Success',
                    message: 'Event and all associated tickets deleted successfully'
                  });
                  loadEvents();
                } else {
                  Modal.alert({
                    title: 'Error',
                    message: 'Failed to delete event'
                  });
                }
              }
            });
          } else {
            Modal.alert({
              title: 'Error',
              message: 'Failed to delete event'
            });
          }
        }
      } catch (err) {
        console.error('Delete event error:', err);
        Modal.alert({
          title: 'Error',
          message: 'Error deleting event'
        });
      }
    }
  });
}

// Recent Activity
const ACTIVITY_TYPE_LABELS = {
  account_created: { label: 'Account created', color: '#6366f1' },
  membership_new: { label: 'New membership', color: '#4CAF50' },
  membership_expired: { label: 'Membership expired', color: '#f44336' },
  event_purchase: { label: 'Event ticket', color: '#2196F3' },
  event_registration: { label: 'Event registration', color: '#0ea5e9' },
  table_booking: { label: 'Table booking', color: '#14b8a6' },
  shop_order: { label: 'Shop order', color: '#8b5cf6' },
  donation: { label: 'Donation', color: '#ec4899' },
  sponsorship: { label: 'Sponsorship', color: '#f59e0b' }
};

let recentActivityCache = [];
let recentActivityDays = '30';

const PLAN_LABELS = { monthly: 'Monthly', quarterly: 'Quarterly', annual: 'Annual' };

function getActivityTypeFilters() {
  const enabled = new Set();
  document.querySelectorAll('.activity-type-filter:checked').forEach(cb => {
    if (cb.dataset.activityType) enabled.add(cb.dataset.activityType);
  });
  return enabled;
}

function renderActivityRow(activity) {
  const occurred = new Date(activity.occurred_at);
  const typeConfig = ACTIVITY_TYPE_LABELS[activity.activity_type] || { label: activity.activity_type, color: '#666' };
  const amount = activity.display_amount ? `£${activity.display_amount}` : '—';
  const person = activity.name
    ? `<div style="font-weight: 500;">${escapeHtml(activity.name)}</div><div class="admin-text-sm admin-text-muted">${escapeHtml(activity.email || '')}</div>`
    : `<div class="admin-text-sm">${escapeHtml(activity.email || '—')}</div>`;

  return `
    <tr style="border-bottom: 1px solid rgb(var(--color-neutral-200));">
      <td style="padding: 1rem; white-space: nowrap;">
        <div style="font-weight: 500;">${occurred.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</div>
        <div class="admin-text-sm admin-text-muted">${occurred.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</div>
      </td>
      <td style="padding: 1rem;">
        <span class="admin-text-sm" style="padding: 0.25rem 0.75rem; background: ${typeConfig.color}22; color: ${typeConfig.color}; border-radius: 4px; font-weight: 600; white-space: nowrap;">
          ${typeConfig.label}
        </span>
      </td>
      <td style="padding: 1rem;">${person}</td>
      <td class="admin-text-sm" style="padding: 1rem;">${escapeHtml(formatActivityDetail(activity))}</td>
      <td style="padding: 1rem; font-weight: 500;">${amount}</td>
    </tr>
  `;
}

function renderRecentActivityTable() {
  const tableBody = document.getElementById('activity-list');
  if (!tableBody) return;

  if (!recentActivityCache.length) {
    tableBody.innerHTML = `
      <tr>
        <td colspan="5" class="admin-text-center admin-text-muted" style="padding: 3rem;">
          No activity in the last ${recentActivityDays} days
        </td>
      </tr>
    `;
    return;
  }

  const enabledTypes = getActivityTypeFilters();
  const visible = recentActivityCache.filter(a => enabledTypes.has(a.activity_type));

  if (!visible.length) {
    tableBody.innerHTML = `
      <tr>
        <td colspan="5" class="admin-text-center admin-text-muted" style="padding: 3rem;">
          No activity matches the selected filters
        </td>
      </tr>
    `;
    return;
  }

  tableBody.innerHTML = visible.map(renderActivityRow).join('');
}

function soloActivityTypeFilter(type) {
  document.querySelectorAll('.activity-type-filter').forEach(cb => {
    cb.checked = cb.dataset.activityType === type;
  });
  renderRecentActivityTable();
}

function initActivityTypeFilters() {
  document.querySelectorAll('.activity-type-filter').forEach(cb => {
    if (cb.dataset.activityFilterBound) return;
    cb.dataset.activityFilterBound = '1';
    cb.addEventListener('change', renderRecentActivityTable);
  });
  document.querySelectorAll('.activity-type-filter-solo').forEach(span => {
    if (span.dataset.activitySoloBound) return;
    span.dataset.activitySoloBound = '1';
    span.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const type = span.dataset.activityType;
      if (type) soloActivityTypeFilter(type);
    });
    span.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      const type = span.dataset.activityType;
      if (type) soloActivityTypeFilter(type);
    });
  });
}

function mapBookingToActivity(booking) {
  const tablePart = booking.table_type || 'Table';
  const datePart = booking.booking_date || '';
  const timePart = [booking.start_time, booking.end_time].filter(Boolean).join('–');
  const detail = timePart ? `${tablePart} · ${datePart}, ${timePart}` : `${tablePart} · ${datePart}`;
  const paid = Number(booking.amount_paid);
  const displayAmount = Number.isFinite(paid) && paid > 0 ? paid.toFixed(2) : null;
  return {
    activity_type: 'table_booking',
    occurred_at: booking.created_at,
    email: booking.user_email,
    name: booking.user_name,
    detail,
    display_amount: displayAmount,
    currency: 'GBP',
    ref_id: booking.id
  };
}

function mergeAndSortActivityRows(d1Activities, bookings) {
  const bookingRows = (bookings || []).map(mapBookingToActivity);
  return [...(d1Activities || []), ...bookingRows].sort((a, b) => {
    const ta = Date.parse(a.occurred_at || '') || 0;
    const tb = Date.parse(b.occurred_at || '') || 0;
    return tb - ta;
  });
}

function formatActivityDetail(activity) {
  const type = activity.activity_type;
  const detail = activity.detail || '';
  if (type === 'membership_new' || type === 'membership_expired') {
    return PLAN_LABELS[detail] || detail || '—';
  }
  if (type === 'shop_order') {
    return detail ? `Order ${detail}` : '—';
  }
  if (type === 'event_purchase' || type === 'event_registration' || type === 'table_booking') {
    return detail || '—';
  }
  if (type === 'donation') {
    return detail ? `Campaign: ${detail}` : '—';
  }
  if (type === 'sponsorship') {
    return detail === 'claimed' ? 'Claimed by member' : 'Purchased (pool)';
  }
  return '—';
}

async function loadRecentActivity() {
  const tableBody = document.getElementById('activity-list');
  if (!tableBody) return;

  recentActivityDays = document.getElementById('activity-days-filter')?.value || '30';
  initActivityTypeFilters();
  tableBody.innerHTML = `
    <tr>
      <td colspan="5" class="admin-text-center admin-text-muted" style="padding: 3rem;">
        Loading activity...
      </td>
    </tr>
  `;

  try {
    const bookingHeaders = sessionToken ? { Authorization: 'Bearer ' + sessionToken } : {};
    const [activityRes, bookingsRes] = await Promise.all([
      fetch(`${API_BASE}/admin/recent-activity?days=${encodeURIComponent(recentActivityDays)}&limit=100`, {
        headers: { 'X-Session-Token': sessionToken }
      }),
      fetch(`${BOOKINGS_API}/api/bookings/recent?days=${encodeURIComponent(recentActivityDays)}&limit=100`, {
        headers: bookingHeaders
      }).catch(() => null)
    ]);

    if (!activityRes.ok) throw new Error('Failed to fetch activity');

    const data = await activityRes.json();
    const d1Activities = data.success && Array.isArray(data.activities) ? data.activities : [];
    let bookings = [];
    if (bookingsRes && bookingsRes.ok) {
      const bookingsData = await bookingsRes.json();
      bookings = Array.isArray(bookingsData.bookings) ? bookingsData.bookings : [];
    }
    recentActivityCache = mergeAndSortActivityRows(d1Activities, bookings).slice(0, 100);
    renderRecentActivityTable();
  } catch (err) {
    console.error('Error loading recent activity:', err);
    recentActivityCache = [];
    tableBody.innerHTML = `
      <tr>
        <td colspan="5" class="admin-text-center" style="padding: 3rem; color: #c00;">
          Failed to load activity. Please refresh.
        </td>
      </tr>
    `;
  }
}

// Orders / POS
let shopPosInitialized = false;
let eventPosInitialized = false;
async function loadOrders() {
  if (!sessionToken || typeof ShopPosAdmin === 'undefined') {
    const list = document.getElementById('orders-list');
    if (list) list.innerHTML = '<p class="admin-text-muted">POS UI failed to load.</p>';
    return;
  }
  if (!shopPosInitialized) {
    await ShopPosAdmin.init(API_BASE, sessionToken);
    shopPosInitialized = true;
  } else {
    await ShopPosAdmin.loadOrders(API_BASE, sessionToken);
  }
  if (typeof EventPosAdmin === 'undefined') return;
  if (!eventPosInitialized) {
    await EventPosAdmin.init(API_BASE, sessionToken);
    eventPosInitialized = true;
  } else {
    try {
      await EventPosAdmin.loadOptions(API_BASE, sessionToken);
    } catch (err) {
      const status = document.getElementById('event-pos-status');
      if (status) status.textContent = String(err.message || err);
    }
  }
}

// Registrations
async function loadRegistrations() {
  const list = document.getElementById('registrations-list');
  list.innerHTML = '<p class="admin-text-center admin-text-muted" style="padding: 2rem;">Loading...</p>';
  
  try {
    const res = await fetch(`${API_BASE}/admin/registrations`, {
      headers: {
        'X-Session-Token': sessionToken
      }
    });

    if (!res.ok) {
      throw new Error('Failed to fetch registrations');
    }

    const data = await res.json();
    
    if (!data.success || !data.events || data.events.length === 0) {
      list.innerHTML = '<p class="admin-text-center admin-text-muted" style="padding: 2rem;">No upcoming events with registrations</p>';
      return;
    }

    const events = data.events.slice().sort((a, b) => eventSortTime(a) - eventSortTime(b));
    const months = [];
    const byMonth = new Map();
    events.forEach(event => {
      const when = new Date(event.event_datetime);
      const known = !Number.isNaN(when.getTime());
      const key = known ? when.getFullYear() + '-' + String(when.getMonth() + 1).padStart(2, '0') : 'unknown';
      if (!byMonth.has(key)) {
        byMonth.set(key, {
          label: known ? when.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) : 'Date not set',
          events: []
        });
        months.push(key);
      }
      byMonth.get(key).events.push(event);
    });

    let html = '';
    months.forEach((key, index) => {
      const group = byMonth.get(key);
      html += '<h3 class="' + (index === 0 ? 'admin-mt-0' : 'admin-mt-3') + '">' + group.label + '</h3>';
      html += renderEventRegistrations(group.events);
    });

    list.innerHTML = html;
    
    // Add event listeners for view details buttons
    document.querySelectorAll('.view-registrations-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const eventId = btn.dataset.eventId;
        const eventName = btn.dataset.eventName;
        viewEventRegistrations(eventId, eventName);
      });
    });
  } catch (err) {
    console.error('Error loading registrations:', err);
    list.innerHTML = '<p style="color: #c00;">Failed to load registrations. Please refresh the page.</p>';
  }
}

function adminListEventTime(event) {
  if (event.type === 'series') {
    const raw = event.next_session && event.next_session.event_datetime;
    const t = Date.parse(raw || '');
    return Number.isNaN(t) ? null : t;
  }
  if (!event.event_datetime) return undefined;
  const t = Date.parse(event.event_datetime);
  return Number.isNaN(t) ? undefined : t;
}

function renderAdminEventCard(e) {
  const requiresPurchase = e.requires_purchase === 1;
  const isSeries = e.type === 'series';
  const nextDt = isSeries ? e.next_session?.event_datetime : e.event_datetime;
  const eventDate = nextDt ? new Date(nextDt).toLocaleDateString() : 'No date';
  const eventTime = nextDt ? new Date(nextDt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '';
  const eventId = e.id || e.event_id;
  const seriesBadge = isSeries ? '<span style="color: rgb(var(--color-primary-600)); font-size: 0.875rem; font-weight: 600;">Recurring series</span>' : '';
  const sessionCount = isSeries && e.sessions ? e.sessions.filter(s => s.is_active === 1 && Date.parse(s.event_datetime) >= Date.now()).length : 0;
  return `
<div class="item-card">
<div style="display: flex; gap: 1rem;">
${e.image_url ? `<img src="${e.image_url_card || e.image_url}" style="width: 80px; height: 80px; object-fit: cover; border-radius: 6px;">` : ''}
<div style="flex: 1;">
<h3>${e.title} ${e.is_active === 1 ? '' : '<span style="color: #999;">(Inactive)</span>'} ${requiresPurchase ? '' : '<span style="color: #2563eb; font-size: 0.875rem;">(Free Event)</span>'}</h3>
<p style="margin: 0.25rem 0;">${seriesBadge}${isSeries ? ` · ${sessionCount} upcoming session${sessionCount === 1 ? '' : 's'}` : ''}</p>
<p style="margin: 0.25rem 0; color: rgb(var(--color-neutral-600));">${e.description || ''}</p>
<p style="margin: 0.5rem 0;"><strong>${isSeries ? 'Next: ' : ''}${eventDate}</strong> ${eventTime} ${e.location ? `| ${e.location}` : ''}</p>
${requiresPurchase ? `<p style="margin: 0.5rem 0;">Member: £${(e.membership_price / 100).toFixed(2)} | Non-member: £${(e.non_membership_price / 100).toFixed(2)}${e.capacity ? ` | Max: ${e.capacity}` : ''}</p>` : ''}
</div>
</div>
<div class="item-actions">
<button class="btn-edit" onclick="editEvent(${eventId})">Edit</button>
<button class="btn-delete" onclick="deleteEvent(${eventId}, '${String(e.title).replace(/'/g, "\\'")}')">Delete</button>
${e.slug ? `<button class="btn-index" onclick="requestIndexing('event', '${e.slug}', this)">Index</button>` : ''}
</div>
</div>
`;
}

function eventSortTime(event) {
  const t = Date.parse(event.event_datetime);
  return Number.isNaN(t) ? Infinity : t;
}

function renderEventRegistrations(events) {
  return events.map(event => {
    const isFree = event.requires_purchase === 0;
    const eventDate = new Date(event.event_datetime);
    // Don't mark recurring events as past (they continue indefinitely)
    const isPast = event.is_recurring !== 1 && eventDate < new Date();
    const capacity = event.capacity || '∞';
    const percentage = event.capacity ? Math.round((event.tickets_sold / event.capacity) * 100) : 0;
    
    return `
      <div class="admin-card" style="margin-bottom: 1rem;">
        <div style="display: flex; justify-content: space-between; align-items: start; gap: 1rem; flex-wrap: wrap;">
          <div style="flex: 1; min-width: 200px;">
            <h4 style="margin: 0 0 0.5rem 0; font-size: 1.125rem;">${event.event_name}${event.is_recurring === 1 ? ' 🔄' : ''}</h4>
            <div class="admin-text-sm admin-text-muted" style="margin-bottom: 0.5rem;">
              📅 ${eventDate.toLocaleDateString('en-GB', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
            </div>
            ${isPast ? '<span style="background: rgb(var(--color-neutral-200)); color: rgb(var(--color-neutral-700)); padding: 0.25rem 0.75rem; border-radius: 4px; font-size: 0.75rem; font-weight: 600;">PAST EVENT</span>' : ''}
            ${!event.is_active ? '<span style="background: #fee2e2; color: #991b1b; padding: 0.25rem 0.75rem; border-radius: 4px; font-size: 0.75rem; font-weight: 600; margin-left: 0.5rem;">INACTIVE</span>' : ''}
          </div>
          <div style="text-align: right;">
            <div style="font-size: 2rem; font-weight: bold; color: rgb(var(--color-primary-600));">
              ${event.confirmed_registrations || 0}
            </div>
            <div class="admin-text-sm admin-text-muted">
              ${isFree ? 'Registered' : 'Tickets Sold'}
            </div>
            ${event.capacity ? `
              <div class="admin-mt-2">
                <div style="background: rgb(var(--color-neutral-200)); height: 6px; border-radius: 3px; overflow: hidden;">
                  <div style="background: rgb(var(--color-primary-600)); height: 100%; width: ${percentage}%; transition: width 0.3s;"></div>
                </div>
                <div class="admin-text-xs admin-text-muted admin-mt-1">
                  ${event.tickets_sold} / ${capacity}
                </div>
              </div>
            ` : ''}
            ${event.pending_registrations > 0 ? `
              <div class="admin-text-xs admin-mt-2" style="color: #f59e0b;">
                ⏳ ${event.pending_registrations} pending
              </div>
            ` : ''}
          </div>
        </div>
        <div class="admin-flex admin-mt-3" style="gap: 0.5rem;">
          <button 
            class="view-registrations-btn admin-btn-primary" 
            data-event-id="${event.event_id}"
            data-event-name="${event.event_name}">
            View Details
          </button>
        </div>
      </div>
    `;
  }).join('');
}

async function viewEventRegistrations(eventId, eventName) {
  // Create modal with loading state
  const modal = new Modal({
    title: `${eventName} - Registrations`,
    size: 'lg',
    content: '<p class="admin-text-center admin-text-muted" style="padding: 2rem;">Loading...</p>'
  });
  
  modal.open();
  
  try {
    const res = await fetch(`${API_BASE}/admin/events/${eventId}/registrations`, {
      headers: {
        'X-Session-Token': sessionToken
      }
    });

    if (!res.ok) {
      throw new Error('Failed to fetch event registrations');
    }

    const data = await res.json();
    
    if (!data.registrations || data.registrations.length === 0) {
      modal.setContent('<p class="admin-text-center admin-text-muted" style="padding: 2rem;">No registrations yet</p>');
      return;
    }

    const isFree = data.event.requires_purchase === 0;
    
    // Group registrations by status
    const groupedByStatus = {
      active: data.registrations.filter(r => r.status === 'active'),
      pending: data.registrations.filter(r => r.status === 'pending'),
      cancelled: data.registrations.filter(r => r.status === 'cancelled')
    };
    
    // Count totals
    const activeCount = groupedByStatus.active.length;
    const pendingCount = groupedByStatus.pending.length;
    const cancelledCount = groupedByStatus.cancelled.length;
    
    const statusConfigs = {
      active: {
        label: 'Active',
        color: '#065f46',
        bgColor: '#d1fae5',
        icon: '✓'
      },
      pending: {
        label: 'Pending',
        color: '#92400e',
        bgColor: '#fef3c7',
        icon: '⏳'
      },
      cancelled: {
        label: 'Cancelled',
        color: '#991b1b',
        bgColor: '#fee2e2',
        icon: '✕'
      }
    };
    
    // Build content with grouped sections
    let tableHTML = '';
    
    ['active', 'pending', 'cancelled'].forEach(status => {
      const regs = groupedByStatus[status];
      if (regs.length === 0) return;
      
      const config = statusConfigs[status];
      
      tableHTML += `
        <div class="admin-mb-3">
          <h4 style="margin: 0 0 1rem 0; padding: 0.5rem 1rem; background: ${config.bgColor}; color: ${config.color}; border-radius: 6px; font-size: 1rem; display: inline-flex; align-items: center; gap: 0.5rem;">
            <span>${config.icon}</span>
            ${config.label} (${regs.length})
          </h4>
          <table style="width: 100%; border-collapse: collapse; margin-top: 0.5rem;">
            <thead>
              <tr style="border-bottom: 2px solid rgb(var(--color-neutral-200));">
                <th style="text-align: left; padding: 0.75rem; font-weight: 600;">Name</th>
                <th style="text-align: left; padding: 0.75rem; font-weight: 600;">Email</th>
                ${!isFree ? '<th style="text-align: left; padding: 0.75rem; font-weight: 600;">Amount</th>' : ''}
                ${!isFree ? '<th style="text-align: left; padding: 0.75rem; font-weight: 600;">Payment</th>' : ''}
                <th style="text-align: left; padding: 0.75rem; font-weight: 600;">Date</th>
              </tr>
            </thead>
            <tbody>
              ${regs.map(reg => {
                const regDate = new Date(reg.created_at);
                
                // Amount is already in pounds from transactions table
                const amount = parseFloat(reg.amount);
                const displayAmount = !isNaN(amount) && amount > 0 ? `£${amount.toFixed(2)}` : 'FREE';
                const payLabels = { cash: 'Cash', bank_transfer: 'Bank transfer', sumup: 'SumUp' };
                const payLabel = reg.payment_method
                  ? (payLabels[reg.payment_method] || reg.payment_method)
                  : (!isNaN(amount) && amount > 0 ? 'SumUp' : '—');
                
                return `
                  <tr style="border-bottom: 1px solid rgb(var(--color-neutral-200));">
                    <td style="padding: 0.75rem;">${utils.escapeHtml(reg.name || 'N/A')}</td>
                    <td style="padding: 0.75rem;">${utils.escapeHtml(reg.email || '')}</td>
                    ${!isFree ? `<td style="padding: 0.75rem;">${displayAmount}</td>` : ''}
                    ${!isFree ? `<td style="padding: 0.75rem;">${utils.escapeHtml(payLabel)}</td>` : ''}
                    <td class="admin-text-sm" style="padding: 0.75rem;">${regDate.toLocaleDateString('en-GB', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `;
    });
    
    modal.setContent(`
      <div class="admin-card admin-mb-3">
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 1rem;">
          <div>
            <div class="admin-text-xs admin-text-muted" style="text-transform: uppercase; margin-bottom: 0.25rem;">Total</div>
            <div style="font-size: 1.5rem; font-weight: bold;">${data.registrations.length}</div>
          </div>
          <div>
            <div class="admin-text-xs" style="text-transform: uppercase; margin-bottom: 0.25rem; color: #065f46;">Active</div>
            <div style="font-size: 1.5rem; font-weight: bold; color: #065f46;">${activeCount}</div>
          </div>
          <div>
            <div class="admin-text-xs" style="text-transform: uppercase; margin-bottom: 0.25rem; color: #92400e;">Pending</div>
            <div style="font-size: 1.5rem; font-weight: bold; color: #92400e;">${pendingCount}</div>
          </div>
          <div>
            <div class="admin-text-xs" style="text-transform: uppercase; margin-bottom: 0.25rem; color: #991b1b;">Cancelled</div>
            <div style="font-size: 1.5rem; font-weight: bold; color: #991b1b;">${cancelledCount}</div>
          </div>
          ${data.event.capacity ? `
          <div>
            <div class="admin-text-xs admin-text-muted" style="text-transform: uppercase; margin-bottom: 0.25rem;">Capacity</div>
            <div style="font-size: 1.5rem; font-weight: bold;">${data.event.capacity}</div>
          </div>
          <div>
            <div class="admin-text-xs admin-text-muted" style="text-transform: uppercase; margin-bottom: 0.25rem;">Remaining</div>
            <div style="font-size: 1.5rem; font-weight: bold;">${data.event.capacity - data.event.tickets_sold}</div>
          </div>
          ` : ''}
        </div>
      </div>
      
      ${tableHTML || '<p class="admin-text-center admin-text-muted" style="padding: 2rem;">No registrations found</p>'}
    `);
  } catch (err) {
    console.error('Error loading event registrations:', err);
    modal.showError('Failed to load registrations');
  }
}

// Memberships
async function loadMemberships() {
  const tableBody = document.getElementById('memberships-list');
  const filter = document.getElementById('membership-filter')?.value || 'all';
  
  try {
    const res = await fetch(`${API_BASE}/admin/memberships?filter=${filter}`, {
      headers: {
        'X-Session-Token': sessionToken
      }
    });

    if (!res.ok) {
      throw new Error('Failed to fetch memberships');
    }

    const data = await res.json();
    
    // Filter out pending memberships
    const activeMemberships = data.memberships ? data.memberships.filter(m => m.status !== 'pending') : [];
    
    if (!data.success || !activeMemberships || activeMemberships.length === 0) {
      tableBody.innerHTML = `
        <tr>
          <td colspan="8" class="admin-text-center admin-text-muted" style="padding: 3rem;">
            No memberships found
          </td>
        </tr>
      `;
      updateMembershipStats(data.stats || {});
      return;
    }

    // Update stats
    updateMembershipStats(data.stats || {});

    // Render table rows
    tableBody.innerHTML = activeMemberships.map(membership => {
      const startDate = new Date(membership.start_date);
      const endDate = new Date(membership.end_date);
      const today = new Date();
      const daysLeft = Math.ceil((endDate - today) / (1000 * 60 * 60 * 24));
      
      let statusBadge, statusColor;
      if (membership.status === 'active') {
        if (daysLeft < 0) {
          statusBadge = 'Expired';
          statusColor = '#f44336';
        } else if (daysLeft <= 7) {
          statusBadge = 'Expiring';
          statusColor = '#ff9800';
        } else if (daysLeft <= 30) {
          statusBadge = 'Active';
          statusColor = '#ff9800';
        } else {
          statusBadge = 'Active';
          statusColor = '#4CAF50';
        }
      } else {
        statusBadge = membership.status.charAt(0).toUpperCase() + membership.status.slice(1);
        statusColor = '#9e9e9e';
      }

      const planNames = {
        monthly: 'Monthly',
        quarterly: 'Quarterly',
        annual: 'Annual'
      };

      return `
        <tr style="border-bottom: 1px solid rgb(var(--color-neutral-200));">
          <td style="padding: 1rem;">
            <div style="font-weight: 600;">${escapeHtml(membership.name || 'N/A')}</div>
          </td>
          <td style="padding: 1rem;">
            <div class="admin-text-sm admin-text-muted">${escapeHtml(membership.email)}</div>
          </td>
          <td style="padding: 1rem;">
            <span class="admin-text-sm" style="padding: 0.25rem 0.75rem; background: rgb(var(--color-primary-100)); color: rgb(var(--color-primary-700)); border-radius: 4px; font-weight: 600;">
              ${planNames[membership.plan] || membership.plan}
            </span>
          </td>
          <td class="admin-text-sm" style="padding: 1rem;">
            ${startDate.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
          </td>
          <td class="admin-text-sm" style="padding: 1rem;">
            ${endDate.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
          </td>
          <td style="padding: 1rem;">
            <div style="font-weight: 600; color: ${daysLeft < 0 ? '#f44336' : daysLeft <= 30 ? '#ff9800' : '#4CAF50'};">
              ${daysLeft < 0 ? 'Expired' : daysLeft === 0 ? 'Today' : daysLeft === 1 ? '1 day' : `${daysLeft} days`}
            </div>
          </td>
          <td style="padding: 1rem;">
            <span class="admin-text-xs" style="padding: 0.25rem 0.75rem; background: ${statusColor}; color: white; border-radius: 4px; font-weight: 600;">
              ${statusBadge}
            </span>
          </td>
          <td class="admin-text-center" style="padding: 1rem;">
            ${membership.auto_renew ? '✅' : '❌'}
          </td>
        </tr>
      `;
    }).join('');

  } catch (error) {
    console.error('Error loading memberships:', error);
    tableBody.innerHTML = `
      <tr>
        <td colspan="8" class="admin-text-center admin-text-muted" style="padding: 3rem;">
          Error loading memberships: ${error.message}
        </td>
      </tr>
    `;
  }
}

function updateMembershipStats(stats) {
  document.getElementById('stat-active').textContent = stats.total_active || 0;
  document.getElementById('stat-expiring').textContent = stats.expiring_soon || 0;
  document.getElementById('stat-monthly-revenue').textContent = stats.monthly_revenue ? `£${stats.monthly_revenue}` : '£0';
  document.getElementById('stat-auto-renew').textContent = stats.auto_renew_count || 0;
}

// Cron Jobs
let cronCurrentPage = 0;
const cronPageSize = 20;

async function loadCronLogs(page = 0) {
  cronCurrentPage = page;
  const tableBody = document.getElementById('cron-logs-table');
  const summaryDiv = document.getElementById('cron-summary');
  const paginationDiv = document.getElementById('cron-pagination');
  const jobFilter = document.getElementById('cron-job-filter')?.value || '';
  
  try {
    const offset = page * cronPageSize;
    let url = `${API_BASE}/admin/cron-logs?limit=${cronPageSize}&offset=${offset}`;
    if (jobFilter) {
      url += `&job_name=${encodeURIComponent(jobFilter)}`;
    }

    const res = await fetch(url, {
      headers: {
        'X-Session-Token': sessionToken
      }
    });

    if (!res.ok) {
      throw new Error('Failed to fetch cron logs');
    }

    const data = await res.json();
    
    // Render summary cards
    if (data.summary && data.summary.length > 0) {
      summaryDiv.innerHTML = data.summary.map(job => {
        const successRate = job.total_runs > 0 
          ? Math.round(((job.completed || 0) / job.total_runs) * 100) 
          : 0;
        const lastRun = job.last_run ? new Date(job.last_run).toLocaleString() : 'Never';
        
        return `
          <div class="admin-card">
            <h3 class="admin-text-muted" style="margin: 0 0 1rem 0; font-size: 1rem;">
              ${formatJobName(job.job_name)}
            </h3>
            <div class="admin-text-sm" style="display: grid; gap: 0.5rem;">
              <div style="display: flex; justify-content: space-between;">
                <span class="admin-text-muted">Total Runs (7d):</span>
                <strong>${job.total_runs}</strong>
              </div>
              <div style="display: flex; justify-content: space-between;">
                <span class="admin-text-muted">Success Rate:</span>
                <strong style="color: ${successRate >= 90 ? '#4CAF50' : successRate >= 70 ? '#ff9800' : '#f44336'};">${successRate}%</strong>
              </div>
              <div style="display: flex; justify-content: space-between;">
                <span class="admin-text-muted">Processed:</span>
                <strong>${job.total_processed || 0}</strong>
              </div>
              <div style="display: flex; justify-content: space-between;">
                <span class="admin-text-muted">Last Run:</span>
                <strong class="admin-text-xs">${lastRun}</strong>
              </div>
            </div>
          </div>
        `;
      }).join('');
    } else {
      summaryDiv.innerHTML = '<p class="admin-text-muted">No job summary available</p>';
    }
    
    // Render logs table
    if (!data.logs || data.logs.length === 0) {
      tableBody.innerHTML = `
        <tr>
          <td colspan="8" class="admin-text-center admin-text-muted" style="padding: 2rem;">
            No cron job logs found
          </td>
        </tr>
      `;
      paginationDiv.innerHTML = '';
      return;
    }

    tableBody.innerHTML = data.logs.map(log => {
      const startDate = new Date(log.started_at);
      const duration = log.completed_at 
        ? Math.round((new Date(log.completed_at) - startDate) / 1000) 
        : null;
      
      const statusColors = {
        completed: '#4CAF50',
        failed: '#f44336',
        partial: '#ff9800',
        running: '#2196F3'
      };
      const statusColor = statusColors[log.status] || '#666';
      
      return `
        <tr style="border-bottom: 1px solid rgb(var(--color-neutral-200));">
          <td style="padding: 1rem;">
            <strong>${formatJobName(log.job_name)}</strong>
          </td>
          <td style="padding: 1rem;">
            <div style="font-weight: 500;">${startDate.toLocaleDateString()}</div>
            <div class="admin-text-sm admin-text-muted">${startDate.toLocaleTimeString()}</div>
          </td>
          <td style="padding: 1rem;">
            ${duration !== null ? `${duration}s` : '-'}
          </td>
          <td style="padding: 1rem;">
            <span class="admin-text-sm" style="padding: 0.25rem 0.75rem; background: ${statusColor}22; color: ${statusColor}; border-radius: 4px; font-weight: 500; text-transform: uppercase;">
              ${log.status}
            </span>
          </td>
          <td class="admin-text-center" style="padding: 1rem;">
            ${log.records_processed || 0}
          </td>
          <td class="admin-text-center" style="padding: 1rem; color: #4CAF50; font-weight: 500;">
            ${log.records_succeeded || 0}
          </td>
          <td class="admin-text-center" style="padding: 1rem; color: #f44336; font-weight: 500;">
            ${log.records_failed || 0}
          </td>
          <td class="admin-text-sm" style="padding: 1rem;">
            ${log.error_message ? `<span style="color: #f44336;" title="${log.error_message}">⚠️ Error</span>` : ''}
            ${log.details ? `<button onclick="showCronDetails(${log.log_id}, '${escapeHtml(log.details)}')" class="admin-text-xs" style="padding: 0.25rem 0.5rem; background: rgb(var(--color-neutral-200)); border: none; border-radius: 4px; cursor: pointer;">View</button>` : '-'}
          </td>
        </tr>
      `;
    }).join('');

    // Render pagination
    const hasMore = data.logs.length === cronPageSize;
    paginationDiv.innerHTML = `
      <button 
        onclick="loadCronLogs(${page - 1})" 
        ${page === 0 ? 'disabled' : ''}
        class="${page === 0 ? 'admin-btn-secondary' : 'admin-btn-primary'}" 
        style="cursor: ${page === 0 ? 'not-allowed' : 'pointer'}; opacity: ${page === 0 ? '0.5' : '1'};">
        ← Previous
      </button>
      <span>Page ${page + 1}</span>
      <button 
        onclick="loadCronLogs(${page + 1})" 
        ${!hasMore ? 'disabled' : ''}
        class="${!hasMore ? 'admin-btn-secondary' : 'admin-btn-primary'}" 
        style="cursor: ${!hasMore ? 'not-allowed' : 'pointer'}; opacity: ${!hasMore ? '0.5' : '1'};">
        Next →
      </button>
    `;

  } catch (err) {
    console.error('Error loading cron logs:', err);
    tableBody.innerHTML = `
      <tr>
        <td colspan="8" class="admin-text-center" style="padding: 2rem; color: #f44336;">
          Error loading cron logs: ${err.message}
        </td>
      </tr>
    `;
  }
}

function formatJobName(jobName) {
  const names = {
    auto_renewals: '🔄 Auto Renewals',
    event_reminders: '📧 Event Reminders',
    payment_reconciliation: '💳 Payment Reconciliation',
    bgg_board_games_sync: '🎲 Board Games Sync'
  };
  return names[jobName] || jobName;
}

async function syncBoardGames() {
  const button = document.getElementById('sync-board-games-btn');
  const originalText = button.innerHTML;
  
  try {
    button.disabled = true;
    button.innerHTML = '⏳ Syncing...';
    button.style.opacity = '0.6';
    
    const response = await fetch('https://dicebastiongames-9ze9m.bunny.run/api/boardgames/sync', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${sessionToken}`
      }
    });
    
    if (!response.ok) {
      throw new Error('Sync failed');
    }
    
    const data = await response.json();
    
    if (data.success) {
      const stats = data.stats || {};
      const message = `✅ Synced! Created: ${stats.created || 0}, Updated: ${stats.updated || 0}, Images: ${stats.imagesUploaded || 0}`;
      button.innerHTML = message;
      
      // Show detailed results in a modal if there were errors
      if (data.errors && data.errors.length > 0) {
        const modal = new Modal({
          title: 'Sync Completed with Errors',
          content: `
            <p><strong>Stats:</strong></p>
            <ul>
              <li>Processed: ${stats.processed || 0}</li>
              <li>Created: ${stats.created || 0}</li>
              <li>Updated: ${stats.updated || 0}</li>
              <li>Images Uploaded: ${stats.imagesUploaded || 0}</li>
              <li>Errors: ${stats.errors || 0}</li>
            </ul>
            <p><strong>Errors:</strong></p>
            <ul>${data.errors.map(e => `<li>${e}</li>`).join('')}</ul>
          `,
          size: 'lg'
        });
        modal.open();
      }
      
      setTimeout(() => {
        button.innerHTML = originalText;
        button.disabled = false;
        button.style.opacity = '1';
      }, 3000);
    } else {
      throw new Error(data.message || 'Sync failed');
    }
  } catch (err) {
    console.error('Error syncing board games:', err);
    button.innerHTML = '❌ Failed';
    alert(`Failed to sync board games: ${err.message}`);
    setTimeout(() => {
      button.innerHTML = originalText;
      button.disabled = false;
      button.style.opacity = '1';
    }, 2000);
  }
}

function showCronDetails(logId, details) {
  try {
    const parsed = JSON.parse(details);
    alert(`Job Details (ID: ${logId}):\n\n${JSON.stringify(parsed, null, 2)}`);
  } catch {
    alert(`Job Details (ID: ${logId}):\n\n${details}`);
  }
}

function adminEscapeHtml(s) {
  if (s == null) return '';
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function adminParseDateTime(dateStr, timeStr) {
  const t = String(timeStr || '00:00').slice(0, 5);
  return new Date(`${dateStr}T${t}:00`);
}

function isUpcomingBooking(booking) {
  if (!booking || booking.status === 'cancelled') return false;
  if (!booking.booking_date) return false;
  return adminParseDateTime(booking.booking_date, booking.end_time || booking.start_time) >= new Date();
}

function isUpcomingTimeBlock(block) {
  if (!block || !block.block_date) return false;
  return adminParseDateTime(block.block_date, block.end_time || block.start_time) >= new Date();
}

function adminFormatBookingDate(dateStr) {
  try {
    const [y, m, d] = String(dateStr).split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  } catch { return dateStr; }
}

function adminScheduleDateBox(dt) {
  const d = dt instanceof Date ? dt : new Date(dt);
  if (Number.isNaN(d.getTime())) {
    return '<div class="admin-schedule-date-box"><div class="admin-schedule-date-day">—</div></div>';
  }
  const day = d.getDate();
  const month = d.toLocaleDateString('en-GB', { month: 'short' });
  const dow = d.toLocaleDateString('en-GB', { weekday: 'short' });
  return '<div class="admin-schedule-date-box">' +
    '<div class="admin-schedule-date-dow">' + dow + '</div>' +
    '<div class="admin-schedule-date-day">' + day + '</div>' +
    '<div class="admin-schedule-date-month">' + month + '</div>' +
    '</div>';
}

function adminScheduleRow(opts) {
  const type = opts.type;
  const rowClass = 'admin-schedule-row admin-schedule-row--' + type;
  const badgeClass = 'admin-schedule-badge admin-schedule-badge--' + type;
  const badgeLabel = type === 'event' ? 'Event' : type === 'booking' ? 'Booking' : 'Blocked';
  let actions = opts.actionsHtml || '';
  return '<article class="' + rowClass + '">' +
    adminScheduleDateBox(opts.when) +
    '<div class="admin-schedule-body">' +
    '<h4 class="admin-schedule-body-title"><span class="' + badgeClass + '">' + badgeLabel + '</span> ' + opts.title + '</h4>' +
    (opts.subtitle ? '<p class="admin-schedule-body-subtitle">' + opts.subtitle + '</p>' : '') +
    (opts.meta ? '<p class="admin-schedule-body-meta">' + opts.meta + '</p>' : '') +
    '</div>' +
    (actions ? '<div class="admin-schedule-actions">' + actions + '</div>' : '') +
    '</article>';
}

function adminScheduleMonthKey(dt) {
  const d = dt instanceof Date ? dt : new Date(dt);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}

function adminScheduleMonthLabel(dt) {
  const d = dt instanceof Date ? dt : new Date(dt);
  return d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
}

function renderScheduleMonthDivider(when) {
  const label = adminScheduleMonthLabel(when);
  return '<div class="admin-schedule-month" role="separator" aria-label="' + adminEscapeHtml(label) + '">' +
    '<span class="admin-schedule-month-label">' + adminEscapeHtml(label) + '</span>' +
    '<span class="admin-schedule-month-line" aria-hidden="true"></span>' +
    '</div>';
}

function renderScheduleTimeline(items) {
  if (!items.length) return '';
  const sorted = items.slice().sort((a, b) => a.when - b.when).slice(0, 60);
  let html = '';
  let currentMonth = '';
  for (const item of sorted) {
    const monthKey = adminScheduleMonthKey(item.when);
    if (monthKey !== currentMonth) {
      currentMonth = monthKey;
      html += renderScheduleMonthDivider(item.when);
    }
    html += item.html;
  }
  return '<div class="admin-schedule-list">' + html + '</div>';
}

function normalizeEventsList(events) {
  if (Array.isArray(events)) return events;
  if (events && Array.isArray(events.events)) return events.events;
  if (events && Array.isArray(events.results)) return events.results;
  return [];
}

function buildScheduleEventItems(events, now) {
  return normalizeEventsList(events)
    .filter(e => e && e.event_datetime && new Date(e.event_datetime) >= now)
    .map(e => {
      const when = new Date(e.event_datetime);
      const timeStr = when.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
      const endStr = e.end_time ? String(e.end_time).slice(0, 5) : '';
      const timeLine = endStr ? timeStr + ' – ' + adminEscapeHtml(endStr) : timeStr;
      const loc = e.location ? adminEscapeHtml(e.location) : '';
      const meta = timeLine + (loc ? '<br>' + loc : '');
      const title = adminEscapeHtml(e.title || e.event_name || 'Event');
      return { when, html: adminScheduleRow({ type: 'event', when, title, meta }) };
    });
}

function buildScheduleBookingItems(bookings) {
  return (bookings || [])
    .filter(isUpcomingBooking)
    .map(b => {
      const when = adminParseDateTime(b.booking_date, b.start_time);
      const meta = adminEscapeHtml(b.start_time) + ' – ' + adminEscapeHtml(b.end_time) +
        (b.table_type ? '<br>Table: ' + adminEscapeHtml(b.table_type) : '') +
        '<br>' + adminEscapeHtml(b.user_email || '');
      const title = adminEscapeHtml(b.user_name || 'Guest');
      const notesRaw = b.notes != null ? String(b.notes).trim() : '';
      const subtitle = notesRaw ? adminEscapeHtml(notesRaw) : '';
      return { when, html: adminScheduleRow({ type: 'booking', when, title, subtitle, meta }) };
    });
}

function buildScheduleBlockItems(blocks) {
  const canDeleteBlocks = isSuperAdminClient();
  return (blocks || [])
    .filter(isUpcomingTimeBlock)
    .map(block => {
      const when = adminParseDateTime(block.block_date, block.start_time);
      const title = adminEscapeHtml(block.reason || 'Time blocked');
      const meta = adminEscapeHtml(block.start_time) + ' – ' + adminEscapeHtml(block.end_time);
      const actionsHtml = canDeleteBlocks
        ? '<button type="button" class="btn btn-secondary btn-sm" onclick="deleteTimeBlock(' + Number(block.id) + ')">Delete</button>'
        : '';
      return { when, html: adminScheduleRow({ type: 'block', when, title, meta, actionsHtml }) };
    });
}

async function loadBookingsSchedule() {
  const container = document.getElementById('bookings-schedule-content');
  if (!container) return;
  container.innerHTML = '<p class="admin-text-small" style="text-align:center;padding:1.5rem;">Loading schedule…</p>';
  try {
    const headers = sessionToken ? { 'Authorization': 'Bearer ' + sessionToken } : {};
    const [eventsRes, bookingsRes, blocksRes] = await Promise.all([
      fetch(API_BASE + '/events'),
      fetch(`${BOOKINGS_API}/api/bookings/all`, { headers }),
      fetch(`${BOOKINGS_API}/api/bookings/blocks`, { headers })
    ]);
    const eventsRaw = eventsRes.ok ? await eventsRes.json() : [];
    const bookingsData = bookingsRes.ok ? await bookingsRes.json() : { bookings: [] };
    const blocksData = blocksRes.ok ? await blocksRes.json() : { blocks: [] };
    const now = new Date();

    const items = [
      ...buildScheduleEventItems(eventsRaw, now),
      ...buildScheduleBookingItems(bookingsData.bookings || []),
      ...buildScheduleBlockItems(blocksData.blocks || [])
    ];

    if (!items.length) {
      container.innerHTML = '<p class="admin-text-small" style="text-align:center;padding:2rem;margin:0;">Nothing scheduled from now onward.</p>';
      return;
    }

    container.innerHTML = renderScheduleTimeline(items);
  } catch (err) {
    console.error('Error loading bookings schedule:', err);
    container.innerHTML = '<p class="admin-text-small" style="color:#dc2626;text-align:center;padding:1.5rem;">Failed to load schedule.</p>';
  }
}

async function loadUpcomingOverview() {
  await loadBookingsSchedule();
}

async function loadBookings() {
  await loadBookingsSchedule();
}

async function cancelBookingAdmin(bookingId) {
  if (!confirm('Are you sure you want to cancel this booking?')) {
    return;
  }
  
  try {
    const response = await fetch(`${BOOKINGS_API}/api/bookings/${bookingId}`, {
      method: 'DELETE',
      headers: {
        'Authorization': `Bearer ${sessionToken}`
      }
    });
    
    if (!response.ok) {
      throw new Error('Failed to cancel booking');
    }
    
    const data = await response.json();
    
    if (data.success) {
      alert('Booking cancelled successfully');
      loadBookingsAndCalendar();
    } else {
      throw new Error(data.error || 'Unknown error');
    }
  } catch (err) {
    console.error('Error cancelling booking:', err);
    alert(`Failed to cancel booking: ${err.message}`);
  }
}

// ====== CALENDAR & TIME BLOCKS ======

let currentWeekStart = new Date();
currentWeekStart.setHours(0, 0, 0, 0);
// Set to Monday of current week
const day = currentWeekStart.getDay();
const diff = currentWeekStart.getDate() - day + (day === 0 ? -6 : 1);
currentWeekStart.setDate(diff);

async function loadTimeBlocks() {
  await loadBookingsSchedule();
}

async function deleteTimeBlock(blockId) {
  if (!isSuperAdminClient()) {
    alert('Only the super-admin can delete time blocks.');
    return;
  }
  if (!confirm('Delete this time block?')) return;

  try {
    const response = await fetch(`${BOOKINGS_API}/api/bookings/blocks/${blockId}`, {
      method: 'DELETE',
      headers: bookingsAdminHeaders()
    });

    if (response.ok) {
      await loadTimeBlocks();
      await loadCalendarWeek();
    } else {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || 'Failed to delete time block');
    }
  } catch (err) {
    console.error('Error deleting block:', err);
    alert('Failed to delete time block: ' + String(err.message || err));
  }
}

function showCreateBlockModal() {
  const userStatus = utils.session.getUserStatus();
  
  const modal = new Modal({
    title: 'Block Time Slot',
    size: 'md',
    content: `
      <form id="block-form" class="form-container">
        <div class="form-group">
          <label for="block-date" class="form-label">Date *</label>
          <input type="date" id="block-date" required class="form-input">
        </div>
        
        <div class="form-row">
          <div class="form-group">
            <label for="block-start-time" class="form-label">Start Time *</label>
            <input type="time" id="block-start-time" required class="form-input">
          </div>
          <div class="form-group">
            <label for="block-end-time" class="form-label">End Time *</label>
            <input type="time" id="block-end-time" required class="form-input">
          </div>
        </div>
        
        <div class="form-group">
          <label for="block-reason" class="form-label">Reason (Optional)</label>
          <input type="text" id="block-reason" placeholder="e.g., Staff meeting, Maintenance" class="form-input">
        </div>
        
        <div class="form-actions">
          <button type="submit" class="btn btn-primary btn-full">Create Block</button>
        </div>
      </form>
    `
  });
  
  modal.open();
  
  document.getElementById('block-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const blockData = {
      block_date: document.getElementById('block-date').value,
      start_time: document.getElementById('block-start-time').value,
      end_time: document.getElementById('block-end-time').value,
      reason: document.getElementById('block-reason').value,
      created_by: userStatus.user?.email || 'admin'
    };
    
    try {
      await createBookingTimeBlock(blockData);
      modal.close();
      await loadTimeBlocks();
      await loadCalendarWeek();
    } catch (err) {
      console.error('Error creating block:', err);
      alert('Failed to create time block');
    }
  });
}

async function loadCalendarWeek() {
  const weekDisplay = document.getElementById('week-display');
  const calendarGrid = document.getElementById('calendar-grid');
  
  if (!weekDisplay || !calendarGrid) return; // Guard for when tab isn't loaded
  
  // Format week display
  const endDate = new Date(currentWeekStart);
  endDate.setDate(endDate.getDate() + 6);
  weekDisplay.textContent = `${currentWeekStart.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} - ${endDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`;
  
  // Load bookings and blocks for the week
  try {
    const headers = bookingsAdminHeaders();
    const bookingsResponse = await fetch(`${BOOKINGS_API}/api/bookings/all`, { headers });
    const blocksResponse = await fetch(`${BOOKINGS_API}/api/bookings/blocks`, { headers });
    
    const bookingsData = await bookingsResponse.json();
    const blocksData = await blocksResponse.json();
    
    // Generate 7 day cards
    const days = [];
    for (let i = 0; i < 7; i++) {
      const date = new Date(currentWeekStart);
      date.setDate(date.getDate() + i);
      // Use local date string to avoid timezone issues
      const dateStr = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      
      const dayBookings = bookingsData.bookings?.filter(b => b.booking_date === dateStr && b.status !== 'cancelled') || [];
      const dayBlocks = blocksData.blocks?.filter(b => b.block_date === dateStr && isUpcomingTimeBlock(b)) || [];
      
      days.push({ date, dateStr, bookings: dayBookings, blocks: dayBlocks });
    }
    
    const canDeleteBlocks = isSuperAdminClient();
    calendarGrid.innerHTML = days.map(day => {
      const isToday = day.date.toDateString() === new Date().toDateString();
      
      return `
        <div class="card" style="padding: 1.5rem; ${isToday ? 'border: 2px solid rgb(var(--color-primary-600));' : ''}">
          <div style="font-weight: 700; margin-bottom: 1rem; color: rgb(var(--color-primary-700)); font-size: 1.1rem;">
            ${day.date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' })}
            ${isToday ? '<span style="margin-left: 0.5rem; font-size: 0.875rem; background: rgb(var(--color-primary-100)); padding: 0.25rem 0.5rem; border-radius: 4px;">Today</span>' : ''}
          </div>
          
          ${day.blocks.length > 0 ? day.blocks.map(block => `
            <div style="padding: 1rem; background: rgb(var(--color-neutral-50)); border: 1px solid rgb(var(--color-neutral-200)); border-left: 4px solid rgb(var(--sch-red-500)); border-radius: 6px; margin-bottom: 1rem;">
              <div style="font-weight: 600; color: rgb(var(--color-neutral-800)); margin-bottom: 0.25rem;">
                <span style="display:inline-block;font-size:0.6875rem;font-weight:600;text-transform:uppercase;letter-spacing:0.03em;padding:0.15rem 0.45rem;border-radius:4px;background:rgb(var(--sch-red-50));color:rgb(var(--sch-red-700));margin-right:0.35rem;">Blocked</span>
                ${block.start_time} – ${block.end_time}
              </div>
              ${block.reason ? `<div style="font-size: 0.875rem; color: rgb(var(--color-neutral-600));">${block.reason}</div>` : ''}
              ${canDeleteBlocks ? `<button type="button" class="btn btn-secondary btn-sm" style="margin-top: 0.5rem;" onclick="deleteTimeBlock(${Number(block.id)})">Delete block</button>` : ''}
            </div>
          `).join('') : ''}
          
          ${day.bookings.length > 0 ? day.bookings.map(booking => `
            <div class="card" style="padding: 1rem; margin-bottom: 1rem; background: rgb(var(--color-neutral-50)); border-left: 4px solid rgb(var(--color-primary-600));">
              <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 0.75rem; margin-bottom: 0.75rem;">
                <div>
                  <div style="font-size: 0.75rem; color: rgb(var(--color-neutral-500)); margin-bottom: 0.25rem;">Time</div>
                  <div style="font-weight: 600; font-size: 0.9rem;">⏰ ${booking.start_time} - ${booking.end_time}</div>
                </div>
                <div>
                  <div style="font-size: 0.75rem; color: rgb(var(--color-neutral-500)); margin-bottom: 0.25rem;">Table</div>
                  <div style="font-weight: 600; font-size: 0.9rem;">${booking.table_type || 'N/A'}</div>
                </div>
              </div>
              <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 0.75rem;">
                <div>
                  <div style="font-size: 0.75rem; color: rgb(var(--color-neutral-500)); margin-bottom: 0.25rem;">Name</div>
                  <div style="font-weight: 500; font-size: 0.875rem;">${booking.user_name}</div>
                </div>
                <div>
                  <div style="font-size: 0.75rem; color: rgb(var(--color-neutral-500)); margin-bottom: 0.25rem;">Email</div>
                  <div style="font-weight: 500; font-size: 0.875rem;">${booking.user_email}</div>
                </div>
              </div>
              ${booking.notes ? `
                <div style="padding: 0.75rem; background: white; border-radius: 4px; margin-top: 0.75rem; font-size: 0.875rem;">
                  💬 ${booking.notes}
                </div>
              ` : ''}
            </div>
          `).join('') : ''}
          
          ${day.bookings.length === 0 && day.blocks.length === 0 ? `
            <div style="text-align: center; padding: 2rem; color: rgb(var(--color-neutral-400)); font-size: 0.875rem;">
              No bookings or blocks
            </div>
          ` : ''}
        </div>
      `;
    }).join('');
  } catch (err) {
    console.error('Error loading calendar:', err);
    calendarGrid.innerHTML = '<div style="text-align: center; padding: 2rem; color: #dc2626;">Failed to load calendar</div>';
  }
}

function changeWeek(direction) {
  currentWeekStart.setDate(currentWeekStart.getDate() + (direction * 7));
  loadCalendarWeek();
}

const BOOKING_WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

let bookingDayRulesDraft = [];

function addBookingDayHourRuleRow(rule) {
  const list = document.getElementById('booking-day-rules-list');
  if (!list) return;

  const row = document.createElement('div');
  row.className = 'card card-compact admin-mb-1 booking-day-rule-row';
  const days = rule?.days || [];
  const startHour = rule?.start_hour != null ? rule.start_hour : 18;
  const endHour = rule?.end_hour != null ? rule.end_hour : '';

  row.innerHTML = `
    <div class="form-group">
      <span class="form-label">Days</span>
      <div class="admin-flex" style="flex-wrap: wrap; gap: 0.5rem 1rem;">
        ${BOOKING_WEEKDAYS.map((day) => `
          <label style="display: inline-flex; align-items: center; gap: 0.35rem; font-size: 0.9rem;">
            <input type="checkbox" class="booking-day-rule-day" value="${day}" ${days.includes(day) ? 'checked' : ''}>
            ${day.slice(0, 3)}
          </label>
        `).join('')}
      </div>
    </div>
    <div class="form-row">
      <div class="form-group">
        <label class="form-label">Earliest start hour (24h)</label>
        <input type="number" class="form-input booking-day-rule-start" min="0" max="23" value="${startHour}" required>
        <p class="admin-text-small admin-m-0">Use 18 for 6pm. Slots cannot start before this hour on the selected days.</p>
      </div>
      <div class="form-group">
        <label class="form-label">Latest end hour (optional)</label>
        <input type="number" class="form-input booking-day-rule-end" min="1" max="24" placeholder="Use default" value="${endHour}">
      </div>
    </div>
    <button type="button" class="btn btn-secondary btn-sm" onclick="this.closest('.booking-day-rule-row').remove()">Remove rule</button>
  `;
  list.appendChild(row);
}

function collectBookingDayHourRulesFromForm() {
  const rows = document.querySelectorAll('.booking-day-rule-row');
  const rules = [];
  rows.forEach((row) => {
    const days = Array.from(row.querySelectorAll('.booking-day-rule-day:checked')).map((el) => el.value);
    if (!days.length) return;
    const startRaw = row.querySelector('.booking-day-rule-start')?.value;
    const endRaw = row.querySelector('.booking-day-rule-end')?.value;
    const rule = { days };
    if (startRaw !== '' && startRaw != null) rule.start_hour = parseInt(startRaw, 10);
    if (endRaw !== '' && endRaw != null) rule.end_hour = parseInt(endRaw, 10);
    rules.push(rule);
  });
  return rules;
}

async function loadBookingScheduleConfig() {
  const statusEl = document.getElementById('booking-schedule-config-status');
  const formEl = document.getElementById('booking-schedule-config-form');
  const rulesList = document.getElementById('booking-day-rules-list');
  if (!statusEl || !formEl) return;

  statusEl.textContent = 'Loading schedule settings…';
  formEl.style.display = 'none';

  try {
    const response = await fetch(`${BOOKINGS_API}/api/bookings/config`, { headers: bookingsAdminHeaders() });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Failed to load config');

    const config = data.config || {};
    document.getElementById('booking-start-hour').value = config.start_hour ?? 10;
    document.getElementById('booking-end-hour').value = config.end_hour ?? 22;
    document.getElementById('booking-slot-duration').value = config.slot_duration_hours ?? 3;
    document.getElementById('booking-max-bookings').value = config.max_bookings ?? 4;

    if (rulesList) {
      rulesList.innerHTML = '';
      const rules = config.day_hour_rules || [];
      if (rules.length) {
        rules.forEach((rule) => addBookingDayHourRuleRow(rule));
      }
    }

    statusEl.textContent = 'Changes apply to new availability checks immediately after saving.';
    formEl.style.display = 'block';
  } catch (err) {
    console.error('Error loading booking schedule config:', err);
    statusEl.textContent = 'Could not load schedule settings. Run migration 0006_booking_day_hour_rules.sql on Bunny DB, redeploy the bookings script, then refresh.';
  }
}

async function saveBookingScheduleConfig(event) {
  event.preventDefault();
  const statusEl = document.getElementById('booking-schedule-config-status');
  const payload = {
    start_hour: parseInt(document.getElementById('booking-start-hour').value, 10),
    end_hour: parseInt(document.getElementById('booking-end-hour').value, 10),
    slot_duration_hours: parseInt(document.getElementById('booking-slot-duration').value, 10),
    max_bookings: parseInt(document.getElementById('booking-max-bookings').value, 10),
    day_hour_rules: collectBookingDayHourRulesFromForm()
  };

  try {
    const response = await fetch(`${BOOKINGS_API}/api/bookings/config`, {
      method: 'PATCH',
      headers: bookingsAdminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload)
    });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.message || data.error || 'Save failed');
    }
    if (statusEl) statusEl.textContent = 'Schedule settings saved.';
    alert('Booking schedule settings saved.');
  } catch (err) {
    console.error('Error saving booking schedule config:', err);
    alert('Failed to save schedule settings: ' + err.message);
  }
}

document.getElementById('booking-schedule-config-form')?.addEventListener('submit', saveBookingScheduleConfig);

function loadBookingsAndCalendar() {
  loadBookingScheduleConfig();
  loadBookingsSchedule();
  loadCalendarWeek();
}

// ==================== Google Indexing API ====================
function formatIndexingError(data) {
  if (!data || typeof data !== 'object') return 'Unknown error';
  if (data.error) return String(data.error);
  const b = data.body;
  if (b && typeof b === 'object') {
    if (typeof b.error === 'string') return b.error;
    if (b.error && b.error.message) return String(b.error.message);
    if (b.error && typeof b.error === 'object' && b.error.status) return JSON.stringify(b.error);
    return JSON.stringify(b);
  }
  if (data.message) return String(data.message);
  return JSON.stringify(data);
}


async function requestIndexing(type, slug, btn) {
  const urlMap = {
    event: `https://dicebastion.com/events/${encodeURIComponent(slug)}`,
    product: `https://shop.dicebastion.com/products/${encodeURIComponent(slug)}`,
    category: `https://shop.dicebastion.com/products/category/${ShopCategories.slug(slug)}`
  };
  const url = urlMap[type];
  if (!url) return;

  const origText = btn.textContent;
  btn.disabled = true;
  btn.textContent = '⏳ Sending…';
  btn.removeAttribute('title');

  try {
    const res = await fetch(`${API_BASE}/admin/indexing/notify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Session-Token': sessionToken },
      body: JSON.stringify({ url, type: 'URL_UPDATED' })
    });
    let data;
    try {
      data = await res.json();
    } catch (_) {
      data = { error: 'invalid_response', rawStatus: res.status };
    }
    if (data.ok) {
      btn.textContent = '✅ Pushed';
      btn.style.background = '#059669';
      btn.title = 'Pushed to IndexNow (Bing/Yandex/etc. — usually crawled within minutes/hours). Google is notified best-effort but discovers mainly via the sitemap lastmod + Search Console, so it can take longer. Crawling/ranking are never instant.';
      setTimeout(() => { btn.textContent = origText; btn.disabled = false; btn.style.background = ''; btn.removeAttribute('title'); }, 4000);
    } else {
      const detail = formatIndexingError(data);
      btn.textContent = '❌ Failed';
      btn.style.background = '#dc2626';
      btn.title = detail;
      console.error('Indexing failed:', data);
      alert('Indexing request failed:\n\n' + detail + '\n\nURL: ' + url);
      setTimeout(() => { btn.textContent = origText; btn.disabled = false; btn.style.background = ''; btn.removeAttribute('title'); }, 4000);
    }
  } catch (err) {
    btn.textContent = '❌ Error';
    btn.style.background = '#dc2626';
    btn.title = err && err.message ? err.message : String(err);
    console.error('Indexing error:', err);
    alert('Indexing error: ' + (err && err.message ? err.message : String(err)));
    setTimeout(() => { btn.textContent = origText; btn.disabled = false; btn.style.background = ''; btn.removeAttribute('title'); }, 4000);
  }
}

// ==================== Newsletter Builder ====================

let nlEvents = [];
let nlActiveDraftId = null;         // ID of the server-side draft being edited (null = new)
const NL_DRAFT_KEY = 'nl_draft_v1'; // localStorage key for crash-recovery autosave
let nlDraftTimer = null;
let nlRestoringDraft = false;

// ---- localStorage crash-recovery autosave ----
// These functions silently persist the editor contents to localStorage as a
// safety net against browser crashes. They are NOT the primary save mechanism —
// the server-side "Save Draft" button is.
function nlSaveDraft() {
  const subject = document.getElementById('nl-subject')?.value || '';
  const body = nlQuill ? nlQuill.root.innerHTML : '';
  if (!subject.trim() && (!body || body === '<p><br></p>')) return;
  localStorage.setItem(NL_DRAFT_KEY, JSON.stringify({ subject, body, saved: Date.now() }));
}

function nlClearDraft(showMsg) {
  clearTimeout(nlDraftTimer);
  localStorage.removeItem(NL_DRAFT_KEY);
}

function nlShowDraftStatus(msg) {
  const el = document.getElementById('nl-draft-status');
  if (!el) return;
  el.textContent = msg;
  el.classList.toggle('saved', !!msg);
}

// ---- Server-side newsletters panel ----

function formatRelative(isoStr) {
  if (!isoStr) return '';
  const diff = Date.now() - new Date(isoStr).getTime();
  const mins = Math.round(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return mins + (mins === 1 ? ' min ago' : ' mins ago');
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return hrs + (hrs === 1 ? ' hour ago' : ' hours ago');
  const days = Math.round(hrs / 24);
  return days + (days === 1 ? ' day ago' : ' days ago');
}

function nlUpdateActiveBanner(draft) {
  const banner = document.getElementById('nl-active-banner');
  const msgEl = document.getElementById('nl-active-banner-msg');
  if (!banner) return;
  if (!nlActiveDraftId || !draft) { banner.style.display = 'none'; return; }
  let msg = '';
  if (draft.status === 'scheduled' && draft.scheduled_for) {
    const timeStr = new Date(draft.scheduled_for).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' });
    msg = 'Editing scheduled newsletter — sends ' + timeStr;
    banner.className = 'nl-draft-banner nl-banner-available';
  } else if (draft.status === 'sent') {
    msg = 'Viewing sent newsletter (read only)';
    banner.className = 'nl-draft-banner nl-banner-restored';
  } else {
    msg = 'Editing saved draft';
    banner.className = 'nl-draft-banner nl-banner-restored';
  }
  if (msgEl) msgEl.textContent = msg;
  banner.style.display = 'flex';
}

function nlToggleNewslettersPanel() {
  const panel = document.getElementById('nl-newsletters-panel');
  if (!panel) return;
  const isOpen = panel.style.display !== 'none';
  if (isOpen) {
    panel.style.display = 'none';
  } else {
    panel.style.display = 'block';
    nlLoadDraftsList();
  }
}

async function nlLoadDraftsList() {
  const listEl = document.getElementById('nl-newsletters-list');
  if (!listEl) return;
  listEl.innerHTML = '<div style="text-align:center;padding:1.5rem;color:rgb(var(--color-neutral-500));">Loading...</div>';
  try {
    const res = await fetch(`${API_BASE}/admin/newsletters`, {
      headers: { 'X-Session-Token': sessionToken }
    });
    const drafts = await res.json();
    if (!Array.isArray(drafts) || drafts.length === 0) {
      listEl.innerHTML = '<div style="text-align:center;padding:1.5rem;color:rgb(var(--color-neutral-500));">No saved newsletters yet. Use Save Draft to save your work.</div>';
      return;
    }
    listEl.innerHTML = drafts.map(d => {
      const statusLabel = { draft: 'Draft', scheduled: 'Scheduled', sent: 'Sent', failed: 'Failed' }[d.status] || d.status;
      const sub = (d.subject || '(no subject)').replace(/</g, '&lt;');
      let metaText = '';
      if (d.status === 'scheduled' && d.scheduled_for) {
        metaText = 'Scheduled for ' + new Date(d.scheduled_for).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' });
      } else if (d.status === 'sent' && d.sent_at) {
        metaText = 'Sent ' + formatRelative(d.sent_at) + (d.recipients_count != null ? ' &middot; ' + d.recipients_count + ' recipients' : '');
      } else {
        metaText = 'Updated ' + formatRelative(d.updated_at);
      }
      const isActive = d.id === nlActiveDraftId;
      const editLabel = isActive ? 'Editing' : (d.status === 'sent' ? 'View' : 'Edit');
      const editBtn = `<button onclick="nlLoadServerDraft(${d.id})" class="btn btn-secondary btn-sm"${isActive ? ' disabled' : ''}>${editLabel}</button>`;
      const sendBtn = d.status === 'scheduled' ? `<button onclick="nlSendScheduledNow(${d.id})" class="btn btn-primary btn-sm">Send Now</button>` : '';
      const deleteBtn = d.status !== 'sent' ? `<button onclick="nlDeleteServerDraft(${d.id})" class="btn btn-secondary btn-sm">Delete</button>` : '';
      return `<div class="nl-saved-item${isActive ? ' nl-saved-item-active' : ''}">
        <div class="nl-saved-item-info">
          <div class="nl-saved-item-subject">${sub}</div>
          <div class="nl-saved-item-meta"><span class="nl-status-badge nl-status-${d.status}">${statusLabel}</span> &nbsp;${metaText}</div>
        </div>
        <div class="nl-saved-item-actions">${editBtn}${sendBtn}${deleteBtn}</div>
      </div>`;
    }).join('');
  } catch (e) {
    listEl.innerHTML = '<div style="text-align:center;padding:1.5rem;color:rgb(var(--color-danger-600));">Failed to load. Please try again.</div>';
  }
}

async function nlServerSaveDraft() {
  const subject = document.getElementById('nl-subject')?.value || '';
  const html = nlQuill ? nlQuill.root.innerHTML : '';
  const btn = document.getElementById('nl-save-draft-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
  nlShowDraftStatus('Saving...');
  try {
    let draft;
    if (nlActiveDraftId) {
      const res = await fetch(`${API_BASE}/admin/newsletters/${nlActiveDraftId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'X-Session-Token': sessionToken },
        body: JSON.stringify({ subject, html })
      });
      if (!res.ok) throw new Error('Update failed');
      draft = { id: nlActiveDraftId, status: 'draft', subject };
    } else {
      const res = await fetch(`${API_BASE}/admin/newsletters`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Session-Token': sessionToken },
        body: JSON.stringify({ subject, html })
      });
      if (!res.ok) throw new Error('Create failed');
      const data = await res.json();
      nlActiveDraftId = data.id;
      draft = { id: nlActiveDraftId, status: 'draft', subject };
    }
    nlShowDraftStatus('Saved');
    nlUpdateActiveBanner(draft);
    setTimeout(() => nlShowDraftStatus(''), 3000);
    // Refresh list if panel is open
    const panel = document.getElementById('nl-newsletters-panel');
    if (panel && panel.style.display !== 'none') nlLoadDraftsList();
  } catch (e) {
    nlShowDraftStatus('Save failed');
    console.error('nlServerSaveDraft error:', e);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Save Draft'; }
  }
}

async function nlLoadServerDraft(id) {
  try {
    const res = await fetch(`${API_BASE}/admin/newsletters/${id}`, {
      headers: { 'X-Session-Token': sessionToken }
    });
    if (!res.ok) throw new Error('Failed to load');
    const draft = await res.json();
    nlRestoringDraft = true;
    const subjectEl = document.getElementById('nl-subject');
    if (subjectEl) subjectEl.value = draft.subject || '';
    if (nlQuill) nlQuill.root.innerHTML = draft.html || '';
    nlRestoringDraft = false;
    nlActiveDraftId = id;
    nlUpdateActiveBanner(draft);
    // Close panel after loading
    const panel = document.getElementById('nl-newsletters-panel');
    if (panel) panel.style.display = 'none';
    nlShowDraftStatus('');
    // Scroll to top of editor
    document.getElementById('nl-subject')?.focus();
  } catch (e) {
    nlRestoringDraft = false;
    Modal.alert({ title: 'Error', message: 'Could not load this newsletter.' });
  }
}

async function nlDeleteServerDraft(id) {
  if (!confirm('Permanently delete this newsletter?')) return;
  try {
    const res = await fetch(`${API_BASE}/admin/newsletters/${id}`, {
      method: 'DELETE',
      headers: { 'X-Session-Token': sessionToken }
    });
    if (!res.ok) throw new Error('Delete failed');
    if (nlActiveDraftId === id) {
      nlActiveDraftId = null;
      nlUpdateActiveBanner(null);
    }
    nlLoadDraftsList();
  } catch (e) {
    Modal.alert({ title: 'Error', message: 'Could not delete this newsletter.' });
  }
}

async function nlSendScheduledNow(id) {
  const confirmed = await Modal.confirm({
    title: 'Send Now',
    message: 'Send this scheduled newsletter immediately to all opted-in recipients? This cannot be undone.'
  });
  if (!confirmed) return;
  try {
    const res = await fetch(`${API_BASE}/admin/newsletters/${id}/send`, {
      method: 'POST',
      headers: { 'X-Session-Token': sessionToken }
    });
    const data = await res.json();
    if (res.ok && data.success) {
      Modal.alert({ title: 'Sent', message: `Newsletter sent. ${data.sent} delivered, ${data.failed} failed.` });
      if (nlActiveDraftId === id) { nlActiveDraftId = null; nlUpdateActiveBanner(null); }
      nlLoadDraftsList();
    } else {
      Modal.alert({ title: 'Error', message: data.error || 'Send failed.' });
    }
  } catch (e) {
    Modal.alert({ title: 'Error', message: 'Network error: ' + e.message });
  }
}

function nlOpenScheduleModal() {
  const subject = document.getElementById('nl-subject')?.value?.trim();
  const body = nlQuill ? nlQuill.root.innerHTML.trim() : '';
  if (!subject) { Modal.alert({ title: 'Missing Subject', message: 'Please add a subject line before scheduling.' }); return; }
  if (!body || body === '<p><br></p>') { Modal.alert({ title: 'Empty Newsletter', message: 'Please write some content before scheduling.' }); return; }
  // Default to tomorrow at 10:00 AM local time
  const dt = new Date();
  dt.setDate(dt.getDate() + 1);
  dt.setHours(10, 0, 0, 0);
  const pad = n => String(n).padStart(2, '0');
  const local = `${dt.getFullYear()}-${pad(dt.getMonth()+1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
  const dtInput = document.getElementById('nl-schedule-datetime');
  if (dtInput) dtInput.value = local;
  document.getElementById('nl-schedule-modal').style.display = 'flex';
}

function nlCloseScheduleModal() {
  document.getElementById('nl-schedule-modal').style.display = 'none';
}

async function nlConfirmSchedule() {
  const dtInput = document.getElementById('nl-schedule-datetime');
  if (!dtInput?.value) { Modal.alert({ title: 'Invalid', message: 'Please select a date and time.' }); return; }
  const scheduledDate = new Date(dtInput.value);
  if (scheduledDate <= new Date()) { Modal.alert({ title: 'Invalid', message: 'Please select a future date and time.' }); return; }
  const btn = document.getElementById('nl-schedule-confirm-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Scheduling...'; }
  try {
    const subject = document.getElementById('nl-subject')?.value || '';
    const html = nlQuill ? nlQuill.root.innerHTML : '';
    const scheduledFor = scheduledDate.toISOString();
    if (nlActiveDraftId) {
      const res = await fetch(`${API_BASE}/admin/newsletters/${nlActiveDraftId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'X-Session-Token': sessionToken },
        body: JSON.stringify({ subject, html, status: 'scheduled', scheduled_for: scheduledFor })
      });
      if (!res.ok) throw new Error('Schedule failed');
    } else {
      const createRes = await fetch(`${API_BASE}/admin/newsletters`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Session-Token': sessionToken },
        body: JSON.stringify({ subject, html })
      });
      if (!createRes.ok) throw new Error('Save failed');
      const createData = await createRes.json();
      nlActiveDraftId = createData.id;
      const schedRes = await fetch(`${API_BASE}/admin/newsletters/${nlActiveDraftId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'X-Session-Token': sessionToken },
        body: JSON.stringify({ status: 'scheduled', scheduled_for: scheduledFor })
      });
      if (!schedRes.ok) throw new Error('Schedule failed');
    }
    nlCloseScheduleModal();
    const timeStr = scheduledDate.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
    nlShowDraftStatus('Scheduled for ' + timeStr);
    nlUpdateActiveBanner({ id: nlActiveDraftId, status: 'scheduled', scheduled_for: scheduledFor });
    setTimeout(() => nlShowDraftStatus(''), 5000);
    const panel = document.getElementById('nl-newsletters-panel');
    if (panel && panel.style.display !== 'none') nlLoadDraftsList();
  } catch (e) {
    Modal.alert({ title: 'Error', message: 'Could not schedule this newsletter. ' + e.message });
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Schedule'; }
  }
}

function nlNewDraft() {
  if (!confirm('Start a new newsletter? Your current editor content will be cleared.')) return;
  nlActiveDraftId = null;
  nlUpdateActiveBanner(null);
  document.getElementById('nl-subject').value = '';
  nlRestoringDraft = true;
  if (nlQuill) nlQuill.setText('');
  nlRestoringDraft = false;
  nlClearDraft();
  nlShowDraftStatus('');
  const resultEl = document.getElementById('nl-send-result');
  if (resultEl) resultEl.style.display = 'none';
}

let nlQuill = null;
let wlQuill = null;
let wlReady = false;
let nlPickerTargetQuill = null;
let nlEditorReady = false;

const quillMarkdownKeyboardBindings = {
  h1: { key: ' ', collapsed: true, prefix: /^#$/, handler: function(r) { this.quill.deleteText(r.index - 1, 1, 'user'); this.quill.formatLine(r.index - 1, 1, 'header', 1, 'user'); return false; } },
  h2: { key: ' ', collapsed: true, prefix: /^##$/, handler: function(r) { this.quill.deleteText(r.index - 2, 2, 'user'); this.quill.formatLine(r.index - 2, 1, 'header', 2, 'user'); return false; } },
  h3: { key: ' ', collapsed: true, prefix: /^###$/, handler: function(r) { this.quill.deleteText(r.index - 3, 3, 'user'); this.quill.formatLine(r.index - 3, 1, 'header', 3, 'user'); return false; } },
  ul: { key: ' ', collapsed: true, prefix: /^[-*]$/, handler: function(r) { this.quill.deleteText(r.index - 1, 1, 'user'); this.quill.formatLine(r.index - 1, 1, 'list', 'bullet', 'user'); return false; } },
  ol: { key: ' ', collapsed: true, prefix: /^\d+\.$/, handler: function(r, ctx) { const l = ctx.prefix.length; this.quill.deleteText(r.index - l, l, 'user'); this.quill.formatLine(r.index - l, 1, 'list', 'ordered', 'user'); return false; } }
};

function loadQuillAssets(onReady) {
  if (window.Quill && document.getElementById('quill-css')) {
    onReady();
    return;
  }
  if (!document.getElementById('quill-css')) {
    const link = document.createElement('link');
    link.id = 'quill-css';
    link.rel = 'stylesheet';
    link.href = 'https://cdn.quilljs.com/1.3.7/quill.snow.css';
    document.head.appendChild(link);
  }
  if (window.Quill) {
    onReady();
    return;
  }
  if (loadQuillAssets._loading) {
    loadQuillAssets._queue = loadQuillAssets._queue || [];
    loadQuillAssets._queue.push(onReady);
    return;
  }
  loadQuillAssets._loading = true;
  loadQuillAssets._queue = [onReady];
  const script = document.createElement('script');
  script.src = 'https://cdn.quilljs.com/1.3.7/quill.min.js';
  script.onload = () => {
    loadQuillAssets._loading = false;
    const queue = loadQuillAssets._queue || [];
    loadQuillAssets._queue = [];
    queue.forEach((fn) => fn());
  };
  document.head.appendChild(script);
}

function registerNewsletterQuillBlots() {
  if (registerNewsletterQuillBlots._done) return;
  registerNewsletterQuillBlots._done = true;

  const BlockEmbed = Quill.import('blots/block/embed');
  class DividerBlot extends BlockEmbed {}
  DividerBlot.blotName = 'divider';
  DividerBlot.tagName = 'hr';
  Quill.register(DividerBlot);

  class EventCardBlot extends BlockEmbed {
    static create(html) {
      const node = super.create();
      node.setAttribute('data-card', html);
      node.innerHTML = html;
      node.contentEditable = 'false';
      return node;
    }
    static value(node) {
      return node.getAttribute('data-card');
    }
  }
  EventCardBlot.blotName = 'event-card';
  EventCardBlot.tagName = 'div';
  EventCardBlot.className = 'nl-event-card-embed';
  Quill.register(EventCardBlot);

  // Product cards reuse the event-card shape with their own blot and class, so the email
  // cleaner can tell them apart if ever needed; styling matches the event card.
  class ProductCardBlot extends BlockEmbed {
    static create(html) {
      const node = super.create();
      node.setAttribute('data-card', html);
      node.innerHTML = html;
      node.contentEditable = 'false';
      return node;
    }
    static value(node) {
      return node.getAttribute('data-card');
    }
  }
  ProductCardBlot.blotName = 'product-card';
  ProductCardBlot.tagName = 'div';
  ProductCardBlot.className = 'nl-product-card-embed';
  Quill.register(ProductCardBlot);

  class CalendarBlot extends BlockEmbed {
    static create(html) {
      const node = super.create();
      node.setAttribute('data-card', html);
      node.innerHTML = html;
      node.contentEditable = 'false';
      return node;
    }
    static value(node) {
      return node.getAttribute('data-card');
    }
  }
  CalendarBlot.blotName = 'event-calendar';
  CalendarBlot.tagName = 'div';
  CalendarBlot.className = 'nl-calendar-embed';
  Quill.register(CalendarBlot);

  // Button link and copy box embeds. Both store their raw value as JSON in data-card
  // (stripped from the email by cleanNewsletterBody / buildNlEmailHtml) and render
  // fully inline-styled inner HTML, because emails carry no stylesheet.
  function nlEsc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function nlParseBlotValue(value) {
    if (typeof value === 'string') {
      try { return JSON.parse(value); } catch (e) { return { t: value }; }
    }
    return value || {};
  }
  function nlButtonInnerHtml(v) {
    const text = String(v && v.t || '').trim() || 'Button';
    let url = String(v && v.u || '').trim();
    if (url && !/^(https?:|mailto:)/i.test(url)) url = 'https://' + url;
    return '<a href="' + nlEsc(url || '#') + '" target="_blank" rel="noopener" style="display:inline-block;background:#2563eb;color:#ffffff !important;text-decoration:none;font-weight:600;font-size:15px;line-height:1.4;padding:12px 24px;border-radius:8px;">' + nlEsc(text) + '</a>';
  }
  class ButtonBlot extends BlockEmbed {
    static create(value) {
      const node = super.create();
      const v = nlParseBlotValue(value);
      node.setAttribute('data-card', JSON.stringify(v));
      node.innerHTML = nlButtonInnerHtml(v);
      node.contentEditable = 'false';
      return node;
    }
    static value(node) {
      return node.getAttribute('data-card');
    }
  }
  ButtonBlot.blotName = 'nl-button';
  ButtonBlot.tagName = 'div';
  ButtonBlot.className = 'nl-btn-embed';
  Quill.register(ButtonBlot);

  function nlCopyBoxInnerHtml(v) {
    const code = String(v && v.t || '').trim();
    const label = String(v && v.l || '').trim();
    // nl-copy-inner / nl-copy-code / nl-copy-btn are hooks for the media queries in the email
    // <style> block: on small screens the box stacks, code on top, full-width button below.
    return '<div class="nl-copy-inner" style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:14px 18px;background:#f8f9ff;border:1px dashed #b9c0f2;border-radius:10px;">'
      + '<div style="min-width:0;">'
      + (label ? '<div style="font-size:12px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:#6b7280;margin-bottom:4px;">' + nlEsc(label) + '</div>' : '')
      + '<span class="nl-copy-code" style="font-family:ui-monospace,Menlo,Consolas,monospace;font-size:20px;font-weight:700;letter-spacing:0.08em;color:#111827;user-select:all;word-break:break-all;">' + nlEsc(code) + '</span>'
      + '</div>'
      + '<a href="https://shop.dicebastion.com/" target="_blank" rel="noopener" class="nl-copy-btn" style="flex-shrink:0;padding:8px 14px;font-size:13px;font-weight:600;color:#ffffff;background:#2563eb;border:1px solid #2563eb;border-radius:8px;text-decoration:none;">Shop now</a>'
      + '</div>';
  }
  class CopyBoxBlot extends BlockEmbed {
    static create(value) {
      const node = super.create();
      const v = nlParseBlotValue(value);
      node.setAttribute('data-card', JSON.stringify(v));
      node.innerHTML = nlCopyBoxInnerHtml(v);
      node.contentEditable = 'false';
      return node;
    }
    static value(node) {
      return node.getAttribute('data-card');
    }
  }
  CopyBoxBlot.blotName = 'nl-copy';
  CopyBoxBlot.tagName = 'div';
  CopyBoxBlot.className = 'nl-copy-embed';
  Quill.register(CopyBoxBlot);
}

function registerBlogQuillBlots() {
  if (registerBlogQuillBlots._done) return;
  registerBlogQuillBlots._done = true;

  const BlockEmbed = Quill.import('blots/block/embed');
  class BlogImageBlot extends BlockEmbed {
    static create(value) {
      const node = super.create();
      const url = typeof value === 'string' ? value : (value?.url || '');
      const alt = typeof value === 'object' ? (value?.alt || '') : '';
      node.setAttribute('class', 'blog-inline-figure');
      node.contentEditable = 'false';
      const img = document.createElement('img');
      img.setAttribute('src', url);
      img.setAttribute('alt', alt);
      node.appendChild(img);
      if (alt) {
        const caption = document.createElement('figcaption');
        caption.textContent = alt;
        node.appendChild(caption);
      }
      return node;
    }
    static value(node) {
      const img = node.querySelector('img');
      return {
        url: img?.getAttribute('src') || '',
        alt: img?.getAttribute('alt') || '',
      };
    }
  }
  BlogImageBlot.blotName = 'blog-image';
  BlogImageBlot.tagName = 'figure';
  BlogImageBlot.className = 'blog-inline-figure';
  Quill.register(BlogImageBlot);
}

function initQuillEditor(containerId, toolbarId, options = {}) {
  if (options.newsletterBlots) registerNewsletterQuillBlots();
  if (options.blogBlots) registerBlogQuillBlots();
  const modules = {
    toolbar: { container: toolbarId },
  };
  if (options.keyboardBindings) {
    modules.keyboard = { bindings: options.keyboardBindings };
  }
  return new Quill(containerId, {
    theme: 'snow',
    placeholder: options.placeholder || '',
    modules,
  });
}

function wlInitEditor() {
  if (wlReady) return;
  wlReady = true;
  loadQuillAssets(function () {
    if (wlQuill) return;
    wlQuill = initQuillEditor('#wl-editor', '#wl-toolbar', {
      placeholder: 'Write the welcome email...',
      newsletterBlots: true,
      keyboardBindings: quillMarkdownKeyboardBindings,
    });
  });
}

async function wlLoad() {
  try {
    const res = await fetch(`${API_BASE}/admin/newsletter/welcome`, {
      headers: { 'X-Session-Token': sessionToken }
    });
    if (!res.ok) throw new Error('load failed');
    const cfg = await res.json();
    const subjectEl = document.getElementById('wl-subject');
    if (subjectEl) subjectEl.value = cfg.subject || '';
    const enabledEl = document.getElementById('wl-enabled');
    if (enabledEl) enabledEl.checked = Number(cfg.enabled) === 1;
    if (wlQuill && cfg.html) wlQuill.root.innerHTML = cfg.html;
  } catch (e) {
    console.error('wlLoad error:', e);
  }
}

function wlShowStatus(msg) {
  const el = document.getElementById('wl-status');
  if (el) el.textContent = msg;
}

async function saveWelcome() {
  const btn = document.getElementById('wl-save-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
  try {
    const subject = document.getElementById('wl-subject').value;
    const html = wlQuill ? wlQuill.root.innerHTML : '';
    const enabled = document.getElementById('wl-enabled').checked ? 1 : 0;
    const res = await fetch(`${API_BASE}/admin/newsletter/welcome`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Session-Token': sessionToken },
      body: JSON.stringify({ subject, html, enabled })
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      throw new Error(d.error || 'Save failed');
    }
    wlShowStatus('Saved');
    setTimeout(() => wlShowStatus(''), 3000);
  } catch (e) {
    wlShowStatus('Save failed');
    Modal.alert({ title: 'Error', message: 'Could not save the welcome email. ' + e.message });
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Save Welcome Email'; }
  }
}

function previewWelcome() {
  const subject = document.getElementById('wl-subject').value.trim() || 'Welcome Email Preview';
  const bodyHtml = wlQuill ? wlQuill.root.innerHTML.trim() : '';
  if (!bodyHtml || bodyHtml === '<p><br></p>') {
    Modal.alert({ title: 'Empty', message: 'Add some content before previewing.' });
    return;
  }
  const fullHtml = buildNlEmailHtml(bodyHtml, subject);
  const frame = document.getElementById('nl-preview-frame');
  frame.srcdoc = fullHtml;
  document.getElementById('nl-preview-modal').style.display = 'flex';
}

async function sendWelcomeTest() {
  const subject = document.getElementById('wl-subject').value.trim();
  const bodyHtml = wlQuill ? wlQuill.root.innerHTML.trim() : '';
  if (!subject) { Modal.alert({ title: 'Missing Subject', message: 'Please enter a subject line before sending a test.' }); return; }
  if (!bodyHtml || bodyHtml === '<p><br></p>') { Modal.alert({ title: 'Empty', message: 'Please write some content before sending a test.' }); return; }
  const to = (prompt('Send a test copy of the welcome email to:', '') || '').trim();
  if (!to) return;
  const btn = document.getElementById('wl-test-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Sending test...'; }
  try {
    await saveWelcome(); // test sends exactly what is configured
    const res = await fetch(`${API_BASE}/admin/newsletter/welcome/test-send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Session-Token': sessionToken },
      body: JSON.stringify({ to })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      wlShowStatus(data.skipped
        ? 'Test not delivered: email sending is not configured on this environment.'
        : 'Test welcome email sent to ' + data.to + '.');
    } else {
      throw new Error(data.error || 'Send failed');
    }
  } catch (e) {
    Modal.alert({ title: 'Error', message: 'Test send failed. ' + e.message });
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Send Test'; }
  }
}

function nlInitEditor() {
  if (nlEditorReady) return;
  nlEditorReady = true;
  loadQuillAssets(nlCreateEditor);
}

function nlCreateEditor() {
  if (nlQuill) return;

  nlQuill = initQuillEditor('#nl-editor', '#nl-toolbar', {
    placeholder: 'Start writing your newsletter...',
    newsletterBlots: true,
    keyboardBindings: quillMarkdownKeyboardBindings,
  });
  nlInstallCtaLinkHandler();

  nlQuill.on('text-change', function() {
    if (nlRestoringDraft) return;
    clearTimeout(nlDraftTimer);
    nlDraftTimer = setTimeout(nlSaveDraft, 1500);
  });

  const subjectEl = document.getElementById('nl-subject');
  if (subjectEl) {
    subjectEl.addEventListener('input', function() {
      if (nlRestoringDraft) return;
      clearTimeout(nlDraftTimer);
      nlDraftTimer = setTimeout(nlSaveDraft, 1500);
    });
  }
}

async function loadNewsletterRecipients() {
  const badge = document.getElementById('nl-recipient-badge');
  if (!badge) return;
  badge.textContent = 'Loading...';
  try {
    const res = await fetch(`${API_BASE}/admin/newsletter/recipients`, {
      headers: { 'X-Session-Token': sessionToken }
    });
    const data = await res.json();
    const count = data.count ?? 0;
    badge.textContent = `${count} ${count === 1 ? 'recipient' : 'recipients'}`;
  } catch (err) {
    badge.textContent = 'Could not load';
    console.error('Newsletter recipients error:', err);
  }
}

async function loadNewsletterEvents() {
  try {
    const res = await fetch(`${API_BASE}/admin/newsletter/events`, {
      headers: { 'X-Session-Token': sessionToken }
    });
    nlEvents = await res.json();
    renderNlEventPickerList();
  } catch (err) {
    console.error('Newsletter events error:', err);
    nlEvents = [];
  }
}

let nlProducts = null;

/** Listed, active shop products for the Insert Product picker. Cached after the first load. */
async function loadNlProducts() {
  if (nlProducts) return nlProducts;
  try {
    const res = await fetch(`${API_BASE}/admin/products`, {
      headers: { 'X-Session-Token': sessionToken }
    });
    const all = await res.json();
    nlProducts = (Array.isArray(all) ? all : []).filter(function (p) {
      return Number(p.is_active) === 1 && (p.catalog_status || 'listed') === 'listed';
    });
  } catch (err) {
    console.error('Newsletter products error:', err);
    nlProducts = [];
  }
  return nlProducts;
}

function nlProductPrice(p) {
  const cur = String(p.currency || 'GBP').toUpperCase() === 'EUR' ? '€' : '£';
  return cur + (Number(p.price || 0) / 100).toFixed(2);
}

function renderNlProductPickerList(filter) {
  const list = document.getElementById('nl-product-picker-list');
  if (!list) return;
  const esc = window.escapeHtml || function (s) { return String(s == null ? '' : s); };
  const q = String(filter || '').trim().toLowerCase();
  const items = (nlProducts || []).filter(function (p) {
    if (!q) return true;
    return String(p.name || '').toLowerCase().includes(q) || String(p.ean || '').includes(q);
  });
  if (!items.length) {
    list.innerHTML = '<div style="text-align:center;padding:1.5rem;color:rgb(var(--color-neutral-500));">No matching products.</div>';
    return;
  }
  list.innerHTML = items.map(function (p) {
    const idx = nlProducts.indexOf(p);
    const imgHtml = p.image_url ? `<img class="nl-event-pick-img" src="${esc(p.image_url)}" alt="">` : '<div class="nl-event-pick-img"></div>';
    return `
      <div class="nl-event-pick-card" onclick="insertNlProductBlock(${idx})">
        ${imgHtml}
        <div>
          <div class="nl-event-pick-title">${esc(p.name || '')}</div>
          <div class="nl-event-pick-date">${nlProductPrice(p)}</div>
        </div>
      </div>
    `;
  }).join('');
}

async function openNlProductPicker(q) {
  nlPickerTargetQuill = q || nlQuill;
  document.getElementById('nl-product-picker').style.display = 'flex';
  const search = document.getElementById('nl-product-search');
  if (search) search.value = '';
  await loadNlProducts();
  renderNlProductPickerList('');
}

function closeNlProductPicker() {
  document.getElementById('nl-product-picker').style.display = 'none';
}

function insertNlProductBlock(idx) {
  closeNlProductPicker();
  const quill = nlPickerTargetQuill || nlQuill;
  if (!quill) return;
  const p = nlProducts[idx];
  if (!p) return;
  const esc = window.escapeHtml || function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };

  // object-fit:contain keeps the product photo uncropped; normalizeEmailImages leaves such tags alone.
  const imgPart = p.image_url
    ? '<div style="background:#f1f5f9;line-height:0;font-size:0;"><img src="' + esc(p.image_url) + '" alt="" style="display:block;width:100%;max-height:280px;object-fit:contain;border:0;"></div>'
    : '';
  const descPart = p.summary
    ? '<p style="margin:8px 0 0 0;font-size:14px;color:#475569;">' + esc(p.summary) + '</p>'
    : '';
  const linkHref = p.slug
    ? 'https://shop.dicebastion.com/products/' + encodeURIComponent(p.slug)
    : 'https://shop.dicebastion.com';

  const cardHtml = imgPart
    + '<div class="nl-card-body" style="padding:18px 20px 20px 20px;">'
    + '<p style="font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#4f46e5;margin:0 0 8px 0;">From the Shop</p>'
    + '<h3 style="font-size:18px;font-weight:700;color:#111827;margin:0 0 8px 0;line-height:1.3;">' + esc(p.name || '') + '</h3>'
    + '<p style="margin:0 0 4px 0;font-size:14px;color:#64748b;">' + nlProductPrice(p) + '</p>'
    + descPart
    + '<a class="nl-card-btn" href="' + linkHref + '" style="display:inline-block;background:#4f46e5;color:#ffffff;padding:11px 24px;text-decoration:none;border-radius:8px;font-weight:700;font-size:14px;margin-top:14px;letter-spacing:0.01em;">View Product</a>'
    + '</div>';

  const range = quill.getSelection(true);
  const index = range ? range.index : quill.getLength() - 1;
  quill.insertEmbed(index, 'product-card', cardHtml, 'user');
  quill.setSelection(index + 1, 0, 'user');
}

function nlEventImageSrc(ev) {
  // Prefer image_url (the main fillHeight variant): it is filled edge-to-edge at a CONSISTENT
  // aspect ratio with a flat fill baked into the file, so every event looks uniform
  // in a flat frame. image_url_card is exported at each artwork's OWN aspect ratio (tight, no
  // baked fill) for object-fit:contain + a CSS ::before backdrop — that context does not exist
  // in email, so using it here made cards look different / crop weirdly.
  return (ev && (ev.image_url || ev.image_url_card)) || '';
}

function nlEventDisplayName(ev) {
  const name = ev.event_name || '';
  return ev.is_recurring === 1 ? `${name} (recurring)` : name;
}

function nlEventCardImageHtml(ev) {
  const src = nlEventImageSrc(ev);
  if (!src) return '';
  // image_url is always exported at a uniform 800x379 with the blurred backdrop baked into the
  // file, so showing the WHOLE image at its natural aspect ratio (no cover crop) keeps every
  // card identical AND never clips the artwork.
  return '<div class="nl-event-card-img-wrap" style="background:#f1f5f9;line-height:0;font-size:0;">'
    + '<img src="' + src + '" alt="" width="600" style="display:block;width:100%;height:auto;border:0;">'
    + '</div>';
}

function renderNlEventPickerList() {
  const list = document.getElementById('nl-event-picker-list');
  if (!list) return;
  if (!nlEvents || nlEvents.length === 0) {
    list.innerHTML = '<div style="text-align: center; padding: 1.5rem; color: rgb(var(--color-neutral-500));">No upcoming events found.</div>';
    return;
  }
  list.innerHTML = nlEvents.map((ev, idx) => {
    const dt = new Date(ev.event_datetime);
    const dateStr = dt.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'long' });
    const timeStr = dt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    const imgSrc = nlEventImageSrc(ev);
    const imgHtml = imgSrc
      ? `<img class="nl-event-pick-img" src="${imgSrc}" alt="">`
      : `<div class="nl-event-pick-img"></div>`;
    const locationSuffix = ev.location ? ` &middot; ${ev.location}` : '';
    const nextLabel = ev.is_recurring === 1 ? 'Next: ' : '';
    return `
      <div class="nl-event-pick-card" onclick="insertNlEventBlock(${idx})">
        ${imgHtml}
        <div>
          <div class="nl-event-pick-title">${nlEventDisplayName(ev)}</div>
          <div class="nl-event-pick-date">${nextLabel}${dateStr} at ${timeStr}${locationSuffix}</div>
        </div>
      </div>
    `;
  }).join('');
}

function openNlEventPicker(q) {
  nlPickerTargetQuill = q || nlQuill;
  renderNlEventPickerList();
  document.getElementById('nl-event-picker').style.display = 'flex';
}

function closeNlEventPicker() {
  document.getElementById('nl-event-picker').style.display = 'none';
}

function insertNlEventBlock(idx) {
  closeNlEventPicker();
  const quill = nlPickerTargetQuill || nlQuill;
  if (!quill) return;
  const ev = nlEvents[idx];
  if (!ev) return;

  const dt = new Date(ev.event_datetime);
  const dateStr = dt.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const timeStr = dt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

  const imgPart = nlEventCardImageHtml(ev);
  const locationPart = ev.location
    ? '<p style="margin:4px 0;font-size:14px;color:#64748b;">' + ev.location + '</p>'
    : '';
  const descPart = ev.description
    ? '<p style="margin:8px 0 0 0;font-size:14px;color:#475569;">' + ev.description + '</p>'
    : '';
  const linkHref = ev.slug
    ? 'https://dicebastion.com/events/' + ev.slug
    : 'https://dicebastion.com/events';

  const cardHtml = imgPart
    + '<div class="nl-card-body" style="padding:18px 20px 20px 20px;">'
    + '<p style="font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#4f46e5;margin:0 0 8px 0;">Upcoming Event</p>'
    + '<h3 style="font-size:18px;font-weight:700;color:#111827;margin:0 0 8px 0;line-height:1.3;">' + nlEventDisplayName(ev) + '</h3>'
    + '<p style="margin:0 0 4px 0;font-size:14px;color:#64748b;">' + dateStr + ' at ' + timeStr + '</p>'
    + locationPart + descPart
    + '<a class="nl-card-btn" href="' + linkHref + '" style="display:inline-block;background:#4f46e5;color:#ffffff;padding:11px 24px;text-decoration:none;border-radius:8px;font-weight:700;font-size:14px;margin-top:14px;letter-spacing:0.01em;">View Event</a>'
    + '</div>';

  const range = quill.getSelection(true);
  const index = range ? range.index : quill.getLength() - 1;
  quill.insertEmbed(index, 'event-card', cardHtml, 'user');
  quill.setSelection(index + 1, 0, 'user');
}

function buildCalendarHtml(events) {
  if (!events || events.length === 0) return '';
  const DAY_NAMES = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  const MONTH_NAMES = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  function ordinal(n) {
    const s = ['th','st','nd','rd'], v = n % 100;
    return n + (s[(v-20)%10] || s[v] || s[0]);
  }
  function fmtDate(iso) {
    const d = new Date(iso);
    const h = d.getHours(), mn = d.getMinutes();
    const ampm = h < 12 ? 'AM' : 'PM';
    const dh = h % 12 || 12;
    return { dayName: DAY_NAMES[d.getDay()], dayOrdinal: ordinal(d.getDate()), month: MONTH_NAMES[d.getMonth()], time: dh + ':' + String(mn).padStart(2,'0') + ' ' + ampm };
  }
  const CAL_IMG_H = 120;
  function buildCard(ev) {
    const p = fmtDate(ev.event_datetime);
    const imgSrc = nlEventImageSrc(ev);
    const imgRow = imgSrc
      ? '<tr><td style="padding:0;height:' + CAL_IMG_H + 'px;line-height:0;font-size:0;overflow:hidden;background:#f1f5f9;">'
        + '<img src="' + imgSrc + '" alt="" width="280" height="' + CAL_IMG_H + '" style="display:block;width:100%;height:' + CAL_IMG_H + 'px;object-fit:cover;object-position:center;border:0;" />'
        + '</td></tr>'
      : '<tr><td style="background:#e0e7ff;height:' + CAL_IMG_H + 'px;border-radius:8px 8px 0 0;text-align:center;vertical-align:middle;"><p style="margin:0;font-size:11px;font-weight:600;color:#6366f1;text-transform:uppercase;letter-spacing:0.08em;">Event</p></td></tr>';
    const href = ev.slug ? 'https://dicebastion.com/events/' + ev.slug : 'https://dicebastion.com/events';
    return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border-radius:8px;overflow:hidden;border:1px solid #e5e7eb;">'
      + imgRow
      + '<tr><td style="padding:12px 14px 14px;background:#ffffff;">'
      + '<p style="margin:0;font-size:11px;font-weight:600;color:#6366f1;text-transform:uppercase;letter-spacing:0.07em;line-height:1;">' + p.dayName + '</p>'
      + '<p style="margin:4px 0 8px;font-size:16px;font-weight:700;color:#111827;line-height:1.2;">' + p.dayOrdinal + ' ' + p.month + '</p>'
      + '<p style="margin:0;font-size:13px;color:#6b7280;line-height:1.4;">' + p.time + ' &nbsp;&middot;&nbsp; <a href="' + href + '" style="color:#4f46e5;text-decoration:underline;font-weight:600;">Sign Up</a></p>'
      + '</td></tr></table>';
  }
  let rows = '';
  for (let i = 0; i < events.length; i += 2) {
    const left = buildCard(events[i]);
    const right = events[i + 1] ? buildCard(events[i + 1]) : '';
    rows += '<tr>'
      + '<td class="ec-cell" width="50%" valign="top" style="padding:0 6px 12px 0;vertical-align:top;">' + left + '</td>'
      + '<td class="ec-cell" width="50%" valign="top" style="padding:0 0 12px 6px;vertical-align:top;">' + right + '</td>'
      + '</tr>';
  }
  return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:0 0 12px 0;">'
    + rows
    + '</table>';
}

function openNlCalendarPicker(q) {
  nlPickerTargetQuill = q || nlQuill;
  renderNlCalendarPickerList();
  document.getElementById('nl-calendar-picker').style.display = 'flex';
}

function closeNlCalendarPicker() {
  document.getElementById('nl-calendar-picker').style.display = 'none';
}

function renderNlCalendarPickerList() {
  const list = document.getElementById('nl-calendar-picker-list');
  if (!list) return;
  if (!nlEvents || nlEvents.length === 0) {
    list.innerHTML = '<div style="text-align:center;padding:1.5rem;color:rgb(var(--color-neutral-500));">No upcoming events found.</div>';
    return;
  }
  list.innerHTML = nlEvents.map((ev, idx) => {
    const dt = new Date(ev.event_datetime);
    const dateStr = dt.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'long' });
    const timeStr = dt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    const locationSuffix = ev.location ? ' &middot; ' + ev.location : '';
    const nextLabel = ev.is_recurring === 1 ? 'Next: ' : '';
    return '<label class="nl-cal-check-card">'
      + '<input type="checkbox" name="nl-cal-ev" value="' + idx + '" checked>'
      + '<div>'
      + '<div class="nl-cal-card-title">' + nlEventDisplayName(ev) + '</div>'
      + '<div class="nl-cal-card-date">' + nextLabel + dateStr + ' at ' + timeStr + locationSuffix + '</div>'
      + '</div></label>';
  }).join('');
  const btn = document.getElementById('nl-cal-toggle-all-btn');
  if (btn) btn.textContent = 'Deselect All';
}

function nlCalendarToggleAll() {
  const boxes = document.querySelectorAll('#nl-calendar-picker-list input[type="checkbox"]');
  const allChecked = Array.from(boxes).every(b => b.checked);
  boxes.forEach(b => { b.checked = !allChecked; });
  const btn = document.getElementById('nl-cal-toggle-all-btn');
  if (btn) btn.textContent = allChecked ? 'Select All' : 'Deselect All';
}

function insertNlCalendarBlock() {
  const boxes = document.querySelectorAll('#nl-calendar-picker-list input[type="checkbox"]:checked');
  const selected = Array.from(boxes).map(b => nlEvents[parseInt(b.value)]).filter(Boolean);
  closeNlCalendarPicker();
  const quill = nlPickerTargetQuill || nlQuill;
  if (!quill || selected.length === 0) return;
  const calHtml = buildCalendarHtml(selected);
  const range = quill.getSelection(true);
  const index = range ? range.index : quill.getLength() - 1;
  quill.insertEmbed(index, 'event-calendar', calHtml, 'user');
  quill.setSelection(index + 1, 0, 'user');
}

function nlInsertDivider(q) {
  const quill = q || nlQuill;
  if (!quill) return;
  const range = quill.getSelection(true);
  const index = range ? range.index : quill.getLength() - 1;
  quill.insertEmbed(index, 'divider', true, 'user');
  quill.setSelection(index + 1, 0, 'user');
}

function nlInsertButton(q) {
  const quill = q || nlQuill;
  if (!quill) return;
  const text = (prompt('Button text:', '') || '').trim();
  if (!text) return;
  const url = (prompt('Button link URL:', 'https://') || '').trim();
  if (!url || url === 'https://') return;
  const range = quill.getSelection(true);
  const index = range ? range.index : quill.getLength() - 1;
  quill.insertEmbed(index, 'nl-button', JSON.stringify({ t: text, u: url }), 'user');
  quill.setSelection(index + 1, 0, 'user');
}

function nlInsertCopyBox(q) {
  const quill = q || nlQuill;
  if (!quill) return;
  const code = (prompt('Promo code to show in the box (for example SAVE10):', '') || '').trim();
  if (!code) return;
  const label = (prompt('Optional label above the text (for example "Promo code"):', '') || '').trim();
  const range = quill.getSelection(true);
  const index = range ? range.index : quill.getLength() - 1;
  quill.insertEmbed(index, 'nl-copy', JSON.stringify({ t: code, l: label }), 'user');
  quill.setSelection(index + 1, 0, 'user');
}

let nlCtaHandlerInstalled = false;

/** Clicks on a promo box's Shop now link open the shop in a new tab instead of navigating the admin page. */
function nlInstallCtaLinkHandler() {
  if (nlCtaHandlerInstalled) return;
  nlCtaHandlerInstalled = true;
  document.addEventListener('click', function (e) {
    const link = e.target && e.target.closest ? e.target.closest('a.nl-copy-btn') : null;
    if (!link) return;
    e.preventDefault();
    const href = link.getAttribute('href');
    if (href) window.open(href, '_blank', 'noopener');
  });
}

function clearNewsletter() {
  if (!confirm('Clear the editor? Any unsaved changes will be lost.')) return;
  nlActiveDraftId = null;
  nlUpdateActiveBanner(null);
  document.getElementById('nl-subject').value = '';
  nlRestoringDraft = true;
  if (nlQuill) nlQuill.setText('');
  nlRestoringDraft = false;
  nlClearDraft();
  nlShowDraftStatus('');
  const result = document.getElementById('nl-send-result');
  if (result) result.style.display = 'none';
}

function nlNormalizeEmailImages(html) {
  return String(html || '').replace(/<img\b[^>]*>/gi, function(tag) {
    if (/object-fit\s*:/i.test(tag)) return tag;
    var out = tag.replace(/\s(?:width|height)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
    var responsive = 'display:block;max-width:100%;height:auto;';
    var styleMatch = out.match(/\sstyle\s*=\s*"([^"]*)"/i);
    if (styleMatch) {
      var merged = styleMatch[1].replace(/\s*;?\s*$/, '') + ';' + responsive;
      out = out.replace(/\sstyle\s*=\s*"[^"]*"/i, ' style="' + merged + '"');
    } else {
      out = out.replace(/<img\b/i, '<img style="' + responsive + '"');
    }
    return out;
  });
}

function buildNlEmailHtml(bodyHtml, subject) {
  const body = nlNormalizeEmailImages(bodyHtml
    .replace(/ data-card="[^"]*"/g, '')
    .replace(/ contenteditable="[^"]*"/g, '')
    // Keep the embed class alongside the inline style so the mobile media query can target it
    .replace(/class="nl-event-card-embed"/g,
      'class="nl-event-card-embed" style="margin:24px 0;background:#f8f9ff;border:1px solid #dde0fa;border-radius:12px;overflow:hidden;display:block;"')
    .replace(/class="nl-product-card-embed"/g,
      'class="nl-product-card-embed" style="margin:24px 0;background:#f8f9ff;border:1px solid #dde0fa;border-radius:12px;overflow:hidden;display:block;"')
    .replace(/class="nl-calendar-embed"/g, 'class="nl-calendar-embed" style="margin:24px 0;"')
    .replace(/class="nl-btn-embed"/g, 'class="nl-btn-embed" style="text-align:center;margin:20px 0;"')
    .replace(/class="nl-copy-embed"/g, 'class="nl-copy-embed" style="margin:20px 0;"')
    // Copy box inner: ship the stacked layout inline (label and code full width on top,
    // full-width Shop now button below); nlWide below restores the side-by-side row on wide
    // screens. The CTA is a plain link, so it also works in real mail clients.
    .replace(/class="nl-copy-inner" style="[^"]*"/g,
      'class="nl-copy-inner" style="padding:14px 18px;background:#f8f9ff;border:1px dashed #b9c0f2;border-radius:10px;text-align:center;"')
    .replace(/<(button|a)\b[^>]*class="nl-copy-btn"[^>]*>[\s\S]*?<\/\1>/gi,
      '<a href="https://shop.dicebastion.com/" target="_blank" rel="noopener" class="nl-copy-btn" style="display:block;width:100%;box-sizing:border-box;margin-top:10px;padding:12px 14px;font-size:15px;font-weight:600;color:#ffffff;background:#2563eb;border:1px solid #2563eb;border-radius:8px;text-decoration:none;text-align:center;">Shop now</a>')
    .replace(/ class="ql-[^"]*"/g, '')
    .replace(/<p[^>]*>\s*<br\s*\/?>\s*<\/p>/gi, ''));
  // Goldmark terminates a script block on a literal closing style tag,
  // so split that string across two literals.
  const stO = '<sty' + 'le>';
  const stC = '</sty' + 'le>';
  const pReset = stO
    + 'p{margin:0 0 14px 0;padding:0;}'
    + 'h1{font-size:26px;font-weight:800;color:#111827;margin:0 0 16px 0;line-height:1.25;}'
    + 'h2{font-size:20px;font-weight:700;color:#111827;margin:0 0 12px 0;line-height:1.3;}'
    + 'h3{font-size:17px;font-weight:700;color:#111827;margin:0 0 10px 0;line-height:1.35;}'
    + 'ul,ol{margin:0 0 14px 0;padding-left:1.5em;}li{margin:0 0 5px 0;}'
    + 'a{color:#4f46e5;}hr{border:none;border-top:1px solid #e5e7eb;margin:24px 0;}'
    + stC;
  const ecMedia = stO + '@media only screen and (max-width:680px){.ec-cell{display:block!important;width:100%!important;padding:0 0 12px 0!important;}}' + stC;
  // Narrow-screen (<=680px, anything narrower than the 680px email shell) tweaks: the subject
  // title takes the full width, card/button links become full-width blocks. The copy box needs
  // no rules here: it is shipped stacked inline (code centred on top, full-width Copy button
  // below), and nlWide restores the side-by-side row on wide screens.
  const nlMedia = stO + '@media only screen and (max-width:680px){'
    + '.nl-shell{padding:12px 8px!important;}'
    + '.nl-header{padding:24px 20px 20px 20px!important;}'
    + '.nl-subject{font-size:22px!important;max-width:100%!important;}'
    + '.nl-body{padding:20px!important;font-size:15px!important;}'
    + '.nl-footer{padding:16px 20px!important;}'
    + '.nl-card-body{padding:14px 16px 16px 16px!important;}'
    + '.nl-card-body h3{font-size:16px!important;}'
    + '.nl-card-btn{display:block!important;text-align:center!important;}'
    + '.nl-btn-embed a{display:block!important;text-align:center!important;box-sizing:border-box!important;}'
    + '.nl-copy-code{display:block;margin-top:2px!important;font-size:18px!important;overflow-wrap:anywhere!important;}'
    + '}' + stC;
  // Wide screens: restore the copy box row (label+code left, Shop now button right). The stacked
  // layout is the inline default, so these overrides need !important to beat inline styles.
  const nlWide = stO + '@media only screen and (min-width:681px){'
    + '.nl-copy-inner{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:12px!important;flex-wrap:wrap!important;text-align:left!important;}'
    + '.nl-copy-btn{display:inline-block!important;width:auto!important;box-sizing:content-box!important;margin-left:auto!important;margin-top:0!important;padding:8px 14px!important;font-size:13px!important;}'
    + '}' + stC;
  return '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>' + subject + '</title>' + pReset + ecMedia + nlMedia + nlWide + '</head>'
    + '<body style="margin:0;padding:0;background:#f0f0f8;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Arial,sans-serif;color:#1a1a1a;">'
    + '<div class="nl-shell" style="max-width:680px;margin:0 auto;padding:24px 16px;">'
    + '<div style="background:#ffffff;border-radius:16px;border:1px solid #dde0fa;overflow:hidden;">'
    + '<div style="background:linear-gradient(155deg,#2d1f8a 0%,#4f46e5 100%);">'
    + '<div class="nl-header" style="padding:36px 32px 32px 32px;">'
    + '<div style="font-size:11px;font-weight:700;letter-spacing:0.16em;text-transform:uppercase;color:rgba(255,255,255,0.6);margin-bottom:12px;">Dice Bastion</div>'
    + '<div class="nl-subject" style="font-size:26px;font-weight:800;color:#ffffff;line-height:1.25;letter-spacing:-0.02em;max-width:480px;">' + subject.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;') + '</div>'
    + '</div></div>'
    + '<div class="nl-body" style="padding:32px;line-height:1.75;font-size:16px;color:#1a1a1a;">' + body + '</div>'
    + '<div class="nl-footer" style="padding:20px 32px;background:#f8f8fc;border-top:1px solid #ebebf5;font-size:12px;color:#9ca3af;line-height:1.6;">'
    + '<p style="margin:0 0 6px 0;">You\'re receiving this as a Dice Bastion member who signed up for updates.</p>'
    + '<p style="margin:0;"><a href="https://dicebastion.com/account" style="color:#9ca3af;text-decoration:underline;">Manage email preferences</a></p>'
    + '</div>'
    + '</div>'
    + '</div></body></html>';
}

function previewNewsletter() {
  const subject = document.getElementById('nl-subject').value.trim() || 'Newsletter Preview';
  const bodyHtml = nlQuill ? nlQuill.root.innerHTML.trim() : '';
  if (!bodyHtml || bodyHtml === '<p><br></p>') {
    Modal.alert({ title: 'Empty', message: 'Add some content before previewing.' });
    return;
  }
  const fullHtml = buildNlEmailHtml(bodyHtml, subject);
  const frame = document.getElementById('nl-preview-frame');
  frame.srcdoc = fullHtml;
  document.getElementById('nl-preview-modal').style.display = 'flex';
}

function closeNlPreview() {
  document.getElementById('nl-preview-modal').style.display = 'none';
}

async function sendNewsletterTest() {
  const subject = document.getElementById('nl-subject').value.trim();
  const bodyHtml = nlQuill ? nlQuill.root.innerHTML.trim() : '';
  const resultEl = document.getElementById('nl-send-result');

  if (!subject) {
    Modal.alert({ title: 'Missing Subject', message: 'Please enter a subject line before sending a test.' });
    return;
  }
  if (!bodyHtml || bodyHtml === '<p><br></p>') {
    Modal.alert({ title: 'Empty Newsletter', message: 'Please write some content before sending a test.' });
    return;
  }

  const to = (prompt('Send a test copy to:', '') || '').trim();
  if (!to) return;

  const btn = document.getElementById('nl-test-btn');
  btn.disabled = true;
  btn.textContent = 'Sending test...';
  resultEl.style.display = 'none';

  try {
    const res = await fetch(`${API_BASE}/admin/newsletter/test-send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Session-Token': sessionToken },
      body: JSON.stringify({ subject, html: bodyHtml, to })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      resultEl.className = 'nl-send-result nl-success';
      resultEl.textContent = data.skipped
        ? `Test not delivered: email sending is not configured on this environment.`
        : `Test newsletter sent to ${data.to}.`;
      resultEl.style.display = 'block';
    } else {
      resultEl.className = 'nl-send-result nl-error';
      resultEl.textContent = `Test send failed: ${data.error || 'Unknown error'}`;
      resultEl.style.display = 'block';
    }
  } catch (err) {
    resultEl.className = 'nl-send-result nl-error';
    resultEl.textContent = `Network error: ${err.message}`;
    resultEl.style.display = 'block';
  } finally {
    btn.disabled = false;
    btn.textContent = 'Send Test';
  }
}

async function sendNewsletter() {
  const subject = document.getElementById('nl-subject').value.trim();
  const bodyHtml = nlQuill ? nlQuill.root.innerHTML.trim() : '';
  const resultEl = document.getElementById('nl-send-result');

  if (!subject) {
    Modal.alert({ title: 'Missing Subject', message: 'Please enter a subject line before sending.' });
    return;
  }
  if (!bodyHtml || bodyHtml === '<p><br></p>') {
    Modal.alert({ title: 'Empty Newsletter', message: 'Please write some content before sending.' });
    return;
  }

  const badge = document.getElementById('nl-recipient-badge');
  const recipientText = badge ? badge.textContent : 'subscribers';
  const confirmed = await Modal.confirm({
    title: 'Send Newsletter',
    message: `This will send the newsletter to ${recipientText}. This cannot be undone. Continue?`
  });
  if (!confirmed) return;

  const btn = document.getElementById('nl-send-btn');
  btn.disabled = true;
  btn.textContent = 'Sending...';
  resultEl.style.display = 'none';

  try {
    // Ensure we have a server-side draft record to track this send
    if (!nlActiveDraftId) {
      const createRes = await fetch(`${API_BASE}/admin/newsletters`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Session-Token': sessionToken },
        body: JSON.stringify({ subject, html: bodyHtml })
      });
      if (!createRes.ok) throw new Error('Failed to create draft record');
      const createData = await createRes.json();
      nlActiveDraftId = createData.id;
    } else {
      // Update the existing draft with the current editor content
      await fetch(`${API_BASE}/admin/newsletters/${nlActiveDraftId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'X-Session-Token': sessionToken },
        body: JSON.stringify({ subject, html: bodyHtml })
      });
    }

    const res = await fetch(`${API_BASE}/admin/newsletters/${nlActiveDraftId}/send`, {
      method: 'POST',
      headers: { 'X-Session-Token': sessionToken }
    });
    const data = await res.json();

    if (res.ok && data.success) {
      resultEl.className = 'nl-send-result nl-success';
      resultEl.textContent = `Newsletter sent. ${data.sent} delivered, ${data.failed} failed (${data.total} total recipients).`;
      resultEl.style.display = 'block';
      nlClearDraft();
      nlActiveDraftId = null;
      nlUpdateActiveBanner(null);
      // Refresh the list if open
      const panel = document.getElementById('nl-newsletters-panel');
      if (panel && panel.style.display !== 'none') nlLoadDraftsList();
    } else {
      resultEl.className = 'nl-send-result nl-error';
      resultEl.textContent = `Send failed: ${data.error || 'Unknown error'}`;
      resultEl.style.display = 'block';
    }
  } catch (err) {
    resultEl.className = 'nl-send-result nl-error';
    resultEl.textContent = `Network error: ${err.message}`;
    resultEl.style.display = 'block';
  } finally {
    btn.disabled = false;
    btn.textContent = 'Send Now';
  }
}

// Blog
let blogQuill = null;
let blogEditorReady = false;
let blogPosts = [];
let blogCurrentStatus = 'draft';
let blogTaxonomyTerms = { tags: [], categories: [], series: [], authors: [], authorProfiles: [] };
const blogChipState = {
  tags: [],
  categories: [],
  series: [],
  authors: [],
};
let blogAuthorMeta = {};
let blogPendingAuthorSlug = null;

const blogChipConfig = {
  tags: { inputId: 'blog-tags-input', containerId: 'blog-tags-chips', datalistId: 'blog-tags-suggestions' },
  categories: { inputId: 'blog-categories-input', containerId: 'blog-categories-chips', datalistId: 'blog-categories-suggestions' },
  series: { inputId: 'blog-series-input', containerId: 'blog-series-chips', datalistId: 'blog-series-suggestions' },
  authors: { inputId: 'blog-authors-input', containerId: 'blog-authors-chips', datalistId: 'blog-authors-suggestions' },
};

function blogInitTab() {
  blogInitEditor();
  blogCheckHealth();
  loadBlogTaxonomyTerms();
  loadBlogPosts();
  loadBlogAuthorsAdmin();
}

async function blogCheckHealth() {
  const banner = document.getElementById('blog-health-banner');
  if (!banner) return;
  try {
    const res = await fetch(`${BLOG_API_BASE}/admin/blog/health`, {
      headers: { 'X-Session-Token': sessionToken },
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || data.message || 'Health check failed');
    const issues = [];
    if (!data.database?.ok) {
      issues.push(`Database: ${data.database?.error || 'not connected'} — copy BUNNY_DATABASE_URL and BUNNY_DATABASE_AUTH_TOKEN from bookings script 63643 into blog script 75941.`);
    }
    if (!data.storage) issues.push('BUNNY_STORAGE_API_KEY is not set on script 75941.');
    if (!data.cdnUrl) issues.push('BUNNY_CDN_URL is not set on script 75941.');
    if (issues.length) {
      banner.style.display = 'block';
      banner.classList.add('blog-health-banner--warning');
      banner.textContent = issues.join(' ');
    } else {
      banner.style.display = 'none';
      banner.classList.remove('blog-health-banner--warning');
    }
  } catch (err) {
    banner.style.display = 'block';
    banner.classList.add('blog-health-banner--warning');
    banner.textContent = err.message || 'Blog API health check failed.';
  }
}

function blogInitEditor() {
  if (blogEditorReady) return;
  blogEditorReady = true;
  loadQuillAssets(blogCreateEditor);
}

function blogCreateEditor() {
  if (blogQuill) return;
  blogQuill = initQuillEditor('#blog-editor', '#blog-toolbar', {
    placeholder: 'Write your blog post...',
    keyboardBindings: quillMarkdownKeyboardBindings,
    blogBlots: true,
  });
  blogQuill.root.addEventListener('click', blogHandleInlineImageClick);
}

function blogSlugify(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function blogSetActionResult(message, isError) {
  const el = document.getElementById('blog-action-result');
  if (!el) return;
  el.className = isError ? 'nl-send-result nl-error' : 'nl-send-result nl-success';
  el.textContent = message;
  el.style.display = message ? 'block' : 'none';
}

function blogUpdateStatusUi(status) {
  blogCurrentStatus = status || 'draft';
  const badge = document.getElementById('blog-status-badge');
  const unpublishBtn = document.getElementById('blog-unpublish-btn');
  const deleteBtn = document.getElementById('blog-delete-btn');
  const publishBtn = document.getElementById('blog-publish-btn');
  if (badge) {
    badge.style.display = 'inline-flex';
    badge.textContent = blogCurrentStatus === 'published' ? 'Published' : 'Draft';
  }
  if (unpublishBtn) unpublishBtn.style.display = blogCurrentStatus === 'published' ? 'inline-flex' : 'none';
  if (deleteBtn) deleteBtn.style.display = document.getElementById('blog-post-id').value ? 'inline-flex' : 'none';
  if (publishBtn) publishBtn.textContent = blogCurrentStatus === 'published' ? 'Update Published' : 'Publish';
}

function blogRenderChipField(field) {
  const cfg = blogChipConfig[field];
  const container = document.getElementById(cfg.containerId);
  const chips = blogChipState[field];
  if (!container) return;
  if (!chips.length) {
    container.innerHTML = '<span class="blog-empty-text" style="font-size:0.875rem;">None selected</span>';
    return;
  }
  container.innerHTML = chips.map((chip) => `
    <span style="display:inline-flex;align-items:center;gap:0.5rem;padding:0.5rem 0.75rem;background:rgb(var(--color-primary-600));color:white;border-radius:6px;font-size:0.875rem;">
      ${chip}
      <button type="button" onclick="blogRemoveChip('${field}', '${chip.replace(/'/g, "\\'")}')" style="background:none;border:none;color:white;cursor:pointer;padding:0;font-size:1.25rem;line-height:1;">&times;</button>
    </span>
  `).join('');
}

function blogRenderAllChips() {
  Object.keys(blogChipConfig).forEach(blogRenderChipField);
}

function blogFillDatalists() {
  Object.entries(blogChipConfig).forEach(([field, cfg]) => {
    const datalist = document.getElementById(cfg.datalistId);
    if (!datalist) return;
    const terms = blogTaxonomyTerms[field] || [];
    datalist.innerHTML = terms.map((term) => `<option value="${term}"></option>`).join('');
  });
}

function blogAddChip(field) {
  const cfg = blogChipConfig[field];
  const input = document.getElementById(cfg.inputId);
  const raw = field === 'authors' ? blogSlugify(input.value) : input.value.trim();
  if (!raw) return;
  if (blogChipState[field].includes(raw)) {
    input.value = '';
    return;
  }
  blogChipState[field].push(raw);
  input.value = '';
  blogRenderChipField(field);

  if (field === 'authors') {
    const profile = (blogTaxonomyTerms.authorProfiles || []).find((item) => item.slug === raw);
    if (profile) {
      blogAuthorMeta[raw] = {
        name: profile.name,
      };
    } else if (!blogAuthorMeta[raw]?.name) {
      blogPendingAuthorSlug = raw;
      document.getElementById('blog-author-meta-panel').style.display = 'block';
      document.getElementById('blog-author-name').value = raw.replace(/-/g, ' ');
    }
  }
}

function blogRemoveChip(field, value) {
  blogChipState[field] = blogChipState[field].filter((item) => item !== value);
  blogRenderChipField(field);
  if (field === 'authors') {
    delete blogAuthorMeta[value];
  }
}

function blogCollectAuthorMeta() {
  if (blogPendingAuthorSlug) {
    const name = document.getElementById('blog-author-name').value.trim();
    if (name) {
      blogAuthorMeta[blogPendingAuthorSlug] = {
        name,
      };
    }
  }
  const meta = {};
  for (const slug of blogChipState.authors) {
    if (blogAuthorMeta[slug]?.name) {
      meta[slug] = blogAuthorMeta[slug];
    }
  }
  return meta;
}

function blogImageSubpath() {
  const slug = document.getElementById('blog-slug')?.value.trim();
  return slug ? blogSlugify(slug) : 'draft';
}

function blogAuthorImageSubpath() {
  const slug = document.getElementById('blog-author-admin-slug')?.value.trim();
  return slug ? `authors/${blogSlugify(slug)}` : 'authors/draft';
}

async function blogUploadImageToBunny(dataUrl, filename, subpathOverride) {
  const res = await fetch(`${BLOG_API_BASE}/admin/blog/images`, {
    method: 'POST',
    headers: adminJsonHeaders(),
    body: JSON.stringify({
      image: dataUrl,
      filename,
      subpath: subpathOverride || blogImageSubpath(),
    }),
  });
  const data = await res.json();
  if (!data.success) {
    throw new Error(data.message || data.error || 'Failed to upload image to Bunny CDN');
  }
  return data.url;
}

async function adminUploadImageToR2(dataUrl, filename) {
  return utils.uploadAdminImage(dataUrl, filename);
}

function blogRenderCardPreview(url) {
  const el = document.getElementById('blog-card-preview');
  if (!el) return;
  el.innerHTML = url
    ? `<div><div style="font-size:0.7rem;color:rgb(var(--color-neutral-500));">Card 400×238</div><div class="event-export-thumb event-export-thumb--card"><img src="${url}" alt="Card"></div></div>`
    : '';
}

function blogRenderCoverPreview(url) {
  const el = document.getElementById('blog-cover-preview');
  if (!el) return;
  el.innerHTML = url
    ? `<div><div style="font-size:0.7rem;color:rgb(var(--color-neutral-500));">Cover 885×300</div><div class="event-export-thumb event-export-thumb--hero"><img src="${url}" alt="Cover"></div></div>`
    : '';
}

function blogApplyCardImage(url) {
  document.getElementById('blog-featured-image-card').value = url || '';
  blogRenderCardPreview(url);
}

function blogApplyCoverImage(url) {
  document.getElementById('blog-featured-image-hero').value = url || '';
  document.getElementById('blog-featured-image').value = url || '';
  const seoImage = document.getElementById('blog-seo-image');
  if (seoImage && !seoImage.value.trim() && url) {
    seoImage.value = url;
  }
  blogRenderCoverPreview(url);
}

function blogRenderAuthorAdminPreview(url) {
  const el = document.getElementById('blog-author-admin-preview');
  if (!el) return;
  el.innerHTML = url
    ? `<div style="display:flex;align-items:center;gap:0.75rem;"><img src="${url}" alt="" style="width:72px;height:72px;border-radius:50%;object-fit:cover;border:2px solid rgb(var(--color-neutral-200));"><span class="blog-help-text" style="margin:0;">Profile preview</span></div>`
    : '';
}

function blogAuthorAdminResult(message, isError) {
  const el = document.getElementById('blog-author-admin-result');
  if (!el) return;
  if (!message) {
    el.style.display = 'none';
    el.textContent = '';
    el.className = '';
    return;
  }
  el.style.display = 'block';
  el.className = isError ? 'blog-admin-result blog-admin-result--error' : 'blog-admin-result blog-admin-result--success';
  el.textContent = message;
}

async function loadBlogAuthorsAdmin() {
  const list = document.getElementById('blog-authors-admin-list');
  if (!list) return;
  try {
    const res = await fetch(`${BLOG_API_BASE}/admin/blog/authors`, {
      headers: { 'X-Session-Token': sessionToken },
    });
    if (!res.ok) throw new Error('Failed to load authors');
    const data = await res.json();
    blogAuthorsAdmin = data.authors || [];
    blogRenderAuthorsAdminList();
  } catch (err) {
    console.error('Load authors error:', err);
    list.innerHTML = '<p style="color:#c00;">Failed to load authors</p>';
  }
}

function blogRenderAuthorsAdminList() {
  const list = document.getElementById('blog-authors-admin-list');
  if (!list) return;
  if (!blogAuthorsAdmin.length) {
    list.innerHTML = '<p class="blog-empty-text" style="font-size:0.9rem;">No authors yet. Add one to set profile photos and bios.</p>';
    return;
  }
  list.innerHTML = blogAuthorsAdmin.map((author) => {
    const avatar = author.image
      ? `<img src="${author.image}" alt="" style="width:40px;height:40px;border-radius:50%;object-fit:cover;flex-shrink:0;">`
      : `<div style="width:40px;height:40px;border-radius:50%;background:rgb(var(--color-primary-100));color:rgb(var(--color-primary-700));display:flex;align-items:center;justify-content:center;font-weight:700;flex-shrink:0;">${(author.name || author.slug).charAt(0).toUpperCase()}</div>`;
    const bioPreview = author.bio
      ? `<div class="blog-author-bio-preview">${escapeHtmlPromo(author.bio.slice(0, 100))}${author.bio.length > 100 ? '…' : ''}</div>`
      : '';
    return `
      <div class="item-card" style="margin-bottom:0.75rem;">
        <div style="display:flex;justify-content:space-between;gap:1rem;align-items:flex-start;">
          <div style="display:flex;gap:0.75rem;align-items:flex-start;min-width:0;">
            ${avatar}
            <div style="min-width:0;">
              <strong>${escapeHtmlPromo(author.name)}</strong>
              <div class="blog-author-slug">/${author.slug}/</div>
              ${bioPreview}
            </div>
          </div>
          <button type="button" class="btn-edit btn-sm" onclick="blogEditAuthor('${author.slug.replace(/'/g, "\\'")}')">Edit</button>
        </div>
      </div>`;
  }).join('');
}

function blogNewAuthor() {
  document.getElementById('blog-author-admin-editing').value = '0';
  document.getElementById('blog-author-admin-slug').value = '';
  document.getElementById('blog-author-admin-slug').readOnly = false;
  document.getElementById('blog-author-admin-name').value = '';
  document.getElementById('blog-author-admin-image').value = '';
  document.getElementById('blog-author-admin-bio').value = '';
  document.getElementById('blog-author-admin-custom-html').value = '';
  blogRenderAuthorAdminPreview('');
  document.getElementById('blog-author-delete-btn').style.display = 'none';
  document.getElementById('blog-author-admin-form').style.display = 'block';
  blogAuthorAdminResult('', false);
  document.getElementById('blog-author-admin-form').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

async function blogEditAuthor(slug) {
  try {
    const res = await fetch(`${BLOG_API_BASE}/admin/blog/authors/${encodeURIComponent(slug)}`, {
      headers: { 'X-Session-Token': sessionToken },
    });
    if (!res.ok) throw new Error('Failed to load author');
    const author = await res.json();
    document.getElementById('blog-author-admin-editing').value = '1';
    document.getElementById('blog-author-admin-slug').value = author.slug || '';
    document.getElementById('blog-author-admin-slug').readOnly = true;
    document.getElementById('blog-author-admin-name').value = author.name || '';
    document.getElementById('blog-author-admin-image').value = author.image || '';
    document.getElementById('blog-author-admin-bio').value = author.bio || '';
    document.getElementById('blog-author-admin-custom-html').value = author.custom_html || '';
    blogRenderAuthorAdminPreview(author.image || '');
    document.getElementById('blog-author-delete-btn').style.display = 'inline-flex';
    document.getElementById('blog-author-admin-form').style.display = 'block';
    blogAuthorAdminResult('', false);
    document.getElementById('blog-author-admin-form').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  } catch (err) {
    Modal.alert({ title: 'Error', message: err.message || 'Could not load author.' });
  }
}

function blogCancelAuthorEdit() {
  document.getElementById('blog-author-admin-form').style.display = 'none';
  blogAuthorAdminResult('', false);
}

async function blogSaveAuthor() {
  const slugRaw = document.getElementById('blog-author-admin-slug').value.trim();
  const slug = blogSlugify(slugRaw);
  const name = document.getElementById('blog-author-admin-name').value.trim();
  const image = document.getElementById('blog-author-admin-image').value.trim() || null;
  const bio = document.getElementById('blog-author-admin-bio').value.trim() || null;
  const custom_html = document.getElementById('blog-author-admin-custom-html').value.trim() || null;

  if (!slug || !name) {
    Modal.alert({ title: 'Missing fields', message: 'Slug and display name are required.' });
    return;
  }

  const btn = document.getElementById('blog-author-save-btn');
  btn.disabled = true;
  blogAuthorAdminResult('Saving…', false);

  try {
    const res = await fetch(`${BLOG_API_BASE}/admin/blog/authors/${encodeURIComponent(slug)}`, {
      method: 'PUT',
      headers: adminJsonHeaders(),
      body: JSON.stringify({ name, image, bio, custom_html }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || data.message || 'Save failed');

    blogAuthorAdminResult('Author saved and CDN updated.', false);
    document.getElementById('blog-author-admin-editing').value = '1';
    document.getElementById('blog-author-admin-slug').value = slug;
    document.getElementById('blog-author-admin-slug').readOnly = true;
    document.getElementById('blog-author-delete-btn').style.display = 'inline-flex';
    await loadBlogAuthorsAdmin();
    await loadBlogTaxonomyTerms();
  } catch (err) {
    blogAuthorAdminResult(err.message || 'Save failed', true);
  } finally {
    btn.disabled = false;
  }
}

async function blogDeleteAuthor() {
  const slug = document.getElementById('blog-author-admin-slug').value.trim();
  if (!slug) return;
  const ok = await Modal.confirm({
    title: 'Delete author?',
    message: `Remove "${slug}" from the authors list? Posts that reference this slug will keep it, but the profile page and photo will be gone.`,
    confirmText: 'Delete',
    confirmStyle: 'danger',
  });
  if (!ok) return;

  try {
    const res = await fetch(`${BLOG_API_BASE}/admin/blog/authors/${encodeURIComponent(slug)}`, {
      method: 'DELETE',
      headers: { 'X-Session-Token': sessionToken },
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Delete failed');
    blogCancelAuthorEdit();
    await loadBlogAuthorsAdmin();
    await loadBlogTaxonomyTerms();
  } catch (err) {
    Modal.alert({ title: 'Error', message: err.message || 'Could not delete author.' });
  }
}

let blogAuthorsAdmin = [];

function blogCollectPayload(status) {
  const publishedAtRaw = document.getElementById('blog-published-at').value;
  return {
    title: document.getElementById('blog-title').value.trim(),
    slug: document.getElementById('blog-slug').value.trim(),
    excerpt: document.getElementById('blog-excerpt').value.trim() || null,
    featured_image: document.getElementById('blog-featured-image-hero').value.trim()
      || document.getElementById('blog-featured-image').value.trim()
      || null,
    featured_image_card: document.getElementById('blog-featured-image-card').value.trim() || null,
    featured_image_hero: document.getElementById('blog-featured-image-hero').value.trim() || null,
    seo_description: document.getElementById('blog-seo-description').value.trim() || null,
    seo_image: document.getElementById('blog-seo-image').value.trim() || null,
    html: blogQuill ? blogQuill.root.innerHTML.trim() : '',
    tags: [...blogChipState.tags],
    categories: [...blogChipState.categories],
    series: [...blogChipState.series],
    authors: [...blogChipState.authors],
    author_meta: blogCollectAuthorMeta(),
    status,
    published_at: publishedAtRaw ? new Date(publishedAtRaw).toISOString() : null,
  };
}

function blogValidatePayload(payload) {
  if (!payload.title || !payload.slug) {
    Modal.alert({ title: 'Missing fields', message: 'Title and slug are required.' });
    return false;
  }
  if (payload.status === 'published' && (!payload.html || payload.html === '<p><br></p>')) {
    Modal.alert({ title: 'Missing body', message: 'Add post content before publishing.' });
    return false;
  }
  return true;
}

async function loadBlogTaxonomyTerms() {
  try {
    const res = await fetch(`${BLOG_API_BASE}/admin/blog/taxonomy-terms`, {
      headers: { 'X-Session-Token': sessionToken },
    });
    if (!res.ok) throw new Error('Failed to load taxonomy terms');
    blogTaxonomyTerms = await res.json();
    blogFillDatalists();
  } catch (err) {
    console.error('Blog taxonomy terms error:', err);
  }
}

async function loadBlogPosts() {
  const list = document.getElementById('blog-posts-list');
  if (!list) return;
  try {
    const res = await fetch(`${BLOG_API_BASE}/admin/blog/posts?limit=50`, {
      headers: { 'X-Session-Token': sessionToken },
    });
    const data = await res.json();
    blogPosts = data.posts || [];
    if (!blogPosts.length) {
      list.innerHTML = '<p class="blog-empty-text">No posts yet</p>';
      return;
    }
    list.innerHTML = blogPosts.map((post) => {
      const statusLabel = post.status === 'published'
        ? '<span class="blog-post-status blog-post-status--published">Published</span>'
        : '<span class="blog-post-status blog-post-status--draft">Draft</span>';
      const dateLabel = post.published_at
        ? new Date(post.published_at).toLocaleString('en-GB')
        : new Date(post.updated_at || post.created_at).toLocaleString('en-GB');
      return `
        <div class="item-card" style="margin-bottom:0.75rem;">
          <div style="display:flex;justify-content:space-between;gap:1rem;align-items:flex-start;">
            <div>
              <strong>${post.title || 'Untitled'}</strong>
              <div class="blog-post-slug-meta">/${post.slug}/ · ${statusLabel}</div>
              <div class="blog-post-date">${dateLabel}</div>
            </div>
            <button type="button" class="btn-edit btn-sm" onclick="blogEditPost(${post.id})">Edit</button>
          </div>
        </div>
      `;
    }).join('');
  } catch (err) {
    console.error('Load blog posts error:', err);
    list.innerHTML = '<p style="color:#c00;">Failed to load posts</p>';
  }
}

function blogResetForm() {
  document.getElementById('blog-post-id').value = '';
  document.getElementById('blog-title').value = '';
  document.getElementById('blog-slug').value = '';
  document.getElementById('blog-excerpt').value = '';
  document.getElementById('blog-published-at').value = '';
  document.getElementById('blog-featured-image').value = '';
  document.getElementById('blog-featured-image-card').value = '';
  document.getElementById('blog-featured-image-hero').value = '';
  document.getElementById('blog-seo-description').value = '';
  document.getElementById('blog-seo-image').value = '';
  blogRenderCardPreview('');
  blogRenderCoverPreview('');
  document.getElementById('blog-author-meta-panel').style.display = 'none';
  document.getElementById('blog-save-status').textContent = '';
  blogPendingAuthorSlug = null;
  blogAuthorMeta = {};
  Object.keys(blogChipState).forEach((field) => { blogChipState[field] = []; });
  blogRenderAllChips();
  if (blogQuill) blogQuill.setContents([]);
  blogUpdateStatusUi('draft');
  blogSetActionResult('', false);
}

function blogNewPost() {
  blogResetForm();
}

function blogIsoToLocalInput(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

async function blogEditPost(id) {
  try {
    const res = await fetch(`${BLOG_API_BASE}/admin/blog/posts/${id}`, {
      headers: { 'X-Session-Token': sessionToken },
    });
    if (!res.ok) throw new Error('Failed to load post');
    const post = await res.json();
    blogResetForm();
    document.getElementById('blog-post-id').value = post.id;
    document.getElementById('blog-title').value = post.title || '';
    document.getElementById('blog-slug').value = post.slug || '';
    document.getElementById('blog-excerpt').value = post.excerpt || '';
    document.getElementById('blog-published-at').value = blogIsoToLocalInput(post.published_at);
    document.getElementById('blog-featured-image').value = post.featured_image || post.featured_image_hero || '';
    document.getElementById('blog-featured-image-card').value = post.featured_image_card || '';
    document.getElementById('blog-featured-image-hero').value = post.featured_image_hero || '';
    document.getElementById('blog-seo-description').value = post.seo_description || '';
    document.getElementById('blog-seo-image').value = post.seo_image || '';
    blogRenderCardPreview(post.featured_image_card || '');
    blogRenderCoverPreview(post.featured_image_hero || post.featured_image || '');
    blogChipState.tags = [...(post.tags || [])];
    blogChipState.categories = [...(post.categories || [])];
    blogChipState.series = [...(post.series || [])];
    blogChipState.authors = [...(post.authors || [])];
    blogRenderAllChips();
    for (const slug of blogChipState.authors) {
      const profile = (blogTaxonomyTerms.authorProfiles || []).find((item) => item.slug === slug);
      if (profile) {
        blogAuthorMeta[slug] = { name: profile.name };
      }
    }
    if (blogQuill) {
      blogQuill.root.innerHTML = post.html || '';
    }
    blogUpdateStatusUi(post.status);
    blogSetActionResult('', false);
  } catch (err) {
    Modal.alert({ title: 'Error', message: err.message || 'Could not load post.' });
  }
}

async function blogSaveDraft() {
  const payload = blogCollectPayload('draft');
  if (!blogValidatePayload(payload)) return;
  const saveBtn = document.getElementById('blog-save-btn');
  saveBtn.disabled = true;
  try {
    const id = document.getElementById('blog-post-id').value;
    const res = await fetch(`${BLOG_API_BASE}/admin/blog/posts${id ? `/${id}` : ''}`, {
      method: id ? 'PUT' : 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Session-Token': sessionToken,
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Save failed');
    if (!id && data.id) document.getElementById('blog-post-id').value = data.id;
    document.getElementById('blog-save-status').textContent = 'Draft saved';
    blogUpdateStatusUi('draft');
    await loadBlogTaxonomyTerms();
    await loadBlogPosts();
    blogSetActionResult('Draft saved.', false);
  } catch (err) {
    blogSetActionResult(err.message || 'Save failed', true);
  } finally {
    saveBtn.disabled = false;
  }
}

async function blogSyncCdn() {
  const confirmed = await Modal.confirm({
    title: 'Rebuild blog CDN?',
    message: 'Uploads all published posts to Bunny Storage. Use this if /posts/ is empty or stale.',
  });
  if (!confirmed) return;

  const btn = document.getElementById('blog-sync-cdn-btn');
  btn.disabled = true;
  btn.textContent = 'Uploading...';
  try {
    const res = await fetch(`${BLOG_API_BASE}/admin/blog/sync-cdn`, {
      method: 'POST',
      headers: { 'X-Session-Token': sessionToken },
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'CDN rebuild failed');
    blogSetActionResult(`CDN rebuilt (${data.posts ?? 0} published posts). /posts/ should be live within a minute.`, false);
  } catch (err) {
    blogSetActionResult(err.message || 'CDN rebuild failed', true);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Rebuild CDN';
  }
}

async function blogPublish() {
  const confirmed = await Modal.confirm({
    title: 'Publish post?',
    message: 'This will publish the post to /posts/ immediately (no site rebuild).',
  });
  if (!confirmed) return;

  const payload = blogCollectPayload('published');
  if (!blogValidatePayload(payload)) return;
  const publishBtn = document.getElementById('blog-publish-btn');
  publishBtn.disabled = true;
  publishBtn.textContent = 'Publishing...';
  try {
    const id = document.getElementById('blog-post-id').value;
    if (!id) {
      const createRes = await fetch(`${BLOG_API_BASE}/admin/blog/posts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Session-Token': sessionToken,
        },
        body: JSON.stringify(payload),
      });
      const createData = await createRes.json();
      if (!createRes.ok) throw new Error(createData.error || 'Publish failed');
      document.getElementById('blog-post-id').value = createData.id;
    } else {
      const updateRes = await fetch(`${BLOG_API_BASE}/admin/blog/posts/${id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-Session-Token': sessionToken,
        },
        body: JSON.stringify(payload),
      });
      const updateData = await updateRes.json();
      if (!updateRes.ok) throw new Error(updateData.error || 'Publish failed');
    }
    blogUpdateStatusUi('published');
    await loadBlogTaxonomyTerms();
    await loadBlogPosts();
    blogSetActionResult('Published. Live at /posts/ now.', false);
  } catch (err) {
    blogSetActionResult(err.message || 'Publish failed', true);
  } finally {
    publishBtn.disabled = false;
    blogUpdateStatusUi(blogCurrentStatus);
  }
}

async function blogUnpublish() {
  const id = document.getElementById('blog-post-id').value;
  if (!id) return;
  const confirmed = await Modal.confirm({
    title: 'Unpublish post?',
    message: 'The post will be removed from the public site immediately.',
  });
  if (!confirmed) return;
  try {
    const res = await fetch(`${BLOG_API_BASE}/admin/blog/posts/${id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Session-Token': sessionToken,
      },
      body: JSON.stringify({ status: 'draft' }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Unpublish failed');
    blogUpdateStatusUi('draft');
    await loadBlogPosts();
    blogSetActionResult('Post unpublished.', false);
  } catch (err) {
    blogSetActionResult(err.message || 'Unpublish failed', true);
  }
}

async function blogDeletePost() {
  const id = document.getElementById('blog-post-id').value;
  if (!id) return;
  if (blogCurrentStatus === 'published') {
    Modal.alert({ title: 'Unpublish first', message: 'Unpublish this post before deleting it.' });
    return;
  }
  const confirmed = await Modal.confirm({
    title: 'Delete draft?',
    message: 'This cannot be undone.',
  });
  if (!confirmed) return;
  try {
    const res = await fetch(`${BLOG_API_BASE}/admin/blog/posts/${id}`, {
      method: 'DELETE',
      headers: { 'X-Session-Token': sessionToken },
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Delete failed');
    blogResetForm();
    await loadBlogPosts();
    blogSetActionResult('Draft deleted.', false);
  } catch (err) {
    blogSetActionResult(err.message || 'Delete failed', true);
  }
}

function blogPreview() {
  const title = document.getElementById('blog-title').value.trim() || 'Post Preview';
  const bodyHtml = blogQuill ? blogQuill.root.innerHTML.trim() : '';
  if (!bodyHtml || bodyHtml === '<p><br></p>') {
    Modal.alert({ title: 'Empty', message: 'Add some content before previewing.' });
    return;
  }
  const featured = document.getElementById('blog-featured-image-hero').value.trim()
    || document.getElementById('blog-featured-image').value.trim();
  const hero = featured
    ? '<div style="margin:-32px -32px 24px -32px;"><img src="' + featured + '" alt="" style="width:100%;aspect-ratio:885/300;max-height:320px;object-fit:cover;display:block;border-radius:12px;"></div>'
    : '';
  // Hugo goldmark chokes on literal <style> inside page content — split the tag.
  const stO = '<sty' + 'le>';
  const stC = '</sty' + 'le>';
  const styles = stO
    + 'body{font-family:Georgia,serif;line-height:1.7;color:#111;margin:0;padding:24px;background:#fafafa;}'
    + '.wrap{max-width:720px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #e5e7eb;}'
    + '.content{padding:32px;}'
    + 'h1,h2,h3{color:#111827;}'
    + 'a{color:#4f46e5;}'
    + '.content img{display:block;width:100%;max-width:100%;height:auto;border-radius:10px;margin:0;}'
    + '.content .blog-inline-figure{margin:1.75rem 0;}'
    + '.content .blog-inline-figure figcaption{margin-top:0.5rem;font-size:0.9rem;font-style:italic;color:#6b7280;text-align:center;line-height:1.5;}'
    + stC;
  const html = '<!DOCTYPE html><html><head><meta charset="UTF-8"><title>' + title + '</title>' + styles + '</head><body><div class="wrap">' + hero + '<div class="content"><h1>' + title + '</h1>' + bodyHtml + '</div></div></body></html>';
  document.getElementById('blog-preview-frame').srcdoc = html;
  document.getElementById('blog-preview-modal').style.display = 'flex';
}

function blogClosePreview() {
  document.getElementById('blog-preview-modal').style.display = 'none';
}

function blogInsertInlineImage(url, alt) {
  if (!blogQuill || !url) return;
  const range = blogQuill.getSelection(true);
  const index = range ? range.index : blogQuill.getLength();
  blogQuill.insertEmbed(index, 'blog-image', { url, alt: alt || '' }, 'user');
  blogQuill.setSelection(index + 1);
}

function blogPromptInlineImageAlt(currentAlt = '') {
  const alt = prompt('Alt text / caption (shown below the image):', currentAlt);
  if (alt === null) return null;
  return alt.trim();
}

function blogApplyInlineImageAlt(targetNode, alt) {
  const figure = targetNode?.classList?.contains('blog-inline-figure')
    ? targetNode
    : targetNode?.closest?.('.blog-inline-figure');
  const img = figure
    ? figure.querySelector('img')
    : (targetNode?.tagName === 'IMG' ? targetNode : null);
  if (!img) return;

  img.setAttribute('alt', alt);
  if (figure) {
    let caption = figure.querySelector('figcaption');
    if (alt) {
      if (!caption) {
        caption = document.createElement('figcaption');
        figure.appendChild(caption);
      }
      caption.textContent = alt;
    } else if (caption) {
      caption.remove();
    }
  }
}

function blogHandleInlineImageClick(event) {
  if (!blogQuill) return;
  const figure = event.target.closest('.blog-inline-figure');
  const img = figure
    ? figure.querySelector('img')
    : (event.target.tagName === 'IMG' ? event.target : null);
  if (!img) return;

  event.preventDefault();
  event.stopPropagation();

  const currentAlt = img.getAttribute('alt') || '';
  const newAlt = blogPromptInlineImageAlt(currentAlt);
  if (newAlt === null || newAlt === currentAlt) return;

  blogApplyInlineImageAlt(figure || img, newAlt);
}

function blogInsertImageUrl() {
  if (!blogQuill) return;
  const url = prompt('Image URL');
  if (!url) return;
  const alt = blogPromptInlineImageAlt();
  if (alt === null) return;
  blogInsertInlineImage(url.trim(), alt);
}

function blogInsertImageUpload() {
  if (!blogQuill) return;
  const input = document.getElementById('blog-inline-image-upload');
  if (!input) return;
  input.value = '';
  input.click();
}

document.getElementById('blog-title')?.addEventListener('input', (e) => {
  const slugField = document.getElementById('blog-slug');
  if (!slugField || slugField.dataset.manual === '1') return;
  slugField.value = blogSlugify(e.target.value);
});

document.getElementById('blog-slug')?.addEventListener('input', () => {
  document.getElementById('blog-slug').dataset.manual = '1';
});

['tags', 'categories', 'series', 'authors'].forEach((field) => {
  const input = document.getElementById(blogChipConfig[field].inputId);
  if (!input) return;
  input.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      blogAddChip(field);
    }
  });
});

document.getElementById('blog-card-upload')?.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  showCropModal(file, (url) => {
    blogApplyCardImage(url);
  }, 400 / 238, 'blog-card');
  e.target.value = '';
});

document.getElementById('blog-cover-upload')?.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  showCropModal(file, (url) => {
    blogApplyCoverImage(url);
  }, 885 / 300, 'blog-cover');
  e.target.value = '';
});

document.getElementById('blog-author-avatar-upload')?.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  showCropModal(file, (url) => {
    document.getElementById('blog-author-admin-image').value = url;
    blogRenderAuthorAdminPreview(url);
  }, 1, 'blog-author');
  e.target.value = '';
});

document.getElementById('blog-author-admin-name')?.addEventListener('input', (e) => {
  const slugField = document.getElementById('blog-author-admin-slug');
  if (!slugField || slugField.readOnly || slugField.dataset.manual === '1') return;
  slugField.value = blogSlugify(e.target.value);
});

document.getElementById('blog-author-admin-slug')?.addEventListener('input', () => {
  const slugField = document.getElementById('blog-author-admin-slug');
  if (slugField && !slugField.readOnly) slugField.dataset.manual = '1';
});

document.getElementById('blog-inline-image-upload')?.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  showCropModal(file, (url) => {
    if (!blogQuill) return;
    const alt = blogPromptInlineImageAlt();
    if (alt === null) return;
    blogInsertInlineImage(url, alt);
  }, 960 / 540, 'blog-inline');
  e.target.value = '';
});

// Initialize
checkAuth();

</script>
