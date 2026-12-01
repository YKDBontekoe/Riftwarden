import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { type Material } from '@babylonjs/core/Materials/material';
import type { Structure } from '@riftwarden/rules/world/facilityPlan';
import { mulberry32 } from '@riftwarden/rules/combat/damage';
import type { FacilityKit } from './facilityKit';
import type { FacilityMaterials } from './facilityMaterials';
import { smoothLatheData } from './sculpt';

/**
 * Exterior megastructures of the research complex (docs/systems/facility.md). Each builder works in the structure's
 * local frame: origin at the footprint centre on the ground, +z toward the arena. Everything is visual only and
 * outside the playable walls; tall pieces sit far enough back that they rise above the 9 m wall line from the yard.
 * Conditions: pristine (lit, complete), damaged (dark floors, missing panels, emergency beacons), collapsed (sheared
 * tops, exposed slabs and rebar, debris at the foot), corrupted (breach energy and crystals take over).
 */
export interface ExteriorHost {
  kit: FacilityKit;
  M: FacilityMaterials;
  /** Emergency beacons (world positions) for the flashing light pass. */
  beacon(p: Vector3): void;
  /** Breach crystal growing out of a structure (world position, radius, height, splay direction). */
  crystal(p: Vector3, r: number, h: number, yaw: number): void;
}

type Rand = () => number;

export function buildStructure(host: ExteriorHost, s: Structure, group: string): void {
  host.kit.at(s.x, 0, s.z, s.yaw, group, s.kind === 'distantTower' || s.kind === 'accelerator' ? 24 : 10);
  const rand = mulberry32(s.seed >>> 0);
  switch (s.kind) {
    case 'researchBlock': researchBlock(host, s, rand); break;
    case 'containmentSpire': containmentSpire(host, s, rand); break;
    case 'turbineHall': turbineHall(host, s, rand); break;
    case 'watchtower': watchtower(host, s, rand); break;
    case 'bunker': bunker(host, s, rand); break;
    case 'conduitPylon': conduitPylon(host, s, rand); break;
    case 'skybridge': skybridge(host, s, rand); break;
    case 'distantTower': distantTower(host, s, rand); break;
    case 'accelerator': accelerator(host, s, rand); break;
  }
}

// ---------------------------------------------------------------- shared pieces

/**
 * One storey band of a facade along local x at depth z (facing +z): slab edge, recessed glazing, window light, fins.
 * `lit` = 0 dark .. 1 fully lit; `broken` cuts the band short from one end (sheared floor, rebar stubs).
 */
function storey(host: ExteriorHost, x0: number, x1: number, y: number, h: number, z: number, lit: number, finStep: number, rand: Rand, broken = 0, warm = false): void {
  const { kit, M } = host;
  const cut = broken > 0 ? (x1 - x0) * broken : 0;
  const e1 = x1 - cut;
  // Slab: ceramic edge band, proud of the glazing.
  kit.box(x0, y, z - 0.9, e1, y + 0.65, z + 0.35, M.ceramic);
  // Glazing recessed 0.5 m behind the slab edge.
  kit.box(x0 + 0.05, y + 0.65, z - 1.2, e1 - 0.05, y + h, z - 0.5, M.glass);
  if (lit > 0) {
    // Light only in stretches (rooms), so floors never read as solid neon bands.
    let a = x0 + 0.3;
    while (a < e1 - 1) {
      const len = 3 + rand() * 9;
      const b = Math.min(e1 - 0.3, a + len);
      if (rand() < lit) kit.box(a, y + 0.85, z - 0.49, b, y + h - 0.25, z - 0.47, warm ? M.warmWindows : M.windows, { bevel: 0, tile: 0 });
      a = b + 0.6 + rand() * 4;
    }
  }
  // Vertical fins (ceramic) carry the facade rhythm.
  for (let x = x0 + finStep / 2; x < e1 - 0.2; x += finStep) kit.box(x - 0.14, y + 0.6, z - 0.5, x + 0.14, y + h, z + 0.15, M.ceramic, { bevel: 0.04 });
  if (cut > 0) {
    // Sheared end: rebar sprouting from the slab, a hanging slab piece.
    for (let k = 0; k < 6; k++) {
      const p = new Vector3(e1, y + 0.15 + (k % 2) * 0.35, z - 0.8 + k * 0.2);
      host.kit.rod(p, p.add(new Vector3(0.6 + rand() * 1.4, (rand() - 0.6) * 0.9, (rand() - 0.5) * 0.4)), 0.07, M.rebar, 5);
    }
    if (rand() < 0.6) kit.rbox(e1 + 1.3, y - 1.2, z - 0.3, 3.2, 0.5, 1.3, 0, 0, -0.9 - rand() * 0.4, M.concrete);
  }
}

