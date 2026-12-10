import type { InputState } from '../game/types';

export interface InputCallbacks {
  onAnyInteraction: () => void;
  onPauseToggle: () => void;
  onRestartPressed: () => void;
  onMuteToggle: () => void;
  onToggleGodMode: () => void;
  onNextFloor: () => void;
}

/**
 * Clean DOM Keyboard (WASD) + Mouse input adapter.
 * Translates browser events into pure frame InputState snapshots.
 */
export class InputManager {
  private readonly keys = new Set<string>();
  private readonly targetElement: HTMLElement;
  private readonly callbacks: InputCallbacks;

  mouseScreenX = 0;
  mouseScreenY = 0;

  private pendingAttack = false;
  private attackHeld = false;
  private pendingDodge = false;
  private pendingThrowTorch = false;
  private pendingFlareBomb = false;
  private pendingInteract = false;

  constructor(targetElement: HTMLElement, callbacks: InputCallbacks) {
    this.targetElement = targetElement;
    this.callbacks = callbacks;

    const rect = targetElement.getBoundingClientRect();
    this.mouseScreenX = rect.width * 0.5 + 80;
    this.mouseScreenY = rect.height * 0.5;

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('blur', this.onBlur);
    targetElement.addEventListener('mousemove', this.onMouseMove);
    targetElement.addEventListener('mousedown', this.onMouseDown);
    targetElement.addEventListener('contextmenu', this.onContextMenu);
  }

  private virtualMoveX = 0;
  private virtualMoveY = 0;
  private virtualAttackHeld = false;

  setVirtualMovement(x: number, y: number): void {
    this.virtualMoveX = Math.max(-1, Math.min(1, x));
    this.virtualMoveY = Math.max(-1, Math.min(1, y));
  }

  setVirtualAttack(held: boolean): void {
    if (held && !this.virtualAttackHeld) this.pendingAttack = true;
    this.virtualAttackHeld = held;
  }

  triggerVirtualAction(action: 'dodge' | 'torch' | 'flare' | 'interact'): void {
    if (action === 'dodge') this.pendingDodge = true;
    else if (action === 'torch') this.pendingThrowTorch = true;
    else if (action === 'flare') {
      this.pendingFlareBomb = true;
      this.pendingInteract = true;
    } else if (action === 'interact') this.pendingInteract = true;
  }

  sample(aimWorldX: number, aimWorldY: number): InputState {
    let moveX = this.virtualMoveX;
    let moveY = this.virtualMoveY;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveX += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveY -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveY += 1;

    const snapshot: InputState = {
      moveX: Math.max(-1, Math.min(1, moveX)),
      moveY: Math.max(-1, Math.min(1, moveY)),
      aimWorldX,
      aimWorldY,
      attackPressed: this.pendingAttack,
      attackHeld: this.attackHeld || this.virtualAttackHeld,
      dodgePressed: this.pendingDodge,
      throwTorchPressed: this.pendingThrowTorch,
      flareBombPressed: this.pendingFlareBomb,
      interactPressed: this.pendingInteract,
    };

    this.pendingAttack = false;
    this.pendingDodge = false;
    this.pendingThrowTorch = false;
    this.pendingFlareBomb = false;
    this.pendingInteract = false;

    return snapshot;
  }

  destroy(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('blur', this.onBlur);
    this.targetElement.removeEventListener('mousemove', this.onMouseMove);
    this.targetElement.removeEventListener('mousedown', this.onMouseDown);
    this.targetElement.removeEventListener('contextmenu', this.onContextMenu);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    this.callbacks.onAnyInteraction();
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }

    if (!e.repeat) {
      if (e.code === 'Space') {
        this.pendingDodge = true;
      } else if (e.code === 'KeyQ') {
        this.pendingThrowTorch = true;
      } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyF' || e.code === 'KeyE') {
        this.pendingFlareBomb = true;
        if (e.code === 'KeyE') this.pendingInteract = true;
      } else if (e.code === 'Escape' || e.code === 'KeyP') {
        this.callbacks.onPauseToggle();
      } else if (e.code === 'KeyG') {
        this.callbacks.onToggleGodMode();
      } else if (e.code === 'KeyL') {
        this.callbacks.onNextFloor();
      } else if (e.code === 'KeyR') {
        this.callbacks.onRestartPressed();
      } else if (e.code === 'KeyM') {
        this.callbacks.onMuteToggle();
      }
    }

    this.keys.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onBlur = (): void => {
    this.keys.clear();
    this.attackHeld = false;
  };

  private onMouseMove = (e: MouseEvent): void => {
    const rect = this.targetElement.getBoundingClientRect();
    this.mouseScreenX = e.clientX - rect.left;
    this.mouseScreenY = e.clientY - rect.top;
  };

  private onMouseDown = (e: MouseEvent): void => {
    this.callbacks.onAnyInteraction();
    const rect = this.targetElement.getBoundingClientRect();
    this.mouseScreenX = e.clientX - rect.left;
    this.mouseScreenY = e.clientY - rect.top;

    if (e.button === 0) {
      this.pendingAttack = true;
      this.attackHeld = true;
    } else if (e.button === 2) {
      this.pendingThrowTorch = true;
    } else if (e.button === 1) {
      e.preventDefault();
      this.pendingFlareBomb = true;
    }
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.attackHeld = false;
    }
  };

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };
}
