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

- What skipping the seabed's copy saves in time: it is made once a frame now, and not at all where no water can be seen (2026-12-23, water.md); counted, not timed (the GPU was busy). Time it on a quiet machine: Jerusalén's street, 31.7767 N 35.2335 E, 30 m off, 4° up, looking north from the south, year 30, `mapa.scene.debug().water.sightOn` false against true; `npm run bench:mapa`'s whole pass. Not measured on an Apple GPU. S. `webgpu/water.ts`, `webgpu/waterSeen.ts`.
- The wake, after a second pass (a fresh look, 2026-12-23): from straight above its two arms are broken into dashes; from close astern no V can be told and the boat seems to sit in a dent (the waves are kept low round the hull, `waterCuts`); the spray at the bow is round puffs that read as smoke (`vfx.ts` `splash`); in the calm the boat is rowed and no oar shows. In «Calma una tormenta». M. `webgpu/water.ts`, `webgpu/wakes.ts`, `vfx.ts`.
- The profiler times the whole pass on every machine since 2026-12-23. The Mac's baseline (`bench/baseline.json`) holds the old, shorter GPU times: against it every view with water will look slower. Save it again on the Mac before comparing. S. `scripts/bench-map.mjs`.
- Orange square specks lie on the ground and float near the camera at dawn (32.02 N 35.29 E, 5 m off, 6:30); there before this round too. Found 2026-12-23, not looked into. S.
- The fishing boat's far card shows its sail furled when it is set (2026-12-23). Also `vfx.ts` has one kind of particles blown always toward +x, not by the wind. S each.
- Far cards show no dew and people's cards no snow: the far-card material is at WebGPU's limit of 16 varyings. Dew near the ground is done (2026-12-23). S each.

### Weather

- (Nothing open.)

### Post-processing and shadows

- The shadow pieces' bounds (`castPieces.ts`) are fixed when made, while `regroundWall` moves a far town's wall: harmless today (a town near the camera is built again), wrong if that changes. 2026-12-22. S.
- Raymarched volumetric clouds in the storm cells (quarter resolution inside `weatherUniforms.wCell`, own switch). R46, post-processing. L. Not started in wave 2 (2026-12-22): no time left, and no way to hold it to the budget on a busy GPU. `webgpu/post.ts`, `webgpu/weather.ts`.
- Shadows, the owner's call: each shadow map now draws only what falls in it (rendering-light, "Shadows: less to draw"). Left: measure `?sombras=1` against `?sombras=0` on the M5 and on a quiet PC (no clean timing exists; five agents shared the GPU), try `?sombraslejos=512` there, then decide the default. R43. S. none (measure, decide). Measured on the quiet PC, 2026-12-23 (GTX 1080 Ti, 1470×745, medians of 3 uncapped runs, `--ablate sombras=1`): 1 km 5.5 -> 6.8 ms (p95 6.0 -> 7.7), street 5.7 -> 6.4 (p95 6.2 -> 7.7), storm 5.2 -> 5.7; 50-130 MB more GPU memory. Still to do: the same on the M5, and `?sombraslejos=512`.
- With shadow maps on, what is drawn as a flat card casts nothing, and the contact shadow is off too: a watchman's booth ~100 m away stands on nothing (`p-booth.png` in bench/results/post-shadows/). Giving cards a light caster adds draws to the far maps: weigh it after the shadows' cost is measured. Found in wave 2 (2026-12-22). S. `webgpu/models.ts`.

### Terrain, ground and roads

