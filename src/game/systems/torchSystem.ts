import { hasLineOfSight, resolveCircleGridCollision } from '../../engine/collision';
import { angleOf, clamp, dist } from '../../engine/math';
import { ENEMY_ARCHETYPES, GAME_CONFIG, getBoonModifiers } from '../config';
import type {
  GameEvent,
  InputState,
  LightBomb,
  LightSourceSnapshot,
  ThrownTorch,
  WorldState,
} from '../types';

export interface IlluminationSample {
  /** Total illumination 0..1 from real lights (personal wick + thrown torches + lit braziers + overhead light bombs) */
  total: number;
  /** Illumination 0..1 specifically from bright thrown torches, lit braziers, or overhead light bombs */
  brightLight: number;
  /** Nearest bright thrown torch, if any illuminates this point */
  nearestTorch: ThrownTorch | null;
}

/**
 * Evaluates illumination at any world coordinate.
 * Note: Weapon swing sparks are visual-only flashes and intentionally do NOT
 * count as steady illumination for landing full-damage melee strikes.
 */
export function computeIlluminationAt(
  x: number,
  y: number,
  state: WorldState,
): IlluminationSample {
  let total = 0;
  let brightLight = 0;
  let nearestTorch: ThrownTorch | null = null;
  let nearestTorchDist = Number.POSITIVE_INFINITY;

  // Player's tight personal ember
  const pDist = dist(x, y, state.player.x, state.player.y);
  const pRad = GAME_CONFIG.player.personalLightRadius;
  if (pDist < pRad && hasLineOfSight(state.player.x, state.player.y, x, y, state.map)) {
    const falloff = clamp(1 - pDist / pRad, 0, 1);
    total = Math.max(total, falloff * 0.85);
  }

  // Active thrown torches (line-of-sight blocked by walls/pillars)
  for (let i = 0; i < state.torches.length; i++) {
    const torch = state.torches[i];
    if (torch.extinguished || torch.currentRadius <= 1) continue;
    const d = dist(x, y, torch.x, torch.y);
    if (d < torch.currentRadius && hasLineOfSight(torch.x, torch.y, x, y, state.map)) {
      const falloff = clamp(1 - d / torch.currentRadius, 0, 1);
      const contrib = falloff * torch.intensity;
      if (contrib > brightLight) brightLight = contrib;
      if (contrib > total) total = contrib;
      if (d < nearestTorchDist) {
        nearestTorchDist = d;
        nearestTorch = torch;
      }
    }
  }

  // Permanent kindled Braziers
  for (let i = 0; i < state.braziers.length; i++) {
    const b = state.braziers[i];
    if (!b.lit) continue;
    const d = dist(x, y, b.x, b.y);
    if (d < b.radius && hasLineOfSight(b.x, b.y, x, y, state.map)) {
      const contrib = clamp(1 - d / b.radius, 0, 1);
      if (contrib > brightLight) brightLight = contrib;
      if (contrib > total) total = contrib;
    }
  }

  // Active stationary overhead Light Bombs (high in the air -> floods whole screen around anchor!)
  for (let i = 0; i < state.lightBombs.length; i++) {
    const bomb = state.lightBombs[i];
    if (bomb.extinguished || bomb.currentRadius <= 1) continue;
    const d = dist(x, y, bomb.x, bomb.y);
    if (d < bomb.currentRadius) {
      const falloff = clamp(1 - d / bomb.currentRadius, 0, 1);
      const contrib = clamp(falloff * 1.35 * bomb.intensity, 0, 1);
      if (contrib > brightLight) brightLight = contrib;
      if (contrib > total) total = contrib;
    }
  }

  return { total, brightLight, nearestTorch };
}

