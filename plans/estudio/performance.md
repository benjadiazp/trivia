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

### Terrain and the Flood after wave 16 (2026-12-29)

The first quick benchmark after the merges (`--quick --uncapped`, 04c928f3)
measured 3.13 ms on the GPU over Jerusalén and 3.35 ms in the storm. In the
storm a post-processing pipeline was still compiling at 3 s. Background CPU
load made both runs noisy.

- Earth lanes used to pay for flagstones and highway ruts too. The shader
  now runs each layer only where its weight can be positive. Checked in
  Chrome over Jerusalén and Éfeso and close to the ground in each.
- `npm run bench:mapa -- --only jerusalen-1km --uncapped --display 2560x1440@1.5 --nitidez 1.5 --warm 12 --secs 7`
  measured 13.60 then 13.34 ms on the GPU (1885 and 1898 MHz). One orbit per
  build, both marked noisy, 115 draws each, 2.65 and 2.69 M triangles.
  Treat the small difference as provisional. The 12.5 ms goal remains open.
- `floodRange.ts` samples the mountain once per boulder, reuses one rock mesh
  and the grid coordinates, and skips distant peaks. In 13 paired runs on
  Node 26, median build times fell from 38.11 to 25.86 ms for the summit and
  from 26.22 to 3.57 ms for the boulders. Positions, normals and indices
  matched byte for byte. A 128 × 128 grid of heights also matched.
- `npm run bench:mapa -- --hitch flood --display 1920x1080@1 --profile --secs 15`
  opens the story and jumps to step 6 after 2.5 s. The longest frame across
  both actions was 167 ms in each build. The longest gap between pictures was
  151 then 201 ms. In separate fresh browsers taking pictures at step 6,
  neither build had a frame gap over 90 ms during the first 10 s after the
  jump. Step 8 showed the family on the summit. The December 25 freeze
  remains unexplained.
- The Flood timing check reads the recorded lengths. It caught the fourth
  scene ending 1.7 s after its recording. The scene now lasts 21.5 s, leaving
  2.2 s after the 19.3 s clip. The shots and recording are unchanged. Checked
  in Chrome during the rain, the lift and near the end.

### City changes and memory on slower PCs (2026-12-29)

The videos were captured in separate, muted Chrome pages at 1360 × 768 with
the production export. The city runs used 4× CPU throttling. The clips in
`bench/results/review*.mp4` are local and ignored by Git. Recording changes
frame times, so the timings below distinguish isolated tests from live runs.

- At 4× slowdown a fresh flight could reach Jerusalén before its new era.
  In a separate run without recording the worker returned the first city
  in 570 ms of work. Ground changes, unpacking, the fields and the handoff
  put it on screen only at 24.0 s. Later changes took roughly 11 and 10 s.
  Timings varied considerably between runs. Keep the old fields with the
  old city. After 800 ms near the ground the timeline says «Actualizando
  ciudades…» until the matching nearby buildings appear. In the recording,
  changing the year again during a rebuild left the message up as intended.
- Field layout now checks reserved spots in nearby buckets. The same town's
  wells and presses are collected once. Five paired runs with real plans and
  fixed ecology and water gave identical parcel lists and masks. Median ms
  for Jerusalén in 30 E.C. fell from 142.6 to 34.1, Salomón's city from
  101.6 to 27.8, Jericó from 28.8 to 14.3, Éfeso from 152.2 to 41.7 and
  Babilonia from 191.1 to 53.5. These are layout costs alone.
- The models layer and inspector share a list gathered one town at a time.
  No street walker means no crossing grid. Five layouts with 85,906 models
  skipped 39,356 unused crossing cells and preserved order and coordinates.
  Timers for pending swaps and tile retries are cleared on exit.
- Paving reuses each cell's 25 neighbours. Seven paired runs gave identical
  bytes for paving and normals. At 512² paving took 21.14 ms instead of
  97.24 and normals 5.32 instead of 12.64. At 256² they took 8.31 instead
  of 33.26 and 1.87 instead of 2.87. Town soil samples are reused until
  either the ground or ecology changes. A quiet 4K run over Jerusalén
  measured 13.61 ms GPU at 1885 MHz, 67.2 fps and 31.1 ms p95 frame time
  (`review3-4k`). The target is 12.5 ms. No paired 4K gain established.
- The second camel needs 15 previous positions. CPU trails now keep 16
  slots only for leaders with followers. GPU rings also hold 16 instead
  of 64. A 200-leader mix needed 38,432 bytes on the CPU including offsets
  instead of 307,200. Across 1,200 ticks, including a worker transfer,
  526,352 position and angle values matched.
- Each renderer owns its clip textures. Once uploaded, the map keeps the
  spine, neck and head matrices for gaze. The model viewer keeps its own
  data. `models.clipMemory()` in the scene debug tools counts those arrays
  in bytes. The Flood kept 2.99 MB of 22.15, Abrahán 3.46 of 25.64 with
  11 people turning, and low memory mode kept zero of 23.90 MB. Foot
  corrections and other rig data are separate. Matrices matched across
  4,800 synthetic frames. Checked walking in the viewer and Abrahán at
  low memory. None of these measurements estimates the whole JS heap.
- Back from home restored the Exodus stop and camera (distance 45 both
  times, Chrome page restored from cache). Early exits left no live map
  workers, devices, timers, frames or canvases in the test. The graphics
  card still reported 112, 142 and 240 MB at home after three visits.
  Releasing the canvas and timers did not settle the GPU memory question.
- The year switch, `--hitch year,new-era` and `scripts/bench-map/heap.mjs`
  now share the arrival check. The models layer reports placement just
  before it shows the town in the same call. Checking after that call
  catches the last placement. A three-second minimum captured the switch
  at 8,969 ms on a quiet PC. The heap tool serves the static build with
  Wrangler. Use an explicit `--pause` for the old interrupted-year stress
  test. Two rounds of years 30 and -539 each ended at 1,902 MB after
  collection. This is still large. The 279.5 MB allocated in round two and
  still alive at its end includes objects replacing those from round one.
  Generated snapshots under `bench/results/` stay outside lint and
  TypeScript, including earlier copies of source files.

### Terrain, cities and camp on December 29, second session

Local on top of the first session's uncommitted changes. Paired Node 26
timings here isolate CPU work. They do not include browser scheduling,
shader compilation or time waiting for a town to appear. The local test
harnesses and film frames are in the ignored `bench/results/` directory.

- The streamed tiles share immutable grid indices and UV arrays by shape.
  Positions stay private for pads. Only the GPU index buffer is shared.
  Removing an attached UV before disposal can still free it via Three's
  `RenderObject.onGeometryDispose`. The coarse meshes share indices too.
  Height decoding runs in place. Across 24 real tiles caching geometry took
  236 → 127 ms and painting plus meshes 500 → 291 ms. Geometry and heights
  used 82.4 → 37.4 MB in those arrays. Wide and detail painting together
  took 639 → 435 ms. Heights, indices, positions, UVs and paint bytes
  matched across all 865 tiles. The Node paint test excludes canvas river
  strokes. Real transfer lists tested with cold and cached responses.
  See `dec29-terrain.mjs`, `dec29-transfer.mjs` and `dec29-delta.mjs`.
