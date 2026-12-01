import { type Material } from '@babylonjs/core/Materials/material';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { type Scene } from '@babylonjs/core/scene';
import { mulberry32 } from '@riftwarden/rules/combat/damage';
import { breachIntensity, type CrystalSite, type FloatSite, growth } from '@riftwarden/rules/world/facilityPlan';
import { beveledBoxData } from './bevel';
import { BREACH_COLOR, type FacilityMaterials } from './facilityMaterials';

/**
 * The breach made visible (docs/systems/facility.md): crystal clusters that sprout and grow as waves escalate, torn
 * architecture drifting in the air above the breach, emergency beacons and the violet energy pulse. Visual only:
 * no collision, never pickable, so growth can never block a lane, a tower or a shot. Growth is a pure function of
 * the plan and the wave number (`growth`), which co-op clients replicate, so every player sees the same breach.
 *
 * Cost: three thin-instanced meshes (crystals, drifting slabs, beacons). Crystal matrices are rewritten only when the
 * wave changes; the ~50 drifting pieces update one matrix buffer per frame.
 */
interface Shard {
  site: number;
  /** Full-growth transform parts. */
  pos: Vector3;
  rot: Quaternion;
  radius: number;
  height: number;
}

interface Drifter {
  site: number;
  base: Vector3;
  size: Vector3;
  phase: number;
  spin: Vector3;
  rot: Vector3;
}

export class RiftCorruption {
  private crystalMesh: Mesh | null = null;
  private crystalBuf: Float32Array = new Float32Array(0);
  private shards: Shard[] = [];
  private sites: CrystalSite[] = [];
  private drifters: Drifter[] = [];
  private driftSites: FloatSite[] = [];
  private driftMeshes: { mesh: Mesh; buf: Float32Array; items: Drifter[] }[] = [];
  private beaconMesh: Mesh | null = null;
  private wave = -1;
  private t = 0;
  private readonly tmp = Matrix.Identity();

  constructor(private scene: Scene, private M: FacilityMaterials, private floorMats: { slab: Material; panel: Material }) {}

  // ---------------------------------------------------------------- build

  addCrystal(site: CrystalSite): void {
    const index = this.sites.length;
    this.sites.push(site);
    const rand = mulberry32(site.seed >>> 0);
    const count = Math.max(3, Math.round(4 + site.r * 2.2));
    for (let i = 0; i < count; i++) {
      // The tallest shard stands near the centre; the rest splay outward and lean away from what they grew from.
      const lead = i === 0;
      const t = rand() * Math.PI * 2;
      const d = lead ? 0 : site.r * (0.25 + rand() * 0.75);
      const height = site.h * (lead ? 1 : 0.3 + rand() * 0.55);
      const radius = height * (0.12 + rand() * 0.07);
      const pos = new Vector3(site.x + Math.sin(t) * d, site.y - height * 0.08, site.z + Math.cos(t) * d);
      const outward = lead ? site.yaw : t * 0.4 + site.yaw * 0.6;
      const lean = (lead ? 0.12 : 0.3 + rand() * 0.45);
      // Lean = pitch toward `outward`: rotate about the horizontal axis perpendicular to it.
      const axis = new Vector3(Math.cos(outward), 0, -Math.sin(outward));
      const rot = Quaternion.RotationAxis(axis, lean).multiply(Quaternion.RotationAxis(Vector3.Up(), rand() * Math.PI));
      this.shards.push({ site: index, pos, rot, radius, height });
    }
  }

