import { SeededRng } from '../engine/math';
import { GAME_CONFIG, getFloorTheme } from './config';
import type { LevelDefinition, LevelEnemySpawn } from './types';

interface RoomRect {
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
}

function bfsDistances(grid: string[][], startX: number, startY: number): Map<string, number> {
  const h = grid.length;
  const w = grid[0].length;
  const distMap = new Map<string, number>();
  const queue: Array<[number, number]> = [[startX, startY]];
  distMap.set(`${startX},${startY}`, 0);

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  let head = 0;
  while (head < queue.length) {
    const [cx, cy] = queue[head++];
    const cd = distMap.get(`${cx},${cy}`)!;
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx <= 0 || ny <= 0 || nx >= w - 1 || ny >= h - 1) continue;
      const ch = grid[ny][nx];
      if (ch === '#' || ch === 'O' || ch === 'D') continue;
      const key = `${nx},${ny}`;
      if (distMap.has(key)) continue;
      distMap.set(key, cd + 1);
      queue.push([nx, ny]);
    }
  }
  return distMap;
}

function carveCorridor(
  grid: string[][],
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  wide: boolean,
  horizontalFirst: boolean,
): void {
  const h = grid.length;
  const w = grid[0].length;
  const carveCell = (x: number, y: number) => {
    if (x > 1 && y > 1 && x < w - 2 && y < h - 2) {
      grid[y][x] = '.';
      if (wide) {
        if (x + 1 < w - 2) grid[y][x + 1] = '.';
        if (y + 1 < h - 2) grid[y + 1][x] = '.';
      }
    }
  };

  let cx = x0;
  let cy = y0;
  if (horizontalFirst) {
    while (cx !== x1) {
      carveCell(cx, cy);
      cx += cx < x1 ? 1 : -1;
    }
    while (cy !== y1) {
      carveCell(cx, cy);
      cy += cy < y1 ? 1 : -1;
    }
  } else {
    while (cy !== y1) {
      carveCell(cx, cy);
      cy += cy < y1 ? 1 : -1;
    }
    while (cx !== x1) {
      carveCell(cx, cy);
      cx += cx < x1 ? 1 : -1;
    }
  }
  carveCell(x1, y1);
}

/**
 * Generates a floor-scaled procedural grimdark crypt.
 * Higher floors grow larger, spawn more enemies, and unlock new nightmare archetypes
 * (Floor 2: Blighted Spitter; Floor 3+: Dread Butcher).
 */
