import { Application, Container, Graphics, Sprite, Text, TextStyle } from 'pixi.js';
import { hasLineOfSight } from '../engine/collision';
import { angleOf, clamp } from '../engine/math';
import { GAME_CONFIG } from '../game/config';
import type { EnemyState, GameEvent, WorldState } from '../game/types';
import { Camera2D } from './camera';
import { LightingRenderer } from './lightingRenderer';
import { ParticleSystem } from './particleSystem';
import { createGameTextureAtlas, type GameTextureAtlas } from './textures';

export class GameRenderer {
  readonly app: Application;
  readonly camera = new Camera2D();

  private atlas!: GameTextureAtlas;
  private lighting!: LightingRenderer;
  private particles!: ParticleSystem;

  private worldContainer = new Container();
  private floorLayer = new Container();
  private decalLayer = new Container();
  private noteLayer = new Container();
  private propLayer = new Container();
  private entityLayer = new Container();
  private wallLayer = new Container();
  private flameGlowLayer = new Container();
  private overlayWorldLayer = new Container();

  private doorSprite!: Sprite;
  private keySprite!: Sprite;
  private keyGlowSprite!: Sprite;
  private playerGraphic = new Graphics();
  private personalFlameGlow!: Sprite;
  private torchesGraphic = new Graphics();
  private enemiesGraphic = new Graphics();
  private overlayGraphic = new Graphics();

  private torchGlowPool: Sprite[] = [];
  private renderedDecalIds = new Set<number>();
  private currentLevelId = '';
  private emberTimer = 0;
  private dustTimer = 0;

  constructor() {
    this.app = new Application();
  }

  async init(mountElement: HTMLElement): Promise<void> {
    await this.app.init({
      resizeTo: mountElement,
      backgroundColor: 0x020203,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
    });

    mountElement.appendChild(this.app.canvas);

    this.atlas = createGameTextureAtlas(GAME_CONFIG.tileSize);
    this.lighting = new LightingRenderer();
    this.particles = new ParticleSystem(this.atlas);

    this.worldContainer.addChild(
      this.floorLayer,
      this.decalLayer,
      this.noteLayer,
      this.propLayer,
      this.particles.underLightLayer,
      this.entityLayer,
      this.wallLayer,
    );

    this.entityLayer.addChild(this.enemiesGraphic, this.torchesGraphic, this.playerGraphic);

    this.flameGlowLayer.addChild(this.particles.glowLayer);
    this.overlayWorldLayer.addChild(this.overlayGraphic);

    this.app.stage.addChild(
      this.worldContainer,
      this.lighting.lightmapSprite,
      this.flameGlowLayer,
      this.overlayWorldLayer,
      this.lighting.vignetteSprite,
    );

    this.personalFlameGlow = new Sprite(this.atlas.softGlow);
    this.personalFlameGlow.anchor.set(0.5);
    this.personalFlameGlow.blendMode = 'add';
    this.flameGlowLayer.addChild(this.personalFlameGlow);

    this.handleResize();
    window.addEventListener('resize', this.handleResize);
  }

  handleResize = (): void => {
    this.lighting.resize(this.app.screen.width, this.app.screen.height);
  };

