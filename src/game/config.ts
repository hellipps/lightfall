import type { BoonId, EnemyArchetypeId, FloorObjectiveType } from './types';

export const GAME_CONFIG = {
  tileSize: 48,

  player: {
    radius: 13,
    walkSpeed: 86,
    windupMoveMultiplier: 0.34,
    recoverMoveMultiplier: 0.52,
    maxHp: 3,
    invulnerableDuration: 0.85,
    footstepDistance: 36,
    personalLightRadius: 48,
    maxTorches: 3,
    torchRechargeSeconds: 5.5,
    throwCooldownSeconds: 0.35,
    flareCooldownSeconds: 22.0,
    // Clutch sidestep dodge
    dodgeDuration: 0.21,
    dodgeIframes: 0.17,
    dodgeSpeed: 265,
    dodgeCooldownSeconds: 1.35,
  },

  torch: {
    minThrowDistance: 56,
    maxThrowDistance: 270,
    flightDuration: 0.54,
    arcPeakHeight: 54,
    bounceDamping: 0.42,
    groundFriction: 6.5,
    maxLifetime: 11.0,
    fadeStartAge: 8.0,
    baseLightRadius: 218,
    alertHearingRadius: 255,
    directHitSearRadius: 34,
  },

  flare: {
    riseDuration: 0.28,
    maxLifetime: 6.5,
    fadeStartAge: 5.0,
    baseLightRadius: 560,
    alertHearingRadius: 430,
  },

  melee: {
    minChargeDuration: 0.14,
    maxChargeDuration: 0.78, // Sweet-spot peak
    maxHoldDuration: 1.65, // Cannot camp full charge forever — arms give out & auto-swing weaker!
    activeDuration: 0.14,
    recoverDuration: 0.29,
    heavyRecoverDuration: 0.39,
    reach: 58,
    arcHalfAngle: 0.98,
    quickDamage: 2,
    heavyDamage: 3,
    fullChargeDamage: 5,
    blindDamage: 1,
    counterBonusDamage: 1,
    minLitThreshold: 0.2,
    knockbackSpeed: 215,
    fullChargeKnockbackSpeed: 315,
    blindKnockbackSpeed: 70,
    lungeSpeed: 0,
    hitstopSeconds: 0.06,
    fullChargeHitstopSeconds: 0.095,
    swingFlashDuration: 0.24,
    swingFlashRadius: 124,
  },

  projectile: {
    bileSpeed: 162,
    bileRadius: 6,
    bileDamage: 1,
    bileMaxAge: 2.8,
  },

  interact: {
    keyPickupRadius: 30,
    doorInteractRadius: 54,
    vialPickupRadius: 26,
  },

  dread: {
    maxHearingDistance: 370,
  },
} as const;

export interface EnemyArchetypeConfig {
  id: EnemyArchetypeId;
  displayName: string;
  radius: number;
  maxHp: number;
  damage: number;
  patrolSpeed: number;
  stalkSpeed: number;
  lungeSpeed: number;
  visionRange: number;
  hearingRange: number;
  attackTriggerRange: number;
  attackReach: number;
  windupDuration: number;
  lungeDuration: number;
  recoverDuration: number;
  staggerDuration: number;
  lightShy: boolean;
  freezesInBrightLight: boolean;
  // Special combat abilities
  canLeap?: boolean;
  leapMinRange?: number;
  leapMaxRange?: number;
  leapSpeed?: number;
  doubleSlash?: boolean;
  rangedSpit?: boolean;
  preferredRange?: number;
  butcherRush?: boolean;
  dropVialChance: number;
}

