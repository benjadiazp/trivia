# The move to WebGPU

Moved verbatim from `plans/estudio.md` on 2026-12-22 (sections in their
original order; "below" and "above" in them may point to another file:
see the index "Moved sections" in `plans/estudio.md`).

### WebGPU spike (2026-12-09)

Switches (all with `?depurar` to read the profiler):
- `?webgpu`: WebGPURenderer (loaded only then, its own 665 KB chunk; where
  WebGPU is missing the map stays on WebGL). Only the ported parts are drawn:
  the sky, the terrain and the models.
- `?spike`: the same parts on WebGL (models without cards or stand-ins), to
  compare like with like.
- `?nitidez=1.5`: holds the drawing size still (no dynamic resolution, no
  frame skipping on a device found slow).

Ported (`src/app/estudio/mapa/webgpu/`):
- Models (`models.ts`): every copy in storage buffers, sent only when the
  copies change (`set`) or, for the moving ones, their positions each frame.
  Compute passes cull by view and size, choose the level by distance, append
  each copy to its model's list and write the counts into indirect draw
  arguments (`IndirectStorageBufferAttribute` + `setIndirect`: works in
  three r187). Levels load when the GPU asks for them (read back 3 times a
  second). The walking gait (animation.ts `gaitOf`) runs on the GPU too.
- Materials (`materials.ts`): glTF materials as node materials, masonry.ts,
  the bone-texture skinning of animation.ts, the ground of life.ts (photo,
  holes under finer tiles, the painted ground up close with the detail
  pictures, sun, tint), and the sky dome.

Missing for parity: the shared cap per level (the nearest 120 / 1500 /
12000; the level is by distance alone, no difference seen in Jerusalén),
cards and house stand-ins past the last level; on the ground: rivers, surf,
dunes, swaying grass, cloud shadows, the parting of the sea, roads and
borders; stars and moon; and every other layer (water, grass, ground cover,
flora, clouds, birds, towns' blocks, walls, streets and fields, roads,
particles, debris, story pieces, journey lines).

Measured (M-series Mac, 2205×1038, orbiting Jerusalén in the year 30; the
machine shared with other agents, so fps moved ±30 % between runs):
- CPU for the models: 5–13 ms a frame on WebGL, 0.8–1.7 ms on WebGPU. At
  rest WebGL does less (0.2–0.9 ms) than WebGPU (~1 ms).
- CPU to render: 1.2–2.3 ms on WebGL, 2.6–5.2 ms on WebGPU.
- Same triangles and draws on both (±2 %).
- GPU time can't be compared yet: the WebGPU ground is a subset.

### WebGPU port (2026-12-09, after the decision)

Layer by layer, each in TSL under `webgpu/` (one function per effect in
`webgpu/common.ts`: noise, the clouds' density, the trains of waves, the
parting of the sea, shared uniforms and textures), so the GLSL path can be
deleted at parity. The default stays WebGL.

Ported:
- Ground (`webgpu/ground.ts`): everything life.ts and groundDetail.ts draw
  on it: cloud shadows, the waves' light on rivers and lakes, the parting of
  the sea, dunes, ripples, heat shimmer, swaying grass, the painted ground
  up close, borders and roads of the year, the tint of the hour. In life.ts
  the rivers' branch shadows `sea` with 0, which turns off its reflection,
  glint, shallows, whitecaps, breakers and shore surf: the port draws what
  WebGL really shows. The road strips close in draw on both paths.
- Sky dome (`webgpu/sky.ts`): the sky below, in TSL.
- Grass, ground cover and wildflowers (`webgpu/cover.ts`): same placement
  in the vertex stage as WebGL (each copy finds its spot in the patch and
  reads the small height and land maps). Moving it to a compute pass with
  compaction and indirect draws is left for later: the patches are small.
  Node materials flip the normal of a double-sided card's back face, which
  WebGL doesn't show here (the backs went black): these use the geometry's
  normal on both sides.
