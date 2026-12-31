/* auth.js — حسابات الموظفين، تسجيل الدخول، الصلاحيات */
(function (global) {
  var SESSION_KEY = 'pos_session';
  var ITER = 120000;

  function toHex(buf) {
    return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }
  function fromHex(h) {
    var a = new Uint8Array(h.length / 2);
    for (var i = 0; i < a.length; i++) a[i] = parseInt(h.substr(i * 2, 2), 16);
    return a;
  }
  function salt() {
    var b = new Uint8Array(16); crypto.getRandomValues(b); return toHex(b);
  }
  function hash(password, saltHex) {
    var enc = new TextEncoder();
    return crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits'])
      .then(function (key) {
        return crypto.subtle.deriveBits({ name: 'PBKDF2', salt: fromHex(saltHex), iterations: ITER, hash: 'SHA-256' }, key, 256);
      })
      .then(toHex);
  }

  var ROLES = {
    owner: { label: 'مالك', rank: 3, can: ['orders', 'reports', 'items', 'staff', 'qr', 'settings', 'cancel', 'discount'] },
    manager: { label: 'مدير', rank: 2, can: ['orders', 'reports', 'items', 'staff', 'qr', 'settings', 'cancel'] },
    cashier: { label: 'كاشير', rank: 1, can: ['orders', 'cancel'] }
  };

  var Auth = {
    ROLES: ROLES,
    hash: hash,
    createUser: function (u) {
      var s = salt();
      return hash(u.password, s).then(function (h) {
        var user = {
          id: DB.uid('u'), name: u.name, username: u.username, role: u.role,
          salt: s, pass: h, active: true, createdAt: Date.now()
        };
        DB.addUser(user);
        return user;
      });
    },
    setPassword: function (id, password) {
      var s = salt();
      return hash(password, s).then(function (h) {
        DB.updateUser(id, { salt: s, pass: h });
      });
    },
    login: function (username, password) {
      var user = DB.userByName(username);
      if (!user) return Promise.resolve({ ok: false, error: 'الاسم أو الباسورد غلط' });
      if (user.active === false) return Promise.resolve({ ok: false, error: 'الحساب موقوف، كلّم المدير' });
      return hash(password, user.salt).then(function (h) {
        if (h !== user.pass) return { ok: false, error: 'الاسم أو الباسورد غلط' };
        var session = { userId: user.id, role: user.role, name: user.name, username: user.username, exp: Date.now() + 12 * 3600 * 1000 };
        localStorage.setItem(SESSION_KEY, JSON.stringify(session));
        return { ok: true, user: user, session: session };
      });
    },
    session: function () {
      try {
        var s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
        if (!s || !s.exp || s.exp < Date.now()) return null;
        var u = DB.userById(s.userId);
        if (!u || u.active === false) return null;
        s.role = u.role; s.name = u.name;
        return s;
      } catch (e) { return null; }
    },
    logout: function () {
      localStorage.removeItem(SESSION_KEY);
      location.replace('login.html' + (location.search || ''));
    },
    can: function (action) {
      var s = Auth.session();
      if (!s) return false;
      var r = ROLES[s.role] || ROLES.cashier;
      return r.can.indexOf(action) !== -1;
    },
    guard: function (roles) {
      var s = Auth.session();
      if (!s) { location.replace('login.html?next=' + encodeURIComponent(location.pathname.split('/').pop())); return null; }
      if (roles && roles.indexOf(s.role) === -1) { location.replace('app.html' + (location.search || '')); return null; }
      return s;
    }
  };

  global.Auth = Auth;
})(window);