  rebuildLevelGeometry(state: Readonly<WorldState>): void {
    this.currentLevelId = state.levelId;
    this.floorLayer.removeChildren().forEach((c) => c.destroy());
    this.wallLayer.removeChildren().forEach((c) => c.destroy());
    this.propLayer.removeChildren().forEach((c) => c.destroy());
    this.decalLayer.removeChildren().forEach((c) => c.destroy());
    this.noteLayer.removeChildren().forEach((c) => c.destroy());
    this.renderedDecalIds.clear();
    this.particles.clear();

    const map = state.map;
    const ts = map.tileSize;

    for (let ty = 0; ty < map.height; ty++) {
      for (let tx = 0; tx < map.width; tx++) {
        const tile = map.getTile(tx, ty);
        const variant = ((tx * 73856093) ^ (ty * 19349663)) >>> 0;
        const floorSprite = new Sprite(this.atlas.floors[variant % this.atlas.floors.length]);
        floorSprite.position.set(tx * ts, ty * ts);
        this.floorLayer.addChild(floorSprite);

        if (tile === 'wall') {
          const wallSprite = new Sprite(this.atlas.wall);
          wallSprite.position.set(tx * ts, ty * ts);
          this.wallLayer.addChild(wallSprite);
        } else if (tile === 'pillar') {
          const pillarSprite = new Sprite(this.atlas.pillar);
          pillarSprite.position.set(tx * ts, ty * ts);
          this.wallLayer.addChild(pillarSprite);
        } else if (tile === 'door_locked' || tile === 'door_open') {
          this.doorSprite = new Sprite(
            tile === 'door_open' ? this.atlas.doorOpen : this.atlas.doorLocked,
          );
          this.doorSprite.position.set(tx * ts, ty * ts);
          this.propLayer.addChild(this.doorSprite);
        }
      }
    }

    const noteStyle = new TextStyle({
      fontFamily: '"Cinzel", "Georgia", serif',
      fontSize: 10,
      letterSpacing: 1.6,
      fill: 0xb9aa96,
    });
    for (const note of state.floorNotes) {
      const txt = new Text({ text: note.text, style: noteStyle });
      txt.anchor.set(0.5);
      txt.position.set(note.x, note.y);
      txt.alpha = 0.56;
      this.noteLayer.addChild(txt);
    }

    this.keyGlowSprite = new Sprite(this.atlas.softGlow);
    this.keyGlowSprite.anchor.set(0.5);
    this.keyGlowSprite.scale.set(0.42);
    this.keyGlowSprite.tint = 0xffcf6e;
    this.keyGlowSprite.blendMode = 'add';
    this.keyGlowSprite.alpha = 0.5;
    this.propLayer.addChild(this.keyGlowSprite);

    this.keySprite = new Sprite(this.atlas.key);
    this.keySprite.anchor.set(0.5);
    this.propLayer.addChild(this.keySprite);

    this.camera.snapTo(state.player.x, state.player.y);
  }

