import { describe, expect, it } from 'vitest';
import { EYE, EyeMotion } from '@riftwarden/game/player/eyeMotion';

/** Run `frames` steps at 60 Hz, returning the offsets. */
function run(e: EyeMotion, frames: number, slideDip = 0): number[] {
  const out: number[] = [];
  for (let i = 0; i < frames; i++) out.push(e.step(1 / 60, slideDip));
  return out;
}

/** Largest per-frame change and largest second difference (jerk proxy) of a trace that starts at rest at `x0`. */
function roughness(xs: number[], x0 = 0): { step: number; jerk: number } {
  const t = [x0, x0, ...xs];
  let step = 0, jerk = 0;
  for (let i = 2; i < t.length; i++) {
    step = Math.max(step, Math.abs(t[i] - t[i - 1]));
    jerk = Math.max(jerk, Math.abs(t[i] - 2 * t[i - 1] + t[i - 2]));
  }
  return { step, jerk };
}

describe('eye motion', () => {
  it('a landing peaks at the old instant dip without snapping, then settles', () => {
    for (const speed of [8, 12, 18, 40]) {
      const e = new EyeMotion();
      e.land(speed);
      const xs = run(e, 90);
      const want = Math.min(EYE.landMaxDip, speed * EYE.landPerSpeed);
      expect(-Math.min(...xs)).toBeGreaterThan(want * 0.93);
      expect(-Math.min(...xs)).toBeLessThan(want * 1.07);
      // The old dip moved the full depth in one frame. The cushion carries on the body's motion: never faster than the
      // fall itself, and spread over several frames.
      expect(roughness(xs).step).toBeLessThan(speed / 60);
      expect(roughness(xs).step).toBeLessThan(want * 0.6);
      expect(Math.abs(xs[xs.length - 1])).toBeLessThan(0.01);
    }
  });

  it('a ground pound dips deeper, capped', () => {
    const e = new EyeMotion();
    e.pound(400);
    const xs = run(e, 90);
    expect(-Math.min(...xs)).toBeLessThan(EYE.poundMaxDip * 1.07);
    expect(-Math.min(...xs)).toBeGreaterThan(EYE.poundMaxDip * 0.93);
    // Stacked kicks never exceed the deepest single dip.
    const s = new EyeMotion();
    s.land(30);
    s.pound(400);
    expect(-Math.min(...run(s, 90))).toBeLessThan(EYE.poundMaxDip * 1.07);
  });

  it('the slide dip eases in quickly and out slowly with bounded jerk', () => {
    const e = new EyeMotion();
    const enter = run(e, 30, 0.58);
    expect(e.slide).toBeGreaterThan(0.55);
    // At least 60% of the depth inside 0.1 s keeps the slide snappy.
    expect(-enter[5]).toBeGreaterThan(0.58 * 0.6);
    // Old first-order lag at 30/s: 0.23 m in frame one. Bound the spring well below that.
    expect(roughness(enter).jerk).toBeLessThan(0.08);
    const leave = run(e, 120, 0);
    expect(roughness(leave, enter[enter.length - 1]).jerk).toBeLessThan(0.02);
    expect(e.slide).toBeLessThan(0.01);
  });

  it('is stable for long or odd steps', () => {
    const e = new EyeMotion();
    e.land(20);
    expect(Number.isFinite(e.step(5, 0.5))).toBe(true);
    expect(Number.isFinite(e.step(Number.NaN, 0))).toBe(true);
    e.pound(Number.NaN);
    e.reset();
    expect(e.step(1 / 60, 0)).toBe(0);
  });
});
