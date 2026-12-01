import { describe, expect, it } from 'vitest';
import { CROSSFIRE, crossfireMult, painted, towerTargetScore } from '@riftwarden/rules/combat/crossfire';
import { chainTier, FRENZY, frenzyAt } from '@riftwarden/rules/combat/frenzy';

describe('crossfire', () => {
  it('rewards the other side hitting within the window, never the same side', () => {
    const t = 100;
    expect(crossfireMult('drone', t, t - 0.1, t - 1)).toBe(1 + CROSSFIRE.bonus);
    expect(crossfireMult('tower', t, t - 1, -Infinity)).toBe(1 + CROSSFIRE.bonus);
    expect(crossfireMult('drone', t, t - 0.1, -Infinity)).toBe(1);
    expect(crossfireMult('drone', t, -Infinity, t - CROSSFIRE.window - 0.01)).toBe(1);
    expect(crossfireMult('other', t, t, t)).toBe(1);
  });

  it('paint pulls a target forward in tower priority, but a near-leak still wins', () => {
    expect(painted(10, 10 - CROSSFIRE.paint)).toBe(true);
    expect(painted(10, 10 - CROSSFIRE.paint - 0.01)).toBe(false);
    expect(towerTargetScore(40, true)).toBeLessThan(towerTargetScore(20, false));
    expect(towerTargetScore(60, true)).toBeGreaterThan(towerTargetScore(5, false));
    expect(towerTargetScore(10, false, 1e4)).toBeLessThan(towerTargetScore(10, true));
  });
});

describe('kill-chain frenzy', () => {
  it('pays every 5th kill, fully from the 10th', () => {
    expect(frenzyAt(4)).toBeNull();
    expect(frenzyAt(6)).toBeNull();
    expect(frenzyAt(Number.NaN)).toBeNull();
    expect(frenzyAt(5)).toEqual({ level: 1, vent: FRENZY.vent[0], ult: FRENZY.ult[0], dash: FRENZY.dash[0] });
    for (const n of [10, 15, 40]) expect(frenzyAt(n)?.level).toBe(2);
    expect(frenzyAt(10)!.vent).toBe(1);
  });

  it('HUD tiers match the payout steps', () => {
    expect(chainTier(4)).toBe('');
    expect(chainTier(5)).toBe('hot');
    expect(chainTier(10)).toBe('max');
  });
});
