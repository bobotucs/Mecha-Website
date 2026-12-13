# Mechatronics FTC 13368 — team website

## What's here
- `index.html` — **the whole site, ready to host.** One self-contained file (HTML, CSS, JS, fonts via Google Fonts, images inlined as data URIs). Pages are hash routes: `#home`, `#meet-the-team`, `#our-story`, `#our-programs`, `#meet-the-robot`, `#sponsors`, `#newsletter`, `#donate` (router: the first `<script>` near the end of `<body>`, `views` array).
- `ftc-team-site.original.html` — the site as first received, before any changes (for reference/diffing).
- `holo-build/` — source for the holographic team cards on `#meet-the-team`. Its bundled output is inlined into the HTML between `<!-- holo-cards:start -->` and `<!-- holo-cards:end -->`; **edit the source here, not the minified script in the HTML.**
- `robot/` — the 3D robot on `#meet-the-robot`: `robot.js` (viewer) and `pegasus.glb` (model). `index.html` loads them only when that page is first opened. Built by `robot-build/`.

## Holographic cards (`holo-build/`)
Adapted from the vgpu "holographic-card" example (`npx vgpu examples pull holographic-card`), WebGPU via the `vgpu` npm package.
- `shader.wgsl` — example shader; the vgpu triangle-logo engraving was replaced by a card face texture + foil mask (foil.r = frame, foil.g = photo).
- `renderer.ts` — the example's renderer (pointer, tilt, reduced-motion, dispose), only changed to take the face/foil canvases and render with premultiplied alpha.
- `scene.ts` — uploads the two Canvas2D textures and builds the effect.
- `cards.ts` — draws each card face (Anton + Space Mono, site palette), mounts cards when `#meet-the-team` opens and disposes on leave, runs WebGPU only for cards near the viewport (IntersectionObserver), falls back to a static `<img>` without WebGPU, and the whole-card spring tilt that follows the pointer. Cards start face-down (`drawBack`: logo back); mouse: first hover flips, hovering again enlarges the card and shrinks the rest of its row, no hover = equal sizes; phones: one tap flips + enlarges, tap again or elsewhere to reset.
- `photo.jpg` — default card photo (captains/coaches). Per card: `data-photo="url"`, or `data-photo="none"` for an empty PHOTO box.
- `build.mjs` — esbuild bundle → `cards.js`; `.wgsl` goes through vgpu's own transform (`@vgpu/wgsl/loader-vite`), which vgpu requires.
- `inject.py` — inlines `cards.js` and the card CSS into the HTML (re-runnable).
- `snap/` — test-only: renders the shader offscreen and reads pixels back (headless Chrome can't show WebGPU canvases in screenshots).

Card markup (in the HTML): `<div class="holo" data-name="Name" data-role="Captain"></div>`; optional `data-title`, `data-note`, `data-photo`, `data-focus` (photo crop 0–1, default 0.18).

### Rebuild
```bash
cd holo-build && npm install && node build.mjs && cd .. && python holo-build/inject.py
# (use `python3` instead of `python` on macOS/Linux)
```

## Meet the Robot (`robot-build/`)
Pegasus, in 3D: a dot-matrix reveal that sharpens into the model, an auto-orbit you can drag, the name assembling dot by dot, then scroll cards that fly the camera to the drivetrain, intake and shooter and light each one up.
- `optimize.mjs` — turns the Onshape export (`FULL ASSEMBLY.glb`, ~300 MB, 53M triangles, ~180k draw pieces) into `robot/pegasus.glb` (~5 MB): merges each part's CAD faces, simplifies (heavier for detail repeated many times, like mecanum rollers), bakes everything into one mesh per mechanism group, sharp-edge normals, meshopt compression. Rotates Onshape's Z-up to Y-up.
- `parts-groups.json` — which CAD node belongs to which mechanism (`drivetrain`, `intake`, `transfer`, `shooter`, `chassis`, `electronics`), keyed by the node index in the Onshape export. A part takes the group of its nearest listed ancestor; anything unlisted is `chassis`.
- `robot.ts` — the viewer (three.js): dot-matrix post pass, camera path from the real group positions, highlight/ghosting, nanotech name, drag to spin (sideways on phones so page scrolling still works).
- `build.mjs` — bundles `robot.ts` → `robot/robot.js` and stamps content hashes into the `robot.js` / `pegasus.glb` URLs so a new push is never served stale.

### Rebuild
```bash
cd robot-build && npm install
node --max-old-space-size=8192 optimize.mjs "path/to/FULL ASSEMBLY.glb" parts-groups.json ../robot/pegasus.glb   # only when the CAD changes
node build.mjs
```

## Notes
- No framework, no Tailwind, no build step for the site itself — only the team cards and the 3D robot are bundled.
- Placeholder content still to fill in: card names, member/mentor photos, empty `.slot` boxes on several pages.
