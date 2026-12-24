/**
 * Warp Chess — Game Controller
 * Coordinates Vs AI, 2-Player Local, and Seeded Warp Puzzles using window.WC modules:
 *   Portals (portals.js), AI (ai.js), Audio (audio.js), Renderer (renderer.js).
 *
 * Storage Keys (arcade.warp-chess.<key>):
 *   arcade.warp-chess.record   – { novice: {w,l,d}, tactical: {w,l,d}, ace: {w,l,d} }
 *   arcade.warp-chess.puzzles  – { "<id>": { stars, moves } }
 *   arcade.warp-chess.muted    – boolean (managed by audio.js)
 */
(function () {
  'use strict';

  const { Portals, AI, Audio, Renderer } = window.WC;

  const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const KEY_RECORD = 'arcade.warp-chess.record';
  const KEY_PUZZLES = 'arcade.warp-chess.puzzles';

  const Store = {
    read(key, fallback) {
      try {
        const raw = window.localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
      } catch (e) {
        return fallback;
      }
    },
    write(key, value) {
      try {
        window.localStorage.setItem(key, JSON.stringify(value));
        return true;
      } catch (e) {
        return false;
      }
    },
  };

  function loadRecord() {
    const raw = Store.read(KEY_RECORD, {});
    const out = {};
    for (const id of AI.ORDER) {
      const r = raw && raw[id];
      out[id] = {
        w: r && r.w > 0 ? Math.floor(r.w) : 0,
        l: r && r.l > 0 ? Math.floor(r.l) : 0,
        d: r && r.d > 0 ? Math.floor(r.d) : 0,
      };
    }
    return out;
  }

  function loadPuzzleProgress() {
    const raw = Store.read(KEY_PUZZLES, {});
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    for (const puz of Portals.PUZZLES) {
      const r = raw[puz.id];
      if (r && Number.isFinite(r.stars) && r.stars >= 1) {
        out[puz.id] = {
          stars: Math.min(3, Math.floor(r.stars)),
          moves: Number.isFinite(r.moves) ? Math.floor(r.moves) : puz.maxMoves,
        };
      }
    }
    return out;
  }

  let aiRecord = loadRecord();
  let puzzleProgress = loadPuzzleProgress();

  // --- DOM ---
  const $ = (id) => document.getElementById(id);
  const menuEl = $('menu');
  const menuAiEl = $('menu-ai');
  const menuLocalBtn = $('menu-local');
  const levelGridEl = $('level-grid');
  const starTotalEl = $('menu-star-total');

  const gameContainer = $('game-container');
  const menuBtn = $('menu-btn');
  const modeLabelEl = $('mode-label');
  const undoBtn = $('undo-btn');
  const resetBtn = $('reset-btn');
  const rulesBtn = $('rules-btn');
  const rulesInlineBtn = $('rules-inline-btn');
  const muteBtn = $('mute-btn');

  const puzzleHud = $('puzzle-hud');
  const puzzleNameEl = $('puzzle-name');
  const puzzleMovesEl = $('puzzle-moves');
  const puzzleHintEl = $('puzzle-hint');

  const statusEl = $('status');
  const capturedEl = $('captured-pieces');
  const boardEl = $('board');
  const boardSvg = $('board-svg');
  const aiStatusEl = $('ai-status');
  const hintCardEl = $('hint-card');
  const promoPickerEl = $('promo-picker');
  const moveHistoryEl = $('move-history');

  const rulesModalEl = $('rules-modal');
  const rulesCloseBtn = $('rules-close-btn');
  const rulesOkBtn = $('rules-ok-btn');

  const modalEl = $('modal');
  const modalTitleEl = $('modal-title');
  const modalStarsEl = $('modal-stars');
  const modalTextEl = $('modal-text');
  const rematchBtn = $('rematch-btn');
  const modalNextBtn = $('modal-next-btn');
  const modalMenuBtn = $('modal-menu-btn');
  const modalViewBtn = $('modal-view-btn');

  // --- State ---
  let mode = 'menu'; // 'menu' | 'ai' | 'local' | 'puzzle'
  let aiTier = 'tactical';
  let puzzleIndex = 0;

  let baselineFen = START_FEN;
  let fen = START_FEN;
  let portals = { A: 'c4', B: 'f5' };
  let selectedSquare = null;
  let legalMovesForSelection = [];
  let hoveredSquare = null;
  let kbCursor = null;
  let lastMove = null;
  let moveLog = [];
  let positionKeys = [];
  let historyStack = [];
  let playerMoves = 0;

  let isAnimating = false;
  let isAiThinking = false;
  let gameOver = false;
  let transitionId = 0;
  let hintTimer = 0;
  let modalTimer = 0;
  let pendingPromoMoves = null;
  let cachedAnalysis = null;

  // --- Audio & Rules UI ---
  function syncMuteBtn() {
    const muted = Audio.isMuted();
    muteBtn.textContent = muted ? '🔇 Muted' : '🔊 SFX';
    muteBtn.classList.toggle('is-muted', muted);
    muteBtn.setAttribute('aria-pressed', String(muted));
    muteBtn.setAttribute('aria-label', muted ? 'Unmute audio' : 'Mute audio');
  }

  function showHintToast(text, durationMs) {
    if (hintTimer) clearTimeout(hintTimer);
    hintCardEl.textContent = text;
    hintCardEl.hidden = false;
    hintTimer = setTimeout(() => {
      hintCardEl.hidden = true;
      hintTimer = 0;
    }, durationMs || 2200);
  }

  function hideHintToast() {
    if (hintTimer) {
      clearTimeout(hintTimer);
      hintTimer = 0;
    }
    hintCardEl.hidden = true;
  }

  function openRules() {
    Audio.blip('ui');
    rulesModalEl.hidden = false;
    rulesOkBtn.focus({ preventScroll: true });
  }

  function closeRules() {
    Audio.blip('ui');
    rulesModalEl.hidden = true;
  }

  // --- Menu Rendering ---
  function starsMarkup(n) {
    let html = '';
    for (let i = 1; i <= 3; i++) {
      html += `<span class="${i <= n ? 'on' : 'off'}">★</span>`;
    }
    return html;
  }

  function buildMenu() {
    menuAiEl.innerHTML = '';
    for (const id of AI.ORDER) {
      const tier = AI.TIERS[id];
      const rec = aiRecord[id];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'menu-btn';
      const recText = (rec.w || rec.l || rec.d) ? `${rec.w}W-${rec.l}L-${rec.d}D` : 'Unplayed';
      btn.innerHTML = `<span>${tier.name}</span><small>${tier.desc}<br><strong>${recText}</strong></small>`;
      btn.addEventListener('click', () => startVsAi(id));
      menuAiEl.appendChild(btn);
    }

    levelGridEl.innerHTML = '';
    let earnedStars = 0;
    const maxStars = Portals.PUZZLES.length * 3;

    Portals.PUZZLES.forEach((puz, idx) => {
      const best = puzzleProgress[puz.id];
      const stars = best ? best.stars : 0;
      earnedStars += stars;

      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'level-tile' + (stars > 0 ? ' is-cleared' : '');
      tile.innerHTML = `
        <span class="level-tile__num">PUZZLE ${puz.id}</span>
        <span class="level-tile__name">${puz.name}</span>
        <span class="level-tile__meta">
          <span>Par ${puz.par}</span>
          <span class="stars" aria-label="${stars} of 3 stars">${starsMarkup(stars)}</span>
        </span>
      `;
      tile.addEventListener('click', () => startPuzzle(idx));
      levelGridEl.appendChild(tile);
    });

    starTotalEl.textContent = `★ ${earnedStars}/${maxStars}`;
  }

  // --- Mode Lifecycle ---
  function abortPendingAsync() {
    transitionId++;
    AI.cancel();
    Renderer.cancelWarpAnimation(boardSvg);
    isAnimating = false;
    isAiThinking = false;
    aiStatusEl.hidden = true;
    promoPickerEl.hidden = true;
    pendingPromoMoves = null;
    hideHintToast();
    if (modalTimer) {
      clearTimeout(modalTimer);
      modalTimer = 0;
    }
  }

  function showMenu() {
    abortPendingAsync();
    Audio.blip('mode');
    mode = 'menu';
    modalEl.hidden = true;
    gameContainer.hidden = true;
    menuEl.hidden = false;
    buildMenu();
    const first = menuEl.querySelector('button');
    if (first) first.focus({ preventScroll: true });
  }

  function enterGameView(labelText) {
    menuEl.hidden = true;
    gameContainer.hidden = false;
    modeLabelEl.textContent = labelText;
    modalEl.hidden = true;
  }

  function startVsAi(tier) {
    Audio.blip('mode');
    aiTier = tier;
    mode = 'ai';
    enterGameView('Vs AI · ' + AI.TIERS[tier].name);
    initMatch();
  }

  function startLocal() {
    Audio.blip('mode');
    mode = 'local';
    enterGameView('2-Player Local');
    initMatch();
  }

  function startPuzzle(idx) {
    Audio.blip('mode');
    puzzleIndex = idx;
    mode = 'puzzle';
    const puz = Portals.PUZZLES[idx];
    enterGameView(`Puzzle ${puz.id}/${Portals.PUZZLES.length}`);
    initPuzzleBoard(puz);
  }

  function initMatch() {
    abortPendingAsync();
    baselineFen = START_FEN;
    fen = START_FEN;
    portals = Portals.generatePortals();
    selectedSquare = null;
    legalMovesForSelection = [];
    hoveredSquare = null;
    kbCursor = null;
    lastMove = null;
    moveLog = [];
    positionKeys = [Portals.positionKey(fen)];
    historyStack = [];
    playerMoves = 0;
    gameOver = false;
    puzzleHud.hidden = true;

    refreshAll();
  }

  function initPuzzleBoard(puz) {
    abortPendingAsync();
    baselineFen = puz.fen;
    fen = puz.fen;
    portals = { A: puz.portals.A, B: puz.portals.B };
    selectedSquare = null;
    legalMovesForSelection = [];
    hoveredSquare = null;
    kbCursor = null;
    lastMove = null;
    moveLog = [];
    positionKeys = [Portals.positionKey(fen)];
    historyStack = [];
    playerMoves = 0;
    gameOver = false;

    puzzleHud.hidden = false;
    puzzleNameEl.textContent = `${puz.name} — ${puz.subtitle}`;
    puzzleHintEl.textContent = puz.hint;
    updatePuzzleMovesLabel();

    refreshAll();
  }

  function updatePuzzleMovesLabel() {
    if (mode !== 'puzzle') return;
    const puz = Portals.PUZZLES[puzzleIndex];
    puzzleMovesEl.textContent = `Moves: ${playerMoves} / Par ${puz.par}`;
  }

  function resetCurrentGame() {
    Audio.blip('ui');
    if (mode === 'puzzle') {
      initPuzzleBoard(Portals.PUZZLES[puzzleIndex]);
    } else if (mode === 'ai' || mode === 'local') {
      initMatch();
    }
  }

  // --- Rendering & Status ---
  function refreshAll() {
    cachedAnalysis = Portals.analyzePosition(fen, portals, positionKeys);
    const inCheckColor = cachedAnalysis.inCheck ? cachedAnalysis.turn : null;

    Renderer.renderBoard(boardEl, boardSvg, {
      parsed: cachedAnalysis.parsed,
      portals,
      selectedSquare,
      legalMovesForSelection,
      hoveredSquare,
      lastMove,
      inCheckColor,
      kbCursor,
      onSquareClick,
      onSquareHover,
    });

    const material = Portals.computeMaterial(fen, baselineFen);
    Renderer.renderCaptured(capturedEl, material);

    updateStatusUI(cachedAnalysis);
    renderMoveHistory();
    updateUndoButton();
  }

  function updateStatusUI(analysis) {
    statusEl.className = 'status-msg';
    const turnName = analysis.turn === 'w' ? 'White' : 'Black';

    if (analysis.isCheckmate) {
      const winner = analysis.turn === 'w' ? 'Black' : 'White';
      statusEl.textContent = `Checkmate — ${winner} wins!`;
      statusEl.classList.add('mate');
    } else if (analysis.isDraw) {
      statusEl.textContent = `Draw — ${analysis.drawReason}`;
    } else if (analysis.inCheck) {
      statusEl.textContent = `${turnName} is in Check!`;
      statusEl.classList.add('check');
    } else if (mode === 'ai' && analysis.turn === 'b') {
      statusEl.textContent = `${AI.TIERS[aiTier].name} AI thinking…`;
    } else {
      statusEl.textContent = `${turnName} to move`;
    }
  }

  function renderMoveHistory() {
    moveHistoryEl.innerHTML = '';
    if (moveLog.length === 0) {
      const empty = document.createElement('span');
      empty.style.color = 'var(--color-text-muted)';
      empty.textContent = 'No moves yet — portals active on ' + portals.A + ' ↔ ' + portals.B;
      moveHistoryEl.appendChild(empty);
      return;
    }

    // One row-chip per full move: "12. Nf3 Nc6"
    let group = null;
    for (let i = 0; i < moveLog.length; i++) {
      const entry = moveLog[i];
      if (!group || entry.color === 'w') {
        group = document.createElement('span');
        group.className = 'history-turn';
        const numSpan = document.createElement('span');
        numSpan.className = 'history-turn__num';
        numSpan.textContent = entry.color === 'w' ? `${entry.fullmove}.` : `${entry.fullmove}…`;
        group.appendChild(numSpan);
        moveHistoryEl.appendChild(group);
      }
      const ply = document.createElement('span');
      ply.className = 'history-ply' + (entry.isWarp ? ' history-ply--warp' : '');
      ply.textContent = entry.notation;
      group.appendChild(ply);
    }
    moveHistoryEl.scrollTop = moveHistoryEl.scrollHeight;
  }

  function updateUndoButton() {
    const canUndo =
      !isAnimating &&
      historyStack.length > 0 &&
      (mode === 'local' || (!gameOver && (mode === 'ai' || mode === 'puzzle')));
    undoBtn.disabled = !canUndo;
  }

  // --- Human Interaction ---
  function isHumanTurn() {
    if (gameOver || isAnimating || isAiThinking || mode === 'menu') return false;
    if ((mode === 'ai' || mode === 'puzzle') && cachedAnalysis && cachedAnalysis.turn !== 'w') {
      return false;
    }
    return true;
  }

  function onSquareHover(sqId) {
    if (!selectedSquare || isAnimating) return;
    if (hoveredSquare === sqId) return;
    const isLegalPortalTarget = legalMovesForSelection.some(
      (m) => m.to === sqId && (m.willWarp || m.willFizzle)
    );
    if (isLegalPortalTarget || hoveredSquare !== null) {
      hoveredSquare = isLegalPortalTarget ? sqId : null;
      refreshAll();
    }
  }

  function selectSquare(sqId) {
    const parsed = cachedAnalysis ? cachedAnalysis.parsed : Portals.parseFen(fen);
    const coords = Portals.squareToCoords(sqId);
    const piece = coords ? parsed.board[coords.r][coords.f] : null;
    if (piece && piece.color === parsed.turn) {
      selectedSquare = sqId;
      hoveredSquare = null;
      legalMovesForSelection = cachedAnalysis.legalMoves.filter((m) => m.from === sqId);
      Audio.select();
      refreshAll();
      return true;
    }
    return false;
  }

  function onSquareClick(sqId) {
    if (!isHumanTurn() || pendingPromoMoves) return;

    if (selectedSquare) {
      const matching = legalMovesForSelection.filter((m) => m.to === sqId);
      if (matching.length === 1) {
        commitMove(matching[0]);
        return;
      }
      if (matching.length > 1) {
        openPromotionPicker(matching);
        return;
      }
    }

    if (selectedSquare === sqId) {
      selectedSquare = null;
      hoveredSquare = null;
      legalMovesForSelection = [];
      refreshAll();
      return;
    }

    if (!selectSquare(sqId)) {
      selectedSquare = null;
      hoveredSquare = null;
      legalMovesForSelection = [];
      refreshAll();
    }
  }

  function openPromotionPicker(moves) {
    pendingPromoMoves = moves;
    const color = moves[0].color;
    const btns = promoPickerEl.querySelectorAll('.promo-btn');
    btns.forEach((btn) => {
      const p = btn.dataset.promo;
      const sym = color === 'w' ? p.toUpperCase() : p;
      btn.textContent = Portals.PIECE_SYMBOLS[p] + '\uFE0E';
      btn.style.color = color === 'w' ? '#ffffff' : '#0b1020';
    });
    promoPickerEl.hidden = false;
    const first = promoPickerEl.querySelector('.promo-btn');
    if (first) first.focus({ preventScroll: true });
  }

  function closePromotionPicker() {
    pendingPromoMoves = null;
    promoPickerEl.hidden = true;
  }

  // --- Synchronous Move Execution + Animated Warp Beam ---
  function buildPreWarpParsed(baseFen, move) {
    const parsed = Portals.parseFen(baseFen);
    const fromC = Portals.squareToCoords(move.from);
    const toC = Portals.squareToCoords(move.to);
    const moving = parsed.board[fromC.r][fromC.f];
    if (move.isEnPassant) {
      parsed.board[fromC.r][toC.f] = null;
    }
    if (move.isCastling === 'k') {
      parsed.board[fromC.r][5] = parsed.board[fromC.r][7];
      parsed.board[fromC.r][7] = null;
    } else if (move.isCastling === 'q') {
      parsed.board[fromC.r][3] = parsed.board[fromC.r][0];
      parsed.board[fromC.r][0] = null;
    }
    parsed.board[fromC.r][fromC.f] = null;
    parsed.board[toC.r][toC.f] = {
      type: move.promotion || moving.type,
      color: moving.color,
    };
    return parsed;
  }

  function commitMove(move) {
    if (isAnimating || gameOver) return;
    const localTransition = transitionId;
    const analysisBefore = cachedAnalysis || Portals.analyzePosition(fen, portals, positionKeys);

    historyStack.push({
      fen,
      lastMove,
      moveLogLen: moveLog.length,
      posKeysLen: positionKeys.length,
      playerMoves,
    });

    if (mode === 'puzzle' && move.color === 'w') {
      playerMoves++;
      updatePuzzleMovesLabel();
    }

    selectedSquare = null;
    hoveredSquare = null;
    legalMovesForSelection = [];
    closePromotionPicker();

    const isAiMove = move.color === 'b' && (mode === 'ai' || mode === 'puzzle');

    const finishCommit = () => {
      if (localTransition !== transitionId) return;
      isAnimating = false;
      fen = move.postWarpFen;
      lastMove = move;
      positionKeys.push(Portals.positionKey(fen));

      const parsedAfter = Portals.parseFen(fen);
      const analysisAfter = Portals.analyzePosition(fen, portals, positionKeys);
      const notation = Portals.formatNotation(move, analysisBefore.legalMoves, analysisAfter.isCheckmate);
      moveLog.push({
        fullmove: parsedAfter.turn === 'b' ? parsedAfter.fullmove : parsedAfter.fullmove - 1,
        color: move.color,
        notation,
        isWarp: move.willWarp,
      });

      if (move.willTelefrag && move.capturedTelefrag) {
        const pname = Portals.PIECE_NAMES[move.capturedTelefrag.type];
        showHintToast(`TELEFRAG! Enemy ${pname} eliminated on ${move.exitSquare}`, 2200);
      } else if (move.willFizzle) {
        showHintToast(`WARP SHIELD! Exit ${portals.A === move.to ? portals.B : portals.A} occupied`, 2000);
      } else if (isAiMove) {
        const what = move.capturedDirect
          ? ` — captured your ${Portals.PIECE_NAMES[move.capturedDirect.type]}`
          : '';
        showHintToast(`${AI_NAME()} played ${notation}${what}`, 3200);
      }

      if (analysisAfter.inCheck && !analysisAfter.isCheckmate) {
        Audio.check();
      }

      refreshAll();
      handlePostMoveOutcome(move, analysisAfter, localTransition);
    };

    const proceed = () => {
    if (localTransition !== transitionId) return;
    if (move.willWarp || move.willFizzle) {
      isAnimating = true;
      updateUndoButton();

      const preParsed = buildPreWarpParsed(fen, move);
      Renderer.renderBoard(boardEl, boardSvg, {
        parsed: preParsed,
        portals,
        selectedSquare: null,
        legalMovesForSelection: [],
        hoveredSquare: null,
        lastMove: { from: move.from, to: move.to, willWarp: false },
        inCheckColor: null,
        kbCursor,
        onSquareClick: null,
        onSquareHover: null,
      });

      if (move.willFizzle) {
        Audio.fizzle();
      } else {
        Audio.warp(move.willTelefrag);
      }

      Renderer.animateWarp(
        boardEl,
        boardSvg,
        move.originPortal,
        move.exitSquare,
        { isTelefrag: move.willTelefrag, isFizzle: move.willFizzle },
        finishCommit
      );
    } else {
      if (move.capturedDirect) Audio.capture();
      else Audio.move();
      finishCommit();
    }
    };

    if (isAiMove || mode === 'local' || mode === 'ai' || mode === 'puzzle') {
      // Same arrow + slide + capture-fade for every move (human, AI, or either 2P player)
      if (!isAiMove) refreshAll(); // clear selection dots/highlights before animating
      isAnimating = true;
      updateUndoButton();
      if (isAiMove) Audio.select();
      Renderer.animateMove(boardEl, boardSvg, move, isAiMove ? 900 : 650, proceed);
    } else {
      proceed();
    }
  }

  function AI_NAME() {
    return mode === 'puzzle' ? 'Black' : AI.TIERS[aiTier].name + ' AI';
  }

  function fullMovesPlayed() {
    return Math.ceil(moveLog.length / 2);
  }

  function handlePostMoveOutcome(move, analysis, localTransition) {
    // Puzzle evaluation
    if (mode === 'puzzle') {
      const puz = Portals.PUZZLES[puzzleIndex];
      if (analysis.isCheckmate) {
        gameOver = true;
        updateUndoButton();
        const stars = Portals.starsForMoves(playerMoves, puz.par);
        const prev = puzzleProgress[puz.id];
        if (!prev || stars > prev.stars || (stars === prev.stars && playerMoves < prev.moves)) {
          puzzleProgress[puz.id] = { stars, moves: playerMoves };
          Store.write(KEY_PUZZLES, puzzleProgress);
        }
        Audio.fanfare('puzzle');
        scheduleModal(localTransition, {
          title: 'PUZZLE SOLVED',
          stars,
          text: `${puz.name} cleared in ${playerMoves} move${playerMoves === 1 ? '' : 's'} (Par ${puz.par}).`,
          primaryLabel: 'RETRY',
          showNext: puzzleIndex + 1 < Portals.PUZZLES.length,
        });
        return;
      }

      if (move.color === 'w' && (analysis.gameOver || playerMoves >= puz.maxMoves)) {
        gameOver = true;
        updateUndoButton();
        Audio.fanfare('defeat');
        scheduleModal(localTransition, {
          title: 'OUT OF MOVES',
          stars: 0,
          text: `${puz.name} requires checkmate within ${puz.maxMoves} moves. Hint: ${puz.hint}`,
          primaryLabel: 'RETRY',
          showNext: false,
        });
        return;
      }

      if (analysis.turn === 'b') {
        triggerAiMove('ace', 240, localTransition);
      }
      return;
    }

    // Standard match end (Vs AI or 2P Local)
    if (analysis.gameOver) {
      gameOver = true;
      updateUndoButton();

      if (analysis.isCheckmate) {
        const whiteWon = analysis.turn === 'b';
        if (mode === 'ai') {
          if (whiteWon) aiRecord[aiTier].w++;
          else aiRecord[aiTier].l++;
          Store.write(KEY_RECORD, aiRecord);
          Audio.fanfare(whiteWon ? 'victory' : 'defeat');
          scheduleModal(localTransition, {
            title: whiteWon ? 'VICTORY' : 'DEFEAT',
            stars: null,
            text: whiteWon
              ? `You checkmated the ${AI.TIERS[aiTier].name} AI in ${fullMovesPlayed()} moves!`
              : `${AI.TIERS[aiTier].name} AI delivered checkmate.`,
            primaryLabel: 'PLAY AGAIN',
            showNext: false,
          });
        } else {
          Audio.fanfare('victory');
          scheduleModal(localTransition, {
            title: whiteWon ? 'WHITE WINS' : 'BLACK WINS',
            stars: null,
            text: `Checkmate delivered in ${fullMovesPlayed()} moves!`,
            primaryLabel: 'PLAY AGAIN',
            showNext: false,
          });
        }
      } else {
        if (mode === 'ai') {
          aiRecord[aiTier].d++;
          Store.write(KEY_RECORD, aiRecord);
        }
        Audio.fanfare('draw');
        scheduleModal(localTransition, {
          title: 'DRAW',
          stars: null,
          text: `Match ended by ${analysis.drawReason}.`,
          primaryLabel: 'PLAY AGAIN',
          showNext: false,
        });
      }
      return;
    }

    if (mode === 'ai' && analysis.turn === 'b') {
      triggerAiMove(aiTier, 420, localTransition);
    }
  }

  function triggerAiMove(tierId, minDelayMs, localTransition) {
    isAiThinking = true;
    aiStatusEl.hidden = false;
    updateUndoButton();

    AI.chooseMove(
      fen,
      portals,
      tierId,
      (chosenMove) => {
        if (localTransition !== transitionId) return;
        isAiThinking = false;
        aiStatusEl.hidden = true;
        if (chosenMove && !gameOver) {
          commitMove(chosenMove);
        } else {
          refreshAll();
        }
      },
      { minDelayMs }
    );
  }

  function scheduleModal(localTransition, opts) {
    modalTimer = setTimeout(() => {
      modalTimer = 0;
      if (localTransition !== transitionId) return;
      modalTitleEl.textContent = opts.title;
      if (typeof opts.stars === 'number' && opts.stars > 0) {
        modalStarsEl.innerHTML = starsMarkup(opts.stars);
        modalStarsEl.hidden = false;
      } else {
        modalStarsEl.hidden = true;
      }
      modalTextEl.textContent = opts.text;
      rematchBtn.textContent = opts.primaryLabel;
      modalNextBtn.hidden = !opts.showNext;
      modalEl.hidden = false;
      rematchBtn.focus({ preventScroll: true });
    }, 2200); // let the final position sink in before the result popup
  }

  function undoMove() {
    if (isAnimating || mode === 'menu' || historyStack.length === 0) return;
    if ((mode === 'ai' || mode === 'puzzle') && gameOver) return;

    Audio.blip('undo');

    if (isAiThinking) {
      AI.cancel();
      isAiThinking = false;
      aiStatusEl.hidden = true;
    }

    let stepsToPop = 1;
    if ((mode === 'ai' || mode === 'puzzle') && cachedAnalysis && cachedAnalysis.turn === 'w' && historyStack.length >= 2) {
      stepsToPop = 2;
    }

    let snap = null;
    for (let i = 0; i < stepsToPop && historyStack.length > 0; i++) {
      snap = historyStack.pop();
    }
    if (!snap) return;

    fen = snap.fen;
    lastMove = snap.lastMove;
    moveLog.length = snap.moveLogLen;
    positionKeys.length = snap.posKeysLen;
    playerMoves = snap.playerMoves;
    selectedSquare = null;
    hoveredSquare = null;
    legalMovesForSelection = [];
    gameOver = false;
    closePromotionPicker();
    updatePuzzleMovesLabel();
    refreshAll();
  }

  // --- Keyboard Navigation ---
  function moveCursor(df, dr) {
    if (!kbCursor) {
      kbCursor = 'e2';
    } else {
      const c = Portals.squareToCoords(kbCursor);
      const nf = Math.max(0, Math.min(7, c.f + df));
      const nr = Math.max(0, Math.min(7, c.r + dr));
      kbCursor = Portals.coordsToSquare(nf, nr);
    }
    if (selectedSquare) {
      const isPortal = legalMovesForSelection.some(
        (m) => m.to === kbCursor && (m.willWarp || m.willFizzle)
      );
      hoveredSquare = isPortal ? kbCursor : null;
    }
    refreshAll();
  }

  function handleKeydown(e) {
    if (e.key === 'Escape') {
      if (!rulesModalEl.hidden) {
        closeRules();
        return;
      }
      if (!promoPickerEl.hidden) {
        closePromotionPicker();
        selectedSquare = null;
        legalMovesForSelection = [];
        refreshAll();
        return;
      }
      if (selectedSquare) {
        selectedSquare = null;
        hoveredSquare = null;
        legalMovesForSelection = [];
        refreshAll();
      }
      return;
    }

    if (e.key === 'm' || e.key === 'M') {
      Audio.toggleMute();
      syncMuteBtn();
      return;
    }

    if (mode === 'menu' || !rulesModalEl.hidden || !modalEl.hidden) return;

    if (e.key === 'z' || e.key === 'Z') {
      undoMove();
      return;
    }
    if (e.key === 'r' || e.key === 'R') {
      resetCurrentGame();
      return;
    }
    if (e.key === '?') {
      openRules();
      return;
    }

    const activeTag = document.activeElement ? document.activeElement.tagName : '';
    const onInteractiveBtn = activeTag === 'BUTTON' || activeTag === 'A';

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      moveCursor(0, -1);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      moveCursor(0, 1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      moveCursor(-1, 0);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      moveCursor(1, 0);
    } else if ((e.key === 'Enter' || e.key === ' ') && !onInteractiveBtn) {
      e.preventDefault();
      if (!kbCursor) kbCursor = 'e2';
      onSquareClick(kbCursor);
    }
  }

  // --- Event Wiring ---
  menuLocalBtn.addEventListener('click', startLocal);
  menuBtn.addEventListener('click', showMenu);
  undoBtn.addEventListener('click', undoMove);
  resetBtn.addEventListener('click', resetCurrentGame);
  rulesBtn.addEventListener('click', openRules);
  rulesInlineBtn.addEventListener('click', openRules);
  rulesCloseBtn.addEventListener('click', closeRules);
  rulesOkBtn.addEventListener('click', closeRules);
  rulesModalEl.addEventListener('click', (e) => {
    if (e.target === rulesModalEl) closeRules();
  });

  muteBtn.addEventListener('click', () => {
    Audio.toggleMute();
    syncMuteBtn();
  });

  promoPickerEl.addEventListener('click', (e) => {
    const btn = e.target.closest('.promo-btn');
    if (!btn || !pendingPromoMoves) return;
    const choice = pendingPromoMoves.find((m) => m.promotion === btn.dataset.promo);
    if (choice) commitMove(choice);
  });

  rematchBtn.addEventListener('click', () => {
    modalEl.hidden = true;
    resetCurrentGame();
  });

  modalNextBtn.addEventListener('click', () => {
    modalEl.hidden = true;
    if (puzzleIndex + 1 < Portals.PUZZLES.length) {
      startPuzzle(puzzleIndex + 1);
    }
  });

  modalMenuBtn.addEventListener('click', showMenu);
  modalViewBtn.addEventListener('click', () => {
    modalEl.hidden = true;
  });
  boardEl.addEventListener('pointerleave', () => {
    if (hoveredSquare !== null) {
      hoveredSquare = null;
      refreshAll();
    }
  });
  window.addEventListener('keydown', handleKeydown);

  // --- Boot ---
  syncMuteBtn();
  buildMenu();
})();
