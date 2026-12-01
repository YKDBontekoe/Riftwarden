import { describe, expect, it } from 'vitest';
import { SURGE, SURGE_CALL, surgeCalls, surgeCount, surgeTime, surgeWindow } from '@riftwarden/rules/waves/surges';
import { WaveManager } from '@riftwarden/game/waves/WaveManager';
import { SurvivalPlanner } from '@riftwarden/rules/survival/plan';
import { PACE } from '@riftwarden/rules/waves/pace';

describe('wave surges', () => {
  it('maps packets monotonically into the window with breathers between surges', () => {
    for (const count of [1, 2, 3]) {
      let prev = -1;
      for (let i = 0; i <= 1000; i++) {
        const t = surgeTime(i / 1000, 30, count);
        expect(t).toBeGreaterThanOrEqual(prev);
        expect(t).toBeLessThanOrEqual(30);
        prev = t;
      }
    }
    expect(surgeTime(0, 30, 2)).toBe(0);
    // The breather: nothing starts between the end of surge 1 and the start of surge 2.
    const active = (30 * (1 - SURGE.gapShare)) / 2;
    expect(surgeTime(0.4999, 30, 2)).toBeLessThanOrEqual(active + 1e-6);
    expect(surgeTime(0.5, 30, 2)).toBeCloseTo(30 - active, 6);
  });

  it('keeps late waves short and caps the window', () => {
    expect(surgeWindow(3)).toBe(SURGE.baseWindow);
    expect(surgeWindow(1000)).toBe(SURGE.baseWindow + SURGE.maxGrowth);
    expect(surgeWindow(10, true)).toBeLessThan(surgeWindow(10));
    // Wave 10 used to spread over 47.5 s; the spawn window after tempo now stays under 30 s.
    expect(surgeWindow(10) * PACE.spawnTempo).toBeLessThan(30);
    expect(surgeCount(4)).toBe(2);
    expect(surgeCount(SURGE.threeFrom)).toBe(3);
    expect(surgeTime(Number.NaN, 20, 2)).toBe(0);
  });

  it('planned waves arrive in clusters with a gap, composition unchanged', () => {
    const plan = new SurvivalPlanner(1234, 1);
    let clustered = 0;
    for (let n = 8; n <= 30; n++) {
      const w = plan.compose(n);
      const times = w.spawns.filter((s) => !s.tag).map((s) => s.time).sort((a, b) => a - b);
      if (times.length < 8) continue;
      let gap = 0;
      for (let i = 1; i < times.length; i++) gap = Math.max(gap, times[i] - times[i - 1]);
      if (gap >= 2.5) clustered++;
      expect(times[times.length - 1]).toBeLessThan(60);
    }
    expect(clustered).toBeGreaterThan(10);
  });
});

describe('surge callouts', () => {
  it('announces each later surge ahead of its first spawn, never before the previous spawn', () => {
    expect(surgeCalls([0, 1, 2, 10, 11, 20])).toEqual([10 - SURGE_CALL.lead, 20 - SURGE_CALL.lead]);
    expect(surgeCalls([0, 1, 1 + SURGE_CALL.minGap])).toEqual([Math.max(1, 1 + SURGE_CALL.minGap - SURGE_CALL.lead)]);
    expect(surgeCalls([0, 1, 2, 3])).toEqual([]);
    expect(surgeCalls([])).toEqual([]);
  });

  it('the wave manager fires the callouts in order with the surge count', () => {
    const calls: [number, number][] = [];
    const wave = { number: 9, spawns: [0, 0.5, 9, 9.5, 18].map((time) => ({ time, kind: 'walker' as const, gate: 'north' as const })), hpMult: 1, damageMult: 1 };
    let alive = 0;
    const w = new WaveManager({ spawn: () => { alive++; }, aliveCount: () => alive, onWaveStart: () => {}, onWaveCleared: () => {}, onPrepStart: () => {}, onSurge: (i, n) => calls.push([i, n]) }, undefined, () => wave as never);
    w.update(60, 0);
    for (let t = 0; t < 20; t += 0.1) w.update(0.1, 0.1);
    expect(calls).toEqual([[2, 3], [3, 3]]);
  });
});
