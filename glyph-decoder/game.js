/* ============================================
   Glyph Decoder — Game Logic
   ============================================ */

(function () {
  'use strict';

  // --- Glyph Sets (3 tiers of 6 symbols = 18 total) ---
  const GLYPH_TIERS = [
    ['⌬', '◈', '⟡', '⌖', '◬', '⬡'], // Tier 0
    ['⊛', '⊕', '⊗', '⏣', '⎔', '⬢'], // Tier 1
    ['◎', '⊞', '⊠', '⋈', '⊶', '⊡']  // Tier 2
  ];

  const GLYPH_TIER_LOOKUP = {};
  GLYPH_TIERS.forEach((tierList, tierIdx) => {
    tierList.forEach(g => {
      GLYPH_TIER_LOOKUP[g] = tierIdx;
    });
  });

  const STORAGE_BEST_SCORE = 'arcade.glyph-decoder.best-score';
  const STORAGE_BEST_STREAK = 'arcade.glyph-decoder.best-streak';

  // --- Difficulty config per level (palette always <= 9 so keys 1-9 cover every glyph) ---
  function getLevelConfig(level) {
    const patternLength = Math.min(3 + Math.floor((level - 1) / 3), 8);
    const numHidden = Math.min(Math.max(1, Math.floor((level + 1) / 2)), Math.min(patternLength, 6));
    const timerSeconds = Math.max(7, 20 - (level - 1) * 1.05);
    const paletteExtra = Math.min(9 - numHidden, 2 + Math.floor((level - 1) / 3));
    const tier = Math.min(Math.floor((level - 1) / 4), GLYPH_TIERS.length - 1);

    return { patternLength, numHidden, timerSeconds, paletteExtra, tier };
  }

  // --- State ---
  const state = {
    screen: 'title', // title | game | gameover
    level: 1,
    score: 0,
    streak: 0,
    runBestStreak: 0,
    bestScore: 0,
    bestStreak: 0,
    isNewBest: false,
    decoded: 0,
    integrity: 3,
    maxIntegrity: 3,
    repingCharges: 1,
    maxReping: 3,
    repingActive: false,
    resolving: false,
    memorizePhase: false,
    memorizeElapsed: 0,
    memorizeDuration: 0,
    pattern: [],
    hiddenIndices: [],
    answerSlots: [], // Array of { glyph, paletteIdx } | null
    usedPaletteIndices: new Set(),
    palette: [],
    timerTotal: 0,
    timerRemaining: 0,
    lastTickSecond: null,
    rafId: null,
    lastTickTs: 0,
    scheduledTimers: [],
    lastPoppedSlot: -1
  };

  // --- DOM refs ---
  const $ = id => document.getElementById(id);
  const dom = {
    hudLevel: $('hud-level'),
    hudScore: $('hud-score'),
    hudStreak: $('hud-streak'),
    hudBest: $('hud-best'),
    screenTitle: $('screen-title'),
    screenGame: $('screen-game'),
    screenGameover: $('screen-gameover'),
    btnMute: $('btn-mute'),
    integrityBars: [
      $('integrity-bar-1'),
      $('integrity-bar-2'),
      $('integrity-bar-3')
    ],
    timerReadout: $('timer-readout'),
    timerBar: $('timer-bar'),
    timerFill: $('timer-fill'),
    transmissionText: $('transmission-text'),
    patternGlyphs: $('pattern-glyphs'),
    answerSlots: $('answer-slots'),
    paletteGlyphs: $('palette-glyphs'),
    btnStart: $('btn-start'),
    btnReping: $('btn-reping'),
    repingCount: $('reping-count'),
    btnClear: $('btn-clear'),
    btnSubmit: $('btn-submit'),
    btnRetry: $('btn-retry'),
    resultFlash: $('result-flash'),
    resultIcon: $('result-icon'),
    resultText: $('result-text'),
    resultSub: $('result-sub'),
    goNewBest: $('go-new-best'),
    goScore: $('go-score'),
    goLevel: $('go-level'),
    goDecoded: $('go-decoded'),
    goStreak: $('go-streak'),
    goBestStreak: $('go-best-streak')
  };

  // --- Utilities ---
  function shuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function pickRandom(arr, n) {
    return shuffle(arr).slice(0, n);
  }

  function schedule(fn, ms) {
    const id = setTimeout(() => {
      state.scheduledTimers = state.scheduledTimers.filter(t => t !== id);
      fn();
    }, ms);
    state.scheduledTimers.push(id);
    return id;
  }

  function clearScheduled() {
    state.scheduledTimers.forEach(id => clearTimeout(id));
    state.scheduledTimers = [];
  }

  // --- Audio helpers ---
  function getAudio() {
    return typeof window !== 'undefined' && window.GDAudio ? window.GDAudio : null;
  }

  function syncMuteButton() {
    const audio = getAudio();
    const muted = audio ? audio.isMuted() : false;
    dom.btnMute.textContent = muted ? '🔇 MUTE' : '🔊 SFX';
    dom.btnMute.classList.toggle('mute-btn--muted', muted);
    dom.btnMute.setAttribute('aria-pressed', muted ? 'true' : 'false');
  }

  function toggleMute() {
    const audio = getAudio();
    if (!audio) return;
    audio.toggleMute();
    syncMuteButton();
  }

  // --- Guarded localStorage persistence ---
  function loadBestStats() {
    try {
      const scoreRaw = localStorage.getItem(STORAGE_BEST_SCORE) || localStorage.getItem('glyphDecoder_best') || '0';
      const parsedScore = parseInt(scoreRaw, 10);
      state.bestScore = Number.isFinite(parsedScore) && parsedScore > 0 ? parsedScore : 0;

      const streakRaw = localStorage.getItem(STORAGE_BEST_STREAK) || '0';
      const parsedStreak = parseInt(streakRaw, 10);
      state.bestStreak = Number.isFinite(parsedStreak) && parsedStreak > 0 ? parsedStreak : 0;
    } catch {
      state.bestScore = 0;
      state.bestStreak = 0;
    }
  }

  function saveBestStats() {
    try {
      localStorage.setItem(STORAGE_BEST_SCORE, String(state.bestScore));
      localStorage.setItem(STORAGE_BEST_STREAK, String(state.bestStreak));
    } catch {
      // Ignore storage quota or private browsing errors
    }
  }

  // --- Screen switching ---
  function showScreen(name) {
    state.screen = name;
    dom.screenTitle.classList.toggle('screen--active', name === 'title');
    dom.screenGame.classList.toggle('screen--active', name === 'game');
    dom.screenGameover.classList.toggle('screen--active', name === 'gameover');
  }

  // --- HUD & Console Status Updates ---
  function updateHUD() {
    dom.hudLevel.textContent = state.level;
    dom.hudScore.textContent = state.score;
    dom.hudStreak.textContent = state.streak;
    dom.hudBest.textContent = state.bestScore;
  }

  function updateIntegrityUI(restoredIndex) {
    dom.integrityBars.forEach((bar, idx) => {
      if (!bar) return;
      const active = idx < state.integrity;
      bar.classList.toggle('integrity-bar--lost', !active);
      bar.classList.remove('integrity-bar--restored');
      if (active && idx === restoredIndex) {
        // Trigger reflow so animation replays cleanly
        void bar.offsetWidth;
        bar.classList.add('integrity-bar--restored');
      }
    });
  }

  function updateActionButtons() {
    const canInteract = state.screen === 'game' && !state.memorizePhase && !state.resolving;
    const anyFilled = state.answerSlots.some(s => s !== null);
    const allFilled = state.answerSlots.length > 0 && state.answerSlots.every(s => s !== null);

    dom.btnClear.disabled = !canInteract || !anyFilled;
    dom.btnSubmit.disabled = !canInteract || !allFilled;

    dom.repingCount.textContent = state.repingCharges;
    dom.btnReping.disabled = !canInteract || state.repingActive || state.repingCharges <= 0;
  }

  // --- Pattern generation ---
  function generateRound() {
    const config = getLevelConfig(state.level);

    let pool = [];
    for (let t = 0; t <= config.tier; t++) {
      pool = pool.concat(GLYPH_TIERS[t]);
    }

    const patternGlyphs = [];
    for (let i = 0; i < config.patternLength; i++) {
      patternGlyphs.push(pool[Math.floor(Math.random() * pool.length)]);
    }
    state.pattern = patternGlyphs;

    const allIndices = patternGlyphs.map((_, i) => i);
    state.hiddenIndices = pickRandom(allIndices, config.numHidden).sort((a, b) => a - b);

    const hiddenGlyphs = state.hiddenIndices.map(i => patternGlyphs[i]);
    const usedSet = new Set(hiddenGlyphs);
    const distractorPool = pool.filter(g => !usedSet.has(g));
    const distractors = pickRandom(distractorPool, Math.min(config.paletteExtra, distractorPool.length));
    state.palette = shuffle([...hiddenGlyphs, ...distractors]);

    state.answerSlots = new Array(config.numHidden).fill(null);
    state.usedPaletteIndices.clear();
    state.lastPoppedSlot = -1;

    state.timerTotal = config.timerSeconds;
    state.timerRemaining = config.timerSeconds;
    state.lastTickSecond = null;
    state.repingActive = false;
    state.resolving = false;
    state.memorizePhase = true;
    state.memorizeElapsed = 0;
  }

  // --- Rendering ---
  function getTierClass(glyph) {
    const tier = GLYPH_TIER_LOOKUP[glyph] || 0;
    return 'glyph-cell--t' + tier;
  }

  function renderPattern(opts) {
    const options = opts || {};
    const revealAll = !!options.revealAll;
    const repingFlash = !!options.repingFlash;

    dom.patternGlyphs.innerHTML = '';
    state.pattern.forEach((glyph, i) => {
      const cell = document.createElement('div');
      cell.className = 'glyph-cell glyph-cell--pattern ' + getTierClass(glyph);
      cell.textContent = glyph;

      const isHiddenSlot = state.hiddenIndices.includes(i);
      if (!revealAll && !repingFlash && !state.memorizePhase && isHiddenSlot) {
        cell.classList.add('glyph-cell--hidden');
      } else if (repingFlash && isHiddenSlot) {
        cell.classList.add('glyph-cell--reping');
      }

      dom.patternGlyphs.appendChild(cell);
    });
  }

  function renderAnswerSlots() {
    dom.answerSlots.innerHTML = '';
    const nextEmptyIdx = state.answerSlots.indexOf(null);

    state.answerSlots.forEach((entry, i) => {
      const cell = document.createElement('div');
      cell.className = 'glyph-cell glyph-cell--answer';

      if (entry) {
        cell.classList.add('glyph-cell--filled', getTierClass(entry.glyph));
        if (i === state.lastPoppedSlot) {
          cell.classList.add('glyph-cell--pop');
        }
        cell.textContent = entry.glyph;
        cell.title = 'Click to remove';
      } else if (!state.memorizePhase && !state.resolving && i === nextEmptyIdx) {
        cell.classList.add('glyph-cell--next');
      }

      cell.dataset.index = i;
      cell.addEventListener('click', () => removeFromSlot(i));
      dom.answerSlots.appendChild(cell);
    });

    state.lastPoppedSlot = -1;
    updateActionButtons();
  }

  function renderPalette() {
    dom.paletteGlyphs.innerHTML = '';
    state.palette.forEach((glyph, i) => {
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'glyph-cell glyph-cell--palette ' + getTierClass(glyph);
      if (state.usedPaletteIndices.has(i)) {
        cell.classList.add('glyph-cell--used');
        cell.disabled = true;
      }
      cell.dataset.paletteIndex = i;
      cell.setAttribute('aria-label', `Glyph ${i + 1}`);

      const sym = document.createElement('span');
      sym.textContent = glyph;
      cell.appendChild(sym);

      if (i < 9) {
        const keyBadge = document.createElement('span');
        keyBadge.className = 'glyph-key';
        keyBadge.textContent = String(i + 1);
        cell.appendChild(keyBadge);
      }

      cell.addEventListener('click', () => addToSlot(i));
      dom.paletteGlyphs.appendChild(cell);
    });
  }

  function syncPaletteDisabledState() {
    const palCells = dom.paletteGlyphs.children;
    for (let i = 0; i < palCells.length; i++) {
      const used = state.usedPaletteIndices.has(i);
      palCells[i].classList.toggle('glyph-cell--used', used);
      palCells[i].disabled = used;
    }
  }

  // --- Slot interactions ---
  function addToSlot(paletteIdx) {
    if (state.screen !== 'game' || state.memorizePhase || state.resolving) return;
    if (paletteIdx < 0 || paletteIdx >= state.palette.length) return;
    if (state.usedPaletteIndices.has(paletteIdx)) return;

    const emptyIdx = state.answerSlots.indexOf(null);
    if (emptyIdx === -1) return;

    const glyph = state.palette[paletteIdx];
    state.answerSlots[emptyIdx] = { glyph, paletteIdx };
    state.usedPaletteIndices.add(paletteIdx);
    state.lastPoppedSlot = emptyIdx;

    const audio = getAudio();
    if (audio) audio.playGlyph(glyph);

    syncPaletteDisabledState();
    renderAnswerSlots();
  }

  function removeFromSlot(slotIdx) {
    if (state.screen !== 'game' || state.memorizePhase || state.resolving) return;
    const entry = state.answerSlots[slotIdx];
    if (!entry) return;

    state.answerSlots[slotIdx] = null;
    state.usedPaletteIndices.delete(entry.paletteIdx);

    const audio = getAudio();
    if (audio) audio.playRemove();

    syncPaletteDisabledState();
    renderAnswerSlots();
  }

  function undoLastSlot() {
    if (state.screen !== 'game' || state.memorizePhase || state.resolving) return;
    for (let i = state.answerSlots.length - 1; i >= 0; i--) {
      if (state.answerSlots[i] !== null) {
        removeFromSlot(i);
        return;
      }
    }
  }

  function clearSlots() {
    if (state.screen !== 'game' || state.memorizePhase || state.resolving) return;
    if (!state.answerSlots.some(s => s !== null)) return;

    state.answerSlots.fill(null);
    state.usedPaletteIndices.clear();

    const audio = getAudio();
    if (audio) audio.playClear();

    syncPaletteDisabledState();
    renderAnswerSlots();
  }

  // --- Re-Ping Flash ---
  function triggerReping() {
    if (state.screen !== 'game' || state.memorizePhase || state.resolving) return;
    if (state.repingActive || state.repingCharges <= 0) return;

    state.repingCharges -= 1;
    state.repingActive = true;
    updateActionButtons();

    const audio = getAudio();
    if (audio) audio.playReping();

    renderPattern({ repingFlash: true });
    dom.transmissionText.textContent = 'Re-Ping pulse active — lock motif!';

    state.hiddenIndices.forEach((patIdx, idx) => {
      schedule(() => {
        if (state.screen !== 'game' || !state.repingActive) return;
        const a = getAudio();
        if (a) a.playGlyph(state.pattern[patIdx], { emphasis: true, volume: 0.14 });
      }, 90 + idx * 110);
    });

    schedule(() => {
      if (state.screen !== 'game') return;
      state.repingActive = false;
      if (!state.resolving && !state.memorizePhase) {
        renderPattern();
        dom.transmissionText.textContent = 'Decode the missing glyphs!';
        updateActionButtons();
      }
    }, 900);
  }

  // --- rAF Timer Loop ---
  function updateTimerDisplay() {
    if (state.memorizePhase) {
      const progress = state.memorizeDuration > 0
        ? Math.min(1, Math.max(0, state.memorizeElapsed / state.memorizeDuration))
        : 1;
      dom.timerFill.style.transform = `scaleX(${progress.toFixed(4)})`;
      dom.timerFill.classList.remove('timer-bar__fill--warning', 'timer-bar__fill--critical');
      dom.timerFill.classList.add('timer-bar__fill--memorize');
      dom.timerReadout.textContent = 'LOCK';
      dom.timerReadout.classList.remove('timer-readout--warning', 'timer-readout--critical');
      return;
    }

    const ratio = state.timerTotal > 0 ? Math.max(0, state.timerRemaining / state.timerTotal) : 0;
    const pct = ratio * 100;
    dom.timerFill.style.transform = `scaleX(${ratio.toFixed(4)})`;
    dom.timerFill.classList.remove('timer-bar__fill--memorize', 'timer-bar__fill--warning', 'timer-bar__fill--critical');
    dom.timerReadout.classList.remove('timer-readout--warning', 'timer-readout--critical');

    if (pct <= 20) {
      dom.timerFill.classList.add('timer-bar__fill--critical');
      dom.timerReadout.classList.add('timer-readout--critical');
    } else if (pct <= 40) {
      dom.timerFill.classList.add('timer-bar__fill--warning');
      dom.timerReadout.classList.add('timer-readout--warning');
    }

    dom.timerReadout.textContent = state.timerRemaining.toFixed(1) + 's';
  }

  function stopLoop() {
    if (state.rafId !== null) {
      cancelAnimationFrame(state.rafId);
      state.rafId = null;
    }
    state.lastTickTs = 0;
  }

  function startLoop() {
    stopLoop();
    state.lastTickTs = performance.now();
    const step = (now) => {
      if (state.screen !== 'game') {
        stopLoop();
        return;
      }

      if (!state.lastTickTs) {
        state.lastTickTs = now;
      }
      const dt = Math.min((now - state.lastTickTs) / 1000, 0.1);
      state.lastTickTs = now;

      if (state.memorizePhase) {
        state.memorizeElapsed += dt * 1000;
        updateTimerDisplay();
        if (state.memorizeElapsed >= state.memorizeDuration) {
          finishMemorizePhase();
        }
      } else if (!state.resolving && !state.repingActive) {
        state.timerRemaining = Math.max(0, state.timerRemaining - dt);
        updateTimerDisplay();

        // Subtle audio tick during the final 3 seconds
        if (state.timerRemaining > 0 && state.timerRemaining <= 3.0) {
          const sec = Math.ceil(state.timerRemaining);
          if (sec !== state.lastTickSecond) {
            state.lastTickSecond = sec;
            const audio = getAudio();
            if (audio) audio.playTimerTick(sec <= 1);
          }
        }

        if (state.timerRemaining <= 0) {
          handleTimeout();
          return;
        }
      }

      state.rafId = requestAnimationFrame(step);
    };
    state.rafId = requestAnimationFrame(step);
  }

  function finishMemorizePhase() {
    if (!state.memorizePhase || state.screen !== 'game') return;
    state.memorizePhase = false;

    const audio = getAudio();
    if (audio) audio.playSignalHide();

    dom.transmissionText.textContent = 'Decode the missing glyphs!';
    dom.paletteGlyphs.style.opacity = '';
    dom.paletteGlyphs.style.pointerEvents = '';

    renderPattern();
    renderAnswerSlots();
    updateTimerDisplay();
  }

  // --- Submission & Resolution ---
  function submitAnswer() {
    if (state.screen !== 'game' || state.memorizePhase || state.resolving) return;
    if (state.answerSlots.some(s => s === null)) return;

    state.resolving = true;
    state.repingActive = false;
    stopLoop();
    updateActionButtons();

    let allCorrect = true;
    const answerCells = dom.answerSlots.children;
    const patternCells = dom.patternGlyphs.children;

    // Reveal the full true signal for immediate visual confirmation
    state.pattern.forEach((glyph, idx) => {
      if (patternCells[idx]) {
        patternCells[idx].classList.remove('glyph-cell--hidden', 'glyph-cell--reping');
      }
    });

    state.hiddenIndices.forEach((patIdx, slotIdx) => {
      const expected = state.pattern[patIdx];
      const entry = state.answerSlots[slotIdx];
      const given = entry ? entry.glyph : null;
      const aCell = answerCells[slotIdx];
      const pCell = patternCells[patIdx];

      if (given === expected) {
        if (aCell) aCell.classList.add('glyph-cell--correct');
        if (pCell) pCell.classList.add('glyph-cell--diag-match');
      } else {
        allCorrect = false;
        if (aCell) {
          aCell.classList.add('glyph-cell--wrong');
          const badge = document.createElement('span');
          badge.className = 'glyph-cell__expected';
          badge.textContent = expected;
          aCell.appendChild(badge);
        }
        if (pCell) pCell.classList.add('glyph-cell--diag-expected');
      }
    });

    if (allCorrect) {
      handleCorrect();
    } else {
      handleWrong('Wrong Pattern');
    }
  }

  function handleTimeout() {
    if (state.screen !== 'game' || state.resolving) return;
    state.resolving = true;
    state.repingActive = false;
    stopLoop();
    updateActionButtons();

    const answerCells = dom.answerSlots.children;
    const patternCells = dom.patternGlyphs.children;

    state.pattern.forEach((_, idx) => {
      if (patternCells[idx]) {
        patternCells[idx].classList.remove('glyph-cell--hidden', 'glyph-cell--reping');
      }
    });

    state.hiddenIndices.forEach((patIdx, slotIdx) => {
      const expected = state.pattern[patIdx];
      const entry = state.answerSlots[slotIdx];
      const given = entry ? entry.glyph : null;
      const aCell = answerCells[slotIdx];
      const pCell = patternCells[patIdx];

      if (given === expected) {
        if (aCell) aCell.classList.add('glyph-cell--correct');
        if (pCell) pCell.classList.add('glyph-cell--diag-match');
      } else {
        if (aCell) {
          aCell.classList.add('glyph-cell--wrong');
          const badge = document.createElement('span');
          badge.className = 'glyph-cell__expected';
          badge.textContent = expected;
          aCell.appendChild(badge);
        }
        if (pCell) pCell.classList.add('glyph-cell--diag-expected');
      }
    });

    handleWrong('Signal Timeout');
  }

  function handleCorrect() {
    const timeBonus = Math.round(state.timerRemaining * 10);
    const streakBonus = state.streak * 25;
    const basePoints = 100 * state.level;
    let points = basePoints + timeBonus + streakBonus;

    state.streak += 1;
    state.decoded += 1;
    if (state.streak > state.runBestStreak) state.runBestStreak = state.streak;
    if (state.streak > state.bestStreak) state.bestStreak = state.streak;

    // 5-streak Signal Integrity recovery / Re-Ping charge / Overdrive bonus
    let milestoneSub = `Streak ×${state.streak}`;
    let isMilestone = false;
    if (state.streak > 0 && state.streak % 5 === 0) {
      isMilestone = true;
      if (state.integrity < state.maxIntegrity) {
        const restoredIdx = state.integrity;
        state.integrity += 1;
        updateIntegrityUI(restoredIdx);
        milestoneSub = '5-STREAK · +1 INTEGRITY RESTORED';
      } else if (state.repingCharges < state.maxReping) {
        state.repingCharges += 1;
        milestoneSub = '5-STREAK · +1 RE-PING CHARGE';
      } else {
        points += 150;
        milestoneSub = '5-STREAK · +150 OVERDRIVE';
      }
    }

    state.score += points;
    if (state.score > state.bestScore) {
      state.bestScore = state.score;
      state.isNewBest = true;
    }
    saveBestStats();

    const audio = getAudio();
    if (audio) {
      if (isMilestone) audio.playStreakMilestone();
      else audio.playDecodeSuccess(state.streak);
    }

    state.level += 1;
    updateHUD();
    dom.transmissionText.textContent = 'Transmission decoded!';
    flashResult(isMilestone ? 'bonus' : 'correct', `+${points} pts`, milestoneSub, 980);

    schedule(() => {
      startRound();
    }, 1050);
  }

  function handleWrong(titleText) {
    state.integrity = Math.max(0, state.integrity - 1);
    state.streak = 0;
    updateHUD();
    updateIntegrityUI(-1);

    const audio = getAudio();
    if (audio) audio.playMismatch(state.integrity);

    const remainingText = state.integrity > 0
      ? `Diagnostic check · Integrity ${state.integrity}/${state.maxIntegrity}`
      : 'Critical failure · Carrier lost';
    dom.transmissionText.textContent = state.integrity > 0
      ? 'Mismatch logged — recalibrating same sector...'
      : 'Carrier collapsed!';

    flashResult('wrong', titleText, remainingText, 1300);

    schedule(() => {
      if (state.integrity > 0) {
        startRound();
      } else {
        const a = getAudio();
        if (a) a.playSignalLost();
        endGame();
      }
    }, 1400);
  }

  // --- Floating Non-Blocking Result Banner ---
  function flashResult(variant, text, subText, durationMs) {
    dom.resultFlash.className = 'result-flash result-flash--visible result-flash--' + variant;
    dom.resultIcon.textContent = variant === 'wrong' ? '✗' : (variant === 'bonus' ? '◈' : '✓');
    dom.resultText.textContent = text;
    dom.resultSub.textContent = subText || '';

    schedule(() => {
      dom.resultFlash.className = 'result-flash';
    }, durationMs || 1000);
  }

  // --- Round & Game Flow ---
  function startRound() {
    clearScheduled();
    generateRound();
    showScreen('game');
    updateHUD();
    updateIntegrityUI(-1);

    const stepMs = Math.max(210, 340 - (state.level - 1) * 9);
    const holdMs = Math.max(700, 1400 - (state.level - 1) * 50);
    state.memorizeDuration = state.pattern.length * stepMs + holdMs;

    dom.transmissionText.textContent = 'Locking onto alien motif...';
    dom.paletteGlyphs.style.opacity = '0.28';
    dom.paletteGlyphs.style.pointerEvents = 'none';

    renderPattern();
    renderAnswerSlots();
    renderPalette();
    updateActionButtons();
    updateTimerDisplay();

    // Musical sweep across pattern glyphs during memorize phase
    state.pattern.forEach((glyph, idx) => {
      schedule(() => {
        if (state.screen !== 'game' || !state.memorizePhase) return;
        const cell = dom.patternGlyphs.children[idx];
        if (cell) {
          cell.classList.add('glyph-cell--scanning');
          schedule(() => {
            if (cell) cell.classList.remove('glyph-cell--scanning');
          }, stepMs + 120);
        }
        const audio = getAudio();
        if (audio) {
          const isHidden = state.hiddenIndices.includes(idx);
          audio.playGlyph(glyph, { emphasis: isHidden });
        }
      }, idx * stepMs);
    });

    startLoop();
  }

  function startGame() {
    clearScheduled();
    stopLoop();
    loadBestStats();

    state.level = 1;
    state.score = 0;
    state.streak = 0;
    state.runBestStreak = 0;
    state.decoded = 0;
    state.integrity = state.maxIntegrity;
    state.repingCharges = 1;
    state.isNewBest = false;

    const audio = getAudio();
    if (audio) {
      audio.unlock();
      audio.playUiClick();
    }

    startRound();
  }

  function endGame() {
    clearScheduled();
    stopLoop();
    saveBestStats();

    dom.goScore.textContent = state.score;
    dom.goLevel.textContent = state.level;
    dom.goDecoded.textContent = state.decoded;
    dom.goStreak.textContent = state.runBestStreak;
    dom.goBestStreak.textContent = state.bestStreak;
    dom.goNewBest.hidden = !(state.isNewBest && state.score > 0);

    showScreen('gameover');
  }

  // --- Event Listeners ---
  dom.btnMute.addEventListener('click', toggleMute);
  dom.btnStart.addEventListener('click', startGame);
  dom.btnRetry.addEventListener('click', startGame);
  dom.btnReping.addEventListener('click', triggerReping);
  dom.btnClear.addEventListener('click', clearSlots);
  dom.btnSubmit.addEventListener('click', submitAnswer);

  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const key = e.key;

    if (key === 'm' || key === 'M') {
      e.preventDefault();
      toggleMute();
      return;
    }

    if (state.screen === 'title' || state.screen === 'gameover') {
      if (key === 'Enter' || key === ' ') {
        e.preventDefault();
        startGame();
      }
      return;
    }

    if (state.screen !== 'game') return;

    if (key >= '1' && key <= '9') {
      const idx = parseInt(key, 10) - 1;
      if (idx < state.palette.length) {
        addToSlot(idx);
      }
      return;
    }

    if (key === 'Backspace') {
      e.preventDefault();
      undoLastSlot();
      return;
    }

    if (key === 'Escape') {
      e.preventDefault();
      clearSlots();
      return;
    }

    if (key === 'r' || key === 'R') {
      e.preventDefault();
      triggerReping();
      return;
    }

    if ((key === 'Enter' || key === ' ') && !dom.btnSubmit.disabled) {
      e.preventDefault();
      submitAnswer();
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      state.lastTickTs = 0;
    } else if (state.screen === 'game' && state.rafId !== null) {
      state.lastTickTs = performance.now();
    }
  });

  // --- Init ---
  loadBestStats();
  syncMuteButton();
  updateHUD();
  updateIntegrityUI(-1);
  showScreen('title');
})();
