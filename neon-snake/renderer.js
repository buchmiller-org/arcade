/**
 * Neon Snake — HiDPI Visual FX & Canvas Renderer
 * Exposed as window.NS.Renderer.
 *
 * Visual Features:
 *   - Fixed logical 600x600 arena (20x20 grid, 30px cells) scaled via devicePixelRatio
 *   - Smooth sub-tick segment interpolation (handling edge wraps and portal teleports cleanly)
 *   - Speed-reactive beat pulse grid illumination
 *   - Solid Walls hazard perimeter + armored neon interior barrier blocks
 *   - Portal Grid paired rotating vortex gates (Cyan & Violet pairs)
 *   - Food spawn-anticipation ripples + timed Overclock Gold & Phase Shield radial gauges
 *   - Radial spark particles, shockwave rings, floating score callouts, and damped trauma shake
 */
(function () {
  'use strict';

  const NS = (window.NS = window.NS || {});

  const GRID_COUNT = 20;
  const CELL = 30;
  const WORLD_SIZE = GRID_COUNT * CELL; // 600

  const C_BG = '#070a13';
  const C_HEAD = '#06d6a0';
  const C_TAIL = '#22c55e';
  const C_FOOD_A = '#f472b6';
  const C_FOOD_B = '#fb923c';
  const C_WALL = '#f43f5e';
  const C_GOLD = '#facc15';
  const C_SHIELD = '#38bdf8';
  const C_PARTICLE = ['#06d6a0', '#22c55e', '#38bdf8', '#a855f7', '#f472b6', '#facc15'];

  let particles = [];
  let shockwaves = [];
  let floatingTexts = [];
  let shakeTrauma = 0;
  let shakeTime = 0;
  let beatPulse = 0;

  function resetFX() {
    particles = [];
    shockwaves = [];
    floatingTexts = [];
    shakeTrauma = 0;
    beatPulse = 0;
  }

  function addShake(amount) {
    shakeTrauma = Math.min(1, shakeTrauma + (amount || 0.35));
  }

  function triggerBeatPulse(intensity) {
    beatPulse = Math.max(beatPulse, Math.min(1, intensity || 0.75));
  }

  function spawnBurst(x, y, palette, count, speedScale) {
    const cols = Array.isArray(palette) && palette.length ? palette : C_PARTICLE;
    const total = count || 18;
    const scale = speedScale || 1;
    for (let i = 0; i < total; i++) {
      const angle = (Math.PI * 2 * i) / total + (Math.random() - 0.5) * 0.45;
      const spd = (55 + Math.random() * 175) * scale;
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        r: 2 + Math.random() * 2.8,
        t: 0,
        life: 0.32 + Math.random() * 0.35,
        color: cols[Math.floor(Math.random() * cols.length)],
      });
    }
  }

  function spawnShockwave(x, y, color, maxR, life) {
    shockwaves.push({
      x,
      y,
      color: color || '#06d6a0',
      maxR: maxR || CELL * 2.2,
      t: 0,
      life: life || 0.42,
    });
  }

  function spawnFloatingText(x, y, text, color) {
    floatingTexts.push({
      x,
      y,
      text,
      color: color || '#ffffff',
      t: 0,
      life: 0.95,
    });
  }

  function stepFX(dt) {
    shakeTime += dt;
    if (shakeTrauma > 0) {
      shakeTrauma = Math.max(0, shakeTrauma - dt * 2.4);
    }
    if (beatPulse > 0) {
      beatPulse = Math.max(0, beatPulse - dt * 4.5);
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.t += dt;
      if (p.t >= p.life) {
        particles.splice(i, 1);
        continue;
      }
      const drag = Math.pow(0.06, dt);
      p.vx *= drag;
      p.vy *= drag;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const sw = shockwaves[i];
      sw.t += dt;
      if (sw.t >= sw.life) shockwaves.splice(i, 1);
    }

    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const ft = floatingTexts[i];
      ft.t += dt;
      if (ft.t >= ft.life) floatingTexts.splice(i, 1);
    }
  }

  function hexToRgba(hex, alpha) {
    const a = Math.max(0, Math.min(1, alpha));
    if (!hex || hex[0] !== '#') return 'rgba(6,214,160,' + a.toFixed(3) + ')';
    const clean = hex.slice(1);
    const num = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return 'rgba(' + r + ',' + g + ',' + b + ',' + a.toFixed(3) + ')';
  }

  function lerpColor(a, b, t) {
    const ar = parseInt(a.slice(1, 3), 16);
    const ag = parseInt(a.slice(3, 5), 16);
    const ab = parseInt(a.slice(5, 7), 16);
    const br = parseInt(b.slice(1, 3), 16);
    const bg = parseInt(b.slice(3, 5), 16);
    const bb = parseInt(b.slice(5, 7), 16);
    const rr = Math.round(ar + (br - ar) * t);
    const rg = Math.round(ag + (bg - ag) * t);
    const rb = Math.round(ab + (bb - ab) * t);
    return 'rgb(' + rr + ',' + rg + ',' + rb + ')';
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function drawGrid(ctx, mode, t) {
    const baseAlpha = 0.045 + beatPulse * 0.045;
    const gridColor =
      mode === 'walls'
        ? 'rgba(244, 63, 94, ' + (baseAlpha * 1.15).toFixed(3) + ')'
        : mode === 'blitz'
          ? 'rgba(250, 204, 21, ' + baseAlpha.toFixed(3) + ')'
          : mode === 'portal'
            ? 'rgba(168, 85, 247, ' + baseAlpha.toFixed(3) + ')'
            : 'rgba(56, 189, 248, ' + baseAlpha.toFixed(3) + ')';

    ctx.strokeStyle = gridColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < GRID_COUNT; i++) {
      const p = i * CELL;
      ctx.moveTo(p, 0);
      ctx.lineTo(p, WORLD_SIZE);
      ctx.moveTo(0, p);
      ctx.lineTo(WORLD_SIZE, p);
    }
    ctx.stroke();

    // Subtle intersection dots on every 4th cell
    const dotAlpha = 0.09 + beatPulse * 0.14;
    ctx.fillStyle =
      mode === 'walls'
        ? 'rgba(244, 63, 94, ' + dotAlpha.toFixed(3) + ')'
        : 'rgba(6, 214, 160, ' + dotAlpha.toFixed(3) + ')';
    for (let gx = 4; gx < GRID_COUNT; gx += 4) {
      for (let gy = 4; gy < GRID_COUNT; gy += 4) {
        const pulseR = 1.2 + Math.sin(t * 2.4 + gx + gy) * 0.35 + beatPulse * 0.6;
        ctx.beginPath();
        ctx.arc(gx * CELL, gy * CELL, pulseR, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawWallsAndObstacles(ctx, obstacles, t) {
    // Perimeter crimson hazard border
    ctx.save();
    ctx.strokeStyle = C_WALL;
    ctx.shadowColor = C_WALL;
    ctx.shadowBlur = 14 + Math.sin(t * 4) * 3;
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, WORLD_SIZE - 4, WORLD_SIZE - 4);

    // Subtle corner warning brackets
    ctx.fillStyle = 'rgba(244, 63, 94, 0.25)';
    const cLen = 18;
    ctx.fillRect(0, 0, cLen, 4);
    ctx.fillRect(0, 0, 4, cLen);
    ctx.fillRect(WORLD_SIZE - cLen, 0, cLen, 4);
    ctx.fillRect(WORLD_SIZE - 4, 0, 4, cLen);
    ctx.fillRect(0, WORLD_SIZE - 4, cLen, 4);
    ctx.fillRect(0, WORLD_SIZE - cLen, 4, cLen);
    ctx.fillRect(WORLD_SIZE - cLen, WORLD_SIZE - 4, cLen, 4);
    ctx.fillRect(WORLD_SIZE - 4, WORLD_SIZE - cLen, 4, cLen);
    ctx.restore();

    if (!obstacles || !obstacles.length) return;

    ctx.save();
    for (const ob of obstacles) {
      const x = ob.x * CELL + 2;
      const y = ob.y * CELL + 2;
      const size = CELL - 4;

      ctx.shadowColor = C_WALL;
      ctx.shadowBlur = 12;
      ctx.fillStyle = 'rgba(244, 63, 94, 0.2)';
      ctx.strokeStyle = C_WALL;
      ctx.lineWidth = 2;
      roundRect(ctx, x, y, size, size, 5);
      ctx.fill();
      ctx.stroke();

      // Inner X hazard detail
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(251, 113, 133, 0.55)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x + 6, y + 6);
      ctx.lineTo(x + size - 6, y + size - 6);
      ctx.moveTo(x + size - 6, y + 6);
      ctx.lineTo(x + 6, y + size - 6);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawPortals(ctx, portals, t) {
    if (!portals || !portals.length) return;
    for (let idx = 0; idx < portals.length; idx++) {
      const pair = portals[idx];
      const color = pair.color || (idx === 0 ? '#38bdf8' : '#a855f7');
      const endpoints = [pair.a, pair.b];

      for (const ep of endpoints) {
        const cx = ep.x * CELL + CELL / 2;
        const cy = ep.y * CELL + CELL / 2;
        const r = CELL * 0.42;

        ctx.save();
        // Radial vortex glow
        const halo = ctx.createRadialGradient(cx, cy, 2, cx, cy, r * 1.45);
        halo.addColorStop(0, hexToRgba('#ffffff', 0.65));
        halo.addColorStop(0.35, hexToRgba(color, 0.42));
        halo.addColorStop(1, hexToRgba(color, 0));
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(cx, cy, r * 1.45, 0, Math.PI * 2);
        ctx.fill();

        // Rotating dashed outer portal ring
        ctx.translate(cx, cy);
        ctx.rotate((idx % 2 === 0 ? 1 : -1) * t * 2.6);
        ctx.strokeStyle = color;
        ctx.shadowColor = color;
        ctx.shadowBlur = 12;
        ctx.lineWidth = 2.2;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();

        // Counter-rotating inner ring
        ctx.rotate((idx % 2 === 0 ? -1 : 1) * t * 4.2);
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.56, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  function drawFood(ctx, food, t) {
    if (!food) return;
    const fx = food.x * CELL + CELL / 2;
    const fy = food.y * CELL + CELL / 2;
    const foodR = CELL * 0.34;
    const pulse = 1 + Math.sin(t * 5.2) * 0.14 + beatPulse * 0.08;
    const foodColor = food.hue === 0 ? C_FOOD_A : C_FOOD_B;

    // Spawn anticipation ripple
    if (food.age < 0.38) {
      const k = food.age / 0.38;
      ctx.save();
      ctx.strokeStyle = hexToRgba(foodColor, (1 - k) * 0.7);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(fx, fy, foodR * (0.8 + k * 1.8), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    // Outer aura
    const aura = ctx.createRadialGradient(fx, fy, 1, fx, fy, foodR * 2.3 * pulse);
    aura.addColorStop(0, hexToRgba(foodColor, 0.55));
    aura.addColorStop(0.55, hexToRgba(foodColor, 0.14));
    aura.addColorStop(1, hexToRgba(foodColor, 0));
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(fx, fy, foodR * 2.3 * pulse, 0, Math.PI * 2);
    ctx.fill();

    // Solid neon orb
    ctx.shadowColor = foodColor;
    ctx.shadowBlur = 18 * pulse;
    ctx.fillStyle = foodColor;
    ctx.beginPath();
    ctx.arc(fx, fy, foodR * pulse, 0, Math.PI * 2);
    ctx.fill();

    // Specular core glint
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.beginPath();
    ctx.arc(fx - foodR * 0.25, fy - foodR * 0.25, foodR * 0.26, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawBonusOrb(ctx, bonusOrb, t) {
    if (!bonusOrb) return;
    const bx = bonusOrb.x * CELL + CELL / 2;
    const by = bonusOrb.y * CELL + CELL / 2;
    const isGold = bonusOrb.type === 'gold';
    const color = isGold ? C_GOLD : C_SHIELD;
    const frac = Math.max(0, Math.min(1, bonusOrb.ttl / bonusOrb.maxTtl));
    const blink = bonusOrb.ttl < 2.0 ? 0.5 + 0.5 * Math.sin(t * 22) : 1;
    const pulse = 1 + Math.sin(t * 7) * 0.1;

    ctx.save();
    ctx.globalAlpha = 0.45 + 0.55 * blink;

    // Outer radial countdown gauge
    ctx.strokeStyle = hexToRgba(color, 0.25);
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(bx, by, CELL * 0.45, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 10;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(bx, by, CELL * 0.45, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
    ctx.stroke();

    // Pickup core shape
    ctx.translate(bx, by);
    if (isGold) {
      ctx.rotate(t * 2.4);
      const r = CELL * 0.28 * pulse;
      ctx.fillStyle = C_GOLD;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(r * 0.85, 0);
      ctx.lineTo(0, r);
      ctx.lineTo(-r * 0.85, 0);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.3, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Phase Shield hexagon
      const r = CELL * 0.28 * pulse;
      ctx.fillStyle = hexToRgba(C_SHIELD, 0.32);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i - Math.PI / 2;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = C_SHIELD;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.32, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /**
   * Compute interpolated grid coordinates for segment i, handling edge wraps and portal teleports.
   * Returns { positions: [{x, y}], isWarp }.
   */
  function getInterpolatedPositions(curr, prev, alpha) {
    if (!prev || alpha >= 0.999) {
      return { positions: [{ x: curr.x, y: curr.y }], isWarp: false };
    }

    const dx = curr.x - prev.x;
    const dy = curr.y - prev.y;

    // Stationary segment (e.g., tail end on food growth)
    if (dx === 0 && dy === 0) {
      return { positions: [{ x: curr.x, y: curr.y }], isWarp: false };
    }

    const absDx = Math.abs(dx);
    const absDy = Math.abs(dy);

    // Non-adjacent teleport via portal: snap cleanly
    const isWrapX = absDx === GRID_COUNT - 1 && dy === 0;
    const isWrapY = absDy === GRID_COUNT - 1 && dx === 0;
    if ((absDx > 1 && !isWrapX) || (absDy > 1 && !isWrapY)) {
      return { positions: [{ x: curr.x, y: curr.y }], isWarp: true };
    }

    let ix = prev.x + dx * alpha;
    let iy = prev.y + dy * alpha;

    if (isWrapX) {
      const stepX = dx < 0 ? 1 : -1;
      ix = prev.x + stepX * alpha;
    }
    if (isWrapY) {
      const stepY = dy < 0 ? 1 : -1;
      iy = prev.y + stepY * alpha;
    }

    const positions = [{ x: ix, y: iy }];
    // Draw twin on opposite boundary during smooth screen-wrap transition
    if (ix < 0) positions.push({ x: ix + GRID_COUNT, y: iy });
    else if (ix > GRID_COUNT - 1) positions.push({ x: ix - GRID_COUNT, y: iy });

    if (iy < 0) positions.push({ x: ix, y: iy + GRID_COUNT });
    else if (iy > GRID_COUNT - 1) positions.push({ x: ix, y: iy - GRID_COUNT });

    return { positions, isWarp: false };
  }

  function drawHeadEyes(ctx, sx, sy, dir) {
    ctx.shadowBlur = 0;
    ctx.fillStyle = C_BG;
    const eyeR = CELL * 0.085;
    let e1x, e1y, e2x, e2y;
    if (dir.x === 1) {
      e1x = sx + CELL * 0.66;
      e1y = sy + CELL * 0.32;
      e2x = sx + CELL * 0.66;
      e2y = sy + CELL * 0.68;
    } else if (dir.x === -1) {
      e1x = sx + CELL * 0.34;
      e1y = sy + CELL * 0.32;
      e2x = sx + CELL * 0.34;
      e2y = sy + CELL * 0.68;
    } else if (dir.y === -1) {
      e1x = sx + CELL * 0.32;
      e1y = sy + CELL * 0.34;
      e2x = sx + CELL * 0.68;
      e2y = sy + CELL * 0.34;
    } else {
      e1x = sx + CELL * 0.32;
      e1y = sy + CELL * 0.66;
      e2x = sx + CELL * 0.68;
      e2y = sy + CELL * 0.66;
    }
    ctx.beginPath();
    ctx.arc(e1x, e1y, eyeR, 0, Math.PI * 2);
    ctx.arc(e2x, e2y, eyeR, 0, Math.PI * 2);
    ctx.fill();

    // Subtle white eye glint
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.beginPath();
    ctx.arc(e1x - 0.6, e1y - 0.6, eyeR * 0.35, 0, Math.PI * 2);
    ctx.arc(e2x - 0.6, e2y - 0.6, eyeR * 0.35, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawSnake(ctx, view, t) {
    const snake = view.snake;
    const prevSnake = view.prevSnake;
    const alpha = view.alpha;
    const dir = view.dir;
    const total = snake.length;
    const phaseFlicker =
      view.phaseGraceTimer > 0 ? 0.52 + 0.48 * Math.abs(Math.sin(t * 22)) : 1;

    for (let i = total - 1; i >= 0; i--) {
      const curr = snake[i];
      const prev = prevSnake ? prevSnake[Math.min(i, prevSnake.length - 1)] : curr;
      const frac = total > 1 ? 1 - i / (total - 1) : 1; // 0 = tail, 1 = head

      let headCol = C_HEAD;
      let tailCol = C_TAIL;
      if (view.combo >= 5) {
        headCol = '#facc15';
      } else if (view.shieldCharges > 0 && i === 0) {
        headCol = '#38bdf8';
      }
      const color = lerpColor(tailCol, headCol, frac);

      const { positions } = getInterpolatedPositions(curr, prev, alpha);
      const pad = CELL * (i === 0 ? 0.06 : 0.09);
      const r = CELL * (i === 0 ? 0.24 : 0.2);

      for (const pos of positions) {
        const sx = pos.x * CELL;
        const sy = pos.y * CELL;

        ctx.save();
        ctx.globalAlpha = phaseFlicker;
        ctx.shadowColor = color;
        ctx.shadowBlur = i === 0 ? 18 : 9;
        ctx.fillStyle = color;

        roundRect(ctx, sx + pad, sy + pad, CELL - pad * 2, CELL - pad * 2, r);
        ctx.fill();

        if (i === 0) {
          drawHeadEyes(ctx, sx, sy, dir);

          // Phase Shield protective energy ring around head
          if (view.shieldCharges > 0 || view.phaseGraceTimer > 0) {
            ctx.save();
            const cx = sx + CELL / 2;
            const cy = sy + CELL / 2;
            ctx.strokeStyle = view.phaseGraceTimer > 0 ? '#ffffff' : C_SHIELD;
            ctx.shadowColor = C_SHIELD;
            ctx.shadowBlur = 12;
            ctx.lineWidth = view.shieldCharges > 1 ? 2.4 : 1.7;
            ctx.setLineDash([6, 4]);
            ctx.lineDashOffset = -t * 28;
            ctx.beginPath();
            ctx.arc(cx, cy, CELL * 0.56, 0, Math.PI * 2);
            ctx.stroke();

            if (view.shieldCharges > 1) {
              ctx.setLineDash([]);
              ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
              ctx.lineWidth = 1.2;
              ctx.beginPath();
              ctx.arc(cx, cy, CELL * 0.68, 0, Math.PI * 2);
              ctx.stroke();
            }
            ctx.restore();
          }
        }
        ctx.restore();
      }
    }
  }

  function drawParticles(ctx) {
    if (!particles.length) return;
    ctx.save();
    for (const p of particles) {
      const k = p.t / p.life;
      const alpha = Math.max(0, 1 - k * k);
      ctx.fillStyle = hexToRgba(p.color, alpha);
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(0.5, p.r * (1 - 0.55 * k)), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawShockwaves(ctx) {
    if (!shockwaves.length) return;
    ctx.save();
    for (const sw of shockwaves) {
      const k = Math.min(1, sw.t / sw.life);
      const rad = 6 + sw.maxR * Math.pow(k, 0.6);
      const inv = 1 - k;
      ctx.strokeStyle = hexToRgba(sw.color, inv * 0.85);
      ctx.shadowColor = sw.color;
      ctx.shadowBlur = 14;
      ctx.lineWidth = 3 * inv + 0.5;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, rad, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawFloatingTexts(ctx) {
    if (!floatingTexts.length) return;
    ctx.save();
    ctx.font = '700 13px Orbitron, sans-serif';
    ctx.textAlign = 'center';
    for (const ft of floatingTexts) {
      const k = Math.min(1, ft.t / ft.life);
      ctx.globalAlpha = Math.max(0, 1 - k * k);
      ctx.fillStyle = ft.color;
      ctx.shadowColor = ft.color;
      ctx.shadowBlur = 8;
      ctx.fillText(ft.text, ft.x, ft.y - k * 28);
    }
    ctx.restore();
  }

  /**
   * Render the entire Neon Snake frame onto `ctx` using HiDPI scale.
   */
  function renderScene(ctx, canvas, scale, view) {
    const t = performance.now() / 1000;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = C_BG;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    let shakeX = 0;
    let shakeY = 0;
    if (shakeTrauma > 0.001) {
      const mag = shakeTrauma * shakeTrauma * 9;
      shakeX = Math.sin(shakeTime * 62) * mag + Math.cos(shakeTime * 97) * mag * 0.45;
      shakeY = Math.cos(shakeTime * 71) * mag + Math.sin(shakeTime * 83) * mag * 0.45;
    }

    ctx.setTransform(scale, 0, 0, scale, shakeX * scale, shakeY * scale);

    drawGrid(ctx, view.mode, t);

    if (view.mode === 'walls') {
      drawWallsAndObstacles(ctx, view.obstacles, t);
    }
    if (view.mode === 'portal') {
      drawPortals(ctx, view.portals, t);
    }

    drawFood(ctx, view.food, t);
    drawBonusOrb(ctx, view.bonusOrb, t);
    drawSnake(ctx, view, t);
    drawShockwaves(ctx);
    drawParticles(ctx);
    drawFloatingTexts(ctx);
  }

  NS.Renderer = {
    GRID_COUNT,
    CELL,
    WORLD_SIZE,
    resetFX,
    addShake,
    triggerBeatPulse,
    spawnBurst,
    spawnShockwave,
    spawnFloatingText,
    stepFX,
    renderScene,
  };
})();
