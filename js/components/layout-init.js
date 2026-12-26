/**
 * BuyNex BD — Shared 3-Tier Storefront Shell
 * Renders Top Info Bar, Main White Header (Unchanged Logo, Search + Category Filter,
 * Wholesale B2B Quick Link, Cart with Live BDT Subtotal), Dark Teal Nav Bar with
 * "All Categories" + "Categories" Dropdowns, Mobile Drawer, Slide-Out Mini-Cart,
 * WhatsApp Deal-Updates Bar (honest — zero fake newsletter backend), and Deep Navy Footer.
 */

import { getCategories, getSiteConfig } from '../core/data-loader.js?v=10';
import { escapeHtml } from '../core/formatters.js?v=10';
import { dispatchViaWhatsApp, formatInquiryMessage } from '../core/whatsapp.js?v=10';
import { closeCartDrawer, initCartDrawer } from './cart-drawer.js?v=10';
import { initAnalytics } from '../core/analytics.js?v=10';
import { applyTranslations, toggleLang } from '../core/i18n.js?v=10';
import { initCompareBar } from './compare.js?v=10';
import { initHeaderSearch } from './search.js?v=10';

const MOBILE_NAV_ITEMS = [
  { href: 'index.html', label: 'Home' },
  { href: 'shop.html', label: 'Shop' },
  { href: 'shop.html?sale=1', label: 'Flash Sale' },
  { href: 'custom-import.html', label: 'China Import' },
  { href: 'wholesale.html', label: 'Wholesale & MOQ' },
  { href: 'track.html', label: 'Track Order' },
  { href: 'about.html', label: 'About Us' },
  { href: 'contact.html', label: 'Contact' }
];

function getCurrentPageFile() {
  const path = window.location.pathname;
  const file = path.substring(path.lastIndexOf('/') + 1);
  return file || 'index.html';
}

function buildLogoMarkup(config, className) {
  const logoPath = escapeHtml(config?.brand?.logoPath || 'assets/images/brand/logo.png');
  const logoAlt = escapeHtml(config?.brand?.logoAlt || 'BuyNex BD Logo');
  const brandName = escapeHtml(config?.brand?.name || 'BuyNex BD');
  return `
    <img
      src="${logoPath}"
      alt="${logoAlt}"
      class="${className}"
      onerror="this.style.display='none';this.nextElementSibling.classList.remove('is-hidden');"
    />
    <span class="brand-text-fallback is-hidden">${brandName}</span>
  `;
}