/** Debris at the foot of a damaged structure: slabs, beams and a mound, along local x at depth z. */
function debrisField(host: ExteriorHost, x0: number, x1: number, z: number, count: number, rand: Rand): void {
  const { kit, M } = host;
  for (let i = 0; i < count; i++) {
    const x = x0 + rand() * (x1 - x0);
    const zz = z + (rand() - 0.2) * 6;
    const w = 1.5 + rand() * 4;
    kit.rbox(x, 0.3 + rand() * 0.6, zz, w, 0.45 + rand() * 0.4, 1 + rand() * 2.5, rand() * Math.PI, (rand() - 0.5) * 0.5, (rand() - 0.5) * 0.7, rand() < 0.7 ? M.concrete : M.ceramic);
  }
  // A mound under the slabs.
  kit.data(smoothLatheData([[0.01, 1.6], [2.2, 1.2], [4.4, 0.4], [5.2, 0]], 10), M.concrete, Matrix.Translation((x0 + x1) / 2, 0, z));
}

/** Ring of chunky segments around local (cx, y, cz): `gaps` segments are left out (broken containment). */
function segmentRing(host: ExteriorHost, cx: number, y: number, cz: number, radius: number, thick: number, height: number, count: number, mat: Material, opts: { gaps?: Set<number>; tilt?: number; sag?: number } = {}): void {
  const { kit } = host;
  const step = (Math.PI * 2) / count;
  const chord = 2 * radius * Math.sin(step / 2) * 0.97;
  for (let i = 0; i < count; i++) {
    if (opts.gaps?.has(i)) continue;
    const t = (i + 0.5) * step;
    const tilt = opts.tilt ?? 0;
    // Tilted ring: rise with sin(t) about the local x axis; broken segments sag outward.
    const yy = y + Math.cos(t) * radius * Math.sin(tilt) + (opts.sag && i % 3 === 0 ? -opts.sag : 0);
    const r = radius * Math.cos(tilt * Math.abs(Math.cos(t)) * 0.2);
    kit.rbox(cx + Math.sin(t) * r, yy, cz + Math.cos(t) * r, chord, height, thick, t, 0, 0, mat);
  }
}

// ---------------------------------------------------------------- research wing

