/**
 * Lane-anchored scatter for procedural arenas: cover and decks go where the fighting is. Each gate's approach (the
 * straight gate -> reactor axis, which the lane districts straddle) gets
 *
 *  - an overlook or two: a deck 6-12 m beside the axis, ramp on the far side, so it covers a stretch of lane;
 *  - combat pockets: clusters of 2-4 blocks and pillars 5-12 m off the axis, alternating sides along the approach;
 *
 * plus a little cover in the inner diagonals between lanes. The far corners stay open (flank and movement space)
 * instead of being filled by uniform rejection sampling. Its own seed stream, so changes here never move the
 * district stages. See docs/systems/procedural-arenas.md.
 */
import { mulberry32 } from '../combat/damage';
import type { Box, GateId, Ramp } from './layout';
import type { Piece } from './districts';

export interface PocketGen {
  H: number;
  plaza: number;
  placed: Piece[];
  free: (rect: Piece['rect'], pad?: number) => boolean;
}

/** Unit vector from the reactor to each gate. */
export const AXIS: Record<GateId, { x: number; z: number }> = {
  north: { x: 0, z: 1 },
  east: { x: 1, z: 0 },
  west: { x: -1, z: 0 },
  south: { x: 0, z: -1 },
};

export const POCKETS = {
  /** Lateral band (m from the axis) of a pocket's centre and of an overlook's near edge. */
  pocketLateral: [6, 11] as const,
  overlookGap: [6, 12] as const,
  /** Pocket cluster radius and piece count. */
  pocketRadius: 5,
  pocketPieces: [2, 4] as const,
  /** Stations along each approach (fractions of the plaza -> gate-mouth distance). */
  stations: [0.2, 0.5, 0.8] as const,
  /** Distance kept clear in front of the gate mouth (m). */
  mouth: 22,
};

const rectOf = (b: Box) => ({ x0: b.min[0], z0: b.min[2], x1: b.max[0], z1: b.max[2] });

/** World point `along` m out on a gate's axis and `lateral` m to its side. */
function onAxis(gate: GateId, along: number, lateral: number): { x: number; z: number } {
  const d = AXIS[gate];
  return { x: d.x * along + d.z * lateral, z: d.z * along + d.x * lateral };
}

/** Skyway corridors between paired decks (kept clear of pocket cover, see `laneScatterStage`). */
export type Corridors = Piece['rect'][];

interface DeckSpec {
  along: number;
  len: number;
  h: number;
  deck: Box;
}

/** One overlook beside `gate`'s axis on `side`; `pair` places it facing an earlier deck. */
function placeDeck(g: PocketGen, r: () => number, gate: GateId, side: number, pair: DeckSpec | null): DeckSpec | null {
  const rand = (a: number, b: number) => a + (b - a) * r();
  const d = AXIS[gate];
  const alongX = d.x !== 0;
  const inner = g.plaza + 5;
  const outer = g.H - POCKETS.mouth;
  for (let attempt = 0; attempt < 24; attempt++) {
    const twin = attempt < 16 ? pair : null;
    if (pair && !twin) return null;
    const len: number = twin ? twin.len : rand(10, 16); // along the lane
    const wid = rand(7, 10); // across it
    const h: number = twin ? twin.h : [4, 4, 5][Math.floor(r() * 3)];
    const along: number = twin ? twin.along + rand(-2, 2) : rand(inner + len / 2, outer - len / 2);
    const near = rand(POCKETS.overlookGap[0], POCKETS.overlookGap[1]);
    const c = onAxis(gate, along, side * (near + wid / 2));
    const hx = alongX ? len / 2 : wid / 2;
    const hz = alongX ? wid / 2 : len / 2;
    const p: Box = { min: [c.x - hx, 0, c.z - hz], max: [c.x + hx, h, c.z + hz], kind: 'platform' };
    // Ramp on the far side, away from the lane, near one end of the deck.
    const rl = h * 2.8 + 1;
    const rw = 4;
    const end = r() < 0.5 ? -1 : 1;
    let ramp: Ramp;
    if (alongX) {
      const x0 = end < 0 ? p.min[0] + 1 : p.max[0] - 1 - rw;
      ramp = c.z > 0
        ? { x0, x1: x0 + rw, z0: p.max[2], z1: p.max[2] + rl, axis: 'z', hMin: h, hMax: 0 }
        : { x0, x1: x0 + rw, z0: p.min[2] - rl, z1: p.min[2], axis: 'z', hMin: 0, hMax: h };
    } else {
      const z0 = end < 0 ? p.min[2] + 1 : p.max[2] - 1 - rw;
      ramp = c.x > 0
        ? { x0: p.max[0], x1: p.max[0] + rl, z0, z1: z0 + rw, axis: 'x', hMin: h, hMax: 0 }
        : { x0: p.min[0] - rl, x1: p.min[0], z0, z1: z0 + rw, axis: 'x', hMin: 0, hMax: h };
    }
    const rect = { x0: Math.min(p.min[0], ramp.x0), z0: Math.min(p.min[2], ramp.z0), x1: Math.max(p.max[0], ramp.x1), z1: Math.max(p.max[2], ramp.z1) };
    if (g.free(rect)) {
      g.placed.push({ rect, boxes: [p], ramps: [ramp], tag: 'platform' });
      return { along, len, h, deck: p };
    }
  }
  return null;
}

