(function () {
  var $ = function (id) { return document.getElementById(id); };
  var editingId = null;

  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(t._t); t._t = setTimeout(function () { t.classList.remove('show'); }, 1900);
  }

  /* ---------- نظرة عامة ---------- */
  function renderOverview(db) {
    var closedToday = db.orders.filter(function (o) { return o.status === 'closed' && DB.isToday(o.closedAt); });
    var sales = closedToday.reduce(function (s, o) { return s + o.total; }, 0);
    var allToday = db.orders.filter(function (o) { return DB.isToday(o.createdAt) && o.status !== 'cancelled'; });
    var avg = closedToday.length ? Math.round(sales / closedToday.length) : 0;
    var low = db.items.filter(function (i) { return Number(i.stock) < 10; });

    $('stats').innerHTML =
      stat('مبيعات اليوم', DB.price(sales), closedToday.length + ' فاتورة مقفولة') +
      stat('طلبات النهاردة', allToday.length, 'منها ' + db.orders.filter(function (o) { return o.status === 'new'; }).length + ' لسه جديد') +
      stat('متوسط الفاتورة', DB.price(avg), 'على الفواتير المقفولة') +
      stat('أصناف قربت تخلص', low.length, 'أقل من ١٠ في المخزون');

    /* رسم آخر ٧ أيام */
    var days = [], maxV = 1;
    for (var i = 6; i >= 0; i--) {
      var d = new Date(); d.setDate(d.getDate() - i);
      var key = d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
      var v = db.orders.filter(function (o) { return o.status === 'closed' && o.closedAt && DB.todayKey(o.closedAt) === key; })
        .reduce(function (s, o) { return s + o.total; }, 0);
      maxV = Math.max(maxV, v);
      days.push({ d: d, v: v, today: i === 0 });
    }
    $('chart').innerHTML = days.map(function (x) {
      var h = Math.max(4, Math.round((x.v / maxV) * 118));
      var name = x.d.toLocaleDateString('ar-EG', { weekday: 'short' });
      return '<div class="bar' + (x.today ? ' today' : '') + '">' +
        '<div class="bar-val">' + (x.v ? DB.money(x.v) : '') + '</div>' +
        '<div class="bar-fill" style="height:' + h + 'px"></div>' +
        '<div class="bar-lbl">' + (x.today ? 'النهاردة' : name) + '</div></div>';
    }).join('');
    var weekTotal = days.reduce(function (s, x) { return s + x.v; }, 0);
    $('chartTotal').textContent = DB.price(weekTotal);

    /* الأكثر مبيعًا */
    var sold = {};
    allToday.forEach(function (o) {
      o.items.forEach(function (l) { sold[l.name] = (sold[l.name] || 0) + l.qty; });
    });
    var top = Object.keys(sold).map(function (n) { return { name: n, qty: sold[n] }; })
      .sort(function (a, b) { return b.qty - a.qty; }).slice(0, 6);
    var maxQ = top.length ? top[0].qty : 1;
    $('rank').innerHTML = top.length ? top.map(function (t, i) {
      return '<div class="rank-row"><div class="rank-i">' + (i + 1) + '</div>' +
        '<div class="rank-name">' + t.name + '</div>' +
        '<div class="rank-qty">' + t.qty + ' ×</div>' +
        '<div class="rank-bar"><i style="width:' + Math.round((t.qty / maxQ) * 100) + '%"></i></div></div>';
    }).join('') : '<div class="empty" style="padding:20px">لسه مفيش مبيعات النهاردة</div>';

    /* مخزون منخفض */
    var lowSorted = low.slice().sort(function (a, b) { return a.stock - b.stock; }).slice(0, 7);
    $('lowStock').innerHTML = lowSorted.length ? lowSorted.map(function (i) {
      var cls = i.stock <= 0 ? 'stock-out' : (i.stock <= 3 ? 'stock-low' : 'stock-ok');
      var txt = i.stock <= 0 ? 'خلص' : i.stock + ' متبقي';
      return '<div class="rank-row"><div class="rank-name">' + i.name + '</div><div class="' + cls + '">' + txt + '</div></div>';
    }).join('') : '<div class="empty" style="padding:20px">كل الأصناف مخزونها كويس</div>';

    /* آخر الطلبات */
    $('recent').innerHTML = db.orders.slice(0, 6).map(function (o) {
      var label = o.status === 'closed' ? 'مدفوع' : (o.status === 'new' ? 'جديد' : (o.status === 'cancelled' ? 'ملغي' : 'مفتوح'));
      return '<div class="rank-row"><div class="rank-name">طرابيزة ' + o.table + ' <span style="color:var(--muted);font-size:12px">#' + o.no + '</span></div>' +
        '<div class="rank-qty">' + label + '</div><div style="font-weight:700;font-size:13px">' + DB.price(o.total) + '</div></div>';
    }).join('') || '<div class="empty" style="padding:20px">لسه مفيش طلبات</div>';
  }

  function stat(label, val, foot) {
    return '<div class="stat"><div class="stat-label">' + label + '</div><div class="stat-value">' + val +
      '</div><div class="stat-foot">' + foot + '</div></div>';
  }

  /* ---------- الأصناف ---------- */
  function renderItems(db) {
    var rows = db.items.map(function (it) {
      var cat = db.categories.filter(function (c) { return c.id === it.cat; })[0];
      var cls = it.stock <= 0 ? 'stock-out' : (it.stock <= 3 ? 'stock-low' : 'stock-ok');
      var status = it.active === false ? '<span class="badge badge-muted">موقوف</span>'
        : (it.stock <= 0 ? '<span class="badge badge-warn">مخفي من المنيو</span>' : '<span class="badge">ظاهر</span>');
      return '<tr data-id="' + it.id + '">' +
        '<td><img src="' + it.img + '" alt=""></td>' +
        '<td><div style="font-weight:700">' + it.name + '</div><div style="font-size:11.5px;color:var(--muted)">' + (it.desc || '') + '</div></td>' +
        '<td class="hide-sm">' + (cat ? cat.name : '-') + '</td>' +
        '<td><input data-f="price" type="number" min="0" value="' + it.price + '"></td>' +
        '<td><input data-f="stock" type="number" min="0" value="' + it.stock + '" class="' + cls + '"></td>' +
        '<td class="hide-sm">' + status + '</td>' +
        '<td style="white-space:nowrap"><button class="btn btn-ghost btn-sm" data-toggle>' + (it.active === false ? 'تشغيل' : 'إيقاف') + '</button>' +
        '<button class="btn btn-ghost btn-sm" data-edit>تعديل</button></td>' +
        '</tr>';
    }).join('');
    $('itemsTbl').innerHTML =
      '<thead><tr><th>الصورة</th><th>الصنف</th><th class="hide-sm">القسم</th><th>السعر</th><th>المخزون</th><th class="hide-sm">الحالة</th><th></th></tr></thead><tbody>' + rows + '</tbody>';

    $('itemsTbl').querySelectorAll('tr[data-id]').forEach(function (tr) {
      var id = tr.dataset.id;
      tr.querySelectorAll('input[data-f]').forEach(function (inp) {
        inp.onchange = function () {
          DB.update(function (db) {
            var it = DB.itemById(db, id);
            if (!it) return;
            it[inp.dataset.f] = Math.max(0, Number(inp.value) || 0);
          });
          toast('اتحفظ');
        };
      });
      tr.querySelector('[data-toggle]').onclick = function () {
        DB.update(function (db) {
          var it = DB.itemById(db, id);
          it.active = it.active === false;
        });
        toast('اتحدّثت حالة الصنف');
      };
      tr.querySelector('[data-edit]').onclick = function () { openItemModal(id); };
    });
  }

  /* ---------- مودال الصنف ---------- */
  function fillSelects(db) {
    $('fCat').innerHTML = db.categories.map(function (c) { return '<option value="' + c.id + '">' + c.name + '</option>'; }).join('');
    var imgs = ['shawarma', 'burger', 'hawawshi', 'pizza', 'pasta', 'chicken', 'grill', 'fries', 'salad', 'latte', 'mango', 'cheesecake', 'basbousa'];
    $('fImg').innerHTML = imgs.map(function (n) { return '<option value="assets/img/' + n + '.jpg">' + n + '</option>'; }).join('');
  }

  function openItemModal(id) {
    var db = DB.get();
    fillSelects(db);
    editingId = id || null;
    $('mTitle').textContent = id ? 'تعديل الصنف' : 'صنف جديد';
    var it = id ? DB.itemById(db, id) : null;
    $('fName').value = it ? it.name : '';
    $('fDesc').value = it ? it.desc : '';
    $('fCat').value = it ? it.cat : db.categories[0].id;
    $('fPrice').value = it ? it.price : '';
    $('fStock').value = it ? it.stock : 10;
    if (it) $('fImg').value = it.img;
    $('itemModal').classList.add('open');
  }
  function closeItemModal() { $('itemModal').classList.remove('open'); }
  document.querySelectorAll('[data-iclose]').forEach(function (el) { el.onclick = closeItemModal; });
  $('addBtn').onclick = function () { openItemModal(null); };

  $('saveItem').onclick = function () {
    var name = $('fName').value.trim();
    if (!name) { toast('اكتب اسم الصنف'); return; }
    DB.update(function (db) {
      if (editingId) {
        var it = DB.itemById(db, editingId);
        it.name = name; it.desc = $('fDesc').value.trim(); it.cat = $('fCat').value;
        it.price = Number($('fPrice').value) || 0; it.stock = Number($('fStock').value) || 0; it.img = $('fImg').value;
      } else {
        db.items.push({
          id: 'it' + Date.now(), cat: $('fCat').value, name: name, desc: $('fDesc').value.trim(),
          price: Number($('fPrice').value) || 0, stock: Number($('fStock').value) || 0,
          img: $('fImg').value, active: true
        });
      }
    });
    closeItemModal();
    toast('اتحفظ الصنف');
  };

  /* ---------- QR ---------- */
  function renderQr(db) {
    var base = location.href.split('?')[0].replace(/[^/]*$/, '');
    var html = '';
    for (var n = 1; n <= Number(db.settings.tables); n++) {
      var url = base + 'index.html?table=' + n;
      var svg = '';
      try {
        var qr = qrcode(0, 'M');
        qr.addData(url);
        qr.make();
        svg = qr.createSvgTag({ cellSize: 4, margin: 1, scalable: true });
      } catch (e) { svg = '<div style="font-size:11px">QR error</div>'; }
      html += '<div class="qr-card"><h4>طرابيزة ' + n + '</h4>' +
        '<div class="qr-sub">امسح الكود واطلب من موبايلك</div>' + svg +
        '<div style="font-size:10px;color:var(--muted);margin-top:8px">' + db.settings.name + '</div></div>';
    }
    $('qrGrid').innerHTML = html;
  }
  $('printQr').onclick = function () {
    document.body.classList.add('print-qr');
    setTimeout(function () { window.print(); document.body.classList.remove('print-qr'); }, 80);
  };

  /* ---------- الإعدادات ---------- */
  function renderSettings(db) {
    $('setName').value = db.settings.name;
    $('setTag').value = db.settings.tagline;
    $('setAddr').value = db.settings.address;
    $('setPhone').value = db.settings.phone;
    $('setTables').value = db.settings.tables;
    $('setCur').value = db.settings.currency;
  }
  $('saveSet').onclick = function () {
    DB.update(function (db) {
      db.settings.name = $('setName').value.trim() || db.settings.name;
      db.settings.tagline = $('setTag').value.trim();
      db.settings.address = $('setAddr').value.trim();
      db.settings.phone = $('setPhone').value.trim();
      db.settings.tables = Math.max(1, Number($('setTables').value) || 8);
      db.settings.currency = $('setCur').value.trim() || 'ج.م';
    });
    toast('اتحفظت البيانات');
  };
  $('exportBtn').onclick = function () {
    var blob = new Blob([JSON.stringify(DB.get(), null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'backup-' + DB.todayKey() + '.json';
    a.click();
  };
  $('resetBtn').onclick = function () {
    if (confirm('هترجع كل البيانات لبيانات الديمو وتمسح الطلبات. متأكد؟')) { DB.reset(); toast('رجعت بيانات الديمو'); }
  };

  /* ---------- تابات ---------- */
  $('tabs').addEventListener('click', function (e) {
    var b = e.target.closest('[data-t]'); if (!b) return;
    $('tabs').querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
    document.querySelectorAll('.pane').forEach(function (p) { p.classList.remove('on'); });
    $('pane-' + b.dataset.t).classList.add('on');
    render(DB.get());
  });

  function render(db) {
    $('brandName').textContent = db.settings.name;
    $('brandMark').textContent = db.settings.name.replace(/^مطعم\s*/, '').replace(/^ال/, '').charAt(0) || 'م';
    renderOverview(db);
    renderItems(db);
    renderQr(db);
    renderSettings(db);
    $('clock').textContent = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  }

  DB.on(function (db) {
    /* متعملش rerender لو المستخدم بيكتب في input */
    if (document.activeElement && document.activeElement.tagName === 'INPUT' && document.activeElement.closest('.tbl')) return;
    render(db);
  });
  render(DB.get());
})();
