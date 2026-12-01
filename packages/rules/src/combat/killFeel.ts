/**
 * Kill feel: how hard a kill lands on screen. Pure numbers, so tuning lives in one place and is tested; `Game`
 * applies the result (hitstop dilates hostile time only, trauma shakes the camera, flash/light mark the spot).
 *
 * Drone kills carry the weight; tower and effect kills get a light marker only (no hitstop or shake: towers kill
 * constantly in late waves and would turn the game to treacle), and only near the drone. See
 * docs/systems/fast-pace.md "Kill feel".
 */

export type KillSource = 'drone' | 'tower' | 'effect';

export interface KillFeelInput {
  source: KillSource;
  /** Elite, boss, HVT or a big chassis (def hp >= 150). */
  heavy: boolean;
  crit: boolean;
  /** Kill chain length including this kill (1 = first). */
  chain: number;
  /** Distance from the drone to the kill (m); gates tower/effect markers. */
  dist: number;
  /** Player setting 0-1 (scales hitstop length and shake, never the flash). */
  intensity: number;
}

export interface KillFeel {
  /** Hitstop length (s, real time) and the hostile time scale during it. */
  hitstop: number;
  scale: number;
  /** Camera trauma added (0-1). */
  trauma: number;
  /** Flash burst size and kill-light intensity; 0 = none. */
  flash: number;
  light: number;
  /** Kill sound volume (0 = silent) and whether the crit-kill stinger plays. */
  volume: number;
  stinger: boolean;
  /** Volume of the low blast layered on heavy kills (0 = none), so an elite or boss going down sounds like one. */
  boom: number;
}

export const KILL_FEEL = {
  drone: { hitstop: 0.07, scale: 0.08, trauma: 0.08, flash: 0.5, light: 3 },
  heavy: { hitstop: 0.14, scale: 0.03, trauma: 0.3, flash: 0.8, light: 5.5 },
  critHitstop: 0.02,
  /** Extra trauma per chain step from the third kill, capped. */
  chainTrauma: 0.02,
  chainTraumaMax: 0.1,
  maxHitstop: 0.18,
  maxTrauma: 0.4,
  remote: { flash: 0.3, light: 1.6, volume: 0.45, range: 30 },
  /** Heavy-kill blast layer: drone kills, and tower / effect kills within the remote range. */
  boom: { drone: 1, remote: 0.6 },
} as const;

const NONE: KillFeel = { hitstop: 0, scale: 1, trauma: 0, flash: 0, light: 0, volume: 0, stinger: false, boom: 0 };

export function killFeel(i: KillFeelInput): KillFeel {
  const k = Math.min(1, Math.max(0, Number.isFinite(i.intensity) ? i.intensity : 1));
  if (i.source !== 'drone') {
    const r = KILL_FEEL.remote;
    if (!(i.dist <= r.range)) return NONE;
    const near = i.heavy ? 1.4 : 1;
    return { ...NONE, flash: r.flash * near, light: r.light * near, volume: r.volume, boom: i.heavy ? KILL_FEEL.boom.remote : 0 };
  }
  const base = i.heavy ? KILL_FEEL.heavy : KILL_FEEL.drone;
  const chainExtra = Math.min(KILL_FEEL.chainTraumaMax, Math.max(0, i.chain - 2) * KILL_FEEL.chainTrauma);
  const hitstop = Math.min(KILL_FEEL.maxHitstop, base.hitstop + (i.crit ? KILL_FEEL.critHitstop : 0)) * k;
  const trauma = Math.min(KILL_FEEL.maxTrauma, base.trauma + chainExtra) * k;
  return { hitstop, scale: base.scale, trauma, flash: base.flash, light: base.light, volume: 1, stinger: i.crit, boom: i.heavy ? KILL_FEEL.boom.drone : 0 };
}
