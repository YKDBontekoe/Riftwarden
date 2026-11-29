import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { LoadAssetContainerAsync, type LoadAssetContainerOptions } from '@babylonjs/core/Loading/sceneLoader';
import type { Material } from '@babylonjs/core/Materials/material';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { Scene } from '@babylonjs/core/scene';

/**
 * Per-material light limit that compiles everywhere: 13+ lights exceed `GL_MAX_VERTEX_UNIFORM_BUFFERS` (14) on
 * SwiftShader and some mobile GPUs ("uniform block count exceeds").
 */
export const PORTABLE_MAX_LIGHTS = 12;

type Lit = Material & { maxSimultaneousLights: number };

/** Limit `raiseLightLimits` applied per scene (a load that was in flight must not restore below it). */
const applied = new WeakMap<Scene, number>();

function lightLimited(m: Material): m is Lit {
  return typeof (m as unknown as { maxSimultaneousLights?: unknown }).maxSimultaneousLights === 'number';
}

function litMaterial(m: Material): m is Lit {
  if (!lightLimited(m)) return false;
  if (m instanceof PBRMaterial) return !m.unlit;
  if (m instanceof StandardMaterial) return !m.disableLighting;
  return true;
}

/**
 * `LoadAssetContainerAsync` that leaves the scene's existing materials alone. Babylon's glTF loader raises
 * `maxSimultaneousLights` of *every* scene material to the scene's light count after each load: every compiled shader
 * of the scene turned stale (a recompile wave whenever a prop finished loading, during the loading screen or
 * mid-fight) and limits went past the portable maximum. The container's own materials keep what the loader set
 * (callers set their limits).
 */
export async function loadContainerKeepingLights(url: string, scene: Scene, options?: LoadAssetContainerOptions): Promise<AssetContainer> {
  const before = new Map<Lit, number>();
  for (const m of scene.materials) if (lightLimited(m)) before.set(m, m.maxSimultaneousLights);
  const container = await LoadAssetContainerAsync(url, scene, options);
  // Restored in the same microtask chain as the loader's change, so no frame ever renders with its limits. Loads overlap
  // the arena build: a raise applied meanwhile stays, and a material created meanwhile (unknown own limit) is clamped.
  const own = new Set(container.materials);
  const floor = applied.get(scene) ?? 0;
  for (const m of scene.materials) {
    if (own.has(m) || !lightLimited(m)) continue;
    const was = before.get(m);
    const lit = litMaterial(m);
    const target = was !== undefined ? Math.max(was, lit ? floor : 0) : lit && floor ? floor : Math.min(m.maxSimultaneousLights, PORTABLE_MAX_LIGHTS);
    if (m.maxSimultaneousLights !== target) m.maxSimultaneousLights = target;
  }
  return container;
}

/**
 * Let every lit material take all of the scene's lights, up to the portable maximum: what the glTF loader used to do
 * by accident (explosion flashes and the beam light are created after most materials and only reach surfaces with
 * the raised limit), now done once at a known time, before the shader warm-up. Returns the limit applied.
 */
export function raiseLightLimits(scene: Scene, cap = PORTABLE_MAX_LIGHTS): number {
  const limit = Math.min(cap, scene.lights.length);
  applied.set(scene, Math.max(limit, applied.get(scene) ?? 0));
  for (const m of scene.materials) if (litMaterial(m) && m.maxSimultaneousLights < limit) m.maxSimultaneousLights = limit;
  return limit;
}
