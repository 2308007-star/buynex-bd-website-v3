/**
 * BuyNex BD — Info & Legal Pages Controller (About, Privacy, Terms)
 * Initializes shared layout, populates live contact info from site-config.json,
 * and binds optional WhatsApp inquiry buttons.
 */

import { initSiteLayout } from '../components/layout-init.js?v=10';
import { dispatchViaWhatsApp, formatInquiryMessage } from '../core/whatsapp.js?v=10';

async function initInfoPage() {
  const config = await initSiteLayout();
  const contact = config?.contact || {};

  document.querySelectorAll('[data-config-phone]').forEach((el) => {
    el.textContent = contact.displayPhone || '[EDIT: Phone Number]';
  });

  document.querySelectorAll('[data-config-email]').forEach((el) => {
    el.textContent = contact.email || '[EDIT: Business Email]';
  });

  const hasAddress = typeof contact.address === 'string' && contact.address.trim() !== '';
  document.querySelectorAll('[data-config-address-wrap]').forEach((wrap) => {
    wrap.classList.toggle('is-hidden', !hasAddress);
  });
  document.querySelectorAll('[data-config-address]').forEach((el) => {
    el.textContent = hasAddress ? contact.address.trim() : '';
  });

  const aboutWaBtn = document.getElementById('about-whatsapp-btn');
  if (aboutWaBtn) {
    aboutWaBtn.addEventListener('click', (event) => {
      const message = formatInquiryMessage('General Inquiry', [
        { label: 'Source Page', value: 'About Us' },
        { label: 'Message', value: 'Hello BuyNex BD, I would like to learn more about your products and services.' }
      ]);
      dispatchViaWhatsApp({
        title: 'Chat with BuyNex BD on WhatsApp',
        message,
        triggerEl: event.currentTarget
      });
    });
  }
}

initInfoPage();
