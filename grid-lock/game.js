/**
 * Grid Lock - Game Logic
 */
(function () {
  'use strict';

  const STORAGE_KEY = 'arcade.grid-lock.progress';
  const LEGACY_KEY = 'gridLock_progress';
  const GRID_SIZE = 6;
  const EXIT_ROW = 2;

  // --- State ---
  let currentLevelIndex = 0;
  let blocks = [];
  let gameGrid = [];
  let movesCount = 0;
  let moveHistory = [];
  let savedProgress = { unlocked: 0, scores: {}, stars: {} };

  let isDragging = false;
  let draggedBlock = null;
  let activePointerId = null;
  let dragStartX = 0;
  let dragStartY = 0;
  let minFree = 0;
  let maxFree = 0;
  let minBlockerId = null;
  let maxBlockerId = null;
  let lastTickOffset = 0;
  let lastBumpSide = 0;
  let lastDragClampedPx = 0;

  let selectedBlockId = null;
  let isOverlayOpen = false;
  let isAnimatingWin = false;
  let isExitLaneOpen = false;
  let lastMenuSource = null;

  // --- DOM Elements ---
  const boardEl = document.getElementById('game-board');
  const exitGateEl = document.getElementById('exit-gate');
  const fxLayerEl = document.getElementById('fx-layer');

  const hudLevel = document.getElementById('hud-level');
  const hudName = document.getElementById('hud-name');
  const hudPar = document.getElementById('hud-par');
  const hudBest = document.getElementById('hud-best');
  const hudMoves = document.getElementById('hud-moves');

  const overlayManager = document.getElementById('overlay-manager');
  const panelStart = document.getElementById('panel-start');
  const panelWin = document.getElementById('panel-win');
  const panelComplete = document.getElementById('panel-complete');
  const panelLevels = document.getElementById('panel-levels');

  const startStarsEl = document.getElementById('start-stars');
  const btnStart = document.getElementById('btn-start');
  const btnNext = document.getElementById('btn-next');
  const btnUndo = document.getElementById('btn-undo');
  const btnReset = document.getElementById('btn-reset');
  const btnReplay = document.getElementById('btn-replay');
  const btnLevels = document.getElementById('btn-levels');
  const btnWinLevels = document.getElementById('btn-win-levels');
  const btnCloseLevels = document.getElementById('btn-close-levels');
  const btnControlsLevels = document.getElementById('btn-controls-levels');
  const btnMute = document.getElementById('btn-mute');
  const btnCompleteLevels = document.getElementById('btn-complete-levels');
  const btnCompleteRestart = document.getElementById('btn-complete-restart');

  const winTitle = document.getElementById('win-title');
  const winStarsEl = document.getElementById('win-stars');
  const levelStats = document.getElementById('level-stats');
  const completeStats = document.getElementById('complete-stats');
  const levelsStarsSummary = document.getElementById('levels-stars-summary');
  const levelsGrid = document.getElementById('levels-grid');

  // --- Progress & Scoring ---

  function computeStars(moves, par) {
    if (moves <= par) return 3;
    if (moves <= Math.ceil(par * 1.35) + 1) return 2;
    return 1;
  }

  function getTotalStars() {
    let total = 0;
    for (let i = 0; i < LEVELS.length; i++) {
      total += savedProgress.stars[i] || 0;
    }
    return total;
  }

  function normalizeProgress(raw) {
    const out = {
      unlocked: typeof raw?.unlocked === 'number' ? Math.max(0, Math.min(LEVELS.length, raw.unlocked)) : 0,
      scores: raw && typeof raw.scores === 'object' && raw.scores !== null ? { ...raw.scores } : {},
      stars: raw && typeof raw.stars === 'object' && raw.stars !== null ? { ...raw.stars } : {}
    };
    for (let i = 0; i < LEVELS.length; i++) {
      const score = out.scores[i];
      if (typeof score === 'number' && score > 0) {
        const computed = computeStars(score, LEVELS[i].par);
        out.stars[i] = Math.max(out.stars[i] || 0, computed);
      }
    }
    return out;
  }

  function loadProgress() {
    try {
      const data = window.localStorage.getItem(STORAGE_KEY) || window.localStorage.getItem(LEGACY_KEY);
      if (data) {
        savedProgress = normalizeProgress(JSON.parse(data));
      } else {
        savedProgress = { unlocked: 0, scores: {}, stars: {} };
      }
    } catch {
      savedProgress = { unlocked: 0, scores: {}, stars: {} };
    }
  }

  function saveProgress() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(savedProgress));
    } catch {
      // Ignore storage quota / private mode restrictions
    }
  }

  function syncMuteUI() {
    const muted = window.GLAudio ? window.GLAudio.isMuted() : false;
    btnMute.textContent = muted ? '🔇 Muted' : '🔊 SFX';
    btnMute.setAttribute('aria-pressed', muted ? 'true' : 'false');
    btnMute.title = muted ? 'Unmute sound (M)' : 'Mute sound (M)';
  }

  function updateStartPanelMeta() {
    const maxStars = LEVELS.length * 3;
    startStarsEl.textContent = `★ ${getTotalStars()} / ${maxStars}`;
    if (savedProgress.unlocked > 0) {
      const resumeIdx = Math.min(savedProgress.unlocked, LEVELS.length - 1);
      btnStart.textContent = `Resume Level ${resumeIdx + 1}`;
    } else {
      btnStart.textContent = 'Play Game';
    }
  }

  // --- Level Loading & Rendering ---

  function loadLevel(index) {
    if (index >= LEVELS.length) {
      showCampaignComplete();
      return;
    }

    currentLevelIndex = Math.max(0, index);
    const levelData = LEVELS[currentLevelIndex];
    blocks = levelData.blocks.map((b) => ({ ...b }));
    movesCount = 0;
    moveHistory = [];
    selectedBlockId = null;
    isDragging = false;
    draggedBlock = null;
    isAnimatingWin = false;
    isExitLaneOpen = false;

    if (fxLayerEl) fxLayerEl.innerHTML = '';
    if (exitGateEl) exitGateEl.classList.remove('exit-gate--open', 'exit-gate--burst');

    updateHUD();
    updateUndoButton();
    renderBoard();
    updateExitGateState(false);
  }

  function renderBoard() {
    boardEl.innerHTML = '';

    const gridBg = document.createElement('div');
    gridBg.className = 'game-board-grid-bg';
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const cell = document.createElement('div');
        cell.className = 'game-board-cell';
        if (y === EXIT_ROW) {
          cell.classList.add('game-board-cell--exit-lane');
        }
        gridBg.appendChild(cell);
      }
    }
    boardEl.appendChild(gridBg);

    blocks.forEach((block) => {
      const el = document.createElement('div');
      if (block.isPillar) {
        el.className = 'block block--pillar';
        el.title = 'Immovable Grid Pillar';
      } else {
        el.className = `block block--${block.axis}`;
        if (block.isTarget) {
          el.classList.add('block--target');
        }
      }
      el.id = `block-${block.id}`;
      block.el = el;

      updateBlockDOM(block);

      el.addEventListener('pointerdown', (e) => {
        if (block.isPillar) {
          e.preventDefault();
          if (window.GLAudio) {
            window.GLAudio.unlock();
            window.GLAudio.thud();
          }
          triggerCollisionBump(block.id, 0, 0);
          return;
        }
        startDrag(e, block);
      });

      boardEl.appendChild(el);
    });

    rebuildGrid();
  }

  function updateBlockDOM(block) {
    if (!block.el) return;
    const cellSizePct = 100 / GRID_SIZE;
    block.el.style.left = `${block.x * cellSizePct}%`;
    block.el.style.top = `${block.y * cellSizePct}%`;
    block.el.style.margin = '2px';

    if (block.isPillar) {
      block.el.style.width = `calc(${cellSizePct}% - 4px)`;
      block.el.style.height = `calc(${cellSizePct}% - 4px)`;
    } else if (block.axis === 'h') {
      block.el.style.width = `calc(${block.len * cellSizePct}% - 4px)`;
      block.el.style.height = `calc(${cellSizePct}% - 4px)`;
    } else {
      block.el.style.width = `calc(${cellSizePct}% - 4px)`;
      block.el.style.height = `calc(${block.len * cellSizePct}% - 4px)`;
    }
  }

  function rebuildGrid(excludeBlock = null) {
    gameGrid = Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(null));

    blocks.forEach((block) => {
      if (excludeBlock && block.id === excludeBlock.id) return;
      if (block.isPillar) {
        if (block.y >= 0 && block.y < GRID_SIZE && block.x >= 0 && block.x < GRID_SIZE) {
          gameGrid[block.y][block.x] = block.id;
        }
        return;
      }
      for (let i = 0; i < block.len; i++) {
        const cx = block.axis === 'h' ? block.x + i : block.x;
        const cy = block.axis === 'v' ? block.y + i : block.y;
        if (cy >= 0 && cy < GRID_SIZE && cx >= 0 && cx < GRID_SIZE) {
          gameGrid[cy][cx] = block.id;
        }
      }
    });
  }

  function updateHUD() {
    const levelData = LEVELS[currentLevelIndex];
    const sectorName = typeof SECTOR_NAMES !== 'undefined' ? SECTOR_NAMES[levelData.sector] : '';
    hudLevel.textContent = `Level ${currentLevelIndex + 1}/${LEVELS.length}`;
    hudName.textContent = sectorName ? `${levelData.name} · ${sectorName}` : levelData.name;
    hudPar.textContent = `Par: ${levelData.par}`;
    hudMoves.textContent = `Moves: ${movesCount}`;

    const best = savedProgress.scores[currentLevelIndex];
    if (best !== undefined) {
      hudBest.textContent = `Best: ${best}`;
      hudBest.style.opacity = '0.85';
    } else {
      hudBest.textContent = 'Best: --';
      hudBest.style.opacity = '0.45';
    }
  }

  function updateUndoButton() {
    btnUndo.disabled = isOverlayOpen || isAnimatingWin || moveHistory.length === 0;
  }

  function setSelectedBlock(blockId) {
    selectedBlockId = blockId;
    blocks.forEach((b) => {
      if (!b.el || b.isPillar) return;
      b.el.classList.toggle('block--selected', b.id === selectedBlockId);
    });
  }

  function triggerCollisionBump(blockId, dx, dy) {
    const target = blocks.find((b) => b.id === blockId);
    if (!target || !target.el) return;
    target.el.style.setProperty('--bump-x', `${dx}px`);
    target.el.style.setProperty('--bump-y', `${dy}px`);
    target.el.classList.remove('block--bumped');
    void target.el.offsetWidth;
    target.el.classList.add('block--bumped');
  }

  function updateExitGateState(playSound) {
    const target = blocks.find((b) => b.isTarget);
    if (!target) return;
    let clear = true;
    for (let x = target.x + target.len; x < GRID_SIZE; x++) {
      if (gameGrid[target.y][x] !== null) {
        clear = false;
        break;
      }
    }
    const wasOpen = isExitLaneOpen;
    isExitLaneOpen = clear;
    if (exitGateEl) exitGateEl.classList.toggle('exit-gate--open', clear);
    if (target.el) target.el.classList.toggle('block--target-ready', clear);
    if (clear && !wasOpen && playSound && window.GLAudio) {
      window.GLAudio.gateReady();
    }
  }

  // --- Drag Bounds & Mechanics ---

  function computeSlideBounds(block) {
    rebuildGrid(block);
    let minF = 0;
    let maxF = GRID_SIZE - block.len;
    let minBlocker = null;
    let maxBlocker = null;

    if (block.axis === 'h') {
      for (let x = block.x - 1; x >= 0; x--) {
        if (gameGrid[block.y][x] !== null) {
          minF = x + 1;
          minBlocker = gameGrid[block.y][x];
          break;
        }
      }
      for (let x = block.x + block.len; x < GRID_SIZE; x++) {
        if (gameGrid[block.y][x] !== null) {
          maxF = x - block.len;
          maxBlocker = gameGrid[block.y][x];
          break;
        }
      }
      if (block.isTarget && maxF === GRID_SIZE - block.len && maxBlocker === null) {
        maxF = GRID_SIZE;
      }
    } else {
      for (let y = block.y - 1; y >= 0; y--) {
        if (gameGrid[y][block.x] !== null) {
          minF = y + 1;
          minBlocker = gameGrid[y][block.x];
          break;
        }
      }
      for (let y = block.y + block.len; y < GRID_SIZE; y++) {
        if (gameGrid[y][block.x] !== null) {
          maxF = y - block.len;
          maxBlocker = gameGrid[y][block.x];
          break;
        }
      }
    }

    return { minF, maxF, minBlocker, maxBlocker };
  }

  function startDrag(e, block) {
    if (isDragging || isOverlayOpen || isAnimatingWin || block.isPillar) return;
    e.preventDefault();

    if (window.GLAudio) window.GLAudio.unlock();
    setSelectedBlock(block.id);

    isDragging = true;
    draggedBlock = block;
    activePointerId = e.pointerId;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    lastTickOffset = 0;
    lastBumpSide = 0;
    lastDragClampedPx = 0;

    try {
      block.el.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without pointer capture support
    }

    block.el.classList.add('dragging');

    const bounds = computeSlideBounds(block);
    minFree = bounds.minF;
    maxFree = bounds.maxF;
    minBlockerId = bounds.minBlocker;
    maxBlockerId = bounds.maxBlocker;

    window.addEventListener('pointermove', onDragMove);
    window.addEventListener('pointerup', onDragEnd);
    window.addEventListener('pointercancel', onDragCancel);
  }

  function onDragMove(e) {
    if (!isDragging || !draggedBlock) return;
    e.preventDefault();

    const boardRect = boardEl.getBoundingClientRect();
    const cellPx = boardRect.width / GRID_SIZE;
    if (cellPx <= 0) return;

    const rawDelta = draggedBlock.axis === 'h'
      ? (e.clientX - dragStartX)
      : (e.clientY - dragStartY);

    const originPos = draggedBlock.axis === 'h' ? draggedBlock.x : draggedBlock.y;
    const minPx = (minFree - originPos) * cellPx;
    const maxPx = (maxFree - originPos) * cellPx;
    const clampedPx = Math.max(minPx, Math.min(maxPx, rawDelta));
    lastDragClampedPx = clampedPx;

    if (draggedBlock.axis === 'h') {
      draggedBlock.el.style.transform = `translate3d(${clampedPx}px, 0, 0)`;
    } else {
      draggedBlock.el.style.transform = `translate3d(0, ${clampedPx}px, 0)`;
    }

    // Subtle mechanical detent tick when crossing each grid cell midpoint
    const cellOffset = Math.round(clampedPx / cellPx);
    if (cellOffset !== lastTickOffset) {
      lastTickOffset = cellOffset;
      if (window.GLAudio) window.GLAudio.tick();
    }

    // Directional bump feedback when pushing against a blocker or wall
    const bumpThreshold = 6;
    if (rawDelta < minPx - bumpThreshold) {
      if (lastBumpSide !== -1) {
        lastBumpSide = -1;
        if (window.GLAudio) window.GLAudio.thud();
        if (minBlockerId) {
          triggerCollisionBump(
            minBlockerId,
            draggedBlock.axis === 'h' ? -3 : 0,
            draggedBlock.axis === 'v' ? -3 : 0
          );
        }
      }
    } else if (rawDelta > maxPx + bumpThreshold && !(draggedBlock.isTarget && maxFree === GRID_SIZE)) {
      if (lastBumpSide !== 1) {
        lastBumpSide = 1;
        if (window.GLAudio) window.GLAudio.thud();
        if (maxBlockerId) {
          triggerCollisionBump(
            maxBlockerId,
            draggedBlock.axis === 'h' ? 3 : 0,
            draggedBlock.axis === 'v' ? 3 : 0
          );
        }
      }
    } else if (rawDelta >= minPx - 2 && rawDelta <= maxPx + 2) {
      lastBumpSide = 0;
    }
  }

  function finishDrag(commit) {
    if (!isDragging || !draggedBlock) return;

    window.removeEventListener('pointermove', onDragMove);
    window.removeEventListener('pointerup', onDragEnd);
    window.removeEventListener('pointercancel', onDragCancel);

    if (activePointerId !== null) {
      try {
        draggedBlock.el.releasePointerCapture(activePointerId);
      } catch {
        // Ignore
      }
      activePointerId = null;
    }

    const block = draggedBlock;
    const boardRect = boardEl.getBoundingClientRect();
    const cellPx = boardRect.width / GRID_SIZE || 1;
    const prevX = block.x;
    const prevY = block.y;

    let newX = prevX;
    let newY = prevY;
    let escaping = false;

    if (commit) {
      const floatOffset = lastDragClampedPx / cellPx;
      let cellOffset = Math.round(floatOffset);

      if (block.axis === 'h') {
        if (block.isTarget && maxFree === GRID_SIZE) {
          const exitThreshold = (GRID_SIZE - block.len - prevX) - 0.35;
          if (floatOffset >= exitThreshold) {
            escaping = true;
            newX = GRID_SIZE - block.len;
          } else {
            newX = Math.max(minFree, Math.min(GRID_SIZE - block.len, prevX + cellOffset));
          }
        } else {
          newX = Math.max(minFree, Math.min(maxFree, prevX + cellOffset));
        }
      } else {
        newY = Math.max(minFree, Math.min(maxFree, prevY + cellOffset));
      }
    }

    const moved = newX !== prevX || newY !== prevY;

    block.x = newX;
    block.y = newY;

    // Smooth snap from current dragged transform to new grid position
    block.el.classList.remove('dragging');
    block.el.style.transition = 'none';
    block.el.style.transform = '';
    updateBlockDOM(block);

    // Keep visual position continuous if partially dragged before snapping
    if (!escaping && commit) {
      const snappedDeltaPx = block.axis === 'h'
        ? (newX - prevX) * cellPx
        : (newY - prevY) * cellPx;
      const residual = lastDragClampedPx - snappedDeltaPx;
      if (Math.abs(residual) > 0.5) {
        block.el.style.transform = block.axis === 'h'
          ? `translate3d(${residual}px, 0, 0)`
          : `translate3d(0, ${residual}px, 0)`;
        void block.el.offsetWidth;
        block.el.style.transition = '';
        block.el.style.transform = '';
      } else {
        void block.el.offsetWidth;
        block.el.style.transition = '';
      }
    } else {
      void block.el.offsetWidth;
      block.el.style.transition = '';
    }

    isDragging = false;
    draggedBlock = null;
    rebuildGrid();

    if (moved) {
      moveHistory.push({
        blockId: block.id,
        fromX: prevX,
        fromY: prevY,
        toX: newX,
        toY: newY,
        viaKeyboard: false
      });
      movesCount++;
      updateHUD();
      updateUndoButton();
    }

    if (escaping || (block.isTarget && block.x >= GRID_SIZE - block.len)) {
      triggerTargetEscape(block);
      return;
    }

    if (moved) {
      if (window.GLAudio) window.GLAudio.clack();
      updateExitGateState(true);
    } else if (commit) {
      if (window.GLAudio) window.GLAudio.release();
    }
  }

  function onDragEnd(e) {
    if (!isDragging || !draggedBlock) return;
    const boardRect = boardEl.getBoundingClientRect();
    const cellPx = boardRect.width / GRID_SIZE;
    if (cellPx > 0) {
      const rawDelta = draggedBlock.axis === 'h'
        ? (e.clientX - dragStartX)
        : (e.clientY - dragStartY);
      const originPos = draggedBlock.axis === 'h' ? draggedBlock.x : draggedBlock.y;
      const minPx = (minFree - originPos) * cellPx;
      const maxPx = (maxFree - originPos) * cellPx;
      lastDragClampedPx = Math.max(minPx, Math.min(maxPx, rawDelta));
    }
    finishDrag(true);
  }

  function onDragCancel() {
    finishDrag(false);
  }

  // --- Win & Escape Sequence ---

  function spawnExitSparks() {
    if (!fxLayerEl) return;
    fxLayerEl.innerHTML = '';
    const colors = ['#facc15', '#fb923c', '#06d6a0', '#ffffff'];
    for (let i = 0; i < 18; i++) {
      const spark = document.createElement('span');
      spark.className = 'exit-spark';
      const angle = (Math.random() - 0.5) * Math.PI * 1.1;
      const dist = 28 + Math.random() * 68;
      const dx = -Math.cos(angle) * dist * (Math.random() < 0.7 ? 1 : -0.4);
      const dy = Math.sin(angle) * dist;
      spark.style.left = '96%';
      spark.style.top = `${((EXIT_ROW + 0.5) / GRID_SIZE) * 100}%`;
      spark.style.background = colors[i % colors.length];
      spark.style.setProperty('--dx', `${dx.toFixed(1)}px`);
      spark.style.setProperty('--dy', `${dy.toFixed(1)}px`);
      spark.style.animationDelay = `${(Math.random() * 0.1).toFixed(2)}s`;
      fxLayerEl.appendChild(spark);
    }
  }

  function triggerTargetEscape(targetBlock) {
    if (isAnimatingWin) return;
    isAnimatingWin = true;
    updateUndoButton();
    btnReset.disabled = true;
    btnControlsLevels.disabled = true;

    if (exitGateEl) {
      exitGateEl.classList.add('exit-gate--open', 'exit-gate--burst');
    }
    if (window.GLAudio) window.GLAudio.escape();
    spawnExitSparks();

    targetBlock.el.style.transition = 'left 0.42s cubic-bezier(0.35, 0, 0.85, 0.4), opacity 0.35s ease 0.12s';
    targetBlock.el.style.left = '118%';
    targetBlock.el.style.opacity = '0';

    setTimeout(() => {
      completeCurrentLevel();
    }, 480);
  }

  function renderWinStars(earned) {
    winStarsEl.innerHTML = '';
    for (let s = 1; s <= 3; s++) {
      const span = document.createElement('span');
      span.className = s <= earned ? 'win-star win-star--earned' : 'win-star win-star--empty';
      span.textContent = '★';
      winStarsEl.appendChild(span);
    }
  }

  function completeCurrentLevel() {
    isAnimatingWin = false;
    const levelData = LEVELS[currentLevelIndex];
    const earnedStars = computeStars(movesCount, levelData.par);

    const prevBest = savedProgress.scores[currentLevelIndex];
    let isNewBest = false;
    if (prevBest === undefined || movesCount < prevBest) {
      savedProgress.scores[currentLevelIndex] = movesCount;
      isNewBest = true;
    }

    const prevStars = savedProgress.stars[currentLevelIndex] || 0;
    if (earnedStars > prevStars) {
      savedProgress.stars[currentLevelIndex] = earnedStars;
    }

    if (currentLevelIndex >= savedProgress.unlocked) {
      savedProgress.unlocked = Math.min(LEVELS.length, currentLevelIndex + 1);
    }

    saveProgress();
    updateStartPanelMeta();

    if (window.GLAudio) window.GLAudio.win(earnedStars);

    winTitle.textContent = `Level ${currentLevelIndex + 1} Complete!`;
    renderWinStars(earnedStars);

    let statsHTML = `Moves: <strong>${movesCount}</strong> · Par: ${levelData.par}`;
    if (isNewBest) {
      statsHTML += '<br><span style="color:var(--color-accent-yellow)">New Best Score!</span>';
    } else if (earnedStars === 3) {
      statsHTML += '<br><span style="color:var(--color-accent-cyan)">Optimal Solution!</span>';
    }
    levelStats.innerHTML = statsHTML;

    if (currentLevelIndex === LEVELS.length - 1) {
      btnNext.textContent = 'Finish Campaign';
    } else {
      btnNext.textContent = 'Next Level';
    }
    btnNext.disabled = false;
    btnNext.style.display = 'inline-block';

    showPanel(panelWin);
  }

  function showCampaignComplete() {
    const totalStars = getTotalStars();
    const maxStars = LEVELS.length * 3;
    const clearedCount = Object.keys(savedProgress.scores).length;
    completeStats.innerHTML = `All ${LEVELS.length} tactical grids solved (${clearedCount}/${LEVELS.length} cleared).<br>Total Rating: <strong style="color:var(--color-accent-yellow)">★ ${totalStars} / ${maxStars}</strong>`;
    if (window.GLAudio) window.GLAudio.complete();
    showPanel(panelComplete);
  }

  // --- Undo & Keyboard Movement ---

  function undoMove() {
    if (isOverlayOpen || isAnimatingWin || isDragging || moveHistory.length === 0) return;
    const last = moveHistory.pop();
    const block = blocks.find((b) => b.id === last.blockId);
    if (!block) return;

    block.x = last.fromX;
    block.y = last.fromY;
    movesCount = Math.max(0, movesCount - 1);

    if (block.el) {
      block.el.style.transition = 'left 0.14s ease-out, top 0.14s ease-out';
      updateBlockDOM(block);
    }

    rebuildGrid();
    updateHUD();
    updateUndoButton();
    updateExitGateState(false);
    setSelectedBlock(block.id);

    if (window.GLAudio) window.GLAudio.undo();
  }

  function slideSelectedByStep(dx, dy) {
    if (isOverlayOpen || isAnimatingWin || isDragging) return;

    let block = blocks.find((b) => b.id === selectedBlockId && !b.isPillar);
    if (!block) {
      block = blocks.find((b) => b.isTarget);
      if (!block) return;
      setSelectedBlock(block.id);
    }

    if ((block.axis === 'h' && dx === 0) || (block.axis === 'v' && dy === 0)) {
      if (window.GLAudio) window.GLAudio.thud();
      triggerCollisionBump(block.id, dx * 2, dy * 2);
      return;
    }

    const bounds = computeSlideBounds(block);
    const prevX = block.x;
    const prevY = block.y;
    const nextX = prevX + dx;
    const nextY = prevY + dy;

    if (block.axis === 'h') {
      if (nextX < bounds.minF || nextX > bounds.maxF) {
        if (window.GLAudio) window.GLAudio.thud();
        const blocker = dx < 0 ? bounds.minBlocker : bounds.maxBlocker;
        triggerCollisionBump(block.id, dx * 3, 0);
        if (blocker) triggerCollisionBump(blocker, dx * 3, 0);
        return;
      }
    } else {
      if (nextY < bounds.minF || nextY > bounds.maxF) {
        if (window.GLAudio) window.GLAudio.thud();
        const blocker = dy < 0 ? bounds.minBlocker : bounds.maxBlocker;
        triggerCollisionBump(block.id, 0, dy * 3);
        if (blocker) triggerCollisionBump(blocker, 0, dy * 3);
        return;
      }
    }

    block.x = nextX;
    block.y = nextY;
    if (block.el) {
      block.el.style.transition = 'left 0.12s ease-out, top 0.12s ease-out';
      updateBlockDOM(block);
    }
    rebuildGrid();

    // Coalesce consecutive keyboard taps on the same block into 1 logical Rush Hour move
    const top = moveHistory[moveHistory.length - 1];
    if (top && top.viaKeyboard && top.blockId === block.id) {
      top.toX = nextX;
      top.toY = nextY;
      if (top.fromX === nextX && top.fromY === nextY) {
        moveHistory.pop();
        movesCount = Math.max(0, movesCount - 1);
      }
    } else {
      moveHistory.push({
        blockId: block.id,
        fromX: prevX,
        fromY: prevY,
        toX: nextX,
        toY: nextY,
        viaKeyboard: true
      });
      movesCount++;
    }

    updateHUD();
    updateUndoButton();

    if (block.isTarget && block.x >= GRID_SIZE - block.len) {
      triggerTargetEscape(block);
      return;
    }

    if (window.GLAudio) window.GLAudio.clack();
    updateExitGateState(true);
  }

  function cycleSelectedBlock(step) {
    const movables = blocks.filter((b) => !b.isPillar);
    if (movables.length === 0) return;
    const idx = movables.findIndex((b) => b.id === selectedBlockId);
    let nextIdx;
    if (idx === -1) {
      nextIdx = step > 0 ? 0 : movables.length - 1;
    } else {
      nextIdx = (idx + step + movables.length) % movables.length;
    }
    setSelectedBlock(movables[nextIdx].id);
    if (window.GLAudio) window.GLAudio.select();
  }

  // --- Overlays ---

  function hideAllPanels() {
    [panelStart, panelWin, panelComplete, panelLevels].forEach((p) => {
      p.classList.remove('panel--active');
      p.classList.add('panel--hidden');
    });
  }

  function showPanel(panel) {
    isOverlayOpen = true;
    overlayManager.classList.remove('overlay-manager--hidden');
    overlayManager.classList.add('overlay-manager--visible');

    hideAllPanels();
    panel.classList.remove('panel--hidden');
    panel.classList.add('panel--active');

    btnUndo.disabled = true;
    btnReset.disabled = true;
    btnControlsLevels.disabled = true;
  }

  function hideOverlay() {
    isOverlayOpen = false;
    overlayManager.classList.remove('overlay-manager--visible');
    overlayManager.classList.add('overlay-manager--hidden');
    hideAllPanels();

    btnReset.disabled = false;
    btnControlsLevels.disabled = false;
    updateUndoButton();
  }

  function populateLevelsGrid() {
    levelsGrid.innerHTML = '';
    const totalStars = getTotalStars();
    levelsStarsSummary.textContent = `★ ${totalStars} / ${LEVELS.length * 3} Stars`;

    for (let i = 0; i < LEVELS.length; i++) {
      const level = LEVELS[i];
      const hasPillar = level.blocks.some((b) => b.isPillar);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'level-btn';
      if (i === currentLevelIndex) btn.classList.add('level-btn--current');
      if (hasPillar) btn.classList.add('level-btn--pillar');
      btn.title = `${level.name} (Par ${level.par})`;

      const numSpan = document.createElement('span');
      numSpan.className = 'level-btn__num';
      numSpan.textContent = String(i + 1);
      btn.appendChild(numSpan);

      const starsSpan = document.createElement('span');
      const scoreSpan = document.createElement('span');
      scoreSpan.className = 'level-btn__score';

      if (i <= savedProgress.unlocked) {
        const earned = savedProgress.stars[i] || 0;
        starsSpan.className = earned > 0 ? 'level-btn__stars' : 'level-btn__stars level-btn__stars--empty';
        starsSpan.textContent = earned > 0
          ? '★'.repeat(earned) + '☆'.repeat(3 - earned)
          : '☆☆☆';

        const score = savedProgress.scores[i];
        scoreSpan.textContent = score !== undefined ? `${score}/${level.par}` : `Par ${level.par}`;

        btn.addEventListener('click', () => {
          if (window.GLAudio) window.GLAudio.select();
          hideOverlay();
          currentLevelIndex = i;
          loadLevel(i);
        });
      } else {
        btn.disabled = true;
        starsSpan.className = 'level-btn__stars level-btn__stars--empty';
        starsSpan.textContent = '🔒';
        scoreSpan.textContent = 'Locked';
      }

      btn.appendChild(starsSpan);
      btn.appendChild(scoreSpan);
      levelsGrid.appendChild(btn);
    }
  }

  // --- Event Listeners ---

  btnMute.addEventListener('click', () => {
    if (window.GLAudio) {
      window.GLAudio.toggleMute();
      syncMuteUI();
    }
  });

  btnStart.addEventListener('click', () => {
    if (window.GLAudio) window.GLAudio.select();
    hideOverlay();
    loadLevel(currentLevelIndex);
  });

  btnNext.addEventListener('click', () => {
    if (window.GLAudio) window.GLAudio.select();
    hideOverlay();
    currentLevelIndex++;
    loadLevel(currentLevelIndex);
  });

  btnReplay.addEventListener('click', () => {
    if (window.GLAudio) window.GLAudio.select();
    hideOverlay();
    loadLevel(currentLevelIndex);
  });

  btnUndo.addEventListener('click', () => {
    undoMove();
  });

  btnReset.addEventListener('click', () => {
    if (!isOverlayOpen && !isAnimatingWin) {
      if (window.GLAudio) window.GLAudio.reset();
      loadLevel(currentLevelIndex);
    }
  });

  btnLevels.addEventListener('click', () => {
    if (window.GLAudio) window.GLAudio.select();
    lastMenuSource = panelStart;
    populateLevelsGrid();
    showPanel(panelLevels);
  });

  btnWinLevels.addEventListener('click', () => {
    if (window.GLAudio) window.GLAudio.select();
    lastMenuSource = panelWin;
    populateLevelsGrid();
    showPanel(panelLevels);
  });

  btnControlsLevels.addEventListener('click', () => {
    if (!isOverlayOpen && !isAnimatingWin) {
      if (window.GLAudio) window.GLAudio.select();
      lastMenuSource = null;
      populateLevelsGrid();
      showPanel(panelLevels);
    }
  });

  btnCloseLevels.addEventListener('click', () => {
    if (window.GLAudio) window.GLAudio.select();
    if (lastMenuSource) {
      showPanel(lastMenuSource);
    } else {
      hideOverlay();
    }
  });

  btnCompleteLevels.addEventListener('click', () => {
    if (window.GLAudio) window.GLAudio.select();
    lastMenuSource = panelComplete;
    populateLevelsGrid();
    showPanel(panelLevels);
  });

  btnCompleteRestart.addEventListener('click', () => {
    if (window.GLAudio) window.GLAudio.select();
    hideOverlay();
    currentLevelIndex = 0;
    loadLevel(0);
  });

  document.addEventListener('keydown', (e) => {
    const key = e.key;
    const lower = key.toLowerCase();

    if (lower === 'm') {
      e.preventDefault();
      if (window.GLAudio) {
        window.GLAudio.toggleMute();
        syncMuteUI();
      }
      return;
    }

    if (isOverlayOpen) {
      if (key === 'Escape' && panelLevels.classList.contains('panel--active')) {
        e.preventDefault();
        btnCloseLevels.click();
        return;
      }
      if ((key === 'Enter' || key === ' ') && document.activeElement?.tagName !== 'BUTTON') {
        if (panelStart.classList.contains('panel--active')) {
          e.preventDefault();
          btnStart.click();
        } else if (panelWin.classList.contains('panel--active')) {
          e.preventDefault();
          btnNext.click();
        }
      }
      return;
    }

    if (isAnimatingWin) return;

    if (key === 'Tab') {
      e.preventDefault();
      cycleSelectedBlock(e.shiftKey ? -1 : 1);
    } else if (key === 'ArrowLeft' || lower === 'a') {
      e.preventDefault();
      slideSelectedByStep(-1, 0);
    } else if (key === 'ArrowRight' || lower === 'd') {
      e.preventDefault();
      slideSelectedByStep(1, 0);
    } else if (key === 'ArrowUp' || lower === 'w') {
      e.preventDefault();
      slideSelectedByStep(0, -1);
    } else if (key === 'ArrowDown' || lower === 's') {
      e.preventDefault();
      slideSelectedByStep(0, 1);
    } else if (lower === 'z' || key === 'Backspace') {
      e.preventDefault();
      undoMove();
    } else if (lower === 'r') {
      e.preventDefault();
      if (window.GLAudio) window.GLAudio.reset();
      loadLevel(currentLevelIndex);
    } else if (lower === 'l') {
      e.preventDefault();
      btnControlsLevels.click();
    } else if (key === 'Escape') {
      setSelectedBlock(null);
    }
  });

  // --- Initialization ---
  loadProgress();
  syncMuteUI();
  updateStartPanelMeta();
  if (savedProgress.unlocked > 0) {
    currentLevelIndex = Math.min(savedProgress.unlocked, LEVELS.length - 1);
  }
  loadLevel(currentLevelIndex);
  showPanel(panelStart);
})();
