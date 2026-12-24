(function () {
  'use strict';

  var QC = (window.QC = window.QC || {});

  var TIERS = {
    novice: { maxDepth: 1, budgetMs: 80, noise: 115, captureExt: 0, teleportPenalty: 55, label: 'Novice' },
    tactical: { maxDepth: 5, budgetMs: 320, noise: 0, captureExt: 0, teleportPenalty: 0, label: 'Tactical' },
    ace: { maxDepth: 10, budgetMs: 750, noise: 0, captureExt: 4, teleportPenalty: 0, label: 'Ace' }
  };

  var INF = 100000;
  var LOSS_SCORE = 10000;
  var TIMEOUT_ERR = { isSearchTimeout: true };

  function getRules() {
    return QC.Rules;
  }

  function isCrowningMove(state, move) {
    var piece = state.board[move.from];
    if (!piece || piece.king) return false;
    var dest = move.path[move.path.length - 1];
    var r = getRules().rc(dest)[0];
    return r === (piece.side === 1 ? 0 : 7);
  }

  function movePriority(state, move, bestMove) {
    if (bestMove && movesEqual(move, bestMove)) return 100000;
    var score = 0;
    if (move.captures && move.captures.length > 0) {
      score += 1000 + move.captures.length * 200;
    }
    if (isCrowningMove(state, move)) {
      score += 400;
    }
    if (move.type === 'teleport') {
      score -= 50;
    }
    return score;
  }

  function movesEqual(a, b) {
    if (!a || !b) return false;
    if (a.type !== b.type || a.from !== b.from) return false;
    if (a.path.length !== b.path.length) return false;
    for (var i = 0; i < a.path.length; i++) {
      if (a.path[i] !== b.path[i]) return false;
    }
    return true;
  }

  function orderMoves(state, moves, bestMove) {
    return moves.slice().sort(function (a, b) {
      return movePriority(state, b, bestMove) - movePriority(state, a, bestMove);
    });
  }

  function evaluate(state) {
    var Rules = getRules();
    var side = state.turn;
    var score = 0;

    for (var i = 0; i < 64; i++) {
      var p = state.board[i];
      if (!p) continue;
      var pos = Rules.rc(i);
      var r = pos[0];
      var c = pos[1];
      var val = p.king ? 165 : 100;

      if (!p.king) {
        var rowsAdv = p.side === 1 ? 7 - r : r;
        val += 4 * rowsAdv;
        var backRow = p.side === 1 ? 7 : 0;
        if (r === backRow) val += 8;
      }

      if (r >= 2 && r <= 5 && c >= 2 && c <= 5) {
        val += 6;
      }

      if (p.link) {
        val += 18;
      }

      if (p.side === side) {
        score += val;
      } else {
        score -= val;
      }
    }

    var other = side === 1 ? 2 : 1;
    score += (state.teleports[side] - state.teleports[other]) * 22;
    return score;
  }

  function chooseMove(state, tier, onDone) {
    var Rules = getRules();
    var cfg = TIERS[tier] || TIERS.tactical;
    var cancelled = false;
    var timerId = null;

    var rootMoves = orderMoves(state, Rules.generateMoves(state, { teleports: true }), null);
    if (rootMoves.length === 0) {
      timerId = setTimeout(function () {
        if (!cancelled) onDone(null);
      }, 0);
      return function cancel() {
        cancelled = true;
        if (timerId !== null) clearTimeout(timerId);
      };
    }

    if (rootMoves.length === 1) {
      timerId = setTimeout(function () {
        if (!cancelled) onDone(rootMoves[0]);
      }, 0);
      return function cancel() {
        cancelled = true;
        if (timerId !== null) clearTimeout(timerId);
      };
    }

    var startTime = performance.now();
    var deadline = startTime + cfg.budgetMs;
    var nodes = 0;
    var bestMove = rootMoves[0];
    var bestScores = new Array(rootMoves.length).fill(0);
    var depth = 1;

    function checkBudget() {
      if (cancelled) throw TIMEOUT_ERR;
      nodes += 1;
      if ((nodes & 255) === 0 && performance.now() >= deadline) {
        throw TIMEOUT_ERR;
      }
    }

    function negamax(nodeState, remDepth, alpha, beta, ply, extUsed) {
      checkBudget();

      if (nodeState.quiet >= Rules.constants.DRAW_QUIET_PLIES) {
        return 0;
      }

      var allowTp = ply === 0;
      var moves = Rules.generateMoves(nodeState, { teleports: allowTp });

      if (moves.length === 0 && !allowTp && nodeState.teleports[nodeState.turn] > 0) {
        moves = Rules.generateMoves(nodeState, { teleports: true });
      }

      if (moves.length === 0) {
        return -LOSS_SCORE + ply;
      }

      var hasJumps = moves[0].type === 'jump';
      if (remDepth <= 0) {
        if (hasJumps && extUsed < cfg.captureExt) {
          remDepth = 1;
          extUsed += 1;
        } else {
          return evaluate(nodeState);
        }
      }

      var ordered = orderMoves(nodeState, moves, null);
      var bestVal = -INF;

      for (var i = 0; i < ordered.length; i++) {
        var child = Rules.applyMove(nodeState, ordered[i]);
        var val = -negamax(child, remDepth - 1, -beta, -alpha, ply + 1, extUsed);
        if (val > bestVal) bestVal = val;
        if (val > alpha) alpha = val;
        if (alpha >= beta) break;
      }

      return bestVal;
    }

    function finish() {
      if (cancelled) return;
      var chosen = bestMove;

      if (cfg.noise > 0 && bestScores.length === rootMoves.length) {
        var noisyBest = -INF;
        for (var i = 0; i < rootMoves.length; i++) {
          var jitter = (Math.random() * 2 - 1) * cfg.noise;
          var score = bestScores[i] + jitter;
          if (score > noisyBest) {
            noisyBest = score;
            chosen = rootMoves[i];
          }
        }
      }

      onDone(chosen);
    }

    function runDepth() {
      if (cancelled) return;
      if (depth > cfg.maxDepth || performance.now() >= deadline) {
        finish();
        return;
      }

      var ordered = orderMoves(state, rootMoves, bestMove);
      var alpha = -INF;
      var beta = INF;
      var depthBestMove = ordered[0];
      var depthBestVal = -INF;
      var depthScores = new Array(ordered.length);

      try {
        for (var i = 0; i < ordered.length; i++) {
          var move = ordered[i];
          var child = Rules.applyMove(state, move);
          var val = -negamax(child, depth - 1, -beta, -alpha, 1, 0);
          if (move.type === 'teleport' && cfg.teleportPenalty) {
            val -= cfg.teleportPenalty;
          }
          depthScores[i] = val;
          if (val > depthBestVal) {
            depthBestVal = val;
            depthBestMove = move;
          }
          if (val > alpha) alpha = val;
        }

        // Depth completed cleanly: commit bestMove and reorder rootMoves
        bestMove = depthBestMove;
        rootMoves = ordered;
        bestScores = depthScores;
        depth += 1;

        if (depth <= cfg.maxDepth && performance.now() < deadline) {
          timerId = setTimeout(runDepth, 0);
        } else {
          finish();
        }
      } catch (err) {
        if (err && err.isSearchTimeout) {
          finish();
        } else {
          throw err;
        }
      }
    }

    timerId = setTimeout(runDepth, 0);

    return function cancel() {
      cancelled = true;
      if (timerId !== null) clearTimeout(timerId);
    };
  }

  QC.AI = {
    TIERS: TIERS,
    chooseMove: chooseMove,
    evaluate: evaluate
  };
})();
