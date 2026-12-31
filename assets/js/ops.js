/* ops.js — نسخة التشغيل: الشفت وتسليم الدرج + حركة المخزون */
(function (global) {

  function money(v) { return DB.price(Math.round(Number(v) || 0)); }
  function nowStr(ms) { return DB.dateStr(ms) + ' ' + DB.time(ms); }

  /* ================= الشفت ================= */
  function openShift(db) {
    return (db.shifts || []).filter(function (s) { return !s.closedAt; })[0] || null;
  }
  function cashSince(db, ms) {
    return (db.orders || []).filter(function (o) {
      return o.status === 'closed' && o.payment === 'cash' && Number(o.closedAt) >= ms;
    }).reduce(function (s, o) { return s + Number(o.total || 0); }, 0);
  }

  function shift(view) {
    var db = DB.get();
    var sh = openShift(db);
    var history = (db.shifts || []).slice().sort(function (a, b) { return (b.openedAt || 0) - (a.openedAt || 0); }).slice(0, 20);

    var body;
    if (!sh) {
      body =
        '<div class="card"><div class="card-head"><h3>مفيش شفت مفتوح</h3><span>ابدأ الشفت وحدّد فلوس البداية</span></div>' +
          '<div class="card-body">' +
            '<div class="field"><label>فلوس البداية في الدرج (ج.م)</label><input id="float" type="number" min="0" value="0"></div>' +
            '<button class="btn btn-primary" id="openGo">افتح الشفت</button>' +
          '</div></div>';
    } else {
      var cash = cashSince(db, sh.openedAt);
      var out = Number(sh.cashOut) || 0;
      var expected = Number(sh.openingFloat) + cash - out;
      body =
        '<div class="stats">' +
          '<div class="stat"><div class="stat-label">فلوس البداية</div><div class="stat-value">' + money(sh.openingFloat) + '</div><div class="stat-foot">' + nowStr(sh.openedAt) + '</div></div>' +
          '<div class="stat"><div class="stat-label">مبيعات كاش في الشفت</div><div class="stat-value">' + money(cash) + '</div><div class="stat-foot">' + ((db.orders || []).filter(function (o) { return o.status === 'closed' && o.payment === 'cash' && o.closedAt >= sh.openedAt; }).length) + ' فاتورة كاش</div></div>' +
          '<div class="stat"><div class="stat-label">المتوقع في الدرج</div><div class="stat-value">' + money(expected) + '</div><div class="stat-foot">بداية + كاش − مصروف</div></div>' +
          '<div class="stat"><div class="stat-label">فتح الشفت بواسطة</div><div class="stat-value" style="font-size:18px">' + UI.esc(sh.openedBy || '-') + '</div><div class="stat-foot">الشفت شغال</div></div>' +
        '</div>' +
        '<div class="card"><div class="card-head"><h3>تسليم الدرج وقفل الشفت</h3><span>عدّ الكاش الفعلي</span></div>' +
          '<div class="card-body">' +
            '<div class="cols">' +
              '<div class="field"><label>مصروف من الدرج (ج.م)</label><input id="cashOut" type="number" min="0" value="' + out + '"></div>' +
              '<div class="field"><label>الكاش اللي عدّيته فعلاً (ج.م)</label><input id="counted" type="number" min="0" placeholder="0"></div>' +
            '</div>' +
            '<div id="diffBox" style="font-size:13.5px;color:var(--muted);margin-bottom:12px">اكتب المبلغ اللي عدّيته وشوف الفرق قبل ما تقفل.</div>' +
            '<button class="btn btn-primary" id="closeGo">اقفل الشفت وسلّم الدرج</button>' +
          '</div></div>';
    }

    view.innerHTML =
      '<div class="admin">' + body +
        '<div class="card"><div class="card-head"><h3>سجل الشفتات</h3><span>متوقع مقابل فعلي</span></div>' +
          '<div class="card-body" style="overflow:auto"><table class="tbl">' +
            '<thead><tr><th>الشفت</th><th>فتح</th><th>قفل</th><th>بداية</th><th>المتوقع</th><th>الفعلي</th><th>الفرق</th><th>بواسطة</th></tr></thead><tbody>' +
            (history.length ? history.map(function (s) {
              var df = s.countedCash !== undefined && s.countedCash !== null ? Number(s.countedCash) - Number(s.expectedCash || 0) : null;
              var color = df === null ? 'var(--muted)' : (df === 0 ? 'var(--brand)' : (df < 0 ? '#B4453C' : '#B26A00'));
              var label = df === null ? '-' : (df === 0 ? 'مطابق' : (df < 0 ? 'عجز ' + money(Math.abs(df)) : 'زيادة ' + money(df)));
              return '<tr><td>#' + (s.no || '-') + '</td><td>' + nowStr(s.openedAt) + '</td>' +
                '<td>' + (s.closedAt ? nowStr(s.closedAt) : '<span style="color:var(--brand)">شغال</span>') + '</td>' +
                '<td>' + money(s.openingFloat) + '</td><td>' + money(s.expectedCash) + '</td>' +
                '<td>' + (s.countedCash === undefined || s.countedCash === null ? '-' : money(s.countedCash)) + '</td>' +
                '<td style="color:' + color + ';font-weight:700">' + label + '</td>' +
                '<td>' + UI.esc(s.openedBy || '') + '</td></tr>';
            }).join('') : '<tr><td colspan="8" class="empty">مفيش شفتات مسجلة</td></tr>') +
          '</tbody></table></div></div>' +
      '</div>';

    if (!sh) {
      view.querySelector('#openGo').onclick = function () {
        var f = Number(view.querySelector('#float').value) || 0;
        DB.update(function (dbx) {
          dbx.shifts.push({ id: DB.uid('s'), no: (dbx.shifts.length + 1), openedAt: Date.now(), closedAt: null,
            openingFloat: f, openedBy: (App.session && App.session.name) || '', expectedCash: f, countedCash: null, diff: null });
        });
        UI.toast('اتفتح الشفت');
        shift(view);
      };
    } else {
      var recalc = function () {
        var out2 = Number(view.querySelector('#cashOut').value) || 0;
        var counted = view.querySelector('#counted').value;
        var exp = Number(sh.openingFloat) + cash - out2;
        var box = view.querySelector('#diffBox');
        if (counted === '') { box.innerHTML = 'المتوقع في الدرج: <b>' + money(exp) + '</b>'; return; }
        var df = Number(counted) - exp;
        var txt = df === 0 ? 'مطابق تمامًا ✓' : (df < 0 ? 'عجز ' + money(Math.abs(df)) : 'زيادة ' + money(df));
        box.innerHTML = 'المتوقع <b>' + money(exp) + '</b> · الفعلي <b>' + money(Number(counted)) + '</b> · <b style="color:' +
          (df === 0 ? 'var(--brand)' : (df < 0 ? '#B4453C' : '#B26A00')) + '">' + txt + '</b>';
      };
      view.querySelector('#cashOut').oninput = recalc;
      view.querySelector('#counted').oninput = recalc;
      recalc();
      view.querySelector('#closeGo').onclick = function () {
        var out3 = Number(view.querySelector('#cashOut').value) || 0;
        var counted = view.querySelector('#counted').value;
        if (counted === '') return UI.toast('اكتب الكاش اللي عدّيته');
        var exp = Number(sh.openingFloat) + cash - out3;
        DB.update(function (dbx) {
          dbx.shifts.forEach(function (s) {
            if (s.id === sh.id) {
              s.closedAt = Date.now(); s.cashOut = out3; s.cashSales = cash;
              s.expectedCash = exp; s.countedCash = Number(counted); s.diff = Number(counted) - exp;
              s.closedBy = (App.session && App.session.name) || '';
            }
          });
        });
        UI.toast('اتقفل الشفت');
        shift(view);
      };
    }
  }

  /* ================= المخزون ================= */
  function stock(view) {
    var db = DB.get();
    var moves = (db.stockMoves || []).slice().sort(function (a, b) { return b.at - a.at; }).slice(0, 30);
    view.innerHTML =
      '<div class="admin">' +
        '<div class="card"><div class="card-head"><h3>حركة مخزون</h3><span>وارد / صادر / تسوية</span></div>' +
          '<div class="card-body">' +
            '<div class="cols">' +
              '<div class="field"><label>الصنف</label><select id="sItem">' +
                db.items.map(function (i) { return '<option value="' + i.id + '">' + UI.esc(i.name) + ' — متاح ' + (Number(i.stock) || 0) + '</option>'; }).join('') +
              '</select></div>' +
              '<div class="field"><label>نوع الحركة</label><select id="sKind"><option value="in">وارد (شراء)</option><option value="out">صادر (استهلاك)</option><option value="adjust">تسوية جرد</option></select></div>' +
            '</div>' +
            '<div class="cols">' +
              '<div class="field"><label>الكمية</label><input id="sQty" type="number" min="0" value="1"></div>' +
              '<div class="field"><label>ملاحظة</label><input id="sNote" placeholder="مثال: فاتورة مورد ١٢٣"></div>' +
            '</div>' +
            '<button class="btn btn-primary" id="sGo">سجّل الحركة</button>' +
          '</div></div>' +

        '<div class="card"><div class="card-head"><h3>المخزون الحالي</h3><span>' + db.items.length + ' صنف</span></div>' +
          '<div class="card-body" style="overflow:auto"><table class="tbl">' +
            '<thead><tr><th>الصنف</th><th>القسم</th><th>المتاح</th><th>تكلفة الخام</th><th>قيمة المخزون</th></tr></thead><tbody>' +
            db.items.map(function (i) {
              var cat = (db.categories.filter(function (c) { return c.id === i.cat; })[0] || {}).name || '-';
              var low = Number(i.stock) <= 3;
              return '<tr><td><b>' + UI.esc(i.name) + '</b></td><td>' + UI.esc(cat) + '</td>' +
                '<td style="font-weight:700;color:' + (low ? '#B4453C' : 'inherit') + '">' + (Number(i.stock) || 0) + (low ? ' · قرب يخلص' : '') + '</td>' +
                '<td>' + (i.cost ? money(i.cost) : '<span style="color:#B26A00">ناقصة</span>') + '</td>' +
                '<td>' + money((Number(i.cost) || 0) * (Number(i.stock) || 0)) + '</td></tr>';
            }).join('') +
          '</tbody></table></div></div>' +

        '<div class="card"><div class="card-head"><h3>آخر الحركات</h3><span>سجل</span></div>' +
          '<div class="card-body" style="max-height:340px;overflow:auto">' +
            (moves.length ? moves.map(function (m) {
              var sign = m.kind === 'in' ? '+' : (m.kind === 'out' ? '−' : '=');
              var color = m.kind === 'in' ? 'var(--brand)' : (m.kind === 'out' ? '#B4453C' : '#B26A00');
              return '<div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--line);font-size:13px">' +
                '<span>' + UI.esc(m.name) + ' <span style="color:var(--muted)">· ' + UI.esc(m.note || '') + '</span></span>' +
                '<span style="color:' + color + ';font-weight:700">' + sign + m.qty + '</span></div>';
            }).join('') : '<div class="empty" style="padding:16px">مفيش حركات لسه</div>') +
          '</div></div>' +
      '</div>';

    view.querySelector('#sGo').onclick = function () {
      var id = view.querySelector('#sItem').value;
      var kind = view.querySelector('#sKind').value;
      var qty = Number(view.querySelector('#sQty').value) || 0;
      if (qty <= 0) return UI.toast('اكتب كمية');
      DB.update(function (dbx) {
        var it = DB.itemById(dbx, id); if (!it) return;
        if (kind === 'in') it.stock = (Number(it.stock) || 0) + qty;
        else if (kind === 'out') it.stock = Math.max(0, (Number(it.stock) || 0) - qty);
        else it.stock = qty;
        dbx.stockMoves.push({ id: DB.uid('m'), itemId: id, name: it.name, kind: kind, qty: qty,
          note: view.querySelector('#sNote').value.trim(), at: Date.now(), by: (App.session && App.session.name) || '' });
      });
      UI.toast('اتسجلت الحركة');
      stock(view);
    };
  }

  global.Ops = { shift: shift, stock: stock };
})(window);
