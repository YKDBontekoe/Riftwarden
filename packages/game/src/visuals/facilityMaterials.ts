import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { type BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { type Scene } from '@babylonjs/core/scene';
import type { SectorRole } from '@riftwarden/rules/world/facilityPlan';
import { scannedMaterial } from './biomeSurfaces';
import { type Palette, unlit } from './materials';
import { cachedCanvases, canvas, canvasHeight, fbm, heightToNormal, rng, toTexture, windowsTexture } from './textures';

/**
 * The facility's shared surfaces (docs/systems/facility.md): the research complex is built from off-white ceramic
 * composite panels over a dark gunmetal frame, with cast concrete cores and exposed reinforcement where it broke.
 * Fresh materials (never clones of palette entries, which share wear maps the enemy rigs rely on).
 *
 * Lighting language: cool white-cyan = operational labs, warm sodium = machinery, amber = emergency / damage,
 * violet = the breach. Only the breach and emergency materials animate (emissive colour only: no recompiles).
 */
export interface FacilityMaterials {
  /** Ceramic composite cladding (panel seams, grime streaks, edge chips), box-projected at 4 m. */
  ceramic: PBRMaterial;
  /** Wall cladding: the same ceramic without painted seams (each panel is its own box), box-projected at 3 m. */
  panel: PBRMaterial;
  /** Weathered ceramic for the far skyline (same maps, darker, rougher: reads through the fog). */
  farCeramic: PBRMaterial;
  frame: PBRMaterial;
  glass: PBRMaterial;
  concrete: PBRMaterial;
  rebar: PBRMaterial;
  hazard: PBRMaterial;
  /** Window light: additive (black texels add nothing), layered over glazing bands. */
  windows: PBRMaterial;
  warmWindows: PBRMaterial;
  /** Architectural light strips per sector role. */
  strip: Record<SectorRole, PBRMaterial>;
  /** Emergency beacons: amber, flashed by `FacilityLights`. */
  emergency: PBRMaterial;
  /** Breach energy (fracture seams, spire core): violet, pulsed with the breach intensity. */
  breach: PBRMaterial;
  /** Crystal growth: dark violet glassy shards with an emissive gradient toward the tips. */
  crystal: PBRMaterial;
  aviation: PBRMaterial;
}

const BREACH: [number, number, number] = [0.9, 0.22, 1.6];

let cache: { scene: Scene; m: FacilityMaterials } | null = null;

export function facilityMaterials(scene: Scene, P: Palette, env: number): FacilityMaterials {
  if (cache?.scene === scene) return cache.m;
  const headless = scene.getEngine() instanceof NullEngine;
  const pbr = (name: string, albedo: [number, number, number], metallic: number, roughness: number) => {
    const m = new PBRMaterial(name, scene);
    m.albedoColor = new Color3(...albedo);
    m.metallic = metallic;
    m.roughness = roughness;
    m.maxSimultaneousLights = 8;
    m.usePhysicalLightFalloff = false;
    m.environmentIntensity = env;
    return m;
  };
  const ceramic = pbr('facilityCeramic', [0.55, 0.56, 0.56], 0, 1);
  const panel = pbr('facilityPanel', [0.5, 0.51, 0.5], 0, 1);
  // Atmospheric perspective: the horizon is darker and bluer than the near cladding, so it sits back in the haze.
  const farCeramic = pbr('facilityFarCeramic', [0.28, 0.31, 0.35], 0, 1);
  if (!headless) {
    const maps = (seams: boolean) => {
      const [albedo, normal, orm] = ceramicCanvases(seams);
      const tag = seams ? 'ceramic' : 'ceramicPlain';
      const n = toTexture(`${tag}Normal`, normal, scene, { srgb: false, aniso: 8 });
      n.level = seams ? 0.55 : 0.4;
      return { a: toTexture(`${tag}Albedo`, albedo, scene, { aniso: 8 }), n, o: toTexture(`${tag}Orm`, orm, scene, { srgb: false, aniso: 8 }) };
    };
    const seamed = maps(true);
    const plain = maps(false);
    for (const [m, t] of [[ceramic, seamed], [farCeramic, seamed], [panel, plain]] as const) {
      m.albedoTexture = t.a;
      m.bumpTexture = t.n;
      m.metallicTexture = t.o;
      m.useAmbientOcclusionFromMetallicTextureRed = true;
      m.useRoughnessFromMetallicTextureGreen = true;
      m.useMetallnessFromMetallicTextureBlue = true;
    }
    for (const m of [ceramic, panel]) {
      m.clearCoat.isEnabled = true;
      m.clearCoat.intensity = 0.14;
      m.clearCoat.roughness = 0.22;
    }
  }
  // Dark plated gunmetal (scanned ambientCG plates, box-projected) behind the cladding and on every structural core.
  const frame = scannedMaterial(scene, 'facilityFrame', 'facility-frame', [0.52, 0.55, 0.6], 0.9, env);
  const glass = pbr('facilityGlass', [0.025, 0.05, 0.065], 0.4, 0.08);
  glass.clearCoat.isEnabled = true;
  glass.clearCoat.intensity = 0.8;
  const rebar = pbr('facilityRebar', [0.26, 0.13, 0.07], 0.7, 0.8);
  const hazard = pbr('facilityHazard', [0.85, 0.55, 0.08], 0.1, 0.6);
  if (!headless) {
    hazard.albedoTexture = toTexture('hazardChevron', hazardCanvas(), scene, { aniso: 4 });
  }
  const winTex: BaseTexture | undefined = headless ? undefined : windowsTexture(scene);
  const windows = unlit(scene, 'facilityWindows', [0.75, 0.95, 1.15], { tex: winTex, additive: true, zOffset: -1 });
  const warmWindows = unlit(scene, 'facilityWarmWindows', [1.25, 0.8, 0.45], { tex: winTex, additive: true, zOffset: -1 });
  const crystal = pbr('breachCrystal', [0.09, 0.03, 0.16], 0, 0.14);
  crystal.clearCoat.isEnabled = true;
  crystal.clearCoat.intensity = 0.9;
  crystal.clearCoat.roughness = 0.05;
  crystal.emissiveColor = new Color3(...BREACH).scale(0.55);
  if (!headless) crystal.emissiveTexture = toTexture('crystalGlow', crystalGradient(), scene, { aniso: 1 });
  const m: FacilityMaterials = {
    ceramic, panel, farCeramic, frame, glass,
    concrete: P.concrete,
    rebar,
    hazard,
    windows, warmWindows,
    strip: {
      labs: unlit(scene, 'stripLabs', [0.55, 0.95, 1.1]),
      industry: unlit(scene, 'stripIndustry', [1.3, 0.62, 0.2]),
      security: unlit(scene, 'stripSecurity', [1.25, 0.32, 0.12]),
      containment: unlit(scene, 'stripContainment', [0.5, 0.14, 0.85]),
    },
    emergency: unlit(scene, 'emergencyBeacon', [2.2, 0.75, 0.08]),
    breach: unlit(scene, 'breachEnergy', BREACH),
    crystal,
    aviation: P.redGlow,
  };
  cache = { scene, m };
  scene.onDisposeObservable.addOnce(() => {
    if (cache?.scene === scene) cache = null;
  });
  return m;
}

/** Breach base colour (lights scale it). */
export const BREACH_COLOR = new Color3(...BREACH);

// ---------------------------------------------------------------- canvases (cached per page)

const S = 512;

/**
 * One 4 m tile of cladding: a 2 x 2 grid of 2 m panels, the lower pair split once more, recessed seams, fixings at the
 * corners, per-panel tone, rain streaks running down from the horizontal seams and chipped paint along the edges.
 */
function ceramicCanvases(seams: boolean): HTMLCanvasElement[] {
  return cachedCanvases(`facilityCeramic:${seams}`, () => {
    const r = rng(0xce7a);
    const alb = canvas(S);
    const hgt = canvas(S);
    const orm = canvas(S);
    const A = alb.ctx.createImageData(S, S);
    const Hh = hgt.ctx.createImageData(S, S);
    const O = orm.ctx.createImageData(S, S);
    const tone = Array.from({ length: 6 }, () => 0.9 + r() * 0.14);
    const seamsX = seams ? [0, S / 2] : [];
    // Without painted seams the streaks still run down from the top edge (the panel's own joint).
    const seamsY = seams ? [0, S / 2, (S * 3) / 4] : [0];
    const seamDist = (x: number, y: number) => {
      let d = Infinity;
      for (const s of seamsX) d = Math.min(d, Math.abs(x - s), Math.abs(x - s - S));
      // The lower half is split into two shorter panels.
      for (const s of seamsY) d = Math.min(d, Math.abs(y - s), Math.abs(y - s - S));
      return d;
    };
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const i = (y * S + x) * 4;
        const u = x / S;
        const v = y / S;
        const cell = seams ? (x < S / 2 ? 0 : 1) + (y < S / 2 ? 0 : y < (S * 3) / 4 ? 2 : 4) : 0;
        const d = seamDist(x, y);
        const seam = seams && d < 2.2 ? 1 : 0;
        const bevel = Math.max(0, 1 - Math.max(0, d - 2.2) / 4);
        // Streaks: grime drips below each horizontal seam, fading with distance.
        let below = S;
        for (const s of seamsY) {
          const dy = (y - s + S) % S;
          below = Math.min(below, dy);
        }
        // Low-frequency columns and a soft falloff: sharp high-frequency streaks read as curtain folds on a 2 m panel.
        const streakCol = fbm(u * 1, 0.02, 12, 2, 3);
        const streak = Math.max(0, 1 - below / (50 + streakCol * 70)) * Math.max(0, streakCol - 0.5) * (seams ? 1.6 : 0.9);
        const cloud = fbm(u, v, 6, 4, 9);
        const chip = d < 9 && fbm(u, v, 48, 2, 21) > 0.68 ? 1 : 0;
        let c = 0.86 * tone[cell] * (0.94 + cloud * 0.1) - streak * 0.18 - chip * 0.45;
        if (seam) c = 0.12;
        // Small fixings at the panel corners.
        const fx = seams && ((x + 18) % (S / 2)) < 7 && ((y + 18) % (S / 4)) < 7;
        if (fx && !seam) c *= 0.55;
        c = Math.max(0, Math.min(1, c));
        A.data[i] = c * 236;
        A.data[i + 1] = c * 238;
        A.data[i + 2] = c * 236;
        A.data[i + 3] = 255;
        const h = seam ? 0 : 0.35 + 0.65 * (1 - bevel * 0.6) - chip * 0.12 + (fx ? 0.1 : 0) + cloud * 0.03;
        Hh.data[i] = Hh.data[i + 1] = Hh.data[i + 2] = Math.max(0, Math.min(1, h)) * 255;
        Hh.data[i + 3] = 255;
        O.data[i] = (seam ? 0.45 : 1 - streak * 0.2) * 255;
        O.data[i + 1] = Math.min(1, 0.36 + cloud * 0.18 + streak * 0.35 + chip * 0.3 + seam * 0.4) * 255;
        O.data[i + 2] = chip ? 90 : 0;
        O.data[i + 3] = 255;
      }
    }
    alb.ctx.putImageData(A, 0, 0);
    hgt.ctx.putImageData(Hh, 0, 0);
    orm.ctx.putImageData(O, 0, 0);
    return [alb.c, heightToNormal(canvasHeight(hgt.ctx, S), S, 3.2), orm.c];
  });
}