function buildHeaderHtml(config, categories, currentFile) {
  const contact = config?.contact || {};
  const socials = config?.socialLinks || {};
  const primaryPhone = (contact.displayPhone || '+8801603896597').split(',')[0].trim();
  const email = contact.email || 'buynexbd.official@gmail.com';
  const fbUrl = typeof socials.facebook === 'string' && socials.facebook.startsWith('http')
    ? socials.facebook.trim()
    : '';

  const catOptions = categories.map(
    (c) => `<option value="${escapeHtml(c.slug)}">${escapeHtml(c.name)}</option>`
  ).join('');

  const catDropdownLinks = [
    ...categories.map(
      (c) => `<a href="shop.html?category=${encodeURIComponent(c.slug)}"><span>${escapeHtml(c.name)}</span><span aria-hidden="true">&rsaquo;</span></a>`
    ),
    '<a href="shop.html?sale=1"><span>&#9889; Flash Sale Offers</span><span aria-hidden="true">&rsaquo;</span></a>',
    '<a href="custom-import.html"><span>&#9992; China Custom Import</span><span aria-hidden="true">&rsaquo;</span></a>',
    '<a href="shop.html"><strong>View All Products</strong><span aria-hidden="true">&rarr;</span></a>'
  ].join('');

  const isSalePage = currentFile === 'shop.html' && window.location.search.includes('sale=1');
  const isCurrent = (file) => (currentFile === file && !isSalePage ? ' aria-current="page"' : '');

  return `
    <a class="skip-link" href="#main-content">Skip to main content</a>

    <!-- Tier 1: Top Info Bar (#04465C) -->
    <div class="top-utility-bar">
      <div class="container top-utility-inner">
        <div class="top-utility-left">
          <span class="top-utility-item">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>
            <span data-i18n="top.delivery">Whole Bangladesh Delivery</span>
          </span>
          <span class="top-utility-divider" aria-hidden="true">|</span>
          <span class="top-utility-item">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
            <span data-i18n="top.route">China to Bangladesh</span>
          </span>
          <span class="top-utility-divider top-utility-hide-sm" aria-hidden="true">|</span>
          <span class="top-utility-item top-utility-hide-sm" data-i18n="top.partner">Trusted Shopping Partner</span>
        </div>

        <div class="top-utility-right">
          <button type="button" class="lang-toggle-btn" data-lang-toggle aria-label="Switch language between English and Bangla" aria-pressed="false">বাংলা | <span class="lang-active">EN</span></button>
          <span class="top-utility-item">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
            <a href="tel:${escapeHtml(primaryPhone.replace(/\s+/g, ''))}">${escapeHtml(primaryPhone)}</a>
          </span>
          <span class="top-utility-item">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>
            <a href="mailto:${escapeHtml(email)}">${escapeHtml(email)}</a>
          </span>
          ${fbUrl ? `
            <a class="top-social-circle" href="${escapeHtml(fbUrl)}" target="_blank" rel="noopener noreferrer" aria-label="BuyNex BD Facebook">
              <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/></svg>
            </a>
          ` : ''}
        </div>
      </div>
    </div>

    <!-- Tier 2 & 3: Main White Header + Dark Teal Navigation Bar -->
    <header class="site-header">
      <div class="container header-main">
        <a class="brand-link" href="index.html" aria-label="${escapeHtml(config?.brand?.name || 'BuyNex BD')} Home">
          ${buildLogoMarkup(config, 'brand-logo')}
        </a>

        <div class="header-search">
          <form id="header-search-form" class="search-form" role="search">
            <label class="sr-only" for="header-search-input">Search BuyNex BD products</label>
            <input
              id="header-search-input"
              class="search-input"
              type="search"
              placeholder="Search for products..."
              autocomplete="off"
              aria-expanded="false"
              aria-controls="header-search-results"
            />
            <label class="sr-only" for="header-search-category">Filter search by category</label>
            <select id="header-search-category" class="search-category-select">
              <option value="">All Categories</option>
              ${catOptions}
            </select>
            <button type="submit" class="search-submit" aria-label="Search">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
                <circle cx="11" cy="11" r="7"></circle>
                <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
              </svg>
            </button>
          </form>
          <div id="header-search-results" class="search-results is-hidden" role="listbox" aria-label="Search suggestions"></div>
        </div>

        <div class="header-actions">
          <a href="wholesale.html" class="header-utility-btn" aria-label="Wholesale and B2B Partner Portal">
            <span class="header-utility-icon" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
            </span>
            <span class="header-utility-text">
              <span class="header-utility-label">Wholesale</span>
              <span class="header-utility-value">Bulk &amp; MOQ</span>
            </span>
          </a>

          <button type="button" class="cart-trigger-btn" data-open-cart-drawer aria-label="Open shopping cart">
            <span class="cart-icon-wrap">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <circle cx="9" cy="21" r="1"></circle>
                <circle cx="20" cy="21" r="1"></circle>
                <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"></path>
              </svg>
              <span class="cart-badge is-hidden" data-cart-count>0</span>
            </span>
            <span class="cart-meta-text">
              <span class="header-utility-label">Cart</span>
              <span class="header-utility-value" data-cart-subtotal>&#2547;0</span>
            </span>
          </button>

          <button
            type="button"
            class="icon-btn mobile-menu-btn"
            id="mobile-menu-toggle"
            aria-label="Open navigation menu"
            aria-expanded="false"
            aria-controls="mobile-nav-drawer"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">
              <line x1="3" y1="6" x2="21" y2="6"></line>
              <line x1="3" y1="12" x2="21" y2="12"></line>
              <line x1="3" y1="18" x2="21" y2="18"></line>
            </svg>
          </button>
        </div>
      </div>

      <nav class="primary-nav" aria-label="Primary navigation">
        <div class="container primary-nav-inner">
          <div class="all-cats-wrap">
            <button
              type="button"
              id="all-cats-toggle"
              class="all-cats-btn"
              aria-expanded="false"
              aria-controls="all-cats-menu"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
              All Categories
            </button>
            <div id="all-cats-menu" class="all-cats-dropdown is-hidden" role="menu">
              ${catDropdownLinks}
            </div>
          </div>

          <ul class="nav-list">
            <li><a class="nav-link" href="index.html"${isCurrent('index.html')}>Home</a></li>
            <li><a class="nav-link" href="shop.html"${isCurrent('shop.html')}>Shop</a></li>
            <li class="nav-dropdown-wrap">
              <button
                type="button"
                id="nav-cats-toggle"
                class="nav-dropdown-trigger"
                aria-expanded="false"
                aria-controls="nav-cats-menu"
              >
                Categories
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
              </button>
              <div id="nav-cats-menu" class="all-cats-dropdown is-hidden" role="menu">
                ${catDropdownLinks}
              </div>
            </li>
            <li>
              <a class="nav-link nav-link-flash" href="shop.html?sale=1"${isSalePage ? ' aria-current="page"' : ''}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13 2L3 14h7l-1 8 10-12h-7l1-8z"/></svg>
                Flash Sale
              </a>
            </li>
            <li>
              <a class="nav-link" href="custom-import.html"${isCurrent('custom-import.html')}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4 20-7z"/></svg>
                China Import
              </a>
            </li>
            <li><a class="nav-link" href="wholesale.html"${isCurrent('wholesale.html')} data-i18n="nav.wholesale">Wholesale</a></li>
            <li><a class="nav-link" href="track.html"${isCurrent('track.html')} data-i18n="nav.track">Track Order</a></li>
            <li><a class="nav-link" href="about.html"${isCurrent('about.html')}>About Us</a></li>
            <li><a class="nav-link" href="contact.html"${isCurrent('contact.html')}>Contact</a></li>
          </ul>
        </div>
      </nav>
      <!-- Mobile Quick-Nav Strip (visible < 768px only) -->
      <nav class="mobile-quick-nav" aria-label="Quick mobile navigation">
        <div class="mobile-quick-nav-scroll">
          <a class="mobile-qnav-pill" href="index.html"${isCurrent('index.html')}>Home</a>
          <a class="mobile-qnav-pill" href="shop.html"${isCurrent('shop.html')}>Shop</a>
          <a class="mobile-qnav-pill mobile-qnav-flash" href="shop.html?sale=1"${isSalePage ? ' aria-current="page"' : ''}>&#9889; Flash Sale</a>
          <a class="mobile-qnav-pill" href="custom-import.html"${isCurrent('custom-import.html')}>&#9992; China Import</a>
          <a class="mobile-qnav-pill" href="wholesale.html"${isCurrent('wholesale.html')} data-i18n="nav.wholesale">Wholesale</a>
          <a class="mobile-qnav-pill" href="track.html"${isCurrent('track.html')} data-i18n="nav.track">Track Order</a>
          <a class="mobile-qnav-pill" href="contact.html"${isCurrent('contact.html')}>Contact</a>
        </div>
      </nav>
    </header>
  `;
}

