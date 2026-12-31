/* shell.js — الهيكل والتنقل والصلاحيات */
(function boot() {
  if (window.Tenant && !Tenant.isReady()) { Tenant.whenReady(boot); return; }
  var session = Auth.session();
  if (!session) { location.replace('login.html' + (location.search || '')); return; }

  var ROUTES = [
    { id: 'orders', label: 'الطلبات', perm: 'orders', render: function (v) { Cashier.render(v); } },
    { id: 'reports', label: 'التقارير', perm: 'reports', render: function (v) { Admin.reports(v); } },
    { id: 'owner', label: 'المالك', perm: 'owner_panel', render: function (v) { Owner.render(v); } },
    { id: 'shift', label: 'الشفت', perm: 'shift', render: function (v) { Ops.shift(v); } },
    { id: 'stock', label: 'المخزون', perm: 'stock', render: function (v) { Ops.stock(v); } },
    { id: 'items', label: 'الأصناف', perm: 'items', render: function (v) { Admin.items(v); } },
    { id: 'staff', label: 'الموظفين', perm: 'staff', render: function (v) { Admin.staff(v); } },
    { id: 'qr', label: 'QR الطرابيزات', perm: 'qr', render: function (v) { Admin.qr(v); } },
    { id: 'settings', label: 'الإعدادات', perm: 'settings', render: function (v) { Admin.settings(v); } }
  ];

  var current = null;

  function allowed() { return ROUTES.filter(function (r) { return Auth.can(r.perm); }); }

  function paintChrome(db) {
    var s = db.settings;
    UI.$('brandName').textContent = s.name;
    UI.$('brandSub').textContent = Auth.ROLES[session.role].label + ' · ' + session.name;
    UI.$('brandMark').innerHTML = s.logo ? '<img src="' + s.logo + '" alt="">' : UI.esc((s.name || 'م').replace(/^مطعم\s*/, '').replace(/^ال/, '').charAt(0));
    UI.$('roleChip').textContent = Auth.ROLES[session.role].label;
    var nav = allowed();
    UI.$('nav').innerHTML = nav.map(function (r) {
      return '<a href="#' + r.id + '" class="' + (current === r.id ? 'on' : '') + '">' + r.label + '</a>';
    }).join('');
    document.title = s.name + ' — ' + (Auth.ROLES[session.role].label);
  }

  function route() {
    var id = (location.hash || '').replace('#', '') || 'orders';
    var r = ROUTES.filter(function (x) { return x.id === id; })[0];
    if (!r || !Auth.can(r.perm)) { r = allowed()[0]; id = r.id; }
    current = id;
    var mods = document.getElementById('modals');
    if (mods) mods.innerHTML = '';
    paintChrome(DB.get());
    var view = UI.$('view');
    view.innerHTML = '';
    r.render(view);
  }

  var lastNew = 0, audioCtx = null;
  function beep() {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      [0, 0.17].forEach(function (d, i) {
        var o = audioCtx.createOscillator(), g = audioCtx.createGain();
        o.type = 'sine'; o.frequency.value = i ? 900 : 680;
        g.gain.setValueAtTime(0.0001, audioCtx.currentTime + d);
        g.gain.exponentialRampToValueAtTime(0.16, audioCtx.currentTime + d + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + d + 0.15);
        o.connect(g); g.connect(audioCtx.destination);
        o.start(audioCtx.currentTime + d); o.stop(audioCtx.currentTime + d + 0.18);
      });
    } catch (e) {}
  }

  DB.on(function (db) {
    paintChrome(db);
    var n = db.orders.filter(function (o) { return o.status === 'new'; }).length;
    if (n > lastNew) { beep(); if (current !== 'orders') UI.toast('طلب جديد وصل'); }
    lastNew = n;
    if (current === 'orders') Cashier.refresh(db);
    else if (current === 'reports') Admin.reportsRefresh(db);
  });

  UI.$('logout').onclick = function () {
    if (UI.confirm('تسجيل الخروج؟')) Auth.logout();
  };

  setInterval(function () {
    var d = new Date();
    UI.$('clock').textContent = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  }, 1000);

  window.App = {
    session: session,
    route: route,
    go: function (id) { location.hash = id; },
    refreshChrome: function () { paintChrome(DB.get()); }
  };

  window.addEventListener('hashchange', route);
  lastNew = DB.get().orders.filter(function (o) { return o.status === 'new'; }).length;
  route();
})();
