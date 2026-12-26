/**
 * Echo Memory — HiDPI Synthwave Radial Deck Renderer
 * Renders exclusively in logical WORLD coordinates (800 x 600).
 * Exposed as window.EchoRenderer.
 */

(function () {
  'use strict';

  const TAU = Math.PI * 2;
  const WORLD = { width: 800, height: 600 };

  const DECK = {
    cx: 400,
    cy: 304,
    innerR: 96,
    outerR: 232,
    coreR: 86
  };

  // 8 distinct synthwave neon pad colors
  const PAD_PALETTE = [
    { name: 'Cyan', hex: '#06d6a0', rgb: '6, 214, 160', soft: '#a7f3d0' },
    { name: 'Magenta', hex: '#f472b6', rgb: '244, 114, 182', soft: '#fbcfe8' },
    { name: 'Violet', hex: '#a855f7', rgb: '168, 85, 247', soft: '#e9d5ff' },
    { name: 'Amber', hex: '#fb923c', rgb: '251, 146, 60', soft: '#fed7aa' },
    { name: 'Sky', hex: '#38bdf8', rgb: '56, 189, 248', soft: '#bae6fd' },
    { name: 'Coral', hex: '#fb7185', rgb: '251, 113, 133', soft: '#fecdd3' },
    { name: 'Mint', hex: '#34d399', rgb: '52, 211, 153', soft: '#d1fae5' },
    { name: 'Gold', hex: '#facc15', rgb: '250, 204, 21', soft: '#fef08a' }
  ];

  // Compass hints for 4-pad Act I
  const COMPASS_KEYS = ['W / ↑', 'D / →', 'S / ↓', 'A / ←'];

  function getGapRad(padCount) {
    if (padCount >= 8) return 0.042;
    if (padCount >= 6) return 0.049;
    return 0.056;
  }

  function getPadAngles(padIndex, padCount) {
    const sector = TAU / padCount;
    const gap = getGapRad(padCount);
    const center = -Math.PI / 2 + padIndex * sector;
    const start = center - sector / 2 + gap / 2;
    const end = center + sector / 2 - gap / 2;
    return { center, start, end, sector };
  }

  function getPadCenter(padIndex, padCount, radius) {
    const { center } = getPadAngles(padIndex, padCount);
    const r = radius !== undefined ? radius : (DECK.innerR + DECK.outerR) * 0.5;
    return {
      x: DECK.cx + Math.cos(center) * r,
      y: DECK.cy + Math.sin(center) * r,
      angle: center
    };
  }

  function getPadColor(padIndex) {
    return PAD_PALETTE[((padIndex % PAD_PALETTE.length) + PAD_PALETTE.length) % PAD_PALETTE.length];
  }

  /**
   * Polar hit-testing against logical WORLD coordinates.
   */
  function hitTest(wx, wy, padCount) {
    const dx = wx - DECK.cx;
    const dy = wy - DECK.cy;
    const dist = Math.hypot(dx, dy);

    if (dist < DECK.innerR - 6) {
      return { zone: 'core', padIndex: -1 };
    }

    if (dist >= DECK.innerR - 4 && dist <= DECK.outerR + 10) {
      const sector = TAU / padCount;
      const angle = Math.atan2(dy, dx);
      const shifted = (((angle + Math.PI / 2 + sector / 2) % TAU) + TAU) % TAU;
      const padIndex = Math.floor(shifted / sector) % padCount;
      return { zone: 'pad', padIndex };
    }

    return { zone: 'none', padIndex: -1 };
  }

  function traceAnnularArc(ctx, cx, cy, innerR, outerR, startAngle, endAngle) {
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, startAngle, endAngle, false);
    ctx.arc(cx, cy, innerR, endAngle, startAngle, true);
    ctx.closePath();
  }

  function drawBackdrop(ctx, state) {
    const { time, beatFlash, isOverdrive } = state;

    // Twilight sky gradient
    const sky = ctx.createLinearGradient(0, 0, 0, WORLD.height);
    sky.addColorStop(0, '#070518');
    sky.addColorStop(0.52, isOverdrive ? '#1f0d32' : '#120a2c');
    sky.addColorStop(0.68, isOverdrive ? '#35143c' : '#1e1136');
    sky.addColorStop(1, '#060714');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, WORLD.width, WORLD.height);

    // Subtle twilight horizon glow
    const horizonY = 398;
    const horizonGlow = ctx.createRadialGradient(
      DECK.cx, horizonY, 20,
      DECK.cx, horizonY, 440
    );
    const glowColor = isOverdrive ? 'rgba(250, 204, 21,' : 'rgba(244, 114, 182,';
    horizonGlow.addColorStop(0, glowColor + (0.14 + beatFlash * 0.08) + ')');
    horizonGlow.addColorStop(0.45, 'rgba(168, 85, 247,' + (0.09 + beatFlash * 0.05) + ')');
    horizonGlow.addColorStop(1, 'rgba(7, 5, 24, 0)');
    ctx.fillStyle = horizonGlow;
    ctx.fillRect(0, horizonY - 240, WORLD.width, 440);

    // Soft distant ambient stars
    ctx.fillStyle = 'rgba(226, 232, 240, 0.35)';
    for (let i = 0; i < 24; i++) {
      const sx = ((i * 197 + 43) % (WORLD.width - 40)) + 20;
      const sy = ((i * 89 + 19) % 340) + 14;
      const twinkle = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(time * 1.4 + i * 2.1));
      ctx.globalAlpha = twinkle;
      ctx.fillRect(sx, sy, (i % 3 === 0 ? 2 : 1.4), (i % 3 === 0 ? 2 : 1.4));
    }
    ctx.globalAlpha = 1;

    // Outrun perspective horizon grid
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, horizonY, WORLD.width, WORLD.height - horizonY);
    ctx.clip();

    const lineAlpha = 0.14 + beatFlash * 0.1;
    const gridColor = isOverdrive ? `rgba(250, 204, 21, ${lineAlpha})` : `rgba(56, 189, 248, ${lineAlpha})`;
    ctx.strokeStyle = gridColor;
    ctx.lineWidth = 1;

    // Horizon line
    ctx.beginPath();
    ctx.moveTo(0, horizonY + 0.5);
    ctx.lineTo(WORLD.width, horizonY + 0.5);
    ctx.stroke();

    // Vertical perspective rays
    const rayCount = 16;
    for (let i = -rayCount / 2; i <= rayCount / 2; i++) {
      const topX = DECK.cx + i * 32;
      const botX = DECK.cx + i * 112;
      ctx.beginPath();
      ctx.moveTo(topX, horizonY);
      ctx.lineTo(botX, WORLD.height + 20);
      ctx.stroke();
    }

    // Scrolling horizontal perspective bars (faster forward sprint on Overdrive rounds)
    const scrollSpeed = isOverdrive ? 0.92 : 0.42;
    const rowCount = 9;
    const gridHeight = WORLD.height - horizonY;
    for (let i = 0; i < rowCount; i++) {
      const t = (i / rowCount + time * scrollSpeed) % 1;
      const persp = t * t;
      const y = horizonY + persp * gridHeight;
      ctx.globalAlpha = 0.25 + 0.75 * persp;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(WORLD.width, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // Subtle deck ambient halo
    const aura = ctx.createRadialGradient(
      DECK.cx, DECK.cy, 60,
      DECK.cx, DECK.cy, 300
    );
    aura.addColorStop(0, `rgba(${state.waveRgb}, ${0.09 + state.waveEnergy * 0.1})`);
    aura.addColorStop(0.55, 'rgba(168, 85, 247, 0.05)');
    aura.addColorStop(1, 'rgba(7, 5, 24, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(DECK.cx, DECK.cy, 300, 0, TAU);
    ctx.fill();
  }

  function drawRipples(ctx, ripples) {
    for (let i = 0; i < ripples.length; i++) {
      const r = ripples[i];
      if (r.alpha <= 0.01) continue;
      ctx.save();
      ctx.strokeStyle = `rgba(${r.rgb}, ${r.alpha})`;
      ctx.lineWidth = r.width;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawChassisRings(ctx, state) {
    ctx.save();
    // Outer chassis ring
    ctx.strokeStyle = state.isOverdrive
      ? 'rgba(250, 204, 21, 0.25)'
      : 'rgba(56, 189, 248, 0.2)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(DECK.cx, DECK.cy, DECK.outerR + 12, 0, TAU);
    ctx.stroke();

    // Rotating subtle tick track
    const tickCount = 48;
    const rot = state.time * (state.isOverdrive ? 0.2 : 0.06);
    ctx.strokeStyle = 'rgba(193, 203, 216, 0.12)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < tickCount; i++) {
      const a = rot + (i / tickCount) * TAU;
      const r1 = DECK.outerR + 15;
      const r2 = DECK.outerR + (i % 4 === 0 ? 23 : 19);
      ctx.beginPath();
      ctx.moveTo(DECK.cx + Math.cos(a) * r1, DECK.cy + Math.sin(a) * r1);
      ctx.lineTo(DECK.cx + Math.cos(a) * r2, DECK.cy + Math.sin(a) * r2);
      ctx.stroke();
    }

    // Inner deck channel ring
    ctx.strokeStyle = 'rgba(168, 85, 247, 0.24)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(DECK.cx, DECK.cy, DECK.innerR - 3, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  function drawPads(ctx, state) {
    const {
      padCount,
      padGlow,
      padWrong,
      padExpected,
      hoverPad,
      interactive,
      morphBloom
    } = state;

    const bloomOffset = morphBloom > 0 ? Math.sin(morphBloom * Math.PI) * 14 : 0;

    for (let i = 0; i < padCount; i++) {
      const color = getPadColor(i);
      const glow = padGlow[i] || 0;
      const wrong = padWrong[i] || 0;
      const expected = padExpected[i] || 0;
      const isHovered = interactive && hoverPad === i;

      const { center, start, end } = getPadAngles(i, padCount);
      const lift = glow * 6 + (isHovered ? 3.5 : 0) + bloomOffset;
      const innerR = DECK.innerR + lift * 0.25;
      const outerR = DECK.outerR + lift;

      // Energy beam into central oscilloscope core when pad fires
      if (glow > 0.08) {
        ctx.save();
        const beamStart = innerR + 12;
        const beamEnd = DECK.coreR - 2;
        const x1 = DECK.cx + Math.cos(center) * beamStart;
        const y1 = DECK.cy + Math.sin(center) * beamStart;
        const x2 = DECK.cx + Math.cos(center) * beamEnd;
        const y2 = DECK.cy + Math.sin(center) * beamEnd;

        ctx.strokeStyle = `rgba(${color.rgb}, ${glow * 0.55})`;
        ctx.lineWidth = 18 * glow;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        ctx.strokeStyle = `rgba(255, 255, 255, ${glow * 0.85})`;
        ctx.lineWidth = 3.5 * glow;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.restore();
      }

      // Main annular sector body
      ctx.save();
      traceAnnularArc(ctx, DECK.cx, DECK.cy, innerR, outerR, start, end);

      const midR = (innerR + outerR) * 0.5;
      const gx = DECK.cx + Math.cos(center) * midR;
      const gy = DECK.cy + Math.sin(center) * midR;

      const grad = ctx.createRadialGradient(gx, gy, 10, gx, gy, 92);
      if (wrong > 0.05) {
        grad.addColorStop(0, `rgba(251, 113, 133, ${0.45 + wrong * 0.45})`);
        grad.addColorStop(1, `rgba(127, 29, 29, ${0.42 + wrong * 0.35})`);
      } else if (expected > 0.05) {
        grad.addColorStop(0, `rgba(250, 204, 21, ${0.42 + expected * 0.45})`);
        grad.addColorStop(1, `rgba(${color.rgb}, ${0.32 + expected * 0.35})`);
      } else {
        const coreAlpha = 0.14 + glow * 0.72 + (isHovered ? 0.14 : 0);
        const edgeAlpha = 0.08 + glow * 0.42 + (isHovered ? 0.09 : 0);
        grad.addColorStop(0, `rgba(${color.rgb}, ${Math.min(0.95, coreAlpha)})`);
        grad.addColorStop(1, `rgba(14, 17, 38, ${Math.max(0.18, 0.78 - edgeAlpha * 0.7)})`);
      }

      ctx.fillStyle = grad;
      if (glow > 0.12 || expected > 0.12 || wrong > 0.12) {
        ctx.shadowColor = wrong > 0.12 ? '#fb7185' : (expected > 0.12 ? '#facc15' : color.hex);
        ctx.shadowBlur = 14 + Math.max(glow, expected, wrong) * 26;
      } else if (isHovered) {
        ctx.shadowColor = color.hex;
        ctx.shadowBlur = 14;
      }
      ctx.fill();
      ctx.shadowBlur = 0;

      // Crisp neon bevel stroke
      if (wrong > 0.05) {
        ctx.strokeStyle = `rgba(254, 205, 211, ${0.55 + wrong * 0.45})`;
        ctx.lineWidth = 2.8;
      } else if (expected > 0.05) {
        ctx.strokeStyle = `rgba(254, 240, 138, ${0.55 + expected * 0.45})`;
        ctx.lineWidth = 3;
      } else {
        ctx.strokeStyle = glow > 0.1
          ? `rgba(255, 255, 255, ${0.45 + glow * 0.5})`
          : `rgba(${color.rgb}, ${isHovered ? 0.85 : 0.42})`;
        ctx.lineWidth = glow > 0.1 ? 2.6 : (isHovered ? 2.2 : 1.5);
      }
      ctx.stroke();

      // Inner white-hot accent arc when lit
      if (glow > 0.08) {
        ctx.beginPath();
        ctx.arc(DECK.cx, DECK.cy, innerR + 6, start + 0.04, end - 0.04);
        ctx.strokeStyle = `rgba(255, 255, 255, ${glow * 0.85})`;
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
      ctx.restore();

      // Key badge & optional Act I compass hint
      const badgeR = (innerR + outerR) * 0.5 + (padCount === 8 ? 2 : 0);
      const bx = DECK.cx + Math.cos(center) * badgeR;
      const by = DECK.cy + Math.sin(center) * badgeR;
      const showCompass = padCount === 4;

      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const pillR = padCount === 8 ? 14 : 16;
      ctx.fillStyle = glow > 0.25
        ? `rgba(${color.rgb}, 0.92)`
        : 'rgba(8, 10, 26, 0.72)';
      ctx.strokeStyle = glow > 0.25
        ? '#ffffff'
        : `rgba(${color.rgb}, ${isHovered ? 0.85 : 0.48})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(bx, showCompass ? by - 6 : by, pillR, 0, TAU);
      ctx.fill();
      ctx.stroke();

      ctx.font = `700 ${padCount === 8 ? 13 : 14}px Orbitron, sans-serif`;
      ctx.fillStyle = glow > 0.25 ? '#070616' : (isHovered ? '#ffffff' : color.soft);
      ctx.fillText(String(i + 1), bx, (showCompass ? by - 6 : by) + 0.5);

      if (showCompass) {
        ctx.font = '600 10px Inter, sans-serif';
        ctx.fillStyle = glow > 0.25 ? 'rgba(255, 255, 255, 0.95)' : 'rgba(226, 232, 240, 0.72)';
        ctx.fillText(COMPASS_KEYS[i], bx, by + 18);
      }
      ctx.restore();
    }
  }

  function drawCore(ctx, state) {
    const {
      time,
      waveEnergy,
      waveFreq,
      waveRgb,
      beatFlash,
      isOverdrive,
      progress,
      progressRgb,
      coreTitle,
      coreSub,
      coreSubColor,
      coreHovered,
      canReplay
    } = state;

    ctx.save();

    // Beat halo behind core
    if (beatFlash > 0.02 || waveEnergy > 0.08) {
      ctx.strokeStyle = `rgba(${waveRgb}, ${0.18 + beatFlash * 0.25 + waveEnergy * 0.22})`;
      ctx.lineWidth = 2 + beatFlash * 2;
      ctx.beginPath();
      ctx.arc(DECK.cx, DECK.cy, DECK.coreR + 6 + beatFlash * 3, 0, TAU);
      ctx.stroke();
    }

    // Core dark glass disc
    const coreGrad = ctx.createRadialGradient(
      DECK.cx, DECK.cy - 18, 6,
      DECK.cx, DECK.cy, DECK.coreR
    );
    coreGrad.addColorStop(0, coreHovered && canReplay ? 'rgba(20, 34, 62, 0.96)' : 'rgba(18, 18, 44, 0.96)');
    coreGrad.addColorStop(1, 'rgba(7, 8, 22, 0.98)');
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(DECK.cx, DECK.cy, DECK.coreR, 0, TAU);
    ctx.fill();

    // Clip inner oscilloscope details to core disc
    ctx.save();
    ctx.beginPath();
    ctx.arc(DECK.cx, DECK.cy, DECK.coreR - 2, 0, TAU);
    ctx.clip();

    // Subtle CRT scanlines
    ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
    for (let y = DECK.cy - DECK.coreR; y < DECK.cy + DECK.coreR; y += 4) {
      ctx.fillRect(DECK.cx - DECK.coreR, y, DECK.coreR * 2, 1);
    }

    // Live frequency-reactive synth waveform
    const waveW = DECK.coreR * 1.78;
    const startX = DECK.cx - waveW / 2;
    const amp = 4 + waveEnergy * 24 + beatFlash * 5;
    const freqScale = 0.022 + ((waveFreq - 220) / 440) * 0.04;
    const phase = -time * (isOverdrive ? 18 : 11);

    // Glow pass
    ctx.strokeStyle = `rgba(${waveRgb}, ${0.32 + waveEnergy * 0.45})`;
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let s = 0; s <= 48; s++) {
      const u = s / 48;
      const x = startX + u * waveW;
      const envelope = Math.sin(u * Math.PI);
      const y = DECK.cy + Math.sin(u * waveW * freqScale + phase) * amp * envelope;
      if (s === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Crisp inner trace
    ctx.strokeStyle = waveEnergy > 0.2 ? '#ffffff' : `rgba(${waveRgb}, 0.85)`;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    // Core border ring
    ctx.strokeStyle = coreHovered && canReplay
      ? '#06d6a0'
      : `rgba(${waveRgb}, ${0.42 + waveEnergy * 0.4})`;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(DECK.cx, DECK.cy, DECK.coreR, 0, TAU);
    ctx.stroke();

    // Outer circular progress ring
    if (progress > 0) {
      const clamped = Math.max(0, Math.min(1, progress));
      ctx.strokeStyle = `rgba(${progressRgb}, 0.9)`;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(DECK.cx, DECK.cy, DECK.coreR + 5, -Math.PI / 2, -Math.PI / 2 + clamped * TAU, false);
      ctx.stroke();
    }

    // Core status typography
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.font = '900 13px Orbitron, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = `rgba(${waveRgb}, 0.7)`;
    ctx.shadowBlur = 10;
    ctx.fillText(coreTitle || '', DECK.cx, DECK.cy - 28);
    ctx.shadowBlur = 0;

    if (coreSub) {
      ctx.font = '700 10.5px Orbitron, sans-serif';
      ctx.fillStyle = coreSubColor || 'rgba(193, 203, 216, 0.92)';
      ctx.fillText(coreSub, DECK.cx, DECK.cy + 30);
    }

    if (coreHovered && canReplay) {
      ctx.font = '700 9.5px Orbitron, sans-serif';
      ctx.fillStyle = '#06d6a0';
      ctx.fillText('↻ TAP REPLAY', DECK.cx, DECK.cy + 50);
    }

    ctx.restore();
  }

  function drawParticles(ctx, particles) {
    ctx.save();
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      if (p.alpha <= 0.01) continue;
      ctx.fillStyle = `rgba(${p.rgb}, ${p.alpha})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawCallouts(ctx, callouts) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < callouts.length; i++) {
      const c = callouts[i];
      if (c.alpha <= 0.01) continue;
      ctx.globalAlpha = c.alpha;
      ctx.font = `900 ${c.size}px Orbitron, sans-serif`;
      ctx.fillStyle = c.color;
      ctx.shadowColor = c.shadow || c.color;
      ctx.shadowBlur = 12;
      ctx.fillText(c.text, c.x, c.y);
    }
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  function drawActBadge(ctx, state) {
    const actNum = state.padCount >= 8 ? 3 : (state.padCount >= 6 ? 2 : 1);
    const label = `ACT ${actNum}  ·  ${state.padCount} PADS  ·  ${Math.round(state.bpm)} BPM`;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 10px Orbitron, sans-serif';
    ctx.fillStyle = 'rgba(193, 203, 216, 0.72)';
    ctx.fillText(label, DECK.cx, 28);

    if (state.isOverdrive && state.phase !== 'START') {
      ctx.font = '900 11px Orbitron, sans-serif';
      ctx.fillStyle = '#facc15';
      ctx.shadowColor = 'rgba(250, 204, 21, 0.65)';
      ctx.shadowBlur = 10;
      ctx.fillText('⚡ OVERDRIVE', DECK.cx, 48);
      ctx.shadowBlur = 0;
    }

    ctx.restore();
  }

  function drawInputSequenceDots(ctx, state) {
    if (state.phase !== 'INPUT' && state.phase !== 'PLAYBACK' && state.phase !== 'ROUND_CLEAR') {
      return;
    }
    const total = state.sequenceLength;
    if (!total) return;

    const maxRowWidth = 420;
    const step = Math.min(20, maxRowWidth / Math.max(1, total));
    const startX = DECK.cx - ((total - 1) * step) / 2;
    const y = 574;

    ctx.save();
    for (let i = 0; i < total; i++) {
      const x = startX + i * step;
      let filled = false;
      let rgb = '56, 189, 248';
      let r = 4.2;

      if (state.phase === 'PLAYBACK') {
        if (i <= state.playbackIndex) {
          filled = true;
          rgb = i === state.playbackIndex ? '255, 255, 255' : '168, 85, 247';
          r = i === state.playbackIndex ? 5.6 : 4.2;
        }
      } else if (state.phase === 'INPUT') {
        if (i < state.inputIndex) {
          filled = true;
          rgb = '6, 214, 160';
        } else if (i === state.inputIndex) {
          rgb = state.isOverdrive ? '250, 204, 21' : '56, 189, 248';
          r = 5.4;
        }
      } else if (state.phase === 'ROUND_CLEAR') {
        filled = true;
        rgb = '6, 214, 160';
      }

      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      if (filled) {
        ctx.fillStyle = `rgba(${rgb}, 0.95)`;
        ctx.fill();
      } else {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
        ctx.fill();
        ctx.strokeStyle = `rgba(${rgb}, ${i === state.inputIndex && state.phase === 'INPUT' ? 0.95 : 0.35})`;
        ctx.lineWidth = i === state.inputIndex && state.phase === 'INPUT' ? 2 : 1.2;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function render(ctx, viewState) {
    ctx.save();

    if (viewState.shakeMag > 0.1) {
      const sx = (Math.random() * 2 - 1) * viewState.shakeMag;
      const sy = (Math.random() * 2 - 1) * viewState.shakeMag;
      ctx.translate(sx, sy);
    }

    drawBackdrop(ctx, viewState);
    drawRipples(ctx, viewState.ripples);
    drawChassisRings(ctx, viewState);
    drawPads(ctx, viewState);
    drawCore(ctx, viewState);
    drawParticles(ctx, viewState.particles);
    drawActBadge(ctx, viewState);
    drawInputSequenceDots(ctx, viewState);
    drawCallouts(ctx, viewState.callouts);

    ctx.restore();
  }

  window.EchoRenderer = {
    WORLD,
    DECK,
    PAD_PALETTE,
    getPadColor,
    getPadCenter,
    hitTest,
    render
  };
})();
