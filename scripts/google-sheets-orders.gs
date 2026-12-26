/**
 * BuyNex BD — Google Sheets Order Logger, Live Tracker & Instant Alerts (Email + Telegram)
 * -----------------------------------------------------------------------------------------
 * HOW TO DEPLOY (2 minutes):
 * 1. Create a new Google Sheet named "BuyNex BD Orders & Quotes".
 * 2. Click Extensions -> Apps Script, delete any default code, and paste this entire file.
 * 3. Update ALERT_EMAIL (and optionally TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID).
 * 4. Click Deploy -> New deployment -> Web app:
 *      - Execute as: Me
 *      - Who has access: Anyone
 * 5. Copy the Web App URL (ends with /exec) and paste it into:
 *      data/site-config.json -> "integrations": { "orderWebhookUrl": "YOUR_URL_HERE" }
 */

const ALERT_EMAIL = 'buynexbd.official@gmail.com';
const TELEGRAM_BOT_TOKEN = ''; // Optional: Get from @BotFather on Telegram
const TELEGRAM_CHAT_ID = '';   // Optional: Your numeric Telegram chat ID

function getOrCreateSheet(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function sendAlerts(subject, textBody) {
  if (ALERT_EMAIL) {
    try {
      MailApp.sendEmail({ to: ALERT_EMAIL, subject: subject, body: textBody });
    } catch (e) {}
  }
  if (TELEGRAM_BOT_TOKEN && TELEGRAM_CHAT_ID) {
    try {
      UrlFetchApp.fetch('https://api.telegram.org/bot' + TELEGRAM_BOT_TOKEN + '/sendMessage', {
        method: 'post',
        contentType: 'application/json',
        payload: JSON.stringify({
          chat_id: TELEGRAM_CHAT_ID,
          text: subject + '\n\n' + textBody
        }),
        muteHttpExceptions: true
      });
    } catch (e) {}
  }
}

function doPost(e) {
  try {
    const raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const data = JSON.parse(raw);
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const now = new Date();
    const type = String(data.type || 'order').toLowerCase();

    if (type === 'order') {
      const sheet = getOrCreateSheet(ss, 'Orders', [
        'Timestamp', 'Order ID', 'Status', 'Courier / Tracking Note',
        'Customer Name', 'Phone', 'District', 'Zone', 'Address',
        'Payment Method', 'Items Summary', 'Total Qty',
        'Subtotal (BDT)', 'Coupon', 'Discount (BDT)', 'Delivery (BDT)', 'Total (BDT)', 'Notes'
      ]);

      const orderId = data.orderId || ('BNX-' + Utilities.formatDate(now, 'Asia/Dhaka', 'yyMMdd-HHmm'));
      sheet.appendRow([
        now,
        orderId,
        'Order Confirmed',
        'Preparing for dispatch',
        data.customerName || '',
        data.phone || '',
        data.district || '',
        data.zoneLabel || '',
        data.address || '',
        data.paymentMethod || 'Cash on Delivery',
        data.itemsSummary || '',
        data.totalQty || 0,
        data.subtotal || 0,
        data.couponCode || '',
        data.discount || 0,
        data.deliveryCharge !== undefined && data.deliveryCharge !== null ? data.deliveryCharge : 'TBD',
        data.total || 0,
        data.notes || ''
      ]);

      const alertBody = [
        'Order ID: ' + orderId,
        'Customer: ' + (data.customerName || '') + ' (' + (data.phone || '') + ')',
        'District: ' + (data.district || '') + ' [' + (data.zoneLabel || '') + ']',
        'Address: ' + (data.address || ''),
        'Payment: ' + (data.paymentMethod || 'Cash on Delivery'),
        'Items: ' + (data.itemsSummary || ''),
        'Total: ৳' + (data.total || 0) + (data.couponCode ? ' (Coupon: ' + data.couponCode + ')' : ''),
        data.notes ? ('Notes: ' + data.notes) : ''
      ].filter(Boolean).join('\n');

      sendAlerts('[BuyNex BD] New Order ' + orderId + ' — ৳' + (data.total || 0), alertBody);
      return jsonOut({ ok: true, orderId: orderId, status: 'Order Confirmed' });
    }

    // China Custom Import or Wholesale Bulk Quote
    const qSheet = getOrCreateSheet(ss, 'Quotes', [
      'Timestamp', 'Quote Type', 'Quote ID', 'Customer / Business', 'Phone', 'District', 'Details', 'Extra Notes'
    ]);
    const quoteId = data.quoteId || ('QT-' + Utilities.formatDate(now, 'Asia/Dhaka', 'yyMMdd-HHmm'));
    qSheet.appendRow([
      now,
      type === 'wholesale' ? 'Wholesale Quote' : 'China Custom Import',
      quoteId,
      data.customerName || '',
      data.phone || '',
      data.district || '',
      data.summary || '',
      data.notes || ''
    ]);

    sendAlerts(
      '[BuyNex BD] New ' + (type === 'wholesale' ? 'Wholesale' : 'China Import') + ' Quote ' + quoteId,
      'From: ' + (data.customerName || '') + ' (' + (data.phone || '') + ')\nDistrict: ' + (data.district || '') + '\n\n' + (data.summary || '')
    );
    return jsonOut({ ok: true, quoteId: quoteId });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  }
}

function doGet(e) {
  try {
    const orderId = String((e && e.parameter && e.parameter.orderId) || '').trim().toUpperCase();
    const phone = String((e && e.parameter && e.parameter.phone) || '').replace(/[^0-9]/g, '');
    if (!orderId && phone.length < 6) {
      return jsonOut({ ok: false, error: 'Provide orderId or phone' });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName('Orders');
    if (!sheet) return jsonOut({ ok: true, orders: [] });

    const rows = sheet.getDataRange().getValues();
    const matches = [];
    for (let i = rows.length - 1; i >= 1; i--) {
      const r = rows[i];
      const rowId = String(r[1] || '').trim().toUpperCase();
      const rowPhone = String(r[5] || '').replace(/[^0-9]/g, '');
      const idMatch = orderId && rowId === orderId;
      const phoneMatch = !orderId && phone && rowPhone.endsWith(phone.slice(-8));
      if (idMatch || phoneMatch) {
        matches.push({
          timestamp: r[0] ? Utilities.formatDate(new Date(r[0]), 'Asia/Dhaka', 'dd MMM yyyy, hh:mm a') : '',
          orderId: rowId,
          status: String(r[2] || 'Order Confirmed'),
          courierNote: String(r[3] || ''),
          customerName: String(r[4] || ''),
          district: String(r[6] || ''),
          paymentMethod: String(r[9] || ''),
          itemsSummary: String(r[10] || ''),
          total: Number(r[16]) || 0
        });
        if (matches.length >= 5) break;
      }
    }
    return jsonOut({ ok: true, orders: matches });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  }
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
