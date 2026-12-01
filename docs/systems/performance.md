# Performance and frame pacing

How the arena stays smooth in late-game fights (hundreds of machines, towers, drops and effects), the rules that keep
it that way, and how to measure it. Numbers: [`../testing/performance.md`](../testing/performance.md). The frame-loop
decision: [ADR 0003](../decisions/0003-frame-pacing-adaptive-quality.md).

## Frame loop

- `Flow.frame` (the only render loop) runs one variable simulation step per rendered frame, then renders. `FrameClock`
  (`core/frameClock.ts`) removes timer jitter without losing time and clamps hitches to 1/20 s. The camera and the
  drone are updated in the frame they are shown (lowest input latency). The co-op server runs fixed 60 Hz steps;
  replicas interpolate enemies 100 ms behind (`net/ClientGame.ts` tracks).
- Frame-rate independence: smoothing and per-frame chances scale with `dt` (`1 - pow(1 - k, dt * 60)` keeps the 60 Hz
  behaviour exactly). Per-event chances (per hit, per DOT tick) need no scaling. A new per-frame `x += (t - x) * k` or
  `Math.random() < p` in an update loop is a bug at 144 Hz.

## Adaptive quality

- `core/adaptiveQuality.ts` [pure]: one-second windows judged by their 90th percentile frame time against the target
  (Settings > Display > Adaptive quality: Off / 60 / 120 / 144, default 60). Two overloaded windows step down, six
  windows with headroom step up, two-window cooldown after every change; frames over 250 ms (loading, tab switch) are
  ignored. Levels (2026-12): effect density x0.7 with MSAA off, then SSAO off (x0.6), then SSR off (x0.5), and only
  then render resolution (x0.85 / x0.7, effects x0.45). Resolution used to go from the second step (x0.9 / 0.8 / 0.7):
  on a HiDPI laptop on High (2x, SSR + SSAO + 4x MSAA on 4x the pixels) the controller sat at x0.7 and the scene read as
  pixelated, while the post passes it kept were the real cost. `adaptiveRenderScale` also floors adaptive steps at
  the CSS resolution (render scale >= min(base, 1)): a 2x screen can fall to 1.4x at most, a 1x screen is never
  lowered by adaptive quality (a lower base from the Low preset, the render-resolution setting or the pixel budget is
  kept as set).
- Applied by `Flow.applyAdaptive` (render scale in `Flow.resize`, `Game.setEffectLoad` -> `Effects.setDensity(level,
  load)` and the atmosphere's ambient particles, `Game.setPostLoad` -> `PostFx.setLoad`: `pipeline.samples` 1 and the
  SSAO / SSR pipelines detached from the camera, no material recompiles). Gameplay visuals (enemies, telegraphs, projectiles, HUD) are never
  scaled. A new scene keeps the level and measures afresh.
- Off under `?test` (suites need fixed visuals) unless `flow.adaptiveUnderTest = true`. In headless SwiftShader every
  frame exceeds the 250 ms cut-off, so the controller never acts there; real-time behaviour is unverified. e2e-combat
  M10 forces each level (High preset at 2x DPR in a scratch run: 2x / 2x / 2x / 2x / 1.7x / 1.4x with MSAA, SSAO and SSR
  shed at levels 1-3, and everything restored at level 0).
- F3 shows 1% / 0.1% low FPS and the p99 frame time (`core/frameStats.ts`, last 1200 frames) and `adaptive fx xN`
  when the effect load is below 1.

## Picking (rays against the level)

- Merged level shells (`arena:<mat>|wall` etc., 15k triangles on the classic arena, 125k on procedural ones) answer
  ray picks from a static triangle BVH (`world/triangleBvh.ts` [pure], installed by `world/fastPick.ts` at the merge in
  `visuals/arena.ts` / `home/HqBuilder.ts`). Results equal Babylon's brute force exactly (same Moller-Trumbore test,
  float64, nearest hit, lowest triangle index on ties). The mesh's geometry must not change after the call.