export function generateRandomCryptLevel(seed?: number, floor = 1): LevelDefinition {
  const actualSeed = (seed ?? ((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0)) >>> 0;
  const rng = new SeededRng(actualSeed);
  const theme = getFloorTheme(floor);

  const width = theme.width;
  const height = theme.height;
  const grid: string[][] = Array.from({ length: height }, () => Array(width).fill('#'));

  const rooms: RoomRect[] = [];
  for (let attempt = 0; attempt < 130 && rooms.length < theme.roomTarget; attempt++) {
    const rw = rng.int(4, 6);
    const rh = rng.int(4, 5);
    const rx = rng.int(2, width - rw - 3);
    const ry = rng.int(2, height - rh - 4);

    let overlaps = false;
    for (const r of rooms) {
      if (rx <= r.x + r.w + 1 && rx + rw + 1 >= r.x && ry <= r.y + r.h + 1 && ry + rh + 1 >= r.y) {
        overlaps = true;
        break;
      }
    }
    if (overlaps) continue;

    for (let y = ry; y < ry + rh; y++) {
      for (let x = rx; x < rx + rw; x++) grid[y][x] = '.';
    }
    rooms.push({
      x: rx,
      y: ry,
      w: rw,
      h: rh,
      cx: Math.floor(rx + rw / 2),
      cy: Math.floor(ry + rh / 2),
    });
  }

  if (rooms.length < 4) {
    return generateRandomCryptLevel(actualSeed + 1013, floor);
  }

  const connected = new Set<number>([0]);
  const edges: Array<[number, number]> = [];
  while (connected.size < rooms.length) {
    let bestA = 0;
    let bestB = 0;
    let bestD = Infinity;
    for (const a of connected) {
      for (let b = 0; b < rooms.length; b++) {
        if (connected.has(b)) continue;
        const d = Math.hypot(rooms[a].cx - rooms[b].cx, rooms[a].cy - rooms[b].cy);
        if (d < bestD) {
          bestD = d;
          bestA = a;
          bestB = b;
        }
      }
    }
    connected.add(bestB);
    edges.push([bestA, bestB]);
  }

  for (let extra = 0; extra < 3; extra++) {
    const a = rng.int(0, rooms.length - 1);
    let b = rng.int(0, rooms.length - 1);
    if (a === b) b = (a + 1) % rooms.length;
    edges.push([a, b]);
  }

  for (const [ai, bi] of edges) {
    carveCorridor(
      grid,
      rooms[ai].cx,
      rooms[ai].cy,
      rooms[bi].cx,
      rooms[bi].cy,
      rng.next() > 0.35,
      rng.next() > 0.5,
    );
  }

  for (let i = 1; i < rooms.length; i++) {
    const r = rooms[i];
    if (r.w >= 5 && r.h >= 4 && rng.next() > 0.28) {
      const pts: Array<[number, number]> = [
        [r.x + 1, r.y + 1],
        [r.x + r.w - 2, r.y + 1],
        [r.x + 1, r.y + r.h - 2],
        [r.x + r.w - 2, r.y + r.h - 2],
      ];
      for (const [px, py] of pts) {
        let clear = true;
        for (let oy = -1; oy <= 1 && clear; oy++) {
          for (let ox = -1; ox <= 1; ox++) {
            if (grid[py + oy]?.[px + ox] !== '.') clear = false;
          }
        }
        if (clear) grid[py][px] = 'O';
      }
    }
  }

  const spawnX = rooms[0].cx;
  const spawnY = rooms[0].cy;
  grid[spawnY][spawnX] = 'P';
  const dists = bfsDistances(grid, spawnX, spawnY);

  let keyRoomIdx = 1;
  let bestKeyDist = -1;
  for (let i = 1; i < rooms.length; i++) {
    const d = dists.get(`${rooms[i].cx},${rooms[i].cy}`) ?? -1;
    if (d > bestKeyDist) {
      bestKeyDist = d;
      keyRoomIdx = i;
    }
  }
  const keyRoom = rooms[keyRoomIdx];
  grid[keyRoom.cy][keyRoom.cx] = 'K';

  let doorRoomIdx = -1;
  let bestDoorScore = -1;
  for (let i = 1; i < rooms.length; i++) {
    if (i === keyRoomIdx) continue;
    const dFromSpawn = dists.get(`${rooms[i].cx},${rooms[i].cy}`) ?? -1;
    if (dFromSpawn < 6) continue;
    const score = dFromSpawn * 0.7 + Math.hypot(rooms[i].cx - keyRoom.cx, rooms[i].cy - keyRoom.cy) * 1.1;
    if (score > bestDoorScore) {
      bestDoorScore = score;
      doorRoomIdx = i;
    }
  }
  if (doorRoomIdx === -1) doorRoomIdx = keyRoomIdx === 1 ? 2 : 1;

  const exitRoom = rooms[doorRoomIdx];
  const doorCandidates: Array<{ tx: number; ty: number; prio: number }> = [];
  for (let y = exitRoom.y - 1; y <= exitRoom.y + exitRoom.h; y++) {
    for (let x = exitRoom.x - 1; x <= exitRoom.x + exitRoom.w; x++) {
      if (x <= 1 || y <= 1 || x >= width - 2 || y >= height - 2) continue;
      if (grid[y][x] !== '#') continue;
      const up = grid[y - 1][x] === '.';
      const down = grid[y + 1][x] === '.';
      const left = grid[y][x - 1] === '.';
      const right = grid[y][x + 1] === '.';
      if (Number(up) + Number(down) + Number(left) + Number(right) === 1) {
        doorCandidates.push({ tx: x, ty: y, prio: (down ? 4 : 0) + (right ? 3 : 0) + (up ? 1 : 0) });
      }
    }
  }
  doorCandidates.sort((a, b) => b.prio - a.prio);
  let doorTile = doorCandidates[0] ?? null;
  if (!doorTile) {
    for (let y = 2; y < height - 2 && !doorTile; y++) {
      for (let x = 2; x < width - 2 && !doorTile; x++) {
        if (grid[y][x] === '#' && grid[y + 1][x] === '.' && (dists.get(`${x},${y + 1}`) ?? 0) >= 6) {
          doorTile = { tx: x, ty: y, prio: 1 };
        }
      }
    }
  }
  if (!doorTile) {
    return generateRandomCryptLevel(actualSeed + 2027, floor);
  }
  grid[doorTile.ty][doorTile.tx] = 'D';

  const walkableFarTiles: Array<{ x: number; y: number }> = [];
  for (const [key, d] of dists.entries()) {
    if (d < 8) continue;
    const [tx, ty] = key.split(',').map(Number);
    if (grid[ty][tx] === '.') walkableFarTiles.push({ x: tx, y: ty });
  }

  const enemySpawns: LevelEnemySpawn[] = [];
  const chosenSpawns: Array<{ x: number; y: number }> = [];

  // Mini-Boss floor: spawn the towering named Warden in the deepest chamber
  if (theme.objectiveType === 'miniboss') {
    chosenSpawns.push({ x: keyRoom.cx, y: keyRoom.cy });
    enemySpawns.push({
      archetype: 'dread_butcher',
      tileX: keyRoom.cx,
      tileY: keyRoom.cy,
      patrolOffsetTileX: 0,
      patrolOffsetTileY: 0,
      isBoss: true,
      bossName: theme.bossName ?? 'THE CHARNEL WARDEN',
    });
  }

  for (let i = 0; i < theme.enemyCount && walkableFarTiles.length > 0; i++) {
    let pick: { x: number; y: number } | null = null;
    for (let tries = 0; tries < 36; tries++) {
      const cand = walkableFarTiles[rng.int(0, walkableFarTiles.length - 1)];
      if (!chosenSpawns.some((s) => Math.hypot(s.x - cand.x, s.y - cand.y) < 3.2)) {
        pick = cand;
        break;
      }
    }
    if (!pick) continue;
    chosenSpawns.push(pick);

    let offX = 0;
    let offY = 0;
    for (let ptries = 0; ptries < 20; ptries++) {
      const ox = rng.int(-3, 3);
      const oy = rng.int(-3, 3);
      if (ox === 0 && oy === 0) continue;
      const nx = pick.x + ox;
      const ny = pick.y + oy;
      if (nx > 1 && ny > 1 && nx < width - 2 && ny < height - 2 && grid[ny][nx] === '.') {
        offX = ox;
        offY = oy;
        break;
      }
    }

    enemySpawns.push({
      archetype: theme.pool[i % theme.pool.length],
      tileX: pick.x,
      tileY: pick.y,
      patrolOffsetTileX: offX,
      patrolOffsetTileY: offY,
    });
  }

  // Braziers floor: pick 3 spread-out rooms (excluding spawn room) for unlit ritual braziers
  const brazierTiles: Array<{ tileX: number; tileY: number }> = [];
  if (theme.objectiveType === 'braziers') {
    const candidateRooms = rooms
      .map((r, idx) => ({ r, idx, d: dists.get(`${r.cx},${r.cy}`) ?? 0 }))
      .filter((entry) => entry.idx !== 0 && entry.d >= 6)
      .sort((a, b) => b.d - a.d);
    const picked: RoomRect[] = [];
    for (const entry of candidateRooms) {
      if (picked.length >= 3) break;
      if (picked.every((p) => Math.hypot(p.cx - entry.r.cx, p.cy - entry.r.cy) >= 5)) {
        picked.push(entry.r);
      }
    }
    for (const entry of candidateRooms) {
      if (picked.length >= 3) break;
      if (!picked.includes(entry.r)) picked.push(entry.r);
    }
    for (const r of picked) {
      brazierTiles.push({ tileX: r.cx, tileY: r.cy });
    }
  }

  const floorNotes: Array<{ tileX: number; tileY: number; text: string }> = [];
  if (grid[spawnY - 1]?.[spawnX] === '.') {
    floorNotes.push({
      tileX: spawnX,
      tileY: spawnY - 1,
      text: floor === 1 ? 'SPACE: DODGE · HOLD LMB: CHARGE' : theme.objectiveLabel,
    });
  }
  if (grid[exitRoom.cy]?.[exitRoom.cx] === '.') {
    floorNotes.push({ tileX: exitRoom.cx, tileY: exitRoom.cy, text: 'IRON GATE' });
  }

  const seedTag = (actualSeed & 0xffff).toString(16).toUpperCase().padStart(4, '0');
  return {
    id: `floor-${floor}-${seedTag}`,
    index: floor,
    name: `Floor ${floor}: ${theme.title} #${seedTag}`,
    subtitle: theme.objectiveLabel,
    objectiveType: theme.objectiveType,
    brazierTiles: brazierTiles.length > 0 ? brazierTiles : undefined,
    tileSize: GAME_CONFIG.tileSize,
    grid: grid.map((row) => row.join('')),
    enemySpawns,
    floorNotes,
  };
}