function buildDrawersHtml(categories, currentFile) {
  const mobileLinks = MOBILE_NAV_ITEMS.map((item) => {
    const isCurrent = item.href === currentFile ? ' aria-current="page"' : '';
    return `<li><a class="mobile-nav-link" href="${item.href}"${isCurrent}>${escapeHtml(item.label)}</a></li>`;
  }).join('');

  const mobileCatLinks = categories.map(
    (c) => `<li><a class="mobile-nav-link" href="shop.html?category=${encodeURIComponent(c.slug)}">${escapeHtml(c.name)}</a></li>`
  ).join('');

  return `
    <div id="drawer-backdrop" class="drawer-backdrop" aria-hidden="true"></div>

    <aside id="mobile-nav-drawer" class="drawer drawer-left" aria-label="Mobile navigation" aria-hidden="true">
      <div class="drawer-header">
        <h2 class="drawer-title">Menu</h2>
        <button type="button" class="drawer-close" data-close-mobile-nav aria-label="Close navigation menu">&times;</button>
      </div>
      <div class="drawer-body">
        <ul class="mobile-nav-list">
          ${mobileLinks}
          <li><a class="mobile-nav-link" href="cart.html"${currentFile === 'cart.html' ? ' aria-current="page"' : ''}>Shopping Cart</a></li>
        </ul>
        <div class="mobile-nav-divider"></div>
        <div class="mobile-nav-section-label">Categories</div>
        <ul class="mobile-nav-list">
          ${mobileCatLinks}
        </ul>
      </div>
    </aside>

    <aside id="cart-drawer" class="drawer drawer-right" aria-label="Shopping cart drawer" aria-hidden="true">
      <div class="drawer-header">
        <h2 class="drawer-title">Shopping Cart</h2>
        <button type="button" class="drawer-close" data-close-cart-drawer aria-label="Close shopping cart">&times;</button>
      </div>
      <div id="cart-drawer-body" class="drawer-body"></div>
      <div id="cart-drawer-footer" class="drawer-footer"></div>
    </aside>
  `;
}