function researchBlock(host: ExteriorHost, s: Structure, rand: Rand): void {
  const { kit, M } = host;
  const { w, d, h } = s;
  const floor = 4.2;
  const tiers = 3;
  const collapsed = s.condition === 'collapsed';
  const damaged = s.condition === 'damaged' || collapsed;
  // Plinth: dark frame base with a loading bay.
  kit.box(-w / 2 - 0.6, 0, -d / 2 - 0.6, w / 2 + 0.6, 1.2, d / 2 + 0.6, M.frame);
  let top = 1.2;
  for (let t = 0; t < tiers; t++) {
    const tw = w * (1 - t * 0.16);
    const td = d * (1 - t * 0.22);
    const shift = t * d * 0.08; // tiers step back from the arena
    const floors = Math.max(1, Math.round((h / tiers) / floor));
    if (collapsed && t === tiers - 1) break;
    const zc = -shift;
    // Core volume (frame) behind the facade.
    const coreTop = top + floors * floor;
    kit.box(-tw / 2, top, zc - td / 2, tw / 2, coreTop, zc + td / 2 - 1.2, M.frame);
    for (let f = 0; f < floors; f++) {
      const y = top + f * floor;
      // Collapse shears the upper floors of the second tier on one side.
      const broken = collapsed && t === 1 ? Math.min(0.7, 0.2 + f * 0.18) : 0;
      const lit = s.condition === 'pristine' ? 0.7 : damaged ? (rand() < 0.5 ? 0 : 0.25) : 0.45;
      storey(host, -tw / 2, tw / 2, y, floor - 0.65, zc + td / 2, lit, 3, rand, broken, s.sector === 'industry');
      // Side returns: ceramic cladding with a single lit slot.
      kit.box(-tw / 2 - 0.35, y, zc - td / 2, -tw / 2, y + floor, zc + td / 2 - 0.4, M.ceramic);
      if (!broken) kit.box(tw / 2, y, zc - td / 2, tw / 2 + 0.35, y + floor, zc + td / 2 - 0.4, M.ceramic);
    }
    top = coreTop;
    // Parapet with a light strip on each tier (cool for labs, sector colour otherwise).
    if (!(collapsed && t === 1)) {
      kit.box(-tw / 2 - 0.4, top, zc - td / 2 - 0.4, tw / 2 + 0.4, top + 0.9, zc + td / 2 + 0.4, M.ceramic);
      kit.box(-tw / 2 - 0.42, top + 0.55, zc + td / 2 + 0.38, tw / 2 + 0.42, top + 0.68, zc + td / 2 + 0.43, M.strip[s.sector], { bevel: 0, tile: 0 });
    }
  }
  if (!collapsed) {
    // Roof plant: cooling cells, an antenna mast and an aviation light.
    const rw = w * 0.6;
    for (let i = 0; i < 3; i++) {
      const x = -rw / 2 + (i + 0.5) * (rw / 3);
      kit.box(x - 2, top + 0.9, -d * 0.3, x + 2, top + 3.2, -d * 0.3 + 3.6, M.frame);
      kit.cyl(x, -d * 0.3 + 1.8, top + 3.2, top + 3.5, 3.2, M.ceramic, { tess: 20 });
    }
    kit.cyl(w * 0.32, -d * 0.2, top + 0.9, top + 14, 0.35, M.frame, { dTop: 0.12, tess: 8 });
    kit.cyl(w * 0.32, -d * 0.2, top + 14, top + 14.5, 0.5, M.aviation, { tess: 8, tile: 0 });
  } else {
    // Exposed floor slab where the top tier fell: jagged slab edges and a column stump field.
    for (let i = 0; i < 6; i++) {
      const x = (rand() - 0.5) * w * 0.7;
      const z = (rand() - 0.5) * d * 0.5;
      kit.box(x - 0.35, top, z - 0.35, x + 0.35, top + 1 + rand() * 3, z + 0.35, M.concrete);
    }
    debrisField(host, -w / 2, w / 2, d / 2 + 4, 12, rand);
  }
  if (damaged) {
    host.beacon(kit.world(-w / 2 + 1, 2.4, d / 2 + 0.7));
    host.beacon(kit.world(w / 2 - 1, top + 1.2, 0));
  }
  if (s.condition === 'corrupted' || s.sector === 'containment') {
    host.crystal(kit.world(w * 0.3, top, 0), 2.4, 7, s.yaw);
    host.crystal(kit.world(-w / 2, 1.2, d / 2), 2, 5, s.yaw + 0.6);
  }
}

// ---------------------------------------------------------------- signature landmark: the containment spire

/**
 * The breach epicentre. An octagonal plinth, four buttress legs carrying stacked containment rings around a dark core,
 * the core split open two thirds of the way up with breach energy pouring out of the seam, the upper rings knocked
 * askew and broken, and crystal growth erupting from the fracture. Readable from anywhere in the yard.
 */
