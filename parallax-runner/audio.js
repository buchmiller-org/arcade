/**
 * Parallax Runner — Z-Depth-Filtered Procedural Web Audio Synthesizer
 * Zero-dependency Web Audio API engine exposed as window.PRAudio.
 * Mute preference persisted in localStorage under `arcade.parallax-runner.muted`.
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'arcade.parallax-runner.muted';
  var ctx = null;
  var masterGain = null;
  var depthBus = null;
  var depthFilter = null;
  var dryGain = null;
  var wetGain = null;
  var delayNode = null;
  var feedbackGain = null;
  var noiseBuffer = null;
  var muted = loadMuted();
  var currentDepth = 1;

  // Pulse sequencer state (driven deterministically by fixed timestep)
  var pulseTimer = 0;
  var pulseStep = 0;

  // Pentatonic chime scale for Sync Shard chains
  var SHARD_NOTES = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];

  // Z-Depth acoustic presets: 0=FAR (warm & spacious), 1=MID (balanced), 2=NEAR (crisp & punchy)
  var DEPTH_PRESETS = [
    { cutoff: 780, q: 1.2, wet: 0.28, dry: 0.78 },
    { cutoff: 2500, q: 1.0, wet: 0.12, dry: 0.90 },
    { cutoff: 9200, q: 0.8, wet: 0.03, dry: 1.0 }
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

  function initAudioGraph() {
    if (!ctx || depthBus) return;
    var t = ctx.currentTime;

    masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(muted ? 0 : 0.72, t);
    masterGain.connect(ctx.destination);

    depthBus = ctx.createGain();
    depthBus.gain.setValueAtTime(1.0, t);

    depthFilter = ctx.createBiquadFilter();
    depthFilter.type = 'lowpass';

    dryGain = ctx.createGain();
    wetGain = ctx.createGain();

    delayNode = ctx.createDelay(0.5);
    delayNode.delayTime.setValueAtTime(0.16, t);

    feedbackGain = ctx.createGain();
    feedbackGain.gain.setValueAtTime(0.22, t);

    depthBus.connect(depthFilter);
    depthFilter.connect(dryGain);
    dryGain.connect(masterGain);

    depthFilter.connect(delayNode);
    delayNode.connect(feedbackGain);
    feedbackGain.connect(delayNode);
    delayNode.connect(wetGain);
    wetGain.connect(masterGain);

    noiseBuffer = createNoiseBuffer(ctx, 1.0);
    applyDepthPreset(currentDepth, true);
  }

  function applyDepthPreset(layerIndex, immediate) {
    var idx = Math.max(0, Math.min(2, layerIndex | 0));
    currentDepth = idx;
    if (!ctx || !depthFilter || !dryGain || !wetGain) return;

    var preset = DEPTH_PRESETS[idx];
    var t = ctx.currentTime;
    if (immediate) {
      depthFilter.frequency.setValueAtTime(preset.cutoff, t);
      depthFilter.Q.setValueAtTime(preset.q, t);
      dryGain.gain.setValueAtTime(preset.dry, t);
      wetGain.gain.setValueAtTime(preset.wet, t);
    } else {
      depthFilter.frequency.setTargetAtTime(preset.cutoff, t, 0.045);
      depthFilter.Q.setTargetAtTime(preset.q, t, 0.045);
      dryGain.gain.setTargetAtTime(preset.dry, t, 0.045);
      wetGain.gain.setTargetAtTime(preset.wet, t, 0.045);
    }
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

  function setDepth(layerIndex) {
    applyDepthPreset(layerIndex, false);
  }

  /**
   * Subtle depth-filtered running synth groove driven by the fixed timestep.
   * @param {number} dt - Fixed timestep delta in seconds.
   * @param {number} speedNorm - Normalized speed [0..1].
   * @param {number} layerIndex - Active plane 0=FAR, 1=MID, 2=NEAR.
   */
  function tickPulse(dt, speedNorm, layerIndex) {
    if (typeof document !== 'undefined' && document.hidden) return;
    if (layerIndex !== undefined && layerIndex !== currentDepth) {
      setDepth(layerIndex);
    }
    if (!ready() || !depthBus) return;

    var sp = Math.max(0, Math.min(1, speedNorm || 0));
    var stepInterval = 0.22 - sp * 0.07; // 0.22s -> 0.15s
    pulseTimer += dt;
    if (pulseTimer < stepInterval) return;
    pulseTimer -= stepInterval;

    var step = pulseStep;
    pulseStep = (pulseStep + 1) % 4;
    var t = ctx.currentTime;

    if (step === 0 || step === 2) {
      // Warm sub-bass pulse routed through Z-depth bus
      var osc = ctx.createOscillator();
      var g = ctx.createGain();
      osc.type = step === 0 ? 'triangle' : 'sine';
      var baseFreq = step === 0 ? 74 : 82.4;
      osc.frequency.setValueAtTime(baseFreq, t);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.72, t + 0.085);

      g.gain.setValueAtTime(0.0005, t);
      g.gain.linearRampToValueAtTime(step === 0 ? 0.055 : 0.04, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.095);

      osc.connect(g);
      g.connect(depthBus);
      osc.start(t);
      osc.stop(t + 0.1);
    } else if (noiseBuffer) {
      // Light hi-hat tick: bright on NEAR, softly muffled on FAR via depthBus
      var hat = ctx.createBufferSource();
      hat.buffer = noiseBuffer;

      var hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(3400, t);

      var hg = ctx.createGain();
      hg.gain.setValueAtTime(0.0005, t);
      hg.gain.linearRampToValueAtTime(step === 1 ? 0.032 : 0.044, t + 0.003);
      hg.gain.exponentialRampToValueAtTime(0.0001, t + 0.036);

      hat.connect(hp);
      hp.connect(hg);
      hg.connect(depthBus);
      hat.start(t);
      hat.stop(t + 0.045);
    }
  }

  /** Crisp upward triangle sweep + faint filtered air puff on jump. */
  function jump(layerIndex) {
    if (layerIndex !== undefined) setDepth(layerIndex);
    if (!ready() || !depthBus) return;
    var t = ctx.currentTime;

    var osc = ctx.createOscillator();
    var g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, t);
    osc.frequency.exponentialRampToValueAtTime(520, t + 0.09);

    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.14, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);

    osc.connect(g);
    g.connect(depthBus);
    osc.start(t);
    osc.stop(t + 0.12);

    if (noiseBuffer) {
      var air = ctx.createBufferSource();
      air.buffer = noiseBuffer;
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1400, t);
      bp.Q.setValueAtTime(1.5, t);
      var ag = ctx.createGain();
      ag.gain.setValueAtTime(0.045, t);
      ag.gain.exponentialRampToValueAtTime(0.0001, t + 0.065);
      air.connect(bp);
      bp.connect(ag);
      ag.connect(depthBus);
      air.start(t);
      air.stop(t + 0.075);
    }
  }

  /** Subtle low mechanical landing thud through Z-depth bus. */
  function land(layerIndex) {
    if (layerIndex !== undefined) setDepth(layerIndex);
    if (!ready() || !depthBus) return;
    var t = ctx.currentTime;

    var osc = ctx.createOscillator();
    var g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, t);
    osc.frequency.exponentialRampToValueAtTime(55, t + 0.06);

    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.09, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);

    osc.connect(g);
    g.connect(depthBus);
    osc.start(t);
    osc.stop(t + 0.08);
  }

  /** Pitch-shifted Z-depth zip whoosh when switching between FAR / MID / NEAR. */
  function planeShift(fromLayer, toLayer, midAir) {
    setDepth(toLayer);
    if (!ready() || !depthBus) return;
    var t = ctx.currentTime;
    var goingDeeper = toLayer < fromLayer;

    var osc = ctx.createOscillator();
    var g = ctx.createGain();
    osc.type = goingDeeper ? 'sine' : 'triangle';
    if (goingDeeper) {
      osc.frequency.setValueAtTime(300, t);
      osc.frequency.exponentialRampToValueAtTime(740, t + 0.11);
    } else {
      osc.frequency.setValueAtTime(680, t);
      osc.frequency.exponentialRampToValueAtTime(240, t + 0.11);
    }

    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.13, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);

    osc.connect(g);
    g.connect(depthBus);
    osc.start(t);
    osc.stop(t + 0.14);

    if (noiseBuffer) {
      var n = ctx.createBufferSource();
      n.buffer = noiseBuffer;
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(goingDeeper ? 1100 : 1900, t);
      bp.frequency.exponentialRampToValueAtTime(goingDeeper ? 2400 : 800, t + 0.1);
      bp.Q.setValueAtTime(1.8, t);

      var ng = ctx.createGain();
      ng.gain.setValueAtTime(0.07, t);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);

      n.connect(bp);
      bp.connect(ng);
      ng.connect(depthBus);
      n.start(t);
      n.stop(t + 0.12);
    }

    if (midAir) {
      var shim = ctx.createOscillator();
      var sg = ctx.createGain();
      shim.type = 'sine';
      var base = goingDeeper ? 880 : 660;
      shim.frequency.setValueAtTime(base, t);
      shim.frequency.exponentialRampToValueAtTime(base * 1.5, t + 0.09);
      sg.gain.setValueAtTime(0.001, t);
      sg.gain.linearRampToValueAtTime(0.06, t + 0.006);
      sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      shim.connect(sg);
      sg.connect(depthBus);
      shim.start(t);
      shim.stop(t + 0.13);
    }
  }

  /** Ascending pentatonic crystalline chime on collecting a Sync Shard. */
  function shard(chainCount, layerIndex, isPhaseSync) {
    if (layerIndex !== undefined) setDepth(layerIndex);
    if (!ready() || !depthBus) return;
    var t = ctx.currentTime;
    var idx = Math.max(0, Math.min(SHARD_NOTES.length - 1, chainCount | 0));
    var freq = SHARD_NOTES[idx];

    var osc = ctx.createOscillator();
    var g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.02, t + 0.08);

    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.15, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);

    osc.connect(g);
    g.connect(depthBus);
    osc.start(t);
    osc.stop(t + 0.17);

    if (isPhaseSync) {
      [freq * 1.5, freq * 2].forEach(function (f, i) {
        var start = t + 0.04 + i * 0.035;
        var o2 = ctx.createOscillator();
        var g2 = ctx.createGain();
        o2.type = 'sine';
        o2.frequency.setValueAtTime(f, start);
        g2.gain.setValueAtTime(0.001, start);
        g2.gain.linearRampToValueAtTime(0.11, start + 0.006);
        g2.gain.exponentialRampToValueAtTime(0.0001, start + 0.19);
        o2.connect(g2);
        g2.connect(depthBus);
        o2.start(start);
        o2.stop(start + 0.21);
      });
    }
  }

  /** Dramatic sub-bass drop + band-pass shatter burst straight to masterGain on crash. */
  function crash() {
    if (!ready() || !masterGain) return;
    var t = ctx.currentTime;

    var sub = ctx.createOscillator();
    var subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(160, t);
    sub.frequency.exponentialRampToValueAtTime(36, t + 0.34);

    subGain.gain.setValueAtTime(0.001, t);
    subGain.gain.linearRampToValueAtTime(0.32, t + 0.008);
    subGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);

    sub.connect(subGain);
    subGain.connect(masterGain);
    sub.start(t);
    sub.stop(t + 0.38);

    if (noiseBuffer) {
      var n = ctx.createBufferSource();
      n.buffer = noiseBuffer;
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1900, t);
      bp.frequency.exponentialRampToValueAtTime(260, t + 0.28);
      bp.Q.setValueAtTime(1.2, t);

      var ng = ctx.createGain();
      ng.gain.setValueAtTime(0.24, t);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);

      n.connect(bp);
      bp.connect(ng);
      ng.connect(masterGain);
      n.start(t);
      n.stop(t + 0.32);
    }
  }

  /** Clean subtle UI pip on unmute or start. */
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

  window.PRAudio = {
    STORAGE_KEY: STORAGE_KEY,
    unlock: unlock,
    isMuted: isMuted,
    setMuted: setMuted,
    toggleMute: toggleMute,
    setDepth: setDepth,
    tickPulse: tickPulse,
    jump: jump,
    land: land,
    planeShift: planeShift,
    shard: shard,
    crash: crash,
    uiClick: uiClick
  };
})();
