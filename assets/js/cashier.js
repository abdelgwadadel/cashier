(function () {
  var $ = function (id) { return document.getElementById(id); };
  var filter = 'active';
  var selectedId = null;
  var lastNewCount = 0;
  var audioCtx = null;

  var STATUS = {
    new: { label: 'جديد', cls: 'badge-new' },
    open: { label: 'مفتوح', cls: '' },
    closed: { label: 'مدفوع', cls: 'badge-muted' },
    cancelled: { label: 'ملغي', cls: 'badge-muted' }
  };

  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(t._t); t._t = setTimeout(function () { t.classList.remove('show'); }, 1900);
  }

  function beep() {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      [0, 0.16].forEach(function (delay, i) {
        var o = audioCtx.createOscillator(), g = audioCtx.createGain();
        o.type = 'sine'; o.frequency.value = i ? 880 : 660;
        g.gain.setValueAtTime(0.0001, audioCtx.currentTime + delay);
        g.gain.exponentialRampToValueAtTime(0.18, audioCtx.currentTime + delay + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + delay + 0.14);
        o.connect(g); g.connect(audioCtx.destination);
        o.start(audioCtx.currentTime + delay); o.stop(audioCtx.currentTime + delay + 0.16);
      });
    } catch (e) {}
  }

  function ordersFor(db) {
    return db.orders.filter(function (o) {
      if (filter === 'all') return true;
      if (filter === 'active') return o.status === 'new' || o.status === 'open';
      return o.status === filter;
    });
  }

  function stats(db) {
    var todayClosed = db.orders.filter(function (o) { return o.status === 'closed' && DB.isToday(o.closedAt); });
    var sales = todayClosed.reduce(function (s, o) { return s + o.total; }, 0);
    var newCount = db.orders.filter(function (o) { return o.status === 'new'; }).length;
    var openTables = {};
    db.orders.forEach(function (o) { if (o.status === 'new' || o.status === 'open') openTables[o.table] = 1; });
    var openCount = Object.keys(openTables).length;
    $('mini').innerHTML = [
      card('مبيعات اليوم', DB.price(sales), todayClosed.length + ' طلب مدفوع'),
      card('طلبات جديدة', newCount, newCount ? 'مستنية التأكيد' : 'مفيش جديد'),
      card('طرابيزات مفتوحة', openCount, 'من ' + db.settings.tables + ' طرابيزة')
    ].join('');
    return newCount;
  }
  function card(label, val, foot) {
    return '<div class="stat"><div class="stat-label">' + label + '</div><div class="stat-value">' + val +
      '</div><div class="stat-foot">' + foot + '</div></div>';
  }

  function renderList(db) {
    var list = ordersFor(db);
    $('cnt').textContent = list.length;
    if (!list.length) {
      $('list').innerHTML = '<div class="empty">مفيش طلبات هنا لسه</div>';
      return;
    }
    $('list').innerHTML = list.map(function (o) {
      var s = STATUS[o.status] || STATUS.open;
      var qty = o.items.reduce(function (n, l) { return n + l.qty; }, 0);
      return '<button class="order ' + (o.id === selectedId ? 'on ' : '') + (o.status === 'new' ? 'is-new' : '') + '" data-id="' + o.id + '">' +
        '<div class="order-row"><div><div class="order-table">طرابيزة ' + o.table + '</div>' +
        '<div class="order-no">طلب ' + DB.orderNo(o.no) + ' · ' + DB.time(o.createdAt) + '</div></div>' +
        '<span class="badge ' + s.cls + '">' + s.label + '</span></div>' +
        '<div class="order-meta"><span>' + qty + ' صنف</span><span class="order-total">' + DB.price(o.total) + '</span></div>' +
        '</button>';
    }).join('');
    $('list').querySelectorAll('[data-id]').forEach(function (b) {
      b.onclick = function () { selectedId = b.dataset.id; render(DB.get()); };
    });
  }

  function renderDetail(db) {
    var box = $('detail');
    var o = db.orders.filter(function (x) { return x.id === selectedId; })[0];
    if (!o) {
      box.innerHTML = '<div class="placeholder"><div><svg width="46" height="46" viewBox="0 0 24 24" fill="none" stroke="#1D1A16" stroke-width="1.5">' +
        '<path d="M4 5h16v14H4z"/><path d="M4 9h16"/><path d="M8 13h8"/></svg>' +
        '<div>اختار طلب من القايمة عشان تشوف التفاصيل</div></div></div>';
      return;
    }
    var s = STATUS[o.status] || STATUS.open;
    var actions = '';
    if (o.status === 'new') {
      actions = '<button class="btn btn-primary" data-act="accept">قبول الطلب</button>' +
                '<button class="btn btn-danger" data-act="cancel">إلغاء</button>';
    } else if (o.status === 'open') {
      actions = '<button class="btn btn-primary" data-act="close">إغلاق الحساب والدفع</button>' +
                '<button class="btn btn-outline" data-act="cancel">إلغاء</button>';
    } else if (o.status === 'closed') {
      actions = '<button class="btn btn-outline" data-act="invoice">عرض الفاتورة</button>';
    }
    var lines = o.items.map(function (l) {
      return '<div class="line"><div class="line-qty">' + l.qty + '</div>' +
        '<div class="line-name">' + l.name + '</div>' +
        '<div class="line-price">' + DB.price(l.price * l.qty) + '</div></div>';
    }).join('');
    box.innerHTML =
      '<div class="detail-head"><div>' +
        '<div class="detail-title">طرابيزة ' + o.table + '</div>' +
        '<div class="detail-sub">طلب ' + DB.orderNo(o.no) + ' · ' + DB.time(o.createdAt) + '</div>' +
      '</div><span class="badge ' + s.cls + '">' + s.label + '</span></div>' +
      '<div class="detail-body">' + lines +
        (o.note ? '<div style="margin-top:12px;background:#FCF6EE;border:1px solid #F1E3CE;border-radius:12px;padding:10px 12px;font-size:13px;color:#7A5B27">ملاحظة: ' + o.note + '</div>' : '') +
      '</div>' +
      '<div class="detail-foot">' +
        '<div class="sum"><span>عدد الأصناف</span><span>' + o.items.reduce(function (n, l) { return n + l.qty; }, 0) + '</span></div>' +
        '<div class="sum big"><span>الإجمالي</span><span>' + DB.price(o.total) + '</span></div>' +
        '<div class="actions">' + actions + '</div>' +
      '</div>';
    box.querySelectorAll('[data-act]').forEach(function (b) {
      b.onclick = function () {
        var act = b.dataset.act;
        if (act === 'accept') { DB.setStatus(o.id, 'open'); toast('تم قبول الطلب ' + DB.orderNo(o.no)); }
        if (act === 'cancel') { if (confirm('إلغاء الطلب ' + DB.orderNo(o.no) + '؟ الكميات هترجع للمخزون.')) { DB.cancelOrder(o.id); toast('اتلغى الطلب ورجع للمخزون'); } }
        if (act === 'close') { showInvoice(o, true); }
        if (act === 'invoice') { showInvoice(o, false); }
      };
    });
  }

  function showInvoice(o, withPay) {
    var db = DB.get();
    $('receipt').innerHTML =
      '<h3>' + db.settings.name + '</h3>' +
      '<div class="r-sub">' + db.settings.address + ' · ' + db.settings.phone + '</div>' +
      '<div class="r-meta"><span>طلب ' + DB.orderNo(o.no) + ' · طرابيزة ' + o.table + '</span><span>المبالغ بـ' + db.settings.currency + '</span></div>' +
      o.items.map(function (l) {
        return '<div class="r-line"><span>' + l.name + '<span class="q">×' + l.qty + '</span></span><span>' + DB.money(l.price * l.qty) + '</span></div>';
      }).join('') +
      '<div class="r-total"><span>الإجمالي</span><span>' + DB.price(o.total) + '</span></div>' +
      '<div class="r-thanks">شكرًا لزيارتكم · نتمنى نشوفكم تاني</div>';
    $('invActions').innerHTML = withPay
      ? '<button class="btn btn-primary btn-block" id="payBtn">تأكيد الدفع وإغلاق الحساب</button><button class="btn btn-outline" id="printBtn">طباعة</button>'
      : '<button class="btn btn-outline btn-block" id="printBtn">طباعة الفاتورة</button>';
    $('invModal').classList.add('open');
    $('printBtn').onclick = function () { window.print(); };
    if (withPay) {
      $('payBtn').onclick = function () {
        DB.setStatus(o.id, 'closed');
        closeModal();
        toast('تم إغلاق حساب طرابيزة ' + o.table + ' · ' + DB.price(o.total));
      };
    }
  }
  function closeModal() { $('invModal').classList.remove('open'); }
  document.querySelectorAll('[data-mclose]').forEach(function (el) { el.onclick = closeModal; });

  function render(db) {
    $('brandName').textContent = db.settings.name;
    $('brandMark').textContent = db.settings.name.replace(/^مطعم\s*/, '').replace(/^ال/, '').charAt(0) || 'م';
    var newCount = stats(db);
    renderList(db);
    renderDetail(db);
    if (newCount > lastNewCount) beep();
    lastNewCount = newCount;
    $('clock').textContent = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  }

  $('filters').addEventListener('click', function (e) {
    var b = e.target.closest('[data-f]'); if (!b) return;
    filter = b.dataset.f;
    $('filters').querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
    render(DB.get());
  });

  DB.on(render);
  render(DB.get());
  setInterval(function () { render(DB.get()); }, 30000);
})();
