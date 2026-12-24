/**
 * Grid Lock — Procedural Web Audio Synthesizer
 * Zero-dependency Web Audio API engine exposed as window.GLAudio.
 * Mute preference persisted in localStorage under `arcade.grid-lock.muted`.
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'arcade.grid-lock.muted';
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
    for (var i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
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
        masterGain.gain.value = muted ? 0 : 0.72;
        masterGain.connect(ctx.destination);
        noiseBuffer = createNoiseBuffer(ctx, 0.8);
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
      masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, t, 0.015);
    }
    return muted;
  }

  function toggleMute() {
    var next = !muted;
    setMuted(next);
    if (!next) {
      unlock();
      select();
    }
    return next;
  }

  /** Crisp magnetic tick as a block slides across a grid line. */
  function tick() {
    if (!ready()) return;
    var t = ctx.currentTime;

    var osc = ctx.createOscillator();
    var filter = ctx.createBiquadFilter();
    var gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1400, t);
    osc.frequency.exponentialRampToValueAtTime(900, t + 0.015);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1600, t);
    filter.Q.value = 1.8;

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.11, t + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.018);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.022);

    if (noiseBuffer) {
      var n = ctx.createBufferSource();
      n.buffer = noiseBuffer;
      var hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(2400, t);
      var nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.045, t);
      nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.012);
      n.connect(hp);
      hp.connect(nGain);
      nGain.connect(masterGain);
      n.start(t);
      n.stop(t + 0.015);
    }
  }

  /** Heavy acrylic detent snap when committing a block move. */
  function clack() {
    if (!ready()) return;
    var t = ctx.currentTime;

    // Low woody/acrylic body
    var body = ctx.createOscillator();
    var bodyGain = ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(260, t);
    body.frequency.exponentialRampToValueAtTime(110, t + 0.065);
    bodyGain.gain.setValueAtTime(0.001, t);
    bodyGain.gain.linearRampToValueAtTime(0.26, t + 0.004);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);
    body.connect(bodyGain);
    bodyGain.connect(masterGain);
    body.start(t);
    body.stop(t + 0.08);

    // Crisp acrylic snap transient
    var snap = ctx.createOscillator();
    var snapGain = ctx.createGain();
    snap.type = 'sine';
    snap.frequency.setValueAtTime(1100, t);
    snap.frequency.exponentialRampToValueAtTime(520, t + 0.026);
    snapGain.gain.setValueAtTime(0.001, t);
    snapGain.gain.linearRampToValueAtTime(0.14, t + 0.002);
    snapGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
    snap.connect(snapGain);
    snapGain.connect(masterGain);
    snap.start(t);
    snap.stop(t + 0.035);

    if (noiseBuffer) {
      var n = ctx.createBufferSource();
      n.buffer = noiseBuffer;
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1950, t);
      bp.Q.value = 1.4;
      var nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.1, t);
      nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
      n.connect(bp);
      bp.connect(nGain);
      nGain.connect(masterGain);
      n.start(t);
      n.stop(t + 0.04);
    }
  }

  /** Soft settle tap when releasing a block without changing cells. */
  function release() {
    if (!ready()) return;
    var t = ctx.currentTime;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, t);
    osc.frequency.exponentialRampToValueAtTime(135, t + 0.04);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.09, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.05);
  }

  /** Muted low-pass thud when colliding with a blocking piece, wall, or pillar. */
  function thud() {
    if (!ready()) return;
    var t = ctx.currentTime;

    var osc = ctx.createOscillator();
    var filter = ctx.createBiquadFilter();
    var gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(130, t);
    osc.frequency.exponentialRampToValueAtTime(65, t + 0.08);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(340, t);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.24, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.095);

    if (noiseBuffer) {
      var n = ctx.createBufferSource();
      n.buffer = noiseBuffer;
      var lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(420, t);
      var nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.09, t);
      nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
      n.connect(lp);
      lp.connect(nGain);
      nGain.connect(masterGain);
      n.start(t);
      n.stop(t + 0.05);
    }
  }

  /** Gentle tactile switch pip for keyboard selection and UI clicks. */
  function select() {
    if (!ready()) return;
    var t = ctx.currentTime;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(620, t);
    osc.frequency.exponentialRampToValueAtTime(820, t + 0.036);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.085, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.05);
  }

  /** Descending double-tick mechanical rewind for Undo. */
  function undo() {
    if (!ready()) return;
    var t = ctx.currentTime;
    [520, 340].forEach(function (freq, idx) {
      var start = t + idx * 0.042;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.78, start + 0.036);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.13, start + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.042);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(start);
      osc.stop(start + 0.048);
    });
  }

  /** Short 3-step rack-reset ripple. */
  function reset() {
    if (!ready()) return;
    var t = ctx.currentTime;
    [540, 420, 310].forEach(function (freq, idx) {
      var start = t + idx * 0.035;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.09, start + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.045);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(start);
      osc.stop(start + 0.05);
    });
  }

  /** Bright electric relay chime when the exit path becomes unobstructed. */
  function gateReady() {
    if (!ready()) return;
    var t = ctx.currentTime;
    [880, 1318.5].forEach(function (freq, idx) {
      var start = t + idx * 0.055;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.11, start + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.14);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(start);
      osc.stop(start + 0.15);
    });
  }

  /** Electric gate-unlock zap + rising filtered sweep as the target escapes. */
  function escape() {
    if (!ready()) return;
    var t = ctx.currentTime;

    var sweep = ctx.createOscillator();
    var sweepGain = ctx.createGain();
    sweep.type = 'sawtooth';
    sweep.frequency.setValueAtTime(240, t);
    sweep.frequency.exponentialRampToValueAtTime(1180, t + 0.28);

    var filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(750, t);
    filter.frequency.exponentialRampToValueAtTime(3800, t + 0.28);

    sweepGain.gain.setValueAtTime(0.001, t);
    sweepGain.gain.linearRampToValueAtTime(0.16, t + 0.03);
    sweepGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);

    sweep.connect(filter);
    filter.connect(sweepGain);
    sweepGain.connect(masterGain);
    sweep.start(t);
    sweep.stop(t + 0.38);

    if (noiseBuffer) {
      var n = ctx.createBufferSource();
      n.buffer = noiseBuffer;
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(600, t);
      bp.frequency.exponentialRampToValueAtTime(3200, t + 0.3);
      bp.Q.value = 2.0;
      var nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, t);
      nGain.gain.linearRampToValueAtTime(0.14, t + 0.04);
      nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      n.connect(bp);
      bp.connect(nGain);
      nGain.connect(masterGain);
      n.start(t);
      n.stop(t + 0.36);
    }
  }

  /** Celebratory cyber-arpeggio scaled by earned star rating (1..3). */
  function win(stars) {
    if (!ready()) return;
    var t = ctx.currentTime;
    var notes;
    if (stars >= 3) {
      notes = [523.25, 659.25, 783.99, 987.77, 1174.66];
    } else if (stars === 2) {
      notes = [523.25, 659.25, 783.99, 1046.5];
    } else {
      notes = [440, 554.37, 659.25];
    }

    notes.forEach(function (freq, idx) {
      var start = t + idx * 0.06;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.14, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.28);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(start);
      osc.stop(start + 0.3);
    });
  }

  /** Grand harmonic campaign-clear chord when completing all 20 levels. */
  function complete() {
    if (!ready()) return;
    var t = ctx.currentTime;
    var notes = [
      { f: 392.0, delay: 0.0, dur: 0.22 },
      { f: 493.88, delay: 0.08, dur: 0.22 },
      { f: 587.33, delay: 0.16, dur: 0.22 },
      { f: 783.99, delay: 0.24, dur: 0.55 },
      { f: 987.77, delay: 0.32, dur: 0.65 }
    ];
    notes.forEach(function (n) {
      var start = t + n.delay;
      var osc = ctx.createOscillator();
      var filter = ctx.createBiquadFilter();
      var gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(n.f, start);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(n.f * 4, start);
      filter.frequency.exponentialRampToValueAtTime(n.f * 1.6, start + n.dur);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.11, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + n.dur);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(masterGain);
      osc.start(start);
      osc.stop(start + n.dur + 0.03);
    });
  }

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    var onFirstGesture = function () {
      unlock();
    };
    window.addEventListener('pointerdown', onFirstGesture, { passive: true });
    window.addEventListener('keydown', onFirstGesture, { passive: true });
  }

  window.GLAudio = {
    STORAGE_KEY: STORAGE_KEY,
    unlock: unlock,
    isMuted: isMuted,
    setMuted: setMuted,
    toggleMute: toggleMute,
    tick: tick,
    clack: clack,
    release: release,
    thud: thud,
    select: select,
    undo: undo,
    reset: reset,
    gateReady: gateReady,
    escape: escape,
    win: win,
    complete: complete
  };
})();
