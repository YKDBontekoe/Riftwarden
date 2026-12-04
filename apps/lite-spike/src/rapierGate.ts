// C1 gates G10 (Rapier performance, memory, movement quality, prediction replay) and G12 (determinism).
// Runs unchanged in Node and in Chromium (bundled), so the same per-tick hash can be compared across runtimes.
import RAPIER_DET from '@dimforge/rapier3d-deterministic-compat';

type R = typeof RAPIER_DET;
let RAPIER: R = RAPIER_DET;
let TERRAIN: 'trimesh' | 'heightfield' = 'trimesh';
const DT = 1 / 60;

export interface GateReport {
  runtime: string;
  buildMs: number;
  levelTriangles: number;
  raycasts10kMs: number;
  shapeCasts1kMs: number;
  stepMs: { p50: number; p99: number };
  controllerTickMs: { p50: number; p99: number };
  predictionReplay10Ms: { p50: number; p99: number };
  movement: Record<string, { pass: boolean; detail: string }>;
  hash: string;
  replayEqual: boolean;
  wasmBytes: number;
}

/** Deterministic xorshift so the level and scripted input are identical everywhere. */
function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

/** A terrain trimesh of ~125k triangles (the size of 1.x procedural arena shells) plus cuboid walls and props. */
function buildLevel(R: R, world: InstanceType<R['World']>): number {
  const n = 250; // 250x250 quads = 125k tris
  const size = 120;
  const verts = new Float32Array((n + 1) * (n + 1) * 3);
  for (let z = 0; z <= n; z++) for (let x = 0; x <= n; x++) {
    const i = (z * (n + 1) + x) * 3;
    const wx = (x / n - 0.5) * size, wz = (z / n - 0.5) * size;
    verts[i] = wx;
    verts[i + 1] = 0.15 * Math.sin(wx * 0.3) * Math.cos(wz * 0.27); // gentle undulation
    verts[i + 2] = wz;
  }
  const idx = new Uint32Array(n * n * 6);
  let k = 0;
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    const a = z * (n + 1) + x, b = a + 1, c = a + n + 1, d = c + 1;
    idx[k++] = a; idx[k++] = c; idx[k++] = b;
    idx[k++] = b; idx[k++] = c; idx[k++] = d;
  }
  if (TERRAIN === 'trimesh') world.createCollider(R.ColliderDesc.trimesh(verts, idx));
  else {
    // Heightfield over the same grid: Rapier's heights are column-major (n+1)x(n+1), scaled by `size`.
    const h = new Float32Array((n + 1) * (n + 1));
    for (let z = 0; z <= n; z++) for (let x = 0; x <= n; x++) h[x * (n + 1) + z] = verts[(z * (n + 1) + x) * 3 + 1];
    world.createCollider(R.ColliderDesc.heightfield(n, n, h, { x: size, y: 1, z: size }));
  }
  const r = rng(7);
  for (let i = 0; i < 400; i++) {
    const hx = 0.3 + r() * 2, hy = 0.5 + r() * 2.5, hz = 0.3 + r() * 2;
    const px = (r() - 0.5) * 100, pz = (r() - 0.5) * 100;
    if (Math.abs(px) < 12 && Math.abs(pz) < 12) continue; // keep the test yard clear
    world.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(px, hy, pz));
  }
  // Test yard features for movement scenarios.
  world.createCollider(R.ColliderDesc.cuboid(1, 0.15, 1).setTranslation(4, 0.15, 0)); // 0.3 m step
  world.createCollider(R.ColliderDesc.cuboid(1, 0.35, 1).setTranslation(-4, 0.35, 0)); // 0.7 m ledge (no step)
  // Ramp rising toward +z, 8 m long, low edge on the ground at zStart. A rotation of -a about X lifts +z.
  const ramp = (deg: number, x: number, zStart: number) => {
    const a = (deg * Math.PI) / 180;
    const half = 4;
    world.createCollider(
      R.ColliderDesc.cuboid(2, 0.1, half)
        .setTranslation(x, half * Math.sin(a), zStart + half * Math.cos(a))
        .setRotation({ x: -Math.sin(a / 2), y: 0, z: 0, w: Math.cos(a / 2) }),
    );
  };
  ramp(30, 0, 5);
  ramp(55, 8, 5);
  world.createCollider(R.ColliderDesc.cuboid(0.2, 2, 6).setTranslation(-8, 2, 6)); // wall for sliding
  return idx.length / 3;
}

function pct(a: number[], p: number): number {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
}