function containmentSpire(host: ExteriorHost, s: Structure, rand: Rand): void {
  const { kit, M } = host;
  const H = s.h;
  // Plinth: two octagonal steps.
  kit.data(smoothLatheData([[0.01, 5.2], [15, 5.2], [15, 3], [17, 3], [17, 0], [0.01, 0]], 8), M.frame);
  kit.data(smoothLatheData([[15.2, 5], [15.2, 3.2], [16.9, 3.2], [16.9, 3.0]], 8), M.ceramic);
  // Core: dark column with ceramic collars, split at the fracture height.
  const crack = H * 0.62;
  kit.cyl(0, 0, 5, crack, 8.4, M.frame, { dTop: 7.6, tess: 12 });
  for (let y = 9; y < crack - 2; y += 7) kit.cyl(0, 0, y, y + 1.4, 9.2, M.ceramic, { tess: 12 });
  // Breach seams running up the core (violet, the only strong emissive on the structure).
  for (let k = 0; k < 4; k++) {
    const t = (k / 4) * Math.PI * 2 + 0.4;
    let y = 6 + rand() * 6;
    let a = t;
    while (y < crack) {
      const y2 = Math.min(crack, y + 2 + rand() * 4);
      const a2 = a + (rand() - 0.5) * 0.35;
      kit.rod(new Vector3(Math.sin(a) * 4.05, y, Math.cos(a) * 4.05), new Vector3(Math.sin(a2) * 3.95, y2, Math.cos(a2) * 3.95), 0.32, M.breach, 4);
      y = y2;
      a = a2;
    }
  }
  // Shattered upper core: broken column stubs leaning outward.
  for (let k = 0; k < 7; k++) {
    const t = (k / 7) * Math.PI * 2;
    const len = 4 + rand() * 9;
    kit.rbox(Math.sin(t) * 2.6, crack + len / 2 - 1, Math.cos(t) * 2.6, 2.2, len, 1.6, t, 0.25 + rand() * 0.3, 0, M.frame);
  }
  // Four buttress legs to the first ring.
  const ringY = [14, 26, 38, crack + 8];
  for (let k = 0; k < 4; k++) {
    const t = (k / 4) * Math.PI * 2 + Math.PI / 4;
    const foot = new Vector3(Math.sin(t) * 15.5, 5, Math.cos(t) * 15.5);
    const head = new Vector3(Math.sin(t) * 12.4, ringY[1], Math.cos(t) * 12.4);
    kit.rod(foot, head, 1.6, M.frame, 6);
    kit.rod(foot.add(new Vector3(0, 0.6, 0)), head.add(new Vector3(0, -0.5, 0)), 1.9, M.ceramic, 6);
    // Spokes from each ring to the core.
    for (const y of ringY.slice(0, 2)) kit.rod(new Vector3(Math.sin(t) * 12, y, Math.cos(t) * 12), new Vector3(Math.sin(t) * 4.2, y, Math.cos(t) * 4.2), 0.7, M.frame, 6);
  }
  // Containment rings: intact low, failing high (gaps, tilt, sag).
  segmentRing(host, 0, ringY[0], 0, 12.5, 2.2, 2.4, 20, M.ceramic);
  segmentRing(host, 0, ringY[0] + 1.3, 0, 12.6, 2.3, 0.3, 20, M.strip.containment);
  segmentRing(host, 0, ringY[1], 0, 12.2, 2, 2.2, 20, M.ceramic, { gaps: new Set([3, 4]) });
  segmentRing(host, 0, ringY[2], 0, 11.4, 1.8, 2, 18, M.ceramic, { gaps: new Set([1, 2, 3, 9]), tilt: 0.16, sag: 1.4 });
  segmentRing(host, 0, ringY[3], 0, 10.5, 1.6, 1.8, 16, M.frame, { gaps: new Set([0, 5, 6, 7, 12]), tilt: -0.3, sag: 2.5 });
  // Ring emitters: dark pods facing the core on the lower two rings.
  for (let k = 0; k < 8; k++) {
    const t = (k / 8) * Math.PI * 2;
    for (const y of ringY.slice(0, 2)) kit.rbox(Math.sin(t) * 10.8, y, Math.cos(t) * 10.8, 1.4, 1.8, 1.6, t, 0, 0, M.frame);
  }
  // Breach crystals erupting from the fracture and the plinth.
  host.crystal(kit.world(0, crack - 1, 0), 5, 16, s.yaw);
  for (let k = 0; k < 5; k++) {
    const t = rand() * Math.PI * 2;
    host.crystal(kit.world(Math.sin(t) * 13, 5, Math.cos(t) * 13), 2.2 + rand() * 1.5, 5 + rand() * 6, t + s.yaw);
  }
  // Service gantries at the plinth with emergency beacons: the lockdown never lifted.
  for (const side of [-1, 1]) {
    kit.box(side * 17 - 2, 0, 10, side * 17 + 2, 7, 14, M.frame);
    kit.box(side * 17 - 2.3, 7, 9.7, side * 17 + 2.3, 7.6, 14.3, M.hazard, { tile: 1.2 });
    host.beacon(kit.world(side * 17, 8.2, 12));
  }
}

// ---------------------------------------------------------------- industrial: turbine hall

