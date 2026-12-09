/* منصة بصمة التميّز – الاتصال بالخوادم عبر fetch.
 * واجهة واحدة لكل المشتركين: خادم كل مشترك (Apps Script في حسابه) يُعرف من خادم التراخيص (WEBORA):
 * - في المنصة: بالبريد عند الدخول، ويُحفظ في المتصفح.
 * - في الروابط العامة (النماذج، التوقيع، رفع الدرجات): بالمعامل u=رمز المشترك. */
(function () {
  'use strict';
  var LS_SRV = 'basmat_srv';
  function store() { try { return JSON.parse(localStorage.getItem(LS_SRV) || 'null'); } catch (e) { return null; } }
  function save(x) { try { localStorage.setItem(LS_SRV, JSON.stringify(x)); } catch (e) {} }
  function qp(n) { var m = new RegExp('[?&]' + n + '=([^&#]*)').exec(location.search); return m ? decodeURIComponent(m[1]) : ''; }

  function post(url, fn, args) {
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 90000) : null;
    return fetch(url, {
      signal: ctrl ? ctrl.signal : undefined,
      method: 'POST',
      // text/plain يجعل الطلب "بسيطاً" فلا يحتاج Apps Script إلى دعم CORS preflight
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ fn: fn, args: args || [] }),
      redirect: 'follow',
      credentials: 'omit'
    }).then(function (r) {
      if (timer) clearTimeout(timer);
      if (!r.ok) throw new Error('تعذّر الاتصال بالخادم (' + r.status + ')');
      return r.text();
    }, function (e) {
      if (timer) clearTimeout(timer);
      if (e && e.name === 'AbortError') throw new Error('الخادم لم يستجب. يُرجى المحاولة مرة أخرى بعد قليل.');
      var ne = new Error('تعذّر الاتصال بالخادم. يبدو أن الإنترنت ضعيف أو متقطع – يُرجى المحاولة بعد قليل، أو تجربة شبكة أخرى (واي فاي / بيانات الجوال).');
      ne.network = true; throw ne;
    }).then(function (t) {
      var x;
      try { x = JSON.parse(t); } catch (e) { throw new Error('استجابة غير متوقعة من الخادم'); }
      return x;
    });
  }
  function withRetry(fn, left, wait) {
    return fn().then(null, function (e) {
      if (!e || !e.network || left <= 0) throw e;
      if (window.basmatOnRetry) try { window.basmatOnRetry(); } catch (x) {}
      return new Promise(function (r) { setTimeout(r, wait); }).then(function () { return withRetry(fn, left - 1, wait * 2); });
    });
  }
  function unwrap(x) {
    if (x.ok) return x.data;
    var err = new Error(x.error || 'خطأ غير معروف');
    err.auth = !!x.auth;
    throw err;
  }

  /* ---------- خادم التراخيص ---------- */
  function licenseUrl() {
    var u = window.BASMAT_LICENSE;
    if (!u || /^PUT_/.test(u)) throw new Error('لم يُضبط رابط خادم التراخيص في config.js');
    return u;
  }
  window.basmatLicense = function (fn, args) {
    return withRetry(function () { return post(licenseUrl(), fn, args); }, 3, 1500).then(unwrap);
  };
  /** يبحث عن المشترك بالبريد أو الرمز: {code, name, serverUrl, state} */
  window.basmatResolve = function (key) { return window.basmatLicense('resolve', [key]); };
  window.basmatSetServer = function (r, email) {
    var x = { url: r.serverUrl, code: r.code, name: r.name || '', state: r.state || null, email: email || '', at: Date.now() };
    save(x);
    window.BASMAT_API = x.url; window.BASMAT_CODE = x.code;
    return x;
  };
  window.basmatServer = function () { return store(); };

  /* ---------- خادم المشترك ---------- */
  var pending = null;
  function ensure() {
    if (window.BASMAT_API) return Promise.resolve(window.BASMAT_API);
    var u = (qp('u') || (window.BASMAT_CODE === 'DEMO' ? 'DEMO' : '')).replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (u) {
      var k = 'basmat_u_' + u;
      try { var c = JSON.parse(sessionStorage.getItem(k) || 'null'); if (c && c.url) { window.BASMAT_API = c.url; window.BASMAT_CODE = c.code; return Promise.resolve(c.url); } } catch (e) {}
      pending = pending || window.basmatResolve(u).then(function (r) {
        try { sessionStorage.setItem(k, JSON.stringify({ url: r.serverUrl, code: r.code })); } catch (e) {}
        window.BASMAT_API = r.serverUrl; window.BASMAT_CODE = r.code;
        return r.serverUrl;
      }, function (e) { pending = null; throw e; });
      return pending;
    }
    var s = store();
    if (s && s.url) { window.BASMAT_API = s.url; window.BASMAT_CODE = s.code; return Promise.resolve(s.url); }
    return Promise.reject(new Error('الرابط ناقص. يُرجى فتح المنصة من صفحة الدخول.'));
  }
  window.basmatEnsureServer = ensure;

  /* إعادة محاولة تلقائية عند انقطاع الشبكة فقط (لا عند أخطاء الخادم): للقراءة دائماً، وللإرسال فقط إن كان يحمل رقم إرسال cid يمنع التكرار */
  var SAFE = { publicForm: 1, reviewGet: 1, gradesInfo: 1, printDoc: 1 };
  window.basmatRpc = function (fn, args) {
    var p = args && args[1];
    var retry = SAFE[fn] || (fn === 'publicSubmit' && p && p.cid);
    return ensure().then(function (url) {
      var once = function () { return post(url, fn, args); };
      return retry ? withRetry(once, 3, 1500) : once();
    }).then(unwrap);
  };
})();
