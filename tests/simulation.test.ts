import { describe, expect, it } from 'vitest';
import { EMPTY_INPUT, GameSimulation } from '../src/game/simulation';
import type { LevelDefinition } from '../src/game/types';

const ARENA_LEVEL: LevelDefinition = {
  id: 'arena',
  index: 1,
  name: 'Test Arena',
  subtitle: '',
  tileSize: 48,
  grid: [
    '###########',
    '#.........#',
    '#..P...K..#',
    '#.........#',
    '#........D#',
    '###########',
  ],
  enemySpawns: [
    {
      archetype: 'feral_ghoul',
      tileX: 5,
      tileY: 2,
      patrolOffsetTileX: 1,
      patrolOffsetTileY: 0,
    },
  ],
  floorNotes: [],
};

describe('Headless GameSimulation', () => {
  it('moves slowly, sidestep-dodges with cooldown, and throws renewable torches', () => {
    const sim = new GameSimulation({ ...ARENA_LEVEL, enemySpawns: [] }, 'playing');
    const initialX = sim.getState().player.x;

    for (let i = 0; i < 60; i++) {
      sim.step(1 / 60, { ...EMPTY_INPUT, moveX: 1 });
    }
    const movedX = sim.getState().player.x - initialX;
    expect(movedX).toBeGreaterThan(50);
    expect(movedX).toBeLessThan(100);

    // Clutch sidestep dodge burst
    const preDodgeX = sim.getState().player.x;
    const dodgeEvs = sim.step(1 / 60, { ...EMPTY_INPUT, moveX: 1, dodgePressed: true });
    expect(dodgeEvs.some((e) => e.type === 'PLAYER_DODGE')).toBe(true);
    for (let i = 0; i < 15; i++) sim.step(1 / 60, EMPTY_INPUT);
    expect(sim.getState().player.x - preDodgeX).toBeGreaterThan(35);

    const startTorches = sim.getState().player.torchCount;
    const throwEvents = sim.step(1 / 60, {
      ...EMPTY_INPUT,
      aimWorldX: sim.getState().player.x + 180,
      aimWorldY: sim.getState().player.y,
      throwTorchPressed: true,
    });
    expect(throwEvents.some((e) => e.type === 'TORCH_THROWN')).toBe(true);
    expect(sim.getState().player.torchCount).toBe(startTorches - 1);

    let recharged = false;
    for (let i = 0; i < 360; i++) {
      const evs = sim.step(1 / 60, EMPTY_INPUT);
      if (evs.some((e) => e.type === 'TORCH_RECHARGED')) recharged = true;
    }
    expect(recharged).toBe(true);
    expect(sim.getState().player.torchCount).toBe(startTorches);
  });

  it('proves faster dark undead hit hard and kill an unguarded player in 2 blows', () => {
    const sim = new GameSimulation(ARENA_LEVEL, 'playing');
    let hits = 0;
    for (let i = 0; i < 600; i++) {
      const evs = sim.step(1 / 60, EMPTY_INPUT);
      hits += evs.filter((e) => e.type === 'PLAYER_HIT').length;
      if (sim.getState().phase === 'dead') break;
    }
    expect(hits).toBe(2);
    expect(sim.getState().phase).toBe('dead');
  });

  it('fires glowing bile projectiles from Blighted Spitters and enforces charge fatigue', () => {
    const spitterArena: LevelDefinition = {
      ...ARENA_LEVEL,
      enemySpawns: [{ archetype: 'bile_spitter', tileX: 7, tileY: 2 }],
    };
    const sim = new GameSimulation(spitterArena, 'playing');
    let spat = false;
    for (let i = 0; i < 180; i++) {
      const evs = sim.step(1 / 60, EMPTY_INPUT);
      if (evs.some((e) => e.type === 'ENEMY_SPIT')) {
        spat = true;
        break;
      }
    }
    expect(spat).toBe(true);
    expect(sim.getState().projectiles.length).toBeGreaterThan(0);

    // Over-holding LMB past maxHoldDuration auto-releases (cannot hold full charge forever)
    const simCharge = new GameSimulation({ ...ARENA_LEVEL, enemySpawns: [] }, 'playing');
    let autoSwung = false;
    for (let i = 0; i < 120; i++) {
      const evs = simCharge.step(1 / 60, {
        ...EMPTY_INPUT,
        attackPressed: i === 0,
        attackHeld: true,
      });
      if (evs.some((e) => e.type === 'MELEE_SWING')) {
        autoSwung = true;
        break;
      }
    }
    expect(autoSwung).toBe(true);
  });

  it('clears Floor 1 and descends into a larger, deadlier Floor 2 and Floor 3', () => {
    const sim = new GameSimulation({ ...ARENA_LEVEL, enemySpawns: [] }, 'playing');
    const state = sim.getState();

    state.player.x = state.keyItem.x;
    state.player.y = state.keyItem.y;
    sim.step(1 / 60, EMPTY_INPUT);
    expect(state.player.hasKey).toBe(true);

    state.player.x = state.exitDoor.x - 36;
    state.player.y = state.exitDoor.y;
    sim.step(1 / 60, EMPTY_INPUT);
    expect(state.exitDoor.unlocked).toBe(true);

    let cleared = false;
    for (let i = 0; i < 60; i++) {
      const evs = sim.step(1 / 60, { ...EMPTY_INPUT, moveX: 1 });
      if (evs.some((e) => e.type === 'FLOOR_CLEARED')) {
        cleared = true;
        break;
      }
    }
    expect(cleared).toBe(true);
    expect(sim.getState().phase).toBe('floor_clear');

    // Descend to Floor 2 -> Blighted Spitters appear and enemy count grows!
    sim.descendNextFloor();
    expect(sim.getState().floor).toBe(2);
    expect(sim.getState().phase).toBe('playing');
    expect(sim.getState().enemies.length).toBeGreaterThanOrEqual(7);
    expect(sim.getState().enemies.some((e) => e.archetype === 'bile_spitter')).toBe(true);

    // Descend to Floor 3 -> Dread Butchers appear and enemy count grows further!
    sim.descendNextFloor();
    expect(sim.getState().floor).toBe(3);
    expect(sim.getState().enemies.some((e) => e.archetype === 'dread_butcher')).toBe(true);
  });

  it('prevents all player damage in God Mode and persists across next-level skips', () => {
    const sim = new GameSimulation(ARENA_LEVEL, 'playing');
    expect(sim.getState().godMode).toBe(false);
    expect(sim.toggleGodMode()).toBe(true);
    expect(sim.getState().godMode).toBe(true);

    // Let the feral ghoul attack the stationary player repeatedly
    let blockedHits = 0;
    for (let i = 0; i < 60 * 5; i++) {
      const evs = sim.step(1 / 60, EMPTY_INPUT);
      if (evs.some((e) => e.type === 'GOD_BLOCK')) {
        blockedHits++;
      }
    }

    expect(blockedHits).toBeGreaterThan(0);
    expect(sim.getState().player.hp).toBe(sim.getState().player.maxHp);
    expect(sim.getState().stats.damageTaken).toBe(0);
    expect(sim.getState().phase).toBe('playing');

    // Skipping to next floor keeps God Mode active
    sim.descendNextFloor();
    expect(sim.getState().floor).toBe(2);
    expect(sim.getState().godMode).toBe(true);
    expect(sim.getState().player.hp).toBe(sim.getState().player.maxHp);
  });

  it('cycles through all 5 distinct floor objectives (Key, Purge, Mini-Boss, Braziers, Cursed Relic) and applies Boons', () => {
    const sim = new GameSimulation(undefined, 'playing');

    // Floor 1: Key Escape
    expect(sim.getState().objectiveType).toBe('key_escape');

    // Floor 2: Blood Purge -> killing all enemies unlocks the gate automatically
    sim.descendNextFloor('cinder_pitch');
    expect(sim.getState().objectiveType).toBe('purge');
    expect(sim.getState().player.maxTorches).toBe(4); // Cinder Pitch boon applied!
    for (const e of sim.getState().enemies) {
      e.hp = 0;
      e.state = 'dead';
    }
    const purgeEvents = sim.step(1 / 60, EMPTY_INPUT);
    expect(purgeEvents.some((e) => e.type === 'OBJECTIVE_SEAL_BROKEN')).toBe(true);
    expect(sim.getState().exitDoor.unlocked).toBe(true);

    // Floor 3: Mini-Boss -> spawns named boss; slaying boss unseals the gate
    sim.descendNextFloor('sanguine_chalice');
    expect(sim.getState().objectiveType).toBe('miniboss');
    expect(sim.getState().player.maxHp).toBe(4); // Sanguine Chalice boon applied!
    const boss = sim.getState().enemies.find((e) => e.isBoss);
    expect(boss).toBeDefined();
    expect(boss!.maxHp).toBeGreaterThanOrEqual(20);
    boss!.hp = 0;
    boss!.state = 'dead';
    const bossEvents = sim.step(1 / 60, EMPTY_INPUT);
    expect(bossEvents.some((e) => e.type === 'BOSS_SLAIN')).toBe(true);
    expect(sim.getState().exitDoor.unlocked).toBe(true);

    // Floor 4: Braziers -> spawns 3 unlit braziers; igniting all 3 unseals the gate
    sim.descendNextFloor();
    expect(sim.getState().objectiveType).toBe('braziers');
    expect(sim.getState().braziers.length).toBe(3);
    for (const b of sim.getState().braziers) {
      sim.getState().player.x = b.x;
      sim.getState().player.y = b.y;
      sim.step(1 / 60, { ...EMPTY_INPUT, interactPressed: true });
    }
    expect(sim.getState().braziers.every((b) => b.lit)).toBe(true);
    expect(sim.getState().exitDoor.unlocked).toBe(true);

    // Floor 5: Cursed Relic -> grabbing the idol awakens the horde, spawns pursuers, and unseals the gate!
    sim.descendNextFloor();
    expect(sim.getState().objectiveType).toBe('cursed_relic');
    const relic = sim.getState().cursedRelic;
    expect(relic).not.toBeNull();
    const enemiesBefore = sim.getState().enemies.length;
    sim.getState().player.x = relic!.x;
    sim.getState().player.y = relic!.y;
    const relicEvents = sim.step(1 / 60, EMPTY_INPUT);
    expect(relicEvents.some((e) => e.type === 'RELIC_TAKEN')).toBe(true);
    expect(sim.getState().hordeAwakened).toBe(true);
    expect(sim.getState().exitDoor.unlocked).toBe(true);
    expect(sim.getState().enemies.length).toBeGreaterThanOrEqual(enemiesBefore);
  });
});
