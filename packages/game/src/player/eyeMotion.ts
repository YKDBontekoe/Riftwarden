import { Spring } from '../visuals/anim';

/**
 * Eye-height motion of the drone camera: landing cushion and slide dip. Pure (no Babylon values).
 *
 * Both used to be first-order lags whose target jumped (the landing dip was set outright, the slide eased in at
 * 30/s), so the eye moved up to ~0.3 m in a single frame: a visible snap at every landing and slide start. Here a
 * landing kicks a spring's *velocity* (the eye keeps sinking for ~0.09 s after the body stops, then settles) and the
 * slide dip is a critically damped spring, so position and velocity stay continuous. Peaks match the old dips.
 */
export const EYE = {
  /** Landing spring: slightly underdamped (zeta ~0.86) so a hard landing reads as weight, not a wobble. */
  landK: 150,
  landC: 21,
  /** Ordinary landings: peak dip per m/s of fall speed, and the cap (both match the old instant dip). */
  landPerSpeed: 0.012,
  landMaxDip: 0.22,
  /** Ground-pound landings: peak dip 0.25 m + 0.02 m per metre fallen, capped. */
  poundBaseDip: 0.25,
  poundPerMetre: 0.02,
  poundMaxDip: 0.5,
  /** Slide dip stiffness entering (snappy) and leaving (eases back up as momentum bleeds); critically damped. */
  slideInK: 420,
  slideOutK: 90,
} as const;

/** Peak dip per unit kick velocity of the landing spring, measured once on the same 60 Hz stepping the game uses. */
const PEAK_PER_KICK = (() => {
  const s = new Spring(EYE.landK, EYE.landC);
  s.kick(1);
  let peak = 0;
  for (let i = 0; i < 60; i++) peak = Math.max(peak, s.step(1 / 60, 0));
  return peak;
})();

export class EyeMotion {
  private readonly landing = new Spring(EYE.landK, EYE.landC);
  private slideX = 0;
  private slideV = 0;

  /** An ordinary landing at `fallSpeed` m/s (positive = downward). */
  land(fallSpeed: number): void {
    if (!(fallSpeed > 0)) return;
    this.kickToPeak(Math.min(EYE.landMaxDip, fallSpeed * EYE.landPerSpeed));
  }

  /** A ground-pound landing after falling `fall` metres. */
  pound(fall: number): void {
    const f = Number.isFinite(fall) ? Math.max(0, fall) : 0;
    this.kickToPeak(Math.min(EYE.poundMaxDip, EYE.poundBaseDip + f * EYE.poundPerMetre));
  }

  /**
   * Advance by `dt` and return the eye offset in metres (negative = lower). `slideDip` is the depth the slide wants
   * right now (0 when not sliding).
   */
  step(dt: number, slideDip: number): number {
    const h = dt > 0 ? Math.min(dt, 0.1) : 0;
    const land = this.landing.step(h, 0);
    // Critically damped slide spring, sub-stepped like Spring so a slow frame cannot overshoot.
    const k = slideDip > this.slideX ? EYE.slideInK : EYE.slideOutK;
    const c = 2 * Math.sqrt(k);
    const n = Math.max(1, Math.ceil(h / (1 / 240)));
    const s = h / n;
    for (let i = 0; i < n; i++) {
      this.slideV += (-(this.slideX - slideDip) * k - this.slideV * c) * s;
      this.slideX += this.slideV * s;
    }
    return land - this.slideX;
  }

  /** Current slide depth (m, positive = lower), for checks. */
  get slide(): number {
    return this.slideX;
  }

  reset(): void {
    this.landing.reset();
    this.slideX = this.slideV = 0;
  }

  private kickToPeak(dip: number): void {
    // Kicks add up (a pound right after a jump landing), but the spring velocity never exceeds the deepest single dip.
    const v = -dip / PEAK_PER_KICK;
    this.landing.v = Math.max(-EYE.poundMaxDip / PEAK_PER_KICK, Math.min(this.landing.v, 0) + v);
  }
}
