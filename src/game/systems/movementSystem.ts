import { resolveCircleGridCollision } from '../../engine/collision';
import { angleOf, clamp, normalize } from '../../engine/math';
import { GAME_CONFIG, getBoonModifiers } from '../config';
import type { GameEvent, InputState, WorldState } from '../types';

export function updateMovementSystem(
  state: WorldState,
  input: InputState,
  dt: number,
  events: GameEvent[],
): void {
  const player = state.player;
  const cfg = GAME_CONFIG.player;
  const mods = getBoonModifiers(state.activeBoons);

  if (player.invulnerableTimer > 0) {
    player.invulnerableTimer = Math.max(0, player.invulnerableTimer - dt);
  }
  if (player.hurtFlashTimer > 0) {
    player.hurtFlashTimer = Math.max(0, player.hurtFlashTimer - dt);
  }
  if (player.dodgeCooldownTimer > 0) {
    player.dodgeCooldownTimer = Math.max(0, player.dodgeCooldownTimer - dt);
  }

  // Trigger clutch sidestep dodge (can cancel charging or recovery to evade leaps/projectiles!)
  if (
    input.dodgePressed &&
    player.dodgeTimer <= 0 &&
    player.dodgeCooldownTimer <= 0 &&
    player.meleePhase !== 'active'
  ) {
    const moveDir = normalize(clamp(input.moveX, -1, 1), clamp(input.moveY, -1, 1));
    if (Math.hypot(moveDir.x, moveDir.y) > 0.1) {
      player.dodgeDirX = moveDir.x;
      player.dodgeDirY = moveDir.y;
    } else {
      // Standing still -> sidestep away from facing direction
      player.dodgeDirX = -Math.cos(player.facing);
      player.dodgeDirY = -Math.sin(player.facing);
    }
    player.dodgeTimer = cfg.dodgeDuration;
    player.dodgeCooldownDuration = cfg.dodgeCooldownSeconds * mods.dodgeCooldownMult;
    player.dodgeCooldownTimer = player.dodgeCooldownDuration;
    player.invulnerableTimer = Math.max(player.invulnerableTimer, cfg.dodgeIframes);
    // Cancel unfinished shovel charge so dodging always feels responsive
    if (player.meleePhase === 'charging') {
      player.meleePhase = 'ready';
      player.meleeChargeTime = 0;
      player.meleeChargeRatio = 0;
    }
    state.stats.dodgesUsed++;
    events.push({ type: 'PLAYER_DODGE', x: player.x, y: player.y });
  }

  // Aim toward cursor unless mid-swing
  if (player.meleePhase !== 'active') {
    const aimDx = input.aimWorldX - player.x;
    const aimDy = input.aimWorldY - player.y;
    if (aimDx * aimDx + aimDy * aimDy > 4) {
      player.facing = angleOf(aimDx, aimDy);
    }
  }

  if (player.dodgeTimer > 0) {
    player.dodgeTimer = Math.max(0, player.dodgeTimer - dt);
    const frac = player.dodgeTimer / cfg.dodgeDuration;
    const burst = cfg.dodgeSpeed * mods.dodgeSpeedMult * (0.55 + 0.65 * frac);
    player.vx = player.dodgeDirX * burst;
    player.vy = player.dodgeDirY * burst;
  } else {
    let speedMult = 1.0;
    if (player.meleePhase === 'charging') {
      speedMult = cfg.windupMoveMultiplier;
    } else if (player.meleePhase === 'active') {
      speedMult = 0.0;
    } else if (player.meleePhase === 'recover') {
      speedMult = cfg.recoverMoveMultiplier;
    }

    const moveDir = normalize(clamp(input.moveX, -1, 1), clamp(input.moveY, -1, 1));
    const targetVx = moveDir.x * cfg.walkSpeed * speedMult;
    const targetVy = moveDir.y * cfg.walkSpeed * speedMult;

    const accelRate = player.meleePhase === 'active' ? 18.0 : 12.5;
    const blend = Math.min(1, accelRate * dt);
    player.vx += (targetVx - player.vx) * blend;
    player.vy += (targetVy - player.vy) * blend;
  }

  const prevX = player.x;
  const prevY = player.y;
  const col = resolveCircleGridCollision(
    player.x + player.vx * dt,
    player.y + player.vy * dt,
    player.radius,
    state.map,
  );
  player.x = col.x;
  player.y = col.y;

  const movedDist = Math.hypot(player.x - prevX, player.y - prevY);
  if (movedDist > 0.05 && player.dodgeTimer <= 0) {
    player.walkCycle += movedDist * 0.14;
    player.footstepAccumulator += movedDist;
    if (player.footstepAccumulator >= cfg.footstepDistance) {
      player.footstepAccumulator -= cfg.footstepDistance;
      events.push({ type: 'FOOTSTEP', x: player.x, y: player.y });
    }
  }
}
