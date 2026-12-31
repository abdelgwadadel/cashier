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

  function tenantMode() {
    return !!(window.Tenant && Tenant.enabled && window.CLOUD && CLOUD.SB_URL && CLOUD.tenant);
  }
  function rpc(fn, body) {
    return fetch(CLOUD.SB_URL + '/rest/v1/rpc/' + fn, {
      method: 'POST',
      headers: {
        'apikey': CLOUD.SB_KEY, 'Authorization': 'Bearer ' + CLOUD.SB_KEY,
        'x-tenant-token': CLOUD.tenant, 'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    }).then(function (r) {
      if (!r.ok) throw new Error('rpc ' + r.status);
      return r.json();
    });
  }

  var ROLES = {
    owner: { label: 'مالك', rank: 3, can: ['orders', 'reports', 'items', 'staff', 'qr', 'settings', 'cancel', 'discount', 'owner_panel', 'shift', 'stock'] },
    manager: { label: 'مدير', rank: 2, can: ['orders', 'reports', 'items', 'staff', 'qr', 'settings', 'cancel', 'shift', 'stock'] },
    cashier: { label: 'كاشير', rank: 1, can: ['orders', 'cancel', 'shift'] }
  };

  var Auth = {
    ROLES: ROLES,
    hash: hash,
    createUser: function (u) {
      if (tenantMode()) {
        return rpc('staff_save', { p_token: CLOUD.tenant, p_id: null, p_username: u.username,
          p_name: u.name, p_role: u.role, p_password: u.password, p_active: true }).then(function (res) {
          if (!res || !res.ok) throw new Error((res && res.error) || 'فشل إضافة الموظف');
          var user = { id: res.user.id, name: u.name, username: u.username, role: u.role, active: true, createdAt: Date.now() };
          DB.addUser(user);
          return user;
        });
      }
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
      if (tenantMode()) {
        var cu = DB.userById(id) || {};
        return rpc('staff_save', { p_token: CLOUD.tenant, p_id: id, p_username: cu.username,
          p_name: cu.name, p_role: cu.role, p_password: password, p_active: cu.active !== false })
          .then(function (res) {
            if (!res || !res.ok) throw new Error((res && res.error) || 'فشل تغيير الباسورد');
          });
      }
      var s = salt();
      return hash(password, s).then(function (h) {
        DB.updateUser(id, { salt: s, pass: h });
      });
    },
    login: function (username, password) {
      if (tenantMode()) {
        var lu = DB.userByName(username);
        return (lu && lu.salt ? hash(password, lu.salt) : Promise.resolve(null)).then(function (lh) {
          return rpc('staff_login', { p_token: CLOUD.tenant, p_username: username, p_password: password, p_legacy_hash: lh });
        }).then(function (res) {
          if (!res || !res.ok) return { ok: false, error: (res && res.error) || 'الاسم أو الباسورد غلط' };
          var u = res.user;
          if (!DB.userById(u.id)) DB.addUser({ id: u.id, name: u.name, username: u.username, role: u.role, active: true, createdAt: Date.now() });
          else DB.updateUser(u.id, { name: u.name, role: u.role, username: u.username, active: true });
          var session = { userId: u.id, role: u.role, name: u.name, username: u.username,
            exp: (res.expires_at && Date.parse(res.expires_at)) || (Date.now() + 12 * 3600 * 1000) };
          localStorage.setItem(SESSION_KEY, JSON.stringify(session));
          return { ok: true, user: DB.userById(u.id), session: session };
        }).catch(function (e) { return { ok: false, error: 'مش قادر أوصل للسيرفر، جرّب تاني' }; });
      }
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
