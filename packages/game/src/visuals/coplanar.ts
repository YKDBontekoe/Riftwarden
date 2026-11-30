/**
 * Coplanar face check for axis-aligned trim boxes. Two boxes whose faces lie in the same plane, face the same way and
 * overlap render the same pixels at the same depth: the GPU picks a winner per pixel and frame, so the overlap
 * flickers between the two materials (z-fighting) as the camera moves. Trim is built from boxes slightly proud of or
 * short of each other; this finds the ones that ended up exactly flush. Pure.
 */
export interface FaceBox {
  min: readonly [number, number, number];
  max: readonly [number, number, number];
  /** Material name (flush faces of the same material fight too, but invisibly unless their UVs differ). */
  mat: string;
}

export interface CoplanarFace {
  a: number;
  b: number;
  axis: 0 | 1 | 2;
  /** +1: the faces at `max` (facing +axis), -1: at `min`. */
  side: 1 | -1;
  plane: number;
  area: number;
}

/**
 * Pairs of boxes with overlapping, same-facing faces in one plane (within `eps`). Faces facing down at or below
 * `groundY` are skipped (never seen). `minArea` (m^2) ignores slivers that only touch along an edge.
 */
export function coplanarFaces(boxes: readonly FaceBox[], eps = 5e-4, minArea = 1e-4, groundY = 0.001): CoplanarFace[] {
  const out: CoplanarFace[] = [];
  for (const axis of [0, 1, 2] as const) {
    const u = ((axis + 1) % 3) as 0 | 1 | 2;
    const v = ((axis + 2) % 3) as 0 | 1 | 2;
    for (const side of [1, -1] as const) {
      // Bucket faces by plane coordinate; neighbours in the sorted order are the only candidates.
      const faces = boxes
        .map((b, i) => ({ i, p: side > 0 ? b.max[axis] : b.min[axis] }))
        .filter((f) => !(axis === 1 && side < 0 && f.p <= groundY))
        .sort((x, y) => x.p - y.p);
      for (let s = 0; s < faces.length; s++) {
        const fa = faces[s];
        const A = boxes[fa.i];
        for (let t = s + 1; t < faces.length && faces[t].p - fa.p <= eps; t++) {
          const B = boxes[faces[t].i];
          const du = Math.min(A.max[u], B.max[u]) - Math.max(A.min[u], B.min[u]);
          const dv = Math.min(A.max[v], B.max[v]) - Math.max(A.min[v], B.min[v]);
          if (du <= 0 || dv <= 0) continue;
          const area = du * dv;
          if (area < minArea) continue;
          out.push({ a: fa.i, b: faces[t].i, axis, side, plane: fa.p, area });
        }
      }
    }
  }
  return out;
}
