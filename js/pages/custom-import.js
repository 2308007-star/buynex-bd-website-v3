/**
 * BuyNex BD — China-to-Bangladesh Custom Import Portal Controller
 * - Populates all 64 Bangladesh districts + manual district entry (using existing delivery-areas.json)
 * - Validates Custom Import Request Form (BD phone, URLs, positive integers, optional budget/image URL)
 * - Formats structured WhatsApp message & provides Copy Message fallback
 * - Never invents shipping rates or delivery dates, and never stores customer PII in localStorage
 */

import { showToast } from '../components/cart-drawer.js?v=10';
import { initSiteLayout } from '../components/layout-init.js?v=10';
import { getDeliveryAreas, resolveDeliveryZone } from '../core/data-loader.js?v=10';
import { attachLiveErrorClear, setFieldError, validateForm } from '../core/form-validator.js?v=10';
import { escapeHtml, formatCurrency } from '../core/formatters.js?v=10';
import { generateOrderId, submitToOrderWebhook } from '../core/orders.js?v=10';
import { dispatchViaWhatsApp, formatInquiryMessage } from '../core/whatsapp.js?v=10';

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


function detectChinaPlatform(urlStr) {
  const u = String(urlStr || '').toLowerCase();
  if (u.includes('1688.com')) return '1688.com (China Wholesale)';
  if (u.includes('taobao.com') || u.includes('tmall.com')) return 'Taobao / Tmall';
  if (u.includes('alibaba.com')) return 'Alibaba.com';
  if (u.includes('aliexpress.com')) return 'AliExpress';
  if (u.includes('jd.com')) return 'JD.com';
  if (u.includes('pinduoduo') || u.includes('yangkeduo')) return 'Pinduoduo';
  return u.startsWith('http') ? 'Custom Supplier Link' : '';
}

function initImportCalculator(config) {
  const linkEl = document.getElementById('calc-link');
  const badgeEl = document.getElementById('calc-platform-badge');
  const currencyEl = document.getElementById('calc-currency');
  const unitPriceEl = document.getElementById('calc-unit-price');
  const rateEl = document.getElementById('calc-fx-rate');
  const qtyEl = document.getElementById('calc-qty');
  const weightEl = document.getElementById('calc-weight');
  const modeEl = document.getElementById('calc-shipping-mode');
  const customKgRateEl = document.getElementById('calc-custom-kg-rate');
  const outProductEl = document.getElementById('calc-out-product-bdt');
  const outShippingEl = document.getElementById('calc-out-shipping');
  const outTotalEl = document.getElementById('calc-out-total');
  const fillBtn = document.getElementById('calc-fill-form-btn');
  if (!unitPriceEl || !currencyEl) return;

  const defaultRmb = Number(config?.integrations?.defaultRmbToBdt) || 17.2;
  const defaultUsd = Number(config?.integrations?.defaultUsdToBdt) || 122.0;
  if (rateEl && !rateEl.value) rateEl.value = String(defaultRmb);

  currencyEl.addEventListener('change', () => {
    if (!rateEl) return;
    rateEl.value = currencyEl.value === 'USD' ? String(defaultUsd) : String(defaultRmb);
    recalc();
  });

  const recalc = () => {
    if (badgeEl && linkEl) {
      const detected = detectChinaPlatform(linkEl.value);
      badgeEl.textContent = detected ? `Detected: ${detected}` : 'Supports 1688 · Taobao · Alibaba · AliExpress · JD';
      badgeEl.classList.toggle('is-detected', Boolean(detected));
    }

    const unitPrice = Math.max(0, Number(unitPriceEl.value) || 0);
    const fx = Math.max(0, Number(rateEl?.value) || 0);
    const qty = Math.max(1, parseInt(qtyEl?.value, 10) || 1);
    const weight = Math.max(0, Number(weightEl?.value) || 0);
    const customKgRate = Math.max(0, Number(customKgRateEl?.value) || 0);

    const productBdt = Math.round(unitPrice * fx * qty);
    if (outProductEl) outProductEl.textContent = formatCurrency(productBdt, currencySymbol);

    if (customKgRate > 0 && weight > 0) {
      const shipBdt = Math.round(weight * customKgRate);
      if (outShippingEl) outShippingEl.textContent = `${formatCurrency(shipBdt, currencySymbol)} (${weight}kg × ৳${customKgRate}/kg)`;
      if (outTotalEl) outTotalEl.textContent = formatCurrency(productBdt + shipBdt, currencySymbol);
    } else {
      if (outShippingEl) outShippingEl.textContent = '1-on-1 Quote on WhatsApp (Air/Sea per kg)';
      if (outTotalEl) outTotalEl.textContent = productBdt > 0
        ? `${formatCurrency(productBdt, currencySymbol)} + Shipping (1-on-1)`
        : 'Enter product price above';
    }
  };

  [linkEl, unitPriceEl, rateEl, qtyEl, weightEl, modeEl, customKgRateEl].forEach((el) => {
    el?.addEventListener('input', recalc);
    el?.addEventListener('change', recalc);
  });

  fillBtn?.addEventListener('click', () => {
    const form = document.getElementById('custom-import-form');
    if (!form) return;
    if (linkEl?.value.trim()) form.elements.namedItem('productLink').value = linkEl.value.trim();
    if (qtyEl?.value) form.elements.namedItem('estimatedQuantity').value = qtyEl.value;
    if (modeEl?.value) form.elements.namedItem('shippingMethod').value = modeEl.value;

    const unitPrice = Number(unitPriceEl.value) || 0;
    const fx = Number(rateEl?.value) || 0;
    const qty = Math.max(1, parseInt(qtyEl?.value, 10) || 1);
    const prodBdt = Math.round(unitPrice * fx * qty);
    if (prodBdt > 0) form.elements.namedItem('estimatedBudget').value = String(prodBdt);

    const reqField = form.elements.namedItem('additionalRequirements');
    const summaryBits = [
      unitPrice > 0 ? `Unit Price: ${currencyEl.value} ${unitPrice} (Rate: ${fx})` : '',
      weightEl?.value ? `Estimated Weight: ${weightEl.value} kg` : '',
      'Air/Sea per-kg shipping rate to be finalized 1-on-1 on WhatsApp.'
    ].filter(Boolean).join(' | ');
    if (reqField && summaryBits) {
      reqField.value = reqField.value ? `${reqField.value}
${summaryBits}` : summaryBits;
    }

    document.getElementById('import-request-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    showToast('Estimate details transferred into your Custom Import Request form!');
  });

  recalc();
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

    submitToOrderWebhook({
      type: 'import',
      quoteId: generateOrderId('IMP'),
      customerName: form.elements.namedItem('customerName')?.value || '',
      phone: form.elements.namedItem('phone')?.value || '',
      district: form.elements.namedItem('districtSelect')?.value || '',
      summary: message,
      notes: form.elements.namedItem('additionalRequirements')?.value || ''
    }).catch(() => {});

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

  initImportCalculator(config);
  bindEvents();
}

initCustomImportPage();
