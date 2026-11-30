/**
 * Draw order (`alphaIndex`) of the blended sheets laid on floors and walls. They do not write depth, so where they
 * overlap the later one paints over the earlier one. Without an index Babylon orders transparent meshes by the
 * distance of their bounding-sphere centres; merged sheets spanning the arena have centres near its middle, so the
 * order flipped as the camera moved and overlaps popped between layers (flicker). Lower draws first. Unindexed
 * transparents (scorch marks, effects, glass) still draw after all of these. Pure.
 */
export const GROUND_LAYER = {
  /** Painted arena decals (stencils, hazard text). */
  decals: 1,
  /** Lane and reactor-feed path lights. */
  pathLight: 2,
  joints: 3,
  paint: 4,
  cracks: 5,
  spots: 6,
  stains: 7,
  grimeAo: 8,
  grimeFloor: 9,
  grimeWall: 10,
} as const;
