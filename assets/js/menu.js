(function () {
  var params = new URLSearchParams(location.search);
  var table = params.get('table') || '1';
  var cartKey = 'cart_table_' + table;
  var cart = loadCart();
  var activeCat = 'all';
  var query = '';

  var $ = function (id) { return document.getElementById(id); };

  function loadCart() {
    try { return JSON.parse(localStorage.getItem(cartKey)) || []; } catch (e) { return []; }
  }
  function saveCart() { localStorage.setItem(cartKey, JSON.stringify(cart)); }

  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(t._t); t._t = setTimeout(function () { t.classList.remove('show'); }, 1800);
  }

  function renderHead(db) {
    $('brandName').textContent = db.settings.name;
    $('brandSub').textContent = db.settings.tagline;
    if (db.settings.logo) $('brandMark').innerHTML = '<img src="' + db.settings.logo + '" alt="">';
    else $('brandMark').textContent = db.settings.name.replace(/^مطعم\s*/, '').replace(/^ال/, '').charAt(0) || 'م';
    $('tableNo').textContent = table;
    document.title = db.settings.name + ' — المنيو';
    var chips = ['<button class="chip' + (activeCat === 'all' ? ' on' : '') + '" data-cat="all">الكل</button>'];
    db.categories.forEach(function (c) {
      chips.push('<button class="chip' + (activeCat === c.id ? ' on' : '') + '" data-cat="' + c.id + '">' + c.name + '</button>');
    });
    $('chips').innerHTML = chips.join('');
  }

  function renderMenu(db) {
    var body = $('menuBody');
    var q = query.trim();
    if (!db.items.length) {
      db = JSON.parse(JSON.stringify(db));
      db.items = DB.seedItems(); db.categories = DB.seedCats();
    }
    var groups = db.categories.filter(function (c) { return activeCat === 'all' || c.id === activeCat; });
    var html = '';
    var shown = 0;
    groups.forEach(function (c) {
      var items = db.items.filter(function (it) {
        if (it.cat !== c.id) return false;
        if (!DB.available(it)) return false;
        if (q && (it.name + ' ' + (it.desc || '')).indexOf(q) === -1) return false;
        return true;
      });
      if (!items.length) return;
      shown += items.length;
      html += '<div class="sec-title"><h2>' + c.name + '</h2><span>' + items.length + ' صنف</span></div><div class="items">';
      items.forEach(function (it) {
        var qty = qtyOf(it.id);
        var ctl = qty > 0
          ? '<div class="qty"><button data-dec="' + it.id + '" aria-label="تقليل">−</button><b>' + qty + '</b><button data-inc="' + it.id + '" aria-label="زيادة">+</button></div>'
          : '<button class="btn-add" data-inc="' + it.id + '" aria-label="أضف">+</button>';
        var lowTag = Number(it.stock) <= 3 ? ' <span class="badge badge-warn" style="height:20px;font-size:10.5px">آخر ' + it.stock + '</span>' : '';
        html += '<article class="item">' +
          '<img class="item-img" src="' + it.img + '" alt="' + it.name + '" loading="lazy">' +
          '<div class="item-body">' +
            '<div class="item-name">' + it.name + lowTag + '</div>' +
            '<div class="item-desc">' + (it.desc || '') + '</div>' +
            '<div class="item-foot"><div class="price">' + DB.money(it.price) + ' <small>' + db.settings.currency + '</small></div>' + ctl + '</div>' +
          '</div></article>';
      });
      html += '</div>';
    });
    if (!shown) html = '<div class="empty">مفيش أصناف مطابقة. جرّب كلمة تانية.</div>';
    body.innerHTML = html;
    bindItems();
  }

  function bindItems() {
    document.querySelectorAll('[data-inc]').forEach(function (b) {
      b.onclick = function () { add(b.dataset.inc, 1); };
    });
    document.querySelectorAll('[data-dec]').forEach(function (b) {
      b.onclick = function () { add(b.dataset.dec, -1); };
    });
  }

  function qtyOf(id) {
    var l = cart.filter(function (x) { return x.id === id; })[0];
    return l ? l.qty : 0;
  }

  function add(id, delta) {
    var db = DB.get();
    var it = DB.itemById(db, id);
    if (!it) return;
    var line = cart.filter(function (x) { return x.id === id; })[0];
    var nextQty = (line ? line.qty : 0) + delta;
    if (nextQty > Number(it.stock)) { toast('الكمية المتاحة ' + it.stock + ' بس'); return; }
    if (nextQty <= 0) {
      cart = cart.filter(function (x) { return x.id !== id; });
    } else if (line) {
      line.qty = nextQty;
    } else {
      cart.push({ id: it.id, name: it.name, price: it.price, qty: 1, img: it.img });
    }
    saveCart();
    renderMenu(db);
    renderCartBar(db);
    if (delta > 0) toast('اتضاف: ' + it.name);
  }

  function cartTotals() {
    var count = cart.reduce(function (s, l) { return s + l.qty; }, 0);
    var total = cart.reduce(function (s, l) { return s + l.qty * l.price; }, 0);
    return { count: count, total: total };
  }

  function renderCartBar(db) {
    var t = cartTotals();
    $('cartbar').classList.toggle('show', t.count > 0);
    $('cartCount').textContent = t.count + (t.count === 1 ? ' صنف' : ' أصناف');
    $('cartTotal').textContent = DB.price(t.total);
  }

  function renderCartSheet(db) {
    var body = $('cartBody');
    if (!cart.length) { body.innerHTML = '<div class="empty">السلة فاضية</div>'; return; }
    body.innerHTML = cart.map(function (l) {
      return '<div class="cart-line">' +
        '<img src="' + (l.img || 'assets/img/burger.jpg') + '" alt="">' +
        '<div class="cl-body"><div class="cl-name">' + l.name + '</div>' +
        '<div class="cl-price">' + DB.price(l.price) + '</div></div>' +
        '<div class="qty"><button data-sdec="' + l.id + '">−</button><b>' + l.qty + '</b><button data-sinc="' + l.id + '">+</button></div>' +
        '</div>';
    }).join('');
    body.querySelectorAll('[data-sinc]').forEach(function (b) { b.onclick = function () { add(b.dataset.sinc, 1); renderCartSheet(DB.get()); }; });
    body.querySelectorAll('[data-sdec]').forEach(function (b) { b.onclick = function () { add(b.dataset.sdec, -1); renderCartSheet(DB.get()); }; });
    $('cartSum').textContent = DB.price(cartTotals().total);
  }

  function openSheet() { $('cartSheet').classList.add('open'); renderCartSheet(DB.get()); }
  function closeSheet() { $('cartSheet').classList.remove('open'); }

  function send() {
    if (!cart.length) return;
    var db = DB.get();
    var items = cart.map(function (l) { return { id: l.id, name: l.name, price: l.price, qty: l.qty }; });
    var order = DB.placeOrder({ table: Number(table), items: items, note: $('note').value.trim() });
    if (window.Tenant && Tenant.enabled) Tenant.publishOrder(order);
    cart = []; saveCart();
    $('note').value = '';
    closeSheet();
    var body = document.getElementById('menuBody');
    document.getElementById('chips').style.display = 'none';
    body.innerHTML =
      '<div class="done">' +
        '<div class="done-ic">✓</div>' +
        '<h2>تم إرسال طلبك</h2>' +
        '<p>وصل للمطبخ وهنبدأ التحضير حالًا</p>' +
        '<div class="done-no">طلب ' + DB.orderNo(order.no) + ' · طرابيزة ' + order.table + '</div>' +
        '<div style="color:var(--muted);font-size:12.5px;margin-bottom:18px">الإجمالي ' + DB.price(order.total) + '</div>' +
        '<div><button class="btn btn-outline" id="more">اطلب حاجة تانية</button></div>' +
      '</div>';
    document.getElementById('cartbar').classList.remove('show');
    document.getElementById('more').onclick = function () { location.reload(); };
  }

  function boot() {
    var db = DB.get();
    renderHead(db);
    renderMenu(db);
    renderCartBar(db);

    $('chips').addEventListener('click', function (e) {
      var b = e.target.closest('[data-cat]'); if (!b) return;
      activeCat = b.dataset.cat;
      renderHead(DB.get()); renderMenu(DB.get());
    });
    $('q').addEventListener('input', function (e) {
      query = e.target.value; renderMenu(DB.get());
    });
    $('openCart').onclick = openSheet;
    document.querySelectorAll('[data-close]').forEach(function (el) { el.onclick = closeSheet; });
    $('sendOrder').onclick = send;

    DB.on(function (db) {
      if (document.querySelector('.done')) return;
      renderHead(db); renderMenu(db); renderCartBar(db);
      if ($('cartSheet').classList.contains('open')) renderCartSheet(db);
    });
  }

  if (window.Tenant && !Tenant.isReady()) { Tenant.whenReady(boot); return; }
  boot();
})();
