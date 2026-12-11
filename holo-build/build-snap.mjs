// Bundles the holographic team cards into one IIFE for the single-file site.
// vgpu needs prepared ShaderSource modules, so .wgsl goes through its own Vite transform.
import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url'; // .pathname gives /C:/... and %20 on Windows
import { transformWgsl } from '@vgpu/wgsl/loader-vite';

const wgsl = {
  name: 'vgpu-wgsl',
  setup(b) {
    b.onLoad({ filter: /\.wgsl$/ }, async ({ path }) => {
      const { code } = await transformWgsl(await readFile(path, 'utf8'), path, { minify: true });
      return { contents: code, loader: 'js', resolveDir: fileURLToPath(new URL('.', import.meta.url)) };
    });
  },
};
await build({
  entryPoints: ['snap/snap.ts'], bundle: true, format: 'iife', minify: true, target: 'es2022',
  loader: { '.jpg': 'dataurl' }, plugins: [wgsl], outfile: 'snap/snap.js', logLevel: 'info',
});
