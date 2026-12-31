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

    return {
      tenant: tenant,
      connect: connect,
      onState: function (fn) { stateHandlers.push(fn); },
      onEvent: function (fn) { eventHandlers.push(fn); },
      publishState: publishState,
      publishEvent: publishEvent,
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
