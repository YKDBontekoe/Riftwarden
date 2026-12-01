/**
 * Crossfire: the drone and the towers fight as one team instead of side by side.
 *
 * - **Paint**: a machine the drone hit in the last `paint` seconds is focus-fired by towers in range: tower target
 *   priority (least path left to the reactor) treats it as `focusPath` metres closer, so towers swap to your target
 *   unless something else is about to reach the reactor.
 * - **Crossfire**: a hit lands for +`bonus` when the other side (drone vs tower) hit the same machine in the last
 *   `window` seconds. Both sides gain, so building near where you fight and fighting near your towers pays.
 *
 * Pure: timestamps in, multipliers and scores out. Applied in `Director.deal` and `Turret.pickTarget`. See
 * docs/systems/roguelite-towers.md "Crossfire".
 */
export const CROSSFIRE = {
  paint: 3,
  window: 2,
  bonus: 0.15,
  focusPath: 30,
} as const;

export type HitSide = 'drone' | 'tower' | 'other';

/** Damage multiplier for a hit from `side` given when each side last hit the target (`-Infinity` = never). */
export function crossfireMult(side: HitSide, now: number, droneHitAt: number, towerHitAt: number): number {
  const other = side === 'drone' ? towerHitAt : side === 'tower' ? droneHitAt : -Infinity;
  return now - other <= CROSSFIRE.window ? 1 + CROSSFIRE.bonus : 1;
}

/** Whether the drone's paint is still on a target. */
export function painted(now: number, droneHitAt: number): boolean {
  return now - droneHitAt <= CROSSFIRE.paint;
}

/** Tower target score (lower = preferred): path left to the reactor, pulled forward for painted targets. */
export function towerTargetScore(remaining: number, isPainted: boolean, priorityBias = 0): number {
  return remaining - priorityBias - (isPainted ? CROSSFIRE.focusPath : 0);
}