/**
 * Before the lane districts: one "bridge lane" per sector gets a pair of overlooks facing each other across the
 * lane at the same height, so the skyway stage bridges over it (enemies pass beneath, the drone crosses above).
 * That lane's district usually no longer fits and the ring gets a plain opening there instead. Returns the skyway
 * corridor (kept clear of pocket cover).
 */
export function overlookStage(g: PocketGen, seed: number): Corridors {
  const r = mulberry32((seed ^ 0x3c6ef372) >>> 0);
  const gates = Object.keys(AXIS) as GateId[];
  const start = Math.floor(r() * gates.length);
  for (let i = 0; i < gates.length; i++) {
    const gate = gates[(start + i) % gates.length];
    const side = r() < 0.5 ? -1 : 1;
    const a = placeDeck(g, r, gate, side, null);
    if (!a) continue;
    const b = placeDeck(g, r, gate, -side, a);
    if (!b) {
      // No twin: take the lone deck back so it does not crowd this lane's district.
      g.placed.splice(g.placed.findIndex((p) => p.boxes[0] === a.deck), 1);
      continue;
    }
    const A = a.deck;
    const B = b.deck;
    return [{ x0: Math.min(A.min[0], B.min[0]), z0: Math.min(A.min[2], B.min[2]), x1: Math.max(A.max[0], B.max[0]), z1: Math.max(A.max[2], B.max[2]) }];
  }
  return [];
}

