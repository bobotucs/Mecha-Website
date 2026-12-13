// Shrinks the Onshape robot export (~300 MB, 53M triangles, 180k draw pieces) into a small web GLB
// with one merged mesh per mechanism group, so the page can light up "drivetrain", "intake", ...
//
//   node --max-old-space-size=8192 optimize.mjs "<FULL ASSEMBLY.glb>" parts-groups.json ../robot/pegasus.glb
//
// parts-groups.json: { "<source node index>": "drivetrain" | "intake" | "transfer" | "shooter" | "chassis" | "electronics" | "other" }
// A mesh node takes the group of its nearest classified ancestor-or-self; unclassified → "chassis".
import { readFileSync, writeFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { joinPrimitives, transformPrimitive, weld, simplifyPrimitive, prune, dedup, reorder, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { BufferGeometry, BufferAttribute } from 'three';
import { toCreasedNormals, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const [, , SRC, GROUPS, OUT] = process.argv;
const ERROR = Number(process.env.SIMPLIFY_ERROR ?? 0.009); // relative to each part's size
const CREASE = (Number(process.env.CREASE_DEG ?? 35) * Math.PI) / 180;
const GROUP_ORDER = ['drivetrain', 'intake', 'transfer', 'shooter', 'chassis', 'electronics', 'other'];
const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);

await MeshoptEncoder.ready; await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(SRC);
const root = doc.getRoot();
const groupOf = JSON.parse(readFileSync(GROUPS, 'utf8'));
const nodes = root.listNodes();
log('read', nodes.length, 'nodes', root.listMeshes().length, 'meshes');

// 1) Per unique mesh: drop normals/uvs, merge its CAD faces per material, weld, simplify.
const tris = (p) => (p.getIndices() ? p.getIndices().getCount() : p.getAttribute('POSITION').getCount()) / 3;
let before = 0, after = 0;
for (const mesh of root.listMeshes()) {
  for (const p of mesh.listPrimitives()) {
    for (const sem of p.listSemantics()) if (sem !== 'POSITION') p.setAttribute(sem, null);
    before += tris(p);
  }
  const byMat = new Map();
  for (const p of mesh.listPrimitives()) {
    const k = p.getMaterial() ?? 'none';
    if (!byMat.has(k)) byMat.set(k, []);
    byMat.get(k).push(p);
  }
  for (const prims of byMat.values()) {
    let prim = prims[0];
    if (prims.length > 1) {
      prim = joinPrimitives(prims);
      mesh.addPrimitive(prim);
      for (const p of prims) { mesh.removePrimitive(p); p.dispose(); }
    }
  }
}
// total cost of a shape = its triangles x how many times it is placed (88 mecanum rollers, 54 spacers...)
const useCount = new Map();
for (const n of nodes) if (n.getMesh()) useCount.set(n.getMesh(), (useCount.get(n.getMesh()) ?? 0) + 1);
const srcCost = new Map(root.listMeshes().map((m) => [m, m.listPrimitives().reduce((s, p) => s + tris(p), 0) * (useCount.get(m) ?? 1)]));
await doc.transform(weld());
for (const mesh of root.listMeshes()) {
  // the costliest CAD detail (mecanum rollers, chain links, springs) is fine detail nobody sees: simplify harder
  const n = srcCost.get(mesh), error = ERROR * (n > 5e6 ? 2.6 : n > 1e6 ? 1.7 : 1);
  for (const p of mesh.listPrimitives()) {
    simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio: 0, error, lockBorder: false });
    after += tris(p);
  }
}
log(`simplified unique meshes: ${Math.round(before)} -> ${Math.round(after)} triangles`);
{ // biggest contributors once instancing is counted (helps tuning)
  const uses = new Map();
  for (const n of nodes) if (n.getMesh()) uses.set(n.getMesh(), (uses.get(n.getMesh()) ?? 0) + 1);
  const top = [...uses].map(([m, k]) => [m.getName(), k, m.listPrimitives().reduce((s, p) => s + tris(p), 0)]).sort((a, b) => b[1] * b[2] - a[1] * a[2]).slice(0, 8);
  for (const [name, k, t] of top) log(`  ${String(k).padStart(3)} x ${String(Math.round(t)).padStart(6)} tris  ${name.slice(0, 60)}`);
}

