import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';

/**
 * Static level geometry built as vertex data instead of one Mesh per piece. The arena is ~7000 trim boxes and ~1000
 * floor plates that are merged per material right after: creating a Mesh for each (scene registration, buffers,
 * bounding info) and merging them back cost ~1.5 s of a ~8 s arena build. Pieces here are transformed in place and
 * concatenated once. Positions/normals/uvs only (what the box builders emit).
 */

/** Translate a piece's positions in place. */
export function translateData(vd: VertexData, x: number, y: number, z: number): VertexData {
  const p = vd.positions!;
  for (let i = 0; i < p.length; i += 3) {
    p[i] += x;
    p[i + 1] += y;
    p[i + 2] += z;
  }
  return vd;
}

/** Rotate a piece about the vertical axis by `yaw` (Babylon convention: +yaw turns +z toward +x), then translate. */
export function placeDataYaw(vd: VertexData, x: number, y: number, z: number, yaw: number): VertexData {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const p = vd.positions!;
  const n = vd.normals;
  for (let i = 0; i < p.length; i += 3) {
    const px = p[i], pz = p[i + 2];
    p[i] = px * c + pz * s + x;
    p[i + 1] += y;
    p[i + 2] = -px * s + pz * c + z;
    if (n) {
      const nx = n[i], nz = n[i + 2];
      n[i] = nx * c + nz * s;
      n[i + 2] = -nx * s + nz * c;
    }
  }
  return vd;
}

/** One VertexData from many (positions, normals, uvs; indices offset). */
export function concatData(list: readonly VertexData[]): VertexData {
  let nv = 0, ni = 0;
  for (const d of list) {
    nv += d.positions!.length;
    ni += d.indices!.length;
  }
  const pos = new Float32Array(nv);
  const nrm = new Float32Array(nv);
  const uv = new Float32Array((nv / 3) * 2);
  const idx = nv / 3 > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let vo = 0, io = 0;
  for (const d of list) {
    const base = vo / 3;
    pos.set(d.positions!, vo);
    if (d.normals) nrm.set(d.normals, vo);
    if (d.uvs) uv.set(d.uvs, base * 2);
    const ind = d.indices!;
    for (let k = 0; k < ind.length; k++) idx[io + k] = ind[k] + base;
    vo += d.positions!.length;
    io += ind.length;
  }
  const out = new VertexData();
  out.positions = pos;
  out.normals = nrm;
  out.uvs = uv;
  out.indices = idx;
  return out;
}
