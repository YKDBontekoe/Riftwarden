import { type Material } from '@babylonjs/core/Materials/material';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Condition, SectorRole } from '@riftwarden/rules/world/facilityPlan';
import type { FacilityKit } from './facilityKit';
import type { FacilityMaterials } from './facilityMaterials';

/**
 * One perimeter bay's facade (docs/systems/facility.md): the retaining wall is clad like the rest of the complex,
 * and the cladding shows how close the bay was to the breach. Placed in wall coordinates: `along` the wall, `y` up,
 * `out` from the inner face toward the arena. Flat panels go through `at` (merged into the arena's pickable wall
 * batches, shots spark on them); loose, hanging and drifting pieces go through the facility kit (visual only).
 *
 * Bay span: `mid` +- 2.55 m between the buttresses, y 1.15 (above the kick plate) to 6.65 (below the pipe run).
 */
export type AtFn = (along: number, y: number, out: number, ha: number, hy: number, ho: number, mat: Material, surface?: string | null) => void;

export interface FacadeCtx {
  at: AtFn;
  /** World point of wall coordinates. */
  world(along: number, y: number, out: number): Vector3;
  /** Yaw that turns a kit piece's +z toward the arena. */
  yawIn: number;
  kit: FacilityKit;
  M: FacilityMaterials;
  rand: () => number;
  beacon(p: Vector3): void;
}

const HA = 2.55;
const Y0 = 1.15;
const Y1 = 6.65;
const COLS = 2;

