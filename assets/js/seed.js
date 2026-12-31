/* seed.js — بيانات تجريبية كاملة */
(function (global) {
  function rnd(a, b) { return Math.floor(Math.random() * (b - a + 1)) + a; }
  function pick(a) { return a[rnd(0, a.length - 1)]; }

  var DEMO = {
    settings: {
      name: 'مطعم النخيل', tagline: 'مشويات ومأكولات شرقية', phone: '0100 123 4567',
      address: 'شارع الهرم، الجيزة', currency: 'ج.م', taxRate: 0, serviceRate: 0,
      logo: null, tables: 8, receiptNote: 'شكرًا لزيارتكم، نتمنى نشوفكم تاني',
      demo: true, sync: { enabled: false, channel: '' }, installedAt: Date.now()
    },
    users: [
      { name: 'عبد الجواد', username: 'admin', role: 'owner', password: 'demo1234' },
      { name: 'محمود (مدير)', username: 'manager', role: 'manager', password: 'demo1234' },
      { name: 'سارة (كاشير)', username: 'cashier', role: 'cashier', password: 'demo1234' }
    ]
  };

  function buildOrders(db) {
    var orders = [], seq = 0;
    var now = new Date();
    for (var d = 29; d >= 0; d--) {
      var day = new Date(now.getTime() - d * 86400000);
      var count = d === 0 ? rnd(6, 12) : rnd(9, 22);
      var nowMs = Date.now();
      var startToday = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 8, 0, 0).getTime();
      for (var i = 0; i < count; i++) {
        var ts;
        if (d === 0) {
          var from = startToday;
          var to = nowMs - 600000;
          if (to <= from) continue;
          /* توزيع متساوي على ساعات اليوم لحد دلوقتي */
          ts = from + Math.round((i + 0.5) / count * (to - from));
        } else {
          ts = new Date(day.getFullYear(), day.getMonth(), day.getDate(), rnd(11, 22), rnd(0, 59), 0).getTime();
          if (ts > nowMs) continue;
        }
        var lines = [], n = rnd(1, 4), used = {};
        for (var k = 0; k < n; k++) {
          var it = pick(db.items);
          if (used[it.id]) continue;
          used[it.id] = 1;
          lines.push({ id: it.id, name: it.name, price: it.price, qty: rnd(1, 2), note: '' });
        }
        if (!lines.length) continue;
        var subtotal = lines.reduce(function (s, l) { return s + l.price * l.qty; }, 0);
        seq++;
        orders.push({
          id: 'seed' + seq + '_' + d, no: seq, table: rnd(1, 8), note: '',
          items: lines, subtotal: subtotal, service: 0, tax: 0, total: subtotal,
          status: 'closed', payment: Math.random() < 0.55 ? 'cash' : 'visa',
          createdAt: ts, closedAt: Math.min(ts + rnd(20, 50) * 60000, Date.now() - 30000),
          createdBy: Math.random() < 0.6 ? 'menu' : 'cashier',
          channel: Math.random() < 0.6 ? 'qr' : 'counter',
          cashier: pick(['سارة (كاشير)', 'محمود (مدير)'])
        });
      }
    }
    /* طلبات مفتوحة وجديدة النهاردة */
    var t = Date.now();
    [[2, 'new', 5], [5, 'open', 25]].forEach(function (x, i) {
      var lines = db.items.slice(i, i + 2).map(function (it) { return { id: it.id, name: it.name, price: it.price, qty: 1, note: '' }; });
      var sub = lines.reduce(function (s, l) { return s + l.price * l.qty; }, 0);
      seq++;
      orders.push({
        id: 'live' + seq, no: seq, table: x[0], note: i ? 'بدون بصل' : '',
        items: lines, subtotal: sub, service: 0, tax: 0, total: sub, status: x[1], payment: null,
        createdAt: t - x[2] * 60000, closedAt: null, createdBy: 'menu', channel: 'qr', cashier: null
      });
    });
    return orders.sort(function (a, b) { return b.createdAt - a.createdAt; });
  }

  var Seed = {
    demoCredentials: { owner: { u: 'admin', p: 'demo1234' }, cashier: { u: 'cashier', p: 'demo1234' } },
    installDemo: function () {
      var db = DB.get();
      db.settings = JSON.parse(JSON.stringify(DEMO.settings));
      db.categories = DB.seedCats();
      db.items = DB.seedItems().map(function (it) { it.active = true; return it; });
      db.orders = [];
      db.seq = 0;
      db.users = [];
      DB.save(db);
      var orders = buildOrders(DB.get());
      DB.update(function (d) { d.orders = orders; d.seq = orders.length; });
      return DEMO.users.reduce(function (p, u) {
        return p.then(function () { return Auth.createUser(u); });
      }, Promise.resolve());
    },
    /* مطعم جديد من الصفر */
    installFresh: function (settings, admin, withDemoMenu) {
      var db = DB.get();
      db.settings = Object.assign({}, DEMO.settings, settings, { demo: false, installedAt: Date.now() });
      db.users = []; db.orders = []; db.seq = 0;
      db.categories = withDemoMenu ? DB.seedCats() : [{ id: 'main', name: 'أطباق رئيسية' }];
      db.items = withDemoMenu ? DB.seedItems().map(function (it) { it.active = true; return it; }) : [];
      DB.save(db);
      return Auth.createUser(admin);
    }
  };

  global.Seed = Seed;
})(window);
