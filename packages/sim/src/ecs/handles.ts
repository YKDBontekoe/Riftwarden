// Stable entity handles: u32 = 20-bit slot index | 12-bit generation (docs/systems/simulation.md, "Handles").
//
// Aliasing is impossible by construction, not by probability:
// - a freed slot sits in a FIFO quarantine for at least `quarantineTicks` before reuse, which is longer than any
//   window that may still hold its handle (lag-compensation history, snapshot baselines, interpolation, events);
// - a slot whose generation reaches GEN_MAX is retired forever instead of wrapping to a generation an old handle
//   could still carry.
// Generation 0 is never issued, so the zero handle (NO_HANDLE) never names a live entity.

export type Handle = number & { readonly __handle: unique symbol };

export const INDEX_BITS = 20;
export const GEN_BITS = 12;
export const MAX_SLOTS = 1 << INDEX_BITS;
const INDEX_MASK = MAX_SLOTS - 1;
export const GEN_MAX = (1 << GEN_BITS) - 1;
export const NO_HANDLE = 0 as Handle;

export const handleIndex = (h: Handle): number => h & INDEX_MASK;
export const handleGeneration = (h: Handle): number => h >>> INDEX_BITS;
const makeHandle = (index: number, gen: number): Handle => (((gen << INDEX_BITS) | index) >>> 0) as Handle;

export interface HandlePoolOptions {
  /** Initial slot capacity; grows by doubling (only at caller-chosen points, see `reserve`). */
  capacity: number;
  /** Minimum ticks a freed slot waits before reuse. Must exceed every window that may still hold a handle. */
  quarantineTicks: number;
}

/** Issues and validates handles for one store. Iteration order over live slots is dense slot order (deterministic). */
export class HandlePool {
  private gen: Uint16Array;
  private live: Uint8Array;
  /** FIFO ring of freed slots with the tick they were freed. */
  private freeSlot: Int32Array;
  private freeTick: Int32Array;
  private freeHead = 0;
  private freeCount = 0;
  /** Next never-used slot. */
  private fresh = 0;
  private liveCount = 0;
  private retiredCount = 0;
  private readonly quarantine: number;

  constructor(opts: HandlePoolOptions) {
    if (opts.capacity < 1 || opts.capacity > MAX_SLOTS) throw new RangeError(`capacity ${opts.capacity}`);
    this.gen = new Uint16Array(opts.capacity);
    this.live = new Uint8Array(opts.capacity);
    this.freeSlot = new Int32Array(opts.capacity);
    this.freeTick = new Int32Array(opts.capacity);
    this.quarantine = opts.quarantineTicks;
  }

  get capacity(): number {
    return this.gen.length;
  }
  get count(): number {
    return this.liveCount;
  }
  get retired(): number {
    return this.retiredCount;
  }

  /** Allocate a handle at `tick`, or NO_HANDLE when every slot is live, quarantined or retired. */
  alloc(tick: number): Handle {
    let index: number;
    if (this.freeCount > 0 && tick - this.freeTick[this.freeHead] >= this.quarantine) {
      index = this.freeSlot[this.freeHead];
      this.freeHead = (this.freeHead + 1) % this.freeSlot.length;
      this.freeCount--;
    } else if (this.fresh < this.gen.length) {
      index = this.fresh++;
    } else {
      return NO_HANDLE;
    }
    const g = this.gen[index] + 1; // 0 is never issued
    this.gen[index] = g;
    this.live[index] = 1;
    this.liveCount++;
    return makeHandle(index, g);
  }

  /** Free a live handle at `tick`. Returns false (and changes nothing) for stale or foreign handles. */
  free(h: Handle, tick: number): boolean {
    if (!this.isAlive(h)) return false;
    const index = handleIndex(h);
    this.live[index] = 0;
    this.liveCount--;
    if (this.gen[index] >= GEN_MAX) {
      this.retiredCount++; // never reused: its next generation would wrap
      return true;
    }
    const tail = (this.freeHead + this.freeCount) % this.freeSlot.length;
    this.freeSlot[tail] = index;
    this.freeTick[tail] = tick;
    this.freeCount++;
    return true;
  }

  isAlive(h: Handle): boolean {
    const index = handleIndex(h);
    return h !== NO_HANDLE && index < this.fresh && this.live[index] === 1 && this.gen[index] === handleGeneration(h);
  }

  /** Grow capacity (call at load or wave boundaries, never mid-tick in a hot path). */
  reserve(capacity: number): void {
    if (capacity <= this.gen.length) return;
    if (capacity > MAX_SLOTS) throw new RangeError(`capacity ${capacity}`);
    const grow = <T extends Uint16Array | Uint8Array | Int32Array>(a: T, make: (n: number) => T): T => {
      const b = make(capacity);
      b.set(a);
      return b;
    };
    // The free ring is unrolled into the new arrays in FIFO order.
    const slots = new Int32Array(capacity);
    const ticks = new Int32Array(capacity);
    for (let i = 0; i < this.freeCount; i++) {
      const j = (this.freeHead + i) % this.freeSlot.length;
      slots[i] = this.freeSlot[j];
      ticks[i] = this.freeTick[j];
    }
    this.gen = grow(this.gen, (n) => new Uint16Array(n));
    this.live = grow(this.live, (n) => new Uint8Array(n));
    this.freeSlot = slots;
    this.freeTick = ticks;
    this.freeHead = 0;
  }

  /** Live slot indices in ascending order (deterministic iteration). `out` is reused; returns the count. */
  liveSlots(out: Int32Array): number {
    let n = 0;
    for (let i = 0; i < this.fresh; i++) if (this.live[i] === 1) out[n++] = i;
    return n;
  }

  /** The current handle of a live slot (for iteration via `liveSlots`). */
  handleAt(index: number): Handle {
    return this.live[index] === 1 ? makeHandle(index, this.gen[index]) : NO_HANDLE;
  }
}
