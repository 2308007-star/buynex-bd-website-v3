/**
 * BuyNex BD — Slide-Out Mini-Cart Drawer
 */

import { getSiteConfig } from '../core/data-loader.js?v=10';
import {
  getHydratedCart,
  getTotalItemCount,
  removeFromCart,
  subscribeCart,
  updateCartQuantity
} from '../core/cart.js?v=10';
import { escapeHtml, formatCurrency, getSafeImagePath } from '../core/formatters.js?v=10';

let isDrawerOpen = false;
let lastTriggerEl = null;

export function showToast(message) {
  let region = document.getElementById('toast-region');
  if (!region) {
    region = document.createElement('div');
    region.id = 'toast-region';
    region.className = 'toast-region';
    region.setAttribute('aria-live', 'polite');
    document.body.appendChild(region);
  }
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = message;
  region.appendChild(toast);
  window.setTimeout(() => {
    toast.remove();
  }, 2800);
}

export function openCartDrawer(triggerEl = null) {
  const drawer = document.getElementById('cart-drawer');
  const backdrop = document.getElementById('drawer-backdrop');
  if (!drawer || !backdrop) return;

  lastTriggerEl = triggerEl || document.activeElement;
  isDrawerOpen = true;
  drawer.classList.add('is-open');
  drawer.setAttribute('aria-hidden', 'false');
  backdrop.classList.add('is-open');
  document.body.style.overflow = 'hidden';

  renderCartDrawerContent();
  const closeBtn = drawer.querySelector('[data-close-cart-drawer]');
  if (closeBtn) closeBtn.focus();
}

export function closeCartDrawer() {
  const drawer = document.getElementById('cart-drawer');
  const backdrop = document.getElementById('drawer-backdrop');
  if (!drawer || !backdrop) return;

  isDrawerOpen = false;
  drawer.classList.remove('is-open');
  drawer.setAttribute('aria-hidden', 'true');
  backdrop.classList.remove('is-open');
  document.body.style.overflow = '';

  if (lastTriggerEl && typeof lastTriggerEl.focus === 'function') {
    lastTriggerEl.focus();
  }
}

export function updateCartBadge() {
  const count = getTotalItemCount();
  document.querySelectorAll('[data-cart-count]').forEach((badge) => {
    badge.textContent = String(count);
    badge.classList.toggle('is-hidden', count === 0);
  });

  const subtotalEls = document.querySelectorAll('[data-cart-subtotal]');
  if (subtotalEls.length > 0) {
    if (count === 0) {
      subtotalEls.forEach((el) => { el.textContent = '৳0'; });
    } else {
      Promise.all([getSiteConfig(), getHydratedCart()])
        .then(([config, cart]) => {
          const symbol = config?.brand?.currencySymbol || '৳';
          const formatted = formatCurrency(cart.subtotal, symbol);
          subtotalEls.forEach((el) => { el.textContent = formatted; });
        })
        .catch(() => {});
    }
  }
}

export async function renderCartDrawerContent() {
  const bodyEl = document.getElementById('cart-drawer-body');
  const footerEl = document.getElementById('cart-drawer-footer');
  if (!bodyEl || !footerEl) return;

  try {
    const [config, cart] = await Promise.all([getSiteConfig(), getHydratedCart()]);
    const symbol = config?.brand?.currencySymbol || '৳';

    if (cart.items.length === 0) {
      bodyEl.innerHTML = `
        <div class="empty-state">
          <h3 class="empty-state-title">Your cart is empty</h3>
          <p class="empty-state-text">Browse BuyNex BD products or request custom China sourcing.</p>
          <a href="shop.html" class="btn btn-primary btn-sm">Go to Shop</a>
        </div>
      `;
      footerEl.innerHTML = '';
      return;
    }

    bodyEl.innerHTML = cart.items.map((item) => {
      const thumb = escapeHtml(getSafeImagePath(item.product.images));
      const tierBadge = item.isWholesaleApplied
        ? '<span class="badge badge-teal">Wholesale Tier</span>'
        : '';

      return `
        <div class="mini-cart-item" data-product-id="${escapeHtml(item.productId)}" data-variant="${escapeHtml(item.variant)}">
          <img class="mini-cart-thumb" src="${thumb}" alt="${escapeHtml(item.product.name)}" width="60" height="60" loading="lazy" />
          <div>
            <div class="mini-cart-name">${escapeHtml(item.product.name)}</div>
            <div class="mini-cart-meta">
              Variant: ${escapeHtml(item.variant)} &middot; ${formatCurrency(item.unitPrice, symbol)} each ${tierBadge}
            </div>
            <div class="mini-cart-controls">
              <div class="qty-stepper" aria-label="Quantity controls">
                <button type="button" data-qty-dec aria-label="Decrease quantity">-</button>
                <span>${item.quantity}</span>
                <button type="button" data-qty-inc aria-label="Increase quantity">+</button>
              </div>
              <strong>${formatCurrency(item.lineTotal, symbol)}</strong>
              <button type="button" class="mini-cart-remove" data-remove-item aria-label="Remove item">Remove</button>
            </div>
          </div>
        </div>
      `;
    }).join('');

    footerEl.innerHTML = `
      <div class="mini-cart-summary-row">
        <span>Subtotal (${cart.totalQuantity} item${cart.totalQuantity === 1 ? '' : 's'})</span>
        <span>${formatCurrency(cart.subtotal, symbol)}</span>
      </div>
      <p class="form-hint" style="margin-bottom: var(--space-3);">
        Delivery charges across Bangladesh are calculated or confirmed on WhatsApp at checkout.
      </p>
      <a href="cart.html" class="btn btn-accent btn-block">Review Cart &amp; Order via WhatsApp</a>
    `;

    bodyEl.querySelectorAll('.mini-cart-item').forEach((row) => {
      const productId = row.dataset.productId;
      const variant = row.dataset.variant;
      const currentItem = cart.items.find(
        (i) => i.productId === productId && i.variant === variant
      );
      if (!currentItem) return;

      row.querySelector('[data-qty-dec]')?.addEventListener('click', () => {
        updateCartQuantity(productId, variant, currentItem.quantity - 1);
      });
      row.querySelector('[data-qty-inc]')?.addEventListener('click', () => {
        updateCartQuantity(productId, variant, currentItem.quantity + 1);
      });
      row.querySelector('[data-remove-item]')?.addEventListener('click', () => {
        removeFromCart(productId, variant);
      });
    });
  } catch (err) {
    console.error('Cart drawer render error:', err);
    bodyEl.innerHTML = '<p class="notice-box notice-danger">Unable to load cart items.</p>';
  }
}

export function initCartDrawer() {
  updateCartBadge();

  document.querySelectorAll('[data-open-cart-drawer]').forEach((btn) => {
    btn.addEventListener('click', () => openCartDrawer(btn));
  });

  document.querySelectorAll('[data-close-cart-drawer]').forEach((btn) => {
    btn.addEventListener('click', closeCartDrawer);
  });

  subscribeCart(() => {
    updateCartBadge();
    if (isDrawerOpen) {
      renderCartDrawerContent();
    }
  });
}
