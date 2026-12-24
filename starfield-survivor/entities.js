/* ============================================
   Starfield Survivor — Entity Definitions
   ============================================ */

const ARENA_W = 900;
const ARENA_H = 650;
const HUD_HEIGHT = 52;

// ── Player ──────────────────────────────────
class Player {
  constructor(x, y) {
    this.x = x;
    this.y = y;
    this.radius = 14;          // visual radius
    this.hitRadius = 5;        // bullet-hell hitbox (tiny)
    this.maxHp = 100;
    this.hp = this.maxHp;
    this.maxSpeed = 395;       // logical px/sec
    this.vx = 0;
    this.vy = 0;
    this.tilt = 0;             // -1..1 horizontal banking
    this.thrust = 0;           // 0..1 normalized engine output
    this.facingX = 0;
    this.facingY = -1;

    this.trail = [];
    this.maxTrail = 14;
    this._trailAccum = 0;

    this.invincible = false;
    this.invincibleTimer = 0;
    this.invincibleDuration = 1.2; // seconds of i-frames after hit

    this.shieldActive = false;
    this.shieldTimer = 0;
    this.shieldDuration = 7;   // seconds
    this.shieldRadius = 28;
    this.damageFlash = 0;
    this.alive = true;

    // Graze-charged Surge & Phase Dash / EMP
    this.surge = 0;
    this.maxSurge = 100;
    this.dashing = false;
    this.dashTimer = 0;
    this.dashDuration = 0.26;
    this.dashVx = 0;
    this.dashVy = 0;
    this.afterimages = [];
    this._afterimageAccum = 0;
  }

  takeDamage(amount) {
    if (this.invincible || this.dashing) return false;
    if (this.shieldActive) {
      this.shieldActive = false;
      this.shieldTimer = 0;
      this.invincible = true;
      this.invincibleTimer = 0.55;
      return false; // shield absorbed
    }
    this.hp = Math.max(0, this.hp - amount);
    this.damageFlash = 0.3;
    this.invincible = true;
    this.invincibleTimer = this.invincibleDuration;
    if (this.hp <= 0) {
      this.alive = false;
    }
    return true; // damage dealt
  }

  heal(amount) {
    this.hp = Math.min(this.maxHp, this.hp + amount);
  }

  activateShield() {
    this.shieldActive = true;
    this.shieldTimer = this.shieldDuration;
  }

  addSurge(amount) {
    const wasReady = this.surge >= this.maxSurge;
    this.surge = Math.min(this.maxSurge, this.surge + amount);
    return !wasReady && this.surge >= this.maxSurge;
  }

  startDash(dirX, dirY) {
    const len = Math.hypot(dirX, dirY);
    const nx = len > 0.001 ? dirX / len : 0;
    const ny = len > 0.001 ? dirY / len : -1;
    this.surge = 0;
    this.dashing = true;
    this.dashTimer = this.dashDuration;
    this.dashVx = nx * 940;
    this.dashVy = ny * 940;
    this.vx = this.dashVx;
    this.vy = this.dashVy;
    this.facingX = nx;
    this.facingY = ny;
    this.invincible = true;
    this.invincibleTimer = Math.max(this.invincibleTimer, 0.58);
    this._afterimageAccum = 0;
    this.afterimages.unshift({
      x: this.x,
      y: this.y,
      tilt: this.tilt,
      life: 0.36,
      maxLife: 0.36,
    });
  }

