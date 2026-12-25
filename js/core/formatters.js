/**
 * BuyNex BD — Formatting, Escaping & Pricing Helpers
 */

export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatCurrency(amount, symbol = '৳') {
  const numeric = Number(amount);
  if (!Number.isFinite(numeric)) {
    return `${symbol}0`;
  }
  const formatted = Math.round(numeric).toLocaleString('en-BD');
  return `${symbol}${formatted}`;
}

export function getEffectiveRetailPrice(product) {
  const retail = Number(product.retail_price) || 0;
  const sale = product.sale_price !== null && product.sale_price !== undefined
    ? Number(product.sale_price)
    : null;
  if (sale !== null && Number.isFinite(sale) && sale > 0 && sale < retail) {
    return sale;
  }
  return retail;
}

export function getDiscountPercent(product) {
  const retail = Number(product.retail_price) || 0;
  const effective = getEffectiveRetailPrice(product);
  if (retail <= 0 || effective >= retail) return 0;
  return Math.round(((retail - effective) / retail) * 100);
}

/**
 * Resolves the applicable unit price for a given product and quantity,
 * automatically applying matching wholesale tiers when wholesale is enabled.
 */
export function resolveUnitPricing(product, quantity) {
  const qty = Math.max(1, parseInt(quantity, 10) || 1);
  const retailUnit = getEffectiveRetailPrice(product);

  if (
    product.wholesale_available &&
    Array.isArray(product.wholesale_tiers) &&
    product.wholesale_tiers.length > 0
  ) {
    const sortedTiers = [...product.wholesale_tiers].sort(
      (a, b) => Number(a.min_qty) - Number(b.min_qty)
    );
    let matchedTier = null;
    for (const tier of sortedTiers) {
      const min = Number(tier.min_qty) || 1;
      const max = tier.max_qty === null || tier.max_qty === undefined
        ? Infinity
        : Number(tier.max_qty);
      if (qty >= min && qty <= max) {
        matchedTier = tier;
      }
    }
    if (matchedTier && Number(matchedTier.unit_price) > 0) {
      return {
        unitPrice: Number(matchedTier.unit_price),
        isWholesaleApplied: true,
        appliedTier: matchedTier
      };
    }
  }

  return {
    unitPrice: retailUnit,
    isWholesaleApplied: false,
    appliedTier: null
  };
}

export function getStockBadgeInfo(stockStatus) {
  switch (stockStatus) {
    case 'in_stock':
      return { label: 'In Stock', className: 'badge-success', canOrder: true };
    case 'low_stock':
      return { label: 'Low Stock', className: 'badge-warning', canOrder: true };
    case 'pre_order':
      return { label: 'Pre-Order', className: 'badge-aqua', canOrder: true };
    case 'out_of_stock':
      return { label: 'Out of Stock', className: 'badge-danger', canOrder: false };
    default:
      return { label: 'Check Availability', className: 'badge-aqua', canOrder: true };
  }
}

export function getSafeImagePath(images) {
  if (Array.isArray(images) && images.length > 0 && typeof images[0] === 'string' && images[0].trim()) {
    return images[0].trim();
  }
  return 'assets/images/products/no-image.svg';
}