function turbineHall(host: ExteriorHost, s: Structure, rand: Rand): void {
  const { kit, M } = host;
  const { w, d, h } = s;
  const damaged = s.condition !== 'pristine';
  // Hall: frame walls, ceramic upper band, sawtooth roof with north lights.
  kit.box(-w / 2, 0, -d / 2, w / 2, h - 3, d / 2, M.frame);
  kit.box(-w / 2 - 0.3, h - 5, -d / 2 - 0.3, w / 2 + 0.3, h - 2.6, d / 2 + 0.3, M.ceramic);
  const teeth = Math.max(3, Math.round(w / 7));
  for (let i = 0; i < teeth; i++) {
    const x = -w / 2 + (i + 0.5) * (w / teeth);
    if (s.condition === 'collapsed' && i % 3 === 1) continue;
    kit.rbox(x, h - 1.3, 0, w / teeth - 0.2, 3, d - 0.4, 0, 0, 0, M.frame);
    kit.box(x + w / teeth / 2 - 0.9, h - 2.6, -d / 2 + 0.6, x + w / teeth / 2 - 0.2, h + 0.1, d / 2 - 0.6, M.warmWindows, { bevel: 0, tile: 0 });
  }
  // Facade toward the arena: tall bay doors, a sodium-lit gallery band.
  for (let x = -w / 2 + 4; x < w / 2 - 3; x += 8) {
    kit.box(x - 2.6, 0, d / 2, x + 2.6, 7.5, d / 2 + 0.2, rand() < 0.35 && damaged ? M.glass : M.ceramic);
    kit.box(x - 2.8, 7.5, d / 2, x + 2.8, 7.9, d / 2 + 0.35, M.hazard, { tile: 1.2 });
  }
  kit.box(-w / 2, h - 6.2, d / 2 + 0.31, w / 2, h - 5.8, d / 2 + 0.4, M.strip.industry, { bevel: 0, tile: 0 });
  // Drum turbines along the roof (horizontal cylinders on cradles) and exhaust stacks.
  const drums = Math.max(2, Math.round(w / 14));
  for (let i = 0; i < drums; i++) {
    const x = -w / 2 + (i + 0.5) * (w / drums);
    for (const z of [-d / 4, d / 4]) kit.box(x - 2.8, h, z - 0.5, x + 2.8, h + 1.4, z + 0.5, M.frame);
    const a = new Vector3(x - 4.2, h + 3.4, 0), b = new Vector3(x + 4.2, h + 3.4, 0);
    kit.rod(a, b, 5.2, M.ceramic, 18);
    for (let k = -3; k <= 3; k += 2) kit.rod(new Vector3(x + k, h + 3.4, 0), new Vector3(x + k + 0.4, h + 3.4, 0), 5.6, M.frame, 18);
  }
  for (const x of [-w * 0.38, w * 0.38]) {
    const sh = h + 18 + rand() * 8;
    kit.box(x - 2.2, h - 3, -d / 2 + 1, x + 2.2, sh, -d / 2 + 5.4, M.frame);
    for (let y = h + 2; y < sh - 2; y += 5) kit.box(x - 2.4, y, -d / 2 + 0.8, x + 2.4, y + 1.2, -d / 2 + 5.6, M.ceramic);
    kit.box(x - 2.45, sh - 2.5, -d / 2 + 0.75, x + 2.45, sh - 2.2, -d / 2 + 5.65, M.strip.industry, { bevel: 0, tile: 0 });
    kit.cyl(x, -d / 2 + 3.2, sh, sh + 0.4, 0.6, M.aviation, { tess: 8, tile: 0 });
  }
  // Pipe racks running from the hall toward the perimeter wall.
  for (const [off, dia] of [[-4, 1.6], [-1.6, 1.1], [0.6, 0.8]] as const) {
    // Short stubs toward the yard: the hall front stands >= 7 m behind the wall, so they end outside it.
    kit.rod(new Vector3(off - w * 0.2, 9 + dia, d / 2), new Vector3(off - w * 0.2, 9 + dia, d / 2 + 4.5), dia, M.frame, 12);
  }
  if (damaged) {
    host.beacon(kit.world(-w / 2 + 2, 8.4, d / 2 + 0.5));
    host.beacon(kit.world(w / 2 - 2, h - 2, d / 2 + 0.5));
    if (s.condition === 'collapsed') debrisField(host, -w / 3, w / 3, d / 2 + 3, 9, rand);
  }
}

// ---------------------------------------------------------------- security

