import { describe, expect, it } from 'vitest';
import { KILL_FEEL, killFeel, type KillFeelInput } from '@riftwarden/rules/combat/killFeel';

const base: KillFeelInput = { source: 'drone', heavy: false, crit: false, chain: 1, dist: 10, intensity: 1 };

describe('killFeel', () => {
  it('drone kills stop and shake; heavy kills land harder', () => {
    const n = killFeel(base);
    const h = killFeel({ ...base, heavy: true });
    expect(n.hitstop).toBeCloseTo(KILL_FEEL.drone.hitstop);
    expect(n.trauma).toBeGreaterThan(0);
    expect(h.hitstop).toBeGreaterThan(n.hitstop);
    expect(h.trauma).toBeGreaterThan(n.trauma);
    expect(h.scale).toBeLessThan(n.scale);
    expect(h.flash).toBeGreaterThan(n.flash);
  });

  it('crits add hitstop and the stinger', () => {
    const c = killFeel({ ...base, crit: true });
    expect(c.hitstop).toBeGreaterThan(killFeel(base).hitstop);
    expect(c.stinger).toBe(true);
    expect(killFeel(base).stinger).toBe(false);
  });

  it('heavy kills layer a blast; near tower kills of heavies a quieter one, far ones none', () => {
    expect(killFeel(base).boom).toBe(0);
    expect(killFeel({ ...base, heavy: true }).boom).toBe(KILL_FEEL.boom.drone);
    expect(killFeel({ ...base, heavy: true, source: 'tower' }).boom).toBe(KILL_FEEL.boom.remote);
    expect(killFeel({ ...base, heavy: true, source: 'tower', dist: KILL_FEEL.remote.range + 1 }).boom).toBe(0);
    expect(killFeel({ ...base, source: 'tower' }).boom).toBe(0);
  });

  it('kill chains grow the shake from the third kill, capped', () => {
    const t = (chain: number) => killFeel({ ...base, chain }).trauma;
    expect(t(2)).toBe(t(1));
    expect(t(3)).toBeGreaterThan(t(2));
    expect(t(50)).toBeCloseTo(KILL_FEEL.drone.trauma + KILL_FEEL.chainTraumaMax);
    for (const heavy of [false, true]) for (const crit of [false, true]) {
      const f = killFeel({ ...base, heavy, crit, chain: 99 });
      expect(f.hitstop).toBeLessThanOrEqual(KILL_FEEL.maxHitstop);
      expect(f.trauma).toBeLessThanOrEqual(KILL_FEEL.maxTrauma);
    }
  });

  it('tower and effect kills never stop time or shake, and only mark kills near the drone', () => {
    for (const source of ['tower', 'effect'] as const) {
      const near = killFeel({ ...base, source, heavy: true, crit: true });
      expect(near.hitstop).toBe(0);
      expect(near.trauma).toBe(0);
      expect(near.flash).toBeGreaterThan(0);
      expect(near.volume).toBeGreaterThan(0);
      expect(near.volume).toBeLessThan(1);
      const far = killFeel({ ...base, source, dist: KILL_FEEL.remote.range + 1 });
      expect(far.flash).toBe(0);
      expect(far.volume).toBe(0);
    }
  });

  it('the setting scales hitstop and shake but keeps the flash', () => {
    const half = killFeel({ ...base, intensity: 0.5 });
    const off = killFeel({ ...base, intensity: 0 });
    expect(half.hitstop).toBeCloseTo(killFeel(base).hitstop / 2);
    expect(off.hitstop).toBe(0);
    expect(off.trauma).toBe(0);
    expect(off.flash).toBe(KILL_FEEL.drone.flash);
    expect(killFeel({ ...base, intensity: Number.NaN }).hitstop).toBeCloseTo(KILL_FEEL.drone.hitstop);
  });
});
