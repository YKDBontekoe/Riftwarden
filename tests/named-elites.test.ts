import { describe, expect, it } from 'vitest';
import { applyNamed, NAMED, namedTitle, namedWave } from '@riftwarden/rules/survival/named';
import { SurvivalPlanner } from '@riftwarden/rules/survival/plan';
import { getTier } from '@riftwarden/rules/progression/tiers';
import type { SpawnEntry } from '@riftwarden/rules/waves/waves';

describe('named mini-bosses', () => {
  it('about one planned wave in three from wave 6, never on boss or event waves', () => {
    let named = 0;
    let total = 0;
    for (let seed = 1; seed <= 200; seed++) for (let n = 1; n <= 30; n++) {
      const on = namedWave(seed, n, {});
      if (n < NAMED.fromWave) expect(on).toBe(false);
      else { total++; if (on) named++; }
      expect(namedWave(seed, n, { boss: 'colossus' })).toBe(false);
      expect(namedWave(seed, n, { event: 'swarm' })).toBe(false);
    }
    expect(named / total).toBeGreaterThan(0.28);
    expect(named / total).toBeLessThan(0.39);
  });

  it('promotes the heaviest plain spawn with mods, durability and a stable name', () => {
    const spawns: SpawnEntry[] = [
      { time: 1, kind: 'walker', gate: 'north' },
      { time: 2, kind: 'bulwark', gate: 'east' },
      { time: 3, kind: 'bulwark', gate: 'east', tag: 'swarm' },
    ];
    const p = applyNamed(spawns, 42, 9)!;
    expect(p).toBe(spawns[1]);
    expect(p.tag).toBe('named');
    expect(p.name).toBe(namedTitle(42, 9));
    expect(p.mods?.length).toBe(NAMED.mods);
    expect(p.hpMult).toBeGreaterThanOrEqual(NAMED.hp);
    expect(applyNamed([{ time: 1, kind: 'rusher', gate: 'north' }], 1, 9)).toBeNull();
  });

  it('planner waves carry at most one named elite and stay deterministic', () => {
    const a = new SurvivalPlanner(777, getTier(3));
    const b = new SurvivalPlanner(777, getTier(3));
    let seen = 0;
    for (let n = 1; n <= 40; n++) {
      const sa = a.compose(n).spawns;
      expect(JSON.stringify(sa)).toBe(JSON.stringify(b.compose(n).spawns));
      const named = sa.filter((s) => s.tag === 'named');
      expect(named.length).toBeLessThanOrEqual(1);
      seen += named.length;
    }
    expect(seen).toBeGreaterThan(3);
  });
});
