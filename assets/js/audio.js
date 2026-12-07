/* Fazo — cinematic score (Web Audio, generated, no files).
   A warm, slow pad whose harmony follows the chapter you are in; arriving at a
   chapter adds a soft air swell and a deep low hit. No UI beeps, no game sfx. */
(function () {
  var AC = window.AudioContext || window.webkitAudioContext;
  var api = { on: false, set: function () {}, toggle: function () {}, whoosh: function () {}, blip: function () {}, warp: function () {}, chapter: function () {} };
  window.fazoAudio = api;
  if (!AC) return;

  var ctx = null, master, bus, rev, air, voices = [], padF;

  // one chord per chapter (Hz): Earth, chats, feed, study, profile, download
  var CHORDS = [
    [55.00, 110.00, 164.81, 220.00, 246.94, 329.63],   // A  — Am(add9)
    [43.65, 87.31, 130.81, 174.61, 220.00, 261.63],   // F  — Fmaj7
    [65.41, 130.81, 196.00, 246.94, 293.66, 392.00],  // C  — Cmaj9
    [49.00, 98.00, 146.83, 196.00, 246.94, 293.66],   // G  — G6
    [41.20, 82.41, 123.47, 164.81, 196.00, 246.94],   // E  — Em7
    [55.00, 110.00, 164.81, 220.00, 277.18, 329.63]   // A  — A(add9), opens up at the end
  ];

  function impulse(sec, decay) {
    var n = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (var c = 0; c < 2; c++) {
      var d = b.getChannelData(c), lp = 0;
      for (var i = 0; i < n; i++) { lp += ((Math.random() * 2 - 1) - lp) * 0.18; d[i] = lp * Math.pow(1 - i / n, decay); }
    }
    return b;
  }
  function softNoise() {
    // pink-ish noise, no harsh highs
    var n = ctx.sampleRate * 4, b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (var c = 0; c < 2; c++) {
      var d = b.getChannelData(c), b0 = 0, b1 = 0, b2 = 0;
      for (var i = 0; i < n; i++) {
        var w = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + w * 0.029591; b1 = 0.985 * b1 + w * 0.032534; b2 = 0.95 * b2 + w * 0.048056;
        d[i] = (b0 + b1 + b2 + w * 0.02) * 2.2;
      }
    }
    return b;
  }
  function lfo(freq, depth, param) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = freq; g.gain.value = depth; o.connect(g); g.connect(param); o.start();
  }

  function init() {
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
    var comp = ctx.createDynamicsCompressor(); comp.threshold.value = -24; comp.ratio.value = 2; comp.knee.value = 20; comp.connect(master);
    bus = ctx.createGain(); bus.connect(comp);
    rev = ctx.createConvolver(); rev.buffer = impulse(7, 2.6);
    var revG = ctx.createGain(); revG.gain.value = 0.7; rev.connect(revG); revG.connect(bus);
    air = softNoise();

    // the pad: each chord tone = 3 slightly detuned sines (natural chorus), low-passed, very slow movement
    padF = ctx.createBiquadFilter(); padF.type = 'lowpass'; padF.frequency.value = 760; padF.Q.value = 0.2;
    var padG = ctx.createGain(); padG.gain.value = 0.11;
    padF.connect(padG); padG.connect(bus); padG.connect(rev);
    lfo(0.017, 180, padF.frequency);
    var LV = [0.55, 0.42, 0.3, 0.22, 0.16, 0.11];
    voices = CHORDS[0].map(function (f, i) {
      var g = ctx.createGain(); g.gain.value = LV[i]; g.connect(padF);
      lfo(0.021 + i * 0.007, LV[i] * 0.35, g.gain);
      return [-7, 0, 7].map(function (cents) {
        var o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f; o.detune.value = cents + (Math.random() - 0.5) * 3;
        var og = ctx.createGain(); og.gain.value = 0.34; o.connect(og); og.connect(g); o.start();
        return o;
      });
    });

    // distant air, barely audible, all lows
    var a = ctx.createBufferSource(); a.buffer = air; a.loop = true;
    var af = ctx.createBiquadFilter(); af.type = 'lowpass'; af.frequency.value = 380; af.Q.value = 0.2;
    var ag = ctx.createGain(); ag.gain.value = 0.035;
    a.connect(af); af.connect(ag); ag.connect(bus); ag.connect(rev); a.start();
    lfo(0.03, 140, af.frequency); lfo(0.023, 0.02, ag.gain);
  }

  function toChord(i) {
    if (!ctx || !CHORDS[i]) return;
    var t = ctx.currentTime;
    voices.forEach(function (osc, v) { osc.forEach(function (o) { o.frequency.cancelScheduledValues(t); o.frequency.setTargetAtTime(CHORDS[i][v], t, 1.1); }); });
    // open the filter a little on arrival, then settle
    padF.frequency.cancelScheduledValues(t);
    padF.frequency.setTargetAtTime(1150, t, 0.5); padF.frequency.setTargetAtTime(760, t + 1.6, 2.2);
  }

  // soft air swell that drifts across the stereo field
  function swell(k, dur) {
    var t = ctx.currentTime, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = air; f.type = 'lowpass'; f.Q.value = 0.4;
    f.frequency.setValueAtTime(160, t); f.frequency.exponentialRampToValueAtTime(900, t + dur * 0.45); f.frequency.exponentialRampToValueAtTime(180, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16 * k, t + dur * 0.45); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    var out = g;
    if (ctx.createStereoPanner) { var p = ctx.createStereoPanner(); p.pan.setValueAtTime(-0.5, t); p.pan.linearRampToValueAtTime(0.5, t + dur); g.connect(p); out = p; }
    s.connect(f); f.connect(g); out.connect(bus); out.connect(rev); s.start(t, Math.random() * 2); s.stop(t + dur + 0.1);
  }
  // deep, felt more than heard
  function lowHit(t, k) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(62, t); o.frequency.exponentialRampToValueAtTime(38, t + 1.4);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22 * k, t + 0.06); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
    o.connect(g); g.connect(bus); g.connect(rev); o.start(t); o.stop(t + 1.9);
  }

  function chapter(i) {
    if (!api.on) return;
    toChord(i);
    swell(1, 2.2);
    lowHit(ctx.currentTime + 0.55, i === 5 ? 1.3 : 0.8);
  }
  function whoosh(k) { if (api.on) swell(k || 1, 2); }
  function warp() {
    if (!api.on) return;
    swell(1.6, 3.6);
    lowHit(ctx.currentTime + 1.6, 1.3);
  }

  function set(v) {
    v = !!v;
    if (v && !ctx) { try { init(); } catch (e) { return; } }
    api.on = v;
    if (ctx) {
      if (v && ctx.state !== 'running') ctx.resume();
      var t = ctx.currentTime;
      master.gain.cancelScheduledValues(t); master.gain.setTargetAtTime(v ? 0.9 : 0, t, v ? 1.5 : 0.3);
    }
    try { localStorage.setItem('fazo_sound', v ? '1' : '0'); } catch (e) {}
    dispatchEvent(new CustomEvent('fazo:sound', { detail: v }));
  }

  api.set = set;
  api.toggle = function () { set(!api.on); };
  api.whoosh = whoosh; api.warp = warp; api.chapter = chapter;
  api.blip = function () {};   // UI stays silent on purpose

  addEventListener('fazo:chapter', function (e) { chapter(e.detail | 0); });
  document.addEventListener('visibilitychange', function () {
    if (!ctx || !api.on) return;
    if (document.hidden) ctx.suspend(); else ctx.resume();
  });
})();
