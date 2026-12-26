/**
 * BuyNex BD — Shopping Cart & WhatsApp Order Page Controller
 * - Hydrates live cart items & detects removed/hidden/out-of-stock products
 * - Handles quantity validation, MOQ/wholesale tier updates, and item removal
 * - Supports all 64 Bangladesh districts + Dhaka sub-areas + manual district entry
 * - Never persists customer PII (name, phone, address, notes) in localStorage
 * - Provides transparent WhatsApp dispatch modal and Copy Order Message fallback
 */

import { showToast } from '../components/cart-drawer.js?v=10';
import { initSiteLayout } from '../components/layout-init.js?v=10';
import {
  clearCart,
  getHydratedCart,
  MAX_CART_QUANTITY,
  parseValidQuantity,
  removeFromCart,
  removeUnavailableItems,
  subscribeCart,
  updateCartQuantity
} from '../core/cart.js?v=10';
import { getDeliveryAreas, resolveDeliveryZone } from '../core/data-loader.js?v=10';
import { clearFormErrors, setFieldError, validateForm } from '../core/form-validator.js?v=10';
import { escapeHtml, formatCurrency, getSafeImagePath } from '../core/formatters.js?v=10';
import { trackInitiateCheckout, trackPurchase } from '../core/analytics.js?v=10';
import { clearCouponCode, getActiveCouponCode, setActiveCouponCode, validateCouponCode } from '../core/cart.js?v=10';
import { generateOrderId, saveLocalOrderReceipt, submitToOrderWebhook } from '../core/orders.js?v=10';
import { buildWhatsAppUrl, dispatchViaWhatsApp, formatCartOrderMessage, sanitizeWhatsAppNumber } from '../core/whatsapp.js?v=10';

const MANUAL_DISTRICT_VALUE = '__manual__';

let deliveryData = null;
let currencySymbol = '৳';
let latestHydratedCart = null;

function getSelectedDistrictInfo() {
  const selectEl = document.getElementById('customer-district-select');
  const manualEl = document.getElementById('customer-district-manual');
  const subAreaCheckbox = document.getElementById('dhaka-sub-area-checkbox');

  const selectedValue = selectEl ? selectEl.value.trim() : '';
  const isManual = selectedValue === MANUAL_DISTRICT_VALUE;
  const districtName = isManual
    ? (manualEl ? manualEl.value.trim() : '')
    : selectedValue;
  const isDhakaSubArea = !isManual && selectedValue.toLowerCase() === 'dhaka' && Boolean(subAreaCheckbox?.checked);

  const resolvedZone = districtName
    ? resolveDeliveryZone(deliveryData, districtName, { isDhakaSubArea })
    : null;

  return {
    isManual,
    districtName,
    isDhakaSubArea,
    resolvedZone
  };
}

function populateDistrictDropdown() {
  const selectEl = document.getElementById('customer-district-select');
  const subAreaLabel = document.getElementById('dhaka-sub-area-label');
  if (!selectEl || !deliveryData) return;

  const districts = Array.isArray(deliveryData.districts) ? deliveryData.districts : [];
  const byDivision = new Map();

  districts.forEach((entry) => {
    const division = entry.division || 'Bangladesh';
    if (!byDivision.has(division)) byDivision.set(division, []);
    byDivision.get(division).push(entry);
  });

  const groupsHtml = [];
  for (const [division, list] of byDivision.entries()) {
    const optionsHtml = list
      .map((d) => `<option value="${escapeHtml(d.name)}">${escapeHtml(d.name)}</option>`)
      .join('');
    groupsHtml.push(`<optgroup label="${escapeHtml(division)} Division">${optionsHtml}</optgroup>`);
  }

  const manualOption = deliveryData.allowManualDistrictInput !== false
    ? `<option value="${MANUAL_DISTRICT_VALUE}">Other / Enter District Manually</option>`
    : '';

  selectEl.innerHTML = `
    <option value="">Select your district...</option>
    ${groupsHtml.join('')}
    ${manualOption}
  `;

  if (subAreaLabel && Array.isArray(deliveryData.dhakaSubAreas) && deliveryData.dhakaSubAreas.length > 0) {
    subAreaLabel.textContent = `My delivery address is in a Dhaka Sub-Area (${deliveryData.dhakaSubAreas.join(', ')})`;
  }
}

