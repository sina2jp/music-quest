/* 00-core.js */
/* Music Quest — core: namespace, helpers, storage, progress, router, top bar. */
(function () {
  'use strict';
  var G = window;
  var MQ = (G.MQ = G.MQ || {});
  MQ.version = '202611270900';
  MQ.app = 'music';
  MQ.speed = 1; // tests raise this to run rhythm items faster

  // ---------- small helpers ----------
  MQ.$ = function (sel, root) { return (root || document).querySelector(sel); };
  MQ.$$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  MQ.clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  MQ.rand = function (n) { return Math.floor(Math.random() * n); };
  MQ.pick = function (a) { return a[Math.floor(Math.random() * a.length)]; };
  MQ.shuffle = function (a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; };
  MQ.sample = function (a, n) { return MQ.shuffle(a).slice(0, n); };
  MQ.uid = function (p) { return (p || 'id') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7); };
  MQ.sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  MQ.pad2 = function (n) { return (n < 10 ? '0' : '') + n; };
  MQ.today = function (d) { d = d || new Date(); return d.getFullYear() + '-' + MQ.pad2(d.getMonth() + 1) + '-' + MQ.pad2(d.getDate()); };
  MQ.parseDay = function (s) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
  MQ.daysUntil = function (s) { var d = MQ.parseDay(s); if (!d) return null; var t = MQ.parseDay(MQ.today()); return Math.round((d - t) / 864e5); };
  /** join texts, keeping at most 2 sentences */
  MQ.two = function (a, b) { var s = ((a || '') + ' ' + (b || '')).trim().split(/(?<=[.!?])\s+/).filter(Boolean); return s.slice(0, 2).join(' '); };
  /** words that change with the look (Starlit Grove uses no game names) */
  MQ.WORDS = { skulltula: ['Gold Skulltula', 'Golden Beetle'], skulltulas: ['Gold Skulltulas', 'Golden Beetles'], market: ['Hyrule Market', 'Grove Market'], navi: ['Navi', 'Glim'], fairy: ['fairy', 'firefly'] };
  MQ.word = function (k) { var w = MQ.WORDS[k]; if (!w) return k; return MQ.P && MQ.P.settings.look === 'grove' ? w[1] : w[0]; };
  MQ.esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

  /** h('div.cls', {attrs/on*}, children) — tiny DOM builder. */
  MQ.h = function (tag, attrs, kids) {
    var m = /^([a-z0-9]+)?((?:[.#][\w-]+)*)$/i.exec(tag) || [];
    var el = document.createElement(m[1] || 'div');
    (m[2] || '').replace(/([.#])([\w-]+)/g, function (_, t, v) { if (t === '.') el.classList.add(v); else el.id = v; });
    if (attrs && (typeof attrs !== 'object' || attrs.nodeType || Array.isArray(attrs))) { kids = attrs; attrs = null; }
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'class') String(v).split(/\s+/).forEach(function (c) { if (c) el.classList.add(c); });
      else if (k === 'style' && typeof v === 'object') Object.keys(v).forEach(function (s) { if (s.indexOf('--') === 0) el.style.setProperty(s, v[s]); else el.style[s] = v[s]; });
      else if (k === 'text') el.textContent = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k.indexOf('on') === 0 && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    });
    MQ.append(el, kids);
    return el;
  };
  MQ.append = function (el, kids) {
    if (kids == null || kids === false) return el;
    if (!Array.isArray(kids)) kids = [kids];
    kids.forEach(function (k) {
      if (k == null || k === false) return;
      if (Array.isArray(k)) return MQ.append(el, k);
      el.appendChild(k.nodeType ? k : document.createTextNode(String(k)));
    });
    return el;
  };
  MQ.svg = function (markup, cls) { var d = document.createElement('div'); d.className = 'svgwrap' + (cls ? ' ' + cls : ''); d.innerHTML = markup; return d; };

  // ---------- events ----------
  var bus = {};
  MQ.on = function (ev, fn) { (bus[ev] = bus[ev] || []).push(fn); return function () { bus[ev] = (bus[ev] || []).filter(function (f) { return f !== fn; }); }; };
  MQ.emit = function (ev, data) { (bus[ev] || []).slice().forEach(function (f) { try { f(data); } catch (e) { MQ.logError(e); } }); };
  MQ.errors = [];
  MQ.logError = function (e) { try { MQ.errors.push(String(e && (e.stack || e.message) || e)); if (MQ.errors.length > 50) MQ.errors.shift(); console.error(e); } catch (x) {} };

  // ---------- storage (falls back to memory in sandboxed previews) ----------
  var mem = {};
  var ls = null;
  try { ls = G.localStorage; var k = '__mq_probe'; ls.setItem(k, '1'); ls.removeItem(k); } catch (e) { ls = null; }
  MQ.storageOK = !!ls;
  MQ.store = {
    get: function (key, dflt) {
      try { var v = ls ? ls.getItem(key) : (key in mem ? mem[key] : null); return v == null ? dflt : JSON.parse(v); } catch (e) { return dflt; }
    },
    set: function (key, val) {
      var s = JSON.stringify(val);
      try { if (ls) ls.setItem(key, s); else mem[key] = s; } catch (e) { mem[key] = s; }
    },
    remove: function (key) { try { if (ls) ls.removeItem(key); else delete mem[key]; } catch (e) {} },
    raw: function (key) { try { return ls ? ls.getItem(key) : (key in mem ? mem[key] : null); } catch (e) { return null; } },
  };

  // ---------- progress (musicQuest.v1) ----------
  var KEY = 'musicQuest.v1';
  function fresh() {
    return {
      v: 1, created: new Date().toISOString(), nickname: null,
      settings: { look: 'hyrule', names: 'letters', music: true, sfx: true, recorderChart: 'baroque', hand: 'right', latencyMs: 0, mic: false, midi: true, pin: null },
      path: { lessons: {}, levels: {}, placement: null },
      srs: {}, notes: {},
      recorder: { belts: {}, lessons: {} },
      songs: [],
      practice: { days: {}, pieces: {}, signoffs: {}, secs: {}, months: {} },
      secrets: { found: {} },
      stats: { lessons: 0, bosses: 0, correct: 0, comebacks: 0, practiceDays: 0, tapsPerfect: 0, recordings: 0, notesPlayed: 0 },
      seen: {},
    };
  }
  MQ.load = function () {
    var p = MQ.store.get(KEY, null);
    var f = fresh();
    if (!p || typeof p !== 'object') return f;
    Object.keys(f).forEach(function (k) {
      if (p[k] == null) p[k] = f[k];
      else if (f[k] && typeof f[k] === 'object' && !Array.isArray(f[k]) && p[k] && typeof p[k] === 'object') Object.keys(f[k]).forEach(function (j) { if (p[k][j] == null) p[k][j] = f[k][j]; });
    });
    return p;
  };
  MQ.P = null; // the progress object
  MQ.save = function () { if (MQ.P && !MQ.staleProgress) MQ.store.set(KEY, MQ.P); MQ.emit('saved'); };
  MQ.resetProgress = function () { MQ.P = fresh(); MQ.save(); };
  MQ.progressKey = KEY;

  // ---------- router ----------
  MQ.screens = {};
  var stack = [];
  var current = null;
  MQ.current = function () { return current; };
  MQ.go = function (name, params, opts) {
    opts = opts || {};
    if (!MQ.screens[name]) { MQ.logError(new Error('no screen ' + name)); name = 'home'; }
    if (current && !opts.back) {
      if (opts.replace) { /* keep stack as is */ } else stack.push({ name: current.name, params: current.params });
    }
    render(name, params || {});
  };
  MQ.back = function () {
    if (current && current.onBack && current.onBack() === false) return;
    var prev = stack.pop();
    if (!prev) prev = { name: 'home', params: {} };
    render(prev.name, prev.params, true);
  };
  MQ.home = function () { stack = []; render('home', {}, true); };
  MQ.refresh = function () { if (current) render(current.name, current.params, true); };
  function render(name, params, isBack) {
    if (current && current.cleanup) { try { current.cleanup(); } catch (e) { MQ.logError(e); } }
    MQ.emit('leave', current);
    var root = MQ.$('#screen');
    root.innerHTML = '';
    var spec;
    try { spec = MQ.screens[name](params) || {}; }
    catch (e) { MQ.logError(e); spec = { el: MQ.h('div.card', [MQ.h('p.say', 'Oops. Let us go home.')]), title: 'Oops' }; }
    spec.name = name; spec.params = params;
    current = spec;
    root.setAttribute('data-screen', name);
    root.setAttribute('data-kid', spec.parent ? '0' : '1');
    root.className = 'screen' + (spec.cls ? ' ' + spec.cls : '');
    if (spec.el) root.appendChild(spec.el);
    MQ.topbar(spec);
    MQ.setScene(spec.bg || 'kokiri');
    if (spec.music !== undefined) MQ.audio && MQ.audio.bgm(spec.music);
    try { root.scrollTop = 0; G.scrollTo(0, 0); } catch (e) {}
    if (spec.mounted) setTimeout(function () { try { spec.mounted(); } catch (e) { MQ.logError(e); } }, 0);
    MQ.emit('screen', spec);
  }

  // ---------- scene background ----------
  MQ.setScene = function (placeId) {
    var bgEl = MQ.$('#scene');
    if (!bgEl || !MQ.art) return;
    var url = MQ.art.place(placeId);
    if (bgEl.getAttribute('data-place') === placeId + '|' + url) return;
    bgEl.setAttribute('data-place', placeId + '|' + url);
    bgEl.style.backgroundImage = url ? 'url("' + url + '")' : '';
  };

  // ---------- top bar ----------
  MQ.topbar = function (spec) {
    var tb = MQ.$('#topbar');
    tb.innerHTML = '';
    var isHome = spec.name === 'home' || spec.name === 'welcome';
    var back = MQ.h('button.tb-back', { 'aria-label': 'Back', title: 'Back', onclick: function () { MQ.audio && MQ.audio.sfx('back'); MQ.back(); } }, '‹');
    if (isHome) back.style.visibility = 'hidden';
    var title = MQ.h('div.tb-title', spec.title || 'Music Quest');
    var wallet = MQ.h('div.tb-wallet', { 'data-wallet': '1' });
    var gear = MQ.h('button.tb-gear', { 'aria-label': 'Settings', title: 'Settings', onclick: function () { MQ.audio && MQ.audio.sfx('tap'); MQ.go('settings'); } }, MQ.svg('<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path fill="#3e2716" d="M19.4 13a7.6 7.6 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 0 0-1.7-1l-.4-2.6h-4l-.4 2.6a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.5L4.6 11a7.6 7.6 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7.4 7.4 0 0 0 1.7 1l.4 2.6h4l.4-2.6a7.4 7.4 0 0 0 1.7-1l2.5 1 2-3.5zM12 15.5A3.5 3.5 0 1 1 12 8.5a3.5 3.5 0 0 1 0 7z"/></svg>', 'gearsvg'));
    if (spec.name === 'settings' || spec.parent) gear.style.visibility = 'hidden';
    MQ.append(tb, [back, title, wallet, gear]);
    if (MQ.wallet) MQ.wallet.mountCounter(wallet);
  };

  // ---------- toast ----------
  MQ.toast = function (text, ms) {
    var t = MQ.h('div.toast', { role: 'status' }, text);
    document.body.appendChild(t);
    setTimeout(function () { t.classList.add('show'); }, 10);
    setTimeout(function () { t.classList.remove('show'); setTimeout(function () { t.remove(); }, 300); }, ms || 2200);
  };

  // ---------- modal (used by PIN pad and confirmations) ----------
  MQ.modal = function (content, opts) {
    opts = opts || {};
    var wrap = MQ.h('div.modal', { role: 'dialog', 'aria-modal': 'true' });
    var box = MQ.h('div.modal-box' + (opts.wide ? '.wide' : ''), content);
    wrap.appendChild(box);
    document.body.appendChild(wrap);
    var api = { el: box, close: function () { wrap.remove(); if (opts.onClose) opts.onClose(); } };
    if (opts.dismiss !== false) wrap.addEventListener('click', function (e) { if (e.target === wrap) api.close(); });
    return api;
  };
})();

/* 01-audio.js */
/* Music Quest — audio: WebAudio instruments (soft piano, recorder, ocarina, harp, voice, bell), drums, metronome. */
(function () {
  'use strict';
  var MQ = window.MQ;
  var AC = window.AudioContext || window.webkitAudioContext;
  var ctx = null, master = null, comp = null, noiseBuf = null, waves = {};
  var A = (MQ.audio = {});
  A.ready = false;
  A.mf = function (m) { return 440 * Math.pow(2, (m - 69) / 12); };

  function ensure() {
    if (ctx) return ctx;
    if (!AC) return null;
    try { ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { try { ctx = new AC(); } catch (x) { return null; } }
    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;
    master = ctx.createGain(); master.gain.value = 0.8;
    master.connect(comp); comp.connect(ctx.destination);
    var n = ctx.sampleRate * 1.5; noiseBuf = ctx.createBuffer(1, n, ctx.sampleRate);
    var d = noiseBuf.getChannelData(0); for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    function wave(h) { var re = new Float32Array(h.length), im = new Float32Array(h); return ctx.createPeriodicWave(re, im, { disableNormalization: false }); }
    waves.piano = wave([0, 1, 0.45, 0.3, 0.17, 0.12, 0.07, 0.045, 0.03, 0.02]);
    waves.pianoLow = wave([0, 1, 0.7, 0.5, 0.35, 0.25, 0.16, 0.1, 0.07, 0.05, 0.03]);
    waves.recorder = wave([0, 1, 0.16, 0.07, 0.025, 0.01]);
    waves.ocarina = wave([0, 1, 0.04, 0.1, 0.015]);
    waves.harp = wave([0, 1, 0.55, 0.32, 0.2, 0.1, 0.06, 0.03]);
    waves.bell = wave([0, 1, 0, 0.32, 0, 0.12, 0, 0.05]);
    A.ready = true;
    return ctx;
  }
  A.ctx = function () { return ensure(); };
  A.unlock = function () {
    var c = ensure(); if (!c) return Promise.resolve();
    var p = c.state === 'running' ? Promise.resolve() : c.resume();
    try { if (window.HyruleMusic) window.HyruleMusic.unlock(); } catch (e) {}
    return p;
  };
  A.now = function () { var c = ensure(); return c ? c.currentTime : 0; };
  A.latency = function () { var c = ensure(); if (!c) return 0; return (c.outputLatency || 0) + (c.baseLatency || 0); };
  A.volume = function (v) { ensure(); if (master) master.gain.value = v; };
  A.dest = function () { ensure(); return master; };

  function noise(t, dur, freq, q, gain, dest) {
    var s = ctx.createBufferSource(); s.buffer = noiseBuf;
    var f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    var g = ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    s.connect(f); f.connect(g); g.connect(dest || master);
    s.start(t, Math.random() * 1.0); s.stop(t + dur + 0.02);
  }

  // ---------- instruments ----------
  // voice(inst, midi, t, vel) -> {g (gain node), stopAt(time), oscs}
  function voice(inst, m, t, vel) {
    var f = A.mf(m);
    var g = ctx.createGain(); g.gain.setValueAtTime(0, t);
    var out = g, oscs = [], release = 0.08;
    vel = vel == null ? 0.8 : vel;
    if (inst === 'piano') {
      var lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
      var bright = Math.min(14000, f * (6 + 6 * vel) + 1200);
      lp.frequency.setValueAtTime(bright, t); lp.frequency.setTargetAtTime(Math.max(f * 2.2, 700), t + 0.01, 0.35);
      lp.Q.value = 0.4;
      [-3, 3.5].forEach(function (cents, i) {
        var o = ctx.createOscillator(); o.setPeriodicWave(m < 52 ? waves.pianoLow : waves.piano); o.frequency.value = f; o.detune.value = cents;
        var og = ctx.createGain(); og.gain.value = i ? 0.45 : 0.55; o.connect(og); og.connect(lp); oscs.push(o);
      });
      lp.connect(g);
      var peak = 0.32 * (0.35 + 0.65 * vel);
      g.gain.linearRampToValueAtTime(peak, t + 0.005);
      var tc = 0.55 * Math.pow(2, (64 - m) / 18);
      g.gain.setTargetAtTime(peak * 0.35, t + 0.006, 0.09);
      g.gain.setTargetAtTime(0, t + 0.12, Math.max(0.25, tc));
      noise(t, 0.03, Math.min(6000, f * 4), 1.2, 0.02 * vel, g);
      release = 0.12;
    } else if (inst === 'recorder' || inst === 'ocarina') {
      var isRec = inst === 'recorder';
      var o2 = ctx.createOscillator(); o2.setPeriodicWave(isRec ? waves.recorder : waves.ocarina); o2.frequency.value = f;
      var lfo = ctx.createOscillator(); lfo.frequency.value = isRec ? 5.2 : 5.6; var lg = ctx.createGain(); lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(isRec ? 4 : 9, t + 0.35);
      lfo.connect(lg); lg.connect(o2.detune); oscs.push(o2, lfo);
      o2.connect(g);
      var pk = (isRec ? 0.22 : 0.26) * (0.4 + 0.6 * vel);
      g.gain.linearRampToValueAtTime(pk * 1.15, t + (isRec ? 0.025 : 0.05));
      g.gain.linearRampToValueAtTime(pk, t + 0.12);
      if (isRec) noise(t, 0.05, Math.min(9000, f * 3), 2, 0.05 * vel, g); // "too" chiff
      var br = ctx.createGain(); br.gain.value = isRec ? 0.012 : 0.008; // breath
      var ns = ctx.createBufferSource(); ns.buffer = noiseBuf; ns.loop = true;
      var nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = f * 2; nf.Q.value = 3;
      ns.connect(nf); nf.connect(br); br.connect(g); oscs.push(ns);
      release = 0.06;
    } else if (inst === 'harp') {
      var hl = ctx.createBiquadFilter(); hl.type = 'lowpass'; hl.frequency.setValueAtTime(Math.min(12000, f * 10), t); hl.frequency.setTargetAtTime(f * 2, t, 0.25);
      var o3 = ctx.createOscillator(); o3.setPeriodicWave(waves.harp); o3.frequency.value = f; o3.connect(hl); hl.connect(g); oscs.push(o3);
      var hp = 0.3 * (0.4 + 0.6 * vel);
      g.gain.linearRampToValueAtTime(hp, t + 0.004); g.gain.setTargetAtTime(0, t + 0.01, 0.45 * Math.pow(2, (64 - m) / 24));
      release = 0.3;
    } else if (inst === 'voice') {
      var o4 = ctx.createOscillator(); o4.type = 'sawtooth'; o4.frequency.value = f;
      var vl = ctx.createOscillator(); vl.frequency.value = 5.4; var vg = ctx.createGain(); vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(14, t + 0.3); vl.connect(vg); vg.connect(o4.detune);
      var f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 420; f1.Q.value = 5;
      var f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 1000; f2.Q.value = 6;
      var mix = ctx.createGain(); mix.gain.value = 1;
      o4.connect(f1); o4.connect(f2); f1.connect(mix); f2.connect(mix); mix.connect(g); oscs.push(o4, vl);
      var vp = 0.5 * (0.4 + 0.6 * vel);
      g.gain.linearRampToValueAtTime(vp, t + 0.06);
      release = 0.1;
    } else { // bell / marimba
      var o5 = ctx.createOscillator(); o5.setPeriodicWave(waves.bell); o5.frequency.value = f; o5.connect(g); oscs.push(o5);
      var bp = 0.28 * (0.4 + 0.6 * vel);
      g.gain.linearRampToValueAtTime(bp, t + 0.003); g.gain.setTargetAtTime(0, t + 0.005, 0.3);
      release = 0.2;
    }
    g.connect(master);
    oscs.forEach(function (o) { o.start(t); });
    return {
      g: g, oscs: oscs,
      stopAt: function (when) {
        when = Math.max(when, ctx.currentTime);
        try { g.gain.cancelScheduledValues(when); } catch (e) {}
        g.gain.setTargetAtTime(0, when, release / 3);
        oscs.forEach(function (o) { try { o.stop(when + release * 3 + 0.05); } catch (e) {} });
      },
    };
  }
  A.instFor = function (inst) { return inst || (MQ.P && MQ.P.settings.voice) || 'piano'; };
  /** Play one note now or at `when` for `dur` seconds. midi may be an array (chord). */
  A.note = function (m, opts) {
    opts = opts || {};
    var c = ensure(); if (!c) return null;
    if (Array.isArray(m)) { return m.map(function (x) { return A.note(x, opts); }); }
    var inst = A.instFor(opts.inst);
    var t = opts.when != null ? opts.when : c.currentTime + 0.01;
    var mm = inst === 'recorder' ? m + 12 : m; // a soprano recorder sounds an octave above written
    var v = voice(inst, mm, t, opts.vel);
    var dur = opts.dur == null ? 0.6 : opts.dur;
    if (inst === 'piano' || inst === 'harp' || inst === 'bell') v.stopAt(t + Math.max(dur, 0.05) + (opts.ring == null ? 0.25 : opts.ring));
    else v.stopAt(t + dur);
    return v;
  };
  /** Sustained note for keys held down. Returns {off()} */
  A.noteOn = function (m, vel, inst) {
    var c = ensure(); if (!c) return { off: function () {} };
    inst = A.instFor(inst);
    var mm = inst === 'recorder' ? m + 12 : m;
    var v = voice(inst, mm, c.currentTime + 0.005, vel == null ? 0.8 : vel);
    var long = inst === 'piano' || inst === 'harp' || inst === 'bell';
    var safety = setTimeout(function () { v.stopAt(c.currentTime); }, long ? 6000 : 4000);
    return { off: function () { clearTimeout(safety); v.stopAt(c.currentTime + (long ? 0.05 : 0)); } };
  };
  /** Percussion: tick | tock | wood | clap | drum | lowdrum */
  A.hit = function (type, when, vel) {
    var c = ensure(); if (!c) return;
    var t = when != null ? when : c.currentTime + 0.005;
    vel = vel == null ? 1 : vel;
    if (type === 'tick' || type === 'tock') {
      var o = c.createOscillator(); o.type = 'sine'; o.frequency.value = type === 'tick' ? 2000 : 1350;
      var g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5 * vel, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.05);
      o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.07);
    } else if (type === 'wood') {
      noise(t, 0.06, 1500, 9, 1.2 * vel);
      var o2 = c.createOscillator(); o2.frequency.value = 820; var g2 = c.createGain(); g2.gain.setValueAtTime(0.3 * vel, t); g2.gain.exponentialRampToValueAtTime(0.0005, t + 0.06);
      o2.connect(g2); g2.connect(master); o2.start(t); o2.stop(t + 0.08);
    } else if (type === 'clap') {
      [0, 0.012, 0.024].forEach(function (d) { noise(t + d, 0.05, 1800, 1.5, 0.5 * vel); });
    } else {
      var hi = type === 'drum';
      var o3 = c.createOscillator(); o3.type = 'sine';
      o3.frequency.setValueAtTime(hi ? 220 : 130, t); o3.frequency.exponentialRampToValueAtTime(hi ? 110 : 55, t + 0.18);
      var g3 = c.createGain(); g3.gain.setValueAtTime(0.0001, t); g3.gain.exponentialRampToValueAtTime(0.9 * vel, t + 0.004); g3.gain.exponentialRampToValueAtTime(0.0008, t + 0.3);
      o3.connect(g3); g3.connect(master); o3.start(t); o3.stop(t + 0.32);
      noise(t, 0.03, 900, 1, 0.15 * vel);
    }
  };

  /**
   * Play a sequence of events [{m: midi|array|null, d: beats, v: vel}] at bpm.
   * Returns {done: Promise, stop(), t0, times[]} (times = onset seconds in ctx time).
   */
  A.seq = function (events, opts) {
    opts = opts || {};
    var c = ensure();
    var bpm = opts.bpm || 90, spb = 60 / bpm;
    var t0 = (opts.when != null ? opts.when : (c ? c.currentTime : 0) + 0.12);
    var t = t0, times = [], stopped = false, timers = [], voices = [];
    events.forEach(function (e, i) {
      times.push(t);
      var dur = e.d * spb;
      if (c && e.m != null && !stopped) {
        var hold = e.hold != null ? e.hold : (opts.legato === false ? dur * 0.5 : dur * 0.92);
        if (e.stac) hold = Math.min(hold, dur * 0.35);
        var v = A.note(e.m, { when: t, dur: hold, vel: e.v != null ? e.v : opts.vel, inst: e.inst || opts.inst, ring: opts.ring });
        voices.push(v);
      }
      if (e.hit && c) A.hit(e.hit, t, e.v);
      if (opts.onNote) { (function (idx, when) { timers.push(setTimeout(function () { if (!stopped) opts.onNote(idx, events[idx]); }, Math.max(0, (when - (c ? c.currentTime : 0)) * 1000))); })(i, t); }
      t += dur;
    });
    var end = t;
    var done = new Promise(function (res) { timers.push(setTimeout(res, Math.max(0, (end - (c ? c.currentTime : 0)) * 1000) + 40)); });
    return {
      t0: t0, times: times, end: end, done: done,
      stop: function () { stopped = true; timers.forEach(clearTimeout); voices.forEach(function (v) { if (!v) return; (Array.isArray(v) ? v : [v]).forEach(function (x) { try { x.stopAt(ctx.currentTime); } catch (e) {} }); }); },
    };
  };

  // ---------- metronome (lookahead scheduler) ----------
  A.metronome = function (opts) {
    opts = opts || {};
    var bpm = opts.bpm || 80, beats = opts.beats || 4, sub = opts.sub || 1, on = false, timer = null, next = 0, n = 0, cbTimers = [];
    var api = {
      get bpm() { return bpm; }, get running() { return on; },
      setBpm: function (b) { bpm = MQ.clamp(Math.round(b), 30, 220); if (opts.onChange) opts.onChange(bpm); },
      setBeats: function (b) { beats = b; },
      start: function (at) {
        var c = ensure(); if (!c || on) return api;
        on = true; n = 0; next = at || c.currentTime + 0.1;
        timer = setInterval(tick, 25); tick();
        return api;
      },
      stop: function () { on = false; clearInterval(timer); cbTimers.forEach(clearTimeout); cbTimers = []; },
      startTime: function () { return next; },
    };
    function tick() {
      var c = ctx;
      while (next < c.currentTime + 0.12) {
        var beatIdx = Math.floor(n / sub), isBeat = n % sub === 0, accent = isBeat && beatIdx % beats === 0;
        if (opts.sound !== false) A.hit(isBeat ? (accent ? 'tick' : 'tock') : 'tock', next, isBeat ? (accent ? 1 : 0.7) : 0.3);
        if (opts.onBeat && isBeat) (function (b, when) { cbTimers.push(setTimeout(function () { if (on) opts.onBeat(b % beats, b, when); }, Math.max(0, (when - c.currentTime) * 1000))); })(beatIdx, next);
        next += 60 / bpm / sub; n++;
        if (cbTimers.length > 64) cbTimers = cbTimers.slice(-32);
      }
    }
    return api;
  };

  // ---------- kit music + sfx ----------
  var bgmTrack = null;
  A.bgm = function (track) {
    var HM = window.HyruleMusic; if (!HM) return;
    var want = (MQ.P && MQ.P.settings.music === false) ? null : track;
    if (want === bgmTrack) return;
    bgmTrack = want;
    try { if (want) { HM.setMusicVolume && HM.setMusicVolume(0.35); HM.play(want, { fade: 0.8 }); } else HM.stop(0.6); } catch (e) {}
  };
  A.sfx = function (name) {
    if (MQ.P && MQ.P.settings.sfx === false) return;
    try { if (window.HyruleMusic) window.HyruleMusic.sfx(name); } catch (e) {}
  };
  A.stopAll = function () { try { if (master) { master.gain.cancelScheduledValues(0); } } catch (e) {} };

  // unlock on the first gesture
  ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) {
    window.addEventListener(ev, function once() { A.unlock(); }, { capture: true, passive: true });
  });
})();

/* 02-theory.js */
/* Music Quest — music theory helpers and the public-domain / original song library. */
(function () {
  'use strict';
  var MQ = window.MQ;
  var T = (MQ.theory = {});
  var LET = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  var PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  T.LET = LET; T.PC = PC;
  T.SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  T.FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

  /** 'F#4' -> 66 ; 'Bb3' -> 58 ; numbers pass through */
  T.midi = function (s) {
    if (typeof s === 'number') return s;
    var m = /^([A-Ga-g])(#{1,2}|b{1,2}|n)?(-?\d)$/.exec(String(s).trim());
    if (!m) return null;
    var acc = m[2] === '#' ? 1 : m[2] === '##' ? 2 : m[2] === 'b' ? -1 : m[2] === 'bb' ? -2 : 0;
    return (+m[3] + 1) * 12 + PC[m[1].toUpperCase()] + acc;
  };
  /** spelled note object from a name: {letter, acc, oct, midi, step} (step = diatonic index, C4 = 28) */
  T.spell = function (s) {
    if (typeof s === 'number') s = T.name(s);
    var m = /^([A-G])(#{1,2}|b{1,2}|n)?(-?\d)$/.exec(s);
    if (!m) return null;
    var acc = m[2] === '#' ? 1 : m[2] === '##' ? 2 : m[2] === 'b' ? -1 : m[2] === 'bb' ? -2 : 0;
    return { letter: m[1], acc: acc, oct: +m[3], midi: T.midi(s), step: +m[3] * 7 + LET.indexOf(m[1]), name: s, natural: m[2] === 'n' };
  };
  T.name = function (m, flats) { var n = flats ? T.FLAT_NAMES : T.SHARP_NAMES; return n[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1); };
  T.letterOf = function (s) { return String(s).replace(/-?\d+$/, ''); };
  T.pcName = function (m, flats) { return (flats ? T.FLAT_NAMES : T.SHARP_NAMES)[((m % 12) + 12) % 12]; };
  T.stepName = function (step) { return LET[((step % 7) + 7) % 7] + Math.floor(step / 7); };
  T.isBlack = function (m) { return [1, 3, 6, 8, 10].indexOf(((m % 12) + 12) % 12) >= 0; };

  // ---------- durations ----------
  T.DUR = { w: 4, 'h.': 3, h: 2, 'q.': 1.5, q: 1, 'e.': 0.75, e: 0.5, s: 0.25 };
  T.durOf = function (code) { return T.DUR[code] || 1; };

  /**
   * Parse a song string: "E4:q D4:q C4:h | r:q C4:e. D4:s" ; '|' = bar line; '~' suffix = tie to next; '!' = staccato.
   * Returns [{n: 'E4' | null, m, code, d, bar (true if a bar line follows), tie, stac}]
   */
  T.parse = function (str) {
    var out = [];
    String(str).trim().split(/\s+/).forEach(function (tok) {
      if (tok === '|') { if (out.length) out[out.length - 1].bar = true; return; }
      var tie = /~$/.test(tok), stac = /!$/.test(tok);
      tok = tok.replace(/[~!]+$/, '');
      var p = tok.split(':'), n = p[0], code = p[1] || 'q';
      var chord = n.indexOf('+') > 0 ? n.split('+') : null;
      var isRest = n === 'r';
      out.push({ n: isRest ? null : (chord ? chord : n), m: isRest ? null : (chord ? chord.map(T.midi) : T.midi(n)), code: code, d: T.durOf(code), tie: tie, stac: stac });
    });
    return out;
  };
  T.events = function (parsed) { // merge ties for playback
    var ev = [];
    parsed.forEach(function (e, i) {
      var prev = ev[ev.length - 1];
      if (prev && prev.tieFrom && prev.m === e.m) { prev.d += e.d; prev.tieFrom = e.tie; return; }
      ev.push({ m: e.m, d: e.d, stac: e.stac, tieFrom: e.tie, idx: i });
    });
    return ev;
  };
  T.totalBeats = function (parsed) { return parsed.reduce(function (a, e) { return a + e.d; }, 0); };

  // ---------- keys, scales, chords ----------
  var SHARP_ORDER = ['F', 'C', 'G', 'D', 'A', 'E', 'B'], FLAT_ORDER = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];
  var MAJ_ACC = { C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, 'F#': 6, F: -1, Bb: -2, Eb: -3, Ab: -4, Db: -5, Gb: -6 };
  var MIN_ACC = { A: 0, E: 1, B: 2, 'F#': 3, 'C#': 4, D: -1, G: -2, C: -3, F: -4, Bb: -5 };
  /** key('G major') -> {tonic:'G', mode:'major', acc:1, sharps:['F'], flats:[], label} */
  T.key = function (s) {
    var m = /^\s*([A-G][#b]?)\s*(major|minor|maj|min|m)?\s*$/i.exec(String(s || 'C major'));
    if (!m) return T.key('C major');
    var tonic = m[1][0].toUpperCase() + (m[1][1] || ''), mode = /^min|^m$/i.test(m[2] || '') ? 'minor' : 'major';
    var acc = mode === 'major' ? MAJ_ACC[tonic] : MIN_ACC[tonic];
    if (acc == null) { acc = 0; }
    return { tonic: tonic, mode: mode, acc: acc, sharps: acc > 0 ? SHARP_ORDER.slice(0, acc) : [], flats: acc < 0 ? FLAT_ORDER.slice(0, -acc) : [], label: tonic.replace('b', '♭').replace('#', '♯') + ' ' + mode };
  };
  T.keyTonicMidi = function (k, oct) { var t = T.key(k); return T.midi(t.tonic + (oct == null ? 4 : oct)); };
  var MAJ = [0, 2, 4, 5, 7, 9, 11, 12], NMIN = [0, 2, 3, 5, 7, 8, 10, 12], HMIN = [0, 2, 3, 5, 7, 8, 11, 12];
  /** scale midi list (ascending) for a key, `octaves` long */
  T.scale = function (k, octaves, oct) {
    var key = T.key(k), root = T.keyTonicMidi(k, oct == null ? 4 : oct), steps = key.mode === 'minor' ? HMIN : MAJ, out = [];
    for (var o = 0; o < (octaves || 1); o++) for (var i = 0; i < 7; i++) out.push(root + 12 * o + steps[i]);
    out.push(root + 12 * (octaves || 1));
    return out;
  };
  /** spelled scale names, e.g. G major -> G4 A4 B4 C5 D5 E5 F#5 G5 */
  T.scaleNames = function (k, octaves, oct) {
    var key = T.key(k), start = LET.indexOf(key.tonic[0]), o0 = oct == null ? 4 : oct, mids = T.scale(k, octaves, o0), out = [];
    for (var i = 0; i < mids.length; i++) {
      var li = (start + i) % 7, letter = LET[li], oc = o0 + Math.floor((start + i) / 7);
      var natural = (oc + 1) * 12 + PC[letter], acc = mids[i] - natural;
      out.push(letter + (acc === 1 ? '#' : acc === -1 ? 'b' : acc === 2 ? '##' : acc === -2 ? 'bb' : '') + oc);
    }
    return out;
  };
  /** five-finger position names (scale degrees 1-5) */
  T.fivefinger = function (k, oct) { return T.scaleNames(k, 1, oct).slice(0, 5); };
  T.CHORD_Q = { major: [0, 4, 7], minor: [0, 3, 7], dim: [0, 3, 6], aug: [0, 4, 8], dom7: [0, 4, 7, 10] };
  T.triad = function (rootMidi, q, inv) { var c = T.CHORD_Q[q || 'major'].map(function (x) { return rootMidi + x; }); for (var i = 0; i < (inv || 0); i++) { var lo = c.shift(); c.push(lo + 12); } return c; };
  /** primary chords I, IV, V(7) in a major key, root position, near middle C */
  T.primary = function (k) {
    var r = T.keyTonicMidi(k, 3), key = T.key(k);
    if (key.mode === 'minor') return { i: T.triad(r, 'minor'), iv: T.triad(r + 5, 'minor'), V: T.triad(r + 7, 'major'), V7: T.triad(r + 7, 'dom7') };
    return { I: T.triad(r, 'major'), IV: T.triad(r + 5, 'major'), V: T.triad(r + 7, 'major'), V7: T.triad(r + 7, 'dom7') };
  };
  T.INTERVALS = { 1: 'unison', 2: '2nd', 3: '3rd', 4: '4th', 5: '5th', 6: '6th', 7: '7th', 8: 'octave' };
  /** diatonic interval number between two spelled notes */
  T.intervalNum = function (a, b) { var A = T.spell(a), B = T.spell(b); return Math.abs(B.step - A.step) + 1; };
  T.SOLFA = ['do', 're', 'mi', 'fa', 'sol', 'la', 'ti'];
  T.solfa = function (m, tonicMidi) { var d = ((m - tonicMidi) % 12 + 12) % 12; var map = { 0: 'do', 2: 're', 4: 'mi', 5: 'fa', 7: 'sol', 9: 'la', 11: 'ti' }; return map[d] || ''; };
  T.label = function (m, mode) { // display a midi note per the names setting
    mode = mode || (MQ.P && MQ.P.settings.names) || 'letters';
    if (mode === 'none') return '';
    if (mode === 'solfa') return T.solfa(m, 60);
    return T.pcName(m);
  };

  // ---------- songs (public domain folk/classical melodies, plus original tunes) ----------
  // Each: id, title, ts (time signature), bpm, key, parts: {rh: string, lh?: string}, source.
  T.SONGS = [
    { id: 'hot_cross_buns', title: 'Hot Cross Buns', ts: '4/4', bpm: 92, key: 'C major', src: 'folk', level: 1,
      rh: 'E4:q D4:q C4:h | E4:q D4:q C4:h | C4:e C4:e C4:e C4:e D4:e D4:e D4:e D4:e | E4:q D4:q C4:h' },
    { id: 'mary', title: 'Mary Had a Little Lamb', ts: '4/4', bpm: 100, key: 'C major', src: 'folk', level: 1,
      rh: 'E4:q D4:q C4:q D4:q | E4:q E4:q E4:h | D4:q D4:q D4:h | E4:q G4:q G4:h | E4:q D4:q C4:q D4:q | E4:q E4:q E4:q E4:q | D4:q D4:q E4:q D4:q | C4:w' },
    { id: 'au_clair', title: 'Au Clair de la Lune', ts: '4/4', bpm: 96, key: 'C major', src: 'French folk', level: 1,
      rh: 'C4:q C4:q C4:q D4:q | E4:h D4:h | C4:q E4:q D4:q D4:q | C4:w' },
    { id: 'twinkle', title: 'Twinkle Twinkle Little Star', ts: '4/4', bpm: 96, key: 'C major', src: 'folk', level: 2,
      rh: 'C4:q C4:q G4:q G4:q | A4:q A4:q G4:h | F4:q F4:q E4:q E4:q | D4:q D4:q C4:h | G4:q G4:q F4:q F4:q | E4:q E4:q D4:h | G4:q G4:q F4:q F4:q | E4:q E4:q D4:h | C4:q C4:q G4:q G4:q | A4:q A4:q G4:h | F4:q F4:q E4:q E4:q | D4:q D4:q C4:h' },
    { id: 'ode_to_joy', title: 'Ode to Joy', ts: '4/4', bpm: 100, key: 'C major', src: 'Beethoven', level: 2,
      rh: 'E4:q E4:q F4:q G4:q | G4:q F4:q E4:q D4:q | C4:q C4:q D4:q E4:q | E4:q. D4:e D4:h | E4:q E4:q F4:q G4:q | G4:q F4:q E4:q D4:q | C4:q C4:q D4:q E4:q | D4:q. C4:e C4:h' },
    { id: 'frere_jacques', title: 'Frère Jacques', ts: '4/4', bpm: 100, key: 'C major', src: 'French folk', level: 2,
      rh: 'C4:q D4:q E4:q C4:q | C4:q D4:q E4:q C4:q | E4:q F4:q G4:h | E4:q F4:q G4:h | G4:e A4:e G4:e F4:e E4:q C4:q | G4:e A4:e G4:e F4:e E4:q C4:q | C4:q G3:q C4:h | C4:q G3:q C4:h' },
    { id: 'lightly_row', title: 'Lightly Row', ts: '4/4', bpm: 100, key: 'C major', src: 'German folk', level: 2,
      rh: 'G4:q E4:q E4:h | F4:q D4:q D4:h | C4:q D4:q E4:q F4:q | G4:q G4:q G4:h | G4:q E4:q E4:h | F4:q D4:q D4:h | C4:q E4:q G4:q G4:q | C4:w' },
    { id: 'old_macdonald', title: 'Old MacDonald', ts: '4/4', bpm: 108, key: 'C major', src: 'folk', level: 2,
      rh: 'C4:q C4:q C4:q G3:q | A3:q A3:q G3:h | E4:q E4:q D4:q D4:q | C4:w' },
    { id: 'jingle_bells', title: 'Jingle Bells', ts: '4/4', bpm: 112, key: 'C major', src: 'Pierpont', level: 3,
      rh: 'E4:q E4:q E4:h | E4:q E4:q E4:h | E4:q G4:q C4:q. D4:e | E4:w | F4:q F4:q F4:q. F4:e | F4:q E4:q E4:q E4:e E4:e | E4:q D4:q D4:q E4:q | D4:h G4:h' },
    { id: 'happy_birthday', title: 'Happy Birthday', ts: '3/4', bpm: 100, key: 'C major', src: 'folk (public domain)', level: 3,
      rh: 'G3:e. G3:s | A3:q G3:q C4:q | B3:h G3:e. G3:s | A3:q G3:q D4:q | C4:h G3:e. G3:s | G4:q E4:q C4:q | B3:q A3:q F4:e. F4:s | E4:q C4:q D4:q | C4:h.' },
    { id: 'minuet_g', title: 'Minuet in G', ts: '3/4', bpm: 104, key: 'G major', src: 'Petzold', level: 4,
      rh: 'D5:q G4:e A4:e B4:e C5:e | D5:q G4:q G4:q | E5:q C5:e D5:e E5:e F#5:e | G5:q G4:q G4:q | C5:q D5:e C5:e B4:e A4:e | B4:q C5:e B4:e A4:e G4:e | F#4:q G4:e A4:e B4:e G4:e | A4:h.' },
    { id: 'bells_ostinato', title: 'Bell Carol (Shchedryk theme)', ts: '3/4', bpm: 120, key: 'G minor', src: 'Ukrainian folk theme (Leontovych); original simple arrangement', level: 4,
      rh: 'Bb4:q A4:e Bb4:e G4:q | Bb4:q A4:e Bb4:e G4:q | Bb4:q A4:e Bb4:e G4:q | Bb4:q A4:e Bb4:e G4:q | D5:q C5:e D5:e Bb4:q | D5:q C5:e D5:e Bb4:q | Bb4:q A4:e Bb4:e G4:q | Bb4:q A4:e Bb4:e G4:q',
      lh: 'G3:h. | F3:h. | Eb3:h. | D3:h. | G3:h. | F3:h. | Eb3:h. | D3:h.' },
    // original tunes (written for Music Quest)
    { id: 'forest_lullaby', title: 'Forest Lullaby', ts: '4/4', bpm: 84, key: 'G major', src: 'original', level: 1,
      rh: 'B4:h A4:h | G4:w | A4:q B4:q A4:h | G4:w' },
    { id: 'treetop_climb', title: 'Treetop Climb', ts: '4/4', bpm: 96, key: 'G major', src: 'original', level: 2,
      rh: 'G4:q A4:q B4:q C5:q | B4:q A4:q G4:h | G4:q A4:q B4:q C5:q | B4:h G4:h' },
    { id: 'windmill_waltz', title: 'Windmill Waltz', ts: '3/4', bpm: 120, key: 'C major', src: 'original', level: 3,
      rh: 'C4:q E4:q G4:q | G4:h E4:q | F4:q A4:q F4:q | E4:h. | D4:q F4:q A4:q | G4:h E4:q | D4:q B3:q D4:q | C4:h.',
      lh: 'C3:h. | C3:h. | F3:h. | C3:h. | G3:h. | C3:h. | G3:h. | C3:h.' },
  ];
  T.song = function (id) { for (var i = 0; i < T.SONGS.length; i++) if (T.SONGS[i].id === id) return T.SONGS[i]; return null; };
  /** transpose a song string by semitones (keeps spelling simple: sharps) */
  T.transpose = function (str, semis, flats) {
    return String(str).split(/\s+/).map(function (tok) {
      if (tok === '|' || /^r:/.test(tok)) return tok;
      var p = tok.split(':'); var suf = (p[1] || 'q');
      var notes = p[0].split('+').map(function (n) { return T.name(T.midi(n) + semis, flats); });
      return notes.join('+') + ':' + suf;
    }).join(' ');
  };
  T.tsBeats = function (ts) { var m = /^(\d+)\/(\d+)$/.exec(ts || '4/4'); if (!m) return 4; var n = +m[1], d = +m[2]; return d === 8 ? n / 2 : n * 4 / d; };
})();

/* 03-notation.js */
/* Music Quest — notation: SVG staff (1-5 lines, treble/bass/grand), notes, rests, beams, keys, time signatures,
   keyboard diagrams, recorder fingering charts, Curwen hand signs. Glyphs come from the bundled Noto Music font. */
(function () {
  'use strict';
  var MQ = window.MQ, T = MQ.theory;
  var N = (MQ.notation = {});
  var GAP = 12; // staff space in SVG units
  var GL = { gclef: '\uD834\uDD1E', fclef: '\uD834\uDD22', rw: '\uD834\uDD3B', rh: '\uD834\uDD3C', rq: '\uD834\uDD3D', re: '\uD834\uDD3E', rs: '\uD834\uDD3F', sharp: '\u266F', flat: '\u266D', natural: '\u266E' };
  N.GL = GL;
  var INK = '#1b1a17';
  var TOP = { treble: 38, bass: 26 }; // diatonic step of the top line
  var KEY_POS = {
    treble: { sharps: [38, 35, 39, 36, 33, 37, 34], flats: [34, 37, 33, 36, 32, 35, 31] },
    bass: { sharps: [24, 21, 25, 22, 19, 23, 20], flats: [20, 23, 19, 22, 18, 21, 17] },
  };
  N.KEY_POS = KEY_POS;

  function esc(s) { return MQ.esc(s); }
  function noteHead(x, y, hollow, color, whole) {
    var rx = GAP * 0.66, ry = GAP * 0.47;
    if (whole) return '<ellipse cx="' + x + '" cy="' + y + '" rx="' + (rx * 1.15) + '" ry="' + ry + '" fill="none" stroke="' + color + '" stroke-width="2.6"/>';
    return '<ellipse cx="' + x + '" cy="' + y + '" rx="' + rx + '" ry="' + ry + '" transform="rotate(-22 ' + x + ' ' + y + ')" fill="' + (hollow ? '#fffdf6' : color) + '" stroke="' + color + '" stroke-width="' + (hollow ? 2.4 : 1) + '"/>';
  }
  function line(x1, y1, x2, y2, w, c) { return '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" stroke="' + (c || INK) + '" stroke-width="' + (w || 1.3) + '" stroke-linecap="round"/>'; }
  function text(x, y, s, size, opts) {
    opts = opts || {};
    return '<text x="' + x + '" y="' + y + '" font-size="' + size + '" text-anchor="' + (opts.anchor || 'middle') + '" fill="' + (opts.fill || INK) + '"' + (opts.font ? ' font-family="' + opts.font + '"' : '') + (opts.weight ? ' font-weight="' + opts.weight + '"' : '') + (opts.cls ? ' class="' + opts.cls + '"' : '') + '>' + esc(s) + '</text>';
  }
  function glyph(x, y, g, size, fill) { return '<text x="' + x + '" y="' + y + '" font-size="' + size + '" text-anchor="middle" font-family="Noto Music, MQMusic, serif" fill="' + (fill || INK) + '">' + g + '</text>'; }
  N.glyph = glyph;

  /**
   * staff(opts) -> SVG markup.
   * opts.clef: 'treble' | 'bass' | 'grand' | 'none';  opts.lines: 1..5 (for 'none')
   * opts.notes: song string or parsed events. Each event may carry {staff:'treble'|'bass', slot, label, color}.
   * opts.key, opts.ts, opts.highlight (index), opts.colors {idx: color}, opts.labels (array or 'names'|'solfa'|'rhythm')
   * opts.stick (Kodaly stick notation, no heads for q/e), opts.headsOnly (contour dots), opts.width (min viewBox width)
   */
  N.staff = function (opts) {
    opts = opts || {};
    var clef = opts.clef || 'treble';
    var ev = typeof opts.notes === 'string' ? T.parse(opts.notes) : (opts.notes || []);
    var nLines = clef === 'none' ? (opts.lines || 5) : 5;
    var grand = clef === 'grand';
    var padTop = GAP * (opts.padTop != null ? opts.padTop : 4), staffH = (nLines - 1) * GAP;
    var y0 = padTop; // top line of the (upper) staff
    var gapStaves = GAP * 4;
    var yB = grand ? y0 + staffH + gapStaves : null; // top line of the bass staff in grand
    var bottom = (grand ? yB + staffH : y0 + staffH) + GAP * (opts.padBottom != null ? opts.padBottom : 4) + (opts.labels ? GAP * 2 : 0);
    var parts = [];
    var x = GAP * 1.2;
    // clef(s)
    var clefW = clef === 'none' ? GAP * 0.6 : GAP * 3.4;
    var key = opts.key ? T.key(opts.key) : null;
    var nAcc = key ? Math.abs(key.acc) : 0;
    var keyW = nAcc * GAP * 1.05 + (nAcc ? GAP * 0.6 : 0);
    var tsW = opts.ts && !opts.hideTs ? GAP * 2.6 : 0;
    var start = x + clefW + keyW + tsW + GAP * 1.2;
    // note x positions
    var xs = [], cx = start;
    var minSp = opts.spacing || 1;
    ev.forEach(function (e) {
      var wAcc = 0;
      xs.push(cx + wAcc);
      var sp = GAP * (2.6 + 2.2 * Math.sqrt(Math.max(e.d || 1, 0.25))) * minSp;
      if (e.bar) sp += GAP * 1.2;
      cx += sp;
    });
    var width = Math.max(opts.width || 0, cx + GAP * 1.5);
    var staffYs = grand ? [y0, yB] : [y0];
    // staff lines
    staffYs.forEach(function (sy) { for (var i = 0; i < nLines; i++) parts.push(line(GAP * 0.6, sy + i * GAP, width - GAP * 0.6, sy + i * GAP, 1.4, '#4a4337')); });
    if (grand) { parts.push(line(GAP * 0.6, y0, GAP * 0.6, yB + staffH, 2.2)); parts.push('<path d="M' + (GAP * 0.1) + ' ' + y0 + ' q -' + GAP * 0.6 + ' ' + (yB + staffH - y0) / 4 + ' 0 ' + (yB + staffH - y0) / 2 + ' q ' + GAP * 0.6 + ' ' + (yB + staffH - y0) / 4 + ' 0 ' + (yB + staffH - y0) / 2 + '" fill="none" stroke="' + INK + '" stroke-width="2"/>'); }
    // clefs
    function yOf(step, which) {
      if (which === 'bass') return (grand ? yB : y0) + (TOP.bass - step) * GAP / 2;
      return y0 + (TOP.treble - step) * GAP / 2;
    }
    if (clef === 'treble' || grand) parts.push(glyph(x + GAP * 1.5, y0 + GAP * 3, GL.gclef, GAP * 4.1));
    if (clef === 'bass') parts.push(glyph(x + GAP * 1.4, y0 + GAP * 1, GL.fclef, GAP * 4.1));
    if (grand) parts.push(glyph(x + GAP * 1.4, yB + GAP * 1, GL.fclef, GAP * 4.1));
    // key signature
    if (key && nAcc) {
      var sharp = key.acc > 0, kx = x + clefW + GAP * 0.4;
      staffYs.forEach(function (sy, si) {
        var which = (grand && si === 1) || clef === 'bass' ? 'bass' : 'treble';
        var pos = KEY_POS[which][sharp ? 'sharps' : 'flats'];
        for (var i = 0; i < nAcc; i++) parts.push(glyph(kx + i * GAP * 1.05, yOf(pos[i], which) + GAP * (sharp ? 0.45 : 0.3), sharp ? GL.sharp : GL.flat, GAP * 2.6));
      });
    }
    // time signature
    if (opts.ts && !opts.hideTs) {
      var tsp = String(opts.ts).split('/'), tx = x + clefW + keyW + GAP * 1.2;
      staffYs.forEach(function (sy) {
        parts.push(text(tx, sy + GAP * 1.82, tsp[0], GAP * 2.5, { weight: 800, font: 'Georgia, serif' }));
        parts.push(text(tx, sy + GAP * 3.82, tsp[1], GAP * 2.5, { weight: 800, font: 'Georgia, serif' }));
      });
    }
    // notes
    var beamGroups = beams(ev, opts.ts);
    var stemInfo = [];
    ev.forEach(function (e, i) {
      var nx = xs[i];
      var color = (opts.colors && opts.colors[i]) || (opts.highlight === i ? '#c98a12' : (e.color || INK));
      if (e.m == null && e.slot == null) { // rest
        var which0 = e.staff || 'treble';
        var sy0 = which0 === 'bass' && grand ? yB : y0;
        var midY = sy0 + (nLines === 1 ? 0 : GAP * 2);
        if (nLines < 5 && clef === 'none') midY = sy0 + (nLines - 1) * GAP / 2;
        var g = { 4: GL.rw, 3: GL.rh, 2: GL.rh, 1.5: GL.rq, 1: GL.rq, 0.5: GL.re, 0.75: GL.re, 0.25: GL.rs }[e.d] || GL.rq;
        var dy = e.d >= 4 ? -GAP * 0.0 : e.d >= 2 ? GAP * 0.0 : GAP * 0.0;
        parts.push(glyph(nx, midY + GAP * 1.0 + dy, g, GAP * 4, color));
        if (opts.labels === 'rhythm') parts.push(text(nx, bottom - GAP * 0.8, e.d >= 1 ? 'sh' : 'sh', GAP * 1.5, { fill: '#6b6152', font: 'Nunito, sans-serif', weight: 700 }));
        stemInfo.push(null);
        if (e.bar) parts.push(barline(nx, i));
        return;
      }
      var chord = Array.isArray(e.n) ? e.n : [e.n];
      var heads = [];
      chord.forEach(function (nm, ci) {
        var which, step, ny;
        if (e.slot != null) { which = 'treble'; ny = y0 + staffH - e.slot * GAP / 2; step = null; }
        else {
          var sp = T.spell(nm);
          which = grand ? (e.staff || (sp.step < 28 ? 'bass' : 'treble')) : (clef === 'bass' ? 'bass' : 'treble');
          step = sp.step; ny = yOf(step, which);
          // ledger lines
          var top = which === 'bass' ? TOP.bass : TOP.treble, bot = top - 8;
          for (var s = top + 2; s <= step; s += 2) parts.push(line(nx - GAP * 1.05, yOf(s, which), nx + GAP * 1.05, yOf(s, which), 1.6));
          for (var s2 = bot - 2; s2 >= step; s2 -= 2) parts.push(line(nx - GAP * 1.05, yOf(s2, which), nx + GAP * 1.05, yOf(s2, which), 1.6));
          // accidental (shown unless the key signature covers it)
          if (sp.acc !== 0 || sp.natural) {
            var inKey = key && ((sp.acc === 1 && key.sharps.indexOf(sp.letter) >= 0) || (sp.acc === -1 && key.flats.indexOf(sp.letter) >= 0));
            if (!inKey || opts.showAcc) parts.push(glyph(nx - GAP * 1.75, ny + GAP * 0.4, sp.acc === 1 ? GL.sharp : sp.acc === -1 ? GL.flat : GL.natural, GAP * 2.6, color));
          } else if (key && !opts.noNaturals) {
            var cov = (key.sharps.indexOf(sp.letter) >= 0) || (key.flats.indexOf(sp.letter) >= 0);
            if (cov && e.forceNatural) parts.push(glyph(nx - GAP * 1.75, ny + GAP * 0.4, GL.natural, GAP * 2.6, color));
          }
        }
        var hollow = e.d >= 2 && !opts.headsOnly;
        if (!(opts.stick && e.d < 2)) parts.push(noteHead(nx, ny, hollow, color, e.d >= 4 && !opts.headsOnly));
        heads.push({ y: ny, which: which, step: step });
        if (opts.labels && opts.labels !== 'rhythm' && ci === 0) {
          var lab = Array.isArray(opts.labels) ? opts.labels[i] : opts.labels === 'solfa' ? T.solfa(e.m, opts.tonic || 60) : opts.labels === 'names' ? T.letterOf(nm) : (e.label || '');
          if (lab) parts.push(text(nx, bottom - GAP * 0.8, lab, GAP * 1.6, { fill: color === INK ? '#3a352c' : color, font: 'Nunito, sans-serif', weight: 800 }));
        }
      });
      if (opts.labels === 'rhythm') parts.push(text(nx, bottom - GAP * 0.8, e.d >= 4 ? 'ta-a-a-a' : e.d >= 3 ? 'ta-a-a' : e.d >= 2 ? 'ta-a' : e.d >= 1 ? 'ta' : e.d >= 0.5 ? 'ti' : 'ti', GAP * 1.5, { fill: '#3a352c', font: 'Nunito, sans-serif', weight: 800 }));
      // dot
      if ([3, 1.5, 0.75].indexOf(e.d) >= 0) heads.forEach(function (hd) { var dy = (hd.step != null && hd.step % 2 === 0) ? -GAP / 2 : 0; parts.push('<circle cx="' + (nx + GAP * 1.25) + '" cy="' + (hd.y + dy) + '" r="' + GAP * 0.2 + '" fill="' + color + '"/>'); });
      // stem
      if (e.d < 4 && !opts.headsOnly) {
        var ys = heads.map(function (hd) { return hd.y; });
        var hi = Math.min.apply(null, ys), lo = Math.max.apply(null, ys);
        var which2 = heads[0].which, mid = (which2 === 'bass' ? (grand ? yB : y0) : y0) + GAP * 2;
        var up = opts.stemsUp != null ? opts.stemsUp : (clef === 'none' ? true : ((hi + lo) / 2 >= mid));
        if (e.stem) up = e.stem === 'up';
        var sx = up ? nx + GAP * 0.58 : nx - GAP * 0.58;
        var y1 = up ? lo : hi, y2 = up ? hi - GAP * 3.4 : lo + GAP * 3.4;
        if (opts.stick) { sx = nx; y1 = (clef === 'none' ? y0 + staffH : lo) + GAP * 0.5; y2 = y1 - GAP * 3.6; up = true; }
        stemInfo.push({ x: sx, y1: y1, y2: y2, up: up, color: color, d: e.d });
      } else stemInfo.push(null);
      if (e.stac) { var sy2 = stemInfo[i] && stemInfo[i].up ? Math.max.apply(null, heads.map(function (hd) { return hd.y; })) + GAP * 1.1 : Math.min.apply(null, heads.map(function (hd) { return hd.y; })) - GAP * 1.1; parts.push('<circle cx="' + nx + '" cy="' + sy2 + '" r="' + GAP * 0.22 + '" fill="' + color + '"/>'); }
      if (e.bar) parts.push(barline(nx, i));
    });
    // beams: align stems in a group, then draw
    var beamed = {};
    beamGroups.forEach(function (gr) {
      var st = gr.map(function (i) { return stemInfo[i]; });
      if (st.some(function (s) { return !s; })) return;
      var up = st.filter(function (s) { return s.up; }).length * 2 >= st.length;
      st.forEach(function (s, k) { var nx = xs[gr[k]]; s.up = up; s.x = up ? nx + GAP * 0.58 : nx - GAP * 0.58; if (opts.stick) s.x = nx; });
      var ends = st.map(function (s) { return up ? s.y1 - GAP * 3.3 : s.y1 + GAP * 3.3; });
      var yEnd = up ? Math.min.apply(null, ends) : Math.max.apply(null, ends);
      if (opts.stick) yEnd = st[0].y2;
      st.forEach(function (s) { s.y2 = yEnd; });
      var bw = GAP * 0.5, c = st[0].color;
      var x1 = st[0].x, x2 = st[st.length - 1].x;
      parts.push('<rect x="' + (x1 - 0.7) + '" y="' + (up ? yEnd : yEnd - bw) + '" width="' + (x2 - x1 + 1.4) + '" height="' + bw + '" fill="' + c + '"/>');
      // second beam for sixteenths
      for (var k = 0; k < st.length; k++) {
        if (st[k].d <= 0.25) {
          var a = st[k].x, b = (st[k + 1] && st[k + 1].d <= 0.25) ? st[k + 1].x : (k > 0 ? st[k].x - GAP * 0.9 : st[k].x + GAP * 0.9);
          var yy = up ? yEnd + bw * 1.7 : yEnd - bw * 2.7;
          if (!(k > 0 && st[k - 1].d <= 0.25 && !(st[k + 1] && st[k + 1].d <= 0.25))) parts.push('<rect x="' + Math.min(a, b) + '" y="' + yy + '" width="' + Math.abs(b - a) + '" height="' + bw + '" fill="' + c + '"/>');
        }
      }
      gr.forEach(function (i) { beamed[i] = true; });
    });
    stemInfo.forEach(function (s, i) {
      if (!s) return;
      parts.push(line(s.x, s.y1, s.x, s.y2, 1.7, s.color));
      if (!beamed[i] && s.d < 1) { // flags
        var dir = s.up ? 1 : -1, fx = s.x, fy = s.y2;
        var flag = function (oy) { return '<path d="M' + fx + ' ' + (fy + oy) + ' c ' + GAP * 0.2 + ' ' + dir * GAP * 1.1 + ' ' + GAP * 1.4 + ' ' + dir * GAP * 1.3 + ' ' + GAP * 0.9 + ' ' + dir * GAP * 2.8 + ' c ' + GAP * 0.25 + ' ' + (-dir) * GAP * 1.2 + ' ' + (-GAP * 0.5) + ' ' + (-dir) * GAP * 1.6 + ' ' + (-GAP * 0.9) + ' ' + (-dir) * GAP * 1.9 + 'z" fill="' + s.color + '"/>'; };
        parts.push(flag(0));
        if (s.d <= 0.25) parts.push(flag(dir * GAP * 0.9));
      }
    });
    if (opts.endBar !== false && ev.length && clef !== 'none') {
      var ex = width - GAP * 0.6, eyTop = y0, eyBot = grand ? yB + staffH : y0 + staffH;
      parts.push(line(ex - GAP * 0.55, eyTop, ex - GAP * 0.55, eyBot, 1.4));
      parts.push('<rect x="' + (ex - GAP * 0.3) + '" y="' + eyTop + '" width="' + GAP * 0.35 + '" height="' + (eyBot - eyTop) + '" fill="' + INK + '"/>');
    }
    function barline(nx, i) {
      var bx = (xs[i + 1] != null ? (nx + xs[i + 1]) / 2 + GAP * 0.2 : nx + GAP * 2);
      if (i === ev.length - 1) return '';
      var top = y0, bot = grand ? yB + staffH : y0 + staffH;
      if (nLines === 1) { top = y0 - GAP * 1.5; bot = y0 + GAP * 1.5; }
      return line(bx, top, bx, bot, 1.4);
    }
    var h = bottom;
    var cls = opts.cls ? ' class="' + opts.cls + '"' : '';
    return '<svg' + cls + ' viewBox="0 0 ' + Math.round(width) + ' ' + Math.round(h) + '" role="img" aria-label="' + esc(opts.aria || 'music') + '" xmlns="http://www.w3.org/2000/svg" style="max-height:' + (opts.maxH || 260) + 'px">' + parts.join('') + '</svg>';
  };
  /** beam groups (arrays of event indices): eighths/sixteenths inside one beat (4/4, 3/4, 2/4) or 3 eighths (6/8) */
  function beams(ev, ts) {
    var groupLen = /\/8$/.test(ts || '') ? 1.5 : 1, out = [], cur = [], pos = 0, curStart = 0;
    ev.forEach(function (e, i) {
      var g = Math.floor(pos / groupLen + 1e-6);
      var beamable = e.d < 1 && (e.m != null || e.slot != null);
      if (beamable && cur.length && Math.floor(curStart / groupLen + 1e-6) === g) cur.push(i);
      else { if (cur.length > 1) out.push(cur); cur = beamable ? [i] : []; curStart = pos; }
      pos += e.d;
      if (e.bar) { if (cur.length > 1) out.push(cur); cur = []; }
    });
    if (cur.length > 1) out.push(cur);
    return out;
  }
  N.beams = beams;

  // ---------- keyboard diagram ----------
  /** keys({from, to, marks:{midi: color}, labels:{midi: text}, fingers:{midi: n}}) -> SVG */
  N.keys = function (o) {
    o = o || {};
    var from = o.from || 60, to = o.to || 72, W = 40, H = 150, BW = 24, BH = 92;
    var whites = []; for (var m = from; m <= to; m++) if (!T.isBlack(m)) whites.push(m);
    var parts = [], wx = {};
    whites.forEach(function (m, i) { wx[m] = i * W; var c = (o.marks && o.marks[m]) || '#fffdf6'; parts.push('<rect x="' + (i * W + 1) + '" y="1" width="' + (W - 2) + '" height="' + H + '" rx="5" fill="' + c + '" stroke="#5a3a22" stroke-width="2"/>'); });
    for (var b = from; b <= to; b++) if (T.isBlack(b) && wx[b - 1] != null) { var c2 = (o.marks && o.marks[b]) || '#2a2118'; parts.push('<rect x="' + (wx[b - 1] + W - BW / 2) + '" y="1" width="' + BW + '" height="' + BH + '" rx="4" fill="' + c2 + '" stroke="#1b1a17" stroke-width="1.5"/>'); }
    whites.forEach(function (m) { var lab = o.labels && o.labels[m]; if (lab) parts.push(text(wx[m] + W / 2, H - 14, lab, 20, { weight: 800, font: 'Nunito, sans-serif' })); var f = o.fingers && o.fingers[m]; if (f) parts.push('<circle cx="' + (wx[m] + W / 2) + '" cy="' + (H - 48) + '" r="13" fill="#2e6fb5"/>' + text(wx[m] + W / 2, H - 41, String(f), 19, { fill: '#fff', weight: 800, font: 'Nunito, sans-serif' })); });
    return '<svg viewBox="0 0 ' + (whites.length * W + 2) + ' ' + (H + 3) + '" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="keyboard" style="max-height:' + (o.maxH || 170) + 'px">' + parts.join('') + '</svg>';
  };

  // ---------- recorder fingering chart ----------
  // holes: string of 8 chars for thumb + holes 1..7: 'x' closed, 'o' open, 'h' half (thumb pinch)
  N.FINGERINGS = {
    baroque: { C4: 'xxxxxxxx', D4: 'xxxxxxxo', E4: 'xxxxxxoo', F4: 'xxxxxoxx', 'F#4': 'xxxxoxxo', G4: 'xxxxoooo', 'G#4': 'xxxoxxxo', A4: 'xxxooooo', Bb4: 'xxoxxooo', B4: 'xxoooooo', C5: 'xoxooooo', 'C#5': 'oxxooooo', D5: 'ooxooooo', E5: 'hxxxxxoo' },
    german: { C4: 'xxxxxxxx', D4: 'xxxxxxxo', E4: 'xxxxxxoo', F4: 'xxxxxooo', 'F#4': 'xxxxoxxx', G4: 'xxxxoooo', 'G#4': 'xxxoxooo', A4: 'xxxooooo', Bb4: 'xxoxxooo', B4: 'xxoooooo', C5: 'xoxooooo', 'C#5': 'oxxooooo', D5: 'ooxooooo', E5: 'hxxxxxoo' },
  };
  N.fingering = function (note, system) { var f = N.FINGERINGS[system || 'baroque'] || N.FINGERINGS.baroque; return f[note] || f[T.name(T.midi(note))] || null; };
  N.recorder = function (note, system, o) {
    o = o || {};
    var f = N.fingering(note, system);
    var parts = [];
    var W = 120, H = 360;
    parts.push('<defs><linearGradient id="rwood" x1="0" x2="1"><stop offset="0" stop-color="#e9d9b4"/><stop offset=".5" stop-color="#fbf1da"/><stop offset="1" stop-color="#d9c294"/></linearGradient></defs>');
    parts.push('<path d="M48 8 h32 q6 0 6 8 v18 l-4 6 v300 q0 12 -10 14 h-22 q-10 -2 -10 -14 v-300 l-4 -6 v-18 q0 -8 6 -8z" fill="url(#rwood)" stroke="#8a5a33" stroke-width="2.5"/>');
    parts.push('<rect x="56" y="18" width="16" height="7" rx="2" fill="#5a3a22"/>');
    var ys = [86, 120, 154, 206, 240, 274, 308];
    if (f) {
      // thumb (back) hole drawn to the left
      var th = f[0];
      parts.push('<circle cx="20" cy="70" r="13" fill="' + (th === 'x' ? '#2a2118' : '#fffdf6') + '" stroke="#2a2118" stroke-width="2.5"/>' + (th === 'h' ? '<path d="M20 57 a13 13 0 0 0 0 26z" fill="#2a2118"/>' : '') + text(20, 100, 'T', 18, { weight: 800, font: 'Nunito, sans-serif', fill: '#5a3a22' }));
      for (var i = 0; i < 7; i++) {
        var st = f[i + 1], cy = ys[i];
        parts.push('<circle cx="64" cy="' + cy + '" r="12" fill="' + (st === 'x' ? '#2a2118' : '#fffdf6') + '" stroke="#2a2118" stroke-width="2.5"/>');
        parts.push(text(100, cy + 7, String(i + 1), 18, { weight: 800, font: 'Nunito, sans-serif', fill: '#8a7a62' }));
      }
      parts.push(line(34, 180, 94, 180, 2, '#b88a2e'));
      parts.push(text(64, 352, (o.label != null ? o.label : T.letterOf(note).replace('#', '♯').replace('b', '♭')), 22, { weight: 800, font: 'Nunito, sans-serif' }));
    }
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="recorder fingering for ' + esc(note) + '" style="max-height:' + (o.maxH || 300) + 'px">' + parts.join('') + '</svg>';
  };

  // ---------- Curwen hand signs (simple pictograms) ----------
  N.handSign = function (syl, o) {
    o = o || {};
    var skin = '#f1c9a0', st = '#8a5a33', p;
    var shapes = {
      'do': '<rect x="18" y="22" width="44" height="36" rx="12" fill="' + skin + '" stroke="' + st + '" stroke-width="3"/><path d="M24 30 h32 M24 40 h32 M24 50 h32" stroke="' + st + '" stroke-width="2"/><rect x="14" y="30" width="12" height="22" rx="6" fill="' + skin + '" stroke="' + st + '" stroke-width="3"/>',
      're': '<g transform="rotate(-30 40 40)"><rect x="10" y="30" width="58" height="20" rx="9" fill="' + skin + '" stroke="' + st + '" stroke-width="3"/><path d="M40 34 v12 M50 34 v12 M60 35 v10" stroke="' + st + '" stroke-width="2"/></g>',
      'mi': '<rect x="8" y="30" width="64" height="20" rx="9" fill="' + skin + '" stroke="' + st + '" stroke-width="3"/><path d="M42 34 v12 M52 34 v12 M62 35 v10" stroke="' + st + '" stroke-width="2"/>',
      'fa': '<rect x="20" y="16" width="40" height="32" rx="11" fill="' + skin + '" stroke="' + st + '" stroke-width="3"/><rect x="34" y="40" width="12" height="28" rx="6" fill="' + skin + '" stroke="' + st + '" stroke-width="3"/>',
      'sol': '<rect x="30" y="8" width="22" height="64" rx="10" fill="' + skin + '" stroke="' + st + '" stroke-width="3"/><path d="M34 22 h14 M34 32 h14 M34 42 h14" stroke="' + st + '" stroke-width="2"/><rect x="18" y="40" width="16" height="10" rx="5" fill="' + skin + '" stroke="' + st + '" stroke-width="3"/>',
      'la': '<path d="M10 26 q30 -6 46 10 q10 10 6 26 l-14 0 q2 -12 -6 -18 q-12 -8 -32 -4z" fill="' + skin + '" stroke="' + st + '" stroke-width="3"/>',
      'ti': '<rect x="20" y="38" width="34" height="28" rx="10" fill="' + skin + '" stroke="' + st + '" stroke-width="3"/><g transform="rotate(35 46 40)"><rect x="40" y="4" width="11" height="38" rx="5.5" fill="' + skin + '" stroke="' + st + '" stroke-width="3"/></g>',
    };
    p = shapes[syl] || shapes['do'];
    return '<svg viewBox="0 0 80 80" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="hand sign ' + esc(syl) + '" style="max-height:' + (o.maxH || 90) + 'px">' + p + '</svg>';
  };
})();

/* 04-dsp.js */
/* Music Quest — DSP and scoring (pure functions; also loaded by the Node tests). */
(function (root) {
  'use strict';
  var D = {};
  /** RMS level of a frame */
  D.rms = function (buf) { var s = 0; for (var i = 0; i < buf.length; i++) s += buf[i] * buf[i]; return Math.sqrt(s / buf.length); };
  /**
   * YIN pitch detector (de Cheveigné & Kawahara 2002) with parabolic interpolation.
   * Returns {freq, prob} or null. minF/maxF bound the search (defaults 70..2600 Hz).
   */
  D.yin = function (buf, sr, opts) {
    opts = opts || {};
    var thr = opts.threshold || 0.12, minF = opts.minF || 70, maxF = opts.maxF || 2600;
    var n = buf.length, half = Math.floor(n / 2);
    var tauMin = Math.max(2, Math.floor(sr / maxF)), tauMax = Math.min(half - 1, Math.ceil(sr / minF));
    var d = new Float32Array(tauMax + 2);
    for (var tau = 1; tau <= tauMax + 1; tau++) {
      var s = 0;
      for (var i = 0; i < half; i++) { var df = buf[i] - buf[i + tau]; s += df * df; }
      d[tau] = s;
    }
    // cumulative mean normalized difference
    var cmnd = new Float32Array(tauMax + 2); cmnd[0] = 1; var run = 0;
    for (var t = 1; t <= tauMax + 1; t++) { run += d[t]; cmnd[t] = run ? d[t] * t / run : 1; }
    var best = -1;
    for (var t2 = tauMin; t2 <= tauMax; t2++) {
      if (cmnd[t2] < thr) { while (t2 + 1 <= tauMax && cmnd[t2 + 1] < cmnd[t2]) t2++; best = t2; break; }
    }
    if (best < 0) { // no dip under the threshold: take the global minimum if it is reasonably low
      var mv = 1e9; for (var t3 = tauMin; t3 <= tauMax; t3++) if (cmnd[t3] < mv) { mv = cmnd[t3]; best = t3; }
      if (mv > (opts.loose || 0.3)) return null;
    }
    var x0 = best > 1 ? cmnd[best - 1] : cmnd[best], x2 = best + 1 <= tauMax + 1 ? cmnd[best + 1] : cmnd[best], x1 = cmnd[best];
    var denom = 2 * (2 * x1 - x2 - x0), shift = denom ? (x2 - x0) / denom : 0;
    if (Math.abs(shift) > 1) shift = 0;
    var period = best + shift;
    return { freq: sr / period, prob: 1 - Math.min(1, cmnd[best]) };
  };
  D.freqToMidi = function (f) { return 69 + 12 * Math.log2(f / 440); };
  D.midiToFreq = function (m) { return 440 * Math.pow(2, (m - 69) / 12); };
  /** nearest note + cents offset */
  D.noteOf = function (f) { var m = D.freqToMidi(f), r = Math.round(m); return { midi: r, cents: Math.round((m - r) * 100), exact: m }; };
  /**
   * Does a heard frequency match a target written note?
   * transpose: semitones the instrument sounds above written (soprano recorder: +12). Octave slips are forgiven when octaveOk.
   */
  D.matches = function (freq, targetMidi, opts) {
    opts = opts || {};
    var tr = opts.transpose || 0, tol = opts.cents || 45;
    var m = D.freqToMidi(freq) - tr;
    var diff = (m - targetMidi) * 100;
    if (Math.abs(diff) <= tol) return { ok: true, cents: Math.round(diff), octave: 0 };
    if (opts.octaveOk) for (var o = -1; o <= 1; o += 2) { var d2 = (m - targetMidi - 12 * o) * 100; if (Math.abs(d2) <= tol) return { ok: true, cents: Math.round(d2), octave: o }; }
    return { ok: false, cents: Math.round(diff), octave: 0 };
  };

  /**
   * Rhythm scoring. expected: onset times (s); taps: tap times (s), both relative to the same clock.
   * Returns {grades:[{exp, tap, err, grade}], perfect, good, miss, extra, score (0..1), meanErr, pass}
   */
  D.scoreTaps = function (expected, taps, opts) {
    opts = opts || {};
    var win = opts.window || 0.22, perfect = opts.perfect || 0.075, good = opts.good || 0.15;
    var used = new Array(taps.length).fill(false), grades = [], errs = [];
    expected.forEach(function (et) {
      var bi = -1, be = 1e9;
      for (var i = 0; i < taps.length; i++) { if (used[i]) continue; var e = Math.abs(taps[i] - et); if (e < be) { be = e; bi = i; } }
      if (bi >= 0 && be <= win) {
        used[bi] = true;
        var err = taps[bi] - et; errs.push(err);
        grades.push({ exp: et, tap: taps[bi], err: err, grade: Math.abs(err) <= perfect ? 'perfect' : Math.abs(err) <= good ? 'good' : 'ok' });
      } else grades.push({ exp: et, tap: null, err: null, grade: 'miss' });
    });
    var extra = used.filter(function (u) { return !u; }).length;
    var c = { perfect: 0, good: 0, ok: 0, miss: 0 };
    grades.forEach(function (g) { c[g.grade]++; });
    var n = expected.length || 1;
    var score = Math.max(0, (c.perfect + 0.8 * c.good + 0.5 * c.ok - 0.5 * extra) / n);
    var meanErr = errs.length ? errs.reduce(function (a, b) { return a + b; }, 0) / errs.length : 0;
    return { grades: grades, perfect: c.perfect, good: c.good, ok: c.ok, miss: c.miss, extra: extra, score: score, meanErr: meanErr, pass: score >= (opts.passAt || 0.7) && c.miss <= Math.max(1, Math.floor(n / 6)) };
  };
  /** onset times (s) from beat durations at bpm starting at t0 (rests skipped) */
  D.onsets = function (events, bpm, t0) {
    var spb = 60 / bpm, t = t0 || 0, out = [];
    events.forEach(function (e) { if (e.m != null || e.tap) out.push(t); t += e.d * spb; });
    return out;
  };
  /** simple sound-activity detector state machine: feed levels, get whether the player is playing */
  D.activity = function (opts) {
    opts = opts || {};
    var thr = opts.threshold || 0.02, last = -1e9;
    return { feed: function (level, t) { if (level > thr) last = t; return t - last < (opts.holdMs || 1500); }, lastActive: function () { return last; } };
  };

  if (root && root.MQ) root.MQ.dsp = D;
  if (typeof module === 'object' && module.exports) module.exports = D;
})(typeof window !== 'undefined' ? window : null);

/* 05-input.js */
/* Music Quest — instrument input: on-screen piano, Mac keyboard, Web MIDI, microphone pitch, tap pad. */
(function () {
  'use strict';
  var MQ = window.MQ, T = MQ.theory, A = MQ.audio, D = MQ.dsp;
  var I = (MQ.input = {});
  var subs = [];
  I.on = function (fn) { subs.push(fn); return function () { subs = subs.filter(function (f) { return f !== fn; }); }; };
  I.emit = function (ev) {
    ev.t = ev.t != null ? ev.t : A.now();
    if (ev.type === 'note') { if (MQ.P) MQ.P.stats.notesPlayed = (MQ.P.stats.notesPlayed || 0) + 1; I.lastActivity = Date.now(); }
    subs.slice().forEach(function (f) { try { f(ev); } catch (e) { MQ.logError(e); } });
    MQ.emit('input', ev);
  };
  I.lastActivity = 0;
  /** convert a DOM event time to AudioContext time */
  I.ctxTime = function (domEvent) {
    var now = A.now();
    if (!domEvent || !domEvent.timeStamp) return now;
    var lag = (performance.now() - domEvent.timeStamp) / 1000;
    return now - Math.max(0, Math.min(lag, 0.2));
  };

  // ---------- on-screen piano ----------
  var KEYMAP = { a: 0, w: 1, s: 2, e: 3, d: 4, f: 5, t: 6, g: 7, y: 8, h: 9, u: 10, j: 11, k: 12, o: 13, l: 14, p: 15, ';': 16, "'": 17 };
  I.KEYMAP = KEYMAP;
  var pianos = [];
  /**
   * MQ.piano({from, to, labels:'auto'|'letters'|'solfa'|'none', sound:true, inst, onNote(midi), keyBase})
   * returns {el, mark(midi, cls), unmark(midi), clear(), flash(midi, cls), destroy()}
   */
  MQ.piano = function (opts) {
    opts = opts || {};
    var from = opts.from || 60, to = opts.to || 72;
    var el = MQ.h('div.piano', { 'data-instrument': 'piano', role: 'group', 'aria-label': 'Piano keyboard' });
    var keys = {}, held = {};
    var whites = [];
    for (var m = from; m <= to; m++) if (!T.isBlack(m)) whites.push(m);
    var whiteW = 100 / whites.length;
    var inner = MQ.h('div.piano-keys', { style: { '--n': whites.length } });
    el.appendChild(inner);
    function labelFor(mm) {
      var mode = opts.labels || 'auto';
      if (mode === 'auto') mode = (MQ.P && MQ.P.settings.names) || 'letters';
      if (mode === 'none') return '';
      if (mode === 'solfa') return T.solfa(mm, opts.tonic || 60);
      if (mode === 'cmark') return mm % 12 === 0 ? 'C' : '';
      return T.pcName(mm);
    }
    whites.forEach(function (mm, i) {
      var k = MQ.h('div.key.white', { 'data-midi': mm, style: { left: (i * whiteW) + '%', width: whiteW + '%' } }, MQ.h('span.klabel', labelFor(mm)));
      if (mm === 60 && opts.markC !== false) k.classList.add('middle-c');
      keys[mm] = k; inner.appendChild(k);
    });
    for (var b = from; b <= to; b++) if (T.isBlack(b)) {
      var wi = whites.indexOf(b - 1); if (wi < 0) continue;
      var kb = MQ.h('div.key.black', { 'data-midi': b, style: { left: ((wi + 1) * whiteW - whiteW * 0.3) + '%', width: (whiteW * 0.6) + '%' } });
      keys[b] = kb; inner.appendChild(kb);
    }
    var pointerDown = false;
    function press(mm, ev, src) {
      if (!keys[mm] || held[mm]) return;
      keys[mm].classList.add('down');
      held[mm] = opts.sound === false ? { off: function () {} } : A.noteOn(mm, 0.8, opts.inst);
      var e = { type: 'note', midi: mm, vel: 0.8, src: src || 'screen', t: I.ctxTime(ev) };
      if (opts.onNote) opts.onNote(mm, e);
      I.emit(e);
    }
    function release(mm) { if (!held[mm]) return; held[mm].off(); delete held[mm]; if (keys[mm]) keys[mm].classList.remove('down'); I.emit({ type: 'noteoff', midi: mm, src: 'screen' }); }
    inner.addEventListener('pointerdown', function (e) {
      var k = e.target.closest('.key'); if (!k) return;
      e.preventDefault(); pointerDown = true;
      try { inner.setPointerCapture && inner.releasePointerCapture(e.pointerId); } catch (x) {}
      press(+k.getAttribute('data-midi'), e);
    });
    inner.addEventListener('pointerover', function (e) { if (!pointerDown) return; var k = e.target.closest('.key'); if (k) press(+k.getAttribute('data-midi'), e); });
    inner.addEventListener('pointerout', function (e) { var k = e.target.closest('.key'); if (k) release(+k.getAttribute('data-midi')); });
    var up = function () { pointerDown = false; Object.keys(held).forEach(function (mm) { release(+mm); }); };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    var api = {
      el: el, from: from, to: to,
      mark: function (mm, cls) { if (keys[mm]) keys[mm].classList.add(cls || 'mark'); },
      unmark: function (mm, cls) { if (keys[mm]) keys[mm].classList.remove(cls || 'mark'); },
      clear: function () { Object.keys(keys).forEach(function (mm) { keys[mm].classList.remove('mark', 'good', 'hint', 'bad', 'next', 'played'); }); },
      flash: function (mm, cls) { if (!keys[mm]) return; keys[mm].classList.add(cls || 'good'); setTimeout(function () { if (keys[mm]) keys[mm].classList.remove(cls || 'good'); }, 450); },
      setLabels: function (mode) { opts.labels = mode; Object.keys(keys).forEach(function (mm) { var s = keys[mm].querySelector('.klabel'); if (s) s.textContent = labelFor(+mm); }); },
      press: press, release: release, keys: keys,
      keyBase: opts.keyBase || (from <= 60 && to >= 72 ? 60 : from - (from % 12)),
      destroy: function () { window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); pianos = pianos.filter(function (p) { return p !== api; }); },
    };
    pianos.push(api);
    return api;
  };
  // Mac keyboard: A W S E D F T G Y H U J K ... plays the most recent piano; Z / X shift the octave.
  var downKeys = {};
  window.addEventListener('keydown', function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    var tg = e.target; if (tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.isContentEditable)) return;
    var p = pianos[pianos.length - 1];
    var k = (e.key || '').toLowerCase();
    if (e.key === ' ' || e.code === 'Space') { if (I.tapListeners > 0) { e.preventDefault(); if (!e.repeat) I.emit({ type: 'tap', src: 'space', t: I.ctxTime(e) }); } return; }
    if (!p || !document.body.contains(p.el)) return;
    if (k === 'z') { p.keyBase -= 12; MQ.toast('Keys start at ' + T.name(p.keyBase)); return; }
    if (k === 'x') { p.keyBase += 12; MQ.toast('Keys start at ' + T.name(p.keyBase)); return; }
    if (!(k in KEYMAP) || e.repeat) return;
    var mm = p.keyBase + KEYMAP[k];
    if (mm < p.from || mm > p.to) return;
    e.preventDefault(); downKeys[k] = mm; p.press(mm, e, 'keyboard');
  });
  window.addEventListener('keyup', function (e) {
    var k = (e.key || '').toLowerCase(); var p = pianos[pianos.length - 1];
    if (downKeys[k] != null && p) { p.release(downKeys[k]); delete downKeys[k]; }
  });

  // ---------- tap pad (rhythm) ----------
  I.tapListeners = 0;
  MQ.tapPad = function (opts) {
    opts = opts || {};
    var el = MQ.h('div.tappad', { 'data-instrument': 'tap', role: 'button', 'aria-label': opts.label || 'Tap', tabindex: '-1' }, [MQ.h('span.tappad-icon', opts.icon || '🥁'), MQ.h('span.tappad-label', opts.label || 'Tap')]);
    el.addEventListener('pointerdown', function (e) {
      e.preventDefault(); el.classList.add('hit'); setTimeout(function () { el.classList.remove('hit'); }, 110);
      if (opts.sound !== false) A.hit(opts.hit || 'wood');
      I.emit({ type: 'tap', src: 'pad', t: I.ctxTime(e) });
    });
    I.tapListeners++;
    return { el: el, destroy: function () { I.tapListeners = Math.max(0, I.tapListeners - 1); } };
  };

  // ---------- Web MIDI ----------
  var midi = (MQ.midi = { access: null, inputs: [], status: 'off', sustain: false });
  midi.supported = function () { return !!navigator.requestMIDIAccess; };
  midi.init = function () {
    if (!midi.supported()) { midi.status = 'unsupported'; return Promise.resolve(false); }
    if (midi.access) return Promise.resolve(true);
    return navigator.requestMIDIAccess({ sysex: false }).then(function (acc) {
      midi.access = acc; midi.status = 'on';
      var hook = function () {
        midi.inputs = [];
        acc.inputs.forEach(function (inp) { midi.inputs.push(inp.name || 'MIDI device'); inp.onmidimessage = onMsg; });
        MQ.emit('midi', midi.inputs);
      };
      hook(); acc.onstatechange = hook;
      return true;
    }, function () { midi.status = 'denied'; return false; });
  };
  function onMsg(e) {
    var d = e.data; if (!d || d.length < 2) return;
    var cmd = d[0] & 0xf0, note = d[1], vel = d.length > 2 ? d[2] : 0;
    var t = I.ctxTime(e);
    if (cmd === 0x90 && vel > 0) {
      if (MQ.P && MQ.P.settings.midiSound) A.note(note, { vel: vel / 127, dur: 0.5 });
      I.emit({ type: 'note', midi: note, vel: vel / 127, src: 'midi', t: t });
      pianos.forEach(function (p) { if (p.keys[note]) { p.keys[note].classList.add('down'); } });
    } else if (cmd === 0x80 || (cmd === 0x90 && vel === 0)) {
      I.emit({ type: 'noteoff', midi: note, src: 'midi', t: t });
      pianos.forEach(function (p) { if (p.keys[note]) p.keys[note].classList.remove('down'); });
    } else if (cmd === 0xb0 && note === 64) midi.sustain = vel >= 64;
  }
  midi._onMsg = onMsg; // for tests

  // ---------- microphone ----------
  var mic = (MQ.mic = { on: false, level: 0, lastActive: 0, stream: null, transpose: 0 });
  var analyser = null, buf = null, loopId = null, srcNode = null, stable = { m: null, n: 0, emitted: false }, silentFrames = 0;
  mic.supported = function () { return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia); };
  mic.start = function () {
    if (mic.on) return Promise.resolve(true);
    if (!mic.supported()) return Promise.resolve(false);
    var ctx = A.ctx(); if (!ctx) return Promise.resolve(false);
    return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }).then(function (stream) {
      mic.stream = stream; mic.on = true;
      srcNode = ctx.createMediaStreamSource(stream);
      analyser = ctx.createAnalyser(); analyser.fftSize = 2048; buf = new Float32Array(analyser.fftSize);
      srcNode.connect(analyser);
      loopId = setInterval(poll, 40);
      MQ.emit('mic', true);
      return true;
    }, function (err) { mic.error = String(err && err.name || err); return false; });
  };
  mic.stop = function () {
    if (!mic.on) return;
    clearInterval(loopId); mic.on = false;
    try { mic.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
    try { srcNode.disconnect(); } catch (e) {}
    MQ.emit('mic', false);
  };
  mic.threshold = 0.012;
  function poll() {
    if (!analyser) return;
    analyser.getFloatTimeDomainData(buf);
    var lvl = D.rms(buf); mic.level = lvl;
    var now = Date.now();
    if (lvl > mic.threshold * 1.5) { mic.lastActive = now; I.lastActivity = now; }
    MQ.emit('miclevel', lvl);
    if (lvl < mic.threshold) { silentFrames++; if (silentFrames > 2) { stable = { m: null, n: 0, emitted: false }; } return; }
    silentFrames = 0;
    var r = D.yin(buf, A.ctx().sampleRate, { threshold: 0.15 });
    if (!r || r.prob < 0.7) return;
    var nn = D.noteOf(r.freq);
    if (nn.midi === stable.m) stable.n++; else stable = { m: nn.midi, n: 1, emitted: false };
    MQ.emit('micpitch', { freq: r.freq, midi: nn.midi, cents: nn.cents, level: lvl });
    if (stable.n >= 3 && !stable.emitted) {
      stable.emitted = true;
      I.emit({ type: 'micnote', midi: nn.midi, freq: r.freq, cents: nn.cents, level: lvl, src: 'mic' });
    }
  }
  mic._poll = poll;
})();

/* 06-wallet.js */
/* Music Quest — rewards: Family Wallet hooks (shared module), Gold Skulltula secrets, belt badges, activity. */
(function () {
  'use strict';
  var MQ = window.MQ;
  var W = (MQ.wallet = {});
  var APP = 'music';
  function FW() { return window.FamilyWallet || null; }
  W.FW = FW;
  W.skin = function () { return (MQ.P && MQ.P.settings.look === 'grove') ? 'grove' : 'hyrule'; };
  W.log = []; // every hook call (tests read this)
  function rec(kind, data) { W.log.push({ kind: kind, data: data, at: Date.now() }); if (W.log.length > 200) W.log.shift(); MQ.emit('wallet', { kind: kind, data: data }); }

  // ---------- earning hooks ----------
  W.answer = function (correct, lessonId) { rec('answer', { correct: correct, lessonId: lessonId }); var f = FW(); if (f) try { return f.answer(APP, !!correct, 'music:' + lessonId); } catch (e) { MQ.logError(e); } return 0; };
  W.finish = function (reason, ref) { rec('finish', { reason: reason }); var f = FW(); if (f) try { return f.finishUnit(APP, reason, ref); } catch (e) { MQ.logError(e); } return 0; };
  W.boss = function (reason, ref) { rec('boss', { reason: reason }); var f = FW(); if (f) try { return f.beatBoss(APP, reason, ref); } catch (e) { MQ.logError(e); } return 0; };
  W.comeback = function (reason) { rec('comeback', { reason: reason }); var f = FW(); if (f) try { return f.comeback(APP, reason); } catch (e) { MQ.logError(e); } return 0; };
  W.bonus = function (n, reason, tag) { rec('bonus', { n: n, reason: reason }); var f = FW(); if (f) try { return f.earn(APP, 'effort', n, reason, { tag: tag || 'bonus' }); } catch (e) { MQ.logError(e); } return 0; };
  W.rupees = function (n, reason) { rec('rupees', { n: n, reason: reason }); var f = FW(); if (f && f.earnRupees) try { return f.earnRupees(APP, n, reason); } catch (e) { MQ.logError(e); } return 0; };
  W.balance = function () { var f = FW(); try { return f ? f.balance() : null; } catch (e) { return null; } };

  // ---------- activity tracker (active learning minutes) ----------
  var tracker = null, practiceTimer = null;
  W.isLearning = function () { var c = MQ.current(); return !!(c && c.learning); };
  W.start = function () {
    var f = FW(); if (!f || tracker) return;
    try { f.migrateApp(APP, { rupees: 0, tokens: 0, owned: [] }); } catch (e) { MQ.logError(e); }
    registerBelts();
    try { tracker = f.startTracker(APP, { isLearning: W.isLearning }); } catch (e) { MQ.logError(e); }
    // sound counts as activity: the mic hears him playing his real piano or recorder
    MQ.on('miclevel', function (lvl) { if (lvl > (MQ.mic.threshold * 1.5) && W.isLearning()) W.poke('mic'); });
    MQ.on('input', function (ev) { if (ev.type === 'note' || ev.type === 'micnote' || ev.type === 'tap') W.poke(ev.src); });
  };
  W.poke = function (why) { if (tracker && tracker.poke) tracker.poke(); W.lastPoke = { why: why, at: Date.now() }; };
  /** practice timer: while it runs, recent sound (mic) or a tap within 3 minutes keeps the time active */
  W.practiceTimer = function (on) {
    clearInterval(practiceTimer); practiceTimer = null;
    if (!on) return;
    var started = Date.now();
    W.practiceStartedAt = started;
    practiceTimer = setInterval(function () {
      var now = Date.now();
      var heard = MQ.mic && MQ.mic.on && now - (MQ.mic.lastActive || 0) < 60000;
      var touched = now - (MQ.input.lastActivity || 0) < 180000;
      if (W.isLearning() && (heard || touched)) W.poke('practice');
    }, 5000);
  };

  // ---------- UI mounts (from the shared module) ----------
  W.imageFor = function (kitId) { if (MQ.art && MQ.art.isGrove()) return null; return MQ.art ? MQ.art.byKitId(kitId) : null; }; // the grove look shows emoji, never fan art
  W.pinCheck = function () { return MQ.parent ? MQ.parent.askPin() : Promise.resolve(false); };
  // one counter for the whole session (re-attached to each new top bar; re-mounted only when the look changes)
  var counter = null;
  W.mountCounter = function (el) {
    var f = FW();
    if (!f) { el.appendChild(MQ.h('span.tb-fallback', '♪')); return; }
    if (counter && counter.skin !== W.skin()) { try { counter.api.destroy(); } catch (e) {} counter = null; }
    if (!counter) {
      var holder = MQ.h('span.tb-counter');
      try { counter = { skin: W.skin(), holder: holder, api: f.mountCounter(holder, { app: APP, skin: W.skin(), onOpen: function () { MQ.audio.sfx('select'); MQ.go('treasure'); } }) }; } catch (e) { MQ.logError(e); return; }
    }
    el.appendChild(counter.holder);
    try { counter.api.update(); } catch (e) {}
  };
  W.updateCounter = function () { if (counter && counter.api) try { counter.api.update(); } catch (e) {} };
  W.mountWallet = function (el) {
    var f = FW(); if (!f) return;
    return f.mountWallet(el, { app: APP, skin: W.skin(), imageFor: W.imageFor, pinCheck: W.pinCheck, renderSecrets: W.renderSecrets, onOpenMarket: function () { MQ.go('market'); } });
  };
  W.mountMarket = function (el) { var f = FW(); if (!f) return; return f.mountMarket(el, { app: APP, skin: W.skin(), imageFor: W.imageFor }); };
  W.mountParent = function (el) { var f = FW(); if (!f) return; return f.mountParent(el, { app: APP, skin: W.skin() }); };
  W.applyEquipped = function () {
    var f = FW(); if (!f || W._unsub) return;
    try {
      W._unsub = f.applyEquipped({
        setBackground: function (item) { W.equippedBg = item ? (item.image || null) : null; W.equippedBgTall = item ? (item.portrait || null) : null; if (MQ.current() && MQ.current().name === 'home') MQ.setScene('home'); },
        setBuddy: function (item) { W.buddy = item ? item.image : null; MQ.emit('buddy', W.buddy); },
        setNaviColor: function (item) { document.documentElement.style.setProperty('--navi-hue', item && item.hue != null ? item.hue : 205); },
        setMusic: function (item) { W.homeTrack = item ? item.track : null; },
        setTitle: function (item) { W.title = item ? f.itemName(item, W.skin()) : null; MQ.emit('title', W.title); },
      });
    } catch (e) { MQ.logError(e); }
  };

  // ---------- Gold Skulltulas (18: 6 hidden finds + 12 effort achievements) ----------
  W.SECRETS = [
    { id: 'tap_navi', kind: 'find', name: 'Fairy tickle', hint: 'Someone on Home likes taps.' },
    { id: 'secret_song', kind: 'find', name: 'Old forest song', hint: 'Play a song from a fairy tale ocarina.' },
    { id: 'scale_run', kind: 'find', name: 'Staircase', hint: 'Climb all the white keys from C to C.' },
    { id: 'chord_bloom', kind: 'find', name: 'Chord flower', hint: 'Three friends in one sound.' },
    { id: 'midi_hello', kind: 'find', name: 'Real piano', hint: 'Plug in a digital piano.' },
    { id: 'mic_hello', kind: 'find', name: 'Listening ears', hint: 'Let the app hear you play.' },
    { id: 'first_lesson', kind: 'effort', name: 'First steps', hint: 'Finish a path lesson.' },
    { id: 'placement', kind: 'effort', name: 'Know your level', hint: 'Finish Check my level.' },
    { id: 'boss_1', kind: 'effort', name: 'Boss beaten', hint: 'Win a boss battle.' },
    { id: 'bosses_5', kind: 'effort', name: 'Five bosses', hint: 'Win five boss battles.' },
    { id: 'practice_1', kind: 'effort', name: 'Practice quest', hint: 'Finish a piano practice quest.' },
    { id: 'practice_3days', kind: 'effort', name: 'Three days', hint: 'Practice three days in a row.' },
    { id: 'perfect3', kind: 'effort', name: 'Three perfect', hint: 'Play it right 3 times in a row.' },
    { id: 'tempo_full', kind: 'effort', name: 'Full speed', hint: 'Reach 100% tempo on a piece.' },
    { id: 'recording', kind: 'effort', name: 'Studio star', hint: 'Record yourself and listen back.' },
    { id: 'signoff3', kind: 'effort', name: 'Grown-up applause', hint: 'A grown-up hears you 3 times.' },
    { id: 'belt_white', kind: 'effort', name: 'White belt', hint: 'Earn the recorder white belt.' },
    { id: 'composer', kind: 'effort', name: 'Composer', hint: 'Save a song you wrote.' },
  ];
  W.found = function (id) { return !!(MQ.P && MQ.P.secrets.found[id]); };
  W.foundCount = function () { return MQ.P ? Object.keys(MQ.P.secrets.found).length : 0; };
  W.secret = function (id) {
    if (!MQ.P || W.found(id)) return false;
    var s = W.SECRETS.filter(function (x) { return x.id === id; })[0]; if (!s) return false;
    MQ.P.secrets.found[id] = new Date().toISOString(); MQ.save();
    rec('secret', { id: id });
    var f = FW(); if (f) try { f.secret(APP, MQ.word('skulltula') + ': ' + s.name); } catch (e) { MQ.logError(e); }
    MQ.audio.sfx('secret');
    MQ.celebrateSecret && MQ.celebrateSecret(s);
    return true;
  };
  W.renderSecrets = function (el) {
    el.innerHTML = '';
    var n = W.foundCount();
    el.appendChild(MQ.h('p.secrets-count', n + ' of 18 ' + MQ.word('skulltulas')));
    var grid = MQ.h('div.secrets-grid');
    W.SECRETS.forEach(function (s) {
      var got = W.found(s.id);
      grid.appendChild(MQ.h('div.secret' + (got ? '.got' : ''), [MQ.h('span.secret-icon', got ? '🕷️' : '❔'), MQ.h('b', got ? s.name : (s.kind === 'find' ? 'Hidden' : s.name)), MQ.h('small', got ? 'Found!' : s.hint)]));
    });
    el.appendChild(grid);
    var belts = MQ.recorder ? MQ.recorder.earnedBelts() : [];
    if (belts.length) el.appendChild(MQ.h('p.secrets-count', 'Recorder belts: ' + belts.map(function (b) { return b.name; }).join(', ')));
  };
  // belt badges are free cosmetic trophies that appear once earned
  function registerBelts() {
    var f = FW(); if (!f || !MQ.recorder) return;
    var items = MQ.recorder.earnedBelts().map(W.beltItem);
    try { if (items.length) f.registerItems(items); } catch (e) { MQ.logError(e); }
  }
  W.beltItem = function (b) { return { id: 'music.belt_' + b.id, app: 'music', cat: 'trophy', price: 0, free: true, emoji: '🥋', image: null, name: { hyrule: b.name + ' (recorder)', grove: b.name + ' (recorder)', classic: b.name + ' (recorder)' } }; };
  W.registerBelt = function (b) { var f = FW(); if (f) try { f.registerItems([W.beltItem(b)]); } catch (e) { MQ.logError(e); } };

  // ---------- streak bookkeeping for the practice track (the wallet does its own 3-day streak) ----------
  W.markPracticeDay = function () {
    var P = MQ.P, d = MQ.today();
    if (!P.practice.days[d]) P.practice.days[d] = { quests: 0 };
    P.practice.days[d].quests++;
    var streak = 0, t = new Date();
    for (var i = 0; i < 60; i++) { var k = MQ.today(new Date(t.getFullYear(), t.getMonth(), t.getDate() - i)); if (P.practice.days[k]) streak++; else break; }
    if (streak >= 3) W.secret('practice_3days');
    MQ.save();
    return streak;
  };
})();

/* 07-curriculum.js */
/* Music Quest — curriculum: item generators and the level/lesson path (L0-L10). */
(function () {
  'use strict';
  var MQ = window.MQ, T = MQ.theory, N = MQ.notation, A = MQ.audio;
  var C = (MQ.curr = {});
  var pick = MQ.pick, shuffle = MQ.shuffle, R = MQ.rand;

  // ---------- sound helpers ----------
  function playSeq(str, bpm, inst, slow) { return A.seq(T.events(T.parse(str)), { bpm: (bpm || 96) * (slow ? 0.7 : 1), inst: inst }).done; }
  function playNotes(ms, gap, inst, slow, vel) { var ev = ms.map(function (m) { return { m: m, d: 1, v: vel }; }); return A.seq(ev, { bpm: (gap || 100) * (slow ? 0.7 : 1), inst: inst }).done; }
  C.playSeq = playSeq; C.playNotes = playNotes;
  function staff(o) { return N.staff(o); }
  function choice(say, choices, answer, extra) { var it = { kind: 'choice', say: say, choices: choices, answer: answer }; for (var k in extra) it[k] = extra[k]; return it; }

  // ---------- rhythm patterns ----------
  var R1 = ['q q q q', 'q q e e q', 'e e q q q', 'q e e q q', 'e e e e q q', 'q q r q', 'q r q q', 'e e q r q', 'q q e e e e', 'e e e e e e q', 'q r e e q', 'r q q q'];
  var R5 = ['h q q', 'h h', 'w', 'h. q', 'q h q', 'q q h', 'q. e q q', 'q. e h', 'e q e q q', 'e q e h', 'q e q e q', 'h r q', 'q r h'];
  var R6 = ['q. q.', 'q e q e', 'e e e q.', 'q. e e e', 'q e e e e'];
  var R16 = ['s s s s q q q', 'q s s s s q q', 'e s s q q q', 's s e q h'];
  function rhythmEvents(pat, pitch) { return pat.split(' ').map(function (c) { var rest = c === 'r'; var code = rest ? 'q' : c; return { m: rest ? null : (pitch || 72), d: T.durOf(code), n: rest ? null : T.name(pitch || 72), code: code }; }); }
  C.rhythmEvents = rhythmEvents;
  function rhythmSvg(pat, o) { o = o || {}; var ev = rhythmEvents(pat, 71).map(function (e) { return { n: e.n, m: e.m, d: e.d, slot: e.m != null ? 0 : null }; }); return staff({ clef: 'none', lines: 1, notes: ev, labels: o.labels === false ? null : 'rhythm', stick: !!o.stick, padTop: 4, padBottom: 1.5, ts: o.ts, hideTs: !o.ts, maxH: o.maxH || 150, endBar: false, stemsUp: true }); }
  C.rhythmSvg = rhythmSvg;

  // ---------- generators (each returns an item) ----------
  var G = (C.gen = {});
  // L0 musical ears
  G.beat = function (d) { var song = pick(['mary', 'hot_cross_buns', 'twinkle', 'au_clair', 'lightly_row']); var s = T.song(song); var bpm = 80 + R(3) * 10; var n = 8; return { kind: 'tap', mode: 'beat', say: 'Tap the steady beat.', hint: 'Tap when the drum ticks.', bpm: bpm, beats: n, song: s, pattern: new Array(n).fill(0).map(function () { return { d: 1, m: 72 }; }), countIn: 4, guide: true }; };
  G.highlow = function (d) { var iv = d >= 2 ? pick([3, 4, 5]) : d >= 1 ? pick([5, 7]) : pick([12, 10, 9]); var a = 60 + R(8), up = Math.random() < 0.5; var b = up ? a + iv : a - iv; if (b < 48) { b = a + iv; up = true; }
    return choice('Is the second sound higher or lower?', [{ label: 'Higher', icon: '⬆️', value: 'up' }, { label: 'Lower', icon: '⬇️', value: 'down' }], up ? 'up' : 'down', { hint: 'Birds sing high, bears growl low.', play: function (slow) { return playNotes([a, b], 70, 'piano', slow); }, skill: 'ear:highlow' }); };
  G.loudsoft = function () { var loud = Math.random() < 0.5; return choice('Loud or soft?', [{ label: 'Loud', icon: '🦁', value: 'loud' }, { label: 'Soft', icon: '🐭', value: 'soft' }], loud ? 'loud' : 'soft', { hint: 'A lion roars, a mouse whispers.', play: function (slow) { return A.seq(T.events(T.parse('C4:q E4:q G4:h')), { bpm: 100, vel: loud ? 1 : 0.08 }).done; }, skill: 'ear:loudsoft' }); };
  G.fastslow = function () { var fast = Math.random() < 0.5; return choice('Fast or slow?', [{ label: 'Fast', icon: '🐇', value: 'fast' }, { label: 'Slow', icon: '🐢', value: 'slow' }], fast ? 'fast' : 'slow', { hint: 'Count the sounds in your head.', play: function () { return playSeq('C4:q D4:q E4:q F4:q G4:q', fast ? 170 : 62); }, skill: 'ear:fastslow' }); };
  G.longshort = function () { var long = Math.random() < 0.5; return choice('Long or short?', [{ label: 'Long', icon: '〰️', value: 'long' }, { label: 'Short', icon: '•', value: 'short' }], long ? 'long' : 'short', { hint: 'A long sound keeps going.', play: function () { var m = 64 + R(5); return A.seq([{ m: m, d: 1, hold: long ? 1.6 : 0.12 }], { bpm: 60, inst: 'recorder' }).done; }, skill: 'ear:longshort' }); };
  G.echo = function (d) { var pat = pick(d >= 1 ? R1 : R1.slice(0, 5)); return { kind: 'tap', mode: 'echo', say: 'Listen, then tap it back.', hint: 'Say it: ta, ti-ti, ta.', bpm: 84, pattern: rhythmEvents(pat), countIn: 0, skill: 'rhythm:echo' }; };
  // L1 rhythm I
  G.rhythm_read = function (d, o) { o = o || {}; var pool = o.pool || (d >= 2 ? R1 : R1.slice(0, 6)); var pat = pick(pool); return { kind: 'tap', mode: 'read', say: 'Read it, then tap it.', hint: 'Ta is one tap, ti-ti is two quick taps.', bpm: o.bpm || 76, pattern: rhythmEvents(pat), countIn: 4, visual: function () { return rhythmSvg(pat, { stick: o.stick, ts: o.ts }); }, skill: 'rhythm:read' }; };
  G.rhythm_hear = function (d, o) { o = o || {}; var pool = o.pool || R1; var opts = MQ.sample(pool, 3); var ans = opts[0]; var ch = shuffle(opts).map(function (p) { return { svg: rhythmSvg(p, { labels: o.labels !== false, maxH: 110 }), value: p, label: '' }; });
    return choice('Which rhythm did you hear?', ch, ans, { hint: 'Count the quick ti-ti sounds.', play: function (slow) { return A.seq(rhythmEvents(ans), { bpm: slow ? 66 : 84 }).done; }, skill: 'rhythm:hear' }); };
  G.rest_find = function () { var pat = pick(['q q r q', 'q r q q', 'r q q q', 'q q q r']); var idx = pat.split(' ').indexOf('r'); var opts3 = MQ.shuffle([1, 2, 3, 4].filter(function (n) { return n !== idx + 1; })).slice(0, 2).concat([idx + 1]).sort(); return choice('Which beat is silent?', opts3.map(function (n) { return { label: 'Beat ' + n, value: n }; }), idx + 1, { hint: 'The rest is a quiet beat.', visual: function () { return rhythmSvg(pat); }, play: function (slow) { return A.seq(rhythmEvents(pat), { bpm: slow ? 60 : 80 }).done; }, skill: 'rhythm:rest' }); };
  // L2 pitch I (sol = G4, mi = E4, la = A4, do = C4)
  var SOL = { mi: 64, sol: 67, la: 69, do: 60, re: 62 };
  function contourSvg(syls, lines) { var slotOf = { do: -2, re: -1, mi: 0, fa: 1, sol: 2, la: 3 }; var ev = syls.map(function (s) { return { n: 'C4', m: SOL[s], d: 1, slot: lines === 5 ? null : slotOf[s] }; }); if (lines === 5) ev = syls.map(function (s) { return { n: T.name(SOL[s]), m: SOL[s], d: 1 }; }); return staff({ clef: lines === 5 ? 'treble' : 'none', lines: lines || 2, notes: ev, headsOnly: true, labels: null, padTop: 2.5, padBottom: 2.5, maxH: 120, endBar: false }); }
  C.contourSvg = contourSvg;
  G.solmi_hear = function (d, o) { o = o || {}; var set = o.set || (d >= 1 ? ['sol', 'mi', 'la'] : ['sol', 'mi']); var len = o.len || 3; var make = function () { var a = []; for (var i = 0; i < len; i++) a.push(pick(set)); return a; };
    var ans = make(), seen = { }; seen[ans.join()] = 1; var opts = [ans]; var guard = 0; while (opts.length < 3 && guard++ < 50) { var x = make(); if (!seen[x.join()]) { seen[x.join()] = 1; opts.push(x); } }
    var lines = o.lines || 2;
    return choice('Which picture matches the song?', shuffle(opts).map(function (s) { return { svg: contourSvg(s, lines), value: s.join(), label: '' }; }), ans.join(), { hint: 'Sol is high, mi is a little lower.', play: function (slow) { return playNotes(ans.map(function (s) { return SOL[s]; }), 84, 'voice', slow); }, skill: 'pitch:solmi' }); };
  G.solmi_sign = function (d) { var set = d >= 1 ? ['sol', 'mi', 'la'] : ['sol', 'mi']; var s = pick(set);
    return choice('Sol, then which note?', set.map(function (x) { return { svg: N.handSign(x, { maxH: 70 }), label: x, value: x }; }), s, { hint: 'Listen: same, lower or higher?', play: function (slow) { return playNotes([SOL.sol, SOL[s]], 80, 'voice', slow); }, skill: 'pitch:sign' }); };
  G.contour = function (d) { var a = 62 + R(7); var mv = pick(['up', 'down', 'same']); var b = mv === 'up' ? a + 2 + R(3) : mv === 'down' ? a - 2 - R(3) : a;
    return choice('Did the melody go up, down or stay?', [{ label: 'Up', icon: '↗️', value: 'up' }, { label: 'Down', icon: '↘️', value: 'down' }, { label: 'Same', icon: '➡️', value: 'same' }], mv, { hint: 'Hum the two notes softly.', play: function (slow) { return playNotes([a, b], 80, 'ocarina', slow); }, skill: 'pitch:contour' }); };
  // L3 staff landmarks
  var TREBLE_EASY = ['C4', 'D4', 'E4', 'F4', 'G4'], TREBLE_MID = ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5'], TREBLE_ALL = ['A3', 'B3', 'C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5', 'D5', 'E5', 'F5', 'G5', 'A5', 'C6'];
  var BASS_EASY = ['C3', 'D3', 'E3', 'F3', 'G3'], BASS_ALL = ['C2', 'E2', 'F2', 'G2', 'A2', 'B2', 'C3', 'D3', 'E3', 'F3', 'G3', 'A3', 'B3', 'C4', 'D4', 'E4'];
  C.TREBLE_EASY = TREBLE_EASY; C.TREBLE_ALL = TREBLE_ALL; C.BASS_ALL = BASS_ALL;
  G.line_space = function () { var n = pick(['E4', 'F4', 'G4', 'A4', 'B4', 'C5', 'D5', 'E5', 'F5']); var sp = T.spell(n); var onLine = sp.step % 2 === 0;
    return choice('Is this note on a line or a space?', [{ label: 'Line', icon: '➖', value: 'line' }, { label: 'Space', icon: '⬜', value: 'space' }], onLine ? 'line' : 'space', { hint: 'A line note has a line through it.', visual: function () { return staff({ clef: 'treble', notes: n + ':w', maxH: 170 }); }, play: function () { return playNotes([sp.midi], 80); }, skill: 'staff:ls' }); };
  G.landmark = function (d, o) { o = o || {}; var target = o.target || pick(['C4', 'G4']); var others = shuffle(TREBLE_MID.filter(function (x) { return x !== target; })).slice(0, 2); var opts = shuffle([target].concat(others));
    var nm = target === 'C4' ? 'Middle C' : target === 'G4' ? 'Treble G' : target === 'F3' ? 'Bass F' : target;
    var clef = o.clef || 'treble';
    return choice('Which one is ' + nm + '?', opts.map(function (n) { return { svg: staff({ clef: clef, notes: n + ':w', maxH: 120, padTop: 3, padBottom: 3 }), value: n, label: '' }; }), target, { hint: target === 'C4' ? 'Middle C sits on its own little line.' : target === 'G4' ? 'The clef curls around the G line.' : 'The two dots hug the F line.', skill: 'staff:landmark:' + target }); };
  G.step_skip = function (d) { var a = pick(['D4', 'E4', 'F4', 'G4', 'A4', 'B4']); var step = Math.random() < 0.5; var dir = Math.random() < 0.5 ? 1 : -1; var as = T.spell(a); var bStep = as.step + dir * (step ? 1 : 2); var b = T.stepName(bStep);
    return choice('Step or skip?', [{ label: 'Step', icon: '👣', value: 'step' }, { label: 'Skip', icon: '🦘', value: 'skip' }], step ? 'step' : 'skip', { hint: 'A step goes line to space.', visual: function () { return staff({ clef: 'treble', notes: a + ':h ' + b + ':h', maxH: 170 }); }, play: function (slow) { return playNotes([T.midi(a), T.midi(b)], 80, 'piano', slow); }, skill: 'staff:stepskip' }); };
  G.note_name = function (d, o) {
    o = o || {}; var clef = o.clef || 'treble'; var pool = o.pool || (clef === 'bass' ? (d >= 2 ? BASS_ALL : BASS_EASY) : (d >= 2 ? TREBLE_ALL : d >= 1 ? TREBLE_MID : TREBLE_EASY));
    var n = MQ.srs.pickNote(clef, pool); var letter = n[0]; var letters = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
    var wrong = shuffle(letters.filter(function (x) { return x !== letter; })).slice(0, 2);
    return choice('What is this note?', shuffle([letter].concat(wrong)).map(function (x) { return { label: x, value: x, big: true }; }), letter, { hint: clef === 'bass' ? 'Count from Bass F.' : 'Count from Middle C or Treble G.', visual: function () { return staff({ clef: clef, notes: n + ':w', maxH: 200, width: 170 }); }, play: function () { return playNotes([T.midi(n)], 80); }, skill: 'note:' + clef + ':' + n, pianoAnswer: T.midi(n) });
  };
  // L4 keyboard
  G.black_groups = function () { var two = Math.random() < 0.5; return { kind: 'find', say: 'Tap a group of ' + (two ? 'two' : 'three') + ' black keys.', hint: two ? 'Look for the black-key pairs.' : 'Look for three black keys together.', range: [48, 72], test: function (m) { var pc = m % 12; return two ? (pc === 1 || pc === 3) : (pc === 6 || pc === 8 || pc === 10); }, need: 1, skill: 'kb:groups' }; };
  G.find_note = function (d, o) { o = o || {}; var L = o.letter || pick(d >= 1 ? ['C', 'D', 'E', 'F', 'G', 'A', 'B'] : ['C', 'F']); var pc = T.PC[L];
    return { kind: 'find', say: 'Find every ' + L + '.', hint: L === 'C' ? 'C is left of the two black keys.' : L === 'F' ? 'F is left of the three black keys.' : 'Use the black key groups as signs.', range: [48, 72], test: function (m) { return m % 12 === pc; }, need: 2, all: true, skill: 'kb:find:' + L }; };
  G.finger_num = function () { var f = 1 + R(5); var names = { 1: 'thumb', 2: 'pointer', 3: 'middle', 4: 'ring', 5: 'pinky' };
    return choice('Which finger is number ' + f + '?', shuffle([f, ((f % 5) + 1), (((f + 2) % 5) + 1)]).map(function (x) { return { label: names[x], icon: ['', '👍', '☝️', '🖕', '💍', '🤙'][x], value: x }; }), f, { hint: 'Thumbs are number 1 on both hands.', skill: 'kb:finger' }); };
  G.five_finger = function (d, o) { o = o || {}; var key = o.key || 'C major'; var names = T.fivefinger(key, 4); var ms = names.map(T.midi); if (o.down) ms = ms.slice().reverse();
    return { kind: 'play', say: 'Play ' + names.map(function (n) { return T.letterOf(n); }).join(' ') + ' with fingers 1 to 5.', hint: 'Thumb on ' + T.letterOf(names[0]) + '.', target: ms, ordered: true, range: [ms[0] - (ms[0] % 12 === 0 ? 0 : 2), ms[0] + 12], fingers: true, play: function (slow) { return playNotes(ms, 100, 'piano', slow); }, skill: 'kb:five:' + key }; };
  G.song_play = function (d, o) { o = o || {}; var s = T.song(o.song || pick(['hot_cross_buns', 'mary', 'au_clair'])); var ev = T.events(T.parse(s.rh)); var ms = ev.filter(function (e) { return e.m != null; }).map(function (e) { return e.m; });
    if (o.phrase) ms = ms.slice(0, o.phrase);
    return { kind: 'play', say: 'Play ' + s.title + ' with the glow.', hint: 'The glowing key is next.', target: ms, ordered: true, range: [Math.min.apply(null, ms) - 2, Math.max.apply(null, ms) + 3], guideAll: true, play: function (slow) { return A.seq(ev, { bpm: s.bpm * (slow ? 0.7 : 1) }).done; }, song: s.id, skill: 'song:' + s.id }; };
  // L5 rhythm II
  G.count_value = function () { var opts = [['h', 2, 'half note'], ['w', 4, 'whole note'], ['h.', 3, 'dotted half'], ['q', 1, 'quarter note'], ['q.', 1.5, 'dotted quarter']]; var o = pick(opts.slice(0, 4));
    var three = shuffle([1, 2, 3, 4].filter(function (x) { return x !== o[1]; })).slice(0, 2).concat([o[1]]).sort(); return choice('How many beats does it get?', three.map(function (x) { return { label: String(x), value: x, big: true }; }), o[1], { hint: 'A dot adds half again.', visual: function () { return staff({ clef: 'none', lines: 1, notes: [{ n: 'B4', m: 71, d: T.durOf(o[0]), slot: 0 }], padTop: 4, padBottom: 2, maxH: 130, endBar: false, stemsUp: true }); }, skill: 'rhythm:value' }); };
  G.rhythm_read2 = function (d, o) { o = o || {}; return G.rhythm_read(d, { pool: o.pool || R5, bpm: 72, ts: o.ts }); };
  G.rests_tap = function () { var pat = pick(['q r q r', 'h r q', 'q q r r', 'e e r q r', 'r e e q q', 'q r e e r']); var it = G.rhythm_read(1, { pool: [pat] }); it.say = 'Tap the notes and count the rests.'; it.hint = 'Whisper the rest counts.'; it.skill = 'rhythm:rests'; return it; };
  G.syncopation = function () { var it = G.rhythm_read(2, { pool: ['e q e q q', 'q e q e q', 'e q e h', 'q e q e e e', 'e q e e q e'], bpm: 72 }); it.say = 'Tap the ragtime rhythm.'; it.hint = 'Short, long, short: ti-ta-ti.'; it.skill = 'rhythm:sync'; return it; };
  G.six_eight = function () { var jig = Math.random() < 0.5; return choice('Marching 2 or skipping 6/8?', [{ label: 'March', icon: '🥁', value: 'march' }, { label: 'Skip (6/8)', icon: '🦘', value: 'jig' }], jig ? 'jig' : 'march', { hint: 'Skipping feels like ONE-two-three.', play: function () { var ev = jig ? T.parse('C4:q E4:e G4:q E4:e C4:q E4:e G4:q.') : T.parse('C4:e E4:e G4:e E4:e C4:e E4:e G4:q'); return A.seq(T.events(ev), { bpm: 92 }).done; }, skill: 'rhythm:68' }); };
  G.sixteenths = function () { var it = G.rhythm_read(2, { pool: R16, bpm: 60 }); it.say = 'Tap ti-ka-ti-ka.'; it.hint = 'Four quick taps fill one beat.'; it.skill = 'rhythm:16'; return it; };
  G.count_and = function () { var opts = [['q e e q q', 3, '2 &'], ['e e q q q', 2, '1 &'], ['q q e e q', 4, '3 &']]; var o = pick(opts);
    return choice('Where are the ti-ti notes?', [{ label: 'On 1 &', value: '1 &' }, { label: 'On 2 &', value: '2 &' }, { label: 'On 3 &', value: '3 &' }], o[2], { hint: 'Count 1 & 2 & 3 & 4 &.', visual: function () { return rhythmSvg(o[0]); }, skill: 'rhythm:and' }); };
  // L6 pitch II
  G.scale_play = function (d, o) { o = o || {}; var key = o.key || 'C major'; var names = T.scaleNames(key, 1, 4); var ms = names.map(T.midi);
    return { kind: 'play', say: 'Play the ' + T.key(key).label + ' scale up.', hint: o.hint || 'Tuck your thumb under after 3.', target: ms, ordered: true, range: [ms[0] - 2, ms[ms.length - 1] + 2], guideAll: d < 1, play: function (slow) { return playNotes(ms, 120, 'piano', slow); }, skill: 'scale:' + key }; };
  G.key_sig = function (d) { var keys = d >= 2 ? ['G major', 'D major', 'A major', 'F major', 'Bb major', 'Eb major', 'Ab major', 'Db major', 'E major'] : ['G major', 'D major', 'F major', 'Bb major'];
    var k = pick(keys), others = shuffle(keys.filter(function (x) { return x !== k; })).slice(0, 2);
    return choice('Which major key is this?', shuffle([k].concat(others)).map(function (x) { return { label: T.key(x).label, value: x }; }), k, { hint: 'Sharps: one step above the last sharp.', visual: function () { return staff({ clef: 'treble', key: k, notes: [], maxH: 160, width: 260 }); }, skill: 'theory:keysig:' + k }); };
  G.sharp_flat = function () { var opts = [['F#', 66], ['C#', 61], ['Bb', 70], ['Eb', 63], ['G#', 68], ['Ab', 68], ['Db', 61]]; var o = pick(opts);
    return { kind: 'find', say: 'Find ' + o[0].replace('#', ' sharp').replace('b', ' flat') + '.', hint: o[0].indexOf('#') > 0 ? 'Sharp means one key to the right.' : 'Flat means one key to the left.', range: [55, 76], test: function (m) { return m % 12 === o[1] % 12; }, need: 1, skill: 'theory:acc' }; };
  G.harmonic_minor = function () { var keys = [['A minor', 'G#'], ['D minor', 'C#'], ['E minor', 'D#']]; var k = pick(keys); var names = T.scaleNames(k[0], 1, 4);
    return choice('Which note is raised in ' + T.key(k[0]).label + ' harmonic?', shuffle([k[1], names[5].replace(/\d/, ''), names[2].replace(/\d/, '')]).map(function (x) { return { label: x.replace('#', '♯').replace('b', '♭'), value: x }; }), k[1], { hint: 'The 7th note goes up a half step.', visual: function () { return staff({ clef: 'treble', notes: names.map(function (n) { return n + ':q'; }).join(' '), maxH: 170 }); }, play: function (slow) { return playNotes(names.map(T.midi), 140, 'piano', slow); }, skill: 'theory:hminor' }); };
  G.thumb_cross = function (d, o) { o = o || {}; var key = o.key || pick(['G major', 'D major', 'A major', 'E major']); var lh = o.hand !== 'right'; var names = T.scaleNames(key, 1, lh ? 3 : 4); var ms = names.map(T.midi);
    var down = lh ? ms : ms; // LH plays up: 5 4 3 2 1, then 3 crosses over the thumb
    var fingers = lh ? [5, 4, 3, 2, 1, 3, 2, 1] : [1, 2, 3, 1, 2, 3, 4, 5];
    return { kind: 'play', say: (lh ? 'Left hand: ' : 'Right hand: ') + T.key(key).label + ' up.', hint: lh ? 'Finger 3 crosses over the thumb.' : 'Thumb tucks under after 3.', target: down, ordered: true, range: [ms[0] - 2, ms[ms.length - 1] + 2], fingerList: fingers, play: function (slow) { return playNotes(ms, 110, 'piano', slow); }, skill: 'tech:thumb:' + key + (lh ? ':L' : ':R') }; };
  G.ledger_c = function () { var n = pick(['C4', 'C6', 'A5', 'B5', 'A3', 'B3']); var letter = n[0];
    return choice('Name this ledger-line note.', shuffle([letter].concat(shuffle(['C', 'A', 'B', 'D', 'G'].filter(function (x) { return x !== letter; })).slice(0, 2))).map(function (x) { return { label: x, value: x, big: true }; }), letter, { hint: 'Count lines and spaces from the staff.', visual: function () { return staff({ clef: 'treble', notes: n + ':w', maxH: 190 }); }, play: function () { return playNotes([T.midi(n)], 80); }, skill: 'note:treble:' + n }); };
  // L7 bass clef, grand staff, octaves
  G.octave_find = function (d) { var L = pick(['C', 'D', 'F', 'G', 'A']); var oct = pick([3, 4, 5]); var n = L + oct; var m = T.midi(n);
    return { kind: 'find', say: 'Play this exact note.', hint: 'Middle C is the C in the middle.', range: [48, 84], test: function (x) { return x === m; }, need: 1, visual: function () { return staff({ clef: 'grand', notes: [{ n: n, m: m, d: 4 }], maxH: 300, width: 200 }); }, skill: 'octave:' + n }; };
  G.octave_jump = function () { var L = pick(['C', 'F', 'G', 'D']); var lo = T.midi(L + '3'), hi = lo + 12; var seq = [lo, hi, lo, hi];
    return { kind: 'play', say: 'Jump the octave: low, high, low, high.', hint: 'Keep your hand stretched: thumb and 5.', target: seq, ordered: true, range: [lo - 2, hi + 3], guideAll: true, play: function (slow) { return playNotes(seq, 100, 'piano', slow); }, skill: 'octave:jump' }; };
  G.grand_which = function () { var n = pick(['C3', 'G2', 'F3', 'E4', 'G4', 'B4', 'D3', 'A3']); var bass = T.spell(n).step < 28;
    return choice('Which hand usually plays it?', [{ label: 'Left hand', icon: '🫲', value: 'L' }, { label: 'Right hand', icon: '🫱', value: 'R' }], bass ? 'L' : 'R', { hint: 'Bass clef is usually the left hand.', visual: function () { return staff({ clef: 'grand', notes: [{ n: n, m: T.midi(n), d: 4 }], maxH: 300, width: 200 }); }, skill: 'grand:hand' }); };
  // L8 ear training
  var IV = { 2: [2, '2nd'], 3: [4, '3rd'], 4: [5, '4th'], 5: [7, '5th'], 6: [9, '6th'], 8: [12, 'octave'] };
  G.interval_hear = function (d, o) { o = o || {}; var set = o.set || (d >= 1 ? [2, 3, 4, 5, 8] : [2, 3, 5]); var k = pick(set); var a = 60 + R(5); var opts = shuffle(set).filter(function (x) { return x !== k; }).slice(0, 2).concat([k]);
    return choice('Which interval is it?', shuffle(opts).map(function (x) { return { label: IV[x][1], value: x }; }), k, { hint: k === 8 ? 'Same letter, far apart.' : 'Sing up from the first note.', play: function (slow) { return playNotes([a, a + IV[k][0]], 76, 'harp', slow); }, skill: 'ear:int:' + k }); };
  G.majmin = function () { var maj = Math.random() < 0.5; var r = 57 + R(8);
    return choice('Happy (major) or sad (minor)?', [{ label: 'Happy', icon: '😊', value: 'major' }, { label: 'Sad', icon: '😢', value: 'minor' }], maj ? 'major' : 'minor', { hint: 'Minor sounds a bit like rain.', play: function () { var c = T.triad(r, maj ? 'major' : 'minor'); return A.seq([{ m: c[0], d: 0.5 }, { m: c[1], d: 0.5 }, { m: c[2], d: 0.5 }, { m: c, d: 2 }], { bpm: 90 }).done; }, skill: 'ear:majmin' }); };
  G.chord_hear = function () { var p = T.primary('C major'); var k = pick(['I', 'IV', 'V7']);
    return choice('C chord, then which chord?', [{ label: 'I (C)', value: 'I' }, { label: 'IV (F)', value: 'IV' }, { label: 'V7 (G7)', value: 'V7' }], k, { hint: 'V7 wants to go home to I.', play: function () { return A.seq([{ m: p.I, d: 2 }, { m: p[k], d: 2 }], { bpm: 80 }).done; }, skill: 'ear:chord' }); };
  G.triad_inv = function () { var root = pick(['C4', 'F4', 'G4']); var inv = R(3); var notes = T.triad(T.midi(root), 'major', inv).map(function (m) { return T.name(m); });
    return choice('Root, 1st or 2nd inversion?', [{ label: 'Root', value: 0 }, { label: '1st inv.', value: 1 }, { label: '2nd inv.', value: 2 }], inv, { hint: 'Root position looks like a snowman.', visual: function () { return staff({ clef: 'treble', notes: notes.join('+') + ':w', maxH: 180 }); }, play: function () { return A.seq([{ m: T.triad(T.midi(root), 'major', inv), d: 2 }], { bpm: 70 }).done; }, skill: 'theory:inv' }); };
  // L9 composing helpers
  G.alberti = function () { var seq = [48, 55, 52, 55, 48, 55, 52, 55]; return { kind: 'play', say: 'Play the Alberti bass: C G E G.', hint: 'Low, high, middle, high.', target: seq, ordered: true, range: [46, 60], guideAll: true, play: function (slow) { return playNotes(seq, 140, 'piano', slow); }, skill: 'style:alberti' }; };
  G.answer_phrase = function () { var q = 'C4:q E4:q G4:q E4:q | D4:q F4:q D4:h'; var good = 'E4:q D4:q C4:h'; var bad1 = 'B4:q A4:q F4:h', bad2 = 'D5:q B4:q A4:h';
    return choice('Which answer sounds finished?', shuffle([good, bad1, bad2]).map(function (s, i) { return { label: 'Answer ' + (i + 1), value: s, play: function () { return playSeq(q + ' | ' + s, 110); } }; }), good, { hint: 'A finished answer ends on C (do).', play: function () { return playSeq(q, 110); }, skill: 'comp:answer', listenChoices: true }); };
  // L10 sight-reading
  G.sight_read = function (d, o) { o = o || {}; var key = o.key || pick(d >= 1 ? ['G major', 'F major', 'D major'] : ['C major', 'G major']); var bars = o.bars || 4; var sc = T.scaleNames(key, 1, 4); var pos = 0, out = [], i;
    for (var b = 0; b < bars; b++) { var beats = 0; while (beats < 4) { var dur = (beats === 3 || Math.random() < 0.7) ? 'q' : 'h'; if (beats + T.durOf(dur) > 4) dur = 'q'; pos = MQ.clamp(pos + pick([-2, -1, 1, 1, 2, 0]), 0, 7); if (b === bars - 1 && beats + T.durOf(dur) >= 4) { pos = 0; dur = beats === 2 ? 'h' : 'q'; } out.push(sc[pos] + ':' + dur); beats += T.durOf(dur); } if (b < bars - 1) out.push('|'); }
    var str = out.join(' '); var ms = T.parse(str).map(function (e) { return e.m; });
    return { kind: 'play', say: 'Look first, then play it.', hint: 'Find the key and the first note.', target: ms, ordered: true, range: [Math.min.apply(null, ms) - 2, Math.max.apply(null, ms) + 3], visual: function () { return staff({ clef: 'treble', key: key, ts: '4/4', notes: str, maxH: 190 }); }, play: function (slow) { return playSeq(str, slow ? 70 : 96); }, skill: 'sight:' + key }; };

  // Bell Carol (Shchedryk theme, public domain): the 4-note ostinato in 3/4 as an ear-rhythm game and a play-along
  G.bells_tap = function () { var ev = [{ m: 70, d: 1, n: 'Bb4' }, { m: 69, d: 0.5, n: 'A4' }, { m: 70, d: 0.5, n: 'Bb4' }, { m: 67, d: 1, n: 'G4' }]; return { kind: 'tap', mode: 'echo', say: 'Hear the bells, then tap them back.', hint: 'Ding, ding-ding, dong.', bpm: 96, pattern: ev, countIn: 0, visual: function () { return rhythmSvg('q e e q', { ts: '3/4' }); }, skill: 'rhythm:bells' }; };
  G.bells_play = function () { var t = [70, 69, 70, 67, 70, 69, 70, 67]; return { kind: 'play', say: 'Play the bell pattern twice: B♭ A B♭ G.', hint: 'Fingers 4 3 4 2 in G position.', target: t, ordered: true, range: [60, 74], guideAll: true, visual: function () { return staff({ clef: 'treble', key: 'G minor', ts: '3/4', notes: 'Bb4:q A4:e Bb4:e G4:q | Bb4:q A4:e Bb4:e G4:q', maxH: 160 }); }, play: function (slow) { return playSeq('Bb4:q A4:e Bb4:e G4:q Bb4:q A4:e Bb4:e G4:q', slow ? 84 : 120); }, skill: 'song:bells' }; };
  // Twinrova: two voices at once; which one moved?
  G.twin_voices = function () { var lo = 55 + R(5), hi = lo + 7 + R(5); var moveHigh = Math.random() < 0.5; var step = pick([-2, 2, 3, -3]);
    return choice('Two voices sing. Which voice moved?', [{ label: 'High voice', icon: '🔥', value: 'high' }, { label: 'Low voice', icon: '❄️', value: 'low' }], moveHigh ? 'high' : 'low', { hint: 'Hum the low voice, then listen again.', play: function (slow) { return A.seq([{ m: [lo, hi], d: 1.5 }, { m: moveHigh ? [lo, hi + step] : [lo + step, hi], d: 1.5 }], { bpm: slow ? 60 : 80, inst: 'voice' }).done; }, skill: 'ear:twin' }); };
  // Phantom Ganon: call and response on the piano
  G.pitch_echo = function (d) { var set = d >= 1 ? [64, 67, 69] : [64, 67]; var call = []; for (var i = 0; i < 3; i++) call.push(pick(set));
    return { kind: 'play', say: 'He calls. Answer with the same notes.', hint: 'Sol is G, mi is E, la is A.', target: call, ordered: true, range: [60, 72], play: function (slow) { return playNotes(call, 84, 'voice', slow); }, autoPlay: true, skill: 'pitch:echo' }; };
  /** make an item: gen id + difficulty + options */
  C.make = function (spec, d) {
    var g = G[spec.gen]; if (!g) throw new Error('no generator ' + spec.gen);
    var it = g(d == null ? (spec.d || 0) : d, spec.o || {});
    it.gen = spec.gen; it.spec = spec;
    return it;
  };

  // ---------- the path ----------
  function L(id, title, ican, mentor, ido, wedo, youdo) { return { id: id, title: title, ican: ican, mentor: mentor, ido: ido, wedo: wedo, youdo: youdo }; }
  C.LEVELS = [
    { id: 0, name: 'Musical ears', place: 'kokiri', mentor: 'saria', boss: 'gohma', youAre: 'You can hear music like a musician.', lessons: [
      L('0.1', 'Steady beat', 'I can tap a steady beat.', 'saria', { say: 'Music has a heartbeat. Tap with me.', demo: 'beat' }, { gen: 'beat', n: 1 }, { gen: 'beat', n: 2 }),
      L('0.2', 'High and low', 'I can hear high and low.', 'saria', { say: 'Birds sing high, bears sing low.', demo: 'highlow' }, { gen: 'highlow', n: 2 }, { gen: 'highlow', n: 5, d: 1 }),
      L('0.3', 'Loud, soft, fast, slow', 'I can hear loud, soft, fast and slow.', 'saria', { say: 'Lions are loud, mice are soft.', demo: 'loudsoft' }, { gen: 'loudsoft', n: 2 }, { mix: ['loudsoft', 'fastslow'], n: 6 }),
      L('0.4', 'Long and short', 'I can hear long and short sounds.', 'saria', { say: 'Some sounds stay, some hop away.', demo: 'longshort' }, { gen: 'longshort', n: 2 }, { gen: 'longshort', n: 5 }),
      L('0.5', 'Echo games', 'I can echo a rhythm.', 'saria', { say: 'I tap, then you tap the same.', demo: 'echo' }, { gen: 'echo', n: 1 }, { gen: 'echo', n: 3 }),
    ], bossMix: ['highlow', 'loudsoft', 'fastslow', 'longshort'] },
    { id: 1, name: 'Rhythm I', place: 'kakariko', mentor: 'windmill', boss: 'bongo_bongo', youAre: 'You can read and tap simple rhythms.', lessons: [
      L('1.1', 'Ta', 'I can tap ta (a quarter note).', 'windmill', { say: 'Ta is one sound on one beat.', demo: 'rhythm', pat: 'q q q q' }, { gen: 'rhythm_read', n: 1, o: { pool: ['q q q q'], stick: true } }, { gen: 'rhythm_read', n: 3, o: { pool: ['q q q q', 'q q h', 'q q q q'], stick: true } }),
      L('1.2', 'Ti-ti', 'I can tap ti-ti (two eighths).', 'windmill', { say: 'Ti-ti is two quick sounds in one beat.', demo: 'rhythm', pat: 'q q e e q' }, { gen: 'rhythm_read', n: 1, o: { pool: ['q q e e q'], stick: true } }, { gen: 'rhythm_read', n: 4, o: { pool: R1.slice(0, 5), stick: true } }),
      L('1.3', 'Rest', 'I can rest for a beat.', 'windmill', { say: 'A rest is a quiet beat. Shh!', demo: 'rhythm', pat: 'q q r q' }, { gen: 'rest_find', n: 1 }, { mix: ['rest_find', 'rhythm_read'], n: 4, o: { pool: ['q q r q', 'q r q q', 'r q q q', 'e e q r q'] } }),
      L('1.4', 'Read and tap', 'I can read and tap 4 beats.', 'windmill', { say: 'Look at the beats, then tap.', demo: 'rhythm', pat: 'e e q e e q' }, { gen: 'rhythm_read', n: 1 }, { gen: 'rhythm_read', n: 4, d: 2 }),
      L('1.5', 'Hear and choose', 'I can match a rhythm I hear.', 'windmill', { say: 'Listen and find the right card.', demo: 'rhythm', pat: 'q e e q q' }, { gen: 'rhythm_hear', n: 1 }, { gen: 'rhythm_hear', n: 5 }),
    ], bossMix: ['echo', 'rhythm_read'] },
    { id: 2, name: 'Pitch I', place: 'lon_lon_ranch', mentor: 'malon', boss: 'phantom_ganon', youAre: 'You can sing and read sol, mi and la.', lessons: [
      L('2.1', 'Sol and mi', 'I can hear sol and mi.', 'malon', { say: 'Sol is high, mi is a little lower.', demo: 'solmi' }, { gen: 'solmi_hear', n: 1, o: { set: ['sol', 'mi'], len: 2 } }, { gen: 'solmi_hear', n: 4, o: { set: ['sol', 'mi'], len: 3 } }),
      L('2.2', 'Hand signs', 'I can show sol and mi with my hand.', 'malon', { say: 'My hand shows how high we sing.', demo: 'signs' }, { gen: 'solmi_sign', n: 1 }, { gen: 'solmi_sign', n: 4 }),
      L('2.3', 'Add la', 'I can hear la.', 'malon', { say: 'La sits just above sol.', demo: 'sollami' }, { gen: 'solmi_sign', n: 1, d: 1 }, { mix: ['solmi_sign', 'solmi_hear'], n: 5, d: 1 }),
      L('2.4', 'Up, down, same', 'I can follow a melody shape.', 'malon', { say: 'Melodies climb, slide and stay.', demo: 'contour' }, { gen: 'contour', n: 1 }, { gen: 'contour', n: 5 }),
      L('2.5', 'Two lines to five', 'I can read sol, mi and la on a staff.', 'malon', { say: 'Now our notes live on lines.', demo: 'staffs' }, { gen: 'solmi_hear', n: 1, o: { lines: 3, set: ['sol', 'mi', 'la'] } }, { gen: 'solmi_hear', n: 4, o: { lines: 5, set: ['sol', 'mi', 'la'], len: 4 } }),
    ], bossMix: ['pitch_echo', 'solmi_hear', 'contour'] },
    { id: 3, name: 'Staff landmarks', place: 'temple_of_time', mentor: 'kaepora', boss: 'volvagia', youAre: 'You can find your way on the treble staff.', lessons: [
      L('3.1', 'Lines and spaces', 'I can tell lines from spaces.', 'kaepora', { say: 'Five lines and four spaces. Hoo!', demo: 'staff' }, { gen: 'line_space', n: 1 }, { gen: 'line_space', n: 5 }),
      L('3.2', 'Middle C', 'I can find Middle C.', 'kaepora', { say: 'Middle C sits on its own little line.', demo: 'middlec' }, { gen: 'landmark', n: 1, o: { target: 'C4' } }, { gen: 'landmark', n: 4, o: { target: 'C4' } }),
      L('3.3', 'Treble G', 'I can find Treble G.', 'kaepora', { say: 'The treble clef curls around G.', demo: 'trebleg' }, { gen: 'landmark', n: 1, o: { target: 'G4' } }, { mix: ['landmark'], n: 4 }),
      L('3.4', 'Steps and skips', 'I can read steps and skips.', 'kaepora', { say: 'Line to space is a step.', demo: 'stepskip' }, { gen: 'step_skip', n: 1 }, { gen: 'step_skip', n: 5 }),
      L('3.5', 'Note names C to G', 'I can name C D E F G.', 'kaepora', { say: 'Count up from Middle C.', demo: 'cdefg' }, { gen: 'note_name', n: 2 }, { gen: 'note_name', n: 7 }),
    ], bossMix: ['note_name'] },
    { id: 4, name: 'Keyboard geography', place: 'music_room', mentor: 'saria', boss: 'king_dodongo', youAre: 'You can find any key and play in C position.', lessons: [
      L('4.1', 'Black key groups', 'I can find groups of 2 and 3 black keys.', 'saria', { say: 'Black keys come in twos and threes.', demo: 'groups' }, { gen: 'black_groups', n: 1 }, { gen: 'black_groups', n: 4 }),
      L('4.2', 'Find C and F', 'I can find every C and F.', 'saria', { say: 'C hides left of the two black keys.', demo: 'findc' }, { gen: 'find_note', n: 1, o: { letter: 'C' } }, { gen: 'find_note', n: 4 }),
      L('4.3', 'Finger numbers', 'I can number my fingers 1 to 5.', 'saria', { say: 'Thumbs are 1, pinkies are 5.', demo: 'fingers' }, { gen: 'finger_num', n: 1 }, { gen: 'finger_num', n: 4 }),
      L('4.4', 'C position', 'I can play C D E F G.', 'saria', { say: 'Thumb on C, one finger per key.', demo: 'cpos' }, { gen: 'five_finger', n: 1 }, { gen: 'five_finger', n: 2, o: { down: true } }),
      L('4.5', 'First songs', 'I can play Hot Cross Buns and Mary.', 'saria', { say: 'Now make real music!', demo: 'song' }, { gen: 'song_play', n: 1, o: { song: 'hot_cross_buns' } }, { gen: 'song_play', n: 2, o: { song: 'mary' } }),
    ], bossMix: ['find_note', 'black_groups'] },
    { id: 5, name: 'Rhythm II', place: 'goron_city', mentor: 'windmill', boss: 'barinade', youAre: 'You can count long notes, rests, 3/4, 6/8 and ragtime.', lessons: [
      L('5.1', 'Long notes', 'I can count half, whole and dotted half notes.', 'windmill', { say: 'Long notes keep counting inside.', demo: 'rhythm', pat: 'h q q' }, { gen: 'count_value', n: 1 }, { mix: ['count_value', 'rhythm_read2'], n: 5 }),
      L('5.2', 'Three-four time', 'I can feel 3 beats in a bar.', 'windmill', { say: 'Waltzes count ONE two three.', demo: 'waltz' }, { gen: 'rhythm_read2', n: 1, o: { pool: ['h q', 'q q q', 'h.'], ts: '3/4' } }, { mix: ['rhythm_read2', 'bells_tap', 'bells_play'], n: 5, o: { pool: ['h q', 'q q q', 'h.', 'q h', 'e e q q'], ts: '3/4' } }),
      L('5.3', 'Rests that count', 'I can count every rest.', 'windmill', { say: 'Rests are beats too. Count them!', demo: 'rhythm', pat: 'q r q r' }, { gen: 'rests_tap', n: 1 }, { gen: 'rests_tap', n: 5 }),
      L('5.4', 'Counting 1 &', 'I can count 1 & 2 &.', 'windmill', { say: 'Ti-ti fits on 1 and &.', demo: 'rhythm', pat: 'q e e q q' }, { gen: 'count_and', n: 1 }, { mix: ['count_and', 'rhythm_read'], n: 5, d: 2 }),
      L('5.5', 'Dotted quarter and ragtime', 'I can tap dotted and syncopated rhythms.', 'windmill', { say: 'Ragtime puts the beat in surprise places.', demo: 'rhythm', pat: 'e q e q q' }, { gen: 'syncopation', n: 1 }, { mix: ['syncopation', 'rhythm_read2'], n: 5, o: { pool: ['q. e q q', 'q. e h', 'e q e q q'] } }),
      L('5.6', 'Six-eight and sixteenths', 'I can feel 6/8 and ti-ka-ti-ka.', 'windmill', { say: '6/8 skips and sixteenths race.', demo: 'jig' }, { gen: 'six_eight', n: 1 }, { mix: ['six_eight', 'sixteenths'], n: 5 }),
    ], bossMix: ['count_value', 'rests_tap', 'syncopation'] },
    { id: 6, name: 'Pitch II', place: 'zoras_domain', mentor: 'sheik', boss: 'morpha', youAre: 'You can play scales, read keys and find sharps and flats.', lessons: [
      L('6.1', 'C major scale', 'I can play the C scale with a thumb tuck.', 'sheik', { say: 'Thumb tucks under, nice and smooth.', demo: 'scale' }, { gen: 'scale_play', n: 1, d: 0 }, { gen: 'scale_play', n: 2, d: 1 }),
      L('6.2', 'Sharps and flats', 'I can find sharps and flats.', 'sheik', { say: 'Sharp goes right, flat goes left.', demo: 'sharps' }, { gen: 'sharp_flat', n: 1 }, { gen: 'sharp_flat', n: 5 }),
      L('6.3', 'Key signatures', 'I can name key signatures.', 'sheik', { say: 'The key signature is the secret code.', demo: 'keysig' }, { gen: 'key_sig', n: 1 }, { gen: 'key_sig', n: 5, d: 2 }),
      L('6.4', 'Flat keys D♭ and A♭', 'I can play D♭ and A♭ major scales.', 'sheik', { say: 'Flat keys love the black keys.', demo: 'flatkeys' }, { gen: 'scale_play', n: 1, o: { key: 'Db major', hint: 'Thumbs on F and C.' } }, { gen: 'scale_play', n: 1, o: { key: 'Ab major', hint: 'Thumbs on C and F.' } }),
      L('6.5', 'Harmonic minor', 'I can find the raised 7th.', 'sheik', { say: 'Harmonic minor lifts the 7th note.', demo: 'hminor' }, { gen: 'harmonic_minor', n: 1 }, { mix: ['harmonic_minor', 'scale_play'], n: 3, o: { key: 'A minor' } }),
      L('6.6', 'Thumb crossings', 'I can cross my thumb smoothly in both hands.', 'sheik', { say: 'Left hand: 3 crosses over the thumb.', demo: 'thumb' }, { gen: 'thumb_cross', n: 1, o: { key: 'G major' } }, { gen: 'thumb_cross', n: 3 }),
    ], bossMix: ['key_sig', 'harmonic_minor', 'sharp_flat'] },
    { id: 7, name: 'Bass clef and grand staff', place: 'shadow_temple', mentor: 'kaepora', boss: 'dark_link', youAre: 'You can read both clefs, ledger lines and octaves.', lessons: [
      L('7.1', 'Bass F', 'I can find Bass F and Middle C.', 'kaepora', { say: 'The bass clef dots hug F.', demo: 'bassf' }, { gen: 'landmark', n: 1, o: { target: 'F3', clef: 'bass' } }, { gen: 'note_name', n: 5, o: { clef: 'bass' } }),
      L('7.2', 'Grand staff', 'I can read both staves.', 'kaepora', { say: 'Two staves, joined by Middle C.', demo: 'grand' }, { gen: 'grand_which', n: 1 }, { mix: ['grand_which', 'note_name'], n: 5, o: { clef: 'bass' } }),
      L('7.3', 'Ledger lines', 'I can read ledger-line notes.', 'kaepora', { say: 'Ledger lines are little ladders.', demo: 'ledger' }, { gen: 'ledger_c', n: 1 }, { mix: ['ledger_c', 'note_name'], n: 5, d: 2 }),
      L('7.4', 'Which octave?', 'I can read which octave.', 'kaepora', { say: 'Same letter, different floor.', demo: 'octave' }, { gen: 'octave_find', n: 1 }, { gen: 'octave_find', n: 4 }),
      L('7.5', 'Octave jumps', 'I can jump octaves cleanly.', 'kaepora', { say: 'Stretch, look, then jump.', demo: 'octjump' }, { gen: 'octave_jump', n: 1 }, { gen: 'octave_jump', n: 2 }),
    ], bossMix: ['note_name', 'octave_find', 'ledger_c'] },
    { id: 8, name: 'Ear training', place: 'spirit_temple', mentor: 'sheik', boss: 'twinrova', youAre: 'You can hear intervals, major and minor, and chords.', lessons: [
      L('8.1', 'Seconds and thirds', 'I can hear 2nds and 3rds.', 'sheik', { say: 'A 2nd steps, a 3rd skips.', demo: 'int23' }, { gen: 'interval_hear', n: 1, o: { set: [2, 3] } }, { gen: 'interval_hear', n: 5, o: { set: [2, 3, 5] } }),
      L('8.2', 'Up to an octave', 'I can hear 4ths, 5ths and octaves.', 'sheik', { say: 'Fifths sound open, like a horn.', demo: 'int58' }, { gen: 'interval_hear', n: 1, o: { set: [4, 5, 8] } }, { gen: 'interval_hear', n: 5, d: 1, o: { set: [2, 3, 4, 5, 6, 8] } }),
      L('8.3', 'Happy or sad', 'I can hear major and minor.', 'sheik', { say: 'Major smiles, minor sighs.', demo: 'majmin' }, { gen: 'majmin', n: 1 }, { gen: 'majmin', n: 5 }),
      L('8.4', 'Chords I, IV, V7', 'I can hear primary chords.', 'sheik', { say: 'I is home, and V7 wants to go home.', demo: 'chords' }, { gen: 'chord_hear', n: 1 }, { gen: 'chord_hear', n: 5 }),
      L('8.5', 'Triads and inversions', 'I can read triad inversions.', 'sheik', { say: 'Same three notes, new order.', demo: 'inv' }, { gen: 'triad_inv', n: 1 }, { gen: 'triad_inv', n: 5 }),
    ], bossMix: ['twin_voices', 'interval_hear', 'majmin', 'chord_hear'] },
    { id: 9, name: 'Composing', place: 'music_room', mentor: 'saria', boss: 'composer', youAre: 'You can write and play your own songs.', lessons: [
      L('9.1', 'Alberti bass', 'I can play an Alberti bass.', 'saria', { say: 'Classical pieces love this pattern.', demo: 'alberti' }, { gen: 'alberti', n: 1 }, { gen: 'alberti', n: 2 }),
      L('9.2', 'Question and answer', 'I can finish a musical phrase.', 'saria', { say: 'A good answer goes home to do.', demo: 'qa' }, { gen: 'answer_phrase', n: 1 }, { gen: 'answer_phrase', n: 3 }),
      L('9.3', 'Write a 4-bar song', 'I can write my own song.', 'saria', { say: 'Write four bars, and I will play them!', demo: 'compose' }, { compose: true }, null),
    ], bossMix: ['answer_phrase', 'interval_hear'] },
    { id: 10, name: 'Sight-reading', place: 'ganon_castle', mentor: 'kaepora', boss: 'ganondorf', youAre: 'You can sight-read short phrases in many keys.', lessons: [
      L('10.1', 'Look first', 'I can spot the key and time first.', 'kaepora', { say: 'First find the key, time and first note.', demo: 'look' }, { gen: 'key_sig', n: 1, d: 2 }, { mix: ['key_sig', 'sight_read'], n: 3 }),
      L('10.2', 'Four-bar phrases', 'I can sight-read 4 bars.', 'kaepora', { say: 'Keep going, even after a slip.', demo: 'sight' }, { gen: 'sight_read', n: 1 }, { gen: 'sight_read', n: 3, d: 1 }),
      L('10.3', 'Eight-bar phrases', 'I can sight-read 8 bars.', 'kaepora', { say: 'Eight bars: look for patterns.', demo: 'sight' }, { gen: 'sight_read', n: 1, o: { bars: 8 } }, { gen: 'sight_read', n: 2, d: 1, o: { bars: 8 } }),
    ], bossMix: ['sight_read', 'interval_hear', 'key_sig'] },
  ];
  C.lesson = function (id) { for (var i = 0; i < C.LEVELS.length; i++) for (var j = 0; j < C.LEVELS[i].lessons.length; j++) if (C.LEVELS[i].lessons[j].id === id) return { level: C.LEVELS[i], lesson: C.LEVELS[i].lessons[j], index: j }; return null; };
  C.allLessons = function () { var a = []; C.LEVELS.forEach(function (lv) { lv.lessons.forEach(function (l) { a.push(l.id); }); }); return a; };
  /** progress helpers */
  C.done = function (id) { return !!(MQ.P.path.lessons[id] && MQ.P.path.lessons[id].done); };
  C.levelDone = function (lv) { var st = MQ.P.path.levels[lv.id] || {}; return !!(st.boss || st.tested); };
  C.levelState = function (lv) { return MQ.P.path.levels[lv.id] || (MQ.P.path.levels[lv.id] = {}); };
  /** the next thing on the path: {type:'lesson'|'boss', level, lesson} */
  C.next = function () {
    for (var i = 0; i < C.LEVELS.length; i++) {
      var lv = C.LEVELS[i];
      if (C.levelDone(lv)) continue;
      for (var j = 0; j < lv.lessons.length; j++) if (!C.done(lv.lessons[j].id)) return { type: 'lesson', level: lv, lesson: lv.lessons[j], index: j };
      return { type: 'boss', level: lv };
    }
    return { type: 'review', level: C.LEVELS[C.LEVELS.length - 1] };
  };
})();

/* 08-engine.js */
/* Music Quest — engine: spaced review, mentors, item runner with the Help ladder, lessons, bosses, placement. */
(function () {
  'use strict';
  var MQ = window.MQ, T = MQ.theory, N = MQ.notation, A = MQ.audio, D = MQ.dsp, C = MQ.curr, h = MQ.h;

  // ---------- spaced repetition (Leitner boxes) ----------
  var S = (MQ.srs = {});
  var GAPS = [0, 1, 2, 4, 7, 14, 30];
  function dayNum(d) { var x = d || new Date(); return Math.floor((x.getTime() - x.getTimezoneOffset() * 60000) / 864e5); }
  S.dayNum = dayNum;
  S.record = function (skill, correct, spec) {
    if (!skill) return;
    var s = MQ.P.srs[skill] || (MQ.P.srs[skill] = { box: 0, due: 0, seen: 0 });
    s.seen++;
    if (spec && !s.spec) s.spec = { gen: spec.gen, d: spec.d || 0, o: spec.o || {} };
    s.box = correct ? Math.min(6, s.box + 1) : 0;
    s.due = dayNum() + GAPS[s.box];
  };
  S.dueSkills = function (exclude, n) {
    var today = dayNum();
    var list = Object.keys(MQ.P.srs).filter(function (k) { var s = MQ.P.srs[k]; return s.spec && s.due <= today && (!exclude || exclude.indexOf(s.spec.gen) < 0); });
    list.sort(function (a, b) { return MQ.P.srs[a].box - MQ.P.srs[b].box || MQ.P.srs[a].due - MQ.P.srs[b].due; });
    return list.slice(0, n || 2).map(function (k) { return MQ.P.srs[k].spec; });
  };
  /** pick a note to read, favoring weak / unseen notes */
  S.pickNote = function (clef, pool) {
    var w = pool.map(function (n) { var s = MQ.P.srs['note:' + clef + ':' + n]; return s ? Math.max(1, 6 - s.box) : 4; });
    var tot = w.reduce(function (a, b) { return a + b; }, 0), r = Math.random() * tot;
    for (var i = 0; i < pool.length; i++) { r -= w[i]; if (r <= 0) return pool[i]; }
    return pool[pool.length - 1];
  };

  // ---------- mentors ----------
  MQ.MENTORS = {
    saria: { name: 'Saria', grove: 'Fern', role: 'Music teacher', img: 'saria_bust_happy', img2: 'saria_bust_curious' },
    malon: { name: 'Malon', grove: 'Poppy', role: 'Singing', img: 'malon_bust' },
    kaepora: { name: 'Kaepora Gaebora', grove: 'Old Owl', role: 'Reading guide', img: 'kaepora_gaebora' },
    sheik: { name: 'Sheik', grove: 'Lark', role: 'Harp and scales', img: 'sheik_bust' },
    windmill: { name: 'The Windmill Music Man', grove: 'The Miller', role: 'Rhythm', img: 'windmill_man_bust' },
    navi: { name: 'Navi', grove: 'Glim', role: 'Guide', img: 'navi_idle' },
  };
  MQ.mentorName = function (id) { var m = MQ.MENTORS[id] || MQ.MENTORS.navi; return MQ.P && MQ.P.settings.look === 'grove' ? m.grove : m.name; };
  /** mentor speech bubble */
  MQ.say = function (id, text, opts) {
    opts = opts || {};
    var m = MQ.MENTORS[id] || MQ.MENTORS.navi;
    var img = MQ.art ? MQ.art.portrait(id) : '';
    return h('div.bubble' + (opts.big ? '.big' : ''), [img ? h('img.bubble-face', { src: img, alt: '' }) : null, h('div.bubble-body', [h('div.bubble-name', MQ.mentorName(id)), h('p.say', text)])]);
  };

  // ---------- item runner ----------
  /**
   * runItem(host, item, opts) -> Promise<{correct, firstTry, misses, helped}>
   * opts: {mentor, guided (we do), demo (I do: show the answer), boss, timeLimit (s), noHelp}
   */
  MQ.runItem = function (host, item, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      var st = { misses: 0, rung: 0, done: false, shown: false };
      var root = h('div.item', { 'data-kind': item.kind });
      MQ._item = { item: item, opts: opts, st: st };
      var bubbleText = h('p.say', item.say);
      var bubble = h('div.bubble', [MQ.art ? h('img.bubble-face', { src: MQ.art.portrait(opts.mentor || 'navi'), alt: '' }) : null, h('div.bubble-body', [h('div.bubble-name', MQ.mentorName(opts.mentor || 'navi')), bubbleText])]);
      root.appendChild(bubble);
      var stage = h('div.stage');
      root.appendChild(stage);
      var actions = h('div.actions');
      root.appendChild(actions);
      host.innerHTML = ''; host.appendChild(root);
      var cleanups = [];
      function cleanup() { cleanups.forEach(function (f) { try { f(); } catch (e) {} }); cleanups = []; }
      function finish(correct) {
        if (st.done) return; st.done = true;
        var firstTry = correct && st.misses === 0 && st.rung < 3;
        if (item.skill && !opts.demo) S.record(item.skill, firstTry, item.spec);
        if (!opts.demo) {
          MQ.wallet.answer(correct && !st.shown, opts.lessonId || 'free');
          if (correct && st.misses > 0 && !st.shown) { MQ.P.stats.comebacks++; MQ.wallet.comeback('Got it after a miss'); }
          if (correct) MQ.P.stats.correct++;
        }
        cleanup();
        setTimeout(function () { resolve({ correct: correct, firstTry: firstTry, misses: st.misses, helped: st.rung > 0 }); }, (opts.demo ? 300 : 650) / (MQ.speed || 1));
      }
      function setSay(t, cls) { bubbleText.textContent = t; bubbleText.className = 'say' + (cls ? ' ' + cls : ''); }
      function praise() { return MQ.pick(['Yes! Nice listening.', 'You got it!', 'Great ears!', 'Exactly right!', 'Super!']); }
      function nudge() { return MQ.pick(['Almost. Try again.', 'Not yet. Listen once more.', 'Close! One more try.']); }
      var api = { setSay: setSay, finish: finish };
      var helpBtn = opts.noHelp ? null : h('button.btn.help', { onclick: function () { MQ.audio.sfx('tap'); help(); } }, '💡 Help');
      function help(auto) {
        st.rung = Math.min(4, st.rung + 1);
        var r = st.rung;
        if (r === 1) { setSay('Listen again, slowly.'); if (ui.replay) ui.replay(true); }
        else if (r === 2) setSay(item.hint || 'You can do it.', 'hint');
        else if (r === 3) { setSay(item.hint || 'Here is a smaller choice.', 'hint'); if (ui.fewer) ui.fewer(); }
        else { st.shown = true; setSay('Watch. Then you try.', 'hint'); if (ui.show) ui.show(); }
        if (helpBtn && r >= 4) helpBtn.disabled = true;
      }
      function miss() {
        st.misses++;
        MQ.audio.sfx('wrong');
        if (st.misses === 1) { setSay(nudge(), 'nudge'); if (ui.replay) setTimeout(function () { ui.replay(true); }, 500); }
        else if (st.misses === 2) { st.rung = Math.max(st.rung, 2); help(true); }
        else if (st.misses >= 3 && !st.shown) { st.rung = 3; help(true); }
        if (opts.boss && opts.onMiss) opts.onMiss();
      }
      function good() { MQ.audio.sfx('correct'); setSay(praise(), 'yay'); finish(true); }
      var ui = (MQ.itemUI[item.kind] || MQ.itemUI.choice)(stage, actions, item, { miss: miss, good: good, setSay: setSay, opts: opts, st: st, cleanups: cleanups, finish: finish });
      if (helpBtn) actions.appendChild(helpBtn);
      if (opts.timeLimit && item.kind === 'choice') {
        var bar = h('div.timebar', h('span.timefill')); root.insertBefore(bar, stage);
        var limit = opts.timeLimit * 1000 / (MQ.speed || 1), t0 = Date.now();
        var tid = setInterval(function () { if (st.done) { clearInterval(tid); return; } var left = 1 - (Date.now() - t0) / limit; bar.firstChild.style.width = Math.max(0, left * 100) + '%'; if (left <= 0) { t0 = Date.now() + 1500; limit += 1500; miss(); } }, 100);
        cleanups.push(function () { clearInterval(tid); });
      }
      if (opts.guided && ui.guide) ui.guide();
      if (opts.demo && ui.demo) { helpBtn && helpBtn.remove(); ui.demo().then(function () { finish(true); }); }
    });
  };

  MQ.itemUI = {};
  // ----- choice -----
  MQ.itemUI.choice = function (stage, actions, item, X) {
    var vis = item.visual ? item.visual() : null;
    if (vis) stage.appendChild(typeof vis === 'string' ? MQ.svg(vis, 'visual') : vis);
    var playing = null;
    function replay(slow) { if (item.play) { var p = item.play(slow); if (item.listenChoices && p && p.then) p.then(playChoices); return p; } }
    var grid = h('div.choices' + (item.choices.some(function (c) { return c.svg; }) ? '.pics' : ''));
    var btns = item.choices.map(function (c) {
      var b = h((X.opts.demo ? 'div' : 'button') + '.choice' + (c.big ? '.big' : ''), { 'data-value': String(c.value), onclick: X.opts.demo ? null : function () { pickIt(c, b); } }, [c.icon ? h('span.cicon', c.icon) : null, c.svg ? MQ.svg(c.svg, 'cpic') : null, c.label ? h('span.clabel', c.label) : null]);
      grid.appendChild(b); return b;
    });
    stage.appendChild(grid);
    function playChoices() { var i = 0; (function next() { if (i >= item.choices.length || X.st.done) return; var c = item.choices[i], b = btns[i]; b.classList.add('listening'); var p = c.play ? c.play() : Promise.resolve(); i++; (p && p.then ? p : Promise.resolve()).then(function () { b.classList.remove('listening'); setTimeout(next, 250); }); })(); }
    function pickIt(c, b) {
      if (X.st.done || b.disabled) return;
      if (String(c.value) === String(item.answer)) { b.classList.add('right'); X.good(); }
      else { b.classList.add('wrong'); b.disabled = true; X.miss(); }
    }
    // a MIDI / keyboard answer for note names
    if (item.pianoAnswer != null) {
      var off = MQ.input.on(function (ev) { if (ev.type !== 'note' && ev.type !== 'micnote') return; var b = btns.filter(function (x) { return x.getAttribute('data-value') === T.pcName(ev.midi)[0] && T.pcName(ev.midi).length === 1; })[0]; if (b) pickIt({ value: T.pcName(ev.midi) }, b); else if (!X.st.done) X.miss(); });
      X.cleanups.push(off);
    }
    if (item.play && !X.opts.demo) setTimeout(function () { if (!X.st.done) replay(false); }, 350);
    return {
      replay: replay,
      fewer: function () { var wrong = btns.filter(function (b) { return b.getAttribute('data-value') !== String(item.answer) && !b.disabled; }); if (wrong.length) { wrong[0].disabled = true; wrong[0].classList.add('gone'); } },
      show: function () { var b = btns.filter(function (x) { return x.getAttribute('data-value') === String(item.answer); })[0]; if (b) b.classList.add('reveal'); replay(true); },
      guide: function () { X.setSay(MQ.two(item.say, item.hint)); },
      demo: function () { var p = replay(false) || Promise.resolve(); return Promise.resolve(p).then(function () { var b = btns.filter(function (x) { return x.getAttribute('data-value') === String(item.answer); })[0]; if (b) b.classList.add('reveal'); X.setSay('This one! ' + (item.hint || '')); return MQ.sleep(1600); }); },
    };
  };
  // ----- tap (rhythm) -----
  MQ.itemUI.tap = function (stage, actions, item, X) {
    var vis = item.visual ? item.visual() : null;
    if (vis) stage.appendChild(typeof vis === 'string' ? MQ.svg(vis, 'visual') : vis);
    var dots = h('div.tapdots');
    var expectedCount = item.pattern.filter(function (e) { return e.m != null; }).length;
    for (var i = 0; i < expectedCount; i++) dots.appendChild(h('span.tdot'));
    stage.appendChild(dots);
    var pad = MQ.tapPad({ label: 'Tap here or press Space', icon: '🥁' });
    stage.appendChild(pad.el);
    X.cleanups.push(pad.destroy);
    var bpm = item.bpm || 80, guide = !!X.opts.guided || item.guide, running = false, slowFactor = 1;
    var startBtn = h('button.btn.primary.go', { onclick: function () { MQ.audio.sfx('tap'); run(); } }, item.mode === 'echo' ? '▶ Listen' : '▶ Start');
    actions.appendChild(startBtn);
    function flashPad() { pad.el.classList.add('guide'); setTimeout(function () { pad.el.classList.remove('guide'); }, 140); }
    function run(showOnly) {
      if (running || X.st.done) return; running = true; startBtn.disabled = true;
      var ctxNow = A.now(); var b = bpm * slowFactor * (MQ.speed || 1), spb = 60 / b;
      var t0 = ctxNow + 0.25, patT0, events = item.pattern;
      var taps = [], off = null;
      dots.querySelectorAll('.tdot').forEach(function (d) { d.className = 'tdot'; });
      var seqs = [];
      if (item.mode === 'echo' || showOnly) { // teacher plays first
        X.setSay(showOnly ? 'Watch and listen.' : 'Listen…');
        seqs.push(A.seq(events.map(function (e) { return { m: null, d: e.d, hit: e.m != null ? 'drum' : null }; }), { bpm: b, when: t0, onNote: function (i, e) { if (e.hit) flashPad(); } }));
        t0 += C.totalBeats(events) * spb + spb; // a beat of breath
      }
      if (showOnly) { setTimeout(function () { running = false; startBtn.disabled = false; }, (t0 - ctxNow) * 1000); return seqs[0].done; }
      var count = item.countIn != null ? item.countIn : 4; if (item.mode === 'echo') count = 2;
      for (var c = 0; c < count; c++) A.hit(c === 0 ? 'tick' : 'tock', t0 + c * spb, 0.9);
      patT0 = t0 + count * spb;
      if (item.mode === 'beat' && item.song) { var sev = T.events(T.parse(item.song.rh)); var tot = 0, cut = []; for (var k = 0; k < sev.length && tot < item.beats; k++) { cut.push(sev[k]); tot += sev[k].d; } seqs.push(A.seq(cut, { bpm: b, when: patT0, vel: 0.5 })); }
      if (item.mode !== 'echo') { var nb = Math.ceil(C.totalBeats(events)); for (var k2 = 0; k2 < nb; k2++) A.hit('tock', patT0 + k2 * spb, item.mode === 'beat' ? 0.5 : 0.35); }
      var lat = A.latency() + ((MQ.P && MQ.P.settings.latencyMs) || 0) / 1000;
      var expected = D.onsets(events, b, patT0).map(function (t) { return t + lat; });
      if (guide) expected.forEach(function (t) { setTimeout(flashPad, Math.max(0, (t - lat - A.now()) * 1000)); });
      X.setSay(item.mode === 'echo' ? 'Your turn! Tap it back.' : item.mode === 'beat' ? 'Tap with the beat.' : 'Ready… tap!');
      off = MQ.input.on(function (ev) {
        if (ev.type !== 'tap' && ev.type !== 'note') return;
        taps.push(ev.t);
        var di = taps.length - 1, dd = dots.children[di]; if (dd) dd.classList.add('hit');
      });
      X.cleanups.push(off);
      var endT = patT0 + C.totalBeats(events) * spb + 0.45;
      MQ.itemUI._lastTap = { expected: expected, patT0: patT0, bpm: b };
      setTimeout(function () {
        off(); running = false; startBtn.disabled = false;
        var res = D.scoreTaps(expected, taps, { passAt: X.opts.boss ? 0.65 : 0.7 });
        MQ.itemUI._lastScore = res;
        res.grades.forEach(function (g, i) { var dd = dots.children[i]; if (dd) dd.className = 'tdot ' + g.grade; });
        if (res.perfect === expected.length && expected.length >= 4) MQ.P.stats.tapsPerfect++;
        if (res.pass) X.good(); else { X.miss(); startBtn.textContent = item.mode === 'echo' ? '▶ Listen again' : '▶ Try again'; }
      }, Math.max(0, (endT - A.now()) * 1000));
    }
    return {
      replay: function (slow) { if (slow) slowFactor = 0.85; },
      fewer: function () { guide = true; slowFactor = 0.8; X.setSay('I will light the drum for you.', 'hint'); },
      show: function () { run(true); },
      guide: function () { guide = true; },
      demo: function () { return run(true) || Promise.resolve(); },
      _run: run,
    };
  };
  // ----- play (ordered notes on the piano / MIDI / mic) -----
  MQ.itemUI.play = function (stage, actions, item, X) {
    var vis = item.visual ? item.visual() : null;
    if (vis) stage.appendChild(typeof vis === 'string' ? MQ.svg(vis, 'visual') : vis);
    var lo = Math.max(36, item.range ? item.range[0] : 60), hi = Math.min(96, item.range ? item.range[1] : 72);
    while (T.isBlack(lo)) lo--; while (T.isBlack(hi)) hi++;
    var piano = MQ.piano({ from: lo, to: hi });
    stage.appendChild(piano.el);
    X.cleanups.push(piano.destroy);
    var idx = 0, wrongRun = 0, guide = !!(item.guideAll || X.opts.guided);
    var fingersOn = item.fingers || item.fingerList;
    function showNext() {
      piano.clear();
      for (var j = 0; j < idx; j++) piano.mark(item.target[j], 'played');
      if (guide && idx < item.target.length) piano.mark(item.target[idx], 'next');
      if (fingersOn) { var fl = item.fingerList || [1, 2, 3, 4, 5, 4, 3, 2, 1]; MQ.$$('.fing', piano.el).forEach(function (x) { x.remove(); }); var tm = item.target[idx]; if (tm != null && piano.keys[tm]) piano.keys[tm].appendChild(h('span.fing', String(fl[idx] || ''))); }
    }
    var progress = h('div.noteprog', item.target.map(function () { return h('span.np'); }));
    stage.insertBefore(progress, piano.el);
    var listen = item.play ? h('button.btn.go', { onclick: function () { MQ.audio.sfx('tap'); item.play(false); } }, '🔊 Listen') : null;
    if (listen) actions.appendChild(listen);
    var off = MQ.input.on(function (ev) {
      if (X.st.done) return;
      if (ev.type !== 'note' && ev.type !== 'micnote') return;
      var want = item.target[idx];
      var ok = ev.type === 'micnote' ? D.matches(ev.freq, want, { transpose: MQ.mic.transpose || 0, octaveOk: true }).ok : ev.midi === want;
      if (ok) { progress.children[idx].classList.add('ok'); idx++; wrongRun = 0; piano.flash(want, 'good'); if (idx >= item.target.length) { X.good(); return; } showNext(); }
      else { wrongRun++; piano.flash(ev.midi, 'bad'); if (wrongRun >= 2) { wrongRun = 0; X.miss(); guide = true; showNext(); } else X.setSay('Oops. Try that note again.', 'nudge'); }
    });
    X.cleanups.push(off);
    showNext();
    if (item.autoPlay && item.play && !X.opts.demo) setTimeout(function () { if (!X.st.done) item.play(false); }, 400);
    return {
      replay: function (slow) { if (item.play) return item.play(slow); },
      fewer: function () { guide = true; showNext(); },
      show: function () { guide = true; var i0 = idx; var ev = item.target.slice(idx).map(function (m) { return { m: m, d: 1 }; }); return A.seq(ev, { bpm: 90, onNote: function (i) { piano.flash(item.target[i0 + i], 'hint'); } }).done.then(showNext); },
      guide: function () { guide = true; showNext(); },
      demo: function () { var ev = item.target.map(function (m) { return { m: m, d: 1 }; }); return A.seq(ev, { bpm: 100, onNote: function (i) { piano.flash(item.target[i], 'hint'); } }).done; },
      piano: piano,
    };
  };
  // ----- find (tap matching keys) -----
  MQ.itemUI.find = function (stage, actions, item, X) {
    var vis = item.visual ? item.visual() : null;
    if (vis) stage.appendChild(typeof vis === 'string' ? MQ.svg(vis, 'visual') : vis);
    var lo = item.range ? item.range[0] : 48, hi = item.range ? item.range[1] : 72;
    if (window.innerWidth < 700 && hi - lo > 14) { lo = Math.max(lo, 55); hi = Math.min(hi, lo + 14); }
    while (T.isBlack(lo)) lo--; while (T.isBlack(hi)) hi++;
    var piano = MQ.piano({ from: lo, to: hi, labels: item.labels || 'cmark' });
    stage.appendChild(piano.el);
    X.cleanups.push(piano.destroy);
    var targets = []; for (var m = lo; m <= hi; m++) if (item.test(m)) targets.push(m);
    var found = {}, need = item.all ? targets.length : (item.need || 1);
    var off = MQ.input.on(function (ev) {
      if (X.st.done || ev.type !== 'note') return;
      if (item.test(ev.midi)) { if (!found[ev.midi]) { found[ev.midi] = 1; piano.mark(ev.midi, 'good'); } if (Object.keys(found).length >= need) X.good(); else X.setSay('Yes! Find another one.', 'yay'); }
      else { piano.flash(ev.midi, 'bad'); X.miss(); }
    });
    X.cleanups.push(off);
    return {
      replay: function () {},
      fewer: function () { var t = targets.filter(function (x) { return !found[x]; })[0]; if (t != null) piano.mark(t, 'hint'); },
      show: function () { targets.forEach(function (t) { piano.mark(t, 'hint'); }); },
      guide: function () { var t = targets[0]; if (t != null) piano.mark(t, 'hint'); },
      demo: function () { targets.forEach(function (t, i) { setTimeout(function () { piano.mark(t, 'hint'); A.note(t, { dur: 0.3 }); }, i * 350); }); return MQ.sleep(targets.length * 350 + 900); },
    };
  };
  C.totalBeats = function (ev) { return ev.reduce(function (a, e) { return a + e.d; }, 0); };

  // ---------- lesson screen ----------
  function dotsBar(n, at) { return h('div.dots', new Array(n).fill(0).map(function (_, i) { return h('span.dot' + (i < at ? '.done' : i === at ? '.now' : '')); })); }
  MQ.screens.lessonIntro = function (p) {
    var info = C.lesson(p.id); var lv = info.level, ls = info.lesson;
    var el = h('div.card.center', [
      h('div.chip', 'Level ' + lv.id + ' · Lesson ' + (info.index + 1) + ' of ' + lv.lessons.length),
      h('h1.title', ls.title),
      MQ.say(ls.mentor, ls.ican.replace(/^I can/, 'Today you will learn: I can') .length < 60 ? ls.ican : ls.ican),
      dotsBar(lv.lessons.length + 1, info.index),
      h('div.actions', [h('button.btn.primary.big', { onclick: function () { MQ.audio.sfx('select'); MQ.go('lesson', { id: ls.id }, { replace: true }); } }, '▶ Start'), h('button.btn', { onclick: function () { MQ.go('path', { level: lv.id }); } }, '🗺 Path')]),
    ]);
    return { el: el, title: lv.name, bg: lv.place, music: 'forest', learning: true };
  };
  MQ.screens.lesson = function (p) {
    var info = C.lesson(p.id); var lv = info.level, ls = info.lesson;
    var host = h('div.lessonhost');
    var el = h('div.card.lesson', [h('div.chip', 'Level ' + lv.id + ' · ' + ls.title), host]);
    var stats = { right: 0, total: 0, first: 0 };
    var alive = true;
    async function flow() {
      // spaced review first (from earlier lessons)
      var rev = S.dueSkills(null, 2);
      for (var i = 0; i < rev.length && alive; i++) { try { var it = C.make(rev[i]); it.say = 'Quick review! ' + it.say; await MQ.runItem(host, it, { mentor: 'navi', lessonId: ls.id }); } catch (e) { MQ.logError(e); } }
      if (ls.wedo && ls.wedo.compose) { if (alive) MQ.go('compose', { lessonId: ls.id }, { replace: true }); return; }
      // I do
      if (!alive) return;
      var demoSpec = ls.wedo.mix ? { gen: ls.wedo.mix[0], d: ls.wedo.d, o: ls.wedo.o } : ls.wedo;
      host.innerHTML = '';
      var ido = h('div.ido', [MQ.say(ls.mentor, ls.ido.say, { big: true })]);
      var dh = h('div.demohost'); ido.appendChild(dh); host.appendChild(ido);
      var demoItem = C.make(demoSpec);
      var goBtn = h('button.btn.primary.big', { onclick: function () { MQ.audio.sfx('select'); goBtn.resolve && goBtn.resolve(); } }, 'My turn ▶');
      await new Promise(function (res) {
        var watch = h('button.btn', { onclick: function () { MQ.audio.sfx('tap'); runDemo(); } }, '👀 Show me');
        ido.appendChild(h('div.actions', [watch, goBtn]));
        goBtn.resolve = res;
        function runDemo() { MQ.runItem(dh, C.make(demoSpec), { mentor: ls.mentor, demo: true }); }
        setTimeout(runDemo, 400);
      });
      // we do (guided)
      var wn = ls.wedo.n || 1;
      for (var w = 0; w < wn && alive; w++) { var wi = mk(ls.wedo); var r = await MQ.runItem(host, wi, { mentor: ls.mentor, guided: true, lessonId: ls.id }); tally(r); }
      // you do
      var yn = ls.youdo ? ls.youdo.n : 0;
      for (var y = 0; y < yn && alive; y++) { var yi = mk(ls.youdo); var r2 = await MQ.runItem(host, yi, { mentor: ls.mentor, lessonId: ls.id }); tally(r2); }
      if (alive) MQ.go('lessonDone', { id: ls.id, right: stats.right, total: stats.total, first: stats.first }, { replace: true });
    }
    function mk(spec) { if (spec.mix) { var g = MQ.pick(spec.mix); return C.make({ gen: g, d: spec.d, o: spec.o }); } return C.make(spec); }
    function tally(r) { stats.total++; if (r.correct) stats.right++; if (r.firstTry) stats.first++; }
    setTimeout(function () { flow().catch(MQ.logError); }, 0);
    return { el: el, title: lv.name, bg: lv.place, music: null, learning: true, cleanup: function () { alive = false; } };
  };
  MQ.screens.lessonDone = function (p) {
    var info = C.lesson(p.id); var lv = info.level, ls = info.lesson;
    var acc = p.total ? p.first / p.total : 1, stars = acc >= 0.85 ? 3 : acc >= 0.6 ? 2 : 1;
    var prev = MQ.P.path.lessons[ls.id] || {};
    MQ.P.path.lessons[ls.id] = { done: true, stars: Math.max(stars, prev.stars || 0), at: new Date().toISOString() };
    MQ.P.stats.lessons++;
    MQ.save();
    MQ.wallet.finish('Lesson ' + ls.id + ': ' + ls.title);
    MQ.wallet.secret('first_lesson');
    MQ.audio.sfx('levelup');
    var nx = C.next();
    var el = h('div.card.center.done', [
      h('div.stars', [1, 2, 3].map(function (i) { return h('span.star' + (i <= stars ? '.on' : ''), '★'); })),
      h('h1.title', 'Lesson complete!'),
      MQ.say(ls.mentor, '✓ ' + ls.ican),
      h('div.reward', [h('span.rw', '+2 ♪ Song shards'), h('span.rw', '+10 rupees')]),
      h('div.actions', [h('button.btn.primary.big', { onclick: function () { MQ.audio.sfx('select'); MQ.continueNext(); } }, nx.type === 'boss' ? '⚔ Boss battle' : '▶ Next'), h('button.btn', { onclick: function () { MQ.home(); } }, '🏠 Home')]),
    ]);
    return { el: el, title: lv.name, bg: lv.place, music: 'victory', learning: false };
  };

  // ---------- bosses ----------
  MQ.BOSS_INFO = {
    gohma: { name: 'Queen Gohma', grove: 'Bramble Shade', say: 'Her eye opens on every sound. Answer fast!', hits: 6 },
    bongo_bongo: { name: 'Bongo Bongo', grove: 'Night Shade', say: 'He drums. You drum it back!', hits: 5, tap: true },
    phantom_ganon: { name: 'Phantom Ganon', grove: 'Mist Shade', say: 'He calls. You answer with the same song.', hits: 6 },
    volvagia: { name: 'Volvagia', grove: 'Ember Shade', say: 'Read each note before the flame!', hits: 8, timer: 7 },
    king_dodongo: { name: 'King Dodongo', grove: 'Cinder Shade', say: 'Find the keys before he rolls!', hits: 6 },
    barinade: { name: 'Barinade', grove: 'Tide Shade', say: 'Count every beat and rest!', hits: 6 },
    morpha: { name: 'Morpha', grove: 'Thorn Shade', say: 'Scales and keys tame the water.', hits: 6 },
    dark_link: { name: 'Dark Link', grove: 'Dusk Shade', say: 'He mirrors you. Read every clef!', hits: 7 },
    twinrova: { name: 'Twinrova', grove: 'Sun Shade', say: 'Two voices! Which one did you hear?', hits: 7, twin: true },
    composer: { name: 'Grand Recital', grove: 'Grand Recital', say: 'Show the forest your best ears!', hits: 6, friendly: true },
    ganondorf: { name: 'Ganondorf', grove: 'Storm King', say: 'The final battle. Read, listen, play!', hits: 8 },
  };
  MQ.bossName = function (id) { var b = MQ.BOSS_INFO[id]; if (!b) return id; return MQ.P.settings.look === 'grove' ? b.grove : b.name; };
  MQ.screens.boss = function (p) {
    var lv = C.LEVELS[p.level]; var info = MQ.BOSS_INFO[lv.boss];
    var st = { hp: info.hits, hearts: 3, revived: false };
    var face = h('img.bossimg', { src: MQ.art.boss(lv.boss, 'battle'), alt: MQ.bossName(lv.boss) });
    var hpFill = h('span.hpfill');
    var hearts = h('div.hearts');
    function drawHearts() { hearts.innerHTML = ''; for (var i = 0; i < 3; i++) hearts.appendChild(h('span.heart' + (i < st.hearts ? '' : '.empty'), '♥')); }
    drawHearts();
    var host = h('div.lessonhost');
    var el = h('div.card.boss', [h('div.bosshead', [face, h('div.bossinfo', [h('div.bossname', MQ.bossName(lv.boss)), h('div.hpbar', hpFill), hearts])]), host]);
    var alive = true;
    async function flow() {
      host.innerHTML = '';
      host.appendChild(MQ.say(lv.mentor, info.say));
      await MQ.sleep(1400);
      while (alive && st.hp > 0) {
        var g = MQ.pick(lv.bossMix); var it = C.make({ gen: g, d: Math.min(2, lv.id >= 3 ? 2 : 1) });
        var timer = null;
        if (info.timer && it.kind === 'choice') { timer = info.timer; }
        var r = await MQ.runItem(host, it, { mentor: 'navi', boss: true, lessonId: 'boss' + lv.id, onMiss: function () { st.hearts = Math.max(0, st.hearts - 0.5); drawHearts(); face.classList.add('attack'); setTimeout(function () { face.classList.remove('attack'); }, 400); }, timeLimit: timer });
        if (!alive) return;
        if (r.correct) { st.hp--; hpFill.style.width = (100 * st.hp / info.hits) + '%'; face.classList.add('hit'); MQ.audio.hit('drum'); setTimeout(function () { face.classList.remove('hit'); }, 350); }
        if (st.hearts <= 0) {
          if (!st.revived) { st.revived = true; st.hearts = 2; drawHearts(); host.innerHTML = ''; host.appendChild(MQ.say('navi', 'A ' + MQ.word('fairy') + ' heals you! Keep going.')); MQ.audio.sfx('heart'); await MQ.sleep(1500); }
          else { if (alive) MQ.go('bossRest', { level: lv.id }, { replace: true }); return; }
        }
      }
      if (alive) MQ.go('bossWin', { level: lv.id }, { replace: true });
    }
    setTimeout(function () { flow().catch(MQ.logError); }, 0);
    return { el: el, title: 'Boss battle', bg: lv.place, music: 'boss', learning: true, cleanup: function () { alive = false; } };
  };
  MQ.screens.bossRest = function (p) {
    var lv = C.LEVELS[p.level];
    var el = h('div.card.center', [h('h1.title', 'Rest and try again'), MQ.say('navi', 'Bosses take practice. You got stronger!'), h('div.actions', [h('button.btn.primary.big', { onclick: function () { MQ.go('boss', { level: lv.id }, { replace: true }); } }, '⚔ Try again'), h('button.btn', { onclick: function () { MQ.home(); } }, '🏠 Home')])]);
    return { el: el, title: 'Boss battle', bg: lv.place, music: 'village' };
  };
  MQ.screens.bossWin = function (p) {
    var lv = C.LEVELS[p.level]; var stl = C.levelState(lv);
    var first = !stl.boss;
    stl.boss = new Date().toISOString(); MQ.P.stats.bosses++; MQ.save();
    MQ.wallet.boss('Beat ' + MQ.bossName(lv.boss));
    MQ.wallet.secret('boss_1'); if (MQ.P.stats.bosses >= 5) MQ.wallet.secret('bosses_5');
    MQ.audio.sfx('chest');
    var el = h('div.card.center.done', [
      h('img.bossimg.big', { src: MQ.art.boss(lv.boss, 'defeated'), alt: '' }),
      h('h1.title', MQ.bossName(lv.boss) + ' is beaten!'),
      MQ.say(lv.mentor, first ? 'Level ' + lv.id + ' complete! ' + lv.youAre.replace(/^You/, 'You') : 'Another win!'),
      h('div.reward', [h('span.rw', '+3 ♪ Song shards'), h('span.rw', '+25 rupees')]),
      h('div.actions', [h('button.btn.primary.big', { onclick: function () { MQ.continueNext(); } }, '▶ Next'), h('button.btn', { onclick: function () { MQ.home(); } }, '🏠 Home')]),
    ]);
    return { el: el, title: 'Victory', bg: lv.place, music: 'victory' };
  };

  // ---------- placement: Check my level (L0-L4) ----------
  MQ.screens.placement = function () {
    var host = h('div.lessonhost');
    var el = h('div.card.lesson', [h('div.chip', 'Check my level'), host]);
    var alive = true, results = [];
    async function flow() {
      host.appendChild(MQ.say('kaepora', 'A few quick questions. Skip what you know!'));
      await MQ.sleep(1500);
      for (var li = 0; li <= 4 && alive; li++) {
        var lv = C.LEVELS[li], right = 0, n = 3;
        for (var k = 0; k < n && alive; k++) {
          var g = lv.bossMix[k % lv.bossMix.length]; var it = C.make({ gen: g, d: 1 });
          it.say = 'Level ' + li + ': ' + it.say;
          var r = await MQ.runItem(host, it, { mentor: 'kaepora', noHelp: false, lessonId: 'placement' });
          if (r.firstTry) right++;
        }
        var pass = right >= 2;
        results.push({ level: li, pass: pass });
        if (pass) { var stl = C.levelState(lv); stl.tested = new Date().toISOString(); lv.lessons.forEach(function (l) { if (!MQ.P.path.lessons[l.id]) MQ.P.path.lessons[l.id] = { done: true, tested: true, stars: 2 }; }); MQ.save(); }
        else break;
      }
      if (!alive) return;
      MQ.P.path.placement = { at: new Date().toISOString(), results: results }; MQ.save();
      MQ.wallet.finish('Check my level');
      MQ.wallet.secret('placement');
      MQ.go('placementDone', { results: results }, { replace: true });
    }
    setTimeout(function () { flow().catch(MQ.logError); }, 0);
    return { el: el, title: 'Check my level', bg: 'temple_of_time', music: null, learning: true, cleanup: function () { alive = false; } };
  };
  MQ.screens.placementDone = function (p) {
    var passed = p.results.filter(function (r) { return r.pass; }).length;
    var nx = C.next();
    var el = h('div.card.center.done', [
      h('h1.title', passed ? 'You tested out of ' + passed + (passed === 1 ? ' level!' : ' levels!') : 'Let us start at the beginning!'),
      MQ.say('kaepora', nx.type === 'lesson' ? 'Your next stop: Level ' + nx.level.id + ', ' + nx.level.name + '.' : 'Your next stop: ' + nx.level.name + '.'),
      h('div.reward', [h('span.rw', '+2 ♪ Song shards'), h('span.rw', 'Rupees for every right answer')]),
      h('div.actions', [h('button.btn.primary.big', { onclick: function () { MQ.continueNext(); } }, '▶ Continue')]),
    ]);
    return { el: el, title: 'Check my level', bg: 'temple_of_time', music: 'victory' };
  };
  /** go to the next path step */
  MQ.continueNext = function () {
    var nx = C.next();
    if (nx.type === 'lesson') MQ.go('lessonIntro', { id: nx.lesson.id }, { replace: true });
    else if (nx.type === 'boss') MQ.go('bossIntro', { level: nx.level.id }, { replace: true });
    else MQ.go('path', {}, { replace: true });
  };
  MQ.screens.bossIntro = function (p) {
    var lv = C.LEVELS[p.level]; var info = MQ.BOSS_INFO[lv.boss];
    var el = h('div.card.center', [h('div.chip', 'Level ' + lv.id + ' boss'), h('img.bossimg.big', { src: MQ.art.boss(lv.boss, 'battle'), alt: '' }), h('h1.title', MQ.bossName(lv.boss)), MQ.say(lv.mentor, info.say), h('div.actions', [h('button.btn.primary.big', { onclick: function () { MQ.audio.sfx('select'); MQ.go('boss', { level: lv.id }, { replace: true }); } }, '⚔ Fight')])]);
    return { el: el, title: 'Boss battle', bg: lv.place, music: 'boss' };
  };
})();

/* 09-art.js */
/* Music Quest — art lookup (packed images for file:// and previews), Hyrule vs Starlit Grove looks. */
(function () {
  'use strict';
  var MQ = window.MQ;
  var ART = (MQ.art = {});
  function packed() { return window.MQ_ART || {}; }
  /** best packed file for a kit path stem like 'img/chars/saria_bust_happy' (tries sizes) */
  ART.find = function (stem, sizes) {
    var P = packed();
    sizes = sizes || ['256', '512', '128', '800', '1600', '400'];
    for (var i = 0; i < sizes.length; i++) { var k = stem + '_' + sizes[i] + '.webp'; if (P[k]) return P[k]; }
    if (P[stem]) return P[stem];
    if (window.MQ_DEV_KIT) return 'kit/' + stem + '_' + sizes[0] + '.webp';
    return '';
  };
  ART.svg = function (path) { var P = packed(); return P[path] || (window.MQ_DEV_KIT ? 'kit/' + path : ''); };
  function grove() { return MQ.P && MQ.P.settings.look === 'grove'; }
  ART.isGrove = grove;
  var GROVE_FACE = { saria: ['#3f7a3a', '🌿'], malon: ['#d9892b', '🌻'], sheik: ['#2e6fb5', '🎵'], windmill: ['#8a5a33', '🌾'] };
  function badge(color, emoji) { return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" fill="' + color + '" stroke="#f0d58a" stroke-width="5"/><text x="50" y="66" font-size="46" text-anchor="middle">' + emoji + '</text></svg>'); }
  ART.portrait = function (id) {
    if (grove()) {
      if (id === 'navi') return ART.svg('fallback/firefly.svg');
      if (id === 'kaepora') return ART.svg('fallback/old_oak.svg');
      var g = GROVE_FACE[id] || ['#5c6470', '♪']; return badge(g[0], g[1]);
    }
    var m = (MQ.MENTORS && MQ.MENTORS[id]) || { img: 'navi_idle' };
    return ART.find('img/chars/' + m.img);
  };
  var BOSS_ORDER = ['gohma', 'king_dodongo', 'barinade', 'phantom_ganon', 'volvagia', 'morpha', 'bongo_bongo', 'twinrova', 'dark_link', 'ganondorf'];
  var SHADES = ['green', 'red', 'blue', 'violet', 'gold'];
  ART.boss = function (id, pose) {
    if (id === 'composer') return ART.portrait('saria');
    if (grove()) { var i = Math.max(0, BOSS_ORDER.indexOf(id)); return ART.svg('fallback/shade_' + SHADES[i % 5] + (pose === 'defeated' ? '_defeated' : '') + '.svg'); }
    return ART.find('img/chars/boss_' + id + '_' + (pose || 'battle'));
  };
  var GROVE_PLACE = { kokiri: 'hub', home: 'hub', music_room: 'hub', lost_woods: 'meadow', lon_lon_ranch: 'meadow', kakariko: 'meadow', goron_city: 'caves', zoras_domain: 'caves', temple_of_time: 'hub', shadow_temple: 'caves', spirit_temple: 'meadow', ganon_castle: 'caves' };
  ART.place = function (id) {
    var tall = window.innerHeight > window.innerWidth * 1.2;
    if (grove()) { var g = GROVE_PLACE[id] || 'hub'; return ART.svg('fallback/bg_' + g + (tall ? '_tall' : '') + '.svg'); }
    if (id === 'home') { var eq = MQ.wallet && (tall ? (MQ.wallet.equippedBgTall || MQ.wallet.equippedBg) : MQ.wallet.equippedBg); if (eq) { var u = ART.byKitId(eq); if (u) return u; } id = 'kokiri'; }
    var stem = id === 'music_room' ? 'img/places/music_room' : 'img/places/' + id;
    return tall ? ART.find(stem + '_9x16', ['800', '400']) || ART.find(stem + '_16x9', ['800', '1600']) : ART.find(stem + '_16x9', window.innerWidth > 1000 ? ['1600', '800'] : ['800', '1600']);
  };
  /** the Family Wallet asks for kit ids such as 'kokiri_16x9', 'saria_bust_happy', 'bottle' */
  ART.byKitId = function (kitId) {
    if (!kitId) return null;
    var P = packed(), keys = Object.keys(P);
    var hit = null;
    ['img/places/', 'img/chars/', 'img/items/'].some(function (dir) {
      var stem = dir + kitId + '_';
      var cands = keys.filter(function (k) { return k.indexOf(stem) === 0; });
      if (cands.length) { cands.sort(function (a, b) { return parseInt(b.slice(stem.length), 10) - parseInt(a.slice(stem.length), 10); }); hit = P[cands[cands.length > 1 && /places/.test(dir) ? 0 : cands.length - 1]]; return true; }
      return false;
    });
    return hit || null;
  };
  ART.item = function (id) { return ART.find('img/items/' + id, ['128', '256']); };
})();

/* 10-mylessons.js */
/* Music Quest — My Piano Lessons: local-only data model, lesson-code import/export, daily practice quest builder. */
(function (root) {
  'use strict';
  var MQ = root.MQ;
  var L = {};
  var KEY = 'musicQuest.myLessons.v1';
  L.KEY = KEY;
  L.SKILLS = ['hands-separate', 'hands-together', 'staccato', 'legato', 'slurs', 'dynamics', 'crescendo', 'fingering', 'position', 'position-shift', 'thumb-under', 'finger-crossing', 'rhythm', 'counting', 'rests', 'eighth-notes', 'dotted-notes', 'ties', '3/4-time', '6/8-time', 'sharps-flats', 'accidentals', 'chords', 'scales', 'pedal', 'tempo', 'phrasing', 'memorize', 'sight-reading', 'bass-clef', 'ledger-lines',
    // also accepted (teacher focus drills)
    'octaves', 'octave-jumps', 'syncopation', 'alberti-bass', 'harmonic-minor', 'sixteenths', 'hand-crossing'];
  var DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  L.DAYS = DAYS;
  function str(v, max) { if (v == null) return ''; return String(v).replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max || 200); }
  function isDate(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')); }
  function num(v, lo, hi, d) { var n = Number(v); return isFinite(n) && n >= lo && n <= hi ? Math.round(n) : d; }
  var KEY_RE = /^\s*([A-Ga-g])\s*([#b♯♭])?\s*(major|minor|maj|min|m)?\s*$/i;
  /** normalize "db major", "A minor", "Ab", "F# minor" -> "Db major" etc. Returns null if not a key. */
  L.normKey = function (k) {
    var m = KEY_RE.exec(String(k || '')); if (!m) return null;
    var acc = m[2] === '♯' ? '#' : m[2] === '♭' ? 'b' : (m[2] || '');
    var mode = /^(minor|min|m)$/i.test(m[3] || '') ? 'minor' : 'major';
    return m[1].toUpperCase() + acc + ' ' + mode;
  };
  /** decode a lesson code: "MQ1:<base64>", plain base64, or raw JSON */
  L.decode = function (code) {
    if (code && typeof code === 'object') return code;
    var s = String(code || '').trim();
    if (!s) throw new Error('The lesson code is empty.');
    if (s[0] === '{') return JSON.parse(s);
    s = s.replace(/^MQ1:/i, '').replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    var txt;
    try {
      var bin = (root.atob ? root.atob(s) : Buffer.from(s, 'base64').toString('binary'));
      txt = decodeURIComponent(Array.prototype.map.call(bin, function (c) { return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2); }).join(''));
    } catch (e) { throw new Error('That code could not be read. Check it was copied fully.'); }
    try { return JSON.parse(txt); } catch (e) { throw new Error('The code was read, but it is not valid lesson data.'); }
  };
  L.encode = function (obj) {
    var json = JSON.stringify(obj);
    var bin = unescape(encodeURIComponent(json));
    return 'MQ1:' + (root.btoa ? root.btoa(bin) : Buffer.from(bin, 'binary').toString('base64'));
  };
  /** validate + fill defaults. Returns {data, warnings}. Throws a friendly Error when unusable. */
  L.normalize = function (raw) {
    if (!raw || typeof raw !== 'object') throw new Error('Lesson data must be a JSON object.');
    var w = [];
    var out = { schema: 'music-quest/lessons@1', normalized: 1, updated: isDate(raw.updated) ? raw.updated : null };
    var ld = raw.lessonDay;
    if (typeof ld === 'number' && ld >= 0 && ld <= 6) out.lessonDay = ld;
    else if (typeof ld === 'string' && DAYS.indexOf(ld.trim().toLowerCase()) >= 0) out.lessonDay = DAYS.indexOf(ld.trim().toLowerCase());
    else if (typeof ld === 'string' && DAYS.map(function (d) { return d.slice(0, 3); }).indexOf(ld.trim().toLowerCase().slice(0, 3)) >= 0) out.lessonDay = DAYS.map(function (d) { return d.slice(0, 3); }).indexOf(ld.trim().toLowerCase().slice(0, 3));
    else { out.lessonDay = null; if (ld != null) w.push('lessonDay not understood: ' + ld); }
    out.lessonTime = /^\d{1,2}:\d{2}$/.test(String(raw.lessonTime || '')) ? String(raw.lessonTime) : null;
    out.teacherNotes = str(raw.teacherNotes, 400);
    out.weeklyGoals = Array.isArray(raw.weeklyGoals) ? raw.weeklyGoals.map(function (g) { return str(g, 120); }).filter(Boolean).slice(0, 6) : [];
    out.recital = null;
    if (raw.recital && typeof raw.recital === 'object' && isDate(raw.recital.date)) out.recital = { date: raw.recital.date, title: str(raw.recital.title, 80) || 'Recital', pieceIds: Array.isArray(raw.recital.pieceIds) ? raw.recital.pieceIds.map(String).slice(0, 6) : [] };
    else if (raw.recital) w.push('recital needs a date (YYYY-MM-DD)');
    out.technique = (Array.isArray(raw.technique) ? raw.technique : []).slice(0, 12).map(function (t, i) {
      if (!t || typeof t !== 'object') return null;
      var name = str(t.name, 80); if (!name) { w.push('technique item ' + (i + 1) + ' has no name'); return null; }
      var key = L.normKey(t.key) || (t.key ? (w.push('technique key not understood: ' + t.key), null) : null);
      return { id: str(t.id, 40) || 't' + (i + 1), name: name, type: ['scale', 'five-finger', 'arpeggio', 'chord', 'exercise'].indexOf(t.type) >= 0 ? t.type : 'exercise', key: key, hands: ['RH', 'LH', 'separate', 'together'].indexOf(t.hands) >= 0 ? t.hands : 'separate', octaves: num(t.octaves, 1, 4, 1), targetTempo: num(t.targetTempo, 30, 240, null), notes: str(t.notes, 200) };
    }).filter(Boolean);
    if (!Array.isArray(raw.pieces) || !raw.pieces.length) throw new Error('Add at least one piece (pieces[] with a title).');
    var ids = {};
    out.pieces = raw.pieces.slice(0, 20).map(function (p, i) {
      if (!p || typeof p !== 'object') return null;
      var title = str(p.title, 80); if (!title) { w.push('piece ' + (i + 1) + ' has no title (skipped)'); return null; }
      var id = str(p.id, 40) || 'p' + (i + 1); while (ids[id]) id += 'x'; ids[id] = 1;
      var key = L.normKey(p.key);
      if (p.key && !key) w.push('"' + title + '": key not understood (' + p.key + '), using C major');
      var ts = /^(2|3|4|5|6|9|12)\/(2|4|8)$/.test(String(p.timeSignature || '')) ? String(p.timeSignature) : '4/4';
      var target = num(p.targetTempo, 30, 240, 96);
      var measures = num(p.measures, 1, 400, null);
      var chunks = Array.isArray(p.chunks) ? p.chunks.filter(function (c) { return Array.isArray(c) && c.length === 2 && +c[0] >= 1 && +c[1] >= +c[0]; }).map(function (c) { return [+c[0], +c[1]]; }).slice(0, 30) : [];
      var unknown = p.measuresUnknown === true || (!measures && !chunks.length);
      if (!chunks.length) { var M = measures || 16; for (var s = 1; s <= M; s += 4) chunks.push([s, Math.min(M, s + 3)]); }
      var focus = Array.isArray(p.focusChunks) ? p.focusChunks.filter(function (c) { return Array.isArray(c) && c.length === 2; }).map(function (c) { return [+c[0], +c[1]]; }).slice(0, 6) : [];
      var skills = (Array.isArray(p.skills) ? p.skills : []).map(function (s) { return String(s).toLowerCase().trim(); }).filter(function (s, k, a) { return L.SKILLS.indexOf(s) >= 0 && a.indexOf(s) === k; });
      return {
        id: id, instrument: p.instrument === 'recorder' ? 'recorder' : 'piano', title: title, book: str(p.book, 80), page: str(p.page, 20),
        key: key || 'C major', timeSignature: ts, targetTempo: target, startTempo: num(p.startTempo, 20, 240, Math.round(target * 0.6)),
        measures: measures, measuresUnknown: unknown, chunks: chunks, focusChunks: focus,
        hands: ['RH', 'LH', 'separate', 'together'].indexOf(p.hands) >= 0 ? p.hands : 'separate', position: str(p.position, 40),
        skills: skills, teacherNotes: str(p.teacherNotes, 300), dueDate: isDate(p.dueDate) ? p.dueDate : null, memorize: p.memorize === true,
        status: ['new', 'learning', 'polishing', 'ready'].indexOf(p.status) >= 0 ? p.status : 'learning',
      };
    }).filter(Boolean);
    if (!out.pieces.length) throw new Error('No piece had a title.');
    return { data: out, warnings: w };
  };

  L.SAMPLE = function () {
    var d = new Date(); var rec = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 24);
    var iso = function (x) { return x.getFullYear() + '-' + ('0' + (x.getMonth() + 1)).slice(-2) + '-' + ('0' + x.getDate()).slice(-2); };
    return {
      schema: 'music-quest/lessons@1', sample: true, lessonDay: 3, lessonTime: '16:00',
      teacherNotes: 'Slow practice first. Curved fingers.', weeklyGoals: ['Slow practice with the metronome', 'Curved fingers'],
      recital: { date: iso(rec), title: 'Spring recital', pieceIds: ['s1'] },
      technique: [{ id: 't1', name: 'C major scale', type: 'scale', key: 'C major', hands: 'separate', octaves: 1, targetTempo: 80, notes: 'Thumb tucks under on F.' }, { id: 't2', name: 'A harmonic minor scale', type: 'scale', key: 'A minor', hands: 'separate', octaves: 1, targetTempo: 72, notes: 'The 7th note is G sharp.' }],
      pieces: [
        { id: 's1', instrument: 'piano', title: 'Sample: Lightly Row', book: 'Music Quest songbook', page: '', key: 'C major', timeSignature: '4/4', targetTempo: 100, startTempo: 60, measures: 16, measuresUnknown: false, chunks: [[1, 4], [5, 8], [9, 12], [13, 16]], focusChunks: [[5, 8]], hands: 'separate', position: 'C position', skills: ['legato', 'counting', 'dynamics'], teacherNotes: 'Sing the melody in your head.', dueDate: null, memorize: false, status: 'learning' },
        { id: 's2', instrument: 'piano', title: 'Sample: Minuet in G', book: 'Classical favorites', page: '', key: 'G major', timeSignature: '3/4', targetTempo: 104, startTempo: 62, measures: 16, measuresUnknown: false, chunks: [[1, 4], [5, 8], [9, 12], [13, 16]], focusChunks: [], hands: 'separate', position: 'G position', skills: ['legato', 'thumb-under', 'fingering'], teacherNotes: 'Smooth and even.', dueDate: null, memorize: false, status: 'learning' },
        { id: 's3', instrument: 'piano', title: 'Sample: Ragtime Stroll', book: 'Your lesson book', page: '', key: 'C major', timeSignature: '4/4', targetTempo: 96, startTempo: 58, measures: null, measuresUnknown: true, chunks: [[1, 4], [5, 8], [9, 12], [13, 16]], focusChunks: [], hands: 'together', position: '', skills: ['octaves', 'syncopation', 'rests'], teacherNotes: 'Watch the octave jumps.', dueDate: null, memorize: false, status: 'polishing' },
      ],
    };
  };
  // The lesson data may be written by this app (normalized JSON) or by the Family Hub (the parent's decoded lesson
  // code, or the MQ1 code itself). Read any of them; normalize on read (pure, cached by the raw text).
  var loadCache = { raw: undefined, data: null };
  L.parseStored = function (raw) {
    if (raw == null || raw === '') return null;
    var v = raw, t = String(raw).trim();
    if (t[0] === '{' || t[0] === '"') v = JSON.parse(t);
    if (typeof v === 'string') v = L.decode(v);
    if (!v || typeof v !== 'object' || !Array.isArray(v.pieces)) return null;
    if (v.normalized === 1) return v;
    var d = L.normalize(v).data;
    if (v.importedAt) d.importedAt = v.importedAt;
    return d;
  };
  L.load = function () {
    if (!MQ) return null;
    var raw = MQ.store.raw(KEY);
    if (raw === loadCache.raw) return loadCache.data;
    var d = null;
    try { d = L.parseStored(raw); } catch (e) { d = null; }
    loadCache = { raw: raw, data: d };
    return d;
  };
  L.data = function () { return L.load() || L.SAMPLE(); };
  L.isSample = function () { return !L.load(); };
  L.save = function (data) { if (MQ.sync) return MQ.sync.writeLessons(data); MQ.store.set(KEY, data); return true; };
  L.importCode = function (code, mode) {
    var res = L.normalize(L.decode(code));
    var cur = L.load();
    if (mode === 'merge' && cur) {
      var byId = {}; cur.pieces.forEach(function (p) { byId[p.id] = p; });
      res.data.pieces.forEach(function (p) { byId[p.id] = p; });
      var merged = res.data; merged.pieces = Object.keys(byId).map(function (k) { return byId[k]; });
      res.data = merged;
    }
    res.data.importedAt = new Date().toISOString();
    if (L.save(res.data) === false) throw new Error(MQ.sync ? MQ.sync.HUB_LINE : 'Could not save.');
    return res;
  };
  L.clear = function () { if (MQ.sync) return MQ.sync.writeLessons(null); MQ.store.remove(KEY); return true; };

  // ---------- countdowns ----------
  /** days until the next lesson day (0 = today) */
  L.daysToLesson = function (data, now) {
    if (data.lessonDay == null) return null;
    var d = (now || new Date()).getDay();
    return (data.lessonDay - d + 7) % 7;
  };
  L.chunkLabel = function (piece, c) { return 'measures ' + c[0] + '–' + c[1] + (piece.measuresUnknown ? ' of your book' : ''); };
  /** the passage to polish before the lesson: teacher focus first, then the least practiced chunk */
  L.polishChunk = function (piece, st) {
    if (piece.focusChunks && piece.focusChunks.length) return piece.focusChunks[0];
    var counts = (st && st.chunks) || {};
    var best = piece.chunks[0], bc = 1e9;
    piece.chunks.forEach(function (c) { var n = counts[c[0] + '-' + c[1]] || 0; if (n < bc) { bc = n; best = c; } });
    return best;
  };
  L.countdownText = function (data, piece, st, now) {
    var n = L.daysToLesson(data, now); if (n == null) return null;
    var c = piece ? L.polishChunk(piece, st) : null;
    var lead = n === 0 ? 'Piano lesson today' : n === 1 ? '1 day to piano lesson' : n + ' days to piano lesson';
    return c ? lead + ': polish ' + L.chunkLabel(piece, c) + '.' : lead + '.';
  };
  L.recitalText = function (data, now) {
    if (!data.recital) return null;
    var t = new Date((now || new Date()).getFullYear(), (now || new Date()).getMonth(), (now || new Date()).getDate());
    var p = data.recital.date.split('-'); var r = new Date(+p[0], +p[1] - 1, +p[2]);
    var n = Math.round((r - t) / 864e5); if (n < 0) return null;
    return n === 0 ? data.recital.title + ' is today!' : n + (n === 1 ? ' day' : ' days') + ' to ' + data.recital.title + '.';
  };

  // ---------- skill drills (original exercises, never the book's notes) ----------
  L.DRILLS = {
    'staccato': { title: 'Bouncy staccato', say: 'Short and crisp, like popcorn.', gen: null, ex: 'C4:q! E4:q! G4:q! E4:q! | C4:q! E4:q! G4:h' },
    'legato': { title: 'Smooth legato', say: 'Connect every note, like a slide.', gen: null, ex: 'C4:q D4:q E4:q F4:q | G4:q F4:q E4:q D4:q | C4:w' },
    'slurs': { title: 'Drop and lift', say: 'Drop into the first note, lift on the last.', gen: null, ex: 'E4:q D4:q C4:h | G4:q F4:q E4:h' },
    'phrasing': { title: 'Shape the phrase', say: 'Grow to the middle, relax at the end.', gen: null, ex: 'C4:q E4:q G4:q C5:q | G4:q E4:q C4:h' },
    'dynamics': { title: 'Loud and soft echo', say: 'Play it loud, then echo it soft.', gen: null, ex: 'G4:q E4:q C4:h | G4:q E4:q C4:h', dyn: true },
    'crescendo': { title: 'Grow louder', say: 'Start soft. Get louder each note.', gen: null, ex: 'C4:q D4:q E4:q F4:q | G4:w', dyn: true },
    'counting': { gen: 'rests_tap' }, 'rests': { gen: 'rests_tap' }, 'rhythm': { gen: 'rhythm_read2' }, 'eighth-notes': { gen: 'rhythm_read' }, 'dotted-notes': { gen: 'syncopation' }, 'syncopation': { gen: 'syncopation' }, 'ties': { gen: 'rhythm_read2' }, 'sixteenths': { gen: 'sixteenths' },
    '3/4-time': { gen: 'rhythm_read2', o: { pool: ['h q', 'q q q', 'h.', 'q h'], ts: '3/4' } }, '6/8-time': { gen: 'six_eight' },
    'fingering': { gen: 'thumb_cross' }, 'thumb-under': { gen: 'thumb_cross' }, 'finger-crossing': { gen: 'thumb_cross', o: { hand: 'left' } },
    'octaves': { gen: 'octave_jump' }, 'octave-jumps': { gen: 'octave_jump' }, 'position-shift': { gen: 'octave_jump' }, 'hand-crossing': { gen: 'octave_find' },
    'sharps-flats': { gen: 'sharp_flat' }, 'accidentals': { gen: 'sharp_flat' }, 'chords': { gen: 'chord_hear' }, 'scales': { gen: 'scale_play' }, 'harmonic-minor': { gen: 'harmonic_minor' },
    'sight-reading': { gen: 'sight_read' }, 'bass-clef': { gen: 'note_name', o: { clef: 'bass' } }, 'ledger-lines': { gen: 'ledger_c' }, 'alberti-bass': { gen: 'alberti' },
    'hands-together': { title: 'Mirror hands', say: 'Both thumbs on C. Move out together.', gen: null, ex: 'C4:q D4:q E4:q F4:q | G4:w', mirror: true },
    'hands-separate': { title: 'One hand at a time', say: 'Right hand first, then left hand.', gen: null, ex: 'C4:q E4:q G4:q E4:q | C4:w' },
    'pedal': { title: 'Clean pedal', say: 'Play, then press the pedal. Lift with the next chord.', gen: null, ex: 'C4+E4+G4:w | F4+A4+C5:w' },
    'tempo': { gen: 'rhythm_read2' }, 'memorize': { title: 'Play from memory', say: 'Close the book for one chunk.', gen: null, ex: null }, 'position': { gen: 'five_finger' },
  };
  /** choose today's skill drill for a piece (rotates by day, teacher focus skills first) */
  L.drillFor = function (piece, dayIdx) {
    var sk = piece.skills.length ? piece.skills : ['counting'];
    var s = sk[dayIdx % sk.length];
    var d = L.DRILLS[s] || L.DRILLS.counting;
    var out = { skill: s, title: d.title || null, say: d.say || null, gen: d.gen || null, o: d.o || {}, ex: d.ex || null, dyn: !!d.dyn, mirror: !!d.mirror };
    if (out.gen === 'thumb_cross') out.o = Object.assign({ key: /major/.test(piece.key) && ['G major', 'D major', 'A major', 'E major'].indexOf(piece.key) >= 0 ? piece.key : 'G major' }, out.o);
    if (out.gen === 'scale_play') out.o = { key: piece.key };
    if (!out.ex && !out.gen) out.ex = null;
    return out;
  };
  /** build today's practice quest (pure; no DOM) */
  L.buildQuest = function (piece, data, opts) {
    opts = opts || {};
    var dayIdx = opts.dayIdx != null ? opts.dayIdx : Math.floor(Date.now() / 864e5);
    var st = opts.state || {};
    var key = piece.key || 'C major';
    var tech = data.technique && data.technique.length ? data.technique[dayIdx % data.technique.length] : null;
    var warm = { type: 'warmup', key: key, position: piece.position || (MQ && MQ.theory ? MQ.theory.key(key).tonic + ' position' : ''), pattern: null, technique: tech };
    if (MQ && MQ.theory) { var ff = MQ.theory.fivefinger(key, 4); warm.pattern = ff.concat(ff.slice(0, 4).reverse()); }
    var drill = L.drillFor(piece, dayIdx);
    var order = piece.chunks.slice();
    if (piece.focusChunks.length) { var fk = piece.focusChunks.map(function (c) { return c.join('-'); }); order.sort(function (a, b) { return (fk.indexOf(b.join('-')) >= 0) - (fk.indexOf(a.join('-')) >= 0); }); }
    var chunks = order.slice(0, opts.maxChunks || 3).map(function (c) { return { from: c[0], to: c[1], label: L.chunkLabel(piece, c), focus: piece.focusChunks.some(function (f) { return f[0] === c[0] && f[1] === c[1]; }), reps: 3 }; });
    var t = piece.targetTempo;
    var ladder = [0.6, 0.8, 1].map(function (f) { return { pct: Math.round(f * 100), bpm: Math.max(30, Math.round(t * f)) }; });
    var steps = [
      { type: 'warmup', title: 'Warm-up', data: warm },
      { type: 'drill', title: 'Skill drill', data: drill },
      { type: 'chunks', title: 'Chunk practice', data: { chunks: chunks } },
      { type: 'tempo', title: 'Slow to fast', data: { ladder: ladder, ts: piece.timeSignature } },
      { type: 'perfect3', title: '3 perfect in a row', data: { chunk: chunks[0] } },
      { type: 'record', title: 'Record and listen', data: {} },
      { type: 'finish', title: 'Finish line', data: { memorize: piece.memorize } },
    ];
    if (piece.status === 'ready') steps = steps.filter(function (s) { return ['warmup', 'perfect3', 'record', 'finish'].indexOf(s.type) >= 0; });
    return { pieceId: piece.id, title: piece.title, key: key, steps: steps, countdown: L.countdownText(data, piece, st), recital: L.recitalText(data) };
  };
  /** which piece is due today: not ready, soonest due date, least recently practiced */
  L.duePiece = function (data, P) {
    var ps = data.pieces.filter(function (p) { return p.instrument === 'piano' || !p.instrument; });
    if (!ps.length) ps = data.pieces;
    var today = MQ ? MQ.today() : '';
    var stOf = function (p) { return (P && P.practice.pieces[p.id]) || {}; };
    var active = ps.filter(function (p) { return p.status !== 'ready'; });
    var pool = active.length ? active : ps;
    pool = pool.slice().sort(function (a, b) {
      var ad = stOf(a).last === today, bd = stOf(b).last === today; if (ad !== bd) return ad ? 1 : -1;
      var ax = a.dueDate || '9999', bx = b.dueDate || '9999'; if (ax !== bx) return ax < bx ? -1 : 1;
      return (stOf(a).last || '') < (stOf(b).last || '') ? -1 : 1;
    });
    return pool[0];
  };
  L.questDoneToday = function (P, pieceId) { var d = P.practice.days[MQ.today()]; return !!(d && d.pieces && (pieceId ? d.pieces.indexOf(pieceId) >= 0 : d.pieces.length)); };

  if (MQ) MQ.lessons = L;
  if (typeof module === 'object' && module.exports) module.exports = L;
})(typeof window !== 'undefined' ? window : globalThis);

/* 11-practice.js */
/* Music Quest — My Piano Lessons screens: lesson board, daily practice quest, recording, grown-up sign-off. */
(function () {
  'use strict';
  var MQ = window.MQ, T = MQ.theory, N = MQ.notation, A = MQ.audio, L = MQ.lessons, h = MQ.h;

  // ---------- local recordings (IndexedDB; never uploaded) ----------
  var REC = (MQ.recordings = { mem: [] });
  function db() { return new Promise(function (res, rej) { try { var r = indexedDB.open('musicQuest', 1); r.onupgradeneeded = function () { r.result.createObjectStore('recordings', { keyPath: 'id' }); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; } catch (e) { rej(e); } }); }
  REC.save = function (rec) { return db().then(function (d) { return new Promise(function (res) { var tx = d.transaction('recordings', 'readwrite'); tx.objectStore('recordings').put(rec); tx.oncomplete = function () { res(true); }; tx.onerror = function () { res(false); }; }); }).catch(function () { REC.mem.push(rec); return true; }); };
  REC.list = function (pieceId) { return db().then(function (d) { return new Promise(function (res) { var out = []; var tx = d.transaction('recordings', 'readonly'); var c = tx.objectStore('recordings').openCursor(); c.onsuccess = function () { var cur = c.result; if (cur) { if (!pieceId || cur.value.pieceId === pieceId) out.push(cur.value); cur.continue(); } else res(out); }; c.onerror = function () { res(out); }; }); }).catch(function () { return REC.mem.filter(function (r) { return !pieceId || r.pieceId === pieceId; }); }); };
  REC.prune = function (pieceId, keep) { return REC.list(pieceId).then(function (all) { all.sort(function (a, b) { return a.at < b.at ? 1 : -1; }); var drop = all.slice(keep || 6); return db().then(function (d) { var tx = d.transaction('recordings', 'readwrite'); drop.forEach(function (r) { tx.objectStore('recordings').delete(r.id); }); }).catch(function () {}); }); };

  function pstate(id) { var P = MQ.P; return P.practice.pieces[id] || (P.practice.pieces[id] = { chunks: {}, tempo: {}, quests: 0 }); }
  MQ.pstate = pstate;

  // ---------- board ----------
  MQ.screens.myLessons = function (p) {
    var data = L.data();
    var pieces = data.pieces;
    var idx = MQ.clamp(p.idx != null ? p.idx : Math.max(0, pieces.indexOf(L.duePiece(data, MQ.P))), 0, pieces.length - 1);
    var piece = pieces[idx], st = pstate(piece.id);
    var cd = L.countdownText(data, piece, st), rc = L.recitalText(data);
    var done = L.questDoneToday(MQ.P, piece.id);
    var info = [piece.book ? piece.book + (piece.page ? ', page ' + piece.page : '') : null, T.key(piece.key).label, piece.timeSignature].filter(Boolean).join(' · ');
    var el = h('div.card.center.board', [
      cd ? h('div.banner', '⏳ ' + cd) : null,
      rc ? h('div.banner.gold', '🎹 ' + rc) : null,
      h('div.piececard', [h('div.chip', (idx + 1) + ' of ' + pieces.length + (L.isSample() ? ' · sample' : '')), h('h1.title', piece.title), h('p.meta', info), piece.teacherNotes ? h('p.note', '“' + piece.teacherNotes + '”') : null]),
      data.weeklyGoals && data.weeklyGoals.length ? h('p.goals', '🎯 This week: ' + data.weeklyGoals[0] + (data.weeklyGoals[1] ? '; ' + data.weeklyGoals[1] : '') + '.') : null,
      h('div.actions.nav', [
        h('button.btn.arrow', { 'aria-label': 'Previous piece', disabled: pieces.length < 2, onclick: function () { MQ.go('myLessons', { idx: (idx - 1 + pieces.length) % pieces.length }, { replace: true }); } }, '◀'),
        h('button.btn.primary.big', { onclick: function () { MQ.audio.sfx('select'); MQ.go('quest', { pieceId: piece.id }); } }, done ? '↻ Practice again' : '▶ Today\'s quest'),
        h('button.btn.arrow', { 'aria-label': 'Next piece', disabled: pieces.length < 2, onclick: function () { MQ.go('myLessons', { idx: (idx + 1) % pieces.length }, { replace: true }); } }, '▶'),
      ]),
    ]);
    return { el: el, title: 'My Piano Lessons', bg: 'music_room', music: 'ranch', learning: false };
  };

  // ---------- the quest ----------
  MQ.screens.quest = function (p) {
    var data = L.data(); var piece = data.pieces.filter(function (x) { return x.id === p.pieceId; })[0] || data.pieces[0];
    var st = pstate(piece.id);
    var q = L.buildQuest(piece, data, { state: st });
    var step = p.step || 0;
    var host = h('div.questhost');
    var mins = 0; try { mins = Math.round(window.FamilyWallet.today().music.minutes || 0); } catch (e) {}
    var timer = h('span.qtimer', '⏱ ' + mins + ' min today');
    var tick = setInterval(function () { try { timer.textContent = '⏱ ' + Math.round(window.FamilyWallet.today().music.minutes || 0) + ' min today'; } catch (e) {} }, 15000);
    var el = h('div.card.lesson.quest', [h('div.chip', piece.title + ' · step ' + (step + 1) + ' of ' + q.steps.length), timer, dots(q.steps.length, step), host]);
    var cleanups = [];
    function next() { MQ.go('quest', { pieceId: piece.id, step: step + 1 }, { replace: true }); }
    var s = q.steps[step];
    if (!s) { MQ.home(); return { el: h('div') }; }
    A.unlock();
    MQ.wallet.practiceTimer(true);
    (STEP[s.type] || STEP.finish)(host, s, piece, st, next, cleanups, q, data);
    return { el: el, title: 'Practice quest', bg: 'music_room', music: null, learning: true, practice: true, cleanup: function () { clearInterval(tick); cleanups.forEach(function (f) { try { f(); } catch (e) {} }); MQ.wallet.practiceTimer(false); } };
  };
  function dots(n, at) { return h('div.dots', new Array(n).fill(0).map(function (_, i) { return h('span.dot' + (i < at ? '.done' : i === at ? '.now' : '')); })); }
  function listenBtn(fn, label) { return h('button.btn', { onclick: function () { MQ.audio.sfx('tap'); fn(); } }, label || '🔊 Listen'); }
  function nextBtn(next, label) { return h('button.btn.primary.big', { onclick: function () { MQ.audio.sfx('select'); next(); } }, label || 'Done ✓'); }

  var STEP = {};
  STEP.warmup = function (host, s, piece, st, next, cleanups) {
    var w = s.data; var names = w.pattern || [];
    var fingers = {}; T.fivefinger(w.key, 4).forEach(function (n, i) { fingers[T.midi(n)] = i + 1; });
    host.appendChild(MQ.say('saria', 'Warm up in ' + T.key(w.key).label + '. Fingers 1 to 5 and back.'));
    host.appendChild(MQ.svg(N.staff({ clef: 'treble', key: w.key, notes: names.map(function (n) { return n + ':q'; }).join(' '), maxH: 150 }), 'visual'));
    var ms = names.map(T.midi);
    var lo = Math.min.apply(null, ms) - 2, hi = Math.max.apply(null, ms) + 2; while (T.isBlack(lo)) lo--; while (T.isBlack(hi)) hi++;
    host.appendChild(MQ.svg(N.keys({ from: lo, to: hi, fingers: fingers, maxH: 120 }), 'visual small'));
    if (w.technique) host.appendChild(h('p.note', '🎼 Also today: ' + w.technique.name + (w.technique.targetTempo ? ' at ♩ = ' + w.technique.targetTempo : '') + '.'));
    // auto-complete when he plays the pattern (MIDI or mic)
    var idx = 0;
    var off = MQ.input.on(function (ev) { if (ev.type !== 'note' && ev.type !== 'micnote') return; var ok = ev.type === 'micnote' ? (((ev.midi - ms[idx]) % 12) + 12) % 12 === 0 : ev.midi === ms[idx]; if (ok) { idx++; if (idx >= ms.length) { MQ.audio.sfx('correct'); MQ.toast('I heard it! Great warm-up.'); setTimeout(next, 900); } } else if (ev.type === 'note') idx = ev.midi === ms[0] ? 1 : 0; });
    cleanups.push(off);
    host.appendChild(h('div.actions', [listenBtn(function () { MQ.curr.playNotes(ms, 132); }), nextBtn(next, 'I played it ✓')]));
  };
  STEP.drill = function (host, s, piece, st, next, cleanups) {
    var d = s.data;
    if (d.gen) {
      var item = MQ.curr.make({ gen: d.gen, d: 1, o: d.o });
      var ih = h('div'); host.appendChild(ih);
      MQ.runItem(ih, item, { mentor: 'windmill', lessonId: 'quest-' + piece.id }).then(function () { host.innerHTML = ''; host.appendChild(MQ.say('windmill', 'Drill done: ' + d.skill.replace(/-/g, ' ') + '!')); host.appendChild(h('div.actions', [nextBtn(next, 'Next ▶')])); });
      return;
    }
    host.appendChild(MQ.say('windmill', (d.title ? d.title + '. ' : '') + (d.say || 'Play along slowly.')));
    if (d.ex && (d.skill === 'staccato' || d.skill === 'legato' || d.skill === 'slurs' || d.skill === 'phrasing')) {
      // listen to how long he holds each key (digital piano via MIDI, or the screen piano): short = staccato, connected = legato
      var downs = {}, holds = [], gaps = [], lastUp = null, fb = h('p.say.hint', d.skill === 'staccato' ? 'Play it on your piano. I check the bounce.' : 'Play it on your piano. I check the smoothness.');
      host.appendChild(fb);
      cleanups.push(MQ.input.on(function (e) {
        if (e.type === 'note') { downs[e.midi] = e.t; if (lastUp != null) gaps.push(e.t - lastUp); }
        else if (e.type === 'noteoff' && downs[e.midi] != null) { holds.push(e.t - downs[e.midi]); lastUp = e.t; delete downs[e.midi]; }
        if (holds.length >= 4 && holds.length % 2 === 0) {
          var avgHold = holds.slice(-6).reduce(function (a, b) { return a + b; }, 0) / Math.min(6, holds.length);
          var avgGap = gaps.length ? gaps.slice(-6).reduce(function (a, b) { return a + b; }, 0) / Math.min(6, gaps.length) : 0;
          if (d.skill === 'staccato') fb.textContent = avgHold < 0.22 ? 'Crisp and bouncy! That is staccato.' : 'Make them shorter, like popcorn.';
          else fb.textContent = avgGap < 0.06 ? 'Smooth as a slide! Lovely legato.' : 'Connect the notes: no gaps.';
          MQ.P.stats.articulation = (MQ.P.stats.articulation || 0) + 1;
        }
      }));
    }
    if (d.ex) {
      var ev = T.parse(d.ex);
      host.appendChild(MQ.svg(N.staff({ clef: 'treble', notes: ev, maxH: 160 }), 'visual'));
      host.appendChild(h('div.actions', [listenBtn(function () { if (d.dyn) { A.seq(T.events(ev), { bpm: 96, vel: 1 }).done.then(function () { A.seq(T.events(ev), { bpm: 96, vel: 0.12 }); }); } else A.seq(T.events(ev), { bpm: 96, legato: d.skill !== 'staccato' }); }), nextBtn(next, 'I played it ✓')]));
    } else host.appendChild(h('div.actions', [nextBtn(next, 'I did it ✓')]));
  };
  STEP.chunks = function (host, s, piece, st, next, cleanups) {
    var chunks = s.data.chunks; var ci = 0, reps = 0;
    var title = h('h2.subtitle'), counter = h('div.beads'), say = h('p.say');
    host.appendChild(MQ.say('saria', 'Book on the stand. Play each chunk 3 times, slowly.'));
    host.appendChild(h('div.chunkcard', [title, say, counter]));
    var btn = h('button.btn.primary.big', { onclick: function () { MQ.audio.sfx('tap'); rep(); } }, 'Played it ✓');
    host.appendChild(h('div.actions', [btn]));
    function draw() { var c = chunks[ci]; title.textContent = (c.focus ? '⭐ ' : '') + c.label.charAt(0).toUpperCase() + c.label.slice(1); say.textContent = c.focus ? 'Your teacher picked this one.' : 'Slow and steady wins.'; counter.innerHTML = ''; for (var i = 0; i < c.reps; i++) counter.appendChild(h('span.bead' + (i < reps ? '.on' : ''))); }
    function rep() {
      reps++; var c = chunks[ci];
      if (reps >= c.reps) { var k = c.from + '-' + c.to; st.chunks[k] = (st.chunks[k] || 0) + 1; MQ.save(); ci++; reps = 0; MQ.audio.sfx('rupee'); if (ci >= chunks.length) { next(); return; } }
      draw();
    }
    draw();
  };
  STEP.tempo = function (host, s, piece, st, next, cleanups) {
    var ladder = s.data.ladder; var ri = 0; var beats = T.tsBeats(s.data.ts);
    var met = null;
    var label = h('h2.subtitle'), bar = h('div.ladder', ladder.map(function (r) { return h('span.rung', r.pct + '%'); }));
    host.appendChild(MQ.say('windmill', 'Play with my metronome. Slow first, then faster.'));
    host.appendChild(h('div.chunkcard', [bar, label]));
    var toggle = h('button.btn', { onclick: function () { if (met && met.running) { met.stop(); toggle.textContent = '▶ Metronome'; } else { met = A.metronome({ bpm: ladder[ri].bpm, beats: Math.round(beats) || 4 }); met.start(); toggle.textContent = '⏸ Stop'; } } }, '▶ Metronome');
    var done = h('button.btn.primary.big', { onclick: function () { MQ.audio.sfx('rupee'); st.tempo[ladder[ri].pct] = MQ.today(); if (ladder[ri].pct === 100) MQ.wallet.secret('tempo_full'); MQ.save(); ri++; if (met) { met.stop(); toggle.textContent = '▶ Metronome'; } if (ri >= ladder.length) { next(); return; } draw(); } }, 'Played it ✓');
    var easier = h('button.btn', { onclick: function () { ladder[ri].bpm = Math.max(30, Math.round(ladder[ri].bpm * 0.9)); if (met) met.setBpm(ladder[ri].bpm); draw(); } }, '🐢 Slower');
    host.appendChild(h('div.actions', [toggle, easier, done]));
    function draw() { MQ.$$('.rung', bar).forEach(function (r, i) { r.className = 'rung' + (i < ri ? ' done' : i === ri ? ' now' : ''); }); label.textContent = ladder[ri].pct + '% speed: ♩ = ' + ladder[ri].bpm; }
    draw();
    cleanups.push(function () { if (met) met.stop(); });
  };
  STEP.perfect3 = function (host, s, piece, st, next) {
    var n = 0;
    var beads = h('div.beads.big');
    host.appendChild(MQ.say('saria', 'Play your chunk perfectly 3 times in a row.'));
    if (s.data.chunk) host.appendChild(h('h2.subtitle', s.data.chunk.label.charAt(0).toUpperCase() + s.data.chunk.label.slice(1)));
    host.appendChild(beads);
    function draw() { beads.innerHTML = ''; for (var i = 0; i < 3; i++) beads.appendChild(h('span.bead' + (i < n ? '.on' : ''))); }
    var ok = h('button.btn.primary.big', { onclick: function () { n++; MQ.audio.sfx('correct'); draw(); if (n >= 3) { MQ.wallet.secret('perfect3'); setTimeout(next, 700); } } }, 'Perfect ✓');
    var oops = h('button.btn', { onclick: function () { n = 0; MQ.audio.sfx('wrong'); draw(); MQ.toast('No problem. Start the count again.'); } }, 'Oops ↺');
    host.appendChild(h('div.actions', [oops, ok]));
    draw();
  };
  STEP.record = function (host, s, piece, st, next, cleanups) {
    host.appendChild(MQ.say('malon', 'Record yourself, then listen like a teacher.'));
    var status = h('p.say', 'Your recording stays on this device.');
    var audioEl = h('audio', { controls: true, style: { display: 'none' } });
    host.appendChild(status); host.appendChild(audioEl);
    var mr = null, chunks = [], stream = null;
    var rec = h('button.btn', { onclick: toggle }, '⏺ Record');
    var canRec = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
    function toggle() {
      if (mr && mr.state === 'recording') { mr.stop(); return; }
      if (!canRec) { status.textContent = 'Recording is not available here.'; return; }
      navigator.mediaDevices.getUserMedia({ audio: true }).then(function (s2) {
        stream = s2; chunks = [];
        mr = new MediaRecorder(stream); mr.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
        mr.onstop = function () {
          stream.getTracks().forEach(function (t) { t.stop(); });
          var blob = new Blob(chunks, { type: mr.mimeType || 'audio/webm' });
          audioEl.src = URL.createObjectURL(blob); audioEl.style.display = '';
          rec.textContent = '⏺ Record again'; status.textContent = 'Listen. What sounded great?';
          MQ.recordings.save({ id: MQ.uid('rec'), pieceId: piece.id, at: new Date().toISOString(), blob: blob }).then(function () { MQ.recordings.prune(piece.id, 6); });
          MQ.P.stats.recordings++; MQ.save(); MQ.wallet.secret('recording');
        };
        mr.start(); rec.textContent = '⏹ Stop'; status.textContent = 'Recording… play now!';
      }, function () { status.textContent = 'No microphone. You can skip this step.'; });
    }
    cleanups.push(function () { try { if (mr && mr.state === 'recording') mr.stop(); } catch (e) {} });
    host.appendChild(h('div.actions', [rec, nextBtn(next, 'Next ▶')]));
  };
  STEP.finish = function (host, s, piece, st, next) {
    host.appendChild(MQ.say('saria', s.data.memorize ? 'Finish line! Play it from memory, top to bottom.' : 'Finish line! Play it top to bottom.'));
    var go = h('button.btn.primary.big', { onclick: function () { finishQuest(piece, st); } }, 'I did it! 🎉');
    host.appendChild(h('div.actions', [go]));
  };
  function finishQuest(piece, st) {
    var P = MQ.P, today = MQ.today();
    st.last = today; st.quests = (st.quests || 0) + 1;
    var day = P.practice.days[today] || (P.practice.days[today] = { quests: 0, pieces: [] });
    if (!day.pieces) day.pieces = [];
    var firstToday = day.pieces.indexOf(piece.id) < 0;
    if (firstToday) day.pieces.push(piece.id);
    if (MQ.keepSmall) MQ.keepSmall();
    MQ.save();
    MQ.wallet.markPracticeDay();
    if (firstToday) MQ.wallet.finish('Practice quest: ' + piece.title);
    MQ.wallet.secret('practice_1');
    MQ.audio.sfx('levelup');
    MQ.go('questDone', { pieceId: piece.id, rewarded: firstToday }, { replace: true });
  }
  MQ.screens.questDone = function (p) {
    var data = L.data(); var piece = data.pieces.filter(function (x) { return x.id === p.pieceId; })[0] || data.pieces[0];
    var signed = MQ.P.practice.signoffs[MQ.today()];
    var el = h('div.card.center.done', [
      h('h1.title', 'Quest complete!'),
      MQ.say('saria', piece.title + ' is getting stronger every day.'),
      p.rewarded ? h('div.reward', [h('span.rw', '+2 ♪ Song shards'), h('span.rw', '+10 rupees')]) : h('p.say', 'Extra practice makes it shine.'),
      h('div.actions', [
        signed ? null : h('button.btn', { onclick: function () { MQ.parent.askPin('A grown-up heard it today?').then(function (ok) { if (!ok) return; MQ.P.practice.signoffs[MQ.today()] = piece.id; var mo = MQ.P.practice.months || {}; var n = Object.keys(MQ.P.practice.signoffs).length + Object.keys(mo).reduce(function (a, k) { return a + ((mo[k] && mo[k].signoffs) || 0); }, 0); MQ.save(); MQ.wallet.bonus(2, 'Grown-up heard it today', 'signoff'); if (n >= 3) MQ.wallet.secret('signoff3'); MQ.toast('+2 Song shards from a happy grown-up!'); MQ.refresh(); }); } }, '👏 Grown-up heard it'),
        h('button.btn.primary.big', { onclick: function () { MQ.home(); } }, '🏠 Home'),
      ]),
    ]);
    return { el: el, title: 'Practice quest', bg: 'music_room', music: 'victory' };
  };
})();

/* 12-recorder.js */
/* Music Quest — Recorder Belts: B-A-G first, school-style belt levels, Baroque/German fingering, mic check with tap fallback. */
(function () {
  'use strict';
  var MQ = window.MQ, T = MQ.theory, N = MQ.notation, A = MQ.audio, D = MQ.dsp, h = MQ.h;
  var R = (MQ.recorder = {});
  R.SONGS = {
    hcb: { title: 'Hot Cross Buns', bpm: 88, s: 'B4:q A4:q G4:h | B4:q A4:q G4:h | G4:e G4:e G4:e G4:e A4:e A4:e A4:e A4:e | B4:q A4:q G4:h' },
    merrily: { title: 'Merrily We Roll Along', bpm: 92, s: 'B4:q A4:q G4:q A4:q | B4:q B4:q B4:h | A4:q A4:q A4:h | B4:q B4:q B4:h | B4:q A4:q G4:q A4:q | B4:q B4:q B4:q B4:q | A4:q A4:q B4:q A4:q | G4:w' },
    auclair: { title: 'Au Clair de la Lune', bpm: 88, s: 'G4:q G4:q G4:q A4:q | B4:h A4:h | G4:q B4:q A4:q A4:q | G4:w' },
    lullaby: { title: 'Forest Lullaby (original)', bpm: 80, s: 'B4:h A4:h | G4:w | A4:q B4:q A4:h | G4:w' },
    treetop: { title: 'Treetop Climb (original)', bpm: 92, s: 'G4:q A4:q B4:q C5:q | B4:q A4:q G4:h | G4:q A4:q B4:q C5:q | B4:h G4:h' },
    lightly: { title: 'Lightly Row', bpm: 96, s: 'D5:q B4:q B4:h | C5:q A4:q A4:h | G4:q A4:q B4:q C5:q | D5:q D5:q D5:h | D5:q B4:q B4:h | C5:q A4:q A4:h | G4:q B4:q D5:q D5:q | G4:w' },
    jingle: { title: 'Jingle Bells', bpm: 104, s: 'B4:q B4:q B4:h | B4:q B4:q B4:h | B4:q D5:q G4:q A4:q | B4:w | C5:q C5:q C5:q C5:q | C5:q B4:q B4:q B4:q | B4:q A4:q A4:q B4:q | A4:h D5:h' },
    raining: { title: "It's Raining", bpm: 96, s: 'G4:h E4:q A4:q | G4:q G4:q E4:h | G4:q G4:q E4:q A4:q | G4:q G4:q E4:h' },
    macdonald: { title: 'Old MacDonald', bpm: 100, s: 'G4:q G4:q G4:q D4:q | E4:q E4:q D4:h | B4:q B4:q A4:q A4:q | G4:w' },
    ode: { title: 'Ode to Joy', bpm: 96, s: 'B4:q B4:q C5:q D5:q | D5:q C5:q B4:q A4:q | G4:q G4:q A4:q B4:q | B4:q. A4:e A4:h | B4:q B4:q C5:q D5:q | D5:q C5:q B4:q A4:q | G4:q G4:q A4:q B4:q | A4:q. G4:e G4:h' },
    marylow: { title: 'Mary Had a Little Lamb', bpm: 96, s: 'E4:q D4:q C4:q D4:q | E4:q E4:q E4:h | D4:q D4:q D4:h | E4:q E4:q E4:h | E4:q D4:q C4:q D4:q | E4:q E4:q E4:q E4:q | D4:q D4:q E4:q D4:q | C4:w' },
    twinkled: { title: 'Twinkle Twinkle (in D)', bpm: 96, s: 'D4:q D4:q A4:q A4:q | B4:q B4:q A4:h | G4:q G4:q F#4:q F#4:q | E4:q E4:q D4:h | A4:q A4:q G4:q G4:q | F#4:q F#4:q E4:h | D4:q D4:q A4:q A4:q | B4:q B4:q A4:h | G4:q G4:q F#4:q F#4:q | E4:q E4:q D4:h' },
    oded: { title: 'Ode to Joy (in D)', bpm: 96, s: 'F#4:q F#4:q G4:q A4:q | A4:q G4:q F#4:q E4:q | D4:q D4:q E4:q F#4:q | F#4:q. E4:e E4:h' },
  };
  R.BELTS = [
    { id: 'white', name: 'White belt', color: '#f7f4ea', ink: '#3a352c', newNotes: ['B4', 'A4', 'G4'], song: 'hcb', tip: 'Left hand on top. Cover each hole with the soft finger pad.' },
    { id: 'yellow', name: 'Yellow belt', color: '#f6d64a', ink: '#3a2a00', newNotes: [], song: 'merrily', tip: 'Start every note with a soft "too".' },
    { id: 'orange', name: 'Orange belt', color: '#f39b3c', ink: '#3a1d00', newNotes: [], song: 'auclair', tip: 'Hold long notes with steady, warm air.' },
    { id: 'green', name: 'Green belt', color: '#58a65a', ink: '#ffffff', newNotes: ['C5'], song: 'treetop', tip: 'High C: thumb and finger 2 only.' },
    { id: 'purple', name: 'Purple belt', color: '#8a5cc7', ink: '#ffffff', newNotes: ['D5'], song: 'lightly', tip: 'High D: lift the thumb, keep finger 2 down.' },
    { id: 'blue', name: 'Blue belt', color: '#3b7dd8', ink: '#ffffff', newNotes: ['E4'], song: 'raining', tip: 'Low notes need gentle air. Seal every hole.' },
    { id: 'red', name: 'Red belt', color: '#d6453d', ink: '#ffffff', newNotes: ['D4'], song: 'macdonald', tip: 'Low D: six fingers down. Blow very softly.' },
    { id: 'brown', name: 'Brown belt', color: '#8a5a33', ink: '#ffffff', newNotes: ['C4'], song: 'marylow', tip: 'Low C: every hole closed. Whisper the air.' },
    { id: 'black', name: 'Black belt', color: '#1b1a17', ink: '#ffffff', newNotes: ['F#4'], song: 'twinkled', tip: 'F sharp: lift finger 4, keep 5 and 6 down.' },
  ];
  R.belt = function (id) { return R.BELTS.filter(function (b) { return b.id === id; })[0]; };
  R.state = function () { return MQ.P.recorder; };
  R.earned = function (id) { return !!(MQ.P && MQ.P.recorder.belts[id]); };
  R.earnedBelts = function () { return MQ.P ? R.BELTS.filter(function (b) { return R.earned(b.id); }) : []; };
  R.current = function () { for (var i = 0; i < R.BELTS.length; i++) if (!R.earned(R.BELTS[i].id)) return i; return R.BELTS.length - 1; };
  R.system = function () { return (MQ.P && MQ.P.settings.recorderChart) || 'baroque'; };
  R.notesUpTo = function (i) { var a = []; for (var k = 0; k <= i; k++) a = a.concat(R.BELTS[k].newNotes); return a; };
  function label(n) { return T.letterOf(n).replace('#', '♯').replace('b', '♭') + (n === 'C5' || n === 'D5' ? '′' : ''); }
  R.label = label;

  // ---------- board ----------
  MQ.screens.recorder = function (p) {
    var i = p.i != null ? p.i : R.current();
    var b = R.BELTS[i], got = R.earned(b.id), locked = i > R.current();
    var song = R.SONGS[b.song];
    var newNotes = b.newNotes.length ? b.newNotes : R.notesUpTo(i).slice(-3);
    var charts = h('div.charts', newNotes.map(function (n) { return MQ.svg(N.recorder(n, R.system(), { maxH: 150, label: label(n) }), 'chart'); }));
    var el = h('div.card.center.beltboard', { style: { '--belt': b.color, '--beltink': b.ink } }, [
      h('div.belt', [h('span.beltknot'), h('span.beltname', b.name + (got ? ' ✓' : ''))]),
      h('p.say', (b.newNotes.length ? 'New: ' + b.newNotes.map(label).join(' ') + '. ' : 'Review: ' + newNotes.map(label).join(' ') + '. ') + 'Song: ' + song.title + '.'),
      charts,
      h('div.actions', [
        h('button.btn.arrow', { 'aria-label': 'Previous belt', disabled: i === 0, onclick: function () { MQ.go('recorder', { i: i - 1 }, { replace: true }); } }, '◀'),
        h('button.btn.primary.big', { disabled: locked, onclick: function () { MQ.audio.sfx('select'); MQ.go('recLesson', { i: i, step: 0 }); } }, locked ? '🔒 Earn the belt before' : got ? '↻ Practice' : '▶ Start ' + b.name.toLowerCase()),
        h('button.btn.arrow', { 'aria-label': 'Next belt', disabled: i === R.BELTS.length - 1, onclick: function () { MQ.go('recorder', { i: i + 1 }, { replace: true }); } }, '▶'),
        h('button.btn', { onclick: function () { MQ.P.settings.recorderChart = R.system() === 'baroque' ? 'german' : 'baroque'; MQ.save(); MQ.refresh(); } }, R.system() === 'baroque' ? 'Baroque chart' : 'German chart'),
      ]),
    ]);
    return { el: el, title: 'Recorder Belts', bg: 'lost_woods', music: 'forest', learning: false };
  };

  // ---------- belt lesson flow ----------
  function steps(i) {
    var b = R.BELTS[i], out = [];
    b.newNotes.forEach(function (n) { out.push({ type: 'note', note: n }); });
    if (!b.newNotes.length) out.push({ type: 'review' });
    out.push({ type: 'breath' });
    out.push({ type: 'song', guided: true });
    out.push({ type: 'test' });
    return out;
  }
  R.steps = steps;
  MQ.screens.recLesson = function (p) {
    var i = p.i, b = R.BELTS[i], st = steps(i), k = p.step || 0, s = st[k];
    var host = h('div.lessonhost');
    var el = h('div.card.lesson', { style: { '--belt': b.color, '--beltink': b.ink } }, [h('div.chip.beltchip', b.name + ' · ' + (k + 1) + ' of ' + st.length), host]);
    var alive = true;
    function next() { if (alive) MQ.go('recLesson', { i: i, step: k + 1 }, { replace: true }); }
    var song = R.SONGS[b.song];
    var item;
    if (s.type === 'note') item = { kind: 'recplay', say: 'Finger ' + label(s.note) + ' like the picture, three times.', hint: b.tip, target: [s.note, s.note, s.note], showChart: true, intro: true };
    else if (s.type === 'review') { var pool = R.notesUpTo(i); var seq = []; for (var r = 0; r < 4; r++) seq.push(MQ.pick(pool)); item = { kind: 'recplay', say: 'Play the notes you know.', hint: 'Look at the picture for each note.', target: seq, showChart: true }; }
    else if (s.type === 'breath') { var n0 = (b.newNotes[0] || 'B4'); item = { kind: 'recplay', say: 'Say "too" on every note with warm air.', hint: 'Whisper air, like fogging a window.', target: [n0, n0, n0, n0], showChart: true, rhythm: n0 + ':q ' + n0 + ':q ' + n0 + ':q ' + n0 + ':q', breath: true }; }
    else if (s.type === 'song') item = { kind: 'recplay', say: 'Play ' + song.title + ' slowly with the glow.', hint: 'Look ahead to the next picture.', song: song, guided: true, showChart: true };
    else { item = { kind: 'recplay', say: 'Belt test: play ' + song.title + ' all the way.', hint: 'Breathe at the bar lines.', song: song, test: true, showChart: false }; }
    if (!s) { MQ.go('recorder', { i: i }, { replace: true }); return { el: h('div') }; }
    if (item.song) { var ev = T.parse(item.song.s); item.target = ev.filter(function (e) { return e.n; }).map(function (e) { return e.n; }); item.notesStr = item.song.s; item.bpm = item.song.bpm; }
    setTimeout(function () {
      MQ.runItem(host, item, { mentor: 'navi', lessonId: 'rec-' + b.id, guided: !!item.guided }).then(function (res) {
        if (!alive) return;
        if (s.type === 'test') return MQ.go('recBelt', { i: i }, { replace: true });
        next();
      });
    }, 0);
    return { el: el, title: 'Recorder Belts', bg: 'lost_woods', music: null, learning: true, practice: true, cleanup: function () { alive = false; } };
  };
  MQ.screens.recBelt = function (p) {
    var i = p.i, b = R.BELTS[i], first = !R.earned(b.id);
    if (first) {
      MQ.P.recorder.belts[b.id] = new Date().toISOString(); MQ.save();
      MQ.wallet.boss('Recorder ' + b.name); MQ.wallet.registerBelt(b);
      if (b.id === 'white') MQ.wallet.secret('belt_white');
    } else MQ.wallet.finish('Recorder practice: ' + b.name);
    MQ.audio.sfx('chest');
    var el = h('div.card.center.done', { style: { '--belt': b.color, '--beltink': b.ink } }, [
      h('div.belt.big', [h('span.beltknot'), h('span.beltname', b.name)]),
      h('h1.title', first ? 'You earned the ' + b.name + '!' : 'Belt test passed again!'),
      MQ.say('navi', first ? 'Your belt badge is in your Treasure room.' : 'Practice keeps your belt shiny.'),
      h('div.reward', first ? [h('span.rw', '+3 ♪ Song shards'), h('span.rw', '+25 rupees'), h('span.rw', '🥋 Belt badge')] : [h('span.rw', '+2 ♪ Song shards'), h('span.rw', '+10 rupees')]),
      h('div.actions', [h('button.btn.primary.big', { onclick: function () { MQ.go('recorder', { i: Math.min(i + 1, R.BELTS.length - 1) }, { replace: true }); } }, '▶ Next belt'), h('button.btn', { onclick: function () { MQ.home(); } }, '🏠 Home')]),
    ]);
    return { el: el, title: 'Recorder Belts', bg: 'lost_woods', music: 'victory' };
  };

  // ---------- the recorder play item (mic check + tap fallback) ----------
  MQ.itemUI.recplay = function (stage, actions, item, X) {
    var notes = item.target, idx = 0, sys = R.system();
    var useMic = MQ.mic.on;
    var staffHost = h('div.svgwrap.visual');
    var chartHost = h('div.charts');
    var choiceHost = h('div.choices.pics.rec');
    var micBar = h('div.micbar', [h('span.miclvl')]);
    stage.appendChild(staffHost); stage.appendChild(chartHost); stage.appendChild(micBar); stage.appendChild(choiceHost);
    var parsed = item.notesStr ? T.parse(item.notesStr) : T.parse(notes.map(function (n) { return n + ':q'; }).join(' '));
    var noteIdx = []; parsed.forEach(function (e, j) { if (e.n) noteIdx.push(j); });
    function drawStaff() { var colors = {}; for (var j = 0; j < idx; j++) colors[noteIdx[j]] = '#3f9b4a'; staffHost.innerHTML = N.staff({ clef: 'treble', notes: parsed, colors: colors, highlight: (item.guided || !item.test) ? noteIdx[idx] : null, maxH: 130, ts: item.song ? '4/4' : null }); }
    function drawChart() { chartHost.innerHTML = ''; if ((item.showChart || item.guided || X.st.rung >= 3) && notes[idx]) chartHost.appendChild(MQ.svg(N.recorder(notes[idx], sys, { maxH: 150, label: label(notes[idx]) }), 'chart')); }
    function drawChoices() {
      choiceHost.innerHTML = '';
      if (useMic || !notes[idx]) return;
      var known = R.notesUpTo(R.current()).concat(['B4', 'A4', 'G4', 'C5', 'D5']).filter(function (n, k, a) { return a.indexOf(n) === k; });
      var wrong = MQ.shuffle(known.filter(function (n) { return n !== notes[idx]; })).slice(0, 1); // 2 pictures + mic + Help = 4 controls
      MQ.shuffle([notes[idx]].concat(wrong)).forEach(function (n) {
        var bt = h('button.choice', { 'data-value': n, 'aria-label': 'fingering ' + n, onclick: function () { if (n === notes[idx]) advance(); else { bt.disabled = true; bt.classList.add('wrong'); X.miss(); } } }, MQ.svg(N.recorder(n, sys, { maxH: 170, label: '' }), 'cpic rpic'));
        choiceHost.appendChild(bt);
      });
    }
    function draw() { drawStaff(); drawChart(); drawChoices(); micBar.style.display = useMic ? '' : 'none'; }
    MQ._recWant = function () { return notes[idx]; };
    function advance() {
      A.note(T.midi(notes[idx]), { inst: 'recorder', dur: 0.35, vel: useMic ? 0.15 : 0.7 });
      idx++;
      if (idx >= notes.length) { X.good(); return; }
      X.setSay(MQ.pick(['Yes!', 'Good!', 'Nice tone!', 'Keep going!']), 'yay');
      draw();
    }
    var lastWarn = 0;
    var offPitch = MQ.on('micpitch', function (pp) {
      if (!useMic || X.st.done) return;
      var want = T.midi(notes[idx]);
      var m = D.matches(pp.freq, want, { transpose: 12, octaveOk: false, cents: 60 });
      var squeak = D.matches(pp.freq, want + 12, { transpose: 12, cents: 60 }).ok;
      if ((squeak || pp.level > 0.45) && Date.now() - lastWarn > 2500) { lastWarn = Date.now(); X.setSay('Softer breath: warm air, like "too".', 'hint'); }
    });
    var offLvl = MQ.on('miclevel', function (lvl) { var bar = micBar.firstChild; if (bar) bar.style.width = Math.min(100, lvl * 400) + '%'; });
    var offNote = MQ.input.on(function (ev) {
      if (X.st.done || ev.type !== 'micnote' || !useMic) return;
      var want = T.midi(notes[idx]);
      if (D.matches(ev.freq, want, { transpose: 12, octaveOk: true, cents: 55 }).ok) advance();
    });
    X.cleanups.push(offPitch, offLvl, offNote);
    var listen = h('button.btn', { onclick: function () { MQ.audio.sfx('tap'); playModel(); } }, '🔊 Listen');
    var micBtn = h('button.btn', { onclick: function () { if (useMic) { useMic = false; micBtn.textContent = '🎤 Use mic'; draw(); return; } MQ.mic.start().then(function (ok) { if (ok) { useMic = true; MQ.P.settings.mic = true; MQ.save(); micBtn.textContent = '👆 Tap instead'; X.setSay('I am listening. Play!'); MQ.wallet.secret('mic_hello'); } else X.setSay('No mic. Tap the right finger picture.', 'hint'); draw(); }); } }, useMic ? '👆 Tap instead' : '🎤 Use mic');
    actions.appendChild(micBtn);
    function playModel(slow) { var ev = T.events(parsed); return A.seq(ev, { bpm: (item.bpm || 88) * (slow ? 0.75 : 1), inst: 'recorder' }).done; }
    if (!useMic) X.setSay(MQ.two(item.say.split(/(?<=[.!?])\s+/)[0], 'Tap the matching finger picture.'));
    draw();
    if (item.intro || item.guided) setTimeout(function () { playModel(); }, 400);
    return {
      replay: function (slow) { return playModel(slow); },
      fewer: function () { item.showChart = true; draw(); },
      show: function () { item.showChart = true; draw(); return A.note(T.midi(notes[idx]), { inst: 'recorder', dur: 0.8 }); },
      guide: function () { item.showChart = true; draw(); },
      demo: function () { return playModel(); },
    };
  };
})();

/* 13-free.js */
/* Music Quest — Free practice (piano, note display, metronome), My songs, the composer, hidden finds. */
(function () {
  'use strict';
  var MQ = window.MQ, T = MQ.theory, N = MQ.notation, A = MQ.audio, h = MQ.h;
  // Secret songs: only salted hashes of interval patterns are stored here (no melody is kept, shown or played).
  var SECRET_HASHES = ['49cb56b5', '8256293a', 'b33dbc78', '1b9d324d', 'dfe964db', 'b6834c65'];
  function fnv(s) { var x = 0x811c9dc5; for (var i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 0x01000193) >>> 0; } return x.toString(16); }
  var recent = [], held = {};
  MQ.freeListen = function (ev) {
    if (ev.type === 'noteoff') { delete held[ev.midi]; return; }
    if (ev.type !== 'note') return;
    held[ev.midi] = Date.now();
    recent.push(ev.midi); if (recent.length > 12) recent.shift();
    if (recent.length >= 6) {
      var last = recent.slice(-6), iv = []; for (var i = 1; i < 6; i++) iv.push(last[i] - last[i - 1]);
      if (SECRET_HASHES.indexOf(fnv('mq:' + iv.join(','))) >= 0) { MQ.navisReaction(); recent = []; }
    }
    if (recent.length >= 8) { var s = recent.slice(-8); var steps = [2, 2, 1, 2, 2, 2, 1]; if (s[0] % 12 === 0 && steps.every(function (d, k) { return s[k + 1] - s[k] === d; })) MQ.wallet.secret('scale_run'); }
    var now = Date.now(), ns = Object.keys(held).map(Number).filter(function (m) { return now - held[m] < 400; }).sort(function (a, b) { return a - b; });
    if (ns.length >= 3) { var pcs = ns.map(function (m) { return m % 12; }); for (var r = 0; r < ns.length; r++) { var root = pcs[r]; if (pcs.indexOf((root + 4) % 12) >= 0 && pcs.indexOf((root + 7) % 12) >= 0) { MQ.wallet.secret('chord_bloom'); break; } } }
  };
  MQ.navisReaction = function () {
    MQ.audio.sfx('secret');
    var m = MQ.modal(h('div.center', [h('img.navi-big', { src: MQ.art.portrait('navi'), alt: '' }), h('h2.title', 'Hey! Listen!'), h('p.say', 'You played a secret song all by yourself!'), h('button.btn.primary.big', { onclick: function () { m.close(); } }, 'Yay!')]));
    MQ.wallet.secret('secret_song');
  };

  MQ.screens.free = function () {
    var wide = window.innerWidth >= 900;
    var piano = MQ.piano({ from: wide ? 48 : 60, to: wide ? 84 : 72 });
    var big = h('div.bignote', '♪');
    var staffHost = h('div.svgwrap.visual.freestaff');
    var shown = [];
    var off = MQ.input.on(function (ev) {
      MQ.freeListen(ev);
      if (ev.type !== 'note' && ev.type !== 'micnote') return;
      var nm = T.name(ev.midi);
      big.textContent = T.label(ev.midi) || '♪';
      shown.push(nm); if (shown.length > 8) shown.shift();
      staffHost.innerHTML = N.staff({ clef: ev.midi < 57 ? 'bass' : 'treble', notes: shown.filter(function (n) { return (T.midi(n) < 57) === (ev.midi < 57); }).map(function (n) { return n + ':q'; }).join(' '), maxH: 150, endBar: false });
    });
    var met = null, bpm = 80;
    var bpmLabel = h('span', '♩ ' + bpm);
    var metBtn = h('button.btn', { onclick: function () { if (met && met.running) { met.stop(); metBtn.firstChild.textContent = '▶ '; } else { met = A.metronome({ bpm: bpm, onBeat: function (b) { big.classList.toggle('pulse', b % 2 === 0); } }); met.start(); metBtn.firstChild.textContent = '⏸ '; } } }, [h('span', '▶ '), bpmLabel]);
    function setBpm(d) { bpm = MQ.clamp(bpm + d, 40, 208); bpmLabel.textContent = '♩ ' + bpm; if (met) met.setBpm(bpm); }
    var el = h('div.card.free', [
      h('div.freetop', [big, staffHost]),
      piano.el,
      h('div.actions', [h('button.btn', { 'aria-label': 'Slower', onclick: function () { setBpm(-4); } }, '🐢'), metBtn, h('button.btn', { 'aria-label': 'Faster', onclick: function () { setBpm(4); } }, '🐇'), h('button.btn.primary', { onclick: function () { MQ.go('songs'); } }, '🎵 My songs')]),
    ]);
    return { el: el, title: 'Free practice', bg: 'music_room', music: null, learning: true, practice: true, cleanup: function () { off(); piano.destroy(); if (met) met.stop(); } };
  };

  // ---------- My songs ----------
  function library() {
    var mine = (MQ.archivedSongs ? MQ.archivedSongs() : []).concat(MQ.P.songs || []).map(function (s) { return { id: s.id, title: s.title, rh: s.s, ts: '4/4', bpm: 96, mine: true }; }).reverse();
    return [{ id: '__new', title: 'Write a new song', compose: true }, { id: '__uke', title: 'Ukulele chords', trail: 'ukulele' }, { id: '__oca', title: 'Ocarina (12-hole)', trail: 'ocarina' }].concat(mine, T.SONGS);
  }
  MQ.screens.songs = function (p) {
    var lib = library(); var i = MQ.clamp(p.i != null ? p.i : (lib.length > 1 ? 1 : 0), 0, lib.length - 1); var s = lib[i];
    var body;
    if (s.compose) body = [h('h1.title', '✏️ ' + s.title), MQ.say('saria', 'Write four bars. Save it here.')];
    else if (s.trail) body = [h('h1.title', (s.trail === 'ukulele' ? '🪕 ' : '🎵 ') + s.title), MQ.say(s.trail === 'ukulele' ? 'malon' : 'navi', s.trail === 'ukulele' ? 'Four chords open a world of songs.' : 'Eight notes, one finger at a time.'), MQ.svg(s.trail === 'ukulele' ? MQ.trails.ukeSvg('C', { maxH: 170 }) : MQ.trails.ocarinaSvg('C5', { maxH: 150 }), 'visual')];
    else body = [h('h1.title', s.title), h('p.meta', (s.mine ? 'My song' : (s.src === 'original' ? 'Original tune' : 'Public domain')) + ' · ' + (s.ts || '4/4')), MQ.svg(N.staff({ clef: 'treble', key: s.key, ts: s.ts, notes: s.rh.split('|').slice(0, window.innerWidth < 600 ? 2 : 4).join('|'), maxH: 170 }), 'visual')];
    var playing = null;
    var el = h('div.card.center', body.concat([h('div.actions', [
      h('button.btn.arrow', { 'aria-label': 'Previous song', onclick: function () { MQ.go('songs', { i: (i - 1 + lib.length) % lib.length }, { replace: true }); } }, '◀'),
      s.trail ? h('button.btn.primary.big', { onclick: function () { MQ.go('trail', { inst: s.trail }); } }, '▶ Start') : s.compose ? h('button.btn.primary.big', { onclick: function () { MQ.go('compose', {}); } }, '✏️ Write') : h('button.btn', { onclick: function () { if (playing) playing.stop(); var ev = T.events(T.parse(s.rh)); var evs = [A.seq(ev, { bpm: s.bpm || 96 })]; if (s.lh) evs.push(A.seq(T.events(T.parse(s.lh)), { bpm: s.bpm || 96, when: evs[0].t0, vel: 0.5 })); playing = { stop: function () { evs.forEach(function (x) { x.stop(); }); } }; } }, '🔊 Listen'),
      (s.compose || s.trail) ? null : h('button.btn.primary', { onclick: function () { MQ.go('songPlay', { id: s.id }); } }, '🎹 Play it'),
      h('button.btn.arrow', { 'aria-label': 'Next song', onclick: function () { MQ.go('songs', { i: (i + 1) % lib.length }, { replace: true }); } }, '▶'),
    ])]));
    return { el: el, title: 'My songs', bg: 'music_room', music: null, learning: true, cleanup: function () { if (playing) playing.stop(); } };
  };
  MQ.screens.songPlay = function (p) {
    var s = library().filter(function (x) { return x.id === p.id; })[0];
    var host = h('div.lessonhost');
    var el = h('div.card.lesson', [h('div.chip', s.title), host]);
    var ev = T.events(T.parse(s.rh)); var ms = ev.filter(function (e) { return e.m != null; }).map(function (e) { return e.m; });
    var item = { kind: 'play', say: 'Play ' + s.title + '. Follow the glow.', hint: 'The glowing key is next.', target: ms, ordered: true, range: [Math.min.apply(null, ms) - 2, Math.max.apply(null, ms) + 3], guideAll: true, play: function (slow) { return A.seq(ev, { bpm: (s.bpm || 96) * (slow ? 0.7 : 1) }).done; } };
    setTimeout(function () { MQ.runItem(host, item, { mentor: 'saria', lessonId: 'song-' + s.id }).then(function () { host.innerHTML = ''; host.appendChild(MQ.say('saria', 'Beautiful! You played ' + s.title + '.')); host.appendChild(h('div.actions', [h('button.btn.primary.big', { onclick: function () { MQ.back(); } }, 'Done ✓')])); }); }, 0);
    return { el: el, title: 'My songs', bg: 'music_room', music: null, learning: true, practice: true };
  };

  // ---------- composer (4 bars of 4/4) ----------
  MQ.screens.compose = function (p) {
    var notes = [], len = 'q';
    var staffHost = h('div.svgwrap.visual');
    var piano = MQ.piano({ from: 60, to: 72 });
    function beats() { return notes.reduce(function (a, n) { return a + T.durOf(n.split(':')[1]); }, 0); }
    function str() { var out = [], b = 0; notes.forEach(function (n) { out.push(n); b += T.durOf(n.split(':')[1]); if (b % 4 === 0 && b < 16) out.push('|'); }); return out.join(' '); }
    function draw() { staffHost.innerHTML = N.staff({ clef: 'treble', ts: '4/4', notes: notes.length ? str() : [], width: 420, maxH: 170 }); counter.textContent = beats() + ' of 16 beats'; }
    var counter = h('p.say');
    var off = MQ.input.on(function (ev) { if (ev.type !== 'note') return; var d = T.durOf(len); if (beats() + d > 16) { MQ.toast('Four bars are full!'); return; } notes.push(T.name(ev.midi) + ':' + len); draw(); });
    var lenBtn = h('button.btn', { onclick: function () { len = len === 'q' ? 'h' : len === 'h' ? 'e' : 'q'; lenBtn.textContent = len === 'q' ? '♩ quarter' : len === 'h' ? '𝅗𝅥 half' : '♪ eighth'; } }, '♩ quarter');
    var el = h('div.card.lesson', [MQ.say('saria', 'Tap keys to write. Fill 16 beats.'), staffHost, counter, piano.el, h('div.actions', [
      lenBtn,
      h('button.btn', { onclick: function () { notes.pop(); draw(); } }, '↶ Undo'),
      h('button.btn', { onclick: function () { if (notes.length) A.seq(T.events(T.parse(str())), { bpm: 100 }); } }, '🔊 Play'),
      h('button.btn.primary', { onclick: function () {
        if (beats() < 4) { MQ.toast('Write at least one bar.'); return; }
        var n = (MQ.P.songs || []).length + (MQ.archivedSongs ? MQ.archivedSongs().length : 0) + 1;
        MQ.P.songs.push({ id: MQ.uid('song'), title: 'My song ' + n, s: str(), at: new Date().toISOString() }); MQ.save();
        MQ.wallet.secret('composer'); MQ.audio.sfx('item');
        if (p.lessonId) { MQ.go('lessonDone', { id: p.lessonId, right: 1, total: 1, first: 1 }, { replace: true }); return; }
        MQ.toast('Saved in My songs!'); MQ.back();
      } }, '💾 Save'),
    ])]);
    draw();
    return { el: el, title: 'Write a song', bg: 'music_room', music: null, learning: true, cleanup: function () { off(); piano.destroy(); } };
  };
})();

/* 14-parent.js */
/* Music Quest — settings (gear), PIN pad, Parent corner (lesson code import, rewards, data). */
(function () {
  'use strict';
  var MQ = window.MQ, T = MQ.theory, L = MQ.lessons, h = MQ.h;
  var PA = (MQ.parent = {});
  function S() { return MQ.P.settings; }
  function hashPin(p) { var x = 0x811c9dc5, s = 'mqpin:' + p; for (var i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 0x01000193) >>> 0; } return x.toString(16); }
  /** PIN pad: first use sets the PIN. Resolves true when the right PIN is entered. */
  PA.askPin = function (title) {
    return new Promise(function (resolve) {
      var family = !!(MQ.sync && MQ.sync.pinIsSet());
      var setting = !family && !S().pin, first = null, val = '';
      var disp = h('div.pindisp', '○○○○');
      var msg = h('p.say', setting ? 'Grown-up: choose a 4-digit PIN.' : (title || 'Grown-ups only: enter the PIN.'));
      var pad = h('div.pinpad');
      var m;
      function draw() { disp.textContent = '●●●●'.slice(0, val.length) + '○○○○'.slice(val.length); }
      function key(d) {
        if (d === 'del') { val = val.slice(0, -1); draw(); return; }
        if (val.length >= 4) return; val += d; draw();
        if (val.length < 4) return;
        setTimeout(function () {
          if (setting) {
            if (!first) { first = val; val = ''; msg.textContent = 'Type it once more.'; draw(); return; }
            if (first === val) { S().pin = hashPin(val); MQ.save(); m.close(); resolve(true); return; }
            first = null; val = ''; msg.textContent = 'Those did not match. Choose a PIN.'; draw(); return;
          }
          if (family) {
            msg.textContent = 'Checking…';
            MQ.sync.checkPin(val).then(function (ok) { if (ok) { m.close(); resolve(true); } else { val = ''; msg.textContent = 'Not quite. Try again.'; draw(); } }, function () { val = ''; msg.textContent = 'Not quite. Try again.'; draw(); });
            return;
          }
          if (hashPin(val) === S().pin) { m.close(); resolve(true); } else { val = ''; msg.textContent = 'Not quite. Try again.'; draw(); }
        }, 120);
      }
      ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'x'].forEach(function (d) {
        if (d === 'x') pad.appendChild(h('button.pinkey', { onclick: function () { m.close(); resolve(false); } }, 'Cancel'));
        else pad.appendChild(h('button.pinkey', { onclick: function () { key(d); } }, d === 'del' ? '⌫' : d));
      });
      m = MQ.modal(h('div.center', [h('h2.title', '🔒 Grown-ups'), msg, disp, pad]), { onClose: function () {}, dismiss: false });
      draw();
    });
  };
  PA.hashPin = hashPin;

  // ---------- kid settings (≤4 controls each) ----------
  MQ.screens.settings = function () {
    var el = h('div.card.center', [h('h1.title', 'Settings'), h('div.menu', [
      (MQ.sync && MQ.sync.look()) ? h('p.say.lookline', (S().look === 'grove' ? '✨ Look: Starlit Grove' : '🌲 Look: Hyrule') + ', set in the Family Hub.') :
      h('button.btn.big', { onclick: function () { S().look = S().look === 'grove' ? 'hyrule' : 'grove'; MQ.save(); MQ.applyLook(); MQ.refresh(); } }, S().look === 'grove' ? '✨ Look: Starlit Grove' : '🌲 Look: Hyrule'),
      h('button.btn.big', { onclick: function () { MQ.go('settingsSound'); } }, '🔊 Sound and notes'),
      h('button.btn.big', { onclick: function () { MQ.go('settingsInst'); } }, '🎹 Piano, mic and recorder'),
      h('button.btn.big', { onclick: function () { PA.askPin().then(function (ok) { if (ok) MQ.go('parent'); }); } }, '🔒 Grown-ups'),
    ]), h('p.credit', MQ.CREDIT)]);
    return { el: el, title: 'Settings', bg: 'kakariko', music: 'village' };
  };
  MQ.screens.settingsSound = function () {
    var names = { letters: 'Letters (C D E)', solfa: 'Do re mi', none: 'No names' };
    var voices = { piano: 'Piano', harp: 'Harp', ocarina: 'Ocarina', bell: 'Bells' };
    var el = h('div.card.center', [h('h1.title', 'Sound and notes'), h('div.menu', [
      h('button.btn.big', { onclick: function () { S().music = !S().music; MQ.save(); MQ.audio.bgm(S().music ? 'village' : null); MQ.refresh(); } }, S().music ? '🎵 Music: on' : '🎵 Music: off'),
      h('button.btn.big', { onclick: function () { S().sfx = !S().sfx; MQ.save(); MQ.refresh(); } }, S().sfx ? '🔔 Sound effects: on' : '🔔 Sound effects: off'),
      h('button.btn.big', { onclick: function () { var k = Object.keys(names); S().names = k[(k.indexOf(S().names) + 1) % k.length]; MQ.save(); MQ.refresh(); } }, '🔤 Key names: ' + names[S().names || 'letters']),
      h('button.btn.big', { onclick: function () { var k = Object.keys(voices); S().voice = k[(k.indexOf(S().voice || 'piano') + 1) % k.length]; MQ.save(); MQ.audio.note(67, { dur: 0.5 }); MQ.refresh(); } }, '🎹 App sound: ' + voices[S().voice || 'piano']),
    ])]);
    return { el: el, title: 'Settings', bg: 'kakariko', music: 'village' };
  };
  MQ.screens.settingsInst = function () {
    var midiTxt = MQ.midi.status === 'on' ? (MQ.midi.inputs.length ? '✅ ' + MQ.midi.inputs[0] : 'MIDI on: plug in your piano') : MQ.midi.supported() ? '🎹 Connect a USB piano' : 'USB piano needs Chrome';
    var lvl = h('span.miclvl');
    var micBtn = h('button.btn.big', { onclick: function () { if (MQ.mic.on) { MQ.mic.stop(); MQ.refresh(); return; } MQ.mic.start().then(function (ok) { MQ.P.settings.mic = ok; MQ.save(); MQ.toast(ok ? 'Mic on. Play a note!' : 'The mic is blocked or missing.'); MQ.refresh(); }); } }, MQ.mic.on ? '🎤 Mic on (tap to stop)' : '🎤 Test the microphone');
    var heard = h('p.say', MQ.mic.on ? 'Play one note…' : 'The mic listens to your recorder or piano.');
    var off1 = MQ.on('micpitch', function (pp) { heard.textContent = 'I hear ' + T.name(pp.midi) + (Math.abs(pp.cents) > 15 ? (pp.cents > 0 ? ' (a bit high)' : ' (a bit low)') : '') + '.'; });
    var off2 = MQ.on('miclevel', function (v) { lvl.style.width = Math.min(100, v * 400) + '%'; });
    var el = h('div.card.center', [h('h1.title', 'Piano, mic and recorder'), heard, h('div.micbar', lvl), h('div.menu', [
      h('button.btn.big', { onclick: function () { MQ.midi.init().then(function (ok) { MQ.toast(ok ? 'MIDI is on.' : 'MIDI is not available here.'); MQ.refresh(); }); } }, midiTxt),
      micBtn,
      h('button.btn.big', { onclick: function () { S().recorderChart = S().recorderChart === 'german' ? 'baroque' : 'german'; MQ.save(); MQ.refresh(); } }, '🪈 Recorder chart: ' + (S().recorderChart === 'german' ? 'German' : 'Baroque (school)')),
    ])]);
    return { el: el, title: 'Settings', bg: 'kakariko', music: null, cleanup: function () { off1(); off2(); } };
  };

  // ---------- Parent corner (grown-up screen; not a kid screen) ----------
  MQ.screens.parent = function (p) {
    var tab = p.tab || 'lessons';
    var tabs = h('div.tabs', [['lessons', 'My Lessons data'], ['rewards', 'Rewards'], ['sync', 'Family sync'], ['data', 'Progress & privacy']].map(function (t) { return h('button.tab' + (tab === t[0] ? '.on' : ''), { onclick: function () { MQ.go('parent', { tab: t[0] }, { replace: true }); } }, t[1]); }));
    var body = h('div.parentbody');
    var head = h('div.parenthead', [h('h1.title', 'Parent corner')]);
    var el = h('div.card.parent', [head, tabs, body]);
    var mounts = [];
    if (MQ.sync) { mounts.push(MQ.sync.mountStatus(head)); var pb = h('div.practicebox'); head.appendChild(pb); mounts.push(MQ.sync.mountPracticeBanner(pb)); }
    var kid = !!(MQ.sync && MQ.sync.isKid());
    if (tab === 'lessons') lessonsTab(body, kid);
    else if (tab === 'rewards') {
      if (kid) body.appendChild(h('p.hubline', MQ.sync.HUB_LINE + ' Approving a ticket with the PIN still works here.'));
      else { var mount = h('div'); body.appendChild(mount); var r = MQ.wallet.mountParent(mount); if (!r) body.appendChild(h('p', 'The family rewards module is not loaded.')); mounts.push(r); }
    }
    else if (tab === 'sync') syncTab(body, mounts);
    else dataTab(body);
    return { el: el, title: 'Parent corner', bg: 'kakariko', music: null, parent: true, cleanup: function () { mounts.forEach(function (m) { try { if (m && m.destroy) m.destroy(); } catch (e) {} }); } };
  };
  function syncTab(body, mounts) {
    var S2 = MQ.sync;
    if (!S2 || !S2.FS()) { body.appendChild(h('p', 'Family sync is not available in this copy.')); return; }
    body.appendChild(h('p', S2.connected() ? (S2.isKid() ? 'This laptop shares his Music Quest progress with the family. Lesson data, the PIN, rewards and the look come from the Family Hub.' : 'This is a grown-up device. Music Quest here is a practice copy: his progress is not changed from this laptop.') : 'Optional: connect this laptop to the Family Hub so lesson data, the PIN and rewards are set once on the grown-up\'s laptop. Nothing is shared until you connect.'));
    var box = h('div.syncbox'); body.appendChild(box);
    mounts.push(S2.mountConnect(box));
    body.appendChild(h('p.small', 'Recordings never leave this laptop. When not connected, Music Quest makes no network calls.'));
  }
  function lessonsTab(body, kid) {
    var cur = L.load();
    if (kid) {
      body.appendChild(h('p.hubline', MQ.sync.HUB_LINE));
      body.appendChild(h('p', cur ? 'Lesson data from the Family Hub: ' + cur.pieces.length + ' pieces.' : 'No lesson data from the Family Hub yet: the app shows generic sample pieces.'));
      piecesList(body);
      return;
    }
    body.appendChild(h('p', cur ? 'Lesson data loaded (' + cur.pieces.length + ' pieces' + (cur.importedAt ? ', imported ' + cur.importedAt.slice(0, 10) : '') + '). ' + (MQ.sync && MQ.sync.isGrownup() ? 'It goes to your Family Hub, so his laptop gets it too.' : 'It stays on this device only.') : 'No lesson data yet: the app shows generic sample pieces. Paste the lesson code you received, then Import.'));
    var ta = h('textarea.code', { rows: 5, placeholder: 'Paste the lesson code (starts with MQ1:) or JSON', spellcheck: 'false' });
    var out = h('div.importout');
    body.appendChild(ta);
    body.appendChild(h('div.row', [
      h('button.btn.primary', { onclick: function () { doImport('replace'); } }, 'Import (replace)'),
      h('button.btn', { onclick: function () { doImport('merge'); } }, 'Import (merge by id)'),
      h('button.btn', { onclick: function () { var d = L.load(); if (!d) { out.textContent = 'Nothing to export yet.'; return; } ta.value = L.encode(d); ta.select(); out.textContent = 'Export code shown above (copy it to move to another device).'; } }, 'Export code'),
      h('button.btn', { onclick: function () { if (confirm('Remove the lesson data from this device?')) { L.clear(); MQ.refresh(); } } }, 'Remove data'),
    ]));
    body.appendChild(out);
    function doImport(mode) {
      try {
        var res = L.importCode(ta.value, mode);
        out.innerHTML = '';
        out.appendChild(h('p.ok', '✅ Imported ' + res.data.pieces.length + ' pieces, ' + res.data.technique.length + ' technique items.' + (res.data.lessonDay != null ? ' Lesson day: ' + L.DAYS[res.data.lessonDay] + (res.data.lessonTime ? ' ' + res.data.lessonTime : '') + '.' : '')));
        res.warnings.forEach(function (w) { out.appendChild(h('p.warn', '⚠ ' + w)); });
        ta.value = '';
        MQ.lastImport = res;
      } catch (e) { out.innerHTML = ''; out.appendChild(h('p.warn', '⚠ ' + e.message)); }
    }
    piecesList(body);
    body.appendChild(h('div.row', [h('button.btn', { onclick: function () { MQ.go('lessonEditor', {}); } }, '✏️ Edit lessons by hand')]));
    body.appendChild(h('p.small', 'Format: music-quest/lessons@1 (pieces[].title required). Lesson codes are never sent anywhere' + (MQ.sync && MQ.sync.isGrownup() ? ' except to your own Family Hub.' : '.')));
  }
  function piecesList(body) {
    var d = L.data();
    var list = h('div.plist', [h('h3', L.isSample() ? 'Sample pieces (generic)' : 'Pieces')].concat(d.pieces.map(function (pc) {
      var q = L.buildQuest(pc, d, { state: MQ.pstate(pc.id) });
      return h('div.pitem', [h('b', pc.title), h('span', ' · ' + T.key(pc.key).label + ' · ' + pc.timeSignature + ' · ♩=' + pc.targetTempo + ' · ' + pc.status + (pc.memorize ? ' · memorize' : '')), h('div.small', 'Today: ' + q.steps.map(function (s) { return s.title; }).join(' → ') + (q.steps[1] && q.steps[1].data.skill ? ' (drill: ' + q.steps[1].data.skill + ')' : ''))]);
    })));
    body.appendChild(list);
    if (d.technique && d.technique.length) body.appendChild(h('div.plist', [h('h3', 'Technique')].concat(d.technique.map(function (t) { return h('div.pitem', t.name + (t.key ? ' · ' + T.key(t.key).label : '') + (t.targetTempo ? ' · ♩=' + t.targetTempo : '') + (t.notes ? ' · ' + t.notes : '')); }))));
  }
  // ---------- hand editor (grown-up screen) ----------
  MQ.screens.lessonEditor = function (p) {
    if (MQ.sync && MQ.sync.isKid()) return { el: h('div.card.parent', [h('h1.title', 'Edit lessons'), h('p.hubline', MQ.sync.HUB_LINE)]), title: 'Parent corner', bg: 'kakariko', music: null, parent: true };
    var d = JSON.parse(JSON.stringify(L.load() || { schema: 'music-quest/lessons@1', pieces: [] }));
    var body = h('div.parentbody');
    function field(label, value, onChange, type) { var inp = h('input.code', { type: type || 'text', value: value == null ? '' : String(value) }); inp.addEventListener('change', function () { onChange(inp.value); }); return h('label.efield', [h('span', label), inp]); }
    function sel(label, value, opts, onChange) { var s = h('select.code', opts.map(function (o) { return h('option', { value: o, selected: o === value }, o); })); s.addEventListener('change', function () { onChange(s.value); }); return h('label.efield', [h('span', label), s]); }
    body.appendChild(h('h3', 'Lesson basics'));
    body.appendChild(sel('Lesson day', d.lessonDay == null ? '' : L.DAYS[d.lessonDay], [''].concat(L.DAYS), function (v) { d.lessonDay = v ? L.DAYS.indexOf(v) : null; }));
    body.appendChild(field('Lesson time (HH:MM)', d.lessonTime, function (v) { d.lessonTime = v; }));
    body.appendChild(field('Recital date (YYYY-MM-DD)', d.recital && d.recital.date, function (v) { d.recital = v ? { date: v, title: (d.recital && d.recital.title) || 'Recital', pieceIds: [] } : null; }));
    body.appendChild(field('Weekly goals (separate with ;)', (d.weeklyGoals || []).join('; '), function (v) { d.weeklyGoals = v.split(';').map(function (x) { return x.trim(); }).filter(Boolean); }));
    body.appendChild(field('Teacher notes', d.teacherNotes, function (v) { d.teacherNotes = v; }));
    (d.pieces || []).forEach(function (pc, i) {
      body.appendChild(h('h3', 'Piece ' + (i + 1)));
      body.appendChild(field('Title', pc.title, function (v) { pc.title = v; }));
      body.appendChild(field('Book / page', [pc.book || '', pc.page || ''].join(' / ').replace(/^ \/ $/, ''), function (v) { var a = v.split('/'); pc.book = (a[0] || '').trim(); pc.page = (a[1] || '').trim(); }));
      body.appendChild(field('Key (e.g. G major, A minor, Db major)', pc.key, function (v) { pc.key = v; }));
      body.appendChild(sel('Time signature', pc.timeSignature || '4/4', ['2/4', '3/4', '4/4', '6/8'], function (v) { pc.timeSignature = v; }));
      body.appendChild(field('Target tempo (BPM)', pc.targetTempo, function (v) { pc.targetTempo = +v || null; }, 'number'));
      body.appendChild(field('Measures', pc.measuresUnknown ? '' : pc.measures, function (v) { pc.measures = +v || null; pc.chunks = null; pc.measuresUnknown = !(+v); }, 'number'));
      body.appendChild(field('Skills (comma list)', (pc.skills || []).join(', '), function (v) { pc.skills = v.split(',').map(function (x) { return x.trim(); }).filter(Boolean); }));
      body.appendChild(field('Teacher notes', pc.teacherNotes, function (v) { pc.teacherNotes = v; }));
      body.appendChild(field('Due date (YYYY-MM-DD)', pc.dueDate, function (v) { pc.dueDate = v || null; }));
      body.appendChild(sel('Status', pc.status || 'learning', ['new', 'learning', 'polishing', 'ready'], function (v) { pc.status = v; }));
      body.appendChild(h('label.efield', [h('span', 'Memorize'), (function () { var c = h('input', { type: 'checkbox' }); c.checked = !!pc.memorize; c.addEventListener('change', function () { pc.memorize = c.checked; }); return c; })()]));
      body.appendChild(h('div.row', [h('button.btn', { onclick: function () { d.pieces.splice(i, 1); L.save(d); MQ.refresh(); } }, 'Remove this piece')]));
    });
    var out = h('div.importout');
    body.appendChild(h('div.row', [
      h('button.btn', { onclick: function () { d.pieces = d.pieces || []; d.pieces.push({ id: 'p' + Date.now().toString(36), title: 'New piece', key: 'C major', timeSignature: '4/4', targetTempo: 90, skills: [], status: 'new' }); L.save(L.normalize(d).data); MQ.refresh(); } }, '+ Add a piece'),
      h('button.btn.primary', { onclick: function () { try { (d.pieces || []).forEach(function (pc) { if (pc.chunks === null) delete pc.chunks; }); var res = L.normalize(d); L.save(res.data); out.innerHTML = ''; out.appendChild(h('p.ok', '✅ Saved on this device.')); res.warnings.forEach(function (w) { out.appendChild(h('p.warn', '⚠ ' + w)); }); } catch (e) { out.innerHTML = ''; out.appendChild(h('p.warn', '⚠ ' + e.message)); } } }, 'Save'),
    ]));
    body.appendChild(out);
    var el = h('div.card.parent', [h('h1.title', 'Edit lessons'), body]);
    return { el: el, title: 'Parent corner', bg: 'kakariko', music: null, parent: true };
  };
  function dataTab(body) {
    var P = MQ.P;
    var mins = 0; try { var tt = MQ.store.get('familyApps.walletTime.v1', null); if (tt && tt.days) Object.keys(tt.days).forEach(function (k) { mins += (tt.days[k].music || 0) / 60000; }); } catch (e) {}
    body.appendChild(h('div.plist', [h('h3', 'Progress'),
      h('div.pitem', 'Nickname: ' + (P.nickname || '(none)')),
      h('div.pitem', 'Path lessons done: ' + Object.keys(P.path.lessons).filter(function (k) { return P.path.lessons[k].done; }).length + ' · bosses: ' + P.stats.bosses),
      h('div.pitem', 'Recorder belts: ' + (MQ.recorder.earnedBelts().map(function (b) { return b.name; }).join(', ') || 'none yet')),
      h('div.pitem', 'Practice days: ' + Object.keys(P.practice.days).length + ' · active music minutes (all time): ' + Math.round(mins)),
      h('div.pitem', MQ.word('skulltulas') + ': ' + MQ.wallet.foundCount() + ' of 18')]));
    body.appendChild(h('div.row', [
      h('button.btn', { onclick: function () { var nn = prompt('New nickname (no real names):', P.nickname || ''); if (nn != null) { P.nickname = nn.slice(0, 16); MQ.save(); MQ.refresh(); } } }, 'Change nickname'),
      (MQ.sync && MQ.sync.pinIsSet()) ? h('span.hubline', 'The PIN is set in the Family Hub.') : h('button.btn', { onclick: function () { S().pin = null; MQ.save(); PA.askPin().then(function () { MQ.refresh(); }); } }, 'Change PIN'),
      h('button.btn', { onclick: function () { if (confirm((MQ.sync && MQ.sync.isKid()) ? 'Erase Music Quest progress? This laptop is connected, so his synced Music Quest progress is erased too. (The shared wallet stays.)' : 'Erase Music Quest progress on this device? (Shared wallet stays.)')) { var pin = S().pin; MQ.resetProgress(); MQ.P.settings.pin = pin; MQ.save(); MQ.home(); } } }, 'Reset Music Quest progress'),
    ]));
    body.appendChild(h('p.small', 'Privacy: everything stays in this browser (progress, lesson data, recordings). Nothing is uploaded. The microphone is used only while a mic step is open.'));
    body.appendChild(h('p.small', MQ.CREDIT));
    body.appendChild(h('p.small', 'Songs: public-domain folk and classical melodies plus original tunes. Version ' + MQ.version + '.'));
  }
})();

/* 15-screens.js */
/* Music Quest — main screens: welcome, home, path map, placement choice, treasure (wallet), market. */
(function () {
  'use strict';
  var MQ = window.MQ, C = MQ.curr, L = MQ.lessons, h = MQ.h;
  MQ.CREDIT = 'Fan art inspired by The Legend of Zelda: Ocarina of Time. Not affiliated with or endorsed by Nintendo.';

  MQ.screens.welcome = function () {
    var inp = h('input.nick', { type: 'text', maxlength: '16', placeholder: 'Your hero nickname', autocomplete: 'off', 'aria-label': 'Nickname' });
    var go = h('button.btn.primary.big', { onclick: start }, '▶ Begin');
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') start(); });
    function start() { MQ.P.nickname = (inp.value || '').trim().slice(0, 16) || 'Hero'; MQ.save(); MQ.audio.unlock(); MQ.audio.sfx('select'); MQ.home(); }
    var el = h('div.card.center.welcome', [h('h1.display', 'Music Quest'), MQ.say('navi', 'Ready to learn music? Type a nickname.'), inp, h('div.actions', [go]), h('p.credit', MQ.CREDIT)]);
    return { el: el, title: 'Music Quest', bg: 'kokiri', music: 'forest' };
  };

  /** what Continue does now: today's practice quest (when real lesson data exists) or the next path step */
  MQ.continueTarget = function () {
    var data = L.load();
    if (data) { var pc = L.duePiece(data, MQ.P); if (pc && !L.questDoneToday(MQ.P)) return { kind: 'quest', label: 'Today\'s practice: ' + pc.title, piece: pc }; }
    var anyDone = Object.keys(MQ.P.path.lessons).length > 0;
    if (!MQ.P.path.placement && !anyDone) return { kind: 'placementAsk', label: 'Start your music path' };
    var nx = C.next();
    if (nx.type === 'lesson') return { kind: 'lesson', label: 'Level ' + nx.level.id + ': ' + nx.lesson.title, next: nx };
    if (nx.type === 'boss') return { kind: 'boss', label: 'Boss: ' + MQ.bossName(nx.level.boss), next: nx };
    return { kind: 'path', label: 'Review your path' };
  };
  MQ.doContinue = function () {
    var t = MQ.continueTarget();
    if (t.kind === 'quest') MQ.go('quest', { pieceId: t.piece.id });
    else if (t.kind === 'placementAsk') MQ.go('placementAsk');
    else if (t.kind === 'lesson') MQ.go('lessonIntro', { id: t.next.lesson.id });
    else if (t.kind === 'boss') MQ.go('bossIntro', { level: t.next.level.id });
    else MQ.go('path');
  };

  MQ.screens.home = function () {
    if (!MQ.P.nickname) return MQ.screens.welcome();
    var t = MQ.continueTarget();
    var navi = h('img.home-navi', { src: MQ.art.portrait('navi'), alt: '' });
    var taps = 0; navi.addEventListener('click', function () { taps++; navi.classList.add('wiggle'); setTimeout(function () { navi.classList.remove('wiggle'); }, 400); if (taps >= 3) MQ.wallet.secret('tap_navi'); });
    var buddy = MQ.wallet.buddy ? h('img.home-buddy', { src: MQ.art.byKitId(MQ.wallet.buddy) || '', alt: '' }) : null;
    var el = h('div.home', [
      h('div.home-hello', [navi, h('div', [h('h1.display.small', 'Music Quest'), h('p.say', 'Hi, ' + MQ.P.nickname + (MQ.wallet.title ? ', ' + MQ.wallet.title : '') + '! What shall we play?')]), buddy]),
      h('div.home-grid', [
        h('button.tile.primary', { onclick: function () { MQ.audio.sfx('select'); MQ.doContinue(); } }, [h('span.ticon', '▶'), h('span.tlabel', 'Continue'), h('span.tsub', t.label)]),
        h('button.tile', { onclick: function () { MQ.audio.sfx('select'); MQ.go('myLessons'); } }, [h('span.ticon', '🎹'), h('span.tlabel', 'My Piano Lessons')]),
        h('button.tile', { onclick: function () { MQ.audio.sfx('select'); MQ.go('recorder'); } }, [h('span.ticon', '🪈'), h('span.tlabel', 'Recorder Belts')]),
        h('button.tile', { onclick: function () { MQ.audio.sfx('select'); MQ.go('free'); } }, [h('span.ticon', '🎶'), h('span.tlabel', 'Free practice')]),
      ]),
    ]);
    return { el: el, title: 'Music Quest', bg: 'home', music: MQ.wallet.homeTrack || 'forest', learning: false };
  };

  MQ.screens.placementAsk = function () {
    var el = h('div.card.center', [h('h1.title', 'Where should we start?'), MQ.say('kaepora', 'Already play piano? Check your level!'), h('div.actions.col', [
      h('button.btn.primary.big', { onclick: function () { MQ.go('placement', {}, { replace: true }); } }, '🦉 Check my level'),
      h('button.btn.big', { onclick: function () { MQ.P.path.placement = { at: new Date().toISOString(), skipped: true }; MQ.save(); MQ.continueNext(); } }, '🌱 Start at the beginning'),
    ])]);
    return { el: el, title: 'Music path', bg: 'temple_of_time', music: 'field' };
  };

  // ---------- path: one level at a time ----------
  MQ.screens.path = function (p) {
    var nx = C.next();
    var here = nx.level ? nx.level.id : C.LEVELS.length - 1;
    var li = MQ.clamp(p.level != null ? p.level : here, 0, C.LEVELS.length - 1);
    var lv = C.LEVELS[li], done = C.levelDone(lv), isHere = li === here && nx.type !== 'review';
    var stones = h('div.stones', lv.lessons.map(function (l, i) { var d = C.done(l.id); var cur = isHere && nx.type === 'lesson' && nx.lesson.id === l.id; return h('span.stone' + (d ? '.done' : cur ? '.here' : ''), { title: l.title }, d ? '✓' : String(i + 1)); }).concat([h('span.stone.bossstone' + (done ? '.done' : isHere && nx.type === 'boss' ? '.here' : ''), '⚔')]));
    var main;
    if (isHere && nx.type === 'lesson') main = h('button.btn.primary.big', { onclick: function () { MQ.go('lessonIntro', { id: nx.lesson.id }); } }, '▶ ' + nx.lesson.title);
    else if (isHere && nx.type === 'boss') main = h('button.btn.primary.big', { onclick: function () { MQ.go('bossIntro', { level: lv.id }); } }, '⚔ ' + MQ.bossName(lv.boss));
    else if (done) main = h('button.btn.primary.big', { onclick: function () { MQ.go('review', { level: lv.id }); } }, '↻ Review drills');
    else main = h('button.btn.primary.big', { onclick: function () { MQ.go('bossIntro', { level: lv.id }); } }, '⚔ Test out');
    var el = h('div.card.center.pathcard', [
      h('div.chip', (isHere ? '📍 You are here · ' : '') + 'Level ' + lv.id + ' of ' + (C.LEVELS.length - 1)),
      h('h1.title', lv.name),
      h('p.say', lv.youAre),
      stones,
      h('p.ican', '🎯 ' + ((isHere && nx.type === 'lesson') ? nx.lesson.ican : done ? 'Level done: ' + lv.lessons[lv.lessons.length - 1].ican : lv.lessons[0].ican)),
      h('img.bossthumb', { src: MQ.art.boss(lv.boss, done ? 'defeated' : 'battle'), alt: '' }),
      h('div.actions.nav', [
        h('button.btn.arrow', { 'aria-label': 'Previous level', disabled: li === 0, onclick: function () { MQ.go('path', { level: li - 1 }, { replace: true }); } }, '◀'),
        main,
        h('button.btn.arrow', { 'aria-label': 'Next level', disabled: li === C.LEVELS.length - 1, onclick: function () { MQ.go('path', { level: li + 1 }, { replace: true }); } }, '▶'),
      ]),
    ]);
    return { el: el, title: 'Music path', bg: lv.place, music: 'field' };
  };
  // review drills for a finished level (always available)
  MQ.screens.review = function (p) {
    var lv = C.LEVELS[p.level];
    var host = h('div.lessonhost');
    var el = h('div.card.lesson', [h('div.chip', 'Review · ' + lv.name), host]);
    var alive = true;
    (async function () {
      var specs = []; lv.lessons.forEach(function (l) { if (l.youdo) specs.push(l.youdo); });
      for (var i = 0; i < 6 && alive; i++) { var sp = MQ.pick(specs); var g = sp.mix ? MQ.pick(sp.mix) : sp.gen; await MQ.runItem(host, C.make({ gen: g, d: Math.max(1, sp.d || 0), o: sp.o }), { mentor: lv.mentor, lessonId: 'review' + lv.id }); }
      if (!alive) return;
      MQ.wallet.finish('Review: ' + lv.name);
      host.innerHTML = ''; host.appendChild(MQ.say(lv.mentor, 'Review done! Your skills stay sharp.'));
      host.appendChild(h('div.reward', [h('span.rw', '+2 ♪ Song shards'), h('span.rw', '+10 rupees')]));
      host.appendChild(h('div.actions', [h('button.btn.primary.big', { onclick: function () { MQ.back(); } }, 'Done ✓')]));
    })().catch(MQ.logError);
    return { el: el, title: lv.name, bg: lv.place, music: null, learning: true, cleanup: function () { alive = false; } };
  };

  // ---------- treasure (Family Wallet) + market ----------
  MQ.screens.treasure = function () {
    var mount = h('div.fwmount');
    var el = h('div.card.wide.fwcard', [mount]);
    var r = null;
    setTimeout(function () { try { r = MQ.wallet.mountWallet(mount); } catch (e) { MQ.logError(e); } if (!r) mount.appendChild(h('p.say', 'Treasure wallet is not loaded.')); }, 0);
    return { el: el, title: 'Treasure', bg: 'kakariko', music: 'village', cls: 'module', cleanup: function () { if (r && r.destroy) r.destroy(); } };
  };
  MQ.screens.market = function () {
    var mount = h('div.fwmount');
    var el = h('div.card.wide.fwcard', [mount]);
    var r = null;
    setTimeout(function () { try { r = MQ.wallet.mountMarket(mount); } catch (e) { MQ.logError(e); } }, 0);
    return { el: el, title: MQ.word('market'), bg: 'kakariko', music: 'village', cls: 'module', cleanup: function () { if (r && r.destroy) r.destroy(); } };
  };

  MQ.celebrateSecret = function (s) {
    var m = MQ.modal(h('div.center', [h('div.skull', '🕷️'), h('h2.title', MQ.word('skulltula') + '!'), h('p.say', s.name + '. +1 Song shard.'), h('button.btn.primary.big', { onclick: function () { m.close(); } }, 'Nice!')]));
    setTimeout(function () { try { m.close(); } catch (e) {} }, 3500);
  };
})();

/* 16-trails.js */
/* Music Quest — New instruments trail: 12-hole ocarina (alto C) and ukulele chords. Short, step by step. */
(function () {
  'use strict';
  var MQ = window.MQ, T = MQ.theory, A = MQ.audio, D = MQ.dsp, h = MQ.h;
  var TR = (MQ.trails = {});
  // 12-hole alto C ocarina. Holes: LP LR LM LI | RI RM RR RP, sub-holes LS RS, thumbs LT RT. 'x' = covered.
  var HOLES = ['LP', 'LR', 'LM', 'LI', 'RI', 'RM', 'RR', 'RP', 'LS', 'RS', 'LT', 'RT'];
  var MAIN = 'xxxxxxxx', SUBS_OPEN = 'oo', THUMBS = 'xx';
  function oc(main, subs, thumbs) { return main + (subs || SUBS_OPEN) + (thumbs || THUMBS); }
  TR.OCARINA = {
    C5: oc('xxxxxxxx'), D5: oc('xxxxxxxo'), E5: oc('xxxxxxoo'), F5: oc('xxxxxooo'), G5: oc('xxxxoooo'),
    A5: oc('xoxxoooo'), B5: oc('xooxoooo'), C6: oc('xoooooooo'.slice(0, 8)), D6: oc('xooooooo', 'oo', 'ox'), E6: oc('xooooooo', 'oo', 'oo'),
  };
  TR.ocarinaSvg = function (note, o) {
    o = o || {};
    var f = TR.OCARINA[note] || TR.OCARINA.C5;
    var xs = [70, 112, 150, 186, 262, 298, 336, 378];
    var parts = ['<ellipse cx="225" cy="95" rx="210" ry="78" fill="#7a9cc6" stroke="#2e4a6e" stroke-width="4"/>', '<rect x="0" y="80" width="40" height="30" rx="8" fill="#5f80aa" stroke="#2e4a6e" stroke-width="3"/>'];
    var labels = ['L pinky', 'L ring', 'L middle', 'L index', 'R index', 'R middle', 'R ring', 'R pinky'];
    for (var i = 0; i < 8; i++) { var y = i < 4 ? 70 + (i === 0 ? 14 : 0) : 70 + (i === 7 ? 14 : 0); var r = (i === 0 || i === 7) ? 10 : 15; parts.push('<circle cx="' + xs[i] + '" cy="' + y + '" r="' + r + '" fill="' + (f[i] === 'x' ? '#1b1a17' : '#fffdf6') + '" stroke="#1b1a17" stroke-width="3"/>'); }
    parts.push('<circle cx="150" cy="122" r="7" fill="' + (f[8] === 'x' ? '#1b1a17' : '#fffdf6') + '" stroke="#1b1a17" stroke-width="2.5"/>', '<circle cx="298" cy="122" r="7" fill="' + (f[9] === 'x' ? '#1b1a17' : '#fffdf6') + '" stroke="#1b1a17" stroke-width="2.5"/>');
    parts.push('<text x="120" y="215" font-size="20" text-anchor="middle" font-family="Nunito,sans-serif" font-weight="800" fill="#3a352c">L thumb</text><circle cx="120" cy="185" r="13" fill="' + (f[10] === 'x' ? '#1b1a17' : '#fffdf6') + '" stroke="#1b1a17" stroke-width="3"/>');
    parts.push('<text x="330" y="215" font-size="20" text-anchor="middle" font-family="Nunito,sans-serif" font-weight="800" fill="#3a352c">R thumb</text><circle cx="330" cy="185" r="13" fill="' + (f[11] === 'x' ? '#1b1a17' : '#fffdf6') + '" stroke="#1b1a17" stroke-width="3"/>');
    parts.push('<text x="225" y="245" font-size="24" text-anchor="middle" font-family="Nunito,sans-serif" font-weight="800" fill="#1b1a17">' + T.letterOf(note) + (note === 'C6' || note === 'D6' || note === 'E6' ? ' (high)' : '') + '</text>');
    return '<svg viewBox="0 0 450 255" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="ocarina fingering ' + note + '" style="max-height:' + (o.maxH || 220) + 'px">' + parts.join('') + '</svg>';
  };
  // ukulele (G C E A tuning, G string high). frets per string G C E A
  TR.UKE = { C: [0, 0, 0, 3], Am: [2, 0, 0, 0], F: [2, 0, 1, 0], G7: [0, 2, 1, 2] };
  var OPEN = [67, 60, 64, 69];
  TR.ukeNotes = function (ch) { return TR.UKE[ch].map(function (f, i) { return OPEN[i] + f; }); };
  TR.ukeSvg = function (ch, o) {
    o = o || {};
    var fr = TR.UKE[ch], parts = [];
    parts.push('<rect x="40" y="30" width="180" height="230" rx="6" fill="#f3e3c3" stroke="#8a5a33" stroke-width="3"/><rect x="40" y="26" width="180" height="10" fill="#3e2716"/>');
    for (var s = 0; s < 4; s++) parts.push('<line x1="' + (60 + s * 47) + '" y1="30" x2="' + (60 + s * 47) + '" y2="260" stroke="#5c6470" stroke-width="3"/>');
    for (var f = 1; f <= 4; f++) parts.push('<line x1="40" y1="' + (30 + f * 57) + '" x2="220" y2="' + (30 + f * 57) + '" stroke="#8a5a33" stroke-width="3"/>');
    fr.forEach(function (n, s) {
      var x = 60 + s * 47;
      if (n === 0) parts.push('<circle cx="' + x + '" cy="14" r="9" fill="none" stroke="#1b1a17" stroke-width="3"/>');
      else parts.push('<circle cx="' + x + '" cy="' + (30 + n * 57 - 28) + '" r="16" fill="#2e6fb5"/>');
    });
    ['G', 'C', 'E', 'A'].forEach(function (l, s) { parts.push('<text x="' + (60 + s * 47) + '" y="290" font-size="22" text-anchor="middle" font-family="Nunito,sans-serif" font-weight="800" fill="#3a352c">' + l + '</text>'); });
    parts.push('<text x="130" y="325" font-size="30" text-anchor="middle" font-family="Nunito,sans-serif" font-weight="800">' + ch + '</text>');
    return '<svg viewBox="0 0 260 335" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="ukulele chord ' + ch + '" style="max-height:' + (o.maxH || 240) + 'px">' + parts.join('') + '</svg>';
  };
  TR.LIST = {
    ocarina: { title: 'Ocarina (12-hole)', mentor: 'navi', bg: 'lost_woods', steps: [
      { say: 'Cover every main hole for C.', note: 'C5' }, { say: 'Lift your right pinky for D.', note: 'D5' }, { say: 'Lift right ring too for E.', note: 'E5' },
      { say: 'Lift right middle too for F.', note: 'F5' }, { say: 'Right hand up: that is G.', note: 'G5' }, { say: 'Lift your left ring for A.', note: 'A5' },
      { say: 'Lift left middle too for B.', note: 'B5' }, { say: 'Lift left index too for high C.', note: 'C6' },
      { say: 'Play Hot Cross Buns: E D C.', song: 'E5:q D5:q C5:h | E5:q D5:q C5:h | C5:e C5:e C5:e C5:e D5:e D5:e D5:e D5:e | E5:q D5:q C5:h' },
    ] },
    ukulele: { title: 'Ukulele chords', mentor: 'malon', bg: 'lon_lon_ranch', steps: [
      { say: 'C chord: one finger on the A string.', chord: 'C' }, { say: 'A minor: one finger on the G string.', chord: 'Am' },
      { say: 'F chord: two fingers.', chord: 'F' }, { say: 'G7 chord: three fingers in a triangle.', chord: 'G7' },
      { say: 'Strum along: C, Am, F, G7.', prog: ['C', 'Am', 'F', 'G7'] },
    ] },
  };
  function strum(ch, when) { var t = when == null ? A.now() + 0.05 : when; TR.ukeNotes(ch).forEach(function (m, i) { A.note(m, { when: t + i * 0.03, dur: 0.9, inst: 'harp', vel: 0.7 }); }); }
  TR.strum = strum;

  MQ.screens.trail = function (p) {
    var tr = TR.LIST[p.inst], k = p.step || 0, s = tr.steps[k];
    if (!s) { MQ.wallet.finish(tr.title + ' trail'); MQ.toast('Trail complete! +2 Song shards'); setTimeout(function () { MQ.go('songs', {}, { replace: true }); }, 0); return { el: h('div') }; }
    var vis = h('div.svgwrap.visual');
    var met = null, offs = [];
    if (s.note) vis.innerHTML = TR.ocarinaSvg(s.note);
    else if (s.chord) vis.innerHTML = TR.ukeSvg(s.chord);
    else if (s.prog) vis.appendChild(h('div.charts', s.prog.map(function (c) { return MQ.svg(TR.ukeSvg(c, { maxH: 170 }), 'chart'); })));
    else if (s.song) vis.innerHTML = MQ.notation.staff({ clef: 'treble', notes: s.song, maxH: 170 });
    function listen() {
      if (s.note) A.note(T.midi(s.note), { inst: 'ocarina', dur: 0.9 });
      else if (s.chord) strum(s.chord);
      else if (s.prog) { var t0 = A.now() + 0.1; s.prog.forEach(function (c, i) { for (var b = 0; b < 2; b++) strum(c, t0 + (i * 2 + b) * 0.75); }); }
      else if (s.song) A.seq(T.events(T.parse(s.song)), { bpm: 96, inst: 'ocarina' });
    }
    function next() { MQ.audio.sfx('correct'); MQ.go('trail', { inst: p.inst, step: k + 1 }, { replace: true }); }
    // ocarina notes: the mic can check single notes (an alto C ocarina sounds as written)
    if (s.note && MQ.mic.on) offs.push(MQ.input.on(function (ev) { if (ev.type === 'micnote' && D.matches(ev.freq, T.midi(s.note), { octaveOk: true }).ok) next(); }));
    var el = h('div.card.lesson.center', [h('div.chip', tr.title + ' · ' + (k + 1) + ' of ' + tr.steps.length), MQ.say(tr.mentor, s.say), vis, h('div.actions', [
      h('button.btn', { onclick: function () { MQ.audio.sfx('tap'); listen(); } }, '🔊 Listen'),
      h('button.btn.primary.big', { onclick: next }, 'I played it ✓'),
    ])]);
    setTimeout(listen, 350);
    return { el: el, title: tr.title, bg: tr.bg, music: null, learning: true, practice: true, cleanup: function () { offs.forEach(function (f) { f(); }); if (met) met.stop(); } };
  };
})();

/* 17-sync.js */
/* Music Quest — Family Sync integration (family-sync.js, shared and unchanged) and keeping the progress key small.
   Not connected: FamilySync does nothing (no network, no writes), and neither does anything here. */
(function () {
  'use strict';
  var MQ = window.MQ, h = MQ.h;
  var S = (MQ.sync = {});
  var PROGRESS = 'musicQuest.v1', LESSONS = 'musicQuest.myLessons.v1', ARCHIVE = 'musicQuest.songArchive.v1';
  S.KEYS = { progress: PROGRESS, lessons: LESSONS, archive: ARCHIVE };
  function FS() { return window.FamilySync || null; }
  S.FS = FS;
  function safe(fn, d) { try { return fn(); } catch (e) { return d; } }
  S.connected = function () { var f = FS(); return !!(f && safe(function () { return f.isConnected(); }, false)); };
  S.role = function () { var f = FS(); return f && S.connected() ? safe(function () { return f.role(); }, null) : null; };
  S.isKid = function () { return S.role() === 'kid'; };
  S.isGrownup = function () { return S.role() === 'grownup'; };
  S.pinIsSet = function () { var f = FS(); return !!(f && safe(function () { return f.pinIsSet(); }, false)); };
  S.checkPin = function (p) { var f = FS(); return f ? f.checkPin(p) : Promise.resolve(false); };
  S.look = function () { var f = FS(); return f ? safe(function () { return f.look(); }, null) : null; };
  S.HUB_LINE = 'Set in the Family Hub on the grown-up\'s laptop.';
  /** first-connect merge: which copy has more of his progress */
  S.score = function (parsed) {
    var p = parsed && parsed[PROGRESS]; if (!p || typeof p !== 'object') return 0;
    var n = function (o) { return o && typeof o === 'object' ? Object.keys(o).length : 0; };
    var pr = p.practice || {}, months = pr.months || {}, mdays = 0;
    Object.keys(months).forEach(function (m) { mdays += (months[m] && months[m].days) || 0; });
    var st = p.stats || {};
    return n((p.path || {}).lessons) * 10 + (st.bosses || 0) * 20 + n((p.recorder || {}).belts) * 15 + (n(pr.days) + mdays) * 5 + (st.correct || 0) * 0.1 + ((p.songs || []).length) * 2;
  };
  S.calm = function () { var c = MQ.current(); return !c || !c.learning; };

  // ---------- boot hooks ----------
  /** before the first render: the family look (reads localStorage only, never the network) */
  S.preBoot = function () { var sk = S.look(); if (sk && MQ.P && MQ.P.settings.look !== sk) { MQ.P.settings.look = sk; MQ.save(); } };
  /** after the first render: start syncing (a no-op when not connected) */
  S.start = function () {
    var f = FS(); if (!f) return;
    try {
      f.register('music', { settings: [LESSONS], progress: [PROGRESS], localOnly: [ARCHIVE], score: S.score });
      f.start({ app: 'music', version: MQ.version });
    } catch (e) { MQ.logError(e); }
    window.addEventListener('familysync:update', function (e) { S.onUpdate((e && e.detail) || {}); });
    // his own progress written by another tab (a first connect that downloaded his cloud progress)
    window.addEventListener('storage', function (e) { if (e && e.key === PROGRESS && S.connected() && e.newValue !== JSON.stringify(MQ.P)) S.stale(); });
    MQ.on('screen', function () { if (S.role() !== bannerRole) S.mountBanner(); S.onCalm(); S.summary(); });
    S.mountBanner();
    S.summary();
  };
  S.pending = { reload: false, refresh: false, look: false };
  S.stale = function () { MQ.staleProgress = true; if (S.calm()) S.reload(); else S.pending.reload = true; };
  S.reload = function () { try { window.location.reload(); } catch (e) {} };
  S.onUpdate = function (d) {
    var keys = d.keys || [];
    S.lastUpdate = d;
    // a connect may have downloaded his cloud progress: never save the copy in memory over it; reload when calm
    if (d.source === 'connect' || keys.indexOf(PROGRESS) >= 0) S.stale();
    if (keys.indexOf('familyApps.look.v1') >= 0) { var sk = S.look(); if (sk && MQ.P.settings.look !== sk) { MQ.P.settings.look = sk; S.pending.look = true; } }
    if (keys.indexOf(LESSONS) >= 0 || keys.indexOf('familyApps.pin.v1') >= 0 || keys.indexOf('familyApps.rewards.v1') >= 0 || keys.indexOf('familyApps.sync.v1') >= 0) S.pending.refresh = true;
    if (keys.indexOf('familyApps.sync.v1') >= 0) S.mountBanner();
    if (MQ.wallet && MQ.wallet.updateCounter) MQ.wallet.updateCounter();
    S.onCalm();
  };
  /** apply waiting updates only on a calm screen: never interrupt a lesson, quest or boss */
  S.onCalm = function () {
    if (!S.calm()) return;
    if (S.pending.reload) { S.pending.reload = false; S.reload(); return; }
    if (S.pending.look) { S.pending.look = false; MQ.applyLook(); S.pending.refresh = true; }
    if (S.pending.refresh) { S.pending.refresh = false; setTimeout(function () { if (S.calm()) MQ.refresh(); else S.pending.refresh = true; }, 0); }
  };

  // ---------- status dot, practice banner, connect panel ----------
  var banner = null, bannerRole = null;
  S.mountBanner = function () {
    var f = FS(), host = document.getElementById('syncBanner'); if (!f || !host) return;
    bannerRole = S.role();
    if (banner) { try { banner.destroy(); } catch (e) {} banner = null; }
    banner = safe(function () { return f.mountPracticeBanner(host); }, null);
  };
  /** the module's "☁ synced" dot, plus "sync paused" when his progress is too big to sync (it stays saved here) */
  S.mountStatus = function (host) {
    var f = FS(); if (!f || !host) return { destroy: function () {} };
    var wrap = h('span.syncstatus');
    var dotHost = h('span.syncdot');
    var paused = h('span.syncpaused', { hidden: true, title: 'His Music Quest progress is too big to sync. It is still saved on this laptop.' }, '☁ sync paused');
    wrap.appendChild(dotHost); wrap.appendChild(paused); host.appendChild(wrap);
    var dot = safe(function () { return f.mountStatus(dotHost); }, { update: function () {}, destroy: function () {} });
    function update() {
      var st = safe(function () { return f.status(); }, {});
      var big = !!(st.connected && st.tooBig && (st.tooBig.indexOf(PROGRESS) >= 0));
      paused.hidden = !big; dotHost.hidden = big;
      wrap.setAttribute('data-state', big ? 'paused' : (st.state || 'off'));
    }
    update();
    var off = safe(function () { return f.onStatus(update); }, function () {});
    var iv = setInterval(update, 5000);
    return { update: update, destroy: function () { clearInterval(iv); try { off(); } catch (e) {} try { dot.destroy(); } catch (e) {} wrap.remove(); } };
  };
  S.mountConnect = function (host) {
    var f = FS(); if (!f || !host) return { destroy: function () {} };
    return safe(function () { return f.mountConnect(host, { onConnected: function () { setTimeout(S.reload, 900); } }); }, { destroy: function () {} });
  };
  S.mountPracticeBanner = function (host) { var f = FS(); return f && host ? safe(function () { return f.mountPracticeBanner(host); }, { destroy: function () {} }) : { destroy: function () {} }; };
  /** lesson data writes: a grown-up device sends them to the family; his connected laptop never writes them */
  S.writeLessons = function (data) {
    var f = FS();
    if (S.isKid()) return false;
    if (S.isGrownup() && f) return f.setSetting(LESSONS, data == null ? null : JSON.stringify(data));
    if (data == null) MQ.store.remove(LESSONS); else MQ.store.set(LESSONS, data);
    return true;
  };

  // ---------- weekly summary for the grown-up's dashboard ----------
  var DAYN = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  S.buildSummary = function (P, now) {
    now = now || new Date();
    var ws = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay());
    var wsKey = MQ.today(ws), wsMs = ws.getTime();
    var pr = P.practice || {}, secs = pr.secs || {}, days = pr.days || {};
    var week = { lessons: 0, practiceMin: 0, piecesPracticed: 0, quests: 0, signoffs: 0, days: {} };
    Object.keys(P.path.lessons || {}).forEach(function (id) { var r = P.path.lessons[id]; if (r && r.done && !r.tested && r.at && Date.parse(r.at) >= wsMs) week.lessons++; });
    var pieces = {};
    for (var i = 0; i < 7; i++) {
      var d = new Date(ws.getFullYear(), ws.getMonth(), ws.getDate() + i), k = MQ.today(d);
      var min = Math.round((secs[k] || 0) / 60);
      week.days[DAYN[i]] = min; week.practiceMin += min;
      if (days[k]) { week.quests += days[k].quests || 0; (days[k].pieces || []).forEach(function (p) { pieces[p] = 1; }); }
      if ((pr.signoffs || {})[k]) week.signoffs++;
    }
    week.piecesPracticed = Object.keys(pieces).length;
    var C = MQ.curr, nx = C.next(), belts = MQ.recorder.earnedBelts();
    var total = {
      lessons: Object.keys(P.path.lessons || {}).filter(function (id) { return P.path.lessons[id].done; }).length,
      beltsEarned: belts.length, belt: belts.length ? belts[belts.length - 1].name : 'none yet',
      pathLevel: nx.level ? nx.level.id : C.LEVELS.length - 1, levelName: nx.level ? nx.level.name : 'Review',
      bosses: (P.stats && P.stats.bosses) || 0, practiceDays: Object.keys(days).length + Object.keys(pr.months || {}).reduce(function (a, m) { return a + ((pr.months[m] && pr.months[m].days) || 0); }, 0),
      piecesLearning: 0, piecesReady: 0, songsWritten: (P.songs || []).length,
    };
    var data = MQ.lessons.load();
    if (data) {
      data.pieces.forEach(function (p) { if (p.status === 'ready') total.piecesReady++; else total.piecesLearning++; });
      var due = MQ.lessons.duePiece(data, P); if (due) total.focusPiece = String(due.title).slice(0, 60);
    }
    return { week: week, total: total, lastActive: Date.now(), weekOf: wsKey };
  };
  S.summary = function () {
    var f = FS(); if (!f || !S.isKid() || !MQ.P) return false;
    try { var s = S.buildSummary(MQ.P); return f.writeSummary('music', { week: s.week, total: s.total, lastActive: s.lastActive }); } catch (e) { MQ.logError(e); return false; }
  };

  // ---------- practice minutes (My Piano Lessons and instrument practice) ----------
  var lastTick = Date.now(), unsaved = 0;
  setInterval(function () {
    var t = Date.now(), dt = Math.min(15000, t - lastTick); lastTick = t;
    var c = MQ.current(); if (!c || !c.practice || !MQ.P) return;
    if (document.visibilityState === 'hidden') return;
    var heard = MQ.mic && MQ.mic.on && t - (MQ.mic.lastActive || 0) < 60000;
    var touched = t - Math.max(MQ.input.lastActivity || 0, S.lastPointer || 0) < 60000;
    if (!heard && !touched) return;
    var pr = MQ.P.practice; pr.secs = pr.secs || {};
    var day = MQ.today(); pr.secs[day] = Math.round((pr.secs[day] || 0) + dt / 1000);
    unsaved += dt;
    if (unsaved >= 60000) { unsaved = 0; MQ.save(); }
  }, 5000);
  ['pointerdown', 'keydown'].forEach(function (ev) { window.addEventListener(ev, function () { S.lastPointer = Date.now(); }, true); });
  MQ.on('leave', function (prev) { if (prev && prev.practice && unsaved > 0) { unsaved = 0; MQ.save(); } });
  S.practiceMinutesToday = function () { return Math.round(((MQ.P.practice.secs || {})[MQ.today()] || 0) / 60); };

  // ---------- keep musicQuest.v1 small (the family server caps a key at 300 KB) ----------
  S.SIZE = { keepDays: 60, keepSongs: 60, maxPieceStates: 40, maxSrs: 300, target: 200000 };
  function dayStr(d) { return MQ.today(d); }
  /** recent days stay detailed; older days become monthly totals. Returns P. */
  MQ.compact = function (P, now, opts) {
    now = now || new Date(); opts = opts || {};
    var keep = opts.keepDays || S.SIZE.keepDays, keepSongs = opts.keepSongs || S.SIZE.keepSongs;
    var cutoff = dayStr(new Date(now.getFullYear(), now.getMonth(), now.getDate() - keep));
    var pr = P.practice = P.practice || {};
    ['days', 'secs', 'signoffs', 'pieces', 'months'].forEach(function (k) { if (!pr[k] || typeof pr[k] !== 'object') pr[k] = {}; });
    function agg(d) { var m = d.slice(0, 7); return pr.months[m] || (pr.months[m] = { days: 0, quests: 0, min: 0, signoffs: 0 }); }
    Object.keys(pr.days).forEach(function (d) { if (d < cutoff) { var a = agg(d); a.days++; a.quests += (pr.days[d] && pr.days[d].quests) || 0; delete pr.days[d]; } });
    Object.keys(pr.secs).forEach(function (d) { if (d < cutoff) { agg(d).min += Math.round((pr.secs[d] || 0) / 60); delete pr.secs[d]; } });
    Object.keys(pr.signoffs).forEach(function (d) { if (d < cutoff) { agg(d).signoffs++; delete pr.signoffs[d]; } });
    var months = Object.keys(pr.months).sort(); if (months.length > 60) months.slice(0, months.length - 60).forEach(function (m) { delete pr.months[m]; });
    if (pr.minutes && typeof pr.minutes === 'object' && !Object.keys(pr.minutes).length) delete pr.minutes;
    // practice state of old pieces (no longer assigned and not practiced for 4 months)
    var current = {}; safe(function () { var L = MQ.lessons.load(); (L ? L.pieces : []).forEach(function (p) { current[p.id] = 1; }); });
    var old = dayStr(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 120));
    Object.keys(pr.pieces).forEach(function (id) { var s = pr.pieces[id] || {}; if (!current[id] && (!s.last || s.last < old)) delete pr.pieces[id]; });
    var ids = Object.keys(pr.pieces);
    if (ids.length > S.SIZE.maxPieceStates) ids.sort(function (a, b) { return String(pr.pieces[a].last || '').localeCompare(String(pr.pieces[b].last || '')); }).slice(0, ids.length - S.SIZE.maxPieceStates).forEach(function (id) { delete pr.pieces[id]; });
    // his songs: the newest stay in progress (synced); older ones move to a local archive on this laptop
    if (Array.isArray(P.songs) && P.songs.length > keepSongs) {
      var move = P.songs.slice(0, P.songs.length - keepSongs);
      if (opts.archive !== false) { var arch = MQ.store.get(ARCHIVE, []); if (!Array.isArray(arch)) arch = []; MQ.store.set(ARCHIVE, arch.concat(move).slice(-500)); }
      P.songs = P.songs.slice(-keepSongs);
    }
    var sk = Object.keys(P.srs || {});
    if (sk.length > S.SIZE.maxSrs) sk.sort(function (a, b) { return (P.srs[a].seen || 0) - (P.srs[b].seen || 0) || (P.srs[a].due || 0) - (P.srs[b].due || 0); }).slice(0, sk.length - S.SIZE.maxSrs).forEach(function (k) { delete P.srs[k]; });
    return P;
  };
  MQ.progressSize = function (P) { return JSON.stringify(P || MQ.P).length; };
  /** compact, and compact harder if it is still big; called at start and after quests */
  MQ.keepSmall = function () {
    if (!MQ.P) return 0;
    MQ.compact(MQ.P);
    var n = MQ.progressSize();
    if (n > S.SIZE.target) { MQ.compact(MQ.P, null, { keepDays: 21, keepSongs: 25 }); n = MQ.progressSize(); }
    return n;
  };
  MQ.archivedSongs = function () { var a = MQ.store.get(ARCHIVE, []); return Array.isArray(a) ? a : []; };
})();

/* 99-main.js */
/* Music Quest — boot. */
(function () {
  'use strict';
  var MQ = window.MQ;
  MQ.applyLook = function () {
    var grove = MQ.P.settings.look === 'grove';
    document.documentElement.setAttribute('data-look', grove ? 'grove' : 'hyrule');
    try { if (window.HyruleKit) window.HyruleKit.use(grove ? 'grove' : 'hyrule'); } catch (e) {}
  };
  MQ.boot = function () {
    MQ.P = MQ.load();
    if (MQ.sync) MQ.sync.preBoot();
    if (MQ.keepSmall) MQ.keepSmall();
    MQ.applyLook();
    if (!MQ.storageOK || window.MQ_PREVIEW) { var b = document.getElementById('previewBanner'); if (b) b.hidden = false; }
    try { if (window.HyruleMusic && MQ.P.settings.music === false) window.HyruleMusic.setMusicVolume(0); } catch (e) {}
    MQ.wallet.start();
    MQ.wallet.applyEquipped();
    // hidden finds: a real MIDI piano
    MQ.input.on(function (ev) { if (ev.src === 'midi' && ev.type === 'note') MQ.wallet.secret('midi_hello'); });
    if (MQ.P.settings.midi !== false && MQ.midi.supported() && navigator.permissions && navigator.permissions.query) {
      navigator.permissions.query({ name: 'midi' }).then(function (r) { if (r.state === 'granted') MQ.midi.init(); }).catch(function () {});
    }
    window.addEventListener('resize', function () { var c = MQ.current(); if (c) MQ.setScene(c.bg || 'kokiri'); });
    if (MQ.P.nickname) MQ.home(); else MQ.go('welcome', {}, { replace: true });
    document.documentElement.classList.add('ready');
    MQ.booted = true;
    if (MQ.sync) MQ.sync.start(); // after the first render; never waits on the network
  };
  function start() { try { MQ.boot(); } catch (e) { MQ.logError(e); var s = document.getElementById('screen'); if (s) s.innerHTML = '<div class="card center"><p class="say">Something went wrong. Please reload.</p></div>'; } }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  // service worker: only on http(s), never in previews or file://
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !window.MQ_PREVIEW && !/[?&]nosw/.test(location.search)) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
  }
})();
