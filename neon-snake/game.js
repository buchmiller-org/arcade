/**
 * Neon Snake — Core Game Controller
 * Exposed as window.NS.Game.
 *
 * Features:
 *   - 2-input FIFO direction queue preventing dropped rapid orthogonal turns
 *   - 4 distinct modes: Classic, Solid Walls, Portal Grid, Speed Blitz
 *   - Combo multiplier chain timer (up to 8x) + Overclock Gold & Phase Shield pickups
 *   - Sub-tick smooth interpolation & HiDPI canvas scaling via NS.Renderer
 *   - Speed-reactive pulsing synth beat & procedural SFX via NS.Audio
 *   - Guarded localStorage persistence under `arcade.neon-snake.high-scores`
 */
(function () {
  'use strict';

  const NS = (window.NS = window.NS || {});
  const { Audio, Renderer } = NS;
  const { GRID_COUNT, CELL, WORLD_SIZE } = Renderer;

  const KEY_HIGH_SCORES = 'arcade.neon-snake.high-scores';
  const KEY_LEGACY_HIGH = 'arcade.neon-snake.high-score';
  const KEY_OLD_LEGACY = 'neonSnakeHigh';

  const COMBO_WINDOW = 4.2; // seconds to sustain/advance combo
  const MAX_COMBO = 8;
  const BONUS_TTL = 7.5; // seconds before bonus orb expires
  const PHASE_GRACE_DURATION = 1.5;

  const MODES = {
    classic: {
      id: 'classic',
      name: 'Classic',
      desc: 'Wrap-around grid. Eat fast to chain combos and grab Overclock Gold & Phase Shield orbs.',
      baseSpeed: 135,
      minSpeed: 58,
      speedStep: 2.5,
      basePoints: 10,
      wrap: true,
      timed: false,
      bonusEvery: 3,
      obstacles: [],
    },
    walls: {
      id: 'walls',
      name: 'Solid Walls',
      desc: 'Lethal perimeter and interior barriers. High-stakes routing with 15 pts base food value.',
      baseSpeed: 132,
      minSpeed: 56,
      speedStep: 2.5,
      basePoints: 15,
      wrap: false,
      timed: false,
      bonusEvery: 3,
      obstacles: [
        { x: 4, y: 4 },
        { x: 5, y: 4 },
        { x: 14, y: 4 },
        { x: 15, y: 4 },
        { x: 4, y: 15 },
        { x: 5, y: 15 },
        { x: 14, y: 15 },
        { x: 15, y: 15 },
      ],
    },
    portal: {
      id: 'portal',
      name: 'Portal Grid',
      desc: 'Wrap-around grid with 2 linked warp portal pairs that relocate every 5 foods eaten.',
      baseSpeed: 130,
      minSpeed: 55,
      speedStep: 2.5,
      basePoints: 12,
      wrap: true,
      timed: false,
      bonusEvery: 3,
      portalShiftEvery: 5,
      obstacles: [],
    },
    blitz: {
      id: 'blitz',
      name: 'Speed Blitz',
      desc: '60s adrenaline sprint! Fast pace, +2.0s per food, +5.0s per Overclock Gold, frequent orbs.',
      baseSpeed: 92,
      minSpeed: 46,
      speedStep: 2.0,
      basePoints: 15,
      wrap: true,
      timed: true,
      startTime: 60.0,
      foodTimeBonus: 2.0,
      goldTimeBonus: 5.0,
      bonusEvery: 2,
      obstacles: [],
    },
  };

  const MODE_ORDER = ['classic', 'walls', 'portal', 'blitz'];

  // ─── Guarded Storage ────────────────────────────────────────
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

  function loadHighScores() {
    const out = { classic: 0, walls: 0, portal: 0, blitz: 0 };
    const saved = Store.read(KEY_HIGH_SCORES, null);
    if (saved && typeof saved === 'object') {
      for (const id of MODE_ORDER) {
        const val = Number(saved[id]);
        if (Number.isFinite(val) && val > 0) out[id] = Math.floor(val);
      }
    }
    try {
      const legacyA = parseInt(window.localStorage.getItem(KEY_LEGACY_HIGH) || '0', 10) || 0;
      const legacyB = parseInt(window.localStorage.getItem(KEY_OLD_LEGACY) || '0', 10) || 0;
      out.classic = Math.max(out.classic, legacyA, legacyB);
    } catch (e) {
      // Ignore storage access failures
    }
    return out;
  }

  function saveHighScores(scores) {
    Store.write(KEY_HIGH_SCORES, scores);
    try {
      window.localStorage.setItem(KEY_LEGACY_HIGH, String(scores.classic || 0));
    } catch (e) {
      // Ignore storage access failures
    }
  }

  // ─── DOM References ─────────────────────────────────────────
  const $ = (id) => document.getElementById(id);
  const canvas = $('game-canvas');
  const ctx = canvas.getContext('2d');
  const wrapEl = $('canvas-wrap');
  const gamePageEl = document.querySelector('.game-page');
  const headerEl = document.querySelector('.arcade-header');
  const modeBarEl = document.querySelector('.mode-bar');
  const hudEl = document.querySelector('.hud');
  const hintEl = document.querySelector('.controls-hint');
  const mobileControlsEl = $('mobile-controls');

  const startOvl = $('overlay-start');
  const gameoverOvl = $('overlay-gameover');
  const startModeNameE = $('start-mode-name');
  const startModeDescE = $('start-mode-desc');
  const gameoverTitleE = $('gameover-title');
  const gameoverModeNameE = $('gameover-mode-name');
  const finalScoreE = $('final-score');
  const finalStatsE = $('final-stats');
  const finalHighE = $('final-high');
  const newBestE = $('new-best');

  const hudScore = $('hud-score');
  const hudHigh = $('hud-high');
  const hudComboWrap = $('hud-combo-wrap');
  const hudCombo = $('hud-combo');
  const hudComboFill = $('hud-combo-fill');
  const hudShield = $('hud-shield');
  const hudTimer = $('hud-timer');

  const muteBtn = $('mute-btn');
  const restartBtn = $('restart-btn');
  const startBtn = $('btn-start');
  const retryBtn = $('btn-retry');

  // ─── Game State ─────────────────────────────────────────────
  let highScores = loadHighScores();
  let mode = 'classic';
  let gameState = 'start'; // 'start' | 'playing' | 'gameover'
  let gameOverAt = 0;

  let scale = 1;
  let snake = [];
  let prevSnake = [];
  let dir = { x: 1, y: 0 };
  let dirQueue = [];
  let food = { x: 15, y: 10, hue: 0, age: 0 };
  let bonusOrb = null;
  let portals = [];
  let obstacleSet = new Set();

  let score = 0;
  let speed = MODES.classic.baseSpeed;
  let combo = 1;
  let maxCombo = 1;
  let comboTimer = 0;
  let foodsEaten = 0;
  let stepCount = 0;
  let shieldCharges = 0;
  let phaseGraceTimer = 0;
  let blitzTimer = 0;

  let tickAccum = 0;
  let lastFrameTs = 0;

  // ─── Responsive HiDPI Canvas Sizing ─────────────────────────
  function resize() {
    const mobileVisible =
      mobileControlsEl && window.getComputedStyle(mobileControlsEl).display !== 'none';
    const dpadH = mobileVisible ? (mobileControlsEl.offsetHeight || 116) + 12 : 0;
    const headerH = headerEl ? headerEl.offsetHeight : 54;
    const modeBarH = modeBarEl ? modeBarEl.offsetHeight : 38;
    const hudH = hudEl ? hudEl.offsetHeight : 38;
    const hintH = hintEl && window.getComputedStyle(hintEl).display !== 'none' ? (hintEl.offsetHeight || 20) + 8 : 0;
    const pagePad = gamePageEl ? 48 : 48;

    const availW = Math.max(240, Math.min(window.innerWidth - 24, 660));
    const availH = Math.max(240, window.innerHeight - headerH - modeBarH - hudH - dpadH - hintH - pagePad);
    const cssSide = Math.max(240, Math.min(availW, availH, 620));

    wrapEl.style.width = cssSide + 'px';
    wrapEl.style.height = cssSide + 'px';

    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(cssSide * dpr));
    canvas.height = Math.max(1, Math.round(cssSide * dpr));
    scale = canvas.width / WORLD_SIZE;
  }

  // ─── Mode Helpers ───────────────────────────────────────────
  function modeCfg() {
    return MODES[mode] || MODES.classic;
  }

  function rebuildObstacleSet() {
    obstacleSet = new Set();
    for (const ob of modeCfg().obstacles) {
      obstacleSet.add(ob.x + ',' + ob.y);
    }
  }

  function isCellBlocked(x, y, extraSet) {
    const key = x + ',' + y;
    if (obstacleSet.has(key)) return true;
    if (extraSet && extraSet.has(key)) return true;
    for (const s of snake) {
      if (s.x === x && s.y === y) return true;
    }
    if (food && food.x === x && food.y === y) return true;
    if (bonusOrb && bonusOrb.x === x && bonusOrb.y === y) return true;
    for (const pair of portals) {
      if ((pair.a.x === x && pair.a.y === y) || (pair.b.x === x && pair.b.y === y)) {
        return true;
      }
    }
    return false;
  }

  function findFreeCell(minMargin, avoidHeadDist, extraSet) {
    const margin = minMargin || 0;
    const span = GRID_COUNT - margin * 2;
    const head = snake[0];
    for (let attempt = 0; attempt < 250; attempt++) {
      const x = margin + Math.floor(Math.random() * span);
      const y = margin + Math.floor(Math.random() * span);
      if (isCellBlocked(x, y, extraSet)) continue;
      if (avoidHeadDist && head) {
        const dist = Math.abs(x - head.x) + Math.abs(y - head.y);
        if (dist < avoidHeadDist) continue;
      }
      return { x, y };
    }
    // Fallback deterministic scan
    for (let x = margin; x < GRID_COUNT - margin; x++) {
      for (let y = margin; y < GRID_COUNT - margin; y++) {
        if (!isCellBlocked(x, y, extraSet)) return { x, y };
      }
    }
    return { x: 1, y: 1 };
  }

  function placeFood() {
    const pos = findFreeCell(0, 0);
    food = {
      x: pos.x,
      y: pos.y,
      hue: Math.random() > 0.5 ? 0 : 1,
      age: 0,
    };
  }

  function placeBonusOrb() {
    const pos = findFreeCell(1, 3);
    const type = shieldCharges < 2 && Math.random() < 0.42 ? 'shield' : 'gold';
    bonusOrb = {
      x: pos.x,
      y: pos.y,
      type,
      ttl: BONUS_TTL,
      maxTtl: BONUS_TTL,
      age: 0,
    };
  }

  function placePortals() {
    portals = [];
    if (mode !== 'portal') return;
    const pairColors = ['#38bdf8', '#a855f7'];
    const used = new Set();

    for (let i = 0; i < pairColors.length; i++) {
      const a = findFreeCell(2, 4, used);
      used.add(a.x + ',' + a.y);

      let b = findFreeCell(2, 4, used);
      for (let retry = 0; retry < 30; retry++) {
        if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) >= 7) break;
        b = findFreeCell(2, 4, used);
      }
      used.add(b.x + ',' + b.y);
      portals.push({ a, b, color: pairColors[i] });
    }
  }

  // ─── Init / Reset ───────────────────────────────────────────
  function initGame() {
    const cfg = modeCfg();
    const mid = Math.floor(GRID_COUNT / 2);
    snake = [
      { x: mid, y: mid },
      { x: mid - 1, y: mid },
      { x: mid - 2, y: mid },
    ];
    prevSnake = snake.map((s) => ({ x: s.x, y: s.y }));
    dir = { x: 1, y: 0 };
    dirQueue = [];

    score = 0;
    speed = cfg.baseSpeed;
    combo = 1;
    maxCombo = 1;
    comboTimer = 0;
    foodsEaten = 0;
    stepCount = 0;
    shieldCharges = 0;
    phaseGraceTimer = 0;
    blitzTimer = cfg.timed ? cfg.startTime : 0;
    tickAccum = 0;
    bonusOrb = null;
    food = null;
    portals = [];

    rebuildObstacleSet();
    Renderer.resetFX();
    if (mode === 'portal') placePortals();
    placeFood();
    syncModeUI();
    updateHUD();
  }

  // ─── Input Queue (2-Step FIFO) ──────────────────────────────
  function enqueueDir(next) {
    if (!next) return;
    const last = dirQueue.length > 0 ? dirQueue[dirQueue.length - 1] : dir;
    if (next.x === last.x && next.y === last.y) return;
    if (next.x === -last.x && next.y === -last.y) return;
    if (dirQueue.length >= 2) return;
    dirQueue.push({ x: next.x, y: next.y });
    Audio.turn();
  }

  // ─── Portal Lookup ──────────────────────────────────────────
  function findPortalExit(x, y) {
    for (const pair of portals) {
      if (pair.a.x === x && pair.a.y === y) {
        return { x: pair.b.x, y: pair.b.y, color: pair.color };
      }
      if (pair.b.x === x && pair.b.y === y) {
        return { x: pair.a.x, y: pair.a.y, color: pair.color };
      }
    }
    return null;
  }

  function bodyContains(x, y, ignoreTail) {
    const limit = ignoreTail ? snake.length - 1 : snake.length;
    for (let i = 0; i < limit; i++) {
      if (snake[i].x === x && snake[i].y === y) return true;
    }
    return false;
  }

  // ─── Game Tick ──────────────────────────────────────────────
  function tick() {
    const cfg = modeCfg();
    prevSnake = snake.map((s) => ({ x: s.x, y: s.y }));

    if (dirQueue.length > 0) {
      dir = dirQueue.shift();
    }

    stepCount++;
    Audio.beat(stepCount, speed);
    Renderer.triggerBeatPulse(0.65);

    let nx = snake[0].x + dir.x;
    let ny = snake[0].y + dir.y;

    let hitWall = false;
    if (cfg.wrap) {
      nx = (nx + GRID_COUNT) % GRID_COUNT;
      ny = (ny + GRID_COUNT) % GRID_COUNT;
    } else if (nx < 0 || nx >= GRID_COUNT || ny < 0 || ny >= GRID_COUNT) {
      hitWall = true;
    }

    const hitObstacle = !hitWall && obstacleSet.has(nx + ',' + ny);
    let warped = null;
    if (!hitWall && !hitObstacle && mode === 'portal') {
      const exit = findPortalExit(nx, ny);
      if (exit) {
        warped = {
          entryX: nx * CELL + CELL / 2,
          entryY: ny * CELL + CELL / 2,
          exitX: exit.x * CELL + CELL / 2,
          exitY: exit.y * CELL + CELL / 2,
          color: exit.color,
        };
        nx = exit.x;
        ny = exit.y;
      }
    }

    const willEatFood = !hitWall && !hitObstacle && food && nx === food.x && ny === food.y;
    const willEatBonus = !hitWall && !hitObstacle && bonusOrb && nx === bonusOrb.x && ny === bonusOrb.y;
    const hitSelf = !hitWall && !hitObstacle && bodyContains(nx, ny, !willEatFood);

    const hazardHit = hitWall || hitObstacle || (phaseGraceTimer <= 0 && hitSelf);
    if (hazardHit) {
      // Phase Grace protects against obstacles and self; perimeter wall wraps safely
      if (phaseGraceTimer > 0) {
        if (hitWall) {
          nx = (nx + GRID_COUNT) % GRID_COUNT;
          ny = (ny + GRID_COUNT) % GRID_COUNT;
        }
      } else if (shieldCharges > 0) {
        shieldCharges--;
        phaseGraceTimer = PHASE_GRACE_DURATION;
        if (hitWall) {
          nx = (nx + GRID_COUNT) % GRID_COUNT;
          ny = (ny + GRID_COUNT) % GRID_COUNT;
        }
        const sx = snake[0].x * CELL + CELL / 2;
        const sy = snake[0].y * CELL + CELL / 2;
        Audio.shieldBreak();
        Renderer.addShake(0.45);
        Renderer.spawnShockwave(sx, sy, '#38bdf8', CELL * 3.0, 0.5);
        Renderer.spawnBurst(sx, sy, ['#38bdf8', '#ffffff', '#06d6a0'], 22, 1.1);
        Renderer.spawnFloatingText(sx, sy - 14, 'SHIELD SAVED!', '#38bdf8');
      } else {
        endGame('crashed');
        return;
      }
    }

    snake.unshift({ x: nx, y: ny });

    if (warped) {
      Audio.portalWarp();
      Renderer.spawnShockwave(warped.entryX, warped.entryY, warped.color, CELL * 1.8, 0.35);
      Renderer.spawnShockwave(warped.exitX, warped.exitY, warped.color, CELL * 2.2, 0.42);
      Renderer.spawnBurst(warped.exitX, warped.exitY, [warped.color, '#ffffff'], 12, 0.85);
      Renderer.spawnFloatingText(warped.exitX, warped.exitY - 12, 'WARP!', warped.color);
    }

    if (willEatFood) {
      foodsEaten++;
      combo = comboTimer > 0 ? Math.min(MAX_COMBO, combo + 1) : 1;
      comboTimer = COMBO_WINDOW;
      maxCombo = Math.max(maxCombo, combo);

      const pts = cfg.basePoints * combo;
      score += pts;
      speed = Math.max(cfg.minSpeed, speed - cfg.speedStep);
      if (cfg.timed) {
        blitzTimer = Math.min(99.9, blitzTimer + cfg.foodTimeBonus);
      }

      const fx = nx * CELL + CELL / 2;
      const fy = ny * CELL + CELL / 2;
      const col = food.hue === 0 ? '#f472b6' : '#fb923c';
      Audio.eat(combo, 'food');
      Renderer.spawnBurst(fx, fy, [col, '#06d6a0', '#facc15', '#ffffff'], 18, 1);
      Renderer.spawnShockwave(fx, fy, col, CELL * 2.1, 0.38);
      Renderer.spawnFloatingText(
        fx,
        fy - 10,
        combo > 1 ? `+${pts} x${combo}` : `+${pts}`,
        combo >= 5 ? '#facc15' : '#06d6a0'
      );

      placeFood();

      if (mode === 'portal' && foodsEaten % cfg.portalShiftEvery === 0) {
        placePortals();
        Renderer.spawnFloatingText(WORLD_SIZE / 2, 46, 'PORTALS SHIFTED', '#a855f7');
      }

      if (!bonusOrb && foodsEaten % cfg.bonusEvery === 0) {
        placeBonusOrb();
      }
    } else {
      snake.pop();
    }

    if (willEatBonus && bonusOrb) {
      const bx = nx * CELL + CELL / 2;
      const by = ny * CELL + CELL / 2;
      if (bonusOrb.type === 'gold') {
        combo = Math.min(MAX_COMBO, combo + 1);
        comboTimer = COMBO_WINDOW;
        maxCombo = Math.max(maxCombo, combo);
        const pts = 50 * combo;
        score += pts;
        if (cfg.timed) {
          blitzTimer = Math.min(99.9, blitzTimer + cfg.goldTimeBonus);
        }
        Audio.eat(combo, 'gold');
        Renderer.addShake(0.25);
        Renderer.spawnBurst(bx, by, ['#facc15', '#fb923c', '#ffffff'], 24, 1.2);
        Renderer.spawnShockwave(bx, by, '#facc15', CELL * 2.8, 0.45);
        Renderer.spawnFloatingText(bx, by - 12, `OVERCLOCK +${pts}`, '#facc15');
      } else {
        shieldCharges = Math.min(2, shieldCharges + 1);
        const pts = 25 * combo;
        score += pts;
        comboTimer = Math.max(comboTimer, COMBO_WINDOW * 0.75);
        Audio.shieldPickup();
        Renderer.spawnBurst(bx, by, ['#38bdf8', '#7dd3fc', '#ffffff'], 20, 1.1);
        Renderer.spawnShockwave(bx, by, '#38bdf8', CELL * 2.5, 0.42);
        Renderer.spawnFloatingText(bx, by - 12, 'PHASE SHIELD!', '#38bdf8');
      }
      bonusOrb = null;
    }

    updateHUD();
  }

  // ─── UI & HUD Sync ──────────────────────────────────────────
  function syncMuteUI() {
    if (!muteBtn) return;
    const isMuted = Audio.isMuted();
    muteBtn.classList.toggle('is-muted', isMuted);
    muteBtn.setAttribute('aria-pressed', isMuted ? 'true' : 'false');
    muteBtn.setAttribute('aria-label', isMuted ? 'Unmute audio' : 'Mute audio');
    muteBtn.textContent = isMuted ? '🔇 MUTE' : '🔊 SFX';
  }

  function syncModeUI() {
    const cfg = modeCfg();
    document.querySelectorAll('.mode-btn[data-mode]').forEach((btn) => {
      const active = btn.dataset.mode === mode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    document.querySelectorAll('.mode-pill[data-mode-pick]').forEach((btn) => {
      const active = btn.dataset.modePick === mode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    if (startModeNameE) startModeNameE.textContent = cfg.name + ' Mode';
    if (startModeDescE) startModeDescE.textContent = cfg.desc;
    if (gameoverModeNameE) gameoverModeNameE.textContent = cfg.name + ' Mode';
  }

  function updateHUD() {
    const cfg = modeCfg();
    const best = highScores[mode] || 0;
    hudScore.textContent = `Score: ${score}`;
    hudHigh.textContent = `Best: ${best}`;

    hudCombo.textContent = `x${combo}`;
    const pct = comboTimer > 0 ? Math.max(0, Math.min(100, (comboTimer / COMBO_WINDOW) * 100)) : 0;
    hudComboFill.style.width = pct.toFixed(1) + '%';
    hudComboWrap.classList.toggle('is-hot', combo > 1 && comboTimer > 0);

    if (shieldCharges > 0) {
      hudShield.hidden = false;
      hudShield.textContent = `🛡 x${shieldCharges}`;
    } else {
      hudShield.hidden = true;
    }

    if (cfg.timed) {
      hudTimer.hidden = false;
      hudTimer.textContent = `${Math.max(0, blitzTimer).toFixed(1)}s`;
      hudTimer.classList.toggle('is-low', blitzTimer <= 10);
    } else {
      hudTimer.hidden = true;
      hudTimer.classList.remove('is-low');
    }
  }

  function showOverlay(which) {
    if (which === 'start') {
      startOvl.classList.remove('overlay--hidden');
      startOvl.classList.add('overlay--visible');
      gameoverOvl.classList.remove('overlay--visible');
      gameoverOvl.classList.add('overlay--hidden');
    } else if (which === 'gameover') {
      startOvl.classList.remove('overlay--visible');
      startOvl.classList.add('overlay--hidden');
      gameoverOvl.classList.remove('overlay--hidden');
      gameoverOvl.classList.add('overlay--visible');
    } else {
      startOvl.classList.remove('overlay--visible');
      startOvl.classList.add('overlay--hidden');
      gameoverOvl.classList.remove('overlay--visible');
      gameoverOvl.classList.add('overlay--hidden');
    }
  }

  // ─── Game Flow ──────────────────────────────────────────────
  function selectMode(nextMode) {
    if (!MODES[nextMode]) return;
    mode = nextMode;
    gameState = 'start';
    initGame();
    showOverlay('start');
    resize();
  }

  function startGame() {
    Audio.unlock();
    gameState = 'playing';
    showOverlay('none');
    initGame();
    lastFrameTs = performance.now();
  }

  function endGame(reason) {
    gameState = 'gameover';
    gameOverAt = performance.now();

    const prevBest = highScores[mode] || 0;
    const isNewBest = score > prevBest;
    if (isNewBest) {
      highScores[mode] = score;
      saveHighScores(highScores);
    }

    if (reason === 'timeup') {
      gameoverTitleE.textContent = "Time's Up!";
    } else {
      gameoverTitleE.textContent = 'Game Over';
    }

    const headPx = snake[0]
      ? { x: snake[0].x * CELL + CELL / 2, y: snake[0].y * CELL + CELL / 2 }
      : { x: WORLD_SIZE / 2, y: WORLD_SIZE / 2 };

    Audio.crash();
    Renderer.addShake(0.78);
    Renderer.spawnShockwave(headPx.x, headPx.y, '#f43f5e', CELL * 3.6, 0.6);
    Renderer.spawnBurst(headPx.x, headPx.y, ['#f43f5e', '#f472b6', '#facc15', '#ffffff'], 28, 1.35);

    finalScoreE.textContent = String(score);
    finalStatsE.textContent = `Max Combo x${maxCombo} · ${foodsEaten} Food`;
    finalHighE.textContent = `Best: ${highScores[mode] || 0}`;
    newBestE.hidden = !isNewBest;
    newBestE.classList.toggle('overlay--hidden', !isNewBest);

    syncModeUI();
    showOverlay('gameover');
    updateHUD();
  }

  // ─── Main Loop ──────────────────────────────────────────────
  function loop(ts) {
    requestAnimationFrame(loop);

    if (!lastFrameTs) lastFrameTs = ts;
    const frameDt = Math.min((ts - lastFrameTs) / 1000, 0.1);
    lastFrameTs = ts;

    Renderer.stepFX(frameDt);

    let alpha = 1;
    if (gameState === 'playing') {
      const cfg = modeCfg();

      if (phaseGraceTimer > 0) {
        phaseGraceTimer = Math.max(0, phaseGraceTimer - frameDt);
      }

      if (comboTimer > 0) {
        comboTimer = Math.max(0, comboTimer - frameDt);
        if (comboTimer <= 0) combo = 1;
      }

      if (food) food.age += frameDt;
      if (bonusOrb) {
        bonusOrb.age += frameDt;
        bonusOrb.ttl -= frameDt;
        if (bonusOrb.ttl <= 0) bonusOrb = null;
      }

      if (cfg.timed) {
        blitzTimer -= frameDt;
        if (blitzTimer <= 0) {
          blitzTimer = 0;
          updateHUD();
          endGame('timeup');
        }
      }

      if (gameState === 'playing') {
        tickAccum += frameDt * 1000;
        while (tickAccum >= speed && gameState === 'playing') {
          tickAccum -= speed;
          tick();
        }
        alpha = Math.max(0, Math.min(1, tickAccum / speed));
        updateHUD();
      }
    }

    Renderer.renderScene(ctx, canvas, scale, {
      mode,
      snake,
      prevSnake,
      alpha,
      dir,
      food,
      bonusOrb,
      portals,
      obstacles: modeCfg().obstacles,
      combo,
      shieldCharges,
      phaseGraceTimer,
    });
  }

  // ─── Input Handling ─────────────────────────────────────────
  const DIR_MAP = {
    ArrowUp: { x: 0, y: -1 },
    ArrowDown: { x: 0, y: 1 },
    ArrowLeft: { x: -1, y: 0 },
    ArrowRight: { x: 1, y: 0 },
    w: { x: 0, y: -1 },
    s: { x: 0, y: 1 },
    a: { x: -1, y: 0 },
    d: { x: 1, y: 0 },
    W: { x: 0, y: -1 },
    S: { x: 0, y: 1 },
    A: { x: -1, y: 0 },
    D: { x: 1, y: 0 },
  };

  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const key = e.key;

    if (key === 'm' || key === 'M') {
      e.preventDefault();
      Audio.toggleMute();
      syncMuteUI();
      return;
    }

    if (key === 'r' || key === 'R') {
      e.preventDefault();
      Audio.blip();
      startGame();
      return;
    }

    const d = DIR_MAP[key];
    const isStartKey = key === ' ' || key === 'Enter' || !!d;

    if (gameState === 'start' || gameState === 'gameover') {
      if (!isStartKey) return;
      if (e.target && e.target.closest('button, a') && (key === ' ' || key === 'Enter')) {
        return; // Let focused button handle its own click
      }
      if (gameState === 'gameover' && performance.now() - gameOverAt < 320) {
        return; // Brief guard against stray turn keys right after crashing
      }
      e.preventDefault();
      startGame();
      if (d) enqueueDir(d);
      return;
    }

    if (d) {
      e.preventDefault();
      enqueueDir(d);
    }
  });

  // Mode Bar & Overlay Mode Selectors
  document.querySelectorAll('.mode-btn[data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      Audio.blip();
      selectMode(btn.dataset.mode);
      btn.blur();
    });
  });

  document.querySelectorAll('.mode-pill[data-mode-pick]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      Audio.blip();
      selectMode(btn.dataset.modePick);
      btn.blur();
    });
  });

  if (restartBtn) {
    restartBtn.addEventListener('click', () => {
      Audio.blip();
      startGame();
      restartBtn.blur();
    });
  }

  if (muteBtn) {
    muteBtn.addEventListener('click', () => {
      Audio.toggleMute();
      syncMuteUI();
      muteBtn.blur();
    });
  }

  if (startBtn) {
    startBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      Audio.blip();
      startGame();
      startBtn.blur();
    });
  }

  if (retryBtn) {
    retryBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      Audio.blip();
      startGame();
      retryBtn.blur();
    });
  }

  // Mobile D-pad (unified pointerdown for instant touch/mouse response)
  const DPAD_MAP = {
    up: { x: 0, y: -1 },
    down: { x: 0, y: 1 },
    left: { x: -1, y: 0 },
    right: { x: 1, y: 0 },
  };

  document.querySelectorAll('.mobile-btn[data-dir]').forEach((btn) => {
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      Audio.unlock();
      const d = DPAD_MAP[btn.dataset.dir];
      if (gameState === 'start' || gameState === 'gameover') {
        if (gameState === 'gameover' && performance.now() - gameOverAt < 320) return;
        startGame();
        if (d) enqueueDir(d);
        return;
      }
      if (d) enqueueDir(d);
    });
  });

  // Tap arena overlays to start
  wrapEl.addEventListener('click', (e) => {
    if (e.target && e.target.closest('button, a')) return;
    if (gameState === 'start') {
      startGame();
    } else if (gameState === 'gameover' && performance.now() - gameOverAt >= 320) {
      startGame();
    }
  });

  // Canvas swipe controls
  let touchStartX = 0;
  let touchStartY = 0;
  canvas.addEventListener(
    'touchstart',
    (e) => {
      Audio.unlock();
      if (gameState === 'start' || (gameState === 'gameover' && performance.now() - gameOverAt >= 320)) {
        startGame();
        e.preventDefault();
        return;
      }
      const t = e.touches[0];
      touchStartX = t.clientX;
      touchStartY = t.clientY;
      e.preventDefault();
    },
    { passive: false }
  );

  canvas.addEventListener(
    'touchmove',
    (e) => {
      e.preventDefault();
    },
    { passive: false }
  );

  canvas.addEventListener(
    'touchend',
    (e) => {
      if (gameState !== 'playing') return;
      const t = e.changedTouches[0];
      const dx = t.clientX - touchStartX;
      const dy = t.clientY - touchStartY;
      const minSwipe = 20;
      if (Math.abs(dx) < minSwipe && Math.abs(dy) < minSwipe) return;
      if (Math.abs(dx) > Math.abs(dy)) {
        enqueueDir(dx > 0 ? { x: 1, y: 0 } : { x: -1, y: 0 });
      } else {
        enqueueDir(dy > 0 ? { x: 0, y: 1 } : { x: 0, y: -1 });
      }
    },
    { passive: false }
  );

  window.addEventListener('resize', resize);
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(resize);
  }

  // ─── Boot ───────────────────────────────────────────────────
  syncMuteUI();
  initGame();
  resize();
  requestAnimationFrame(loop);

  NS.Game = {
    MODES,
    selectMode,
    startGame,
    getState: () => ({
      mode,
      gameState,
      score,
      combo,
      shieldCharges,
      highScores: { ...highScores },
    }),
  };
})();