  addFloat(site: FloatSite): void {
    const index = this.driftSites.length;
    this.driftSites.push(site);
    const rand = mulberry32(site.seed >>> 0);
    for (let i = 0; i < site.count; i++) {
      const t = rand() * Math.PI * 2;
      const d = site.r * Math.sqrt(rand());
      const slab = rand() < 0.55;
      this.drifters.push({
        site: index,
        base: new Vector3(site.x + Math.sin(t) * d, site.y + (rand() - 0.5) * site.r * 0.8, site.z + Math.cos(t) * d),
        size: slab ? new Vector3(1.5 + rand() * 3.5, 0.4 + rand() * 0.5, 1.2 + rand() * 2.5) : new Vector3(1.2 + rand() * 1.6, 1.4 + rand() * 1.8, 0.18),
        phase: rand() * Math.PI * 2,
        spin: new Vector3((rand() - 0.5) * 0.12, (rand() - 0.5) * 0.18, (rand() - 0.5) * 0.12),
        rot: new Vector3(rand() * 6, rand() * 6, rand() * 6),
      });
      // Remember the kind through the size (thin panels are z < 0.2).
    }
  }

  /** Beacon lamp housings (unit boxes, flashed through the emergency material). */
  private beacons: Vector3[] = [];
  addBeacon(p: Vector3): void {
    this.beacons.push(p);
  }

  finish(): void {
    if (this.shards.length) {
      const mesh = new Mesh('breachCrystals', this.scene);
      shardData().applyToMesh(mesh);
      mesh.material = this.M.crystal;
      mesh.isPickable = false;
      this.crystalBuf = new Float32Array(this.shards.length * 16);
      mesh.thinInstanceSetBuffer('matrix', this.crystalBuf, 16, false);
      this.crystalMesh = mesh;
    }
    const slabs = this.drifters.filter((d) => d.size.z >= 0.2);
    const panels = this.drifters.filter((d) => d.size.z < 0.2);
    for (const [items, mat, name] of [[slabs, this.floorMats.slab, 'driftSlabs'], [panels, this.floorMats.panel, 'driftPanels']] as const) {
      if (!items.length) continue;
      const mesh = new Mesh(name, this.scene);
      beveledBoxData(1, 1, 1, 0.08).applyToMesh(mesh);
      mesh.material = mat;
      mesh.isPickable = false;
      const buf = new Float32Array(items.length * 16);
      mesh.thinInstanceSetBuffer('matrix', buf, 16, false);
      // The pieces move: keep the mesh selected instead of re-deriving bounds every frame.
      mesh.alwaysSelectAsActiveMesh = true;
      this.driftMeshes.push({ mesh, buf, items });
    }
    if (this.beacons.length) {
      const mesh = new Mesh('emergencyBeacons', this.scene);
      beveledBoxData(0.55, 0.32, 0.55, 0.06).applyToMesh(mesh);
      mesh.material = this.M.emergency;
      mesh.isPickable = false;
      const buf = new Float32Array(this.beacons.length * 16);
      this.beacons.forEach((p, i) => Matrix.TranslationToRef(p.x, p.y, p.z, this.tmp).copyToArray(buf, i * 16));
      mesh.thinInstanceSetBuffer('matrix', buf, 16, true);
      mesh.thinInstanceRefreshBoundingInfo(false);
      mesh.freezeWorldMatrix();
      this.beaconMesh = mesh;
    }
    this.setWave(0);
  }

  // ---------------------------------------------------------------- evolution

  /** Re-pose the crystals for a wave (no-op when the wave has not changed). */
  setWave(wave: number): void {
    if (wave === this.wave) return;
    this.wave = wave;
    const mesh = this.crystalMesh;
    if (!mesh) return;
    const s = new Vector3();
    this.shards.forEach((sh, i) => {
      const g = growth(this.sites[sh.site].wave, wave);
      // Height grows first, girth follows (young crystals are needles).
      s.set(sh.radius * Math.sqrt(g), sh.height * g, sh.radius * Math.sqrt(g));
      Matrix.ComposeToRef(s, sh.rot, sh.pos, this.tmp);
      this.tmp.copyToArray(this.crystalBuf, i * 16);
    });
    mesh.thinInstanceBufferUpdated('matrix');
    mesh.thinInstanceRefreshBoundingInfo(false);
  }

  /** Number of crystal clusters showing at the current wave (tests, debug). */
  visibleClusters(): number {
    return this.sites.filter((s) => growth(s.wave, this.wave) > 0).length;
  }

