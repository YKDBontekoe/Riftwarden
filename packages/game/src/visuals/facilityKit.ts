import { type Material } from '@babylonjs/core/Materials/material';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { CreateCylinderVertexData } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateTube } from '@babylonjs/core/Meshes/Builders/tubeBuilder';
import { type Scene } from '@babylonjs/core/scene';
import { beveledBoxData } from './bevel';
import { concatData } from './geomBatch';
import { boxProjectUVs } from './uv';

/**
 * Batched static geometry for the facility (exterior megastructures, wall facades, wreckage).
 * Pieces are authored in a local frame (`at(x, z, yaw)`), transformed into world space as vertex data and merged once
 * per (material, group): a group is a sector side, so each side's structures cull together. Nothing is pickable unless
 * the batch is asked for a surface tag; nothing gets physics.
 */
export class FacilityKit {
  private batches = new Map<string, { mat: Material; group: string; tile: number; surface: string | null; data: VertexData[] }>();
  private frame = Matrix.Identity();
  private group = 'all';
  /** Box-projection tile (m) for pieces that do not give one: megastructures read at 10 m+ panel scale. */
  tile = 4;
  readonly meshes: Mesh[] = [];

  constructor(private scene: Scene) {}

  /** Set the local frame: origin (x, y, z) and yaw (Babylon: +yaw turns +z toward +x). */
  at(x: number, y: number, z: number, yaw: number, group = this.group, tile = 4): this {
    this.tile = tile;
    this.frame = Matrix.Compose(Vector3.One(), Quaternion.RotationYawPitchRoll(yaw, 0, 0), new Vector3(x, y, z));
    this.group = group;
    return this;
  }

  /** World position of a local point under the current frame. */
  world(x: number, y: number, z: number): Vector3 {
    return Vector3.TransformCoordinates(new Vector3(x, y, z), this.frame);
  }

  private push(vd: VertexData, local: Matrix, mat: Material, tile: number, surface: string | null): void {
    vd.transform(local.multiply(this.frame));
    const key = `${mat.name}|${this.group}|${tile}|${surface ?? '-'}`;
    let b = this.batches.get(key);
    if (!b) this.batches.set(key, (b = { mat, group: this.group, tile, surface, data: [] }));
    b.data.push(vd);
  }

  /** Bevelled box by local min/max corners. */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, mat: Material, opts: { bevel?: number; tile?: number; surface?: string | null } = {}): void {
    const w = Math.abs(x1 - x0), h = Math.abs(y1 - y0), d = Math.abs(z1 - z0);
    if (w < 1e-3 || h < 1e-3 || d < 1e-3) return;
    const bevel = opts.bevel ?? Math.min(0.08, Math.min(w, h, d) * 0.2);
    this.push(beveledBoxData(w, h, d, bevel), Matrix.Translation((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), mat, opts.tile ?? this.tile, opts.surface ?? null);
  }

  /** Box of size (w, h, d) centred at local (x, y, z), rotated by yaw/pitch/roll about its own centre. */
  rbox(x: number, y: number, z: number, w: number, h: number, d: number, yaw: number, pitch: number, roll: number, mat: Material, tile = this.tile): void {
    if (w < 1e-3 || h < 1e-3 || d < 1e-3) return;
    const m = Matrix.Compose(Vector3.One(), Quaternion.RotationYawPitchRoll(yaw, pitch, roll), new Vector3(x, y, z));
    this.push(beveledBoxData(w, h, d, Math.min(0.06, Math.min(w, h, d) * 0.2)), m, mat, tile, null);
  }

  /** Vertical cylinder (or cone when the diameters differ) from y0 to y1 at local (x, z). */
  cyl(x: number, z: number, y0: number, y1: number, dBottom: number, mat: Material, opts: { dTop?: number; tess?: number; tile?: number } = {}): void {
    const vd = CreateCylinderVertexData({ height: y1 - y0, diameterBottom: dBottom, diameterTop: opts.dTop ?? dBottom, tessellation: opts.tess ?? 16 });
    this.push(vd, Matrix.Translation(x, (y0 + y1) / 2, z), mat, opts.tile ?? this.tile, null);
  }

  /** Cylinder between two local points. */
  rod(a: Vector3, b: Vector3, d: number, mat: Material, tess = 8): void {
    const len = Vector3.Distance(a, b);
    if (len < 1e-3) return;
    const dir = b.subtract(a).normalize();
    const q = new Quaternion();
    // Rotate +y onto dir.
    const up = Vector3.Up();
    const axis = Vector3.Cross(up, dir);
    const dot = Vector3.Dot(up, dir);
    if (axis.lengthSquared() < 1e-8) q.copyFrom(dot > 0 ? Quaternion.Identity() : Quaternion.RotationAxis(Vector3.Right(), Math.PI));
    else Quaternion.RotationAxisToRef(axis.normalize(), Math.acos(Math.max(-1, Math.min(1, dot))), q);
    const mid = a.add(b).scale(0.5);
    this.push(CreateCylinderVertexData({ height: len, diameter: d, tessellation: tess }), Matrix.Compose(Vector3.One(), q, mid), mat, 2, null);
  }

  /** Tube through local points (cables, conduits). */
  tube(path: Vector3[], radius: number, mat: Material, tess = 8): void {
    // The tube builder has no vertex-data form: build, extract, drop the temporary mesh.
    const m = CreateTube('facilityTube', { path, radius, tessellation: tess }, this.scene);
    const vd = VertexData.ExtractFromMesh(m);
    m.dispose();
    this.push(vd, Matrix.Identity(), mat, 2, null);
  }

  /** Arbitrary vertex data in the local frame (lathes, lofts, shards). */
  data(vd: VertexData, mat: Material, local = Matrix.Identity(), tile = this.tile): void {
    this.push(vd, local, mat, tile, null);
  }

  /** Merge every batch into one mesh per (material, group). */
  finish(opts: { receiveShadows?: boolean } = {}): Mesh[] {
    for (const [key, b] of this.batches) {
      const vd = concatData(b.data);
      const mesh = new Mesh(`facility:${key}`, this.scene);
      vd.applyToMesh(mesh);
      if (b.tile > 0) boxProjectUVs(mesh, b.tile);
      mesh.material = b.mat;
      mesh.isPickable = b.surface !== null;
      mesh.metadata = b.surface ? { surface: b.surface, impact: 'ceramic' } : null;
      mesh.receiveShadows = !!opts.receiveShadows;
      mesh.freezeWorldMatrix();
      mesh.doNotSyncBoundingInfo = true;
      this.meshes.push(mesh);
    }
    this.batches.clear();
    return this.meshes;
  }
}