export const ENEMY_ARCHETYPES: Record<EnemyArchetypeId, EnemyArchetypeConfig> = {
  grave_zombie: {
    id: 'grave_zombie',
    displayName: 'Bloated Corpse',
    radius: 15,
    maxHp: 6,
    damage: 2,
    patrolSpeed: 46,
    stalkSpeed: 88,
    lungeSpeed: 205,
    visionRange: 235,
    hearingRange: 290,
    attackTriggerRange: 58,
    attackReach: 46,
    windupDuration: 0.36,
    lungeDuration: 0.19,
    recoverDuration: 0.68,
    staggerDuration: 0.45,
    lightShy: false,
    freezesInBrightLight: false,
    dropVialChance: 0.25,
  },
  feral_ghoul: {
    id: 'feral_ghoul',
    displayName: 'Flayed Ghoul',
    radius: 12,
    maxHp: 4, // Needs mid-charge or full charge (quick tap leaves it alive!)
    damage: 2,
    patrolSpeed: 88,
    stalkSpeed: 168,
    lungeSpeed: 265,
    visionRange: 260,
    hearingRange: 310,
    attackTriggerRange: 64,
    attackReach: 38,
    windupDuration: 0.25,
    lungeDuration: 0.17,
    recoverDuration: 0.54,
    staggerDuration: 0.38,
    lightShy: true,
    freezesInBrightLight: false,
    canLeap: true,
    leapMinRange: 80,
    leapMaxRange: 175,
    leapSpeed: 285,
    dropVialChance: 0.2,
  },
  charred_skeleton: {
    id: 'charred_skeleton',
    displayName: 'Charred Wraith',
    radius: 14,
    maxHp: 6,
    damage: 2,
    patrolSpeed: 56,
    stalkSpeed: 136,
    lungeSpeed: 225,
    visionRange: 275,
    hearingRange: 325,
    attackTriggerRange: 62,
    attackReach: 50,
    windupDuration: 0.32,
    lungeDuration: 0.16,
    recoverDuration: 0.64,
    staggerDuration: 0.42,
    lightShy: false,
    freezesInBrightLight: true,
    doubleSlash: true,
    dropVialChance: 0.35,
  },
  bile_spitter: {
    id: 'bile_spitter',
    displayName: 'Blighted Spitter',
    radius: 13,
    maxHp: 4,
    damage: 1,
    patrolSpeed: 48,
    stalkSpeed: 92,
    lungeSpeed: 140,
    visionRange: 290,
    hearingRange: 310,
    attackTriggerRange: 44,
    attackReach: 34,
    windupDuration: 0.44,
    lungeDuration: 0.15,
    recoverDuration: 0.75,
    staggerDuration: 0.48,
    lightShy: false,
    freezesInBrightLight: false,
    rangedSpit: true,
    preferredRange: 155,
    dropVialChance: 0.35,
  },
  dread_butcher: {
    id: 'dread_butcher',
    displayName: 'Dread Butcher',
    radius: 18,
    maxHp: 10, // Massive elite horror — 2 full-charged crushes!
    damage: 2,
    patrolSpeed: 50,
    stalkSpeed: 104,
    lungeSpeed: 260,
    visionRange: 285,
    hearingRange: 340,
    attackTriggerRange: 68,
    attackReach: 54,
    windupDuration: 0.44,
    lungeDuration: 0.22,
    recoverDuration: 0.85,
    staggerDuration: 0.35,
    lightShy: false,
    freezesInBrightLight: false,
    butcherRush: true,
    dropVialChance: 1.0, // Always rewards a Blood Vial if slain!
  },
};

export interface BoonConfig {
  id: BoonId;
  name: string;
  desc: string;
}

export const BOON_CATALOG: Record<BoonId, BoonConfig> = {
  cinder_pitch: {
    id: 'cinder_pitch',
    name: 'Cinder Pitch',
    desc: '+1 Max Torch & +25% Torch Radius & Burn',
  },
  executioner_edge: {
    id: 'executioner_edge',
    name: "Executioner's Edge",
    desc: '+35% Charged Damage & +25% Faster Charge',
  },
  shadowstep_cloak: {
    id: 'shadowstep_cloak',
    name: 'Shadowstep Cloak',
    desc: '-30% Sidestep Cooldown & +20% Dodge Burst',
  },
  sunburst_powder: {
    id: 'sunburst_powder',
    name: 'Sunburst Powder',
    desc: '-30% Light Bomb Cooldown & +2.2s Duration',
  },
  sanguine_chalice: {
    id: 'sanguine_chalice',
    name: 'Sanguine Chalice',
    desc: '+1 Max Vitality & Full Heal',
  },
  grave_cleave: {
    id: 'grave_cleave',
    name: 'Grave-Iron Cleave',
    desc: '+18% Spade Reach, Wider Arc & Heavier Stagger',
  },
};

export const ALL_BOON_IDS: BoonId[] = Object.keys(BOON_CATALOG) as BoonId[];

export function getBoonModifiers(boons: readonly BoonId[]) {
  let extraTorches = 0;
  let torchScale = 1;
  let chargeDamageMult = 1;
  let chargeSpeedMult = 1;
  let dodgeCooldownMult = 1;
  let dodgeSpeedMult = 1;
  let flareCooldownMult = 1;
  let flareDurationBonus = 0;
  let extraMaxHp = 0;
  let meleeReachMult = 1;
  let meleeArcBonus = 0;
  let meleeKnockbackMult = 1;

  for (const b of boons) {
    if (b === 'cinder_pitch') {
      extraTorches += 1;
      torchScale += 0.25;
    } else if (b === 'executioner_edge') {
      chargeDamageMult += 0.35;
      chargeSpeedMult += 0.25;
    } else if (b === 'shadowstep_cloak') {
      dodgeCooldownMult *= 0.7;
      dodgeSpeedMult += 0.2;
    } else if (b === 'sunburst_powder') {
      flareCooldownMult *= 0.7;
      flareDurationBonus += 2.2;
    } else if (b === 'sanguine_chalice') {
      extraMaxHp += 1;
    } else if (b === 'grave_cleave') {
      meleeReachMult += 0.18;
      meleeArcBonus += 0.22;
      meleeKnockbackMult += 0.22;
    }
  }

  return {
    extraTorches,
    torchScale,
    chargeDamageMult,
    chargeSpeedMult,
    dodgeCooldownMult,
    dodgeSpeedMult,
    flareCooldownMult,
    flareDurationBonus,
    extraMaxHp,
    meleeReachMult,
    meleeArcBonus,
    meleeKnockbackMult,
  };
}

