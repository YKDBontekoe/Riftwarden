// Camera hand-over: after the title screen the HQ camera flies from the cinematic orbit pose into the warden's eyes
// instead of cutting. The player keeps full control: the blend only eases the camera toward the pose the player
// update wrote this frame, so it always converges on the real view.
import type { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

/** Smoothstep-shaped ease out (fast start, long settle). */
export const easeOutCubic = (t: number): number => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

export class CameraBlend {
  private from: { pos: Vector3; rot: Quaternion; fov: number } | null = null;
  private t = 0;
  private readonly tmpQ = new Quaternion();

  constructor(private readonly seconds = 1.1) {}

  get active(): boolean {
    return this.from !== null;
  }

  /** Remember where the camera is now; the next frames ease from here. */
  start(cam: FreeCamera): void {
    this.from = { pos: cam.position.clone(), rot: Quaternion.FromEulerVector(cam.rotation), fov: cam.fov };
    this.t = 0;
  }

  cancel(): void {
    this.from = null;
  }

  /** Call after the player wrote this frame's camera pose. */
  apply(cam: FreeCamera, dt: number): void {
    const f = this.from;
    if (!f) return;
    this.t += dt;
    const k = easeOutCubic(this.t / this.seconds);
    if (k >= 1) {
      this.from = null;
      return;
    }
    Vector3.LerpToRef(f.pos, cam.position, k, cam.position);
    const target = Quaternion.FromEulerVector(cam.rotation);
    Quaternion.SlerpToRef(f.rot, target, k, this.tmpQ);
    this.tmpQ.toEulerAnglesToRef(cam.rotation);
    cam.fov = f.fov + (cam.fov - f.fov) * k;
  }
}
