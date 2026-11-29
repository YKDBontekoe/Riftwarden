/**
 * Audio output for the game: one shared AudioContext with master volume, mute, background fade, the tactical-mode
 * lowpass and a compressor, feeding the score's bus (`Music.ts`). The game has no synthesised or sampled sound
 * effects; the only audio is the CC0 music tracks.
 */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private filter!: BiquadFilterNode;
  private musicBus: GainNode | null = null;
  private musicLevel = 0.6;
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