  update(dt, input, arenaW, arenaH) {
    const prevX = this.x;
    const prevY = this.y;

    if (this.dashing) {
      this.x += this.dashVx * dt;
      this.y += this.dashVy * dt;
      this.vx = this.dashVx;
      this.vy = this.dashVy;

      this._afterimageAccum += dt;
      while (this._afterimageAccum >= 0.032) {
        this._afterimageAccum -= 0.032;
        this.afterimages.unshift({
          x: this.x,
          y: this.y,
          tilt: this.tilt,
          life: 0.36,
          maxLife: 0.36,
        });
        if (this.afterimages.length > 10) this.afterimages.pop();
      }

      this.dashTimer -= dt;
      if (this.dashTimer <= 0) {
        this.dashing = false;
        this.dashTimer = 0;
        this.vx *= 0.35;
        this.vy *= 0.35;
      }
    } else if (input && input.mode === 'keyboard') {
      const kx = input.keyX || 0;
      const ky = input.keyY || 0;
      const kLen = Math.hypot(kx, ky);
      const nx = kLen > 0 ? kx / kLen : 0;
      const ny = kLen > 0 ? ky / kLen : 0;
      const targetVx = nx * this.maxSpeed;
      const targetVy = ny * this.maxSpeed;
      const blend = Math.min(1, dt * 18);
      this.vx += (targetVx - this.vx) * blend;
      this.vy += (targetVy - this.vy) * blend;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      if (kLen > 0) {
        this.facingX = nx;
        this.facingY = ny;
      }
    } else if (input) {
      const dx = input.targetX - this.x;
      const dy = input.targetY - this.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.75) {
        const step = Math.min(dist, this.maxSpeed * 1.25 * dt);
        this.x += (dx / dist) * step;
        this.y += (dy / dist) * step;
        this.facingX = dx / dist;
        this.facingY = dy / dist;
      }
      if (dt > 0) {
        this.vx = (this.x - prevX) / dt;
        this.vy = (this.y - prevY) / dt;
      }
    }

    // Clamp inside logical arena below top HUD bar
    const minY = HUD_HEIGHT + 4 + this.radius;
    const maxY = arenaH - this.radius;
    const minX = this.radius;
    const maxX = arenaW - this.radius;

    if (this.x < minX) { this.x = minX; if (this.vx < 0) this.vx = 0; }
    if (this.x > maxX) { this.x = maxX; if (this.vx > 0) this.vx = 0; }
    if (this.y < minY) { this.y = minY; if (this.vy < 0) this.vy = 0; }
    if (this.y > maxY) { this.y = maxY; if (this.vy > 0) this.vy = 0; }

    // Banking tilt & normalized thrust
    const speedMag = Math.hypot(this.vx, this.vy);
    const targetTilt = Math.max(-1, Math.min(1, this.vx / this.maxSpeed));
    const targetThrust = Math.max(0, Math.min(1, speedMag / this.maxSpeed));
    const animBlend = Math.min(1, dt * 14);
    this.tilt += (targetTilt - this.tilt) * animBlend;
    this.thrust += (targetThrust - this.thrust) * animBlend;

    // Frame-rate-independent trail
    this._trailAccum += dt;
    while (this._trailAccum >= 1 / 60) {
      this._trailAccum -= 1 / 60;
      this.trail.unshift({ x: this.x, y: this.y, alpha: 1 });
      if (this.trail.length > this.maxTrail) this.trail.pop();
    }
    for (let i = 0; i < this.trail.length; i++) {
      this.trail[i].alpha = 1 - i / this.maxTrail;
    }

    // Decay afterimages
    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      this.afterimages[i].life -= dt;
      if (this.afterimages[i].life <= 0) {
        this.afterimages.splice(i, 1);
      }
    }

    // Timers
    if (this.invincible) {
      this.invincibleTimer -= dt;
      if (this.invincibleTimer <= 0) {
        this.invincible = false;
        this.invincibleTimer = 0;
      }
    }
    if (this.shieldActive) {
      this.shieldTimer -= dt;
      if (this.shieldTimer <= 0) {
        this.shieldActive = false;
        this.shieldTimer = 0;
      }
    }
    if (this.damageFlash > 0) {
      this.damageFlash = Math.max(0, this.damageFlash - dt);
    }
  }
}

// ── Debris Types ────────────────────────────

const DEBRIS_TYPES = {
  ASTEROID: 'asteroid',
  SHARD: 'shard',
  PULSE_RING: 'pulse_ring',
  LASER_BEAM: 'laser_beam',
  COMET: 'comet',
  GRAVITY_MINE: 'gravity_mine',
};

class Asteroid {
  constructor(x, y, vx, vy, size) {
    this.type = DEBRIS_TYPES.ASTEROID;
    this.x = x;
    this.y = y;
    this.vx = vx;
    this.vy = vy;
    this.radius = size || 18 + Math.random() * 18;
    this.rotation = Math.random() * Math.PI * 2;
    this.rotSpeed = (Math.random() - 0.5) * 2;
    this.damage = 15;
    this.dead = false;
    this._grazed = false;
    this.vertices = this._generateShape();
    this.hue = 20 + Math.random() * 30; // orange-red
  }

