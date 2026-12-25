# BuyNex BD — Complete Website Management & Deployment Guide

This beginner-friendly guide explains how to configure your **BuyNex BD** website (logo, WhatsApp number, products, prices, delivery charges, social links), upload it to GitHub, and deploy it for **free on Cloudflare Pages**—without needing coding knowledge.

---

## 1. Final Pre-Launch Configuration Checklist

Before publishing your live website, update these editable files:

### A. Add Your Original BuyNex BD Logo (Unchanged)
1. Prepare your original **BuyNex BD** logo image (PNG with clean or transparent background works best).
2. Rename the file to **`logo.png`**.
3. Place it inside this exact folder:
   `assets/images/brand/logo.png`
4. The website displays your original logo unchanged (no cropping, recoloring, or distortion).
5. *(Optional Favicon)* A clean default SVG browser tab icon is already included at `assets/images/brand/favicon.svg`. You can keep it or replace it later.

### B. Configure WhatsApp Number, Contact Info & Social Media (`data/site-config.json`)
Open **`data/site-config.json`** in VS Code, Notepad, or directly inside GitHub:

```json
"contact": {
  "whatsappNumber": "8801XXXXXXXXX",
  "displayPhone": "+880 1XXX-XXXXXX",
  "email": "your-email@example.com",
  "address": "Your Business Address, Dhaka, Bangladesh",
  "businessHours": "10:00 AM - 10:00 PM (Sat - Thu)"
}
```

* **`whatsappNumber`**: Enter digits only with Bangladesh country code `880` (no `+`, spaces, or dashes). Example: `"8801712345678"`.
* **Social Media (`socialLinks`)**: Paste full URLs starting with `https://` for Facebook, Instagram, YouTube, or TikTok:
  ```json
  "socialLinks": {
    "facebook": "https://www.facebook.com/YourPageName",
    "instagram": "https://www.instagram.com/YourHandle",
    "youtube": "",
    "tiktok": ""
  }
  ```
  Any blank platform (`""`) is hidden automatically across the Footer and Contact Us page so there are never broken links.
* **Announcement Bar**: Edit `announcementBar.text` to update the top banner on all 10 pages, or set `"enabled": false` to hide it.

### C. Configure Bangladesh Delivery Charges & 64 Districts (`data/delivery-areas.json`)
Open **`data/delivery-areas.json`**. All **64 districts of Bangladesh** are already included:
* **Inside Dhaka & Dhaka Sub-Areas:** Assigned to `"inside-dhaka"` and `"dhaka-sub"`.
* **Outside Dhaka (All Other Districts & Manual Entries):** Assigned to `"outside-dhaka"`.
* **Set Delivery Charges:** Replace `"charge": null` with a number in Taka (no quotes, no `৳` symbol):
  * Example: `"charge": 70` (Inside Dhaka), `"charge": 100` (Dhaka Sub-Areas), `"charge": 130` (Outside Dhaka).
  * Leave `"charge": null` if you prefer the cart to display **"To be confirmed on WhatsApp"**.
* **Estimated Timeframe Note:** Replace `"[EDIT: Delivery timeframe]"` with your real timeframe or leave blank `""`.

### D. Update Policy Placeholders (`about.html`, `privacy.html`, `terms.html`)
Search for `[EDIT:` in these three HTML files and replace the marked placeholders with your real business decisions:
* `about.html`: Optional company story note.
* `privacy.html`: `[EDIT: Effective Date]`.
* `terms.html`: `[EDIT: Effective Date]`, Delivery Policy details, and Return/Replacement/Cancellation rules.

---

## 2. Managing Products Without Coding (`data/products.json`)

> **Important:** `data/products.json` is your **live store catalog** (it starts empty `[]` so sample/demo products never appear on your live site). `data/products.sample.json` is only a copy-paste reference template and is never loaded into the live storefront.

### A. Add a New Product
1. Open **`data/products.sample.json`** and copy one complete product block (from `{` to `}`).
2. Open **`data/products.json`** and paste it between `[` and `]`.
3. Replace every field with your real product information:
   * **`id`**: Unique short code (e.g., `"bnx-001"`). Never repeat an `id`.
   * **`sku`**: Inventory SKU (e.g., `"BNX-EL-001"`).
   * **`slug`**: URL-friendly lowercase text with hyphens only (e.g., `"monster-airstar-c01"`).
   * **`name`**: Real product title.
   * **`category`**: Must match a `"slug"` in `data/categories.json` (`"electronics-gadgets"`, `"home-kitchen"`, `"fashion-bags"`, `"wholesale-bulk"`).
   * **`visible`**: `true` (shown) or `false` (hidden).
   * **`stock_status`**: `"in_stock"`, `"low_stock"`, `"pre_order"`, or `"out_of_stock"`.
4. When listing multiple products, add a comma `,` after each `}` **except the last product**.

### B. Edit Prices, Sales & Homepage Features
* **`retail_price`**: Regular price in Taka as a number (e.g., `1850`).
* **`sale_price`**: Set to a lower number (e.g., `1590`) to display a discount `%` badge and crossed-out price, or `null` for no sale.
* **`is_flash_sale` / `is_best_seller`**: Set to `true` to feature on the Homepage. (To show a Flash Sale countdown, set `flashSale.endDateISO` in `data/site-config.json`, e.g., `"2026-12-31T23:59:59+06:00"`.)

