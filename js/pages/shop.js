/**
 * BuyNex BD — Shop Catalog Controller
 * Supports URL query params (?q=, ?category=, ?sale=1, ?wholesale=1),
 * keyword search, category filter, ৳ price range, stock/wholesale filters, and sorting.
 */

import { initSiteLayout } from '../components/layout-init.js?v=6';
import { bindProductCardActions, renderProductCard } from '../components/product-card.js?v=6';
import { getCategories, getProducts } from '../core/data-loader.js?v=6';
import { escapeHtml, getDiscountPercent, getEffectiveRetailPrice } from '../core/formatters.js?v=6';

const state = {
  query: '',
  category: 'all',
  minPrice: '',
  maxPrice: '',
  inStockOnly: false,
  onSaleOnly: false,
  wholesaleOnly: false,
  sort: 'featured'
};

let allProducts = [];
let allCategories = [];
let categoryMap = new Map();
let currencySymbol = '৳';

function readUrlParams() {
  const params = new URLSearchParams(window.location.search);
  state.query = (params.get('q') || '').trim();
  state.category = (params.get('category') || 'all').trim();
  state.onSaleOnly = params.get('sale') === '1';
  state.wholesaleOnly = params.get('wholesale') === '1';
}

function syncInputsFromState() {
  const searchInput = document.getElementById('shop-search-input');
  const minInput = document.getElementById('price-min-input');
  const maxInput = document.getElementById('price-max-input');
  const inStockCheck = document.getElementById('filter-in-stock');
  const onSaleCheck = document.getElementById('filter-on-sale');
  const wholesaleCheck = document.getElementById('filter-wholesale');
  const sortSelect = document.getElementById('shop-sort-select');

  if (searchInput) searchInput.value = state.query;
  if (minInput) minInput.value = state.minPrice;
  if (maxInput) maxInput.value = state.maxPrice;
  if (inStockCheck) inStockCheck.checked = state.inStockOnly;
  if (onSaleCheck) onSaleCheck.checked = state.onSaleOnly;
  if (wholesaleCheck) wholesaleCheck.checked = state.wholesaleOnly;
  if (sortSelect) sortSelect.value = state.sort;

  const radio = document.querySelector(`input[name="category-filter"][value="${CSS.escape(state.category)}"]`);
  if (radio) {
    radio.checked = true;
  } else {
    const allRadio = document.querySelector('input[name="category-filter"][value="all"]');
    if (allRadio) allRadio.checked = true;
    state.category = 'all';
  }
}

function renderCategoryFilters() {
  const listEl = document.getElementById('filter-categories-list');
  if (!listEl) return;

  const options = [
    { slug: 'all', name: 'All Categories' },
    ...allCategories
  ];

  listEl.innerHTML = options.map((cat) => `
    <label class="filter-check-label">
      <input
        type="radio"
        name="category-filter"
        value="${escapeHtml(cat.slug)}"
        ${state.category === cat.slug ? 'checked' : ''}
      />
      <span>${escapeHtml(cat.name)}</span>
    </label>
  `).join('');

  listEl.querySelectorAll('input[name="category-filter"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      state.category = radio.value;
      applyFiltersAndRender();
    });
  });
}

