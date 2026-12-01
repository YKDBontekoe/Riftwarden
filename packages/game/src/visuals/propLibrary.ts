import { type AssetContainer } from '@babylonjs/core/assetContainer';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { loadContainerKeepingLights } from './lightLimits';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Ray } from '@babylonjs/core/Culling/ray';
import { type AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { type PropPlacement, type PropSpecies } from '@riftwarden/rules/world/propCatalog';

/**
 * Scanned CC0 props (Poly Haven, see assets/cc0/manifest.json). Visual only: never pickable, no physics body, so
 * placement, navigation, line of sight and hit tests are exactly what they were without them. One container per
 * species and scene, instanced per placement (one draw call per part and species); loaded on first use, so a
 * scene without props downloads nothing.
 */
const URLS: Record<PropSpecies, string> = {
  'barrel-red': new URL('../assets/cc0/models/barrel-red.glb', import.meta.url).href,
  'barrel-steel': new URL('../assets/cc0/models/barrel-steel.glb', import.meta.url).href,
  'crate-military': new URL('../assets/cc0/models/crate-military.glb', import.meta.url).href,
  'crate-plastic': new URL('../assets/cc0/models/crate-plastic.glb', import.meta.url).href,
  jerrycan: new URL('../assets/cc0/models/jerrycan.glb', import.meta.url).href,
  'propane-tank': new URL('../assets/cc0/models/propane-tank.glb', import.meta.url).href,
  'lpg-tank': new URL('../assets/cc0/models/lpg-tank.glb', import.meta.url).href,
  'utility-box': new URL('../assets/cc0/models/utility-box.glb', import.meta.url).href,
  'utility-box-tall': new URL('../assets/cc0/models/utility-box-tall.glb', import.meta.url).href,
  'aircon-unit': new URL('../assets/cc0/models/aircon-unit.glb', import.meta.url).href,
  generator: new URL('../assets/cc0/models/generator.glb', import.meta.url).href,
  tyre: new URL('../assets/cc0/models/tyre.glb', import.meta.url).href,
  shelves: new URL('../assets/cc0/models/shelves.glb', import.meta.url).href,
  'tool-chest': new URL('../assets/cc0/models/tool-chest.glb', import.meta.url).href,
  toolbox: new URL('../assets/cc0/models/toolbox.glb', import.meta.url).href,
  'welding-cart': new URL('../assets/cc0/models/welding-cart.glb', import.meta.url).href,
  'cardboard-box': new URL('../assets/cc0/models/cardboard-box.glb', import.meta.url).href,
  extinguisher: new URL('../assets/cc0/models/extinguisher.glb', import.meta.url).href,
  'oil-tin': new URL('../assets/cc0/models/oil-tin.glb', import.meta.url).href,
  airduct: new URL('../assets/cc0/models/airduct.glb', import.meta.url).href,
  pipes: new URL('../assets/cc0/models/pipes.glb', import.meta.url).href,
  'street-lamp': new URL('../assets/cc0/models/street-lamp.glb', import.meta.url).href,
  'security-light': new URL('../assets/cc0/models/security-light.glb', import.meta.url).href,
  'road-barrier': new URL('../assets/cc0/models/road-barrier.glb', import.meta.url).href,
  'covered-car': new URL('../assets/cc0/models/covered-car.glb', import.meta.url).href,
  'fire-barrel': new URL('../assets/cc0/models/fire-barrel.glb', import.meta.url).href,
  'wheel-rim': new URL('../assets/cc0/models/wheel-rim.glb', import.meta.url).href,
  searchlight: new URL('../assets/cc0/models/searchlight.glb', import.meta.url).href,
  'trash-can': new URL('../assets/cc0/models/trash-can.glb', import.meta.url).href,
  'roller-shutter': new URL('../assets/cc0/models/roller-shutter.glb', import.meta.url).href,
  'security-camera': new URL('../assets/cc0/models/security-camera.glb', import.meta.url).href,
  'ammo-box': new URL('../assets/cc0/models/ammo-box.glb', import.meta.url).href,
  'medical-box': new URL('../assets/cc0/models/medical-box.glb', import.meta.url).href,
  'lab-cart': new URL('../assets/cc0/models/lab-cart.glb', import.meta.url).href,
  'office-desk': new URL('../assets/cc0/models/office-desk.glb', import.meta.url).href,
  'hand-truck': new URL('../assets/cc0/models/hand-truck.glb', import.meta.url).href,
  'power-box': new URL('../assets/cc0/models/power-box.glb', import.meta.url).href,
};

/** How a scene lights its props (set once by the arena / HQ before placing any). */
export interface PropLook {
  /** `maxSimultaneousLights` of the scene's lit materials. */
  lights: number;
  /** IBL strength matching the scene palette (arena 0.89, HQ 1.15). */
  environment: number;
  /** Multiplies albedo: the scans are daylight-exposed, the storm-dusk arena reads them a little dark. */
  albedo?: number;
}

interface Library {
  look: PropLook;
  containers: Map<PropSpecies, Promise<{ container: AssetContainer; offset: Vector3 }>>;
  casters: AbstractMesh[];
  sink: ((m: AbstractMesh) => void) | null;
  placed: number;
}
const libraries = new WeakMap<Scene, Library>();

/** Configure prop lighting for a scene. Call before `placeProps` (later placements use the new look). */
export function configureProps(scene: Scene, look: PropLook): void {
  const lib = libraries.get(scene);
  if (lib) lib.look = look;
  else libraries.set(scene, { look, containers: new Map(), casters: [], sink: null, placed: 0 });
}

/** Shadow hook: props loaded before the sun's shadow generator exists are queued and handed over here. */
export function setPropShadowSink(scene: Scene, sink: (m: AbstractMesh) => void): void {
  const lib = library(scene);
  lib.sink = sink;
  for (const m of lib.casters.splice(0)) sink(m);
}

/** Number of prop instances placed in a scene (test hook and budget readout). */
export function propCount(scene: Scene): number {
  return libraries.get(scene)?.placed ?? 0;
}

function library(scene: Scene): Library {
  let lib = libraries.get(scene);
  if (!lib) libraries.set(scene, lib = { look: { lights: 8, environment: 1 }, containers: new Map(), casters: [], sink: null, placed: 0 });
  return lib;
}

function load(scene: Scene, lib: Library, species: PropSpecies) {
  let source = lib.containers.get(species);
  if (source) return source;
  const look = lib.look;
  // The glTF loader (~200 KB) is only needed for scanned assets: loaded on first use, not with the app.
  source = Promise.all([import('@babylonjs/loaders/glTF/2.0/glTFLoader'), import('@babylonjs/loaders/glTF/2.0/Extensions/EXT_texture_webp')])
    .then(() => loadContainerKeepingLights(URLS[species], scene, { pluginExtension: '.glb' }))
    .then((container) => {
      for (const m of container.materials) if (m instanceof PBRMaterial) {
        m.usePhysicalLightFalloff = false;
        m.maxSimultaneousLights = look.lights;
        m.environmentIntensity = look.environment;
        if (look.albedo) m.albedoColor.scaleInPlace(look.albedo);
      }
      // Normalise the pivot: footprint centre on the ground, whatever the scan's own origin is.
      let min = new Vector3(Infinity, Infinity, Infinity);
      let max = new Vector3(-Infinity, -Infinity, -Infinity);
      for (const mesh of container.meshes) {
        if (!mesh.getTotalVertices()) continue;
        mesh.computeWorldMatrix(true);
        const box = mesh.getBoundingInfo().boundingBox;
        min = Vector3.Minimize(min, box.minimumWorld);
        max = Vector3.Maximize(max, box.maximumWorld);
      }
      const offset = Number.isFinite(min.y) ? new Vector3(-(min.x + max.x) / 2, -min.y, -(min.z + max.z) / 2) : Vector3.Zero();
      return { container, offset };
    });
  lib.containers.set(species, source);
  return source;
}

/**
 * Place props under `parent`. Returns immediately; instances appear when their model has loaded. Skipped on the
 * headless engine (co-op server, unit tests), which has no use for them and no fetch for the files.
 */
export function placeProps(parent: TransformNode, placements: readonly PropPlacement[], opts: { shadows?: boolean } = {}): void {
  const scene = parent.getScene();
  if (scene.getEngine() instanceof NullEngine || !placements.length) return;
  const lib = library(scene);
  const bySpecies = new Map<PropSpecies, PropPlacement[]>();
  for (const p of placements) {
    const list = bySpecies.get(p.species);
    if (list) list.push(p);
    else bySpecies.set(p.species, [p]);
  }
  for (const [species, list] of bySpecies) {
    void load(scene, lib, species).then(({ container, offset }) => {
      if (scene.isDisposed || parent.isDisposed()) return;
      for (const p of list) {
        const holder = new TransformNode(`prop:${species}`, scene);
        holder.parent = parent;
        holder.position.set(p.x, p.y, p.z);
        holder.rotation.y = p.yaw;
        holder.rotation.x = p.tilt ?? 0;
        holder.scaling.setAll(p.scale);
        const instance = container.instantiateModelsToScene((name) => `prop:${species}:${name}`, false, { doNotInstantiate: false });
        for (const node of instance.rootNodes) {
          if (!(node instanceof TransformNode)) continue;
          node.parent = holder;
          // The glTF root carries the handedness conversion; shift it so the pivot sits on the footprint centre.
          node.position.addInPlace(offset);
        }
        holder.computeWorldMatrix(true);
        for (const part of holder.getChildMeshes()) {
          part.isPickable = false;
          part.receiveShadows = true;
          part.computeWorldMatrix(true);
          part.freezeWorldMatrix();
          if (opts.shadows !== false) {
            if (lib.sink) lib.sink(part);
            else lib.casters.push(part);
          }
        }
        lib.placed++;
      }
    }).catch((error: unknown) => {
      if (!scene.isDisposed) console.warn('Prop asset unavailable', species, error);
    });
  }
}

/**
 * Is a floor footprint (centre, half extents in x / z) free of existing geometry up to `top` m? Casts a 3x3 grid
 * of downward rays (whatever their pickability, other props excluded) and reports blocked when any lands above
 * the floor. For one-off layout decisions at build time, never per frame.
 */
/**
 * `footprintClear` for many footprints in one static scene: solid meshes and their world bounds are collected once,
 * and each footprint ray-tests only the meshes whose bounds reach its column. Nine scene picks per HQ clutter
 * candidate, each against every mesh of the HQ, cost ~0.6 s of the HQ build. Same answer as `footprintClear`: a
 * mesh's closest hit above the floor means the scene's closest hit is above it too.
 */
export function footprintTester(scene: Scene): (x: number, z: number, hx: number, hz: number, top?: number, floor?: number) => boolean {
  const solids = scene.meshes.filter(isSolid).map((m) => {
    m.computeWorldMatrix(true);
    const bb = m.getBoundingInfo().boundingBox;
    return { m, min: bb.minimumWorld.clone(), max: bb.maximumWorld.clone() };
  });
  const ray = new Ray(Vector3.Zero(), new Vector3(0, -1, 0), 1);
  return (x, z, hx, hz, top = 2.6, floor = 0) => {
    const near = solids.filter((s) => s.max.x >= x - hx && s.min.x <= x + hx && s.max.z >= z - hz && s.min.z <= z + hz && s.max.y > floor + 0.05 && s.min.y <= floor + top);
    if (!near.length) return true;
    ray.length = top + 0.5;
    for (const fx of [-1, 0, 1]) for (const fz of [-1, 0, 1]) {
      ray.origin.set(x + fx * hx, floor + top, z + fz * hz);
      for (const s of near) {
        const hit = ray.intersectsMesh(s.m, false);
        if (hit.hit && hit.pickedPoint && hit.pickedPoint.y > floor + 0.05) return false;
      }
    }
    return true;
  };
}

function isSolid(m: AbstractMesh): boolean {
  return m.isEnabled() && m.isVisible && m.visibility > 0 && !m.name.startsWith('prop:') && m.getTotalVertices() > 0;
}

export function footprintClear(scene: Scene, x: number, z: number, hx: number, hz: number, top = 2.6, floor = 0): boolean {
  const ray = new Ray(Vector3.Zero(), new Vector3(0, -1, 0), top + 0.5);
  for (const fx of [-1, 0, 1]) for (const fz of [-1, 0, 1]) {
    ray.origin.set(x + fx * hx, floor + top, z + fz * hz);
    const hit = scene.pickWithRay(ray, isSolid);
    if (hit?.hit && hit.pickedPoint && hit.pickedPoint.y > floor + 0.05) return false;
  }
  return true;
}
