/**
 * Warp Chess — Time-Sliced 3-Tier Alpha-Beta AI
 * Exposed as window.WC.AI. Uses window.WC.Portals for warp-aware evaluation.
 */
(function () {
  'use strict';

  const WC = (window.WC = window.WC || {});
  const { Portals } = WC;

  const ORDER = ['novice', 'tactical', 'ace'];
  const TIERS = {
    novice: {
      id: 'novice',
      name: 'Novice',
      desc: 'Opportunistic moves · occasional portal blindspots',
      depth: 1,
      noise: 95,
      maxNodes: 900,
    },
    tactical: {
      id: 'tactical',
      name: 'Tactical',
      desc: '2-ply tactical lookahead · active portal routing',
      depth: 2,
      noise: 22,
      maxNodes: 3800,
    },
    ace: {
      id: 'ace',
      name: 'Ace',
      desc: '3-ply alpha-beta + telefrag & king-safety search',
      depth: 3,
      noise: 4,
      maxNodes: 11000,
    },
  };

  const FRAME_BUDGET_MS = 6;
  const MIN_THINK_TIME = 420;
  const MATE_SCORE = 100000;
  const PIECE_CP = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };

  // Piece-square tables (White perspective, r=0 is rank 8)
  const PST_PAWN = [
    [0,  0,  0,  0,  0,  0,  0,  0],
    [50, 50, 50, 50, 50, 50, 50, 50],
    [10, 10, 20, 30, 30, 20, 10, 10],
    [5,  5, 10, 25, 25, 10,  5,  5],
    [0,  0,  0, 22, 22,  0,  0,  0],
    [5, -5,-10,  0,  0,-10, -5,  5],
    [5, 10, 10,-20,-20, 10, 10,  5],
    [0,  0,  0,  0,  0,  0,  0,  0],
  ];

  const PST_KNIGHT = [
    [-50,-40,-30,-30,-30,-30,-40,-50],
    [-40,-20,  0,  0,  0,  0,-20,-40],
    [-30,  0, 10, 15, 15, 10,  0,-30],
    [-30,  5, 15, 20, 20, 15,  5,-30],
    [-30,  0, 15, 20, 20, 15,  0,-30],
    [-30,  5, 10, 15, 15, 10,  5,-30],
    [-40,-20,  0,  5,  5,  0,-20,-40],
    [-50,-40,-30,-30,-30,-30,-40,-50],
  ];

  const PST_BISHOP = [
    [-20,-10,-10,-10,-10,-10,-10,-20],
    [-10,  0,  0,  0,  0,  0,  0,-10],
    [-10,  0,  5, 10, 10,  5,  0,-10],
    [-10,  5,  5, 10, 10,  5,  5,-10],
    [-10,  0, 10, 10, 10, 10,  0,-10],
    [-10, 10, 10, 10, 10, 10, 10,-10],
    [-10,  5,  0,  0,  0,  0,  5,-10],
    [-20,-10,-10,-10,-10,-10,-10,-20],
  ];

  const PST_ROOK = [
    [0,  0,  0,  0,  0,  0,  0,  0],
    [5, 10, 10, 10, 10, 10, 10,  5],
    [-5,  0,  0,  0,  0,  0,  0, -5],
    [-5,  0,  0,  0,  0,  0,  0, -5],
    [-5,  0,  0,  0,  0,  0,  0, -5],
    [-5,  0,  0,  0,  0,  0,  0, -5],
    [-5,  0,  0,  0,  0,  0,  0, -5],
    [0,  0,  0,  5,  5,  0,  0,  0],
  ];

  const PST_QUEEN = [
    [-20,-10,-10, -5, -5,-10,-10,-20],
    [-10,  0,  0,  0,  0,  0,  0,-10],
    [-10,  0,  5,  5,  5,  5,  0,-10],
    [-5,   0,  5,  5,  5,  5,  0, -5],
    [0,    0,  5,  5,  5,  5,  0, -5],
    [-10,  5,  5,  5,  5,  5,  0,-10],
    [-10,  0,  5,  0,  0,  0,  0,-10],
    [-20,-10,-10, -5, -5,-10,-10,-20],
  ];

  const PST_KING = [
    [-30,-40,-40,-50,-50,-40,-40,-30],
    [-30,-40,-40,-50,-50,-40,-40,-30],
    [-30,-40,-40,-50,-50,-40,-40,-30],
    [-30,-40,-40,-50,-50,-40,-40,-30],
    [-20,-30,-30,-40,-40,-30,-30,-20],
    [-10,-20,-20,-20,-20,-20,-20,-10],
    [20,  20,  0,  0,  0,  0, 20, 20],
    [20,  30, 10,  0,  0, 10, 30, 20],
  ];

  const PSTS = {
    p: PST_PAWN,
    n: PST_KNIGHT,
    b: PST_BISHOP,
    r: PST_ROOK,
    q: PST_QUEEN,
    k: PST_KING,
  };

  /** Static board evaluation from `perspectiveColor`'s viewpoint. */
  function evaluate(fenOrParsed, portals, perspectiveColor, includePortalAwareness) {
    const parsed = typeof fenOrParsed === 'string' ? Portals.parseFen(fenOrParsed) : fenOrParsed;
    const board = parsed.board;
    let scoreW = 0;

    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const piece = board[r][f];
        if (!piece) continue;
        const tbl = PSTS[piece.type];
        const pstRow = piece.color === 'w' ? r : 7 - r;
        const val = PIECE_CP[piece.type] + (tbl ? tbl[pstRow][f] : 0);
        scoreW += piece.color === 'w' ? val : -val;
      }
    }

    // Portal awareness: penalize leaving high-value pieces exposed on a portal if enemy controls entry
    if (includePortalAwareness !== false && portals && portals.A && portals.B) {
      const cA = Portals.squareToCoords(portals.A);
      const cB = Portals.squareToCoords(portals.B);
      if (cA && cB) {
        const pairs = [
          { exit: cA, entry: cB },
          { exit: cB, entry: cA },
        ];
        for (let i = 0; i < pairs.length; i++) {
          const { exit, entry } = pairs[i];
          const occ = board[exit.r][exit.f];
          if (occ && occ.type !== 'k') {
            const opp = occ.color === 'w' ? 'b' : 'w';
            if (Portals.isSquareAttacked(board, entry.r, entry.f, opp)) {
              const risk = Math.round(PIECE_CP[occ.type] * 0.42);
              scoreW += occ.color === 'w' ? -risk : risk;
            }
          }
          if (Portals.isSquareAttacked(board, entry.r, entry.f, 'w')) scoreW += 14;
          if (Portals.isSquareAttacked(board, entry.r, entry.f, 'b')) scoreW -= 14;
        }
      }
    }

    return perspectiveColor === 'w' ? scoreW : -scoreW;
  }

  function movePriority(m) {
    let score = 0;
    if (m.willTelefrag && m.capturedTelefrag) {
      score += 400 + PIECE_CP[m.capturedTelefrag.type];
    }
    if (m.capturedDirect) {
      score += 300 + PIECE_CP[m.capturedDirect.type] - Math.floor(PIECE_CP[m.piece] / 10);
    }
    if (m.promotion) score += 800;
    if (m.isCheck) score += 160;
    if (m.willWarp) score += 45;
    if (m.isCastling) score += 60;
    return score;
  }

  function orderMoves(moves) {
    moves.sort((a, b) => movePriority(b) - movePriority(a));
    return moves;
  }

  function negamax(parsed, portals, depth, ply, alpha, beta, state) {
    state.nodes++;

    if (depth <= 0 || state.nodes >= state.maxNodes) {
      return evaluate(parsed, portals, parsed.turn, state.portalAware);
    }

    const moves = Portals.getLegalMoves(parsed, portals);
    if (moves.length === 0) {
      if (Portals.isKingInCheck(parsed.board, parsed.turn)) {
        return -(MATE_SCORE - ply);
      }
      return 0; // stalemate
    }

    orderMoves(moves);

    let best = -Infinity;
    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      const val = -negamax(m.nextParsed, portals, depth - 1, ply + 1, -beta, -alpha, state);
      if (val > best) best = val;
      if (val > alpha) alpha = val;
      if (alpha >= beta) break;
      if (state.nodes >= state.maxNodes) break;
    }
    return best;
  }

  let activeJob = null;

  function cancel() {
    if (!activeJob) return;
    activeJob.cancelled = true;
    if (activeJob.rafId) cancelAnimationFrame(activeJob.rafId);
    if (activeJob.timeoutId) clearTimeout(activeJob.timeoutId);
    activeJob = null;
  }

  /**
   * Time-sliced root alpha-beta search so UI and portal animations never stutter.
   * Calls `onDone(selectedMove)` after >= minThinkMs.
   */
  function chooseMove(fen, portals, tierId, onDone, opts) {
    cancel();

    const tier = TIERS[tierId] || TIERS.tactical;
    const minDelay = (opts && typeof opts.minDelayMs === 'number') ? opts.minDelayMs : MIN_THINK_TIME;
    const startTime = performance.now();
    const parsed = Portals.parseFen(fen);
    const rootMoves = orderMoves(Portals.getLegalMoves(parsed, portals));

    const job = {
      cancelled: false,
      rafId: 0,
      timeoutId: 0,
      idx: 0,
      scored: [],
      alpha: -Infinity,
      nodes: 0,
    };
    activeJob = job;

    function finish(chosen) {
      if (job.cancelled) return;
      const elapsed = performance.now() - startTime;
      const wait = Math.max(0, minDelay - elapsed);
      if (wait > 8) {
        job.timeoutId = setTimeout(() => {
          if (job.cancelled) return;
          activeJob = null;
          onDone(chosen);
        }, wait);
      } else {
        activeJob = null;
        onDone(chosen);
      }
    }

    if (rootMoves.length === 0) {
      finish(null);
      return;
    }
    if (rootMoves.length === 1) {
      finish(rootMoves[0]);
      return;
    }

    const searchState = {
      nodes: 0,
      maxNodes: tier.maxNodes,
      portalAware: tier.id !== 'novice',
    };

    function pickFinal() {
      let bestScore = -Infinity;
      let bestMove = job.scored[0].move;
      for (let i = 0; i < job.scored.length; i++) {
        const entry = job.scored[i];
        // Never apply positive jitter to fail-low branches below the search window
        const inWindow = tier.noise >= 20 || entry.score >= job.alpha - tier.noise * 2;
        const jitter = inWindow ? (Math.random() - 0.5) * 2 * tier.noise : 0;
        const s = entry.score + jitter;
        if (s > bestScore) {
          bestScore = s;
          bestMove = entry.move;
        }
      }
      return bestMove;
    }

    function step() {
      if (job.cancelled) return;
      const sliceStart = performance.now();

      while (job.idx < rootMoves.length) {
        const m = rootMoves[job.idx++];
        let score;
        if (tier.depth <= 1) {
          score = evaluate(m.nextParsed, portals, parsed.turn, false);
          if (m.isCheck) score += 28;
          if (Portals.getLegalMoves(m.nextParsed, portals).length === 0) {
            score = Portals.isKingInCheck(m.nextParsed.board, m.nextParsed.turn) ? MATE_SCORE : 0;
          }
        } else {
          const boundAlpha = tier.noise >= 20 ? -Infinity : (job.alpha - tier.noise * 3);
          score = -negamax(
            m.nextParsed,
            portals,
            tier.depth - 1,
            1,
            -Infinity,
            -boundAlpha,
            searchState
          );
        }

        job.scored.push({ move: m, score });
        if (score > job.alpha) job.alpha = score;

        // Instant forced mate-in-1 short-circuit
        if (score >= MATE_SCORE - 1) {
          finish(m);
          return;
        }

        if (performance.now() - sliceStart >= FRAME_BUDGET_MS) {
          break;
        }
      }

      if (job.idx < rootMoves.length && searchState.nodes < searchState.maxNodes) {
        job.rafId = requestAnimationFrame(step);
      } else {
        finish(pickFinal());
      }
    }

    job.rafId = requestAnimationFrame(step);
  }

  WC.AI = {
    ORDER,
    TIERS,
    evaluate,
    chooseMove,
    cancel,
  };
})();
