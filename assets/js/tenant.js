/* tenant.js — ربط المطعم بقناته الخاصة (وضع التجربة)
   الكاشير/الإدارة: بياخد آخر نسخة من القناة وبيبعت أي تغيير.
   منيو الزبون: بياخد الأصناف والأسعار من النسخة المحفوظة، وبيبعت الطلب كحدث. */
(function (global) {
  if (!global.CLOUD || !CLOUD.enabled) {
    global.Tenant = { enabled: false, isReady: function () { return true; }, whenReady: function (fn) { fn(); }, trial: function () { return null; }, expired: function () { return false; } };
    return;
  }

  var T = CLOUD.tenant;
  var isMenu = /menu\.html$/.test(location.pathname);
  var ready = false, flushed = false, queue = [];
  var applying = false, pubTimer = null, lastTs = 0;
  var dev = localStorage.getItem('pos_dev_' + T);
  if (!dev) { dev = 'd' + Math.random().toString(36).slice(2, 9); localStorage.setItem('pos_dev_' + T, dev); }
  var seen = {};

  function whenReady(fn) { if (ready) { try { fn(); } catch (e) { console.error(e); } } else queue.push(fn); }
  function isReady() { return ready; }
  function flush() {
    if (flushed) return;
    flushed = true; ready = true;
    queue.splice(0).forEach(function (fn) { try { fn(); } catch (e) { console.error(e); } });
  }

  function compactOrder(o) {
    return { i: o.id, n: o.no, t: o.table, s: o.status, tt: o.total, ts: o.createdAt, ch: o.channel,
      pm: o.payment ? o.payment.method : null, c: o.closedAt || null, by: o.cashier || o.createdBy || '' };
  }
  function expandOrder(c) {
    if (!c) return null;
    /* لو الطلب جاي كامل (id + createdAt) نستخدمه زي ما هو، وإلا نفكّه من الصيغة المضغوطة */
    if (c.id && (c.createdAt || c.items)) return c;
    if (!c.i) return null;
    return { id: c.i, no: c.n, table: c.t, status: c.s, total: c.tt, createdAt: c.ts, channel: c.ch,
      payment: c.pm ? { method: c.pm } : null, closedAt: c.c, cashier: c.by, items: [], subtotal: c.tt,
      service: 0, tax: 0, note: '', createdBy: c.ch === 'qr' ? 'menu' : 'cashier' };
  }

  function snapshot() {
    var db = DB.get(), s = db.settings;
    return {
      k: 'state', v: 1, ts: Date.now(), dev: dev,
      settings: {
        name: s.name, tagline: s.tagline, phone: s.phone, address: s.address, currency: s.currency,
        taxRate: s.taxRate, serviceRate: s.serviceRate, logo: s.logo, tables: s.tables,
        receiptNote: s.receiptNote, trial: s.trial || null, demo: false,
        costs: s.costs || null, ownerPin: s.ownerPin || null
      },
      categories: db.categories, items: db.items, users: db.users,
      orders: db.orders.slice(0, 80).map(compactOrder), seq: db.seq,
      /* نسخة المالك والتشغيل: الشفتات، الهالك، حركة المخزون */
      shifts: (db.shifts || []).slice(-300), waste: (db.waste || []).slice(-800),
      stockMoves: (db.stockMoves || []).slice(-800)
    };
  }

  function publishState() {
    if (isMenu) return;
    var doc = snapshot();
    var db = DB.get();
    doc.orders = db.orders.slice(0, 120);   // الطلبات كاملة للجداول العلائقية
    doc.users = db.users || [];
    CLOUD.syncRows(doc);
  }
  function schedulePublish() {
    if (isMenu || applying) return;
    clearTimeout(pubTimer);
    pubTimer = setTimeout(publishState, 1500);
  }

  function unionById(local, incoming, sortKey) {
    if (!incoming || !incoming.length) return local;
    var seen = {};
    (local || []).forEach(function (x) { seen[x.id] = 1; });
    incoming.forEach(function (x) { if (x && x.id && !seen[x.id]) { local.push(x); seen[x.id] = 1; } });
    if (sortKey) local.sort(function (a, b) { return (b[sortKey] || 0) - (a[sortKey] || 0); });
    return local;
  }

  function applyDoc(doc) {
    if (!doc) return false;
    applying = true;
    try {
      DB.update(function (db) {
        if (doc.settings) Object.keys(doc.settings).forEach(function (k) { db.settings[k] = doc.settings[k]; });
        if (doc.categories && doc.categories.length) db.categories = doc.categories;
        if (doc.items) db.items = doc.items;
        if (doc.users && doc.users.length) db.users = doc.users;
        db.orders = (db.orders || []).filter(function (o) { return o && o.id; });
        if (doc.orders) {
          var byId = {};
          db.orders.forEach(function (o) { byId[o.id] = 1; });
          doc.orders.forEach(function (o) { if (o && o.id && !byId[o.id]) { db.orders.push(o); byId[o.id] = 1; } });
          db.orders.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
        }
        if (typeof doc.seq === 'number') db.seq = Math.max(Number(db.seq) || 0, doc.seq);
        db.shifts = unionById(db.shifts || [], doc.shifts, 'openedAt');
        db.waste = unionById(db.waste || [], doc.waste, 'at');
        db.stockMoves = unionById(db.stockMoves || [], doc.stockMoves, 'at');
      });
    } finally { applying = false; }
    return true;
  }

  function applySnapshot(snap) {
    if (!snap || snap.k !== 'state' || !snap.settings) return false;
    if (snap.dev === dev) return false;
    if (snap.ts <= lastTs) return false;
    lastTs = snap.ts;
    applying = true;
    try {
      DB.update(function (db) {
        Object.keys(snap.settings).forEach(function (k) { db.settings[k] = snap.settings[k]; });
        if (snap.categories) db.categories = snap.categories;
        if (snap.items) db.items = snap.items;
        if (snap.users && snap.users.length) db.users = snap.users;
        db.orders = (db.orders || []).filter(function (o) { return o && o.id; });
        if (snap.orders) {
          var byId = {};
          db.orders.forEach(function (o) { byId[o.id] = o; });
          snap.orders.forEach(function (c) {
            var o = expandOrder(c);
            if (!o || !o.id) return;
            var cur = byId[o.id];
            if (cur) {
              if (o.status) cur.status = o.status;
              if (o.payment) cur.payment = o.payment;
              if (o.closedAt) cur.closedAt = o.closedAt;
            } else db.orders.push(o);
          });
          db.orders.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
        }
        if (typeof snap.seq === 'number') db.seq = Math.max(Number(db.seq) || 0, snap.seq);
        db.shifts = unionById(db.shifts || [], snap.shifts, 'openedAt');
        db.waste = unionById(db.waste || [], snap.waste, 'at');
        db.stockMoves = unionById(db.stockMoves || [], snap.stockMoves, 'at');
      });
    } finally { applying = false; }
    return true;
  }

  function applyOrderEvent(o) {
    if (!o || !o.id || seen[o.id]) return;
    seen[o.id] = 1;
    var db = DB.get();
    if (db.orders.some(function (x) { return x.id === o.id; })) return;
    applying = true;
    try {
      DB.update(function (d) {
        d.orders.unshift(o);
        (o.items || []).forEach(function (line) {
          var it = DB.itemById(d, line.id);
          if (it) it.stock = Math.max(0, Number(it.stock) - Number(line.qty || 0));
        });
        d.seq = Math.max(Number(d.seq) || 0, Number(o.no) || 0);
      });
    } finally { applying = false; }
    setTimeout(publishState, 500);
  }

  function applyUpd(u) {
    if (!u || !u.id) return;
    applying = true;
    try {
      DB.update(function (d) {
        d.orders.forEach(function (o) {
          if (o.id === u.id) {
            o.status = u.status || o.status;
            o.payment = u.payment || o.payment;
            o.closedAt = u.closedAt || o.closedAt;
          }
        });
      });
    } finally { applying = false; }
  }


  /* ---------- واجهة التجربة: تحذير قبل النهاية وحظر بعدها ---------- */
  var WA = 'https://wa.me/201212528029?text=' + encodeURIComponent('عايز أكمّل اشتراك كاشير');
  function injectStyle() {
    if (document.getElementById('trialCss')) return;
    var st = document.createElement('style');
    st.id = 'trialCss';
    st.textContent =
      '.trial-bar{position:fixed;inset-inline:0;bottom:0;z-index:9000;background:#B4453C;color:#fff;' +
      'font:600 13px/1.5 system-ui,-apple-system,sans-serif;padding:9px 14px;text-align:center;box-shadow:0 -4px 14px rgba(0,0,0,.12)}' +
      '.trial-bar a{color:#fff;text-decoration:underline;font-weight:800}' +
      'body.has-trial-bar{padding-bottom:44px}body.has-trial-bar .cartbar{bottom:44px}' +
      '.trial-bar.soft{background:#B26A00}' +
      '.trial-lock{position:fixed;inset:0;z-index:99999;background:#FAF7F2;display:grid;place-items:center;padding:24px;text-align:center}' +
      '.trial-lock .box{max-width:420px;background:#fff;border:1px solid #E2D8CB;border-radius:18px;padding:26px 22px;' +
      'box-shadow:0 20px 50px rgba(29,26,22,.12);font-family:system-ui,-apple-system,sans-serif}' +
      '.trial-lock h2{font-size:19px;margin:0 0 8px;color:#1D1A16}.trial-lock p{font-size:14px;color:#4A443D;line-height:1.8;margin:0 0 18px}' +
      '.trial-lock .b{display:inline-block;background:#1F5E52;color:#fff;text-decoration:none;font-weight:700;' +
      'padding:12px 22px;border-radius:12px;font-size:15px}';
    document.head.appendChild(st);
  }

  function hoursLeft(ms) {
    var h = Math.ceil(ms / 3600000);
    if (h >= 24) { var d = Math.ceil(h / 24); return d === 1 ? 'يوم' : (d === 2 ? 'يومين' : d + ' أيام'); }
    if (h <= 1) return 'ساعة';
    if (h === 2) return 'ساعتين';
    return h + ' ساعات';
  }

  function trialUI() {
    var t = (DB.get().settings || {}).trial;
    if (!t || !t.expiresAt) return;
    var left = t.expiresAt - Date.now();
    if (left <= 0) return lock(t);
    if (left < 3 * 24 * 3600 * 1000) {
      injectStyle();
      var bar = document.getElementById('trialBar');
      if (!bar) {
        bar = document.createElement('div');
        bar.id = 'trialBar'; bar.className = 'trial-bar';
        document.body.appendChild(bar);
        document.body.classList.add('has-trial-bar');
      }
      var urgent = left < 24 * 3600 * 1000;
      bar.className = 'trial-bar' + (urgent ? '' : ' soft');
      bar.innerHTML = (urgent ? 'تجربتك بتنتهي بعد ' : 'باقي ') + hoursLeft(left) +
        (urgent ? ' — ' : ' على التجربة — ') +
        '<a href="' + WA + '" target="_blank" rel="noopener">كلّمنا عشان تكمّل</a>';
    }
  }

  function lock(t) {
    injectStyle();
    if (document.getElementById('trialLock')) return;
    var d = document.createElement('div');
    d.id = 'trialLock'; d.className = 'trial-lock';
    d.innerHTML = '<div class="box"><h2>انتهت فترة التجربة</h2>' +
      '<p>التجربة المجانية خلصت. بيانات مطعمك لسه محفوظة — كلّمنا على واتساب ونفعّلك في نفس اليوم.</p>' +
      '<a class="b" href="' + WA + '" target="_blank" rel="noopener">فعّل الاشتراك على واتساب</a></div>';
    document.body.appendChild(d);
  }

  function boot() {
    CLOUD.onState(function (snap) {
      applySnapshot(snap);
      trialUI();
      if (snap && snap.ts > lastTs) lastTs = snap.ts;
      flush();                       // وصلتنا نسخة = القناة شغالة
    });
    CLOUD.onEvent(function (e) {
      if (e.k === 'order' && e.order) applyOrderEvent(e.order);
      else if (e.k === 'upd') applyUpd(e);
      else if (e.k === 'hello' && !isMenu) { CLOUD.publishState(snapshot()); }
    });
    CLOUD.connect().then(function () {
      return CLOUD.loadRows().then(function (doc) {
        if (doc) { applyDoc(doc); flush(); }
        var lastOrder = 0;
        DB.get().orders.forEach(function (o) { lastOrder = Math.max(lastOrder, o.createdAt || 0); });
        if (CLOUD.realtime) {
          CLOUD.realtime(function () { pullNow(); });
        }
        function pullNow() {
          if (document.hidden) return;
          CLOUD.pullNewOrders(lastOrder + 1).then(function (list) {
            if (!list || !list.length) return;
            list.forEach(function (o) {
              lastOrder = Math.max(lastOrder, o.createdAt || 0);
              if (!DB.get().orders.some(function (x) { return x.id === o.id; })) applyOrderEvent(o);
            });
          });
        }
        setInterval(pullNow, 8000);   // شبكة أمان لو التنبيه اللحظي ماجاش
      });
    }).then(function () {
      CLOUD.hello(dev);              // لو الكاشير شغال هيرد بنسخة كاملة
      if (DB.get().users.length) setTimeout(flush, 250);   // بيانات محلية موجودة
      setTimeout(flush, 5000);       // لو مفيش نسخة محفوظة على القناة
      DB.on(function () { trialUI(); });
      if (!isMenu) {
        DB.on(function () { schedulePublish(); });
        setInterval(publishState, 120000);
      }
    }).catch(function (e) {
      console.warn('tenant connect failed', e && e.message);
      flush();
    });
    setTimeout(flush, 8000);         // ما نعلّقش الصفحة لو الشبكة بطيئة
    setTimeout(trialUI, 2000);
    setInterval(trialUI, 60000);
  }

  global.Tenant = {
    enabled: true,
    tenant: T,
    isReady: isReady,
    whenReady: whenReady,
    publishOrder: function (order) {
      if (!order) return;
      CLOUD.insertOrder(order).then(function () {
        if (CLOUD.signal) CLOUD.signal({ id: order.id, t: Date.now() });
      });
    },
    publishUpd: function (order) {
      if (order) CLOUD.publishEvent({ k: 'upd', id: order.id, status: order.status, payment: order.payment, closedAt: order.closedAt, dev: dev });
    },
    publishState: publishState,
    uploadImage: function (blob) {
      var name = T + '/' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) + '.jpg';
      return fetch(CLOUD.SB_URL + '/storage/v1/object/media/' + name, {
        method: 'POST',
        headers: {
          'apikey': CLOUD.SB_KEY, 'Authorization': 'Bearer ' + CLOUD.SB_KEY,
          'x-tenant-token': T, 'Content-Type': blob.type || 'image/jpeg', 'x-upsert': 'true'
        },
        body: blob
      }).then(function (r) {
        if (!r.ok) throw new Error('upload failed ' + r.status);
        return CLOUD.SB_URL + '/storage/v1/object/public/media/' + name;
      });
    },
    trial: function () { return (DB.get().settings || {}).trial || null; },
    expired: function () { var t = global.Tenant.trial(); return !!(t && t.expiresAt && Date.now() > t.expiresAt); }
  };

  boot();
})(window);
