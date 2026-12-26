/**
 * BuyNex BD — Shop Catalog Controller (v10)
 * Supports URL params (?q=, ?category=, ?sale=1, ?wholesale=1), keyword search,
 * category filter, ৳ price range, stock/sale/wholesale filters,
 * dedicated New & Used Laptops/Phones spec filters (Condition, RAM, Storage, Processor),
 * and smart Laptops & Phones direct sourcing card.
 */

import { initSiteLayout } from '../components/layout-init.js?v=10';
import { bindProductCardActions, renderProductCard } from '../components/product-card.js?v=10';
import { getCategories, getProducts } from '../core/data-loader.js?v=10';
import { escapeHtml, getDiscountPercent, getEffectiveRetailPrice } from '../core/formatters.js?v=10';
import { dispatchViaWhatsApp, formatInquiryMessage } from '../core/whatsapp.js?v=10';

const state = {
  query: '',
  category: 'all',
  minPrice: '',
  maxPrice: '',
  inStockOnly: false,
  onSaleOnly: false,
  wholesaleOnly: false,
  condition: '',
  ram: '',
  storage: '',
  processor: '',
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
  state.condition = (params.get('condition') || '').trim();
}

function getSpecValue(product, key) {
  if (product[key]) return String(product[key]).trim();
  const specs = Array.isArray(product.specs) ? product.specs : [];
  const hit = specs.find((s) => String(s?.label || '').toLowerCase().includes(key));
  return hit ? String(hit.value || '').trim() : '';
}

