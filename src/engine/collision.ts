import { clamp } from './math';

export interface CollisionGrid {
  readonly width: number;
  readonly height: number;
  readonly tileSize: number;
  isSolid(tx: number, ty: number): boolean;
}

export interface CircleCollisionResult {
  x: number;
  y: number;
  collided: boolean;
  normalX: number;
  normalY: number;
}

export interface RaycastHit {
  hit: boolean;
  distance: number;
  x: number;
  y: number;
  normalX: number;
  normalY: number;
  tileX: number;
  tileY: number;
}

/**
 * Resolves a circle against solid tiles in a grid using iterative closest-point pushout.
 * Produces smooth wall sliding even around tight claustrophobic corners.
 */
export function resolveCircleGridCollision(
  startX: number,
  startY: number,
  radius: number,
  grid: CollisionGrid,
): CircleCollisionResult {
  let x = startX;
  let y = startY;
  let collided = false;
  let normalX = 0;
  let normalY = 0;

  const ts = grid.tileSize;
  const minTx = Math.floor((x - radius) / ts) - 1;
  const maxTx = Math.floor((x + radius) / ts) + 1;
  const minTy = Math.floor((y - radius) / ts) - 1;
  const maxTy = Math.floor((y + radius) / ts) + 1;

  // Two passes stabilize corner contacts.
  for (let pass = 0; pass < 2; pass++) {
    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        if (!grid.isSolid(tx, ty)) continue;

        const rectMinX = tx * ts;
        const rectMinY = ty * ts;
        const rectMaxX = rectMinX + ts;
        const rectMaxY = rectMinY + ts;

        const closestX = clamp(x, rectMinX, rectMaxX);
        const closestY = clamp(y, rectMinY, rectMaxY);
        const dx = x - closestX;
        const dy = y - closestY;
        const dSq = dx * dx + dy * dy;

        if (dSq < radius * radius) {
          collided = true;
          if (dSq > 1e-8) {
            const d = Math.sqrt(dSq);
            const nx = dx / d;
            const ny = dy / d;
            const push = radius - d;
            x += nx * push;
            y += ny * push;
            normalX += nx;
            normalY += ny;
          } else {
            // Center is inside the tile; push out along shortest axis.
            const left = x - rectMinX;
            const right = rectMaxX - x;
            const top = y - rectMinY;
            const bottom = rectMaxY - y;
            const minPen = Math.min(left, right, top, bottom);
            if (minPen === left) {
              x = rectMinX - radius;
              normalX -= 1;
            } else if (minPen === right) {
              x = rectMaxX + radius;
              normalX += 1;
            } else if (minPen === top) {
              y = rectMinY - radius;
              normalY -= 1;
            } else {
              y = rectMaxY + radius;
              normalY += 1;
            }
          }
        }
      }
    }
  }

  const nLen = Math.hypot(normalX, normalY);
  if (nLen > 1e-6) {
    normalX /= nLen;
    normalY /= nLen;
  }

  return { x, y, collided, normalX, normalY };
}

/**
 * DDA grid raycast from (x0, y0) along unit direction (dirX, dirY) up to maxDistance.
 */
export function raycastGrid(
  x0: number,
  y0: number,
  dirX: number,
  dirY: number,
  maxDistance: number,
  grid: CollisionGrid,
): RaycastHit {
  const ts = grid.tileSize;
  let tx = Math.floor(x0 / ts);
  let ty = Math.floor(y0 / ts);

  if (grid.isSolid(tx, ty)) {
    return {
      hit: true,
      distance: 0,
      x: x0,
      y: y0,
      normalX: -dirX,
      normalY: -dirY,
      tileX: tx,
      tileY: ty,
    };
  }

  const stepX = dirX > 0 ? 1 : dirX < 0 ? -1 : 0;
  const stepY = dirY > 0 ? 1 : dirY < 0 ? -1 : 0;

  const tDeltaX = stepX !== 0 ? Math.abs(ts / dirX) : Number.POSITIVE_INFINITY;
  const tDeltaY = stepY !== 0 ? Math.abs(ts / dirY) : Number.POSITIVE_INFINITY;

  const nextBorderX = stepX > 0 ? (tx + 1) * ts : tx * ts;
  const nextBorderY = stepY > 0 ? (ty + 1) * ts : ty * ts;

  let tMaxX = stepX !== 0 ? (nextBorderX - x0) / dirX : Number.POSITIVE_INFINITY;
  let tMaxY = stepY !== 0 ? (nextBorderY - y0) / dirY : Number.POSITIVE_INFINITY;

  let distance = 0;
  let normalX = 0;
  let normalY = 0;

  const maxSteps = Math.ceil(maxDistance / ts) * 3 + 8;
  for (let i = 0; i < maxSteps; i++) {
    if (tMaxX < tMaxY) {
      distance = tMaxX;
      if (distance > maxDistance) break;
      tMaxX += tDeltaX;
      tx += stepX;
      normalX = -stepX;
      normalY = 0;
    } else {
      distance = tMaxY;
      if (distance > maxDistance) break;
      tMaxY += tDeltaY;
      ty += stepY;
      normalX = 0;
      normalY = -stepY;
    }

    if (grid.isSolid(tx, ty)) {
      return {
        hit: true,
        distance,
        x: x0 + dirX * distance,
        y: y0 + dirY * distance,
        normalX,
        normalY,
        tileX: tx,
        tileY: ty,
      };
    }
  }

  return {
    hit: false,
    distance: maxDistance,
    x: x0 + dirX * maxDistance,
    y: y0 + dirY * maxDistance,
    normalX: 0,
    normalY: 0,
    tileX: Math.floor((x0 + dirX * maxDistance) / ts),
    tileY: Math.floor((y0 + dirY * maxDistance) / ts),
  };
}

export function hasLineOfSight(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  grid: CollisionGrid,
): boolean {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const d = Math.hypot(dx, dy);
  if (d < 1e-4) return true;
  const hit = raycastGrid(x0, y0, dx / d, dy / d, d, grid);
  return !hit.hit || hit.distance >= d - 1.5;
}