function watchtower(host: ExteriorHost, s: Structure, rand: Rand): void {
  const { kit, M } = host;
  const h = s.h;
  const tilt = s.condition === 'collapsed' ? 0.12 : 0;
  kit.box(-3.5, 0, -3.5, 3.5, 1.5, 3.5, M.concrete);
  // Tapered hexagonal shaft with ceramic bands.
  kit.cyl(0, 0, 1.5, h - 5, 4.6, M.frame, { dTop: 2.8, tess: 6 });
  for (let y = 4; y < h - 7; y += 6) kit.cyl(0, 0, y, y + 0.8, 4.8 - (y / h) * 1.8, M.ceramic, { tess: 6 });
  // Armoured cab: glazing band under a sloped roof, tilted when the tower is failing.
  const cab = (dy: number) => h - 5 + dy;
  kit.rbox(0, cab(1.6), tilt * 2, 7, 3.2, 7, 0, tilt, 0, M.ceramic);
  kit.rbox(0, cab(1.6), 3.55 + tilt * 2, 6.2, 1.3, 0.2, 0, tilt, 0, M.glass);
  kit.rbox(0, cab(3.5), tilt * 2.6, 8, 0.6, 8, 0, tilt, 0, M.frame);
  kit.rbox(0, cab(1.6), 3.68 + tilt * 2, 6.2, 0.15, 0.08, 0, tilt, 0, M.strip.security);
  // Searchlight housing and aviation light.
  kit.cyl(2.6, 2.6, cab(3.8), cab(4.9), 1.1, M.frame, { tess: 10 });
  kit.cyl(0, 0, cab(3.8), cab(6.5), 0.25, M.frame, { tess: 6 });
  kit.cyl(0, 0, cab(6.5), cab(6.9), 0.45, M.aviation, { tess: 8, tile: 0 });
  if (s.condition !== 'pristine') host.beacon(kit.world(0, cab(0), 3.7));
  if (s.condition === 'collapsed') debrisField(host, -4, 4, 5, 5, rand);
}

function bunker(host: ExteriorHost, s: Structure, rand: Rand): void {
  const { kit, M } = host;
  const { w, d, h } = s;
  // Battered armoured mass: stepped layers, each set back.
  for (let i = 0; i < 3; i++) {
    const inset = i * 1.6;
    kit.box(-w / 2 + inset, i * (h / 3), -d / 2 + inset * 0.5, w / 2 - inset, (i + 1) * (h / 3), d / 2 - inset, i === 1 ? M.ceramic : M.concrete);
  }
  // Blast door in a hazard frame, sealed.
  kit.box(-5, 0, d / 2 - 0.2, 5, 7.5, d / 2 + 0.6, M.frame);
  kit.box(-5.6, 7.5, d / 2 - 0.2, 5.6, 8.3, d / 2 + 0.8, M.hazard, { tile: 1.2 });
  kit.box(-0.08, 0.2, d / 2 + 0.6, 0.08, 7.3, d / 2 + 0.65, M.strip.security, { bevel: 0, tile: 0 });
  // Two defensive emplacements on the roof: turrets gone quiet.
  for (const x of [-w / 3, w / 3]) {
    kit.cyl(x, 0, h, h + 1.6, 4.4, M.frame, { tess: 12 });
    kit.rbox(x, h + 2.4, 1, 2.6, 1.6, 3.4, 0, 0, 0, M.ceramic);
    kit.rod(new Vector3(x - 0.5, h + 2.5, 2.4), new Vector3(x - 0.5, h + 2.1 - rand(), 7), 0.35, M.frame, 6);
    kit.rod(new Vector3(x + 0.5, h + 2.5, 2.4), new Vector3(x + 0.5, h + 2.3, 7), 0.35, M.frame, 6);
  }
  host.beacon(kit.world(-6.2, 6.5, d / 2 + 0.9));
  host.beacon(kit.world(6.2, 6.5, d / 2 + 0.9));
}

// ---------------------------------------------------------------- energy pylons and skybridges

/** A tall A-frame pylon. Conduits sag from its arms toward the wall top (the yard's power comes from outside). */
function conduitPylon(host: ExteriorHost, s: Structure, rand: Rand): void {
  const { kit, M } = host;
  const h = s.h;
  for (const side of [-1, 1]) {
    kit.rod(new Vector3(side * 4.5, 0, 0), new Vector3(side * 1.2, h, 0), 1.1, M.frame, 6);
    kit.box(side * 4.5 - 1.2, 0, -1.2, side * 4.5 + 1.2, 1.2, 1.2, M.concrete);
  }
  for (let y = 8; y < h - 4; y += 8) {
    const half = 4.5 - (y / h) * 3.3;
    kit.box(-half, y, -0.4, half, y + 0.7, 0.4, M.frame);
  }
  // Cross arm with insulator stacks.
  kit.box(-7, h - 2, -0.6, 7, h - 0.8, 0.6, M.ceramic);
  const dark = s.condition !== 'pristine';
  for (const x of [-6, 0, 6]) {
    kit.cyl(x, 0, h - 4.2, h - 2, 0.7, M.ceramic, { tess: 8 });
    // Conduit: sags toward the arena, glows cool (dark on the breach side, one strand still live).
    const start = new Vector3(x, h - 4.2, 0);
    const end = new Vector3(x * 0.25, 9.4, s.d);
    const path = Array.from({ length: 12 }, (_, i) => {
      const t = i / 11;
      return Vector3.Lerp(start, end, t).add(new Vector3(0, -Math.sin(t * Math.PI) * (3 + rand()), 0));
    });
    kit.tube(path, 0.16, dark && x !== 0 ? M.frame : M.strip.labs, 6);
  }
  kit.cyl(0, 0, h, h + 0.5, 0.5, M.aviation, { tess: 8, tile: 0 });
  if (dark) host.beacon(kit.world(0, h - 1.4, 0.7));
}

