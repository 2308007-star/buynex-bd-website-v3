/**
 * BuyNex BD — JSON Data Loader & In-Memory Cache
 * Strictly loads live data files only. Never loads products.sample.json.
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

export async function getSiteConfig() {
  return fetchJson('data/site-config.json');
}

export function getCachedSiteConfig() {
  return cache.get('data/site-config.json') || null;
}

export async function getDeliveryAreas() {
  return fetchJson('data/delivery-areas.json');
}

/**
 * Resolves a district name (selected from the 64 districts or entered manually)
 * to its matching delivery zone object from delivery-areas.json.
 */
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
  const products = await fetchJson('data/products.json');
  if (!Array.isArray(products)) return [];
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
