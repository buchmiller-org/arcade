/**
 * Glyph Decoder — Procedural Web Audio Synthesizer
 * Zero-dependency Web Audio API engine exposed as window.GDAudio.
 * Maps each of the 18 alien glyphs to a fixed D Lydian / pentatonic pitch so
 * patterns form memorable melodic motifs. Mute persisted under `arcade.glyph-decoder.muted`.
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'arcade.glyph-decoder.muted';
  var ctx = null;
  var masterGain = null;
  var noiseBuffer = null;
  var muted = loadMuted();

  // D Lydian / crystalline scale across 3 glyph tiers (18 symbols total)
  var GLYPH_MAP = {
    // Tier 1: Pure luminous sine + soft triangle overtone
    '⌬': { freq: 293.66, tier: 0 }, // D4
    '◈': { freq: 329.63, tier: 0 }, // E4
    '⟡': { freq: 369.99, tier: 0 }, // F#4
    '⌖': { freq: 415.30, tier: 0 }, // G#4
    '◬': { freq: 440.00, tier: 0 }, // A4
    '⬡': { freq: 493.88, tier: 0 }, // B4
    // Tier 2: Crystalline bell with gentle 2nd+3rd partial
    '⊛': { freq: 554.37, tier: 1 }, // C#5
    '⊕': { freq: 587.33, tier: 1 }, // D5
    '⊗': { freq: 659.25, tier: 1 }, // E5
    '⏣': { freq: 739.99, tier: 1 }, // F#5
    '⎔': { freq: 830.61, tier: 1 }, // G#5
    '⬢': { freq: 880.00, tier: 1 }, // A5
    // Tier 3: Shimmering sci-fi glass overtone
    '◎': { freq: 987.77, tier: 2 }, // B5
    '⊞': { freq: 1108.73, tier: 2 }, // C#6
    '⊠': { freq: 1174.66, tier: 2 }, // D6
    '⋈': { freq: 523.25, tier: 2 }, // C5 (color tone)
    '⊶': { freq: 783.99, tier: 2 }, // G5 (color tone)
    '⊡': { freq: 1046.50, tier: 2 } // C6 (color tone)
  };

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

  function unlock() {
    if (typeof window === 'undefined') return null;
    var AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctx) {
      try {
        ctx = new AudioCtx();
        masterGain = ctx.createGain();
        masterGain.gain.value = muted ? 0 : 0.68;
        masterGain.connect(ctx.destination);
        noiseBuffer = createNoiseBuffer(ctx, 1.2);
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
      masterGain.gain.setTargetAtTime(muted ? 0 : 0.68, t, 0.015);
    }
    return muted;
  }

  function toggleMute() {
    var next = !muted;
    setMuted(next);
    if (!next) {
      unlock();
      playUiClick();
    }
    return next;
  }

  /** Play the crystalline synesthetic note mapped to an alien glyph. */
  function playGlyph(glyph, opts) {
    if (!ready()) return;
    var info = GLYPH_MAP[glyph] || { freq: 440, tier: 0 };
    var options = opts || {};
    var emphasis = !!options.emphasis;
    var vol = typeof options.volume === 'number' ? options.volume : (emphasis ? 0.18 : 0.14);
    var dur = emphasis ? 0.34 : 0.24;
    var t = ctx.currentTime;

    var osc1 = ctx.createOscillator();
    var gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(info.freq, t);

    gain1.gain.setValueAtTime(0.0001, t);
    gain1.gain.linearRampToValueAtTime(vol, t + 0.008);
    gain1.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc1.connect(gain1);
    gain1.connect(masterGain);
    osc1.start(t);
    osc1.stop(t + dur + 0.02);

    // Tier-specific harmonic shimmer
    var osc2 = ctx.createOscillator();
    var gain2 = ctx.createGain();
    if (info.tier === 0) {
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(info.freq * 2, t);
    } else if (info.tier === 1) {
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(info.freq * 2.004, t);
    } else {
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(info.freq * 1.5, t);
    }
    var subVol = vol * (emphasis ? 0.42 : 0.28);
    gain2.gain.setValueAtTime(0.0001, t);
    gain2.gain.linearRampToValueAtTime(subVol, t + 0.01);
    gain2.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.8);

    osc2.connect(gain2);
    gain2.connect(masterGain);
    osc2.start(t);
    osc2.stop(t + dur + 0.02);

    if (info.tier >= 1) {
      var osc3 = ctx.createOscillator();
      var gain3 = ctx.createGain();
      osc3.type = 'sine';
      osc3.frequency.setValueAtTime(info.freq * (info.tier === 1 ? 3 : 2.5), t);
      gain3.gain.setValueAtTime(0.0001, t);
      gain3.gain.linearRampToValueAtTime(vol * 0.14, t + 0.006);
      gain3.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.55);
      osc3.connect(gain3);
      gain3.connect(masterGain);
      osc3.start(t);
      osc3.stop(t + dur + 0.02);
    }
  }

  /** Soft downward blip when removing/undoing a glyph slot. */
  function playRemove() {
    if (!ready()) return;
    var t = ctx.currentTime;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(420, t);
    osc.frequency.exponentialRampToValueAtTime(240, t + 0.075);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.09, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.085);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.095);
  }

  /** Rapid descending cascade when clearing all answer slots. */
  function playClear() {
    if (!ready()) return;
    var t = ctx.currentTime;
    [523.25, 392.0, 293.66].forEach(function (freq, idx) {
      var start = t + idx * 0.032;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.075, start + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.09);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(start);
      osc.stop(start + 0.1);
    });
  }

  /** Gentle filtered phase-veil whoosh when hidden glyphs cloak after memorize phase. */
  function playSignalHide() {
    if (!ready()) return;
    var t = ctx.currentTime;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, t);
    osc.frequency.exponentialRampToValueAtTime(293.66, t + 0.16);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.08, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.2);

    if (noiseBuffer) {
      var n = ctx.createBufferSource();
      n.buffer = noiseBuffer;
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1600, t);
      bp.frequency.exponentialRampToValueAtTime(420, t + 0.18);
      bp.Q.setValueAtTime(1.8, t);
      var nG = ctx.createGain();
      nG.gain.setValueAtTime(0.06, t);
      nG.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
      n.connect(bp);
      bp.connect(nG);
      nG.connect(masterGain);
      n.start(t);
      n.stop(t + 0.2);
    }
  }

  /** Resonant sonar ping + crystalline shimmer when activating Re-Ping Flash. */
  function playReping() {
    if (!ready()) return;
    var t = ctx.currentTime;
    [659.25, 1318.51].forEach(function (freq, idx) {
      var start = t + idx * 0.04;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(idx === 0 ? 0.15 : 0.08, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.36);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(start);
      osc.stop(start + 0.38);
    });
  }

  /** Uplifting ascending Lydian chord arpeggio on successful decode. */
  function playDecodeSuccess(streak) {
    if (!ready()) return;
    var t = ctx.currentTime;
    var notes = [293.66, 369.99, 440.0, 587.33];
    if ((streak || 0) >= 3) notes.push(739.99);
    notes.forEach(function (freq, idx) {
      var start = t + idx * 0.048;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.13, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.26);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(start);
      osc.stop(start + 0.28);
    });
  }

  /** Shimmering 5-streak recovery/charge chime. */
  function playStreakMilestone() {
    if (!ready()) return;
    var t = ctx.currentTime;
    var notes = [440.0, 554.37, 659.25, 880.0, 1174.66];
    notes.forEach(function (freq, idx) {
      var start = t + idx * 0.045;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.14, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.34);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(start);
      osc.stop(start + 0.36);
    });
  }

  /** Concise sci-fi static buzz + descending warning interval on mismatch or timeout. */
  function playMismatch(integrityLeft) {
    if (!ready()) return;
    var t = ctx.currentTime;
    var notes = (integrityLeft || 0) > 0 ? [311.13, 220.0] : [277.18, 185.0];
    notes.forEach(function (freq, idx) {
      var start = t + idx * 0.095;
      var osc = ctx.createOscillator();
      var filter = ctx.createBiquadFilter();
      var gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, start);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1100, start);
      filter.frequency.exponentialRampToValueAtTime(340, start + 0.14);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.11, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(masterGain);
      osc.start(start);
      osc.stop(start + 0.18);
    });

    if (noiseBuffer) {
      var n = ctx.createBufferSource();
      n.buffer = noiseBuffer;
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1250, t);
      bp.Q.setValueAtTime(2.0, t);
      var nG = ctx.createGain();
      nG.gain.setValueAtTime(0.09, t);
      nG.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      n.connect(bp);
      bp.connect(nG);
      nG.connect(masterGain);
      n.start(t);
      n.stop(t + 0.16);
    }
  }

  /** Subtle sonar tick during the final 3 seconds. */
  function playTimerTick(critical) {
    if (!ready()) return;
    var t = ctx.currentTime;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(critical ? 987.77 : 783.99, t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(critical ? 0.075 : 0.055, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.065);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.075);
  }

  /** Carrier-wave power-down sweep + filtered radio static fade on Signal Lost. */
  function playSignalLost() {
    if (!ready()) return;
    var t = ctx.currentTime;
    var osc = ctx.createOscillator();
    var lp = ctx.createBiquadFilter();
    var gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(329.63, t);
    osc.frequency.exponentialRampToValueAtTime(55.0, t + 0.58);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1200, t);
    lp.frequency.exponentialRampToValueAtTime(180, t + 0.58);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.16, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.62);
    osc.connect(lp);
    lp.connect(gain);
    gain.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.64);

    if (noiseBuffer) {
      var n = ctx.createBufferSource();
      n.buffer = noiseBuffer;
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(900, t);
      bp.frequency.exponentialRampToValueAtTime(240, t + 0.52);
      var nG = ctx.createGain();
      nG.gain.setValueAtTime(0.14, t);
      nG.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
      n.connect(bp);
      bp.connect(nG);
      nG.connect(masterGain);
      n.start(t);
      n.stop(t + 0.58);
    }
  }

  /** Crisp telemetry click for UI controls. */
  function playUiClick() {
    if (!ready()) return;
    var t = ctx.currentTime;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(659.25, t);
    osc.frequency.exponentialRampToValueAtTime(880.0, t + 0.032);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.085, t + 0.004);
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

  window.GDAudio = {
    STORAGE_KEY: STORAGE_KEY,
    unlock: unlock,
    isMuted: isMuted,
    setMuted: setMuted,
    toggleMute: toggleMute,
    playGlyph: playGlyph,
    playRemove: playRemove,
    playClear: playClear,
    playSignalHide: playSignalHide,
    playReping: playReping,
    playDecodeSuccess: playDecodeSuccess,
    playStreakMilestone: playStreakMilestone,
    playMismatch: playMismatch,
    playTimerTick: playTimerTick,
    playSignalLost: playSignalLost,
    playUiClick: playUiClick
  };
})();
