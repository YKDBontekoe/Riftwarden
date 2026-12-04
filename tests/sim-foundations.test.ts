// 2.0 sim foundations: stable handles (no aliasing), fixed-step clock, input buffering.
import { describe, expect, it } from 'vitest';
import { GEN_MAX, HandlePool, NO_HANDLE, handleGeneration, handleIndex, type Handle } from '@riftwarden/sim/ecs/handles';
import { FixedStepClock, MAX_STEPS_PER_FRAME, SIM_DT } from '@riftwarden/sim/core/time';
import { Button, InputBuffer, copyInputFrame, createInputFrame } from '@riftwarden/sim/input/InputBuffer';

describe('HandlePool', () => {
  it('never issues NO_HANDLE and rejects stale handles', () => {
    const p = new HandlePool({ capacity: 4, quarantineTicks: 0 });
    const a = p.alloc(0);
    expect(a).not.toBe(NO_HANDLE);
    expect(p.isAlive(a)).toBe(true);
    expect(p.free(a, 0)).toBe(true);
    expect(p.isAlive(a)).toBe(false);
    expect(p.free(a, 0)).toBe(false); // double free is a no-op
    const b = p.alloc(1);
    expect(handleIndex(b)).toBe(handleIndex(a)); // slot reused...
    expect(handleGeneration(b)).toBe(handleGeneration(a) + 1); // ...under a new generation
    expect(p.isAlive(a)).toBe(false);
    expect(p.isAlive(NO_HANDLE)).toBe(false);
  });

  it('quarantines freed slots for the configured ticks (FIFO)', () => {
    const p = new HandlePool({ capacity: 2, quarantineTicks: 60 });
    const a = p.alloc(0);
    const b = p.alloc(0);
    p.free(a, 10);
    p.free(b, 11);
    expect(p.alloc(69)).toBe(NO_HANDLE); // a still quarantined, no fresh slots
    const c = p.alloc(70);
    expect(handleIndex(c)).toBe(handleIndex(a));
    expect(p.alloc(70)).toBe(NO_HANDLE); // b frees at 71
    expect(handleIndex(p.alloc(71))).toBe(handleIndex(b));
  });

  it('retires a slot at GEN_MAX instead of wrapping', () => {
    const p = new HandlePool({ capacity: 1, quarantineTicks: 0 });
    let h: Handle = NO_HANDLE;
    for (let i = 0; i < GEN_MAX; i++) {
      h = p.alloc(i);
      expect(h).not.toBe(NO_HANDLE);
      p.free(h, i);
    }
    expect(handleGeneration(h)).toBe(GEN_MAX);
    expect(p.retired).toBe(1);
    expect(p.alloc(GEN_MAX + 1)).toBe(NO_HANDLE);
  });

  it('property: no handle ever equals a different live entity (random churn)', () => {
    let s = 12345;
    const rnd = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296);
    const p = new HandlePool({ capacity: 64, quarantineTicks: 3 });
    const issued = new Set<number>();
    const live: Handle[] = [];
    for (let tick = 0; tick < 20000; tick++) {
      if (live.length && rnd() < 0.5) {
        const i = Math.floor(rnd() * live.length);
        p.free(live[i], tick);
        live.splice(i, 1);
      } else {
        const h = p.alloc(tick);
        if (h !== NO_HANDLE) {
          expect(issued.has(h)).toBe(false); // a handle value is issued once for the pool's life
          issued.add(h);
          live.push(h);
        }
      }
      if (tick === 5000) p.reserve(256);
    }
    for (const h of live) expect(p.isAlive(h)).toBe(true);
    expect(p.count).toBe(live.length);
  });

  it('iterates live slots in ascending slot order', () => {
    const p = new HandlePool({ capacity: 8, quarantineTicks: 0 });
    const hs = [p.alloc(0), p.alloc(0), p.alloc(0), p.alloc(0)];
    p.free(hs[1], 0);
    const out = new Int32Array(8);
    const n = p.liveSlots(out);
    expect(Array.from(out.subarray(0, n))).toEqual([0, 2, 3]);
    expect(p.handleAt(2)).toBe(hs[2]);
  });
});

