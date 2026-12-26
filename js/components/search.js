/**
 * BuyNex BD — Accessible Live Header Product Search with Category Filter
 */

import { getProducts, getSiteConfig } from '../core/data-loader.js?v=10';
import { escapeHtml, formatCurrency, getEffectiveRetailPrice, getSafeImagePath } from '../core/formatters.js?v=10';

export function initHeaderSearch() {
  const form = document.getElementById('header-search-form');
  const input = document.getElementById('header-search-input');
  const categorySelect = document.getElementById('header-search-category');
  const resultsBox = document.getElementById('header-search-results');

  if (!form || !input || !resultsBox) return;

  let debounceTimer = null;

  const hideResults = () => {
    resultsBox.classList.add('is-hidden');
    input.setAttribute('aria-expanded', 'false');
  };

  const renderResults = async (query) => {
    const trimmed = query.trim().toLowerCase();
    const selectedCategory = categorySelect ? categorySelect.value.trim() : '';

    if (!trimmed) {
      hideResults();
      return;
    }

    try {
      const [products, config] = await Promise.all([getProducts(), getSiteConfig()]);
      const symbol = config?.brand?.currencySymbol || '৳';

      const matches = products.filter((p) => {
        if (selectedCategory && p.category !== selectedCategory) return false;
        const haystack = [p.name, p.sku, p.category, p.short_description]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return haystack.includes(trimmed);
      }).slice(0, 6);

      if (products.length === 0) {
        resultsBox.innerHTML = `
          <div class="search-result-empty">
            No products are listed in the catalog yet. Explore <a href="custom-import.html">Custom Import</a> or <a href="wholesale.html">Wholesale</a>.
          </div>
        `;
      } else if (matches.length === 0) {
        resultsBox.innerHTML = `
          <div class="search-result-empty">
            No matching products for "${escapeHtml(query.trim())}". Need a specific item from China? Try <a href="custom-import.html">Custom Import</a>.
          </div>
        `;
      } else {
        resultsBox.innerHTML = matches.map((product) => {
          const price = formatCurrency(getEffectiveRetailPrice(product), symbol);
          const thumb = escapeHtml(getSafeImagePath(product.images));
          return `
            <a class="search-result-item" href="product.html?slug=${encodeURIComponent(product.slug)}" role="option">
              <img class="search-result-thumb" src="${thumb}" alt="${escapeHtml(product.name)}" width="44" height="44" loading="lazy" />
              <div class="search-result-info">
                <div class="search-result-name">${escapeHtml(product.name)}</div>
                <div class="search-result-meta">${escapeHtml(product.sku)} &middot; ${escapeHtml(price)}</div>
              </div>
            </a>
          `;
        }).join('');
      }

      resultsBox.classList.remove('is-hidden');
      input.setAttribute('aria-expanded', 'true');
    } catch (err) {
      console.error('Search error:', err);
      hideResults();
    }
  };

  input.addEventListener('input', () => {
    window.clearTimeout(debounceTimer);
    debounceTimer = window.setTimeout(() => renderResults(input.value), 160);
  });

  categorySelect?.addEventListener('change', () => {
    if (input.value.trim()) renderResults(input.value);
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const params = new URLSearchParams();
    const q = input.value.trim();
    const cat = categorySelect ? categorySelect.value.trim() : '';
    if (q) params.set('q', q);
    if (cat) params.set('category', cat);
    const qs = params.toString();
    window.location.href = qs ? `shop.html?${qs}` : 'shop.html';
  });

  document.addEventListener('click', (event) => {
    if (!form.parentElement.contains(event.target)) {
      hideResults();
    }
  });

  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      hideResults();
    }
  });
}
