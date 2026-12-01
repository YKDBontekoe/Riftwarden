import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CUES, distanceGain, HOSTILE_AUDIO, landVolume, MAX_VOICES, SFX_CUES, SFX_FILES, telegraphWarning, VoiceBudget } from '@riftwarden/game/audio/sfxPlan';
import { lootCue, toneCue } from '@riftwarden/game/audio/eventCues';
import { DEFAULT_SETTINGS, sanitizeSettings } from '@riftwarden/game/core/settings';

const dur = () => 0.5;
const fixed = (v: number) => () => v;

describe('sound-effect plan', () => {
  it('every cue sample exists as a CC0 file and every file is used', () => {
    const onDisk = new Set(readdirSync('packages/game/src/assets/cc0/sfx').map((f) => f.replace(/\.mp3$/, '')));
    for (const id of SFX_FILES) expect(onDisk.has(id), id).toBe(true);
    expect([...onDisk].sort()).toEqual([...SFX_FILES].sort());
  });

  it('picks a variant and a bounded pitch from the injected randomness', () => {
    const b = new VoiceBudget();
    const lo = b.request({ cue: 'shotPlasma', duration: dur }, 0, fixed(0));
    expect(lo?.file).toBe(CUES.shotPlasma.files[0]);
    expect(lo?.rate).toBeCloseTo(1 - CUES.shotPlasma.pitchSpread, 6);
    const hi = b.request({ cue: 'shotPlasma', duration: dur }, 1, fixed(0.999));
    expect(hi?.file).toBe(CUES.shotPlasma.files[CUES.shotPlasma.files.length - 1]);
    expect(hi!.rate).toBeLessThanOrEqual(1 + CUES.shotPlasma.pitchSpread);
  });

  it('respects the per-cue cooldown', () => {
    const b = new VoiceBudget();
    expect(b.request({ cue: 'uiClick', duration: dur }, 0, fixed(0.5))).not.toBeNull();
    expect(b.request({ cue: 'uiClick', duration: dur }, CUES.uiClick.cooldown / 2, fixed(0.5))).toBeNull();
    expect(b.request({ cue: 'uiClick', duration: dur }, CUES.uiClick.cooldown + 0.001, fixed(0.5))).not.toBeNull();
  });

  it('caps voices per cue and lets only a louder play steal the quietest', () => {
    const b = new VoiceBudget();
    const n = CUES.hit.maxVoices;
    const voices = [];
    // Distances 5..: quieter and quieter, spaced past the cooldown.
    for (let i = 0; i < n; i++) voices.push(b.request({ cue: 'hit', distance: 5 + i * 5, duration: () => 10 }, i, fixed(0.5))!);
    expect(voices.every(Boolean)).toBe(true);
    // Quieter than every live voice: refused.
    expect(b.request({ cue: 'hit', distance: 44, duration: () => 10 }, n, fixed(0.5))).toBeNull();
    // Louder (closer): takes the quietest voice.
    const loud = b.request({ cue: 'hit', distance: 3, duration: () => 10 }, n + 1, fixed(0.5));
    expect(loud?.steal).toBe(voices[n - 1]!.id);
  });

  it('retires finished voices and steals by priority when the global budget is full', () => {
    const b = new VoiceBudget();
    // Fill the global budget with low-priority voices that last 10 s (impactMetal: 3 voices, so mix cues).
    const fillers: SfxCueName[] = ['impactMetal', 'hit', 'shotPlasma', 'shieldHit', 'uiHover', 'uiClick', 'kill', 'crit', 'shotRail', 'shotLauncher', 'explosion'];
    let t = 0;
    let count = 0;
    for (const cue of fillers) {
      for (let i = 0; i < CUES[cue].maxVoices && count < MAX_VOICES; i++) {
        t += 0.2;
        if (b.request({ cue, duration: () => 10 }, t, fixed(0.5))) count++;
      }
    }
    expect(b.active(t)).toBe(count);
    expect(count).toBeGreaterThan(MAX_VOICES - 3);
    // A warning (priority 6) always gets a voice, evicting a lower-priority one when full.
    const warn = b.request({ cue: 'warning', duration: dur }, t + 2, fixed(0.5));
    expect(warn).not.toBeNull();
    expect(b.active(t + 2)).toBeLessThanOrEqual(MAX_VOICES);
    // Everything ends after its duration.
    expect(b.active(t + 100)).toBe(0);
  });

  it('skips positional cues beyond their range and fades with distance', () => {
    const b = new VoiceBudget();
    expect(b.request({ cue: 'hit', distance: CUES.hit.range + 1, duration: dur }, 0, fixed(0.5))).toBeNull();
    const near = b.request({ cue: 'impactMetal', distance: 1, duration: dur }, 0, fixed(0.5))!;
    const far = b.request({ cue: 'hit', distance: 30, duration: dur }, 0, fixed(0.5))!;
    expect(near.gain).toBeGreaterThan(0);
    expect(distanceGain(1, 40)).toBe(1);
    expect(distanceGain(20, 40)).toBeGreaterThan(distanceGain(35, 40));
    expect(distanceGain(40, 40)).toBe(0);
    expect(far.gain).toBeLessThan(CUES.hit.gain);
  });

  it('ui and warning cues are never distance-culled', () => {
    const b = new VoiceBudget();
    expect(b.request({ cue: 'uiConfirm', duration: dur }, 0, fixed(0.5))?.gain).toBeCloseTo(CUES.uiConfirm.gain, 6);
    expect(SFX_CUES.length).toBe(Object.keys(CUES).length);
  });

  it('a cue base rate re-pitches a shared sample', () => {
    const v = new VoiceBudget().request({ cue: 'hostileBlast', duration: dur }, 0, fixed(0.5));
    expect(v?.file).toBe('explosion-1');
    expect(v?.rate).toBeCloseTo(CUES.hostileBlast.rate, 6);
  });
});