- The tile lookup now goes straight to the grid key. Across 50,000 samples
  clustered around ten towns it took 73 → 5 ms, or 118 → 6 with pads.
  With all samples in the very first tile the padded case took 5 → 8 ms.
  Checked seams, eviction and insertion in reverse (`dec29-lookup.mjs`).
  Refilling three streaming slots sooner reduced simulated arrival of 20
  tiles at Jerusalén from 866–884 to 412–498 ms. Jumping after 330 ms
  requested 37 files instead of 31. The ground still settles on a 120 ms
  debounce. In optional lotes mode free slots release their CPU positions.
- Eight city plans (`town17-check.mjs`, sum of medians, three alternating
  pairs) took 4491 → 3492 ms. Jerusalén at 30 E.C. 669 → 578, Rabá 499 → 418,
  Babilonia at 539 a.E.C. 2312 → 1729. The biggest savings came from looking
  up nearby streets from the centre out and reusing the wall rays. The
  packed results matched including 2.3 million wall vertices. For 106,301
  copies, unpack and tint fell from 41 to 29 ms, retained memory over the
  inputs from 57.7 to 40.8 MB (`town17-memory.mjs`). Walkers only need
  houses within reach of their home. CPU paths and followers were replayed.
  On a worker change from 30 to -1000 the previous town was retained by
  the callback even after collection. With the callback fixed the previous
  town was collected and dropping the callback freed 0.03 instead of 30 MB
  (`town18-worker.mjs`).
- The camp layout worker now prepares the two ends of each run of tents
  for the distant meshes. The main thread sets these on the drawn ground.
  Only the nearest tents switch to a detailed model, by binary search in
  tent order. Five paired medians in `camp17.mjs` on synthetic slopes with
  the actual site masks, including a structured clone with transfers.
  The instance matrices and colours, pens and banners matched.

| Camp | Tents | Layout and transfer, ms | All distant rows, ms | All mini tents, ms |
| --- | ---: | ---: | ---: | ---: |
| Sinaí | 96,841 | 226 → 194 | 37 → 9 | 18 → 15 |
| Guilgal | 236,703 | 300 → 288 | 78 → 17 | 50 → 37 |
| Elim | 300,000 | 364 → 310 | 85 → 29 | 59 → 46 |

### Changes of year, December 29

The terrain queries of the plants and walkers now use a grid around the
towns. In 66,600 probes over four years they matched the full search.
Checks in Node for 372 generated plans and 694 gate routes matched too.
Roads beyond 5 km are excluded before measuring every segment. A year
that keeps all the same towns, roads and ground can skip placement once
the map is settled. The benchmark counts this case separately from a
fresh placement. It also prints the render scale next to fps on a display
with upscaling.

Active city workers yield after roughly 120 ms so the timeline can cancel
a superseded build. Reused tiles stay available. With the real worker code
under Node 26, three interleaved pairs requesting Jerusalén at -1000
about 65 ms into another build took 850 → 303 ms when the old request
was Jerusalén 30, 2046 → 324 ms when it was Babilonia -539. An uninterrupted
Jerusalén took 730 and 710 ms across five pairs. A 13-year scrub at 30 ms
intervals, stale callbacks and late replies were tested separately
(`town21-early.mjs`, `town21-stale.mjs`). These figures exclude the cost
of drawing the new town.

Opening CPU tasks on Node 26. The two depth pictures together took 117 →
50 ms (13 pairs). A positive elevation on the source grid is dry outside
the finer map's bounds. The grass and ground cover use one deterministic
lattice generator and sort within bins, 49 → 15 ms across five layers,
15 pairs. Both maps and all 188,500 placements matched. Patch visibility
can reuse an unchanged view, centre and map version. The same 8,400 draw
lists were produced (`dec29-depth.mjs`, `dec29-grass.mjs`).

### Repeated visits, December 29

A delayed `terrain.json` could start a worker after the component had been
disposed. The request now aborts, late preload continuations check the
signal and rollback stays armed through scene construction. With the
response held until home, one worker remained in the old build, zero in
the new one. A simulated failure allocating the label canvas left zero
workers, devices, canvases, timers or frames. The weather layer can
compile without suspending the entire scene.

Reproduce the main measurements with
`node scripts/bench-map/visits.mjs --serve --port 3085 --visits 5 --at 1,3,5 --pressure --leave-early 9000 --gpu-dump`.
For the delayed-file test use `--visits 1 --hold-terrain` instead of the
visit, pressure and early options. Chrome for Testing, 1470 × 745.
`life-native-control.mjs` also added a wheel turn on every visit and
navigated to a different loopback origin before closing the page.
The exact counter names matter. Matching “Local Usage” as a suffix of
“Non Local Usage” inflates it. Results in `life-wheel-summary.json`, MB.

| Reading | Dedicated | Committed | Local | Chrome GPU total | Dawn | Transfer | JS heap |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Before | 53 | 57 | 53 | 60 | 26 | 2 | 5 |
| Home after 1 | 114 | 103 | 79 | 182 | 32 | 101 | 26 |
| Home after 3 | 178 | 105 | 76 | 211 | 28 | 138 | 29 |
| Home after 5 | 245 | 105 | 76 | 212 | 28 | 139 | 30 |
| Simulated memory pressure | 245 | 105 | 76 | 213 | 28 | 140 | 30 |
| Fresh origin | 221 | 58 | 52 | 117 | 26 | 53 | 5 |
| Tab closed | 224 | 61 | 54 | 72 | 0.08 | 53 | — |

