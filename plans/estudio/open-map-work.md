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

- A story step jumped to directly: the layout now comes from a worker (phone proxy ~10 s to ~1-2 s), but drawing all its blocks still takes ~5 s. R39. S. `campBlocks.ts`.

### Water

- The seabed's full-frame copy (`viewportSharedTexture`, 35 MB at 2×) costs ~0.2 ms of 8 (GTX 1080 Ti at 2×; not measured on an Apple GPU, where splitting the pass may cost more). It is also made where no water shows (Jerusalén), because the sea's box is in view: skip it there if a cheap, safe test is found. S. `webgpu/water.ts`.
- The profiler's GPU time leaves out everything drawn before that copy (it read 1.35 ms for a pass of 8.0): the copy ends the pass, and the second half writes over the first half's start time. See water.md, "The seabed's copy". S. `profiler.ts`.
- The fishing boat's sail is modelled furled, so it has nothing to fill. Found in wave 1 (2026-12-23). S. `travel.ts`.
- The shore's outline is stepped at Tiro and Capernaúm: it is the terrain's mesh, not the water. Off Tiro some trees stand in the sea and a brown strip crosses it (found 2026-12-22). M. `terrain.ts`, `countryside.ts`.
- Polish left by the review: dew does not read as dew in a still; far cards show no dew and people's cards no snow. Found in wave 1 (2026-12-23). S each.
- A pond by Capernaúm (near the «Herrería») stays bright blue under a storm while the lake goes grey. Main session, 2026-12-22. S. `lakes.ts`, `webgpu/water.ts`.

### Weather

- Snow: from far off its edge still breaks into small specks over the dark forests of Asia Menor (2026-12-22). S. `webgpu/weather.ts`.

### Post-processing and shadows

- Raymarched volumetric clouds in the storm cells (quarter resolution inside `weatherUniforms.wCell`, own switch). R46, post-processing. L. Not started in wave 2 (2026-12-22): no time left, and no way to hold it to the budget on a busy GPU. `webgpu/post.ts`, `webgpu/weather.ts`.
- The writing on the wall (babilonia-539, «Escrito en la pared») is hardly brighter than the lit wall behind it, so it does not glow: darken the wall or its lamps as the writing appears; a colour grade can't do it. Found in wave 2 (2026-12-22). S. `babylon.ts`.
- No story step uses the `grade` effect yet: pick steps with the owner. S. `journeys.json`.
- Shadows, the owner's call: each shadow map now draws only what falls in it (rendering-light, "Shadows: less to draw"). Left: measure `?sombras=1` against `?sombras=0` on the M5 and on a quiet PC (no clean timing exists; five agents shared the GPU), try `?sombraslejos=512` there, then decide the default. R43. S. none (measure, decide).
- With shadow maps on, what is drawn as a flat card casts nothing, and the contact shadow is off too: a watchman's booth ~100 m away stands on nothing (`p-booth.png` in bench/results/post-shadows/). Giving cards a light caster adds draws to the far maps: weigh it after the shadows' cost is measured. Found in wave 2 (2026-12-22). S. `webgpu/models.ts`.
- The walls' and great buildings' shadow pieces (`castPieces.ts`) are cut by count, 12,000 triangles each, not by place: at Jerusalén 30 E.C. the ten pieces near the view each reach 730-840 m, so the 80 m map can leave none out. Cut them by place along the wall. Their bounds are also fixed when made, while `regroundWall` moves a far town's wall: harmless today (a town near the camera is built again), wrong if that changes. Main session, 2026-12-22. S.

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
- A terrain tile that once answered 404 is cached as immutable by the browser, and the terrain worker retries it without limit. Check `public/_headers` and the worker. Found in wave 1 (2026-12-23) (UI agent). S. `public/_headers`, `terrainStream`/tile worker.

### Towns and buildings

