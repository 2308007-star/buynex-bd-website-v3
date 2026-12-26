# BuyNex BD v4 Upgrade Setup Guide

All v4 upgrades go live immediately after you upload these files to your `buynex-bd-website-v3` GitHub repository.

## 1. Delete the 2 Old Fashion Category Files on GitHub
In GitHub (`buynex-bd-website-v3`), delete:
- `assets/images/categories/fashion-bags.jpg`
- `assets/images/categories/fashion-bags.svg`

## 2. Connect Google Sheet Order Logging, Live Tracking & Email/Telegram Alerts (2 Minutes)
1. Create a Google Sheet named **BuyNex BD Orders & Quotes**.
2. Click **Extensions → Apps Script**, clear any code, and paste **`scripts/google-sheets-orders.gs`**.
3. `ALERT_EMAIL` is pre-set to `buynexbd.official@gmail.com`. For Telegram alerts, also fill in `TELEGRAM_BOT_TOKEN` (from `@BotFather`) and `TELEGRAM_CHAT_ID`.
4. Click **Deploy → New deployment → Web app** (`Execute as: Me`, `Who has access: Anyone`).
5. Copy the Web App URL (`/exec`) and paste it into **`data/site-config.json`** -> `"integrations": { "orderWebhookUrl": "YOUR_URL" }`.
6. Update the `Status` column (`Order Confirmed`, `Sourcing / Packing`, `Handed to Courier`, `Delivered`) in your `Orders` tab and **`https://www.buynex.bd/track.html`** updates live!

## 3. Add/Edit Products Without Coding
- **Option A — Visual Product Builder:** Open **`https://www.buynex.bd/tools/product-builder.html`** (hidden from Google Search & menus). Edit/add products (including Condition, Battery Health, Warranty, RAM, Storage, Processor), compress photos to `.webp` (<150 KB), and download `products.json`.
- **Option B — Google Sheet Live Store Sync:** Import **`scripts/buynex-products-sheet.csv`** into Google Sheets → **File → Share → Publish to web → CSV** → paste that URL into **`data/site-config.json`** -> `"integrations": { "productsSheetCsvUrl": "YOUR_CSV_URL" }`.

## 4. Promo Codes & Facebook Pixel / GA4
- **Promo Codes (`data/coupons.json`):** `BUYNEX5` (5% off, max ৳500, min ৳1,000) and `FIRSTORDER` (৳100 off, min ৳1,500) are ready to test and easy to edit or disable (`"active": false`).
- **Analytics (`data/site-config.json`):** Paste your `metaPixelId` and/or `ga4MeasurementId` whenever ready to auto-enable `PageView`, `ViewContent`, `AddToCart`, `InitiateCheckout`, and `Purchase` tracking.
