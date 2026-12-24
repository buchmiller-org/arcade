// ============================================
// Parallax Runner — Fixed-Timestep Engine, Sector Director & HiDPI Renderer
// ============================================

(function () {
  'use strict';

  // --- DOM ---
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const wrap = document.getElementById('canvas-wrap');
  const hudScore = document.getElementById('hud-score');
  const hudLayer = document.getElementById('hud-layer');
  const hudSync = document.getElementById('hud-sync');
  const hudHigh = document.getElementById('hud-high');
  const overlayStart = document.getElementById('overlay-start');
  const overlayPause = document.getElementById('overlay-pause');
  const overlayGameover = document.getElementById('overlay-gameover');
  const finalScoreEl = document.getElementById('final-score');
  const finalHighEl = document.getElementById('final-high');
  const finalShardsEl = document.getElementById('final-shards');
  const finalChainEl = document.getElementById('final-chain');
  const newBestEl = document.getElementById('new-best');
  const btnMute = document.getElementById('btn-mute');
  const mobileControls = document.getElementById('mobile-controls');

  // --- Audio Bridge ---
  const Audio = window.PRAudio || null;

  // --- Logical Canvas & Simulation Constants ---
  const LOGICAL_W = 800;
  const LOGICAL_H = 450;
  const FIXED_DT = 1 / 60;
  const MAX_FRAME_DT = 0.05;

  const STORAGE_HIGH_KEY = 'arcade.parallax-runner.high-score';
  const LEGACY_HIGH_KEY = 'parallax-runner-high';
  const STORAGE_SHARDS_KEY = 'arcade.parallax-runner.best-shards';

  const BASE_SPEED = 245;
  const MAX_EXTRA_SPEED = 250; // ramps toward 495 px/s
  const SPEED_TAU = 78;

  const GRAVITY = 1880;
  const JUMP_VEL = 615;
  const JUMP_BUFFER_TIME = 0.12;
  const MID_AIR_SHIFT_WINDOW = 0.65;
  const SYNC_DECAY_TIME = 4.6;
  const RESTART_LOCKOUT_MS = 550;

  const PLAYER_X = 132;
  const PLAYER_W = 26;
  const PLAYER_H = 38;

  // Depth planes: 0 = FAR, 1 = MID, 2 = NEAR
  const LAYERS = [
    {
      name: 'FAR',
      color: '#a855f7',
      accent: '#38bdf8',
      rgb: '168,85,247',
      speedMult: 0.52,
      scale: 0.72,
      groundY: 304,
      inactiveAlpha: 0.28,
      buildingAlpha: 0.16,
      trackDashGap: 48
    },
    {
      name: 'MID',
      color: '#f472b6',
      accent: '#fda4af',
      rgb: '244,114,182',
      speedMult: 0.76,
      scale: 0.86,
      groundY: 344,
      inactiveAlpha: 0.36,
      buildingAlpha: 0.22,
      trackDashGap: 60
    },
    {
      name: 'NEAR',
      color: '#06d6a0',
      accent: '#67e8f9',
      rgb: '6,214,160',
      speedMult: 1.0,
      scale: 1.0,
      groundY: 386,
      inactiveAlpha: 0.44,
      buildingAlpha: 0.28,
      trackDashGap: 76
    }
  ];

  // --- Guarded Storage Helpers ---
  function readStorage(key, fallback) {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw === null) return fallback;
      const parsed = parseInt(raw, 10);
      return Number.isFinite(parsed) ? parsed : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function writeStorage(key, value) {
    try {
      window.localStorage.setItem(key, String(value));
    } catch (e) {
      // Ignore private browsing or quota errors
    }
  }

  // --- Viewport / HiDPI Transform ---
  let dpr = 1;
  let scaleX = 1;
  let scaleY = 1;

  function resize() {
    const rect = wrap.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    scaleX = rect.width / LOGICAL_W;
    scaleY = rect.height / LOGICAL_H;
  }

  function applyCanvasTransform() {
    ctx.setTransform(scaleX * dpr, 0, 0, scaleY * dpr, 0, 0);
  }

  // --- Persistent Stats ---
  let highScore = Math.max(
    readStorage(STORAGE_HIGH_KEY, 0),
    readStorage(LEGACY_HIGH_KEY, 0)
  );
  let bestShards = readStorage(STORAGE_SHARDS_KEY, 0);

  // --- Game State ---
  let state = 'start'; // start | playing | paused | gameover
  let score = 0;
  let runTime = 0;
  let worldDist = 0;
  let worldSpeed = BASE_SPEED;
  let activeLayer = 1;
  let visualDepth = 1;
  let depthFrom = 1;
  let depthTo = 1;
  let depthTween = 1;
  let gameOverTime = 0;

  // Shards & Sync Multiplier
  let shardsCollected = 0;
  let syncChain = 0;
  let peakSyncMult = 1;
  let syncMult = 1;
  let syncDecayTimer = 0;
  let midAirShiftTimer = 0;

  // Player state (in base units above active plane ground)
  let player = {
    airY: 0,
    vy: 0,
    onGround: true,
    jumpHeld: false,
    jumpBuffer: 0,
    runCycle: 0,
    squashX: 1,
    squashY: 1,
    scarfPhase: 0
  };

  // World entities
  let obstacles = []; // { id, arriveDist, layer, baseW, baseH, type }
  let shards = [];    // { id, arriveDist, layer, airY, isPhaseTarget, collected, pulse }
  let nextWaveDist = 480;
  let directorSafeLayer = 1;
  let waveCount = 0;

  // Background & foreground parallax scenery
  let stars = [];
  let buildings = [[], [], []];
  let fgPillars = [];

  // VFX
  let shiftGhosts = [];  // { x, y, scale, color, alpha }
  let shiftRibbons = []; // { x1, y1, x2, y2, color, alpha }
  let particles = [];    // { x, y, vx, vy, size, color, life, maxLife }
  let popups = [];       // { x, y, vy, text, color, life, maxLife, scale }
  let switchFlash = 0;
  let switchFlashColor = LAYERS[1].color;
  let shakeTime = 0;
  let shakeMag = 0;

  // Input state
  const keys = Object.create(null);

  // Touch state
  let touchStartX = 0;
  let touchStartY = 0;
  let touchStartTime = 0;

  // Loop timing
  let rafId = null;
  let lastFrameTime = 0;
  let accumulator = 0;

  // --- Depth Interpolation Helpers ---
  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function getDifficulty() {
    return Math.min(1, 1 - Math.exp(-runTime / 65));
  }

  function getLayerProp(depthFloat, prop) {
    const clamped = Math.max(0, Math.min(2, depthFloat));
    const i0 = Math.floor(clamped);
    const i1 = Math.min(2, i0 + 1);
    const frac = clamped - i0;
    return lerp(LAYERS[i0][prop], LAYERS[i1][prop], frac);
  }

  function getPlayerScreenRect(depthFloat, airYVal) {
    const d = depthFloat !== undefined ? depthFloat : visualDepth;
    const ay = airYVal !== undefined ? airYVal : player.airY;
    const scale = getLayerProp(d, 'scale');
    const groundY = getLayerProp(d, 'groundY');
    const w = PLAYER_W * scale;
    const h = PLAYER_H * scale;
    const y = groundY - h - ay * scale;
    return { x: PLAYER_X, y: y, w: w, h: h, scale: scale, groundY: groundY };
  }

  function getEntityScreenX(arriveDist, layerIdx) {
    const layer = LAYERS[layerIdx] || LAYERS[1];
    return PLAYER_X + (arriveDist - worldDist) * layer.speedMult;
  }

  // --- Mute UI Sync ---
  function syncMuteUI() {
    if (!btnMute) return;
    const isMuted = Audio ? Audio.isMuted() : false;
    btnMute.textContent = isMuted ? '🔇 Muted' : '🔊 SFX';
    btnMute.classList.toggle('is-muted', isMuted);
    btnMute.setAttribute('aria-pressed', isMuted ? 'true' : 'false');
  }

  // --- Scenery Initialization ---
  function initStars() {
    stars = [];
    for (let i = 0; i < 65; i++) {
      stars.push({
        x: Math.random() * LOGICAL_W,
        y: Math.random() * 270,
        r: Math.random() * 1.4 + 0.5,
        speed: 8 + Math.random() * 18,
        alpha: 0.25 + Math.random() * 0.55,
        twinkle: Math.random() * Math.PI * 2
      });
    }
  }

  function makeBuilding(x, li) {
    const w = 28 + Math.random() * 54;
    const baseH = 42 + li * 22 + Math.random() * (85 + li * 25);
    const hasSpire = Math.random() < 0.35;
    const trimColor = Math.random() < 0.5 ? LAYERS[li].color : LAYERS[li].accent;
    return {
      x: x,
      w: w,
      h: baseH,
      hasSpire: hasSpire,
      spireH: hasSpire ? 12 + Math.random() * 18 : 0,
      trimColor: trimColor,
      winSeed: Math.floor(Math.random() * 997)
    };
  }

  function initBuildings() {
    for (let li = 0; li < 3; li++) {
      buildings[li] = [];
      let x = -20;
      while (x < LOGICAL_W + 180) {
        const b = makeBuilding(x, li);
        buildings[li].push(b);
        x += b.w + 8 + Math.random() * 22;
      }
    }
  }

  function initFgPillars() {
    fgPillars = [];
    let x = 260;
    while (x < LOGICAL_W + 600) {
      fgPillars.push({
        x: x,
        w: 22 + Math.random() * 18,
        topH: 36 + Math.random() * 24
      });
      x += 340 + Math.random() * 260;
    }
  }

  // --- Fair Choreographed Sector Director ---
  function clampLayer(layer) {
    return Math.max(0, Math.min(2, layer | 0));
  }

  function addObstacle(arriveDist, layer, baseW, baseH, type) {
    obstacles.push({
      arriveDist: arriveDist,
      layer: clampLayer(layer),
      baseW: baseW,
      baseH: baseH,
      type: type
    });
  }

  function addShard(arriveDist, layer, airY, isPhaseTarget) {
    shards.push({
      arriveDist: arriveDist,
      layer: clampLayer(layer),
      airY: airY,
      isPhaseTarget: !!isPhaseTarget,
      collected: false,
      pulse: Math.random() * Math.PI * 2
    });
  }

  function pickOtherLayer(excludeLayer, adjacentOnly) {
    if (adjacentOnly) {
      if (excludeLayer === 0) return 1;
      if (excludeLayer === 2) return 1;
      return Math.random() < 0.5 ? 0 : 2;
    }
    const choices = [0, 1, 2].filter(function (l) { return l !== excludeLayer; });
    return choices[Math.floor(Math.random() * choices.length)];
  }

  function spawnNextWave() {
    const diff = getDifficulty();
    const d0 = nextWaveDist;
    const beatGap = lerp(315, 205, diff);
    waveCount++;

    // Choose wave template fairly
    let template;
    if (waveCount === 1) {
      template = 'hurdle';
    } else if (waveCount === 2) {
      template = 'gateShift';
    } else if (waveCount === 3) {
      template = 'phaseLeap';
    } else {
      const roll = Math.random();
      if (roll < 0.24) {
        template = 'hurdle';
      } else if (roll < 0.48) {
        template = 'gateShift';
      } else if (roll < 0.72) {
        template = 'phaseLeap';
      } else if (roll < 0.88) {
        template = 'staircase';
      } else {
        template = diff > 0.22 ? 'rhythmChoice' : 'hurdle';
      }
    }

    if (template === 'hurdle') {
      const isSpike = Math.random() < lerp(0.25, 0.55, diff);
      const baseW = isSpike ? 28 : 34 + Math.random() * 14;
      const baseH = isSpike ? lerp(42, 58, diff) : lerp(28, 44, diff);
      addObstacle(d0, directorSafeLayer, baseW, baseH, isSpike ? 'spike' : 'block');

      // Parabolic shard arc guiding the jump
      addShard(d0 - 38, directorSafeLayer, 44, false);
      addShard(d0 + baseW * 0.4, directorSafeLayer, 82, false);
      addShard(d0 + baseW + 46, directorSafeLayer, 44, false);

      // Ambient non-blocking decoration obstacle on an alternate lane
      const alt = pickOtherLayer(directorSafeLayer, false);
      addObstacle(d0 + 60 + Math.random() * 55, alt, 30, 34, 'block');

      nextWaveDist = d0 + beatGap + 85;
    } else if (template === 'gateShift') {
      const adjacentOnly = diff < 0.45;
      const targetLayer = pickOtherLayer(directorSafeLayer, adjacentOnly);
      for (let li = 0; li < 3; li++) {
        if (li !== targetLayer) {
          addObstacle(d0, li, 30, 124, 'barrier');
        }
      }
      // Guiding shard runway on targetLayer
      addShard(d0 - 45, targetLayer, 26, false);
      addShard(d0 + 15, targetLayer, 26, false);
      addShard(d0 + 75, targetLayer, 26, false);

      directorSafeLayer = targetLayer;
      nextWaveDist = d0 + beatGap + 90;
    } else if (template === 'phaseLeap') {
      // Signature mid-air plane-switch wave!
      const targetLayer = pickOtherLayer(directorSafeLayer, true);
      addObstacle(d0, directorSafeLayer, 32, 34, 'block');
      addObstacle(d0 + 135, directorSafeLayer, 30, 126, 'barrier');

      // Rising shards on origin plane -> apex Phase-Shift Shard on target plane -> landing shards
      addShard(d0 - 25, directorSafeLayer, 38, false);
      addShard(d0 + 15, directorSafeLayer, 76, false);
      addShard(d0 + 78, targetLayer, 84, true);
      addShard(d0 + 148, targetLayer, 40, false);
      addShard(d0 + 212, targetLayer, 24, false);

      directorSafeLayer = targetLayer;
      nextWaveDist = d0 + beatGap + 225;
    } else if (template === 'staircase') {
      let step1;
      let step2;
      if (directorSafeLayer === 0) {
        step1 = 1;
        step2 = 2;
      } else if (directorSafeLayer === 2) {
        step1 = 1;
        step2 = 0;
      } else {
        step1 = Math.random() < 0.5 ? 0 : 2;
        step2 = 1;
      }
      const stepDist = lerp(275, 205, diff);

      // Step 1: block current & far lane, open step1
      for (let li = 0; li < 3; li++) {
        if (li !== step1) addObstacle(d0, li, 28, 122, 'barrier');
      }
      addShard(d0 - 20, step1, 24, false);
      addShard(d0 + 40, step1, 24, false);

      // Step 2: block step1 & other lane, open step2
      const d1 = d0 + stepDist;
      for (let li = 0; li < 3; li++) {
        if (li !== step2) addObstacle(d1, li, 28, 122, 'barrier');
      }
      addShard(d1 - 20, step2, 24, false);
      addShard(d1 + 40, step2, 24, false);

      directorSafeLayer = step2;
      nextWaveDist = d1 + beatGap + 75;
    } else {
      // rhythmChoice: 1 barrier lane, 1 risk-jump spike lane (3 shards), 1 open lane (1 shard)
      const openLane = pickOtherLayer(directorSafeLayer, true);
      const barrierLane = [0, 1, 2].find(function (l) {
        return l !== directorSafeLayer && l !== openLane;
      });
      addObstacle(d0, barrierLane, 30, 124, 'barrier');
      addObstacle(d0 + 10, directorSafeLayer, 28, lerp(44, 56, diff), 'spike');

      // Reward arc on jump lane
      addShard(d0 - 24, directorSafeLayer, 44, false);
      addShard(d0 + 24, directorSafeLayer, 84, true);
      addShard(d0 + 72, directorSafeLayer, 44, false);

      // Safe shard on open lane
      addShard(d0 + 24, openLane, 24, false);

      // Keep directorSafeLayer on either safe lane
      directorSafeLayer = Math.random() < 0.5 ? directorSafeLayer : openLane;
      nextWaveDist = d0 + beatGap + 105;
    }
  }

  function ensureWavesAhead() {
    // 1680 lookahead guarantees even FAR (0.52 speedMult: 132 + 1680*0.52 = 1005 > 800) spawns offscreen
    while (nextWaveDist < worldDist + 1680) {
      spawnNextWave();
    }
  }

  // --- Reset ---
  function resetGame() {
    score = 0;
    runTime = 0;
    worldDist = 0;
    worldSpeed = BASE_SPEED;
    activeLayer = 1;
    visualDepth = 1;
    depthFrom = 1;
    depthTo = 1;
    depthTween = 1;

    shardsCollected = 0;
    syncChain = 0;
    peakSyncMult = 1;
    syncMult = 1;
    syncDecayTimer = 0;
    midAirShiftTimer = 0;

    player = {
      airY: 0,
      vy: 0,
      onGround: true,
      jumpHeld: false,
      jumpBuffer: 0,
      runCycle: 0,
      squashX: 1,
      squashY: 1,
      scarfPhase: 0
    };

    obstacles = [];
    shards = [];
    nextWaveDist = 480;
    directorSafeLayer = 1;
    waveCount = 0;

    shiftGhosts = [];
    shiftRibbons = [];
    particles = [];
    popups = [];
    switchFlash = 0;
    shakeTime = 0;
    shakeMag = 0;

    initStars();
    initBuildings();
    initFgPillars();
    ensureWavesAhead();
    if (Audio) Audio.setDepth(activeLayer);
    updateHUD();
  }

  // --- HUD ---
  function updateHUD() {
    hudScore.textContent = 'Score: ' + Math.floor(score);
    hudLayer.textContent = 'Layer: ' + LAYERS[activeLayer].name;
    hudLayer.style.color = LAYERS[activeLayer].color;
    hudHigh.textContent = 'Best: ' + highScore;

    if (hudSync) {
      hudSync.textContent = '×' + syncMult;
      hudSync.classList.toggle('hud__sync--hot', syncMult >= 2 && syncMult < 4);
      hudSync.classList.toggle('hud__sync--max', syncMult >= 4);
    }
  }

  // --- VFX Spawners ---
  function spawnParticles(x, y, color, count, speedScale) {
    const sp = speedScale || 1;
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const mag = (45 + Math.random() * 145) * sp;
      particles.push({
        x: x,
        y: y,
        vx: Math.cos(ang) * mag,
        vy: Math.sin(ang) * mag - 30,
        size: 2 + Math.random() * 3,
        color: color,
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.6
      });
    }
  }

  function spawnPopup(x, y, text, color, scale) {
    popups.push({
      x: x,
      y: y,
      vy: -46,
      text: text,
      color: color,
      life: 0.78,
      maxLife: 0.78,
      scale: scale || 1
    });
  }

  function triggerShake(mag, time) {
    shakeMag = Math.max(shakeMag, mag);
    shakeTime = Math.max(shakeTime, time);
  }

  // --- Actions ---
  function performJump() {
    player.vy = JUMP_VEL;
    player.onGround = false;
    player.jumpBuffer = 0;
    player.squashX = 0.78;
    player.squashY = 1.24;

    const r = getPlayerScreenRect();
    spawnParticles(r.x + r.w * 0.4, r.groundY, LAYERS[activeLayer].color, 6, 0.65);
    if (Audio) Audio.jump(activeLayer);
  }

  function performPlaneShift(dir) {
    const nextLayer = activeLayer + dir;
    if (nextLayer < 0 || nextLayer > 2 || nextLayer === activeLayer) return;

    const prevLayer = activeLayer;
    const oldRect = getPlayerScreenRect(visualDepth, player.airY);
    activeLayer = nextLayer;
    depthFrom = visualDepth;
    depthTo = activeLayer;
    depthTween = 0;

    const newRect = getPlayerScreenRect(activeLayer, player.airY);
    const midAir = !player.onGround && player.airY > 14;
    if (midAir) {
      midAirShiftTimer = MID_AIR_SHIFT_WINDOW;
    }

    // Z-depth zoom ribbon & 4 fading ghost afterimages
    shiftRibbons.push({
      x1: oldRect.x + oldRect.w * 0.5,
      y1: oldRect.y + oldRect.h * 0.5,
      x2: newRect.x + newRect.w * 0.5,
      y2: newRect.y + newRect.h * 0.5,
      color: LAYERS[activeLayer].color,
      alpha: 0.95
    });

    for (let i = 0; i < 4; i++) {
      const f = i / 4;
      const gDepth = lerp(prevLayer, activeLayer, f);
      const gr = getPlayerScreenRect(gDepth, player.airY);
      shiftGhosts.push({
        x: gr.x,
        y: gr.y,
        w: gr.w,
        h: gr.h,
        color: LAYERS[activeLayer].color,
        alpha: 0.55 - i * 0.1
      });
    }

    switchFlash = 1;
    switchFlashColor = LAYERS[activeLayer].color;
    spawnParticles(newRect.x + newRect.w * 0.5, newRect.y + newRect.h * 0.5, LAYERS[activeLayer].color, 7, 0.8);

    if (Audio) Audio.planeShift(prevLayer, activeLayer, midAir);
    updateHUD();
  }

  // --- Simulation Step (Fixed 1/60s) ---
  function updateScenery(dt, speedMultFactor) {
    const effSpeed = worldSpeed * speedMultFactor;

    for (const s of stars) {
      s.x -= s.speed * dt * speedMultFactor;
      s.twinkle += dt * 2.4;
      if (s.x < -6) {
        s.x = LOGICAL_W + 6;
        s.y = Math.random() * 270;
      }
    }

    for (let li = 0; li < 3; li++) {
      const bSpeed = effSpeed * LAYERS[li].speedMult * 0.45;
      const list = buildings[li];
      for (const b of list) {
        b.x -= bSpeed * dt;
      }
      while (list.length > 0 && list[0].x + list[0].w < -30) {
        list.shift();
      }
      let last = list[list.length - 1];
      while (!last || last.x + last.w < LOGICAL_W + 140) {
        const nextX = last ? last.x + last.w + 8 + Math.random() * 22 : 0;
        const nb = makeBuilding(nextX, li);
        list.push(nb);
        last = nb;
      }
    }

    const fgSpeed = effSpeed * 1.42;
    for (const p of fgPillars) {
      p.x -= fgSpeed * dt;
    }
    while (fgPillars.length > 0 && fgPillars[0].x + fgPillars[0].w < -40) {
      fgPillars.shift();
    }
    let lastP = fgPillars[fgPillars.length - 1];
    while (!lastP || lastP.x < LOGICAL_W + 300) {
      const nx = (lastP ? lastP.x : LOGICAL_W) + 340 + Math.random() * 260;
      lastP = { x: nx, w: 22 + Math.random() * 18, topH: 36 + Math.random() * 24 };
      fgPillars.push(lastP);
    }
  }

  function updateVfx(dt) {
    if (switchFlash > 0) {
      switchFlash = Math.max(0, switchFlash - dt * 3.8);
    }
    if (shakeTime > 0) {
      shakeTime = Math.max(0, shakeTime - dt);
      if (shakeTime === 0) shakeMag = 0;
    }

    for (let i = shiftGhosts.length - 1; i >= 0; i--) {
      shiftGhosts[i].x -= worldSpeed * 0.35 * dt;
      shiftGhosts[i].alpha -= dt * 3.1;
      if (shiftGhosts[i].alpha <= 0) shiftGhosts.splice(i, 1);
    }

    for (let i = shiftRibbons.length - 1; i >= 0; i--) {
      shiftRibbons[i].alpha -= dt * 3.4;
      if (shiftRibbons[i].alpha <= 0) shiftRibbons.splice(i, 1);
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 260 * dt;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    for (let i = popups.length - 1; i >= 0; i--) {
      const pop = popups[i];
      pop.y += pop.vy * dt;
      pop.life -= dt;
      if (pop.life <= 0) popups.splice(i, 1);
    }
  }

  function stepPlaying(dt) {
    runTime += dt;
    worldSpeed = BASE_SPEED + MAX_EXTRA_SPEED * (1 - Math.exp(-runTime / SPEED_TAU));
    worldDist += worldSpeed * dt;

    const speedNorm = Math.max(0, Math.min(1, (worldSpeed - BASE_SPEED) / MAX_EXTRA_SPEED));
    if (Audio) Audio.tickPulse(dt, speedNorm, activeLayer);

    // Score ticks smoothly with speed & Sync Multiplier
    score += worldSpeed * dt * 0.06 * syncMult;

    // Sync multiplier decay
    if (syncChain > 0) {
      syncDecayTimer -= dt;
      if (syncDecayTimer <= 0) {
        syncChain = Math.max(0, syncChain - 4);
        syncMult = Math.min(5, 1 + Math.floor(syncChain / 4));
        syncDecayTimer = syncChain > 0 ? 1.5 : 0;
      }
    }

    if (midAirShiftTimer > 0) {
      midAirShiftTimer = Math.max(0, midAirShiftTimer - dt);
    }

    // Visual depth tween
    if (depthTween < 1) {
      depthTween = Math.min(1, depthTween + dt / 0.11);
      const ease = 1 - Math.pow(1 - depthTween, 3);
      visualDepth = lerp(depthFrom, depthTo, ease);
    } else {
      visualDepth = activeLayer;
    }

    // Player squash/stretch relax & stride
    player.squashX = lerp(player.squashX, 1, Math.min(1, dt * 15));
    player.squashY = lerp(player.squashY, 1, Math.min(1, dt * 15));
    player.scarfPhase += dt * (10 + speedNorm * 6);
    if (player.onGround) {
      player.runCycle += dt * (12 + speedNorm * 6);
    }

    // Jump buffer & physics
    if (player.jumpBuffer > 0) {
      player.jumpBuffer = Math.max(0, player.jumpBuffer - dt);
      if (player.onGround) {
        performJump();
      }
    }

    if (!player.onGround) {
      player.vy -= GRAVITY * dt;
      player.airY += player.vy * dt;
      if (player.airY <= 0) {
        const impact = Math.abs(player.vy);
        player.airY = 0;
        player.vy = 0;
        player.onGround = true;
        player.squashX = 1.2;
        player.squashY = 0.82;
        if (impact > 240 && Audio) Audio.land(activeLayer);
      }
    }

    // Scenery & wave director
    updateScenery(dt, 1);
    ensureWavesAhead();

    // Cull passed obstacles & shards
    while (obstacles.length > 0 && getEntityScreenX(obstacles[0].arriveDist, obstacles[0].layer) < -140) {
      obstacles.shift();
    }
    while (shards.length > 0 && (shards[0].collected || getEntityScreenX(shards[0].arriveDist, shards[0].layer) < -100)) {
      shards.shift();
    }

    // Active player hitbox in screen space
    const pRect = getPlayerScreenRect(activeLayer, player.airY);
    const pScale = LAYERS[activeLayer].scale;
    const pMarginX = 5 * pScale;
    const pMarginY = 4 * pScale;

    // Collect Sync Shards on active layer
    for (const sh of shards) {
      if (sh.collected || sh.layer !== activeLayer) continue;
      sh.pulse += dt * 4.5;
      const sx = getEntityScreenX(sh.arriveDist, sh.layer);
      const sy = LAYERS[sh.layer].groundY - sh.airY * pScale - 12 * pScale;
      const dx = sx - (pRect.x + pRect.w * 0.5);
      const dy = sy - (pRect.y + pRect.h * 0.5);
      const hitDist = 24 * pScale;
      if (dx * dx + dy * dy <= hitDist * hitDist) {
        sh.collected = true;
        shardsCollected++;
        syncChain++;
        syncMult = Math.min(5, 1 + Math.floor(syncChain / 4));
        if (syncMult > peakSyncMult) peakSyncMult = syncMult;
        syncDecayTimer = SYNC_DECAY_TIME;

        const isPhaseSync = midAirShiftTimer > 0 && (sh.isPhaseTarget || !player.onGround);
        const bonus = (isPhaseSync ? 50 : 25) * syncMult;
        score += bonus;

        if (isPhaseSync) {
          midAirShiftTimer = 0;
          spawnParticles(sx, sy, '#facc15', 14, 1.15);
          spawnPopup(sx, sy - 10, 'PHASE SYNC! +' + bonus, '#facc15', 1.12);
        } else {
          spawnParticles(sx, sy, '#38bdf8', 9, 0.85);
          spawnPopup(sx, sy - 8, '+' + bonus, '#67e8f9', 0.95);
        }

        if (Audio) Audio.shard(syncChain - 1, activeLayer, isPhaseSync);
      }
    }

    // Check collisions with active-layer obstacles
    for (const obs of obstacles) {
      if (obs.layer !== activeLayer) continue;
      const ox = getEntityScreenX(obs.arriveDist, obs.layer);
      const ow = obs.baseW * pScale;
      const oh = obs.baseH * pScale;
      const oy = LAYERS[obs.layer].groundY - oh;

      let hit = false;
      if (obs.type === 'spike') {
        const inset = ow * 0.24;
        hit = (
          pRect.x + pRect.w - pMarginX > ox + inset &&
          pRect.x + pMarginX < ox + ow - inset &&
          pRect.y + pRect.h - pMarginY > oy + oh * 0.28 &&
          pRect.y + pMarginY < LAYERS[obs.layer].groundY
        );
      } else {
        hit = (
          pRect.x + pRect.w - pMarginX > ox + 2 &&
          pRect.x + pMarginX < ox + ow - 2 &&
          pRect.y + pRect.h - pMarginY > oy + 2 &&
          pRect.y + pMarginY < oy + oh
        );
      }

      if (hit) {
        triggerShake(7, 0.25);
        spawnParticles(pRect.x + pRect.w * 0.5, pRect.y + pRect.h * 0.5, LAYERS[activeLayer].color, 22, 1.3);
        gameOver();
        return;
      }
    }

    updateVfx(dt);
    updateHUD();
  }

  function stepIdle(dt) {
    worldDist += 110 * dt;
    player.scarfPhase += dt * 5;
    player.runCycle += dt * 7;
    updateScenery(dt, 0.45);
    updateVfx(dt);
  }

  // --- HiDPI Depth-of-Field Rendering ---
  function drawSkyAndHorizon() {
    const skyGrad = ctx.createLinearGradient(0, 0, 0, LOGICAL_H);
    skyGrad.addColorStop(0, '#040610');
    skyGrad.addColorStop(0.58, '#0b1024');
    skyGrad.addColorStop(0.84, '#130c2a');
    skyGrad.addColorStop(1, '#050811');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Distant cyber-moon / horizon aura behind FAR
    const moonX = 635;
    const moonY = 128;
    const moonAura = ctx.createRadialGradient(moonX, moonY, 8, moonX, moonY, 130);
    moonAura.addColorStop(0, 'rgba(168, 85, 247, 0.28)');
    moonAura.addColorStop(0.45, 'rgba(56, 189, 248, 0.10)');
    moonAura.addColorStop(1, 'rgba(5, 8, 16, 0)');
    ctx.fillStyle = moonAura;
    ctx.fillRect(moonX - 130, moonY - 130, 260, 260);

    ctx.fillStyle = 'rgba(216, 180, 254, 0.14)';
    ctx.beginPath();
    ctx.arc(moonX, moonY, 34, 0, Math.PI * 2);
    ctx.fill();

    // Twinkling stars
    for (const s of stars) {
      const tw = 0.65 + 0.35 * Math.sin(s.twinkle);
      ctx.globalAlpha = s.alpha * tw;
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawBuildings(li, isActive) {
    const layer = LAYERS[li];
    const groundY = layer.groundY;
    ctx.save();
    ctx.globalAlpha = isActive ? layer.buildingAlpha * 1.45 : layer.buildingAlpha * 0.65;

    for (const b of buildings[li]) {
      const bx = b.x;
      const by = groundY - b.h;

      // Building silhouette
      ctx.fillStyle = isActive ? '#151c36' : '#0d1226';
      ctx.fillRect(bx, by, b.w, b.h);

      // Neon rooftop trim
      ctx.fillStyle = b.trimColor;
      ctx.fillRect(bx, by, b.w, isActive ? 2.5 : 1.5);

      if (b.hasSpire) {
        ctx.fillRect(bx + b.w * 0.5 - 1, by - b.spireH, 2, b.spireH);
      }

      // Micro windows
      ctx.fillStyle = isActive ? 'rgba(226, 232, 240, 0.32)' : 'rgba(226, 232, 240, 0.16)';
      const step = li === 0 ? 9 : 11;
      const winSize = li === 0 ? 2 : 3;
      for (let wy = by + 9; wy < groundY - 8; wy += step) {
        for (let wx = bx + 6; wx < bx + b.w - 6; wx += step) {
          if (((wx * 13 + wy * 7 + b.winSeed) % 5) !== 0) {
            ctx.fillRect(wx, wy, winSize, winSize);
          }
        }
      }
    }
    ctx.restore();
  }

  function drawLayerTrack(li, isActive) {
    const layer = LAYERS[li];
    const gy = layer.groundY;

    ctx.save();
    // Subtle dark deck band below each track
    ctx.fillStyle = isActive ? 'rgba(10, 16, 34, 0.72)' : 'rgba(7, 11, 24, 0.45)';
    ctx.fillRect(0, gy, LOGICAL_W, LOGICAL_H - gy);

    // Main horizontal rail
    ctx.strokeStyle = layer.color;
    ctx.globalAlpha = isActive ? 0.95 : 0.3;
    ctx.lineWidth = isActive ? 2.5 : 1.2;
    if (isActive) {
      ctx.shadowColor = layer.color;
      ctx.shadowBlur = 12;
    }
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(LOGICAL_W, gy);
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Scrolling perspective dashes on track
    const gap = layer.trackDashGap;
    const offset = (worldDist * layer.speedMult) % gap;
    ctx.strokeStyle = layer.accent;
    ctx.globalAlpha = isActive ? 0.45 : 0.14;
    ctx.lineWidth = isActive ? 1.5 : 1;
    for (let x = -offset; x < LOGICAL_W + gap; x += gap) {
      ctx.beginPath();
      ctx.moveTo(x, gy + 6);
      ctx.lineTo(x - 14 * layer.scale, gy + 15 * layer.scale);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawLayerObstacles(li, isActive) {
    const layer = LAYERS[li];
    const scale = layer.scale;
    const gy = layer.groundY;

    ctx.save();
    ctx.globalAlpha = isActive ? 1.0 : layer.inactiveAlpha;

    for (const obs of obstacles) {
      if (obs.layer !== li) continue;
      const ox = getEntityScreenX(obs.arriveDist, li);
      const ow = obs.baseW * scale;
      const oh = obs.baseH * scale;
      if (ox + ow < -30 || ox > LOGICAL_W + 30) continue;
      const oy = gy - oh;

      if (obs.type === 'spike') {
        if (isActive) {
          ctx.shadowColor = layer.color;
          ctx.shadowBlur = 10;
        }
        ctx.fillStyle = layer.color;
        ctx.beginPath();
        ctx.moveTo(ox, gy);
        ctx.lineTo(ox + ow * 0.5, oy);
        ctx.lineTo(ox + ow, gy);
        ctx.closePath();
        ctx.fill();
        ctx.shadowBlur = 0;

        // Inner neon facet
        ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
        ctx.beginPath();
        ctx.moveTo(ox + ow * 0.5, oy + 4 * scale);
        ctx.lineTo(ox + ow * 0.5, gy - 2);
        ctx.lineTo(ox + ow * 0.25, gy - 2);
        ctx.closePath();
        ctx.fill();
      } else if (obs.type === 'barrier') {
        // Tall twin-rail laser monolith (unjumpable: signals plane-switch!)
        if (isActive) {
          ctx.shadowColor = '#f43f5e';
          ctx.shadowBlur = 12;
        }
        ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
        ctx.fillRect(ox, oy, ow, oh);
        ctx.shadowBlur = 0;

        // Side laser rails
        ctx.fillStyle = layer.color;
        ctx.fillRect(ox, oy, 4 * scale, oh);
        ctx.fillRect(ox + ow - 4 * scale, oy, 4 * scale, oh);

        // Warning cap & animated horizontal energy bars
        ctx.fillStyle = '#facc15';
        ctx.fillRect(ox - 2 * scale, oy, ow + 4 * scale, 4 * scale);

        const barShift = ((runTime * 45) % (16 * scale));
        ctx.fillStyle = isActive ? 'rgba(248, 113, 113, 0.72)' : 'rgba(248, 113, 113, 0.35)';
        for (let by = oy + 8 * scale + barShift * 0.5; by < gy - 6 * scale; by += 14 * scale) {
          ctx.fillRect(ox + 5 * scale, by, ow - 10 * scale, 3 * scale);
        }
      } else {
        // Beveled cyber-crate block
        if (isActive) {
          ctx.shadowColor = layer.color;
          ctx.shadowBlur = 8;
        }
        ctx.fillStyle = layer.color;
        ctx.fillRect(ox, oy, ow, oh);
        ctx.shadowBlur = 0;

        ctx.fillStyle = 'rgba(5, 8, 16, 0.32)';
        ctx.fillRect(ox + 3 * scale, oy + 4 * scale, ow - 6 * scale, oh - 8 * scale);

        ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
        ctx.fillRect(ox, oy, ow, 2.5 * scale);
      }
    }

    ctx.restore();
  }

  function drawLayerShards(li, isActive) {
    const layer = LAYERS[li];
    const scale = layer.scale;
    const gy = layer.groundY;

    ctx.save();
    ctx.globalAlpha = isActive ? 0.98 : layer.inactiveAlpha * 0.9;

    for (const sh of shards) {
      if (sh.collected || sh.layer !== li) continue;
      const sx = getEntityScreenX(sh.arriveDist, li);
      if (sx < -25 || sx > LOGICAL_W + 25) continue;
      const bob = Math.sin(runTime * 4 + sh.pulse) * 3 * scale;
      const sy = gy - sh.airY * scale - 12 * scale + bob;
      const r = (sh.isPhaseTarget ? 9.5 : 7.5) * scale;
      const fillCol = sh.isPhaseTarget ? '#facc15' : '#38bdf8';

      if (isActive) {
        ctx.shadowColor = fillCol;
        ctx.shadowBlur = sh.isPhaseTarget ? 14 : 9;
      }

      if (sh.isPhaseTarget) {
        // Outer target ring highlighting Phase-Sync jump point
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(sx, sy, r * (1.45 + 0.15 * Math.sin(runTime * 6)), 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = fillCol;
      ctx.beginPath();
      ctx.moveTo(sx, sy - r);
      ctx.lineTo(sx + r * 0.72, sy);
      ctx.lineTo(sx, sy + r);
      ctx.lineTo(sx - r * 0.72, sy);
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(sx, sy, r * 0.24, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  function drawShiftTrails() {
    for (const r of shiftRibbons) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, r.alpha) * 0.75;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(r.x1, r.y1);
      ctx.quadraticCurveTo((r.x1 + r.x2) * 0.5 - 18, (r.y1 + r.y2) * 0.5, r.x2, r.y2);
      ctx.stroke();
      ctx.restore();
    }

    for (const g of shiftGhosts) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, g.alpha) * 0.55;
      ctx.fillStyle = g.color;
      ctx.fillRect(g.x, g.y, g.w, g.h);
      ctx.restore();
    }
  }

  function drawPlayer() {
    const r = getPlayerScreenRect(visualDepth, player.airY);
    const layer = LAYERS[activeLayer];
    const scale = r.scale;
    const drawW = r.w * player.squashX;
    const drawH = r.h * player.squashY;
    const cx = r.x + r.w * 0.5;
    const bottomY = r.y + r.h;
    const topY = bottomY - drawH;
    const leftX = cx - drawW * 0.5;

    ctx.save();

    // Ground shadow
    const shadowAlpha = Math.max(0.1, 0.42 - player.airY * 0.003);
    ctx.fillStyle = 'rgba(' + layer.rgb + ',' + shadowAlpha + ')';
    ctx.beginPath();
    ctx.ellipse(cx, r.groundY + 2, drawW * 0.55, 3.2 * scale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Flowing neon energy scarf behind runner
    ctx.strokeStyle = layer.accent;
    ctx.lineWidth = 3 * scale;
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.8;
    ctx.beginPath();
    ctx.moveTo(leftX + 4 * scale, topY + 10 * scale);
    for (let i = 1; i <= 4; i++) {
      const sx = leftX + 4 * scale - i * 6.5 * scale;
      const sy = topY + 10 * scale + Math.sin(player.scarfPhase - i * 0.9) * (3.5 * scale) + (player.vy * -0.008 * i);
      ctx.lineTo(sx, sy);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Runner stride legs
    const legSwing = player.onGround ? Math.sin(player.runCycle) * 5 * scale : 3.5 * scale;
    ctx.strokeStyle = layer.color;
    ctx.lineWidth = 3.5 * scale;
    ctx.beginPath();
    ctx.moveTo(cx - 3 * scale, bottomY - 9 * scale);
    ctx.lineTo(cx - 4 * scale - legSwing, bottomY);
    ctx.moveTo(cx + 3 * scale, bottomY - 9 * scale);
    ctx.lineTo(cx + 4 * scale + legSwing, bottomY);
    ctx.stroke();

    // Cyber torso
    ctx.shadowColor = layer.color;
    ctx.shadowBlur = 18;
    ctx.fillStyle = layer.color;
    ctx.fillRect(leftX, topY, drawW, drawH - 7 * scale);
    ctx.shadowBlur = 0;

    // Inner core plate
    ctx.fillStyle = 'rgba(5, 8, 16, 0.32)';
    ctx.fillRect(leftX + 3 * scale, topY + 3 * scale, drawW - 6 * scale, drawH - 13 * scale);

    // Glowing visor eye
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(leftX + drawW - 9 * scale, topY + 7 * scale, 6 * scale, 4.5 * scale);

    // Rim highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.fillRect(leftX + 2 * scale, topY + 2 * scale, 3.5 * scale, 7 * scale);

    ctx.restore();

    // Subtle up/down depth chevrons
    drawLayerChevrons(cx, topY, bottomY);
  }

  function drawLayerChevrons(cx, topY, bottomY) {
    const sz = 5;
    ctx.save();
    if (activeLayer > 0) {
      ctx.fillStyle = LAYERS[activeLayer - 1].color;
      ctx.globalAlpha = 0.65;
      ctx.beginPath();
      ctx.moveTo(cx - sz, topY - 6);
      ctx.lineTo(cx, topY - 6 - sz);
      ctx.lineTo(cx + sz, topY - 6);
      ctx.closePath();
      ctx.fill();
    }
    if (activeLayer < 2) {
      ctx.fillStyle = LAYERS[activeLayer + 1].color;
      ctx.globalAlpha = 0.65;
      ctx.beginPath();
      ctx.moveTo(cx - sz, bottomY + 6);
      ctx.lineTo(cx, bottomY + 6 + sz);
      ctx.lineTo(cx + sz, bottomY + 6);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawForegroundPillars() {
    ctx.save();
    for (const p of fgPillars) {
      if (p.x + p.w < -10 || p.x > LOGICAL_W + 10) continue;
      ctx.fillStyle = 'rgba(2, 4, 10, 0.24)';
      ctx.fillRect(p.x, LOGICAL_H - p.topH, p.w, p.topH);
      ctx.fillStyle = 'rgba(6, 214, 160, 0.14)';
      ctx.fillRect(p.x, LOGICAL_H - p.topH, p.w, 2);
    }
    ctx.restore();
  }

  function drawDepthGauge() {
    const gx = 18;
    const ys = [LAYERS[0].groundY - 40, LAYERS[1].groundY - 40, LAYERS[2].groundY - 40];
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(gx, ys[0]);
    ctx.lineTo(gx, ys[2]);
    ctx.stroke();

    for (let li = 0; li < 3; li++) {
      const isAct = li === activeLayer;
      ctx.fillStyle = LAYERS[li].color;
      ctx.globalAlpha = isAct ? 1 : 0.32;
      ctx.beginPath();
      ctx.arc(gx, ys[li], isAct ? 5 : 3.2, 0, Math.PI * 2);
      ctx.fill();

      if (isAct) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawVfx() {
    for (const p of particles) {
      const a = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
      ctx.restore();
    }

    for (const pop of popups) {
      const a = Math.max(0, pop.life / pop.maxLife);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.font = '700 ' + Math.round(13 * pop.scale) + 'px Orbitron, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = pop.color;
      ctx.shadowColor = pop.color;
      ctx.shadowBlur = 8;
      ctx.fillText(pop.text, pop.x, pop.y);
      ctx.restore();
    }

    if (switchFlash > 0) {
      ctx.save();
      ctx.globalAlpha = switchFlash * 0.11;
      ctx.fillStyle = switchFlashColor;
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
      ctx.restore();
    }
  }

  function render() {
    applyCanvasTransform();
    ctx.save();

    if (shakeTime > 0 && shakeMag > 0) {
      const sx = (Math.random() * 2 - 1) * shakeMag;
      const sy = (Math.random() * 2 - 1) * shakeMag;
      ctx.translate(sx, sy);
    }

    drawSkyAndHorizon();

    // Back-to-front depth planes (0=FAR, 1=MID, 2=NEAR)
    const playerSlot = Math.max(0, Math.min(2, Math.round(visualDepth)));
    for (let li = 0; li < 3; li++) {
      const isActive = li === activeLayer;
      drawBuildings(li, isActive);
    }

    for (let li = 0; li < 3; li++) {
      const isActive = li === activeLayer;
      drawLayerTrack(li, isActive);
      drawLayerObstacles(li, isActive);
      drawLayerShards(li, isActive);
      if (li === playerSlot) {
        drawShiftTrails();
        drawPlayer();
      }
    }

    drawForegroundPillars();
    drawDepthGauge();
    drawVfx();

    ctx.restore();
  }

  // --- Game Loop (Fixed 1/60s accumulator + live idle skyline) ---
  function loop(now) {
    if (!lastFrameTime) lastFrameTime = now;
    const rawDt = Math.min(MAX_FRAME_DT, Math.max(0, (now - lastFrameTime) / 1000));
    lastFrameTime = now;

    if (state === 'playing') {
      accumulator += rawDt;
      while (accumulator >= FIXED_DT) {
        stepPlaying(FIXED_DT);
        accumulator -= FIXED_DT;
        if (state !== 'playing') {
          accumulator = 0;
          break;
        }
      }
    } else if (state === 'start') {
      accumulator += rawDt;
      while (accumulator >= FIXED_DT) {
        stepIdle(FIXED_DT);
        accumulator -= FIXED_DT;
      }
    } else if (state === 'gameover') {
      accumulator += rawDt;
      while (accumulator >= FIXED_DT) {
        updateVfx(FIXED_DT);
        accumulator -= FIXED_DT;
      }
    }

    render();
    rafId = requestAnimationFrame(loop);
  }

  function startLoop() {
    if (rafId !== null) return;
    lastFrameTime = 0;
    accumulator = 0;
    rafId = requestAnimationFrame(loop);
  }

  // --- State Transitions ---
  function showOverlay(el, visible) {
    if (!el) return;
    el.classList.toggle('overlay--visible', visible);
    el.classList.toggle('overlay--hidden', !visible);
  }

  function startGame() {
    if (state !== 'start' && state !== 'gameover') return;
    state = 'playing';
    showOverlay(overlayStart, false);
    showOverlay(overlayPause, false);
    showOverlay(overlayGameover, false);
    resetGame();
    if (Audio) Audio.uiClick();
  }

  function togglePause() {
    if (state === 'playing') {
      state = 'paused';
      showOverlay(overlayPause, true);
      if (Audio) Audio.uiClick();
    } else if (state === 'paused') {
      state = 'playing';
      lastFrameTime = 0;
      accumulator = 0;
      showOverlay(overlayPause, false);
      if (Audio) Audio.uiClick();
    }
  }

  function gameOver() {
    state = 'gameover';
    gameOverTime = Date.now();
    if (Audio) Audio.crash();

    const finalScore = Math.floor(score);
    finalScoreEl.textContent = finalScore;

    let isNewBest = false;
    if (finalScore > highScore) {
      highScore = finalScore;
      writeStorage(STORAGE_HIGH_KEY, highScore);
      isNewBest = true;
    }
    if (shardsCollected > bestShards) {
      bestShards = shardsCollected;
      writeStorage(STORAGE_SHARDS_KEY, bestShards);
    }

    finalHighEl.textContent = 'Best: ' + highScore;
    hudHigh.textContent = 'Best: ' + highScore;
    if (finalShardsEl) finalShardsEl.textContent = 'Shards: ' + shardsCollected;
    if (finalChainEl) finalChainEl.textContent = 'Best Sync: ×' + peakSyncMult;

    newBestEl.classList.toggle('overlay--hidden', !isNewBest);
    showOverlay(overlayGameover, true);
  }

  // --- Input Handling ---
  function handleAction(action) {
    if (state === 'start') {
      startGame();
      return;
    }
    if (state === 'paused') {
      if (action === 'pause' || action === 'start' || action === 'jump') {
        togglePause();
      }
      return;
    }
    if (state === 'gameover') {
      if (Date.now() - gameOverTime < RESTART_LOCKOUT_MS) return;
      startGame();
      return;
    }

    if (action === 'jump') {
      player.jumpHeld = true;
      player.jumpBuffer = JUMP_BUFFER_TIME;
      if (player.onGround) {
        performJump();
      }
    } else if (action === 'up') {
      performPlaneShift(-1);
    } else if (action === 'down') {
      performPlaneShift(1);
    } else if (action === 'pause') {
      togglePause();
    }
  }

  function releaseJump() {
    player.jumpHeld = false;
    if (state === 'playing' && !player.onGround && player.vy > 220) {
      player.vy *= 0.6;
    }
  }

  // Keyboard
  document.addEventListener('keydown', function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    if (e.code === 'KeyM') {
      e.preventDefault();
      if (Audio) {
        Audio.toggleMute();
        syncMuteUI();
      }
      return;
    }

    if (keys[e.code]) return;
    keys[e.code] = true;

    if (e.code === 'KeyP' || e.code === 'Escape') {
      e.preventDefault();
      if (state === 'playing' || state === 'paused') {
        togglePause();
      }
      return;
    }

    if (e.code === 'Space' || e.code === 'KeyZ') {
      e.preventDefault();
      handleAction('jump');
    } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
      e.preventDefault();
      handleAction('up');
    } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
      e.preventDefault();
      handleAction('down');
    } else if (state === 'start' || state === 'gameover' || state === 'paused') {
      if (e.key && e.key.length === 1 || e.code === 'Enter') {
        handleAction('start');
      }
    }
  });

  document.addEventListener('keyup', function (e) {
    keys[e.code] = false;
    if (e.code === 'Space' || e.code === 'KeyZ') {
      releaseJump();
    }
  });

  // Mute button
  if (btnMute) {
    btnMute.addEventListener('click', function (e) {
      e.stopPropagation();
      if (Audio) {
        Audio.toggleMute();
        syncMuteUI();
      }
      btnMute.blur();
    });
  }

  // Touch on Canvas (swipe up/down to switch layer, tap to jump)
  canvas.addEventListener('touchstart', function (e) {
    e.preventDefault();
    const t = e.touches[0];
    touchStartX = t.clientX;
    touchStartY = t.clientY;
    touchStartTime = Date.now();
  }, { passive: false });

  canvas.addEventListener('touchend', function (e) {
    e.preventDefault();
    const t = e.changedTouches[0];
    const dx = t.clientX - touchStartX;
    const dy = t.clientY - touchStartY;
    const dt = Date.now() - touchStartTime;

    if (Math.abs(dy) > 28 && Math.abs(dy) > Math.abs(dx) && dt < 420) {
      handleAction(dy < 0 ? 'up' : 'down');
    } else {
      handleAction('jump');
      releaseJump();
    }
  }, { passive: false });

  // Mobile Touch Buttons (#mobile-controls)
  if (mobileControls) {
    const buttons = mobileControls.querySelectorAll('[data-action]');
    buttons.forEach(function (btn) {
      const action = btn.getAttribute('data-action');
      btn.addEventListener('pointerdown', function (e) {
        e.preventDefault();
        btn.classList.add('is-active');
        handleAction(action);
      });
      const endPress = function () {
        btn.classList.remove('is-active');
        if (action === 'jump') releaseJump();
      };
      btn.addEventListener('pointerup', endPress);
      btn.addEventListener('pointercancel', endPress);
      btn.addEventListener('pointerleave', endPress);
    });
  }

  // Overlay click/tap
  overlayStart.addEventListener('click', function () { handleAction('start'); });
  overlayPause.addEventListener('click', function () { togglePause(); });
  overlayGameover.addEventListener('click', function () { handleAction('start'); });

  // Auto-pause if tab loses visibility during active run
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && state === 'playing') {
      togglePause();
    }
  });

  // --- Init ---
  function init() {
    resize();
    syncMuteUI();
    resetGame();
    render();
    startLoop();
  }

  window.addEventListener('resize', function () {
    resize();
    render();
  });

  init();
})();
