/* admin.js — التقارير والأصناف والموظفين وQR والإعدادات */
(function (global) {
  var period = 'today';
  var reportRoot = null;

  function fmtRange() {
    var now = Date.now(), from;
    if (period === 'today') { var d = new Date(); d.setHours(0, 0, 0, 0); from = d.getTime(); }
    else if (period === 'week') from = now - 6 * 86400000;
    else { var s = new Date(); s.setDate(1); s.setHours(0, 0, 0, 0); from = s.getTime(); }
    return { from: from, to: now };
  }

  /* ================= التقارير ================= */
  var lastServer = null;

  function rpc(fn, body) {
    return fetch(CLOUD.SB_URL + '/rest/v1/rpc/' + fn, {
      method: 'POST',
      headers: {
        'apikey': CLOUD.SB_KEY, 'Authorization': 'Bearer ' + CLOUD.SB_KEY,
        'x-tenant-token': CLOUD.tenant, 'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    }).then(function (r) { if (!r.ok) throw new Error('rpc ' + r.status); return r.json(); });
  }

  function reports(view) {
    reportRoot = view;
    view.innerHTML =
      '<div class="admin">' +
        '<div class="tabs" id="pTabs">' +
          '<button data-p="today" class="on">اليوم</button>' +
          '<button data-p="week">آخر 7 أيام</button>' +
          '<button data-p="month">الشهر</button>' +
          '<button class="btn btn-outline btn-sm" id="csvRep" style="margin-inline-start:auto">تنزيل CSV</button>' +
          '<button class="btn btn-outline btn-sm" id="printRep">طباعة كشف</button>' +
        '</div>' +
        '<div class="stats" id="rStats"></div>' +
        '<div class="cols">' +
          '<div class="card"><div class="card-head"><h3 id="chartTitle">المبيعات</h3><span id="chartSum"></span></div>' +
            '<div class="card-body"><div class="chart" id="chart"></div></div></div>' +
          '<div class="card"><div class="card-head"><h3>الأكثر مبيعًا</h3><span>بالكمية</span></div>' +
            '<div class="card-body"><div class="rank" id="rank"></div></div></div>' +
        '</div>' +
        '<div class="card"><div class="card-head"><h3>الفواتير</h3><span id="repCount"></span></div>' +
          '<div class="card-body" style="overflow:auto"><table class="tbl" id="repTable"></table></div></div>' +
      '</div>';
    UI.$('pTabs').addEventListener('click', function (e) {
      var b = e.target.closest('[data-p]'); if (!b) return;
      period = b.dataset.p;
      UI.$('pTabs').querySelectorAll('[data-p]').forEach(function (x) { x.classList.toggle('on', x === b); });
      reportsRefresh(DB.get());
    });
    UI.$('printRep').onclick = function () {
      var st = lastServer;
      if (!st) return UI.toast('استنى التقرير يحمّل');
      Print.report(labelFor(), st.orders.slice(0, 200), {
        sales: st.sales, count: st.count, avg: st.avg, cash: st.cash, visa: st.visa,
        orders: st.orders, top: st.top.map(function (t) { return { name: t.name, qty: t.qty, revenue: t.revenue }; })
      }, DB.settings());
    };
    UI.$('csvRep').onclick = function () {
      var st = lastServer;
      if (!st) return UI.toast('استنى التقرير يحمّل');
      var rows = [['النوع', 'الاسم', 'الكمية', 'الإيراد']];
      st.top.forEach(function (t) { rows.push(['صنف', t.name, t.qty, t.revenue]); });
      st.daily.forEach(function (d) { rows.push(['يوم', d.day, d.orders, d.total]); });
      var csv = rows.map(function (r) { return r.join(','); }).join('\n');
      var blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'report-' + period + '-' + new Date().toISOString().slice(0, 10) + '.csv';
      a.click();
    };
    reportsRefresh(DB.get());
  }

  function labelFor() {
    return { today: 'تقرير اليوم', week: 'تقرير آخر 7 أيام', month: 'تقرير الشهر' }[period];
  }

  function reportsRefresh(db) {
    if (!reportRoot || !UI.$('rStats')) return;
    if (window.Tenant && Tenant.enabled) { serverReport(); return; }
    localReport();
  }

  /* كل الأرقام بتيجي من قاعدة البيانات */
  function serverReport() {
    var r = fmtRange();
    var pFrom = new Date(r.from).toISOString();
    var pTo = new Date(r.to + 1000).toISOString();
    var q = '?tenant_token=eq.' + encodeURIComponent(CLOUD.tenant) +
      '&status=eq.closed&created_at=gte.' + encodeURIComponent(pFrom) +
      '&created_at=lt.' + encodeURIComponent(pTo) + '&order=created_at.desc&limit=60&select=*';
    var tok = { apikey: CLOUD.SB_KEY, Authorization: 'Bearer ' + CLOUD.SB_KEY, 'x-tenant-token': CLOUD.tenant };
    Promise.all([
      rpc('report_sales', { p_token: CLOUD.tenant, p_from: pFrom, p_to: pTo }),
      rpc('report_top_items', { p_token: CLOUD.tenant, p_from: pFrom, p_to: pTo, p_limit: 20 }),
      rpc('report_daily', { p_token: CLOUD.tenant, p_from: pFrom, p_to: pTo }),
      rpc('report_hourly', { p_token: CLOUD.tenant, p_from: pFrom, p_to: pTo }),
      fetch(CLOUD.SB_URL + '/rest/v1/orders' + q, { headers: tok }).then(function (x) { return x.json(); })
    ]).then(function (res) {
      if (!reportRoot || !UI.$('rStats')) return;
      var s = res[0] || {}, top = res[1] || [], daily = res[2] || [], hourly = res[3] || [];
      var orders = (res[4] || []).map(function (o) {
        return { id: o.id, no: o.no, table: o.table_no, channel: o.channel, status: o.status,
          total: Number(o.total), payment: o.payment, cashier: o.cashier,
          closedAt: o.closed_at ? new Date(o.closed_at).getTime() : (o.created_at ? new Date(o.created_at).getTime() : Date.now()) };
      });
      lastServer = { sales: Number(s.total) || 0, count: Number(s.orders) || 0, avg: Number(s.avg) || 0,
        cash: Number(s.cash) || 0, visa: Number(s.visa) || 0, top: top, daily: daily, hourly: hourly, orders: orders };

      UI.$('rStats').innerHTML =
        stat('إجمالي المبيعات', DB.price(lastServer.sales), lastServer.count + ' فاتورة') +
        stat('متوسط الفاتورة', DB.price(lastServer.avg), 'على الفواتير المقفولة') +
        stat('كاش', DB.price(lastServer.cash), lastServer.sales ? Math.round(lastServer.cash / lastServer.sales * 100) + '% من المبيعات' : '-') +
        stat('فيزا', DB.price(lastServer.visa), lastServer.sales ? Math.round(lastServer.visa / lastServer.sales * 100) + '% من المبيعات' : '-');

      /* رسم بياني */
      var buckets = [], maxV = 1;
      if (period === 'today') {
        var endH = Math.max(14, new Date().getHours());
        var byH = {};
        hourly.forEach(function (h) { byH[h.hour] = Number(h.total) || 0; });
        for (var hh = 8; hh <= endH; hh++) { var v = byH[hh] || 0; maxV = Math.max(maxV, v); buckets.push({ label: String(hh), v: v }); }
        UI.$('chartTitle').textContent = 'المبيعات بالساعة';
      } else {
        var byD = {};
        daily.forEach(function (d) { byD[String(d.day)] = Number(d.total) || 0; });
        var n = period === 'week' ? 7 : new Date().getDate();
        for (var i = n - 1; i >= 0; i--) {
          var d2 = new Date(); d2.setDate(d2.getDate() - i);
          var key = d2.getFullYear() + '-' + ('0' + (d2.getMonth() + 1)).slice(-2) + '-' + ('0' + d2.getDate()).slice(-2);
          var v2 = byD[key] || 0; maxV = Math.max(maxV, v2);
          buckets.push({ label: d2.getDate() + '/' + (d2.getMonth() + 1), v: v2 });
        }
        UI.$('chartTitle').textContent = 'المبيعات بالأيام';
      }
      UI.$('chart').innerHTML = buckets.map(function (b) {
        var h2 = Math.max(4, Math.round(b.v / maxV * 118));
        return '<div class="bar"><div class="bar-val">' + (b.v ? DB.money(b.v) : '') + '</div>' +
          '<div class="bar-fill" style="height:' + h2 + 'px"></div><div class="bar-lbl">' + b.label + '</div></div>';
      }).join('');
      UI.$('chartSum').textContent = DB.price(lastServer.sales);

      var t7 = top.slice(0, 7), maxQ = t7.length ? Number(t7[0].qty) : 1;
      UI.$('rank').innerHTML = t7.length ? t7.map(function (t, i2) {
        return '<div class="rank-row"><div class="rank-i">' + (i2 + 1) + '</div><div class="rank-name">' + UI.esc(t.name || '') + '</div>' +
          '<div class="rank-qty">' + t.qty + ' ×</div><div class="rank-bar"><i style="width:' + Math.round(Number(t.qty) / maxQ * 100) + '%"></i></div></div>';
      }).join('') : '<div class="empty" style="padding:20px">مفيش مبيعات في الفترة دي</div>';

      UI.$('repCount').textContent = lastServer.count + ' فاتورة';
      UI.$('repTable').innerHTML = '<thead><tr><th>طلب</th><th class="hide-sm">التاريخ</th><th>الطرابيزة</th><th class="hide-sm">الدفع</th><th class="hide-sm">الكاشير</th><th>الإجمالي</th></tr></thead><tbody>' +
        (orders.slice(0, 30).map(function (o) {
          return '<tr><td>' + DB.orderNo(o.no) + '</td><td class="hide-sm">' + DB.dateStr(o.closedAt) + ' ' + DB.time(o.closedAt) + '</td>' +
            '<td>' + (o.table ? 'طرابيزة ' + o.table : 'تيك أواي') + '</td>' +
            '<td class="hide-sm">' + (o.payment === 'visa' ? 'فيزا' : 'كاش') + '</td>' +
            '<td class="hide-sm">' + UI.esc(o.cashier || '-') + '</td>' +
            '<td style="font-weight:700">' + DB.money(o.total) + '</td></tr>';
        }).join('') || '<tr><td colspan="6" class="empty">مفيش فواتير</td></tr>') + '</tbody>';
    }).catch(function (e) {
      if (UI.$('rStats')) UI.$('rStats').innerHTML = '<div class="err show" style="grid-column:1/-1">مش قادر أجيب التقرير: ' + (e.message || e) + '</div>';
    });
  }

  /* الوضع المحلي (بدون حساب مطعم) */
  function localReport() {
    var r = fmtRange(), st = DB.stats(r.from, r.to);
    lastServer = { sales: st.sales, count: st.count, avg: st.avg, cash: st.cash, visa: st.visa,
      top: st.top, daily: [], hourly: [], orders: st.orders };
    UI.$('rStats').innerHTML =
      stat('إجمالي المبيعات', DB.price(st.sales), st.count + ' فاتورة') +
      stat('متوسط الفاتورة', DB.price(st.avg), 'على الفواتير المدفوعة') +
      stat('كاش', DB.price(st.cash), st.sales ? Math.round(st.cash / st.sales * 100) + '% من المبيعات' : '-') +
      stat('فيزا', DB.price(st.visa), st.sales ? Math.round(st.visa / st.sales * 100) + '% من المبيعات' : '-');
    var buckets = [], maxV = 1;
    if (period === 'today') {
      var endH = Math.max(14, new Date().getHours());
      for (var h = 8; h <= endH; h++) {
        var v = st.orders.filter(function (o) { return new Date(o.closedAt).getHours() === h; })
          .reduce(function (s, o) { return s + o.total; }, 0);
        maxV = Math.max(maxV, v); buckets.push({ label: h + '', v: v });
      }
      UI.$('chartTitle').textContent = 'المبيعات بالساعة';
    } else {
      var days = period === 'week' ? 7 : new Date().getDate();
      for (var i = days - 1; i >= 0; i--) {
        var d = new Date(); d.setDate(d.getDate() - i); d.setHours(0, 0, 0, 0);
        var key = DB.todayKey(d.getTime());
        var v2 = st.orders.filter(function (o) { return DB.todayKey(o.closedAt) === key; }).reduce(function (s, o) { return s + o.total; }, 0);
        maxV = Math.max(maxV, v2);
        buckets.push({ label: (d.getDate()) + '/' + (d.getMonth() + 1), v: v2 });
      }
      UI.$('chartTitle').textContent = 'المبيعات بالأيام';
    }
    UI.$('chart').innerHTML = buckets.map(function (b) {
      var h = Math.max(4, Math.round(b.v / maxV * 118));
      return '<div class="bar"><div class="bar-val">' + (b.v ? DB.money(b.v) : '') + '</div>' +
        '<div class="bar-fill" style="height:' + h + 'px"></div><div class="bar-lbl">' + b.label + '</div></div>';
    }).join('');
    UI.$('chartSum').textContent = DB.price(st.sales);
    var top = st.top.slice(0, 7), maxQ = top.length ? top[0].qty : 1;
    UI.$('rank').innerHTML = top.length ? top.map(function (t, i) {
      return '<div class="rank-row"><div class="rank-i">' + (i + 1) + '</div><div class="rank-name">' + UI.esc(t.name) + '</div>' +
        '<div class="rank-qty">' + t.qty + ' ×</div><div class="rank-bar"><i style="width:' + Math.round(t.qty / maxQ * 100) + '%"></i></div></div>';
    }).join('') : '<div class="empty" style="padding:20px">مفيش مبيعات في الفترة دي</div>';
    UI.$('repCount').textContent = st.count + ' فاتورة';
    UI.$('repTable').innerHTML = '<thead><tr><th>طلب</th><th class="hide-sm">التاريخ</th><th>الطرابيزة</th><th class="hide-sm">الدفع</th><th class="hide-sm">الكاشير</th><th>الإجمالي</th></tr></thead><tbody>' +
      (st.orders.slice(0, 30).map(function (o) {
        return '<tr><td>' + DB.orderNo(o.no) + '</td><td class="hide-sm">' + DB.dateStr(o.closedAt) + ' ' + DB.time(o.closedAt) + '</td>' +
          '<td>' + (o.table ? 'طرابيزة ' + o.table : 'تيك أواي') + '</td>' +
          '<td class="hide-sm">' + (o.payment === 'visa' ? 'فيزا' : 'كاش') + '</td>' +
          '<td class="hide-sm">' + UI.esc(o.cashier || '-') + '</td>' +
          '<td style="font-weight:700">' + DB.money(o.total) + '</td></tr>';
      }).join('') || '<tr><td colspan="6" class="empty">مفيش فواتير</td></tr>') + '</tbody>';
  }

  function stat(l, v, f) {
    return '<div class="stat"><div class="stat-label">' + l + '</div><div class="stat-value">' + v + '</div><div class="stat-foot">' + f + '</div></div>';
  }

  /* ================= الأصناف ================= */
  function items(view) {
    var db = DB.get();
    view.innerHTML =
      '<div class="admin">' +
        '<div class="tabs"><span style="padding:0 12px;line-height:36px;font-weight:700">الأصناف</span>' +
          '<button class="btn btn-primary btn-sm" id="addItem" style="margin-inline-start:auto">+ صنف جديد</button>' +
          '<button class="btn btn-outline btn-sm" id="addCat">+ قسم</button></div>' +
        '<div class="card"><div class="card-body" style="overflow:auto"><table class="tbl" id="itemsTbl"></table></div></div>' +
      '</div>';
    UI.$('addItem').onclick = function () { itemModal(null); };
    UI.$('addCat').onclick = function () {
      var name = prompt('اسم القسم الجديد؟');
      if (name && name.trim()) { DB.addCategory(name.trim()); UI.toast('اتضاف القسم'); }
    };
    drawItems(db);
    DB.on(function (d) {
      if (!UI.$('itemsTbl')) return;
      if (document.activeElement && document.activeElement.tagName === 'INPUT' && document.activeElement.closest('#itemsTbl')) return;
      drawItems(d);
    });
  }

  function drawItems(db) {
    var rows = db.items.map(function (it) {
      var cat = db.categories.filter(function (c) { return c.id === it.cat; })[0];
      var cls = it.stock <= 0 ? 'stock-out' : (it.stock <= 3 ? 'stock-low' : 'stock-ok');
      var status = it.active === false ? '<span class="badge badge-muted">موقوف</span>'
        : (it.stock <= 0 ? '<span class="badge badge-warn">مخفي (خلص)</span>' : '<span class="badge">ظاهر</span>');
      return '<tr data-id="' + it.id + '">' +
        '<td><img src="' + (it.img || '') + '" alt=""></td>' +
        '<td><div style="font-weight:700">' + UI.esc(it.name) + '</div><div style="font-size:11.5px;color:var(--muted)">' + UI.esc(it.desc || '') + '</div></td>' +
        '<td class="hide-sm">' + (cat ? UI.esc(cat.name) : '-') + '</td>' +
        '<td><input data-f="price" type="number" min="0" value="' + it.price + '"></td>' +
        '<td><input data-f="stock" type="number" min="0" value="' + it.stock + '" class="' + cls + '"></td>' +
        '<td class="hide-sm">' + status + '</td>' +
        '<td style="white-space:nowrap"><button class="btn btn-ghost btn-sm" data-toggle>' + (it.active === false ? 'تشغيل' : 'إيقاف') + '</button>' +
        '<button class="btn btn-ghost btn-sm" data-edit>تعديل</button>' +
        '<button class="btn btn-ghost btn-sm" data-del>حذف</button></td></tr>';
    }).join('');
    UI.$('itemsTbl').innerHTML = '<thead><tr><th>صورة</th><th>الصنف</th><th class="hide-sm">القسم</th><th>السعر</th><th>المخزون</th><th class="hide-sm">الحالة</th><th></th></tr></thead><tbody>' + rows + '</tbody>';
    UI.$('itemsTbl').querySelectorAll('tr[data-id]').forEach(function (tr) {
      var id = tr.dataset.id;
      tr.querySelectorAll('input[data-f]').forEach(function (inp) {
        inp.onchange = function () {
          DB.update(function (db2) {
            var it = DB.itemById(db2, id); if (!it) return;
            it[inp.dataset.f] = Math.max(0, Number(inp.value) || 0);
          });
          UI.toast('اتحفظ');
        };
      });
      tr.querySelector('[data-toggle]').onclick = function () {
        DB.update(function (db2) { var it = DB.itemById(db2, id); it.active = it.active === false; });
        UI.toast('اتحدّثت الحالة');
      };
      tr.querySelector('[data-edit]').onclick = function () { itemModal(id); };
      tr.querySelector('[data-del]').onclick = function () {
        if (UI.confirm('حذف الصنف نهائي؟')) { DB.removeItem(id); UI.toast('اتحذف'); }
      };
    });
  }

  function pickImage(cb) {
    var inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/*';
    inp.onchange = function () {
      var f = inp.files[0]; if (!f) return;
      var r = new FileReader();
      r.onload = function (e) {
        var img = new Image();
        img.onload = function () {
          var max = 700, sc = Math.min(1, max / Math.max(img.width, img.height));
          var c = document.createElement('canvas');
          c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          if (window.Tenant && Tenant.enabled && Tenant.uploadImage && c.toBlob) {
            c.toBlob(function (blob) {
              if (!blob) return cb(c.toDataURL('image/jpeg', 0.78));
              Tenant.uploadImage(blob).then(cb).catch(function () { cb(c.toDataURL('image/jpeg', 0.78)); });
            }, 'image/jpeg', 0.8);
          } else {
            cb(c.toDataURL('image/jpeg', 0.78));
          }
        };
        img.src = e.target.result;
      };
      r.readAsDataURL(f);
    };
    inp.click();
  }

  function itemModal(id) {
    var db = DB.get();
    var it = id ? DB.itemById(db, id) : null;
    var img = it ? it.img : '';
    var m = UI.modal(
      '<div class="card" style="position:relative;width:460px;max-width:100%;max-height:92vh;overflow:auto">' +
        '<div class="card-head"><h3>' + (it ? 'تعديل صنف' : 'صنف جديد') + '</h3><button class="close-x" data-close>✕</button></div>' +
        '<div class="card-body">' +
          '<div style="display:flex;gap:12px;align-items:center;margin-bottom:12px">' +
            '<img id="imPrev" src="' + (img || '') + '" style="width:74px;height:74px;border-radius:12px;object-fit:cover;background:#F3EFE9">' +
            '<button class="btn btn-outline btn-sm" id="pickIm">اختار صورة</button>' +
            '<button class="btn btn-ghost btn-sm" id="clearIm">مسح</button>' +
          '</div>' +
          '<div class="field"><label>اسم الصنف</label><input id="fName" value="' + UI.esc(it ? it.name : '') + '"></div>' +
          '<div class="field"><label>الوصف</label><input id="fDesc" value="' + UI.esc(it ? it.desc : '') + '"></div>' +
          '<div class="form-grid">' +
            '<div class="field"><label>القسم</label><select id="fCat">' +
              db.categories.map(function (c) { return '<option value="' + c.id + '"' + (it && it.cat === c.id ? ' selected' : '') + '>' + UI.esc(c.name) + '</option>'; }).join('') +
            '</select></div>' +
            '<div class="field"><label>السعر</label><input id="fPrice" type="number" min="0" value="' + (it ? it.price : '') + '"></div>' +
            '<div class="field"><label>المخزون</label><input id="fStock" type="number" min="0" value="' + (it ? it.stock : 10) + '"></div>' +
          '</div>' +
          '<button class="btn btn-primary btn-block" id="saveItem">حفظ</button>' +
        '</div></div>'
    );
    m.el.querySelector('#pickIm').onclick = function () { pickImage(function (d) { img = d; m.el.querySelector('#imPrev').src = d; }); };
    m.el.querySelector('#clearIm').onclick = function () { img = ''; m.el.querySelector('#imPrev').src = ''; };
    m.el.querySelector('#saveItem').onclick = function () {
      var name = m.el.querySelector('#fName').value.trim();
      if (!name) { UI.toast('اكتب اسم الصنف'); return; }
      DB.saveItem({
        id: id || null, name: name, desc: m.el.querySelector('#fDesc').value.trim(),
        cat: m.el.querySelector('#fCat').value, price: Number(m.el.querySelector('#fPrice').value) || 0,
        stock: Number(m.el.querySelector('#fStock').value) || 0, img: img, active: it ? it.active !== false : true
      });
      m.close(); UI.toast('اتحفظ الصنف');
    };
  }

  /* ================= الموظفين ================= */
  function staff(view) {
    if (!Auth.can('staff')) { view.innerHTML = '<div class="admin"><div class="empty">مش مسموح</div></div>'; return; }
    view.innerHTML =
      '<div class="admin">' +
        '<div class="tabs"><span style="padding:0 12px;line-height:36px;font-weight:700">حسابات الموظفين</span>' +
        '<button class="btn btn-primary btn-sm" id="addUser" style="margin-inline-start:auto">+ موظف</button></div>' +
        '<div class="card"><div class="card-body" style="overflow:auto"><table class="tbl" id="staffTbl"></table></div></div>' +
      '</div>';
    UI.$('addUser').onclick = function () { userModal(null); };
    drawStaff(DB.get());
    DB.on(function (d) { if (UI.$('staffTbl')) drawStaff(d); });
  }

  function drawStaff(db) {
    UI.$('staffTbl').innerHTML = '<thead><tr><th>الاسم</th><th>اسم الدخول</th><th>الصلاحية</th><th>الحالة</th><th></th></tr></thead><tbody>' +
      db.users.map(function (u) {
        return '<tr data-id="' + u.id + '"><td style="font-weight:700">' + UI.esc(u.name) + '</td>' +
          '<td>' + UI.esc(u.username) + '</td>' +
          '<td>' + (Auth.ROLES[u.role] || {}).label + '</td>' +
          '<td>' + (u.active === false ? '<span class="badge badge-muted">موقوف</span>' : '<span class="badge">نشط</span>') + '</td>' +
          '<td style="white-space:nowrap"><button class="btn btn-ghost btn-sm" data-pass>باسورد</button>' +
          '<button class="btn btn-ghost btn-sm" data-edit>تعديل</button>' +
          '<button class="btn btn-ghost btn-sm" data-toggle>' + (u.active === false ? 'تشغيل' : 'إيقاف') + '</button></td></tr>';
      }).join('') + '</tbody>';
    UI.$('staffTbl').querySelectorAll('tr[data-id]').forEach(function (tr) {
      var id = tr.dataset.id;
      tr.querySelector('[data-edit]').onclick = function () { userModal(id); };
      tr.querySelector('[data-toggle]').onclick = function () {
        var u = DB.userById(id);
        if (u.role === 'owner') { UI.toast('مينفعش توقف حساب المالك'); return; }
        DB.updateUser(id, { active: u.active === false });
      };
      tr.querySelector('[data-pass]').onclick = function () {
        var p = prompt('الباسورد الجديد (6 حروف على الأقل)');
        if (!p) return;
        if (p.length < 6) { UI.toast('الباسورد قصير'); return; }
        Auth.setPassword(id, p).then(function () { UI.toast('اتغير الباسورد'); });
      };
    });
  }

  function userModal(id) {
    var u = id ? DB.userById(id) : null;
    var m = UI.modal(
      '<div class="card" style="position:relative;width:420px;max-width:100%">' +
        '<div class="card-head"><h3>' + (u ? 'تعديل موظف' : 'موظف جديد') + '</h3><button class="close-x" data-close>✕</button></div>' +
        '<div class="card-body">' +
          '<div class="field"><label>الاسم</label><input id="uName" value="' + UI.esc(u ? u.name : '') + '"></div>' +
          '<div class="field"><label>اسم الدخول</label><input id="uUser" value="' + UI.esc(u ? u.username : '') + '" autocomplete="off"></div>' +
          '<div class="field"><label>الصلاحية</label><select id="uRole">' +
            '<option value="cashier"' + (u && u.role === 'cashier' ? ' selected' : '') + '>كاشير (طلبات بس)</option>' +
            '<option value="manager"' + (u && u.role === 'manager' ? ' selected' : '') + '>مدير (كل حاجة ما عدا الإعدادات الحساسة)</option>' +
            '<option value="owner"' + (u && u.role === 'owner' ? ' selected' : '') + '>مالك (كل الصلاحيات)</option>' +
          '</select></div>' +
          (!u ? '<div class="field"><label>الباسورد</label><input id="uPass" type="password" autocomplete="new-password"></div>' : '') +
          '<button class="btn btn-primary btn-block" id="saveUser">حفظ</button>' +
        '</div></div>'
    );
    m.el.querySelector('#saveUser').onclick = function () {
      var name = m.el.querySelector('#uName').value.trim();
      var un = m.el.querySelector('#uUser').value.trim();
      var role = m.el.querySelector('#uRole').value;
      if (!name || !un) { UI.toast('كمّل البيانات'); return; }
      if (!u) {
        var p = m.el.querySelector('#uPass').value;
        if (p.length < 6) { UI.toast('الباسورد 6 حروف على الأقل'); return; }
        if (DB.userByName(un)) { UI.toast('اسم الدخول مستخدم'); return; }
        Auth.createUser({ name: name, username: un, password: p, role: role }).then(function () { UI.toast('اتضاف الموظف'); });
      } else {
        DB.updateUser(u.id, { name: name, username: un, role: role });
        UI.toast('اتحفظ');
      }
      m.close();
    };
  }

  /* ================= QR ================= */
  function qr(view) {
    var db = DB.get();
    view.innerHTML =
      '<div class="admin"><div class="card">' +
        '<div class="card-head"><h3>QR كل طرابيزة</h3><div class="no-print"><button class="btn btn-outline btn-sm" id="printQr">طباعة الكل</button></div></div>' +
        '<div class="card-body"><p class="no-print" style="font-size:13px;color:var(--muted);margin:0 0 14px">كل طرابيزة ليها رابط <code style="background:#F5F1EB;padding:2px 6px;border-radius:6px">?table=5</code>. اطبع الكروت وحدّدها على الطرابيزات.</p>' +
        '<div class="qr-grid" id="qrGrid"></div></div></div></div>';
    var base = location.href.split('?')[0].replace(/[^/]*$/, '');
    var html = '';
    for (var n = 1; n <= Number(db.settings.tables); n++) {
      var url = base + 'menu.html?table=' + n;
      var svg = '';
      try { var q = qrcode(0, 'M'); q.addData(url); q.make(); svg = q.createSvgTag({ cellSize: 4, margin: 1, scalable: true }); } catch (e) { svg = ''; }
      html += '<div class="qr-card"><h4>طرابيزة ' + n + '</h4><div class="qr-sub">امسح الكود واطلب من موبايلك</div>' + svg +
        '<div style="font-size:10px;color:var(--muted);margin-top:8px">' + UI.esc(db.settings.name) + '</div></div>';
    }
    UI.$('qrGrid').innerHTML = html;
    UI.$('printQr').onclick = function () {
      document.body.classList.add('print-qr');
      setTimeout(function () { window.print(); document.body.classList.remove('print-qr'); }, 80);
    };
  }

  /* ================= الإعدادات ================= */
  function settings(view) {
    var db = DB.get(), s = db.settings;
    view.innerHTML =
      '<div class="admin"><div class="cols">' +
        '<div class="card"><div class="card-head"><h3>بيانات المطعم</h3></div><div class="card-body">' +
          '<div style="display:flex;gap:12px;align-items:center;margin-bottom:12px">' +
            '<img id="logoPrev" src="' + (s.logo || '') + '" style="width:64px;height:64px;border-radius:14px;object-fit:cover;background:#F3EFE9">' +
            '<button class="btn btn-outline btn-sm" id="pickLogo">اللوجو</button>' +
            '<button class="btn btn-ghost btn-sm" id="clearLogo">مسح</button></div>' +
          '<div class="field"><label>اسم المطعم</label><input id="sName" value="' + UI.esc(s.name) + '"></div>' +
          '<div class="field"><label>الوصف المختصر</label><input id="sTag" value="' + UI.esc(s.tagline || '') + '"></div>' +
          '<div class="form-grid">' +
            '<div class="field"><label>التليفون</label><input id="sPhone" value="' + UI.esc(s.phone || '') + '"></div>' +
            '<div class="field"><label>العنوان</label><input id="sAddr" value="' + UI.esc(s.address || '') + '"></div>' +
            '<div class="field"><label>العملة</label><input id="sCur" value="' + UI.esc(s.currency) + '"></div>' +
            '<div class="field"><label>عدد الطرابيزات</label><input id="sTables" type="number" min="1" max="80" value="' + s.tables + '"></div>' +
            '<div class="field"><label>ضريبة %</label><input id="sTax" type="number" min="0" max="30" value="' + (s.taxRate || 0) + '"></div>' +
            '<div class="field"><label>خدمة %</label><input id="sService" type="number" min="0" max="30" value="' + (s.serviceRate || 0) + '"></div>' +
          '</div>' +
          '<div class="field"><label>عبارة أسفل الفاتورة</label><input id="sNote" value="' + UI.esc(s.receiptNote || '') + '"></div>' +
          '<button class="btn btn-primary" id="saveSet">حفظ البيانات</button>' +
        '</div></div>' +
        '<div class="card"><div class="card-head"><h3>النسخ الاحتياطي</h3></div><div class="card-body">' +
          '<p style="font-size:13px;color:var(--muted);margin:0 0 14px">البيانات محفوظة على الجهاز ده. خد نسخة احتياطية كل فترة، وتقدر ترجّعها على أي جهاز تاني.</p>' +
          '<button class="btn btn-outline btn-block" id="expBtn" style="margin-bottom:8px">تصدير نسخة (JSON)</button>' +
          '<button class="btn btn-outline btn-block" id="impBtn" style="margin-bottom:8px">استيراد نسخة</button>' +
          '<div style="font-size:12px;color:var(--muted);margin:10px 0">حجم البيانات: <b id="sz"></b></div>' +
          '<button class="btn btn-danger btn-block" id="resetBtn">مسح كل البيانات والبدء من جديد</button>' +
        '</div></div>' +
      '</div></div>';

    var logo = s.logo || '';
    UI.$('pickLogo').onclick = function () { pickImage(function (d) { logo = d; UI.$('logoPrev').src = d; }); };
    UI.$('clearLogo').onclick = function () { logo = ''; UI.$('logoPrev').src = ''; };
    UI.$('saveSet').onclick = function () {
      DB.saveSettings({
        name: UI.$('sName').value.trim() || s.name, tagline: UI.$('sTag').value.trim(),
        phone: UI.$('sPhone').value.trim(), address: UI.$('sAddr').value.trim(),
        currency: UI.$('sCur').value.trim() || 'ج.م',
        tables: Math.max(1, Number(UI.$('sTables').value) || 8),
        taxRate: Math.max(0, Number(UI.$('sTax').value) || 0),
        serviceRate: Math.max(0, Number(UI.$('sService').value) || 0),
        receiptNote: UI.$('sNote').value.trim(), logo: logo
      });
      App.refreshChrome();
      UI.toast('اتحفظت البيانات');
    };
    UI.$('expBtn').onclick = function () {
      var blob = new Blob([JSON.stringify(DB.get(), null, 2)], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'pos-backup-' + DB.todayKey() + '.json';
      a.click();
    };
    UI.$('impBtn').onclick = function () {
      var inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'application/json';
      inp.onchange = function () {
        var f = inp.files[0]; if (!f) return;
        var r = new FileReader();
        r.onload = function (e) {
          try {
            var data = JSON.parse(e.target.result);
            if (!data || !data.settings) throw new Error('bad');
            localStorage.setItem(DB.KEY, JSON.stringify(data));
            UI.toast('اترجعت النسخة'); setTimeout(function () { location.reload(); }, 800);
          } catch (err) { UI.toast('الملف مش صالح'); }
        };
        r.readAsText(f);
      };
      inp.click();
    };
    UI.$('resetBtn').onclick = function () {
      if (UI.confirm('هتمسح كل البيانات (أصناف، طلبات، موظفين) وترجع لشاشة الإعداد. متأكد؟')) {
        DB.reset(true); location.replace('login.html');
      }
    };
    var sz = DB.storageSize();
    UI.$('sz').textContent = (sz / 1024).toFixed(0) + ' كيلوبايت';
  }

  global.Admin = { reports: reports, reportsRefresh: reportsRefresh, items: items, staff: staff, qr: qr, settings: settings };
})(window);
