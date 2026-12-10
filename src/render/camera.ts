import { clamp } from '../engine/math';

export class Camera2D {
  x = 0;
  y = 0;
  zoom = 1.28; // Claustrophobic close-up framing!
  private trauma = 0;
  shakeOffsetX = 0;
  shakeOffsetY = 0;
  private shakeClock = 0;

  snapTo(x: number, y: number): void {
    this.x = x;
    this.y = y;
    this.trauma = 0;
    this.shakeOffsetX = 0;
    this.shakeOffsetY = 0;
  }

  addTrauma(amount: number): void {
    this.trauma = clamp(this.trauma + amount, 0, 1);
  }

  update(
    targetX: number,
    targetY: number,
    aimOffsetX: number,
    aimOffsetY: number,
    dt: number,
  ): void {
    // Subtle mouse peek (kept small so darkness stays claustrophobic)
    const desiredX = targetX + clamp(aimOffsetX * 0.12, -32, 32);
    const desiredY = targetY + clamp(aimOffsetY * 0.12, -32, 32);

    const follow = Math.min(1, 7.5 * dt);
    this.x += (desiredX - this.x) * follow;
    this.y += (desiredY - this.y) * follow;

    this.shakeClock += dt * 42;
    if (this.trauma > 0) {
      const intensity = this.trauma * this.trauma * 11;
      this.shakeOffsetX = Math.sin(this.shakeClock * 1.7) * intensity;
      this.shakeOffsetY = Math.cos(this.shakeClock * 2.3) * intensity;
      this.trauma = Math.max(0, this.trauma - dt * 2.2);
    } else {
      this.shakeOffsetX = 0;
      this.shakeOffsetY = 0;
    }
  }

  screenToWorld(
    screenX: number,
    screenY: number,
    viewportWidth: number,
    viewportHeight: number,
  ): { x: number; y: number } {
    return {
      x: (screenX - viewportWidth * 0.5) / this.zoom + this.x,
      y: (screenY - viewportHeight * 0.5) / this.zoom + this.y,
    };
  }

  worldToScreen(
    worldX: number,
    worldY: number,
    viewportWidth: number,
    viewportHeight: number,
  ): { x: number; y: number } {
    return {
      x: (worldX - this.x + this.shakeOffsetX) * this.zoom + viewportWidth * 0.5,
      y: (worldY - this.y + this.shakeOffsetY) * this.zoom + viewportHeight * 0.5,
    };
  }
}
