/**
 * BuyNex BD — Shopping Cart & Coupon Engine (localStorage) (v10)
 * Stores ONLY productId, variant, quantity, and active promo code.
 * Never stores customer PII, addresses, or payment information.
 */

import { getCoupons, getProducts } from './data-loader.js?v=10';
import { getStockBadgeInfo, resolveUnitPricing } from './formatters.js?v=10';

const STORAGE_KEY = 'buynex_bd_cart_v1';
const COUPON_KEY = 'buynex_bd_coupon_v1';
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
    // Ignore storage quota restrictions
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

export function getActiveCouponCode() {
  try {
    return String(window.localStorage.getItem(COUPON_KEY) || '').trim().toUpperCase();
  } catch {
    return '';
  }
}

export function setActiveCouponCode(code) {
  const clean = String(code || '').trim().toUpperCase();
  try {
    if (clean) window.localStorage.setItem(COUPON_KEY, clean);
    else window.localStorage.removeItem(COUPON_KEY);
  } catch {
    // Ignore
  }
  notifyListeners();
}

export function clearCouponCode() {
  setActiveCouponCode('');
}

export async function validateCouponCode(rawCode, subtotal) {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code) return { valid: false, message: 'Enter a promo code first.' };

  const coupons = await getCoupons();
  const match = coupons.find((c) => String(c.code || '').trim().toUpperCase() === code && c.active !== false);
  if (!match) {
    return { valid: false, message: `Promo code "${code}" is invalid or expired.` };
  }

  const minSub = Number(match.minSubtotal) || 0;
  if (subtotal < minSub) {
    return {
      valid: false,
      message: `Code "${code}" requires a minimum subtotal of ৳${minSub.toLocaleString('en-BD')}.`
    };
  }

  let discount = 0;
  if (match.type === 'percent') {
    discount = Math.round((subtotal * (Number(match.value) || 0)) / 100);
    if (Number(match.maxDiscount) > 0) {
      discount = Math.min(discount, Number(match.maxDiscount));
    }
  } else {
    discount = Math.round(Number(match.value) || 0);
  }
  discount = Math.max(0, Math.min(discount, subtotal));

  return {
    valid: true,
    coupon: match,
    discount,
    message: match.label || `Promo code ${match.code} applied!`
  };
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
  if (nextQuantity === 0 || String(nextQuantity).trim() === '0') {
    removeFromCart(productId, variant);
    return true;
  }

  const qty = parseValidQuantity(nextQuantity);
  if (qty === null) return false;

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
  try { window.localStorage.removeItem(COUPON_KEY); } catch {}
  writeRawCart([]);
}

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

  let appliedCoupon = null;
  let couponDiscount = 0;
  const activeCode = getActiveCouponCode();
  if (activeCode && subtotal > 0) {
    const check = await validateCouponCode(activeCode, subtotal);
    if (check.valid) {
      appliedCoupon = check.coupon;
      couponDiscount = check.discount;
    }
  }

  const discountedSubtotal = Math.max(0, subtotal - couponDiscount);
  const hasNumericDelivery =
    selectedZone &&
    selectedZone.charge !== null &&
    selectedZone.charge !== undefined &&
    Number.isFinite(Number(selectedZone.charge));

  const deliveryCharge = hasNumericDelivery ? Number(selectedZone.charge) : null;
  const total = deliveryCharge !== null ? discountedSubtotal + deliveryCharge : discountedSubtotal;

  return {
    items,
    unavailableItems,
    totalQuantity,
    subtotal,
    appliedCoupon,
    couponDiscount,
    discountedSubtotal,
    deliveryCharge,
    deliveryConfirmedOnWhatsApp: deliveryCharge === null,
    total
  };
}
