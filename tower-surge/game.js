/* ============================================
   Tower Surge — Main Game Controller
   ============================================ */
window.TS = window.TS || {};

(function () {
  'use strict';

  var Map = TS.Map, Ent = TS.Entities, Wav = TS.Waves, Ren = TS.Renderer;
  var TYPES = Ent.TOWER_TYPES;
  var SAVE_KEY = 'arcade.tower-surge.save';
  var LEGACY_SAVE_KEY = 'ts_save';
  var BEST_MAP_KEY = 'arcade.tower-surge.best-scores';
  var LEGACY_BEST_KEY = 'arcade.tower-surge.best-score';
  var STEP = 1 / 60;

  /* ---- Guarded Storage Helpers ---- */
  function safeGet(key) {
    try { return window.localStorage.getItem(key); } catch (_e) { return null; }
  }

  function safeSet(key, val) {
    try { window.localStorage.setItem(key, val); } catch (_e) {}
  }

  function safeRemove(key) {
    try { window.localStorage.removeItem(key); } catch (_e) {}
  }

  function loadBestScores() {
    var scores = { serpentine: 0, switchback: 0, spiral: 0 };
    var raw = safeGet(BEST_MAP_KEY);
    if (raw) {
      try {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          Map.MAP_ORDER.forEach(function (id) {
            if (typeof parsed[id] === 'number' && parsed[id] > 0) {
              scores[id] = parsed[id];
            }
          });
        }
      } catch (_e) {}
    }
    var legacy = parseInt(safeGet(LEGACY_BEST_KEY) || safeGet('ts_best') || '0', 10);
    if (!isNaN(legacy) && legacy > scores.serpentine) {
      scores.serpentine = legacy;
    }
    return scores;
  }

  function saveBestScores(scores) {
    try {
      safeSet(BEST_MAP_KEY, JSON.stringify(scores));
    } catch (_e) {}
  }

  /* ---- State ---- */
  var S = {
    phase: 'title', // title | playing | gameover
    mapId: Map.DEFAULT_MAP_ID,
    grid: null, pathCells: [], pathSegments: [],
    towers: [], enemies: [], projectiles: [], particles: [], effects: [],
    credits: 150, coreHp: 20, maxCoreHp: 20,
    score: 0, kills: 0,
    placingType: null, selectedTower: null, hoverCell: null,
    waveManager: null,
    waveActive: false,
    speed: 1,
    autoWave: false,
    autoWaveTimer: 0,
    coreFlash: 0,
    bestScores: loadBestScores()
  };

  var selectedMapId = Map.DEFAULT_MAP_ID;
  var accumulator = 0;
  var lastTime = 0;
  var lastDisplayedTotalDmg = -1;
  var lastUpgradeDisabled = null;

  /* ---- DOM refs ---- */
  var $canvas, $hudSector, $hudWave, $hudCredits, $hudHp, $hudScore, $hudBest;
  var $btnWave, $waveBtnLabel, $wavePreviewChips, $btnSpeed, $btnAutoWave;
  var $btnSectors, $btnMute, $towerInfo, $screenTitle, $screenGO;
  var $infoName, $infoLevel, $infoDmg, $infoRange, $infoRate;
  var $infoSlowWrap, $infoSlow, $infoTotalDmgWrap, $infoTotalDmg, $infoTargeting;
  var $btnUpgrade, $btnSell, $upgradeLabel, $sellLabel;
  var $waveBanner, $infoActions, $infoLevelWrap;
  var $resumeSection, $btnResume, $resumeMeta;

  /* ============ INIT ============ */
  function init() {
    $canvas           = document.getElementById('game-canvas');
    $hudSector        = document.getElementById('hud-sector');
    $hudWave          = document.getElementById('hud-wave');
    $hudCredits       = document.getElementById('hud-credits');
    $hudHp            = document.getElementById('hud-hp');
    $hudScore         = document.getElementById('hud-score');
    $hudBest          = document.getElementById('hud-best');
    $btnWave          = document.getElementById('btn-next-wave');
    $waveBtnLabel     = document.getElementById('wave-btn-label');
    $wavePreviewChips = document.getElementById('wave-preview-chips');
    $btnSpeed         = document.getElementById('btn-speed');
    $btnAutoWave      = document.getElementById('btn-auto-wave');
    $btnSectors       = document.getElementById('btn-sectors');
    $btnMute          = document.getElementById('btn-mute');
    $towerInfo        = document.getElementById('tower-info');
    $screenTitle      = document.getElementById('screen-title');
    $screenGO         = document.getElementById('screen-gameover');
    $infoName         = document.getElementById('info-name');
    $infoLevel        = document.getElementById('info-level');
    $infoDmg          = document.getElementById('info-dmg');
    $infoRange        = document.getElementById('info-range');
    $infoRate         = document.getElementById('info-rate');
    $infoSlowWrap     = document.getElementById('info-slow-wrap');
    $infoSlow         = document.getElementById('info-slow');
    $infoTotalDmgWrap = document.getElementById('info-total-dmg-wrap');
    $infoTotalDmg     = document.getElementById('info-total-dmg');
    $infoTargeting    = document.getElementById('info-targeting');
    $btnUpgrade       = document.getElementById('btn-upgrade');
    $btnSell          = document.getElementById('btn-sell');
    $upgradeLabel     = document.getElementById('upgrade-cost');
    $sellLabel        = document.getElementById('sell-value');
    $waveBanner       = document.getElementById('wave-banner');
    $infoActions      = document.getElementById('info-actions');
    $infoLevelWrap    = document.getElementById('info-level-wrap');
    $resumeSection    = document.getElementById('resume-section');
    $btnResume        = document.getElementById('btn-resume');
    $resumeMeta       = document.getElementById('resume-meta');

    Ren.init($canvas);
    resetState(Map.DEFAULT_MAP_ID);
    setupInput();
    syncMuteButton();
    syncControlToggles();
    refreshTitleScreen();
    updateHUD();
    updateWaveButton();
    requestAnimationFrame(loop);
  }

  function resetState(mapId) {
    var m = Map.getMap(mapId || S.mapId);
    S.mapId = m.id;
    S.grid = Map.createGrid(m.waypoints);
    S.pathCells = Map.generatePathCells(m.waypoints);
    S.pathSegments = Map.buildPathSegments(m.waypoints);
    S.towers = []; S.enemies = []; S.projectiles = []; S.particles = []; S.effects = [];
    S.credits = 150; S.coreHp = S.maxCoreHp; S.score = 0; S.kills = 0;
    S.placingType = null; S.selectedTower = null; S.hoverCell = null;
    S.waveManager = new Wav.WaveManager();
    S.waveActive = false;
    S.autoWaveTimer = 0;
    S.coreFlash = 0;
    accumulator = 0;
  }

  /* ============ SAVE / LOAD ============ */
  function saveProgress() {
    var saveObj = {
      mapId: S.mapId,
      credits: S.credits,
      coreHp: S.coreHp,
      score: S.score,
      kills: S.kills,
      wave: S.waveManager.currentWave,
      towers: S.towers.map(function (t) {
        return {
          col: t.col,
          row: t.row,
          type: t.type,
          level: t.level,
          targeting: t.targeting,
          totalDamage: Math.round(t.totalDamage)
        };
      })
    };
    safeSet(SAVE_KEY, JSON.stringify(saveObj));
  }

  function peekSave() {
    var saveStr = safeGet(SAVE_KEY) || safeGet(LEGACY_SAVE_KEY);
    if (!saveStr) return null;
    try {
      var save = JSON.parse(saveStr);
      if (!save || typeof save.wave !== 'number' || save.wave < 1) return null;
      if (!Array.isArray(save.towers)) return null;
      return save;
    } catch (_e) {
      return null;
    }
  }

  function loadProgress() {
    var save = peekSave();
    if (!save) return false;
    var mapDef = Map.getMap(save.mapId || Map.DEFAULT_MAP_ID);
    resetState(mapDef.id);
    S.credits = typeof save.credits === 'number' ? save.credits : 150;
    S.coreHp = typeof save.coreHp === 'number' ? save.coreHp : S.maxCoreHp;
    S.score = typeof save.score === 'number' ? save.score : 0;
    S.kills = typeof save.kills === 'number' ? save.kills : 0;
    S.waveManager.currentWave = save.wave;

    for (var i = 0; i < save.towers.length; i++) {
      var ts = save.towers[i];
      if (!ts || !TYPES[ts.type]) continue;
      if (!Map.canPlaceTower(S.grid, ts.col, ts.row)) continue;
      var tw = new Ent.Tower(ts.col, ts.row, ts.type);
      while (tw.level < (ts.level || 1)) tw.upgrade();
      if (ts.targeting === 'first' || ts.targeting === 'strong' || ts.targeting === 'close') {
        tw.targeting = ts.targeting;
      }
      if (typeof ts.totalDamage === 'number') tw.totalDamage = ts.totalDamage;
      S.towers.push(tw);
      S.grid[ts.row][ts.col] = Map.TILE_TOWER;
    }
    return true;
  }

  function clearSave() {
    safeRemove(SAVE_KEY);
    safeRemove(LEGACY_SAVE_KEY);
  }

  function trySave() {
    if (!S.waveActive && S.phase === 'playing') saveProgress();
  }

  /* ============ AUDIO & UI SYNC ============ */
  function unlockAudio() {
    if (TS.Audio) TS.Audio.unlock();
  }

  function syncMuteButton() {
    if (!$btnMute) return;
    var muted = TS.Audio ? TS.Audio.isMuted() : false;
    $btnMute.textContent = muted ? '🔇 Muted' : '🔊 SFX';
    $btnMute.setAttribute('aria-pressed', String(muted));
    $btnMute.classList.toggle('header-btn--muted', muted);
  }

  function toggleMute() {
    if (!TS.Audio) return;
    TS.Audio.unlock();
    TS.Audio.toggleMute();
    syncMuteButton();
  }

  function syncControlToggles() {
    if ($btnSpeed) {
      var fast = S.speed === 2;
      $btnSpeed.textContent = fast ? '2×' : '1×';
      $btnSpeed.setAttribute('aria-pressed', String(fast));
      $btnSpeed.classList.toggle('ctrl-toggle--active', fast);
    }
    if ($btnAutoWave) {
      $btnAutoWave.setAttribute('aria-pressed', String(S.autoWave));
      $btnAutoWave.classList.toggle('ctrl-toggle--active', S.autoWave);
      $btnAutoWave.classList.add('ctrl-toggle--auto');
    }
  }

  function refreshTitleScreen() {
    var save = peekSave();
    if (save) {
      var m = Map.getMap(save.mapId || Map.DEFAULT_MAP_ID);
      $resumeSection.hidden = false;
      $btnResume.textContent = 'Resume Wave ' + save.wave;
      $resumeMeta.textContent = m.name + ' · ' + save.credits + ' ¢ · ' + save.coreHp + ' HP';
      selectedMapId = m.id;
    } else {
      $resumeSection.hidden = true;
    }

    Map.MAP_ORDER.forEach(function (id) {
      var el = document.getElementById('best-' + id);
      if (el) el.textContent = S.bestScores[id] || 0;
    });

    document.querySelectorAll('.sector-card').forEach(function (card) {
      card.classList.toggle('sector-card--selected', card.dataset.map === selectedMapId);
    });
  }

  /* ============ INPUT ============ */
  function setupInput() {
    document.addEventListener('pointerdown', unlockAudio, { passive: true });

    $canvas.addEventListener('click', onCanvasClick);
    $canvas.addEventListener('mousemove', onCanvasMove);
    $canvas.addEventListener('mouseleave', function () { S.hoverCell = null; });
    $canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); deselect(); });
    window.addEventListener('resize', Ren.resize);

    document.querySelectorAll('.tower-btn').forEach(function (btn) {
      btn.addEventListener('click', function () { selectType(btn.dataset.type); });
    });

    document.querySelectorAll('.sector-card').forEach(function (card) {
      card.addEventListener('click', function () {
        unlockAudio();
        if (TS.Audio) TS.Audio.playUiClick();
        selectedMapId = card.dataset.map;
        document.querySelectorAll('.sector-card').forEach(function (c) {
          c.classList.toggle('sector-card--selected', c.dataset.map === selectedMapId);
        });
        if (S.phase === 'title' && !S.waveActive && S.waveManager.currentWave === 0) {
          resetState(selectedMapId);
          updateHUD();
        }
      });
    });

    document.querySelectorAll('.target-pill').forEach(function (pill) {
      pill.addEventListener('click', function () {
        if (!S.selectedTower) return;
        unlockAudio();
        if (TS.Audio) TS.Audio.playUiClick();
        S.selectedTower.targeting = pill.dataset.target;
        syncTargetingPills(S.selectedTower.targeting);
        trySave();
      });
    });

    $btnWave.addEventListener('click', sendWave);
    $btnSpeed.addEventListener('click', toggleSpeed);
    $btnAutoWave.addEventListener('click', toggleAutoWave);
    $btnMute.addEventListener('click', toggleMute);
    $btnSectors.addEventListener('click', openSectorScreen);

    $btnResume.addEventListener('click', resumeGame);
    document.getElementById('btn-start').addEventListener('click', startNewGame);
    document.getElementById('btn-retry').addEventListener('click', retryGame);
    document.getElementById('btn-change-map').addEventListener('click', function () {
      $screenGO.classList.remove('screen--active');
      openSectorScreen();
    });

    $btnUpgrade.addEventListener('click', upgradeTower);
    $btnSell.addEventListener('click', sellTower);

    document.addEventListener('keydown', function (e) {
      unlockAudio();
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      var k = e.key.toLowerCase();
      if (k === 'm') {
        e.preventDefault();
        toggleMute();
        return;
      }
      if (S.phase !== 'playing') return;

      if (e.key === 'Escape') deselect();
      else if (e.key === '1') selectType('pulse');
      else if (e.key === '2') selectType('spark');
      else if (e.key === '3') selectType('nova');
      else if (e.key === '4') selectType('cryo');
      else if (e.code === 'Space') {
        e.preventDefault();
        if (!S.waveActive) sendWave();
      } else if (k === 'f') {
        toggleSpeed();
      } else if (k === 'a') {
        toggleAutoWave();
      } else if (k === 'u') {
        upgradeTower();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (S.selectedTower) {
          e.preventDefault();
          sellTower();
        }
      }
    });
  }

  function getCoords(e) {
    var r = $canvas.getBoundingClientRect();
    var sx = Map.LOGICAL_W / r.width;
    var sy = Map.LOGICAL_H / r.height;
    return { x: (e.clientX - r.left) * sx, y: (e.clientY - r.top) * sy };
  }

  function onCanvasMove(e) {
    if (S.phase !== 'playing') return;
    var c = getCoords(e);
    S.hoverCell = Map.pixelToGrid(c.x, c.y);
  }

  function onCanvasClick(e) {
    if (S.phase !== 'playing') return;
    unlockAudio();
    var c = getCoords(e);
    var g = Map.pixelToGrid(c.x, c.y);

    // Placing a tower?
    if (S.placingType) {
      if (Map.canPlaceTower(S.grid, g.x, g.y)) {
        var cost = TYPES[S.placingType].cost;
        if (S.credits >= cost) {
          S.credits -= cost;
          var tw = new Ent.Tower(g.x, g.y, S.placingType);
          S.towers.push(tw);
          S.grid[g.y][g.x] = Map.TILE_TOWER;
          S.placingType = null;
          S.selectedTower = tw;
          if (TS.Audio) TS.Audio.playPlace();
          updateTowerBar(); updateTowerInfo(); updateHUD();
          trySave();
        }
      }
      return;
    }

    // Click a placed tower?
    for (var i = 0; i < S.towers.length; i++) {
      var t = S.towers[i];
      if (t.col === g.x && t.row === g.y) {
        S.selectedTower = t;
        if (TS.Audio) TS.Audio.playUiClick();
        updateTowerInfo();
        return;
      }
    }

    // Click empty — deselect
    deselect();
  }

  function selectType(type) {
    if (S.phase !== 'playing' || !TYPES[type]) return;
    unlockAudio();
    if (TS.Audio) TS.Audio.playUiClick();
    S.selectedTower = null;
    S.placingType = S.placingType === type ? null : type;
    updateTowerBar(); updateTowerInfo();
  }

  function deselect() {
    S.placingType = null; S.selectedTower = null;
    updateTowerBar(); updateTowerInfo();
  }

  /* ============ ACTIONS ============ */
  function enterPlaying() {
    $screenTitle.classList.remove('screen--active');
    $screenGO.classList.remove('screen--active');
    S.phase = 'playing';
    $btnWave.disabled = S.waveActive;
    $btnSectors.hidden = false;
    updateHUD();
    updateTowerBar();
    updateTowerInfo();
    updateWaveButton();
  }

  function resumeGame() {
    unlockAudio();
    if (TS.Audio) TS.Audio.playUiClick();
    if (!loadProgress()) {
      resetState(selectedMapId);
    }
    enterPlaying();
  }

  function startNewGame() {
    unlockAudio();
    if (TS.Audio) TS.Audio.playUiClick();
    clearSave();
    resetState(selectedMapId);
    enterPlaying();
  }

  function openSectorScreen() {
    unlockAudio();
    if (TS.Audio) TS.Audio.playUiClick();
    trySave();
    S.phase = 'title';
    S.placingType = null;
    S.selectedTower = null;
    $btnSectors.hidden = true;
    updateTowerBar();
    updateTowerInfo();
    refreshTitleScreen();
    $screenTitle.classList.add('screen--active');
  }

  function retryGame() {
    unlockAudio();
    if (TS.Audio) TS.Audio.playUiClick();
    clearSave();
    resetState(S.mapId);
    enterPlaying();
  }

  function toggleSpeed() {
    unlockAudio();
    S.speed = S.speed === 1 ? 2 : 1;
    if (TS.Audio) TS.Audio.playUiClick();
    syncControlToggles();
  }

  function toggleAutoWave() {
    unlockAudio();
    S.autoWave = !S.autoWave;
    if (TS.Audio) TS.Audio.playUiClick();
    syncControlToggles();
    if (S.autoWave && S.phase === 'playing' && !S.waveActive && S.waveManager.currentWave > 0) {
      S.autoWaveTimer = 0.8;
    }
  }

  function sendWave() {
    if (S.waveActive || S.phase !== 'playing') return;
    unlockAudio();
    S.autoWaveTimer = 0;
    S.waveManager.startNextWave();
    S.waveActive = true;
    $btnWave.disabled = true;
    var preview = Wav.getWavePreview(S.waveManager.currentWave);
    if (TS.Audio) TS.Audio.playWaveStart(preview.hasBoss);
    showWaveBanner(preview.hasBoss ? 'Boss Wave ' + S.waveManager.currentWave : 'Wave ' + S.waveManager.currentWave);
    updateHUD();
    updateWaveButton();
  }

  function upgradeTower() {
    if (!S.selectedTower || S.selectedTower.level >= 3) return;
    var cost = S.selectedTower.getUpgradeCost();
    if (S.credits >= cost) {
      S.credits -= cost;
      S.selectedTower.upgrade();
      if (TS.Audio) TS.Audio.playUpgrade();
      updateTowerInfo(); updateHUD();
      trySave();
    }
  }

  function sellTower() {
    if (!S.selectedTower) return;
    var tw = S.selectedTower;
    S.credits += tw.getSellValue();
    S.grid[tw.row][tw.col] = Map.TILE_EMPTY;
    S.towers.splice(S.towers.indexOf(tw), 1);
    S.selectedTower = null;
    if (TS.Audio) TS.Audio.playSell();
    updateTowerInfo(); updateHUD();
    trySave();
  }

  /* ============ UI UPDATES ============ */
  function syncTargetingPills(mode) {
    document.querySelectorAll('.target-pill').forEach(function (pill) {
      pill.classList.toggle('target-pill--active', pill.dataset.target === mode);
    });
  }

  function updateHUD() {
    var m = Map.getMap(S.mapId);
    $hudSector.textContent = m.shortName;
    $hudWave.textContent = S.waveManager.currentWave;
    $hudCredits.textContent = S.credits;
    $hudHp.textContent = S.coreHp;
    $hudScore.textContent = S.score;
    $hudBest.textContent = Math.max(S.bestScores[S.mapId] || 0, S.score);

    document.querySelectorAll('.tower-btn').forEach(function (btn) {
      var cost = TYPES[btn.dataset.type].cost;
      btn.classList.toggle('tower-btn--disabled', S.credits < cost);
    });

    if (S.selectedTower && S.selectedTower.level < 3) {
      var upgDisabled = S.credits < S.selectedTower.getUpgradeCost();
      if (lastUpgradeDisabled !== upgDisabled) {
        lastUpgradeDisabled = upgDisabled;
        $btnUpgrade.disabled = upgDisabled;
      }
    }
  }

  function updateWaveButton() {
    var nextWaveNum = S.waveManager.currentWave + 1;
    var preview = Wav.getWavePreview(nextWaveNum);
    if (S.waveActive) {
      $waveBtnLabel.textContent = 'Wave ' + S.waveManager.currentWave + ' Active';
    } else {
      $waveBtnLabel.textContent = 'Send Wave ' + nextWaveNum;
    }
    $btnWave.title = preview.summary + ' (Space)';
    $wavePreviewChips.textContent = '';
    preview.chips.forEach(function (c) {
      var span = document.createElement('span');
      span.className = 'wave-chip wave-chip--' + c.cls;
      span.textContent = c.label;
      $wavePreviewChips.appendChild(span);
    });
  }

  function updateTowerBar() {
    document.querySelectorAll('.tower-btn').forEach(function (btn) {
      btn.classList.toggle('tower-btn--active', btn.dataset.type === S.placingType);
    });
  }

  function updateTowerInfo() {
    lastDisplayedTotalDmg = -1;
    lastUpgradeDisabled = null;

    if (S.selectedTower) {
      var tw = S.selectedTower, def = TYPES[tw.type];
      $towerInfo.hidden = false;
      $infoName.textContent = def.name + ' Tower';
      $infoName.style.color = def.color;
      $infoLevelWrap.hidden = false;
      $infoLevel.textContent = tw.level;
      $infoDmg.textContent = Math.round(tw.damage);
      $infoRange.textContent = (tw.range / Map.CELL_SIZE).toFixed(1);
      $infoRate.textContent = tw.fireRate.toFixed(2).replace(/\.00$/, '.0') + '/s';

      if (tw.isAura) {
        $infoSlowWrap.hidden = false;
        $infoSlow.textContent = Math.round(tw.slowFactor * 100) + '%';
      } else {
        $infoSlowWrap.hidden = true;
      }

      $infoTotalDmgWrap.hidden = false;
      lastDisplayedTotalDmg = Math.round(tw.totalDamage);
      $infoTotalDmg.textContent = lastDisplayedTotalDmg;

      $infoTargeting.hidden = tw.isAura;
      if (!tw.isAura) syncTargetingPills(tw.targeting);

      $infoActions.hidden = false;
      if (tw.level < 3) {
        $btnUpgrade.hidden = false;
        var cost = tw.getUpgradeCost();
        $upgradeLabel.textContent = cost;
        lastUpgradeDisabled = S.credits < cost;
        $btnUpgrade.disabled = lastUpgradeDisabled;
      } else {
        $btnUpgrade.hidden = true;
      }
      $sellLabel.textContent = tw.getSellValue();
    } else if (S.placingType) {
      var def2 = TYPES[S.placingType];
      $towerInfo.hidden = false;
      $infoName.textContent = def2.name + ' Tower';
      $infoName.style.color = def2.color;
      $infoLevelWrap.hidden = true;
      $infoDmg.textContent = def2.damage;
      $infoRange.textContent = def2.range.toFixed(1);
      $infoRate.textContent = def2.fireRate.toFixed(2).replace(/\.00$/, '.0') + '/s';
      if (def2.isAura) {
        $infoSlowWrap.hidden = false;
        $infoSlow.textContent = Math.round(def2.slowFactor * 100) + '%';
      } else {
        $infoSlowWrap.hidden = true;
      }
      $infoTotalDmgWrap.hidden = true;
      $infoTargeting.hidden = true;
      $infoActions.hidden = true;
    } else {
      $towerInfo.hidden = true;
    }
  }

  function syncSelectedDamageReadout() {
    if (!S.selectedTower) return;
    var dmg = Math.round(S.selectedTower.totalDamage);
    if (dmg !== lastDisplayedTotalDmg) {
      lastDisplayedTotalDmg = dmg;
      $infoTotalDmg.textContent = dmg;
    }
  }

  function showWaveBanner(text) {
    $waveBanner.textContent = text;
    $waveBanner.classList.add('wave-banner--show');
    setTimeout(function () { $waveBanner.classList.remove('wave-banner--show'); }, 1800);
  }

  /* ============ GAME LOOP (FIXED 1/60 TIMESTEP) ============ */
  function loop(time) {
    if (!lastTime) lastTime = time;
    var rawDt = Math.min((time - lastTime) / 1000, 0.05);
    lastTime = time;

    if (S.phase === 'playing') {
      accumulator += rawDt * S.speed;
      var steps = 0;
      while (accumulator >= STEP && steps < 6) {
        updateSim(STEP);
        accumulator -= STEP;
        steps++;
        if (S.phase !== 'playing') {
          accumulator = 0;
          break;
        }
      }
      if (S.phase === 'playing' && S.autoWave && !S.waveActive && S.autoWaveTimer > 0) {
        S.autoWaveTimer -= rawDt;
        if (S.autoWaveTimer <= 0) {
          sendWave();
        }
      }
      syncSelectedDamageReadout();
    }

    Ren.render(S, time / 1000);
    requestAnimationFrame(loop);
  }

  function updateSim(dt) {
    if (S.coreFlash > 0) {
      S.coreFlash = Math.max(0, S.coreFlash - dt * 2.4);
    }

    // Spawn enemies
    S.waveManager.update(dt, S.enemies, S.pathSegments);

    // Update enemies
    var hudDirty = false;
    for (var i = S.enemies.length - 1; i >= 0; i--) {
      var e = S.enemies[i];
      e.update(dt, S.pathSegments);
      if (e.reachedEnd) {
        S.coreHp--;
        S.coreFlash = 1;
        S.enemies.splice(i, 1);
        hudDirty = true;
        if (TS.Audio) TS.Audio.playCoreHit();
        if (S.coreHp <= 0) {
          updateHUD();
          gameOver();
          return;
        }
      } else if (!e.alive) {
        S.credits += e.reward;
        S.score += e.reward * 2;
        S.kills++;
        hudDirty = true;
        if (TS.Audio) TS.Audio.playEnemyKill(e.type);
        for (var p = 0; p < 6; p++) {
          S.particles.push(new Ent.Particle(
            e.x, e.y, Math.random() * Math.PI * 2,
            30 + Math.random() * 50, e.color, 0.35
          ));
        }
        S.enemies.splice(i, 1);
      }
    }

    // Update towers
    for (var t = 0; t < S.towers.length; t++) {
      S.towers[t].update(dt, S.enemies, S.projectiles, S.particles, S.effects);
    }

    // Update projectiles
    for (var j = S.projectiles.length - 1; j >= 0; j--) {
      S.projectiles[j].update(dt, S.enemies, S.particles, S.effects);
      if (!S.projectiles[j].alive) S.projectiles.splice(j, 1);
    }

    // Update particles
    for (var k = S.particles.length - 1; k >= 0; k--) {
      S.particles[k].update(dt);
      if (!S.particles[k].alive) S.particles.splice(k, 1);
    }

    // Update shockwave effects
    for (var f = S.effects.length - 1; f >= 0; f--) {
      S.effects[f].update(dt);
      if (!S.effects[f].alive) S.effects.splice(f, 1);
    }

    // Wave completion check
    if (S.waveActive && S.waveManager.isWaveComplete(S.enemies)) {
      S.waveActive = false;
      $btnWave.disabled = false;
      S.credits += 10 + S.waveManager.currentWave * 2;
      S.score += 50;
      if (S.score > (S.bestScores[S.mapId] || 0)) {
        S.bestScores[S.mapId] = S.score;
        saveBestScores(S.bestScores);
      }
      if (TS.Audio) TS.Audio.playWaveClear();
      hudDirty = true;
      updateWaveButton();
      trySave();
      if (S.autoWave) {
        S.autoWaveTimer = 1.4;
      }
    }

    if (hudDirty) updateHUD();
  }

  function gameOver() {
    clearSave();
    S.phase = 'gameover';
    S.autoWaveTimer = 0;
    $btnSectors.hidden = true;
    if (TS.Audio) TS.Audio.playGameOver();

    if (S.score > (S.bestScores[S.mapId] || 0)) {
      S.bestScores[S.mapId] = S.score;
      saveBestScores(S.bestScores);
    }
    var m = Map.getMap(S.mapId);
    document.getElementById('go-map').textContent = m.name;
    document.getElementById('go-score').textContent = S.score;
    document.getElementById('go-wave').textContent = S.waveManager.currentWave;
    document.getElementById('go-kills').textContent = S.kills;
    document.getElementById('go-best').textContent = S.bestScores[S.mapId] || 0;
    $screenGO.classList.add('screen--active');
  }

  /* ============ BOOTSTRAP ============ */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