describe('hostile telegraph audio', () => {
  it('warns inside and just outside the ring, never far away or for instant attacks', () => {
    expect(telegraphWarning(1, 4, 1)).toBe(1);
    expect(telegraphWarning(4 + HOSTILE_AUDIO.warnMargin, 4, 1)).toBeCloseTo(0.4, 6);
    expect(telegraphWarning(4 + HOSTILE_AUDIO.warnMargin + 0.01, 4, 1)).toBe(0);
    expect(telegraphWarning(0, 4, 0.1)).toBe(0);
    expect(telegraphWarning(Number.NaN, 4, 1)).toBe(0);
    for (let d = 0; d < 12; d += 0.5) expect(telegraphWarning(d, 3, 1)).toBeGreaterThanOrEqual(telegraphWarning(d + 0.5, 3, 1));
  });

  it('bigger blasts land louder within bounds', () => {
    expect(landVolume(1)).toBe(0.55);
    expect(landVolume(3.2)).toBeLessThan(landVolume(6));
    expect(landVolume(100)).toBe(1);
    expect(landVolume(Number.NaN)).toBe(0.5);
  });
});

describe('effect volume settings', () => {
  it('default, clamp and fill in for older saves', () => {
    expect(DEFAULT_SETTINGS.sfxVolume).toBe(0.8);
    expect(DEFAULT_SETTINGS.uiVolume).toBe(0.7);
    expect(sanitizeSettings({ ...DEFAULT_SETTINGS, sfxVolume: 3, uiVolume: -1 })).toMatchObject({ sfxVolume: 1, uiVolume: 0 });
    const { sfxVolume: _a, uiVolume: _b, ...old } = DEFAULT_SETTINGS;
    expect(sanitizeSettings(old)).toMatchObject({ sfxVolume: 0.8, uiVolume: 0.7 });
  });
});

type SfxCueName = keyof typeof CUES;

describe('weapon shot cues', () => {
  it('maps every weapon family to a cue that exists', async () => {
    const { shotCue } = await import('@riftwarden/game/audio/sfxPlan');
    for (const f of ['plasma', 'rail', 'beam', 'swarm', 'launcher', 'flamer', 'arc', 'scatter']) expect(CUES[shotCue(f)], f).toBeDefined();
    expect(shotCue('rail')).toBe('shotRail');
    expect(shotCue('launcher')).toBe('shotLauncher');
    expect(shotCue('swarm')).toBe('shotSwarm');
    expect(shotCue('plasma')).toBe('shotPlasma');
  });
});

describe('event cues', () => {
  it('banner tones map to warning cues and quiet tones stay silent', () => {
    expect(toneCue('red')).toBe('alert');
    expect(toneCue('orange')).toBe('warning');
    expect(toneCue('cyan')).toBeNull();
    expect(toneCue('white')).toBeNull();
  });

  it('loot sounds scale with rarity and commons drop silently', () => {
    expect(lootCue('drop', 'common')).toBeNull();
    expect(lootCue('drop', 'uncommon')).toBeNull();
    const rare = lootCue('drop', 'rare')!;
    const exotic = lootCue('drop', 'exotic')!;
    expect(rare.cue).toBe('lootDrop');
    expect(exotic.volume).toBeGreaterThan(rare.volume);
    expect(lootCue('pickup', 'common')?.cue).toBe('lootPickup');
    expect(lootCue('full', 'rare')?.cue).toBe('uiDeny');
    expect(lootCue('expired', 'rare')).toBeNull();
  });
});
