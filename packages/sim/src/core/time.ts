// One tick rate everywhere (solo, server, client prediction): docs/systems/simulation.md, "Fixed timestep".
export const SIM_HZ = 60;
export const SIM_DT = 1 / SIM_HZ;
/** Longest wall-clock gap a frame may feed the accumulator (a tab switch or hitch is not replayed). */
export const MAX_FRAME_DT = 0.25;
/** Most ticks one rendered frame may run before the remainder is dropped (spiral-of-death guard). */
export const MAX_STEPS_PER_FRAME = 4;
/** Rounding slack: frame times summed in floating point land a hair under whole ticks (0.5 + 0.5 < 1 tick). */
const EPS = 1e-9;

export interface StepPlan {
  /** Ticks to run this frame. */
  steps: number;
  /** Interpolation factor between the previous and current tick state, in [0, 1). */
  alpha: number;
  /** Seconds dropped because the frame needed more than MAX_STEPS_PER_FRAME ticks. */
  dropped: number;
}

/**
 * Fixed-step accumulator. Pure and allocation-free: `advance` mutates and returns the same plan object.
 * Ticks are counted by `ticksRun`, never derived from wall time, so a paused or dropped interval never shifts sim
 * time.
 */
export class FixedStepClock {
  private acc = 0;
  ticksRun = 0;
  private readonly plan: StepPlan = { steps: 0, alpha: 0, dropped: 0 };

  advance(frameDt: number): StepPlan {
    const dt = frameDt > 0 && Number.isFinite(frameDt) ? Math.min(frameDt, MAX_FRAME_DT) : 0;
    this.acc += dt;
    let steps = 0;
    while (this.acc >= SIM_DT - EPS && steps < MAX_STEPS_PER_FRAME) {
      this.acc = Math.max(0, this.acc - SIM_DT);
      steps++;
    }
    let dropped = 0;
    if (this.acc >= SIM_DT - EPS) {
      const whole = Math.floor((this.acc + EPS) / SIM_DT);
      dropped = whole * SIM_DT;
      this.acc = Math.max(0, this.acc - dropped);
    }
    this.ticksRun += steps;
    this.plan.steps = steps;
    this.plan.alpha = this.acc / SIM_DT;
    this.plan.dropped = dropped;
    return this.plan;
  }

  /** Forget accumulated time (resume after pause or device recovery): the next frame starts a fresh tick. */
  reset(): void {
    this.acc = 0;
  }
}