function syncDistrictConditionalFields() {
  const selectEl = document.getElementById('customer-district-select');
  const subAreaWrap = document.getElementById('dhaka-sub-area-wrap');
  const subAreaCheckbox = document.getElementById('dhaka-sub-area-checkbox');
  const manualWrap = document.getElementById('manual-district-wrap');

  if (!selectEl) return;
  const val = selectEl.value;
  const isDhaka = val.toLowerCase() === 'dhaka';
  const isManual = val === MANUAL_DISTRICT_VALUE;

  if (subAreaWrap) {
    subAreaWrap.classList.toggle('is-hidden', !isDhaka);
    if (!isDhaka && subAreaCheckbox) {
      subAreaCheckbox.checked = false;
    }
  }

  if (manualWrap) {
    manualWrap.classList.toggle('is-hidden', !isManual);
  }
}

function renderUnavailableSection(unavailableItems) {
  const panel = document.getElementById('cart-unavailable-panel');
  const listEl = document.getElementById('cart-unavailable-list');
  if (!panel || !listEl) return;

  if (!unavailableItems || unavailableItems.length === 0) {
    panel.classList.add('is-hidden');
    listEl.innerHTML = '';
    return;
  }

  listEl.innerHTML = unavailableItems.map((entry) => {
    const title = entry.product ? entry.product.name : `Product ID: ${entry.productId}`;
    const reasonText = entry.reason === 'out_of_stock'
      ? 'Currently Out of Stock'
      : 'No longer listed in the live catalog';

    return `
      <div class="unavailable-row">
        <div>
          <strong>${escapeHtml(title)}</strong>
          <div style="font-size: var(--text-xs);">
            Variant: ${escapeHtml(entry.variant)} &middot; Qty: ${entry.quantity} &middot; <strong>${escapeHtml(reasonText)}</strong>
          </div>
        </div>
        <button
          type="button"
          class="cart-remove-btn"
          data-remove-unavailable-id="${escapeHtml(entry.productId)}"
          data-remove-unavailable-variant="${escapeHtml(entry.variant)}"
        >
          Remove
        </button>
      </div>
    `;
  }).join('');

  listEl.querySelectorAll('[data-remove-unavailable-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      removeFromCart(btn.dataset.removeUnavailableId, btn.dataset.removeUnavailableVariant);
      showToast('Removed unavailable item from cart');
    });
  });

  panel.classList.remove('is-hidden');
}

function buildMoqNudgeHtml(item) {
  const product = item.product;
  if (
    !product.wholesale_available ||
    !Array.isArray(product.wholesale_tiers) ||
    product.wholesale_tiers.length === 0 ||
    item.isWholesaleApplied
  ) {
    return '';
  }

  const sortedTiers = [...product.wholesale_tiers].sort((a, b) => Number(a.min_qty) - Number(b.min_qty));
  const firstTier = sortedTiers[0];
  const minQty = Number(firstTier.min_qty);
  if (!Number.isFinite(minQty) || item.quantity >= minQty) return '';

  const needed = minQty - item.quantity;
  return `
    <div class="cart-moq-nudge">
      <span>Add ${needed} more unit${needed === 1 ? '' : 's'} to unlock wholesale pricing (${formatCurrency(firstTier.unit_price, currencySymbol)}/unit at MOQ ${minQty}).</span>
      <button
        type="button"
        class="btn btn-primary btn-sm"
        data-jump-moq="${minQty}"
      >
        Set Qty to ${minQty}
      </button>
    </div>
  `;
}

