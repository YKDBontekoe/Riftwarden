import type { Material } from '@babylonjs/core/Materials/material';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';

export type LedState = 'off' | 'on' | 'hot';

/** One heat-bar LED: three co-located meshes, one visible at a time (`on`/`hot` are the `off` mesh on pickups). */
export interface LedSegment {
  off: Mesh;
  on: Mesh;
  hot: Mesh;
  lit: LedState;
}

/**
 * The heat bar: `count` segments, each an off / on / hot mesh with a fixed material (pickups, which never animate,
 * build only the off one). Swapping a mesh's material re-prepared its defines with a different variant than scene
 * readiness compiled, so the first heat-up of every fight compiled shaders mid-fight; toggling visibility never
 * touches a shader, and readiness compiles all three up front. `part(material, index)` builds one unmerged mesh.
 */
export function heatLeds(part: (mat: Material, index: number) => Mesh, mats: Record<LedState, Material>, pickup: boolean, count = 5): LedSegment[] {
  const leds: LedSegment[] = [];
  for (let i = 0; i < count; i++) {
    const off = part(mats.off, i);
    if (pickup) {
      leds.push({ off, on: off, hot: off, lit: 'off' });
      continue;
    }
    const on = part(mats.on, i);
    const hot = part(mats.hot, i);
    on.isVisible = hot.isVisible = false;
    leds.push({ off, on, hot, lit: 'off' });
  }
  return leds;
}

/** Show one state of a heat LED (no-op if unchanged or on a pickup's single-mesh LED). */
export function setLed(seg: LedSegment, state: LedState): void {
  if (seg.lit === state || seg.on === seg.off) return;
  seg.lit = state;
  seg.off.isVisible = state === 'off';
  seg.on.isVisible = state === 'on';
  seg.hot.isVisible = state === 'hot';
}