- Gameplay picks go through `metadataPicker(scene)` (`world/pickCandidates.ts`): Babylon's own `PickWithRay` /
  `MultiPickWithRay` over a scene view whose `meshes` are only the meshes with `metadata`, so the predicate is not
  run over 20k+ enemy part instances. Contract: pick-relevant `metadata` (`surface`, `enemy`, `turret`) is assigned when
  the mesh is created. The list is marked stale synchronously by wrapping the scene's `addMesh`/`removeMesh` (Babylon
  announces new meshes on a later tick).
- Arena and HQ set `skipPointerMove/Down/UpPicking`: nothing uses Babylon pointer events, and each click picked the
  whole scene.
- LOS stays on Havok raycasts (`Game.los`).

## Materials and shaders (hitches)

- Babylon marks a material's users dirty by scanning every mesh in the scene, on every property change. Never write a
  material property per frame (scorch decals fade with `mesh.visibility`, which is the same shader term); build
  materials created mid-fight inside `freshMaterial(() => ...)` (`visuals/freshMaterial.ts`), which skips the scan
  while the new material cannot have users yet. Item materials (`weapons/materials.ts` `surface`, `weaponGlow`,
  `heatMetal`, shells, paints, rims) do this.
- Arena pickups share accent glows (`loot/itemModels.ts`) and weapon rig materials (`weapons/model.ts`, `pickup`)
  per scene; never dispose them with one model. Viewmodel and previews keep their own (they animate them).
- `Game.warmShaders` compiles every pooled (disabled) mesh's shader through `visuals/warmPools.ts` (one job per
  material, geometry and instanced variant): `whenReadyAsync` skips disabled meshes, so pools used to compile on first
  use mid-fight. Blended unlit effect materials ignore non-uniform scaling (`flatEffectMaterial`), so stretching a
  pooled bolt, tracer, ring or decal no longer flips the `NONUNIFORMSCALING` variant; telegraph fills/lines and status
  marks set `ignoreNonUniformScaling` themselves (their materials do not pass `flatEffectMaterial`).
- **Warm only against the final lighting.** A variant includes the environment (`REFLECTION`, spherical harmonics:
  an async HDR load, `visuals/skyLight.ts`) and each material's light limit, so the compile jobs wait for
  `whenLightingFinal(scene)` (environment ready, 5 s cap; headless resolves at once). `warmShaders` used to run in
  the middle of the `Game` constructor: every pooled variant it compiled had 4 lights and no environment, no draw used
  it, and each pool still compiled on first use. `enemies.prebuild` stays synchronous (pools exist right away).
- **Light limits (`visuals/lightLimits.ts`).** Babylon's glTF loader raises `maxSimultaneousLights` of *every* scene
  material to the scene's light count (14 in an arena) after each `.glb` load. Prop loads finish during and after the
  arena build, so each one turned every compiled shader stale (a whole-scene recompile wave, mid-fight for a late
  load), the result depended on load timing (on the base commit the reactor and viewmodel took explosion light but
  the floor and walls did not), and 13-14 lights exceed SwiftShader's 14 vertex uniform blocks (the "uniform block
  count exceeds" compile errors). Glb loads go through `loadContainerKeepingLights` (restores the limits of existing
  materials in the same microtask chain), and `raiseLightLimits(scene)` lets every lit material take the scene's
  lights up to `PORTABLE_MAX_LIGHTS` (12) once, at a known time: in the arena right before the warm-up compiles, in
  the HQ after its build. Trade-off: large lit surfaces (floor, walls) run up to 12 light loops instead of 8 and now
  pick up explosion flashes; SwiftShader frame times did not change (`early` p50 18.0 -> 17.3 ms), real-GPU cost is
  unmeasured.
