import '../apps/worker/src/sim/headless';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ARENA } from '@riftwarden/rules/world/layout';
import { generateArena } from '@riftwarden/rules/world/arenaGen';
import type { ArenaLayout } from '@riftwarden/rules/world/layout';
import { ArenaBuilder } from '@riftwarden/game/visuals/arena';
import { coplanarFaces, type FaceBox } from '@riftwarden/game/visuals/coplanar';
import { createPalette } from '@riftwarden/game/visuals/materials';
import { loadHavok } from '../apps/worker/src/sim/coopSim';

const box = (min: [number, number, number], max: [number, number, number], mat = 'a'): FaceBox => ({ min, max, mat });

describe('coplanar faces', () => {
  it('finds same-facing flush faces that overlap', () => {
    // A cap flush with the top of a wall: both top faces at y = 3.
    const r = coplanarFaces([box([0, 0, 0], [4, 3, 1], 'concrete'), box([-0.1, 2.5, -0.1], [4.1, 3, 1.1], 'graphite')]);
    expect(r.some((c) => c.axis === 1 && c.side === 1 && Math.abs(c.plane - 3) < 1e-9)).toBe(true);
  });

  it('ignores proud trim, touching boxes, edge contact and the hidden ground plane', () => {
    expect(coplanarFaces([box([0, 0, 0], [4, 3, 1]), box([-0.1, 2.5, -0.1], [4.1, 3.01, 1.1])])).toEqual([]);
    // Stacked: the top face of one meets the bottom face of the other (opposite facing, never both visible).
    expect(coplanarFaces([box([0, 0, 0], [1, 1, 1]), box([0, 1, 0], [1, 2, 1])])).toEqual([]);
    // Side by side along x, flush top faces but no overlapping area.
    expect(coplanarFaces([box([0, 0, 0], [1, 1, 1]), box([1, 0, 0], [2, 1, 1])])).toEqual([]);
    // Bottom faces on the ground are never seen.
    expect(coplanarFaces([box([0, 0, 0], [1, 1, 1]), box([0.5, 0, 0.5], [2, 0.2, 2])])).toEqual([]);
  });
});

describe('arena trim has no flush faces of different materials', () => {
  let engine: NullEngine;
  let scene: Scene;
  beforeAll(async () => {
    engine = new NullEngine();
    scene = new Scene(engine);
    scene.enablePhysics(new Vector3(0, -26, 0), new HavokPlugin(true, await loadHavok()));
  });
  afterAll(() => {
    scene.dispose();
    engine.dispose();
  });

  // Down-facing slivers under railings and edges are never seen; anything larger flickers in play.
  const visible = (layout: ArenaLayout): string[] => {
    const builder = new ArenaBuilder(scene, createPalette(scene, false, false, layout), layout, false);
    builder.build();
    const b = builder.boxes;
    const out = coplanarFaces(b)
      .filter((c) => b[c.a].mat !== b[c.b].mat && c.area > 0.25)
      .map((c) => `${b[c.a].mat}/${b[c.b].mat} ${'xyz'[c.axis]}${c.side > 0 ? '+' : '-'} ${c.area.toFixed(2)} m2 @${c.plane.toFixed(2)}`);
    for (const m of [...scene.meshes]) m.dispose(false, true);
    return out;
  };

  it('classic arena', () => {
    expect(visible(ARENA)).toEqual([]);
  });

  it.each([4242, 777, 12345, 99, 31337])('procedural arena %i', (seed) => {
    expect(visible(generateArena(seed))).toEqual([]);
  });
});