// 2) Small colour palette (CAD exports ~50 near-duplicate greys).
const palette = new Map();
function paletteMaterial(src) {
  const c = src?.getBaseColorFactor() ?? [0.6, 0.6, 0.6, 1];
  const q = c.slice(0, 3).map((v) => Math.round(v * 5) / 5);
  const key = q.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
  if (!palette.has(key)) palette.set(key, doc.createMaterial('c_' + key).setBaseColorFactor([...q, 1]).setMetallicFactor(0.35).setRoughnessFactor(0.55));
  return palette.get(key);
}

// 3) Bake every mesh instance into world space and join per (group, colour).
function groupFor(node) {
  for (let n = node; n; n = n.getParentNode()) {
    const g = groupOf[nodes.indexOf(n)];
    if (g) return g;
  }
  return 'chassis';
}
const buckets = new Map(); // group -> colourKey -> prims
let instances = 0;
for (const node of nodes) {
  const mesh = node.getMesh();
  if (!mesh) continue;
  const g = groupFor(node), world = node.getWorldMatrix();
  for (const p of mesh.listPrimitives()) {
    if (!tris(p)) continue;
    const copy = doc.createPrimitive().setMode(p.getMode()).setAttribute('POSITION', p.getAttribute('POSITION').clone());
    if (p.getIndices()) copy.setIndices(p.getIndices().clone());
    const mat = paletteMaterial(p.getMaterial());
    copy.setMaterial(mat);
    transformPrimitive(copy, world);
    if (!buckets.has(g)) buckets.set(g, new Map());
    const byColour = buckets.get(g);
    if (!byColour.has(mat)) byColour.set(mat, []);
    byColour.get(mat).push(copy);
    instances++;
  }
}
log('baked', instances, 'primitive instances into', buckets.size, 'groups');

// Robot root: CAD is Z-up, glTF/three is Y-up → rotate -90° about X.
const scene = root.listScenes()[0];
for (const child of scene.listChildren()) scene.removeChild(child);
const robot = doc.createNode('pegasus').setRotation([-Math.SQRT1_2, 0, 0, Math.SQRT1_2]);
scene.addChild(robot);
const stats = {};
for (const g of GROUP_ORDER) {
  const byColour = buckets.get(g);
  if (!byColour) continue;
  const mesh = doc.createMesh(g);
  let gt = 0;
  for (const [mat, prims] of byColour) {
    const joined = prims.length > 1 ? joinPrimitives(prims) : prims[0];
    if (prims.length > 1) for (const p of prims) p.dispose();
    joined.setMaterial(mat);
    creasedNormals(joined);
    mesh.addPrimitive(joined);
    gt += tris(joined);
  }
  stats[g] = Math.round(gt);
  robot.addChild(doc.createNode(g).setMesh(mesh));
}
log('groups (triangles):', JSON.stringify(stats));

// Sharp CAD edges stay sharp: split normals at creases, then re-index.
function creasedNormals(prim) {
  const pos = prim.getAttribute('POSITION'), idx = prim.getIndices();
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(pos.getArray().slice(), 3));
  if (idx) geo.setIndex(new BufferAttribute(Uint32Array.from(idx.getArray()), 1));
  const creased = mergeVertices(toCreasedNormals(geo, CREASE), 1e-5);
  const P = creased.getAttribute('position').array, N = creased.getAttribute('normal').array, I = creased.getIndex().array;
  prim.setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(P)));
  prim.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(new Float32Array(N)));
  prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(P.length / 3 > 65535 ? new Uint32Array(I) : new Uint16Array(I)));
}

await doc.transform(prune(), dedup(), reorder({ encoder: MeshoptEncoder }), meshopt({ encoder: MeshoptEncoder, level: 'high' }));
await io.write(OUT, doc);
const size = readFileSync(OUT).length;
writeFileSync('pegasus.stats.json', JSON.stringify({ triangles: stats, bytes: size, error: ERROR }, null, 1)); // build info, kept out of the public robot/ folder
log(`wrote ${OUT} ${(size / 1e6).toFixed(2)} MB`);
