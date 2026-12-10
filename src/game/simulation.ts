import { generateRandomCryptLevel } from './levelGenerator';
import { getLevelById } from './levels';
import { createInitialWorldState } from './state';
import { updateCombatSystem } from './systems/combatSystem';
import { updateEnemyAISystem } from './systems/enemyAISystem';
import { updateMovementSystem } from './systems/movementSystem';
import { resetObjectiveTimers, updateObjectiveSystem } from './systems/objectiveSystem';
import { updateTorchSystem } from './systems/torchSystem';
import type { BoonId, GameEvent, GamePhase, InputState, LevelDefinition, WorldState } from './types';

export const EMPTY_INPUT: InputState = {
  moveX: 0,
  moveY: 0,
  aimWorldX: 0,
  aimWorldY: 0,
  attackPressed: false,
  attackHeld: false,
  dodgePressed: false,
  throwTorchPressed: false,
  flareBombPressed: false,
  interactPressed: false,
};

/**
 * Pure, headless, deterministic game simulation.
 * Has ZERO dependencies on PixiJS, DOM, Canvas, or Web Audio.
 */
export class GameSimulation {
  private state: WorldState;
  private level: LevelDefinition;
  private readonly proceduralMode: boolean;
  private godMode = false;
  private activeBoons: BoonId[] = [];

  constructor(level?: LevelDefinition, initialPhase: GamePhase = 'title') {
    this.proceduralMode = !level;
    this.level = level ?? generateRandomCryptLevel(undefined, 1);
    resetObjectiveTimers();
    this.state = createInitialWorldState(this.level, initialPhase, undefined, this.godMode);
  }

  getState(): Readonly<WorldState> {
    return this.state;
  }

  toggleGodMode(): boolean {
    this.godMode = !this.godMode;
    this.state.godMode = this.godMode;
    if (this.godMode) {
      this.state.player.hp = this.state.player.maxHp;
      this.state.player.hurtFlashTimer = 0;
    }
    this.state.statusWhisper = this.godMode ? 'GOD MODE ON — IMMUNE TO DAMAGE' : 'GOD MODE OFF';
    this.state.statusWhisperTimer = 2.8;
    return this.godMode;
  }

  startGame(): void {
    if (this.state.phase === 'title') {
      this.state.phase = 'playing';
      this.state.statusWhisper = 'SPACE: DODGE · HOLD LMB: CHARGE · RMB: TORCH';
      this.state.statusWhisperTimer = 4.5;
    } else if (this.state.phase === 'paused') {
      this.state.phase = 'playing';
    }
  }

  togglePause(): void {
    if (this.state.phase === 'playing') {
      this.state.phase = 'paused';
    } else if (this.state.phase === 'paused') {
      this.state.phase = 'playing';
    }
  }

  descendNextFloor(chosenBoon?: BoonId): void {
    if (chosenBoon) {
      this.activeBoons = [...this.activeBoons, chosenBoon];
    }
    const nextFloor = this.state.floor + 1;
    const baseHp = chosenBoon === 'sanguine_chalice' ? 99 : Math.max(1, this.state.player.hp);
    const carryOver = {
      hp: baseHp,
      stats: { ...this.state.stats },
      activeBoons: [...this.activeBoons],
    };
    this.level = generateRandomCryptLevel(undefined, nextFloor);
    resetObjectiveTimers();
    this.state = createInitialWorldState(this.level, 'playing', carryOver, this.godMode);
    this.state.statusWhisper = `FLOOR ${nextFloor}: ${this.level.subtitle}`;
    this.state.statusWhisperTimer = 4.5;
  }

  restart(levelId?: string): void {
    this.activeBoons = [];
    if (levelId) {
      this.level = getLevelById(levelId);
    } else if (this.proceduralMode) {
      this.level = generateRandomCryptLevel(undefined, 1);
    }
    resetObjectiveTimers();
    this.state = createInitialWorldState(this.level, 'playing', undefined, this.godMode);
    this.state.statusWhisper = 'FLOOR I — THE CRYPT SHIFTS ANEW';
    this.state.statusWhisperTimer = 3.8;
  }

  /**
   * Advances simulation by a fixed timestep `dt` (seconds) and returns emitted domain events.
   */
  step(dt: number, input: InputState): GameEvent[] {
    const events: GameEvent[] = [];

    if (this.state.phase !== 'playing') {
      // Keep subtle ambient animation clock ticking on title/end screens
      this.state.time += dt;
      return events;
    }

    this.state.time += dt;
    this.state.stats.elapsedSeconds += dt;

    // Decay sound ripples even during hitstop
    for (let i = this.state.soundRipples.length - 1; i >= 0; i--) {
      const ripple = this.state.soundRipples[i];
      ripple.age += dt;
      if (ripple.age >= ripple.maxAge) {
        this.state.soundRipples.splice(i, 1);
      }
    }

    // Brief hitstop freeze-frame on heavy shovel impacts / brutal hits
    if (this.state.hitstopTimer > 0) {
      this.state.hitstopTimer = Math.max(0, this.state.hitstopTimer - dt);
      return events;
    }

    updateMovementSystem(this.state, input, dt, events);
    updateTorchSystem(this.state, input, dt, events);
    updateCombatSystem(this.state, input, dt, events);
    updateEnemyAISystem(this.state, dt, events);

    if (this.state.phase === 'playing') {
      updateObjectiveSystem(this.state, input, dt, events);
    }

    return events;
  }
}
