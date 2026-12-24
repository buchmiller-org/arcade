/**
 * Starfield Survivor — Procedural Web Audio Synthesizer
 * Zero-dependency Web Audio API engine exposed as window.SSAudio.
 * Mute preference persisted in localStorage under `arcade.starfield-survivor.muted`.
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'arcade.starfield-survivor.muted';
  var ctx = null;
  var masterGain = null;
  var noiseBuffer = null;
  var muted = loadMuted();

  // Continuous thruster hum nodes
  var thrustSrc = null;
  var thrustFilter = null;
  var thrustGain = null;
  var subOsc = null;
  var subFilter = null;
  var subGain = null;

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

  function initThrusterNodes() {
    if (!ctx || thrustSrc || !noiseBuffer) return;
    var t = ctx.currentTime;

    thrustSrc = ctx.createBufferSource();
    thrustSrc.buffer = noiseBuffer;
    thrustSrc.loop = true;

    thrustFilter = ctx.createBiquadFilter();
    thrustFilter.type = 'lowpass';
    thrustFilter.frequency.setValueAtTime(220, t);
    thrustFilter.Q.setValueAtTime(1.2, t);

    thrustGain = ctx.createGain();
    thrustGain.gain.setValueAtTime(0.0001, t);

    thrustSrc.connect(thrustFilter);
    thrustFilter.connect(thrustGain);
    thrustGain.connect(masterGain);
    thrustSrc.start(t);

    subOsc = ctx.createOscillator();
    subOsc.type = 'triangle';
    subOsc.frequency.setValueAtTime(58, t);

    subFilter = ctx.createBiquadFilter();
    subFilter.type = 'lowpass';
    subFilter.frequency.setValueAtTime(160, t);

    subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.0001, t);

    subOsc.connect(subFilter);
    subFilter.connect(subGain);
    subGain.connect(masterGain);
    subOsc.start(t);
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
        noiseBuffer = createNoiseBuffer(ctx, 1.5);
        initThrusterNodes();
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

  function silenceThrusterImmediate() {
    if (!ctx || !thrustGain || !subGain) return;
    var t = ctx.currentTime;
    thrustGain.gain.setTargetAtTime(0.0001, t, 0.04);
    subGain.gain.setTargetAtTime(0.0001, t, 0.04);
  }

  function setMuted(val) {
    muted = !!val;
    saveMuted(muted);
    if (ctx && masterGain) {
      var t = ctx.currentTime;
      masterGain.gain.cancelScheduledValues(t);
      masterGain.gain.setTargetAtTime(muted ? 0 : 0.7, t, 0.015);
      if (muted) silenceThrusterImmediate();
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

  /**
   * Modulate continuous thruster hum by movement speed, slow-mo, and phase dash.
   */
  function setThruster(active, speedNorm, slowMo, dashing) {
    if (!ctx || !thrustGain || !subGain) return;
    var t = ctx.currentTime;
    if (!active || muted || (typeof document !== 'undefined' && document.hidden)) {
      thrustGain.gain.setTargetAtTime(0.0001, t, 0.06);
      subGain.gain.setTargetAtTime(0.0001, t, 0.06);
      return;
    }

    var sp = Math.max(0, Math.min(1, speedNorm || 0));
    var slowFactor = slowMo ? 0.55 : 1;
    var dashBoost = dashing ? 1 : 0;

    var cutoff = (200 + sp * 480 + dashBoost * 920) * slowFactor;
    var noiseVol = 0.014 + sp * 0.032 + dashBoost * 0.045;
    var subFreq = (56 + sp * 34 + dashBoost * 40) * (slowMo ? 0.8 : 1);
    var subVol = 0.012 + sp * 0.025 + dashBoost * 0.028;

    thrustFilter.frequency.setTargetAtTime(cutoff, t, 0.06);
    thrustGain.gain.setTargetAtTime(noiseVol, t, 0.06);
    subOsc.frequency.setTargetAtTime(subFreq, t, 0.06);
    subFilter.frequency.setTargetAtTime(140 + sp * 110 + dashBoost * 160, t, 0.06);
    subGain.gain.setTargetAtTime(subVol, t, 0.06);
  }

  /** Electric crackle spark on near-miss graze, rising in pitch over rapid chains. */
  function graze(chain) {
    if (!ready()) return;
    var t = ctx.currentTime;
    var c = Math.max(1, Math.min(8, chain || 1));
    var mult = 1 + (c - 1) * 0.095;

    var osc = ctx.createOscillator();
    var filter = ctx.createBiquadFilter();
    var gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(760 * mult, t);
    osc.frequency.exponentialRampToValueAtTime(1680 * mult, t + 0.075);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1750 * mult, t);
    filter.Q.setValueAtTime(2.6, t);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.14, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.095);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.11);

    if (noiseBuffer) {
      var n = ctx.createBufferSource();
      n.buffer = noiseBuffer;
      var hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(3000, t);
      var nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.085, t);
      nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
      n.connect(hp);
      hp.connect(nGain);
      nGain.connect(masterGain);
      n.start(t);
      n.stop(t + 0.055);
    }
  }

  /** Bright two-note cyan harmonic chime when Surge hits 100%. */
  function surgeReady() {
    if (!ready()) return;
    var t = ctx.currentTime;
    var notes = [659.25, 987.77];
    notes.forEach(function (freq, idx) {
      var start = t + idx * 0.055;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.16, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(start);
      osc.stop(start + 0.24);
    });
  }

  /** Deep sub-bass drop + electric shockwave sweep + crystalline cascade on EMP Phase Dash. */
  function empDash(vaporizedCount) {
    if (!ready()) return;
    var t = ctx.currentTime;

    var sub = ctx.createOscillator();
    var subG = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(155, t);
    sub.frequency.exponentialRampToValueAtTime(34, t + 0.34);
    subG.gain.setValueAtTime(0.001, t);
    subG.gain.linearRampToValueAtTime(0.32, t + 0.01);
    subG.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
    sub.connect(subG);
    subG.connect(masterGain);
    sub.start(t);
    sub.stop(t + 0.4);

    if (noiseBuffer) {
      var n = ctx.createBufferSource();
      n.buffer = noiseBuffer;
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2400, t);
      bp.frequency.exponentialRampToValueAtTime(320, t + 0.28);
      bp.Q.setValueAtTime(1.6, t);
      var nG = ctx.createGain();
      nG.gain.setValueAtTime(0.24, t);
      nG.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      n.connect(bp);
      bp.connect(nG);
      nG.connect(masterGain);
      n.start(t);
      n.stop(t + 0.32);
    }

    var hits = Math.min(5, vaporizedCount || 0);
    for (var i = 0; i < hits; i++) {
      var start = t + 0.03 + i * 0.035;
      var chime = ctx.createOscillator();
      var cG = ctx.createGain();
      chime.type = 'sine';
      chime.frequency.setValueAtTime(784 + i * 165, start);
      cG.gain.setValueAtTime(0.001, start);
      cG.gain.linearRampToValueAtTime(0.09, start + 0.005);
      cG.gain.exponentialRampToValueAtTime(0.0001, start + 0.14);
      chime.connect(cG);
      cG.connect(masterGain);
      chime.start(start);
      chime.stop(start + 0.15);
    }
  }

  /** Short radar lock-on ping when a Laser Beam or Comet Lance begins telegraphing. */
  function telegraphPing(isBeam) {
    if (!ready()) return;
    var t = ctx.currentTime;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = isBeam ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(isBeam ? 1120 : 880, t);
    osc.frequency.exponentialRampToValueAtTime(isBeam ? 1380 : 1040, t + 0.06);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.055, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.085);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.095);
  }

  /** Crisp plasma discharge when a Laser Beam fires. */
  function laserFire() {
    if (!ready()) return;
    var t = ctx.currentTime;
    var osc = ctx.createOscillator();
    var filter = ctx.createBiquadFilter();
    var gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(420, t);
    osc.frequency.exponentialRampToValueAtTime(110, t + 0.18);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2200, t);
    filter.frequency.exponentialRampToValueAtTime(400, t + 0.18);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.14, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.22);
  }

  /** Resonant gravity pop when a Gravity Mine bursts into radial shards. */
  function mineDetonate() {
    if (!ready()) return;
    var t = ctx.currentTime;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(240, t);
    osc.frequency.exponentialRampToValueAtTime(62, t + 0.22);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.18, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.25);
  }

  /** Distinct pickup chime per power-up type. */
  function powerUp(type) {
    if (!ready()) return;
    var t = ctx.currentTime;
    var seq = type === 'shield'
      ? [440, 554.37, 659.25]
      : type === 'health'
        ? [523.25, 659.25, 783.99]
        : [587.33, 440, 659.25];
    seq.forEach(function (freq, idx) {
      var start = t + idx * 0.045;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = type === 'slow_mo' ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.13, start + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(start);
      osc.stop(start + 0.17);
    });
  }

  /** Metallic cyan deflection tone when Shield absorbs a hit. */
  function shieldBlock() {
    if (!ready()) return;
    var t = ctx.currentTime;
    [520, 780].forEach(function (freq, idx) {
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.65, t + 0.15);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.16, t + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(t);
      osc.stop(t + 0.18);
    });
  }

  /** Punchy hull impact thud + short static crunch. */
  function hullHit() {
    if (!ready()) return;
    var t = ctx.currentTime;
    var sub = ctx.createOscillator();
    var subG = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(140, t);
    sub.frequency.exponentialRampToValueAtTime(42, t + 0.22);
    subG.gain.setValueAtTime(0.001, t);
    subG.gain.linearRampToValueAtTime(0.28, t + 0.008);
    subG.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    sub.connect(subG);
    subG.connect(masterGain);
    sub.start(t);
    sub.stop(t + 0.27);

    if (noiseBuffer) {
      var n = ctx.createBufferSource();
      n.buffer = noiseBuffer;
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(950, t);
      var nG = ctx.createGain();
      nG.gain.setValueAtTime(0.18, t);
      nG.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      n.connect(bp);
      bp.connect(nG);
      nG.connect(masterGain);
      n.start(t);
      n.stop(t + 0.18);
    }
  }

  /** Dramatic sci-fi hull-breach power-down sweep + explosion bursts. */
  function hullBreach() {
    silenceThrusterImmediate();
    if (!ready()) return;
    var t = ctx.currentTime;

    var sweep = ctx.createOscillator();
    var sG = ctx.createGain();
    sweep.type = 'sawtooth';
    sweep.frequency.setValueAtTime(340, t);
    sweep.frequency.exponentialRampToValueAtTime(38, t + 0.65);

    var lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1400, t);
    lp.frequency.exponentialRampToValueAtTime(140, t + 0.65);

    sG.gain.setValueAtTime(0.001, t);
    sG.gain.linearRampToValueAtTime(0.24, t + 0.015);
    sG.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);

    sweep.connect(lp);
    lp.connect(sG);
    sG.connect(masterGain);
    sweep.start(t);
    sweep.stop(t + 0.72);

    if (noiseBuffer) {
      [0, 0.18, 0.36].forEach(function (offset, idx) {
        var n = ctx.createBufferSource();
        n.buffer = noiseBuffer;
        var f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.setValueAtTime(1500 - idx * 350, t + offset);
        var g = ctx.createGain();
        g.gain.setValueAtTime(0.22 - idx * 0.04, t + offset);
        g.gain.exponentialRampToValueAtTime(0.0001, t + offset + 0.28);
        n.connect(f);
        f.connect(g);
        g.connect(masterGain);
        n.start(t + offset);
        n.stop(t + offset + 0.3);
      });
    }
  }

  /** Rising 2-note wave escalation cue. */
  function waveUp() {
    if (!ready()) return;
    var t = ctx.currentTime;
    [392.0, 523.25].forEach(function (freq, idx) {
      var start = t + idx * 0.07;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.11, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.18);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(start);
      osc.stop(start + 0.2);
    });
  }

  /** Subtle UI pip when toggling audio or starting. */
  function uiClick() {
    if (!ready()) return;
    var t = ctx.currentTime;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(620, t);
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

  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) silenceThrusterImmediate();
    });
  }

  window.SSAudio = {
    STORAGE_KEY: STORAGE_KEY,
    unlock: unlock,
    isMuted: isMuted,
    setMuted: setMuted,
    toggleMute: toggleMute,
    setThruster: setThruster,
    graze: graze,
    surgeReady: surgeReady,
    empDash: empDash,
    telegraphPing: telegraphPing,
    laserFire: laserFire,
    mineDetonate: mineDetonate,
    powerUp: powerUp,
    shieldBlock: shieldBlock,
    hullHit: hullHit,
    hullBreach: hullBreach,
    waveUp: waveUp,
    uiClick: uiClick
  };
})();