### C. Add & Optimize Product Images
1. Resize photos to square `1:1` (around `800x800px`), convert to **WebP** or compressed **JPG** (under 150–200KB each for fast mobile loading in Bangladesh).
2. Place them inside **`assets/images/products/`**.
3. Reference them in the product's `"images"` array:
   ```json
   "images": [
     "assets/images/products/my-product-1.webp",
     "assets/images/products/my-product-2.webp"
   ]
   ```

### D. Set MOQ & Wholesale Pricing Tiers
1. Set `"wholesale_available": true` and `"moq": 10` (your minimum bulk quantity).
2. Add your real quantity tiers in `"wholesale_tiers"`:
   ```json
   "wholesale_tiers": [
     { "min_qty": 10, "max_qty": 24, "unit_price": 1350 },
     { "min_qty": 25, "max_qty": 49, "unit_price": 1250 },
     { "min_qty": 50, "max_qty": null, "unit_price": 1150 }
   ]
   ```
   * Use `"max_qty": null` for the top open-ended tier (`50+`).
   * Products with `"wholesale_available": false` will automatically stay out of the Wholesale Catalog and Bulk Calculator.

### E. Hide or Delete a Product
* **Hide temporarily:** Set `"visible": false` in `data/products.json`.
* **Delete permanently:** Remove the entire `{ ... }` block and ensure no trailing comma remains before `]`.

### F. Adding Genuine Customer Reviews (Later)
The Homepage Customer Reviews section stays hidden while `data/reviews.json` is `[]` and `features.showReviews` is `false`. Once you have real verified customer feedback:
1. Add entries to **`data/reviews.json`**:
   ```json
   [
     {
       "name": "Customer Name",
       "location": "Dhaka",
       "product": "Product Name",
       "comment": "Exact genuine customer feedback."
     }
   ]
   ```
2. Set `"showReviews": true` inside **`data/site-config.json`**.

---

## 3. Beginner-Friendly GitHub Upload Guide

### Option 1: Upload Directly in Browser (No Git Software Required)
1. Create a free account at **github.com** and sign in.
2. Click the **`+`** button in the top-right corner → **New repository**.
3. Enter a repository name (for example: `buynex-bd-website`), choose **Private** or **Public**, and click **Create repository**.
4. On the empty repository page, click **uploading an existing file**.
5. Extract the ZIP on your computer, open the **`buynex-bd`** folder, select **all files and folders inside it** (`index.html`, `shop.html`, `css/`, `data/`, `js/`, `assets/`, `_headers`, `_redirects`, `robots.txt`, `sitemap.xml`, `README.md`), and drag them into the GitHub upload area.
   * *Tip:* Upload the contents *inside* `buynex-bd/` so `index.html` sits at the root of your repository (not inside an extra nested `buynex-bd/` folder).
6. Enter a commit message (e.g., `Initial BuyNex BD website upload`) and click **Commit changes**.

### Option 2: Upload via Git Command Line (Optional)
```bash
cd buynex-bd
git init
git add .
git commit -m "Initial BuyNex BD static website"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/buynex-bd-website.git
git push -u origin main
```

---

## 4. Free Deployment on Cloudflare Pages & `.pages.dev` Subdomain

1. Sign up or log in at **dash.cloudflare.com** (Free plan — no credit card required).
2. In the left sidebar, go to **Workers & Pages** → click **Create** → select the **Pages** tab → click **Connect to Git**.
3. Authorize your GitHub account and select your **`buynex-bd-website`** repository.
4. On the **Set up builds and deployments** screen:
   * **Project name:** Choose a clean name such as `buynex-bd`. This sets your **free `.pages.dev` subdomain** to:
     `https://buynex-bd.pages.dev`
     *(If that name is taken, choose another available name such as `buynexbd` or `buynex-bd-store`.)*
   * **Production branch:** `main`
   * **Framework preset:** `None`
   * **Build command:** *(leave completely empty)*
   * **Build output directory:** `/` *(or `buynex-bd` only if you uploaded the outer folder itself)*
5. Click **Save and Deploy**. Cloudflare Pages builds and deploys your site globally with free HTTPS/SSL in under a minute.
6. Every future edit you commit on GitHub automatically triggers a new live deployment.

### Update Your Live URL in SEO Files (After First Deploy)
Once you know your live `.pages.dev` URL (or custom domain, which you can attach anytime under **Cloudflare Pages → Custom domains**):
1. Replace `https://buynex-bd.pages.dev` with your live URL in:
   * `robots.txt`
   * `sitemap.xml`
   * The `<link rel="canonical">` and `og:url` / `og:image` meta tags inside the 10 `.html` files.
2. Commit the update to GitHub so Cloudflare Pages redeploys automatically.

---

## 5. Testing Locally Before Deployment

Because the site uses ES Modules (`type="module"`) and `fetch()` for JSON files, always test via a local HTTP server (not by double-clicking `index.html`):
* **Python:** `python -m http.server 8000` inside `buynex-bd/` → open `http://localhost:8000/`
* **VS Code:** Install *Live Server*, right-click `index.html` → **Open with Live Server**
* **Node.js:** `npx serve .` inside `buynex-bd/`
