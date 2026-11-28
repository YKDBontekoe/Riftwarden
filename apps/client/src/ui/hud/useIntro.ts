// HUD intro window: set for a moment after the HUD mounts (a new arena, the hangar after the title screen), so the
// staggered corner entrances in motion.css play then and not every time a single panel appears later. 'late' when
// the HUD arrives under a loading-screen reveal or the title dive (it waits for them to clear), 'soon' otherwise
// (back from the run map into the same arena), where a wait would only read as lag.
import { useEffect, useState } from 'react';
import { lastScreenChange } from '../screenGhosts';

export const INTRO_MS = 1400;

export function introTiming(from: string | null, sinceMs: number): 'late' | 'soon' {
  return (from === 'transit' || from === 'menu') && sinceMs < 600 ? 'late' : 'soon';
}

export function useIntro(): 'late' | 'soon' | undefined {
  const [on, setOn] = useState<'late' | 'soon' | undefined>(() => introTiming(lastScreenChange.from, performance.now() - lastScreenChange.at));
  useEffect(() => {
    const t = window.setTimeout(() => setOn(undefined), INTRO_MS);
    return () => window.clearTimeout(t);
  }, []);
  return on;
}