export function getActiveLightSnapshots(state: WorldState): LightSourceSnapshot[] {
  const lights: LightSourceSnapshot[] = [];
  const t = state.time;

  // 1. Tight suffocating personal ember
  const pFlicker =
    0.94 + Math.sin(t * 11.3) * 0.035 + Math.sin(t * 23.7 + 1.1) * 0.025;
  lights.push({
    x: state.player.x,
    y: state.player.y,
    radius: GAME_CONFIG.player.personalLightRadius * pFlicker,
    intensity: 0.9 * pFlicker,
    kind: 'personal',
    overhead: false,
  });

  // 2. Brief harsh weapon swing spark flash
  if (state.player.meleeFlashTimer > 0) {
    const frac = clamp(
      state.player.meleeFlashTimer / GAME_CONFIG.melee.swingFlashDuration,
      0,
      1,
    );
    const pulse = Math.pow(frac, 0.55);
    lights.push({
      x: state.player.meleeFlashX,
      y: state.player.meleeFlashY,
      radius: GAME_CONFIG.melee.swingFlashRadius * (0.65 + 0.35 * pulse),
      intensity: 0.95 * pulse,
      kind: 'swing',
      overhead: false,
    });
  }

  // 3. Thrown ground torches
  for (let i = 0; i < state.torches.length; i++) {
    const torch = state.torches[i];
    if (torch.extinguished || torch.currentRadius <= 2) continue;
    lights.push({
      x: torch.x,
      y: torch.y,
      radius: torch.currentRadius,
      intensity: torch.intensity,
      kind: 'torch',
      overhead: false,
    });
  }

  // 4. Kindled permanent Braziers
  for (let i = 0; i < state.braziers.length; i++) {
    const b = state.braziers[i];
    if (!b.lit) continue;
    const fl = 0.94 + Math.sin(t * 9.5 + b.flamePhase) * 0.06;
    lights.push({
      x: b.x,
      y: b.y,
      radius: b.radius * fl,
      intensity: 0.98 * fl,
      kind: 'brazier',
      overhead: false,
    });
  }

  // 5. Stationary overhead Light Bombs (Sky Flares)
  for (let i = 0; i < state.lightBombs.length; i++) {
    const bomb = state.lightBombs[i];
    if (bomb.extinguished || bomb.currentRadius <= 2) continue;
    lights.push({
      x: bomb.x,
      y: bomb.y,
      radius: bomb.currentRadius,
      intensity: bomb.intensity,
      kind: 'flare',
      overhead: true,
    });
  }

  // 6. Dim glowing Bile Orbs (so ranged projectiles are readable out of pitch black!)
  for (let i = 0; i < state.projectiles.length; i++) {
    const proj = state.projectiles[i];
    lights.push({
      x: proj.x,
      y: proj.y,
      radius: 42,
      intensity: 0.72,
      kind: 'bile',
      overhead: false,
    });
  }

  return lights;
}

function alertEnemiesToSound(
  state: WorldState,
  soundX: number,
  soundY: number,
  hearingRadius: number,
): void {
  for (let i = 0; i < state.enemies.length; i++) {
    const enemy = state.enemies[i];
    if (enemy.state === 'dead') continue;
    const cfg = ENEMY_ARCHETYPES[enemy.archetype];
    const effectiveRange = Math.min(hearingRadius, cfg.hearingRange);
    if (dist(enemy.x, enemy.y, soundX, soundY) <= effectiveRange) {
      if (enemy.state === 'idle' || enemy.state === 'patrol' || enemy.state === 'investigate') {
        enemy.state = 'investigate';
        enemy.investigateX = soundX;
        enemy.investigateY = soundY;
        enemy.stateTimer = 4.5;
      }
    }
  }
}

