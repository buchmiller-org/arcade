/* ============================================
   Tower Surge — Map & Grid System
   ============================================ */
window.TS = window.TS || {};

(function () {
  'use strict';

  var GRID_COLS = 16;
  var GRID_ROWS = 10;
  var CELL_SIZE = 48;
  var LOGICAL_W = GRID_COLS * CELL_SIZE;
  var LOGICAL_H = GRID_ROWS * CELL_SIZE;

  // Tile types
  var TILE_EMPTY = 0;
  var TILE_PATH = 1;
  var TILE_TOWER = 2;

  var DEFAULT_MAP_ID = 'serpentine';
  var MAP_ORDER = ['serpentine', 'switchback', 'spiral'];

  // 3 Sector Maps (non-intersecting orthogonal paths)
  var MAPS = {
    serpentine: {
      id: 'serpentine',
      name: 'Serpentine Core',
      shortName: 'Serpentine',
      difficulty: 'Standard',
      waypoints: [
        { x: -1, y: 2 },
        { x: 3, y: 2 },
        { x: 3, y: 8 },
        { x: 7, y: 8 },
        { x: 7, y: 1 },
        { x: 12, y: 1 },
        { x: 12, y: 8 },
        { x: 16, y: 8 }
      ]
    },
    switchback: {
      id: 'switchback',
      name: 'Dual Switchback',
      shortName: 'Switchback',
      difficulty: 'Tactical',
      waypoints: [
        { x: -1, y: 1 },
        { x: 11, y: 1 },
        { x: 11, y: 4 },
        { x: 4, y: 4 },
        { x: 4, y: 7 },
        { x: 16, y: 7 }
      ]
    },
    spiral: {
      id: 'spiral',
      name: 'Spiral Conduit',
      shortName: 'Spiral',
      difficulty: 'Intense',
      waypoints: [
        { x: -1, y: 2 },
        { x: 13, y: 2 },
        { x: 13, y: 8 },
        { x: 2, y: 8 },
        { x: 2, y: 5 },
        { x: 8, y: 5 }
      ]
    }
  };

  // Backwards-compatible default path
  var PATH_WAYPOINTS = MAPS.serpentine.waypoints;

  function getMap(id) {
    return MAPS[id] || MAPS[DEFAULT_MAP_ID];
  }

  /** Fill in every grid cell between adjacent waypoints. */
  function generatePathCells(waypoints) {
    var cells = [];
    var seen = {};

    for (var i = 0; i < waypoints.length - 1; i++) {
      var a = waypoints[i];
      var b = waypoints[i + 1];
      var dx = Math.sign(b.x - a.x);
      var dy = Math.sign(b.y - a.y);
      var cx = a.x, cy = a.y;

      while (cx !== b.x || cy !== b.y) {
        if (cx >= 0 && cx < GRID_COLS && cy >= 0 && cy < GRID_ROWS) {
          var key = cx + ',' + cy;
          if (!seen[key]) {
            seen[key] = true;
            cells.push({ x: cx, y: cy });
          }
        }
        cx += dx;
        cy += dy;
      }
    }
    // last waypoint
    var last = waypoints[waypoints.length - 1];
    if (last.x >= 0 && last.x < GRID_COLS && last.y >= 0 && last.y < GRID_ROWS) {
      var lastKey = last.x + ',' + last.y;
      if (!seen[lastKey]) cells.push({ x: last.x, y: last.y });
    }
    return cells;
  }

  /** Create a 2-D grid array with path cells marked. */
  function createGrid(waypoints) {
    var pts = waypoints || PATH_WAYPOINTS;
    var grid = [];
    for (var y = 0; y < GRID_ROWS; y++) {
      grid[y] = [];
      for (var x = 0; x < GRID_COLS; x++) grid[y][x] = TILE_EMPTY;
    }
    generatePathCells(pts).forEach(function (c) {
      grid[c.y][c.x] = TILE_PATH;
    });
    return grid;
  }

  function canPlaceTower(grid, col, row) {
    if (col < 0 || col >= GRID_COLS || row < 0 || row >= GRID_ROWS) return false;
    return grid[row][col] === TILE_EMPTY;
  }

  function pixelToGrid(px, py) {
    return { x: Math.floor(px / CELL_SIZE), y: Math.floor(py / CELL_SIZE) };
  }

  function gridToPixel(gx, gy) {
    return { x: gx * CELL_SIZE + CELL_SIZE / 2, y: gy * CELL_SIZE + CELL_SIZE / 2 };
  }

  /** Build pixel-space segments between waypoints for enemy interpolation. */
  function buildPathSegments(waypoints) {
    var segs = [];
    for (var i = 0; i < waypoints.length - 1; i++) {
      var a = waypoints[i], b = waypoints[i + 1];
      var ax = (a.x + 0.5) * CELL_SIZE, ay = (a.y + 0.5) * CELL_SIZE;
      var bx = (b.x + 0.5) * CELL_SIZE, by = (b.y + 0.5) * CELL_SIZE;
      var dx = bx - ax, dy = by - ay;
      segs.push({ ax: ax, ay: ay, bx: bx, by: by, length: Math.sqrt(dx * dx + dy * dy) });
    }
    return segs;
  }

  TS.Map = {
    GRID_COLS: GRID_COLS,
    GRID_ROWS: GRID_ROWS,
    CELL_SIZE: CELL_SIZE,
    LOGICAL_W: LOGICAL_W,
    LOGICAL_H: LOGICAL_H,
    TILE_EMPTY: TILE_EMPTY,
    TILE_PATH: TILE_PATH,
    TILE_TOWER: TILE_TOWER,
    DEFAULT_MAP_ID: DEFAULT_MAP_ID,
    MAP_ORDER: MAP_ORDER,
    MAPS: MAPS,
    PATH_WAYPOINTS: PATH_WAYPOINTS,
    getMap: getMap,
    generatePathCells: generatePathCells,
    createGrid: createGrid,
    canPlaceTower: canPlaceTower,
    pixelToGrid: pixelToGrid,
    gridToPixel: gridToPixel,
    buildPathSegments: buildPathSegments
  };
})();