  _generateShape() {
    const points = 7 + Math.floor(Math.random() * 4);
    const verts = [];
    for (let i = 0; i < points; i++) {
      const angle = (i / points) * Math.PI * 2;
      const r = this.radius * (0.7 + Math.random() * 0.3);
      verts.push({ x: Math.cos(angle) * r, y: Math.sin(angle) * r });
    }
    return verts;
  }

  update(dt) {
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.rotation += this.rotSpeed * dt;
  }

  isOffScreen(w, h) {
    const margin = this.radius + 70;
    return this.x < -margin || this.x > w + margin || this.y < -margin || this.y > h + margin;
  }
}

class Shard {
  constructor(x, y, vx, vy) {
    this.type = DEBRIS_TYPES.SHARD;
    this.x = x;
    this.y = y;
    this.vx = vx;
    this.vy = vy;
    this.radius = 5;
    this.damage = 8;
    this.dead = false;
    this._grazed = false;
    this.life = 0;
    this.hue = 280 + Math.random() * 60; // purple-pink
  }

  update(dt) {
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.life += dt;
  }

  isOffScreen(w, h) {
    const margin = 50;
    return this.x < -margin || this.x > w + margin || this.y < -margin || this.y > h + margin;
  }
}

class PulseRing {
  constructor(cx, cy, maxRadius, gapAngle, gapSize, speed) {
    this.type = DEBRIS_TYPES.PULSE_RING;
    this.cx = cx;
    this.cy = cy;
    this.radius = 18;
    this.maxRadius = maxRadius || 950;
    this.thickness = 8;
    this.gapAngle = gapAngle;        // where the gap is (radians)
    this.gapSize = gapSize || 0.65;  // gap arc size (radians)
    this.speed = speed || 180;
    this.damage = 12;
    this.dead = false;
    this._grazed = false;
    this.phase = 'telegraph';        // 'telegraph' → 'expand'
    this.telegraphDuration = 0.65;
    this.timer = 0;
    this.hue = 180 + Math.random() * 30; // cyan
  }

  update(dt) {
    if (this.phase === 'telegraph') {
      this.timer += dt;
      if (this.timer >= this.telegraphDuration) {
        this.phase = 'expand';
        this.radius = 18;
      }
      return;
    }
    this.radius += this.speed * dt;
    if (this.radius > this.maxRadius) {
      this.dead = true;
    }
  }

  _inGap(dx, dy) {
    const angle = Math.atan2(dy, dx);
    const diff = Math.abs(Math.atan2(Math.sin(angle - this.gapAngle), Math.cos(angle - this.gapAngle)));
    return diff <= this.gapSize / 2;
  }

  collidesWithPoint(px, py, pointRadius) {
    if (this.phase !== 'expand') return false;
    const dx = px - this.cx;
    const dy = py - this.cy;
    const dist = Math.hypot(dx, dy);
    const innerR = this.radius - this.thickness / 2;
    const outerR = this.radius + this.thickness / 2;
    if (dist + pointRadius < innerR || dist - pointRadius > outerR) return false;
    return !this._inGap(dx, dy);
  }

  checkGapGraze(px, py, playerRadius) {
    if (this.phase !== 'expand' || this._grazed) return false;
    const dx = px - this.cx;
    const dy = py - this.cy;
    const dist = Math.hypot(dx, dy);
    if (Math.abs(dist - this.radius) <= this.thickness + playerRadius && this._inGap(dx, dy)) {
      this._grazed = true;
      return true;
    }
    return false;
  }

  isOffScreen() {
    return this.dead;
  }
}

class LaserBeam {
  constructor(originX, originY, angle, arenaW, arenaH) {
    this.type = DEBRIS_TYPES.LASER_BEAM;
    this.originX = originX;
    this.originY = originY;
    this.angle = angle;
    this.canvasW = arenaW;
    this.canvasH = arenaH;
    this.telegraphDuration = 1.2;   // seconds of warning line
    this.fireDuration = 0.4;        // seconds beam is active
    this.timer = 0;
    this.width = 6;
    this.damage = 20;
    this.dead = false;
    this._grazed = false;
    this.justFired = false;
    this.phase = 'telegraph';       // 'telegraph' → 'fire' → dead
    this.hue = 0;                   // red
    const len = Math.hypot(arenaW, arenaH) + 80;
    this.endX = originX + Math.cos(angle) * len;
    this.endY = originY + Math.sin(angle) * len;
  }