/** FNV-1a over float bits: any 1-ulp divergence changes the hash. */
function hashFloats(h: number, f: Float32Array | number[]): number {
  const buf = new Float32Array(f);
  const u = new Uint32Array(buf.buffer);
  for (let i = 0; i < u.length; i++) {
    h ^= u[i];
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

interface Sim {
  world: InstanceType<R['World']>;
  ctrl: ReturnType<InstanceType<R['World']>['createCharacterController']>;
  player: InstanceType<R['Collider']>;
  playerVelY: number;
  enemies: InstanceType<R['RigidBody']>[];
  rubble: InstanceType<R['RigidBody']>[];
}

function makeSim(R: R): { sim: Sim; tris: number; buildMs: number } {
  const t0 = performance.now();
  const world = new R.World({ x: 0, y: -26, z: 0 }); // 1.x gravity
  world.timestep = DT;
  const tris = buildLevel(R, world);
  const ctrl = world.createCharacterController(0.02);
  ctrl.setUp({ x: 0, y: 1, z: 0 });
  ctrl.enableAutostep(0.35, 0.2, false);
  ctrl.enableSnapToGround(0.3);
  ctrl.setMaxSlopeClimbAngle((45 * Math.PI) / 180);
  ctrl.setMinSlopeSlideAngle((50 * Math.PI) / 180);
  ctrl.setSlideEnabled(true);
  const pb = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 1.2, 0));
  const player = world.createCollider(R.ColliderDesc.capsule(0.55, 0.35), pb);
  const r = rng(11);
  const enemies: InstanceType<R['RigidBody']>[] = [];
  for (let i = 0; i < 250; i++) {
    const b = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation((r() - 0.5) * 90, 1, (r() - 0.5) * 90));
    world.createCollider(R.ColliderDesc.capsule(0.5, 0.5), b);
    enemies.push(b);
  }
  const rubble: InstanceType<R['RigidBody']>[] = [];
  for (let i = 0; i < 200; i++) {
    const b = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation((r() - 0.5) * 40, 3 + r() * 6, (r() - 0.5) * 40));
    world.createCollider(R.ColliderDesc.cuboid(0.2 + r() * 0.3, 0.15, 0.2 + r() * 0.3), b);
    rubble.push(b);
  }
  world.step(); // build the broad phase
  return { sim: { world, ctrl, player, playerVelY: 0, enemies, rubble }, tris, buildMs: performance.now() - t0 };
}

/** One sim tick: scripted enemy steering, player controller move, physics step. */
function tick(sim: Sim, t: number, input: { x: number; z: number; jump: boolean }): void {
  for (let i = 0; i < sim.enemies.length; i++) {
    const b = sim.enemies[i];
    const p = b.translation();
    const a = t * 0.02 + i;
    b.setNextKinematicTranslation({ x: p.x + Math.cos(a) * 0.05, y: p.y, z: p.z + Math.sin(a) * 0.05 });
  }
  movePlayer(sim, input);
  sim.world.step();
}

function movePlayer(sim: Sim, input: { x: number; z: number; jump: boolean }): void {
  const grounded = sim.ctrl.computedGrounded();
  if (grounded) sim.playerVelY = input.jump ? 9 : -0.5;
  else sim.playerVelY -= 26 * DT;
  const speed = 7;
  sim.ctrl.computeColliderMovement(sim.player, { x: input.x * speed * DT, y: sim.playerVelY * DT, z: input.z * speed * DT });
  const m = sim.ctrl.computedMovement();
  const p = sim.player.translation();
  sim.player.parent()!.setNextKinematicTranslation({ x: p.x + m.x, y: p.y + m.y, z: p.z + m.z });
  // Kinematic bodies commit on step; move the collider now so the next controller query sees it.
  sim.player.setTranslation({ x: p.x + m.x, y: p.y + m.y, z: p.z + m.z });
}

function scriptedInput(t: number) {
  const r = rng(1000 + t);
  return { x: Math.sin(t * 0.03), z: Math.cos(t * 0.021), jump: r() < 0.02 };
}

function runReplay(R: R, ticks: number): string {
  const { sim } = makeSim(R);
  let h = 2166136261;
  for (let t = 0; t < ticks; t++) {
    tick(sim, t, scriptedInput(t));
    const p = sim.player.translation();
    h = hashFloats(h, [p.x, p.y, p.z]);
    for (const b of sim.rubble) {
      const q = b.translation();
      const r = b.rotation();
      h = hashFloats(h, [q.x, q.y, q.z, r.x, r.y, r.z, r.w]);
    }
  }
  sim.world.free();
  return h.toString(16);
}

/** Movement scenario: place the player, drive an input for `ticks`, return the final position. */
function scenario(R: R, start: [number, number, number], dir: [number, number], ticks: number): { x: number; y: number; z: number; maxY: number; grounded: boolean } {
  const { sim } = makeSim(R);
  sim.player.setTranslation({ x: start[0], y: start[1], z: start[2] });
  sim.player.parent()!.setTranslation({ x: start[0], y: start[1], z: start[2] }, true);
  let maxY = -Infinity;
  for (let t = 0; t < ticks; t++) {
    movePlayer(sim, { x: dir[0], z: dir[1], jump: false });
    sim.world.step();
    maxY = Math.max(maxY, sim.player.translation().y);
  }
  const p = sim.player.translation();
  const g = sim.ctrl.computedGrounded();
  sim.world.free();
  return { x: p.x, y: p.y, z: p.z, maxY, grounded: g };
}

