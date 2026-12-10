import { describe, expect, it } from 'vitest';
import { hasLineOfSight, resolveCircleGridCollision } from '../src/engine/collision';
import { buildWallSegments, computeVisibilityPolygon } from '../src/engine/visibility';
import { parseLevel } from '../src/game/levelParser';
import type { LevelDefinition } from '../src/game/types';

const TEST_ROOM: LevelDefinition = {
  id: 'test-room',
  index: 0,
  name: 'Test Room',
  subtitle: '',
  tileSize: 48,
  grid: [
    '#######',
    '#.....#',
    '#..#..#',
    '#P.#.K#',
    '#..#..#',
    '#....D#',
    '#######',
  ],
  enemySpawns: [],
  floorNotes: [],
};

describe('2D Collision & Shadow-Casting Visibility', () => {
  it('blocks line of sight across a solid pillar wall and opens when unobstructed', () => {
    const { map, playerSpawn, keySpawn } = parseLevel(TEST_ROOM);
    expect(hasLineOfSight(playerSpawn.x, playerSpawn.y, keySpawn.x, keySpawn.y, map)).toBe(false);
    // Top corridor is unobstructed
    expect(hasLineOfSight(1.5 * 48, 1.5 * 48, 5.5 * 48, 1.5 * 48, map)).toBe(true);
  });

  it('pushes circles cleanly out of solid walls', () => {
    const { map } = parseLevel(TEST_ROOM);
    // Near left wall (x = 48 is right face of wall tile 0)
    const res = resolveCircleGridCollision(52, 120, 12, map);
    expect(res.collided).toBe(true);
    expect(res.x).toBeGreaterThanOrEqual(48 + 12 - 0.01);
  });

  it('clips visibility polygon rays against wall segments', () => {
    const { map, playerSpawn } = parseLevel(TEST_ROOM);
    const segments = buildWallSegments(map);
    expect(segments.length).toBeGreaterThan(0);

    const poly = computeVisibilityPolygon(playerSpawn.x, playerSpawn.y, 240, segments);
    expect(poly.length).toBeGreaterThan(20);

    // No vertex should penetrate deep into the central dividing wall (x = 3*48..4*48, y = 2*48..5*48)
    for (const pt of poly) {
      const deepInsideDivider =
        pt.x > 3 * 48 + 4 && pt.x < 4 * 48 - 4 && pt.y > 2 * 48 + 4 && pt.y < 5 * 48 - 4;
      expect(deepInsideDivider).toBe(false);
    }
  });
});