- Clouds, cirrus and scud, birds (`webgpu/clouds.ts`); the journeys' arcs
  (three's WebGPU Line2 with Line2NodeMaterial); the clouds show in the
  sky's cube map on both paths.
- Particles (`webgpu/vfx.ts`: cards facing the camera from its right and up
  axes, so fog works) and debris (masonry node material, reading the
  instance colour to tell stone from plaster). Still moved on the CPU.
- The block layers (`webgpu/blocks.ts`, cities.ts facade in TSL): the
  symbolic towns; each copy's size in an `aSize` attribute on this path.
- The ground lit by the hour (owner, 2026-12-09; WebGPU only, WebGL as
  it was): terrain.ts paints, on this path, a normal map from the elevation
  data at each map's and tile's resolution (normal x, z, and the relief
  shading it baked into the colours). The shader divides that shading out
  and lights the hills with the sun where it is (the moon at night, a
  story's held sun), the sky's cube map tinting the shadows; with the sun in
  the north-west the map looks as before. Up close the ground pictures are
  a PBR set made in code (grain as albedo, height, a normal from the
  height, roughness per ground, AO from the height), height-blended between
  soil, rock, sand, gravel, grass and scrub, lit through the ground's normal
  bent by the pictures' one, with a little sheen on rock. Cost: one more
  texture read per pixel (the normal map) and one tiny cube read; up close
  no extra reads (the normals ride in the pictures' B and A channels).
- Ported layers are listed in scene.ts (`spikeShown`, or `userData.webgpu`
  for meshes added later), so `?spike` on WebGL draws the same set.

### WebGPU the default (2026-12-10)

The owner asked why WebGPU wasn't the default. What it lacked, and what was
done (each looked at on the production build, side by side with `?webgl`).
**Status**: at parity, but the default stays WebGL (graphics.ts
`GRAPHICS_DEFAULTS.renderer`, one line): measured on a quiet machine
(2026-12-10, "The untimed work found" below) both hold 60 fps at Jerusalén,
but with frames uncapped WebGL is still faster; the code paths and the
Gráficos panel are ready for the switch.

- **Nothing is hidden any more.** The spike's allow-list (`spikeShown`,
  `userData.webgpu`) is gone from scene.ts: a layer someone adds later
  draws on WebGPU too (three converts stock materials; an `onBeforeCompile`
  patch is silently left out, so new materials are still written in TSL).
  `?spike` is gone with it.
- **Renderer choice** (graphics.ts, scene.ts): the default, else `?webgpu` /
  `?webgl` or the user's setting; WebGL wherever there is no
  `navigator.gpu` or no adapter. The adapter is asked
  for while the terrain loads; the WebGPU chunk is downloaded only where it
  can run, and the ground's normal maps are made only for it.
- **Towns** (towns.ts, `ctx.gpu`): walls by `wallNodeMaterial` (masonry in
  metres, the fallen stretches brought to their stub in `positionNode`,
  as cityWallMaterial.ts describes; one per falling town, as before), the
  great buildings by `masonryNodeMaterial(METER, { dressed })` with `aAO`,
  the streets by `streetNodeMaterial` (the soil picture at two sizes; the
  node material multiplies the vertex colour in itself, so the colour node
  must not). The block layers already had `blockNodeMaterial`. All cast and
  receive with `?sombras`.
- **Models** (webgpu/models.ts): cards and house stand-ins past the last
  level, as two more lists per model in the same compute cull (cards baked
  on the WebGPU renderer into a RenderTarget, impostors.ts; a TSL card faces
  the camera and picks the view; stand-ins are boxes with the facade). A
  copy playing its own clip keeps a real level out to the card range. The
  lean (`tilt`: trees on slopes, carts, Gabaón's fallen) now applies. The
  copy's flags (shown, not stretched, has a clip) are packed in `info.w`:
  a compute stage may bind only 8 storage buffers on most devices (Apple
  offers 10), and a ninth broke the cull pass (no houses at all).
- **Camp** (camp.ts `points`): on WebGPU a THREE.Points is one pixel, so the
  hearths' glow and the manna are quads (PointsNodeMaterial, one copy per
  point; webgpu/materials.ts `pointSprites`).
- **Creation**: the barren ground (`storyUniforms.barren`) in the TSL ground.
- **Contact shadows** (contactShadows.ts) are drawn wherever there are no
  shadow maps: WebGL, and WebGPU with `sombras=0` (the default).
- **Empty draws**: three's WebGPU renderer spends CPU on every indirect draw,
  even one whose list is empty (Jerusalén at 1 km: about 200 draws a frame,
  most empty, ~50 µs each on a busy machine, 15-25 ms of "render"). A draw
  empty in the read-backs of the last two seconds is now hidden; the first
  read-back that finds copies in it brings it back (≤ 0.2 s; it asks for
  a frame, and a frame that read nothing back asks for one more 250 ms
  later, so a still map ends with the draws its view needs). Render objects
  went from ~280 to ~106 a frame there.
- **Offline**: the save also stores the chunks the page's scripts load
  later (sw.js `lazyChunks`): the WebGPU renderer's chunks were saved only if
  the map had been opened online first. Checked on the production build
  (port 3042): with the chunks deleted from the cache, "Guardar el estudio"
  puts them back. Without them the map still opens, on WebGL.
- **Gráficos panel** (GraphicsPanel.tsx, gear in the right toolbar, Esc
  closes it): Renderizador (WebGPU / WebGL, reloads), Sombras (Apagadas /
  Normales / Altas, WebGPU only), Oclusión ambiental (with the shadows),
  Nitidez (Automática = dynamic resolution, 1×, 1,5×, 2×), Rendimiento en
  pantalla (the profiler), Restablecer. Saved in localStorage under
  `mapa-graficos`; `?webgpu`, `?webgl`, `?sombras`, `?nitidez`, `?depurar`
  win and are kept out of what is saved. Live where the scene allows
  (`scene.setGraphics`): shadows and AO off and back on at the quality they
  were made with, sharpness, hiding the profiler; a new shadow quality, the
  profiler when it was never made, and the renderer reload. Vegetation
  detail is not offered: the grass and cover patches are sized once, and
  changing them means rebuilding them. Test with `?…` switches, or with
  `Storage.prototype.setItem` stubbed for that key, never the owner's.
- Debug: `window.mapa.chooseJourney(id)` and `goToStep(i)` (with ?depurar).

Side by side (production build, 1470×689, `nitidez=1`, 10:00; screenshots
kept in the agent's scratchpad, not in the repo): Jerusalén 30 E.C. at
250 m and 1 km, and in the lower city at street height; Jericó's walls
fallen; Gabaón steps 4 and 5; Babilonia steps 2 and 5; the camp at Cadés
by night; the creative days 3 and 6; the Gráficos panel. At parity apart
from: the ground lit by the hour on WebGPU (intended; under the creative
days' gloom it reads darker than WebGL's); haze and dust differ slightly.
Not compared yet: walk mode, Salem 1943 up close, Jerusalén 1000 a.E.C.
courts, the Lebanon from 2 km, Capernaúm's fields (Capernaúm itself was
looked at on WebGPU only).

Measured on a **busy** machine (load 6-14, another agent's map tab on
3044 and other servers running; one tab of ours), so only a rough guide,
orbiting, medians of one-second readings:

| View | Path | fps | ms/frame | GPU ms | CPU render ms | CPU models ms | tris |
|---|---|---|---|---|---|---|---|
| Jerusalén street | WebGL | 32 | 31 | 16.6 | 4.0 | 10.2 | 4.6 M |
| Jerusalén street | WebGPU (before hiding empty draws) | 58 | 17 | 1.7 | 13.6 | 1.9 | 5.0 M |
| Jerusalén 1 km | WebGL | 40 | 25 | 21.1 | 3.3 | 11.1 | 3.7 M |
| Jerusalén 1 km | WebGPU (before) | 29 | 34 | 3.2 | 14.8 | 2.1 | 3.8 M |

- WebGPU's GPU time is a fifth of WebGL's and its model picking a fifth of
  the CPU; but three's renderer spends far more CPU per draw, which at 1 km
  made it slower. Hiding the empty draws cuts the draws by more than half;
  it was not measured again on a quiet machine. A second run after it,
  load 18: WebGL street 18 fps / 1 km 18 fps (GPU 26-35 ms), WebGPU
  15 / 17 fps (GPU 2.4-3.2 ms, CPU render 25-38 ms): both swamped by the
  load, WebGPU a little behind, so the default was left on WebGL.
  **To do before deleting WebGL**: measure on an idle machine; if the 1 km
  view is still CPU-bound, look at the per-object uniforms the model draws
  update (`onObjectUpdate`, five per draw) and the terrain's ~50 chunks,
  and add the shared level cap (120 / 1500 / 12000) that WebGL has (the GPU
  path draws up to 5 M triangles at street level).

### WebGPU only (2026-12-11, row 30)

The owner approved deleting the WebGL path: a browser without WebGPU gets a
message instead of the map (BibleMap.tsx: «El mapa en 3D necesita un
navegador reciente: Safari 26 o más nuevo, o Chrome. El resto del sitio
funciona igual en este.»), shown when `navigator.gpu` is missing, or (thrown
by scene.ts as `MapUnsupported`) when there is no adapter or three would
fall back to its WebGL 2 backend. A GPU that never answers gives up after
20 s with «El mapa no pudo preparar los gráficos. Vuelve a cargar la
página.» instead of waiting at «Cargando» (it used to fall back to WebGL
after 10 s).

- Gone: the renderer choice in Gráficos and the «solo WebGPU» marks;
  `renderer` in graphics.ts (SAVED_VERSION 4 drops what older versions
  saved; `?webgl`/`?webgpu` are ignored); `?profundidad-log`; every GLSL
  patch the map drew with (the ground in life.ts and scene.ts's
  holeUnder, the roads', borders' and fields' GLSL, the sky dome, the
  water, the clouds and birds, the facade, masonry's patch,
  cityWallMaterial.ts, the cover, flora, grass, particles and labels'
  shaders); models.ts createModels (the CPU-culled models), impostors'
  WebGL cards, the profiler's WebGL timer queries, the terrain painted
  without normals. bench:mapa measures WebGPU only.
- Kept, as the WebGPU path uses them: the uniforms those modules hold (the
  node materials read them), createMasonryMaterial as a marker material
  for the code-built models, the impostor bake, contact shadows (shadows
  off), the tile cache (its keys unchanged, so saved tiles still load).
- The model workbench (/estudio/mapa/modelos, viewer.ts) still draws with
  WebGL, a development tool: its clip patch moved to viewerAnimation.ts
  (the map no longer loads it); its debris blocks are plain vertex colours
  now that masonry's GLSL is gone. Porting it to WebGPU is open.
- Size: the map page's first load is unchanged (969 kB of scripts; the
  map's code loads after). What the map loads in all (Chrome's resource
  entries after it settled): 35 → 36 files, 4391 → 3926 kB (−465 kB),
  1791 → 1670 kB gzipped. All static JS 5095 → 4961 kB (brotli 1279 →
  1237 kB). three.module.js (the WebGL renderer, 348 kB) is now only in
  the workbench's chunk. three/webgpu still carries three's WebGL 2
  backend (createRenderer refuses it).
- Checked: same-pose sweep of 16 poses against production a2bdd30 on the
  Mac and the phone proxy (shots and logs in ~/trivia-research-cache/shots/webgpu-only/, look.mjs): differences only where
  row 48 changes the light on the Mac (Jerusalén at 1 km also had its
  fields drawn in one shot and not yet in the other); the phone the same
  within 1-4 % of pixels; 0 page errors (two «post.warm: still
  compiling after 3000 ms» warnings on the Mac at load ~7, frames going
  on). The message shown with `navigator.gpu` removed before the page's
  scripts, no canvas, no page errors.
- Benches at 97017d7 (load 5-7, noted as near the floor; the Mac's
  default set stopped after 6 scenarios at the 20-minute cap, so
  bench/baseline.json was NOT re-saved): Mac default scenarios all 60 fps
  except babilonia-539 58.7, longest frame 0; phone proxy 46-60 fps
  (jerusalen-1000-patios 46, calle 49). First minute: Mac first picture
  2.6 s cold / 2.0 s warm, no frame > 100 ms; phone 5.0 / 4.3 s, one
  133 ms frame. Hitches on the Mac: storm 17, cine 117, year 150, new-era
  133, fly 83, lago 133 ms.
- **The story hitch, settled** (2026-12-11, ddedd65). A/B on the same
  machine (`--hitch story`, load 4-7, `--wait-quiet --quiet 7`): production
  a2bdd30 made 17-23 pipelines in the story's frames, b68b6a8 (row 48
  alone) 28, main before this fix 18 (+2 by a warm). So the «30 against
  22» above was row 48's mirror (b68b6a8's extra 10 were its own target's
  pipelines, which 6884ae6's `renderAsync` and the idle mirror warm had
  already taken out); the rest are made on production too: Babilonia's
  hall (stock MeshBasic ×3) and river (×4, its water now the mirror's
  Lambert), the people's models (MeshStandardNode ×5), the flora, grass
  and stones (MeshLambertNode ×5, hidden at 1 km), a mask (1). Not new.
  - Fixed anyway: `story.kit()` (the sea's walls and pillar, Gabaón,
    Babilonia's hall and troops, the tales' objects) and the flora, grass
    and stones are warmed unheld in idle time after the first warm
    (`warmLater`); while a story runs, its own flights and shots no longer
    count as steering in `warmNewDraws`, so the draws it brings (its
    people's models, the year's towns, and Babilonia's river, now watched)
    wait hidden for their warm, at most `WARM_DRAWS_FOR` (draw warm in the
    action: 91-94 draws in 19-24 batches, none timed out, none shown
    unwarmed). There is no title card to warm behind: step 0 plays as the
    journey is chosen, so the idle warm is what covers it.
  - After, Mac (interleaved with a2bdd30, 3 rounds, longest ms / frames
    over 100 ms / made in a frame): this build 167/3/3, 150/1/3, 133/2/3,
    167/2/3; a2bdd30 150/1/22, 117/2/23, 133/1/22. Phone proxy (2+2
    rounds): this build 233/4/3, 517/12/5 (load rising to 8.5), 217/5/1,
    217/5/3; a2bdd30 350/6/22, 333/11/20, 367/10/18, 350/6/21. Phone
    better; Mac the same within the noise (±50 ms between runs of one
    build), the step change (`goToStep(2)`, 4 s in) 133-167 ms here
    against 67-83 on a2bdd30, whose longest frames fall elsewhere: profiled
    (MAP_PROFILE builds), that frame's extra ~40-70 ms is the scene pass
    drawing about twice the objects (the mirror over Babilonia's river
    starting, its first draws), and the farmland's mask (its raster seen
    at 20-35 ms in that frame on both builds; instrumented, two rows of a
    small parcel once took 16 ms: the thread stalled, not the raster's
    work). With
    `reflejos=0` the step change was 83 ms twice; with the mirror 67-167.
  - Same-pose story steps against a2bdd30 (look.mjs; Gabaón 3, Babilonia
    2, Elías 1, Jesús 7 on the lake, the Éxodo's camp 7, each seeked to
    6 s; and the Babilonia flight at 2.5 and 5.5 s): Mac 0.2-1.9 % of
    pixels visibly different at the steps, phone 0.4-1.3 % (Gabaón's
    sky 8 %: its clouds moving); 0 page errors on both. The flight shots
    differ by where the flight is (its timing varies run to run on either
    build: a second run of this one matched a2bdd30's frame); nothing
    missing once the step plays.
  - **Lake flight** (`lago`, interleaved with a2bdd30, 3 rounds, load
    4-7): this build 100, 100, 117 ms longest (0-2 frames over 100 ms);
    a2bdd30 67, 83, 100 (none). Profiled (MAP_PROFILE, one run each), no
    single new hitch: the extra is row 48's per-frame cost spread over the
    flight (the mirror's `renderAsync` ~160 ms over the 7 s, its warms'
    node builds ~+120 ms, more node updates per draw) plus the towns'
    rebuild restarting on streamed tiles (9-18 restarts on both builds,
    the same code). Left as row 48's price; `reflejos=0` takes the
    mirror's part away.
  - **Final, on the merged build** (563d413: this work plus the static
    export, served by `wrangler dev`), machine quiet (load 3-5),
    interleaved with a2bdd30 (`next start`), longest ms / frames over
    50 ms / made in a frame: story, Mac, this build 100/1/3, 67/1/3;
    a2bdd30 83/2/22, 67/2/23. Story, phone proxy: this build 317/14/6,
    200/16/5; a2bdd30 183/13/19, 200/13/19 (the longest on both the frame
    ~130 ms after the journey is chosen, year change and flight start).
    Lake: this build 83/1, 83/6; a2bdd30 83/8, 183/3. At this load the
    story and the lake are at production's level; the 30-50 ms gaps seen
    at load 5-7 above did not show.
  - `bench/baseline.json` re-saved on 563d413 (runs 2, all 14 default
    scenarios in three parts merged, WebGPU only, load 3-7): 59.9-60 fps
    everywhere, p95 16.7-16.8 ms, longest frame 0; year rounds flat
    (709-760 MB GPU, heap after a collection ~850-866 MB); `arrastre`
    peak heap 1081-1112 MB.
  - `bench/baseline-baja.json` re-saved on 563d413 (`--memoria baja`,
    runs 1, all 14 scenarios in two parts, load 4-7): 59.8-60.1 fps
    everywhere; year rounds flat at 395 MB GPU, heap after a collection
    ~578 MB. `baseline-uncapped.json` NOT re-saved: the run (load 6-15,
    other projects' ffmpeg) was marked noisy, cut at its 20 minutes, and 2
    of its 10 pages never drew: «El mapa no pudo preparar los gráficos»
    (no adapter answer within 20 s): 4 of 10 pages in a first uncapped
    attempt (on the pre-merge build, load 6-23) and 2 of 10 in this one,
    never in the 60+ capped runs today. Seen only with Chrome's
    `--disable-gpu-vsync --disable-frame-rate-limit` under load; older
    notes (the row 48 ablation) had such pages fall back to WebGL, which
    no longer exists. **Open, for the owner**: a WebGPU-only risk (an
    adapter that never answers leaves the message), not proven to be the
    bench's alone; worth watching on a busy iPad.
  - First minute on 0c36c0e (the idle warm of the stories' objects and
    plants included): Mac first picture 1.22 s cold / 1.00 s warm, no
    frame over 100 ms after it, one 287 ms frame before it (the page's
    load); phone proxy 2.71 / 2.59 s, no frame over 100 ms (longest 67 /
    83 ms; 97017d7 had one 133 ms frame); no «still compiling» warnings.
    Hitches `cine` and `gabaon` (stories, after the warmNewDraws change):
    longest 50 ms each, 5 pipelines made in a frame, draw warm 50-51 draws
    in 19-22 batches, none timed out, no page errors.
  - What is still made in a story's frame (3-6): a hidden MeshBasicNode
    quad in the scene (ids 74-76, two formats), a terrain batch on the
    phone, and an rg8unorm mask; the same on a2bdd30.

  - **Benches on Chrome for Testing** (2026-12-12). A headless copy of
    /Applications/Google Chrome.app made macOS take Chrome for open, so the
    owner's own Chrome would not start while a bench ran. Every automated
    launch (bench-map.mjs, heap.mjs, the perf tools, bake-cards.mjs) now
    goes through `chrome.mjs` `chromePath()`: `$BENCH_CHROME`, else the
    newest Chrome for Testing in `~/.cache/chrome-for-testing`
    (`npm run bench:chrome` installs or updates it), else an error; the
    owner's bundle is refused. Chrome for Testing 159.0.8154.59 (the
    owner's is 159.0.8154.58): WebGPU works headless, adapter
    `apple metal-3`. While a bench ran, its Chrome's whole process tree was
    Chrome for Testing and no process of the owner's bundle had a bench
    profile. Capped `--quick` (profiler on): the old Chrome at load 3.2,
    1 km and storm 60 fps, 0 % over 20 ms, render 2.3 / 3.0 ms; Chrome for
    Testing at load 2.4-2.7 (two runs), both 60.1 fps, 0 % over 20 ms,
    render 2.1 ms. GPU ms swing run to run on both (1 km 26-37, storm
    25-63). Earlier Chrome for Testing runs at load 5-15 had 1 km at
    57-58 fps (3-4 % of frames over 20 ms). One capped page (1 km, the
    first of a fresh Chrome, load 4.2) hung past `--scenario-minutes`:
    1 hang in 10 capped profiler pages on Chrome for Testing, against
    none in 60+ on the old Chrome; a failed scenario now records its step
    and what the page showed, to tell next time. The 27 uncapped pages
    ran without the profiler, so they don't speak to it.
  - `bench/baseline-uncapped.json` re-saved on Chrome for Testing (app as
    758800e; 5 scenarios × runs 2, `--no-profiler --warm 15 --secs 8`,
    one invocation per page, each started at load < 7, none noisy): 1 km
    95-127 fps, street 81-95, Mediterranean 160-161, storm 108-138, story
    166-176. «El mapa no pudo preparar los gráficos» did not appear in any
    of the 27 uncapped pages on Chrome for Testing (load 3-50), so the open
    WebGPU risk above was not reproduced here. A first pass taken while
    other projects' tests ran (load up to 50) was thrown away. Uncapped,
    the bench's own Chrome takes ~4 cores, so the load rises 2-5 during
    each page. The two runs differ by 15-30 % (1 km 127 against 95 fps):
    a loose gate.
