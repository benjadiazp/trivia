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
- Polish left by the review: dew does not read as dew in a still; far cards show no dew and people's cards no snow. Found in wave 1 (2026-12-23). S each.

### Weather

- (Nothing open.)

### Post-processing and shadows

- Raymarched volumetric clouds in the storm cells (quarter resolution inside `weatherUniforms.wCell`, own switch). R46, post-processing. L. Not started in wave 2 (2026-12-22): no time left, and no way to hold it to the budget on a busy GPU. `webgpu/post.ts`, `webgpu/weather.ts`.
- Shadows, the owner's call: each shadow map now draws only what falls in it (rendering-light, "Shadows: less to draw"). Left: measure `?sombras=1` against `?sombras=0` on the M5 and on a quiet PC (no clean timing exists; five agents shared the GPU), try `?sombraslejos=512` there, then decide the default. R43. S. none (measure, decide). Measured on the quiet PC, 2026-12-23 (GTX 1080 Ti, 1470×745, medians of 3 uncapped runs, `--ablate sombras=1`): 1 km 5.5 -> 6.8 ms (p95 6.0 -> 7.7), street 5.7 -> 6.4 (p95 6.2 -> 7.7), storm 5.2 -> 5.7; 50-130 MB more GPU memory. Still to do: the same on the M5, and `?sombraslejos=512`.
- With shadow maps on, what is drawn as a flat card casts nothing, and the contact shadow is off too: a watchman's booth ~100 m away stands on nothing (`p-booth.png` in bench/results/post-shadows/). Giving cards a light caster adds draws to the far maps: weigh it after the shadows' cost is measured. Found in wave 2 (2026-12-22). S. `webgpu/models.ts`.
- The walls' and great buildings' shadow pieces (`castPieces.ts`) are cut by count, 12,000 triangles each, not by place: at Jerusalén 30 E.C. the ten pieces near the view each reach 730-840 m, so the 80 m map can leave none out. Cut them by place along the wall. Their bounds are also fixed when made, while `regroundWall` moves a far town's wall: harmless today (a town near the camera is built again), wrong if that changes. Main session, 2026-12-22. S.

### Terrain, ground and roads

