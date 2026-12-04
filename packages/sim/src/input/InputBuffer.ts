// Input buffering between the render-rate DOM and the 60 Hz sim (docs/systems/simulation.md, "Input buffering").
//
// - Buttons: `held` is the state at consume time; `pressed`/`released` are edge counts since the last consume,
//   so a tap shorter than a tick is never lost and an edge is never seen twice.
// - Look: deltas accumulate; `consume` moves them into the frame exactly once. The camera renders
//   `simYaw + pendingLook()` so mouse look has no added latency and is never double-counted.
// - Fire: each primary press records its sub-tick fraction so the shot resolves at the instant it was pressed.

export const Button = {
  Fire: 0,
  AltFire: 1,
  Jump: 2,
  Dash: 3,
  Crouch: 4,
  Interact: 5,
  Reload: 6,
  Ability1: 7,
  Ability2: 8,
  Ability3: 9,
  SwapNext: 10,
  SwapPrev: 11,
  Build: 12,
} as const;
export type Button = (typeof Button)[keyof typeof Button];
export const BUTTON_COUNT = 13;

/** Most fire presses recorded per tick; further presses inside one tick collapse into the last slot. */
export const MAX_FIRE_EVENTS = 4;

export interface InputFrame {
  /** Monotonic per client; acked by the server for reconciliation. */
  seq: number;
  /** The sim tick this frame is applied at. */
  tick: number;
  /** Bitmask of held buttons at consume time. */
  held: number;
  /** Press and release counts per button since the previous frame (index = Button). */
  pressed: Uint8Array;
  released: Uint8Array;
  /** Movement intent in [-1, 1], camera-relative (x = strafe, z = forward). */
  moveX: number;
  moveZ: number;
  /** Look deltas in radians accumulated over the tick. */
  lookYaw: number;
  lookPitch: number;
  /** Sub-tick fractions in [0, 1) of fire presses inside this tick; `fireCount` entries are valid. */
  fireSubtick: Float32Array;
  fireCount: number;
}

export function createInputFrame(): InputFrame {
  return {
    seq: 0,
    tick: 0,
    held: 0,
    pressed: new Uint8Array(BUTTON_COUNT),
    released: new Uint8Array(BUTTON_COUNT),
    moveX: 0,
    moveZ: 0,
    lookYaw: 0,
    lookPitch: 0,
    fireSubtick: new Float32Array(MAX_FIRE_EVENTS),
    fireCount: 0,
  };
}

/** Copy `src` into `dst` (prediction rings reuse frames instead of allocating). */
export function copyInputFrame(dst: InputFrame, src: InputFrame): InputFrame {
  dst.seq = src.seq;
  dst.tick = src.tick;
  dst.held = src.held;
  dst.pressed.set(src.pressed);
  dst.released.set(src.released);
  dst.moveX = src.moveX;
  dst.moveZ = src.moveZ;
  dst.lookYaw = src.lookYaw;
  dst.lookPitch = src.lookPitch;
  dst.fireSubtick.set(src.fireSubtick);
  dst.fireCount = src.fireCount;
  return dst;
}

const clamp1 = (v: number) => (v > 1 ? 1 : v < -1 ? -1 : v);

/**
 * Collects raw input between ticks. Timestamps are seconds on the caller's clock (the loop passes the same clock
 * it advances the sim with), so sub-tick fractions are exact relative to the tick boundaries.
 */
export class InputBuffer {
  private held = 0;
  private readonly pressed = new Uint8Array(BUTTON_COUNT);
  private readonly released = new Uint8Array(BUTTON_COUNT);
  private lookYaw = 0;
  private lookPitch = 0;
  private moveX = 0;
  private moveZ = 0;
  private readonly fireAt = new Float64Array(MAX_FIRE_EVENTS);
  private fireCount = 0;
  private seq = 0;

  press(b: Button, time: number): void {
    const bit = 1 << b;
    if (this.held & bit) return; // key repeat
    this.held |= bit;
    if (this.pressed[b] < 255) this.pressed[b]++;
    if (b === Button.Fire) {
      if (this.fireCount < MAX_FIRE_EVENTS) this.fireAt[this.fireCount++] = time;
      else this.fireAt[MAX_FIRE_EVENTS - 1] = time;
    }
  }

  release(b: Button): void {
    const bit = 1 << b;
    if (!(this.held & bit)) return;
    this.held &= ~bit;
    if (this.released[b] < 255) this.released[b]++;
  }

  /** Release everything (focus loss, pointer-lock exit, device recovery). Edges are recorded so holds end cleanly. */
  releaseAll(): void {
    for (let b = 0; b < BUTTON_COUNT; b++) if (this.held & (1 << b)) this.release(b as Button);
  }

  look(dYaw: number, dPitch: number): void {
    this.lookYaw += dYaw;
    this.lookPitch += dPitch;
  }

  /** Latest movement intent (axes or keys resolved by the caller); sampled at consume time. */
  setMove(x: number, z: number): void {
    this.moveX = clamp1(x);
    this.moveZ = clamp1(z);
  }

  /** Look delta not yet consumed by a tick: the camera adds it to the sim orientation at render time. */
  pendingLookYaw(): number {
    return this.lookYaw;
  }
  pendingLookPitch(): number {
    return this.lookPitch;
  }

  /**
   * Move everything gathered so far into `out` for the tick spanning [tickStart, tickStart + dt).
   * Fire presses stamped before the window count at 0, after it at the last representable fraction.
   */
  consume(out: InputFrame, tick: number, tickStart: number, dt: number): InputFrame {
    out.seq = ++this.seq;
    out.tick = tick;
    out.held = this.held;
    out.pressed.set(this.pressed);
    out.released.set(this.released);
    out.moveX = this.moveX;
    out.moveZ = this.moveZ;
    out.lookYaw = this.lookYaw;
    out.lookPitch = this.lookPitch;
    out.fireCount = this.fireCount;
    for (let i = 0; i < this.fireCount; i++) {
      const f = (this.fireAt[i] - tickStart) / dt;
      out.fireSubtick[i] = f < 0 ? 0 : f >= 1 ? 0.999 : f;
    }
    this.pressed.fill(0);
    this.released.fill(0);
    this.lookYaw = 0;
    this.lookPitch = 0;
    this.fireCount = 0;
    return out;
  }
}
