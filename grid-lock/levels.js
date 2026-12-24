/**
 * Grid Lock - Level Data (20 BFS-verified tactical sliding-block puzzles)
 * Every puzzle has exact optimal `par` moves verified via forward BFS.
 * Later sectors introduce immovable 1x1 Grid Pillars (`isPillar: true`).
 */

const SECTOR_NAMES = {
  1: 'Warmup',
  2: 'Interlock',
  3: 'Grid Pillars',
  4: 'Grandmaster'
};

const LEVELS = [
  {
    id: 1,
    name: 'First Breach',
    sector: 1,
    par: 4,
    blocks: [
      { id: 'target', x: 0, y: 2, len: 2, axis: 'h', isTarget: true },
      { id: 'b1', x: 2, y: 1, len: 3, axis: 'v' },
      { id: 'b2', x: 4, y: 2, len: 2, axis: 'v' },
      { id: 'b3', x: 1, y: 4, len: 3, axis: 'h' }
    ]
  },
  {
    id: 2,
    name: 'Crossrail',
    sector: 1,
    par: 5,
    blocks: [
      { id: 'target', x: 0, y: 2, len: 2, axis: 'h', isTarget: true },
      { id: 'b1', x: 2, y: 1, len: 2, axis: 'v' },
      { id: 'b2', x: 3, y: 2, len: 3, axis: 'v' },
      { id: 'b3', x: 2, y: 0, len: 2, axis: 'h' },
      { id: 'b4', x: 1, y: 3, len: 2, axis: 'h' },
      { id: 'b5', x: 0, y: 3, len: 2, axis: 'v' },
      { id: 'b6', x: 4, y: 0, len: 2, axis: 'h' },
      { id: 'b7', x: 1, y: 0, len: 2, axis: 'v' }
    ]
  },
  {
    id: 3,
    name: 'Tight Squeeze',
    sector: 1,
    par: 6,
    blocks: [
      { id: 'target', x: 1, y: 2, len: 2, axis: 'h', isTarget: true },
      { id: 'b1', x: 3, y: 0, len: 3, axis: 'v' },
      { id: 'b2', x: 1, y: 3, len: 3, axis: 'h' },
      { id: 'b3', x: 0, y: 3, len: 2, axis: 'v' },
      { id: 'b4', x: 3, y: 4, len: 2, axis: 'h' },
      { id: 'b5', x: 4, y: 2, len: 2, axis: 'v' },
      { id: 'b6', x: 4, y: 0, len: 2, axis: 'v' },
      { id: 'b8', x: 5, y: 3, len: 2, axis: 'v' },
      { id: 'b9', x: 0, y: 0, len: 2, axis: 'h' }
    ]
  },
  {
    id: 4,
    name: 'Shift Register',
    sector: 1,
    par: 8,
    blocks: [
      { id: 'target', x: 2, y: 2, len: 2, axis: 'h', isTarget: true },
      { id: 'b1', x: 4, y: 4, len: 2, axis: 'h' },
      { id: 'b2', x: 2, y: 0, len: 2, axis: 'v' },
      { id: 'b3', x: 5, y: 2, len: 2, axis: 'v' },
      { id: 'b4', x: 0, y: 1, len: 3, axis: 'v' },
      { id: 'b5', x: 3, y: 3, len: 2, axis: 'h' },
      { id: 'b6', x: 1, y: 3, len: 2, axis: 'h' },
      { id: 'b7', x: 3, y: 1, len: 3, axis: 'h' },
      { id: 'b8', x: 3, y: 4, len: 2, axis: 'v' },
      { id: 'b9', x: 1, y: 0, len: 3, axis: 'v' },
      { id: 'b10', x: 4, y: 0, len: 2, axis: 'h' }
    ]
  },
  {
    id: 5,
    name: 'Corridor Jam',
    sector: 1,
    par: 9,
    blocks: [
      { id: 'target', x: 0, y: 2, len: 2, axis: 'h', isTarget: true },
      { id: 'b1', x: 2, y: 2, len: 2, axis: 'v' },
      { id: 'b2', x: 3, y: 1, len: 3, axis: 'v' },
      { id: 'b3', x: 0, y: 4, len: 3, axis: 'h' },
      { id: 'b4', x: 4, y: 3, len: 2, axis: 'h' },
      { id: 'b5', x: 1, y: 0, len: 3, axis: 'h' },
      { id: 'b6', x: 5, y: 0, len: 3, axis: 'v' }
    ]
  },
  {
    id: 6,
    name: 'Interlock',
    sector: 2,
    par: 11,
    blocks: [
      { id: 'target', x: 1, y: 2, len: 2, axis: 'h', isTarget: true },
      { id: 'b1', x: 2, y: 3, len: 2, axis: 'h' },
      { id: 'b2', x: 2, y: 4, len: 3, axis: 'h' },
      { id: 'b3', x: 3, y: 1, len: 2, axis: 'v' },
      { id: 'b4', x: 4, y: 2, len: 2, axis: 'v' },
      { id: 'b5', x: 1, y: 3, len: 2, axis: 'v' },
      { id: 'b6', x: 0, y: 2, len: 2, axis: 'v' },
      { id: 'b7', x: 5, y: 2, len: 3, axis: 'v' },
      { id: 'b8', x: 0, y: 4, len: 2, axis: 'v' },
      { id: 'b9', x: 4, y: 0, len: 2, axis: 'v' },
      { id: 'b10', x: 1, y: 5, len: 3, axis: 'h' },
      { id: 'b11', x: 4, y: 5, len: 2, axis: 'h' }
    ]
  },
  {
    id: 7,
    name: 'Deadbolt',
    sector: 2,
    par: 12,
    blocks: [
      { id: 'target', x: 0, y: 2, len: 2, axis: 'h', isTarget: true },
      { id: 'b1', x: 2, y: 4, len: 3, axis: 'h' },
      { id: 'b2', x: 3, y: 1, len: 2, axis: 'h' },
      { id: 'b3', x: 3, y: 3, len: 3, axis: 'h' },
      { id: 'b4', x: 0, y: 0, len: 2, axis: 'v' },
      { id: 'b5', x: 1, y: 1, len: 2, axis: 'h' },
      { id: 'b6', x: 1, y: 0, len: 3, axis: 'h' },
      { id: 'b7', x: 4, y: 5, len: 2, axis: 'h' },
      { id: 'b8', x: 5, y: 0, len: 3, axis: 'v' },
      { id: 'b9', x: 2, y: 5, len: 2, axis: 'h' },
      { id: 'b10', x: 2, y: 2, len: 2, axis: 'v' }
    ]
  },
  {
    id: 8,
    name: 'Switchyard',
    sector: 2,
    par: 14,
    blocks: [
      { id: 'target', x: 1, y: 2, len: 2, axis: 'h', isTarget: true },
      { id: 'b1', x: 4, y: 4, len: 2, axis: 'h' },
      { id: 'b2', x: 5, y: 2, len: 2, axis: 'v' },
      { id: 'b3', x: 0, y: 5, len: 2, axis: 'h' },
      { id: 'b4', x: 4, y: 2, len: 2, axis: 'v' },
      { id: 'b5', x: 2, y: 4, len: 2, axis: 'v' },
      { id: 'b6', x: 2, y: 1, len: 3, axis: 'h' },
      { id: 'b7', x: 2, y: 3, len: 2, axis: 'h' },
      { id: 'b8', x: 3, y: 4, len: 2, axis: 'v' },
      { id: 'b9', x: 0, y: 0, len: 2, axis: 'h' },
      { id: 'b10', x: 4, y: 0, len: 2, axis: 'h' },
      { id: 'b11', x: 2, y: 0, len: 2, axis: 'h' },
      { id: 'b12', x: 0, y: 3, len: 2, axis: 'h' }
    ]
  },
  {
    id: 9,
    name: 'Cipher Lane',
    sector: 2,
    par: 16,
    blocks: [
      { id: 'target', x: 0, y: 2, len: 2, axis: 'h', isTarget: true },
      { id: 'b1', x: 1, y: 3, len: 2, axis: 'h' },
      { id: 'b2', x: 1, y: 4, len: 3, axis: 'h' },
      { id: 'b3', x: 4, y: 4, len: 2, axis: 'v' },
      { id: 'b4', x: 0, y: 0, len: 2, axis: 'v' },
      { id: 'b5', x: 3, y: 3, len: 2, axis: 'h' },
      { id: 'b6', x: 0, y: 3, len: 2, axis: 'v' },
      { id: 'b7', x: 2, y: 0, len: 2, axis: 'h' },
      { id: 'b8', x: 2, y: 1, len: 2, axis: 'v' },
      { id: 'b9', x: 4, y: 0, len: 2, axis: 'h' },
      { id: 'b10', x: 1, y: 0, len: 2, axis: 'v' },
      { id: 'b11', x: 5, y: 3, len: 2, axis: 'v' }
    ]
  },
  {
    id: 10,
    name: 'Circuit Bind',
    sector: 2,
    par: 18,
    blocks: [
      { id: 'target', x: 0, y: 2, len: 2, axis: 'h', isTarget: true },
      { id: 'b1', x: 1, y: 0, len: 2, axis: 'v' },
      { id: 'b2', x: 3, y: 3, len: 2, axis: 'v' },
      { id: 'b3', x: 2, y: 0, len: 2, axis: 'v' },
      { id: 'b4', x: 0, y: 3, len: 2, axis: 'h' },
      { id: 'b5', x: 2, y: 5, len: 3, axis: 'h' },
      { id: 'b6', x: 4, y: 1, len: 2, axis: 'h' },
      { id: 'b7', x: 3, y: 1, len: 2, axis: 'v' },
      { id: 'b8', x: 1, y: 4, len: 2, axis: 'h' },
      { id: 'b9', x: 2, y: 2, len: 2, axis: 'v' },
      { id: 'b10', x: 3, y: 0, len: 2, axis: 'h' },
      { id: 'b11', x: 0, y: 4, len: 2, axis: 'v' },
      { id: 'b12', x: 4, y: 3, len: 2, axis: 'v' }
    ]
  },
  {
    id: 11,
    name: 'Anchor Point',
    sector: 3,
    par: 13,
    blocks: [
      { id: 'target', x: 2, y: 2, len: 2, axis: 'h', isTarget: true },
      { id: 'b1', x: 0, y: 2, len: 3, axis: 'v' },
      { id: 'b2', x: 0, y: 1, len: 2, axis: 'h' },
      { id: 'b3', x: 0, y: 5, len: 2, axis: 'h' },
      { id: 'b4', x: 1, y: 2, len: 2, axis: 'v' },
      { id: 'b5', x: 3, y: 0, len: 2, axis: 'v' },
      { id: 'b6', x: 4, y: 4, len: 2, axis: 'v' },
      { id: 'b7', x: 4, y: 2, len: 2, axis: 'v' },
      { id: 'b8', x: 2, y: 0, len: 2, axis: 'v' },
      { id: 'b9', x: 2, y: 5, len: 2, axis: 'h' },
      { id: 'b10', x: 4, y: 0, len: 2, axis: 'h' },
      { id: 'p1', x: 3, y: 3, len: 1, axis: 'p', isPillar: true }
    ]
  },
  {
    id: 12,
    name: 'Pillar Bypass',
    sector: 3,
    par: 15,
    blocks: [
      { id: 'target', x: 0, y: 2, len: 2, axis: 'h', isTarget: true },
      { id: 'b1', x: 4, y: 3, len: 2, axis: 'h' },
      { id: 'b2', x: 2, y: 0, len: 2, axis: 'h' },
      { id: 'b3', x: 0, y: 3, len: 2, axis: 'h' },
      { id: 'b4', x: 1, y: 4, len: 2, axis: 'h' },
      { id: 'b5', x: 2, y: 1, len: 2, axis: 'v' },
      { id: 'b6', x: 3, y: 2, len: 3, axis: 'v' },
      { id: 'b7', x: 1, y: 5, len: 3, axis: 'h' },
      { id: 'b8', x: 4, y: 0, len: 2, axis: 'v' },
      { id: 'b9', x: 0, y: 4, len: 2, axis: 'v' },
      { id: 'b10', x: 1, y: 0, len: 2, axis: 'v' },
      { id: 'p1', x: 4, y: 4, len: 1, axis: 'p', isPillar: true }
    ]
  },
  {
    id: 13,
    name: 'Iron Pin',
    sector: 3,
    par: 19,
    blocks: [
      { id: 'target', x: 0, y: 2, len: 2, axis: 'h', isTarget: true },
      { id: 'b1', x: 2, y: 4, len: 2, axis: 'v' },
      { id: 'b2', x: 1, y: 1, len: 2, axis: 'h' },
      { id: 'b3', x: 1, y: 3, len: 2, axis: 'v' },
      { id: 'b4', x: 3, y: 5, len: 2, axis: 'h' },
      { id: 'b5', x: 3, y: 2, len: 2, axis: 'v' },
      { id: 'b6', x: 3, y: 4, len: 2, axis: 'h' },
      { id: 'b7', x: 1, y: 0, len: 2, axis: 'h' },
      { id: 'b8', x: 0, y: 5, len: 2, axis: 'h' },
      { id: 'b9', x: 0, y: 0, len: 2, axis: 'v' },
      { id: 'b10', x: 5, y: 1, len: 2, axis: 'v' },
      { id: 'b11', x: 4, y: 1, len: 2, axis: 'v' },
      { id: 'b12', x: 2, y: 2, len: 2, axis: 'v' },
      { id: 'b13', x: 3, y: 0, len: 2, axis: 'v' },
      { id: 'p1', x: 5, y: 3, len: 1, axis: 'p', isPillar: true }
    ]
  },
  {
    id: 14,
    name: 'Twin Bolts',
    sector: 3,
    par: 19,
    blocks: [
      { id: 'target', x: 0, y: 2, len: 2, axis: 'h', isTarget: true },
      { id: 'b1', x: 5, y: 3, len: 3, axis: 'v' },
      { id: 'b2', x: 2, y: 5, len: 3, axis: 'h' },
      { id: 'b3', x: 4, y: 3, len: 2, axis: 'v' },
      { id: 'b4', x: 1, y: 0, len: 2, axis: 'v' },
      { id: 'b5', x: 1, y: 4, len: 2, axis: 'h' },
      { id: 'b6', x: 2, y: 0, len: 2, axis: 'h' },
      { id: 'b7', x: 0, y: 3, len: 2, axis: 'h' },
      { id: 'b8', x: 2, y: 1, len: 3, axis: 'h' },
      { id: 'b9', x: 0, y: 4, len: 2, axis: 'v' },
      { id: 'b10', x: 3, y: 3, len: 2, axis: 'v' },
      { id: 'b11', x: 2, y: 2, len: 2, axis: 'v' },
      { id: 'p1', x: 5, y: 1, len: 1, axis: 'p', isPillar: true },
      { id: 'p2', x: 4, y: 0, len: 1, axis: 'p', isPillar: true }
    ]
  },
  {
    id: 15,
    name: 'Split Matrix',
    sector: 3,
    par: 22,
    blocks: [
      { id: 'target', x: 1, y: 2, len: 2, axis: 'h', isTarget: true },
      { id: 'b1', x: 1, y: 3, len: 2, axis: 'h' },
      { id: 'b2', x: 0, y: 1, len: 3, axis: 'v' },
      { id: 'b3', x: 3, y: 4, len: 2, axis: 'h' },
      { id: 'b4', x: 5, y: 1, len: 2, axis: 'v' },
      { id: 'b5', x: 3, y: 5, len: 2, axis: 'h' },
      { id: 'b6', x: 0, y: 5, len: 2, axis: 'h' },
      { id: 'b7', x: 4, y: 0, len: 2, axis: 'h' },
      { id: 'b8', x: 3, y: 0, len: 3, axis: 'v' },
      { id: 'b9', x: 5, y: 3, len: 2, axis: 'v' },
      { id: 'b10', x: 2, y: 4, len: 2, axis: 'v' },
      { id: 'b11', x: 0, y: 0, len: 2, axis: 'h' },
      { id: 'p1', x: 4, y: 3, len: 1, axis: 'p', isPillar: true },
      { id: 'p2', x: 1, y: 1, len: 1, axis: 'p', isPillar: true }
    ]
  },
  {
    id: 16,
    name: 'Logic Vault',
    sector: 4,
    par: 24,
    blocks: [
      { id: 'target', x: 0, y: 2, len: 2, axis: 'h', isTarget: true },
      { id: 'b1', x: 2, y: 0, len: 2, axis: 'v' },
      { id: 'b2', x: 0, y: 5, len: 3, axis: 'h' },
      { id: 'b3', x: 1, y: 4, len: 2, axis: 'h' },
      { id: 'b4', x: 0, y: 3, len: 2, axis: 'v' },
      { id: 'b5', x: 4, y: 3, len: 2, axis: 'v' },
      { id: 'b6', x: 2, y: 2, len: 2, axis: 'v' },
      { id: 'b7', x: 5, y: 3, len: 2, axis: 'v' },
      { id: 'b8', x: 3, y: 1, len: 2, axis: 'h' },
      { id: 'b9', x: 3, y: 2, len: 2, axis: 'v' },
      { id: 'b10', x: 3, y: 4, len: 2, axis: 'v' },
      { id: 'b11', x: 0, y: 0, len: 2, axis: 'h' }
    ]
  },
  {
    id: 17,
    name: 'Firewall Core',
    sector: 4,
    par: 26,
    blocks: [
      { id: 'target', x: 0, y: 2, len: 2, axis: 'h', isTarget: true },
      { id: 'b1', x: 2, y: 0, len: 2, axis: 'v' },
      { id: 'b2', x: 0, y: 3, len: 2, axis: 'h' },
      { id: 'b3', x: 2, y: 5, len: 3, axis: 'h' },
      { id: 'b4', x: 3, y: 1, len: 2, axis: 'v' },
      { id: 'b5', x: 1, y: 4, len: 2, axis: 'h' },
      { id: 'b6', x: 0, y: 4, len: 2, axis: 'v' },
      { id: 'b7', x: 4, y: 3, len: 2, axis: 'v' },
      { id: 'b8', x: 2, y: 2, len: 2, axis: 'v' },
      { id: 'b9', x: 5, y: 3, len: 2, axis: 'v' },
      { id: 'b10', x: 0, y: 0, len: 2, axis: 'h' },
      { id: 'b11', x: 3, y: 3, len: 2, axis: 'v' },
      { id: 'b12', x: 4, y: 1, len: 2, axis: 'h' }
    ]
  },
  {
    id: 18,
    name: 'Core Lockdown',
    sector: 4,
    par: 26,
    blocks: [
      { id: 'target', x: 0, y: 2, len: 2, axis: 'h', isTarget: true },
      { id: 'b1', x: 2, y: 3, len: 2, axis: 'v' },
      { id: 'b2', x: 2, y: 1, len: 2, axis: 'h' },
      { id: 'b3', x: 4, y: 5, len: 2, axis: 'h' },
      { id: 'b4', x: 4, y: 4, len: 2, axis: 'h' },
      { id: 'b5', x: 0, y: 0, len: 2, axis: 'h' },
      { id: 'b6', x: 1, y: 5, len: 2, axis: 'h' },
      { id: 'b7', x: 0, y: 4, len: 2, axis: 'v' },
      { id: 'b8', x: 4, y: 1, len: 2, axis: 'v' },
      { id: 'b9', x: 3, y: 4, len: 2, axis: 'v' },
      { id: 'b10', x: 3, y: 3, len: 2, axis: 'h' },
      { id: 'b11', x: 5, y: 0, len: 2, axis: 'v' },
      { id: 'b12', x: 2, y: 0, len: 3, axis: 'h' },
      { id: 'b13', x: 0, y: 1, len: 2, axis: 'h' },
      { id: 'p1', x: 5, y: 3, len: 1, axis: 'p', isPillar: true }
    ]
  },
  {
    id: 19,
    name: 'Quantum Gridlock',
    sector: 4,
    par: 31,
    blocks: [
      { id: 'target', x: 2, y: 2, len: 2, axis: 'h', isTarget: true },
      { id: 'b1', x: 5, y: 1, len: 3, axis: 'v' },
      { id: 'b2', x: 1, y: 5, len: 3, axis: 'h' },
      { id: 'b3', x: 1, y: 1, len: 2, axis: 'v' },
      { id: 'b4', x: 0, y: 3, len: 2, axis: 'h' },
      { id: 'b5', x: 2, y: 1, len: 3, axis: 'h' },
      { id: 'b6', x: 0, y: 4, len: 2, axis: 'v' },
      { id: 'b7', x: 3, y: 3, len: 2, axis: 'v' },
      { id: 'b8', x: 2, y: 3, len: 2, axis: 'v' },
      { id: 'b9', x: 4, y: 4, len: 2, axis: 'h' },
      { id: 'b10', x: 4, y: 5, len: 2, axis: 'h' },
      { id: 'p1', x: 2, y: 0, len: 1, axis: 'p', isPillar: true },
      { id: 'p2', x: 4, y: 0, len: 1, axis: 'p', isPillar: true }
    ]
  },
  {
    id: 20,
    name: 'Omega Override',
    sector: 4,
    par: 36,
    blocks: [
      { id: 'target', x: 2, y: 2, len: 2, axis: 'h', isTarget: true },
      { id: 'b1', x: 5, y: 1, len: 3, axis: 'v' },
      { id: 'b2', x: 3, y: 5, len: 3, axis: 'h' },
      { id: 'b3', x: 1, y: 1, len: 2, axis: 'v' },
      { id: 'b4', x: 1, y: 3, len: 2, axis: 'h' },
      { id: 'b5', x: 2, y: 1, len: 3, axis: 'h' },
      { id: 'b6', x: 0, y: 3, len: 2, axis: 'v' },
      { id: 'b7', x: 3, y: 3, len: 2, axis: 'v' },
      { id: 'b8', x: 2, y: 4, len: 2, axis: 'v' },
      { id: 'b9', x: 4, y: 4, len: 2, axis: 'h' },
      { id: 'b10', x: 0, y: 1, len: 2, axis: 'v' },
      { id: 'p1', x: 2, y: 0, len: 1, axis: 'p', isPillar: true },
      { id: 'p2', x: 4, y: 0, len: 1, axis: 'p', isPillar: true }
    ]
  }
];
