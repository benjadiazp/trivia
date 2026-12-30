# Open map work: triage (2026-12-22)

> **Published 2026-12-29.** Main through `56ab977b` was deployed as
> `f583ac73`, then `7452f25c` as `e515700f`. Verified the served files.
> The subsequent [architecture cleanup](../estudio.md#map-code-organization)
> and [refactor checks](performance.md#map-refactor-december-29)
> are local. See the [viewer and timeline checks](ui.md#map-page-and-model-viewer-december-29).
> See the
> [terrain and Flood checks](performance.md#terrain-and-the-flood-after-wave-16-2026-12-29),
> [city changes and memory measurements](performance.md#city-changes-and-memory-on-slower-pcs-2026-12-29)
> and [video review](stories.md#reading-the-writing-in-babilonia-2026-12-29).
> **Second session, same day.** See [terrain, cities and camp](performance.md#terrain-cities-and-camp-on-december-29-second-session),
> [GPU counters](performance.md#repeated-visits-december-29),
> [4K and playback](performance.md#full-resolution-and-playback-december-29),
> [new films](stories.md#the-flood-guilgal-and-the-crossing-to-siracusa-december-29),
> [portrait framing](stories.md#fitting-the-ark-on-a-phone-december-29)
> and [city symbols](performance.md#city-symbols-during-the-first-flight-december-29).
> A [shadow cleanup error](performance.md#settled-visits-and-the-shadow-caster-december-29)
> left two workers and a device running. Fixed and checked on two exits.
> The default settings showed a separate discrepancy in the Windows
> dedicated counter. The 1.5–2.3 s pause during Flood step 6 has not
> recurred. See the [follow-up measurements](performance.md#combined-follow-up-measurements-december-29)
> and [temple opening](stories.md#waiting-for-the-temple-court-december-29).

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

### Visual quality review, December 29

- The focus, the temple's floor and seats, the seated scenes, the standing
  poses, the baskets and four people's legs are done (December 29 and 30,
  stories.md). The rest of the [visual proposal](visual-quality-proposal.md)
  is open: the shade under the porticoes and the sun near the horizon.

### Camp

- Camp rows now come from the layout worker. Time a cold direct jump on a real phone. See the [Guilgal film](stories.md#the-flood-guilgal-and-the-crossing-to-siracusa-december-29). R39.

### Water

- What skipping the seabed's copy saves in time: it is made once a frame now, and not at all where no water can be seen (2026-12-23, water.md); counted, not timed (the GPU was busy). Time it on a quiet machine: Jerusalén's street, 31.7767 N 35.2335 E, 30 m off, 4° up, looking north from the south, year 30, `mapa.scene.debug().water.sightOn` false against true; `npm run bench:mapa`'s whole pass. Not measured on an Apple GPU. S. `webgpu/water.ts`, `webgpu/waterSeen.ts`.
- The wake, after a third pass (2026-12-24, water.md). What a fresh look still found: in the storm the waves swallow it (the bow throws drops since wave 11); seen from afar in the calm (17 s of «Calma una tormenta») its arms break into even dashes; from straight above it is three streaks with too little between them. S-M. `webgpu/wakes.ts`.
- The profiler times the whole pass on every machine since 2026-12-23. The Mac's baseline (`bench/baseline.json`) holds the old, shorter GPU times: against it every view with water will look slower. Save it again on the Mac before comparing. S. `scripts/bench-map.mjs`.
- The sail’s dark wedge is fixed at the mast (December 29, water.md). Review the coarser levels from other angles.
- Far cards show no dew and people's cards no snow: the far-card material is at WebGPU's limit of 16 varyings. Dew near the ground is done (2026-12-23). S each.

### Weather

- (Nothing open.)

### Post-processing and shadows

- [Terrain remains visible on the first approach](performance.md#two-gaps-in-the-terrain-on-first-approach-december-29) with shadows, including lotes. Profile the remaining 545–628 ms near-view frame. Recheck other flight paths under shadows before changing the default.
- The shadow pieces' bounds (`castPieces.ts`) are fixed when made, while `regroundWall` moves a far town's wall: harmless today (a town near the camera is built again), wrong if that changes. 2026-12-22. S.
- Raymarched volumetric clouds in the storm cells (quarter resolution inside `weatherUniforms.wCell`, own switch). R46, post-processing. L. Not started in wave 2 (2026-12-22): no time left, and no way to hold it to the budget on a busy GPU. `webgpu/post.ts`, `webgpu/weather.ts`.
- Shadows, the owner's call: each shadow map now draws only what falls in it (rendering-light, "Shadows: less to draw"). Left: measure `?sombras=1` against `?sombras=0` on the M5 and on a quiet PC (no clean timing exists; five agents shared the GPU), try `?sombraslejos=512` there, then decide the default. R43. S. none (measure, decide). Measured on the quiet PC, 2026-12-23 (GTX 1080 Ti, 1470×745, medians of 3 uncapped runs, `--ablate sombras=1`): 1 km 5.5 -> 6.8 ms (p95 6.0 -> 7.7), street 5.7 -> 6.4 (p95 6.2 -> 7.7), storm 5.2 -> 5.7; 50-130 MB more GPU memory. Still to do: the same on the M5, and `?sombraslejos=512`.
- With shadow maps on, what is drawn as a flat card casts nothing, and the contact shadow is off too: a watchman's booth ~100 m away stands on nothing (`p-booth.png` in bench/results/post-shadows/). Giving cards a light caster adds draws to the far maps: weigh it after the shadows' cost is measured. Found in wave 2 (2026-12-22). S. `webgpu/models.ts`.

### Terrain, ground and roads

- Jerusalén at 3840×2160, 100% render scale (December 29). Quiet fixed 12.16 ms GPU at 77.3 fps. Automatic 12.8 ms at 60.1 fps. Storm fixed 12.71–12.86 ms in the latest runs. See [combined measurements](performance.md#combined-follow-up-measurements-december-29). Still open are consistent 12.5 ms in storms, the first flight on low-end PCs, and the value of a lighting cache.
- The old wave-13 breakdown of 7 ms for ground is historical. Remeasure the cost of lighting, noise and soil with the explicit gradients, array textures and town interior shortcut of December 29. Keep anisotropy and compare the same pixels in the same tab. `webgpu/ground.ts`.
- Low over the Mar de Galilea the far shore is drawn twice, in the view and in the water's mirror: 42 terrain draws and 29 batched, and 26 far towns' meshes (a reviewer's count, 2026-12-25; its time not measured). Leave the far towns, or the coarse terrain's detail, out of the mirror. S-M. `webgpu/reflections.ts`.
- The far land's lift from low works out the camera's height for every pixel: a uniform a frame, tested first, would skip it from above. S, small. `webgpu/ground.ts` (`fromLow`).
- The far land's lift from low is applied before the photo's painted relief is divided out, so dark far hills come out brighter on their south-east slopes (1.26-1.43 times; the same before wave 13: performance.md, the main session's check of the ground's shader, 2026-12-25). S. `webgpu/ground.ts`.
- Opening still has long tasks on slow devices. [The 222 ms measurement included startup](performance.md#after-publishing-december-29). After splitting model placement, profile uploads and the time spent preparing draw objects and laying fields on a physical slow PC. `scene.ts`, `webgpu/models.ts`.
- Zoomed out from Jerusalén to 200 km, some far towns rest up to ~4 km (at the relief of far, 7 times the real heights) off the ground after their tiles are let go; the same before 2026-12-23's work, and too small to see in a picture from there. S-M. `towns.ts` `late`, `terrain.ts`.
- «lotes» terrain batches: [geometry grows once per update](performance.md#fewer-terrain-buffer-copies-december-29). Still open are growing texture arrays in place and 16-bit indices per level (`mapas` is the default; `lotes` opt-in). R30, PA #12b. M. `terrainBatch.ts`.
- The Pharos stands on a wide sand cape: the terrain has no Pharos island, and Alejandría lies outside the fine, ultra and detail maps, so a pad can't make one; the sea would have to be cut into the wide map. R21. M. `scripts/build-terrain.mjs` (rerun by hand).
- The Black Sea's coast has a ruler-straight green seam with a corner, seen from ~300 km: it is the edge of an empire's traced shape (Roma's there is some 30 points that cut across the coast), and beyond it the land lacks the empire's tint. Not the terrain. Filling the strips up to the sea by code was tried and left out: it reached up to 90 km and added coast the source doesn't show (the Adriatic for Grecia). Trace that coast finer, the owner's call. 2026-12-23. S-M. `scripts/territories/`, `territories.json`.
- The rivers are still wider than life: the Jordán 484 m (it was 968), the Nilo about 850 m (about its real width). The fine tiles draw it at 484, but the detailed map beyond them can't draw one under 545 m, so the narrower the Jordán, the more its bank jumps where the fine tiles end. To go on: draw the bank from the river's line instead of from the kinds. The baptism's place (`stages.ts`) moves with it. 2026-12-23. M. `terrain.ts` (`RIVER_METRES`).
- At some openings the console shows "Async render pipeline creation failed (MeshStandardNodeMaterial_136): Binding doesn't exist". Openings with it, 2026-12-22: main 1 of 11, the terrain branch 7 of 15, the same branch without its new looks 1 of 6. So the looks are not needed for it; whether the branch makes it more frequent is open. Nothing was seen missing; which material it is was not found. S-M. `webgpu/index.ts`, `webgpu/asyncPipelines.ts`. The bench agent saw a second wording the same day, in the storm and at 1 km: "Binding type in the shader doesn't match the layout" (`MeshStandardNodeMaterial`). The main session saw neither in 4 openings of clear-weather Jerusalén. Not seen in 15 more openings on 2026-12-23 (Pablo's step 6 at tablet size, after 5ae219f; card at 17-75 %, 5 to 10.5 of 11 GB): no code changed.

### Towns and buildings

- The walker's nudge after a rebuild (`setDown`, wave 16) puts him on the nearest free place within 1.5 m without checking that it leads to a street: no walker ended in a closed pocket in 27 runs of 1,500, but the code does not rule it out; one at Jericó still went 4 m to a street though he could walk out. S. `walk.ts`.
- "Draw with an index count of 0" in the console after a tab has shown Rabá and then Jerusalén from near by (also in tabs through Capernaúm, Babilonia 539 a.E.C. or Jerusalén 1000 a.E.C.): seen on the build before the eleventh round too, so not from it. Not traced; nothing seen missing. 2026-12-24. S.
- Hill towns after the twelfth round (towns-and-buildings.md, 2026-12-24). Two fresh viewers: Rabá "partly, closer to no" and then "no", Jerusalén "partly" twice. Black gaps by the city wall in one of its pictures were not looked into. Left: too sparse, houses apart on bare earth with no shared walls, lanes or courtyards (a denser plan, which costs frames and arrival); the red-roofed `house-cla-m1` is still the commonest at Rabá and looks like an Italian apartment house, its roof with a sunken hole (a narrow eastern house, a model); some paths stop short of their street or steps; terraces and stairs still look set on the slope; weak shade under them. The share of local houses in Greek towns (half) is a guess. M-L. `townPlan.ts`, `townSlopes.ts`, `townStreets.ts`, `townYards.ts`.
- Rabá from close: the 95th percentile of the frames was 70.5 and 71.5 ms against main's 48.5 and 49.6 on a very busy PC, with the GPU's median no higher (2026-12-25, towns-and-buildings.md, twelfth round). To time again on a quiet PC.
- Jerusalén's south slope: "the emptiest one" of eight pictures to a fresh viewer, 2026-12-24: the same two-storey house again and again, facing one way, with small vine rows too bright. The slab, the lone barrel and the shed were mended in the twelfth round. M. `townPlan.ts`, `townYards.ts`.
- A layout system that places pads and props along the painted streets (owner's idea). terrain-and-ground. L. `townBuild.ts`. Design note: towns-and-buildings, 2026-12-23.
- No model is a Greek soldier: Greek towns before Rome have an unarmed watchman (`greek-man`) at the gates. A model needs Meshy credits. 2026-12-23. S. `townPlan.ts` `guardOf`.
- From a fresh reviewer, 2026-12-23: Roma and Éfeso read as even carpets with no landmark in the view; the Greek houses' walls show torn black holes near by (the model). The three-storey blocks look too Roman for Derbe and for Atenas at -300 (its opinion, not researched). M-L.
- The great buildings once missing while the temple's model was drawn (seen once, before 19f203f): not seen again on 2026-12-23 in 18 openings at Jerusalén 30 E.C. (6 alone, 6 with a second map open, 6 during a build; other agents on the PC throughout). 16 were seen drawn as they came, one only in its last picture, and one could not be read (the picture was taken on a blank screen). Nothing in the page's console; the browser's own log, read in 3 more openings, had no pipeline error. Cause unproven. What is normal: on a busy PC the year's towns come 16-19 s after arriving (20-29 s during a build), and in 6 timed openings the buildings' mesh was in the scene 3-6 s before the temple's model was drawn. Look again only if it is seen. `towns.ts`, `webgpu/asyncPipelines.ts`.
- Babilonia's palace has three courts; the real five are from the excavations, no JW publication read gives a number: the owner decides. 2026-12-23. S. `monuments.ts`.
- Towns without a researched plan have houses only: Nínive no palace, temple or citadel; Bet-san, Rabá, Damasco and Samaria no temple, theatre or forum (Perspicacia «Decápolis» names theatres, temples and baths). Seen by a fresh reviewer, 2026-12-23. L. Research first; `towns.json` sites.
- Styles left open for want of a source: Gaza after Gabinio's rebuilding (Perspicacia: probably on another site), Tolemaida and Hamat as Greek cities. A town's changes go in `townSpec.mjs` `RESTYLED`. 2026-12-23. S.
- Not seen again on 2026-12-23: the 621 ms step at -1000 without the worker (three openings of main, two visits each: 105 ms at most, "towns jerusalen 2", which could be cut), and the `Line2NodeMaterial` error on the phone proxy (with and without `?memoria=baja`, four journeys each, read from the browser's log; a hook on `console.error` alone can miss it). S. Only if seen again.
- From a fresh reviewer of the towns near by, 2026-12-24: Mahanaim still has a fan of lanes by the market and houses far apart on tall pale bases; Jerusalén's long parallel yard walls look mechanical; in Capernaúm the grass left by the market has a hard edge. Pictures: bench/results/towns9/v2.jpg. S-M each. `townYards.ts`, `townPlan.ts`.
- After a year change the old town is held till the new one's fields are laid out: some 0.2-0.6 s more on a desktop, but 3.5-6 s more on the phone proxy (shown at 9.4-11.7 s, before 5.7-6.1 s, when its fields then took till after 13 s). Seen 2026-12-24. The latest [December 29 measurements](performance.md#combined-follow-up-measurements-december-29) at 4× CPU slowdown show 3.83 s from the fields request to the start of the handoff, down from 5.27 s in wave 36. Consider laying out the fields in a worker if slow devices still hit the timeout. M. `farmland.ts` `aheadSteps`, `frameWork.ts` `budget`.
- Doors' paths: wider than a 2.5 m street on the 1.71 m ring, and gone at once past 720 m. Give the painted way its true share of a texel and let it fade over the last ring instead of the cut at `texel < 2 * METER` (towns-and-buildings.md, thirteenth round). S. `roads.ts`, `webgpu/ground.ts`.
- A walker goes through the walls of shared courtyards (`blockedIn` passes over every footing, and those walls are footings). Making them solid was tried twice in wave 15 and taken back: cut at the doors they read as loose stubs (4,135 courtyards got a second opening), and opened only for the walker he got in behind the wall and stuck fast (33 of 462 walks to such doors at Belén). The walls run nearer to the doors than a body is wide, so it needs the layout to leave a gate before each door, which moves walls. Three courtyards have no way in at all: Hazor (-1000, -539) at 3.46368, -11.31550 and Laquis (30) at -3.29807, 4.85156. M. `townBuild.ts`, `townYards.ts`, `townQueries.ts`.
- Streets with a spot too tight for a walker: 20 of 35,555 in four years, 18 at a city wall, one at a great building or gate, one not explained (Babilonia 5, Jerusalén 3 at 30 E.C.). 45 street points of 1.2 million lie in something that stops him (26 city wall, 14 great building or gate, 5 blocks; «Caminar aquí» passes them over). Laying the way through the wall with its gate moves streets. S. `townBuild.ts`, `cityWalls.ts`.
- Babilonia -539: the city wall's opening is 9 m east of the Ishtar gate's arch, so the main street passes beside the arch. The plan has a wall corner exactly at the gate (a turn of 2 degrees) and `slideOffCorner` moves the opening off any corner, however slight. Leaving corners under 3.4 degrees alone puts it on the axis (walks through the arch 142 of 147, 11 now), but every house and street of the town is laid anew (15,545 houses to 15,655, 1,402 streets to 1,354), and the rule serves every walled town. Tried in a copy only; the owner decides. S to change, M to check. `cityWalls.ts`, `towns.json`.
- A walker can still drop off a terrace into a slot he cannot leave: one walk of some 350 at Rabá (-1000), at 6.90822, 0.49646 (2.2 m down, between the terrace and the back of a house; main has one at 6.88092, 0.49116). `pit` in `walk.ts` looks for a way half a metre on and misses these. S. `walk.ts`.
- Doors high up with no way down (fourteenth round): of 13,531 doors that need steps 353 are bare and 309 have only a stone landing; 176 of these stand 1.5 m or more up (84 bare, 92 on a landing; 7 and 56 of them with 3 m open before them). A landing's block is up to 2.5 m high and reads as a pillar, and no walker can climb it (its top is over the 0.55 m step). The highest bare one with room: Azecá (-1000) at -2.47668, 3.32648, 1.83 m. What would fix it: one lower step before a landing; the rest need the houses farther apart, which moves them. M. `townDoors.ts`, `townSlopes.ts`.
- Across 24,367 flights, 760 still reach over 40 cm into a street, down from 2,068 under the same sampler. See [the comparison](towns-and-buildings.md#flights-clear-of-a-street-december-29). `townDoors.ts`, `townYards.ts`.
- Some 5,700 doors of the steep quarters have no path to a street (6,320 on main; 888 of them have a wall or a house right before each way to begin): `pathSteps` tries only a straight way and one round a single corner. A way found on a grid might reach more. M. `townStreets.ts`.

### People and crowds

- `models.slotsCheck()` read `place` 84 to 230 just after a tap in «Calma una tormenta» in 4 of 5 openings of the water agent's build (wave 10), 0 by the next sample in all but one; never in 4 openings of the build before. Not seen by the main session on the merged build (two openings, six taps, some 60 samples, all 0), nor by the agent once it patched the check to name the copies. Open: a read taken between the page moving the boats' people and the GPU's copy, or a real slip of a frame. `stale` and every other count were always 0. 2026-12-24. S. `webgpu/models.ts` `slotsCheck`, `tales.ts`.
- Far travellers are placed again only once they have moved half a pixel (wave 9, to make less garbage): nobody has looked at them in a narrow-angle filmed shot, where the step could show. 2026-12-24. S. `travel.ts`.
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

- The picture's scale (performance.md, "The picture's scale, wave 13", 2026-12-25): in a wide view (80 km) the ground's dark facets go or come in one frame when the scale changes (seen at 1 to 0.6), because some detail is chosen by a pixel's size; fade it, or choose it by the canvas's pixels. S-M. `webgpu/ground.ts`.
- A filmed step can regain sharpness at a hard cut after sustained headroom (December 29). Review this on Apple devices and a fast-refresh display. `pictureScale.ts`, `cinema.ts`.
- The same, without GPU times (Safari, Firefox; not this PC): a slow desktop can settle near 30 fps at a large size where the old rule gave 46-58 (3+48 ms and the like in the model), and a processor-bound place followed by a flight to a light one stays at full size and 30 fps: the frame it could not shorten (`held`) is kept. Two mends were tried and withdrawn (performance.md, the main session's check, 2026-12-25): both left a 30 Hz screen at half size for good after a flight or a busy opening. Needs a way out of the smallest size that compares the frame one step up. M. `pictureScale.ts`.
- The picture scale now discards GPU samples from before a pause. Profile a sustained overload during a filmed step and the fallback on a device with no timestamps. December 29, `pictureScale.ts`.
- The same: see the rule on Safari, Firefox and a Mac (no GPU time, or a coarse one) and on a 120 or 144 Hz screen: only simulated. S. owner's devices.
- Repeated visits on the PC (December 29). [Four settled visits](performance.md#settled-visits-and-the-shadow-caster-december-29) showed no live map resources after leaving in the default configuration. Continue tracking the GPU process working set over longer runs. Exercise `--verify-exit` with shadows on as well. `scripts/bench-map/visits.mjs`.
- Leaving on an iPhone or iPad: Safari keeps pages for Back too, and nobody saw whether a `BroadcastChannel` message drops them there. Reload the map 4-8 times on the device and watch whether it slows or the page is closed. S. owner's device.
- The Mac's saved baselines' street rows (`jerusalen-calle` and the 9 h one) were taken from the old, higher pose: save them again on the Mac (`--compare` refuses those rows since 2026-12-23). S. bench.
- Waves 6 and 7 together cost a frame at most about half a millisecond, measured 2026-12-23 on a quiet PC (GTX 1080 Ti, uncapped, `--url` f412ed7 `--against` main, three pairs; the first pair ran beside other programs and is left out, bench/results/2026-12-23T2053-a0e8150 and T2136-a21a774). Mean frame, main less the build before, in the two clean pairs: Jerusalén at 1 km 0 and +0.6 ms (of 5.0), its street 0 and 0 (5.1; main draws 3.8 M triangles there against 4.4 M, the same pose), the Mediterranean +0.5 and 0 (2.9), the storm +0.3 and +0.4 (5.3), Galilea +0.2 and +0.5 (5.9 and 4.6), the story -0.1 and -0.2 (3.5). GPU ms is not comparable between them (main times the whole pass). Not split between the two waves: nothing is near 1 ms. Not measured: the Mac, phones.
- Wave 8 costs no frame time: measured 2026-12-24 on the PC (uncapped, `--url` main 5a909d7 `--against` 045d603, two pairs of six scenes, most runs marked noisy: Nielo's probes ran beside them), the mean frame of the old build less main's was +1.1 and +0.5 ms at Jerusalén 1 km, 0 and -0.1 in the street, +0.4 and -0.1 over the Mediterranean, +0.3 and +0.6 in the storm, +0.8 and -0.1 in Galilea, +0.8 and +0.9 in the story step; main draws 1.0-2.0 M fewer triangles in every scene (2.8 against 3.9 M at 1 km). Same pose in both (street: 68 m, the same four heights). `bench/results/2026-12-24T0226-5a909d7.{json,md}`. A quiet run is still owed.
- Year tools now wait for the towns (2026-12-29). The perf tools note the load only before and after (`machine.mjs` `watchOthers` is used by the scenarios alone). performance (2026-12-23, the tools). S. `scripts/bench-map/`.
- Row 6's hill test extended to whole towns, fields and plant groups (fewer render objects). R6, PA #15. M. `scene.ts`, `webgpu/models.ts`.
- #22: GPU-driven indirect draws for town blocks (measure their draw share first). PA #22. L. `towns.ts`, `webgpu/blocks.ts`.
- Package 0 step 8: defer out-of-view work until idle (towns past 15 km, far ecology tiles, the creation chunk's prefetch). PA package 0. M. `scene.ts`, `towns.ts`, `ecology.ts`.
- The street makes 27 MB of garbage a second at 57 frames (was 33; `heap.mjs --calle`; the target was 0.5, which had been set against growth of 3-14 MB/s read another way). No one source is large any more: three's own attribute updates 2.5 and more in its render objects, the travellers 1.9, the names 1.6 (`placeLabels`), the ground's samples 1.1 and `groundOf`, the planting's stamps 0.9, the towns' `surfaceAt` and `stepWalkers` 0.7 each. Math.hypot seems to make garbage of its numbers where it is asked thousands of times (inferred from the travellers). performance (2026-12-24). S each.
- Memory for phones: list the 439 MB of textures from three's `Textures` data, then the crowds (39 MB a town), `surfaceAt` grids, terrain geometries. performance ("The heap leak"). M. `memory.ts`.
- During opening, profile the remaining long steps after `scene.ts` pauses and `mixamo.ts` clip baking on a real phone. The PC measurements in performance.md cover depth and grass. `--first-minute --timers`.
- Measure the journey lines' saved memory (~47 MB at 2×, read from three's code only). PA package 4. S. none.
- Stand-in textures: three more had no filter while the real ones are filtered (`neutral` in `masonry.ts`, whose atlas arrives at any moment; the fields' `empty` in `farmland.ts`; `placeholder` in `webgpu/common.ts`, the sky's clouds). All three are filtered now (2026-12-23), as the wakes', the wadis' and the light probes' already were; the roads' masks are read texel by texel on purpose, and the mirror's is a render target (filtered). Left: a check that refuses a new stand-in whose filter differs from its real texture. S. `scripts/`.
- Wave 5's frame cost, measured 2026-12-23 against the build before it (3b495fd; `bench/results/w5-before.json`, 21 quiet runs, uncapped): Jerusalén at 1 km 4.5 to 4.6 ms, Babilonia 539 4.2 to 4.2, the storm 5.1 to 5.2, the story 3.3 to 3.5 (medians of 3, some of the merged build's runs with other programs on the GPU); the street 4.3 to 4.3 and the Mediterranean 2.8 to 2.9 in the one quiet run each. Galilea may be 1.5 ms slower and is not settled: 5.0 before; after, 6.5 in the one run the bench called quiet, then 5.0 and 9.1 with the owner's own programs on the GPU (a game at 35-96 %), as were all of a second run, and a paired run that the bench refused at 94 %. What the view draws did not grow (same camera: 173 draws and 3.97 M triangles before, 174 and 3.72 M after), so if it is real it is in a shader (the lake's waves, the shore's paint, the scud). Measure `galilea` again, 3b495fd against the merged build in turns, when `nvidia-smi` shows the GPU idle. S. bench.
- «La mujer samaritana» (Sicar) draws 4.2-4.8 M triangles in 194-248 draws (was 6.8-7.2): the largest part left is its olives and vines at the middle level, some 0.9 M each. Their lightest level can't come nearer as it is: the olive's is paler than the middle one (a step seen at 500 m today) and the vine's thinner. Mend those two levels, then give them the palms' limits (`PALM_LEVELS`): about 3 M. S-M. `scripts/import-models.mjs`, `models.ts`.
- The frame that opens «La caída de Babilonia» was 196-249 ms with `--hitch` (2026-12-23). With another probe, on a page settled at Jerusalén (stories.md, "The first seconds, wave 11"): 172, 172, 203, 181 ms on main, 134, 150, 147, 149 since the near roads are gathered over several frames. No pipeline was made in it there. The profile shows the page's own work, all asked for by the cut: the frame's render calls (41-70 ms), workplaces looked for in ecology tiles nobody had read (`countryside.ts` `townCrews`, 28-36), the sky (10), the river (10), fields and water (6 each). The workplaces are looked for in steps since wave 12, and the feast is laid a table a frame. How much shorter that makes the frame is not known: on a PC with the GPU at 98 % no page settled (stories.md, "The first seconds, wave 12"); measure on a quiet one. A cut to Getsemaní: 58-118 ms in either build, no one cause. 2026-12-24. M. `sky.ts`.
- Opening or stepping a story still draws frames of 60-90 ms, now and then 120 (2026-12-24, settled page, GTX 1080 Ti; was 100-150). Named by the profile besides the row above, left: the garbage collector (26-30), a new year's towns (`towns.ts` `setYear`, 17-37), one step of the ground again after finer tiles (`scene.ts` `regroundSteps`, 39-52 on a busy PC). The garments (sewn over frames, in half the time) and Babilonia's feast are mended (wave 12). The first card for a person takes ~89 ms (wave 1, not looked at again). M. `towns.ts`, `scene.ts`.
- The Guilgal zoom from 2.5 to 9 km was filmed on December 29. No missing band seen at 6 km. Check distant moiré on the TV. R39.
- The building work held while shaders compile (frameWork.ts `hold`) leaves ground changes queued for 10-20 s on a busy GPU. The towns' lost reground is fixed (scene.ts `regroundSteps`, 2026-12-22); The other tasks in scene.ts that are cancelled and queued again (after towns, borders, cities, prefetch) were read the same day: each takes the newest whole state, so none loses a change. What is left: the wait itself, for work that draws. M.

### Stories

- Cine: React's part is done (one model list a frame); frames of 94-150 ms remained when a story opens, changes step or enters Cine, from the map's own drawing. The roads' share (17-29 ms a cut) is gone since 2026-12-24; the rest is in the two rows on long frames under "Occlusion and performance". Entering Cine itself was not measured again. ui (2026-12-23). M. `scene.ts`, `story.ts`.
- Shots for more steps (stories.md, "Staged moments, wave 10"): still bare: the demons and the pigs (no pig model); Jacob at Mahanaim and Penuel (no angel model or way agreed to show one, no wrestling clip). S each. `src/data/tableaux.json`, `src/data/journeys.json`.
- Weak in the stories' pictures (2026-12-23, after wave 8). Need a model: Lázaro's hem; a clip with both arms raised (Moisés at Amalec lifts one, with the staff, and stands where Éxodo 17:12 has him sit); an embrace (José and Jacob only stand face to face); a wagon (Génesis 46:5). Can be staged: Caná's faint shadows (everybody's there, the light is diffuse). A fresh viewer's list, left: the dry bed of the two brooks shows before the water comes; Jacob does not look 130; the boy Jesús' sash reads as a sword from behind. M. `stages.ts`, `tableau.ts`. One picture of a first showing had the hull cut at the top at ~8 s, not seen again. A second fresh viewer (2026-12-24, stories.md, "Staged moments, wave 10"), left, worst first: at Amalec Moisés' held-up hands are never seen and the lines in the valley stand rather than fight; Lázaro in close-up; Benjamín in the woman's arms reads as a jug; Belsasar small and dark; the crowd at Nazaret is not angry (no such clip); flames against a bright sky turn into white patches (`webgpu/vfx.ts`); Cesarea has no port; red-orange smears on the grass at Puteoli; the stacked jars look like brick towers in Mamré, Sarepta, Hebrón and Nínive (elsewhere they are `+amphorae` now); two yellow stacks stand at the right of Abrán's altar.
- After a cut the empty draws sleep again after two read-backs (some 0.4 s, not 2 s; stories.md, wave 12, second round). To measure on a quiet PC: the frame time it saves on the lake step. To look for: a kind the step did not ask for (a tree, a house) that comes into the picture 0.4-2 s after a cut now comes a read-back late. 2026-12-25. S. `webgpu/models.ts`.
- A stand-in seen only in reflection now requests its own draw. Find a repeatable case where the mirror sees it alone to compare read-backs. December 29, `webgpu/models.ts`.
- The reflection mask now matches the models reflected. No change in the number of non-reflected draws awake in three views of Galilea. Look for a measurable case from a low shore. December 29, `webgpu/models.ts`.
- Pausing in a town now clears ambient smoke and comes to rest within 1.5 s in two PC runs (December 29, performance.md). Wide views can take 3–3.7 s to rest because later arrivals restart the settling frames. `scene.ts`, `webgpu/post.ts`.
- Creation now rests with animation off (December 29). Check the edges of the atlas on a tablet. `creation.ts`.
- A mend during a year change can show a near town in the new year beside a neighbour in the old one. S. `towns.ts`.
- On a fresh page, [«En el templo a los 12 años»](stories.md#waiting-for-the-temple-court-december-29) now holds the opening shot until the court arrives. The hillside is visible under a loading notice meanwhile. Check the 20 s fallback on a real phone and consider prefetching the court alone. `story.ts`, `towns.ts`.
- From the outside review of recorded clips (2026-12-24, [outside-review.md](outside-review.md)): the rows below that say "review12". All were recorded from `main` at 9742a86 on the owner's PC while other agents used it, 1280x720, each step opened a second time (warm) unless it says otherwise; "3 of 3" is plays. Seconds are since the step was opened; frames in the main folder's `bench/results/review12/`. The steps marked (water) are in the hands of the water stories' agent: look at its branch first. The files named are a guess: no cause was looked for.
  - Mira (`pablo-roma` 2) opened warm: the ships are not there at 0.3 s and are at 0.6 s, 3 of 3 (2026-12-25; the lake, the baptism and Cauda are whole at 0.3 s, so the ~2 s of the review are gone). `jesus` 3: a bare hill at 0.6 s, the court by 2 s, the people between 3 and 4 s (1 play looked at to the end). S-M. `story.ts`.
  - Cauda, 1.6-3 s: in 1 of 3 plays of `main` a swell between the camera and the ship covers all but the yard, and for a moment the sea's floor shows (stories15/`pablo-roma-6-open-before-p3.jpg`). Not in the 3 plays after the foam's fix, but the sea differs each time: not known to be cured. S. `journeys.json` (the first shot higher).
  - `jesus` 3 opened at once, on a fresh page and a busy PC, 3 of 3: a bare hill until 8.8, 13 and ~17 s, against the 4.7-6.4 s of the row «On a fresh page the temple's people» (`temple-play*.jpg`). M.
  - To confirm in a playing clip (December 30, stories.md, "Staging faults"): the straight edge of the hills' reflection in `jesus` 10 at 1-3.7 s and the white faces in `gabaon` 3 at 10.8 s were not in the paused pictures. S.
  - The same, only some plays: two teachers in white vanish at 10.4 s and are back at 10.6, just after everybody appeared (1 play; in the other two cold ones nobody was there yet, and not in two warm ones). S. `models.ts`. Seen close (9-10.3 s, same play) the white teacher's robe is in broken sheets; whole in the warm ones.
  - Robed townspeople in the clip `pull` (bent low) still have their mantles drawn out into spikes; at Cauda sailors do the hauling now, so no filmed step is known to show it. S-M. `webgpu/garments.ts`.
  - `jesus` 10, 13 s: Jesús' robe and cloak have jagged edges near by (a stepped slit, corners cut off, a grey patch at the shoulder: stories15/`calma-after-13s.jpg`). There before wave 15; its cause was not traced, and it looks like the model's own. M. The `jesus` model, `webgpu/garments.ts`.
  - Small: as `jesus` 10 opens, the stretcher of the step before is gone from under the young man for a moment (0.1 s, `calma-stretcher.jpg`): the old step's things go a frame before the camera cuts. S. Not settled: whether Jonás passes through the rail at 11.6 s (`jonas-rail.jpg`). (The seated legs in `jesus` 3 did sink into the floor: fixed December 29, towns-and-buildings.md.)
  - A clip of sitting on the ground, for `cinco-mil` and `cana`: they use the chair's pose let down 40 cm, and close up bare knees show cut by the ground (stories.md, December 29). M.
  - `jesus-nino` is Juan's bearded model recoloured: Jesús at 12 has a beard. Needs a model of a boy. M. `aliases.json`.
  - `levite-priest`'s robe tears into sheets in `sit` (skin weights); it only stands for now. M.
  - Flood follow-up, December 29. The summit, family roles, rain coordinates, residual lightning and timeline navigation have changed. Watch for an in-play stall in step 6 with `--hitch flood-cold,flood --display 1920x1080@1 --profile --secs 26`. [Phone proxy](stories.md#phone-proxy-early-and-late-jumps-to-ararat-december-29) first picture 2.24 s on startup, 16 ms on a settled page. [Closing the story now shows Ararat](stories.md#leaving-the-landing-scene-december-29). The lions still need a lioness. See [stories](stories.md#the-flood-guilgal-and-the-crossing-to-siracusa-december-29).
- An opening that never starts: what is left (cause, fix and numbers: performance.md, "An opening that never starts"). A page script that failed to arrive stopped Next for good, in silence. Fixed 2026-12-24: `public/sw.js` no longer fails a file whose copy can't be written (storage full: stuck 4 of 4 before, 0 of 4 after), every page asks again for a script that failed (`src/app/ScriptRetry.tsx`), and the map says so and offers to reload if it still can't start (`StartLimit.tsx`). Not known: why Chrome sometimes loses answers the service worker gave (2 of 2,055 openings that day), and whether a visitor's browser does it. The comment at `gpuChoice` (scene.ts) blames the GPU for the same symptom in older benchmarks: likely this instead. The wave 11 agent's model file that failed once with `net::ERR_FAILED` may be the same loss; the retry covers page scripts only. S.
- The owner's call (stories.md, "Accounts staged"): the seven graded steps; the Hebrew and Latin wording of the title on the stake; the empty stake; the dove; the stairway's look. 2026-12-23. S. `journeys.json`, `stages.ts`.
- The Flood family has tags but shares generic models. A lioness and other females are missing. Up close the fire still has loose petals and logs that do not char. Improve the springs on a close view. `flood.ts`, `webgpu/flood.ts`.

### UI

- Every opening logs «CopyExternalImageToTexture(): Browser fails extracting valid resource» once or twice, 8-16 s after it, in the build before wave 9 too: some picture never reaches the card, and nothing missing was noticed. Not looked into (it is Chrome's own message, so a hook on `console.warn` doesn't see it). 2026-12-24. S.
- One touch in a filmed shot loses it: a tap or click on a person or the ground, while it plays or after, flies the camera out to the user's own view, often the whole region (Amalec: from 5-7 m to 664 km). It is on purpose (`cinema.ts`, "restore"). The person's card opens at every size since 2026-12-24. The owner's call: the three choices and what each costs are in ui.md, "Touching the map". S-M. `cinema.ts`, `scene.ts`.
- Seen on a loaded PC, cause unknown: at Pablo's step 6 on a tablet the whole land was plain cream, with no texture, roads or borders (twice; not in four later runs, nor in three openings of the merged build by the main session). ui (2026-12-23). S. `webgpu/ground.ts`, `story.ts`. Likely the pipeline that failed for good (performance.md, 2026-12-23): the picture shows the sea, the names and the route over the clear colour, so the ground was not drawn; its shader reads the light probes' arrays (`giGround`), whose stand-ins were the cause, and both sightings were before that fix (5ae219f). The ground's other late texture, the fields' mask, had the same kind of stand-in, filtered since the same day. Close this row if it is not seen again. The missing person tags seen with it had their own cause, fixed (`Inspector.tsx`: a story opened before `people.json` arrived had its people remembered as nobody). Seen again? In the ui5 walk, Galilea from 40 km (30 E.C.) was washed pale by haze and low cloud, drifting, with an empty console, in the old build too: weather, not this. Tried again the same day: not seen in 15 openings at tablet size (820×1180 at 2×), six of them slow (14 s and more to open), card at 5 to 10.5 of 11 GB; no code changed for it. Again on 2026-12-24 with a second, small map turning on the same card: not seen in 15 openings (each picture's land measured), but they opened in 2 s, so the card was only lightly loaded. With two 4K-sized maps and the other agents' runs beside it (card at 99 %, 8-10 of 11 GB) 11 of 12 openings had no map at all after 90 s; what the page said then was not read.
- The map's second opening in a page, once measured slow after wave 6: NOT seen again, cause not found, no code changed (2026-12-23). The report: 038d735 showed Jerusalén 80 and 101 s after the flight (30 s on a first opening), with a frame of 8.1 s; f412ed7 took 30 s. Measured again the same afternoon with the same script (year 30, `flyTo(["jerusalen"], { distance: 0.045 })`), builds in turns: second and later openings on main (b13663c) 25, 30, 25, 25, 30, 30, 40, 30 s; on f412ed7 30, 40, 40 s; first openings 25-30 s and 30-35 s; worst frame of any run 0.9 s. What was ruled out in those runs: shader and pipeline counts are alike on both openings, the first scene's town, plant, paint and masonry workers are stopped, three's GPU memory stays at 1.3 GB over four openings, no `warmStalls`. What does stretch the wait at 37 draws, on both builds: another program on the card (GPU tests of another project came and went with up to 7 GB of its 11; the 40 s runs all fell in them, and one opening dropped to 9-17 fps as the card's memory read 10.9 of 11.3 GB). The one reading beside the slow runs points the same way: the card's memory read 4.9 GB before the series and 9.9 of 11 GB while the 101 s opening ran (`nvidia-smi`, the main session), so a full card is the likely cause of those too, not the wave. If it comes back, log `nvidia-smi` memory and Windows' `GPU Process Memory` counters beside the run before looking at the code. S.

## B: data and content (JW-library research)

What was done, and every fact the owner should review:
`plans/places-assessment.md`, "Applied".

- The map's narration is complete as of 2026-12-23: the 118 missing lines were recorded on the PC with the owner's yes (246 of 246; 7,295 credits). A step or event whose `title` or `text` changes, and any new one, needs its clip again: `npm run voice -- --game mapa --dry-run` gives the count. The owner had not read the new texts before recording.
- Regions of Acts not named on the map yet (assessment §2, tier 3). Its towns are done (2026-12-22); Peor and Pitom have no known site, Tarsis is off the map.
- Territories' gaps, no source for a line: Saúl's borders, Simeón's and Leví's shapes, Judea/Samaria/Idumea, the Decápolis (both already named on the map), Cilicia, Chipre, Creta, Egipto as provinces, satrapies, the Assyrian and Babylonian provinces. terrain-and-ground ("Territories by era").
- Babilonia's Hanging Gardens: named in the palace's card, not drawn (their site isn't sure).
- The moments on water, left (2026-12-24, stories.md, "The moments on water, wave 12"). Need a model: a broken hull and men on planks, a viper. Can be done: the ropes at Cauda look like stiff poles in the men's hands; Cnido's headwind shows only a little and no Cnido is seen; nobody steps ashore at Regio; the sailors don't react when the fish takes Jonás; the skiff hoisted in at Cauda; rain rings on decks and hulls (`webgpu/weather.ts`); a model, a hull or Jesús, gone for a moment as it changes level of detail (`webgpu/models.ts`; cause in stories.md, "second round"). S-M. `tales.ts`, `voyage.ts`, `journeys.json`.
- Stories to make, researched in `plans/research/stories/`: Babel, Sodoma, the seventh plague's hail, Samuel's thunder, Jerusalén 607, Pablo's shipwreck as it happens (the ship aground stands whole off the beach at Malta since wave 11; a broken hull, the men on planks and the viper need models). Jonás's plant and the east wind (Jon 4:8): not researched.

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
- Decision from wave 10 (2026-12-24): after a year change the old town now stays until the new one's fields are ready, so nothing stands on last year's fields or on bare land. On the phone proxy that shows the new town at 9.4-11.7 s instead of 5.7-6.6 s (the agent's own script, two tabs; not measured by the main session, nor on a real phone). The timeline now signals a slow update (2026-12-29). To swap sooner and accept wrong fields for a while, lower `FIELDS_WAIT_MS` in `towns.ts`.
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
  `layOut`, in shorter slices since December 29); (2) the towns' finishing step is spread over
  frames (`towns.ts` `finishSteps`) but not in the worker, and the full handoff
  needs another phone measurement after the December 29 changes; (3) writing in the world: only
  Belsasar's writing exists (`babylon.ts`, its own CanvasTexture), no
  general inscriptions or signs. All three are in bucket A above.
