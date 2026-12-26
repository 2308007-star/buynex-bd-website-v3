/**
 * BuyNex BD — JSON & Optional Google Sheet CSV Data Loader (v10)
 * Strictly loads live data files only. Never loads products.sample.json.
 * Supports optional live Google Sheet CSV sync via site-config.json -> integrations.productsSheetCsvUrl
 * with automatic fallback to static data/products.json.
 */

const cache = new Map();

async function fetchJson(path) {
  if (cache.has(path)) {
    return cache.get(path);
  }
  const response = await fetch(path, { cache: 'no-cache' });
  if (!response.ok) {
    throw new Error(`Failed to load ${path} (HTTP ${response.status})`);
  }
  const data = await response.json();
  cache.set(path, data);
  return data;
}

function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  const src = String(text || '').replace(/^\uFEFF/, '');

  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"' && src[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (src[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => String(cell || '').trim() !== ''));
}

function toBool(val, defaultVal = false) {
  const s = String(val ?? '').trim().toLowerCase();
  if (!s) return defaultVal;
  return s === 'true' || s === '1' || s === 'yes';
}

function parsePipeList(val) {
  return String(val || '')
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseTiersString(val) {
  const raw = String(val || '').trim();
  if (!raw) return [];
  return raw
    .split(';')
    .map((chunk) => {
      const [rangePart, pricePart] = chunk.split(':').map((s) => (s || '').trim());
      if (!rangePart || !pricePart) return null;
      const [minStr, maxStr] = rangePart.split('-').map((s) => (s || '').trim());
      const minQty = Number(minStr);
      const maxQty = maxStr ? Number(maxStr) : null;
      const unitPrice = Number(pricePart);
      if (!Number.isFinite(minQty) || !Number.isFinite(unitPrice) || unitPrice <= 0) return null;
      return { min_qty: minQty, max_qty: Number.isFinite(maxQty) ? maxQty : null, unit_price: unitPrice };
    })
    .filter(Boolean);
}

function parseSpecsString(val) {
  return parsePipeList(val)
    .map((pair) => {
      const idx = pair.indexOf(':');
      if (idx === -1) return null;
      const label = pair.slice(0, idx).trim();
      const value = pair.slice(idx + 1).trim();
      return label && value ? { label, value } : null;
    })
    .filter(Boolean);
}

function mapCsvToProducts(csvText) {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => String(h || '').trim().toLowerCase());
  const idx = (key) => headers.indexOf(key);

  const products = [];
  for (let r = 1; r < rows.length; r += 1) {
    const cols = rows[r];
    const get = (key) => {
      const i = idx(key);
      return i >= 0 && i < cols.length ? String(cols[i] || '').trim() : '';
    };
    const id = get('id');
    const name = get('name');
    if (!id || !name) continue;

    const slug = get('slug') || name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const retailPrice = Number(get('retail_price')) || 0;
    const saleRaw = get('sale_price');
    const salePrice = saleRaw ? Number(saleRaw) : null;
    const images = parsePipeList(get('images'));
    const variants = parsePipeList(get('variants'));

    products.push({
      id,
      sku: get('sku') || id.toUpperCase(),
      slug,
      name,
      category: get('category') || 'electronics-gadgets',
      visible: toBool(get('visible'), true),
      retail_price: retailPrice,
      sale_price: Number.isFinite(salePrice) && salePrice > 0 ? salePrice : null,
      stock_status: get('stock_status') || 'in_stock',
      is_flash_sale: toBool(get('is_flash_sale'), false),
      is_best_seller: toBool(get('is_best_seller'), false),
      images: images.length ? images : ['assets/images/products/no-image.svg'],
      variants: variants.length ? variants : ['Default'],
      condition: get('condition') || '',
      battery_health: get('battery_health') || '',
      warranty: get('warranty') || '',
      ram: get('ram') || '',
      storage: get('storage') || '',
      processor: get('processor') || '',
      short_description: get('short_description') || '',
      description: get('description') || '',
      specs: parseSpecsString(get('specs')),
      wholesale_available: toBool(get('wholesale_available'), false),
      moq: Number(get('moq')) || 1,
      wholesale_tiers: parseTiersString(get('wholesale_tiers'))
    });
  }
  return products;
}

export async function getSiteConfig() {
  return fetchJson('data/site-config.json');
}

export function getCachedSiteConfig() {
  return cache.get('data/site-config.json') || null;
}

export async function getDeliveryAreas() {
  return fetchJson('data/delivery-areas.json');
}

export async function getCoupons() {
  try {
    const list = await fetchJson('data/coupons.json');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function resolveDeliveryZone(deliveryData, districtInput, { isDhakaSubArea = false } = {}) {
  if (!deliveryData || !Array.isArray(deliveryData.zones) || deliveryData.zones.length === 0) {
    return null;
  }

  const zonesById = new Map(deliveryData.zones.map((z) => [z.id, z]));
  const normalized = String(districtInput || '').trim().toLowerCase();

  if (normalized === 'dhaka' && isDhakaSubArea) {
    const subZone = zonesById.get(deliveryData.dhakaSubAreaZoneId || 'dhaka-sub');
    if (subZone) return subZone;
  }

  if (normalized && Array.isArray(deliveryData.districts)) {
    const matchedDistrict = deliveryData.districts.find(
      (d) => String(d.name || '').trim().toLowerCase() === normalized
    );
    if (matchedDistrict && zonesById.has(matchedDistrict.zoneId)) {
      return zonesById.get(matchedDistrict.zoneId);
    }
  }

  const defaultZoneId = deliveryData.defaultZoneId || 'outside-dhaka';
  return zonesById.get(defaultZoneId) || deliveryData.zones[0];
}

export async function getCategories({ includeHidden = false } = {}) {
  const categories = await fetchJson('data/categories.json');
  if (!Array.isArray(categories)) return [];
  return includeHidden
    ? categories
    : categories.filter((cat) => cat.visible !== false);
}

export async function getProducts({ includeHidden = false } = {}) {
  let products = cache.get('__resolved_products__');

  if (!products) {
    let sheetUrl = '';
    try {
      const cfg = await getSiteConfig();
      sheetUrl = String(cfg?.integrations?.productsSheetCsvUrl || '').trim();
    } catch {
      sheetUrl = '';
    }

    if (sheetUrl && /^https?:\/\//i.test(sheetUrl)) {
      try {
        const res = await fetch(sheetUrl, { cache: 'no-cache' });
        if (res.ok) {
          const csvText = await res.text();
          const parsed = mapCsvToProducts(csvText);
          if (parsed.length > 0) {
            products = parsed;
          }
        }
      } catch (err) {
        console.warn('Google Sheet catalog sync unavailable, falling back to products.json:', err);
      }
    }

    if (!products) {
      const staticProducts = await fetchJson('data/products.json');
      products = Array.isArray(staticProducts) ? staticProducts : [];
    }

    cache.set('__resolved_products__', products);
  }

  return includeHidden
    ? products
    : products.filter((product) => product.visible !== false);
}

export async function getProductBySlug(slug) {
  if (!slug) return null;
  const products = await getProducts();
  return products.find((p) => p.slug === slug) || null;
}

export async function getProductById(id) {
  if (!id) return null;
  const products = await getProducts();
  return products.find((p) => p.id === id) || null;
}

export async function getReviews() {
  const reviews = await fetchJson('data/reviews.json');
  return Array.isArray(reviews) ? reviews : [];
}

export function clearDataCache() {
  cache.clear();
}
