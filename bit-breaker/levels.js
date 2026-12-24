/**
 * Bit Breaker — Stage Formations & Brick Specifications
 * Exposes window.BBLevels
 */
(function () {
  'use strict';

  var COLS = 12;
  var OFFSET_TOP = 58;
  var OFFSET_LEFT = 32;
  var PADDING = 6;
  var BRICK_H = 20;

  var ROW_PALETTE = [
    '#ff0055', // Neon Crimson
    '#ff6b00', // Solar Orange
    '#ffbb00', // Cyber Amber
    '#00ffcc', // Plasma Cyan
    '#00aaff', // Electric Blue
    '#c026d3', // Ultraviolet Magenta
    '#22d3ee', // Ice Cyan
    '#f472b6'  // Neon Rose
  ];

  var BRICK_SPECS = {
    '1': { type: 'normal', hp: 1, value: 100, destructible: true },
    '2': { type: 'armored', hp: 2, value: 200, destructible: true, color: '#94a3b8' },
    '3': { type: 'titan', hp: 3, value: 350, destructible: true, color: '#38bdf8' },
    'X': { type: 'explosive', hp: 1, value: 250, destructible: true, color: '#ff3b30' },
    '#': { type: 'bumper', hp: Infinity, value: 0, destructible: false, color: '#facc15' }
  };

  /**
   * 10 handcrafted 12-column stage formations.
   * Symbols: '.' empty, '1' neon, '2' armored (2 HP), '3' titan (3 HP),
   *          'X' explosive core (3x3 chain), '#' indestructible bumper.
   */
  var STAGES = [
    {
      name: 'Neon Gateway',
      accent: '#00ffcc',
      rows: [
        '111111111111',
        '11111XX11111',
        '111111111111',
        '.1111111111.',
        '..11111111..'
      ]
    },
    {
      name: 'Armored Phalanx',
      accent: '#38bdf8',
      rows: [
        '111111111111',
        '1X11111111X1',
        '111111111111',
        '221112211122',
        '..222..222..'
      ]
    },
    {
      name: 'Ricochet Vault',
      accent: '#facc15',
      rows: [
        '.1111111111.',
        '.11X1111X11.',
        '.1111221111.',
        '#..111111..#',
        '1..221122..1',
        '...#....#...'
      ]
    },
    {
      name: 'Plasma Diamond',
      accent: '#ff0055',
      rows: [
        '.....22.....',
        '....1XX1....',
        '...121121...',
        '..11X11X11..',
        '...121121...',
        '....1111....',
        '.....22.....'
      ]
    },
    {
      name: 'Twin Citadels',
      accent: '#c026d3',
      rows: [
        '2222....2222',
        '2X12.11.21X2',
        '2112.11.2112',
        '3223.XX.3223',
        '#..#....#..#'
      ]
    },
    {
      name: 'Circuit Matrix',
      accent: '#00aaff',
      rows: [
        '21X121121X12',
        '121112211121',
        '111X1111X111',
        '121112211121',
        '211121121112',
        '..#......#..'
      ]
    },
    {
      name: 'Orbital Rings',
      accent: '#22d3ee',
      rows: [
        '..22222222..',
        '.2111XX1112.',
        '.21#3113#12.',
        '.2111111112.',
        '..22111122..',
        '....1111....'
      ]
    },
    {
      name: 'Laser Bastion',
      accent: '#ff6b00',
      rows: [
        '32222XX22223',
        '11X111111X11',
        '221122221122',
        '.11X1111X11.',
        '.#..2222..#.',
        '....1111....'
      ]
    },
    {
      name: 'Cyber Invader',
      accent: '#f472b6',
      rows: [
        '..1......1..',
        '...1....1...',
        '..22222222..',
        '.2233223322.',
        '2222XXXX2222',
        '2.21111112.2',
        '2.2......2.2',
        '...22..22...'
      ]
    },
    {
      name: 'Quantum Core',
      accent: '#ffbb00',
      rows: [
        '332211112233',
        '3X121XX121X3',
        '211131131112',
        '21#11XX11#12',
        '221122221122',
        '.#..1111..#.',
        '...22..22...'
      ]
    }
  ];

  function getBrickMetrics(logicalW) {
    var w = logicalW || 800;
    var brickW = (w - OFFSET_LEFT * 2 - PADDING * (COLS - 1)) / COLS;
    return {
      cols: COLS,
      offsetTop: OFFSET_TOP,
      offsetLeft: OFFSET_LEFT,
      padding: PADDING,
      brickW: brickW,
      brickH: BRICK_H
    };
  }

  function buildStage(stageNumber, logicalW) {
    var num = Math.max(1, Math.floor(stageNumber || 1));
    var tier = Math.floor((num - 1) / STAGES.length) + 1;
    var index = (num - 1) % STAGES.length;
    var template = STAGES[index];
    var metrics = getBrickMetrics(logicalW || 800);

    var bricks = [];
    var destructibleCount = 0;
    var totalRows = template.rows.length;
    var nextId = 1;

    for (var r = 0; r < totalRows; r++) {
      var rowStr = template.rows[r];
      for (var c = 0; c < COLS; c++) {
        var ch = rowStr.charAt(c) || '.';
        var spec = BRICK_SPECS[ch];
        if (!spec) continue;

        var x = metrics.offsetLeft + c * (metrics.brickW + metrics.padding);
        var y = metrics.offsetTop + r * (metrics.brickH + metrics.padding);
        var color = spec.color || ROW_PALETTE[r % ROW_PALETTE.length];

        // On Overdrive loops (stage 11+), normal bricks gain slight score bump; keep layout crisp
        var hp = spec.hp;
        if (tier > 1 && spec.type === 'normal' && r === 0) {
          hp = 2;
        }
        var type = (tier > 1 && spec.type === 'normal' && hp === 2) ? 'armored' : spec.type;
        if (type === 'armored' && spec.type === 'normal') {
          color = BRICK_SPECS['2'].color;
        }

        var value = spec.value + Math.max(0, totalRows - r - 1) * 15;
        if (tier > 1) value += (tier - 1) * 50;

        bricks.push({
          id: nextId++,
          row: r,
          col: c,
          x: x,
          y: y,
          width: metrics.brickW,
          height: metrics.brickH,
          type: type,
          hp: hp,
          maxHp: hp,
          color: color,
          status: 1,
          value: value,
          hitFlash: 0
        });

        if (spec.destructible) {
          destructibleCount++;
        }
      }
    }

    var displayName = tier > 1
      ? 'Overdrive ' + tier + ': ' + template.name
      : template.name;

    return {
      stageNumber: num,
      tier: tier,
      name: displayName,
      accent: template.accent,
      bricks: bricks,
      destructibleCount: destructibleCount
    };
  }

  window.BBLevels = {
    COLS: COLS,
    TOTAL_STAGES: STAGES.length,
    STAGES: STAGES,
    getBrickMetrics: getBrickMetrics,
    buildStage: buildStage
  };
})();
