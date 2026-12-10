import { GAME_CONFIG } from '../config';
import type { LevelDefinition } from '../types';

/**
 * Level 1: The Sunken Cellar
 */
export const LEVEL_1_CELLAR: LevelDefinition = {
  id: 'level-1-cellar',
  index: 1,
  name: 'The Sunken Cellar',
  subtitle: 'Find the Rusted Key. Reach the Iron Gate. Do not let the dark close in.',
  tileSize: GAME_CONFIG.tileSize,
  grid: [
    '##############################',
    '#......#.........#...........#',
    '#.O..O.#..O...O..#..O.....O..#',
    '#......#.........#.....K.....#',
    '#..##..####...####..#######..#',
    '#..##.............#..........#',
    '#..####...O...O...#..####....#',
    '#......#..........#..#.......#',
    '####...#..O...O......#..O..O.#',
    '#......#..........#..#.......#',
    '#..##..####...#####..#####..##',
    '#..##.............#..........#',
    '#..######..#####..#..######..#',
    '#..........#...#..#..#.......#',
    '#.O....O...#...#.....#..O..O.#',
    '#..........#...####..#.......#',
    '#####..#####......#..###..####',
    '#......#..........#..........#',
    '#..P...#..O....O..#......##D##',
    '#......#..........#......#...#',
    '#..........#####.........#...#',
    '##############################',
  ],
  enemySpawns: [
    // Relentless Grave Zombie patrolling the Central Pillar Hall
    {
      archetype: 'grave_zombie',
      tileX: 13,
      tileY: 7,
      patrolOffsetTileX: -2,
      patrolOffsetTileY: 2,
    },
    // Fast Feral Ghoul lurking in the North-West Cistern
    {
      archetype: 'feral_ghoul',
      tileX: 4,
      tileY: 1,
      patrolOffsetTileX: -3,
      patrolOffsetTileY: 2,
    },
    // Charred Skeleton stalking the Warden's Key Vault
    {
      archetype: 'charred_skeleton',
      tileX: 21,
      tileY: 2,
      patrolOffsetTileX: 6,
      patrolOffsetTileY: 1,
    },
    // Second Feral Ghoul prowling the East Pillar Chamber
    {
      archetype: 'feral_ghoul',
      tileX: 25,
      tileY: 9,
      patrolOffsetTileX: 2,
      patrolOffsetTileY: -2,
    },
    // Second Grave Zombie guarding the South Corridor toward the Sealed Iron Gate
    {
      archetype: 'grave_zombie',
      tileX: 13,
      tileY: 18,
      patrolOffsetTileX: -4,
      patrolOffsetTileY: 1,
    },
  ],
  floorNotes: [
    { tileX: 3, tileY: 17, text: 'THROW LIGHT TO SEE' },
    { tileX: 9, tileY: 19, text: 'STRIKE ONLY WHAT YOU SEE' },
    { tileX: 12, tileY: 9, text: 'KEY LIES NORTH-EAST' },
    { tileX: 23, tileY: 17, text: 'IRON GATE' },
  ],
};
