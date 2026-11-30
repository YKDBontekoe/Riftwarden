import { rarity } from '@riftwarden/rules/loot/rarity';
import { uiEvents } from '../ui/store';
import { sfx } from './Sfx';
import type { SfxCue } from './sfxPlan';

/** Banner / alert tone -> cue. Wave, boss and event banners ride these, so every warning that is text also has a sound. */
export function toneCue(tone: string): SfxCue | null {
  if (tone === 'red') return 'alert';
  if (tone === 'orange') return 'warning';
  return null;
}

/** Loot feed event -> cue and volume (rarity scales the drop sound; common drops stay silent). */
export function lootCue(kind: string, rarityId: string): { cue: SfxCue; volume: number } | null {
  const idx = rarity(rarityId).index;
  if (kind === 'drop') return idx >= 2 ? { cue: 'lootDrop', volume: Math.min(1.2, 0.5 + idx * 0.12) } : null;
  if (kind === 'pickup') return { cue: 'lootPickup', volume: 0.7 + Math.min(0.4, idx * 0.07) };
  if (kind === 'full') return { cue: 'uiDeny', volume: 1 };
  return null;
}

let installed: (() => void) | null = null;

/**
 * Route the HUD's instant-feedback events to sound once for the whole app: banners and alerts (waves, bosses, events,
 * milestones), the loot feed, hull hits and committed HQ transactions. Gameplay code that already emits these for the
 * HUD gets its sound for free, in solo and in co-op (the replica re-emits server events locally).
 */
export function installEventCues(): () => void {
  if (installed) return installed;
  const offs = [
    uiEvents.on('banner', (b) => { const c = toneCue(b.tone); if (c) sfx.play(c); }),
    uiEvents.on('alert', (a) => { if (a.tone === 'red') sfx.play('alert', { volume: 0.7 }); else if (a.tone === 'orange') sfx.play('warning', { volume: 0.7 }); }),
    uiEvents.on('loot', (l) => { const c = lootCue(l.kind, l.rarity); if (c) sfx.play(c.cue, { volume: c.volume }); }),
    uiEvents.on('hurt', (h) => { if (!h.shield) sfx.play('playerHurt', { volume: 0.5 + Math.min(0.5, h.severity) }); }),
    uiEvents.on('econ', () => sfx.play('uiConfirm')),
  ];
  installed = () => {
    for (const off of offs) off();
    installed = null;
  };
  return installed;
}
