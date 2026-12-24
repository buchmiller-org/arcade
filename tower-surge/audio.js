/* ============================================
   Tower Surge — Procedural Turret & Tactical Audio
   Zero-dependency Web Audio synthesizer (TS.Audio)
   Mute persisted under arcade.tower-surge.muted
   ============================================ */
window.TS = window.TS || {};

(function () {
  'use strict';

  var STORAGE_KEY = 'arcade.tower-surge.muted';
  var ctx = null;
  var masterGain = null;
  var busFilter = null;
  var noiseBuffer = null;
  var muted = loadMuted();
  var lastPlayed = {};

  function loadMuted() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw === null) return false;
      return raw === 'true' || JSON.parse(raw) === true;
    } catch (_e) {
      return false;
    }
  }

  function saveMuted(val) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Boolean(val)));
    } catch (_e) {}
  }

  function createNoiseBuffer(audioCtx, duration) {
    var length = Math.floor(audioCtx.sampleRate * duration);
    var buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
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
        var t = ctx.currentTime;
        masterGain = ctx.createGain();
        masterGain.gain.setValueAtTime(muted ? 0 : 0.6, t);
        masterGain.connect(ctx.destination);

        busFilter = ctx.createBiquadFilter();
        busFilter.type = 'lowpass';
        busFilter.frequency.setValueAtTime(6200, t);
        busFilter.Q.setValueAtTime(0.6, t);
        busFilter.connect(masterGain);

        noiseBuffer = createNoiseBuffer(ctx, 0.5);
      } catch (_e) {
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
    return Boolean(ctx && busFilter && ctx.state === 'running');
  }

  function throttled(key, minMs) {
    var now = performance.now();
    if (lastPlayed[key] && now - lastPlayed[key] < minMs) return true;
    lastPlayed[key] = now;
    return false;
  }

  function isMuted() { return muted; }

  function setMuted(val) {
    muted = Boolean(val);
    saveMuted(muted);
    if (ctx && masterGain) {
      var t = ctx.currentTime;
      masterGain.gain.cancelScheduledValues(t);
      masterGain.gain.setTargetAtTime(muted ? 0 : 0.6, t, 0.015);
    }
    return muted;
  }

  function toggleMute() {
    return setMuted(!muted);
  }

  function playTone(opts) {
    var start = opts.start !== undefined ? opts.start : ctx.currentTime;
    var dur = opts.dur || 0.1;
    var type = opts.type || 'sine';
    var freq = opts.freq || 440;
    var endFreq = opts.endFreq !== undefined ? opts.endFreq : freq;
    var gainVal = opts.gain !== undefined ? opts.gain : 0.1;
    var attack = opts.attack !== undefined ? opts.attack : 0.004;

    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(24, endFreq), start + dur);
    }

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(gainVal, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    if (opts.filterType && opts.filterFreq) {
      var flt = ctx.createBiquadFilter();
      flt.type = opts.filterType;
      flt.frequency.setValueAtTime(opts.filterFreq, start);
      if (opts.filterQ) flt.Q.setValueAtTime(opts.filterQ, start);
      osc.connect(flt);
      flt.connect(gain);
    } else {
      osc.connect(gain);
    }
    gain.connect(busFilter);

    osc.start(start);
    osc.stop(start + dur + 0.02);
  }

  function playNoise(opts) {
    if (!noiseBuffer) return;
    var start = opts.start !== undefined ? opts.start : ctx.currentTime;
    var dur = opts.dur || 0.12;
    var gainVal = opts.gain !== undefined ? opts.gain : 0.08;

    var src = ctx.createBufferSource();
    src.buffer = noiseBuffer;

    var flt = ctx.createBiquadFilter();
    flt.type = opts.filterType || 'bandpass';
    flt.frequency.setValueAtTime(opts.freq || 1400, start);
    if (opts.endFreq) {
      flt.frequency.exponentialRampToValueAtTime(Math.max(60, opts.endFreq), start + dur);
    }
    flt.Q.setValueAtTime(opts.q || 1.2, start);

    var gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(gainVal, start + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    src.connect(flt);
    flt.connect(gain);
    gain.connect(busFilter);

    src.start(start);
    src.stop(start + dur + 0.02);
  }

  /* ---- Turret Signatures ---- */
  function playTowerFire(type) {
    if (!ready()) return;
    var t = ctx.currentTime;

    if (type === 'pulse') {
      if (throttled('pulse', 55)) return;
      playTone({ start: t, dur: 0.075, type: 'triangle', freq: 880, endFreq: 300, gain: 0.06 });
      playTone({ start: t, dur: 0.055, type: 'sine', freq: 1320, endFreq: 540, gain: 0.03 });
    } else if (type === 'spark') {
      if (throttled('spark', 45)) return;
      playTone({ start: t, dur: 0.045, type: 'square', freq: 1500, endFreq: 640, gain: 0.035, filterType: 'bandpass', filterFreq: 1800, filterQ: 1.8 });
      playNoise({ start: t, dur: 0.03, filterType: 'highpass', freq: 2600, gain: 0.03 });
    } else if (type === 'nova') {
      if (throttled('nova', 90)) return;
      playTone({ start: t, dur: 0.16, type: 'sawtooth', freq: 210, endFreq: 65, gain: 0.085, filterType: 'lowpass', filterFreq: 750 });
      playTone({ start: t, dur: 0.14, type: 'sine', freq: 140, endFreq: 48, gain: 0.1 });
    } else if (type === 'cryo') {
      if (throttled('cryo', 120)) return;
      playTone({ start: t, dur: 0.2, type: 'sine', freq: 1046.5, endFreq: 1174.66, gain: 0.055, attack: 0.01 });
      playTone({ start: t + 0.02, dur: 0.22, type: 'triangle', freq: 1568, endFreq: 1760, gain: 0.035, attack: 0.01, filterType: 'highpass', filterFreq: 900 });
    }
  }

  function playNovaBlast() {
    if (!ready() || throttled('novaBlast', 90)) return;
    var t = ctx.currentTime;
    playNoise({ start: t, dur: 0.16, filterType: 'lowpass', freq: 900, endFreq: 180, gain: 0.1 });
    playTone({ start: t, dur: 0.16, type: 'sine', freq: 120, endFreq: 42, gain: 0.11 });
  }

  function playEnemyKill(type) {
    if (!ready() || throttled('kill_' + (type || 'glitch'), 45)) return;
    var t = ctx.currentTime;
    if (type === 'titan') {
      playNoise({ start: t, dur: 0.28, filterType: 'lowpass', freq: 1200, endFreq: 160, gain: 0.14 });
      playTone({ start: t, dur: 0.24, type: 'sawtooth', freq: 160, endFreq: 48, gain: 0.12, filterType: 'lowpass', filterFreq: 600 });
    } else {
      var pitch = type === 'swarm' ? 680 : type === 'phantom' ? 520 : 420;
      playTone({ start: t, dur: 0.085, type: 'triangle', freq: pitch, endFreq: 140, gain: 0.055 });
      playNoise({ start: t, dur: 0.06, filterType: 'bandpass', freq: 1500, endFreq: 400, gain: 0.045 });
    }
  }

  /* ---- Tactical Actions ---- */
  function playPlace() {
    if (!ready()) return;
    var t = ctx.currentTime;
    playTone({ start: t, dur: 0.05, type: 'triangle', freq: 420, endFreq: 620, gain: 0.09 });
    playTone({ start: t + 0.04, dur: 0.07, type: 'sine', freq: 760, endFreq: 960, gain: 0.08 });
  }

  function playUpgrade() {
    if (!ready()) return;
    var t = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach(function (f, i) {
      playTone({ start: t + i * 0.05, dur: 0.14, type: 'triangle', freq: f, gain: 0.085 });
    });
  }

  function playSell() {
    if (!ready()) return;
    var t = ctx.currentTime;
    playTone({ start: t, dur: 0.08, type: 'triangle', freq: 660, endFreq: 440, gain: 0.08 });
    playTone({ start: t + 0.06, dur: 0.1, type: 'sine', freq: 440, endFreq: 330, gain: 0.075 });
  }

  function playWaveStart(isBoss) {
    if (!ready()) return;
    var t = ctx.currentTime;
    if (isBoss) {
      playTone({ start: t, dur: 0.18, type: 'sawtooth', freq: 164.81, endFreq: 146.83, gain: 0.09, filterType: 'lowpass', filterFreq: 700 });
      playTone({ start: t + 0.2, dur: 0.32, type: 'sawtooth', freq: 220, endFreq: 196, gain: 0.1, filterType: 'lowpass', filterFreq: 850 });
      playTone({ start: t + 0.2, dur: 0.34, type: 'sine', freq: 110, endFreq: 82.41, gain: 0.11 });
    } else {
      playTone({ start: t, dur: 0.14, type: 'triangle', freq: 329.63, endFreq: 440, gain: 0.085 });
      playTone({ start: t + 0.09, dur: 0.2, type: 'sine', freq: 523.25, endFreq: 659.25, gain: 0.08 });
    }
  }

  function playWaveClear() {
    if (!ready()) return;
    var t = ctx.currentTime;
    [392.0, 493.88, 587.33, 783.99].forEach(function (f, i) {
      playTone({ start: t + i * 0.06, dur: 0.2, type: 'sine', freq: f, gain: 0.085 });
    });
  }

  function playCoreHit() {
    if (!ready() || throttled('coreHit', 90)) return;
    var t = ctx.currentTime;
    playTone({ start: t, dur: 0.18, type: 'sawtooth', freq: 185, endFreq: 75, gain: 0.12, filterType: 'lowpass', filterFreq: 620 });
    playNoise({ start: t, dur: 0.12, filterType: 'bandpass', freq: 900, endFreq: 250, gain: 0.09 });
  }

  function playGameOver() {
    if (!ready()) return;
    var t = ctx.currentTime;
    playTone({ start: t, dur: 0.35, type: 'sawtooth', freq: 280, endFreq: 110, gain: 0.1, filterType: 'lowpass', filterFreq: 800 });
    playTone({ start: t + 0.24, dur: 0.45, type: 'sine', freq: 180, endFreq: 64, gain: 0.12 });
    playNoise({ start: t + 0.15, dur: 0.4, filterType: 'lowpass', freq: 900, endFreq: 200, gain: 0.08 });
  }

  function playUiClick() {
    if (!ready() || throttled('ui', 30)) return;
    var t = ctx.currentTime;
    playTone({ start: t, dur: 0.04, type: 'triangle', freq: 720, endFreq: 980, gain: 0.05 });
  }

  TS.Audio = {
    unlock: unlock,
    isMuted: isMuted,
    setMuted: setMuted,
    toggleMute: toggleMute,
    playTowerFire: playTowerFire,
    playNovaBlast: playNovaBlast,
    playEnemyKill: playEnemyKill,
    playPlace: playPlace,
    playUpgrade: playUpgrade,
    playSell: playSell,
    playWaveStart: playWaveStart,
    playWaveClear: playWaveClear,
    playCoreHit: playCoreHit,
    playGameOver: playGameOver,
    playUiClick: playUiClick
  };
})();