export async function runGate(runtime: string, opts: { module?: R; terrain?: 'trimesh' | 'heightfield' } = {}): Promise<GateReport> {
  if (opts.module) RAPIER = opts.module;
  if (opts.terrain) TERRAIN = opts.terrain;
  await RAPIER.init();
  const R = RAPIER;
  const { sim, tris, buildMs } = makeSim(R);

  // Raycasts: 10k rays from player height in a spread, like LOS and hitscan checks.
  const ray = new R.Ray({ x: 0, y: 1.5, z: 0 }, { x: 1, y: 0, z: 0 });
  const castRays = () => {
    for (let i = 0; i < 10000; i++) {
      const a = (i / 10000) * Math.PI * 2;
      ray.origin.x = Math.cos(i) * 20; ray.origin.y = 1.5; ray.origin.z = Math.sin(i) * 20;
      ray.dir.x = Math.cos(a); ray.dir.y = -0.05; ray.dir.z = Math.sin(a);
      sim.world.castRay(ray, 60, true);
    }
  };
  castRays(); // warm-up (JIT, broad-phase caches): steady state is what a running game sees
  const t1 = performance.now();
  castRays();
  const raycasts10kMs = performance.now() - t1;

  const ball = new R.Ball(0.4);
  const t2 = performance.now();
  for (let i = 0; i < 1000; i++) {
    sim.world.castShape({ x: Math.cos(i) * 10, y: 1.5, z: Math.sin(i) * 10 }, { x: 0, y: 0, z: 0, w: 1 }, { x: 1, y: 0, z: 0 }, ball, 0, 30, true);
  }
  const shapeCasts1kMs = performance.now() - t2;

  const stepTimes: number[] = [];
  const ctrlTimes: number[] = [];
  const replayTimes: number[] = [];
  for (let t = 0; t < 600; t++) {
    const s0 = performance.now();
    tick(sim, t, scriptedInput(t));
    stepTimes.push(performance.now() - s0);
    // 4 players' controller queries per tick (server cost).
    const c0 = performance.now();
    for (let k = 0; k < 4; k++) sim.ctrl.computeColliderMovement(sim.player, { x: 0.1, y: -0.01, z: 0.05 });
    ctrlTimes.push(performance.now() - c0);
    // Client prediction: replay 10 unacked inputs (queries only; no world step needed).
    const r0 = performance.now();
    const p = sim.player.translation();
    let x = p.x, y = p.y, z = p.z;
    for (let k = 0; k < 10; k++) {
      sim.ctrl.computeColliderMovement(sim.player, { x: 0.1, y: -0.01, z: 0.05 });
      const m = sim.ctrl.computedMovement();
      x += m.x; y += m.y; z += m.z;
    }
    sim.player.setTranslation(p);
    replayTimes.push(performance.now() - r0);
    void x; void y; void z;
  }
  sim.world.free();

  const movement: GateReport['movement'] = {};
  const step = scenario(R, [2, 1.2, 0], [1, 0], 40);
  movement.stepUp030 = { pass: step.maxY > 1.15 && step.x > 4, detail: `maxY=${step.maxY.toFixed(3)} x=${step.x.toFixed(2)}` };
  const ledge = scenario(R, [-2, 1.2, 0], [-1, 0], 90);
  movement.blockedByLedge070 = { pass: ledge.x > -3.2, detail: `x=${ledge.x.toFixed(2)}` };
  const climb = scenario(R, [0, 1.2, 3], [0, 1], 75);
  movement.climb30deg = { pass: climb.maxY > 3, detail: `maxY=${climb.maxY.toFixed(2)} z=${climb.z.toFixed(2)}` };
  const steep = scenario(R, [8, 1.2, 3], [0, 1], 75);
  movement.blockedBy55deg = { pass: steep.maxY < 1.8, detail: `maxY=${steep.maxY.toFixed(2)} z=${steep.z.toFixed(2)}` };
  const wall = scenario(R, [-6, 1.2, 2], [-0.7, 0.7], 120);
  movement.wallSlide = { pass: wall.x > -7.9 && wall.z > 4, detail: `x=${wall.x.toFixed(2)} z=${wall.z.toFixed(2)}` };
  const fall = scenario(R, [0, 6, -6], [0, 0], 120);
  movement.landing = { pass: fall.grounded && Math.abs(fall.y - 0.9) < 0.15, detail: `y=${fall.y.toFixed(3)} grounded=${fall.grounded}` };

  const hash = runReplay(R, 600);
  const replayEqual = hash === runReplay(R, 600);
  const mem = (globalThis as { process?: { memoryUsage(): { arrayBuffers: number } } }).process?.memoryUsage().arrayBuffers ?? 0;
  return {
    runtime, buildMs, levelTriangles: tris, raycasts10kMs, shapeCasts1kMs,
    stepMs: { p50: pct(stepTimes, 0.5), p99: pct(stepTimes, 0.99) },
    controllerTickMs: { p50: pct(ctrlTimes, 0.5), p99: pct(ctrlTimes, 0.99) },
    predictionReplay10Ms: { p50: pct(replayTimes, 0.5), p99: pct(replayTimes, 0.99) },
    movement, hash, replayEqual, wasmBytes: mem,
  };
}
