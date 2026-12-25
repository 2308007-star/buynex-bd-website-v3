/**
 * BuyNex BD — Reliable WhatsApp Dispatch & Copy Fallback
 * Avoids calling window.open() after async operations so browsers never block the action.
 * Opens an accessible review modal with a direct user-clicked "Open WhatsApp" link and
 * a Copy Message fallback, and never claims an order is confirmed automatically.
 */

import { getCachedSiteConfig, getSiteConfig } from './data-loader.js?v=9';
import { escapeHtml, formatCurrency } from './formatters.js?v=9';

export function sanitizeWhatsAppNumber(rawNumber) {
  if (!rawNumber || typeof rawNumber !== 'string') return '';
  const cleaned = rawNumber.replace(/[^0-9]/g, '');
  return cleaned.length >= 10 ? cleaned : '';
}

export function buildWhatsAppUrl(phoneDigits, message) {
  return `https://wa.me/${phoneDigits}?text=${encodeURIComponent(message)}`;
}

/**
 * Formats a retail/wholesale cart order request into a clean WhatsApp message.
 */
export function formatCartOrderMessage({ hydratedCart, customer, deliveryArea, currencySymbol = '৳' }) {
  const lines = [
    '*BuyNex BD — New Order Request*',
    '--------------------------------',
    '*Items:*'
  ];

  hydratedCart.items.forEach((item, index) => {
    const tierNote = item.isWholesaleApplied ? ' [Wholesale Tier]' : '';
    lines.push(
      `${index + 1}. ${item.product.name} (SKU: ${item.product.sku})`,
      `   Variant: ${item.variant} | Qty: ${item.quantity} x ${formatCurrency(item.unitPrice, currencySymbol)}${tierNote} = ${formatCurrency(item.lineTotal, currencySymbol)}`
    );
  });

  lines.push('--------------------------------');
  lines.push(`Total Items: ${hydratedCart.totalQuantity}`);
  lines.push(`Subtotal: ${formatCurrency(hydratedCart.subtotal, currencySymbol)}`);

  if (hydratedCart.deliveryCharge !== null) {
    const noteSuffix = deliveryArea.deliveryNote ? ` — ${deliveryArea.deliveryNote}` : '';
    lines.push(`Delivery Charge (${deliveryArea.zoneLabel}): ${formatCurrency(hydratedCart.deliveryCharge, currencySymbol)}${noteSuffix}`);
    lines.push(`Estimated Total: ${formatCurrency(hydratedCart.total, currencySymbol)}`);
  } else {
    lines.push(`Delivery Charge (${deliveryArea.zoneLabel}): To be confirmed on WhatsApp`);
    lines.push(`Items Subtotal: ${formatCurrency(hydratedCart.subtotal, currencySymbol)} (+ delivery charge)`);
  }

  lines.push('--------------------------------');
  lines.push('*Customer & Delivery Details:*');
  lines.push(`Name: ${customer.name}`);
  lines.push(`Phone: ${customer.phone}`);
  lines.push(`District / Area: ${deliveryArea.district}`);
  lines.push(`Full Address: ${customer.address}`);
  if (customer.notes) {
    lines.push(`Notes: ${customer.notes}`);
  }
  lines.push('--------------------------------');
  lines.push('Please confirm stock availability, final delivery charge, and order confirmation.');

  return lines.join('\n');
}

/**
 * Formats any inquiry form (Wholesale, Reseller, Custom Import, Contact) into a WhatsApp message.
 */
export function formatInquiryMessage(title, fields) {
  const lines = [`*BuyNex BD — ${title}*`, '--------------------------------'];
  fields.forEach(({ label, value }) => {
    if (value !== null && value !== undefined && String(value).trim() !== '') {
      lines.push(`${label}: ${String(value).trim()}`);
    }
  });
  lines.push('--------------------------------');
  lines.push('Sent from BuyNex BD website. Please review and reply on WhatsApp.');
  return lines.join('\n');
}

/**
 * Prepares the WhatsApp message and opens the accessible dispatch modal.
 * Uses a direct user-clicked <a target="_blank"> link inside the modal so popup blockers
 * cannot intercept WhatsApp launch on desktop or mobile browsers.
 */