export function wallFacade(c: FacadeCtx, mid: number, role: SectorRole, condition: Condition, service = false): void {
  const { at, M, rand } = c;
  // Frame behind the cladding (shows in the seams and wherever a panel is gone). Skipped where the bay collapsed.
  if (condition !== 'collapsed') at(mid, (Y0 + Y1) / 2, 0.035, HA, (Y1 - Y0) / 2, 0.035, M.frame, 'wall');
  // Kick band: dark louvred service panel along the foot of the bay.
  if (condition !== 'collapsed') {
    at(mid, Y0 + 0.55, 0.095, HA - 0.06, 0.52, 0.025, M.frame, 'wall');
    for (let k = 0; k < 5; k++) at(mid + (k % 2 ? 0.6 : -0.6), Y0 + 0.2 + k * 0.17, 0.13, 0.95, 0.03, 0.012, M.frame);
  }
  // Cladding: two rows of two panels (the upper row stands a little prouder), a recessed light cavity between.
  const cw = (HA * 2 - 0.1) / COLS;
  const rows = [
    { y0: Y0 + 1.15, y1: 4.5, proud: 0.115 },
    { y0: 4.86, y1: Y1, proud: 0.128 },
  ];
  const panels: { a: number; y: number; hy: number; proud: number }[] = [];
  rows.forEach((r, row) => {
    for (let col = 0; col < COLS; col++) {
      panels.push({ a: mid - HA + 0.05 + cw * (col + 0.5), y: (r.y0 + r.y1) / 2, hy: (r.y1 - r.y0) / 2 - 0.035, proud: r.proud + ((row + col) % 2) * 0.006 });
    }
  });
  const missing = new Set<number>();
  if (condition === 'damaged') for (let k = 0; k < 2; k++) missing.add(Math.floor(rand() * panels.length));
  if (condition === 'collapsed') for (let k = 0; k < panels.length; k++) if (rand() < 0.8) missing.add(k);
  if (condition === 'corrupted') for (let k = 0; k < panels.length; k++) if (rand() < 0.5) missing.add(k);
  panels.forEach((p, k) => {
    const { a, y, hy, proud } = p;
    if (!missing.has(k)) {
      // A service bay is dark plate with a hatch; the rest is ceramic with a reveal line a third of the way up.
      const mat = service ? M.frame : M.panel;
      at(a, y, proud, cw / 2 - 0.04, hy, 0.045, mat, 'wall');
      if (service && k < COLS) {
        at(a, y - hy * 0.1, proud + 0.05, cw / 2 - 0.4, hy * 0.62, 0.008, M.panel);
        at(a + cw / 2 - 0.55, y + hy * 0.3, proud + 0.06, 0.08, 0.16, 0.012, M.hazard);
      } else if (!service) at(a, y - hy * 0.36, proud + 0.046, cw / 2 - 0.14, 0.018, 0.004, M.frame);
      return;
    }
    if (condition === 'damaged' || condition === 'collapsed') {
      // Exposed services behind a missing panel: conduit and a cable loom.
      if (condition === 'damaged') {
        at(a, y + hy * 0.36, 0.11, cw / 2 - 0.15, 0.07, 0.04, M.rebar);
        at(a, y - hy * 0.4, 0.1, cw / 2 - 0.2, 0.045, 0.035, M.frame);
      }
      // The panel itself: hanging from one corner, or fallen flat at the wall foot.
      if (rand() < 0.5 && k >= COLS) {
        const q = c.world(a + (rand() - 0.5) * 0.4, y - hy * 0.5, 0.32);
        c.kit.rbox(q.x, q.y, q.z, cw - 0.1, hy * 2, 0.09, c.yawIn, 0.18 + rand() * 0.2, (rand() - 0.5) * 0.9, M.panel);
      } else {
        const q = c.world(a + (rand() - 0.5), 0.09 + rand() * 0.05, 0.55 + rand() * 0.25);
        c.kit.rbox(q.x, q.y, q.z, cw - 0.1, 0.09, hy * 2, c.yawIn + (rand() - 0.5) * 0.5, (rand() - 0.5) * 0.12, (rand() - 0.5) * 0.1, M.panel);
      }
    } else if (condition === 'corrupted') {
      // Torn off and held in the air a little way from the wall, slightly turned.
      const q = c.world(a, y + 0.2 + rand() * 0.4, 0.45 + rand() * 0.6);
      c.kit.rbox(q.x, q.y, q.z, cw - 0.1, hy * 2, 0.09, c.yawIn + (rand() - 0.5) * 0.4, (rand() - 0.5) * 0.35, (rand() - 0.5) * 0.4, M.panel);
    }
  });
  // Light cavity between the rows: dark recess, the sector strip set into it (dark where the bay failed).
  if (condition === 'pristine' || condition === 'damaged') {
    at(mid, 4.68, 0.07, HA - 0.08, 0.13, 0.02, M.frame);
    at(mid, 4.68, 0.1, HA - 0.2, 0.035, 0.012, condition === 'pristine' ? M.strip[role] : M.frame);
  }
  // Sector ID plate on the kick band.
  if (condition === 'pristine' || condition === 'damaged') at(mid - HA + 0.55, Y0 + 0.85, 0.135, 0.32, 0.11, 0.015, M.hazard);
  if (condition === 'damaged' && rand() < 0.6) c.beacon(c.world(mid + HA - 0.5, Y1 - 0.3, 0.35));
  if (condition === 'collapsed') {
    // Reinforcement exposed where the cladding and the wall skin came away: a jagged grid of bars.
    const left = mid - HA + 0.4 + rand() * 0.6;
    const right = mid + HA - 0.4 - rand() * 0.6;
    for (let a = left; a <= right; a += 0.36) {
      const top = Y1 - rand() * 2.2;
      const bottom = Y0 + rand() * 1.3;
      at(a, (top + bottom) / 2, 0.06, 0.022, (top - bottom) / 2, 0.022, M.rebar);
      if (rand() < 0.35) {
        // A bar bent out of the wall.
        const p0 = c.world(a, top, 0.06);
        const p1 = c.world(a + (rand() - 0.5) * 0.6, top + 0.3 + rand() * 0.5, 0.5 + rand() * 0.5);
        c.kit.rod(p0, p1, 0.045, M.rebar, 4);
      }
    }
    for (let y = Y0 + 0.5; y < Y1 - 0.3; y += 0.42) {
      const a0 = left + rand() * 0.8;
      const a1 = right - rand() * 0.8;
      at((a0 + a1) / 2, y, 0.1, (a1 - a0) / 2, 0.022, 0.022, M.rebar);
    }
    // Scorch: a dark, rough spall face behind the bars.
    at(mid, (Y0 + Y1) / 2, 0.012, HA - 0.25, (Y1 - Y0) / 2 - 0.3, 0.012, M.frame);
    // A torn cable hanging out of the cable gallery above.
    const top = c.world(mid + (rand() - 0.5) * 2, Y1 + 0.4, 0.3);
    c.kit.tube([top, top.add(new Vector3(0, -1.6, 0)).add(dirIn(c, 0.25)), top.add(new Vector3(0, -2.9, 0)).add(dirIn(c, 0.1))], 0.04, M.frame, 5);
  }
  if (condition === 'corrupted') {
    // Fracture seams in the wall skin, glowing with breach energy.
    let a = mid - HA * 0.8 + rand() * 0.6;
    let y = Y0 + rand() * 1.5;
    for (let k = 0; k < 7 && y < Y1 + 1.5; k++) {
      const a2 = a + (rand() - 0.35) * 1.1;
      const y2 = y + 0.5 + rand() * 0.7;
      c.kit.rod(c.world(a, y, 0.05), c.world(a2, y2, 0.05), 0.06, M.breach, 4);
      if (rand() < 0.45) c.kit.rod(c.world(a2, y2, 0.05), c.world(a2 + (rand() - 0.5) * 0.9, y2 + (rand() - 0.6) * 0.8, 0.05), 0.04, M.breach, 4);
      a = a2;
      y = y2;
    }
  }
}

function dirIn(c: FacadeCtx, k: number): Vector3 {
  return new Vector3(Math.sin(c.yawIn) * k, 0, Math.cos(c.yawIn) * k);
}
