/**
 * Hex Conquest — HiDPI Canvas Renderer & Animation Engine
 * Logical WORLD: 900x760, pointy-top hex radius 4, HEX_SIZE 46.
 * Fixed 1/60 animation timestep for consistent motion across refresh rates.
 * Exposed as window.HexRenderer.
 */
(function () {
  'use strict';

  const WORLD = { width: 900, height: 760 };
  const CX = 450;
  const CY = 380;
  const HEX_SIZE = 46;
  const FRAME_DT = 1 / 60;

  const COLORS = {
    p1: '#06d6a0',
    p1Bright: '#5efcd2',
    p1Deep: '#046c52',
    p1Glow: 'rgba(6, 214, 160, 0.55)',
    p2: '#f472b6',
    p2Bright: '#f9a8d4',
    p2Deep: '#9d174d',
    p2Glow: 'rgba(244, 114, 182, 0.55)',
    relay: '#facc15',
    relayBright: '#fef08a',
    relayGlow: 'rgba(250, 204, 21, 0.5)',
    blue: '#38bdf8',
    violet: '#a855f7',
    bgHex: '#0d1527',
    bgHexBorder: 'rgba(148, 163, 184, 0.22)',
    voidFill: '#050814',
    voidBorder: 'rgba(168, 85, 247, 0.22)'
  };

  function playerColor(p) {
    return p === 1 ? COLORS.p1 : COLORS.p2;
  }

  function playerBright(p) {
    return p === 1 ? COLORS.p1Bright : COLORS.p2Bright;
  }

  function playerDeep(p) {
    return p === 1 ? COLORS.p1Deep : COLORS.p2Deep;
  }

  function createRenderer(canvas) {
    const ctx = canvas.getContext('2d');
    let dpr = 1;
    let time = 0;
    let rafId = 0;
    let lastTs = 0;
    let accumulator = 0;

    // External render view state supplied by game.js
    let view = {
      state: null,
      displayOwners: Object.create(null),
      displayShields: Object.create(null),
      cellPop: Object.create(null),
      expandTargets: new Set(),
      tacticalExpandTargets: new Set(),
      leapTargets: new Set(),
      selectedKey: null,
      hoveredKey: null,
      preview: null,
      interactive: true
    };

    // Active animations
    let particles = [];
    let rings = [];
    let beams = [];
    let floaters = [];
    let leapAnim = null;
    let shakeTime = 0;
    let shakeMag = 0;
    let scheduledWaveTimers = [];

    // Precomputed geometry cache for coords
    const geomCache = Object.create(null);

    function getGeom(key) {
      let g = geomCache[key];
      if (!g) {
        const { q, r } = window.HexMaps.parseKey(key);
        const pos = window.HexMaps.axialToPixel(q, r, CX, CY, HEX_SIZE);
        g = {
          q,
          r,
          x: pos.x,
          y: pos.y,
          outer: window.HexMaps.hexCorners(pos.x, pos.y, HEX_SIZE - 2.4),
          inner: window.HexMaps.hexCorners(pos.x, pos.y, HEX_SIZE - 8.5),
          core: window.HexMaps.hexCorners(pos.x, pos.y, HEX_SIZE - 15.5)
        };
        geomCache[key] = g;
      }
      return g;
    }

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(WORLD.width * dpr);
      canvas.height = Math.round(WORLD.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function syncFromState(state) {
      view.state = state;
      if (!state) return;
      for (let i = 0; i < state.playableKeys.length; i++) {
        const k = state.playableKeys[i];
        view.displayOwners[k] = state.cells[k].owner;
        view.displayShields[k] = state.cells[k].shielded;
        if (view.cellPop[k] === undefined) view.cellPop[k] = 1;
      }
    }

    function setView(patch) {
      Object.assign(view, patch);
    }

    function clearFX() {
      for (let i = 0; i < scheduledWaveTimers.length; i++) {
        clearTimeout(scheduledWaveTimers[i]);
      }
      scheduledWaveTimers = [];
      particles = [];
      rings = [];
      beams = [];
      floaters = [];
      leapAnim = null;
      shakeTime = 0;
      shakeMag = 0;
    }

    function addShake(mag, duration) {
      shakeMag = Math.max(shakeMag, mag);
      shakeTime = Math.max(shakeTime, duration);
    }

    function spawnBurst(x, y, color, count, speed) {
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const spd = (speed || 130) * (0.35 + Math.random() * 0.85);
        particles.push({
          x,
          y,
          vx: Math.cos(angle) * spd,
          vy: Math.sin(angle) * spd,
          life: 0,
          maxLife: 0.32 + Math.random() * 0.32,
          size: 2.2 + Math.random() * 3.0,
          color
        });
      }
    }

    function spawnRing(x, y, color, maxRadius, lineWidth, duration) {
      rings.push({
        x,
        y,
        color,
        maxRadius: maxRadius || HEX_SIZE * 1.45,
        lineWidth: lineWidth || 3,
        life: 0,
        maxLife: duration || 0.42
      });
    }

    function spawnFloater(x, y, text, color, scale) {
      floaters.push({
        x,
        y,
        vy: -42,
        text,
        color,
        scale: scale || 1,
        life: 0,
        maxLife: 0.92
      });
    }

    function playMoveAnimation(trace, targetState, onComplete) {
      // Cancel any stale scheduled wave callbacks
      for (let i = 0; i < scheduledWaveTimers.length; i++) {
        clearTimeout(scheduledWaveTimers[i]);
      }
      scheduledWaveTimers = [];

      const player = trace.player;
      const pColor = playerColor(player);
      const destG = getGeom(trace.to);

      // Update landing/source immediately for expand; animate leap orb first
      const startDelay = trace.type === 'leap' ? 165 : 0;

      if (trace.type === 'leap' && trace.from) {
        const srcG = getGeom(trace.from);
        view.displayOwners[trace.from] = 0;
        view.displayShields[trace.from] = false;
        leapAnim = {
          fromX: srcG.x,
          fromY: srcG.y,
          toX: destG.x,
          toY: destG.y,
          player,
          life: 0,
          maxLife: 0.165,
          trail: []
        };
        if (window.HexAudio) window.HexAudio.playLeap();
        spawnRing(srcG.x, srcG.y, pColor, HEX_SIZE * 1.0, 2.2, 0.28);
      } else {
        view.displayOwners[trace.to] = player;
        view.displayShields[trace.to] = targetState.cells[trace.to].shielded;
        view.cellPop[trace.to] = 0.01;
        spawnRing(destG.x, destG.y, pColor, HEX_SIZE * 1.28, 2.8, 0.34);
        spawnBurst(destG.x, destG.y, pColor, 10, 95);
        if (window.HexAudio) window.HexAudio.playExpand(player);
        if (trace.claimedRelayOnLanding) {
          spawnRing(destG.x, destG.y, COLORS.relay, HEX_SIZE * 1.65, 3.2, 0.5);
          spawnFloater(destG.x, destG.y - 26, 'RELAY +2', COLORS.relay, 1.05);
          if (window.HexAudio) window.HexAudio.playRelayClaim();
        }
      }

      const landTimer = setTimeout(() => {
        if (trace.type === 'leap') {
          leapAnim = null;
          view.displayOwners[trace.to] = player;
          view.displayShields[trace.to] = targetState.cells[trace.to].shielded;
          view.cellPop[trace.to] = 0.01;
          spawnRing(destG.x, destG.y, pColor, HEX_SIZE * 1.4, 3.2, 0.38);
          spawnBurst(destG.x, destG.y, pColor, 14, 130);
          if (trace.claimedRelayOnLanding) {
            spawnRing(destG.x, destG.y, COLORS.relay, HEX_SIZE * 1.7, 3.4, 0.52);
            spawnFloater(destG.x, destG.y - 28, 'RELAY +2', COLORS.relay, 1.08);
            if (window.HexAudio) window.HexAudio.playRelayClaim();
          }
        }

        const waveCount = trace.waves.length;
        if (waveCount === 0) {
          syncFromState(targetState);
          if (onComplete) onComplete();
          return;
        }

        const waveInterval = 135;
        for (let wi = 0; wi < waveCount; wi++) {
          const wave = trace.waves[wi];
          const wt = setTimeout(() => {
            // Render Pincer laser beams
            for (let b = 0; b < wave.beams.length; b++) {
              const bm = wave.beams[b];
              const g1 = getGeom(bm.from);
              const g2 = getGeom(bm.to);
              beams.push({
                x1: g1.x,
                y1: g1.y,
                x2: g2.x,
                y2: g2.y,
                color: pColor,
                life: 0,
                maxLife: 0.42
              });
            }

            // Captures
            let hasPincer = false;
            for (let ci = 0; ci < wave.captures.length; ci++) {
              const cap = wave.captures[ci];
              const cg = getGeom(cap.key);
              view.displayOwners[cap.key] = player;
              view.displayShields[cap.key] = targetState.cells[cap.key].shielded;
              view.cellPop[cap.key] = 0.01;
              if (cap.reason === 'pincer' || cap.reason === 'both') hasPincer = true;

              spawnRing(cg.x, cg.y, cap.isRelay ? COLORS.relay : pColor, HEX_SIZE * 1.45, 3, 0.42);
              spawnBurst(cg.x, cg.y, cap.isRelay ? COLORS.relay : pColor, cap.isRelay ? 18 : 12, 135);

              if (cap.overpowered) {
                spawnFloater(cg.x, cg.y - 26, 'OVERPOWERED!', COLORS.relay, 1.12);
              } else if (cap.isRelay) {
                spawnFloater(cg.x, cg.y - 26, 'RELAY SEIZED!', COLORS.relay, 1.1);
              }
            }

            // Shield breaks
            for (let si = 0; si < wave.shieldBreaks.length; si++) {
              const sb = wave.shieldBreaks[si];
              const sg = getGeom(sb.key);
              view.displayShields[sb.key] = false;
              spawnRing(sg.x, sg.y, COLORS.relay, HEX_SIZE * 1.55, 3.6, 0.46);
              spawnBurst(sg.x, sg.y, COLORS.relay, 16, 155);
              spawnFloater(sg.x, sg.y - 24, 'SHIELD CRACKED', COLORS.relayBright, 0.96);
            }

            // Wave audio & summary callout
            if (wave.captures.length > 0 && window.HexAudio) {
              window.HexAudio.playCapture(wave.waveIndex, wave.captures.length, hasPincer);
            }
            if (wave.shieldBreaks.length > 0 && window.HexAudio) {
              window.HexAudio.playShieldBreak();
            }

            if (wave.captures.length > 0) {
              const anchor = getGeom(wave.captures[0].key);
              if (wave.waveIndex >= 1) {
                spawnFloater(anchor.x, anchor.y - 10, `CHAIN ×${wave.waveIndex + 1}!`, COLORS.relay, 1.18);
                addShake(4.2, 0.16);
              } else if (wave.captures.length >= 2) {
                const label = hasPincer ? `PINCER +${wave.captures.length}` : `SURROUND +${wave.captures.length}`;
                spawnFloater(anchor.x, anchor.y - 10, label, playerBright(player), 1.05);
                addShake(2.8, 0.11);
              } else if (wave.captures[0].reason === 'surround') {
                spawnFloater(anchor.x, anchor.y - 10, 'ENCIRCLE!', playerBright(player), 0.96);
              } else if (wave.captures[0].reason === 'pincer' && !wave.captures[0].isRelay) {
                spawnFloater(anchor.x, anchor.y - 10, 'PINCER!', playerBright(player), 0.96);
              }
            }
          }, wi * waveInterval);
          scheduledWaveTimers.push(wt);
        }

        const doneTimer = setTimeout(() => {
          syncFromState(targetState);
          if (trace.relayLockTriggered && window.HexAudio) {
            window.HexAudio.playRelayWarning();
          }
          if (onComplete) onComplete();
        }, (waveCount - 1) * waveInterval + 220);
        scheduledWaveTimers.push(doneTimer);
      }, startDelay);
      scheduledWaveTimers.push(landTimer);
    }

    function hitTest(clientX, clientY) {
      if (!view.state) return null;
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;
      const lx = ((clientX - rect.left) / rect.width) * WORLD.width;
      const ly = ((clientY - rect.top) / rect.height) * WORLD.height;
      const axial = window.HexMaps.pixelToAxial(lx, ly, CX, CY, HEX_SIZE);
      const key = window.HexMaps.keyOf(axial.q, axial.r);
      const cell = view.state.cells[key];
      if (!cell || cell.isVoid) return null;
      return key;
    }

    function tracePoly(pts) {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < 6; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      ctx.closePath();
    }

    function step(dt) {
      time += dt;

      if (shakeTime > 0) {
        shakeTime = Math.max(0, shakeTime - dt);
        if (shakeTime === 0) shakeMag = 0;
      }

      // Cell pop spring
      const keys = Object.keys(view.cellPop);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        if (view.cellPop[k] < 1) {
          view.cellPop[k] = Math.min(1, view.cellPop[k] + dt * 5.8);
        }
      }

      // Leap orb
      if (leapAnim) {
        leapAnim.life = Math.min(leapAnim.maxLife, leapAnim.life + dt);
        const t = leapAnim.life / leapAnim.maxLife;
        const ease = 1 - Math.pow(1 - t, 3);
        const midX = (leapAnim.fromX + leapAnim.toX) * 0.5;
        const midY = (leapAnim.fromY + leapAnim.toY) * 0.5 - 38;
        const inv = 1 - ease;
        const x = inv * inv * leapAnim.fromX + 2 * inv * ease * midX + ease * ease * leapAnim.toX;
        const y = inv * inv * leapAnim.fromY + 2 * inv * ease * midY + ease * ease * leapAnim.toY;
        leapAnim.trail.push({ x, y, life: 0 });
        if (leapAnim.trail.length > 10) leapAnim.trail.shift();
      }

      // Particles
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          particles.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.92;
        p.vy *= 0.92;
      }

      // Rings
      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i];
        r.life += dt;
        if (r.life >= r.maxLife) rings.splice(i, 1);
      }

      // Beams
      for (let i = beams.length - 1; i >= 0; i--) {
        const b = beams[i];
        b.life += dt;
        if (b.life >= b.maxLife) beams.splice(i, 1);
      }

      // Floaters
      for (let i = floaters.length - 1; i >= 0; i--) {
        const f = floaters[i];
        f.life += dt;
        if (f.life >= f.maxLife) {
          floaters.splice(i, 1);
          continue;
        }
        f.y += f.vy * dt;
        f.vy *= 0.94;
      }
    }

    function drawAmbientBackdrop() {
      const grad = ctx.createRadialGradient(CX, CY, 30, CX, CY, 420);
      grad.addColorStop(0, 'rgba(56, 189, 248, 0.08)');
      grad.addColorStop(0.5, 'rgba(168, 85, 247, 0.05)');
      grad.addColorStop(1, 'rgba(6, 10, 22, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, WORLD.width, WORLD.height);

      // Subtle outer framing hexagon ring
      const frame = window.HexMaps.hexCorners(CX, CY, HEX_SIZE * 8.25);
      ctx.save();
      ctx.translate(CX, CY);
      ctx.rotate(Math.PI / 6);
      ctx.translate(-CX, -CY);
      tracePoly(frame);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.07)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([8, 8]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    function drawVoidHex(g) {
      tracePoly(g.outer);
      ctx.fillStyle = COLORS.voidFill;
      ctx.fill();
      ctx.strokeStyle = COLORS.voidBorder;
      ctx.lineWidth = 1.4;
      ctx.stroke();

      tracePoly(g.inner);
      ctx.strokeStyle = 'rgba(168, 85, 247, 0.14)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Subtle cross-rift marks
      const pulse = 0.16 + 0.08 * Math.sin(time * 2.0 + g.q * 0.9 + g.r * 1.1);
      ctx.strokeStyle = `rgba(168, 85, 247, ${pulse.toFixed(3)})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(g.x - 10, g.y - 10);
      ctx.lineTo(g.x + 10, g.y + 10);
      ctx.moveTo(g.x + 10, g.y - 10);
      ctx.lineTo(g.x - 10, g.y + 10);
      ctx.stroke();
    }

    function drawRelayEmblem(x, y, owner, shielded) {
      ctx.save();
      // Rotating outer Energy Shield ring when shielded
      if (shielded) {
        const rot = time * 0.85;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot);
        ctx.beginPath();
        ctx.arc(0, 0, HEX_SIZE - 11, 0, Math.PI * 2);
        ctx.strokeStyle = COLORS.relay;
        ctx.lineWidth = 2.4;
        ctx.setLineDash([7, 5]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      } else if (owner !== 0) {
        // Cracked unshielded indicator ring
        const flicker = 0.4 + 0.25 * Math.sin(time * 7);
        ctx.beginPath();
        ctx.arc(x, y, HEX_SIZE - 11, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(250, 204, 21, ${flicker.toFixed(3)})`;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([3, 7]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Inner diamond beacon
      const r = owner === 0 ? 11.5 : 8.5;
      ctx.beginPath();
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r * 0.82, y);
      ctx.lineTo(x, y + r);
      ctx.lineTo(x - r * 0.82, y);
      ctx.closePath();
      ctx.fillStyle = owner === 0
        ? `rgba(250, 204, 21, ${(0.22 + 0.08 * Math.sin(time * 3)).toFixed(3)})`
        : 'rgba(254, 240, 138, 0.9)';
      ctx.fill();
      ctx.strokeStyle = owner === 0 ? COLORS.relay : '#78350f';
      ctx.lineWidth = owner === 0 ? 1.8 : 1.1;
      ctx.stroke();

      if (owner === 0) {
        ctx.fillStyle = COLORS.relayBright;
        ctx.font = '700 9px Orbitron, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('+2', x, y + 0.5);
      }
      ctx.restore();
    }

    function drawHexCell(cell) {
      const g = getGeom(cell.key);
      if (cell.isVoid) {
        drawVoidHex(g);
        return;
      }

      const owner = view.displayOwners[cell.key] || 0;
      const shielded = Boolean(view.displayShields[cell.key]);
      const isSelected = view.selectedKey === cell.key;
      const isHovered = view.hoveredKey === cell.key;
      const isExpand = view.interactive && view.expandTargets.has(cell.key);
      const isTacticalExpand = view.interactive && view.tacticalExpandTargets.has(cell.key);
      const isLeapTarget = view.interactive && view.leapTargets.has(cell.key);
      const currentPlayer = view.state ? view.state.currentPlayer : 1;

      const pop = view.cellPop[cell.key] !== undefined ? view.cellPop[cell.key] : 1;
      const scale = pop < 1 ? (0.72 + 0.34 * Math.sin(pop * Math.PI * 0.72)) : 1;

      // Base playable slot
      tracePoly(g.outer);
      if (cell.isRelay && owner === 0) {
        const rg = ctx.createRadialGradient(g.x, g.y, 4, g.x, g.y, HEX_SIZE);
        rg.addColorStop(0, 'rgba(250, 204, 21, 0.2)');
        rg.addColorStop(1, '#12192c');
        ctx.fillStyle = rg;
      } else {
        ctx.fillStyle = COLORS.bgHex;
      }
      ctx.fill();

      ctx.strokeStyle = cell.isRelay
        ? 'rgba(250, 204, 21, 0.72)'
        : COLORS.bgHexBorder;
      ctx.lineWidth = cell.isRelay ? 2.1 : 1.2;
      ctx.stroke();

      // Expand hint glow on empty adjacent hexes
      if (isExpand && !view.selectedKey && owner === 0) {
        const pulse = 0.24 + 0.14 * Math.sin(time * 4.2 + g.q * 0.5);
        tracePoly(g.outer);
        ctx.strokeStyle = currentPlayer === 1
          ? `rgba(6, 214, 160, ${(pulse + 0.28).toFixed(3)})`
          : `rgba(244, 114, 182, ${(pulse + 0.28).toFixed(3)})`;
        ctx.lineWidth = isTacticalExpand ? 2.2 : 1.4;
        ctx.stroke();

        if (!cell.isRelay) {
          ctx.beginPath();
          ctx.arc(g.x, g.y, isTacticalExpand ? 4.8 : 3.2, 0, Math.PI * 2);
          ctx.fillStyle = isTacticalExpand
            ? COLORS.relay
            : (currentPlayer === 1 ? 'rgba(6, 214, 160, 0.65)' : 'rgba(244, 114, 182, 0.65)');
          ctx.fill();
        } else if (isTacticalExpand) {
          ctx.beginPath();
          ctx.arc(g.x, g.y - 20, 3.6, 0, Math.PI * 2);
          ctx.fillStyle = COLORS.relay;
          ctx.fill();
        }
      }

      // Leap landing ring
      if (isLeapTarget && owner === 0) {
        const pulse = 0.5 + 0.35 * Math.sin(time * 5.2 + g.r * 0.7);
        tracePoly(g.outer);
        ctx.fillStyle = currentPlayer === 1
          ? `rgba(56, 189, 248, ${(0.08 + 0.08 * pulse).toFixed(3)})`
          : `rgba(244, 114, 182, ${(0.08 + 0.08 * pulse).toFixed(3)})`;
        ctx.fill();
        ctx.strokeStyle = currentPlayer === 1
          ? `rgba(56, 189, 248, ${(0.45 + 0.4 * pulse).toFixed(3)})`
          : `rgba(250, 204, 21, ${(0.45 + 0.4 * pulse).toFixed(3)})`;
        ctx.lineWidth = 2.1;
        ctx.setLineDash([6, 4]);
        ctx.stroke();
        ctx.setLineDash([]);

        if (!cell.isRelay) {
          ctx.beginPath();
          ctx.arc(g.x, g.y, 4.2, 0, Math.PI * 2);
          ctx.fillStyle = isTacticalExpand ? COLORS.relay : COLORS.blue;
          ctx.fill();
        }
      }

      // Relay base emblem if empty
      if (cell.isRelay && owner === 0) {
        drawRelayEmblem(g.x, g.y, 0, false);
      }

      // Occupied Node
      if (owner === 1 || owner === 2) {
        ctx.save();
        ctx.translate(g.x, g.y);
        ctx.scale(scale, scale);
        ctx.translate(-g.x, -g.y);

        // Soft outer glow under piece
        const glow = ctx.createRadialGradient(g.x, g.y, 6, g.x, g.y, HEX_SIZE);
        glow.addColorStop(0, owner === 1 ? 'rgba(6, 214, 160, 0.34)' : 'rgba(244, 114, 182, 0.34)');
        glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(g.x, g.y, HEX_SIZE, 0, Math.PI * 2);
        ctx.fill();

        // Beveled hex body
        const bodyGrad = ctx.createLinearGradient(g.x - 24, g.y - 30, g.x + 24, g.y + 30);
        bodyGrad.addColorStop(0, playerBright(owner));
        bodyGrad.addColorStop(0.45, playerColor(owner));
        bodyGrad.addColorStop(1, playerDeep(owner));

        tracePoly(g.inner);
        ctx.fillStyle = bodyGrad;
        ctx.fill();
        ctx.strokeStyle = cell.isRelay ? COLORS.relay : 'rgba(255, 255, 255, 0.35)';
        ctx.lineWidth = cell.isRelay ? 2.4 : 1.3;
        ctx.stroke();

        // Recessed luminous core
        tracePoly(g.core);
        ctx.fillStyle = 'rgba(7, 12, 26, 0.42)';
        ctx.fill();
        ctx.strokeStyle = owner === 1
          ? 'rgba(94, 252, 210, 0.5)'
          : 'rgba(249, 168, 212, 0.5)';
        ctx.lineWidth = 1.1;
        ctx.stroke();

        if (cell.isRelay) {
          drawRelayEmblem(g.x, g.y, owner, shielded);
        } else {
          // Small central energy dot
          ctx.beginPath();
          ctx.arc(g.x, g.y, 4.6, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
          ctx.fill();
        }

        ctx.restore();
      }

      // Selected leap source ring
      if (isSelected) {
        const pulse = 0.72 + 0.28 * Math.sin(time * 7);
        tracePoly(g.outer);
        ctx.strokeStyle = `rgba(250, 204, 21, ${pulse.toFixed(3)})`;
        ctx.lineWidth = 3.2;
        ctx.stroke();
      } else if (isHovered && view.interactive && owner === currentPlayer && !view.selectedKey) {
        // Hovering own piece suggests it can Flank Leap
        tracePoly(g.outer);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
        ctx.lineWidth = 2.0;
        ctx.stroke();
      }
    }

    function drawLastMoveIndicator() {
      const lm = view.state && view.state.lastMove;
      if (!lm) return;

      const col = lm.player === 1 ? 'rgba(94, 252, 210, 0.65)' : 'rgba(249, 168, 212, 0.65)';
      if (lm.type === 'leap' && lm.from) {
        const g1 = getGeom(lm.from);
        const g2 = getGeom(lm.to);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(g1.x, g1.y);
        const mx = (g1.x + g2.x) * 0.5;
        const my = (g1.y + g2.y) * 0.5 - 24;
        ctx.quadraticCurveTo(mx, my, g2.x, g2.y);
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.8;
        ctx.setLineDash([4, 5]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      const destG = getGeom(lm.to);
      ctx.save();
      tracePoly(destG.outer);
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.restore();
    }

    function drawHoverPreview() {
      const pv = view.preview;
      if (!pv || !view.interactive || !view.hoveredKey) return;

      const trace = pv.trace;
      const player = trace.player;
      const pColor = playerColor(player);
      const destG = getGeom(trace.to);

      // Curved leap arc preview
      if (trace.type === 'leap' && trace.from) {
        const srcG = getGeom(trace.from);
        const mx = (srcG.x + destG.x) * 0.5;
        const my = (srcG.y + destG.y) * 0.5 - 38;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(srcG.x, srcG.y);
        ctx.quadraticCurveTo(mx, my, destG.x, destG.y);
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
        ctx.lineWidth = 2.6;
        ctx.setLineDash([7, 5]);
        ctx.lineDashOffset = -time * 40;
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      // Ghost hex node at landing target
      ctx.save();
      tracePoly(destG.inner);
      ctx.fillStyle = player === 1 ? 'rgba(6, 214, 160, 0.36)' : 'rgba(244, 114, 182, 0.36)';
      ctx.fill();
      ctx.strokeStyle = playerBright(player);
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.restore();

      // Preview pincer beams & capture target rings
      for (let wi = 0; wi < trace.waves.length; wi++) {
        const wave = trace.waves[wi];
        const isChain = wi >= 1;

        for (let bi = 0; bi < wave.beams.length; bi++) {
          const bm = wave.beams[bi];
          const g1 = getGeom(bm.from);
          const g2 = getGeom(bm.to);
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(g1.x, g1.y);
          ctx.lineTo(g2.x, g2.y);
          ctx.strokeStyle = isChain ? 'rgba(250, 204, 21, 0.72)' : playerBright(player);
          ctx.lineWidth = isChain ? 3 : 4.2;
          ctx.setLineDash([6, 4]);
          ctx.lineDashOffset = -time * 52;
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }

        for (let ci = 0; ci < wave.captures.length; ci++) {
          const cap = wave.captures[ci];
          const cg = getGeom(cap.key);
          ctx.save();
          tracePoly(cg.outer);
          ctx.strokeStyle = isChain ? COLORS.relay : '#ffffff';
          ctx.lineWidth = isChain ? 2.6 : 3.0;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(cg.x, cg.y, 13, 0, Math.PI * 2);
          ctx.fillStyle = isChain ? 'rgba(250, 204, 21, 0.25)' : 'rgba(255, 255, 255, 0.2)';
          ctx.fill();
          ctx.strokeStyle = isChain ? COLORS.relay : playerBright(player);
          ctx.lineWidth = 1.8;
          ctx.stroke();

          ctx.fillStyle = '#ffffff';
          ctx.font = '800 10px Orbitron, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(isChain ? `×${wi + 1}` : (cap.reason === 'both' ? '⚡' : '↻'), cg.x, cg.y + 0.5);
          ctx.restore();
        }

        for (let si = 0; si < wave.shieldBreaks.length; si++) {
          const sb = wave.shieldBreaks[si];
          const sg = getGeom(sb.key);
          ctx.save();
          ctx.beginPath();
          ctx.arc(sg.x, sg.y, HEX_SIZE - 10, 0, Math.PI * 2);
          ctx.strokeStyle = '#fb923c';
          ctx.lineWidth = 3.0;
          ctx.setLineDash([4, 4]);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = COLORS.relayBright;
          ctx.font = '800 9px Orbitron, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('BRK', sg.x, sg.y);
          ctx.restore();
        }
      }

      // Summary floating preview badge above hovered target
      const badges = [];
      if (trace.totalCaptures > 0) {
        if (trace.waveCount >= 2) badges.push(`CHAIN ×${trace.waveCount} (+${trace.totalCaptures})`);
        else badges.push(`FLANK +${trace.totalCaptures}`);
      }
      if (trace.totalShieldBreaks > 0) badges.push('CRACK SHIELD');
      if (trace.claimedRelayOnLanding) badges.push('RELAY +2');
      if (pv.winner === player) badges.push('WIN!');

      if (badges.length > 0) {
        const text = badges.join(' · ');
        ctx.save();
        ctx.font = '700 11px Orbitron, sans-serif';
        const w = ctx.measureText(text).width + 18;
        const bx = Math.max(12, Math.min(WORLD.width - w - 12, destG.x - w * 0.5));
        const by = Math.max(10, destG.y - HEX_SIZE - 26);

        ctx.fillStyle = 'rgba(7, 11, 24, 0.92)';
        ctx.strokeStyle = trace.waveCount >= 2 || pv.winner === player ? COLORS.relay : pColor;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(bx, by, w, 24, 6);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = trace.waveCount >= 2 || pv.winner === player ? COLORS.relayBright : '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, bx + w * 0.5, by + 12.5);
        ctx.restore();
      }
    }

    function drawFX() {
      // Leap orb & trail
      if (leapAnim) {
        const pColor = playerColor(leapAnim.player);
        for (let i = 0; i < leapAnim.trail.length; i++) {
          const pt = leapAnim.trail[i];
          const a = (i + 1) / leapAnim.trail.length;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 4 + a * 12, 0, Math.PI * 2);
          ctx.fillStyle = pColor;
          ctx.globalAlpha = a * 0.45;
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        if (leapAnim.trail.length > 0) {
          const head = leapAnim.trail[leapAnim.trail.length - 1];
          ctx.beginPath();
          ctx.arc(head.x, head.y, 18, 0, Math.PI * 2);
          ctx.fillStyle = playerBright(leapAnim.player);
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }

      // Beams
      for (let i = 0; i < beams.length; i++) {
        const b = beams[i];
        const a = 1 - b.life / b.maxLife;
        ctx.save();
        ctx.globalAlpha = a;
        ctx.beginPath();
        ctx.moveTo(b.x1, b.y1);
        ctx.lineTo(b.x2, b.y2);
        ctx.strokeStyle = b.color;
        ctx.lineWidth = 10 * a;
        ctx.lineCap = 'round';
        ctx.stroke();

        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3 * a;
        ctx.stroke();
        ctx.restore();
      }

      // Shockwave rings
      for (let i = 0; i < rings.length; i++) {
        const r = rings[i];
        const t = r.life / r.maxLife;
        const rad = HEX_SIZE * 0.4 + r.maxRadius * (1 - Math.pow(1 - t, 3));
        ctx.save();
        ctx.globalAlpha = 1 - t;
        ctx.beginPath();
        ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
        ctx.strokeStyle = r.color;
        ctx.lineWidth = r.lineWidth * (1 - t * 0.6);
        ctx.stroke();
        ctx.restore();
      }

      // Particles
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const a = 1 - p.life / p.maxLife;
        ctx.save();
        ctx.globalAlpha = a;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * a + 0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Floating callout text
      for (let i = 0; i < floaters.length; i++) {
        const f = floaters[i];
        const t = f.life / f.maxLife;
        const alpha = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
        ctx.save();
        ctx.globalAlpha = Math.max(0, alpha);
        const fontSize = Math.round(13 * f.scale);
        ctx.font = `800 ${fontSize}px Orbitron, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(6, 10, 22, 0.9)';
        ctx.strokeText(f.text, f.x, f.y);
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, f.x, f.y);
        ctx.restore();
      }
    }

    function render() {
      ctx.save();
      ctx.clearRect(0, 0, WORLD.width, WORLD.height);

      if (shakeTime > 0 && shakeMag > 0) {
        const sx = (Math.random() - 0.5) * 2 * shakeMag;
        const sy = (Math.random() - 0.5) * 2 * shakeMag;
        ctx.translate(sx, sy);
      }

      drawAmbientBackdrop();

      if (view.state) {
        const allKeys = view.state.allKeys;
        // Draw voids first, then empty, then occupied so glows stack cleanly
        for (let i = 0; i < allKeys.length; i++) {
          const c = view.state.cells[allKeys[i]];
          if (c.isVoid) drawHexCell(c);
        }
        for (let i = 0; i < allKeys.length; i++) {
          const c = view.state.cells[allKeys[i]];
          if (!c.isVoid && !(view.displayOwners[c.key] || 0)) drawHexCell(c);
        }
        for (let i = 0; i < allKeys.length; i++) {
          const c = view.state.cells[allKeys[i]];
          if (!c.isVoid && (view.displayOwners[c.key] || 0)) drawHexCell(c);
        }
        drawLastMoveIndicator();
        drawHoverPreview();
      }

      drawFX();
      ctx.restore();
    }

    function loop(ts) {
      if (!lastTs) lastTs = ts;
      const elapsed = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      accumulator += elapsed;

      while (accumulator >= FRAME_DT) {
        step(FRAME_DT);
        accumulator -= FRAME_DT;
      }

      render();
      rafId = window.requestAnimationFrame(loop);
    }

    function start() {
      resize();
      if (!rafId) {
        lastTs = 0;
        rafId = window.requestAnimationFrame(loop);
      }
    }

    function destroy() {
      clearFX();
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    }

    return {
      WORLD,
      start,
      destroy,
      resize,
      syncFromState,
      setView,
      clearFX,
      playMoveAnimation,
      hitTest
    };
  }

  window.HexRenderer = {
    WORLD,
    createRenderer
  };
})();