function renderCartItemsList(items) {
  const listEl = document.getElementById('cart-items-list');
  const headingCount = document.getElementById('cart-heading-count');
  if (!listEl) return;

  const totalQty = items.reduce((sum, item) => sum + item.quantity, 0);
  if (headingCount) headingCount.textContent = String(totalQty);

  listEl.innerHTML = items.map((item, idx) => {
    const thumb = escapeHtml(getSafeImagePath(item.product.images));
    const detailUrl = `product.html?slug=${encodeURIComponent(item.product.slug)}`;
    const tierBadge = item.isWholesaleApplied
      ? '<span class="badge badge-teal">Wholesale Tier Applied</span>'
      : '';
    const errId = `qty-err-${idx}`;

    return `
      <article
        class="cart-item-row"
        data-cart-row
        data-product-id="${escapeHtml(item.productId)}"
        data-variant="${escapeHtml(item.variant)}"
      >
        <a class="cart-item-thumb-link" href="${detailUrl}">
          <img
            class="cart-item-thumb"
            src="${thumb}"
            alt="${escapeHtml(item.product.name)}"
            width="92"
            height="92"
            loading="lazy"
            onerror="this.onerror=null;this.src='assets/images/products/no-image.svg';"
          />
        </a>

        <div class="cart-item-content">
          <div class="cart-item-top">
            <h3 class="cart-item-title">
              <a href="${detailUrl}">${escapeHtml(item.product.name)}</a>
            </h3>
            <div class="cart-item-meta">
              <span>SKU: ${escapeHtml(item.product.sku || 'N/A')}</span>
              <span>&middot;</span>
              <span>Variant: <strong>${escapeHtml(item.variant)}</strong></span>
            </div>
          </div>

          <div class="cart-item-unit-row">
            <span>Unit Price: <strong>${formatCurrency(item.unitPrice, currencySymbol)}</strong></span>
            ${tierBadge}
          </div>

          ${buildMoqNudgeHtml(item)}

          <div class="cart-item-bottom">
            <div class="cart-qty-group">
              <div class="cart-qty-control" aria-label="Quantity controls for ${escapeHtml(item.product.name)}">
                <button type="button" data-qty-dec aria-label="Decrease quantity of ${escapeHtml(item.product.name)}">-</button>
                <input
                  type="number"
                  min="1"
                  max="${MAX_CART_QUANTITY}"
                  step="1"
                  inputmode="numeric"
                  value="${item.quantity}"
                  data-qty-input
                  aria-label="Quantity for ${escapeHtml(item.product.name)}"
                  aria-describedby="${errId}"
                />
                <button type="button" data-qty-inc aria-label="Increase quantity of ${escapeHtml(item.product.name)}">+</button>
              </div>
              <span id="${errId}" class="form-error" role="alert" data-qty-error></span>
            </div>

            <div class="cart-item-subtotal-col">
              <span class="cart-item-line-total">${formatCurrency(item.lineTotal, currencySymbol)}</span>
              <button
                type="button"
                class="cart-remove-btn"
                data-remove-row
                aria-label="Remove ${escapeHtml(item.product.name)} from cart"
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      </article>
    `;
  }).join('');

  listEl.querySelectorAll('[data-cart-row]').forEach((row) => {
    const productId = row.dataset.productId;
    const variant = row.dataset.variant;
    const matchedItem = items.find((i) => i.productId === productId && i.variant === variant);
    if (!matchedItem) return;

    const inputEl = row.querySelector('[data-qty-input]');
    const errorEl = row.querySelector('[data-qty-error]');

    const applyQty = (nextValue) => {
      const parsed = parseValidQuantity(nextValue);
      if (parsed === null) {
        if (inputEl) inputEl.setAttribute('aria-invalid', 'true');
        if (errorEl) {
          errorEl.textContent = `Enter a whole number between 1 and ${MAX_CART_QUANTITY}.`;
        }
        return false;
      }
      if (inputEl) inputEl.removeAttribute('aria-invalid');
      if (errorEl) errorEl.textContent = '';
      if (parsed !== matchedItem.quantity) {
        updateCartQuantity(productId, variant, parsed);
      } else if (inputEl) {
        inputEl.value = String(parsed);
      }
      return true;
    };

    row.querySelector('[data-qty-dec]')?.addEventListener('click', () => {
      if (matchedItem.quantity <= 1) {
        removeFromCart(productId, variant);
        showToast(`Removed "${matchedItem.product.name}" from cart`);
      } else {
        updateCartQuantity(productId, variant, matchedItem.quantity - 1);
      }
    });

    row.querySelector('[data-qty-inc]')?.addEventListener('click', () => {
      if (matchedItem.quantity >= MAX_CART_QUANTITY) {
        if (errorEl) errorEl.textContent = `Maximum quantity per line is ${MAX_CART_QUANTITY}.`;
        return;
      }
      updateCartQuantity(productId, variant, matchedItem.quantity + 1);
    });

    inputEl?.addEventListener('input', () => {
      const parsed = parseValidQuantity(inputEl.value);
      if (parsed === null) {
        inputEl.setAttribute('aria-invalid', 'true');
        if (errorEl) {
          errorEl.textContent = `Enter a whole number between 1 and ${MAX_CART_QUANTITY}.`;
        }
      } else {
        inputEl.removeAttribute('aria-invalid');
        if (errorEl) errorEl.textContent = '';
      }
    });

    inputEl?.addEventListener('change', () => {
      applyQty(inputEl.value);
    });

    row.querySelector('[data-jump-moq]')?.addEventListener('click', (event) => {
      const moqQty = parseValidQuantity(event.currentTarget.dataset.jumpMoq);
      if (moqQty !== null) {
        updateCartQuantity(productId, variant, moqQty);
        showToast(`Quantity updated to MOQ (${moqQty})`);
      }
    });

    row.querySelector('[data-remove-row]')?.addEventListener('click', () => {
      removeFromCart(productId, variant);
      showToast(`Removed "${matchedItem.product.name}" from cart`);
    });
  });
}

