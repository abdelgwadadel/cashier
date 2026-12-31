/* store.js v2 — طبقة البيانات + الإعدادات + المستخدمين (localStorage) */
(function (global) {
  var TENANT = (function () { try { var t = new URLSearchParams(location.search).get('t') || ''; return /^[a-z0-9][a-z0-9-]{6,40}$/.test(t) ? t : ''; } catch (e) { return ''; } })();
  var KEY = 'pos_v2' + (TENANT ? '_' + TENANT : '');

  var SEED_CATS = [
    { id: 'sand', name: 'ساندوتشات' },
    { id: 'main', name: 'أطباق رئيسية' },
    { id: 'side', name: 'مقبلات' },
    { id: 'drink', name: 'مشروبات' },
    { id: 'dessert', name: 'حلويات' }
  ];
  var SEED_ITEMS = [
    { id: 'it1', cat: 'sand', name: 'شاورما فراخ', desc: 'شاورما مشوية مع صوص الثوم والمخلل', price: 75, stock: 24, img: 'assets/img/shawarma.jpg' },
    { id: 'it2', cat: 'sand', name: 'برجر لحم', desc: 'لحم بقري مشوي، جبنة شيدر وصوص خاص', price: 95, stock: 18, img: 'assets/img/burger.jpg' },
    { id: 'it3', cat: 'sand', name: 'حواوشي بلدي', desc: 'لحم مفروم متبل في عجينة طازة', price: 65, stock: 15, img: 'assets/img/hawawshi.jpg' },
    { id: 'it4', cat: 'main', name: 'بيتزا مارجريتا', desc: 'عجينة إيطالية، موتزاريلا وريحان طازة', price: 110, stock: 12, img: 'assets/img/pizza.jpg' },
    { id: 'it5', cat: 'main', name: 'مكرونة بشاميل', desc: 'مكرونة باللحمة المفرومة والبشاميل', price: 85, stock: 20, img: 'assets/img/pasta.jpg' },
    { id: 'it6', cat: 'main', name: 'فراخ مشوية', desc: 'نصف فرخة متبلة مع خضار سوتيه', price: 130, stock: 10, img: 'assets/img/chicken.jpg' },
    { id: 'it7', cat: 'main', name: 'مشويات مشكلة', desc: 'تشكيلة كباب وكفتة وريش مع أرز', price: 160, stock: 8, img: 'assets/img/grill.jpg' },
    { id: 'it8', cat: 'side', name: 'بطاطس مقلية', desc: 'بطاطس كرسبي بالتوابل', price: 35, stock: 40, img: 'assets/img/fries.jpg' },
    { id: 'it9', cat: 'side', name: 'سلطة خضراء', desc: 'خضار طازة مع صوص الزيتون', price: 45, stock: 25, img: 'assets/img/salad.jpg' },
    { id: 'it10', cat: 'drink', name: 'قهوة لاتيه', desc: 'إسبريسو مع حليب مبخر', price: 40, stock: 30, img: 'assets/img/latte.jpg' },
    { id: 'it11', cat: 'drink', name: 'عصير مانجو', desc: 'مانجو طازة بدون سكر مضاف', price: 35, stock: 22, img: 'assets/img/mango.jpg' },
    { id: 'it12', cat: 'dessert', name: 'تشيز كيك', desc: 'تشيز كيك بكريمة الجبن والتوت', price: 55, stock: 9, img: 'assets/img/cheesecake.jpg' },
    { id: 'it13', cat: 'dessert', name: 'بسبوسة', desc: 'بسبوسة بالسمن البلدي واللوز', price: 30, stock: 14, img: 'assets/img/basbousa.jpg' }
  ];

  function uid(p) { return (p || 'x') + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  function blank() {
    return {
      v: 2,
      settings: {
        name: 'مطعم النخيل', tagline: 'مشويات ومأكولات شرقية',
        phone: '0100 123 4567', address: 'شارع الهرم، الجيزة',
        currency: 'ج.م', taxRate: 0, serviceRate: 0,
        logo: null, tables: 8, receiptNote: 'شكرًا لزيارتكم، نتمنى نشوفكم تاني',
        demo: false, sync: { enabled: false, channel: '' },
        costs: { wastePct: 5, laborDaily: 0, utilitiesDaily: 0, otherDaily: 0 },
        ownerPin: null,
        installedAt: Date.now()
      },
      shifts: [], waste: [], stockMoves: [],
      users: [],
      categories: [], items: [], orders: [], seq: 0,
      meta: { lastBackupAt: null }
    };
  }

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function read() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return blank();
      var db = JSON.parse(raw);
      if (!db || db.v !== 2) return blank();
      db.users = db.users || []; db.orders = db.orders || [];
      db.shifts = db.shifts || []; db.waste = db.waste || []; db.stockMoves = db.stockMoves || [];
      db.settings.costs = db.settings.costs || { wastePct: 5, laborDaily: 0, utilitiesDaily: 0, otherDaily: 0 };
      db.items = db.items || []; db.categories = db.categories || [];
      return db;
    } catch (e) { return blank(); }
  }

  var listeners = [];
  function emit(db) { listeners.forEach(function (fn) { try { fn(db); } catch (e) { console.error(e); } }); }

  function write(db) {
    localStorage.setItem(KEY, JSON.stringify(db));
    emit(db);
  }

  global.addEventListener('storage', function (e) { if (e.key === KEY) emit(read()); });

  var DB = {
    KEY: KEY,
    seedCats: function () { return clone(SEED_CATS); },
    seedItems: function () { return clone(SEED_ITEMS); },
    get: read,
    save: write,
    update: function (fn) { var db = read(); var out = fn(db); write(db); return out; },
    reset: function (hard) { if (hard) localStorage.removeItem(KEY); emit(read()); },
    on: function (fn) { listeners.push(fn); },
    uid: uid,
    installed: function () { var db = read(); return db.users && db.users.length > 0; },

    /* ---------- إعدادات ---------- */
    settings: function () { return read().settings; },
    saveSettings: function (patch) {
      return DB.update(function (db) {
        Object.keys(patch).forEach(function (k) { db.settings[k] = patch[k]; });
      });
    },

    /* ---------- مستخدمين ---------- */
    users: function () { return read().users; },
    userByName: function (u) {
      var db = read();
      for (var i = 0; i < db.users.length; i++) if (db.users[i].username.toLowerCase() === String(u).toLowerCase()) return db.users[i];
      return null;
    },
    userById: function (id) {
      var db = read();
      for (var i = 0; i < db.users.length; i++) if (db.users[i].id === id) return db.users[i];
      return null;
    },
    addUser: function (u) {
      return DB.update(function (db) { db.users.push(u); return u; });
    },
    updateUser: function (id, patch) {
      return DB.update(function (db) {
        db.users.forEach(function (x) { if (x.id === id) Object.keys(patch).forEach(function (k) { x[k] = patch[k]; }); });
      });
    },
    removeUser: function (id) {
      return DB.update(function (db) { db.users = db.users.filter(function (x) { return x.id !== id; }); });
    },

    /* ---------- أقسام وأصناف ---------- */
    addCategory: function (name) {
      return DB.update(function (db) { db.categories.push({ id: uid('c'), name: name }); });
    },
    removeCategory: function (id) {
      return DB.update(function (db) {
        db.categories = db.categories.filter(function (c) { return c.id !== id; });
        db.items.forEach(function (it) { if (it.cat === id) it.cat = ''; });
      });
    },
    itemById: function (db, id) {
      for (var i = 0; i < db.items.length; i++) if (db.items[i].id === id) return db.items[i];
      return null;
    },
    saveItem: function (item) {
      return DB.update(function (db) {
        if (item.id) {
          var cur = DB.itemById(db, item.id);
          if (cur) Object.keys(item).forEach(function (k) { cur[k] = item[k]; });
        } else {
          item.id = uid('it'); db.items.push(item);
        }
      });
    },
    removeItem: function (id) {
      return DB.update(function (db) { db.items = db.items.filter(function (i) { return i.id !== id; }); });
    },
    available: function (item) { return item.active !== false && Number(item.stock) > 0; },

    /* ---------- طلبات ---------- */
    orderNo: function (n) { return '#' + String(n).padStart(3, '0'); },
    placeOrder: function (p) {
      return DB.update(function (db) {
        db.seq = (Number(db.seq) || 0) + 1;
        var items = p.items.map(function (l) { return { id: l.id, name: l.name, price: l.price, qty: l.qty, note: l.note || '' }; });
        var subtotal = items.reduce(function (s, l) { return s + l.price * l.qty; }, 0);
        var service = Math.round(subtotal * (Number(db.settings.serviceRate) || 0) / 100);
        var tax = Math.round((subtotal + service) * (Number(db.settings.taxRate) || 0) / 100);
        var order = {
          id: uid('o'), no: db.seq, table: p.table, note: p.note || '', items: items,
          subtotal: subtotal, service: service, tax: tax, total: subtotal + service + tax,
          status: 'new', payment: null, createdAt: Date.now(), closedAt: null,
          createdBy: p.by || 'menu', cashier: null, channel: p.channel || 'qr'
        };
        db.orders.unshift(order);
        items.forEach(function (line) {
          var it = DB.itemById(db, line.id);
          if (it) it.stock = Math.max(0, Number(it.stock) - line.qty);
        });
        return order;
      });
    },
    updateOrderItems: function (orderId, items) {
      return DB.update(function (db) {
        var o = db.orders.filter(function (x) { return x.id === orderId; })[0];
        if (!o) return;
        /* رجّع القديم واخصم الجديد */
        o.items.forEach(function (l) { var it = DB.itemById(db, l.id); if (it) it.stock = Number(it.stock) + l.qty; });
        o.items = items.map(function (l) { return { id: l.id, name: l.name, price: l.price, qty: l.qty, note: l.note || '' }; });
        o.items.forEach(function (l) { var it = DB.itemById(db, l.id); if (it) it.stock = Math.max(0, Number(it.stock) - l.qty); });
        var subtotal = o.items.reduce(function (s, l) { return s + l.price * l.qty; }, 0);
        o.subtotal = subtotal;
        o.service = Math.round(subtotal * (Number(db.settings.serviceRate) || 0) / 100);
        o.tax = Math.round((subtotal + o.service) * (Number(db.settings.taxRate) || 0) / 100);
        o.total = subtotal + o.service + o.tax;
      });
    },
    setStatus: function (id, status, extra) {
      return DB.update(function (db) {
        db.orders.forEach(function (o) {
          if (o.id !== id) return;
          o.status = status;
          if (status === 'closed') o.closedAt = Date.now();
          if (extra) Object.keys(extra).forEach(function (k) { o[k] = extra[k]; });
        });
      });
    },
    cancelOrder: function (id) {
      return DB.update(function (db) {
        db.orders.forEach(function (o) {
          if (o.id === id && (o.status === 'new' || o.status === 'open')) {
            o.items.forEach(function (l) { var it = DB.itemById(db, l.id); if (it) it.stock = Number(it.stock) + l.qty; });
            o.status = 'cancelled'; o.closedAt = Date.now();
          }
        });
      });
    },

    /* ---------- أدوات ---------- */
    money: function (n) { var v = Math.round(Number(n) || 0); if (v === 0) v = 0; return v.toLocaleString('en-US'); },
    currency: function () { return read().settings.currency || 'ج.م'; },
    price: function (n) { return DB.money(n) + ' ' + DB.currency(); },
    todayKey: function (ts) {
      var d = ts ? new Date(ts) : new Date();
      return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
    },
    isToday: function (ts) { return DB.todayKey(ts) === DB.todayKey(); },
    time: function (ts) {
      var d = new Date(ts), h = d.getHours(), m = d.getMinutes();
      var ap = h >= 12 ? 'م' : 'ص'; var hh = h % 12 || 12;
      return hh + ':' + (m < 10 ? '0' + m : m) + ' ' + ap;
    },
    dateStr: function (ts) {
      var d = new Date(ts);
      return d.getDate() + '/' + (d.getMonth() + 1) + '/' + d.getFullYear();
    },
    stats: function (from, to) {
      var db = read();
      var closed = db.orders.filter(function (o) {
        return o.status === 'closed' && o.closedAt >= from && o.closedAt <= to;
      });
      var sales = closed.reduce(function (s, o) { return s + o.total; }, 0);
      var cash = closed.filter(function (o) { return o.payment === 'cash'; }).reduce(function (s, o) { return s + o.total; }, 0);
      var visa = closed.filter(function (o) { return o.payment === 'visa'; }).reduce(function (s, o) { return s + o.total; }, 0);
      var sold = {};
      closed.forEach(function (o) { o.items.forEach(function (l) { sold[l.name] = (sold[l.name] || 0) + l.qty; }); });
      var top = Object.keys(sold).map(function (n) { return { name: n, qty: sold[n] }; }).sort(function (a, b) { return b.qty - a.qty; });
      return {
        count: closed.length, sales: sales, cash: cash, visa: visa,
        avg: closed.length ? Math.round(sales / closed.length) : 0,
        top: top, orders: closed
      };
    },
    storageSize: function () {
      var raw = localStorage.getItem(KEY) || '';
      return raw.length * 2;
    }
  };

  global.DB = DB;
})(window);
