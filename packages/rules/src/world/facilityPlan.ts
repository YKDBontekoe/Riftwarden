import { mulberry32 } from '../combat/damage';
import type { ArenaLayout, GateId } from './layout';
import { spotBlocked } from './rubblePlan';

/**
 * The research complex around (and bleeding into) the playable yard (pure, visual only).
 *
 * The arena is one courtyard of a much larger dimensional-research facility. Each side of the perimeter faces one
 * sector of that facility, and the sector decides what stands behind the wall (exterior megastructures), how the
 * wall itself is finished (intact, damaged, breached, corrupted bays) and where the breach's crystalline corruption
 * grows. Nothing here has collision: every structure is outside the walls, flush with a wall face, or a crystal
 * kept off every gameplay feature by `spotBlocked`. Own seed stream (`seed ^ FACILITY_SEED`), so rubble, props and
 * gameplay rolls never shift.
 */
export const FACILITY_SEED = 0x6a11c0de;

export type SectorRole = 'containment' | 'labs' | 'industry' | 'security';
export type Side = GateId;

export interface Sector {
  side: Side;
  role: SectorRole;
}

/** Condition of a structure or wall bay: the breach radiates from the containment sector. */
export type Condition = 'pristine' | 'damaged' | 'collapsed' | 'corrupted';

export type StructureKind =
  /** Terraced lab wing: ceramic floors, glazing bands, roof plant. */
  | 'researchBlock'
  /** The breach epicentre: stacked containment rings around a broken core, fragments drifting upward. */
  | 'containmentSpire'
  /** Turbine hall: long low hall with drum turbines and heat exchanger stacks. */
  | 'turbineHall'
  /** Security watchtower: tapered shaft, armoured cab, searchlight. */
  | 'watchtower'
  /** Hardened bunker facade with a sealed blast door. */
  | 'bunker'
  /** Energy pylon carrying lit conduits toward the reactor. */
  | 'conduitPylon'
  /** Skybridge between two exterior blocks (collapsed: snapped in the middle). */
  | 'skybridge'
  /** Far silhouette: arcology towers on the horizon. */
  | 'distantTower'
  /** Horizon landmark: a colossal dimensional accelerator ring standing on edge, one segment fallen. */
  | 'accelerator';

export interface Structure {
  kind: StructureKind;
  x: number;
  z: number;
  /** Facing (radians around y): +z of the structure points toward the arena centre. */
  yaw: number;
  /** Footprint width/depth/height in metres. */
  w: number;
  d: number;
  h: number;
  condition: Condition;
  sector: SectorRole;
  seed: number;
}

export interface WallBay {
  side: Side;
  /** Bay span along the wall (world coordinate along x for north/south, along z for east/west). */
  a0: number;
  a1: number;
  condition: Condition;
  seed: number;
}

/** A crystal cluster of the breach. `wave` is the first wave it shows; it reaches full size three waves later. */
export interface CrystalSite {
  x: number;
  z: number;
  /** Ground height of the base (0 on the floor; > 0 on top of a wall or outside structure). */
  y: number;
  /** Cluster radius (m) and tallest shard height at full growth. */
  r: number;
  h: number;
  /** Lean: direction the shards splay toward (radians) - away from the wall they grow out of. */
  yaw: number;
  wave: number;
  seed: number;
  inside: boolean;
}

/** A drifting cluster of architecture torn loose by the breach (hovers, never lands). */
export interface FloatSite {
  x: number;
  y: number;
  z: number;
  /** Spread radius of the pieces. */
  r: number;
  count: number;
  wave: number;
  seed: number;
}

export interface FacilityPlan {
  sectors: Sector[];
  /** The side the breach came from. */
  breach: Side;
  structures: Structure[];
  bays: WallBay[];
  crystals: CrystalSite[];
  floats: FloatSite[];
}

const SIDES: Side[] = ['north', 'east', 'south', 'west'];
const ROLES: SectorRole[] = ['containment', 'labs', 'industry', 'security'];

/** Outward unit normal of a side, and the axis its wall runs along. */
export function sideFrame(side: Side): { nx: number; nz: number; alongX: boolean; yaw: number } {
  switch (side) {
    case 'north': return { nx: 0, nz: 1, alongX: true, yaw: Math.PI };
    case 'south': return { nx: 0, nz: -1, alongX: true, yaw: 0 };
    case 'east': return { nx: 1, nz: 0, alongX: false, yaw: -Math.PI / 2 };
    case 'west': return { nx: -1, nz: 0, alongX: false, yaw: Math.PI / 2 };
  }
}

