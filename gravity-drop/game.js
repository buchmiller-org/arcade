(function () {
  'use strict';

  // ─── Configuration (Logical Coordinates & Fixed 60Hz Step) ─
  const CANVAS_W = 400;
  const CANVAS_H = 600;
  const FIXED_DT = 1 / 60;

  const ORB_RADIUS = 10;
  const ORB_X_SPEED = 295;         // px/s lateral steering
  const BASE_FALL_SPEED = 78;      // px/s starting descent
  const MAX_FALL_SPEED = 365;      // px/s terminal descent
  const FALL_ACCEL = 3.2;          // px/s^2 gradual ramp
  const BOOST_MULT = 2.15;         // Risk-Dive multiplier

  const BARRIER_GAP = 115;         // vertical distance between barrier rows
  const BARRIER_HEIGHT = 7;
  const GAP_WIDTH_MAX = 142;
  const GAP_WIDTH_FLOOR = 58;
  const GAP_NARROW_RATE = 0.72;    // px narrower per barrier spawned

  const GRAZE_MARGIN = 15;         // px clearance from gap lip for Near-Miss Graze
  const RESTART_COOLDOWN_MS = 900;

  const C_BG = '#080c18';
  const C_ORB = '#a855f7';
  const C_ORB_CORE = '#f3e8ff';
  const C_BARRIER = ['#06d6a0', '#38bdf8', '#a855f7', '#f472b6', '#fb923c'];
  const C_PARTICLE = ['#a855f7', '#06d6a0', '#38bdf8', '#f472b6', '#facc15', '#d8b4fe'];

  // ─── DOM References ────────────────────────────────────────
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const wrapEl = document.getElementById('canvas-wrap');
  const startOvl = document.getElementById('overlay-start');
  const pauseOvl = document.getElementById('overlay-pause');
  const gameoverOvl = document.getElementById('overlay-gameover');
  const hudScore = document.getElementById('hud-score');
  const hudDepth = document.getElementById('hud-depth');
  const hudMult = document.getElementById('hud-mult');
  const hudHigh = document.getElementById('hud-high');
  const finalScoreE = document.getElementById('final-score');
  const finalHighE = document.getElementById('final-high');
  const finalDepthE = document.getElementById('final-depth');
  const finalBestDepthE = document.getElementById('final-best-depth');
  const finalGrazesE = document.getElementById('final-grazes');
  const newBestE = document.getElementById('new-best');
  const muteBtn = document.getElementById('btn-mute');
  const mobileBtns = document.querySelectorAll('.mobile-btn[data-dir]');

  // ─── Persistence (Guarded) ─────────────────────────────────
  const SCORE_KEY = 'arcade.gravity-drop.high-score';
  const DEPTH_KEY = 'arcade.gravity-drop.best-depth';

  function loadInt(key, fallbackKey) {
    try {
      const raw = localStorage.getItem(key) ?? (fallbackKey ? localStorage.getItem(fallbackKey) : null);
      return parseInt(raw, 10) || 0;
    } catch {
      return 0;
    }
  }

  function saveInt(key, value) {
    try {
      localStorage.setItem(key, String(Math.floor(value)));
    } catch {
      // Ignore storage quota or private browsing errors
    }
  }

  // ─── State ─────────────────────────────────────────────────
  let orb;
  let fallSpeed = BASE_FALL_SPEED;
  let score = 0;
  let highScore = 0;
  let bestDepth = 0;
  let depthM = 0;
  let heat = 0;
  let multiplier = 1;
  let peakMult = 1;
  let grazes = 0;
  let heatHoldTimer = 0;

  let barriers = [];
  let shearBands = [];
  let cores = [];
  let inverters = [];
  let particles = [];
  let trail = [];
  let speedLines = [];
  let floatingTexts = [];
  let shockwaves = [];

  let gameState = 'start'; // 'start' | 'playing' | 'paused' | 'gameover'
  let simTime = 0;
  let cameraY = 0;
  let distanceTraveled = 0;
  let barriersPassed = 0;
  let barriersSpawned = 0;
  let lastGapCenter = CANVAS_W / 2;
  let lastShift = 0;
  let boosting = false;
  let shakeMag = 0;
  let activeFieldProx = 0;
  let activeShearStrength = 0;
  let activeCoreTether = null;
  let gameOverTime = 0;

  let scaleX = 1;
  let scaleY = 1;
  let lastFrameTime = performance.now();
  let accumulator = 0;

  const keysDown = Object.create(null);
  let pointerSteer = {
    active: false,
    pointerId: null,
    targetX: CANVAS_W / 2,
    startY: 0,
    diving: false
  };

  // ─── Audio & Mute UI ───────────────────────────────────────
  function syncMuteUI() {
    if (!muteBtn) return;
    const isMuted = window.GDAudio ? window.GDAudio.isMuted() : false;
    muteBtn.classList.toggle('is-muted', isMuted);
    muteBtn.setAttribute('aria-pressed', String(isMuted));
    muteBtn.textContent = isMuted ? '🔇 MUTE' : '🔊 SFX';
  }

  function toggleAudioMute() {
    if (!window.GDAudio) return;
    window.GDAudio.toggleMute();
    syncMuteUI();
  }

  if (muteBtn) {
    muteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleAudioMute();
      muteBtn.blur();
    });
  }

  // ─── Canvas HiDPI Sizing ───────────────────────────────────
  function resize() {
    const mobileCtrl = document.getElementById('mobile-controls');
    const mobileVisible = mobileCtrl && window.getComputedStyle(mobileCtrl).display !== 'none';
    const reservedV = mobileVisible ? 205 : 138;
    const maxW = Math.min(window.innerWidth - 28, CANVAS_W);
    const maxH = Math.max(260, Math.min(window.innerHeight - reservedV, CANVAS_H));
    const aspect = CANVAS_W / CANVAS_H;

    let cssW = maxW;
    let cssH = cssW / aspect;
    if (cssH > maxH) {
      cssH = maxH;
      cssW = cssH * aspect;
    }
    cssW = Math.floor(cssW);
    cssH = Math.floor(cssH);

    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    scaleX = canvas.width / CANVAS_W;
    scaleY = canvas.height / CANVAS_H;
  }
  window.addEventListener('resize', resize);

  // ─── Helpers ───────────────────────────────────────────────
  function clamp(v, min, max) {
    return v < min ? min : (v > max ? max : v);
  }

  function heatToMultiplier(h) {
    if (h >= 90) return 5;
    if (h >= 70) return 4;
    if (h >= 45) return 3;
    if (h >= 20) return 2;
    return 1;
  }

  function addHeat(amount) {
    const prevMult = multiplier;
    heat = clamp(heat + amount, 0, 100);
    heatHoldTimer = Math.max(heatHoldTimer, 1.3);
    multiplier = heatToMultiplier(heat);
    if (multiplier > peakMult) peakMult = multiplier;
    if (multiplier > prevMult) {
      if (window.GDAudio) window.GDAudio.multUp(multiplier);
      spawnFloatingText(orb.x, orb.y - 24, `×${multiplier} OVERVELOCITY`, multiplier >= 5 ? '#facc15' : '#06d6a0');
      spawnShockwave(orb.x, orb.y, 68, multiplier >= 5 ? '#facc15' : '#06d6a0');
    }
  }

  function setOverlayVisible(el, visible) {
    if (!el) return;
    el.classList.toggle('overlay--visible', visible);
    el.classList.toggle('overlay--hidden', !visible);
  }

  function canRestart() {
    if (gameState === 'start') return true;
    if (gameState === 'gameover') {
      return performance.now() - gameOverTime >= RESTART_COOLDOWN_MS;
    }
    return false;
  }

  // ─── Init / Reset ──────────────────────────────────────────
  function initSpeedLines() {
    speedLines = [];
    for (let i = 0; i < 18; i++) {
      speedLines.push({
        x: Math.random() < 0.5 ? Math.random() * 44 : CANVAS_W - Math.random() * 44,
        y: Math.random() * CANVAS_H,
        len: 18 + Math.random() * 34,
        speed: 180 + Math.random() * 240,
        alpha: 0.14 + Math.random() * 0.25
      });
    }
  }

  function initGame() {
    orb = { x: CANVAS_W / 2, y: 86, vx: 0 };
    fallSpeed = BASE_FALL_SPEED;
    score = 0;
    depthM = 0;
    heat = 0;
    multiplier = 1;
    peakMult = 1;
    grazes = 0;
    heatHoldTimer = 0;

    cameraY = 0;
    distanceTraveled = 0;
    barriersPassed = 0;
    barriersSpawned = 0;
    lastGapCenter = CANVAS_W / 2;
    lastShift = 0;
    boosting = false;
    shakeMag = 0;
    activeFieldProx = 0;
    activeShearStrength = 0;
    activeCoreTether = null;
    accumulator = 0;

    barriers = [];
    shearBands = [];
    cores = [];
    inverters = [];
    particles = [];
    trail = [];
    floatingTexts = [];
    shockwaves = [];
    initSpeedLines();

    for (let i = 0; i < 16; i++) {
      spawnBarrier(215 + i * BARRIER_GAP);
    }
    updateHUD();
  }

  // ─── World Spawning (Barriers, Shear Streams, Cores, Inverters) ─
  const REVERSAL_START = 54;
  const REVERSAL_INC = 2.4;
  const REVERSAL_CAP = 210;
  const REACH_MARGIN = 0.78;

  function spawnBarrier(worldY) {
    const idx = barriersSpawned;
    const gapW = Math.max(GAP_WIDTH_FLOOR, GAP_WIDTH_MAX - idx * GAP_NARROW_RATE);
    const minGapX = gapW / 2 + 12;
    const maxGapX = CANVAS_W - gapW / 2 - 12;

    let gapCenter = minGapX + Math.random() * (maxGapX - minGapX);

    // Physics reachability cap between consecutive gates
    const estSpeed = Math.min(MAX_FALL_SPEED, BASE_FALL_SPEED + idx * 4.2);
    const timeBetween = BARRIER_GAP / estSpeed;
    const maxReach = ORB_X_SPEED * timeBetween * REACH_MARGIN;

    const shift = gapCenter - lastGapCenter;
    if (lastShift !== 0 && Math.sign(shift) !== Math.sign(lastShift)) {
      const rampLimit = Math.min(REVERSAL_CAP, REVERSAL_START + idx * REVERSAL_INC);
      const maxReversal = Math.min(rampLimit, maxReach);
      if (Math.abs(shift) > maxReversal) {
        gapCenter = clamp(lastGapCenter + Math.sign(shift) * maxReversal, minGapX, maxGapX);
      }
    }

    const prevGapCenter = lastGapCenter;
    lastShift = gapCenter - lastGapCenter;
    lastGapCenter = gapCenter;
    barriersSpawned++;

    // Sliding Phase Gates from barrier #5 onward
    let slideAmp = 0;
    let slideSpeed = 0;
    let slidePhase = 0;
    const slideChance = idx >= 4 ? Math.min(0.48, 0.18 + (idx - 4) * 0.012) : 0;
    if (Math.random() < slideChance) {
      const roomLeft = gapCenter - minGapX;
      const roomRight = maxGapX - gapCenter;
      const maxRoom = Math.min(roomLeft, roomRight);
      if (maxRoom >= 18) {
        slideAmp = Math.min(maxRoom, 24 + Math.random() * 28);
        slideSpeed = 1.2 + Math.random() * 1.1;
        slidePhase = Math.random() * Math.PI * 2;
      }
    }

    const color = C_BARRIER[idx % C_BARRIER.length];
    barriers.push({
      y: worldY,
      baseGapCenter: gapCenter,
      gapCenter: gapCenter,
      gapWidth: gapW,
      slideAmp: slideAmp,
      slideSpeed: slideSpeed,
      slidePhase: slidePhase,
      color: color,
      passed: false,
      grazed: false,
      glowPhase: Math.random() * Math.PI * 2
    });

    // Spawn shifting field hazards in the corridor above this barrier
    const midY = worldY - BARRIER_GAP * 0.5;
    const corridorX = (prevGapCenter + gapCenter) * 0.5;

    if (idx >= 2 && idx % 3 === 2) {
      // Gravity Shear Stream
      const dir = Math.random() < 0.5 ? -1 : 1;
      const strength = Math.min(145, 95 + idx * 1.4);
      const bandH = 82;
      shearBands.push({
        yStart: midY - bandH * 0.5,
        yEnd: midY + bandH * 0.5,
        dir: dir,
        strength: strength,
        phase: Math.random() * 64
      });
    } else if (idx >= 9 && idx % 7 === 0) {
      // Polarity Inverter Ring
      inverters.push({
        x: clamp(corridorX, 64, CANVAS_W - 64),
        y: midY,
        w: 78,
        h: 18,
        triggered: false,
        phase: Math.random() * Math.PI * 2
      });
    } else if (idx >= 5 && (idx % 2 === 1 || Math.random() < 0.45)) {
      // Singularity Attractor or Repulsor Core placed offset so gap stays readable
      const isRepulsor = idx >= 7 && Math.random() < 0.48;
      const offsetSide = corridorX < CANVAS_W * 0.5 ? 1 : -1;
      const coreX = clamp(corridorX + offsetSide * (48 + Math.random() * 58), 52, CANVAS_W - 52);
      cores.push({
        x: coreX,
        y: midY,
        type: isRepulsor ? 'repulsor' : 'attractor',
        coreR: 11,
        fieldR: 102 + Math.min(18, idx * 0.4),
        strength: 122 + Math.min(32, idx * 0.7),
        phase: Math.random() * Math.PI * 2,
        slingshotted: false,
        deflectCooldown: 0
      });
    }
  }

  function ensureWorld() {
    const furthest = barriers.length > 0 ? barriers[barriers.length - 1].y : 0;
    const needed = cameraY + CANVAS_H + 460;
    let y = furthest + BARRIER_GAP;
    while (y < needed) {
      spawnBarrier(y);
      y += BARRIER_GAP;
    }

    const cullY = cameraY - 140;
    while (barriers.length > 0 && barriers[0].y < cullY) barriers.shift();
    while (shearBands.length > 0 && shearBands[0].yEnd < cullY) shearBands.shift();
    while (cores.length > 0 && cores[0].y + cores[0].fieldR < cullY) cores.shift();
    while (inverters.length > 0 && inverters[0].y < cullY) inverters.shift();
  }

  // ─── VFX Spawners ──────────────────────────────────────────
  function spawnParticles(x, y, count, colors, speed, opts) {
    const dirX = opts && opts.dirX ? opts.dirX : 0;
    const dirY = opts && opts.dirY ? opts.dirY : 0;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = speed * (0.45 + Math.random() * 0.75);
      particles.push({
        x: x,
        y: y,
        vx: Math.cos(angle) * spd + dirX,
        vy: Math.sin(angle) * spd + dirY,
        life: 1,
        decay: 1.1 + Math.random() * 1.4,
        color: colors[Math.floor(Math.random() * colors.length)],
        r: 1.8 + Math.random() * 2.8
      });
    }
  }

  function spawnFloatingText(x, y, text, color) {
    floatingTexts.push({
      x: clamp(x, 62, CANVAS_W - 62),
      y: y,
      text: text,
      color: color,
      life: 1,
      vy: -42
    });
  }

  function spawnShockwave(x, y, maxR, color) {
    shockwaves.push({
      x: x,
      y: y,
      r: 8,
      maxR: maxR,
      color: color,
      life: 1
    });
  }

  function updateVFX(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const drag = Math.exp(-3.2 * dt);
      p.vx *= drag;
      p.vy *= drag;
      p.life -= p.decay * dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const ft = floatingTexts[i];
      ft.y += ft.vy * dt;
      ft.life -= 1.25 * dt;
      if (ft.life <= 0) floatingTexts.splice(i, 1);
    }

    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const sw = shockwaves[i];
      sw.r += (sw.maxR - sw.r) * (1 - Math.exp(-10 * dt));
      sw.life -= 2.2 * dt;
      if (sw.life <= 0) shockwaves.splice(i, 1);
    }

    shakeMag = Math.max(0, shakeMag - 28 * dt);
  }

  function updateSpeedLines(dt, speedFactor) {
    const multBoost = 1 + (multiplier - 1) * 0.35 + (boosting ? 0.9 : 0);
    for (const sl of speedLines) {
      sl.y -= sl.speed * speedFactor * multBoost * dt;
      if (sl.y + sl.len < 0) {
        sl.y = CANVAS_H + Math.random() * 40;
        sl.x = Math.random() < 0.5 ? Math.random() * 48 : CANVAS_W - Math.random() * 48;
      }
    }
  }

  // ─── Fixed-Timestep Simulation ─────────────────────────────
  function stepGame(dt) {
    simTime += dt;

    // 1. Update sliding gates & core cooldowns
    for (const b of barriers) {
      if (b.slideAmp > 0) {
        b.gapCenter = clamp(
          b.baseGapCenter + Math.sin(simTime * b.slideSpeed + b.slidePhase) * b.slideAmp,
          b.gapWidth / 2 + 12,
          CANVAS_W - b.gapWidth / 2 - 12
        );
      }
    }
    for (const c of cores) {
      if (c.deflectCooldown > 0) c.deflectCooldown = Math.max(0, c.deflectCooldown - dt);
    }

    // 2. Determine player steering intent
    let desiredVx = 0;
    let moveX = 0;
    if (keysDown['ArrowLeft'] || keysDown['a'] || keysDown['A']) moveX -= 1;
    if (keysDown['ArrowRight'] || keysDown['d'] || keysDown['D']) moveX += 1;

    if (moveX !== 0) {
      desiredVx = moveX * ORB_X_SPEED;
    } else if (pointerSteer.active) {
      const diff = pointerSteer.targetX - orb.x;
      desiredVx = clamp(diff * 12, -ORB_X_SPEED * 1.15, ORB_X_SPEED * 1.15);
    }

    const steerBlend = 1 - Math.exp(-18 * dt);
    orb.vx += (desiredVx - orb.vx) * steerBlend;

    // 3. Risk-Dive & Overvelocity heat
    boosting = Boolean(
      keysDown['ArrowDown'] ||
      keysDown['s'] ||
      keysDown['S'] ||
      keysDown[' '] ||
      keysDown['boost'] ||
      pointerSteer.diving
    );

    if (boosting) {
      addHeat(20 * dt);
    } else if (heatHoldTimer > 0) {
      heatHoldTimer = Math.max(0, heatHoldTimer - dt);
    } else if (heat > 0) {
      heat = Math.max(0, heat - 11 * dt);
      multiplier = heatToMultiplier(heat);
    }

    // 4. Gravity Shear Streams & Singularity/Repulsor Core forces
    let fieldVx = 0;
    let fieldVy = 0;
    activeShearStrength = 0;
    activeFieldProx = 0;
    activeCoreTether = null;

    for (const sb of shearBands) {
      if (orb.y >= sb.yStart && orb.y <= sb.yEnd) {
        fieldVx += sb.dir * sb.strength;
        activeShearStrength = Math.max(activeShearStrength, sb.strength / 145);
        if (Math.random() < 0.35) {
          spawnParticles(
            orb.x - sb.dir * 8,
            orb.y + (Math.random() - 0.5) * 14,
            1,
            [sb.dir > 0 ? '#38bdf8' : '#f472b6'],
            40,
            { dirX: sb.dir * 130, dirY: -20 }
          );
        }
      }
    }

    let closestDist = Infinity;
    for (const c of cores) {
      const dx = c.x - orb.x;
      const dy = c.y - orb.y;
      const dist = Math.hypot(dx, dy);
      if (dist < c.fieldR && dist > 0.001) {
        const prox = 1 - dist / c.fieldR;
        activeFieldProx = Math.max(activeFieldProx, prox);
        const sign = c.type === 'attractor' ? 1 : -1;
        const mag = c.strength * prox;
        const nx = dx / dist;
        const ny = dy / dist;
        fieldVx += nx * mag * sign;
        // Small vertical influence that never reverses downward descent
        fieldVy += ny * mag * sign * 0.28;

        if (dist < closestDist) {
          closestDist = dist;
          activeCoreTether = {
            x: c.x,
            y: c.y,
            type: c.type,
            prox: prox
          };
        }

        // Tactile core surface deflection (non-lethal, rewards slingshot)
        if (dist < c.coreR + ORB_RADIUS && c.deflectCooldown <= 0) {
          c.deflectCooldown = 0.25;
          const pushSign = nx >= 0 ? -1 : 1;
          orb.vx = pushSign * 220;
          orb.x = c.x + pushSign * (c.coreR + ORB_RADIUS + 2);
          shakeMag = Math.max(shakeMag, 3.5);
          spawnShockwave(c.x, c.y, 44, c.type === 'repulsor' ? '#06d6a0' : '#a855f7');
          spawnParticles(orb.x, orb.y, 10, [c.type === 'repulsor' ? '#06d6a0' : '#d8b4fe', '#ffffff'], 130);
          if (window.GDAudio) window.GDAudio.coreDeflect(c.type === 'repulsor');
        }

        // Slingshot bonus for skimming past a core at speed
        if (!c.slingshotted && dist < c.coreR + 36 && (boosting || Math.abs(orb.vx) > 120)) {
          c.slingshotted = true;
          const bonus = 25 * multiplier;
          score += bonus;
          addHeat(15);
          spawnFloatingText(c.x, c.y - 18, `+SLINGSHOT +${bonus}`, '#d8b4fe');
        }
      }
    }

    // Clamp combined field velocity so steering always remains decisive
    fieldVx = clamp(fieldVx, -155, 155);

    // 5. Integrate position
    const baseStepSpeed = boosting ? fallSpeed * BOOST_MULT : fallSpeed;
    const effectiveFall = Math.max(46, baseStepSpeed + fieldVy);

    orb.x += (orb.vx + fieldVx) * dt;
    orb.x = clamp(orb.x, ORB_RADIUS + 3, CANVAS_W - ORB_RADIUS - 3);
    orb.y += effectiveFall * dt;
    distanceTraveled += effectiveFall * dt;
    depthM = Math.floor(distanceTraveled / 12);

    fallSpeed = Math.min(MAX_FALL_SPEED, fallSpeed + FALL_ACCEL * dt);

    // 6. Camera follow & world streaming
    const targetCamY = orb.y - CANVAS_H * 0.26;
    cameraY += (targetCamY - cameraY) * (1 - Math.exp(-8 * dt));
    ensureWorld();

    // 7. Polarity Inverter Ring checks
    for (const inv of inverters) {
      if (inv.triggered) continue;
      if (Math.abs(orb.y - inv.y) <= inv.h * 0.65 + ORB_RADIUS && Math.abs(orb.x - inv.x) <= inv.w * 0.5 + ORB_RADIUS) {
        inv.triggered = true;
        // Flip polarity of all upcoming shear bands & cores below this ring
        for (const sb of shearBands) {
          if (sb.yEnd > inv.y) sb.dir *= -1;
        }
        for (const c of cores) {
          if (c.y > inv.y) c.type = c.type === 'attractor' ? 'repulsor' : 'attractor';
        }
        const bonus = 25 * multiplier;
        score += bonus;
        addHeat(18);
        shakeMag = Math.max(shakeMag, 3);
        spawnShockwave(inv.x, inv.y, 92, '#38bdf8');
        spawnParticles(inv.x, inv.y, 16, ['#38bdf8', '#facc15', '#ffffff'], 150);
        spawnFloatingText(inv.x, inv.y - 16, `PHASE FLIP +${bonus}`, '#38bdf8');
        if (window.GDAudio) window.GDAudio.phaseInvert();
      }
    }

    // 8. Trail & speed lines
    trail.push({
      x: orb.x,
      y: orb.y,
      life: 1,
      hot: boosting || multiplier >= 4
    });
    if (trail.length > 26) trail.shift();
    for (let i = trail.length - 1; i >= 0; i--) {
      trail[i].life -= 2.4 * dt;
      if (trail[i].life <= 0) trail.splice(i, 1);
    }

    updateSpeedLines(dt, effectiveFall / BASE_FALL_SPEED);
    updateVFX(dt);

    // 9. Barrier collision, Near-Miss Graze & gate scoring
    const orbTop = orb.y - ORB_RADIUS;
    const orbBot = orb.y + ORB_RADIUS;

    for (const b of barriers) {
      const bTop = b.y;
      const bBot = b.y + BARRIER_HEIGHT;
      const gapLeft = b.gapCenter - b.gapWidth / 2;
      const gapRight = b.gapCenter + b.gapWidth / 2;

      if (orbBot > bTop && orbTop < bBot) {
        if (orb.x - ORB_RADIUS < gapLeft || orb.x + ORB_RADIUS > gapRight) {
          shakeMag = 9;
          spawnShockwave(orb.x, orb.y, 85, '#f472b6');
          spawnParticles(orb.x, orb.y, 34, C_PARTICLE, 220);
          if (window.GDAudio) window.GDAudio.crash();
          endGame();
          return;
        }
      }

      if (!b.passed && orbTop > bBot) {
        b.passed = true;
        barriersPassed++;

        const leftClear = (orb.x - ORB_RADIUS) - gapLeft;
        const rightClear = gapRight - (orb.x + ORB_RADIUS);
        const minClear = Math.min(leftClear, rightClear);

        let gained = 10 * multiplier;
        if (boosting) {
          gained += 5 * multiplier;
          addHeat(8);
        }

        if (!b.grazed && minClear <= GRAZE_MARGIN) {
          b.grazed = true;
          grazes++;
          addHeat(26);
          const grazeBonus = 15 * multiplier;
          gained += grazeBonus;
          shakeMag = Math.max(shakeMag, 3);
          const sparkX = leftClear <= rightClear ? gapLeft : gapRight;
          spawnParticles(sparkX, b.y + BARRIER_HEIGHT * 0.5, 14, ['#facc15', '#38bdf8', '#ffffff'], 140);
          spawnFloatingText(orb.x, b.y - 12, `+GRAZE! +${grazeBonus}`, '#facc15');
          if (window.GDAudio) window.GDAudio.graze(multiplier);
        } else {
          spawnParticles(orb.x, b.y + BARRIER_HEIGHT * 0.5, 6, [b.color, '#ffffff'], 95);
          if (window.GDAudio) window.GDAudio.gatePass(multiplier, boosting);
        }

        score += gained;
        updateHUD();
      }
    }

    // 10. Update velocity-reactive audio ambience & HUD depth/multiplier
    if (window.GDAudio) {
      const speedNorm = (fallSpeed - BASE_FALL_SPEED) / (MAX_FALL_SPEED - BASE_FALL_SPEED);
      window.GDAudio.setAmbience(true, speedNorm, boosting, activeFieldProx, activeShearStrength);
    }
    updateHUD();
  }

  // ─── HUD Updates ───────────────────────────────────────────
  function updateHUD() {
    hudScore.textContent = `Score: ${score}`;
    hudDepth.textContent = `${depthM}m`;
    hudHigh.textContent = `Best: ${highScore}`;
    hudMult.textContent = `×${multiplier}`;
    hudMult.classList.toggle('hud__mult--hot', multiplier >= 2 && multiplier < 5);
    hudMult.classList.toggle('hud__mult--max', multiplier >= 5);
  }

  // ─── Rendering ─────────────────────────────────────────────
  function roundRect(c, x, y, w, h, r) {
    if (w <= 0 || h <= 0) return;
    const rad = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + rad, y);
    c.lineTo(x + w - rad, y);
    c.quadraticCurveTo(x + w, y, x + w, y + rad);
    c.lineTo(x + w, y + h - rad);
    c.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    c.lineTo(x + rad, y + h);
    c.quadraticCurveTo(x, y + h, x, y + h - rad);
    c.lineTo(x, y + rad);
    c.quadraticCurveTo(x, y, x + rad, y);
    c.closePath();
  }

  function draw() {
    const w = CANVAS_W;
    const h = CANVAS_H;

    ctx.save();
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

    // Subtle micro-shake on graze / core deflect / crash
    if (shakeMag > 0.1) {
      const sx = (Math.random() - 0.5) * shakeMag * 1.4;
      const sy = (Math.random() - 0.5) * shakeMag * 1.4;
      ctx.translate(sx, sy);
    }

    // Background
    ctx.fillStyle = C_BG;
    ctx.fillRect(-10, -10, w + 20, h + 20);

    // Subtle scrolling grid
    ctx.strokeStyle = boosting ? 'rgba(56, 189, 248, 0.055)' : 'rgba(168, 85, 247, 0.04)';
    ctx.lineWidth = 0.6;
    const gridSize = 40;
    const gridOffset = ((cameraY % gridSize) + gridSize) % gridSize;
    for (let y = -gridOffset; y < h; y += gridSize) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    for (let x = 0; x <= w; x += gridSize) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }

    // Depth ruler markers along shaft edges
    const firstMark = Math.floor(cameraY / 240) * 240;
    ctx.save();
    ctx.font = '600 9px Orbitron, sans-serif';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.24)';
    for (let wy = firstMark; wy < cameraY + h + 240; wy += 240) {
      const sy = wy - cameraY;
      if (sy < -10 || sy > h + 10) continue;
      ctx.fillRect(0, sy, 8, 1);
      ctx.fillRect(w - 8, sy, 8, 1);
      const meters = Math.max(0, Math.floor(wy / 12));
      if (meters > 0) {
        ctx.fillText(`${meters}m`, 12, sy + 3);
      }
    }
    ctx.restore();

    // Edge speed-lines (intensify with Risk-Dive & multiplier)
    if (gameState !== 'start') {
      const lineAlphaScale = boosting || multiplier >= 3 ? 1.5 : 0.65;
      ctx.save();
      ctx.lineWidth = boosting ? 1.6 : 1;
      for (const sl of speedLines) {
        ctx.strokeStyle = boosting
          ? `rgba(250, 204, 21, ${Math.min(0.65, sl.alpha * lineAlphaScale)})`
          : `rgba(56, 189, 248, ${Math.min(0.45, sl.alpha * lineAlphaScale)})`;
        ctx.beginPath();
        ctx.moveTo(sl.x, sl.y);
        ctx.lineTo(sl.x, sl.y + sl.len);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Gravity Shear Streams
    for (const sb of shearBands) {
      const yTop = sb.yStart - cameraY;
      const yBot = sb.yEnd - cameraY;
      if (yBot < -20 || yTop > h + 20) continue;

      const isRight = sb.dir > 0;
      const baseRgb = isRight ? '56, 189, 248' : '244, 114, 182';
      const grad = ctx.createLinearGradient(0, yTop, 0, yBot);
      grad.addColorStop(0, `rgba(${baseRgb}, 0)`);
      grad.addColorStop(0.5, `rgba(${baseRgb}, 0.13)`);
      grad.addColorStop(1, `rgba(${baseRgb}, 0)`);

      ctx.save();
      ctx.fillStyle = grad;
      ctx.fillRect(0, yTop, w, yBot - yTop);

      // Dashed containment rails
      ctx.strokeStyle = `rgba(${baseRgb}, 0.28)`;
      ctx.lineWidth = 1;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(0, yTop + 4);
      ctx.lineTo(w, yTop + 4);
      ctx.moveTo(0, yBot - 4);
      ctx.lineTo(w, yBot - 4);
      ctx.stroke();
      ctx.setLineDash([]);

      // Scrolling directional chevrons
      const midY = (yTop + yBot) * 0.5;
      const spacing = 48;
      const scroll = ((simTime * 85 * sb.dir + sb.phase) % spacing + spacing) % spacing;
      ctx.strokeStyle = `rgba(${baseRgb}, 0.52)`;
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let cx = -spacing + scroll; cx < w + spacing; cx += spacing) {
        const tip = isRight ? 6 : -6;
        ctx.beginPath();
        ctx.moveTo(cx - tip, midY - 7);
        ctx.lineTo(cx + tip, midY);
        ctx.lineTo(cx - tip, midY + 7);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Polarity Inverter Rings
    for (const inv of inverters) {
      const sy = inv.y - cameraY;
      if (sy < -40 || sy > h + 40) continue;
      ctx.save();
      const pulse = 1 + Math.sin(simTime * 5 + inv.phase) * 0.08;
      ctx.globalAlpha = inv.triggered ? 0.22 : 0.9;
      ctx.strokeStyle = inv.triggered ? '#64748b' : '#38bdf8';
      ctx.lineWidth = 2.2;
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = inv.triggered ? 0 : 12;
      ctx.beginPath();
      ctx.ellipse(inv.x, sy, (inv.w * 0.5) * pulse, (inv.h * 0.5) * pulse, 0, 0, Math.PI * 2);
      ctx.stroke();

      if (!inv.triggered) {
        ctx.font = '700 8px Orbitron, sans-serif';
        ctx.fillStyle = '#bae6fd';
        ctx.textAlign = 'center';
        ctx.fillText('INVERT', inv.x, sy + 3);
      }
      ctx.restore();
    }

    // Singularity & Repulsor Cores
    for (const c of cores) {
      const sy = c.y - cameraY;
      if (sy < -c.fieldR - 20 || sy > h + c.fieldR + 20) continue;
      const isRep = c.type === 'repulsor';
      const color = isRep ? '#06d6a0' : '#a855f7';
      const rgb = isRep ? '6, 214, 160' : '168, 85, 247';

      ctx.save();
      // Field gradient aura
      const aura = ctx.createRadialGradient(c.x, sy, c.coreR * 0.5, c.x, sy, c.fieldR);
      aura.addColorStop(0, `rgba(${rgb}, 0.28)`);
      aura.addColorStop(0.55, `rgba(${rgb}, 0.08)`);
      aura.addColorStop(1, `rgba(${rgb}, 0)`);
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(c.x, sy, c.fieldR, 0, Math.PI * 2);
      ctx.fill();

      // Animated pulsing gravity field rings
      const phaseA = (simTime * 0.65 + c.phase) % 1;
      const phaseB = (phaseA + 0.5) % 1;
      [phaseA, phaseB].forEach((p) => {
        const ringFrac = isRep ? p : 1 - p;
        const ringR = c.coreR + ringFrac * (c.fieldR - c.coreR);
        ctx.strokeStyle = `rgba(${rgb}, ${(1 - ringFrac) * 0.35})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(c.x, sy, ringR, 0, Math.PI * 2);
        ctx.stroke();
      });

      // Outer field perimeter dash
      ctx.strokeStyle = `rgba(${rgb}, 0.22)`;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.arc(c.x, sy, c.fieldR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Core node
      ctx.shadowColor = color;
      ctx.shadowBlur = 18;
      ctx.fillStyle = isRep ? '#064e3b' : '#090514';
      ctx.strokeStyle = isRep ? '#6ee7b7' : '#d8b4fe';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(c.x, sy, c.coreR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Polarity glyph (+ repulse / • attract)
      ctx.fillStyle = '#ffffff';
      ctx.shadowBlur = 0;
      if (isRep) {
        ctx.fillRect(c.x - 4, sy - 1, 8, 2);
        ctx.fillRect(c.x - 1, sy - 4, 2, 8);
      } else {
        ctx.beginPath();
        ctx.arc(c.x, sy, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Active Gravity Tether between Orb and nearest influencing Core
    if (activeCoreTether && gameState === 'playing') {
      const orbSY = orb.y - cameraY;
      const coreSY = activeCoreTether.y - cameraY;
      const isRep = activeCoreTether.type === 'repulsor';
      ctx.save();
      ctx.strokeStyle = isRep
        ? `rgba(6, 214, 160, ${0.25 + activeCoreTether.prox * 0.55})`
        : `rgba(216, 180, 254, ${0.25 + activeCoreTether.prox * 0.55})`;
      ctx.lineWidth = 1.4 + activeCoreTether.prox * 1.4;
      ctx.setLineDash([5, 5]);
      ctx.lineDashOffset = (isRep ? -1 : 1) * simTime * 48;
      ctx.beginPath();
      ctx.moveTo(orb.x, orbSY);
      ctx.lineTo(activeCoreTether.x, coreSY);
      ctx.stroke();
      ctx.restore();
    }

    // Barriers
    for (const b of barriers) {
      const screenY = b.y - cameraY;
      if (screenY < -24 || screenY > h + 24) continue;

      const gapLeft = b.gapCenter - b.gapWidth / 2;
      const gapRight = b.gapCenter + b.gapWidth / 2;
      const glowVal = 0.72 + Math.sin(simTime * 3 + b.glowPhase) * 0.22;

      ctx.save();
      // Subtle slide track guide for moving Phase Gates
      if (b.slideAmp > 0) {
        const minL = Math.max(12, b.baseGapCenter - b.slideAmp - b.gapWidth / 2);
        const maxR = Math.min(w - 12, b.baseGapCenter + b.slideAmp + b.gapWidth / 2);
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.16)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 4]);
        ctx.beginPath();
        ctx.moveTo(minL, screenY + BARRIER_HEIGHT / 2);
        ctx.lineTo(maxR, screenY + BARRIER_HEIGHT / 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.shadowColor = b.color;
      ctx.shadowBlur = 10 * glowVal;
      ctx.fillStyle = b.color;
      ctx.globalAlpha = 0.88;

      if (gapLeft > 0) {
        roundRect(ctx, 0, screenY, gapLeft, BARRIER_HEIGHT, 3);
        ctx.fill();
      }
      if (gapRight < w) {
        roundRect(ctx, gapRight, screenY, w - gapRight, BARRIER_HEIGHT, 3);
        ctx.fill();
      }

      // Gap edge beacons (gold tint on sliding gates)
      const capColor = b.slideAmp > 0 ? '#facc15' : '#ffffff';
      ctx.fillStyle = capColor;
      ctx.globalAlpha = 0.75 * glowVal;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(gapLeft, screenY + BARRIER_HEIGHT / 2, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(gapRight, screenY + BARRIER_HEIGHT / 2, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Shockwaves
    for (const sw of shockwaves) {
      const sy = sw.y - cameraY;
      ctx.save();
      ctx.globalAlpha = sw.life * 0.7;
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(sw.x, sy, sw.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Plasma Trail
    for (const t of trail) {
      const sy = t.y - cameraY;
      if (sy < -24 || sy > h + 24) continue;
      ctx.save();
      ctx.globalAlpha = t.life * (t.hot ? 0.45 : 0.3);
      ctx.fillStyle = t.hot ? '#38bdf8' : C_ORB;
      ctx.beginPath();
      ctx.arc(t.x, sy, ORB_RADIUS * t.life * (t.hot ? 0.85 : 0.68), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Player Orb (hidden after crash so shatter reads cleanly)
    if (gameState !== 'gameover') {
      const orbSY = orb.y - cameraY;
      const orbPulse = 1 + Math.sin(simTime * 5) * 0.06;
      const hotColor = multiplier >= 5 ? '#facc15' : (boosting ? '#38bdf8' : C_ORB);

      // Outer aura
      ctx.save();
      ctx.globalAlpha = boosting ? 0.28 : 0.16;
      ctx.fillStyle = hotColor;
      ctx.beginPath();
      ctx.arc(orb.x, orbSY, ORB_RADIUS * (boosting ? 2.6 : 2.2) * orbPulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Main orb body (slightly elongated vertically during Risk-Dive)
      ctx.save();
      ctx.translate(orb.x, orbSY);
      if (boosting) ctx.scale(0.92, 1.18);
      ctx.shadowColor = hotColor;
      ctx.shadowBlur = boosting ? 24 : 16;
      const orbGrad = ctx.createRadialGradient(-3, -3, 1, 0, 0, ORB_RADIUS);
      orbGrad.addColorStop(0, '#ffffff');
      orbGrad.addColorStop(0.35, C_ORB_CORE);
      orbGrad.addColorStop(0.7, hotColor);
      orbGrad.addColorStop(1, 'rgba(168, 85, 247, 0.7)');
      ctx.fillStyle = orbGrad;
      ctx.beginPath();
      ctx.arc(0, 0, ORB_RADIUS * orbPulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Particles
    for (const p of particles) {
      const sy = p.y - cameraY;
      if (sy < -20 || sy > h + 20) continue;
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life * 0.88);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, sy, Math.max(0.4, p.r * p.life), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Floating world-space callouts (+GRAZE!, PHASE FLIP, x3 OVERVELOCITY)
    ctx.save();
    ctx.font = '700 11px Orbitron, sans-serif';
    ctx.textAlign = 'center';
    for (const ft of floatingTexts) {
      const sy = ft.y - cameraY;
      if (sy < -20 || sy > h + 20) continue;
      ctx.globalAlpha = Math.max(0, Math.min(1, ft.life));
      ctx.fillStyle = ft.color;
      ctx.shadowColor = ft.color;
      ctx.shadowBlur = 8;
      ctx.fillText(ft.text, ft.x, sy);
    }
    ctx.restore();

    // Top-edge Overvelocity Heat Bar (zero clutter, peripheral vision gauge)
    if (gameState === 'playing' || gameState === 'paused') {
      ctx.save();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.fillRect(0, 0, w, 3);
      if (heat > 0) {
        const barW = (heat / 100) * w;
        const barGrad = ctx.createLinearGradient(0, 0, w, 0);
        barGrad.addColorStop(0, '#a855f7');
        barGrad.addColorStop(0.5, '#06d6a0');
        barGrad.addColorStop(1, '#facc15');
        ctx.fillStyle = barGrad;
        ctx.fillRect(0, 0, barW, 3);
      }
      ctx.restore();
    }

    // Subtle edge vignette
    const vignette = ctx.createRadialGradient(w / 2, h / 2, h * 0.34, w / 2, h / 2, h * 0.78);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(0,0,0,0.38)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, w, h);

    ctx.restore();
  }

  // ─── Game Flow ─────────────────────────────────────────────
  function startGame() {
    if (window.GDAudio) {
      window.GDAudio.unlock();
      window.GDAudio.uiClick();
    }
    gameState = 'playing';
    setOverlayVisible(startOvl, false);
    setOverlayVisible(pauseOvl, false);
    setOverlayVisible(gameoverOvl, false);
    pointerSteer.active = false;
    pointerSteer.diving = false;
    initGame();
  }

  function togglePause() {
    if (gameState === 'playing') {
      gameState = 'paused';
      setOverlayVisible(pauseOvl, true);
      if (window.GDAudio) window.GDAudio.setAmbience(false, 0, false, 0, 0);
    } else if (gameState === 'paused') {
      gameState = 'playing';
      setOverlayVisible(pauseOvl, false);
      lastFrameTime = performance.now();
    }
  }

  function endGame() {
    gameState = 'gameover';
    gameOverTime = performance.now();
    pointerSteer.active = false;
    pointerSteer.diving = false;
    if (window.GDAudio) window.GDAudio.setAmbience(false, 0, false, 0, 0);

    const isNewBest = score > highScore;
    if (isNewBest) {
      highScore = score;
      saveInt(SCORE_KEY, highScore);
    }
    if (depthM > bestDepth) {
      bestDepth = depthM;
      saveInt(DEPTH_KEY, bestDepth);
    }

    finalScoreE.textContent = String(score);
    finalHighE.textContent = `Best: ${highScore}`;
    finalDepthE.textContent = `Depth: ${depthM}m`;
    finalBestDepthE.textContent = `Best: ${bestDepth}m`;
    finalGrazesE.textContent = `Grazes: ${grazes} · Peak ×${peakMult}`;
    newBestE.classList.toggle('overlay--hidden', !isNewBest);

    setOverlayVisible(gameoverOvl, true);
    updateHUD();
  }

  // ─── Main Loop ─────────────────────────────────────────────
  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, Math.max(0, (now - lastFrameTime) / 1000));
    lastFrameTime = now;

    if (gameState === 'playing') {
      accumulator += dt;
      while (accumulator >= FIXED_DT) {
        stepGame(FIXED_DT);
        accumulator -= FIXED_DT;
        if (gameState !== 'playing') break;
      }
    } else if (gameState === 'start') {
      simTime += dt;
    } else if (gameState === 'gameover') {
      simTime += dt;
      updateVFX(dt);
    }

    draw();
  }

  // ─── Input Handling ────────────────────────────────────────
  const IGNORED_START_KEYS = new Set([
    'Shift', 'Control', 'Alt', 'Meta', 'Tab', 'CapsLock', 'Escape',
    'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12'
  ]);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'm' || e.key === 'M') {
      e.preventDefault();
      toggleAudioMute();
      return;
    }

    if (e.key === 'p' || e.key === 'P' || (e.key === 'Escape' && (gameState === 'playing' || gameState === 'paused'))) {
      if (gameState === 'playing' || gameState === 'paused') {
        e.preventDefault();
        togglePause();
        return;
      }
    }

    if (canRestart()) {
      if (!IGNORED_START_KEYS.has(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(e.key)) {
          e.preventDefault();
        }
        startGame();
      }
      return;
    }

    keysDown[e.key] = true;
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(e.key)) {
      e.preventDefault();
    }
  });

  document.addEventListener('keyup', (e) => {
    delete keysDown[e.key];
  });

  window.addEventListener('blur', () => {
    for (const k of Object.keys(keysDown)) delete keysDown[k];
    pointerSteer.active = false;
    pointerSteer.diving = false;
  });

  // Mobile buttons (unified pointer events)
  function handleMobileDown(btn, dir) {
    if (canRestart()) {
      startGame();
      return;
    }
    if (gameState === 'paused') {
      togglePause();
      return;
    }
    btn.classList.add('is-active');
    if (dir === 'left') keysDown['ArrowLeft'] = true;
    else if (dir === 'right') keysDown['ArrowRight'] = true;
    else if (dir === 'boost') keysDown['boost'] = true;
  }

  function handleMobileUp(btn, dir) {
    btn.classList.remove('is-active');
    if (dir === 'left') delete keysDown['ArrowLeft'];
    else if (dir === 'right') delete keysDown['ArrowRight'];
    else if (dir === 'boost') delete keysDown['boost'];
  }

  mobileBtns.forEach((btn) => {
    const dir = btn.dataset.dir;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      handleMobileDown(btn, dir);
    });
    btn.addEventListener('pointerup', (e) => {
      e.preventDefault();
      handleMobileUp(btn, dir);
    });
    btn.addEventListener('pointercancel', () => handleMobileUp(btn, dir));
    btn.addEventListener('pointerleave', () => handleMobileUp(btn, dir));
  });

  // Canvas / overlay tap & direct pointer-drag steering
  function clientToLogicalX(clientX) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return CANVAS_W / 2;
    return clamp(((clientX - rect.left) / rect.width) * CANVAS_W, ORB_RADIUS + 4, CANVAS_W - ORB_RADIUS - 4);
  }

  wrapEl.addEventListener('pointerdown', (e) => {
    if (canRestart()) {
      startGame();
      return;
    }
    if (gameState === 'paused') {
      togglePause();
      return;
    }
    if (gameState !== 'playing') return;
    pointerSteer.active = true;
    pointerSteer.pointerId = e.pointerId;
    pointerSteer.targetX = clientToLogicalX(e.clientX);
    pointerSteer.startY = e.clientY;
    pointerSteer.diving = false;
    if (canvas.setPointerCapture) {
      try { canvas.setPointerCapture(e.pointerId); } catch {}
    }
  });

  wrapEl.addEventListener('pointermove', (e) => {
    if (gameState !== 'playing' || !pointerSteer.active || e.pointerId !== pointerSteer.pointerId) return;
    pointerSteer.targetX = clientToLogicalX(e.clientX);
    pointerSteer.diving = (e.clientY - pointerSteer.startY) > 34;
  });

  function releasePointerSteer(e) {
    if (e.pointerId !== pointerSteer.pointerId) return;
    pointerSteer.active = false;
    pointerSteer.pointerId = null;
    pointerSteer.diving = false;
  }
  wrapEl.addEventListener('pointerup', releasePointerSteer);
  wrapEl.addEventListener('pointercancel', releasePointerSteer);

  // ─── Boot ──────────────────────────────────────────────────
  highScore = loadInt(SCORE_KEY, 'gravityDropHigh');
  bestDepth = loadInt(DEPTH_KEY, null);
  syncMuteUI();
  resize();
  initGame();
  requestAnimationFrame(loop);
})();
