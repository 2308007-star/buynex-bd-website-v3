/**
 * BuyNex BD — Live Order Tracking Controller (v10)
 * Supports live Google Sheet lookup (via site-config.json -> integrations.orderWebhookUrl),
 * recent device order receipts, and 1-click WhatsApp status check.
 */

import { initSiteLayout } from '../components/layout-init.js?v=10';
import { escapeHtml, formatCurrency } from '../core/formatters.js?v=10';
import { getLocalOrderReceipts, lookupOrderStatus } from '../core/orders.js?v=10';
import { dispatchViaWhatsApp, formatInquiryMessage } from '../core/whatsapp.js?v=10';

const STAGES = [
  { key: 'confirmed', label: 'Order Confirmed', desc: 'Order received & verified' },
  { key: 'packing', label: 'Sourcing / Packing', desc: 'Quality checked & packed' },
  { key: 'courier', label: 'Handed to Courier', desc: 'On the way to your district' },
  { key: 'delivered', label: 'Delivered', desc: 'Inspect in front of rider' }
];

let currencySymbol = '৳';

function resolveStageIndex(statusText) {
  const s = String(statusText || '').toLowerCase();
  if (s.includes('deliver')) return 3;
  if (s.includes('courier') || s.includes('ship') || s.includes('transit') || s.includes('dispatch')) return 2;
  if (s.includes('pack') || s.includes('sourc') || s.includes('process')) return 1;
  return 0;
}

function renderOrderCard(order, source) {
  const stageIdx = resolveStageIndex(order.status);
  const isCancelled = /cancel|return/i.test(String(order.status || ''));

  const stepsHtml = STAGES.map((st, idx) => {
    const done = !isCancelled && idx <= stageIdx;
    const current = !isCancelled && idx === stageIdx;
    return `
      <div class="track-step ${done ? 'is-done' : ''} ${current ? 'is-current' : ''}">
        <div class="track-step-dot">${done ? '✓' : idx + 1}</div>
        <div class="track-step-label">
          <strong>${escapeHtml(st.label)}</strong>
          <span>${escapeHtml(st.desc)}</span>
        </div>
      </div>
    `;
  }).join('');

  return `
    <article class="track-result-card">
      <div class="track-result-header">
        <div>
          <span class="badge badge-teal">Order ID: ${escapeHtml(order.orderId)}</span>
          <span class="badge ${isCancelled ? 'badge-sale' : 'badge-aqua'}">${escapeHtml(order.status || 'Order Confirmed')}</span>
          ${source === 'sheet' ? '<span class="badge badge-teal">Live Synced</span>' : '<span class="badge badge-orange">Device Receipt</span>'}
        </div>
        ${order.timestamp ? `<span class="track-date">${escapeHtml(order.timestamp)}</span>` : ''}
      </div>

      ${!isCancelled ? `<div class="track-stepper">${stepsHtml}</div>` : `<div class="notice-box notice-danger">Order Status: <strong>${escapeHtml(order.status)}</strong></div>`}

      <div class="track-meta-grid">
        <div><span>Customer</span><strong>${escapeHtml(order.customerName || '—')}</strong></div>
        <div><span>District</span><strong>${escapeHtml(order.district || '—')}</strong></div>
        <div><span>Payment</span><strong>${escapeHtml(order.paymentMethod || 'Cash on Delivery')}</strong></div>
        <div><span>Estimated Total</span><strong>${formatCurrency(order.total || 0, currencySymbol)}</strong></div>
      </div>

      ${order.itemsSummary ? `<div class="track-items-box"><strong>Items:</strong> ${escapeHtml(order.itemsSummary)}</div>` : ''}
      ${order.courierNote ? `<div class="notice-box notice-info" style="margin-top: var(--space-3); margin-bottom: 0;"><strong>Latest Update:</strong> ${escapeHtml(order.courierNote)}</div>` : ''}

      <div class="track-card-actions">
        <button type="button" class="btn btn-whatsapp btn-sm" data-track-wa="${escapeHtml(order.orderId)}">
          Ask Live Courier Update on WhatsApp
        </button>
      </div>
    </article>
  `;
}

