import type { WorldState } from '../game/types';

export interface HudActions {
  onStart: () => void;
  onResume: () => void;
  onRestart: () => void;
  onToggleMute: () => void;
  onToggleGodMode: () => void;
  onNextFloor: () => void;
}

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export class HudController {
  private readonly hudBar: HTMLElement;
  private readonly hpSlots: HTMLElement[];
  private readonly torchSlots: HTMLElement[];
  private readonly rechargeFill: HTMLElement;
  private readonly flareSlot: HTMLElement | null;
  private readonly flareFill: HTMLElement | null;
  private readonly keyIndicator: HTMLElement;
  private readonly whisperEl: HTMLElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly godModeBtn: HTMLButtonElement | null;
  private readonly skipFloorBtn: HTMLButtonElement | null;

  private readonly titleOverlay: HTMLElement;
  private readonly pauseOverlay: HTMLElement;
  private readonly deathOverlay: HTMLElement;
  private readonly escapeOverlay: HTMLElement;
  private readonly escapeStatsEl: HTMLElement;

  private lastPhase = '';

  constructor(actions: HudActions) {
    this.hudBar = document.getElementById('hud-layer')!;
    this.hpSlots = Array.from(document.querySelectorAll('#hp-pips .hp-pip'));
    this.torchSlots = Array.from(document.querySelectorAll('#torch-pips .torch-pip'));
    this.rechargeFill = document.getElementById('torch-recharge-fill')!;
    this.flareSlot = document.getElementById('flare-slot');
    this.flareFill = document.getElementById('flare-cd-fill');
    this.keyIndicator = document.getElementById('key-badge')!;
    this.whisperEl = document.getElementById('status-whisper')!;
    this.muteBtn = document.getElementById('btn-mute') as HTMLButtonElement;
    this.godModeBtn = document.getElementById('btn-god-mode') as HTMLButtonElement | null;
    this.skipFloorBtn = document.getElementById('btn-skip-floor') as HTMLButtonElement | null;

    this.titleOverlay = document.getElementById('overlay-title')!;
    this.pauseOverlay = document.getElementById('overlay-pause')!;
    this.deathOverlay = document.getElementById('overlay-death')!;
    this.escapeOverlay = document.getElementById('overlay-escape')!;
    this.escapeStatsEl = document.getElementById('escape-stats')!;

    document.getElementById('btn-start')!.addEventListener('click', actions.onStart);
    document.getElementById('btn-resume')!.addEventListener('click', actions.onResume);
    document.getElementById('btn-pause-restart')!.addEventListener('click', actions.onRestart);
    document.getElementById('btn-retry')!.addEventListener('click', actions.onRestart);
    document.getElementById('btn-play-again')!.addEventListener('click', actions.onRestart);
    this.muteBtn.addEventListener('click', actions.onToggleMute);
    this.godModeBtn?.addEventListener('click', actions.onToggleGodMode);
    this.skipFloorBtn?.addEventListener('click', actions.onNextFloor);
  }

  setMuted(muted: boolean): void {
    this.muteBtn.textContent = muted ? 'AUDIO OFF [M]' : 'AUDIO ON [M]';
    this.muteBtn.classList.toggle('is-muted', muted);
  }

  update(state: Readonly<WorldState>): void {
    const playing = state.phase === 'playing';
    this.hudBar.classList.toggle('is-visible', playing || state.phase === 'paused');

    for (let i = 0; i < this.hpSlots.length; i++) {
      const alive = i < state.player.hp;
      this.hpSlots[i].classList.toggle('is-lit', alive);
      this.hpSlots[i].classList.toggle('is-critical', alive && state.player.hp === 1 && !state.godMode);
      this.hpSlots[i].classList.toggle('is-god', alive && state.godMode);
    }

    if (this.godModeBtn) {
      this.godModeBtn.classList.toggle('is-god-active', state.godMode);
      this.godModeBtn.textContent = state.godMode ? 'GOD MODE: ON [G]' : 'GOD MODE [G]';
    }

    for (let i = 0; i < this.torchSlots.length; i++) {
      this.torchSlots[i].classList.toggle('is-lit', i < state.player.torchCount);
    }

    const rechargePct =
      state.player.torchCount >= state.player.maxTorches
        ? 100
        : (state.player.torchRechargeTimer / state.player.torchRechargeDuration) * 100;
    this.rechargeFill.style.width = `${Math.round(rechargePct)}%`;

    if (this.flareSlot && this.flareFill) {
      const ready = state.player.flareCooldownTimer <= 0;
      this.flareSlot.classList.toggle('is-ready', ready);
      const flarePct = ready
        ? 100
        : (1 - state.player.flareCooldownTimer / state.player.flareCooldownDuration) * 100;
      this.flareFill.style.width = `${Math.round(flarePct)}%`;
    }

    this.keyIndicator.classList.toggle('has-key', state.player.hasKey);
    this.keyIndicator.textContent = state.player.hasKey ? 'RUSTED KEY' : 'NO KEY';

    if (state.statusWhisper) {
      this.whisperEl.textContent = state.statusWhisper;
      this.whisperEl.classList.add('is-visible');
    } else {
      this.whisperEl.classList.remove('is-visible');
    }

    if (state.phase !== this.lastPhase) {
      this.lastPhase = state.phase;
      this.titleOverlay.classList.toggle('is-visible', state.phase === 'title');
      this.pauseOverlay.classList.toggle('is-visible', state.phase === 'paused');
      this.deathOverlay.classList.toggle('is-visible', state.phase === 'dead');
      this.escapeOverlay.classList.toggle('is-visible', state.phase === 'floor_clear');

      if (state.phase === 'floor_clear') {
        const s = state.stats;
        this.escapeStatsEl.innerHTML = `
          <div class="stat-row"><span>FLOOR CLEARED</span><strong>FLOOR ${state.floor}</strong></div>
          <div class="stat-row"><span>TIME IN THE DARK</span><strong>${formatTime(s.elapsedSeconds)}</strong></div>
          <div class="stat-row"><span>TORCHES THROWN</span><strong>${s.torchesThrown}</strong></div>
          <div class="stat-row"><span>LIGHT BOMBS USED</span><strong>${s.flaresLaunched}</strong></div>
          <div class="stat-row"><span>HORRORS FELLED</span><strong>${s.enemiesKilled}</strong></div>
          <div class="stat-row"><span>WOUNDS SUFFERED</span><strong>${s.damageTaken}</strong></div>
        `;
      }
    }
  }
}
