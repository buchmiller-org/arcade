/**
 * Pixel Maze — HiDPI Offscreen-Cached Labyrinth Engine
 * Features:
 * - O(1) static wall offscreen HiDPI cache + twilight fog layer (Level 3+)
 * - Live HUD (Level, Steps, Time, Keycard, Sonar cooldown)
 * - Ariadne breadcrumb trail + smooth sub-cell tweening + wall bump feedback
 * - Smart Corridor Glide (swipe / Shift+Dir / tap D-pad) & held-key turn buffering
 * - Sonar Pulse (Space / button) with BFS path chevrons & landmark radar echoes
 * - Data Keycard & Locked Laser Gates + Linked Warp Vents (Level 4+ / 7+)
 */
(function () {
  'use strict';

  var LOGICAL_SIZE = 600;
  var BOARD_PAD = 10;
  var INNER_SIZE = LOGICAL_SIZE - BOARD_PAD * 2;
  var SONAR_COOLDOWN = 6.0;
  var SONAR_SPEED = 460;
  var STEP_DURATION_NORMAL = 0.082;
  var STEP_DURATION_GLIDE = 0.052;
  var HOLD_INITIAL_DELAY = 0.21;
  var SWIPE_THRESHOLD = 20;

  var LEVEL_KEY = 'arcade.pixel-maze.highest-level';
  var LEGACY_LEVEL_KEY = 'aiGames_pixelMaze_highestLevel';
  var STATS_KEY = 'arcade.pixel-maze.best-stats';

  var COLOR_WALL = '#facc15';
  var COLOR_PLAYER = '#06d6a0';
  var COLOR_EXIT = '#f472b6';
  var COLOR_SONAR = '#38bdf8';
  var COLOR_GATE = '#fb7185';
  var WARP_COLORS = ['#a855f7', '#38bdf8'];

  var DIRS = {
    up: { dr: -1, dc: 0, wall: 'top', opp: 'down' },
    right: { dr: 0, dc: 1, wall: 'right', opp: 'left' },
    down: { dr: 1, dc: 0, wall: 'bottom', opp: 'up' },
    left: { dr: 0, dc: -1, wall: 'left', opp: 'right' }
  };

  // --- DOM Elements ---
  var canvas = document.getElementById('game-canvas');
  var ctx = canvas.getContext('2d');
  var screenStart = document.getElementById('screen-start');
  var screenComplete = document.getElementById('screen-complete');
  var btnStart = document.getElementById('btn-start');
  var btnReset = document.getElementById('btn-reset');
  var btnNext = document.getElementById('btn-next');
  var btnReplay = document.getElementById('btn-replay');
  var btnMute = document.getElementById('btn-mute');
  var btnSonar = document.getElementById('btn-sonar');
  var btnMobileSonar = document.getElementById('btn-mobile-sonar');
  var sonarLabel = document.getElementById('sonar-label');
  var startLevelText = document.getElementById('start-level-text');
  var startStatsText = document.getElementById('start-stats-text');
  var completeTitle = document.getElementById('complete-title');
  var completeLevelText = document.getElementById('complete-level-text');
  var completeStats = document.getElementById('complete-stats');
  var statTime = document.getElementById('stat-time');
  var statSteps = document.getElementById('stat-steps');
  var statOptimal = document.getElementById('stat-optimal');
  var statBestBadge = document.getElementById('stat-best-badge');
  var completeUnlockHint = document.getElementById('complete-unlock-hint');
  var hudLevel = document.getElementById('hud-level');
  var hudSteps = document.getElementById('hud-steps');
  var hudTime = document.getElementById('hud-time');
  var hudKey = document.getElementById('hud-key');
  var mazeToast = document.getElementById('maze-toast');
  var mobileControls = document.getElementById('mobile-controls');

  // --- Offscreen Caches ---
  var wallCacheCanvas = document.createElement('canvas');
  var wallCacheCtx = wallCacheCanvas.getContext('2d');
  var fogCanvas = document.createElement('canvas');
  fogCanvas.width = 300;
  fogCanvas.height = 300;
  var fogCtx = fogCanvas.getContext('2d');

  // --- Game State ---
  var isPlaying = false;
  var frameId = null;
  var lastTime = 0;
  var renderScale = 1;

  var currentLevel = 1;
  var maze = null;
  var cellSize = 60;
  var exitPos = { r: 0, c: 0 };

  var player = {
    r: 0,
    c: 0,
    fromR: 0,
    fromC: 0,
    vr: 0,
    vc: 0,
    moveTimer: 0,
    moveDuration: STEP_DURATION_NORMAL,
    moving: false,
    bumpDr: 0,
    bumpDc: 0,
    bumpTimer: 0
  };

  var steps = 0;
  var elapsedTime = 0;
  var optimalSteps = 0;
  var hasFog = false;

  var laserGate = null;
  var keycard = null;
  var warpPairs = [];
  var lastWarpedCell = null;

  var visitedCells = new Map();
  var traversedEdges = new Map();

  var sonar = {
    cooldown: 0,
    waves: [],
    hintPath: [],
    hintTimer: 0,
    fogRevealTimer: 0,
    landmarkPings: []
  };

  var particles = [];
  var toastTimer = 0;
  var resetConfirmTimer = null;

  // Input state
  var heldDirs = [];
  var holdElapsed = 0;
  var glideDir = null;
  var queuedDir = null;

  // --- Storage Helpers ---
  function getHighestLevel() {
    try {
      var saved = localStorage.getItem(LEVEL_KEY) || localStorage.getItem(LEGACY_LEVEL_KEY);
      var parsed = saved ? parseInt(saved, 10) : 1;
      return isNaN(parsed) || parsed < 1 ? 1 : parsed;
    } catch (e) {
      return 1;
    }
  }

  function saveHighestLevel(level) {
    try {
      var highest = getHighestLevel();
      if (level > highest) {
        localStorage.setItem(LEVEL_KEY, String(level));
      }
    } catch (e) {}
  }

  function loadBestStats() {
    try {
      var raw = localStorage.getItem(STATS_KEY);
      if (!raw) return { totalCleared: 0, bestTimes: {}, bestSteps: {} };
      var parsed = JSON.parse(raw);
      return {
        totalCleared: parsed && typeof parsed.totalCleared === 'number' ? parsed.totalCleared : 0,
        bestTimes: parsed && parsed.bestTimes && typeof parsed.bestTimes === 'object' ? parsed.bestTimes : {},
        bestSteps: parsed && parsed.bestSteps && typeof parsed.bestSteps === 'object' ? parsed.bestSteps : {}
      };
    } catch (e) {
      return { totalCleared: 0, bestTimes: {}, bestSteps: {} };
    }
  }

  function saveBestStats(stats) {
    try {
      localStorage.setItem(STATS_KEY, JSON.stringify(stats));
    } catch (e) {}
  }

  function getGridSize(level) {
    return Math.min(8 + (level - 1) * 2, 40);
  }

  function formatTime(sec) {
    var whole = Math.max(0, Math.floor(sec));
    var m = Math.floor(whole / 60);
    var s = whole % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  function cellKey(r, c) {
    return r + ',' + c;
  }

  function edgeKey(r1, c1, r2, c2) {
    if (r1 < r2 || (r1 === r2 && c1 <= c2)) {
      return r1 + ',' + c1 + '|' + r2 + ',' + c2;
    }
    return r2 + ',' + c2 + '|' + r1 + ',' + c1;
  }

  function cellCenter(r, c) {
    return {
      x: BOARD_PAD + (c + 0.5) * cellSize,
      y: BOARD_PAD + (r + 0.5) * cellSize
    };
  }

  // --- Mute Sync ---
  function syncMuteUI() {
    if (!btnMute) return;
    var muted = window.PMAudio ? window.PMAudio.isMuted() : false;
    btnMute.textContent = muted ? '🔇 Muted' : '🔊 SFX';
    btnMute.classList.toggle('is-muted', muted);
    btnMute.setAttribute('aria-pressed', muted ? 'true' : 'false');
  }

  function toggleMute() {
    if (window.PMAudio) {
      window.PMAudio.toggleMute();
    }
    syncMuteUI();
  }

  // --- Toast ---
  function showToast(text, tone) {
    if (!mazeToast) return;
    mazeToast.textContent = text;
    mazeToast.className = 'maze-toast is-visible' + (tone ? ' maze-toast--' + tone : '');
    toastTimer = 2.6;
  }

  function updateToast(dt) {
    if (toastTimer > 0) {
      toastTimer -= dt;
      if (toastTimer <= 0 && mazeToast) {
        mazeToast.classList.remove('is-visible');
      }
    }
  }

  // --- Maze Generator ---
  class Maze {
    constructor(size) {
      this.size = size;
      this.grid = [];
      for (var r = 0; r < size; r++) {
        var row = [];
        for (var c = 0; c < size; c++) {
          row.push({
            r: r,
            c: c,
            walls: { top: true, right: true, bottom: true, left: true }
          });
        }
        this.grid.push(row);
      }
    }

    generate() {
      var totalCells = this.size * this.size;
      var parent = new Array(totalCells);
      for (var i = 0; i < totalCells; i++) parent[i] = i;

      function find(x) {
        while (parent[x] !== x) {
          parent[x] = parent[parent[x]];
          x = parent[x];
        }
        return x;
      }

      function union(a, b) {
        var ra = find(a);
        var rb = find(b);
        if (ra !== rb) {
          parent[ra] = rb;
          return true;
        }
        return false;
      }

      var edges = [];
      for (var r = 0; r < this.size; r++) {
        for (var c = 0; c < this.size; c++) {
          if (c < this.size - 1) {
            edges.push({ r1: r, c1: c, r2: r, c2: c + 1, dir: 'right' });
          }
          if (r < this.size - 1) {
            edges.push({ r1: r, c1: c, r2: r + 1, c2: c, dir: 'bottom' });
          }
        }
      }

      for (var k = edges.length - 1; k > 0; k--) {
        var j = Math.floor(Math.random() * (k + 1));
        var tmp = edges[k];
        edges[k] = edges[j];
        edges[j] = tmp;
      }

      for (var e = 0; e < edges.length; e++) {
        var edge = edges[e];
        var id1 = edge.r1 * this.size + edge.c1;
        var id2 = edge.r2 * this.size + edge.c2;
        if (union(id1, id2)) {
          var curr = this.grid[edge.r1][edge.c1];
          var next = this.grid[edge.r2][edge.c2];
          if (edge.dir === 'right') {
            curr.walls.right = false;
            next.walls.left = false;
          } else {
            curr.walls.bottom = false;
            next.walls.top = false;
          }
        }
      }
    }

    getCell(r, c) {
      if (r < 0 || r >= this.size || c < 0 || c >= this.size) return null;
      return this.grid[r][c];
    }

    getOpenNeighbors(r, c) {
      var cell = this.getCell(r, c);
      if (!cell) return [];
      var list = [];
      for (var dirName in DIRS) {
        var d = DIRS[dirName];
        if (!cell.walls[d.wall]) {
          list.push({ dir: dirName, r: r + d.dr, c: c + d.dc });
        }
      }
      return list;
    }
  }

  function isBlockedByGate(r1, c1, r2, c2, gate) {
    if (!gate || gate.unlocked) return false;
    return (
      (r1 === gate.r1 && c1 === gate.c1 && r2 === gate.r2 && c2 === gate.c2) ||
      (r1 === gate.r2 && c1 === gate.c2 && r2 === gate.r1 && c2 === gate.c1)
    );
  }

  function bfsPathSimple(m, startR, startC, goalR, goalC, blockedGate) {
    var queue = [{ r: startR, c: startC }];
    var dist = new Map();
    var parent = new Map();
    var startK = cellKey(startR, startC);
    dist.set(startK, 0);

    var head = 0;
    while (head < queue.length) {
      var curr = queue[head++];
      if (curr.r === goalR && curr.c === goalC) break;
      var neighbors = m.getOpenNeighbors(curr.r, curr.c);
      for (var i = 0; i < neighbors.length; i++) {
        var nb = neighbors[i];
        if (blockedGate && isBlockedByGate(curr.r, curr.c, nb.r, nb.c, blockedGate)) continue;
        var nk = cellKey(nb.r, nb.c);
        if (!dist.has(nk)) {
          dist.set(nk, dist.get(cellKey(curr.r, curr.c)) + 1);
          parent.set(nk, curr);
          queue.push({ r: nb.r, c: nb.c });
        }
      }
    }

    var goalK = cellKey(goalR, goalC);
    if (!dist.has(goalK)) return null;

    var path = [];
    var trace = { r: goalR, c: goalC };
    while (trace) {
      path.push(trace);
      if (trace.r === startR && trace.c === startC) break;
      trace = parent.get(cellKey(trace.r, trace.c));
    }
    path.reverse();
    return path;
  }

  function floodComponent(m, startR, startC, gate) {
    var queue = [{ r: startR, c: startC }];
    var dist = new Map();
    var cells = [];
    dist.set(cellKey(startR, startC), 0);

    var head = 0;
    while (head < queue.length) {
      var curr = queue[head++];
      cells.push(curr);
      var d0 = dist.get(cellKey(curr.r, curr.c));
      var neighbors = m.getOpenNeighbors(curr.r, curr.c);
      for (var i = 0; i < neighbors.length; i++) {
        var nb = neighbors[i];
        if (gate && isBlockedByGate(curr.r, curr.c, nb.r, nb.c, gate)) continue;
        var nk = cellKey(nb.r, nb.c);
        if (!dist.has(nk)) {
          dist.set(nk, d0 + 1);
          queue.push({ r: nb.r, c: nb.c });
        }
      }
    }
    return { cells: cells, dist: dist };
  }

  function findWarpTwin(r, c) {
    for (var i = 0; i < warpPairs.length; i++) {
      var pair = warpPairs[i];
      if (pair.a.r === r && pair.a.c === c) return { pair: pair, target: pair.b };
      if (pair.b.r === r && pair.b.c === c) return { pair: pair, target: pair.a };
    }
    return null;
  }

  function bfsFullStatePath(startR, startC, startHasKey) {
    var hasLock = !!(laserGate && !laserGate.unlocked && keycard && !keycard.collected);
    var initKey = !hasLock || startHasKey ? 1 : 0;

    function stateId(r, c, hk) {
      return r + ',' + c + ',' + hk;
    }

    var queue = [{ r: startR, c: startC, hk: initKey }];
    var visited = new Set([stateId(startR, startC, initKey)]);
    var parent = new Map();
    var goalState = null;

    var head = 0;
    while (head < queue.length) {
      var curr = queue[head++];
      if (curr.r === exitPos.r && curr.c === exitPos.c) {
        goalState = curr;
        break;
      }

      var currId = stateId(curr.r, curr.c, curr.hk);
      var neighbors = maze.getOpenNeighbors(curr.r, curr.c);
      for (var i = 0; i < neighbors.length; i++) {
        var nb = neighbors[i];
        if (laserGate && !curr.hk && isBlockedByGate(curr.r, curr.c, nb.r, nb.c, laserGate)) {
          continue;
        }
        var nextHk = curr.hk;
        if (keycard && !keycard.collected && nb.r === keycard.r && nb.c === keycard.c) {
          nextHk = 1;
        }
        var nextId = stateId(nb.r, nb.c, nextHk);
        if (!visited.has(nextId)) {
          visited.add(nextId);
          parent.set(nextId, { prevId: currId, r: nb.r, c: nb.c, hk: nextHk, viaWarp: false });
          queue.push({ r: nb.r, c: nb.c, hk: nextHk });
        }
      }

      var warpInfo = findWarpTwin(curr.r, curr.c);
      if (warpInfo) {
        var tr = warpInfo.target.r;
        var tc = warpInfo.target.c;
        var wHk = curr.hk;
        if (keycard && !keycard.collected && tr === keycard.r && tc === keycard.c) {
          wHk = 1;
        }
        var wId = stateId(tr, tc, wHk);
        if (!visited.has(wId)) {
          visited.add(wId);
          parent.set(wId, { prevId: currId, r: tr, c: tc, hk: wHk, viaWarp: true });
          queue.push({ r: tr, c: tc, hk: wHk });
        }
      }
    }

    if (!goalState) return null;

    var path = [];
    var traceId = stateId(goalState.r, goalState.c, goalState.hk);
    while (parent.has(traceId)) {
      var stepInfo = parent.get(traceId);
      path.push({ r: stepInfo.r, c: stepInfo.c, viaWarp: stepInfo.viaWarp });
      traceId = stepInfo.prevId;
    }
    path.reverse();
    return path;
  }

  function pickMaxSpreadPair(pool, usedSet, minDist) {
    var candidates = pool.filter(function (pt) {
      return !usedSet.has(cellKey(pt.r, pt.c));
    });
    if (candidates.length < 2) return null;

    var bestPair = null;
    var bestScore = -1;
    var tries = Math.min(60, candidates.length * 2);

    for (var t = 0; t < tries; t++) {
      var a = candidates[Math.floor(Math.random() * candidates.length)];
      var b = candidates[Math.floor(Math.random() * candidates.length)];
      if (a.r === b.r && a.c === b.c) continue;
      var manh = Math.abs(a.r - b.r) + Math.abs(a.c - b.c);
      if (manh >= minDist && manh > bestScore) {
        bestScore = manh;
        bestPair = [a, b];
      }
    }

    if (!bestPair) {
      for (var i = 0; i < Math.min(candidates.length, 40); i++) {
        for (var j = i + 1; j < Math.min(candidates.length, 40); j++) {
          var d = Math.abs(candidates[i].r - candidates[j].r) + Math.abs(candidates[i].c - candidates[j].c);
          if (d > bestScore) {
            bestScore = d;
            bestPair = [candidates[i], candidates[j]];
          }
        }
      }
    }
    return bestPair;
  }

  function populateLandmarks(level) {
    laserGate = null;
    keycard = null;
    warpPairs = [];

    var size = maze.size;
    var mainPath = bfsPathSimple(maze, 0, 0, exitPos.r, exitPos.c, null);
    if (!mainPath || mainPath.length < 4) {
      optimalSteps = mainPath ? mainPath.length - 1 : 0;
      return;
    }

    if (level < 4) {
      optimalSteps = mainPath.length - 1;
      return;
    }

    // Place Laser Gate along main path (~72% toward exit)
    var gateIdx = Math.max(2, Math.min(mainPath.length - 2, Math.floor(mainPath.length * 0.72)));
    var g1 = mainPath[gateIdx];
    var g2 = mainPath[gateIdx + 1];
    laserGate = {
      r1: g1.r,
      c1: g1.c,
      r2: g2.r,
      c2: g2.c,
      unlocked: false,
      flashTimer: 0
    };

    var compAInfo = floodComponent(maze, 0, 0, laserGate);
    var compA = compAInfo.cells;
    var distA = compAInfo.dist;

    var mainSet = new Set(mainPath.map(function (p) { return cellKey(p.r, p.c); }));
    var used = new Set([
      cellKey(0, 0),
      cellKey(exitPos.r, exitPos.c),
      cellKey(g1.r, g1.c),
      cellKey(g2.r, g2.c)
    ]);

    // Choose Data Keycard inside compA (guaranteed reachable before gate)
    var bestKeyCell = null;
    var bestKeyScore = -Infinity;
    for (var i = 0; i < compA.length; i++) {
      var pt = compA[i];
      var k = cellKey(pt.r, pt.c);
      if (used.has(k)) continue;
      var deg = maze.getOpenNeighbors(pt.r, pt.c).length;
      var score = (distA.get(k) || 0) + (deg === 1 ? 6 : 0) + (!mainSet.has(k) ? 8 : 0);
      if (score > bestKeyScore) {
        bestKeyScore = score;
        bestKeyCell = pt;
      }
    }

    if (!bestKeyCell) {
      laserGate = null;
      optimalSteps = mainPath.length - 1;
      return;
    }

    keycard = { r: bestKeyCell.r, c: bestKeyCell.c, collected: false };
    used.add(cellKey(keycard.r, keycard.c));

    // Place Warp Vent Pair 0 strictly inside compA (never bypasses locked gate)
    var minWarpSep = Math.max(4, Math.floor(size * 0.35));
    var nearKeyPool = compA.filter(function (pt) {
      if (used.has(cellKey(pt.r, pt.c))) return false;
      var d = Math.abs(pt.r - keycard.r) + Math.abs(pt.c - keycard.c);
      return d >= 2 && d <= 5;
    });
    var nearGatePool = compA.filter(function (pt) {
      if (used.has(cellKey(pt.r, pt.c))) return false;
      var d = Math.abs(pt.r - g1.r) + Math.abs(pt.c - g1.c);
      return d >= 2 && d <= 6;
    });

    var pair0 = null;
    for (var aIdx = 0; aIdx < nearKeyPool.length && !pair0; aIdx++) {
      for (var bIdx = 0; bIdx < nearGatePool.length; bIdx++) {
        var pa = nearKeyPool[aIdx];
        var pb = nearGatePool[bIdx];
        if (Math.abs(pa.r - pb.r) + Math.abs(pa.c - pb.c) >= minWarpSep) {
          pair0 = [pa, pb];
          break;
        }
      }
    }
    if (!pair0) {
      pair0 = pickMaxSpreadPair(compA, used, minWarpSep);
    }
    if (pair0) {
      warpPairs.push({ a: pair0[0], b: pair0[1], color: WARP_COLORS[0] });
      used.add(cellKey(pair0[0].r, pair0[0].c));
      used.add(cellKey(pair0[1].r, pair0[1].c));
    }

    // Level 7+: Add 2nd Warp Vent Pair strictly inside compA
    if (level >= 7) {
      var pair1 = pickMaxSpreadPair(compA, used, Math.max(5, Math.floor(size * 0.35)));
      if (pair1) {
        warpPairs.push({ a: pair1[0], b: pair1[1], color: WARP_COLORS[1] });
        used.add(cellKey(pair1[0].r, pair1[0].c));
        used.add(cellKey(pair1[1].r, pair1[1].c));
      }
    }

    // Verify full state-space solvability
    var verifiedPath = bfsFullStatePath(0, 0, false);
    if (!verifiedPath) {
      laserGate = null;
      keycard = null;
      warpPairs = [];
      optimalSteps = mainPath.length - 1;
    } else {
      optimalSteps = verifiedPath.length;
    }
  }

  // --- HiDPI Canvas & Offscreen Wall Cache ---
  function rebuildWallCache() {
    if (!maze || wallCacheCanvas.width === 0 || wallCacheCanvas.height === 0) return;

    wallCacheCtx.save();
    wallCacheCtx.setTransform(1, 0, 0, 1, 0, 0);
    wallCacheCtx.clearRect(0, 0, wallCacheCanvas.width, wallCacheCanvas.height);
    wallCacheCtx.scale(renderScale, renderScale);

    // Subtle cavern cell grid
    wallCacheCtx.strokeStyle = 'rgba(56, 189, 248, 0.05)';
    wallCacheCtx.lineWidth = 1;
    wallCacheCtx.beginPath();
    for (var i = 0; i <= maze.size; i++) {
      var pos = BOARD_PAD + i * cellSize;
      wallCacheCtx.moveTo(pos, BOARD_PAD);
      wallCacheCtx.lineTo(pos, BOARD_PAD + INNER_SIZE);
      wallCacheCtx.moveTo(BOARD_PAD, pos);
      wallCacheCtx.lineTo(BOARD_PAD + INNER_SIZE, pos);
    }
    wallCacheCtx.stroke();

    // Deduplicated static walls path
    wallCacheCtx.beginPath();
    for (var r = 0; r < maze.size; r++) {
      for (var c = 0; c < maze.size; c++) {
        var cell = maze.grid[r][c];
        var x = BOARD_PAD + c * cellSize;
        var y = BOARD_PAD + r * cellSize;

        if (r === 0 && cell.walls.top) {
          wallCacheCtx.moveTo(x, y);
          wallCacheCtx.lineTo(x + cellSize, y);
        }
        if (c === 0 && cell.walls.left) {
          wallCacheCtx.moveTo(x, y);
          wallCacheCtx.lineTo(x, y + cellSize);
        }
        if (cell.walls.right) {
          wallCacheCtx.moveTo(x + cellSize, y);
          wallCacheCtx.lineTo(x + cellSize, y + cellSize);
        }
        if (cell.walls.bottom) {
          wallCacheCtx.moveTo(x, y + cellSize);
          wallCacheCtx.lineTo(x + cellSize, y + cellSize);
        }
      }
    }

    var coreWidth = Math.max(1.5, cellSize * 0.1);
    wallCacheCtx.lineCap = 'round';
    wallCacheCtx.lineJoin = 'round';

    // Pre-baked glow under-stroke (no runtime shadowBlur cost!)
    wallCacheCtx.strokeStyle = 'rgba(250, 204, 21, 0.24)';
    wallCacheCtx.lineWidth = coreWidth * 2.4;
    wallCacheCtx.stroke();

    // Crisp neon wall core
    wallCacheCtx.strokeStyle = COLOR_WALL;
    wallCacheCtx.lineWidth = coreWidth;
    wallCacheCtx.stroke();

    wallCacheCtx.restore();
  }

  function resizeCanvas() {
    var rect = canvas.getBoundingClientRect();
    var cssW = rect.width || LOGICAL_SIZE;
    var cssH = rect.height || LOGICAL_SIZE;
    var dpr = Math.min(window.devicePixelRatio || 1, 2.5);

    var targetW = Math.max(1, Math.round(cssW * dpr));
    var targetH = Math.max(1, Math.round(cssH * dpr));

    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
      wallCacheCanvas.width = targetW;
      wallCacheCanvas.height = targetH;
    }

    renderScale = canvas.width / LOGICAL_SIZE;
    if (maze) {
      cellSize = INNER_SIZE / maze.size;
      rebuildWallCache();
    }
  }

  // --- HUD Updates ---
  function updateHUD() {
    if (hudLevel) {
      var sz = maze ? maze.size : getGridSize(currentLevel);
      hudLevel.textContent = 'LVL ' + currentLevel + ' · ' + sz + '×' + sz;
    }
    if (hudSteps) {
      hudSteps.textContent = String(steps);
    }
    if (hudTime) {
      hudTime.textContent = formatTime(elapsedTime);
    }
    if (hudKey) {
      if (!laserGate) {
        hudKey.className = 'hud__key hud__key--hidden';
      } else if (laserGate.unlocked) {
        hudKey.className = 'hud__key hud__key--unlocked';
        hudKey.textContent = '🔓 OPEN';
      } else {
        hudKey.className = 'hud__key';
        hudKey.textContent = '🔒 KEY';
      }
    }

    var onCooldown = sonar.cooldown > 0.01;
    var pct = onCooldown ? Math.max(0, Math.min(100, (1 - sonar.cooldown / SONAR_COOLDOWN) * 100)) : 100;

    if (btnSonar) {
      btnSonar.disabled = !isPlaying || onCooldown;
      btnSonar.classList.toggle('is-cooldown', onCooldown);
      btnSonar.style.setProperty('--cooldown-pct', pct.toFixed(1) + '%');
    }
    if (sonarLabel) {
      sonarLabel.textContent = onCooldown ? Math.ceil(sonar.cooldown) + 's' : 'Sonar';
    }
    if (btnMobileSonar) {
      btnMobileSonar.disabled = !isPlaying || onCooldown;
      var spanLabel = btnMobileSonar.querySelector('span:last-child');
      if (spanLabel) spanLabel.textContent = onCooldown ? Math.ceil(sonar.cooldown) + 's' : 'Sonar';
    }
  }

  // --- Particles ---
  function spawnParticles(x, y, color, count, speedScale) {
    var scale = speedScale || 1;
    for (var i = 0; i < count; i++) {
      var ang = Math.random() * Math.PI * 2;
      var spd = (40 + Math.random() * 110) * scale;
      particles.push({
        x: x,
        y: y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.35 + Math.random() * 0.3,
        maxLife: 0.65,
        size: 1.8 + Math.random() * 2.5,
        color: color
      });
    }
  }

  // --- Sonar Mechanic ---
  function triggerSonar() {
    if (!isPlaying || sonar.cooldown > 0.01) return;

    sonar.cooldown = SONAR_COOLDOWN;
    var origin = cellCenter(player.vr, player.vc);
    var maxRadius = Math.hypot(LOGICAL_SIZE, LOGICAL_SIZE);

    sonar.waves.push({
      x: origin.x,
      y: origin.y,
      radius: 4,
      maxRadius: maxRadius,
      pingedKey: false,
      pingedExit: false,
      pingedWarps: new Set()
    });

    if (hasFog) {
      sonar.fogRevealTimer = 3.2;
    }

    var fullPath = bfsFullStatePath(player.r, player.c, !!(keycard && keycard.collected));
    if (fullPath && fullPath.length > 0) {
      sonar.hintPath = [{ r: player.r, c: player.c }].concat(fullPath.slice(0, 10));
      sonar.hintTimer = 2.8;
    }

    if (window.PMAudio) {
      window.PMAudio.sonarPing();
    }
    updateHUD();
  }

  // --- Movement & Landmarks ---
  function recordCellVisit(r, c) {
    var k = cellKey(r, c);
    visitedCells.set(k, (visitedCells.get(k) || 0) + 1);
  }

  function recordEdgeTraverse(r1, c1, r2, c2) {
    var ek = edgeKey(r1, c1, r2, c2);
    traversedEdges.set(ek, (traversedEdges.get(ek) || 0) + 1);
  }

  function getOpenDirectionsForGlide(r, c) {
    var neighbors = maze.getOpenNeighbors(r, c);
    return neighbors.filter(function (nb) {
      return !(laserGate && !laserGate.unlocked && isBlockedByGate(r, c, nb.r, nb.c, laserGate));
    });
  }

  function canMove(r, c, dirName) {
    var cell = maze.getCell(r, c);
    var d = DIRS[dirName];
    if (!cell || !d || cell.walls[d.wall]) {
      return { ok: false, reason: 'wall' };
    }
    var nr = r + d.dr;
    var nc = c + d.dc;
    if (laserGate && !laserGate.unlocked && isBlockedByGate(r, c, nr, nc, laserGate)) {
      return { ok: false, reason: 'gate' };
    }
    return { ok: true, r: nr, c: nc };
  }

  function triggerBump(dirName, reason) {
    var d = DIRS[dirName];
    if (!d) return;
    player.bumpDr = d.dr;
    player.bumpDc = d.dc;
    player.bumpTimer = 0.14;
    glideDir = null;

    if (reason === 'gate') {
      if (laserGate) laserGate.flashTimer = 0.35;
      if (window.PMAudio) window.PMAudio.lockedGate();
      showToast('Laser Gate Locked — Collect the Cyan Keycard', 'warn');
    } else {
      if (window.PMAudio) window.PMAudio.wallBump();
    }
  }

  function handleLandmarkArrival() {
    var r = player.r;
    var c = player.c;

    // 1. Keycard pickup
    if (keycard && !keycard.collected && r === keycard.r && c === keycard.c) {
      keycard.collected = true;
      if (laserGate) {
        laserGate.unlocked = true;
        var gx = BOARD_PAD + ((laserGate.c1 + laserGate.c2) * 0.5 + 0.5) * cellSize;
        var gy = BOARD_PAD + ((laserGate.r1 + laserGate.r2) * 0.5 + 0.5) * cellSize;
        spawnParticles(gx, gy, COLOR_GATE, 16, 1.1);
      }
      var kPos = cellCenter(r, c);
      spawnParticles(kPos.x, kPos.y, '#38bdf8', 18, 1.1);
      if (window.PMAudio) window.PMAudio.keyPickup();
      showToast('Data Keycard Acquired — Laser Gate Unlocked!', 'cyan');
      glideDir = null;
      updateHUD();
    }

    // 2. Exit reached
    if (r === exitPos.r && c === exitPos.c) {
      glideDir = null;
      levelComplete();
      return true;
    }

    // 3. Warp Vents
    var warpInfo = findWarpTwin(r, c);
    if (warpInfo) {
      var hereKey = cellKey(r, c);
      if (lastWarpedCell !== hereKey) {
        var fromPos = cellCenter(r, c);
        spawnParticles(fromPos.x, fromPos.y, warpInfo.pair.color, 14, 1.0);

        player.r = warpInfo.target.r;
        player.c = warpInfo.target.c;
        player.fromR = player.r;
        player.fromC = player.c;
        player.vr = player.r;
        player.vc = player.c;
        player.moving = false;
        player.moveTimer = 0;
        lastWarpedCell = cellKey(player.r, player.c);
        recordCellVisit(player.r, player.c);

        var toPos = cellCenter(player.r, player.c);
        spawnParticles(toPos.x, toPos.y, warpInfo.pair.color, 16, 1.1);
        sonar.landmarkPings.push({ x: toPos.x, y: toPos.y, color: warpInfo.pair.color, life: 0.5, maxLife: 0.5 });

        if (window.PMAudio) window.PMAudio.warp();
        showToast('Phase-Shifted via Warp Vent!', 'violet');
        glideDir = null;
      }
    } else {
      lastWarpedCell = null;
    }

    return false;
  }

  function advanceOneStep(dirName, isGlideStep) {
    if (!isPlaying || player.moving) return false;
    var check = canMove(player.r, player.c, dirName);
    if (!check.ok) {
      triggerBump(dirName, check.reason);
      return false;
    }

    var prevR = player.r;
    var prevC = player.c;
    player.fromR = prevR;
    player.fromC = prevC;
    player.r = check.r;
    player.c = check.c;
    player.moving = true;
    player.moveTimer = 0;
    player.moveDuration = isGlideStep ? STEP_DURATION_GLIDE : STEP_DURATION_NORMAL;

    steps++;
    recordCellVisit(player.r, player.c);
    recordEdgeTraverse(prevR, prevC, player.r, player.c);

    if (window.PMAudio) {
      window.PMAudio.step(steps);
    }
    updateHUD();
    return true;
  }

  function pickNextGlideDir(currentDir) {
    var open = getOpenDirectionsForGlide(player.r, player.c);
    var d = DIRS[currentDir];
    if (!d) return null;

    // Stop immediately at landmarks or exit
    if (player.r === exitPos.r && player.c === exitPos.c) return null;
    if (keycard && !keycard.collected && player.r === keycard.r && player.c === keycard.c) return null;
    if (findWarpTwin(player.r, player.c)) return null;

    // If multi-way junction (>2 exits) or dead end (<=1), stop
    if (open.length !== 2) return null;

    var forward = open.find(function (nb) { return nb.dir === currentDir; });
    if (forward) return currentDir;

    var turn = open.find(function (nb) { return nb.dir !== d.opp; });
    return turn ? turn.dir : null;
  }

  function startCorridorGlide(dirName) {
    if (!isPlaying) return;
    if (player.moving) {
      queuedDir = dirName;
      return;
    }
    if (advanceOneStep(dirName, true)) {
      glideDir = dirName;
    }
  }

  // --- Update Loop (Delta Time) ---
  function update(dt) {
    updateToast(dt);

    // Update particles even on complete screen for celebratory exit burst
    for (var i = particles.length - 1; i >= 0; i--) {
      var p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.pow(0.08, dt);
      p.vy *= Math.pow(0.08, dt);
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    if (!isPlaying) return;

    elapsedTime += dt;

    if (player.bumpTimer > 0) {
      player.bumpTimer = Math.max(0, player.bumpTimer - dt);
    }
    if (laserGate && laserGate.flashTimer > 0) {
      laserGate.flashTimer = Math.max(0, laserGate.flashTimer - dt);
    }

    if (sonar.cooldown > 0) {
      sonar.cooldown = Math.max(0, sonar.cooldown - dt);
    }
    if (sonar.hintTimer > 0) {
      sonar.hintTimer = Math.max(0, sonar.hintTimer - dt);
    }
    if (sonar.fogRevealTimer > 0) {
      sonar.fogRevealTimer = Math.max(0, sonar.fogRevealTimer - dt);
    }

    // Expanding Sonar wavefronts + landmark radar echo checks
    for (var wIdx = sonar.waves.length - 1; wIdx >= 0; wIdx--) {
      var wv = sonar.waves[wIdx];
      wv.radius += SONAR_SPEED * dt;

      if (keycard && !keycard.collected && !wv.pingedKey) {
        var kp = cellCenter(keycard.r, keycard.c);
        if (Math.hypot(kp.x - wv.x, kp.y - wv.y) <= wv.radius) {
          wv.pingedKey = true;
          sonar.landmarkPings.push({ x: kp.x, y: kp.y, color: '#38bdf8', life: 0.85, maxLife: 0.85 });
        }
      }
      if (!wv.pingedExit) {
        var ep = cellCenter(exitPos.r, exitPos.c);
        if (Math.hypot(ep.x - wv.x, ep.y - wv.y) <= wv.radius) {
          wv.pingedExit = true;
          sonar.landmarkPings.push({ x: ep.x, y: ep.y, color: COLOR_EXIT, life: 0.9, maxLife: 0.9 });
        }
      }
      for (var wpIdx = 0; wpIdx < warpPairs.length; wpIdx++) {
        var pair = warpPairs[wpIdx];
        [pair.a, pair.b].forEach(function (end, endIdx) {
          var tag = wpIdx + ':' + endIdx;
          if (!wv.pingedWarps.has(tag)) {
            var pos = cellCenter(end.r, end.c);
            if (Math.hypot(pos.x - wv.x, pos.y - wv.y) <= wv.radius) {
              wv.pingedWarps.add(tag);
              sonar.landmarkPings.push({ x: pos.x, y: pos.y, color: pair.color, life: 0.75, maxLife: 0.75 });
            }
          }
        });
      }

      if (wv.radius >= wv.maxRadius) {
        sonar.waves.splice(wIdx, 1);
      }
    }

    for (var lpIdx = sonar.landmarkPings.length - 1; lpIdx >= 0; lpIdx--) {
      sonar.landmarkPings[lpIdx].life -= dt;
      if (sonar.landmarkPings[lpIdx].life <= 0) {
        sonar.landmarkPings.splice(lpIdx, 1);
      }
    }

    // Player step interpolation
    if (heldDirs.length > 0) {
      holdElapsed += dt;
    } else {
      holdElapsed = 0;
    }

    if (player.moving) {
      player.moveTimer += dt;
      var t = Math.min(1, player.moveTimer / player.moveDuration);
      var ease = 1 - (1 - t) * (1 - t);
      player.vr = player.fromR + (player.r - player.fromR) * ease;
      player.vc = player.fromC + (player.c - player.fromC) * ease;

      if (t >= 1) {
        player.moving = false;
        player.vr = player.r;
        player.vc = player.c;

        var completed = handleLandmarkArrival();
        if (completed) return;

        // Priority: queued directional input -> held key -> corridor glide
        if (queuedDir) {
          var nextQ = queuedDir;
          queuedDir = null;
          glideDir = null;
          advanceOneStep(nextQ, false);
        } else if (heldDirs.length > 0 && holdElapsed >= HOLD_INITIAL_DELAY) {
          glideDir = null;
          advanceOneStep(heldDirs[heldDirs.length - 1], false);
        } else if (glideDir) {
          var nextGlide = pickNextGlideDir(glideDir);
          if (nextGlide) {
            glideDir = nextGlide;
            advanceOneStep(nextGlide, true);
          } else {
            glideDir = null;
          }
        }
      }
    } else if (heldDirs.length > 0 && holdElapsed >= HOLD_INITIAL_DELAY) {
      glideDir = null;
      advanceOneStep(heldDirs[heldDirs.length - 1], false);
    }

    updateHUD();
  }

  // --- Rendering ---
  function drawBreadcrumbs() {
    if (traversedEdges.size === 0) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(2, cellSize * 0.16);

    traversedEdges.forEach(function (count, key) {
      var parts = key.split('|');
      var a = parts[0].split(',');
      var b = parts[1].split(',');
      var p1 = cellCenter(Number(a[0]), Number(a[1]));
      var p2 = cellCenter(Number(b[0]), Number(b[1]));
      ctx.strokeStyle = count > 1 ? 'rgba(56, 189, 248, 0.16)' : 'rgba(6, 214, 160, 0.28)';
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    });
    ctx.restore();
  }

  function drawLandmarks(nowSec) {
    // Warp Vents
    for (var i = 0; i < warpPairs.length; i++) {
      var pair = warpPairs[i];
      [pair.a, pair.b].forEach(function (end, idx) {
        var pos = cellCenter(end.r, end.c);
        var rad = cellSize * 0.31;
        var angle = nowSec * (idx === 0 ? 2.4 : -2.4);

        ctx.save();
        ctx.translate(pos.x, pos.y);
        ctx.rotate(angle);
        ctx.strokeStyle = pair.color;
        ctx.lineWidth = Math.max(1.5, cellSize * 0.08);
        ctx.setLineDash([rad * 0.85, rad * 0.55]);
        ctx.beginPath();
        ctx.arc(0, 0, rad, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = pair.color;
        ctx.globalAlpha = 0.28 + 0.15 * Math.sin(nowSec * 4 + idx);
        ctx.beginPath();
        ctx.arc(0, 0, rad * 0.52, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });
    }

    // Data Keycard
    if (keycard && !keycard.collected) {
      var kp = cellCenter(keycard.r, keycard.c);
      var bob = Math.sin(nowSec * 3.8) * (cellSize * 0.06);
      var kr = cellSize * 0.26;
      ctx.save();
      ctx.translate(kp.x, kp.y + bob);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
      ctx.beginPath();
      ctx.arc(0, 0, kr * 1.45, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#38bdf8';
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = Math.max(1.2, cellSize * 0.05);
      ctx.beginPath();
      ctx.moveTo(0, -kr);
      ctx.lineTo(kr * 0.85, 0);
      ctx.lineTo(0, kr);
      ctx.lineTo(-kr * 0.85, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Locked Laser Gate
    if (laserGate && !laserGate.unlocked) {
      var x1, y1, x2, y2;
      if (laserGate.r1 === laserGate.r2) {
        var col = Math.max(laserGate.c1, laserGate.c2);
        x1 = BOARD_PAD + col * cellSize;
        x2 = x1;
        y1 = BOARD_PAD + laserGate.r1 * cellSize + cellSize * 0.08;
        y2 = BOARD_PAD + (laserGate.r1 + 1) * cellSize - cellSize * 0.08;
      } else {
        var row = Math.max(laserGate.r1, laserGate.r2);
        y1 = BOARD_PAD + row * cellSize;
        y2 = y1;
        x1 = BOARD_PAD + laserGate.c1 * cellSize + cellSize * 0.08;
        x2 = BOARD_PAD + (laserGate.c1 + 1) * cellSize - cellSize * 0.08;
      }

      var flash = laserGate.flashTimer > 0;
      var pulse = 0.65 + 0.35 * Math.sin(nowSec * 10);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = flash ? 'rgba(255, 255, 255, 0.85)' : 'rgba(251, 113, 133, ' + (0.35 * pulse) + ')';
      ctx.lineWidth = Math.max(4, cellSize * 0.24);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      ctx.strokeStyle = flash ? '#ffffff' : COLOR_GATE;
      ctx.lineWidth = Math.max(2, cellSize * 0.11);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.restore();
    }

    // Exit Portal
    var ep = cellCenter(exitPos.r, exitPos.c);
    var pulseE = Math.sin(nowSec * 4.2) * 0.14 + 0.86;
    var esize = cellSize * 0.6 * pulseE;
    ctx.save();
    ctx.fillStyle = 'rgba(244, 114, 182, 0.24)';
    ctx.beginPath();
    ctx.arc(ep.x, ep.y, cellSize * 0.44, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = COLOR_EXIT;
    ctx.fillRect(ep.x - esize * 0.5, ep.y - esize * 0.5, esize, esize);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.fillRect(ep.x - esize * 0.2, ep.y - esize * 0.2, esize * 0.4, esize * 0.4);
    ctx.restore();
  }

  function drawTwilightFog(playerPos) {
    if (!hasFog) return;

    var fW = fogCanvas.width;
    var fH = fogCanvas.height;
    var s = fW / LOGICAL_SIZE;

    var revealAlpha = 1;
    if (sonar.fogRevealTimer > 0) {
      // During Sonar illumination, lift fog strongly then fade smoothly back in
      revealAlpha = sonar.fogRevealTimer > 1.0 ? 0.14 : 0.14 + (1 - sonar.fogRevealTimer) * 0.86;
    }

    fogCtx.save();
    fogCtx.globalCompositeOperation = 'source-over';
    fogCtx.clearRect(0, 0, fW, fH);
    fogCtx.fillStyle = 'rgba(5, 10, 22, ' + (0.87 * revealAlpha).toFixed(3) + ')';
    fogCtx.fillRect(0, 0, fW, fH);

    fogCtx.globalCompositeOperation = 'destination-out';

    // Explored cells stay dimly readable
    fogCtx.fillStyle = 'rgba(0, 0, 0, 0.58)';
    visitedCells.forEach(function (_, key) {
      var parts = key.split(',');
      var cp = cellCenter(Number(parts[0]), Number(parts[1]));
      fogCtx.beginPath();
      fogCtx.arc(cp.x * s, cp.y * s, cellSize * 0.92 * s, 0, Math.PI * 2);
      fogCtx.fill();
    });

    // Player lantern cutout
    var lanternR = Math.max(cellSize * 2.8, 72) * s;
    var grad = fogCtx.createRadialGradient(
      playerPos.x * s,
      playerPos.y * s,
      lanternR * 0.25,
      playerPos.x * s,
      playerPos.y * s,
      lanternR
    );
    grad.addColorStop(0, 'rgba(0, 0, 0, 1)');
    grad.addColorStop(0.6, 'rgba(0, 0, 0, 0.72)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    fogCtx.fillStyle = grad;
    fogCtx.beginPath();
    fogCtx.arc(playerPos.x * s, playerPos.y * s, lanternR, 0, Math.PI * 2);
    fogCtx.fill();

    // Active sonar wavefront ring cuts cleanly through fog
    for (var i = 0; i < sonar.waves.length; i++) {
      var wv = sonar.waves[i];
      fogCtx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
      fogCtx.lineWidth = 42 * s;
      fogCtx.beginPath();
      fogCtx.arc(wv.x * s, wv.y * s, wv.radius * s, 0, Math.PI * 2);
      fogCtx.stroke();
    }

    // Subtle pink beacon glow around Exit
    var ep = cellCenter(exitPos.r, exitPos.c);
    var eGrad = fogCtx.createRadialGradient(ep.x * s, ep.y * s, 0, ep.x * s, ep.y * s, cellSize * 1.4 * s);
    eGrad.addColorStop(0, 'rgba(0, 0, 0, 0.45)');
    eGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    fogCtx.fillStyle = eGrad;
    fogCtx.beginPath();
    fogCtx.arc(ep.x * s, ep.y * s, cellSize * 1.4 * s, 0, Math.PI * 2);
    fogCtx.fill();

    fogCtx.restore();
    ctx.drawImage(fogCanvas, 0, 0, LOGICAL_SIZE, LOGICAL_SIZE);
  }

  function drawSonarEffects() {
    // BFS Hint Path Chevrons
    if (sonar.hintTimer > 0 && sonar.hintPath.length > 1) {
      var alpha = Math.min(1, sonar.hintTimer / 0.8) * 0.85;
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, ' + (alpha * 0.55).toFixed(3) + ')';
      ctx.lineWidth = Math.max(2, cellSize * 0.14);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.setLineDash([cellSize * 0.25, cellSize * 0.22]);

      ctx.beginPath();
      for (var i = 0; i < sonar.hintPath.length; i++) {
        var p = cellCenter(sonar.hintPath[i].r, sonar.hintPath[i].c);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
      ctx.setLineDash([]);

      // Directional dots along suggested steps
      ctx.fillStyle = 'rgba(125, 211, 252, ' + alpha.toFixed(3) + ')';
      for (var j = 1; j < sonar.hintPath.length; j++) {
        var dot = cellCenter(sonar.hintPath[j].r, sonar.hintPath[j].c);
        ctx.beginPath();
        ctx.arc(dot.x, dot.y, Math.max(1.8, cellSize * 0.11), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Expanding Sonar Wavefront Rings
    for (var wIdx = 0; wIdx < sonar.waves.length; wIdx++) {
      var wv = sonar.waves[wIdx];
      var fade = Math.max(0, 1 - wv.radius / wv.maxRadius);
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, ' + (fade * 0.72).toFixed(3) + ')';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(wv.x, wv.y, wv.radius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(6, 214, 160, ' + (fade * 0.32).toFixed(3) + ')';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(wv.x, wv.y, Math.max(1, wv.radius - 6), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Landmark Radar Echo Rings (visible even above fog)
    for (var lpIdx = 0; lpIdx < sonar.landmarkPings.length; lpIdx++) {
      var ping = sonar.landmarkPings[lpIdx];
      var progress = 1 - ping.life / ping.maxLife;
      var rad = cellSize * (0.35 + progress * 0.95);
      ctx.save();
      ctx.strokeStyle = ping.color;
      ctx.globalAlpha = Math.max(0, 1 - progress);
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(ping.x, ping.y, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawPlayerAndParticles(playerPos) {
    var bumpOffset = 0;
    if (player.bumpTimer > 0) {
      bumpOffset = Math.sin((player.bumpTimer / 0.14) * Math.PI) * cellSize * 0.16;
    }
    var px = playerPos.x + player.bumpDc * bumpOffset;
    var py = playerPos.y + player.bumpDr * bumpOffset;

    var psize = cellSize * 0.52;
    ctx.save();
    ctx.fillStyle = 'rgba(6, 214, 160, 0.25)';
    ctx.beginPath();
    ctx.arc(px, py, cellSize * 0.42, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = COLOR_PLAYER;
    ctx.fillRect(px - psize * 0.5, py - psize * 0.5, psize, psize);

    ctx.fillStyle = '#d1fae5';
    ctx.fillRect(px - psize * 0.2, py - psize * 0.2, psize * 0.4, psize * 0.4);
    ctx.restore();

    for (var i = 0; i < particles.length; i++) {
      var pt = particles[i];
      ctx.save();
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function draw(nowMs) {
    if (!maze) return;
    var nowSec = (nowMs || performance.now()) * 0.001;

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.scale(renderScale, renderScale);

    // 1. O(1) Offscreen Static Wall Cache
    ctx.drawImage(wallCacheCanvas, 0, 0, LOGICAL_SIZE, LOGICAL_SIZE);

    // 2. Ariadne Breadcrumb Trail
    drawBreadcrumbs();

    // 3. Landmarks (Warp Vents, Keycard, Laser Gate, Exit Portal)
    drawLandmarks(nowSec);

    var playerPos = cellCenter(player.vr, player.vc);

    // 4. Twilight Fog (Level 3+)
    drawTwilightFog(playerPos);

    // 5. Sonar Waves, Echo Rings & Hint Chevrons
    drawSonarEffects();

    // 6. Player Core & Particles
    drawPlayerAndParticles(playerPos);

    ctx.restore();
  }

  // --- Main Loop ---
  function loop(now) {
    if (!lastTime) lastTime = now;
    var dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    update(dt);
    draw(now);

    if (isPlaying || particles.length > 0) {
      frameId = requestAnimationFrame(loop);
    } else {
      frameId = null;
    }
  }

  function startLoop() {
    if (!frameId) {
      lastTime = performance.now();
      frameId = requestAnimationFrame(loop);
    }
  }

  // --- Screen & Level Lifecycle ---
  function showScreen(screenEl) {
    document.querySelectorAll('.screen').forEach(function (s) {
      s.classList.remove('screen--active');
    });
    if (screenEl) screenEl.classList.add('screen--active');
  }

  function hideScreens() {
    document.querySelectorAll('.screen').forEach(function (s) {
      s.classList.remove('screen--active');
    });
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
  }

  function resetResetButton() {
    if (resetConfirmTimer) {
      clearTimeout(resetConfirmTimer);
      resetConfirmTimer = null;
    }
    if (btnReset) {
      btnReset.dataset.confirm = '';
      btnReset.textContent = 'Reset Progress';
      btnReset.classList.remove('btn--danger');
    }
  }

  function updateStartScreenSummary() {
    var highest = getHighestLevel();
    var stats = loadBestStats();
    if (startLevelText) {
      startLevelText.textContent = 'Resume from Level ' + highest;
    }
    if (startStatsText) {
      var clearedLabel = stats.totalCleared === 1 ? '1 Maze' : stats.totalCleared + ' Mazes';
      startStatsText.textContent = 'Cleared: ' + clearedLabel + ' · Peak Size: ' + getGridSize(highest) + '×' + getGridSize(highest);
    }
  }

  function startLevel() {
    var size = getGridSize(currentLevel);
    maze = new Maze(size);
    maze.generate();

    exitPos = { r: size - 1, c: size - 1 };
    hasFog = currentLevel >= 3;
    populateLandmarks(currentLevel);

    player = {
      r: 0,
      c: 0,
      fromR: 0,
      fromC: 0,
      vr: 0,
      vc: 0,
      moveTimer: 0,
      moveDuration: STEP_DURATION_NORMAL,
      moving: false,
      bumpDr: 0,
      bumpDc: 0,
      bumpTimer: 0
    };

    steps = 0;
    elapsedTime = 0;
    lastWarpedCell = null;
    heldDirs = [];
    holdElapsed = 0;
    glideDir = null;
    queuedDir = null;

    visitedCells = new Map();
    traversedEdges = new Map();
    recordCellVisit(0, 0);

    sonar.cooldown = 0;
    sonar.waves = [];
    sonar.hintPath = [];
    sonar.hintTimer = 0;
    sonar.fogRevealTimer = 0;
    sonar.landmarkPings = [];
    particles = [];

    cellSize = INNER_SIZE / size;
    resizeCanvas();

    hideScreens();
    resetResetButton();
    isPlaying = true;
    updateHUD();

    if (currentLevel === 3) {
      showToast('Twilight Fog Active — Use Sonar (Space) to Ping', 'cyan');
    } else if (currentLevel === 4) {
      showToast('Find the Cyan Keycard & Warp Vents!', 'cyan');
    } else if (currentLevel === 7) {
      showToast('Dual Warp Vents & Laser Gate Online!', 'violet');
    }

    startLoop();
  }

  function levelComplete() {
    isPlaying = false;
    heldDirs = [];
    holdElapsed = 0;
    glideDir = null;
    queuedDir = null;

    var ep = cellCenter(exitPos.r, exitPos.c);
    spawnParticles(ep.x, ep.y, COLOR_EXIT, 26, 1.3);
    spawnParticles(ep.x, ep.y, COLOR_PLAYER, 16, 1.1);
    if (window.PMAudio) {
      window.PMAudio.levelComplete();
    }

    var completedLevel = currentLevel;
    var stats = loadBestStats();
    var lvlKey = String(completedLevel);
    var prevBestTime = stats.bestTimes[lvlKey];
    var prevBestSteps = stats.bestSteps[lvlKey];
    var isNewBest = false;

    if (typeof prevBestTime !== 'number' || elapsedTime < prevBestTime) {
      stats.bestTimes[lvlKey] = Number(elapsedTime.toFixed(2));
      isNewBest = true;
    }
    if (typeof prevBestSteps !== 'number' || steps < prevBestSteps) {
      stats.bestSteps[lvlKey] = steps;
      isNewBest = true;
    }
    stats.totalCleared += 1;
    saveBestStats(stats);

    currentLevel++;
    saveHighestLevel(currentLevel);

    if (completeTitle) {
      completeTitle.textContent = 'Level ' + completedLevel + ' Complete!';
    }
    if (completeLevelText) {
      completeLevelText.textContent = 'Next: Level ' + currentLevel + ' (' + getGridSize(currentLevel) + '×' + getGridSize(currentLevel) + ')';
    }
    if (statTime) statTime.textContent = formatTime(elapsedTime);
    if (statSteps) statSteps.textContent = String(steps);
    if (statOptimal) statOptimal.textContent = optimalSteps > 0 ? String(optimalSteps) : '--';
    if (statBestBadge) {
      statBestBadge.classList.toggle('best-badge--hidden', !isNewBest);
    }

    if (completeUnlockHint) {
      if (currentLevel === 3) {
        completeUnlockHint.textContent = 'Next Unlock: Twilight Fog — Use Sonar Pulse (Space) to illuminate the labyrinth!';
        completeUnlockHint.classList.remove('unlock-hint--hidden');
      } else if (currentLevel === 4) {
        completeUnlockHint.textContent = 'Next Unlock: Data Keycard, Locked Laser Gate & Linked Warp Vents!';
        completeUnlockHint.classList.remove('unlock-hint--hidden');
      } else if (currentLevel === 7) {
        completeUnlockHint.textContent = 'Next Unlock: Dual Linked Warp Vent Networks!';
        completeUnlockHint.classList.remove('unlock-hint--hidden');
      } else {
        completeUnlockHint.classList.add('unlock-hint--hidden');
      }
    }

    updateHUD();
    showScreen(screenComplete);
    startLoop();
  }

  function initGame() {
    currentLevel = getHighestLevel();
    maze = new Maze(getGridSize(currentLevel));
    maze.generate();
    exitPos = { r: maze.size - 1, c: maze.size - 1 };
    player.r = 0;
    player.c = 0;
    player.vr = 0;
    player.vc = 0;
    cellSize = INNER_SIZE / maze.size;

    syncMuteUI();
    updateStartScreenSummary();
    resizeCanvas();
    updateHUD();
    draw(performance.now());
    showScreen(screenStart);
  }

  // --- Input Bindings ---
  function keyToDir(key) {
    if (key === 'ArrowUp' || key === 'w' || key === 'W') return 'up';
    if (key === 'ArrowRight' || key === 'd' || key === 'D') return 'right';
    if (key === 'ArrowDown' || key === 's' || key === 'S') return 'down';
    if (key === 'ArrowLeft' || key === 'a' || key === 'A') return 'left';
    return null;
  }

  window.addEventListener('keydown', function (e) {
    if (e.key === 'm' || e.key === 'M') {
      e.preventDefault();
      toggleMute();
      return;
    }

    if (e.code === 'Space' || e.key === ' ') {
      if (isPlaying) {
        e.preventDefault();
        if (!e.repeat) triggerSonar();
        return;
      }
      if (screenStart.classList.contains('screen--active')) {
        e.preventDefault();
        currentLevel = getHighestLevel();
        startLevel();
        return;
      }
      if (screenComplete.classList.contains('screen--active')) {
        e.preventDefault();
        startLevel();
        return;
      }
    }

    if (e.key === 'Enter' && !isPlaying) {
      if (screenStart.classList.contains('screen--active')) {
        e.preventDefault();
        currentLevel = getHighestLevel();
        startLevel();
        return;
      }
      if (screenComplete.classList.contains('screen--active')) {
        e.preventDefault();
        startLevel();
        return;
      }
    }

    if ((e.key === 'r' || e.key === 'R') && isPlaying && !e.repeat) {
      e.preventDefault();
      startLevel();
      return;
    }

    if (!isPlaying) return;

    var dir = keyToDir(e.key);
    if (!dir) return;
    e.preventDefault();
    if (e.repeat) return;

    if (e.shiftKey) {
      startCorridorGlide(dir);
      return;
    }

    glideDir = null;
    holdElapsed = 0;
    heldDirs = heldDirs.filter(function (d) { return d !== dir; });
    heldDirs.push(dir);
    if (player.moving) {
      queuedDir = dir;
    } else {
      advanceOneStep(dir, false);
    }
  });

  window.addEventListener('keyup', function (e) {
    var dir = keyToDir(e.key);
    if (!dir) return;
    var prevTop = heldDirs[heldDirs.length - 1];
    heldDirs = heldDirs.filter(function (d) { return d !== dir; });
    if (heldDirs.length === 0 || heldDirs[heldDirs.length - 1] !== prevTop) {
      holdElapsed = 0;
    }
  });

  window.addEventListener('blur', function () {
    heldDirs = [];
    holdElapsed = 0;
  });

  // Canvas Touch Swipe -> Smart Corridor Glide
  var touchStartX = 0;
  var touchStartY = 0;

  canvas.addEventListener('touchstart', function (e) {
    if (!isPlaying || !e.changedTouches.length) return;
    touchStartX = e.changedTouches[0].clientX;
    touchStartY = e.changedTouches[0].clientY;
    e.preventDefault();
  }, { passive: false });

  canvas.addEventListener('touchmove', function (e) {
    if (isPlaying) e.preventDefault();
  }, { passive: false });

  canvas.addEventListener('touchend', function (e) {
    if (!isPlaying || !e.changedTouches.length) return;
    var dx = e.changedTouches[0].clientX - touchStartX;
    var dy = e.changedTouches[0].clientY - touchStartY;

    if (Math.abs(dx) > Math.abs(dy)) {
      if (Math.abs(dx) > SWIPE_THRESHOLD) {
        startCorridorGlide(dx > 0 ? 'right' : 'left');
      }
    } else if (Math.abs(dy) > SWIPE_THRESHOLD) {
      startCorridorGlide(dy > 0 ? 'down' : 'up');
    }
  });

  // Mobile D-Pad: quick tap glides, hold steps continuously
  if (mobileControls) {
    mobileControls.querySelectorAll('.dpad-btn').forEach(function (btn) {
      var downAt = 0;
      var activePointerId = null;

      btn.addEventListener('pointerdown', function (e) {
        if (!isPlaying) return;
        e.preventDefault();
        var dir = btn.getAttribute('data-dir');
        if (!dir) return;
        activePointerId = e.pointerId;
        downAt = performance.now();
        btn.classList.add('is-active');
        glideDir = null;
        holdElapsed = 0;
        heldDirs = heldDirs.filter(function (d) { return d !== dir; });
        heldDirs.push(dir);
        if (player.moving) queuedDir = dir;
        else advanceOneStep(dir, false);
      });

      function releaseBtn(e) {
        if (activePointerId !== e.pointerId) return;
        activePointerId = null;
        var dir = btn.getAttribute('data-dir');
        btn.classList.remove('is-active');
        var prevTop = heldDirs[heldDirs.length - 1];
        heldDirs = heldDirs.filter(function (d) { return d !== dir; });
        if (heldDirs.length === 0 || heldDirs[heldDirs.length - 1] !== prevTop) {
          holdElapsed = 0;
        }
        if (isPlaying && performance.now() - downAt < 220 && dir) {
          glideDir = dir;
        }
      }

      btn.addEventListener('pointerup', releaseBtn);
      btn.addEventListener('pointercancel', releaseBtn);
      btn.addEventListener('pointerleave', releaseBtn);
    });
  }

  // Button Events
  if (btnMute) {
    btnMute.addEventListener('click', toggleMute);
  }
  if (btnSonar) {
    btnSonar.addEventListener('click', function () {
      triggerSonar();
    });
  }
  if (btnMobileSonar) {
    btnMobileSonar.addEventListener('click', function () {
      triggerSonar();
    });
  }

  btnStart.addEventListener('click', function () {
    if (window.PMAudio) window.PMAudio.uiClick();
    currentLevel = getHighestLevel();
    startLevel();
  });

  btnReset.addEventListener('click', function () {
    if (btnReset.dataset.confirm !== 'true') {
      btnReset.dataset.confirm = 'true';
      btnReset.textContent = 'Confirm Reset?';
      btnReset.classList.add('btn--danger');
      if (resetConfirmTimer) clearTimeout(resetConfirmTimer);
      resetConfirmTimer = setTimeout(resetResetButton, 3000);
      return;
    }

    try {
      localStorage.removeItem(LEVEL_KEY);
      localStorage.removeItem(LEGACY_LEVEL_KEY);
      localStorage.removeItem(STATS_KEY);
    } catch (e) {}
    currentLevel = 1;
    resetResetButton();
    updateStartScreenSummary();
    if (window.PMAudio) window.PMAudio.uiClick();
    startLevel();
  });

  btnNext.addEventListener('click', function () {
    if (window.PMAudio) window.PMAudio.uiClick();
    startLevel();
  });

  if (btnReplay) {
    btnReplay.addEventListener('click', function () {
      if (window.PMAudio) window.PMAudio.uiClick();
      currentLevel = Math.max(1, currentLevel - 1);
      startLevel();
    });
  }

  window.addEventListener('resize', function () {
    resizeCanvas();
    if (!isPlaying) draw(performance.now());
  });

  // --- Boot ---
  initGame();
})();