function skybridge(host: ExteriorHost, s: Structure, rand: Rand): void {
  const { kit, M } = host;
  const { w, h } = s;
  const collapsed = s.condition === 'collapsed';
  // End towers.
  for (const side of [-1, 1]) {
    const x = side * (w / 2);
    kit.box(x - 3, 0, -3, x + 3, h + 5, 3, M.frame);
    for (let y = 3; y < h + 4; y += 4.2) kit.box(x - 3.2, y, -3.2, x + 3.2, y + 0.6, 3.2, M.ceramic);
    kit.box(x - 3.25, h + 5, -3.25, x + 3.25, h + 5.6, 3.25, M.strip[s.sector], { bevel: 0, tile: 0 });
  }
  // Glazed deck: truss box between the towers (snapped in the middle and hanging when collapsed).
  const span = w - 6;
  const deck = (x0: number, x1: number, droop: number, pivot: number) => {
    const len = Math.abs(x1 - x0);
    const cx = (x0 + x1) / 2;
    const angle = droop * Math.sign(pivot - cx);
    kit.rbox(cx, h - Math.sin(Math.abs(droop)) * len / 2, 0, len, 0.8, 4.2, 0, 0, angle, M.ceramic);
    kit.rbox(cx, h + 1.8 - Math.sin(Math.abs(droop)) * len / 2, 0, len, 2.6, 3.6, 0, 0, angle, M.glass);
    kit.rbox(cx, h + 3.3 - Math.sin(Math.abs(droop)) * len / 2, 0, len, 0.5, 4.2, 0, 0, angle, M.ceramic);
  };
  if (!collapsed) {
    deck(-span / 2, span / 2, 0, 0);
    kit.box(-span / 2, h + 1.2, 1.79, span / 2, h + 1.35, 1.83, M.strip.labs, { bevel: 0, tile: 0 });
  } else {
    const gap = 4 + rand() * 4;
    deck(-span / 2, -gap / 2, 0.22, -span / 2);
    deck(gap / 2, span / 2, -0.35, span / 2);
    // Snapped ends: rebar and a dangling cable.
    for (const x of [-gap / 2 - 0.5, gap / 2 + 0.5]) {
      const y = h - (x < 0 ? 0.22 : 0.35) * span / 4;
      kit.tube([new Vector3(x, y, 1.5), new Vector3(x + Math.sign(x) * -0.5, y - 4, 1.4), new Vector3(x, y - 7, 1.6)], 0.08, M.frame, 5);
    }
    debrisField(host, -gap * 2, gap * 2, 0, 7, rand);
    host.beacon(kit.world(-span / 2 + 1, h + 4, 2.2));
  }
}

// ---------------------------------------------------------------- horizon

