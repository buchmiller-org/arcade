/* ============================================
   Rogue Signal — Procedural Deep-Space Radio Audio
   Zero-dependency Web Audio synthesizer (window.RSAudio)
   Mute persisted under arcade.rogue-signal.muted
   ============================================ */

/* global window */

window.RSAudio = (() => {
  'use strict';

  const STORAGE_KEY = 'arcade.rogue-signal.muted';

  let ctx = null;
  let masterGain = null;
  let radioBus = null;
  let busFilter = null;
  let dryGain = null;
  let wetGain = null;
  let delayNode = null;
  let feedbackGain = null;
  let echoFilter = null;
  let noiseBuffer = null;
  let muted = loadMuted();
  let lastHoverAt = 0;

  function loadMuted() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw === null) return false;
      return raw === 'true' || JSON.parse(raw) === true;
    } catch (_e) {
      return false;
    }
  }

  function saveMuted(val) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Boolean(val)));
    } catch (_e) {
      // Ignore storage quota or private browsing errors
    }
  }

  function createNoiseBuffer(audioCtx, duration) {
    const sampleRate = audioCtx.sampleRate;
    const length = Math.floor(sampleRate * duration);
    const buffer = audioCtx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  function initGraph() {
    if (!ctx || radioBus) return;
    const t = ctx.currentTime;

    masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(muted ? 0 : 0.7, t);
    masterGain.connect(ctx.destination);

    radioBus = ctx.createGain();
    radioBus.gain.setValueAtTime(1.0, t);

    busFilter = ctx.createBiquadFilter();
    busFilter.type = 'lowpass';
    busFilter.frequency.setValueAtTime(5400, t);
    busFilter.Q.setValueAtTime(0.7, t);

    dryGain = ctx.createGain();
    dryGain.gain.setValueAtTime(0.9, t);

    wetGain = ctx.createGain();
    wetGain.gain.setValueAtTime(0.24, t);

    delayNode = ctx.createDelay(0.5);
    delayNode.delayTime.setValueAtTime(0.14, t);

    feedbackGain = ctx.createGain();
    feedbackGain.gain.setValueAtTime(0.18, t);

    echoFilter = ctx.createBiquadFilter();
    echoFilter.type = 'lowpass';
    echoFilter.frequency.setValueAtTime(1800, t);

    radioBus.connect(busFilter);
    busFilter.connect(dryGain);
    dryGain.connect(masterGain);

    busFilter.connect(delayNode);
    delayNode.connect(echoFilter);
    echoFilter.connect(feedbackGain);
    feedbackGain.connect(delayNode);
    echoFilter.connect(wetGain);
    wetGain.connect(masterGain);

    noiseBuffer = createNoiseBuffer(ctx, 0.8);
  }

  function unlock() {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctx) {
      try {
        ctx = new AudioCtx();
        initGraph();
      } catch (_e) {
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
    return Boolean(ctx && radioBus && ctx.state !== 'closed');
  }

  function isMuted() {
    return muted;
  }

  function setMuted(val) {
    muted = Boolean(val);
    saveMuted(muted);
    if (ctx && masterGain) {
      const t = ctx.currentTime;
      masterGain.gain.cancelScheduledValues(t);
      masterGain.gain.setTargetAtTime(muted ? 0 : 0.7, t, 0.015);
    }
    return muted;
  }

  function toggleMute() {
    return setMuted(!muted);
  }

  // ─── Primitive Synthesizers ─────────────────────────────────────
  function playTone(opts) {
    const start = opts.start !== undefined ? opts.start : ctx.currentTime;
    const dur = opts.dur || 0.12;
    const type = opts.type || 'sine';
    const freq = opts.freq || 440;
    const endFreq = opts.endFreq !== undefined ? opts.endFreq : freq;
    const gainVal = opts.gain !== undefined ? opts.gain : 0.14;
    const attack = opts.attack !== undefined ? opts.attack : 0.006;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + dur);
    }

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(gainVal, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    let dest = radioBus;
    if (opts.filterType && opts.filterFreq) {
      const flt = ctx.createBiquadFilter();
      flt.type = opts.filterType;
      flt.frequency.setValueAtTime(opts.filterFreq, start);
      if (opts.filterQ) flt.Q.setValueAtTime(opts.filterQ, start);
      osc.connect(flt);
      flt.connect(gain);
    } else {
      osc.connect(gain);
    }
    gain.connect(dest);

    osc.start(start);
    osc.stop(start + dur + 0.02);
  }

  function playNoise(opts) {
    if (!noiseBuffer) return;
    const start = opts.start !== undefined ? opts.start : ctx.currentTime;
    const dur = opts.dur || 0.15;
    const gainVal = opts.gain !== undefined ? opts.gain : 0.12;

    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;

    const flt = ctx.createBiquadFilter();
    flt.type = opts.filterType || 'bandpass';
    flt.frequency.setValueAtTime(opts.freq || 1200, start);
    if (opts.endFreq) {
      flt.frequency.exponentialRampToValueAtTime(Math.max(60, opts.endFreq), start + dur);
    }
    flt.Q.setValueAtTime(opts.q || 1.2, start);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(gainVal, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    src.connect(flt);
    flt.connect(gain);
    gain.connect(radioBus);

    src.start(start);
    src.stop(start + dur + 0.02);
  }

  // ─── UI & Card Telemetry SFX ────────────────────────────────────
  function playHover() {
    if (!ready()) return;
    const now = performance.now();
    if (now - lastHoverAt < 45) return;
    lastHoverAt = now;

    const t = ctx.currentTime;
    playTone({
      start: t,
      dur: 0.035,
      type: 'triangle',
      freq: 1420,
      endFreq: 1680,
      gain: 0.032,
      attack: 0.003,
      filterType: 'highpass',
      filterFreq: 900,
    });
  }

  function playClick() {
    if (!ready()) return;
    const t = ctx.currentTime;
    playTone({ start: t, dur: 0.055, type: 'triangle', freq: 760, endFreq: 1120, gain: 0.09, attack: 0.004 });
    playTone({ start: t + 0.025, dur: 0.05, type: 'sine', freq: 1240, endFreq: 1480, gain: 0.05, attack: 0.003 });
  }

  function playError() {
    if (!ready()) return;
    const t = ctx.currentTime;
    playTone({ start: t, dur: 0.08, type: 'sawtooth', freq: 170, endFreq: 135, gain: 0.09, filterType: 'lowpass', filterFreq: 600 });
    playTone({ start: t + 0.09, dur: 0.1, type: 'sawtooth', freq: 145, endFreq: 110, gain: 0.09, filterType: 'lowpass', filterFreq: 520 });
  }

  function playDraw(count) {
    if (!ready()) return;
    const n = Math.min(Math.max(count || 1, 1), 5);
    const t = ctx.currentTime;
    for (let i = 0; i < n; i++) {
      const start = t + i * 0.045;
      playTone({
        start,
        dur: 0.045,
        type: 'sine',
        freq: 880 + i * 110,
        endFreq: 1140 + i * 110,
        gain: 0.045,
        attack: 0.003,
      });
    }
  }

  // ─── Card Effect Synthesis ──────────────────────────────────────
  function playCard(card) {
    if (!ready() || !card) return;
    const t = ctx.currentTime;
    const fx = card.effect || {};
    const cost = card.cost || 0;

    if (fx.damage) {
      if (fx.aoe || fx.random) {
        // EMP / Nova / Chain Lightning: filtered static crackle + oscillating sweep + sub-boom
        playNoise({ start: t, dur: 0.24, filterType: 'bandpass', freq: 2400, endFreq: 520, q: 1.6, gain: 0.16 });
        playTone({ start: t, dur: 0.28, type: 'sawtooth', freq: 620, endFreq: 110, gain: 0.13, filterType: 'lowpass', filterFreq: 2200 });
        playTone({ start: t + 0.02, dur: 0.22, type: 'sine', freq: 140, endFreq: 48, gain: 0.18 });
        if (fx.random) {
          for (let i = 1; i <= 3; i++) {
            playTone({ start: t + i * 0.065, dur: 0.07, type: 'square', freq: 1180 - i * 140, endFreq: 520, gain: 0.06, filterType: 'bandpass', filterFreq: 1600 });
          }
        }
      } else {
        // Single or multi-hit ion laser + impact thump
        const hits = Math.min(fx.hits || 1, 4);
        const baseFreq = Math.max(380, 920 - cost * 140);
        for (let h = 0; h < hits; h++) {
          const hs = t + h * 0.075;
          playTone({
            start: hs,
            dur: 0.13,
            type: 'sawtooth',
            freq: baseFreq,
            endFreq: 160,
            gain: 0.12,
            filterType: 'lowpass',
            filterFreq: 2600,
          });
          playTone({
            start: hs + 0.02,
            dur: 0.11,
            type: 'sine',
            freq: Math.max(70, 150 - cost * 18),
            endFreq: 52,
            gain: 0.15,
          });
        }
      }
      return;
    }

    if (fx.weak) {
      // Descending FM radio-jamming warble
      const osc = ctx.createOscillator();
      const mod = ctx.createOscillator();
      const modGain = ctx.createGain();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(660, t);
      osc.frequency.exponentialRampToValueAtTime(190, t + 0.32);
      mod.type = 'sine';
      mod.frequency.setValueAtTime(24, t);
      modGain.gain.setValueAtTime(95, t);
      mod.connect(modGain);
      modGain.connect(osc.frequency);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.14, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
      osc.connect(gain);
      gain.connect(radioBus);
      osc.start(t);
      mod.start(t);
      osc.stop(t + 0.36);
      mod.stop(t + 0.36);
      playNoise({ start: t, dur: 0.16, filterType: 'bandpass', freq: 1500, endFreq: 400, gain: 0.07 });
      return;
    }

    if (fx.block || fx.blockPerCard) {
      // Warm harmonic shield-hum swell (fifth)
      playTone({ start: t, dur: 0.24, type: 'sine', freq: 293.66, endFreq: 329.63, gain: 0.13, attack: 0.025 });
      playTone({ start: t + 0.015, dur: 0.25, type: 'triangle', freq: 440, endFreq: 493.88, gain: 0.09, attack: 0.025, filterType: 'lowpass', filterFreq: 1400 });
      if (fx.draw) playDraw(fx.draw);
      return;
    }

    if (fx.heal) {
      // Ascending repair telemetry chime
      const notes = [523.25, 659.25, 783.99];
      notes.forEach((f, idx) => {
        playTone({ start: t + idx * 0.06, dur: 0.16, type: 'sine', freq: f, gain: 0.1, attack: 0.008 });
      });
      return;
    }

    if (fx.energy) {
      // Electric capacitor charge-up arpeggio
      const arp = [440, 587.33, 880, 1174.66];
      arp.forEach((f, idx) => {
        playTone({ start: t + idx * 0.045, dur: 0.1, type: 'triangle', freq: f, gain: 0.1, attack: 0.004 });
      });
      return;
    }

    if (fx.discardHand || fx.draw) {
      // Sonar sweep + rapid packet ticks
      playTone({ start: t, dur: 0.18, type: 'sine', freq: 620, endFreq: 1240, gain: 0.1, attack: 0.01 });
      if (fx.discardHand) {
        playNoise({ start: t, dur: 0.14, filterType: 'highpass', freq: 1800, gain: 0.06 });
      }
    }
  }

  // ─── Enemy & Combat State SFX ───────────────────────────────────
  function playEnemyIntentWarning() {
    if (!ready()) return;
    const t = ctx.currentTime;
    playTone({ start: t, dur: 0.14, type: 'sine', freq: 540, endFreq: 510, gain: 0.075, attack: 0.01 });
    playTone({ start: t + 0.17, dur: 0.18, type: 'sine', freq: 540, endFreq: 490, gain: 0.065, attack: 0.01 });
  }

  function playEnemyAttack(actualDamage, blockedDamage) {
    if (!ready()) return;
    const t = ctx.currentTime;
    if (actualDamage > 0) {
      // Metallic hull impact crunch + low sub thud
      playNoise({ start: t, dur: 0.18, filterType: 'bandpass', freq: 950, endFreq: 240, q: 1.0, gain: 0.18 });
      playTone({ start: t, dur: 0.22, type: 'sawtooth', freq: 165, endFreq: 48, gain: 0.18, filterType: 'lowpass', filterFreq: 520 });
    } else if (blockedDamage > 0) {
      // Crisp resonant shield deflection ping
      playTone({ start: t, dur: 0.14, type: 'triangle', freq: 680, endFreq: 960, gain: 0.11, attack: 0.004 });
      playTone({ start: t + 0.02, dur: 0.16, type: 'sine', freq: 1020, endFreq: 880, gain: 0.08, attack: 0.004 });
    }
  }

  function playEnemyDefend() {
    if (!ready()) return;
    const t = ctx.currentTime;
    playTone({ start: t, dur: 0.11, type: 'triangle', freq: 310, endFreq: 420, gain: 0.1, filterType: 'lowpass', filterFreq: 1200 });
  }

  function playEnemyBuff() {
    if (!ready()) return;
    const t = ctx.currentTime;
    playTone({ start: t, dur: 0.24, type: 'sawtooth', freq: 220, endFreq: 440, gain: 0.09, filterType: 'lowpass', filterFreq: 1100 });
    playTone({ start: t + 0.05, dur: 0.22, type: 'sine', freq: 330, endFreq: 660, gain: 0.08 });
  }

  function playEnemyDebuff() {
    if (!ready()) return;
    const t = ctx.currentTime;
    playNoise({ start: t, dur: 0.22, filterType: 'bandpass', freq: 1400, endFreq: 450, q: 2.2, gain: 0.12 });
    playTone({ start: t, dur: 0.2, type: 'square', freq: 390, endFreq: 170, gain: 0.07, filterType: 'lowpass', filterFreq: 950 });
  }

  function playEnemyDefeat(isBoss) {
    if (!ready()) return;
    const t = ctx.currentTime;
    if (isBoss) {
      playNoise({ start: t, dur: 0.42, filterType: 'lowpass', freq: 1900, endFreq: 180, gain: 0.22 });
      [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
        playTone({ start: t + 0.08 + idx * 0.065, dur: 0.26, type: 'triangle', freq: f, gain: 0.1 });
      });
    } else {
      playNoise({ start: t, dur: 0.18, filterType: 'bandpass', freq: 1600, endFreq: 320, gain: 0.13 });
      playTone({ start: t, dur: 0.18, type: 'triangle', freq: 520, endFreq: 180, gain: 0.11 });
    }
  }

  function playEndTurn() {
    if (!ready()) return;
    const t = ctx.currentTime;
    playTone({ start: t, dur: 0.07, type: 'triangle', freq: 480, endFreq: 320, gain: 0.09 });
    playTone({ start: t + 0.06, dur: 0.09, type: 'sine', freq: 360, endFreq: 240, gain: 0.08 });
  }

  function playReward() {
    if (!ready()) return;
    const t = ctx.currentTime;
    [523.25, 659.25, 987.77].forEach((f, idx) => {
      playTone({ start: t + idx * 0.06, dur: 0.18, type: 'sine', freq: f, gain: 0.1 });
    });
  }

  function playBuy() {
    if (!ready()) return;
    const t = ctx.currentTime;
    playTone({ start: t, dur: 0.08, type: 'triangle', freq: 660, endFreq: 880, gain: 0.1 });
    playTone({ start: t + 0.06, dur: 0.14, type: 'sine', freq: 987.77, gain: 0.1 });
  }

  function playSectorClear() {
    if (!ready()) return;
    const t = ctx.currentTime;
    [392.0, 493.88, 587.33, 783.99].forEach((f, idx) => {
      playTone({ start: t + idx * 0.08, dur: 0.28, type: 'triangle', freq: f, gain: 0.11, filterType: 'lowpass', filterFreq: 2400 });
    });
  }

  function playVictory() {
    if (!ready()) return;
    const t = ctx.currentTime;
    [440, 554.37, 659.25, 880, 1108.73].forEach((f, idx) => {
      playTone({ start: t + idx * 0.09, dur: 0.42, type: 'sine', freq: f, gain: 0.12 });
    });
  }

  function playGameOver() {
    if (!ready()) return;
    const t = ctx.currentTime;
    playTone({ start: t, dur: 0.35, type: 'sawtooth', freq: 330, endFreq: 140, gain: 0.11, filterType: 'lowpass', filterFreq: 900 });
    playTone({ start: t + 0.25, dur: 0.48, type: 'sine', freq: 220, endFreq: 82, gain: 0.12 });
    playNoise({ start: t + 0.15, dur: 0.55, filterType: 'bandpass', freq: 900, endFreq: 280, gain: 0.08 });
  }

  return {
    unlock,
    isMuted,
    setMuted,
    toggleMute,
    playHover,
    playClick,
    playError,
    playDraw,
    playCard,
    playEnemyIntentWarning,
    playEnemyAttack,
    playEnemyDefend,
    playEnemyBuff,
    playEnemyDebuff,
    playEnemyDefeat,
    playEndTurn,
    playReward,
    playBuy,
    playSectorClear,
    playVictory,
    playGameOver,
  };
})();
