/**
 * Game Title — Procedural Web Audio Module
 * Zero-dependency Web Audio API engine exposed as window.GameAudio.
 * Mute preference persisted in localStorage under `arcade.game-title.muted`.
 *
 * Replace the minimal placeholder cues below with bespoke, genre-tailored
 * synth voices (e.g., tactile clacks, rising combo scales, spatial filters).
 */

(function () {
  'use strict';

  const STORAGE_KEY = 'arcade.game-title.muted';
  const MASTER_LEVEL = 0.7;

  let ctx = null;
  let masterGain = null;
  let noiseBuffer = null;
  let muted = loadMuted();

  // --- Persistence ---
  function loadMuted() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw === null) return false;
      return raw === 'true' || JSON.parse(raw) === true;
    } catch {
      return false;
    }
  }

  function saveMuted(val) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Boolean(val)));
    } catch {
      // Ignore quota or disabled storage errors
    }
  }

  // --- Reusable White Noise Buffer Helper ---
  function createNoiseBuffer(audioCtx, duration) {
    const seconds = typeof duration === 'number' && duration > 0 ? duration : 1;
    const sampleRate = audioCtx.sampleRate;
    const length = Math.floor(sampleRate * seconds);
    const buffer = audioCtx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    return buffer;
  }

  // --- Gesture-Safe Unlock ---
  function unlock() {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    if (!ctx) {
      try {
        ctx = new AudioCtx();
        masterGain = ctx.createGain();
        masterGain.gain.value = muted ? 0 : MASTER_LEVEL;
        masterGain.connect(ctx.destination);
        noiseBuffer = createNoiseBuffer(ctx, 1.0);
      } catch {
        ctx = null;
        masterGain = null;
        noiseBuffer = null;
        return null;
      }
    }

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {
        // Browser may block resume until a valid user gesture
      });
    }

    return ctx;
  }

  function applyMute() {
    if (!ctx || !masterGain) return;
    const now = ctx.currentTime;
    masterGain.gain.cancelScheduledValues(now);
    masterGain.gain.setTargetAtTime(muted ? 0 : MASTER_LEVEL, now, 0.015);
  }

  function isMuted() {
    return muted;
  }

  function setMuted(val) {
    muted = Boolean(val);
    saveMuted(muted);
    applyMute();
    return muted;
  }

  function toggleMute() {
    return setMuted(!muted);
  }

  function getContext() {
    return ctx;
  }

  function getMasterGain() {
    return masterGain;
  }

  function getNoiseBuffer() {
    if (!ctx) return null;
    if (!noiseBuffer) {
      noiseBuffer = createNoiseBuffer(ctx, 1.0);
    }
    return noiseBuffer;
  }

  // --- Placeholder Cues (customize per game genre) ---
  function playTone(freq, endFreq, duration, type, peakGain, delay) {
    if (muted) return;
    const audioCtx = unlock();
    if (!audioCtx || !masterGain) return;

    const start = audioCtx.currentTime + (delay || 0);
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    osc.type = type || 'triangle';
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq && endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + duration);
    }

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peakGain || 0.2, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(gain);
    gain.connect(masterGain);

    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  function playStart() {
    playTone(330, 330, 0.12, 'triangle', 0.18, 0);
    playTone(495, 495, 0.16, 'triangle', 0.18, 0.07);
    playTone(660, 660, 0.22, 'sine', 0.16, 0.14);
  }

  function playScore() {
    playTone(587.33, 880, 0.12, 'sine', 0.16, 0);
  }

  function playGameOver() {
    playTone(260, 110, 0.35, 'sawtooth', 0.14, 0);
    playTone(195, 85, 0.42, 'triangle', 0.16, 0.08);
  }

  window.GameAudio = {
    unlock,
    isMuted,
    setMuted,
    toggleMute,
    getContext,
    getMasterGain,
    getNoiseBuffer,
    createNoiseBuffer,
    playStart,
    playScore,
    playGameOver
  };
})();
