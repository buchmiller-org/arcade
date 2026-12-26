/**
 * Hex Conquest — Main Game Controller
 * Wires state, input, hover previews, undo history, AI scheduling, audio, and persistence.
 */
(function () {
  'use strict';

  const SETTINGS_KEY = 'arcade.hex-conquest.settings';
  const STATS_KEY = 'arcade.hex-conquest.stats';

  const Store = {
    get(key, fallback) {
      try {
        const raw = window.localStorage.getItem(key);
        if (!raw) return fallback;
        return JSON.parse(raw);
      } catch {
        return fallback;
      }
    },
    set(key, val) {
      try {
        window.localStorage.setItem(key, JSON.stringify(val));
      } catch {
        // Ignore quota / privacy mode errors
      }
    }
  };

  // --- DOM References ---
  const canvas = document.getElementById('game-canvas');
  const btnRules = document.getElementById('btn-rules');
  const btnRulesClose = document.getElementById('btn-rules-close');
  const btnRulesOk = document.getElementById('btn-rules-ok');
  const rulesModal = document.getElementById('rules-modal');
  const btnMute = document.getElementById('btn-mute');
  const btnUndo = document.getElementById('btn-undo');
  const btnRestart = document.getElementById('btn-restart');
  const opponentGroup = document.getElementById('opponent-group');
  const mapGroup = document.getElementById('map-group');

  const panelP1 = document.getElementById('panel-p1');
  const panelP2 = document.getElementById('panel-p2');
  const p1Name = document.getElementById('p1-name');
  const p2Name = document.getElementById('p2-name');
  const p1Nodes = document.getElementById('p1-nodes');
  const p2Nodes = document.getElementById('p2-nodes');
  const p1Relays = document.getElementById('p1-relays');
  const p2Relays = document.getElementById('p2-relays');
  const p1Score = document.getElementById('p1-score');
  const p2Score = document.getElementById('p2-score');
  const p2Thinking = document.getElementById('p2-thinking');
  const turnLabel = document.getElementById('turn-label');
  const statusPill = document.getElementById('status-pill');
  const domFillP1 = document.getElementById('dom-fill-p1');
  const domFillP2 = document.getElementById('dom-fill-p2');
  const p1Pct = document.getElementById('p1-pct');
  const p2Pct = document.getElementById('p2-pct');
  const actionHint = document.getElementById('action-hint');

  const gameoverOverlay = document.getElementById('gameover-overlay');
  const gameoverReason = document.getElementById('gameover-reason');
  const gameoverTitle = document.getElementById('gameover-title');
  const gameoverSub = document.getElementById('gameover-sub');
  const goTerritory = document.getElementById('go-territory');
  const goRelays = document.getElementById('go-relays');
  const goChain = document.getElementById('go-chain');
  const goTurns = document.getElementById('go-turns');
  const goRecord = document.getElementById('go-record');
  const btnRematch = document.getElementById('btn-rematch');
  const btnNextMap = document.getElementById('btn-next-map');

  // --- Saved Settings & Stats ---
  const savedSettings = Store.get(SETTINGS_KEY, {});
  let opponent = ['scout', 'tactician', 'overlord', 'human'].includes(savedSettings.opponent)
    ? savedSettings.opponent
    : 'tactician';
  let mapId = window.HexMaps.MAPS.some((m) => m.id === savedSettings.mapId)
    ? savedSettings.mapId
    : window.HexMaps.MAPS[0].id;

  const stats = Store.get(STATS_KEY, {
    scout: { wins: 0, losses: 0, draws: 0 },
    tactician: { wins: 0, losses: 0, draws: 0 },
    overlord: { wins: 0, losses: 0, draws: 0 }
  });

  // --- Runtime State ---
  const renderer = window.HexRenderer.createRenderer(canvas);
  let state = null;
  let undoStack = [];
  let selectedKey = null;
  let hoveredKey = null;
  let expandTargets = new Set();
  let tacticalExpandTargets = new Set();
  let leapTargets = new Set();
  let previewCacheKey = '';
  let cachedPreview = null;
  let inputLocked = false;
  let aiTimer = 0;

  function saveSettings() {
    Store.set(SETTINGS_KEY, { opponent, mapId });
  }

  function isAIActive() {
    return opponent !== 'human' && state && state.currentPlayer === window.HexRules.P2;
  }

  function updateMuteButton() {
    const muted = window.HexAudio.isMuted();
    btnMute.textContent = muted ? '🔇 Muted' : '🔊 SFX';
    btnMute.setAttribute('aria-pressed', String(muted));
  }

  function syncSegmentedButtons() {
    const oppButtons = opponentGroup.querySelectorAll('.seg-btn');
    oppButtons.forEach((btn) => {
      const active = btn.dataset.opponent === opponent;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-checked', String(active));
    });
    const mapButtons = mapGroup.querySelectorAll('.seg-btn');
    mapButtons.forEach((btn) => {
      const active = btn.dataset.map === mapId;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-checked', String(active));
    });
  }

  function computeAvailableTargets() {
    expandTargets = new Set();
    tacticalExpandTargets = new Set();
    leapTargets = new Set();
    previewCacheKey = '';
    cachedPreview = null;

    if (!state || state.winner !== 0) return;

    const expList = window.HexRules.getExpandTargets(state, state.currentPlayer);
    for (let i = 0; i < expList.length; i++) {
      const tk = expList[i];
      expandTargets.add(tk);
      const pv = window.HexRules.previewMove(state, { type: 'expand', to: tk });
      if (pv.trace.totalCaptures > 0 || pv.trace.totalShieldBreaks > 0) {
        tacticalExpandTargets.add(tk);
      }
    }

    if (selectedKey && state.cells[selectedKey] && state.cells[selectedKey].owner === state.currentPlayer) {
      const leaps = window.HexRules.getLeapTargets(state, selectedKey);
      for (let i = 0; i < leaps.length; i++) {
        leapTargets.add(leaps[i]);
      }
    }
  }

  function getHoverPreview() {
    if (!state || state.winner !== 0 || inputLocked || isAIActive() || !hoveredKey) {
      return null;
    }

    const moveKey = `${state.turnCount}|${selectedKey || ''}|${hoveredKey}`;
    if (moveKey === previewCacheKey) return cachedPreview;
    previewCacheKey = moveKey;
    cachedPreview = null;

    if (selectedKey) {
      if (leapTargets.has(hoveredKey)) {
        cachedPreview = window.HexRules.previewMove(state, {
          type: 'leap',
          from: selectedKey,
          to: hoveredKey
        });
      }
    } else if (expandTargets.has(hoveredKey)) {
      cachedPreview = window.HexRules.previewMove(state, {
        type: 'expand',
        to: hoveredKey
      });
    }

    return cachedPreview;
  }

  function pushRendererView() {
    renderer.setView({
      expandTargets,
      tacticalExpandTargets,
      leapTargets,
      selectedKey,
      hoveredKey,
      preview: getHoverPreview(),
      interactive: Boolean(state && state.winner === 0 && !inputLocked && !isAIActive())
    });
  }

  function updateHUD(extraNotice) {
    if (!state) return;
    const m = window.HexRules.getMetrics(state);
    const p1 = window.HexRules.P1;
    const p2 = window.HexRules.P2;

    p1Name.textContent = opponent === 'human' ? 'Cyan · P1' : 'Cyan · You';
    p2Name.textContent = opponent === 'human'
      ? 'Magenta · P2'
      : `Magenta · ${window.HexAI.getTier(opponent).label}`;

    p1Nodes.textContent = String(m.counts[p1]);
    p2Nodes.textContent = String(m.counts[p2]);
    p1Relays.textContent = String(m.relays[p1]);
    p2Relays.textContent = String(m.relays[p2]);
    p1Score.textContent = String(m.scores[p1]);
    p2Score.textContent = String(m.scores[p2]);

    const pct1 = Math.round(m.shares[p1] * 100);
    const pct2 = Math.round(m.shares[p2] * 100);
    p1Pct.textContent = `${pct1}%`;
    p2Pct.textContent = `${pct2}%`;
    domFillP1.style.width = `${Math.min(100, m.shares[p1] * 100)}%`;
    domFillP2.style.width = `${Math.min(100, m.shares[p2] * 100)}%`;

    turnLabel.textContent = `TURN ${state.turnCount + 1}`;
    panelP1.classList.toggle('is-active', state.winner === 0 && state.currentPlayer === p1);
    panelP2.classList.toggle('is-active', state.winner === 0 && state.currentPlayer === p2);
    p2Thinking.hidden = !(state.winner === 0 && isAIActive() && !inputLocked);

    statusPill.classList.remove('is-p2', 'is-alert');
    if (state.winner !== 0) {
      statusPill.textContent = 'Match Complete';
      statusPill.classList.add('is-alert');
    } else if (extraNotice) {
      statusPill.textContent = extraNotice;
      statusPill.classList.add('is-alert');
    } else if (state.relayLockHolder !== 0) {
      const holderName = state.relayLockHolder === p1 ? 'Cyan' : 'Magenta';
      statusPill.textContent = `Relay Lock: ${holderName}!`;
      statusPill.classList.add('is-alert');
    } else if (state.currentPlayer === p1) {
      statusPill.textContent = opponent === 'human' ? 'Cyan Turn' : 'Your Turn';
    } else {
      statusPill.textContent = opponent === 'human' ? 'Magenta Turn' : 'AI Turn';
      statusPill.classList.add('is-p2');
    }

    if (selectedKey && state.winner === 0) {
      actionHint.innerHTML = 'Flank Leap selected · Click a dashed <strong>2-hex ring</strong> to jump (or click the node again / <kbd>Esc</kbd> to cancel)';
    } else {
      actionHint.innerHTML = 'Click a glowing neighbor to <strong>Expand</strong> (+1) · Click one of your nodes to <strong>Flank Leap</strong> (2 hexes) · Golden pips mark instant flanks · <kbd>Z</kbd> Undo · <kbd>M</kbd> Mute · <kbd>?</kbd> Rules';
    }

    btnUndo.disabled = undoStack.length === 0 || inputLocked;
  }

  function recordCareerResult(winner) {
    if (opponent === 'human') return;
    if (!stats[opponent]) stats[opponent] = { wins: 0, losses: 0, draws: 0 };
    if (winner === window.HexRules.P1) stats[opponent].wins++;
    else if (winner === window.HexRules.P2) stats[opponent].losses++;
    else stats[opponent].draws++;
    Store.set(STATS_KEY, stats);
  }

  function reasonLabel(reason) {
    switch (reason) {
      case 'dominance': return 'Sector Dominance (60%+)';
      case 'relay-lock': return 'Relay Lock Victory';
      case 'elimination': return 'Total Elimination';
      case 'board-full': return 'Final Territory Count';
      default: return 'Match Complete';
    }
  }

  function showGameOver() {
    const m = window.HexRules.getMetrics(state);
    const p1 = window.HexRules.P1;
    const p2 = window.HexRules.P2;
    const pct1 = Math.round(m.shares[p1] * 100);
    const pct2 = Math.round(m.shares[p2] * 100);

    gameoverReason.textContent = reasonLabel(state.winReason);
    gameoverTitle.classList.remove('is-p1', 'is-p2', 'is-draw');

    if (state.winner === p1) {
      gameoverTitle.textContent = opponent === 'human' ? 'Cyan Wins!' : 'Victory!';
      gameoverTitle.classList.add('is-p1');
      gameoverSub.textContent = `${window.HexMaps.getMap(mapId).name} conquered.`;
      window.HexAudio.playVictory();
    } else if (state.winner === p2) {
      gameoverTitle.textContent = opponent === 'human'
        ? 'Magenta Wins!'
        : `${window.HexAI.getTier(opponent).label} Wins`;
      gameoverTitle.classList.add('is-p2');
      gameoverSub.textContent = `Outflanked on ${window.HexMaps.getMap(mapId).name}.`;
      if (opponent === 'human') window.HexAudio.playVictory();
      else window.HexAudio.playDefeat();
    } else {
      gameoverTitle.textContent = 'Stalemate Draw';
      gameoverTitle.classList.add('is-draw');
      gameoverSub.textContent = 'Dead-even territory control.';
    }

    goTerritory.textContent = `${pct1}% vs ${pct2}%`;
    goRelays.textContent = `${m.relays[p1]} vs ${m.relays[p2]}`;
    goChain.textContent = `${Math.max(state.biggestChain[p1], state.biggestChain[p2])} hexes`;
    goTurns.textContent = String(state.turnCount);

    if (opponent !== 'human' && stats[opponent]) {
      const rec = stats[opponent];
      goRecord.textContent = `Career vs ${window.HexAI.getTier(opponent).label}: ${rec.wins}W – ${rec.losses}L${rec.draws ? ` – ${rec.draws}D` : ''}`;
    } else {
      goRecord.textContent = 'Local 2-Player Pass & Play';
    }

    gameoverOverlay.hidden = false;
  }

  function clearAITimer() {
    if (aiTimer) {
      clearTimeout(aiTimer);
      aiTimer = 0;
    }
  }

  function startNewMatch() {
    clearAITimer();
    renderer.clearFX();
    gameoverOverlay.hidden = true;
    state = window.HexRules.createState(mapId);
    undoStack = [];
    selectedKey = null;
    hoveredKey = null;
    inputLocked = false;
    renderer.syncFromState(state);
    computeAvailableTargets();
    updateHUD();
    pushRendererView();
  }

  function scheduleAIMoveIfNeeded() {
    clearAITimer();
    if (!state || state.winner !== 0 || !isAIActive()) return;
    updateHUD();
    pushRendererView();
    aiTimer = setTimeout(() => {
      aiTimer = 0;
      if (!state || state.winner !== 0 || !isAIActive() || inputLocked) return;
      const move = window.HexAI.chooseMove(state, opponent);
      if (move) {
        executeMove(move, false);
      }
    }, 340);
  }

  function executeMove(move, isHumanMove) {
    if (!state || state.winner !== 0 || inputLocked) return;
    if (!window.HexRules.isValidMove(state, move, state.currentPlayer)) return;

    if (isHumanMove) {
      // Save undo snapshot before human moves (so in 1P Undo restores both your move & AI response)
      undoStack.push(window.HexRules.cloneState(state));
      if (undoStack.length > 40) undoStack.shift();
    }

    const { nextState, trace } = window.HexRules.applyMove(state, move);
    state = nextState;
    selectedKey = null;
    previewCacheKey = '';
    cachedPreview = null;
    inputLocked = true;
    expandTargets = new Set();
    tacticalExpandTargets = new Set();
    leapTargets = new Set();

    updateHUD();
    pushRendererView();

    renderer.playMoveAnimation(trace, state, () => {
      inputLocked = false;
      computeAvailableTargets();

      let notice = '';
      if (trace.opponentPassed) notice = 'Opponent Blocked · Move Again';
      else if (trace.relayLockBroken) notice = 'Relay Lock Broken!';

      updateHUD(notice);
      pushRendererView();

      if (state.winner !== 0) {
        recordCareerResult(state.winner);
        updateHUD();
        showGameOver();
        return;
      }

      scheduleAIMoveIfNeeded();
    });
  }

  function handleUndo() {
    if (undoStack.length === 0 || inputLocked) return;
    clearAITimer();
    renderer.clearFX();
    gameoverOverlay.hidden = true;
    state = undoStack.pop();
    selectedKey = null;
    hoveredKey = null;
    inputLocked = false;
    renderer.syncFromState(state);
    computeAvailableTargets();
    updateHUD();
    pushRendererView();
    window.HexAudio.playUndo();
  }

  function openRules() {
    rulesModal.hidden = false;
  }

  function closeRules() {
    rulesModal.hidden = true;
  }

  // --- Pointer Interactions ---
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const key = renderer.hitTest(e.clientX, e.clientY);
    if (key !== hoveredKey) {
      hoveredKey = key;
      pushRendererView();
    }
  });

  canvas.addEventListener('pointerleave', () => {
    if (hoveredKey !== null) {
      hoveredKey = null;
      pushRendererView();
    }
  });

  canvas.addEventListener('pointerdown', (e) => {
    window.HexAudio.unlock();
    if (!state || state.winner !== 0 || inputLocked || isAIActive()) return;

    const key = renderer.hitTest(e.clientX, e.clientY);
    if (!key) {
      if (selectedKey !== null) {
        selectedKey = null;
        computeAvailableTargets();
        updateHUD();
        pushRendererView();
        window.HexAudio.playDeselect();
      }
      return;
    }

    const cell = state.cells[key];
    const current = state.currentPlayer;

    // If a leap piece is already selected
    if (selectedKey !== null) {
      if (key === selectedKey) {
        selectedKey = null;
        computeAvailableTargets();
        updateHUD();
        pushRendererView();
        window.HexAudio.playDeselect();
        return;
      }
      if (leapTargets.has(key)) {
        executeMove({ type: 'leap', from: selectedKey, to: key }, true);
        return;
      }
      if (cell.owner === current) {
        selectedKey = key;
        computeAvailableTargets();
        updateHUD();
        pushRendererView();
        window.HexAudio.playSelect();
        return;
      }
      if (expandTargets.has(key)) {
        executeMove({ type: 'expand', to: key }, true);
        return;
      }
      selectedKey = null;
      computeAvailableTargets();
      updateHUD();
      pushRendererView();
      window.HexAudio.playDeselect();
      return;
    }

    // No piece currently selected
    if (cell.owner === current) {
      selectedKey = key;
      computeAvailableTargets();
      updateHUD();
      pushRendererView();
      window.HexAudio.playSelect();
      return;
    }

    if (expandTargets.has(key)) {
      executeMove({ type: 'expand', to: key }, true);
    }
  });

  // --- Controls Wiring ---
  opponentGroup.addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn) return;
    const nextOpp = btn.dataset.opponent;
    if (!nextOpp || nextOpp === opponent) return;
    opponent = nextOpp;
    saveSettings();
    syncSegmentedButtons();
    startNewMatch();
  });

  mapGroup.addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn) return;
    const nextMap = btn.dataset.map;
    if (!nextMap || nextMap === mapId) return;
    mapId = nextMap;
    saveSettings();
    syncSegmentedButtons();
    startNewMatch();
  });

  btnMute.addEventListener('click', () => {
    window.HexAudio.unlock();
    window.HexAudio.toggleMute();
    updateMuteButton();
  });

  btnUndo.addEventListener('click', handleUndo);
  btnRestart.addEventListener('click', startNewMatch);
  btnRematch.addEventListener('click', startNewMatch);
  btnNextMap.addEventListener('click', () => {
    mapId = window.HexMaps.getNextMapId(mapId);
    saveSettings();
    syncSegmentedButtons();
    startNewMatch();
  });

  btnRules.addEventListener('click', openRules);
  btnRulesClose.addEventListener('click', closeRules);
  btnRulesOk.addEventListener('click', closeRules);
  rulesModal.addEventListener('click', (e) => {
    if (e.target === rulesModal) closeRules();
  });

  window.addEventListener('keydown', (e) => {
    const key = e.key.toLowerCase();
    if (key === 'm') {
      window.HexAudio.unlock();
      window.HexAudio.toggleMute();
      updateMuteButton();
    } else if (key === '?') {
      if (rulesModal.hidden) openRules();
      else closeRules();
    } else if (key === 'escape') {
      if (!rulesModal.hidden) {
        closeRules();
      } else if (selectedKey !== null) {
        selectedKey = null;
        computeAvailableTargets();
        updateHUD();
        pushRendererView();
      }
    } else if (key === 'z' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      handleUndo();
    } else if (key === 'n' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      startNewMatch();
    }
  });

  window.addEventListener('resize', () => {
    renderer.resize();
  });

  // --- Boot ---
  updateMuteButton();
  syncSegmentedButtons();
  renderer.start();
  startNewMatch();
})();