function renderOrderSummary(hydratedCart, districtInfo) {
  const qtyEl = document.getElementById('summary-total-qty');
  const subtotalEl = document.getElementById('summary-subtotal');
  const deliveryLabelEl = document.getElementById('summary-delivery-label');
  const deliveryValEl = document.getElementById('summary-delivery-value');
  const totalLabelEl = document.getElementById('summary-total-label');
  const totalValEl = document.getElementById('summary-total-value');
  const zonePillEl = document.getElementById('summary-zone-pill');

  if (qtyEl) qtyEl.textContent = String(hydratedCart.totalQuantity);
  if (subtotalEl) subtotalEl.textContent = formatCurrency(hydratedCart.subtotal, currencySymbol);

  const discountRow = document.getElementById('summary-discount-row');
  const discountCodeEl = document.getElementById('summary-discount-code');
  const discountValEl = document.getElementById('summary-discount-value');
  const couponInput = document.getElementById('promo-code-input');
  const couponRemoveBtn = document.getElementById('promo-remove-btn');
  const couponStatus = document.getElementById('promo-status-msg');

  if (hydratedCart.appliedCoupon && hydratedCart.couponDiscount > 0) {
    discountRow?.classList.remove('is-hidden');
    if (discountCodeEl) discountCodeEl.textContent = hydratedCart.appliedCoupon.code;
    if (discountValEl) discountValEl.textContent = `-${formatCurrency(hydratedCart.couponDiscount, currencySymbol)}`;
    if (couponInput && !couponInput.value) couponInput.value = hydratedCart.appliedCoupon.code;
    couponRemoveBtn?.classList.remove('is-hidden');
    if (couponStatus) {
      couponStatus.textContent = `Applied: ${hydratedCart.appliedCoupon.label || hydratedCart.appliedCoupon.code}`;
      couponStatus.className = 'form-hint promo-ok';
    }
  } else {
    discountRow?.classList.add('is-hidden');
    couponRemoveBtn?.classList.add('is-hidden');
  }

  const zone = districtInfo.resolvedZone;
  if (zone) {
    if (deliveryLabelEl) deliveryLabelEl.textContent = `Delivery (${zone.label})`;
    if (hydratedCart.deliveryCharge !== null) {
      if (deliveryValEl) deliveryValEl.textContent = formatCurrency(hydratedCart.deliveryCharge, currencySymbol);
      if (totalLabelEl) totalLabelEl.textContent = 'Estimated Total';
      if (totalValEl) totalValEl.textContent = formatCurrency(hydratedCart.total, currencySymbol);
    } else {
      if (deliveryValEl) deliveryValEl.textContent = 'To be confirmed on WhatsApp';
      if (totalLabelEl) totalLabelEl.textContent = 'Items Subtotal';
      if (totalValEl) totalValEl.textContent = `${formatCurrency(hydratedCart.subtotal, currencySymbol)} + delivery`;
    }

    if (zonePillEl) {
      const timeframeNote =
        zone.estimatedNote && !String(zone.estimatedNote).startsWith('[EDIT:')
          ? ` &middot; ${escapeHtml(zone.estimatedNote)}`
          : '';
      const areaDisplay = districtInfo.isDhakaSubArea
        ? `${districtInfo.districtName} (Sub-Area)`
        : districtInfo.districtName;
      zonePillEl.innerHTML = `
        <strong>Delivery Zone:</strong> ${escapeHtml(zone.label)} for <strong>${escapeHtml(areaDisplay)}</strong>${timeframeNote}.
      `;
    }
  } else {
    if (deliveryLabelEl) deliveryLabelEl.textContent = 'Delivery Charge';
    if (deliveryValEl) deliveryValEl.textContent = 'Select district below';
    if (totalLabelEl) totalLabelEl.textContent = 'Items Subtotal';
    if (totalValEl) totalValEl.textContent = formatCurrency(hydratedCart.subtotal, currencySymbol);
    if (zonePillEl) {
      zonePillEl.textContent = 'Select your delivery district below to check Bangladesh delivery coverage.';
    }
  }
}