function filterAndSortProducts() {
  const q = state.query.trim().toLowerCase();
  const min = state.minPrice !== '' ? Number(state.minPrice) : null;
  const max = state.maxPrice !== '' ? Number(state.maxPrice) : null;

  let filtered = allProducts.filter((product) => {
    if (q) {
      const haystack = [
        product.name,
        product.sku,
        product.category,
        product.short_description,
        product.description
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    if (state.category && state.category !== 'all') {
      if (state.category === 'wholesale-bulk') {
        if (!product.wholesale_available && product.category !== 'wholesale-bulk') return false;
      } else if (product.category !== state.category) {
        return false;
      }
    }

    const effectivePrice = getEffectiveRetailPrice(product);
    if (min !== null && Number.isFinite(min) && effectivePrice < min) return false;
    if (max !== null && Number.isFinite(max) && effectivePrice > max) return false;

    if (state.inStockOnly && product.stock_status !== 'in_stock' && product.stock_status !== 'low_stock') {
      return false;
    }

    if (state.onSaleOnly && !product.is_flash_sale && getDiscountPercent(product) <= 0) {
      return false;
    }

    if (state.wholesaleOnly && !product.wholesale_available) {
      return false;
    }

    return true;
  });

  if (state.sort === 'price-asc') {
    filtered = [...filtered].sort((a, b) => getEffectiveRetailPrice(a) - getEffectiveRetailPrice(b));
  } else if (state.sort === 'price-desc') {
    filtered = [...filtered].sort((a, b) => getEffectiveRetailPrice(b) - getEffectiveRetailPrice(a));
  } else if (state.sort === 'name-asc') {
    filtered = [...filtered].sort((a, b) => String(a.name).localeCompare(String(b.name)));
  }

  return filtered;
}

function renderActiveFilterChips() {
  const bar = document.getElementById('active-filters-bar');
  if (!bar) return;

  const chips = [];
  if (state.query) {
    chips.push({ key: 'query', label: `Search: "${state.query}"` });
  }
  if (state.category !== 'all') {
    chips.push({ key: 'category', label: `Category: ${categoryMap.get(state.category) || state.category}` });
  }
  if (state.minPrice !== '') {
    chips.push({ key: 'minPrice', label: `Min: ${currencySymbol}${state.minPrice}` });
  }
  if (state.maxPrice !== '') {
    chips.push({ key: 'maxPrice', label: `Max: ${currencySymbol}${state.maxPrice}` });
  }
  if (state.inStockOnly) {
    chips.push({ key: 'inStockOnly', label: 'In Stock Only' });
  }
  if (state.onSaleOnly) {
    chips.push({ key: 'onSaleOnly', label: 'On Sale / Flash Sale' });
  }
  if (state.wholesaleOnly) {
    chips.push({ key: 'wholesaleOnly', label: 'Wholesale / MOQ' });
  }

  if (chips.length === 0) {
    bar.innerHTML = '';
    bar.classList.add('is-hidden');
    return;
  }

  bar.classList.remove('is-hidden');
  bar.innerHTML = chips.map((chip) => `
    <span class="filter-chip">
      <span>${escapeHtml(chip.label)}</span>
      <button type="button" data-clear-chip="${escapeHtml(chip.key)}" aria-label="Remove ${escapeHtml(chip.label)} filter">&times;</button>
    </span>
  `).join('');

  bar.querySelectorAll('[data-clear-chip]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.clearChip;
      if (key === 'category') state.category = 'all';
      else if (key === 'inStockOnly' || key === 'onSaleOnly' || key === 'wholesaleOnly') state[key] = false;
      else state[key] = '';
      syncInputsFromState();
      applyFiltersAndRender();
    });
  });
}

function resetAllFilters() {
  state.query = '';
  state.category = 'all';
  state.minPrice = '';
  state.maxPrice = '';
  state.inStockOnly = false;
  state.onSaleOnly = false;
  state.wholesaleOnly = false;
  state.sort = 'featured';
  syncInputsFromState();
  applyFiltersAndRender();
}

