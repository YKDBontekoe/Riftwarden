import type { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Telegraphs } from '../fx/Hostile';
import { sfx } from './Sfx';
import { landVolume, telegraphWarning } from './sfxPlan';

/**
 * Sound for hostile ground attacks, driven by the telegraph rings (solo and co-op replicas create the same markers):
 * an "incoming" warning when a ring arms on or near the drone, a thump at the ring when the attack lands.
 */
export function bindHostileCues(tele: Telegraphs, drone: () => { x: number; z: number }): void {
  tele.onArm = (pos: Vector3, radius: number, duration: number) => {
    const d = drone();
    const v = telegraphWarning(Math.hypot(pos.x - d.x, pos.z - d.z), radius, duration);
    if (v > 0) sfx.play('incoming', { volume: v });
  };
  tele.onLand = (pos: Vector3, radius: number) => sfx.play('hostileBlast', { at: pos, volume: landVolume(radius) });
}
