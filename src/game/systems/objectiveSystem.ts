import { dist } from '../../engine/math';
import { ALL_BOON_IDS, ENEMY_ARCHETYPES, GAME_CONFIG } from '../config';
import type { BoonId, GameEvent, InputState, WorldState } from '../types';

let lockedRattleCooldown = 0;

export function resetObjectiveTimers(): void {
  lockedRattleCooldown = 0;
}

function pickBoonChoices(floor: number, seedNum: number): BoonId[] {
  const pool = [...ALL_BOON_IDS];
  let s = (floor * 2654435761 + seedNum * 1597334677) >>> 0;
  for (let i = pool.length - 1; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  return pool.slice(0, 3);
}

function unsealExitGate(state: WorldState, events: GameEvent[], whisper: string): void {
  const door = state.exitDoor;
  state.objectiveComplete = true;
  if (!door.unlocked) {
    door.unlocked = true;
    state.map.setTile(door.tileX, door.tileY, 'door_open');
    state.statusWhisper = whisper;
    state.statusWhisperTimer = 4.6;
    events.push({
      type: 'OBJECTIVE_SEAL_BROKEN',
      objectiveType: state.objectiveType,
      x: door.x,
      y: door.y,
    });
    events.push({ type: 'DOOR_UNLOCKED', x: door.x, y: door.y });
  }
}

export function igniteBrazier(
  state: WorldState,
  brazierIndex: number,
  events: GameEvent[],
): boolean {
  const brazier = state.braziers[brazierIndex];
  if (!brazier || brazier.lit) return false;
  brazier.lit = true;

  const litCount = state.braziers.filter((b) => b.lit).length;
  const totalCount = state.braziers.length;
  events.push({ type: 'BRAZIER_LIT', x: brazier.x, y: brazier.y, litCount, totalCount });

  // Ignition roars through the dark — nearby horrors rush the brazier!
  for (let i = 0; i < state.enemies.length; i++) {
    const enemy = state.enemies[i];
    if (enemy.state === 'dead') continue;
    if (dist(enemy.x, enemy.y, brazier.x, brazier.y) <= 390) {
      enemy.alerted = true;
      if (enemy.state === 'patrol' || enemy.state === 'idle') {
        enemy.state = 'investigate';
        enemy.investigateX = brazier.x;
        enemy.investigateY = brazier.y;
        enemy.stateTimer = 7.0;
      }
    }
  }

  if (litCount >= totalCount) {
    unsealExitGate(
      state,
      events,
      `ALL BRAZIERS KINDLED — THE IRON GATE IS UNSEALED!`,
    );
  } else {
    state.statusWhisper = `BRAZIER KINDLED (${litCount}/${totalCount}) — HORRORS DRAW NEAR`;
    state.statusWhisperTimer = 3.4;
  }
  return true;
}

export function updateObjectiveSystem(
  state: WorldState,
  input: InputState,
  dt: number,
  events: GameEvent[],
): void {
  const player = state.player;
  const key = state.keyItem;
  const door = state.exitDoor;

  if (lockedRattleCooldown > 0) {
    lockedRattleCooldown = Math.max(0, lockedRattleCooldown - dt);
  }

  if (state.statusWhisperTimer > 0) {
    state.statusWhisperTimer = Math.max(0, state.statusWhisperTimer - dt);
    if (state.statusWhisperTimer <= 0) state.statusWhisper = '';
  }

  // Blood Vial pickups (+1 Vitality)
  for (let i = state.bloodVials.length - 1; i >= 0; i--) {
    const vial = state.bloodVials[i];
    if (vial.collected) continue;
    vial.bobPhase += dt * 3.0;
    if (
      player.hp < player.maxHp &&
      dist(player.x, player.y, vial.x, vial.y) <= GAME_CONFIG.interact.vialPickupRadius
    ) {
      vial.collected = true;
      player.hp = Math.min(player.maxHp, player.hp + 1);
      state.statusWhisper = 'BLOOD VIAL CONSUMED — +1 VITALITY';
      state.statusWhisperTimer = 2.6;
      events.push({ type: 'VIAL_COLLECTED', x: vial.x, y: vial.y, hp: player.hp });
      state.bloodVials.splice(i, 1);
    }
  }

  // Objective 1: Classic Key Escape
  if (state.objectiveType === 'key_escape' && !key.collected) {
    key.bobPhase += dt * 2.6;
    if (dist(player.x, player.y, key.x, key.y) <= GAME_CONFIG.interact.keyPickupRadius) {
      key.collected = true;
      player.hasKey = true;
      state.objectiveComplete = true;
      state.statusWhisper = 'RUSTED KEY TAKEN — REACH THE IRON GATE';
      state.statusWhisperTimer = 4.2;
      events.push({ type: 'KEY_COLLECTED', x: key.x, y: key.y });

      for (let i = 0; i < state.enemies.length; i++) {
        const enemy = state.enemies[i];
        if (enemy.state === 'dead') continue;
        if (dist(enemy.x, enemy.y, player.x, player.y) < 400) {
          if (enemy.state === 'patrol' || enemy.state === 'idle') {
            enemy.state = 'investigate';
            enemy.investigateX = player.x;
            enemy.investigateY = player.y;
            enemy.stateTimer = 6.0;
          }
        }
      }
    }
  }

  // Objective 2: Blood Purge (slay every horror on the floor)
  if (state.objectiveType === 'purge' && !state.objectiveComplete) {
    const living = state.enemies.filter((e) => e.state !== 'dead');
    if (living.length === 0) {
      unsealExitGate(state, events, 'BLOOD PURGE COMPLETE — THE IRON GATE UNSEALS!');
    } else if (living.length <= 2) {
      // Last 1-2 horrors lock onto your scent so there is zero tedious hunting!
      for (const e of living) {
        if (e.state === 'patrol' || e.state === 'idle' || e.state === 'investigate') {
          e.alerted = true;
          e.state = 'stalk';
        }
      }
    }
  }

  // Objective 3: Slay the Mini-Boss Warden
  if (state.objectiveType === 'miniboss' && !state.objectiveComplete) {
    const bosses = state.enemies.filter((e) => e.isBoss);
    const livingBoss = bosses.find((e) => e.state !== 'dead');
    if (bosses.length > 0 && !livingBoss) {
      const slainBoss = bosses[0];
      events.push({
        type: 'BOSS_SLAIN',
        name: slainBoss.bossName ?? 'THE WARDEN',
        x: slainBoss.x,
        y: slainBoss.y,
      });
      unsealExitGate(
        state,
        events,
        `${slainBoss.bossName ?? 'THE WARDEN'} SLAIN — THE IRON GATE UNSEALS!`,
      );
    }
  }

  // Objective 4: Kindle the 3 Braziers (throw a torch near them OR press E nearby)
  if (state.objectiveType === 'braziers') {
    for (let i = 0; i < state.braziers.length; i++) {
      const b = state.braziers[i];
      b.flamePhase += dt * 7.5;
      if (b.lit) continue;

      // Ignite via nearby active thrown torch (landing or flying past)
      let ignited = false;
      for (let t = 0; t < state.torches.length; t++) {
        const torch = state.torches[t];
        if (!torch.extinguished && dist(torch.x, torch.y, b.x, b.y) <= 44) {
          ignited = igniteBrazier(state, i, events);
          break;
        }
      }
      // Or ignite by standing beside the brazier and pressing E (or walking very close)
      if (!ignited && input.interactPressed && dist(player.x, player.y, b.x, b.y) <= 58) {
        igniteBrazier(state, i, events);
      }
    }
  }

  // Objective 5: Steal the Bleeding Idol & Outrun the Awakened Horde!
  if (state.objectiveType === 'cursed_relic' && state.cursedRelic && !state.cursedRelic.taken) {
    state.cursedRelic.bobPhase += dt * 3.4;
    if (dist(player.x, player.y, state.cursedRelic.x, state.cursedRelic.y) <= 32) {
      state.cursedRelic.taken = true;
      state.hordeAwakened = true;
      events.push({ type: 'RELIC_TAKEN', x: state.cursedRelic.x, y: state.cursedRelic.y });
      unsealExitGate(
        state,
        events,
        'THE HORDE AWAKENS — SPRINT TO THE OPEN IRON GATE!',
      );

      // Every living horror immediately hunts the player!
      for (const e of state.enemies) {
        if (e.state !== 'dead') {
          e.alerted = true;
          if (e.state === 'patrol' || e.state === 'idle' || e.state === 'investigate') {
            e.state = 'stalk';
          }
        }
      }

      // Spawn 2 freshly risen Feral Ghouls in the far corridors to chase the player
      const gCfg = ENEMY_ARCHETYPES.feral_ghoul;
      const ts = state.map.tileSize;
      let spawned = 0;
      for (let ty = 2; ty < state.map.height - 2 && spawned < 2; ty++) {
        for (let tx = 2; tx < state.map.width - 2 && spawned < 2; tx++) {
          if (state.map.getTile(tx, ty) !== 'floor') continue;
          const wx = (tx + 0.5) * ts;
          const wy = (ty + 0.5) * ts;
          const dP = dist(wx, wy, player.x, player.y);
          if (dP >= 210 && dP <= 380) {
            state.enemies.push({
              id: state.nextEntityId++,
              archetype: 'feral_ghoul',
              x: wx,
              y: wy,
              z: 0,
              vx: 0,
              vy: 0,
              vz: 0,
              radius: gCfg.radius,
              facing: 0,
              hp: gCfg.maxHp,
              maxHp: gCfg.maxHp,
              state: 'stalk',
              stateTimer: 0,
              abilityCooldown: 0.9,
              comboRemaining: 0,
              homeX: wx,
              homeY: wy,
              patrolTargetX: wx,
              patrolTargetY: wy,
              investigateX: player.x,
              investigateY: player.y,
              attackAngle: 0,
              attackHitDone: false,
              hitFlashTimer: 0,
              inBrightLight: false,
              illuminatedAmount: 0,
              walkCycle: 0,
              soundCooldown: 1.0,
              alerted: true,
            });
            spawned++;
          }
        }
      }
    }
  }

  // Exit gate unlock & descend to next floor
  const dDoor = dist(player.x, player.y, door.x, door.y);
  if (!door.unlocked) {
    if (dDoor <= GAME_CONFIG.interact.doorInteractRadius) {
      if (state.objectiveType === 'key_escape' && player.hasKey) {
        door.unlocked = true;
        state.map.setTile(door.tileX, door.tileY, 'door_open');
        state.statusWhisper = `IRON GATE UNLOCKED — DESCEND TO FLOOR ${state.floor + 1}`;
        state.statusWhisperTimer = 3.5;
        events.push({ type: 'DOOR_UNLOCKED', x: door.x, y: door.y });
      } else if (lockedRattleCooldown <= 0 || input.interactPressed) {
        lockedRattleCooldown = 2.6;
        const lockReason: Record<typeof state.objectiveType, string> = {
          key_escape: 'SEALED IRON GATE — REQUIRES THE RUSTED KEY',
          purge: `BLOOD-SEALED GATE — ${state.enemies.filter((e) => e.state !== 'dead').length} HORRORS REMAIN`,
          miniboss: 'WARDEN-SEALED GATE — SLAY THE MINI-BOSS FIRST',
          braziers: `SEALED GATE — KINDLE ALL BRAZIERS (${state.braziers.filter((b) => b.lit).length}/${state.braziers.length})`,
          cursed_relic: 'SEALED GATE — CLAIM THE BLEEDING IDOL FIRST',
        };
        state.statusWhisper = lockReason[state.objectiveType];
        state.statusWhisperTimer = 2.6;
        events.push({ type: 'DOOR_LOCKED_RATTLE', x: door.x, y: door.y });
      }
    }
  } else {
    door.openProgress = Math.min(1, door.openProgress + dt * 2.4);
    if (dDoor <= 30) {
      state.phase = 'floor_clear';
      state.boonChoices = pickBoonChoices(state.floor, Math.round(state.time * 100) + state.stats.enemiesKilled);
      events.push({
        type: 'FLOOR_CLEARED',
        floor: state.floor,
        stats: { ...state.stats },
      });
    }
  }
}