export function updateTorchSystem(
  state: WorldState,
  input: InputState,
  dt: number,
  events: GameEvent[],
): void {
  const player = state.player;
  const cfg = GAME_CONFIG.torch;
  const fCfg = GAME_CONFIG.flare;

  if (player.throwCooldown > 0) {
    player.throwCooldown = Math.max(0, player.throwCooldown - dt);
  }
  if (player.flareCooldownTimer > 0) {
    player.flareCooldownTimer = Math.max(0, player.flareCooldownTimer - dt);
  }

  // Renewable torch belt recharge
  if (player.torchCount < player.maxTorches) {
    player.torchRechargeTimer += dt;
    if (player.torchRechargeTimer >= player.torchRechargeDuration) {
      player.torchRechargeTimer -= player.torchRechargeDuration;
      player.torchCount++;
      events.push({ type: 'TORCH_RECHARGED', count: player.torchCount });
    }
  } else {
    player.torchRechargeTimer = 0;
  }

  const mods = getBoonModifiers(state.activeBoons);

  // Special Skill: Overhead Stationary Light Bomb (lights up the whole screen at current spot!)
  if (input.flareBombPressed && player.flareCooldownTimer <= 0) {
    const bomb: LightBomb = {
      id: state.nextEntityId++,
      x: player.x,
      y: player.y,
      z: 16,
      age: 0,
      maxLifetime: fCfg.maxLifetime + mods.flareDurationBonus,
      baseRadius: fCfg.baseLightRadius,
      currentRadius: 40,
      intensity: 0.45,
      extinguished: false,
    };
    state.lightBombs.push(bomb);
    player.flareCooldownDuration = GAME_CONFIG.player.flareCooldownSeconds * mods.flareCooldownMult;
    player.flareCooldownTimer = player.flareCooldownDuration;
    state.stats.flaresLaunched++;
    events.push({ type: 'FLARE_LAUNCHED', x: bomb.x, y: bomb.y });
    alertEnemiesToSound(state, bomb.x, bomb.y, fCfg.alertHearingRadius);
  }

  // Update active Light Bombs
  for (let i = state.lightBombs.length - 1; i >= 0; i--) {
    const bomb = state.lightBombs[i];
    const prevAge = bomb.age;
    bomb.age += dt;
    const fadeStart = Math.max(fCfg.riseDuration + 0.5, bomb.maxLifetime - 1.5);

    if (prevAge < fCfg.riseDuration && bomb.age >= fCfg.riseDuration) {
      events.push({ type: 'FLARE_BURST', x: bomb.x, y: bomb.y });
    }

    if (bomb.age >= bomb.maxLifetime) {
      bomb.extinguished = true;
      bomb.currentRadius = 0;
      bomb.intensity = 0;
      events.push({ type: 'FLARE_EXTINGUISHED', x: bomb.x, y: bomb.y });
      state.lightBombs.splice(i, 1);
      continue;
    }

    if (bomb.age < fCfg.riseDuration) {
      const p = bomb.age / fCfg.riseDuration;
      bomb.z = 16 + p * 120;
      bomb.currentRadius = 40 + p * (bomb.baseRadius * 0.45);
      bomb.intensity = 0.45 + p * 0.55;
    } else if (bomb.age < fadeStart) {
      bomb.z = 136 - ((bomb.age - fCfg.riseDuration) / bomb.maxLifetime) * 32;
      const shimmer = 0.96 + Math.sin(state.time * 19 + bomb.id) * 0.04;
      bomb.currentRadius = bomb.baseRadius * shimmer;
      bomb.intensity = 1.0 * shimmer;
    } else {
      const fadeP = clamp(
        (bomb.age - fadeStart) / Math.max(0.1, bomb.maxLifetime - fadeStart),
        0,
        1,
      );
      const sputter = Math.sin(state.time * 42 + bomb.id) * 0.14 * fadeP;
      const life = Math.max(0.05, 1 - fadeP * 0.92 + sputter);
      bomb.z = Math.max(40, bomb.z - 22 * dt);
      bomb.currentRadius = bomb.baseRadius * clamp(life, 0.1, 1);
      bomb.intensity = clamp(life, 0.05, 1);
    }
  }

  // Throw new pitch torch toward aim cursor
  if (input.throwTorchPressed && player.throwCooldown <= 0 && player.torchCount > 0) {
    const dx = input.aimWorldX - player.x;
    const dy = input.aimWorldY - player.y;
    const rawDist = Math.hypot(dx, dy);
    const angle = rawDist > 2 ? angleOf(dx, dy) : player.facing;
    const throwDist = clamp(rawDist, cfg.minThrowDistance, cfg.maxThrowDistance);

    const flightTime = cfg.flightDuration * (0.65 + 0.35 * (throwDist / cfg.maxThrowDistance));
    const speed = throwDist / flightTime;
    const gravity = (8 * cfg.arcPeakHeight) / (flightTime * flightTime);
    const stdGravity = (8 * cfg.arcPeakHeight) / (cfg.flightDuration * cfg.flightDuration);
    const vz = ((4 * cfg.arcPeakHeight) / flightTime) * Math.sqrt(stdGravity / gravity);

    const spawnOffset = player.radius + 6;
    const startX = player.x + Math.cos(angle) * spawnOffset;
    const startY = player.y + Math.sin(angle) * spawnOffset;
    const torchRad = cfg.baseLightRadius * mods.torchScale;

    state.torches.push({
      id: state.nextEntityId++,
      x: startX,
      y: startY,
      z: 10,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      vz,
      rotation: angle,
      spin: (state.stats.torchesThrown % 2 === 0 ? 1 : -1) * 9.5,
      grounded: false,
      age: 0,
      maxLifetime: cfg.maxLifetime * mods.torchScale,
      baseRadius: torchRad,
      currentRadius: torchRad * 0.85,
      intensity: 1.0,
      extinguished: false,
      flickerSeed: ((state.nextEntityId * 1.6180339) % 1) * Math.PI * 2,
    });

    player.torchCount--;
    player.throwCooldown = GAME_CONFIG.player.throwCooldownSeconds;
    state.stats.torchesThrown++;
    events.push({ type: 'TORCH_THROWN', x: startX, y: startY, angle });
  }

  // Update active thrown torches
  const gravity = (8 * cfg.arcPeakHeight) / (cfg.flightDuration * cfg.flightDuration);

  for (let i = state.torches.length - 1; i >= 0; i--) {
    const torch = state.torches[i];
    torch.age += dt;

    if (!torch.grounded) {
      torch.vz -= gravity * dt;
      torch.z += torch.vz * dt;
      torch.rotation += torch.spin * dt;

      if (torch.z <= 0) {
        torch.z = 0;
        if (Math.abs(torch.vz) > 75) {
          torch.vz = -torch.vz * 0.32;
          torch.vx *= 0.58;
          torch.vy *= 0.58;
          torch.spin *= 0.5;
          events.push({ type: 'TORCH_BOUNCED', x: torch.x, y: torch.y });
        } else {
          torch.vz = 0;
          torch.grounded = true;
          torch.spin = 0;
          events.push({ type: 'TORCH_LANDED', x: torch.x, y: torch.y });
          state.soundRipples.push({
            id: state.nextEntityId++,
            x: torch.x,
            y: torch.y,
            age: 0,
            maxAge: 0.6,
            maxRadius: 56,
            source: 'torch',
          });
          alertEnemiesToSound(state, torch.x, torch.y, cfg.alertHearingRadius);
        }
      }
    } else {
      const damp = Math.max(0, 1 - cfg.groundFriction * dt);
      torch.vx *= damp;
      torch.vy *= damp;
      if (Math.hypot(torch.vx, torch.vy) < 4) {
        torch.vx = 0;
        torch.vy = 0;
      }
    }

    if (Math.abs(torch.vx) > 0.01 || Math.abs(torch.vy) > 0.01) {
      const col = resolveCircleGridCollision(
        torch.x + torch.vx * dt,
        torch.y + torch.vy * dt,
        5,
        state.map,
      );
      torch.x = col.x;
      torch.y = col.y;

      if (col.collided && (col.normalX !== 0 || col.normalY !== 0)) {
        const dotVN = torch.vx * col.normalX + torch.vy * col.normalY;
        if (dotVN < 0) {
          torch.vx = (torch.vx - 2 * dotVN * col.normalX) * cfg.bounceDamping;
          torch.vy = (torch.vy - 2 * dotVN * col.normalY) * cfg.bounceDamping;
          torch.spin = -torch.spin * 0.65;
          events.push({ type: 'TORCH_BOUNCED', x: torch.x, y: torch.y });
          alertEnemiesToSound(state, torch.x, torch.y, cfg.alertHearingRadius);
        }
      }

      if (!torch.extinguished && Math.hypot(torch.vx, torch.vy) > 65) {
        for (let e = 0; e < state.enemies.length; e++) {
          const enemy = state.enemies[e];
          if (enemy.state === 'dead' || enemy.state === 'recoil') continue;
          if (dist(torch.x, torch.y, enemy.x, enemy.y) < cfg.directHitSearRadius) {
            const enemyCfg = ENEMY_ARCHETYPES[enemy.archetype];
            if (enemyCfg.lightShy || enemyCfg.freezesInBrightLight) {
              enemy.state = 'recoil';
              enemy.stateTimer = 0.85;
              const awayAngle = angleOf(enemy.x - torch.x, enemy.y - torch.y);
              enemy.vx = Math.cos(awayAngle) * 145;
              enemy.vy = Math.sin(awayAngle) * 145;
              events.push({
                type: 'ENEMY_LIGHT_RECOIL',
                archetype: enemy.archetype,
                x: enemy.x,
                y: enemy.y,
              });
            }
          }
        }
      }
    }

    if (!torch.extinguished) {
      if (torch.age >= torch.maxLifetime) {
        torch.extinguished = true;
        torch.currentRadius = 0;
        torch.intensity = 0;
        events.push({ type: 'TORCH_EXTINGUISHED', x: torch.x, y: torch.y });
      } else {
        const t = state.time + torch.flickerSeed;
        const baseFlicker =
          0.95 +
          Math.sin(t * 13.7) * 0.03 +
          Math.sin(t * 29.1) * 0.025 +
          Math.cos(t * 7.3) * 0.015;

        let lifeScale = 1.0;
        if (torch.age < 0.25) {
          lifeScale = 0.72 + (torch.age / 0.25) * 0.28;
        } else if (torch.age > cfg.fadeStartAge) {
          const fadeProgress = clamp(
            (torch.age - cfg.fadeStartAge) / (torch.maxLifetime - cfg.fadeStartAge),
            0,
            1,
          );
          const sputter =
            Math.sin(t * 38.0) * 0.16 * fadeProgress +
            Math.sin(t * 61.0) * 0.12 * fadeProgress;
          lifeScale = Math.max(0.08, 1 - fadeProgress * 0.88 + sputter);
        }

        const heightBonus = 1 + (torch.z / cfg.arcPeakHeight) * 0.06;
        torch.intensity = clamp(lifeScale * baseFlicker, 0.05, 1.08);
        torch.currentRadius =
          torch.baseRadius * clamp(lifeScale, 0.12, 1.05) * baseFlicker * heightBonus;
      }
    } else if (torch.age > torch.maxLifetime + 6.0) {
      state.torches.splice(i, 1);
    }
  }
}