function populateTechSpecSelects() {
  const fill = (id, values, defaultLabel) => {
    const el = document.getElementById(id);
    if (!el) return;
    const uniq = Array.from(new Set(values.filter(Boolean))).sort();
    el.innerHTML = `<option value="">${escapeHtml(defaultLabel)}</option>` +
      uniq.map((v) => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join('');
  };

  const baseConditions = ['Brand New', 'Grade A+', 'Mint', 'Boxed', 'Used'];
  const prodConditions = allProducts.map((p) => p.condition).filter(Boolean);
  fill('filter-condition', [...baseConditions, ...prodConditions], 'All Conditions');

  const baseRams = ['4GB', '8GB', '12GB', '16GB', '32GB'];
  fill('filter-ram', [...baseRams, ...allProducts.map((p) => getSpecValue(p, 'ram'))], 'Any RAM');

  const baseStorages = ['128GB', '256GB', '512GB', '1TB'];
  fill('filter-storage', [...baseStorages, ...allProducts.map((p) => getSpecValue(p, 'storage'))], 'Any Storage');

  const baseCpus = ['Intel Core i5', 'Intel Core i7', 'AMD Ryzen 5', 'Apple M1', 'Apple M2', 'Snapdragon'];
  fill('filter-processor', [...baseCpus, ...allProducts.map((p) => getSpecValue(p, 'processor'))], 'Any Processor');
}

function syncTechFilterVisibility() {
  const box = document.getElementById('tech-spec-filters-group');
  if (!box) return;
  const hasTechProducts = allProducts.some((p) => p.category === 'laptops-phones' || p.condition || p.ram);
  const show = state.category === 'laptops-phones' || hasTechProducts || Boolean(state.condition || state.ram || state.storage || state.processor);
  box.classList.toggle('is-hidden', !show);
}

function syncInputsFromState() {
  const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
  const setChk = (id, v) => { const el = document.getElementById(id); if (el) el.checked = v; };

  setVal('shop-search-input', state.query);
  setVal('price-min-input', state.minPrice);
  setVal('price-max-input', state.maxPrice);
  setChk('filter-in-stock', state.inStockOnly);
  setChk('filter-on-sale', state.onSaleOnly);
  setChk('filter-wholesale', state.wholesaleOnly);
  setVal('filter-condition', state.condition);
  setVal('filter-ram', state.ram);
  setVal('filter-storage', state.storage);
  setVal('filter-processor', state.processor);
  setVal('shop-sort-select', state.sort);

  const radio = document.querySelector(`input[name="category-filter"][value="${CSS.escape(state.category)}"]`);
  if (radio) {
    radio.checked = true;
  } else {
    const allRadio = document.querySelector('input[name="category-filter"][value="all"]');
    if (allRadio) allRadio.checked = true;
    state.category = 'all';
  }
  syncTechFilterVisibility();
}

function renderCategoryFilters() {
  const listEl = document.getElementById('filter-categories-list');
  if (!listEl) return;

  const options = [{ slug: 'all', name: 'All Categories' }, ...allCategories];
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
      syncTechFilterVisibility();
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
        product.name, product.sku, product.category,
        product.condition, product.ram, product.storage, product.processor,
        product.short_description, product.description
      ].filter(Boolean).join(' ').toLowerCase();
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

    if (state.inStockOnly && product.stock_status !== 'in_stock' && product.stock_status !== 'low_stock') return false;
    if (state.onSaleOnly && !product.is_flash_sale && getDiscountPercent(product) <= 0) return false;
    if (state.wholesaleOnly && !product.wholesale_available) return false;

    if (state.condition && String(product.condition || '').toLowerCase() !== state.condition.toLowerCase()) return false;
    if (state.ram && !getSpecValue(product, 'ram').toLowerCase().includes(state.ram.toLowerCase())) return false;
    if (state.storage && !getSpecValue(product, 'storage').toLowerCase().includes(state.storage.toLowerCase())) return false;
    if (state.processor && !getSpecValue(product, 'processor').toLowerCase().includes(state.processor.toLowerCase())) return false;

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
  if (state.query) chips.push({ key: 'query', label: `Search: "${state.query}"` });
  if (state.category !== 'all') chips.push({ key: 'category', label: `Category: ${categoryMap.get(state.category) || state.category}` });
  if (state.minPrice !== '') chips.push({ key: 'minPrice', label: `Min: ${currencySymbol}${state.minPrice}` });
  if (state.maxPrice !== '') chips.push({ key: 'maxPrice', label: `Max: ${currencySymbol}${state.maxPrice}` });
  if (state.inStockOnly) chips.push({ key: 'inStockOnly', label: 'In Stock Only' });
  if (state.onSaleOnly) chips.push({ key: 'onSaleOnly', label: 'On Sale / Flash Sale' });
  if (state.wholesaleOnly) chips.push({ key: 'wholesaleOnly', label: 'Wholesale / MOQ' });
  if (state.condition) chips.push({ key: 'condition', label: `Condition: ${state.condition}` });
  if (state.ram) chips.push({ key: 'ram', label: `RAM: ${state.ram}` });
  if (state.storage) chips.push({ key: 'storage', label: `Storage: ${state.storage}` });
  if (state.processor) chips.push({ key: 'processor', label: `CPU: ${state.processor}` });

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
  Object.assign(state, {
    query: '', category: 'all', minPrice: '', maxPrice: '',
    inStockOnly: false, onSaleOnly: false, wholesaleOnly: false,
    condition: '', ram: '', storage: '', processor: '', sort: 'featured'
  });
  syncInputsFromState();
  applyFiltersAndRender();
}

function renderLaptopsPhonesEmptyState(container) {
  container.innerHTML = `
    <div class="empty-state tech-sourcing-card">
      <div class="tech-grade-pills">
        <span class="badge badge-teal">Brand New</span>
        <span class="badge badge-aqua">Grade A+ Pre-Owned</span>
        <span class="badge badge-orange">Mint &amp; Boxed Units</span>
        <span class="badge badge-teal">Battery &amp; Hardware Checked</span>
      </div>
      <h2 class="empty-state-title">New &amp; Used Laptops &amp; Phones — Direct Sourcing Available</h2>
      <p class="empty-state-text">
        Our online stock list for Laptops &amp; Phones is updated continuously. Tell us your preferred model, RAM/Storage, or budget (New or Grade A+ Used) on WhatsApp and we will share live stock photos, battery health, warranty terms, and today's BDT price.
      </p>
      <div style="display:flex; flex-wrap:wrap; justify-content:center; gap: var(--space-3);">
        <button type="button" class="btn btn-whatsapp btn-lg" id="tech-whatsapp-btn">Ask for Live Laptop / Phone Stock on WhatsApp</button>
        <a href="custom-import.html" class="btn btn-accent">Custom Import Specific Model</a>
        <button type="button" class="btn btn-outline" id="empty-reset-btn">Browse All Products</button>
      </div>
    </div>
  `;
  document.getElementById('empty-reset-btn')?.addEventListener('click', resetAllFilters);
  document.getElementById('tech-whatsapp-btn')?.addEventListener('click', (e) => {
    const msg = formatInquiryMessage('New / Used Laptop & Phone Stock Inquiry', [
      { label: 'Category', value: 'Laptops & Phones (New & Used)' },
      { label: 'Preferred Condition', value: state.condition || 'Any (New or Grade A+ Used)' },
      { label: 'RAM / Storage / CPU', value: [state.ram, state.storage, state.processor].filter(Boolean).join(' / ') || 'Flexible' },
      { label: 'Request', value: 'Please share available models, battery health, warranty details, and pricing in BDT.' }
    ]);
    dispatchViaWhatsApp({ title: 'Ask About Laptop & Phone Stock', message: msg, triggerEl: e.currentTarget });
  });
}

