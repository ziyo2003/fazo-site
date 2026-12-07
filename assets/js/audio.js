/* Fazo — cinematic space ambience (Web Audio, generated, no files).
   Deep brown-noise rumble + sub drone + faint high "solar wind", pass-by swells between chapters,
   soft mechanical ticks for UI, a low rumbling swell for the warp-in. */
(function () {
  var AC = window.AudioContext || window.webkitAudioContext;
  var api = { on: false, set: function () {}, toggle: function () {}, whoosh: function () {}, blip: function () {}, warp: function () {} };
  window.fazoAudio = api;
  if (!AC) return;

  var ctx = null, master, bus, rev, brown, white;

  function impulse(sec, decay) {
    var n = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (var c = 0; c < 2; c++) {
      var d = b.getChannelData(c), lp = 0;
      for (var i = 0; i < n; i++) { lp += ((Math.random() * 2 - 1) - lp) * 0.25; d[i] = lp * Math.pow(1 - i / n, decay); }
    }
    return b;
  }
  function buffers() {
    var n = ctx.sampleRate * 4;
    brown = ctx.createBuffer(2, n, ctx.sampleRate); white = ctx.createBuffer(2, n, ctx.sampleRate);
    for (var c = 0; c < 2; c++) {
      var b = brown.getChannelData(c), w = white.getChannelData(c), last = 0;
      for (var i = 0; i < n; i++) {
        var r = Math.random() * 2 - 1; w[i] = r;
        last = (last + 0.02 * r) / 1.02; b[i] = last * 3.5;
      }
    }
  }
  function src(buf, rate) { var s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; if (rate) s.playbackRate.value = rate; return s; }
  function lfo(freq, depth, param) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = freq; g.gain.value = depth; o.connect(g); g.connect(param); o.start();
  }

  function init() {
    ctx = new AC();
    buffers();
    master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
    var comp = ctx.createDynamicsCompressor(); comp.threshold.value = -20; comp.ratio.value = 2.5; comp.connect(master);
    bus = ctx.createGain(); bus.connect(comp);
    rev = ctx.createConvolver(); rev.buffer = impulse(6, 3);
    var revG = ctx.createGain(); revG.gain.value = 0.5; rev.connect(revG); revG.connect(bus);

    // 1. deep rumble — brown noise, slowly moving low-pass
    var r = src(brown), rl = ctx.createBiquadFilter(), rg = ctx.createGain();
    rl.type = 'lowpass'; rl.frequency.value = 160; rl.Q.value = 0.5; rg.gain.value = 0.5;
    r.connect(rl); rl.connect(rg); rg.connect(bus); r.start();
    lfo(0.023, 70, rl.frequency); lfo(0.017, 0.18, rg.gain);

    // 2. sub drone — two close sines beating slowly
    [[41.2, 0.09], [41.6, 0.07], [61.7, 0.025]].forEach(function (v) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = v[0]; g.gain.value = v[1]; o.connect(g); g.connect(bus); g.connect(rev); o.start();
      lfo(0.03 + Math.random() * 0.03, v[1] * 0.5, g.gain);
    });

    // 3. faint high solar wind
    var w = src(white, 0.5), wb = ctx.createBiquadFilter(), wh = ctx.createBiquadFilter(), wg = ctx.createGain();
    wb.type = 'bandpass'; wb.frequency.value = 2400; wb.Q.value = 0.4; wh.type = 'highpass'; wh.frequency.value = 900;
    wg.gain.value = 0.006; w.connect(wb); wb.connect(wh); wh.connect(wg); wg.connect(rev); wg.connect(bus); w.start();
    lfo(0.05, 900, wb.frequency); lfo(0.031, 0.004, wg.gain);
  }

  function pan(x) { if (ctx.createStereoPanner) { var p = ctx.createStereoPanner(); p.pan.value = x; return p; } return ctx.createGain(); }

  // pass-by: brown-noise swell that travels across the stereo field
  function whoosh(k) {
    if (!api.on) return;
    k = k || 1;
    var t = ctx.currentTime, s = src(brown), f = ctx.createBiquadFilter(), g = ctx.createGain(), p = pan(-0.7);
    f.type = 'lowpass'; f.Q.value = 0.9;
    f.frequency.setValueAtTime(120, t); f.frequency.exponentialRampToValueAtTime(1100, t + 0.7); f.frequency.exponentialRampToValueAtTime(140, t + 2.2);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.55 * k, t + 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.3);
    if (p.pan) { p.pan.setValueAtTime(-0.7, t); p.pan.linearRampToValueAtTime(0.7, t + 2.2); }
    s.connect(f); f.connect(g); g.connect(p); p.connect(bus); p.connect(rev); s.start(t); s.stop(t + 2.4);
  }

  // UI: a short soft mechanical tick
  function blip(hi) {
    if (!api.on) return;
    var t = ctx.currentTime, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = white; f.type = 'bandpass'; f.frequency.value = hi ? 3200 : 2200; f.Q.value = 6;
    g.gain.setValueAtTime(hi ? 0.22 : 0.12, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
    s.connect(f); f.connect(g); g.connect(bus); s.start(t, Math.random()); s.stop(t + 0.05);
  }

  // warp-in: a long deep swell with a low thump at the end
  function warp() {
    if (!api.on) return;
    var t = ctx.currentTime, s = src(brown), f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = 'lowpass'; f.Q.value = 1.2;
    f.frequency.setValueAtTime(60, t); f.frequency.exponentialRampToValueAtTime(1800, t + 1.4); f.frequency.exponentialRampToValueAtTime(90, t + 3.6);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.9, t + 1.2); g.gain.exponentialRampToValueAtTime(0.0001, t + 3.8);
    s.connect(f); f.connect(g); g.connect(bus); g.connect(rev); s.start(t); s.stop(t + 4);
    var o = ctx.createOscillator(), og = ctx.createGain();
    o.frequency.setValueAtTime(70, t + 1.5); o.frequency.exponentialRampToValueAtTime(32, t + 2.6);
    og.gain.setValueAtTime(0.0001, t + 1.5); og.gain.exponentialRampToValueAtTime(0.35, t + 1.55); og.gain.exponentialRampToValueAtTime(0.0001, t + 2.8);
    o.connect(og); og.connect(bus); og.connect(rev); o.start(t + 1.5); o.stop(t + 2.9);
  }

  /* ---------- per-chapter sounds ---------- */
  function tone(f, t, dur, vol, type, dest) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest || bus); o.start(t); o.stop(t + dur + 0.02);
    return o;
  }
  function burst(t, dur, freq, q, vol, type, p) {
    var s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), pn = pan(p || 0);
    s.buffer = white; f.type = type || 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(pn); pn.connect(bus); s.start(t, Math.random() * 3); s.stop(t + dur + 0.02);
    return f;
  }
  var CH = [
    // 0 — Earth: deep low swell
    function (t) {
      var o = tone(55, t + 0.2, 2.6, 0.22, 'sine'); o.frequency.exponentialRampToValueAtTime(41, t + 2.6);
      tone(110, t + 0.2, 2.2, 0.05, 'sine', rev);
    },
    // 1 — chats: soft keyboard taps, then a "message sent" pop
    function (t) {
      for (var i = 0; i < 6; i++) burst(t + 0.25 + i * (0.085 + Math.random() * 0.05), 0.03, 3800 + Math.random() * 1500, 4, 0.09, 'bandpass', (Math.random() - 0.5) * 0.6);
      var tt = t + 0.95, o = tone(880, tt, 0.22, 0.12, 'sine');
      o.frequency.exponentialRampToValueAtTime(1480, tt + 0.07);
      tone(1760, tt + 0.03, 0.12, 0.03, 'sine', rev);
    },
    // 2 — feed: finger swipe, then a double "like" tap
    function (t) {
      var f = burst(t + 0.25, 0.32, 1500, 1.2, 0.16, 'bandpass', -0.4);
      f.frequency.setValueAtTime(900, t + 0.25); f.frequency.exponentialRampToValueAtTime(4200, t + 0.5);
      tone(660, t + 0.75, 0.09, 0.1, 'triangle'); tone(990, t + 0.86, 0.14, 0.1, 'triangle');
      tone(1980, t + 0.86, 0.3, 0.02, 'sine', rev);
    },
    // 3 — study: page flip, then a small bell
    function (t) {
      var f = burst(t + 0.2, 0.28, 2600, 0.6, 0.14, 'highpass', 0.3);
      f.frequency.setValueAtTime(5200, t + 0.2); f.frequency.exponentialRampToValueAtTime(1400, t + 0.45);
      burst(t + 0.47, 0.05, 1800, 2, 0.08, 'bandpass', 0.3);
      [1046.5, 2093, 3140].forEach(function (fr, i) { tone(fr, t + 0.7, 2.2 - i * 0.5, [0.06, 0.025, 0.012][i], 'sine', i ? rev : bus); });
    },
    // 4 — profile: gift-box shimmer
    function (t) {
      [1318.5, 1568, 1975.5, 2637, 3136].forEach(function (fr, i) { tone(fr, t + 0.3 + i * 0.07, 1.2, 0.035, 'sine', i % 2 ? rev : bus); });
      burst(t + 0.25, 0.6, 7000, 0.8, 0.03, 'highpass', 0);
    },
    // 5 — download: rocket ignition rumble
    function (t) {
      var s = src(brown), f = ctx.createBiquadFilter(), g = ctx.createGain();
      f.type = 'lowpass'; f.frequency.setValueAtTime(80, t); f.frequency.exponentialRampToValueAtTime(700, t + 0.8); f.frequency.exponentialRampToValueAtTime(120, t + 3.2);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.8, t + 0.5); g.gain.exponentialRampToValueAtTime(0.0001, t + 3.4);
      s.connect(f); f.connect(g); g.connect(bus); g.connect(rev); s.start(t); s.stop(t + 3.5);
      burst(t + 0.05, 0.6, 2500, 0.5, 0.06, 'bandpass', 0);
    }
  ];
  function chapter(i) {
    if (!api.on || !CH[i]) return;
    CH[i](ctx.currentTime);
  }

  function set(v) {
    v = !!v;
    if (v && !ctx) { try { init(); } catch (e) { return; } }
    api.on = v;
    if (ctx) {
      if (v && ctx.state !== 'running') ctx.resume();
      var t = ctx.currentTime;
      master.gain.cancelScheduledValues(t); master.gain.setTargetAtTime(v ? 0.85 : 0, t, v ? 1.2 : 0.25);
    }
    try { localStorage.setItem('fazo_sound', v ? '1' : '0'); } catch (e) {}
    dispatchEvent(new CustomEvent('fazo:sound', { detail: v }));
  }

  api.set = set;
  api.toggle = function () { set(!api.on); };
  api.whoosh = whoosh; api.blip = blip; api.warp = warp; api.chapter = chapter;

  addEventListener('fazo:chapter', function (e) { whoosh(0.7); chapter(e.detail | 0); });
  document.addEventListener('visibilitychange', function () {
    if (!ctx || !api.on) return;
    if (document.hidden) ctx.suspend(); else ctx.resume();
  });
})();
