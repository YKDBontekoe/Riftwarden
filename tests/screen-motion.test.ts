// Screen exit motion: which closing screens ease out, how, and the reduced-motion fallback.
import { describe, expect, it } from 'vitest';
import { exitPlan, swapPlan } from '../apps/client/src/ui/screenMotion';
import { introTiming } from '../apps/client/src/ui/hud/useIntro';

describe('exitPlan', () => {
  it('never ghosts the live HUD screens, a screen into itself or anything into the boot screen', () => {
    expect(exitPlan('home', 'terminal')).toBeNull();
    expect(exitPlan('playing', 'paused')).toBeNull();
    expect(exitPlan('paused', 'paused')).toBeNull();
    expect(exitPlan('menu', 'loading')).toBeNull();
  });

  it('gives each kind of close its own motion', () => {
    expect(exitPlan('menu', 'home')).toEqual({ kind: 'dive', ms: 640 });
    expect(exitPlan('terminal', 'home')?.kind).toBe('drop');
    expect(exitPlan('terminal', 'transit')?.kind).toBe('fade');
    expect(exitPlan('upgrade', 'playing')?.kind).toBe('lift');
    expect(exitPlan('paused', 'playing')).toEqual({ kind: 'fade', ms: 180 });
    expect(exitPlan('inventory', 'playing')?.kind).toBe('fade');
  });

  it('reveals arenas more slowly than the way home', () => {
    const arena = exitPlan('transit', 'playing', { transit: 'arena' })!;
    const home = exitPlan('transit', 'summary', { transit: 'hq' })!;
    expect(arena.kind).toBe('reveal');
    expect(arena.ms).toBeGreaterThan(home.ms);
  });

  it('reduced motion keeps a short opacity-only crossfade', () => {
    for (const [from, to] of [['menu', 'home'], ['terminal', 'home'], ['upgrade', 'playing'], ['transit', 'playing']] as const) {
      const p = exitPlan(from, to, { reduced: true, transit: 'arena' })!;
      expect(p.kind).toBe('fade');
      expect(p.ms).toBeLessThanOrEqual(320);
    }
  });

  it('keeps every exit short enough not to hold the next screen back', () => {
    const screens = ['loading', 'menu', 'terminal', 'summary', 'transit', 'paused', 'checkpoint', 'defeat', 'inventory', 'upgrade', 'build', 'towers', 'dev', 'construct', 'runmap', 'station', 'unlock'] as const;
    for (const s of screens) for (const kind of ['arena', 'hq'] as const) expect(exitPlan(s, 'home', { transit: kind })!.ms).toBeLessThanOrEqual(720);
  });
});

describe('introTiming', () => {
  it('waits for a reveal or the title dive, and starts at once otherwise', () => {
    expect(introTiming('transit', 20)).toBe('late');
    expect(introTiming('menu', 50)).toBe('late');
    expect(introTiming('runmap', 20)).toBe('soon');
    expect(introTiming('summary', 20)).toBe('soon');
    // A HUD that mounts long after the reveal (a later remount) does not wait.
    expect(introTiming('transit', 5000)).toBe('soon');
    expect(introTiming(null, Infinity)).toBe('soon');
  });
});

describe('swapPlan', () => {
  it('crossfades pages swapped inside a screen, lifts a replaced upgrade offer, and skips the HUD screens', () => {
    expect(swapPlan('menu')).toEqual({ kind: 'fade', ms: 220 });
    expect(swapPlan('paused')?.kind).toBe('fade');
    expect(swapPlan('upgrade')?.kind).toBe('lift');
    expect(swapPlan('playing')).toBeNull();
    expect(swapPlan('home')).toBeNull();
    expect(swapPlan('transit')).toBeNull();
    expect(swapPlan('upgrade', true)).toEqual({ kind: 'fade', ms: 160 });
  });
});
