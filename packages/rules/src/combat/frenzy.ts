/**
 * Kill-chain frenzy: every 5th kill in a chain pays out, so a streak is a power spike, not only a counter. The weapon
 * vents heat (keep firing through the fight that earned it), the ultimate charges and a dash comes back. From the
 * 10th kill the payout is full. Pure: chain length in, reward out. Applied by `PlayerCombat.kill` (solo, co-op server
 * for the ultimate) and by the co-op replica for its own weapon heat and dash (client-predicted, like kill dash refunds).
 * See docs/systems/fast-pace.md "Kill-chain frenzy".
 */
export const FRENZY = {
  every: 5,
  /** Payout per level: 1 at chains 5, 2 from chain 10. */
  vent: [0.5, 1],
  ult: [0.06, 0.12],
  dash: [0.5, 1],
} as const;

export interface FrenzyReward {
  level: 1 | 2;
  /** Fraction of the weapon's heat removed (1 = cold, also clears an overheat lockout). */
  vent: number;
  /** Fraction of a full ultimate charge added. */
  ult: number;
  /** Dash charges refunded. */
  dash: number;
}

export function frenzyAt(chain: number): FrenzyReward | null {
  if (!Number.isInteger(chain) || chain < FRENZY.every || chain % FRENZY.every !== 0) return null;
  const i = chain >= FRENZY.every * 2 ? 1 : 0;
  return { level: (i + 1) as 1 | 2, vent: FRENZY.vent[i], ult: FRENZY.ult[i], dash: FRENZY.dash[i] };
}

/** HUD tier of a chain: matches the payout steps (chain 5 = frenzy, 10+ = overdrive). */
export function chainTier(chain: number): '' | 'hot' | 'max' {
  return chain >= FRENZY.every * 2 ? 'max' : chain >= FRENZY.every ? 'hot' : '';
}