/**
 * Sector per side. The classic arena keeps a fixed, hand-chosen arrangement (the landmark tear stands north, the drop
 * point is south): containment north, labs east, industry west, security south (the sealed south gate is a lockdown).
 * Procedural arenas shuffle it per seed, but the side with the most forward rifts is always the breach.
 */
export function planSectors(L: ArenaLayout, rand: () => number): Sector[] {
  if (L.seed === undefined) {
    return [
      { side: 'north', role: 'containment' },
      { side: 'east', role: 'labs' },
      { side: 'west', role: 'industry' },
      { side: 'south', role: 'security' },
    ];
  }
  const counts = new Map<Side, number>(SIDES.map((s) => [s, 0]));
  for (const r of L.rifts ?? []) counts.set(r.gate, (counts.get(r.gate) ?? 0) + 1);
  const start = SIDES[Math.floor(rand() * 4)];
  const breach = [...SIDES].sort((a, b) => (counts.get(b)! - counts.get(a)!) || (a === start ? -1 : b === start ? 1 : 0))[0];
  const rest = ROLES.slice(1);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  const others = SIDES.filter((s) => s !== breach);
  return [{ side: breach, role: 'containment' }, ...others.map((side, i) => ({ side, role: rest[i] }))];
}

/** How damaged a side is: containment is ruined, its neighbours scarred, the far side mostly intact. */
function sideDamage(side: Side, breach: Side): number {
  if (side === breach) return 1;
  const i = SIDES.indexOf(side);
  const j = SIDES.indexOf(breach);
  return (i - j + 4) % 2 === 1 ? 0.5 : 0.15;
}

function pickCondition(damage: number, roll: number, corruptOk: boolean): Condition {
  if (corruptOk && roll < damage * 0.42) return 'corrupted';
  if (roll < damage * 0.7) return 'collapsed';
  if (roll < damage * 0.95 + 0.12) return 'damaged';
  return 'pristine';
}

