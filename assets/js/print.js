/* print.js — طباعة 80mm / A4 / أمر مطبخ */
(function (global) {
  var CSS = `
    *{box-sizing:border-box;-webkit-print-color-adjust:exact}
    body{margin:0;font-family:'Tajawal',Tahoma,Arial,sans-serif;color:#000;direction:rtl}
    .r{width:100%;padding:0 4px}
    .center{text-align:center}
    .logo{width:58px;height:58px;object-fit:contain;border-radius:10px;margin:0 auto 6px;display:block}
    h1{font-size:15px;margin:0 0 2px;text-align:center}
    .sub{font-size:10px;text-align:center;color:#333;margin-bottom:8px;line-height:1.5}
    .hr{border-top:1px dashed #000;margin:7px 0}
    .meta{display:flex;justify-content:space-between;font-size:10.5px;line-height:1.8}
    table{width:100%;border-collapse:collapse;font-size:11px}
    td{padding:3px 0;vertical-align:top}
    .qty{width:26px;color:#333}
    .amt{text-align:left;white-space:nowrap;width:64px}
    .tot{display:flex;justify-content:space-between;font-size:11.5px;padding:2px 0}
    .tot.big{font-size:14px;font-weight:700;border-top:1px solid #000;margin-top:5px;padding-top:5px}
    .note{font-size:10px;margin-top:6px;border:1px dashed #000;padding:4px;border-radius:4px}
    .foot{font-size:9.5px;text-align:center;margin-top:8px;color:#222}
    .kitchen h1{font-size:22px}
    .kitchen table{font-size:20px}
    .kitchen .qty{width:44px;font-weight:700}
    .kitchen .line{padding:6px 0;border-bottom:1px dashed #000}
    .a4{width:190mm;margin:0 auto;padding:8mm}
    .a4 h1{font-size:24px;text-align:right}
    .a4 .sub{text-align:right;font-size:12px}
    .a4 .head{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #1F5E52;padding-bottom:10px;margin-bottom:14px}
    .a4 .head img{width:70px;height:70px;object-fit:contain}
    .a4 .badge{background:#E9F1EE;color:#1F5E52;padding:4px 10px;border-radius:6px;font-size:12px;font-weight:700}
    .a4 table{font-size:13px}
    .a4 th{text-align:right;border-bottom:1px solid #999;padding:6px 4px;font-size:12px;color:#444}
    .a4 td{padding:7px 4px;border-bottom:1px solid #eee}
    .a4 .totals{margin-top:12px;width:62mm;margin-inline-start:auto}
    .a4 .tot{font-size:13px}
    .a4 .tot.big{font-size:16px}
    .a4 .sign{margin-top:26px;display:flex;justify-content:space-between;font-size:11px;color:#444}
    .a4 .sign div{border-top:1px solid #999;padding-top:6px;width:60mm;text-align:center}
  `;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  }

  function printDoc(bodyHtml, pageCss) {
    if (window.__NO_PRINT__ || (function(){try{return localStorage.getItem('pos_noprint')==='1'}catch(e){return false}})()) { window.__lastPrint = bodyHtml; return; }
    var frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:fixed;left:-9999px;top:0;width:0;height:0;border:0';
    document.body.appendChild(frame);
    var doc = frame.contentWindow.document;
    doc.open();
    doc.write('<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>@page{size:' + pageCss + ';margin:0}' + CSS + '</style></head><body>' + bodyHtml + '</body></html>');
    doc.close();
    var done = function () {
      try { frame.contentWindow.focus(); frame.contentWindow.print(); } catch (e) { console.error(e); }
      setTimeout(function () { if (frame.parentNode) frame.parentNode.removeChild(frame); }, 60000);
    };
    if (doc.readyState === 'complete') setTimeout(done, 120); else frame.onload = function () { setTimeout(done, 120); };
  }

  function itemsTable(o, withPrice) {
    return '<table>' + o.items.map(function (l) {
      return '<tr><td class="qty">' + l.qty + '</td><td>' + esc(l.name) + (l.note ? '<div style="font-size:9px;color:#333">' + esc(l.note) + '</div>' : '') + '</td>' +
        (withPrice ? '<td class="amt">' + DB.money(l.price * l.qty) + '</td>' : '') + '</tr>';
    }).join('') + '</table>';
  }

  function header(s) {
    return (s.logo ? '<img class="logo" src="' + s.logo + '" alt="">' : '') +
      '<h1>' + esc(s.name) + '</h1>' +
      '<div class="sub">' + esc(s.address || '') + (s.phone ? ' · ' + esc(s.phone) : '') + '</div>';
  }

  var Print = {
    /* فاتورة 80mm للعميل */
    receipt80: function (o, s) {
      var body = '<div class="r">' + header(s) +
        '<div class="hr"></div>' +
        '<div class="meta"><span>طلب ' + DB.orderNo(o.no) + '</span><span>' + DB.dateStr(o.createdAt) + ' ' + DB.time(o.createdAt) + '</span></div>' +
        '<div class="meta"><span>' + (o.table ? 'طرابيزة ' + o.table : 'تيك أواي') + '</span><span>' + (o.cashier ? esc(o.cashier) : '') + '</span></div>' +
        '<div class="hr"></div>' +
        itemsTable(o, true) +
        '<div class="hr"></div>' +
        '<div class="tot"><span>الإجمالي الفرعي</span><span>' + DB.money(o.subtotal) + '</span></div>' +
        (o.service ? '<div class="tot"><span>خدمة</span><span>' + DB.money(o.service) + '</span></div>' : '') +
        (o.tax ? '<div class="tot"><span>ضريبة</span><span>' + DB.money(o.tax) + '</span></div>' : '') +
        '<div class="tot big"><span>الإجمالي</span><span>' + DB.money(o.total) + ' ' + esc(s.currency) + '</span></div>' +
        '<div class="tot"><span>الدفع</span><span>' + (o.payment === 'visa' ? 'فيزا / كارت' : 'كاش') + '</span></div>' +
        (o.note ? '<div class="note">ملاحظة: ' + esc(o.note) + '</div>' : '') +
        '<div class="foot">' + esc(s.receiptNote || '') + '</div>' +
        '<div class="foot">' + esc(s.phone || '') + '</div>' +
        '</div>';
      printDoc(body, '80mm auto');
    },

    /* أمر مطبخ */
    kitchen: function (o, s) {
      var body = '<div class="r kitchen">' +
        '<h1>مطبخ</h1>' +
        '<div class="center" style="font-size:13px;margin-bottom:6px">' + esc(s.name) + '</div>' +
        '<div class="hr"></div>' +
        '<div class="meta" style="font-size:13px"><span>طلب ' + DB.orderNo(o.no) + '</span><span>' + DB.time(o.createdAt) + '</span></div>' +
        '<div class="meta" style="font-size:15px;font-weight:700"><span>' + (o.table ? 'طرابيزة ' + o.table : 'تيك أواي') + '</span><span>' + (o.channel === 'qr' ? 'من الزبون' : 'من الكاشير') + '</span></div>' +
        '<div class="hr"></div>' +
        '<table>' + o.items.map(function (l) {
          return '<tr class="line"><td class="qty">' + l.qty + '×</td><td>' + esc(l.name) +
            (l.note ? '<div style="font-size:12px">' + esc(l.note) + '</div>' : '') + '</td></tr>';
        }).join('') + '</table>' +
        (o.note ? '<div class="note" style="font-size:13px">' + esc(o.note) + '</div>' : '') +
        '</div>';
      printDoc(body, '80mm auto');
    },

    /* فاتورة A4 */
    a4: function (o, s) {
      var body = '<div class="a4">' +
        '<div class="head"><div><h1>' + esc(s.name) + '</h1><div class="sub">' + esc(s.tagline || '') + '<br>' + esc(s.address || '') + (s.phone ? ' · ' + esc(s.phone) : '') + '</div></div>' +
        (s.logo ? '<img src="' + s.logo + '" alt="">' : '') + '</div>' +
        '<div style="display:flex;justify-content:space-between;margin-bottom:10px;font-size:13px">' +
        '<div><div class="badge">فاتورة رقم ' + DB.orderNo(o.no) + '</div></div>' +
        '<div style="text-align:left">' + DB.dateStr(o.createdAt) + ' · ' + DB.time(o.createdAt) + '<br>' +
        (o.table ? 'طرابيزة ' + o.table : 'تيك أواي') + (o.cashier ? ' · ' + esc(o.cashier) : '') + '</div></div>' +
        '<table><thead><tr><th style="width:14mm">الكمية</th><th>الصنف</th><th style="width:28mm">السعر</th><th style="width:30mm">الإجمالي</th></tr></thead><tbody>' +
        o.items.map(function (l) {
          return '<tr><td>' + l.qty + '</td><td>' + esc(l.name) + (l.note ? '<div style="font-size:11px;color:#666">' + esc(l.note) + '</div>' : '') + '</td>' +
            '<td>' + DB.money(l.price) + '</td><td>' + DB.money(l.price * l.qty) + '</td></tr>';
        }).join('') + '</tbody></table>' +
        '<div class="totals">' +
        '<div class="tot"><span>الإجمالي الفرعي</span><span>' + DB.money(o.subtotal) + '</span></div>' +
        (o.service ? '<div class="tot"><span>خدمة</span><span>' + DB.money(o.service) + '</span></div>' : '') +
        (o.tax ? '<div class="tot"><span>ضريبة</span><span>' + DB.money(o.tax) + '</span></div>' : '') +
        '<div class="tot big"><span>الإجمالي</span><span>' + DB.money(o.total) + ' ' + esc(s.currency) + '</span></div>' +
        '<div class="tot"><span>طريقة الدفع</span><span>' + (o.payment === 'visa' ? 'فيزا / كارت' : 'كاش') + '</span></div>' +
        '</div>' +
        '<div class="sign"><div>توقيع الكاشير</div><div>توقيع العميل</div></div>' +
        '<div style="margin-top:18px;font-size:11px;color:#555;text-align:center">' + esc(s.receiptNote || '') + '</div>' +
        '</div>';
      printDoc(body, 'A4');
    },

    /* كشف حساب لفترة */
    report: function (title, rows, totals, s) {
      var body = '<div class="a4">' +
        '<div class="head"><div><h1>' + esc(s.name) + '</h1><div class="sub">' + esc(title) + '</div></div>' + (s.logo ? '<img src="' + s.logo + '" alt="">' : '') + '</div>' +
        '<table><thead><tr><th style="width:18mm">طلب</th><th style="width:20mm">التاريخ</th><th>الطرابيزة</th><th style="width:22mm">الدفع</th><th style="width:26mm">الإجمالي</th></tr></thead><tbody>' +
        rows.map(function (o) {
          return '<tr><td>' + DB.orderNo(o.no) + '</td><td>' + DB.dateStr(o.closedAt) + '</td><td>' + (o.table || '-') + '</td>' +
            '<td>' + (o.payment === 'visa' ? 'فيزا' : 'كاش') + '</td><td>' + DB.money(o.total) + '</td></tr>';
        }).join('') + '</tbody></table>' +
        '<div class="totals"><div class="tot"><span>عدد الفواتير</span><span>' + totals.count + '</span></div>' +
        '<div class="tot"><span>كاش</span><span>' + DB.money(totals.cash) + '</span></div>' +
        '<div class="tot"><span>فيزا</span><span>' + DB.money(totals.visa) + '</span></div>' +
        '<div class="tot big"><span>الإجمالي</span><span>' + DB.money(totals.sales) + ' ' + esc(s.currency) + '</span></div></div>' +
        '</div>';
      printDoc(body, 'A4');
    }
  };

  Print.CSS = CSS;
  global.Print = Print;
})(window);
