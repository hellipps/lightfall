import { hasLineOfSight, raycastGrid } from '../../engine/collision';
import { angleDiff, angleOf, clamp, dist } from '../../engine/math';
import { ENEMY_ARCHETYPES, GAME_CONFIG, getBoonModifiers } from '../config';
import type { GameEvent, InputState, WorldState } from '../types';
import { igniteBrazier } from './objectiveSystem';
import { computeIlluminationAt } from './torchSystem';

export function updateCombatSystem(
  state: WorldState,
  input: InputState,
  dt: number,
  events: GameEvent[],
): void {
  const player = state.player;
  const cfg = GAME_CONFIG.melee;
  const mods = getBoonModifiers(state.activeBoons);

  if (player.meleeFlashTimer > 0) {
    player.meleeFlashTimer = Math.max(0, player.meleeFlashTimer - dt);
  }

  if (player.dodgeTimer > 0) return;

  if (player.meleePhase === 'ready') {
    if (input.attackPressed || input.attackHeld) {
      player.meleePhase = 'charging';
      player.meleeChargeTime = 0;
      player.meleeChargeRatio = 0;
      player.meleeTimer = 0;
      player.meleeAngle = player.facing;
      player.meleeHitIds = [];
      player.meleeWallClanged = false;
      events.push({ type: 'MELEE_WINDUP', x: player.x, y: player.y, angle: player.meleeAngle });
    }
    return;
  }

  if (player.meleePhase === 'charging') {
    player.meleeChargeTime += dt * mods.chargeSpeedMult;
    player.meleeChargeRatio = clamp(player.meleeChargeTime / cfg.maxChargeDuration, 0, 1);
    player.meleeAngle = player.facing;

    // Anti-camp fatigue: over-holding past maxHoldDuration forces a fatigued weaker release!
    const overheld = player.meleeChargeTime >= cfg.maxHoldDuration * mods.chargeSpeedMult;
    if (overheld) {
      player.meleeChargeRatio = 0.35; // Lost sweet-spot tension
    }

    if (overheld || (!input.attackHeld && player.meleeChargeTime >= cfg.minChargeDuration)) {
      player.meleePhase = 'active';
      player.meleeTimer = cfg.activeDuration;
      player.vx *= 0.15;
      player.vy *= 0.15;

      player.meleeFlashTimer = cfg.swingFlashDuration * (0.85 + 0.35 * player.meleeChargeRatio);
      player.meleeFlashX = player.x + Math.cos(player.meleeAngle) * 28;
      player.meleeFlashY = player.y + Math.sin(player.meleeAngle) * 28;

      events.push({ type: 'MELEE_SWING', x: player.x, y: player.y, angle: player.meleeAngle });
    }
    return;
  }

  player.meleeTimer -= dt;

  if (player.meleePhase === 'active') {
    const reach = cfg.reach * mods.meleeReachMult;
    const arcHalf = cfg.arcHalfAngle + mods.meleeArcBonus;
    player.meleeFlashX = player.x + Math.cos(player.meleeAngle) * 28;
    player.meleeFlashY = player.y + Math.sin(player.meleeAngle) * 28;

    // Striking an unlit brazier with your sparking iron spade ignites it!
    for (let bIdx = 0; bIdx < state.braziers.length; bIdx++) {
      const b = state.braziers[bIdx];
      if (!b.lit && dist(player.x, player.y, b.x, b.y) <= reach + 18) {
        igniteBrazier(state, bIdx, events);
      }
    }

    if (!player.meleeWallClanged) {
      const wallRay = raycastGrid(
        player.x,
        player.y,
        Math.cos(player.meleeAngle),
        Math.sin(player.meleeAngle),
        reach * 0.82,
        state.map,
      );
      if (wallRay.hit) {
        player.meleeWallClanged = true;
        events.push({ type: 'MELEE_WALL_CLANG', x: wallRay.x, y: wallRay.y });
        for (let i = 0; i < state.enemies.length; i++) {
          const enemy = state.enemies[i];
          if (enemy.state === 'dead') continue;
          const enemyCfg = ENEMY_ARCHETYPES[enemy.archetype];
          if (dist(enemy.x, enemy.y, wallRay.x, wallRay.y) <= enemyCfg.hearingRange) {
            if (enemy.state === 'patrol' || enemy.state === 'idle') {
              enemy.state = 'investigate';
              enemy.investigateX = wallRay.x;
              enemy.investigateY = wallRay.y;
              enemy.stateTimer = 5.0;
            }
          }
        }
      }
    }

    const charge = player.meleeChargeRatio;
    const isFullCharge = charge >= 0.82;
    const rawLitDamage = isFullCharge
      ? cfg.fullChargeDamage
      : charge >= 0.38
        ? cfg.heavyDamage
        : cfg.quickDamage;
    const baseLitDamage = Math.round(rawLitDamage * (charge >= 0.38 ? mods.chargeDamageMult : 1));

    for (let i = 0; i < state.enemies.length; i++) {
      const enemy = state.enemies[i];
      if (enemy.state === 'dead') continue;
      if (player.meleeHitIds.includes(enemy.id)) continue;

      const d = dist(player.x, player.y, enemy.x, enemy.y);
      if (d > reach + enemy.radius) continue;

      const toEnemy = angleOf(enemy.x - player.x, enemy.y - player.y);
      const diff = Math.abs(angleDiff(player.meleeAngle, toEnemy));
      const allowedAngle = d < player.radius + enemy.radius + 10 ? 1.55 : arcHalf;
      if (diff > allowedAngle) continue;

      if (!hasLineOfSight(player.x, player.y, enemy.x, enemy.y, state.map)) continue;

      player.meleeHitIds.push(enemy.id);

      const illum = computeIlluminationAt(enemy.x, enemy.y, state);
      const blindGlance = illum.total < cfg.minLitThreshold;
      const isCounterHit =
        !blindGlance &&
        (enemy.state === 'windup' ||
          enemy.state === 'lunge' ||
          enemy.state === 'leap_air' ||
          enemy.state === 'rush');

      const damage = blindGlance
        ? cfg.blindDamage
        : baseLitDamage + (isCounterHit ? cfg.counterBonusDamage : 0);

      enemy.hp = Math.max(0, enemy.hp - damage);
      enemy.hitFlashTimer = blindGlance ? 0.12 : 0.26;

      const kbForce =
        (blindGlance
          ? cfg.blindKnockbackSpeed
          : (isFullCharge ? cfg.fullChargeKnockbackSpeed : cfg.knockbackSpeed) *
            (isCounterHit ? 1.25 : 1.0) *
            mods.meleeKnockbackMult) * (enemy.isBoss ? 0.45 : 1.0);
      enemy.vx = Math.cos(toEnemy) * kbForce;
      enemy.vy = Math.sin(toEnemy) * kbForce;

      if (!blindGlance || enemy.hp <= 0) {
        state.bloodDecals.push({
          id: state.nextEntityId++,
          x: enemy.x + Math.cos(toEnemy) * 8,
          y: enemy.y + Math.sin(toEnemy) * 8,
          radius: enemy.hp <= 0 || isFullCharge ? 24 : 15,
          angle: toEnemy,
          seed: (enemy.id * 17 + state.bloodDecals.length * 31) % 97,
          alpha: enemy.hp <= 0 ? 0.92 : 0.74,
        });
        if (state.bloodDecals.length > 56) state.bloodDecals.shift();
      }

      const enemyCfg = ENEMY_ARCHETYPES[enemy.archetype];
      const killed = enemy.hp <= 0;
      if (killed) {
        enemy.state = 'dead';
        enemy.z = 0;
        enemy.stateTimer = 0;
        state.stats.enemiesKilled++;

        // Rewarding Blood Vial drops (2 vials on Mini-Boss kill!)
        const dropRoll = ((enemy.id * 37 + state.stats.enemiesKilled * 19) % 100) / 100;
        const dropCount = enemy.isBoss
          ? 2
          : enemyCfg.dropVialChance >= 1.0 ||
              (player.hp < player.maxHp && dropRoll < enemyCfg.dropVialChance)
            ? 1
            : 0;
        for (let v = 0; v < dropCount; v++) {
          state.bloodVials.push({
            id: state.nextEntityId++,
            x: enemy.x + (v === 0 ? 0 : 18),
            y: enemy.y + (v === 0 ? 0 : -10),
            bobPhase: v * 1.5,
            collected: false,
          });
        }
      } else if (blindGlance) {
        enemy.alerted = true;
        if (enemy.state === 'patrol' || enemy.state === 'idle' || enemy.state === 'investigate') {
          enemy.state = 'stalk';
        }
      } else {
        enemy.state = 'staggered';
        enemy.z = 0;
        enemy.stateTimer =
          enemyCfg.staggerDuration *
          (isFullCharge ? 1.45 : 1.0) *
          (isCounterHit ? 1.2 : 1.0) *
          (enemy.isBoss ? 0.65 : 1.0);
        enemy.alerted = true;
      }

      if (isCounterHit) state.stats.counterHits++;

      if (blindGlance && !killed) {
        state.statusWhisper = 'BLIND STRIKE — LIGHT THEM TO HIT TRUE';
        state.statusWhisperTimer = 1.8;
      } else {
        const baseStop = isFullCharge ? cfg.fullChargeHitstopSeconds : cfg.hitstopSeconds;
        state.hitstopTimer = Math.max(state.hitstopTimer, baseStop * (killed ? 1.15 : 1.0));
      }

      events.push({
        type: 'ENEMY_HIT',
        enemyId: enemy.id,
        archetype: enemy.archetype,
        x: enemy.x,
        y: enemy.y,
        damage,
        killed,
        counterHit: isCounterHit,
        blindGlance,
      });
    }

    if (player.meleeTimer <= 0) {
      player.meleePhase = 'recover';
      player.meleeTimer = isFullCharge ? cfg.heavyRecoverDuration : cfg.recoverDuration;
      player.meleeSwingDir = player.meleeSwingDir === 1 ? -1 : 1;
    }
    return;
  }

  if (player.meleePhase === 'recover' && player.meleeTimer <= 0) {
    player.meleePhase = 'ready';
    player.meleeTimer = 0;
    player.meleeChargeTime = 0;
    player.meleeChargeRatio = 0;
  }
}