export function getObjectiveForFloor(floor: number): FloorObjectiveType {
  const sequence: FloorObjectiveType[] = [
    'key_escape',
    'purge',
    'miniboss',
    'braziers',
    'cursed_relic',
  ];
  return sequence[(Math.max(1, floor) - 1) % sequence.length];
}

export function getFloorTheme(floor: number): {
  title: string;
  objectiveType: FloorObjectiveType;
  objectiveLabel: string;
  width: number;
  height: number;
  roomTarget: number;
  enemyCount: number;
  bossName?: string;
  pool: EnemyArchetypeId[];
} {
  const objectiveType = getObjectiveForFloor(floor);

  if (floor <= 1) {
    return {
      title: 'The Sunken Cellar',
      objectiveType,
      objectiveLabel: 'FIND THE RUSTED KEY & ESCAPE',
      width: 28,
      height: 22,
      roomTarget: 8,
      enemyCount: 6,
      pool: ['grave_zombie', 'feral_ghoul', 'charred_skeleton', 'feral_ghoul', 'grave_zombie', 'charred_skeleton'],
    };
  }
  if (floor === 2) {
    return {
      title: 'The Weeping Ossuary',
      objectiveType,
      objectiveLabel: 'BLOOD PURGE — SLAY EVERY HORROR',
      width: 30,
      height: 24,
      roomTarget: 9,
      enemyCount: 7,
      pool: [
        'bile_spitter',
        'feral_ghoul',
        'charred_skeleton',
        'grave_zombie',
        'bile_spitter',
        'feral_ghoul',
        'charred_skeleton',
      ],
    };
  }
  if (floor === 3) {
    return {
      title: 'The Charnel Pit',
      objectiveType,
      objectiveLabel: 'SLAY THE CHARNEL WARDEN',
      width: 32,
      height: 24,
      roomTarget: 10,
      enemyCount: 7,
      bossName: 'THE CHARNEL WARDEN',
      pool: [
        'bile_spitter',
        'feral_ghoul',
        'charred_skeleton',
        'feral_ghoul',
        'bile_spitter',
        'grave_zombie',
        'charred_skeleton',
      ],
    };
  }
  if (floor === 4) {
    return {
      title: 'The Ash Sanctum',
      objectiveType,
      objectiveLabel: 'KINDLE ALL 3 BRAZIERS',
      width: 32,
      height: 24,
      roomTarget: 10,
      enemyCount: 9,
      pool: [
        'dread_butcher',
        'bile_spitter',
        'feral_ghoul',
        'charred_skeleton',
        'feral_ghoul',
        'bile_spitter',
        'grave_zombie',
        'charred_skeleton',
        'feral_ghoul',
      ],
    };
  }
  if (floor === 5) {
    return {
      title: 'The Bleeding Vault',
      objectiveType,
      objectiveLabel: 'STEAL THE BLEEDING IDOL & OUTRUN THE HORDE',
      width: 34,
      height: 26,
      roomTarget: 11,
      enemyCount: 10,
      pool: [
        'dread_butcher',
        'bile_spitter',
        'feral_ghoul',
        'charred_skeleton',
        'feral_ghoul',
        'bile_spitter',
        'dread_butcher',
        'charred_skeleton',
      ],
    };
  }

  const labelByObj: Record<FloorObjectiveType, string> = {
    key_escape: 'FIND THE RUSTED KEY & ESCAPE',
    purge: 'BLOOD PURGE — SLAY EVERY HORROR',
    miniboss: 'SLAY THE ABYSSAL WARDEN',
    braziers: 'KINDLE ALL 3 BRAZIERS',
    cursed_relic: 'STEAL THE BLEEDING IDOL & OUTRUN THE HORDE',
  };

  return {
    title: `The Abyssal Vaults (Depth ${floor})`,
    objectiveType,
    objectiveLabel: labelByObj[objectiveType],
    width: 34,
    height: 26,
    roomTarget: 11,
    enemyCount: Math.min(14, 9 + (floor - 4)),
    bossName: objectiveType === 'miniboss' ? `ABYSSAL WARDEN (DEPTH ${floor})` : undefined,
    pool: [
      'dread_butcher',
      'bile_spitter',
      'feral_ghoul',
      'charred_skeleton',
      'dread_butcher',
      'feral_ghoul',
      'bile_spitter',
      'charred_skeleton',
    ],
  };
}
