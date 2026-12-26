/**
 * BuyNex BD — Contact Us Page Controller
 * - Displays contact details & valid social links from data/site-config.json
 * - Populates all 64 Bangladesh districts + manual district entry
 * - Validates and dispatches Contact Inquiry Form via WhatsApp + Copy fallback
 * - Never stores customer personal details in localStorage or sessionStorage
 */

import { showToast } from '../components/cart-drawer.js?v=10';
import { initSiteLayout } from '../components/layout-init.js?v=10';
import { getDeliveryAreas, resolveDeliveryZone } from '../core/data-loader.js?v=10';
import { attachLiveErrorClear, setFieldError, validateForm } from '../core/form-validator.js?v=10';
import { escapeHtml } from '../core/formatters.js?v=10';
import { dispatchViaWhatsApp, formatInquiryMessage } from '../core/whatsapp.js?v=10';

const MANUAL_DISTRICT_VALUE = '__manual__';

let deliveryData = null;

function renderContactCards(config) {
  const contact = config?.contact || {};
  const brand = config?.brand || {};

  const phoneEl = document.getElementById('contact-phone-value');
  const emailEl = document.getElementById('contact-email-value');
  const addressEl = document.getElementById('contact-address-value');
  const hoursEl = document.getElementById('contact-hours-value');
  const coverageEl = document.getElementById('contact-coverage-value');

  if (phoneEl) phoneEl.textContent = contact.displayPhone || '[EDIT: Phone Number]';
  if (emailEl) {
    const emailVal = contact.email || '[EDIT: Business Email]';
    if (!emailVal.startsWith('[EDIT:') && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) {
      emailEl.innerHTML = `<a href="mailto:${escapeHtml(emailVal)}">${escapeHtml(emailVal)}</a>`;
    } else {
      emailEl.textContent = emailVal;
    }
  }
  const locBadgeEl = document.getElementById('contact-location-badge');
  const locHeadingEl = document.getElementById('contact-location-heading');
  const hasAddress = typeof contact.address === 'string' && contact.address.trim() !== '';

  if (hasAddress) {
    if (locBadgeEl) locBadgeEl.textContent = 'Location';
    if (locHeadingEl) locHeadingEl.textContent = 'Business Address';
    if (addressEl) addressEl.textContent = contact.address.trim();
  } else {
    if (locBadgeEl) locBadgeEl.textContent = 'Service Area';
    if (locHeadingEl) locHeadingEl.textContent = 'Delivery Coverage';
    if (addressEl) addressEl.textContent = 'All 64 Districts of Bangladesh';
  }
  if (hoursEl) hoursEl.textContent = contact.businessHours || '[EDIT: Business Hours]';
  if (coverageEl && brand.deliveryCoverage) coverageEl.textContent = brand.deliveryCoverage;
}

function renderSocialLinks(config) {
  const container = document.getElementById('contact-social-links');
  if (!container) return;

  const socials = config?.socialLinks || {};
  const platforms = [
    { key: 'facebook', label: 'Facebook' },
    { key: 'instagram', label: 'Instagram' },
    { key: 'youtube', label: 'YouTube' },
    { key: 'tiktok', label: 'TikTok' }
  ];

  const valid = platforms.filter(
    (p) => typeof socials[p.key] === 'string' && socials[p.key].trim().startsWith('http')
  );

  if (valid.length === 0) {
    container.innerHTML = `
      <p class="form-hint" style="margin: 0;">
        Official social media links have not been added yet. Update <code>socialLinks</code> inside <code>data/site-config.json</code> to display Facebook, Instagram, YouTube, or TikTok buttons here.
      </p>
    `;
    return;
  }

  container.innerHTML = valid
    .map(
      (p) => `
        <a
          href="${escapeHtml(socials[p.key].trim())}"
          target="_blank"
          rel="noopener noreferrer"
          class="btn btn-outline btn-sm"
        >
          ${escapeHtml(p.label)}
        </a>
      `
    )
    .join('');
}

function populateDistrictSelect(selectEl) {
  if (!selectEl || !deliveryData) return;

  const districts = Array.isArray(deliveryData.districts) ? deliveryData.districts : [];
  const byDivision = new Map();
  districts.forEach((entry) => {
    const division = entry.division || 'Bangladesh';
    if (!byDivision.has(division)) byDivision.set(division, []);
    byDivision.get(division).push(entry);
  });

  const groups = [];
  for (const [division, list] of byDivision.entries()) {
    const options = list
      .map((d) => `<option value="${escapeHtml(d.name)}">${escapeHtml(d.name)}</option>`)
      .join('');
    groups.push(`<optgroup label="${escapeHtml(division)} Division">${options}</optgroup>`);
  }

  const manualOption = deliveryData.allowManualDistrictInput !== false
    ? `<option value="${MANUAL_DISTRICT_VALUE}">Other / Enter District Manually</option>`
    : '';

  selectEl.innerHTML = `
    <option value="">Select district (optional)...</option>
    ${groups.join('')}
    ${manualOption}
  `;
}

