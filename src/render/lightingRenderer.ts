import { CanvasSource, Container, Sprite, Texture } from 'pixi.js';
import { computeVisibilityPolygon } from '../engine/visibility';
import { getActiveLightSnapshots } from '../game/systems/torchSystem';
import type { WorldState } from '../game/types';
import type { Camera2D } from './camera';

export class LightingRenderer {
  readonly lightmapSprite: Sprite;
  readonly vignetteSprite: Sprite;
  readonly additiveBloomLayer: Container;

  private readonly lightCanvas: HTMLCanvasElement;
  private readonly lightCtx: CanvasRenderingContext2D;
  private readonly lightSource: CanvasSource;
  private readonly lightTexture: Texture;

  private readonly vignetteCanvas: HTMLCanvasElement;
  private readonly vignetteCtx: CanvasRenderingContext2D;
  private readonly vignetteSource: CanvasSource;
  private readonly vignetteTexture: Texture;

  private readonly resolutionScale = 0.65;
  private viewportW = 1280;
  private viewportH = 720;
  private lastVignetteKey = '';

  constructor() {
    this.lightCanvas = document.createElement('canvas');
    this.lightCanvas.width = 640;
    this.lightCanvas.height = 360;
    this.lightCtx = this.lightCanvas.getContext('2d')!;
    this.lightSource = new CanvasSource({ resource: this.lightCanvas });
    this.lightTexture = new Texture({ source: this.lightSource });

    this.lightmapSprite = new Sprite(this.lightTexture);
    this.lightmapSprite.blendMode = 'multiply';

    this.additiveBloomLayer = new Container();

    this.vignetteCanvas = document.createElement('canvas');
    this.vignetteCanvas.width = 512;
    this.vignetteCanvas.height = 512;
    this.vignetteCtx = this.vignetteCanvas.getContext('2d')!;
    this.vignetteSource = new CanvasSource({ resource: this.vignetteCanvas });
    this.vignetteTexture = new Texture({ source: this.vignetteSource });

    this.vignetteSprite = new Sprite(this.vignetteTexture);
    this.redrawVignette(0, 0);
  }

  resize(width: number, height: number): void {
    this.viewportW = Math.max(1, width);
    this.viewportH = Math.max(1, height);

    const lw = Math.max(64, Math.round(this.viewportW * this.resolutionScale));
    const lh = Math.max(64, Math.round(this.viewportH * this.resolutionScale));
    if (this.lightCanvas.width !== lw || this.lightCanvas.height !== lh) {
      this.lightCanvas.width = lw;
      this.lightCanvas.height = lh;
      this.lightSource.resize(lw, lh);
    }

    this.lightmapSprite.width = this.viewportW;
    this.lightmapSprite.height = this.viewportH;
    this.vignetteSprite.width = this.viewportW;
    this.vignetteSprite.height = this.viewportH;
  }

