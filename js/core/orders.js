/**
 * BuyNex BD — Express Order ID, Google Sheet Webhook Logging & Live Tracking (v10)
 */

import { getCachedSiteConfig, getSiteConfig } from './data-loader.js?v=10';

const RECENT_ORDERS_KEY = 'buynex_bd_recent_orders_v1';

export function generateOrderId(prefix = 'BNX') {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const rand = String(Math.floor(1000 + Math.random() * 9000));
  return `${prefix}-${yy}${mm}-${rand}`;
}

export function maskPhone(phone) {
  const digits = String(phone || '').replace(/[^0-9]/g, '');
  if (digits.length < 4) return '****';
  return `${digits.slice(0, 3)}****${digits.slice(-4)}`;
}

export function saveLocalOrderReceipt(receipt) {
  try {
    const existing = getLocalOrderReceipts();
    const filtered = existing.filter((o) => o.orderId !== receipt.orderId);
    filtered.unshift({
      orderId: receipt.orderId,
      timestamp: receipt.timestamp || new Date().toLocaleString('en-BD'),
      status: receipt.status || 'Order Confirmed',
      courierNote: receipt.courierNote || 'Order received — awaiting WhatsApp & dispatch verification',
      customerName: receipt.customerName || '',
      phoneLast4: String(receipt.phone || '').replace(/[^0-9]/g, '').slice(-4),
      phoneMasked: maskPhone(receipt.phone),
      district: receipt.district || '',
      paymentMethod: receipt.paymentMethod || 'Cash on Delivery',
      itemsSummary: receipt.itemsSummary || '',
      total: Number(receipt.total) || 0,
      syncedToSheet: Boolean(receipt.syncedToSheet)
    });
    window.localStorage.setItem(RECENT_ORDERS_KEY, JSON.stringify(filtered.slice(0, 15)));
  } catch {
    // Ignore private mode quota
  }
}

export function getLocalOrderReceipts() {
  try {
    const raw = window.localStorage.getItem(RECENT_ORDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function getWebhookUrl() {
  let cfg = getCachedSiteConfig();
  if (!cfg) {
    try { cfg = await getSiteConfig(); } catch { cfg = null; }
  }
  const url = String(cfg?.integrations?.orderWebhookUrl || '').trim();
  return /^https?:\/\//i.test(url) ? url : '';
}

/**
 * Sends an order or quote payload to Google Sheets Apps Script Web App if configured.
 * Uses text/plain JSON body so Apps Script accepts cross-origin POST cleanly without preflight failures.
 */
export async function submitToOrderWebhook(payload) {
  const url = await getWebhookUrl();
  if (!url) {
    return { configured: false, ok: false };
  }

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      return { configured: true, ok: false, status: res.status };
    }
    const data = await res.json().catch(() => ({ ok: true }));
    return { configured: true, ok: data.ok !== false, data };
  } catch (err) {
    // Fallback for opaque CORS environments
    try {
      await fetch(url, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload)
      });
      return { configured: true, ok: true, opaque: true };
    } catch {
      console.warn('Order webhook submission failed:', err);
      return { configured: true, ok: false };
    }
  }
}

/**
 * Looks up order status from Google Sheet Web App (if configured) and local recent orders.
 */
export async function lookupOrderStatus({ orderId = '', phone = '' }) {
  const cleanId = String(orderId || '').trim().toUpperCase();
  const cleanPhone = String(phone || '').replace(/[^0-9]/g, '');

  const url = await getWebhookUrl();
  if (url) {
    try {
      const qs = new URLSearchParams();
      if (cleanId) qs.set('orderId', cleanId);
      if (cleanPhone) qs.set('phone', cleanPhone);
      const res = await fetch(`${url}?${qs.toString()}`, { cache: 'no-cache' });
      if (res.ok) {
        const data = await res.json();
        if (data && Array.isArray(data.orders) && data.orders.length > 0) {
          return { source: 'sheet', orders: data.orders };
        }
      }
    } catch (err) {
      console.warn('Live sheet tracking lookup unavailable:', err);
    }
  }

  const localOrders = getLocalOrderReceipts();
  const matchedLocal = localOrders.filter((o) => {
    if (cleanId && String(o.orderId || '').toUpperCase() === cleanId) return true;
    if (!cleanId && cleanPhone.length >= 4 && o.phoneLast4 && cleanPhone.endsWith(o.phoneLast4)) return true;
    return false;
  });

  if (matchedLocal.length > 0) {
    return { source: 'local', orders: matchedLocal };
  }

  return { source: url ? 'sheet-empty' : 'not-configured', orders: [] };
}
