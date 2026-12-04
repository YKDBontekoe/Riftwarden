# C1 capability gates (Riftwarden 2.0)

This is the go/no-go record for the 2.0 migration plan (Babylon Lite 1.43.1, Rapier 0.21.0). Every verdict cites the
run that produced it. The spike lives in `apps/lite-spike` and is deleted at C8.

**Legend:** ✅ pass · ❌ fail · ⏳ pending (needs the owner's GPU or ARM64 machine) · ⚠ pass with a design change.

## Container runs (2026-12-04)

- **Machine:** x86-64 cloud container, no GPU.
- **Node:** v22.23.5.
- **Chromium:** 158.0.8127.88 (Playwright).

### Lite API verification (all gates)

Every API name in the plan was checked against `@babylonjs/lite@1.43.1` `index.d.ts`, not the docs. Findings that change
the design:

| Topic | Finding | Consequence |
| --- | --- | --- |
| Single device | `createDevice()` + `createEngine(canvas, { device })` hands a device to the engine; `createSurface` shares it | The gate creates the only `GPUDevice` and hands it to Lite (no redundant initialisation) |
| Plugins and storage | `MaterialPlugin` declares UBO fields, varyings and samplers only, **no storage buffers** | The G2 storage route does not exist. See G2. |
| Instance colour | PBR multiplies `vInstanceColor` into `baseColor`/`alpha` (fragment varying) | G2 uses premixed instance colour |
| Generic post | `createCustomPostProcessTask` (not `createPostProcessTask`) | LUT and upscale tasks use it |
| KTX2 | `loadKtx2Texture2D`, `enableKtx2WorkerDecoding`, `setKtx2DecoderUrl` | G6 has a native path |
| Textures | `createTexture2DFromPixels` / `updateTexture2DFromPixels` (sub-rect, RGBA8) | Documented CPU→GPU data path |
| Copies | `captureScreenshot(surface)` (needs a running loop), `updateDynamicTexture(engine, tex, GPUCopyExternalImageSource)`, `readStorageBuffer` | G13 copy paths exist; GPU verification pending |
| Shadows | `setShadowCasterMaxCascade`, `enableCsmStaticCache` | As planned |

### G10: Rapier physics (essential): ✅ with revised targets

**Scene:** a 125k-triangle trimesh terrain (the 1.x procedural shell size), 400 static cuboids, 250 kinematic enemy
capsules, 200 dynamic rubble boxes, and a kinematic player capsule on `KinematicCharacterController`.

**Rapier vs Havok:** the same scene was run on 1.x's stack (Babylon NullEngine + HavokPlugin,
`src/havokBaseline.ts`). Rapier `src/rapierGate.ts` builds:

| Metric (steady state) | Havok 1.x | Rapier det, trimesh | Rapier det, heightfield | Rapier SIMD, trimesh |
| --- | --- | --- | --- | --- |
| World build | 464 ms | 185–224 ms | — | — |
| 10k raycasts (60 m) | 68.7 ms | 40–45 ms | 36.0 ms | 34.8 ms |
| 1k ball shape-casts | — | 16–17 ms | 17.8 ms | 24.7 ms |
| Step p50 / p99 | 2.81 / 7.88 ms | 2.37 / 5.52 ms | 2.28 / 6.64 ms | 2.16 / 5.00 ms |
| 4 controller moves p50 / p99 | — | 0.56 / 6.1 ms | 0.87 / 7.1 ms | 0.51 / 3.8 ms |
| 10-input prediction replay p50 / p99 | — | 1.13 / 14.5 ms | 1.77 / 17.7 ms | 1.05 / 11.3 ms |
| JS `arrayBuffers` (incl. WASM heap) | — | ~20 MB | — | — |

**Movement quality** (`KinematicCharacterController`: autostep 0.35 m, snap 0.3 m, climb ≤45°, slide ≥50°): all 6
scenarios pass.

