// G11: minimal Lite scene, rendered and read back. Used headless (CI feasibility) and on the owner GPU (sanity).
import {
  addToScene, captureScreenshot, createArcRotateCamera, createBox, createEngine, createHemisphericLight,
  createPbrMaterial, createSceneContext, registerScene, startEngine, onEngineDeviceLost,
} from '@babylonjs/lite';

const step = (s: string) => { (globalThis as { steps?: string[] }).steps ??= []; (globalThis as { steps: string[] }).steps.push(`${performance.now().toFixed(0)} ${s}`); };
async function main(): Promise<unknown> {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 256;
  document.body.appendChild(canvas);
  step('createEngine');
  const engine = await createEngine(canvas);
  step('engine ok');
  let lost = '';
  onEngineDeviceLost(engine, (i) => { lost = `${i.reason}: ${i.message}`; });
  const scene = createSceneContext(engine);
  const cam = createArcRotateCamera(0.8, 1.1, 4, { x: 0, y: 0, z: 0 });
  addToScene(scene, cam);
  addToScene(scene, createHemisphericLight([0, 1, 0], 1));
  const box = createBox(engine, 1.5);
  box.material = createPbrMaterial({ baseColorFactor: [1, 0.2, 0.1, 1], metallicFactor: 0, roughnessFactor: 0.6 });
  addToScene(scene, box);
  step('registerScene');
  await registerScene(scene);
  step('registered');
  // captureScreenshot is serviced by the running loop (documented); frame cost comes from rAF spacing.
  await startEngine(engine);
  const stamps: number[] = [];
  await new Promise<void>((done) => { const f = (t: number) => { stamps.push(t); if (stamps.length < 121) requestAnimationFrame(f); else done(); }; requestAnimationFrame(f); });
  const frameMs = (stamps[120] - stamps[0]) / 120;
  step('capture');
  const shot = await captureScreenshot(engine);
  step('captured');
  const c = (x: number, y: number) => Array.from(shot.data.slice((y * shot.width + x) * 4, (y * shot.width + x) * 4 + 4));
  return { ok: true, frameMs, center: c(shot.width >> 1, shot.height >> 1), corner: c(2, 2), lost, size: [shot.width, shot.height] };
}
(globalThis as { gate?: Promise<unknown> }).gate = main().catch((e: Error) => ({ ok: false, error: String(e?.message ?? e) }));
