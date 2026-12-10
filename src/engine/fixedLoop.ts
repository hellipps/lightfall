export interface FixedLoopCallbacks {
  step: (dt: number) => void;
  render: (alpha: number) => void;
}

/**
 * Fixed-timestep game loop (default 60Hz simulation) with accumulator clamping.
 * Keeps game logic completely frame-rate independent.
 */
export class FixedTimestepLoop {
  private readonly fixedDt: number;
  private readonly maxFrameTime: number;
  private readonly callbacks: FixedLoopCallbacks;
  private accumulator = 0;
  private lastTimestamp = 0;
  private rafId: number | null = null;
  private running = false;

  constructor(callbacks: FixedLoopCallbacks, fixedHz = 60, maxFrameTime = 0.1) {
    this.callbacks = callbacks;
    this.fixedDt = 1 / fixedHz;
    this.maxFrameTime = maxFrameTime;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.accumulator = 0;
    this.lastTimestamp = performance.now();
    this.rafId = requestAnimationFrame(this.tick);
  }

  stop(): void {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private tick = (now: number): void => {
    if (!this.running) return;

    const rawDt = Math.max(0, (now - this.lastTimestamp) / 1000);
    this.lastTimestamp = now;
    this.accumulator += Math.min(rawDt, this.maxFrameTime);

    let subSteps = 0;
    while (this.accumulator >= this.fixedDt && subSteps < 5) {
      this.callbacks.step(this.fixedDt);
      this.accumulator -= this.fixedDt;
      subSteps++;
    }

    const alpha = this.accumulator / this.fixedDt;
    this.callbacks.render(alpha);

    this.rafId = requestAnimationFrame(this.tick);
  };
}
