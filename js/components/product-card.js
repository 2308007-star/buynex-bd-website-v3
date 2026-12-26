/**
 * BuyNex BD — Commercial Product Card Component (v10)
 * Supports New/Used Tech Condition, Battery Health & Warranty badges, Compare toggle, and Analytics.
 */

import { trackAddToCart } from '../core/analytics.js?v=10';
import { addToCart } from '../core/cart.js?v=10';
import {
  escapeHtml,
  formatCurrency,
  getDiscountPercent,
  getEffectiveRetailPrice,
  getSafeImagePath,
  getStockBadgeInfo
} from '../core/formatters.js?v=10';
import { openCartDrawer, showToast } from './cart-drawer.js?v=10';
import { getCompareIds, toggleCompareProduct } from './compare.js?v=10';

export function renderProductCard(product, { currencySymbol = '৳', categoryName = '' } = {}) {
  const effectivePrice = getEffectiveRetailPrice(product);
  const discountPercent = getDiscountPercent(product);
  const stock = getStockBadgeInfo(product.stock_status);
  const imageSrc = escapeHtml(getSafeImagePath(product.images));
  const detailUrl = `product.html?slug=${encodeURIComponent(product.slug)}`;
  const defaultVariant = Array.isArray(product.variants) && product.variants.length > 0
    ? product.variants[0]
    : 'Default';

  const badges = [];
  if (discountPercent > 0) {
    badges.push(`<span class="badge badge-sale">-${discountPercent}%</span>`);
  }
  if (product.condition) {
    badges.push(`<span class="badge badge-condition">${escapeHtml(product.condition)}</span>`);
  }
  if (!stock.canOrder) {
    badges.push(`<span class="badge ${stock.className}">${escapeHtml(stock.label)}</span>`);
  }

  const techMetaPills = [
    product.battery_health ? `<span class="tech-mini-pill">🔋 ${escapeHtml(product.battery_health)}</span>` : '',
    product.warranty ? `<span class="tech-mini-pill">🛡 ${escapeHtml(product.warranty)}</span>` : '',
    product.ram || product.storage ? `<span class="tech-mini-pill">${escapeHtml([product.ram, product.storage].filter(Boolean).join(' / '))}</span>` : ''
  ].filter(Boolean).join('');

  let wholesaleTag = '';
  if (product.wholesale_available && Number(product.moq) > 1) {
    wholesaleTag = `<span class="product-card-wholesale">MOQ ${escapeHtml(product.moq)}</span>`;
  }

  const originalPriceHtml = discountPercent > 0
    ? `<span class="price-original">${formatCurrency(product.retail_price, currencySymbol)}</span>`
    : '';

  const isComparing = getCompareIds().includes(product.id);

  return `
    <article class="product-card" data-product-card="${escapeHtml(product.id)}">
      <a class="product-card-media" href="${detailUrl}">
        <img
          class="product-card-img"
          src="${imageSrc}"
          alt="${escapeHtml(product.name)}"
          width="400"
          height="400"
          loading="lazy"
          onerror="this.onerror=null;this.src='assets/images/products/no-image.svg';"
        />
        ${badges.length ? `<div class="product-card-badges">${badges.join('')}</div>` : ''}
      </a>
      <div class="product-card-body">
        <div class="product-card-top-row">
          ${categoryName ? `<div class="product-card-category">${escapeHtml(categoryName)}</div>` : '<span></span>'}
          <button
            type="button"
            class="compare-chip-btn ${isComparing ? 'is-active' : ''}"
            data-compare-toggle="${escapeHtml(product.id)}"
            data-compare-name="${escapeHtml(product.name)}"
            aria-pressed="${String(isComparing)}"
          >${isComparing ? '✓ Comparing' : '+ Compare'}</button>
        </div>
        <h3 class="product-card-title">
          <a href="${detailUrl}">${escapeHtml(product.name)}</a>
        </h3>
        ${techMetaPills ? `<div class="tech-mini-row">${techMetaPills}</div>` : ''}
        <div class="product-card-pricing">
          ${originalPriceHtml}
          <span class="price-current">${formatCurrency(effectivePrice, currencySymbol)}</span>
        </div>
        <div class="product-card-meta-row">
          <span class="${stock.canOrder ? 'stock-inline-ok' : 'stock-inline-out'}">${escapeHtml(stock.label)}</span>
          ${wholesaleTag}
        </div>
        <div class="product-card-actions">
          <button
            type="button"
            class="btn ${stock.canOrder ? 'btn-accent' : 'btn-outline'} btn-sm"
            data-add-to-cart="${escapeHtml(product.id)}"
            data-variant="${escapeHtml(defaultVariant)}"
            data-product-name="${escapeHtml(product.name)}"
            data-product-sku="${escapeHtml(product.sku || '')}"
            data-product-price="${effectivePrice}"
            ${stock.canOrder ? '' : 'disabled'}
          >
            ${stock.canOrder ? 'Add to Cart' : 'Unavailable'}
          </button>
          <button
            type="button"
            class="btn btn-outline btn-sm"
            data-buy-now="${escapeHtml(product.id)}"
            data-variant="${escapeHtml(defaultVariant)}"
            data-product-name="${escapeHtml(product.name)}"
            data-product-sku="${escapeHtml(product.sku || '')}"
            data-product-price="${effectivePrice}"
            ${stock.canOrder ? '' : 'disabled'}
          >
            Buy Now
          </button>
        </div>
      </div>
    </article>
  `;
}

export function bindProductCardActions(container, { openDrawerOnAdd = false } = {}) {
  if (!container || container.dataset.cardActionsBound === 'true') return;
  container.dataset.cardActionsBound = 'true';

  container.addEventListener('click', (event) => {
    const compareBtn = event.target.closest('[data-compare-toggle]');
    if (compareBtn) {
      event.preventDefault();
      toggleCompareProduct(compareBtn.dataset.compareToggle, compareBtn.dataset.compareName || 'Product');
      return;
    }

    const buyNowBtn = event.target.closest('[data-buy-now]');
    if (buyNowBtn && !buyNowBtn.disabled) {
      const productId = buyNowBtn.dataset.buyNow;
      const variant = buyNowBtn.dataset.variant || 'Default';
      addToCart(productId, 1, variant);
      trackAddToCart({
        id: productId,
        sku: buyNowBtn.dataset.productSku,
        name: buyNowBtn.dataset.productName,
        price: Number(buyNowBtn.dataset.productPrice) || 0,
        quantity: 1
      });
      window.location.href = 'cart.html';
      return;
    }

    const addBtn = event.target.closest('[data-add-to-cart]');
    if (!addBtn || addBtn.disabled) return;

    const productId = addBtn.dataset.addToCart;
    const variant = addBtn.dataset.variant || 'Default';
    const name = addBtn.dataset.productName || 'Item';

    addToCart(productId, 1, variant);
    trackAddToCart({
      id: productId,
      sku: addBtn.dataset.productSku,
      name,
      price: Number(addBtn.dataset.productPrice) || 0,
      quantity: 1
    });
    showToast(`Added "${name}" to cart`);
    if (openDrawerOnAdd) {
      openCartDrawer(addBtn);
    }
  });
}