async function runLookup(queryRaw) {
  const resultsEl = document.getElementById('track-results-root');
  if (!resultsEl) return;

  const q = String(queryRaw || '').trim();
  if (!q) {
    resultsEl.innerHTML = `<div class="notice-box notice-info">Please enter your Order ID (e.g. <strong>BNX-2612-4821</strong>) or phone number.</div>`;
    return;
  }

  resultsEl.innerHTML = `<div class="empty-state"><p>Checking order status...</p></div>`;

  const isPhone = /^[+0-9\s-]{6,}$/.test(q) && !/BNX/i.test(q);
  const res = await lookupOrderStatus(isPhone ? { phone: q } : { orderId: q });

  if (res.orders.length === 0) {
    resultsEl.innerHTML = `
      <div class="empty-state">
        <h2 class="empty-state-title">No Order Found for "${escapeHtml(q)}"</h2>
        <p class="empty-state-text">
          If you placed your order directly on WhatsApp or from another device, tap the button below and our support team will reply with your live parcel tracking update right away.
        </p>
        <button type="button" class="btn btn-whatsapp btn-lg" id="track-fallback-wa">Check "${escapeHtml(q)}" on WhatsApp</button>
      </div>
    `;
    document.getElementById('track-fallback-wa')?.addEventListener('click', (e) => {
      const msg = formatInquiryMessage('Order Status Check', [
        { label: 'Order ID / Phone', value: q },
        { label: 'Request', value: 'Please share the current status and courier tracking update for my BuyNex BD order.' }
      ]);
      dispatchViaWhatsApp({ title: 'Check Order Status on WhatsApp', message: msg, triggerEl: e.currentTarget });
    });
    return;
  }

  resultsEl.innerHTML = res.orders.map((o) => renderOrderCard(o, res.source)).join('');
  resultsEl.querySelectorAll('[data-track-wa]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const oid = btn.dataset.trackWa;
      const msg = formatInquiryMessage('Live Order Tracking Request', [
        { label: 'Order ID', value: oid },
        { label: 'Request', value: 'Please share my latest parcel/courier update.' }
      ]);
      dispatchViaWhatsApp({ title: `Track ${oid} on WhatsApp`, message: msg, triggerEl: e.currentTarget });
    });
  });
}

function renderRecentDeviceOrders() {
  const wrap = document.getElementById('recent-orders-wrap');
  const list = document.getElementById('recent-orders-list');
  if (!wrap || !list) return;
  const recent = getLocalOrderReceipts();
  if (recent.length === 0) {
    wrap.classList.add('is-hidden');
    return;
  }
  wrap.classList.remove('is-hidden');
  list.innerHTML = recent.slice(0, 5).map((o) => `
    <button type="button" class="recent-order-chip" data-pick-order="${escapeHtml(o.orderId)}">
      <strong>${escapeHtml(o.orderId)}</strong>
      <span>${formatCurrency(o.total, currencySymbol)} &middot; ${escapeHtml(o.status)}</span>
    </button>
  `).join('');

  list.querySelectorAll('[data-pick-order]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const input = document.getElementById('track-query-input');
      if (input) input.value = btn.dataset.pickOrder;
      runLookup(btn.dataset.pickOrder);
    });
  });
}

async function initTrackPage() {
  const config = await initSiteLayout();
  currencySymbol = config?.brand?.currencySymbol || '৳';

  renderRecentDeviceOrders();

  const form = document.getElementById('track-order-form');
  const input = document.getElementById('track-query-input');
  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    runLookup(input?.value || '');
  });

  const params = new URLSearchParams(window.location.search);
  const prefillId = (params.get('orderId') || '').trim();
  if (prefillId && input) {
    input.value = prefillId;
    runLookup(prefillId);
  }
}

initTrackPage();
