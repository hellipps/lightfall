import { describe, expect, it } from 'vitest';
import { generateRandomCryptLevel } from '../src/game/levelGenerator';
import { parseLevel } from '../src/game/levelParser';
import { LEVELS } from '../src/game/levels';
import type { LevelDefinition } from '../src/game/types';

function bfsReachable(
  startTx: number,
  startTy: number,
  width: number,
  height: number,
  isSolid: (tx: number, ty: number) => boolean,
): Set<string> {
  const visited = new Set<string>();
  const queue: Array<[number, number]> = [[startTx, startTy]];
  visited.add(`${startTx},${startTy}`);
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  while (queue.length > 0) {
    const [cx, cy] = queue.shift()!;
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const key = `${nx},${ny}`;
      if (visited.has(key) || isSolid(nx, ny)) continue;
      visited.add(key);
      queue.push([nx, ny]);
    }
  }
  return visited;
}

function assertValidSolvableLevel(level: LevelDefinition): void {
  const parsed = parseLevel(level);
  const { map, playerSpawn, keySpawn, exitDoorTile } = parsed;
  const ts = level.tileSize;

  const startTx = Math.floor(playerSpawn.x / ts);
  const startTy = Math.floor(playerSpawn.y / ts);
  const keyTx = Math.floor(keySpawn.x / ts);
  const keyTy = Math.floor(keySpawn.y / ts);

  expect(map.isSolid(startTx, startTy)).toBe(false);
  expect(map.isSolid(keyTx, keyTy)).toBe(false);
  expect(map.getTile(exitDoorTile.tx, exitDoorTile.ty)).toBe('door_locked');

  for (const spawn of level.enemySpawns) {
    expect(map.isSolid(spawn.tileX, spawn.tileY)).toBe(false);
    const ptx = spawn.tileX + (spawn.patrolOffsetTileX ?? 0);
    const pty = spawn.tileY + (spawn.patrolOffsetTileY ?? 0);
    expect(map.isSolid(ptx, pty)).toBe(false);
  }

  const reachable = bfsReachable(startTx, startTy, map.width, map.height, (tx, ty) =>
    map.isSolid(tx, ty),
  );
  expect(reachable.has(`${keyTx},${keyTy}`)).toBe(true);

  const doorNeighbors = [
    [exitDoorTile.tx + 1, exitDoorTile.ty],
    [exitDoorTile.tx - 1, exitDoorTile.ty],
    [exitDoorTile.tx, exitDoorTile.ty + 1],
    [exitDoorTile.tx, exitDoorTile.ty - 1],
  ];
  expect(doorNeighbors.some(([nx, ny]) => reachable.has(`${nx},${ny}`))).toBe(true);
}

describe('Level definitions & Procedural Random Crypt Generator', () => {
  for (const level of LEVELS) {
    it(`handcrafted "${level.name}" is valid and solvable`, () => {
      assertValidSolvableLevel(level);
    });
  }

  it('generates 25 distinct random seeds that are 100% valid, spawn-safe, and solvable', () => {
    const grids = new Set<string>();
    for (let i = 1; i <= 25; i++) {
      const lvl = generateRandomCryptLevel(10000 + i * 7919);
      assertValidSolvableLevel(lvl);
      expect(lvl.enemySpawns.length).toBeGreaterThanOrEqual(4);
      grids.add(lvl.grid.join('|'));
    }
    // Verify randomness produces unique crypt layouts
    expect(grids.size).toBeGreaterThan(20);
  });
});