/** Combat pockets along each approach and cover in the inner diagonals (after the districts). */
export function laneScatterStage(g: PocketGen, seed: number, corridors: Corridors): void {
  const r = mulberry32((seed ^ 0x1f83d9ab) >>> 0);
  const rand = (a: number, b: number) => a + (b - a) * r();
  const { H, plaza, placed, free } = g;
  const gates = Object.keys(AXIS) as GateId[];
  const inner = plaza + 5;
  const outer = H - POCKETS.mouth;
  const inCorridor = (q: Piece['rect']) => corridors.some((c) => q.x0 < c.x1 + 1 && q.x1 > c.x0 - 1 && q.z0 < c.z1 + 1 && q.z1 > c.z0 - 1);
  const push = (p: Piece): boolean => {
    if (inCorridor(p.rect) || !free(p.rect)) return false;
    placed.push(p);
    return true;
  };
  for (const gate of gates) {
    const alongX = AXIS[gate].x !== 0;
    // A single overlook beside the district where one fits.
    placeDeck(g, r, gate, r() < 0.5 ? -1 : 1, null);
    // Combat pockets: alternating sides along the approach. A station whose spot is taken (usually by the lane
    // district) moves its centre along the lane and further out until a piece fits.
    let side = r() < 0.5 ? -1 : 1;
    for (const f of POCKETS.stations) {
      side = -side;
      const want = POCKETS.pocketPieces[0] + Math.floor(r() * (POCKETS.pocketPieces[1] - POCKETS.pocketPieces[0] + 1));
      let centre = { x: 0, z: 0 };
      for (let n = 0, attempts = 0; n < want && attempts < 60; attempts++) {
        if (attempts % 10 === 0 && n === 0) {
          const spread = attempts / 60;
          const along = inner + (outer - inner) * Math.min(1, Math.max(0, f + rand(-0.1 - spread * 0.3, 0.1 + spread * 0.3)));
          centre = onAxis(gate, along, side * rand(POCKETS.pocketLateral[0], POCKETS.pocketLateral[1] + spread * 10));
        }
        const a = r() * Math.PI * 2;
        const rad = r() * POCKETS.pocketRadius;
        const x = centre.x + Math.cos(a) * rad;
        const z = centre.z + Math.sin(a) * rad;
        let b: Box;
        if (r() < 0.45) {
          const s = 2.5;
          b = { min: [x - s / 2, 0, z - s / 2], max: [x + s / 2, rand(3.8, 6.5), z + s / 2], kind: 'block' };
        } else {
          // A short wall facing the lane (its long side across the approach direction).
          const long = rand(4.5, 8);
          const short = rand(2.2, 3.4);
          const w = alongX ? short : long;
          const dd = alongX ? long : short;
          b = { min: [x - w / 2, 0, z - dd / 2], max: [x + w / 2, rand(3.2, 4.8), z + dd / 2], kind: 'block' };
        }
        if (push({ rect: rectOf(b), boxes: [b], ramps: [], tag: 'block' })) n++;
      }
    }
  }

  // Top-up: an approach still short of cover (district and pockets crowded each other out) gets pillars beside
  // its axis until it has a handful.
  // Only compact pieces near the axis count: deck and ring-wall centres sit too far out to shelter the lane.
  const coverKinds = new Set(['block', 'container']);
  // Top-up barricades count too once placed (they are barriers, see below).
  const topUps = new Set<Box>();
  for (const gate of gates) {
    const d = AXIS[gate];
    const near = (b: Box) => {
      const cx = (b.min[0] + b.max[0]) / 2;
      const cz = (b.min[2] + b.max[2]) / 2;
      const along = cx * d.x + cz * d.z;
      const lateral = Math.abs(cx * d.z + cz * d.x);
      return along > inner - 4 && along < outer + 4 && lateral < 10;
    };
    let have = placed.reduce((n, p) => n + p.boxes.filter((b) => (coverKinds.has(b.kind ?? '') || topUps.has(b)) && near(b)).length, 0);
    for (let tries = 0; have < 3 && tries < 40; tries++) {
      // Low barricades (2-2.6 m): they may stand under a skyway (decks are 4-5 m; the skyway stage only refuses
      // pieces taller than the deck minus 0.7 m), so the bridge lane gets cover too.
      const c = onAxis(gate, rand(inner - 4, outer + 4), (r() < 0.5 ? -1 : 1) * rand(4, 9));
      // Concrete barrier pieces (0.9 m, the district wall section), not blocks: a 2 m "block" dresses as a squat plant.
      const long = rand(3.5, 5.5);
      const w = d.x ? 0.9 : long;
      const dd = d.x ? long : 0.9;
      const b: Box = { min: [c.x - w / 2, 0, c.z - dd / 2], max: [c.x + w / 2, rand(2, 2.6), c.z + dd / 2], kind: 'barrier' };
      if (free(rectOf(b))) {
        placed.push({ rect: rectOf(b), boxes: [b], ramps: [], tag: 'barricade' });
        topUps.add(b);
        have++;
      }
    }
  }

  // Inner diagonals: a few cover blocks between neighbouring lanes, inside the fighting radius.
  const extra = 3 + Math.floor(r() * 3);
  for (let n = 0, attempts = 0; n < extra && attempts < 60; attempts++) {
    const q = Math.floor(r() * 4);
    const ang = Math.PI / 4 + (q * Math.PI) / 2 + rand(-0.25, 0.25);
    const dist = rand(inner + 4, Math.min(H * 0.62, outer));
    const x = Math.cos(ang) * dist;
    const z = Math.sin(ang) * dist;
    const long = rand(5, 10);
    const short = rand(3, 5);
    const ax = r() < 0.5;
    const b: Box = { min: [x - (ax ? long : short) / 2, 0, z - (ax ? short : long) / 2], max: [x + (ax ? long : short) / 2, rand(3.6, 5.4), z + (ax ? short : long) / 2], kind: 'block' };
    if (push({ rect: rectOf(b), boxes: [b], ramps: [], tag: 'block' })) n++;
  }
}
