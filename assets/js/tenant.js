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
        receiptNote: s.receiptNote, trial: s.trial || null, demo: false
      },
      categories: db.categories, items: db.items, users: db.users,
      orders: db.orders.slice(0, 80).map(compactOrder), seq: db.seq
    };
  }

  function publishState() { if (!isMenu) CLOUD.publishState(snapshot()); }
  function schedulePublish() {
    if (isMenu || applying) return;
    clearTimeout(pubTimer);
    pubTimer = setTimeout(publishState, 1500);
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
        if (snap.orders) {
          var byId = {};
          db.orders.forEach(function (o) { byId[o.id] = o; });
          snap.orders.forEach(function (c) {
            var o = expandOrder(c), cur = byId[o.id];
            if (cur) {
              if (o.status) cur.status = o.status;
              if (o.payment) cur.payment = o.payment;
              if (o.closedAt) cur.closedAt = o.closedAt;
            } else db.orders.push(o);
          });
          db.orders.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
        }
        if (typeof snap.seq === 'number') db.seq = Math.max(Number(db.seq) || 0, snap.seq);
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

  function boot() {
    CLOUD.onState(function (snap) {
      applySnapshot(snap);
      if (snap && snap.ts > lastTs) lastTs = snap.ts;
      flush();                       // وصلتنا نسخة = القناة شغالة
    });
    CLOUD.onEvent(function (e) {
      if (e.k === 'order' && e.order) applyOrderEvent(e.order);
      else if (e.k === 'upd') applyUpd(e);
      else if (e.k === 'hello' && !isMenu) { CLOUD.publishState(snapshot()); }
    });
    CLOUD.connect().then(function () {
      CLOUD.hello(dev);              // لو الكاشير شغال هيرد بنسخة كاملة
      if (DB.get().users.length) setTimeout(flush, 250);   // بيانات محلية موجودة
      setTimeout(flush, 5000);       // لو مفيش نسخة محفوظة على القناة
      if (!isMenu) {
        DB.on(function () { schedulePublish(); });
        setInterval(publishState, 120000);
      }
    }).catch(function (e) {
      console.warn('tenant connect failed', e && e.message);
      flush();
    });
    setTimeout(flush, 8000);         // ما نعلّقش الصفحة لو الشبكة بطيئة
  }

  global.Tenant = {
    enabled: true,
    tenant: T,
    isReady: isReady,
    whenReady: whenReady,
    publishOrder: function (order) { if (order) CLOUD.publishEvent({ k: 'order', order: order, dev: dev }); },
    publishUpd: function (order) {
      if (order) CLOUD.publishEvent({ k: 'upd', id: order.id, status: order.status, payment: order.payment, closedAt: order.closedAt, dev: dev });
    },
    publishState: publishState,
    trial: function () { return (DB.get().settings || {}).trial || null; },
    expired: function () { var t = global.Tenant.trial(); return !!(t && t.expiresAt && Date.now() > t.expiresAt); }
  };

  boot();
})(window);
