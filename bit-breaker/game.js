/**
 * Bit Breaker — Fixed-Timestep HiDPI Arcade Engine
 */
(function () {
  'use strict';

  var LOGICAL_W = 800;
  var LOGICAL_H = 600;
  var FIXED_DT = 1 / 60;
  var SUBSTEPS = 4;
  var PADDLE_BASE_W = 108;
  var PADDLE_WIDE_W = 168;
  var PADDLE_H = 15;
  var PADDLE_Y = LOGICAL_H - 34;
  var PADDLE_SPEED = 560; // px/s
  var BARRIER_Y = LOGICAL_H - 8;

  var BEST_SCORE_KEY = 'arcade.bit-breaker.best-score';
  var LEGACY_BEST_KEY = 'bitBreakerBestScore';
  var HIGHEST_STAGE_KEY = 'arcade.bit-breaker.highest-stage';

  // Safe localStorage wrapper
  var Store = {
    getInt: function (key, fallback) {
      try {
        var val = window.localStorage.getItem(key);
        if (val === null) return fallback;
        var parsed = parseInt(val, 10);
        return Number.isFinite(parsed) ? parsed : fallback;
      } catch (e) {
        return fallback;
      }
    },
    setInt: function (key, value) {
      try {
        window.localStorage.setItem(key, String(Math.floor(value)));
      } catch (e) {
        // Ignore storage quota or private mode errors
      }
    }
  };

  // DOM References
  var canvas = document.getElementById('gameCanvas');
  var ctx = canvas.getContext('2d');
  var gameStage = document.getElementById('game-stage');
  var startOverlay = document.getElementById('start-overlay');
  var startBestStageEl = document.getElementById('start-best-stage');
  var levelOverlay = document.getElementById('level-overlay');
  var levelOverlayTitle = document.getElementById('level-overlay-title');
  var levelOverlaySubtitle = document.getElementById('level-overlay-subtitle');
  var pauseOverlay = document.getElementById('pause-overlay');
  var gameOverOverlay = document.getElementById('game-over-overlay');
  var scoreDisplay = document.getElementById('score-display');
  var bestScoreDisplay = document.getElementById('best-score-display');
  var levelDisplay = document.getElementById('level-display');
  var stageNameDisplay = document.getElementById('stage-name-display');
  var livesDisplay = document.getElementById('lives-display');
  var powerupBar = document.getElementById('powerup-bar');
  var comboContainer = document.getElementById('combo-container');
  var comboValueDisplay = document.getElementById('combo-value');
  var finalScoreDisplay = document.getElementById('final-score');
  var finalStageDisplay = document.getElementById('final-stage');
  var restartBtn = document.getElementById('restart-btn');
  var resumeBtn = document.getElementById('resume-btn');
  var muteBtn = document.getElementById('btn-mute');

  // Audio helper (graceful fallback if BBAudio is unavailable)
  var AudioFX = window.BBAudio || {
    isMuted: function () { return false; },
    toggleMute: function () { return false; },
    unlock: function () {},
    brickHit: function () {},
    armorClang: function () {},
    explode: function () {},
    paddleBounce: function () {},
    wallBounce: function () {},
    laserFire: function () {},
    powerup: function () {},
    barrierSave: function () {},
    loseLife: function () {},
    stageClear: function () {},
    gameOver: function () {},
    uiClick: function () {}
  };

  // HiDPI Canvas state
  var dpr = 1;
  function resizeCanvas() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(LOGICAL_W * dpr);
    canvas.height = Math.round(LOGICAL_H * dpr);
  }
  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);

  // Power-up Definitions
  var POWERUP_META = {
    WIDE: { badge: 'W', label: 'Wide', color: '#00ffcc', duration: 14 },
    MULTIBALL: { badge: 'M', label: 'Multiball', color: '#ff00ff', duration: 0 },
    MAGNET: { badge: 'C', label: 'Magnet', color: '#38bdf8', duration: 14 },
    LASER: { badge: 'L', label: 'Lasers', color: '#ff2a85', duration: 12 },
    FIREBALL: { badge: 'F', label: 'Fireball', color: '#ff7b00', duration: 9 },
    BARRIER: { badge: 'S', label: 'Shield', color: '#facc15', duration: 0 }
  };
  var POWERUP_TYPES = ['WIDE', 'MULTIBALL', 'MAGNET', 'LASER', 'FIREBALL', 'BARRIER'];

  // Persistent Scores
  var bestScore = Store.getInt(BEST_SCORE_KEY, 0);
  if (bestScore === 0) {
    var legacyBest = Store.getInt(LEGACY_BEST_KEY, 0);
    if (legacyBest > 0) {
      bestScore = legacyBest;
      Store.setInt(BEST_SCORE_KEY, bestScore);
    }
  }
  var highestStage = Math.max(1, Store.getInt(HIGHEST_STAGE_KEY, 1));

  // Game State
  var gameState = 'START'; // START | PLAYING | PAUSED | LEVEL_END | GAME_OVER
  var animationId = null;
  var lastTime = 0;
  var accumulator = 0;
  var visualTime = 0;

  // Metrics & Timers
  var score = 0;
  var level = 1;
  var lives = 3;
  var stageName = 'Neon Gateway';
  var stageAccent = '#00ffcc';
  var comboMultiplier = 1;
  var consecutiveHits = 0;
  var shakeTime = 0;
  var shakeMagnitude = 0;
  var hitstopTimer = 0;
  var levelTimer = 0;
  var pityDrops = 0;
  var lastPowerupMarkup = '';

  // Active Power-up State
  var activeFX = {
    wideTimer: 0,
    magnetTimer: 0,
    laserTimer: 0,
    fireballTimer: 0,
    barrierCharges: 0,
    laserAutoCooldown: 0,
    laserManualCooldown: 0
  };

  // Entities
  var paddle = {
    x: LOGICAL_W / 2 - PADDLE_BASE_W / 2,
    y: PADDLE_Y,
    width: PADDLE_BASE_W,
    targetWidth: PADDLE_BASE_W,
    height: PADDLE_H,
    targetX: LOGICAL_W / 2 - PADDLE_BASE_W / 2,
    vx: 0,
    tilt: 0,
    color: '#00ffcc'
  };

  var balls = [];
  var bricks = [];
  var brickGrid = new Map();
  var powerups = [];
  var lasers = [];
  var particles = new ParticleSystem();

  // Input State
  var keys = {
    left: false,
    right: false
  };
  var pointerState = {
    activeTouchId: null,
    startX: 0,
    startY: 0,
    startTime: 0,
    moved: false,
    usingKeyboard: false
  };

  function clamp(val, min, max) {
    return val < min ? min : (val > max ? max : val);
  }

  function getBallSpeedForLevel(lvl) {
    return Math.min(390 + (lvl - 1) * 24, 620);
  }

  function syncMuteButton() {
    var muted = AudioFX.isMuted();
    muteBtn.textContent = muted ? '🔇 Muted' : '🔊 SFX';
    muteBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
    muteBtn.title = muted ? 'Unmute sound (M)' : 'Mute sound (M)';
  }

  function createBall(x, y, angleRad, speed, active) {
    var spd = speed || getBallSpeedForLevel(level);
    return {
      x: x,
      y: y,
      radius: 6.5,
      speed: spd,
      vx: Math.sin(angleRad) * spd,
      vy: -Math.cos(angleRad) * spd,
      active: !!active,
      stuckOffset: 0,
      stuckTimer: 0,
      trail: []
    };
  }

  function resetBallOnPaddle() {
    var angle = (Math.random() > 0.5 ? 1 : -1) * (0.36 + Math.random() * 0.16);
    var b = createBall(
      paddle.x + paddle.width / 2,
      paddle.y - 7.5,
      angle,
      getBallSpeedForLevel(level),
      false
    );
    balls = [b];
  }

  function clearActiveFX() {
    activeFX.wideTimer = 0;
    activeFX.magnetTimer = 0;
    activeFX.laserTimer = 0;
    activeFX.fireballTimer = 0;
    activeFX.barrierCharges = 0;
    activeFX.laserAutoCooldown = 0;
    activeFX.laserManualCooldown = 0;
    paddle.targetWidth = PADDLE_BASE_W;
    paddle.width = PADDLE_BASE_W;
    lasers = [];
    renderPowerupBar(true);
  }

  function loadStage(stageNum) {
    var stageData = window.BBLevels.buildStage(stageNum, LOGICAL_W);
    bricks = stageData.bricks;
    stageName = stageData.name;
    stageAccent = stageData.accent;

    brickGrid.clear();
    for (var i = 0; i < bricks.length; i++) {
      var br = bricks[i];
      brickGrid.set(br.row + ',' + br.col, br);
    }

    updateHUD();
  }

  function launchDockedBalls() {
    var launched = false;
    for (var i = 0; i < balls.length; i++) {
      var b = balls[i];
      if (!b.active) {
        b.active = true;
        b.stuckTimer = 0;
        var normOffset = clamp((b.x - (paddle.x + paddle.width / 2)) / (paddle.width / 2), -1, 1);
        var angle = normOffset * (52 * Math.PI / 180);
        if (Math.abs(angle) < 0.18) {
          angle = (paddle.vx >= 0 ? 1 : -1) * 0.34;
        }
        b.vx = Math.sin(angle) * b.speed;
        b.vy = -Math.cos(angle) * b.speed;
        launched = true;
      }
    }
    if (launched) {
      AudioFX.paddleBounce(false);
    }
    return launched;
  }

  function fireLasers(isManual) {
    if (activeFX.laserTimer <= 0 || gameState !== 'PLAYING') return false;
    if (isManual && activeFX.laserManualCooldown > 0) return false;
    if (!isManual && activeFX.laserAutoCooldown > 0) return false;

    var leftX = paddle.x + 12;
    var rightX = paddle.x + paddle.width - 12;
    var boltY = paddle.y - 6;

    lasers.push({ x: leftX, y: boltY, vy: -760, width: 3.5, height: 15 });
    lasers.push({ x: rightX, y: boltY, vy: -760, width: 3.5, height: 15 });

    activeFX.laserAutoCooldown = 0.42;
    if (isManual) activeFX.laserManualCooldown = 0.22;

    AudioFX.laserFire();
    return true;
  }

  function handlePrimaryAction() {
    AudioFX.unlock();
    if (gameState === 'START') {
      startGame();
      return;
    }
    if (gameState === 'PAUSED') {
      togglePause();
      return;
    }
    if (gameState === 'PLAYING') {
      var launched = launchDockedBalls();
      if (!launched && activeFX.laserTimer > 0) {
        fireLasers(true);
      }
    }
  }

  function startGame() {
    AudioFX.unlock();
    AudioFX.uiClick();
    score = 0;
    level = 1;
    lives = 3;
    comboMultiplier = 1;
    consecutiveHits = 0;
    pityDrops = 0;
    hitstopTimer = 0;
    shakeTime = 0;
    powerups = [];
    particles.clear();
    clearActiveFX();

    paddle.x = LOGICAL_W / 2 - PADDLE_BASE_W / 2;
    paddle.targetX = paddle.x;
    paddle.vx = 0;
    paddle.tilt = 0;

    loadStage(level);
    resetBallOnPaddle();
    hideCombo();
    updateHUD();

    startOverlay.classList.remove('active');
    pauseOverlay.classList.remove('active');
    levelOverlay.classList.remove('active');
    gameOverOverlay.classList.remove('active');

    gameState = 'PLAYING';
  }

  function resetGame() {
    startGame();
  }

  function togglePause() {
    if (gameState === 'PLAYING') {
      gameState = 'PAUSED';
      pauseOverlay.classList.add('active');
      AudioFX.uiClick();
    } else if (gameState === 'PAUSED') {
      gameState = 'PLAYING';
      pauseOverlay.classList.remove('active');
      lastTime = performance.now();
      AudioFX.uiClick();
    }
  }

  function nextLevel() {
    gameState = 'LEVEL_END';
    level++;
    AudioFX.stageClear();

    var nextStageInfo = window.BBLevels.buildStage(level, LOGICAL_W);
    levelOverlayTitle.textContent = 'Stage ' + (level - 1) + ' Cleared!';
    levelOverlaySubtitle.textContent = 'Next: Stage ' + level + ' — ' + nextStageInfo.name;
    levelOverlay.classList.add('active');
    levelTimer = 1.8;

    updateHUD();
  }

  function beginNextStage() {
    levelOverlay.classList.remove('active');
    powerups = [];
    lasers = [];
    particles.clear();
    clearActiveFX();
    comboMultiplier = 1;
    consecutiveHits = 0;
    hideCombo();

    loadStage(level);
    resetBallOnPaddle();
    gameState = 'PLAYING';
  }

  function loseLife() {
    lives--;
    comboMultiplier = 1;
    consecutiveHits = 0;
    hideCombo();
    powerups = [];
    clearActiveFX();
    updateHUD();

    if (lives <= 0) {
      AudioFX.gameOver();
      updateHUD();
      gameState = 'GAME_OVER';
      finalScoreDisplay.textContent = score.toLocaleString();
      finalStageDisplay.textContent = level + ' (' + stageName + ')';
      gameOverOverlay.classList.add('active');
    } else {
      AudioFX.loseLife();
      resetBallOnPaddle();
    }
  }

  function screenShake(mag) {
    shakeTime = 0.22;
    shakeMagnitude = Math.max(shakeMagnitude, mag || 6);
  }

  function showCombo() {
    if (comboMultiplier > 1) {
      comboValueDisplay.textContent = 'x' + comboMultiplier;
      comboContainer.classList.remove('hidden');
      comboContainer.classList.add('active');
    }
  }

  function hideCombo() {
    comboContainer.classList.remove('active');
    if (comboMultiplier <= 1) {
      comboContainer.classList.add('hidden');
    }
  }

  function syncRecords() {
    if (score > bestScore) {
      bestScore = score;
      Store.setInt(BEST_SCORE_KEY, bestScore);
    }
    if (level > highestStage) {
      highestStage = level;
      Store.setInt(HIGHEST_STAGE_KEY, highestStage);
    }
  }

  function updateHUD() {
    syncRecords();
    scoreDisplay.textContent = score.toLocaleString();
    bestScoreDisplay.textContent = bestScore.toLocaleString();
    levelDisplay.textContent = level;
    stageNameDisplay.textContent = stageName;
    livesDisplay.textContent = lives;
    startBestStageEl.textContent = highestStage > 1
      ? 'Personal Best: Stage ' + highestStage + ' · High Score ' + bestScore.toLocaleString()
      : (bestScore > 0 ? 'High Score: ' + bestScore.toLocaleString() : '');
  }

  function renderPowerupBar(force) {
    var pills = [];
    if (activeFX.wideTimer > 0) {
      pills.push('<span class="powerup-pill" style="color:#00ffcc">WIDE <span class="powerup-pill__time">' + Math.ceil(activeFX.wideTimer) + 's</span></span>');
    }
    if (activeFX.magnetTimer > 0) {
      pills.push('<span class="powerup-pill" style="color:#38bdf8">MAGNET <span class="powerup-pill__time">' + Math.ceil(activeFX.magnetTimer) + 's</span></span>');
    }
    if (activeFX.laserTimer > 0) {
      pills.push('<span class="powerup-pill" style="color:#ff2a85">LASERS <span class="powerup-pill__time">' + Math.ceil(activeFX.laserTimer) + 's</span></span>');
    }
    if (activeFX.fireballTimer > 0) {
      pills.push('<span class="powerup-pill" style="color:#ff7b00">FIREBALL <span class="powerup-pill__time">' + Math.ceil(activeFX.fireballTimer) + 's</span></span>');
    }
    if (activeFX.barrierCharges > 0) {
      pills.push('<span class="powerup-pill" style="color:#facc15">SHIELD <span class="powerup-pill__time">×' + activeFX.barrierCharges + '</span></span>');
    }

    var markup = pills.join('');
    if (force || markup !== lastPowerupMarkup) {
      lastPowerupMarkup = markup;
      powerupBar.innerHTML = markup;
    }
  }

  function maybeSpawnPowerup(x, y) {
    if (powerups.length >= 4) return;
    pityDrops++;
    var shouldDrop = Math.random() < 0.22 || pityDrops >= 7;
    if (!shouldDrop) return;

    pityDrops = 0;
    var type = POWERUP_TYPES[Math.floor(Math.random() * POWERUP_TYPES.length)];
    var meta = POWERUP_META[type];
    powerups.push({
      x: clamp(x - 16, 12, LOGICAL_W - 44),
      y: y,
      width: 32,
      height: 18,
      vy: 155,
      type: type,
      badge: meta.badge,
      color: meta.color
    });
  }

  function applyPowerup(type, px, py) {
    var meta = POWERUP_META[type];
    AudioFX.powerup(type);
    particles.emitText(px, py - 10, meta.label.toUpperCase(), meta.color);
    particles.emitRing(px, py, meta.color, 44, 2.5);

    if (type === 'WIDE') {
      activeFX.wideTimer = meta.duration;
      paddle.targetWidth = PADDLE_WIDE_W;
    } else if (type === 'MAGNET') {
      activeFX.magnetTimer = meta.duration;
    } else if (type === 'LASER') {
      activeFX.laserTimer = meta.duration;
      activeFX.laserAutoCooldown = 0.08;
    } else if (type === 'FIREBALL') {
      activeFX.fireballTimer = meta.duration;
    } else if (type === 'BARRIER') {
      activeFX.barrierCharges = Math.min(2, activeFX.barrierCharges + 1);
    } else if (type === 'MULTIBALL') {
      var source = null;
      for (var i = 0; i < balls.length; i++) {
        if (balls[i].active) {
          source = balls[i];
          break;
        }
      }
      if (!source && balls.length > 0) {
        launchDockedBalls();
        source = balls[0];
      }
      if (source) {
        var baseAngle = Math.atan2(source.vx, -source.vy);
        var offsets = [-0.45, 0.45];
        for (var k = 0; k < offsets.length; k++) {
          if (balls.length >= 5) break;
          var nb = createBall(source.x, source.y, baseAngle + offsets[k], source.speed, true);
          enforceMinVerticalSpeed(nb);
          balls.push(nb);
        }
      }
    }

    score += 50;
    updateHUD();
    renderPowerupBar(true);
  }

  function enforceMinVerticalSpeed(b) {
    var mag = Math.hypot(b.vx, b.vy);
    if (mag < 1e-5) {
      b.vx = 0;
      b.vy = -b.speed;
      return;
    }
    b.vx = (b.vx / mag) * b.speed;
    b.vy = (b.vy / mag) * b.speed;

    var minVy = b.speed * 0.24;
    if (Math.abs(b.vy) < minVy) {
      var signY = b.vy >= 0 ? 1 : -1;
      var signX = b.vx >= 0 ? 1 : -1;
      b.vy = signY * minVy;
      b.vx = signX * Math.sqrt(Math.max(0, b.speed * b.speed - b.vy * b.vy));
    }
  }

  function registerBrickDestroy(brick, skipDrop) {
    brick.status = 0;
    brick.hp = 0;
    consecutiveHits++;
    comboMultiplier = Math.min(10, 1 + Math.floor(consecutiveHits / 2));
    if (comboMultiplier > 1) showCombo();

    var gained = brick.value * comboMultiplier;
    score += gained;

    var cx = brick.x + brick.width / 2;
    var cy = brick.y + brick.height / 2;
    particles.emit(cx, cy, brick.color, 14, 230, 2.7);
    if (!skipDrop) {
      maybeSpawnPowerup(cx, cy);
    }
    updateHUD();
  }

  function detonateExplosive(originBrick) {
    var queue = [originBrick];
    var visited = new Set([originBrick.id]);

    hitstopTimer = 0.035;
    screenShake(9);
    AudioFX.explode();

    while (queue.length > 0) {
      var current = queue.shift();
      var cx = current.x + current.width / 2;
      var cy = current.y + current.height / 2;

      particles.emit(cx, cy, '#ff6b00', 22, 310, 3.2);
      particles.emitRing(cx, cy, '#ff3b30', 96, 4.5);
      particles.emitText(cx, cy, 'BOOM!', '#facc15');

      for (var dr = -1; dr <= 1; dr++) {
        for (var dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          var neighbor = brickGrid.get((current.row + dr) + ',' + (current.col + dc));
          if (!neighbor || neighbor.status === 0) continue;

          if (neighbor.type === 'bumper') {
            particles.emitSparks(neighbor.x + neighbor.width / 2, neighbor.y + neighbor.height / 2, '#facc15', 6);
            continue;
          }

          if (neighbor.type === 'explosive') {
            if (!visited.has(neighbor.id)) {
              visited.add(neighbor.id);
              registerBrickDestroy(neighbor, true);
              queue.push(neighbor);
            }
          } else {
            neighbor.hp -= 2;
            neighbor.hitFlash = 0.16;
            if (neighbor.hp <= 0) {
              registerBrickDestroy(neighbor, false);
            } else {
              score += 35;
              particles.emitSparks(neighbor.x + neighbor.width / 2, neighbor.y + neighbor.height / 2, '#e2e8f0', 7);
              updateHUD();
            }
          }
        }
      }
    }
  }

  function hitBrick(brick, isFireball, fromLaser) {
    var cx = brick.x + brick.width / 2;
    var cy = brick.y + brick.height / 2;

    if (brick.type === 'bumper') {
      brick.hitFlash = 0.12;
      particles.emitSparks(cx, cy, '#facc15', 7);
      AudioFX.armorClang(true);
      return;
    }

    if (isFireball) {
      brick.hp = 0;
    } else {
      brick.hp -= 1;
    }

    if (brick.hp > 0) {
      brick.hitFlash = 0.16;
      score += 25;
      particles.emitSparks(cx, cy, '#e2e8f0', 8);
      AudioFX.armorClang(false);
      updateHUD();
      return;
    }

    registerBrickDestroy(brick, false);
    if (brick.type === 'explosive') {
      detonateExplosive(brick);
    } else if (!fromLaser) {
      AudioFX.brickHit(consecutiveHits);
      screenShake(2.8);
    } else {
      AudioFX.brickHit(consecutiveHits);
    }
  }

  function countRemainingDestructible() {
    var count = 0;
    for (var i = 0; i < bricks.length; i++) {
      if (bricks[i].status === 1 && bricks[i].type !== 'bumper') {
        count++;
      }
    }
    return count;
  }

  function stepSimulation(dt) {
    if (gameState === 'LEVEL_END') {
      levelTimer -= dt;
      particles.update(dt);
      if (levelTimer <= 0) {
        beginNextStage();
      }
      return;
    }

    if (gameState !== 'PLAYING') {
      return;
    }

    if (shakeTime > 0) {
      shakeTime = Math.max(0, shakeTime - dt);
      if (shakeTime === 0) shakeMagnitude = 0;
    }

    // Update brick hit flashes
    for (var bi = 0; bi < bricks.length; bi++) {
      if (bricks[bi].hitFlash > 0) {
        bricks[bi].hitFlash = Math.max(0, bricks[bi].hitFlash - dt);
      }
    }

    // Hitstop freeze for explosive chains
    if (hitstopTimer > 0) {
      hitstopTimer = Math.max(0, hitstopTimer - dt);
      particles.update(dt);
      return;
    }

    // Power-up timers
    var barDirty = false;
    if (activeFX.wideTimer > 0) {
      activeFX.wideTimer = Math.max(0, activeFX.wideTimer - dt);
      if (activeFX.wideTimer === 0) {
        paddle.targetWidth = PADDLE_BASE_W;
      }
      barDirty = true;
    }
    if (activeFX.magnetTimer > 0) {
      activeFX.magnetTimer = Math.max(0, activeFX.magnetTimer - dt);
      barDirty = true;
    }
    if (activeFX.laserTimer > 0) {
      activeFX.laserTimer = Math.max(0, activeFX.laserTimer - dt);
      activeFX.laserAutoCooldown = Math.max(0, activeFX.laserAutoCooldown - dt);
      activeFX.laserManualCooldown = Math.max(0, activeFX.laserManualCooldown - dt);
      if (activeFX.laserAutoCooldown <= 0) {
        fireLasers(false);
      }
      barDirty = true;
    }
    if (activeFX.fireballTimer > 0) {
      activeFX.fireballTimer = Math.max(0, activeFX.fireballTimer - dt);
      barDirty = true;
    }
    if (barDirty) {
      renderPowerupBar(false);
    }

    // Smooth paddle width transition (keeping centered)
    if (Math.abs(paddle.width - paddle.targetWidth) > 0.2) {
      var prevW = paddle.width;
      paddle.width += (paddle.targetWidth - paddle.width) * Math.min(1, dt * 12);
      var dw = paddle.width - prevW;
      paddle.x -= dw / 2;
      paddle.targetX -= dw / 2;
    } else {
      paddle.width = paddle.targetWidth;
    }

    // Paddle steering
    if (keys.left) {
      paddle.targetX -= PADDLE_SPEED * dt;
    }
    if (keys.right) {
      paddle.targetX += PADDLE_SPEED * dt;
    }
    paddle.targetX = clamp(paddle.targetX, 0, LOGICAL_W - paddle.width);

    var prevX = paddle.x;
    var followRate = pointerState.usingKeyboard ? 1 : Math.min(1, dt * 26);
    paddle.x += (paddle.targetX - paddle.x) * followRate;
    paddle.x = clamp(paddle.x, 0, LOGICAL_W - paddle.width);
    paddle.vx = (paddle.x - prevX) / dt;
    paddle.tilt += (clamp(paddle.vx / 1800, -0.09, 0.09) - paddle.tilt) * Math.min(1, dt * 16);

    // Update Lasers
    for (var li = lasers.length - 1; li >= 0; li--) {
      var bolt = lasers[li];
      bolt.y += bolt.vy * dt;
      if (bolt.y + bolt.height < 0) {
        lasers.splice(li, 1);
        continue;
      }

      var hitAnyBrick = false;
      for (var k = 0; k < bricks.length; k++) {
        var bTarget = bricks[k];
        if (bTarget.status !== 1) continue;
        if (
          bolt.x + bolt.width / 2 > bTarget.x &&
          bolt.x - bolt.width / 2 < bTarget.x + bTarget.width &&
          bolt.y < bTarget.y + bTarget.height &&
          bolt.y + bolt.height > bTarget.y
        ) {
          hitBrick(bTarget, false, true);
          lasers.splice(li, 1);
          hitAnyBrick = true;
          break;
        }
      }
      if (hitAnyBrick) continue;
    }

    // Sub-stepped Ball Physics
    var subDt = dt / SUBSTEPS;
    var isFireball = activeFX.fireballTimer > 0;

    for (var i = balls.length - 1; i >= 0; i--) {
      var b = balls[i];

      if (!b.active) {
        b.x = clamp(paddle.x + paddle.width / 2 + b.stuckOffset, b.radius + 2, LOGICAL_W - b.radius - 2);
        b.y = paddle.y - b.radius - 1;
        b.trail.length = 0;
        if (b.stuckTimer > 0) {
          b.stuckTimer -= dt;
          if (b.stuckTimer <= 0) {
            launchDockedBalls();
          }
        }
        continue;
      }

      // Record ribbon trail once per fixed frame
      b.trail.push({ x: b.x, y: b.y });
      if (b.trail.length > 12) {
        b.trail.shift();
      }

      var ballRemoved = false;

      for (var step = 0; step < SUBSTEPS; step++) {
        b.x += b.vx * subDt;
        b.y += b.vy * subDt;

        // Left / Right / Top Walls
        if (b.x - b.radius < 0) {
          b.x = b.radius;
          b.vx = Math.abs(b.vx);
          enforceMinVerticalSpeed(b);
          AudioFX.wallBounce();
          particles.emitSparks(b.x, b.y, '#38bdf8', 4);
        } else if (b.x + b.radius > LOGICAL_W) {
          b.x = LOGICAL_W - b.radius;
          b.vx = -Math.abs(b.vx);
          enforceMinVerticalSpeed(b);
          AudioFX.wallBounce();
          particles.emitSparks(b.x, b.y, '#38bdf8', 4);
        }

        if (b.y - b.radius < 0) {
          b.y = b.radius;
          b.vy = Math.abs(b.vy);
          enforceMinVerticalSpeed(b);
          AudioFX.wallBounce();
          particles.emitSparks(b.x, b.y, '#38bdf8', 4);
        }

        // Safety Barrier Floor
        if (activeFX.barrierCharges > 0 && b.vy > 0 && b.y + b.radius >= BARRIER_Y) {
          b.y = BARRIER_Y - b.radius;
          b.vy = -Math.abs(b.vy);
          enforceMinVerticalSpeed(b);
          activeFX.barrierCharges--;
          AudioFX.barrierSave();
          particles.emitRing(b.x, BARRIER_Y, '#facc15', 56, 3);
          particles.emitText(b.x, BARRIER_Y - 18, 'SHIELD SAVE!', '#facc15');
          renderPowerupBar(true);
          continue;
        }

        // Bottom Pit
        if (b.y - b.radius > LOGICAL_H) {
          balls.splice(i, 1);
          ballRemoved = true;
          break;
        }

        // Paddle Collision
        if (
          b.vy > 0 &&
          b.y + b.radius >= paddle.y &&
          b.y - b.radius <= paddle.y + paddle.height &&
          b.x + b.radius >= paddle.x &&
          b.x - b.radius <= paddle.x + paddle.width
        ) {
          b.y = paddle.y - b.radius - 0.5;
          comboMultiplier = 1;
          consecutiveHits = 0;
          hideCombo();

          if (activeFX.magnetTimer > 0) {
            b.active = false;
            b.stuckOffset = clamp(b.x - (paddle.x + paddle.width / 2), -paddle.width / 2 + b.radius + 4, paddle.width / 2 - b.radius - 4);
            b.stuckTimer = 3.5;
            AudioFX.paddleBounce(true);
            particles.emitSparks(b.x, paddle.y, '#38bdf8', 7);
            break;
          }

          var hitOffset = clamp((b.x - (paddle.x + paddle.width / 2)) / (paddle.width / 2), -1, 1);
          var momentumSpin = clamp(paddle.vx / 1400, -0.22, 0.22);
          var normalizedHit = clamp(hitOffset + momentumSpin, -1, 1);
          var maxBounceAngle = 62 * Math.PI / 180;
          var bounceAngle = normalizedHit * maxBounceAngle;

          b.vx = Math.sin(bounceAngle) * b.speed;
          b.vy = -Math.cos(bounceAngle) * b.speed;
          enforceMinVerticalSpeed(b);

          AudioFX.paddleBounce(false);
          particles.emitSparks(b.x, paddle.y, paddle.color, 6);
          continue;
        }

        // Brick Collisions (resolve closest overlapping brick)
        var closestBrick = null;
        var closestDistSq = Infinity;
        var closestX = 0;
        var closestY = 0;

        for (var j = 0; j < bricks.length; j++) {
          var br = bricks[j];
          if (br.status !== 1) continue;

          var cx = clamp(b.x, br.x, br.x + br.width);
          var cy = clamp(b.y, br.y, br.y + br.height);
          var dx = b.x - cx;
          var dy = b.y - cy;
          var distSq = dx * dx + dy * dy;

          if (distSq <= b.radius * b.radius && distSq < closestDistSq) {
            closestDistSq = distSq;
            closestBrick = br;
            closestX = cx;
            closestY = cy;
          }
        }

        if (closestBrick) {
          var isBumper = closestBrick.type === 'bumper';
          var plowThrough = isFireball && !isBumper;

          if (!plowThrough) {
            var overlapLeft = (b.x + b.radius) - closestBrick.x;
            var overlapRight = (closestBrick.x + closestBrick.width) - (b.x - b.radius);
            var overlapTop = (b.y + b.radius) - closestBrick.y;
            var overlapBottom = (closestBrick.y + closestBrick.height) - (b.y - b.radius);
            var minOverlap = Math.min(overlapLeft, overlapRight, overlapTop, overlapBottom);

            if (minOverlap === overlapLeft) {
              b.x = closestBrick.x - b.radius - 0.5;
              b.vx = -Math.abs(b.vx);
            } else if (minOverlap === overlapRight) {
              b.x = closestBrick.x + closestBrick.width + b.radius + 0.5;
              b.vx = Math.abs(b.vx);
            } else if (minOverlap === overlapTop) {
              b.y = closestBrick.y - b.radius - 0.5;
              b.vy = -Math.abs(b.vy);
            } else {
              b.y = closestBrick.y + closestBrick.height + b.radius + 0.5;
              b.vy = Math.abs(b.vy);
            }
            enforceMinVerticalSpeed(b);
          } else {
            particles.emitSparks(closestX, closestY, '#ff7b00', 5);
          }

          hitBrick(closestBrick, plowThrough, false);
        }
      }

      if (ballRemoved) continue;
    }

    // Update Falling Power-up Capsules
    for (var pi = powerups.length - 1; pi >= 0; pi--) {
      var p = powerups[pi];
      p.y += p.vy * dt;

      if (
        p.y + p.height >= paddle.y &&
        p.y <= paddle.y + paddle.height &&
        p.x + p.width >= paddle.x &&
        p.x <= paddle.x + paddle.width
      ) {
        applyPowerup(p.type, p.x + p.width / 2, paddle.y);
        powerups.splice(pi, 1);
        continue;
      }

      if (p.y > LOGICAL_H + 20) {
        powerups.splice(pi, 1);
      }
    }

    particles.update(dt);

    if (balls.length === 0) {
      loseLife();
    } else if (countRemainingDestructible() === 0 && gameState === 'PLAYING') {
      nextLevel();
    }
  }

  function drawRoundedRect(x, y, w, h, r) {
    var rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  function drawArenaBackdrop() {
    // Subtle internal grid
    ctx.save();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.045)';
    ctx.lineWidth = 1;
    for (var gx = 40; gx < LOGICAL_W; gx += 40) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, LOGICAL_H);
      ctx.stroke();
    }
    for (var gy = 40; gy < LOGICAL_H; gy += 40) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(LOGICAL_W, gy);
      ctx.stroke();
    }

    // Combo aura along arena border
    if (comboMultiplier > 1) {
      var glowAlpha = Math.min(0.45, (comboMultiplier - 1) * 0.055);
      ctx.strokeStyle = 'rgba(255, 0, 255, ' + glowAlpha + ')';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, LOGICAL_W - 4, LOGICAL_H - 4);
    }
    ctx.restore();
  }

  function drawBricks() {
    for (var i = 0; i < bricks.length; i++) {
      var br = bricks[i];
      if (br.status !== 1) continue;

      ctx.save();

      if (br.type === 'bumper') {
        drawRoundedRect(br.x, br.y, br.width, br.height, 4);
        ctx.fillStyle = '#1e293b';
        ctx.fill();
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 1.8;
        ctx.stroke();

        // Corner bolts
        ctx.fillStyle = '#fde047';
        ctx.fillRect(br.x + 4, br.y + 4, 3, 3);
        ctx.fillRect(br.x + br.width - 7, br.y + 4, 3, 3);
        ctx.fillRect(br.x + 4, br.y + br.height - 7, 3, 3);
        ctx.fillRect(br.x + br.width - 7, br.y + br.height - 7, 3, 3);
      } else if (br.type === 'explosive') {
        var pulse = 0.55 + 0.45 * Math.sin(visualTime * 6 + br.col);
        drawRoundedRect(br.x, br.y, br.width, br.height, 4);
        ctx.fillStyle = '#991b1b';
        ctx.fill();
        ctx.strokeStyle = 'rgba(251, 146, 60, ' + (0.65 + pulse * 0.35) + ')';
        ctx.lineWidth = 1.8;
        ctx.stroke();

        // Pulsing reactor core diamond
        var cx = br.x + br.width / 2;
        var cy = br.y + br.height / 2;
        ctx.fillStyle = pulse > 0.75 ? '#fef08a' : '#ff6b00';
        ctx.beginPath();
        ctx.moveTo(cx, cy - 6);
        ctx.lineTo(cx + 7, cy);
        ctx.lineTo(cx, cy + 6);
        ctx.lineTo(cx - 7, cy);
        ctx.closePath();
        ctx.fill();
      } else if (br.type === 'armored' || br.type === 'titan') {
        drawRoundedRect(br.x, br.y, br.width, br.height, 4);
        ctx.fillStyle = br.type === 'titan' ? '#1d4ed8' : '#475569';
        ctx.fill();

        // Metallic sheen bar
        ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
        ctx.fillRect(br.x + 3, br.y + 2.5, br.width - 6, 3);

        ctx.strokeStyle = br.type === 'titan' ? '#7dd3fc' : '#cbd5e1';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Draw fracture cracks when damaged
        if (br.hp < br.maxHp) {
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(br.x + br.width * 0.28, br.y + 2);
          ctx.lineTo(br.x + br.width * 0.45, br.y + br.height * 0.52);
          ctx.lineTo(br.x + br.width * 0.36, br.y + br.height - 2);
          if (br.maxHp - br.hp >= 2) {
            ctx.moveTo(br.x + br.width * 0.72, br.y + 2);
            ctx.lineTo(br.x + br.width * 0.58, br.y + br.height * 0.6);
            ctx.lineTo(br.x + br.width * 0.76, br.y + br.height - 2);
          }
          ctx.stroke();
        }
      } else {
        // Standard neon brick
        drawRoundedRect(br.x, br.y, br.width, br.height, 4);
        ctx.fillStyle = br.color;
        ctx.fill();

        ctx.fillStyle = 'rgba(255, 255, 255, 0.32)';
        ctx.fillRect(br.x + 3, br.y + 2.5, br.width - 6, 3);

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      if (br.hitFlash > 0) {
        drawRoundedRect(br.x, br.y, br.width, br.height, 4);
        ctx.fillStyle = 'rgba(255, 255, 255, ' + (br.hitFlash / 0.16) * 0.65 + ')';
        ctx.fill();
      }

      ctx.restore();
    }
  }

  function drawBarrier() {
    if (activeFX.barrierCharges <= 0) return;
    ctx.save();
    var pulse = 0.65 + 0.35 * Math.sin(visualTime * 8);
    ctx.strokeStyle = 'rgba(250, 204, 21, ' + (0.25 * pulse) + ')';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(12, BARRIER_Y);
    ctx.lineTo(LOGICAL_W - 12, BARRIER_Y);
    ctx.stroke();

    ctx.strokeStyle = activeFX.barrierCharges >= 2 ? '#fef08a' : '#facc15';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([14, 8]);
    ctx.lineDashOffset = -visualTime * 60;
    ctx.beginPath();
    ctx.moveTo(12, BARRIER_Y);
    ctx.lineTo(LOGICAL_W - 12, BARRIER_Y);
    ctx.stroke();
    ctx.restore();
  }

  function drawPowerups() {
    for (var i = 0; i < powerups.length; i++) {
      var p = powerups[i];
      ctx.save();
      drawRoundedRect(p.x, p.y, p.width, p.height, 9);
      ctx.fillStyle = 'rgba(10, 14, 28, 0.9)';
      ctx.fill();
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = p.color;
      ctx.font = '700 11px Orbitron, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.badge, p.x + p.width / 2, p.y + p.height / 2 + 0.5);
      ctx.restore();
    }
  }

  function drawLasers() {
    if (lasers.length === 0) return;
    ctx.save();
    for (var i = 0; i < lasers.length; i++) {
      var l = lasers[i];
      ctx.fillStyle = 'rgba(255, 42, 133, 0.35)';
      ctx.fillRect(l.x - 4, l.y - 2, 8, l.height + 4);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(l.x - 1.5, l.y, 3, l.height);
    }
    ctx.restore();
  }

  function drawPaddle() {
    ctx.save();
    var cx = paddle.x + paddle.width / 2;
    var cy = paddle.y + paddle.height / 2;
    ctx.translate(cx, cy);
    ctx.rotate(paddle.tilt);

    var hw = paddle.width / 2;
    var hh = paddle.height / 2;

    // Thruster flares when sliding quickly
    if (Math.abs(paddle.vx) > 140) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.55)';
      if (paddle.vx > 0) {
        ctx.fillRect(-hw - 7, -3, 6, 6);
      } else {
        ctx.fillRect(hw + 1, -3, 6, 6);
      }
    }

    // Main Neon Paddle
    ctx.shadowBlur = 14;
    ctx.shadowColor = activeFX.magnetTimer > 0 ? '#38bdf8' : paddle.color;
    drawRoundedRect(-hw, -hh, paddle.width, paddle.height, 6);
    ctx.fillStyle = activeFX.magnetTimer > 0 ? '#38bdf8' : paddle.color;
    ctx.fill();
    ctx.shadowBlur = 0;

    // Top specular edge
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.fillRect(-hw + 6, -hh + 1.5, paddle.width - 12, 2.5);

    // Magnet electric arc
    if (activeFX.magnetTimer > 0) {
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.85)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-hw + 8, -hh - 3);
      ctx.quadraticCurveTo(0, -hh - 9 - Math.sin(visualTime * 14) * 2, hw - 8, -hh - 3);
      ctx.stroke();
    }

    // Twin Laser Turrets
    if (activeFX.laserTimer > 0) {
      ctx.fillStyle = '#ff2a85';
      ctx.fillRect(-hw + 9, -hh - 7, 5, 8);
      ctx.fillRect(hw - 14, -hh - 7, 5, 8);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-hw + 10.5, -hh - 8, 2, 3);
      ctx.fillRect(hw - 12.5, -hh - 8, 2, 3);
    }

    ctx.restore();
  }

  function drawBalls() {
    var isFire = activeFX.fireballTimer > 0;
    for (var i = 0; i < balls.length; i++) {
      var b = balls[i];

      // Tapered neon trail ribbon
      if (b.trail.length > 1) {
        for (var t = 0; t < b.trail.length; t++) {
          var pt = b.trail[t];
          var frac = (t + 1) / b.trail.length;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, b.radius * frac * 0.85, 0, Math.PI * 2);
          ctx.fillStyle = isFire
            ? 'rgba(255, 123, 0, ' + (frac * 0.45) + ')'
            : 'rgba(0, 255, 204, ' + (frac * 0.32) + ')';
          ctx.fill();
        }
      }

      ctx.save();
      ctx.shadowBlur = isFire ? 18 : 12;
      ctx.shadowColor = isFire ? '#ff7b00' : '#ffffff';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
      ctx.fillStyle = isFire ? '#fde047' : '#ffffff';
      ctx.fill();
      if (isFire) {
        ctx.strokeStyle = '#ff3b30';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.restore();
    }

    // Docked launch prompt
    if (gameState === 'PLAYING' && balls.some(function (ball) { return !ball.active; })) {
      var alpha = 0.5 + 0.4 * Math.sin(visualTime * 5);
      ctx.save();
      ctx.fillStyle = 'rgba(226, 232, 240, ' + alpha + ')';
      ctx.font = '700 11px Orbitron, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('TAP OR PRESS SPACE TO LAUNCH', LOGICAL_W / 2, paddle.y - 26);
      ctx.restore();
    }
  }

  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, LOGICAL_W, LOGICAL_H);

    ctx.save();
    if (shakeTime > 0) {
      var currentMag = shakeMagnitude * (shakeTime / 0.22);
      ctx.translate(
        (Math.random() - 0.5) * currentMag,
        (Math.random() - 0.5) * currentMag
      );
    }

    drawArenaBackdrop();
    drawBricks();
    drawBarrier();
    drawPowerups();
    drawLasers();
    particles.draw(ctx);
    drawPaddle();
    drawBalls();

    ctx.restore();
  }

  function gameLoop(timestamp) {
    if (!lastTime) lastTime = timestamp;
    var frameDt = Math.min((timestamp - lastTime) / 1000, 0.05);
    lastTime = timestamp;
    visualTime += frameDt;

    if (gameState === 'PLAYING' || gameState === 'LEVEL_END') {
      accumulator += frameDt;
      while (accumulator >= FIXED_DT) {
        stepSimulation(FIXED_DT);
        accumulator -= FIXED_DT;
      }
    }

    draw();
    animationId = window.requestAnimationFrame(gameLoop);
  }

  // Pointer & Touch Mapping
  function mapClientXToLogical(clientX) {
    var rect = canvas.getBoundingClientRect();
    if (!rect.width) return LOGICAL_W / 2;
    return ((clientX - rect.left) / rect.width) * LOGICAL_W;
  }

  function movePaddleToPointer(clientX) {
    pointerState.usingKeyboard = false;
    var lx = mapClientXToLogical(clientX);
    paddle.targetX = clamp(lx - paddle.width / 2, 0, LOGICAL_W - paddle.width);
  }

  // Keyboard Listeners
  window.addEventListener('keydown', function (e) {
    AudioFX.unlock();

    if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
      keys.left = true;
      pointerState.usingKeyboard = true;
    } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
      keys.right = true;
      pointerState.usingKeyboard = true;
    } else if (e.code === 'Space') {
      e.preventDefault();
      if (gameState === 'GAME_OVER') {
        resetGame();
      } else {
        handlePrimaryAction();
      }
    } else if (e.code === 'KeyP' || e.code === 'Escape') {
      if (gameState === 'PLAYING' || gameState === 'PAUSED') {
        togglePause();
      }
    } else if (e.code === 'KeyM') {
      AudioFX.toggleMute();
      syncMuteButton();
    }
  });

  window.addEventListener('keyup', function (e) {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
      keys.left = false;
    } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
      keys.right = false;
    }
  });

  // Mouse & Touch Unified Pointer Controls
  window.addEventListener('pointermove', function (e) {
    if (e.pointerType === 'mouse') {
      movePaddleToPointer(e.clientX);
    } else if (e.pointerId === pointerState.activeTouchId) {
      var dist = Math.hypot(e.clientX - pointerState.startX, e.clientY - pointerState.startY);
      if (dist > 14) {
        pointerState.moved = true;
      }
      movePaddleToPointer(e.clientX);
    }
  });

  gameStage.addEventListener('pointerdown', function (e) {
    if (e.target.closest('button, a')) return;
    AudioFX.unlock();

    if (gameState === 'START') {
      startGame();
      movePaddleToPointer(e.clientX);
      return;
    }

    if (e.pointerType !== 'mouse') {
      pointerState.activeTouchId = e.pointerId;
      pointerState.startX = e.clientX;
      pointerState.startY = e.clientY;
      pointerState.startTime = performance.now();
      pointerState.moved = false;
      movePaddleToPointer(e.clientX);
    } else {
      handlePrimaryAction();
    }
  });

  window.addEventListener('pointerup', function (e) {
    if (e.pointerType !== 'mouse' && e.pointerId === pointerState.activeTouchId) {
      var elapsed = performance.now() - pointerState.startTime;
      if (!pointerState.moved && elapsed < 260 && gameState === 'PLAYING') {
        handlePrimaryAction();
      }
      pointerState.activeTouchId = null;
    }
  });

  window.addEventListener('pointercancel', function (e) {
    if (e.pointerId === pointerState.activeTouchId) {
      pointerState.activeTouchId = null;
    }
  });

  restartBtn.addEventListener('click', resetGame);
  resumeBtn.addEventListener('click', togglePause);
  muteBtn.addEventListener('click', function () {
    AudioFX.toggleMute();
    syncMuteButton();
  });

  // Boot initial preview stage behind Start overlay
  syncMuteButton();
  loadStage(1);
  resetBallOnPaddle();
  updateHUD();
  draw();
  animationId = window.requestAnimationFrame(gameLoop);
})();
