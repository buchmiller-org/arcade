/**
 * Warp Chess — Procedural Web Audio Synthesizer
 * Zero-dependency Web Audio API engine exposed as window.WC.Audio.
 * Mute state persisted in localStorage under `arcade.warp-chess.muted`.
 */
(function () {
  'use strict';

  const WC = (window.WC = window.WC || {});
  const STORAGE_KEY = 'arcade.warp-chess.muted';

  let ctx = null;
  let masterGain = null;
  let noiseBuffer = null;
  let muted = loadMuted();

  function loadMuted() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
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
    const sampleRate = audioCtx.sampleRate;
    const length = Math.floor(sampleRate * duration);
    const buffer = audioCtx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.1;
      b2 = 0.95 * b2 + white * 0.3;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.45) * 0.7));
    }
    return buffer;
  }

  function unlock() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctx) {
      try {
        ctx = new AudioCtx();
        masterGain = ctx.createGain();
        masterGain.gain.value = muted ? 0 : 0.75;
        masterGain.connect(ctx.destination);
        noiseBuffer = createNoiseBuffer(ctx, 1.4);
      } catch (e) {
        return null;
      }
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function ready() {
    if (muted) return false;
    if (!ctx) unlock();
    if (!ctx) return false;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return true;
  }

  function isMuted() {
    return muted;
  }

  function setMuted(val) {
    muted = !!val;
    saveMuted(muted);
    if (ctx && masterGain) {
      const t = ctx.currentTime;
      masterGain.gain.cancelScheduledValues(t);
      masterGain.gain.setTargetAtTime(muted ? 0 : 0.75, t, 0.015);
    }
    return muted;
  }

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    if (!next) {
      unlock();
      blip('ui');
    }
    return next;
  }

  /** Subtle crystal tap on piece selection. */
  function select() {
    if (!ready()) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(720, t);
    osc.frequency.exponentialRampToValueAtTime(980, t + 0.035);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.08, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.05);
  }

  /** Warm woody-crystal tap for standard moves. */
  function move() {
    if (!ready()) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(240, t);
    osc.frequency.exponentialRampToValueAtTime(115, t + 0.065);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.22, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.08);
  }

  /** Crisp impact strike for captures. */
  function capture() {
    if (!ready()) return;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(320, t);
    osc.frequency.exponentialRampToValueAtTime(74, t + 0.11);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.28, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.13);

    if (noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1800, t);
      filter.Q.value = 1.6;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.18, t);
      nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.065);
      n.connect(filter);
      filter.connect(nGain);
      nGain.connect(masterGain);
      n.start(t);
      n.stop(t + 0.07);
    }
  }

  /** Harmonic portal whoosh + shimmer, plus sub-bass telefrag shock if capturing on exit. */
  function warp(isTelefrag) {
    if (!ready()) return;
    const t = ctx.currentTime;

    // FM spatial shimmer sweep
    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    const gain = ctx.createGain();

    carrier.type = 'sine';
    mod.type = 'sine';
    carrier.frequency.setValueAtTime(340, t);
    carrier.frequency.exponentialRampToValueAtTime(1260, t + 0.16);
    carrier.frequency.exponentialRampToValueAtTime(620, t + 0.42);
    mod.frequency.setValueAtTime(190, t);
    modGain.gain.setValueAtTime(240, t);
    modGain.gain.exponentialRampToValueAtTime(40, t + 0.4);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.2, t + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.44);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(gain);
    gain.connect(masterGain);
    mod.start(t);
    carrier.start(t);
    mod.stop(t + 0.45);
    carrier.stop(t + 0.45);

    // Filtered noise whoosh
    if (noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(420, t);
      filter.frequency.exponentialRampToValueAtTime(2400, t + 0.18);
      filter.frequency.exponentialRampToValueAtTime(650, t + 0.42);
      filter.Q.value = 3.0;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, t);
      nGain.gain.linearRampToValueAtTime(0.16, t + 0.06);
      nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.44);
      n.connect(filter);
      filter.connect(nGain);
      nGain.connect(masterGain);
      n.start(t);
      n.stop(t + 0.45);
    }

    // Harmonic exit sparkle + telefrag impact
    if (isTelefrag) {
      const impactTime = t + 0.22;
      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(140, impactTime);
      sub.frequency.exponentialRampToValueAtTime(36, impactTime + 0.24);
      subGain.gain.setValueAtTime(0.001, impactTime);
      subGain.gain.linearRampToValueAtTime(0.36, impactTime + 0.01);
      subGain.gain.exponentialRampToValueAtTime(0.0001, impactTime + 0.25);
      sub.connect(subGain);
      subGain.connect(masterGain);
      sub.start(impactTime);
      sub.stop(impactTime + 0.26);
    }
  }

  /** Phase-blocked buzz when exit portal is shielded. */
  function fizzle() {
    if (!ready()) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190, t);
    osc.frequency.linearRampToValueAtTime(125, t + 0.14);
    gain.gain.setValueAtTime(0.1, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.17);
  }

  /** Warning chord on Check. */
  function check() {
    if (!ready()) return;
    const t = ctx.currentTime;
    [523.25, 739.99].forEach((freq, idx) => {
      const start = t + idx * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.16, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.24);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(start);
      osc.stop(start + 0.25);
    });
  }

  /** Victory / puzzle / draw / defeat synth stingers. */
  function fanfare(kind) {
    if (!ready()) return;
    const t = ctx.currentTime;

    let notes;
    if (kind === 'defeat') {
      notes = [
        { f: 392.0, delay: 0.0, dur: 0.16 },
        { f: 349.23, delay: 0.14, dur: 0.16 },
        { f: 311.13, delay: 0.28, dur: 0.2 },
        { f: 261.63, delay: 0.44, dur: 0.48 },
      ];
    } else if (kind === 'draw') {
      notes = [
        { f: 440.0, delay: 0.0, dur: 0.14 },
        { f: 440.0, delay: 0.16, dur: 0.28 },
      ];
    } else {
      notes = [
        { f: 392.0, delay: 0.0, dur: 0.11 },
        { f: 493.88, delay: 0.09, dur: 0.11 },
        { f: 587.33, delay: 0.18, dur: 0.11 },
        { f: 783.99, delay: 0.27, dur: 0.42 },
      ];
    }

    notes.forEach((n) => {
      const start = t + n.delay;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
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

  /** Crisp UI blips ('ui' | 'mode' | 'undo'). */
  function blip(kind) {
    if (!ready()) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    if (kind === 'undo') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, t);
      osc.frequency.exponentialRampToValueAtTime(420, t + 0.06);
    } else if (kind === 'mode') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, t);
      osc.frequency.exponentialRampToValueAtTime(780, t + 0.065);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(640, t);
      osc.frequency.exponentialRampToValueAtTime(920, t + 0.045);
    }
    gain.gain.setValueAtTime(0.09, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.08);
  }

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    const onFirstGesture = () => unlock();
    window.addEventListener('pointerdown', onFirstGesture, { passive: true });
    window.addEventListener('keydown', onFirstGesture, { passive: true });
  }

  WC.Audio = {
    STORAGE_KEY,
    unlock,
    isMuted,
    setMuted,
    toggleMute,
    select,
    move,
    capture,
    warp,
    fizzle,
    check,
    fanfare,
    blip,
  };
})();
