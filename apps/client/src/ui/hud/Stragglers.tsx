import { useEffect, useRef } from 'react';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Game } from '@riftwarden/game/core/Game';
import { edgeMarker, STRAGGLERS, stragglersMarked } from '@riftwarden/rules/waves/stragglers';

/** Edge ring insets (px): clear of the compass strip on top and the hull / weapon panels at the bottom. */
const EDGE_X = 90;
const EDGE_Y = 120;

/**
 * Last machines of a wave: a threat-red marker over each (an edge arrow when off screen) with its distance, so the end
 * of a wave is a short chase instead of a search. Imperative DOM pool, no React per frame (like LootLabels).
 */
export function StragglerPings({ game }: { game: Game }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const pool: { el: HTMLDivElement; dist: HTMLSpanElement; text: string }[] = [];
    const at = new Vector3();
    let since = -1;
    let last = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const h = host.current;
      if (!h) return;
      const dt = Math.min(1, (now - last) / 1000);
      last = now;
      const alive = game.enemies.active.filter((e) => e.alive);
      const few = game.waves.phase === 'combat' && game.waveLeft > 0 && game.waveLeft <= STRAGGLERS.maxLeft;
      since = few ? Math.max(0, since) + dt : -1;
      const show = stragglersMarked(game.waves.phase, game.waveLeft, alive.length, since) && game.screen === 'playing';
      const marks = show ? alive.slice(0, STRAGGLERS.maxLeft) : [];
      while (pool.length < marks.length) {
        const el = document.createElement('div');
        el.className = 'straggler-ping';
        el.dataset.testid = 'straggler-ping';
        el.appendChild(document.createElement('i'));
        const dist = document.createElement('span');
        el.appendChild(dist);
        h.appendChild(el);
        pool.push({ el, dist, text: '' });
      }
      const w = h.clientWidth;
      const ht = h.clientHeight;
      const eye = game.player.eye;
      marks.forEach((e, i) => {
        const slot = pool[i];
        e.center(at);
        at.y += 1.1;
        const d = Math.round(Math.hypot(at.x - eye.x, at.z - eye.z));
        const text = `${d} m`;
        if (slot.text !== text) slot.dist.textContent = slot.text = text;
        const pos = game.project(at.x, at.y, at.z);
        const onScreen = pos && pos.x > EDGE_X && pos.x < w - EDGE_X && pos.y > EDGE_Y && pos.y < ht - EDGE_Y;
        if (onScreen) {
          slot.el.classList.remove('edge');
          slot.el.style.transform = `translate(${pos.x}px, ${pos.y}px) translate(-50%, -100%)`;
          slot.el.style.setProperty('--arrow', '180deg');
        } else {
          const m = edgeMarker(Math.atan2(at.x - eye.x, at.z - eye.z) - game.player.yaw, w, ht, EDGE_X, EDGE_Y);
          slot.el.classList.add('edge');
          slot.el.style.transform = `translate(${m.x}px, ${m.y}px) translate(-50%, -50%)`;
          slot.el.style.setProperty('--arrow', `${m.angle}rad`);
        }
        slot.el.style.visibility = 'visible';
      });
      for (let i = marks.length; i < pool.length; i++) pool[i].el.style.visibility = 'hidden';
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      for (const { el } of pool) el.remove();
    };
  }, [game]);
  return <div className="fixed inset-[0] pointer-events-none" ref={host} aria-hidden="true" />;
}
