/* ============================================
   Starfield Survivor — HiDPI Canvas Renderer
   ============================================ */

class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.logicalW = typeof ARENA_W !== 'undefined' ? ARENA_W : 900;
    this.logicalH = typeof ARENA_H !== 'undefined' ? ARENA_H : 650;
    this.dpr = 1;
    this.scaleX = 1;
    this.scaleY = 1;
    this.screenShake = { intensity: 0 };
    this.flash = { alpha: 0, hue: 0 };
  }

  get w() { return this.logicalW; }
  get h() { return this.logicalH; }

  resize(cssW, cssH) {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pxW = Math.max(1, Math.round(cssW * this.dpr));
    const pxH = Math.max(1, Math.round(cssH * this.dpr));
    this.canvas.width = pxW;
    this.canvas.height = pxH;
    this.scaleX = pxW / this.logicalW;
    this.scaleY = pxH / this.logicalH;
  }

  updateEffects(dt) {
    if (this.screenShake.intensity > 0.35) {
      this.screenShake.intensity *= Math.pow(0.9, dt * 60);
    } else {
      this.screenShake.intensity = 0;
    }

    if (this.flash.alpha > 0.008) {
      this.flash.alpha *= Math.pow(0.85, dt * 60);
    } else {
      this.flash.alpha = 0;
    }
  }

  clear() {
    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(this.scaleX, 0, 0, this.scaleY, 0, 0);

    // Apply screen shake in logical coordinates
    if (this.screenShake.intensity > 0.35) {
      const sx = (Math.random() - 0.5) * this.screenShake.intensity;
      const sy = (Math.random() - 0.5) * this.screenShake.intensity;
      ctx.translate(sx, sy);
    }

    // Deep-space backdrop
    ctx.fillStyle = '#06080f';
    ctx.fillRect(-16, -16, this.logicalW + 32, this.logicalH + 32);

    // Subtle cosmic nebula glow
    const neb = ctx.createRadialGradient(
      this.logicalW * 0.5, this.logicalH * 0.48, 30,
      this.logicalW * 0.5, this.logicalH * 0.5, this.logicalW * 0.65
    );
    neb.addColorStop(0, 'rgba(56, 189, 248, 0.045)');
    neb.addColorStop(0.5, 'rgba(168, 85, 247, 0.03)');
    neb.addColorStop(1, 'rgba(6, 8, 15, 0)');
    ctx.fillStyle = neb;
    ctx.fillRect(0, 0, this.logicalW, this.logicalH);

    // Faint tactical grid
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.025)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 75; x < this.logicalW; x += 75) {
      ctx.moveTo(x, HUD_HEIGHT);
      ctx.lineTo(x, this.logicalH);
    }
    for (let y = HUD_HEIGHT + 60; y < this.logicalH; y += 60) {
      ctx.moveTo(0, y);
      ctx.lineTo(this.logicalW, y);
    }
    ctx.stroke();
  }

  endFrame(stateFlags = {}) {
    const ctx = this.ctx;

    // Subtle arena edge status cues
    if (stateFlags.dashing) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, this.logicalW - 6, this.logicalH - 6);
    } else if (stateFlags.slowMo) {
      ctx.strokeStyle = 'rgba(168, 85, 247, 0.3)';
      ctx.lineWidth = 5;
      ctx.strokeRect(2.5, 2.5, this.logicalW - 5, this.logicalH - 5);
    } else if (stateFlags.lowHp) {
      const pulse = 0.16 + 0.14 * Math.sin(performance.now() * 0.009);
      ctx.strokeStyle = `rgba(239, 68, 68, ${pulse})`;
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, this.logicalW - 6, this.logicalH - 6);
    }

    // Screen flash overlay
    if (this.flash.alpha > 0.01) {
      ctx.globalAlpha = this.flash.alpha;
      ctx.fillStyle = `hsl(${this.flash.hue}, 100%, 70%)`;
      ctx.fillRect(-16, -16, this.logicalW + 32, this.logicalH + 32);
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  shake(intensity) {
    this.screenShake.intensity = Math.max(this.screenShake.intensity, intensity);
  }

  flashScreen(hue, alpha) {
    this.flash.hue = hue;
    this.flash.alpha = Math.max(this.flash.alpha, alpha);
  }

  // ── Starfield ──────────────────────────────
  drawStarfield(starfield) {
    const ctx = this.ctx;
    for (const layer of starfield.layers) {
      for (const star of layer.stars) {
        const twinkleAlpha = star.alpha * (0.6 + 0.4 * Math.sin(star.twinkle));
        ctx.globalAlpha = twinkleAlpha;
        ctx.fillStyle = '#c8d6e5';
        ctx.beginPath();
        ctx.arc(star.x, star.y, star.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  // ── Player ─────────────────────────────────
  drawPlayer(player) {
    const ctx = this.ctx;
    if (!player.alive) return;

    const now = performance.now();

    // Phase Dash Afterimages
    for (const img of player.afterimages) {
      const a = Math.max(0, img.life / img.maxLife);
      ctx.save();
      ctx.translate(img.x, img.y);
      ctx.rotate(img.tilt * 0.18);
      ctx.scale(1 - Math.abs(img.tilt) * 0.16, 1);
      ctx.globalAlpha = a * 0.45;
      ctx.fillStyle = a > 0.5 ? '#38bdf8' : '#a855f7';
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.moveTo(0, -player.radius);
      ctx.lineTo(-player.radius * 0.78, player.radius * 0.65);
      ctx.lineTo(0, player.radius * 0.3);
      ctx.lineTo(player.radius * 0.78, player.radius * 0.65);
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    // Tapering trail ribbon
    for (let i = player.trail.length - 1; i >= 0; i--) {
      const t = player.trail[i];
      ctx.globalAlpha = t.alpha * 0.28;
      ctx.fillStyle = player.dashing ? '#38bdf8' : '#06d6a0';
      ctx.beginPath();
      ctx.arc(t.x, t.y, player.radius * (0.25 + t.alpha * 0.32), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Surge Ring around ship (radius 23)
    const surgePct = Math.max(0, Math.min(1, player.surge / player.maxSurge));
    const surgeReady = surgePct >= 1;
    const surgeR = 23;
    ctx.save();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(player.x, player.y, surgeR, 0, Math.PI * 2);
    ctx.stroke();

    if (surgePct > 0.01) {
      const pulse = surgeReady ? (0.72 + 0.28 * Math.sin(now * 0.014)) : 0.75;
      ctx.strokeStyle = surgeReady
        ? `rgba(6, 214, 160, ${pulse})`
        : 'rgba(56, 189, 248, 0.8)';
      ctx.lineWidth = surgeReady ? 2.6 : 2;
      ctx.shadowColor = surgeReady ? '#06d6a0' : '#38bdf8';
      ctx.shadowBlur = surgeReady ? 14 : 7;
      ctx.beginPath();
      ctx.arc(player.x, player.y, surgeR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * surgePct);
      ctx.stroke();
      ctx.shadowBlur = 0;

      if (surgeReady) {
        for (let k = 0; k < 3; k++) {
          const ang = now * 0.004 + (k * Math.PI * 2) / 3;
          const sx = player.x + Math.cos(ang) * surgeR;
          const sy = player.y + Math.sin(ang) * surgeR;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(sx, sy, 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();

    // Invincibility blink (skip blink while dashing so dash looks crisp)
    if (player.invincible && !player.dashing && Math.floor(now / 80) % 2 === 0) {
      ctx.globalAlpha = 0.35;
    }

    const baseColor = player.damageFlash > 0
      ? '#ff4444'
      : player.dashing
        ? '#38bdf8'
        : '#06d6a0';

    // Ship body with banking tilt
    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(player.tilt * 0.18);
    ctx.scale(1 - Math.abs(player.tilt) * 0.16, 1);

    // Dual speed-reactive thruster flame
    const flicker = 0.75 + Math.random() * 0.25;
    const flameLen = player.radius * (0.72 + player.thrust * 0.55 + (player.dashing ? 0.55 : 0)) * flicker;
    ctx.fillStyle = player.dashing
      ? `rgba(56, 189, 248, ${0.85 * flicker})`
      : `rgba(6, 214, 160, ${0.65 * flicker})`;
    ctx.beginPath();
    ctx.moveTo(-player.radius * 0.34, player.radius * 0.45);
    ctx.lineTo(0, flameLen + player.radius * 0.25);
    ctx.lineTo(player.radius * 0.34, player.radius * 0.45);
    ctx.closePath();
    ctx.fill();

    // Interceptor outer hull
    ctx.shadowColor = baseColor;
    ctx.shadowBlur = player.dashing ? 24 : 18;
    ctx.fillStyle = baseColor;
    ctx.beginPath();
    ctx.moveTo(0, -player.radius);
    ctx.lineTo(-player.radius * 0.78, player.radius * 0.62);
    ctx.lineTo(-player.radius * 0.28, player.radius * 0.36);
    ctx.lineTo(0, player.radius * 0.48);
    ctx.lineTo(player.radius * 0.28, player.radius * 0.36);
    ctx.lineTo(player.radius * 0.78, player.radius * 0.62);
    ctx.closePath();
    ctx.fill();

    // Cockpit canopy highlight
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.38)';
    ctx.beginPath();
    ctx.moveTo(0, -player.radius * 0.62);
    ctx.lineTo(-player.radius * 0.28, player.radius * 0.18);
    ctx.lineTo(0, player.radius * 0.04);
    ctx.lineTo(player.radius * 0.28, player.radius * 0.18);
    ctx.closePath();
    ctx.fill();

    // Crisp bullet-hell core hitbox indicator
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.9)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();

    // Shield bubble overlay
    if (player.shieldActive) {
      const shieldAlpha = player.shieldTimer < 2
        ? 0.22 + 0.3 * Math.sin(now / 60)
        : 0.42 + 0.1 * Math.sin(now / 200);
      ctx.strokeStyle = `rgba(56, 189, 248, ${shieldAlpha})`;
      ctx.lineWidth = 2;
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 15;
      ctx.beginPath();
      ctx.arc(player.x, player.y, player.shieldRadius, 0, Math.PI * 2);
      ctx.stroke();

      // Rotating segmented outer arc
      ctx.save();
      ctx.setLineDash([8, 6]);
      ctx.lineDashOffset = -(now * 0.03);
      ctx.strokeStyle = `rgba(186, 230, 253, ${shieldAlpha * 0.85})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(player.x, player.y, player.shieldRadius + 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.shadowBlur = 0;
      ctx.fillStyle = `rgba(56, 189, 248, ${shieldAlpha * 0.14})`;
      ctx.beginPath();
      ctx.arc(player.x, player.y, player.shieldRadius, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalAlpha = 1;
  }

  // ── Graze Lightning Arcs ───────────────────
  drawGrazeArcs(arcs) {
    const ctx = this.ctx;
    for (const arc of arcs) {
      const alpha = Math.max(0, arc.life / arc.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = arc.color || '#38bdf8';
      ctx.shadowColor = '#a855f7';
      ctx.shadowBlur = 10;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(arc.points[0].x, arc.points[0].y);
      for (let i = 1; i < arc.points.length; i++) {
        ctx.lineTo(arc.points[i].x, arc.points[i].y);
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  // ── EMP Shockwave Rings ────────────────────
  drawEmpWaves(waves) {
    const ctx = this.ctx;
    for (const w of waves) {
      const progress = 1 - w.life / w.maxLife;
      const alpha = Math.max(0, w.life / w.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;

      // Soft inner halo
      const grad = ctx.createRadialGradient(w.x, w.y, Math.max(1, w.radius * 0.45), w.x, w.y, w.radius);
      grad.addColorStop(0, 'rgba(56, 189, 248, 0)');
      grad.addColorStop(0.7, 'rgba(56, 189, 248, 0.16)');
      grad.addColorStop(1, 'rgba(6, 214, 160, 0.34)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
      ctx.fill();

      // Main ring
      ctx.strokeStyle = progress < 0.35 ? '#ffffff' : '#38bdf8';
      ctx.shadowColor = '#06d6a0';
      ctx.shadowBlur = 20;
      ctx.lineWidth = 4 * alpha + 1.5;
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
      ctx.stroke();

      // Radial electric spikes
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.75)';
      const spikes = 12;
      ctx.beginPath();
      for (let i = 0; i < spikes; i++) {
        const a = w.rot + (i / spikes) * Math.PI * 2;
        const r1 = w.radius * 0.84;
        const r2 = w.radius * 1.04;
        ctx.moveTo(w.x + Math.cos(a) * r1, w.y + Math.sin(a) * r1);
        ctx.lineTo(w.x + Math.cos(a) * r2, w.y + Math.sin(a) * r2);
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  // ── Floating Combat Popups ─────────────────
  drawPopups(popups) {
    const ctx = this.ctx;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const p of popups) {
      const alpha = Math.max(0, Math.min(1, (p.life / p.maxLife) * 1.4));
      ctx.globalAlpha = alpha;
      ctx.font = p.large ? '700 16px Orbitron, sans-serif' : '700 11px Orbitron, sans-serif';
      ctx.shadowColor = p.color || '#38bdf8';
      ctx.shadowBlur = 8;
      ctx.fillStyle = p.color || '#e0f2fe';
      ctx.fillText(p.text, p.x, p.y);
    }
    ctx.restore();
  }

  // ── Debris & Telegraphs ────────────────────
  drawAsteroid(a) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(a.x, a.y);
    ctx.rotate(a.rotation);

    ctx.strokeStyle = `hsla(${a.hue}, 85%, 60%, 0.85)`;
    ctx.lineWidth = 2;
    ctx.shadowColor = `hsl(${a.hue}, 80%, 50%)`;
    ctx.shadowBlur = 10;

    ctx.beginPath();
    ctx.moveTo(a.vertices[0].x, a.vertices[0].y);
    for (let i = 1; i < a.vertices.length; i++) {
      ctx.lineTo(a.vertices[i].x, a.vertices[i].y);
    }
    ctx.closePath();
    ctx.stroke();

    ctx.fillStyle = `hsla(${a.hue}, 60%, 20%, 0.35)`;
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.restore();
  }

  drawShard(s) {
    const ctx = this.ctx;
    const angle = Math.atan2(s.vy, s.vx);

    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(angle);

    ctx.fillStyle = `hsla(${s.hue}, 90%, 65%, 0.92)`;
    ctx.shadowColor = `hsl(${s.hue}, 90%, 60%)`;
    ctx.shadowBlur = 12;

    ctx.beginPath();
    ctx.moveTo(s.radius * 2, 0);
    ctx.lineTo(0, -s.radius * 0.6);
    ctx.lineTo(-s.radius, 0);
    ctx.lineTo(0, s.radius * 0.6);
    ctx.closePath();
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.restore();
  }

  drawPulseRing(ring) {
    const ctx = this.ctx;
    const gStart = ring.gapAngle - ring.gapSize / 2;
    const gEnd = ring.gapAngle + ring.gapSize / 2;

    if (ring.phase === 'telegraph') {
      const tNorm = Math.min(1, ring.timer / ring.telegraphDuration);
      const pulseR = 14 + tNorm * 14;
      ctx.save();
      ctx.strokeStyle = `hsla(${ring.hue}, 95%, 65%, ${0.4 + 0.45 * Math.sin(ring.timer * 18)})`;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(ring.cx, ring.cy, pulseR, gEnd, gStart + Math.PI * 2);
      ctx.stroke();

      // Safe gap indicator wedge
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(6, 214, 160, 0.2)';
      ctx.beginPath();
      ctx.moveTo(ring.cx, ring.cy);
      ctx.arc(ring.cx, ring.cy, pulseR + 8, gStart, gEnd);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = `hsla(${ring.hue}, 95%, 75%, 0.85)`;
      ctx.beginPath();
      ctx.arc(ring.cx, ring.cy, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    if (ring.radius < 1) return;

    const alpha = Math.max(0, 1 - ring.radius / ring.maxRadius);
    ctx.save();
    ctx.strokeStyle = `hsla(${ring.hue}, 90%, 60%, ${alpha * 0.85})`;
    ctx.lineWidth = ring.thickness;
    ctx.shadowColor = `hsl(${ring.hue}, 90%, 55%)`;
    ctx.shadowBlur = 10;

    ctx.beginPath();
    ctx.arc(ring.cx, ring.cy, ring.radius, gEnd, gStart + Math.PI * 2);
    ctx.stroke();

    // Gap edge markers
    ctx.shadowBlur = 0;
    ctx.fillStyle = `rgba(224, 242, 254, ${alpha * 0.9})`;
    for (const a of [gStart, gEnd]) {
      ctx.beginPath();
      ctx.arc(ring.cx + Math.cos(a) * ring.radius, ring.cy + Math.sin(a) * ring.radius, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawLaserBeam(beam) {
    const ctx = this.ctx;

    if (beam.phase === 'telegraph') {
      const tNorm = Math.min(1, beam.timer / beam.telegraphDuration);
      const pulseAlpha = 0.25 + 0.25 * Math.sin(beam.timer * 16) + tNorm * 0.25;
      ctx.save();
      ctx.strokeStyle = `rgba(255, 60, 60, ${pulseAlpha})`;
      ctx.lineWidth = 1.5 + (1 - tNorm) * 2.5;
      ctx.setLineDash([8, 7]);
      ctx.beginPath();
      ctx.moveTo(beam.originX, beam.originY);
      ctx.lineTo(beam.endX, beam.endY);
      ctx.stroke();
      ctx.setLineDash([]);

      // Emitter lock reticle on edge
      const mx = Math.max(12, Math.min(this.logicalW - 12, beam.originX));
      const my = Math.max(HUD_HEIGHT + 12, Math.min(this.logicalH - 12, beam.originY));
      ctx.strokeStyle = `rgba(255, 80, 80, ${0.5 + tNorm * 0.5})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(mx, my, 9 - tNorm * 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ff4444';
      ctx.beginPath();
      ctx.arc(mx, my, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (beam.phase === 'fire') {
      const fade = 1 - beam.timer / beam.fireDuration;
      ctx.save();
      ctx.strokeStyle = `rgba(255, 80, 60, ${fade * 0.92})`;
      ctx.lineWidth = beam.width * 2.1;
      ctx.shadowColor = '#ff3333';
      ctx.shadowBlur = 24;
      ctx.beginPath();
      ctx.moveTo(beam.originX, beam.originY);
      ctx.lineTo(beam.endX, beam.endY);
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 235, 220, ${fade * 0.9})`;
      ctx.lineWidth = beam.width * 0.55;
      ctx.beginPath();
      ctx.moveTo(beam.originX, beam.originY);
      ctx.lineTo(beam.endX, beam.endY);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawComet(c) {
    const ctx = this.ctx;

    if (c.phase === 'telegraph') {
      const tNorm = Math.min(1, c.timer / c.telegraphDuration);
      const pulse = 0.28 + 0.3 * Math.sin(c.timer * 20) + tNorm * 0.3;
      ctx.save();
      ctx.strokeStyle = `rgba(251, 146, 60, ${pulse})`;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([7, 7]);
      ctx.beginPath();
      ctx.moveTo(c.originX, c.originY);
      ctx.lineTo(c.endX, c.endY);
      ctx.stroke();
      ctx.setLineDash([]);

      // Perimeter lock-on arrow + charge ring
      ctx.translate(c.lockX, c.lockY);
      ctx.strokeStyle = `rgba(250, 204, 21, ${0.45 + tNorm * 0.55})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 10, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * tNorm);
      ctx.stroke();

      ctx.rotate(c.angle);
      ctx.fillStyle = '#fb923c';
      ctx.beginPath();
      ctx.moveTo(7, 0);
      ctx.lineTo(-4, -4.5);
      ctx.lineTo(-4, 4.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }

    // Active comet tail
    for (let i = c.trail.length - 1; i >= 0; i--) {
      const t = c.trail[i];
      ctx.globalAlpha = t.alpha * 0.45;
      ctx.fillStyle = `hsl(${c.hue}, 95%, 60%)`;
      ctx.beginPath();
      ctx.arc(t.x, t.y, c.radius * t.alpha * 0.68, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.fillStyle = `hsl(${c.hue}, 95%, 68%)`;
    ctx.shadowColor = `hsl(${c.hue}, 95%, 58%)`;
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.arc(c.x, c.y, c.radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 255, 240, 0.75)';
    ctx.beginPath();
    ctx.arc(c.x, c.y, c.radius * 0.42, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowBlur = 0;
  }

  drawGravityMine(m) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(m.x, m.y);

    const fusePct = m.anchored ? Math.min(1, m.fuseTimer / m.fuseDuration) : 0;
    const fieldAlpha = m.anchored ? (0.18 + fusePct * 0.22) : 0.1;

    // Gravity pull aura
    const aura = ctx.createRadialGradient(0, 0, m.radius, 0, 0, m.pullRadius);
    aura.addColorStop(0, `rgba(168, 85, 247, ${fieldAlpha})`);
    aura.addColorStop(0.65, `rgba(168, 85, 247, ${fieldAlpha * 0.35})`);
    aura.addColorStop(1, 'rgba(168, 85, 247, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, m.pullRadius, 0, Math.PI * 2);
    ctx.fill();

    // Contracting inward ring
    const ringScale = 1 - ((m.pulse * 0.28) % 1);
    ctx.strokeStyle = `rgba(192, 132, 252, ${0.32 * ringScale})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, m.radius + ringScale * (m.pullRadius - m.radius), 0, Math.PI * 2);
    ctx.stroke();

    // Outer pull boundary dashed ring
    ctx.strokeStyle = 'rgba(168, 85, 247, 0.24)';
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, m.pullRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Spiked core
    ctx.rotate(m.pulse * 0.45);
    ctx.shadowColor = fusePct > 0.7 ? '#f43f5e' : '#a855f7';
    ctx.shadowBlur = 14;
    ctx.fillStyle = '#1e1038';
    ctx.strokeStyle = fusePct > 0.7 ? '#fb7185' : '#c084fc';
    ctx.lineWidth = 2;
    ctx.beginPath();
    const spikes = 8;
    for (let i = 0; i < spikes * 2; i++) {
      const a = (i / (spikes * 2)) * Math.PI * 2;
      const r = i % 2 === 0 ? m.radius + 4 : m.radius * 0.65;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Radial fuse countdown ring
    if (m.anchored) {
      ctx.rotate(-m.pulse * 0.45);
      ctx.strokeStyle = fusePct > 0.7 ? '#f43f5e' : '#facc15';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, m.radius + 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * fusePct);
      ctx.stroke();
    }

    ctx.fillStyle = fusePct > 0.75 ? '#ffe4e6' : '#e9d5ff';
    ctx.beginPath();
    ctx.arc(0, 0, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  // ── Perimeter Edge Telegraphs ──────────────
  drawEdgeTelegraphs(debrisList) {
    const ctx = this.ctx;
    const minY = HUD_HEIGHT + 14;
    const maxY = this.logicalH - 14;
    const minX = 14;
    const maxX = this.logicalW - 14;

    for (const d of debrisList) {
      if (
        d.type !== DEBRIS_TYPES.ASTEROID &&
        d.type !== DEBRIS_TYPES.SHARD &&
        d.type !== DEBRIS_TYPES.GRAVITY_MINE
      ) {
        continue;
      }

      const off = d.x < 0 || d.x > this.logicalW || d.y < HUD_HEIGHT || d.y > this.logicalH;
      if (!off) continue;

      const cx = Math.max(minX, Math.min(maxX, d.x));
      const cy = Math.max(minY, Math.min(maxY, d.y));
      const angle = d.type === DEBRIS_TYPES.GRAVITY_MINE
        ? Math.atan2(d.targetY - d.y, d.targetX - d.x)
        : Math.atan2(d.vy, d.vx);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.fillStyle = d.type === DEBRIS_TYPES.ASTEROID
        ? 'rgba(251, 146, 60, 0.85)'
        : d.type === DEBRIS_TYPES.GRAVITY_MINE
          ? 'rgba(192, 132, 252, 0.9)'
          : 'rgba(244, 114, 182, 0.85)';
      ctx.beginPath();
      ctx.moveTo(7, 0);
      ctx.lineTo(-4, -4);
      ctx.lineTo(-4, 4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  // ── Particles ──────────────────────────────
  drawParticles(particleSystem) {
    const ctx = this.ctx;
    for (const p of particleSystem.particles) {
      ctx.globalAlpha = p.alpha;
      if (p.type === 'graze' || p.type === 'emp') {
        ctx.fillStyle = `hsl(${p.hue}, 92%, 75%)`;
        ctx.shadowColor = `hsl(${p.hue}, 92%, 65%)`;
        ctx.shadowBlur = 7;
      } else if (p.type === 'heal') {
        ctx.fillStyle = `hsl(${p.hue}, 80%, 65%)`;
        ctx.shadowColor = `hsl(${p.hue}, 80%, 55%)`;
        ctx.shadowBlur = 8;
      } else if (p.type === 'shield') {
        ctx.fillStyle = `hsl(${p.hue}, 80%, 70%)`;
        ctx.shadowColor = `hsl(${p.hue}, 80%, 60%)`;
        ctx.shadowBlur = 6;
      } else {
        ctx.fillStyle = `hsl(${p.hue}, 80%, 60%)`;
        ctx.shadowBlur = 0;
      }
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * p.alpha, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
  }

  // ── Power-Ups ──────────────────────────────
  drawPowerUp(pu) {
    const ctx = this.ctx;
    const pulse = 0.8 + 0.2 * Math.sin(pu.pulse);
    const blinkAlpha = pu.life < 2 ? (0.45 + 0.55 * Math.sin(performance.now() / 55)) : 1;

    ctx.save();
    ctx.globalAlpha = blinkAlpha;

    ctx.strokeStyle = `hsla(${pu.hue}, 90%, 60%, ${0.42 * pulse})`;
    ctx.lineWidth = 2;
    ctx.shadowColor = `hsl(${pu.hue}, 90%, 55%)`;
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.arc(pu.x, pu.y, pu.radius * 1.32 * pulse, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = `hsla(${pu.hue}, 80%, 25%, 0.65)`;
    ctx.beginPath();
    ctx.arc(pu.x, pu.y, pu.radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = `hsla(${pu.hue}, 90%, 65%, 0.9)`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(pu.x, pu.y, pu.radius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.fillStyle = `hsl(${pu.hue}, 90%, 78%)`;
    ctx.font = 'bold 14px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(pu.symbol, pu.x, pu.y + 0.5);
    ctx.restore();
  }

  // ── HUD ────────────────────────────────────
  drawHUD(player, score, elapsed, grazeCount, highScore, slowMoActive, waveNumber) {
    const ctx = this.ctx;
    const pad = 16;
    const now = performance.now();

    // Semi-transparent HUD bar at top
    ctx.fillStyle = 'rgba(6, 8, 15, 0.72)';
    ctx.fillRect(0, 0, this.logicalW, HUD_HEIGHT);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fillRect(0, HUD_HEIGHT - 1, this.logicalW, 1);

    // 1. Hull HP bar (left)
    const barX = pad;
    const barY = 16;
    const barW = 136;
    const barH = 19;
    const hpPct = Math.max(0, Math.min(1, player.hp / player.maxHp));

    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 4);
    ctx.fill();

    const hpHue = hpPct * 120;
    ctx.fillStyle = `hsl(${hpHue}, 82%, 48%)`;
    ctx.shadowColor = `hsl(${hpHue}, 82%, 45%)`;
    ctx.shadowBlur = 8;
    if (hpPct > 0) {
      ctx.beginPath();
      ctx.roundRect(barX, barY, barW * hpPct, barH, 4);
      ctx.fill();
    }
    ctx.shadowBlur = 0;

    ctx.fillStyle = '#ffffff';
    ctx.font = '600 11px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`HULL ${Math.ceil(player.hp)}%`, barX + barW / 2, barY + barH / 2);

    // 2. Shield pill (fixed slot at x=160)
    const shieldX = barX + barW + 8;
    const shieldW = 58;
    ctx.fillStyle = player.shieldActive ? 'rgba(56, 189, 248, 0.24)' : 'rgba(255, 255, 255, 0.04)';
    ctx.beginPath();
    ctx.roundRect(shieldX, barY, shieldW, barH, 4);
    ctx.fill();
    if (player.shieldActive) {
      const shPct = Math.max(0, player.shieldTimer / player.shieldDuration);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.72)';
      ctx.beginPath();
      ctx.roundRect(shieldX, barY, shieldW * shPct, barH, 4);
      ctx.fill();
    }
    ctx.fillStyle = player.shieldActive ? '#ffffff' : 'rgba(193, 203, 216, 0.35)';
    ctx.font = '600 10px Inter, sans-serif';
    ctx.fillText(player.shieldActive ? '◇ SHLD' : '◇ ---', shieldX + shieldW / 2, barY + barH / 2);

    // 3. Surge / EMP Ready bar (fixed slot at x=228)
    const surgeX = shieldX + shieldW + 10;
    const surgeW = 148;
    const surgePct = Math.max(0, Math.min(1, player.surge / player.maxSurge));
    const surgeReady = surgePct >= 1;

    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.beginPath();
    ctx.roundRect(surgeX, barY, surgeW, barH, 4);
    ctx.fill();

    if (surgePct > 0) {
      const sGrad = ctx.createLinearGradient(surgeX, 0, surgeX + surgeW, 0);
      sGrad.addColorStop(0, '#38bdf8');
      sGrad.addColorStop(1, '#06d6a0');
      ctx.fillStyle = sGrad;
      ctx.shadowColor = surgeReady ? '#06d6a0' : '#38bdf8';
      ctx.shadowBlur = surgeReady ? (10 + 6 * Math.sin(now * 0.015)) : 6;
      ctx.beginPath();
      ctx.roundRect(surgeX, barY, surgeW * surgePct, barH, 4);
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    ctx.fillStyle = surgeReady ? '#06080f' : '#e0f2fe';
    ctx.font = surgeReady ? '700 10px Orbitron, sans-serif' : '600 10px Inter, sans-serif';
    ctx.fillText(
      surgeReady ? '⚡ EMP READY [SPACE]' : `⚡ SURGE ${Math.floor(surgePct * 100)}%`,
      surgeX + surgeW / 2,
      barY + barH / 2
    );

    // 4. Center Score + Wave / Slow-Mo
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 19px Orbitron, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(Math.floor(score).toLocaleString(), this.logicalW / 2, 20);

    if (slowMoActive) {
      ctx.fillStyle = '#d8b4fe';
      ctx.font = '700 10px Orbitron, sans-serif';
      ctx.fillText(`◎ SLOW-MO · WAVE ${waveNumber + 1}`, this.logicalW / 2, 40);
    } else {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.78)';
      ctx.font = '600 10px Orbitron, sans-serif';
      ctx.fillText(`WAVE ${waveNumber + 1}`, this.logicalW / 2, 40);
    }

    // 5. Right: Time, Graze & Best
    const mins = Math.floor(elapsed / 60);
    const secs = Math.floor(elapsed % 60);
    const timeStr = `${mins}:${secs.toString().padStart(2, '0')}`;

    ctx.textAlign = 'right';
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 13px Orbitron, sans-serif';
    ctx.fillText(timeStr, this.logicalW - pad, 18);

    ctx.fillStyle = 'rgba(192, 132, 252, 0.92)';
    ctx.font = '600 11px Inter, sans-serif';
    const bestStr = highScore > 0 ? ` · Best ${Math.floor(highScore).toLocaleString()}` : '';
    ctx.fillText(`Graze ×${grazeCount}${bestStr}`, this.logicalW - pad, 38);
  }
}
