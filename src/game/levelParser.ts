import { buildWallSegments } from '../engine/visibility';
import type { Segment, Vec2 } from '../engine/math';
import type { LevelDefinition, LevelMap, TileKind } from './types';

export interface ParsedLevel {
  map: LevelMap;
  playerSpawn: Vec2;
  keySpawn: Vec2;
  exitDoorTile: { tx: number; ty: number };
}

class TileLevelMap implements LevelMap {
  readonly width: number;
  readonly height: number;
  readonly tileSize: number;
  readonly tiles: TileKind[];
  wallSegments: Segment[];

  constructor(width: number, height: number, tileSize: number, tiles: TileKind[]) {
    this.width = width;
    this.height = height;
    this.tileSize = tileSize;
    this.tiles = tiles;
    this.wallSegments = buildWallSegments(this);
  }

  getTile(tx: number, ty: number): TileKind {
    if (tx < 0 || ty < 0 || tx >= this.width || ty >= this.height) {
      return 'wall';
    }
    return this.tiles[ty * this.width + tx];
  }

  setTile(tx: number, ty: number, kind: TileKind): void {
    if (tx < 0 || ty < 0 || tx >= this.width || ty >= this.height) {
      return;
    }
    this.tiles[ty * this.width + tx] = kind;
    this.wallSegments = buildWallSegments(this);
  }

  isSolid(tx: number, ty: number): boolean {
    const t = this.getTile(tx, ty);
    return t === 'wall' || t === 'pillar' || t === 'door_locked';
  }
}

export function tileCenter(tx: number, ty: number, tileSize: number): Vec2 {
  return {
    x: (tx + 0.5) * tileSize,
    y: (ty + 0.5) * tileSize,
  };
}

export function parseLevel(def: LevelDefinition): ParsedLevel {
  const height = def.grid.length;
  if (height === 0) {
    throw new Error(`Level "${def.id}" has an empty grid.`);
  }
  const width = def.grid[0].length;
  const tiles: TileKind[] = new Array(width * height).fill('floor');

  let playerSpawn: Vec2 | null = null;
  let keySpawn: Vec2 | null = null;
  let exitDoorTile: { tx: number; ty: number } | null = null;

  for (let ty = 0; ty < height; ty++) {
    const row = def.grid[ty];
    if (row.length !== width) {
      throw new Error(
        `Level "${def.id}" row ${ty} has width ${row.length}, expected ${width}.`,
      );
    }
    for (let tx = 0; tx < width; tx++) {
      const ch = row[tx];
      const idx = ty * width + tx;
      switch (ch) {
        case '#':
          tiles[idx] = 'wall';
          break;
        case 'O':
          tiles[idx] = 'pillar';
          break;
        case 'D':
          tiles[idx] = 'door_locked';
          exitDoorTile = { tx, ty };
          break;
        case 'P':
          tiles[idx] = 'floor';
          playerSpawn = tileCenter(tx, ty, def.tileSize);
          break;
        case 'K':
          tiles[idx] = 'floor';
          keySpawn = tileCenter(tx, ty, def.tileSize);
          break;
        case '.':
        case ' ':
          tiles[idx] = 'floor';
          break;
        default:
          throw new Error(`Unknown tile character "${ch}" at (${tx}, ${ty}) in level "${def.id}".`);
      }
    }
  }

  if (!playerSpawn) {
    throw new Error(`Level "${def.id}" is missing player spawn 'P'.`);
  }
  if (!keySpawn) {
    throw new Error(`Level "${def.id}" is missing key spawn 'K'.`);
  }
  if (!exitDoorTile) {
    throw new Error(`Level "${def.id}" is missing exit door 'D'.`);
  }

  const map = new TileLevelMap(width, height, def.tileSize, tiles);
  return {
    map,
    playerSpawn,
    keySpawn,
    exitDoorTile,
  };
}
