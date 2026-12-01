import { mulberry32 } from '../combat/damage';
import type { EnemyKind } from '../data/defs';
import type { SpawnEntry } from '../waves/waves';
import { eliteHpMult, type EliteModId, rollMods } from './elites';

/**
 * Named mini-bosses: from wave 6 about one planned wave in three promotes one ordinary machine into a named elite: a
 * generated name, 2 modifiers (3 from wave 15 where the tier allows 3), extra durability, a red banner on arrival and
 * on its destruction and a guaranteed rare+ drop. A "moment" every few minutes between the scheduled bosses.
 * Decided on its own stream (hash of seed and wave), so plans and rolls of existing waves never shift; it only edits a
 * spawn the planner already made. See docs/systems/survival-director.md "Named mini-bosses".
 */
export const NAMED = {
  fromWave: 6,
  /** One wave in `every` (by seed hash) gets a named elite. */
  every: 3,
  mods: 2,
  modsLate: 3,
  lateWave: 15,
  /** Durability on top of the modifiers' own multiplier. */
  hp: 3,
} as const;

/** Kinds that can carry a name, heaviest first (the first one present in the wave is promoted). */
export const NAMED_KINDS: readonly EnemyKind[] = ['bulwark', 'enforcer', 'crawler', 'burrower', 'marksman', 'walker'];

const PREFIX = ['Vex', 'Grend', 'Kaul', 'Ossa', 'Ruun', 'Thale', 'Morrow', 'Ixa', 'Brann', 'Sable', 'Corvo', 'Hask'];
const TITLE = ['the Unbroken', 'Lanebreaker', 'the Ninth Hammer', 'Coldframe', 'the Patient', 'Ironvow', 'the Last Shift', 'Gatewarden', 'the Rusted Saint', 'Wardenbane', 'Slagborn', 'the Long Fuse'];

function h(seed: number, n: number): number {
  let x = (Math.imul(seed >>> 0, 0x9e3779b1) ^ Math.imul(n >>> 0, 0x85ebca77) ^ 0x4e414d45) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d) >>> 0;
  return (x ^ (x >>> 15)) >>> 0;
}

/** Whether planned wave `n` of a run with `seed` carries a named elite (boss and event waves never do). */
export function namedWave(seed: number, n: number, plan: { boss?: unknown; event?: unknown }): boolean {
  if (!(n >= NAMED.fromWave) || plan.boss || plan.event) return false;
  return h(seed, n) % NAMED.every === 0;
}

export function namedTitle(seed: number, n: number): string {
  const x = h(seed, n * 7 + 1);
  return `${PREFIX[x % PREFIX.length]} ${TITLE[(x >>> 8) % TITLE.length]}`;
}

/**
 * Promote one spawn of `spawns` (in place) to the wave's named elite: the heaviest eligible kind without a tag or
 * modifiers. Returns the promoted entry, or null when the wave has nothing to promote.
 */
export function applyNamed(spawns: SpawnEntry[], seed: number, n: number, tierMaxMods: number = NAMED.modsLate): SpawnEntry | null {
  let pick: SpawnEntry | null = null;
  for (const kind of NAMED_KINDS) {
    const c = spawns.filter((s) => s.kind === kind && !s.tag && !s.mods?.length);
    if (c.length) {
      // The middle of the wave: it arrives with company, not first or last.
      pick = c[Math.floor(c.length / 2)];
      break;
    }
  }
  if (!pick) return null;
  const r = mulberry32(h(seed, n * 7 + 2));
  // The tier's modifier cap still holds (never below the two a name always carries).
  const count = Math.min(n >= NAMED.lateWave ? NAMED.modsLate : NAMED.mods, Math.max(NAMED.mods, tierMaxMods));
  const mods: EliteModId[] = rollMods(pick.kind, count, r, { wave: n });
  pick.tag = 'named';
  pick.mods = mods;
  pick.name = namedTitle(seed, n);
  pick.hpMult = (pick.hpMult ?? 1) * NAMED.hp * eliteHpMult(mods);
  return pick;
}
