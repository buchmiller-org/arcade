/* ============================================
   Starfield Survivor — Game Loop & Logic
   ============================================ */

const Game = (() => {
  // ── Constants & State ──────────────────────
  const STATES = { TITLE: 0, PLAYING: 1, PAUSED: 2, DYING: 3, GAME_OVER: 4 };
  const STORAGE_HIGH_KEY = 'arcade.starfield-survivor.high-score';
  const LEGACY_HIGH_KEY = 'ss_highScore';
  const FIXED_DT = 1 / 60;
  const SLOW_MO_DURATION = 4;
  const SLOW_MO_FACTOR = 0.35;
  const DEATH_DURATION = 1.8;
  const DEATH_SLOW_FACTOR = 0.2;

  let state = STATES.TITLE;
  let canvas, container, renderer;
  let player, starfield, particles;
  let debris = [];
  let powerups = [];
  let grazeArcs = [];
  let empWaves = [];
  let popups = [];

  let score = 0;
  let elapsed = 0;
  let grazeCount = 0;
  let empVaporized = 0;
  let grazeChain = 0;
  let grazeChainTimer = 0;
  let highScore = loadHighScore();

  let lastTime = 0;
  let accumulator = 0;
  let hitstopTimer = 0;
  let gameOverLockout = 0;
  let animFrameId = null;

  // Slow-mo
  let slowMoActive = false;
  let slowMoTimer = 0;

  // Death sequence
  let deathTimer = 0;
  let deathX = 0;
  let deathY = 0;
  let deathParticleTimer = 0;

  // Spawning
  let spawnTimer = 0;
  let waveNumber = 0;
  let difficultyMult = 1;
  let powerupTimer = 0;

  // Input (strictly decoupled keyboard vs pointer)
  let inputMode = 'pointer';
  let pointerX = ARENA_W / 2;
  let pointerY = ARENA_H * 0.75;
  let lastMouseClientX = null;
  let lastMouseClientY = null;
  let lastTapTime = 0;
  let lastTapX = 0;
  let lastTapY = 0;
  const keys = Object.create(null);

  // ── DOM refs ───────────────────────────────
  let titleScreen, pauseScreen, gameOverScreen;
  let goScoreEl, goTimeEl, goGrazeEl, goEmpEl, goHighEl, goNewBestEl;
  let muteBtn, empBtn;

  // ── Guarded Persistence ────────────────────
  function loadHighScore() {
    try {
      const raw = window.localStorage.getItem(STORAGE_HIGH_KEY)
        ?? window.localStorage.getItem(LEGACY_HIGH_KEY);
      const val = parseFloat(raw);
      return Number.isFinite(val) && val > 0 ? val : 0;
    } catch {
      return 0;
    }
  }

  function saveHighScore(val) {
    try {
      window.localStorage.setItem(STORAGE_HIGH_KEY, String(Math.floor(val)));
    } catch {
      // Ignore private browsing or quota errors
    }
  }

  // ── Init ───────────────────────────────────
  function init() {
    canvas = document.getElementById('game-canvas');
    container = document.getElementById('game-container');
    renderer = new Renderer(canvas);
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    // DOM
    titleScreen = document.getElementById('screen-title');
    pauseScreen = document.getElementById('screen-pause');
    gameOverScreen = document.getElementById('screen-gameover');
    goScoreEl = document.getElementById('go-score');
    goTimeEl = document.getElementById('go-time');
    goGrazeEl = document.getElementById('go-graze');
    goEmpEl = document.getElementById('go-emp');
    goHighEl = document.getElementById('go-high');
    goNewBestEl = document.getElementById('go-new-best');
    muteBtn = document.getElementById('btn-mute');
    empBtn = document.getElementById('btn-emp');

    syncMuteButton();

    // Pointer & Touch input
    canvas.addEventListener('mousemove', onMouseMove);
    canvas.addEventListener('contextmenu', onContextMenu);
    canvas.addEventListener('touchstart', onTouchStart, { passive: false });
    canvas.addEventListener('touchmove', onTouchMove, { passive: false });

    // Keyboard input
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    document.addEventListener('visibilitychange', onVisibilityChange);

    // UI Buttons
    document.getElementById('btn-start').addEventListener('click', () => {
      if (window.SSAudio) window.SSAudio.uiClick();
      startGame();
    });
    document.getElementById('btn-retry').addEventListener('click', () => {
      if (window.SSAudio) window.SSAudio.uiClick();
      startGame();
    });
    document.getElementById('btn-resume').addEventListener('click', () => {
      if (window.SSAudio) window.SSAudio.uiClick();
      resumeGame();
    });
    muteBtn.addEventListener('click', () => {
      if (window.SSAudio) {
        window.SSAudio.toggleMute();
        syncMuteButton();
      }
    });
    empBtn.addEventListener('pointerdown', e => {
      e.stopPropagation();
      e.preventDefault();
      tryTriggerEmpDash();
    });

    // Initialize ambient starfield
    starfield = new StarField(ARENA_W, ARENA_H);
    particles = new ParticleSystem();
    lastTime = performance.now();
    animFrameId = requestAnimationFrame(loop);
  }

  function resizeCanvas() {
    if (!container || !renderer) return;
    const w = container.clientWidth || ARENA_W;
    const h = container.clientHeight || ARENA_H;
    renderer.resize(w, h);
  }

  function syncMuteButton() {
    if (!muteBtn || !window.SSAudio) return;
    const isMuted = window.SSAudio.isMuted();
    muteBtn.textContent = isMuted ? '🔇 MUTE' : '🔊 SFX';
    muteBtn.setAttribute('aria-pressed', isMuted ? 'true' : 'false');
    muteBtn.classList.toggle('mute-btn--muted', isMuted);
  }

  function clientToLogical(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = rect.width > 0 ? ARENA_W / rect.width : 1;
    const scaleY = rect.height > 0 ? ARENA_H / rect.height : 1;
    return {
      x: Math.max(0, Math.min(ARENA_W, (clientX - rect.left) * scaleX)),
      y: Math.max(0, Math.min(ARENA_H, (clientY - rect.top) * scaleY)),
    };
  }

  // ── Input Handlers ─────────────────────────
  function onMouseMove(e) {
    if (lastMouseClientX !== null) {
      const moved = Math.hypot(e.clientX - lastMouseClientX, e.clientY - lastMouseClientY);
      if (moved < 1.5) return;
    }
    lastMouseClientX = e.clientX;
    lastMouseClientY = e.clientY;
    const pos = clientToLogical(e.clientX, e.clientY);
    pointerX = pos.x;
    pointerY = pos.y;
    inputMode = 'pointer';
  }

  function onContextMenu(e) {
    if (state === STATES.PLAYING) {
      e.preventDefault();
      tryTriggerEmpDash();
    }
  }

  function onTouchStart(e) {
    e.preventDefault();
    if (!e.touches || e.touches.length === 0) return;
    const touch = e.touches[0];
    const pos = clientToLogical(touch.clientX, touch.clientY);
    pointerX = pos.x;
    pointerY = Math.max(HUD_HEIGHT + 18, pos.y - 30);
    inputMode = 'pointer';

    const now = performance.now();
    const tapDist = Math.hypot(pos.x - lastTapX, pos.y - lastTapY);
    if (now - lastTapTime < 280 && tapDist < 65) {
      tryTriggerEmpDash();
      lastTapTime = 0;
    } else {
      lastTapTime = now;
      lastTapX = pos.x;
      lastTapY = pos.y;
    }
  }

  function onTouchMove(e) {
    e.preventDefault();
    if (!e.touches || e.touches.length === 0) return;
    const touch = e.touches[0];
    const pos = clientToLogical(touch.clientX, touch.clientY);
    pointerX = pos.x;
    pointerY = Math.max(HUD_HEIGHT + 18, pos.y - 30);
    inputMode = 'pointer';
  }

  function isMovementKey(key) {
    return (
      key === 'ArrowLeft' || key === 'ArrowRight' ||
      key === 'ArrowUp' || key === 'ArrowDown' ||
      key === 'a' || key === 'A' ||
      key === 'd' || key === 'D' ||
      key === 'w' || key === 'W' ||
      key === 's' || key === 'S'
    );
  }

  function onKeyDown(e) {
    const k = e.key;

    if (k === 'm' || k === 'M') {
      e.preventDefault();
      if (window.SSAudio) {
        window.SSAudio.toggleMute();
        syncMuteButton();
      }
      return;
    }

    if (k === 'p' || k === 'P' || k === 'Escape') {
      if (state === STATES.PLAYING) {
        e.preventDefault();
        pauseGame();
        return;
      }
      if (state === STATES.PAUSED) {
        e.preventDefault();
        resumeGame();
        return;
      }
    }

    if (state === STATES.TITLE && (k === 'Enter' || k === ' ')) {
      e.preventDefault();
      if (window.SSAudio) window.SSAudio.uiClick();
      startGame();
      return;
    }

    if (state === STATES.GAME_OVER && gameOverLockout <= 0 && (k === 'Enter' || k === ' ')) {
      e.preventDefault();
      if (window.SSAudio) window.SSAudio.uiClick();
      startGame();
      return;
    }

    if (isMovementKey(k)) {
      if (k.startsWith('Arrow')) e.preventDefault();
      keys[k] = true;
      inputMode = 'keyboard';
      return;
    }

    if (state === STATES.PLAYING && (k === ' ' || k === 'Shift')) {
      e.preventDefault();
      tryTriggerEmpDash();
    }
  }

  function onKeyUp(e) {
    if (isMovementKey(e.key)) {
      keys[e.key] = false;
    }
  }

  function onVisibilityChange() {
    if (document.hidden) {
      if (window.SSAudio) window.SSAudio.setThruster(false, 0, false, false);
      if (state === STATES.PLAYING) {
        pauseGame();
      }
    }
  }

  // ── Start / Pause / Game Over ──────────────
  function startGame() {
    player = new Player(ARENA_W / 2, ARENA_H * 0.75);
    pointerX = player.x;
    pointerY = player.y;
    debris = [];
    powerups = [];
    grazeArcs = [];
    empWaves = [];
    popups = [];
    particles = new ParticleSystem();

    score = 0;
    elapsed = 0;
    grazeCount = 0;
    empVaporized = 0;
    grazeChain = 0;
    grazeChainTimer = 0;
    spawnTimer = 0;
    waveNumber = 0;
    difficultyMult = 1;
    powerupTimer = 0;
    slowMoActive = false;
    slowMoTimer = 0;
    hitstopTimer = 0;
    accumulator = 0;
    gameOverLockout = 0;

    titleScreen.classList.remove('screen--active');
    pauseScreen.classList.remove('screen--active');
    gameOverScreen.classList.remove('screen--active');
    state = STATES.PLAYING;
    updateEmpButtonUI();
  }

  function pauseGame() {
    if (state !== STATES.PLAYING) return;
    state = STATES.PAUSED;
    pauseScreen.classList.add('screen--active');
    if (window.SSAudio) window.SSAudio.setThruster(false, 0, false, false);
    updateEmpButtonUI();
  }

  function resumeGame() {
    if (state !== STATES.PAUSED) return;
    pauseScreen.classList.remove('screen--active');
    lastTime = performance.now();
    accumulator = 0;
    state = STATES.PLAYING;
    updateEmpButtonUI();
  }

  function gameOver() {
    state = STATES.GAME_OVER;
    gameOverLockout = 0.45;
    if (window.SSAudio) window.SSAudio.setThruster(false, 0, false, false);

    let isNewBest = false;
    if (score > highScore) {
      highScore = score;
      isNewBest = true;
      saveHighScore(highScore);
    }

    const mins = Math.floor(elapsed / 60);
    const secs = Math.floor(elapsed % 60);
    goScoreEl.textContent = Math.floor(score).toLocaleString();
    goTimeEl.textContent = `${mins}:${secs.toString().padStart(2, '0')}`;
    goGrazeEl.textContent = String(grazeCount);
    goEmpEl.textContent = String(empVaporized);
    goHighEl.textContent = Math.floor(highScore).toLocaleString();
    goNewBestEl.hidden = !isNewBest;

    gameOverScreen.classList.add('screen--active');
    updateEmpButtonUI();
    renderer.shake(15);
    renderer.flashScreen(0, 0.45);
  }

  function updateEmpButtonUI() {
    if (!empBtn) return;
    const show = state === STATES.PLAYING && player && player.alive;
    empBtn.classList.toggle('emp-btn--visible', Boolean(show));
    if (!show) return;
    const pct = Math.max(0, Math.min(100, (player.surge / player.maxSurge) * 100));
    empBtn.style.setProperty('--surge-pct', `${pct.toFixed(0)}%`);
    const ready = player.surge >= player.maxSurge && !player.dashing;
    empBtn.classList.toggle('emp-btn--ready', ready);
    empBtn.textContent = ready ? '⚡ EMP' : `⚡ ${Math.floor(pct)}%`;
  }

  // ── Graze, Popups & Phase Dash / EMP ───────
  function addPopup(x, y, text, color, large = false) {
    popups.push({
      x,
      y,
      vy: -36,
      text,
      color,
      large,
      life: large ? 1.15 : 0.72,
      maxLife: large ? 1.15 : 0.72,
    });
  }

  function spawnGrazeArc(sx, sy) {
    if (!player) return;
    const midX = (sx + player.x) * 0.5 + (Math.random() - 0.5) * 18;
    const midY = (sy + player.y) * 0.5 + (Math.random() - 0.5) * 18;
    grazeArcs.push({
      points: [
        { x: sx, y: sy },
        { x: midX, y: midY },
        { x: player.x, y: player.y },
      ],
      color: Math.random() < 0.5 ? '#38bdf8' : '#c084fc',
      life: 0.16,
      maxLife: 0.16,
    });
  }

  function registerGraze(sourceX, sourceY, surgeGain = 20) {
    if (!player || !player.alive) return;
    grazeCount++;
    grazeChain++;
    grazeChainTimer = 2.2;

    const pts = 50 + Math.min(100, (grazeChain - 1) * 15);
    score += pts;

    const becameReady = player.addSurge(surgeGain);

    spawnGrazeArc(sourceX, sourceY);
    particles.emit(player.x, player.y, 7, {
      hue: 280,
      speed: 95,
      life: 0.38,
      size: 3,
      type: 'graze',
    });
    addPopup(player.x, player.y - 24, `+${pts}`, '#d8b4fe', false);
    renderer.shake(2.2);

    if (window.SSAudio) {
      window.SSAudio.graze(grazeChain);
      if (becameReady) window.SSAudio.surgeReady();
    }
    if (becameReady) {
      addPopup(player.x, player.y - 42, '⚡ EMP READY!', '#06d6a0', true);
    }
  }

  function getKeyboardVector() {
    let kx = 0;
    let ky = 0;
    if (keys['ArrowLeft'] || keys['a'] || keys['A']) kx -= 1;
    if (keys['ArrowRight'] || keys['d'] || keys['D']) kx += 1;
    if (keys['ArrowUp'] || keys['w'] || keys['W']) ky -= 1;
    if (keys['ArrowDown'] || keys['s'] || keys['S']) ky += 1;
    return { kx, ky };
  }

  function tryTriggerEmpDash() {
    if (state !== STATES.PLAYING || !player || !player.alive) return;
    if (player.surge < player.maxSurge || player.dashing) return;

    let dx = 0;
    let dy = -1;
    if (inputMode === 'keyboard') {
      const { kx, ky } = getKeyboardVector();
      if (kx !== 0 || ky !== 0) {
        dx = kx;
        dy = ky;
      } else if (Math.hypot(player.vx, player.vy) > 10) {
        dx = player.vx;
        dy = player.vy;
      } else {
        dx = player.facingX;
        dy = player.facingY;
      }
    } else {
      const pdx = pointerX - player.x;
      const pdy = pointerY - player.y;
      if (Math.hypot(pdx, pdy) > 12) {
        dx = pdx;
        dy = pdy;
      } else if (Math.hypot(player.vx, player.vy) > 10) {
        dx = player.vx;
        dy = player.vy;
      } else {
        dx = player.facingX;
        dy = player.facingY;
      }
    }

    const originX = player.x;
    const originY = player.y;
    player.startDash(dx, dy);

    empWaves.push({
      x: originX,
      y: originY,
      radius: 22,
      maxRadius: 230,
      life: 0.42,
      maxLife: 0.42,
      rot: Math.random() * Math.PI,
    });

    particles.emit(originX, originY, 22, {
      hue: 190,
      speed: 240,
      life: 0.5,
      size: 4,
      type: 'emp',
    });

    hitstopTimer = 0.045;
    renderer.shake(11);
    renderer.flashScreen(190, 0.22);

    // Estimate nearby hazards for audio cascade
    let nearCount = 0;
    for (const d of debris) {
      if (d.x !== undefined && Math.hypot(d.x - originX, d.y - originY) <= 230) {
        nearCount++;
      }
    }
    if (window.SSAudio) window.SSAudio.empDash(nearCount);
    updateEmpButtonUI();
  }

  function applyEmpToDebris(wave) {
    for (let i = debris.length - 1; i >= 0; i--) {
      const d = debris[i];
      let hit = false;
      let hx = wave.x;
      let hy = wave.y;

      if (d.type === DEBRIS_TYPES.PULSE_RING) {
        if (d.phase === 'telegraph' && Math.hypot(d.cx - wave.x, d.cy - wave.y) <= wave.radius) {
          hit = true;
          hx = d.cx;
          hy = d.cy;
        }
      } else if (d.type === DEBRIS_TYPES.LASER_BEAM) {
        if (d.phase === 'telegraph' && d.distanceToPoint(wave.x, wave.y) <= wave.radius * 0.55) {
          hit = true;
          hx = d.originX;
          hy = d.originY;
        }
      } else if (d.x !== undefined) {
        const dist = Math.hypot(d.x - wave.x, d.y - wave.y);
        if (dist <= wave.radius + (d.radius || 0)) {
          hit = true;
          hx = d.x;
          hy = d.y;
        }
      }

      if (hit) {
        empVaporized++;
        score += 100;
        particles.emit(hx, hy, 10, {
          hue: 195,
          speed: 140,
          life: 0.45,
          size: 3.5,
          type: 'emp',
        });
        addPopup(hx, hy - 8, '+100', '#38bdf8', false);
        debris.splice(i, 1);
      }
    }
  }

  // ── Main Loop (Fixed 1/60 Simulation) ──────
  function loop(timestamp) {
    const rawDt = Math.min((timestamp - lastTime) / 1000, 0.05);
    lastTime = timestamp;

    if (gameOverLockout > 0) {
      gameOverLockout = Math.max(0, gameOverLockout - rawDt);
    }

    if (state !== STATES.PAUSED) {
      renderer.updateEffects(rawDt);
      starfield.update(rawDt, ARENA_W, ARENA_H);
    }

    if (state === STATES.PLAYING) {
      if (hitstopTimer > 0) {
        hitstopTimer = Math.max(0, hitstopTimer - rawDt);
      } else {
        accumulator += rawDt;
        while (accumulator >= FIXED_DT) {
          accumulator -= FIXED_DT;
          stepPlaying(FIXED_DT);
          if (state !== STATES.PLAYING) break;
        }
      }
      if (state === STATES.PLAYING && window.SSAudio && player) {
        window.SSAudio.setThruster(true, player.thrust, slowMoActive, player.dashing);
      }
      updateEmpButtonUI();
    } else if (state === STATES.DYING) {
      accumulator += rawDt;
      while (accumulator >= FIXED_DT) {
        accumulator -= FIXED_DT;
        stepDying(FIXED_DT);
        if (state !== STATES.DYING) break;
      }
    } else if (state === STATES.TITLE || state === STATES.GAME_OVER) {
      particles.update(rawDt);
    }

    renderFrame();
    animFrameId = requestAnimationFrame(loop);
  }

  // ── Simulation Step ────────────────────────
  function stepPlaying(rawDt) {
    let dt = rawDt;
    if (slowMoActive) {
      dt *= SLOW_MO_FACTOR;
      slowMoTimer -= rawDt;
      if (slowMoTimer <= 0) {
        slowMoActive = false;
        slowMoTimer = 0;
      }
    }

    elapsed += rawDt;
    score += rawDt * 10;

    if (grazeChainTimer > 0) {
      grazeChainTimer -= rawDt;
      if (grazeChainTimer <= 0) {
        grazeChain = 0;
      }
    }

    // Wave escalation every 12 seconds
    const expectedWave = Math.floor(elapsed / 12);
    if (expectedWave > waveNumber) {
      waveNumber = expectedWave;
      difficultyMult = 1 + waveNumber * 0.13;
      addPopup(ARENA_W / 2, ARENA_H * 0.28, `WAVE ${waveNumber + 1}`, '#38bdf8', true);
      if (window.SSAudio) window.SSAudio.waveUp();
    }

    // Update player
    const { kx, ky } = getKeyboardVector();
    player.update(rawDt, {
      mode: inputMode,
      keyX: kx,
      keyY: ky,
      targetX: pointerX,
      targetY: pointerY,
    }, ARENA_W, ARENA_H);

    // GravityMine gravitational pull on player
    if (!player.dashing) {
      for (const d of debris) {
        if (d.type === DEBRIS_TYPES.GRAVITY_MINE && d.anchored) {
          const gdx = d.x - player.x;
          const gdy = d.y - player.y;
          const gdist = Math.hypot(gdx, gdy);
          if (gdist > 6 && gdist < d.pullRadius) {
            const pull = (1 - gdist / d.pullRadius) * d.pullStrength * rawDt;
            player.x += (gdx / gdist) * pull;
            player.y += (gdy / gdist) * pull;
          }
        }
      }
    }

    // Spawn hazards
    spawnTimer += dt * difficultyMult;
    const spawnInterval = Math.max(0.16, 0.82 / difficultyMult);
    while (spawnTimer >= spawnInterval) {
      spawnTimer -= spawnInterval;
      spawnDebris();
    }

    // Spawn power-ups
    powerupTimer += rawDt;
    if (powerupTimer >= 9.5) {
      powerupTimer = 0;
      spawnPowerUp();
    }

    // Update EMP Shockwaves
    for (let i = empWaves.length - 1; i >= 0; i--) {
      const w = empWaves[i];
      w.life -= rawDt;
      const progress = 1 - Math.max(0, w.life) / w.maxLife;
      w.radius = 22 + (w.maxRadius - 22) * (1 - Math.pow(1 - progress, 2));
      w.rot += rawDt * 2.5;
      applyEmpToDebris(w);
      if (w.life <= 0) {
        empWaves.splice(i, 1);
      }
    }

    // Update Debris & Collisions
    for (let i = debris.length - 1; i >= 0; i--) {
      const d = debris[i];
      d.update(dt);

      if (d.type === DEBRIS_TYPES.LASER_BEAM && d.justFired && window.SSAudio) {
        window.SSAudio.laserFire();
      }

      if (d.type === DEBRIS_TYPES.GRAVITY_MINE && d.readyToDetonate) {
        detonateGravityMine(d);
        debris.splice(i, 1);
        continue;
      }

      let hit = false;
      if (d.type === DEBRIS_TYPES.PULSE_RING) {
        hit = d.collidesWithPoint(player.x, player.y, player.hitRadius);
        if (!hit && d.checkGapGraze(player.x, player.y, player.radius)) {
          registerGraze(player.x + Math.cos(d.gapAngle) * 14, player.y + Math.sin(d.gapAngle) * 14, 24);
        }
      } else if (d.type === DEBRIS_TYPES.LASER_BEAM) {
        hit = d.collidesWithPoint(player.x, player.y, player.hitRadius);
        if (!hit && d.phase === 'fire' && !d._grazed) {
          const beamDist = d.distanceToPoint(player.x, player.y);
          if (beamDist < d.width / 2 + player.radius * 2.1) {
            d._grazed = true;
            registerGraze(player.x, player.y, 26);
          }
        }
      } else if (d.type === DEBRIS_TYPES.COMET && d.phase === 'telegraph') {
        hit = false;
      } else {
        const dx = d.x - player.x;
        const dy = d.y - player.y;
        const dist = Math.hypot(dx, dy);
        const minDist = (d.radius || 0) + player.hitRadius;
        hit = dist < minDist;

        const grazeDist = minDist + player.radius * 2.1;
        if (!hit && dist < grazeDist && !d._grazed) {
          d._grazed = true;
          registerGraze(d.x, d.y, d.type === DEBRIS_TYPES.GRAVITY_MINE ? 26 : 20);
        }
      }

      if (hit && player.alive) {
        if (player.dashing) {
          // Vaporize collided circle hazard during Phase Dash
          if (d.type !== DEBRIS_TYPES.PULSE_RING && d.type !== DEBRIS_TYPES.LASER_BEAM) {
            empVaporized++;
            score += 100;
            particles.emit(d.x, d.y, 10, { hue: 195, speed: 150, life: 0.4, size: 3.5, type: 'emp' });
            addPopup(d.x, d.y - 8, '+100', '#38bdf8', false);
            debris.splice(i, 1);
            continue;
          }
        } else {
          const wasInvincible = player.invincible;
          const damageTaken = player.takeDamage(d.damage);
          if (damageTaken) {
            particles.emit(player.x, player.y, 14, {
              hue: 0,
              speed: 160,
              life: 0.5,
              size: 4,
              type: 'spark',
            });
            renderer.shake(9);
            renderer.flashScreen(0, 0.24);
            if (window.SSAudio) window.SSAudio.hullHit();
          } else if (!wasInvincible) {
            // Shield absorbed hit
            particles.emit(player.x, player.y, 12, {
              hue: 200,
              speed: 130,
              life: 0.42,
              size: 3.5,
              type: 'shield',
            });
            addPopup(player.x, player.y - 22, 'SHIELD BLOCK', '#38bdf8', false);
            renderer.shake(4);
            if (window.SSAudio) window.SSAudio.shieldBlock();
          }
          if (d.type !== DEBRIS_TYPES.PULSE_RING && d.type !== DEBRIS_TYPES.LASER_BEAM) {
            debris.splice(i, 1);
            continue;
          }
        }
      }

      if (d.isOffScreen(ARENA_W, ARENA_H) || d.dead) {
        debris.splice(i, 1);
      }
    }

    // Update Power-ups
    for (let i = powerups.length - 1; i >= 0; i--) {
      const pu = powerups[i];
      pu.update(rawDt);

      const dx = pu.x - player.x;
      const dy = pu.y - player.y;
      if (Math.hypot(dx, dy) < pu.radius + player.radius + 4) {
        applyPowerUp(pu);
        powerups.splice(i, 1);
        continue;
      }

      if (pu.dead) {
        powerups.splice(i, 1);
      }
    }

    // Decay VFX lists
    particles.update(rawDt);
    for (let i = grazeArcs.length - 1; i >= 0; i--) {
      grazeArcs[i].life -= rawDt;
      if (grazeArcs[i].life <= 0) grazeArcs.splice(i, 1);
    }
    for (let i = popups.length - 1; i >= 0; i--) {
      popups[i].y += popups[i].vy * rawDt;
      popups[i].life -= rawDt;
      if (popups[i].life <= 0) popups.splice(i, 1);
    }

    // Check death
    if (!player.alive) {
      particles.emit(player.x, player.y, 30, { hue: 160, speed: 210, life: 1.2, size: 5, type: 'spark' });
      particles.emit(player.x, player.y, 20, { hue: 40, speed: 155, life: 1.0, size: 4, type: 'spark' });
      deathX = player.x;
      deathY = player.y;
      deathTimer = 0;
      deathParticleTimer = 0;
      state = STATES.DYING;
      renderer.shake(20);
      renderer.flashScreen(0, 0.55);
      if (window.SSAudio) window.SSAudio.hullBreach();
      updateEmpButtonUI();
    }
  }

  function stepDying(rawDt) {
    deathTimer += rawDt;
    const dt = rawDt * DEATH_SLOW_FACTOR;

    for (let i = debris.length - 1; i >= 0; i--) {
      const d = debris[i];
      d.update(dt);
      if (d.isOffScreen(ARENA_W, ARENA_H) || d.dead) {
        debris.splice(i, 1);
      }
    }

    deathParticleTimer += rawDt;
    if (deathParticleTimer > 0.12) {
      deathParticleTimer = 0;
      const burstHue = [0, 30, 160, 40, 280][Math.floor(Math.random() * 5)];
      const spread = 20 + deathTimer * 30;
      particles.emit(
        deathX + (Math.random() - 0.5) * spread,
        deathY + (Math.random() - 0.5) * spread,
        6 + Math.floor(Math.random() * 6),
        {
          hue: burstHue,
          speed: 60 + Math.random() * 100,
          life: 0.6 + Math.random() * 0.4,
          size: 3 + Math.random() * 3,
          type: 'spark',
        }
      );
      renderer.shake(3 + deathTimer * 4);
    }

    particles.update(rawDt);

    if (deathTimer >= DEATH_DURATION) {
      renderer.flashScreen(30, 0.35);
      gameOver();
    }
  }

  function renderFrame() {
    renderer.clear();
    renderer.drawStarfield(starfield);

    if (state === STATES.PLAYING || state === STATES.PAUSED || state === STATES.DYING) {
      for (const d of debris) {
        switch (d.type) {
          case DEBRIS_TYPES.ASTEROID: renderer.drawAsteroid(d); break;
          case DEBRIS_TYPES.SHARD: renderer.drawShard(d); break;
          case DEBRIS_TYPES.PULSE_RING: renderer.drawPulseRing(d); break;
          case DEBRIS_TYPES.LASER_BEAM: renderer.drawLaserBeam(d); break;
          case DEBRIS_TYPES.COMET: renderer.drawComet(d); break;
          case DEBRIS_TYPES.GRAVITY_MINE: renderer.drawGravityMine(d); break;
        }
      }

      renderer.drawEdgeTelegraphs(debris);

      for (const pu of powerups) {
        renderer.drawPowerUp(pu);
      }

      renderer.drawEmpWaves(empWaves);
      renderer.drawGrazeArcs(grazeArcs);

      if (state !== STATES.DYING && player) {
        renderer.drawPlayer(player);
      }

      renderer.drawParticles(particles);
      renderer.drawPopups(popups);

      if (player) {
        renderer.drawHUD(
          player,
          score,
          elapsed,
          grazeCount,
          highScore,
          state === STATES.PLAYING ? slowMoActive : false,
          waveNumber
        );
      }

      renderer.endFrame({
        slowMo: state === STATES.PLAYING && slowMoActive,
        lowHp: state === STATES.PLAYING && player && player.alive && player.hp <= 30,
        dashing: state === STATES.PLAYING && player && player.dashing,
      });
    } else {
      renderer.drawParticles(particles);
      renderer.endFrame();
    }
  }

  // ── Spawning ───────────────────────────────
  function detonateGravityMine(mine) {
    const count = 8;
    const shardSpeed = 165 * Math.min(1.6, difficultyMult);
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2 + 0.2;
      debris.push(new Shard(
        mine.x,
        mine.y,
        Math.cos(a) * shardSpeed,
        Math.sin(a) * shardSpeed
      ));
    }
    particles.emit(mine.x, mine.y, 18, {
      hue: 285,
      speed: 160,
      life: 0.55,
      size: 4,
      type: 'graze',
    });
    renderer.shake(5);
    if (window.SSAudio) window.SSAudio.mineDetonate();
  }

  function spawnDebris() {
    const w = ARENA_W;
    const h = ARENA_H;
    const roll = Math.random();
    const speed = (70 + Math.random() * 82) * difficultyMult;

    if (roll < 0.30) {
      const edge = randomEdgePoint(w, h, 30);
      const angle = Math.atan2(
        h / 2 - edge.y + (Math.random() - 0.5) * h * 0.55,
        w / 2 - edge.x + (Math.random() - 0.5) * w * 0.55
      );
      debris.push(new Asteroid(
        edge.x,
        edge.y,
        Math.cos(angle) * speed * 0.65,
        Math.sin(angle) * speed * 0.65,
        14 + Math.random() * 15
      ));
    } else if (roll < 0.52) {
      const edge = randomEdgePoint(w, h, 20);
      const targetX = player.x + (Math.random() - 0.5) * 95;
      const targetY = player.y + (Math.random() - 0.5) * 95;
      const angle = Math.atan2(targetY - edge.y, targetX - edge.x);
      debris.push(new Shard(
        edge.x,
        edge.y,
        Math.cos(angle) * speed * 1.48,
        Math.sin(angle) * speed * 1.48
      ));
    } else if (roll < 0.64 && waveNumber >= 1) {
      const edge = randomEdgePoint(w, h, 26);
      const tx = 110 + Math.random() * (w - 220);
      const ty = HUD_HEIGHT + 70 + Math.random() * (h - HUD_HEIGHT - 140);
      debris.push(new GravityMine(edge.x, edge.y, tx, ty));
    } else if (roll < 0.75 && waveNumber >= 2) {
      const cx = w * (0.2 + Math.random() * 0.6);
      const cy = HUD_HEIGHT + 50 + (h - HUD_HEIGHT - 100) * (0.15 + Math.random() * 0.7);
      const gapAngle = Math.atan2(player.y - cy, player.x - cx);
      const gapSize = Math.max(0.45, 0.85 - waveNumber * 0.02);
      debris.push(new PulseRing(cx, cy, Math.hypot(w, h), gapAngle, gapSize, 130 + difficultyMult * 32));
    } else if (roll < 0.85 && waveNumber >= 3) {
      const edge = Math.floor(Math.random() * 4);
      let ox, oy, angle;
      if (edge === 0) {
        ox = 40 + Math.random() * (w - 80);
        oy = HUD_HEIGHT;
        angle = Math.PI / 2 + (Math.random() - 0.5) * 0.55;
      } else if (edge === 1) {
        ox = w;
        oy = HUD_HEIGHT + 30 + Math.random() * (h - HUD_HEIGHT - 60);
        angle = Math.PI + (Math.random() - 0.5) * 0.55;
      } else if (edge === 2) {
        ox = 40 + Math.random() * (w - 80);
        oy = h;
        angle = -Math.PI / 2 + (Math.random() - 0.5) * 0.55;
      } else {
        ox = 0;
        oy = HUD_HEIGHT + 30 + Math.random() * (h - HUD_HEIGHT - 60);
        angle = (Math.random() - 0.5) * 0.55;
      }
      debris.push(new LaserBeam(ox, oy, angle, w, h));
      if (window.SSAudio) window.SSAudio.telegraphPing(true);
    } else if (roll < 0.94) {
      // Comet Lance with perimeter lock-on telegraph
      const edge = randomEdgePoint(w, h, 18);
      const aimX = player.x + (Math.random() - 0.5) * 140;
      const aimY = player.y + (Math.random() - 0.5) * 140;
      const angle = Math.atan2(aimY - edge.y, aimX - edge.x);
      const cSpeed = speed * 2.1;
      debris.push(new Comet(
        edge.x,
        edge.y,
        Math.cos(angle) * cSpeed,
        Math.sin(angle) * cSpeed,
        w,
        h
      ));
      if (window.SSAudio) window.SSAudio.telegraphPing(false);
    } else {
      // Shard burst
      const edge = randomEdgePoint(w, h, 20);
      const baseAngle = Math.atan2(player.y - edge.y, player.x - edge.x);
      const count = waveNumber >= 1 ? 3 + Math.floor(Math.random() * 3) : 2;
      for (let i = 0; i < count; i++) {
        const a = baseAngle + (i - (count - 1) / 2) * 0.2;
        debris.push(new Shard(
          edge.x,
          edge.y,
          Math.cos(a) * speed * 1.35,
          Math.sin(a) * speed * 1.35
        ));
      }
    }
  }

  function randomEdgePoint(w, h, margin) {
    const edge = Math.floor(Math.random() * 4);
    switch (edge) {
      case 0: return { x: Math.random() * w, y: HUD_HEIGHT - margin };
      case 1: return { x: w + margin, y: HUD_HEIGHT + Math.random() * (h - HUD_HEIGHT) };
      case 2: return { x: Math.random() * w, y: h + margin };
      default: return { x: -margin, y: HUD_HEIGHT + Math.random() * (h - HUD_HEIGHT) };
    }
  }

  function spawnPowerUp() {
    const margin = 65;
    const x = margin + Math.random() * (ARENA_W - margin * 2);
    const y = HUD_HEIGHT + 48 + Math.random() * (ARENA_H - HUD_HEIGHT - 96);

    const roll = Math.random();
    let type;
    if (roll < 0.45) {
      type = POWERUP_TYPES.SHIELD;
    } else if (roll < 0.78) {
      type = POWERUP_TYPES.SLOW_MO;
    } else {
      type = POWERUP_TYPES.HEALTH;
    }

    powerups.push(new PowerUp(x, y, type));
  }

  function applyPowerUp(pu) {
    switch (pu.type) {
      case POWERUP_TYPES.SHIELD:
        player.activateShield();
        particles.emit(player.x, player.y, 15, { hue: 200, speed: 105, life: 0.6, size: 3, type: 'shield' });
        addPopup(player.x, player.y - 22, '+SHIELD', '#38bdf8', false);
        break;
      case POWERUP_TYPES.HEALTH:
        player.heal(25);
        particles.emit(player.x, player.y, 15, { hue: 120, speed: 85, life: 0.8, size: 4, type: 'heal' });
        addPopup(player.x, player.y - 22, '+25 HULL', '#4ade80', false);
        renderer.flashScreen(120, 0.14);
        break;
      case POWERUP_TYPES.SLOW_MO:
        slowMoActive = true;
        slowMoTimer = SLOW_MO_DURATION;
        particles.emit(player.x, player.y, 12, { hue: 280, speed: 65, life: 0.6, size: 3, type: 'graze' });
        addPopup(player.x, player.y - 22, 'SLOW-MO', '#d8b4fe', false);
        renderer.flashScreen(280, 0.12);
        break;
    }
    score += 100;
    if (window.SSAudio) window.SSAudio.powerUp(pu.type);
  }

  // ── Public API ─────────────────────────────
  return { init };
})();

document.addEventListener('DOMContentLoaded', Game.init);
