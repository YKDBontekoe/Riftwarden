/**
 * Straggler marks: when a wave is down to its last few machines, they get an on-screen marker (edge arrow when off
* screen) so the end of a wave is not a search. The playtest bot spent ~60% of combat time with enemies alive but
 * out of sight, mostly the last walkers of a wave still on the lanes. Pure: counts and how long they held in, a yes/no out.
 */
export const STRAGGLERS = {
  /** Mark when this many or fewer are left in the wave (alive + not yet spawned). */
  maxLeft: 3,
  /** Seconds the wave must have stayed at or below `maxLeft`, so a normal clear does not flash markers. */
  delay: 2,
} as const;

export function stragglersMarked(phase: string, left: number, alive: number, heldFor: number): boolean {
  return phase === 'combat' && alive > 0 && left > 0 && left <= STRAGGLERS.maxLeft && heldFor >= STRAGGLERS.delay;
}

/**
 * Where an off-screen marker sits: on an ellipse inset from the screen edge, in the direction of the target relative
 * to the view (`rel` = target bearing - camera yaw; 0 = ahead, positive = right). Returns pixel position and the arrow
 * rotation (radians, 0 = pointing up).
 */
export function edgeMarker(rel: number, width: number, height: number, insetX: number, insetY = insetX): { x: number; y: number; angle: number } {
  const a = Number.isFinite(rel) ? rel : 0;
  const rx = Math.max(0, width / 2 - insetX);
  const ry = Math.max(0, height / 2 - insetY);
  return { x: width / 2 + Math.sin(a) * rx, y: height / 2 - Math.cos(a) * ry, angle: a };
}
