// Node entry: prints the G10/G12 report as JSON (one line) so parent processes can compare hashes.
// RAPIER_BUILD=det|simd, TERRAIN=trimesh|heightfield.
import { runGate } from './rapierGate';

const build = process.env.RAPIER_BUILD ?? 'det';
const module = build === 'simd' ? (await import('@dimforge/rapier3d-simd-compat')).default : undefined;
const terrain = (process.env.TERRAIN as 'trimesh' | 'heightfield' | undefined) ?? 'trimesh';
const report = await runGate(`node ${process.version} ${process.arch} ${build} ${terrain}`, { module: module as never, terrain });
console.log(JSON.stringify(report));
