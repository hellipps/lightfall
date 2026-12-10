import { ENEMY_ARCHETYPES, GAME_CONFIG, getBoonModifiers } from './config';
import { parseLevel, tileCenter } from './levelParser';
import type {
  BoonId,
  BrazierState,
  EnemyState,
  GamePhase,
  LevelDefinition,
  RunStats,
  WorldState,
} from './types';

export function createInitialWorldState(
  level: LevelDefinition,
  initialPhase: GamePhase = 'title',
  carryOver?: { hp: number; stats: RunStats; activeBoons?: BoonId[] },
  godMode = false,
): WorldState {
  const parsed = parseLevel(level);
  const ts = level.tileSize;
  let nextId = 1;
  const objectiveType = level.objectiveType ?? 'key_escape';
  const activeBoons: BoonId[] = carryOver?.activeBoons ? [...carryOver.activeBoons] : [];
  const mods = getBoonModifiers(activeBoons);

  const enemies: EnemyState[] = level.enemySpawns.map((spawn) => {
    const cfg = ENEMY_ARCHETYPES[spawn.archetype];
    const home = tileCenter(spawn.tileX, spawn.tileY, ts);
    const patrol = tileCenter(
      spawn.tileX + (spawn.patrolOffsetTileX ?? 0),
      spawn.tileY + (spawn.patrolOffsetTileY ?? 0),
      ts,
    );
    const isBoss = Boolean(spawn.isBoss);
    const maxHp = isBoss ? Math.round(cfg.maxHp * 2.2) + Math.max(0, level.index - 2) * 2 : cfg.maxHp;

    return {
      id: nextId++,
      archetype: spawn.archetype,
      isBoss,
      bossName: spawn.bossName,
      x: home.x,
      y: home.y,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      radius: isBoss ? cfg.radius + 3 : cfg.radius,
      facing: 0,
      hp: maxHp,
      maxHp,
      state: 'patrol',
      stateTimer: 0.4,
      abilityCooldown: isBoss ? 1.4 : 1.0,
      comboRemaining: 0,
      homeX: home.x,
      homeY: home.y,
      patrolTargetX: patrol.x,
      patrolTargetY: patrol.y,
      investigateX: home.x,
      investigateY: home.y,
      attackAngle: 0,
      attackHitDone: false,
      hitFlashTimer: 0,
      inBrightLight: false,
      illuminatedAmount: 0,
      walkCycle: 0,
      soundCooldown: 1.5,
      alerted: false,
    };
  });

  const braziers: BrazierState[] = (level.brazierTiles ?? []).map((bt) => {
    const pos = tileCenter(bt.tileX, bt.tileY, ts);
    return {
      id: nextId++,
      x: pos.x,
      y: pos.y,
      lit: false,
      flamePhase: nextId * 1.37,
      radius: 242,
    };
  });

  const doorPos = tileCenter(parsed.exitDoorTile.tx, parsed.exitDoorTile.ty, ts);
  const floorNotes = level.floorNotes.map((note) => {
    const pos = tileCenter(note.tileX, note.tileY, ts);
    return { x: pos.x, y: pos.y, text: note.text };
  });

  const maxHp = GAME_CONFIG.player.maxHp + mods.extraMaxHp;
  const maxTorches = GAME_CONFIG.player.maxTorches + mods.extraTorches;
  const startHp = godMode
    ? maxHp
    : carryOver
      ? Math.min(maxHp, carryOver.hp + 1)
      : maxHp;

  return {
    phase: initialPhase,
    godMode,
    floor: level.index,
    objectiveType,
    objectiveComplete: false,
    levelId: level.id,
    levelName: level.name,
    levelSubtitle: level.subtitle,
    time: 0,
    hitstopTimer: 0,
    nextEntityId: nextId,
    map: parsed.map,
    player: {
      x: parsed.playerSpawn.x,
      y: parsed.playerSpawn.y,
      vx: 0,
      vy: 0,
      radius: GAME_CONFIG.player.radius,
      facing: 0,
      hp: startHp,
      maxHp,
      invulnerableTimer: 0,
      hurtFlashTimer: 0,
      walkCycle: 0,
      footstepAccumulator: 0,
      hasKey: false,
      dodgeTimer: 0,
      dodgeCooldownTimer: 0,
      dodgeCooldownDuration: GAME_CONFIG.player.dodgeCooldownSeconds * mods.dodgeCooldownMult,
      dodgeDirX: 0,
      dodgeDirY: 0,
      torchCount: maxTorches,
      maxTorches,
      torchRechargeTimer: 0,
      torchRechargeDuration: GAME_CONFIG.player.torchRechargeSeconds,
      throwCooldown: 0,
      flareCooldownTimer: 0,
      flareCooldownDuration: GAME_CONFIG.player.flareCooldownSeconds * mods.flareCooldownMult,
      meleePhase: 'ready',
      meleeTimer: 0,
      meleeChargeTime: 0,
      meleeChargeRatio: 0,
      meleeAngle: 0,
      meleeSwingDir: 1,
      meleeHitIds: [],
      meleeWallClanged: false,
      meleeFlashTimer: 0,
      meleeFlashX: parsed.playerSpawn.x,
      meleeFlashY: parsed.playerSpawn.y,
    },
    torches: [],
    lightBombs: [],
    projectiles: [],
    bloodVials: [],
    braziers,
    cursedRelic:
      objectiveType === 'cursed_relic'
        ? { x: parsed.keySpawn.x, y: parsed.keySpawn.y, taken: false, bobPhase: 0 }
        : null,
    hordeAwakened: false,
    activeBoons,
    boonChoices: [],
    enemies,
    keyItem: {
      x: parsed.keySpawn.x,
      y: parsed.keySpawn.y,
      collected: objectiveType !== 'key_escape',
      bobPhase: 0,
    },
    exitDoor: {
      tileX: parsed.exitDoorTile.tx,
      tileY: parsed.exitDoorTile.ty,
      x: doorPos.x,
      y: doorPos.y,
      unlocked: false,
      openProgress: 0,
    },
    floorNotes,
    bloodDecals: [],
    soundRipples: [],
    stats: carryOver
      ? { ...carryOver.stats, floor: level.index }
      : {
          floor: level.index,
          elapsedSeconds: 0,
          torchesThrown: 0,
          flaresLaunched: 0,
          dodgesUsed: 0,
          enemiesKilled: 0,
          damageTaken: 0,
          counterHits: 0,
        },
    dreadLevel: 0,
    statusWhisper: '',
    statusWhisperTimer: 0,
  };
}
