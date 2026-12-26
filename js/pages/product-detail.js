/**
 * BuyNex BD — Product Details Page Controller
 * Loads live product by ?slug=, powers gallery switcher, variant selection,
 * quantity stepper with live wholesale MOQ tier preview, Add to Cart,
 * direct WhatsApp order request, accessible tabs, and related products.
 */

import { openCartDrawer, showToast } from '../components/cart-drawer.js?v=10';
import { initSiteLayout } from '../components/layout-init.js?v=10';
import { bindProductCardActions, renderProductCard } from '../components/product-card.js?v=10';
import { addToCart } from '../core/cart.js?v=10';
import { getCategories, getDeliveryAreas, getProductBySlug, getProducts } from '../core/data-loader.js?v=10';
import {
  escapeHtml,
  formatCurrency,
  getDiscountPercent,
  getEffectiveRetailPrice,
  getStockBadgeInfo,
  resolveUnitPricing
} from '../core/formatters.js?v=10';
import { trackAddToCart, trackViewContent } from '../core/analytics.js?v=10';
import { getCompareIds, toggleCompareProduct } from '../components/compare.js?v=10';
import { dispatchViaWhatsApp, formatInquiryMessage } from '../core/whatsapp.js?v=10';

function injectProductJsonLd(product, effectivePrice, categoryName) {
  const existing = document.getElementById('buynex-product-schema');
  if (existing) existing.remove();
  const base = 'https://www.buynex.bd';
  const imgs = (Array.isArray(product.images) && product.images.length ? product.images : ['assets/images/products/no-image.svg'])
    .map((src) => (/^https?:\/\//i.test(src) ? src : `${base}/${String(src).replace(/^\/+/, '')}`));
  const stock = getStockBadgeInfo(product.stock_status);
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    sku: product.sku || product.id,
    image: imgs,
    description: product.short_description || product.description || product.name,
    category: categoryName || product.category || 'Electronics',
    brand: { '@type': 'Brand', name: 'BuyNex BD' },
    offers: {
      '@type': 'Offer',
      url: `${base}/product.html?slug=${encodeURIComponent(product.slug)}`,
      priceCurrency: 'BDT',
      price: String(effectivePrice),
      availability: stock.canOrder ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      itemCondition: product.condition && !/new/i.test(product.condition)
        ? 'https://schema.org/UsedCondition'
        : 'https://schema.org/NewCondition',
      seller: { '@type': 'Organization', name: 'BuyNex BD' }
    }
  };
  const el = document.createElement('script');
  el.type = 'application/ld+json';
  el.id = 'buynex-product-schema';
  el.textContent = JSON.stringify(schema);
  document.head.appendChild(el);
}

function openImageLightbox(src, alt) {
  let lb = document.getElementById('pdp-lightbox');
  if (lb) lb.remove();
  lb = document.createElement('div');
  lb.id = 'pdp-lightbox';
  lb.className = 'modal-backdrop is-open';
  lb.innerHTML = `
    <div class="lightbox-dialog" role="dialog" aria-modal="true" aria-label="Zoomed product image">
      <button type="button" class="drawer-close lightbox-close" aria-label="Close image zoom">&times;</button>
      <img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" class="lightbox-img" />
    </div>
  `;
  document.body.appendChild(lb);
  const close = () => lb.remove();
  lb.querySelector('.lightbox-close')?.addEventListener('click', close);
  lb.addEventListener('click', (e) => { if (e.target === lb) close(); });
}

function renderNotFoundState(slug, hasAnyProducts) {
  const root = document.getElementById('product-detail-root');
  if (!root) return;

  const heading = hasAnyProducts
    ? 'Product Not Found'
    : 'Product Catalog Is Currently Empty';

  const message = hasAnyProducts
    ? `We could not find a live product matching "${escapeHtml(slug || 'this link')}". It may have been hidden or moved.`
    : 'No live retail products have been published yet. You can still contact BuyNex BD for wholesale supply or China custom product sourcing.';

  root.innerHTML = `
    <div class="empty-state">
      <h1 class="empty-state-title">${heading}</h1>
      <p class="empty-state-text">${message}</p>
      <div style="display:flex; flex-wrap:wrap; justify-content:center; gap: var(--space-3);">
        <a href="shop.html" class="btn btn-primary">Back to Shop</a>
        <a href="custom-import.html" class="btn btn-accent">Request Custom Import</a>
      </div>
    </div>
  `;
}

function renderDeliveryZonesList(deliveryData, symbol) {
  const zones = Array.isArray(deliveryData?.zones) ? deliveryData.zones : [];
  if (!zones.length) {
    return '<li>Bangladesh-wide delivery available. Delivery fee confirmed on WhatsApp.</li>';
  }
  return zones.map((zone) => {
    const hasFee = zone.charge !== null && zone.charge !== undefined && Number.isFinite(Number(zone.charge));
    const note = zone.estimatedNote && !String(zone.estimatedNote).startsWith('[EDIT:')
      ? ` (${zone.estimatedNote})`
      : '';
    const feeText = hasFee
      ? `${formatCurrency(zone.charge, symbol)}${note}`
      : 'Confirmed on WhatsApp';
    return `<li><strong>${escapeHtml(zone.label)}:</strong> ${escapeHtml(feeText)}</li>`;
  }).join('');
}

function buildWholesaleTiersTable(product, symbol) {
  if (!product.wholesale_available) {
    return '';
  }

  if (!Array.isArray(product.wholesale_tiers) || product.wholesale_tiers.length === 0) {
    const moqVal = Number(product.moq) || 1;
    return `
      <div class="wholesale-tiers-box">
        <div class="wholesale-tiers-header">
          <h2>Wholesale &amp; Bulk Orders</h2>
          <span class="badge badge-teal">MOQ: ${escapeHtml(moqVal)} pieces</span>
        </div>
        <div class="notice-box notice-info">
          <strong>Wholesale pricing available (Minimum ${escapeHtml(moqVal)} pieces):</strong> Contact BuyNex BD on WhatsApp for current bulk unit pricing, or submit a request via our <a href="wholesale.html">Wholesale Portal</a>.
        </div>
      </div>
    `;
  }

  const sortedTiers = [...product.wholesale_tiers].sort((a, b) => Number(a.min_qty) - Number(b.min_qty));
  const rowsHtml = sortedTiers.map((tier, idx) => {
    const rangeLabel = tier.max_qty === null || tier.max_qty === undefined
      ? `${tier.min_qty}+ units`
      : `${tier.min_qty} – ${tier.max_qty} units`;
    return `
      <tr data-tier-index="${idx}" data-min-qty="${Number(tier.min_qty)}" data-max-qty="${tier.max_qty === null || tier.max_qty === undefined ? '' : Number(tier.max_qty)}">
        <td>${escapeHtml(rangeLabel)}</td>
        <td><strong>${formatCurrency(tier.unit_price, symbol)}</strong> / unit</td>
        <td>
          <button type="button" class="btn btn-outline btn-sm" data-set-qty="${Number(tier.min_qty)}">
            Select ${Number(tier.min_qty)}
          </button>
        </td>
      </tr>
    `;
  }).join('');

  return `
    <div class="wholesale-tiers-box">
      <div class="wholesale-tiers-header">
        <h2>Wholesale &amp; Bulk Price Tiers</h2>
        <span class="badge badge-teal">MOQ: ${escapeHtml(product.moq || sortedTiers[0].min_qty)} units</span>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Quantity Tier</th>
              <th>Unit Price</th>
              <th>Quick Select</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      </div>
      <p class="form-hint" style="margin-top: var(--space-2); margin-bottom: 0;">
        Tiered wholesale pricing applies automatically when you reach the MOQ quantity. Need larger volume? Visit <a href="wholesale.html">Wholesale Inquiry</a>.
      </p>
    </div>
  `;
}

function buildSpecsTable(product) {
  const specs = Array.isArray(product.specs) && product.specs.length > 0
    ? product.specs
    : [{ label: 'SKU', value: product.sku || 'N/A' }];

  return `
    <div class="table-wrap">
      <table class="data-table">
        <tbody>
          ${specs.map((spec) => `
            <tr>
              <th scope="row" style="width: 34%;">${escapeHtml(spec.label)}</th>
              <td>${escapeHtml(spec.value)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function renderRelatedProducts(product, allProducts, categoryMap, symbol) {
  const section = document.getElementById('related-products-section');
  const grid = document.getElementById('related-products-grid');
  if (!section || !grid) return;

  const sameCategory = allProducts.filter((p) => p.id !== product.id && p.category === product.category);
  const others = allProducts.filter((p) => p.id !== product.id && p.category !== product.category);
  const related = [...sameCategory, ...others].slice(0, 4);

  if (related.length === 0) {
    section.classList.add('is-hidden');
    return;
  }

  grid.innerHTML = related
    .map((item) =>
      renderProductCard(item, {
        currencySymbol: symbol,
        categoryName: categoryMap.get(item.category) || ''
      })
    )
    .join('');

  bindProductCardActions(grid);
  section.classList.remove('is-hidden');
}

function renderProductDetail(product, { categoryMap, deliveryData, symbol }) {
  const root = document.getElementById('product-detail-root');
  const breadcrumb = document.getElementById('product-breadcrumb');
  if (!root) return;

  const categoryName = categoryMap.get(product.category) || product.category || 'Products';
  document.title = `${product.name} | BuyNex BD`;

  if (breadcrumb) {
    breadcrumb.innerHTML = `
      <a href="index.html">Home</a>
      <span aria-hidden="true">/</span>
      <a href="shop.html">Shop</a>
      <span aria-hidden="true">/</span>
      <a href="shop.html?category=${encodeURIComponent(product.category || '')}">${escapeHtml(categoryName)}</a>
      <span aria-hidden="true">/</span>
      <span aria-current="page">${escapeHtml(product.name)}</span>
    `;
  }

  const images = Array.isArray(product.images) && product.images.length > 0
    ? product.images.filter((img) => typeof img === 'string' && img.trim())
    : ['assets/images/products/no-image.svg'];

  const variants = Array.isArray(product.variants) && product.variants.length > 0
    ? product.variants
    : ['Default'];

  const stock = getStockBadgeInfo(product.stock_status);
  const retailEffective = getEffectiveRetailPrice(product);
  const discountPercent = getDiscountPercent(product);

  let selectedVariant = variants[0];
  let quantity = 1;

  const thumbsHtml = images.length > 1
    ? `<div class="gallery-thumbs" role="group" aria-label="Product gallery thumbnails">
        ${images.map((src, index) => `
          <button
            type="button"
            class="gallery-thumb-btn"
            data-thumb-src="${escapeHtml(src)}"
            aria-label="View product image ${index + 1}"
            aria-pressed="${index === 0 ? 'true' : 'false'}"
          >
            <img
              src="${escapeHtml(src)}"
              alt="${escapeHtml(product.name)} view ${index + 1}"
              width="80"
              height="80"
              loading="lazy"
              onerror="this.onerror=null;this.src='assets/images/products/no-image.svg';"
            />
          </button>
        `).join('')}
      </div>`
    : '';

  const variantButtonsHtml = variants.map((variant, idx) => `
    <button
      type="button"
      class="variant-btn"
      data-variant-value="${escapeHtml(variant)}"
      aria-pressed="${idx === 0 ? 'true' : 'false'}"
    >
      ${escapeHtml(variant)}
    </button>
  `).join('');

  root.innerHTML = `
    <div class="product-detail-grid">
      <!-- Image Gallery -->
      <div class="product-gallery">
        <div class="gallery-main-frame">
          <img
            id="gallery-main-img"
            class="gallery-main-img"
            src="${escapeHtml(images[0])}"
            alt="${escapeHtml(product.name)}"
            width="600"
            height="600"
            onerror="this.onerror=null;this.src='assets/images/products/no-image.svg';"
          />
        </div>
        ${thumbsHtml}
      </div>

      <!-- Product Information -->
      <div class="product-info-card">
        <div class="product-meta-row">
          <span class="badge badge-aqua">${escapeHtml(categoryName)}</span>
          <span class="badge ${stock.className}">${escapeHtml(stock.label)}</span>
          ${discountPercent > 0 ? `<span class="badge badge-orange">Save ${discountPercent}%</span>` : ''}
          ${product.condition ? `<span class="badge badge-condition">${escapeHtml(product.condition)}</span>` : ''}
          ${product.battery_health ? `<span class="badge badge-teal">Battery: ${escapeHtml(product.battery_health)}</span>` : ''}
          ${product.warranty ? `<span class="badge badge-aqua">Warranty: ${escapeHtml(product.warranty)}</span>` : ''}
          <span class="product-sku">SKU: ${escapeHtml(product.sku || 'N/A')}</span>
        </div>

        <h1 class="product-title">${escapeHtml(product.name)}</h1>

        ${product.short_description ? `<p class="product-short-desc">${escapeHtml(product.short_description)}</p>` : ''}

        <div class="product-price-box">
          <div class="product-price-main">
            <span id="active-unit-price" class="product-price-now">${formatCurrency(retailEffective, symbol)}</span>
            ${discountPercent > 0 ? `<span class="product-price-was">${formatCurrency(product.retail_price, symbol)}</span>` : ''}
            <span id="wholesale-active-badge" class="badge badge-teal is-hidden">Wholesale Tier Applied</span>
          </div>
          <div id="live-line-total" class="live-total-line"></div>
        </div>

        <div class="option-block">
          <span class="option-label" id="variant-group-label">Variant: <strong id="selected-variant-label">${escapeHtml(selectedVariant)}</strong></span>
          <div class="variant-group" role="group" aria-labelledby="variant-group-label">
            ${variantButtonsHtml}
          </div>
        </div>

        <div class="option-block">
          <label for="product-qty-input" class="option-label">Quantity</label>
          <div class="qty-row">
            <div class="qty-control-lg">
              <button type="button" id="qty-dec-btn" aria-label="Decrease quantity">-</button>
              <input id="product-qty-input" type="number" min="1" step="1" value="1" inputmode="numeric" aria-label="Product quantity" />
              <button type="button" id="qty-inc-btn" aria-label="Increase quantity">+</button>
            </div>
            ${product.wholesale_available && Number(product.moq) > 1
              ? `<button type="button" class="btn btn-outline btn-sm" id="qty-moq-btn">Set MOQ (${Number(product.moq)})</button>`
              : ''}
          </div>
        </div>

        <div class="product-cta-stack">
          <button type="button" id="pdp-add-to-cart" class="btn btn-accent btn-lg" ${stock.canOrder ? '' : 'disabled'}>
            ${stock.canOrder ? 'Add to Cart' : escapeHtml(stock.label)}
          </button>
          <button type="button" id="pdp-whatsapp-order" class="btn btn-whatsapp btn-lg" ${stock.canOrder ? '' : 'disabled'}>
            Order via WhatsApp
          </button>
          <button type="button" id="pdp-compare-btn" class="btn btn-outline btn-sm" data-compare-toggle="${escapeHtml(product.id)}" style="grid-column: 1 / -1;">
            ${getCompareIds().includes(product.id) ? '✓ Comparing This Product' : '+ Compare With Other Products'}
          </button>
        </div>

        <p class="form-hint" style="margin-bottom: 0;">
          Orders sent via WhatsApp are confirmed only after BuyNex BD verifies stock and delivery details directly with you.
        </p>

        ${buildWholesaleTiersTable(product, symbol)}

        <div class="delivery-info-box">
          <h3>Bangladesh-Wide Delivery Coverage (All 64 Districts)</h3>
          <ul class="delivery-zone-list">
            ${renderDeliveryZonesList(deliveryData, symbol)}
          </ul>
          <p class="delivery-policy-note"><strong>Parcel Weight &amp; Bulk Orders:</strong> For parcels exceeding 1kg or bulk wholesale shipments, final delivery charge is confirmed on WhatsApp before dispatch.</p>
          <div class="inspection-badge-box"><strong>Delivery Inspection:</strong> Please check your product in front of the delivery rider when receiving your parcel.</div>
        </div>
      </div>
    </div>

    <!-- Accessible Tabs: Description & Specifications -->
    <div class="product-tabs-section">
      <div class="tab-list" role="tablist" aria-label="Product information tabs">
        <button type="button" class="tab-btn" role="tab" id="tab-desc" aria-controls="panel-desc" aria-selected="true">
          Description
        </button>
        <button type="button" class="tab-btn" role="tab" id="tab-specs" aria-controls="panel-specs" aria-selected="false">
          Specifications
        </button>
      </div>

      <div id="panel-desc" class="tab-panel" role="tabpanel" aria-labelledby="tab-desc">
        <p style="margin-bottom: 0; white-space: pre-line;">${escapeHtml(product.description || product.short_description || 'Contact BuyNex BD on WhatsApp for full product specifications.')}</p>
      </div>

      <div id="panel-specs" class="tab-panel is-hidden" role="tabpanel" aria-labelledby="tab-specs">
        ${buildSpecsTable(product)}
      </div>
    </div>
  `;

  // Bind Gallery Switcher
  const mainImg = document.getElementById('gallery-main-img');
  root.querySelectorAll('.gallery-thumb-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (mainImg && btn.dataset.thumbSrc) {
        mainImg.src = btn.dataset.thumbSrc;
      }
      root.querySelectorAll('.gallery-thumb-btn').forEach((other) => {
        other.setAttribute('aria-pressed', String(other === btn));
      });
    });
  });

  // Bind Variant Switcher
  const variantLabelEl = document.getElementById('selected-variant-label');
  root.querySelectorAll('.variant-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedVariant = btn.dataset.variantValue || 'Default';
      if (variantLabelEl) variantLabelEl.textContent = selectedVariant;
      root.querySelectorAll('.variant-btn').forEach((other) => {
        other.setAttribute('aria-pressed', String(other === btn));
      });
    });
  });

  // Pricing & Quantity Synchronization
  const qtyInput = document.getElementById('product-qty-input');
  const unitPriceEl = document.getElementById('active-unit-price');
  const wholesaleBadgeEl = document.getElementById('wholesale-active-badge');
  const lineTotalEl = document.getElementById('live-line-total');

  const syncPricingUi = () => {
    const pricing = resolveUnitPricing(product, quantity);
    const total = pricing.unitPrice * quantity;

    if (unitPriceEl) {
      unitPriceEl.textContent = formatCurrency(pricing.unitPrice, symbol);
    }
    if (wholesaleBadgeEl) {
      wholesaleBadgeEl.classList.toggle('is-hidden', !pricing.isWholesaleApplied);
    }
    if (lineTotalEl) {
      lineTotalEl.textContent = `Subtotal for ${quantity} unit${quantity === 1 ? '' : 's'}: ${formatCurrency(total, symbol)}`;
    }

    root.querySelectorAll('tr[data-min-qty]').forEach((row) => {
      const min = Number(row.dataset.minQty);
      const max = row.dataset.maxQty ? Number(row.dataset.maxQty) : Infinity;
      row.classList.toggle('tier-row-active', pricing.isWholesaleApplied && quantity >= min && quantity <= max);
    });
  };

  const setQuantity = (nextQty) => {
    quantity = Math.max(1, parseInt(nextQty, 10) || 1);
    if (qtyInput) qtyInput.value = String(quantity);
    syncPricingUi();
  };

  document.getElementById('qty-dec-btn')?.addEventListener('click', () => setQuantity(quantity - 1));
  document.getElementById('qty-inc-btn')?.addEventListener('click', () => setQuantity(quantity + 1));
  qtyInput?.addEventListener('input', () => {
    const parsed = parseInt(qtyInput.value, 10);
    if (Number.isFinite(parsed) && parsed >= 1) {
      quantity = parsed;
      syncPricingUi();
    }
  });
  qtyInput?.addEventListener('change', () => setQuantity(qtyInput.value));
  qtyInput?.addEventListener('blur', () => setQuantity(qtyInput.value));
  document.getElementById('qty-moq-btn')?.addEventListener('click', () => setQuantity(product.moq));

  root.querySelectorAll('[data-set-qty]').forEach((btn) => {
    btn.addEventListener('click', () => setQuantity(btn.dataset.setQty));
  });

  // Add to Cart
  document.getElementById('pdp-add-to-cart')?.addEventListener('click', (event) => {
    addToCart(product.id, quantity, selectedVariant);
    showToast(`Added ${quantity} × "${product.name}" to cart`);
    openCartDrawer(event.currentTarget);
  });

  // Direct Single-Product WhatsApp Order Request
  document.getElementById('pdp-whatsapp-order')?.addEventListener('click', (event) => {
    const pricing = resolveUnitPricing(product, quantity);
    const subtotal = pricing.unitPrice * quantity;
    const message = formatInquiryMessage('Direct Product Order Request', [
      { label: 'Product', value: product.name },
      { label: 'SKU', value: product.sku || 'N/A' },
      { label: 'Variant', value: selectedVariant },
      { label: 'Quantity', value: String(quantity) },
      {
        label: 'Unit Price',
        value: `${formatCurrency(pricing.unitPrice, symbol)}${pricing.isWholesaleApplied ? ' (Wholesale Tier)' : ''}`
      },
      { label: 'Estimated Subtotal', value: `${formatCurrency(subtotal, symbol)} (+ delivery charge)` },
      { label: 'Note', value: 'Please confirm stock availability, delivery charge to my district, and final order confirmation.' }
    ]);

    dispatchViaWhatsApp({
      title: 'Send Product Order Request via WhatsApp',
      message,
      triggerEl: event.currentTarget
    });
  });

  // Accessible Tabs
  const tabs = Array.from(root.querySelectorAll('[role="tab"]'));
  const panels = Array.from(root.querySelectorAll('[role="tabpanel"]'));

  const activateTab = (targetTab) => {
    tabs.forEach((tab) => {
      const selected = tab === targetTab;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
    });
    panels.forEach((panel) => {
      const isMatch = panel.id === targetTab.getAttribute('aria-controls');
      panel.classList.toggle('is-hidden', !isMatch);
    });
  };

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => activateTab(tab));
    tab.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowRight') {
        const next = tabs[(index + 1) % tabs.length];
        activateTab(next);
        next.focus();
      } else if (event.key === 'ArrowLeft') {
        const prev = tabs[(index - 1 + tabs.length) % tabs.length];
        activateTab(prev);
        prev.focus();
      }
    });
  });

  syncPricingUi();

  // Inject JSON-LD Rich Product Schema & fire ViewContent analytics
  injectProductJsonLd(product, retailEffective, categoryName);
  trackViewContent(product, retailEffective);

  // Lightbox Zoom on main product image
  if (mainImg) {
    mainImg.style.cursor = 'zoom-in';
    mainImg.addEventListener('click', () => openImageLightbox(mainImg.src, product.name));
  }

  // Compare button
  document.getElementById('pdp-compare-btn')?.addEventListener('click', () => {
    toggleCompareProduct(product.id, product.name);
  });

  // Track Add to Cart on main button
  document.getElementById('pdp-add-to-cart')?.addEventListener('click', () => {
    const pricing = resolveUnitPricing(product, quantity);
    trackAddToCart({ id: product.id, sku: product.sku, name: product.name, price: pricing.unitPrice, quantity });
  });

  // Sticky Mobile Bottom Action Bar (< 1024px)
  let stickyBar = document.getElementById('pdp-sticky-mobile-bar');
  if (stickyBar) stickyBar.remove();
  stickyBar = document.createElement('div');
  stickyBar.id = 'pdp-sticky-mobile-bar';
  stickyBar.className = 'pdp-sticky-bar';
  stickyBar.innerHTML = `
    <div class="pdp-sticky-price">
      <small>Price</small>
      <strong id="sticky-bar-price">${formatCurrency(retailEffective, symbol)}</strong>
    </div>
    <div class="pdp-sticky-actions">
      <button type="button" class="btn btn-accent btn-sm" id="sticky-add-btn" ${stock.canOrder ? '' : 'disabled'}>${stock.canOrder ? 'Add to Cart' : 'Unavailable'}</button>
      <button type="button" class="btn btn-whatsapp btn-sm" id="sticky-wa-btn" ${stock.canOrder ? '' : 'disabled'}>WhatsApp</button>
    </div>
  `;
  document.body.appendChild(stickyBar);

  stickyBar.querySelector('#sticky-add-btn')?.addEventListener('click', () => {
    document.getElementById('pdp-add-to-cart')?.click();
  });
  stickyBar.querySelector('#sticky-wa-btn')?.addEventListener('click', () => {
    document.getElementById('pdp-whatsapp-order')?.click();
  });

  const ctaStack = root.querySelector('.product-cta-stack');
  if (ctaStack && 'IntersectionObserver' in window) {
    const obs = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        stickyBar.classList.toggle('is-visible', !entry.isIntersecting);
      });
    }, { threshold: 0.1 });
    obs.observe(ctaStack);
  } else {
    stickyBar.classList.add('is-visible');
  }
}

async function initProductDetailPage() {
  const config = await initSiteLayout();
  const symbol = config?.brand?.currencySymbol || '৳';
  const params = new URLSearchParams(window.location.search);
  const slug = (params.get('slug') || '').trim();

  try {
    const [categories, allProducts, deliveryData] = await Promise.all([
      getCategories(),
      getProducts(),
      getDeliveryAreas()
    ]);

    const categoryMap = new Map(categories.map((c) => [c.slug, c.name]));
    const product = slug ? await getProductBySlug(slug) : null;

    if (!product) {
      renderNotFoundState(slug, allProducts.length > 0);
      return;
    }

    renderProductDetail(product, { categoryMap, deliveryData, symbol });
    renderRelatedProducts(product, allProducts, categoryMap, symbol);
  } catch (err) {
    console.error('Product detail load error:', err);
    const root = document.getElementById('product-detail-root');
    if (root) {
      root.innerHTML = `
        <div class="notice-box notice-danger">
          Unable to load product details. Please refresh or check that the site is running on a local web server or Cloudflare Pages.
        </div>
      `;
    }
  }
}

initProductDetailPage();
