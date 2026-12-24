/**
 * Bit Breaker — Procedural Web Audio Synthesizer
 * Zero-dependency Web Audio API engine exposed as window.BBAudio.
 * Mute preference persisted in localStorage under `arcade.bit-breaker.muted`.
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'arcade.bit-breaker.muted';
  var ctx = null;
  var masterGain = null;
  var noiseBuffer = null;
  var muted = loadMuted();

  // Rising C-major pentatonic scale (C5 -> C7) for combo brick streaks
  var PENTATONIC = [
    523.25, 587.33, 659.25, 783.99, 880.00,
    1046.50, 1174.66, 1318.51, 1567.98, 1760.00, 2093.00
  ];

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
      uiClick();
    }
    return next;
  }

  /** Rising pentatonic synth note scaled by consecutive brick hits. */
  function brickHit(comboCount) {
    if (!ready()) return;
    var t = ctx.currentTime;
    var idx = Math.max(0, Math.min(PENTATONIC.length - 1, (comboCount || 1) - 1));
    var freq = PENTATONIC[idx];

    var osc = ctx.createOscillator();
    var overtone = ctx.createOscillator();
    var gain = ctx.createGain();
    var overGain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.02, t + 0.08);

    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(freq * 2, t);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.16, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);

    overGain.gain.setValueAtTime(0.001, t);
    overGain.gain.linearRampToValueAtTime(0.055, t + 0.004);
    overGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);

    osc.connect(gain);
    overtone.connect(overGain);
    gain.connect(masterGain);
    overGain.connect(masterGain);

    osc.start(t);
    overtone.start(t);
    osc.stop(t + 0.15);
    overtone.stop(t + 0.09);
  }

  /** Resonant metallic clang on armored bricks or indestructible bumpers. */
  function armorClang(isBumper) {
    if (!ready()) return;
    var t = ctx.currentTime;
    var f1 = isBumper ? 1180 : 880;
    var f2 = isBumper ? 1790 : 1340;

    [f1, f2].forEach(function (freq, idx) {
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = idx === 0 ? 'square' : 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.86, t + 0.09);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(idx === 0 ? 0.09 : 0.11, t + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);

      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(t);
      osc.stop(t + 0.11);
    });

    if (noiseBuffer) {
      var n = ctx.createBufferSource();
      n.buffer = noiseBuffer;
      var hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(2200, t);
      var nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.06, t);
      nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
      n.connect(hp);
      hp.connect(nGain);
      nGain.connect(masterGain);
      n.start(t);
      n.stop(t + 0.04);
    }
  }

  /** Punchy sub-bass boom + filtered burst for explosive bricks. */
  function explode() {
    if (!ready()) return;
    var t = ctx.currentTime;

    var sub = ctx.createOscillator();
    var subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(140, t);
    sub.frequency.exponentialRampToValueAtTime(34, t + 0.28);
    subGain.gain.setValueAtTime(0.001, t);
    subGain.gain.linearRampToValueAtTime(0.32, t + 0.01);
    subGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    sub.connect(subGain);
    subGain.connect(masterGain);
    sub.start(t);
    sub.stop(t + 0.34);

    if (noiseBuffer) {
      var n = ctx.createBufferSource();
      n.buffer = noiseBuffer;
      var lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1400, t);
      lp.frequency.exponentialRampToValueAtTime(220, t + 0.26);
      var nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.22, t);
      nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      n.connect(lp);
      lp.connect(nGain);
      nGain.connect(masterGain);
      n.start(t);
      n.stop(t + 0.3);
    }
  }

  /** Snappy paddle bounce (or magnetic dock chime when Magnet is active). */
  function paddleBounce(isMagnet) {
    if (!ready()) return;
    var t = ctx.currentTime;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = isMagnet ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(isMagnet ? 440 : 250, t);
    osc.frequency.exponentialRampToValueAtTime(isMagnet ? 660 : 410, t + 0.065);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.16, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.085);

    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.095);
  }

  /** Clean subtle tick on arena wall bounces. */
  function wallBounce() {
    if (!ready()) return;
    var t = ctx.currentTime;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, t);
    osc.frequency.exponentialRampToValueAtTime(240, t + 0.032);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.075, t + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.038);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.042);
  }

  /** Crisp twin-laser plasma pew. */
  function laserFire() {
    if (!ready()) return;
    var t = ctx.currentTime;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1250, t);
    osc.frequency.exponentialRampToValueAtTime(280, t + 0.08);

    var filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2800, t);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.09, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.085);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.095);
  }

  /** Bright 3-note ascending chime when catching a power-up capsule. */
  function powerup(type) {
    if (!ready()) return;
    var t = ctx.currentTime;
    var base = (type === 'FIREBALL' || type === 'LASER') ? 587.33 : 523.25;
    var ratios = [1, 1.25, 1.5];
    ratios.forEach(function (r, idx) {
      var start = t + idx * 0.042;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(base * r, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.14, start + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.14);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(start);
      osc.stop(start + 0.15);
    });
  }

  /** Electric shield twang when the Safety Barrier saves a ball. */
  function barrierSave() {
    if (!ready()) return;
    var t = ctx.currentTime;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(280, t);
    osc.frequency.exponentialRampToValueAtTime(760, t + 0.14);

    var filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(900, t);
    filter.Q.value = 2.0;

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.18, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.2);
  }

  /** Descending power-down sweep when losing a life. */
  function loseLife() {
    if (!ready()) return;
    var t = ctx.currentTime;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(360, t);
    osc.frequency.exponentialRampToValueAtTime(85, t + 0.36);

    var filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1400, t);
    filter.frequency.exponentialRampToValueAtTime(240, t + 0.36);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.18, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.4);
  }

  /** Euphoric neon victory arpeggio on stage clear. */
  function stageClear() {
    if (!ready()) return;
    var t = ctx.currentTime;
    var notes = [523.25, 659.25, 783.99, 1046.50, 1318.51];
    notes.forEach(function (freq, idx) {
      var start = t + idx * 0.06;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.15, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.26);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(start);
      osc.stop(start + 0.28);
    });
  }

  /** Dramatic descending cadence on Game Over. */
  function gameOver() {
    if (!ready()) return;
    var t = ctx.currentTime;
    var notes = [392.00, 349.23, 311.13, 261.63];
    notes.forEach(function (freq, idx) {
      var start = t + idx * 0.11;
      var osc = ctx.createOscillator();
      var filter = ctx.createBiquadFilter();
      var gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, start);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(freq * 3, start);
      filter.frequency.exponentialRampToValueAtTime(freq * 1.2, start + 0.24);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.13, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.26);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(masterGain);
      osc.start(start);
      osc.stop(start + 0.28);
    });
  }

  /** Clean tactile UI pip. */
  function uiClick() {
    if (!ready()) return;
    var t = ctx.currentTime;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(640, t);
    osc.frequency.exponentialRampToValueAtTime(860, t + 0.036);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.09, t + 0.004);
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

  window.BBAudio = {
    STORAGE_KEY: STORAGE_KEY,
    unlock: unlock,
    isMuted: isMuted,
    setMuted: setMuted,
    toggleMute: toggleMute,
    brickHit: brickHit,
    armorClang: armorClang,
    explode: explode,
    paddleBounce: paddleBounce,
    wallBounce: wallBounce,
    laserFire: laserFire,
    powerup: powerup,
    barrierSave: barrierSave,
    loseLife: loseLife,
    stageClear: stageClear,
    gameOver: gameOver,
    uiClick: uiClick
  };
})();