  update(dt: number, wave: number, reduceMotion: boolean): void {
    this.setWave(wave);
    this.t += dt;
    const t = this.t;
    const I = breachIntensity(wave);
    // Breach pulse: a slow heartbeat that quickens and brightens as the breach destabilises.
    const beat = reduceMotion ? 0.5 : 0.5 + 0.5 * Math.sin(t * (1.1 + I * 1.6));
    const k = 0.45 + I * 0.75 + beat * (0.15 + I * 0.25);
    this.M.breach.emissiveColor.copyFrom(BREACH_COLOR).scaleInPlace(k);
    this.M.crystal.emissiveColor.copyFrom(BREACH_COLOR).scaleInPlace(0.3 + k * 0.4);
    // Emergency beacons: double flash every 1.6 s (steady glow with reduced motion).
    const phase = (t % 1.6) / 1.6;
    const flash = reduceMotion ? 0.55 : phase < 0.08 || (phase > 0.16 && phase < 0.24) ? 1 : 0.06;
    this.M.emergency.emissiveColor.set(2.6 * flash, 0.85 * flash, 0.1 * flash);
    if (reduceMotion) return;
    for (const dm of this.driftMeshes) {
      dm.items.forEach((d, i) => {
        const shown = growth(this.driftSites[d.site].wave, wave);
        const bob = Math.sin(t * 0.4 + d.phase) * (0.6 + I * 0.6);
        const q = Quaternion.RotationYawPitchRoll(d.rot.y + t * d.spin.y, d.rot.x + t * d.spin.x, d.rot.z + t * d.spin.z);
        Matrix.ComposeToRef(d.size.scale(shown > 0 ? 1 : 0), q, new Vector3(d.base.x, d.base.y + bob, d.base.z), this.tmp);
        this.tmp.copyToArray(dm.buf, i * 16);
      });
      dm.mesh.thinInstanceBufferUpdated('matrix');
    }
  }

  dispose(): void {
    this.crystalMesh?.dispose();
    this.beaconMesh?.dispose();
    for (const d of this.driftMeshes) d.mesh.dispose();
  }
}

/**
 * Unit crystal shard: root at y = 0, tip at y = 1, radius 1. A hexagonal prism that tapers into an off-centre point,
 * flat shaded (separate vertices per facet). UV v runs root -> tip for the emissive gradient.
 */
export function shardData(): VertexData {
  const sides = 6;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const ring = (y: number, r: number, twist: number) => Array.from({ length: sides }, (_, i) => {
    const a = (i / sides) * Math.PI * 2 + twist;
    // Irregular facets: alternate radii so the prism is not a perfect hexagon.
    const rr = r * (i % 2 ? 0.86 : 1);
    return [Math.sin(a) * rr, y, Math.cos(a) * rr];
  });
  const base = ring(0, 1, 0);
  const shoulder = ring(0.7, 0.78, 0.08);
  const tip = [0.12, 1, -0.08];
  const quad = (a: number[], b: number[], c: number[], d: number[], va: number, vb: number) => {
    const k = pos.length / 3;
    pos.push(...a, ...b, ...c, ...d);
    uv.push(0, va, 1, va, 1, vb, 0, vb);
    // Babylon is left-handed: clockwise seen from outside.
    idx.push(k, k + 2, k + 1, k, k + 3, k + 2);
  };
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    quad(base[i], base[j], shoulder[j], shoulder[i], 0, 0.7);
    const k = pos.length / 3;
    pos.push(...shoulder[i], ...shoulder[j], ...tip);
    uv.push(0, 0.7, 1, 0.7, 0.5, 1);
    idx.push(k, k + 2, k + 1);
  }
  const vd = new VertexData();
  vd.positions = pos;
  vd.indices = idx;
  vd.uvs = uv;
  const normals: number[] = [];
  VertexData.ComputeNormals(pos, idx, normals);
  vd.normals = normals;
  return vd;
}