describe('FixedStepClock', () => {
  it('runs whole ticks and carries the remainder as alpha', () => {
    const c = new FixedStepClock();
    let plan = c.advance(SIM_DT * 2.5);
    expect(plan.steps).toBe(2);
    expect(plan.alpha).toBeCloseTo(0.5, 9);
    plan = c.advance(SIM_DT * 0.5);
    expect(plan.steps).toBe(1);
    expect(plan.alpha).toBeCloseTo(0, 9);
    expect(c.ticksRun).toBe(3);
  });

  it('caps steps per frame and drops the overflow (no spiral of death)', () => {
    const c = new FixedStepClock();
    const plan = c.advance(SIM_DT * 10);
    expect(plan.steps).toBe(MAX_STEPS_PER_FRAME);
    expect(plan.dropped).toBeGreaterThan(0);
    expect(plan.alpha).toBeLessThan(1);
    expect(c.advance(0).steps).toBe(0); // dropped time is not replayed later
  });

  it('is rate-independent: 144 Hz and 60 Hz frames yield the same ticks over a second', () => {
    const a = new FixedStepClock();
    const b = new FixedStepClock();
    for (let i = 0; i < 144; i++) a.advance(1 / 144);
    for (let i = 0; i < 60; i++) b.advance(1 / 60);
    expect(Math.abs(a.ticksRun - b.ticksRun)).toBeLessThanOrEqual(1);
  });

  it('ignores invalid frame times and resets cleanly', () => {
    const c = new FixedStepClock();
    expect(c.advance(Number.NaN).steps).toBe(0);
    expect(c.advance(-1).steps).toBe(0);
    c.advance(SIM_DT * 0.9);
    c.reset();
    expect(c.advance(SIM_DT * 0.2).steps).toBe(0);
  });
});

describe('InputBuffer', () => {
  it('keeps a tap shorter than a tick (edges counted once)', () => {
    const ib = new InputBuffer();
    const f = createInputFrame();
    ib.press(Button.Jump, 0.001);
    ib.release(Button.Jump);
    ib.consume(f, 1, 0, SIM_DT);
    expect(f.pressed[Button.Jump]).toBe(1);
    expect(f.released[Button.Jump]).toBe(1);
    expect(f.held & (1 << Button.Jump)).toBe(0);
    ib.consume(f, 2, SIM_DT, SIM_DT);
    expect(f.pressed[Button.Jump]).toBe(0); // never seen twice
  });

  it('keeps holds across ticks and ignores key repeat', () => {
    const ib = new InputBuffer();
    const f = createInputFrame();
    ib.press(Button.Fire, 0);
    ib.press(Button.Fire, 0.002);
    ib.consume(f, 1, 0, SIM_DT);
    expect(f.pressed[Button.Fire]).toBe(1);
    ib.consume(f, 2, SIM_DT, SIM_DT);
    expect(f.held & (1 << Button.Fire)).not.toBe(0);
    expect(f.pressed[Button.Fire]).toBe(0);
  });

  it('accounts look deltas exactly once and exposes the pending part for rendering', () => {
    const ib = new InputBuffer();
    const f = createInputFrame();
    ib.look(0.1, -0.02);
    ib.look(0.05, 0);
    expect(ib.pendingLookYaw()).toBeCloseTo(0.15, 12);
    ib.consume(f, 1, 0, SIM_DT);
    expect(f.lookYaw).toBeCloseTo(0.15, 12);
    expect(f.lookPitch).toBeCloseTo(-0.02, 12);
    expect(ib.pendingLookYaw()).toBe(0);
    ib.consume(f, 2, SIM_DT, SIM_DT);
    expect(f.lookYaw).toBe(0);
  });

  it('stamps fire presses with their sub-tick fraction', () => {
    const ib = new InputBuffer();
    const f = createInputFrame();
    const start = 10;
    ib.press(Button.Fire, start + SIM_DT * 0.25);
    ib.release(Button.Fire);
    ib.press(Button.Fire, start + SIM_DT * 0.75);
    ib.consume(f, 600, start, SIM_DT);
    expect(f.fireCount).toBe(2);
    expect(f.fireSubtick[0]).toBeCloseTo(0.25, 5);
    expect(f.fireSubtick[1]).toBeCloseTo(0.75, 5);
    expect(f.seq).toBe(1);
  });

  it('releaseAll ends holds with edges; copyInputFrame is a deep copy', () => {
    const ib = new InputBuffer();
    const f = createInputFrame();
    ib.press(Button.Dash, 0);
    ib.consume(f, 1, 0, SIM_DT);
    ib.releaseAll();
    ib.consume(f, 2, SIM_DT, SIM_DT);
    expect(f.released[Button.Dash]).toBe(1);
    const g = copyInputFrame(createInputFrame(), f);
    f.released[Button.Dash] = 0;
    expect(g.released[Button.Dash]).toBe(1);
  });
});
