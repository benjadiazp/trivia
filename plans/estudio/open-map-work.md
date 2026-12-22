# Open map work: triage (2026-12-22)

Every map item still open in `plans/estudio.md` (the roadmap and the logs
now in `plans/estudio/`), `plans/performance-assessment.md` and
`plans/places-assessment.md`, one line each, with where it came from and a
bucket:

- **A**: code only; an agent can do it and check it in the browser
  (WebGPU Chrome on the Windows PC). Grouped by area, with a rough size
  (S: hours, M: a day, L: several days) and the files, so one agent can
  take one area.
- **B**: data or content: places, events, journeys, card texts. Needs
  JW-library research (bible-research skill).
- **C**: needs Meshy credits. The owner has none left: **waits for a new
  3D workflow**.
- **D**: needs the owner's own machines or eyes: quiet-machine benchmarks,
  the iPhone and iPads, content review, listening, a decision, or paid
  ElevenLabs credits (voice and sfx: always ask first).
- **E**: roadmap rows that said "in progress" though they may be done:
  checked against the code (see the end).

"(check first)" marks an item written before later work that may already
cover it: look at the code before starting. Sources: `R<n>` is roadmap row
n (`plans/estudio/roadmap-full.md`); a file name is the file under
`plans/estudio/` the section now lives in; `PA` is
`plans/performance-assessment.md`, `PL` is `plans/places-assessment.md`.
All paths in "files" are under `src/app/estudio/mapa/` unless written out.

Items found done since they were written are left out (for example the
trees in the Mar de Galilea, the sky cube in the water's reflection,
caustics, depth of field, plants on the painted roads, the camp laid out
in budgeted steps, the WebGL path's leftovers).

## A: code only

### Camp

- Elim's 70 palms and 12 springs (Éxodo 15:27) at its step. R39, stories/camp. S. `camp.ts`, `creation.ts`-style grove or vegetation hook.
- The tents struck as the march of Números 10 leaves Sinaí. R39. M. `camp.ts`, `tales.ts` (`march`).
- A story step jumped to directly waits ~2 s on the Mac, ~10-20 s on the phone proxy for its camp. R39. M. `camp.ts` (`camp.prepare`).
- The camp's crowd still stepped on the CPU, not on the GPU like the towns'. PA #13, Follow-ups 5. M. `camp.ts`, `webgpu/crowd.ts`.

### Water

- Spray in storms. R32, water ("Not done"). M. `webgpu/water.ts`, `vfx.ts`.
- Wakes: arms are flat ribbons over the waves (bright planks seen low from inside the wake); stronger alpha near the stern. R32, water. S. `wakes.ts`.
- The lakes' real beds (Galilea's bed ~1 m under its surface; storm troughs clamped there). water ("Not done"). M. `lakes.ts`, `webgpu/water.ts`, terrain.
- The water's reflection of the lightning flash. weather ("Not done"). S. `webgpu/water.ts`, `webgpu/weather.ts`.
- The seabed reads `viewportSharedTexture`, a full-frame copy (35 MB at 2×) each frame the shallows show. post-processing (package 5). M. `webgpu/water.ts`.
- The sea's FFT mipmaps (`generateMipmaps`) cost ~165 µs a draw; now every other frame by turns (check first). performance ("WebGPU per-draw CPU"). S. `webgpu/waterWaves.ts`.

### Weather

- Wadis running after rain. R50, weather. M. `webgpu/ground.ts`, `weather.ts`.
- Tree sway and sails in the wind. R50, weather. M. `webgpu/models.ts` (vertex stage), `weather.ts`.
- Snow on roofs from afar (the cards) and on Meshy roofs by more than the faces' normal. R50, weather. M. `impostors.ts`, `webgpu/models.ts`, `webgpu/weather.ts`.
- Dew only on the ground (not plants or roofs). weather. S. `webgpu/cover.ts`, `webgpu/materials.ts`.

### Post-processing and shadows