- The opening's long task (`createMapScene`) is cut in parts; the scene's own part is left (~0.3 s on the PC): the grass and ground cover (~55 ms), `depthAt` (~100 ms, in tasks of its own now). Babilonia's story hall is no longer made at opening (wave 5: when its year comes or its journey opens). A pause after the scene is made is not safe: its closures refer forward. performance (2026-12-23). M. `scene.ts`, `story.ts`, `babylon.ts`.
- Real-size towns stay at the old relief's height while zooming, up to ~380 m (as before), until the relief rests: relief as a uniform of their materials too. M. `towns.ts`, `webgpu/models.ts`, `webgpu/blocks.ts`.
- «lotes» terrain batches: grow the texture arrays in place, 16-bit indices per level, grow in small steps (`mapas` is the default; `lotes` opt-in). R30, PA #12b. M. `terrainBatch.ts`.
- The Pharos stands on a wide sand cape: the terrain has no Pharos island, and Alejandría lies outside the fine, ultra and detail maps, so a pad can't make one; the sea would have to be cut into the wide map. R21. M. `scripts/build-terrain.mjs` (rerun by hand).
- The Black Sea's coast has a ruler-straight green seam with a corner, seen from ~300 km: it is the edge of an empire's traced shape (Roma's there is some 30 points that cut across the coast), and beyond it the land lacks the empire's tint. Not the terrain. Filling the strips up to the sea by code was tried and left out: it reached up to 90 km and added coast the source doesn't show (the Adriatic for Grecia). Trace that coast finer, the owner's call. 2026-12-23. S-M. `scripts/territories/`, `territories.json`.
- The rivers are still wider than life: the Jordán 484 m (it was 968), the Nilo about 850 m (about its real width). The fine tiles draw it at 484, but the detailed map beyond them can't draw one under 545 m, so the narrower the Jordán, the more its bank jumps where the fine tiles end. To go on: draw the bank from the river's line instead of from the kinds. The baptism's place (`stages.ts`) moves with it. 2026-12-23. M. `terrain.ts` (`RIVER_METRES`).
- At some openings the console shows "Async render pipeline creation failed (MeshStandardNodeMaterial_136): Binding doesn't exist". Openings with it, 2026-12-22: main 1 of 11, the terrain branch 7 of 15, the same branch without its new looks 1 of 6. So the looks are not needed for it; whether the branch makes it more frequent is open. Nothing was seen missing; which material it is was not found. S-M. `webgpu/index.ts`, `webgpu/asyncPipelines.ts`. The bench agent saw a second wording the same day, in the storm and at 1 km: "Binding type in the shader doesn't match the layout" (`MeshStandardNodeMaterial`). The main session saw neither in 4 openings of clear-weather Jerusalén.

### Towns and buildings

- A layout system that places pads and props along the painted streets (owner's idea). terrain-and-ground. L. `townBuild.ts`. Design note: towns-and-buildings, 2026-12-23.
- The towns grown by themselves still have houses in houses: 3,283 of 14,251 at 30 E.C., 17,443 of 74,992 at -539 (Babilonia 4,092 of 16,372), by over 10 cm. `npm run check:casas -- --all`. Found 2026-12-23. M. `townPlan.ts` `packHousesSteps`.
- After a year change on the phone proxy the farmland's step ("after towns") is still 18-51 ms. 2026-12-23. S. `farmland.ts` `setTowns`, `scene.ts` `afterTownsSteps`.
- No model is a Greek soldier: Greek towns before Rome have an unarmed watchman (`greek-man`) at the gates. A model needs Meshy credits. 2026-12-23. S. `townPlan.ts` `guardOf`.
- From a fresh reviewer, 2026-12-23: Jerusalén's houses read as separate specks with bare earth between, and Roma and Éfeso as even carpets with no landmark in the view; the Greek houses' walls show torn black holes near by (the model). The three-storey blocks look too Roman for Derbe and for Atenas at -300 (its opinion, not researched). M-L.
- Jerusalén's temple platform: its walls now darken toward the ground (2026-12-23), better from the south-east; from the north-east its foot is still a clean line over the shaded slope, and a fresh reviewer still read it as floating. What is left is contact: rock, rubble or a stepped foot along the wall, and block courses that show at 900 m. S-M. `monuments.ts`, `webgpu/materials.ts`.
- The great buildings once missing while the temple's model was drawn (seen once, before 19f203f): not seen again on 2026-12-23 in 18 openings at Jerusalén 30 E.C. (6 alone, 6 with a second map open, 6 during a build; other agents on the PC throughout). 16 were seen drawn as they came, one only in its last picture, and one could not be read (the picture was taken on a blank screen). Nothing in the page's console; the browser's own log, read in 3 more openings, had no pipeline error. Cause unproven. What is normal: on a busy PC the year's towns come 16-19 s after arriving (20-29 s during a build), and in 6 timed openings the buildings' mesh was in the scene 3-6 s before the temple's model was drawn. Look again only if it is seen. `towns.ts`, `webgpu/asyncPipelines.ts`.
- Babilonia's palace has three courts; the real five are from the excavations, no JW publication read gives a number: the owner decides. 2026-12-23. S. `monuments.ts`.
- Towns without a researched plan have houses only: Nínive no palace, temple or citadel; Bet-san, Rabá, Damasco and Samaria no temple, theatre or forum (Perspicacia «Decápolis» names theatres, temples and baths). Seen by a fresh reviewer, 2026-12-23. L. Research first; `towns.json` sites.
- Styles left open for want of a source: Gaza after Gabinio's rebuilding (Perspicacia: probably on another site), Tolemaida and Hamat as Greek cities. A town's changes go in `townSpec.mjs` `RESTYLED`. 2026-12-23. S.
- Not seen again on 2026-12-23: the 621 ms step at -1000 without the worker (three openings of main, two visits each: 105 ms at most, "towns jerusalen 2", which could be cut), and the `Line2NodeMaterial` error on the phone proxy (with and without `?memoria=baja`, four journeys each, read from the browser's log; a hook on `console.error` alone can miss it). S. Only if seen again.
- Now and then, right after flying to Jerusalén at 30 E.C., 74 of its ~4,280 Judean houses are not at the ground's height for a while, then are (seen once by the interface agent and once by the main session in about ten openings after the towns merge of wave 5, 27e5a5c; never in the many openings of wave 4; not brought back by a year change or by zooming in and out). Which houses and how far off was not read: the next one to see it should list them (`models.copiesOf` against `groundAt`) before it heals. A guess, not checked: the fine tile under them had not arrived yet (on the build before wave 5, `groundAt` in Jerusalén read the coarse ground 18 s after flying there and the fine ground a minute later, 7 m apart at one spot). 2026-12-23. Probe first. `towns.ts`, `scene.ts` `regroundSteps`.
- On Jerusalén's steepest ground (north of the temple, by the Antonia; around world 0.3105, 2.4347, where the ground falls 26 m in 80 m as drawn) the houses stand on stepped stone bases as tall as the houses, each alone: from above the quarter reads as towers on pyramids. The bases are right for the ground under each house (`townBuild.ts` `footing`); what is missing is a limit, or terraces shared by a row, or a house sunk further into the uphill side (`BURY`). The same on the build before wave 5 (3b495fd), so not from that wave. Seen 2026-12-23 by the performance agent and the main session. M. `townBuild.ts`, `townStanding.ts`.

### People and crowds

- Look-at (spine, neck, head), then grabbing (arm IK; rows in `ikOut`, not new buffers). people-and-crowds. M then L. `webgpu/models.ts`, `mixamo.ts`.
- Far cards carrying each person's own bag, bundle or staff (their clothes' colours are done; an alias's card shows its first look only). people-and-crowds. M. `impostors.ts`, `webgpu/kit.ts`, `scripts/bake-cards.mjs`.
- Staffs in the crowds: the piece is built (`?llevar=7`) but swings level behind a walker; it needs a walk with that arm held. people-and-crowds. S-M. `webgpu/kit.ts`, `mixamo.ts`.
- Looks to improve: an alias's far card per look (now the first only); the generic men's headcloth with its modern black cord (in the model); knots on bundles, sacks and beams held by a hand; a clearer Persian, Canaanite, Midianite and Egyptian priest; the elder's model 41 cm off its own middle. people-and-crowds. M. `webgpu/garments.ts`, `webgpu/kit.ts`, `impostors.ts`, `aliases.json`.
- The towns' `walkers` (flocks) still stepped on the CPU. PA #13. L. `towns.ts`, `webgpu/crowd.ts`.
- The crowd's models have no clip for falling face down (they are tilted); nobody was caught walking on Babilonia's bridge; the abrahan and soldier-israel models have small mesh holes. Found in wave 1 (2026-12-23). S.
- An event for Ana: her people are ready (aliases) but no event names her, so only the workbench shows her. Only 1 Samuel's opening (c. 1180) dates her; an event with a `span` would do. people-and-crowds. S. `events.json`.

### Countryside and plants

- Hamlets have no fields or paths of their own, and their houses are hard to see from beyond ~1.5 km. Found 2026-12-23. M. `hamlets.ts`, `farmland.ts`.
- The Jordán's bank with its new reeds and poplars: measure on a quiet machine (low on the bank, best windows 8-23 ms before and 12-19 after on a busy one: undecided). countryside-and-plants (2026-12-22). S. `plantScatter.ts`.
- The cards of the date palm, the lime kiln, the potter's yard and the four new workplaces: bake them with `bake-cards.mjs` on the Mac (baked in the browser meanwhile). countryside-and-plants (2026-12-22). S.
- The far trees at the Jordán on a first arrival differ from what the main thread would plant (`fingerprint` `farSame: false`; true with `?plantas=principal`, one run each on 2026-12-22). S. `plantJobs.ts`, `vegetation.ts`.
- The quarry reads as slabs laid on the slope, with wedge ends (the ground can't be cut). S. `buildings.ts`.
- Owner: is it right to show no smithy in Israel's hills from 1117 to 1078 a.E.C. (1 Samuel 13:19, 20)? `countryside.ts`.
- From the review: undergrowth and greener ground under Galilea's woods (the lime-green tops end in a hard edge), trees on snow read as pale specks, the small plants' disc round the view's centre, a spring and green ground at Elim. countryside-and-plants (2026-12-22). M. `webgpu/ground.ts`, `grass.ts`, `groundCover.ts`.
- `vegetation.fingerprint` now and then says the near tiles differ from the worker's (Elim before 2026-12-22; Tiro, Jerusalén and Basán once each on 2026-12-23, on a busy PC; equal at Tiro on the next opening): it goes by what loaded first. S. `plantJobs.ts`, `ecology.ts`.

### Occlusion and performance

- The JS heap since wave 2: the causes are in performance.md (2026-12-23). Left: each person kind's clips stay in memory after they are on the GPU (1.7 MB a rig, 24 MB with 14 rigs; the texture cache outlives a scene, so freeing them needs a way to read the file again), and `crowd.people.trail` (56 MB for 152 towns). M. `animation.ts`, `townCrowds.ts`.
- `poses.mjs` and `towns.mjs` still take the target's height at the flight's end, not once the ground has settled (the other tools share `camera.mjs`). S. `scripts/bench-map/perf/`.
- The Mac's saved baselines' street rows (`jerusalen-calle` and the 9 h one) were taken from the old, higher pose: save them again on the Mac. S. bench.
- Row 6's hill test extended to whole towns, fields and plant groups (fewer render objects). R6, PA #15. M. `scene.ts`, `webgpu/models.ts`.
- #22: GPU-driven indirect draws for town blocks (measure their draw share first). PA #22. L. `towns.ts`, `webgpu/blocks.ts`.
- The Jericó march shot draws 9.7 M triangles. open finding 9. M. `story.ts`, `webgpu/models.ts` (LOD).
- Package 0 step 8: defer out-of-view work until idle (towns past 15 km, far ecology tiles, the creation chunk's prefetch). PA package 0. M. `scene.ts`, `towns.ts`, `ecology.ts`.
- The street's JS heap grows 3-14 MB/s (target 0.5): find the source with an allocation profile. PA package 4. M. probe first.
- Memory for phones: list the 439 MB of textures from three's `Textures` data, then the crowds (39 MB a town), `surfaceAt` grids, terrain geometries. performance ("The heap leak"). M. `memory.ts`.
- Name the `render` self time and the unnamed `setTimeout` callbacks with `MAP_PROFILE=1`; confirm the batched ground's zero normal ended three's `normal not found` warning. PA. S. `scripts/bench-map/`.
- Measure the journey lines' saved memory (~47 MB at 2×, read from three's code only). PA package 4. S. none.
- Stand-in textures: three more had no filter while the real ones are filtered (`neutral` in `masonry.ts`, whose atlas arrives at any moment; the fields' `empty` in `farmland.ts`; `placeholder` in `webgpu/common.ts`, the sky's clouds). All three are filtered now (2026-12-23), as the wakes', the wadis' and the light probes' already were; the roads' masks are read texel by texel on purpose, and the mirror's is a render target (filtered). Left: a check that refuses a new stand-in whose filter differs from its real texture. S. `scripts/`.
- Wave 5's frame cost, measured 2026-12-23 against the build before it (3b495fd; `bench/results/w5-before.json`, 21 quiet runs, uncapped): Jerusalén at 1 km 4.5 to 4.6 ms, Babilonia 539 4.2 to 4.2, the storm 5.1 to 5.2, the story 3.3 to 3.5 (medians of 3, some of the merged build's runs with other programs on the GPU); the street 4.3 to 4.3 and the Mediterranean 2.8 to 2.9 in the one quiet run each. Galilea may be 1.5 ms slower and is not settled: 5.0 before; after, 6.5 in the one run the bench called quiet, then 5.0 and 9.1 with the owner's own programs on the GPU (a game at 35-96 %), as were all of a second run, and a paired run that the bench refused at 94 %. What the view draws did not grow (same camera: 173 draws and 3.97 M triangles before, 174 and 3.72 M after), so if it is real it is in a shader (the lake's waves, the shore's paint, the scud). Measure `galilea` again, 3b495fd against the merged build in turns, when `nvidia-smi` shows the GPU idle. S. bench.
- The bench's street pose depends on load: `pose` (`scripts/bench-map/camera.mjs`) takes the ground's height once, and on a busy PC the fine tiles are not in yet, so the camera rests 126 m from its target with 25 fine tiles instead of 68 m with 53 (both builds, 2026-12-23: 3 of 3 runs of the old one under load). Such runs draw another view: wait until `groundAt` under the target stops changing before posing, and let `--compare` refuse rows whose `camDistM` differ. S. `scripts/bench-map/camera.mjs`, `scripts/bench-map.mjs`.
- «La mujer samaritana» (Sicar) draws 8.5 M triangles in 250-259 draws with its new staging (34 fps on a busy GPU, 60 when it is free): Sicar's town and the fields at full detail behind the well. Seen 2026-12-23, not measured before the staging. S-M. `tableau.ts`, `webgpu/models.ts` (LOD).
- `cambio-de-año` can miss the switch it measures: it looks for 12 s, and at 30 E.C. the towns come in 10-12 s after it (later on a busy PC); its rounds give each year 4 s. Wait for the list to be placed (`models.driven.onPlaced`) instead. performance (2026-12-23, wave 5). S. `scripts/bench-map.mjs` `yearSwitch`.
- The frame that opens «La caída de Babilonia» is still 196-249 ms: shaders built as its river and hall are first drawn; and a cut to Getsemaní still has one of 107-124 ms. performance (2026-12-23, wave 5). M. `story.ts`, `sceneWarm.ts`.
- Opening or stepping a story still draws frames of about 100-150 ms; the first card for a person takes ~89 ms. Found in wave 1 (2026-12-23) (UI agent). M.
- Distant camps turn into flat dark slabs; drawing all of a camp's blocks after a direct jump still takes ~5 s. Found in wave 1 (2026-12-23). S-M. `campBlocks.ts`.
- The building work held while shaders compile (frameWork.ts `hold`) leaves ground changes queued for 10-20 s on a busy GPU. The towns' lost reground is fixed (scene.ts `regroundSteps`, 2026-12-22); The other tasks in scene.ts that are cancelled and queued again (after towns, borders, cities, prefetch) were read the same day: each takes the newest whole state, so none loses a change. What is left: the wait itself, for work that draws. M.

### Stories

- Cine: React's part is done (one model list a frame); frames of 94-150 ms remain when a story opens, changes step or enters Cine, from the map's own drawing. ui (2026-12-23). M. `scene.ts`, `story.ts`.
- Shots for more steps (stories.md, "Moments set out in data"): 20 got theirs on 2026-12-23. Still bare, by who is likely to ask for them: the boy Jesús in the temple (its court stands ~55 m over the ground: `tableau.ts` puts people on the ground), Nazaret's cliff, the demons and the pigs (no pig model); Jacob's return, the twelve sons; Refidim's rock and Amalec, Meribá; Pablo's stops on the way to Roma. S each. `src/data/tableaux.json`, `src/data/journeys.json`.
- Seen from near in Roma, people are cut into blocks of ~15 cm: it lies ~240 units from the map's origin, where a copy's place plus its vertices run out of 32-bit precision. Pablo's house is filmed from 15 m for this. Any far town at street level has it. Found 2026-12-23. M. `webgpu/models.ts` (add the camera's offset before the vertices).
- Town houses and walls appear huge in front of the camera for some seconds after a cut to a place just loading (Sicar, Betania), then settle. Found 2026-12-23. M. `towns.ts`, `terrain.ts`.
- Weak in the stories' pictures (a fresh look, 2026-12-23): Pablo's people in blocks (above); no brook at Kerit; no cloud at the transfiguration; Lázaro's hem and the tomb's right side; the two women at the empty tomb alike and no angel; Jope a green slope with no harbour; under the water at the baptism Juan's hands do not reach Jesús; few people round José's chariot, and his skirt through its front; Jesús asleep in the boat hidden by its side and the others; the sailors not seen as Jonás is thrown, and no fish; Belsasar under the card as Daniel comes in; Caná's jars with faint shadows; Siquem's altar over its ground; Abimelec without a name; Roma's guard hard to pick out; the end of the walk on the water very dark. M. `stages.ts`, `tableau.ts`.
- The sea's waves run against the wind they are given (phase k·x + ωt). Noticed 2026-12-23, not checked further. S. `webgpu/water.ts`, `waterWaves.ts`.
- The owner's call (stories.md, "Accounts staged"): the seven graded steps; the Hebrew and Latin wording of the title on the stake; the empty stake; the dove; the stairway's look. 2026-12-23. S. `journeys.json`, `stages.ts`.
- The Flood: designed (stories.md, "The Flood"), nothing built. Needs the owner's yes and eight new texts. L. new story module.
- In 'Calma una tormenta' the wake close astern is still flat patches (2026-12-22). S. `webgpu/water.ts`. And the map-test skill should say that one `seek` is enough now.

### UI

- Seen on a loaded PC, cause unknown: at Pablo's step 6 on a tablet the whole land was plain cream, with no texture, roads or borders (twice; not in four later runs, nor in three openings of the merged build by the main session). ui (2026-12-23). S. `webgpu/ground.ts`, `story.ts`. Likely the pipeline that failed for good (performance.md, 2026-12-23): the picture shows the sea, the names and the route over the clear colour, so the ground was not drawn; its shader reads the light probes' arrays (`giGround`), whose stand-ins were the cause, and both sightings were before that fix (5ae219f). The ground's other late texture, the fields' mask, had the same kind of stand-in, filtered since the same day. Close this row if it is not seen again. The missing person tags seen with it had their own cause, fixed (`Inspector.tsx`: a story opened before `people.json` arrived had its people remembered as nobody). Seen again? In the ui5 walk, Galilea from 40 km (30 E.C.) was washed pale by haze and low cloud, drifting, with an empty console, in the old build too: weather, not this.
- Opening the map a second time in the same page (genealogy, then back) sometimes logs GPU errors: "copyFramebufferToTexture: Source and destination formats do not match. rgba16float bgra8unorm" (174 in one run) or "Async render pipeline creation failed ... depthStencil format". In some runs only, old and new builds; the picture looked right each time. Something of the first renderer is kept by a module. ui (2026-12-23). M. `webgpu/post.ts`, `webgpu/models.ts`.
- On a TV the eras in the timeline's bar are the hardest text to read from three metres: ten of them share the line with the slider. Fewer, or a row of their own as on a tablet. ui (2026-12-23). S. `Timeline.tsx`.
- A card's notes and verses (`text-sm`, about 18 px on a 1080p TV) are still a strain from three metres, and on a tablet or a phone the Tabor card stops above its people's buttons: one must scroll. ui (2026-12-23). S. `BibleMap.tsx`, `Inspector.tsx`, `StoryPlayer.tsx`.
- Larger names leave fewer of them: Israel in 30 E.C. no longer names Judea, Samaria (the region) or the Jordán without "Territorios", and some twenty dots round Jerusalén have no name from afar. Dots could thin out with their names. ui (2026-12-23). S-M. `sceneLabels.ts`.
- On a TV the stories' panel covers the play button, the year and the first eras. ui (2026-12-23). S. `StoriesPanel.tsx`.
- Outside a story, nothing says whose the coloured route lines are, and on a phone they are thick. ui (2026-12-23). S-M. `BibleMap.tsx`, `scene.ts`.
- A people with no borders (sidonios, guirgaseos, hititas) has its name centred on a point, so from afar half of it lies over the sea. ui (2026-12-23). S. `features.json`, `sceneLabels.ts`.
- In Abrahán's first steps the tags say Abrahán and Sara, the card Abrán and Sarái; Silas is «Silas Silvano». ui (2026-12-23). S. `people.ts`.

## B: data and content (JW-library research)

What was done, and every fact the owner should review:
`plans/places-assessment.md`, "Applied".

- The map's narration is complete as of 2026-12-23: the 118 missing lines were recorded on the PC with the owner's yes (246 of 246; 7,295 credits). A step or event whose `title` or `text` changes, and any new one, needs its clip again: `npm run voice -- --game mapa --dry-run` gives the count. The owner had not read the new texts before recording.
- Regions of Acts not named on the map yet (assessment §2, tier 3). Its towns are done (2026-12-22); Peor and Pitom have no known site, Tarsis is off the map.
- Territories' gaps, no source for a line: Saúl's borders, Simeón's and Leví's shapes, Judea/Samaria/Idumea, the Decápolis (both already named on the map), Cilicia, Chipre, Creta, Egipto as provinces, satrapies, the Assyrian and Babylonian provinces. terrain-and-ground ("Territories by era").
- Babilonia's Hanging Gardens: named in the palace's card, not drawn (their site isn't sure).
- Stories to make, researched in `plans/research/stories/`: the Flood, Babel, Sodoma, the seventh plague's hail, Samuel's thunder, Jerusalén 607, Pablo's shipwreck. Jonás's plant and the east wind (Jon 4:8): not researched.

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
- Paid audio (ask first): sounds of Babilonia's feast, wading and gate (`npm run sfx`). The narration is recorded (2026-12-23). R38, R44.
- Decisions: the `sit` pose for boat passengers; modern borders for Hoy (needs a data source such as Natural Earth); a Cycles "sky + bounce" bake for the temple's and palaces' courts if they look too dark (Blender on the Mac's work folder); house-mes-m1 cut in Blender. bug-reports-and-reviews, roadmap, rendering-light, terrain-and-ground.
- Content the owner should look at from wave 2 (2026-12-22): no smithy in Israel's hills from 1117 to 1078 a.E.C. (1 Samuel 13:19; the span is Saúl's reign, a guess); the farmstead's look (a guess); a kiln at the potter's yard (Perspicacia, «Alfarero»); the calmed storm told at dusk, 17:30 (Marcos 4:35); the new burning bush scene (Éxodo 3:1-10); Jesús rising with the eleven looking on (Hechos 1:9-12); the nine new named characters' looks and the seventeen new kinds of people.
- Bake on the Mac: `bake-cards.mjs` for the date palm, lime kiln, potter's yard and the four new workplaces (the browser bakes them meanwhile).
- Shadows: measure `?sombras=1` against `?sombras=0` on the M5, try `&sombraslejos=512`, then decide the default.
- Frame cost of wave 2, measured 2026-12-23 on a quiet PC (GTX 1080 Ti, medians of 3 uncapped runs, main from before wave 2 against main with the two fixes of 8faa88a): 1 km 5.5 -> 5.3 ms, street 5.7 -> 5.7, Mediterranean 3.3 -> 3.5, storm 5.4 -> 5.1, story step 3.7 -> 3.6. GPU memory is 22-74 MB over the old build and the JS heap 100-190 MB over it. Before the fixes the Mediterranean cost 4.3 ms and every view 103-145 MB more. Not measured: the M5, the iPads, the phone proxy (`--phone`). The result files are `bench/results/before*.json` and `after*.json` (git-ignored).
- Frame cost of wave 4, measured 2026-12-23 on a quiet PC (GTX 1080 Ti, medians of 3 uncapped runs, no noisy rows, the same textures in view in both builds; `main` at 37d29f5 against `main` at ce663ca; `bench/results/w4-before.json`, `w4-after.json`): 1 km 5.3 -> 4.5 ms, street 5.7 -> 3.8, Mediterranean 3.6 -> 2.8, storm 5.1 -> 5.1, Galilea 6.3 -> 5.0, story 3.9 -> 3.3, Babilonia 539 3.6 -> 4.2 (its 16,372 houses where it had 2,400; p95 5.6 -> 5.3). GPU memory -30 to -50 MB in five views, +55 MB at Babilonia, +48 MB in the story. The JS heap goes both ways (-190 to +135 MB). Not measured: the M5, the iPads, a phone, the year switch and the `--hitch` runs. The year switch after it (`w4-years.json`, 4 rounds): GPU memory 1138 MB in every round, heap after a collection 1590-1591 MB in every round (no leak), longest task 1317 ms (the copies' growth, above); the timeline drag: no long task, GPU 1051 MB flat. Phone proxy (`--phone --quick`, CPU a quarter, marked noisy): 42 fps in both views, no errors, nothing to compare it with; with `?memoria=baja` the copies' checks gave 0 wrong and 0 stale over two year switches and a pan.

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
