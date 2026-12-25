(function () {
  'use strict';
  // Contact form endpoint (e.g. https://formspree.io/f/xxxxxxx). Leave empty to keep the form hidden.
  var FORM_ENDPOINT = '';
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var root = document.documentElement;
  function $(id) { return document.getElementById(id); }

  // ---------- theme: follows the visitor's clock unless they pick one ----------
  function clockTheme() { var h = new Date().getHours(); return (h >= 19 || h < 7) ? 'dark' : 'light'; }
  function chosen() { try { var t = sessionStorage.getItem('theme'); return t === 'dark' || t === 'light' ? t : null; } catch (e) { return null; } }
  function applyTheme(t, animate) {
    if (animate && !reduce) { document.body.classList.add('theming'); setTimeout(function () { document.body.classList.remove('theming'); }, 450); }
    root.setAttribute('data-theme', t);
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', t === 'dark' ? '#0E1318' : '#FAFAF8');
    var b = $('theme-btn');
    if (b) { var l = t === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'; b.setAttribute('aria-label', l); b.title = l; }
    document.dispatchEvent(new Event('themechange'));
  }
  applyTheme(chosen() || clockTheme(), false);
  var tb = $('theme-btn');
  if (tb) tb.addEventListener('click', function () {
    var t = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    try { sessionStorage.setItem('theme', t); } catch (e) {}
    applyTheme(t, true);
  });
  setInterval(function () { if (!chosen()) { var t = clockTheme(); if (t !== root.getAttribute('data-theme')) applyTheme(t, true); } }, 300000);

  // ---------- header: clear while over the opening chamber ----------
  var opening = document.querySelector('.opening'), bar = document.querySelector('header.top');
  if (opening && bar && 'IntersectionObserver' in window) {
    var headObs = new IntersectionObserver(function (es) { bar.classList.toggle('over', es[0].isIntersecting); }, { rootMargin: '-64px 0px 0px 0px' });
    headObs.observe(opening);
  } else if (bar) bar.classList.remove('over');

  // ---------- publications: show each year once ----------
  var prevYr = '';
  document.querySelectorAll('.pubs .pub').forEach(function (li) {
    var y = li.querySelector('.yr'); if (!y) return;
    var v = y.textContent.trim(); li.classList.toggle('same', v === prevYr); prevYr = v;
  });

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
    if (h.charAt(0) === '#' && !a.classList.contains('nav-cta')) links[h.slice(1)] = a;
  });
  if ('IntersectionObserver' in window && Object.keys(links).length) {
    var navObs = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        Object.keys(links).forEach(function (k) { links[k].removeAttribute('aria-current'); });
        if (links[e.target.id]) links[e.target.id].setAttribute('aria-current', 'true');
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    document.querySelectorAll('section.block').forEach(function (s) { navObs.observe(s); });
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

  // ---------- the printer window: computed axial lithography, top view ----------
  // The target shape is forward-projected (Radon transform), ramp-filtered and clamped
  // (light cannot be negative), then back-projected one angle at a time. Resin cures
  // where the accumulated dose passes the threshold that best reproduces the target.
  var cv = $('cal');
  if (!cv) return;
  var ctx = cv.getContext('2d');
  var N = 176, R = N / 2, A = 90, L = N, half = L / 2;
  var inside = new Uint8Array(N * N), i, x, y, a;
  for (y = 0; y < N; y++) for (x = 0; x < N; x++) inside[y * N + x] = Math.hypot(x - R + 0.5, y - R + 0.5) < R - 1 ? 1 : 0;
  var cosT = new Float32Array(A), sinT = new Float32Array(A);
  for (a = 0; a < A; a++) { var t = Math.PI * a / A; cosT[a] = Math.cos(t); sinT[a] = Math.sin(t); }
  var KW = 48, kernel = [];
  for (i = -KW; i <= KW; i++) kernel.push(i === 0 ? 0.25 : (i % 2 ? -1 / (Math.PI * Math.PI * i * i) : 0));

  // shapes are drawn on a small canvas, then read back as a binary mask
  var mk = document.createElement('canvas'); mk.width = mk.height = N;
  var mx = mk.getContext('2d', { willReadFrequently: true });
  var shapes = {
    gear: function (g) {
      g.beginPath();
      for (var k = 0; k <= 720; k++) {
        var th = k / 720 * Math.PI * 2, r = (Math.cos(12 * th) > 0.15 ? 0.66 : 0.55) * R;
        g.lineTo(R + r * Math.cos(th), R + r * Math.sin(th));
      }
      g.closePath(); g.moveTo(R + 0.2 * R, R); g.arc(R, R, 0.2 * R, 0, Math.PI * 2, true);
      g.fill('evenodd');
      g.clearRect(R - 0.05 * R, R - 0.27 * R, 0.1 * R, 0.08 * R);
    },
    mesh: function (g) {     // diamond strands of the printed hernia mesh
      g.save(); g.beginPath(); g.arc(R, R, 0.7 * R, 0, Math.PI * 2); g.clip();
      g.lineWidth = N * 0.032;
      var sp = N * 0.15;
      for (var c = -2 * N; c < 2 * N; c += sp) {
        g.beginPath(); g.moveTo(c, 0); g.lineTo(c + N, N); g.stroke();
        g.beginPath(); g.moveTo(c + N, 0); g.lineTo(c, N); g.stroke();
      }
      g.restore();
      g.lineWidth = N * 0.04; g.beginPath(); g.arc(R, R, 0.7 * R, 0, Math.PI * 2); g.stroke();
    },
    lattice: function (g) {  // honeycomb lattice inside a ring
      g.save(); g.beginPath(); g.arc(R, R, 0.68 * R, 0, Math.PI * 2); g.clip();
      g.lineWidth = N * 0.028;
      var s = N * 0.085, w = Math.sqrt(3) * s;
      for (var row = -1; row < N / (1.5 * s) + 1; row++) for (var col = -1; col < N / w + 1; col++) {
        var cx = col * w + (row % 2 ? w / 2 : 0), cy = row * 1.5 * s;
        g.beginPath();
        for (var k = 0; k < 6; k++) { var an = Math.PI / 6 + k * Math.PI / 3; g.lineTo(cx + s * Math.cos(an), cy + s * Math.sin(an)); }
        g.closePath(); g.stroke();
      }
      g.restore();
      g.lineWidth = N * 0.05; g.beginPath(); g.arc(R, R, 0.68 * R, 0, Math.PI * 2); g.stroke();
    },
    mono: function (g) {     // monogram in the display face, inside a fine ring
      g.font = '500 ' + Math.round(N * 0.46) + 'px "Bodoni Moda", Didot, Georgia, serif';
      g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      var m = g.measureText('AT'), h = (m.actualBoundingBoxAscent || N * 0.32) - (m.actualBoundingBoxDescent || 0);
      g.fillText('AT', R, R + h / 2);
      g.lineWidth = N * 0.018; g.lineJoin = 'round'; g.strokeText('AT', R, R + h / 2);   // thicken the hairlines so they cure
      g.lineWidth = N * 0.026; g.beginPath(); g.arc(R, R, 0.72 * R, 0, Math.PI * 2); g.stroke();
    }
  };
  var cache = {};
  function back(dose, proj, a) {
    var q = proj[a];
    for (var y = 0; y < N; y++) for (var x = 0; x < N; x++) {
      var k = y * N + x; if (!inside[k]) continue;
      var s = (x - R + 0.5) * cosT[a] + (y - R + 0.5) * sinT[a] + half, b = s | 0, f = s - b;
      if (b >= 0 && b < L - 1) dose[k] += q[b] * (1 - f) + q[b + 1] * f;
    }
  }
  function build(name) {
    if (cache[name]) return cache[name];
    mx.setTransform(1, 0, 0, 1, 0, 0); mx.clearRect(0, 0, N, N); mx.fillStyle = '#000'; mx.strokeStyle = '#000';
    shapes[name](mx);
    var d = mx.getImageData(0, 0, N, N).data, target = new Uint8Array(N * N);
    for (i = 0; i < N * N; i++) target[i] = d[i * 4 + 3] > 127 && inside[i] ? 1 : 0;
    var proj = [];
    for (a = 0; a < A; a++) {
      var p = new Float32Array(L);
      for (y = 0; y < N; y++) for (x = 0; x < N; x++) {
        if (!target[y * N + x]) continue;
        var s = (x - R + 0.5) * cosT[a] + (y - R + 0.5) * sinT[a] + half, b = s | 0, f = s - b;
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
    var full = new Float32Array(N * N);
    for (a = 0; a < A; a++) back(full, proj, a);
    var top = 0;
    for (i = 0; i < N * N; i++) if (inside[i] && full[i] > top) top = full[i];
    var thr = top / 2, best = Infinity;
    for (var tt = 1; tt < 240; tt++) {
      var t0 = top * tt / 240, err = 0;
      for (i = 0; i < N * N; i++) if (inside[i] && ((full[i] >= t0) !== (target[i] === 1))) err++;
      if (err < best) { best = err; thr = t0; }
    }
    return (cache[name] = { proj: proj, full: full, thr: thr });
  }

  var job = null, dose = new Float32Array(N * N), step = 0, raf = 0, last = 0, done = true;
  var img = ctx.createImageData(N, N), off = document.createElement('canvas');
  off.width = off.height = N;
  var offx = off.getContext('2d');
  var panel = cv.closest('.printer') || root;
  var read = $('p-read'), state = $('p-state'), stEl = $('p-st');

  function css(name) { return getComputedStyle(panel).getPropertyValue(name).trim(); }
  function rgb(c, fb) {
    var m = /^#?([0-9a-f]{6})$/i.exec(c);
    if (!m) return fb;
    var n = parseInt(m[1], 16); return [n >> 16 & 255, n >> 8 & 255, n & 255];
  }
  function size() {
    var w = cv.getBoundingClientRect().width || 400, d = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(w * d); cv.height = Math.round(w * d);
  }

  function draw() {
    var W = cv.width, s = W / N, light = rgb(css('--p-light'), [139, 107, 255]), cure = rgb(css('--p-cure'), [238, 242, 245]);
    var lineC = css('--p-line') || '#253039', textC = css('--p-text') || '#8E9AA4';
    var px = img.data, thr = job.thr, k, o;
    for (k = 0; k < N * N; k++) {
      o = k * 4;
      if (!inside[k]) { px[o + 3] = 0; continue; }
      var v = dose[k] / thr;
      var c = Math.max(0, Math.min(1, (v - 0.94) / 0.12));
      var g = Math.min(1, v); g = g * g * 0.62;
      var al = c + (1 - c) * g;
      if (al <= 0) { px[o + 3] = 0; continue; }
      var w = c / al;
      px[o] = cure[0] * w + light[0] * (1 - w); px[o + 1] = cure[1] * w + light[1] * (1 - w); px[o + 2] = cure[2] * w + light[2] * (1 - w);
      px[o + 3] = Math.round(al * 255);
    }
    offx.putImageData(img, 0, 0);
    ctx.clearRect(0, 0, W, W);
    var sc = 0.86, cx = W / 2, rr = (R - 1) * s * sc;   // vial at 86% so the angle scale fits around it
    ctx.save(); ctx.translate(cx, cx); ctx.scale(sc, sc); ctx.translate(-cx, -cx);
    ctx.imageSmoothingEnabled = true; ctx.drawImage(off, 0, 0, W, W);
    ctx.restore();
    // vial wall and angle scale
    ctx.strokeStyle = lineC; ctx.lineWidth = Math.max(1, W / 320);
    ctx.beginPath(); ctx.arc(cx, cx, rr, 0, Math.PI * 2); ctx.stroke();
    for (var dg = 0; dg < 360; dg += 5) {
      var an = dg * Math.PI / 180, r0 = rr + W * 0.025, r1 = r0 + (dg % 30 ? W * 0.012 : W * 0.026);
      ctx.beginPath(); ctx.moveTo(cx + r0 * Math.cos(an), cx + r0 * Math.sin(an)); ctx.lineTo(cx + r1 * Math.cos(an), cx + r1 * Math.sin(an)); ctx.stroke();
    }
    if (!done && step > 0) {
      // current projection: parallel rays across the vial, brightness from the pattern
      var a = step - 1, ca = cosT[a], sa = sinT[a], q = job.proj[a], qmax = 0, b;
      for (b = 0; b < L; b++) if (q[b] > qmax) qmax = q[b];
      ctx.lineWidth = s * sc * 1.15;
      for (b = 0; b < L; b++) {
        var o2 = (b - half) * sc; if (Math.abs(o2) > (R - 2) * sc || q[b] <= 0) continue;
        var len = Math.sqrt(Math.max(0, rr * rr / (s * s) - o2 * o2));
        var px0 = cx + o2 * ca * s, py0 = cx + o2 * sa * s;
        ctx.strokeStyle = 'rgba(' + light.join(',') + ',' + (0.32 * q[b] / qmax).toFixed(3) + ')';
        ctx.beginPath(); ctx.moveTo(px0 + sa * len * s, py0 - ca * len * s); ctx.lineTo(px0 - sa * len * s, py0 + ca * len * s); ctx.stroke();
      }
    }
    // projector direction marker on the scale
    var mr = rr + W * 0.065, ma = Math.min(step, A) * Math.PI / A - Math.PI / 2;
    ctx.fillStyle = done ? textC : 'rgb(' + light.join(',') + ')';
    ctx.beginPath(); ctx.arc(cx + mr * Math.cos(ma), cx + mr * Math.sin(ma), W * 0.011, 0, Math.PI * 2); ctx.fill();
    if (read) read.textContent = 'θ ' + Math.round(Math.min(step, A) * 180 / A) + '°';
    if (state) state.textContent = done ? 'Cured' : 'Exposing';
    if (stEl) stEl.classList.toggle('done', done);
  }

  function frame(t) {
    if (t - last > 45) {
      last = t;
      if (step < A) { back(dose, job.proj, step); step++; }
      if (step >= A) { done = true; draw(); return; }
      draw();
    }
    raf = requestAnimationFrame(frame);
  }
  function print(name, animate) {
    cancelAnimationFrame(raf);
    job = build(name);
    document.querySelectorAll('.p-shapes button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.shape === name ? 'true' : 'false'); });
    if (!animate || reduce) { dose.set(job.full); step = A; done = true; draw(); return; }
    dose.fill(0); step = 0; done = false; last = 0;
    raf = requestAnimationFrame(frame);
  }
  var started = false, first = 'mono';
  function begin() {
    size(); print(first, false);                      // rests on the cured part until it is seen
    if ('IntersectionObserver' in window && !reduce) {
      var calObs = new IntersectionObserver(function (es) {
        if (es[0].isIntersecting && !started) { started = true; calObs.disconnect(); print(first, true); }
      }, { threshold: 0.4 });
      calObs.observe(cv);
    }
  }
  if (document.fonts && document.fonts.load) {
    var go1 = false, once = function () { if (!go1) { go1 = true; begin(); } };
    document.fonts.load('500 40px "Bodoni Moda"').then(once, once); setTimeout(once, 1500);
  } else begin();
  document.querySelectorAll('.p-shapes button').forEach(function (b) {
    b.addEventListener('click', function () { started = true; print(b.dataset.shape, true); });
  });
  var rt; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { size(); draw(); }, 120); });
  document.addEventListener('themechange', function () { if (job) draw(); });
})();