function validateAndBuildContactMessage(form) {
  const selectVal = form.elements.namedItem('districtSelect')?.value.trim() || '';
  const isManual = selectVal === MANUAL_DISTRICT_VALUE;

  const rules = [
    { name: 'name', required: true, minLength: 2, label: 'Your Name' },
    { name: 'phone', required: true, type: 'bd-phone', label: 'Mobile / WhatsApp Number' },
    { name: 'topic', required: true, label: 'Inquiry Type' },
    { name: 'message', required: true, minLength: 5, label: 'Message' }
  ];

  if (isManual) {
    rules.push({ name: 'districtManual', required: true, minLength: 2, label: 'District / Area Name' });
  }

  if (!validateForm(form, rules)) return null;

  const district = isManual
    ? (form.elements.namedItem('districtManual')?.value.trim() || '')
    : selectVal;

  if (isManual && !district) {
    const field = form.elements.namedItem('districtManual');
    setFieldError(field, 'District / Area Name is required.');
    field?.focus();
    return null;
  }

  const zone = district ? resolveDeliveryZone(deliveryData, district) : null;

  return formatInquiryMessage('Contact Page Inquiry', [
    { label: 'Name', value: form.elements.namedItem('name').value },
    { label: 'Phone / WhatsApp', value: form.elements.namedItem('phone').value },
    { label: 'Inquiry Type', value: form.elements.namedItem('topic').value },
    { label: 'District', value: district ? (zone ? `${district} (${zone.label})` : district) : '' },
    { label: 'Message', value: form.elements.namedItem('message').value }
  ]);
}

async function copyMessageOrOpenModal(message, statusEl) {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function' && window.isSecureContext) {
      await navigator.clipboard.writeText(message);
      if (statusEl) {
        statusEl.textContent = 'Message copied to clipboard! Paste it into WhatsApp to send to BuyNex BD.';
      }
      showToast('Message copied to clipboard');
      return;
    }
  } catch {
    // Fallback to modal
  }

  await dispatchViaWhatsApp({
    title: 'Copy or Send Message via WhatsApp',
    message
  });
}

function bindEvents() {
  const form = document.getElementById('contact-inquiry-form');
  const districtSelect = document.getElementById('contact-district-select');
  const manualWrap = document.getElementById('contact-manual-district-wrap');
  const copyBtn = document.getElementById('contact-copy-btn');
  const copyStatus = document.getElementById('contact-copy-status');
  const directWaBtn = document.getElementById('contact-direct-whatsapp-btn');

  attachLiveErrorClear(form);

  districtSelect?.addEventListener('change', () => {
    if (manualWrap) {
      manualWrap.classList.toggle('is-hidden', districtSelect.value !== MANUAL_DISTRICT_VALUE);
    }
  });

  form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const message = validateAndBuildContactMessage(form);
    if (!message) return;

    await dispatchViaWhatsApp({
      title: 'Send Message via WhatsApp',
      message,
      triggerEl: document.getElementById('contact-submit-btn')
    });
  });

  copyBtn?.addEventListener('click', async () => {
    if (!form) return;
    const message = validateAndBuildContactMessage(form);
    if (!message) return;
    await copyMessageOrOpenModal(message, copyStatus);
  });

  directWaBtn?.addEventListener('click', (event) => {
    const message = formatInquiryMessage('Direct Contact Message', [
      { label: 'Source', value: 'BuyNex BD Contact Page' },
      { label: 'Message', value: 'Hello BuyNex BD, I have a question regarding your products or services.' }
    ]);
    dispatchViaWhatsApp({
      title: 'Open BuyNex BD WhatsApp Chat',
      message,
      triggerEl: event.currentTarget
    });
  });
}

async function initContactPage() {
  const config = await initSiteLayout();
  renderContactCards(config);
  renderSocialLinks(config);

  try {
    deliveryData = await getDeliveryAreas();
    populateDistrictSelect(document.getElementById('contact-district-select'));
  } catch (err) {
    console.error('Unable to load delivery-areas.json on Contact page:', err);
  }

  bindEvents();
}

initContactPage();