  update(state: Readonly<WorldState>, camera: Camera2D): void {
    const ctx = this.lightCtx;
    const scale = this.resolutionScale;
    const cw = this.lightCanvas.width;
    const ch = this.lightCanvas.height;

    // 1. Pitch-black ambient darkness
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#010102';
    ctx.fillRect(0, 0, cw, ch);

    // 2. Accumulate lights additively
    ctx.globalCompositeOperation = 'lighter';
    const lights = getActiveLightSnapshots(state as WorldState);
    const segments = state.map.wallSegments;

    for (let i = 0; i < lights.length; i++) {
      const light = lights[i];
      const effectiveRadius =
        light.kind === 'personal' && state.phase === 'title' ? light.radius * 2.5 : light.radius;

      const screenPos = camera.worldToScreen(
        light.x,
        light.y,
        this.viewportW,
        this.viewportH,
      );
      const sx = screenPos.x * scale;
      const sy = screenPos.y * scale;
      const sr = effectiveRadius * camera.zoom * scale;

      if (sx + sr < 0 || sx - sr > cw || sy + sr < 0 || sy - sr > ch) {
        continue;
      }

      ctx.save();

      // Ground-level lights cast real 2D raycast shadows behind walls/pillars;
      // Overhead Sky-Flare light bombs hang high in the air and flood across the whole screen!
      if (!light.overhead) {
        const poly = computeVisibilityPolygon(light.x, light.y, effectiveRadius, segments);
        if (poly.length < 3) {
          ctx.restore();
          continue;
        }
        ctx.beginPath();
        for (let p = 0; p < poly.length; p++) {
          const pt = camera.worldToScreen(poly[p].x, poly[p].y, this.viewportW, this.viewportH);
          const px = pt.x * scale;
          const py = pt.y * scale;
          if (p === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.clip();
      }

      const intensity = Math.min(1.0, light.intensity);
      const grad = ctx.createRadialGradient(sx, sy, Math.max(1, sr * 0.04), sx, sy, sr);
      if (light.kind === 'personal') {
        // Suffocating tight personal wick
        grad.addColorStop(0, `rgba(250, 214, 168, ${intensity * 0.94})`);
        grad.addColorStop(0.45, `rgba(210, 128, 58, ${intensity * 0.68})`);
        grad.addColorStop(0.78, `rgba(92, 36, 14, ${intensity * 0.25})`);
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      } else if (light.kind === 'swing') {
        // Stark brief steel spark flash when swinging the shovel
        grad.addColorStop(0, `rgba(255, 244, 224, ${intensity * 0.96})`);
        grad.addColorStop(0.4, `rgba(255, 198, 134, ${intensity * 0.65})`);
        grad.addColorStop(0.75, `rgba(145, 76, 36, ${intensity * 0.24})`);
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      } else if (light.kind === 'flare') {
        // Blinding overhead magnesium sky-flare illuminating the entire screen around its fixed anchor
        grad.addColorStop(0, `rgba(255, 250, 236, ${intensity})`);
        grad.addColorStop(0.55, `rgba(242, 214, 168, ${intensity * 0.92})`);
        grad.addColorStop(0.84, `rgba(170, 128, 86, ${intensity * 0.56})`);
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      } else if (light.kind === 'bile') {
        // Sickly luminescent green halo so enemy bile projectiles remain readable in pitch darkness
        grad.addColorStop(0, `rgba(182, 245, 118, ${intensity * 0.88})`);
        grad.addColorStop(0.5, `rgba(92, 168, 54, ${intensity * 0.56})`);
        grad.addColorStop(0.82, `rgba(38, 86, 26, ${intensity * 0.24})`);
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      } else {
        // Thrown pitch torch
        grad.addColorStop(0, `rgba(255, 240, 200, ${intensity})`);
        grad.addColorStop(0.42, `rgba(255, 170, 82, ${intensity * 0.9})`);
        grad.addColorStop(0.76, `rgba(162, 62, 20, ${intensity * 0.45})`);
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      }

      ctx.fillStyle = grad;
      ctx.fillRect(sx - sr, sy - sr, sr * 2, sr * 2);
      ctx.restore();
    }

    this.lightSource.update();

    const pulse =
      state.dreadLevel > 0.12
        ? (0.5 + 0.5 * Math.sin(state.time * (3.5 + state.dreadLevel * 5.8))) * state.dreadLevel
        : 0;
    const hurt = state.player.hurtFlashTimer / 0.48;
    const vignetteKey = `${Math.round(pulse * 20)}:${Math.round(hurt * 20)}`;
    if (vignetteKey !== this.lastVignetteKey) {
      this.lastVignetteKey = vignetteKey;
      this.redrawVignette(pulse, hurt);
    }
  }

  private redrawVignette(dreadPulse: number, hurtFlash: number): void {
    const ctx = this.vignetteCtx;
    const s = 512;
    const half = s * 0.5;
    ctx.clearRect(0, 0, s, s);

    const crimson = Math.min(0.68, hurtFlash * 0.55 + dreadPulse * 0.18);
    const edgeDark = Math.min(0.92, 0.58 + dreadPulse * 0.28);

    const grad = ctx.createRadialGradient(half, half, s * 0.22, half, half, s * 0.56);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    grad.addColorStop(0.66, `rgba(${Math.round(105 * crimson)}, 4, 6, ${crimson * 0.36})`);
    grad.addColorStop(1, `rgba(${Math.round(140 * crimson)}, 2, 4, ${edgeDark})`);

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, s, s);
    this.vignetteSource.update();
  }
}
