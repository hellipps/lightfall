import type { Segment, Vec2 } from '../engine/math';
import type { CollisionGrid } from '../engine/collision';

export type TileKind = 'floor' | 'wall' | 'pillar' | 'door_locked' | 'door_open';

export type GamePhase = 'title' | 'playing' | 'paused' | 'floor_clear' | 'dead';

export type EnemyArchetypeId =
  | 'grave_zombie'
  | 'feral_ghoul'
  | 'charred_skeleton'
  | 'bile_spitter'
  | 'dread_butcher';

export type EnemyAIState =
  | 'idle'
  | 'patrol'
  | 'investigate'
  | 'stalk'
  | 'windup'
  | 'lunge'
  | 'leap_windup'
  | 'leap_air'
  | 'spit_windup'
  | 'rush_windup'
  | 'rush'
  | 'recover'
  | 'recoil'
  | 'staggered'
  | 'dead';

export type MeleePhase = 'ready' | 'charging' | 'active' | 'recover';

export interface InputState {
  moveX: number;
  moveY: number;
  aimWorldX: number;
  aimWorldY: number;
  attackPressed: boolean;
  attackHeld: boolean;
  dodgePressed: boolean;
  throwTorchPressed: boolean;
  flareBombPressed: boolean;
  interactPressed: boolean;
}

export interface PlayerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  facing: number;
  hp: number;
  maxHp: number;
  invulnerableTimer: number;
  hurtFlashTimer: number;
  walkCycle: number;
  footstepAccumulator: number;
  hasKey: boolean;

  // Sidestep dodge (clutch evasion against leaps, projectiles & double-cleaves)
  dodgeTimer: number;
  dodgeCooldownTimer: number;
  dodgeCooldownDuration: number;
  dodgeDirX: number;
  dodgeDirY: number;

  // Renewable torch belt
  torchCount: number;
  maxTorches: number;
  torchRechargeTimer: number;
  torchRechargeDuration: number;
  throwCooldown: number;

  // Special Skill: Stationary Overhead Light Bomb
  flareCooldownTimer: number;
  flareCooldownDuration: number;

  // Timing-based hold-to-charge heavy melee (with over-hold fatigue so you can't camp forever)
  meleePhase: MeleePhase;
  meleeTimer: number;
  meleeChargeTime: number;
  meleeChargeRatio: number;
  meleeAngle: number;
  meleeSwingDir: 1 | -1;
  meleeHitIds: number[];
  meleeWallClanged: boolean;
  meleeFlashTimer: number;
  meleeFlashX: number;
  meleeFlashY: number;
}

export interface ThrownTorch {
  id: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotation: number;
  spin: number;
  grounded: boolean;
  age: number;
  maxLifetime: number;
  baseRadius: number;
  currentRadius: number;
  intensity: number;
  extinguished: boolean;
  flickerSeed: number;
}

export interface LightBomb {
  id: number;
  x: number;
  y: number;
  z: number;
  age: number;
  maxLifetime: number;
  baseRadius: number;
  currentRadius: number;
  intensity: number;
  extinguished: boolean;
}

export interface EnemyProjectile {
  id: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  age: number;
  maxAge: number;
  kind: 'bile';
}

export interface BloodVialDrop {
  id: number;
  x: number;
  y: number;
  bobPhase: number;
  collected: boolean;
}

export type FloorObjectiveType =
  | 'key_escape'
  | 'purge'
  | 'miniboss'
  | 'braziers'
  | 'cursed_relic';

export type BoonId =
  | 'cinder_pitch'
  | 'executioner_edge'
  | 'shadowstep_cloak'
  | 'sunburst_powder'
  | 'sanguine_chalice'
  | 'grave_cleave';

export interface BrazierState {
  id: number;
  x: number;
  y: number;
  lit: boolean;
  flamePhase: number;
  radius: number;
}

export interface CursedRelicState {
  x: number;
  y: number;
  taken: boolean;
  bobPhase: number;
}

export interface EnemyState {
  id: number;
  archetype: EnemyArchetypeId;
  isBoss?: boolean;
  bossName?: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  radius: number;
  facing: number;
  hp: number;
  maxHp: number;
  state: EnemyAIState;
  stateTimer: number;
  abilityCooldown: number;
  comboRemaining: number;
  homeX: number;
  homeY: number;
  patrolTargetX: number;
  patrolTargetY: number;
  investigateX: number;
  investigateY: number;
  attackAngle: number;
  attackHitDone: boolean;
  hitFlashTimer: number;
  inBrightLight: boolean;
  illuminatedAmount: number;
  walkCycle: number;
  soundCooldown: number;
  alerted: boolean;
}

export interface KeyItemState {
  x: number;
  y: number;
  collected: boolean;
  bobPhase: number;
}

export interface ExitDoorState {
  tileX: number;
  tileY: number;
  x: number;
  y: number;
  unlocked: boolean;
  openProgress: number;
}

export interface FloorNote {
  x: number;
  y: number;
  text: string;
}

export interface BloodDecal {
  id: number;
  x: number;
  y: number;
  radius: number;
  angle: number;
  seed: number;
  alpha: number;
}

export interface SoundRipple {
  id: number;
  x: number;
  y: number;
  age: number;
  maxAge: number;
  maxRadius: number;
  source: 'torch' | 'player';
}

