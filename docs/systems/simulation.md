# Simulation (Riftwarden 2.0)

The 2.0 simulation lives in `packages/sim`. It is renderer-free, runs at a fixed timestep and is deterministic. The
same code serves:
- solo play;
- the co-op server (`apps/worker`, sim role);
- client-side prediction.

Rapier (`@dimforge/rapier3d-deterministic`) is the only physics engine. The full migration plan and its checkpoints
are recorded in the C1 gate report, [`../testing/bench/c1-gates.md`](../testing/bench/c1-gates.md).

**Status:** C2 foundations. Gameplay still runs on 1.x `packages/game` until C3.

## Boundaries

- No DOM and no Node typings. `packages/sim/tsconfig.json` uses `lib: ["ES2023"]` and `types: []`, so environment
  globals fail to compile.
  - Check: `npx tsc -p packages/sim/tsconfig.json`.
- Imports are limited to `@riftwarden/{rules,protocol,sim}`, plus Rapier, and Rapier only under `physics/`.
- Nondeterministic APIs are banned: `Math.random`, `Date.now`, `performance.now`.
- Both rules are enforced by `tests/architecture.test.ts` ("2.0 sim boundary").

## Handles (`ecs/handles.ts`)

A handle is a `u32` made of a 20-bit slot index and a 12-bit generation. Generation 0 is never issued, so `NO_HANDLE`
(0) is never live.

Aliasing is impossible by construction:
- **Quarantine.** Freed slots wait in a FIFO quarantine for `quarantineTicks` before reuse. Set this longer than any
  window that can still hold a handle: lag-compensation history, snapshot baselines, interpolation, events.
- **Retirement.** A slot whose generation reaches `GEN_MAX` is retired instead of wrapping.

Iteration (`liveSlots`) is in ascending slot order, so it is deterministic. `reserve` grows capacity; call it only at
load or wave boundaries.

## Fixed timestep (`core/time.ts`)

- `SIM_HZ` is 60 everywhere.
- `FixedStepClock.advance(frameDt)` returns the ticks to run and `alpha`, the interpolation factor between the
  previous and current tick state.
- Frame gaps are clamped to 0.25 s. At most 4 ticks run per frame; the rest is dropped, not replayed.
- A 1e-9 s slack absorbs floating-point drift. Two half-tick frames used to sum to just under one tick and lose it.
- `reset()` is called on resume after a pause or device recovery.

## Input (`input/InputBuffer.ts`)

**Collection.** Render-rate DOM input is collected between ticks:

| Input | Handling |
| --- | --- |
| Buttons | `held` (state at consume) plus `pressed`/`released` edge counts. A tap shorter than a tick is kept and seen exactly once. Key repeat is ignored. |
| Look | Look deltas accumulate and move into the frame once. The camera renders `simYaw + pendingLookYaw()`, which adds no look latency. |
| Fire | Each fire press carries its sub-tick fraction (`fireSubtick`), so a shot resolves at the instant it was pressed. Up to 4 presses per tick. |

**Frames.** Each `InputFrame` has a monotonic `seq` (acked by the server for reconciliation) and its `tick`. Frames are
reused through `copyInputFrame`; there are no allocations per tick.

## Tests

`tests/sim-foundations.test.ts` covers:
- handle quarantine, retirement, a 20k-tick churn property (no handle value is issued twice), and iteration order;
- clock rate independence (60 Hz vs 144 Hz), the step cap, drop and reset;
- input edges, holds, look accounting, sub-tick fire, and release-all.

## Not done yet

- Rapier world and `PlayerBody` (`KinematicCharacterController`).
- Level colliders, spatial grid, hit shapes, stores, events.
- Gameplay port (C3), netcode (C4).