export function planFacility(L: ArenaLayout, seed = (L.seed ?? 0) ^ FACILITY_SEED): FacilityPlan {
  const rand = mulberry32(seed >>> 0);
  const nextSeed = () => Math.floor(rand() * 2 ** 31);
  const sectors = planSectors(L, rand);
  const breach = sectors[0].side;
  const roleOf = (side: Side) => sectors.find((s) => s.side === side)!.role;
  const H = L.half;
  const structures: Structure[] = [];
  const bays: WallBay[] = [];

  // ---------------------------------------------------------------- wall bays
  // Bays are 7.4 m (the retaining-wall buttress pitch), skipping the gate mouth (|a| < 9).
  for (const side of SIDES) {
    const damage = sideDamage(side, breach);
    let previous: Condition = 'pristine';
    for (let a = -H + 0.9; a + 7.4 <= H - 0.5; a += 7.4) {
      if (Math.abs(a + 3.7) < 9 + 3.7) continue;
      let condition = pickCondition(damage, rand(), side === breach || damage >= 0.5);
      // Never two collapsed bays in a row: a long breach reads as a missing wall, not damage.
      if (condition === 'collapsed' && previous === 'collapsed') condition = 'damaged';
      bays.push({ side, a0: a, a1: a + 7.4, condition, seed: nextSeed() });
      previous = condition;
    }
  }

  // ---------------------------------------------------------------- exterior structures, per sector
  const place = (side: Side, along: number, out: number, kind: StructureKind, w: number, d: number, h: number, condition: Condition) => {
    const f = sideFrame(side);
    const x = f.alongX ? along : f.nx * (H + out);
    const z = f.alongX ? f.nz * (H + out) : along;
    structures.push({ kind, x, z, yaw: f.yaw, w, d, h, condition, sector: roleOf(side), seed: nextSeed() });
  };
  const jitter = (s: number) => (rand() - 0.5) * s;
  // A larger arena pushes the exterior out with its walls.
  const k = Math.max(1, (H + 30) / 74);
  for (const { side, role } of sectors) {
    const damage = sideDamage(side, breach);
    const flip = rand() < 0.5 ? -1 : 1;
    const cond = () => pickCondition(damage, rand(), damage >= 0.5);
    switch (role) {
      case 'containment':
        // The spire stands well behind the wall, off the gate axis, so it reads from the whole yard.
        place(side, flip * (16 + rand() * 10) * k, 46 * k + jitter(8), 'containmentSpire', 34, 34, 74 + rand() * 14, 'corrupted');
        place(side, -flip * (34 + rand() * 8) * k, 26 * k + jitter(6), 'researchBlock', 30, 18, 22 + rand() * 8, 'collapsed');
        place(side, -flip * 6 * k, 22 * k, 'skybridge', 34, 5, 17, 'collapsed');
        break;
      case 'labs':
        place(side, flip * (24 + rand() * 8) * k, 20 * k + jitter(4), 'researchBlock', 34, 20, 26 + rand() * 10, cond());
        place(side, -flip * (30 + rand() * 6) * k, 30 * k + jitter(6), 'researchBlock', 26, 22, 36 + rand() * 12, cond());
        place(side, flip * (4 + rand() * 4) * k, 42 * k, 'skybridge', 30, 4.5, 21, damage >= 0.5 ? 'collapsed' : 'pristine');
        break;
      case 'industry':
        place(side, flip * (20 + rand() * 8) * k, 18 * k + jitter(4), 'turbineHall', 44, 22, 15, cond());
        place(side, -flip * (34 + rand() * 6) * k, 26 * k, 'turbineHall', 30, 18, 12, cond());
        break;
      case 'security':
        place(side, flip * (18 + rand() * 6), 10 + rand() * 2, 'watchtower', 7, 7, 26 + rand() * 6, cond());
        place(side, -flip * (24 + rand() * 6), 10 + rand() * 2, 'watchtower', 7, 7, 24 + rand() * 6, cond());
        place(side, flip * (40 + rand() * 6) * k, 24 * k, 'bunker', 30, 16, 14, cond());
        break;
    }
  }
  // Conduit pylons beyond the four corners carry power in; their conduits land on the corner wall top
  // (`d` = conduit reach, so the cables never cross into the yard).
  for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const r = H + 12 + rand() * 6;
    const x = sx * r, z = sz * r;
    const yaw = Math.atan2(-sx, -sz);
    const side: Side = sz > 0 ? 'north' : 'south';
    const reach = Math.hypot(x - sx * (H + 1), z - sz * (H + 1));
    structures.push({ kind: 'conduitPylon', x, z, yaw, w: 14, d: reach, h: 34, condition: side === breach ? 'damaged' : 'pristine', sector: roleOf(side), seed: nextSeed() });
  }
  // The accelerator ring stands on the horizon across the yard from the breach (the complex's other landmark).
  const b = sideFrame(breach);
  const accelAngle = Math.atan2(-b.nx, -b.nz) + (rand() - 0.5) * 0.9;
  const accelR = 215 + rand() * 20;
  {
    const x = Math.sin(accelAngle) * accelR, z = Math.cos(accelAngle) * accelR;
    structures.push({ kind: 'accelerator', x, z, yaw: Math.atan2(-x, -z) + (rand() - 0.5) * 0.6, w: 150, d: 16, h: 75, condition: 'damaged', sector: 'labs', seed: nextSeed() });
  }
  // A horizon ring of arcology towers (fogged silhouettes; stays inside the 300 m sky dome), clear of the ring.
  const towers = 14;
  for (let i = 0; i < towers; i++) {
    const t = (i + rand() * 0.6) / towers * Math.PI * 2;
    const r = 170 + rand() * 80;
    const gap = Math.abs(((t - accelAngle + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    if (gap < 0.42) continue;
    const x = Math.sin(t) * r;
    const z = Math.cos(t) * r;
    const side: Side = Math.abs(x) > Math.abs(z) ? (x > 0 ? 'east' : 'west') : z > 0 ? 'north' : 'south';
    const broken = side === breach && rand() < 0.6;
    structures.push({ kind: 'distantTower', x, z, yaw: Math.atan2(-x, -z), w: 18 + rand() * 22, d: 16 + rand() * 14, h: 60 + rand() * 90, condition: broken ? 'collapsed' : 'pristine', sector: roleOf(side), seed: nextSeed() });
  }

  // ---------------------------------------------------------------- the breach: crystals and drifting debris
  const crystals: CrystalSite[] = [];
  const floats: FloatSite[] = [];
  const insideOk = (x: number, z: number, r: number) =>
    !spotBlocked(L, x, z, r + 0.6) && crystals.every((c) => Math.hypot(c.x - x, c.z - z) > c.r + r + 0.4);
  // Wave schedule: a third of the corruption is there from the start, the rest spreads over waves 2-14.
  const waveFor = (rank: number) => (rank < 0.34 ? 0 : 2 + Math.floor((rank - 0.34) / 0.66 * 12));
  // 1. Corrupted wall bays sprout clusters at their foot (inside) and on their cap.
  for (const bay of bays) {
    if (bay.condition !== 'corrupted') continue;
    const f = sideFrame(bay.side);
    for (let n = 0; n < 3; n++) {
      const along = bay.a0 + 1 + rand() * (bay.a1 - bay.a0 - 2);
      const inset = 0.9 + rand() * 0.8;
      const x = f.alongX ? along : f.nx * (H - inset);
      const z = f.alongX ? f.nz * (H - inset) : along;
      const r = 0.7 + rand() * 0.6;
      if (!insideOk(x, z, r)) continue;
      crystals.push({ x, z, y: 0, r, h: 1.3 + rand() * 1.2, yaw: Math.atan2(-f.nx, -f.nz), wave: waveFor(rand()), seed: nextSeed(), inside: true });
    }
    const along = (bay.a0 + bay.a1) / 2 + jitter(3);
    crystals.push({ x: f.alongX ? along : f.nx * (H + 1), z: f.alongX ? f.nz * (H + 1) : along, y: L.wallHeight, r: 1.2 + rand(), h: 2.4 + rand() * 2, yaw: Math.atan2(f.nx, f.nz), wave: waveFor(rand()), seed: nextSeed(), inside: false });
  }
  // 2. Forward rifts: rings of shards around the scorched pad (the pad itself stays clear).
  for (const rift of L.rifts ?? []) {
    const shards = 2 + Math.floor(rand() * 3);
    for (let n = 0; n < shards; n++) {
      const t = rand() * Math.PI * 2;
      const d = 4.4 + rand() * 1.6;
      const x = rift.x + Math.sin(t) * d;
      const z = rift.z + Math.cos(t) * d;
      const r = 0.5 + rand() * 0.45;
      if (!insideOk(x, z, r)) continue;
      crystals.push({ x, z, y: 0, r, h: 0.9 + rand() * 1.1, yaw: t, wave: n === 0 ? 0 : waveFor(rand()), seed: nextSeed(), inside: true });
    }
  }
  // 3. Outside the breach wall: a crystal field around the spire, big enough to read over the wall.
  const spire = structures.find((s) => s.kind === 'containmentSpire');
  if (spire) {
    for (let n = 0; n < 16; n++) {
      const t = rand() * Math.PI * 2;
      const d = 14 + rand() * 26;
      const x = spire.x + Math.sin(t) * d;
      const z = spire.z + Math.cos(t) * d;
      if (Math.max(Math.abs(x), Math.abs(z)) < H + 4) continue;
      crystals.push({ x, z, y: 0, r: 2 + rand() * 3, h: 6 + rand() * 9, yaw: t, wave: waveFor(n / 16), seed: nextSeed(), inside: false });
    }
    // Torn architecture drifting up around the spire, and over the breach wall.
    for (let n = 0; n < 4; n++) {
      const t = rand() * Math.PI * 2;
      floats.push({ x: spire.x + Math.sin(t) * 18, y: 24 + rand() * 30, z: spire.z + Math.cos(t) * 18, r: 6 + rand() * 6, count: 7, wave: n < 2 ? 0 : 3 + n * 2, seed: nextSeed() });
    }
    const f = sideFrame(breach);
    for (let n = 0; n < 3; n++) {
      const along = (n - 1) * H * 0.55 + jitter(6);
      floats.push({ x: f.alongX ? along : f.nx * (H + 3), y: 15 + rand() * 6, z: f.alongX ? f.nz * (H + 3) : along, r: 3.5, count: 5, wave: n === 1 ? 0 : 4 + n * 3, seed: nextSeed() });
    }
  }
  return { sectors, breach, structures, bays, crystals, floats };
}

/** Growth of a site at `wave` (0 hidden .. 1 full): sprouts on its wave, fully grown three waves later. */
export function growth(siteWave: number, wave: number): number {
  if (wave < siteWave) return 0;
  return Math.min(1, 0.35 + (wave - siteWave) * 0.22);
}

/** Overall breach intensity (0..1) for lighting and pulse: ramps over the first 20 waves. */
export function breachIntensity(wave: number): number {
  return Math.max(0, Math.min(1, 0.15 + wave / 24));
}
