import { describe, expect, it } from 'vitest';
import { edgeMarker, STRAGGLERS, stragglersMarked } from '@riftwarden/rules/waves/stragglers';

describe('straggler marks', () => {
  it('marks only the last few of a wave after a short hold', () => {
    expect(stragglersMarked('combat', 2, 2, STRAGGLERS.delay)).toBe(true);
    expect(stragglersMarked('combat', 2, 2, STRAGGLERS.delay - 0.1)).toBe(false);
    expect(stragglersMarked('combat', STRAGGLERS.maxLeft + 1, 3, 10)).toBe(false);
    expect(stragglersMarked('combat', 1, 0, 10)).toBe(false);
    expect(stragglersMarked('prep', 1, 1, 10)).toBe(false);
  });

  it('places edge arrows around the view in the target direction', () => {
    const ahead = edgeMarker(0, 1000, 600, 50);
    expect(ahead).toEqual({ x: 500, y: 50, angle: 0 });
    const right = edgeMarker(Math.PI / 2, 1000, 600, 50);
    expect(right.x).toBeCloseTo(950, 6);
    expect(right.y).toBeCloseTo(300, 6);
    const behind = edgeMarker(Math.PI, 1000, 600, 50);
    expect(behind.y).toBeCloseTo(550, 6);
    expect(edgeMarker(Number.NaN, 100, 100, 10).angle).toBe(0);
    expect(edgeMarker(0, 1000, 600, 50, 120).y).toBe(120);
  });
});