  update(dt) {
    this.justFired = false;
    this.timer += dt;
    if (this.phase === 'telegraph' && this.timer >= this.telegraphDuration) {
      this.phase = 'fire';
      this.timer = 0;
      this.justFired = true;
    } else if (this.phase === 'fire' && this.timer >= this.fireDuration) {
      this.dead = true;
    }
  }

  distanceToPoint(px, py) {
    const vx = this.endX - this.originX;
    const vy = this.endY - this.originY;
    const lenSq = vx * vx + vy * vy;
    if (lenSq < 0.0001) return Math.hypot(px - this.originX, py - this.originY);
    const t = Math.max(0, Math.min(1, ((px - this.originX) * vx + (py - this.originY) * vy) / lenSq));
    const projX = this.originX + t * vx;
    const projY = this.originY + t * vy;
    return Math.hypot(px - projX, py - projY);
  }

  collidesWithPoint(px, py, pointRadius) {
    if (this.phase !== 'fire') return false;
    return this.distanceToPoint(px, py) < this.width / 2 + pointRadius;
  }

  isOffScreen() {
    return this.dead;
  }
}

class Comet {
  constructor(x, y, vx, vy, arenaW, arenaH) {
    this.type = DEBRIS_TYPES.COMET;
    this.x = x;
    this.y = y;
    this.originX = x;
    this.originY = y;
    this.vx = vx;
    this.vy = vy;
    this.angle = Math.atan2(vy, vx);
    this.radius = 10;
    this.damage = 18;
    this.dead = false;
    this._grazed = false;
    this.phase = 'telegraph';       // 'telegraph' → 'active'
    this.telegraphDuration = 0.82;
    this.timer = 0;
    this.trail = [];
    this.maxTrail = 20;
    this._trailAccum = 0;
    this.hue = 40 + Math.random() * 20; // golden

    const w = arenaW || ARENA_W;
    const h = arenaH || ARENA_H;
    const len = Math.hypot(w, h) + 120;
    this.endX = x + Math.cos(this.angle) * len;
    this.endY = y + Math.sin(this.angle) * len;
    this.lockX = Math.max(12, Math.min(w - 12, x));
    this.lockY = Math.max(HUD_HEIGHT + 12, Math.min(h - 12, y));
  }

  update(dt) {
    if (this.phase === 'telegraph') {
      this.timer += dt;
      if (this.timer >= this.telegraphDuration) {
        this.phase = 'active';
      }
      return;
    }

    this.x += this.vx * dt;
    this.y += this.vy * dt;

    this._trailAccum += dt;
    while (this._trailAccum >= 1 / 60) {
      this._trailAccum -= 1 / 60;
      this.trail.unshift({ x: this.x, y: this.y, alpha: 1 });
      if (this.trail.length > this.maxTrail) this.trail.pop();
    }
    for (let i = 0; i < this.trail.length; i++) {
      this.trail[i].alpha = 1 - i / this.maxTrail;
    }
  }

  isOffScreen(w, h) {
    if (this.phase === 'telegraph') return false;
    const margin = 80;
    return this.x < -margin || this.x > w + margin || this.y < -margin || this.y > h + margin;
  }
}

class GravityMine {
  constructor(x, y, targetX, targetY) {
    this.type = DEBRIS_TYPES.GRAVITY_MINE;
    this.x = x;
    this.y = y;
    this.targetX = targetX;
    this.targetY = targetY;
    this.radius = 15;
    this.pullRadius = 140;
    this.pullStrength = 145;
    this.damage = 16;
    this.hue = 285;
    this.dead = false;
    this._grazed = false;
    this.anchored = false;
    this.fuseDuration = 2.4;
    this.fuseTimer = 0;
    this.pulse = Math.random() * Math.PI * 2;
    this.readyToDetonate = false;
  }

  update(dt) {
    this.pulse += dt * 4;
    if (!this.anchored) {
      const dx = this.targetX - this.x;
      const dy = this.targetY - this.y;
      const dist = Math.hypot(dx, dy);
      const speed = 210 * dt;
      if (dist <= speed || dist < 2) {
        this.x = this.targetX;
        this.y = this.targetY;
        this.anchored = true;
      } else {
        this.x += (dx / dist) * speed;
        this.y += (dy / dist) * speed;
      }
    } else {
      this.fuseTimer += dt;
      if (this.fuseTimer >= this.fuseDuration) {
        this.readyToDetonate = true;
        this.dead = true;
      }
    }
  }

