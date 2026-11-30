import { SFX_FILES } from './sfxPlan';

/**
 * Decoded CC0 sound-effect samples. The whole set is small (mono 64 kbit/s, a few KB each), so it is fetched and
 * decoded once, right after the first audio gesture, and a cue never waits for a download mid-fight. A file that
 * fails to load is simply silent (sound is optional). Split per scene if the set outgrows ~1 MB.
 */
export class SfxBank {
  private buffers = new Map<string, AudioBuffer>();
  private started = false;

  /** Start loading every sample (idempotent). */
  load(ctx: AudioContext): void {
    if (this.started) return;
    this.started = true;
    for (const id of SFX_FILES) {
      const url = new URL(`../assets/cc0/sfx/${id}.mp3`, import.meta.url).href;
      void fetch(url)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
        .then((data) => ctx.decodeAudioData(data))
        .then((buffer) => void this.buffers.set(id, buffer))
        .catch(() => {});
    }
  }

  get(id: string): AudioBuffer | undefined {
    return this.buffers.get(id);
  }

  /** Samples decoded so far (tests and the debug API). */
  get size(): number {
    return this.buffers.size;
  }
}
