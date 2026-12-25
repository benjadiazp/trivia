# Performance: measurements, benchmarks, memory

Moved verbatim from `plans/estudio.md` on 2026-12-22 (sections in their
original order; "below" and "above" in them may point to another file:
see the index "Moved sections" in `plans/estudio.md`).

### Quiet-machine measurements (2026-12-09)

Production build, 1470×692 at 1× (`?nitidez=1`), one tab, no other map
servers, load ~3.7. Year 30. Medians of 6 one-second readings, camera still,
then orbiting. GPU times come from different timers on the two renderers
(WebGL timer queries vs WebGPU timestamps), so compare fps and CPU first.

| View | Path | fps still / moving | GPU ms still / moving | CPU models ms moving | CPU render ms moving |
|---|---|---|---|---|---|
| Jerusalén ~1 km | WebGL, everything | 60 / 52 | 8.1 / 7.0 | 5.6 | 3.7 |
| Jerusalén street | WebGL, everything | 60 / 43 | 6.2 / 15.9 | spikes (models 100, towns 56: to investigate) | 17.5 |
| Capernaúm | WebGL, everything | 47 / 55 | 9.8 / 7.1 | 5.3 | 4.4 |
| Jerusalén ~1 km | WebGL `?spike` (same layers as WebGPU) | 57 / 54 | 14.9 / 11.2 | 5.8 | 3.4 |
| Capernaúm | WebGL `?spike` | 60 / 35 | 9.8 / 11.0 | 5.8 | 2.9 |
| Jerusalén ~1 km | `?webgpu` | 60 / 63 | 3.8 / 3.1 | 1.2 | 4.9 |
| Capernaúm | `?webgpu` | 59 / 59 | 4.0 / 3.2 | 1.7 | 6.6 |

- WebGPU holds 60 fps while moving where WebGL drops (Capernaúm 35 → 59);
  choosing what to draw costs 1.2-1.7 ms of CPU instead of ~5.8.
- three's WebGPU renderer spends more CPU itself (render 4.9-6.6 vs 2.9-3.4 ms).
- The towns, streets, fields and walls are not on WebGPU yet, so the full
  map is not compared; WebGL stays the default until they are.
- To investigate: at Jerusalén street level on WebGL, orbiting shows
  `models` ~100 ms and `towns` ~56 ms per frame in the profiler while fps
  reads 43 (likely rebuilds on some frames, or the profiler's window).

#### Where WebGPU's CPU went, and what was cut (2026-12-10, second pass)

Found by timing three's renderer from inside the page (its `_renderObjectDirect`,
`nodes`, `bindings`, `pipelines`, `backend.draw`) and a JS self-profile.
Not the per-draw uniforms: **27 of the 34 ms** of "render" orbiting at 1 km
(first lap, tiles streaming) went to `RenderObject.getMonitor()`, i.e.
three building the ground's whole shader again (~25 ms each) for each fine
tile that streamed in, about one a frame, because every tile had its own
`groundNodeMaterial`. WebGL never paid it: its tiles share a program by
`customProgramCacheKey`.

- **Ground**: one material per streamed level (`perTile`), each mesh
  bringing its pictures in `userData.ground`, read per object
  (`onObjectUpdate` on the texture nodes; textures sit in the per-object
  bind group, so each mesh keeps its own). Checked: 2,232 bindings over 29
  tiles, all their own pictures; tiles let go 800 km away and loaded again;
  no WebGPU errors, with and without `?sombras=1`.
