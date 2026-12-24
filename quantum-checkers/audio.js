/**
 * Quantum Checkers — Procedural Web Audio Synthesizer
 * Zero-dependency Web Audio API engine exposed as window.QC.Audio.
 * Mute state persisted in localStorage under `arcade.quantum-checkers.muted`.
 */
(function () {
  'use strict';

  var QC = (window.QC = window.QC || {});
  var STORAGE_KEY = 'arcade.quantum-checkers.muted';

  var ctx = null;
  var masterGain = null;
  var noiseBuffer = null;
  var muted = loadMuted();

  function loadMuted() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw === null) return false;
      return raw === 'true' || JSON.parse(raw) === true;
    } catch (e) {
      return false;
    }
  }

  function saveMuted(val) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(!!val));
    } catch (e) {
      // Ignore storage quota or private browsing errors
    }
  }

  function createNoiseBuffer(audioCtx, duration) {
    var sampleRate = audioCtx.sampleRate;
    var length = Math.floor(sampleRate * duration);
    var buffer = audioCtx.createBuffer(1, length, sampleRate);
    var data = buffer.getChannelData(0);
    var b0 = 0;
    var b1 = 0;
    var b2 = 0;
    for (var i = 0; i < length; i++) {
      var white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.1;
      b2 = 0.95 * b2 + white * 0.3;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.45) * 0.7));
    }
    return buffer;
  }

  function unlock() {
    if (typeof window === 'undefined') return null;
    var AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctx) {
      try {
        ctx = new AudioCtx();
        masterGain = ctx.createGain();
        masterGain.gain.value = muted ? 0 : 0.75;
        masterGain.connect(ctx.destination);
        noiseBuffer = createNoiseBuffer(ctx, 1.2);
      } catch (e) {
        return null;
      }
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(function () {});
    }
    return ctx;
  }

  function ready() {
    if (muted) return false;
    if (!ctx) unlock();
    if (!ctx) return false;
    if (ctx.state === 'suspended') ctx.resume().catch(function () {});
    return true;
  }

  function isMuted() {
    return muted;
  }

  function setMuted(val) {
    muted = !!val;
    saveMuted(muted);
    if (ctx && masterGain) {
      var t = ctx.currentTime;
      masterGain.gain.cancelScheduledValues(t);
      masterGain.gain.setTargetAtTime(muted ? 0 : 0.75, t, 0.015);
    }
    return muted;
  }

  function toggleMute() {
    var next = !muted;
    setMuted(next);
    if (!next) {
      unlock();
      ui();
    }
    return next;
  }

  /** Soft glass tap on piece selection. */
  function select() {
    if (!ready()) return;
    var t = ctx.currentTime;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(680, t);
    osc.frequency.exponentialRampToValueAtTime(940, t + 0.04);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.08, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.05);
  }

  /** Tactile disc slide/click on standard step move. */
  function step() {
    if (!ready()) return;
    var t = ctx.currentTime;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(260, t);
    osc.frequency.exponentialRampToValueAtTime(120, t + 0.065);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.22, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.075);
  }

  /** Percussive pop + noise burst + ascending pentatonic tone for jump captures. */
  function capture(hopIndex) {
    if (!ready()) return;
    var t = ctx.currentTime;
    var scale = [440, 523.25, 659.25, 783.99, 987.77];
    var pitch = scale[Math.min(Math.max(hopIndex || 0, 0), scale.length - 1)];

    var pop = ctx.createOscillator();
    var popGain = ctx.createGain();
    pop.type = 'triangle';
    pop.frequency.setValueAtTime(300, t);
    pop.frequency.exponentialRampToValueAtTime(82, t + 0.095);
    popGain.gain.setValueAtTime(0.001, t);
    popGain.gain.linearRampToValueAtTime(0.24, t + 0.005);
    popGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
    pop.connect(popGain);
    popGain.connect(masterGain);
    pop.start(t);
    pop.stop(t + 0.12);

    var tone = ctx.createOscillator();
    var toneGain = ctx.createGain();
    tone.type = 'sine';
    tone.frequency.setValueAtTime(pitch, t + 0.015);
    tone.frequency.exponentialRampToValueAtTime(pitch * 1.12, t + 0.14);
    toneGain.gain.setValueAtTime(0.001, t + 0.015);
    toneGain.gain.linearRampToValueAtTime(0.14, t + 0.025);
    toneGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    tone.connect(toneGain);
    toneGain.connect(masterGain);
    tone.start(t + 0.015);
    tone.stop(t + 0.17);

    if (noiseBuffer) {
      var n = ctx.createBufferSource();
      n.buffer = noiseBuffer;
      var filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1750, t);
      filter.Q.value = 1.6;
      var nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.16, t);
      nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
      n.connect(filter);
      filter.connect(nGain);
      nGain.connect(masterGain);
      n.start(t);
      n.stop(t + 0.065);
    }
  }

  /** Quantum phase-shift FM shimmer sweep + noise whoosh + arrival ping. */
  function teleport() {
    if (!ready()) return;
    var t = ctx.currentTime;

    var carrier = ctx.createOscillator();
    var mod = ctx.createOscillator();
    var modGain = ctx.createGain();
    var gain = ctx.createGain();

    carrier.type = 'sine';
    mod.type = 'sine';
    carrier.frequency.setValueAtTime(320, t);
    carrier.frequency.exponentialRampToValueAtTime(1180, t + 0.14);
    carrier.frequency.exponentialRampToValueAtTime(580, t + 0.34);
    mod.frequency.setValueAtTime(180, t);
    modGain.gain.setValueAtTime(220, t);
    modGain.gain.exponentialRampToValueAtTime(35, t + 0.34);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.18, t + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(gain);
    gain.connect(masterGain);
    mod.start(t);
    carrier.start(t);
    mod.stop(t + 0.37);
    carrier.stop(t + 0.37);

    if (noiseBuffer) {
      var n = ctx.createBufferSource();
      n.buffer = noiseBuffer;
      var filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(460, t);
      filter.frequency.exponentialRampToValueAtTime(2300, t + 0.15);
      filter.frequency.exponentialRampToValueAtTime(700, t + 0.35);
      filter.Q.value = 2.8;
      var nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, t);
      nGain.gain.linearRampToValueAtTime(0.14, t + 0.04);
      nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      n.connect(filter);
      filter.connect(nGain);
      nGain.connect(masterGain);
      n.start(t);
      n.stop(t + 0.36);
    }

    var pingTime = t + 0.22;
    var ping = ctx.createOscillator();
    var pingGain = ctx.createGain();
    ping.type = 'sine';
    ping.frequency.setValueAtTime(1046.5, pingTime);
    pingGain.gain.setValueAtTime(0.001, pingTime);
    pingGain.gain.linearRampToValueAtTime(0.12, pingTime + 0.01);
    pingGain.gain.exponentialRampToValueAtTime(0.0001, pingTime + 0.16);
    ping.connect(pingGain);
    pingGain.connect(masterGain);
    ping.start(pingTime);
    ping.stop(pingTime + 0.17);
  }

  /** Harmonic crystalline chord when an entangled pair collapses. */
  function collapse(effect) {
    if (!ready()) return;
    var t = ctx.currentTime;
    if (effect === 'charge') {
      [523.25, 783.99].forEach(function (freq, idx) {
        var start = t + idx * 0.05;
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.35, start + 0.24);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.14, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.28);
        osc.connect(gain);
        gain.connect(masterGain);
        osc.start(start);
        osc.stop(start + 0.3);
      });
      return;
    }

    [523.25, 659.25, 783.99].forEach(function (freq, idx) {
      var start = t + idx * 0.035;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.13, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.34);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(start);
      osc.stop(start + 0.36);
    });
  }

  /** Triumphant 3-note neon king crowning arpeggio. */
  function crown() {
    if (!ready()) return;
    var t = ctx.currentTime;
    var notes = [523.25, 659.25, 1046.5];
    notes.forEach(function (freq, idx) {
      var start = t + idx * 0.055;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.15, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.24);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(start);
      osc.stop(start + 0.26);
    });
  }

  /** Short muted buzz for blocked clicks or mandatory-capture reminders. */
  function error() {
    if (!ready()) return;
    var t = ctx.currentTime;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(175, t);
    osc.frequency.linearRampToValueAtTime(120, t + 0.11);
    gain.gain.setValueAtTime(0.08, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.13);
  }

  /** Match end stingers ('victory' | 'defeat' | 'draw'). */
  function fanfare(kind) {
    if (!ready()) return;
    var t = ctx.currentTime;
    var notes;

    if (kind === 'defeat') {
      notes = [
        { f: 392.0, delay: 0.0, dur: 0.15 },
        { f: 349.23, delay: 0.13, dur: 0.15 },
        { f: 311.13, delay: 0.26, dur: 0.18 },
        { f: 261.63, delay: 0.42, dur: 0.45 }
      ];
    } else if (kind === 'draw') {
      notes = [
        { f: 440.0, delay: 0.0, dur: 0.14 },
        { f: 440.0, delay: 0.16, dur: 0.26 }
      ];
    } else {
      notes = [
        { f: 392.0, delay: 0.0, dur: 0.11 },
        { f: 493.88, delay: 0.09, dur: 0.11 },
        { f: 587.33, delay: 0.18, dur: 0.11 },
        { f: 783.99, delay: 0.27, dur: 0.4 }
      ];
    }

    notes.forEach(function (n) {
      var start = t + n.delay;
      var osc = ctx.createOscillator();
      var filter = ctx.createBiquadFilter();
      var gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(n.f, start);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(n.f * 4, start);
      filter.frequency.exponentialRampToValueAtTime(n.f * 1.5, start + n.dur);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.11, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + n.dur);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(masterGain);
      osc.start(start);
      osc.stop(start + n.dur + 0.02);
    });
  }

  /** Subtle UI click blip. */
  function ui() {
    if (!ready()) return;
    var t = ctx.currentTime;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(600, t);
    osc.frequency.exponentialRampToValueAtTime(860, t + 0.04);
    gain.gain.setValueAtTime(0.08, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.05);
  }

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    var onFirstGesture = function () {
      unlock();
    };
    window.addEventListener('pointerdown', onFirstGesture, { passive: true });
    window.addEventListener('keydown', onFirstGesture, { passive: true });
  }

  QC.Audio = {
    STORAGE_KEY: STORAGE_KEY,
    unlock: unlock,
    isMuted: isMuted,
    setMuted: setMuted,
    toggleMute: toggleMute,
    select: select,
    step: step,
    capture: capture,
    teleport: teleport,
    collapse: collapse,
    crown: crown,
    error: error,
    fanfare: fanfare,
    ui: ui
  };
})();
