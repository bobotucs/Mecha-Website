// Meet the Robot: Pegasus in 3D.
// Dot-matrix reveal → sharpens into the real model → orbits; "PEGASUS" assembles dot by dot;
// scrolling flies the camera to the drivetrain, intake and shooter and highlights each one.
// Loaded lazily by index.html the first time #meet-the-robot opens.
import {
  AmbientLight, Box3, Color, DirectionalLight, HemisphereLight, Mesh, MeshStandardMaterial, NoBlending, Object3D,
  OrthographicCamera, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Scene, ShaderMaterial, Sphere, Vector2,
  Vector3, WebGLRenderer, WebGLRenderTarget,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const view = document.querySelector<HTMLElement>('[data-view="meet-the-robot"]')!;
const stage = view.querySelector<HTMLElement>('.rb-stage')!;
const glCanvas = stage.querySelector<HTMLCanvasElement>('.rb-gl')!;
const nameCanvas = stage.querySelector<HTMLCanvasElement>('.rb-name')!;
const loadEl = stage.querySelector<HTMLElement>('.rb-load')!;
const loadPct = loadEl.querySelector<HTMLElement>('.rb-load-pct')!;
const loadBar = loadEl.querySelector<HTMLElement>('.rb-load-bar')!;
const cards = [...view.querySelectorAll<HTMLElement>('.rb-card')];
const parts = ['hero', ...cards.map((c) => c.dataset.part ?? 'hero'), 'outro']; // stop 0 = intro, then one stop per card
const LAST = parts.length - 1;
declare const __GLB_VERSION__: string; // set by build.mjs
const MODEL_URL = new URL('pegasus.glb?v=' + __GLB_VERSION__, (document.currentScript as HTMLScriptElement | null)?.src ?? location.href).href;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const BLUE = new Color('#7FA0D6');
const FOCUS: Record<string, string[]> = { drivetrain: ['drivetrain'], intake: ['intake', 'transfer'], shooter: ['shooter'] };

// ---------- renderer ----------
let renderer: WebGLRenderer;
try {
  renderer = new WebGLRenderer({ canvas: glCanvas, antialias: false, alpha: true, powerPreference: 'high-performance' });
} catch {
  stage.classList.add('rb-nogl');
  throw new Error('WebGL unavailable: Meet the Robot shows text only');
}
renderer.setClearColor(0x000000, 0);
const scene = new Scene();
scene.environment = new PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.add(new HemisphereLight(0xdbe6ff, 0x0b1230, 0.55), new AmbientLight(0x7fa0d6, 0.12));
const key = new DirectionalLight(0xffffff, 1.5); key.position.set(-2, 3, 2); scene.add(key);
const rim = new DirectionalLight(0x7fa0d6, 2.0); rim.position.set(2, 1.5, -2.5); scene.add(rim);
const camera = new PerspectiveCamera(32, 1, 0.01, 50);

// Scene renders into a multisampled target; a full-screen pass turns it into the dot matrix and back.
const rt = new WebGLRenderTarget(1, 1, { samples: 4 });
const post = new ShaderMaterial({
  blending: NoBlending, depthTest: false, depthWrite: false,
  uniforms: { tScene: { value: rt.texture }, uRes: { value: new Vector2(1, 1) }, uCell: { value: 24 }, uMix: { value: 1 }, uDots: { value: 0 }, uGrid: { value: 0 } },
  vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D tScene; uniform vec2 uRes; uniform float uCell, uMix, uDots, uGrid;
    vec3 toSRGB(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
    vec3 aces(vec3 x){ x *= 0.85; return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
    vec4 shade(vec4 s){ // premultiplied linear -> tone-mapped premultiplied sRGB
      if (s.a <= 0.0) return vec4(0.0);
      return vec4(toSRGB(aces(s.rgb / s.a)) * s.a, s.a);
    }
    void main(){
      vec2 px = gl_FragCoord.xy;
      vec4 real = shade(texture2D(tScene, px / uRes));
      vec2 cell = floor(px / uCell), c = (cell + 0.5) * uCell;
      vec4 s = shade(texture2D(tScene, c / uRes));
      float lum = s.a > 0.0 ? dot(s.rgb / s.a, vec3(0.299, 0.587, 0.114)) : 0.0;
      float d = length(px - c) / uCell;
      float r = 0.2 + 0.3 * lum;                       // brighter surface -> bigger dot
      float dotA = (1.0 - smoothstep(r - 0.08, r, d)) * s.a * uDots;
      float glow = exp(-d * d * 7.0) * s.a * uDots * 0.45;
      float grid = (1.0 - smoothstep(0.07, 0.13, d)) * uGrid * 0.16; // faint dot grid everywhere
      vec3 col = mix(vec3(0.34, 0.48, 0.82), vec3(0.88, 0.94, 1.0), lum);
      float a = clamp(dotA + glow + grid, 0.0, 1.0);
      vec4 dots = vec4(col * a, a);
      gl_FragColor = mix(dots, real, uMix);
    }`,
});
const postScene = new Scene();
postScene.add(new Mesh(new PlaneGeometry(2, 2), post));
const postCam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

// ---------- model ----------
type Part = { mat: MeshStandardMaterial; base: Color };
const groups = new Map<string, Part[]>();
const boxes = new Map<string, Box3>();
let robotBox = new Box3();
let model: Object3D | null = null;
let loadState: 'idle' | 'loading' | 'ready' | 'failed' = 'idle';

async function fetchProgress(url: string, onProgress: (f: number) => void) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`model ${res.status}`);
  const total = Number(res.headers.get('content-length')) || 0;
  if (!res.body || !total) { onProgress(0.5); return res.arrayBuffer(); }
  const reader = res.body.getReader(); const chunks: Uint8Array[] = []; let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); got += value.length; onProgress(Math.min(got / total, 1));
  }
  const out = new Uint8Array(got); let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out.buffer;
}

function setLoad(f: number) {
  const v = Math.round(f * 100);
  loadPct.textContent = String(v).padStart(3, '0') + '%';
  loadBar.style.setProperty('--p', String(f));
}

async function load() {
  loadState = 'loading'; stage.classList.add('rb-loading'); setLoad(0);
  try {
    const buf = await fetchProgress(MODEL_URL, setLoad);
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(buf, '');
    const root = gltf.scene;
    root.updateMatrixWorld(true);
    const b = new Box3().setFromObject(root), c = b.getCenter(new Vector3());
    root.position.set(-c.x, -b.min.y, -c.z); // centred, standing on y = 0
    root.updateMatrixWorld(true);
    scene.add(root); model = root;
    const pegasus = root.getObjectByName('pegasus') ?? root;
    for (const g of pegasus.children) {
      const parts: Part[] = [];
      g.traverse((o) => {
        const m = o as Mesh;
        if (!m.isMesh) return;
        const mat = (m.material as MeshStandardMaterial).clone();
        mat.transparent = true; mat.envMapIntensity = 0.7;
        // Onshape's default near-white parts read as flat white: show them as brushed aluminium
        const { r, g: gg, b } = mat.color, hi = Math.max(r, gg, b), lo = Math.min(r, gg, b);
        if (hi - lo < 0.08 && hi > 0.6) { mat.color.multiplyScalar(0.62); mat.metalness = 0.6; mat.roughness = 0.42; }
        m.material = mat; parts.push({ mat, base: mat.color.clone() });
      });
      groups.set(g.name, parts);
      boxes.set(g.name, new Box3().setFromObject(g));
    }
    robotBox = new Box3().setFromObject(root);
    buildKeys();
    loadState = 'ready'; stage.classList.remove('rb-loading'); stage.classList.add('rb-ready');
    revealStart = -1; // starts on the next frame
  } catch (e) {
    console.warn('Pegasus model failed to load', e);
    loadState = 'failed'; stage.classList.remove('rb-loading'); stage.classList.add('rb-failed');
  }
}

// ---------- camera keyframes (computed from the real part positions) ----------
type Key = { target: Vector3; yaw: number; pitch: number; dist: number; shift: number };
let keys: Key[] = [];
function fit(box: Box3, k: number) {
  const r = box.getBoundingSphere(new Sphere()).radius;
  const fov = (camera.fov * Math.PI) / 180, aspect = Math.max(camera.aspect, 0.4);
  const halfV = Math.tan(fov / 2), halfH = halfV * Math.min(aspect, 1.6);
  return (r / Math.min(halfV, halfH)) * k;
}
function union(...names: string[]) {
  const b = new Box3();
  for (const n of names) { const x = boxes.get(n); if (x && !x.isEmpty()) b.union(x); }
  return b.isEmpty() ? robotBox.clone() : b;
}
function buildKeys() {
  // Robot front (intake) faces -X. yaw is measured from +Z toward +X; yaw = -90° looks at the front.
  const deg = Math.PI / 180;
  const whole = robotBox.getCenter(new Vector3()), heroK = camera.aspect < 0.8 ? 1.0 : 1.2;
  const dt = union(...FOCUS.drivetrain), it = union(...FOCUS.intake), sh = union(...FOCUS.shooter);
  const shot: Record<string, Key> = {
    hero: { target: whole, yaw: -50 * deg, pitch: 18 * deg, dist: fit(robotBox, heroK), shift: 0 },
    drivetrain: { target: dt.getCenter(new Vector3()), yaw: -28 * deg, pitch: 12 * deg, dist: fit(dt, 1.3), shift: 1 },
    intake: { target: it.getCenter(new Vector3()), yaw: -118 * deg, pitch: 22 * deg, dist: fit(it, 1.0), shift: 1 },
    shooter: { target: sh.getCenter(new Vector3()), yaw: 145 * deg, pitch: 32 * deg, dist: fit(sh, 1.05), shift: 1 },
    outro: { target: whole, yaw: 310 * deg, pitch: 16 * deg, dist: fit(robotBox, heroK), shift: 0 },
  };
  keys = parts.map((part) => shot[part] ?? shot.hero); // a part's 3 cards share one shot: the camera holds while they slide
}

// ---------- deck: one card per gesture; the camera glides there, the cards flip forward ----------
let p = 0, pTarget = 0, idx = 0, lockUntil = 0, lastWheel = 0, gestureAcc = 0, gestureUsed = false;
function setIdx(n: number) {
  idx = Math.max(0, Math.min(LAST, n)); pTarget = idx;
  cards.forEach((c, k) => {
    const rel = idx === 0 || idx === LAST ? 9 : k + 1 - idx; // no cards over the intro / outro shots
    c.dataset.rel = rel < -1 ? 'gone' : rel > 2 ? 'off' : String(rel);
    c.setAttribute('aria-hidden', rel === 0 ? 'false' : 'true');
  });
}
setIdx(0);
const inStage = () => scrollY < 4; // the 3D section is the top of its page; below it is the footer
function go(d: number) {
  if (idx + d < 0 || idx + d > LAST) return;
  setIdx(idx + d); lockUntil = performance.now() + 650;
}
addEventListener('wheel', (e) => {
  if (!active || e.ctrlKey) return;
  const now = performance.now();
  if (now - lastWheel > 220) { gestureAcc = 0; gestureUsed = false; } // a fresh wheel gesture
  lastWheel = now;
  if (!inStage()) { gestureUsed = true; return; } // footer: normal page scrolling
  if (gestureUsed) { e.preventDefault(); return; } // rest of a gesture (trackpad momentum) never skips cards
  const d = e.deltaY > 0 ? 1 : -1;
  if ((d > 0 && idx === LAST) || (d < 0 && idx === 0)) return; // past either end: scroll the page normally
  e.preventDefault();
  gestureAcc += e.deltaY;
  if (now >= lockUntil && Math.abs(gestureAcc) >= 25) { gestureUsed = true; go(d); }
}, { passive: false });
addEventListener('keydown', (e) => {
  if (!active || !inStage() || e.altKey || e.ctrlKey || e.metaKey || /INPUT|TEXTAREA|SELECT|BUTTON/.test((e.target as HTMLElement)?.tagName ?? '')) return;
  const d = ({ ArrowDown: 1, PageDown: 1, ' ': 1, ArrowUp: -1, PageUp: -1 } as Record<string, number>)[e.key];
  if (!d || (e.shiftKey && e.key === ' ') || (d > 0 && idx === LAST) || (d < 0 && idx === 0)) return;
  e.preventDefault();
  if (performance.now() >= lockUntil) go(d);
});
// Phones: dragging the robot only spins it (the page stays still); a tap on the info card shows the
// next one (a tap anywhere starts from the intro shot). On the outro shot a swipe up reaches the footer.
let ty = 0, tx = 0, tracking = false;
stage.addEventListener('touchstart', (e) => { tracking = inStage(); ty = e.touches[0].clientY; tx = e.touches[0].clientX; }, { passive: true });
stage.addEventListener('touchmove', (e) => { if (tracking && e.cancelable) e.preventDefault(); }, { passive: false });
stage.addEventListener('touchend', (e) => {
  if (!tracking || idx !== LAST) return;
  const t = e.changedTouches[0], dy = ty - t.clientY, dx = tx - t.clientX;
  if (dy > 40 && dy > Math.abs(dx)) scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' });
});

// ---------- pointer: drag to spin ----------
let dragYaw = 0, dragPitch = 0, dragging = false, lastX = 0, lastY = 0, downX = 0, downY = 0, downAt = 0;
stage.addEventListener('pointerdown', (e) => {
  dragging = true; lastX = downX = e.clientX; lastY = downY = e.clientY; downAt = performance.now();
  stage.classList.add('rb-drag');
});
addEventListener('pointermove', (e) => {
  if (!dragging) return;
  dragYaw -= (e.clientX - lastX) * 0.008;
  dragPitch = Math.max(-0.5, Math.min(0.6, dragPitch + (e.clientY - lastY) * (e.pointerType === 'mouse' ? 0.004 : 0.005)));
  lastX = e.clientX; lastY = e.clientY;
});
const endDrag = () => { dragging = false; stage.classList.remove('rb-drag'); };
addEventListener('pointerup', (e) => {
  const wasDown = dragging; endDrag();
  if (!wasDown || e.pointerType !== 'touch' || !inStage()) return;
  const tap = Math.hypot(e.clientX - downX, e.clientY - downY) < 12 && performance.now() - downAt < 450;
  if (!tap) return;
  const onCard = (e.target as Element).closest?.('.rb-card[data-rel="0"]');
  if (onCard || idx === 0) go(1);
});
addEventListener('pointercancel', endDrag);

// ---------- PEGASUS: nanotech name, assembled dot by dot ----------
const nctx = nameCanvas.getContext('2d')!;
type Dot = { x: number; y: number; at: number };
let dots: Dot[] = [], nameBox = { x: 0, y: 0, size: 0, step: 4 }, nameStart = -1, nameDone = false;
const hash = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
function layoutName() {
  const w = nameCanvas.width, h = nameCanvas.height;
  const size = Math.round(Math.min(w * 0.12, h * 0.14));
  const off = document.createElement('canvas'); off.width = w; off.height = h;
  const o = off.getContext('2d')!;
  o.font = `${size}px Anton, Impact, "Arial Narrow", sans-serif`; o.letterSpacing = `${Math.round(size * 0.08)}px`;
  o.textAlign = 'center'; o.textBaseline = 'middle'; o.fillStyle = '#fff';
  const cx = w / 2, cy = h * (w < h ? 0.84 : 0.87);
  o.fillText('PEGASUS', cx, cy);
  const step = Math.max(3, Math.round(size / 34));
  const img = o.getImageData(0, 0, w, h).data;
  const tw = o.measureText('PEGASUS').width;
  const ox = cx - tw * 0.22, oy = cy; // the "tap" point the nanotech spreads from
  const pts: Dot[] = []; let far = 1;
  for (let y = step / 2; y < h; y += step) for (let x = step / 2; x < w; x += step) {
    if (img[((y | 0) * w + (x | 0)) * 4 + 3] > 140) { const d = Math.hypot(x - ox, y - oy); far = Math.max(far, d); pts.push({ x, y, at: d }); }
  }
  pts.forEach((p, i) => (p.at = (p.at / far) * 1.15 + hash(i) * 0.16));
  dots = pts; nameBox = { x: cx, y: cy, size, step };
}
function drawName(t: number) {
  const w = nameCanvas.width, h = nameCanvas.height;
  nctx.clearRect(0, 0, w, h);
  if (t < 0) return;
  const { x, y, size, step } = nameBox;
  const solid = Math.min(1, Math.max(0, (t - 1.45) / 0.45));
  const dotFade = 1 - solid * 0.8;
  for (let i = 0; i < dots.length; i++) {
    const d = dots[i], k = (t - d.at) / 0.22;
    if (k <= 0) continue;
    const a = Math.min(k, 1), flash = k < 1 ? 1 - k : 0, s = step * (0.25 + 0.6 * a);
    nctx.globalAlpha = (0.35 + 0.65 * a) * dotFade + flash * 0.6;
    nctx.fillStyle = flash > 0.3 ? '#FFFFFF' : i % 7 === 0 ? '#D6E4FF' : '#7FA0D6';
    nctx.fillRect(d.x - s / 2, d.y - s / 2, s, s);
  }
  nctx.globalAlpha = 1;
  if (solid <= 0) return;
  nctx.font = `${size}px Anton, Impact, "Arial Narrow", sans-serif`; nctx.letterSpacing = `${Math.round(size * 0.08)}px`;
  nctx.textAlign = 'center'; nctx.textBaseline = 'middle';
  const glitch = t < 2.15 ? 1 - (t - 1.45) / 0.7 : 0;
  if (glitch > 0) { // RGB split + sliced offsets while it locks in
    for (const [col, dx] of [['rgba(127,160,214,.8)', -1], ['rgba(214,228,255,.7)', 1]] as const) {
      nctx.globalAlpha = solid * glitch; nctx.fillStyle = col;
      nctx.fillText('PEGASUS', x + dx * size * 0.03 * glitch * (0.5 + hash(t * 60)), y);
    }
    const band = (hash(Math.floor(t * 30)) * 0.8 + 0.1) * size;
    nctx.save(); nctx.beginPath(); nctx.rect(0, y - size / 2 + band, nameCanvas.width, size * 0.12); nctx.clip();
    nctx.globalAlpha = solid; nctx.fillStyle = '#fff'; nctx.fillText('PEGASUS', x + (hash(t * 90) - 0.5) * size * 0.12 * glitch, y); nctx.restore();
  }
  const g = nctx.createLinearGradient(0, y - size / 2, 0, y + size / 2);
  g.addColorStop(0, '#FFFFFF'); g.addColorStop(0.45, '#DBE6F8'); g.addColorStop(0.5, '#7FA0D6'); g.addColorStop(0.53, '#3D5A8A'); g.addColorStop(1, '#C4D3EE');
  nctx.globalAlpha = solid; nctx.fillStyle = g; nctx.shadowColor = 'rgba(127,160,214,.8)'; nctx.shadowBlur = size * 0.18 * solid;
  nctx.fillText('PEGASUS', x, y);
  nctx.shadowBlur = 0; nctx.globalAlpha = 1;
  if (t > 2.3) nameDone = true;
}

// ---------- sizing ----------
let W = 0, H = 0, DPR = 1;
function resize() {
  const r = stage.getBoundingClientRect();
  const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
  DPR = Math.min(devicePixelRatio || 1, w < 700 ? 1.75 : 2);
  if (w === W && h === H && renderer.getPixelRatio() === DPR) return;
  W = w; H = h;
  renderer.setPixelRatio(DPR); renderer.setSize(w, h, false);
  rt.setSize(Math.round(w * DPR), Math.round(h * DPR));
  post.uniforms.uRes.value.set(Math.round(w * DPR), Math.round(h * DPR));
  camera.aspect = w / h; camera.updateProjectionMatrix();
  nameCanvas.width = Math.round(w * DPR); nameCanvas.height = Math.round(h * DPR);
  layoutName(); nameDone = false;
  if (loadState === 'ready') buildKeys();
}
new ResizeObserver(() => active && resize()).observe(stage);

// ---------- frame ----------
let active = false, raf = 0, last = 0, orbit = 0, revealStart = -1;
const smooth = (x: number) => x * x * (3 - 2 * x);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const tmpT = new Vector3(), camPos = new Vector3();
function angleLerp(a: number, b: number, f: number) { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return a + d * f; }

function frame(now: number) {
  raf = requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
  // the story position eases toward the current card over time: one smooth camera move per card
  p = reduced.matches ? pTarget : p + (pTarget - p) * (1 - Math.exp(-dt * 3.2));
  if (Math.abs(pTarget - p) < 1e-4) p = pTarget;
  const hero = clamp01(1 - p) + clamp01(p - (LAST - 1));
  stage.style.setProperty('--hero', clamp01(1 - p).toFixed(3));
  if (loadState !== 'ready' || !keys.length) return;
  // the site's intro loader covers the page on a fresh visit: start the reveal as its doors open
  const html = document.documentElement;
  if (html.classList.contains('js-load') && !html.classList.contains('intro')) return;

  // reveal timeline (seconds since the model appeared)
  if (revealStart < 0) { revealStart = now; nameStart = -1; }
  const t = reduced.matches ? 99 : (now - revealStart) / 1000;
  post.uniforms.uDots.value = smooth(clamp01(t / 0.6));
  post.uniforms.uGrid.value = clamp01(t / 0.4) * (1 - smooth(clamp01((t - 2.1) / 0.8)));
  post.uniforms.uCell.value = (3.5 + 20.5 * (1 - smooth(clamp01((t - 0.6) / 1.8)))) * DPR;
  post.uniforms.uMix.value = smooth(clamp01((t - 2.0) / 0.9));
  if (nameStart < 0 && t > 2.4) nameStart = now;
  if (!nameDone || dots.length === 0) drawName(reduced.matches ? 99 : nameStart < 0 ? -1 : (now - nameStart) / 1000);

  // camera along the story
  if (!reduced.matches && !dragging) orbit += dt * 0.22 * hero;
  const i = Math.min(Math.floor(p), keys.length - 2), f = smooth(clamp01(p - i));
  const a = keys[i], b = keys[i + 1];
  tmpT.lerpVectors(a.target, b.target, f);
  const yaw = angleLerp(a.yaw, b.yaw, f) + orbit * hero + dragYaw;
  const pitch = Math.max(-0.2, Math.min(1.2, a.pitch + (b.pitch - a.pitch) * f + dragPitch));
  const dist = a.dist + (b.dist - a.dist) * f;
  camPos.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(dist).add(tmpT);
  camera.position.copy(camPos); camera.lookAt(tmpT);
  // cards sit on the left on wide screens and at the bottom on phones: nudge the robot out of their way
  // in the intro the robot sits a little high to leave room for the name underneath
  const shift = a.shift + (b.shift - a.shift) * f, lift = H * 0.07 * clamp01(1 - p);
  if (W > 760) camera.setViewOffset(W, H, -W * 0.17 * shift, lift, W, H); else camera.setViewOffset(W, H, 0, H * 0.16 * shift + lift, W, H);

  // highlight the mechanism for the current card, ghost the rest
  const weight: Record<string, number> = {};
  for (const part of Object.keys(FOCUS)) { // stays lit across all of that part's cards
    const lo = parts.indexOf(part), hi = parts.lastIndexOf(part);
    if (lo < 0) continue;
    const w = clamp01(1 - Math.max(0, lo - p, p - hi) * 1.6);
    for (const g of FOCUS[part]) weight[g] = Math.max(weight[g] ?? 0, w);
  }
  const story = clamp01(Math.min(p, LAST - p) * 1.6); // 0 in hero/outro, 1 between cards
  const pulse = 0.5 + 0.5 * Math.sin(now / 320);
  for (const [name, parts] of groups) {
    const focus = weight[name] ?? 0, ghost = story * (1 - focus);
    for (const { mat, base } of parts) {
      mat.color.copy(base).lerp(BLUE, ghost * 0.7);
      mat.opacity = 1 - ghost * 0.84;
      mat.depthWrite = mat.opacity > 0.97;
      mat.emissive.copy(BLUE).multiplyScalar(focus * (0.12 + 0.16 * pulse) + ghost * 0.18);
    }
  }

  renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, camera);
  renderer.setRenderTarget(null); renderer.render(postScene, postCam);
}

function run() { if (!raf) { last = 0; raf = requestAnimationFrame(frame); } }
function pause() { if (raf) cancelAnimationFrame(raf); raf = 0; }
// Opening the page replays the reveal; switching browser tabs only pauses it.
function open() {
  active = true; resize(); setIdx(0); p = 0;
  if (loadState === 'idle') void load();
  revealStart = -1; nameStart = -1; nameDone = false; orbit = 0; dragYaw = 0; dragPitch = 0;
  drawName(-1);
  void document.fonts.load('100px Anton').then(() => { layoutName(); nameDone = false; }, () => {});
  run();
}
function sync() {
  const on = view.classList.contains('on');
  if (on && !active) open();
  else if (!on && active) { active = false; pause(); }
}
addEventListener('hashchange', () => setTimeout(sync, 0));
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); else if (active) run(); });
sync();
