(function () {
  'use strict';
  // Contact form endpoint (e.g. https://formspree.io/f/xxxxxxx). Leave empty to keep the form hidden.
  var FORM_ENDPOINT = '';
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function $(id) { return document.getElementById(id); }

  // ---------- mobile menu ----------
  var mb = $('menu-btn'), hdr = document.querySelector('header.top');
  if (mb && hdr) {
    var setMenu = function (open) { hdr.classList.toggle('open', open); mb.setAttribute('aria-expanded', open ? 'true' : 'false'); };
    mb.addEventListener('click', function () { setMenu(!hdr.classList.contains('open')); });
    document.querySelectorAll('nav.links a').forEach(function (a) { a.addEventListener('click', function () { setMenu(false); }); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setMenu(false); });
  }

  // ---------- current section in the nav ----------
  var links = {};
  document.querySelectorAll('nav.links a').forEach(function (a) {
    var h = a.getAttribute('href') || '';
    if (h.charAt(0) === '#') links[h.slice(1)] = a;
  });
  if ('IntersectionObserver' in window && Object.keys(links).length) {
    var so = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        Object.keys(links).forEach(function (k) { links[k].removeAttribute('aria-current'); });
        if (links[e.target.id]) links[e.target.id].setAttribute('aria-current', 'true');
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    document.querySelectorAll('section.block').forEach(function (s) { so.observe(s); });
  }

  // ---------- copy email ----------
  var copy = $('copy'), mail = $('mail');
  if (copy && mail) {
    copy.addEventListener('click', function () {
      var text = mail.textContent.trim();
      var done = function (msg) { copy.textContent = msg; setTimeout(function () { copy.textContent = 'Copy'; }, 1800); };
      var select = function () {
        var r = document.createRange(); r.selectNodeContents(mail);
        var s = window.getSelection(); s.removeAllRanges(); s.addRange(r); done('Selected');
      };
      try { navigator.clipboard.writeText(text).then(function () { done('Copied'); }, select); } catch (e) { select(); }
    });
  }

  // ---------- contact form (only when an endpoint is set) ----------
  var form = $('cform');
  if (form && FORM_ENDPOINT) {
    form.hidden = false;
    var st = $('cf-status');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var n = $('cf-name'), em = $('cf-email'), m = $('cf-msg');
      if (!n.value.trim() || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em.value) || !m.value.trim()) {
        st.textContent = 'Add your name, a valid email address and a message.'; return;
      }
      st.textContent = 'Sending…';
      fetch(FORM_ENDPOINT, { method: 'POST', headers: { 'Accept': 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: n.value, email: em.value, message: m.value }) })
        .then(function (r) { if (!r.ok) throw 0; form.reset(); st.textContent = 'Sent. I will reply by email.'; })
        .catch(function () { st.textContent = 'The message could not be sent. Please email me directly.'; });
    });
  }

  // ---------- computed axial lithography, top view ----------
  // Target: a gear cross-section inside the vial. Forward-project it (Radon transform),
  // apply a ramp filter, clamp negatives (light cannot be negative), then back-project
  // one angle at a time. Resin "cures" where the accumulated dose passes a threshold.
  var cv = $('cal');
  if (!cv) return;
  var ctx = cv.getContext('2d');
  var N = 168, R = N / 2, A = 90;                  // grid, vial radius (px), projection angles over 180°
  var target = new Float32Array(N * N), inside = new Uint8Array(N * N);
  var i, x, y, a;
  for (y = 0; y < N; y++) for (x = 0; x < N; x++) {
    var dx = x - R + 0.5, dy = y - R + 0.5, r = Math.hypot(dx, dy), th = Math.atan2(dy, dx);
    var k = y * N + x;
    inside[k] = r < R - 1 ? 1 : 0;
    var tooth = Math.cos(12 * th) > 0.15 ? 1 : 0;            // 12 teeth
    var outer = tooth ? 0.66 * R : 0.55 * R;
    var key = Math.abs(dx) < 0.05 * R && dy < 0 && dy > -0.27 * R;  // keyway
    target[k] = (r < outer && r > 0.2 * R && !key) ? 1 : 0;
  }
  var L = N, half = L / 2;                          // detector bins
  var cosT = new Float32Array(A), sinT = new Float32Array(A);
  for (a = 0; a < A; a++) { var t = Math.PI * a / A; cosT[a] = Math.cos(t); sinT[a] = Math.sin(t); }
  var proj = [];                                    // filtered, clamped projections
  var kernel = [], KW = 40;                         // Ram-Lak spatial kernel
  for (i = -KW; i <= KW; i++) kernel.push(i === 0 ? 0.25 : (i % 2 ? -1 / (Math.PI * Math.PI * i * i) : 0));
  for (a = 0; a < A; a++) {
    var p = new Float32Array(L);
    for (y = 0; y < N; y++) for (x = 0; x < N; x++) {
      if (!target[y * N + x]) continue;
      var s = (x - R + 0.5) * cosT[a] + (y - R + 0.5) * sinT[a] + half;
      var b = s | 0, f = s - b;
      if (b >= 0 && b < L - 1) { p[b] += 1 - f; p[b + 1] += f; }
    }
    var q = new Float32Array(L);
    for (i = 0; i < L; i++) {
      var acc = 0;
      for (var j = -KW; j <= KW; j++) { var m = i - j; if (m >= 0 && m < L) acc += p[m] * kernel[j + KW]; }
      q[i] = acc > 0 ? acc : 0;
    }
    proj.push(q);
  }
  // full-rotation dose, to choose a threshold that reproduces the target best
  function backproject(dose, a) {
    var q = proj[a];
    for (var y = 0; y < N; y++) for (var x = 0; x < N; x++) {
      var k = y * N + x; if (!inside[k]) continue;
      var s = (x - R + 0.5) * cosT[a] + (y - R + 0.5) * sinT[a] + half;
      var b = s | 0, f = s - b;
      if (b >= 0 && b < L - 1) dose[k] += q[b] * (1 - f) + q[b + 1] * f;
    }
  }
  var full = new Float32Array(N * N);
  for (a = 0; a < A; a++) backproject(full, a);
  // threshold: the dose level that misclassifies the fewest voxels
  var mx = 0;
  for (i = 0; i < N * N; i++) if (inside[i] && full[i] > mx) mx = full[i];
  var thr = mx / 2, best = Infinity;
  for (var tt = 1; tt < 200; tt++) {
    var t0 = mx * tt / 200, err = 0;
    for (i = 0; i < N * N; i++) if (inside[i] && ((full[i] >= t0) !== (target[i] === 1))) err++;
    if (err < best) { best = err; thr = t0; }
  }

  var dose = new Float32Array(N * N), step = 0, raf = 0, last = 0, done = false;
  var img = ctx.createImageData(N, N), off = document.createElement('canvas');
  off.width = off.height = N;
  var offx = off.getContext('2d');
  var read = $('cal-read');

  function color(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  function hex(c) {
    var m = /^#?([0-9a-f]{6})$/i.exec(c);
    if (!m) return [91, 52, 214];
    var n = parseInt(m[1], 16); return [n >> 16 & 255, n >> 8 & 255, n & 255];
  }

  function size() {
    var w = cv.getBoundingClientRect().width || 400, d = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(w * d); cv.height = Math.round(w * d);
  }

  function draw() {
    var W = cv.width, s = W / N, hot = hex(color('--hot')), ink = hex(color('--ink'));
    var px = img.data;
    for (var k = 0; k < N * N; k++) {
      var o = k * 4;
      if (!inside[k]) { px[o + 3] = 0; continue; }
      var v = dose[k] / thr;
      var c = Math.max(0, Math.min(1, (v - 0.94) / 0.12));   // cured fraction, soft edge
      var g = Math.min(1, v) * Math.min(1, v) * 150 / 255;   // light glow before curing
      var al = c + (1 - c) * g;
      if (al <= 0) { px[o + 3] = 0; continue; }
      var w = c / al;
      px[o] = ink[0] * w + hot[0] * (1 - w); px[o + 1] = ink[1] * w + hot[1] * (1 - w); px[o + 2] = ink[2] * w + hot[2] * (1 - w);
      px[o + 3] = Math.round(al * 255);
    }
    offx.putImageData(img, 0, 0);
    ctx.clearRect(0, 0, W, W);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(off, 0, 0, W, W);
    // vial wall
    ctx.strokeStyle = color('--faint'); ctx.lineWidth = Math.max(1, W / 300);
    ctx.beginPath(); ctx.arc(W / 2, W / 2, (R - 1) * s, 0, Math.PI * 2); ctx.stroke();
    // current projection: parallel rays across the vial, brightness from the pattern
    if (!done && step > 0) {
      var a = (step - 1) % A, ca = cosT[a], sa = sinT[a], q = proj[a], qmax = 0;
      for (var i = 0; i < L; i++) if (q[i] > qmax) qmax = q[i];
      ctx.lineWidth = s * 1.15;
      for (var bnum = 0; bnum < L; bnum++) {
        var off2 = bnum - half; if (Math.abs(off2) > R - 2 || q[bnum] <= 0) continue;
        var len = Math.sqrt(Math.max(0, (R - 1) * (R - 1) - off2 * off2));
        var cx = W / 2 + off2 * ca * s, cy = W / 2 + off2 * sa * s;
        ctx.strokeStyle = 'rgba(' + hot.join(',') + ',' + (0.3 * q[bnum] / qmax).toFixed(3) + ')';
        ctx.beginPath(); ctx.moveTo(cx + sa * len * s, cy - ca * len * s); ctx.lineTo(cx - sa * len * s, cy + ca * len * s); ctx.stroke();
      }
    }
    if (read) read.textContent = 'θ = ' + Math.round(Math.min(step, A) * 180 / A) + '°' + (done ? ', cured' : '');
  }

  function finish() { dose.set(full); step = A; done = true; draw(); }
  function frame(t) {
    if (t - last > 55) {
      last = t;
      if (step < A) { backproject(dose, step); step++; }
      else { done = true; draw(); return; }
      draw();
    }
    raf = requestAnimationFrame(frame);
  }
  function play() {
    cancelAnimationFrame(raf); dose.fill(0); step = 0; done = false; last = 0;
    if (reduce) { finish(); return; }
    raf = requestAnimationFrame(frame);
  }
  size(); finish();                                   // rests on the cured part until it is seen
  var started = false;
  if ('IntersectionObserver' in window && !reduce) {
    new IntersectionObserver(function (es, ob) {
      if (es[0].isIntersecting && !started) { started = true; ob.disconnect(); play(); }
    }, { threshold: 0.5 }).observe(cv);
  }
  var rp = $('cal-replay'); if (rp) rp.addEventListener('click', function () { reduce = false; play(); });
  var rt; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { size(); draw(); }, 120); });
  if (window.matchMedia) window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', draw);
})();
