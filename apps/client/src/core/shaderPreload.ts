/**
 * Babylon imports each shader on first use: one chunk per shader, and its includes in further chunks, so the first
 * scene's compile waited on a request waterfall (31 chunks in the HQ's first frame; a few round trips on a real
 * network before the deck could render). These are the shaders every scene uses (PBR, standard, particles, shadows,
 * the post-processing chain): fetched while Havok and the fonts load, so Babylon's own imports resolve from the
 * module cache. Fire and forget: a failed prefetch only means Babylon fetches it later itself.
 */
export function preloadShaders(backend: 'webgl' | 'webgpu'): void {
  const jobs: Promise<unknown>[] =
    backend === 'webgpu'
      ? [
          import('@babylonjs/core/ShadersWGSL/pbr.vertex'),
          import('@babylonjs/core/ShadersWGSL/pbr.fragment'),
          import('@babylonjs/core/ShadersWGSL/default.vertex'),
          import('@babylonjs/core/ShadersWGSL/default.fragment'),
          import('@babylonjs/core/ShadersWGSL/particles.vertex'),
          import('@babylonjs/core/ShadersWGSL/particles.fragment'),
          import('@babylonjs/core/ShadersWGSL/shadowMap.vertex'),
          import('@babylonjs/core/ShadersWGSL/shadowMap.fragment'),
          import('@babylonjs/core/ShadersWGSL/depthBoxBlur.fragment'),
          import('@babylonjs/core/ShadersWGSL/rgbdDecode.fragment'),
          import('@babylonjs/core/ShadersWGSL/pass.fragment'),
          import('@babylonjs/core/ShadersWGSL/imageProcessing.fragment'),
          import('@babylonjs/core/ShadersWGSL/fxaa.vertex'),
          import('@babylonjs/core/ShadersWGSL/fxaa.fragment'),
          import('@babylonjs/core/ShadersWGSL/grain.fragment'),
          import('@babylonjs/core/ShadersWGSL/chromaticAberration.fragment'),
          import('@babylonjs/core/ShadersWGSL/extractHighlights.fragment'),
          import('@babylonjs/core/ShadersWGSL/kernelBlur.vertex'),
          import('@babylonjs/core/ShadersWGSL/kernelBlur.fragment'),
          import('@babylonjs/core/ShadersWGSL/bloomMerge.fragment'),
          import('@babylonjs/core/ShadersWGSL/circleOfConfusion.fragment'),
          import('@babylonjs/core/ShadersWGSL/depthOfFieldMerge.fragment'),
          import('@babylonjs/core/ShadersWGSL/ssao2.fragment'),
          import('@babylonjs/core/ShadersWGSL/ssaoCombine.fragment'),
          import('@babylonjs/core/ShadersWGSL/color.vertex'),
          import('@babylonjs/core/ShadersWGSL/color.fragment'),
        ]
      : [
          import('@babylonjs/core/Shaders/pbr.vertex'),
          import('@babylonjs/core/Shaders/pbr.fragment'),
          import('@babylonjs/core/Shaders/default.vertex'),
          import('@babylonjs/core/Shaders/default.fragment'),
          import('@babylonjs/core/Shaders/particles.vertex'),
          import('@babylonjs/core/Shaders/particles.fragment'),
          import('@babylonjs/core/Shaders/shadowMap.vertex'),
          import('@babylonjs/core/Shaders/shadowMap.fragment'),
          import('@babylonjs/core/Shaders/depthBoxBlur.fragment'),
          import('@babylonjs/core/Shaders/rgbdDecode.fragment'),
          import('@babylonjs/core/Shaders/pass.fragment'),
          import('@babylonjs/core/Shaders/imageProcessing.fragment'),
          import('@babylonjs/core/Shaders/fxaa.vertex'),
          import('@babylonjs/core/Shaders/fxaa.fragment'),
          import('@babylonjs/core/Shaders/grain.fragment'),
          import('@babylonjs/core/Shaders/chromaticAberration.fragment'),
          import('@babylonjs/core/Shaders/extractHighlights.fragment'),
          import('@babylonjs/core/Shaders/kernelBlur.vertex'),
          import('@babylonjs/core/Shaders/kernelBlur.fragment'),
          import('@babylonjs/core/Shaders/bloomMerge.fragment'),
          import('@babylonjs/core/Shaders/circleOfConfusion.fragment'),
          import('@babylonjs/core/Shaders/depthOfFieldMerge.fragment'),
          import('@babylonjs/core/Shaders/ssao2.fragment'),
          import('@babylonjs/core/Shaders/ssaoCombine.fragment'),
          import('@babylonjs/core/Shaders/color.vertex'),
          import('@babylonjs/core/Shaders/color.fragment'),
        ];
  for (const j of jobs) j.catch(() => {});
}