- The steps between Jerusalén's temple courts (14 and 15) aren't drawn: courts and temple model all stand at one level. towns-and-buildings. M. `monuments.ts`, `townBuild.ts`.
- The two longest parts after the towns' swap, 40-107 ms each on the phone proxy: the name tags' index and `ecology.setRoads`. towns-and-buildings. S. `inspect.ts`, `ecology.ts`.
- A layout system that places pads and props along the painted streets (owner's idea). terrain-and-ground. L. `townBuild.ts`. Design note: towns-and-buildings, 2026-12-23.
- No street reaches Barclay's gate (the nearest is 40 m away); terraces can still cut into a close neighbour; one house stands at Esagila's entrance; Babilonia's palace has three courts of the real five; Jerusalén's temple platform seems to float from some views. Found in wave 1 (2026-12-23). S-M. `monuments.ts`, `townBuild.ts`, `streets.ts`.
- A town has one style for all ages (Bet-San and Rabá don't look Roman in Roman times). Found in wave 1 (2026-12-23) (content agent). M. `cities.ts`, `townSpec.mjs`.
- One 621 ms step at -1000 ("towns jerusalen 14", main-thread mode only), unexplained; a WebGPU error for `Line2NodeMaterial` on the phone proxy ("Color target has no corresponding fragment stage output"), not checked against before. Found in wave 1 (2026-12-23). S. probe first.
- (check first) Jerusalén 30 E.C., by the wall north of the middle: a tapped «Casa de Judea» glows through a wall tower, so a house may stand inside the tower. Main session, 2026-12-22. S. `townBuild.ts`.

### People and crowds

- Look-at (spine, neck, head), then grabbing (arm IK; rows in `ikOut`, not new buffers). people-and-crowds. M then L. `webgpu/models.ts`, `mixamo.ts`.
- Far cards carrying each person's own bag, bundle or staff (their clothes' colours are done; an alias's card shows its first look only). people-and-crowds. M. `impostors.ts`, `webgpu/kit.ts`, `scripts/bake-cards.mjs`.
- Staffs in the crowds: the piece is built (`?llevar=7`) but swings level behind a walker; it needs a walk with that arm held. people-and-crowds. S-M. `webgpu/kit.ts`, `mixamo.ts`.
- Looks to improve: an alias's far card per look (now the first only); the generic men's headcloth with its modern black cord (in the model); knots on bundles, sacks and beams held by a hand; a clearer Persian, Canaanite, Midianite and Egyptian priest; the elder's model 41 cm off its own middle. people-and-crowds. M. `webgpu/garments.ts`, `webgpu/kit.ts`, `impostors.ts`, `aliases.json`.
- The towns' `walkers` (flocks) still stepped on the CPU. PA #13. L. `towns.ts`, `webgpu/crowd.ts`.
- The crowd's models have no clip for falling face down (they are tilted); nobody was caught walking on Babilonia's bridge; the abrahan and soldier-israel models have small mesh holes. Found in wave 1 (2026-12-23). S.
- Events for Débora, Rut, Noemí, Booz and Ana: their people are ready (aliases) but no event names them, so only the workbench shows them. people-and-crowds. S each. `events.json`.

### Countryside and plants

- Hamlets (a few houses together, away from the towns). R29, countryside-and-plants (2026-12-22). M. `countryside.ts`.
- The Jordán's bank with its new reeds and poplars: measure on a quiet machine (low on the bank, best windows 8-23 ms before and 12-19 after on a busy one: undecided). countryside-and-plants (2026-12-22). S. `plantScatter.ts`.
- The cards of the date palm, the lime kiln, the potter's yard and the four new workplaces: bake them with `bake-cards.mjs` on the Mac (baked in the browser meanwhile). countryside-and-plants (2026-12-22). S.
- The far trees at the Jordán on a first arrival differ from what the main thread would plant (`fingerprint` `farSame: false`; true with `?plantas=principal`, one run each on 2026-12-22). S. `plantJobs.ts`, `vegetation.ts`.
- A few plants stood in the Nilo's water before the last limits; look again close to its edge and to the lake's. S. `plantScatter.ts`.
- The quarry reads as slabs laid on the slope, with wedge ends (the ground can't be cut). S. `buildings.ts`.
- Owner: is it right to show no smithy in Israel's hills from 1117 to 1078 a.E.C. (1 Samuel 13:19, 20)? `countryside.ts`.
- From the review: undergrowth and greener ground under Galilea's woods (the lime-green tops end in a hard edge), trees on snow read as pale specks, the small plants' disc round the view's centre, a spring and green ground at Elim. countryside-and-plants (2026-12-22). M. `webgpu/ground.ts`, `grass.ts`, `groundCover.ts`.
- `vegetation.fingerprint` says the near tiles differ from the worker's at Elim (before 2026-12-22 too). S. `plantJobs.ts`, `ecology.ts`.
- Salmon patches on the pasture near Nazaret, low view (the shadows agent saw the same near Belén). Main session, 2026-12-22. S. `farmland.ts`.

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
- The bench on Windows: its lock's stale-owner check uses `ps -x`, which fails there, so two benches can run at once (and it prints `ps: unknown option -- x`). Found in wave 1 (2026-12-23). S. `scripts/bench-map/guard.mjs`.
- Opening or stepping a story still draws frames of about 100-150 ms; the first card for a person takes ~89 ms. Found in wave 1 (2026-12-23) (UI agent). M.
- Distant camps turn into flat dark slabs; drawing all of a camp's blocks after a direct jump still takes ~5 s. Found in wave 1 (2026-12-23). S-M. `campBlocks.ts`.
- The building work held while shaders compile (frameWork.ts `hold`) leaves ground changes queued for 10-20 s on a busy GPU. The towns' lost reground is fixed (scene.ts `regroundSteps`, 2026-12-22); The other tasks in scene.ts that are cancelled and queued again (after towns, borders, cities, prefetch) were read the same day: each takes the newest whole state, so none loses a change. What is left: the wait itself, for work that draws. M.

### Stories

- Cine: React's part is done (one model list a frame); frames of 94-150 ms remain when a story opens, changes step or enters Cine, from the map's own drawing. ui (2026-12-23). M. `scene.ts`, `story.ts`.
- Shots for more steps: seven done 2026-12-23 and three more 2026-12-22 (stories.md); most lesser-known steps still have none. Tried and left out, because the place itself doesn't show the account yet: Betel by night and Getsemaní (too dark to see anyone), José in Egipto, the baptism (no river bank to stand on) Pablo's arrival in Roma and Lázaro (people alone in an empty field; no tomb). Nínive has too few houses for its walls (`towns.ts`). R35. M. `src/data/journeys.json` (`scene.shots`), `cinema.ts`.
- Writing in the world: `inscription.ts` carves any text on a surface (Belsasar's wall, the altar of Hechos 17:23). Left: other accounts that give the words. R45. S. `inscription.ts`.
- The Flood scene (needs B first). R "Still open from earlier rounds". L. new story module.
- Looks left by the review: the feast's guests are dark against the lit wall; the writing on the wall is pale on pale; in 'Calma una tormenta' the wake close astern is still flat patches (2026-12-22). S each. `babylon.ts`, `webgpu/water.ts`. And the map-test skill should say that one `seek` is enough now.

### UI

- Tags: a story person's tag covers the place name ("Pablo" over "Antioquía de Pisidia"); the potter's-yard and "Era" tags cover part of what they name; close up, «Egipto» (a region's point 500 m away) hides «Menfis»; «Samaria» can show twice at 33 E.C. (region and territory); the Decápolis label shows in one view at 33 E.C. and not in another; a territory card in the helper doesn't show its extent. Found in wave 1 (2026-12-23). S each. `inspect.ts`, `sceneLabels.ts`, `territories.ts`.
- The workbench's lighting is its own, not the map's sky. Found in wave 1 (2026-12-23). S. `viewer.ts`.
- `npm run serve` answers 404 after `out/` is rebuilt until it is restarted. Found in wave 1 (2026-12-23). S. note in AGENTS.md or fix.
- (check first) A card stayed open on «Casa de Judea» after the year changed to 539 a.E.C. and the view flew to Babilonia (seen by script, with `inspect.clear()` called; not tried by hand): a card should close when what it shows leaves the map. Main session, 2026-12-22. S. `BibleMap.tsx`, `inspect.ts`.
- Measure on a quiet machine: the people's new kinds read about +0.45 ms of CPU in `models` at Jerusalén street level (people agent, busy GPU, before its last two commits). S. bench.

## B: data and content (JW-library research)

What was done, and every fact the owner should review:
`plans/places-assessment.md`, "Applied".

- Owner: record the new narration lines of the map in one go (the dry run gives the count), after reading the new texts.
- Tier 3 places (assessment §2), minor: Punón, Peor, Timná, Queilá, Zif, Maón, Libná, Moréset, Cálah, Hamat, Tadmor, Zoan, Tebas, Migdol, Arimatea, Efraín, Nicópolis, the regions of Acts. Pitom has no known site; Tarsis is off the map.
- Stories with no year in any source (Débora, Gedeón, Sansón, Rut, Samuel at Mizpá, David and Urías, Jehosafat at Beracá, the statue of Dura) are only in the places' texts. Showing them as events needs a way to have an event with no year.
- Territories' gaps, no source for a line: Saúl's borders, Simeón's and Leví's shapes, Judea/Samaria/Idumea, the Decápolis (both already named on the map), Cilicia, Chipre, Creta, Egipto as provinces, satrapies, the Assyrian and Babylonian provinces. terrain-and-ground ("Territories by era").
- Babilonia's Hanging Gardens: named in the palace's card, not drawn (their site isn't sure).
- Stories to make, researched in `plans/research/stories/`: the Flood, Babel, Sodoma, the seventh plague's hail, Samuel's thunder, Jerusalén 607, Pablo's shipwreck. Jonás's plant and the east wind (Jon 4:8): not researched.
- The Exodus route against the TNM's appendix maps: its new stops use map B3's points; the older stops weren't compared again.
- The traced borders put Antioquía de Pisidia about 15 km inside Asia, and Derbe in Antíoco's kingdom (the study note on Hechos 13:14 says Galacia; our Galacia card lists both). Fix in `plans/research/borders.json`. Found in wave 1 (UI agent).
- Events without a year (Débora, Gedeón, Sansón, Rut...) can't be shown until the map allows an event with no year.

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
- Content the owner should look at from wave 2 (2026-12-22): no smithy in Israel's hills from 1117 to 1078 a.E.C. (1 Samuel 13:19; the span is Saúl's reign, a guess); the farmstead's look (a guess); a kiln at the potter's yard (Perspicacia, «Alfarero»); the calmed storm told at dusk, 17:30 (Marcos 4:35); the new burning bush scene (Éxodo 3:1-10); Jesús rising with the eleven looking on (Hechos 1:9-12); the nine new named characters' looks and the seventeen new kinds of people.
- Bake on the Mac: `bake-cards.mjs` for the date palm, lime kiln, potter's yard and the four new workplaces (the browser bakes them meanwhile).
- Shadows: measure `?sombras=1` against `?sombras=0` on the M5, try `&sombraslejos=512`, then decide the default.
- Frame cost of wave 2 as a whole: not measured on a quiet machine. The agents' figures were taken with four or five agents on one GPU.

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
  (the default). The per-cascade skip of casters is done (2026-12-22, on the
  GPU); far cascades at 512 are a switch to try (`?sombraslejos=512`).
  Open: a clean measurement on the M5, then the owner's call to turn them
  on for Macs and iPads.
- **Row 43, bakes, shadows and AO: still open for the same one reason.**
  Bake pipeline done and all models re-imported with it (882040c; 151
  models in `models.json` then and now; the bake outputs live on the Mac,
  so the 131-vs-151 count can't be checked here, nor whether the 50
  people re-rigged for Mixamo in e5018f8 kept their baked textures).
  Vertex AO now covers the city walls too (`cityWalls.ts`
  `prismOcclusionSteps`, row 2), so "Walls not yet" in "Bakes, shadows and
  AO" is out of date. People, trees, crops and terraces casting were looked at
  (2026-12-22). Open: the shadows' cost and default (as row 5).
- **Row 45, cleanup and performance: mostly done; its three "Still to
  do" items are open.** Leaks, the towns' worker, GPU labels, the plants'
  worker, GPU crowds and packages 1, 4, 5, 6 are done. Open: (1) the
  farmland's parcels still laid out on the main thread (`farmland.ts`
  `layOut`, 3 ms slices); (2) the towns' finishing step is spread over
  frames (`towns.ts` `finishSteps`) but not in the worker, and the swap's
  hand-over is ~170 ms on the phone proxy; (3) writing in the world: only
  Belsasar's writing exists (`babylon.ts`, its own CanvasTexture), no
  general inscriptions or signs. All three are in bucket A above.
