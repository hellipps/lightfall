import { Texture } from 'pixi.js';
import { SeededRng } from '../engine/math';

export interface GameTextureAtlas {
  floors: Texture[];
  wall: Texture;
  pillar: Texture;
  doorLocked: Texture;
  doorOpen: Texture;
  key: Texture;
  torchStick: Texture;
  bloodSplats: Texture[];
  softGlow: Texture;
  spark: Texture;
  smoke: Texture;
}

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function createFloorTexture(size: number, seed: number): Texture {
  const [canvas, ctx] = makeCanvas(size, size);
  const rng = new SeededRng(seed);

  // Base damp slate stone
  ctx.fillStyle = '#2c2e35';
  ctx.fillRect(0, 0, size, size);

  // Flagstone joints (2x2 offset slabs)
  const splitY = Math.floor(size * (0.46 + rng.range(-0.08, 0.08)));
  const splitX1 = Math.floor(size * (0.48 + rng.range(-0.14, 0.14)));
  const splitX2 = Math.floor(size * (0.52 + rng.range(-0.14, 0.14)));

  const slabs = [
    [0, 0, splitX1, splitY],
    [splitX1, 0, size - splitX1, splitY],
    [0, splitY, splitX2, size - splitY],
    [splitX2, splitY, size - splitX2, size - splitY],
  ];

  for (const [sx, sy, sw, sh] of slabs) {
    const tone = Math.floor(52 + rng.range(-7, 9));
    const warmShift = Math.floor(rng.range(-2, 4));
    ctx.fillStyle = `rgb(${tone + warmShift}, ${tone}, ${tone + 5})`;
    ctx.fillRect(sx + 1, sy + 1, Math.max(1, sw - 2), Math.max(1, sh - 2));

    // Subtle top-left bevel catchlight
    ctx.fillStyle = 'rgba(255, 240, 220, 0.06)';
    ctx.fillRect(sx + 1, sy + 1, Math.max(1, sw - 2), 2);
  }

  // Stone grain speckles & moisture stains
  for (let i = 0; i < 65; i++) {
    const px = rng.range(0, size);
    const py = rng.range(0, size);
    const r = rng.range(0.6, 2.1);
    const dark = rng.next() > 0.35;
    ctx.fillStyle = dark ? 'rgba(10, 11, 14, 0.25)' : 'rgba(165, 168, 178, 0.11)';
    ctx.fillRect(px, py, r, r);
  }

  // Occasional hairline crack
  if (rng.next() > 0.35) {
    ctx.strokeStyle = 'rgba(10, 10, 12, 0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    let cx = rng.range(6, size - 6);
    let cy = rng.range(6, size - 6);
    ctx.moveTo(cx, cy);
    for (let s = 0; s < 3; s++) {
      cx += rng.range(-9, 9);
      cy += rng.range(-9, 9);
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }

  // Faint damp moss smudge on some tiles
  if (rng.next() > 0.58) {
    const mx = rng.range(8, size - 8);
    const my = rng.range(8, size - 8);
    const grad = ctx.createRadialGradient(mx, my, 1, mx, my, rng.range(6, 13));
    grad.addColorStop(0, 'rgba(42, 62, 38, 0.38)');
    grad.addColorStop(1, 'rgba(42, 62, 38, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  return Texture.from(canvas);
}

function createWallTexture(size: number): Texture {
  const [canvas, ctx] = makeCanvas(size, size);
  const rng = new SeededRng(9001);

  // Heavy dark mortar backdrop
  ctx.fillStyle = '#141419';
  ctx.fillRect(0, 0, size, size);

  // Raised masonry cap with beveled rim
  ctx.fillStyle = '#3a3942';
  ctx.fillRect(2, 2, size - 4, size - 4);

  // Masonry brick courses
  ctx.fillStyle = '#4d4b57';
  ctx.fillRect(3, 3, size * 0.52 - 4, size * 0.48 - 4);
  ctx.fillRect(size * 0.52 + 1, 3, size * 0.48 - 4, size * 0.48 - 4);
  ctx.fillRect(3, size * 0.52, size * 0.34 - 3, size * 0.48 - 4);
  ctx.fillRect(size * 0.34 + 2, size * 0.52, size * 0.66 - 5, size * 0.48 - 4);

  // Top edge stone catchlight + bottom shadow
  ctx.fillStyle = 'rgba(255, 232, 200, 0.16)';
  ctx.fillRect(2, 2, size - 4, 2);
  ctx.fillRect(2, 2, 2, size - 4);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.fillRect(2, size - 5, size - 4, 3);

  // Weathered pits
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = rng.next() > 0.5 ? 'rgba(0,0,0,0.28)' : 'rgba(210,200,190,0.07)';
    ctx.fillRect(rng.range(3, size - 4), rng.range(3, size - 4), 2, 2);
  }

  return Texture.from(canvas);
}

function createPillarTexture(size: number): Texture {
  const [canvas, ctx] = makeCanvas(size, size);

  // Base floor shadow underneath pillar
  ctx.fillStyle = '#18181d';
  ctx.fillRect(0, 0, size, size);

  // Pedestal rim
  ctx.fillStyle = '#2a2930';
  ctx.fillRect(4, 4, size - 8, size - 8);

  // Carved stone column body
  ctx.fillStyle = '#403d45';
  ctx.fillRect(8, 8, size - 16, size - 16);

  // Inner carved square cap
  ctx.strokeStyle = 'rgba(15, 14, 18, 0.7)';
  ctx.lineWidth = 2;
  ctx.strokeRect(11, 11, size - 22, size - 22);

  // Catchlight on north-west rim
  ctx.fillStyle = 'rgba(255, 228, 195, 0.16)';
  ctx.fillRect(8, 8, size - 16, 2);
  ctx.fillRect(8, 8, 2, size - 16);

  // Bottom shadow edge
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.fillRect(4, size - 7, size - 8, 3);

  return Texture.from(canvas);
}

function createDoorTexture(size: number, open: boolean): Texture {
  const [canvas, ctx] = makeCanvas(size, size);

  // Damp floor threshold
  ctx.fillStyle = '#1d1e22';
  ctx.fillRect(0, 0, size, size);

  if (open) {
    // Open threshold with stone stairs descending to freedom + subtle warm escape gleam
    for (let s = 0; s < 4; s++) {
      const y = 6 + s * 10;
      ctx.fillStyle = `rgb(${54 - s * 6}, ${50 - s * 5}, ${48 - s * 5})`;
      ctx.fillRect(6, y, size - 12, 8);
      ctx.fillStyle = 'rgba(255, 220, 160, 0.12)';
      ctx.fillRect(6, y, size - 12, 1.5);
    }
    // Swung-open rusted iron side panels
    ctx.fillStyle = '#4a352a';
    ctx.fillRect(2, 2, 5, size - 4);
    ctx.fillRect(size - 7, 2, 5, size - 4);
  } else {
    // Heavy stone lintel & rusted iron bars
    ctx.fillStyle = '#2d2420';
    ctx.fillRect(0, size * 0.34, size, size * 0.32);

    // Crossbar
    ctx.fillStyle = '#5a3a29';
    ctx.fillRect(2, size * 0.42, size - 4, 8);
    ctx.fillStyle = 'rgba(255, 190, 130, 0.18)';
    ctx.fillRect(2, size * 0.42, size - 4, 2);

    // Iron bars / studs
    for (let x = 6; x < size - 4; x += 8) {
      ctx.fillStyle = '#704933';
      ctx.fillRect(x, size * 0.24, 4, size * 0.52);
      ctx.fillStyle = '#241812';
      ctx.fillRect(x + 3, size * 0.24, 1, size * 0.52);
    }

    // Heavy brass padlock centerpiece
    ctx.fillStyle = '#c89b3c';
    ctx.fillRect(size * 0.5 - 5, size * 0.5 - 3, 10, 9);
    ctx.strokeStyle = '#d9b25f';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(size * 0.5, size * 0.5 - 4, 4, Math.PI, 0);
    ctx.stroke();
  }

  return Texture.from(canvas);
}

function createKeyTexture(): Texture {
  const [canvas, ctx] = makeCanvas(32, 32);

  // Subtle brass aura
  const glow = ctx.createRadialGradient(16, 16, 2, 16, 16, 14);
  glow.addColorStop(0, 'rgba(255, 210, 105, 0.42)');
  glow.addColorStop(1, 'rgba(255, 210, 105, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 32, 32);

  ctx.save();
  ctx.translate(16, 16);
  ctx.rotate(-Math.PI / 5);

  // Bow (ring)
  ctx.strokeStyle = '#e3b554';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(-7, 0, 5.5, 0, Math.PI * 2);
  ctx.stroke();

  // Shaft
  ctx.fillStyle = '#d4a246';
  ctx.fillRect(-2, -1.7, 15, 3.4);

  // Teeth
  ctx.fillRect(7, 1.5, 2.6, 4.5);
  ctx.fillRect(11, 1.5, 2.6, 5.5);

  // Specular glint
  ctx.fillStyle = '#fff1c1';
  ctx.fillRect(-1, -1.2, 12, 1.2);
  ctx.restore();

  return Texture.from(canvas);
}

function createTorchStickTexture(): Texture {
  const [canvas, ctx] = makeCanvas(28, 12);

  // Charred wooden handle
  ctx.fillStyle = '#5c3c24';
  ctx.fillRect(2, 4, 17, 4);
  ctx.fillStyle = '#3b2414';
  ctx.fillRect(2, 7, 17, 1.5);

  // Pitch-soaked rag head
  ctx.fillStyle = '#2a1d17';
  ctx.fillRect(18, 2.5, 8, 7);
  ctx.fillStyle = '#ff9838';
  ctx.fillRect(22, 3.5, 4, 5);

  return Texture.from(canvas);
}

function createBloodSplatTexture(seed: number): Texture {
  const [canvas, ctx] = makeCanvas(48, 48);
  const rng = new SeededRng(seed);

  ctx.fillStyle = '#520b0e';
  for (let i = 0; i < 9; i++) {
    const a = rng.range(0, Math.PI * 2);
    const d = rng.range(0, 12);
    const r = rng.range(3, 9);
    ctx.beginPath();
    ctx.arc(24 + Math.cos(a) * d, 24 + Math.sin(a) * d, r, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#330507';
  for (let i = 0; i < 6; i++) {
    const a = rng.range(0, Math.PI * 2);
    const d = rng.range(2, 16);
    const r = rng.range(1.5, 4);
    ctx.beginPath();
    ctx.arc(24 + Math.cos(a) * d, 24 + Math.sin(a) * d, r, 0, Math.PI * 2);
    ctx.fill();
  }

  return Texture.from(canvas);
}

function createRadialTexture(
  size: number,
  stops: Array<[number, string]>,
): Texture {
  const [canvas, ctx] = makeCanvas(size, size);
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  for (const [offset, color] of stops) {
    grad.addColorStop(offset, color);
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return Texture.from(canvas);
}

export function createGameTextureAtlas(tileSize: number): GameTextureAtlas {
  return {
    floors: [
      createFloorTexture(tileSize, 101),
      createFloorTexture(tileSize, 202),
      createFloorTexture(tileSize, 303),
      createFloorTexture(tileSize, 404),
    ],
    wall: createWallTexture(tileSize),
    pillar: createPillarTexture(tileSize),
    doorLocked: createDoorTexture(tileSize, false),
    doorOpen: createDoorTexture(tileSize, true),
    key: createKeyTexture(),
    torchStick: createTorchStickTexture(),
    bloodSplats: [
      createBloodSplatTexture(71),
      createBloodSplatTexture(137),
      createBloodSplatTexture(251),
    ],
    softGlow: createRadialTexture(128, [
      [0, 'rgba(255, 224, 150, 0.85)'],
      [0.35, 'rgba(255, 130, 42, 0.35)'],
      [0.7, 'rgba(180, 55, 15, 0.1)'],
      [1, 'rgba(0, 0, 0, 0)'],
    ]),
    spark: createRadialTexture(16, [
      [0, 'rgba(255, 248, 200, 1)'],
      [0.5, 'rgba(255, 145, 45, 0.8)'],
      [1, 'rgba(255, 70, 10, 0)'],
    ]),
    smoke: createRadialTexture(32, [
      [0, 'rgba(90, 86, 84, 0.45)'],
      [0.6, 'rgba(55, 52, 52, 0.18)'],
      [1, 'rgba(30, 28, 28, 0)'],
    ]),
  };
}
