import { hasLineOfSight, resolveCircleGridCollision } from '../../engine/collision';
import { angleOf, clamp, dist, normalize, rotateToward } from '../../engine/math';
import { ENEMY_ARCHETYPES, GAME_CONFIG } from '../config';
import type { EnemyState, GameEvent, WorldState } from '../types';
import { computeIlluminationAt } from './torchSystem';

function steerToward(
  enemy: EnemyState,
  targetX: number,
  targetY: number,
  speed: number,
  dt: number,
): void {
  const dir = normalize(targetX - enemy.x, targetY - enemy.y);
  const blend = Math.min(1, 9.5 * dt);
  enemy.vx += (dir.x * speed - enemy.vx) * blend;
  enemy.vy += (dir.y * speed - enemy.vy) * blend;
  if (Math.hypot(dir.x, dir.y) > 0.01) {
    enemy.facing = rotateToward(enemy.facing, angleOf(dir.x, dir.y), 8.5 * dt);
  }
}

function dealPlayerDamage(
  state: WorldState,
  sourceX: number,
  sourceY: number,
  damage: number,
  events: GameEvent[],
): void {
  const player = state.player;
  if (player.invulnerableTimer > 0 || state.phase !== 'playing') return;

  if (state.godMode) {
    player.invulnerableTimer = 0.45;
    events.push({ type: 'GOD_BLOCK', x: player.x, y: player.y, damage });
    return;
  }

  player.hp = Math.max(0, player.hp - damage);
  player.invulnerableTimer = GAME_CONFIG.player.invulnerableDuration;
  player.hurtFlashTimer = 0.48;
  state.stats.damageTaken += damage;

  const pushAngle = angleOf(player.x - sourceX, player.y - sourceY);
  player.vx += Math.cos(pushAngle) * 195;
  player.vy += Math.sin(pushAngle) * 195;

  state.bloodDecals.push({
    id: state.nextEntityId++,
    x: player.x,
    y: player.y,
    radius: 17,
    angle: pushAngle,
    seed: (state.nextEntityId * 23) % 97,
    alpha: 0.78,
  });

  state.hitstopTimer = Math.max(state.hitstopTimer, 0.075);

  events.push({
    type: 'PLAYER_HIT',
    x: player.x,
    y: player.y,
    damage,
    remainingHp: player.hp,
  });

  if (player.hp <= 0) {
    state.phase = 'dead';
    events.push({ type: 'PLAYER_DIED', x: player.x, y: player.y });
  }
}

