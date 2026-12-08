/* ============================================================
   رياضيات — lesson engine: answers, steps, score
   ============================================================ */
(function () {
  'use strict';

  /* ---------------- exact fractions ---------------- */
  function gcd(a, b) { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) { var t = a % b; a = b; b = t; } return a || 1n; }
  function F(n, d) {
    d = (d === undefined ? 1n : d);
    if (d === 0n) return null;
    if (d < 0n) { n = -n; d = -d; }
    var g = gcd(n, d);
    return { n: n / g, d: d / g };
  }
  function feq(a, b) { return a.n * b.d === b.n * a.d; }
  function fval(a) { return Number(a.n) / Number(a.d); }
  function fstr(a) { return a.d === 1n ? String(a.n) : a.n + '/' + a.d; }

  var AR = {};
  '٠١٢٣٤٥٦٧٨٩'.split('').forEach(function (c, i) { AR[c] = String(i); });
  '۰۱۲۳۴۵۶۷۸۹'.split('').forEach(function (c, i) { AR[c] = String(i); });

  function clean(s) {
    s = String(s == null ? '' : s);
    s = s.replace(/[٠-٩۰-۹]/g, function (c) { return AR[c] || c; });
    s = s.replace(/[−–—]/g, '-');
    s = s.replace(/±/g, '');   /* keys are shown with ±; accept them typed */
    s = s.replace(/[×∗·]/g, '*');
    s = s.replace(/[iI]/g, 'ت');
    s = s.replace(/[٬\s]/g, '');
    s = s.replace(/[()\[\]{}]/g, '');
    s = s.replace(/^=+/, '');
    return s;
  }

  /* parse "a + bت" into {re:Fraction, im:Fraction, approx:bool} */
  function parseComplex(raw) {
    var s = clean(raw);
    if (!s) return null;
    var approx = s.indexOf('.') >= 0;
    s = s.replace(/ت\^?1/g, 'ت');            /* ت^1 == ت */
    s = s.replace(/\*ت/g, 'ت');
    var terms = [], cur = '';
    for (var i = 0; i < s.length; i++) {
      var c = s[i];
      if ((c === '+' || c === '-') && i > 0 && s[i - 1] !== '/' && s[i - 1] !== '*') { terms.push(cur); cur = c; }
      else cur += c;
    }
    terms.push(cur);
    var re = F(0n), im = F(0n);
    for (var k = 0; k < terms.length; k++) {
      var t = terms[k];
      if (!t || t === '+') continue;
      var isIm = t.indexOf('ت') >= 0;
      if (isIm) t = t.replace(/ت/g, '');
      var v;
      if (t === '' || t === '+') v = F(1n);
      else if (t === '-') v = F(-1n);
      else {
        var m = t.match(/^([+-]?)(\d+(?:\.\d+)?)(?:\/(\d+(?:\.\d+)?))?$/);
        if (!m) return null;
        var sign = m[1] === '-' ? -1n : 1n;
        var nv, dv = 1n;
        if (m[2].indexOf('.') >= 0) { var p = m[2].split('.'); dv = 10n ** BigInt(p[1].length); nv = BigInt(p[0] + p[1]); }
        else nv = BigInt(m[2]);
        if (m[3] !== undefined) {
          if (m[3].indexOf('.') >= 0) { var q = m[3].split('.'); var dd = 10n ** BigInt(q[1].length); dv = dv * BigInt(q[0] + q[1]); }
          else dv = dv * BigInt(m[3]);
        }
        v = F(sign * nv, dv);
        if (!v) return null;
      }
      if (isIm) im = F(im.n * v.d + v.n * im.d, im.d * v.d); else re = F(re.n * v.d + v.n * re.d, re.d * v.d);
    }
    return { re: re, im: im, approx: approx };
  }

  function same(a, b) {
    if (!a || !b) return false;
    if (feq(a.re, b.re) && feq(a.im, b.im)) return true;
    if (a.approx || b.approx) {
      return Math.abs(fval(a.re) - fval(b.re)) < 1e-6 && Math.abs(fval(a.im) - fval(b.im)) < 1e-6;
    }
    return false;
  }
  function samePm(a, b) {  /* ± solutions: compare magnitudes */
    if (!a || !b) return false;
    var A = { re: F(a.re.n < 0n ? -a.re.n : a.re.n, a.re.d), im: F(a.im.n < 0n ? -a.im.n : a.im.n, a.im.d), approx: a.approx };
    var B = { re: F(b.re.n < 0n ? -b.re.n : b.re.n, b.re.d), im: F(b.im.n < 0n ? -b.im.n : b.im.n, b.im.d), approx: b.approx };
    return same(A, B);
  }

  /* ---------------- scoring ---------------- */
  var state = { total: 0, ok: 0, answered: 0 };

  function arNum(n) {
    return String(n).replace(/\d/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[d]; });
  }

  function refresh() {
    var pct = state.total ? Math.round(100 * state.answered / state.total) : 0;
    var hp = document.querySelector('#hprog i');
    if (hp) hp.style.width = pct + '%';
    var hc = document.querySelector('#hprogTxt');
    if (hc) hc.textContent = arNum(state.answered) + ' / ' + arNum(state.total);
    var sb = document.querySelector('#scoreBar i');
    if (sb) sb.style.width = pct + '%';
    var sn = document.querySelector('#scoreNum');
    if (sn) sn.innerHTML = '<b>' + arNum(state.ok) + '</b> / ' + arNum(state.total);
  }

  function setStatus(q, ok, expectedText) {
    if (q.dataset.done === '1') {
      if (q.dataset.ok === '1' && !ok) { state.ok--; }
      if (q.dataset.ok !== '1' && ok) { state.ok++; }
    } else {
      state.answered++;
      if (ok) state.ok++;
    }
    q.dataset.done = '1';
    q.dataset.ok = ok ? '1' : '0';
    q.classList.toggle('good', ok);
    q.classList.toggle('bad', !ok);

    var mark = q.querySelector('.mark');
    if (!mark) { mark = document.createElement('span'); mark.className = 'mark'; q.querySelector('.q-top').appendChild(mark); }
    mark.className = 'mark ' + (ok ? 'ok' : 'no');
    mark.textContent = ok ? '✓' : '✕';

    var fb = q.querySelector('.feedback');
    if (!fb) { fb = document.createElement('div'); fb.className = 'feedback'; q.appendChild(fb); }
    fb.className = 'feedback ' + (ok ? 'ok' : 'no');
    var why = q.dataset.why || '';
    if (ok) {
      fb.innerHTML = '<span>إجابة صحيحة</span>' + (why ? '<span class="t">' + why + '</span>' : '');
    } else {
      fb.innerHTML = '<span>تحتاج مراجعة</span>' +
        (expectedText ? '<span class="t">الصواب: <span class="eq m">' + expectedText + '</span></span>' : '') +
        (why ? '<span class="t">' + why + '</span>' : '');
    }
    refresh();
  }

  /* ---------------- question binding ---------------- */
  function bindQ(q) {
    var mode = q.dataset.mode || 'expr';
    if (mode === 'mcq') {
      var inputs = q.querySelectorAll('input[type=radio]');
      Array.prototype.forEach.call(inputs, function (inp) {
        inp.addEventListener('change', function () {
          Array.prototype.forEach.call(q.querySelectorAll('.opt'), function (o) {
            o.classList.toggle('picked', o.contains(inp) && inp.checked);
          });
          var ok = inp.dataset.ok === '1';
          Array.prototype.forEach.call(q.querySelectorAll('.opt'), function (o) {
            var i2 = o.querySelector('input');
            if (i2.dataset.ok === '1') o.classList.add('right');
            else if (i2.checked) o.classList.add('wrong');
          });
          setStatus(q, ok, '');
          var sol = q.parentNode.querySelector('[data-sol="' + q.dataset.q + '"]');
          if (sol) sol.hidden = false;
        });
      });
      return;
    }
    var inp = q.querySelector('.in');
    var btn = q.querySelector('[data-act="check"]');
    if (!inp || !btn) return;
    function run() {
      var val = parseComplex(inp.value);
      var exp = parseComplex(q.dataset.answer);
      var ok = q.dataset.pm === '1' ? samePm(val, exp) : same(val, exp);
      if (!inp.value.trim()) { inp.focus(); return; }
      setStatus(q, ok, q.dataset.answer);
    }
    btn.addEventListener('click', run);
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); run(); } });
  }

  /* ---------------- step reveal ---------------- */
  function bindSteps(box) {
    var steps = Array.prototype.slice.call(box.querySelectorAll('.step'));
    var visible = parseInt(box.dataset.visible || '1', 10);
    var nextBtn = box.querySelector('[data-act="next"]');
    var allBtn = box.querySelector('[data-act="all"]');
    function paint() {
      steps.forEach(function (s, i) {
        s.classList.toggle('hidden', i >= visible);
        s.classList.toggle('is-new', i === visible - 1);
      });
      if (nextBtn) nextBtn.disabled = visible >= steps.length;
      if (allBtn) allBtn.disabled = visible >= steps.length;
    }
    if (nextBtn) nextBtn.addEventListener('click', function () { visible = Math.min(steps.length, visible + 1); paint(); });
    if (allBtn) allBtn.addEventListener('click', function () { visible = steps.length; paint(); });
    paint();
  }

  /* ---------------- public binding for the bank page ---------------- */
  window.__bindQs = function (root) {
    var qs = Array.prototype.slice.call(root.querySelectorAll('.q'));
    qs.forEach(function (q, i) { if (!q.dataset.q) q.dataset.q = 'x' + i; bindQ(q); });
    return qs.length;
  };

  /* ---------------- boot ---------------- */
  document.addEventListener('DOMContentLoaded', function () {
    state.total = window.__bindQs(document);
    refresh();

    Array.prototype.forEach.call(document.querySelectorAll('[data-steps]'), bindSteps);

    var params = new URLSearchParams(location.search);
    if (params.get('reveal') === 'all') {
      Array.prototype.forEach.call(document.querySelectorAll('[data-steps]'), function (box) {
        var all = box.querySelector('[data-act="all"]');
        if (all) all.click();
      });
    }
    if (params.get('demo') === 'answer') {
      var all = Array.prototype.slice.call(document.querySelectorAll('.q'));
      var exprs = all.filter(function (q) { return (q.dataset.mode || 'expr') !== 'mcq' && q.dataset.answer; });
      var mcqs = all.filter(function (q) { return q.dataset.mode === 'mcq'; });
      function fill(q, v) {
        var i = q.querySelector('.in');
        if (!i) return;
        i.value = v;
        i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      }
      if (exprs[0]) fill(exprs[0], exprs[0].dataset.answer);
      if (exprs[1]) fill(exprs[1], '0');
      if (mcqs[0]) {
        var o = mcqs[0].querySelector('input[data-ok="1"]');
        if (o) { o.checked = true; o.dispatchEvent(new Event('change', { bubbles: true })); }
      }
    }
  });
})();
