/**
 * Neon Snake — Procedural Web Audio Synthesizer
 * Zero-dependency Web Audio API sound engine. Exposed as window.NS.Audio.
 *
 * Features:
 *   - Lazy AudioContext initialization on first user gesture (autoplay policy compliant)
 *   - Mute state persisted in localStorage under `arcade.neon-snake.muted`
 *   - Speed-reactive pulsing 8-step synthwave bassline & percussive tick tied to tickMs
 *   - Combo-pitched food arpeggios, Overclock Gold chord, Phase Shield shimmer & break
 *   - Portal warp sweep, subtle turn micro-blip, UI blip, and sub-bass crash stinger
 */
(function () {
  'use strict';

  const NS = (window.NS = window.NS || {});
  const STORAGE_KEY = 'arcade.neon-snake.muted';

  const BASS_PATTERN = [55, 55, 65.41, 55, 73.42, 65.41, 82.41, 73.42]; // A1 minor groove
  const SCALE_NOTES = [220, 261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33]; // A minor pentatonic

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

  /** Initialize or resume AudioContext on first user gesture. */
  function unlock() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctx) {
      try {
        ctx = new AudioCtx();
        masterGain = ctx.createGain();
        masterGain.gain.value = muted ? 0 : 0.72;
        masterGain.connect(ctx.destination);
        noiseBuffer = createNoiseBuffer(ctx, 1.0);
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
      const now = ctx.currentTime;
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, now, 0.015);
    }
    return muted;
  }

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    if (!next) {
      unlock();
      blip();
    }
    return next;
  }

  /**
   * Speed-reactive pulsing synth bassline + crisp percussion tick on each grid step.
   * @param {number} stepIndex
   * @param {number} tickMs
   */
  function beat(stepIndex, tickMs) {
    if (!ready()) return;
    const t = ctx.currentTime;
    const stepDur = Math.max(0.045, Math.min(0.18, ((tickMs || 120) / 1000) * 0.88));
    const idx = ((stepIndex % BASS_PATTERN.length) + BASS_PATTERN.length) % BASS_PATTERN.length;
    const freq = BASS_PATTERN[idx];
    const isAccent = idx % 4 === 0;

    // Warm low-pass filtered sawtooth synth bass pulse
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, t);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(isAccent ? 380 : 250, t);
    filter.frequency.exponentialRampToValueAtTime(95, t + stepDur);
    filter.Q.value = 3.2;

    const peak = isAccent ? 0.11 : 0.075;
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(peak, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + stepDur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    osc.start(t);
    osc.stop(t + stepDur + 0.015);

    // Subtle percussive hi-hat tick on even steps
    if (idx % 2 === 0 && noiseBuffer) {
      const tickNoise = ctx.createBufferSource();
      tickNoise.buffer = noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(isAccent ? 4500 : 6200, t);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(isAccent ? 0.035 : 0.02, t);
      nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.028);

      tickNoise.connect(hp);
      hp.connect(nGain);
      nGain.connect(masterGain);
      tickNoise.start(t);
      tickNoise.stop(t + 0.035);
    }
  }

  /**
   * Food pickup or Overclock Gold chord chime, rising in pitch with combo.
   * @param {number} combo - current combo multiplier (1..8)
   * @param {'food'|'gold'|string} [bonusType]
   */
  function eat(combo, bonusType) {
    if (!ready()) return;
    const t = ctx.currentTime;
    const clampedCombo = Math.max(1, Math.min(8, combo || 1));
    const baseFreq = SCALE_NOTES[clampedCombo - 1];

    if (bonusType === 'gold') {
      // Bright Overclock Gold major-9th sparkle chord
      const chord = [baseFreq, baseFreq * 1.25, baseFreq * 1.5, baseFreq * 2];
      chord.forEach((f, idx) => {
        const start = t + idx * 0.032;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(f, start);
        osc.frequency.exponentialRampToValueAtTime(f * 1.03, start + 0.2);

        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.13, start + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.24);

        osc.connect(gain);
        gain.connect(masterGain);
        osc.start(start);
        osc.stop(start + 0.26);
      });
      return;
    }

    // Combo-pitched ascending two-note arpeggio
    const notes = [baseFreq, baseFreq * 1.5];
    notes.forEach((f, idx) => {
      const start = t + idx * 0.042;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, start);
      osc.frequency.exponentialRampToValueAtTime(f * 1.06, start + 0.09);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.16, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.12);

      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(start);
      osc.stop(start + 0.13);
    });
  }

  /** Shimmering ascending harmonic sweep on Phase Shield pickup. */
  function shieldPickup() {
    if (!ready()) return;
    const t = ctx.currentTime;
    const freqs = [392.0, 523.25, 659.25, 783.99];
    freqs.forEach((f, idx) => {
      const start = t + idx * 0.035;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, start);
      osc.frequency.exponentialRampToValueAtTime(f * 1.12, start + 0.18);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.12, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.2);

      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(start);
      osc.stop(start + 0.22);
    });
  }

  /** Electric phase-discharge sweep + low punch when Phase Shield absorbs a hit. */
  function shieldBreak() {
    if (!ready()) return;
    const t = ctx.currentTime;

    // Low kinetic thud
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(175, t);
    sub.frequency.exponentialRampToValueAtTime(42, t + 0.22);
    subGain.gain.setValueAtTime(0.28, t);
    subGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    sub.connect(subGain);
    subGain.connect(masterGain);
    sub.start(t);
    sub.stop(t + 0.25);

    // Electric discharge sweep
    const zap = ctx.createOscillator();
    const zapFilter = ctx.createBiquadFilter();
    const zapGain = ctx.createGain();
    zap.type = 'sawtooth';
    zap.frequency.setValueAtTime(1180, t);
    zap.frequency.exponentialRampToValueAtTime(190, t + 0.26);

    zapFilter.type = 'bandpass';
    zapFilter.frequency.setValueAtTime(1400, t);
    zapFilter.frequency.exponentialRampToValueAtTime(280, t + 0.26);
    zapFilter.Q.value = 3.5;

    zapGain.gain.setValueAtTime(0.18, t);
    zapGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);

    zap.connect(zapFilter);
    zapFilter.connect(zapGain);
    zapGain.connect(masterGain);
    zap.start(t);
    zap.stop(t + 0.3);

    // Crisp noise spark
    if (noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2200, t);
      bp.Q.value = 2.0;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.14, t);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      n.connect(bp);
      bp.connect(ng);
      ng.connect(masterGain);
      n.start(t);
      n.stop(t + 0.15);
    }
  }

  /** Sci-fi dual-oscillator frequency warp cue when entering a portal. */
  function portalWarp() {
    if (!ready()) return;
    const t = ctx.currentTime;
    [320, 480].forEach((startFreq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(startFreq, t);
      osc.frequency.exponentialRampToValueAtTime(startFreq * 2.4, t + 0.08);
      osc.frequency.exponentialRampToValueAtTime(startFreq * 0.9, t + 0.18);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);

      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(t);
      osc.stop(t + 0.2);
    });
  }

  /** Subtle micro-blip when queueing a snake turn. */
  function turn() {
    if (!ready()) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, t);
    osc.frequency.exponentialRampToValueAtTime(480, t + 0.025);
    gain.gain.setValueAtTime(0.032, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.028);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.032);
  }

  /** Short UI confirmation blip for mode/button actions. */
  function blip() {
    if (!ready()) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(620, t);
    osc.frequency.exponentialRampToValueAtTime(920, t + 0.045);
    gain.gain.setValueAtTime(0.09, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.055);
  }

  /** Sub-bass drop + filtered noise transient + descending minor synth stinger on Game Over. */
  function crash() {
    if (!ready()) return;
    const t = ctx.currentTime;

    // 1. Sub-bass impact drop (110Hz -> 24Hz)
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(110, t);
    subOsc.frequency.exponentialRampToValueAtTime(24, t + 0.55);
    subGain.gain.setValueAtTime(0.36, t);
    subGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.58);
    subOsc.connect(subGain);
    subGain.connect(masterGain);
    subOsc.start(t);
    subOsc.stop(t + 0.6);

    // 2. Filtered noise crash transient
    if (noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = noiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1800, t);
      lp.frequency.exponentialRampToValueAtTime(90, t + 0.42);
      lp.Q.value = 2.0;

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.24, t);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.44);

      n.connect(lp);
      lp.connect(ng);
      ng.connect(masterGain);
      n.start(t);
      n.stop(t + 0.46);
    }

    // 3. Descending minor synth defeat stinger
    const stinger = [
      { f: 392.0, delay: 0.08, dur: 0.14 }, // G4
      { f: 349.23, delay: 0.21, dur: 0.14 }, // F4
      { f: 311.13, delay: 0.34, dur: 0.16 }, // Eb4
      { f: 220.0, delay: 0.48, dur: 0.42 }, // A3
    ];
    stinger.forEach((n) => {
      const start = t + n.delay;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(n.f, start);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(n.f * 3.5, start);
      filter.frequency.exponentialRampToValueAtTime(n.f * 1.4, start + n.dur);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.1, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + n.dur);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(masterGain);
      osc.start(start);
      osc.stop(start + n.dur + 0.02);
    });
  }

  if (typeof window !== 'undefined') {
    const onFirstGesture = () => {
      unlock();
    };
    window.addEventListener('pointerdown', onFirstGesture, { passive: true });
    window.addEventListener('keydown', onFirstGesture, { passive: true });
  }

  NS.Audio = {
    STORAGE_KEY,
    unlock,
    isMuted,
    setMuted,
    toggleMute,
    beat,
    eat,
    shieldPickup,
    shieldBreak,
    portalWarp,
    turn,
    blip,
    crash,
  };
})();
