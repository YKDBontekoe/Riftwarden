/**
 * Sound-effect plan (pure, no WebAudio): which sample a cue plays, how loud and how fast, and whether a voice is
 * available. The CC0 samples (`assets/cc0/sfx`, ids = `<cue file group>-<n>`) are mapped to cues here; `Sfx.ts` only
 * plays what this decides. Randomness is injected so tests are deterministic.
 */
export type SfxBusId = 'sfx' | 'ui';

export interface CueDef {
  /** Sample ids (`assets/cc0/sfx/<id>.mp3`); one is picked per play. */
  files: readonly string[];
  bus: SfxBusId;
  /** Linear gain before the bus (the files are loudness-normalised, so this sets the cue's place in the mix). */
  gain: number;
  /** Playback-rate variation, uniform in [1 - spread, 1 + spread]. */
  pitchSpread: number;
  /** Higher steals the quietest lower-priority voice when the budget is full. */
  priority: number;
  /** Simultaneous voices of this cue. */
  maxVoices: number;
  /** Minimum seconds between two plays of this cue. */
  cooldown: number;
  /** Positional cues beyond this many metres are skipped (no voice spent). */
  range: number;
  /** Base playback rate (a sample reused for another cue at a different pitch); default 1. */
  rate?: number;
}

export const CUES = {
  shotPlasma: { files: ['shot-plasma-1', 'shot-plasma-2', 'shot-plasma-3'], bus: 'sfx', gain: 0.55, pitchSpread: 0.06, priority: 2, maxVoices: 4, cooldown: 0.03, range: 60 },
  shotRail: { files: ['shot-rail-1'], bus: 'sfx', gain: 0.8, pitchSpread: 0.05, priority: 3, maxVoices: 2, cooldown: 0.08, range: 80 },
  shotLauncher: { files: ['shot-launcher-1'], bus: 'sfx', gain: 0.8, pitchSpread: 0.05, priority: 3, maxVoices: 2, cooldown: 0.1, range: 80 },
  shotSwarm: { files: ['shot-swarm-1'], bus: 'sfx', gain: 0.7, pitchSpread: 0.06, priority: 3, maxVoices: 2, cooldown: 0.08, range: 70 },
  shotTurret: { files: ['shot-turret-1', 'shot-turret-2'], bus: 'sfx', gain: 0.4, pitchSpread: 0.08, priority: 1, maxVoices: 3, cooldown: 0.07, range: 55 },
  beamTick: { files: ['beam-tick-1', 'beam-tick-2'], bus: 'sfx', gain: 0.3, pitchSpread: 0.05, priority: 1, maxVoices: 1, cooldown: 0.16, range: 50 },
  overheat: { files: ['overheat-1'], bus: 'sfx', gain: 0.6, pitchSpread: 0.03, priority: 4, maxVoices: 1, cooldown: 0.5, range: 40 },
  weaponSwitch: { files: ['weapon-switch-1'], bus: 'sfx', gain: 0.5, pitchSpread: 0.04, priority: 2, maxVoices: 1, cooldown: 0.08, range: 40 },
  abilityUse: { files: ['ability-use-1'], bus: 'sfx', gain: 0.7, pitchSpread: 0.05, priority: 4, maxVoices: 2, cooldown: 0.1, range: 70 },
  // Kill-chain frenzy payout (heat vented, ult and dash): the ability sample pitched up.
  frenzy: { files: ['ability-use-1'], bus: 'sfx', gain: 0.65, pitchSpread: 0.02, priority: 5, maxVoices: 1, cooldown: 0.3, range: Infinity, rate: 1.25 },
  dash: { files: ['dash-1'], bus: 'sfx', gain: 0.5, pitchSpread: 0.08, priority: 2, maxVoices: 2, cooldown: 0.1, range: 40 },
  partOff: { files: ['part-off-1', 'part-off-2'], bus: 'sfx', gain: 0.6, pitchSpread: 0.08, priority: 3, maxVoices: 2, cooldown: 0.08, range: 50 },
  lootDrop: { files: ['loot-drop-1'], bus: 'sfx', gain: 0.6, pitchSpread: 0.05, priority: 3, maxVoices: 2, cooldown: 0.12, range: Infinity },
  lootPickup: { files: ['loot-pickup-1'], bus: 'sfx', gain: 0.5, pitchSpread: 0.06, priority: 3, maxVoices: 2, cooldown: 0.05, range: Infinity },
  playerHurt: { files: ['player-hurt-1', 'player-hurt-2'], bus: 'sfx', gain: 0.7, pitchSpread: 0.06, priority: 5, maxVoices: 2, cooldown: 0.15, range: Infinity },
  enemyShot: { files: ['enemy-shot-1', 'enemy-shot-2'], bus: 'sfx', gain: 0.45, pitchSpread: 0.1, priority: 2, maxVoices: 4, cooldown: 0.06, range: 60 },
  hit: { files: ['hit-1', 'hit-2', 'hit-3'], bus: 'sfx', gain: 0.5, pitchSpread: 0.1, priority: 2, maxVoices: 5, cooldown: 0.025, range: 45 },
  crit: { files: ['crit-1'], bus: 'sfx', gain: 0.6, pitchSpread: 0.04, priority: 4, maxVoices: 2, cooldown: 0.05, range: 60 },
  // Heavy kills (elites, bosses, big chassis) add a low, slightly slowed blast under the kill cue.
  heavyKill: { files: ['explosion-1'], bus: 'sfx', gain: 0.85, pitchSpread: 0.05, priority: 5, maxVoices: 2, cooldown: 0.1, range: 90, rate: 0.7 },
  kill: { files: ['kill-1'], bus: 'sfx', gain: 0.7, pitchSpread: 0.08, priority: 4, maxVoices: 3, cooldown: 0.04, range: 60 },
  shieldHit: { files: ['shield-hit-1'], bus: 'sfx', gain: 0.5, pitchSpread: 0.08, priority: 2, maxVoices: 3, cooldown: 0.04, range: 45 },
  impactMetal: { files: ['impact-metal-1', 'impact-metal-2'], bus: 'sfx', gain: 0.45, pitchSpread: 0.12, priority: 1, maxVoices: 3, cooldown: 0.05, range: 40 },
  explosion: { files: ['explosion-1'], bus: 'sfx', gain: 0.9, pitchSpread: 0.08, priority: 5, maxVoices: 3, cooldown: 0.06, range: 120 },
  // Hostile ground attacks (telegraph rings): a warning when one arms on or near the drone, a deep thump when it lands.
  incoming: { files: ['warning-1'], bus: 'sfx', gain: 0.42, pitchSpread: 0.03, priority: 5, maxVoices: 1, cooldown: 0.4, range: Infinity, rate: 1.3 },
  hostileBlast: { files: ['explosion-1'], bus: 'sfx', gain: 0.8, pitchSpread: 0.07, priority: 4, maxVoices: 3, cooldown: 0.07, range: 90, rate: 0.8 },
  alert: { files: ['alert-1'], bus: 'sfx', gain: 0.6, pitchSpread: 0, priority: 6, maxVoices: 1, cooldown: 1.5, range: Infinity },
  warning: { files: ['warning-1'], bus: 'sfx', gain: 0.6, pitchSpread: 0, priority: 6, maxVoices: 1, cooldown: 1.5, range: Infinity },
  uiClick: { files: ['ui-click-1'], bus: 'ui', gain: 0.6, pitchSpread: 0.03, priority: 3, maxVoices: 2, cooldown: 0.03, range: Infinity },
  uiHover: { files: ['ui-hover-1'], bus: 'ui', gain: 0.35, pitchSpread: 0.03, priority: 1, maxVoices: 1, cooldown: 0.06, range: Infinity },
  uiConfirm: { files: ['ui-confirm-1'], bus: 'ui', gain: 0.6, pitchSpread: 0.02, priority: 3, maxVoices: 1, cooldown: 0.1, range: Infinity },
  uiDeny: { files: ['ui-deny-1'], bus: 'ui', gain: 0.6, pitchSpread: 0.02, priority: 3, maxVoices: 1, cooldown: 0.1, range: Infinity },
} as const satisfies Record<string, CueDef>;

