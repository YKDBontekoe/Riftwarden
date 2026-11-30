import type { Camera } from '@babylonjs/core/Cameras/camera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { SfxBank } from './SfxBank';
import { CUES, type SfxCue, VoiceBudget } from './sfxPlan';

export interface PlayOpts {
  /** World position for a positional cue; omitted = heard everywhere at full level (UI, warnings). */
  at?: { x: number; y: number; z: number };
  /** Extra volume multiplier. */
  volume?: number;
}

/**
 * Audio output for the game: one shared AudioContext with master volume, mute, background fade, the tactical-mode
 * lowpass and a compressor, feeding three buses: the score (`Music.ts`), sound effects and UI. Effects are the CC0
 * samples in `assets/cc0/sfx`; `sfxPlan.ts` decides which one plays and whether a voice is free, this only plays it.
 */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private filter!: BiquadFilterNode;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private uiBus: GainNode | null = null;
  private musicLevel = 0.6;
  private sfxLevel = 0.8;
  private uiLevel = 0.7;
  private readonly bank = new SfxBank();
  private readonly budget = new VoiceBudget();
  private readonly playing = new Map<number, AudioBufferSourceNode>();
  private listener = { x: 0, y: 0, z: 0 };
  /** Plays requested per cue, counted before the audio gate (tests and the debug API can assert on gameplay hooks headless). */
  readonly requested: Partial<Record<SfxCue, number>> = {};
  private volume = 0.7;
  private muted = false;
  private background = false;

  /** Master gain actually applied: the volume setting unless muted or faded out in the background. */
  get outputLevel(): number {
    return this.muted || this.background ? 0 : this.volume;
  }

  /** Create (or resume) the context; call from a user gesture. */
  init(): void {
    if (this.ctx) {
      if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
      return;
    }
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.outputLevel;
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 20000;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    this.filter.connect(this.master).connect(comp).connect(ctx.destination);
    // Music goes through the shared lowpass: tactical mode muffles the score.
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = this.musicLevel;
    this.musicBus.connect(this.filter);
    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = this.sfxLevel;
    this.sfxBus.connect(this.filter);
    // UI sounds skip the tactical lowpass: menus should not muffle when the world slows down.
    this.uiBus = ctx.createGain();
    this.uiBus.gain.value = this.uiLevel;
    this.uiBus.connect(this.master);
    this.bank.load(ctx);
  }

  /** Apply the three bus volumes from the settings (music, effects, interface). */
  setMix(m: { musicVolume: number; sfxVolume: number; uiVolume: number }): void {
    this.setMusicVolume(m.musicVolume);
    this.setSfxVolume(m.sfxVolume);
    this.setUiVolume(m.uiVolume);
  }

  /** Sound-effect volume (Settings > Effects), relative to master. */
  setSfxVolume(v: number): void {
    this.sfxLevel = v;
    if (this.ctx && this.sfxBus) this.sfxBus.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }

  /** Interface volume (Settings > Interface), relative to master. */
  setUiVolume(v: number): void {
    this.uiLevel = v;
    if (this.ctx && this.uiBus) this.uiBus.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }

  /**
   * Listener = the camera. Call once per frame: it sets the position used for distance falloff and the panner
   * orientation (`forward` is the view direction, y up).
   */
  setListener(pos: { x: number; y: number; z: number }, forward: { x: number; y: number; z: number }): void {
    this.listener = pos;
    const l = this.ctx?.listener;
    if (!l || !this.ctx) return;
    const t = this.ctx.currentTime;
    if (l.positionX) {
      l.positionX.setValueAtTime(pos.x, t);
      l.positionY.setValueAtTime(pos.y, t);
      l.positionZ.setValueAtTime(pos.z, t);
      l.forwardX.setValueAtTime(forward.x, t);
      l.forwardY.setValueAtTime(forward.y, t);
      l.forwardZ.setValueAtTime(forward.z, t);
      l.upX.setValueAtTime(0, t);
      l.upY.setValueAtTime(1, t);
      l.upZ.setValueAtTime(0, t);
    }
  }

  /** Play a cue. Silent (and cheap) before audio is unlocked, while a cue is on cooldown or the voice budget is full. */
  play(cue: SfxCue, opts: PlayOpts = {}): void {
    this.requested[cue] = (this.requested[cue] ?? 0) + 1;
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || this.outputLevel === 0) return;
    const bus = CUES[cue].bus === 'ui' ? this.uiBus : this.sfxBus;
    if (!bus) return;
    const at = opts.at;
    const distance = at ? Math.hypot(at.x - this.listener.x, at.y - this.listener.y, at.z - this.listener.z) : undefined;
    const voice = this.budget.request(
      { cue, distance, volume: opts.volume, duration: (f) => this.bank.get(f)?.duration ?? 0 },
      ctx.currentTime,
      Math.random,
    );
    if (!voice) return;
    if (voice.steal !== null) this.stop(voice.steal);
    const buffer = this.bank.get(voice.file);
    if (!buffer) {
      this.budget.end(voice.id);
      return;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = voice.rate;
    const gain = ctx.createGain();
    gain.gain.value = voice.gain;
    src.connect(gain);
    if (at) {
      const pan = ctx.createPanner();
      pan.panningModel = 'HRTF';
      pan.distanceModel = 'inverse';
      pan.refDistance = 4; // distance falloff is the plan's; the panner only places the sound
      pan.rolloffFactor = 0;
      pan.positionX.value = at.x;
      pan.positionY.value = at.y;
      pan.positionZ.value = at.z;
      gain.connect(pan).connect(bus);
    } else {
      gain.connect(bus);
    }
    this.playing.set(voice.id, src);
    src.onended = () => {
      this.playing.delete(voice.id);
      this.budget.end(voice.id);
      gain.disconnect();
    };
    src.start();
  }

  private stop(id: number): void {
    const src = this.playing.get(id);
    this.playing.delete(id);
    try {
      src?.stop();
    } catch {
      /* already ended */
    }
  }

  /** Samples decoded (debug API and tests). */
  get loadedSamples(): number {
    return this.bank.size;
  }

  setVolume(v: number): void {
    this.volume = v;
    this.applyLevel(0.02);
  }

  /** Settings > Audio > Mute: silences everything and keeps the volume for later. */
  setMuted(m: boolean): void {
    this.muted = m;
    this.applyLevel(0.02);
  }

  /** Window hidden or unfocused (with Settings > Mute in background): a soft fade, not a cut. */
  setBackground(b: boolean): void {
    if (this.background === b) return;
    this.background = b;
    this.applyLevel(b ? 0.15 : 0.08);
  }

  private applyLevel(tau: number): void {
    if (this.ctx) this.master.gain.setTargetAtTime(this.outputLevel, this.ctx.currentTime, tau);
  }

  /** Music volume (Settings > Music), relative to master. */
  setMusicVolume(v: number): void {
    this.musicLevel = v;
    if (this.ctx && this.musicBus) this.musicBus.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }

  /** Shared context and music bus; null until the first audio gesture. */
  get context(): AudioContext | null {
    return this.ctx;
  }

  get musicOut(): AudioNode | null {
    return this.musicBus;
  }

  /** Audio is unlocked (a user gesture started the context). */
  get ready(): boolean {
    return !!this.ctx && this.ctx.state === 'running';
  }

  /** Tactical slow-time muffles the score. */
  setTactical(active: boolean): void {
    if (!this.ctx) return;
    this.filter.frequency.setTargetAtTime(active ? 1400 : 20000, this.ctx.currentTime, 0.08);
  }
}

export const sfx = new Sfx();

const fwd = new Vector3();

/** Point the audio listener at the camera (once per frame; reuses one vector, no allocation). */
export function listenFromCamera(camera: Camera): void {
  camera.getDirectionToRef(Vector3.Forward(), fwd);
  sfx.setListener(camera.globalPosition, fwd);
}
