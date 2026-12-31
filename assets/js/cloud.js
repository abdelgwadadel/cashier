/* cloud.js — المزامنة بين الأجهزة (نسخة التجربة) عبر MQTT عام
   كل مطعم ليه مساحة أسماء خاصة: posv1/<tenant>/state (نسخة كاملة محفوظة retain)
   و posv1/<tenant>/ev (أحداث: طلب جديد، تغيير حالة).
   البيانات الأساسية بتتخزن على جهاز الكاشير، والقناة مواصلات بين الأجهزة. */
(function (global) {
  var BROKERS = ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt'];
  var NS = 'posv1';

  function tenantFromUrl() {
    try {
      var t = (new URLSearchParams(location.search).get('t') || '').trim().toLowerCase();
      return /^[a-z0-9][a-z0-9-]{6,40}$/.test(t) ? t : '';
    } catch (e) { return ''; }
  }

  var TENANT = tenantFromUrl();
  var client = null, readyPromise = null;
  var stateHandlers = [], eventHandlers = [];

  function topic(suffix) { return NS + '/' + TENANT + '/' + suffix; }

  function connect() {
    if (readyPromise) return readyPromise;
    readyPromise = new Promise(function (resolve, reject) {
      if (!TENANT || typeof global.mqtt === 'undefined') return reject(new Error('mqtt unavailable'));
      var i = 0;
      (function tryNext() {
        if (i >= BROKERS.length) return reject(new Error('no broker'));
        var url = BROKERS[i++];
        var c;
        try {
          c = global.mqtt.connect(url, {
            connectTimeout: 8000, reconnectPeriod: 5000, keepalive: 30, clean: true,
            clientId: 'pos-' + TENANT.slice(0, 10) + '-' + Math.random().toString(16).slice(2, 10)
          });
        } catch (e) { return setTimeout(tryNext, 200); }
        var settled = false;
        c.on('connect', function () {
          if (settled) return;
          settled = true;
          client = c;
          c.on('message', function (tp, payload) {
            var obj;
            try { obj = JSON.parse(payload.toString()); } catch (e) { return; }
            var suffix = tp.split('/').pop();
            if (suffix === 'state') stateHandlers.forEach(function (fn) { try { fn(obj); } catch (e) { console.error(e); } });
            else eventHandlers.forEach(function (fn) { try { fn(obj); } catch (e) { console.error(e); } });
          });
          c.subscribe([topic('state'), topic('ev')], { qos: 0 }, function () { resolve(c); });
        });
        c.on('error', function () {
          if (settled) return;
          settled = true;
          try { c.end(true); } catch (e) { }
          setTimeout(tryNext, 200);
        });
      })();
    });
    return readyPromise;
  }

  function publishState(obj) {
    return connect().then(function (c) {
      c.publish(topic('state'), JSON.stringify(obj), { qos: 0, retain: true });
    }).catch(function (e) { console.warn('state publish failed', e.message); });
  }

  function publishEvent(obj) {
    return connect().then(function (c) {
      c.publish(topic('ev'), JSON.stringify(obj), { qos: 0, retain: false });
    }).catch(function (e) { console.warn('event publish failed', e.message); });
  }

  global.CLOUD = {
    tenant: TENANT,
    enabled: !!TENANT,
    connect: connect,
    ready: function (fn) { connect().then(fn).catch(function () { fn(); }); },
    publishState: publishState,
    publishEvent: publishEvent,
    onState: function (fn) { stateHandlers.push(fn); },
    /* أي جهاز جديد بيقول أنا هنا، والكاشير بيرد عليه بنسخة كاملة */
    hello: function (dev) { publishEvent({ k: 'hello', dev: dev }); },
    onEvent: function (fn) { eventHandlers.push(fn); },
    newTenant: function () {
      var s = '', abc = 'abcdefghijkmnpqrstuvwxyz23456789';
      for (var i = 0; i < 18; i++) s += abc[Math.floor(Math.random() * abc.length)];
      return 't' + s;
    },
    /* ينشر نسخة ويتأكد إنها وصلت فعلًا (للتحقق وقت إنشاء الحساب) */
    verify: function (obj, timeoutMs) {
      return new Promise(function (resolve, reject) {
        var done = false;
        var t = setTimeout(function () { if (!done) { done = true; reject(new Error('timeout')); } }, timeoutMs || 12000);
        var h = function (got) {
          if (done) return;
          if (got && got.ts === obj.ts) { done = true; clearTimeout(t); resolve(true); }
        };
        stateHandlers.push(h);
        publishState(obj).then(function () { }).catch(function (e) { if (!done) { done = true; clearTimeout(t); reject(e); } });
      });
    }
  };
})(window);
