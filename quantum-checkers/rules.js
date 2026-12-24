(function () {
  'use strict';

  var QC = (window.QC = window.QC || {});

  var SIZE = 8;
  var TELEPORT_RANGE = 3;
  var MAX_TELEPORTS = 3;
  var INITIAL_TELEPORTS = 2;
  var DRAW_QUIET_PLIES = 60;
  var ENTANGLED_GLYPHS = ['α', 'β', 'γ'];

  // Cross-color point-mirrored pairs: (r, c) <-> (7 - r, 7 - c), all dark squares.
  var ENTANGLED_PAIRS = [
    { glyph: 'α', p1: [5, 0], p2: [2, 7] },
    { glyph: 'β', p1: [6, 3], p2: [1, 4] },
    { glyph: 'γ', p1: [5, 6], p2: [2, 1] }
  ];

  function idx(r, c) {
    return r * SIZE + c;
  }

  function rc(i) {
    return [Math.floor(i / SIZE), i % SIZE];
  }

  function inBounds(r, c) {
    return r >= 0 && r < SIZE && c >= 0 && c < SIZE;
  }

  function isDark(r, c) {
    return ((r + c) & 1) === 1;
  }

  function crownRow(side) {
    return side === 1 ? 0 : 7;
  }

  function cloneBoard(board) {
    var copy = new Array(64);
    for (var i = 0; i < 64; i++) {
      var p = board[i];
      copy[i] = p ? { side: p.side, king: p.king, link: p.link } : null;
    }
    return copy;
  }

  function cloneState(state) {
    return {
      board: cloneBoard(state.board),
      turn: state.turn,
      teleports: { 1: state.teleports[1], 2: state.teleports[2] },
      quiet: state.quiet,
      ply: state.ply,
      lastMove: state.lastMove || null
    };
  }

  function createInitialState() {
    var board = new Array(64).fill(null);
    for (var r = 0; r < SIZE; r++) {
      for (var c = 0; c < SIZE; c++) {
        if (!isDark(r, c)) continue;
        if (r < 3) {
          board[idx(r, c)] = { side: 2, king: false, link: null };
        } else if (r > 4) {
          board[idx(r, c)] = { side: 1, king: false, link: null };
        }
      }
    }

    for (var i = 0; i < ENTANGLED_PAIRS.length; i++) {
      var pair = ENTANGLED_PAIRS[i];
      var i1 = idx(pair.p1[0], pair.p1[1]);
      var i2 = idx(pair.p2[0], pair.p2[1]);
      if (board[i1]) board[i1].link = pair.glyph;
      if (board[i2]) board[i2].link = pair.glyph;
    }

    return {
      board: board,
      turn: 1,
      teleports: { 1: INITIAL_TELEPORTS, 2: INITIAL_TELEPORTS },
      quiet: 0,
      ply: 0,
      lastMove: null
    };
  }

  function partnerIndex(board, sqIdx) {
    var piece = board[sqIdx];
    if (!piece || !piece.link) return -1;
    for (var i = 0; i < 64; i++) {
      if (i === sqIdx) continue;
      var other = board[i];
      if (other && other.link === piece.link && other.side !== piece.side) {
        return i;
      }
    }
    return -1;
  }

  function findLinkBySide(board, glyph, side) {
    for (var i = 0; i < 64; i++) {
      var p = board[i];
      if (p && p.link === glyph && p.side === side) {
        return i;
      }
    }
    return -1;
  }

  function moveDirs(piece) {
    if (piece.king) {
      return [
        [-1, -1],
        [-1, 1],
        [1, -1],
        [1, 1]
      ];
    }
    var dr = piece.side === 1 ? -1 : 1;
    return [
      [dr, -1],
      [dr, 1]
    ];
  }

  function jumpChains(state, from) {
    var startPiece = state.board[from];
    if (!startPiece) return [];

    var results = [];

    function dfs(curIdx, mover, board, path, captures) {
      var pos = rc(curIdx);
      var r = pos[0];
      var c = pos[1];
      var dirs = moveDirs(mover);
      var foundHop = false;

      for (var d = 0; d < dirs.length; d++) {
        var dr = dirs[d][0];
        var dc = dirs[d][1];
        var mr = r + dr;
        var mc = c + dc;
        var lr = r + dr * 2;
        var lc = c + dc * 2;

        if (!inBounds(mr, mc) || !inBounds(lr, lc)) continue;

        var midIdx = idx(mr, mc);
        var landIdx = idx(lr, lc);
        var victim = board[midIdx];

        if (!victim || victim.side === mover.side || board[landIdx] !== null) {
          continue;
        }

        foundHop = true;

        var nextBoard = board.slice();
        nextBoard[curIdx] = null;
        nextBoard[midIdx] = null;

        var nextMover = { side: mover.side, king: mover.king, link: mover.link };
        var endedByCrown = false;

        if (victim.link && nextMover.link && victim.link === nextMover.link) {
          nextMover.link = null;
          if (!nextMover.king) {
            nextMover.king = true;
            endedByCrown = true;
          }
        } else if (!nextMover.king && lr === crownRow(nextMover.side)) {
          nextMover.king = true;
          endedByCrown = true;
        }

        nextBoard[landIdx] = nextMover;

        var nextPath = path.concat(landIdx);
        var nextCaptures = captures.concat(midIdx);

        if (endedByCrown) {
          results.push({
            type: 'jump',
            from: from,
            path: nextPath,
            captures: nextCaptures
          });
        } else {
          dfs(landIdx, nextMover, nextBoard, nextPath, nextCaptures);
        }
      }

      if (!foundHop && path.length > 0) {
        results.push({
          type: 'jump',
          from: from,
          path: path,
          captures: captures
        });
      }
    }

    dfs(from, { side: startPiece.side, king: startPiece.king, link: startPiece.link }, state.board.slice(), [], []);
    return results;
  }

  function isCapturable(board, sqIdx) {
    var piece = board[sqIdx];
    if (!piece) return false;
    var pos = rc(sqIdx);
    var r = pos[0];
    var c = pos[1];
    var diags = [
      [-1, -1],
      [-1, 1],
      [1, -1],
      [1, 1]
    ];

    for (var d = 0; d < diags.length; d++) {
      var dr = diags[d][0];
      var dc = diags[d][1];
      var nr = r + dr;
      var nc = c + dc;
      if (!inBounds(nr, nc)) continue;

      var enemy = board[idx(nr, nc)];
      if (!enemy || enemy.side === piece.side) continue;

      var jumpDr = -dr;
      var jumpDc = -dc;
      var canDir =
        enemy.king ||
        (enemy.side === 1 && jumpDr === -1) ||
        (enemy.side === 2 && jumpDr === 1);
      if (!canDir) continue;

      var landR = r + jumpDr;
      var landC = c + jumpDc;
      if (inBounds(landR, landC) && board[idx(landR, landC)] === null) {
        return true;
      }
    }
    return false;
  }

  function teleportTargets(state, from) {
    var piece = state.board[from];
    if (!piece) return [];

    var pos = rc(from);
    var fr = pos[0];
    var fc = pos[1];
    var forbiddenRow = crownRow(piece.side);
    var testBoard = state.board.slice();
    testBoard[from] = null;

    var minR = Math.max(0, fr - TELEPORT_RANGE);
    var maxR = Math.min(7, fr + TELEPORT_RANGE);
    var minC = Math.max(0, fc - TELEPORT_RANGE);
    var maxC = Math.min(7, fc + TELEPORT_RANGE);
    var targets = [];

    for (var r = minR; r <= maxR; r++) {
      if (r === forbiddenRow) continue;
      for (var c = minC; c <= maxC; c++) {
        if (!isDark(r, c)) continue;
        var target = idx(r, c);
        if (testBoard[target] !== null) continue;

        testBoard[target] = piece;
        var safe = !isCapturable(testBoard, target);
        testBoard[target] = null;

        if (safe) {
          targets.push({
            type: 'teleport',
            from: from,
            path: [target],
            captures: []
          });
        }
      }
    }

    return targets;
  }

  function stepMoves(state, from) {
    var piece = state.board[from];
    if (!piece) return [];
    var pos = rc(from);
    var r = pos[0];
    var c = pos[1];
    var dirs = moveDirs(piece);
    var moves = [];

    for (var d = 0; d < dirs.length; d++) {
      var nr = r + dirs[d][0];
      var nc = c + dirs[d][1];
      if (!inBounds(nr, nc)) continue;
      var to = idx(nr, nc);
      if (state.board[to] === null) {
        moves.push({
          type: 'step',
          from: from,
          path: [to],
          captures: []
        });
      }
    }
    return moves;
  }

  function generateMoves(state, opts) {
    var allowTeleports = !opts || opts.teleports !== false;
    var side = state.turn;
    var jumps = [];

    for (var i = 0; i < 64; i++) {
      var p = state.board[i];
      if (p && p.side === side) {
        var chains = jumpChains(state, i);
        for (var j = 0; j < chains.length; j++) {
          jumps.push(chains[j]);
        }
      }
    }

    if (jumps.length > 0) {
      return jumps;
    }

    var moves = [];
    var hasCharge = allowTeleports && state.teleports[side] > 0;

    for (var k = 0; k < 64; k++) {
      var piece = state.board[k];
      if (!piece || piece.side !== side) continue;

      var steps = stepMoves(state, k);
      for (var s = 0; s < steps.length; s++) {
        moves.push(steps[s]);
      }

      if (hasCharge) {
        var warps = teleportTargets(state, k);
        for (var w = 0; w < warps.length; w++) {
          moves.push(warps[w]);
        }
      }
    }

    return moves;
  }

  function applyMove(state, move) {
    var next = cloneState(state);
    var events = [];
    var mover = next.board[move.from];
    var wasKing = mover.king;
    next.board[move.from] = null;

    if (move.type === 'teleport') {
      var warpTo = move.path[0];
      next.board[warpTo] = mover;
      next.teleports[next.turn] = Math.max(0, next.teleports[next.turn] - 1);
      events.push({
        type: 'teleport',
        from: move.from,
        to: warpTo,
        side: mover.side
      });
    } else if (move.type === 'step') {
      var stepTo = move.path[0];
      var stepRow = rc(stepTo)[0];
      if (!mover.king && stepRow === crownRow(mover.side)) {
        mover.king = true;
        events.push({ type: 'crown', idx: stepTo, side: mover.side });
      }
      next.board[stepTo] = mover;
    } else {
      for (var h = 0; h < move.path.length; h++) {
        var landIdx = move.path[h];
        var capIdx = move.captures[h];
        var victim = next.board[capIdx];
        next.board[capIdx] = null;

        events.push({
          type: 'capture',
          idx: capIdx,
          side: victim.side,
          glyph: victim.link || null
        });

        if (victim.link) {
          var glyph = victim.link;
          if (mover.link === glyph) {
            mover.link = null;
            if (!mover.king) {
              mover.king = true;
              events.push({
                type: 'collapse',
                glyph: glyph,
                idx: landIdx,
                effect: 'crown',
                side: mover.side
              });
              events.push({ type: 'crown', idx: landIdx, side: mover.side });
            } else {
              if (next.teleports[mover.side] < MAX_TELEPORTS) {
                next.teleports[mover.side] += 1;
              }
              events.push({
                type: 'collapse',
                glyph: glyph,
                idx: landIdx,
                effect: 'charge',
                side: mover.side
              });
            }
          } else {
            var twinIdx = findLinkBySide(next.board, glyph, mover.side);
            if (twinIdx !== -1) {
              var twin = next.board[twinIdx];
              twin.link = null;
              if (!twin.king) {
                twin.king = true;
                events.push({
                  type: 'collapse',
                  glyph: glyph,
                  idx: twinIdx,
                  effect: 'crown',
                  side: twin.side
                });
                events.push({ type: 'crown', idx: twinIdx, side: twin.side });
              } else {
                if (next.teleports[twin.side] < MAX_TELEPORTS) {
                  next.teleports[twin.side] += 1;
                }
                events.push({
                  type: 'collapse',
                  glyph: glyph,
                  idx: twinIdx,
                  effect: 'charge',
                  side: twin.side
                });
              }
            }
          }
        }

        var landRow = rc(landIdx)[0];
        if (!mover.king && landRow === crownRow(mover.side)) {
          mover.king = true;
          events.push({ type: 'crown', idx: landIdx, side: mover.side });
        }
      }

      next.board[move.path[move.path.length - 1]] = mover;
    }

    if (move.captures.length > 0 || !wasKing) {
      next.quiet = 0;
    } else {
      next.quiet += 1;
    }

    next.ply += 1;
    next.turn = next.turn === 1 ? 2 : 1;
    next.lastMove = move;
    next.events = events;
    return next;
  }

  function countPieces(board) {
    var counts = { 1: 0, 2: 0 };
    for (var i = 0; i < 64; i++) {
      if (board[i]) counts[board[i].side] += 1;
    }
    return counts;
  }

  function getResult(state) {
    if (state.quiet >= DRAW_QUIET_PLIES) {
      return { winner: 0, reason: 'draw' };
    }

    var counts = countPieces(state.board);
    var other = state.turn === 1 ? 2 : 1;

    if (counts[state.turn] === 0) {
      return { winner: other, reason: 'eliminated' };
    }

    var moves = generateMoves(state, { teleports: true });
    if (moves.length === 0) {
      return { winner: other, reason: 'blocked' };
    }

    return null;
  }

  QC.Rules = {
    createInitialState: createInitialState,
    cloneState: cloneState,
    generateMoves: generateMoves,
    teleportTargets: teleportTargets,
    applyMove: applyMove,
    getResult: getResult,
    partnerIndex: partnerIndex,
    isCapturable: isCapturable,
    countPieces: countPieces,
    idx: idx,
    rc: rc,
    constants: {
      SIZE: SIZE,
      TELEPORT_RANGE: TELEPORT_RANGE,
      MAX_TELEPORTS: MAX_TELEPORTS,
      INITIAL_TELEPORTS: INITIAL_TELEPORTS,
      DRAW_QUIET_PLIES: DRAW_QUIET_PLIES,
      ENTANGLED_GLYPHS: ENTANGLED_GLYPHS.slice()
    }
  };
})();
