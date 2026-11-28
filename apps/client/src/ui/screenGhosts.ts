// Screen exit ghosts: when the screen changes, the outgoing overlay is cloned into a layer above the UI and animated
// out with the Web Animations API (opacity / transform only, so the compositor keeps it smooth even while the main
// thread builds a scene). The live UI underneath is already the next screen and takes input at once: the ghost is
// inert, aria-hidden and ignores the pointer. Plans come from screenMotion.ts.
import { hudStore, type Screen } from '@riftwarden/game/ui/store';
import { type ExitKind, exitPlan, swapPlan } from './screenMotion';

/** Exits accelerate away (the eye follows the arriving screen, not the leaving one). */
const EASE_EXIT = 'cubic-bezier(0.4, 0, 1, 1)';
const KEYFRAMES: Record<ExitKind, Keyframe[]> = {
  fade: [{ opacity: 1 }, { opacity: 0 }],
  drop: [{ opacity: 1, translate: '0 0', scale: '1' }, { opacity: 0, translate: '0 12px', scale: '0.985' }],
  // The frame clears first (parts below), then the title art pushes past the camera into the world.
  dive: [{ opacity: 1, scale: '1' }, { opacity: 1, scale: '1.01', offset: 0.3 }, { opacity: 0, scale: '1.08' }],
  // The briefing clears off the finished scene (parts below), then the backdrop lifts away.
  reveal: [{ opacity: 1, scale: '1' }, { opacity: 1, scale: '1.004', offset: 0.32 }, { opacity: 0, scale: '1.035' }],
  lift: [{ opacity: 1, translate: '0 0' }, { opacity: 0, translate: '0 -18px' }],
};
/** Foreground parts that leave ahead of their screen (fraction of the exit), each towards its own edge, so the
 * text never double-exposes over the HUD that is arriving underneath. Moves are dropped for reduced motion. */
const PARTS: Partial<Record<ExitKind, { sel: string; dx: number; dy: number; end: number }[]>> = {
  dive: [
    { sel: '.menu-identity, .menu-nav, .menu-ledger', dx: -48, dy: 0, end: 0.45 },
    { sel: '.menu-hero, .menu-sheet', dx: 56, dy: 0, end: 0.45 },
    { sel: ':scope > .ds-top, :scope > .ds-row.ds-abs', dx: 0, dy: 0, end: 0.35 },
  ],
  reveal: [
    { sel: '.ls-side', dx: -40, dy: 0, end: 0.5 },
    { sel: '.ls-map', dx: 48, dy: 0, end: 0.5 },
    { sel: ':scope > .ds-top, :scope > .ds-abs.ds-col:not(.ls-side)', dx: 0, dy: 16, end: 0.42 },
  ],
};
/** At most this many ghosts at once (rapid Esc toggles); the oldest is dropped. */
const MAX_GHOSTS = 3;

/** Overlays that leave as ghosts: the screen roots, never the HUD that stays mounted underneath. */
const isOverlay = (el: Node): el is HTMLElement => el instanceof HTMLElement && el.matches('.screen, .ds-scr') && !el.matches('.hud');

export interface GhostOptions {
  /** Checked per change: off under automation (suites count screens) unless `?test&motion`. */
  enabled: () => boolean;
}

/** The latest screen change (performance.now() time): the HUD intro waits for a reveal or a dive to clear. */
export const lastScreenChange: { from: Screen | null; to: Screen | null; at: number } = { from: null, to: null, at: -Infinity };

/** Start watching screen changes. The UI root reports the screen it has committed in `data-screen` (App.tsx). */
export function startScreenGhosts(opts: GhostOptions): () => void {
  let prev: Screen = hudStore.get().screen;
  let transit = hudStore.get().transit?.kind;
  let layer: HTMLElement | null = null;
  const unsubscribe = hudStore.subscribe(() => {
    const s = hudStore.get();
    if (s.transit) transit = s.transit.kind;
    if (s.screen === prev) return;
    const from = prev;
    prev = s.screen;
    Object.assign(lastScreenChange, { from, to: s.screen, at: performance.now() });
    const ui = document.getElementById('ui');
    // The listener runs inside `hudStore.set`, before React commits: the DOM still shows `from`, unless it changed
    // twice in one tick and `from` never rendered.
    if (!ui || ui.dataset.screen !== from || !opts.enabled()) return;
    const reduced = document.documentElement.dataset.motion === 'reduced';
    const plan = exitPlan(from, s.screen, { transit, reduced });
    if (!plan) return;
    const roots = [...ui.children].filter(isOverlay);
    if (!roots.length) return;
    layer ??= makeLayer();
    for (const root of roots) ghost(layer, root, plan.kind, plan.ms, reduced);
    while (layer.childElementCount > MAX_GHOSTS) layer.firstElementChild!.remove();
  });
  // Pages replaced inside one screen (menu <-> settings, a new upgrade offer) never change `screen`: watch the UI root
  // for overlay roots React removes. The removed node is intact when the observer runs, before the next paint.
  // A screen change also removes roots; those were ghosted above, so only removals within one screen count here.
  let observed = hudStore.get().screen;
  const ui = document.getElementById('ui');
  const swaps = ui && typeof MutationObserver !== 'undefined'
    ? new MutationObserver((records) => {
      const now = hudStore.get().screen;
      const same = now === observed;
      observed = now;
      if (!same || !opts.enabled()) return;
      const reduced = document.documentElement.dataset.motion === 'reduced';
      const plan = swapPlan(now, reduced);
      if (!plan) return;
      for (const r of records) {
        for (const n of r.removedNodes) {
          if (!isOverlay(n)) continue;
          layer ??= makeLayer();
          ghost(layer, n, plan.kind, plan.ms, reduced);
        }
      }
      while (layer && layer.childElementCount > MAX_GHOSTS) layer.firstElementChild!.remove();
    })
    : null;
  if (ui) swaps?.observe(ui, { childList: true });
  return () => {
    unsubscribe();
    swaps?.disconnect();
    layer?.remove();
  };
}

