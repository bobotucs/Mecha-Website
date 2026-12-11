// Test-only: renders the card shader offscreen and reads pixels back (headless canvases don't present).
import { init, target, frame } from 'vgpu';
import { createScene } from '../scene';
import { canvas2d, drawCard, loadImage } from '../cards';
import photo from '../photo.jpg';

(async () => {
  await Promise.all([document.fonts.load('64px Anton'), document.fonts.load('700 24px "Space Mono"')]);
  const face = canvas2d(), foil = canvas2d();
  drawCard(face.ctx, foil.ctx, { name: 'Captain name', role: 'Captain', title: 'Captain', note: 'The Young Women’s Leadership School of Astoria', index: '03/04', focusY: 0.3 }, await loadImage(photo));
  const gpu = await init();
  const size = [600, 800] as const;
  const out = target(gpu, { size, format: 'rgba8unorm' });
  const shader = createScene(gpu, out, face.c, foil.c);
  await shader.compile({ colors: ['rgba8unorm'] });
  const shots: Record<string, string> = {};
  for (const [name, p] of Object.entries({
    rest: { tilt: [0, 0], pointer: [0.2, -0.25], hover: 0 },
    hover: { tilt: [0.1, -0.06], pointer: [0.35, -0.2], hover: 1 },
  })) {
    shader.set({ params: { resolution: size, ...p } });
    const f = frame(gpu, (fr) => { fr.pass(out, shader); });
    await f.done;
    const px = await out.color.read({ mipLevel: 0, region: 'all' });
    const c = document.createElement('canvas'); c.width = size[0]; c.height = size[1];
    const ctx = c.getContext('2d')!;
    // premultiplied output over the site's section background
    const bg = [8, 15, 36];
    const data = new Uint8ClampedArray(px.length);
    for (let i = 0; i < px.length; i += 4) { const a = px[i + 3] / 255; for (let k = 0; k < 3; k++) data[i + k] = px[i + k] + bg[k] * (1 - a); data[i + 3] = 255; }
    ctx.putImageData(new ImageData(data, size[0], size[1]), 0, 0);
    shots[name] = c.toDataURL('image/png');
  }
  (window as any).SHOTS = shots;
  gpu.dispose();
})().catch((e) => { (window as any).SHOTS = { error: String(e?.stack || e) }; });