- **Never swap a material onto a mesh mid-run** without warming the swapped-in variant through the draw path.
  `material.forceCompilationAsync(mesh)` prepares defines on a fresh temporary sub-mesh, which did not match what a draw
  prepares after a swap (`VERTEX_PULLING_USE_INDEX_BUFFER` differed), so the variant still compiled on first use. Use
  `warmMaterialSwaps(mesh, mats)` (assigns each material and runs the mesh's own `isReady(true)`), as status marks
  (`EnemyManager.warmMarks`), ordnance rounds (`Ordnance.warm`, on a pooled round, not the template) and the viewmodel
  heat LEDs (`Weapon.warmLedSwaps`, also for a model built mid-run) do. Toggling extra meshes instead would avoid the
  swap but breaks the rig mesh budget (e2e-m3 B3, <= 45 meshes).
- Never enable or disable a light mid-run: it changes every lit mesh's light list, and every lit material compiles a
  new variant at once. The sealed south gate keeps its light enabled at intensity 0 (`visuals/atmosphere.ts`
  `setGateOpen`). Since lit materials take the first enabled lights up to their limit, the sealed gate's light now
  holds its slot from the start, as it already did once the gate opened.
- Never set `visibility` on an `InstancedMesh` (no effect, and Babylon logs a warning each time). Any per-frame Babylon
  warning is a leak: `Logger` prepends every message to one cache string (`Logger._LogCache`).

## Loading (startup, HQ and arena builds)

Scene builds are synchronous: the loading screen cannot repaint while `Game` / `HomeBase` construct, so build time is
time the screen looks frozen. Measured on the cloud container's CPU (SwiftShader; GPU-side readiness there is not
representative), procedural sector seed 777:

- **Geometry batching** (`visuals/geomBatch.ts`): the arena's ~7000 bevelled trim boxes (`ArenaBuilder.box`) and
  ~1000 floor plates (`ArenaFloor.plate`, gutter grates alone ~700) are built as world-space vertex data per material
  group and concatenated once in `merge()`, instead of a `Mesh` each merged right after. Same vertices, normals and
  indices (only 45-degree bevel strips may pick the other box-projection axis: float ties). Hosts' `box()` returns
  nothing now.
- **Procedural canvases cached per page** (`textures.ts` `cachedCanvases`): deterministic generators (weapon micro
  surfaces, slag pools, contact-grime masks, smoke and flame flipbooks) run once; later scenes only upload. Keys
  cover every input (`surfaceSourcesReady()` for generators that read the detail atlas). Never draw into a cached
  canvas.
- Arena build (`flow.lastTransition.buildMs`, three deploys): 7.8 / 7.2 / 6.9 s -> 6.3 / 4.7 / 4.2 s.
- **HQ clutter placement** (`propLibrary.ts` `footprintTester`): nine scene picks per candidate scanned every HQ
  mesh; the tester collects solid meshes and bounds once and ray-tests only those reaching the footprint (same
  answers on all 202 candidates, 1.87 -> 1.07 s for all of them, ~0.25 s of a real HQ build).
- **Shader prefetch** (`apps/client/src/core/shaderPreload.ts`): Babylon imports each shader chunk on first use, so
  the HQ's first compile waited on a request waterfall (31 chunks). The shaders every scene uses (PBR, standard,
  particles, shadows, post chain; GLSL or WGSL by backend) are imported right after the engine is created, in
  parallel with Havok and the fonts: requested at ~0.3 s instead of after `Flow` exists (~4 s here). Same chunk
  files, no duplicates.
- **Loading screen stays alive** (`LoadingScreen.tsx`, `motion.css`): a sweep across the progress bar and a pulse on
  the current stage animate only `transform` / `opacity`, which Chrome runs on the compositor thread, so they keep
  moving while a build blocks the main thread (nothing else on the screen can).

## Simulation scaling

- Enemy separation (`enemies/separation.ts` [pure]): uniform grid above 48 bodies, same pairs in the same order as
  the pairwise loop (bit-identical, tests).
- Navigation: a field change (tower placed/wrecked, survival retarget) re-plans at most `NAV_TUNING.replansPerFrame`
  (32) agents per frame; the rest follow their previous path until their turn (~130 ms for 250 agents at 60 Hz).
  Forced re-plans (`navV = -1`) are never deferred. `NavGrid` memoises string-pulled path tails per cell and field
  version (identical paths).
