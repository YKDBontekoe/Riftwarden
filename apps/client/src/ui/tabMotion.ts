// Tab switches inside terminals and settings: the new tab's content slides in from the side it was picked from
// (Q / R or a click), instead of swapping in one frame. Watches the first `.tabs` bar under the container for its
// active button changing; every panel keeps its own tab state, so this needs no change in the panels.
import { type RefObject, useEffect } from 'react';

/** New UI motion is on (html[data-ui-motion], set at boot; off under automation unless ?test&motion). */
export const uiMotion = (): boolean => typeof document !== 'undefined' && document.documentElement.dataset.uiMotion === 'on';
const reduced = (): boolean => document.documentElement.dataset.motion === 'reduced';

const activeIndex = (bar: Element): number => [...bar.children].findIndex((b) => b.classList.contains('on') || b.getAttribute('aria-pressed') === 'true');

export function useTabMotion(container: RefObject<HTMLElement | null>, dep?: unknown): void {
  useEffect(() => {
    const root = container.current;
    if (!root || !uiMotion() || typeof MutationObserver === 'undefined') return;
    const first = root.querySelector('.tabs');
    let last = first ? activeIndex(first) : -1;
    const observer = new MutationObserver(() => {
      const bar = root.querySelector('.tabs');
      if (!bar) return;
      const at = activeIndex(bar);
      if (at < 0 || at === last) return;
      const dir = last < 0 ? 0 : Math.sign(at - last);
      last = at;
      const shift = reduced() ? 0 : dir * 16;
      for (let el = bar.nextElementSibling; el; el = el.nextElementSibling) {
        el.animate([{ opacity: 0, translate: `${shift}px 0` }, { opacity: 1, translate: '0 0' }], { duration: reduced() ? 120 : 220, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
      }
    });
    observer.observe(root, { subtree: true, attributes: true, attributeFilter: ['class', 'aria-pressed'] });
    return () => observer.disconnect();
  }, [container, dep]);
}
