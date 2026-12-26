/**
 * Hex Conquest — Axial Hex Math & Curated Symmetric Maps
 * Exposed as window.HexMaps (also compatible with CommonJS for Node tests).
 */
(function (root) {
  'use strict';

  const SQRT3 = Math.sqrt(3);

  // Pointy-top hex axial directions (counter-clockwise starting East)
  const HEX_DIRS = [
    { q: 1, r: 0 },
    { q: 1, r: -1 },
    { q: 0, r: -1 },
    { q: -1, r: 0 },
    { q: -1, r: 1 },
    { q: 0, r: 1 }
  ];

  function keyOf(q, r) {
    return `${q},${r}`;
  }

  function parseKey(key) {
    const parts = key.split(',');
    return { q: Number(parts[0]), r: Number(parts[1]) };
  }

  function hexDist(a, b) {
    const dq = a.q - b.q;
    const dr = a.r - b.r;
    const ds = (-a.q - a.r) - (-b.q - b.r);
    return Math.max(Math.abs(dq), Math.abs(dr), Math.abs(ds));
  }

  function inRadius(q, r, radius) {
    return Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) <= radius;
  }

  function getNeighbors(q, r) {
    const out = new Array(6);
    for (let i = 0; i < 6; i++) {
      const d = HEX_DIRS[i];
      out[i] = { q: q + d.q, r: r + d.r };
    }
    return out;
  }

  // Pointy-top axial <-> pixel
  function axialToPixel(q, r, cx, cy, size) {
    const x = cx + size * (SQRT3 * q + (SQRT3 / 2) * r);
    const y = cy + size * (1.5 * r);
    return { x, y };
  }

  function cubeRound(qf, rf) {
    const sf = -qf - rf;
    let q = Math.round(qf);
    let r = Math.round(rf);
    const s = Math.round(sf);

    const qDiff = Math.abs(q - qf);
    const rDiff = Math.abs(r - rf);
    const sDiff = Math.abs(s - sf);

    if (qDiff > rDiff && qDiff > sDiff) {
      q = -r - s;
    } else if (rDiff > sDiff) {
      r = -q - s;
    }
    return { q, r };
  }

  function pixelToAxial(px, py, cx, cy, size) {
    const dx = px - cx;
    const dy = py - cy;
    const qf = ((SQRT3 / 3) * dx - (1 / 3) * dy) / size;
    const rf = ((2 / 3) * dy) / size;
    return cubeRound(qf, rf);
  }

  function hexCorners(x, y, size) {
    const pts = new Array(6);
    for (let i = 0; i < 6; i++) {
      const angle = (Math.PI / 180) * (60 * i - 30);
      pts[i] = {
        x: x + size * Math.cos(angle),
        y: y + size * Math.sin(angle)
      };
    }
    return pts;
  }

  function allCoordsInRadius(radius) {
    const coords = [];
    for (let q = -radius; q <= radius; q++) {
      const r1 = Math.max(-radius, -q - radius);
      const r2 = Math.min(radius, -q + radius);
      for (let r = r1; r <= r2; r++) {
        coords.push({ q, r });
      }
    }
    return coords;
  }

  const MAPS = [
    {
      id: 'nexus-core',
      name: 'Nexus Core',
      tagline: 'Balanced arena with central & flank relays',
      radius: 4,
      voids: [
        [-1, -1], [1, 1],
        [2, -2], [-2, 2]
      ],
      relays: [
        [0, 0],
        [1, -2],
        [-1, 2]
      ],
      starts: {
        1: [[-4, 0], [-3, 0], [-3, 1]],
        2: [[4, 0], [3, 0], [3, -1]]
      }
    },
    {
      id: 'twin-bridges',
      name: 'Twin Bridges',
      tagline: 'Central rift canyon crossed by two bridges',
      radius: 4,
      voids: [
        [0, 0], [0, -1], [1, -1], [-1, 1], [0, 1],
        [2, -4], [-2, 4]
      ],
      relays: [
        [1, -2], [-1, 2],
        [-2, 2], [2, -2]
      ],
      starts: {
        1: [[-4, 0], [-3, 0], [-3, 1]],
        2: [[4, 0], [3, 0], [3, -1]]
      }
    },
    {
      id: 'fractured-ring',
      name: 'Fractured Ring',
      tagline: 'Hollow void core with a circular flanking loop',
      radius: 4,
      voids: [
        [0, 0],
        [1, 0], [1, -1], [0, -1],
        [-1, 0], [-1, 1], [0, 1]
      ],
      relays: [
        [1, -2], [-1, 2],
        [-1, -2], [1, 2]
      ],
      starts: {
        1: [[-4, 0], [-3, 0], [-3, 1]],
        2: [[4, 0], [3, 0], [3, -1]]
      }
    },
    {
      id: 'citadel-cross',
      name: 'Citadel Cross',
      tagline: 'Four flanking gates converging on a grand citadel',
      radius: 4,
      voids: [
        [-2, 0], [2, 0],
        [0, -2], [0, 2],
        [-2, -1], [2, 1],
        [-1, 3], [1, -3]
      ],
      relays: [
        [0, 0],
        [2, -3],
        [-2, 3]
      ],
      starts: {
        1: [[-4, 0], [-3, 0], [-3, 1]],
        2: [[4, 0], [3, 0], [3, -1]]
      }
    }
  ];

  const MAP_BY_ID = Object.create(null);
  for (let i = 0; i < MAPS.length; i++) {
    MAP_BY_ID[MAPS[i].id] = MAPS[i];
  }

  function getMap(mapId) {
    return MAP_BY_ID[mapId] || MAPS[0];
  }

  function getNextMapId(mapId) {
    const idx = MAPS.findIndex((m) => m.id === mapId);
    if (idx === -1) return MAPS[0].id;
    return MAPS[(idx + 1) % MAPS.length].id;
  }

  const HexMaps = {
    HEX_DIRS,
    MAPS,
    keyOf,
    parseKey,
    hexDist,
    inRadius,
    getNeighbors,
    axialToPixel,
    pixelToAxial,
    hexCorners,
    allCoordsInRadius,
    getMap,
    getNextMapId
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = HexMaps;
  }
  if (root) {
    root.HexMaps = HexMaps;
  }
})(typeof window !== 'undefined' ? window : globalThis);
