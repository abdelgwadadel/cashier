/* cashier.js — شاشة الطلبات والدفع */
(function (global) {
  var state = { filter: 'active', selectedId: null, root: null };

  function STATUS(s) {
    return {
      new: { label: 'جديد', cls: 'badge-new' },
      open: { label: 'مفتوح', cls: '' },
      closed: { label: 'مدفوع', cls: 'badge-muted' },
      cancelled: { label: 'ملغي', cls: 'badge-muted' }
    }[s] || { label: s, cls: '' };
  }

  function list(db) {
    return db.orders.filter(function (o) {
      if (state.filter === 'all') return true;
      if (state.filter === 'active') return o.status === 'new' || o.status === 'open';
      return o.status === state.filter;
    });
  }

  function mini(db) {
    var today = db.orders.filter(function (o) { return o.status === 'closed' && DB.isToday(o.closedAt); });
    var sales = today.reduce(function (s, o) { return s + o.total; }, 0);
    var cash = today.filter(function (o) { return o.payment === 'cash'; }).reduce(function (s, o) { return s + o.total; }, 0);
    var visa = sales - cash;
    var news = db.orders.filter(function (o) { return o.status === 'new'; }).length;
    var tables = {};
    db.orders.forEach(function (o) { if (o.status === 'new' || o.status === 'open') tables[o.table || 'take'] = 1; });
    return [
      card('مبيعات اليوم', DB.price(sales), 'كاش ' + DB.money(cash) + ' · فيزا ' + DB.money(visa)),
      card('طلبات جديدة', news, news ? 'مستنية التأكيد' : 'مفيش جديد'),
      card('مفتوح دلوقتي', Object.keys(tables).length, 'من ' + db.settings.tables + ' طرابيزة')
    ].join('');
  }
  function card(l, v, f) {
    return '<div class="stat"><div class="stat-label">' + l + '</div><div class="stat-value">' + v + '</div><div class="stat-foot">' + f + '</div></div>';
  }

  function render(view) {
    state.root = view;
    view.innerHTML =
      '<div class="cash-wrap">' +
        '<div class="mini" id="mini"></div>' +
        '<div class="cash">' +
          '<section class="panel">' +
            '<div class="panel-head"><h2>الطلبات</h2>' +
              '<div style="display:flex;align-items:center;gap:8px"><span class="count-pill" id="cnt">0</span>' +
              '<button class="btn btn-primary btn-sm" id="newOrder">+ طلب</button></div></div>' +
            '<div class="filters" id="filters">' +
              '<button data-f="active" class="on">الشغال</button>' +
              '<button data-f="new">جديدة</button>' +
              '<button data-f="open">مفتوحة</button>' +
              '<button data-f="closed">مدفوعة</button>' +
              '<button data-f="all">الكل</button>' +
            '</div>' +
            '<div class="order-list" id="list"></div>' +
          '</section>' +
          '<section class="panel detail" id="detail"></section>' +
        '</div>' +
      '</div>';

    UI.$('filters').addEventListener('click', function (e) {
      var b = e.target.closest('[data-f]'); if (!b) return;
      state.filter = b.dataset.f;
      UI.$('filters').querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
      refresh(DB.get());
    });
    UI.$('newOrder').onclick = newOrderModal;
    refresh(DB.get());
  }

  function refresh(db) {
    if (!state.root || !UI.$('list')) return;
    UI.$('mini').innerHTML = mini(db);
    var rows = list(db);
    UI.$('cnt').textContent = rows.length;
    if (!rows.length) {
      UI.$('list').innerHTML = '<div class="empty">مفيش طلبات هنا</div>';
    } else {
      UI.$('list').innerHTML = rows.map(function (o) {
        var s = STATUS(o.status);
        var qty = o.items.reduce(function (n, l) { return n + l.qty; }, 0);
        return '<button class="order ' + (o.id === state.selectedId ? 'on ' : '') + (o.status === 'new' ? 'is-new' : '') + '" data-id="' + o.id + '">' +
          '<div class="order-row"><div><div class="order-table">' + (o.table ? 'طرابيزة ' + o.table : 'تيك أواي') + '</div>' +
          '<div class="order-no">طلب ' + DB.orderNo(o.no) + ' · ' + DB.time(o.createdAt) + '</div></div>' +
          '<span class="badge ' + s.cls + '">' + s.label + '</span></div>' +
          '<div class="order-meta"><span>' + qty + ' صنف · ' + (o.channel === 'qr' ? 'من الزبون' : 'من الكاشير') + '</span>' +
          '<span class="order-total">' + DB.price(o.total) + '</span></div></button>';
      }).join('');
      UI.$('list').querySelectorAll('[data-id]').forEach(function (b) {
        b.onclick = function () { state.selectedId = b.dataset.id; refresh(DB.get()); };
      });
    }
    detail(db);
  }

  function detail(db) {
    var box = UI.$('detail');
    if (!box) return;
    var o = db.orders.filter(function (x) { return x.id === state.selectedId; })[0];
    if (!o) {
      box.innerHTML = '<div class="placeholder"><div><svg width="46" height="46" viewBox="0 0 24 24" fill="none" stroke="#1D1A16" stroke-width="1.5">' +
        '<path d="M4 5h16v14H4z"/><path d="M4 9h16"/><path d="M8 13h8"/></svg>' +
        '<div>اختار طلب من القايمة عشان تشوف التفاصيل</div></div></div>';
      return;
    }
    var s = STATUS(o.status);
    var actions = '';
    if (o.status === 'new') {
      actions = '<button class="btn btn-primary" data-act="accept">قبول وطباعة للمطبخ</button>' +
                '<button class="btn btn-outline" data-act="edit">تعديل</button>' +
                '<button class="btn btn-danger" data-act="cancel">إلغاء</button>';
    } else if (o.status === 'open') {
      actions = '<button class="btn btn-primary" data-act="pay">إغلاق الحساب والدفع</button>' +
                '<button class="btn btn-outline" data-act="edit">تعديل</button>' +
                '<button class="btn btn-ghost" data-act="kitchen">أمر مطبخ</button>' +
                '<button class="btn btn-danger" data-act="cancel">إلغاء</button>';
    } else if (o.status === 'closed') {
      actions = '<button class="btn btn-primary" data-act="invoice">فاتورة 80mm</button>' +
                '<button class="btn btn-outline" data-act="a4">فاتورة A4</button>' +
                '<button class="btn btn-ghost" data-act="kitchen">أمر مطبخ</button>';
    }
    box.innerHTML =
      '<div class="detail-head"><div>' +
        '<div class="detail-title">' + (o.table ? 'طرابيزة ' + o.table : 'تيك أواي') + '</div>' +
        '<div class="detail-sub">طلب ' + DB.orderNo(o.no) + ' · ' + DB.time(o.createdAt) +
        (o.status === 'closed' ? ' · ' + (o.payment === 'visa' ? 'فيزا' : 'كاش') : '') +
        (o.cashier ? ' · ' + UI.esc(o.cashier) : '') + '</div>' +
      '</div><span class="badge ' + s.cls + '">' + s.label + '</span></div>' +
      '<div class="detail-body">' +
        o.items.map(function (l) {
          return '<div class="line"><div class="line-qty">' + l.qty + '</div>' +
            '<div class="line-name">' + UI.esc(l.name) + (l.note ? '<div style="font-size:11.5px;color:var(--muted)">' + UI.esc(l.note) + '</div>' : '') + '</div>' +
            '<div class="line-price">' + DB.price(l.price * l.qty) + '</div></div>';
        }).join('') +
        (o.note ? '<div style="margin-top:12px;background:#FCF6EE;border:1px solid #F1E3CE;border-radius:12px;padding:10px 12px;font-size:13px;color:#7A5B27">ملاحظة: ' + UI.esc(o.note) + '</div>' : '') +
      '</div>' +
      '<div class="detail-foot">' +
        '<div class="sum"><span>الإجمالي الفرعي</span><span>' + DB.price(o.subtotal) + '</span></div>' +
        (o.service ? '<div class="sum"><span>خدمة</span><span>' + DB.price(o.service) + '</span></div>' : '') +
        (o.tax ? '<div class="sum"><span>ضريبة</span><span>' + DB.price(o.tax) + '</span></div>' : '') +
        '<div class="sum big"><span>الإجمالي</span><span>' + DB.price(o.total) + '</span></div>' +
        '<div class="actions">' + actions + '</div>' +
      '</div>';
    box.querySelectorAll('[data-act]').forEach(function (b) {
      b.onclick = function () {
        var a = b.dataset.act;
        if (a === 'accept') { DB.setStatus(o.id, 'open', { cashier: App.session.name }); Print.kitchen(o, DB.settings()); UI.toast('اتقبل الطلب وطبع للمطبخ'); }
        if (a === 'cancel') { if (UI.confirm('إلغاء الطلب ' + DB.orderNo(o.no) + '؟ الكميات هترجع للمخزون.')) { DB.cancelOrder(o.id); UI.toast('اتلغى ورجع للمخزون'); } }
        if (a === 'pay') payModal(o);
        if (a === 'edit') editModal(o);
        if (a === 'invoice') Print.receipt80(o, DB.settings());
        if (a === 'a4') Print.a4(o, DB.settings());
        if (a === 'kitchen') Print.kitchen(o, DB.settings());
      };
    });
  }

  /* ---------- الدفع ---------- */
  function payModal(o) {
    var s = DB.settings();
    var m = UI.modal(
      '<div class="card" style="position:relative;width:420px;max-width:100%;padding:22px">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">' +
          '<h3 style="font-size:17px">إغلاق حساب ' + (o.table ? 'طرابيزة ' + o.table : 'تيك أواي') + '</h3>' +
          '<button class="close-x" data-close>✕</button></div>' +
        '<div class="sum big" style="border:0;margin:6px 0 14px"><span>الإجمالي</span><span>' + DB.price(o.total) + '</span></div>' +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:12px">' +
          '<button class="btn btn-outline pay-opt on" data-pay="cash">كاش</button>' +
          '<button class="btn btn-outline pay-opt" data-pay="visa">فيزا / كارت</button>' +
        '</div>' +
        '<div id="cashBox">' +
          '<label style="font-size:12.5px;color:var(--ink2)">المبلغ المستلم</label>' +
          '<input id="tendered" type="number" inputmode="numeric" style="width:100%;height:44px;border:1px solid var(--line2);border-radius:12px;padding:0 12px;margin:6px 0 4px;font-size:17px;font-weight:700" value="' + o.total + '">' +
          '<div style="font-size:13px;color:var(--muted)">الباقي: <b id="change" style="color:var(--brand);font-size:15px">0</b></div>' +
        '</div>' +
        '<button class="btn btn-primary btn-block" id="doPay" style="margin-top:16px">تأكيد الدفع وإغلاق</button>' +
      '</div>'
    );
    var method = 'cash';
    var tendered = m.el.querySelector('#tendered');
    function upd() {
      var v = Number(tendered.value) || 0;
      m.el.querySelector('#change').textContent = DB.money(Math.max(0, v - o.total)) + ' ' + s.currency;
    }
    tendered.oninput = upd; upd();
    m.el.querySelectorAll('[data-pay]').forEach(function (b) {
      b.onclick = function () {
        method = b.dataset.pay;
        m.el.querySelectorAll('[data-pay]').forEach(function (x) { x.classList.toggle('on', x === b); x.classList.toggle('btn-primary', x === b); x.classList.toggle('btn-outline', x !== b); });
        m.el.querySelector('#cashBox').style.display = method === 'cash' ? 'block' : 'none';
      };
    });
    m.el.querySelector('#doPay').onclick = function () {
      DB.setStatus(o.id, 'closed', { payment: method, cashier: App.session.name });
      m.close();
      UI.toast('تم الدفع · ' + DB.price(o.total));
      var updated = DB.get().orders.filter(function (x) { return x.id === o.id; })[0];
      receiptModal(updated);
    };
  }

  function receiptModal(o) {
    var s = DB.settings();
    UI.modal(
      '<div class="card" style="position:relative;width:400px;max-width:100%;padding:20px">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">' +
        '<h3 style="font-size:16px">تم إغلاق الحساب</h3><button class="close-x" data-close>✕</button></div>' +
        '<div style="text-align:center;padding:8px 0 14px"><div style="font-size:34px;color:var(--brand)">✓</div>' +
        '<div style="font-weight:700;margin-top:4px">' + DB.price(o.total) + ' · ' + (o.payment === 'visa' ? 'فيزا' : 'كاش') + '</div>' +
        '<div style="font-size:12.5px;color:var(--muted)">طلب ' + DB.orderNo(o.no) + '</div></div>' +
        '<div style="display:grid;gap:8px">' +
          '<button class="btn btn-primary btn-block" id="p80">طباعة فاتورة 80mm</button>' +
          '<button class="btn btn-outline btn-block" id="pa4">طباعة فاتورة A4</button>' +
          '<button class="btn btn-ghost btn-block" id="pk">أمر مطبخ</button>' +
        '</div>' +
      '</div>',
      { onOpen: function (el) {
        el.querySelector('#p80').onclick = function () { Print.receipt80(o, s); };
        el.querySelector('#pa4').onclick = function () { Print.a4(o, s); };
        el.querySelector('#pk').onclick = function () { Print.kitchen(o, s); };
      } }
    );
  }

  /* ---------- منتقي الأصناف ---------- */
  function picker(initial, opts) {
    var lines = initial.map(function (l) { return { id: l.id, name: l.name, price: l.price, qty: l.qty }; });
    var db = DB.get();
    var html = '<div class="pk">' +
      '<input id="pkQ" class="note-input" style="min-height:40px;height:40px;margin:0 0 8px" placeholder="ابحث عن صنف...">' +
      '<div id="pkList" style="max-height:38vh;overflow:auto"></div>' +
      '<div class="total-row" style="border-top:1px solid var(--line);margin-top:6px"><span>الإجمالي</span><b id="pkTotal">0</b></div>' +
      '</div>';
    var m = UI.modal(
      '<div class="card" style="position:relative;width:460px;max-width:100%;padding:18px">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">' +
        '<h3 style="font-size:16px">' + opts.title + '</h3><button class="close-x" data-close>✕</button></div>' +
        (opts.extra || '') + html +
        '<button class="btn btn-primary btn-block" id="pkSave" style="margin-top:12px">' + opts.saveLabel + '</button>' +
      '</div>',
      { onOpen: function (el) { el.querySelector('#pkQ').focus(); } }
    );
    function draw(q) {
      var items = db.items.filter(function (it) {
        if (!q) return it.active !== false;
        return (it.name + ' ' + (it.desc || '')).indexOf(q) !== -1;
      });
      m.el.querySelector('#pkList').innerHTML = items.map(function (it) {
        var l = lines.filter(function (x) { return x.id === it.id; })[0];
        var out = Number(it.stock) <= 0 && !l;
        return '<div style="display:flex;align-items:center;gap:10px;padding:7px 0;border-bottom:1px dashed var(--line);' + (out ? 'opacity:.45' : '') + '">' +
          '<div style="flex:1;font-size:14px">' + UI.esc(it.name) + '<div style="font-size:11.5px;color:var(--muted)">' + DB.price(it.price) + (out ? ' · خلص' : ' · متاح ' + it.stock) + '</div></div>' +
          (l ? '<div class="qty"><button data-d="' + it.id + '">−</button><b>' + l.qty + '</b><button data-i="' + it.id + '">+</button></div>'
             : '<button class="btn-add" data-i="' + it.id + '" ' + (out ? 'disabled' : '') + '>+</button>') +
          '</div>';
      }).join('') || '<div class="empty">مفيش نتايج</div>';
      m.el.querySelectorAll('[data-i]').forEach(function (b) { b.onclick = function () { add(b.dataset.i, 1); }; });
      m.el.querySelectorAll('[data-d]').forEach(function (b) { b.onclick = function () { add(b.dataset.d, -1); }; });
      m.el.querySelector('#pkTotal').textContent = DB.price(lines.reduce(function (s, l) { return s + l.price * l.qty; }, 0));
    }
    function add(id, d) {
      var it = DB.itemById(db, id);
      var l = lines.filter(function (x) { return x.id === id; })[0];
      var q = (l ? l.qty : 0) + d;
      if (d > 0 && q > Number(it.stock) + (l ? l.qty : 0)) { UI.toast('المتاح ' + it.stock); return; }
      if (q <= 0) lines = lines.filter(function (x) { return x.id !== id; });
      else if (l) l.qty = q;
      else lines.push({ id: it.id, name: it.name, price: it.price, qty: 1 });
      draw(m.el.querySelector('#pkQ').value.trim());
    }
    m.el.querySelector('#pkQ').oninput = function (e) { draw(e.target.value.trim()); };
    draw('');
    m.el.querySelector('#pkSave').onclick = function () {
      if (!lines.length) { UI.toast('اختار صنف واحد على الأقل'); return; }
      opts.onSave(lines, m);
    };
    return m;
  }

  /* ---------- طلب جديد من الكاشير ---------- */
  function newOrderModal() {
    var db = DB.get();
    var extra = '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px">' +
      '<select id="nkTable" class="note-input" style="height:42px;min-height:42px">' +
      '<option value="">تيك أواي</option>' +
      Array.from({ length: Number(db.settings.tables) }, function (_, i) { return '<option value="' + (i + 1) + '">طرابيزة ' + (i + 1) + '</option>'; }).join('') +
      '</select>' +
      '<input id="nkNote" class="note-input" style="height:42px;min-height:42px" placeholder="ملاحظة (اختياري)"></div>';
    picker([], {
      title: 'طلب جديد', saveLabel: 'إنشاء الطلب', extra: extra,
      onSave: function (lines, m) {
        var table = m.el.querySelector('#nkTable').value;
        var note = m.el.querySelector('#nkNote').value.trim();
        var o = DB.placeOrder({ table: table ? Number(table) : 0, items: lines, note: note, by: App.session.name, channel: 'counter' });
        DB.setStatus(o.id, 'open', { cashier: App.session.name });
        m.close();
        state.selectedId = o.id;
        state.filter = 'active';
        var fb = UI.$('filters') && UI.$('filters').querySelector('[data-f="active"]');
        if (fb) { UI.$('filters').querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === fb); }); }
        refresh(DB.get());
        UI.toast('اتعمل الطلب ' + DB.orderNo(o.no));
      }
    });
  }

  /* ---------- تعديل طلب ---------- */
  function editModal(o) {
    picker(o.items, {
      title: 'تعديل طلب ' + DB.orderNo(o.no), saveLabel: 'حفظ التعديل',
      onSave: function (lines, m) {
        DB.updateOrderItems(o.id, lines);
        m.close();
        UI.toast('اتعدّل الطلب');
      }
    });
  }

  global.Cashier = { render: render, refresh: refresh };
})(window);
