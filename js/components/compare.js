/**
 * BuyNex BD — Side-by-Side Product Comparison Tray & Modal (v10)
 * Allows customers to compare up to 3 products (great for Electric Cookers & Laptops/Phones).
 */

import { addToCart } from '../core/cart.js?v=10';
import { getProducts, getSiteConfig } from '../core/data-loader.js?v=10';
import {
  escapeHtml,
  formatCurrency,
  getDiscountPercent,
  getEffectiveRetailPrice,
  getSafeImagePath,
  getStockBadgeInfo
} from '../core/formatters.js?v=10';
import { openCartDrawer, showToast } from './cart-drawer.js?v=10';

const COMPARE_KEY = 'buynex_bd_compare_v1';
const MAX_COMPARE = 3;

export function getCompareIds() {
  try {
    const raw = window.localStorage.getItem(COMPARE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((id) => typeof id === 'string').slice(0, MAX_COMPARE) : [];
  } catch {
    return [];
  }
}

function saveCompareIds(ids) {
  try {
    window.localStorage.setItem(COMPARE_KEY, JSON.stringify(ids.slice(0, MAX_COMPARE)));
  } catch {}
  syncCompareUi();
}

export function toggleCompareProduct(productId, productName = 'Product') {
  const ids = getCompareIds();
  const idx = ids.indexOf(productId);
  if (idx >= 0) {
    ids.splice(idx, 1);
    saveCompareIds(ids);
    showToast(`Removed "${productName}" from comparison`);
    return false;
  }
  if (ids.length >= MAX_COMPARE) {
    showToast(`You can compare up to ${MAX_COMPARE} products at once.`);
    return false;
  }
  ids.push(productId);
  saveCompareIds(ids);
  showToast(`Added "${productName}" to compare (${ids.length}/${MAX_COMPARE})`);
  return true;
}

export function clearCompare() {
  saveCompareIds([]);
}

export async function openCompareModal() {
  const ids = getCompareIds();
  if (ids.length === 0) return;

  const [products, config] = await Promise.all([getProducts(), getSiteConfig()]);
  const symbol = config?.brand?.currencySymbol || '৳';
  const selected = ids.map((id) => products.find((p) => p.id === id)).filter(Boolean);
  if (selected.length === 0) {
    clearCompare();
    return;
  }

  let modal = document.getElementById('compare-modal-backdrop');
  if (modal) modal.remove();

  // Gather all unique spec labels across selected products
  const specLabels = [];
  selected.forEach((p) => {
    (p.specs || []).forEach((s) => {
      if (s?.label && !specLabels.includes(s.label)) specLabels.push(s.label);
    });
  });

  const colHeaders = selected.map((p) => {
    const price = getEffectiveRetailPrice(p);
    const disc = getDiscountPercent(p);
    const stock = getStockBadgeInfo(p.stock_status);
    const defVar = Array.isArray(p.variants) && p.variants.length ? p.variants[0] : 'Default';
    return `
      <th>
        <div class="compare-head-card">
          <button type="button" class="compare-remove-x" data-cmp-remove="${escapeHtml(p.id)}" aria-label="Remove ${escapeHtml(p.name)}">&times;</button>
          <a href="product.html?slug=${encodeURIComponent(p.slug)}">
            <img src="${escapeHtml(getSafeImagePath(p.images))}" alt="${escapeHtml(p.name)}" width="96" height="96" />
          </a>
          <a class="compare-head-title" href="product.html?slug=${encodeURIComponent(p.slug)}">${escapeHtml(p.name)}</a>
          <div class="compare-head-price">
            <strong>${formatCurrency(price, symbol)}</strong>
            ${disc > 0 ? `<s>${formatCurrency(p.retail_price, symbol)}</s>` : ''}
          </div>
          <button type="button" class="btn btn-accent btn-sm btn-block" data-cmp-add="${escapeHtml(p.id)}" data-cmp-var="${escapeHtml(defVar)}" data-cmp-name="${escapeHtml(p.name)}" ${stock.canOrder ? '' : 'disabled'}>
            ${stock.canOrder ? 'Add to Cart' : escapeHtml(stock.label)}
          </button>
        </div>
      </th>
    `;
  }).join('');

  const buildRow = (label, fn) => `
    <tr>
      <th scope="row">${escapeHtml(label)}</th>
      ${selected.map((p) => `<td>${fn(p)}</td>`).join('')}
    </tr>
  `;

  const hasTechMeta = selected.some((p) => p.condition || p.battery_health || p.warranty || p.ram || p.storage || p.processor);

  const rowsHtml = [
    buildRow('SKU', (p) => escapeHtml(p.sku || '—')),
    buildRow('Stock', (p) => {
      const st = getStockBadgeInfo(p.stock_status);
      return `<span class="badge ${st.className}">${escapeHtml(st.label)}</span>`;
    }),
    buildRow('Variants', (p) => escapeHtml((p.variants || ['Default']).join(', '))),
    buildRow('Wholesale MOQ', (p) => p.wholesale_available ? `${p.moq || 1} pcs` : 'Retail Only'),
    ...(hasTechMeta ? [
      buildRow('Condition', (p) => escapeHtml(p.condition || '—')),
      buildRow('Battery Health', (p) => escapeHtml(p.battery_health || '—')),
      buildRow('Warranty', (p) => escapeHtml(p.warranty || '—')),
      buildRow('RAM / Storage / CPU', (p) => escapeHtml([p.ram, p.storage, p.processor].filter(Boolean).join(' · ') || '—'))
    ] : []),
    ...specLabels.map((lbl) =>
      buildRow(lbl, (p) => {
        const hit = (p.specs || []).find((s) => s.label === lbl);
        return escapeHtml(hit?.value || '—');
      })
    )
  ].join('');

  modal = document.createElement('div');
  modal.id = 'compare-modal-backdrop';
  modal.className = 'modal-backdrop is-open';
  modal.innerHTML = `
    <div class="modal-dialog compare-modal-dialog" role="dialog" aria-modal="true" aria-labelledby="compare-modal-title">
      <div class="modal-header">
        <h2 id="compare-modal-title" class="modal-title">Side-by-Side Product Comparison (${selected.length})</h2>
        <button type="button" class="drawer-close" data-close-compare aria-label="Close comparison">&times;</button>
      </div>
      <div class="modal-body compare-table-wrap">
        <table class="compare-table">
          <thead>
            <tr>
              <th scope="col" style="min-width:130px;">Feature</th>
              ${colHeaders}
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.body.appendChild(modal);
  document.body.style.overflow = 'hidden';

  const close = () => {
    modal.remove();
    document.body.style.overflow = '';
  };

  modal.querySelector('[data-close-compare]')?.addEventListener('click', close);
  modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
  modal.querySelectorAll('[data-cmp-remove]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = getCompareIds().filter((id) => id !== btn.dataset.cmpRemove);
      saveCompareIds(next);
      close();
      if (next.length > 0) openCompareModal();
    });
  });
  modal.querySelectorAll('[data-cmp-add]').forEach((btn) => {
    btn.addEventListener('click', () => {
      addToCart(btn.dataset.cmpAdd, 1, btn.dataset.cmpVar || 'Default');
      showToast(`Added "${btn.dataset.cmpName}" to cart`);
      close();
      openCartDrawer(btn);
    });
  });
}

export async function syncCompareUi() {
  const ids = getCompareIds();

  document.querySelectorAll('[data-compare-toggle]').forEach((btn) => {
    const active = ids.includes(btn.dataset.compareToggle);
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
    btn.textContent = active ? '✓ Comparing' : '+ Compare';
  });

  let tray = document.getElementById('compare-floating-tray');
  if (ids.length === 0) {
    tray?.remove();
    return;
  }

  let products = [];
  try { products = await getProducts(); } catch {}
  const items = ids.map((id) => products.find((p) => p.id === id)).filter(Boolean);
  if (items.length === 0) {
    tray?.remove();
    return;
  }

  if (!tray) {
    tray = document.createElement('div');
    tray.id = 'compare-floating-tray';
    tray.className = 'compare-tray';
    document.body.appendChild(tray);
  }

  tray.innerHTML = `
    <div class="container compare-tray-inner">
      <div class="compare-tray-items">
        ${items.map((p) => `
          <span class="compare-tray-pill">
            <img src="${escapeHtml(getSafeImagePath(p.images))}" alt="" width="28" height="28" />
            <span>${escapeHtml(p.name)}</span>
            <button type="button" data-tray-remove="${escapeHtml(p.id)}" aria-label="Remove ${escapeHtml(p.name)}">&times;</button>
          </span>
        `).join('')}
      </div>
      <div class="compare-tray-actions">
        <button type="button" class="btn btn-accent btn-sm" id="compare-tray-open">Compare (${items.length})</button>
        <button type="button" class="btn btn-outline btn-sm" id="compare-tray-clear">Clear</button>
      </div>
    </div>
  `;

  tray.querySelector('#compare-tray-open')?.addEventListener('click', openCompareModal);
  tray.querySelector('#compare-tray-clear')?.addEventListener('click', clearCompare);
  tray.querySelectorAll('[data-tray-remove]').forEach((btn) => {
    btn.addEventListener('click', () => {
      saveCompareIds(getCompareIds().filter((id) => id !== btn.dataset.trayRemove));
    });
  });
}

export function initCompareBar() {
  syncCompareUi();
}
