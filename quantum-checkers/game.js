(function () {
  'use strict';

  var QC = window.QC;
  var Rules = QC.Rules;
  var AI = QC.AI;
  var Audio = QC.Audio || null;

  var SEAT_KEY = 'arcade.quantum-checkers.seat';
  var STATS_KEY = 'arcade.quantum-checkers.stats';
  var VALID_SEATS = ['human', 'novice', 'tactical', 'ace'];

  var Store = {
    get: function (key, fallback) {
      try {
        var raw = localStorage.getItem(key);
        return raw === null ? fallback : JSON.parse(raw);
      } catch (err) {
        return fallback;
      }
    },
    set: function (key, value) {
      try {
        localStorage.setItem(key, JSON.stringify(value));
      } catch (err) {
        // Ignore storage errors in private mode or quota exhaustion
      }
    }
  };

  var boardStageEl = document.getElementById('board-stage');
  var boardEl = document.getElementById('board');
  var tetherSvg = document.getElementById('tether-layer');
  var panel1 = document.getElementById('panel-1');
  var panel2 = document.getElementById('panel-2');
  var p1NameEl = document.getElementById('p1-name');
  var p2NameEl = document.getElementById('p2-name');
  var p1CountEl = document.getElementById('p1-count');
  var p2CountEl = document.getElementById('p2-count');
  var btnTp1 = document.getElementById('tp-btn-1');
  var btnTp2 = document.getElementById('tp-btn-2');
  var p2ThinkingEl = document.getElementById('p2-thinking');
  var statusEl = document.getElementById('status');
  var toastEl = document.getElementById('toast');
  var setupModalEl = document.getElementById('setup-modal');
  var setupTitleEl = document.getElementById('setup-title');
  var setupSubEl = document.getElementById('setup-sub');
  var setupOptionsEl = document.getElementById('setup-options');
  var setupStartBtn = document.getElementById('setup-start-btn');
  var setupResumeBtn = document.getElementById('setup-resume-btn');
  var recordNoviceEl = document.getElementById('record-novice');
  var recordTacticalEl = document.getElementById('record-tactical');
  var recordAceEl = document.getElementById('record-ace');
  var gameOverEl = document.getElementById('game-over');
  var winnerTextEl = document.getElementById('winner-text');
  var winnerSubEl = document.getElementById('winner-sub');
  var winnerRecordEl = document.getElementById('winner-record');
  var playAgainBtn = document.getElementById('play-again-btn');
  var changeModeBtn = document.getElementById('change-mode-btn');
  var restartBtn = document.getElementById('restart-btn');
  var rulesBtn = document.getElementById('rules-btn');
  var muteBtn = document.getElementById('mute-btn');
  var rulesModalEl = document.getElementById('rules-modal');
  var rulesCloseBtn = document.getElementById('rules-close-btn');
  var rulesOkBtn = document.getElementById('rules-ok-btn');

  var cells = [];
  var state = null;
  var selected = null;
  var teleportMode = false;
  var pending = null;
  var aiPreview = null;
  var animating = false;
  var matchToken = 0;
  var aiCancel = null;
  var lastMove = null;
  var gameResult = null;
  var toastTimer = null;
  var seat = loadSavedSeat();
  var stats = loadStats();
  var draftSeat = seat;
  var setupOpen = false;
  var rulesOpen = false;
  var hasActiveMatch = false;
  var activeMover = null;
  var activeAnim = null;
  var activeAnimTimer = null;

  function loadSavedSeat() {
    var saved = Store.get(SEAT_KEY, 'novice');
    return VALID_SEATS.indexOf(saved) !== -1 ? saved : 'novice';
  }

  function loadStats() {
    var raw = Store.get(STATS_KEY, null);
    var out = {
      novice: { w: 0, l: 0, d: 0 },
      tactical: { w: 0, l: 0, d: 0 },
      ace: { w: 0, l: 0, d: 0 }
    };
    if (!raw || typeof raw !== 'object') return out;
    ['novice', 'tactical', 'ace'].forEach(function (tier) {
      var entry = raw[tier];
      if (entry && typeof entry === 'object') {
        out[tier] = {
          w: Number(entry.w) || 0,
          l: Number(entry.l) || 0,
          d: Number(entry.d) || 0
        };
      }
    });
    return out;
  }

  function formatRecord(rec) {
    if (!rec) return '';
    var total = rec.w + rec.l + rec.d;
    if (total === 0) return '';
    return rec.w + 'W · ' + rec.l + 'L' + (rec.d ? ' · ' + rec.d + 'D' : '');
  }

  function renderRecords() {
    recordNoviceEl.textContent = formatRecord(stats.novice);
    recordTacticalEl.textContent = formatRecord(stats.tactical);
    recordAceEl.textContent = formatRecord(stats.ace);
  }

  function recordAiResult(tier, winner) {
    if (!stats[tier]) return;
    if (winner === 1) stats[tier].w += 1;
    else if (winner === 2) stats[tier].l += 1;
    else stats[tier].d += 1;
    Store.set(STATS_KEY, stats);
    renderRecords();
  }

  function playSfx(method, arg) {
    if (Audio && typeof Audio[method] === 'function') {
      Audio[method](arg);
    }
  }

  function syncMuteUI() {
    var muted = Audio ? Audio.isMuted() : false;
    muteBtn.textContent = muted ? '🔇 Muted' : '🔊 SFX';
    muteBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
    muteBtn.setAttribute('aria-label', muted ? 'Unmute audio' : 'Mute audio');
    muteBtn.classList.toggle('is-muted', muted);
  }

  function prefersReducedMotion() {
    return typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function isAiTurn() {
    return seat !== 'human' && state && state.turn === 2;
  }

  function sideLabel(side) {
    return side === 1 ? 'Blue' : 'Magenta';
  }

  function showToast(msg) {
    if (toastTimer !== null) clearTimeout(toastTimer);
    toastEl.textContent = msg;
    toastEl.hidden = false;
    toastTimer = setTimeout(function () {
      toastEl.hidden = true;
      toastTimer = null;
    }, 2200);
  }

  function spawnCellFx(sqIdx, className, durationMs) {
    var cell = cells[sqIdx];
    if (!cell) return;
    var fx = document.createElement('div');
    fx.className = className;
    cell.appendChild(fx);
    setTimeout(function () {
      fx.remove();
    }, durationMs);
  }

  function spawnParticles(sqIdx, colors, count) {
    if (prefersReducedMotion() || !boardStageEl.offsetWidth) return;
    var cell = cells[sqIdx];
    if (!cell) return;

    var stageRect = boardStageEl.getBoundingClientRect();
    var cellRect = cell.getBoundingClientRect();
    var cx = cellRect.left - stageRect.left + cellRect.width / 2;
    var cy = cellRect.top - stageRect.top + cellRect.height / 2;

    for (var i = 0; i < count; i++) {
      var p = document.createElement('span');
      p.className = 'qc-particle';
      var angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      var dist = 18 + Math.random() * 28;
      var dx = Math.cos(angle) * dist;
      var dy = Math.sin(angle) * dist;
      var color = colors[i % colors.length];

      p.style.left = cx + 'px';
      p.style.top = cy + 'px';
      p.style.background = color;
      p.style.boxShadow = '0 0 8px ' + color;
      p.style.setProperty('--dx', dx.toFixed(1) + 'px');
      p.style.setProperty('--dy', dy.toFixed(1) + 'px');
      boardStageEl.appendChild(p);

      (function (el) {
        setTimeout(function () {
          if (el.parentNode) el.remove();
        }, 480);
      })(p);
    }
  }

  function clearAnimations() {
    if (activeAnim) {
      try {
        activeAnim.cancel();
      } catch (err) {
        // Ignore cancel errors
      }
      activeAnim = null;
    }
    if (activeMover && activeMover.parentNode) {
      activeMover.remove();
    }
    activeMover = null;
    if (activeAnimTimer !== null) {
      clearTimeout(activeAnimTimer);
      activeAnimTimer = null;
    }
    var beams = tetherSvg.querySelectorAll('.warp-beam');
    for (var i = 0; i < beams.length; i++) {
      beams[i].remove();
    }
    var particles = boardStageEl.querySelectorAll('.qc-particle');
    for (var j = 0; j < particles.length; j++) {
      particles[j].remove();
    }
    animating = false;
  }

  function createPieceElement(piece, extraClass) {
    var el = document.createElement('div');
    el.className = 'piece ' + (piece.side === 1 ? 'p1' : 'p2');
    if (piece.king) el.classList.add('king');
    if (extraClass) el.classList.add(extraClass);
    if (piece.link) {
      var glyphEl = document.createElement('span');
      glyphEl.className = 'piece__glyph';
      glyphEl.textContent = piece.link;
      el.appendChild(glyphEl);
    }
    return el;
  }

  function animatePieceSlide(fromIdx, toIdx, piece, isJump, durationMs, token, onDone) {
    if (!piece || prefersReducedMotion() || !boardStageEl.offsetWidth) {
      onDone();
      return;
    }

    var fromCell = cells[fromIdx];
    var toCell = cells[toIdx];
    if (!fromCell || !toCell) {
      onDone();
      return;
    }

    var origPiece = fromCell.querySelector('.piece');
    var stageRect = boardStageEl.getBoundingClientRect();
    var fromRect = fromCell.getBoundingClientRect();
    var toRect = toCell.getBoundingClientRect();
    var pieceW = origPiece ? origPiece.offsetWidth : fromRect.width * 0.72;
    var pieceH = origPiece ? origPiece.offsetHeight : fromRect.height * 0.72;

    if (!pieceW || !pieceH) {
      onDone();
      return;
    }

    var startX = fromRect.left - stageRect.left + (fromRect.width - pieceW) / 2;
    var startY = fromRect.top - stageRect.top + (fromRect.height - pieceH) / 2;
    var dx = toRect.left - fromRect.left;
    var dy = toRect.top - fromRect.top;

    if (origPiece) origPiece.style.visibility = 'hidden';

    var mover = createPieceElement(piece, 'piece-mover');
    mover.style.left = startX + 'px';
    mover.style.top = startY + 'px';
    mover.style.width = pieceW + 'px';
    mover.style.height = pieceH + 'px';
    boardStageEl.appendChild(mover);
    activeMover = mover;

    var finished = false;
    function finish() {
      if (finished) return;
      finished = true;
      if (activeAnimTimer !== null) {
        clearTimeout(activeAnimTimer);
        activeAnimTimer = null;
      }
      if (mover.parentNode) mover.remove();
      if (activeMover === mover) activeMover = null;
      activeAnim = null;
      if (origPiece) origPiece.style.visibility = '';
      if (token !== matchToken) return;
      onDone();
    }

    if (typeof mover.animate === 'function') {
      var keyframes = isJump
        ? [
            { transform: 'translate3d(0, 0, 0) scale(1)' },
            { transform: 'translate3d(' + (dx * 0.5) + 'px, ' + (dy * 0.5 - 8) + 'px, 0) scale(1.18)' },
            { transform: 'translate3d(' + dx + 'px, ' + dy + 'px, 0) scale(1)' }
          ]
        : [
            { transform: 'translate3d(0, 0, 0)' },
            { transform: 'translate3d(' + dx + 'px, ' + dy + 'px, 0)' }
          ];

      activeAnim = mover.animate(keyframes, {
        duration: durationMs,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        fill: 'forwards'
      });
      activeAnim.onfinish = finish;
      activeAnimTimer = setTimeout(finish, durationMs + 60);
    } else {
      mover.style.transform = 'translate3d(' + dx + 'px, ' + dy + 'px, 0)';
      activeAnimTimer = setTimeout(finish, durationMs);
    }
  }

  function animateTeleport(move, token, onDone) {
    playSfx('teleport');
    spawnParticles(move.from, ['#38bdf8', '#e879f9', '#ffffff'], 10);

    if (prefersReducedMotion()) {
      onDone();
      return;
    }

    var fromCell = cells[move.from];
    var origPiece = fromCell ? fromCell.querySelector('.piece') : null;
    if (origPiece) origPiece.classList.add('warping-out');
    spawnCellFx(move.from, 'teleport-depart-fx', 300);

    var SVG_NS = 'http://www.w3.org/2000/svg';
    var fromRc = Rules.rc(move.from);
    var toRc = Rules.rc(move.path[0]);
    var beam = document.createElementNS(SVG_NS, 'line');
    beam.setAttribute('class', 'warp-beam' + (state.turn === 2 ? ' p2-beam' : ''));
    beam.setAttribute('x1', fromRc[1] + 0.5);
    beam.setAttribute('y1', fromRc[0] + 0.5);
    beam.setAttribute('x2', toRc[1] + 0.5);
    beam.setAttribute('y2', toRc[0] + 0.5);
    tetherSvg.appendChild(beam);

    activeAnimTimer = setTimeout(function () {
      activeAnimTimer = null;
      if (beam.parentNode) beam.remove();
      if (token !== matchToken) return;
      onDone();
    }, 260);
  }

  function buildBoard() {
    boardEl.innerHTML = '';
    cells = new Array(64);
    for (var i = 0; i < 64; i++) {
      var pos = Rules.rc(i);
      var r = pos[0];
      var c = pos[1];
      var dark = ((r + c) & 1) === 1;
      var cell = document.createElement('div');
      cell.className = 'cell ' + (dark ? 'dark' : 'light');
      cell.dataset.idx = String(i);
      cell.setAttribute('role', 'gridcell');
      cells[i] = cell;
      boardEl.appendChild(cell);
    }
  }

  function getDisplayBoard() {
    var preview = pending
      ? { from: pending.from, path: pending.prefix, captures: pending.candidates[0].captures.slice(0, pending.prefix.length) }
      : aiPreview;

    if (!preview || preview.path.length === 0) {
      return state.board;
    }

    var board = state.board.slice();
    var mover = board[preview.from];
    board[preview.from] = null;
    for (var i = 0; i < preview.captures.length; i++) {
      board[preview.captures[i]] = null;
    }
    var dest = preview.path[preview.path.length - 1];
    board[dest] = mover;
    return board;
  }

  function renderTethers(displayBoard) {
    var SVG_NS = 'http://www.w3.org/2000/svg';
    tetherSvg.innerHTML = '';

    var defs = document.createElementNS(SVG_NS, 'defs');
    var grad = document.createElementNS(SVG_NS, 'linearGradient');
    grad.setAttribute('id', 'tether-grad');
    grad.setAttribute('x1', '0%');
    grad.setAttribute('y1', '0%');
    grad.setAttribute('x2', '100%');
    grad.setAttribute('y2', '100%');

    var stop1 = document.createElementNS(SVG_NS, 'stop');
    stop1.setAttribute('offset', '0%');
    stop1.setAttribute('stop-color', '#38bdf8');
    var stop2 = document.createElementNS(SVG_NS, 'stop');
    stop2.setAttribute('offset', '100%');
    stop2.setAttribute('stop-color', '#d946ef');

    grad.appendChild(stop1);
    grad.appendChild(stop2);
    defs.appendChild(grad);
    tetherSvg.appendChild(defs);

    var glyphs = Rules.constants.ENTANGLED_GLYPHS;
    for (var g = 0; g < glyphs.length; g++) {
      var glyph = glyphs[g];
      var p1Idx = -1;
      var p2Idx = -1;
      for (var i = 0; i < 64; i++) {
        var piece = displayBoard[i];
        if (piece && piece.link === glyph) {
          if (piece.side === 1) p1Idx = i;
          else p2Idx = i;
        }
      }
      if (p1Idx !== -1 && p2Idx !== -1) {
        var rc1 = Rules.rc(p1Idx);
        var rc2 = Rules.rc(p2Idx);
        var x1 = rc1[1] + 0.5;
        var y1 = rc1[0] + 0.5;
        var x2 = rc2[1] + 0.5;
        var y2 = rc2[0] + 0.5;

        var glow = document.createElementNS(SVG_NS, 'line');
        glow.setAttribute('class', 'tether-glow');
        glow.setAttribute('x1', x1);
        glow.setAttribute('y1', y1);
        glow.setAttribute('x2', x2);
        glow.setAttribute('y2', y2);
        tetherSvg.appendChild(glow);

        var line = document.createElementNS(SVG_NS, 'line');
        line.setAttribute('class', 'tether');
        line.setAttribute('x1', x1);
        line.setAttribute('y1', y1);
        line.setAttribute('x2', x2);
        line.setAttribute('y2', y2);
        tetherSvg.appendChild(line);
      }
    }
  }

  function render() {
    var displayBoard = getDisplayBoard();
    var allMoves = !setupOpen && !animating && !gameResult && !isAiTurn()
      ? Rules.generateMoves(state, { teleports: false })
      : [];
    var mustJump = allMoves.length > 0 && allMoves[0].type === 'jump';

    var jumpPieces = {};
    if (mustJump && !pending && !teleportMode) {
      for (var m = 0; m < allMoves.length; m++) {
        jumpPieces[allMoves[m].from] = true;
      }
    }

    var stepTargets = {};
    var jumpTargets = {};
    var warpTargets = {};

    if (!setupOpen && !animating && !gameResult && !isAiTurn()) {
      if (pending) {
        var hopIdx = pending.prefix.length;
        for (var c = 0; c < pending.candidates.length; c++) {
          jumpTargets[pending.candidates[c].path[hopIdx]] = true;
        }
      } else if (teleportMode && selected !== null) {
        var warps = Rules.teleportTargets(state, selected);
        for (var w = 0; w < warps.length; w++) {
          warpTargets[warps[w].path[0]] = true;
        }
      } else if (selected !== null) {
        for (var k = 0; k < allMoves.length; k++) {
          var mv = allMoves[k];
          if (mv.from !== selected) continue;
          if (mv.type === 'jump') {
            jumpTargets[mv.path[0]] = true;
          } else {
            stepTargets[mv.path[0]] = true;
          }
        }
      }
    }

    var lastFrom = lastMove ? lastMove.from : -1;
    var lastTo = lastMove ? lastMove.path[lastMove.path.length - 1] : -1;
    var lockedIdx = pending ? pending.prefix[pending.prefix.length - 1] : -1;

    for (var i = 0; i < 64; i++) {
      var cell = cells[i];
      var isDark = cell.classList.contains('dark');
      cell.classList.toggle('last-from', i === lastFrom);
      cell.classList.toggle('last-to', i === lastTo);
      cell.classList.toggle('highlight-move', Boolean(stepTargets[i]));
      cell.classList.toggle('highlight-jump', Boolean(jumpTargets[i]));
      cell.classList.toggle('highlight-teleport', Boolean(warpTargets[i]));
      cell.classList.toggle('t-p1', Boolean(warpTargets[i]) && state.turn === 1);
      cell.classList.toggle('t-p2', Boolean(warpTargets[i]) && state.turn === 2);

      var oldPiece = cell.querySelector('.piece');
      if (oldPiece) oldPiece.remove();

      var p = displayBoard[i];
      if (p && isDark) {
        var pieceEl = createPieceElement(p);
        if (selected === i) pieceEl.classList.add('selected');
        if (jumpPieces[i]) pieceEl.classList.add('must-jump');
        if (lockedIdx === i) pieceEl.classList.add('chain-lock');
        cell.appendChild(pieceEl);
      }
    }

    renderTethers(displayBoard);
    updatePanels(mustJump);
  }

  function updatePanels(mustJump) {
    var counts = Rules.countPieces(state.board);
    p1CountEl.textContent = String(counts[1]);
    p2CountEl.textContent = String(counts[2]);

    if (seat === 'human') {
      p1NameEl.textContent = 'Blue · Player 1';
      p2NameEl.textContent = 'Magenta · Player 2';
    } else {
      p1NameEl.textContent = 'Blue · You';
      p2NameEl.textContent = 'Magenta · ' + AI.TIERS[seat].label + ' AI';
    }

    panel1.classList.toggle('active', !gameResult && state.turn === 1);
    panel2.classList.toggle('active', !gameResult && state.turn === 2);

    btnTp1.textContent = 'Teleports: ' + state.teleports[1];
    btnTp2.textContent = 'Teleports: ' + state.teleports[2];

    var p1Disabled = Boolean(
      setupOpen ||
      gameResult ||
      animating ||
      pending ||
      state.turn !== 1 ||
      state.teleports[1] <= 0 ||
      mustJump
    );
    var p2Disabled = Boolean(
      setupOpen ||
      gameResult ||
      animating ||
      pending ||
      seat !== 'human' ||
      state.turn !== 2 ||
      state.teleports[2] <= 0 ||
      mustJump
    );

    btnTp1.disabled = p1Disabled;
    btnTp2.disabled = p2Disabled;

    btnTp1.title = mustJump ? 'Unavailable while a capture is mandatory' : 'Toggle quantum teleport (T)';
    btnTp2.title = seat !== 'human'
      ? 'Controlled by AI'
      : mustJump
        ? 'Unavailable while a capture is mandatory'
        : 'Toggle quantum teleport (T)';

    btnTp1.classList.toggle('active-mode', teleportMode && state.turn === 1);
    btnTp2.classList.toggle('active-mode', teleportMode && state.turn === 2);

    if (setupOpen) {
      statusEl.textContent = hasActiveMatch ? 'Match paused — configure new game' : 'Select mode to begin';
    } else if (gameResult) {
      statusEl.textContent = gameResult.winner === 0
        ? 'Draw — 60 quiet plies'
        : sideLabel(gameResult.winner) + ' wins';
    } else if (isAiTurn()) {
      statusEl.textContent = 'Magenta AI thinking…';
    } else if (pending) {
      statusEl.textContent = 'Finish the jump chain';
    } else if (teleportMode) {
      statusEl.textContent = selected === null
        ? 'Teleport: pick a piece to warp'
        : 'Teleport: pick a glowing safe square';
    } else if (mustJump) {
      statusEl.textContent = sideLabel(state.turn) + ' must capture';
    } else {
      statusEl.textContent = sideLabel(state.turn) + ' to move';
    }
  }

  function showGameOver(result) {
    gameResult = result;
    p2ThinkingEl.hidden = true;
    gameOverEl.style.display = 'flex';

    if (seat !== 'human') {
      recordAiResult(seat, result.winner);
      var recText = formatRecord(stats[seat]);
      winnerRecordEl.textContent = recText ? AI.TIERS[seat].label + ' AI Record: ' + recText : '';
      winnerRecordEl.hidden = !recText;
    } else {
      winnerRecordEl.hidden = true;
    }

    if (result.winner === 0) {
      winnerTextEl.textContent = 'Draw!';
      winnerTextEl.style.color = '#e2e8f0';
      playSfx('fanfare', 'draw');
    } else if (seat !== 'human') {
      if (result.winner === 1) {
        winnerTextEl.textContent = 'You Win!';
        winnerTextEl.style.color = 'var(--color-accent-blue)';
        playSfx('fanfare', 'victory');
      } else {
        winnerTextEl.textContent = AI.TIERS[seat].label + ' AI Wins';
        winnerTextEl.style.color = '#e879f9';
        playSfx('fanfare', 'defeat');
      }
    } else {
      winnerTextEl.textContent = sideLabel(result.winner) + ' Wins!';
      winnerTextEl.style.color = result.winner === 1 ? 'var(--color-accent-blue)' : '#e879f9';
      playSfx('fanfare', 'victory');
    }

    if (result.reason === 'draw') {
      winnerSubEl.textContent = '60 quiet plies — draw';
    } else if (result.reason === 'eliminated') {
      winnerSubEl.textContent = 'All opponent pieces captured';
    } else {
      winnerSubEl.textContent = 'No legal moves left';
    }

    render();
  }

  function applyAndFinishMove(move) {
    state = Rules.applyMove(state, move);
    selected = null;
    pending = null;
    teleportMode = false;
    aiPreview = null;
    lastMove = move;

    render();

    if (move.type === 'step') {
      playSfx('step');
    } else if (move.type === 'jump' && move.captures.length > 0) {
      var lastHop = move.captures.length - 1;
      playSfx('capture', lastHop);
      spawnParticles(move.captures[lastHop], ['#fbbf24', '#f97316', '#ffffff'], 10);
    }

    var events = state.events || [];
    var collapseCrownedAt = {};
    for (var i = 0; i < events.length; i++) {
      var ev = events[i];
      if (ev.type === 'capture') {
        spawnCellFx(ev.idx, 'capture-fx', 450);
      } else if (ev.type === 'teleport') {
        spawnCellFx(ev.to, 'teleport-fx', 500);
        spawnParticles(ev.to, ['#38bdf8', '#e879f9', '#ffffff'], 12);
      } else if (ev.type === 'collapse') {
        spawnCellFx(ev.idx, 'collapse-fx', 650);
        spawnParticles(ev.idx, ['#38bdf8', '#d946ef', '#ffffff'], 14);
        playSfx('collapse', ev.effect);
        if (ev.effect === 'crown') collapseCrownedAt[ev.idx] = true;
        var effectText = ev.effect === 'crown' ? 'twin crowned' : '+1 teleport';
        showToast(ev.glyph + ' collapse! ' + sideLabel(ev.side) + ' ' + effectText);
      } else if (ev.type === 'crown') {
        spawnParticles(ev.idx, ['#fde047', '#ffffff', '#38bdf8'], 12);
        if (!collapseCrownedAt[ev.idx]) {
          playSfx('crown');
        }
      }
    }

    var res = Rules.getResult(state);
    if (res) {
      showGameOver(res);
      return;
    }

    maybeAiTurn();
  }

  function animateAiMove(move, token) {
    if (token !== matchToken || setupOpen) return;

    animating = true;

    if (move.type === 'teleport') {
      animateTeleport(move, token, function () {
        animating = false;
        applyAndFinishMove(move);
      });
      return;
    }

    if (move.type === 'step') {
      animatePieceSlide(move.from, move.path[0], state.board[move.from], false, 260, token, function () {
        animating = false;
        applyAndFinishMove(move);
      });
      return;
    }

    var hop = 0;
    var moverPiece = state.board[move.from];

    function runHop() {
      if (token !== matchToken || setupOpen) {
        animating = false;
        return;
      }

      var prevIdx = hop === 0 ? move.from : move.path[hop - 1];
      var nextIdx = move.path[hop];

      animatePieceSlide(prevIdx, nextIdx, moverPiece, true, 260, token, function () {
        if (hop + 1 < move.path.length) {
          aiPreview = {
            from: move.from,
            path: move.path.slice(0, hop + 1),
            captures: move.captures.slice(0, hop + 1)
          };
          render();
          spawnCellFx(move.captures[hop], 'capture-fx', 420);
          spawnParticles(move.captures[hop], ['#fbbf24', '#f97316', '#ffffff'], 9);
          playSfx('capture', hop);
          hop += 1;
          activeAnimTimer = setTimeout(runHop, 110);
        } else {
          animating = false;
          applyAndFinishMove(move);
        }
      });
    }

    runHop();
  }

  function maybeAiTurn() {
    if (setupOpen || !isAiTurn() || gameResult) return;

    var token = matchToken;
    var startedAt = performance.now();
    p2ThinkingEl.hidden = false;
    render();

    aiCancel = AI.chooseMove(state, seat, function (move) {
      if (token !== matchToken || setupOpen) return;
      aiCancel = null;
      var elapsed = performance.now() - startedAt;
      var delay = Math.max(0, 600 - elapsed);

      setTimeout(function () {
        if (token !== matchToken || setupOpen) return;
        p2ThinkingEl.hidden = true;
        if (!move) {
          var res = Rules.getResult(state);
          if (res) showGameOver(res);
          return;
        }
        animateAiMove(move, token);
      }, delay);
    });
  }

  function shakeLockedPiece() {
    if (!pending) return;
    var lockedIdx = pending.prefix[pending.prefix.length - 1];
    var cell = cells[lockedIdx];
    if (!cell) return;
    var pieceEl = cell.querySelector('.piece');
    if (!pieceEl) return;
    pieceEl.classList.remove('shake');
    void pieceEl.offsetWidth;
    pieceEl.classList.add('shake');
  }

  function handleCellClick(clickedIdx) {
    if (setupOpen || rulesOpen || animating || gameResult || isAiTurn()) return;

    if (pending) {
      var hopIndex = pending.prefix.length;
      var matching = pending.candidates.filter(function (cand) {
        return cand.path[hopIndex] === clickedIdx;
      });
      if (matching.length === 0) {
        showToast('Finish the jump chain!');
        playSfx('error');
        shakeLockedPiece();
        return;
      }

      var prevIdx = pending.prefix[pending.prefix.length - 1];
      var moverPiece = state.board[pending.from];
      var nextPrefix = pending.prefix.concat(clickedIdx);
      var hopToken = matchToken;
      animating = true;

      animatePieceSlide(prevIdx, clickedIdx, moverPiece, true, 210, hopToken, function () {
        animating = false;
        if (matching.every(function (cand) { return cand.path.length === nextPrefix.length; })) {
          applyAndFinishMove(matching[0]);
        } else {
          pending = {
            from: pending.from,
            prefix: nextPrefix,
            candidates: matching
          };
          selected = clickedIdx;
          render();
          spawnCellFx(matching[0].captures[hopIndex], 'capture-fx', 420);
          spawnParticles(matching[0].captures[hopIndex], ['#fbbf24', '#f97316', '#ffffff'], 9);
          playSfx('capture', hopIndex);
        }
      });
      return;
    }

    var clickedPiece = state.board[clickedIdx];
    var isOwn = clickedPiece && clickedPiece.side === state.turn;

    if (teleportMode) {
      if (isOwn) {
        selected = clickedIdx;
        var warps = Rules.teleportTargets(state, clickedIdx);
        if (warps.length === 0) {
          showToast('No safe warp squares in range');
          playSfx('error');
        } else {
          playSfx('select');
        }
        render();
        return;
      }

      if (selected !== null && clickedPiece === null) {
        var targets = Rules.teleportTargets(state, selected);
        var warpMove = null;
        for (var w = 0; w < targets.length; w++) {
          if (targets[w].path[0] === clickedIdx) {
            warpMove = targets[w];
            break;
          }
        }
        if (warpMove) {
          var warpToken = matchToken;
          animating = true;
          animateTeleport(warpMove, warpToken, function () {
            animating = false;
            applyAndFinishMove(warpMove);
          });
        } else {
          selected = null;
          render();
        }
      }
      return;
    }

    var allMoves = Rules.generateMoves(state, { teleports: false });
    var mustJump = allMoves.length > 0 && allMoves[0].type === 'jump';

    if (isOwn) {
      var pieceMoves = allMoves.filter(function (mv) {
        return mv.from === clickedIdx;
      });
      if (mustJump && pieceMoves.length === 0) {
        showToast('Capture is mandatory');
        playSfx('error');
        selected = null;
        render();
        return;
      }
      if (pieceMoves.length === 0) {
        selected = null;
        render();
        return;
      }
      selected = clickedIdx;
      playSfx('select');
      render();
      return;
    }

    if (selected !== null && clickedPiece === null) {
      var selMoves = allMoves.filter(function (mv) {
        return mv.from === selected && mv.path[0] === clickedIdx;
      });
      if (selMoves.length > 0) {
        if (selMoves.every(function (mv) { return mv.path.length === 1; })) {
          var chosenMove = selMoves[0];
          var isJumpMove = chosenMove.type === 'jump';
          var moveToken = matchToken;
          animating = true;
          animatePieceSlide(
            chosenMove.from,
            chosenMove.path[0],
            state.board[chosenMove.from],
            isJumpMove,
            isJumpMove ? 220 : 190,
            moveToken,
            function () {
              animating = false;
              applyAndFinishMove(chosenMove);
            }
          );
        } else {
          var firstFrom = selected;
          var startToken = matchToken;
          animating = true;
          animatePieceSlide(firstFrom, clickedIdx, state.board[firstFrom], true, 210, startToken, function () {
            animating = false;
            pending = {
              from: firstFrom,
              prefix: [clickedIdx],
              candidates: selMoves
            };
            selected = clickedIdx;
            render();
            spawnCellFx(selMoves[0].captures[0], 'capture-fx', 420);
            spawnParticles(selMoves[0].captures[0], ['#fbbf24', '#f97316', '#ffffff'], 9);
            playSfx('capture', 0);
          });
        }
        return;
      }

      if (mustJump) {
        showToast('Capture is mandatory');
        playSfx('error');
      } else {
        selected = null;
        render();
      }
    }
  }

  function toggleTeleport(player) {
    if (setupOpen || rulesOpen || animating || gameResult || pending || isAiTurn()) return;
    if (state.turn !== player || state.teleports[player] <= 0) return;

    var allMoves = Rules.generateMoves(state, { teleports: false });
    if (allMoves.length > 0 && allMoves[0].type === 'jump') {
      showToast('Capture is mandatory');
      playSfx('error');
      return;
    }

    teleportMode = !teleportMode;
    if (!teleportMode) selected = null;
    playSfx('ui');
    render();
  }

  function cancelAi() {
    if (aiCancel) {
      aiCancel();
      aiCancel = null;
    }
    p2ThinkingEl.hidden = true;
  }

  function updateSetupSelectionUI() {
    var btns = setupOptionsEl.querySelectorAll('.setup-option');
    for (var i = 0; i < btns.length; i++) {
      var btn = btns[i];
      var isSel = btn.dataset.seat === draftSeat;
      btn.classList.toggle('is-selected', isSel);
      btn.setAttribute('aria-checked', isSel ? 'true' : 'false');
    }
  }

  function openSetupModal(canResume) {
    if (animating) return;
    cancelAi();
    setupOpen = true;
    draftSeat = seat;
    renderRecords();
    updateSetupSelectionUI();

    setupTitleEl.textContent = canResume ? 'New Match' : 'Quantum Checkers';
    setupSubEl.textContent = canResume
      ? 'Switch opponent or start fresh'
      : 'Choose your opponent to begin';
    setupResumeBtn.hidden = !canResume;
    setupModalEl.hidden = false;
    render();
  }

  function closeSetupModal(resumeAi) {
    setupOpen = false;
    setupModalEl.hidden = true;
    render();
    if (resumeAi && !gameResult) {
      maybeAiTurn();
    }
  }

  function startMatchFromSetup() {
    seat = draftSeat;
    Store.set(SEAT_KEY, seat);
    hasActiveMatch = true;
    setupOpen = false;
    setupModalEl.hidden = true;
    playSfx('ui');
    initGame();
    showToast(
      seat === 'human'
        ? '2-Player Local match started'
        : 'Match started vs ' + AI.TIERS[seat].label + ' AI'
    );
  }

  function openRulesModal() {
    rulesOpen = true;
    rulesModalEl.hidden = false;
    playSfx('ui');
  }

  function closeRulesModal() {
    rulesOpen = false;
    rulesModalEl.hidden = true;
    playSfx('ui');
  }

  function initGame() {
    clearAnimations();
    cancelAi();
    matchToken += 1;
    state = Rules.createInitialState();
    selected = null;
    teleportMode = false;
    pending = null;
    aiPreview = null;
    lastMove = null;
    gameResult = null;
    gameOverEl.style.display = 'none';
    render();
  }

  boardEl.addEventListener('click', function (e) {
    var cell = e.target.closest('.cell');
    if (!cell || !boardEl.contains(cell)) return;
    if (!cell.classList.contains('dark')) return;
    handleCellClick(Number(cell.dataset.idx));
  });

  btnTp1.addEventListener('click', function () {
    toggleTeleport(1);
  });

  btnTp2.addEventListener('click', function () {
    toggleTeleport(2);
  });

  setupOptionsEl.addEventListener('click', function (e) {
    var btn = e.target.closest('.setup-option');
    if (!btn) return;
    var nextSeat = btn.dataset.seat;
    if (VALID_SEATS.indexOf(nextSeat) === -1) return;
    draftSeat = nextSeat;
    playSfx('ui');
    updateSetupSelectionUI();
  });

  setupStartBtn.addEventListener('click', startMatchFromSetup);
  setupResumeBtn.addEventListener('click', function () {
    playSfx('ui');
    closeSetupModal(true);
  });

  restartBtn.addEventListener('click', function () {
    playSfx('ui');
    if (gameResult) {
      gameOverEl.style.display = 'none';
      openSetupModal(false);
    } else {
      openSetupModal(hasActiveMatch);
    }
  });

  playAgainBtn.addEventListener('click', function () {
    hasActiveMatch = true;
    playSfx('ui');
    initGame();
  });

  changeModeBtn.addEventListener('click', function () {
    playSfx('ui');
    gameOverEl.style.display = 'none';
    openSetupModal(false);
  });

  muteBtn.addEventListener('click', function () {
    if (Audio) Audio.toggleMute();
    syncMuteUI();
  });

  rulesBtn.addEventListener('click', openRulesModal);
  rulesCloseBtn.addEventListener('click', closeRulesModal);
  rulesOkBtn.addEventListener('click', closeRulesModal);
  rulesModalEl.addEventListener('click', function (e) {
    if (e.target === rulesModalEl) closeRulesModal();
  });

  document.addEventListener('keydown', function (e) {
    var tag = e.target && e.target.tagName;
    if (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA') return;

    if (e.key === 'm' || e.key === 'M') {
      if (Audio) Audio.toggleMute();
      syncMuteUI();
      return;
    }

    if (e.key === '?') {
      if (rulesOpen) closeRulesModal();
      else openRulesModal();
      return;
    }

    if (rulesOpen) {
      if (e.key === 'Escape') closeRulesModal();
      return;
    }

    if (setupOpen) {
      if (e.key === 'Enter' && (!e.target || !e.target.classList.contains('setup-secondary-btn'))) {
        if (!e.target || !e.target.classList.contains('setup-option')) {
          startMatchFromSetup();
        }
      } else if (e.key === 'Escape' && hasActiveMatch && !gameResult) {
        closeSetupModal(true);
      }
      return;
    }

    if (e.key === 't' || e.key === 'T') {
      if (!animating && !gameResult && !pending && !isAiTurn()) {
        toggleTeleport(state.turn);
      }
    } else if (e.key === 'Escape') {
      if (!pending && (teleportMode || selected !== null)) {
        teleportMode = false;
        selected = null;
        render();
      }
    } else if (e.key === 'n' || e.key === 'N') {
      if (gameResult) {
        gameOverEl.style.display = 'none';
        openSetupModal(false);
      } else {
        openSetupModal(hasActiveMatch);
      }
    }
  });

  syncMuteUI();
  renderRecords();
  buildBoard();
  initGame();
  openSetupModal(false);
})();
