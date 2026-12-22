# Bible map: performance assessment (2026-12-10)

Owner's ask: "I'd like the richer look, but definitely needs more
optimization ... a full assessment on performance to identify where we could
make it look faster while preserving the quality." Then: implement every
technique found, small gains included (other devices may notice them), in
work packages that can run in parallel. Targets: the M5 MacBook, the M4 iPads
(full memory budget) and the iPhone 17 (low budget), all at 60 Hz.

This file is the plan for that work. `plans/estudio/` keeps the history
(row 45 in `plans/estudio.md`; "WebGPU the default" in rendering-webgpu.md,
"Bakes, shadows and AO" in rendering-light.md, "Post-processing" in
post-processing.md)
and points here.

## In plain words (for the owner)

- **"It freezes at times, especially right after loading" (owner, first
  item).** Measured: in the first 10 seconds after opening, the map is
  frozen for about **8 of them**, in ~28 stalls. After that a still or
  turning camera runs smoothly. A second visit (warm cache) is the same, so
  it is not downloading: it is work done in big lumps on the main thread.
  The lumps are:
  - the towns being built: each town is one lump, Jerusalén's ~0.4–0.7 s,
    3 s in all;
  - the first picture: preparing ~40 graphics recipes and uploading ~100 MB
    of road maps and ground pictures at once, 1.0–1.3 s;
  - two setup steps before that, 0.6 and 0.8 s;
  - the far-away "cards" being drawn, 0.15–0.4 s each.

  The same kind of lump comes back the first time you start a storm, a
  story or a flight to a new place, 1–2.7 s. Every one of these can be cut
  into pieces of a few milliseconds, moved off the main thread, or prepared
  in advance behind the first picture. That is **work package 0**, done
  first.
- **The biggest waste was memory, not speed.** At Jerusalén the map holds
  about 740 MB of pictures on the graphics chip. Almost 40 % of it was the
  little "cards" that stand in for far-away trees, houses and people: each
  kept a scratch buffer it only needed while it was being made. That scratch
  is now shared (about **120 MB less**, already done). The next largest
  are the road maps (100 MB of mostly empty picture) and the cards
  themselves (160 MB). Both can shrink by two thirds or more with no visible
  change. Compressing the models' pictures the way games do (KTX2) is the
  other big step. Together that is roughly **half the graphics memory**.
  The iPhone needs exactly this. The iPads get room for more detail.
- **What you feel as slowness is mostly freezes, not a low frame rate.**
  Starting a story, a storm, a flight to another town or a year change
  freezes the picture for 1–2.7 s. The causes are known:
  - the graphics chip preparing hundreds of new "recipes" (pipelines) on
    first use;
  - the towns being regrounded and replanted in one go when finer ground
    arrives;
  - the roads being repainted onto two huge pictures.

  All three can be prepared ahead or spread over many frames.
- **Moving the camera**, the main costs are three.js's own work per draw
  (5–10 ms of the processor a frame) and a few of our loops that run every
  frame although nothing changed:
  - the contact shadows walk every model copy on the map, about 1–2 ms;
  - the model copies that move are copied out again, making garbage the
    browser then has to collect (36–56 MB a second);
  - the place names are re-sorted every frame.

  Each fix is small, and together they give back about a third of the frame.
- **Loading**: the first picture comes ~4.4 s after opening, even on a fast
  connection. One 2 s block happens before anything shows. Some data is
  downloaded that the map doesn't need at first: all 3,000 people of the
  genealogy and the list of voice clips. The models were also checked with
  the server again on every visit. That last part is fixed now: they are
  kept for good, since their names change when they do.
- **One measuring bug found**: the profiler's GPU time on WebGPU read about
  4× too low. This is fixed. Part of the old "WebGPU uses a quarter of
  WebGL's GPU time" came from it, so the GPU budget is tighter than the
  plan thought.
- **Quality**: nothing below makes the picture worse. Lowering the
  resolution with TRAA upsampling, and the cheaper ETC1S compression for
  colour pictures, are marked "minor" (to be compared by eye). Everything
  else is "none".

## How it was measured, and how far to trust it

- Production build of local `main` (82bad25, with post-processing) plus the
  fixes below. 1470×745 at 1× (`nitidez=1`), WebGPU, year 30 unless said.
  The bench's own headless Chrome; tools in `scripts/bench-map/perf/` (committed
  with this plan; package 0 folds them into `bench:mapa`):
  - `probe.mjs`: per-pass GPU timestamps, CPU time per drawn object, JS
    sampling profile, allocation sampling, every GPU texture and buffer
    created (wrapping `GPUDevice`), pipelines compiled, React commits;
  - `hitch.mjs`: the freezes after an action;
  - `load.mjs`: load timings with CDP network throttling;
  - `resolve.mjs` and `charpos.mjs`: source-map naming, built with
    `MAP_SOURCEMAPS=1`.
- **The machine was swamped all evening**: load average 7 to 56 from other
  projects' builds (rustc, next-build, ffmpeg) and another Chrome. **Frame
  times and fps below are not quiet-machine figures.** Under that load the
  CPU parts read about 2–3× their quiet values, as the plan found before.
  What survives the load, and is used to rank:
  - memory (bytes are bytes);
  - allocation rates and the share of CPU per function (they are ratios);
  - pipeline counts;
  - the freezes' causes (their lengths are inflated, their causes not).
- **GPU time on Apple GPUs can't be read per pass.** Each pass's timestamp
  pair reads about 2.5 ms whatever it draws: a 91×46 bloom pass reads the
  same as the full scene pass. The passes overlap on a tile-based GPU, so
  the sum (13–50 ms a frame) is an upper bound, not a cost. The post agent
  saw the same. The profiler's single figure, now ×4 (see the fix), is the
  last frame's sum of those timestamps, so it is an upper bound too.
  **Effects must be priced by frame-time ablation**: uncapped, interleaved,
  one switch off at a time (`bench:mapa --uncapped --params …`). The matrix
  for it is below and must be re-run on a quiet machine (package 0).
- The probe's windows were not all steady-state: card bakes (5–6 a frame)
  and tile streaming still ran in the calle window. Package 0 adds a settle
  wait (tiles ready = wanted, no new textures for 3 s).

## Fixes committed with this assessment

