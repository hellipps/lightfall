import { clamp } from '../engine/math';
import type { EnemyArchetypeId, GameEvent, WorldState } from '../game/types';

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private droneGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private heartbeatTimer = 0;

  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.74;
      this.masterGain.connect(this.ctx.destination);
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
      this.startAmbientDrone();
    } catch {
      this.ctx = null;
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.74, this.ctx.currentTime, 0.04);
    }
    return this.muted;
  }

  update(state: Readonly<WorldState>, dt: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;

    if (this.droneGain) {
      const targetDrone = state.phase === 'playing' ? 0.05 + state.dreadLevel * 0.065 : 0.025;
      this.droneGain.gain.setTargetAtTime(targetDrone, this.ctx.currentTime, 0.25);
    }

    if (state.phase === 'playing' && state.dreadLevel > 0.18) {
      this.heartbeatTimer -= dt;
      if (this.heartbeatTimer <= 0) {
        this.heartbeatTimer = Math.max(0.38, 1.02 - state.dreadLevel * 0.56);
        this.playHeartbeat(0.14 + state.dreadLevel * 0.3);
      }
    }
  }

  consumeEvents(events: readonly GameEvent[], state: Readonly<WorldState>): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const px = state.player.x;
    const py = state.player.y;

    for (const ev of events) {
      switch (ev.type) {
        case 'FOOTSTEP':
          this.playFootstep();
          break;
        case 'TORCH_THROWN':
          this.playTorchThrow();
          break;
        case 'TORCH_BOUNCED':
        case 'TORCH_LANDED':
          this.playWoodClatter(this.spatialPan(ev.x, px), this.spatialGain(ev.x, ev.y, px, py));
          break;
        case 'TORCH_EXTINGUISHED':
          this.playHiss(0.14, this.spatialPan(ev.x, px), this.spatialGain(ev.x, ev.y, px, py));
          break;
        case 'FLARE_LAUNCHED':
          this.playFlareLaunch();
          break;
        case 'FLARE_BURST':
          this.playFlareBurst();
          break;
        case 'FLARE_EXTINGUISHED':
          this.playHiss(0.24, this.spatialPan(ev.x, px), this.spatialGain(ev.x, ev.y, px, py));
          break;
        case 'MELEE_WINDUP':
          this.playShovelScrape();
          break;
        case 'MELEE_SWING':
          this.playShovelSwing();
          break;
        case 'MELEE_WALL_CLANG':
          this.playMetalClang(0.32, this.spatialPan(ev.x, px));
          break;
        case 'ENEMY_HIT':
          if (ev.blindGlance) {
            this.playBlindGlanceHit();
          } else {
            this.playHeavyImpact(ev.killed ? 0.58 : 0.45, ev.counterHit);
          }
          break;
        case 'ENEMY_ATTACK_WINDUP':
          this.playEnemyThreat(
            ev.archetype,
            this.spatialPan(ev.x, px),
            this.spatialGain(ev.x, ev.y, px, py),
          );
          break;
        case 'ENEMY_SOUND':
          this.playEnemyAmbient(
            ev.archetype,
            this.spatialPan(ev.x, px),
            this.spatialGain(ev.x, ev.y, px, py),
          );
          break;
        case 'ENEMY_LIGHT_RECOIL':
          this.playHiss(0.26, this.spatialPan(ev.x, px), this.spatialGain(ev.x, ev.y, px, py));
          break;
        case 'PLAYER_HIT':
          this.playHeavyImpact(0.65, false);
          break;
        case 'PLAYER_DIED':
          this.playDeathToll();
          break;
        case 'KEY_COLLECTED':
          this.playKeyChime();
          break;
        case 'DOOR_LOCKED_RATTLE':
          this.playMetalClang(0.18, this.spatialPan(ev.x, px));
          break;
        case 'DOOR_UNLOCKED':
          this.playGateUnlock();
          break;
        case 'FLOOR_CLEARED':
          this.playEscapeChord();
          break;
        default:
          break;
      }
    }
  }

  private spatialPan(x: number, playerX: number): number {
    return clamp((x - playerX) / 240, -0.85, 0.85);
  }

  private spatialGain(x: number, y: number, playerX: number, playerY: number): number {
    return clamp(1 - Math.hypot(x - playerX, y - playerY) / 420, 0.08, 1);
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const len = ctx.sampleRate * 1.5;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  private connectOut(node: AudioNode, pan = 0): void {
    if (!this.ctx || !this.masterGain) return;
    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = clamp(pan, -1, 1);
      node.connect(panner);
      panner.connect(this.masterGain);
    } else {
      node.connect(this.masterGain);
    }
  }

  private startAmbientDrone(): void {
    if (!this.ctx || !this.masterGain) return;
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    this.droneGain = this.ctx.createGain();
    osc1.type = 'sawtooth';
    osc1.frequency.value = 36;
    osc2.type = 'triangle';
    osc2.frequency.value = 54.4;
    filter.type = 'lowpass';
    filter.frequency.value = 98;
    this.droneGain.gain.value = 0.035;
    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(this.droneGain);
    this.droneGain.connect(this.masterGain);
    osc1.start();
    osc2.start();
  }

  private playHeartbeat(volume: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const beat = (offset: number, freq: number, gainAmt: number) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + offset);
      osc.frequency.exponentialRampToValueAtTime(26, now + offset + 0.14);
      g.gain.setValueAtTime(0.001, now + offset);
      g.gain.linearRampToValueAtTime(gainAmt, now + offset + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.18);
      osc.connect(g);
      this.connectOut(g, 0);
      osc.start(now + offset);
      osc.stop(now + offset + 0.2);
    };
    beat(0, 62, volume);
    beat(0.18, 49, volume * 0.7);
  }

  private playFootstep(): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 220 + Math.random() * 90;
    filter.Q.value = 1.4;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    src.connect(filter);
    filter.connect(g);
    this.connectOut(g, (Math.random() - 0.5) * 0.15);
    src.start(now, Math.random() * 0.4, 0.1);
  }

  private playTorchThrow(): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(950, now);
    filter.frequency.exponentialRampToValueAtTime(260, now + 0.22);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    src.connect(filter);
    filter.connect(g);
    this.connectOut(g, 0);
    src.start(now, 0, 0.28);
  }

  private playFlareLaunch(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(1180, now + 0.26);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.18, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(g);
    this.connectOut(g, 0);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  private playFlareBurst(): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(170, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.22);
    g.gain.setValueAtTime(0.36, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.connect(g);
    this.connectOut(g, 0);
    osc.start(now);
    osc.stop(now + 0.28);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(2200, now);
    filt.frequency.exponentialRampToValueAtTime(800, now + 0.7);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.28, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.75);
    src.connect(filt);
    filt.connect(ng);
    this.connectOut(ng, 0);
    src.start(now, 0.1, 0.8);
  }

  private playWoodClatter(pan: number, distGain: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(260 + Math.random() * 90, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.07);
    g.gain.setValueAtTime(0.2 * distGain, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(g);
    this.connectOut(g, pan);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  private playHiss(vol: number, pan: number, distGain: number): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 1800;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol * distGain, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    src.connect(filter);
    filter.connect(g);
    this.connectOut(g, pan);
    src.start(now, 0.2, 0.3);
  }

  private playShovelScrape(): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.Q.value = 6;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.06, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    src.connect(filter);
    filter.connect(g);
    this.connectOut(g, 0);
    src.start(now, 0.1, 0.15);
  }

  private playShovelSwing(): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(680, now);
    filter.frequency.exponentialRampToValueAtTime(150, now + 0.18);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    src.connect(filter);
    filter.connect(g);
    this.connectOut(g, 0);
    src.start(now, 0.3, 0.22);
  }

  /** Distinct hollow, weak, glancing scrape when swinging blind at an unlit enemy */
  private playBlindGlanceHit(): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(185, now + 0.085);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    osc.connect(g);
    this.connectOut(g, 0);
    osc.start(now);
    osc.stop(now + 0.11);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = 1650;
    filt.Q.value = 3.2;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.14, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    src.connect(filt);
    filt.connect(ng);
    this.connectOut(ng, 0);
    src.start(now, 0.4, 0.1);
  }

  private playMetalClang(vol: number, pan: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (const freq of [640, 1185, 1920]) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.94, now + 0.24);
      g.gain.setValueAtTime(vol * 0.25, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.connect(g);
      this.connectOut(g, pan);
      osc.start(now);
      osc.stop(now + 0.28);
    }
  }

  private playHeavyImpact(vol: number, counterHit: boolean): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(counterHit ? 155 : 118, now);
    osc.frequency.exponentialRampToValueAtTime(30, now + 0.18);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(g);
    this.connectOut(g, 0);
    osc.start(now);
    osc.stop(now + 0.22);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = counterHit ? 1200 : 720;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(vol * 0.72, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    src.connect(filter);
    filter.connect(ng);
    this.connectOut(ng, 0);
    src.start(now, 0.5, 0.15);
  }

  private playEnemyAmbient(archetype: EnemyArchetypeId, pan: number, distGain: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    if (archetype === 'grave_zombie') {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(64, now);
      osc.frequency.linearRampToValueAtTime(46, now + 0.45);
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = 165;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.18 * distGain, now + 0.12);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
      osc.connect(filt);
      filt.connect(g);
      this.connectOut(g, pan);
      osc.start(now);
      osc.stop(now + 0.52);
    } else if (archetype === 'feral_ghoul') {
      // Wet feral rasping snarl
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(215, now);
      osc.frequency.exponentialRampToValueAtTime(115, now + 0.22);
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.value = 620;
      g.gain.setValueAtTime(0.14 * distGain, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.connect(filt);
      filt.connect(g);
      this.connectOut(g, pan);
      osc.start(now);
      osc.stop(now + 0.26);
    } else {
      // Dry rattling skeleton bones
      for (let k = 0; k < 3; k++) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(760 + k * 190, now + k * 0.055);
        osc.frequency.exponentialRampToValueAtTime(320, now + k * 0.055 + 0.04);
        g.gain.setValueAtTime(0.1 * distGain, now + k * 0.055);
        g.gain.exponentialRampToValueAtTime(0.001, now + k * 0.055 + 0.045);
        osc.connect(g);
        this.connectOut(g, pan);
        osc.start(now + k * 0.055);
        osc.stop(now + k * 0.055 + 0.05);
      }
    }
  }

  private playEnemyThreat(archetype: EnemyArchetypeId, pan: number, distGain: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    const startFreq =
      archetype === 'feral_ghoul' ? 420 : archetype === 'charred_skeleton' ? 290 : 112;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(startFreq * 0.48, now + 0.28);
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = startFreq * 1.4;
    g.gain.setValueAtTime(0.26 * distGain, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(filt);
    filt.connect(g);
    this.connectOut(g, pan);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  private playDeathToll(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (const freq of [110, 103.8]) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 1.3);
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 320;
      g.gain.setValueAtTime(0.22, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.4);
      osc.connect(f);
      f.connect(g);
      this.connectOut(g, 0);
      osc.start(now);
      osc.stop(now + 1.45);
    }
  }

  private playKeyChime(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    [880, 1318, 1760].forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      g.gain.setValueAtTime(0.001, now + i * 0.06);
      g.gain.linearRampToValueAtTime(0.18, now + i * 0.06 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.06 + 0.45);
      osc.connect(g);
      this.connectOut(g, 0);
      osc.start(now + i * 0.06);
      osc.stop(now + i * 0.06 + 0.5);
    });
  }

  private playGateUnlock(): void {
    this.playMetalClang(0.38, 0);
  }

  private playEscapeChord(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    [220, 277.2, 329.6, 440].forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      g.gain.setValueAtTime(0.001, now + i * 0.07);
      g.gain.linearRampToValueAtTime(0.14, now + i * 0.07 + 0.15);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.8);
      osc.connect(g);
      this.connectOut(g, 0);
      osc.start(now + i * 0.07);
      osc.stop(now + 1.85);
    });
  }
}