export type SfxCue = keyof typeof CUES;
export const SFX_CUES = Object.keys(CUES) as SfxCue[];
/** Every sample id the cues can play (the bank loads exactly these). */
export const SFX_FILES: readonly string[] = [...new Set(SFX_CUES.flatMap((c) => CUES[c].files))];

/** The cue for a weapon family's shot (own weapon and replicated remote shots share it). */
export function shotCue(family: string): SfxCue {
  switch (family) {
    case 'rail': return 'shotRail';
    case 'launcher': return 'shotLauncher';
    case 'swarm': return 'shotSwarm';
    case 'beam':
    case 'flamer': return 'beamTick';
    default: return 'shotPlasma';
  }
}

/** Hostile telegraph audio (see `telegraphWarning`, `landVolume`). */
export const HOSTILE_AUDIO = {
  /** Metres outside a telegraph's ring that still warn. */
  warnMargin: 5,
  /** Telegraphs shorter than this (s) are too fast to react to and only thump on landing. */
  minWarn: 0.35,
} as const;

/**
 * Volume (0 = none) of the "incoming" warning when a ground telegraph arms `dist` metres from the drone: full inside
 * the ring, fading to 40% at the warning margin, silent beyond it. Ground attacks used to arm silently, so a strike
 * behind the player was only noticed when it hit.
 */