- Raymarched volumetric clouds in the storm cells (quarter resolution inside `weatherUniforms.wCell`, own switch). R46, post-processing. L. `webgpu/post.ts`, `webgpu/weather.ts`.
- Motion vectors for things that move on their own (walkers, waves): a previous-position node in each `positionNode` material. R46, post-processing. M. `webgpu/post.ts`, `webgpu/models.ts`, `webgpu/water.ts`.
- A story effect for a colour grade of its own. post-processing. S. `webgpu/post.ts`, `story.ts`.
- The stuck compile behind `post.warm`'s storm freeze (the 3 s `WARM_HOLD_MS` cap is only a guard). PA package 5, package 4. M. `webgpu/post.ts`.
- Three never retries a pipeline whose async creation failed (a Line2 route stays undrawn until reload). PA package 6. S. `webgpu/asyncPipelines.ts`, `webgpu/index.ts`.
- Shadows over the 3 ms budget: skip casters' draws per cascade on the CPU from the models' per-cell index; far cascades at 512. R43, rendering-light ("Bakes, shadows and AO"). M. `webgpu/shadows.ts`, `webgpu/models.ts`.
- Look at people, trees, crops and terraces casting shadows, and Gabaón's held sun through the story itself (never seen). rendering-light. S. none (look, then fix).
- A shot of a court (Jerusalén 1000 a.E.C.'s patios) with sky visibility on top of the baked AO; if too dark, see D (court bounce bake). rendering-light ("Light of the land"). S. `webgpu/gi.ts`.
- Ground cover (dark shrubs) shows through the feast hall's floor at Babilonia. post-processing ("Seen"). S. `babylon.ts`, `webgpu/cover.ts`.

### Terrain, ground and roads

- Relief changes rebuild every city block and route line synchronously during zooms and flights: relief as a block-material uniform, routes updated in place, skip the whole-map `setRelief` fan-out (the biggest p95 win). bug-reports-and-reviews, open finding 1. M. `scene.ts`, `cities.ts`, `webgpu/blocks.ts`.
- Floor the fine tiles' level at step 2 under the ultra mask (up to ~530k wasted triangles; also claws back GPU memory). open finding 2, performance ("week's fixes"). M. `scene.ts` (`updateTileLod`), `terrainBatch.ts`.
- `fineGround` copies every tile's heights eagerly (~15-25 MB): copy on write when a pad first touches it. open finding 5. M. `scene.ts`, `pads.ts`.
- `tileCache.readTile` writes to IndexedDB on every cached load: read readonly, stamp the LRU fire-and-forget. open finding 7. S. `tileCache.ts`.
- The cached-tile path builds the 5-level mesh on the main thread: move it to the paint worker. open finding 8. M. `terrainPaint.worker.ts`, `scene.ts`.
- A 2.4 s frame in terrainPaint about 2.5 s after opening (behind «Cargando»). PA package 6. M. `terrainPaint.ts`, `terrain.ts`.
- `buildTerrain`'s geometry arrays in a worker (painting moved; the build not) (check first). PA #10. M. `terrain.ts`.
- Terrain samplers return `NaN` for "outside" instead of `null` (2-4 MB/s of garbage) (check first). PA #4. S. `terrain.ts`.
- «lotes» terrain batches: grow the texture arrays in place, 16-bit indices per level, grow in small steps (`mapas` is the default; `lotes` opt-in). R30, PA #12b. M. `terrainBatch.ts`.
- #17: test a quarter of the hill chunks each frame instead of all every 200 ms. PA #17. S. `scene.ts`, `terrainBatch.ts`.
- Ground detail: soften the patch edge; more grass and flowers on dry land. R25. S. `groundDetail.ts`, `groundCover.ts`, `webgpu/cover.ts`.
- Ruts run perfectly parallel: a little wander. terrain-and-ground ("Roads and streets as materials"). S. `webgpu/ground.ts`.
- A plaza by the market painted like the streets; the bend into a gate eased (check first: roadRoute now goes round the walls). terrain-and-ground ("towns' ground presentation"). S. `roads.ts`, `roadRoute.ts`, `towns.ts`.
- Nínive from far off still shows the photo's modern grey (the close-up fix fades). terrain-and-ground ("Nínive's noisy ground"). S. `webgpu/ground.ts`.
- Town ground discs are flat tints that ignore the local ecology (grey at Nínive, bright green at Capernaúm). open finding 9. S. `towns.ts`, `webgpu/ground.ts`.
- The Pharos stands in the sea: the terrain has no Pharos island. R21. M. `scripts/build-terrain.mjs` (rerun by hand), `pads.ts`.

### Towns and buildings

- Compounds round shared courtyards. R41, towns-and-buildings. M. `townPlan.ts`, `townBuild.ts`.
- Fewer houses for the capitals far from the camera; #21 far towns past ~3 km as cards or one merged low mesh. towns-and-buildings, PA #21. M. `towns.ts`, `impostors.ts`.
- The temple mount gates' ground heights (`G`) are still those measured 12 m out from the old box walls (the walls moved 2-22 m). R2. S. `plans/research/jerusalem/build.mjs`, `monuments.ts`.
- The white wedge west of the temple platform at 3 km (west gates, Wilson's bridge, Robinson's stair merge into one pale mass) (then D: the owner judges). PA package 1 follow-ups. S. `monuments.ts`.
- Houses on footing slabs read as pedestals from the street; Jerusalén's temple court and Babilonia's blocks bare next to their walls. open finding 9. M. `townBuild.ts`, `buildings.ts`, `monuments.ts`.
- `monument()`'s geometry step takes over 100 ms on frameWork. PA package 0. S. `monuments.ts`, `towns.ts`.
- Babilonia's wall AO is one 300 ms step on the main-thread fallback. PA package 3. S. `cityWalls.ts`.
- Wall geometry of towns no longer standing stays on the GPU on the normal tier: dispose in `drawWalls`. open finding 6. S. `towns.ts`, `cityWalls.ts`.
- `towns.hearths()` scans a town's whole model list per frame at street level. open finding 4. S. `towns.ts`.
- The towns' finishing step (blocks, monuments meshes) spread or moved off the main thread; the towns' swap still ~170 ms on the phone proxy. R45, PA package 6. M. `towns.ts`, `scene.ts` (`onModels`), `farmland.ts`.
- Babilonia: the town's walkers cross the bridge's street at ground level, under the deck. stories ("The fall of Babilonia"). S. `babylon.ts`, `crowd.ts`.
- A layout system that places pads and props along the painted streets (owner's idea). terrain-and-ground. L. `townBuild.ts`.

### People and crowds

- Feet on hills for the Meshy-rigged people too (each model's rest joints and leg bones). people-and-crowds. M. `webgpu/models.ts`, `animation.ts`.
- Look-at (spine, neck, head), then grabbing (arm IK; rows in `ikOut`, not new buffers). people-and-crowds. M then L. `webgpu/models.ts`, `mixamo.ts`.
- Far cards tinted by each person's clothes (per-part masks in the bake), and carrying their kit. people-and-crowds, PA package 6. M-L. `impostors.ts`, `webgpu/dress.ts`, `webgpu/kit.ts`, `scripts/bake-cards.mjs`.
- The bundle's cloth per person (now five colours per kind); staffs and builds (stouter, thinner). people-and-crowds. S, M. `webgpu/kit.ts`, `webgpu/dress.ts`, `townBuild.ts`.
- GPU crowds have no automatic fallback to CPU stepping if a town's hand-over fails. PA Follow-ups 5. S. `webgpu/crowd.ts`, `crowd.ts`.
- The towns' `walkers` (flocks) still stepped on the CPU. PA #13. L. `towns.ts`, `webgpu/crowd.ts`.
- A company's symbolic size freezes when its step ends (outsized figures zooming in after it). bug-reports-and-reviews. S. `story.ts`.
- The tales' people can't kneel or fall on their faces: use the Mixamo `kneel`/`bow` clips where the character is in the Mixamo family. weather ("Stories told with the weather"). S. `tales.ts`.

### Countryside and plants

- Smiths, tanners, quarries, farmsteads and hamlets. R29, countryside-and-plants. M each. `countryside.ts`, `buildings.ts`.
- Kiln smoke. R29. S. `countryside.ts`, `vfx.ts`.
- The props are plain copies (a new ground reaches them only with a new set); the kiln's spot found once per layout. countryside-and-plants. S. `countryside.ts`.
- The farmland's parcels laid out in a worker (a few ms a frame near the camera; its mask raster seen at 20-35 ms in a frame). R45, rendering-webgpu ("WebGPU only"). M. `farmland.ts`, `plants.worker.ts`.
- Fields depend on which tiles were loaded when a town was laid out; the woods round Nazaret thin. countryside-and-plants ("Known"). M. `farmland.ts`, `ecology.ts`.
- Forests from afar: a bigger far budget (6,000 copies; the Lebanon's cedars reach it). R7. S. `vegetation.ts`, `memory.ts`.

### Occlusion and performance

- Row 6's hill test extended to whole towns, fields and plant groups (fewer render objects). R6, PA #15. M. `scene.ts`, `webgpu/models.ts`.
- `pushModels` replaces the whole ~100k copy list when one traveller or tree crosses its range: one end-of-frame push, then an incremental path. open finding 3, PA Follow-ups. M. `scene.ts`, `webgpu/models.ts`.
- Past 262,144 copies the passes still compile in a frame: build them off the frame and swap. PA package 6. M. `webgpu/models.ts`.
- #12c: skip `render()` calls with nothing to draw. PA #12. S. `scene.ts`, `webgpu/post.ts`.
- #22: GPU-driven indirect draws for town blocks (measure their draw share first). PA #22. L. `towns.ts`, `webgpu/blocks.ts`.
- The Jericó march shot draws 9.7 M triangles. open finding 9. M. `story.ts`, `webgpu/models.ts` (LOD).
- Package 0 step 8: defer out-of-view work until idle (towns past 15 km, far ecology tiles, the creation chunk's prefetch). PA package 0. M. `scene.ts`, `towns.ts`, `ecology.ts`.
- The street's JS heap grows 3-14 MB/s (target 0.5): find the source with an allocation profile. PA package 4. M. probe first.
- Memory for phones: list the 439 MB of textures from three's `Textures` data, then the crowds (39 MB a town), `surfaceAt` grids, terrain geometries. performance ("The heap leak"). M. `memory.ts`.
- Name the `render` self time and the unnamed `setTimeout` callbacks with `MAP_PROFILE=1`; confirm the batched ground's zero normal ended three's `normal not found` warning. PA. S. `scripts/bench-map/`.
- Measure the journey lines' saved memory (~47 MB at 2×, read from three's code only). PA package 4. S. none.

### Stories

- Compile a story's models and effects ahead (title-card warm; package 6's async pipelines may cover it: verify with `--hitch story` and `cine`). PA #5. M. `story.ts`, `scene.ts`.
- Cine's React work (`performWorkUntilDeadline` up to 400 ms; the Cine hitch 333 ms Mac, 1.3 s phone proxy). PA package 0, 4. M. `BibleMap.tsx`, `StoryPlayer.tsx`.
- Shots for more steps. R35. M. `src/data/journeys.json` (`scene.shots`), `cinema.ts`.
- The journeys' red arcs and the names stay up inside filmed story shots (all stories). weather ("Left"), open finding 9. S. `scene.ts`, `cinema.ts`.
- The plain white smoke pillar near Guilgal reads as a placeholder. open finding 9. S. `story.ts`, `vfx.ts`.
- `ctx.cue` cues are not restored when seeking. stories ("Music"). S. `score.ts`.
- Creation: a lava flow on the ground; check the new particles (`ash`, `lava`, `cinder`) on WebGPU. R38, stories. M. `creation.ts`, `webgpu/vfx.ts`.
- Writing in the world (the wall at Babilonia, inscriptions, signs) as canvas textures on surfaces. R45. M. `babylon.ts`, `labels.ts`.
- The Flood scene (needs B first). R "Still open from earlier rounds". L. new story module.

### UI

- A rim glow in TSL on the picked model; tags for the countryside's workplaces. R36. S. `inspect.ts`, `webgpu/materials.ts`, `countryside.ts`.
- The territories' id-texture trick for picking in «¿Qué es esto?»; territories on in the stories where they help. R47. M. `territories.ts`, `inspect.ts`.
- Real durations per story once the scenes report them. R51. S. `stories.ts`, `StoriesPanel.tsx`.
- `content-visibility: auto` on closed panels and the Historias list. PA #29. S. `map.module.css`.
- The model workbench (`/estudio/mapa/modelos`, `viewer.ts`) still on WebGL. rendering-webgpu ("WebGPU only"). M. `viewer.ts`, `viewerAnimation.ts`.
- Offline save tested end to end (save, go offline, reload on the port-3001 build). PA package 4. S. `public/sw.js`, `src/app/offlineFiles.ts`.

## B: data and content (JW-library research)

From `plans/places-assessment.md` (nothing applied yet but Siló's text; 79 places):
- Fix the order of `pablo-3` per Hechos 20:1-21:17 (the assessment says first). PL §3.
- Coordinates: Betania del otro lado del Jordán (~32.52, 35.58), Listra (37.602, 32.338). PL §1.
- Texts: Belén (Raquel died on the road to Efrat), Egipto ("virrey", not "primer ministro"), Edén ("probablemente"), Guilgal ("en la frontera este de Jericó"). PL §1.
- `from` years that are first mentions (Capernaúm, Nazaret, Caná, Betania, Listra, Derbe, Guerar, Ramesés, Jezreel, Jope); `whenSource` fixes (Sodoma, Siracusa, Tarso, Antioquía de Pisidia). PL §1.
- Thin abouts (8 places) and about/ref additions (15 places); 40 places with one ref. PL §1.
- Missing places, tier 1: ~30 Old Testament (Samaria, Hazor, Meguidó, Dan, Lakís...), 12 Gospels (Betsaida, Corazín, Naín, Sicar...), ~25 Acts (Cencreas, Samotracia, the seven congregations...). PL §2.
- Tier 2 (~37) and tier 3 places; recheck the TNM spelling of Guerizim and Bet-San/Bet-Seán first. PL §2.
- Journey gaps: pablo-1, pablo-2, pablo-roma, jesus, exodo, abrahan, jacob, jose, gabaon (the night march from Guilgal), elias (Kerit, Sarepta, Cisón), jonas (Tarsis). PL §3.
- Each new place then needs a row in `townSpec.mjs` `HA` and a rerun of `scripts/build-towns.mjs` (A, S each); the six unsized cities (Gabaón, Siló, Azecá, Maquedá, Jezreel, Jope) now. PL §1.

From the plan:
- Territories' gaps (not invented): Saúl's borders, Simeón's and Leví's shapes, Judea/Samaria/Idumea line, Cilicia, Chipre, Creta, Egipto as provinces, satrapies, the Assyrian and Babylonian provinces, the Decápolis. terrain-and-ground ("Territories by era").
- Info cards for Babilonia's new buildings; the Hanging Gardens; the event «Decreto de Ciro» standing beside the journey's last step. stories ("The fall of Babilonia").
- Story research: the Flood; the seventh plague's hail (Éx 9:23-26), Samuel's thunder (1 Sa 12:17, 18), the east wind on Jonás's plant (Jon 4:8); other stories of round 5 (Sodoma, Babel, the destruction of Jerusalén, Pablo's shipwreck). weather, early-rounds.
- More events per era (judges, kings, prophets, exile); the Exodus route against the TNM appendix maps. early-rounds ("Map: plan").

## C: Meshy credits (waits for a new 3D workflow)

- People: 15 kinds pictured (Babylonian, Assyrian, Persian, Canaanite, Philistine, Midianite, Egyptian priest and noble, girl, carpenter, potter, porter, beggar, Levite singer, sailor, Greek woman, tax collector) and 7 animals; not pictured: Débora, Rut, Noemí, Booz, Ana, Eliseo, Taré, Benjamín, Judá. R16.
- Rigs and clips: dinosaurs (quadruped rig), the other 4 soldiers (~24 credits), the countryside's work clips (~3 a kind), animal rigs (oxen and flocks glide), Persian fall clips; soldier-philistine and silas static. R23, R29, stories.
- An unarmed royal model for Gabaón's kings; Belsasar and Daniel; a chariot for Acab (now the Egyptian one). stories, weather.
- Trees: oak, terebinth, juniper, poplar, reed (stand-ins now). R42.
- Houses: Canaanite, Egyptian, Mesopotamian, Greek and Roman Meshy houses "under way" (R8); house-mes-m1 remade (its roof slab; out of the towns, `FLAWED`), or cut in Blender (D); more kinds where one model repeats (house-jud-m2's stairs). R8, terrain-and-ground, towns-and-buildings.
- Creation: animated dinosaurs, more creatures (fish, a small herd dinosaur). R38.
- Great buildings for new major cities (Samaria, Meguidó, Hazor, Susa) once those places exist. PL §1.

## D: the owner's machines, eyes or credits

- Quiet-machine benchmarks: the full bench matrix (`scripts/bench-map/perf/matrix.sh`), package 0's acceptance, package 1's uncapped `--compare`, package 5's ablations with `--runs 3`, row 48's ablation, each post effect alone, the stalks' layer (R42), feet on hills on the Mac; re-save `bench/baseline-uncapped.json` and `baseline-baja.json`. PA, post-processing, rendering-light, people-and-crowds.
- Real iPhone and iPad runs: workers, GPU crowds, era-switch frames, the first zoom's stall; the M4 iPad Air zoom and era freezes, the iPhone "keeps frozen" after package 6; the low memory budget on a real iPhone; an adapter that never answers on a busy iPad. PA, performance, rendering-webgpu.
- Whether the M4 iPads stay on the low memory budget (`?memoria=normal` gives the full one). performance.
- Judge by eye: «Reescalado» automático at street level, the KTX2 ETC1S textures and the cards, the idle frames at 30 Hz, the white wedge west of the temple, whether far-zoom grey sky under cloud should fade. PA, bug-reports-and-reviews.
- Content review: the Inspector's 51 buildings, 15 gates, 80 kinds (R36); the 54 territory cards, years (Babilonia from 632, B9 dates 607) and colours; places-assessment decisions (Monte Nebo, Monte Sinaí, Puteoli, Hai's `until`, Corinto's gap, the `certain` rule, ~-150 estimates, the work order). R47, PL.
- Listen: the music cues (triumph's cut near 9.5 s, lament's gaps); `creation` and `stillness` beds in their stories. R37.
- Paid audio (ask first): narration for Creation and Babilonia (`npm run voice -- --game mapa`), sounds of Babilonia's feast, wading and gate. R38, R44.
- Decisions: the `sit` pose for boat passengers; modern borders for Hoy (needs a data source such as Natural Earth); a Cycles "sky + bounce" bake for the temple's and palaces' courts if they look too dark (Blender on the Mac's work folder); house-mes-m1 cut in Blender. bug-reports-and-reviews, roadmap, rendering-light, terrain-and-ground.

## E: rows marked "in progress", checked against the code

Checked on 2026-12-22 against `src/app/estudio/mapa` and `git log`.

- **Row 5, shadows: mostly done, rightly still open.** Cascaded sun and
  moon shadows are in `webgpu/shadows.ts` (CSMShadowNode, 3 cascades, far
  cascades cached, 1024 on the low tier) and GTAO in `webgpu/post.ts`
  (`webgpu/ao.ts` no longer exists). But `graphics.ts` `BASE_DEFAULTS` has
  `shadows: 0` and `LOW_TIER_DEFAULTS` leaves it: **off by default on every
  device**, since they cost +3.5-4.9 ms (package 5), over the 3 ms budget.
  The row's "contact shadows on WebGL" is out of date: the WebGL path is
  gone; `contactShadows.ts` is what WebGPU draws while shadow maps are off
  (the default). Open: the per-cascade CPU skip of casters' draws and far
  cascades at 512 (bucket A, "Post-processing and shadows"), then the
  owner's call to turn them on for Macs and iPads.
- **Row 43, bakes, shadows and AO: still open for the same one reason.**
  Bake pipeline done and all models re-imported with it (882040c; 151
  models in `models.json` then and now; the bake outputs live on the Mac,
  so the 131-vs-151 count can't be checked here, nor whether the 50
  people re-rigged for Mixamo in e5018f8 kept their baked textures).
  Vertex AO now covers the city walls too (`cityWalls.ts`
  `prismOcclusionSteps`, row 2), so "Walls not yet" in "Bakes, shadows and
  AO" is out of date. Open: the shadows' cost and default (as row 5), and
  looking at people, trees, crops and terraces casting.
- **Row 45, cleanup and performance: mostly done; its three "Still to
  do" items are open.** Leaks, the towns' worker, GPU labels, the plants'
  worker, GPU crowds and packages 1, 4, 5, 6 are done. Open: (1) the
  farmland's parcels still laid out on the main thread (`farmland.ts`
  `layOut`, 3 ms slices); (2) the towns' finishing step is spread over
  frames (`towns.ts` `finishSteps`) but not in the worker, and the swap's
  hand-over is ~170 ms on the phone proxy; (3) writing in the world: only
  Belsasar's writing exists (`babylon.ts`, its own CanvasTexture), no
  general inscriptions or signs. All three are in bucket A above.