function buildFooterHtml(config) {
  const brand = config?.brand || {};
  const contact = config?.contact || {};
  const socials = config?.socialLinks || {};
  const fbUrl = typeof socials.facebook === 'string' && socials.facebook.startsWith('http')
    ? socials.facebook.trim()
    : '';
  const year = new Date().getFullYear();

  return `
    <footer class="site-footer">
      <!-- Reference-Matched Deals & Updates Bar (Honest WhatsApp Alert Opt-In, Zero Fake Backend) -->
      <div class="footer-updates-bar">
        <div class="container footer-updates-inner">
          <div class="footer-updates-copy">
            <div class="footer-updates-icon" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>
            </div>
            <div>
              <h3>Get Deals &amp; Product Updates</h3>
              <p>Receive latest flash deals, restocks &amp; import offers directly on WhatsApp.</p>
            </div>
          </div>

          <form id="footer-updates-form" class="footer-updates-form" novalidate>
            <label class="sr-only" for="footer-updates-input">Your name or product interest for WhatsApp updates</label>
            <input
              id="footer-updates-input"
              type="text"
              class="footer-updates-input"
              placeholder="Your name or product interest (via WhatsApp)..."
              maxlength="120"
            />
            <button type="submit" class="footer-updates-btn">Get Updates</button>
          </form>

          ${fbUrl ? `
            <div class="footer-follow-wrap">
              <span>Follow Us</span>
              <a class="footer-social-btn" href="${escapeHtml(fbUrl)}" target="_blank" rel="noopener noreferrer" aria-label="Follow BuyNex BD on Facebook">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/></svg>
              </a>
            </div>
          ` : ''}
        </div>
      </div>

      <!-- Deep Navy Multi-Column Footer (#012B41) -->
      <div class="footer-main-band">
        <div class="container footer-grid">
          <div>
            <a href="index.html" class="footer-logo-wrap" aria-label="${escapeHtml(brand.name || 'BuyNex BD')} Home">
              ${buildLogoMarkup(config, 'footer-logo')}
            </a>
            <p style="font-size: 0.82rem; margin-bottom: 0.35rem; color: rgba(255,255,255,0.9); font-weight: 600;">
              China to Bangladesh
            </p>
            <p style="font-size: 0.76rem; color: rgba(255,255,255,0.7); margin: 0;">
              ${escapeHtml(brand.deliveryCoverage || 'Delivery available across all of Bangladesh')}
            </p>
          </div>

          <div>
            <h3 class="footer-heading">Quick Links</h3>
            <ul class="footer-links">
              <li><a href="index.html">Home</a></li>
              <li><a href="shop.html">Shop</a></li>
              <li><a href="wholesale.html">Wholesale &amp; MOQ</a></li>
              <li><a href="custom-import.html" data-i18n="nav.china_import">China Import</a></li>
              <li><a href="track.html" data-i18n="nav.track">Track Order</a></li>
              <li><a href="about.html">About Us</a></li>
              <li><a href="contact.html">Contact</a></li>
            </ul>
          </div>

          <div>
            <h3 class="footer-heading">Customer Care</h3>
            <ul class="footer-links">
              <li><a href="terms.html">Return &amp; Replacement Policy</a></li>
              <li><a href="terms.html">Delivery Information</a></li>
              <li><a href="privacy.html">Privacy Policy</a></li>
              <li><a href="terms.html">Terms &amp; Conditions</a></li>
              <li><a href="cart.html">Shopping Cart</a></li>
            </ul>
          </div>

          <div>
            <h3 class="footer-heading">Contact Us</h3>
            <ul class="footer-contact-list">
              <li>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#67E8F9" stroke-width="2" style="flex-shrink:0;margin-top:3px;" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
                <span>${escapeHtml(contact.displayPhone || '+8801603896597')}</span>
              </li>
              <li>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#67E8F9" stroke-width="2" style="flex-shrink:0;margin-top:3px;" aria-hidden="true"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>
                <a href="mailto:${escapeHtml(contact.email || 'buynexbd.official@gmail.com')}">${escapeHtml(contact.email || 'buynexbd.official@gmail.com')}</a>
              </li>
              ${contact.address && contact.address.trim() ? `<li><span>${escapeHtml(contact.address.trim())}</span></li>` : ''}
              <li>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#67E8F9" stroke-width="2" style="flex-shrink:0;margin-top:3px;" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                <span>${escapeHtml(contact.businessHours || 'Open 24/7 (7 Days a Week)')}</span>
              </li>
              ${fbUrl ? `
                <li>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="#67E8F9" style="flex-shrink:0;margin-top:3px;" aria-hidden="true"><path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/></svg>
                  <a href="${escapeHtml(fbUrl)}" target="_blank" rel="noopener noreferrer">facebook.com/buynexbd.official</a>
                </li>
              ` : ''}
            </ul>
          </div>

          <div class="footer-slogan-col">
            <p class="footer-slogan-text">
              Smart Shopping
              <span>Better Tomorrow</span>
            </p>
          </div>
        </div>
      </div>

      <div class="footer-bottom-band">
        <div class="container footer-bottom">
          <span>&copy; ${year} ${escapeHtml(brand.name || 'BuyNex BD')}. All rights reserved.</span>
          <span>China to Bangladesh &middot; ${escapeHtml(brand.name || 'BuyNex BD')}</span>
        </div>
      </div>
    </footer>
  `;
}