async function renderCartPage() {
  const loadingEl = document.getElementById('cart-loading-state');
  const emptyEl = document.getElementById('cart-empty-state');
  const activeLayout = document.getElementById('cart-active-layout');

  const districtInfo = getSelectedDistrictInfo();

  try {
    const hydratedCart = await getHydratedCart(districtInfo.resolvedZone);
    latestHydratedCart = hydratedCart;

    if (loadingEl) loadingEl.classList.add('is-hidden');

    renderUnavailableSection(hydratedCart.unavailableItems);

    if (hydratedCart.items.length === 0) {
      if (activeLayout) activeLayout.classList.add('is-hidden');
      if (emptyEl) emptyEl.classList.remove('is-hidden');
      return;
    }

    if (emptyEl) emptyEl.classList.add('is-hidden');
    if (activeLayout) activeLayout.classList.remove('is-hidden');

    renderCartItemsList(hydratedCart.items);
    renderOrderSummary(hydratedCart, districtInfo);
  } catch (err) {
    console.error('Cart render error:', err);
    if (loadingEl) {
      loadingEl.innerHTML = `
        <div class="notice-box notice-danger">
          Unable to load cart details. Please refresh the page or ensure the site is served over HTTP/HTTPS.
        </div>
      `;
    }
  }
}

