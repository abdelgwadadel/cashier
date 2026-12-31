/* cloud.js — المزامنة بين الأجهزة على الباك إند الحقيقي (Supabase / Postgres)
   كل مطعم ليه توكن خاص. القراءة والكتابة محمية بـ RLS على السيرفر:
   أي طلب لازم يبعت هيدر x-tenant-token ويطابق صف المطعم.
   - pos_state: نسخة كاملة من حالة المطعم (JSONB) — صف واحد لكل مطعم.
   - pos_events: الأحداث (طلب جديد / تحديث حالة) كصفوف، والكاشير بيسحبها كل ٣ ثواني. */
(function (global) {
  var SB_URL = 'https://njvpatlxssmkxgwrqiby.supabase.co';
  var SB_KEY = 'sb_publishable_stSJb6Us7LQrTeZZPDuUNw_c2PSFHaU'; // مفتاح عام آمن للنشر، الحماية بالـRLS

  function tenantFromUrl() {
    try {
      var t = (new URLSearchParams(location.search).get('t') || '').trim().toLowerCase();
      return /^[a-z0-9][a-z0-9-]{6,40}$/.test(t) ? t : '';
    } catch (e) { return ''; }
  }

  function api(tenant) {
    var stateHandlers = [], eventHandlers = [];
    var lastEventId = 0, lastStateTs = 0, connected = false, pollTimer = null;

    function headers(extra) {
      var h = {
        'apikey': SB_KEY,
        'Authorization': 'Bearer ' + SB_KEY,
        'x-tenant-token': tenant
      };
      if (extra) Object.keys(extra).forEach(function (k) { h[k] = extra[k]; });
      return h;
    }

    function rest(path, opts) {
      opts = opts || {};
      return fetch(SB_URL + '/rest/v1/' + path, {
        method: opts.method || 'GET',
        headers: headers(opts.headers),
        body: opts.body ? JSON.stringify(opts.body) : undefined
      }).then(function (r) {
        if (!r.ok) return r.text().then(function (t) { throw new Error('SB ' + r.status + ' ' + t.slice(0, 120)); });
        return r.text().then(function (t) { return t ? JSON.parse(t) : null; });
      });
    }

    function publishState(obj) {
      if (!tenant || !obj) return Promise.resolve(null);
      return rest('pos_state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Prefer': 'resolution=merge-duplicates,return=minimal' },
        body: {
          tenant_token: tenant, doc: obj, ts: obj.ts || Date.now(),
          trial_ends_at: (function () {
            var t = obj && obj.settings && obj.settings.trial;
            return t && t.expiresAt ? new Date(t.expiresAt).toISOString() : null;
          })()
        }
      }).catch(function (e) { console.warn('state publish failed', e.message); });
    }

    function publishEvent(obj) {
      if (!tenant || !obj) return Promise.resolve(null);
      return rest('pos_events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Prefer': 'return=minimal' },
        body: {
          tenant_token: tenant, doc: obj, ts: obj.ts || Date.now(),
          trial_ends_at: (function () {
            var t = obj && obj.settings && obj.settings.trial;
            return t && t.expiresAt ? new Date(t.expiresAt).toISOString() : null;
          })()
        }
      }).catch(function (e) { console.warn('event publish failed', e.message); });
    }

    function pullEvents() {
      if (!tenant) return Promise.resolve();
      return rest('pos_events?tenant_token=eq.' + encodeURIComponent(tenant) +
        '&id=gt.' + lastEventId + '&order=id.asc&limit=50&select=id,doc')
        .then(function (rows) {
          (rows || []).forEach(function (r) {
            lastEventId = Math.max(lastEventId, r.id);
            eventHandlers.forEach(function (fn) { try { fn(r.doc); } catch (e) { console.error(e); } });
          });
        }).catch(function () { });
    }

    function pullState() {
      if (!tenant) return Promise.resolve(null);
      return rest('pos_state?tenant_token=eq.' + encodeURIComponent(tenant) + '&select=doc,ts&limit=1')
        .then(function (rows) {
          var row = rows && rows[0];
          if (!row || !row.doc) return null;
          if ((row.ts || row.doc.ts || 0) <= lastStateTs) return null;
          lastStateTs = row.ts || row.doc.ts || 0;
          stateHandlers.forEach(function (fn) { try { fn(row.doc); } catch (e) { console.error(e); } });
          return row.doc;
        }).catch(function () { return null; });
    }

    function connect() {
      if (connected) return Promise.resolve(true);
      connected = true;
      // أول سحب للحالة والأحداث، وبعدها polling
      return pullState().then(pullEvents).then(function () {
        pollTimer = setInterval(function () {
          if (document.hidden) return;
          pullEvents();
        }, 3000);
        setInterval(pullState, 20000);
        return true;
      }).catch(function () { return true; });
    }


    /* ---------- مزامنة على جداول علائقية ---------- */
    function upsert(table, rows) {
      if (!rows || !rows.length) return Promise.resolve(null);
      return rest(table, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Prefer': 'resolution=merge-duplicates,return=minimal' },
        body: rows
      }).catch(function (e) { console.warn('upsert ' + table + ' failed', e.message); });
    }

    function del(table, ids) {
      if (!ids || !ids.length) return Promise.resolve(null);
      var list = ids.map(function (i) { return '"' + String(i).replace(/"/g, '') + '"'; }).join(',');
      return rest(table + '?tenant_token=eq.' + encodeURIComponent(tenant) + '&id=not.in.(' + list + ')', { method: 'DELETE' })
        .catch(function () { });
    }

    function iso(ms) { return ms ? new Date(ms).toISOString() : null; }

    function mapOrder(o) {
      return { id: o.id, tenant_token: tenant, no: o.no || null, table_no: o.table || null,
        channel: o.channel || 'qr', status: o.status || 'new', items: o.items || [],
        subtotal: Number(o.subtotal) || 0, service: Number(o.service) || 0, tax: Number(o.tax) || 0,
        total: Number(o.total) || 0, payment: o.payment || null, note: o.note || '',
        cashier: o.cashier || null, created_at: iso(o.createdAt || Date.now()),
        closed_at: o.closedAt ? iso(o.closedAt) : null };
    }

    function insertOrder(o) {
      var lines = (o.items || []).map(function (l, i) {
        return { id: o.id + '-' + (i + 1), tenant_token: tenant, order_id: o.id, item_id: l.id || null,
          name: l.name || '', price: Number(l.price) || 0, qty: Number(l.qty) || 1, note: l.note || '',
          created_at: iso(o.createdAt || Date.now()) };
      });
      return upsert('orders', [mapOrder(o)]).then(function () { return upsert('order_lines', lines); });
    }

    function syncRows(doc) {
      if (!tenant || !doc) return Promise.resolve(null);
      var cats = (doc.categories || []).map(function (c, i) { return { id: c.id, tenant_token: tenant, name: c.name, sort: i }; });
      var items = (doc.items || []).map(function (it, i) {
        return { id: it.id, tenant_token: tenant, category_id: it.cat || null, name: it.name,
          description: it.desc || '', price: Number(it.price) || 0, stock: Number(it.stock) || 0,
          cost: Number(it.cost) || 0,
          image: it.img || null, active: it.hidden ? false : true, sort: i };
      });
      var staff = (doc.users || []).map(function (u) {
        return { id: u.id, tenant_token: tenant, username: u.username, name: u.name || '',
          role: u.role || 'cashier', salt: u.salt || null, active: u.active !== false };
      });
      var orders = (doc.orders || []).filter(function (o) { return o && o.id; }).slice(0, 120).map(mapOrder);
      return publishState(doc)   // سجل التجربة + نسخة كاملة
        .then(function () { return upsert('categories', cats); })
        .then(function () { return del('categories', cats.map(function (c) { return c.id; })); })
        .then(function () { return upsert('items', items); })
        .then(function () { return del('items', items.map(function (i) { return i.id; })); })
        .then(function () { return upsert('staff', staff); })
        .then(function () { return upsert('orders', orders); });
    }

    function loadRows() {
      if (!tenant) return Promise.resolve(null);
      var q = '?tenant_token=eq.' + encodeURIComponent(tenant);
      return Promise.all([
        rest('pos_state' + q + '&select=doc&limit=1'),
        rest('categories' + q + '&select=*&order=sort.asc'),
        rest('items' + q + '&select=*&order=sort.asc'),
        rest('staff' + q + '&select=id,username,name,role,active,salt'),
        rest('orders' + q + '&select=*&order=created_at.desc&limit=200')
      ]).then(function (r) {
        var st = (r[0] && r[0][0] && r[0][0].doc) || null;
        if (!st) return null;
        st.categories = (r[1] || []).map(function (c) { return { id: c.id, name: c.name }; });
        /* تكلفة الخام بتتحفظ جوه نسخة الحالة (doc) — بنلمّها هنا لو الجدول مالوش العمود */
        var docItems = {};
        (st.items || []).forEach(function (i) { if (i && i.id) docItems[i.id] = i; });
        st.items = (r[2] || []).map(function (i) {
          var d = docItems[i.id] || {};
          return { id: i.id, cat: i.category_id || '', name: i.name, desc: i.description || '',
            price: Number(i.price), stock: Number(i.stock), cost: Number(i.cost || d.cost || 0),
            img: i.image || d.img || '', hidden: !i.active };
        });
        st.users = (r[3] || []).map(function (u) {
          return { id: u.id, username: u.username, name: u.name, role: u.role, salt: u.salt, pass: u.pass, active: u.active };
        });
        st.orders = (r[4] || []).map(function (o) {
          return { id: o.id, no: o.no, table: o.table_no, channel: o.channel, status: o.status,
            items: o.items || [], subtotal: Number(o.subtotal), service: Number(o.service), tax: Number(o.tax),
            total: Number(o.total), payment: o.payment, note: o.note, cashier: o.cashier,
            createdAt: o.created_at ? new Date(o.created_at).getTime() : Date.now(),
            closedAt: o.closed_at ? new Date(o.closed_at).getTime() : null };
        });
        return st;
      }).catch(function (e) { console.warn('loadRows failed', e.message); return null; });
    }

    function pullNewOrders(sinceMs) {
      if (!tenant) return Promise.resolve([]);
      return rest('orders?tenant_token=eq.' + encodeURIComponent(tenant) +
        '&created_at=gt.' + encodeURIComponent(new Date(Math.max(0, sinceMs - 45000)).toISOString()) +
        '&order=created_at.asc&limit=30&select=*')
        .then(function (rows) {
          return (rows || []).map(function (o) {
            return { id: o.id, no: o.no, table: o.table_no, channel: o.channel, status: o.status,
              items: o.items || [], subtotal: Number(o.subtotal), service: Number(o.service), tax: Number(o.tax),
              total: Number(o.total), payment: o.payment, note: o.note, cashier: o.cashier,
              createdAt: o.created_at ? new Date(o.created_at).getTime() : Date.now(),
              closedAt: o.closed_at ? new Date(o.closed_at).getTime() : null };
          });
        }).catch(function () { return []; });
    }


    /* ---------- تنبيه لحظي (Realtime broadcast) ---------- */
    var rt = null, rtChannel = null, rtReady = false, rtPending = [];

    function realtime(onSignal) {
      if (!tenant || !window.supabase || !window.supabase.createClient) return null;
      try {
        if (!rt) rt = window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: false } });
        if (rtChannel) return rtChannel;
        rtChannel = rt.channel('pos-' + tenant, { config: { broadcast: { self: false } } });
        rtChannel.on('broadcast', { event: 'order' }, function (msg) {
          try { onSignal(msg && msg.payload ? msg.payload : {}); } catch (e) { }
        });
        rtChannel.subscribe(function (status) {
          if (status === 'joined') {
            rtReady = true;
            rtPending.splice(0).forEach(function (p) { try { rtChannel.send({ type: 'broadcast', event: 'order', payload: p }); } catch (e) { } });
          }
        });
        return rtChannel;
      } catch (e) { return null; }
    }

    function signal(payload) {
      payload = payload || {};
      try {
        if (!rtChannel) realtime(function () { });
        if (!rtChannel) return;
        if (rtReady) rtChannel.send({ type: 'broadcast', event: 'order', payload: payload });
        else rtPending.push(payload);
      } catch (e) { }
    }

    return {
      tenant: tenant,
      connect: connect,
      onState: function (fn) { stateHandlers.push(fn); },
      onEvent: function (fn) { eventHandlers.push(fn); },
      publishState: publishState,
      publishEvent: publishEvent,
      syncRows: syncRows,
      loadRows: loadRows,
      pullNewOrders: pullNewOrders,
      insertOrder: insertOrder,
      realtime: realtime,
      signal: signal,
      pullState: pullState,
      hello: function () { return publishEvent({ k: 'hello', ts: Date.now() }); },
      verify: function (obj, timeoutMs) {
        var done = false;
        return new Promise(function (resolve, reject) {
          var t = setTimeout(function () { if (!done) { done = true; reject(new Error('timeout')); } }, timeoutMs || 15000);
          var h = function (got) {
            if (done) return;
            if (got && got.ts === obj.ts) { done = true; clearTimeout(t); resolve(true); }
          };
          stateHandlers.push(h);
          publishState(obj).then(function () { setTimeout(function () { pullState(); }, 400); })
            .catch(function (e) { if (!done) { done = true; clearTimeout(t); reject(e); } });
        });
      }
    };
  }

  var TENANT = tenantFromUrl();
  var main = api(TENANT);

  global.CLOUD = {
    SB_URL: SB_URL,
    SB_KEY: SB_KEY,
    tenant: TENANT,
    enabled: !!TENANT,
    connect: main.connect,
    ready: function (fn) { main.connect().then(fn).catch(function () { fn(); }); },
    publishState: main.publishState,
    publishEvent: main.publishEvent,
    syncRows: main.syncRows,
    loadRows: main.loadRows,
    pullNewOrders: main.pullNewOrders,
    insertOrder: main.insertOrder,
    realtime: main.realtime,
    signal: main.signal,
    pullState: main.pullState,
    onState: main.onState,
    onEvent: main.onEvent,
    hello: main.hello,
    verify: main.verify,
    forTenant: function (t) { return api(String(t || '').toLowerCase()); },
    newTenant: function () {
      var s = '', abc = 'abcdefghijkmnpqrstuvwxyz23456789';
      for (var i = 0; i < 18; i++) s += abc[Math.floor(Math.random() * abc.length)];
      return 't' + s;
    }
  };
})(window);
