/**
 * Echo Memory — Procedural Synthwave Web Audio Engine
 * Zero-dependency Web Audio API module exposed as window.EchoAudio.
 * Features an analog dual-oscillator synth feeding a low-pass filtered
 * dotted-eighth Tape Echo delay bus, tempo beat pulse, and VHS cues.
 * Mute preference persisted under `arcade.echo-memory.muted`.
 */

(function () {
  'use strict';

  const STORAGE_KEY = 'arcade.echo-memory.muted';
  const MASTER_LEVEL = 0.72;
  const MIN_FREQ = 24;

  // 8-note A-minor synthwave pentatonic/diatonic scale (A3 .. E5)
  const PAD_FREQS = [
    220.00, // 0: A3
    261.63, // 1: C4
    293.66, // 2: D4
    329.63, // 3: E4
    392.00, // 4: G4
    440.00, // 5: A4
    523.25, // 6: C5
    659.25  // 7: E5
  ];

  let ctx = null;
  let masterGain = null;
  let compressor = null;
  let echoSend = null;
  let echoDelay = null;
  let echoFilter = null;
  let echoFeedback = null;
  let echoWet = null;
  let noiseBuffer = null;
  let currentBpm = 96;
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
      // Ignore storage quota / privacy mode errors
    }
  }

  function createNoiseBuffer(audioCtx, duration) {
    const length = Math.max(1, Math.floor(audioCtx.sampleRate * duration));
    const buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  function computeEchoDelay(bpm) {
    const clampedBpm = Math.max(60, Math.min(180, bpm || 96));
    const dottedEighth = (60 / clampedBpm) * 0.75;
    return Math.max(0.22, Math.min(0.38, dottedEighth));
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

        compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -14;
        compressor.knee.value = 18;
        compressor.ratio.value = 4;
        compressor.attack.value = 0.008;
        compressor.release.value = 0.16;

        masterGain.connect(compressor);
        compressor.connect(ctx.destination);

        // Analog Tape Echo Delay Bus (dotted-eighth, LP-damped feedback)
        echoSend = ctx.createGain();
        echoSend.gain.value = 0.55;

        echoDelay = ctx.createDelay(1.0);
        echoDelay.delayTime.value = computeEchoDelay(currentBpm);

        echoFilter = ctx.createBiquadFilter();
        echoFilter.type = 'lowpass';
        echoFilter.frequency.value = 1750;
        echoFilter.Q.value = 0.8;

        echoFeedback = ctx.createGain();
        echoFeedback.gain.value = 0.32;

        echoWet = ctx.createGain();
        echoWet.gain.value = 0.38;

        echoSend.connect(echoDelay);
        echoDelay.connect(echoFilter);
        echoFilter.connect(echoFeedback);
        echoFeedback.connect(echoDelay);
        echoFilter.connect(echoWet);
        echoWet.connect(masterGain);

        noiseBuffer = createNoiseBuffer(ctx, 1.0);
      } catch {
        ctx = null;
        masterGain = null;
        compressor = null;
        echoSend = null;
        echoDelay = null;
        echoFilter = null;
        echoFeedback = null;
        echoWet = null;
        noiseBuffer = null;
        return null;
      }
    }

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {
        // Browser may still require a direct gesture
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

  function setTempo(bpm) {
    currentBpm = bpm;
    if (!ctx || !echoDelay) return;
    echoDelay.delayTime.setTargetAtTime(computeEchoDelay(bpm), ctx.currentTime, 0.06);
  }

  function getPadFreq(padIndex) {
    return PAD_FREQS[((padIndex % PAD_FREQS.length) + PAD_FREQS.length) % PAD_FREQS.length];
  }

  /**
   * Play a warm detuned analog synth voice through the Tape Echo bus.
   */
  function playPad(padIndex, opts) {
    if (muted) return;
    const audioCtx = unlock();
    if (!audioCtx || !masterGain || !echoSend) return;

    const options = opts || {};
    const freq = getPadFreq(padIndex);
    const now = audioCtx.currentTime + (options.delay || 0);
    const duration = Math.max(0.14, options.duration || 0.36);
    const peak = options.isDemo ? 0.16 : 0.19;
    const sendAmt = options.echo === false ? 0.0001 : (options.isDemo ? 0.42 : 0.52);

    const oscSaw = audioCtx.createOscillator();
    oscSaw.type = 'sawtooth';
    oscSaw.frequency.setValueAtTime(freq, now);
    oscSaw.detune.setValueAtTime(-6, now);

    const oscTri = audioCtx.createOscillator();
    oscTri.type = 'triangle';
    oscTri.frequency.setValueAtTime(freq, now);
    oscTri.detune.setValueAtTime(6, now);

    const oscSub = audioCtx.createOscillator();
    oscSub.type = 'sine';
    oscSub.frequency.setValueAtTime(Math.max(MIN_FREQ, freq * 0.5), now);

    const subGain = audioCtx.createGain();
    subGain.gain.setValueAtTime(0.32, now);

    const filter = audioCtx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(2.1, now);
    filter.frequency.setValueAtTime(3200, now);
    filter.frequency.exponentialRampToValueAtTime(650, now + Math.min(duration, 0.34));

    const env = audioCtx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peak, now + 0.014);
    env.gain.exponentialRampToValueAtTime(peak * 0.55, now + Math.min(0.09, duration * 0.32));
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    const sendGain = audioCtx.createGain();
    sendGain.gain.setValueAtTime(sendAmt, now);

    oscSaw.connect(filter);
    oscTri.connect(filter);
    oscSub.connect(subGain);
    subGain.connect(filter);

    filter.connect(env);
    env.connect(masterGain);
    env.connect(sendGain);
    sendGain.connect(echoSend);

    const stopAt = now + duration + 0.04;
    oscSaw.start(now);
    oscTri.start(now);
    oscSub.start(now);
    oscSaw.stop(stopAt);
    oscTri.stop(stopAt);
    oscSub.stop(stopAt);
  }

  /**
   * Subtle 80s synth kick/pulse during playback so tempo is felt cleanly.
   * Overdrive adds punchier kick tuning and a crisp hi-hat tick.
   */
  function playBeatPulse(accent, overdrive) {
    if (muted) return;
    const audioCtx = unlock();
    if (!audioCtx || !masterGain) return;

    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    osc.type = 'sine';
    const startFreq = overdrive ? (accent ? 118 : 98) : (accent ? 98 : 84);
    const endFreq = overdrive ? 44 : 42;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.11);

    const peak = overdrive ? (accent ? 0.125 : 0.085) : (accent ? 0.105 : 0.07);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);

    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.15);

    if (overdrive && noiseBuffer) {
      const src = audioCtx.createBufferSource();
      src.buffer = noiseBuffer;

      const hp = audioCtx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(6500, now);

      const hg = audioCtx.createGain();
      hg.gain.setValueAtTime(0.0001, now);
      hg.gain.linearRampToValueAtTime(0.035, now + 0.004);
      hg.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);

      src.connect(hp);
      hp.connect(hg);
      hg.connect(masterGain);
      src.start(now);
      src.stop(now + 0.055);
    }
  }

  /**
   * Crystalline bell shimmer layered softly on rhythm-synced hits.
   */
  function playPerfectSync() {
    if (muted) return;
    const audioCtx = unlock();
    if (!audioCtx || !masterGain || !echoSend) return;

    const now = audioCtx.currentTime;
    const osc1 = audioCtx.createOscillator();
    const osc2 = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    const send = audioCtx.createGain();

    osc1.type = 'sine';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(1318.51, now); // E6
    osc2.frequency.setValueAtTime(1975.53, now); // B6

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.075, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);

    send.gain.setValueAtTime(0.45, now);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(masterGain);
    gain.connect(send);
    send.connect(echoSend);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.3);
    osc2.stop(now + 0.3);
  }

  /**
   * Ascending synthwave arpeggio on round clear (with shimmering swell on Act ring expansion).
   */
  function playRoundClear(expanded) {
    if (muted) return;
    const audioCtx = unlock();
    if (!audioCtx || !masterGain || !echoSend) return;

    const notes = expanded
      ? [440.00, 523.25, 659.25, 880.00, 1046.50]
      : [440.00, 523.25, 659.25, 880.00];

    notes.forEach((freq, i) => {
      const start = audioCtx.currentTime + i * 0.068;
      const dur = expanded && i === notes.length - 1 ? 0.62 : 0.28;
      const osc = audioCtx.createOscillator();
      const filter = audioCtx.createBiquadFilter();
      const gain = audioCtx.createGain();
      const send = audioCtx.createGain();

      osc.type = expanded ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, start);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(expanded ? 3600 : 2400, start);
      filter.frequency.exponentialRampToValueAtTime(900, start + dur);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(expanded ? 0.11 : 0.12, start + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

      send.gain.setValueAtTime(0.55, start);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(masterGain);
      gain.connect(send);
      send.connect(echoSend);

      osc.start(start);
      osc.stop(start + dur + 0.04);
    });
  }

  /**
   * Energetic synthwave turbo riser + high stab for Overdrive rounds.
   */
  function playOverdriveCue() {
    if (muted) return;
    const audioCtx = unlock();
    if (!audioCtx || !masterGain || !echoSend) return;

    const now = audioCtx.currentTime;

    // Dual-oscillator turbo riser through an opening resonant low-pass filter
    const riserSaw = audioCtx.createOscillator();
    const riserTri = audioCtx.createOscillator();
    const riserFilter = audioCtx.createBiquadFilter();
    const riserGain = audioCtx.createGain();

    riserSaw.type = 'sawtooth';
    riserTri.type = 'triangle';
    riserSaw.frequency.setValueAtTime(220, now);
    riserSaw.frequency.exponentialRampToValueAtTime(660, now + 0.36);
    riserTri.frequency.setValueAtTime(330, now);
    riserTri.frequency.exponentialRampToValueAtTime(990, now + 0.36);

    riserFilter.type = 'lowpass';
    riserFilter.Q.setValueAtTime(2.4, now);
    riserFilter.frequency.setValueAtTime(600, now);
    riserFilter.frequency.exponentialRampToValueAtTime(4200, now + 0.36);

    riserGain.gain.setValueAtTime(0.0001, now);
    riserGain.gain.linearRampToValueAtTime(0.11, now + 0.04);
    riserGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);

    riserSaw.connect(riserFilter);
    riserTri.connect(riserFilter);
    riserFilter.connect(riserGain);
    riserGain.connect(masterGain);
    riserGain.connect(echoSend);

    riserSaw.start(now);
    riserTri.start(now);
    riserSaw.stop(now + 0.4);
    riserTri.stop(now + 0.4);

    // Crisp high synth stab at riser apex
    const stabStart = now + 0.32;
    [659.25, 880.00].forEach((freq) => {
      const osc = audioCtx.createOscillator();
      const filter = audioCtx.createBiquadFilter();
      const gain = audioCtx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, stabStart);

      filter.type = 'lowpass';
      filter.Q.setValueAtTime(1.8, stabStart);
      filter.frequency.setValueAtTime(3800, stabStart);
      filter.frequency.exponentialRampToValueAtTime(950, stabStart + 0.22);

      gain.gain.setValueAtTime(0.0001, stabStart);
      gain.gain.linearRampToValueAtTime(0.095, stabStart + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, stabStart + 0.22);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(masterGain);
      gain.connect(echoSend);

      osc.start(stabStart);
      osc.stop(stabStart + 0.25);
    });
  }

  /**
   * Quick dual-note cassette cue ping when triggering Replay.
   */
  function playReplay() {
    if (muted) return;
    const audioCtx = unlock();
    if (!audioCtx || !masterGain || !echoSend) return;

    [523.25, 392.00].forEach((freq, idx) => {
      const start = audioCtx.currentTime + idx * 0.075;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.13, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);

      osc.connect(gain);
      gain.connect(masterGain);
      gain.connect(echoSend);
      osc.start(start);
      osc.stop(start + 0.18);
    });
  }

  /**
   * Crunchy analog tape-stop pitch droop + noise crack on shield break.
   */
  function playShieldBreak() {
    if (muted) return;
    const audioCtx = unlock();
    if (!audioCtx || !masterGain) return;

    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const filter = audioCtx.createBiquadFilter();
    const gain = audioCtx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.34);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1600, now);
    filter.frequency.exponentialRampToValueAtTime(240, now + 0.34);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.2, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.38);

    if (noiseBuffer) {
      const src = audioCtx.createBufferSource();
      src.buffer = noiseBuffer;

      const hp = audioCtx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(1100, now);
      hp.Q.setValueAtTime(1.4, now);

      const ng = audioCtx.createGain();
      ng.gain.setValueAtTime(0.0001, now);
      ng.gain.linearRampToValueAtTime(0.11, now + 0.008);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

      src.connect(hp);
      hp.connect(ng);
      ng.connect(masterGain);
      src.start(now);
      src.stop(now + 0.18);
    }
  }

  /**
   * Slow VHS power-down chord droop on Signal Faded (Game Over).
   */
  function playGameOver() {
    if (muted) return;
    const audioCtx = unlock();
    if (!audioCtx || !masterGain) return;

    const now = audioCtx.currentTime;
    const chord = [220.00, 261.63, 329.63];

    chord.forEach((freq, i) => {
      const osc = audioCtx.createOscillator();
      const filter = audioCtx.createBiquadFilter();
      const gain = audioCtx.createGain();

      osc.type = i === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(MIN_FREQ, freq * 0.32), now + 0.65);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1900, now);
      filter.frequency.exponentialRampToValueAtTime(180, now + 0.65);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(i === 0 ? 0.13 : 0.09, now + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.68);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(masterGain);

      osc.start(now);
      osc.stop(now + 0.72);
    });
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

  window.EchoAudio = {
    PAD_FREQS,
    unlock,
    isMuted,
    setMuted,
    toggleMute,
    setTempo,
    playPad,
    playBeatPulse,
    playPerfectSync,
    playRoundClear,
    playOverdriveCue,
    playReplay,
    playShieldBreak,
    playGameOver
  };
})();
