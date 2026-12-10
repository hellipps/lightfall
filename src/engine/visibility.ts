import type { Segment, Vec2 } from './math';
import type { CollisionGrid } from './collision';

/**
 * Extracts merged wall boundary segments from a tile grid for fast 2D shadow-casting.
 * Adjacent collinear edges are merged to drastically reduce ray-segment checks.
 */
export function buildWallSegments(grid: CollisionGrid): Segment[] {
  const segments: Segment[] = [];
  const ts = grid.tileSize;
  const w = grid.width;
  const h = grid.height;

  // Horizontal edges (top & bottom faces of solid tiles exposed to non-solid space)
  for (let ty = 0; ty < h; ty++) {
    // Top face of solid tiles (y = ty * ts)
    let runStart = -1;
    for (let tx = 0; tx <= w; tx++) {
      const solidHere = tx < w && grid.isSolid(tx, ty);
      const exposedTop = solidHere && ty > 0 && !grid.isSolid(tx, ty - 1);
      if (exposedTop && runStart === -1) {
        runStart = tx;
      } else if (!exposedTop && runStart !== -1) {
        segments.push({
          ax: runStart * ts,
          ay: ty * ts,
          bx: tx * ts,
          by: ty * ts,
        });
        runStart = -1;
      }
    }

    // Bottom face of solid tiles (y = (ty + 1) * ts)
    runStart = -1;
    for (let tx = 0; tx <= w; tx++) {
      const solidHere = tx < w && grid.isSolid(tx, ty);
      const exposedBottom = solidHere && ty < h - 1 && !grid.isSolid(tx, ty + 1);
      if (exposedBottom && runStart === -1) {
        runStart = tx;
      } else if (!exposedBottom && runStart !== -1) {
        segments.push({
          ax: runStart * ts,
          ay: (ty + 1) * ts,
          bx: tx * ts,
          by: (ty + 1) * ts,
        });
        runStart = -1;
      }
    }
  }

  // Vertical edges (left & right faces of solid tiles exposed to non-solid space)
  for (let tx = 0; tx < w; tx++) {
    // Left face (x = tx * ts)
    let runStart = -1;
    for (let ty = 0; ty <= h; ty++) {
      const solidHere = ty < h && grid.isSolid(tx, ty);
      const exposedLeft = solidHere && tx > 0 && !grid.isSolid(tx - 1, ty);
      if (exposedLeft && runStart === -1) {
        runStart = ty;
      } else if (!exposedLeft && runStart !== -1) {
        segments.push({
          ax: tx * ts,
          ay: runStart * ts,
          bx: tx * ts,
          by: ty * ts,
        });
        runStart = -1;
      }
    }

    // Right face (x = (tx + 1) * ts)
    runStart = -1;
    for (let ty = 0; ty <= h; ty++) {
      const solidHere = ty < h && grid.isSolid(tx, ty);
      const exposedRight = solidHere && tx < w - 1 && !grid.isSolid(tx + 1, ty);
      if (exposedRight && runStart === -1) {
        runStart = ty;
      } else if (!exposedRight && runStart !== -1) {
        segments.push({
          ax: (tx + 1) * ts,
          ay: runStart * ts,
          bx: (tx + 1) * ts,
          by: ty * ts,
        });
        runStart = -1;
      }
    }
  }

  return segments;
}

function raySegmentIntersect(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  seg: Segment,
): number {
  const sx = seg.bx - seg.ax;
  const sy = seg.by - seg.ay;
  const denom = dx * sy - dy * sx;
  if (Math.abs(denom) < 1e-9) {
    return Number.POSITIVE_INFINITY;
  }

  const qpx = seg.ax - ox;
  const qpy = seg.ay - oy;
  const t = (qpx * sy - qpy * sx) / denom;
  const u = (qpx * dy - qpy * dx) / denom;

  if (t >= 0 && u >= -1e-6 && u <= 1 + 1e-6) {
    return t;
  }
  return Number.POSITIVE_INFINITY;
}

/**
 * Computes a 2D visibility polygon from (ox, oy) clipped to `radius`.
 * Casts corner rays (angle +/- epsilon) plus ring samples for smooth circular falloff.
 */
export function computeVisibilityPolygon(
  ox: number,
  oy: number,
  radius: number,
  allSegments: readonly Segment[],
): Vec2[] {
  if (radius <= 1) {
    return [];
  }

  const pad = radius + 4;
  const minX = ox - pad;
  const maxX = ox + pad;
  const minY = oy - pad;
  const maxY = oy + pad;

  const localSegments: Segment[] = [];
  for (let i = 0; i < allSegments.length; i++) {
    const s = allSegments[i];
    if (
      Math.max(s.ax, s.bx) < minX ||
      Math.min(s.ax, s.bx) > maxX ||
      Math.max(s.ay, s.by) < minY ||
      Math.min(s.ay, s.by) > maxY
    ) {
      continue;
    }
    localSegments.push(s);
  }

  const angles: number[] = [];
  const eps = 0.00045;

  // Base radial sweep ensures circular edge stays smooth even in open rooms
  const ringSamples = 40;
  for (let i = 0; i < ringSamples; i++) {
    angles.push(-Math.PI + (i / ringSamples) * Math.PI * 2);
  }

  // Deduplicate segment endpoints within the light range and cast corner-grazing rays
  const seen = new Set<string>();
  const rLimitSq = (radius + 64) * (radius + 64);

  for (let i = 0; i < localSegments.length; i++) {
    const s = localSegments[i];
    const pts: [number, number][] = [
      [s.ax, s.ay],
      [s.bx, s.by],
    ];
    for (let p = 0; p < 2; p++) {
      const px = pts[p][0];
      const py = pts[p][1];
      const dx = px - ox;
      const dy = py - oy;
      if (dx * dx + dy * dy > rLimitSq) continue;
      const key = `${Math.round(px)},${Math.round(py)}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const a = Math.atan2(dy, dx);
      angles.push(a - eps, a, a + eps);
    }
  }

  angles.sort((a, b) => a - b);

  const polygon: Vec2[] = [];
  let prevAngle = Number.NaN;

  for (let i = 0; i < angles.length; i++) {
    const angle = angles[i];
    if (angle - prevAngle < 1e-5) continue;
    prevAngle = angle;

    const dx = Math.cos(angle);
    const dy = Math.sin(angle);

    let closest = radius;
    for (let j = 0; j < localSegments.length; j++) {
      const t = raySegmentIntersect(ox, oy, dx, dy, localSegments[j]);
      if (t < closest) {
        closest = t;
      }
    }

    // Push slightly into wall edge (+2px) so illuminated wall faces catch light nicely
    const finalDist = Math.min(radius, closest + 2.5);
    polygon.push({
      x: ox + dx * finalDist,
      y: oy + dy * finalDist,
    });
  }

  return polygon;
}