function bindDropdown(toggleId, menuId) {
  const toggleBtn = document.getElementById(toggleId);
  const menu = document.getElementById(menuId);
  if (!toggleBtn || !menu) return;

  const closeMenu = () => {
    menu.classList.add('is-hidden');
    toggleBtn.setAttribute('aria-expanded', 'false');
  };

  toggleBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    const isHidden = menu.classList.toggle('is-hidden');
    toggleBtn.setAttribute('aria-expanded', String(!isHidden));
  });

  document.addEventListener('click', (event) => {
    if (!toggleBtn.parentElement.contains(event.target)) {
      closeMenu();
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeMenu();
  });
}

function initFooterUpdatesForm() {
  const form = document.getElementById('footer-updates-form');
  const input = document.getElementById('footer-updates-input');
  if (!form || !input) return;

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const interest = input.value.trim();
    const message = formatInquiryMessage('Deals & Restock Updates Request', [
      { label: 'Interest / Note', value: interest || 'Please keep me updated on BuyNex BD flash deals and new stock.' },
      { label: 'Channel', value: 'BuyNex BD Website Footer' }
    ]);
    await dispatchViaWhatsApp({
      title: 'Get BuyNex BD Updates on WhatsApp',
      message,
      triggerEl: form.querySelector('button[type="submit"]')
    });
  });
}

function initMobileNav() {
  const toggleBtn = document.getElementById('mobile-menu-toggle');
  const drawer = document.getElementById('mobile-nav-drawer');
  const backdrop = document.getElementById('drawer-backdrop');
  if (!toggleBtn || !drawer || !backdrop) return;

  const openMenu = () => {
    drawer.classList.add('is-open');
    drawer.setAttribute('aria-hidden', 'false');
    backdrop.classList.add('is-open');
    toggleBtn.setAttribute('aria-expanded', 'true');
    document.body.style.overflow = 'hidden';
    drawer.querySelector('[data-close-mobile-nav]')?.focus();
  };

  const closeMenu = () => {
    drawer.classList.remove('is-open');
    drawer.setAttribute('aria-hidden', 'true');
    backdrop.classList.remove('is-open');
    toggleBtn.setAttribute('aria-expanded', 'false');
    document.body.style.overflow = '';
    toggleBtn.focus();
  };

  toggleBtn.addEventListener('click', openMenu);
  drawer.querySelectorAll('[data-close-mobile-nav]').forEach((btn) => {
    btn.addEventListener('click', closeMenu);
  });

  backdrop.addEventListener('click', () => {
    if (drawer.classList.contains('is-open')) closeMenu();
    closeCartDrawer();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (drawer.classList.contains('is-open')) closeMenu();
      closeCartDrawer();
    }
  });
}

export async function initSiteLayout() {
  const headerMount = document.getElementById('site-header-mount');
  const footerMount = document.getElementById('site-footer-mount');
  const currentFile = getCurrentPageFile();

  let config = null;
  let categories = [];
  try {
    [config, categories] = await Promise.all([getSiteConfig(), getCategories()]);
  } catch (err) {
    console.error('Failed to load site layout data:', err);
  }

  if (headerMount) {
    headerMount.innerHTML = buildHeaderHtml(config, categories, currentFile) + buildDrawersHtml(categories, currentFile);
  }

  if (footerMount) {
    footerMount.innerHTML = buildFooterHtml(config);
  }

  bindDropdown('all-cats-toggle', 'all-cats-menu');
  bindDropdown('nav-cats-toggle', 'nav-cats-menu');
  initFooterUpdatesForm();
  initMobileNav();
  initCartDrawer();
  initHeaderSearch();
  initAnalytics(config);
  initCompareBar();
  applyTranslations(document);

  document.querySelectorAll('[data-lang-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => toggleLang());
  });

  if ('serviceWorker' in navigator && window.location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  return config;
}
