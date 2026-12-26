/**
 * BuyNex BD — Storefront Homepage Controller
 * Strictly renders real data from JSON files only.
 * Never loads products.sample.json, never invents ratings or fake customer reviews.
 */

import { initSiteLayout } from '../components/layout-init.js?v=10';
import { bindProductCardActions, renderProductCard } from '../components/product-card.js?v=10';
import { getCategories, getProducts, getReviews } from '../core/data-loader.js?v=10';
import {
  escapeHtml,
  formatCurrency,
  getDiscountPercent,
  getEffectiveRetailPrice,
  getSafeImagePath
} from '../core/formatters.js?v=10';

function initHeroSlider() {
  const slider = document.getElementById('hero-slider');
  if (!slider) return;

  const slides = Array.from(slider.querySelectorAll('[data-hero-slide]'));
  const dots = Array.from(slider.querySelectorAll('[data-hero-dot]'));
  const prevBtn = slider.querySelector('[data-hero-prev]');
  const nextBtn = slider.querySelector('[data-hero-next]');
  if (slides.length <= 1) return;

  let current = 0;

  const goTo = (index) => {
    current = (index + slides.length) % slides.length;
    slides.forEach((s, i) => s.classList.toggle('is-active', i === current));
    dots.forEach((d, i) => d.classList.toggle('is-active', i === current));
  };

  prevBtn?.addEventListener('click', () => goTo(current - 1));
  nextBtn?.addEventListener('click', () => goTo(current + 1));
  dots.forEach((dot) => {
    dot.addEventListener('click', () => goTo(Number(dot.dataset.heroDot) || 0));
  });

  // Natural mobile touch swipe support
  let touchStartX = 0;
  let touchStartY = 0;
  slider.addEventListener('touchstart', (e) => {
    if (!e.touches || !e.touches[0]) return;
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
  }, { passive: true });

  slider.addEventListener('touchend', (e) => {
    if (!e.changedTouches || !e.changedTouches[0]) return;
    const dx = e.changedTouches[0].clientX - touchStartX;
    const dy = e.changedTouches[0].clientY - touchStartY;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) {
      goTo(dx < 0 ? current + 1 : current - 1);
    }
  }, { passive: true });
}

function renderHeroFeaturedProduct(products, config) {
  const slot = document.getElementById('hero-featured-slot');
  if (!slot) return;

  const symbol = config?.brand?.currencySymbol || '৳';
  const featured = products.find((p) => p.is_flash_sale) || products[0];

  if (!featured) {
    slot.innerHTML = `
      <a href="custom-import.html" class="hero-featured-card">
        <div class="hero-featured-img-wrap">
          <img src="assets/images/categories/china-import.jpg" alt="China Custom Import" onerror="this.onerror=null;this.src='assets/images/categories/china-import.svg';" />
        </div>
        <div>
          <div class="hero-featured-label">Direct Sourcing</div>
          <h3 class="hero-featured-title">Import Any Product From China</h3>
          <span class="hero-featured-link">Request Quote &rarr;</span>
        </div>
      </a>
    `;
    return;
  }

  const effectivePrice = getEffectiveRetailPrice(featured);
  const discount = getDiscountPercent(featured);
  const imgSrc = escapeHtml(getSafeImagePath(featured.images));
  const detailUrl = `product.html?slug=${encodeURIComponent(featured.slug)}`;

  slot.innerHTML = `
    <a href="${detailUrl}" class="hero-featured-card">
      <div class="hero-featured-img-wrap">
        <img src="${imgSrc}" alt="${escapeHtml(featured.name)}" onerror="this.onerror=null;this.src='assets/images/products/no-image.svg';" />
        ${discount > 0 ? `<span class="hero-featured-discount">-${discount}%</span>` : ''}
      </div>
      <div>
        <div class="hero-featured-label">${featured.is_flash_sale ? 'Featured Flash Deal' : 'Featured Product'}</div>
        <h3 class="hero-featured-title">${escapeHtml(featured.name)}</h3>
        <div class="hero-featured-prices">
          <strong>${formatCurrency(effectivePrice, symbol)}</strong>
          ${discount > 0 ? `<s>${formatCurrency(featured.retail_price, symbol)}</s>` : ''}
        </div>
        <span class="hero-featured-link">View Product &rarr;</span>
      </div>
    </a>
  `;
}

