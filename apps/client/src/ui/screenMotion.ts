// Screen exit motion (pure): how the screen that just closed leaves. The outgoing overlay is cloned into a ghost
// layer above the UI and animated out (ui/screenGhosts.ts), so every close (terminal, pause, cargo, loading screen)
// eases out instead of vanishing in one frame. Docs: docs/systems/ui-design-system.md "Screen motion".
import type { Screen } from '@riftwarden/game/ui/store';

/**
 * fade: opacity only. drop: settle down and away (terminals put back). dive: push through the title screen into the
 * world. reveal: the loading screen lifts off the new scene. lift: a choice that was made floats up and away.
 */
export type ExitKind = 'fade' | 'drop' | 'dive' | 'reveal' | 'lift';
export interface ExitPlan {
  kind: ExitKind;
  ms: number;
}

/** Screens whose overlay is the live HUD itself: nothing to ghost when they change. */
const HUD_SCREENS: ReadonlySet<Screen> = new Set(['home', 'playing']);
/** Reduced motion keeps a short crossfade (no movement, no scaling): a hard cut is not easier on the eyes. */
const REDUCED_MS = 160;

export function exitPlan(from: Screen, to: Screen, o: { transit?: 'arena' | 'hq' | 'visit'; reduced?: boolean } = {}): ExitPlan | null {
  if (from === to || HUD_SCREENS.has(from) || to === 'loading') return null;
  const plan = rawPlan(from, to, o.transit);
  return o.reduced ? { kind: 'fade', ms: Math.min(plan.ms, plan.kind === 'reveal' ? 2 * REDUCED_MS : REDUCED_MS) } : plan;
}

function rawPlan(from: Screen, to: Screen, transit?: 'arena' | 'hq' | 'visit'): ExitPlan {
  switch (from) {
    // Boot screen into the title: a slow handover, both show the same artwork family.
    case 'loading':
      return { kind: 'fade', ms: 520 };
    // The sector briefing lifts off the freshly built arena; going home is quicker.
    case 'transit':
      return { kind: 'reveal', ms: transit === 'arena' ? 720 : 480 };
    case 'menu':
      return to === 'home' ? { kind: 'dive', ms: 640 } : { kind: 'fade', ms: 260 };
    case 'terminal':
      return to === 'transit' ? { kind: 'fade', ms: 240 } : { kind: 'drop', ms: 200 };
    case 'upgrade':
      return { kind: 'lift', ms: 280 };
    case 'paused':
      return { kind: 'fade', ms: 180 };
    case 'defeat':
    case 'summary':
      return { kind: 'fade', ms: 300 };
    default:
      return { kind: 'fade', ms: 200 };
  }
}

/**
 * A page replaced inside the same screen (main menu <-> settings <-> account, pause <-> settings, the next upgrade
 * offer): a short crossfade, or the lift of a made choice. Null on the HUD screens, whose roots never swap.
 */
export function swapPlan(screen: Screen, reduced = false): ExitPlan | null {
  if (HUD_SCREENS.has(screen) || screen === 'transit' || screen === 'loading') return null;
  if (reduced) return { kind: 'fade', ms: REDUCED_MS };
  return screen === 'upgrade' ? { kind: 'lift', ms: 280 } : { kind: 'fade', ms: 220 };
}
