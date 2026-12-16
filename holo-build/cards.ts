import { createRenderer } from './renderer';
import defaultPhoto from './photo.jpg';

// Card face is authored in the example's 1024 x 1456 artwork space, uploaded at 720 x 1024.
const W = 1024, H = 1456, OUT_W = 720, OUT_H = 1024;
const C = { bg: '#080F24', surface: '#0E1838', card: '#121F45', navy2: '#3D5A8A', blue: '#7FA0D6', white: '#FFFFFF', grey: '#9AA4B8', line: '#26366A' };
const DISPLAY = 'Anton, Impact, "Arial Narrow", sans-serif';
const MONO = '"Space Mono", ui-monospace, Menlo, monospace';

type Ctx = CanvasRenderingContext2D;
const RED = '#f00', GREEN = '#0f0', BLACK = '#000';

export function canvas2d() {
  const c = document.createElement('canvas');
  c.width = OUT_W; c.height = OUT_H;
  const ctx = c.getContext('2d')!;
  ctx.scale(OUT_W / W, OUT_H / H);
  return { c, ctx };
}

function foilGradient(ctx: Ctx, x0: number, y0: number, x1: number, y1: number) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, '#A9C0EA'); g.addColorStop(0.35, '#5F7FB8');
  g.addColorStop(0.62, '#B4C8EE'); g.addColorStop(1, C.navy2);
  return g;
}

/** Slanted name plate, echoing the site's angled section edges. */
function plate(ctx: Ctx, x: number, y: number, w: number, h: number, fill: string | CanvasGradient) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(x + 12, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w - 12, y + h); ctx.lineTo(x, y + h);
  ctx.closePath(); ctx.fill();
}

function tag(ctx: Ctx, text: string, x: number, y: number) {
  ctx.font = `700 26px ${MONO}`;
  ctx.letterSpacing = '6px';
  const w = ctx.measureText(text).width + 44;
  plate(ctx, x, y, w, 42, C.blue);
  ctx.fillStyle = C.bg; ctx.textBaseline = 'middle';
  ctx.fillText(text, x + 22, y + 22);
  ctx.letterSpacing = '0px'; ctx.textBaseline = 'alphabetic';
}