function renderCategories(categories) {
  const container = document.getElementById('home-categories-grid');
  if (!container) return;

  const quickTiles = [
    ...categories.map((cat) => ({
      href: `shop.html?category=${encodeURIComponent(cat.slug)}`,
      name: cat.name,
      image: cat.image || 'assets/images/products/no-image.svg',
      fallback: cat.fallback_image || 'assets/images/products/no-image.svg'
    })),
    {
      href: 'shop.html?sale=1',
      name: 'Flash Sale Deals',
      image: 'assets/images/categories/flash-sale.jpg',
      fallback: 'assets/images/categories/flash-sale.svg'
    },
    {
      href: 'custom-import.html',
      name: 'China Import',
      image: 'assets/images/categories/china-import.jpg',
      fallback: 'assets/images/categories/china-import.svg'
    }
  ];

  container.innerHTML = quickTiles.map((tile) => `
    <a class="category-card" href="${tile.href}">
      <div class="category-card-media">
        <img
          src="${escapeHtml(tile.image)}"
          alt="${escapeHtml(tile.name)}"
          width="240"
          height="240"
          loading="lazy"
          onerror="if(this.dataset.fb!=='1'){this.dataset.fb='1';this.src='${escapeHtml(tile.fallback)}';}else{this.onerror=null;this.src='assets/images/products/no-image.svg';}"
        />
      </div>
      <h3 class="category-card-title">${escapeHtml(tile.name)}</h3>
    </a>
  `).join('');
}

function initFlashSaleTimer(endDateISO) {
  const timerEl = document.getElementById('flash-sale-timer');
  const pillEl = document.getElementById('flash-sale-pill');
  if (!timerEl || !endDateISO) return;

  const endTimestamp = Date.parse(endDateISO);
  if (!Number.isFinite(endTimestamp) || endTimestamp <= Date.now()) {
    return;
  }

  pillEl?.classList.add('is-hidden');
  timerEl.classList.remove('is-hidden');

  const updateTick = () => {
    const remaining = endTimestamp - Date.now();
    if (remaining <= 0) {
      timerEl.textContent = 'Offer ended';
      window.clearInterval(intervalId);
      return;
    }

    const totalSeconds = Math.floor(remaining / 1000);
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    const pad = (n) => String(n).padStart(2, '0');

    timerEl.innerHTML = `
      <span>Ends in</span>
      ${days > 0 ? `<span class="flash-countdown-unit">${days}d</span>` : ''}
      <span class="flash-countdown-unit">${pad(hours)}</span>
      <span class="flash-countdown-unit">${pad(minutes)}</span>
      <span class="flash-countdown-unit">${pad(seconds)}</span>
    `;
  };

  updateTick();
  const intervalId = window.setInterval(updateTick, 1000);
}

function buildCompanionBanner(count) {
  if (count >= 3) return '';
  return `
    <div class="catalog-companion-banner">
      <div>
        <span class="badge badge-teal" style="margin-bottom: 0.45rem;">More Products Arriving</span>
        <h3>Looking for Something Not Listed Yet?</h3>
        <p>
          BuyNex BD is actively expanding our live catalog. Send us any 1688, Taobao, Alibaba, AliExpress, or JD product link for a custom China-to-Bangladesh quote, or ask for wholesale MOQ rates on WhatsApp.
        </p>
      </div>
      <div class="catalog-companion-actions">
        <a href="custom-import.html" class="btn btn-accent btn-sm btn-pill">Request Custom Import &rarr;</a>
        <a href="wholesale.html" class="btn btn-primary btn-sm btn-pill">Wholesale &amp; MOQ</a>
      </div>
    </div>
  `;
}