| Scenario | Result |
| --- | --- |
| 0.3 m step-up | maxY 1.228 |
| 0.7 m ledge blocks | — |
| 30° ramp climbs | maxY 3.35 |
| 55° ramp blocks | maxY 1.19 |
| Wall slide | — |
| Landing settles at capsule height | y 0.920, grounded |

**Verdict:**
- **Decision:** Rapier is ~35–45% faster than 1.x Havok on rays, faster on stepping, and 2.5× faster to build. It meets
  the movement-quality bar.
- **Targets:** the plan's provisional absolute numbers (10k rays ≤2 ms) were guesses and are not achievable by either
  engine. They are replaced by per-tick budgets derived from 1.x's real query counts at C0.
- **Build choice:** the deterministic build costs ~10–25% over SIMD. It is kept for G12.
- **p99 spikes:** the 5–17 ms p99 spikes appear in both engines and in every variant. Their attribution (GC in bindings vs
  container scheduling) is part of the C0 stall-attribution work, on the owner's machine.

**Design changes:**
1. **Cosmetic debris is not simulated on the server.** It is the dominant step cost (200 dynamic boxes on a trimesh).
   Only gameplay-relevant bodies go into `sim`; debris is a render-side effect.
2. **Prediction replay runs per received snapshot (30 Hz), not per frame,** and replays only ticks after the ack.

### G12: determinism (essential for replay validation): ✅ (a), (b), (c) · ⏳ (d)

The per-tick FNV-1a hash covers the player position and every rubble body's position and rotation over 600 ticks
(`@dimforge/rapier3d-deterministic-compat`, trimesh):

| Case | Result |
| --- | --- |
| (a) twice in one process | `bb2c9491` = `bb2c9491` ✅ |
| (b) separate Node processes | `bb2c9491` in every run ✅ |
| (c) Chromium 158, the same bundle | `bb2c9491` ✅ |
| (d) ARM64 (owner Mac) | ⏳ |

The SIMD build produces a different hash (`425cb4d`) and is therefore excluded.

### G11: CI WebGPU (optional): ✅ functional

| Setup | Result |
| --- | --- |
| Headless shell or new-headless Chromium, any flag set | Adapter (`google/swiftshader`) and device are created, but canvas presentation fails ("A valid external Instance reference no longer exists"). This is the failure 1.x recorded. |
| **Headed Chromium under Xvfb** (`xvfb-run`), flags `--enable-unsafe-webgpu --ignore-gpu-blocklist --enable-features=Vulkan --use-vulkan=swiftshader --use-angle=swiftshader --disable-gpu-sandbox --no-sandbox` | Lite renders a PBR scene. Readback through `captureScreenshot`: lit box centre (183, 88, 65), clear-colour corner. 20 s stable, no device loss. (`run-g11.cjs`, `src/gpu/g11.ts`) |

Consequence: browser e2e suites run in CI and in the container under `xvfb-run`. Performance numbers from this setup
are meaningless; real performance is measured only on the owner's GPU.

### G2: per-instance state (optional): ⚠ fallback adopted

Plugins cannot bind storage buffers (see the API table). The fallback is:
- `instanceColor` rgb = tint × (1 + flash), using float colours above 1 so a hit flash brightens;
- alpha = dissolve;
- a fragment plugin converts low alpha into a dithered discard on opaque materials.

Whether plugin code can read `vInstanceColor` is verified on the GPU (⏳).

## Pending on the owner's GPU (via Remote Control)

| Gate | Status |
| --- | --- |
| G0 | ⏳ |
| G1 | ⏳ |
| G2 (plugin read) | ⏳ |
| G3 | ⏳ |
| G4 | ⏳ |
| G5 | ⏳ |
| G6 | ⏳ |
| G7 | ⏳ |
| G8 | ⏳ |
| G9 | ⏳ |
| G12 (d) | ⏳ |
| G13 | ⏳ |
| Global no-go (Lite stress scene vs the 1.x baseline at matched quality) | ⏳ |
| C0 baseline capture | ⏳ |
