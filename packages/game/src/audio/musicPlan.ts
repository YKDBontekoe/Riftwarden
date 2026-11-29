/**
 * Score plan (pure, no WebAudio): which CC0 loop plays. The loops (assets/cc0/music, OpenGameArt CC0) set the mood
 * per state: HQ calm, prep tension, combat, boss. `intensity` (enemies alive against the cap, events, a boss, a low
 * reactor, the kill chain) is kept for the debug API and tests.
 */
export const MUSIC_TRACKS = ['hq', 'prep', 'combat', 'boss'] as const;
export type MusicTrack = (typeof MUSIC_TRACKS)[number];

export interface MusicInput {
  scene: 'hq' | 'arena';
  phase?: string;
  alive?: number;
  aliveCap?: number;
  boss?: boolean;
  event?: string | null;
  reactorFrac?: number;
  /** Mood tension (MoodDirector), 0..1. */
  tension?: number;
  chain?: number;
}

export interface MusicTarget {
  tracks: Record<MusicTrack, number>;
  intensity: number;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : Number.isFinite(v) ? v : 0);

/** How hot the fight is, 0..1 (monotone in every pressure input). */
export function musicIntensity(i: MusicInput): number {
  if (i.scene === 'hq' || i.phase !== 'combat') return 0;
  const crowd = clamp01((i.alive ?? 0) / Math.max(1, i.aliveCap ?? 42));
  const danger = 1 - clamp01(i.reactorFrac ?? 1);
  return clamp01(0.25 + crowd * 0.45 + (i.event ? 0.15 : 0) + (i.boss ? 0.3 : 0) + danger * 0.35 + Math.min(0.2, (i.chain ?? 0) * 0.025) + (i.tension ?? 0) * 0.1);
}

export function musicTarget(i: MusicInput): MusicTarget {
  const tracks: Record<MusicTrack, number> = { hq: 0, prep: 0, combat: 0, boss: 0 };
  if (i.scene === 'hq') {
    tracks.hq = 1;
    return { tracks, intensity: 0 };
  }
  const intensity = musicIntensity(i);
  if (i.phase === 'combat') {
    if (i.boss) tracks.boss = 1;
    else tracks.combat = 1;
  } else {
    tracks.prep = 1;
  }
  return { tracks, intensity };
}

/** Exponential approach with `dt` (frame-rate independent). */
export function ease(cur: number, target: number, dt: number, rate: number): number {
  return target + (cur - target) * Math.exp(-rate * Math.max(0, dt));
}