function renderFlashSale(products, categoryMap, config) {
  const section = document.getElementById('flash-sale-section');
  const grid = document.getElementById('home-flash-sale-grid');
  const titleEl = document.getElementById('flash-sale-heading');
  if (!section || !grid) return;

  if (!config?.flashSale?.enabled) return;

  const flashProducts = products.filter((p) => p.is_flash_sale === true).slice(0, 10);
  if (flashProducts.length === 0) {
    section.classList.add('is-hidden');
    return;
  }

  const symbol = config?.brand?.currencySymbol || '৳';
  if (titleEl && config.flashSale.title) {
    titleEl.textContent = config.flashSale.title;
  }

  grid.innerHTML =
    flashProducts
      .map((product) =>
        renderProductCard(product, {
          currencySymbol: symbol,
          categoryName: categoryMap.get(product.category) || ''
        })
      )
      .join('') + buildCompanionBanner(flashProducts.length);

  bindProductCardActions(grid);
  section.classList.remove('is-hidden');
  initFlashSaleTimer(config.flashSale.endDateISO);
}

function renderBestSellers(products, categoryMap, config) {
  const container = document.getElementById('home-best-sellers-container');
  if (!container) return;

  const symbol = config?.brand?.currencySymbol || '৳';

  if (products.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <h3 class="empty-state-title">Live Catalog Updating</h3>
        <p class="empty-state-text">
          No retail products are published yet. Meanwhile, BuyNex BD is open for wholesale bulk inquiries and China-to-Bangladesh custom product sourcing.
        </p>
        <a href="custom-import.html" class="btn btn-accent btn-pill">Request Custom Import &rarr;</a>
      </div>
    `;
    return;
  }

  const bestSellers = products.filter((p) => p.is_best_seller === true);
  const displayList = (bestSellers.length > 0 ? bestSellers : products).slice(0, 10);

  const grid = document.createElement('div');
  grid.className = 'product-grid product-grid-5';
  grid.innerHTML =
    displayList
      .map((product) =>
        renderProductCard(product, {
          currencySymbol: symbol,
          categoryName: categoryMap.get(product.category) || ''
        })
      )
      .join('') + buildCompanionBanner(displayList.length);

  container.innerHTML = '';
  container.appendChild(grid);
  bindProductCardActions(grid);
}

function renderCustomerReviews(reviews, config) {
  const section = document.getElementById('customer-reviews-section');
  const grid = document.getElementById('home-reviews-grid');
  if (!section || !grid) return;

  const validReviews = Array.isArray(reviews)
    ? reviews.filter((r) => r && typeof r.comment === 'string' && r.comment.trim() && r.name)
    : [];

  // Strictly hide unless explicitly enabled AND genuine reviews exist
  if (!config?.features?.showReviews || validReviews.length === 0) {
    section.classList.add('is-hidden');
    return;
  }

  grid.innerHTML = validReviews.slice(0, 6).map((review) => {
    const initial = String(review.name).trim().charAt(0).toUpperCase() || 'B';
    return `
      <article class="review-card">
        <div class="review-avatar" aria-hidden="true">${escapeHtml(initial)}</div>
        <div>
          <div class="review-author">
            <strong>${escapeHtml(review.name)}</strong>
            <span>
              ${escapeHtml(review.location || 'Bangladesh')}
              ${review.product ? ` &middot; ${escapeHtml(review.product)}` : ''}
            </span>
          </div>
          <p class="review-quote">&ldquo;${escapeHtml(review.comment.trim())}&rdquo;</p>
        </div>
      </article>
    `;
  }).join('');

  section.classList.remove('is-hidden');
}

async function initHomePage() {
  initHeroSlider();
  const config = await initSiteLayout();

  try {
    const [categories, products, reviews] = await Promise.all([
      getCategories(),
      getProducts(),
      getReviews()
    ]);

    const categoryMap = new Map(categories.map((c) => [c.slug, c.name]));

    renderHeroFeaturedProduct(products, config);
    renderCategories(categories);
    renderFlashSale(products, categoryMap, config);
    renderBestSellers(products, categoryMap, config);
    renderCustomerReviews(reviews, config);
  } catch (err) {
    console.error('Homepage load error:', err);
    const container = document.getElementById('home-best-sellers-container');
    if (container) {
      container.innerHTML = `
        <div class="notice-box notice-danger">
          Unable to load store catalog data. Please refresh the page.
        </div>
      `;
    }
  }
}

initHomePage();
