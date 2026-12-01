# Known limitations and follow-ups

Cross-cutting limitations. System-specific gaps are listed under "Not done yet" in each
[`systems/`](systems/README.md) note; check there first.

## Verification gaps

- Real-GPU frame rate, transition time and look are unmeasured: development runs on headless SwiftShader. Profile with
  F3 on target hardware (it shows 1% / 0.1% lows and the p99 frame time). WebGPU stays opt-in (Settings > Renderer,
  `?webgpu`) until checked on a real GPU.
- Adaptive quality cannot be exercised headless (every SwiftShader frame is over its 250 ms cut-off); only the
  controller and its wiring are tested. Its feel on real hardware is unverified.
- Benchmarks (`scripts/bench-perf.cjs`) measure CPU-side simulation exactly; their render times are software GL and
  not representative of a GPU. The scenarios vary somewhat run to run (async compiles, loot ids), so compare medians of
  repeated runs.
- High preset cost (SSR + SSAO + MSAA + up to 12 lights on lit PBR) is unmeasured on real GPUs; the Performance preset
  drops SSR/SSAO/shadows/MSAA. Lit materials take the scene's lights up to 12 (`visuals/lightLimits.ts`); before that
  cap, the glTF loader raised them to 14 at timing-dependent moments, so large surfaces (floor, walls) now run more
  light loops than some did before and also pick up explosion flashes.
- Kill feel (hitstop, kill shake, flashes; `rules/combat/killFeel.ts`) and the compact arena layout were raised and
  shaped without a real-GPU play session: at real frame rates the stop may read too long or too short. Tune with
  Settings > Accessibility > Kill impact, then move the numbers in `KILL_FEEL`.
- Scene builds block the main thread in one piece (the loading screen's sweep keeps moving on the compositor, the stage
  list does not advance during the build); real-GPU load times are unmeasured.
- A rare+ weapon drop still builds its own rolled model on that frame (40-60 ms of CPU plus its glow materials, shared
  per energy colour, which is a continuous hue roll); every base template and finish is prebuilt
  (`LootField.prebuild`, `docs/systems/performance.md`).
- The facility exterior (`docs/systems/facility.md`) adds ~50 draw calls and ~10% to SwiftShader render p50 in the
  `early`/`late` benches; its real-GPU cost is unmeasured. A rare multi-second SwiftShader stall in the `late` bench
  (no new shader, no JS hotspot: native GPU-process time) is present on the base commit too.
- No real-device check of mobile (iOS Safari fullscreen/orientation, Android install banner, phone frame rates).

## Engine and browser behaviour

- Transitions wait for `whenReadyAsync` (cap 8 s). The arena scene sometimes reports not-ready again after the first
  resolve (render targets); harmless.
- Closing a terminal with Esc cannot re-acquire pointer lock (browser rule): the pause overlay asks for a click. E closes
  and re-locks.
- Graphics quality applies immediately in the HQ (rebuild), on the next scene in the arena.
- The HQ item preview has its own WebGL context while a terminal is open (released on close).
- Gate frame pillars near the openings are visual only (no collider).

## Gameplay and balance

- Balance is first-pass across the board: enemy HP grows faster than item power in very deep endless runs; drop rates and
  weights are in `packages/rules/src/loot/drops.ts` / `rarity.ts`; economy numbers in `economy/config.ts` and
  `economy/recipes.ts`; progression pacing is pinned by `tests/progression-sim.test.ts`.
- Item names are not regenerated after affix rerolls. Weapon attachments are not swappable.
- Only weapons have sockets (gear sockets were removed in save v3).
- Arc Conductor arcs stay untyped (`none`) damage.
- Junk commons turn into salvage only in solo runs; co-op drops keep every common. Co-op replicas show a named elite's
  modifier name, not its title (the banners do carry the title).
- A run closed mid-node is recorded as `interrupted` (secured rewards kept, unsecured lost); only map runs closed after a
  completed node resume, and online runs never resume.
- Sound effects are CC0 samples (`docs/systems/cc0-art-music.md`); combat, warnings, loot, hull hits, UI clicks and
  enemy bolts have cues; telegraphed ground attacks warn when they arm near the drone and thump when they land (one shared pair of cues, not per archetype); per-archetype enemy cues, ambience and captions are not in yet. The music loops and effect samples were
  chosen by licence, metadata and duration, not by ear, so the owner should audition and swap them in `assets-src/cc0.sources.json`.

## Trust

- Solo runs simulate on the client; the server replays loot streams and ceilings (`runCheck.ts`) but solo Rift War
  reports and co-op airborne flags are trusted.

- Yard floodlight masts and open-yard prop vignettes have no collision (visual only, like all scanned props): the drone and shots pass through them.
