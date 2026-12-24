/**
 * Bit Breaker — Frame-Rate Independent Particle, Shockwave & Callout System
 */

class Particle {
  constructor(x, y, color, speed, size, gravity = 180) {
    this.x = x;
    this.y = y;
    this.color = color;

    const angle = Math.random() * Math.PI * 2;
    const velocity = (0.35 + Math.random() * 0.65) * speed;
    this.vx = Math.cos(angle) * velocity;
    this.vy = Math.sin(angle) * velocity;

    this.size = Math.random() * size + 1.2;
    this.gravity = gravity;
    this.life = 1.0;
    this.decay = 1.6 + Math.random() * 1.4;
  }

  update(dt) {
    const drag = Math.pow(0.95, dt * 60);
    this.vx *= drag;
    this.vy = this.vy * drag + this.gravity * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.life -= this.decay * dt;
  }

  draw(ctx) {
    const alpha = Math.max(0, this.life);
    if (alpha <= 0) return;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = this.color;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
    ctx.fill();
  }
}

class ShockwaveRing {
  constructor(x, y, color, maxRadius = 85, lineWidth = 4) {
    this.x = x;
    this.y = y;
    this.color = color;
    this.radius = 8;
    this.maxRadius = maxRadius;
    this.lineWidth = lineWidth;
    this.life = 1.0;
    this.decay = 3.2;
  }

  update(dt) {
    this.life -= this.decay * dt;
    const progress = Math.min(1, 1 - this.life);
    this.radius = 8 + (this.maxRadius - 8) * (1 - Math.pow(1 - progress, 2));
  }

  draw(ctx) {
    const alpha = Math.max(0, this.life);
    if (alpha <= 0) return;
    ctx.globalAlpha = alpha * 0.85;
    ctx.strokeStyle = this.color;
    ctx.lineWidth = Math.max(1, this.lineWidth * alpha);
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
    ctx.stroke();
  }
}

class FloatingText {
  constructor(x, y, text, color) {
    this.x = x;
    this.y = y;
    this.text = text;
    this.color = color;
    this.vy = -48;
    this.life = 1.0;
    this.decay = 1.35;
  }

  update(dt) {
    this.y += this.vy * dt;
    this.vy *= Math.pow(0.96, dt * 60);
    this.life -= this.decay * dt;
  }

  draw(ctx) {
    const alpha = Math.max(0, this.life);
    if (alpha <= 0) return;
    ctx.globalAlpha = alpha;
    ctx.font = '700 13px Orbitron, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#050510';
    ctx.fillText(this.text, this.x + 1, this.y + 1);
    ctx.fillStyle = this.color;
    ctx.fillText(this.text, this.x, this.y);
  }
}

class ParticleSystem {
  constructor() {
    this.particles = [];
    this.rings = [];
    this.texts = [];
  }

  emit(x, y, color, count = 12, speed = 220, size = 2.6) {
    for (let i = 0; i < count; i++) {
      this.particles.push(new Particle(x, y, color, speed, size, 160));
    }
  }

  emitSparks(x, y, color, count = 8) {
    for (let i = 0; i < count; i++) {
      const p = new Particle(x, y, color, 280, 1.8, 90);
      p.decay = 2.8 + Math.random() * 1.4;
      this.particles.push(p);
    }
  }

  emitRing(x, y, color, maxRadius = 85, lineWidth = 4) {
    this.rings.push(new ShockwaveRing(x, y, color, maxRadius, lineWidth));
  }

  emitText(x, y, text, color = '#ffffff') {
    this.texts.push(new FloatingText(x, y, text, color));
  }

  clear() {
    this.particles = [];
    this.rings = [];
    this.texts = [];
  }

  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      this.particles[i].update(dt);
      if (this.particles[i].life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      this.rings[i].update(dt);
      if (this.rings[i].life <= 0) this.rings.splice(i, 1);
    }
    for (let i = this.texts.length - 1; i >= 0; i--) {
      this.texts[i].update(dt);
      if (this.texts[i].life <= 0) this.texts.splice(i, 1);
    }
  }

  draw(ctx) {
    ctx.save();
    for (let i = 0; i < this.rings.length; i++) {
      this.rings[i].draw(ctx);
    }
    for (let i = 0; i < this.particles.length; i++) {
      this.particles[i].draw(ctx);
    }
    for (let i = 0; i < this.texts.length; i++) {
      this.texts[i].draw(ctx);
    }
    ctx.restore();
  }
}
