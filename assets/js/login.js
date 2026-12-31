/* login.js — شاشة الدخول وإعداد المطعم أول مرة */
(function () {
  var body = document.getElementById('body');
  var title = document.getElementById('title');
  var subtitle = document.getElementById('subtitle');
  var mark = document.getElementById('mark');
  var params = new URLSearchParams(location.search);

  function go() { location.replace('app.html' + (location.search || '')); }

  if (Auth.session()) { go(); return; }

  /* ---------------- الدخول ---------------- */
  function renderLogin() {
    var s = DB.settings();
    if (s.logo) mark.innerHTML = '<img src="' + s.logo + '" alt="">';
    else mark.textContent = (s.name || 'م').replace(/^مطعم\s*/, '').replace(/^ال/, '').charAt(0);
    title.textContent = s.name;
    subtitle.textContent = 'تسجيل الدخول للوحة التحكم';
    body.innerHTML =
      '<div class="err" id="err"></div>' +
      '<div class="field"><label>اسم المستخدم</label><input id="u" autocomplete="username" autofocus></div>' +
      '<div class="field"><label>الباسورد</label><input id="p" type="password" autocomplete="current-password"></div>' +
      '<button class="btn btn-primary btn-block" id="go">دخول</button>' +
      (s.demo ? '<div class="demo-box">نسخة تجريبية · <b>admin</b> / <b>demo1234</b> (مالك)<br><b>cashier</b> / <b>demo1234</b> (كاشير)</div>' : '');
    var err = document.getElementById('err');
    function submit() {
      var u = document.getElementById('u').value.trim();
      var p = document.getElementById('p').value;
      if (!u || !p) { err.textContent = 'اكتب الاسم والباسورد'; err.classList.add('show'); return; }
      Auth.login(u, p).then(function (r) {
        if (!r.ok) { err.textContent = r.error; err.classList.add('show'); return; }
        go();
      });
    }
    document.getElementById('go').onclick = submit;
    body.querySelectorAll('input').forEach(function (i) {
      i.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
    });
  }

  /* ---------------- الإعداد أول مرة ---------------- */
  var draft = { step: 1, logo: '', menu: 'demo' };

  function renderSetup() {
    title.textContent = 'إعداد المطعم';
    subtitle.textContent = 'خطوتين ونبدأ';
    body.innerHTML =
      '<div class="steps"><i class="' + (draft.step >= 1 ? 'on' : '') + '"></i><i class="' + (draft.step >= 2 ? 'on' : '') + '"></i><i class="' + (draft.step >= 3 ? 'on' : '') + '"></i></div>' +
      '<div id="stepBody"></div>';
    var box = document.getElementById('stepBody');
    if (draft.step === 1) {
      box.innerHTML =
        '<div style="display:flex;gap:12px;align-items:center;margin-bottom:12px">' +
          '<div class="mark" id="lg" style="width:56px;height:56px;border-radius:14px;background:#F3EFE9;display:grid;place-items:center;overflow:hidden">' +
          (draft.logo ? '<img src="' + draft.logo + '" style="width:100%;height:100%;object-fit:cover">' : '🏠') + '</div>' +
          '<button class="btn btn-outline btn-sm" id="pickLogo">لوجو المطعم (اختياري)</button></div>' +
        '<div class="field"><label>اسم المطعم</label><input id="n" placeholder="مطعم النخيل"></div>' +
        '<div class="field"><label>الوصف</label><input id="t" placeholder="مشويات ومأكولات شرقية"></div>' +
        '<div class="field"><label>التليفون</label><input id="ph" placeholder="0100 000 0000"></div>' +
        '<div class="field"><label>العنوان</label><input id="ad" placeholder="شارع الهرم، الجيزة"></div>' +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">' +
          '<div class="field"><label>عدد الطرابيزات</label><input id="tb" type="number" value="8" min="1"></div>' +
          '<div class="field"><label>العملة</label><input id="cu" value="ج.م"></div>' +
        '</div>' +
        '<button class="btn btn-primary btn-block" id="next">التالي</button>';
      document.getElementById('pickLogo').onclick = function () {
        var inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
        inp.onchange = function () {
          var f = inp.files[0]; if (!f) return;
          var r = new FileReader();
          r.onload = function (e) {
            var img = new Image();
            img.onload = function () {
              var max = 300, sc = Math.min(1, max / Math.max(img.width, img.height));
              var c = document.createElement('canvas');
              c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
              c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
              draft.logo = c.toDataURL('image/jpeg', 0.8);
              renderSetup();
            };
            img.src = e.target.result;
          };
          r.readAsDataURL(f);
        };
        inp.click();
      };
      document.getElementById('next').onclick = function () {
        var n = document.getElementById('n').value.trim();
        if (!n) { alert('اكتب اسم المطعم'); return; }
        draft.settings = {
          name: n, tagline: document.getElementById('t').value.trim(),
          phone: document.getElementById('ph').value.trim(), address: document.getElementById('ad').value.trim(),
          tables: Math.max(1, Number(document.getElementById('tb').value) || 8),
          currency: document.getElementById('cu').value.trim() || 'ج.م', logo: draft.logo || null
        };
        draft.step = 2; renderSetup();
      };
    } else if (draft.step === 2) {
      box.innerHTML =
        '<div class="field"><label>اسمك</label><input id="nm" placeholder="اسم صاحب المطعم"></div>' +
        '<div class="field"><label>اسم المستخدم</label><input id="us" placeholder="admin" autocomplete="off"></div>' +
        '<div class="field"><label>الباسورد</label><input id="pw" type="password" autocomplete="new-password"></div>' +
        '<div class="field"><label>تأكيد الباسورد</label><input id="pw2" type="password" autocomplete="new-password"></div>' +
        '<button class="btn btn-primary btn-block" id="next">التالي</button>';
      document.getElementById('next').onclick = function () {
        var nm = document.getElementById('nm').value.trim();
        var us = document.getElementById('us').value.trim();
        var pw = document.getElementById('pw').value, pw2 = document.getElementById('pw2').value;
        if (!nm || !us) { alert('كمّل الاسم واسم المستخدم'); return; }
        if (pw.length < 6) { alert('الباسورد 6 حروف على الأقل'); return; }
        if (pw !== pw2) { alert('الباسورد مش متطابق'); return; }
        draft.admin = { name: nm, username: us, password: pw, role: 'owner' };
        draft.step = 3; renderSetup();
      };
    } else {
      box.innerHTML =
        '<p style="font-size:13.5px;color:var(--ink2);margin:0 0 12px">تحب تبدأ المنيو إزاي؟</p>' +
        '<label style="display:flex;gap:10px;align-items:flex-start;border:1px solid var(--line2);border-radius:12px;padding:12px;margin-bottom:10px;cursor:pointer">' +
          '<input type="radio" name="menu" value="demo" checked style="margin-top:4px">' +
          '<span><b>منيو جاهز (13 صنف)</b><br><span style="font-size:12.5px;color:var(--muted)">تعدّل عليه وتشيل اللي مش عندك — أسرع للبدء</span></span></label>' +
        '<label style="display:flex;gap:10px;align-items:flex-start;border:1px solid var(--line2);border-radius:12px;padding:12px;margin-bottom:14px;cursor:pointer">' +
          '<input type="radio" name="menu" value="empty" style="margin-top:4px">' +
          '<span><b>منيو فاضي</b><br><span style="font-size:12.5px;color:var(--muted)">تبدأ تضيف أصنافك بنفسك</span></span></label>' +
        '<button class="btn btn-primary btn-block" id="finish">ابدأ الشغل</button>';
      document.getElementById('finish').onclick = function () {
        var m = box.querySelector('input[name=menu]:checked').value;
        var btn = document.getElementById('finish');
        btn.textContent = 'بنجهز...'; btn.disabled = true;
        Seed.installFresh(draft.settings, draft.admin, m === 'demo').then(function () {
          return Auth.login(draft.admin.username, draft.admin.password);
        }).then(function () { go(); }).catch(function (e) { alert('حصلت مشكلة: ' + e.message); btn.disabled = false; btn.textContent = 'ابدأ الشغل'; });
      };
    }
  }

  /* ---------------- الديمو ---------------- */
  function startDemo() {
    if (DB.installed()) { renderLogin(); return; }
    title.textContent = 'بنجهّز النسخة التجريبية...';
    subtitle.textContent = 'لحظة';
    body.innerHTML = '<div class="empty">ثانية واحدة</div>';
    Seed.installDemo().then(function () {
      return Auth.login('admin', 'demo1234');
    }).then(go).catch(function (e) {
      body.innerHTML = '<div class="err show">مشكلة: ' + e.message + '</div>';
    });
  }

  document.getElementById('demoLink').onclick = function (e) {
    e.preventDefault();
    if (DB.installed() && !DB.settings().demo) {
      if (!confirm('الجهاز ده فيه بيانات مطعم حقيقية. النسخة التجريبية بتمسح البيانات وتنزل بيانات مطعم وهمي. تكمل؟')) return;
      localStorage.removeItem(DB.KEY);
    }
    startDemo();
  };

  /* وضع التجربة: البيانات بتيجي من قناة المطعم، فبنستنى لحد ما توصل */
  if (window.Tenant && Tenant.enabled && !DB.installed() && params.get('demo') !== '1') {
    title.textContent = 'بنجيب بيانات المطعم...';
    subtitle.textContent = 'لحظة واحدة';
    body.innerHTML = '<div class="empty">ثانية واحدة</div>';
    var done = false;
    DB.on(function (db) {
      if (done) return;
      if (db.users && db.users.length) { done = true; renderLogin(); }
    });
    setTimeout(function () {
      if (done || DB.installed()) return;
      body.innerHTML = '<div class="err show">مش قادر أوصل لبيانات المطعم. اتأكد من النت وحدّث الصفحة.</div>';
    }, 14000);
    return;
  }

  if (!DB.installed()) {
    if (params.get('demo') === '1') startDemo(); else renderSetup();
  } else {
    renderLogin();
  }
})();