export function updateEnemyAISystem(
  state: WorldState,
  dt: number,
  events: GameEvent[],
): void {
  const player = state.player;
  let closestLivingDist = Number.POSITIVE_INFINITY;

  // Update glowing necrotic Bile Projectiles
  for (let i = state.projectiles.length - 1; i >= 0; i--) {
    const proj = state.projectiles[i];
    proj.age += dt;
    if (proj.age >= proj.maxAge) {
      state.projectiles.splice(i, 1);
      continue;
    }

    const col = resolveCircleGridCollision(
      proj.x + proj.vx * dt,
      proj.y + proj.vy * dt,
      proj.radius,
      state.map,
    );
    proj.x = col.x;
    proj.y = col.y;

    if (col.collided) {
      events.push({ type: 'PROJECTILE_SPLASH', x: proj.x, y: proj.y });
      state.projectiles.splice(i, 1);
      continue;
    }

    if (dist(proj.x, proj.y, player.x, player.y) <= proj.radius + player.radius * 0.85) {
      if (player.invulnerableTimer <= 0) {
        dealPlayerDamage(state, proj.x, proj.y, proj.damage, events);
        events.push({ type: 'PROJECTILE_SPLASH', x: proj.x, y: proj.y });
        state.projectiles.splice(i, 1);
      }
    }
  }

  // Slight floor speed escalation (+5% per deeper floor) + 15% frenzy when the Cursed Relic awakens the horde
  const floorSpeedMult =
    (1 + Math.min(0.25, (state.floor - 1) * 0.05)) * (state.hordeAwakened ? 1.15 : 1.0);

  for (let i = 0; i < state.enemies.length; i++) {
    const enemy = state.enemies[i];
    if (enemy.hitFlashTimer > 0) enemy.hitFlashTimer = Math.max(0, enemy.hitFlashTimer - dt);
    if (enemy.abilityCooldown > 0) enemy.abilityCooldown = Math.max(0, enemy.abilityCooldown - dt);

    const illum = computeIlluminationAt(enemy.x, enemy.y, state);
    enemy.illuminatedAmount = illum.total;
    enemy.inBrightLight = illum.brightLight > 0.28;

    if (enemy.state === 'dead') {
      enemy.vx *= Math.max(0, 1 - 10 * dt);
      enemy.vy *= Math.max(0, 1 - 10 * dt);
      enemy.z = 0;
      continue;
    }

    const cfg = ENEMY_ARCHETYPES[enemy.archetype];
    const distToPlayer = dist(enemy.x, enemy.y, player.x, player.y);
    if (distToPlayer < closestLivingDist) closestLivingDist = distToPlayer;

    const losToPlayer =
      distToPlayer <= cfg.visionRange &&
      hasLineOfSight(enemy.x, enemy.y, player.x, player.y, state.map);

    const playerSpeed = Math.hypot(player.vx, player.vy);
    const hearsPlayer =
      distToPlayer <= (playerSpeed > 28 ? cfg.hearingRange * 0.75 : 70) &&
      hasLineOfSight(enemy.x, enemy.y, player.x, player.y, state.map);

    const canDetectPlayer = losToPlayer || hearsPlayer;

    enemy.soundCooldown -= dt;
    if (enemy.soundCooldown <= 0 && distToPlayer < GAME_CONFIG.dread.maxHearingDistance) {
      if (Math.hypot(enemy.vx, enemy.vy) > 16 || enemy.state === 'stalk' || enemy.state === 'windup') {
        enemy.soundCooldown = enemy.archetype === 'feral_ghoul' ? 1.35 : 2.3;
        events.push({ type: 'ENEMY_SOUND', archetype: enemy.archetype, x: enemy.x, y: enemy.y });
      }
    }

    // Light-shy recoil (only when not leaping/attacking)
    if (
      cfg.lightShy &&
      illum.brightLight > 0.65 &&
      illum.nearestTorch &&
      enemy.state !== 'recoil' &&
      enemy.state !== 'staggered' &&
      enemy.state !== 'lunge' &&
      enemy.state !== 'leap_air' &&
      enemy.state !== 'leap_windup'
    ) {
      enemy.state = 'recoil';
      enemy.stateTimer = 0.48;
      const away = angleOf(enemy.x - illum.nearestTorch.x, enemy.y - illum.nearestTorch.y);
      enemy.vx = Math.cos(away) * cfg.stalkSpeed * 1.05;
      enemy.vy = Math.sin(away) * cfg.stalkSpeed * 1.05;
      events.push({ type: 'ENEMY_LIGHT_RECOIL', archetype: enemy.archetype, x: enemy.x, y: enemy.y });
    }

    switch (enemy.state) {
      case 'staggered': {
        enemy.stateTimer -= dt;
        enemy.vx *= Math.max(0, 1 - 7.5 * dt);
        enemy.vy *= Math.max(0, 1 - 7.5 * dt);
        if (enemy.stateTimer <= 0) {
          enemy.state = canDetectPlayer ? 'stalk' : 'investigate';
          enemy.investigateX = player.x;
          enemy.investigateY = player.y;
          enemy.stateTimer = 4.0;
        }
        break;
      }

      case 'recoil': {
        enemy.stateTimer -= dt;
        enemy.vx *= Math.max(0, 1 - 4.0 * dt);
        enemy.vy *= Math.max(0, 1 - 4.0 * dt);
        if (enemy.stateTimer <= 0) {
          enemy.state = canDetectPlayer ? 'stalk' : 'patrol';
        }
        break;
      }

      case 'idle':
      case 'patrol': {
        if (canDetectPlayer) {
          enemy.state = 'stalk';
          enemy.alerted = true;
          enemy.investigateX = player.x;
          enemy.investigateY = player.y;
          break;
        }
        const dPatrol = dist(enemy.x, enemy.y, enemy.patrolTargetX, enemy.patrolTargetY);
        if (dPatrol < 16) {
          const ox = enemy.homeX;
          const oy = enemy.homeY;
          enemy.homeX = enemy.patrolTargetX;
          enemy.homeY = enemy.patrolTargetY;
          enemy.patrolTargetX = ox;
          enemy.patrolTargetY = oy;
        } else {
          const lm = cfg.freezesInBrightLight && enemy.inBrightLight ? 0.32 : 1.0;
          steerToward(enemy, enemy.patrolTargetX, enemy.patrolTargetY, cfg.patrolSpeed * lm * floorSpeedMult, dt);
        }
        break;
      }

      case 'investigate': {
        if (canDetectPlayer) {
          enemy.state = 'stalk';
          enemy.alerted = true;
          enemy.investigateX = player.x;
          enemy.investigateY = player.y;
          break;
        }
        enemy.stateTimer -= dt;
        if (dist(enemy.x, enemy.y, enemy.investigateX, enemy.investigateY) < 20 || enemy.stateTimer <= 0) {
          enemy.state = 'patrol';
        } else {
          const lm = cfg.freezesInBrightLight && enemy.inBrightLight ? 0.32 : 1.0;
          steerToward(enemy, enemy.investigateX, enemy.investigateY, cfg.patrolSpeed * 1.38 * lm * floorSpeedMult, dt);
        }
        break;
      }

      case 'stalk': {
        if (canDetectPlayer) {
          enemy.investigateX = player.x;
          enemy.investigateY = player.y;
        } else {
          enemy.state = 'investigate';
          enemy.stateTimer = 4.5;
          break;
        }

        // ABILITY 1: Blighted Spitter keeps distance and spits glowing necrotic Bile Orb!
        if (cfg.rangedSpit && losToPlayer) {
          if (enemy.abilityCooldown <= 0 && distToPlayer >= 76 && distToPlayer <= 260) {
            enemy.state = 'spit_windup';
            enemy.stateTimer = 0.52;
            enemy.attackAngle = angleOf(player.x - enemy.x, player.y - enemy.y);
            enemy.vx *= 0.2;
            enemy.vy *= 0.2;
            events.push({ type: 'ENEMY_ATTACK_WINDUP', archetype: enemy.archetype, x: enemy.x, y: enemy.y });
            break;
          }
          // Backpedal if player closes in while spit is on cooldown!
          const pref = cfg.preferredRange ?? 155;
          if (distToPlayer < pref - 30) {
            const away = angleOf(enemy.x - player.x, enemy.y - player.y);
            steerToward(
              enemy,
              enemy.x + Math.cos(away) * 90,
              enemy.y + Math.sin(away) * 90,
              cfg.stalkSpeed * floorSpeedMult,
              dt,
            );
            break;
          }
        }

        // ABILITY 2: Flayed Ghoul pounce-leaps across mid-range straight onto player!
        if (
          cfg.canLeap &&
          losToPlayer &&
          enemy.abilityCooldown <= 0 &&
          distToPlayer >= (cfg.leapMinRange ?? 80) &&
          distToPlayer <= (cfg.leapMaxRange ?? 175)
        ) {
          enemy.state = 'leap_windup';
          enemy.stateTimer = 0.36;
          enemy.attackAngle = angleOf(player.x - enemy.x, player.y - enemy.y);
          enemy.attackHitDone = false;
          enemy.vx *= 0.15;
          enemy.vy *= 0.15;
          events.push({ type: 'ENEMY_ATTACK_WINDUP', archetype: enemy.archetype, x: enemy.x, y: enemy.y });
          break;
        }

        // ABILITY 3: Dread Butcher / Mini-Boss bull-rush charge or Boss 3-orb Bile Volley!
        if (
          cfg.butcherRush &&
          losToPlayer &&
          enemy.abilityCooldown <= 0 &&
          distToPlayer >= 82 &&
          distToPlayer <= 210
        ) {
          // Mini-Boss below 65% HP alternates Bull-Rush with a 3-orb Bile Volley!
          const useVolley =
            enemy.isBoss && enemy.hp <= enemy.maxHp * 0.65 && Math.floor(state.time) % 2 === 0;
          if (useVolley) {
            enemy.state = 'spit_windup';
            enemy.stateTimer = 0.52;
          } else {
            enemy.state = 'rush_windup';
            enemy.stateTimer = 0.52;
          }
          enemy.attackAngle = angleOf(player.x - enemy.x, player.y - enemy.y);
          enemy.attackHitDone = false;
          enemy.vx *= 0.15;
          enemy.vy *= 0.15;
          events.push({ type: 'ENEMY_ATTACK_WINDUP', archetype: enemy.archetype, x: enemy.x, y: enemy.y });
          break;
        }

        // Close melee trigger
        if (distToPlayer <= cfg.attackTriggerRange && losToPlayer) {
          enemy.state = 'windup';
          enemy.stateTimer = cfg.windupDuration;
          enemy.attackAngle = angleOf(player.x - enemy.x, player.y - enemy.y);
          enemy.attackHitDone = false;
          enemy.comboRemaining = cfg.doubleSlash ? 1 : 0;
          enemy.vx *= 0.25;
          enemy.vy *= 0.25;
          events.push({ type: 'ENEMY_ATTACK_WINDUP', archetype: enemy.archetype, x: enemy.x, y: enemy.y });
          break;
        }

        let moveSpeed = cfg.stalkSpeed * floorSpeedMult;
        if (cfg.freezesInBrightLight && enemy.inBrightLight) moveSpeed *= 0.32;
        else if (cfg.lightShy && illum.brightLight > 0.25) moveSpeed *= 0.8;

        // Anti-camp flanking: when player is holding shovel charge right at them, enemies strafe laterally!
        let targetX = player.x;
        let targetY = player.y;
        const playerHoldingCharge = player.meleePhase === 'charging' && distToPlayer < 135;
        if ((enemy.archetype === 'feral_ghoul' || playerHoldingCharge) && distToPlayer > 52) {
          const toP = angleOf(player.x - enemy.x, player.y - enemy.y);
          const flankDir = enemy.id % 2 === 0 ? 1 : -1;
          const angleOff = playerHoldingCharge ? 0.62 : 0.38;
          targetX = enemy.x + Math.cos(toP + flankDir * angleOff) * 80;
          targetY = enemy.y + Math.sin(toP + flankDir * angleOff) * 80;
        }

        steerToward(enemy, targetX, targetY, moveSpeed, dt);
        break;
      }

      case 'leap_windup': {
        enemy.stateTimer -= dt;
        if (enemy.stateTimer > 0.1) {
          enemy.attackAngle = angleOf(player.x - enemy.x, player.y - enemy.y);
        }
        enemy.facing = enemy.attackAngle;
        enemy.vx *= Math.max(0, 1 - 12 * dt);
        enemy.vy *= Math.max(0, 1 - 12 * dt);
        if (enemy.stateTimer <= 0) {
          enemy.state = 'leap_air';
          enemy.stateTimer = 0.42;
          const spd = (cfg.leapSpeed ?? 285) * floorSpeedMult;
          enemy.vx = Math.cos(enemy.attackAngle) * spd;
          enemy.vy = Math.sin(enemy.attackAngle) * spd;
          enemy.vz = 155;
          enemy.abilityCooldown = 3.2;
          events.push({ type: 'ENEMY_LEAP', archetype: enemy.archetype, x: enemy.x, y: enemy.y });
        }
        break;
      }

      case 'leap_air': {
        enemy.stateTimer -= dt;
        enemy.vz -= 740 * dt;
        enemy.z = Math.max(0, enemy.z + enemy.vz * dt);
        if (
          !enemy.attackHitDone &&
          enemy.z < 18 &&
          dist(enemy.x, enemy.y, player.x, player.y) <= cfg.attackReach + player.radius * 0.55
        ) {
          enemy.attackHitDone = true;
          dealPlayerDamage(state, enemy.x, enemy.y, cfg.damage, events);
        }
        if (enemy.stateTimer <= 0 || (enemy.z <= 0 && enemy.vz < 0)) {
          enemy.z = 0;
          enemy.vz = 0;
          enemy.state = 'recover';
          enemy.stateTimer = 0.62; // Punishable landing window if you sidestepped!
        }
        break;
      }

      case 'spit_windup': {
        enemy.stateTimer -= dt;
        enemy.attackAngle = angleOf(player.x - enemy.x, player.y - enemy.y);
        enemy.facing = enemy.attackAngle;
        enemy.vx *= Math.max(0, 1 - 10 * dt);
        enemy.vy *= Math.max(0, 1 - 10 * dt);
        if (enemy.stateTimer <= 0) {
          const pCfg = GAME_CONFIG.projectile;
          const speed = pCfg.bileSpeed * floorSpeedMult;
          const offsets = enemy.isBoss ? [-0.28, 0, 0.28] : [0];
          for (const off of offsets) {
            const ang = enemy.attackAngle + off;
            state.projectiles.push({
              id: state.nextEntityId++,
              x: enemy.x + Math.cos(ang) * 14,
              y: enemy.y + Math.sin(ang) * 14,
              z: 14,
              vx: Math.cos(ang) * speed,
              vy: Math.sin(ang) * speed,
              radius: pCfg.bileRadius,
              damage: pCfg.bileDamage,
              age: 0,
              maxAge: pCfg.bileMaxAge,
              kind: 'bile',
            });
          }
          enemy.abilityCooldown = enemy.isBoss ? 3.1 : 2.6;
          enemy.state = 'recover';
          enemy.stateTimer = 0.58;
          events.push({ type: 'ENEMY_SPIT', x: enemy.x, y: enemy.y });
        }
        break;
      }

      case 'rush_windup': {
        enemy.stateTimer -= dt;
        if (enemy.stateTimer > 0.15) {
          enemy.attackAngle = angleOf(player.x - enemy.x, player.y - enemy.y);
        }
        enemy.facing = enemy.attackAngle;
        enemy.vx *= Math.max(0, 1 - 12 * dt);
        enemy.vy *= Math.max(0, 1 - 12 * dt);
        if (enemy.stateTimer <= 0) {
          enemy.state = 'rush';
          enemy.stateTimer = 0.52;
          const spd = 250 * floorSpeedMult;
          enemy.vx = Math.cos(enemy.attackAngle) * spd;
          enemy.vy = Math.sin(enemy.attackAngle) * spd;
          enemy.abilityCooldown = 4.2;
          events.push({ type: 'ENEMY_LEAP', archetype: enemy.archetype, x: enemy.x, y: enemy.y });
        }
        break;
      }

      case 'rush': {
        enemy.stateTimer -= dt;
        if (
          !enemy.attackHitDone &&
          dist(enemy.x, enemy.y, player.x, player.y) <= cfg.attackReach + player.radius * 0.5
        ) {
          enemy.attackHitDone = true;
          dealPlayerDamage(state, enemy.x, enemy.y, cfg.damage, events);
        }
        if (enemy.stateTimer <= 0) {
          enemy.state = 'recover';
          enemy.stateTimer = 0.95; // Heavy punish window after dodging the Butcher's rush!
        }
        break;
      }

      case 'windup': {
        enemy.stateTimer -= dt;
        if (enemy.stateTimer > cfg.windupDuration * 0.35) {
          enemy.attackAngle = angleOf(player.x - enemy.x, player.y - enemy.y);
        }
        enemy.facing = enemy.attackAngle;
        enemy.vx *= Math.max(0, 1 - 11 * dt);
        enemy.vy *= Math.max(0, 1 - 11 * dt);
        if (enemy.stateTimer <= 0) {
          enemy.state = 'lunge';
          enemy.stateTimer = cfg.lungeDuration;
          enemy.vx = Math.cos(enemy.attackAngle) * cfg.lungeSpeed * floorSpeedMult;
          enemy.vy = Math.sin(enemy.attackAngle) * cfg.lungeSpeed * floorSpeedMult;
        }
        break;
      }

      case 'lunge': {
        enemy.stateTimer -= dt;
        if (
          !enemy.attackHitDone &&
          dist(enemy.x, enemy.y, player.x, player.y) <= cfg.attackReach + player.radius * 0.5 &&
          hasLineOfSight(enemy.x, enemy.y, player.x, player.y, state.map)
        ) {
          enemy.attackHitDone = true;
          dealPlayerDamage(state, enemy.x, enemy.y, cfg.damage, events);
        }
        if (enemy.stateTimer <= 0) {
          // Charred Skeleton executes a fast follow-up second slash!
          if (enemy.comboRemaining > 0 && distToPlayer < 88 && losToPlayer) {
            enemy.comboRemaining--;
            enemy.state = 'windup';
            enemy.stateTimer = 0.22;
            enemy.attackAngle = angleOf(player.x - enemy.x, player.y - enemy.y);
            enemy.attackHitDone = false;
            events.push({ type: 'ENEMY_ATTACK_WINDUP', archetype: enemy.archetype, x: enemy.x, y: enemy.y });
          } else {
            enemy.state = 'recover';
            enemy.stateTimer = cfg.recoverDuration;
          }
        }
        break;
      }

      case 'recover': {
        enemy.stateTimer -= dt;
        enemy.vx *= Math.max(0, 1 - 8 * dt);
        enemy.vy *= Math.max(0, 1 - 8 * dt);
        if (enemy.stateTimer <= 0) {
          enemy.state = canDetectPlayer ? 'stalk' : 'investigate';
          enemy.investigateX = player.x;
          enemy.investigateY = player.y;
          enemy.stateTimer = 3.5;
        }
        break;
      }
    }

    const prevX = enemy.x;
    const prevY = enemy.y;
    const col = resolveCircleGridCollision(
      enemy.x + enemy.vx * dt,
      enemy.y + enemy.vy * dt,
      enemy.radius,
      state.map,
    );
    enemy.x = col.x;
    enemy.y = col.y;
    // Butcher slamming into a wall ends his rush stunned!
    if (enemy.state === 'rush' && col.collided) {
      enemy.state = 'recover';
      enemy.stateTimer = 1.05;
      enemy.vx = 0;
      enemy.vy = 0;
    }

    enemy.walkCycle += Math.hypot(enemy.x - prevX, enemy.y - prevY) * 0.16;

    for (let j = i + 1; j < state.enemies.length; j++) {
      const other = state.enemies[j];
      if (other.state === 'dead') continue;
      const dx = other.x - enemy.x;
      const dy = other.y - enemy.y;
      const minDist = enemy.radius + other.radius + 4;
      const d = Math.hypot(dx, dy);
      if (d > 0.01 && d < minDist) {
        const push = (minDist - d) * 0.5;
        const nx = dx / d;
        const ny = dy / d;
        enemy.x -= nx * push;
        enemy.y -= ny * push;
        other.x += nx * push;
        other.y += ny * push;
      }
    }
  }

  const proximityDread = clamp(1 - closestLivingDist / GAME_CONFIG.dread.maxHearingDistance, 0, 1);
  const woundDread = player.hp <= 1 ? 0.48 : player.hp === 2 ? 0.2 : 0;
  const targetDread = clamp(proximityDread * 0.88 + woundDread, 0, 1);
  state.dreadLevel += (targetDread - state.dreadLevel) * Math.min(1, 3.5 * dt);
}
