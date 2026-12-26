/**
 * Hex Conquest — Pure Deterministic Rules Engine
 * Zero DOM dependencies. Exposed as window.HexRules (and CommonJS for tests).
 */
(function (root) {
  'use strict';

  const HexMaps = (typeof module !== 'undefined' && module.exports && !root.HexMaps)
    ? require('./maps.js')
    : root.HexMaps;

  const P1 = 1;
  const P2 = 2;
  const DOMINANCE_THRESHOLD = 0.60;
  const DOMINANCE_MIN_TURN = 8;
  const RELAY_BONUS = 2;
  const MAX_CASCADE_WAVES = 10;

  function otherPlayer(p) {
    return p === P1 ? P2 : P1;
  }

  function createState(mapId) {
    const map = HexMaps.getMap(mapId);
    const voidSet = new Set(map.voids.map(([q, r]) => HexMaps.keyOf(q, r)));
    const relaySet = new Set(map.relays.map(([q, r]) => HexMaps.keyOf(q, r)));
    const p1Set = new Set(map.starts[1].map(([q, r]) => HexMaps.keyOf(q, r)));
    const p2Set = new Set(map.starts[2].map(([q, r]) => HexMaps.keyOf(q, r)));

    const cells = Object.create(null);
    const allKeys = [];
    const playableKeys = [];
    const relayKeys = [];
    const neighborsMap = Object.create(null);

    const coords = HexMaps.allCoordsInRadius(map.radius);
    for (let i = 0; i < coords.length; i++) {
      const { q, r } = coords[i];
      const key = HexMaps.keyOf(q, r);
      const isVoid = voidSet.has(key);
      const isRelay = !isVoid && relaySet.has(key);
      let owner = 0;
      if (!isVoid) {
        if (p1Set.has(key)) owner = P1;
        else if (p2Set.has(key)) owner = P2;
      }

      cells[key] = {
        q,
        r,
        key,
        isVoid,
        isRelay,
        owner,
        shielded: isRelay && owner !== 0
      };
      allKeys.push(key);
      if (!isVoid) {
        playableKeys.push(key);
        if (isRelay) relayKeys.push(key);
      }
    }

    // Precompute neighbor keys inside map bounds
    for (let i = 0; i < playableKeys.length; i++) {
      const key = playableKeys[i];
      const cell = cells[key];
      const nList = [];
      for (let d = 0; d < 6; d++) {
        const dir = HexMaps.HEX_DIRS[d];
        const nk = HexMaps.keyOf(cell.q + dir.q, cell.r + dir.r);
        if (cells[nk] && !cells[nk].isVoid) {
          nList.push(nk);
        }
      }
      neighborsMap[key] = nList;
    }

    return {
      mapId: map.id,
      radius: map.radius,
      cells,
      allKeys,
      playableKeys,
      relayKeys,
      neighborsMap,
      currentPlayer: P1,
      turnCount: 0,
      relayLockHolder: 0,
      winner: 0,
      winReason: null,
      lastMove: null,
      biggestChain: { 1: 0, 2: 0 }
    };
  }

  function cloneState(state) {
    const cells = Object.create(null);
    for (let i = 0; i < state.allKeys.length; i++) {
      const k = state.allKeys[i];
      const c = state.cells[k];
      cells[k] = {
        q: c.q,
        r: c.r,
        key: c.key,
        isVoid: c.isVoid,
        isRelay: c.isRelay,
        owner: c.owner,
        shielded: c.shielded
      };
    }

    return {
      mapId: state.mapId,
      radius: state.radius,
      cells,
      allKeys: state.allKeys,
      playableKeys: state.playableKeys,
      relayKeys: state.relayKeys,
      neighborsMap: state.neighborsMap,
      currentPlayer: state.currentPlayer,
      turnCount: state.turnCount,
      relayLockHolder: state.relayLockHolder,
      winner: state.winner,
      winReason: state.winReason,
      lastMove: state.lastMove,
      biggestChain: { 1: state.biggestChain[1], 2: state.biggestChain[2] }
    };
  }

  function getExpandTargets(state, player) {
    const out = [];
    const seen = new Set();
    const cells = state.cells;
    const neighborsMap = state.neighborsMap;

    for (let i = 0; i < state.playableKeys.length; i++) {
      const k = state.playableKeys[i];
      if (cells[k].owner !== player) continue;
      const nList = neighborsMap[k];
      for (let j = 0; j < nList.length; j++) {
        const nk = nList[j];
        if (!seen.has(nk) && cells[nk].owner === 0) {
          seen.add(nk);
          out.push(nk);
        }
      }
    }
    return out;
  }

  function getLeapTargets(state, fromKey) {
    const fromCell = state.cells[fromKey];
    if (!fromCell || fromCell.isVoid || fromCell.owner === 0) return [];
    const out = [];
    const cells = state.cells;
    for (let i = 0; i < state.playableKeys.length; i++) {
      const k = state.playableKeys[i];
      const c = cells[k];
      if (c.owner !== 0) continue;
      if (HexMaps.hexDist(fromCell, c) === 2) {
        out.push(k);
      }
    }
    return out;
  }

  function getLegalMoves(state, player) {
    const p = player || state.currentPlayer;
    if (state.winner !== 0) return [];
    const moves = [];
    const expandTargets = getExpandTargets(state, p);
    for (let i = 0; i < expandTargets.length; i++) {
      moves.push({ type: 'expand', to: expandTargets[i] });
    }
    const cells = state.cells;
    for (let i = 0; i < state.playableKeys.length; i++) {
      const from = state.playableKeys[i];
      if (cells[from].owner !== p) continue;
      const leaps = getLeapTargets(state, from);
      for (let j = 0; j < leaps.length; j++) {
        moves.push({ type: 'leap', from, to: leaps[j] });
      }
    }
    return moves;
  }

  function hasAnyLegalMove(state, player) {
    const cells = state.cells;
    const neighborsMap = state.neighborsMap;
    for (let i = 0; i < state.playableKeys.length; i++) {
      const from = state.playableKeys[i];
      if (cells[from].owner !== player) continue;
      const nList = neighborsMap[from];
      for (let j = 0; j < nList.length; j++) {
        if (cells[nList[j]].owner === 0) return true;
      }
      const fromCell = cells[from];
      for (let j = 0; j < state.playableKeys.length; j++) {
        const tk = state.playableKeys[j];
        const tc = cells[tk];
        if (tc.owner === 0 && HexMaps.hexDist(fromCell, tc) === 2) return true;
      }
    }
    return false;
  }

  function getMetrics(state) {
    const counts = { 1: 0, 2: 0 };
    const relays = { 1: 0, 2: 0 };
    const shieldedRelays = { 1: 0, 2: 0 };
    let emptyCount = 0;

    for (let i = 0; i < state.playableKeys.length; i++) {
      const c = state.cells[state.playableKeys[i]];
      if (c.owner === P1 || c.owner === P2) {
        counts[c.owner]++;
        if (c.isRelay) {
          relays[c.owner]++;
          if (c.shielded) shieldedRelays[c.owner]++;
        }
      } else {
        emptyCount++;
      }
    }

    const totalRelays = state.relayKeys.length;
    const maxScore = state.playableKeys.length + totalRelays * RELAY_BONUS;
    const scores = {
      1: counts[1] + relays[1] * RELAY_BONUS,
      2: counts[2] + relays[2] * RELAY_BONUS
    };
    const shares = {
      1: maxScore > 0 ? scores[1] / maxScore : 0,
      2: maxScore > 0 ? scores[2] / maxScore : 0
    };

    return {
      counts,
      relays,
      shieldedRelays,
      totalRelays,
      scores,
      shares,
      maxScore,
      emptyCount,
      playableCount: state.playableKeys.length
    };
  }

  function getRelayLockOwner(state) {
    if (state.relayKeys.length === 0) return 0;
    const firstOwner = state.cells[state.relayKeys[0]].owner;
    if (firstOwner !== P1 && firstOwner !== P2) return 0;
    for (let i = 1; i < state.relayKeys.length; i++) {
      if (state.cells[state.relayKeys[i]].owner !== firstOwner) return 0;
    }
    return firstOwner;
  }

  function isValidMove(state, move, player) {
    if (!move || state.winner !== 0) return false;
    const p = player || state.currentPlayer;
    const toCell = state.cells[move.to];
    if (!toCell || toCell.isVoid || toCell.owner !== 0) return false;

    if (move.type === 'expand') {
      const nList = state.neighborsMap[move.to];
      for (let i = 0; i < nList.length; i++) {
        if (state.cells[nList[i]].owner === p) return true;
      }
      return false;
    }

    if (move.type === 'leap') {
      const fromCell = state.cells[move.from];
      if (!fromCell || fromCell.isVoid || fromCell.owner !== p) return false;
      return HexMaps.hexDist(fromCell, toCell) === 2;
    }

    return false;
  }

  function applyMove(state, move) {
    const player = state.currentPlayer;
    const enemy = otherPlayer(player);
    const nextState = cloneState(state);
    const cells = nextState.cells;
    const neighborsMap = nextState.neighborsMap;

    const dest = cells[move.to];
    if (move.type === 'leap') {
      const src = cells[move.from];
      src.owner = 0;
      src.shielded = false;
    }
    dest.owner = player;
    dest.shielded = dest.isRelay;

    const claimedRelayOnLanding = dest.isRelay;
    const waves = [];
    const allCapturedKeys = [];
    const allShieldBreakKeys = [];
    let capturedRelay = claimedRelayOnLanding;

    let frontier = [move.to];

    for (let waveIndex = 0; waveIndex < MAX_CASCADE_WAVES && frontier.length > 0; waveIndex++) {
      const pincerTargets = new Set();
      const surroundTargets = new Set();
      const beams = [];
      const seenBeam = new Set();

      // 1. Pincer Flank (1 or 2 consecutive enemies bracketed in a straight hex line)
      for (let f = 0; f < frontier.length; f++) {
        const srcKey = frontier[f];
        const srcCell = cells[srcKey];
        if (!srcCell || srcCell.owner !== player) continue;

        for (let d = 0; d < 6; d++) {
          const dir = HexMaps.HEX_DIRS[d];
          const k1 = HexMaps.keyOf(srcCell.q + dir.q, srcCell.r + dir.r);
          const c1 = cells[k1];
          if (!c1 || c1.isVoid || c1.owner !== enemy) continue;

          const k2 = HexMaps.keyOf(srcCell.q + dir.q * 2, srcCell.r + dir.r * 2);
          const c2 = cells[k2];
          if (!c2 || c2.isVoid) continue;

          if (c2.owner === player) {
            pincerTargets.add(k1);
            const beamKey = srcKey < k2 ? `${srcKey}|${k2}` : `${k2}|${srcKey}`;
            if (!seenBeam.has(beamKey)) {
              seenBeam.add(beamKey);
              beams.push({ from: srcKey, to: k2, targets: [k1] });
            }
          } else if (c2.owner === enemy) {
            const k3 = HexMaps.keyOf(srcCell.q + dir.q * 3, srcCell.r + dir.r * 3);
            const c3 = cells[k3];
            if (c3 && !c3.isVoid && c3.owner === player) {
              pincerTargets.add(k1);
              pincerTargets.add(k2);
              const beamKey = srcKey < k3 ? `${srcKey}|${k3}` : `${k3}|${srcKey}`;
              if (!seenBeam.has(beamKey)) {
                seenBeam.add(beamKey);
                beams.push({ from: srcKey, to: k3, targets: [k1, k2] });
              }
            }
          }
        }
      }

      // 2. Encirclement Flank (enemy adjacent to frontier touching 3+ player nodes,
      //    or ALL its playable neighbors if it has fewer than 3)
      const checkedAdj = new Set();
      for (let f = 0; f < frontier.length; f++) {
        const srcKey = frontier[f];
        const nList = neighborsMap[srcKey];
        for (let j = 0; j < nList.length; j++) {
          const adjKey = nList[j];
          if (checkedAdj.has(adjKey)) continue;
          checkedAdj.add(adjKey);
          const adjCell = cells[adjKey];
          if (!adjCell || adjCell.isVoid || adjCell.owner !== enemy) continue;

          const adjNeighbors = neighborsMap[adjKey];
          let playerCount = 0;
          for (let n = 0; n < adjNeighbors.length; n++) {
            if (cells[adjNeighbors[n]].owner === player) playerCount++;
          }
          if (playerCount >= 3 || (adjNeighbors.length > 0 && playerCount === adjNeighbors.length)) {
            surroundTargets.add(adjKey);
          }
        }
      }

      const candidateKeys = new Set();
      pincerTargets.forEach((k) => candidateKeys.add(k));
      surroundTargets.forEach((k) => candidateKeys.add(k));

      if (candidateKeys.size === 0) break;

      const captures = [];
      const shieldBreaks = [];
      const nextFrontier = [];

      candidateKeys.forEach((k) => {
        const target = cells[k];
        const isPincer = pincerTargets.has(k);
        const isSurround = surroundTargets.has(k);
        const reason = isPincer && isSurround ? 'both' : (isPincer ? 'pincer' : 'surround');

        if (target.shielded) {
          if (isPincer && isSurround) {
            // Simultaneous Pincer + Encirclement overpowers relay shield
            target.owner = player;
            target.shielded = true;
            captures.push({ key: k, reason: 'both', overpowered: true, isRelay: target.isRelay });
            allCapturedKeys.push(k);
            nextFrontier.push(k);
            if (target.isRelay) capturedRelay = true;
          } else {
            // Crack the shield without flipping yet
            target.shielded = false;
            shieldBreaks.push({ key: k, reason, isRelay: target.isRelay });
            allShieldBreakKeys.push(k);
          }
        } else {
          target.owner = player;
          target.shielded = target.isRelay;
          captures.push({ key: k, reason, overpowered: false, isRelay: target.isRelay });
          allCapturedKeys.push(k);
          nextFrontier.push(k);
          if (target.isRelay) capturedRelay = true;
        }
      });

      waves.push({ waveIndex, beams, captures, shieldBreaks });
      frontier = nextFrontier;
    }

    const totalCaptures = allCapturedKeys.length;
    const totalShieldBreaks = allShieldBreakKeys.length;

    nextState.turnCount = state.turnCount + 1;
    if (totalCaptures > nextState.biggestChain[player]) {
      nextState.biggestChain[player] = totalCaptures;
    }

    const trace = {
      type: move.type,
      from: move.from || null,
      to: move.to,
      player,
      claimedRelayOnLanding,
      capturedRelay,
      waves,
      totalCaptures,
      totalShieldBreaks,
      waveCount: waves.length,
      allCapturedKeys,
      allShieldBreakKeys,
      opponentPassed: false,
      relayLockTriggered: false,
      relayLockBroken: false
    };

    nextState.lastMove = {
      type: move.type,
      from: move.from || null,
      to: move.to,
      player,
      totalCaptures,
      totalShieldBreaks,
      capturedKeys: allCapturedKeys
    };

    // --- Check Win Conditions ---
    const metrics = getMetrics(nextState);

    // 1. Elimination
    if (metrics.counts[enemy] === 0) {
      nextState.winner = player;
      nextState.winReason = 'elimination';
      nextState.relayLockHolder = getRelayLockOwner(nextState);
      return { nextState, trace };
    }

    // 2. Relay Lock resolution
    const prevHolder = state.relayLockHolder;
    const newHolder = getRelayLockOwner(nextState);
    if (prevHolder === enemy && newHolder === enemy) {
      nextState.winner = enemy;
      nextState.winReason = 'relay-lock';
      nextState.relayLockHolder = enemy;
      return { nextState, trace };
    }
    if (prevHolder !== 0 && newHolder !== prevHolder) {
      trace.relayLockBroken = true;
    }
    nextState.relayLockHolder = newHolder;
    if (newHolder === player && prevHolder !== player) {
      trace.relayLockTriggered = true;
    }

    // 3. Sector Dominance (60%+ weighted territory after opening)
    if (nextState.turnCount >= DOMINANCE_MIN_TURN) {
      if (metrics.shares[player] >= DOMINANCE_THRESHOLD) {
        nextState.winner = player;
        nextState.winReason = 'dominance';
        return { nextState, trace };
      }
      if (metrics.shares[enemy] >= DOMINANCE_THRESHOLD) {
        nextState.winner = enemy;
        nextState.winReason = 'dominance';
        return { nextState, trace };
      }
    }

    // 4. Turn advance / pass / board full
    const enemyCanMove = hasAnyLegalMove(nextState, enemy);
    if (enemyCanMove) {
      nextState.currentPlayer = enemy;
    } else {
      const playerCanMove = hasAnyLegalMove(nextState, player);
      if (!playerCanMove) {
        nextState.winReason = 'board-full';
        if (metrics.scores[P1] > metrics.scores[P2]) {
          nextState.winner = P1;
        } else if (metrics.scores[P2] > metrics.scores[P1]) {
          nextState.winner = P2;
        } else if (metrics.relays[P1] > metrics.relays[P2]) {
          nextState.winner = P1;
        } else if (metrics.relays[P2] > metrics.relays[P1]) {
          nextState.winner = P2;
        } else {
          nextState.winner = -1; // Draw
        }
      } else {
        // Enemy cannot move; current player keeps turn
        nextState.currentPlayer = player;
        trace.opponentPassed = true;
      }
    }

    return { nextState, trace };
  }

  function previewMove(state, move) {
    const { nextState, trace } = applyMove(state, move);
    return {
      trace,
      metrics: getMetrics(nextState),
      winner: nextState.winner,
      winReason: nextState.winReason
    };
  }

  const HexRules = {
    P1,
    P2,
    DOMINANCE_THRESHOLD,
    DOMINANCE_MIN_TURN,
    RELAY_BONUS,
    otherPlayer,
    createState,
    cloneState,
    getExpandTargets,
    getLeapTargets,
    getLegalMoves,
    hasAnyLegalMove,
    getMetrics,
    getRelayLockOwner,
    isValidMove,
    applyMove,
    previewMove
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = HexRules;
  }
  if (root) {
    root.HexRules = HexRules;
  }
})(typeof window !== 'undefined' ? window : globalThis);