  consumeEvents(events: readonly GameEvent[], state: Readonly<WorldState>): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'TORCH_THROWN':
          this.particles.spawnSparks(ev.x, ev.y, 7, ev.angle, 0.9);
          break;
        case 'TORCH_BOUNCED':
          this.particles.spawnSparks(ev.x, ev.y, 10);
          this.camera.addTrauma(0.12);
          break;
        case 'TORCH_LANDED':
          this.particles.spawnSparks(ev.x, ev.y, 6);
          break;
        case 'TORCH_EXTINGUISHED':
          this.particles.spawnSmoke(ev.x, ev.y, 6);
          break;
        case 'FLARE_LAUNCHED':
          this.particles.spawnSparks(ev.x, ev.y, 12);
          break;
        case 'FLARE_BURST':
          this.particles.spawnSparks(ev.x, ev.y - 60, 26);
          this.camera.addTrauma(0.22);
          break;
        case 'MELEE_SWING':
          this.particles.spawnSparks(
            ev.x + Math.cos(ev.angle) * 28,
            ev.y + Math.sin(ev.angle) * 28,
            9,
            ev.angle,
            1.6,
          );
          break;
        case 'MELEE_WALL_CLANG':
          this.particles.spawnSparks(ev.x, ev.y, 14);
          this.camera.addTrauma(0.28);
          break;
        case 'ENEMY_HIT': {
          const hitAngle = angleOf(ev.x - state.player.x, ev.y - state.player.y);
          if (ev.blindGlance) {
            this.particles.spawnSmoke(ev.x, ev.y, 3);
            this.camera.addTrauma(0.14);
          } else {
            this.particles.spawnBloodBurst(ev.x, ev.y, hitAngle, ev.killed ? 22 : 13);
            if (ev.counterHit) this.particles.spawnSparks(ev.x, ev.y, 10, hitAngle, 1.4);
            this.camera.addTrauma(ev.killed ? 0.54 : 0.38);
          }
          break;
        }
        case 'PLAYER_HIT':
          this.particles.spawnBloodBurst(ev.x, ev.y, Math.random() * Math.PI * 2, 18);
          this.camera.addTrauma(0.78);
          break;
        case 'PLAYER_DIED':
          this.camera.addTrauma(1.0);
          break;
        case 'KEY_COLLECTED':
          this.particles.spawnSparks(ev.x, ev.y, 14);
          break;
        case 'DOOR_UNLOCKED':
          this.particles.spawnSparks(ev.x, ev.y, 18);
          this.camera.addTrauma(0.32);
          break;
        default:
          break;
      }
    }
  }

  render(
    state: Readonly<WorldState>,
    aimWorldX: number,
    aimWorldY: number,
    dt: number,
  ): void {
    if (this.currentLevelId !== state.levelId || this.floorLayer.children.length === 0) {
      this.rebuildLevelGeometry(state);
    }

    this.camera.update(
      state.player.x,
      state.player.y,
      aimWorldX - state.player.x,
      aimWorldY - state.player.y,
      dt,
    );

    const vw = this.app.screen.width;
    const vh = this.app.screen.height;
    const worldOffsetX = vw * 0.5 - (this.camera.x - this.camera.shakeOffsetX) * this.camera.zoom;
    const worldOffsetY = vh * 0.5 - (this.camera.y - this.camera.shakeOffsetY) * this.camera.zoom;

    for (const layer of [this.worldContainer, this.flameGlowLayer, this.overlayWorldLayer]) {
      layer.scale.set(this.camera.zoom);
      layer.position.set(worldOffsetX, worldOffsetY);
    }

    if (this.doorSprite) {
      this.doorSprite.texture = state.exitDoor.unlocked
        ? this.atlas.doorOpen
        : this.atlas.doorLocked;
    }

    if (this.keySprite) {
      this.keySprite.visible = !state.keyItem.collected;
      this.keyGlowSprite.visible = !state.keyItem.collected;
      if (!state.keyItem.collected) {
        const bob = Math.sin(state.keyItem.bobPhase) * 2.5;
        this.keySprite.position.set(state.keyItem.x, state.keyItem.y + bob);
        this.keyGlowSprite.position.set(state.keyItem.x, state.keyItem.y + bob);
        this.keyGlowSprite.alpha = 0.35 + Math.sin(state.keyItem.bobPhase * 1.4) * 0.18;
      }
    }

    for (const decal of state.bloodDecals) {
      if (this.renderedDecalIds.has(decal.id)) continue;
      this.renderedDecalIds.add(decal.id);
      const sprite = new Sprite(this.atlas.bloodSplats[decal.seed % this.atlas.bloodSplats.length]);
      sprite.anchor.set(0.5);
      sprite.position.set(decal.x, decal.y);
      sprite.rotation = decal.angle;
      const sc = decal.radius / 18;
      sprite.scale.set(sc);
      sprite.alpha = decal.alpha;
      this.decalLayer.addChild(sprite);
    }

    this.emberTimer += dt;
    if (this.emberTimer > 0.09) {
      this.emberTimer = 0;
      const wickPos = this.getPlayerWickWorldPos(state);
      if (Math.random() > 0.5) {
        this.particles.spawnEmber(wickPos.x, wickPos.y, 10);
      }
      for (const torch of state.torches) {
        if (!torch.extinguished && torch.intensity > 0.12) {
          this.particles.spawnEmber(torch.x, torch.y - torch.z, 26);
          if (torch.age > GAME_CONFIG.torch.fadeStartAge && Math.random() > 0.4) {
            this.particles.spawnSmoke(torch.x, torch.y - torch.z, 1);
          }
        }
      }
      for (const bomb of state.lightBombs) {
        if (!bomb.extinguished) {
          this.particles.spawnEmber(bomb.x, bomb.y - bomb.z * 0.5, 36);
        }
      }
    }

    this.dustTimer += dt;
    if (this.dustTimer > 0.14) {
      this.dustTimer = 0;
      this.particles.spawnDustMote(
        state.player.x + (Math.random() - 0.5) * 340,
        state.player.y + (Math.random() - 0.5) * 260,
      );
    }

    this.particles.update(dt);

    this.drawEnemies(state);
    this.drawTorches(state);
    this.drawPlayer(state);
    this.drawDarkOverlay(state, aimWorldX, aimWorldY);

    this.lighting.update(state, this.camera);
  }

  private getPlayerWickWorldPos(state: Readonly<WorldState>): { x: number; y: number } {
    const p = state.player;
    const leftHandAngle = p.facing - 0.65;
    return {
      x: p.x + Math.cos(leftHandAngle) * 11,
      y: p.y + Math.sin(leftHandAngle) * 11,
    };
  }

  private drawPlayer(state: Readonly<WorldState>): void {
    const g = this.playerGraphic;
    g.clear();

    const p = state.player;
    const sway = Math.sin(p.walkCycle) * 1.4;
    const cos = Math.cos(p.facing);
    const sin = Math.sin(p.facing);

    g.ellipse(p.x, p.y + 4, 14, 10).fill({ color: 0x000000, alpha: 0.48 });

    let shovelAngle = p.facing + 0.55 * p.meleeSwingDir;
    let shovelExtend = 12;
    if (p.meleePhase === 'charging') {
      const prog = p.meleeChargeRatio;
      const tremor = prog > 0.78 ? Math.sin(state.time * 62) * 0.08 : 0;
      shovelAngle = p.meleeAngle + (0.65 + prog * 1.35 + tremor) * p.meleeSwingDir;
      shovelExtend = 9 - prog * 4;
    } else if (p.meleePhase === 'active') {
      const prog = 1 - p.meleeTimer / GAME_CONFIG.melee.activeDuration;
      shovelAngle = p.meleeAngle + (1.75 - prog * 3.25) * p.meleeSwingDir;
      shovelExtend = 20;

      const arcStart = p.meleeAngle - GAME_CONFIG.melee.arcHalfAngle;
      const arcEnd = p.meleeAngle + GAME_CONFIG.melee.arcHalfAngle;
      const swingR = GAME_CONFIG.melee.reach * 0.88;
      g.moveTo(p.x + Math.cos(arcStart) * swingR, p.y + Math.sin(arcStart) * swingR)
        .arc(p.x, p.y, swingR, arcStart, arcEnd)
        .stroke({ color: p.meleeChargeRatio >= 0.82 ? 0xfff0d0 : 0xd8c9b0, width: 6, alpha: 0.55 * (1 - prog * 0.4) });
    } else if (p.meleePhase === 'recover') {
      const prog = 1 - p.meleeTimer / GAME_CONFIG.melee.recoverDuration;
      shovelAngle = p.meleeAngle + (-1.45 + prog * 0.9) * p.meleeSwingDir;
      shovelExtend = 16 - prog * 4;
    }

    const sCos = Math.cos(shovelAngle);
    const sSin = Math.sin(shovelAngle);
    const handleStartX = p.x + sCos * (shovelExtend - 10);
    const handleStartY = p.y + sSin * (shovelExtend - 10);
    const handleEndX = p.x + sCos * (shovelExtend + 22);
    const handleEndY = p.y + sSin * (shovelExtend + 22);

    g.moveTo(handleStartX, handleStartY)
      .lineTo(handleEndX, handleEndY)
      .stroke({ color: 0x7d5736, width: 3.4 });

    const perpX = -sSin;
    const perpY = sCos;
    const tipX = p.x + sCos * (shovelExtend + 33);
    const tipY = p.y + sSin * (shovelExtend + 33);
    g.poly([
      handleEndX + perpX * 5.5,
      handleEndY + perpY * 5.5,
      tipX + perpX * 3.2,
      tipY + perpY * 3.2,
      tipX + sCos * 4,
      tipY + sSin * 4,
      tipX - perpX * 3.2,
      tipY - perpY * 3.2,
      handleEndX - perpX * 5.5,
      handleEndY - perpY * 5.5,
    ])
      .fill(p.meleeFlashTimer > 0 ? 0xffecd0 : 0x9b9891)
      .stroke({ color: 0x3b3835, width: 1.2 });

    const hurtTint = p.hurtFlashTimer > 0 ? 0x9e3535 : 0x454a43;
    const shoulderX = -sin * (8 + sway * 0.4);
    const shoulderY = cos * (8 + sway * 0.4);
    g.ellipse(p.x, p.y, 13, 11).fill(hurtTint).stroke({ color: 0x191b18, width: 1.5 });
    g.circle(p.x + shoulderX, p.y + shoulderY, 5).fill(0x363a34);
    g.circle(p.x - shoulderX, p.y - shoulderY, 5).fill(0x363a34);

    const headX = p.x + cos * 2.5;
    const headY = p.y + sin * 2.5;
    g.circle(headX, headY, 7.5).fill(0x2a2723).stroke({ color: 0x141210, width: 1.4 });
    const browX = p.x + cos * 3;
    const browY = p.y + sin * 3;
    const browR = 6.2;
    const browStart = p.facing - 0.85;
    const browEnd = p.facing + 0.85;
    g.moveTo(browX + Math.cos(browStart) * browR, browY + Math.sin(browStart) * browR)
      .arc(browX, browY, browR, browStart, browEnd)
      .stroke({ color: 0xd0b99c, width: 1.8 });

    const wick = this.getPlayerWickWorldPos(state);
    g.circle(wick.x, wick.y, 2.8).fill(0xff9436);
    g.circle(wick.x, wick.y, 1.4).fill(0xfff1be);

    const flicker = 0.85 + Math.sin(state.time * 16.4) * 0.15;
    this.personalFlameGlow.position.set(wick.x, wick.y);
    this.personalFlameGlow.scale.set(0.32 * flicker);
    this.personalFlameGlow.alpha = 0.42 * flicker;
  }

  private drawTorches(state: Readonly<WorldState>): void {
    const g = this.torchesGraphic;
    g.clear();

    const neededGlows = state.torches.length + state.lightBombs.length;
    while (this.torchGlowPool.length < neededGlows) {
      const sp = new Sprite(this.atlas.softGlow);
      sp.anchor.set(0.5);
      sp.blendMode = 'add';
      sp.visible = false;
      this.flameGlowLayer.addChild(sp);
      this.torchGlowPool.push(sp);
    }

    for (let i = 0; i < this.torchGlowPool.length; i++) {
      this.torchGlowPool[i].visible = false;
    }

    let poolIdx = 0;
    for (let i = 0; i < state.torches.length; i++) {
      const torch = state.torches[i];
      const drawY = torch.y - torch.z;

      const shadowScale = clamp(1 - torch.z / 70, 0.45, 1);
      g.ellipse(torch.x, torch.y + 3, 9 * shadowScale, 4 * shadowScale).fill({
        color: 0x000000,
        alpha: 0.45 * shadowScale,
      });

      const cos = Math.cos(torch.rotation);
      const sin = Math.sin(torch.rotation);
      const headX = torch.x + cos * 8;
      const headY = drawY + sin * 8;

      g.moveTo(torch.x - cos * 9, drawY - sin * 9)
        .lineTo(headX, headY)
        .stroke({ color: torch.extinguished ? 0x26211f : 0x694326, width: 3.8 });
      g.circle(headX, headY, 3.6).fill(torch.extinguished ? 0x1c1918 : 0x3d2418);

      if (!torch.extinguished && torch.intensity > 0.06) {
        const pulse = 0.88 + Math.sin(state.time * 24 + torch.flickerSeed) * 0.14;
        const flameR = (4.8 + torch.intensity * 3.4) * pulse;
        g.circle(headX, headY, flameR).fill({ color: 0xff7b22, alpha: 0.85 });
        g.circle(headX, headY, flameR * 0.55).fill({ color: 0xffe9a6, alpha: 0.95 });

        const glow = this.torchGlowPool[poolIdx++];
        glow.visible = true;
        glow.tint = 0xffffff;
        glow.position.set(headX, headY);
        glow.scale.set((0.85 + torch.intensity * 0.95) * pulse);
        glow.alpha = 0.55 * torch.intensity;
      }
    }

    // Overhead stationary Light Bombs (Sky Flares)
    for (const bomb of state.lightBombs) {
      if (bomb.extinguished) continue;
      const fy = bomb.y - bomb.z * 0.45;
      const pulse = 0.92 + Math.sin(state.time * 32 + bomb.id) * 0.1;
      g.circle(bomb.x, fy, 7.5 * pulse).fill({ color: 0xfff8e6, alpha: 0.95 * bomb.intensity });
      const glow = this.torchGlowPool[poolIdx++];
      glow.visible = true;
      glow.tint = 0xfff2d2;
      glow.position.set(bomb.x, fy);
      glow.scale.set(2.4 * bomb.intensity * pulse);
      glow.alpha = 0.72 * bomb.intensity;
    }
  }

  private drawEnemies(state: Readonly<WorldState>): void {
    const g = this.enemiesGraphic;
    g.clear();

    for (const enemy of state.enemies) {
      if (enemy.state === 'dead') {
        this.drawEnemyCorpse(g, enemy);
        continue;
      }
      if (enemy.archetype === 'grave_zombie') {
        this.drawGraveZombie(g, enemy, state.time);
      } else if (enemy.archetype === 'feral_ghoul') {
        this.drawFeralGhoul(g, enemy, state.time);
      } else {
        this.drawCharredSkeleton(g, enemy, state.time);
      }
    }
  }

  private drawEnemyCorpse(g: Graphics, enemy: EnemyState): void {
    g.ellipse(enemy.x, enemy.y, enemy.radius * 1.15, enemy.radius * 0.72)
      .fill({ color: 0x181012, alpha: 0.85 })
      .stroke({ color: 0x090506, width: 1.5 });
    g.circle(enemy.x + Math.cos(enemy.facing) * 6, enemy.y + Math.sin(enemy.facing) * 6, 5)
      .fill({ color: 0x3b312f, alpha: 0.72 });
  }

  private drawGraveZombie(g: Graphics, e: EnemyState, time: number): void {
    const cos = Math.cos(e.facing);
    const sin = Math.sin(e.facing);
    const perpX = -sin;
    const perpY = cos;
    const lurch = Math.sin(e.walkCycle) * 3.0;
    const windupShake = e.state === 'windup' ? Math.sin(time * 58) * 2.4 : 0;
    const cx = e.x + perpX * windupShake;
    const cy = e.y + perpY * windupShake;

    g.ellipse(cx, cy + 5, 19, 13).fill({ color: 0x000000, alpha: 0.65 });

    // Tattered pitch-dark burial rags trailing behind
    g.moveTo(cx - cos * 9 + perpX * 6, cy - sin * 9 + perpY * 6)
      .lineTo(cx - cos * 22 + perpX * (4 + lurch), cy - sin * 22 + perpY * (4 + lurch))
      .stroke({ color: 0x161214, width: 4 });
    g.moveTo(cx - cos * 9 - perpX * 5, cy - sin * 9 - perpY * 5)
      .lineTo(cx - cos * 20 - perpX * (5 - lurch), cy - sin * 20 - perpY * (5 - lurch))
      .stroke({ color: 0x1f181a, width: 3.5 });

    // Gnarled outstretched zombie arms with dried blood tips
    const armReach = e.state === 'windup' ? 23 : e.state === 'lunge' ? 28 : 17;
    const armSpread = e.state === 'windup' ? 16 : 10;
    const armCol = e.hitFlashTimer > 0 ? 0xd9a8a0 : 0x3b3532;
    g.moveTo(cx + perpX * 10, cy + perpY * 10)
      .lineTo(cx + cos * (armReach + lurch) + perpX * armSpread, cy + sin * (armReach + lurch) + perpY * armSpread)
      .stroke({ color: armCol, width: 4.8 });
    g.moveTo(cx - perpX * 10, cy - perpY * 10)
      .lineTo(cx + cos * (armReach - lurch) - perpX * armSpread, cy + sin * (armReach - lurch) - perpY * armSpread)
      .stroke({ color: armCol, width: 4.8 });

    // Dark decayed hunched torso with dark crimson wound
    const bodyCol = e.hitFlashTimer > 0 ? 0x9e3b36 : e.state === 'windup' ? 0x3b1818 : 0x1d191b;
    g.ellipse(cx, cy, 16, 14).fill(bodyCol).stroke({ color: 0x0a0809, width: 2 });
    g.ellipse(cx + perpX * 4, cy + perpY * 4, 5, 3).fill({ color: 0x540e12, alpha: 0.8 });

    // Sunken blackened corpse head
    g.circle(cx + cos * 6, cy + sin * 6, 8)
      .fill(e.hitFlashTimer > 0 ? 0xe0cbc4 : 0x544b45)
      .stroke({ color: 0x120e0e, width: 1.6 });
    g.circle(cx + cos * 9.2 + perpX * 2.5, cy + sin * 9.2 + perpY * 2.5, 1.8).fill(0x090505);
    g.circle(cx + cos * 9.2 - perpX * 2.5, cy + sin * 9.2 - perpY * 2.5, 1.8).fill(0x090505);
  }

  private drawFeralGhoul(g: Graphics, e: EnemyState, time: number): void {
    const cos = Math.cos(e.facing);
    const sin = Math.sin(e.facing);
    const perpX = -sin;
    const perpY = cos;
    const twitch = Math.sin(e.walkCycle * 2.0 + time * 8) * 3.5;

    g.ellipse(e.x, e.y + 4, 15, 10).fill({ color: 0x000000, alpha: 0.65 });

    // Long emaciated clawed ghoul arms slashing forward (NO spider legs!)
    const reach = e.state === 'windup' ? 21 : e.state === 'lunge' ? 27 : 16;
    const clawCol = e.hitFlashTimer > 0 ? 0xebd4cc : 0x3a3234;
    g.moveTo(e.x + perpX * 7, e.y + perpY * 7)
      .lineTo(e.x + cos * 8 + perpX * 13, e.y + sin * 8 + perpY * 13)
      .lineTo(e.x + cos * (reach + twitch) + perpX * 7, e.y + sin * (reach + twitch) + perpY * 7)
      .stroke({ color: clawCol, width: 3.1 });
    g.moveTo(e.x - perpX * 7, e.y - perpY * 7)
      .lineTo(e.x + cos * 8 - perpX * 13, e.y + sin * 8 - perpY * 13)
      .lineTo(e.x + cos * (reach - twitch) - perpX * 7, e.y + sin * (reach - twitch) - perpY * 7)
      .stroke({ color: clawCol, width: 3.1 });

    // Gaunt pitch-black hunched spine & rib ridge
    const bodyCol = e.hitFlashTimer > 0 ? 0x8f3330 : 0x161317;
    g.ellipse(e.x - cos * 3, e.y - sin * 3, 12, 8.5).fill(bodyCol).stroke({ color: 0x080608, width: 1.6 });
    // Faint bone vertebrae along back
    for (let v = -2; v <= 1; v++) {
      g.circle(e.x - cos * (2 + v * 3.2), e.y - sin * (2 + v * 3.2), 1.4).fill(0x47403c);
    }

    // Hollow pale-ash skull head
    g.circle(e.x + cos * 6, e.y + sin * 6, 6.4)
      .fill(e.hitFlashTimer > 0 ? 0xffffff : 0x4b4340)
      .stroke({ color: 0x0d090a, width: 1.4 });
    const eyeCol = e.state === 'windup' ? 0xd9382c : 0xcfc8be;
    g.circle(e.x + cos * 9 + perpX * 2.2, e.y + sin * 9 + perpY * 2.2, 1.3).fill(eyeCol);
    g.circle(e.x + cos * 9 - perpX * 2.2, e.y + sin * 9 - perpY * 2.2, 1.3).fill(eyeCol);
  }

  private drawCharredSkeleton(g: Graphics, e: EnemyState, time: number): void {
    const cos = Math.cos(e.facing);
    const sin = Math.sin(e.facing);
    const perpX = -sin;
    const perpY = cos;
    const rattle = e.inBrightLight ? Math.sin(time * 45) * 2.0 : Math.sin(time * 6) * 0.8;
    const cx = e.x + perpX * rattle;
    const cy = e.y + perpY * rattle;

    g.ellipse(cx, cy + 5, 16, 11).fill({ color: 0x000000, alpha: 0.65 });

    // Pitch-black tattered funeral cloak
    g.ellipse(cx - cos * 4, cy - sin * 4, 14, 11.5)
      .fill(e.hitFlashTimer > 0 ? 0x8f3939 : 0x121015)
      .stroke({ color: 0x2c2830, width: 1.2 });

    // Charred bone shoulders & rib lines
    const boneCol = e.hitFlashTimer > 0 ? 0xffffff : 0x7a7268;
    g.moveTo(cx + perpX * 9, cy + perpY * 9)
      .lineTo(cx - perpX * 9, cy - perpY * 9)
      .stroke({ color: boneCol, width: 2.6 });

    // Right skeletal arm swinging a jagged rusted iron cleaver
    const reach = e.state === 'windup' ? 25 : e.state === 'lunge' ? 32 : 20;
    g.moveTo(cx + perpX * 8, cy + perpY * 8)
      .lineTo(cx + cos * 14 + perpX * 9, cy + sin * 14 + perpY * 9)
      .stroke({ color: boneCol, width: 2.3 });
    g.moveTo(cx + cos * 12 + perpX * 9, cy + sin * 12 + perpY * 9)
      .lineTo(cx + cos * reach + perpX * 4, cy + sin * reach + perpY * 4)
      .stroke({ color: 0x695046, width: 3.4 });

    // Left bony claw arm
    g.moveTo(cx - perpX * 8, cy - perpY * 8)
      .lineTo(cx + cos * 16 - perpX * 6, cy + sin * 16 - perpY * 6)
      .stroke({ color: boneCol, width: 2.1 });

    // Charred ivory skull
    g.circle(cx + cos * 4, cy + sin * 4, 7.2)
      .fill(e.hitFlashTimer > 0 ? 0xffffff : 0x857c70)
      .stroke({ color: 0x161212, width: 1.5 });
    // Deep pitch-black sockets with faint ember pinpricks
    g.circle(cx + cos * 7 + perpX * 2.4, cy + sin * 7 + perpY * 2.4, 2.0).fill(0x080506);
    g.circle(cx + cos * 7 - perpX * 2.4, cy + sin * 7 - perpY * 2.4, 2.0).fill(0x080506);
    const emberCol = e.state === 'windup' ? 0xff4938 : 0xd1b398;
    g.circle(cx + cos * 7.4 + perpX * 2.4, cy + sin * 7.4 + perpY * 2.4, 0.9).fill(emberCol);
    g.circle(cx + cos * 7.4 - perpX * 2.4, cy + sin * 7.4 - perpY * 2.4, 0.9).fill(emberCol);
  }

  /**
   * Drawn ABOVE the darkness multiply layer:
   * - Dark-on-black barely perceptible shifting shadow silhouettes for unseen nearby undead!
   * - Subtle torch-landing clatter ripples
   * - Minimal diegetic aim reticle & torch throw preview
   */
  private drawDarkOverlay(
    state: Readonly<WorldState>,
    aimWorldX: number,
    aimWorldY: number,
  ): void {
    const g = this.overlayGraphic;
    g.clear();

    // 1. Subtle torch-clatter ripples only (no big enemy sonar rings!)
    for (const r of state.soundRipples) {
      const t = r.age / r.maxAge;
      const radius = 5 + r.maxRadius * t;
      g.circle(r.x, r.y, radius).stroke({ color: 0xffb36b, width: 1.1, alpha: (1 - t) * 0.2 });
    }

    // 2. Dark-on-black creeping shadow silhouettes in total darkness ("you kind of see, but not really")
    const p = state.player;
    for (const e of state.enemies) {
      if (e.state === 'dead' || e.illuminatedAmount >= 0.22) continue;
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      if (d > 245) continue;
      if (!hasLineOfSight(p.x, p.y, e.x, e.y, state.map)) continue;

      const speed = Math.hypot(e.vx, e.vy);
      const motionBoost = clamp(speed / 95, 0.25, 1.0);
      const prox = clamp(1 - d / 245, 0, 1);
      const vis = prox * motionBoost;
      const cos = Math.cos(e.facing);
      const sin = Math.sin(e.facing);
      const perpX = -sin;
      const perpY = cos;
      const jitter = Math.sin(state.time * 14 + e.id * 3) * 1.3;

      // Very faint charcoal shadow-on-black mass + whisper-thin edge
      g.ellipse(e.x + jitter, e.y, e.radius * 1.1, e.radius * 0.92)
        .fill({ color: 0x16141a, alpha: 0.24 * vis })
        .stroke({ color: 0x3b3542, width: 1.0, alpha: 0.19 * vis });
      // Barely-visible hunched head & reaching limbs silhouette
      g.circle(e.x + cos * 6, e.y + sin * 6, e.radius * 0.45).fill({
        color: 0x221f28,
        alpha: 0.22 * vis,
      });
      g.moveTo(e.x + perpX * 7, e.y + perpY * 7)
        .lineTo(e.x + cos * (e.radius + 9) + perpX * 6, e.y + sin * (e.radius + 9) + perpY * 6)
        .stroke({ color: 0x36313d, width: 2.2, alpha: 0.16 * vis });
      g.moveTo(e.x - perpX * 7, e.y - perpY * 7)
        .lineTo(e.x + cos * (e.radius + 9) - perpX * 6, e.y + sin * (e.radius + 9) - perpY * 6)
        .stroke({ color: 0x36313d, width: 2.2, alpha: 0.16 * vis });
    }

    // 3. Minimal diegetic aim reticle
    if (state.phase === 'playing') {
      const dx = aimWorldX - p.x;
      const dy = aimWorldY - p.y;
      const rawDist = Math.hypot(dx, dy);
      const clampedDist = clamp(
        rawDist,
        GAME_CONFIG.torch.minThrowDistance,
        GAME_CONFIG.torch.maxThrowDistance,
      );
      const dirX = rawDist > 1 ? dx / rawDist : Math.cos(p.facing);
      const dirY = rawDist > 1 ? dy / rawDist : Math.sin(p.facing);

      if (p.torchCount > 0) {
        g.circle(p.x + dirX * clampedDist, p.y + dirY * clampedDist, 6).stroke({
          color: 0xffa64d,
          width: 1.1,
          alpha: 0.32,
        });
      }

      const retColor = p.meleePhase === 'charging' ? 0xd9a86c : 0xb5aba0;
      const retAlpha = p.meleePhase === 'charging' ? 0.85 : 0.46;
      g.circle(aimWorldX, aimWorldY, 4.5).stroke({ color: retColor, width: 1.2, alpha: retAlpha });
      g.circle(aimWorldX, aimWorldY, 1.2).fill({ color: retColor, alpha: retAlpha });
    }
  }

  destroy(): void {
    window.removeEventListener('resize', this.handleResize);
    this.particles.clear();
    this.app.destroy(true);
  }
}
