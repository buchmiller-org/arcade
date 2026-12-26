/**
 * Echo Memory — Core Game Loop & State Machine
 * Fixed-timestep 1/60s simulation driving window.EchoRenderer & window.EchoAudio.
 * All localStorage keys are namespaced under `arcade.echo-memory.*`.
 */

(function () {
  'use strict';

  const STORAGE_PREFIX = 'arcade.echo-memory.';
  const FRAME_DT = 1 / 60;
  const MAX_FRAME_DT = 0.1;
  const MAX_PADS = 8;
  const MAX_SHIELDS = 2;
  const MAX_REPLAYS = 2;

  const renderer = window.EchoRenderer;
  const audio = window.EchoAudio || null;
  const WORLD = renderer.WORLD;

  // --- Guarded JSON Store ---
  const Store = {
    get(key, fallback) {
      try {
        const raw = window.localStorage.getItem(STORAGE_PREFIX + key);
        if (raw === null) return fallback;
        return JSON.parse(raw);
      } catch {
        return fallback;
      }
    },
    set(key, value) {
      try {
        window.localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value));
      } catch {
        // Ignore quota / privacy mode errors
      }
    }
  };

  // --- DOM References ---
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const hudRound = document.getElementById('hud-round');
  const hudScore = document.getElementById('hud-score');
  const hudMult = document.getElementById('hud-mult');
  const hudBest = document.getElementById('hud-best');
  const shieldPip1 = document.getElementById('shield-pip-1');
  const shieldPip2 = document.getElementById('shield-pip-2');
  const btnMute = document.getElementById('btn-mute');
  const btnReplay = document.getElementById('btn-replay');
  const replayCount = document.getElementById('replay-count');
  const btnStart = document.getElementById('btn-start');
  const btnRestart = document.getElementById('btn-restart');
  const overlayStart = document.getElementById('overlay-start');
  const overlayGameOver = document.getElementById('overlay-gameover');
  const newHighNotice = document.getElementById('new-high-notice');
  const finalScore = document.getElementById('final-score');
  const finalRound = document.getElementById('final-round');
  const finalLength = document.getElementById('final-length');
  const finalSyncs = document.getElementById('final-syncs');
  const finalBestRound = document.getElementById('final-best-round');

  // --- Phases ---
  const Phase = {
    START: 'START',
    MORPH: 'MORPH',
    ANNOUNCE: 'ANNOUNCE',
    PLAYBACK: 'PLAYBACK',
    INPUT: 'INPUT',
    ROUND_CLEAR: 'ROUND_CLEAR',
    SHIELD_RECOVER: 'SHIELD_RECOVER',
    FAIL_OUT: 'FAIL_OUT',
    GAMEOVER: 'GAMEOVER'
  };

  // --- Persistent Stats ---
  let highScore = Number(Store.get('high-score', 0)) || 0;
  let bestRound = Math.max(1, Number(Store.get('best-round', 1)) || 1);
  let bestLength = Number(Store.get('best-length', 0)) || 0;

  // --- Runtime State ---
  let phase = Phase.START;
  let phaseTimer = 0;
  let phaseDuration = 0;
  let time = 0;
  let accumulator = 0;
  let lastFrameTs = 0;

  let round = 1;
  let padCount = 4;
  let prevPadCount = 4;
  let isOverdrive = false;
  let bpm = 96;
  let score = 0;
  let mult = 1;
  let syncStreak = 0;
  let perfectSyncs = 0;
  let longestEcho = 0;
  let clearStreak = 0;
  let shields = MAX_SHIELDS;
  let replayCharges = 1;

  let sequence = [];
  let expectedSequence = [];
  let playbackIndex = -1;
  let playbackStepTimer = 0;
  let inputIndex = 0;
  let inputStepTimer = 0;
  let pendingPadCount = 4;
  let ambientTimer = 0;
  let ambientPad = 0;

  // Visual state
  const padGlow = new Array(MAX_PADS).fill(0);
  const padWrong = new Array(MAX_PADS).fill(0);
  const padExpected = new Array(MAX_PADS).fill(0);
  let hoverPad = -1;
  let coreHovered = false;
  let waveEnergy = 0.08;
  let waveFreq = 220;
  let waveRgb = '56, 189, 248';
  let beatFlash = 0;
  let morphBloom = 0;
  let shakeMag = 0;
  let ripples = [];
  let particles = [];
  let callouts = [];

  // --- Progression Curves ---
  function getPadCountForRound(r) {
    if (r >= 12) return 8;
    if (r >= 6) return 6;
    return 4;
  }

  function isOverdriveRound(r) {
    if (r === 5 || r === 9) return true;
    return r >= 13 && (r - 13) % 3 === 0;
  }

  function getRoundBpm(r, overdrive) {
    let base = Math.min(148, 96 + (r - 1) * 3.5);
    if (r === 6 || r === 12) {
      base = Math.max(96, base - 8);
    }
    if (overdrive) {
      return Math.min(172, Math.round(base * 1.22));
    }
    return base;
  }

  function getStepInterval() {
    return 60 / bpm;
  }

  function pickNextPad(count, prev1, prev2) {
    for (let attempt = 0; attempt < 16; attempt++) {
      const candidate = Math.floor(Math.random() * count);
      if (prev1 === candidate && prev2 === candidate) continue;
      return candidate;
    }
    return (prev1 + 1) % count;
  }

  function buildNewActSequence(targetCount, startLen, unlockedStartIndex) {
    const seq = [];
    for (let i = 0; i < startLen; i++) {
      const prev1 = seq.length >= 1 ? seq[seq.length - 1] : -1;
      const prev2 = seq.length >= 2 ? seq[seq.length - 2] : -1;
      seq.push(pickNextPad(targetCount, prev1, prev2));
    }
    // Guarantee at least one newly unlocked pad appears right away
    const hasNewPad = seq.some((p) => p >= unlockedStartIndex);
    if (!hasNewPad && unlockedStartIndex < targetCount) {
      const slot = Math.floor(Math.random() * seq.length);
      const newPad = unlockedStartIndex + Math.floor(Math.random() * (targetCount - unlockedStartIndex));
      seq[slot] = newPad;
    }
    return seq;
  }

  // --- Effects Helpers ---
  function spawnRipple(x, y, rgb, radius, maxRadius, width, speed) {
    ripples.push({
      x,
      y,
      rgb,
      radius,
      maxRadius,
      width: width || 2.5,
      speed: speed || 220,
      alpha: 0.72
    });
  }

  function spawnPadSparks(padIndex, count, rgbOverride) {
    const color = renderer.getPadColor(padIndex);
    const rgb = rgbOverride || color.rgb;
    const center = renderer.getPadCenter(padIndex, padCount);
    for (let i = 0; i < count; i++) {
      const spread = (Math.random() - 0.5) * 1.4;
      const angle = center.angle + spread;
      const speed = 70 + Math.random() * 145;
      particles.push({
        x: center.x + (Math.random() - 0.5) * 16,
        y: center.y + (Math.random() - 0.5) * 16,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 1.8 + Math.random() * 2.8,
        rgb,
        alpha: 0.95,
        life: 0.36 + Math.random() * 0.28,
        maxLife: 0.64
      });
    }
  }

  function spawnCallout(text, x, y, color, size, shadow) {
    callouts.push({
      text,
      x,
      y,
      vy: -38,
      color: color || '#ffffff',
      shadow: shadow || color || '#38bdf8',
      size: size || 16,
      life: 0.95,
      maxLife: 0.95,
      alpha: 1
    });
  }

  function triggerPadVisual(padIndex, intensity) {
    const color = renderer.getPadColor(padIndex);
    padGlow[padIndex] = Math.max(padGlow[padIndex], intensity || 1);
    waveEnergy = Math.max(waveEnergy, 0.92);
    waveFreq = audio ? audio.PAD_FREQS[padIndex % audio.PAD_FREQS.length] : 220 + padIndex * 55;
    waveRgb = color.rgb;

    const pt = renderer.getPadCenter(padIndex, padCount, renderer.DECK.outerR + 8);
    spawnRipple(renderer.DECK.cx, renderer.DECK.cy, color.rgb, renderer.DECK.outerR + 4, renderer.DECK.outerR + 84, 2.4, 210);
    spawnPadSparks(padIndex, 8);
    void pt;
  }

  // --- HUD & UI Sync ---
  function updateHUD() {
    hudRound.textContent = String(round);
    hudScore.textContent = score.toLocaleString();
    hudMult.textContent = `×${mult}`;
    hudBest.textContent = highScore.toLocaleString();
    shieldPip1.classList.toggle('is-active', shields >= 1);
    shieldPip2.classList.toggle('is-active', shields >= 2);
    replayCount.textContent = String(replayCharges);
    btnReplay.disabled = !(phase === Phase.INPUT && replayCharges > 0);
  }

  function pulseShieldPip(slot) {
    const pip = slot === 2 ? shieldPip2 : shieldPip1;
    pip.classList.remove('is-restored');
    // Force reflow to replay animation cleanly
    void pip.offsetWidth;
    pip.classList.add('is-restored');
  }

  function syncMuteButton() {
    if (!btnMute || !audio) return;
    const isMuted = audio.isMuted();
    btnMute.textContent = isMuted ? '🔇 Muted' : '🔊 SFX';
    btnMute.setAttribute('aria-pressed', String(isMuted));
    btnMute.classList.toggle('is-muted', isMuted);
  }

  // --- HiDPI Canvas Sizing ---
  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round((rect.width || WORLD.width) * dpr));
    const height = Math.max(1, Math.round((rect.height || WORLD.height) * dpr));

    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    ctx.setTransform(canvas.width / WORLD.width, 0, 0, canvas.height / WORLD.height, 0, 0);
  }

  function pointerToWorld(evt) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((evt.clientX - rect.left) / rect.width) * WORLD.width,
      y: ((evt.clientY - rect.top) / rect.height) * WORLD.height
    };
  }

  // --- Round Flow ---
  function enterAnnounce() {
    isOverdrive = isOverdriveRound(round);
    expectedSequence = [...sequence];
    bpm = getRoundBpm(round, isOverdrive);
    if (audio) {
      audio.setTempo(bpm);
      if (isOverdrive) audio.playOverdriveCue();
    }
    phase = Phase.ANNOUNCE;
    phaseDuration = isOverdrive ? 1.15 : 0.85;
    phaseTimer = 0;
    waveRgb = isOverdrive ? '250, 204, 21' : '56, 189, 248';
    waveEnergy = isOverdrive ? 0.65 : 0.3;
    updateHUD();
  }

  function enterPlayback() {
    phase = Phase.PLAYBACK;
    playbackIndex = -1;
    playbackStepTimer = 0.18;
    inputIndex = 0;
    inputStepTimer = 0;
    padWrong.fill(0);
    padExpected.fill(0);
    updateHUD();
  }

  function enterInput() {
    phase = Phase.INPUT;
    inputIndex = 0;
    inputStepTimer = 0;
    playbackIndex = -1;
    updateHUD();
  }

  function startRound(nextRound) {
    round = nextRound;
    const nextPadCount = getPadCountForRound(round);
    prevPadCount = padCount;

    if (round === 1) {
      padCount = 4;
      sequence = buildNewActSequence(4, 2, 1);
      // Ensure the opening pair isn't identical for clarity
      if (sequence[0] === sequence[1]) {
        sequence[1] = (sequence[0] + 1) % 4;
      }
      enterAnnounce();
      return;
    }

    if (nextPadCount > prevPadCount) {
      pendingPadCount = nextPadCount;
      padCount = nextPadCount;
      const startLen = nextPadCount === 6 ? 4 : 5;
      sequence = buildNewActSequence(nextPadCount, startLen, prevPadCount);
      replayCharges = Math.min(MAX_REPLAYS, replayCharges + 1);
      phase = Phase.MORPH;
      phaseDuration = 0.95;
      phaseTimer = 0;
      morphBloom = 1;
      if (audio) audio.playRoundClear(true);
      spawnRipple(renderer.DECK.cx, renderer.DECK.cy, '168, 85, 247', renderer.DECK.innerR, renderer.DECK.outerR + 120, 4, 260);
      spawnRipple(renderer.DECK.cx, renderer.DECK.cy, '6, 214, 160', renderer.DECK.innerR + 20, renderer.DECK.outerR + 95, 2.6, 200);
      spawnCallout(`RING EXPANDED · ${nextPadCount} PADS`, WORLD.width / 2, 145, '#facc15', 18, '#fb923c');
      spawnCallout('+1 REPLAY', WORLD.width / 2, 174, '#38bdf8', 13, '#38bdf8');
      updateHUD();
      return;
    }

    const prev1 = sequence.length >= 1 ? sequence[sequence.length - 1] : -1;
    const prev2 = sequence.length >= 2 ? sequence[sequence.length - 2] : -1;
    sequence.push(pickNextPad(padCount, prev1, prev2));
    enterAnnounce();
  }

  function startGame() {
    if (audio) {
      audio.unlock();
      audio.setTempo(96);
    }

    score = 0;
    mult = 1;
    syncStreak = 0;
    perfectSyncs = 0;
    longestEcho = 0;
    clearStreak = 0;
    shields = MAX_SHIELDS;
    replayCharges = 1;
    padGlow.fill(0);
    padWrong.fill(0);
    padExpected.fill(0);
    ripples = [];
    particles = [];
    callouts = [];
    shakeMag = 0;
    waveEnergy = 0.25;
    waveRgb = '56, 189, 248';
    hoverPad = -1;

    overlayStart.classList.replace('overlay--visible', 'overlay--hidden');
    overlayGameOver.classList.replace('overlay--visible', 'overlay--hidden');
    newHighNotice.style.display = 'none';

    startRound(1);
    updateHUD();
  }

  function triggerReplay() {
    if (phase !== Phase.INPUT || replayCharges <= 0) return;
    if (audio) {
      audio.unlock();
      audio.playReplay();
    }
    replayCharges -= 1;
    mult = Math.max(1, mult - 1);
    syncStreak = 0;
    spawnCallout('↻ REPLAY', WORLD.width / 2, 160, '#38bdf8', 16, '#38bdf8');
    spawnRipple(renderer.DECK.cx, renderer.DECK.cy, '56, 189, 248', renderer.DECK.coreR, renderer.DECK.outerR + 40, 2.5, 240);
    enterPlayback();
  }

  function handlePadInput(padIndex) {
    if (phase !== Phase.INPUT || padIndex < 0 || padIndex >= padCount) return;
    if (audio) audio.unlock();

    const expected = expectedSequence[inputIndex];
    const stepInterval = getStepInterval();

    if (padIndex === expected) {
      // Correct note! Check Rhythm Sync window for bonus multiplier
      const inSync = inputIndex === 0
        ? inputStepTimer <= stepInterval * 1.45
        : Math.abs(inputStepTimer - stepInterval) <= stepInterval * 0.35;

      triggerPadVisual(padIndex, 1.0);
      if (audio) {
        audio.playPad(padIndex, {
          duration: Math.max(0.24, stepInterval * 0.65),
          isDemo: false
        });
      }

      if (inSync) {
        syncStreak += 1;
        perfectSyncs += 1;
        mult = Math.min(5, 1 + Math.floor(syncStreak / 2));
        if (audio) audio.playPerfectSync();
      } else if (inputStepTimer > stepInterval * 2.8) {
        syncStreak = 0;
        mult = Math.max(1, mult - 1);
      }

      const notePts = Math.round((inSync ? 75 : 50) * mult);
      score += notePts;

      const padPos = renderer.getPadCenter(padIndex, padCount, renderer.DECK.outerR - 22);
      if (inSync) {
        spawnCallout(`+${notePts} SYNC`, padPos.x, padPos.y - 16, '#facc15', 13, '#fb923c');
      } else {
        spawnCallout(`+${notePts}`, padPos.x, padPos.y - 14, '#e2e8f0', 12, '#38bdf8');
      }

      inputIndex += 1;
      inputStepTimer = 0;

      if (inputIndex >= expectedSequence.length) {
        // Round complete!
        longestEcho = Math.max(longestEcho, sequence.length);
        clearStreak += 1;
        const roundBonus = round * 100 * mult;
        const overdriveBonus = isOverdrive ? round * 100 * mult : 0;
        score += roundBonus + overdriveBonus;

        if (audio) audio.playRoundClear(false);
        spawnRipple(renderer.DECK.cx, renderer.DECK.cy, '6, 214, 160', renderer.DECK.coreR, renderer.DECK.outerR + 100, 3.2, 230);
        spawnCallout(`+${roundBonus + overdriveBonus} CLEAR`, WORLD.width / 2, 146, '#06d6a0', 17, '#06d6a0');

        if (isOverdrive) {
          spawnCallout('⚡ OVERDRIVE ×2', WORLD.width / 2, 174, '#facc15', 13, '#facc15');
        }

        if (clearStreak > 0 && clearStreak % 5 === 0 && shields < MAX_SHIELDS) {
          shields += 1;
          pulseShieldPip(shields);
          spawnCallout('SHIELD RESTORED', WORLD.width / 2, 202, '#38bdf8', 13, '#38bdf8');
        }

        phase = Phase.ROUND_CLEAR;
        phaseDuration = 0.85;
        phaseTimer = 0;
      }

      updateHUD();
      return;
    }

    // Wrong pad — crack 1 Echo Shield
    shields = Math.max(0, shields - 1);
    mult = 1;
    syncStreak = 0;
    clearStreak = 0;
    padWrong[padIndex] = 1;
    padExpected[expected] = 1;
    shakeMag = 10;
    waveEnergy = 0.95;
    waveRgb = '251, 113, 133';
    spawnPadSparks(padIndex, 16, '251, 113, 133');

    if (shields > 0) {
      if (audio) audio.playShieldBreak();
      spawnCallout('SHIELD CRACKED', WORLD.width / 2, 148, '#fb7185', 17, '#fb7185');
      spawnCallout(`EXPECTED PAD ${expected + 1}`, WORLD.width / 2, 176, '#facc15', 13, '#facc15');
      phase = Phase.SHIELD_RECOVER;
      phaseDuration = 1.05;
      phaseTimer = 0;
    } else {
      if (audio) audio.playGameOver();
      spawnCallout('SIGNAL LOST', WORLD.width / 2, 148, '#fb7185', 19, '#fb7185');
      phase = Phase.FAIL_OUT;
      phaseDuration = 0.68;
      phaseTimer = 0;
    }

    updateHUD();
  }

  function finishGameOver() {
    phase = Phase.GAMEOVER;
    let isNewHigh = false;
    if (score > highScore) {
      highScore = score;
      Store.set('high-score', highScore);
      isNewHigh = true;
    }
    if (round > bestRound) {
      bestRound = round;
      Store.set('best-round', bestRound);
    }
    if (longestEcho > bestLength) {
      bestLength = longestEcho;
      Store.set('best-length', bestLength);
    }

    finalScore.textContent = score.toLocaleString();
    finalRound.textContent = String(round);
    finalLength.textContent = String(longestEcho);
    finalSyncs.textContent = String(perfectSyncs);
    finalBestRound.textContent = String(bestRound);
    newHighNotice.style.display = isNewHigh ? 'block' : 'none';

    updateHUD();
    overlayGameOver.classList.replace('overlay--hidden', 'overlay--visible');
  }

  // --- Fixed-Timestep Update (1/60s) ---
  function update(dt) {
    time += dt;

    // Smooth decays
    beatFlash = Math.max(0, beatFlash - dt * 3.8);
    morphBloom = Math.max(0, morphBloom - dt * 1.15);
    shakeMag = Math.max(0, shakeMag - dt * 26);
    waveEnergy += (0.09 - waveEnergy) * Math.min(1, dt * 4.2);

    for (let i = 0; i < MAX_PADS; i++) {
      padGlow[i] = Math.max(0, padGlow[i] - dt * 2.5);
      padWrong[i] = Math.max(0, padWrong[i] - dt * (phase === Phase.SHIELD_RECOVER || phase === Phase.FAIL_OUT ? 0.5 : 2.2));
      padExpected[i] = Math.max(0, padExpected[i] - dt * (phase === Phase.SHIELD_RECOVER || phase === Phase.FAIL_OUT ? 0.35 : 2.0));
    }

    // Update ripples
    for (let i = ripples.length - 1; i >= 0; i--) {
      const r = ripples[i];
      r.radius += r.speed * dt;
      r.alpha = Math.max(0, 0.72 * (1 - r.radius / r.maxRadius));
      if (r.radius >= r.maxRadius) ripples.splice(i, 1);
    }

    // Update particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      p.alpha = Math.max(0, p.life / p.maxLife);
      if (p.life <= 0) particles.splice(i, 1);
    }

    // Update floating callouts
    for (let i = callouts.length - 1; i >= 0; i--) {
      const c = callouts[i];
      c.life -= dt;
      c.y += c.vy * dt;
      c.vy *= 0.95;
      c.alpha = Math.max(0, Math.min(1, (c.life / c.maxLife) * 1.4));
      if (c.life <= 0) callouts.splice(i, 1);
    }

    // Phase-specific simulation
    if (phase === Phase.START || phase === Phase.GAMEOVER) {
      ambientTimer += dt;
      if (ambientTimer >= 0.95) {
        ambientTimer = 0;
        const color = renderer.getPadColor(ambientPad);
        padGlow[ambientPad] = 0.55;
        waveEnergy = 0.42;
        waveRgb = color.rgb;
        beatFlash = 0.45;
        ambientPad = (ambientPad + 1) % padCount;
      }
      return;
    }

    if (phase === Phase.MORPH) {
      phaseTimer += dt;
      if (phaseTimer >= phaseDuration) {
        enterAnnounce();
      }
      return;
    }

    if (phase === Phase.ANNOUNCE) {
      phaseTimer += dt;
      if (phaseTimer >= phaseDuration) {
        enterPlayback();
      }
      return;
    }

    if (phase === Phase.PLAYBACK) {
      playbackStepTimer -= dt;
      if (playbackStepTimer <= 0) {
        playbackIndex += 1;
        if (playbackIndex >= sequence.length) {
          enterInput();
          return;
        }
        const stepInterval = getStepInterval();
        const pad = sequence[playbackIndex];
        const noteDur = Math.max(0.22, stepInterval * 0.62);
        triggerPadVisual(pad, 1.0);
        beatFlash = playbackIndex % 2 === 0 ? 1.0 : 0.6;
        if (audio) {
          audio.playBeatPulse(playbackIndex % 2 === 0, isOverdrive);
          audio.playPad(pad, { duration: noteDur, isDemo: true });
        }
        playbackStepTimer = stepInterval;
      }
      return;
    }

    if (phase === Phase.INPUT) {
      inputStepTimer += dt;
      return;
    }

    if (phase === Phase.ROUND_CLEAR) {
      phaseTimer += dt;
      if (phaseTimer >= phaseDuration) {
        startRound(round + 1);
      }
      return;
    }

    if (phase === Phase.SHIELD_RECOVER) {
      phaseTimer += dt;
      if (phaseTimer >= phaseDuration) {
        enterPlayback();
      }
      return;
    }

    if (phase === Phase.FAIL_OUT) {
      phaseTimer += dt;
      if (phaseTimer >= phaseDuration) {
        finishGameOver();
      }
    }
  }

  function getCoreReadout() {
    switch (phase) {
      case Phase.START:
        return { title: 'STANDBY', sub: 'ECHO DECK READY', subColor: 'rgba(193, 203, 216, 0.85)', progress: 0, progressRgb: '56, 189, 248' };
      case Phase.MORPH:
        return { title: `${pendingPadCount} PADS`, sub: 'RING EXPANDING', subColor: '#facc15', progress: phaseTimer / phaseDuration, progressRgb: '168, 85, 247' };
      case Phase.ANNOUNCE:
        return isOverdrive
          ? { title: `ROUND ${round}`, sub: '⚡ OVERDRIVE', subColor: '#facc15', progress: phaseTimer / phaseDuration, progressRgb: '250, 204, 21' }
          : { title: `ROUND ${round}`, sub: `${sequence.length} NOTES`, subColor: '#38bdf8', progress: phaseTimer / phaseDuration, progressRgb: '56, 189, 248' };
      case Phase.PLAYBACK: {
        const shown = Math.max(1, Math.min(sequence.length, playbackIndex + 1));
        return {
          title: 'LISTEN',
          sub: `${shown} / ${sequence.length}`,
          subColor: '#c084fc',
          progress: sequence.length > 0 ? shown / sequence.length : 0,
          progressRgb: isOverdrive ? '250, 204, 21' : '168, 85, 247'
        };
      }
      case Phase.INPUT:
        return {
          title: isOverdrive ? 'OVERDRIVE' : 'ECHO',
          sub: `${inputIndex} / ${expectedSequence.length}`,
          subColor: isOverdrive ? '#facc15' : '#06d6a0',
          progress: expectedSequence.length > 0 ? inputIndex / expectedSequence.length : 0,
          progressRgb: isOverdrive ? '250, 204, 21' : '6, 214, 160'
        };
      case Phase.ROUND_CLEAR:
        return { title: 'SYNC OK', sub: `STREAK ${clearStreak}`, subColor: '#06d6a0', progress: 1, progressRgb: '6, 214, 160' };
      case Phase.SHIELD_RECOVER:
        return { title: 'CRACKED', sub: 'REPLAYING...', subColor: '#fb7185', progress: phaseTimer / phaseDuration, progressRgb: '251, 113, 133' };
      case Phase.FAIL_OUT:
      case Phase.GAMEOVER:
        return { title: 'OFFLINE', sub: 'SIGNAL FADED', subColor: '#fb7185', progress: 0, progressRgb: '251, 113, 133' };
      default:
        return { title: '', sub: '', subColor: '#ffffff', progress: 0, progressRgb: '56, 189, 248' };
    }
  }

  function renderFrame() {
    const core = getCoreReadout();
    renderer.render(ctx, {
      time,
      phase,
      padCount,
      bpm,
      isOverdrive,
      sequenceLength: sequence.length,
      playbackIndex,
      inputIndex,
      padGlow,
      padWrong,
      padExpected,
      hoverPad,
      interactive: phase === Phase.INPUT,
      coreHovered,
      canReplay: phase === Phase.INPUT && replayCharges > 0,
      beatFlash,
      morphBloom,
      waveEnergy,
      waveFreq,
      waveRgb,
      shakeMag,
      ripples,
      particles,
      callouts,
      coreTitle: core.title,
      coreSub: core.sub,
      coreSubColor: core.subColor,
      progress: core.progress,
      progressRgb: core.progressRgb
    });
  }

  function loop(ts) {
    if (!lastFrameTs) lastFrameTs = ts;
    const frameDt = Math.min((ts - lastFrameTs) / 1000, MAX_FRAME_DT);
    lastFrameTs = ts;

    accumulator += frameDt;
    while (accumulator >= FRAME_DT) {
      update(FRAME_DT);
      accumulator -= FRAME_DT;
    }

    renderFrame();
    requestAnimationFrame(loop);
  }

  // --- Events & Controls ---
  function bindEvents() {
    window.addEventListener('resize', resizeCanvas);

    btnStart.addEventListener('click', startGame);
    btnRestart.addEventListener('click', startGame);
    btnReplay.addEventListener('click', triggerReplay);

    if (btnMute && audio) {
      btnMute.addEventListener('click', () => {
        audio.unlock();
        audio.toggleMute();
        syncMuteButton();
      });
    }

    canvas.addEventListener('pointermove', (e) => {
      const pt = pointerToWorld(e);
      const hit = renderer.hitTest(pt.x, pt.y, padCount);
      hoverPad = hit.zone === 'pad' ? hit.padIndex : -1;
      coreHovered = hit.zone === 'core';
      if (phase === Phase.INPUT && (hoverPad !== -1 || (coreHovered && replayCharges > 0))) {
        canvas.style.cursor = 'pointer';
      } else {
        canvas.style.cursor = 'default';
      }
    });

    canvas.addEventListener('pointerleave', () => {
      hoverPad = -1;
      coreHovered = false;
    });

    canvas.addEventListener('pointerdown', (e) => {
      if (audio) audio.unlock();
      if (phase !== Phase.INPUT) return;

      const pt = pointerToWorld(e);
      const hit = renderer.hitTest(pt.x, pt.y, padCount);
      if (hit.zone === 'pad') {
        handlePadInput(hit.padIndex);
      } else if (hit.zone === 'core' && replayCharges > 0) {
        triggerReplay();
      }
    });

    window.addEventListener('keydown', (e) => {
      const target = e.target;
      const isTyping = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (isTyping || e.ctrlKey || e.metaKey || e.altKey) return;

      if (audio) audio.unlock();

      if (e.code === 'KeyM') {
        if (audio) {
          audio.toggleMute();
          syncMuteButton();
        }
        return;
      }

      if ((phase === Phase.START || phase === Phase.GAMEOVER) && (e.code === 'Space' || e.code === 'Enter')) {
        e.preventDefault();
        startGame();
        return;
      }

      if (phase !== Phase.INPUT) return;

      if (e.code === 'KeyR') {
        e.preventDefault();
        triggerReplay();
        return;
      }

      // Direct number keys 1-8 (top row & numpad)
      const digitMatch = /^(?:Digit|Numpad)([1-8])$/.exec(e.code);
      if (digitMatch) {
        const idx = Number(digitMatch[1]) - 1;
        if (idx < padCount) {
          e.preventDefault();
          handlePadInput(idx);
        }
        return;
      }

      // Compass controls (WASD & Arrows) during 4-pad Act I
      if (padCount === 4) {
        if (e.code === 'KeyW' || e.code === 'ArrowUp') {
          e.preventDefault();
          handlePadInput(0);
        } else if (e.code === 'KeyD' || e.code === 'ArrowRight') {
          e.preventDefault();
          handlePadInput(1);
        } else if (e.code === 'KeyS' || e.code === 'ArrowDown') {
          e.preventDefault();
          handlePadInput(2);
        } else if (e.code === 'KeyA' || e.code === 'ArrowLeft') {
          e.preventDefault();
          handlePadInput(3);
        }
      }
    });
  }

  function init() {
    resizeCanvas();
    syncMuteButton();
    updateHUD();
    bindEvents();
    requestAnimationFrame(loop);
  }

  init();
})();
