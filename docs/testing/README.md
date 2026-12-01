# Testing

Pick checks by what you changed (the `verify` skill in `.claude/skills/verify/` encodes this):

| Change | Minimum | Also |
| --- | --- | --- |
| Pure rules (`packages/rules`) | `pnpm vitest run tests/<area>.test.ts`, then `pnpm test` | property/equivalence test for new logic |
| Game/presentation (`packages/game`, client UI) | `pnpm typecheck`, `pnpm test` | the matching browser suite sections (below), screenshots for visual work |
| Wire, sync, co-op | `pnpm test` (with DB), protocol suites | `cargo test` when the gateway is involved |
| Rust (`crates/`) | `cargo fmt --check`, `cargo clippy --all-targets --locked -- -D warnings`, `cargo test --locked` | |
| Shaders | `node --import tsx scripts/check-wgsl.mjs` | real-GPU look check (cannot be done headless) |
| Client build, service worker, assets | `pnpm build` | `node scripts/e2e-pwa.cjs` after a build; `tests/asset-manifest.test.ts` for CC0 assets |

Always: `pnpm lint` must not add warnings.

## Unit tests (Vitest)

All suites live in the root `tests/` folder (`vitest.config.ts` includes `tests/**/*.test.ts`). PostgreSQL-backed suites
skip unless `RIFT_TEST_DATABASE_URL` is set. Boundary tests: `architecture.test.ts` (dependency direction, purity),
`save-surface.test.ts` (save barrel exports), `net-events.test.ts` (wire event tags on both sides), `docs.test.ts`
(documentation links).
`desktop-release.test.ts` checks first-release tag lookup, annotated tags, and remote lookup failures.
`asset-manifest.test.ts` pins every third-party CC0 file to `assets/cc0/manifest.json` (licence, hash, budget); re-run
`node scripts/fetch-cc0.mjs` after changing `assets-src/cc0.sources.json`. `coplanar.test.ts` builds the classic arena and five procedural sectors headless (Havok via the worker's `loadHavok`)
and fails on flush faces of different materials (z-fighting; [`render-stability.md`](../systems/render-stability.md)).
`prop-plan.test.ts`, `music.test.ts` and `sfx-plan.test.ts`
cover the prop planner, HQ clutter, the adaptive score and the effect voice budget. e2e-combat section M (and B4) check that combat requests its sound cues.
`input.test.ts` covers browser pointer lock and the macOS native-capture lifecycle; real macOS input still requires a device check.
The desktop Rust crate has a credentialed CORS preflight test: `cargo test --manifest-path apps/client/src-tauri/Cargo.toml --locked` (requires platform Tauri build dependencies).

## Browser suites (Playwright, headless Chromium)

Most need `pnpm dev` running on :5173. Suites that need the backend run through a throwaway stack:
`node --import tsx scripts/with-stack.mjs node scripts/e2e-<suite>.cjs`. Run single sections by passing letters
(`node scripts/e2e-combat.cjs A,C`). All import `scripts/lib/harness.cjs` (launch, boot, check, waitFor, shot,
collectErrors); do not copy helpers.

| Suite | Covers |
| --- | --- |
| `e2e-m1` .. `e2e-m6`, `e2e-m10` | Milestone acceptance (sessions/persistence, loot, weapons, economy, towers/upgrades, survival director, biomes) |
| `e2e-combat` | Combat kit, elements, loot depth, sound hooks (sections A-N; M = sound requests incl. hostile telegraph cues (M3), straggler marks (M4), crossfire (M5), kill-chain frenzy (M6), surge callouts (M7), named elites (M8) and junk conversion (M9), N = new unique gear and Cascade Warhead) |
| `e2e-arenas` | Procedural arenas, loading screen, rifts, breaching |
| `e2e-runmap` | Run map, hubs, resume, Rift War, survival mode (`?test&map`) |
| `e2e-riftlevels`, `e2e-progression` | Rift Levels, unlock track, mastery, spikes, seasons; Warden XP and the lattice |
| `e2e-range` | Firing range + DPS meter |
| `e2e-polish`, `e2e-feel-polish`, `e2e-render-lifecycle` | Presentation, feel (incl. kill feel: drone vs tower kills, Kill impact setting), scene lifecycle |
| `e2e-mobile`, `e2e-pwa` | Touch controls (emulated phone); installability/offline/update (production build) |
| `e2e-desktop-mouse` | HQ movement, mouse look, pause, focus loss and arena firing through a simulated native mouse backend; real AppKit still needs a Mac |
| `e2e-accounts`, `e2e-sync` | Passkeys and offline sync (need the stack) |
| `e2e-construction-coop` | HQ construction; section X = real two-browser co-op (own stack, `node --import tsx`) |
| `e2e-coop-protocol.mjs`, `e2e-coop-map.mjs` | Co-op protocol with bot clients (own stack; needs a DB role that may create databases) |

CI runs unit + Rust + lint + build on every PR, plus the browser matrix accounts-and-sync, run-map and
construction-and-coop (`.github/workflows/ci.yml`).

### Known failures (do not chase these first)

- e2e-m1 **Z** "no runtime errors": SwiftShader failed to compile a hit-flash PBR variant (uniform limit); the cause
  is fixed (see "Fixed" below), the filter in e2e-runmap is still in place.
- e2e-m2 **C8/C9** fail on the pre-existing code, and so does **C11** (inventory in combat; also on `fbeac95`); A2/A6/D8/F1 are intermittent random-loot checks (F1 can also abort the suite when the rolled item cannot be equipped, `EQUIP NOW` disabled; scenario F run alone ends in a 90 s wait on both commits); H stops at
  `deploy(p, 2)` since the v11 progression restart.
- e2e-m3 **H1** is stale since the v11 restart (reads a weapon the wipe removed).
- Fixed (2026-11): the 13-14 light PBR variants SwiftShader cannot compile came from Babylon's glTF loader raising
  every scene material's light limit after each prop load, not from the warm-up itself; limits are now capped at 12
  (`visuals/lightLimits.ts`, [`performance.md`](../systems/performance.md)). The "no console errors" checks pass again
  in e2e-combat Z, e2e-arenas Z, e2e-render-lifecycle, e2e-range, e2e-m5, e2e-polish ("no page errors") and e2e-m3
  C/D; e2e-m2 I4 and e2e-m1 Z were not re-run (e2e-m1 stops at A5 first).
- Flaky: e2e-polish B1 (wreck on kill) fails for some kinds only in a full-suite run (order-dependent; passes alone on
  this and the base commit); e2e-arenas C2 depends on where the random walker is when the tower drops (6 of 8 runs
  passed on one commit, 7 of 7 on the other, no nav code involved).
- e2e-m1 A5 (deployment terminal label) and e2e-m6 E4/D5/D6/H2/I1 also fail on `88c0d92`.
- e2e-m6 B6/B7/C4 fail identically on older commits (fast-pace speeds); C1 is timing-flaky under load. I1 (ten-wave
  bank run) is flaky: it passes or runs out of time depending on the random run. K1 waited for the run notes to be
  *visible*, but since #51 they sit in the collapsed "Full breakdown" disclosure; it now waits for them attached.
- e2e-m2 I3 (meshes flat over 3 loot cycles) also fails on `e107958` (mesh count wobbles by ~12 between cycles).

Details and older numbers: [`history.md`](history.md).

- Lit materials take at most 12 lights (`PORTABLE_MAX_LIGHTS`); 13+ exceeded SwiftShader's
  `GL_MAX_VERTEX_UNIFORM_BUFFERS (14)` ("uniform block count exceeds"), which caused the old "no console errors" failures.

## Driving the game from a test (`?test`)

`/?test` sets `input.forceCapture` (no pointer lock) and exposes `window.__rift` (`apps/client/src/core/debugApi.ts`):
`state()`, `look(yaw, pitch)`, `advance(seconds)` (fixed 60 Hz simulation, no rendering), `stopLoop()`, `render(frames)`,
`killAll()`, `leakStats()`, `hud` (the HUD store), `spawnLoot`, `teleport`, `makeItem`, `grant`, `previewLoading`, plus `flow`, `profile`,
`game`, `home`, `dev`. Drive input with `game.input.simulateKey(code, down)` / `simulateMouse(button, down)`.
`?test` keeps screen motion off (no exit ghosts, entrances, HQ fly-in or loading fade wait) so suites see a still UI;
`&motion` turns it on (how to inspect it: [`ui-design-system.md`](../systems/ui-design-system.md) "Screen motion").

`?test` defaults (keep legacy suites stable): classic arena (`&procedural` opts in), classic endless run (`&map`), local
war (`&war`), everything unlocked (`&locks` or `&account` keeps the real track), no item thumbnails (`&thumbs`), no live
item stage (`&stage`), no touch fullscreen (`?touch` forces touch mode).

SwiftShader tips: the high preset takes ~1 s per frame; call `stopLoop()`, wait for `game.scene.environmentTexture`, then
interleave `advance(1/60)` + `render(1)`; let the page idle between renders of new viewpoints (async shader compiles);
particles only age while rendering. Take screenshots with a long timeout.

## Local databases (cloud container)

```bash
# PostgreSQL throwaway cluster on 55432 (run as the postgres user), Redis on 56379
export RIFT_TEST_DATABASE_URL=postgres://rift@127.0.0.1:55432/rift_test
export RIFT_TEST_REDIS_URL=redis://127.0.0.1:56379
```

## Tools

`scripts/bench-perf.cjs` (performance scenarios early/late/extreme/loot/extended: frame-time percentiles, draws, heap, spikes; `BENCH_PROFILE=1` adds CPU-profile hotspots, `BENCH_EFFECTS=<prefix>` dumps shader variants compiled mid-fight; see [`performance.md`](performance.md)), `scripts/bench-coop.mjs` (headless co-op server: tick cost, snapshot/event bytes; `node --import tsx scripts/bench-coop.mjs 2 120 30`), `scripts/playtest.cjs` (bot plays N waves, prints pacing), `feel-shots.cjs`, `vfx-shots.cjs`, `loot-shots.cjs`, `facility-shots.cjs` (matched wide environment captures: walls, skyline, overview, late-wave breach, tower levels, low preset; run it before and after a change, `RIFT_URL` selects the server; [`facility.md`](../systems/facility.md)),
`item-sheet.cjs`, `ui-shots.cjs` + `ui-diff.cjs` (UI regression captures), `smoke-stack.mjs` (deploy smoke).
