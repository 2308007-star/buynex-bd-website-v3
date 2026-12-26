/**
 * BuyNex BD — Meta Pixel & Google Analytics 4 (GA4) E-Commerce Tracker (v10)
 * Dormant with zero network overhead until metaPixelId / ga4MeasurementId are set in data/site-config.json.
 */

let initialized = false;
let hasPixel = false;
let hasGa4 = false;

export function initAnalytics(config) {
  if (initialized) return;
  initialized = true;

  const pixelId = String(config?.analytics?.metaPixelId || '').trim();
  const ga4Id = String(config?.analytics?.ga4MeasurementId || '').trim();

  if (pixelId && /^[0-9]+$/.test(pixelId)) {
    hasPixel = true;
    (function (f, b, e, v, n, t, s) {
      if (f.fbq) return;
      n = f.fbq = function () {
        n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments);
      };
      if (!f._fbq) f._fbq = n;
      n.push = n;
      n.loaded = true;
      n.version = '2.0';
      n.queue = [];
      t = b.createElement(e);
      t.async = true;
      t.src = v;
      s = b.getElementsByTagName(e)[0];
      s.parentNode.insertBefore(t, s);
    })(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
    window.fbq('init', pixelId);
    window.fbq('track', 'PageView');
  }

  if (ga4Id && /^G-[A-Z0-9]+$/i.test(ga4Id)) {
    hasGa4 = true;
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ga4Id)}`;
    document.head.appendChild(script);
    window.dataLayer = window.dataLayer || [];
    window.gtag = function gtag() {
      window.dataLayer.push(arguments);
    };
    window.gtag('js', new Date());
    window.gtag('config', ga4Id);
  }
}

export function trackViewContent(product, price) {
  if (!product) return;
  if (hasPixel && typeof window.fbq === 'function') {
    window.fbq('track', 'ViewContent', {
      content_ids: [product.sku || product.id],
      content_name: product.name,
      content_category: product.category || '',
      content_type: 'product',
      value: Number(price) || 0,
      currency: 'BDT'
    });
  }
  if (hasGa4 && typeof window.gtag === 'function') {
    window.gtag('event', 'view_item', {
      currency: 'BDT',
      value: Number(price) || 0,
      items: [{ item_id: product.sku || product.id, item_name: product.name, price: Number(price) || 0 }]
    });
  }
}

export function trackAddToCart({ id, sku, name, price, quantity = 1 }) {
  const val = (Number(price) || 0) * (Number(quantity) || 1);
  if (hasPixel && typeof window.fbq === 'function') {
    window.fbq('track', 'AddToCart', {
      content_ids: [sku || id],
      content_name: name || '',
      content_type: 'product',
      value: val,
      currency: 'BDT'
    });
  }
  if (hasGa4 && typeof window.gtag === 'function') {
    window.gtag('event', 'add_to_cart', {
      currency: 'BDT',
      value: val,
      items: [{ item_id: sku || id, item_name: name || '', price: Number(price) || 0, quantity: Number(quantity) || 1 }]
    });
  }
}

export function trackInitiateCheckout({ total = 0, totalQty = 0, items = [] }) {
  if (hasPixel && typeof window.fbq === 'function') {
    window.fbq('track', 'InitiateCheckout', {
      num_items: totalQty,
      value: Number(total) || 0,
      currency: 'BDT',
      content_ids: items.map((i) => i.product?.sku || i.productId)
    });
  }
  if (hasGa4 && typeof window.gtag === 'function') {
    window.gtag('event', 'begin_checkout', {
      currency: 'BDT',
      value: Number(total) || 0,
      items: items.map((i) => ({
        item_id: i.product?.sku || i.productId,
        item_name: i.product?.name || '',
        price: Number(i.unitPrice) || 0,
        quantity: Number(i.quantity) || 1
      }))
    });
  }
}

export function trackPurchase({ orderId, total = 0, items = [] }) {
  if (hasPixel && typeof window.fbq === 'function') {
    window.fbq('track', 'Purchase', {
      value: Number(total) || 0,
      currency: 'BDT',
      content_type: 'product',
      content_ids: items.map((i) => i.product?.sku || i.productId)
    });
  }
  if (hasGa4 && typeof window.gtag === 'function') {
    window.gtag('event', 'purchase', {
      transaction_id: orderId,
      currency: 'BDT',
      value: Number(total) || 0,
      items: items.map((i) => ({
        item_id: i.product?.sku || i.productId,
        item_name: i.product?.name || '',
        price: Number(i.unitPrice) || 0,
        quantity: Number(i.quantity) || 1
      }))
    });
  }
}
