import { ease, type MusicInput, musicTarget, MUSIC_TRACKS, type MusicTrack } from './musicPlan';
import { sfx } from './Sfx';

const URLS: Record<MusicTrack, string> = {
  hq: new URL('../assets/cc0/music/hq.mp3', import.meta.url).href,
  prep: new URL('../assets/cc0/music/prep.mp3', import.meta.url).href,
  combat: new URL('../assets/cc0/music/combat.mp3', import.meta.url).href,
  boss: new URL('../assets/cc0/music/boss.mp3', import.meta.url).href,
};
/** Seconds of overlap when a loop wraps (the CC0 tracks are not all cut as seamless loops). */
const LOOP_XFADE = 2;

interface TrackState {
  gain: GainNode;
  level: number;
  buffer: AudioBuffer | null;
  loading: boolean;
  nextStart: number;
}

/**
 * The score: the CC0 loops crossfaded by game state (`musicPlan.ts` decides, this only plays). Lives on the shared
 * `Sfx` context and its music bus, so the master volume, the tactical-mode lowpass and the compressor apply. One
 * instance for the whole app: the score carries across scene transitions and crossfades HQ -> prep -> combat.
 */
export class Music {
  private tracks = new Map<MusicTrack, TrackState>();
  private target = musicTarget({ scene: 'hq' });
  /** Last applied state, for tests and the debug API. */
  state = { tracks: { hq: 0, prep: 0, combat: 0, boss: 0 } as Record<MusicTrack, number>, intensity: 0 };

  update(dt: number, input: MusicInput): void {
    const ctx = sfx.context;
    const out = sfx.musicOut;
    if (!ctx || !out) return;
    this.target = musicTarget(input);
    for (const id of MUSIC_TRACKS) {
      const want = this.target.tracks[id];
      let t = this.tracks.get(id);
      if (!t && want > 0) t = this.track(ctx, out, id);
      if (!t) continue;
      // Fade in over ~2.5 s, out a little faster, so a boss entrance takes over quickly.
      t.level = ease(t.level, want, dt, want > t.level ? 1.2 : 1.8);
      t.gain.gain.setTargetAtTime(t.level, ctx.currentTime, 0.05);
      this.state.tracks[id] = t.level;
      if (t.buffer) this.keepLooping(ctx, t);
    }
    this.state.intensity = this.target.intensity;
  }

  private track(ctx: AudioContext, out: AudioNode, id: MusicTrack): TrackState {
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(out);
    const t: TrackState = { gain, level: 0, buffer: null, loading: true, nextStart: 0 };
    this.tracks.set(id, t);
    void fetch(URLS[id])
      .then((r) => r.arrayBuffer())
      .then((data) => ctx.decodeAudioData(data))
      .then((buffer) => {
        t.buffer = buffer;
        t.loading = false;
        t.nextStart = ctx.currentTime + 0.05;
      })
      .catch(() => {
        t.loading = false; // music is optional: a missing file leaves the layers and the effects
      });
    return t;
  }

  /** Start the next pass of a loop shortly before the current one ends, overlapping by LOOP_XFADE. */
  private keepLooping(ctx: AudioContext, t: TrackState): void {
    if (!t.buffer || ctx.currentTime < t.nextStart - 1) return;
    if (t.level < 0.001 && t.nextStart < ctx.currentTime) {
      // Silent: do not keep a muted track running, but resume in sync when it comes back.
      t.nextStart = ctx.currentTime + 0.05;
      return;
    }
    const src = ctx.createBufferSource();
    src.buffer = t.buffer;
    const fade = ctx.createGain();
    const at = Math.max(ctx.currentTime + 0.01, t.nextStart);
    const len = t.buffer.duration;
    const x = Math.min(LOOP_XFADE, len / 4);
    fade.gain.setValueAtTime(0, at);
    fade.gain.linearRampToValueAtTime(1, at + x);
    fade.gain.setValueAtTime(1, at + len - x);
    fade.gain.linearRampToValueAtTime(0, at + len);
    src.connect(fade).connect(t.gain);
    src.start(at);
    src.stop(at + len + 0.05);
    t.nextStart = at + len - x;
  }
}

export const music = new Music();
