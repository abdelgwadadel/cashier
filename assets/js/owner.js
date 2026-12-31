/* owner.js — نسخة المالك: تكلفة الطبق الحقيقية، الربح، الهالك، نقطة التعادل
   مقفولة بـPIN (جلسة ٣٠ دقيقة). الأرقام كلها من Calc. */
(function (global) {
  var UNLOCK_KEY = 'pos_owner_until';
  var period = 'today';

  function unlocked() { return Number(sessionStorage.getItem(UNLOCK_KEY) || 0) > Date.now(); }
  function unlock() { sessionStorage.setItem(UNLOCK_KEY, String(Date.now() + 30 * 60000)); }
  function lock() { sessionStorage.removeItem(UNLOCK_KEY); }

  function range() {
    var now = new Date(), from;
    if (period === 'today') { from = new Date(); from.setHours(0, 0, 0, 0); }
    else if (period === 'week') { from = new Date(now.getTime() - 6 * 864e5); from.setHours(0, 0, 0, 0); }
    else { from = new Date(now.getFullYear(), now.getMonth(), 1); }
    return { from: from.getTime(), to: now.getTime() };
  }

  function render(view) {
    if (!unlocked()) return gate(view);
    dashboard(view);
  }

  /* ---------- بوابة الـPIN ---------- */
  function gate(view) {
    var s = DB.settings();
    var has = !!(s.ownerPin && s.ownerPin.hash);
    view.innerHTML =
      '<div class="admin"><div class="card" style="max-width:420px;margin:40px auto">' +
        '<div class="card-head"><h3>' + (has ? 'لوحة المالك — مقفولة' : 'اعمل PIN للمالك') + '</h3></div>' +
        '<div class="card-body">' +
          '<p style="font-size:13.5px;color:var(--muted);margin:0 0 14px;line-height:1.7">' +
            (has ? 'الشاشة دي فيها أسرار المكان والتكلفة والربح. مفيش موظف بيشوفها.'
                 : 'اختار PIN من ٤ لـ٦ أرقام. هيتطلب كل مرة تفتح لوحة المالك.') +
          '</p>' +
          '<div class="err" id="pinErr" style="display:none"></div>' +
          '<div class="field"><label>' + (has ? 'PIN' : 'PIN جديد') + '</label>' +
            '<input id="pin" type="password" inputmode="numeric" maxlength="6" autocomplete="off" ' +
            'style="height:52px;font-size:24px;letter-spacing:8px;text-align:center"></div>' +
          (has ? '' : '<div class="field"><label>تأكيد PIN</label><input id="pin2" type="password" inputmode="numeric" maxlength="6" style="height:52px;font-size:24px;letter-spacing:8px;text-align:center"></div>') +
          '<button class="btn btn-primary btn-block" id="pinGo">' + (has ? 'فتح' : 'حفظ PIN') + '</button>' +
        '</div></div></div>';

    var err = view.querySelector('#pinErr');
    function fail(m) { err.textContent = m; err.style.display = 'block'; }

    function submit() {
      var p = view.querySelector('#pin').value.trim();
      if (!/^\d{4,6}$/.test(p)) return fail('PIN من ٤ لـ٦ أرقام');
      if (!has) {
        var p2 = view.querySelector('#pin2').value.trim();
        if (p !== p2) return fail('الرقمين مش زي بعض');
        var salt = Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(8)), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
        Auth.hash(p, salt).then(function (h) {
          DB.update(function (db) { db.settings.ownerPin = { salt: salt, hash: h }; });
          unlock(); render(view);
        });
        return;
      }
      var pin = DB.settings().ownerPin;
      Auth.hash(p, pin.salt).then(function (h) {
        if (h !== pin.hash) return fail('PIN غلط');
        unlock(); render(view);
      });
    }
    view.querySelector('#pinGo').onclick = submit;
    view.querySelectorAll('input').forEach(function (i) {
      i.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
    });
    setTimeout(function () { var el = view.querySelector('#pin'); if (el) el.focus(); }, 60);
  }

  /* ---------- لوحة المالك ---------- */
  function dashboard(view) {
    var r = range();
    var db = DB.get();
    var d = Calc.day(db, r.from, r.to);
    var c = Calc.costs(db.settings);

    var profitColor = d.netProfit >= 0 ? 'var(--brand)' : '#B4453C';

    view.innerHTML =
      '<div class="admin">' +
        '<div class="tabs" id="oTabs">' +
          '<button data-p="today" class="' + (period === 'today' ? 'on' : '') + '">اليوم</button>' +
          '<button data-p="week" class="' + (period === 'week' ? 'on' : '') + '">آخر ٧ أيام</button>' +
          '<button data-p="month" class="' + (period === 'month' ? 'on' : '') + '">الشهر</button>' +
          '<button class="btn btn-outline btn-sm" id="oLock" style="margin-inline-start:auto">قفل</button>' +
        '</div>' +

        (d.missingCostDishes.length ?
          '<div class="card" style="border-color:#F0C36D;background:#FFF9EE"><div class="card-body" style="font-size:13.5px;color:#8A5A00">' +
          '<b>تنبيه:</b> الأصناف دي ملهاش تكلفة خام مسجلة، فربحها محسوب أعلى من الحقيقة: ' +
          UI.esc(d.missingCostDishes.slice(0, 8).join('، ')) + '. حط تكلفتها من كارت «التكاليف» تحت.' +
          '</div></div>' : '') +

        '<div class="stats">' +
          '<div class="stat"><div class="stat-label">صافي الربح</div><div class="stat-value" style="color:' + profitColor + '">' + DB.price(Math.round(d.netProfit)) + '</div>' +
            '<div class="stat-foot">' + (d.revenue > 0 ? ((d.marginPct >= 0 ? 'هامش ' : 'خسارة ') + Math.abs(d.marginPct).toFixed(1) + '% من المبيعات') : 'مفيش مبيعات في الفترة') + '</div></div>' +
          '<div class="stat"><div class="stat-label">الإيراد</div><div class="stat-value">' + DB.price(d.revenue) + '</div>' +
            '<div class="stat-foot">' + d.orders + ' فاتورة · ' + d.qty + ' وحدة</div></div>' +
          '<div class="stat"><div class="stat-label">التكلفة الحقيقية</div><div class="stat-value">' + DB.price(Math.round(d.totalCost)) + '</div>' +
            '<div class="stat-foot">خام ' + DB.price(Math.round(d.ingredient)) + ' · هالك ' + DB.price(Math.round(d.prepWaste + d.loggedWaste)) + ' · ثابت ' + DB.price(Math.round(d.overhead)) + '</div></div>' +
          '<div class="stat"><div class="stat-label">نقطة التعادل</div><div class="stat-value">' + DB.price(Math.round(d.breakEven)) + '</div>' +
            '<div class="stat-foot">' + (d.breakEven > 0
              ? ((d.breakEvenBasis === 'menu' ? 'محسوبة من منيو المكان · ' : '') + (d.coveragePct >= 100 ? 'عدّيت التعادل بـ ' + Math.round(d.coveragePct - 100) + '%' : 'ناقص ' + Math.round(100 - d.coveragePct) + '%'))
              : (d.overhead > 0 ? 'حط تكلفة الخام للأصناف' : 'حدّد التكاليف الثابتة')) + '</div></div>' +
        '</div>' +

        '<div class="card"><div class="card-head"><h3>الأطباق: مين بيكسب ومين بيخسر</h3><span>مرتبة بالربح</span></div>' +
          '<div class="card-body" style="overflow:auto"><table class="tbl">' +
            '<thead><tr><th>الصنف</th><th>الكمية</th><th>الإيراد</th><th>خام</th><th>هالك</th><th>نصيب الثابت</th><th>التكلفة الحقيقية</th><th>الربح</th><th>الهامش</th></tr></thead><tbody>' +
            (d.dishes.length ? d.dishes.map(function (x) {
              var neg = x.profit < 0;
              return '<tr' + (neg ? ' style="background:#FDF3F2"' : '') + '>' +
                '<td><b>' + UI.esc(x.name) + '</b>' + (x.missingCost ? ' <span style="color:#B26A00;font-size:11px">تكلفة ناقصة</span>' : '') + '</td>' +
                '<td>' + x.qty + '</td>' +
                '<td>' + DB.price(Math.round(x.revenue)) + '</td>' +
                '<td>' + DB.price(Math.round(x.ingredient)) + '</td>' +
                '<td>' + DB.price(Math.round(x.waste)) + '</td>' +
                '<td>' + DB.price(Math.round(x.overhead)) + '</td>' +
                '<td>' + DB.price(Math.round(x.trueCost)) + '</td>' +
                '<td style="font-weight:700;color:' + (neg ? '#B4453C' : 'var(--brand)') + '">' + DB.price(Math.round(x.profit)) + '</td>' +
                '<td>' + x.marginPct.toFixed(1) + '%</td></tr>';
            }).join('') : '<tr><td colspan="9" class="empty">مفيش مبيعات في الفترة دي</td></tr>') +
            '</tbody></table></div></div>' +

        '<div class="cols">' +
          '<div class="card"><div class="card-head"><h3>تسجيل هالك / تالف</h3><span>بيتخصم من الربح</span></div>' +
            '<div class="card-body">' +
              '<div class="field"><label>الصنف</label><select id="wItem">' +
                db.items.map(function (i) { return '<option value="' + i.id + '">' + UI.esc(i.name) + (i.cost ? ' — خام ' + i.cost + ' ج.م' : '') + '</option>'; }).join('') +
              '</select></div>' +
              '<div class="field"><label>الكمية</label><input id="wQty" type="number" min="1" value="1"></div>' +
              '<div class="field"><label>السبب</label><select id="wReason">' +
                '<option>تالف</option><option>منتهي الصلاحية</option><option>ضياع</option><option>غلط في التحضير</option><option>مرتجع من عميل</option>' +
              '</select></div>' +
              '<div class="field"><label>القيمة (ج.م)</label><input id="wCost" type="number" min="0" placeholder="بتتحسب تلقائي من تكلفة الصنف"></div>' +
              '<button class="btn btn-primary btn-block" id="wSave">سجّل الهالك</button>' +
            '</div></div>' +

          '<div class="card"><div class="card-head"><h3>سجل الهالك</h3><span>' + DB.price(Math.round(d.loggedWaste)) + ' في الفترة</span></div>' +
            '<div class="card-body" style="max-height:320px;overflow:auto">' +
              (((db.waste || []).filter(function (w) { return w.at >= r.from && w.at <= r.to; }).sort(function (a, b) { return b.at - a.at; })
                .map(function (w) {
                  return '<div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--line);font-size:13px">' +
                    '<span>' + UI.esc(w.name || '-') + ' <span style="color:var(--muted)">· ' + UI.esc(w.reason || '') + '</span></span>' +
                    '<span><b>' + DB.price(Math.round(w.cost)) + '</b> <span style="color:var(--muted)">' + w.qty + '</span></span></div>';
                }).join('')) || '<div class="empty" style="padding:16px">مفيش هالك مسجل</div>') +
            '</div></div>' +
        '</div>' +

        '<div class="card"><div class="card-head"><h3>التكاليف (أسرار المكان)</h3><span>هي اللي بتحدد الربح الحقيقي</span></div>' +
          '<div class="card-body">' +
            '<div class="cols" style="margin-bottom:16px">' +
              '<div class="field"><label>نسبة الهالك من الخام %</label><input id="cWaste" type="number" min="0" step="0.5" value="' + c.wastePct + '"></div>' +
              '<div class="field"><label>عمالة في اليوم (ج.م)</label><input id="cLabor" type="number" min="0" value="' + c.laborDaily + '"></div>' +
              '<div class="field"><label>غاز وكهربا في اليوم</label><input id="cUtil" type="number" min="0" value="' + c.utilitiesDaily + '"></div>' +
              '<div class="field"><label>مصاريف تانية في اليوم</label><input id="cOther" type="number" min="0" value="' + c.otherDaily + '"></div>' +
            '</div>' +
            '<div style="font-weight:700;font-size:13.5px;margin:6px 0 10px">تكلفة الخام لكل صنف</div>' +
            '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px">' +
              db.items.map(function (i) {
                return '<div style="display:flex;align-items:center;gap:8px"><span style="flex:1;font-size:13px">' + UI.esc(i.name) + '</span>' +
                  '<input class="itemCost" data-id="' + i.id + '" type="number" min="0" value="' + (Number(i.cost) || 0) + '" style="width:90px;height:38px;border:1px solid var(--line2);border-radius:9px;padding:0 8px;font-family:inherit"></div>';
              }).join('') +
            '</div>' +
            '<button class="btn btn-primary" id="cSave" style="margin-top:16px">حفظ التكاليف</button>' +
          '</div></div>' +
      '</div>';

    view.querySelector('#oTabs').onclick = function (e) {
      var b = e.target.closest('[data-p]'); if (!b) return;
      period = b.dataset.p; render(view);
    };
    view.querySelector('#oLock').onclick = function () { lock(); render(view); };

    /* تسجيل هالك */
    view.querySelector('#wItem').onchange = function () {
      var it = DB.itemById(DB.get(), this.value);
      var qty = Number(view.querySelector('#wQty').value) || 1;
      view.querySelector('#wCost').value = it && it.cost ? Math.round(it.cost * qty) : '';
    };
    view.querySelector('#wQty').oninput = function () { view.querySelector('#wItem').onchange(); };
    view.querySelector('#wSave').onclick = function () {
      var db2 = DB.get();
      var it = DB.itemById(db2, view.querySelector('#wItem').value);
      var qty = Number(view.querySelector('#wQty').value) || 0;
      if (!it || qty <= 0) return UI.toast('اختار الصنف والكمية');
      var cost = Number(view.querySelector('#wCost').value);
      if (!cost || cost <= 0) cost = (Number(it.cost) || 0) * qty;
      DB.update(function (dbx) {
        dbx.waste.push({ id: DB.uid('w'), itemId: it.id, name: it.name, qty: qty, reason: view.querySelector('#wReason').value,
          cost: Math.round(cost), at: Date.now(), by: (App.session && App.session.name) || '' });
      });
      UI.toast('اتسجل الهالك');
      render(view);
    };

    /* حفظ التكاليف */
    view.querySelector('#cSave').onclick = function () {
      var waste = Math.max(0, Number(view.querySelector('#cWaste').value) || 0);
      var labor = Math.max(0, Number(view.querySelector('#cLabor').value) || 0);
      var util = Math.max(0, Number(view.querySelector('#cUtil').value) || 0);
      var other = Math.max(0, Number(view.querySelector('#cOther').value) || 0);
      var costs = {};
      view.querySelectorAll('.itemCost').forEach(function (inp) { costs[inp.dataset.id] = Math.max(0, Number(inp.value) || 0); });
      DB.update(function (dbx) {
        dbx.settings.costs = { wastePct: waste, laborDaily: labor, utilitiesDaily: util, otherDaily: other };
        dbx.items.forEach(function (it) { if (costs[it.id] !== undefined) it.cost = costs[it.id]; });
      });
      UI.toast('اتحفظت التكاليف');
      render(view);
    };
  }

  global.Owner = { render: render, lock: lock };
})(window);
