/**
 * Hex Conquest — Procedural Web Audio Synthesizer
 * Zero-dependency Web Audio API engine exposed as window.HexAudio.
 * Mute preference persisted under `arcade.hex-conquest.muted`.
 */
(function () {
  'use strict';

  const STORAGE_KEY = 'arcade.hex-conquest.muted';
  const MASTER_LEVEL = 0.68;

  // D major pentatonic across two octaves for harmonious capture cascades
  const CASCADE_SCALE = [
    293.66, // D4
    329.63, // E4
    369.99, // F#4
    440.00, // A4
    493.88, // B4
    587.33, // D5
    659.25, // E5
    739.99, // F#5
    880.00  // A5
  ];

  let ctx = null;
  let masterGain = null;
  let noiseBuffer = null;
  let muted = loadMuted();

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
      // Ignore storage errors
    }
  }

  function createNoiseBuffer(audioCtx, duration) {
    const length = Math.floor(audioCtx.sampleRate * (duration || 0.8));
    const buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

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
      ctx.resume().catch(() => {});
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

  function tone(freq, endFreq, duration, type, peakGain, delay) {
    if (muted) return;
    const audioCtx = unlock();
    if (!audioCtx || !masterGain) return;

    const start = audioCtx.currentTime + (delay || 0);
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    osc.type = type || 'triangle';
    osc.frequency.setValueAtTime(Math.max(20, freq), start);
    if (endFreq && endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + duration);
    }

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peakGain || 0.16, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(gain);
    gain.connect(masterGain);

    osc.start(start);
    osc.stop(start + duration + 0.03);
  }

  function noiseBurst(filterFreq, filterType, q, duration, peakGain, delay) {
    if (muted) return;
    const audioCtx = unlock();
    if (!audioCtx || !masterGain || !noiseBuffer) return;

    const start = audioCtx.currentTime + (delay || 0);
    const src = audioCtx.createBufferSource();
    src.buffer = noiseBuffer;

    const filter = audioCtx.createBiquadFilter();
    filter.type = filterType || 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, start);
    filter.Q.setValueAtTime(q || 2.0, start);

    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peakGain || 0.12, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);

    src.start(start);
    src.stop(start + duration + 0.02);
  }

  function playSelect() {
    tone(660, 740, 0.06, 'sine', 0.11, 0);
    tone(990, 990, 0.04, 'triangle', 0.05, 0.01);
  }

  function playDeselect() {
    tone(480, 340, 0.065, 'sine', 0.08, 0);
  }

  function playExpand(player) {
    const base = player === 1 ? 261.63 : 220.0;
    tone(base, base * 1.5, 0.09, 'triangle', 0.16, 0);
    tone(base * 2, base * 2, 0.13, 'sine', 0.09, 0.025);
    noiseBurst(1600, 'bandpass', 4.0, 0.045, 0.06, 0);
  }

  function playLeap() {
    // Phase-shift jump sweep
    tone(240, 680, 0.11, 'sine', 0.13, 0);
    tone(680, 330, 0.14, 'triangle', 0.14, 0.09);
    noiseBurst(1100, 'bandpass', 2.4, 0.16, 0.09, 0.02);
  }

  function playCapture(waveIndex, count, isPincer) {
    const idx = Math.min(CASCADE_SCALE.length - 2, Math.max(0, waveIndex));
    const rootFreq = CASCADE_SCALE[idx];
    const fifthFreq = CASCADE_SCALE[Math.min(CASCADE_SCALE.length - 1, idx + 2)];

    if (isPincer) {
      // Laser snap transient
      tone(1180, 320, 0.09, 'sawtooth', 0.08, 0);
    }
    tone(rootFreq, rootFreq * 1.02, 0.19, 'triangle', 0.16, 0.01);
    tone(fifthFreq, fifthFreq, 0.24, 'sine', 0.11, 0.035);
    if (count >= 2) {
      tone(rootFreq * 2, rootFreq * 2, 0.26, 'sine', 0.09, 0.05);
    }
    noiseBurst(isPincer ? 2600 : 1200, 'bandpass', 3.2, 0.08, 0.07, 0);
  }

  function playShieldBreak() {
    noiseBurst(4200, 'highpass', 1.8, 0.16, 0.14, 0);
    tone(1480, 620, 0.18, 'triangle', 0.14, 0);
    tone(1120, 440, 0.22, 'sine', 0.10, 0.04);
  }

  function playRelayClaim() {
    tone(440, 440, 0.28, 'triangle', 0.15, 0);
    tone(659.25, 659.25, 0.34, 'sine', 0.13, 0.06);
    tone(880, 880, 0.42, 'sine', 0.11, 0.12);
  }

  function playRelayWarning() {
    tone(520, 680, 0.12, 'sawtooth', 0.09, 0);
    tone(520, 740, 0.16, 'sawtooth', 0.10, 0.18);
  }

  function playUndo() {
    tone(420, 290, 0.09, 'triangle', 0.10, 0);
  }

  function playVictory() {
    const notes = [293.66, 369.99, 440.0, 587.33, 739.99];
    for (let i = 0; i < notes.length; i++) {
      tone(notes[i], notes[i], 0.36, i >= 3 ? 'sine' : 'triangle', 0.14, i * 0.075);
    }
  }

  function playDefeat() {
    const notes = [293.66, 261.63, 220.0, 174.61];
    for (let i = 0; i < notes.length; i++) {
      tone(notes[i], notes[i] * 0.94, 0.38, 'triangle', 0.13, i * 0.1);
    }
  }

  window.HexAudio = {
    unlock,
    isMuted,
    setMuted,
    toggleMute,
    playSelect,
    playDeselect,
    playExpand,
    playLeap,
    playCapture,
    playShieldBreak,
    playRelayClaim,
    playRelayWarning,
    playUndo,
    playVictory,
    playDefeat
  };
})();