export function telegraphWarning(dist: number, radius: number, duration: number): number {
  if (!(duration >= HOSTILE_AUDIO.minWarn) || !Number.isFinite(dist)) return 0;
  const edge = dist - Math.max(0, radius);
  if (edge > HOSTILE_AUDIO.warnMargin) return 0;
  return edge <= 0 ? 1 : 1 - (0.6 * edge) / HOSTILE_AUDIO.warnMargin;
}

/** Landing thump volume by blast radius: small charges stay below boss stomps. */
export function landVolume(radius: number): number {
  return Math.min(1, Math.max(0.5, 0.45 + (Number.isFinite(radius) ? radius : 0) / 10));
}

/** Voices alive at once across all cues. */
export const MAX_VOICES = 24;

export interface PlayRequest {
  cue: SfxCue;
  /** Metres from the listener for positional cues; omitted for non-positional ones. */
  distance?: number;
  /** Caller volume multiplier (0..1+). */
  volume?: number;
  /** Seconds the chosen sample lasts, so the plan can retire the voice without an `ended` event. */
  duration: (file: string) => number;
}

export interface Voice {
  id: number;
  cue: SfxCue;
  file: string;
  /** Gain on the cue's bus, after distance falloff. */
  gain: number;
  /** Playback rate. */
  rate: number;
  /** A voice the caller must stop now to make room, if any. */
  steal: number | null;
}

/** Linear falloff to silence at `range`, with a floor so mid-range hits stay readable. */
export function distanceGain(distance: number, range: number): number {
  if (!(range < Infinity)) return 1;
  if (distance <= 2) return 1;
  if (distance >= range) return 0;
  return 1 - ((distance - 2) / (range - 2)) * 0.85;
}

/**
 * Voice budget: per-cue cooldown and voice cap, a global cap with priority stealing. State only; the caller owns
 * the audio nodes and calls `end` when one finishes early (the plan also retires voices by their end time).
 */
export class VoiceBudget {
  private voices: { id: number; cue: SfxCue; priority: number; gain: number; end: number }[] = [];
  private lastPlay = new Map<SfxCue, number>();
  private next = 1;

  /** Voices currently counted (after retiring finished ones at `now`). */
  active(now: number): number {
    this.retire(now);
    return this.voices.length;
  }

  request(req: PlayRequest, now: number, rand: () => number): Voice | null {
    this.retire(now);
    const def: CueDef = CUES[req.cue];
    const last = this.lastPlay.get(req.cue);
    if (last !== undefined && now - last < def.cooldown) return null;
    const falloff = req.distance === undefined ? 1 : distanceGain(req.distance, def.range);
    if (falloff <= 0) return null;
    const gain = def.gain * falloff * (req.volume ?? 1);
    if (gain < 0.01) return null;

    let steal: number | null = null;
    const own = this.voices.filter((v) => v.cue === req.cue);
    if (own.length >= def.maxVoices) {
      // Same cue full: replace its quietest voice only when this play would be louder.
      const quiet = own.reduce((a, b) => (b.gain < a.gain ? b : a));
      if (quiet.gain >= gain) return null;
      steal = quiet.id;
    } else if (this.voices.length >= MAX_VOICES) {
      const low = this.voices.reduce((a, b) => (b.priority < a.priority || (b.priority === a.priority && b.gain < a.gain) ? b : a));
      if (low.priority >= def.priority) return null;
      steal = low.id;
    }
    if (steal !== null) this.voices = this.voices.filter((v) => v.id !== steal);

    const file = def.files[Math.min(def.files.length - 1, Math.floor(rand() * def.files.length))]!;
    const rate = (def.rate ?? 1) * (1 + (rand() * 2 - 1) * def.pitchSpread);
    const id = this.next++;
    this.voices.push({ id, cue: req.cue, priority: def.priority, gain, end: now + req.duration(file) / rate });
    this.lastPlay.set(req.cue, now);
    return { id, cue: req.cue, file, gain, rate, steal };
  }

  /** A voice ended early or was stopped by the caller. */
  end(id: number): void {
    this.voices = this.voices.filter((v) => v.id !== id);
  }

  private retire(now: number): void {
    if (this.voices.some((v) => v.end <= now)) this.voices = this.voices.filter((v) => v.end > now);
  }
}
