/**
 * Warp Chess — Deterministic Portal Rules, Move Simulator & Seeded Puzzles
 * Exposed as window.WC.Portals. DOM-free and safe for AI rollout search.
 */
(function () {
  'use strict';

  const WC = (window.WC = window.WC || {});

  const FILES = 'abcdefgh';
  const PIECE_VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  const PIECE_SYMBOLS = {
    P: '♙', N: '♘', B: '♗', R: '♖', Q: '♕', K: '♔',
    p: '♟', n: '♞', b: '♝', r: '♜', q: '♛', k: '♚',
  };
  const PIECE_NAMES = {
    p: 'Pawn', n: 'Knight', b: 'Bishop', r: 'Rook', q: 'Queen', k: 'King',
  };

  const KNIGHT_DIRS = [
    [-2, -1], [-2, 1], [-1, -2], [-1, 2],
    [1, -2], [1, 2], [2, -1], [2, 1],
  ];
  const BISHOP_DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  const ROOK_DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const KING_DIRS = [
    [-1, -1], [-1, 0], [-1, 1],
    [0, -1],           [0, 1],
    [1, -1],  [1, 0],  [1, 1],
  ];

  /** Deterministic 32-bit PRNG (matches Gravity Wars benchmark). */
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function squareToCoords(sq) {
    if (!sq || sq.length !== 2) return null;
    const f = FILES.indexOf(sq[0]);
    const rank = parseInt(sq[1], 10);
    if (f < 0 || rank < 1 || rank > 8) return null;
    return { f, r: 8 - rank };
  }

  function coordsToSquare(f, r) {
    if (f < 0 || f > 7 || r < 0 || r > 7) return null;
    return FILES[f] + (8 - r);
  }

  /** Pick two well-separated portal squares on ranks 3-6. */
  function generatePortals(seed) {
    const rng = mulberry32(seed != null ? seed : Math.floor(Math.random() * 1e9));
    const candidates = [];
    for (let r = 2; r <= 5; r++) {
      for (let f = 0; f < 8; f++) {
        candidates.push({ f, r, sq: coordsToSquare(f, r) });
      }
    }
    const idxA = Math.floor(rng() * candidates.length);
    const sqA = candidates[idxA];
    const far = candidates.filter((c) => {
      const dist = Math.abs(c.f - sqA.f) + Math.abs(c.r - sqA.r);
      return c.sq !== sqA.sq && dist >= 4;
    });
    const pool = far.length ? far : candidates.filter((c) => c.sq !== sqA.sq);
    const sqB = pool[Math.floor(rng() * pool.length)];
    return { A: sqA.sq, B: sqB.sq };
  }

  function cloneBoard(board) {
    const out = new Array(8);
    for (let r = 0; r < 8; r++) {
      const row = new Array(8);
      for (let f = 0; f < 8; f++) {
        const cell = board[r][f];
        row[f] = cell ? { type: cell.type, color: cell.color } : null;
      }
      out[r] = row;
    }
    return out;
  }

  function parseFen(fen) {
    const parts = fen.trim().split(/\s+/);
    const rows = parts[0].split('/');
    const board = Array.from({ length: 8 }, () => new Array(8).fill(null));
    for (let r = 0; r < 8; r++) {
      let f = 0;
      const line = rows[r] || '';
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch >= '1' && ch <= '8') {
          f += parseInt(ch, 10);
        } else {
          const isWhite = ch === ch.toUpperCase();
          board[r][f] = {
            type: ch.toLowerCase(),
            color: isWhite ? 'w' : 'b',
          };
          f++;
        }
      }
    }
    return {
      board,
      turn: parts[1] === 'b' ? 'b' : 'w',
      castling: parts[2] || '-',
      ep: parts[3] || '-',
      halfmove: parseInt(parts[4] || '0', 10) || 0,
      fullmove: parseInt(parts[5] || '1', 10) || 1,
    };
  }

  function sanitizeCastling(board, castling) {
    if (!castling || castling === '-') return '-';
    let out = '';
    const wk = board[7][4];
    const bk = board[0][4];
    if (castling.includes('K') && wk && wk.type === 'k' && wk.color === 'w' &&
        board[7][7] && board[7][7].type === 'r' && board[7][7].color === 'w') {
      out += 'K';
    }
    if (castling.includes('Q') && wk && wk.type === 'k' && wk.color === 'w' &&
        board[7][0] && board[7][0].type === 'r' && board[7][0].color === 'w') {
      out += 'Q';
    }
    if (castling.includes('k') && bk && bk.type === 'k' && bk.color === 'b' &&
        board[0][7] && board[0][7].type === 'r' && board[0][7].color === 'b') {
      out += 'k';
    }
    if (castling.includes('q') && bk && bk.type === 'k' && bk.color === 'b' &&
        board[0][0] && board[0][0].type === 'r' && board[0][0].color === 'b') {
      out += 'q';
    }
    return out || '-';
  }

  function serializePlacement(board) {
    const rows = [];
    for (let r = 0; r < 8; r++) {
      let empty = 0;
      let str = '';
      for (let f = 0; f < 8; f++) {
        const cell = board[r][f];
        if (!cell) {
          empty++;
        } else {
          if (empty > 0) {
            str += empty;
            empty = 0;
          }
          str += cell.color === 'w' ? cell.type.toUpperCase() : cell.type;
        }
      }
      if (empty > 0) str += empty;
      rows.push(str);
    }
    return rows.join('/');
  }

  function serializeFen(parsed) {
    const placement = serializePlacement(parsed.board);
    const castling = sanitizeCastling(parsed.board, parsed.castling);
    return [
      placement,
      parsed.turn,
      castling,
      parsed.ep || '-',
      parsed.halfmove || 0,
      parsed.fullmove || 1,
    ].join(' ');
  }

  function findKing(board, color) {
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const p = board[r][f];
        if (p && p.type === 'k' && p.color === color) return { r, f };
      }
    }
    return null;
  }

  function isSquareAttacked(board, targetR, targetF, byColor) {
    // Pawns: white pawns attack upward (from targetR + 1), black pawns attack downward (from targetR - 1)
    const pawnR = byColor === 'w' ? targetR + 1 : targetR - 1;
    if (pawnR >= 0 && pawnR < 8) {
      for (const df of [-1, 1]) {
        const pf = targetF + df;
        if (pf >= 0 && pf < 8) {
          const p = board[pawnR][pf];
          if (p && p.color === byColor && p.type === 'p') return true;
        }
      }
    }

    // Knights
    for (let i = 0; i < KNIGHT_DIRS.length; i++) {
      const nr = targetR + KNIGHT_DIRS[i][0];
      const nf = targetF + KNIGHT_DIRS[i][1];
      if (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
        const p = board[nr][nf];
        if (p && p.color === byColor && p.type === 'n') return true;
      }
    }

    // King
    for (let i = 0; i < KING_DIRS.length; i++) {
      const kr = targetR + KING_DIRS[i][0];
      const kf = targetF + KING_DIRS[i][1];
      if (kr >= 0 && kr < 8 && kf >= 0 && kf < 8) {
        const p = board[kr][kf];
        if (p && p.color === byColor && p.type === 'k') return true;
      }
    }

    // Diagonal rays (bishop / queen)
    for (let i = 0; i < BISHOP_DIRS.length; i++) {
      const dr = BISHOP_DIRS[i][0];
      const df = BISHOP_DIRS[i][1];
      let r = targetR + dr;
      let f = targetF + df;
      while (r >= 0 && r < 8 && f >= 0 && f < 8) {
        const p = board[r][f];
        if (p) {
          if (p.color === byColor && (p.type === 'b' || p.type === 'q')) return true;
          break;
        }
        r += dr;
        f += df;
      }
    }

    // Orthogonal rays (rook / queen)
    for (let i = 0; i < ROOK_DIRS.length; i++) {
      const dr = ROOK_DIRS[i][0];
      const df = ROOK_DIRS[i][1];
      let r = targetR + dr;
      let f = targetF + df;
      while (r >= 0 && r < 8 && f >= 0 && f < 8) {
        const p = board[r][f];
        if (p) {
          if (p.color === byColor && (p.type === 'r' || p.type === 'q')) return true;
          break;
        }
        r += dr;
        f += df;
      }
    }

    return false;
  }

  function isKingInCheck(board, color) {
    const k = findKing(board, color);
    if (!k) return true;
    const opp = color === 'w' ? 'b' : 'w';
    return isSquareAttacked(board, k.r, k.f, opp);
  }

  function generatePseudoMoves(parsed) {
    const { board, turn, castling, ep } = parsed;
    const moves = [];
    const opp = turn === 'w' ? 'b' : 'w';

    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const piece = board[r][f];
        if (!piece || piece.color !== turn) continue;
        const from = coordsToSquare(f, r);

        if (piece.type === 'p') {
          const dir = turn === 'w' ? -1 : 1;
          const startRank = turn === 'w' ? 6 : 1;
          const promoRank = turn === 'w' ? 0 : 7;
          const nextR = r + dir;

          if (nextR >= 0 && nextR < 8 && !board[nextR][f]) {
            const to = coordsToSquare(f, nextR);
            if (nextR === promoRank) {
              for (const promo of ['q', 'r', 'b', 'n']) {
                moves.push({ from, to, promotion: promo });
              }
            } else {
              moves.push({ from, to });
              if (r === startRank) {
                const dblR = r + dir * 2;
                if (!board[dblR][f]) {
                  moves.push({ from, to: coordsToSquare(f, dblR) });
                }
              }
            }
          }

          for (const df of [-1, 1]) {
            const cf = f + df;
            if (cf < 0 || cf > 7 || nextR < 0 || nextR > 7) continue;
            const to = coordsToSquare(cf, nextR);
            const target = board[nextR][cf];
            const isEp = ep !== '-' && to === ep;
            if ((target && target.color === opp) || isEp) {
              if (nextR === promoRank) {
                for (const promo of ['q', 'r', 'b', 'n']) {
                  moves.push({ from, to, promotion: promo });
                }
              } else {
                moves.push({ from, to });
              }
            }
          }
        } else if (piece.type === 'n') {
          for (let i = 0; i < KNIGHT_DIRS.length; i++) {
            const nr = r + KNIGHT_DIRS[i][0];
            const nf = f + KNIGHT_DIRS[i][1];
            if (nr < 0 || nr > 7 || nf < 0 || nf > 7) continue;
            const target = board[nr][nf];
            if (!target || target.color !== turn) {
              moves.push({ from, to: coordsToSquare(nf, nr) });
            }
          }
        } else if (piece.type === 'b' || piece.type === 'r' || piece.type === 'q') {
          const dirs = piece.type === 'b' ? BISHOP_DIRS : piece.type === 'r' ? ROOK_DIRS : KING_DIRS;
          for (let i = 0; i < dirs.length; i++) {
            const dr = dirs[i][0];
            const df = dirs[i][1];
            let nr = r + dr;
            let nf = f + df;
            while (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
              const target = board[nr][nf];
              if (!target) {
                moves.push({ from, to: coordsToSquare(nf, nr) });
              } else {
                if (target.color !== turn) {
                  moves.push({ from, to: coordsToSquare(nf, nr) });
                }
                break;
              }
              nr += dr;
              nf += df;
            }
          }
        } else if (piece.type === 'k') {
          for (let i = 0; i < KING_DIRS.length; i++) {
            const nr = r + KING_DIRS[i][0];
            const nf = f + KING_DIRS[i][1];
            if (nr < 0 || nr > 7 || nf < 0 || nf > 7) continue;
            const target = board[nr][nf];
            if (!target || target.color !== turn) {
              moves.push({ from, to: coordsToSquare(nf, nr) });
            }
          }

          // Castling
          const homeR = turn === 'w' ? 7 : 0;
          if (r === homeR && f === 4 && !isSquareAttacked(board, homeR, 4, opp)) {
            const kFlag = turn === 'w' ? 'K' : 'k';
            const qFlag = turn === 'w' ? 'Q' : 'q';
            if (castling.includes(kFlag) &&
                !board[homeR][5] && !board[homeR][6] &&
                board[homeR][7] && board[homeR][7].type === 'r' && board[homeR][7].color === turn &&
                !isSquareAttacked(board, homeR, 5, opp) &&
                !isSquareAttacked(board, homeR, 6, opp)) {
              moves.push({ from, to: coordsToSquare(6, homeR), castling: 'k' });
            }
            if (castling.includes(qFlag) &&
                !board[homeR][3] && !board[homeR][2] && !board[homeR][1] &&
                board[homeR][0] && board[homeR][0].type === 'r' && board[homeR][0].color === turn &&
                !isSquareAttacked(board, homeR, 3, opp) &&
                !isSquareAttacked(board, homeR, 2, opp)) {
              moves.push({ from, to: coordsToSquare(2, homeR), castling: 'q' });
            }
          }
        }
      }
    }

    return moves;
  }

  /**
   * Simulate a move synchronously including portal resolution, telefrags,
   * warp shields, castling updates, and post-warp King safety.
   */
  function simulateMove(fenOrParsed, portals, moveSpec) {
    const parsed = typeof fenOrParsed === 'string' ? parseFen(fenOrParsed) : fenOrParsed;
    const fromC = squareToCoords(moveSpec.from);
    const toC = squareToCoords(moveSpec.to);
    if (!fromC || !toC) return { valid: false };

    const moving = parsed.board[fromC.r][fromC.f];
    if (!moving || moving.color !== parsed.turn) return { valid: false };

    const us = parsed.turn;
    const opp = us === 'w' ? 'b' : 'w';
    const board = cloneBoard(parsed.board);

    let capturedDirect = board[toC.r][toC.f];
    // Never allow direct king capture (should be impossible in legal chess, extra guard)
    if (capturedDirect && capturedDirect.type === 'k') return { valid: false };

    let isEnPassant = false;
    let isCastling = null;

    // En passant capture
    if (moving.type === 'p' && parsed.ep !== '-' && moveSpec.to === parsed.ep && !capturedDirect) {
      isEnPassant = true;
      capturedDirect = board[fromC.r][toC.f];
      board[fromC.r][toC.f] = null;
    }

    // Castling rook relocation
    if (moving.type === 'k' && Math.abs(toC.f - fromC.f) === 2) {
      if (toC.f === 6) {
        isCastling = 'k';
        board[fromC.r][5] = board[fromC.r][7];
        board[fromC.r][7] = null;
      } else if (toC.f === 2) {
        isCastling = 'q';
        board[fromC.r][3] = board[fromC.r][0];
        board[fromC.r][0] = null;
      }
    }

    // Move piece (handle promotion before warp if applicable)
    board[fromC.r][fromC.f] = null;
    const promoRank = us === 'w' ? 0 : 7;
    const isPromotion = moving.type === 'p' && toC.r === promoRank;
    const placedPiece = {
      type: isPromotion ? (moveSpec.promotion || 'q') : moving.type,
      color: us,
    };
    board[toC.r][toC.f] = placedPiece;

    // Resolve warp portal
    let willWarp = false;
    let willFizzle = false;
    let originPortal = null;
    let exitSquare = moveSpec.to;
    let capturedTelefrag = null;

    if (portals && (moveSpec.to === portals.A || moveSpec.to === portals.B)) {
      originPortal = moveSpec.to;
      const targetPortal = moveSpec.to === portals.A ? portals.B : portals.A;
      const targetC = squareToCoords(targetPortal);
      if (targetC) {
        const occupant = board[targetC.r][targetC.f];
        if (occupant && (occupant.color === us || occupant.type === 'k')) {
          // Warp Shield / Fizzle: friendly piece or King occupies exit portal
          willFizzle = true;
          exitSquare = moveSpec.to;
        } else {
          // Warp succeeds (either empty or enemy non-King telefrag)
          willWarp = true;
          exitSquare = targetPortal;
          if (occupant) {
            capturedTelefrag = { type: occupant.type, color: occupant.color };
          }
          board[toC.r][toC.f] = null;
          board[targetC.r][targetC.f] = placedPiece;
        }
      }
    }

    // Post-warp King safety for moving side
    if (isKingInCheck(board, us)) {
      return { valid: false };
    }

    // Update castling flags
    let nextCastling = parsed.castling;
    if (nextCastling && nextCastling !== '-') {
      if (moving.type === 'k') {
        nextCastling = us === 'w'
          ? nextCastling.replace(/[KQ]/g, '')
          : nextCastling.replace(/[kq]/g, '');
      }
      if (moveSpec.from === 'h1' || moveSpec.to === 'h1' || exitSquare === 'h1') nextCastling = nextCastling.replace('K', '');
      if (moveSpec.from === 'a1' || moveSpec.to === 'a1' || exitSquare === 'a1') nextCastling = nextCastling.replace('Q', '');
      if (moveSpec.from === 'h8' || moveSpec.to === 'h8' || exitSquare === 'h8') nextCastling = nextCastling.replace('k', '');
      if (moveSpec.from === 'a8' || moveSpec.to === 'a8' || exitSquare === 'a8') nextCastling = nextCastling.replace('q', '');
      nextCastling = sanitizeCastling(board, nextCastling);
    }

    // En passant square (cleared if pawn warped away)
    let nextEp = '-';
    if (moving.type === 'p' && Math.abs(toC.r - fromC.r) === 2 && !willWarp) {
      nextEp = coordsToSquare(fromC.f, (fromC.r + toC.r) / 2);
    }

    const didCapture = !!(capturedDirect || capturedTelefrag);
    const nextHalfmove = (moving.type === 'p' || didCapture) ? 0 : (parsed.halfmove + 1);
    const nextFullmove = us === 'b' ? parsed.fullmove + 1 : parsed.fullmove;

    const nextParsed = {
      board,
      turn: opp,
      castling: nextCastling,
      ep: nextEp,
      halfmove: nextHalfmove,
      fullmove: nextFullmove,
    };

    const postWarpFen = serializeFen(nextParsed);
    const isCheck = isKingInCheck(board, opp);

    return {
      valid: true,
      from: moveSpec.from,
      to: moveSpec.to,
      promotion: isPromotion ? placedPiece.type : null,
      piece: moving.type,
      color: us,
      capturedDirect: capturedDirect ? { type: capturedDirect.type, color: capturedDirect.color } : null,
      capturedTelefrag,
      isEnPassant,
      isCastling,
      willWarp,
      willFizzle,
      willTelefrag: !!capturedTelefrag,
      originPortal,
      exitSquare,
      isCheck,
      postWarpFen,
      nextParsed,
    };
  }

  function getLegalMoves(fenOrParsed, portals, squareFilter) {
    const parsed = typeof fenOrParsed === 'string' ? parseFen(fenOrParsed) : fenOrParsed;
    const pseudo = generatePseudoMoves(parsed);
    const legal = [];
    for (let i = 0; i < pseudo.length; i++) {
      const m = pseudo[i];
      if (squareFilter && m.from !== squareFilter) continue;
      const res = simulateMove(parsed, portals, m);
      if (res.valid) {
        legal.push(res);
      }
    }
    return legal;
  }

  function hasInsufficientMaterial(board) {
    const minors = [];
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const p = board[r][f];
        if (!p || p.type === 'k') continue;
        if (p.type === 'p' || p.type === 'r' || p.type === 'q') return false;
        minors.push({ type: p.type, color: p.color, sqColor: (r + f) % 2 });
      }
    }
    if (minors.length <= 1) return true;
    if (minors.length === 2 && minors[0].type === 'b' && minors[1].type === 'b' &&
        minors[0].color !== minors[1].color && minors[0].sqColor === minors[1].sqColor) {
      return true;
    }
    return false;
  }

  function positionKey(fen) {
    const parts = fen.trim().split(/\s+/);
    return parts.slice(0, 4).join(' ');
  }

  function analyzePosition(fen, portals, historyKeys) {
    const parsed = parseFen(fen);
    const legalMoves = getLegalMoves(parsed, portals);
    const inCheck = isKingInCheck(parsed.board, parsed.turn);
    const isCheckmate = legalMoves.length === 0 && inCheck;
    const isStalemate = legalMoves.length === 0 && !inCheck;
    const isFiftyMove = parsed.halfmove >= 100;
    const isInsufficient = hasInsufficientMaterial(parsed.board);

    let isRepetition = false;
    if (historyKeys && historyKeys.length) {
      const key = positionKey(fen);
      let count = 0;
      for (let i = 0; i < historyKeys.length; i++) {
        if (historyKeys[i] === key) count++;
      }
      if (count >= 3) isRepetition = true;
    }

    const isDraw = !isCheckmate && (isStalemate || isFiftyMove || isInsufficient || isRepetition);
    let drawReason = null;
    if (isStalemate) drawReason = 'Stalemate';
    else if (isRepetition) drawReason = 'Threefold Repetition';
    else if (isInsufficient) drawReason = 'Insufficient Material';
    else if (isFiftyMove) drawReason = '50-Move Rule';

    return {
      turn: parsed.turn,
      legalMoves,
      inCheck,
      isCheckmate,
      isStalemate,
      isDraw,
      drawReason,
      gameOver: isCheckmate || isDraw,
      parsed,
    };
  }

  /** Format algebraic notation with portal warp & telefrag markers. */
  function formatNotation(move, allLegalMoves, isCheckmate) {
    if (move.isCastling === 'k') {
      return 'O-O' + (isCheckmate ? '#' : move.isCheck ? '+' : '');
    }
    if (move.isCastling === 'q') {
      return 'O-O-O' + (isCheckmate ? '#' : move.isCheck ? '+' : '');
    }

    let str = '';
    if (move.piece === 'p') {
      if (move.capturedDirect) {
        str += move.from[0] + 'x' + move.to;
      } else {
        str += move.to;
      }
      if (move.promotion) str += '=' + move.promotion.toUpperCase();
    } else {
      str += move.piece.toUpperCase();
      // Disambiguate if another same-type piece can move to the same square
      if (allLegalMoves) {
        const peers = allLegalMoves.filter(
          (m) => m.piece === move.piece && m.to === move.to && m.from !== move.from
        );
        if (peers.length > 0) {
          const sameFile = peers.some((m) => m.from[0] === move.from[0]);
          const sameRank = peers.some((m) => m.from[1] === move.from[1]);
          if (!sameFile) str += move.from[0];
          else if (!sameRank) str += move.from[1];
          else str += move.from;
        }
      }
      if (move.capturedDirect) str += 'x';
      str += move.to;
    }

    if (move.willWarp) {
      str += move.willTelefrag ? '⇒×' : '⇒';
      str += move.exitSquare;
    } else if (move.willFizzle) {
      str += '⊘';
    }

    if (isCheckmate) str += '#';
    else if (move.isCheck) str += '+';
    return str;
  }

  const STANDARD_COUNTS = { p: 8, n: 2, b: 2, r: 2, q: 1, k: 1 };

  function countPieces(fen) {
    const parsed = typeof fen === 'string' ? parseFen(fen) : fen;
    const counts = {
      w: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
      b: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
    };
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const cell = parsed.board[r][f];
        if (cell) counts[cell.color][cell.type]++;
      }
    }
    return counts;
  }

  /** Compute captured pieces & material advantage relative to baseline FEN (or standard army). */
  function computeMaterial(fen, baselineFen) {
    const base = baselineFen ? countPieces(baselineFen) : { w: { ...STANDARD_COUNTS }, b: { ...STANDARD_COUNTS } };
    const curr = countPieces(fen);
    const order = ['q', 'r', 'b', 'n', 'p'];
    const capturedByWhite = [];
    const capturedByBlack = [];
    let whiteScore = 0;
    let blackScore = 0;

    for (const t of order) {
      whiteScore += curr.w[t] * PIECE_VALUES[t];
      blackScore += curr.b[t] * PIECE_VALUES[t];

      const lostBlack = Math.max(0, base.b[t] - curr.b[t]);
      for (let i = 0; i < lostBlack; i++) {
        capturedByWhite.push({ type: t, color: 'b', symbol: PIECE_SYMBOLS[t] });
      }
      const lostWhite = Math.max(0, base.w[t] - curr.w[t]);
      for (let i = 0; i < lostWhite; i++) {
        capturedByBlack.push({ type: t, color: 'w', symbol: PIECE_SYMBOLS[t.toUpperCase()] });
      }
    }

    return {
      capturedByWhite,
      capturedByBlack,
      whiteScore,
      blackScore,
      diff: whiteScore - blackScore,
    };
  }

  function starsForMoves(movesUsed, par) {
    if (movesUsed <= par) return 3;
    if (movesUsed <= par + 1) return 2;
    return 1;
  }

  /** Six curated seeded Warp Chess puzzles (Par 1-2). */
  const PUZZLES = [
    {
      id: 1,
      name: 'Blink Strike',
      subtitle: 'Mate in 1 · Portal Flank',
      hint: 'Enter the purple portal on b4 to emerge directly behind enemy lines on g6.',
      fen: 'r4rkr/ppp5/8/7P/8/B7/2P2PP1/1Q4K1 w - - 0 1',
      portals: { A: 'b4', B: 'g6' },
      par: 1,
      maxMoves: 2,
    },
    {
      id: 2,
      name: 'Telefrag Mate',
      subtitle: 'Mate in 1 · Smothered Warp',
      hint: 'Jump a knight into c3 to telefrag the defending knight on d6 for smothered mate.',
      fen: '3rkr2/pp1bnp1p/3n4/8/8/8/PPP2PPP/1N4K1 w - - 0 1',
      portals: { A: 'c3', B: 'd6' },
      par: 1,
      maxMoves: 2,
    },
    {
      id: 3,
      name: 'Corner Singularity',
      subtitle: 'Mate in 1 · Diagonal Warp',
      hint: 'Slide the bishop to e2 to bend a lethal diagonal ray onto the trapped king.',
      fen: 'kb6/p1p5/8/3P4/8/8/5PPP/R4BK1 w - - 0 1',
      portals: { A: 'e2', B: 'c6' },
      par: 1,
      maxMoves: 2,
    },
    {
      id: 4,
      name: 'Pin Breaker',
      subtitle: 'Mate in 1 · Escape Check',
      hint: 'Your king is in check! Warp your rook through c4 to telefrag the checking queen.',
      fen: '3rkr2/pp1p1p1p/8/4q3/8/8/PP3PPP/2R1K3 w - - 0 1',
      portals: { A: 'c4', B: 'e5' },
      par: 1,
      maxMoves: 2,
    },
    {
      id: 5,
      name: 'Deflection Warp',
      subtitle: 'Mate in 2 · Pin & Back Rank',
      hint: 'Warp your queen into f6 to telefrag the bishop and pin Black’s rook to the corner.',
      fen: '6rk/pp3p1p/5b2/4P3/8/8/PB3PPP/2RQ2K1 w - - 0 1',
      portals: { A: 'd4', B: 'f6' },
      par: 2,
      maxMoves: 3,
    },
    {
      id: 6,
      name: "Anastasia's Warp",
      subtitle: 'Mate in 2 · Knight & Rook',
      hint: 'Send a knight into d3 to check from e7, forcing the king into the corner before the rook strikes.',
      fen: '5rk1/pp3ppp/8/8/8/7R/PPB2PPP/2N3K1 w - - 0 1',
      portals: { A: 'd3', B: 'e7' },
      par: 2,
      maxMoves: 3,
    },
  ];

  WC.Portals = {
    FILES,
    PIECE_VALUES,
    PIECE_SYMBOLS,
    PIECE_NAMES,
    PUZZLES,
    mulberry32,
    squareToCoords,
    coordsToSquare,
    generatePortals,
    parseFen,
    serializeFen,
    isSquareAttacked,
    isKingInCheck,
    simulateMove,
    getLegalMoves,
    analyzePosition,
    formatNotation,
    computeMaterial,
    positionKey,
    starsForMoves,
  };
})();