/** Largest font size (down to min) at which text fits maxWidth. */
function fit(ctx: Ctx, text: string, family: string, size: number, maxWidth: number, min = 28) {
  for (; size > min; size -= 2) {
    ctx.font = `${size}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth) break;
  }
  return size;
}

function cover(ctx: Ctx, img: HTMLImageElement, x: number, y: number, w: number, h: number, focusY: number) {
  const s = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const sw = w / s, sh = h / s;
  const sx = (img.naturalWidth - sw) / 2, sy = (img.naturalHeight - sh) * focusY;
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

export interface CardData { name: string; role: string; title: string; note: string; index: string; focusY: number }

export function drawCard(face: Ctx, foil: Ctx, d: CardData, img: HTMLImageElement | null) {
  // Holographic frame (foil.r) around a printed navy panel.
  face.fillStyle = foilGradient(face, 0, 0, W, H); face.fillRect(0, 0, W, H);
  foil.fillStyle = RED; foil.fillRect(0, 0, W, H);
  const panel = face.createLinearGradient(0, 36, 0, H - 36);
  panel.addColorStop(0, C.card); panel.addColorStop(1, C.surface);
  face.fillStyle = panel; face.beginPath(); face.roundRect(36, 36, W - 72, H - 72, 28); face.fill();
  foil.fillStyle = BLACK; foil.beginPath(); foil.roundRect(36, 36, W - 72, H - 72, 28); foil.fill();

  // Header: role tag, name, team number.
  tag(face, d.role.toUpperCase(), 64, 60);
  face.textAlign = 'right'; face.fillStyle = C.white; face.font = `64px ${DISPLAY}`;
  face.fillText('13368', 960, 178);
  const numW = face.measureText('13368').width;
  face.fillStyle = C.blue; face.font = `700 24px ${MONO}`;
  face.fillText('FTC', 960 - numW - 14, 170);
  face.textAlign = 'left';
  fit(face, d.name, DISPLAY, 84, 960 - numW - 90 - 64);
  face.fillStyle = C.white; face.fillText(d.name, 64, 178);

  // Art window: foil border, photo inside (foil.g).
  face.fillStyle = foilGradient(face, 56, 204, 968, 868); face.beginPath(); face.roundRect(56, 204, 912, 664, 10); face.fill();
  foil.fillStyle = RED; foil.fillRect(56, 204, 912, 664);
  if (img) cover(face, img, 68, 216, 888, 640, d.focusY); // team/*.jpg are pre-cropped to this 888:640 window around each face
  else {
    face.fillStyle = C.bg; face.fillRect(68, 216, 888, 640);
    face.fillStyle = C.navy2; face.font = `700 28px ${MONO}`; face.textAlign = 'center';
    face.fillText('PHOTO', 512, 546); face.textAlign = 'left';
  }
  const shade = face.createLinearGradient(0, 700, 0, 856);
  shade.addColorStop(0, 'rgba(8,15,36,0)'); shade.addColorStop(1, 'rgba(8,15,36,.45)');
  face.fillStyle = shade; face.fillRect(68, 700, 888, 156);
  foil.fillStyle = GREEN; foil.fillRect(68, 216, 888, 640);

  // Info strip under the art.
  plate(face, 96, 886, 832, 46, C.line);
  face.fillStyle = C.grey; face.font = `700 22px ${MONO}`; face.letterSpacing = '4px'; face.textAlign = 'center';
  face.fillText('MECHATRONICS // FTC TEAM 13368', 512, 917);
  face.letterSpacing = '0px'; face.textAlign = 'left';

  // Role box.
  tag(face, 'ROLE', 64, 972);
  fit(face, d.title.toUpperCase(), DISPLAY, 68, 896);
  face.fillStyle = C.white; face.fillText(d.title.toUpperCase(), 64, 1094);
  face.fillStyle = C.grey; fit(face, d.note, MONO, 24, 896, 16); face.fillText(d.note, 64, 1146);
  face.fillStyle = C.line; face.fillRect(64, 1188, 896, 3);

  // Stat row.
  const stats: [string, string][] = [['Team', '13368'], ['Program', 'FTC'], ['Card', d.index]];
  stats.forEach(([label, value], i) => {
    const x = 64 + i * 310;
    if (i) { face.fillStyle = C.line; face.fillRect(x - 26, 1222, 3, 110); }
    face.fillStyle = C.grey; face.font = `700 20px ${MONO}`; face.letterSpacing = '4px';
    face.fillText(label.toUpperCase(), x, 1250); face.letterSpacing = '0px';
    face.fillStyle = C.white; face.font = `56px ${DISPLAY}`; face.fillText(value, x, 1318);
  });

  face.fillStyle = C.navy2; face.font = `700 18px ${MONO}`; face.letterSpacing = '3px';
  face.fillText('© 2026 MECHATRONICS', 64, 1392);
  face.textAlign = 'right'; face.fillText('HOLO EDITION', 960, 1392);
  face.textAlign = 'left'; face.letterSpacing = '0px';
}

/** Card back: same foil frame, site grid + speed lines, the team logo glowing in the middle. */
export function drawBack(ctx: Ctx, logo: HTMLImageElement | null) {
  ctx.fillStyle = foilGradient(ctx, 0, 0, W, H); ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(36, 36, W - 72, H - 72, 28); ctx.clip();
  const bg = ctx.createRadialGradient(W / 2, H * 0.42, 40, W / 2, H * 0.42, H * 0.75);
  bg.addColorStop(0, '#1B2E66'); bg.addColorStop(0.55, C.surface); bg.addColorStop(1, C.bg);
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(38,54,106,.75)'; ctx.lineWidth = 2; // grid
  for (let x = 36; x < W; x += 64) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  for (let y = 36; y < H; y += 64) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  ctx.strokeStyle = 'rgba(127,160,214,.07)'; ctx.lineWidth = 6; // speed lines
  for (let x = -H; x < W + H; x += 48) { ctx.beginPath(); ctx.moveTo(x, H); ctx.lineTo(x + H * 0.47, 0); ctx.stroke(); }
  ctx.fillStyle = C.navy2; // plus marks
  for (let x = 132; x < W; x += 192) for (let y = 132; y < H; y += 192) { ctx.fillRect(x - 9, y - 1.5, 18, 3); ctx.fillRect(x - 1.5, y - 9, 3, 18); }
  ctx.font = `360px ${DISPLAY}`; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(61,90,138,.55)'; // ghost number
  ctx.strokeText('13368', W / 2, 1120);
  ctx.restore();
  ctx.strokeStyle = C.navy2; ctx.lineWidth = 6; // corner brackets
  for (const [x, y, dx, dy] of [[84, 84, 1, 1], [W - 84, 84, -1, 1], [84, H - 84, 1, -1], [W - 84, H - 84, -1, -1]]) {
    ctx.beginPath(); ctx.moveTo(x, y + 70 * dy); ctx.lineTo(x, y); ctx.lineTo(x + 70 * dx, y); ctx.stroke();
  }
  tag(ctx, 'FTC', 112, 116);
  ctx.textAlign = 'right'; ctx.fillStyle = C.white; ctx.font = `58px ${DISPLAY}`; ctx.fillText('13368', 912, 158); ctx.textAlign = 'left';
  if (logo) {
    const lw = 800, lh = lw * logo.naturalHeight / logo.naturalWidth;
    ctx.save(); ctx.shadowColor = 'rgba(127,160,214,.9)'; ctx.shadowBlur = 60;
    ctx.drawImage(logo, (W - lw) / 2, 560 - lh / 2, lw, lh); ctx.restore();
  }
  ctx.textAlign = 'center'; ctx.fillStyle = C.white;
  fit(ctx, 'MECHATRONICS', DISPLAY, 132, 800); ctx.letterSpacing = '6px'; ctx.fillText('MECHATRONICS', W / 2, 960); ctx.letterSpacing = '0px';
  ctx.font = `700 28px ${MONO}`; ctx.letterSpacing = '10px'; ctx.fillStyle = C.blue;
  ctx.fillText('FTC // TEAM 13368', W / 2, 1024);
  ctx.font = `700 20px ${MONO}`; ctx.letterSpacing = '4px'; ctx.fillStyle = C.navy2;
  ctx.fillText('HOVER TO REVEAL', W / 2, 1370);
  ctx.letterSpacing = '0px'; ctx.textAlign = 'left';
}

/** The site logo is a data URI in the --logo CSS variable. */
function logoSrc() {
  const v = getComputedStyle(document.documentElement).getPropertyValue('--logo');
  return /url\((['"]?)(.*?)\1\)/.exec(v)?.[2] ?? '';
}

export async function loadImage(src: string) {
  const img = new Image();
  img.src = src;
  try { await img.decode(); return img; } catch { return null; }
}

let live: { dispose(): void }[] = [];
let token = 0;
let active = false;

async function mount() {
  const t = ++token;
  await Promise.all([document.fonts.load(`64px Anton`), document.fonts.load(`700 24px "Space Mono"`)]).catch(() => {});
  const cards = [...document.querySelectorAll<HTMLElement>('[data-view="meet-the-team"] .holo')];
  const logo = await loadImage(logoSrc());
  if (t !== token) return;
  const backArt = canvas2d(); drawBack(backArt.ctx, logo);
  const backUrl = backArt.c.toDataURL('image/png');
  focused = null;
  for (const [i, el] of cards.entries()) {
    const ds = el.dataset;
    const d: CardData = {
      name: ds.name || 'Name', role: ds.role || 'Member', title: ds.title || ds.role || 'Member',
      note: ds.note || 'The Young Women’s Leadership School of Astoria',
      index: `${String(i + 1).padStart(2, '0')}/${String(cards.length).padStart(2, '0')}`,
      focusY: ds.focus ? parseFloat(ds.focus) : 0.18,
    };
    const img = ds.photo === 'none' ? null : await loadImage(ds.photo || defaultPhoto);
    if (t !== token) return;
    const face = canvas2d(), foil = canvas2d();
    drawCard(face.ctx, foil.ctx, d, img);

    const label = `${d.name}, ${d.title}. Mechatronics FTC team 13368 trading card; move the pointer over it to reveal its holographic foil.`;
    const still = document.createElement('img');
    still.className = 'holo-img'; still.alt = label; still.src = face.c.toDataURL('image/png');
    // Every visit starts face-down: the first hover flips the card (.up), later hovers enlarge it.
    const back = document.createElement('div'); back.className = 'holo-back';
    const backImg = document.createElement('img'); backImg.alt = ''; backImg.src = backUrl; back.append(backImg);
    const flip = document.createElement('div'); flip.className = 'holo-flip'; flip.append(still, back);
    el.replaceChildren(flip);
    el.classList.remove('up', 'big'); el.style.transform = ''; tilts.delete(el);
    el.tabIndex = 0;

    faces.set(el, { face: face.c, foil: foil.c });
  }
  // Phones (no hover): a card flips by itself once it is wholly on screen while scrolling.
  if (t === token && matchMedia('(hover: none)').matches) {
    const reveal = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.intersectionRatio >= 0.98) { e.target.classList.add('up'); reveal.unobserve(e.target); }
    }, { threshold: [0.98, 1] });
    for (const el of faces.keys()) reveal.observe(el);
    live.push({ dispose() { reveal.disconnect(); } });
  }
  if (t !== token || !('gpu' in navigator)) return; // no WebGPU: the printed cards stay.
  // One GPU device per card is heavy, so only cards near the viewport run their renderer.
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) (e.isIntersecting ? start : stop)(e.target as HTMLElement);
  }, { rootMargin: '200px' });
  for (const el of faces.keys()) io.observe(el);
  live.push({ dispose() { io.disconnect(); for (const el of [...running.keys()]) stop(el); faces.clear(); } });
}

const faces = new Map<HTMLElement, { face: HTMLCanvasElement; foil: HTMLCanvasElement }>();
const running = new Map<HTMLElement, () => void>();

function start(el: HTMLElement) {
  const art = faces.get(el);
  if (!art || running.has(el)) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'holo-gl'; canvas.setAttribute('aria-hidden', 'true');
  (el.querySelector('.holo-flip') ?? el).append(canvas);
  let mounted = true;
  const renderer = createRenderer(canvas, art.face, art.foil);
  void renderer.ready.then(() => { if (mounted) el.classList.add('gl'); }, (cause: unknown) => {
    if (!mounted) return;
    console.warn('Holographic card unavailable, showing printed card:', cause);
    canvas.remove();
  });
  running.set(el, () => { mounted = false; renderer.dispose(); el.classList.remove('gl'); canvas.remove(); });
}

function stop(el: HTMLElement) {
  running.get(el)?.();
  running.delete(el);
}

function unmount() {
  token++;
  active = false;
  live.forEach((r) => r.dispose());
  live = [];
}

function sync() {
  if (location.hash !== '#meet-the-team') unmount();
  else if (!active) { active = true; void mount(); }
}
window.addEventListener('hashchange', sync);
window.addEventListener('pagehide', unmount);
window.addEventListener('pageshow', sync);
sync();

// Whole-card "play with it" motion: the card springs after the pointer (drift, 3D tilt, lift).
// Runs regardless of reduced-motion because it only moves while the user moves it.
// Mouse: a face-down card flips on its first hover; hovering it again enlarges it and shrinks the
// rest of its row; with no card hovered the row returns to equal sizes.
// Touch (phones): cards flip as they scroll fully into view; a tap enlarges, tap again or elsewhere to even them out.
type Tilt = { x: number; y: number; tx: number; ty: number; s: number; ts: number };
const tilts = new Map<HTMLElement, Tilt>();
let raf = 0;
let focused: HTMLElement | null = null;
const SMALL = 0.86;
const big = () => (matchMedia('(max-width: 760px)').matches ? 1.25 : 1.5);
function animate() {
  raf = 0;
  let moving = false;
  for (const [el, t] of tilts) {
    t.x += (t.tx - t.x) * 0.18; t.y += (t.ty - t.y) * 0.18; t.s += (t.ts - t.s) * 0.18;
    const settled = Math.abs(t.tx - t.x) + Math.abs(t.ty - t.y) + Math.abs(t.ts - t.s) < 0.002;
    if (settled) { t.x = t.tx; t.y = t.ty; t.s = t.ts; } else moving = true;
    if (settled && t.ts === 1 && !t.tx && !t.ty) { tilts.delete(el); el.style.transform = ''; el.classList.remove('tilting'); continue; }
    el.style.transform = `perspective(800px) translate(${t.x * 28}px, ${t.y * 22}px) rotateY(${t.x * 20}deg) rotateX(${-t.y * 16}deg) scale(${t.s})`;
  }
  if (moving) raf = requestAnimationFrame(animate);
}
function aim(el: HTMLElement, tx: number, ty: number, ts: number) {
  const t = tilts.get(el) ?? { x: 0, y: 0, tx: 0, ty: 0, s: 1, ts: 1 };
  t.tx = tx; t.ty = ty; t.ts = ts;
  tilts.set(el, t);
  el.classList.add('tilting');
  if (!raf) raf = requestAnimationFrame(animate);
}
/** Resting size of a card given which card (if any) is enlarged. */
function size(el: HTMLElement) {
  if (!focused || focused.parentElement !== el.parentElement) return 1;
  return el === focused ? big() : SMALL;
}
function focus(el: HTMLElement | null) {
  const rows = new Set([focused, el].map((x) => x?.parentElement).filter(Boolean) as HTMLElement[]);
  focused = el;
  for (const row of rows) for (const c of row.querySelectorAll<HTMLElement>(':scope > .holo')) {
    c.classList.toggle('big', c === el);
    const t = tilts.get(c);
    aim(c, t?.tx ?? 0, t?.ty ?? 0, size(c));
  }
}
const card = (e: Event) => (e.target as Element).closest?.<HTMLElement>('.holo') ?? null;
document.addEventListener('pointerover', (e) => {
  const el = card(e);
  if (!el || e.pointerType === 'touch' || el.contains(e.relatedTarget as Node | null)) return;
  if (!el.classList.contains('up')) el.classList.add('up'); // first hover: flip over
  else focus(el); // hover again: enlarge
});
document.addEventListener('pointermove', (e) => {
  const el = card(e);
  if (!el) return;
  const r = el.getBoundingClientRect();
  const nx = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1));
  const ny = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1));
  aim(el, nx, ny, el === focused ? size(el) : size(el) * 1.06);
}, { passive: true });
const release = (e: PointerEvent) => {
  const el = card(e);
  if (!el || (e.type === 'pointerout' && el.contains(e.relatedTarget as Node | null))) return;
  if (e.pointerType !== 'touch' && focused === el) focus(null); // mouse left: back to equal sizes
  aim(el, 0, 0, size(el));
};
document.addEventListener('pointerout', release);
document.addEventListener('pointercancel', release);
function toggle(el: HTMLElement | null) {
  if (!el) { if (focused) focus(null); return; }
  el.classList.add('up'); // a tap on a face-down card flips and enlarges it at once
  focus(focused === el ? null : el);
}
let lastPointer = 'mouse';
document.addEventListener('pointerdown', (e) => { lastPointer = e.pointerType; }, { passive: true });
document.addEventListener('click', (e) => { if (lastPointer === 'touch') toggle(card(e)); });
document.addEventListener('keydown', (e) => {
  const el = card(e);
  if (el && e.target === el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggle(el); }
  else if (e.key === 'Escape' && focused) focus(null);
});
document.addEventListener('focusin', (e) => { const el = card(e); if (el) el.classList.add('up'); }); // keyboard: focus flips