- Loot drops: several drops in one frame build the first model at once and the rest one per frame while in flight
  (`loot/LootField.ts` `pendingModels`).

## HUD

- `Store.set` keeps the previous reference for deep-equal plain data (`ui/store.ts` `samePlain`), so HUD blocks the
  game rebuilds every 20 Hz publish (`abilities`, `moves`, `conds`, `m5`, `m6`) no longer re-render their components.
  `runHud` publishes whole seconds. Per-tick values still bind through `LiveText` / `LiveBar`.

## Co-op

- Server tick and bandwidth are measured by `scripts/bench-coop.mjs` (headless `ServerGame`, no network). Snapshots
  are protobuf with quantised fields and per-enemy AI deltas (`ServerGame.netSnapshot`); the generic `ai` map
  (string-keyed values) is most of the bytes.

## Tests

- `tests/fast-pick.test.ts` (BVH = Babylon brute force on 3000 rays, scene picks, predicates), `tests/pick-candidates.test.ts`
  (metadata picker = scene picks under churn; same-tick mesh), `tests/fresh-material.test.ts`, `tests/separation.test.ts`
  (grid = pairwise loop, 5 crowds x 30 frames), `tests/navgrid-pull.test.ts` (memoised pull = plain pull),
  `tests/arena-gen.test.ts` (re-plan budget), `tests/adaptive-quality.test.ts` (controller, frame stats, setting),
  `tests/hud-store.test.ts`.
- Benchmarks: `scripts/bench-perf.cjs` (browser scenarios early / late / extreme / loot / extended, optional CPU
  profile with `BENCH_PROFILE=1`, new shader variants with `BENCH_EFFECTS=<prefix>`), `scripts/bench-coop.mjs`.
- Shader variants first compiled mid-fight (`BENCH_EFFECTS`), before -> after the warm-up timing, light-limit and
  material-swap fixes (2026-11): early 2 -> 0 (heat LEDs), loot 2 -> 1 (telegraph fill, burn mark), late 10 -> 4,
  extreme 6 -> 2, and 1275 -> 0 console errors over the four scenarios (the 13-light SwiftShader compile failures).
  After `LootField.prebuild` (bench now waits for `game.shaderWarmup`, as a GPU finishes it inside the loading hold;
  same bench on both, two runs each, drops are random per run): base early 2 / late 8-9 / extreme 0-6 / loot 0-1 (10-17
  in total) -> early 0 / late 4 / extreme 0 / loot 0. The 4 in `late` are three effects whose meshes were already
  disposed (expired drops) and one glass variant on a template. The remaining sim spikes (40-60 ms, ~6 new materials,
  ~12 meshes) are rare+ weapons building their rolled model: their glow materials are shared per energy colour,
  which is a continuous hue roll, so they cannot all be prebuilt.

## Not done yet

- Enemy rigs are ~75 instanced kit parts each (19k instances at 250 machines): rendering is instanced, but Babylon
  still evaluates every part node per frame (`_evaluateActiveMeshes`, world matrices). Baking the static parts under
  each animated node into one template mesh per kind would cut that several-fold; it is an art-pipeline change.
- Snapshot bandwidth: ~190 KB/s per player at 120 enemies. Packed per-archetype AI fields and interest management
  (send far machines less often) need a protocol change (`PROTOCOL_VERSION`, owner approval); the gateway has no
  WebSocket compression.
- Real-GPU frame times, GPU cost of the high preset and adaptive quality's feel are unmeasured (SwiftShader only).
- Scene builds still block the main thread in one piece (~4-6 s CPU here for an arena): splitting `Game` construction
  into yielding steps would let the stage list advance during the build. Real-GPU load times are unmeasured.
- Loot: epic+ rims and the rolled model of a rare+ weapon still build on that drop (one per frame at most); every base template, the common-rare rims and every finish's materials are prebuilt (`LootField.prebuild`).