function hazardCanvas(): HTMLCanvasElement {
  return cachedCanvases('facilityHazard', () => {
    const { c, ctx } = canvas(128);
    ctx.fillStyle = '#d8a41a';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#16171a';
    for (let k = -2; k < 4; k++) {
      ctx.beginPath();
      ctx.moveTo(k * 64, 128);
      ctx.lineTo(k * 64 + 32, 128);
      ctx.lineTo(k * 64 + 160, 0);
      ctx.lineTo(k * 64 + 128, 0);
      ctx.fill();
    }
    // Scuffs.
    const r = rng(77);
    ctx.fillStyle = 'rgba(40,36,30,0.35)';
    for (let i = 0; i < 90; i++) ctx.fillRect(r() * 128, r() * 128, 1 + r() * 6, 1 + r() * 2);
    return [c];
  })[0];
}

/** Dark at the root, bright toward the tip (shard UV v runs root -> tip). */
function crystalGradient(): HTMLCanvasElement {
  return cachedCanvases('crystalGlow', () => {
    const { c, ctx } = canvas(8, 64);
    const g = ctx.createLinearGradient(0, 64, 0, 0);
    g.addColorStop(0, '#050208');
    g.addColorStop(0.45, '#3a1050');
    g.addColorStop(0.85, '#c070ff');
    g.addColorStop(1, '#ffffff');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 8, 64);
    return [c];
  })[0];
}