function validateCheckoutFormAndBuildMessage(form) {
  clearFormErrors(form);

  if (!latestHydratedCart || latestHydratedCart.items.length === 0) {
    showToast('Your cart has no available items to order.');
    return null;
  }

  // Check if any quantity input currently shows an invalid number
  const invalidQtyInput = document.querySelector('#cart-items-list input[aria-invalid="true"]');
  if (invalidQtyInput) {
    invalidQtyInput.focus();
    showToast('Please fix the invalid quantity before continuing.');
    return null;
  }

  const districtInfo = getSelectedDistrictInfo();
  const rules = [
    { name: 'customerName', required: true, minLength: 2, label: 'Full Name' },
    { name: 'customerPhone', required: true, type: 'bd-phone', label: 'Mobile Number' },
    { name: 'districtSelect', required: true, label: 'Delivery District' },
    { name: 'customerAddress', required: true, minLength: 8, label: 'Full Delivery Address' }
  ];

  if (districtInfo.isManual) {
    rules.push({ name: 'districtManual', required: true, minLength: 2, label: 'District / Area Name' });
  }

  const isValid = validateForm(form, rules);
  if (!isValid) return null;

  if (!districtInfo.districtName) {
    const targetField = districtInfo.isManual
      ? form.elements.namedItem('districtManual')
      : form.elements.namedItem('districtSelect');
    setFieldError(targetField, 'Please select or enter your delivery district.');
    targetField?.focus();
    return null;
  }

  const customer = {
    name: form.elements.namedItem('customerName').value.trim(),
    phone: form.elements.namedItem('customerPhone').value.trim(),
    address: form.elements.namedItem('customerAddress').value.trim(),
    notes: form.elements.namedItem('customerNotes')?.value.trim() || ''
  };

  const displayDistrict = districtInfo.isDhakaSubArea
    ? `${districtInfo.districtName} (Dhaka Sub-Area)`
    : districtInfo.districtName;

  const rawNote = districtInfo.resolvedZone?.estimatedNote || '';
  const deliveryNote = rawNote && !String(rawNote).startsWith('[EDIT:') ? rawNote : '';
  const deliveryArea = {
    district: displayDistrict,
    zoneLabel: districtInfo.resolvedZone ? districtInfo.resolvedZone.label : 'Bangladesh',
    deliveryNote
  };

  const paymentRadio = form.querySelector('input[name="paymentMethod"]:checked');
  const paymentMethod = paymentRadio ? paymentRadio.value : 'Cash on Delivery (Inspect in front of rider)';
  const orderId = generateOrderId('BNX');

  const message = formatCartOrderMessage({
    hydratedCart: latestHydratedCart,
    customer,
    deliveryArea,
    orderId,
    paymentMethod,
    currencySymbol
  });

  return {
    orderId,
    paymentMethod,
    customer,
    deliveryArea,
    hydratedCart: latestHydratedCart,
    message
  };
}

async function copyOrderText(message) {
  const statusEl = document.getElementById('cart-copy-status');
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function' && window.isSecureContext) {
      await navigator.clipboard.writeText(message);
      if (statusEl) {
        statusEl.textContent = 'Order message copied! Paste it into WhatsApp to send your order request to BuyNex BD.';
      }
      showToast('Order message copied to clipboard');
      return true;
    }
  } catch {
    // Fall through to modal fallback
  }

  // Fallback: open the accessible WhatsApp/Copy modal so user can always copy manually
  await dispatchViaWhatsApp({
    title: 'Copy or Send Order Request via WhatsApp',
    message
  });
  return false;
}

