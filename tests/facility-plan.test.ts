import { describe, expect, it } from 'vitest';
import { generateArena } from '@riftwarden/rules/world/arenaGen';
import { breachIntensity, growth, planFacility, sideFrame } from '@riftwarden/rules/world/facilityPlan';
import { ARENA } from '@riftwarden/rules/world/layout';
import { spotBlocked } from '@riftwarden/rules/world/rubblePlan';

const layouts = [ARENA, ...Array.from({ length: 24 }, (_, i) => generateArena(1000 + i * 7919))];

describe('facility plan', () => {
  it('is deterministic per layout', () => {
    for (const L of layouts.slice(0, 6)) expect(planFacility(L)).toEqual(planFacility(L));
  });

  it('gives every side one sector role; the breach is the side with the most forward rifts', () => {
    for (const L of layouts) {
      const plan = planFacility(L);
      expect(new Set(plan.sectors.map((s) => s.side)).size).toBe(4);
      expect(new Set(plan.sectors.map((s) => s.role)).size).toBe(4);
      expect(plan.sectors.find((s) => s.role === 'containment')!.side).toBe(plan.breach);
      if (L.rifts?.length) {
        const count = (side: string) => L.rifts!.filter((r) => r.gate === side).length;
        expect(Math.max(...['north', 'east', 'south', 'west'].map(count))).toBe(count(plan.breach));
      }
    }
    // The classic arena keeps its hand-chosen arrangement (landmark tear north, lockdown south).
    expect(planFacility(ARENA).breach).toBe('north');
  });

  it('keeps every exterior structure outside the playable walls', () => {
    for (const L of layouts) {
      for (const s of planFacility(L).structures) {
        if (s.kind === 'conduitPylon') {
          // Base beyond the corner; `d` is the conduit reach, which ends on the corner wall top.
          expect(Math.min(Math.abs(s.x), Math.abs(s.z))).toBeGreaterThan(L.half + 6);
          continue;
        }
        // Every footprint corner (yawed, Babylon convention) stays beyond the wall (+2 m thickness).
        const c = Math.cos(s.yaw), n = Math.sin(s.yaw);
        for (const [lx, lz] of [[-s.w / 2, -s.d / 2], [s.w / 2, -s.d / 2], [-s.w / 2, s.d / 2], [s.w / 2, s.d / 2]]) {
          const x = s.x + lx * c + lz * n, z = s.z - lx * n + lz * c;
          expect(Math.max(Math.abs(x), Math.abs(z)), `${s.kind} at ${s.x.toFixed(1)},${s.z.toFixed(1)}`).toBeGreaterThan(L.half + 2);
        }
      }
    }
  });

  it('keeps breach crystals inside the yard off every gameplay feature', () => {
    let inside = 0;
    for (const L of layouts) {
      for (const c of planFacility(L).crystals.filter((c) => c.inside)) {
        inside++;
        expect(spotBlocked(L, c.x, c.z, c.r), `crystal at ${c.x.toFixed(1)},${c.z.toFixed(1)}`).toBe(false);
        expect(c.h).toBeLessThan(3);
      }
    }
    expect(inside).toBeGreaterThan(layouts.length * 2);
  });

  it('spreads the breach over the run: some corruption at the start, more every few waves', () => {
    for (const L of layouts) {
      const plan = planFacility(L);
      const showing = (wave: number) => plan.crystals.filter((c) => growth(c.wave, wave) > 0).length;
      expect(showing(1)).toBeGreaterThan(0);
      expect(showing(8)).toBeGreaterThan(showing(1));
      expect(showing(16)).toBeGreaterThanOrEqual(showing(8));
      expect(plan.floats.length).toBeGreaterThan(0);
    }
  });

  it('grows monotonically and saturates', () => {
    for (let w = 0; w < 30; w++) {
      expect(growth(3, w + 1)).toBeGreaterThanOrEqual(growth(3, w));
      expect(breachIntensity(w + 1)).toBeGreaterThanOrEqual(breachIntensity(w));
    }
    expect(growth(3, 2)).toBe(0);
    expect(growth(3, 6)).toBe(1);
    expect(breachIntensity(100)).toBe(1);
  });

  it('marks wall bays off the gate mouths, damaged most on the breach side', () => {
    for (const L of layouts) {
      const plan = planFacility(L);
      for (const bay of plan.bays) expect(Math.abs((bay.a0 + bay.a1) / 2)).toBeGreaterThan(9);
      const bad = (side: string) => plan.bays.filter((b) => b.side === side && b.condition !== 'pristine' && b.condition !== 'damaged').length;
      const far = (['north', 'east', 'south', 'west'] as const).find((s) => {
        const a = sideFrame(s), b = sideFrame(plan.breach);
        return a.nx === -b.nx && a.nz === -b.nz;
      })!;
      expect(bad(plan.breach)).toBeGreaterThanOrEqual(bad(far));
    }
  });
});
