/**
 * Game Title — Arcade Game Stub
 *
 * Storage Key Convention:
 * Always use `arcade.<game-name>.<key>` (via the guarded `Store` helper)
 * because localStorage is shared across the entire origin.
 */

(function () {
  'use strict';

  // --- Configuration ---
  const STORAGE_PREFIX = 'arcade.game-title.';
  const WORLD = { width: 800, height: 600 };
  const FRAME_DT = 1 / 60;
  const MAX_FRAME_DT = 0.1;

  // --- Guarded JSON Storage Helper ---
  const Store = {
    get(key, fallback) {
      try {
        const raw = window.localStorage.getItem(STORAGE_PREFIX + key);
        if (raw === null) return fallback;
        return JSON.parse(raw);
      } catch {
        return fallback;
      }
    },
    set(key, value) {
      try {
        window.localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value));
      } catch {
        // Ignore quota or disabled storage errors
      }
    }
  };

  // --- DOM Elements ---
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const hudScore = document.getElementById('hud-score');
  const hudHigh = document.getElementById('hud-high');
  const finalScore = document.getElementById('final-score');
  const newHighNotice = document.getElementById('new-high-notice');
  const overlayStart = document.getElementById('overlay-start');
  const overlayGameOver = document.getElementById('overlay-gameover');
  const btnStart = document.getElementById('btn-start');
  const btnRestart = document.getElementById('btn-restart');
  const btnMute = document.getElementById('btn-mute');
  const audio = window.GameAudio || null;

  // --- Game State ---
  const State = {
    START: 0,
    PLAYING: 1,
    GAMEOVER: 2
  };

  let currentState = State.START;
  let score = 0;
  let highScore = Number(Store.get('high-score', 0)) || 0;
  let lastTime = 0;
  let accumulator = 0;

  // --- HiDPI Canvas Sizing ---
  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round((rect.width || WORLD.width) * dpr));
    const height = Math.max(1, Math.round((rect.height || WORLD.height) * dpr));

    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    ctx.setTransform(canvas.width / WORLD.width, 0, 0, canvas.height / WORLD.height, 0, 0);
  }

  // --- HUD & Audio UI ---
  function updateHUD() {
    hudScore.textContent = score;
    hudHigh.textContent = highScore;
  }

  function syncMuteButton() {
    if (!btnMute || !audio) return;
    const isMuted = audio.isMuted();
    btnMute.textContent = isMuted ? '🔇 Muted' : '🔊 SFX';
    btnMute.setAttribute('aria-pressed', String(isMuted));
    btnMute.classList.toggle('is-muted', isMuted);
  }

  // --- Game Lifecycle ---
  function init() {
    resizeCanvas();
    updateHUD();
    syncMuteButton();
    bindEvents();
    requestAnimationFrame(loop);
  }

  function startGame() {
    if (audio) {
      audio.unlock();
      audio.playStart();
    }

    score = 0;
    accumulator = 0;
    lastTime = 0;
    updateHUD();
    currentState = State.PLAYING;
    overlayStart.classList.replace('overlay--visible', 'overlay--hidden');
    overlayGameOver.classList.replace('overlay--visible', 'overlay--hidden');
    newHighNotice.style.display = 'none';

    // Reset entities / game state here
  }

  function gameOver() {
    currentState = State.GAMEOVER;
    finalScore.textContent = score;

    if (audio) {
      audio.playGameOver();
    }

    if (score > highScore) {
      highScore = score;
      Store.set('high-score', highScore);
      newHighNotice.style.display = 'block';
    } else {
      newHighNotice.style.display = 'none';
    }

    updateHUD();
    overlayGameOver.classList.replace('overlay--hidden', 'overlay--visible');
  }

  // --- Fixed-Timestep Loop (1/60s) ---
  function loop(timestamp) {
    if (!lastTime) lastTime = timestamp;
    const frameDt = Math.min((timestamp - lastTime) / 1000, MAX_FRAME_DT);
    lastTime = timestamp;

    if (currentState === State.PLAYING) {
      accumulator += frameDt;
      while (accumulator >= FRAME_DT) {
        update(FRAME_DT);
        accumulator -= FRAME_DT;
      }
    }

    render();
    requestAnimationFrame(loop);
  }

  function update(dt) {
    // Update game logic, entities, and particles using fixed dt (1/60s)
    void dt;
  }

  function render() {
    // Render using logical WORLD coordinates (0..WORLD.width, 0..WORLD.height)
    ctx.fillStyle = '#070a13';
    ctx.fillRect(0, 0, WORLD.width, WORLD.height);

    if (currentState === State.PLAYING) {
      ctx.fillStyle = '#06d6a0';
      ctx.font = '700 22px Orbitron, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Game In Progress...', WORLD.width / 2, WORLD.height / 2);
    }
  }

  // --- Input & Controls ---
  function bindEvents() {
    window.addEventListener('resize', resizeCanvas);
    btnStart.addEventListener('click', startGame);
    btnRestart.addEventListener('click', startGame);

    if (btnMute && audio) {
      btnMute.addEventListener('click', () => {
        audio.unlock();
        audio.toggleMute();
        syncMuteButton();
      });
    }

    window.addEventListener('keydown', (e) => {
      const target = e.target;
      const isTyping = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (isTyping) return;

      if (audio) {
        audio.unlock();
      }

      if (e.code === 'KeyM' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (audio) {
          audio.toggleMute();
          syncMuteButton();
        }
        return;
      }

      if ((currentState === State.START || currentState === State.GAMEOVER) && (e.code === 'Space' || e.code === 'Enter')) {
        e.preventDefault();
        startGame();
      }
    });
  }

  // Initialize game on load
  init();
})();
