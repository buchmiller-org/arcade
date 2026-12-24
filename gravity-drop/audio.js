/**
 * Gravity Drop — Procedural Velocity-Reactive Web Audio Synthesizer
 * Zero-dependency Web Audio API engine exposed as window.GDAudio.
 * Mute preference persisted in localStorage under `arcade.gravity-drop.muted`.
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'arcade.gravity-drop.muted';
  var ctx = null;
  var masterGain = null;
  var noiseBuffer = null;
  var muted = loadMuted();

  // Continuous ambience nodes (wind/thruster rush + magnetic field drone)
  var windSrc = null;
  var windFilter = null;
  var windGain = null;
  var droneOsc = null;
  var droneSub = null;
  var droneFilter = null;
  var droneGain = null;

  // Pentatonic scale for gate pass plucks (indexed by multiplier 1..5)
  var GATE_NOTES = [440.0, 523.25, 587.33, 659.25, 783.99];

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
    // Softened pink-ish noise so wind rush sounds smooth rather than harsh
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

  function initAmbienceNodes() {
    if (!ctx || windSrc || !noiseBuffer) return;
    var t = ctx.currentTime;

    // Looping wind / thruster rush
    windSrc = ctx.createBufferSource();
    windSrc.buffer = noiseBuffer;
    windSrc.loop = true;

    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.setValueAtTime(280, t);
    windFilter.Q.setValueAtTime(1.4, t);

    windGain = ctx.createGain();
    windGain.gain.setValueAtTime(0.0001, t);

    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(masterGain);
    windSrc.start(t);

    // Magnetic field hum near Singularity / Repulsor cores
    droneOsc = ctx.createOscillator();
    droneSub = ctx.createOscillator();
    droneFilter = ctx.createBiquadFilter();
    droneGain = ctx.createGain();

    droneOsc.type = 'triangle';
    droneOsc.frequency.setValueAtTime(68, t);
    droneSub.type = 'sine';
    droneSub.frequency.setValueAtTime(102, t);

    droneFilter.type = 'lowpass';
    droneFilter.frequency.setValueAtTime(220, t);

    droneGain.gain.setValueAtTime(0.0001, t);

    droneOsc.connect(droneFilter);
    droneSub.connect(droneFilter);
    droneFilter.connect(droneGain);
    droneGain.connect(masterGain);
    droneOsc.start(t);
    droneSub.start(t);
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
        noiseBuffer = createNoiseBuffer(ctx, 1.5);
        initAmbienceNodes();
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

  function silenceAmbienceImmediate() {
    if (!ctx || !windGain || !droneGain) return;
    var t = ctx.currentTime;
    windGain.gain.setTargetAtTime(0.0001, t, 0.04);
    droneGain.gain.setTargetAtTime(0.0001, t, 0.04);
  }

  function setMuted(val) {
    muted = !!val;
    saveMuted(muted);
    if (ctx && masterGain) {
      var t = ctx.currentTime;
      masterGain.gain.cancelScheduledValues(t);
      masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, t, 0.015);
      if (muted) silenceAmbienceImmediate();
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
   * Smoothly modulate wind rush and magnetic hum based on current physics state.
   * @param {boolean} active - True only while playing and tab visible.
   * @param {number} speedNorm - Normalized fall speed [0..1].
   * @param {boolean} boosting - Whether Risk-Dive is engaged.
   * @param {number} fieldProximity - Gravity core proximity [0..1].
   * @param {number} shearStrength - Shear stream activity [0..1].
   */
  function setAmbience(active, speedNorm, boosting, fieldProximity, shearStrength) {
    if (!ctx || !windGain || !droneGain) return;
    var t = ctx.currentTime;
    if (!active || muted || (typeof document !== 'undefined' && document.hidden)) {
      windGain.gain.setTargetAtTime(0.0001, t, 0.06);
      droneGain.gain.setTargetAtTime(0.0001, t, 0.06);
      return;
    }

    var sp = Math.max(0, Math.min(1, speedNorm || 0));
    var prox = Math.max(0, Math.min(1, fieldProximity || 0));
    var shear = Math.max(0, Math.min(1, shearStrength || 0));

    var targetCutoff = 260 + sp * 890 + (boosting ? 760 : 0) + shear * 240;
    var targetWindGain = 0.024 + sp * 0.048 + (boosting ? 0.036 : 0) + shear * 0.014;

    windFilter.frequency.setTargetAtTime(targetCutoff, t, 0.06);
    windFilter.Q.setTargetAtTime(boosting ? 2.4 : 1.4, t, 0.06);
    windGain.gain.setTargetAtTime(targetWindGain, t, 0.06);

    var targetDroneFreq = 68 + prox * 48;
    var targetDroneGain = prox > 0.02 ? 0.012 + prox * 0.085 : 0.0001;
    droneOsc.frequency.setTargetAtTime(targetDroneFreq, t, 0.06);
    droneSub.frequency.setTargetAtTime(targetDroneFreq * 1.5, t, 0.06);
    droneFilter.frequency.setTargetAtTime(160 + prox * 260, t, 0.06);
    droneGain.gain.setTargetAtTime(targetDroneGain, t, 0.06);
  }

  /** Clean ascending pentatonic pluck on passing through a barrier gate. */
  function gatePass(multiplier, isDiving) {
    if (!ready()) return;
    var t = ctx.currentTime;
    var idx = Math.max(0, Math.min(GATE_NOTES.length - 1, (multiplier || 1) - 1));
    var freq = GATE_NOTES[idx];

    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.03, t + 0.07);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.14, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);

    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.14);

    if (isDiving) {
      var shim = ctx.createOscillator();
      var shimGain = ctx.createGain();
      shim.type = 'sine';
      shim.frequency.setValueAtTime(freq * 2, t);
      shimGain.gain.setValueAtTime(0.001, t);
      shimGain.gain.linearRampToValueAtTime(0.055, t + 0.004);
      shimGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
      shim.connect(shimGain);
      shimGain.connect(masterGain);
      shim.start(t);
      shim.stop(t + 0.1);
    }
  }

  /** Electric zap + rising sparkle chirp on a Near-Miss Graze. */
  function graze(multiplier) {
    if (!ready()) return;
    var t = ctx.currentTime;
    var multScale = 1 + Math.max(0, Math.min(4, (multiplier || 1) - 1)) * 0.12;

    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(680 * multScale, t);
    osc.frequency.exponentialRampToValueAtTime(1480 * multScale, t + 0.085);

    var filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1600 * multScale, t);
    filter.Q.setValueAtTime(2.2, t);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.15, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.12);

    if (noiseBuffer) {
      var n = ctx.createBufferSource();
      n.buffer = noiseBuffer;
      var hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(2600, t);
      var nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.08, t);
      nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
      n.connect(hp);
      hp.connect(nGain);
      nGain.connect(masterGain);
      n.start(t);
      n.stop(t + 0.05);
    }
  }

  /** Bright 2-note overvelocity chime when stepping up to x2..x5. */
  function multUp(multiplier) {
    if (!ready()) return;
    var t = ctx.currentTime;
    var base = 523.25 * (1 + Math.max(0, (multiplier || 2) - 2) * 0.12);
    [base, base * 1.5].forEach(function (freq, idx) {
      var start = t + idx * 0.045;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.14, start + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(start);
      osc.stop(start + 0.17);
    });
  }

  /** Dual detuned phase-warp chord when crossing a Polarity Inverter Ring. */
  function phaseInvert() {
    if (!ready()) return;
    var t = ctx.currentTime;
    [330, 495].forEach(function (freq, idx) {
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * (idx === 0 ? 1.65 : 0.72), t + 0.2);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.13, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);

      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  /** Resonant magnetic pulse on touching a Gravity Core boundary. */
  function coreDeflect(isRepulsor) {
    if (!ready()) return;
    var t = ctx.currentTime;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isRepulsor ? 180 : 320, t);
    osc.frequency.exponentialRampToValueAtTime(isRepulsor ? 420 : 140, t + 0.12);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.18, t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);

    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.15);
  }

  /** Sub-bass drop + filtered crystal-shatter burst on crash. */
  function crash() {
    silenceAmbienceImmediate();
    if (!ready()) return;
    var t = ctx.currentTime;

    var sub = ctx.createOscillator();
    var subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(150, t);
    sub.frequency.exponentialRampToValueAtTime(36, t + 0.34);

    subGain.gain.setValueAtTime(0.001, t);
    subGain.gain.linearRampToValueAtTime(0.32, t + 0.01);
    subGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);

    sub.connect(subGain);
    subGain.connect(masterGain);
    sub.start(t);
    sub.stop(t + 0.38);

    if (noiseBuffer) {
      var n = ctx.createBufferSource();
      n.buffer = noiseBuffer;
      var lp = ctx.createBiquadFilter();
      lp.type = 'bandpass';
      lp.frequency.setValueAtTime(1800, t);
      lp.frequency.exponentialRampToValueAtTime(280, t + 0.28);
      lp.Q.setValueAtTime(1.1, t);
      var nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.24, t);
      nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      n.connect(lp);
      lp.connect(nGain);
      nGain.connect(masterGain);
      n.start(t);
      n.stop(t + 0.32);
    }
  }

  /** Clean subtle UI pip when toggling audio or starting. */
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
      if (document.hidden) silenceAmbienceImmediate();
    });
  }

  window.GDAudio = {
    STORAGE_KEY: STORAGE_KEY,
    unlock: unlock,
    isMuted: isMuted,
    setMuted: setMuted,
    toggleMute: toggleMute,
    setAmbience: setAmbience,
    gatePass: gatePass,
    graze: graze,
    multUp: multUp,
    phaseInvert: phaseInvert,
    coreDeflect: coreDeflect,
    crash: crash,
    uiClick: uiClick
  };
})();