export async function dispatchViaWhatsApp({
  title = 'Send Request via WhatsApp',
  message,
  triggerEl = null
}) {
  const lastFocused = triggerEl || document.activeElement;
  let config = getCachedSiteConfig();

  if (!config) {
    try {
      config = await getSiteConfig();
    } catch (err) {
      console.error('Unable to load site-config.json for WhatsApp dispatch:', err);
      config = null;
    }
  }

  const phoneDigits = sanitizeWhatsAppNumber(config?.contact?.whatsappNumber);
  const waUrl = phoneDigits ? buildWhatsAppUrl(phoneDigits, message) : null;

  openWhatsAppModal({
    title,
    message,
    waUrl,
    isConfigured: Boolean(waUrl),
    returnFocusEl: lastFocused
  });
}

function copyTextWithFallback(text, textareaEl) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function' && window.isSecureContext) {
    return navigator.clipboard.writeText(text).then(() => true).catch(() => copyViaTextarea(textareaEl));
  }
  return Promise.resolve(copyViaTextarea(textareaEl));
}

function copyViaTextarea(textareaEl) {
  if (!textareaEl) return false;
  try {
    textareaEl.focus();
    textareaEl.select();
    textareaEl.setSelectionRange(0, textareaEl.value.length);
    return document.execCommand('copy');
  } catch {
    return false;
  }
}

function openWhatsAppModal({ title, message, waUrl, isConfigured, returnFocusEl }) {
  let root = document.getElementById('whatsapp-modal-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'whatsapp-modal-root';
    document.body.appendChild(root);
  }

  const statusNotice = isConfigured
    ? `<div class="notice-box notice-info" style="margin-bottom: var(--space-4);">
         <strong>Important:</strong> Review your message below and click <strong>Open WhatsApp</strong> to send it. Your order or inquiry is <strong>not confirmed</strong> until you send the message in WhatsApp and receive confirmation from BuyNex BD.
       </div>`
    : `<div class="notice-box notice-warning" style="margin-bottom: var(--space-4);">
         <strong>WhatsApp number not configured yet:</strong> Update <code>contact.whatsappNumber</code> inside <code>data/site-config.json</code>. You can still copy the formatted message below and send it manually.
       </div>`;

  const openWhatsAppBtn = waUrl
    ? `<a href="${escapeHtml(waUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp" data-open-whatsapp>Open WhatsApp</a>`
    : '';

  root.innerHTML = `
    <div class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="wa-modal-title">
      <div class="modal-dialog">
        <div class="modal-header">
          <h2 class="modal-title" id="wa-modal-title">${escapeHtml(title)}</h2>
          <button type="button" class="modal-close" data-modal-close aria-label="Close dialog">&times;</button>
        </div>
        <div class="modal-body">
          ${statusNotice}
          <label for="wa-message-preview" class="form-label" style="display:block; margin-bottom: var(--space-2);">
            Prepared WhatsApp Message
          </label>
          <textarea id="wa-message-preview" class="modal-message-preview" readonly>${escapeHtml(message)}</textarea>
          <div class="modal-actions">
            ${openWhatsAppBtn}
            <button type="button" class="btn btn-primary" data-copy-message>Copy Message</button>
            <button type="button" class="btn btn-outline" data-modal-close>Close</button>
          </div>
          <p class="form-hint" id="wa-copy-status" aria-live="polite" style="margin-top: var(--space-2); margin-bottom: 0;"></p>
        </div>
      </div>
    </div>
  `;

  const closeModal = () => {
    root.innerHTML = '';
    document.removeEventListener('keydown', onKeyDown);
    if (returnFocusEl && typeof returnFocusEl.focus === 'function') {
      returnFocusEl.focus();
    }
  };

  const onKeyDown = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeModal();
    }
  };

  document.addEventListener('keydown', onKeyDown);

  root.querySelectorAll('[data-modal-close]').forEach((btn) => {
    btn.addEventListener('click', closeModal);
  });

  const backdrop = root.querySelector('.modal-backdrop');
  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) closeModal();
  });

  const copyBtn = root.querySelector('[data-copy-message]');
  const textarea = root.querySelector('#wa-message-preview');
  const statusEl = root.querySelector('#wa-copy-status');

  copyBtn.addEventListener('click', async () => {
    const copied = await copyTextWithFallback(message, textarea);
    statusEl.textContent = copied
      ? 'Message copied to clipboard. You can paste it directly into WhatsApp.'
      : 'Automatic copy was blocked by your browser. Please select the text above and copy it manually.';
  });

  const waLink = root.querySelector('[data-open-whatsapp]');
  if (waLink) {
    waLink.addEventListener('click', () => {
      statusEl.textContent = 'WhatsApp opened in a new tab. Press Send in WhatsApp and wait for BuyNex BD confirmation.';
    });
    waLink.focus();
  } else {
    copyBtn.focus();
  }
}
