/* store.js — طبقة البيانات المشتركة (localStorage) */
(function (global) {
  var KEY = 'cashier_db_v1';

  var SEED = {
    settings: {
      name: 'مطعم النخيل',
      tagline: 'مشويات ومأكولات شرقية',
      phone: '0100 123 4567',
      address: 'شارع الهرم، الجيزة',
      tables: 8,
      taxRate: 0,
      currency: 'ج.م'
    },
    categories: [
      { id: 'sand', name: 'ساندوتشات' },
      { id: 'main', name: 'أطباق رئيسية' },
      { id: 'side', name: 'مقبلات' },
      { id: 'drink', name: 'مشروبات' },
      { id: 'dessert', name: 'حلويات' }
    ],
    items: [
      { id: 'it1', cat: 'sand', name: 'شاورما فراخ', desc: 'شاورما مشوية مع صوص الثوم والمخلل', price: 75, stock: 24, img: 'assets/img/shawarma.jpg', active: true },
      { id: 'it2', cat: 'sand', name: 'برجر لحم', desc: 'لحم بقري مشوي، جبنة شيدر وصوص خاص', price: 95, stock: 18, img: 'assets/img/burger.jpg', active: true },
      { id: 'it3', cat: 'sand', name: 'حواوشي بلدي', desc: 'لحم مفروم متبل في عجينة طازة', price: 65, stock: 15, img: 'assets/img/hawawshi.jpg', active: true },
      { id: 'it4', cat: 'main', name: 'بيتزا مارجريتا', desc: 'عجينة إيطالية، موتزاريلا وريحان طازة', price: 110, stock: 12, img: 'assets/img/pizza.jpg', active: true },
      { id: 'it5', cat: 'main', name: 'مكرونة بشاميل', desc: 'مكرونة باللحمة المفرومة والبشاميل', price: 85, stock: 20, img: 'assets/img/pasta.jpg', active: true },
      { id: 'it6', cat: 'main', name: 'فراخ مشوية', desc: 'نصف فرخة متبلة مع خضار سوتيه', price: 130, stock: 10, img: 'assets/img/chicken.jpg', active: true },
      { id: 'it7', cat: 'main', name: 'مشويات مشكلة', desc: 'تشكيلة كباب وكفتة وريش مع أرز', price: 160, stock: 8, img: 'assets/img/grill.jpg', active: true },
      { id: 'it8', cat: 'side', name: 'بطاطس مقلية', desc: 'بطاطس كرسبي بالتوابل', price: 35, stock: 40, img: 'assets/img/fries.jpg', active: true },
      { id: 'it9', cat: 'side', name: 'سلطة خضراء', desc: 'خضار طازة مع صوص الزيتون', price: 45, stock: 25, img: 'assets/img/salad.jpg', active: true },
      { id: 'it10', cat: 'drink', name: 'قهوة لاتيه', desc: 'إسبريسو مع حليب مبخر', price: 40, stock: 30, img: 'assets/img/latte.jpg', active: true },
      { id: 'it11', cat: 'drink', name: 'عصير مانجو', desc: 'مانجو طازة بدون سكر مضاف', price: 35, stock: 22, img: 'assets/img/mango.jpg', active: true },
      { id: 'it12', cat: 'dessert', name: 'تشيز كيك', desc: 'تشيز كيك بكريمة الجبن والتوت', price: 55, stock: 9, img: 'assets/img/cheesecake.jpg', active: true },
      { id: 'it13', cat: 'dessert', name: 'بسبوسة', desc: 'بسبوسة بالسمن البلدي واللوز', price: 30, stock: 14, img: 'assets/img/basbousa.jpg', active: true }
    ],
    orders: [],
    seq: 0
  };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function read() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return clone(SEED);
      var db = JSON.parse(raw);
      if (!db || !db.items) return clone(SEED);
      return db;
    } catch (e) { return clone(SEED); }
  }

  var listeners = [];
  function emit() { listeners.forEach(function (fn) { try { fn(read()); } catch (e) { console.error(e); } }); }

  function write(db) {
    localStorage.setItem(KEY, JSON.stringify(db));
    emit();
  }

  global.addEventListener('storage', function (e) {
    if (e.key === KEY) emit();
  });

  var DB = {
    KEY: KEY,
    seed: function () { return clone(SEED); },
    get: read,
    save: write,
    update: function (fn) {
      var db = read();
      var out = fn(db);
      write(db);
      return out;
    },
    reset: function () { localStorage.removeItem(KEY); emit(); },
    on: function (fn) { listeners.push(fn); },
    orderNo: function (n) { return '#' + String(n).padStart(3, '0'); },
    money: function (n) {
      var v = Math.round(Number(n) || 0);
      return v.toLocaleString('en-US');
    },
    currency: function () { return read().settings.currency || 'ج.م'; },
    price: function (n) { return DB.money(n) + ' ' + DB.currency(); },
    todayKey: function (ts) {
      var d = ts ? new Date(ts) : new Date();
      return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
    },
    isToday: function (ts) { return DB.todayKey(ts) === DB.todayKey(); },
    time: function (ts) {
      var d = new Date(ts);
      var h = d.getHours(), m = d.getMinutes();
      var ap = h >= 12 ? 'م' : 'ص';
      var hh = h % 12; if (hh === 0) hh = 12;
      return hh + ':' + (m < 10 ? '0' + m : m) + ' ' + ap;
    },
    available: function (db, item) { return item.active !== false && Number(item.stock) > 0; },
    itemById: function (db, id) {
      for (var i = 0; i < db.items.length; i++) if (db.items[i].id === id) return db.items[i];
      return null;
    },
    nextOrderNo: function (db) {
      db.seq = (Number(db.seq) || 0) + 1;
      return db.seq;
    },
    /* إنشاء طلب جديد: يخصم المخزون فورًا */
    placeOrder: function (payload) {
      return DB.update(function (db) {
        var order = {
          id: 'o' + Date.now() + Math.floor(Math.random() * 999),
          no: DB.nextOrderNo(db),
          table: payload.table,
          note: payload.note || '',
          items: payload.items.map(function (l) { return { id: l.id, name: l.name, price: l.price, qty: l.qty }; }),
          total: payload.items.reduce(function (s, l) { return s + l.price * l.qty; }, 0),
          status: 'new',
          createdAt: Date.now(),
          closedAt: null
        };
        db.orders.unshift(order);
        order.items.forEach(function (line) {
          var it = DB.itemById(db, line.id);
          if (it) it.stock = Math.max(0, Number(it.stock) - line.qty);
        });
        return order;
      });
    },
    setStatus: function (orderId, status) {
      return DB.update(function (db) {
        db.orders.forEach(function (o) {
          if (o.id === orderId) {
            o.status = status;
            if (status === 'closed') o.closedAt = Date.now();
          }
        });
      });
    },
    /* إرجاع المخزون لو الطلب اتلغى */
    cancelOrder: function (orderId) {
      return DB.update(function (db) {
        db.orders.forEach(function (o) {
          if (o.id === orderId && o.status !== 'cancelled' && o.status !== 'closed') {
            o.items.forEach(function (line) {
              var it = DB.itemById(db, line.id);
              if (it) it.stock = Number(it.stock) + line.qty;
            });
            o.status = 'cancelled';
            o.closedAt = Date.now();
          }
        });
      });
    }
  };

  global.DB = DB;
})(window);
