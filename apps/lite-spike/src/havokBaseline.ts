// Same synthetic scene as rapierGate.ts on 1.x's stack (Babylon NullEngine + HavokPlugin), for a fair G10 comparison.
// Spike-only: this file and its Babylon imports are deleted with apps/lite-spike at C8.
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { Vector3, Quaternion } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin';
import { PhysicsBody } from '@babylonjs/core/Physics/v2/physicsBody';
import { PhysicsShapeBox, PhysicsShapeMesh, PhysicsShapeCapsule } from '@babylonjs/core/Physics/v2/physicsShape';
import { PhysicsMotionType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import { PhysicsRaycastResult } from '@babylonjs/core/Physics/physicsRaycastResult';
import '@babylonjs/core/Physics/v2/physicsEngineComponent';
import HavokPhysics from '@babylonjs/havok';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

function rng(seed: number) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const pct = (a: number[], p: number) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(p * a.length))];

const req = createRequire(import.meta.url);
const wasm = readFileSync(req.resolve('@babylonjs/havok').replace(/HavokPhysics_umd\.js$|[^/]+$/, '') + 'HavokPhysics.wasm');
const hk = await HavokPhysics({ wasmBinary: new Uint8Array(wasm).buffer });
const engine = new NullEngine();
const scene = new Scene(engine);
const plugin = new HavokPlugin(false, hk);
scene.enablePhysics(new Vector3(0, -26, 0), plugin);

const n = 250, size = 120;
const pos: number[] = [], idx: number[] = [];
for (let z = 0; z <= n; z++) for (let x = 0; x <= n; x++) { const wx = (x / n - 0.5) * size, wz = (z / n - 0.5) * size; pos.push(wx, 0.15 * Math.sin(wx * 0.3) * Math.cos(wz * 0.27), wz); }
for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) { const a = z * (n + 1) + x, b = a + 1, c = a + n + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
const t0 = performance.now();
const ground = new Mesh('ground', scene);
const vd = new VertexData(); vd.positions = pos; vd.indices = idx; vd.applyToMesh(ground);
new PhysicsBody(ground, PhysicsMotionType.STATIC, false, scene).shape = new PhysicsShapeMesh(ground, scene);
const r = rng(7);
for (let i = 0; i < 400; i++) {
  const hx = 0.3 + r() * 2, hy = 0.5 + r() * 2.5, hz = 0.3 + r() * 2, px = (r() - 0.5) * 100, pz = (r() - 0.5) * 100;
  if (Math.abs(px) < 12 && Math.abs(pz) < 12) continue;
  const m = new Mesh('b' + i, scene); m.position.set(px, hy, pz);
  new PhysicsBody(m, PhysicsMotionType.STATIC, false, scene).shape = new PhysicsShapeBox(Vector3.Zero(), Quaternion.Identity(), new Vector3(hx * 2, hy * 2, hz * 2), scene);
}
const r2 = rng(11);
const enemies: Mesh[] = [];
for (let i = 0; i < 250; i++) {
  const m = new Mesh('e' + i, scene); m.position.set((r2() - 0.5) * 90, 1, (r2() - 0.5) * 90);
  const b = new PhysicsBody(m, PhysicsMotionType.ANIMATED, false, scene); b.shape = new PhysicsShapeCapsule(new Vector3(0, -0.5, 0), new Vector3(0, 0.5, 0), 0.5, scene); b.disablePreStep = false;
  enemies.push(m);
}
for (let i = 0; i < 200; i++) {
  const m = new Mesh('r' + i, scene); m.position.set((r2() - 0.5) * 40, 3 + r2() * 6, (r2() - 0.5) * 40);
  const b = new PhysicsBody(m, PhysicsMotionType.DYNAMIC, false, scene); b.shape = new PhysicsShapeBox(Vector3.Zero(), Quaternion.Identity(), new Vector3(0.4 + r2() * 0.6, 0.3, 0.4 + r2() * 0.6), scene); b.setMassProperties({ mass: 1 });
}
const buildMs = performance.now() - t0;
const res = new PhysicsRaycastResult(), from = new Vector3(), to = new Vector3();
const rays = () => { for (let i = 0; i < 10000; i++) { const a = (i / 10000) * Math.PI * 2; from.set(Math.cos(i) * 20, 1.5, Math.sin(i) * 20); to.set(from.x + Math.cos(a) * 60, from.y - 0.05 * 60, from.z + Math.sin(a) * 60); plugin.raycast(from, to, res); } };
rays(); const t1 = performance.now(); rays(); const raycasts10kMs = performance.now() - t1;
const steps: number[] = [];
for (let t = 0; t < 600; t++) {
  for (let i = 0; i < enemies.length; i++) { const a = t * 0.02 + i; enemies[i].position.x += Math.cos(a) * 0.05; enemies[i].position.z += Math.sin(a) * 0.05; }
  const s0 = performance.now(); scene.getPhysicsEngine()!._step(1 / 60); steps.push(performance.now() - s0);
}
console.log(JSON.stringify({ runtime: 'node havok (1.x stack)', buildMs, raycasts10kMs, stepMs: { p50: pct(steps, 0.5), p99: pct(steps, 0.99) } }));
