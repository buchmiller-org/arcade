/**
 * Asteroid Miner — Procedural Web Audio Synthesizer
 * Zero-dependency Web Audio API engine exposed as window.AMAudio.
 * Synthesizes non-fatiguing geological crunch, mineral chimes, comet radar pings,
 * and hyperdrive warp chords. Mute persisted under `arcade.asteroid-miner.muted`.
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'arcade.asteroid-miner.muted';
  var ctx = null;
  var masterGain = null;
  var noiseBuffer = null;
  var muted = loadMuted();
  var lastHitAt = 0;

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
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.96300 * b1 + white * 0.2965164;
      b2 = 0.57000 * b2 + white * 1.0526913;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.1848) * 0.18));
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
        masterGain.gain.value = muted ? 0 : 0.7;
        masterGain.connect(ctx.destination);
        noiseBuffer = createNoiseBuffer(ctx, 1.0);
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
      masterGain.gain.setTargetAtTime(muted ? 0 : 0.7, t, 0.015);
    }
    return muted;
  }

  function toggleMute() {
    var next = !muted;
    setMuted(next);
    if (!next) {
      unlock();
      playUiClick();
    }
    return next;
  }

  /**
   * Non-fatiguing geological pick/laser crunch + soft mineral ping.
   * Rate-limited to 35ms so rapid multi-taps never clip.
   */
  function playMineHit(resonanceRatio, depthTier) {
    if (!ready()) return;
    var nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - lastHitAt < 35) return;
    lastHitAt = nowMs;

    var t = ctx.currentTime;
    var res = Math.max(0, Math.min(1, Number(resonanceRatio) || 0));
    var tier = Math.max(0, Math.min(4, (Number(depthTier) || 1) - 1));
    var pitchJitter = 0.94 + Math.random() * 0.12;

    // 1. Filtered geological crunch burst
    if (noiseBuffer) {
      var src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      src.playbackRate.setValueAtTime(0.85 + Math.random() * 0.3, t);

      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      var baseCut = 550 + Math.random() * 600;
      bp.frequency.setValueAtTime(baseCut, t);
      bp.frequency.exponentialRampToValueAtTime(baseCut * 0.55, t + 0.055);
      bp.Q.setValueAtTime(1.6, t);

      var nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.0001, t);
      nGain.gain.linearRampToValueAtTime(0.09, t + 0.004);
      nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.065);

      src.connect(bp);
      bp.connect(nGain);
      nGain.connect(masterGain);
      src.start(t, Math.random() * 0.4, 0.08);
    }

    // 2. Warm mineral ping scaled gently by resonance and depth tier
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    var baseFreq = (240 + tier * 38 + res * 165) * pitchJitter;
    osc.type = res > 0.65 ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(baseFreq * 1.18, t);
    osc.frequency.exponentialRampToValueAtTime(baseFreq, t + 0.045);

    var vol = 0.075 + res * 0.035;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(vol, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.085);

    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.095);
  }

  /** Ascending crystalline harmonic chime on Resonance tier step-up (1=Surge, 2=Hyper, 3=Overdrive). */
  function playResonanceUp(tier) {
    if (!ready()) return;
    var t = ctx.currentTime;
    var chords = {
      1: [440.0, 554.37, 659.25],
      2: [554.37, 659.25, 880.0],
      3: [659.25, 880.0, 1174.66, 1318.51]
    };
    var notes = chords[tier] || chords[1];
    notes.forEach(function (freq, idx) {
      var start = t + idx * 0.038;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = idx === notes.length - 1 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.11, start + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(start);
      osc.stop(start + 0.24);
    });
  }

  /** Mechanical servo sweep + bright confirmation tone when purchasing a rig upgrade. */
  function playUpgradeBuy() {
    if (!ready()) return;
    var t = ctx.currentTime;

    var servo = ctx.createOscillator();
    var sGain = ctx.createGain();
    servo.type = 'triangle';
    servo.frequency.setValueAtTime(190, t);
    servo.frequency.exponentialRampToValueAtTime(380, t + 0.065);
    sGain.gain.setValueAtTime(0.0001, t);
    sGain.gain.linearRampToValueAtTime(0.1, t + 0.006);
    sGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
    servo.connect(sGain);
    sGain.connect(masterGain);
    servo.start(t);
    servo.stop(t + 0.09);

    [523.25, 783.99].forEach(function (freq, idx) {
      var start = t + 0.04 + idx * 0.045;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.11, start + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(start);
      osc.stop(start + 0.18);
    });
  }

  /** Deep resonant cavern chord + shimmer when advancing Depth tiers. */
  function playDepthUp(depth) {
    if (!ready()) return;
    var t = ctx.currentTime;
    var root = 146.83 * Math.pow(1.06, Math.max(0, (depth || 2) - 2));
    var ratios = [1, 1.5, 2, 2.5, 3];
    ratios.forEach(function (r, idx) {
      var start = t + idx * 0.045;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = idx < 2 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(root * r, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(idx === 0 ? 0.14 : 0.095, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.42);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(start);
      osc.stop(start + 0.44);
    });
  }

  /** Subtle deep-space dual radar ping when a drifting comet enters the starfield. */
  function playCometAlert() {
    if (!ready()) return;
    var t = ctx.currentTime;
    [880, 1174.66].forEach(function (freq, idx) {
      var start = t + idx * 0.11;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.085, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.28);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(start);
      osc.stop(start + 0.3);
    });
  }

  /** Sparkling mineral shower or energetic plasma frenzy chord on comet catch. */
  function playCometCatch(type) {
    if (!ready()) return;
    var t = ctx.currentTime;
    var notes = type === 'plasma'
      ? [392.0, 523.25, 659.25, 783.99, 1046.5, 1318.51]
      : [523.25, 659.25, 783.99, 1046.5, 1318.51];
    notes.forEach(function (freq, idx) {
      var start = t + idx * 0.042;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = type === 'plasma' && idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.12, start + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.32);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(start);
      osc.stop(start + 0.34);
    });
  }

  /** Warm 3-note neon trophy chime for achievements. */
  function playAchievement() {
    if (!ready()) return;
    var t = ctx.currentTime;
    [587.33, 739.99, 987.77].forEach(function (freq, idx) {
      var start = t + idx * 0.055;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.11, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.26);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(start);
      osc.stop(start + 0.28);
    });
  }

  /** Hyperdrive spool-up sweep + quantum arrival chord on Sector Jump prestige. */
  function playWarpJump() {
    if (!ready()) return;
    var t = ctx.currentTime;

    var sweep = ctx.createOscillator();
    var lp = ctx.createBiquadFilter();
    var sGain = ctx.createGain();
    sweep.type = 'sawtooth';
    sweep.frequency.setValueAtTime(110, t);
    sweep.frequency.exponentialRampToValueAtTime(880, t + 0.36);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(360, t);
    lp.frequency.exponentialRampToValueAtTime(2800, t + 0.36);
    sGain.gain.setValueAtTime(0.0001, t);
    sGain.gain.linearRampToValueAtTime(0.13, t + 0.04);
    sGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
    sweep.connect(lp);
    lp.connect(sGain);
    sGain.connect(masterGain);
    sweep.start(t);
    sweep.stop(t + 0.44);

    [440.0, 554.37, 659.25, 880.0, 1108.73].forEach(function (freq, idx) {
      var start = t + 0.24 + idx * 0.04;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.11, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.45);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(start);
      osc.stop(start + 0.48);
    });
  }

  /** Soft telemetry click for header/modal controls. */
  function playUiClick() {
    if (!ready()) return;
    var t = ctx.currentTime;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(620, t);
    osc.frequency.exponentialRampToValueAtTime(860, t + 0.03);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.08, t + 0.004);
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

  window.AMAudio = {
    STORAGE_KEY: STORAGE_KEY,
    unlock: unlock,
    isMuted: isMuted,
    setMuted: setMuted,
    toggleMute: toggleMute,
    playMineHit: playMineHit,
    playResonanceUp: playResonanceUp,
    playUpgradeBuy: playUpgradeBuy,
    playDepthUp: playDepthUp,
    playCometAlert: playCometAlert,
    playCometCatch: playCometCatch,
    playAchievement: playAchievement,
    playWarpJump: playWarpJump,
    playUiClick: playUiClick
  };
})();
