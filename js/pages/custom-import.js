/**
 * BuyNex BD — China-to-Bangladesh Custom Import Portal Controller
 * - Populates all 64 Bangladesh districts + manual district entry (using existing delivery-areas.json)
 * - Validates Custom Import Request Form (BD phone, URLs, positive integers, optional budget/image URL)
 * - Formats structured WhatsApp message & provides Copy Message fallback
 * - Never invents shipping rates or delivery dates, and never stores customer PII in localStorage
 */

import { showToast } from '../components/cart-drawer.js?v=6';
import { initSiteLayout } from '../components/layout-init.js?v=6';
import { getDeliveryAreas, resolveDeliveryZone } from '../core/data-loader.js?v=6';
import { attachLiveErrorClear, setFieldError, validateForm } from '../core/form-validator.js?v=6';
import { escapeHtml, formatCurrency } from '../core/formatters.js?v=6';
import { dispatchViaWhatsApp, formatInquiryMessage } from '../core/whatsapp.js?v=6';

const MANUAL_DISTRICT_VALUE = '__manual__';

let deliveryData = null;
let currencySymbol = '৳';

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
    <option value="">Select district...</option>
    ${groups.join('')}
    ${manualOption}
  `;
}

function getDistrictInfo(form) {
  const selectVal = form.elements.namedItem('districtSelect')?.value.trim() || '';
  const isManual = selectVal === MANUAL_DISTRICT_VALUE;
  const district = isManual
    ? (form.elements.namedItem('districtManual')?.value.trim() || '')
    : selectVal;
  const zone = district ? resolveDeliveryZone(deliveryData, district) : null;
  return { isManual, district, zone };
}

function validateAndBuildImportMessage(form) {
  const { isManual, district, zone } = getDistrictInfo(form);

  const rules = [
    { name: 'customerName', required: true, minLength: 2, label: 'Customer Name' },
    { name: 'phone', required: true, type: 'bd-phone', label: 'Phone / WhatsApp Number' },
    { name: 'productDescription', required: true, minLength: 5, label: 'Product Name or Description' },
    { name: 'productLink', required: true, type: 'url', label: 'Product Link' },
    { name: 'imageUrl', required: false, type: 'url', label: 'Product Image URL' },
    { name: 'estimatedQuantity', required: true, type: 'integer', min: 1, label: 'Estimated Quantity' },
    { name: 'estimatedBudget', required: false, type: 'number', min: 1, label: 'Estimated Budget' },
    { name: 'shippingMethod', required: true, label: 'Preferred Shipping Method' },
    { name: 'districtSelect', required: true, label: 'Delivery District' }
  ];

  if (isManual) {
    rules.push({ name: 'districtManual', required: true, minLength: 2, label: 'District / Area Name' });
  }

  if (!validateForm(form, rules)) return null;

  if (!district) {
    const field = isManual ? form.elements.namedItem('districtManual') : form.elements.namedItem('districtSelect');
    setFieldError(field, 'Delivery District is required.');
    field?.focus();
    return null;
  }

  const budgetRaw = form.elements.namedItem('estimatedBudget').value.trim();
  const formattedBudget = budgetRaw ? formatCurrency(Number(budgetRaw), currencySymbol) : '';

  return formatInquiryMessage('China-to-Bangladesh Custom Import Request', [
    { label: 'Customer Name', value: form.elements.namedItem('customerName').value },
    { label: 'Phone / WhatsApp', value: form.elements.namedItem('phone').value },
    { label: 'Product Description', value: form.elements.namedItem('productDescription').value },
    { label: 'Product Link', value: form.elements.namedItem('productLink').value },
    { label: 'Product Image URL', value: form.elements.namedItem('imageUrl').value },
    { label: 'Estimated Quantity', value: `${form.elements.namedItem('estimatedQuantity').value} units` },
    { label: 'Estimated Budget', value: formattedBudget },
    { label: 'Preferred Shipping Method', value: form.elements.namedItem('shippingMethod').value },
    { label: 'Delivery District', value: zone ? `${district} (${zone.label})` : district },
    { label: 'Additional Requirements', value: form.elements.namedItem('additionalRequirements').value },
    { label: 'Confirmation Note', value: 'Please review availability and share a custom quotation in BDT on WhatsApp.' }
  ]);
}

async function copyMessageOrOpenModal(message, statusEl) {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function' && window.isSecureContext) {
      await navigator.clipboard.writeText(message);
      if (statusEl) {
        statusEl.textContent = 'Custom import request copied! Paste it into WhatsApp to send to BuyNex BD.';
      }
      showToast('Import request copied to clipboard');
      return;
    }
  } catch {
    // Fallback to modal
  }

  await dispatchViaWhatsApp({
    title: 'Copy or Send Custom Import Request via WhatsApp',
    message
  });
}

function bindEvents() {
  const form = document.getElementById('custom-import-form');
  const districtSelect = document.getElementById('imp-district-select');
  const manualWrap = document.getElementById('imp-manual-district-wrap');
  const copyBtn = document.getElementById('imp-copy-btn');
  const copyStatus = document.getElementById('imp-copy-status');

  attachLiveErrorClear(form);

  districtSelect?.addEventListener('change', () => {
    if (manualWrap) {
      manualWrap.classList.toggle('is-hidden', districtSelect.value !== MANUAL_DISTRICT_VALUE);
    }
  });

  form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const message = validateAndBuildImportMessage(form);
    if (!message) return;

    await dispatchViaWhatsApp({
      title: 'Send Custom Import Request via WhatsApp',
      message,
      triggerEl: document.getElementById('imp-submit-btn')
    });
  });

  copyBtn?.addEventListener('click', async () => {
    if (!form) return;
    const message = validateAndBuildImportMessage(form);
    if (!message) return;
    await copyMessageOrOpenModal(message, copyStatus);
  });

  const openGeneralImportChat = (event) => {
    const message = formatInquiryMessage('China Custom Import Inquiry', [
      { label: 'Service', value: 'China-to-Bangladesh Custom Product Sourcing' },
      { label: 'Message', value: 'Hello BuyNex BD, I want to import a product from China to Bangladesh and would like a quotation.' }
    ]);
    dispatchViaWhatsApp({
      title: 'Chat with BuyNex BD Custom Import Team',
      message,
      triggerEl: event.currentTarget
    });
  };

  document.getElementById('hero-whatsapp-import-btn')?.addEventListener('click', openGeneralImportChat);
  document.getElementById('bottom-whatsapp-import-btn')?.addEventListener('click', openGeneralImportChat);
}

async function initCustomImportPage() {
  const config = await initSiteLayout();
  currencySymbol = config?.brand?.currencySymbol || '৳';

  try {
    deliveryData = await getDeliveryAreas();
    populateDistrictSelect(document.getElementById('imp-district-select'));
  } catch (err) {
    console.error('Unable to load delivery-areas.json:', err);
  }

  bindEvents();
}

initCustomImportPage();