function applyFiltersAndRender() {
  const container = document.getElementById('shop-products-container');
  const countEl = document.getElementById('shop-result-count');
  const mobileCountEl = document.getElementById('mobile-result-count');
  if (!container) return;

  renderActiveFilterChips();

  // Live products.json is empty — show professional empty-store state
  if (allProducts.length === 0) {
    const msg = '0 products published yet';
    if (countEl) countEl.textContent = msg;
    if (mobileCountEl) mobileCountEl.textContent = msg;

    container.innerHTML = `
      <div class="empty-state">
        <span class="badge badge-teal" style="margin-bottom: var(--space-3);">Storefront Preparing Live Stock</span>
        <h2 class="empty-state-title">No Live Retail Products Listed Yet</h2>
        <p class="empty-state-text">
          BuyNex BD is currently preparing its live online product catalog. Looking for a specific product or bulk supply? Request China-to-Bangladesh custom sourcing or send a wholesale inquiry today.
        </p>
        <div style="display:flex; flex-wrap:wrap; justify-content:center; gap: var(--space-3);">
          <a href="custom-import.html" class="btn btn-accent">Request Custom Import</a>
          <a href="wholesale.html" class="btn btn-primary">Wholesale Inquiry</a>
          <a href="contact.html" class="btn btn-outline">Contact Us</a>
        </div>
      </div>
    `;
    return;
  }

  const results = filterAndSortProducts();
  const countText = `Showing ${results.length} of ${allProducts.length} product${allProducts.length === 1 ? '' : 's'}`;
  if (countEl) countEl.textContent = countText;
  if (mobileCountEl) mobileCountEl.textContent = `${results.length} result${results.length === 1 ? '' : 's'}`;

  if (results.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <h2 class="empty-state-title">No Matching Products Found</h2>
        <p class="empty-state-text">
          Try clearing or adjusting your active filters. If you need a specific item sourced from China, submit a Custom Import request.
        </p>
        <div style="display:flex; flex-wrap:wrap; justify-content:center; gap: var(--space-3);">
          <button type="button" class="btn btn-primary" id="empty-reset-btn">Reset All Filters</button>
          <a href="custom-import.html" class="btn btn-outline">Request Custom Import</a>
        </div>
      </div>
    `;
    document.getElementById('empty-reset-btn')?.addEventListener('click', resetAllFilters);
    return;
  }

  const grid = document.createElement('div');
  grid.className = 'product-grid shop-results-grid';
  grid.innerHTML = results
    .map((product) =>
      renderProductCard(product, {
        currencySymbol,
        categoryName: categoryMap.get(product.category) || ''
      })
    )
    .join('');

  container.innerHTML = '';
  container.appendChild(grid);
  bindProductCardActions(grid);
}

function bindFilterControls() {
  const searchInput = document.getElementById('shop-search-input');
  const minInput = document.getElementById('price-min-input');
  const maxInput = document.getElementById('price-max-input');
  const inStockCheck = document.getElementById('filter-in-stock');
  const onSaleCheck = document.getElementById('filter-on-sale');
  const wholesaleCheck = document.getElementById('filter-wholesale');
  const sortSelect = document.getElementById('shop-sort-select');
  const resetBtn = document.getElementById('reset-filters-btn');
  const toggleBtn = document.getElementById('toggle-filters-btn');
  const panel = document.getElementById('shop-filters-panel');

  let debounce = null;
  searchInput?.addEventListener('input', () => {
    window.clearTimeout(debounce);
    debounce = window.setTimeout(() => {
      state.query = searchInput.value.trim();
      applyFiltersAndRender();
    }, 150);
  });

  minInput?.addEventListener('input', () => {
    state.minPrice = minInput.value.trim();
    applyFiltersAndRender();
  });

  maxInput?.addEventListener('input', () => {
    state.maxPrice = maxInput.value.trim();
    applyFiltersAndRender();
  });

  inStockCheck?.addEventListener('change', () => {
    state.inStockOnly = inStockCheck.checked;
    applyFiltersAndRender();
  });

  onSaleCheck?.addEventListener('change', () => {
    state.onSaleOnly = onSaleCheck.checked;
    applyFiltersAndRender();
  });

  wholesaleCheck?.addEventListener('change', () => {
    state.wholesaleOnly = wholesaleCheck.checked;
    applyFiltersAndRender();
  });

  sortSelect?.addEventListener('change', () => {
    state.sort = sortSelect.value;
    applyFiltersAndRender();
  });

  resetBtn?.addEventListener('click', resetAllFilters);

  toggleBtn?.addEventListener('click', () => {
    if (!panel) return;
    const isCollapsed = panel.classList.toggle('is-collapsed-mobile');
    toggleBtn.setAttribute('aria-expanded', String(!isCollapsed));
    toggleBtn.textContent = isCollapsed ? 'Show Filters' : 'Hide Filters';
  });
}

async function initShopPage() {
  const config = await initSiteLayout();
  currencySymbol = config?.brand?.currencySymbol || '৳';

  readUrlParams();

  try {
    const [categories, products] = await Promise.all([getCategories(), getProducts()]);
    allCategories = categories;
    allProducts = products;
    categoryMap = new Map(categories.map((c) => [c.slug, c.name]));

    renderCategoryFilters();
    syncInputsFromState();
    bindFilterControls();
    applyFiltersAndRender();
  } catch (err) {
    console.error('Shop page load error:', err);
    const container = document.getElementById('shop-products-container');
    if (container) {
      container.innerHTML = `
        <div class="notice-box notice-danger">
          Unable to load the product catalog. Ensure you are running the site from a local server or Cloudflare Pages.
        </div>
      `;
    }
  }
}

initShopPage();
