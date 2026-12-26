/**
 * Hex Conquest — 3-Tier Territorial Strategy AI
 * Tiers: 'scout' (easy), 'tactician' (balanced), 'overlord' (deep search).
 * Exposed as window.HexAI (and CommonJS for Node tests).
 */
(function (root) {
  'use strict';

  const HexMaps = (typeof module !== 'undefined' && module.exports && !root.HexMaps)
    ? require('./maps.js')
    : root.HexMaps;
  const HexRules = (typeof module !== 'undefined' && module.exports && !root.HexRules)
    ? require('./rules.js')
    : root.HexRules;

  const TIERS = {
    scout: { id: 'scout', label: 'Scout AI', depth: 1, timeBudgetMs: 60 },
    tactician: { id: 'tactician', label: 'Tactician AI', depth: 2, timeBudgetMs: 120 },
    overlord: { id: 'overlord', label: 'Overlord AI', depth: 3, timeBudgetMs: 200 }
  };

  function getTier(tierId) {
    return TIERS[tierId] || TIERS.tactician;
  }

  function evaluate(state, aiPlayer) {
    const opp = HexRules.otherPlayer(aiPlayer);

    if (state.winner === aiPlayer) return 100000 - state.turnCount * 5;
    if (state.winner === opp) return -100000 + state.turnCount * 5;
    if (state.winner === -1) return 0;

    const metrics = HexRules.getMetrics(state);
    const cells = state.cells;
    const neighborsMap = state.neighborsMap;

    // 1. Weighted territory advantage
    let score = (metrics.scores[aiPlayer] - metrics.scores[opp]) * 18;

    // 2. Relay control & shield resilience
    const totalRelays = metrics.totalRelays;
    score += (metrics.relays[aiPlayer] - metrics.relays[opp]) * 26;
    score += (metrics.shieldedRelays[aiPlayer] - metrics.shieldedRelays[opp]) * 10;

    // 3. Imminent Relay Lock pressure
    if (totalRelays > 0) {
      if (state.relayLockHolder === aiPlayer) {
        score += 145;
      } else if (state.relayLockHolder === opp) {
        score -= 185;
      } else {
        if (metrics.relays[aiPlayer] === totalRelays - 1) score += 32;
        if (metrics.relays[opp] === totalRelays - 1) score -= 36;
      }
    }

    // 4. Cohesion, frontline exposure, encirclement threat, & relay proximity
    let aiMobility = 0;
    let oppMobility = 0;
    const aiFrontier = new Set();
    const oppFrontier = new Set();

    for (let i = 0; i < state.playableKeys.length; i++) {
      const k = state.playableKeys[i];
      const c = cells[k];
      const owner = c.owner;

      if (owner === 0) {
        // Proximity bonus to unowned relays
        if (c.isRelay) {
          const nList = neighborsMap[k];
          let nearAi = 0;
          let nearOpp = 0;
          for (let j = 0; j < nList.length; j++) {
            const no = cells[nList[j]].owner;
            if (no === aiPlayer) nearAi++;
            else if (no === opp) nearOpp++;
          }
          score += (nearAi - nearOpp) * 4.5;
        }
        continue;
      }

      const nList = neighborsMap[k];
      let friendly = 0;
      let enemy = 0;
      for (let j = 0; j < nList.length; j++) {
        const nk = nList[j];
        const no = cells[nk].owner;
        if (no === owner) friendly++;
        else if (no === 0) {
          if (owner === aiPlayer) aiFrontier.add(nk);
          else oppFrontier.add(nk);
        } else {
          enemy++;
        }
      }

      if (owner === aiPlayer) {
        if (friendly >= 2) score += 3.5;
        if (enemy === 0 && friendly === 0) score -= 5;
        if (enemy >= 2 && !c.shielded) score -= enemy * 4.5;
        else if (enemy === 1 && friendly === 0) score -= 4;
      } else {
        if (friendly >= 2) score -= 3.5;
        if (enemy === 0 && friendly === 0) score += 5;
        if (enemy >= 2 && !c.shielded) score += enemy * 4.5;
        else if (enemy === 1 && friendly === 0) score += 4;
      }
    }

    aiMobility = aiFrontier.size;
    oppMobility = oppFrontier.size;
    score += (aiMobility - oppMobility) * 1.4;

    // 5. Center control gently rewards contesting Nexus
    for (let i = 0; i < state.relayKeys.length; i++) {
      const rk = state.relayKeys[i];
      const rc = cells[rk];
      if (rc.owner === 0) {
        // Bonus for having friendly pieces within leap range of empty relays
        const nList = neighborsMap[rk];
        for (let j = 0; j < nList.length; j++) {
          const no = cells[nList[j]].owner;
          if (no === aiPlayer) score += 3;
          else if (no === opp) score -= 3;
        }
      }
    }

    return score;
  }

  function orderAndPruneMoves(state, maxMoves) {
    const player = state.currentPlayer;
    const moves = HexRules.getLegalMoves(state, player);
    if (moves.length === 0) return [];

    const cells = state.cells;
    const relayCoords = state.relayKeys.map((k) => cells[k]);
    const scored = new Array(moves.length);

    for (let i = 0; i < moves.length; i++) {
      const move = moves[i];
      const { nextState, trace } = HexRules.applyMove(state, move);

      let priority = 0;
      if (nextState.winner === player) priority += 50000;
      if (trace.relayLockTriggered) priority += 260;
      if (trace.relayLockBroken) priority += 280;
      if (trace.claimedRelayOnLanding) priority += 90;
      if (trace.capturedRelay) priority += 110;
      priority += trace.totalCaptures * 42;
      priority += trace.totalShieldBreaks * 30;
      priority += move.type === 'expand' ? 14 : 0;

      // Gently prefer moves close to relays
      const dest = cells[move.to];
      let minRelayDist = 99;
      for (let r = 0; r < relayCoords.length; r++) {
        const d = HexMaps.hexDist(dest, relayCoords[r]);
        if (d < minRelayDist) minRelayDist = d;
      }
      if (minRelayDist < 99) priority += Math.max(0, 4 - minRelayDist) * 3;

      scored[i] = { move, nextState, trace, priority };
    }

    scored.sort((a, b) => b.priority - a.priority);

    if (maxMoves && scored.length > maxMoves) {
      // Keep all capturing / relay / winning moves plus best positional candidates
      const kept = [];
      for (let i = 0; i < scored.length; i++) {
        const entry = scored[i];
        const mustKeep = entry.trace.totalCaptures > 0
          || entry.trace.totalShieldBreaks > 0
          || entry.trace.claimedRelayOnLanding
          || entry.trace.relayLockBroken
          || entry.nextState.winner === player;
        if (mustKeep || kept.length < maxMoves) {
          kept.push(entry);
        }
        if (kept.length >= maxMoves + 6) break;
      }
      return kept;
    }

    return scored;
  }

  function alphaBeta(state, depth, alpha, beta, aiPlayer, deadline) {
    if (depth === 0 || state.winner !== 0 || Date.now() >= deadline) {
      return evaluate(state, aiPlayer);
    }

    const maximizing = state.currentPlayer === aiPlayer;
    const cap = depth >= 2 ? 12 : 10;
    const candidates = orderAndPruneMoves(state, cap);
    if (candidates.length === 0) {
      return evaluate(state, aiPlayer);
    }

    if (maximizing) {
      let best = -Infinity;
      for (let i = 0; i < candidates.length; i++) {
        const val = alphaBeta(candidates[i].nextState, depth - 1, alpha, beta, aiPlayer, deadline);
        if (val > best) best = val;
        if (best > alpha) alpha = best;
        if (beta <= alpha || Date.now() >= deadline) break;
      }
      return best;
    }

    let best = Infinity;
    for (let i = 0; i < candidates.length; i++) {
      const val = alphaBeta(candidates[i].nextState, depth - 1, alpha, beta, aiPlayer, deadline);
      if (val < best) best = val;
      if (best < beta) beta = best;
      if (beta <= alpha || Date.now() >= deadline) break;
    }
    return best;
  }

  function chooseMove(state, tierId) {
    const tier = getTier(tierId);
    const aiPlayer = state.currentPlayer;
    const startTime = Date.now();
    const deadline = startTime + tier.timeBudgetMs;

    if (tier.id === 'scout') {
      const candidates = orderAndPruneMoves(state, 18);
      if (candidates.length === 0) return null;

      // Always take immediate victory
      for (let i = 0; i < candidates.length; i++) {
        if (candidates[i].nextState.winner === aiPlayer) return candidates[i].move;
      }

      const evaluated = candidates.map((entry) => ({
        move: entry.move,
        score: evaluate(entry.nextState, aiPlayer) + (Math.random() - 0.5) * 14
      }));
      evaluated.sort((a, b) => b.score - a.score);

      const poolSize = Math.min(4, evaluated.length);
      const weights = [0.42, 0.28, 0.18, 0.12];
      const roll = Math.random();
      let acc = 0;
      for (let i = 0; i < poolSize; i++) {
        acc += weights[i] || 0.1;
        if (roll <= acc) return evaluated[i].move;
      }
      return evaluated[0].move;
    }

    if (tier.id === 'tactician') {
      const candidates = orderAndPruneMoves(state, 18);
      if (candidates.length === 0) return null;

      for (let i = 0; i < candidates.length; i++) {
        if (candidates[i].nextState.winner === aiPlayer) return candidates[i].move;
      }

      let bestScore = -Infinity;
      let bestMove = candidates[0].move;
      let alpha = -Infinity;
      const beta = Infinity;

      for (let i = 0; i < candidates.length; i++) {
        const entry = candidates[i];
        const score = alphaBeta(entry.nextState, 1, alpha, beta, aiPlayer, deadline)
          + (Math.random() - 0.5) * 2.5;
        if (score > bestScore) {
          bestScore = score;
          bestMove = entry.move;
        }
        if (score > alpha) alpha = score;
        if (Date.now() >= deadline) break;
      }
      return bestMove;
    }

    // Overlord: Iterative deepening (depth 2 guaranteed, depth 3 on top moves inside budget)
    const rootCandidates = orderAndPruneMoves(state, 20);
    if (rootCandidates.length === 0) return null;

    for (let i = 0; i < rootCandidates.length; i++) {
      if (rootCandidates[i].nextState.winner === aiPlayer) return rootCandidates[i].move;
    }

    // Depth 2 pass
    const d2Results = [];
    for (let i = 0; i < rootCandidates.length; i++) {
      const entry = rootCandidates[i];
      const val = alphaBeta(entry.nextState, 1, -Infinity, Infinity, aiPlayer, deadline);
      d2Results.push({ entry, score: val });
      if (Date.now() >= deadline && i >= 6) break;
    }
    d2Results.sort((a, b) => b.score - a.score);

    let bestMove = d2Results[0].entry.move;
    let bestScore = d2Results[0].score;

    // Depth 3 refinement on top candidates if time remains
    const refineCount = Math.min(8, d2Results.length);
    let alpha = -Infinity;
    for (let i = 0; i < refineCount; i++) {
      if (Date.now() >= deadline - 12) break;
      const item = d2Results[i];
      const val = alphaBeta(item.entry.nextState, 2, alpha, Infinity, aiPlayer, deadline);
      if (Date.now() >= deadline && i > 0) break;
      if (val > bestScore || i === 0) {
        bestScore = val;
        bestMove = item.entry.move;
      }
      if (val > alpha) alpha = val;
    }

    return bestMove;
  }

  const HexAI = {
    TIERS,
    getTier,
    evaluate,
    chooseMove
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = HexAI;
  }
  if (root) {
    root.HexAI = HexAI;
  }
})(typeof window !== 'undefined' ? window : globalThis);
