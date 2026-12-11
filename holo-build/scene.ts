import { effect, sampler, texture, type Gpu, type Target } from 'vgpu';
import fragment from './shader.wgsl';

/** Uploads a 2D canvas as a sampled texture (sRGB values, sampled as-is like the example's mask). */
function canvasTexture(gpu: Gpu, source: HTMLCanvasElement, label: string) {
  const size = [source.width, source.height] as const;
  const tex = texture(gpu, {
    kind: '2d', size, format: 'rgba8unorm',
    usage: ['texture_binding', 'copy_dst', 'render_attachment'], label,
  });
  gpu.gpu.queue.copyExternalImageToTexture({ source }, { texture: tex.gpu }, [...size, 1]);
  return tex;
}

/** face: printed card art; foil: r = holographic frame mask, g = photo-art mask. */
export function createScene(gpu: Gpu, output: Target, face: HTMLCanvasElement, foil: HTMLCanvasElement) {
  return effect(gpu, fragment, {
    label: 'holographic-card',
    set: {
      params: { resolution: output.size, tilt: [0, 0], pointer: [0.2, -0.25], hover: 0 },
      face: canvasTexture(gpu, face, 'card-face'),
      foil: canvasTexture(gpu, foil, 'card-foil'),
      linear: sampler(gpu, { minFilter: 'linear', magFilter: 'linear' }),
    },
  });
}
