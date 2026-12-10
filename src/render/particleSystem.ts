import { Container, Sprite } from 'pixi.js';
import type { GameTextureAtlas } from './textures';

interface Particle {
  sprite: Sprite;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  maxAge: number;
  startScale: number;
  endScale: number;
  startAlpha: number;
  drag: number;
}

export class ParticleSystem {
  readonly underLightLayer = new Container();
  readonly glowLayer = new Container();
  private readonly particles: Particle[] = [];
  private readonly atlas: GameTextureAtlas;

  constructor(atlas: GameTextureAtlas) {
    this.atlas = atlas;
  }

  clear(): void {
    for (const p of this.particles) {
      p.sprite.destroy();
    }
    this.particles.length = 0;
  }

  spawnEmber(x: number, y: number, speed = 22): void {
    const angle = Math.random() * Math.PI * 2;
    const mag = Math.random() * speed;
    this.addParticle({
      layer: this.glowLayer,
      texture: this.atlas.spark,
      x: x + (Math.random() - 0.5) * 6,
      y: y + (Math.random() - 0.5) * 6,
      vx: Math.cos(angle) * mag,
      vy: Math.sin(angle) * mag - 14 - Math.random() * 14,
      maxAge: 0.35 + Math.random() * 0.4,
      startScale: 0.35 + Math.random() * 0.35,
      endScale: 0.05,
      startAlpha: 0.9,
      tint: Math.random() > 0.4 ? 0xffa042 : 0xffe29c,
      additive: true,
      drag: 1.5,
    });
  }

  spawnSparks(x: number, y: number, count: number, baseAngle = 0, spread = Math.PI * 2): void {
    for (let i = 0; i < count; i++) {
      const a = baseAngle + (Math.random() - 0.5) * spread;
      const spd = 65 + Math.random() * 140;
      this.addParticle({
        layer: this.glowLayer,
        texture: this.atlas.spark,
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        maxAge: 0.22 + Math.random() * 0.24,
        startScale: 0.45 + Math.random() * 0.35,
        endScale: 0.05,
        startAlpha: 1,
        tint: 0xffd27a,
        additive: true,
        drag: 5.2,
      });
    }
  }

  spawnSmoke(x: number, y: number, count = 2): void {
    for (let i = 0; i < count; i++) {
      this.addParticle({
        layer: this.underLightLayer,
        texture: this.atlas.smoke,
        x: x + (Math.random() - 0.5) * 6,
        y: y + (Math.random() - 0.5) * 6,
        vx: (Math.random() - 0.5) * 14,
        vy: -10 - Math.random() * 14,
        maxAge: 0.85 + Math.random() * 0.55,
        startScale: 0.35,
        endScale: 1.15,
        startAlpha: 0.55,
        tint: 0x8a827d,
        additive: false,
        drag: 1.2,
      });
    }
  }

  spawnBloodBurst(x: number, y: number, dirAngle: number, count = 12): void {
    for (let i = 0; i < count; i++) {
      const a = dirAngle + (Math.random() - 0.5) * 1.4;
      const spd = 45 + Math.random() * 135;
      this.addParticle({
        layer: this.underLightLayer,
        texture: this.atlas.spark,
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        maxAge: 0.26 + Math.random() * 0.24,
        startScale: 0.45 + Math.random() * 0.4,
        endScale: 0.15,
        startAlpha: 0.92,
        tint: Math.random() > 0.3 ? 0x8f1117 : 0x52080b,
        additive: false,
        drag: 6.5,
      });
    }
  }

  spawnDustMote(x: number, y: number): void {
    this.addParticle({
      layer: this.underLightLayer,
      texture: this.atlas.spark,
      x,
      y,
      vx: (Math.random() - 0.5) * 8,
      vy: -3 - Math.random() * 5,
      maxAge: 1.6 + Math.random() * 1.4,
      startScale: 0.18 + Math.random() * 0.14,
      endScale: 0.08,
      startAlpha: 0.36,
      tint: 0xffd8ad,
      additive: false,
      drag: 0.4,
    });
  }

  update(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.sprite.destroy();
        this.particles.splice(i, 1);
        continue;
      }

      const damp = Math.max(0, 1 - p.drag * dt);
      p.vx *= damp;
      p.vy *= damp;
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      const t = p.age / p.maxAge;
      p.sprite.position.set(p.x, p.y);
      const scale = p.startScale + (p.endScale - p.startScale) * t;
      p.sprite.scale.set(scale);
      p.sprite.alpha = p.startAlpha * (1 - t);
    }
  }

  private addParticle(opts: {
    layer: Container;
    texture: GameTextureAtlas['spark'];
    x: number;
    y: number;
    vx: number;
    vy: number;
    maxAge: number;
    startScale: number;
    endScale: number;
    startAlpha: number;
    tint: number;
    additive: boolean;
    drag: number;
  }): void {
    if (this.particles.length > 260) return;

    const sprite = new Sprite(opts.texture);
    sprite.anchor.set(0.5);
    sprite.position.set(opts.x, opts.y);
    sprite.scale.set(opts.startScale);
    sprite.alpha = opts.startAlpha;
    sprite.tint = opts.tint;
    if (opts.additive) {
      sprite.blendMode = 'add';
    }
    opts.layer.addChild(sprite);

    this.particles.push({
      sprite,
      x: opts.x,
      y: opts.y,
      vx: opts.vx,
      vy: opts.vy,
      age: 0,
      maxAge: opts.maxAge,
      startScale: opts.startScale,
      endScale: opts.endScale,
      startAlpha: opts.startAlpha,
      drag: opts.drag,
    });
  }
}
