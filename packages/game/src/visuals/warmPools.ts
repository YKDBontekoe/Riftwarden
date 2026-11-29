import type { Material } from '@babylonjs/core/Materials/material';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { InstancedMesh } from '@babylonjs/core/Meshes/instancedMesh';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';

/**
 * Blended, unlit effect materials never read the normal matrix (no lighting, no prepass normals), so their meshes can
 * ignore non-uniform scaling: pooled bolts, tracers, rings and decals are stretched per use, and each stretch flipped
 * the NONUNIFORMSCALING define (a shader variant compiled mid-fight, and a dirty mesh every time it toggled).
 */
export function flatEffectMaterial(mat: Material): boolean {
  if (!mat.needAlphaBlending()) return false;
  if (mat instanceof PBRMaterial) return mat.unlit;
  if (mat instanceof StandardMaterial) return mat.disableLighting && !mat.reflectionTexture && !mat.emissiveFresnelParameters && !mat.opacityFresnelParameters;
  return false;
}

/**
 * Compile the shaders of every pooled (disabled) mesh: effects, bolts, status marks, decals, ordnance, hidden
 * machinery. `scene.whenReadyAsync` skips disabled meshes, so without this each pool compiled its shader on first use
 * mid-fight (seconds in software GL, a hitch or pop-in on a GPU). One job per (material, geometry, instanced variant).
 * Called at arena build, before the first frame, so `ignoreNonUniformScaling` is set before any pooled mesh is used.
 */
export function warmPooledMeshes(scene: Scene): Promise<unknown>[] {
  const jobs: Promise<unknown>[] = [];
  const seen = new Set<string>();
  for (const m of scene.meshes) {
    if (m.isEnabled() || !m.material) continue;
    const inst = m instanceof InstancedMesh;
    const src = inst ? m.sourceMesh : m;
    if (flatEffectMaterial(m.material)) m.ignoreNonUniformScaling = src.ignoreNonUniformScaling = true;
    const key = `${m.material.uniqueId}:${src.uniqueId}:${inst ? 1 : 0}`;
    if (seen.has(key)) continue;
    seen.add(key);
    jobs.push(m.material.forceCompilationAsync(src, { useInstances: inst }).catch(() => {}));
  }
  return jobs;
}

/**
 * Compile the shader variants a mesh gets when one of `mats` is assigned to it mid-run (status marks swap material
 * per status). `material.forceCompilationAsync` prepares defines on a fresh temporary sub-mesh, which does not match
 * what a draw prepares after a material swap (it differed in `VERTEX_PULLING_USE_INDEX_BUFFER`), so the real variant
 * still compiled mid-fight. This assigns each material and runs the mesh's own readiness check (the draw path),
 * restoring the original material between checks, until every variant is ready or `timeoutMs` passes.
 */
export function warmMaterialSwaps(mesh: Mesh, mats: Material[], timeoutMs = 8000): Promise<void> {
  const original = mesh.material;
  const pending = new Set(mats);
  const check = (): boolean => {
    for (const m of [...pending]) {
      mesh.material = m;
      if (mesh.isReady(true)) pending.delete(m);
    }
    mesh.material = original;
    return pending.size === 0;
  };
  const t0 = performance.now();
  return new Promise((resolve) => {
    const tick = (): void => {
      if (check() || performance.now() - t0 > timeoutMs) resolve();
      else setTimeout(tick, 16);
    };
    tick();
  });
}

/**
 * Resolves once the scene's lighting is what the fight will render with: the environment texture (an async HDR load,
 * or the captured fallback) is set and ready. Shader variants depend on it (REFLECTION, spherical harmonics) and on
 * the light set, so warm-up compiles must wait for it. Headless engines never get one and resolve at once; after
 * `timeoutMs` it resolves anyway so a failed load cannot hold the loading screen (Flow gives readiness 8 s).
 */
export function whenLightingFinal(scene: Scene, timeoutMs = 5000): Promise<void> {
  if (scene.getEngine() instanceof NullEngine) return Promise.resolve();
  const t0 = performance.now();
  return new Promise((resolve) => {
    const tick = (): void => {
      const env = scene.environmentTexture;
      if (scene.isDisposed || (env && env.isReady()) || performance.now() - t0 > timeoutMs) resolve();
      else setTimeout(tick, 16);
    };
    tick();
  });
}
