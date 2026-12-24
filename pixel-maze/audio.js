/**
 * Pixel Maze — Procedural Cavern Web Audio Synthesizer
 * Zero-dependency Web Audio API engine exposed as window.PMAudio.
 * Mute preference persisted in localStorage under `arcade.pixel-maze.muted`.
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'arcade.pixel-maze.muted';
  var ctx = null;
  var masterGain = null;
  var cavernBus = null;
  var busFilter = null;
  var dryGain = null;
  var wetGain = null;
  var delayNode = null;
  var feedbackGain = null;
  var echoFilter = null;
  var noiseBuffer = null;
  var muted = loadMuted();
  var lastBumpAt = 0;

  // Gentle crystalline pentatonic steps so corridor gliding sounds musical
  var STEP_NOTES = [523.25, 587.33, 659.25, 783.99, 880.0];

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
    for (var i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  function initAudioGraph() {
    if (!ctx || cavernBus) return;
    var t = ctx.currentTime;

    masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(muted ? 0 : 0.75, t);
    masterGain.connect(ctx.destination);

    cavernBus = ctx.createGain();
    cavernBus.gain.setValueAtTime(1.0, t);

    busFilter = ctx.createBiquadFilter();
    busFilter.type = 'lowpass';
    busFilter.frequency.setValueAtTime(3200, t);
    busFilter.Q.setValueAtTime(0.8, t);

    dryGain = ctx.createGain();
    dryGain.gain.setValueAtTime(0.88, t);

    wetGain = ctx.createGain();
    wetGain.gain.setValueAtTime(0.26, t);

    delayNode = ctx.createDelay(0.5);
    delayNode.delayTime.setValueAtTime(0.18, t);

    feedbackGain = ctx.createGain();
    feedbackGain.gain.setValueAtTime(0.24, t);

    echoFilter = ctx.createBiquadFilter();
    echoFilter.type = 'lowpass';
    echoFilter.frequency.setValueAtTime(1600, t);

    cavernBus.connect(busFilter);
    busFilter.connect(dryGain);
    dryGain.connect(masterGain);

    busFilter.connect(delayNode);
    delayNode.connect(echoFilter);
    echoFilter.connect(feedbackGain);
    feedbackGain.connect(delayNode);
    echoFilter.connect(wetGain);
    wetGain.connect(masterGain);

    noiseBuffer = createNoiseBuffer(ctx, 0.8);
  }

  function unlock() {
    if (typeof window === 'undefined') return null;
    var AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctx) {
      try {
        ctx = new AudioCtx();
        initAudioGraph();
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
      uiClick();
    }
    return next;
  }

  /** Soft crystalline footstep tick with gentle pentatonic rotation. */
  function step(stepIndex) {
    if (!ready() || !cavernBus) return;
    var t = ctx.currentTime;
    var idx = ((stepIndex | 0) % STEP_NOTES.length + STEP_NOTES.length) % STEP_NOTES.length;
    var freq = STEP_NOTES[idx];

    var osc = ctx.createOscillator();
    var g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.06, t + 0.032);

    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.06, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);

    osc.connect(g);
    g.connect(cavernBus);
    osc.start(t);
    osc.stop(t + 0.065);
  }

  /** Muted low thud throttled (~140ms) when bumping into a maze wall. */
  function wallBump() {
    if (!ready() || !masterGain) return;
    var nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - lastBumpAt < 140) return;
    lastBumpAt = nowMs;

    var t = ctx.currentTime;
    var osc = ctx.createOscillator();
    var g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, t);
    osc.frequency.exponentialRampToValueAtTime(58, t + 0.068);

    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.11, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.072);

    osc.connect(g);
    g.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.08);
  }

  /** Short electric double-buzz when pushing against a locked laser gate. */
  function lockedGate() {
    if (!ready() || !cavernBus) return;
    var nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - lastBumpAt < 160) return;
    lastBumpAt = nowMs;

    var t = ctx.currentTime;
    [0, 0.07].forEach(function (offset, idx) {
      var start = t + offset;
      var osc = ctx.createOscillator();
      var bp = ctx.createBiquadFilter();
      var g = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(idx === 0 ? 220 : 295, start);

      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(920, start);
      bp.Q.setValueAtTime(2.4, start);

      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.11, start + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.06);

      osc.connect(bp);
      bp.connect(g);
      g.connect(cavernBus);
      osc.start(start);
      osc.stop(start + 0.07);
    });
  }

  /** Resonant cavern sonar ping routed strongly through the echo bus. */
  function sonarPing() {
    if (!ready() || !cavernBus) return;
    var t = ctx.currentTime;

    var osc = ctx.createOscillator();
    var g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1046.5, t);
    osc.frequency.exponentialRampToValueAtTime(1038, t + 0.72);

    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.22, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.75);

    osc.connect(g);
    g.connect(cavernBus);
    if (delayNode) g.connect(delayNode);
    osc.start(t);
    osc.stop(t + 0.78);

    // Quiet upper octave shimmer
    var harm = ctx.createOscillator();
    var hg = ctx.createGain();
    harm.type = 'sine';
    harm.frequency.setValueAtTime(2093.0, t);
    hg.gain.setValueAtTime(0.001, t);
    hg.gain.linearRampToValueAtTime(0.055, t + 0.01);
    hg.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
    harm.connect(hg);
    hg.connect(cavernBus);
    harm.start(t);
    harm.stop(t + 0.45);
  }

  /** Ascending 3-note crystal chime + downward laser power-down sweep. */
  function keyPickup() {
    if (!ready() || !cavernBus) return;
    var t = ctx.currentTime;
    var notes = [659.25, 880.0, 1318.51];

    notes.forEach(function (freq, i) {
      var start = t + i * 0.055;
      var osc = ctx.createOscillator();
      var g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.15, start + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);
      osc.connect(g);
      g.connect(cavernBus);
      osc.start(start);
      osc.stop(start + 0.24);
    });

    // Gate laser power-down sweep
    var sweepStart = t + 0.14;
    var sweep = ctx.createOscillator();
    var sg = ctx.createGain();
    sweep.type = 'sawtooth';
    sweep.frequency.setValueAtTime(420, sweepStart);
    sweep.frequency.exponentialRampToValueAtTime(120, sweepStart + 0.26);

    var lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1400, sweepStart);
    lp.frequency.exponentialRampToValueAtTime(260, sweepStart + 0.26);

    sg.gain.setValueAtTime(0.001, sweepStart);
    sg.gain.linearRampToValueAtTime(0.09, sweepStart + 0.012);
    sg.gain.exponentialRampToValueAtTime(0.0001, sweepStart + 0.28);

    sweep.connect(lp);
    lp.connect(sg);
    sg.connect(cavernBus);
    sweep.start(sweepStart);
    sweep.stop(sweepStart + 0.3);
  }

  /** Dual-oscillator portal phase-shift whoosh + bandpass air puff. */
  function warp() {
    if (!ready() || !cavernBus) return;
    var t = ctx.currentTime;

    var carrier = ctx.createOscillator();
    var mod = ctx.createOscillator();
    var modGain = ctx.createGain();
    var g = ctx.createGain();

    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(280, t);
    carrier.frequency.exponentialRampToValueAtTime(840, t + 0.11);
    carrier.frequency.exponentialRampToValueAtTime(440, t + 0.24);

    mod.type = 'triangle';
    mod.frequency.setValueAtTime(34, t);
    modGain.gain.setValueAtTime(65, t);
    modGain.gain.exponentialRampToValueAtTime(8, t + 0.24);

    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.16, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(g);
    g.connect(cavernBus);

    mod.start(t);
    carrier.start(t);
    mod.stop(t + 0.28);
    carrier.stop(t + 0.28);

    if (noiseBuffer) {
      var n = ctx.createBufferSource();
      n.buffer = noiseBuffer;
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(900, t);
      bp.frequency.exponentialRampToValueAtTime(2600, t + 0.14);
      bp.Q.setValueAtTime(2.0, t);

      var ng = ctx.createGain();
      ng.gain.setValueAtTime(0.07, t);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);

      n.connect(bp);
      bp.connect(ng);
      ng.connect(cavernBus);
      n.start(t);
      n.stop(t + 0.2);
    }
  }

  /** Lush ascending harmonic portal chord on maze exit. */
  function levelComplete() {
    if (!ready() || !cavernBus) return;
    var t = ctx.currentTime;
    var chord = [523.25, 659.25, 783.99, 987.77, 1046.5];

    chord.forEach(function (freq, i) {
      var start = t + i * 0.055;
      var osc = ctx.createOscillator();
      var g = ctx.createGain();
      osc.type = i % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, start);

      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.13, start + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.45);

      osc.connect(g);
      g.connect(cavernBus);
      osc.start(start);
      osc.stop(start + 0.48);
    });
  }

  /** Clean subtle UI pip on unmute or button press. */
  function uiClick() {
    if (!ready() || !masterGain) return;
    var t = ctx.currentTime;
    var osc = ctx.createOscillator();
    var g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(640, t);
    osc.frequency.exponentialRampToValueAtTime(880, t + 0.04);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.09, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    osc.connect(g);
    g.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.06);
  }

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    var onFirstGesture = function () {
      unlock();
    };
    window.addEventListener('pointerdown', onFirstGesture, { passive: true });
    window.addEventListener('keydown', onFirstGesture, { passive: true });
  }

  window.PMAudio = {
    STORAGE_KEY: STORAGE_KEY,
    unlock: unlock,
    isMuted: isMuted,
    setMuted: setMuted,
    toggleMute: toggleMute,
    step: step,
    wallBump: wallBump,
    lockedGate: lockedGate,
    sonarPing: sonarPing,
    keyPickup: keyPickup,
    warp: warp,
    levelComplete: levelComplete,
    uiClick: uiClick
  };
})();
