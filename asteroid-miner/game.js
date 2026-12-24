/* ============================================
   Asteroid Miner — Game Logic
   ============================================ */

(function () {
  'use strict';

  // ─── Config ───────────────────────────────────────────
  const SAVE_KEY = 'arcade.asteroid-miner.save';
  const LEGACY_SAVE_KEY = 'asteroid_miner_save';
  const TICK_MS = 100;
  const AUTOSAVE_MS = 5000;
  const WARP_THRESHOLD = 50000;
  const UNSPENT_CRYSTAL_BONUS = 0.04; // +4% passive yield per unspent Exo-Crystal
  const BASE_FRENZY_DURATION = 15;
  const FRENZY_MULT = 5;

  const BASE_DEPTH_THRESHOLDS = [0, 120, 1500, 18000, 180000, 2000000];
  const DEPTH_PALETTES = [
    { name: 'Rocky',        colors: ['#a855f7', '#c084fc', '#d8b4fe'] },
    { name: 'Crystalline',  colors: ['#38bdf8', '#67e8f9', '#06d6a0'] },
    { name: 'Molten Core',  colors: ['#facc15', '#fbbf24', '#f59e0b'] },
    { name: 'Rose Anomaly', colors: ['#f472b6', '#fb7185', '#f43f5e'] },
    { name: 'Singularity',  colors: ['#06d6a0', '#34d399', '#a3e635'] },
    { name: 'Abyssal Core', colors: ['#c084fc', '#818cf8', '#f0abfc'] }
  ];

  const SECTOR_NAMES = [
    'Outer Belt',
    'Ferric Expanse',
    'Crystalline Rift',
    'Magnetar Forge',
    'Event Horizon'
  ];

  const DEEP_SECTOR_NAMES = [
    'Nebula Drift',
    'Pulsar Rim',
    'Dark Matter Halo',
    'Singularity Fringe',
    'Astral Abyss'
  ];

  const RESONANCE_TIERS = [
    { min: 0,  label: 'RESONANCE', mult: 1.0, cls: '' },
    { min: 35, label: 'SURGE',     mult: 1.5, cls: 'resonance--surge' },
    { min: 65, label: 'HYPER',     mult: 2.0, cls: 'resonance--hyper' },
    { min: 90, label: 'OVERDRIVE', mult: 3.0, cls: 'resonance--overdrive' }
  ];

  const RIG_MILESTONES = [10, 25, 50, 75, 100, 150, 200, 300];
  const BUY_MODES = ['1', '10', 'max'];
  const OPS_TABS = ['fleet', 'rig', 'exolab'];

  // Passive Fleet Operations (Credits)
  const FLEET_UPGRADES = [
    {
      id: 'drill',
      name: 'Mining Drill',
      icon: '⛏️',
      desc: 'Drills surface ore · +0.4% total CPS each',
      baseCost: 20,
      costMult: 1.18,
      cps: 0.4,
      unlockSector: 1
    },
    {
      id: 'excavator',
      name: 'Excavator Bot',
      icon: '🤖',
      desc: 'Hauls raw ore · +3% Ore Refinery CPS each',
      baseCost: 450,
      costMult: 1.19,
      cps: 3.8,
      unlockSector: 1
    },
    {
      id: 'refinery',
      name: 'Ore Refinery',
      icon: '🏭',
      desc: 'Refines ore · +2.5% Probe & Quantum CPS each',
      baseCost: 3500,
      costMult: 1.20,
      cps: 22,
      unlockSector: 1
    },
    {
      id: 'deepcore',
      name: 'Deep Core Probe',
      icon: '🔬',
      desc: 'Taps deep veins · +5% Drill, Bot & Refinery CPS',
      baseCost: 24000,
      costMult: 1.21,
      cps: 115,
      unlockSector: 1
    },
    {
      id: 'quantum',
      name: 'Quantum Extractor',
      icon: '⚛️',
      desc: 'Dimensional rig · +3% total CPS & tap each',
      baseCost: 160000,
      costMult: 1.22,
      cps: 620,
      unlockSector: 1
    },
    {
      id: 'orbital',
      name: 'Orbital Laser Array',
      icon: '🛰️',
      desc: 'Auto-pulses asteroid every 2.5s for Resonance heat',
      baseCost: 1200000,
      costMult: 1.23,
      cps: 3800,
      unlockSector: 2
    },
    {
      id: 'dyson',
      name: 'Dyson Collector',
      icon: '🌀',
      desc: 'Harvests solar flux · +8% per Fleet Overclock tier',
      baseCost: 9500000,
      costMult: 1.24,
      cps: 24000,
      unlockSector: 3
    },
    {
      id: 'singularity',
      name: 'Singularity Forge',
      icon: '🕳️',
      desc: 'Gravity forge · +5% total CPS & +8% Base 💎 payout',
      baseCost: 75000000,
      costMult: 1.25,
      cps: 160000,
      unlockSector: 4
    }
  ];

  // Active & Utility Rig Upgrades (Credits)
  const RIG_UPGRADES = [
    {
      id: 'scanner',
      name: 'Ore Scanner',
      icon: '📡',
      desc: '+1 base tap & +0.8% of passive CPS per tap',
      baseCost: 85,
      costMult: 1.22,
      clickBonus: 1,
      hasMilestones: true
    },
    {
      id: 'focuser',
      name: 'Beam Focuser',
      icon: '🔥',
      desc: '+0.8 Resonance/tap & -3% heat decay per level',
      baseCost: 320,
      costMult: 1.26,
      maxLevel: 25
    },
    {
      id: 'beacon',
      name: 'Comet Beacon',
      icon: '☄️',
      desc: '+10% Comet payout & +0.5s Frenzy per level',
      baseCost: 2200,
      costMult: 1.32,
      maxLevel: 20
    },
    {
      id: 'stabilizer',
      name: 'Core Stabilizer',
      icon: '🛡️',
      desc: '+2.5% all CPS per Depth level reached',
      baseCost: 9000,
      costMult: 1.35,
      maxLevel: 20
    }
  ];

  // Permanent Exo-Lab Research (Spendable Exo-Crystals)
  const EXO_UPGRADES = [
    {
      id: 'crystal_yield',
      name: 'Crystal Resonance',
      icon: '✨',
      desc: '+8% global credit yield per rank',
      baseCost: 1,
      costMult: 1.35,
      maxRank: 25,
      formatEffect: r => `+${r * 8}% yield`
    },
    {
      id: 'alloy_eff',
      name: 'Alloy Efficiency',
      icon: '🔩',
      desc: '-2% fleet cost growth curve per rank',
      baseCost: 2,
      costMult: 1.55,
      maxRank: 10,
      formatEffect: r => `-${r * 2}% cost curve`
    },
    {
      id: 'overdrive_coils',
      name: 'Overdrive Coils',
      icon: '⚡',
      desc: '+0.25× max Overdrive multiplier per rank',
      baseCost: 2,
      costMult: 1.50,
      maxRank: 12,
      formatEffect: r => `×${(3 + r * 0.25).toFixed(2)} max`
    },
    {
      id: 'thermal_sinks',
      name: 'Thermal Sinks',
      icon: '❄️',
      desc: '-6% Resonance heat decay per rank',
      baseCost: 2,
      costMult: 1.45,
      maxRank: 10,
      formatEffect: r => `-${r * 6}% decay`
    },
    {
      id: 'auto_firmware',
      name: 'Autonomous Firmware',
      icon: '🤖',
      desc: '+5% offline mining efficiency per rank (40% base)',
      baseCost: 2,
      costMult: 1.50,
      maxRank: 10,
      formatEffect: r => `${40 + r * 5}% offline`
    },
    {
      id: 'deep_telemetry',
      name: 'Deep-Space Telemetry',
      icon: '🛰️',
      desc: '+2h offline progress cap per rank (8h base)',
      baseCost: 3,
      costMult: 1.55,
      maxRank: 8,
      formatEffect: r => `${8 + r * 2}h cap`
    },
    {
      id: 'comet_radar',
      name: 'Long-Range Radar',
      icon: '📡',
      desc: '-6% comet spawn cooldown per rank',
      baseCost: 2,
      costMult: 1.48,
      maxRank: 10,
      formatEffect: r => `-${r * 6}% interval`
    },
    {
      id: 'plasma_contain',
      name: 'Plasma Containment',
      icon: '🔥',
      desc: '+1.5s Comet Frenzy duration per rank',
      baseCost: 3,
      costMult: 1.50,
      maxRank: 10,
      formatEffect: r => `+${(r * 1.5).toFixed(1)}s frenzy`
    },
    {
      id: 'spectrometry',
      name: 'Exotic Spectrometry',
      icon: '🔬',
      desc: '+12% Return to Base 💎 payout per rank',
      baseCost: 3,
      costMult: 1.52,
      maxRank: 15,
      formatEffect: r => `+${r * 12}% crystals`
    },
    {
      id: 'crystal_comets',
      name: 'Crystal Comets',
      icon: '☄️',
      desc: 'Unlocks Cyan Comets dropping Exo-Crystals (+6% chance/rank)',
      baseCost: 5,
      costMult: 1.85,
      maxRank: 5,
      formatEffect: r => r > 0 ? `${r * 6}% crystal comet` : 'Locked'
    },
    {
      id: 'jumpstart_bay',
      name: 'Jump-Start Bay',
      icon: '🚀',
      desc: 'Start each run with +2 Drills & +1 Scanner per rank',
      baseCost: 3,
      costMult: 1.60,
      maxRank: 10,
      formatEffect: r => `+${r * 2} Drills, +${r} Scan`
    },
    {
      id: 'milestone_boost',
      name: 'Milestone Overclock',
      icon: '⚙️',
      desc: '+0.1× multiplier per rig Overclock tier (×2.0 base)',
      baseCost: 4,
      costMult: 1.65,
      maxRank: 10,
      formatEffect: r => `×${(2 + r * 0.1).toFixed(1)} per tier`
    }
  ];

  const ALL_CREDIT_UPGRADES = FLEET_UPGRADES.concat(RIG_UPGRADES);

  // Achievements
  const ACHIEVEMENTS = [
    { id: 'first_click',   name: 'First Strike',     desc: 'Mine your first mineral.',            check: s => s.totalClicks >= 1 },
    { id: 'clicks_100',    name: 'Persistent Miner', desc: 'Strike 100 times.',                   check: s => s.totalClicks >= 100 },
    { id: 'clicks_1000',   name: 'Click Maniac',     desc: 'Strike 1,000 times.',                 check: s => s.totalClicks >= 1000 },
    { id: 'credits_1k',    name: 'Thousandaire',     desc: 'Earn 1,000 total credits.',           check: s => s.totalCredits >= 1000 },
    { id: 'credits_100k',  name: 'Space Baron',      desc: 'Earn 100,000 total credits.',         check: s => s.totalCredits >= 100000 },
    { id: 'credits_1m',    name: 'Galactic Mogul',   desc: 'Earn 1,000,000 total credits.',       check: s => s.totalCredits >= 1000000 },
    { id: 'depth_3',       name: 'Deep Driller',     desc: 'Reach Depth 3.',                      check: s => s.depth >= 3 },
    { id: 'depth_6',       name: 'Abyssal Breaker',  desc: 'Reach Depth 6.',                      check: s => s.depth >= 6 },
    { id: 'first_upgrade', name: 'Automation',       desc: 'Purchase your first upgrade.',        check: s => Object.values(s.upgrades).some(v => v > 0) },
    { id: 'all_upgrades',  name: 'Core Arsenal',     desc: 'Own every Sector 1 credit rig.',      check: s => ALL_CREDIT_UPGRADES.filter(u => (u.unlockSector || 1) <= 1).every(u => (s.upgrades[u.id] || 0) > 0) },
    { id: 'comet_hunter',  name: 'Comet Hunter',     desc: 'Intercept a drifting space comet.',   check: s => s.cometsCaught >= 1 },
    { id: 'first_warp',    name: 'Homeward Bound',   desc: 'Return to Base to bank Exo-Crystals.', check: s => s.prestigeCount >= 1 },
    { id: 'sector_2',      name: 'Belt Pioneer',     desc: 'Warp into Sector 2 or beyond.',        check: s => s.highestSector >= 2 }
  ];

  // ─── State ────────────────────────────────────────────
  let state = createFreshState();
  let resonance = 0; // 0..100
  let resonanceGrace = 0;
  let lastResonanceTier = 0;
  let frenzyTimeLeft = 0;
  let frenzyMaxTime = BASE_FRENZY_DURATION;
  let orbitalPulseTimer = 2.5;
  let pendingModalAction = null;

  function createFreshState() {
    const upgrades = {};
    ALL_CREDIT_UPGRADES.forEach(u => { upgrades[u.id] = 0; });
    const exoUpgrades = {};
    EXO_UPGRADES.forEach(u => { exoUpgrades[u.id] = 0; });
    return {
      credits: 0,
      sectorCredits: 0,
      runCredits: 0,
      totalCredits: 0,
      totalClicks: 0,
      depth: 1,
      sector: 1,
      highestSector: 1,
      upgrades: upgrades,
      exoUpgrades: exoUpgrades,
      achievements: [],
      prestigeCrystals: 0,
      prestigeCount: 0,
      cometsCaught: 0,
      buyMode: '1',
      activeTab: 'fleet',
      lastSavedAt: Date.now()
    };
  }

  function sanitizeNonNeg(val, fallback) {
    const num = Number(val);
    return Number.isFinite(num) && num >= 0 ? num : fallback;
  }

  // ─── DOM refs ─────────────────────────────────────────
  const $container       = document.getElementById('game-container');
  const $creditsItem     = document.getElementById('hud-credits-item');
  const $credits         = document.getElementById('hud-credits');
  const $depth           = document.getElementById('hud-depth');
  const $depthName       = document.getElementById('hud-depth-name');
  const $cps             = document.getElementById('hud-cps');
  const $crystalsItem    = document.getElementById('hud-crystals-item');
  const $crystals        = document.getElementById('hud-crystals');
  const $crystalsBonus   = document.getElementById('hud-crystals-bonus');
  const $frenzyBanner    = document.getElementById('frenzy-banner');
  const $frenzyTimer     = document.getElementById('frenzy-timer');
  const $frenzyBar       = document.getElementById('frenzy-bar');
  const $asteroid        = document.getElementById('asteroid');
  const $body            = document.getElementById('asteroid-body');
  const $glow            = document.getElementById('asteroid-glow');
  const $zone            = document.getElementById('asteroid-zone');
  const $resonanceWrap   = document.getElementById('resonance-wrap');
  const $resonanceTier   = document.getElementById('resonance-tier');
  const $resonanceMult   = document.getElementById('resonance-mult');
  const $resonanceFill   = document.getElementById('resonance-fill');
  const $depthProgText   = document.getElementById('depth-progress-text');
  const $depthProgFill   = document.getElementById('depth-progress-fill');
  const $prestigePanel   = document.getElementById('prestige-panel');
  const $prestigeSector  = document.getElementById('prestige-sector');
  const $prestigeSummary = document.getElementById('prestige-summary');
  const $prestigeGain    = document.getElementById('prestige-gain');
  const $btnPrestige     = document.getElementById('btn-prestige');
  const $btnAdvanceSector= document.getElementById('btn-advance-sector');
  const $tabFleet        = document.getElementById('tab-fleet');
  const $tabRig          = document.getElementById('tab-rig');
  const $tabExolab       = document.getElementById('tab-exolab');
  const $tabExolabBadge  = document.getElementById('tab-exolab-badge');
  const $buyMode         = document.getElementById('buy-mode');
  const $btnBuy1         = document.getElementById('btn-buy-1');
  const $btnBuy10        = document.getElementById('btn-buy-10');
  const $btnBuyMax       = document.getElementById('btn-buy-max');
  const $opsSubtitle     = document.getElementById('ops-subtitle');
  const $list            = document.getElementById('upgrades-list');
  const $toasts          = document.getElementById('toast-area');
  const $starCanvas      = document.getElementById('starfield-canvas');
  const $btnMute         = document.getElementById('btn-mute');
  const $btnReset        = document.getElementById('btn-reset');
  const $confirmModal    = document.getElementById('confirm-modal');
  const $confirmBackdrop = document.getElementById('confirm-backdrop');
  const $confirmTitle    = document.getElementById('confirm-title');
  const $confirmDesc     = document.getElementById('confirm-desc');
  const $btnCancel       = document.getElementById('btn-confirm-cancel');
  const $btnOk           = document.getElementById('btn-confirm-ok');

  // ─── Starfield & Comets (HiDPI) ───────────────────────
  const starCtx = $starCanvas.getContext('2d');
  let viewW = window.innerWidth;
  let viewH = window.innerHeight;
  let dpr = 1;
  let stars = [];
  let comets = [];
  let canvasSparks = [];
  let nextCometTimer = randomRange(18, 26);
  let lastCometType = 'plasma';

  function randomRange(min, max) {
    return min + Math.random() * (max - min);
  }

  function resizeStarCanvas() {
    viewW = window.innerWidth;
    viewH = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    $starCanvas.width = Math.floor(viewW * dpr);
    $starCanvas.height = Math.floor(viewH * dpr);
    starCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function initStarfield() {
    resizeStarCanvas();
    stars = [];
    const count = Math.max(45, Math.min(240, Math.floor((viewW * viewH) / 3600)));
    for (let i = 0; i < count; i++) {
      stars.push({
        x: Math.random() * viewW,
        y: Math.random() * viewH,
        r: Math.random() * 1.5 + 0.35,
        speed: Math.random() * 16 + 4,
        alpha: Math.random() * 0.6 + 0.2,
        twinkleSpeed: Math.random() * 2.2 + 0.8,
        twinklePhase: Math.random() * Math.PI * 2
      });
    }
  }

  function getCometCooldownRange() {
    const radarMult = Math.max(0.4, 1 - getExoRank('comet_radar') * 0.06);
    return [35 * radarMult, 55 * radarMult];
  }

  function spawnComet() {
    const fromLeft = Math.random() < 0.5;
    const crystalChance = getExoRank('crystal_comets') * 0.06;
    let type;
    if (crystalChance > 0 && Math.random() < crystalChance) {
      type = 'crystal';
    } else {
      type = lastCometType === 'gold' ? 'plasma' : 'gold';
      lastCometType = type;
    }

    const startY = randomRange(viewH * 0.12, viewH * 0.52);
    const endY = Math.max(48, Math.min(viewH * 0.62, startY + randomRange(-110, 110)));
    const startX = fromLeft ? -36 : viewW + 36;
    const endX = fromLeft ? viewW + 48 : -48;
    const travelTime = randomRange(8.5, 12.0);

    comets.push({
      x: startX,
      y: startY,
      vx: (endX - startX) / travelTime,
      vy: (endY - startY) / travelTime,
      radius: 13,
      type: type,
      age: 0,
      tail: []
    });

    if (window.AMAudio) window.AMAudio.playCometAlert();
  }

  function spawnCanvasBurst(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = randomRange(50, 220);
      canvasSparks.push({
        x: x,
        y: y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        r: randomRange(1.8, 4.2),
        life: randomRange(0.45, 0.85),
        maxLife: 0.85,
        color: color
      });
    }
  }

  function stepAndDrawStarfield(dt, elapsedSec) {
    starCtx.clearRect(0, 0, viewW, viewH);

    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      const twinkle = 0.4 + 0.6 * Math.abs(Math.sin(elapsedSec * s.twinkleSpeed + s.twinklePhase));
      starCtx.beginPath();
      starCtx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      starCtx.fillStyle = `rgba(200, 215, 255, ${(s.alpha * twinkle).toFixed(3)})`;
      starCtx.fill();

      s.y += s.speed * dt;
      if (s.y > viewH + 3) {
        s.y = -3;
        s.x = Math.random() * viewW;
      }
    }

    if (comets.length === 0) {
      nextCometTimer -= dt;
      if (nextCometTimer <= 0) {
        spawnComet();
        const range = getCometCooldownRange();
        nextCometTimer = randomRange(range[0], range[1]);
      }
    }

    for (let i = comets.length - 1; i >= 0; i--) {
      const c = comets[i];
      c.age += dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;

      c.tail.push({ x: c.x, y: c.y });
      if (c.tail.length > 26) c.tail.shift();

      let coreColor = '#facc15';
      let trailRgb = '250, 204, 21';
      let haloRgb = '245, 158, 11';
      if (c.type === 'plasma') {
        coreColor = '#f472b6';
        trailRgb = '244, 114, 182';
        haloRgb = '168, 85, 247';
      } else if (c.type === 'crystal') {
        coreColor = '#38bdf8';
        trailRgb = '56, 189, 248';
        haloRgb = '6, 214, 160';
      }

      for (let j = 0; j < c.tail.length - 1; j++) {
        const ptA = c.tail[j];
        const ptB = c.tail[j + 1];
        const frac = (j + 1) / c.tail.length;
        starCtx.beginPath();
        starCtx.moveTo(ptA.x, ptA.y);
        starCtx.lineTo(ptB.x, ptB.y);
        starCtx.strokeStyle = `rgba(${trailRgb}, ${(frac * 0.48).toFixed(3)})`;
        starCtx.lineWidth = frac * 11;
        starCtx.lineCap = 'round';
        starCtx.stroke();
      }

      const haloGrad = starCtx.createRadialGradient(c.x, c.y, 1, c.x, c.y, 32);
      haloGrad.addColorStop(0, `rgba(${trailRgb}, 0.72)`);
      haloGrad.addColorStop(0.45, `rgba(${haloRgb}, 0.25)`);
      haloGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      starCtx.fillStyle = haloGrad;
      starCtx.beginPath();
      starCtx.arc(c.x, c.y, 32, 0, Math.PI * 2);
      starCtx.fill();

      const pulseR = 20 + Math.sin(c.age * 5) * 3;
      starCtx.save();
      starCtx.beginPath();
      starCtx.arc(c.x, c.y, pulseR, 0, Math.PI * 2);
      starCtx.strokeStyle = `rgba(${trailRgb}, 0.62)`;
      starCtx.lineWidth = 1.4;
      starCtx.setLineDash([4, 4]);
      starCtx.stroke();
      starCtx.restore();

      starCtx.beginPath();
      starCtx.arc(c.x, c.y, 7.5, 0, Math.PI * 2);
      starCtx.fillStyle = coreColor;
      starCtx.fill();

      starCtx.beginPath();
      starCtx.arc(c.x - 1.5, c.y - 1.5, 3.2, 0, Math.PI * 2);
      starCtx.fillStyle = '#ffffff';
      starCtx.fill();

      if (c.x < -70 || c.x > viewW + 70 || c.y < -70 || c.y > viewH + 70) {
        comets.splice(i, 1);
      }
    }

    for (let i = canvasSparks.length - 1; i >= 0; i--) {
      const sp = canvasSparks[i];
      sp.life -= dt;
      if (sp.life <= 0) {
        canvasSparks.splice(i, 1);
        continue;
      }
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.vx *= 0.96;
      sp.vy *= 0.96;
      const alpha = Math.max(0, sp.life / sp.maxLife);
      starCtx.beginPath();
      starCtx.arc(sp.x, sp.y, sp.r * alpha, 0, Math.PI * 2);
      starCtx.fillStyle = sp.color;
      starCtx.globalAlpha = alpha;
      starCtx.fill();
      starCtx.globalAlpha = 1;
    }
  }

  window.addEventListener('resize', () => {
    resizeStarCanvas();
  });

  // ─── Formatting ───────────────────────────────────────
  function formatNum(n) {
    if (!Number.isFinite(n) || n < 0) return '0';
    if (n >= 1e15) return (n / 1e15).toFixed(2).replace(/\.00$/, '') + 'Q';
    if (n >= 1e12) return (n / 1e12).toFixed(2).replace(/\.00$/, '') + 'T';
    if (n >= 1e9)  return (n / 1e9).toFixed(2).replace(/\.00$/, '') + 'B';
    if (n >= 1e6)  return (n / 1e6).toFixed(2).replace(/\.00$/, '') + 'M';
    if (n >= 1e3)  return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
    if (n > 0 && n < 10 && Math.abs(n - Math.round(n)) > 0.05) {
      return n.toFixed(1);
    }
    return Math.floor(n).toString();
  }

  function formatDuration(sec) {
    const s = Math.max(0, Math.floor(sec));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const remS = s % 60;
    if (h > 0) return `${h}h ${m}m`;
    if (m > 0) return `${m}m ${remS}s`;
    return `${remS}s`;
  }

  function getSectorName(sectorNum) {
    const s = Math.max(1, Math.floor(sectorNum));
    if (s <= SECTOR_NAMES.length) return SECTOR_NAMES[s - 1];
    const idx = (s - SECTOR_NAMES.length - 1) % DEEP_SECTOR_NAMES.length;
    const cycle = Math.floor((s - SECTOR_NAMES.length - 1) / DEEP_SECTOR_NAMES.length) + 1;
    return cycle > 1 ? `${DEEP_SECTOR_NAMES[idx]} ${cycle}` : DEEP_SECTOR_NAMES[idx];
  }

  function getSectorOreMultiplier(sectorNum) {
    return Math.pow(1.35, Math.max(0, sectorNum - 1));
  }

  function getSectorRichness(sectorNum) {
    return 1 + Math.max(0, sectorNum - 1) * 0.60;
  }

  function getDepthThresholds(sectorNum) {
    const scale = Math.pow(6, Math.max(0, sectorNum - 1));
    return BASE_DEPTH_THRESHOLDS.map(t => Math.floor(t * scale));
  }

  // ─── Exo-Lab & Economy Calculations ───────────────────
  function getExoRank(id) {
    return (state.exoUpgrades && state.exoUpgrades[id]) || 0;
  }

  function getGlobalCreditMultiplier() {
    const unspentMult = 1 + state.prestigeCrystals * UNSPENT_CRYSTAL_BONUS;
    const exoYieldMult = 1 + getExoRank('crystal_yield') * 0.08;
    const sectorMult = getSectorOreMultiplier(state.sector);
    return unspentMult * exoYieldMult * sectorMult;
  }

  function getFleetCostGrowthFactor() {
    return Math.max(0.8, 1 - getExoRank('alloy_eff') * 0.02);
  }

  function getEffectiveCostMult(upDef, isFleet) {
    if (!isFleet) return upDef.costMult;
    return 1 + (upDef.costMult - 1) * getFleetCostGrowthFactor();
  }

  function getResonanceTierIndex() {
    for (let i = RESONANCE_TIERS.length - 1; i >= 0; i--) {
      if (resonance >= RESONANCE_TIERS[i].min) return i;
    }
    return 0;
  }

  function getResonanceMultiplier() {
    const tierIdx = getResonanceTierIndex();
    if (tierIdx === 3) {
      return 3.0 + getExoRank('overdrive_coils') * 0.25;
    }
    return RESONANCE_TIERS[tierIdx].mult;
  }

  function getFrenzyMultiplier() {
    return frenzyTimeLeft > 0 ? FRENZY_MULT : 1;
  }

  function getMilestoneBase() {
    return 2.0 + getExoRank('milestone_boost') * 0.1;
  }

  function getMilestoneCount(owned) {
    let count = 0;
    for (let i = 0; i < RIG_MILESTONES.length; i++) {
      if (owned >= RIG_MILESTONES[i]) count++;
      else break;
    }
    return count;
  }

  function getMilestoneMultiplier(owned) {
    const tiers = getMilestoneCount(owned);
    return tiers > 0 ? Math.pow(getMilestoneBase(), tiers) : 1;
  }

  function getNextMilestone(owned) {
    let prev = 0;
    for (let i = 0; i < RIG_MILESTONES.length; i++) {
      const m = RIG_MILESTONES[i];
      if (owned < m) return { prev: prev, next: m };
      prev = m;
    }
    return { prev: prev, next: null };
  }

  function computeTotalFleetMilestones(upgradesMap) {
    const u = upgradesMap || state.upgrades;
    let total = 0;
    FLEET_UPGRADES.forEach(def => {
      total += getMilestoneCount(u[def.id] || 0);
    });
    return total;
  }

  function computePassiveCPS(upgradesMap) {
    const u = upgradesMap || state.upgrades;
    const drills = u.drill || 0;
    const excavators = u.excavator || 0;
    const refineries = u.refinery || 0;
    const probes = u.deepcore || 0;
    const quantums = u.quantum || 0;
    const singularities = u.singularity || 0;
    const stabilizers = u.stabilizer || 0;

    const drillGlobalMult = 1 + drills * 0.004;
    const quantumGlobalMult = 1 + quantums * 0.03;
    const singularityGlobalMult = 1 + singularities * 0.05;
    const stabilizerGlobalMult = 1 + stabilizers * 0.025 * state.depth;

    const probeBoost = 1 + probes * 0.05;
    const excavatorBoost = 1 + excavators * 0.03;
    const refineryBoost = 1 + refineries * 0.025;
    const dysonMilestoneBoost = 1 + computeTotalFleetMilestones(u) * 0.08;

    let rawCPS = 0;
    FLEET_UPGRADES.forEach(def => {
      const owned = u[def.id] || 0;
      if (owned <= 0) return;

      let rigSynergy = 1;
      if (def.id === 'drill' || def.id === 'excavator') {
        rigSynergy = probeBoost;
      } else if (def.id === 'refinery') {
        rigSynergy = excavatorBoost * probeBoost;
      } else if (def.id === 'deepcore' || def.id === 'quantum') {
        rigSynergy = refineryBoost;
      } else if (def.id === 'dyson') {
        rigSynergy = dysonMilestoneBoost;
      }

      rawCPS += owned * def.cps * getMilestoneMultiplier(owned) * rigSynergy;
    });

    return rawCPS * drillGlobalMult * quantumGlobalMult * singularityGlobalMult * stabilizerGlobalMult * getGlobalCreditMultiplier();
  }

  function computeBaseTap(upgradesMap) {
    const u = upgradesMap || state.upgrades;
    const scanners = u.scanner || 0;
    const quantums = u.quantum || 0;
    const singularities = u.singularity || 0;
    const globalTapBoost = (1 + quantums * 0.03) * (1 + singularities * 0.05) * getGlobalCreditMultiplier();

    const directTap = (1 + scanners * getMilestoneMultiplier(scanners)) * globalTapBoost;
    const cpsTap = computePassiveCPS(u) * (scanners * 0.008);
    return directTap + cpsTap;
  }

  function getClickValue() {
    return computeBaseTap(state.upgrades) * getResonanceMultiplier() * getFrenzyMultiplier();
  }

  function getCPS() {
    return computePassiveCPS(state.upgrades) * getFrenzyMultiplier();
  }

  function getUnitCost(upDef, index, isFleet) {
    const mult = getEffectiveCostMult(upDef, isFleet);
    return Math.floor(upDef.baseCost * Math.pow(mult, index));
  }

  function getBulkCost(upDef, count, isFleet) {
    const start = state.upgrades[upDef.id] || 0;
    let total = 0;
    for (let i = 0; i < count; i++) {
      total += getUnitCost(upDef, start + i, isFleet);
    }
    return total;
  }

  function getMaxAffordable(upDef, isFleet) {
    const owned = state.upgrades[upDef.id] || 0;
    const maxCap = upDef.maxLevel ? Math.max(0, upDef.maxLevel - owned) : 1000;
    let total = 0;
    let count = 0;
    while (count < maxCap) {
      const next = getUnitCost(upDef, owned + count, isFleet);
      if (total + next > state.credits) break;
      total += next;
      count++;
    }
    return { count: count, cost: total };
  }

  function getPurchasePlan(upDef, isFleet) {
    const owned = state.upgrades[upDef.id] || 0;
    if (upDef.maxLevel && owned >= upDef.maxLevel) {
      return { qty: 0, cost: 0, canBuy: false, showQtyBadge: false, isMaxed: true };
    }

    const mode = state.buyMode || '1';
    if (mode === 'max') {
      const maxInfo = getMaxAffordable(upDef, isFleet);
      if (maxInfo.count >= 1) {
        return { qty: maxInfo.count, cost: maxInfo.cost, canBuy: true, showQtyBadge: true, isMaxed: false };
      }
      return { qty: 1, cost: getBulkCost(upDef, 1, isFleet), canBuy: false, showQtyBadge: false, isMaxed: false };
    }

    const targetQty = mode === '10' ? 10 : 1;
    const qty = upDef.maxLevel ? Math.min(targetQty, upDef.maxLevel - owned) : targetQty;
    const cost = getBulkCost(upDef, qty, isFleet);
    return { qty: qty, cost: cost, canBuy: state.credits >= cost, showQtyBadge: qty > 1, isMaxed: false };
  }

  function getExoUpgradeCost(exoDef, rank) {
    return Math.floor(exoDef.baseCost * Math.pow(exoDef.costMult, rank));
  }

  function countAffordableExo() {
    let count = 0;
    EXO_UPGRADES.forEach(def => {
      const rank = getExoRank(def.id);
      if (rank >= def.maxRank) return;
      if (state.prestigeCrystals >= getExoUpgradeCost(def, rank)) count++;
    });
    return count;
  }

  function getCrystalMultiplier() {
    const sectorRichness = getSectorRichness(state.sector);
    const spectroMult = 1 + getExoRank('spectrometry') * 0.12;
    const singularityMult = 1 + (state.upgrades.singularity || 0) * 0.08;
    return sectorRichness * spectroMult * singularityMult;
  }

  function getPendingCrystals() {
    if (state.runCredits < WARP_THRESHOLD) return 0;
    const base = Math.cbrt(state.runCredits / WARP_THRESHOLD);
    return Math.max(1, Math.floor(base * getCrystalMultiplier()));
  }

  function getNextCrystalThreshold(currentPending) {
    const mult = getCrystalMultiplier();
    const neededBase = (currentPending + 1) / mult;
    return Math.ceil(WARP_THRESHOLD * Math.pow(neededBase, 3));
  }

  function updateDepth(silent) {
    const thresholds = getDepthThresholds(state.sector);
    let d = 1;
    for (let i = thresholds.length - 1; i >= 0; i--) {
      if (state.sectorCredits >= thresholds[i]) {
        d = i + 1;
        break;
      }
    }
    if (d !== state.depth) {
      const increased = d > state.depth;
      state.depth = d;
      updateAsteroidVisual();
      if (increased && !silent) {
        const tierInfo = DEPTH_PALETTES[Math.min(d, DEPTH_PALETTES.length) - 1];
        showToast(`⛏️ Depth ${d} Reached — ${tierInfo.name}!`);
        if (window.AMAudio) window.AMAudio.playDepthUp(d);
      }
    }
  }

  // ─── Visuals ──────────────────────────────────────────
  function updateAsteroidVisual() {
    const tierNum = Math.min(state.depth, 6);
    for (let i = 1; i <= 6; i++) {
      $asteroid.classList.toggle(`asteroid--tier-${i}`, i === tierNum);
    }

    const tierInfo = DEPTH_PALETTES[Math.min(state.depth, DEPTH_PALETTES.length) - 1];
    $glow.style.background = `radial-gradient(circle, ${tierInfo.colors[0]}3a, transparent 70%)`;
  }

  function renderResonance() {
    const tierIdx = getResonanceTierIndex();
    const tier = RESONANCE_TIERS[tierIdx];
    const activeMult = getResonanceMultiplier();

    $resonanceFill.style.width = `${resonance.toFixed(1)}%`;
    $resonanceTier.textContent = tier.label;
    $resonanceMult.textContent = `×${activeMult.toFixed(activeMult % 1 === 0 ? 1 : 2)}`;

    $resonanceWrap.classList.remove('resonance--surge', 'resonance--hyper', 'resonance--overdrive');
    if (tier.cls) $resonanceWrap.classList.add(tier.cls);

    $asteroid.classList.toggle('asteroid--overdrive', tierIdx === 3);
    $body.style.setProperty('--heat', (resonance / 100).toFixed(3));
  }

  function renderDepthProgress() {
    const thresholds = getDepthThresholds(state.sector);
    const curIdx = Math.min(state.depth - 1, DEPTH_PALETTES.length - 1);
    const curTier = DEPTH_PALETTES[curIdx];
    const nextTier = DEPTH_PALETTES[curIdx + 1];
    const nextThreshold = thresholds[curIdx + 1];

    if (!nextTier || nextThreshold === undefined) {
      $depthProgText.textContent = `Core Breached — Sector ${state.sector + 1} Ready`;
      $depthProgFill.style.width = '100%';
      return;
    }

    const span = nextThreshold - thresholds[curIdx];
    const progress = span > 0 ? Math.max(0, Math.min(1, (state.sectorCredits - thresholds[curIdx]) / span)) : 0;
    const remaining = Math.max(0, nextThreshold - state.sectorCredits);
    $depthProgText.textContent = `Next: ${nextTier.name} — ${formatNum(remaining)} 🪙`;
    $depthProgFill.style.width = `${(progress * 100).toFixed(1)}%`;
  }

  function renderFrenzyBanner() {
    if (frenzyTimeLeft <= 0) {
      $frenzyBanner.hidden = true;
      return;
    }
    $frenzyBanner.hidden = false;
    $frenzyTimer.textContent = `${frenzyTimeLeft.toFixed(1)}s`;
    const denom = Math.max(1, frenzyMaxTime);
    $frenzyBar.style.width = `${Math.max(0, Math.min(100, (frenzyTimeLeft / denom) * 100)).toFixed(1)}%`;
  }

  function renderPrestigePanel() {
    const visible = state.runCredits >= 5000 || state.prestigeCount > 0 || state.sector > 1 || state.prestigeCrystals > 0;
    $prestigePanel.hidden = !visible;
    if (!visible) return;

    const sectorName = getSectorName(state.sector);
    const oreMult = getSectorOreMultiplier(state.sector);
    const richness = getSectorRichness(state.sector);
    const unspentPct = Math.round(state.prestigeCrystals * UNSPENT_CRYSTAL_BONUS * 100);
    const pending = getPendingCrystals();

    if (state.sector === 1) {
      $prestigeSector.textContent = `Sector 1 · ${sectorName}`;
    } else {
      $prestigeSector.textContent = `Sector ${state.sector} · ${sectorName} · ×${oreMult.toFixed(2)} Ore · ${richness.toFixed(1)}× 💎`;
    }

    $prestigeSummary.textContent = `Unspent: ${formatNum(state.prestigeCrystals)} 💎 (+${unspentPct}% passive) · Spend in Exo-Lab`;

    if (pending > 0) {
      const nextAt = getNextCrystalThreshold(pending);
      $prestigeGain.textContent = `Return to Base for +${pending} 💎 (next at ${formatNum(nextAt)} 🪙)`;
      $btnPrestige.disabled = false;
      $btnPrestige.textContent = `Return to Base (+${pending} 💎)`;
    } else {
      const need = Math.max(0, WARP_THRESHOLD - state.runCredits);
      $prestigeGain.textContent = `Mine ${formatNum(need)} more 🪙 this expedition to earn +1 💎`;
      $btnPrestige.disabled = true;
      $btnPrestige.textContent = 'Return to Base (+0 💎)';
    }

    const canAdvance = state.depth >= 6;
    $btnAdvanceSector.disabled = !canAdvance;
    $btnAdvanceSector.textContent = canAdvance
      ? `Warp → Sector ${state.sector + 1}`
      : `Unlock Sector ${state.sector + 1} (Depth 6)`;
  }

  // ─── Mining Strike & Particles ────────────────────────
  function getTapClientPoint(e) {
    if (e && typeof e.clientX === 'number' && (e.clientX !== 0 || e.clientY !== 0)) {
      return { clientX: e.clientX, clientY: e.clientY };
    }
    const r = $asteroid.getBoundingClientRect();
    return { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
  }

  function performMineStrike(clientX, clientY) {
    const heatPerTap = 9.5 + (state.upgrades.focuser || 0) * 0.8;
    resonance = Math.min(100, resonance + heatPerTap);
    resonanceGrace = 0.45;
    const newTier = getResonanceTierIndex();
    if (newTier > lastResonanceTier && window.AMAudio) {
      window.AMAudio.playResonanceUp(newTier);
    }
    lastResonanceTier = newTier;

    const val = getClickValue();
    state.credits += val;
    state.sectorCredits += val;
    state.runCredits += val;
    state.totalCredits += val;
    state.totalClicks++;

    if (window.AMAudio) {
      window.AMAudio.playMineHit(resonance / 100, state.depth);
    }

    $asteroid.classList.remove('asteroid--shake');
    void $asteroid.offsetWidth;
    $asteroid.classList.add('asteroid--shake');

    spawnParticles(clientX, clientY);
    spawnDirectionalOrbs(clientX, clientY);
    spawnFloatText(clientX, clientY, val);

    $credits.classList.add('hud__value--flash');
    setTimeout(() => $credits.classList.remove('hud__value--flash'), 140);

    updateDepth(false);
    checkAchievements();
    renderResonance();
    renderHUD();
    renderUpgrades();
  }

  function onAsteroidPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    const pt = getTapClientPoint(e);
    performMineStrike(pt.clientX, pt.clientY);
  }

  function spawnParticles(clientX, clientY) {
    const tierInfo = DEPTH_PALETTES[Math.min(state.depth, DEPTH_PALETTES.length) - 1];
    const colors = tierInfo.colors;
    const rect = $zone.getBoundingClientRect();
    const cx = clientX - rect.left;
    const cy = clientY - rect.top;

    const count = 6 + Math.floor(Math.random() * 4);
    for (let i = 0; i < count; i++) {
      const p = document.createElement('div');
      p.className = 'mineral-particle';
      const angle = Math.random() * Math.PI * 2;
      const dist = 42 + Math.random() * 64;
      p.style.setProperty('--dx', (Math.cos(angle) * dist).toFixed(1) + 'px');
      p.style.setProperty('--dy', (Math.sin(angle) * dist).toFixed(1) + 'px');
      p.style.left = cx + 'px';
      p.style.top = cy + 'px';
      const col = colors[Math.floor(Math.random() * colors.length)];
      p.style.background = col;
      p.style.boxShadow = `0 0 6px ${col}`;
      const size = (3 + Math.random() * 4.5).toFixed(1) + 'px';
      p.style.width = size;
      p.style.height = size;
      $zone.appendChild(p);
      setTimeout(() => p.remove(), 700);
    }
  }

  function spawnDirectionalOrbs(clientX, clientY) {
    const tierInfo = DEPTH_PALETTES[Math.min(state.depth, DEPTH_PALETTES.length) - 1];
    const zoneRect = $zone.getBoundingClientRect();
    const hudRect = $creditsItem.getBoundingClientRect();

    const cx = clientX - zoneRect.left;
    const cy = clientY - zoneRect.top;
    const targetX = (hudRect.left + hudRect.width / 2) - clientX;
    const targetY = (hudRect.top + hudRect.height / 2) - clientY;

    const orbCount = 2 + (Math.random() < 0.5 ? 1 : 0);
    for (let i = 0; i < orbCount; i++) {
      const orb = document.createElement('div');
      orb.className = 'mineral-orb';
      const spreadX = (Math.random() - 0.5) * 90;
      const spreadY = -20 - Math.random() * 40;
      orb.style.setProperty('--mx', spreadX.toFixed(1) + 'px');
      orb.style.setProperty('--my', spreadY.toFixed(1) + 'px');
      orb.style.setProperty('--tx', (targetX + (Math.random() - 0.5) * 18).toFixed(1) + 'px');
      orb.style.setProperty('--ty', (targetY + (Math.random() - 0.5) * 10).toFixed(1) + 'px');
      orb.style.left = cx + 'px';
      orb.style.top = cy + 'px';
      const col = tierInfo.colors[i % tierInfo.colors.length];
      orb.style.background = col;
      orb.style.boxShadow = `0 0 8px ${col}`;
      $zone.appendChild(orb);
      setTimeout(() => orb.remove(), 600);
    }
  }

  function spawnFloatText(clientX, clientY, val) {
    const rect = $zone.getBoundingClientRect();
    const cx = clientX - rect.left;
    const cy = clientY - rect.top;
    const tierInfo = DEPTH_PALETTES[Math.min(state.depth, DEPTH_PALETTES.length) - 1];

    const el = document.createElement('div');
    el.className = 'float-text' + (frenzyTimeLeft > 0 ? ' float-text--frenzy' : '');
    el.textContent = '+' + formatNum(val);
    el.style.left = cx + 'px';
    el.style.top = (cy - 12) + 'px';
    el.style.setProperty('--float-glow', frenzyTimeLeft > 0 ? '#facc15' : tierInfo.colors[0]);
    $zone.appendChild(el);
    setTimeout(() => el.remove(), 800);
  }

  function triggerOrbitalLaserPulse() {
    const owned = state.upgrades.orbital || 0;
    if (owned <= 0) return;

    const heatGain = 2.5 + Math.min(owned, 20) * 0.5;
    resonance = Math.min(100, resonance + heatGain);
    resonanceGrace = Math.max(resonanceGrace, 0.25);
    const newTier = getResonanceTierIndex();
    if (newTier > lastResonanceTier && window.AMAudio) {
      window.AMAudio.playResonanceUp(newTier);
    }
    lastResonanceTier = newTier;

    const r = $asteroid.getBoundingClientRect();
    const cx = r.left + r.width * (0.35 + Math.random() * 0.3);
    const cy = r.top + r.height * (0.35 + Math.random() * 0.3);
    spawnParticles(cx, cy);
  }

  // ─── Comet Interception ───────────────────────────────
  function findCometAt(x, y) {
    for (let i = comets.length - 1; i >= 0; i--) {
      const c = comets[i];
      const dx = x - c.x;
      const dy = y - c.y;
      const hitR = c.radius + 26;
      if (dx * dx + dy * dy <= hitR * hitR) {
        return i;
      }
    }
    return -1;
  }

  function catchComet(index) {
    const c = comets[index];
    comets.splice(index, 1);
    document.body.classList.remove('comet-hover');

    state.cometsCaught++;
    if (window.AMAudio) window.AMAudio.playCometCatch(c.type);

    const beaconBonus = 1 + (state.upgrades.beacon || 0) * 0.1;

    if (c.type === 'crystal') {
      const crystalDrop = 1 + Math.floor(state.sector / 2);
      state.prestigeCrystals += crystalDrop;
      spawnCanvasBurst(c.x, c.y, '#38bdf8', 30);
      showToast(`💎 Crystal Comet! +${crystalDrop} Exo-Crystal${crystalDrop === 1 ? '' : 's'}`, 'prestige');
    } else if (c.type === 'gold') {
      const burst = Math.max(
        25,
        Math.floor((computePassiveCPS(state.upgrades) * 25 + computeBaseTap(state.upgrades) * 20) * beaconBonus)
      );
      state.credits += burst;
      state.sectorCredits += burst;
      state.runCredits += burst;
      state.totalCredits += burst;
      spawnCanvasBurst(c.x, c.y, '#facc15', 26);
      showToast(`☄️ Mineral Comet! +${formatNum(burst)} 🪙`, 'comet');
      updateDepth(false);
    } else {
      const dur = BASE_FRENZY_DURATION + (state.upgrades.beacon || 0) * 0.5 + getExoRank('plasma_contain') * 1.5;
      frenzyMaxTime = dur;
      frenzyTimeLeft = dur;
      spawnCanvasBurst(c.x, c.y, '#f472b6', 28);
      showToast(`☄️ Plasma Comet! ×5 Mining Frenzy for ${dur.toFixed(1)}s!`, 'comet');
      renderFrenzyBanner();
    }

    checkAchievements();
    renderHUD();
    renderUpgrades();
  }

  window.addEventListener('pointerdown', e => {
    if (!$confirmModal.hidden) return;
    if (e.target && e.target.closest && e.target.closest('button, a, .modal')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const idx = findCometAt(e.clientX, e.clientY);
    if (idx !== -1) {
      e.preventDefault();
      e.stopPropagation();
      catchComet(idx);
    }
  }, { capture: true });

  window.addEventListener('pointermove', e => {
    if (comets.length === 0 || !$confirmModal.hidden) {
      document.body.classList.remove('comet-hover');
      return;
    }
    const over = findCometAt(e.clientX, e.clientY) !== -1;
    document.body.classList.toggle('comet-hover', over);
  }, { passive: true });

  // ─── Upgrade Handling ─────────────────────────────────
  function buyCreditUpgrade(upDef, isFleet) {
    if (isFleet && state.sector < (upDef.unlockSector || 1)) return false;

    const plan = getPurchasePlan(upDef, isFleet);
    if (!plan.canBuy || plan.qty <= 0) return false;

    const prevOwned = state.upgrades[upDef.id] || 0;
    const supportsMilestones = isFleet || upDef.hasMilestones;
    const prevMult = supportsMilestones ? getMilestoneMultiplier(prevOwned) : 1;
    const nextOwned = prevOwned + plan.qty;
    const nextMult = supportsMilestones ? getMilestoneMultiplier(nextOwned) : 1;

    state.credits -= plan.cost;
    state.upgrades[upDef.id] = nextOwned;

    if (supportsMilestones && nextMult > prevMult) {
      showToast(`⚡ ${upDef.name} Overclock! ×${formatNum(nextMult)} output at ${nextOwned} owned`, 'prestige');
      if (window.AMAudio) window.AMAudio.playResonanceUp(2);
    } else if (window.AMAudio) {
      window.AMAudio.playUpgradeBuy();
    }

    checkAchievements();
    renderHUD();
    renderUpgrades();
    return true;
  }

  function buyExoUpgrade(exoDef) {
    const rank = getExoRank(exoDef.id);
    if (rank >= exoDef.maxRank) return false;

    const cost = getExoUpgradeCost(exoDef, rank);
    if (state.prestigeCrystals < cost) return false;

    state.prestigeCrystals -= cost;
    state.exoUpgrades[exoDef.id] = rank + 1;

    if (window.AMAudio) window.AMAudio.playResonanceUp(1);
    renderHUD();
    renderUpgrades();
    save();
    return true;
  }

  function setBuyMode(mode) {
    if (!BUY_MODES.includes(mode) || state.buyMode === mode) return;
    state.buyMode = mode;
    if (window.AMAudio) window.AMAudio.playUiClick();
    syncBuyModeUI();
    renderUpgrades();
  }

  function cycleBuyMode() {
    const idx = BUY_MODES.indexOf(state.buyMode || '1');
    setBuyMode(BUY_MODES[(idx + 1) % BUY_MODES.length]);
  }

  function syncBuyModeUI() {
    const mode = state.buyMode || '1';
    const map = { '1': $btnBuy1, '10': $btnBuy10, 'max': $btnBuyMax };
    BUY_MODES.forEach(m => {
      const btn = map[m];
      if (!btn) return;
      const active = mode === m;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    $buyMode.hidden = state.activeTab === 'exolab';
  }

  function setActiveTab(tab) {
    if (!OPS_TABS.includes(tab) || state.activeTab === tab) return;
    state.activeTab = tab;
    if (window.AMAudio) window.AMAudio.playUiClick();
    syncTabUI();
    renderUpgrades();
  }

  function syncTabUI() {
    const tab = OPS_TABS.includes(state.activeTab) ? state.activeTab : 'fleet';
    const tabMap = { fleet: $tabFleet, rig: $tabRig, exolab: $tabExolab };
    OPS_TABS.forEach(t => {
      const btn = tabMap[t];
      if (!btn) return;
      const active = tab === t;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });

    if (tab === 'fleet') {
      $opsSubtitle.textContent = 'Automated fleet · mines 24/7 with cross-rig synergies';
    } else if (tab === 'rig') {
      $opsSubtitle.textContent = 'Active laser, resonance & run utility upgrades';
    } else {
      const unspentPct = Math.round(state.prestigeCrystals * UNSPENT_CRYSTAL_BONUS * 100);
      $opsSubtitle.textContent = `Permanent Exo-Crystal research · Unspent: 💎 ${formatNum(state.prestigeCrystals)} (+${unspentPct}% passive)`;
    }

    syncBuyModeUI();
  }

  $btnBuy1.addEventListener('click', () => setBuyMode('1'));
  $btnBuy10.addEventListener('click', () => setBuyMode('10'));
  $btnBuyMax.addEventListener('click', () => setBuyMode('max'));
  $tabFleet.addEventListener('click', () => setActiveTab('fleet'));
  $tabRig.addEventListener('click', () => setActiveTab('rig'));
  $tabExolab.addEventListener('click', () => setActiveTab('exolab'));

  // ─── Rendering ────────────────────────────────────────
  function renderHUD() {
    const tierInfo = DEPTH_PALETTES[Math.min(state.depth, DEPTH_PALETTES.length) - 1];
    $credits.textContent = formatNum(state.credits);
    $depth.textContent = state.depth;
    $depthName.textContent = tierInfo.name;
    $depthName.style.color = tierInfo.colors[0];
    $cps.textContent = formatNum(getCPS());

    const totalExoSpent = Object.values(state.exoUpgrades || {}).reduce((a, b) => a + b, 0);
    const showCrystals = state.prestigeCrystals > 0 || state.prestigeCount > 0 || totalExoSpent > 0;
    $crystalsItem.hidden = !showCrystals;
    if (showCrystals) {
      $crystals.textContent = formatNum(state.prestigeCrystals);
      const totalBonusPct = Math.round((getGlobalCreditMultiplier() - 1) * 100);
      $crystalsBonus.textContent = `+${totalBonusPct}% yield`;
    }

    const affordableExo = countAffordableExo();
    $tabExolabBadge.hidden = affordableExo === 0;
    if (affordableExo > 0) $tabExolabBadge.textContent = affordableExo;

    if (state.activeTab === 'exolab') {
      const unspentPct = Math.round(state.prestigeCrystals * UNSPENT_CRYSTAL_BONUS * 100);
      $opsSubtitle.textContent = `Permanent Exo-Crystal research · Unspent: 💎 ${formatNum(state.prestigeCrystals)} (+${unspentPct}% passive)`;
    }

    renderDepthProgress();
    renderPrestigePanel();
  }

  function createUpgradeCardElement(id) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'upgrade-card';
    card.id = 'upgrade-' + id;
    card.innerHTML = `
      <div class="upgrade-card__icon"></div>
      <div class="upgrade-card__info">
        <div class="upgrade-card__name"></div>
        <div class="upgrade-card__desc"></div>
        <div class="upgrade-card__meta">
          <span class="upgrade-card__yield"></span>
          <span class="upgrade-card__mult" hidden></span>
          <span class="upgrade-card__milestone"></span>
        </div>
      </div>
      <div class="upgrade-card__right">
        <span class="upgrade-card__qty" hidden></span>
        <div class="upgrade-card__cost"></div>
        <div class="upgrade-card__count"></div>
      </div>
      <div class="upgrade-card__bar" aria-hidden="true">
        <div class="upgrade-card__bar-fill"></div>
      </div>
    `;
    return card;
  }

  let renderedTab = null;

  function renderUpgrades() {
    const tab = OPS_TABS.includes(state.activeTab) ? state.activeTab : 'fleet';
    const items = tab === 'fleet' ? FLEET_UPGRADES : (tab === 'rig' ? RIG_UPGRADES : EXO_UPGRADES);

    if (renderedTab !== tab || $list.children.length !== items.length) {
      renderedTab = tab;
      $list.innerHTML = '';
      items.forEach(def => {
        const card = createUpgradeCardElement(def.id);
        card.addEventListener('click', () => {
          const ok = tab === 'exolab'
            ? buyExoUpgrade(def)
            : buyCreditUpgrade(def, tab === 'fleet');
          if (ok) {
            card.classList.remove('upgrade-card--flash');
            void card.offsetWidth;
            card.classList.add('upgrade-card--flash');
          }
        });
        $list.appendChild(card);
      });
    }

    if (tab === 'exolab') {
      EXO_UPGRADES.forEach(exoDef => {
        const card = document.getElementById('upgrade-' + exoDef.id);
        if (!card) return;
        const rank = getExoRank(exoDef.id);
        const isMaxed = rank >= exoDef.maxRank;
        const cost = isMaxed ? 0 : getExoUpgradeCost(exoDef, rank);
        const canBuy = !isMaxed && state.prestigeCrystals >= cost;

        card.querySelector('.upgrade-card__icon').textContent = exoDef.icon;
        card.querySelector('.upgrade-card__name').textContent = exoDef.name;
        card.querySelector('.upgrade-card__desc').textContent = exoDef.desc;
        card.querySelector('.upgrade-card__yield').textContent = exoDef.formatEffect(rank);
        card.querySelector('.upgrade-card__mult').hidden = true;
        card.querySelector('.upgrade-card__milestone').textContent = isMaxed ? 'Maxed' : `Next: ${exoDef.formatEffect(rank + 1)}`;
        card.querySelector('.upgrade-card__qty').hidden = true;
        card.querySelector('.upgrade-card__cost').textContent = isMaxed ? 'MAXED' : `💎 ${formatNum(cost)}`;
        card.querySelector('.upgrade-card__count').textContent = `Rank ${rank}/${exoDef.maxRank}`;
        card.querySelector('.upgrade-card__bar-fill').style.width = `${((rank / exoDef.maxRank) * 100).toFixed(1)}%`;

        card.classList.add('upgrade-card--exo');
        card.classList.remove('upgrade-card--teaser');
        card.classList.toggle('upgrade-card--maxed', isMaxed);
        card.classList.toggle('upgrade-card--locked', !isMaxed && !canBuy);
        card.disabled = isMaxed || !canBuy;
      });
      return;
    }

    const isFleet = tab === 'fleet';
    const baseCPSNow = computePassiveCPS(state.upgrades);
    const baseTapNow = computeBaseTap(state.upgrades);

    items.forEach(upDef => {
      const card = document.getElementById('upgrade-' + upDef.id);
      if (!card) return;

      card.classList.remove('upgrade-card--exo');
      card.querySelector('.upgrade-card__icon').textContent = upDef.icon;
      card.querySelector('.upgrade-card__name').textContent = upDef.name;

      // Sector-locked teaser card
      if (isFleet && state.sector < (upDef.unlockSector || 1)) {
        card.querySelector('.upgrade-card__desc').textContent = upDef.desc;
        card.querySelector('.upgrade-card__yield').textContent = `🔒 Reach Sector ${upDef.unlockSector} (${getSectorName(upDef.unlockSector)})`;
        card.querySelector('.upgrade-card__mult').hidden = true;
        card.querySelector('.upgrade-card__milestone').textContent = '';
        card.querySelector('.upgrade-card__qty').hidden = true;
        card.querySelector('.upgrade-card__cost').textContent = 'Locked';
        card.querySelector('.upgrade-card__count').textContent = `Sector ${upDef.unlockSector}`;
        card.querySelector('.upgrade-card__bar-fill').style.width = '0%';
        card.classList.add('upgrade-card--teaser');
        card.classList.remove('upgrade-card--locked', 'upgrade-card--maxed');
        card.disabled = true;
        return;
      }

      card.classList.remove('upgrade-card--teaser');
      const owned = state.upgrades[upDef.id] || 0;
      const plan = getPurchasePlan(upDef, isFleet);
      const supportsMilestones = isFleet || upDef.hasMilestones;
      const mult = supportsMilestones ? getMilestoneMultiplier(owned) : 1;

      card.querySelector('.upgrade-card__desc').textContent = upDef.desc;

      const yieldEl = card.querySelector('.upgrade-card__yield');
      if (plan.isMaxed) {
        yieldEl.textContent = 'Maxed';
      } else if (isFleet) {
        const nextUpgrades = { ...state.upgrades, [upDef.id]: owned + plan.qty };
        const deltaCps = Math.max(0, computePassiveCPS(nextUpgrades) - baseCPSNow);
        yieldEl.textContent = `+${formatNum(deltaCps)}/s`;
      } else if (upDef.id === 'scanner') {
        const nextUpgrades = { ...state.upgrades, scanner: owned + plan.qty };
        const deltaTap = Math.max(0, computeBaseTap(nextUpgrades) - baseTapNow);
        yieldEl.textContent = `+${formatNum(deltaTap)}/tap`;
      } else if (upDef.id === 'focuser') {
        yieldEl.textContent = `+${(0.8 * plan.qty).toFixed(1)} heat/tap`;
      } else if (upDef.id === 'beacon') {
        yieldEl.textContent = `+${10 * plan.qty}% comet · +${(0.5 * plan.qty).toFixed(1)}s`;
      } else if (upDef.id === 'stabilizer') {
        yieldEl.textContent = `+${(2.5 * state.depth * plan.qty).toFixed(1)}% CPS at Depth ${state.depth}`;
      }

      const multBadge = card.querySelector('.upgrade-card__mult');
      if (supportsMilestones && mult > 1) {
        multBadge.hidden = false;
        multBadge.textContent = `×${formatNum(mult)}`;
      } else {
        multBadge.hidden = true;
      }

      const qtyBadge = card.querySelector('.upgrade-card__qty');
      if (plan.showQtyBadge) {
        qtyBadge.hidden = false;
        qtyBadge.textContent = `+${plan.qty}`;
      } else {
        qtyBadge.hidden = true;
      }

      const milestoneEl = card.querySelector('.upgrade-card__milestone');
      const barFill = card.querySelector('.upgrade-card__bar-fill');
      if (supportsMilestones) {
        const ms = getNextMilestone(owned);
        if (ms.next !== null) {
          const span = ms.next - ms.prev;
          const pct = span > 0 ? Math.max(0, Math.min(100, ((owned - ms.prev) / span) * 100)) : 0;
          milestoneEl.textContent = `Next ×${getMilestoneBase().toFixed(1).replace(/\.0$/, '')}: ${owned}/${ms.next}`;
          barFill.style.width = `${pct.toFixed(1)}%`;
        } else {
          milestoneEl.textContent = 'Max Overclock';
          barFill.style.width = '100%';
        }
      } else if (upDef.maxLevel) {
        const pct = Math.max(0, Math.min(100, (owned / upDef.maxLevel) * 100));
        if (upDef.id === 'focuser') {
          milestoneEl.textContent = `Active: +${(owned * 0.8).toFixed(1)} heat, -${owned * 3}% decay`;
        } else if (upDef.id === 'beacon') {
          milestoneEl.textContent = `Active: +${owned * 10}% comet, +${(owned * 0.5).toFixed(1)}s`;
        } else if (upDef.id === 'stabilizer') {
          milestoneEl.textContent = `Active: +${(owned * 2.5 * state.depth).toFixed(1)}% CPS`;
        }
        barFill.style.width = `${pct.toFixed(1)}%`;
      }

      card.querySelector('.upgrade-card__cost').textContent = plan.isMaxed ? 'MAXED' : '🪙 ' + formatNum(plan.cost);
      card.querySelector('.upgrade-card__count').textContent = upDef.maxLevel
        ? `Lvl ${owned}/${upDef.maxLevel}`
        : `Owned: ${owned}`;

      card.classList.toggle('upgrade-card--maxed', plan.isMaxed);
      card.classList.toggle('upgrade-card--locked', !plan.isMaxed && !plan.canBuy);
      card.disabled = plan.isMaxed || !plan.canBuy;
    });
  }

  // ─── Achievements & Toasts ────────────────────────────
  function checkAchievements() {
    ACHIEVEMENTS.forEach(a => {
      if (state.achievements.includes(a.id)) return;
      if (a.check(state)) {
        state.achievements.push(a.id);
        showToast('🏆 ' + a.name + ' — ' + a.desc);
        if (window.AMAudio) window.AMAudio.playAchievement();
      }
    });
  }

  function showToast(msg, variant) {
    const el = document.createElement('div');
    el.className = 'toast' + (variant ? ' toast--' + variant : '');
    el.textContent = msg;
    $toasts.appendChild(el);
    const lifetime = variant === 'welcome' ? 5600 : 3800;
    setTimeout(() => el.remove(), lifetime);
  }

  // ─── Confirmation Modal (Warp, Sector Advance & Reset) ─
  function openConfirmModal(opts) {
    pendingModalAction = opts.onConfirm;
    $confirmTitle.textContent = opts.title;
    $confirmDesc.textContent = opts.desc;
    $btnOk.textContent = opts.okLabel || 'Confirm';
    $btnOk.classList.toggle('modal__btn--danger', !!opts.danger);
    $confirmModal.hidden = false;
    $btnOk.focus();
  }

  function closeConfirmModal() {
    pendingModalAction = null;
    $confirmModal.hidden = true;
  }

  $btnCancel.addEventListener('click', () => {
    if (window.AMAudio) window.AMAudio.playUiClick();
    closeConfirmModal();
  });

  $confirmBackdrop.addEventListener('click', () => {
    closeConfirmModal();
  });

  $btnOk.addEventListener('click', () => {
    const action = pendingModalAction;
    closeConfirmModal();
    if (typeof action === 'function') action();
  });

  function applyJumpStartBay() {
    const rank = getExoRank('jumpstart_bay');
    if (rank > 0) {
      state.upgrades.drill = rank * 2;
      state.upgrades.scanner = rank;
    }
  }

  function executeWarpSector() {
    if (state.depth < 6) return;

    state.sector += 1;
    state.highestSector = Math.max(state.highestSector, state.sector);
    state.sectorCredits = 0;
    state.depth = 1;

    $container.classList.remove('warp-flash');
    void $container.offsetWidth;
    $container.classList.add('warp-flash');
    setTimeout(() => $container.classList.remove('warp-flash'), 700);

    if (window.AMAudio) window.AMAudio.playWarpJump();

    updateAsteroidVisual();
    checkAchievements();
    renderResonance();
    renderFrenzyBanner();
    syncTabUI();
    renderHUD();
    renderUpgrades();
    save();

    const sName = getSectorName(state.sector);
    const oreMult = getSectorOreMultiplier(state.sector);
    const richness = getSectorRichness(state.sector);
    showToast(`🌌 Warped to Sector ${state.sector} (${sName})! Fleet intact · ×${oreMult.toFixed(2)} ore & ${richness.toFixed(1)}× 💎`, 'prestige');
  }

  function executeReturnToBase() {
    const gain = getPendingCrystals();
    if (gain <= 0) return;

    state.prestigeCrystals += gain;
    state.prestigeCount += 1;
    state.sector = 1;
    state.credits = 0;
    state.sectorCredits = 0;
    state.runCredits = 0;
    state.depth = 1;
    ALL_CREDIT_UPGRADES.forEach(u => { state.upgrades[u.id] = 0; });
    applyJumpStartBay();

    resonance = 0;
    resonanceGrace = 0;
    lastResonanceTier = 0;
    frenzyTimeLeft = 0;
    orbitalPulseTimer = 2.5;

    $container.classList.remove('warp-flash');
    void $container.offsetWidth;
    $container.classList.add('warp-flash');
    setTimeout(() => $container.classList.remove('warp-flash'), 700);

    if (window.AMAudio) window.AMAudio.playWarpJump();

    updateAsteroidVisual();
    checkAchievements();
    renderResonance();
    renderFrenzyBanner();
    syncTabUI();
    renderHUD();
    renderUpgrades();
    save();

    showToast(`🏠 Returned to Base! Banked +${gain} 💎 — spend them in the Exo-Lab!`, 'prestige');
  }

  function executeResetSave() {
    try {
      localStorage.removeItem(SAVE_KEY);
      localStorage.removeItem(LEGACY_SAVE_KEY);
    } catch (_) { /* ignore */ }

    state = createFreshState();
    resonance = 0;
    resonanceGrace = 0;
    lastResonanceTier = 0;
    frenzyTimeLeft = 0;
    orbitalPulseTimer = 2.5;

    if (window.AMAudio) window.AMAudio.playUiClick();

    updateAsteroidVisual();
    syncTabUI();
    renderResonance();
    renderFrenzyBanner();
    renderHUD();
    renderUpgrades();
    save();
    showToast('↺ Save data wiped. Fresh mining rig deployed!');
  }

  $btnPrestige.addEventListener('click', () => {
    const gain = getPendingCrystals();
    if (gain <= 0) return;
    if (window.AMAudio) window.AMAudio.playUiClick();
    openConfirmModal({
      title: `Return to Base (+${gain} 💎)?`,
      desc: `End this expedition and return to Sector 1 to bank +${gain} Exo-Crystal${gain === 1 ? '' : 's'}. Your Credits, Fleet, and Laser rigs reset, while your Exo-Lab research stays permanent.`,
      okLabel: `Return (+${gain} 💎)`,
      danger: false,
      onConfirm: executeReturnToBase
    });
  });

  $btnAdvanceSector.addEventListener('click', () => {
    if (state.depth < 6) return;
    if (window.AMAudio) window.AMAudio.playUiClick();
    const nextSector = state.sector + 1;
    const nextName = getSectorName(nextSector);
    const oreMult = getSectorOreMultiplier(nextSector);
    const richness = getSectorRichness(nextSector);
    openConfirmModal({
      title: `Warp to Sector ${nextSector}?`,
      desc: `Enter ${nextName} keeping your entire Fleet, Laser rigs, and Credits! Ore payout climbs to ×${oreMult.toFixed(2)} and Base 💎 richness rises to ${richness.toFixed(1)}× on a tougher Depth 1–6 asteroid.`,
      okLabel: `Warp → Sector ${nextSector}`,
      danger: false,
      onConfirm: executeWarpSector
    });
  });

  $btnReset.addEventListener('click', () => {
    if (window.AMAudio) window.AMAudio.playUiClick();
    openConfirmModal({
      title: 'Reset All Progress?',
      desc: 'This will permanently erase your credits, rigs, Exo-Crystals, Exo-Lab tech, and sector progress. This cannot be undone.',
      okLabel: 'Reset Save',
      danger: true,
      onConfirm: executeResetSave
    });
  });

  // ─── Audio Toggle ─────────────────────────────────────
  function syncMuteUI() {
    if (!window.AMAudio || !$btnMute) return;
    const isMuted = window.AMAudio.isMuted();
    $btnMute.textContent = isMuted ? '🔇 Muted' : '🔊 SFX';
    $btnMute.classList.toggle('is-muted', isMuted);
    $btnMute.setAttribute('aria-pressed', isMuted ? 'true' : 'false');
  }

  $btnMute.addEventListener('click', () => {
    if (!window.AMAudio) return;
    window.AMAudio.toggleMute();
    syncMuteUI();
  });

  // ─── Keyboard Shortcuts ───────────────────────────────
  window.addEventListener('keydown', e => {
    const tag = e.target && e.target.tagName ? e.target.tagName.toUpperCase() : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    if (e.key === 'Escape' && !$confirmModal.hidden) {
      closeConfirmModal();
      return;
    }

    if ((e.key === 'm' || e.key === 'M') && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (window.AMAudio) {
        window.AMAudio.toggleMute();
        syncMuteUI();
      }
      return;
    }

    if (!$confirmModal.hidden) return;

    if ((e.key === 'b' || e.key === 'B') && !e.ctrlKey && !e.metaKey && !e.altKey) {
      cycleBuyMode();
      return;
    }

    if (!e.ctrlKey && !e.metaKey && !e.altKey) {
      if (e.key === '1') { setActiveTab('fleet'); return; }
      if (e.key === '2') { setActiveTab('rig'); return; }
      if (e.key === '3') { setActiveTab('exolab'); return; }
    }

    if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
      if (tag === 'BUTTON' || tag === 'A') {
        if (e.target !== $asteroid) return;
      }
      e.preventDefault();
      const r = $asteroid.getBoundingClientRect();
      performMineStrike(r.left + r.width / 2, r.top + r.height / 2);
    }
  });

  // ─── Save / Load & Offline Progress ───────────────────
  function save() {
    try {
      state.lastSavedAt = Date.now();
      localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    } catch (_) { /* storage full or unavailable */ }
  }

  function load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY) || localStorage.getItem(LEGACY_SAVE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!saved || typeof saved !== 'object') return;

      const fresh = createFreshState();
      const mergedUpgrades = { ...fresh.upgrades };
      if (saved.upgrades && typeof saved.upgrades === 'object') {
        ALL_CREDIT_UPGRADES.forEach(u => {
          mergedUpgrades[u.id] = Math.floor(sanitizeNonNeg(saved.upgrades[u.id], 0));
        });
      }

      const mergedExo = { ...fresh.exoUpgrades };
      if (saved.exoUpgrades && typeof saved.exoUpgrades === 'object') {
        EXO_UPGRADES.forEach(u => {
          mergedExo[u.id] = Math.min(u.maxRank, Math.floor(sanitizeNonNeg(saved.exoUpgrades[u.id], 0)));
        });
      }

      const loadedSector = Math.max(1, Math.floor(sanitizeNonNeg(saved.sector, 1)));
      const loadedRunCredits = sanitizeNonNeg(saved.runCredits !== undefined ? saved.runCredits : saved.totalCredits, 0);
      state = {
        credits: sanitizeNonNeg(saved.credits, 0),
        sectorCredits: sanitizeNonNeg(saved.sectorCredits !== undefined ? saved.sectorCredits : loadedRunCredits, 0),
        runCredits: loadedRunCredits,
        totalCredits: sanitizeNonNeg(saved.totalCredits, 0),
        totalClicks: Math.floor(sanitizeNonNeg(saved.totalClicks, 0)),
        depth: Math.max(1, Math.floor(sanitizeNonNeg(saved.depth, 1))),
        sector: loadedSector,
        highestSector: Math.max(loadedSector, Math.floor(sanitizeNonNeg(saved.highestSector, loadedSector))),
        upgrades: mergedUpgrades,
        exoUpgrades: mergedExo,
        achievements: Array.isArray(saved.achievements) ? saved.achievements.filter(id => typeof id === 'string') : [],
        prestigeCrystals: Math.floor(sanitizeNonNeg(saved.prestigeCrystals, 0)),
        prestigeCount: Math.floor(sanitizeNonNeg(saved.prestigeCount, 0)),
        cometsCaught: Math.floor(sanitizeNonNeg(saved.cometsCaught, 0)),
        buyMode: BUY_MODES.includes(saved.buyMode) ? saved.buyMode : '1',
        activeTab: OPS_TABS.includes(saved.activeTab) ? saved.activeTab : 'fleet',
        lastSavedAt: sanitizeNonNeg(saved.lastSavedAt, 0)
      };

      updateDepth(true);

      if (state.lastSavedAt > 0) {
        const elapsedSec = Math.floor((Date.now() - state.lastSavedAt) / 1000);
        const passiveCPS = computePassiveCPS(state.upgrades);
        const offlineEff = 0.40 + getExoRank('auto_firmware') * 0.05;
        const maxOfflineSec = (8 + getExoRank('deep_telemetry') * 2) * 3600;
        if (elapsedSec >= 10 && passiveCPS > 0) {
          const cappedSec = Math.min(elapsedSec, maxOfflineSec);
          const earned = passiveCPS * offlineEff * cappedSec;
          state.credits += earned;
          state.sectorCredits += earned;
          state.runCredits += earned;
          state.totalCredits += earned;
          updateDepth(true);
          checkAchievements();
          showToast(`🛰️ Welcome back! Fleet mined +${formatNum(earned)} 🪙 at ${Math.round(offlineEff * 100)}% eff (${formatDuration(cappedSec)} away).`, 'welcome');
        }
      }
    } catch (_) { /* corrupted save */ }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) save();
  });

  window.addEventListener('pagehide', () => {
    save();
  });

  // ─── Game Loop ────────────────────────────────────────
  let lastFrame = performance.now();
  let lastIdleTick = performance.now();
  let lastVisualTick = performance.now();

  function gameLoop(now) {
    const dt = Math.min(0.1, Math.max(0, (now - lastFrame) / 1000));
    lastFrame = now;

    stepAndDrawStarfield(dt, now / 1000);

    // Resonance heat decay (tempered by Focuser & Exo-Lab Thermal Sinks)
    if (resonance > 0) {
      if (resonanceGrace > 0) {
        resonanceGrace = Math.max(0, resonanceGrace - dt);
      } else {
        const decayMult = Math.max(0.25, (1 - (state.upgrades.focuser || 0) * 0.03) * (1 - getExoRank('thermal_sinks') * 0.06));
        resonance = Math.max(0, resonance - 17 * decayMult * dt);
        lastResonanceTier = getResonanceTierIndex();
      }
    }

    // Orbital Laser Array auto-pulse
    if ((state.upgrades.orbital || 0) > 0) {
      orbitalPulseTimer -= dt;
      if (orbitalPulseTimer <= 0) {
        orbitalPulseTimer = 2.5;
        triggerOrbitalLaserPulse();
      }
    }

    if (frenzyTimeLeft > 0) {
      frenzyTimeLeft = Math.max(0, frenzyTimeLeft - dt);
    }

    if (now - lastVisualTick >= 50) {
      renderResonance();
      renderFrenzyBanner();
      lastVisualTick = now;
    }

    if (now - lastIdleTick >= TICK_MS) {
      const idleDt = (now - lastIdleTick) / 1000;
      const income = getCPS() * idleDt;
      if (income > 0) {
        state.credits += income;
        state.sectorCredits += income;
        state.runCredits += income;
        state.totalCredits += income;
        updateDepth(false);
        checkAchievements();
        renderHUD();
        renderUpgrades();
      }
      lastIdleTick = now;
    }

    requestAnimationFrame(gameLoop);
  }

  // ─── Init ─────────────────────────────────────────────
  function init() {
    load();
    initStarfield();
    updateAsteroidVisual();
    syncMuteUI();
    syncTabUI();
    renderResonance();
    renderFrenzyBanner();
    renderHUD();
    renderUpgrades();

    $asteroid.addEventListener('pointerdown', onAsteroidPointerDown);

    setInterval(save, AUTOSAVE_MS);

    lastFrame = performance.now();
    lastIdleTick = lastFrame;
    lastVisualTick = lastFrame;
    requestAnimationFrame(gameLoop);
  }

  init();
})();
