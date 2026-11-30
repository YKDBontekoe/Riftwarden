import { sfx } from '@riftwarden/game/audio/Sfx';

const BUTTONS = 'button, [role="button"], [role="tab"], a[href], summary';

/**
 * Menu sounds for the whole React UI through two delegated listeners (no per-component wiring): a click on a button
 * ticks (a disabled one denies), hovering one ticks softly. The first click also unlocks the audio context.
 */
export function installUiSounds(root: Document = document): () => void {
  const target = (e: Event): HTMLElement | null => (e.target instanceof Element ? (e.target.closest(BUTTONS) as HTMLElement | null) : null);
  const click = (e: Event): void => {
    const el = target(e);
    if (!el) return;
    sfx.init();
    const off = el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true';
    sfx.play(off ? 'uiDeny' : 'uiClick');
  };
  const hover = (e: Event): void => {
    const el = target(e);
    if (el && !el.hasAttribute('disabled')) sfx.play('uiHover');
  };
  root.addEventListener('click', click, true);
  root.addEventListener('pointerover', hover, true);
  return () => {
    root.removeEventListener('click', click, true);
    root.removeEventListener('pointerover', hover, true);
  };
}
