import { type Camera } from '@babylonjs/core/Cameras/camera';
import { Constants } from '@babylonjs/core/Engines/constants';
import { type AbstractEngine as Engine } from '@babylonjs/core/Engines/abstractEngine';
import { ColorCurves } from '@babylonjs/core/Materials/colorCurves';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import { CubeTexture } from '@babylonjs/core/Materials/Textures/cubeTexture';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline';
import { SSAO2RenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/ssao2RenderingPipeline';
import { SSRRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/ssrRenderingPipeline';
import { type Scene } from '@babylonjs/core/scene';

/** Exposure and contrast are uniforms. Their shader variants only change at unity. */
class CameraGrade extends ImageProcessingConfiguration {
  private uniformOnly = false;

  animate(exposure: number, contrast: number): void {
    this.uniformOnly = (this.exposure === 1) === (exposure === 1) && (this.contrast === 1) === (contrast === 1);
    this.exposure = exposure;
    this.contrast = contrast;
    this.uniformOnly = false;
  }

  protected override _updateParameters(): void {
    if (!this.uniformOnly) super._updateParameters();
  }
}

/**
 * Post-processing stack.
 * - High: SSAO (contact shadows) and, in the arena, screen-space reflections on wet surfaces.
 * - All presets: HDR bloom, ACES tone mapping, filmic grade, vignette, grain, subtle chromatic
 *   aberration that spikes on hits/explosions, and a desaturated cool grade in tactical mode.
 */
export class PostFx {
  readonly pipeline: DefaultRenderingPipeline;
  private ssao: SSAO2RenderingPipeline | null = null;
  private ssr: SSRRenderingPipeline | null = null;
  private aberration = 0;
  private fullSamples = 1;
  private readonly grade = new CameraGrade();
  /** Per-location grade baselines (the HQ uses a calmer, brighter look). */
  baseExposure = 1.02;
  baseGrain = 0.30;
  baseContrast = 1.08;
  baseVignette = 0.68;
  /** Situation mood offsets (see MoodDirector); zero in calm play and in the HQ. */
  mood = { exposure: 0, contrast: 0, vignette: 0 };

  constructor(private readonly scene: Scene, engine: Engine, private readonly camera: Camera, high: boolean, wetReflections = false) {
    // WebGPU always has multiple render targets; WebGL needs version 2 with draw buffers.
    const supportsGBuffer = engine.isWebGPU || (engine.getCaps().drawBuffersExtension && (engine as { webGLVersion?: number }).webGLVersion! >= 2);
    if (high && supportsGBuffer) {
      try {
        const ssao = new SSAO2RenderingPipeline('ssao', scene, { ssaoRatio: 0.5, blurRatio: 1 }, [camera], true, Constants.TEXTURETYPE_HALF_FLOAT);
        ssao.radius = 0.85;
        ssao.totalStrength = 1.35;
        ssao.base = 0.20;
        ssao.samples = 12;
        ssao.maxZ = 120;
        ssao.minZAspect = 0.4;
        ssao.expensiveBlur = true;
        ssao.bilateralSamples = 8;
        this.ssao = ssao;
      } catch (e) {
        console.warn('SSAO unavailable', e);
      }
    }
    if (high && supportsGBuffer && wetReflections) {
      try {
        const ssr = new SSRRenderingPipeline('ssr', scene, [camera], true, Constants.TEXTURETYPE_HALF_FLOAT);
        ssr.strength = 0.26;
        ssr.reflectionSpecularFalloffExponent = 2.2;
        ssr.step = 1;
        ssr.maxSteps = 82;
        ssr.maxDistance = 32;
        ssr.thickness = 0.13;
        ssr.selfCollisionNumSkip = 2;
        ssr.ssrDownsample = 1;
        ssr.blurDispersionStrength = 0.055;
        ssr.blurDownsample = 1;
        ssr.roughnessFactor = 0.18;
        ssr.reflectivityThreshold = 0.10;
        ssr.enableSmoothReflections = true;
        ssr.attenuateFacingCamera = true;
        ssr.attenuateScreenBorders = true;
        ssr.attenuateIntersectionDistance = true;
        ssr.attenuateBackfaceReflection = true;
        ssr.clipToFrustum = true;
        ssr.useFresnel = true;
        // Use the captured environment on misses. Blurring the scene color on misses
        // spreads bright foreground particles into square highlights on reflective surfaces.
        ssr.environmentTextureIsProbe = true;
        scene.onEnvironmentTextureChangedObservable.add((texture) => {
          ssr.environmentTexture = texture instanceof CubeTexture ? texture : null;
        });
        this.ssr = ssr;
      } catch (e) {
        console.warn('SSR unavailable', e);
      }
    }

    const p = new DefaultRenderingPipeline('pipe', true, scene, [camera]);
    this.pipeline = p;
    this.fullSamples = high ? 4 : 1;
    p.samples = this.fullSamples; // crisper geometry edges on High (an FPS camera never rests, so TAA would stay off)
    p.fxaaEnabled = true;
    p.bloomEnabled = true;
    p.bloomThreshold = 1.0;
    p.bloomWeight = high ? 0.16 : 0.14;
    p.bloomKernel = high ? 65 : 46;
    p.bloomScale = 0.5;
    // FXAA softens the image; sharpen on every preset (stronger where there is no MSAA) to keep it crisp.
    p.sharpenEnabled = true;
    p.sharpen.edgeAmount = high ? 0.045 : 0.115;
    p.chromaticAberrationEnabled = true;
    p.chromaticAberration.aberrationAmount = 0;
    p.chromaticAberration.radialIntensity = 1.2;
    p.grainEnabled = true;
    p.grain.intensity = this.baseGrain;
    p.grain.animated = true;

    // Scene-wide image processing changes invalidate every material. Give the camera
    // pass its own configuration and reattach it when settings rebuild the pipeline.
    const ip = this.grade;
    ip.toneMappingEnabled = true;
    ip.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
    ip.exposure = this.baseExposure;
    ip.contrast = this.baseContrast;
    ip.vignetteEnabled = true;
    ip.vignetteWeight = this.baseVignette;
    ip.vignetteStretch = 0.4;
    ip.vignetteColor = new Color4(0.0, 0.01, 0.02, 1);
    ip.vignetteCameraFov = 0.8;
    ip.colorCurvesEnabled = true;
    const cc = new ColorCurves();
    // Teal shadows, warm highlights: classic sci-fi grade.
    cc.shadowsHue = 205;
    cc.shadowsDensity = 14;
    cc.shadowsSaturation = 10;
    cc.highlightsHue = 35;
    cc.highlightsDensity = 10;
    cc.highlightsSaturation = 8;
    cc.globalSaturation = 10;
    ip.colorCurves = cc;
    p.imageProcessing.imageProcessingConfiguration = ip;
    p.onBuildObservable.add(() => { p.imageProcessing.imageProcessingConfiguration = ip; });
  }

  /** 0..1 carried overspeed of the drone (dash, boost): a little radial aberration and vignette for speed. */
  speed = 0;

  /** Brief lens punch (explosions near the player, taking hits). */
  kick(amount: number): void {
    if (this.reduceMotion) return;
    this.aberration = Math.min(1.5, this.aberration + amount);
  }

  /** M7 settings: bloom toggle, reduced motion (no aberration kicks). */
  reduceMotion = false;
  setOptions(o: { bloom: boolean; reduceMotion: boolean }): void {
    this.reduceMotion = o.reduceMotion;
    this.pipeline.bloomEnabled = o.bloom;
    this.pipeline.chromaticAberrationEnabled = !o.reduceMotion;
    this.pipeline.grain.animated = !o.reduceMotion;
    if (o.reduceMotion) this.aberration = 0;
  }

  /**
   * @param tactical 0..1 tactical-mode blend
   * @param hurt 0..1 recent damage
   * @param lightning 0..1 sky flash
   */
  update(dt: number, tactical: number, hurt: number, lightning: number): void {
    this.aberration = Math.max(0, this.aberration - dt * 2.5);
    const p = this.pipeline;
    const ip = this.grade;
    const cc = ip.colorCurves!;
    cc.globalSaturation = 10 - 70 * tactical - 20 * hurt;
    cc.globalHue = 220;
    cc.globalDensity = 18 * tactical;
    const speed = this.reduceMotion ? 0 : this.speed;
    p.chromaticAberration.aberrationAmount = 16 * this.aberration + 3 * tactical + 9 * hurt + 5 * speed;
    ip.animate(this.baseExposure + lightning * 0.05 + this.mood.exposure, this.baseContrast + this.mood.contrast);
    ip.vignetteWeight = this.baseVignette + this.mood.vignette + 0.9 * speed;
    p.grain.intensity = this.baseGrain + tactical * 2.5;
  }

  /**
   * Adaptive quality: shed the expensive passes in order (1 = MSAA off, 2 = also SSAO, 3 = also SSR); 0 restores what
   * the preset built. Detaching a pipeline from the camera skips its passes without recompiling any material.
   */
  setLoad(level: 0 | 1 | 2 | 3): void {
    if (level === this.load) return;
    this.load = level;
    this.pipeline.samples = level >= 1 ? 1 : this.fullSamples;
    this.toggle(this.ssao, level < 2);
    this.toggle(this.ssr, level < 3);
  }

  private load: 0 | 1 | 2 | 3 = 0;

  /** Pipelines currently detached by `setLoad` (attach/detach only on a real change). */
  private readonly shed = new Set<string>();

  private toggle(p: SSAO2RenderingPipeline | SSRRenderingPipeline | null, on: boolean): void {
    if (!p || on === !this.shed.has(p.name)) return;
    if (on) this.shed.delete(p.name);
    else this.shed.add(p.name);
    const mgr = this.scene.postProcessRenderPipelineManager;
    if (on) mgr.attachCamerasToRenderPipeline(p.name, this.camera);
    else mgr.detachCamerasFromRenderPipeline(p.name, this.camera);
  }

  /** Meshes that should not write into the geometry buffer (the first-person viewmodel). */
  get hasScreenSpace(): boolean {
    return !!(this.ssao || this.ssr);
  }
}