function applyFiltersAndRender() {
  const container = document.getElementById('shop-products-container');
  const countEl = document.getElementById('shop-result-count');
  const mobileCountEl = document.getElementById('mobile-result-count');
  if (!container) return;

  renderActiveFilterChips();

  const results = filterAndSortProducts();
  const countText = `Showing ${results.length} of ${allProducts.length} product${allProducts.length === 1 ? '' : 's'}`;
  if (countEl) countEl.textContent = countText;
  if (mobileCountEl) mobileCountEl.textContent = `${results.length} result${results.length === 1 ? '' : 's'}`;

  if (results.length === 0) {
    if (state.category === 'laptops-phones') {
      renderLaptopsPhonesEmptyState(container);
      return;
    }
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
  grid.innerHTML = results.map((product) =>
    renderProductCard(product, {
      currencySymbol,
      categoryName: categoryMap.get(product.category) || ''
    })
  ).join('');

  container.innerHTML = '';
  container.appendChild(grid);
  bindProductCardActions(grid);
}

function bindFilterControls() {
  const on = (id, ev, fn) => document.getElementById(id)?.addEventListener(ev, fn);
  let debounce = null;
  on('shop-search-input', 'input', (e) => {
    window.clearTimeout(debounce);
    debounce = window.setTimeout(() => { state.query = e.target.value.trim(); applyFiltersAndRender(); }, 150);
  });
  on('price-min-input', 'input', (e) => { state.minPrice = e.target.value.trim(); applyFiltersAndRender(); });
  on('price-max-input', 'input', (e) => { state.maxPrice = e.target.value.trim(); applyFiltersAndRender(); });
  on('filter-in-stock', 'change', (e) => { state.inStockOnly = e.target.checked; applyFiltersAndRender(); });
  on('filter-on-sale', 'change', (e) => { state.onSaleOnly = e.target.checked; applyFiltersAndRender(); });
  on('filter-wholesale', 'change', (e) => { state.wholesaleOnly = e.target.checked; applyFiltersAndRender(); });
  on('filter-condition', 'change', (e) => { state.condition = e.target.value; applyFiltersAndRender(); });
  on('filter-ram', 'change', (e) => { state.ram = e.target.value; applyFiltersAndRender(); });
  on('filter-storage', 'change', (e) => { state.storage = e.target.value; applyFiltersAndRender(); });
  on('filter-processor', 'change', (e) => { state.processor = e.target.value; applyFiltersAndRender(); });
  on('shop-sort-select', 'change', (e) => { state.sort = e.target.value; applyFiltersAndRender(); });
  on('reset-filters-btn', 'click', resetAllFilters);

  const toggleBtn = document.getElementById('toggle-filters-btn');
  const panel = document.getElementById('shop-filters-panel');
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
    populateTechSpecSelects();
    syncInputsFromState();
    bindFilterControls();
    applyFiltersAndRender();
  } catch (err) {
    console.error('Shop page load error:', err);
    const container = document.getElementById('shop-products-container');
    if (container) {
      container.innerHTML = `<div class="notice-box notice-danger">Unable to load the product catalog. Please refresh the page.</div>`;
    }
  }
}

initShopPage();
