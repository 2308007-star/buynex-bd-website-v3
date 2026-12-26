/**
 * BuyNex BD — Wholesale & B2B Portal Controller
 * - Loads ONLY wholesale-eligible products from live data/products.json (never products.sample.json)
 * - Powers search, category, and stock filtering for the wholesale catalog
 * - Powers Bulk Order Cost Calculator using actual product MOQ & wholesale_tiers
 * - Validates and dispatches Wholesale Inquiry & Reseller Application forms via WhatsApp + Copy fallback
 * - Never stores customer personal information in localStorage or sessionStorage
 */

import { openCartDrawer, showToast } from '../components/cart-drawer.js?v=10';
import { initSiteLayout } from '../components/layout-init.js?v=10';
import { addToCart, MAX_CART_QUANTITY, parseValidQuantity } from '../core/cart.js?v=10';
import { getCategories, getDeliveryAreas, getProducts, resolveDeliveryZone } from '../core/data-loader.js?v=10';
import { attachLiveErrorClear, setFieldError, validateForm } from '../core/form-validator.js?v=10';
import {
  escapeHtml,
  formatCurrency,
  getEffectiveRetailPrice,
  getSafeImagePath,
  getStockBadgeInfo,
  resolveUnitPricing
} from '../core/formatters.js?v=10';
import { generateOrderId, submitToOrderWebhook } from '../core/orders.js?v=10';
import { dispatchViaWhatsApp, formatInquiryMessage } from '../core/whatsapp.js?v=10';

const MANUAL_DISTRICT_VALUE = '__manual__';

let wholesaleProducts = [];
let categoryMap = new Map();
let deliveryData = null;
let currencySymbol = '৳';

const filterState = {
  query: '',
  category: 'all',
  inStockOnly: false
};

function getSortedTiers(product) {
  if (!Array.isArray(product?.wholesale_tiers)) return [];
  return [...product.wholesale_tiers]
    .filter((t) => t && Number(t.min_qty) >= 1 && Number(t.unit_price) > 0)
    .sort((a, b) => Number(a.min_qty) - Number(b.min_qty));
}

function getEffectiveMoq(product) {
  const tiers = getSortedTiers(product);
  const declaredMoq = Number(product?.moq) || 1;
  const firstTierMin = tiers.length > 0 ? Number(tiers[0].min_qty) : 1;
  return Math.max(declaredMoq, firstTierMin, 1);
}

function populateDistrictSelect(selectEl) {
  if (!selectEl || !deliveryData) return;

  const districts = Array.isArray(deliveryData.districts) ? deliveryData.districts : [];
  const byDivision = new Map();
  districts.forEach((entry) => {
    const division = entry.division || 'Bangladesh';
    if (!byDivision.has(division)) byDivision.set(division, []);
    byDivision.get(division).push(entry);
  });

  const groups = [];
  for (const [division, list] of byDivision.entries()) {
    const options = list
      .map((d) => `<option value="${escapeHtml(d.name)}">${escapeHtml(d.name)}</option>`)
      .join('');
    groups.push(`<optgroup label="${escapeHtml(division)} Division">${options}</optgroup>`);
  }

  const manualOption = deliveryData.allowManualDistrictInput !== false
    ? `<option value="${MANUAL_DISTRICT_VALUE}">Other / Enter District Manually</option>`
    : '';

  selectEl.innerHTML = `
    <option value="">Select district...</option>
    ${groups.join('')}
    ${manualOption}
  `;
}

function bindManualDistrictToggle(selectId, manualWrapId) {
  const selectEl = document.getElementById(selectId);
  const wrapEl = document.getElementById(manualWrapId);
  if (!selectEl || !wrapEl) return;

  const sync = () => {
    wrapEl.classList.toggle('is-hidden', selectEl.value !== MANUAL_DISTRICT_VALUE);
  };
  selectEl.addEventListener('change', sync);
  sync();
}

function getDistrictValueAndZone(form) {
  const selectVal = form.elements.namedItem('districtSelect')?.value.trim() || '';
  const isManual = selectVal === MANUAL_DISTRICT_VALUE;
  const district = isManual
    ? (form.elements.namedItem('districtManual')?.value.trim() || '')
    : selectVal;
  const zone = district ? resolveDeliveryZone(deliveryData, district) : null;
  return { isManual, district, zone };
}

function renderCategoryFilterOptions(categories) {
  const selectEl = document.getElementById('ws-category-select');
  if (!selectEl) return;

  const opts = categories
    .map((cat) => `<option value="${escapeHtml(cat.slug)}">${escapeHtml(cat.name)}</option>`)
    .join('');

  selectEl.innerHTML = `<option value="all">All Categories</option>${opts}`;
}

function buildTierSummaryHtml(product) {
  const tiers = getSortedTiers(product);
  if (tiers.length === 0) {
    return '<div class="ws-tier-item"><span>Wholesale Pricing</span><strong>Quote on WhatsApp</strong></div>';
  }
  return tiers.map((tier) => {
    const label = tier.max_qty === null || tier.max_qty === undefined
      ? `${tier.min_qty}+ units`
      : `${tier.min_qty} – ${tier.max_qty} units`;
    return `
      <div class="ws-tier-item">
        <span>${escapeHtml(label)}</span>
        <strong>${formatCurrency(tier.unit_price, currencySymbol)} / unit</strong>
      </div>
    `;
  }).join('');
}

