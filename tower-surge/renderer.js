/* ============================================
   Tower Surge — Canvas Renderer (HiDPI)
   ============================================ */
window.TS = window.TS || {};

(function () {
  'use strict';

  var COLS = TS.Map.GRID_COLS, ROWS = TS.Map.GRID_ROWS, CS = TS.Map.CELL_SIZE;
  var LOGICAL_W = TS.Map.LOGICAL_W, LOGICAL_H = TS.Map.LOGICAL_H;
  var TYPES = TS.Entities.TOWER_TYPES;
  var ctx, canvas;
  var dpr = 1;

  function syncDpr() {
    if (!canvas) return;
    var nextDpr = Math.min(window.devicePixelRatio || 1, 2.5);
    var targetW = Math.round(LOGICAL_W * nextDpr);
    var targetH = Math.round(LOGICAL_H * nextDpr);
    if (dpr !== nextDpr || canvas.width !== targetW || canvas.height !== targetH) {
      dpr = nextDpr;
      canvas.width = targetW;
      canvas.height = targetH;
    }
  }

  function init(el) {
    canvas = el;
    ctx = el.getContext('2d');
    syncDpr();
  }

  /* ---- shape helpers ---- */
  function hexPath(cx, cy, r) {
    ctx.beginPath();
    for (var i = 0; i < 6; i++) {
      var a = (Math.PI / 3) * i - Math.PI / 6;
      var x = cx + r * Math.cos(a), y = cy + r * Math.sin(a);
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  function diamondPath(cx, cy, r) {
    ctx.beginPath();
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx + r, cy);
    ctx.lineTo(cx, cy + r);
    ctx.lineTo(cx - r, cy);
    ctx.closePath();
  }

  function circlePath(cx, cy, r) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
  }

  function crystalPath(cx, cy, r) {
    ctx.beginPath();
    for (var i = 0; i < 12; i++) {
      var a = (Math.PI / 6) * i - Math.PI / 2;
      var rad = i % 2 === 0 ? r : r * 0.52;
      var x = cx + rad * Math.cos(a), y = cy + rad * Math.sin(a);
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  function trianglePath(cx, cy, r) {
    ctx.beginPath();
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx + r * 0.866, cy + r * 0.5);
    ctx.lineTo(cx - r * 0.866, cy + r * 0.5);
    ctx.closePath();
  }

  function octagonPath(cx, cy, r) {
    ctx.beginPath();
    for (var i = 0; i < 8; i++) {
      var a = (Math.PI / 4) * i - Math.PI / 8;
      var x = cx + r * Math.cos(a), y = cy + r * Math.sin(a);
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  /** Draw the correct tower shape based on type. */
  function towerShapePath(type, cx, cy, r) {
    if (type === 'spark') diamondPath(cx, cy, r);
    else if (type === 'nova') circlePath(cx, cy, r);
    else if (type === 'cryo') crystalPath(cx, cy, r);
    else hexPath(cx, cy, r); // pulse = hex
  }

  /** Draw the correct enemy shape based on type. */
  function drawEnemyShape(type, cx, cy, s) {
    if (type === 'swarm') {
      trianglePath(cx, cy, s);
    } else if (type === 'titan') {
      octagonPath(cx, cy, s);
    } else if (type === 'phantom') {
      diamondPath(cx, cy, s);
    } else {
      ctx.beginPath();
      ctx.rect(cx - s, cy - s, s * 2, s * 2);
    }
  }

  /* ---- drawing functions ---- */
  function clear() {
    ctx.fillStyle = '#080c18';
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
  }

  function drawGrid() {
    ctx.strokeStyle = 'rgba(56,189,248,0.05)';
    ctx.lineWidth = 1;
    for (var x = 0; x <= COLS; x++) {
      ctx.beginPath(); ctx.moveTo(x * CS, 0); ctx.lineTo(x * CS, LOGICAL_H); ctx.stroke();
    }
    for (var y = 0; y <= ROWS; y++) {
      ctx.beginPath(); ctx.moveTo(0, y * CS); ctx.lineTo(LOGICAL_W, y * CS); ctx.stroke();
    }
  }

  function drawPath(pathCells, pathSegments, t) {
    for (var i = 0; i < pathCells.length; i++) {
      var c = pathCells[i], px = c.x * CS, py = c.y * CS;
      ctx.fillStyle = 'rgba(56,189,248,0.045)';
      ctx.fillRect(px + 1, py + 1, CS - 2, CS - 2);
      var g = 0.08 + Math.sin(t * 1.5 + c.x * 0.5 + c.y * 0.3) * 0.04;
      ctx.strokeStyle = 'rgba(6,214,160,' + g + ')';
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 1, py + 1, CS - 2, CS - 2);
    }

    // Subtle glowing conduit centerline + flowing directional chevrons
    if (pathSegments && pathSegments.length > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(6,214,160,0.12)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(pathSegments[0].ax, pathSegments[0].ay);
      for (var s = 0; s < pathSegments.length; s++) {
        ctx.lineTo(pathSegments[s].bx, pathSegments[s].by);
      }
      ctx.stroke();

      var spacing = 56;
      var offset = (t * 42) % spacing;
      ctx.strokeStyle = 'rgba(56,189,248,0.28)';
      ctx.lineWidth = 1.5;
      for (var k = 0; k < pathSegments.length; k++) {
        var seg = pathSegments[k];
        if (seg.length <= 0) continue;
        var angle = Math.atan2(seg.by - seg.ay, seg.bx - seg.ax);
        var ux = (seg.bx - seg.ax) / seg.length;
        var uy = (seg.by - seg.ay) / seg.length;
        for (var d = offset; d < seg.length - 10; d += spacing) {
          var cx = seg.ax + ux * d;
          var cy = seg.ay + uy * d;
          if (cx < 8 || cx > LOGICAL_W - 8 || cy < 8 || cy > LOGICAL_H - 8) continue;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(angle);
          ctx.beginPath();
          ctx.moveTo(-4, -4);
          ctx.lineTo(3, 0);
          ctx.lineTo(-4, 4);
          ctx.stroke();
          ctx.restore();
        }
      }
      ctx.restore();
    }
  }

  function drawBuildable(grid, placingType) {
    if (!placingType) return;
    for (var y = 0; y < ROWS; y++) {
      for (var x = 0; x < COLS; x++) {
        if (grid[y][x] === TS.Map.TILE_EMPTY) {
          ctx.fillStyle = 'rgba(6,214,160,0.04)';
          ctx.fillRect(x * CS + 2, y * CS + 2, CS - 4, CS - 4);
        }
      }
    }
  }

  function drawEndpoints(pathCells, t) {
    if (!pathCells || pathCells.length === 0) return;
    var firstCell = pathCells[0];
    var lastCell = pathCells[pathCells.length - 1];
    var spx = firstCell.x * CS + CS / 2;
    var spy = firstCell.y * CS + CS / 2;
    var cpx = lastCell.x * CS + CS / 2;
    var cpy = lastCell.y * CS + CS / 2;

    var dirAngle = 0;
    if (pathCells.length > 1) {
      dirAngle = Math.atan2(pathCells[1].y - firstCell.y, pathCells[1].x - firstCell.x);
    }

    // --- Spawn marker ---
    var spPulse = 0.5 + Math.sin(t * 3) * 0.3;
    ctx.strokeStyle = 'rgba(6,214,160,' + (spPulse * 0.5) + ')';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(spx, spy, 18 + Math.sin(t * 2) * 2, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(6,214,160,' + spPulse + ')';
    ctx.beginPath(); ctx.arc(spx, spy, 10, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#06d6a0'; ctx.lineWidth = 2; ctx.stroke();

    ctx.save();
    ctx.translate(spx, spy);
    ctx.rotate(dirAngle);
    ctx.fillStyle = '#06d6a0'; ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.moveTo(4, -4);
    ctx.lineTo(10, 0);
    ctx.lineTo(4, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.font = '700 9px "Orbitron",sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = '#06d6a0';
    var spLabelY = Math.min(LOGICAL_H - 8, spy + 28);
    ctx.fillText('SPAWN', spx, spLabelY);

    // --- Core marker ---
    var cpPulse = 0.5 + Math.sin(t * 2) * 0.3;
    ctx.strokeStyle = 'rgba(239,68,68,' + (cpPulse * 0.5) + ')';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cpx, cpy, 20 + Math.sin(t * 2.5) * 3, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(239,68,68,' + cpPulse + ')';
    ctx.beginPath(); ctx.arc(cpx, cpy, 12, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(cpx, cpy, 6, 0, Math.PI * 2); ctx.stroke();

    ctx.font = '700 10px "Orbitron",sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = '#ef4444';
    var coreLabelY = Math.max(14, cpy - 23);
    ctx.fillText('CORE', cpx, coreLabelY);
    ctx.font = '700 8px "Orbitron",sans-serif';
    ctx.fillStyle = 'rgba(239,68,68,0.75)';
    var defendLabelY = Math.min(LOGICAL_H - 6, cpy + 27);
    ctx.fillText('DEFEND', cpx, defendLabelY);
  }

  function drawTowers(towers, selected, t) {
    for (var i = 0; i < towers.length; i++) {
      var tw = towers[i], def = TYPES[tw.type];
      var cx = tw.x, cy = tw.y, bs = 14 + tw.level * 2;

      // Subtle permanent stasis ring for Cryo towers
      if (tw.isAura) {
        ctx.save();
        ctx.strokeStyle = 'rgba(56,189,248,0.14)';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 6]);
        ctx.beginPath(); ctx.arc(cx, cy, tw.range, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      ctx.save(); ctx.translate(cx, cy);

      // Glow ring
      var gs = bs + 4 + Math.sin(t * 3 + i) * 1.8;
      ctx.strokeStyle = def.glowColor; ctx.lineWidth = 2;
      towerShapePath(tw.type, 0, 0, gs); ctx.stroke();

      // Body
      ctx.fillStyle = def.color; ctx.globalAlpha = 0.9;
      towerShapePath(tw.type, 0, 0, bs); ctx.fill(); ctx.globalAlpha = 1;

      // Inner core
      ctx.fillStyle = '#0a0e1a';
      towerShapePath(tw.type, 0, 0, bs * 0.45); ctx.fill();

      if (tw.isAura) {
        // Spinning crystalline prism core for Cryo
        ctx.save();
        ctx.rotate(t * 1.4);
        ctx.strokeStyle = '#bae6fd';
        ctx.lineWidth = 1.5;
        diamondPath(0, 0, bs * 0.42);
        ctx.stroke();
        ctx.restore();
        ctx.fillStyle = tw.fireFlash > 0 ? '#ffffff' : '#bae6fd';
        ctx.beginPath(); ctx.arc(0, 0, 3.2, 0, Math.PI * 2); ctx.fill();
      } else {
        // Barrel
        ctx.save(); ctx.rotate(tw.angle);
        ctx.fillStyle = tw.fireFlash > 0 ? '#ffffff' : def.color;
        ctx.fillRect(0, -2, bs + 6, 4);
        if (tw.fireFlash > 0) {
          ctx.fillStyle = def.color;
          ctx.beginPath(); ctx.arc(bs + 7, 0, 3.5, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
      }

      // Level pips
      if (tw.level > 1) {
        var startX = -((tw.level - 1) * 5) / 2;
        for (var l = 0; l < tw.level; l++) {
          var dx = startX + l * 5;
          ctx.fillStyle = '#0a0e1a';
          ctx.beginPath(); ctx.arc(dx, bs * 0.68, 3, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = def.color;
          ctx.beginPath(); ctx.arc(dx, bs * 0.68, 2, 0, Math.PI * 2); ctx.fill();
        }
      }
      ctx.restore();

      // Selection ring
      if (tw === selected) {
        ctx.save();
        ctx.fillStyle = def.glowColor;
        ctx.globalAlpha = 0.07;
        ctx.beginPath(); ctx.arc(cx, cy, tw.range, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = 'rgba(255,255,255,0.6)';
        ctx.lineWidth = 1.5; ctx.setLineDash([5, 5]);
        ctx.beginPath(); ctx.arc(cx, cy, tw.range, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
    }
  }

  function drawEnemies(enemies, t) {
    for (var i = 0; i < enemies.length; i++) {
      var e = enemies[i]; if (!e.alive) continue;
      var cx = e.x, cy = e.y, s = e.size;
      var glitch = e.flashTimer > 0 ? (Math.random() - 0.5) * 4 : 0;

      // Chilled stasis ring when slowed by Cryo
      if (e.slowTimer > 0) {
        ctx.save();
        ctx.strokeStyle = 'rgba(56,189,248,0.75)';
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(cx, cy, s + 4, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }

      ctx.save(); ctx.translate(cx + glitch, cy);
      ctx.rotate(Math.sin(t * 8 + e.pathProgress * 0.2) * 0.1);
      ctx.shadowBlur = 8; ctx.shadowColor = e.slowTimer > 0 ? '#38bdf8' : e.color;
      ctx.fillStyle = e.flashTimer > 0 ? '#fff' : (e.slowTimer > 0 ? '#7dd3fc' : e.color);
      drawEnemyShape(e.type, 0, 0, s);
      ctx.fill();
      if (e.slowTimer > 0) {
        ctx.strokeStyle = e.color;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      drawEnemyShape(e.type, 0, 0, s * 0.55);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.restore();

      // HP bar
      if (e.hp < e.maxHp) {
        var bw = s * 2.5, bh = 3, bx = cx - bw / 2, by = cy - s - 7;
        ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fillRect(bx, by, bw, bh);
        var ratio = e.hp / e.maxHp;
        ctx.fillStyle = ratio > 0.5 ? '#06d6a0' : ratio > 0.25 ? '#facc15' : '#ef4444';
        ctx.fillRect(bx, by, bw * ratio, bh);
      }
    }
  }

  function drawProjectiles(projs) {
    for (var i = 0; i < projs.length; i++) {
      var p = projs[i]; if (!p.alive) continue;
      ctx.save();
      ctx.strokeStyle = p.color;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = p.towerType === 'nova' ? 3 : 2;
      ctx.beginPath();
      ctx.moveTo(p.prevX, p.prevY);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = p.color;
      ctx.shadowBlur = 8; ctx.shadowColor = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.towerType === 'nova' ? 4.2 : 3, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.restore();
    }
  }

  function drawParticles(parts) {
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i]; if (!p.alive) continue;
      var a = p.life / p.maxLife;
      ctx.globalAlpha = a; ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size * a, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawEffects(effects) {
    if (!effects || effects.length === 0) return;
    for (var i = 0; i < effects.length; i++) {
      var fx = effects[i]; if (!fx.alive) continue;
      var progress = 1 - fx.life / fx.maxLife;
      var r = fx.maxRadius * (0.2 + 0.8 * progress);
      var alpha = Math.max(0, fx.life / fx.maxLife);
      ctx.save();
      if (fx.kind === 'cryo') {
        ctx.fillStyle = fx.color;
        ctx.globalAlpha = alpha * 0.14;
        ctx.beginPath(); ctx.arc(fx.x, fx.y, r, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = fx.color;
        ctx.globalAlpha = alpha * 0.7;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(fx.x, fx.y, r, 0, Math.PI * 2); ctx.stroke();
      } else {
        ctx.strokeStyle = fx.color;
        ctx.globalAlpha = alpha * 0.85;
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(fx.x, fx.y, r, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawPlacementPreview(col, row, type, canPlace) {
    if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return;
    var px = col * CS, py = row * CS;
    ctx.fillStyle = canPlace ? 'rgba(6,214,160,0.12)' : 'rgba(239,68,68,0.12)';
    ctx.fillRect(px, py, CS, CS);
    ctx.strokeStyle = canPlace ? 'rgba(6,214,160,0.55)' : 'rgba(239,68,68,0.55)';
    ctx.lineWidth = 2; ctx.strokeRect(px, py, CS, CS);
    if (canPlace && type) {
      var def = TYPES[type], range = def.range * CS;
      var pos = TS.Map.gridToPixel(col, row);
      ctx.save();
      ctx.fillStyle = def.glowColor;
      ctx.globalAlpha = 0.06;
      ctx.beginPath(); ctx.arc(pos.x, pos.y, range, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 0.45;
      ctx.fillStyle = def.color;
      towerShapePath(type, pos.x, pos.y, 16);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = def.glowColor; ctx.lineWidth = 1.2; ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.arc(pos.x, pos.y, range, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
  }

  function drawCoreFlash(flash) {
    if (!flash || flash <= 0) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(239, 68, 68, ' + Math.min(0.65, flash * 0.65) + ')';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, LOGICAL_W - 8, LOGICAL_H - 8);
    ctx.restore();
  }

  /** Main render call. */
  function render(state, t) {
    syncDpr();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    clear();
    drawGrid();
    drawPath(state.pathCells, state.pathSegments, t);
    drawBuildable(state.grid, state.placingType);
    drawEndpoints(state.pathCells, t);
    drawEffects(state.effects);
    drawTowers(state.towers, state.selectedTower, t);
    drawEnemies(state.enemies, t);
    drawProjectiles(state.projectiles);
    drawParticles(state.particles);
    if (state.placingType && state.hoverCell) {
      var cp = TS.Map.canPlaceTower(state.grid, state.hoverCell.x, state.hoverCell.y);
      drawPlacementPreview(state.hoverCell.x, state.hoverCell.y, state.placingType, cp);
    }
    drawCoreFlash(state.coreFlash);
  }

  TS.Renderer = { init: init, resize: syncDpr, render: render };
})();