- **Shared uniforms** (`shared()` in webgpu/common.ts, the models' clocks) in
  three's `renderGroup`: written once a render, not into every draw's buffer
  (its saving was not measured: render stayed about 10 ms).
- **Routes**: a journey's hops are one line (segment pairs), not a `Line2` a
  hop (Pablo's journeys were 40 draws).
- **Place names** on the GPU (labels.ts): see row 45.
- What draws now (census, WebGPU, Jerusalén 30 E.C.): street ~140 objects
  (terrain chunks 38, model draws 37, the rest towns, water, sky); 1 km ~50.
  At Jerusalén the small code-built pieces (stalls, presses, jars...) are
  not separate draws (they are model copies), so BatchedMesh would not save
  anything there (other views not counted);
  merging the terrain chunks would, a little (~40 µs each).

Busy machine only (load 10-60 all day: other projects' Playwright and
video jobs, other agents' map servers on 3050 and 3052 and their map tabs on
the same GPU), so this is a guide, not the quiet-machine figure. Same
protocol for both builds: production, 1470×689 at 1× (`?nitidez=1`), year
30, one full warm-up lap at 12°/s, then medians of 8 one-second readings
orbiting; nothing instrumented. CPU ms a frame by part:

| View | Build | Path | GPU ms | render | models | labels | towns | sum |
|---|---|---|---|---|---|---|---|---|
| 1 km | before (e7a6255) | WebGPU | 3.0 | 80.5 | 11.1 | 16.0 | 11.3 | 119 |
| 1 km | before | WebGL | 30.0 | 14.3 | 19.9 | 11.3 | 3.6 | 49 |
| 1 km | after (bf0feb4) | WebGPU | 1.8 | 10.9 | 5.1 | 0.5 | 3.0 | 19.5 |
| 1 km | after | WebGL | 30.8 | 7.2 | 26.7 | 0.6 | 2.2 | 36.7 |
| street | before | WebGPU | 3.1 | 79.6 | 7.5 | 8.0 | 4.5 | 99.6 |
| street | before | WebGL | 12.8 | 44.5 | 34.8 | 10.0 | 4.7 | 94 |
| street | after | WebGPU | 2.4 | 9.9 | 4.5 | 0.5 | 2.1 | 17.0 |
| street | after | WebGL | 19.9 | 7.2 | 16.3 | 0.4 | 1.5 | 25.4 |

(Vegetation, still planting during some runs, is left out of the sum.)
WebGPU's CPU is now below WebGL's at both views, and its GPU time a tenth.
**But** its frames still came slower on this machine (14 fps against WebGL's
16-18 orbiting: 74 ms a frame for ~20 ms of CPU in the page): something
outside the parts timed paces them. Not the GPU process: a long-task probe
(PerformanceObserver, orbiting at 1 km, tiles settled) found the main thread
in tasks over 50 ms half the time, 56 of them in 8 s at ~74 ms each, so each
frame is a ~74 ms task of which the panel's parts account for ~17 ms. The
rest is page work no part times: the first suspects are the tile streams
(they keep loading tiles while orbiting, and normal maps
are made only on WebGPU; not yet measured) and three's submit and timestamp queries
outside `render`.
So the default stays WebGL until the quiet-machine run (load under 3, no
other map tab or server) confirms it; the switch is still one line.

#### The untimed work found: tile churn and town rebuilds (2026-12-10, third pass)

Found with long animation frames (PerformanceObserver
`long-animation-frame`, scripts attributed by chunk and character): the
~55 ms a frame outside the profiler's parts was two timers, not three's
submit or the profiler.

- **Tiles loaded again and again.** The ultra stream (30 m, ~7.7 km tiles)
  had a budget of 24 while some 33 lie within its 25 km; over the budget it
  let go of the *farthest* loaded tile, often one ahead of the camera, while
  nearer ones behind it stayed, so orbiting reloaded the same tiles ~20 times
  a second (561 canvases in 10 s at Jerusalén from 1 km), each painted anew
  (`buildFineTile`; on WebGPU with its normal map too, about 3× the WebGL
  cost: ~500 ms a second in the paint after `loadTile`'s yield). Now tiles
  out of view go first, and the ultra budget is 40 (the ring around the
  camera, once seen, stays: +~150 MB of GPU memory at 1 km, 958 MB in all).
  The fine stream (~123 tiles within 160 km, budget 64) still swaps about
  one a second at street level while turning (left: a fine tile is ~6 MB).
- **Every tile rebuilt the towns by the camera.** A tile coming or going
  anywhere called `towns.reground()`, which rebuilt Jerusalén's blocks,
  monuments and streets (~1.3-1.8 s a time, ~600 ms a second orbiting) and
  moved every city symbol (~165 ms). Now the changed tiles' boxes go along
  (scene.ts `groundChanged(state.box)`): only towns whose reach (streets,
  exits, blocks, houses, walls, + 200 m) meets a changed tile are rebuilt;
  one past 30 km from the view is marked inexact and built again when the
  camera comes near (`setFocus`), and the city symbols move only inside the
  boxes. Checked: blocks' heights against `groundAt` at Jerusalén (3,320
  blocks) and Belén (181) identical to the build before.
- Both renderers paid for it (WebGL ~430 ms a second in the town rebuilds),
  WebGPU most. The profiler's own timestamps are not a cost worth counting
  (WebGPU at 1 km 60 fps with or without `?depurar`).
- `?medir` gives `window.mapa` without the profiler (no GPU timestamps).
- A WebGPU page that never got past «Cargando» (no canvas, seen in the
  benchmarks' headless Chrome with frames uncapped, third WebGPU page in one
  browser) now falls back to WebGL after 10 s (scene.ts); the cause (adapter
  or device request) was not confirmed, and the fallback has not been seen
  to fire.

Measured with the benchmarks (below), production build, 1470×745 at 1×,
year 30, 30 s warm-up lap at 12°/s then 10 s orbiting, a fresh headless Chrome
each run (Apple metal-3 adapter), load under 3 at the start of each.
**Held to 60 a second** (what the owner sees on a 60 Hz screen), three runs
each, with the profiler:

| View | Path | fps | mean ms | p95 ms | GPU ms | CPU parts ms |
|---|---|---|---|---|---|---|
| 1 km | WebGL | 60 / 60 / 60 | 16.7 | 16.7-16.8 | 12.5-13.5 | ~7-11 (models 5-9) |
| 1 km | WebGPU | 60 / 60 / 56 | 16.7-17.8 | 16.7-33 | 3.1-3.5 | ~4.5 (render 2.2, models 1.4) |
| street | WebGL | 52 / 60 / 60 | 16.7-19.1 | 16.7-33 | 11.8-12.1 | ~8-15 |
| street | WebGPU | 60 / 60 / 60 | 16.7 | 16.7-16.8 | 2.5-2.7 | ~5 (render 2.9, models 1.6) |

(the one WebGPU run at 56 fps had its CPU parts doubled, another load on the
machine; WebGL's 52 likewise.)

**Not held to 60** (`--uncapped`, no profiler; before = the build before the
fix, served from a copy), mean frame ms by round:

| View | Path | before (2 rounds) | after (3 rounds) | after p95 | LoAF ms/s before → after |
|---|---|---|---|---|---|
| 1 km | WebGL | 8.1 / 8.9 | 12.8 / 9.0 / 10.4 | 25 / 10 / 15 | 7 / 0 → 0 |
| 1 km | WebGPU | 13.9 / 16.7 | 15.0 / 12.9 / 9.3 | 25 / 25 / 12.5 | 562 / 603 → 0 |
| street | WebGL | 13.2 / 11.4 | 8.7 / 8.6 / 11.4 | 11-18 | 48 / 62 → 0-24 |
| street | WebGPU | 14.0 / 18.6 | 14.3 / 13.8 / 11.1 | 22-32 | 574 / 641 → 17-53 |

WebGPU's p95 before was 73-91 ms (the tile paints); after, 12-32. But
uncapped, WebGL is still faster in two rounds of three at both views:
WebGPU's frames are CPU-bound in three's renderer (`render` 4-9 ms against
WebGL's 1-3 ms when not held to 60), while WebGL's are bound by its GPU time.
**Decision: the default stays WebGL** (graphics.ts says why). At 60 Hz it is
a tie, WebGPU on about half the CPU and a quarter of the GPU time; on a
120 Hz screen (the M5 MacBook Pro's ProMotion, if the browser runs the map
at 120) WebGL would hold more frames. To the owner: which refresh rate the
map runs at on the Mac and the iPads decides it. **Next**: three's per-draw
CPU on WebGPU (merge the ~38 terrain chunks; the model draws' per-object
uniforms), the fine stream's swaps at street level (paint in a worker, or a
cache of painted tiles), then `npm run bench:mapa -- --uncapped` again.

#### Benchmarks (npm run bench:mapa, 2026-12-10)

The owner asked for automated benchmarks. scripts/bench-map.mjs serves the
production build (port 3056; `--build`, or `--url` for another server),
starts a fresh headless Chrome for every run (temporary profile,
`--enable-unsafe-webgpu`, muted; over the DevTools protocol with Node's own
WebSocket, no dependency) and runs the scenarios of
scripts/bench-map/scenarios.mjs for webgl and webgpu: Jerusalén 30 E.C. at
1 km and street level, the Mediterranean, Jerusalén 1000 a.E.C.'s courts from
250 m, Babilonia 539, a storm at Jerusalén, a story step (Babilonia 539, step
3), and the year switch -1000 → 30 (longest frame and task) followed by three
rounds of -1943, -1000, 30, -539, 50 (GPU memory and heap per round, for
leaks). Per scenario: fps, frame time mean/p50/p95/p99 and share over 20 ms,
long animation frames with the scripts behind them, the profiler's CPU parts
and GPU ms (`window.mapa.bench()`, panel hidden), draws, triangles, GPU memory,
heap; machine state (load, other 30xx servers, Chrome, GPU adapter). Results
in bench/results/ (git-ignored); bench/baseline.json is committed;
`--compare bench/baseline.json` exits 1 when mean or p95 frame time, the CPU
parts' sum or the GPU time is worse by over 10 % and 0.5 ms. `--uncapped`
lifts the 60 fps cap (both renderers sit at 16.7 ms otherwise),
`--wait-quiet` waits for load under 4.5 (`--quiet`; the owner's own apps keep this Mac at ~2.5-3.3 idle), `--runs N` interleaves rounds (webgl, webgpu, webgl, webgpu… so background load hits both). The
map-test skill says to use it first, and a tab by hand only to look.

First full run (49cd28c, load 1.9-2.9, held to 60; bench/baseline.json): every
scenario at 60 fps on both renderers (WebGPU street 57.5, one stall over
20 ms in 25); GPU ms WebGL / WebGPU: Jerusalén 1 km 12.8 / 3.5, street
11.9 / 2.3, Mediterranean 8.3 / 4.0, 1000 a.E.C. courts 11.6 / 3.9,
Babilonia 11.3 / 3.6, storm 11.4 / 3.1, story 6.3 / 0.7. Year switch
-1000 → 30: longest task 574 ms on WebGL, 1,090 ms on WebGPU. GPU memory
flat over three rounds of years (WebGPU 908 MB each; WebGL 636 geometries,
153 textures each), but the **JS heap grew each round** (WebGL 1.15 → 1.95 →
2.56 GB, WebGPU 2.0 → 2.2 → 2.7 GB, `usedJSHeapSize` without forcing a
collection): found and fixed, see "The heap leak and the phones' memory"
below. Warnings on every page (fixed there too): WebGPU "THREE.TSL: Return statement used in an inline
'Fn()'", WebGL "THREE.Material: parameter 'map' has value of undefined".

#### The heap leak and the phones' memory (2026-12-10)

**The leak** (row 45). Found with heap snapshots in the benchmarks' own
Chrome (scripts/bench-map/heap.mjs, snapshot.mjs; the map-test skill says
how). Between rounds 2 and 5 of the year switch, 277 MB of new ArrayBuffers
stayed alive, all held by three's WebGPU `RenderObject`s of meshes no longer
in the scene: the towns' streets, monuments and walls and the road strips,
rebuilt on every year change. three r187 frees a geometry's GPU buffers on
`geometry.dispose()` (so `renderer.info.memory` stayed flat), but keeps the
render object of each mesh that drew it, with the geometry and its arrays,
in a strong set until the mesh or the material is disposed, and those
materials live as long as the map. A probe confirmed it: render objects of
disposed geometries, created normally while the mesh was drawn, 35 after 8
switches and growing. Fix (webgpu/index.ts `releaseWithGeometry`): a
geometry's dispose also disposes the render objects drawing it, as three
did before; a mesh drawn again gets a new one (its pipeline is cached).
It also covers the streamed ground tiles (one material per level). It hooks
three's private `RenderObjects.createRenderObject` and does nothing if a
later three renames it: the bench's leak threshold is the guard.
After: none left; the 77 MB of new buffers between rounds 2 and 5 are all
live (this year's street mesh, model levels loaded for the first time).
WebGL never leaked: its growth was garbage not yet collected (flat once a
collection is forced). bench:mapa now reads the heap after a forced
collection per round, and `--compare` calls a leak when it grows over 60 MB
from the second round to the last (`--heap-growth`).

JS heap after a forced collection, round by round (year switch, Jerusalén
1 km; production build, before = d382368):

| Renderer | before | after |
|---|---|---|
| WebGPU | 1047 → 1205 → 1286 → 1364 MB | 909 → 1233 → 1070 → 1128 MB (load 8; heap.mjs on a quiet run: 800 → 837 → 837 → 838) |
| WebGL | 877 → 1083 → 1084 → 1084 MB | 876 → 1092 → 1087 → 1085 MB |

**The warnings** on every page are gone (bench `errors` empty on both
renderers): TSL `If` bodies written as expressions (`() => x.assign(y)`)
returned the assign node, which three turned into a commented-out
`return` with a warning (the assignment itself was made, so nothing looked
different): blocks.ts, ground.ts, models.ts now use block bodies. The
ground cover's material got `map: undefined` (now null).

**Phones and tablets** (owner, 2026-12-10: the iPhone 17 reloaded the page
when the timeline moved: iOS kills a tab past a memory limit Apple doesn't
publish, thought to be ~1.5-2 GB; not measured here).
- **memory.ts**: a "low" budget on iOS and Android, where
  `navigator.deviceMemory` is 4 GB or less, and on small screens;
  `?memoria=baja` / `?memoria=normal` choose it by hand (bench:
  `--memoria baja`). It lowers: ground tiles kept and how far they load
  (fine 64 → 24, ultra 40 → 16), the plans kept by year (8 → 2), people in
  a town (600 → 160), trees near and far (6000 → 2500), particles (6000 →
  2500) and rain or snow (× 0.4), the ground detail pictures (512 → 256),
  model cards (128 → 64 a view), the fields' mask (2048 → 1024 texels over
  the same span), the crops' 3D patch (46 → 33 m, same density), shadow
  maps (≤ 1024); only the towns standing now are kept; towns past 15 km are
  built without their walls (their geometry and relief were ~175 MB: every
  walled town on the map) and again with them once the camera is within
  14 km of the walls' middle (a margin, so a town on the edge isn't rebuilt
  over and over), and at once for a story that brings them down (Jericó,
  checked: the same fall as on the normal budget). The WebGPU ground read
  the fields' mask at a fixed 2048 texels: now at its own size. Looked at
  from above Jerusalén on both renderers: as on the normal budget.
  **Note for the owner**: the rule puts the M4 iPads on the low budget too
  (their Safari tabs have the same kind of limit); `?memoria=normal` gives
  them the full one, and the rule is one line if they should have it.
  Not lowered: the place names' atlas (4096 × 2048): when full it starts
  again, so a smaller one would repaint the names over and over.
- **The timeline dragged** (towns.ts `setYear`): years coming within
  300 ms of each other wait for the slider to rest (at most 1.5 s while it
  keeps moving), and a rebuild under way for a year already gone is
  dropped. `flush()` (stories, ?depurar) builds at once. Before, ten years
  scrubbed through started ten rebuilds, each holding the last one's towns.
- bench:mapa `arrastre`: 10 years in 2 s at Jerusalén 1 km, peak JS heap
  (not collected: what the tab must hold) and GPU memory, sampled every
  100 ms.

Peaks (quiet machine for "low"; normal runs at load 8-20):

| Build, budget | Renderer | heap after a collection (year rounds) | drag: heap → peak → after | GPU memory |
|---|---|---|---|---|
| before, normal | WebGPU | 1205 → 1364 MB (growing) | 1273 → 1539 → 1292 MB | 771-915 MB |
| before, normal | WebGL | 1083-1084 MB | 1228 → 1473 → 1072 MB | (not reported) |
| after, normal | WebGPU | 1070-1233 MB (flat) | 942 → 1205 → 1015 MB | 774-915 MB |
| after, normal | WebGL | 1085-1092 MB | 1102 → 1285 → 697 MB | |
| after, low | WebGPU | 498 → 498 → 498 MB | 862 → 1057 → 1040 MB | 530-642 MB |
| after, low | WebGL | 449 → 451 MB | 648 → 810 → 444 MB | |

At Jerusalén 1 km the low budget holds ~500 MB of JS heap (collected) and
~560-640 MB of GPU memory on WebGPU: ~1.1 GB, not yet "well under 1 GB";
a drag still peaks at ~1.06 GB of heap (garbage not yet collected) plus
~530 MB of GPU memory, so the phone's limit may still be near. The old
year's towns are not freed before the new ones are built (they stay drawn
until the new ones are ready): with the settle wait a drag builds once, but
that once still holds both. Nothing was run on an iPhone. **Still to do**: the GPU side is now the larger
part, 439 MB of it textures (321 textures, 84 render targets; most sit in
node materials, so a scene walk can't name them yet: the next step is to
list them from three's `Textures` data); then the crowds (39 MB a town
built), the towns' `surfaceAt` grids (19 MB) and the terrain's own
geometries (42 MB). Not checked on a real iPhone (only `?memoria=baja` on
the Mac).

#### WebGPU per-draw CPU (2026-12-10)

Measured inside three's `_renderObjectDirect` (uncapped, quiet machine,
production build, Jerusalén 30 E.C. orbiting): `render` 3.5 ms a frame at
1 km and 5.1-5.5 ms at street level, by kind of object (µs a draw, then its
phases):
- **terrain**: 21 draws at 1 km, 41 at street; 24-27 µs each (1.0-1.1 ms):
  half of it the per-object update of its pictures (`userData.ground`,
  ~8 µs nodes + ~8 µs bindings);
- **models**: ~55 draws, 17-35 µs each (~1.5 ms), likewise their per-object
  uniforms (listBase, local, localNormal, localInverse);
- **the sea**: ~220-250 µs a draw, 165 of them regenerating the FFT wave
  textures' mipmaps (`generateMipmaps`, every frame, needed for the far
  water's filtering: left);
- **particles** (vfx.ts): ~160 µs a draw sending the whole 6,000-particle
  pool each frame. **Fixed**: only the live particles go, nothing when
  there are none (74 µs with Jerusalén's smoke alive).
- The sea's, the stars', the birds' and the names' per-render uniforms
  moved to the render group, as common.ts's `shared` does (no measurable
  change).

Uncapped (`--uncapped --no-profiler`), interleaved, mean frame ms (fps):

| View | Renderer | before (3 rounds) | after (3 rounds) |
|---|---|---|---|
| 1 km | WebGPU | 14.9 / 14.7 / 13.5 (67-74 fps) | 14.8 / 14.6 / 15.1 (66-69 fps) |
| 1 km | WebGL | 16.7 ×3 (held at 60) | 16.7 ×3 (held at 60) |
| street | WebGPU | 18.4 / 17.9 / 17.1 | 18.9 / 18.7 / 13.8 |
| street | WebGL | 20.6 / 19.7 / 19.1 | 18.7 / 19.7 / 13.1 |

All noisy (load 4-13: another agent's Chrome on the same GPU and a
Playwright job), so no change can be read from it: the gain measured inside
three (~0.1-0.2 ms a frame from the particles) is below this noise. WebGL
read 16.7 ms even uncapped at 1 km in these runs (the headless Chrome held
it to the display; it did not on 2026-12-10 morning's runs). The baseline
(bench/baseline.json) was not updated.

Full bench on the final code (adc1cc5 / 772aab0, 2026-12-10 23:07-23:45): load 27-72 all along (a VM, another agent's Chrome at 150 % CPU), so `--compare` flagged every scenario's CPU parts (2-3× on both renderers, WebGL too, with GPU times lower: contention, not the code); no page errors or warnings in any scenario on either renderer, normal or low budget (the sea, the storm and the story included); the leak check flat (WebGL 855 → 854 → 855, WebGPU 1103 → 1102 → 1101 MB after a collection). Low budget, same run: WebGPU 519 → 542 → 451 → 520 MB, WebGL 466 → 482 → 488 → 535 MB (noisy; on the quiet run before, 449 → 451): to watch. The baseline was not updated.

Not done, by size of the measured gain: merging the terrain's pieces (a
texture array or atlas for the tiles' pictures, one geometry or an indirect
draw per level) would save at most ~0.8 ms of the ~1.1 ms at street level,
but must keep the per-piece LOD, the ridge hiding (`occluded`),
`drawnGround`, the pads' edits and the shadow twins: a day's work, left
for now. The models' per-part uniforms could move into a storage buffer
indexed per draw (~0.5 ms). The fine tiles' swaps at street level were not
looked at again.

#### The performance assessment (2026-12-10)

The owner asked for a full assessment ("the richer look, but definitely
needs more optimization"), then for every technique found to be
implemented. The plan, numbers and work packages are in
`plans/performance-assessment.md`. Package 0, the freezes right after
loading and on first use, goes first. The tools are in
`scripts/bench-map/perf/`.

- **The WebGPU GPU times above are a quarter of what the timestamps say.**
  three's `resolveTimestampsAsync` returns the last frame's time, and
  profiler.ts divided it by the ~4 frames since its last read (fixed).
  On Apple GPUs the per-pass timestamps overlap: a 91×46 bloom pass reads
  2.5 ms. So the sum is an upper bound, not a cost. Effects are priced by
  frame-time ablation from now on.
- Fixed with it:
  - the model cards' bakes share one depth texture: −121 MB of GPU memory
    at Jerusalén;
  - hashed models, tiles and music are served `immutable`, and the service
    worker serves models from its copy first;
  - the sea's FFT is skipped while no water is in view.
- **Package 0, the freezes (2026-12-11).** The owner saw them on the
  iPhone 17. Its tables, before and after, are in the assessment file.
  - **The bench:**
    - `npm run bench:mapa` now runs the performance tools: `--first-minute`,
      `--hitch`, `--probe`, `--load`, `--ablate`.
    - `--phone` is a proxy for the iPhone: 402×874 at 3×, `?memoria=baja`,
      the CPU slowed 4×.
    - Every scenario waits for the map to settle before it is measured.
    - Only one bench runs on the machine at a time, under a lock
      (guard.mjs). Its Chrome and its server die with it, and an orphaned
      Chrome is cleared at the next start.
    - The baseline was saved again (the old one predated the profiler fix).
  - **One frame budget for the building work** (frameWork.ts). The
    builders run as generators, a few milliseconds at a time after each
    frame:
    - the towns, whose new year shows in one swap;
    - the reground after finer ground arrives;
    - the card bakes, a row of views at a time;
    - the road masks.
  - **The storm's freeze was the sky.** Each new environment probe was a
    new texture, and three rebuilt every material's nodes for it, every
    second while clouds were out. The probe now redraws into its own
    target. A storm went from 316 new pipelines to 11.
  - **A storm's fog no longer makes the tiles reload.** Tiles stream for
    the clear-weather view.
  - **Pipelines are compiled before the first picture.** This uses
    `compileAsync`, for the scene pass's own target and outputs, with
    frames held meanwhile; «Preparando el mapa…» shows while it runs. When
    the map is idle, the weather layers and the effects' gated passes are
    compiled too.
  - **The ground's photos and height files are read in a worker.** It is
    built from a Blob, because the bundled worker never started. That may
    also be true of masonry.worker.ts: still to check.
  - **Phones** start with SMAA instead of TRAA, and without the shimmer.
- **Package 2, ground and roads (2026-12-11)**, details under the package in
  the assessment:
  - The road mask is drawn by the GPU into one two-channel texture: 41 MB
    instead of 100 MB, and no canvas redraw or upload at a year change.
  - The ground's normals are RG8. The painted relief shade is worked out
    in the shader from the normal.
  - The label atlas has no mips on Retina screens.
  - The ground's WebGPU shader samples 12 textures instead of 13, so three
    shadow cascades fit WebGPU's default limit of 16.
  - Streamed tiles' painted pictures are kept in IndexedDB
    (tileCache.ts). Going back to a place, or reloading the page, builds
    only the tiles' meshes: 37 of 40 tiles came from the cache at street
    level.
  - The terrain pieces can be merged per level, one BatchedMesh for each
    map and streamed level (terrainBatch.ts). It is behind
    `?terreno=lotes` on WebGPU. It saved draws and CPU but set aside
    +420 MB of buffers (every level of every slot). Since 2026-12-11 only
    the level each piece draws is in the batch (geometries kept by level
    and handed between pieces): at street level on the Mac 103 MB less than
    the pieces, fewer draws and less CPU. `?terreno=mapas` batches only the
    wide and detailed maps, and is the default on WebGPU now (within the
    pieces' memory, fewer draws); `?terreno=lotes` still takes more
    memory at 1 km (texture arrays for every slot, 32-bit indices).
    It draws the same as the pieces.
- **Package 4, frame loop, labels and loading (2026-12-11)**, with package
  0's leftovers; the tables are in the assessment:
  - The page's first load lost `people.json`, `voice-clips.json`,
    `territories.json` and three.js: 266 kB of JS brotli instead of 500.
    The genealogy's people come after the first picture; the voice list
    with the first line (a line spoken before waits for it, so it still
    plays its recording); the territories with the scene.
  - The first view's files (terrain.json, the coarse heights and photos)
    are preloaded from the page's head; the scene's and the WebGPU chunks
    are asked for at once.
  - The ground is painted in a worker (terrainPaint.worker.ts): the coarse
    maps at load and every streamed fine tile, which the stories' and the
    flights' arrivals painted several at a time in one long frame. It is
    started from a Blob (bundledWorker.ts, package 3's way): the bundler's
    own shared worker entry ran masonry's worker in its place, which never
    answered. `scene.debug().paint` says where the ground was painted.
  - The place names are placed again only when something about them
    changed; the borders and the far towns' symbols of a new year are
    built in budgeted steps; a model's new draws have their pipelines made
    before they first show, when the view is still.
  - Idle frames: with nothing moving for 1.5 s the map draws at most 60
    pictures a second, 30 when only the far water and clouds move.
  - The next story step's tiles and characters are fetched ahead.
  - Masonry's bundled worker does run (checked).
  - The journeys' lines blend on the GPU instead of mixing with a
    mipmapped copy of the frame (a full-screen copy a frame); the offline
    save follows the chunks to any depth (the workers' chunks were
    missed); the ground lookups walk arrays; the batched ground has a
    zero normal, so three no longer warns per pipeline.
  - Left: the hills test (#17) is in package 2's terrainBatch.ts now; the
    five render() calls a frame (#12c) are the post chain's passes
    (package 5); Gabaón's and the Éxodo's camp is laid out at once when a
    step starts (camp.ts, ~0.45 s on the Mac: for the content agent).

### Benchmarks of the week's fixes (2026-12-13, owner's Windows PC)

`bench:mapa --runs 2 --uncapped --no-profiler` on six scenarios, 1f0d705
against e5018f8 (before the tile-LOD, roads and story fixes), Chrome for
Testing 159 on the PC's NVIDIA Pascal (not the Mac: absolute numbers
differ, the delta is what counts). Mean frame: jerusalen-1km 2.7→2.9 ms,
galilea 2.85→3.1, wadi-qelt 2.8→3.0, babilonia 2.2→2.3, tormenta and
jerusalen-calle unchanged within run noise — and the street view's p95
IMPROVED 5.85→5.45 ms (the strips' rebuilds are gone). No frame over
20 ms anywhere; every scenario 230+ fps uncapped. GPU memory rose
~50-120 MB per scene: the always-on step-1 tiles' geometry, as expected
(open finding 2, flooring fine tiles under the ultra mask, would claw
back most of it). Worth re-running on the Mac against its own baseline
before the next deploy.

### The copies' lists, the memory since wave 2 and the opening (2026-12-23, owner's Windows PC)

Production builds side by side in Chrome for Testing, 1470×745 at 1×, year
30 E.C., the same camera (`camera.mjs`). The GPU was shared with other
agents: go by the counts, MB and the CPU parts, not by the frame times.
"Before" is `main` at da7583d without these changes.

- **The models' update** reads only the copies the page moves (4,700-5,700
  of 56,000 moving ones; the crowds' places are the GPU's). `models` CPU
  part, medians of 8 one-second readings:

  | View | before | after | `labels` | `inspect` |
  |---|---|---|---|---|
  | Mediterráneo (60 units) | 1.71 ms | 0.59 | 0.19 | 0.04 |
  | Jerusalén 1 km | 1.95 | 0.66 | 0.10 | 0.06 |
  | Jerusalén street | 1.86 | 0.68 | 0.11 | 0.04 |

- **The loose copies** (plants, travellers, field workers, hamlets: 1,000 to
  15,000) have stretches of their own in the buffers, with room to grow
  (`setLoose`). Panning asks for 4 changes a second; each replaced the whole
  list of ~430,000. The frame of a change: median 3.7 -> 2.1 ms at 1 km,
  3.7 -> 3.9 at Nazaret (15,000 plants); and no whole list is laid out
  beside it. While panning, each new change cancelled the whole list before
  it was done, so plants near the camera were missing until it stopped: up to
  6,271 of 13,061 at Nazaret and 3,979 of 6,060 at 1 km, now 0 in
  nearly every one-second reading: when the room for new copies runs out the
  whole list is laid out again, and for up to a second 200-7,300 are missing
  (0-3 times in 20 s at Nazaret, none at 1 km). It sends
  more to the GPU while panning: 20-23 -> 36-40 MB/s. One map for all the slots cost 15-20 ms every few changes (the
  engine lays a table of 435,000 out again): the loose ones have their own.
- `models.slotsCheck()` and `models.pollCheck()` (?depurar) compare the GPU's
  buffers with the page's copies: every `wrong` count and `stale` must be 0.
- **Memory.** After collecting garbage at 1 km the page held 1,479 MB before
  wave 2 (ae420ab), 1,567 after it (37d29f5). Where the ~90 MB came from:
  14 more towns (138 -> 152) with their copies and crowds, larger copy
  buffers (18 MB), Babilonia's story hall, built at opening (19 MB, 7.6 of
  them its 600 pieces, kept after they were merged), and four more kinds of
  person with their clips (8 MB); the ground's heights moved to a worker
  (-13 MB). The bench's 100-190 MB was read without collecting first.
  The hall's pieces are let go, and the copies' staging arrays (~100 bytes a
  slot) 5 s after the last list: 1,562 -> 1,506 MB.
- **The copies' old GPU buffers were never freed when they grew**: `staging`
  held them, so the garbage collector couldn't take them. In one page through
  -1900, -700, -539 and 30: 255.7 MB of storage attributes before, 101.8 now
  (a fresh page at 30: 179.4 before, 128.0 now).
- **Growing** makes every pass and material again in one frame: a long task
  of 963-1,128 ms (-1900 -> -700) and, before, 1,666 ms (-539 -> 30, which no
  longer grows). -700 -> -539 doesn't grow: longest frame 72-110 ms, no long
  task in either build.
- **The names' pass** is skipped when no name is in view: at street level it
  drew nothing in half of the scene's `render()` calls (130 of 260).
- **Opening**: `createMapScene`'s long task 620-779 ms -> the longest of the
  opening's 201-214 ms. The ground's and the sky's pictures are made while
  the map downloads and the water's depth after it, a task each.
- **Arriving at a staged step** (Getsemaní, one run on the busy PC): the
  longest frames were 696, 208 and 174 ms. The busiest stretches (241, 188
  and 171 ms) are the plants made again round a new view centre: the grass
  and the ground cover (`grass.ts`, `groundCover.ts`), which ask
  `towns.contains` at every point (52 of 188 ms), the terraces' walls
  (~47 ms each time, made three times in one arrival) and new materials
  (~50 ms). A cut asks for all of it at once, where a flight spread it.
  Lázaro's is the same (173 ms). The rest of the 696 ms frame wasn't on the
  page's thread, or fell in gaps the profile doesn't name.
- **A pipeline that failed for good** ("Binding doesn't exist", "Binding
  type"): three builds a warmed shader in steps with frames between them, and
  the light probes' stand-in textures (`gi.ts`) had the nearest filter, so no
  sampler, while the real ones are linear. When the first answer came in the
  middle, the shader had one more binding than its layout; a town's mesh was
  then missing until a reload. Seen on the
  way -1900 -> -700 in 5 of 12 runs with this day's changes and 0 of 12 on
  `main` at da7583d (without the stories branch, which 4 of the 5 had), and
  before any of it in another view; 0 of 14 with the stand-ins linear. The
  pipelines fell from ~310 to ~230: probably each such shader was built once
  for each kind of texture.

## 2026-12-23, wave 5: the freezes left

Same PC (GTX 1080 Ti), other agents working beside it: times are from runs
under the bench's lock, one to three each. "Before" is 3b495fd, or `main` at
c33e4c3 without these changes where it says so.

- **Growing the copies' buffers** no longer makes a pass or a material again:
  every shader node that reads a buffer that can grow is made by `bind`, and
  a larger buffer is handed to it (`rebind`). A storage array has no length in
  the shader, and three looks its buffer up at each draw; only `cap` was
  written in, now a uniform. The new list is written into arrays of its own
  while the old one is drawn, and they become the buffers, made on the GPU one
  a step. -1000 -> 30 at 1 km, against `main` at c33e4c3, by turns: longest
  frame 1437, 1402 and 1364 ms before; 88, 108 and 106 after; the list goes
  in 10.6-11.2 s after the switch before, 10.8-12.2 after. -1900 -> 30 in a
  page opened at -1900: 1434 and 1097 -> 54-86 ms; -1900 -> -700: 957 -> 54-89.
  No leak: five turns of -1000 and 30, each waited for until its list was
  placed, hold 1208 MB on the GPU (1213 before) and 1467-1468 MB of heap after
  a collection (1492-1534 before). `slotsCheck` 0 wrong, `pollCheck` 0
  stale, storage 127.2 MB in both, and a tapped house glows after the growth.
- **The bench's `cambio-de-año` can miss the growth**: it looks for 12 s and
  its rounds give each year 4 s. On a busy PC the towns came in after that:
  one run said "longest task 0 ms" and 899 MB, with the year never placed.
  Trust it only when the GPU MB are those of the other build.
- **A cut to a filmed step** (100-390 ms in one frame): most of it was the
  soil round the towns. The ground's 32 town zones each look at eight places
  past the town's edge (`ecology.sample`), and each look works out an ecology
  tile of 500 m that nobody had read: 264 of 384 ms at Nazaret, and 135 of 187
  in a new year's frame. Now in steps ("town soil"); until a town's is known
  it keeps the last one, or a middling soil. The profile "had no samples in
  it" because `hitch.mjs --profile` took its zero for the page's clock: the
  long frame's span fell on idle time beside it. A marker aligns them now.
- **Grass, ground cover and terrace walls** are filled in parts
  (`frameWork.ts` `createRefill`); the walls wait until the fields and the
  relief rest 250 ms (1.5 s at most), so an arrival makes them twice, not
  three times. After a cut the grass is hidden until its map is that place's.
  Longest frame of the cut, before -> after with the two changes:

  | Step | before | `main` c33e4c3 | after |
  |---|---|---|---|
  | Getsemaní | 266, 247, 211 ms | 196 | 107, 124, 107 |
  | Lázaro | 250, 269, 248 | 214 | 72, 88, 54 |
  | Nazaret | 388, 389, 319 | 316 | 71, 89, 70 |
  | Calma una tormenta | 338, 142, 143 | 106 | 107, 70, 124: no gain shown |

- **New plants while panning** (Nazaret, 24 s): while the towns' list is laid
  out, new plants go into the one still drawn, and again into the new one.
  16,384 slots are kept for them (8,192 on a phone), so the list was never
  laid out again for want of room (2 of 9 were on `main`). Over 100 plants
  missing: 5.9, 3.5 and 5.0 s before, 0.5, 0.3 and 0.3 after; at most
  2,348-3,479 missing before, 228, 304 and, for a quarter second, 1,490 after.
- **The opening**: Babilonia's hall is made when its year comes and the staged
  accounts' props (27 ms) in idle time. Heap after a collection 487 ->
  477 MB. The opening's own time did not change by more than its noise.
  Opening the journey plays its first step at once, so the hall's furniture
  (600 pieces, seen only from inside) comes after, a table a step (17 ms at
  most). That frame is still 196-249 ms (266 before): shaders built as they
  are first drawn.
- The three findings of the second reading: the contact shadows' old buffer
  and the staging arrays' timer were real in the code (fixed with the growth);
  Babilonia's tents and camp men too, but none was off in 126 readings while
  the step was arrived at, so it was never a fault one saw. They count as
  moving copies now: 326 polled a frame there, not 104.

### The bench's own faults (2026-12-23, scripts only)

Checked on a PC busy with a game, another project's GPU tests and other
agents' tabs (GPU 32-95 %), so by counts and distances, not by times.

- **The street pose** (68 m or 126 m from its target). In the one run traced
  it was not the fine tiles, as noted before: it showed the ground under the target at 1110.8 m
  throughout. The town came in after the pose. Its platform
  (`towns.surfaceAt`) stood at 1275.6 m for some 17 s, then at 1159.3; the
  camera was lifted onto the first and never came down again, since
  `keepToGround` only pushes up. `camera.mjs` `pose` now waits for tiles and
  towns, poses again, and does so until the heights under it stay the same
  (2 minutes at most, then `settled: false` and a noisy row). With the CPU
  slowed 3x: 126 m the old way, 68 m the new, and 68 m in all 8 bench runs.
  Whoever orbits by hand while a town arrives is lifted too: a fault of the
  map, not of the bench (listed in open-map-work.md).
- **`--compare`** refuses rows whose runs drew different views (distance by
  over 2 m and 2 %, fine tiles wanted by over 3 and a quarter). How many are
  in still depends on the load at one camera: 30 after the street's full
  warm-up on the busy PC, 53 on a quiet one. Such a row is marked.
- **No graphics device** («El mapa no pudo preparar los gráficos»), or one
  lost while measuring, is the result's error now.
- **`cambio-de-año`** waits for the towns' swap and the placing of their
  copies: 18.3 s after the switch that day (the old window was 12 s), 24,909
  moving copies before and 56,822 after, longest frame 134 ms.
- **Others' load** is read once a second while measuring, per program
  (Windows' GPU Engine counters through `typeperf`; `nvidia-smi` cannot tell
  programs apart on this card). It costs about 5 % of one core.
- **`--against`**: pairs, A B A B. The same build on both sides kept the same
  camera in all 4 pairs; its times wandered by milliseconds, as they must.

### The views heavier than their neighbours (2026-12-23, wave 8)

iPad size (2388×1668, automatic detail 1.5), GTX 1080 Ti, both builds with the
towns' arrival merged. Triangles, draws, whole-pass GPU ms, card load.

| View | Before | After |
| --- | --- | --- |
| Jericó, 30 E.C., 1 km | 8.17 M, 104, 12.3 ms, 80 % | 4.04 M, 101, 9.1 ms, 62 % |
| Sicar, 2 / 6 / 11 s | 6.87 / 7.18 / 6.80 M, 248 / 194 / 236, 19.2 / 17.1 / 18.1 ms, 99 % | 4.80 / 4.66 / 4.23 M, same draws, 17.6 / 15.6 / 15.8 ms, 97-99 % |
| March, 8 / 14 / 22 / 28 s | 10.80 / 6.79 / 8.73 / 8.67 M, 125 / 160 / 265 / 274, 14.0 / 12.4 / 20.3 / 21.3 ms, 88-99 % | 4.30 / 3.48 / 4.59 / 4.75 M, 123 / 160 / 265 / 273, 11.4 / 10.7 / 17.1 / 18.0 ms, 77-99 % |
| Capernaúm, 1 km | 1.96 M, 111, 7.9 ms, 55 % | 2.01 M, 112, 7.2 ms, 50 % |
| Jerusalén, 1 km | 3.01 M, 113, 11.0 ms, 73 % | 3.01 M, 113, 9.4 ms, 63 % |

One run each beside other agents' work, so the triangles are sure and the
milliseconds are not (Jerusalén draws the same and reads 1.6 ms less).

- **The ground round the camera** (grass, crops, stones, shrubs) sent 3.1 M
  triangles a frame, most of them shrunk to nothing in the vertex stage or
  behind the camera. `patchChunks.ts` sorts the copies into chunks of 50 and
  lists those that can show. The picture is the same (Sicar's foreground: under
  0.3 % of the values differ by more than 16, the film's grain). It costs
  0.1-0.2 ms of CPU a frame (`grass`), and is off for the side views when
  shadow maps are on.
- **The date palms** take their lighter levels nearer (`PALM_LEVELS`), and
  their cards nearer only when seen from low down (`PALM_CARDS`): from above
  the card shows the trunk and a round crown.
- **The palm's card was blue-grey**: baked from the plain picture, without
  `frondGreen`. Baked green now. (`standardNodeMaterial` can't be used in a
  bake: its weather reads the place and laid snow on it.)
- **Tried and left**: the same limits for olives and vines. The olive's card
  and its lightest level are both paler than its middle level on Sicar's hill,
  and no one shade mends the card (at Jerusalén it was not paler).

### Work nobody sees (2026-12-24, wave 9)

GTX 1080 Ti, other agents' benches in turns; before and after on main a2f4b17
unless said, and once more on 859fd57 with the same result.

- **"After towns" on the phone proxy** (4x slower CPU): 14-27 ms steps, ten of
  them in two rounds of four changes of year; none over 8 ms after, in two
  rounds. Looking through every town's houses for what stands in the fields
  (`countrysideOf`) was the largest part, gathering the parcels the rest: both
  go in steps, and the old parcels stay until the new are whole.
- **Israel's camp from afar** (on main before wave 9's towns; the camp's own
  share, the same cameras). A run of five tents was one dipping ridge, a dark
  slab; now five small roofs to 2.5 km, two triangles a tent to 6 km, a plain
  ridge beyond, and the blocks past 2.5 km nine to a draw.

  | View | Before | After |
  | --- | --- | --- |
  | Guilgal, 1.2 km | 36 draws, 0.81 M | 23, 0.55 M |
  | 5 km | 53, 1.16 M | 24, 0.49 M |
  | 9 km | 64, 1.24 M | 13, 0.25 M |
  | The march, 14 s | 50, 1.01 M | 24, 0.49 M |
  | 22 s | 40, 0.82 M | 17, 0.34 M |
  | 28 s | 40, 0.79 M | 16, 0.35 M |

  Two things to keep: gaps smaller than a pixel beat in a herringbone (tents
  two to a run at 9 km), and each level must cover as much ground a tent, from
  above and aslant, or a band of the camp is darker than the next.
- **Garbage at the street** (`heap.mjs --calle`, a build with names, three
  readings of 10 s in one page load): 32.6, 33.9, 32.6 MB a second before;
  26.9, 27.3, 26.9 after. The travellers were the largest source, 3.6 MB: the
  ~500 parties of the roads that cross Jerusalén, each frame. One is set down
  again only when it has gone half a pixel (1.9 MB left). Also the planting's
  list of tiles, the tiles' level of detail and the look round for tiles.

### The map opened many times in one tab (2026-12-24, wave 11)

GTX 1080 Ti, the benchmarks' Chrome 159, 1470x745, `?medir&nitidez=1`, settled
at Jerusalén 30 E.C. (1 km), one tab used again for every visit (that is the
test). `visits.mjs --route client|reload`. CPU in cores. The runs before and
after were hours apart with other agents' programs beside them: the old build
run again next to the new one settled in 34-36 s, the new in 34 s.

Each cell: the tab's memory / the GPU process's memory / the card (GB); CPU of
the tab + the GPU process; frames a second.

| Visit | Before (c98e0c5) | After |
| --- | --- | --- |
| Reload 1 | 2.4 / 3.0 / 1.9; 0.3; 57 | 2.3 / 2.5 / 1.4; 0.4 + 0.6; 60 |
| 4 | 7.8 / 11.1 / 7.7; 7.1; 51 | 2.3 / 2.6 / 1.6; 0.4 + 0.3; 60 |
| 8 | 11.4 / 13.9 / 8.1; 7.2; 13, not settled | 2.5 / 3.2 / 2.2; 0.4 + 0.3; 60 |
| By the links 1 | 2.2 / 3.0 / 1.9; 0.3; 57 | 2.2 / 3.0 / 1.9; 0.4 + 0.4; 60 |
| 4 | 2.6 / 3.3 / 2.1; 0.3; 57 | 2.4 / 3.2 / 2.0; 0.4 + 0.4; 60 |
| 8 | 3.7 / 3.8 / 2.3; 0.3; 57 | 2.3 / 3.3 / 2.2; 0.4 + 0.5; 60 |
| Home after 8 | 1.8 / 1.3 / 0.44; 0.03 | 0.37 / 1.2 / 0.30; 0.05 + 0.2 |

(Before: the tab's CPU alone.) "After" also has the two branches merged that
day (stories at sea, towns on slopes); by the links the same code without them
gave the same (home after 8: 0.40 / 1.2 / 0.37).

The card reads 1.4-1.5 or 1.9-2.2 GB for the same view from one visit to the
next, on both builds.

- **A reload never ran React's cleanup.** The browser keeps the page left for
  its Back button, whole: up to six maps, seven workers and 2 GB of the card
  each. The map now disposes itself on `pagehide` and is built again on a
  `pageshow` from that cache (the year and the
  story's step are kept; the camera stays on the wide view).
- **That was not enough**: 1.5 GB of the tab a page stayed, and the tab
  burned cores again (4.5 at the fifth visit, 17 fps) with the card free, so
  it was the kept JavaScript that cost them, not the card. A kept page is frozen
  with its timers and GPU promises pending, and any one holds the scene: which
  one changes from load to load. So each map says it opens on a
  `BroadcastChannel`, and Chrome drops a kept page that gets a message.
- **By the links one whole scene stayed at home** (1.5 GB): three's own
  module-level objects keep the last thing they drew, the effects' one quad
  (GTAO, TRAA, bloom) and the nodes behind `materialColor` and the rest;
  `water.ts` kept the last frame. `webgpu/letGo.ts` lets them go. Also the
  terrain's file worker, never ended.
- **Leaving while it loads** stops the making there (`MapLeft`).
  Left with a story just opened (Back, 1-3 s after the step; three stories in
  one tab): nothing left running, no uncaught errors; the heap at home 41, 63,
  73 MB, likely each story's models and clips, kept on purpose (not checked).
- **Still held**: some 30 MB of the card a visit, both routes (home 110 MB
  after one, 303 after eight). Not a scene (heap flat at 31 MB) and not Chrome's
  price for a device: eight bare devices with 640 MB of buffers and 60
  pipelines each left nothing. And one map put away (~1.7 GB of the tab)
  until the next map opens or the browser drops it.
- For tools: a question on its way to the tab as Chrome drops the old page was
  never answered (seen once; a run hung with the machine's bench lock held).
  `waitForMap` asks in short questions with a limit now. A heap snapshot of a full visit crashed
  the tab; with `&memoria=baja` it works. `snapshot.mjs` did nothing on
  Windows until today (its check for being run directly).
- **Walks**: a second whole list of copies placed before the first carry did
  leave people without their walk for good (712 at Abrahán's step 3 with the
  compute pipelines held back 20 s; 0 now). `slotsCheck().wrong.walk` counts it.
- Not checked: Safari (an iPad's own page cache may not drop on a message;
  the `pagehide` part frees the card and the workers there), Firefox.
- Checked by the main session (final main, one tab of the owner-free test
  Chrome): a reload, a full page change and Back (the kept page came back and
  rebuilt its map at the same year), and two trips through the home page by
  links: 60 frames a second after each, one canvas, no errors; at home no
  canvas and no `window.mapa`. The memory figures above are the agent's; the
  main session did not measure them.

### An opening that never starts (2026-12-24, wave 12)

The page stayed on «Cargando el mapa…» for good, with no error. GTX 1080 Ti,
the benchmarks' headless Chrome 159; the raw logs are in `bench/results/start12/`.

- **Why it is silent.** Next starts a page only when every script named in its
  HTML has run. Its runtime neither retries one that failed nor listens for it
  (`turbopack-*.js`: a chunk of the page is a promise nobody rejects). One
  script lost is enough, on any page of the site. The first harness saw "no
  error" because a `<script>`'s error does not bubble: it takes a listener
  with `capture`.
- **What a stuck map page said** (1 of 81 openings, three tabs at once): 7 of
  its 14 scripts had an `error` in the same 4 ms, 0 bytes, no `workerStart`.
  The service worker, made to keep a diary, had answered all 14 with a 200 from
  its saved copies and rejected none. Asked again a moment later the same files
  came whole, and a reload opened the map. So here the browser lost answers the
  worker had given: not the map, the GPU, the server or a bad copy. Why Chrome
  lost them is not known.
- **`public/sw.js` could do the same by itself, every time**: it waited for a
  file's copy to be written before giving the file to the page, so a write
  refused failed a file that had arrived. With the device's storage full (CDP
  `overrideQuotaForOrigin`) and a script not saved yet, as after a deploy:
  stuck in 4 of 4 before, 0 of 4 after (the final worker again, with every
  write made to fail: 0 of 4). Any visitor's browser can do this. It is a fault
  of its own, not the one the benchmarks met: there no write was refused.
- **A script "not found" once was lost for a year**: a 404 under
  `/_next/static/` is cached as immutable like the rest (`_headers`), and a
  reload met it again.

What changed:

- `src/app/ScriptRetry.tsx`, inline in the layout: a page script that fails is
  asked for again, past the browser's cache, up to three times (at once, 0.5 s,
  3 s); and 1 s after `load`, a page that hasn't started asks for them all,
  since React puts this script after the stylesheets and the others' tags, and
  one can fail before it listens (`/rosco` did, when tried). On every page,
  because the games stall the same way: with each script made to fail once,
  `/rosco` and the map started in 0 of 4 before, 4 of 4 after. It has not yet
  met the real loss: the one page that lost scripts by itself on the new build
  (`/rosco`) lost two that Next loads later and asks for again itself.
- `public/sw.js`: the file goes to the page at once and its copy is written
  behind it, one at a time; a copy that can't be read counts as not saved; the
  store is opened once; terrain files with a hash are no longer fetched and
  written again at every visit.
- `StartLimit.tsx`, the map only: 15 s after the window's `load` event, if the
  app has not started, «No se pudo cargar el mapa. Vuelve a cargar la página; si
  sigue igual, revisa la conexión a internet.» with a button. `load` waits for
  every script to arrive or fail, so a slow download can't bring it: on Slow 3G
  with the processor 6x slower the app started at 45 s, `load` came at 77 s, and
  it never showed. With the files saved and the processor 20x slower the app
  started 0.9 s after `load`; in 128 timed openings, at most 0.5 s. A request that never ends at all still waits for the browser
  to give up on it.

How often, today: with the worker in control 2 openings of 2,055 lost scripts
(1 of 181 of the map, stuck; 1 of 1,874 of `/rosco`, not stuck); with no worker
0 of 959. The main session's 9 in 200 did not come back, and this is too few
to say by the count alone that the worker is part of it: the diary above is
what points there. One tab opened 155 times in a row, as a visitor would, lost none. Both
cases came with several tabs and another Chrome playing a story. In 12 more
openings of the last run, in every arm, all four tabs paused in the same
instant with their pages started: a busy PC, not this fault; three on main in
an earlier run were not asked and are likely the same.

Time to open the map, 1280x720, ten openings a cell in turns, median (range),
the card 24-99 % busy with others' work before each:

| | App starts | Map usable | First picture |
| --- | --- | --- | --- |
| First visit, main | 0.65 s | 8.7 s | 12.3 s (8.3-14.8) |
| First visit, new | 1.07 s | 7.6 s | 11.2 s (10.0-20.8) |
| Second visit, main | 0.57 s | 7.8 s | 11.5 s (9.5-27.6) |
| Second visit, new | 0.44 s | 8.0 s | 11.3 s (6.2-17.4) |

No slower, and too noisy to call faster. An earlier version, with every copy
written at once, had the map usable later than main in 8 of 10 first visits
(8.5 s against 7.1), so copies are written one at a time; twelve openings of
each worker on a busier PC could not tell them apart (11.1 s main, 11.6 both
new ones, 10.1 with no worker). `/rosco` on a second visit, 40 each, one tab at
a time: 282 ms on main, 241 new, 239 with no worker, so the saved copies no
longer cost time against the local server.

Offline (the new worker, the server stopped after both save buttons): the six
pages start, a recorded clip answers in parts, the map draws. The times above
are from before two last changes (the asking after `load`, one clone less in
the worker).

Not checked: Safari and Firefox; a real visitor's Chrome (what would tell: the
number of times `ScriptRetry` acts there, which nothing counts now); the live
site.
- Checked by the main session on the merged build (2026-12-25, a small
  headless test Chrome, the service worker and cache bypassed so the failures
  reach the page): with every page script failing on its first request (39
  failed) the map started and showed no message; with one page script that
  never arrives the app did not start, the message was hidden at 12 s and
  shown at 20 s; `/rosco` with every script failing once (16 failed) started
  and its buttons were alive. A plain opening: no message, the box marked
  started. Offline was the agent's test, not repeated.
- A risk left: copies are now written behind the answer, one at a time, so on
  a first visit to the map hundreds of files wait in memory for their turn
  (before, a file was held back until its copy was written, which bounded
  it). Not measured on a phone.

### The owner's screen: what the map really draws there (2026-12-24/25, main session)

The owner's PC is the machine that counts (estudio.md, "Map engine"): a GTX
1080 Ti on a 4K screen at 150 %, so a 2560x1440 page at pixel ratio 1.5 and a
canvas of 3840x2160. Every number before this was taken at 1470x745, a
seventh of those pixels. All of the below on main (9742a86 to 1c0fad8), the
benchmarks' Chrome 159, with four agents' work and at times the owner's game
on the card: single readings wander by a factor of two, so only what one run
compares inside itself is to be trusted.

- **Left to itself the map does not hold the screen's sharpness.** With the
  upscaling on (screens over 1x), dynamic resolution takes the scene pass
  down to half the canvas at Jerusalén and the storm (`post.passScale` 0.5,
  a quarter of the pixels, rebuilt by TAAU) and keeps 57-60 frames a second;
  the open sea stays at 1. `--display 2560x1440@1.5`, 30 s warm:
  Jerusalén 1 km 60 fps at 0.5, the street 56.8 at 0.5, the storm 56.7 at
  0.5, the Mediterranean 56.7 at 1, GPU 7.3-8.0 ms (frames held to the
  screen, so a low GPU clock). Dragging the view at Jerusalén by real mouse
  events (`scratchpad/main/w13-owner.mjs`, card at 98 % from others): 0.5 four
  seconds after flying there, 0.67 from 30 s on, every offered frame drawn
  (55-57 a second): the half frame rate of a device found slow
  (`slowDevice`, scene.ts) did not come on in two openings. (That does not
  follow: a moving map draws every frame with the flag on; see wave 13.)
- **At the screen's full sharpness the card is short.** Sharpness held at
  1.5 (`--probe ... --params "&nitidez=1.5"`, frames held to the screen,
  the owner's game on the card): Jerusalén 1 km 26 fps, 34.9 ms of GPU; the
  storm 32 fps, 26.4 ms; the Mediterranean 60 fps, 10.3 ms. One pass is
  nearly all of it: the scene pass at 3840x2160 (27.5, 23.9 and 7.3 ms);
  TAAU's resolve 1.1 ms, the compute passes 0.5-2 ms, the rest under 0.3.
  The same view uncapped on a card with less beside it: 18.3 ms. So the scene
  pass has to cost about half of what it does for the map to hold 60 at full
  sharpness there.
- **The rule that picks the scale is timid upward** (only with `?depurar`: a
  visitor had another rule; replaced, see wave 13): it steps up only while
  the GPU's time is under 9 ms, a quarter of a pixel ratio at a time (the
  scale goes 0.5, 0.67, 0.83, 1: each step 1.4 to 1.8 times the pixels), and
  steps down when a frame takes over 20 ms. At 0.5 with 7.3 ms of GPU it had
  not moved up after 40 s in one run and had reached 0.67 after 30 s in
  another.
- **The bench held the sharpness at 1 with `--display`** (2560x1440 drawn, 44 %
  of the pixels) though its note said the map's own: fixed in 9742a86. To
  compare two builds hold it at the screen's: `--nitidez 1.5`.
- Next (wave 13): what each layer of the scene pass costs at 3840x2160 (the
  ground's shader, the towns, the plants, the water; `w13-layers.mjs` hides
  one at a time), then the cheapest halves; a rule for the scale that aims at
  a GPU time instead of waiting for 9 ms, in finer steps; and whether
  `slowDevice` should ever stay on for a desktop card.
- **What each layer costs at 3840x2160** (2026-12-25, `w13-layers.mjs`, one
  tab, Jerusalén 30 E.C. from 1 km, sharpness held at 1.5, uncapped, each
  kind hidden for 3 s with base readings between; a reading wanders by about
  2.8 ms): all of it 22.3-23.1 ms of GPU. Without the ground (22 meshes,
  742 k triangles) 7.2 ms: **the ground's shader is about 15.9 ms, 70 % of
  the frame.** The towns' instanced blocks (`aKind,aSize`) 3.9 ms, the walls
  (`aAO,aDelay,aStub`) 2.8 ms, three meshes with tangents 2.0 ms; everything
  else inside the noise. By pixels, the same view: 3840x2160 22.7 ms,
  2560x1440 11.8 ms, 1920x1080 9.9 ms.
- Wave 13, started 2026-12-25: the ground's shader at half its cost
  (`webgpu/ground.ts`, and whether it runs under the houses for nothing), and
  the rule for the scale. After them: the towns' blocks and walls.

### The picture's scale, wave 13 (2026-12-25)

What picks the share of the canvas the scene is drawn at (`post.passScale`) on
a screen over 1x: `pictureScale.ts`, new, called from `pace` in `scene.ts`.

**What the old rule did.** Two things made it other than it read:

- **A visitor never had the GPU's time.** The timestamps came only with
  `?depurar` (`graphics.stats`), so the "up while the GPU is under 9 ms" half
  ran in the benchmarks and never for the owner. They had the other half: up
  0.17 every 6 s whenever frames came on time, down 0.17 when they did not.
  The two runs of the section above that disagreed (0.5 for 40 s, 0.67 after
  30) were probably one of each kind.
- **It stopped 1.5 s after the last touch** (`idleGap`), so a view left still
  kept the scale it happened to have.

So the picture pumped. A visit at 2560x1440 at 1.5 (`?medir`, half-second
readings; opening, flight to Jerusalén, drag, still, zoom to the street, drag,
still, a story step, back to the wide view), main: 9 changes in one 8 s drag
at Jerusalén 1 km (0.5 and 0.67 by turns), 4 in the street's 6 s.

**The rule now.** (Its edges were changed after a review: see the end of this section.)

- The GPU is timed for every visitor except phones (`timestamp-query`, there
  in a Chrome opened with no flags). With no such time (Safari, Firefox) the
  frames' own times are used as before, in smaller steps, and a step up that
  fails makes the next one wait twice as long.
- It aims at 75 % of a frame: 12.5 ms at 60 Hz. On a faster screen the frame is
  the multiple of the screen's own nearest 60 a second (120 Hz: every second
  one); a 30 Hz television is not taken for a slow card.
- It goes to the size that fits at once. Cost is a line in the pixels with a
  fixed part of about a quarter of the full-size cost (measured at 0.5, 0.7,
  0.85 and 1 at Jerusalén).
- Down when three readings in a row are 10 % over the frame (seven, about half
  a second, once a view has been looked at for 4 s: another program's hiccup
  is not worth a change of sharpness), or the median of fourteen or more is
  over 90 % of it, or frames come late with the median over 82 %. Up after
  1.5 s with sixteen readings that leave room and frames on time, at most a
  quarter more at once; a step up taken back within 8 s doubles the wait (to
  48 s at most), a flight forgets it.
- It goes on while the view is still.

**`slowDevice`** is never set where the scene is upscaled: a slow card gets a
coarser picture there. The flag also forced the scale to 0.67 while moving,
whatever the rule had chosen, and could leave it there. Elsewhere (screens at
1x) it is lifted after 10 s, then 20, 40...: with the processor slowed 10 times
for 6 s, it came on and was off again within 20 s. Phones: as it was. Beware of
judging it from a drag: a moving map asks for its own frames, so every one is
drawn with the flag on (59 of 59 a second).

**What a change looks like** (34 of the canvas's own frames round a forced
change, crops at device pixels). At Jerusalén from 1 km: no flash, no empty or
blurred frame; the names, drawn over the picture, don't change. From 1 to 0.6
fine detail softens by an eighth in the first frame and by a quarter over 25;
from 0.6 to 0.85 it sharpens over as many. TAAU's history is the canvas's size,
so it is kept. A change makes 7 textures and no pipeline. One fault, not
mended: in a wide view (80 km) the ground's dark facets, drawn at 1, are gone
in one frame at 0.6 (the mean light goes from 119 to 122): detail chosen by the
size of a pixel, most likely in `ground.ts`.

**Before and after.** Main here is 82d61c8, and the new build is from before
main's wave 12 was merged in. The same visit by turns, one Chrome at a time, under the
bench lock, card at 0-2 % before each (`n8`, `m9`, `n9`; the pair before them,
one version of the rule earlier, agrees). Mean scale, changes of scale, frames
a second, frames over 20 ms. The screen gave 56-60 frames a second.

| Stretch | main (m9) | new (n8) | new (n9) |
|---|---|---|---|
| Flight to Jerusalén, 9 s | 0.54, 5, 47, 12 % | 0.82, 1, 42, 25 % | 0.81, 2, 44, 21 % |
| Drag at 1 km, 8 s | 0.59, 9, 55, 2 % | 0.77, 0, 59, 2 % | 0.76, 0, 53, 4 % |
| Still, 8 s | 0.50, 1, 55, 1 % | 0.77, 0, 57, 2 % | 0.76, 0, 54, 2 % |
| Zoom to the street, 6 s | 0.50, 0, 56, 1 % | 0.77, 0, 59, 0 % | 0.78, 1, 56, 1 % |
| Drag in the street, 6 s | 0.51, 2, 56, 0 % | 0.77, 0, 60, 0 % | 0.88, 0, 56, 0 % |
| Still there, 6 s | 0.51, 2, 56, 0 % | 0.84, 1, 60, 0 % | 0.88, 0, 56, 0 % |
| Story step, 17 s | 0.67, 1, 46, 17 % | 0.74, 5, 49, 17 % | 0.76, 5, 47, 17 % |
| Back to the wide view, 5 s | 0.55, 1, 55, 1 % | 0.90, 1, 59, 1 % | 0.85, 2, 56, 1 % |
| Drag there, 5 s | 0.50, 0, 56, 0 % | 0.87, 0, 60, 0 % | 0.85, 0, 57, 0 % |

The flight looked worse (it was not in the later runs below): 21-25 % late against 12 % here,
but 21 % on main in the pair before. The town arriving is the processor's work;
not settled. In the story step the scale dips to 0.55 for about 4 s as the step
loads, then climbs to 1; main stays at 0.67. (Now one drop at most.)

The benchmark's scenes, the map's own scale (`--display 2560x1440@1.5
--no-profiler`, 20 s warm, one pair, every run marked noisy: the processor was
busy with others' work; the new street run had one script of 133 ms):

| Scene | main: fps, p95, scale | new |
|---|---|---|
| Jerusalén 1 km | 55.0, 18.5 ms, 0.67 | 56.4, 18.1 ms, 0.72 |
| The street | 56.4, 18.1 ms, 0.5 | 55.8, 18.1 ms, 1 |
| The storm | 56.3, 18.1 ms, 0.5 | 56.1, 18.1 ms, 0.78 |
| The Mediterranean | 56.4, 18.1 ms, 1 | 56.4, 18.1 ms, 1 |

**Another program on the card** (a second Chrome with the map, drawing beside
it for 25 s). New: 0.77 to 0.6 and 0.5 as it opens, 2 changes in a 13 s drag, 48
frames a second with 17 % late; once it is gone, 0.6 after some 10 s and 0.72 by
the end. Main: 14 changes in that drag, 32 a second with 56 % late, and 11 more
changes after it. One pair.

**A card with nothing left** (99 %): neither build holds 60. Four early visits of
the new one gave 38-47 frames a second with 26-42 % late in the town, two of
main 49-60 with 0-14 %, so it was tried on purpose: a second Chrome drawing the
town at full sharpness without a frame limit, Jerusalén 1 km, 15 s a turn, both
at 0.5 throughout, nine turns each in three sets. Main 30.4-37.0 frames a
second, mean 33.8; new 27.4-35.5, mean 32.7: main ahead in the first two sets,
the new one in the third, so no difference to be told, and one of a frame a
second not ruled out. (The screen's frames, not those drawn.) Not the timing:
on and off by turns, ten pairs, 46.8 and 47.0 a second; and a build that never
asks for it gave 32.6-37.9. The early visits' gap stays unexplained; other
programs' load was not held then.

**What the timing costs**: 0.1 ms a frame at Jerusalén and nothing to be told
from noise at sea (on and off by turns every 3 s in one tab, ten pairs, uncapped).

**After a rest** the first 30 frames after a press took 16.5-16.8 ms each on
both builds, wide and at the town, and the scale did not move. In three later
runs of the merged build the same but for one frame of 989 ms, the 16th after a
press in the wide view (1 of 3, no change of scale, cause not looked for).

**Phones** keep the old rule and are not timed (`BUDGET.tier === "low"`). `--phone --no-profiler`, one pair, with other programs holding 85-91 % of the card, so it only says that nothing is plainly worse: Jerusalén 1 km 31.7 fps, p95 36.5 ms on main, 34.1 and 36.4 new; the street 29.4 and 54.1, 28.1 and 54.0.

Not checked: Safari, Firefox and Apple's GPUs (the rule without a GPU time was
only simulated, and `timestamp-query` is coarse there), and a real 120 or 144 Hz
screen (simulated). A trap met: two servers can hold one port, one on
`127.0.0.1` and one on every address, and `localhost` reaches the other's build:
check the page served before believing a comparison.

#### After a review of the rule (2026-12-25)

A review ran `pictureScale.ts` in Node and found the steady rule sound and its
edges not. Mended (the model is the review's, with readings every 5th frame):

- **«Animación» off** (or a system that asks for less motion): nothing lowered
  the picture, as only the loop of a living map called the rule. Now the frames
  of a moving map do, and once the hand has stopped for 0.6 s the still picture
  is drawn whole. In a tab, card shared: a 6 s drag at Jerusalén at 0.5, one
  change at its start and one after its end (one more in the first drag).
- **A story's shots**: one drop at most in a step, on half a second of readings,
  and no step up until it ends.
- **The opening, and shaders being compiled**: nothing is read (4 s at most for
  compiles that let frames go on). The scale stayed at 1 to the first picture.
- **The screen's frame** is the shortest of the last 10 s, not of the visit: from
  165 to 60 Hz the scale ends at 0.94 (it stuck at 0.68).
- **No GPU time**: a step up that fails goes back to the size before it, and the
  wait grows: 1.1 changes a minute at most in the 60 Hz cases, was 10. Where smaller is no
  faster (a screen held at 30 a second, a busy processor) it goes back up after
  1.6 s and holds that frame. Used only when the renderer has no timestamps, or
  300 frames went by without one.
- **A hiccup** of up to 0.4 s changes nothing in a settled view, moving or not
  (at 0.5 s, 0 to 3 of 20 runs).
- **The GPU is read every 5th frame**, not 4th: in step with the water's mirror
  the scale hung on the phase.
- **`?nitidez`** (and so the benchmarks that hold the sharpness) asks for no
  timestamps, as before this wave.

Steady scenes, 666 weights: 632 without a change after 30 s (626 before).

The same visit on the merged build, main cc3e576a (with the cheaper ground) and
new by turns, card at 0-1 % before each, a screen of 56 a second. Mean scale,
changes, frames a second, frames over 20 ms:

| Stretch | main (M1) | main (M2) | new (N1) | new (N2) |
|---|---|---|---|---|
| Flight to Jerusalén | 0.66, 6, 42, 23 % | 0.59, 5, 40, 25 % | 0.90, 1, 41, 26 % | 0.90, 1, 40, 26 % |
| Drag at 1 km | 0.58, 11, 54, 1 % | 0.59, 7, 54, 1 % | 0.84, 0, 54, 1 % | 0.83, 0, 54, 1 % |
| Still | 0.51, 1, 55, 0 % | 0.50, 1, 55, 0 % | 0.84, 0, 56, 0 % | 0.83, 0, 56, 0 % |
| Drag in the street | 0.53, 3, 56, 0 % | 0.53, 3, 56, 0 % | 0.97, 1, 56, 0 % | 0.91, 1, 56, 0 % |
| Story step | 0.67, 1, 52, 7 % | 0.67, 1, 51, 9 % | 0.79, 1, 52, 7 % | 0.82, 1, 51, 9 % |
| Back to the wide view | 0.55, 1, 56, 0 % | 0.53, 1, 56, 0 % | 0.97, 2, 56, 0 % | 0.94, 1, 56, 0 % |
| Drag there | 0.52, 2, 56, 0 % | 0.50, 0, 56, 0 % | 1.00, 0, 56, 0 % | 0.94, 0, 56, 0 % |

The step's one drop, to 0.73-0.75, then stays to the end of its shots.

### The ground's shader at 4K, wave 13 (2026-12-25, owner's Windows PC)

The ground's paint costs less than half of what it did, and looks the same.

**How it was measured.** One tab at 3840x2160 (2560x1440 at 1.5, sharpness
held, uncapped), the shader made again without one term, or with its old
form, all variants in turns for eight rounds. Read from the timestamps of
every frame, not from the profiler's half second (which gave ±20 ms while
other programs drew). Numbers are medians of 450-1,700 frames; the 10th
percentile says the same to 0.5 ms. The first tries, with other agents'
pages on the card, were thrown away.

| GPU ms at 3840x2160 | Frame before | Frame after | Without the ground | The ground |
| --- | --- | --- | --- | --- |
| Jerusalén 30 E.C., 1 km | 21.5 | 12.3 | 5.4 | 16.1 to 7.0 |
| The temple's court (`jerusalen-calle`) | 10.0 | 9.1 | 8.8 | 1.2 to 0.3 |
| The storm, same view | 23.4 | 13.2 | 5.6 | 17.8 to 7.7 |
| The whole land from 300 km | 9.6 | 7.1 | 5.1 | 4.5 to 2.0 |

Less than half in all four. In the court most of the picture is paving, not
ground, so the frame gains little there.

**What each change buys** (Jerusalén, its old form put back alone):

| Change | ms |
| --- | --- |
| Towns' colours: a pixel asks only the towns of its cell of a 32x32 grid (`gridZones`, bits in a uniform), not all 32 three times over | 4.6 |
| Detail pictures: each read only where its ground lies | 1.4 |
| Fields: a coarse level of the mask says first whether any is near | 0.5 |
| Roads: the regions' mask and the ring read only where they show, the ring's four texels once for ways, streets and "across" | 0.3 |
| Light of the land: the far windows only where the near ones end (`giGroundPixel`) | 0.2 |
| Fine noise and cloud's noise: only where they show | under 0.1 each |
| Territories: not close up | not priced alone |
| The ground drawn after the other solid things (`GROUND_ORDER`) | about 0.1 |

(They add up to about 7 of the 9.2: the compiler shares work between them.)

**What is left of the ground's 7.0 ms** (made without the term): the whole
close-up layer 4.7, of which the detail pictures 1.8; the roads and streets
with all that is painted on them 2.1 (the near ways' materials 0.9); all the
noise 1.0; the light of the land 1.0; the towns' colours 0.7; the fields, the
city grey, the clouds, and hills, oasis, rivers and dunes together 0.2-0.3
each. Inside the noise of 0.1-0.3: the ruts, the shrubs' dots, the far ways,
the territories (not selected), the wadis; and in the storm the weather 0.4 and
the wadis 0.5. The photo alone, with nothing painted on it, costs about 0.1. A
next step would be the noises read from a small picture, but that changes the
look.

**The overdraw was small.** With the ground hidden behind the towns' houses
no longer painted, the frame gained almost nothing at 1 km: the houses cover
little of it. A depth pass first would draw 740 k triangles twice for that.

**The same picture.** Main's own `ground.ts` was put beside the new one in a
test build and swapped in one tab with its clock stopped, at 3840x2160 with
no antialiasing over time (`&post=0`). Largest and mean difference, of 255:
Jerusalén 7 and 0.00005; the court 1 and 0; Jericó's fields 19 and 0.0004
(0.0001 % of the samples over 8); the south of the Mar Salado 12 and 0.0009;
its shore 4 and 0.00003; the whole land 0; a territory selected 0. Nearly
all that differs is the detail pictures' filter at the edge of where they are
read; the fields' early test alone moves nothing by more than 1. Two viewers
who did not know the work saw no difference in the eight pairs.
Pictures: `bench/results/ground13/`.

**The far land's lift from low** (its own commit, changes the picture): only
dark land is lifted now, so Moab and the Jordan's plain keep their colour;
the drifting cloud shadows stay on it; and `water` is worked out once, before
the branch. Off, before and after: `bench/results/ground13/lift-sheet.jpg`.

**Main against the new build** (`npm run bench:mapa --display 2560x1440@1.5
--nitidez 1.5 --uncapped --runs 2`, main a930fbd, in turns; the card free of
others, the processor 70-80 % busy with them, so marked noisy, but the two
pairs agree): Jerusalén at 1 km 40.6 to 68.5 fps, 24.5 to 13.7 ms of GPU
(+10.1 and +11.5 pair by pair); the court 62 to 86 fps, 11.5 to 10.6 ms.
The storm 40 to 67 fps, 24.1 to 14.1 ms; the Mediterranean 108 to 128 fps,
8.4 to 6.9 ms.

**The opening is no longer**: five openings each in turns, 127 pipelines in
the first 25 s on both, the map there after 2.8 s (medians), the slowest
pipeline 1.26 s before and 0.83 s after. A story opened at once, the shadows
(`?sombras=1`), `?terreno=lotes` and `?memoria=baja` drew with no error; a tap
on the temple's court still glows and opens its card.

**Phones** (`?memoria=baja`, 402x874 at 3, main's shader and the new one in
one tab, 10th percentile; the bench's own `--phone` run would not start, the
processor being at 100 %): the whole land 1.37 to 1.13 ms. Jerusalén, each
taken twice: 2.9 and 3.3 before, 2.1 and 2.2 after. An earlier, shorter try
at Jerusalén gave the opposite (3.4 against 4.4), with the card full and the
map changing its own drawing size between readings, so this is "no worse", not
a measured gain. That tab, which made the shader again dozens of times, once
logged a pipeline refused for want of a depth format; eight openings at phone
size, four of each build, had none.

#### Checked by the main session on the merged build (2026-12-25)

Merged on top of the hill towns' streets (one conflict in `ground.ts`: the
branch's single read of the ring's mask kept). A code-only review (three
readers in Node, each finding run again by a second agent):

- The towns' grid: no fault. Run on the real town lists of three years with the
  view on every town in turn: 0 of 115,392 (town, cell) pairs missing at
  30 E.C., and old against new at 1.9 M points on and beside the cell borders:
  a difference of exactly 0.
- Fixed here by the main session: the detail pictures' gradients (`uvX`, `uvY`)
  were declared before the branches but three writes a variable out where it is
  first used, so `dpdx`/`dpdy` of the ground's UV sat five times inside the
  pictures' own branches (a wrong mip along the edge of rock, sand and litter).
  They are assigned now: in the generated WGSL the pair stands once, at the top
  of `main()`, and none is left in those branches.
- Fixed here: the litter picture was skipped where the far shrub dots still
  wear its relief (dry land, camera over 300 m from its target).
- Left, older than the branch: the far land's lift is applied before the photo's
  painted relief is divided out, so dark far hills come out brighter on their
  south-east slopes (1.26-1.43 times, the same on main).
- Pictures (1280x720, no antialiasing, no weather, «Animación» off, main
  7f5eefbb against the merged build, the same eleven views;
  `bench/results/merge-ground13`, `diff-*.jpg` is the difference times 8): two
  shots of one build are identical to the byte; between builds 0.3-1.3 % of the
  pixels differ by over 8 of 255 at Jerusalén, Rabá, Jericó and Babilonia (the
  profiler's own figures are 0.2-0.3 % of that), in the fields' pattern at
  Jericó and the far band; more at Cnido and Moab from low, where the lift was
  meant to change. Nothing a pair of stills shows side by side.
- Timed: `bench:mapa --url main --against merged`, 3840x2160 held
  (`--display 2560x1440@1.5 --nitidez 1.5`), uncapped, two pairs in turns, the
  card free and the CPU 65-95 % busy (all marked noisy). Frames a second, mean
  frame in ms, main then merged:

  | Place | main | merged |
  |---|---|---|
  | Jerusalén 1 km | 46.9 and 47.0, 21.3 | 62.9 and 63.4, 15.9 |
  | Rabá, street | 42.2 and 41.9, 23.8 | 61.3 and 59.4, 16.6 |
  | Storm | 46.4, 21.6 | 61.0, 16.4 |
  | Mediterráneo | 115.3 and 115.2, 8.7 | 121.2 and 120.4, 8.3 |
  | A story step | 88.1, 11.4 | 146.5, 6.8 |

  The merged build's p95 stays near 32 ms at Jerusalén, Rabá and the storm with
  a mean of 16: frames of one and of two refreshes, not looked into.

#### The picture's scale: checked by the main session on the merged build (2026-12-25)

Merged after the ground's shader. Two code reviews (the rule run in Node by
two readers, each finding run again by a second agent) and three rounds of
checks on the fixes; the Node models are in the scratch folders `rule-review`,
`rule-review-2`, `refute14-*` and `check5-rule`.

- The first review found the steady, GPU-timed rule sound (no change after
  30 s in 626 of 666 scene weights) and nine faults at its edges; the agent's
  fix round answered all nine (632 of 666).
- The second review found twelve smaller things, several brought by that
  round. Fixed by the main session, each confirmed in the models:
  - A story step: after its one drop, another is allowed when four or more
    readings in a row stay over a whole frame for a second (a step growing to
    twice its cost over 2-8 s ran its last 10 s at 50 fps, now 59-60; a cost
    arriving at once is still one change; hiccups up to 0.9 s cost none). The
    step counts as filmed only while the camera is the story's: not after the
    user takes it, nor on a walk. `reset()` forgets the step's used-up drop.
  - A settled view: far over the frame, the drop comes after seven readings
    in a row or four spanning 550 ms (a cost tripling took 1.0-1.5 s to
    answer, now 0.85-1.0; hiccups up to 0.4 s still change nothing). A run of
    readings stops where two are 2.5 s apart.
  - «Animación» off: a drag moves the camera from the pointer's own events,
    so the rule was fed one frame in 5 to 50 and took the time between its
    calls for frame times (a false drop in 19 of 72 smooth pans, now 0 of
    1,440; a real overload during a pan is now seen in 16 of 16 cases, 3-10
    of them missed before). Those frames are paced, only soon after a wheel or
    a pressed pointer on the map itself, and the timer that puts the still
    picture back at full size is armed by them too and waits for a frame
    already asked for (a late frame in the glide left it coarse in 6-12 of
    982 runs, now 0 of 1,030).
  - Turning «Animación» on from the still, full-size picture no longer hands
    its GPU times to the smaller scale.
- Withdrawn: two attempts to mend the path without GPU times (Safari,
  Firefox), where a slow desktop can settle near 30 fps at a large size.
  Both left a 30 Hz screen or a busy opening at half size for good in the
  model. That path is the branch's again, to the number (0 of 6,000 runs
  differ); the weakness is a row in open-map-work.md.
- Seen at the owner's size (2560x1440 at 1.5, nothing held, one headless tab
  under the bench lock, `scratchpad/main/w14-scale.mjs`, four runs): the scale
  stays 1 from the first frame to 6 s after the map and through a wide drag;
  one drop to 0.82-0.83 on the flight to Jerusalén 1 km (10.7-11 ms of GPU),
  held through two drags and 30 s still at 56 frames a second (the headless
  screen's rate); with «Animación» off, drags change nothing. In a story
  step (Babilonia 539, step 3) two runs dropped to 0.66 as the step loaded
  and kept it to the step's end with the GPU at 7 ms, two did not drop. With
  another program on the card (the same view at 14.6 ms) it went 0.83, 0.69,
  0.65, one change at a time, at 56. No page errors.
- Not seen in a browser: the still picture at full size with «Animación» off
  at a scale under 1. At Jerusalén the map never rests with it off (an older
  row), so that part stands on the model with the real MapControls.

### What is left of the frame at 4K, wave 14 (2026-12-25)

3840x2160 held (a 2560x1440 page at ratio 1.5, `?nitidez=1.5`), uncapped, the
card's own clocks at 1898 MHz, GTX 1080 Ti.

**The trap.** Uncapped, headless Chrome runs some 43 frames (640 ms) ahead of
the card. Whatever is hidden or shown reaches the timestamps that much later,
so a try that reads "the next half second" gives one layer's saving to the
next. The old prices of the blocks (3.9 ms) and the walls (2.8 ms) were probably
read so (the first try here was): don't use them. Here each frame carries its number and is read
by the label it was drawn under; repeated turns then agree within 0.02 ms.

**Before** (main, cc3e576a). What the render passes save when a part is hidden,
in ms. Parts hide each other (the ground is drawn last, and what a house hid it
must then paint), so the rows don't add up, and a minus is that ground.

| | Jerusalén 1 km | Rabá, street | Storm |
|---|---|---|---|
| Render passes, whole | 13.80 | 16.62 | 13.90 |
| Compute (placing the models), on top | 0.59 | 0.40 | 0.59 |
| Ground | 8.08 | 7.15 | 7.63 |
| Towns' blocks | 0.47 | -0.70 | 0.58 |
| Walls | 0.16 | -0.34 | 0.18 |
| Great buildings | 0.45 | -0.03 | 0.38 |
| Models: houses (plain) | 1.47 | 0.36 | 1.26 |
| Models with normal maps | 0.25 | 1.28 | 0.00 |
| Models, vertex colour | 0.03 | 0.14 | 0.03 |
| Far cards | 0.01 | -0.01 | 0.02 |
| Water | 0.25 | -0.03 | 0.28 |
| Sky, clouds, plants, the rest | 0.26 | 0.01 | 0.31 |
| All the models and the towns at once | 2.89 | -1.16 | 2.58 |
| Left with the ground hidden | 5.72 | 9.47 | 6.27 |
| Left with everything hidden | 1.36 | 1.35 | 1.36 |

By pass: the scene 12.36 / 15.19 / 12.44, upscaling's resolve 1.04-1.06, the
last quad (grade, names) 0.27, motion vectors 0.14, bloom about 0.25 in a
storm's flash only, shadows none (off by default).

**Four cuts, the same look** (each its own commit; Jerusalén 1 km, render
passes, medians, repeated within 0.03 ms):

| | ms after | bought |
|---|---|---|
| main | 13.80 | |
| The snow's ragged edge only where snow can lie (`weather.ts` `weatherOnSurface`): 20 hashes a pixel on every wall, house and person | 13.35 | 0.45 |
| The light's far window only where the near one ends (`gi.ts` `giPixel`, as the ground did) | 13.26 | 0.09 |
| A block works out one of its two looks, not both (`blocks.ts`) | 13.17 | 0.09 |
| A wall's fine relief read only where it shows (`materials.ts`) | 13.04 | 0.13 |

| After, ms | Jerusalén 1 km | Rabá, street | Storm |
|---|---|---|---|
| Render passes, whole (before) | 13.04 (13.80) | 15.16 (16.62) | 13.18 (13.90) |
| Compute | 0.59 | 0.40 | 0.59 |
| Ground | 8.09 | 7.39 | 7.76 |
| Towns' blocks | 0.33 | -0.86 | 0.41 |
| Walls | 0.10 | -0.33 | 0.08 |
| Great buildings | 0.21 | -0.03 | 0.09 |
| Models: houses (plain) | 1.16 | -0.85 | 0.98 |
| Models with normal maps | 0.20 | 0.79 | 0.01 |
| Water | 0.26 | 0.02 | 0.29 |
| Sky, clouds, plants, the rest | 0.26 | 0.00 | 0.31 |
| Left with the ground hidden | 4.95 | 7.77 | 5.42 |

(Rabá's view drew 222 to 242 draws from one opening to the next, its walkers.)

**The aim of 12.5 ms is not met**: Jerusalén is 13.6 ms with the compute
(14.4 before). What is left there, none of it in the towns' own shading:
the ground 8.1 (`ground.ts`), upscaling's resolve 1.05 (three's own `TAAUNode`),
the models' placement 0.59 (`models.ts`), and copying the picture and its depth
into the upscaler's history, outside the timestamps: 0.3 ms a frame by the
frame rate with both copies left out.

**Tried and dropped**: skipping a lamp that is dark or behind the face
(three's `direct`). A first version seemed to buy 0.44 ms, and had lost the
sun: three writes a variable's first value where it is first used, here inside
the branch, and set `directDiffuse` back to 0 after it. No error, and the
timing looked like a win: read the generated WGSL. Put right, it cost 0.14 ms
(testing only whether the lamp is lit: 0.1 more too). Drawing the houses
before the blocks and walls: 0.08 ms at best, not taken.

**The pictures** (1280x720, no antialiasing, `?clima=0`, «Animación» off, twelve
views, main opened twice): main differs from itself between two openings as much
as from this build (walkers, leaves, labels, the orchards' spots, field tiles).
Where main's four pictures agree, this build differs by over 8 of 255 in 0 to
0.14 % of the pixels, all of them walkers, leaves, labels or ground; at
Jerusalén 1 km in 1.7 %, all in the orchards outside the walls, whose
shader is the same to the byte. Babilonia's street: not one pixel. Snow on a
town and Jerusalén at 22 h among them. No house was lit at night in either
build, and no town's material glows (`userData.glow`): the only lit windows found
are Belsasar's hall. The snow gate's margin is sums, not a picture: the ragged
edge moves the line by 162.5 m at most, the gate allows 163; a town that
straddles the line was not photographed. The "before" column is from an earlier
sitting of the same day.

**The frames "of two refreshes" are the uncapped bench's own, not the map's.**
The final build at 3840x2160, 9 s still, then 9 s turning:

| Still | Gap, median / p95 / p99 | GPU, median / p95 (passes) | Page's work, median | Queue ahead of the card |
|---|---|---|---|---|
| Capped, Jerusalén | 17.9 / 18.1 / 18.2 | 13.1 / 13.8 | 5.3 | 18 |
| Capped, Rabá | 17.9 / 18.1 / 18.4 | 15.3 / 15.7 | 6.5 | 18 |
| Capped, storm | 17.6 / 18.1 / 18.6 | 13.5 / 14.2 | 5.0 | 18 |
| Capped, everything hidden | 17.6 / 18.1 / 18.5 | 1.6 / 2.0 | 2.6 | 4 |
| Uncapped, Jerusalén | 14.5 / 16.0 / 31.9 | 13.0 / 13.4 | 14.1 | 611 |
| Uncapped, Rabá | 15.9 / 32.3 / 33.1 | 14.9 / 15.4 | 15.6 | 640 |
| Uncapped, storm | 15.2 / 32.0 / 32.8 | 13.7 / 15.5 | 14.9 | 643 |

- No frame costs the card two refreshes: its p95 stays within 2 ms of the
  median while the gap's p95 is 32. Uncapped, a gap of 32 comes with one of
  0-2 beside it: two callbacks bunched together, the mean unchanged. The page
  is then held up by a queue of some 40 frames (its "work" of 14-16 ms is
  5-6 ms capped).
- Capped, 1428 of 1429 gaps are one tick; turning, 6 of 1425 are two. The one
  long one, still, was a 95 ms frame at Rabá, not looked into.
- Headless Chrome's own tick is 18 ms here (56 frames a second), not 16.7:
  the same with everything hidden, and with a 1200x700 page of 3.2 ms. Don't
  read 56 as a frame missed.
- Uncapped and turning there are callbacks of 80-280 ms (13-21 in 9 s); capped,
  none at Jerusalén or Rabá and one of 114 ms in the storm. Probably the full
  queue again; not proved.
- Rabá's street is 15.6 ms with the compute, some 16 with the copies: on a real
  60 Hz screen that leaves almost nothing over, so frames may be missed there.
- For p95, run capped; uncapped is for the mean. Not checked on a real screen.

#### Checked by the main session on the merged build (2026-12-25)

- **Code**, two readers in Node, each generating the WGSL from main's files
  and from the merged tree's (ground, both block materials, models, masonry,
  with and without the probes and the sky field): no fault found. The
  ground's shaders are byte-identical. The snow's gate is exact (the ragged
  edge adds at most 162.5 m; 4 million samples, 0 differ), the light's far
  window is skipped only where its weight was exactly 0 or the near one's
  exactly 1 and every read is at level 0, a block's kind is one whole number
  an instance and was a hard choice before, and the wall's relief fades to 0
  before its gate (0.0007 at 7.9 texels a pixel). No derivative is left
  inside a branch (the blocks had five), and no material gained a varying.
  To keep in step by hand: `RAGGED` and the 60 in `weatherOnSurface` copy
  the numbers of `snowLies` and `snowRagged`.
- **Pictures**, fifteen views at 1280x720 on main's build, the merged one and
  main's again (`bench/results/merge-frame14`, antialiasing off, the picture
  stopped before each): Jerusalén from 1 km, 5 km, 300 m, the street and a
  long low view, Rabá's street, Babilonia from 1 km and the street,
  Jerusalén's courts of 1000 a.E.C., and under the «snow» weather (line at
  600 m) Jerusalén three ways, Siquem and Samaria, which straddle the line,
  and Jericó below it. In every view the merged build differs from main no
  more than main's two openings differ from each other (the most: 1.3 % of
  pixels over 8 of 255 at Jericó in falling snow, against 1.6 % main to
  main). No page error in any of the three passes.
- **Speed**, 3840x2160 held, uncapped, two pairs, main (e5505827) against the
  merged build; the processor was full with another project's work, so the
  runs are marked noisy, but both pairs agree: Jerusalén from 1 km 62.8 to
  66.9 frames a second, GPU 15.0 to 14.2 ms (-0.93 and -0.72); Rabá's street
  61 to 64.8, GPU 15.7 to 14.8 ms (-0.88 and -0.94).
  `bench/results/2026-12-25T1127-e5505827+dirty.md`.
- Not done: the storm was not timed, and nothing was looked at in motion.

### The map at rest, wave 14 (2026-12-25, owner's Windows PC)

One headless tab, 2560x1440 at 1.5, under the bench lock. "Card" is the
tab's share of the GPU's 3D engine (Windows' counter). Before is main
52fe8526. The after figures were read with the wave's town work merged in.

| View | «Animación» on, 60 s after the last touch, with the withdrawn half rate: frames a second, card | Off, after a 1 s drag: last frame | Off, at rest: card |
|---|---|---|---|
| Wide | 28, 30 % -> 14, 10-16 % | not in 20 s -> 3.0-3.7 s | 42 % -> 0 |
| Jerusalén 1 km | 56, 65 % (scale 0.84) -> 28, 33 % (0.83) or 41 % (1) | not in 20 s -> 1.7-2.0 s | 85 % -> 0 |
| Capernaúm | 57, 63 % -> 29, 32 % | not in 20 s -> 1.7 s | 61 % -> 0 |
| Street | 57, 56 % -> 28, 31-33 % | drew nothing, see below -> 1.7 s | 2 % -> 0 |

- Why it never rested: the haze eases for minutes, the far plane follows it by
  centimetres, and the smoothing took each new projection for a move of the
  camera and began its 48 settling frames again. A place where the haze was
  already still did rest, which is why Capernaúm once looked different.
- In a street the drag drew no frame at all before: the controls tell of a
  move only every 10 m.
- The glide now ends in 0.6-0.85 s (under 0.03 px a frame is taken at once).
  The rest is the settling, 0.8 s, so rest comes after 1.7 s, not 1. Fewer
  settling frames were not tried: at Jerusalén and in the street the picture
  at rest still differs from one of 300 more frames by 0.5 of 255 on average
  (9 at the 99.9th percentile).
- Two pictures at rest are equal to the bit at Jerusalén and in the street.
- With the map at rest the games' moving backdrop behind it was all that still
  drew, 2-21 % of the card.
- «Animación» on: the branch drew half the frames after 10 s without a touch
  (and 12 a second while another window had the keyboard); the table's first
  column is that rule's result. **Withdrawn by the main session before the
  merge** (commits 45c22b9b and b14bdde5 are not in main): the owner shows the
  map on a TV to a group, where an untouched map is the one being watched, and
  people walking at 30 frames a second would be the visible cost. An untouched
  map keeps 56-57 frames a second (25 s watched at Jerusalén, merged build).
- The scale's hold while shaders compile, timed on main: at most 4 s in the
  opening (GPU 7 ms), 2.9 s flying into Jerusalén, 1.9 s in a step of
  Babilonia 539, 0.8 s into Babilonia, 0.3 s into Rabá. Batches follow one
  another, so the one drop came 6.6 s after the flight to Jerusalén began.
  No frame took over 14.2 ms of GPU, which fits a 60 Hz frame: no reason to
  shorten the hold here. A slower card may give one.
- A scale of 1 at Jerusalén is the rule's own: it drops when the middle
  reading passes 15 ms, and that run read 13.9-14.2.
- Against main in one pair each (2560x1440 at 1.5, busy processor, so marked
  noisy; main e5505827): `jerusalen-1km` and `historia` 17.7 ms a frame and
  18.1 at p95 on both, GPU 11.7 against 11.5 ms and 5.5 against 5.4;
  `arrastre` the longest task 51 against 110 ms.

#### Checked by the main session on the merged build (2026-12-25)

- **Left out of the merge:** the half frame rate for a map left alone (above).
- tsc, eslint, `check:mapa` and the build pass. One headless tab at 2560x1440
  at 1.5, under the bench lock, no page errors in either run.
- «Animación» off at Jerusalén 1 km: rest 8.6 s after switching it off, then
  no frame in 8 s. A 1 s drag: last frame 2.45 s after it began. Four wheel
  steps: 1.96 s. Year to 1000 a.E.C.: frames for 10.1 s, the new town all
  there, then rest. A flight to Capernaúm: rest at 7.3 s. Leaving a story:
  rest after 2.4 s.
- A code review (three readers, each with a verifier) found six things that
  held; all fixed before the merge and seen in the browser after:
  - **The glide undid a flight's aim** (it measured only the eye's move, so
    the controls' turn of the view was put back each frame: «Ver todo el
    mapa» from a low view landed 50 degrees off, in Node). The turn is now
    counted. In the browser, flights from a low pose to 450 km and back land
    0.00 degrees off, with «Animación» on and off.
  - A weather or month chosen in the panel asked for no frame at rest: the
    scene now listens to the weather. «Tormenta» chosen at rest: frames for
    2.2 s, rain 1.00 in the picture.
  - The walk's keys did not wake a resting map: W held 4 s now walks 5.8 m
    at 55-58 frames a second, and no frame is drawn with no key down.
  - The stream beds' 1.5 s wait after new ground had no timer (not seen in
    the browser; by reading).
  - A pointer move was a loud request (0.8 s of settling frames each): now
    quiet. A 3 s sweep over empty ground draws 14-17 frames a second and
    stops with the pointer.
  - These notes described the half rate as live.
- Found by the look, older than the branch, fixed: **a hover's glow outlived
  its building.** With the pointer still on Herod's temple mount and the year
  set to 1000 a.E.C., the mount's orange outline stayed over David's city.
  `inspect.ts` now drops a hovered thing that is no longer among what a
  pointer can land on. Seen: glow at 30 E.C., none after the year change.
- A story step with «Animación» off (`jesus` 10, Naín): frames throughout
  (22-57 a second while it arrived, then 51-57), the people in place.
- Not done: nothing was timed on the card at rest by me (the agent's figures
  above stand unchecked); the stream beds' timer was not seen; a flight was
  not measured before the aim fix in the browser, only after.
- Known and left: before Adán the map never rests with «Animación» off (a
  creative day asks for a frame every frame; older). The bench pose
  `belen-30` now stands about 210 m from where its older results were taken
  (a flight to one place lands on the houses): not comparable across this
  merge.