export interface LevelMap extends CollisionGrid {
  readonly width: number;
  readonly height: number;
  readonly tileSize: number;
  readonly tiles: TileKind[];
  readonly wallSegments: Segment[];
  getTile(tx: number, ty: number): TileKind;
  setTile(tx: number, ty: number, kind: TileKind): void;
}

export interface LevelEnemySpawn {
  archetype: EnemyArchetypeId;
  tileX: number;
  tileY: number;
  patrolOffsetTileX?: number;
  patrolOffsetTileY?: number;
  isBoss?: boolean;
  bossName?: string;
}

export interface LevelDefinition {
  id: string;
  index: number; // Floor 1, 2, 3...
  name: string;
  subtitle: string;
  objectiveType?: FloorObjectiveType;
  brazierTiles?: Array<{ tileX: number; tileY: number }>;
  tileSize: number;
  grid: string[];
  enemySpawns: LevelEnemySpawn[];
  floorNotes: Array<{ tileX: number; tileY: number; text: string }>;
}

export interface RunStats {
  floor: number;
  elapsedSeconds: number;
  torchesThrown: number;
  flaresLaunched: number;
  dodgesUsed: number;
  enemiesKilled: number;
  damageTaken: number;
  counterHits: number;
}

export interface WorldState {
  phase: GamePhase;
  godMode: boolean;
  floor: number;
  objectiveType: FloorObjectiveType;
  objectiveComplete: boolean;
  levelId: string;
  levelName: string;
  levelSubtitle: string;
  time: number;
  hitstopTimer: number;
  nextEntityId: number;
  map: LevelMap;
  player: PlayerState;
  torches: ThrownTorch[];
  lightBombs: LightBomb[];
  projectiles: EnemyProjectile[];
  bloodVials: BloodVialDrop[];
  braziers: BrazierState[];
  cursedRelic: CursedRelicState | null;
  hordeAwakened: boolean;
  activeBoons: BoonId[];
  boonChoices: BoonId[];
  enemies: EnemyState[];
  keyItem: KeyItemState;
  exitDoor: ExitDoorState;
  floorNotes: FloorNote[];
  bloodDecals: BloodDecal[];
  soundRipples: SoundRipple[];
  stats: RunStats;
  dreadLevel: number;
  statusWhisper: string;
  statusWhisperTimer: number;
}

export type GameEvent =
  | { type: 'FOOTSTEP'; x: number; y: number }
  | { type: 'PLAYER_DODGE'; x: number; y: number }
  | { type: 'TORCH_THROWN'; x: number; y: number; angle: number }
  | { type: 'TORCH_BOUNCED'; x: number; y: number }
  | { type: 'TORCH_LANDED'; x: number; y: number }
  | { type: 'TORCH_EXTINGUISHED'; x: number; y: number }
  | { type: 'TORCH_RECHARGED'; count: number }
  | { type: 'FLARE_LAUNCHED'; x: number; y: number }
  | { type: 'FLARE_BURST'; x: number; y: number }
  | { type: 'FLARE_EXTINGUISHED'; x: number; y: number }
  | { type: 'MELEE_WINDUP'; x: number; y: number; angle: number }
  | { type: 'MELEE_SWING'; x: number; y: number; angle: number }
  | { type: 'MELEE_WALL_CLANG'; x: number; y: number }
  | {
      type: 'ENEMY_HIT';
      enemyId: number;
      archetype: EnemyArchetypeId;
      x: number;
      y: number;
      damage: number;
      killed: boolean;
      counterHit: boolean;
      blindGlance: boolean;
    }
  | { type: 'ENEMY_ATTACK_WINDUP'; archetype: EnemyArchetypeId; x: number; y: number }
  | { type: 'ENEMY_LEAP'; archetype: EnemyArchetypeId; x: number; y: number }
  | { type: 'ENEMY_SPIT'; x: number; y: number }
  | { type: 'PROJECTILE_SPLASH'; x: number; y: number }
  | { type: 'ENEMY_SOUND'; archetype: EnemyArchetypeId; x: number; y: number }
  | { type: 'ENEMY_LIGHT_RECOIL'; archetype: EnemyArchetypeId; x: number; y: number }
  | { type: 'VIAL_COLLECTED'; x: number; y: number; hp: number }
  | { type: 'BRAZIER_LIT'; x: number; y: number; litCount: number; totalCount: number }
  | { type: 'RELIC_TAKEN'; x: number; y: number }
  | { type: 'BOSS_SLAIN'; name: string; x: number; y: number }
  | { type: 'OBJECTIVE_SEAL_BROKEN'; objectiveType: FloorObjectiveType; x: number; y: number }
  | { type: 'PLAYER_HIT'; x: number; y: number; damage: number; remainingHp: number }
  | { type: 'GOD_BLOCK'; x: number; y: number; damage: number }
  | { type: 'PLAYER_DIED'; x: number; y: number }
  | { type: 'KEY_COLLECTED'; x: number; y: number }
  | { type: 'DOOR_LOCKED_RATTLE'; x: number; y: number }
  | { type: 'DOOR_UNLOCKED'; x: number; y: number }
  | { type: 'FLOOR_CLEARED'; floor: number; stats: RunStats };

export interface LightSourceSnapshot {
  x: number;
  y: number;
  radius: number;
  intensity: number;
  kind: 'personal' | 'torch' | 'swing' | 'flare' | 'bile' | 'brazier';
  overhead: boolean;
}

export type ReadonlyVec2 = Readonly<Vec2>;