No active map devices, timers, workers or frames at home. No surviving
GPU textures or buffers in the weak references sampled. Five small
canvases (1.38 MP together) remained stable. Turning off accelerated 2D
canvas still gave 103 → 171 → 240 MB Dedicated across visits 1, 3 and 5,
with 89 → 95 → 95 committed and Chrome's tracked total 188.8 MB at
both ends. [Microsoft KB 4490156](https://learn.microsoft.com/en-us/troubleshoot/windows-client/performance/gpu-process-memory-counters-report-wrong-value)
documents false growth in this counter. The measurements are consistent
with that issue. They do not identify the exact driver behaviour or
exclude leaks on longer visits. Reopen the leak investigation if Local,
Committed, live resources or native allocations continue to grow after
warm-up, especially on settled visits and Apple devices.

### Full resolution and playback, December 29

Previous local export on this PC, GTX 1080 Ti. Full resolution held on
a 2560 × 1440 page at 1.5×, `--nitidez 1.5 --uncapped --warm 12 --secs 7`.
The two 1 km orbits of Jerusalén took 13.50 and 13.67 GPU ms, at 1898 MHz.
CPU load marked both noisy, other GPU use 0–1%. File
`2026-12-29T1758-04c928f3+dirty.json`. The aim is 12.5 ms including compute.

- The four ground materials now wrap in their own layers of a texture
  array. Their mipmaps no longer mix neighbouring surfaces. Filtering
  stays anisotropic at 8×, with the original two sizes and orientations.
  The 12.24 ms experiment in `wave18-filter` used implicit derivatives
  inside branches. It was discarded because a neighbouring pixel might
  not take the same branch. The current material assigns both sets of
  gradients before branching and uses textureSampleGrad in all nine
  samples. The terrace derivative also moved out of its branch.
- In the nearest town the close layer replaces the photo entirely where
  the town's weight is one. Account for the full possible noise in its
  boundary, then skip the underlying relighting, modern grey, dunes and
  grass animation only in that interior. The probes still light the
  material. Sand and rock are sampled beside their blends and the
  paved road doesn't look up unused ruts. The generated shader in
  `wave20-search/*.wgsl` shows the probes assigned before the branches.
- With explicit gradients `wave20-guard` measured 12.25 GPU ms at 1898 MHz,
  75.5 fps at scale 1, 29.8 ms p95 frame time. This was marked noisy for
  other CPU load (35%). Compare GPU time at the same clock and also
  report normal dynamic resolution. The 4K sweeps in `sweep17b.mjs`
  used temporary pipeline variants on a stationary map. They are for
  isolating terms, not interchangeable with a full production orbit.
- Pixel comparison (`pixels22.mjs`, 1600 × 900, post and animation off).
  In one tab alternate the interior skip and full shading twice. Count
  only channels stable across the two pictures of each. At 1 km and
  4.7 km the maximum difference was zero. In the street and north of
  town it was 5 and 1 out of 255, respectively, with means below 0.000003.
  The first test (`pixels21`) reused mutable render descriptors, producing
  validation errors. Discarded. No errors before or during the test
  with independent descriptors for the alternate pipeline.
- With measured headroom a film can regain sharpness at a hard cut.
  A 14-second simulation gave a rise only at 5 and 10 seconds, never
  in between, at 30, 60, 90, 120 and 144 Hz. The path without GPU times
  is unchanged. With animation off, a creation day now stops drawing.
  Three 3 s idle samples across days 1, 3 and 6 gave zero canvas writes.
  An explicit day transition drew 300 in 5 seconds and stopped again.
- `--hitch flood-cold,flood --display 1920x1080@1 --profile --secs 26`
  runs the whole landing and separates the jump from choosing the story.
  A jump at 350 ms after choosing still needed 1.38 s for the first canvas
  texture and 1.46 s for the first-picture mark. Then at most 278 ms
  between pictures, down from 363 before. On a settled page jumping at
  2.5 s, longest frame after the jump 84 → 17 ms, largest gap between
  pictures 77 → 34 ms. This does not explain the December 25 stall
  seven seconds into a shot. Files T1803 and T1856, one pair each.
  In the latter run the entire opening plus jump had a 150 ms longest
  frame. No errors in either step-6 run.
- `--hitch year` at 1920 × 1080 took 7.66 s to final placement of
  the first-century map from -1000, 83 ms longest frame (T1856).
  The nearby town is visible earlier. `wave19-normal.json` saw that
  town at +1.14 s returning to 30, full placement at +4.26 s. For the
  unchanged 30 → 31 case it took 3 ms to recognise the existing towns.
  On the 4× CPU proxy the same case took 175 ms and there was another
  19.7 s of background work including settling.

### Placement and fields, December 29

A worker's copies remember two slot numbers so the displayed placement
stays intact until its replacement is complete. The active array verifies
the identity, so a cancelled or removed copy can't claim its old slot.
The other instances keep a map. Across a synthetic set of 435,000 copies
including 5% without hints, 12 moves with every third cancelled
(`slots18.mjs`, Node 24), median indexing fell from 82 to 14 ms, retained
heap from 98.3 to 91.1 MB. With all people visible gathering 435,600
copies for placement took 1.2 ms instead of 9.7. Five GPU-only attributes
share zero-filled CPU storage for their initial upload. They still have
separate GPU buffers. The map saved 32 MiB at 524,288 slots on low
memory and 36 MiB at 589,824 slots on normal.

`qa19.mjs` checked placements in Chrome after 30 → 31 → -1000 → 30 in
both budgets, after a rapid scrub, with people off and back on, and at
Jerusalén and the lake with the optional terrain batches and shadows.
All 15 reads had zero wrong slots, placements, flags, models, walks,
duplicates or stale driven copies. The camera and worker tests recorded
no errors. The 4× low-memory proxy still took 20.1 s to show the near
town on an untimed cold flight in this build, with 560 ms of field work
spread over several seconds.

In the next build, Voronoi clipping reused its scratch arrays. Raster
rows have separate bounds for the interior and fading edges. A spare
mask can be reused on a pan or year change. Eight real plans, warm
ecology with actual terrain and synthetic land colours, five paired
medians combined (`farm22-transitions.mjs --pan`, then `--low --pan`).
At 2048² the work took 389 → 233 ms and at 1024² 314 → 180. Parcels,
masks at four positions and plants matched, including interleaved changes.
Routing highways against only overlapping outlines gave the same runs
in four years, 4.34 → 1.56 ms in 30 E.C. (`route19.mjs`). The scheduler
also spends up to four spare milliseconds on urgent tasks between
frames when the browser offers idle time and the camera is still.

In `wave21-lowcity.mp4` (1360 × 768, 4× CPU, low memory) the first-century
town appeared at 13.7 s. Changing to -1000 and back then took roughly
5.5 and 6 seconds to show locally. The previous low-memory recording
left before the new city showed at 24.5 s. These runs include recording
and load variation. Full placement was later. Keep profiling the first
flight, including shaders, the repeated reground and final handoff.

### Integrated measurements and continuation, December 29

Local main at `04c928f3` plus both sessions' uncommitted changes. Chrome
for Testing 159 on the GTX 1080 Ti. Keep `bench/results/` out of Git.
The original nine review clips and the numbered films from this session
remain there.

- The same two year rounds as in the previous session,
  `node scripts/bench-map/heap.mjs --port 3078 --years 30,-539 --rounds 2`,
  gave 802 MB at the starting view, then **1309 → 1309 MB** after forced
  collections, previously 1902 → 1902. The end reading is 593 MB lower
  (31%). This is Chrome's JS heap measure, not total physical usage or a
  per-feature attribution. Of the second round's allocations, 128.9 MB
  were still alive, including replacements for the first round's objects.
- Two more fixed 4K orbits with `--only jerusalen-1km,tormenta --uncapped
  --display 2560x1440@1.5 --nitidez 1.5 --warm 12 --secs 7 --runs 2`.
  File `2026-12-29T1904-wave22-full-04c928f3+dirty.json`. 1898 MHz,
  full render scale in every row. The machine was heavily shared. In one
  sample taken between tests an unrelated process used 49% of all CPU
  time. The first storm logged a 3 s pipeline warm warning. No lost
  device reported.

| View | GPU ms | fps | p95 frame ms | CPU used by others |
| --- | ---: | ---: | ---: | ---: |
| Jerusalén, 1 km | 12.49 | 51.0 | 50.1 | 89% |
| Storm | 28.50 | 30.4 | 111.8 | 36% |
| Jerusalén, 1 km | 12.48 | 57.4 | 38.4 | 68% |
| Storm | 12.64 | 73.3 | 29.9 | 66% |

The clear view met the GPU budget. The storm and overall frame pacing
did not reliably meet it. In a stationary storm ablation skipping
streams inside the town gave little more than measurement noise, so the
existing water and puddles were retained. `wave22-auto` at the owner's
screen size, normal frame cap and automatic resolution, gave 54.5 fps
at scale 0.5, GPU 13.08 ms. Another application was using 55% of the
GPU. The 3840 × 2160 canvas in that run had a 1920 × 1080 scene.

The final internal checks included the static production export (4,279
files, largest 2,785,548 bytes), TypeScript, ESLint, `check:mapa` (202
places, 15 journeys and 255 events) and `check:casas` (117,791 grid
houses, 96 scenes, 6,657 checks aboard boats). No voice generation,
repository commits, pushes or deployment.

The follow-up `wave23-auto` on a quiet PC (other CPU 15%, GPU 1%,
1898 MHz) used the map's own automatic resolution at 2560 × 1440
and 1.5×. Over Jerusalén at 1 km, **60.1 fps at 100%**, 16.8 ms p95,
16.9 ms p99, no frame over 20 ms in 9 seconds, 12.8 GPU ms.
This meets the frame-rate goal with 0.3 ms still to save for the
GPU-time goal in this capped run. Separate clocks and test modes
matter. Do not average this with the fixed uncapped tests.

The picture-scale controller now disregards old GPU samples across a
pause of about a second. Slow GPUs can have longer intervals during
continuous drawing. A sequence of seven 25 ms samples with a 1.1, 1.6
or 2.4 second pause after the fourth no longer lowers resolution until
seven new samples have arrived. Sustained 240 ms samples at 1.2 second
intervals still trigger the lowest scale.

Pausing next to a town used to stop new ambient smoke while continuing
to redraw until every existing particle died. On a quiet view of
Jerusalén after turning «Animación» off, `idle22.mjs` counted 443 and
489 canvas texture requests over 12 s, with the last requests in the
7.5–8.5 s range. The map now clears ambient particles when paused
outside stories. On the same test the counts fell to 47 and 46, zero
after 1.5 s. No story emitter is removed. Local outputs
`wave22-oven.json` and `wave23-oven.json`.

The last fixed-resolution comparison on this build was
`2026-12-29T1917-wave23-fixed-04c928f3+dirty.json`. Both views used
3840 × 2160 at scale 1 and 1898 MHz, uncapped. The quiet Jerusalén
orbit gave **12.16 GPU ms**, 77.3 fps, 28.8 ms p95, 115 draws, 2.67 M
triangles, 1712 MB in renderer accounting. The storm gave 12.93 GPU ms,
72.3 fps, 29.3 ms p95. That row was marked noisy (other CPU 29%).
No visual setting was lowered for this result. The high p95 here is
specific to uncapped presentation in this pair. Use the capped 16.8 ms
p95 above to describe the experience on this PC.

The optional `--verify-slots` readback now checks placement after the
hitch timing window. Run `node scripts/bench-map.mjs --hitch year
--memoria baja --verify-slots --display 1360x768@1 --secs 5` (T1926).
Moving from -1000 to 30 took 5.24 s to full placement. Longest frame
33 ms, largest picture interval 48 ms. Of 395,719 copies, none stale or
in a wrong slot, model or position. The CPU view shared by five GPU
buffers saved 33,554,432 bytes. This low-memory run was at native CPU
speed. It measures a settled year switch separately from first flight.

Two more fixed, uncapped 4K storms on the same hardware, file
`2026-12-29T1928-wave25-storm-04c928f3+dirty.json`. The first was
quiet, 12.90 GPU ms at 72.5 fps, with a 30.9 ms p95 frame time. The
second reached 13.07 GPU ms at 46.9 fps with a 59.3 ms p95 and was
marked noisy. Both used the full resolution at 1898 MHz. Even with
the GPU to itself the storm needs a further 0.4 ms to meet the target.

Suggested sequence for the next measurements

1. Keep the local changes on main. Build once with the installed Node 26
   runtime. Run `node scripts/bench-map.mjs --only jerusalen-1km,tormenta
   --display 2560x1440@1.5 --nitidez 1.5 --uncapped --warm 12 --secs 7`
   and compare the full-resolution storm on a quiet machine. Use the same
   command without `--nitidez` and `--uncapped` for normal playback.
2. The slow-PC first flight is the next CPU target. Record the elapsed
   time of the local early swap separately from the global placement.
   `qa19.mjs` and `wave19-low.json` capture the queues before the latest
   field changes. Profile a view from entry without recording before
   deciding whether to transfer the remaining field layout or finishing
   work to workers. Test field masks during a pan and year cancellation.
3. If the long pause returns, use the two Flood hitch scenarios and log
   the first picture, picture gaps, compiler stalls and frame callbacks
   independently. A black or empty view during startup can miss frames
   even when callbacks run on time. Test more than one jump delay.
4. For memory, repeat the visits **after settling** on the target device.
   Preserve the reporting of both process counters and native allocations.
   The short Windows runs cannot establish iPhone or iPad limits.

### City symbols during the first flight, December 29

The first flight is quite different from a settled year switch.
`bench/results/first25.mjs wave25 low` profiled the real low-memory
page at 1360 × 768, 4× CPU throttling, fixed sharpness 1. Choose 30,
then fly to Jerusalén at 1 km 900 ms later. The first worker answer
arrived at 1.79 s. A new tile required another build, the fields
reached their six-second wait, and the local and global handoffs came
at 18.43 and 28.96 s. One step for the distant city symbols alone
took 115 ms. The profile also shows node construction, buffer writes,
collection and draw submission. This is a throttled browser including
profiling overhead.

The year now keeps an unchanged symbol when the city's style, size,
walls and temple still match and the ground under it has stayed put.
Tiles and pads invalidate only the towns within reach. Block matrices
are prepared in batches while the old set is shown. An intermediate
attempt redrew the whole layer if a flight changed the ground during
preparation, a 142 ms step in `wave26-low-first.json`. The current
path updates symbols under construction too and retries the batches
if needed. A larger instanced mesh now releases its predecessor's
geometry. The scene no longer copies and compares every town id every
frame.

With Node 26, `bench/results/symbols26.mjs` compared against the copy
`symbols25-before.ts`. The same models, matrices, colours, sizes, kinds
and heights at 24 dates with synthetic ground. Also tested replacing a
year in flight, changing the hidden towns, dropping a wall and changing
elevations during the last batches. Median total and longest step, ms,
seven paired repeats, for **symbols only** with all symbols visible.

| Years | Previous total | New total | Previous longest | New longest |
| --- | ---: | ---: | ---: | ---: |
| 30 → 31 | 35.24 | 0.06 | 18.06 | 0.06 |
| 31 → -1000 | 18.96 | 11.24 | 12.01 | 2.47 |
| -1000 → -539 | 22.27 | 15.80 | 12.20 | 2.53 |
| -539 → 30 | 34.04 | 27.43 | 16.91 | 5.96 |

In the same harness, 200 notifications of a changed tile away from
every city took 334 → 1.07 ms. A tile covering part of Jerusalén
produced matching matrices. The map normally hides most of these
symbols as soon as the life-size towns arrive.

On the same 4× CPU profile with this change, the city symbol steps were
below the 25 ms cut of the slowest twelve. Local handoff at 16.34 s,
all 152 towns at 26.35 s, 396,080 copies checked with no errors. One
3 s pipeline warm warning. The fields still used the full 6 s wait.
The largest placement step was 222 ms, up from 117 in the first run.
Both runs include large variations in compilation and browser load.
In the separate `wave27-lowcity.mp4`, observed at 0.5 s intervals,
the first-century town appeared at 15.1 s, then the old and new towns
at 40.7 and 62.6 s. The cuts were requested around 35.3 and 56.3 s.
No errors or pipeline warnings in the 77 s film. The symbol test shows
a repeatable gain. More runs are needed for whole-flight times.

### Fewer terrain buffer copies, December 29

`cost27.mjs wave27` found several calls to `setGeometrySize` in the
render loop during the first flight, including 59 ms in one sampled
stack. The map used to resize and copy a whole batch several times
during the same change of zoom. It now returns all abandoned slots,
reuses any that fit, calculates the same growth increments as for
individual pieces, then resizes the buffers once. New slots use the
arrays written by three's addGeometry, with precomputed bounds. Reused
slots take new typed arrays as before.

Node 26 `--expose-gc bench/results/batch28.mjs`, same local tiles and
flight positions, five paired medians. Includes the initial add, moves
in and out over Jerusalén, eight more views and, for fine tiles, release
and reuse in reverse order. Vertices, UVs, normals, rebased indices,
levels, boxes and spheres matched for every active piece.

| Layer | Total CPU ms | Largest update ms | Resizes | MB copied on resize | Final geometry MB |
| --- | ---: | ---: | ---: | ---: | ---: |
| Wide, 103 pieces | 34.30 → 19.69 | 17.10 → 5.67 | 10 → 3 | 59.67 → 19.91 | 17.79 → 17.92 |
| Detail, 132 pieces | 38.86 → 24.14 | 13.83 → 7.65 | 10 → 4 | 68.71 → 27.35 | 19.91 → 19.84 |
| Optional lotes, 20 tiles | 50.30 → 34.63 | 14.23 → 6.68 | 6 → 3 | 62.49 → 36.28 | 22.98 → 22.91 |

The first experiment increased the wide and detail buffers by 5.12 MB
together. It was dropped. The final one used 0.06 MB more for those two
combined. These figures measure the CPU arrays and the calls preparing
a batch. They do not include GPU uploads or rendering.

### Settled visits and the shadow caster, December 29

The longer control on the build before the terrain batch changes,
`wave27-settled.json`, used `node scripts/bench-map/visits.mjs
--serve --port 3085 --visits 4 --at 1,2,3,4 --pressure --gpu-dump`.
All four visits settled at Jerusalén in 14–18 s, 60 fps, 17–18 ms p95.
No errors. At home after each visit there were zero frame callbacks,
workers, devices, sampled GPU textures or buffers left. Five small canvas
wrappers remained. Windows and Chromium readings in MB.

| After | Dedicated | Local | Committed | Tracked GPU total | Dawn | Transfers | JS heap |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Home 1 | 116 | 75 | 105 | 226 | 26.29 | 156 | 31 |
| Home 2 | 150 | 75 | 106 | 252 | 26.29 | 182 | 33 |
| Home 3 | 184 | 68 | 106 | 255 | 26.29 | 185 | 34 |
| Home 4 | 220 | 69 | 109 | 253 | 26.29 | 183 | 34 |
| Pressure | 220 | 69 | 109 | 254 | 26.29 | 184 | 34 |
| Closed | 213 | 62 | 75 | 22 | 0.08 | 3 | — |

The four on-map Local readings were 1840, 1844, 1834 and 1850 MB.
Dawn and the Windows process counters cover different resources.
The total Chromium transfer allocation levelled out after the second
visit and fell on closing the tab. The GPU process's working set at
home still rose from 736 to 882 MB, falling to 312 MB on close. Longer
runs could distinguish caching from retention in that process.

**A separate real leak with shadows on.** `batch28.mjs` exposed an
exception on disposal of all three types of terrain batch. The caster
uses the main batch's matrices and geometry. Disposing the main mesh
cleared its matrices before the caster could dispose them. The error
stopped the map's teardown before reaching the workers and renderer.
In Chrome on the old build, `wave27-shadow-exit.json`, one visit
with `--params "&sombras=1" --leave-early 12500` left **two workers,
one WebGPU device, 60 frame callbacks per second**, the debug hook,
956 MB Local and 1045 MB Committed at home. The error and stack match
the Node failure. This setting is optional. The default visits above
had shadows off.

The caster now gives back the shared fields before disposal and releases
its own resources. Verification on the new export used
`node scripts/bench-map/visits.mjs --serve --port 3085 --visits 2
--params "&sombras=1" --leave-early 12500 --gpu-dump --verify-exit
--out bench/results/wave28-shadow-exit.json`. Both exits passed, with
zero devices, workers, canvases, frame callbacks, hooks or errors. Local
79 then 75 MB, Committed 105 then 101, JS heap 26 then 28. Dedicated
still reported 112 then 142 MB. Use `--verify-exit` on client visits
to fail on an exception, leftover map workers, devices, DOM canvases or
the debug hook at a sampled exit. The earlier failing run is
`wave27-shadow-exit.json`. This check is particularly useful after
upgrading three because the caster shares private BatchedMesh fields.

The later `wave29-lotes-exit.json` test also passed `--verify-exit` after
a full visit with `--params "&sombras=1&terreno=lotes&memoria=baja"`.
The view settled in 20 s at 59 fps and 18 ms p95. Local went from
2023 MB in the scene to 76 MB at home. The optional shadow and lotes
combination still uses a lot of memory. It remains opt-in.

### Two gaps in the terrain on first approach, December 29

The films `wave28-flight.mp4` (normal) and `wave28-batches.mp4`
(`?terreno=lotes&sombras=1`) cover Jerusalén → Capernaúm → Jope →
Salamina → Rabá → Jerusalén and a storm. The fine and ultra batches
released all active pieces at Salamina and painted all attached layers
on return. The distant coast at Salamina is blurry on both paths.
The optional settings showed two separate blank areas in the first
three seconds.

1. The new tiles removed the map underneath them before their own
   shaders were ready. Now each batched level uses the first-draw hook
   of its own material, with the same handoff for masks and ground
   queries as the ordinary tiles. The scene skips the extra warm of an
   unused unbatched tile shader in this mode. In `wave29-batches.mp4`
   the white rectangle over Jerusalén and the blank screen have gone.
2. Farther out, the wide map disappeared for a fraction of a second.
   The four `wave30` films, logging pipeline readiness for each terrain
   batch, showed this only with shadows on. The driver was still
   compiling the wide map as the geometry grew. Forcing synchronous
   drawing in `wave31` kept it visible but stopped a frame for 1280
   and 1387 ms. Retaining the geometry id in `wave32` did not help.
   Holding the wide map at a fixed level in `wave33` isolated the
   resize. None of those three experiments went into the map.

The wide map now starts with room for 60% of its levels with shadows
enabled. Its measured peak on the first descent was 53%. This brings
about 12.5 MB of geometry allocation forward on the opening screen,
plus the corresponding GPU storage. No change in starting capacity
for the default settings. Same Node 26 flight as above, `batch34.mjs`,
wide map only. 10 resizes → 0, 34.39 → 12.54 ms, 17.79 → 16.82 MB at
the end, identical active geometry. A flight elsewhere can still grow
the batch. Recheck the reserve after changing the maps or zoom levels.

In the final production comparison `wave34-cast.mp4` (shadows) and
`wave34-both.mp4` (shadows with lotes) neither gap was visible on the
first descent. From the flight request onward, zero wide batch pipeline
misses in the instrumented draws. No page errors or warm timeouts.
There was still a 545 or 628 ms frame on reaching the near view with
shadows. This remains a separate startup cost. For the visual comparison
use the same shots of the `wave30` films from 1.8 to 3.3 s. Scripts
`blink30.mjs` and `flight29.mjs` are local like the films.

### Local handoff after wave 34, December 29

Everything remains uncommitted on main over `04c928f3`, including the
work from the previous session. Keep both sets of changes. No production
deploy or paid recording. The last export includes the Ararat exit and
the wide terrain reserve. Earlier full checks passed. Changes afterwards
were checked with ESLint on the edited files, the production build's
type check, the paired Node tests, client exits and recordings above.
Benchmarks are specific to the build identified by their wave. The
quiet 4K orbits precede the last city and terrain work. The final
flights were at 1360 × 768 and cannot be used for 4K timing.

Start the next profile with the 222 ms placement step and the 6 s field
wait in `wave27-low-first.json`. Compare the first visible court in the
two return films. Check the near-view pause with shadows independently
of the now-visible terrain. On the target hardware repeat the fixed
4K orbit, phone tests and settled exits. For the hitch use both cold
and settled jumps and keep the picture gaps after the first picture
separate. The low-memory Chrome proxy cannot establish physical phone
memory limits or Safari timing.

### After publishing, December 29

The owner requested publication. GitHub main fast-forwarded from
`8191420d` to `56ab977b`, including both local sessions. Cloudflare
Worker version `f583ac73-1753-4b74-a68c-8a058a6961de` went live. The
served home page, map, terrain metadata, service worker and a referenced
JavaScript chunk returned 200 and matched the export byte for byte.
The untracked December 11 Bun lockfile predates Wrangler. The repository
uses npm and the tracked package-lock. The ignored results directory and
local configuration remain local. The entries about work still awaiting
publication above describe the state at the time of the measurements.

**Field handoff.** The ground tests now skip interpolated slopes and
water only where every sample passes with a margin. The norm of a
bilinear blend cannot exceed the largest corner norm. Drawn water is
still checked. A parcel within a 74 m radius and far enough from the
nearest road can skip the other road probes, using the road index's
100 m maximum spacing and 3 × 3 cells. In a held frame, urgent CPU-only
steps can use spare idle time even behind a task waiting to draw.

Node 26, routed roads, real terrain, synthetic land colours,
`farm35-final.mjs`. The sum of five-pair medians over four scenarios
fell from 90.62 to 60.29 ms at 1024² and 106.80 to 74.10 at 2048².
Jerusalén at 30 with four neighbours at low memory took 39.60 → 28.94.
33 comparisons and 40,360 parcel records at each size with masks and
records matching. `farm35-reach.mjs` skipped 20,500 of 50,000 road tests,
zero incorrect clearances. The held-queue simulation in `farm35-budget.mjs`
spent 84 instead of 126 frames when the browser offered 4 ms per frame.
No change with 1 ms offered. The six-second fallback is unchanged.

**Model placement.** The 222 ms step in the earlier report was from
the page's accumulated work counters. A CPU profile started only after
the first town swap could not attribute it to the flight. `first35.mjs`
starts profiling before navigation and resets the counters at the year
request. The first list now writes the renderer's own arrays in chunks.
Offsets are counted by dense model id in first-use order. Draws for new
model kinds can be prepared before the atomic swap. No model is shown
from a half-written placement.

In the first revision, Node 26, nine paired rounds with a mock GPU,
77,154 inputs and 86,370 slots (`life-gpu35-phases.mjs`), the median
longest step was 13.55 → 1.31 ms, total 17.02 → 15.19. Subsequent
placements also matched. In the browser a 111 ms initial handoff still
included pipeline setup and the first draw requests. In the next revision
those run in separate steps too. `place39.mjs` and
`life-gpu35-mixed.mjs` checked active buffers, resizing, loose copies,
carrying, removing and restoring 5,100 animated people, and cancelling
during allocation, pipeline setup and draw preparation. Cancellation
can leave unused draws ready to reuse, with zero copies.

The intermediate browser run `wave36-normal.json` read seven placements
including a rapid scrub and people off and on. Up to 427,111 copies,
zero wrong or stale. Placement times for 30 → 31 → -1000 → 30 were 2,
5320 and 3752 ms. At 4× CPU slowdown, `wave36-low-first.json` saw the
first-century town at 15.45 s, with 5.27 s from starting its fields to
starting its local swap. Full handoff 25.41 s. A preceding run at
`56ab977b` had no previous town on screen when the work started and
skipped the fields wait. Its local handoff took 9.51 s, global 29.08 s.
Do not compare those two timings as if they started in the same state.

### Terrain pads, monuments and weather, December 29

The main thread now locates affected terrain rows and columns by binary
search, restores old footprints before blending current ones and uploads
only levels whose positions changed. Terrain bounds use the same direct
array scans for tiles and batches. Only the vertical centre can move when
levelling. Ground and pad notifications stay in the same order.

- `pads36.mjs` with `pads36-actual.mjs`, Node 26, eleven pairs on 27 real
  tiles including lake beds. Six historical and removal passes took
  12.75 → 5.28 ms, with 65 instead of 100 levels to update. The 108-pad
  stress test took 85.88 → 37.84. The optional batch path took 1.91 →
  1.28 and 23.43 → 13.18 respectively. Heights, skirts, spheres and
  geometry matched. In `pads36-scene.mjs`, 20 tiles around Jerusalén,
  seven changes totalled 6.15 → 2.88 ms with the same notifications.
- `mon36.mjs`, seven pairs with worker-format data. The temple mount
  accounts for 112,092 of 188,649 vertices in the first-century city.
  Batching transforms and merging in sections took 21.69 → 16.03 ms
  for its monuments and 6.72 → 3.31 ms for the longest step. The largest
  cached merge step took 2.94 → 0.45. Immutable colours and AO stay on
  the original, saving 2.85 MB for the placed copies. All five buffers
  matched in that city, at -1000 and in Babilonia at -539. The stress
  test covered 13 cancellations, height and origin changes and shadows.
- The ground's cloud shadow saturates at 0.75. With the actual minimum
  of the cloud texture, less a rounding margin, a uniform test can
  prove full saturation in storms. Otherwise it keeps the five filtered
  reads. No change to anisotropy. `wave37-full` at fixed full 4K,
  1898 MHz, quiet, gave 12.27 ms at 77.2 fps in clear weather and
  12.71 ms at 72.8 fps in the storm.
- Rain, hail, snow, dust and splashes use one shared sequence of seeds
  and flat instanced cards. `rain38.mjs` matched all corner and seed
  values at 489,600 submitted indices and 249,600 at half density.
  Geometry arrays 13,708,800 → 640,460 bytes at normal density.
  `wave38-weather.mp4` went from storm to rain, snow, desert wind and
  clear. 40,000 rain instances drawn in one pass at full storm, no page
  errors or timeouts. `wave38-storm` had 2.756 M triangles, 12.76 GPU
  ms at 73.5 fps. Kept for the memory and draw work saved. No reliable
  improvement in total frame time from the cards alone.

### Combined follow-up measurements, December 29

Local build on top of `56ab977b`. In `wave40-low-first.json` and
`wave40-startup.json`, Chrome 159, low memory, 1360 × 768 at 4× CPU
slowdown, the first 18 towns were already shown before selecting 30 E.C.
This is the same sequence as wave 36. One run each, including sampling.

| Time | Wave 36 | Wave 40 |
| --- | ---: | ---: |
| Largest initial model placement step | 111 ms | 11 ms |
| Largest single task step after the year request | 63 ms | 46 ms |
| Fields requested to start of local handoff | 5.27 s | 3.83 s |
| Local town visible after the year request | 15.45 s | 14.01 s |
| Global handoff | 25.41 s | 24.36 s |

The first-flight terrain changed beneath the new town in both cases.
The latest largest step was a GPU buffer allocation. 396,071 copies
checked, no placement errors, stale copies, page warnings or failed
tasks. The 25 ms maximum over **all** startup tasks was work on paths.
The browser runs include unrelated variation. Use the paired Node
results for the cost of individual changes.

`wave40-final` at 2560 × 1440 @ 1.5 with sharpness 1.5, uncapped, 12 s
warm, 7 s measured, 1898 MHz, quiet for both rows. Jerusalén at 1 km
77.0 fps, 12.20 GPU ms, 29.0 ms p95 frame time. Storm 72.8 fps,
12.86 GPU ms, 30.6 ms p95. Both used full 3840 × 2160. The 12.5 ms
target is still open for storms. This build included the film UV fix,
before moving the velocity lookup out of the eight-sample loop. Blur
is inactive in both of these orbits. Compare normal capped automatic
resolution separately.

The final export passed TypeScript, full lint, map data checks, housing
and boat checks, and the production build. In `wave41-shadow-exit.json`,
one settled visit at 1470 × 745 with `sombras=1&terreno=lotes&memoria=baja`
gave 60 fps and 18 ms p95 after 19 s to settle. All seven workers and
the WebGPU device were gone at home. No frame callbacks, page errors,
map canvases or debug hook remained. Local GPU usage 2005 → 76 MB.
The 42 numbered recordings and the nine original review files remain
local under `bench/results/`. Next hardware checks are a real low-end
PC and Apple devices. The independent follow-up on this GPU is the
storm's remaining 0.36 ms. Preserve the equal geometry and full 4K
render scale in comparisons.

## Scene lifetime and atlas layers, December 29

Local follow-up to `7452f25c`. [Map code organization](../estudio.md#map-code-organization)
describes the boundaries checked by lint. Eight temporary lint probes
exercised six forbidden and two permitted imports. Those rules check
direct static imports. They do not trace dependencies through other files.

Startup failure, leaving while loading and closing a finished scene now
use the same lifetime. An abort settles the caller even if the worker it
waited for never replies. A renderer delivered after timeout is released
immediately. Each cleanup runs independently, so one broken layer cannot
skip device teardown. `visits.mjs --verify-exit` fails on reported cleanup
errors and worker script URLs left at home, in addition to the existing
checks. `npm run check:mapa` includes 14 regression tests across lifetime,
worker scripts and atlas selection.

Production Chrome for Testing with muted audio, storage writes disabled.
Reproduce with `node scripts/bench-map/visits.mjs --serve --port 3086 --visits 2 --verify-exit --params "&sombras=1&terreno=lotes&memoria=baja"`.
In `bench/results/cleanup-visits.json` both visits settled at Jerusalén,
year 30. Each had seven workers on the map. Both exits showed zero
workers, worker script URLs, devices, canvases, frame callbacks, timers,
page errors and debug hooks at home. Local GPU usage 1988 → 76 MB and
1917 → 69 MB. The Windows dedicated counter still rose. A default visit
(`cleanup-default.json`) also returned to zero for the tracked resources,
with Local GPU usage 1824 → 75 MB. These runs checked resource ownership
on a shared PC. Use quiet runs to compare speed.

A visit with `--hold-terrain --verify-exit` also passed
(`cleanup-abort.json`). In `cleanup-failure.json` a null adapter and
a throw while appending the story note near the end of setup both
displayed the intended messages. No worker, script URL, device, canvas
or frame callback remained on the error page.

`atlasLayers.ts` indexes the fixed atlas once. Compared to the two
original React effects in memory, markers and routes matched in 4,223
cases including all stories, 169 boundary dates and people. In Node 26
the median of seven runs of 1,000 combined marker and route calculations
cycling the dates with both layers enabled fell from 275.15 to 6.27 ms.
This measures only selection, excluding React and drawing. See also the
[settings and story recording](ui.md#shared-settings-controls-december-29).

## Map refactor, December 29

The local refactor builds on `7452f25c`. See the [module responsibilities](../estudio.md#map-code-organization).
The page, renderer, town coordinator and scene still provide their public
entry points. The work moved into dedicated modules with tests.
TypeScript now checks unused locals and parameters throughout the project.
All the unused declarations found were in the map. ESLint protects
the map's direct import boundaries, including the new model stages.
Sixteen positive and negative import probes passed.

- TypeScript, lint, production export and diff checks passed. The export
  had 4,281 files, largest 2,785,548 bytes. `npm run check:mapa` passed
  for 202 places, 15 journeys and 255 events, then 47 tests. Source
  resolution for Node lives in `scripts/map-imports.mjs`.
  `npm run check:casas` covered 117,791 grid houses in 30 E.C. with zero
  reported overlaps, 96 scenes and 6,657 checks aboard boats.
- All twelve copy buffers matched byte for byte in the placement comparison
  including cancellation and growth. The town comparison covered 84,044
  copies over 11 snapshots, with matching fingerprints. The worker comparison
  also matched six settled states with rapid year changes and late replies.
- The route layer keeps its geometry when all visible hops and styles
  match. With the actual atlas from year −30 through 70, a Node comparison
  of rebuilding every time against reuse gave identical named lines and
  coordinates. 957 → 206 draws constructed across all 101 years, median
  9.17 → 2.57 ms for the sequence across nine alternating runs. This
  counts building line objects on the CPU, not draw calls per frame.
- The two pages share renderer cleanup. The map passes its adapter to the
  renderer for the texture limit instead of requesting it again. See the
  [UI recording and viewer checks](ui.md#map-page-and-model-viewer-december-29).
- The year hitch test (`--memoria baja --display 1360x768@1 --verify-slots --secs 5`,
  `2026-12-29T2129-7452f25c+dirty-hitch-year.json`) placed 395,782 copies
  with zero wrong or stale GPU slots after 5.63 s. Largest frame 50 ms,
  picture gap 55 ms, longest scheduled step 10 ms. The earlier 5.24 s
  result was faster. Neither run establishes a change in generation speed.
- `refactor-final` compared with `wave40-final` using the repository's
  comparison script passed its tolerance. Both used full 3840 × 2160
  at 1898 MHz, uncapped, 12 s warm and 7 s measured. Clear Jerusalén
  GPU 12.20 → 12.48 ms and frame p95 29.0 → 30.1 ms. Storm GPU
  12.86 → 13.04 ms and frame p95 30.6 → 29.7 ms. One storm warm-up
  exceeded three seconds with one pipeline pending and rendering continued.
  These are single samples with different draw counts. The storm still
  misses 12.5 ms. No quality setting changed.

Final production exit checks with the shared renderer code passed.
`refactor-visits.json` covers two low-memory visits with shadows and
batched terrain. Both settled in 19 s, 60 fps and 18 ms p95. Local GPU
usage fell from 1992 to 76 MB and 1985 to 75 MB. Workers, worker script
URLs, devices, canvases, timers and animation callbacks were zero on
both exits. The separate Windows dedicated counter at home still rose
76 → 110 MB as committed memory went 106 → 108 MB. Keep tracking it
separately. `refactor-abort.json` covers leaving with terrain metadata
held. `refactor-failure.json` covers a missing adapter and an exception
when attaching the story note. The same tracked resources were absent.
All results and recordings are local in `bench/results/`.

## Speed and smoothness, December 30

Measured on the owner's PC (GTX 1080 Ti) while five other agents worked: the
processor was 28-96 % busy, so counts, named steps and bytes are given before
milliseconds, and longest frames of single runs prove little. Unminified
builds (`MAP_PROFILE=1`), 1470x745 at ratio 1.

- **Long frames as a story opens.** Two named parts are gone. A new year's
  towns were all measured in one step (`regroundSteps`, 24 ms here and up to
  52 before): `towns.measureSteps` does it a town at a time, and reads the
  same heights. The grade baked its colour table anew at each change of mood:
  each mood's table is kept and only mixed (`webgpu/colourGrade.ts`; 80 mixes
  give the same bytes, 2.6 to 0.9 ms). What is left in the longest frames is
  three's own drawing and the collector; no single part of ours is over 15 ms.
- **The stop five seconds after the first picture.** The effects that wait for
  their moment (glow, shafts, lens blur, motion blur) had their fourteen
  pipelines made in one frame, chosen for it, and it took 216 ms (220 with
  Chrome's shader cache warm). They are asked for asynchronously now, the
  passes left empty meanwhile, which nothing reads. `--first-minute`, one run
  of each build: no frame over 50 ms from the fifth second on, cold or warm.
  The effects run on until each has its pipelines, so one that failed is asked
  for again. A storm and entering Cine afterwards made none in a frame
  (`--hitch storm,cine`; the storm's longest frame 17 ms, Cine's 83 with 17
  over 50 on a processor 72-95 % busy: no better than before).
  The first five seconds are as before (seven frames over 100 ms, up to 423,
  mostly the driver's compiles behind «Preparando»).
- **A town could stand on old heights.** `offGround` showed 66 models of a
  town 73 m under the ground, at rest: finer tiles had come while it was being
  stood, and it was then noted as standing on them. It now notes the tiles it
  was read from and is read again if they changed (`townSites.ts`, a test in
  `towns.test.mjs`). The fault was older than the change above, which made it
  likelier. Six fresh tabs at Jerusalén, 30 E.C.: all 0, `slotsCheck` and
  `pollCheck` too.
- **The console.** «CopyExternalImageToTexture» came from two writings
  (Atenas' altar, the title on the stake) whose canvases were warmed before
  anything was painted on them. «Draw with an index count of 0» was the roads'
  mask drawn with no road in it.
- **The street's garbage.** 35 to 22 MB/s at 60 frames (`heap.mjs --calle`,
  three rounds each). The contact shadows made 10 of them for people out of
  range: the distance is tested first now.
- **Olives and vines.** Their lightest level has more and larger leaves and
  the middle one's tone (`scripts/models/fuller-leaves.mjs`), so it comes
  nearer (`LEAFY_LEVELS`). «La mujer samaritana»: 3.0 to 1.7 M triangles of
  models in the step, 3.6 to 2.6, 1.6 to 0.8 and 4.2 to 3.2 M in three free
  views. Seen from the same cameras at 9 and 15 h the two levels' tones are
  within 0-15 % (the low sun at 15 h the worst). This can be seen: from 300 to
  900 m the orchards read darker and the rows of vines fuller than before, and
  the pale trees among dark ones are gone. The far cards are still baked from
  the old, paler level; no band shows where they begin (Sicar, 9 and 15 h).
- **Stand-in textures.** `check:mapa` refuses one whose filter differs from
  the real texture's (`standIns.test.mjs`).

Measured and left alone:

- *A worker for the farmland's parcels.* Since December 29 the layout for
  Jerusalén and its four neighbours is some 29 ms in all, in slices of about
  1 ms, and at most 4-6 ms of any long frame.
- *A hill test for whole towns, fields and plant groups.* A frame at
  Jerusalén from 1 km has some 149 draws: 108 of models (already tested
  against the depth), 21 of ground and lines (the ground already tested
  against the hills) and 7 of towns. Its street 221, 164, 36 and 7; Galilea
  170, 127, 24 and 4; the valley of Siquem 274, 220, 31 and 10; Jericó from
  low 259, 195, 28 and 23. Hiding every town would save 4-23 draws.
- *Out-of-view work until idle.* In the first minute only the stop above is
  longer than 50 ms after the first five seconds; towns far off and the far
  ecology are in none.

Not measured: the owner's size (2560x1440 at 1.5) and paired frame times
against the build before; the machine was too busy for either.

## The night's build against the evening's, December 30

`main` at c9805175 (everything merged that night: denser towns, the shade
without shadow maps, the new stories) against the build of December 29,
20:09, in pairs, twice each, at 2560x1440@1.5 with frames uncapped and the
sharpness automatic. The PC was busy in most runs, so small differences say
nothing, and the scale of the picture differs between the two in most views.

| View | Mean ms, before | After less before, pair by pair | p95, median of the pairs |
|---|---|---|---|
| `jerusalen-1km` | 10.8 | -1.8, +0.4 | -5.6 |
| `jerusalen-calle` (temple's paving) | 9.6 | -2.4, -2.4 | -2.2 |
| `raba-calle` | 9.0 | +1.2, +0.4 (drawn sharper: 98 and 86 % against 73 and 77 %) | +1.4 |
| `jerusalen-1000-patios` | 11.5 | -0.3, -1.4 (the second at 77 % against 100 %) | -1.1 |
| `babilonia-539` | 9.7 | -0.2, +0.2 | -6.2 |
| `galilea` | 10.5 | +2.4, -1.3 | +0.3 |
| `historia` | 6.7 | 0, 0 | -0.8 |

GPU memory: 190 to 302 MB less in every pair; the cause was not looked for.

**The shadow maps' price now** (`--ablate sombras=1`, two runs, same size):
the story step 6.9 → 11.0 ms (p95 8.4 → 15.5) at full sharpness;
`jerusalen-1km` 10.1 → 10.9 and `raba-calle` 10.4 → 10.9 ms, but there the
automatic sharpness paid the rest (55-71 % against 74-75 %, 76-82 % against
99-100 %). Default still off: the owner decides.

**The houses' shade** was made whole in one frame at first (20 ms over
Jerusalén 30: frames of 33 to 37 ms each time the view moved on). In slices
of 3 ms a frame (`houseShade.ts` `BUDGET`) those frames take some 16 ms, 24
at worst in one pass of 420 frames.

`towns.offGround()`, `slotsCheck()` and `pollCheck()`: all nought on fresh
tabs of c9805175 at Jerusalén, Rabá, Belén and Hesbón at 30, and Rabá and
Hesbón at -1000.

**Changing the year**, the same evening build against the night's (with the
breach fix 1c081c3c), one pass each, twice:

| Change to | Towns placed after, before → after | Longest frame, before → after |
|---|---|---|
| Jerusalén 30 | 7.3, 7.2 → 7.6, 7.6 s | 57, 79 → 83, 109 ms |
| Jerusalén -1000 | 5.4, 5.5 → 5.5, 5.7 s | 207, 214 → 72, 71 ms |
| Babilonia -539 | 7.0, 7.1 → 7.0, 7.1 s | 58, 48 → 60, 57 ms |

So the towns of 30 come some 0.3 s later, with a longer worst frame (its
script was not looked for); the hitch of 0.2 s on going to -1000 is gone.

## Shadow maps on by default, December 30

The owner chose them (phones keep them off). Two things were put right first:

- The occlusion that comes with them left a weave of dots on smooth ground
  and jars: three's noise repeats every 5 x 5 texels and the blur covered
  about 4 x 4. It is now the exact mean of 5 x 5 (nine bilinear taps).
- In close shots the nearest map covered 50 m (8 cm a texel): it covers 24 m
  (4 cm), the next 100 m instead of 200, so shadows are sharper and start
  nearer the feet. The third still ends at 500 m.

`--ablate sombras=0`, 2560x1440@1.5, uncapped, sharpness automatic, two runs
each at fd4757ed (half of them marked noisy):

| View | Without | With | Sharpness without / with |
|---|---|---|---|
| `historia` | 6.7, 6.7 ms (p95 8.1) | 11.0, 11.0 (p95 15.7) | 100 / 100 % |
| `jerusalen-1km` | 11.0, 10.7 | 12.3, 10.8 | 79, 86 / 56, 69 % |
| `raba-calle` | 10.3, 10.0 | 10.2, 9.0 | 93, 100 / 75, 72 % |

Checked with them on, from the first approach, on fresh tabs: Jerusalén and
Rabá at 30, Babilonia at -539. Nothing off the ground, no wrong or stale copy.
