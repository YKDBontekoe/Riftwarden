import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { type Mesh } from '@babylonjs/core/Meshes/mesh';
import { type Scene } from '@babylonjs/core/scene';
import { mulberry32 } from '@riftwarden/rules/combat/damage';
import type { ArenaLayout } from '@riftwarden/rules/world/layout';
import { type Condition, type FacilityPlan, planFacility, type SectorRole, type Side } from '@riftwarden/rules/world/facilityPlan';
import { buildStructure } from './facilityExterior';
import { FacilityKit } from './facilityKit';
import { facilityMaterials, type FacilityMaterials } from './facilityMaterials';
import { type AtFn, wallFacade } from './facilityWalls';
import type { Palette } from './materials';
import { RiftCorruption } from './riftCorruption';

/**
 * The research complex (docs/systems/facility.md): one pure plan (`planFacility`) drives the exterior
 * megastructures, the sector-coloured wall facades and the breach corruption that grows with the waves.
 * `ArenaBuilder` owns it; `ArenaDressing` asks it for each wall bay's facade.
 */
export class Facility {
  readonly plan: FacilityPlan;
  readonly M: FacilityMaterials;
  private kit: FacilityKit;
  private corruption: RiftCorruption;
  private headless: boolean;

  constructor(scene: Scene, P: Palette, private L: ArenaLayout, env: number) {
    this.plan = planFacility(L);
    this.headless = scene.getEngine() instanceof NullEngine;
    this.M = facilityMaterials(scene, P, env);
    this.kit = new FacilityKit(scene);
    this.corruption = new RiftCorruption(scene, this.M, { slab: P.concrete, panel: this.M.ceramic });
  }

  roleOf(side: Side): SectorRole {
    return this.plan.sectors.find((s) => s.side === side)!.role;
  }

  /** Condition of the bay whose span contains `along` on a side (gate mouths and corners are pristine). */
  bayAt(side: Side, along: number): { condition: Condition; seed: number } {
    const bay = this.plan.bays.find((b) => b.side === side && along >= b.a0 && along < b.a1);
    return bay ?? { condition: 'pristine', seed: Math.floor(Math.abs(along) * 977) };
  }

  /** Clad one perimeter bay. `at` places flat panels in wall coordinates; `world` maps wall coordinates. */
  facade(side: Side, mid: number, at: AtFn, world: (along: number, y: number, out: number) => Vector3, yawIn: number, service = false): void {
    const bay = this.bayAt(side, mid);
    wallFacade({ at, world, yawIn, kit: this.kit.at(0, 0, 0, 0, `walls:${side}`, 3), M: this.M, rand: mulberry32(bay.seed >>> 0), beacon: (p) => this.corruption.addBeacon(p) }, mid, this.roleOf(side), bay.condition, service);
  }

  /** Exterior structures, crystals and drifting debris. Call after the wall dressing (it shares the kit). */
  build(): Mesh[] {
    if (!this.headless) {
      for (const s of this.plan.structures) {
        const group = s.kind === 'distantTower' ? 'horizon' : `exterior:${sideOf(s.x, s.z)}`;
        buildStructure({
          kit: this.kit, M: this.M,
          beacon: (p) => this.corruption.addBeacon(p),
          crystal: (p, r, h, yaw) => this.corruption.addCrystal({ x: p.x, y: p.y, z: p.z, r, h, yaw, wave: 0, seed: Math.floor((p.x * 131 + p.z * 71) * 1000) >>> 0, inside: false }),
        }, s, group);
      }
      for (const c of this.plan.crystals) this.corruption.addCrystal(c);
      for (const f of this.plan.floats) this.corruption.addFloat(f);
    }
    const meshes = this.kit.finish();
    if (!this.headless) this.corruption.finish();
    return meshes;
  }

  update(dt: number, wave: number, reduceMotion: boolean): void {
    if (!this.headless) this.corruption.update(dt, wave, reduceMotion);
  }

  /** Crystal clusters showing at the current wave (debug API, tests). */
  visibleClusters(): number {
    return this.corruption.visibleClusters();
  }

  get layoutHalf(): number {
    return this.L.half;
  }
}

function sideOf(x: number, z: number): Side {
  return Math.abs(x) > Math.abs(z) ? (x > 0 ? 'east' : 'west') : z > 0 ? 'north' : 'south';
}