function renderWholesaleCatalog() {
  const container = document.getElementById('ws-catalog-container');
  const countEl = document.getElementById('ws-catalog-count');
  if (!container) return;

  if (wholesaleProducts.length === 0) {
    if (countEl) countEl.textContent = '0 wholesale-eligible products published yet';
    container.innerHTML = `
      <div class="empty-state">
        <span class="badge badge-teal" style="margin-bottom: var(--space-3);">Wholesale Catalog Updating</span>
        <h3 class="empty-state-title">No Live Wholesale Products Listed Yet</h3>
        <p class="empty-state-text">
          BuyNex BD is actively stocking live wholesale items. Send your required product list through our Wholesale Inquiry Form below or request direct China sourcing through Custom Import.
        </p>
        <div style="display:flex; flex-wrap:wrap; justify-content:center; gap: var(--space-3);">
          <a href="#wholesale-forms-section" class="btn btn-accent">Send Wholesale Inquiry</a>
          <a href="custom-import.html" class="btn btn-primary">China Custom Import</a>
        </div>
      </div>
    `;
    return;
  }

  const q = filterState.query.trim().toLowerCase();
  const filtered = wholesaleProducts.filter((product) => {
    if (q) {
      const hay = [product.name, product.sku, product.category, product.short_description]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }

    if (filterState.category !== 'all' && product.category !== filterState.category) {
      return false;
    }

    if (filterState.inStockOnly) {
      const stock = getStockBadgeInfo(product.stock_status);
      if (!stock.canOrder) return false;
    }

    return true;
  });

  if (countEl) {
    countEl.textContent = `Showing ${filtered.length} of ${wholesaleProducts.length} wholesale-eligible product${wholesaleProducts.length === 1 ? '' : 's'}`;
  }

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <h3 class="empty-state-title">No Matching Wholesale Products</h3>
        <p class="empty-state-text">Try clearing your search or filters, or submit a custom bulk inquiry below.</p>
        <button type="button" class="btn btn-primary btn-sm" id="ws-empty-reset-btn">Reset Filters</button>
      </div>
    `;
    document.getElementById('ws-empty-reset-btn')?.addEventListener('click', resetCatalogFilters);
    return;
  }

  const grid = document.createElement('div');
  grid.className = 'wholesale-catalog-grid';
  grid.innerHTML = filtered.map((product) => {
    const stock = getStockBadgeInfo(product.stock_status);
    const moq = getEffectiveMoq(product);
    const retailPrice = getEffectiveRetailPrice(product);
    const catName = categoryMap.get(product.category) || product.category || 'Wholesale';
    const thumb = escapeHtml(getSafeImagePath(product.images));
    const detailUrl = `product.html?slug=${encodeURIComponent(product.slug)}`;

    return `
      <article class="ws-product-card">
        <div class="ws-product-top">
          <a href="${detailUrl}">
            <img
              class="ws-product-thumb"
              src="${thumb}"
              alt="${escapeHtml(product.name)}"
              width="92"
              height="92"
              loading="lazy"
              onerror="this.onerror=null;this.src='assets/images/products/no-image.svg';"
            />
          </a>
          <div>
            <div class="ws-product-meta">
              <span class="badge badge-aqua">${escapeHtml(catName)}</span>
              <span class="badge ${stock.className}">${escapeHtml(stock.label)}</span>
              <span class="badge badge-teal">MOQ: ${moq}</span>
            </div>
            <h3 class="ws-product-title">
              <a href="${detailUrl}">${escapeHtml(product.name)}</a>
            </h3>
            <div class="ws-product-sku-price">
              SKU: <strong>${escapeHtml(product.sku || 'N/A')}</strong> &middot; Retail: <strong>${formatCurrency(retailPrice, currencySymbol)}</strong>
            </div>
          </div>
        </div>

        <div class="ws-product-body">
          <div class="ws-tier-list" aria-label="Wholesale price tiers">
            ${buildTierSummaryHtml(product)}
          </div>

          <div class="ws-card-actions">
            <button
              type="button"
              class="btn btn-primary btn-sm"
              data-add-quote-id="${escapeHtml(product.id)}"
              data-add-quote-moq="${moq}"
            >
              + Add to Quote List
            </button>
            <button
              type="button"
              class="btn btn-outline btn-sm"
              data-load-calc="${escapeHtml(product.id)}"
            >
              Bulk Calculator
            </button>
            <button
              type="button"
              class="btn ${stock.canOrder ? 'btn-accent' : 'btn-outline'} btn-sm"
              data-inquire-product="${escapeHtml(product.name)} (SKU: ${escapeHtml(product.sku || 'N/A')})"
              data-inquire-moq="${moq}"
            >
              ${stock.canOrder ? 'Inquire for Bulk' : 'Request Restock Quote'}
            </button>
          </div>
        </div>
      </article>
    `;
  }).join('');

  container.innerHTML = '';
  container.appendChild(grid);

  grid.querySelectorAll('[data-load-calc]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const productId = btn.dataset.loadCalc;
      const calcSelect = document.getElementById('calc-product-select');
      if (calcSelect) {
        calcSelect.value = productId;
        calcSelect.dispatchEvent(new Event('change'));
      }
      document.getElementById('bulk-calculator-section')?.scrollIntoView({ behavior: 'smooth' });
    });
  });

  grid.querySelectorAll('[data-inquire-product]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const prodText = btn.dataset.inquireProduct || '';
      const moqVal = btn.dataset.inquireMoq || '';
      const field = document.getElementById('ws-interested-products');
      const qtyField = document.getElementById('ws-est-qty');
      if (field) field.value = prodText;
      if (qtyField && moqVal) qtyField.value = moqVal;
      document.getElementById('wholesale-forms-section')?.scrollIntoView({ behavior: 'smooth' });
      field?.focus();
    });
  });
}

function resetCatalogFilters() {
  filterState.query = '';
  filterState.category = 'all';
  filterState.inStockOnly = false;
  const searchEl = document.getElementById('ws-search-input');
  const catEl = document.getElementById('ws-category-select');
  const stockEl = document.getElementById('ws-instock-only');
  if (searchEl) searchEl.value = '';
  if (catEl) catEl.value = 'all';
  if (stockEl) stockEl.checked = false;
  renderWholesaleCatalog();
}

function renderBulkCalculator() {
  const root = document.getElementById('ws-calculator-root');
  if (!root) return;

  if (wholesaleProducts.length === 0) {
    root.innerHTML = `
      <div class="empty-state" style="border: 0; padding: var(--space-6);">
        <h3 class="empty-state-title">Bulk Calculator Ready for Live Wholesale Stock</h3>
        <p class="empty-state-text">
          Once wholesale products with MOQ tiers are published in <code>data/products.json</code>, you can select any product here to compute exact unit prices and bulk order totals. Need a quote today? Use the Wholesale Inquiry Form below.
        </p>
        <a href="#wholesale-forms-section" class="btn btn-primary btn-sm">Go to Wholesale Inquiry Form</a>
      </div>
    `;
    return;
  }

  const optionsHtml = wholesaleProducts.map((p) => {
    const stock = getStockBadgeInfo(p.stock_status);
    const statusSuffix = stock.canOrder ? '' : ' [Out of Stock]';
    return `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)} (${escapeHtml(p.sku || 'N/A')}) — MOQ ${getEffectiveMoq(p)}${statusSuffix}</option>`;
  }).join('');

  const initialProduct = wholesaleProducts[0];
  const initialMoq = getEffectiveMoq(initialProduct);

  root.innerHTML = `
    <div class="calculator-grid">
      <div>
        <div class="form-group">
          <label for="calc-product-select" class="form-label">Select Wholesale Product</label>
          <select id="calc-product-select" class="form-control">
            ${optionsHtml}
          </select>
        </div>

        <div class="form-group">
          <label for="calc-variant-select" class="form-label">Variant</label>
          <select id="calc-variant-select" class="form-control"></select>
        </div>

        <div class="form-group">
          <label for="calc-qty-input" class="form-label">Order Quantity</label>
          <div style="display:flex; gap: var(--space-2); align-items:center;">
            <input
              id="calc-qty-input"
              type="number"
              min="1"
              max="${MAX_CART_QUANTITY}"
              step="1"
              inputmode="numeric"
              value="${initialMoq}"
              class="form-control"
              aria-describedby="calc-qty-error"
            />
            <button type="button" id="calc-set-moq-btn" class="btn btn-outline btn-sm" style="white-space:nowrap;">
              Set MOQ (${initialMoq})
            </button>
          </div>
          <span id="calc-qty-error" class="form-error" role="alert"></span>
        </div>

        <div id="calc-tiers-table-wrap"></div>
      </div>

      <div class="calc-result-box">
        <div id="calc-status-banner" class="is-hidden" style="margin-bottom: var(--space-3);"></div>
        <h3 style="margin-bottom: var(--space-4);">Calculated Bulk Summary</h3>
        <div class="calc-result-rows">
          <div class="calc-result-row">
            <span>Selected Product</span>
            <strong id="calc-out-name">-</strong>
          </div>
          <div class="calc-result-row">
            <span>SKU &amp; Stock Status</span>
            <span id="calc-out-sku">-</span>
          </div>
          <div class="calc-result-row">
            <span>Minimum Order Quantity (MOQ)</span>
            <strong id="calc-out-moq">-</strong>
          </div>
          <div class="calc-result-row">
            <span>Retail Unit Price</span>
            <span id="calc-out-retail">-</span>
          </div>
          <div class="calc-result-row">
            <span>Applicable Unit Price</span>
            <strong id="calc-out-unit">-</strong>
          </div>
          <div class="calc-result-row calc-result-total">
            <span>Estimated Order Total</span>
            <span id="calc-out-total">-</span>
          </div>
        </div>
        <p id="calc-out-savings" class="form-hint" style="margin-bottom: 0;"></p>

        <div class="calc-actions">
          <button type="button" id="calc-add-cart-btn" class="btn btn-accent">
            Add Bulk Qty to Cart
          </button>
          <button type="button" id="calc-whatsapp-btn" class="btn btn-whatsapp">
            Send Bulk Quote via WhatsApp
          </button>
        </div>
      </div>
    </div>
  `;

  const productSelect = document.getElementById('calc-product-select');
  const variantSelect = document.getElementById('calc-variant-select');
  const qtyInput = document.getElementById('calc-qty-input');
  const setMoqBtn = document.getElementById('calc-set-moq-btn');
  const qtyErrorEl = document.getElementById('calc-qty-error');
  const tiersWrap = document.getElementById('calc-tiers-table-wrap');
  const statusBanner = document.getElementById('calc-status-banner');
  const addCartBtn = document.getElementById('calc-add-cart-btn');
  const waBtn = document.getElementById('calc-whatsapp-btn');

  const getCurrentProduct = () =>
    wholesaleProducts.find((p) => p.id === productSelect.value) || wholesaleProducts[0];

  const populateVariants = (product) => {
    const variants = Array.isArray(product.variants) && product.variants.length > 0
      ? product.variants
      : ['Default'];
    variantSelect.innerHTML = variants
      .map((v) => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`)
      .join('');
  };

  const updateCalculation = () => {
    const product = getCurrentProduct();
    const stock = getStockBadgeInfo(product.stock_status);
    const moq = getEffectiveMoq(product);
    const tiers = getSortedTiers(product);
    const retailUnit = getEffectiveRetailPrice(product);
    const parsedQty = parseValidQuantity(qtyInput.value);

    setMoqBtn.textContent = `Set MOQ (${moq})`;

    // Render tiers table
    if (tiers.length > 0) {
      tiersWrap.innerHTML = `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Quantity Tier</th>
                <th>Wholesale Unit Price</th>
              </tr>
            </thead>
            <tbody>
              ${tiers.map((t) => {
                const min = Number(t.min_qty);
                const max = t.max_qty === null || t.max_qty === undefined ? Infinity : Number(t.max_qty);
                const isActive = parsedQty !== null && parsedQty >= min && parsedQty <= max;
                const label = max === Infinity ? `${min}+ units` : `${min} – ${max} units`;
                return `
                  <tr class="${isActive ? 'calc-tier-active' : ''}">
                    <td>${escapeHtml(label)}</td>
                    <td><strong>${formatCurrency(t.unit_price, currencySymbol)}</strong> / unit</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `;
    } else {
      tiersWrap.innerHTML = `
        <div class="notice-box notice-info">
          Wholesale tiers for this item are quoted directly via WhatsApp (MOQ: ${moq} units).
        </div>
      `;
    }

    document.getElementById('calc-out-name').textContent = product.name;
    document.getElementById('calc-out-sku').innerHTML = `${escapeHtml(product.sku || 'N/A')} &middot; <span class="badge ${stock.className}">${escapeHtml(stock.label)}</span>`;
    document.getElementById('calc-out-moq').textContent = `${moq} units`;
    document.getElementById('calc-out-retail').textContent = `${formatCurrency(retailUnit, currencySymbol)} / unit`;

    // Validate quantity
    if (parsedQty === null) {
      qtyInput.setAttribute('aria-invalid', 'true');
      qtyErrorEl.textContent = `Enter a valid whole number between 1 and ${MAX_CART_QUANTITY}.`;
      document.getElementById('calc-out-unit').textContent = '-';
      document.getElementById('calc-out-total').textContent = '-';
      document.getElementById('calc-out-savings').textContent = '';
      addCartBtn.disabled = true;
      waBtn.disabled = true;
      return;
    }

    qtyInput.removeAttribute('aria-invalid');
    qtyErrorEl.textContent = '';

    const meetsMoq = parsedQty >= moq;
    const pricing = resolveUnitPricing(product, parsedQty);
    const total = pricing.unitPrice * parsedQty;

    // Status banners for Out-of-Stock or Below MOQ
    if (!stock.canOrder) {
      statusBanner.className = 'notice-box notice-danger';
      statusBanner.innerHTML = '<strong>Currently Out of Stock:</strong> Immediate cart checkout is disabled. You can still send a WhatsApp inquiry to request restock availability and bulk lead time.';
    } else if (!meetsMoq) {
      statusBanner.className = 'notice-box notice-warning';
      statusBanner.innerHTML = `<strong>Below MOQ (${moq} units):</strong> Wholesale pricing starts at ${moq} units. Increase quantity to ${moq}+ to unlock tiered wholesale rates.`;
    } else if (pricing.isWholesaleApplied) {
      statusBanner.className = 'notice-box notice-info';
      statusBanner.innerHTML = '<strong>Wholesale Tier Active:</strong> Your quantity meets MOQ and qualifies for tiered bulk pricing.';
    } else if (meetsMoq && tiers.length === 0) {
      statusBanner.className = 'notice-box notice-info';
      statusBanner.innerHTML = `<strong>MOQ Met (${moq}+ pieces):</strong> Wholesale price for this product is quoted directly on WhatsApp. Click <strong>Send Bulk Quote via WhatsApp</strong> below for your custom bulk rate.`;
    } else {
      statusBanner.className = 'is-hidden';
      statusBanner.innerHTML = '';
    }

    const tierTag = pricing.isWholesaleApplied ? ' (Wholesale Tier)' : ' (Retail Rate)';
    document.getElementById('calc-out-unit').textContent = `${formatCurrency(pricing.unitPrice, currencySymbol)} / unit${tierTag}`;
    document.getElementById('calc-out-total').textContent = `${formatCurrency(total, currencySymbol)} (+ delivery)`;

    const savingsEl = document.getElementById('calc-out-savings');
    if (pricing.isWholesaleApplied && retailUnit > pricing.unitPrice) {
      const savedTotal = (retailUnit - pricing.unitPrice) * parsedQty;
      savingsEl.textContent = `Bulk savings compared to retail unit price: ${formatCurrency(savedTotal, currencySymbol)} across ${parsedQty} units.`;
    } else {
      savingsEl.textContent = 'Final bulk stock availability and delivery charges are confirmed via WhatsApp.';
    }

    addCartBtn.disabled = !stock.canOrder;
    addCartBtn.textContent = stock.canOrder
      ? (meetsMoq ? `Add ${parsedQty} Units to Cart` : `Add ${parsedQty} Unit${parsedQty === 1 ? '' : 's'} (Retail) to Cart`)
      : 'Out of Stock';
    waBtn.disabled = false;
  };

  productSelect.addEventListener('change', () => {
    const product = getCurrentProduct();
    populateVariants(product);
    qtyInput.value = String(getEffectiveMoq(product));
    updateCalculation();
  });

  qtyInput.addEventListener('input', updateCalculation);

  setMoqBtn.addEventListener('click', () => {
    const product = getCurrentProduct();
    qtyInput.value = String(getEffectiveMoq(product));
    updateCalculation();
  });

  addCartBtn.addEventListener('click', (event) => {
    const product = getCurrentProduct();
    const stock = getStockBadgeInfo(product.stock_status);
    if (!stock.canOrder) return;
    const qty = parseValidQuantity(qtyInput.value);
    if (qty === null) return;
    const variant = variantSelect.value || 'Default';
    addToCart(product.id, qty, variant);
    showToast(`Added ${qty} × "${product.name}" to cart`);
    openCartDrawer(event.currentTarget);
  });

  waBtn.addEventListener('click', (event) => {
    const product = getCurrentProduct();
    const stock = getStockBadgeInfo(product.stock_status);
    const qty = parseValidQuantity(qtyInput.value);
    if (qty === null) return;
    const moq = getEffectiveMoq(product);
    const pricing = resolveUnitPricing(product, qty);
    const total = pricing.unitPrice * qty;
    const variant = variantSelect.value || 'Default';

    const message = formatInquiryMessage('Wholesale Bulk Calculator Quote Request', [
      { label: 'Product', value: product.name },
      { label: 'SKU', value: product.sku || 'N/A' },
      { label: 'Stock Status Shown', value: stock.label },
      { label: 'Variant', value: variant },
      { label: 'Requested Quantity', value: `${qty} units (Product MOQ: ${moq})` },
      {
        label: 'Calculated Unit Price',
        value: `${formatCurrency(pricing.unitPrice, currencySymbol)}${pricing.isWholesaleApplied ? ' (Wholesale Tier)' : ' (Below MOQ / Retail Rate)'}`
      },
      { label: 'Estimated Subtotal', value: `${formatCurrency(total, currencySymbol)} (+ delivery charge)` },
      { label: 'Request', value: 'Please confirm bulk stock availability, final wholesale quotation, and Bangladesh delivery cost.' }
    ]);

    dispatchViaWhatsApp({
      title: 'Send Bulk Quote Request via WhatsApp',
      message,
      triggerEl: event.currentTarget
    });
  });

  populateVariants(initialProduct);
  updateCalculation();
}

async function copyMessageOrOpenModal(message, statusEl, modalTitle) {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function' && window.isSecureContext) {
      await navigator.clipboard.writeText(message);
      if (statusEl) {
        statusEl.textContent = 'Message copied to clipboard! Paste it into WhatsApp to send to BuyNex BD.';
      }
      showToast('Message copied to clipboard');
      return;
    }
  } catch {
    // Fallback to modal
  }

  await dispatchViaWhatsApp({ title: modalTitle, message });
}

function buildWholesaleInquiryMessage(form) {
  const { isManual, district, zone } = getDistrictValueAndZone(form);

  const rules = [
    { name: 'businessName', required: true, minLength: 2, label: 'Business / Shop Name' },
    { name: 'contactName', required: true, minLength: 2, label: "Contact Person's Name" },
    { name: 'phone', required: true, type: 'bd-phone', label: 'Phone Number' },
    { name: 'whatsapp', required: true, type: 'bd-phone', label: 'WhatsApp Number' },
    { name: 'districtSelect', required: true, label: 'District' },
    { name: 'businessType', required: true, label: 'Business Type' },
    { name: 'interestedProducts', required: true, minLength: 3, label: 'Interested Products' },
    { name: 'estimatedQty', required: true, type: 'integer', min: 1, label: 'Estimated Order Quantity' }
  ];

  if (isManual) {
    rules.push({ name: 'districtManual', required: true, minLength: 2, label: 'District / Area Name' });
  }

  if (!validateForm(form, rules)) return null;

  if (!district) {
    const field = isManual ? form.elements.namedItem('districtManual') : form.elements.namedItem('districtSelect');
    setFieldError(field, 'District is required.');
    field?.focus();
    return null;
  }

  return formatInquiryMessage('Wholesale Inquiry', [
    { label: 'Business / Shop Name', value: form.elements.namedItem('businessName').value },
    { label: 'Contact Person', value: form.elements.namedItem('contactName').value },
    { label: 'Phone Number', value: form.elements.namedItem('phone').value },
    { label: 'WhatsApp Number', value: form.elements.namedItem('whatsapp').value },
    { label: 'District', value: zone ? `${district} (${zone.label})` : district },
    { label: 'Business Type', value: form.elements.namedItem('businessType').value },
    { label: 'Interested Products', value: form.elements.namedItem('interestedProducts').value },
    { label: 'Estimated Order Quantity', value: `${form.elements.namedItem('estimatedQty').value} units` },
    { label: 'Additional Message', value: form.elements.namedItem('additionalMessage').value }
  ]);
}

function buildResellerApplicationMessage(form) {
  const { isManual, district, zone } = getDistrictValueAndZone(form);

  const rules = [
    { name: 'applicantName', required: true, minLength: 2, label: 'Applicant Name' },
    { name: 'phone', required: true, type: 'bd-phone', label: 'Phone Number' },
    { name: 'districtSelect', required: true, label: 'District' },
    { name: 'sellingPlatform', required: true, label: 'Selling Platform' },
    { name: 'productInterests', required: true, minLength: 3, label: 'Product Interests' },
    { name: 'monthlyQty', required: true, type: 'integer', min: 1, label: 'Estimated Monthly Purchase Quantity' }
  ];

  if (isManual) {
    rules.push({ name: 'districtManual', required: true, minLength: 2, label: 'District / Area Name' });
  }

  if (!validateForm(form, rules)) return null;

  if (!district) {
    const field = isManual ? form.elements.namedItem('districtManual') : form.elements.namedItem('districtSelect');
    setFieldError(field, 'District is required.');
    field?.focus();
    return null;
  }

  return formatInquiryMessage('Reseller Application', [
    { label: 'Applicant Name', value: form.elements.namedItem('applicantName').value },
    { label: 'Business / Page Name', value: form.elements.namedItem('businessName').value },
    { label: 'Phone / WhatsApp Number', value: form.elements.namedItem('phone').value },
    { label: 'District', value: zone ? `${district} (${zone.label})` : district },
    { label: 'Selling Platform', value: form.elements.namedItem('sellingPlatform').value },
    { label: 'Product Interests', value: form.elements.namedItem('productInterests').value },
    { label: 'Estimated Monthly Purchase Quantity', value: `${form.elements.namedItem('monthlyQty').value} units / month` },
    { label: 'Additional Information', value: form.elements.namedItem('additionalInfo').value }
  ]);
}

function bindPageEvents() {
  // Catalog filters
  const searchEl = document.getElementById('ws-search-input');
  const catEl = document.getElementById('ws-category-select');
  const stockEl = document.getElementById('ws-instock-only');
  const resetBtn = document.getElementById('ws-reset-filters');

  let debounce = null;
  searchEl?.addEventListener('input', () => {
    window.clearTimeout(debounce);
    debounce = window.setTimeout(() => {
      filterState.query = searchEl.value.trim();
      renderWholesaleCatalog();
    }, 150);
  });

  catEl?.addEventListener('change', () => {
    filterState.category = catEl.value;
    renderWholesaleCatalog();
  });

  stockEl?.addEventListener('change', () => {
    filterState.inStockOnly = stockEl.checked;
    renderWholesaleCatalog();
  });

  resetBtn?.addEventListener('click', resetCatalogFilters);

  // "Same as phone number" helper on Wholesale Inquiry Form
  const phoneEl = document.getElementById('ws-phone');
  const waEl = document.getElementById('ws-whatsapp');
  const sameCheck = document.getElementById('ws-same-phone');

  sameCheck?.addEventListener('change', () => {
    if (sameCheck.checked && phoneEl && waEl) {
      waEl.value = phoneEl.value;
      waEl.dispatchEvent(new Event('input', { bubbles: true }));
    }
  });

  phoneEl?.addEventListener('input', () => {
    if (sameCheck?.checked && waEl) {
      waEl.value = phoneEl.value;
    }
  });

  // Wholesale Inquiry Form
  const wsForm = document.getElementById('wholesale-inquiry-form');
  const wsCopyBtn = document.getElementById('ws-inquiry-copy-btn');
  const wsCopyStatus = document.getElementById('ws-inquiry-copy-status');

  attachLiveErrorClear(wsForm);

  wsForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const message = buildWholesaleInquiryMessage(wsForm);
    if (!message) return;
    await dispatchViaWhatsApp({
      title: 'Send Wholesale Inquiry via WhatsApp',
      message,
      triggerEl: document.getElementById('ws-inquiry-submit-btn')
    });
  });

  wsCopyBtn?.addEventListener('click', async () => {
    if (!wsForm) return;
    const message = buildWholesaleInquiryMessage(wsForm);
    if (!message) return;
    await copyMessageOrOpenModal(message, wsCopyStatus, 'Copy Wholesale Inquiry Message');
  });

  // Reseller Application Form
  const resellerForm = document.getElementById('reseller-application-form');
  const resellerCopyBtn = document.getElementById('reseller-copy-btn');
  const resellerCopyStatus = document.getElementById('reseller-copy-status');

  attachLiveErrorClear(resellerForm);

  resellerForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const message = buildResellerApplicationMessage(resellerForm);
    if (!message) return;
    await dispatchViaWhatsApp({
      title: 'Send Reseller Application via WhatsApp',
      message,
      triggerEl: document.getElementById('reseller-submit-btn')
    });
  });

  resellerCopyBtn?.addEventListener('click', async () => {
    if (!resellerForm) return;
    const message = buildResellerApplicationMessage(resellerForm);
    if (!message) return;
    await copyMessageOrOpenModal(message, resellerCopyStatus, 'Copy Reseller Application Message');
  });

  // Direct WhatsApp CTA buttons
  const openGeneralWholesaleChat = (event) => {
    const message = formatInquiryMessage('General Wholesale Inquiry', [
      { label: 'Inquiry Type', value: 'Wholesale / Bulk Supply' },
      { label: 'Message', value: 'Hello BuyNex BD, I would like to discuss wholesale products, MOQ, and bulk pricing.' }
    ]);
    dispatchViaWhatsApp({
      title: 'Chat with BuyNex BD Wholesale Team',
      message,
      triggerEl: event.currentTarget
    });
  };

  document.getElementById('hero-whatsapp-ws-btn')?.addEventListener('click', openGeneralWholesaleChat);
  document.getElementById('bottom-whatsapp-ws-btn')?.addEventListener('click', openGeneralWholesaleChat);
}


// --- v4 Wholesale Multi-Item Bulk Quote List Builder ---
const quoteList = new Map(); // productId -> { product, qty }

function renderQuoteBuilder() {
  const root = document.getElementById('ws-quote-builder-body');
  const badge = document.getElementById('ws-quote-count-badge');
  const sendBtn = document.getElementById('ws-quote-send-wa');
  const fillBtn = document.getElementById('ws-quote-fill-form');
  const clearBtn = document.getElementById('ws-quote-clear');
  if (!root) return;

  const entries = Array.from(quoteList.values());
  if (badge) badge.textContent = `${entries.length} item${entries.length === 1 ? '' : 's'}`;
  if (sendBtn) sendBtn.disabled = entries.length === 0;
  if (fillBtn) fillBtn.disabled = entries.length === 0;
  if (clearBtn) clearBtn.disabled = entries.length === 0;

  if (entries.length === 0) {
    root.innerHTML = `<p class="form-hint" style="margin:0;">Click <strong>"+ Add to Quote List"</strong> on any wholesale product above to build a multi-item bulk quotation request in one click.</p>`;
    return;
  }

  let totalUnits = 0;
  let estTotal = 0;
  let hasCustomTier = false;

  const rows = entries.map(({ product, qty }) => {
    totalUnits += qty;
    const tiers = getSortedTiers(product);
    let priceLabel = 'Custom MOQ Quote';
    if (tiers.length > 0) {
      const pr = resolveUnitPricing(product, qty);
      estTotal += pr.unitPrice * qty;
      priceLabel = `${formatCurrency(pr.unitPrice * qty, currencySymbol)} (${formatCurrency(pr.unitPrice, currencySymbol)}/u)`;
    } else {
      hasCustomTier = true;
    }

    return `
      <div class="ws-quote-row">
        <div>
          <strong>${escapeHtml(product.name)}</strong>
          <div class="ws-quote-sub">SKU: ${escapeHtml(product.sku || 'N/A')} &middot; MOQ: ${getEffectiveMoq(product)} &middot; ${escapeHtml(priceLabel)}</div>
        </div>
        <div class="ws-quote-controls">
          <input type="number" min="1" step="1" value="${qty}" class="form-control ws-quote-qty-input" data-quote-qty="${escapeHtml(product.id)}" aria-label="Quantity for ${escapeHtml(product.name)}" />
          <button type="button" class="cart-remove-btn" data-quote-remove="${escapeHtml(product.id)}">Remove</button>
        </div>
      </div>
    `;
  }).join('');

  root.innerHTML = `
    <div class="ws-quote-list-rows">${rows}</div>
    <div class="ws-quote-footer-summary">
      <span>Total Units: <strong>${totalUnits}</strong></span>
      <span>${hasCustomTier ? 'Custom bulk pricing confirmed on WhatsApp' : `Estimated Total: <strong>${formatCurrency(estTotal, currencySymbol)}</strong>`}</span>
    </div>
  `;

  root.querySelectorAll('[data-quote-qty]').forEach((inp) => {
    inp.addEventListener('change', () => {
      const item = quoteList.get(inp.dataset.quoteQty);
      if (!item) return;
      const val = parseValidQuantity(inp.value);
      if (val) { item.qty = val; renderQuoteBuilder(); }
    });
  });

  root.querySelectorAll('[data-quote-remove]').forEach((btn) => {
    btn.addEventListener('click', () => {
      quoteList.delete(btn.dataset.quoteRemove);
      renderQuoteBuilder();
    });
  });
}

function buildQuoteListSummaryText() {
  return Array.from(quoteList.values())
    .map(({ product, qty }, idx) => `${idx + 1}. ${product.name} (SKU: ${product.sku || 'N/A'}) — Qty: ${qty} pcs`)
    .join('\n');
}

function bindQuoteBuilderControls() {
  document.getElementById('ws-catalog-container')?.addEventListener('click', (e) => {
    const addBtn = e.target.closest('[data-add-quote-id]');
    if (!addBtn) return;
    const pid = addBtn.dataset.addQuoteId;
    const moq = Number(addBtn.dataset.addQuoteMoq) || 10;
    const prod = wholesaleProducts.find((p) => p.id === pid);
    if (!prod) return;
    if (quoteList.has(pid)) {
      quoteList.get(pid).qty += moq;
    } else {
      quoteList.set(pid, { product: prod, qty: moq });
    }
    renderQuoteBuilder();
    showToast(`Added "${prod.name}" (${moq} pcs) to Bulk Quote List`);
  });

  document.getElementById('ws-quote-clear')?.addEventListener('click', () => {
    quoteList.clear();
    renderQuoteBuilder();
    showToast('Wholesale Quote List cleared');
  });

  document.getElementById('ws-quote-fill-form')?.addEventListener('click', () => {
    const form = document.getElementById('wholesale-inquiry-form');
    if (!form || quoteList.size === 0) return;
    const totalQty = Array.from(quoteList.values()).reduce((s, e) => s + e.qty, 0);
    const prodField = form.elements.namedItem('interestedProducts');
    const qtyField = form.elements.namedItem('estimatedQty');
    if (prodField) prodField.value = buildQuoteListSummaryText();
    if (qtyField) qtyField.value = String(totalQty);
    document.getElementById('wholesale-forms-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    showToast('Bulk Quote List loaded into Wholesale Inquiry Form!');
  });

  document.getElementById('ws-quote-send-wa')?.addEventListener('click', (e) => {
    if (quoteList.size === 0) return;
    const totalQty = Array.from(quoteList.values()).reduce((s, x) => s + x.qty, 0);
    const listText = buildQuoteListSummaryText();
    const msg = formatInquiryMessage('Wholesale Multi-Item Bulk Quote Request', [
      { label: 'Selected Products', value: '\n' + listText },
      { label: 'Total Combined Units', value: `${totalQty} pcs` },
      { label: 'Note', value: 'Please share our best wholesale unit prices and delivery timeline.' }
    ]);
    submitToOrderWebhook({
      type: 'wholesale',
      quoteId: generateOrderId('WS'),
      customerName: 'Wholesale Quote List Visitor',
      phone: '',
      district: '',
      summary: listText,
      notes: `Total Units: ${totalQty}`
    }).catch(() => {});
    dispatchViaWhatsApp({ title: 'Send Bulk Quote List via WhatsApp', message: msg, triggerEl: e.currentTarget });
  });

  renderQuoteBuilder();
}

async function initWholesalePage() {
  const config = await initSiteLayout();
  currencySymbol = config?.brand?.currencySymbol || '৳';

  try {
    const [categories, products, areas] = await Promise.all([
      getCategories(),
      getProducts(),
      getDeliveryAreas()
    ]);

    deliveryData = areas;
    categoryMap = new Map(categories.map((c) => [c.slug, c.name]));

    // Strictly include ONLY products explicitly marked wholesale_available === true
    wholesaleProducts = products.filter((p) => p.wholesale_available === true);

    renderCategoryFilterOptions(categories);
    populateDistrictSelect(document.getElementById('ws-district-select'));
    populateDistrictSelect(document.getElementById('reseller-district-select'));
    bindManualDistrictToggle('ws-district-select', 'ws-manual-district-wrap');
    bindManualDistrictToggle('reseller-district-select', 'reseller-manual-district-wrap');

    renderWholesaleCatalog();
    renderBulkCalculator();
  } catch (err) {
    console.error('Wholesale page load error:', err);
    const container = document.getElementById('ws-catalog-container');
    if (container) {
      container.innerHTML = `
        <div class="notice-box notice-danger">
          Unable to load wholesale catalog data. Please refresh the page or ensure the site is served over HTTP/HTTPS.
        </div>
      `;
    }
  }

  bindPageEvents();
}

initWholesalePage().then(() => bindQuoteBuilderControls());
