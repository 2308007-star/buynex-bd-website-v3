/**
 * BuyNex BD — Shopping Cart Engine (localStorage)
 * Stores ONLY productId, variant, and quantity.
 * Never stores customer PII, addresses, or payment information.
 */

import { getProducts } from './data-loader.js?v=6';
import { getStockBadgeInfo, resolveUnitPricing } from './formatters.js?v=6';

const STORAGE_KEY = 'buynex_bd_cart_v1';
export const MAX_CART_QUANTITY = 9999;
const listeners = new Set();

export function parseValidQuantity(value) {
  if (value === null || value === undefined || value === '') return null;
  const rawString = String(value).trim();
  if (!/^[0-9]+$/.test(rawString)) return null;
  const parsed = Number.parseInt(rawString, 10);
  if (!Number.isFinite(parsed) || parsed < 1) return null;
  return Math.min(parsed, MAX_CART_QUANTITY);
}

function readRawCart() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.productId === 'string' && parseValidQuantity(item.quantity) !== null)
      .map((item) => ({
        productId: item.productId,
        variant: typeof item.variant === 'string' && item.variant.trim() ? item.variant.trim() : 'Default',
        quantity: parseValidQuantity(item.quantity)
      }));
  } catch {
    return [];
  }
}

function writeRawCart(items) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota / private-mode restrictions gracefully
  }
  notifyListeners();
}

function notifyListeners() {
  const snapshot = readRawCart();
  listeners.forEach((callback) => {
    try {
      callback(snapshot);
    } catch (err) {
      console.error('Cart listener error:', err);
    }
  });
}

export function subscribeCart(callback) {
  listeners.add(callback);
  return () => listeners.delete(callback);
}

export function getCartItemsRaw() {
  return readRawCart();
}

export function getTotalItemCount() {
  return readRawCart().reduce((sum, item) => sum + item.quantity, 0);
}

export function addToCart(productId, quantity = 1, variant = 'Default') {
  if (!productId || typeof productId !== 'string') return false;
  const qty = parseValidQuantity(quantity);
  if (qty === null) return false;

  const safeVariant = variant && String(variant).trim() ? String(variant).trim() : 'Default';
  const items = readRawCart();
  const existing = items.find(
    (item) => item.productId === productId && item.variant === safeVariant
  );

  if (existing) {
    existing.quantity = Math.min(existing.quantity + qty, MAX_CART_QUANTITY);
  } else {
    items.push({ productId, variant: safeVariant, quantity: qty });
  }
  writeRawCart(items);
  return true;
}

export function updateCartQuantity(productId, variant, nextQuantity) {
  const items = readRawCart();

  // Explicit 0 removes the item (used by decrement stepper from qty 1)
  if (nextQuantity === 0 || String(nextQuantity).trim() === '0') {
    removeFromCart(productId, variant);
    return true;
  }

  const qty = parseValidQuantity(nextQuantity);
  if (qty === null) {
    return false;
  }

  const target = items.find(
    (item) => item.productId === productId && item.variant === variant
  );
  if (target) {
    target.quantity = qty;
    writeRawCart(items);
    return true;
  }
  return false;
}

export function removeFromCart(productId, variant) {
  const items = readRawCart().filter(
    (item) => !(item.productId === productId && item.variant === variant)
  );
  writeRawCart(items);
}

export function removeUnavailableItems(unavailableItems = []) {
  if (!Array.isArray(unavailableItems) || unavailableItems.length === 0) return;
  const removeKeys = new Set(
    unavailableItems.map((item) => `${item.productId}::${item.variant}`)
  );
  const remaining = readRawCart().filter(
    (item) => !removeKeys.has(`${item.productId}::${item.variant}`)
  );
  writeRawCart(remaining);
}

export function clearCart() {
  writeRawCart([]);
}

/**
 * Hydrates raw cart entries against live products.json and calculates
 * exact unit prices (including MOQ/wholesale tiers), line totals, subtotal,
 * delivery fee (when configured), and grand total.
 * Separates removed/hidden/out-of-stock entries into `unavailableItems`
 * so unavailable products are never included in order totals.
 */
export async function getHydratedCart(selectedZone = null) {
  const [rawItems, products] = await Promise.all([
    Promise.resolve(readRawCart()),
    getProducts()
  ]);

  const productMap = new Map(products.map((p) => [p.id, p]));
  const items = [];
  const unavailableItems = [];
  let totalQuantity = 0;
  let subtotal = 0;

  for (const entry of rawItems) {
    const product = productMap.get(entry.productId);
    if (!product) {
      unavailableItems.push({
        productId: entry.productId,
        variant: entry.variant,
        quantity: entry.quantity,
        product: null,
        reason: 'removed'
      });
      continue;
    }

    const stock = getStockBadgeInfo(product.stock_status);
    if (!stock.canOrder) {
      unavailableItems.push({
        productId: entry.productId,
        variant: entry.variant,
        quantity: entry.quantity,
        product,
        reason: 'out_of_stock'
      });
      continue;
    }

    const pricing = resolveUnitPricing(product, entry.quantity);
    const lineTotal = pricing.unitPrice * entry.quantity;

    totalQuantity += entry.quantity;
    subtotal += lineTotal;

    items.push({
      productId: entry.productId,
      variant: entry.variant,
      quantity: entry.quantity,
      product,
      unitPrice: pricing.unitPrice,
      isWholesaleApplied: pricing.isWholesaleApplied,
      appliedTier: pricing.appliedTier,
      lineTotal
    });
  }

  const hasNumericDelivery =
    selectedZone &&
    selectedZone.charge !== null &&
    selectedZone.charge !== undefined &&
    Number.isFinite(Number(selectedZone.charge));

  const deliveryCharge = hasNumericDelivery ? Number(selectedZone.charge) : null;
  const total = deliveryCharge !== null ? subtotal + deliveryCharge : subtotal;

  return {
    items,
    unavailableItems,
    totalQuantity,
    subtotal,
    deliveryCharge,
    deliveryConfirmedOnWhatsApp: deliveryCharge === null,
    total
  };
}