function distantTower(host: ExteriorHost, s: Structure, rand: Rand): void {
  const { kit, M } = host;
  const { w, d } = s;
  const h = s.condition === 'collapsed' ? s.h * 0.55 : s.h;
  const steps = 3 + Math.floor(rand() * 3);
  // Silhouette families: stepped slab, tapered spire with containment collars, twin blade.
  const family = Math.floor(rand() * 3);
  let y = 0;
  for (let i = 0; i < steps; i++) {
    const k = family === 1 ? 1 - i * 0.2 : 1 - i * 0.12;
    const sh = (h / steps) * (0.8 + rand() * 0.4);
    if (family === 2) {
      // Two blades with a lit slot between them.
      for (const side of [-1, 1]) kit.box(side * w * k * 0.08, y, -d * k / 2, side * w * k * 0.5, y + sh, d * k / 2, M.farCeramic);
      kit.box(-w * k * 0.08, y, -d * k * 0.3, w * k * 0.08, y + sh, d * k * 0.3, M.frame);
      kit.box(-0.5, y + 1, d * k * 0.3, 0.5, y + sh - 1, d * k * 0.3 + 0.2, M.strip.labs, { bevel: 0, tile: 0 });
    } else {
      kit.box(-w * k / 2, y, -d * k / 2, w * k / 2, y + sh, d * k / 2, M.farCeramic);
      // Vertical light seam up the face toward the arena.
      if (rand() < 0.6) kit.box(-0.45, y + 2, d * k / 2, 0.45, y + sh - 2, d * k / 2 + 0.25, rand() < 0.3 ? M.strip.industry : M.strip.labs, { bevel: 0, tile: 0 });
    }
    // Lit floor bands facing the arena (sparse: most of the complex is dark after the breach).
    if (rand() < 0.5) kit.box(-w * k / 2 + 1, y + sh * 0.5, d * k / 2 + 0.05, w * k / 2 - 1, y + sh * 0.5 + 1.2, d * k / 2 + 0.1, rand() < 0.3 ? M.warmWindows : M.windows, { bevel: 0, tile: 0 });
    y += sh;
    if (family === 1) kit.cyl(0, 0, y - 1.5, y + 0.5, Math.max(w, d) * k * 1.25, M.frame, { tess: 16 });
  }
  if (s.condition === 'collapsed') {
    for (let i = 0; i < 4; i++) kit.rbox((rand() - 0.5) * w * 0.6, y + 2, (rand() - 0.5) * d * 0.5, 2 + rand() * 3, 5 + rand() * 8, 2, 0, (rand() - 0.5) * 0.6, (rand() - 0.5) * 0.6, M.farCeramic);
    host.crystal(kit.world(0, y, 0), w * 0.3, 14 + rand() * 10, s.yaw);
  } else {
    const mast = 12 + rand() * 18;
    kit.cyl(0, 0, y, y + mast, 0.8, M.farCeramic, { dTop: 0.2, tess: 6 });
    kit.cyl(0, 0, y + mast, y + mast + 0.8, 1.2, M.aviation, { tess: 6, tile: 0 });
  }
}

/**
 * Horizon landmark: a dimensional accelerator ring 150 m across standing on edge, sunk into its foundations, with
 * buttress towers either side, lit field segments around the rim and one segment knocked loose. The other
 * signature silhouette besides the containment spire, across the yard from it.
 */
function accelerator(host: ExteriorHost, s: Structure, rand: Rand): void {
  const { kit, M } = host;
  const R = s.w / 2;
  const cy = s.h - R * 0.35;
  const n = 36;
  const fallen = 5 + Math.floor(rand() * 6);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n * Math.PI * 2;
    const x = Math.sin(t) * R, y = cy + Math.cos(t) * R;
    if (y < -4) continue;
    const chord = 2 * R * Math.sin(Math.PI / n) * 1.02;
    if (i === fallen) {
      // The loose segment, hanging askew below its slot.
      kit.rbox(x * 1.05, y - 9, 6, chord, 9, s.d, 0, 0.25, t + 0.5, M.farCeramic);
      continue;
    }
    // Ring segment (box rolled to the tangent) with a dark inner field coil and a lit band on alternate segments.
    kit.rbox(x, y, 0, chord, 9, s.d, 0, 0, -t, M.farCeramic);
    kit.rbox(x * 0.9, cy + Math.cos(t) * R * 0.9, 0, chord * 0.86, 3.5, s.d * 0.7, 0, 0, -t, M.frame);
    if (i % 2 === 0) kit.rbox(x * 0.94, cy + Math.cos(t) * R * 0.94, s.d * 0.36, chord * 0.7, 0.9, 0.4, 0, 0, -t, i % 6 === 0 ? M.breach : M.strip.labs, 0);
  }
  // Foundations and buttress towers.
  kit.box(-R * 0.8, 0, -s.d, R * 0.8, 10, s.d, M.frame);
  for (const side of [-1, 1]) {
    const x = side * R * 0.98;
    kit.box(x - 9, 0, -12, x + 9, cy + 6, 12, M.farCeramic);
    kit.box(x - 9.5, cy + 6, -12.5, x + 9.5, cy + 9, 12.5, M.frame);
    kit.cyl(x, 0, cy + 9, cy + 30, 1.2, M.frame, { dTop: 0.3, tess: 6 });
    kit.cyl(x, 0, cy + 30, cy + 31, 1.6, M.aviation, { tess: 6, tile: 0 });
  }
}