- The opening's long task (`createMapScene`) is cut in parts; the scene's own part is left (~0.3 s on the PC): the grass and ground cover (~55 ms), `depthAt` (~100 ms, in tasks of its own now). Babilonia's story hall is no longer made at opening (wave 5: when its year comes or its journey opens). A pause after the scene is made is not safe: its closures refer forward. performance (2026-12-23). M. `scene.ts`, `story.ts`, `babylon.ts`.
- Zoomed out from Jerusalén to 200 km, some far towns rest up to ~4 km (at the relief of far, 7 times the real heights) off the ground after their tiles are let go; the same before 2026-12-23's work, and too small to see in a picture from there. S-M. `towns.ts` `late`, `terrain.ts`.
- «lotes» terrain batches: grow the texture arrays in place, 16-bit indices per level, grow in small steps (`mapas` is the default; `lotes` opt-in). R30, PA #12b. M. `terrainBatch.ts`.
- The Pharos stands on a wide sand cape: the terrain has no Pharos island, and Alejandría lies outside the fine, ultra and detail maps, so a pad can't make one; the sea would have to be cut into the wide map. R21. M. `scripts/build-terrain.mjs` (rerun by hand).
- The Black Sea's coast has a ruler-straight green seam with a corner, seen from ~300 km: it is the edge of an empire's traced shape (Roma's there is some 30 points that cut across the coast), and beyond it the land lacks the empire's tint. Not the terrain. Filling the strips up to the sea by code was tried and left out: it reached up to 90 km and added coast the source doesn't show (the Adriatic for Grecia). Trace that coast finer, the owner's call. 2026-12-23. S-M. `scripts/territories/`, `territories.json`.
- The rivers are still wider than life: the Jordán 484 m (it was 968), the Nilo about 850 m (about its real width). The fine tiles draw it at 484, but the detailed map beyond them can't draw one under 545 m, so the narrower the Jordán, the more its bank jumps where the fine tiles end. To go on: draw the bank from the river's line instead of from the kinds. The baptism's place (`stages.ts`) moves with it. 2026-12-23. M. `terrain.ts` (`RIVER_METRES`).
- At some openings the console shows "Async render pipeline creation failed (MeshStandardNodeMaterial_136): Binding doesn't exist". Openings with it, 2026-12-22: main 1 of 11, the terrain branch 7 of 15, the same branch without its new looks 1 of 6. So the looks are not needed for it; whether the branch makes it more frequent is open. Nothing was seen missing; which material it is was not found. S-M. `webgpu/index.ts`, `webgpu/asyncPipelines.ts`. The bench agent saw a second wording the same day, in the storm and at 1 km: "Binding type in the shader doesn't match the layout" (`MeshStandardNodeMaterial`). The main session saw neither in 4 openings of clear-weather Jerusalén. Not seen in 15 more openings on 2026-12-23 (Pablo's step 6 at tablet size, after 5ae219f; card at 17-75 %, 5 to 10.5 of 11 GB): no code changed.
- On a fresh page the ground is white for a moment as the first story opens (the plants stand on it, the sky is right): seen for about a second, at 1-3 s, in Amalec (`exodo`, 9) 1 of 1 and «Resucita a Lázaro» 2 of 2, not in the temple's step, 0 of 2. Desktop, 5fd2f49, one picture a second, card 3-5 %. Perhaps the same undrawn ground as the cream land in UI below, but it heals. 2026-12-23. S-M. `webgpu/ground.ts`, `webgpu/asyncPipelines.ts`, `sceneWarm.ts`. Pictures: bench/results/look8/s-am, s-laz1, s-laz2.

### Towns and buildings

- Tall bases on the steepest ground are lower but not gone: Rabá has 570 over 2.7 m true, and on Jerusalén's south slope big houses still end in a sharp wedge downhill. Rabá, Bet-san, Samaria and Cesarea de Filipo have no yards or terraces between houses (Greek houses have their court inside). Next: a lower terrace or an earth bank at the downhill corner. 2026-12-23. M. `townBuild.ts` `footing`, `townYards.ts`.
- A layout system that places pads and props along the painted streets (owner's idea). terrain-and-ground. L. `townBuild.ts`. Design note: towns-and-buildings, 2026-12-23.
- After a year change on the phone proxy the farmland's step ("after towns") is still 18-51 ms. 2026-12-23. S. `farmland.ts` `setTowns`, `scene.ts` `afterTownsSteps`.
- No model is a Greek soldier: Greek towns before Rome have an unarmed watchman (`greek-man`) at the gates. A model needs Meshy credits. 2026-12-23. S. `townPlan.ts` `guardOf`.
- From a fresh reviewer, 2026-12-23: Roma and Éfeso read as even carpets with no landmark in the view; the Greek houses' walls show torn black holes near by (the model). The three-storey blocks look too Roman for Derbe and for Atenas at -300 (its opinion, not researched). M-L.
- The great buildings once missing while the temple's model was drawn (seen once, before 19f203f): not seen again on 2026-12-23 in 18 openings at Jerusalén 30 E.C. (6 alone, 6 with a second map open, 6 during a build; other agents on the PC throughout). 16 were seen drawn as they came, one only in its last picture, and one could not be read (the picture was taken on a blank screen). Nothing in the page's console; the browser's own log, read in 3 more openings, had no pipeline error. Cause unproven. What is normal: on a busy PC the year's towns come 16-19 s after arriving (20-29 s during a build), and in 6 timed openings the buildings' mesh was in the scene 3-6 s before the temple's model was drawn. Look again only if it is seen. `towns.ts`, `webgpu/asyncPipelines.ts`.
- On a fresh page the first town's city walls can come up to 1.5 s after it, hidden while their pipelines are made (Jerusalén, 1 opening of 2 at 6 s, 2026-12-24). An empty wall mesh there from the start would let them be made ahead, as the great buildings' and the yards' are; it must be warmed even while the towns' group is hidden. S. `townWalls.ts` `drawn`, `sceneWarm.ts`.
- Babilonia's palace has three courts; the real five are from the excavations, no JW publication read gives a number: the owner decides. 2026-12-23. S. `monuments.ts`.
- Towns without a researched plan have houses only: Nínive no palace, temple or citadel; Bet-san, Rabá, Damasco and Samaria no temple, theatre or forum (Perspicacia «Decápolis» names theatres, temples and baths). Seen by a fresh reviewer, 2026-12-23. L. Research first; `towns.json` sites.
- Styles left open for want of a source: Gaza after Gabinio's rebuilding (Perspicacia: probably on another site), Tolemaida and Hamat as Greek cities. A town's changes go in `townSpec.mjs` `RESTYLED`. 2026-12-23. S.
- Not seen again on 2026-12-23: the 621 ms step at -1000 without the worker (three openings of main, two visits each: 105 ms at most, "towns jerusalen 2", which could be cut), and the `Line2NodeMaterial` error on the phone proxy (with and without `?memoria=baja`, four journeys each, read from the browser's log; a hook on `console.error` alone can miss it). S. Only if seen again.
- Now and then, right after flying to Jerusalén at 30 E.C., 74 of its ~4,280 Judean houses are not at the ground's height for a while, then are (seen once by the interface agent and once by the main session in about ten openings after the towns merge of wave 5, 27e5a5c; never in the many openings of wave 4; not brought back by a year change or by zooming in and out). Which houses and how far off was not read: the next one to see it should list them (`models.copiesOf` against `groundAt`) before it heals. A guess, not checked: the fine tile under them had not arrived yet (on the build before wave 5, `groundAt` in Jerusalén read the coarse ground 18 s after flying there and the fine ground a minute later, 7 m apart at one spot). 2026-12-23. Probe first. `towns.ts`, `scene.ts` `regroundSteps`.
- From a fresh reviewer of the towns near by, 2026-12-24: in Capernaúm a house's dark basalt base sticks out as a flat slab under it, and the yard walls are plain grey blocks unlike the houses' stone (Babilonia's too, beside tan houses); Mahanaim still has a fan of lanes by the market and houses far apart on tall pale bases; Jerusalén's long parallel yard walls look mechanical; in Capernaúm the grass left by the market has a hard edge. Pictures: bench/results/towns9/v2.jpg. S-M each. `townStanding.ts` `footingColor`, `townYards.ts`, `townPlan.ts`.
- After a year change the old town's fields go some 0.2 s after the swap and the new town's come 2-4 s later: the town stands on the old fields, then on bare land. Babilonia, 30 E.C. to 539 a.E.C., also gets its river some 0.4 s after its houses. Seen 2026-12-24. S-M. `farmland.ts` `setTowns`, `scene.ts` `afterTownsSteps`.

### People and crowds

- Grabbing (arm IK; rows in `ikOut`, not new buffers). Looking is done for the staged moments (`gaze.ts`, 2026-12-23); left of it: town people glancing at a story's traveller who passes (their places are on the GPU, so it belongs in `ikSolve`). people-and-crowds. L and M. `webgpu/models.ts`, `gaze.ts`.
- Far cards carrying each person's own bag, bundle or staff (their clothes' colours are done; an alias's card shows its first look only). people-and-crowds. M. `impostors.ts`, `webgpu/kit.ts`, `scripts/bake-cards.mjs`.
- Staffs: the generic man, the shepherd and the elder plant theirs as they walk (`staff.ts`, 2026-12-23). Left: the kit's own staff (`?llevar=7`, farmer and fisherman, given to nobody) and the characters and aliases with a staff on a Mixamo rig (Eliseo, Noemí), which still swing it with the arm. people-and-crowds. S-M. `mixamo.ts`, `webgpu/kit.ts`.
- Looks to improve: an alias's far card per look (now the first only), and the cards of the four peoples dressed again on 2026-12-23 and of the elder (still 41 cm off its middle there), which need baking; the porter's sack and the carpenter's beam held by a hand. people-and-crowds. M. `impostors.ts`, `scripts/bake-cards.mjs`, `webgpu/garments.ts`.
- The towns' `walkers` (flocks) still stepped on the CPU. PA #13. L. `towns.ts`, `webgpu/crowd.ts`.
- Nobody was caught walking on Babilonia's bridge; the abrahan and soldier-israel models have small mesh holes: open edges between their layers of cloth, on every level (looked at on 2026-12-23: not a few holes to close, but a new model or a repair in Blender). S.

### Countryside and plants

- Time on a quiet machine: the Jordán's bank with its reeds and poplars (its counts are in countryside-and-plants, 2026-12-23), Galilea's hills, a hamlet at 300 m, and the hamlets' paths being worked out. S. `plantScatter.ts`, `hamlets.ts`, `webgpu/ground.ts`.
- The low shrubs' patch still shows its edge from low on a hill, faintly. S. `webgpu/ground.ts`, `webgpu/cover.ts`.
- `vegetation.fingerprint`: the near tiles' ecology still differs from the worker's at Jerusalén on arrival (`ecoSame` 28 of 49 on 2026-12-23), though the plants are the same. S. `plantJobs.ts`, `ecology.ts`.
- The cards of the date palm, the lime kiln, the potter's yard and the four new workplaces: bake them with `bake-cards.mjs` on the Mac (baked in the browser meanwhile). countryside-and-plants (2026-12-22). S.
- Owner: is it right to show no smithy in Israel's hills from 1117 to 1078 a.E.C. (1 Samuel 13:19, 20)? `countryside.ts`.

### Occlusion and performance

- The JS heap since wave 2: the causes are in performance.md (2026-12-23). Left: each person kind's clips stay in memory after they are on the GPU (1.7 MB a rig, 24 MB with 14 rigs; the texture cache outlives a scene, so freeing them needs a way to read the file again), and `crowd.people.trail` (56 MB for 152 towns). M. `animation.ts`, `townCrowds.ts`.
- The Mac's saved baselines' street rows (`jerusalen-calle` and the 9 h one) were taken from the old, higher pose: save them again on the Mac (`--compare` refuses those rows since 2026-12-23). S. bench.
- The names over the Mediterranean cost about twice what they did before wave 6: the profiler's `labels` part 0.32, 0.29 and 0.24 ms on f412ed7 against 0.60, 0.62 and 0.46 on main (three pairs on a quiet PC, 2026-12-23), some 0.3 ms of a 3 ms frame. Not a fault to chase alone; worth a look if the names' work is touched. S. `sceneLabels.ts`.
- Waves 6 and 7 together cost a frame at most about half a millisecond, measured 2026-12-23 on a quiet PC (GTX 1080 Ti, uncapped, `--url` f412ed7 `--against` main, three pairs; the first pair ran beside other programs and is left out, bench/results/2026-12-23T2053-a0e8150 and T2136-a21a774). Mean frame, main less the build before, in the two clean pairs: Jerusalén at 1 km 0 and +0.6 ms (of 5.0), its street 0 and 0 (5.1; main draws 3.8 M triangles there against 4.4 M, the same pose), the Mediterranean +0.5 and 0 (2.9), the storm +0.3 and +0.4 (5.3), Galilea +0.2 and +0.5 (5.9 and 4.6), the story -0.1 and -0.2 (3.5). GPU ms is not comparable between them (main times the whole pass). Not split between the two waves: nothing is near 1 ms. Not measured: the Mac, phones.
- Wave 8 costs no frame time: measured 2026-12-24 on the PC (uncapped, `--url` main 5a909d7 `--against` 045d603, two pairs of six scenes, most runs marked noisy: Nielo's probes ran beside them), the mean frame of the old build less main's was +1.1 and +0.5 ms at Jerusalén 1 km, 0 and -0.1 in the street, +0.4 and -0.1 over the Mediterranean, +0.3 and +0.6 in the storm, +0.8 and -0.1 in Galilea, +0.8 and +0.9 in the story step; main draws 1.0-2.0 M fewer triangles in every scene (2.8 against 3.9 M at 1 km). Same pose in both (street: 68 m, the same four heights). `bench/results/2026-12-24T0226-5a909d7.{json,md}`. A quiet run is still owed.
- `--hitch year` (10 s) and `heap.mjs` (a fixed pause a year) can still miss the towns' arrival, as `cambio-de-año` did: `B.arrive` in `scripts/bench-map.mjs` could move to `camera.mjs` for them. And the perf tools note the load only before and after (`machine.mjs` `watchOthers` is used by the scenarios alone). performance (2026-12-23, the tools). S. `scripts/bench-map/`.
- Row 6's hill test extended to whole towns, fields and plant groups (fewer render objects). R6, PA #15. M. `scene.ts`, `webgpu/models.ts`.
- #22: GPU-driven indirect draws for town blocks (measure their draw share first). PA #22. L. `towns.ts`, `webgpu/blocks.ts`.
- The Jericó march shot draws 3.5-4.8 M triangles now (was 6.8-10.8; performance.md, 2026-12-23, the heavy views). Left: the camp's tents behind it, 0.9-1.1 M in 42-51 draws of plain boxes from second 14 on. S. `camp.ts`, `campBlocks.ts`.
- Package 0 step 8: defer out-of-view work until idle (towns past 15 km, far ecology tiles, the creation chunk's prefetch). PA package 0. M. `scene.ts`, `towns.ts`, `ecology.ts`.
- The street's JS heap grows 3-14 MB/s (target 0.5): find the source with an allocation profile. PA package 4. M. probe first.
- Memory for phones: list the 439 MB of textures from three's `Textures` data, then the crowds (39 MB a town), `surfaceAt` grids, terrain geometries. performance ("The heap leak"). M. `memory.ts`.
- The unnamed `setTimeout` scripts of the opening have names now (2026-12-23, `--first-minute --timers`): the work after `scene.ts`'s `pause()` in `createMapScene` (steps of 70-260 ms on a busy PC) and `mixamo.ts` `bakeClipsGently` (up to 62 ms). Not looked into: whether the longest steps can be cut again. Also open: confirm the batched ground's zero normal ended three's `normal not found` warning. PA. S. `scene.ts`.
- Measure the journey lines' saved memory (~47 MB at 2×, read from three's code only). PA package 4. S. none.
- Stand-in textures: three more had no filter while the real ones are filtered (`neutral` in `masonry.ts`, whose atlas arrives at any moment; the fields' `empty` in `farmland.ts`; `placeholder` in `webgpu/common.ts`, the sky's clouds). All three are filtered now (2026-12-23), as the wakes', the wadis' and the light probes' already were; the roads' masks are read texel by texel on purpose, and the mirror's is a render target (filtered). Left: a check that refuses a new stand-in whose filter differs from its real texture. S. `scripts/`.
- Wave 5's frame cost, measured 2026-12-23 against the build before it (3b495fd; `bench/results/w5-before.json`, 21 quiet runs, uncapped): Jerusalén at 1 km 4.5 to 4.6 ms, Babilonia 539 4.2 to 4.2, the storm 5.1 to 5.2, the story 3.3 to 3.5 (medians of 3, some of the merged build's runs with other programs on the GPU); the street 4.3 to 4.3 and the Mediterranean 2.8 to 2.9 in the one quiet run each. Galilea may be 1.5 ms slower and is not settled: 5.0 before; after, 6.5 in the one run the bench called quiet, then 5.0 and 9.1 with the owner's own programs on the GPU (a game at 35-96 %), as were all of a second run, and a paired run that the bench refused at 94 %. What the view draws did not grow (same camera: 173 draws and 3.97 M triangles before, 174 and 3.72 M after), so if it is real it is in a shader (the lake's waves, the shore's paint, the scud). Measure `galilea` again, 3b495fd against the merged build in turns, when `nvidia-smi` shows the GPU idle. S. bench.
- «La mujer samaritana» (Sicar) draws 4.2-4.8 M triangles in 194-248 draws (was 6.8-7.2): the largest part left is its olives and vines at the middle level, some 0.9 M each. Their lightest level can't come nearer as it is: the olive's is paler than the middle one (a step seen at 500 m today) and the vine's thinner. Mend those two levels, then give them the palms' limits (`PALM_LEVELS`): about 3 M. S-M. `scripts/import-models.mjs`, `models.ts`.
- The planting of trees sometimes never settles at Jericó: the profiler's `vegetation` part stays at 1.4-2.5 ms a frame in some page loads and 0.1 in others, at the same camera, on builds before and after 2026-12-23's plants work; a few scattered palms come and go with it. S-M. `vegetation.ts` (`pending`, `crowd`).
- The frame that opens «La caída de Babilonia» is still 196-249 ms: shaders built as its river and hall are first drawn; and a cut to Getsemaní still has one of 107-124 ms. performance (2026-12-23, wave 5). M. `story.ts`, `sceneWarm.ts`.
- Opening or stepping a story still draws frames of about 100-150 ms; the first card for a person takes ~89 ms. Found in wave 1 (2026-12-23) (UI agent). M.
- Distant camps turn into flat dark slabs; drawing all of a camp's blocks after a direct jump still takes ~5 s. Found in wave 1 (2026-12-23). S-M. `campBlocks.ts`.
- The building work held while shaders compile (frameWork.ts `hold`) leaves ground changes queued for 10-20 s on a busy GPU. The towns' lost reground is fixed (scene.ts `regroundSteps`, 2026-12-22); The other tasks in scene.ts that are cancelled and queued again (after towns, borders, cities, prefetch) were read the same day: each takes the newest whole state, so none loses a change. What is left: the wait itself, for work that draws. M.

### Stories

- Cine: React's part is done (one model list a frame); frames of 94-150 ms remain when a story opens, changes step or enters Cine, from the map's own drawing. ui (2026-12-23). M. `scene.ts`, `story.ts`.
- Shots for more steps (stories.md, "Moments set out in data" and "Staged moments, wave 8"): the temple at twelve, Nazaret's crag, Labán's pact, Gosén, Refidim's rock, Amalec, Meribá, the Mercado de Apio and Tres Tabernas got theirs on 2026-12-23. Still bare: the demons and the pigs (no pig model), Jacob's altar at Siquem and his other stops, the rest of Pablo's way to Roma. S each. `src/data/tableaux.json`, `src/data/journeys.json`.
- Weak in the stories' pictures (2026-12-23, after wave 8). Need a model: Lázaro's hem; a clip with both arms raised (Moisés at Amalec lifts one, with the staff, and stands where Éxodo 17:12 has him sit); an embrace (José and Jacob only stand face to face); a wagon (Génesis 46:5). Can be staged: under the water at the baptism the name tag stays over Jesús' feet, away from Juan; the tomb of Lázaro's right side; Caná's faint shadows (everybody's there, the light is diffuse). A fresh viewer's list, left: a name tag stands over the feet of who lies down (Jesús asleep in the stern and under the water, `people.ts`) and high over who kneels (Abrán); the dry bed of the two brooks shows before the water comes; a pale hard-edged ring under Jesús and Pedro on the lake; the boat's people seem cut at the waterline from afar at the end of that walk; in the writing on the wall, no writing in the frame as Daniel comes in and the king far off; Pablo's house in Roma is a street corner; Jacob does not look 130. Jope is still a lawn down to the sea, with no quay; Amalec's battle is small and far and Josué hard to pick out; at Nazaret the crowd stands calmly, as if listening, and hides Jesús as they bring him; Juan's arms hang while Jesús is under the water; Abrahán's young tamarisk covers his chest, by a big tree that could be taken for it; Abrán's staff crosses his face at Siquem; the boy Jesús' sash reads as a sword from behind; a fire stands behind a man's head at Meribá; Galeed's heap looks like a well from afar, and Lea ends under the card; the fish has no eye or mouth. M. `stages.ts`, `tableau.ts`.
- **On a fresh page the step's main person comes late, his tag floating over nobody.** The first story opened, or cut to, in a new page (desktop, `chooseJourney` and `goToStep`, one picture a second; 5fd2f49, 2026-12-23): «En el templo a los 12 años» (`jesus`, 3) shows Jesús and the seated teachers at 11-12 s and María and José at 13 s of its 14 s, 2 of 2; «Resucita a Lázaro» (`jesus`, 16) shows Jesús at 12-14 s, after a shot of the crowd with his tag in the middle of it, 2 of 2; Zaqueo (17), he and Jesús between 9 and 12 s, 1 of 1. The PC was not loaded (card 1-7 % and under 2 GB as each page opened). Played on from the step before, it is far better but not gone: Jesús at 6.5 s in the temple and at 3 s by the tomb, 1 of 1 each; at «Bautismo» after the temple, Jesús and Juan are tags over empty water for 3-5 s, 3 of 3. At phone size (CPU not slowed) Jesús came at 7-8 s, 2 of 2. Ideas: ask for the named people's models before the crowd's and the next step's sooner; hold the step's clock, or at least the tag, until its people are drawn. M. `story.ts`, `tableau.ts`, `webgpu/models.ts`, `people.ts`. Pictures: bench/results/look8/s-t1, s-t2, s-laz1, s-laz2, s-seqt, s-seql, s-zpc. Checked against the build before wave 8 (045d603, fresh tab each, the card idle, 2026-12-23, the model's first frame in `models.drawn()`): «Resucita a Lázaro» draws Jesús at 12.4 and 14.0 s on the old build and at 13.4 and 12.2 s on main, so it is old; the temple step was not staged before wave 8 (the old build shows the region with three tags, Jesús at 6-7 s as a walker), so its 13 s is the new scene's own wait, not something lost.
- **On a phone the story card hides what the shot shows.** 402×874 at 3×, `?memoria=baja`, 2026-12-23: the card covers the lower 55-60 % and a filmed shot puts its subject at mid-screen, behind it. «Calma una tormenta» (`jesus`, 10): from 16 s, the calm, only empty water is seen, boat and Jesús behind the card, 3 of 3. Jonás's storm (`jonas`, 1): sail and sky, never Jonás, an empty sea at the end, 1 of 1. Zaqueo: Jesús never seen, 1 of 1. The temple: heads and shoulders, 3 of 3. Amalec is fine (Moisés, Aarón and Hur stand above the card). In «Modo cine», without the card, the same three steps are well framed, so it is the framing alone: `cardShift()` gives the phone `shiftY` 0.2, and `scene.ts` passes a filmed shot only `shiftX`. The card covers much more than 0.2 allows for. S-M. `cinema.ts`, `scene.ts`, `BibleMap.tsx`. Pictures: bench/results/look8/s-a2n, s-a3j, s-a3z, s-a4t, s-a3cs, s-zc.
- The temple at twelve stands on nothing at first: on a fresh page tags and a teacher or two hang some 60 m over the bare hill for about a second (2.7-3.4 s), until the platform comes at ~4 s; 2 of 2 on desktop, 2 of 2 at phone size (at 3 s). Played on from the step before it is worse: five people hang there for 3 s, 1 of 1. 2026-12-23. S. `tableau.ts`, `story.ts`, `towns.ts`. Pictures: bench/results/look8/s-t1, s-t2, s-seqt.
- Zaqueo's tree is a cloud of big flat shards for its first seconds (to 9 s on desktop, 1 of 1; between 3 and 9 s at phone size, 2 of 2), then its good level comes; the camera is close to it from ~5 s. 2026-12-23. S. `webgpu/models.ts` (the first level drawn), `story.ts` (prefetch). Pictures: bench/results/look8/s-zpc, s-zc.
- «Jonás predica en Nínive» (`jonas`, 2) has no name tag because it has no Jonás: its scene is three camera shots over the town (`travel: "none"`), and nothing puts him there. The text is about him, so he should stand and preach to some Ninevites, and then the tag comes by itself. Its first 5 s also show a bare plain on a fresh page, before the town. 2 of 2, 2026-12-23. S. `src/data/tableaux.json`, `src/data/journeys.json`. Picture: bench/results/look8/s-b8.
- The owner's call (stories.md, "Accounts staged"): the seven graded steps; the Hebrew and Latin wording of the title on the stake; the empty stake; the dove; the stairway's look. 2026-12-23. S. `journeys.json`, `stages.ts`.
- The Flood: designed (stories.md, "The Flood"), nothing built. Needs the owner's yes and eight new texts. L. new story module.

### UI

- One touch in a filmed shot loses it: a tap or click on a person or the ground, while it plays or after, flies the camera out to the whole region with the card still open (Amalec: from 5-7 m to 1,700 km, 4 of 4 at phone size and 4 of 4 on desktop). It is on purpose (`cinema.ts`, "restore"), and on desktop the person's card does open (2 of 2) while the view leaves him; at phone size no card of his opened (0 of 2). The way back is to leave the step and return. The owner's call: a tap could pause, or open the person's card, and only a drag take the camera, from where it stands. 2026-12-23. S-M. `cinema.ts`, `scene.ts`.
- A place's dot is a small target for a finger: real touches open its card on the dot 3 of 3 and on the name 3 of 3 (Capernaúm, Corazín, Tiberíades; the card fits), but 8 px off the dot nothing opens. It takes ±7 px; about ±20 for touch. The older "synthetic taps open nothing" was the script, which aimed at the ground under the dot, 12 px lower. A town's person opens by touch only with «¿Qué es esto?» on, 2 of 2, by design. 2026-12-23. S. `sceneLabels.ts`.
- Seen on a loaded PC, cause unknown: at Pablo's step 6 on a tablet the whole land was plain cream, with no texture, roads or borders (twice; not in four later runs, nor in three openings of the merged build by the main session). ui (2026-12-23). S. `webgpu/ground.ts`, `story.ts`. Likely the pipeline that failed for good (performance.md, 2026-12-23): the picture shows the sea, the names and the route over the clear colour, so the ground was not drawn; its shader reads the light probes' arrays (`giGround`), whose stand-ins were the cause, and both sightings were before that fix (5ae219f). The ground's other late texture, the fields' mask, had the same kind of stand-in, filtered since the same day. Close this row if it is not seen again. The missing person tags seen with it had their own cause, fixed (`Inspector.tsx`: a story opened before `people.json` arrived had its people remembered as nobody). Seen again? In the ui5 walk, Galilea from 40 km (30 E.C.) was washed pale by haze and low cloud, drifting, with an empty console, in the old build too: weather, not this. Tried again the same day: not seen in 15 openings at tablet size (820×1180 at 2×), six of them slow (14 s and more to open), card at 5 to 10.5 of 11 GB; no code changed for it.
- The map's second opening in a page, once measured slow after wave 6: NOT seen again, cause not found, no code changed (2026-12-23). The report: 038d735 showed Jerusalén 80 and 101 s after the flight (30 s on a first opening), with a frame of 8.1 s; f412ed7 took 30 s. Measured again the same afternoon with the same script (year 30, `flyTo(["jerusalen"], { distance: 0.045 })`), builds in turns: second and later openings on main (b13663c) 25, 30, 25, 25, 30, 30, 40, 30 s; on f412ed7 30, 40, 40 s; first openings 25-30 s and 30-35 s; worst frame of any run 0.9 s. What was ruled out in those runs: shader and pipeline counts are alike on both openings, the first scene's town, plant, paint and masonry workers are stopped, three's GPU memory stays at 1.3 GB over four openings, no `warmStalls`. What does stretch the wait at 37 draws, on both builds: another program on the card (GPU tests of another project came and went with up to 7 GB of its 11; the 40 s runs all fell in them, and one opening dropped to 9-17 fps as the card's memory read 10.9 of 11.3 GB). The one reading beside the slow runs points the same way: the card's memory read 4.9 GB before the series and 9.9 of 11 GB while the 101 s opening ran (`nvidia-smi`, the main session), so a full card is the likely cause of those too, not the wave. If it comes back, log `nvidia-smi` memory and Windows' `GPU Process Memory` counters beside the run before looking at the code. S.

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
- Ana's event at Siló (wave 7, 2026-12-23; `events.json`, «Ana le pide un hijo a Jehová», about 1180 a.E.C. with a span of 1185-1175 that is the agent's own reckoning): the owner reads its text and note; then its one clip is recorded (dry run: 1 clip, 203 script characters; ask first). Until then the browser's voice reads it.
- Decisions: the `sit` pose for boat passengers; modern borders for Hoy (needs a data source such as Natural Earth); a Cycles "sky + bounce" bake for the temple's and palaces' courts if they look too dark (Blender on the Mac's work folder); house-mes-m1 cut in Blender. bug-reports-and-reviews, roadmap, rendering-light, terrain-and-ground.
- Decisions from wave 8's interface work (2026-12-23), each the agent's choice: under 500 m over the ground the territories' colours and border lines go, even with «Territorios» switched on by hand (whole again from 2.5 km; a picked territory keeps its colour), because from a boat or a street the far hills stood in flat purple and yellow; and at the end of a step with travellers the camera now goes to them if it fell behind (watched on 2026-12-23 on Abrahán's step 2 and six steps of Pablo's first journey, one try each, a picture a second: it lands by them each time and no jump was seen; the PC was idle, so the camera never had to catch up there). Also not looked at: the island south of Neápolis is half washed grey, half dark green where a territory's border cuts it.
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
