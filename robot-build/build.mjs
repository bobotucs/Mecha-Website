// Bundles the Meet the Robot viewer (three.js) into ../robot/robot.js, which index.html loads
// the first time #meet-the-robot opens. The model itself is ../robot/pegasus.glb (see optimize.mjs).
// Both URLs carry a content hash (?v=...) so a new push never shows a stale cached copy.
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const hash = (buf) => createHash('sha1').update(buf).digest('hex').slice(0, 10);
const glbV = hash(readFileSync('../robot/pegasus.glb'));
await build({
  entryPoints: ['robot.ts'], bundle: true, format: 'iife', minify: true, target: 'es2020',
  outfile: '../robot/robot.js', legalComments: 'none', logLevel: 'info',
  define: { __GLB_VERSION__: JSON.stringify(glbV) },
});
const jsV = hash(readFileSync('../robot/robot.js'));
const index = readFileSync('../index.html', 'utf8');
const next = index.replace(/robot\/robot\.js(\?v=[0-9a-f]+)?'/, `robot/robot.js?v=${jsV}'`);
if (next === index && !index.includes(`robot/robot.js?v=${jsV}'`)) throw new Error('index.html: robot/robot.js loader not found');
writeFileSync('../index.html', next);
console.log(`robot.js?v=${jsV}  pegasus.glb?v=${glbV}`);
