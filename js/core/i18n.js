/**
 * BuyNex BD — Bilingual Switcher (English / বাংলা) (v10)
 * Persists user preference in localStorage and updates marked UI labels seamlessly.
 */

const LANG_KEY = 'buynex_bd_lang_v1';

const DICT_BN = {
  // Top bar & Nav
  'top.delivery': 'সারাদেশে ডেলিভারি',
  'top.route': 'চায়না থেকে বাংলাদেশ',
  'top.partner': 'বিশ্বস্ত শপিং পার্টনার',
  'nav.all_categories': 'সব ক্যাটাগরি',
  'nav.home': 'হোম',
  'nav.shop': 'শপ',
  'nav.categories': 'ক্যাটাগরি',
  'nav.flash_sale': 'ফ্ল্যাশ সেল',
  'nav.china_import': 'চায়না ইম্পোর্ট',
  'nav.wholesale': 'হোলসেল',
  'nav.track': 'অর্ডার ট্র্যাক',
  'nav.about': 'আমাদের সম্পর্কে',
  'nav.contact': 'যোগাযোগ',
  'header.search_placeholder': 'প্রোডাক্ট বা SKU খুঁজুন...',
  'header.wholesale_label': 'হোলসেল',
  'header.wholesale_val': 'বাল্ক ও MOQ',
  'header.cart': 'কার্ট',
  // Hero & Home
  'hero.cta_shop': 'এখনই কিনুন →',
  'hero.cta_import': 'চায়না কাস্টম ইম্পোর্ট',
  'hero.subcopy': 'চায়না থেকে বাংলাদেশে বিশ্বস্ত ই-কমার্স ও ইম্পোর্ট পার্টনার — ৬৪ জেলায় খুচরা, পাইকারি ও কাস্টম সোর্সিং।',
  'home.shop_by_cat': 'ক্যাটাগরি অনুযায়ী শপিং',
  'home.flash_sale': 'ফ্ল্যাশ সেল',
  'home.best_sellers': 'জনপ্রিয় প্রোডাক্টসমূহ',
  'home.why_title': 'কেন BuyNex BD থেকে কিনবেন?',
  'home.china_title': 'চায়না থেকে কোনো পণ্য আনতে চান?',
  // Product & Shop
  'btn.add_to_cart': 'কার্টে যোগ করুন',
  'btn.buy_now': 'এখনই অর্ডার',
  'btn.compare': 'তুলনা',
  'btn.order_whatsapp': 'হোয়াটসঅ্যাপে অর্ডার',
  'shop.title': 'সব প্রোডাক্ট দেখুন',
  'shop.filters': 'ফিল্টারসমূহ',
  'shop.tech_filters': 'ল্যাপটপ ও ফোন স্পেক্স',
  // Cart & Checkout
  'cart.title': 'শপিং কার্ট ও এক্সপ্রেস চেকআউট',
  'cart.summary': 'অর্ডার সামারি',
  'cart.checkout_heading': '১-পেজ এক্সপ্রেস চেকআউট ও ডেলিভারি তথ্য',
  'cart.place_order': 'অর্ডার কনফার্ম করুন (Order ID পান)',
  'cart.whatsapp_order': 'সরাসরি হোয়াটসঅ্যাপে অর্ডার',
  'cart.copy_order': 'অর্ডার মেসেজ কপি করুন',
  'cart.promo_label': 'প্রোমো কোড / কুপন',
  'cart.promo_apply': 'অ্যাপ্লাই',
  'cart.inspection_note': 'পার্সেল রিসিভ করার সময় ডেলিভারি রাইডারের সামনেই প্রোডাক্ট চেক করে নিন।',
  // Track
  'track.title': 'লাইভ অর্ডার ট্র্যাকিং',
  'track.subtitle': 'আপনার Order ID অথবা মোবাইল নম্বর দিয়ে অর্ডারের বর্তমান অবস্থা দেখুন।',
  'track.search_btn': 'অর্ডার ট্র্যাক করুন',
  // China Import
  'import.calc_title': 'চায়না-টু-বাংলাদেশ ইম্পোর্ট কস্ট এস্টিমেটর',
  'import.calc_sub': '1688, Taobao বা Alibaba লিংক ও পণ্যের দাম দিন — এয়ার/সি প্রতি কেজি চার্জ কাস্টমারের সাথে ১-অন-১ হোয়াটসঅ্যাপে কনফার্ম করা হয়।',
  // Wholesale
  'ws.builder_title': 'হোলসেল বাল্ক কোট লিস্ট বিল্ডার',
  'ws.builder_sub': 'একাধিক প্রোডাক্ট ও পরিমাণ সিলেক্ট করে এক ক্লিকেই কাস্টম হোলসেল রেট রিকোয়েস্ট করুন।',
  // Footer
  'footer.updates_title': 'অফার ও স্টক আপডেট পান',
  'footer.updates_sub': 'সর্বশেষ ফ্ল্যাশ সেল, নতুন স্টক ও ইম্পোর্ট অফার সরাসরি হোয়াটসঅ্যাপে পান।',
  'footer.updates_btn': 'আপডেট নিন',
  'footer.quick_links': 'কুইক লিংক',
  'footer.customer_care': 'কাস্টমার কেয়ার',
  'footer.contact_us': 'যোগাযোগ'
};

const listeners = new Set();

export function getLang() {
  try {
    const saved = window.localStorage.getItem(LANG_KEY);
    return saved === 'bn' ? 'bn' : 'en';
  } catch {
    return 'en';
  }
}

export function t(key, enFallback = '') {
  if (getLang() === 'bn' && Object.prototype.hasOwnProperty.call(DICT_BN, key)) {
    return DICT_BN[key];
  }
  return enFallback;
}

export function applyTranslations(root = document) {
  const lang = getLang();
  document.documentElement.lang = lang === 'bn' ? 'bn' : 'en';

  root.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (!el.dataset.i18nEn) {
      el.dataset.i18nEn = el.textContent;
    }
    el.textContent = lang === 'bn' && DICT_BN[key] ? DICT_BN[key] : el.dataset.i18nEn;
  });

  root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    const key = el.getAttribute('data-i18n-placeholder');
    if (!el.dataset.i18nPlaceholderEn) {
      el.dataset.i18nPlaceholderEn = el.getAttribute('placeholder') || '';
    }
    el.setAttribute(
      'placeholder',
      lang === 'bn' && DICT_BN[key] ? DICT_BN[key] : el.dataset.i18nPlaceholderEn
    );
  });

  document.querySelectorAll('[data-lang-toggle]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(lang === 'bn'));
    btn.innerHTML = lang === 'bn'
      ? '<span class="lang-active">বাংলা</span> | EN'
      : 'বাংলা | <span class="lang-active">EN</span>';
  });
}

export function setLang(nextLang) {
  const normalized = nextLang === 'bn' ? 'bn' : 'en';
  try {
    window.localStorage.setItem(LANG_KEY, normalized);
  } catch {
    // Ignore storage restriction
  }
  applyTranslations(document);
  listeners.forEach((cb) => {
    try { cb(normalized); } catch {}
  });
}

export function toggleLang() {
  setLang(getLang() === 'bn' ? 'en' : 'bn');
}

export function onLangChange(callback) {
  listeners.add(callback);
  return () => listeners.delete(callback);
}