function makeLayer(): HTMLElement {
  const el = document.createElement('div');
  el.id = 'ui-ghosts';
  el.setAttribute('aria-hidden', 'true');
  el.inert = true;
  document.body.appendChild(el);
  return el;
}

function ghost(layer: HTMLElement, root: HTMLElement, kind: ExitKind, ms: number, reduced: boolean): void {
  const copy = root.cloneNode(true) as HTMLElement;
  const from = [root, ...root.querySelectorAll('*')];
  const to = [copy, ...copy.querySelectorAll('*')];
  // Running CSS animations by element index + name, so the copy continues them instead of replaying entrances.
  const index = new Map(from.map((e, i) => [e, i]));
  const times = new Map<string, CSSNumberish | null>();
  for (const a of root.getAnimations({ subtree: true })) {
    const key = animKey(a, index);
    if (key) times.set(key, a.currentTime);
  }
  for (const el of to) {
    // Suites and scripts look screens up by test id / id: a ghost never answers.
    el.removeAttribute('data-testid');
    el.removeAttribute('id');
  }
  layer.appendChild(copy);
  const copyIndex = new Map(to.map((e, i) => [e, i]));
  for (const a of copy.getAnimations({ subtree: true })) {
    const key = animKey(a, copyIndex);
    const t = key ? times.get(key) : undefined;
    if (t !== undefined && t !== null) a.currentTime = t;
    else {
      // An entrance that already ended on the original: show its end state, never replay it.
      try {
        a.finish();
      } catch {
        a.cancel();
      }
    }
  }
  from.forEach((el, i) => {
    const c = to[i];
    if (el.scrollTop || el.scrollLeft) {
      c.scrollTop = el.scrollTop;
      c.scrollLeft = el.scrollLeft;
    }
    // cloneNode copies attributes, not what was typed or picked since.
    if ((el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) && c instanceof el.constructor) {
      (c as HTMLInputElement).value = el.value;
      if (el instanceof HTMLInputElement) (c as HTMLInputElement).checked = el.checked;
    }
    // 2D canvases (radar, previews) keep their pixels; a WebGL canvas without a preserved buffer stays blank.
    if (el instanceof HTMLCanvasElement && c instanceof HTMLCanvasElement && el.width > 0 && el.height > 0) {
      try {
        c.getContext('2d')?.drawImage(el, 0, 0);
      } catch {
        /* tainted or lost context: leave the copy blank */
      }
    }
  });
  const anim = copy.animate(reduced ? KEYFRAMES.fade : KEYFRAMES[kind], { duration: ms, easing: EASE_EXIT, fill: 'forwards' });
  for (const part of PARTS[kind] ?? []) {
    const shift = reduced ? '0 0' : `${part.dx}px ${part.dy}px`;
    for (const el of copy.querySelectorAll(part.sel)) {
      el.animate([{ opacity: 1, translate: '0 0' }, { opacity: 0, translate: shift }], { duration: ms * part.end, easing: EASE_EXIT, fill: 'forwards' });
    }
  }
  const done = () => copy.remove();
  anim.finished.then(done, done);
  // A hidden tab may never advance the animation: drop the copy anyway (but leave one an inspector paused).
  setTimeout(() => anim.playState !== 'paused' && done(), ms + 500);
}

function animKey(a: Animation, index: Map<Element, number>): string | null {
  if (!(a instanceof CSSAnimation)) return null;
  const effect = a.effect as KeyframeEffect | null;
  const target = effect?.target;
  const i = target ? index.get(target) : undefined;
  return i === undefined ? null : `${i}|${effect?.pseudoElement ?? ''}|${a.animationName}`;
}
