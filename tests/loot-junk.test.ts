import { describe, expect, it } from 'vitest';
import { isJunkDrop } from '@riftwarden/rules/loot/lifetime';

describe('junk conversion', () => {
  const none = { upgrade: false, newBest: false, unique: false };
  it('only commons that matter to nobody become salvage', () => {
    expect(isJunkDrop(0, none)).toBe(true);
    expect(isJunkDrop(1, none)).toBe(false);
    expect(isJunkDrop(0, { ...none, upgrade: true })).toBe(false);
    expect(isJunkDrop(0, { ...none, newBest: true })).toBe(false);
    expect(isJunkDrop(0, { ...none, unique: true })).toBe(false);
  });
});