| Commit | What | Gain |
|---|---|---|
| cf0c8be | `next.config.js`: `Cache-Control: public, max-age=31536000, immutable` for content-hashed `/models/*-<12 hex>.glb/.bin`, `/terrain/**.<10 hex>.bin/.jpg` and the music (`/audio/<dir>/*.<10 hex>.mp3`). `sw.js`: models served from its copy first. | Before, every visit revalidated ~100+ models and every tile (Vercel's default `max-age=0`). On a phone that is a round trip each (~50–150 ms) before a model can draw. Checked with `curl -I` on `next start`: `terrain.json` is unchanged. |
| cf0c8be | `webgpu/water.ts`: the sea's FFT (3 cascades of 128², compute plus mip generation every frame) is skipped while no water body is in view. | Nothing at the bench views (all three seas are in the frustum at Jerusalén). It helps inland views away from the coasts, and stories. |
| 7632750 + 78367ba | `impostors.ts`: the WebGPU card bakes share one depth texture per renderer. Each of the 77–81 atlases kept a 1024×384 depth32 texture for good. | **−121 MB of GPU memory** at Jerusalén (742 → 623 MB of textures at street level). No page errors or warnings (bench, 1 km). |
| 7632750 | `profiler.ts`: three's `resolveTimestampsAsync` returns the **last frame's** time, but the profiler divided it by the ~4 frames since the last read. | The GPU ms in `?depurar` and in `bench:mapa` read ~4× too low on WebGPU. All WebGPU GPU figures in `plans/estudio.md` before this date are a quarter of the timestamp sum. `bench/baseline.json`'s `gpu` will flag ×4 until it is re-saved (package 0, step 1). With `?depurar`, dynamic resolution's `gpu < 9` test now sees the larger figure and sharpens less. |

## Current numbers

### The first minute after loading (owner's report: "freezing at times, specially when it recently loaded")

`firstminute.mjs`: `/estudio/mapa?webgpu&medir` on a fresh profile (cold),
then a new tab in the same profile (warm: HTTP cache, service worker,
Chrome's shader cache). Every frame's time, long animation frames with their
scripts named through the source maps, and every pipeline and texture
created, for 60 s. Default view (−1943, the whole map), camera still; then
the same while orbiting from 9 s. The machine was at load 45–65, so the
stalls are maybe 1.5–2× their quiet length; their causes and order are not
affected.

| Window | Cold: stalls > 50 ms, frozen ms, longest | Warm | Pipelines made | Textures made |
|---|---|---|---|---|
| 0–10 s | 28, **8,067 ms**, 2,117 ms | 30, 8,200 ms, 1,833 ms | 109 | 128 |
| 10–60 s, still | 2, 117 ms | 1, 67 ms | 0 | 0 |
| 10–60 s, orbiting | 2, 200 ms | 5, 317 ms | 0 | 0 |

What the 8 s are, by script time inside long frames over the minute (cold;
warm within 10 %):

| Script (source-mapped) | Total | Pieces | What |
|---|---|---|---|
| towns.ts:1327 `work` (setTimeout) | 3,014 ms | 176–656 ms each | one `buildEra` per town per step: the "12 ms slices" only stop *between* towns, and Jerusalén's or Hebrón's one town is ~0.3–0.7 s |
| scene.ts:2136 `render`, the first frame | 1,285 ms | 1 | 41 pipelines and 50 textures created: the ground's materials, post-processing's chain, and the uploads of the road masks (2 × 4096², ~100 MB), the wide/detail pictures, the fields' mask and the label atlas |
| scene.ts `render`, later frames | ~1,000 ms | 18–260 ms | new pipelines as layers first draw (13 at 7.6 s, 11 at 8.3 s), new textures |
| unnamed `setTimeout` callbacks | 1,432 ms | 609 ms at 1.7 s, 823 ms at 2.4 s | no source URL (a blob or eval'd function): before the first frame, so building the terrain (`buildTerrain`, normal maps) or a worker's result handled on the main thread. To name with an unminified profiling build |
| webgpu/models.ts:643 card bakes | 214 ms | 11–20 ms each, several per frame | 24 renders a model kind, 77–81 kinds |
| three `arrayBuffer` (GLB and tile responses) | 241 ms | | |
| React `performWorkUntilDeadline` | 133 ms | 133 ms | the panels' first render after the scene is ready |
| terrain.ts:27 `loadColors`, terrain.ts:49 `unpack` | 83–624 ms | | the photos decoded through a 2D canvas and `getImageData` (the fine photo is ~25 MP), and tile heights unpacked, on the main thread |
| a 573 ms and a 227 ms stall with no script | | | style, layout and hydration before the map (`Cargando…`) |

Not seen in the first minute: GC pauses (no long frame without a script),
label atlas drawing (labels paint at most a few names a frame), tile
painting at the default view (the overview streams no fine tiles; it is
there when the camera comes down: `loadColors` and `unpack` above, and the
flight's stall below).

**Later, on first use** (`hitch.mjs`, below): a storm 1.65 s (316 new
pipelines, plus `regroundTowns` 1.1 s), a story 2.8 s (379 pipelines,
`regroundTowns` 1.5 s + 1.1 s, card bakes 350–420 ms), a flight to a new
town 1.7 s (`render`) + `regroundTowns` 0.9–1.0 s ×3, a year change 1.15 s
(`setYear` inside React's effect, mostly the road masks) and then town slices
of 270–620 ms. Cine's depth of field is part of the story's pipelines (its
shots turn it on). The owner's "the year changes work well now" fits the
year switch being the smallest of these.

### GPU memory (WebGPU, normal budget, after the fixes above)

Textures as created through `GPUDevice.createTexture` (live, destroyed ones
removed). The labels are what the sizes and code show (three creates most
textures lazily inside `render`, so the stacks don't name them):

| | Jerusalén street | 1 km | Mediterranean | Story (Babilonia step 3) |
|---|---|---|---|---|
| All textures | 636 MB (314) | 659 MB (354) | 539 MB (205) | 739 MB (267) |
| Model cards, colour (impostors.ts, 1024×384 RGBA8 + mips, one per model kind) | 163 | 172 | 161 | 165 |
| Road masks (roads.ts, 4096×3962 + 4096×2150 RGBA8 canvases) | 100 | 100 | 100 | 100 |
| Place-name atlas (labels.ts, 4096×2048 sRGB + mips) | 45 | 45 | 45 | 45 |
| Model textures (glTF WebP decoded to RGBA8 + mips) | 72 | 76 | 34 | 141 |
| Wide/detail ground pictures (1600×996, 1292×1482 colour/normal) | ~48 | ~48 | ~48 | ~48 |
| Fields mask and others (2048², 2048×1024) | ~45 | ~45 | ~45 | ~45 |
| Streamed fine tiles (258², colour + normal) | 33 | 44 | 0 | 0 |
| Post-processing and screen targets (1470×745: 4× RGBA16F, TRAA history and resolve, depth, glow) | 90 | 90 | 90 | 134 (bloom, DOF) |
| Buffers (geometry, storage, uniforms) | 113 | 99 | 152 | 120 |
| JS heap (not collected) | 836 | 944 | 633 | 630 |

- The cards are baked for every model kind on the map, wherever the camera
  is (the Mediterranean overview holds 161 MB of them).
- Post targets scale with the pixel count. At 2× (an iPad at 2048×2732,
  or the Mac at `nitidez=2`) the 90 MB becomes ~360 MB.
- Before the depth fix the 1 km figure was ~780 MB of textures; the plan's
  earlier "~440 MB at Jerusalén" did not count render targets and cards.

### Frame CPU (WebGPU, orbiting, ms a frame; busy machine, so ~2× quiet)

From the profiler's parts, the temporary parts added for this (`x-…`) and
the JS sampling profile:

| Part | Street | 1 km | Overview | What it is |
|---|---|---|---|---|
| render (three: 5 `render()` calls a frame, 110–200 draws) | 7.4–12.6 | 8.5–9.9 | 10.3 | per-draw `_renderObjectDirect`, `getForRender`, `updateForRender`, `project`, bind groups, `writeBuffer` |
| models (webgpu/models.ts `update`) | 3.8–4.6 | 4.1–4.8 | 4.6 | the dynamic copies' loop (`writePlay` → `clipState` allocates per copy per frame), uploads, `renderer.compute` of 4–6 passes, read-backs |
| contact shadows (contactShadows.ts) | 1.5–1.9 | 1.5 | ~0.5 | walks **every** copy on the map each frame; WebGPU default (`sombras=0`) |
| towns (crowd.ts `step`, walkers) | 0.9–1.7 | 1.2–1.5 | 0 | a `Map` of new arrays rebuilt per step, per town near the camera |
| hills (`hideBehindHills`) | 1.1 (bursts every 200 ms) | ~0 | 0 | 5 line-of-sight tests × 7 `groundY` per terrain chunk |
| labels (`placeLabels`) | 0.65–0.76 | 0.5 | 0.5 | sorts all markers and builds string keys every frame |
| roads | 0.24 | 1.47 | 0 | strip rebuilds while moving |
| vegetation | 0.15 | 6.1 | 0 | planting tiles while orbiting 1 km |
| water, weather, clouds, sky, listen, stream | < 0.3 together | | | |

- **Garbage**: 36–56 MB allocated a second while orbiting:
  - `webgpu/models.ts` update: 16–22 MB/s, even at the overview;
  - `crowd.ts` step: 7–10 MB/s;
  - `travel.ts` update: 3–6.5 MB/s;
  - `terrain.ts` samplers: 2–4 MB/s (boxed numbers or `null` returns);
  - `placeLabels`: 1.6–2.9 MB/s.

  Minor GCs showed only 7.5 ms/s of self time on the M5, but they are the
  stutter on a phone.
- `scene.ts render` shows 170–265 ms/s of **self** time in the sampling
  profile. Minified, V8 inlines three's `render` path and our small
  closures into it, so it is not a hidden loop of ours: the `x-` parts
  around every remaining step of the loop add up to under 0.5 ms. Package 4
  checks this with an unminified profiling build.
- React: **0 commits a second** while orbiting. The map's React is quiet.
  At a year change, `scene.setYear` runs inside React's effect and shows as
  React's scheduler (1.0 s, below).

### Freezes after an action (hitch.mjs; load 20–50, so lengths ×~2)

| Action | Longest frame | Frames > 100 ms in 10 s | New pipelines / shader modules | Main causes (from long-animation-frame scripts, named by source maps) |
|---|---|---|---|---|
| Storm starts (Jerusalén 1 km, camera still) | 1,650 ms | 13 | 316 / 386 | `render` 1.6 s (first-use pipelines); `regroundTowns` 1.1 s (scene.ts:2008), likely from the storm shortening the fog, hence the far plane and frustum, so the tile stream drops and reloads tiles (to confirm); glTF `arrayBuffer` |
| Story starts (Babilonia, step 3) | 2,767 ms | 9 of 9 frames | 379 / 443 | `regroundTowns` 1.5 s and 1.1 s; `render` 0.7 s; card bakes 350–420 ms blocks (webgpu/models.ts:643) |
| Flight Jerusalén → Capernaúm | 1,683 ms | 19 | 26 / 49 | `render` 1.7 s (tile textures uploading, pipelines); `regroundTowns` 0.9–1.0 s ×3 |
| Year −1000 → 30 | 1,150 ms | 23 | 104 / 112 | `scene.setYear` inside React's effect 1.0 s (roads' two 4096² canvases redrawn and uploaded, borders, cities); then the towns' "12 ms slices" taking **270–620 ms each** (towns.ts:1327) |

### Loading (local `next start`, fresh profile, no cache)

| Connection | First paint | Canvas | Map ready (`window.mapa`) | Longest task |
|---|---|---|---|---|
| none | 0.30 s | 4.4 s | 6.2 s | 2.1 s (at 2.3 s) |
| 20 Mbps / 40 ms | 0.54 s | 6.0 s | 7.9 s | 2.5 s (at 3.5 s) |

- JS: 31 files, 1.22 MB gzip. On the map page's first HTML:
  - `people.json` (604 kB raw, 84 kB brotli, the whole genealogy);
  - `voice-clips.json` (151 kB, 40 kB brotli);
  - `territories.json` (132 kB).

  The scene chunk loads after hydration and pulls `three.module.js`
  (WebGLRenderer, 348 kB, 68 kB brotli) on the WebGPU path too, then the
  WebGPU chunk (804 kB, 187 kB brotli).
- Waterfall: HTML → initial JS → hydrate → `import("./scene")` → then
  `terrain.json` → the coarse bins (4 MB, incompressible: already packed).
  Nothing is preloaded.
- Models: 453 GLBs, 98 MB, already meshopt + quantized + WebP. LOD0 has a
  mean of 10.8k triangles and 1024² textures; LOD1 3.4k; LOD2 0.7k.
- On Vercel: `.bin`/`.glb` are served with `max-age=0` (fixed above).

### Benchmarks (bench:mapa)

See "Bench matrix" at the end: it could not be run on this machine tonight.

## Opportunities, ranked

Gain: expected, from the numbers above (CPU and GPU figures on a quiet M5;
an iPhone is ~2–3× slower on the CPU). Quality: none / minor / visible.
Effort: S (hours), M (a day), L (days). Every item is in scope (owner).

### Do now (largest gain for the effort)

| # | Opportunity | Gain | Quality | Effort | Risk | Files |
|---|---|---|---|---|---|---|
| 1 | **Road masks**: RG8 (main/paved in R by value, track in G), the wide one at 2048, drawn on the GPU (line strips into a render target) instead of 2D canvases, and redrawn only when the year's road set changes (key by the set). | −65 MB GPU textures, −~100 MB of canvas backing store; most of the year switch's 1.0 s in `setYear` | none (the strips take over close in) | M | the shader's channel reads change; WebGL path too | roads.ts, life.ts (`FIELD_GLSL`/road GLSL), webgpu/ground.ts (road read) |
| 2 | **Card atlases**: tile size by model size (people, animals and small things at 64 px; houses and trees 128); only for kinds within card range of the year's copies; then a single texture array (one binding, fewer pipelines). Later: baked offline as KTX2 (#20). | −80…−120 MB | none (a card is under 64 px on screen at its range) | M | atlas UVs in the card material | impostors.ts, webgpu/models.ts (cards) |
| 3 | **Contact shadows on WebGPU**: only copies within 250 m of the camera from a per-cell index (or the models' compute cull writing the card list), and recomputed only when the camera moves > 5 m or dynamic copies move. Static copies cached. | −1–2 ms CPU a frame (WebGPU default) | none | S | — | contactShadows.ts |
| 4 | **Garbage per frame**: `clipState` returns a shared constant for "no clip" and is compared in place; the dynamic loop writes floats without arrays; `crowd.ts` grid as typed arrays (counting sort into a cell index, no `Map` of arrays); `travel.ts:184`; the terrain samplers return `NaN` for "outside" instead of `null`; `placeLabels` keeps keys per marker and sorts only when states change. | −36…−50 MB/s of garbage, −~1 ms CPU | none | S | — | webgpu/models.ts, animation.ts, crowd.ts, travel.ts, terrain.ts, scene.ts (labels) |
| 5 | (package 0) **Pipeline warm-up**: after load, during idle frames, `renderer.compileAsync` of the weather layers (rain, snow, hail, splashes, bolt), the post chain's gated passes (bloom, DOF, motion blur, shafts) and the models' materials as they load (before their first draw). On a story's title card, compile its models and effects. Find what makes a storm build **316** pipelines (suspects: the labels' overlay moving scenes when post gates flip, a light-set change, the wet branches) and remove the cause. | storm and story freezes −0.5…−1.5 s | none | M | three's `compileAsync` with node materials and indirect draws | scene.ts (idle hook), webgpu/post.ts, webgpu/weather.ts, webgpu/models.ts, story.ts |
| 6 | (package 0) **Reground spread over frames**: `regroundTowns` (towns.reground + ecology.refine + vegetation.reground + flora.reground) cut into ≤ 8 ms steps through the existing job runner, nearest town first; and a weather fog change must not shrink the tile stream's frustum (stream on the clear-weather far plane). | −0.9…−1.5 s freezes on flights, stories and storms | none | M | towns stand on the old ground a few frames longer | scene.ts (`regroundTowns`, stream frustum), towns.ts, ecology.ts, vegetation.ts, flora.ts |
| 7 | (package 0) **The towns' slices keep their budget**: the "12 ms" slices take 270–620 ms (one town's plan is one step). Split `buildEra` per street and per block row, and yield; the finishing step (blocks, monuments, streets meshes, ~1.2 s at Jerusalén) likewise. | year switch −0.5…−1 s of frozen frames | none | M | — | towns.ts, townPlan.ts, streets.ts |
| 8 | **Done (package 4).** **Lazy data on the map page**: `people.json` only when a person card or the genealogy link opens (dynamic import; the map needs names only, already in events); `voice-clips.json` with the narrator's first line; `territories.json` with the Territorios layer or the first era that shows them. | −~1 MB raw / ~150 kB brotli of initial JS, −JSON parse (~10–20 ms on a phone) | none | S | a first card waits a fetch (tens of ms) | BibleMap.tsx, Inspector.tsx, inspect.ts, landmarks.ts, stories.ts, story.ts, src/app/useSpeech.ts |
| 9 | **Done (package 4).** **Preload the critical path**: `<link rel="preload">` for `terrain.json` and the coarse bins and photos (names from `terrain.json` known at build), `modulepreload` for the scene and WebGPU chunks from the page, so they download during hydration. | first picture −0.5…−1.5 s on a phone connection | none | S | hashed names must come from the build (generate a small manifest in build-terrain.mjs) | src/app/estudio/mapa/page.tsx (or layout), scripts/build-terrain.mjs |
| 10 | (package 0) **The 2 s block before the first picture**: name it with a profiling build (likely `buildTerrain` with WebGPU normal maps, all coarse chunks' geometry, and the first frame compiling ~170 pipelines synchronously), then move the terrain build to a worker (it is pure arrays) and compile the first frame's pipelines with `compileAsync` behind the «Cargando» screen. | first picture −1…−2 s; no frozen page | none | M | — | scene.ts (start), terrain.ts, a new terrain.worker.ts |

### Next

| # | Opportunity | Gain | Quality | Effort | Risk | Files |
|---|---|---|---|---|---|---|
| 11 | **KTX2 textures for the models** (BasisU via `KTX2Loader`, transcoded to ASTC on iPad/iPhone and BC7 on the Mac). UASTC for normals and ORM, ETC1S or UASTC for colour. Import pipeline: `gltf-transform` `toktx`/`ktxfix`. | model textures −75 % on the GPU (Jerusalén −55 MB, a story −105 MB); faster first draw (no WebP decode on the main thread) | none with UASTC; ETC1S colour **minor** | M | download size: UASTC+zstd is larger than WebP (±20–60 %); ETC1S is smaller. Measure per kind and pick | scripts/import-models.mjs, models.ts / webgpu/models.ts (loader), public/models (re-import), offlineFiles.ts |
| 12 | (d) **done (package 4)**; (c) is the post chain's passes (package 5). **three's per-draw CPU**: (a) the models' per-object uniforms (`listBase`, `local`, `localNormal`, `localInverse`) into one storage buffer indexed by draw (~0.5 ms); (b) merge the terrain chunks per level into one geometry, or one indirect draw per level, with a texture array for the tiles' pictures (≤ 0.8 ms at street); (c) skip `render()` calls with nothing to draw (5 a frame); (d) `matrixWorldAutoUpdate = false` on static groups (`updateMatrixWorld` is 30–70 ms/s). | −1.5…−2.5 ms CPU a frame | none | M–L | terrain merging must keep per-piece LOD, ridge hiding, pads, shadow twins (estudio.md) | webgpu/models.ts, scene.ts (terrain), terrain.ts, webgpu/ground.ts |
| 13 | (done, 2026-12-11: the driven copies API, then the towns' crowds stepped on the GPU by default, `?gente=cpu` on the CPU; see "Follow-ups: ecology, planting…", 4 and 5. The towns' `walkers` (flocks) and the camp's crowd stay on the CPU) **Dynamic copies on the GPU**: crowds' and walkers' steering (row 1) in compute, positions in the models' storage buffer, nothing copied from the CPU each frame. | −2…−3 ms CPU at a town (models + towns parts) | none | L | walk collisions and inspect picking read positions (read back at 5 Hz) | crowd.ts, towns.ts (walkers), webgpu/models.ts, inspect.ts |
| 14 | **Screen-size LOD** instead of distance (radius × projection / distance, with the current distances as the defaults at 1470 px): the same look at 1×, fewer triangles on a small screen, more detail at 2×. And a GPU triangle budget per frame (the 120/1500/12000 caps WebGL has; the WebGPU path draws up to 5 M at street). | GPU −10…−30 % on the iPhone; none on the Mac | none | S | — | models.ts (LEVELS), webgpu/models.ts (cull) |
| 15 | **Hi-Z occlusion** (row 6): a depth pyramid from the last frame's scene-pass depth (the post pipeline already has it), tested in the models' compute cull per copy and per shadow cascade. The hill test extended to whole towns, fields and plant groups. | at street level most houses behind the first row: GPU −20…−40 % of the models' cost, shadow passes likewise | none | M | a one-frame lag on fast turns (conservative test plus a guard band) | webgpu/models.ts, webgpu/post.ts (expose depth), scene.ts (hills) |
| 16 | (done as an option, package 5: −37…−44 % at 2×, not the default) **Temporal upsampling**: render the scene pass at 0.67–0.8× and let TRAA reconstruct at 1× (FSR-2-like). Dynamic resolution then acts on the pass, not the canvas. | GPU −30…−50 % at 2× (iPad); post targets −50 % memory | **minor** (to compare by eye at street level) | M | TRAA disocclusion blur on walkers and water | webgpu/post.ts, scene.ts (`setRatio`) |
| 17 | **Hills test in a worker or amortised**: test a quarter of the chunks per frame instead of all every 200 ms. | −1 ms bursts at street | none | S | — | scene.ts |
| 18 | **Done (package 4).** **Labels only on change**: `placeLabels` when the camera moved, a fade runs or the year or the hover changed; otherwise keep last frame's quads. | −0.5 ms CPU a still or slow frame | none | S | — | scene.ts, labels.ts |
| 19 | **Done (package 4).** **Idle frames**: while "alive" the map draws every display frame even with the camera still. When still, draw the animated layers (people, water, clouds) at 30 Hz and keep TRAA's history; full rate on any input. | −50 % power and heat on iPad and iPhone when watching | **minor** (people move at 30 Hz when nothing else moves) | S | — | scene.ts (`lifeLoop`) |

### Later

| # | Opportunity | Gain | Quality | Effort | Risk | Files |
|---|---|---|---|---|---|---|
| 20 | Cards baked offline (scripts, Blender or headless) as one KTX2 texture array per budget, shipped with the models. | −160 MB GPU, no 24 renders per model kind at load (the 350–420 ms bake blocks), −~0.5 s of startup | none | M | re-bake on every model import | scripts/import-models.mjs, impostors.ts |
| 21 | Impostors for town blocks far away: a town past ~3 km as a few cards or one merged low mesh (houses already have stand-ins). | draws and triangles at the overview | none | M | — | towns.ts, impostors.ts |
| 22 | GPU-driven indirect draws for town blocks and streets (one draw per material). BatchedMesh was judged not needed (plans/estudio/performance.md), so first measure their draw share with the probe. | CPU per draw | none | L | — | towns.ts, webgpu/blocks |
| 23 | Painted fine tiles cached in IndexedDB (the colour and normal maps the stream paints), and painted in a worker with OffscreenCanvas. | fewer tile-paint stalls while flying (the fine stream still swaps ~1 tile/s at street level) | none | M | storage quota on iOS | scene.ts (stream), terrain.ts |
| 24 | Normals as RG8/BC5 (fine tiles, wide/detail, the fields mask's channels). The label atlas without mips if its scale stays ~1. | −20…−30 MB | none | S | — | terrain.ts, scene.ts, labels.ts |
| 25 | (water done, package 5; clouds not needed) Water: the FFT mips every other frame, or only the nearest cascade's each frame (165 µs CPU of `generateMipmaps`). Half-resolution cloud dome and light shafts (shafts are already half). | −0.2 ms CPU; GPU at the overview | none | S | — | webgpu/waterWaves.ts, webgpu/sky.ts |
| 26 | **Done 2026-12-11** (plans/estudio/rendering-webgpu.md, "WebGPU only"): the map's chunks no longer pull `three.module.js`; what the map loads fell 4391 → 3926 kB (1791 → 1670 kB gzip). Was: drop the WebGL path (row 30). After it, the scene chunk stops pulling `three.module.js` (−68 kB brotli, −~20 ms parse on a phone), and many `if (gpu)` branches go. | load | none | L | the fallback for browsers without WebGPU (iOS before 26) | most map files |
| 27 | **Done (package 4: files into the HTTP cache).** Prefetch the next story step's area: tiles, towns of its year, models, while the current step plays. | step changes without pop-in | none | M | memory on phones (low budget: only the next step) | story.ts, scene.ts |
| 28 | (done, 2026-12-11: plants.worker.ts; see "Follow-ups: ecology, planting…") WASM or worker for ecology tiles and vegetation planting (6 ms/frame at 1 km while orbiting). | −6 ms moving at 1 km | none | M | — | ecology.ts, vegetation.ts |
| 29 | `content-visibility: auto` on the closed panels and the Historias list; the profiler `<pre>` updated at 2 Hz (it already is). | small layout savings on iPad | none | S | — | map.module.css |
| 30 | HTTP: brotli for `.json` (Vercel does), HTTP/2 push is gone from browsers: use preload (#9) instead. | — | — | — | — | — |

Not proposed: a Rust or engine rewrite (owner's decision); BatchedMesh for
the code-built pieces (already model copies); a smaller label atlas (it
would repaint names over and over).

## Work packages

Every implementer: **merge local `main` first**, work in your own worktree,
run `npm run bench:mapa -- --compare bench/baseline.json` before and after
(after package 0 has re-saved it). Update `plans/estudio.md` (row 45's line), the section you touch in
`plans/estudio/` and the table above (mark items done). Merge local
`main` again before your final check. One map tab at a time, closed after;
stub `localStorage.setItem`; mute.

`scene.ts` is shared. **Package 0 owns it until it is done, then package 4.** The others add hooks in their
own modules (an `update()` that returns whether it did something, a
`warm()` to call when idle). They touch `scene.ts` only in the lines named
here, in small commits, rebased on package 4's.

### Package 0: freezes after loading and on first use (first; one agent, owns its files until done)

The owner's first complaint. Nothing else starts before steps 1–2 land
(they give everyone the measuring tools and the baseline). Steps 3–9 may
overlap with packages 1, 2 and 5 (other files), but not with 3 and 4
(towns and scene.ts are this package's until it is done).

Files: scripts/bench-map.mjs, scripts/bench-map/*, bench/baseline.json, the
map-test skill; towns.ts, townPlan.ts, streets.ts (build slicing only);
scene.ts (start-up, first frame, `regroundTowns`, the stream's frustum, an
idle hook); terrain.ts (`loadColors`, `unpack`, `buildTerrain`) and a new
terrain.worker.ts; webgpu/models.ts and impostors.ts (card bake queue
only); ecology.ts, vegetation.ts, flora.ts (reground slicing only);
roads.ts (when the masks are drawn and uploaded only; their format is
package 2's).

1. **Harness.**
   - Fold `scripts/bench-map/perf/` (firstminute, fmshow, probe, hitch, load,
     resolve, charpos, stacks, show) into the bench:
     `npm run bench:mapa -- --first-minute [--orbit]`, `--probe <view>`,
     `--hitch storm|story|cine|year|fly|new-era`, `--load none|4g|slow`.
     Fix `probe.mjs`'s pass labels: post quads are orthographic, not
     shadows.
   - A settle wait in every frame scenario: tiles ready = wanted, no
     `createTexture` for 3 s, no card bake running.
   - `--compare` treats `gpu` as an upper bound and doesn't fail on it alone.
   - `--ablate post=0,nubes=0,…` runs each switch interleaved against the
     default and prints frame-time deltas.
   - An unminified profiling build (`MAP_PROFILE=1`: no minify, source
     maps), to name the unnamed `setTimeout` callbacks and the `render`
     self time.
2. **Baseline.** On a quiet machine (`--wait-quiet`): `--runs 3`, both
   renderers; `--uncapped --no-profiler`; `--memoria baja`; the first
   minute cold and warm; the hitches. Then `--save-baseline` and commit.
3. **A frame budget for every builder** (#7). One scheduler (`frameWork.ts`,
   new) that runs queued steps while the frame has budget left: ≤ 4 ms a
   frame while the camera moves or a story plays, ≤ 8 ms when still.
   `requestIdleCallback` (with a timeout) for work nothing on screen
   waits for. Users:
   - `buildEra` cut per street, block row and house batch;
   - the finishing step (blocks, monuments, street meshes) per mesh;
   - `regroundTowns` per town, then ecology, vegetation and flora per tile
     (#6);
   - the card bakes, one view (or one model kind) per step, nearest kinds
     first (models.ts:643);
   - the roads' redraw and upload (until package 2 moves them to the GPU).
   The old year's towns stay until the new ones are complete, as now.
4. **Off the main thread** (#10): `loadColors` with `createImageBitmap` +
   `OffscreenCanvas` in a worker (no `getImageData` of a ~25 MP photo on
   the main thread); `unpack` and `buildTerrain`'s arrays (heights, normals)
   in terrain.worker.ts, transferred back. The fine tiles' paint goes
   there too (#23's worker part).
5. **Pipelines before they are needed** (#5):
   - Behind the «Cargando» screen, `await renderer.compileAsync(scene,
     camera)` for the first view, and upload the big textures before the
     first frame.
   - Then, in idle frames, warm hidden layers once: rain, snow, hail,
     splashes, the bolt, the post chain's gated passes (bloom, DOF, motion
     blur, shafts, shimmer), the water and the camp's sprites. Do it by
     `compileAsync` on a small scene holding one instance of each, or by
     drawing them once off-screen. Packages 1 and 5 add `warm()` functions
     for their materials.
   - Models: compile a kind's materials when its GLB arrives, before its
     first draw.
   - A story: compile its models and effects while its title card shows
     (`story.ts` asks the scene).
   - Find why a storm makes **316** pipelines (suspects: the labels' overlay
     moving between scenes when post gates flip, a light-set change, the
     post chain rebuilt) and remove the cause.
6. **The storm's reground** (#6): the tile stream's frustum on the
   clear-weather far plane, so a weather fog doesn't drop and reload tiles
   (confirm with the hitch first).
7. **A short, honest «Preparando el mapa…»**: only if steps 3–5 leave a
   start-up wait over ~1 s. A progress line under «Cargando» (terrain,
   towns, models), with the map shown and moving as soon as the first
   frame is ready, never a frozen picture.
8. Defer what is out of view until idle: towns past 15 km (already
   without walls), far ecology tiles, cards for model kinds not in
   range, and the creation scene's chunk prefetch.
9. Check: the first minute, cold and warm, and every hitch, on a quiet
   machine. Then update the tables above, `plans/estudio.md` and
   `plans/estudio/performance.md`.

Acceptance (quiet machine, normal budget, WebGPU; also `--memoria baja`):
- **First minute**: no frame over 100 ms after the first picture; frames
  over 50 ms ≤ 5 in the first 10 s, cold and warm; the first picture no
  later than today (4.4 s locally).
- **Hitches**: storm, story, Cine, flight, new era: longest frame
  ≤ 100 ms; pipelines created at the action ≤ 20 (the rest warmed
  before).
- Year switch: no task over 50 ms after `setYear`; the new year's towns
  shown within 3 s.
- `--compare bench/baseline.json` passes (no frame-time regression while
  orbiting: the budgeted builders must not slow the steady state).
- The towns, fields and cards look the same (screenshots at Jerusalén 1 km
  and street, Babilonia, Gabaón step 4).

#### Package 0 status (2026-12-11): mostly done, acceptance not fully met

Done:
- **Steps 1–2:**
  - bench:mapa runs every tool (`--first-minute`, `--hitch`, `--probe`,
    `--load`, `--ablate`) and waits for the map to settle first.
  - `--compare` uses medians and treats GPU only as an upper bound.
  - `--phone` is an iPhone proxy: 402×874 at 3×, `?memoria=baja`, CPU ÷4,
    dynamic resolution.
  - `MAP_PROFILE=1` makes an unminified profiling build.
  - Guard (guard.mjs):
    - a machine-wide lock, with FIFO tickets and a handoff after
      `--hold-minutes`;
    - orphan Chromes killed, and a load ceiling;
    - `--max-minutes` and `--scenario-minutes`, and `--quick`.
  - Baselines `bench/baseline.json` and `bench/baseline-uncapped.json` were
    saved under load 25–300. The machine was never quiet. The
    `--memoria baja` baseline failed and is not saved.
- **Step 3:** frameWork.ts.
  - Budget: 4 ms moving and 8 ms still; on the low tier, 2.5 ms and 4 ms.
  - It runs after each frame. Idle work goes to `requestIdleCallback`
    where there is one.
  - Its users:
    - the towns, per street, block row and house batch, each finished
      piece built a step at a time, with one atomic swap;
    - the reground, per town and per 400 plants;
    - the card bakes, a row of views a step;
    - the road masks.
- **Step 4 (partly done):**
  - Ground photos are decoded (`createImageBitmap` + `OffscreenCanvas`) and
    height files unpacked in a worker.
  - The worker is built from a Blob: Turbopack's bundled module worker
    never started.
  - `buildTerrain`'s arrays and the fine tiles' paint are still on the main
    thread.
- **Step 5:**
  - `post.warm()` runs `compileAsync` before the first picture, layer by
    layer. It is capped at 4 s, or 2.5 s on the low tier. It uses the
    scene pass's own target and MRT, and frames are held meanwhile.
  - When idle, the weather group is warmed, then every gated pass.
  - **The storm's 316 pipelines were the sky.** Each environment probe was
    a new PMREM texture, and three's node cache key includes
    `scene.environment`, so every material's nodes were rebuilt every
    ~1 s while clouds were out. The probe now renders into one target.
  - Not done: models warmed on arrival, and a story's models warmed while
    its title card shows. Compiling during flight froze frames.
- **Step 6:**
  - The tile stream uses the clear-weather far plane.
  - Reground ran on storm, story and flight because finer tiles arrived
    (the fog shrank the frustum), not because of the action itself.
- **Step 7:** «Preparando el mapa…» shows until the first picture.
- Phones (the low tier) default to SMAA instead of TRAA, and no shimmer.
  This removes the history targets, the motion vectors and one
  full-screen pass at 3×. Macs and iPads are unchanged.

Measured on the M5 Mac, WebGPU, under load 2–19. "Before" is bf8093a's
build (the tools only); "after" is 71cff3c.

First minute:

| Run | first picture s | frames > 100 ms | longest ms | > 50 ms in first 10 s (ms) |
|---|---|---|---|---|
| Mac cold, before | 1.98 | 8 | 367 | 14 (2017) |
| Mac cold, after | 2.31 | 2 | 250 | 3 (467) |
| Mac warm, before | 1.96 | 7 | 283 | 12 (1817) |
| Mac warm, after | 1.71 | 1 | 200 | 4 (400) |
| phone cold, before | 5.33 | 19 | 1283 | 20 (8900) |
| phone cold, after | 9.27 | 11 | 1017 | 17 (1334) |
| phone warm, before | 7.71 | 20 | 1617 | 18 (8983) |
| phone warm, after | 9.95 | 4 | 500 | 22 (1584) |

The phone's later first picture came from warming every pipeline first.
The warm is now capped (2.5 s on the low tier); this is to be re-measured.

Hitches (longest ms / frames > 100 ms / new pipelines):

| Action | Mac before | Mac after | phone before | phone after |
|---|---|---|---|---|
| storm | 100 / 0 / 209 | 17 / 0 / 0 | 350 / 6 / 181 | 33 / 0 / 0 |
| story | 417 / 21 / 1408 | 117 / 2 / 39 | 2583 / 7 / 614 | 567 / 20 / 27 |
| cine | 583 / 15 / 650 | 517 / 2 / 41 | 2033 / 17 / 302 | 1883 / 30 / 22 |
| year | 1033 / 5 / 113 | 500 / 1 / 111 | 3533 / 20 / 108 | 183 / 1 / 10 |
| new era | 633 / 7 / 107 | 117 / 1 / 17 | 2817 / 15 / 31 | 217 / 1 / 3 |
| flight | 400 / 5 / 27 | 100 / 0 / 27 | 1350 / 17 / 21 | 300 / 20 / 23 |

Left (for packages 2–4, or a second pass of this one):
- **Pipelines at story, Cine and year (~40, ~40 and ~110):** the towns'
  first meshes and the models of a new place. To fix: warm a kind's
  materials on GLB arrival, outside flight, and a town's materials once.
- **Long render frames:**
  - with new pipelines and texture uploads (models' WebP);
  - Cine's React work (`performWorkUntilDeadline`, up to 400 ms).
- **frameWork steps over 100 ms:**
  - the towns' swap `onModels` handler (models.set and place, farmland);
  - `createCrowd` (package 3);
  - `monument()`'s geometry.
- **Not yet in a worker:** `buildTerrain`'s paint and the fine tiles'
  paint.
- **Not yet sliced:** `cities.setYear` and the borders.
- **Not checked:**
  - whether masonry.worker.ts (the same bundled-worker pattern) ever starts;
  - the same-pose screenshots;
  - the low-tier post-processing ablation (SMAA and no shimmer were
    chosen on memory grounds).
- **Caveats:**
  - CDP CPU throttling probably doesn't slow workers, so the phone proxy
    flatters the worker paths.
  - All numbers were taken on a busy machine.

### Package 1: models, cards and contact shadows (after package 0 steps 1–2)

Files: impostors.ts, webgpu/models.ts, models.ts, animation.ts,
contactShadows.ts, scripts/import-models.mjs, public/models/,
src/app/offlineFiles.ts (model file list only). scene.ts: only the
`contact?.update` and `gpuModels.setShadows` lines.

Order:
1. #4 (models' garbage).
2. #3 (contact shadows).
3. #2 (card tile sizes, texture array).
4. #14 (screen-size LOD and triangle cap).
5. #12a (per-draw uniforms into a storage buffer).
6. #15 (Hi-Z in the cull; it needs the post pipeline's depth from
   package 5's `post.depth()`, so after that lands).
7. #11 (KTX2: re-import every model; check download size per kind).
8. #20 (offline cards).

Acceptance:
- Probe at street and 1 km: allocation in `webgpu/models.ts` < 1 MB/s;
  contact shadows < 0.2 ms; texture memory at street level ≤ 500 MB after
  #2 and ≤ 400 MB after #11.
- `--compare`: no regression, mean frame time −1 ms or better on the
  uncapped run.
- `--memoria baja` year rounds flat.
- Far cards look the same in a screenshot at 3 km (the before and after
  side by side in the plan's scratchpad).

**Status (2026-12-11): every item done** (commits 595dac6 … on the package 1
branch). Measured on a quiet machine (load 1.3–3.4), WebGPU, held to 60:

| | main (d721ad8) | package 1 |
|---|---|---|
| 1 km: render CPU / models / draws / tris | 1.90 / 1.53 ms / 83 / 3.12 M | 1.65 / 1.59 ms / 82 / 3.14 M |
| 1 km: GPU memory / JS heap | 874 / 964 MB | 556 / 1184 MB |
| street: render CPU / models / draws / tris | 2.26 / 1.41 ms / 124 / 5.17 M | 1.77 / 1.50 ms / 91 / 4.28 M |
| street: GPU memory / JS heap | 1186 / 1488 MB | 690 / 1193 MB |
| phone proxy, street: fps / mean / p95 / p99 / frames > 20 ms | 52.9 / 18.9 / 33.3 / 66.6 ms / 7 % | 55.4 / 18.1 / 16.8 / 50 ms / 4 % |
| phone proxy, street: render CPU / draws / GPU memory | 7.04 ms / 80 / 711 MB | 4.42 ms / 63 / 461 MB |
| phone proxy, 1 km: render CPU / GPU memory | 5.07 ms / 554 MB | 4.64 ms / 416 MB |

Probe (`--probe`, before = 1394c9d, after = this package on it):

| | before | after |
|---|---|---|
| street: textures | 894–918 MB | 575 MB |
| 1 km: textures | 659 MB | 482 MB |
| cards (RGBA8 atlases → KTX2 pages) | 170 MB | 13 MB (ETC2 on the Mac) |
| allocation: webgpu/models.ts / crowd / travel | 23.5 / 12.8 / 4.5 MB/s | off the list (< 0.8) / 5.6 / 3.0 MB/s |
| contact shadows | 22–28 ms/s | 9 ms/s |
| pipelines at street | 322–329 | 294 (main's warm-up included) |

Acceptance: models' allocation < 1 MB/s **met**; contact shadows < 0.2 ms
**met** (0.15); textures at street ≤ 400 MB **not met** (575 MB: the rest
is the roads' masks, terrain and post targets, packages 2 and 5), ≤ 500 at
1 km met; the uncapped `--compare` was **not run** (the bench queue was
shared by many agents; held to 60, render CPU −0.25 at 1 km and −0.5 ms at
the street, the phone's −2.6 ms); `--memoria baja` year rounds not run;
the cards at 3 km were broken before (see #2), so they now look right
rather than the same: bench `--shots 3km` (scripts/bench-map/perf/shots.mjs)
pictures both. What each became:
- #4: `clipState` writes one shared array; the moving copies are written
  element by element; the 5 Hz read-backs go into two kept `ReadbackBuffer`s
  and read the lists' lengths for the models known (not the 160 kB of draw
  arguments); the compute list is one kept array. crowd.ts's neighbour grid
  is a counting sort into typed arrays and the group trail a ring;
  travel.ts reuses its points and two lists (package 3's #4 part: done
  here). `webgpu/models.ts` left the allocation profile (23.5 MB/s → under
  its 0.8 MB/s floor); crowd 12.8 → 5.6, travel 4.5 → 3.0 MB/s.
- #3: the still copies in a 50 m grid, their cards rewritten only when the
  camera moves 5 m or every 0.5 s; only the written stretch uploaded.
  22–28 → 9 ms/s (0.15 ms a frame, the moving copies).
- #2: tiles by size (64 px for things ≤ 4 m, 128 for the rest; the phones
  half), the WebGPU cards in array textures (pages of 8 or 16 layers, one
  material each), baked only for the kinds the cull finds within card range
  (a "card wanted" slot in the GPU's wanted list). Cards 170 → 67 MB at the
  street, pipelines 322 → 257. **Found on the way:** WebGPU takes a target's
  viewport and scissor from the target, not the renderer, so every WebGPU
  card had been its last view stretched over the whole atlas; fixed
  (impostors.ts).
- #14: `lodScale` (models.ts): detail by the drawn pixels a radian, the
  tuned distances at 745 px, 0.5–1.5× (the phones never past 1); a
  triangle budget (7 M, phones 2 M) eases a bias down from the read-backs.
  Card and stand-in ranges keep the plain distance.
- #12a: each part's matrices and list start in one storage buffer, one
  per-draw index uniform instead of four (three matrices).
- #15: Hi-Z in the cull (estudio.md row 6), with the shadow's reach in the
  tested box so the shadow passes skip hidden copies too; `post.depth()` is
  a small marked hook in webgpu/post.ts (package 5's file). Street level:
  5.6 → 3.7 M triangles, 129 → 80 draws.
- #11: KTX2 through KTX-Software's `ktx` (KTX env or `--ktx`;
  scripts/models/ktx2.mjs). Measured on four models before choosing:
  UASTC 47 dB but 5× the WebP's bytes even with Zstandard, its RDO losing
  more than ETC1S; ETC1S at its best quality 37 dB (colour) and 36 dB
  (normals) at ~1.4×. So ETC1S everywhere (**minor**, to compare by eye;
  `KTX2_NORMALS=uastc` for UASTC normals at 2.3×). The work folder's PNGs
  were not at hand, so the published WebP was the source (a second lossy
  step); new imports encode from the PNGs. 453 files 98.2 → 153.3 MB.
- #20: scripts/bake-cards.mjs bakes every kind's card with the map's own
  code in the bench's Chrome, encodes it as KTX2 (ETC1S, mipmaps; the
  phones take the next level) and lists it in src/data/cards.json; the map
  copies them into compressed array pages and bakes in the browser only
  what has no file (import-models.mjs drops a re-imported kind's entry).

**Follow-ups (2026-12-11, after the merge; commits 5f78451 … 5fab063):**
- **The white wedge west of the temple platform** in the 3 km shot is not a
  card or a model: with every model kind hidden (`models.hide(...)`, the
  same pose) it stays. It is the temple mount's west gates drawn in code
  (monuments.ts `templeGates`, Wilson's Arch bridge and Robinson's stair on
  their piers, from package 3's c510caf/63a394a), merged into one pale mass
  from 3 km. Package 3's to judge; no card had an unset tile (all 209
  checked: coverage and brightness per view).
- **Cards as bright as their models.** No mipmap darkening (mean colour of
  the opaque texels the same at levels 0-4). The bake lacked the sky's
  reflection the live models get (scene.environment × 0.6, masonry 0.45):
  the cards were ~25 % darker in linear light. Now `bakeLight(scene)`
  (impostors.ts) bakes in the live scene's daylight (its environment, sky
  light and sun colour and strength; the sun keeps its place over the
  model), only when the hour's tint is white (else the fixed daylight, so
  dusk is never applied twice); `bakeCard` refuses a page not in daylight.
  All 209 baked again. Same pose at 3 km, models forced
  (`models.setLodScale(40)`) against cards forced (`setLodScale(0.0001)`),
  mean luminance of the darkest 8 % (the trees): olive groves models 95.8 /
  cards 94.8 (were 96.8 / 86.8); the city's houses now read as on main
  (88.4 against main's 87.6; 78.7 before), ~3 % brighter than their models
  in shadow.
- **Model pictures by memory tier** (owner priority: quality and load
  time). `files` in models.json is the WebP set again (restored byte for
  byte from before the KTX2 conversion: no second lossy step), `ktx2` the
  ETC1S set; models.ts loads `ktx2` on the low budget (phones) and `files`
  elsewhere; offlineFiles.ts saves only the device's set (the other is
  pruned); import-models.mjs writes both from the PNGs (tried on the sheep:
  6 files, both lists), models-ktx2.mjs makes a missing KTX2 set from the
  WebP. Cards stay KTX2 everywhere. public/models: 906 GLBs + cards,
  254 MB in the tree (98 + 153 + 9.5 MB cards); the WebP blobs were
  already in git history, so the repository grows by nothing new.
  Checked by file hashes in the page's resource list: the Mac loads the
  WebP files, `--phone` the KTX2 ones. Downloaded model bytes per view
  (WebP / KTX2): 3 km 2.6 / 3.6 MB, 1 km 3.6 / 4.6 MB, street 6.8 / 8.4 MB.
  GPU memory, WebGPU held to 60 (5fab063): Mac 1 km 778 MB, street
  1042 MB (package 1 with KTX2 everywhere: 556 / 690; main before: 874 /
  1186), so the Mac's texture acceptance above (≤ 400 MB at street) is
  further off with WebP, by choice; phone proxy 452 / 490 MB (was 416 /
  461). Load at 4g: Mac canvas 1.5 s, map ready 1.6 s, first model 1.5 s;
  phone proxy canvas 3.3 s, map ready 3.4 s, first model 3.3 s.
- **Year change: models.set off the swap frame** (package 3's finding).
  webgpu/models.ts `place()` now writes a large list (≥ 2 chunks) a few
  thousand copies a step on the frame budget into staging copies of the
  buffers while the old list is drawn, then copies them in at once and
  sends only the stretch in use; per-model lookups once a model, no arrays
  per copy. Measured inside the scene's `onModels` (towns.mjs year,
  instrumented by hand, not committed): models.set 0.4-1.3 ms on the Mac
  and 0.9-3 ms on the phone proxy for ~30-104 k copies. The swap frame is
  still 88 ms (Mac) / 255 ms (phone) at -1000/-539 → 30: **ecology.setRoads
  takes 68-75 ms / 148-218 ms of it**, then inspect.setTown 6-24 ms,
  contactShadows.set 2-7 ms, wakes 1-4 ms (package 3's and 4's files). A
  story step that pushes the whole list now shows its copies a few frames
  later (the steps), not in the same frame. (setRoads since: 2-7 ms / 8-24
  ms, "Follow-ups: ecology, planting…" under package 3.)

### Package 2: ground, roads and terrain (after package 0 steps 1–2; parallel with 1)

Files: roads.ts, terrain.ts, life.ts (road/field GLSL), webgpu/ground.ts,
groundDetail.ts, labels.ts (atlas mips only), a new terrain.worker.ts.
scene.ts: only the `createStream` and `buildTerrain` call sites, with
package 4.

Order:
1. #1 (road masks; check `setYear`'s time in the year-switch hitch).
2. #24 (normals RG8, label atlas mips).
3. #12b (terrain chunks merged per level, tile pictures in a texture
   array).
4. #23 (painted tiles in IndexedDB; the worker comes from package 0).

Acceptance:
- Textures −85 MB or more at every view (probe).
- The year −1000 → 30 hitch: `setYear` under 150 ms.
- Load scenario: the canvas 1 s sooner at none and 4g.
- `--compare` render CPU −0.5 ms at street.
- Roads and fields look the same from 1 km and 20 km on both renderers
  (screenshots).

**Status (2026-12-11).**
- Done: #1, #24, #23 and the ground's texture count.
- #12b is built and checked, behind `?terreno=lotes` on WebGPU. It stayed off: +420 MB of buffers (see below). Since made lean, and its maps-only form is the default: "Follow-ups: ecology, planting…" under package 3.
  Below is what each one changed and what was measured.

GPU textures, by probe (desktop 1470×745 at 1×; `--phone` is 402×874 at
3× with the low budget). Package 2's own share is from
`scripts/bench-map/perf/texdiff.mjs`. The totals also include package 0's
warmed post targets: bloom and depth of field, +48 MB at 1 km.

| View | Package 2's textures | Where it comes from |
|---|---|---|
| Jerusalén 1 km | −75.5 MB | road mask −58.8, wide/detail normals −9.4, tile normals −7.3 |
| Street | −85 MB | road mask −58.8, normals −9.4, 95 tiles' normals −16.8 |
| Mediterranean | −68.2 MB | road mask, normals |
| Story (Babilonia 3) | −68.2 MB (total 738 → 668) | road mask, normals |
| Phone, 1 km | **−84 MB (444 → 360 MB in all, −19 %)** | road mask −58.8, label mips −11.1, normals −14 |

The year −1000 → 30 hitch is unchanged: longest frame 467 ms before and
after, all of it the towns' steps. The roads' redraw was already one
budgeted step, and the mask is now a sub-millisecond GPU draw.
- **#1 Road mask** (roads.ts, life.ts, webgpu/ground.ts):
  - The GPU draws each stretch of road as a quad with a soft, box-filtered
    edge (as a canvas line is), into one RG8 render target with max
    blending. The detailed region sits on top at 4096 texels across, and
    the whole map below it at 2048: 4096 × 5037 × 2 bytes, 41 MB, in
    place of two 4096-wide RGBA canvases (100 MB).
  - Red holds main-road coverage (0–127), plus 128 where the road is
    paved; green holds tracks.
  - The shaders read four texels with `texelFetch`/`textureLoad` and blend
    them by hand. Packed values can't be filtered: a paved edge would
    pass through the unpaved range.
  - The mask is drawn only when the year's set of roads changes, on a step
    of the frame budget, never inside a frame. There is no canvas redraw
    or 100 MB upload any more.
  - A WebGPU render target's row 0 is the top of the picture, WebGL's the
    bottom, so the mask camera flips on WebGPU. Checked in screenshots.
  - On the whole map a line is at least one texel wide (1.8 km): a thinner
    one only read fainter from high up.
- **#24**:
  - The ground's normals are RG8 (wide, detail and every streamed tile):
    two bytes a sample, from `paint` straight into a `DataTexture`. The
    relief shade painted into the photo (B before) is worked out again
    in the shader from the normal, the light and the formula `paint` used
    (with or without the photo). Equal up to the 8-bit rounding.
  - The label atlas has no mips where `devicePixelRatio ≥ 1.5` (Mac,
    iPads, iPhones): there the names are drawn at the atlas's size or
    larger. Plain screens keep the mips (−11 MB on Retina only; the
    bench's 1× desktop keeps them, `--phone` shows it).
- **The ground's texture count** (WebGPU, read from the WGSL of the ground's
  pipeline: `poses.mjs --eval "window.__textures()"`): 13 → 12 at 1 km with
  the default shadows off. With three cascades that makes 15, under
  WebGPU's default of 16, so the shadows no longer need the raised limit
  (webgpu/index.ts still asks for it). three merges texture bindings by
  texture, so the four mask reads are one binding.
- **#23 Painted tiles in IndexedDB** (tileCache.ts, scene.ts createStream):
  - A streamed tile's colour, what the ground is, and its normals are
    kept as gzipped bytes (CompressionStream).
  - The key is the tile's hashed height file, `PAINT_VERSION` (bump it
    when `paint` changes), whether normals were painted and whether the
    photo was there.
  - At most 400 tiles are kept (120 on phones), the least recently used
    let go first. Any failure (no IndexedDB, a private window, the quota)
    means painting as before.
  - A tile kept before skips `paint`: only its mesh is built
    (`fineTileMesh`). Both paths now make the tile's textures from bytes
    (`pictureTexture`), not from canvases.
  - Checked by reloading the page in the same profile at street level:
    37 of 40 tiles came from the cache (`window.__tileCache`). The ground
    is the same in both pictures; only the fields' planting differs, as
    it does between any two visits.
  - The bench's fresh profile never shows this. Only a second visit, or
    flying back over the same ground, does.
- **#12b Terrain merged per level** (terrainBatch.ts, `?terreno=lotes`,
  WebGPU):
  - The wide map, the detailed map, and each streamed level (fine,
    ultra) are one BatchedMesh each. A chunk is an instance, its levels of
    detail are geometries of the batch, and its level is chosen as
    THREE.LOD chose it (same distances, 10 % hysteresis), once a frame,
    for the camera.
  - On WebGPU, three draws a batch as one render object: a `drawIndexed`
    per piece in view, front to back, with no per-draw bind groups or
    uniforms.
  - Kept:
    - the ridge hiding (the instance is hidden);
    - `drawnGround` and the pads, which now work on views into the
      batch's own position array (`piece.changed()` re-sends a levelled
      tile);
    - the shadow twin: a second batch on layer 1 with the caster material,
      sharing the geometry, instances and matrices, with its own draw list
      per shadow camera.
  - Streamed tiles use slots that are reused. The geometry grows ×2 when
    the slots are full. The pictures are layers of texture arrays, made
    for every slot when the level's first tile arrives. Arrays replaced
    while growing were still read as the old ones, and the tiles drew
    blank, so the arrays don't grow.
  - Checked against the pieces on the same build, same poses:
    - 1 km 3.3 % of pixels differ (the fields' planting, as between any
      two visits), 20 km 0.5 %, 50 km 0.7 %, street 0.3 %, Mesopotamia
      0.05 %.
    - With `sombras=2`: 1 km 3.3 %, street 0.1 %, 20 km only clouds. The
      shadow twin first failed here (a stale copy of the batch's geometry
      count), fixed in 2b8a7f8.
  - Bench (`--runs 2`, desktop, interleaved):

    | | pieces | lotes |
    |---|---|---|
    | 1 km draws | 83 | 71 |
    | 1 km render CPU | 1.92 ms | 1.65 ms |
    | street probe: draws | 143 | 90 |
    | street probe: render() CPU | 0.75 ms | 0.55 ms |
    | street probe: GPU passes | 13.7 ms | 12.0 ms |
    | street probe: textures | 889 MB | 902 MB |
    | street probe: buffers | **238 MB** | **658 MB** |

  - **Not on by default.** The streamed levels' batches set room aside
    for every slot, at every level, with 32-bit indices: +420 MB of
    buffers at street level (+163 MB attributes, +257 MB index). Frames
    are already at 60 on the Mac, so the CPU saved doesn't pay for that,
    and phones can't afford it.
  - Next for #12b:
    - grow the streamed batches in small steps, or give each level of a
      slot its own smaller room (most slots draw a coarse level);
    - 16-bit indices per level batch;
    - or batch only the wide and detailed maps, whose room is exact.
- Tools: `scripts/bench-map/perf/poses.mjs` (same-pose screenshots under
  the bench lock, the shaders' texture counts, page errors), `lookdiff.mjs`
  (two folders compared, with a difference picture), `lookcrop.mjs` (a
  detail enlarged).

### Package 3: towns and crowds (after package 0 is done: same files)

Files: towns.ts, townPlan.ts, streets.ts, crowd.ts, travel.ts, ecology.ts,
vegetation.ts, flora.ts, cityWalls.ts, a new towns.worker.ts. scene.ts:
only `regroundTowns`, with package 4.

Order:
1. #4's crowd and travel part (typed-array grid, no garbage).
2. #28 (ecology and planting in a worker, on package 0's scheduler).
3. Row 45's towns worker (`buildEra` with a ground snapshot).
4. #13 (crowds on the GPU; needs package 1's storage layout, so last).

Acceptance:
- Package 0's first-minute and hitch acceptance still holds.
- Probe at street: towns part < 0.3 ms, crowd garbage < 0.5 MB/s.
- `cambio-de-año` heap flat; `arrastre` peak heap not higher.

#### Package 3 status (2026-12-11): towns in a worker done; GPU crowds and #28 not done

Done:
- **#4, crowd and travel part:**
  - crowd.ts keeps people in typed arrays. The neighbour grid is a
    counting sort into hashed buckets, reused each step. Routes use reused
    scratch, and the group's trail is a ring.
  - It is the same crowd: old and new run in lockstep over 3,000 steps with
    the same people and the same random draws, about 1.8× faster.
  - Its own garbage: 2.97 → 0.14 MB/s for 600 people (Node, the same
    town). The probe still charges ~4.5 MB/s to `step` (crowd.ts:540). That
    is the scene's `groundOf` (scene.ts:194), inlined into it: it walks
    `Map.values()` with an iterator on each miss of the last tile. It is
    package 4's file; keeping the tiles in arrays would fix it.
  - travel.ts: no array, object or key string per frame.
  - Street point grids are keyed by numbers.
  - The crowd is made in steps (`createCrowdSteps`), and as plain data for
    the worker.
- **Row 45, the towns' worker:**
  - townBuild.ts holds the building, moved out of towns.ts unchanged.
  - towns.worker.ts runs it on an exact copy of the ground near the town
    (townGround.ts):
    - the coarse maps;
    - the loaded tiles' heights;
    - the pads, in the scene's order (the order changes the sums);
    - the relief.
  - Checked against the scene's own ground: 0 difference.
  - It hands back, as transferred typed arrays:
    - the model copies and the blocks;
    - the wall's mesh, with its AO worked out there;
    - the crowd;
    - the streets' ribbon;
    - new great buildings' geometry.
  - The main thread makes the copies a batch per step on frameWork, and
    only uploads.
  - One town is asked at a time, nearest first.
  - It falls back to building the town on the main thread in three cases.
    `flush` builds what is left the same way.
    - A town's ground fell outside the tiles sent (counted as `missed`,
      1–4 a session).
    - The worker fails.
    - The worker is slow to answer at load. The main thread builds
      meanwhile, and the worker is used once it answers.
  - `?pueblos=principal` builds on the main thread as before.
  - `?pueblos=mudo` tests a worker that never answers. It was checked over
    six year changes: the state goes to "slow", every town is built on the
    main thread, and the settle wait ends.
  - On that main-thread path, Babilonia's wall AO has one 300 ms step
    (`towns babilonia wall ao grid`, cityWalls.ts, the content agent's).
    In the worker it is off the main thread.
- **How the worker starts:**
  - It starts from a Blob over the bundler's chunk list. The bundler is
    asked for the worker as usual, with a stand-in Worker that keeps its
    URL.
  - Seen here: a second worker made through Turbopack's shared entry
    (`turbopack-worker-….js#params=…`) answered with nothing. Its watcher
    saw two messages with undefined types. The masonry worker, made the
    same way first, works.
  - The modules also needed `window` and `screen` shims: `typeof window`
    checks are compiled away in the page bundle. memory.ts threw while
    being evaluated, and the error was swallowed. The terrain's and
    masonry's workers should know this too.
- **Package 0's leftovers for these files:**
  - The swap handler is sliced. The blocks are worked out in steps before
    the swap (cities.ts `prepareSteps`, colours parsed once). Each town's
    street ribbon and each great building's placed copy are kept until its
    ground changes.
  - `createCrowd` is built in steps.
- **Identical output:**
  - Layout fingerprints match before, worker and main-thread builds:
    - Jerusalén 30 E.C. `9f7m3e`;
    - Babilonia 539 `e0wuxe`;
    - Belén `15jmg9g`;
    - Jerusalén again after −1000 `9f7m3e`.
  - Same-pose screenshots, worker against main thread, are the same:
    Jerusalén at 1 km and in the temple court, Babilonia, Belén, and after a
    year change.
  - Against a build of `main` (bf763b8, with row 2), two Jerusalén streets
    of houses on the slope and Antioquía's paved streets show the same
    houses, footings, street tones and walls. Only the walkers differ, and
    they are random each run.
- **Bench:**
  - towns.ts `busy()` and `lastRebuild()`. A town in the worker queues no
    budgeted work, so chrome.mjs SETTLE now waits on `busy()` too (marked
    `[package 3]`).
  - scripts/bench-map/perf/towns.mjs has the modes `workers`,
    `fingerprint`, `year` and `shots`.
  - scripts/bench-map/session.mjs runs several bench commands in one turn
    of the lock.

Measured on the Mac and the `--phone` proxy, against the build before
(year mode, Jerusalén at 1 km):

| Change | Mac main-thread ms, before → after | Mac towns shown, s | Phone main-thread ms | Phone towns shown, s |
|---|---|---|---|---|
| → −1000 | 1659 → 153 | 2.98 → 1.47 | 6561 → 388 | 18.2 → 1.9 |
| → 30 | 1229 → 213 | 1.94 → 1.28 | 7421 → 801 | 17.3 → 2.7 |
| → −539 | 1894 → 141 | 3.21 → 1.91 | 6593 → 352 | 19.3 → 2.5 |
| → 30 | 1894 → 215 | 2.91 → 1.59 | 7291 → 798 | 16.7 → 2.6 |
| → −1943 | 921 → 57 | 1.68 → 0.80 | 3706 → 205 | 10.7 → 1.1 |
| → 30 | 788 → 177 | 1.18 → 0.77 | 7272 → 770 | 16.8 → 2.4 |

- **The first minute:**
  - Towns' main-thread time to the first settle: 3,119 → 711 ms.
  - First-minute runs: Mac 0 frames > 100 ms (longest 83 ms, as before).
    Phone first picture 3.46 s (3.52 before), 3 frames > 100 ms (2 before),
    longest 333 ms (350 before).
- **Not met: one frame over 100 ms per year change remains.**
  - The longest step is still the swap: Mac 107–117 ms, phone 354–392 ms.
  - Almost all of it is the scene's onChange handler, which reaches
    `models.set` and farmland: 100–110 ms on the Mac, ~355 ms on the phone.
    The towns' own part of the swap is 7–8 ms (phone 32 ms).
  - That is package 1's `webgpu/models.ts` `place()` and package 4's
    handler. A `models.set` that takes the changed range, or one done in
    steps, would remove it.
- **Hitch year, Mac:**
  - Longest frame 567 → 533 ms. It is render and pipelines (scene.ts:2234),
    with 114–115 new pipelines both times.
  - On the phone the towns now arrive inside the hitch window (2.5 s
    instead of ~17 s), so its 114 new pipelines and a 1.6 s render frame now
    show there. Before, they came after the window ended.
- **Probe at street:**
  - towns part 0.38 ms (0.48 before). The 0.3 ms target is not met: the
    rest is the crowd's ground queries above.
- **After merging package 1, year mode on a quiet machine (load ~2):**
  - Main-thread time per change: 50–199 ms (134–222 ms before that merge,
    in the same session).
  - Longest step: 33–117 ms; `changeMs` 33–112 ms.
  - Towns shown after 0.77–1.81 s.
- **After merging package 1 (cards and textures as KTX2):**
  - `arrastre` GPU memory: worker 545 MB, main thread 541 MB, and `main`
    before package 1 749 MB. The earlier 765 → 916 MB came from the
    content, not from the worker.
  - `arrastre` peak JS heap: worker 1,049 MB, main thread 1,398 MB.
  - Street probe GPU attributes: worker 104 MB, main thread 103 MB.
- **Heap, against `main` with the same content (bf763b8):**
  - `cambio-de-año` after a collection: 1,044 → 790 MB, flat over four
    rounds.
  - `arrastre` peak JS heap: 1,340 → 1,282 MB.
  - `arrastre` GPU memory: 765 → 916 MB. The towns now finish between the
    drags, so more of them are resident when it is measured.
    `cambio-de-año` GPU memory is the same (877 → 879 MB).
- **Probe at street, against `main`:**
  - towns part 0.45 → 0.38 ms;
  - crowd `step` 18.7 → 15.7 ms/s;
  - garbage charged to it 12.8 → 4.5 MB/s. The rest is probably
    `groundOf` above. That is inferred, not measured, and the 0.5 MB/s
    target is not met at the probe.

Not done:
- **#13, crowds on the GPU** (its first step since: "Follow-ups" below).
  - The walkers' steering needs the street graph, the neighbours and the
    ground's heights. The ground has no GPU form yet (package 2).
  - The copies' positions are written by `webgpu/models.ts update()` from
    the CPU for every dynamic copy. Package 1 would need to add:
    - a flag for copies driven from outside that `update()` skips;
    - each copy's slot in `posYaw` after `set()`;
    - a way to register a compute pass before the cull;
    - a read-back at ~5 Hz for walk collisions and picking (inspect.ts).
  - The crowd's CPU cost now is ~0.26 ms a frame (15.7 ms/s in the probe).
  - The names are those in `webgpu/models.ts` after package 1:
    `posYaw`, `update()`, `firstDynamic`, `renderer.compute(frameList)`.
- **#28, ecology and planting in a worker** (done since: "Follow-ups" below).
  - The coordination list gave ecology.ts and vegetation.ts to no one, so
    they were left alone.
  - In the street probe, vegetation `update` is ~0.05 ms a frame.
  - It would reuse townGround.ts's ground copy.
- **The worker chunks in the offline save.** sw.js `lazyChunks` looks only
  one level deep. Without them, offline builds on the main thread
  (package 4).

#### Follow-ups: ecology, planting, terrain batches, the crowds' API (2026-12-11)

One agent, after packages 0, 1, 2, 3 and 5 were merged (f9568b4). Files:
ecology.ts, vegetation.ts, the new plantScatter.ts, plants.worker.ts and
plantJobs.ts, terrainBatch.ts, webgpu/models.ts (the driven copies' API
only), and marked one-line hooks in scene.ts. Measured on the M5 Mac and
the `--phone` proxy under the bench lock, the machine shared with other
agents' benches (load 2-5).

**1. The year change's swap frame: `ecology.setRoads`** (ee50807).
- The road index was a Map of string keys to arrays, built with a Set of
  keys per segment (~280,000 cell steps for the roads of 30 E.C.). Now an
  open-addressed table of the 100 m cells in typed arrays, each cell a run
  of segment numbers (a counting sort), Float64 coordinates.
- The same cells and the same distances: a Node lockstep over five years'
  road sets and 500,000 points, every distance equal (`Object.is`).
  `roadDistance` is ~6× faster too (no key strings: every tree candidate
  and farmland plant asks it).
- `towns.mjs --mode year` now prints the swap's parts that time themselves
  (`performance.measure("swap:…")` in ecology.ts and farmland.ts).

| Jerusalén 1 km, six changes | before | after |
|---|---|---|
| Mac: `setRoads` in the swap | 21.5-55 ms | 2-7 ms |
| Mac: the swap handler (`changeMs`) | 24-66 ms | 5-20 ms |
| Mac: towns' longest step | 25-70 ms | 5-24 ms |
| phone: `setRoads` in the swap | 81-266 ms | 8-24 ms |
| phone: the swap handler | 93-310 ms | 17-76 ms |
| phone: towns' longest step | 93-311 ms | 18-90 ms |
| phone: worst frame of the change | 150-467 ms | 117-217 ms |

Target (swap frame < 50 ms Mac, < 100 ms phone): **met**. The phone's
worst frame of a change is no longer the swap. In `--hitch year --phone`
(−1000 → 30 once, from a settled map) the longest frame, 1,233 ms, is
the scene's render (1,167 ms in scene.ts's frame function) with 30 new
pipelines (13 MeshStandardNodeMaterial, 6 compute): the new year's models'
materials compiled at their first draw. That is package 0's leftover
(warm a kind's materials when its GLB arrives; packages 1 and 4's files).
The budgeted steps' longest are the towns (81 ms) and `models place`
(50-58 ms).

**2. #28: the ecology and the planting in a worker** (019d468).
- plantScatter.ts: the wild plants' candidates as pure code (no three.js):
  `scatterTile` (500 m tiles) and `scatterFarTile` (the 2 km far woods).
  ecology.ts exports the tile's build, its bilinear sample and the coarse
  fields as functions of plain arrays.
- plants.worker.ts keeps **no ground of its own** (no second copy of the
  tiles on a phone): each ask carries the heights a tile is worked out from,
  read off the scene's own ground on the main thread (1,225 a tile; the far
  woods' three a point), or the tile itself when the ecology already has
  it. The photo's land kinds are copied once (the RGBA bytes, packed there).
  So what comes back is what the main thread would have made.
- plantJobs.ts asks for the tiles vegetation.ts wants, three in flight; the
  ecology tiles built there join the main thread's ecology (`adopt`, the
  stamp given here); an answer for ground changed since the ask (the
  ecology's `epoch`, bumped by `refine` and `reset`) is dropped and asked
  again. The worker starts from a Blob as the towns' does (with the
  `window`/`screen` shims). No worker, `?plantas=principal`, a failed or
  silent one (8 s): planted on the main thread as before.
- `use()` reads the year's settlements from 1 km cells (it looped over all
  of them for every candidate).
- **The same plants.** Node lockstep against the code before (jiti, a
  synthetic ground and photo): the photo's land, `sample`, `coarse` and
  `use` at 10^5 points, every copy vegetation shows at three targets
  (~8,900), and the worker's path over 30 tiles near and far: all equal.
  In the page after panning (`vegetation.fingerprint`): the 49 near tiles'
  candidates equal a fresh main-thread scatter, and the ecology tiles kept
  (79-80, some built by the worker) equal a rebuild from the ground. The far
  tiles and 2 of 80 ecology tiles differ from a rebuild **in both modes**
  (worker and `?plantas=principal`): they were worked out before finer
  ground came, as before (far tiles are never redone).
- Panning at 1 km, 20 s at 500 m/s, two directions (look.mjs steps, same
  build, worker against `?plantas=principal`):

| | Mac, main thread | Mac, worker | phone, main thread | phone, worker |
|---|---|---|---|---|
| vegetation's own `update` (ms a frame) | 0.47-0.63 | 0.32-0.45 | 2.34-3.45 | 1.20-1.99 |
| the profiler's vegetation part (ms) | 3.6-4.1 | 2.7-3.3 | 13.1-13.7 | 9.1-9.2 |
| frames > 50 ms (of 620-1,190) | 0 | 0 | 38-41 | 22-26 |
| mean frame (ms) | 17.0-17.4 | 16.8-17.0 | 31.8-32.3 | 26.9-27.1 |

  The worker's own time: ~0.4-0.6 ms a tile; the asks (heights read here)
  ~0.2 ms a tile on the Mac, ~0.8 on the phone proxy. CDP's CPU throttling
  doesn't slow workers, so the phone column flatters the worker.
- **What the vegetation part really was** (found with `vegetation.timing`):
  its own update is a tenth of it. The rest was the scene's `pushModels`
  (the whole list of ~100,000 copies handed to the models, the contact
  shadows and the wakes again), asked for 25 times a second while panning:
  the 300 ms pause applied only while tiles were still being planted, not
  when the tiles changed their band of thinning, the farmland's plants
  (every 150 m) or the far woods (every 500 m). Now at most every 300 ms
  in every case (the first change after a rest at once; df1f971):

| Panning, worker, the same build but the pause | Mac before | Mac after | phone before | phone after |
|---|---|---|---|---|
| pushes in 20 s | 499-501 | 65 | 312-318 | 60-64 |
| the profiler's vegetation part (ms) | 2.7-3.3 | 0.90-0.97 | 9.1-9.2 | 3.0-3.1 |
| frames > 50 ms | 0 | 0 | 22-26 | 11-14 |
| mean frame (ms) | 16.8-17.0 | 16.7 | 26.9-27.1 | 20.3-20.5 |

  With both (worker and pause) against the start, the phone proxy's
  vegetation part while panning went 12.2-13.0 → 3.0-3.1 ms and its frames
  over 50 ms 25-32 → 11-14 (the first pan baseline, this session).
  **For the owner:** this is a change of timing, not of what is drawn:
  while the camera moves, newly planted trees, the farmland's plants and
  the far woods can show up to 0.3 s later than before (the same ones,
  once shown). The over-budget thinning (thick woods) still shows its
  thinned list on the next frame, as before (it doesn't count as a push).

**3. #12b: the terrain batches, lean** (8cdf901).
- Only the level each piece draws is in a batch's buffers. Geometries are
  kept by level and handed from piece to piece as they change level, filled
  by typed-array copies (three's `setGeometryAt` copies value by value),
  with bounds kept per level (three would walk the index, twice, at every
  change). The room starts at one tile (a sixteenth of the maps' levels) and
  grows by a quarter when full; it is never given back, so it is a
  high-water mark: 44 MB at 1 km, 50 at the street, 52 after a flight to
  Capernaúm, 55 back at the street.
- The pieces' levels stay the chunks' own arrays: pads level them in place
  and `changed()` sends the drawn one again.
- Same pictures: 1 km, street and 20 km, and with `sombras=2` (the shadow
  twin): only the fields' planting (random each visit) and the clouds
  differ (0.1-1 % of pixels, 7.9 % at 1 km with shadows, all of it fields).
- `?terreno=lotes|mapas|piezas` (`mapas`: only the wide and detailed maps
  batched); without it `terrainBatchDefault()` decides.

| Street, probe | Mac pieces | Mac lotes | phone pieces | phone lotes |
|---|---|---|---|---|
| draws | 253 | 204 | 215 | 192 |
| render CPU (ms) | 1.92 | 1.18 | 4.85 | 4.19 |
| buffers (MB) | 288 | 185 | 119 | 154 |
| textures (MB) | 689 | 683 | 279 | 288 |
| three's GPU total (MB) | 896 | 781 | 331 | 372 |

  Panning at 1 km on the Mac: render part 2.8-2.9 → 2.5-2.6 ms, frame
  times the same; a flight on the phone proxy: longest 150 ms both, frames
  > 50 ms 30 → 29.
- **The default.** The street isn't the whole story. The three ways, one
  build, interleaved (probe; "three's total" is renderer.info's GPU bytes):

| View | pieces | mapas | lotes |
|---|---|---|---|
| Mac 1 km: draws / render CPU ms | 130 / 0.69 | 118 / 0.59 | 106 / 0.54 |
| Mac 1 km: buffers / textures / three's total MB | 271 / 419 / 623 | 286 / 437 / 654 | 303 / 473 / 704 |
| Mac street: draws / render CPU ms | 253 / 1.92* | 238 / 0.77 | 204 / 1.18* |
| phone 1 km: draws / render CPU ms | 119 / 2.29 | 113 / 1.92 | 109 / 1.81 |
| phone 1 km: buffers / textures / total MB | 105 / 253 / 310 | 126 / 246 / 323 | 133 / 270 / 353 |
| phone street: draws / render CPU ms | 216 / 3.76 | 205 / 3.38 | 195 / 3.36 |
| phone street: buffers / textures / total MB | 121 / 281 / 334 | 139 / 281 / 351 | 152 / 288 / 370 |

  (* the earlier pair of runs, above: not comparable with the "mapas"
  figure, a run of its own.) "lotes" is +82 MB at 1 km on the Mac
  and +36-43 MB on the phone: the streamed levels' texture arrays are made
  for every slot at once (+54 MB at 1 km), and their indices are 32-bit
  where the pieces' are 16-bit. **"mapas" is the default now** (WebGPU, every
  tier; terrainBatchDefault): the wide and detailed maps batched (their
  pieces had the most draws), the streamed tiles still pieces; fewer
  draws and less render CPU everywhere. **The gate is read on the
  buffers**, +14-22 MB: "mapas" adds no texture, and its two batches' own
  room is 12.4 + 17.2 MB (`report()`), which caps what it can cost. Read on
  three's total, the Mac at 1 km is +31 MB, just over: its textures read
  +18 MB in that run, which is the tiles and cards streaming between runs
  (the phone's read −8 MB at 1 km and 0 at the street).
  `?terreno=lotes` stays for the street. Same pictures, the default against
  `?terreno=piezas` on the same build: Mac 1 km 0.66 %, street 0.08 %,
  20 km 3.6 % of pixels (the clouds' shadows, which move between runs);
  phone proxy 1 km 0.17 %, street 0.32 %. The quick bench at 1 km and in
  the storm: 60 fps, p95 16.8 ms. A batched mesh's shader always turns
  its vertex normals by the batch's matrices, and the ground's pieces have
  none (the ground's normals come from its pictures), so three warns once
  per pipeline: `THREE.TSL: Vertex attribute "normal" not found on
  geometry` (bench "page errors: warning"). Harmless (the pictures are the
  same); a normal attribute would cost 12 bytes a vertex.
- Next for "lotes": texture arrays grown without replacing the texture
  under the built material (or a layer per tile in a pool), and 16-bit
  indices (a batch per level of under 65,536 vertices, or base vertices if
  three's BatchedMesh takes them).

**4. #13: the crowds on the GPU, first step** (6307526).
- webgpu/models.ts `driven`, the API package 3 asked for:
  - `ModelInstance.driven` (models.ts): a copy whose place a pass writes on
    the GPU. Placed after the other moving copies, so `update()` neither
    writes nor sends their stretch of `posYaw` (the upload stops at
    `firstDriven`).
  - `slotOf(inst)` and `onPlaced(listener)`: each copy's slot once its list
    is placed (a large list is placed over a few frames, package 1's
    staging; the slots change only at its last step).
  - `addPass(node)`: run every frame after the carry and before the gait and
    the cull (`renderer.compute(frameList)`). `positions()` gives `posYaw`,
    its capacity and a `generation` that changes when the buffers are made
    anew (the passes must then be made again).
  - The renderer, for the pass's own read-backs (~5 Hz).
  - `drivenCheck(n)` (?depurar): drives up to n live moving copies by a
    pass writing a known place each, reads `posYaw` back and checks every
    driven slot and that no other moving copy changed: 64 and 4,000 of
    the ~25,000 moving copies at Jerusalén's street, every slot right,
    none of the others touched, no page errors.
- **Not done then: the steering itself on the GPU** (done since: 5 below). What stood in the way,
  found here:
  - The contact shadows (the WebGPU default) read every moving copy's
    `inst.position` on the CPU each frame (contactShadows.ts, package 1's):
    fed from a 5 Hz read-back they would trail the walkers. They need to
    read `posYaw` on the GPU (a hook in their file) before GPU crowds can
    be the default.
  - There is no height the GPU can read: the ground is geometry only, and
    the crowd stands on `surfaceAt`, the ground with pads plus the raised
    courts and stairs (townBuild.ts `surfaceOf`). A town's padded tile
    heights (townGround's exact copy, in the towns' worker) and its raised
    surfaces would go up as storage buffers, sampled with the mesh's own
    two-triangle rule times the relief (a bilinear patch would move feet
    off the drawn ground).
  - Decisions stay on the CPU (where to go next, the routes, the random
    draws), read back at ~5 Hz: a person waits up to 0.2 s longer at a
    stop. The neighbours can be all pairs of a town (at most
    `BUDGET.crowd` people), the same set as the 2 m cells. The GPU steps
    everyone from the last frame's places (the CPU steps them in order,
    each seeing those before it moved), so positions match only within a
    tolerance, not in lockstep.
  - What it would save: the crowd's `step` is 27 ms a second of self time
    at the street probe (~0.46 ms a frame on the Mac, most of the towns
    part's 0.69 ms), and some 2-3 ms a frame on a phone: the item's own
    estimate stands. Not built here because it could not be the default
    until the contact shadows read the GPU's places.
  - Checked: the ground's pictures hold no height (the tiles' `kind`
    picture is sea depth, water, and green against sand; the colour
    picture is the photo), so the GPU has no ground height to sample.

**5. #13: the crowds stepped on the GPU** (agent a1d, 2026-12-11; eed396a,
on the API above). The towns' crowds are now stepped in compute passes by
default; `?gente=cpu` keeps crowd.ts's stepping, as before. Files:
webgpu/crowd.ts (new), crowdGround.ts (new), crowd.ts (`brain`), the
marked hooks in towns.ts, scene.ts and contactShadows.ts, and
webgpu/models.ts (`addPass` takes a function).
- **What runs where.** Per town, three passes a frame: a snapshot of where
  everyone is, the leaders (their path's edge, the neighbours' slowing and
  stepping aside, the side of the street, the step along, the ground, the
  trail for the group) and the group members on the leader's trail; each
  writes its place into the models' `posYaw` at the slot `onPlaced` gave.
  The people's state lives in the crowd's own buffers, in the town's own
  frame (Babilonia is ~90 units from the map's middle: a float's step
  there is ~8 cm). `posYaw` is only an output: a new list of copies writes
  the CPU's (read-back) places there, and the same frame's passes write
  the GPU's over them. The CPU keeps the decisions (crowd.ts `brain`:
  `wait` counts a wait down and sets off on a new route, `arrive`): a new
  trip goes as a command (its stretch of a path pool, its length, a trip
  number the pass adopts when it changes), so the CPU never writes what the
  GPU steps. Places and arrivals come back at 5 Hz (picking, walking among
  them, the statistics): a person waits up to 0.2 s longer at a stop.
  Neighbours: all pairs of a town's leaders, from the snapshot (the CPU
  stepped them in order, each seeing those before it moved).
- **Ground** (crowdGround.ts): a patch of the drawn ground's own vertices
  round the town's streets, at full relief, sampled with the mesh's
  two-triangle rule times the relief (a uniform), then the raised courts,
  platforms and steps as boxes or outlines (townBuild.ts surfaceOf). Which
  grid draws the ground there isn't asked of the scene: ultra, fine, the
  detailed map's every other sample and the wide map's are tried, finest
  first, against the CPU's ground at 64 points; the first within 1 cm is
  kept (a 2 m grid otherwise). A new ground epoch checks the patch at 48
  street points and makes it again only if it moved. Feet against the
  CPU's `surfaceAt` (?depurar `towns.crowdFeet`), every person and group
  member, read back:

| Town | grid | worst foot (mm) |
|---|---|---|
| Jerusalén 30 (600 people, 684 in groups, 2 raised: the temple mount) | ultra | 0.16 |
| Capernaúm 30 (98) | ultra | 0.03 |
| Cesarea 30 (564) | ultra | 0.004 |
| Babilonia -539 (600, 7 raised) | wide | 0.007 |
| Éfeso 55 (600) | wide | 0.04 |

- **Contact shadows**: contactShadows.ts leaves driven copies out; each GPU
  town draws its own cards (one instanced draw, the same falloff and
  look) from the places the passes wrote that frame, the range and fade in
  the vertex stage: they don't trail the walkers.
- **The same behaviour.** Jerusalén's street, 40 s each, sampled every
  0.5 s (`towns.crowdStats`), one build, `?gente=cpu` against the default:

| | CPU | GPU |
|---|---|---|
| trips begun a minute | 603 | 591 |
| share walking | 0.904 | 0.905 |
| speed mean (m/s) | 1.208 | 1.208 |
| speed p10 / p90 | 0.92 / 1.43 | 0.85 / 1.65 |
| nearest other, p10 / p50 (m) | 2.24 / 13.7 | 2.12 / 13.5 |
| closer than 40 cm (pairs a sample) | 4.3 | 4.2 |
| group member from its leader, mean / p90 (m) | 1.53 / 2.19 | 1.53 / 2.19 |
| feet off the surface | 0 | 0 (< 0.2 mm) |

  The wider speed spread on the GPU is the measurement's: its places come
  back at 5 Hz, so a 0.5 s sample spans 0.4-0.6 s of walking.
- **Measured** (bench lock, load 4-7; the base build served beside the new
  one; the phone proxy slows the CPU 4× but not the GPU, so its GPU column
  says nothing of an iPhone's):

| Jerusalén 30 | before | after |
|---|---|---|
| Mac street probe: crowd `step` self time | 26.8 ms/s (~0.45 ms a frame) | gone |
| Mac street probe: towns part / models part (ms) | 0.39 / 0.95 | 0.06 / 1.96* |
| Mac street probe: JS allocation | 39.6 MB/s | 16.9 MB/s |
| Mac street probe: GPU compute | 0.95 ms | 1.31 ms (600 people, all pairs) |
| Mac frames, street, 2 runs: towns part (ms) | 0.43-0.92 | ≤ 0.05 |
| Mac frames, street: mean / p95 (ms) | 16.7 / 16.7-16.8 | 16.7 / 16.7-16.8 |
| phone frames, street, interleaved: towns part (ms) | 0.36-0.40 | 0.05 or under |
| phone frames, street: models part (ms) | 1.48-1.49 | 1.19-1.25 |
| phone frames, street: mean / p95 (ms) | 17.0-17.1 / 16.8 | 17.1 / 16.8 |
| phone frames, 1 km: towns part (ms) | 0.30-0.32 | 0.05 or under |
| phone street probe: crowd `step` self time | 13.9 ms/s | gone |

  (* the probe's models part varies run to run, 0.95-2.0 ms on both builds;
  the frame runs read it 0.97-1.46 before, 0.96-1.15 after.) Hitches from a
  settled map (`--hitch year,fly,story`), longest frame (frames > 50 ms):

| | Mac before | Mac after | phone before | phone after |
|---|---|---|---|---|
| year -1000 → 30 | 83 (2) | 50 (1) | 233 (6) | 150 (5) |
| fly | 67 (2) | 33 (0) | 133 (29) | 100 (23) |
| story | 150 (5) | 100 (2) | 233 (32) | 183 (9) |

  No new hitch; a town's crowd is handed over on the frame budget (its
  ground's patch in steps, then its passes made and run once there), and
  the passes of every town are the same shaders (counts as uniforms), so
  they share pipelines. The draws at the street read 84 in the very first
  run of the base build and 120-125 in every later run of either build:
  the view's own variance, not this change.
- **Second pass (same day).** A town's GPU crowd is let go with its town
  (its buffers and passes disposed); the read-backs keep each walker's
  place on its trip (`p.i`, `t`, side) on the CPU, so a town handed over
  again goes on from there (the groups' trail starts again). Between
  read-backs the CPU's copies glide on at the last read-backs' speed, so a
  chosen walker's box and tag (inspect.ts reads `inst.position` every
  frame) no longer jump 5 times a second. Year switch in rounds
  (`cambio-de-año`, one build, default against `?gente=cpu`): Mac heap
  after GC 876-877 MB flat (CPU 865-866), GPU 730 MB flat (CPU 708: the
  crowds' buffers and passes, ~22 MB with Jerusalén's 600); phone proxy
  heap 538-549 flat (CPU 556-561), GPU 342 both. The statistics again over
  60 s each:

| 60 s, Jerusalén's street | CPU | GPU |
|---|---|---|
| trips begun a minute | 264 | 276 |
| share walking | 0.970 | 0.966 |
| speed mean, p10 / p50 / p90 (m/s) | 1.199, 0.92 / 1.20 / 1.42 | 1.209, 0.91 / 1.20 / 1.42 |
| nearest other, p10 / p50 (m) | 1.87 / 12.2 | 1.84 / 12.3 |
| closer than 40 cm (pairs a sample) | 0.3 | 0.5 |
| group member from its leader, mean / p90 (m) | 1.67 / 2.22 | 1.67 / 2.36 |
| feet off the surface, p99 / max (m) | 0 / 0 | 0.005 / 0.29 |

  (The feet here are the CPU's gliding copies, not what is drawn: the
  read-back itself stays within 0.2 mm; a walker who stops between two
  read-backs glides on for up to 0.2 s.)
- **Limits.** No automatic fallback: a town whose hand-over failed would
  stand still (none seen). The walkers' pass binds 8 storage buffers, the
  WebGPU default limit per stage: nothing more can go in it without
  packing. The towns' `walkers` (flocks) and the camp's crowd stay on the
  CPU. The phone proxy slows the CPU only, so the GPU's all-pairs pass
  (+0.36 ms compute on the Mac at 600 people; phones have 160) is
  unmeasured on an iPhone. New tool: scripts/bench-map/perf/errs.mjs (a
  page's errors while the map opens, for a map that never comes).
- **Found on the way**: TSL names every `Loop` variable `i`, so a loop
  inside another reads the inner one where the outer was meant (the
  raised surfaces' outline test put the whole town on the temple mount's
  court): name them (`name:`; three's types don't list it).

**For other owners, found on the way:**
- Package 4: the planting worker's chunk is not in the offline save
  either (sw.js `lazyChunks` looks one level deep, as for the towns'
  worker); offline, the plants are planted on the main thread.
- Package 4 / package 1: every `pushModels` hands ~100,000 copies to
  `models.set`, whose staged placement (1,500 copies a step on phones)
  takes over a second there and is cancelled by the next push. Before the
  300 ms pause above, panning cancelled it ~25 times a second; it is still
  cancelled every 300 ms while the camera moves. A placement that keeps
  the copies unchanged since the last list (the towns' and the trees'
  arrays are mostly the same) would end that.
- The year hitch's 1.2 s frame on the phone proxy is the first draw of the
  new year's models (pipelines), above.

### Package 4: frame loop, labels, loading (after package 0 is done; then owns scene.ts)

Files: scene.ts, labels.ts and webgpu/labels.ts (placing), inspect.ts,
BibleMap.tsx, Inspector.tsx, landmarks.ts, stories.ts, story.ts,
src/app/useSpeech.ts, src/app/estudio/mapa/page.tsx, public/sw.js,
src/app/offlineFiles.ts (chunks), next.config.js, scripts/build-terrain.mjs
(preload manifest only).

Order:
1. #18 (labels on change) and #17 (hills amortised).
2. #8 (lazy JSON).
3. #9 (preload).
4. #19 (idle frames).
5. #12c and #12d.
6. #27 (prefetch the next story step, on package 0's scheduler).
7. #26: done 2026-12-11.

Acceptance:
- Load scenario at 4g: map ready ≤ 5 s, longest task ≤ 500 ms.
- Package 0's first-minute and hitch acceptance still holds.
- Probe: labels ≤ 0.15 ms on a still frame.
- Initial JS of /estudio/mapa −150 kB brotli (`next build` output).
- Offline save still works (`npm run build && npx next start -p 3001`, save,
  go offline, reload).

#### Package 4 status (2026-12-11)

Done (each in its own commit on the package's branch):
- **#18, labels only on change.** `placeLabels` runs when the camera's
  matrices, the canvas size or what the names show changed (states, the
  year, hover, relief, layers, fonts, walking, Cine), while a fade runs,
  and twice a second when still (a streamed hill may hide a name). The
  orders are sorted only on such a change; the sprite keys are made once
  per marker and state and the quads reuse their records: no garbage a
  frame.
- **#8, lazy data.** `people.json` (people.ts: loaded in idle time after
  the first picture; `?persona=` and a person's card wait for it),
  `voice-clips.json` (useSpeech.ts: the games ask at mount, the map with
  its first line; a line spoken before it arrives waits for it), and
  `territories.json` with three.js (Inspector loads territories.ts with
  the scene's chunk; the weather controls are lazy, weather.ts needs
  three) are off the page's first load.
- **#9, preload.** page.tsx preloads terrain.json, the two coarse height
  maps and the three photos (`ReactDOM.preload`, names from terrain.json
  at build). terrain.ts's file worker reads them from the HTTP cache, so
  the scene waits for each preload to finish (3 s at most) before the
  worker asks: nothing downloads twice. The scene's chunk is asked for as
  BibleMap's module runs, and the WebGPU chunk while the adapter is asked
  for.
- **#19, idle frames.** With the camera still, no touch, flight, walk,
  film, story, creative day, label fade or TRAA settling for 1.5 s: at
  most 60 pictures a second while people (closer than 3 units), birds,
  travellers, fire or weather show (every other frame on a 120 Hz iPad),
  and 30 when only far water and clouds move. Dynamic resolution doesn't
  read the let-go frames. `?reposo=0` draws every frame; the bench's frame
  scenarios set it. Quality: on a 60 Hz screen nothing that moves near
  the camera changes; the 30 Hz case is the high view without birds.
- **#12d.** The scene's world matrices are updated once a frame, just
  before drawing; three no longer walks the scene in every `render()` of
  it. With shadows off (the WebGPU default) the scene is rendered once a
  frame, so the gain there is ~0; with shadows on, a walk per cascade.
- **#27.** While a story's step plays, the next step's ground tiles round
  its place (3×3 fine and ultra; the centre alone on phones) and its
  characters' models are fetched into the HTTP cache in idle time.
- **Package 0's leftovers:**
  - the ground's painting in a worker (terrainPaint.worker.ts, terrain.ts's
    own code with an OffscreenCanvas; the pixels go back into the page's
    canvases, so all that reads them is unchanged): the coarse maps at
    load and every streamed fine tile. Started from a Blob over the
    bundler's chunk list (bundledWorker.ts, the same as package 3's towns
    worker): made the bundler's own way it never answered, because the
    shared worker entry ran masonry's worker in its place. Waited for
    250 ms at most at load; a worker that doesn't run leaves the painting
    to the main thread as before (`scene.debug().paint`: terrain "worker",
    32 tiles in the worker at the 1 km pose). Painting a tile as a
    frameWork step instead was measured and dropped (Cine on the Mac went
    from 21 to 38 frames over 50 ms);
  - the borders' id maps and the far towns' symbols built in budgeted
    steps at a year change, swapped in whole, a newer year cancelling the
    older;
  - a model kind's new draws, arriving while the view is still, wait
    hidden (1.5 s at most) while their pipelines are made together;
  - masonry's worker: checked, it runs (`scene.debug().masonry`: via
    worker, the atlas in 435 ms on the Mac);
  - the bench: `--profile` for `--hitch` and `--first-minute` (a CPU
    profile named through the source maps), and the pictures shown
    (getCurrentTexture) besides the display's frames, since held or
    let-go frames keep rAF short while showing nothing new.
- **After the other packages' merges (coordinator's items):**
  - `groundOf` walks the loaded tiles' grounds by index (`GroundMap`: a
    Map that also keeps an array), no iterator per lookup in the crowds'
    step. The street probe's heap growth reads 3–14 MB/s from run to run
    on the final build (before: 14.1; a collection inside the probe's
    window makes it swing): the target of 0.5 is not reached, and the
    probe needs a longer window (or an allocation profile) to say where
    the rest comes from.
  - public/sw.js scans the chunks it saves for the chunks they load in
    turn, to any depth: every worker's chunk list (towns, planting,
    masonry, the ground's painting) is reached from the map page (checked
    on the build: the one-level scan missed 2–4 chunks of each).
  - Journey lines blend on the GPU (webgpu/index.ts `RouteLineMaterial`):
    three's see-through wide line mixed itself with a mipmapped copy of
    the frame (`viewportOpaqueMipTexture`, a full-screen copy and mip chain
    every frame, ~47 MB at 2×). The sea's shallows keep their own copy
    (`viewportSharedTexture`, no mips), now the only one.
  - `post.warm`'s hold: `scene.debug().warmStalls` lists, for a warm that
    passes `WARM_HOLD_MS`, its target, progress and the GPU pipelines still
    pending (`createRenderPipelineAsync`, by label). The storm (Mac and
    phone proxy, 30 s each) and the full bench's tormenta showed no stall,
    so the cause is not found; the cap stays as the guard.
  - The batched ground (terrainBatch.ts) has a shared all-zero `normal`
    (four signed bytes a vertex, sent once), so three's batch shader no
    longer warns `Vertex attribute "normal" not found` per pipeline. The
    ground's material never reads normals.
- **The year change's phone frame (~1.1 s): settled (release check,
  below).** The draw warm never ran at a year change: every new draw
  counted as "moving" (the camera nudged by the ground under it,
  keepToGround, counted as a move), and it watched only the models. Of
  the ~30 pipelines made in the frame, 13 draw and 6 compute ones came
  from the models' buffers growing (32,768 → 131,072 copies: every pass
  and every draw's material made anew), 6 from the road strip (three
  drops a pipeline with its last user, and the old strip was freed before
  the new one was drawn), the rest from the towns' new meshes and the
  journeys' lines.
- The journeys' lines, checked by eye at 20 km against main: the same
  lines and colours, the edges a little softer. The ~47 MB and the single
  remaining copy are read from three's code (Line2NodeMaterial's
  `viewportOpaqueMipTexture`), not measured.

Caveats: the phone proxy slows the page's thread, not its workers, so
the painting worker's gain on the first picture (3.6 → 2.6 s) is larger
there than a real iPhone will see. Idle frames were judged by their rule
(what moves near the camera keeps 60), not by eye: the owner should look.
The ground's zero normal (three's fallback was (0, 1, 0)) was seen with
shadows off only, and the bench that prints page warnings hasn't run on
that build, so the warning's end is not yet confirmed.

Not done here: #17 (now package 2's terrainBatch.ts), #12c (the post
chain's passes, package 5), #26 (until the owner drops WebGL). The Éxodo's camp
is laid out in budgeted steps now (release check, below). The street's heap growth
(3–14 MB/s, target 0.5).

Measurements (`npm run bench:mapa`, Mac; `--phone` the iPhone proxy,
CPU ÷4). "Before" is the build at d721ad8 + package 2's 1fd00af; "main" is
local main at f9568b4 (packages 1, 2, 3, 5 merged) without package 4;
"after" is that main with package 4 (the same commits). Hitch cells:
longest frame ms / frames > 100 ms / frames > 50 ms (their ms) / picture
gaps > 100 ms (longest).

First minute (first picture s, frames > 100 ms after it, longest ms):

| | before | main | after |
|---|---|---|---|
| Mac cold | 1.36, 0, 83 | 1.14, 0, 83 | 1.15, 0, 67 |
| Mac warm | 0.97, 0, 83 | 1.07, 0, 67 | 1.01, 0, 67 |
| phone cold | 3.44, 2, 350 | 3.63, 2, 233 | **2.61**, 2, 233 |
| phone warm | 3.46, 2, 333 | 3.52, 2, 233 | **2.53**, 2, 217 |

Hitches, phone:

| | before | main | after |
|---|---|---|---|
| story | 500 / 22 / 26 (4934) / 24 (608) | 267 / 3 / 12 (1184) / 4 (201) | 267 / 2 / 6 (783) / 3 (187) |
| cine | 1883 / 25 / 32 (8483) / 25 (1736) | 1317 / 4 / 59 (5651) / 3 (149) | 1317 / 3 / 33 (3684) / 1 (179) |
| year | 200 / 1 / 8 (683) / 0 (90) | 1200 / 4 / 7 (2083) / 4 (1133) | 1133 / 3 / 6 (1850) / 6 (1029) |
| new-era | 217 / 1 / 11 (834) / 0 (99) | 250 / 2 / 3 (467) / 2 (195) | 283 / 2 / 2 (400) / 4 (211) |
| fly | 300 / 20 / 25 (4666) / 20 (301) | 150 / 4 / 36 (2684) / 2 (126) | 117 / 2 / 27 (1950) / 0 (100) |

Hitches, Mac:

| | before | main | after |
|---|---|---|---|
| story | 150 / 3 / 5 (567) / 3 (176) | 67 / 0 / 2 (133) / 0 (69) | 67 / 0 / 1 (67) / 0 (64) |
| cine | 533 / 4 / 21 (2001) / 3 (145) | 417 / 1 / 2 (483) / 0 (61) | 333 / 1 / 1 (333) / 0 (58) |
| year | 667 / 2 / 4 (917) / 3 (427) | 317 / 2 / 2 (433) / 2 (301) | 283 / 2 / 2 (400) / 2 (260) |
| new-era | 133 / 1 / 2 (200) / 1 (136) | 67 / 0 / 1 (67) / 0 (65) | 50 / 0 / 0 (0) / 0 (60) |
| fly | 117 / 1 / 17 (1267) / 1 (123) | 67 / 0 / 1 (67) / 0 (70) | 67 / 0 / 2 (117) / 0 (57) |

(The storm: 17 ms longest everywhere.) The phone's year change got worse
between "before" and "main" (the merged packages' work, see above); with
package 4 it is a little shorter.

Load (`--load`): with no throttling the map is ready at 1039 ms (before
1138). At 4g it reports 3.02 s (before 1.55 s), within the ≤ 5 s target,
longest task 309 ms (≤ 500): before, the 4 MB of coarse terrain were
fetched by terrain.ts's worker, whose requests CDP's throttling doesn't
slow (the run counted 0 MB of them); now the page's preload fetches them,
throttled. Probe: labels 0.06–0.09 ms on a still frame (before 0.16;
target ≤ 0.15). The map page's first JS: 266 kB brotli in 14 files
(before 500 kB in 19; target −150 kB). Same-pose screenshots: unchanged
ground, labels and towns (lookdiff; the 1 km and 20 km pictures differ
between any two runs by the fields' planting and drifting cloud, the
same between two runs of the before build). bench/baseline-baja.json is
from 1651fba (package 4 with packages 2, 3 and 5 merged, before package 1's
follow-ups; load 1.3): saving it again on the final build was refused at
load 57 (other agents' runs), to be redone on a quiet machine.
Offline: checked by running the service worker's chunk scan over the
build (every chunk the map page can load, its workers' included, is
reached), not by a save and reload in a browser: that is still to do.

### Package 5: GPU passes and post (after package 0 steps 1–2; post-processing is in `main`)

Files: webgpu/post.ts, webgpu/shadows.ts, webgpu/sky.ts, sky.ts,
webgpu/water.ts, webgpu/waterWaves.ts, webgpu/weather.ts, webgpu/vfx.ts.
scene.ts: only `setRatio` and the post call, with package 4.

Order:
1. Price every effect by frame-time ablation with package 0's `--ablate`
   (post, bloom, TRAA vs SMAA, shafts, shimmer, clouds, weather, shadows 1
   and 2). Put the table in estudio.md.
2. `post.warm()` for package 0's step 5 (early: package 0 calls it).
3. #16 (TRAA upsampling, render scale, dynamic resolution on the pass).
4. Post targets: half floats only where needed, ping-pong reused; check
   memory at 2×.
5. Expose `post.depth()` for package 1's Hi-Z.
6. #25 (water mips, half-resolution clouds).
7. Shadows: why the passes cost with no casters (plans/estudio/rendering-light.md), and cached
   far cascades; the default stays off until the ablation says they fit
   3 ms.

**Status (2026-12-11): done, numbers provisional** (load 2-5 with other
benches queued; redo `--runs 3` on a quiet machine). Details and tables in
plans/estudio/post-processing.md "Post-processing" (Package 5) and
plans/estudio/rendering-light.md "Bakes, shadows and AO".
1. Ablation: done for post, glow, TRAA/SMAA/none, shafts, grade, clouds,
   shadows and upsampling, on the Mac at 2× and the phone proxy, in scenes
   where the gated effects run (new bench scenarios `ocaso`, `noche`; each
   row records which effects ran). Glow, shafts, grade and clouds are under
   ~1 ms; TRAA ~1-1.5 ms (Mac 2×), ~2-3 ms (phone); shadows +3.5-4.9 ms.
   Street: shadows +3.6 ms (AO on), shadows 2 +2.9, weather off in the noise.
   The storm scene froze under package 0's warm (`warming` stuck): a 3 s cap
   added in post.warm; the stuck compile is package 0's to find.
2. `post.warm()`/`warmPasses()`: package 0's; added a warm of the new chain
   on a Gráficos switch, and the idle effects' targets released after the
   warm (pipelines kept).
3. #16: done as an option, not the default (TAAUNode; `?escala`,
   «Reescalado»: No / Automático / 75 %). −37…−44 % mean frame at 2× at
   0.67 (acceptance −25 %: met); screenshots (`bench:mapa --shots`): very
   slightly softer settled, softer fine ground detail in motion, so off by
   default (quality first). «Automático» moves the pass with dynamic
   resolution and keeps the canvas sharp.
4. Targets: done. 180 MB at 2× (≤ 200: met; was ~255, ~400 after a warm).
5. `post.depth()`: done (package 1 wrote the accessor it reads; its doc notes the pass scale).
6. #25: the sea's far patches' mips by turns: done. Half-resolution clouds:
   not done, the clouds measured in the noise.
7. Shadows: why they cost (draw submission per cascade, the lookups);
   far cascades cached while nothing moves. Default stays off (over 3 ms).
Phone defaults: SMAA and no shimmer (package 0's, now `LOW_TIER_DEFAULTS`),
confirmed by the phone ablation; saved settings from before (version 2,
every key) no longer hide a changed default (only chosen keys are saved).
Dynamic resolution on the pass checked on the phone proxy (scale 0.5).
`--compare bench/baseline-uncapped.json` (single runs, against another
commit's baseline taken at load 36-100): means 27.7 → 11.2 ms (1 km),
14.9 → 8.8 (Mediterranean), 9.7 → 8.2 (story); p95 flagged (33 → 54,
27 → 44), not attributable (streaming and towns in single runs). The
always-on changes (targets, water mips, shadow cache) have no frame-time
A/B of their own.
Found for package 4: transparent Line2 routes copy the frame with mipmaps
every frame (47 MB at 2× and a full-screen copy and mip chain a frame).

Acceptance:
- Ablation table committed.
- At `--nitidez 2`, uncapped street: mean frame −25 % with upsampling on;
  screenshots at street level side by side (owner judges).
- Post target memory at 2× ≤ 200 MB.
- `--compare` passes.

Dependencies: package 0 steps 1–2 first (tools and baseline). Then 1, 2
and 5 in parallel with the rest of 0. Then 3 and 4 once 0 is done (they
share its files). Within that: 1.6 waits for 5.5; 5.2 early, for 0.5; 1.7 and 2.4 both re-import or re-layout assets, so they don't land in
the same deploy. Package 4's scene.ts lands first each day, and the others
rebase their small scene.ts lines on it.

### Release check (2026-12-11, local main + c44008d/d450d50)

Done before pushing main (live was d721ad8). Commits 24b4330 … d450d50.

- **Temple's west wall at street level:** bisected with same-pose shots
  (50ed694^ and 50ed694 built in worktrees) to 50ed694, where the west
  portico moved 8 m in onto the mount. The move is right. The cause was the
  orbit camera, which stood on the natural ground 39 m under the court,
  inside the mount, whose walls are drawn only from outside. The portico's
  old base, raised from the Tiropeón's floor, had hidden that. Now the orbit
  point and the camera stand on `towns.surfaceAt` (as walking does), and a
  flight lands on it. Side effect: panning from the street onto the mount
  lifts the camera ~40 m over a few frames, as a hill does.
- **Year change (-1000 → 30) on the phone proxy:** the frame made ~30
  pipelines and the longest was 1.1–1.8 s. Now 1 pipeline in the frame,
  longest 0.2–0.4 s; Mac 0.3 s → 0.10–0.15 s (c1db7c4). The draw warm now
  lets frames go on (`post.warm(..., hold=false)`): what is compiled waits
  hidden, and `post.restore()` puts the renderer's own target and MRT back
  every frame and at the warm's end, because three's compile steps leave
  the pass's MRT set. Without that, the road mask's and the cards'
  pipelines were built for the wrong outputs and every frame failed. The
  models' buffers start at 131,072 copies (~23 MB). The road strip's old
  geometry is freed 2 s late. `hitch.mjs` now lists warms, in-frame
  pipelines by object and output formats, the page's errors, and
  compute-pipeline stacks.
- **Camp:** laid out in budgeted steps, with the same tents (checked in
  Node against the old function for every stay and year). The next story
  step's camp is laid out ahead (`camp.prepare`).
- **Same-pose sweep against d721ad8** (Mac and phone, 16 poses each:
  Jerusalén 1 km, 3 km, street, temple court and air, night and storm;
  Babilonia 539; Belén; Mar de Galilea; the Mediterranean; story steps of
  Gabaón, Babilonia, Elías, Jesús on the lake and the camp at Sinaí; WebGL
  once): 0 page errors or warnings in every run. Differences, all intended:
  - Wilson's bridge and Robinson's stair;
  - the mount's west face and Barclay's gate seen from the street;
  - the camera on the court rather than inside the mount;
  - a greyer, denser city at 3 km (package 1's cards, the same on 4454d2f);
  - the lake's water in the Jesús story.
- **Benches** (load 3–9; today's floor is ~5 because of other projects, so
  runs were at `--quiet 7`, at most 25 min each):
  - `bench/baseline.json` re-saved: runs 1, both renderers, all default
    scenarios except `arrastre`. Everything held 59–60 fps except
    jerusalen-calle on WebGL (52.7 fps, p95 33 ms).
  - Phone proxy (WebGPU): 60 fps everywhere except the street (54 fps, p95
    33 ms). The year rounds were flat at 330 MB of GPU memory and ~530 MB of
    heap after a collection.
  - First minute: Mac first picture at 1.31 s cold and 1.47 s warm, no
    frame over 100 ms. Phone first picture at 4.5 s cold and 5.0 s warm,
    one frame over 100 ms (133 ms).
  - Hitches, Mac (longest ms): storm 17, story 150, cine 117, year 133,
    new-era 100, fly 67.
  - Hitches, phone (longest ms): storm 33, story 333, cine 400, year 233,
    new-era 183, fly 350.
  - The phone's story and fly look worse than the package 4 table, which
    was measured on a quieter machine. An A/B against 4454d2f at the same
    load, two runs each: story equal (317/467 vs 317/283 ms); fly better
    (250/133 vs 333/317 ms, frames over 100 ms 8/1 vs 17/14).
  - `baseline-uncapped.json` and `baseline-baja.json` were not re-saved:
    the machine never got quiet enough to price headroom.

## Bench matrix

Not run to the end: the machine stayed at load 33–134 all evening (other
projects' rustc and next builds, ffmpeg, another Chrome). The one finished
row, **Jerusalén 1 km, WebGPU, held to 60, with the profiler (load 33.5)**,
showed:
- 15.3 fps, mean 66 ms, p95 150 ms, a 2.1 s long frame;
- the profiler's GPU figure 15.05 ms (the new, undivided sum of
  timestamps);
- CPU parts: render 29.2 ms, vegetation 7.0 ms, models 5.4 ms, towns 1.4 ms;
- 721 MB of GPU memory, a 972 MB heap;
- **no page errors or warnings** with the shared card depth.

Swamped, so these numbers don't rank anything. `scripts/bench-map/perf/matrix.sh`
is the matrix to run on a quiet machine (package 0, step 2):
- A: 1 km, errors;
- B: `--memoria baja`, 1 km and the year rounds;
- C: uncapped, ×3 interleaved, at 1 km, street, the overview, the story
  and the storm;
- D: ablations at street and 1 km, uncapped: `post=0`, `nubes=0`,
  `clima=0`, `bosques=0`, `sombras=1`;
- E: (gone: WebGPU only since 2026-12-11).

**The baseline** (`bench/baseline.json`, 49cd28c) predates post-processing
and the profiler fix. Its `gpu` values are the old quarter figures, so
`--compare` will flag GPU ×4 until package 0 re-saves it.

## Package 6: freezes while zooming, and smooth levels of detail (owner, 2026-12-18)

The owner: "hiccups and even total freezes at different distances", worst
on the M4 iPad Air, even in views with little in them; and levels of
detail that pop. They asked for sturdier optimizations and smoother
transitions.

**Measured first** (`--hitch zoom`, new: 20 km over Jerusalén down to the
street in 8 s and back out in 6 s; Windows PC with Chrome for Testing,
whose CPU is faster than the iPad's):
- 42–48 pipelines were made inside frames during the zoom, none warmed:
  - 22–27 for the painted roads' near mask (roads.ts): each new ring
    geometry disposed the old one first, three released the pipeline with
    it, and the next draw compiled it again (first taken for card bakes:
    every model has its offline card);
  - compute passes started for the first time at some distance: models'
    passes from `update`, a town's crowd from `add` (`warm()` dispatches
    them, so the compile is still synchronous, only moved);
  - a few scene materials (three `MeshBasicNodeMaterial`s on a plain
    `Mesh`, lines), each made twice (with and without the glow output).
  - Safari compiles a pipeline far slower than Chrome on Windows: each of
    these is a likely iPad freeze, and they happen at the distances where
    something first appears. That fits the report.
- With `--phone` (CPU ÷4): 15 frames over 100 ms; a 0.5 s one as the zoom
  starts; budgeted steps far over their budget (placing ~100k copies:
  the first step 93 ms even on the PC; `dressCode` allocated two arrays
  per copy).
- Not the cause: the models' GPU culling (frustum, occlusion pyramid) works,
  and empty draws are dropped after 2 s. The CPU work that doesn't follow
  the view (placing copies, building towns, roads) is what overruns.

**Plan:**
1. No pipeline made inside a frame while the camera moves:
   - card bakes compile their bake pipelines with `compileAsync` and wait
     for it (yielding) before drawing;
   - compute passes compiled with `renderer.compileComputeAsync` before
     their first dispatch (the models' passes at start, a crowd's before
     it is added);
   - the remaining scene materials warmed when they are made.
2. Budgeted steps kept within the budget: placing copies cut finer (the
   first step too), no allocation per copy.
3. Smooth levels:
   - a copy within a band at each level's limit is drawn by both levels,
     each dithered (the same pattern, complementary), so one dissolves
     into the other; the cards the same at the last limit. Only copies in
     a band pay; their draws use a dithered variant of the material;
   - the level scale (screen size, triangle budget) eased over about a
     second instead of jumping;
   - the next nearer level asked for a little before it is needed;
   - the far cards tinted by each person's clothes.
4. Measure again: `--hitch zoom`, with and without `--phone`, and the
   frame scenarios.

The bench now runs on Windows too (Chrome for Testing's win64 build,
`taskkill` for its process tree, file paths through `fileURLToPath`).

**Done (steps 1–2, 2026-12-18):**
- `keepPipelines` (webgpu/index.ts): a pipeline or program let go is kept
  (up to 400, the oldest dropped first), so a geometry disposed and made
  again finds its pipeline still there. This was the roads' 25 recompiles.
- The scene's own draws and the sky's cube map make a missing pipeline
  asynchronously (webgpu/asyncPipelines.ts, as the water's mirror did): the
  object is left out for a frame or a few instead of the frame waiting for
  the compile (the clouds first seen from under them, a crowd, a new
  material). `?pipelines=frame` restores three's way, to compare.
- Compute passes compiled with `compileComputeAsync` before their first
  dispatch: the models' cull, occlusion pyramid and feet, a crowd's steps.
  Until then the old cull runs, without the occlusion test.
- Card bakes in the browser compile their pipelines into the bake's target
  first (post.warm with the bake's scene), then draw.
- Budgets: copies handed over once a frame at most (trees, travellers,
  field workers and creation each pushed their own list of ~175,000);
  the contact shadows' and wakes' sorting of that list and the placement's
  first pass in steps; `dressCode` no longer allocates.
- Measured, `--hitch zoom`:

  | | longest | frames > 50 ms | > 100 ms | pipelines made in a frame |
  |---|---|---|---|---|
  | PC, before | 133 ms | – | 1 | 48 |
  | PC, after | 33 ms | 0 | 0 | 0 |
  | `--phone`, before | 517 ms | 59 | 15 | 13+ |
  | `--phone`, after | 317 ms | 54 | 11 | 0 |

  The phone proxy's longest frame is the first of the zoom in every run,
  the old way too, with no script sampled in it. Not reproduced in a
  headed tab at the phone's size and pixel ratio with 4× CPU (dynamic
  resolution on): the first moving frames there were under 40 ms, and no
  call over 17 ms. Most likely the headless emulation, but unproven.
  What remains on the phone proxy is the towns' swap (~170 ms at 4×: the
  hand-over to roads, farmland and the models) and frames of 80–130 ms of
  ordinary work at 4× CPU.
- Seen once in six async runs: a route line's (Line2) pipeline refused by
  WebGPU for a colour output it lacked; not in three more runs. Worth
  knowing: three never retries a pipeline whose async creation failed, so
  that line would stay undrawn until the page is reloaded.

**Done (step 3, smooth levels, 2026-12-18):**
- A copy within 10% below a level's limit (by its size on screen) is drawn
  by that level and by the next, or by its card past the last level. Both
  use the same screen dither, complementary, so the copy dissolves from
  one into the other across the band (webgpu/models.ts `FADE`).
  - The fade rides in the list entry's top bits (7 bits how far through the
    band, 1 bit nearer or farther), so the cull and the shader can't disagree
    and nothing is remembered per copy. A seek or a jump can't leave copies
    half faded.
  - Only the fade draws (a second draw of each part, its material with a
    `maskNode`) and the cards (which already alpha-test) discard pixels. The
    plain draws keep no discard, which matters on Apple GPUs (hidden-surface
    removal).
  - A level fades only once its fade draws are compiled, off the frame (the
    warm chain). A fade draw or card is shown only when the cull asks for it
    (bits in the loaded mask). Until then the copy switches at the limit as
    before, at most a fifth of a second.
- The level scale (screen size × the triangle budget's bias) is eased over
  ~0.4 s. The budget's ×0.85 steps and dynamic resolution had moved every
  limit at once.
- The next nearer level is asked for at 1.5× its distance (1.25× on
  phones), and the card through the last band.
- Cost: a band of 20% doubled a third of the copies and cost +1.5 ms GPU at
  Jerusalén 1 km uncapped on the PC. At 10% it costs +0.1 ms there and
  nothing in the storm (`--ablate fundido=0`, 3 runs each). The zoom: PC
  longest 50 ms, no frame over 100 ms, no pipeline made in a frame.
- Not done: the far cards tinted by each person's clothes (a card has no
  body to say where the dye goes; the cards are baked in the model's own
  colours). With the dissolve, a person changes colour across its band
  instead of at once.
- `?fundido=0`: levels switch at their limits as before.

**After the deploy (owner, 2026-12-18): big screens and era switches.**
- The owner asked whether a 4K or Retina screen draws at full resolution:
  yes. Up to 2 pixels per point (this PC's 4K panel at 150 %: all
  3840×2160), and dynamic resolution only came down to 1 pixel per point.
  The bench's desktop runs were 1470×745 at 1× with the sharpness held, so
  they never saw it. `--display 2560x1440@1.5` (or `1512x982@2`, a 14"
  MacBook Pro) now measures as a real screen, dynamic resolution on.
  - «Reescalado» automático is now the default on Macs and iPads
    (graphics.ts; phones keep it off with their SMAA). When frames come
    slow, the scene pass goes down to half the canvas, rebuilt by TAAU. The
    canvas and the names stay sharp. Steps of 0.5 when frames are under ~30
    a second.
  - On the PC's GTX 1080 Ti it changes nothing measurable: the zoom at 4K
    had no frame over 50 ms, upscaling on or off. It's for the iPad's and
    Mac's GPUs.
- "Specially noticeable when changing eras, specially Jesus time": new
  `--hitch era-move` (Jerusalén, -1000 → 30, then circling and zooming at
  once). A 1,850 ms frame. Jerusalén 30 E.C. is ~175,000 copies with its
  trees, fields and crowds (the comment said 55,000), past the copies'
  starting room of 131,072. Every first visit to that era rebuilt the
  buffers and compiled the six compute passes inside the frame. They now
  start at 262,144 (what it grew to anyway; ~25 MB more GPU memory from the
  start). Longest frame 83 ms at 4K, 100 ms as a Retina Mac, 133 ms on the
  phone proxy; none compiled in a frame.
  - Left: growing past 262,144 still compiles in the frame. It should build
    the new passes off the frame and swap them in.
- The iPhone "keeps frozen" (owner, 2026-12-18; already before today: the
  picture stops). `--first-minute --phone`: two frames of 1.0-1.3 s some
  10 s after the first picture (2-4 s in a traced tab), with no pipeline
  made. A trace named them: three building shaders (TSL to WGSL, on the
  CPU) for the models' draws, synchronously, in the frame.
  - The models' draws are plain meshes with `count` > 1, and three puts the
    object's id in the shader cache key of such a mesh. So the 35 draws of
    one shared material (the code-made houses) built 35 identical shaders,
    ~33 ms each on the proxy. `shareShaders` (webgpu/index.ts) keys a mesh
    marked `userData.sharedShader` with the count taken as 1. Their
    per-draw values are object uniforms, so one shader serves all.
  - A new draw was visible from its creation (its "seen" time), and three
    builds the shader of every visible mesh, even with no copies to draw.
    Now a draw is hidden until its shader is built (`Draw.ready`), and a
    level counts as loaded only then. The warm compiles stand-in meshes
    (same geometry, material and data, visible), since compileAsync skips
    hidden ones. Past 10 s a draw shows anyway, so a stuck warm can't hide
    a model for good.
  - Shader builds over 20 ms inside frames in the first 20 s, proxy tab:
    96 → 4. First minute (phone, cold): longest frame after the first
    picture 1,467 → 211 ms, frozen 3,267 → 1,165 ms.
  - The era switch on the proxy is unchanged: 85-98 frames over 50 ms with
    and without (the 48 above was one lucky run), longest 140-211 ms.
    Most of those are 53 or 70 ms, whole frame intervals: drawing speed,
    not stalls.
  - Left: a 2.4 s frame at 2.5 s in terrainPaint.ts, behind «Cargando»
    (before the first picture).