  isOffScreen(w, h) {
    if (this.dead) return true;
    const margin = 100;
    return this.x < -margin || this.x > w + margin || this.y < -margin || this.y > h + margin;
  }
}

// ── Particles ───────────────────────────────

class Particle {
  constructor(x, y, vx, vy, life, size, hue, type) {
    this.x = x;
    this.y = y;
    this.vx = vx;
    this.vy = vy;
    this.life = life;
    this.maxLife = life;
    this.size = size;
    this.hue = hue;
    this.type = type || 'spark'; // 'spark', 'graze', 'heal', 'shield', 'emp'
    this.dead = false;
  }

  update(dt) {
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    const drag = Math.pow(0.28, dt);
    this.vx *= drag;
    this.vy *= drag;
    this.life -= dt;
    if (this.life <= 0) this.dead = true;
  }

  get alpha() {
    return Math.max(0, this.life / this.maxLife);
  }
}

class ParticleSystem {
  constructor() {
    this.particles = [];
  }

  emit(x, y, count, opts = {}) {
    const {
      hue = 180,
      speed = 100,
      life = 0.6,
      size = 3,
      type = 'spark',
      spread = Math.PI * 2,
      direction = 0,
    } = opts;
    for (let i = 0; i < count; i++) {
      const angle = direction - spread / 2 + Math.random() * spread;
      const spd = speed * (0.3 + Math.random() * 0.7);
      this.particles.push(new Particle(
        x, y,
        Math.cos(angle) * spd,
        Math.sin(angle) * spd,
        life * (0.5 + Math.random() * 0.5),
        size * (0.5 + Math.random() * 0.5),
        hue + (Math.random() - 0.5) * 30,
        type,
      ));
    }
  }

  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      this.particles[i].update(dt);
      if (this.particles[i].dead) {
        this.particles.splice(i, 1);
      }
    }
  }
}

// ── Power-Ups ───────────────────────────────

const POWERUP_TYPES = {
  SHIELD: 'shield',
  HEALTH: 'health',
  SLOW_MO: 'slow_mo',
};

class PowerUp {
  constructor(x, y, type) {
    this.x = x;
    this.y = y;
    this.type = type;
    this.radius = 14;
    this.bobOffset = Math.random() * Math.PI * 2;
    this.dead = false;
    this.life = 9; // despawn after 9 seconds if not collected
    this.spawnY = y;
    this.pulse = 0;
  }

  update(dt) {
    this.pulse += dt * 3;
    this.y = this.spawnY + Math.sin(this.pulse + this.bobOffset) * 6;
    this.life -= dt;
    if (this.life <= 0) this.dead = true;
  }

  get hue() {
    switch (this.type) {
      case POWERUP_TYPES.SHIELD: return 200;   // blue
      case POWERUP_TYPES.HEALTH: return 120;   // green
      case POWERUP_TYPES.SLOW_MO: return 280;  // purple
      default: return 60;
    }
  }

  get symbol() {
    switch (this.type) {
      case POWERUP_TYPES.SHIELD: return '◇';
      case POWERUP_TYPES.HEALTH: return '+';
      case POWERUP_TYPES.SLOW_MO: return '◎';
      default: return '?';
    }
  }
}

// ── Background Stars ────────────────────────

class StarField {
  constructor(arenaW, arenaH, layers) {
    this.layers = [];
    const layerDefs = layers || [
      { count: 68, speed: 16, size: 1.0, alpha: 0.35 },
      { count: 38, speed: 38, size: 1.5, alpha: 0.55 },
      { count: 16, speed: 78, size: 2.4, alpha: 0.75 },
    ];
    for (const def of layerDefs) {
      const stars = [];
      for (let i = 0; i < def.count; i++) {
        stars.push({
          x: Math.random() * arenaW,
          y: Math.random() * arenaH,
          size: def.size * (0.6 + Math.random() * 0.4),
          alpha: def.alpha * (0.6 + Math.random() * 0.4),
          twinkle: Math.random() * Math.PI * 2,
        });
      }
      this.layers.push({ stars, speed: def.speed });
    }
  }

  update(dt, arenaW, arenaH) {
    for (const layer of this.layers) {
      for (const star of layer.stars) {
        star.y += layer.speed * dt;
        star.twinkle += dt * 2;
        if (star.y > arenaH + 5) {
          star.y = -5;
          star.x = Math.random() * arenaW;
        }
      }
    }
  }
}
