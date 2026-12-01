/**
 * Wave surges: when a planned wave's packets arrive. Packets used to be spread evenly over a window that grew to
 * ~70 s (34 s after spawn tempo), so late waves were a constant trickle of ~10 machines with no peaks and long
 * clear times (45-57 s on the playtest bot). Packets are now grouped into 2-3 surges with breathers between
 * them over a shorter window: pressure peaks, then a few seconds to build, loot and reposition.
 * Pure timing only: the planner draws the same random numbers as before, so compositions for a seed are unchanged.
 * See docs/systems/survival-director.md "Surges".
 */
export const SURGE = {
  /** Spawn window before spawn tempo (s) on early planned waves. */
  baseWindow: 26,
  /** Extra window per wave past wave 3 (s), capped. */
  growth: 1.6,
  maxGrowth: 20,
  /** Swarm waves arrive faster. */
  swarmFactor: 0.7,
  /** Share of the window that is breathers between surges. */
  gapShare: 0.32,
  /** Wave from which a wave has three surges instead of two. */
  threeFrom: 16,
} as const;

/** Spawn window (s, before `PACE.spawnTempo`) for planned wave `n`. */
export function surgeWindow(n: number, swarm = false): number {
  const k = Math.max(0, (Number.isFinite(n) ? n : 1) - 3);
  return (SURGE.baseWindow + Math.min(SURGE.maxGrowth, k * SURGE.growth)) * (swarm ? SURGE.swarmFactor : 1);
}

/** Number of surges in wave `n`. */
export function surgeCount(n: number): number {
  return n >= SURGE.threeFrom ? 3 : 2;
}

/**
 * Map a packet's even position `u` in [0, 1) to its start time in a window of `window` seconds split into `count`
 * surges with breathers between them. Monotonic in `u`; 0 maps to 0 and values near 1 to the window's end.
 */
export function surgeTime(u: number, window: number, count: number): number {
  const x = Math.min(0.999999, Math.max(0, Number.isFinite(u) ? u : 0));
  if (count <= 1) return x * window;
  const active = (window * (1 - SURGE.gapShare)) / count;
  const gap = (window * SURGE.gapShare) / (count - 1);
  const s = Math.floor(x * count);
  return s * (active + gap) + (x * count - s) * active;
}