function bindStaticControls() {
  const districtSelect = document.getElementById('customer-district-select');
  const subAreaCheckbox = document.getElementById('dhaka-sub-area-checkbox');
  const manualInput = document.getElementById('customer-district-manual');
  const clearTrigger = document.getElementById('clear-cart-trigger');
  const clearBar = document.getElementById('clear-confirm-bar');
  const confirmClearBtn = document.getElementById('confirm-clear-cart-btn');
  const cancelClearBtn = document.getElementById('cancel-clear-cart-btn');
  const removeAllUnavailableBtn = document.getElementById('remove-all-unavailable-btn');
  const checkoutForm = document.getElementById('cart-checkout-form');
  const copyBtn = document.getElementById('copy-order-message-btn');

  districtSelect?.addEventListener('change', () => {
    syncDistrictConditionalFields();
    renderCartPage();
  });

  subAreaCheckbox?.addEventListener('change', () => {
    renderCartPage();
  });

  let manualTimer = null;
  manualInput?.addEventListener('input', () => {
    window.clearTimeout(manualTimer);
    manualTimer = window.setTimeout(() => renderCartPage(), 180);
  });

  clearTrigger?.addEventListener('click', () => {
    clearBar?.classList.remove('is-hidden');
    confirmClearBtn?.focus();
  });

  cancelClearBtn?.addEventListener('click', () => {
    clearBar?.classList.add('is-hidden');
    clearTrigger?.focus();
  });

  confirmClearBtn?.addEventListener('click', () => {
    clearBar?.classList.add('is-hidden');
    clearCart();
    showToast('Shopping cart cleared');
  });

  removeAllUnavailableBtn?.addEventListener('click', () => {
    if (latestHydratedCart?.unavailableItems?.length) {
      removeUnavailableItems(latestHydratedCart.unavailableItems);
      showToast('Unavailable items removed from cart');
    }
  });

  // Promo Code Apply / Remove
  document.getElementById('promo-apply-btn')?.addEventListener('click', async () => {
    const input = document.getElementById('promo-code-input');
    const statusEl = document.getElementById('promo-status-msg');
    if (!input || !latestHydratedCart) return;
    const result = await validateCouponCode(input.value, latestHydratedCart.subtotal);
    if (result.valid) {
      setActiveCouponCode(result.coupon.code);
      if (statusEl) {
        statusEl.textContent = result.message;
        statusEl.className = 'form-hint promo-ok';
      }
      showToast(`Promo code ${result.coupon.code} applied!`);
    } else {
      if (statusEl) {
        statusEl.textContent = result.message;
        statusEl.className = 'form-hint promo-err';
      }
    }
  });

  document.getElementById('promo-remove-btn')?.addEventListener('click', () => {
    clearCouponCode();
    const input = document.getElementById('promo-code-input');
    const statusEl = document.getElementById('promo-status-msg');
    if (input) input.value = '';
    if (statusEl) { statusEl.textContent = 'Promo code removed.'; statusEl.className = 'form-hint'; }
    showToast('Promo code removed');
  });

  // Payment method note highlight
  checkoutForm?.querySelectorAll('input[name="paymentMethod"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      const noteEl = document.getElementById('payment-method-note');
      if (noteEl) noteEl.textContent = radio.dataset.note || '';
    });
  });

  // Primary 1-Page Express Checkout Submit (Order ID + Google Sheet Logging + Confirmation Card + WhatsApp option)
  checkoutForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const bundle = validateCheckoutFormAndBuildMessage(checkoutForm);
    if (!bundle) return;

    const submitBtn = document.getElementById('place-express-order-btn');
    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Processing Order...'; }

    trackInitiateCheckout({
      total: bundle.hydratedCart.total,
      totalQty: bundle.hydratedCart.totalQuantity,
      items: bundle.hydratedCart.items
    });

    const itemsSummary = bundle.hydratedCart.items
      .map((i) => `${i.product.name} (${i.variant}) x${i.quantity}`)
      .join(' | ');

    const webhookResult = await submitToOrderWebhook({
      type: 'order',
      orderId: bundle.orderId,
      customerName: bundle.customer.name,
      phone: bundle.customer.phone,
      district: bundle.deliveryArea.district,
      zoneLabel: bundle.deliveryArea.zoneLabel,
      address: bundle.customer.address,
      paymentMethod: bundle.paymentMethod,
      itemsSummary,
      totalQty: bundle.hydratedCart.totalQuantity,
      subtotal: bundle.hydratedCart.subtotal,
      couponCode: bundle.hydratedCart.appliedCoupon?.code || '',
      discount: bundle.hydratedCart.couponDiscount || 0,
      deliveryCharge: bundle.hydratedCart.deliveryCharge,
      total: bundle.hydratedCart.total,
      notes: bundle.customer.notes
    });

    saveLocalOrderReceipt({
      orderId: bundle.orderId,
      customerName: bundle.customer.name,
      phone: bundle.customer.phone,
      district: bundle.deliveryArea.district,
      paymentMethod: bundle.paymentMethod,
      itemsSummary,
      total: bundle.hydratedCart.total,
      status: 'Order Confirmed',
      courierNote: webhookResult.ok
        ? 'Order logged in BuyNex BD system — our team will confirm dispatch shortly.'
        : 'Order prepared — tap Confirm on WhatsApp below for immediate confirmation.',
      syncedToSheet: Boolean(webhookResult.ok)
    });

    trackPurchase({
      orderId: bundle.orderId,
      total: bundle.hydratedCart.total,
      items: bundle.hydratedCart.items
    });

    if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Place Express Order (Get Order ID)'; }

    const receiptPanel = document.getElementById('express-order-receipt');
    if (receiptPanel) {
      const waPhone = sanitizeWhatsAppNumber(window.__buynexSiteConfig?.contact?.whatsappNumber || '8801603896597');
      const waHref = buildWhatsAppUrl(waPhone, bundle.message);
      receiptPanel.innerHTML = `
        <div class="order-receipt-card">
          <div class="order-receipt-top">
            <span class="badge badge-teal">Order ID: ${escapeHtml(bundle.orderId)}</span>
            <span class="badge ${webhookResult.ok ? 'badge-aqua' : 'badge-orange'}">${webhookResult.ok ? 'Logged Automatically' : 'WhatsApp Confirmation Ready'}</span>
          </div>
          <h3>Thank you, ${escapeHtml(bundle.customer.name)}! Your Order Request is Ready.</h3>
          <p>
            <strong>Order Reference:</strong> <code>${escapeHtml(bundle.orderId)}</code> &middot;
            <strong>Estimated Total:</strong> ${formatCurrency(bundle.hydratedCart.total, currencySymbol)} &middot;
            <strong>Payment:</strong> ${escapeHtml(bundle.paymentMethod)}
          </p>
          <p class="form-hint" style="margin-bottom: var(--space-4);">
            ${webhookResult.ok
              ? 'Your order has been automatically logged with BuyNex BD. You can also send it on WhatsApp for fastest dispatch confirmation, or track it anytime using your Order ID.'
              : 'Tap the WhatsApp button below to send this Order ID directly to BuyNex BD for immediate stock & delivery confirmation.'}
          </p>
          <div class="order-receipt-actions">
            <a href="${escapeHtml(waHref)}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp btn-lg">Confirm Order on WhatsApp &rarr;</a>
            <a href="track.html?orderId=${encodeURIComponent(bundle.orderId)}" class="btn btn-primary">Track Order Status</a>
            <button type="button" id="receipt-copy-btn" class="btn btn-outline">Copy Order Summary</button>
          </div>
        </div>
      `;
      receiptPanel.classList.remove('is-hidden');
      receiptPanel.scrollIntoView({ behavior: 'smooth', block: 'center' });
      receiptPanel.querySelector('#receipt-copy-btn')?.addEventListener('click', () => copyOrderText(bundle.message));
      if (webhookResult.ok) {
        clearCart();
      }
    } else {
      await dispatchViaWhatsApp({
        title: `Confirm Order ${bundle.orderId} via WhatsApp`,
        message: bundle.message,
        triggerEl: submitBtn
      });
    }
  });

  // Direct Quick WhatsApp button
  document.getElementById('send-whatsapp-order-btn')?.addEventListener('click', async () => {
    if (!checkoutForm) return;
    const bundle = validateCheckoutFormAndBuildMessage(checkoutForm);
    if (!bundle) return;
    saveLocalOrderReceipt({
      orderId: bundle.orderId,
      customerName: bundle.customer.name,
      phone: bundle.customer.phone,
      district: bundle.deliveryArea.district,
      paymentMethod: bundle.paymentMethod,
      itemsSummary: bundle.hydratedCart.items.map((i) => `${i.product.name} (${i.variant}) x${i.quantity}`).join(' | '),
      total: bundle.hydratedCart.total,
      status: 'Order Confirmed',
      courierNote: 'Sent via WhatsApp — awaiting confirmation'
    });
    await dispatchViaWhatsApp({
      title: `Send Order ${bundle.orderId} via WhatsApp`,
      message: bundle.message,
      triggerEl: document.getElementById('send-whatsapp-order-btn')
    });
  });

  copyBtn?.addEventListener('click', async () => {
    if (!checkoutForm) return;
    const bundle = validateCheckoutFormAndBuildMessage(checkoutForm);
    if (!bundle) return;
    await copyOrderText(bundle.message);
  });
}

async function initCartPage() {
  const config = await initSiteLayout();
  window.__buynexSiteConfig = config;
  currencySymbol = config?.brand?.currencySymbol || '৳';

  try {
    deliveryData = await getDeliveryAreas();
    populateDistrictDropdown();
    syncDistrictConditionalFields();
  } catch (err) {
    console.error('Unable to load delivery-areas.json:', err);
  }

  bindStaticControls();
  await renderCartPage();

  subscribeCart(() => {
    renderCartPage();
  });
}

initCartPage();
