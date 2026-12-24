# The countryside, plants and farmland

Moved verbatim from `plans/estudio.md` on 2026-12-22 (sections in their
original order; "below" and "above" in them may point to another file:
see the index "Moved sections" in `plans/estudio.md`).

### The countryside at work (2026-12-11, row 29)

`countryside.ts`, hooked into scene.ts by three marked lines (create, a
per-frame update beside the travellers', its copies in `pushModels`).
- **Who works where:** every parcel within ~1 km of the camera's target is
  asked what its crop needs this season (`WORK`, the season from
  `fieldUniforms.fieldSeason`, i.e. the weather's month); about a third of
  those in season are being worked, a hash of the parcel deciding, so the
  same parcels work every visit. Fallow parcels get a flock and its
  shepherd. Nearest first, up to the budget (420 copies, 120 on the low
  memory budget). Chosen again when the target moves ~250 m, the parcels
  change or the season changes; a crew that stays keeps its copies.
- **How:** every member's place is a pure function of the clock, in the
  parcel's own frame (along and across its rows), so nothing drifts: the
  ploughman behind his yoke walks the furrow and turns at the end, lane by
  lane, a sower behind; reapers creep along the rows in short steps (a
  stretch, a pause), binders follow, stooks (code, `sheaves`) appear over
  what is reaped; gleaners wander slowly; olive pickers and grape gatherers
  move from tree to tree and stand at each, a donkey waits; flocks drift
  round their shepherd. The threshing floors the towns keep (their spots,
  14 m) get two oxen treading round and a man winnowing, from the barley
  harvest to the end of summer. Outside walled towns, a lime kiln and a
  potter's yard (code, `lime-kiln`, `potter-yard`) with a man each, where
  no parcel is. On the Mar de Galilea, six fishing grounds off the north
  shore with a boat and two fishermen each; in the Lebanon, four logging
  sites with a stack of cedar logs (`cedar-logs`) and a yoke of oxen
  dragging a log (`cedar-log`) up and down.
- **Checked** (production build, ?webgpu, Belén 30 E.C. from ~500 m):
  Nisán 57 crews (reaping, gleaning, flocks, ploughing; 420 copies), Hesván
  ploughing and sowing everywhere (382), Ab the vintage (270).
- **Left:** only walk and idle clips, so nobody bends, swings a sickle or
  beats a tree (a library clip per kind would cost ~3 credits each, after
  rigging the models that lack one); the oxen and flocks glide (no animal
  rigs); no threshing seen at Belén (its town set down no floor that year);
  kiln smoke; smiths, tanners, quarries, farmsteads.
- **Second check (2026-12-11, after merging package 0's bench guard):**
  Jerusalén 30 E.C. 166-184 copies (reaping, gleaning, flocks); the
  Lebanon logging crew seen (oxen dragging a log among the cedars, 960
  a.E.C.). Personas off takes the model layer's CPU from 3.6 ms to 0.15 ms
  at a field by Jerusalén (the people and animals cost ~3.4 ms of frame
  CPU: a target for the performance agents). Not seen yet: the fishing
  boats (none chosen at Capernaúm from ~1 km: the lake test or the
  shore-town test is likely wrong), the potter's yard and lime kiln at
  Jerusalén (none chosen), threshing floors anywhere. The kiln, yard and
  log props keep the ground height they were placed on: not re-grounded
  when finer tiles arrive.
- **Third check (2026-12-11, seen through scripts/bench-map/perf/look.mjs):**
  - Threshing floors: none before because the default season (Nisán,
    0.45) fell just outside `season > 0.45`; now from 0.42. Seen at
    Jerusalén: two oxen treading round the floor, the winnower beside it.
  - Kiln and potter's yard: the spot 45-65 m out from the town was always in
    a field (Jerusalén's outskirts are all parcels). Now `freeSpot` tries
    rings round the town for open, fairly level ground off fields, roads,
    the gates' streets, the town's own spots and water; Jerusalén's potters
    toward the Hinnom (Jeremías 19:2). Seen: the round kiln with its man
    by a terrace of olives, the yard's shade on a slope south of the city.
  - Fishing boats: the fixed grounds were 1.4-2 km from Capernaúm, past the
    800 m town test, and one was on land. Now grounds are found on the Mar
    de Galilea (open water, 150 m from any shore) 0.5-1.5 km off each shore
    town of the year, three a town. Seen off Capernaúm: a boat with its two
    fishermen; lifted 0.6 m over the still level (its hull sank under the
    drawn waves).
  - Regrounding: the props move with the crews; `reground()` is in
    scene.ts regroundSteps (marked) and sets every copy on the new ground.
    A check of the ground at the view's target had regrounded everyone
    every frame (two loaded tiles answer a point a few centimetres apart):
    now only over half a metre.
  - Cost: each crew is moved every frame only while its people are over
    ~10 px tall, 15/s or 4/s smaller, once a second out of view; under
    ~3 px a crew's copies stand still as plain copies (moving again from
    6 px; a new set of copies at most every 1.5 s). Nothing allocated per
    frame. Measured (A/B in one page, Jerusalén 30 E.C. from 1 km, the
    profiler's parts averaged over 8 s): the countryside's own part is
    0.01-0.03 ms on the Mac and was 0.07 ms on the phone proxy; with the
    countryside alone off the model layer's part doesn't move (Mac 1.43 →
    1.46 ms, phone 1.85 → 2.05 ms), while all people off takes it to 0.2 ms
    (Mac) and 0.37 ms (phone). So the ~1.2 ms (Mac) / ~1.7 ms (phone) is
    the towns' crowds and the travellers in the model layer, not the
    countryside: the probe shows webgpu/models.ts `update` allocating ~22
    MB/s (clipState's array per moving copy per frame) and crowd.ts `step`
    ~11 MB/s. For package 1.
  - Left: the props are plain copies (a new ground reaches them with a new
    set of copies); the kiln's and yard's spot is found once per layout.

### Plants and farmland (2026-12-10)

The owner saw a square block of olive trees east of Jerusalén ("why are
the trees placed in a grid?") and fields like stickers. Placement is now one
system (research: ~/trivia-research-cache/research/vegetation.md):

- `ecology.ts`: fields any layer samples at a world point, worked out per
  500 m tile on a 50 m grid (bilinear, so no square steps): height, slope and
  its direction in metres from the ground's own mesh (finer when the fine
  tiles arrive: `refine()`), north-facing slopes, hollows at 150 m and 600 m
  (wadis), nearness to water, green and sand from the photo (bilinear), one
  moisture, and live: how near a town of the year is, the roads of the year.
- `vegetation.ts`: wild plants on a world lattice of 17 m cells, one hashed
  candidate each, kept by the density at its own point (blue-noise-like,
  seamless: tiles are only a cache). Species weights rise and fall smoothly
  with the fields and the region: cedars high on the Lebanon (junipers
  below), oaks and terebinths in moist hills (Galilea, Carmel, Basán), wild
  olives on the slopes, sycamore figs in the low plains, the Jordán's thicket
  of tamarisks, poplars and reeds, palms at the oases and the Nile, acacias
  in desert wadis, shrubs round the trees; groves and clearings by noise;
  cleared round towns; none in towns, fields, roads, the camp or water.
  Random turn, size by moisture, a lean on slopes. Stand-ins until models
  exist: oak/terebinth = sycamore fig, juniper = small cedar, poplar = tall
  tamarisk, reeds = papyrus. A tile's candidates (plantScatter.ts) are
  worked out in the planting worker (plants.worker.ts, plantJobs.ts; the
  main thread sends the heights from its own ground, so they are the same)
  and only which stand in the year is chosen here, a few milliseconds a
  frame; wild copies are held to a budget of ~6,000 (thinned further when
  the woods are thick).
- `farmland.ts` owns the fields (towns.ts no longer makes them; it hands
  over its outline, its gates' streets and the spots it keeps: threshing
  floor, presses, folds, well). Round each town standing in the year the
  land is cut into Voronoi cells (62 m, 85 m on the plains of Egypt and
  Mesopotamia) with paths between; nearer cells are tilled, further ones
  thin out to pasture. On slopes a parcel runs along the contour and is
  terraced: a stone wall every 1.5 m of height, drawn by the ground shader
  from the height itself and, near the camera, as low dry-stone walls in
  code (masonry). Olives and vines stand on the terraces in rows along them;
  orchards of palms at Jericó and En-guedí; Gethsemane is a fixed olive
  grove on the Mount of Olives, which is mostly olives. Crops: barley,
  wheat, flax, gardens near the town, fallow, ploughed, stubble, olives,
  vines, palms. The season (`fieldUniforms.fieldSeason`, `SEASON`) is
  Nisán by default: barley ripe and some reaped, wheat green-gold, flax in
  bloom. Booths in some fields and vineyards (Isaías 1:8; 5:2). Towns are
  laid out a few seeds per frame, nearest first (those over 6 km away wait).
- The ground of the parcels is painted by the ground's shaders (life.ts
  `FIELD_GLSL`, webgpu/ground.ts in TSL) from a 2048² mask round the camera
  (4 m texels: kind, row direction, terraced, a soft edge), with rows and
  furrows along each parcel, patches, field walls, olive crowns painted in
  rows from afar, and ragged edges.
- grass.ts has a third layer: crop stalks with their ears (barley, wheat,
  flax, garden plants, stubble), denser and taller than grass, from the same
  mask; grass, ground cover and flowers read the ecology and the farmland
  (thicker in moist hollows, weeds under olives, no shrubs in tilled fields,
  flowers in open meadows and fallow).
- Hooks for row 29: `farmland.parcels()` (kind, outline, rows, terraces)
  and `WORK` (ploughing, reaping, gleaning as Rut, pruning, the vintage,
  beating olives, by season).
- Measured only on a busy machine (load 37-60, other map tabs open), so
  frame rates mean little: `vegetation.update` per frame while orbiting
  Jerusalén ~0.2 ms mean (WebGPU) / 1.4 ms mean, 7.5 ms worst (WebGL);
  laying out Jerusalén's ~1,500 parcels takes ~160 ms in all, spread over
  frames; an ecology tile ~1.3 ms. Plant copies near Jerusalén: ~4,400 (was
  ~2,500). To do: measure fps and GPU on a quiet machine (the stalks' layer
  is ~1.4 M triangles, 210² tufts of 32, drawn only when a field is in its
  patch; the owner's 200 m spot read 3.6 M triangles before, 8.2 M after).
- Known (fields by load order and Nazaret's thin woods: solved 2026-12-22,
  below): Edén keeps creation.ts's own trees.

### The trees grown in code, tuned (2026-12-22)

- **The terebinth's crown** was grey and pale for two reasons (`trees.ts`):
  the leaf cards all carried the crown's outward normal, so a clump on the
  side away from the eye showed faces whose normal points away, where any
  surface mirrors the sky; and its materials reflected the sky fully, where
  the imported models are held to 0.6. Now each side of a card leans its
  normal to the side it shows, the leaves have no gloss, each clump is light
  on top and dark below, and each spray has a dark heart. The limbs part
  into a closed dome (one upright, the next wide), not separate puffs.
- Its three variants share one height, so the wind's shader is made once, not
  three times. Triangles: bark 1.4-2.0k, 0.6-0.8k, 0.2k; leaves as before
  (4.4k, 1.7k, 0.5k).
- **Judged by eye** in a line-up on open ground beside the cedar, sycamore
  fig, olive and tamarisk (`debug().showModels`), at 40 m, 100 m, 300 m, 1 km
  and 3 km: at 300 m and 1 km (its second and third level) it is now as dark
  as the sycamore fig, a little greener; at 3 km (its card) it can't be told
  from the others. Shots: `bench/results/plants/{before,after}/line-*.png`.

### Oak, juniper, poplar and reeds grown in code (2026-12-22)

- **What** (`trees.ts`): oak (3 variants, a low dense dark dome), juniper
  (2, a dark cone), poplar (2, tall and narrow on a pale trunk), reeds (one
  clump of bent blade cards with plumes). The stand-ins are gone: oaks were
  the sycamore fig, junipers small cedars, poplars stretched tamarisks, reeds
  papyrus. Papyrus stays on the Nilo and in the Huleh's marsh.
- **Where, and from what** (Perspicacia): oaks in Basán, Galaad, Galilea and
  the Lebanon («Árbol grande», «Bosque»); juniper on the Lebanon («Enebro»: up
  to 20 m, scale leaves); poplar on the Éufrates and the Jordán, where it
  makes thickets with the tamarisk («Álamos»; Salmo 137:1, 2); reeds in Egypt,
  Palestine and Syria on banks and marshes («Caña»: 2.5-5.5 m, a big plume).
  The Mar Muerto's shore gets none.
- **The banks were bare**: planting stopped where the photo's water reached
  0.35, about 250 m from the water drawn. What drinks there now goes down to
  the edge, reeds last. The drawn edge is at ~0.93 on the Jordán and
  ~0.75-0.85 on the Nilo (measured with rows of markers), so Egypt has its own
  numbers. On the Nilo a few plants still stand in the water.
- **Triangles** (bark + leaves, three levels): oak 1.9-2.3k+4.4k,
  0.8-0.9k+1.7k, 0.25k+0.5k; juniper 1.1k+4.0k, 0.9k+1.6k, 0.5k; poplar
  0.9k+3.3k, 0.7k+1.4k, 0.5k; reeds 176, 72, 28. The terebinth is 6.4k.
- **Frame time**, old and new builds back to back, other agents on the GPU.
  Lebanon: 10.8-13.1 ms before, 8.0 after (spread too wide to call a gain).
  The Jordán's bank: 6.4-7.4 ms before, 9.7 after, with some 2,000 clumps
  where nothing stood. The reeds were then cut (one variant, not two; 44 cards,
  not 64; three clumps a spot, not four). Hiding them in the page six times
  then changed nothing measurable (median 12.0 ms with, 11.8 without), but the
  GPU was busy: **the bank wants a quiet measurement**. Galilea's view idles
  when still, so its frame time says nothing.
- Each has its tag in `landmarks.json`; `kindOf` takes a variant's number off.

### Green palms, and trees that no longer wait (2026-12-22)

- **The date palm's grey** was in its picture: the outer half of most fronds
  is a flat light grey. The trunk's grey is darker, so the shader tells them
  apart and gives the fronds their green (`webgpu/sway.ts` `frondGreen`),
  for both picture sets. Its offline card had the grey baked in, so it was
  removed: the card is baked in the browser until `bake-cards.mjs` runs
  again (it needs the `ktx` tool, which this PC doesn't have).
- **Why Getsemaní's trees came late**: they were chosen in time but not
  handed to the GPU. The frame's work queue stops while any shader compiles,
  since some of its tasks draw, and arriving at Jerusalén starts dozens of
  compiles. Two tasks that never draw waited with the rest: "after towns" (the
  fields' layout) and "models place" (the list of copies). They are now marked
  `drawless` (`frameWork.ts`) and go on. It helps every arrival at a town.
- From a jump to Getsemaní to its olives drawn, one run each, a busy GPU: over
  40 s and 31 s before, 11 s after. ~5 s of that is Jerusalén being built,
  which the fields need first; ~3 s the layout. No console errors, though the
  first Jerusalén grows the copies' buffers during the compiles.

### Kiln smoke, and props that follow the ground (2026-12-22)

- **Smoke** over the lime kiln (thick) and the potter's yard (a small fire),
  from `countryside.smokes()`, lit with the towns' hearths (`scene.ts`
  `lightHearths`). The yard had no kiln, so it got one: a clay dome with a
  fire hole (Perspicacia, «Alfarero»: «un horno de alfarería»). Its old card
  was removed (baked in the browser until `bake-cards.mjs` runs).
- The hearths' smoke never came back after rising high and returning to the
  same town (the list seen was not forgotten): fixed.
- **Props** near enough to see now go with their crew's moving copies, so new
  ground reaches them the next frame, without a new set of the map's copies.
  A kiln whose place turns out steep or wet on finer ground is moved. Checked
  at Capernaúm: 0.00 m off the ground after two regrounds.

### Forests from afar (2026-12-22)

- **16,000 far trees** instead of 6,000 on a computer (`memory.ts` `roomy`:
  no touch screen and 8 cores or more); tablets keep 6,000 and phones 2,500.
  The Lebanon keeps a third of its candidates instead of an eighth, Galilea's
  hills three quarters instead of a quarter; Lebanon and Basán still reach it.
- Same build, both budgets, GPU finished each frame, busy machine (25th
  percentile, ms, 16,000 against 6,000): Lebanon 14.4 / 14.9, from low down
  15.2 / 15.4, Galilea 16.4 / 15.2, Basán 14.8 / 17.4: no difference to see.
- **Choosing the far woods** was one block of 48-62 ms at the Lebanon, with
  the old budget too: now a stretch a frame (6-9 ms at most).

### Fields the same every time, and their cost (2026-12-22)

- **The same fields whatever loaded first.** The ecology's tiles now know how
  fine the ground under them was (their middle and corners: coarse, fine,
  ultra), not only yes or no, and are worked out again when finer ground
  comes; a town's fields are laid out again once that has settled
  (`farmland.ts` `again`), the old ones staying until then. A parcel's id
  comes from its place, not from a counter, so its trees and workers are the
  same too. Checked: Nazaret, Capernaúm and Jerusalén, two loads in opposite
  orders and from opposite sides, the same hash of ids, kinds and outlines.
  A town may now change its fields once, some seconds after arriving.
- **No worker for the layout: not needed.** Timed at those three towns, each
  part's worst: layout step 2.5-21 ms, mask raster 1.4-5.4 ms a parcel,
  clearing 1-5 ms, index 1 ms, upload about 1 ms of the main thread. The old
  20-35 ms raster was not seen. The 21 ms was four seeds working out several
  ecology tiles; the layout now yields by time (1 ms), also inside a seed. On the
  final build, two loads: layout step 4.8 ms at most, the farmland's whole
  frame 9.2 ms. `ecology.refine()`: 0.4 ms, 4.9 at most. The parcels are not
  those of before this change (ids, and the ground they are laid on).
  `farmland.timing()` in `?depurar` keeps the worst of each.
- **Galilea's hills are wooded.** Perspicacia, «Galilea»: in antiquity it had
  a great number of trees, the oak among them. Today's photo is brown there,
  so they count as at least 0.46 moist (`plantScatter.ts` `galileeHills`).

### Smiths, tanners, quarries, farmsteads (2026-12-22)

Made in code (`buildings.ts`), placed by `countryside.ts` round walled towns
where the ground allows, each with a worker and a tag (`landmarks.json`):

- **Smithy:** open shed, forge with two bellows, anvil, tools to sharpen
  (1 Samuel 13:20; Isaías 44:12; 54:16; Jeremías 6:29); it smokes. None from
  1117 to 1078 a.E.C.: no smith in Israel (1 Samuel 13:19). That verse speaks of the
  start of Saúl's reign; how long it lasted isn't said. The coast keeps its
  smiths (verse 20). Checked at Jerusalén in 1100 a.E.C.; no Philistine smithy
  was seen yet. For the owner to check.
- **Tannery:** two rooms, vats of lime and of sumac or oak bark, hides on
  frames (Perspicacia, «Curtidor»). Only within ~250 m of water; Jope has one
  by the sea (Hechos 9:43; 10:32), Jerusalén none.
- **Quarry:** three steps cut in a slope of 0.24 or more, blocks and chips
  (1 Reyes 5:17; 6:7). The ground can't be dug, so the rock stands a little
  proud of it.
- **Farmstead:** house with upper room and parapet (Deuteronomio 22:8), walled
  yard, lean-to, oven; up to two a town, 260 m or more out (Levítico 25:31
  only speaks of unwalled settlements; the look is a guess). Jerusalén finds
  no free ground for one among its fields.
- The masonry picks its texture by colour (`masonry.ts`): bare rock and hides
  need light tones, or they come out as laid stones, brick or wood.

### A fresh pair of eyes (2026-12-22)

- Fixed after the review: nothing grows on the workplaces' yards
  (`countryside.onYard`, read by the trees, grass, stones and flowers); heaps
  of charcoal, lime and clay are low mounds, not cones; the quarry's loose
  blocks lie flat.
- Frame times, first build of the day against the last, alternated twice, best
  quarter of the frames in the best window, a very busy GPU: Galilea from 1 km
  15.1 and 11.4 ms before, 8.6 and 7.0 after; the Jordán from 1 km 17.2 and
  12.1, 15.6 and 11.3; low on its bank 8.1 and 22.6, 19.1 and 12.0 (undecided).
- Seen and left: the hills' ground is bare orange-brown under the trees, with
  lime-green tops that end in a hard edge; trees on the Lebanon's snow turn
  into pale specks; the small plants round the view's centre end in a visible
  disc; Elim has no spring or green ground; the Jordán is drawn as wide as a
  lake; olive and vine leaves show pale patches.

### Hamlets: design note (2026-12-23)

- **What:** three to six dwellings round an open space, away from any town:
  one `farmstead` and small one-room houses with a low yard wall
  (`cottage-0..2`, code). The Law speaks of the settlements that have no wall
  (Levítico 25:31) and Josué counts the cities with their settlements (Josué 15:32);
  what they looked like, and where these stand, is a guess.
- **Where:** the land of Israel and the other side of the Jordán (lat
  30.9-33.35, lon 34.4-36.2). One candidate in each square of 2.4 km, always
  the same, and about half of them are taken: gentle ground, not dry desert,
  no river or lake, past the fields of every town of the year (its farmland's
  reach and 250 m more) and at least 40 m off the roads.
- **When:** from 2000 a.E.C. on (before the Conquest too: Deuteronomio 3:5
  has many towns without a wall in Basán). None in Judá while it lay
  desolate, 607-537 a.E.C. (2 Crónicas 36:21; Jeremías 44:22). None in «Hoy».
- **Cost:** still copies, chosen within 4.5 km of the view's target with the
  camera under 12 km, so at most some 60 dwellings; past the models' own
  distances each is a card. People and goats (5 a hamlet) only within 1 km,
  inside the countryside's budget. Worked out from the coarse map, so a finer
  tile coming in moves nothing; the plants read the same place, so nothing
  needs planting again.

### Countryside and water's edge, 2026-12-23

- **Salmon patches.** They were on the pasture and the fallow, not a kind of
  field. Two causes in `webgpu/ground.ts`: the photo's red-brown hue
  multiplied a soil that was red-brown already, and the fallow's poppies were
  cells of 2.5 m, half red. The hue now replaces the ground's own at the same
  lightness (sand and town ground keep theirs), and the poppies are blooms of
  0.2 m, seen only close by.
- **Plants in the water.** They asked the painted kinds, which know a river
  only to 440 m; `riverTest` (`terrain.ts`) asks the river's own line as it
  is painted, 2 m of bank included, and the sea asks the drawn ground. It is
  a filter after the candidates are chosen, on the main thread, so the
  planting worker's fingerprints do not change with it.
- **Hamlets** built as in the note above (`hamlets.ts`, `cottage-0..2` in
  `buildings.ts`), with an oven, a pen and four to eight olive trees each.
- The Nilo has no fine tiles: its painted edge strays by part of a 440 m
  sample, so plants keep 130 m more off it, and its bank is bare there.
- **Hamlets' cost** at 30 E.C. (other agents on the GPU, one run each; before
  is the build without this branch): copies 435,366 -> 435,479 at Jerusalén,
  442,597 -> 445,316 at Nazaret from 1.2 km, 451,444 -> 450,810 in Basán (the
  most; the buffers grow at 471,859). 50-83 houses, pens and trees stand
  within 4.5 km. In Basán from 180 m: 96 -> 106 draws, 3.87 -> 3.88 M
  triangles, `countryside` 0.01 -> 0.03 ms, `models` 2.6 -> 2.4 ms. At Nazaret 144 ->
  148 draws, `models` 2.2-2.6 -> 2.2-2.7 ms.

### Fields for the hamlets, plants out of the water, the review's looks, 2026-12-23

All costs are counts at the same camera (1470×745, 30 E.C.): the PC's card was
busy, so nothing was timed.

- **Plants and fields in the water.** Along a shore the coarse map lies up to
  6 m over the fine tiles. What was set before a fine tile came was only moved
  to its new height, never asked again. `underWater` (`sceneLand.ts`) is the
  one question now, asked by plants, fields, their trees and hamlets when they
  are set and again in the reground. In water once settled, main -> now: Tiro
  123 plants and 289 fields -> 0, Cesarea 2 and 11 -> 0; ten more shores 0 on
  both. Capernaúm is 0 on both once settled; just after arriving some 890
  plants still stand on the coarse ground until the fine tiles are in, before
  and after this. No exception for reeds: they stand on the bank. Workplaces
  and hamlets' houses ask it too (none was found in water).
- **Hamlets** have some 12 fields, a path to the nearest road, town or hamlet,
  a threshing floor, and smoke from the five nearest. They read by their
  fields to 3 km. At 300 m +6 to +13 draws, at 1-3 km +4 to +12; triangles
  within 10 % except 4.6 -> 5.9 M at 120 m; about +23 MB.
- **Worker and main thread.** They plant alike; what differed was the ground
  loaded when each was asked. Far woods read only the coarse map now, and a
  near tile is planted again when any tile its edges read changes. `farSame`
  and `same` are true on a first arrival at the Jordán, Tiro, Jerusalén and
  Basán. The ecology under them (`ecoSame`) still differed at Jerusalén, 28 of
  49 tiles.
- **Galilea's hills** (`GALILEE_HILLS`): one olive ground instead of red-brown
  with lime tops, and more shrubs under the woods.
- **The shrubs' disc.** They thin out in number toward the edge, the ground
  paints dots beyond, and the thick near grass is gone from ~65 m up. From
  directly above, and from low on a hill, a change of density can still be
  made out (there the ground takes the shrubs' mean colour).
- **Snow on trees** was white on every face that looks up; now it lies in
  clumps, and the cards have little. Stones, grass and most shrubs are buried.
- **Elim's** twelve springs and seventy palms stand in every year, 0.9 km west
  of its name, on green ground (`campOasis.ts`; the story's camp adds the
  people). The scattered palms 5 km north are gone.
- **The quarry** is a curved face in benches, a floor, blocks (one on rollers)
  and a waste heap. By adding up its pieces, some 1,320 / 480 / 220 triangles a
  level (690 / 230 / 60 before), at most one a walled town.
- **The Jordán's bank, to be timed** (lat 32.05, lon 35.5388, clear, 10 h).
  Low (offset 110 m E, 60 m S, 40 m up): 96 draws, 3.17 M triangles, 1,818
  copies; with `?memoria=baja` 80, 3.20 M, 773. High (600, 700, 380): 82
  draws, 2.17 M, 4,445 copies. Before this work: 100 draws, 4.65 M, 1,230
  copies; 85, 2.98 M, 3,022. The triangles follow which ground tiles are
  loaded, so compare the copies. By model, an earlier run of 1,639 copies:
  reeds 709, tamarisks 390, poplars 197, shrubs 186, date palms 139, sycamores 18.

### Field edges, oven smoke, the quarry's heap (2026-12-23, wave 8)

- **Field edges** went in 4 m steps because the field's kind was read from the
  one nearest texel of the mask. It is the parcel that counts most of the four
  blended there now, so its edge follows the same smooth line as its cover.
- **A hamlet's oven** sends up 2.2 puffs a second, not 0.7: seen at 250 m.
- **The quarry's heap** is gravel all over: its faces' normals are turned up,
  since the masonry lays coursed stone on what is steep.

### The first town's terraces, lost in wave 8 and put back (2026-12-24)

- **What was lost.** A fresh page flown straight to Jericó at 30 E.C. had 45
  of its 457 parcels terraced on main after wave 8, where the land's sample
  said 146 (`ecology.sample(cx, cz).slope > 0.07`, the layout's own rule): no
  stone walls, no contour bands, olives and vines off their terraces. The
  build before the wave (045d603) had 143 of 142. Jerusalén and Sicar,
  flown to next in the same page, were right on both.
- **Why.** A town's fields are laid out from the ecology's tiles. Tiles worked
  out on coarse ground are let go by the ground's own round (scene.ts
  `regroundSteps`), which waits its turn; `again` lays a town out again only
  when the ground under it got finer after its layout. Since the towns'
  arrival work a town is handed over within seconds: its ground is already
  fine, the tiles are still the coarse ones, and nothing redoes it.
- **The fix.** `farmland.ts` `update` calls `eco.refine()` as a town's layout
  starts. After it: Jericó 142 flagged of 141 steep, twice in fresh tabs;
  Belén, flown to next, 411 of 415. The walls west of Jericó are back in the
  picture (6.4 M triangles there, 11.5 M before wave 8's plants work).
- **How it was found.** The main session compared the same low pose on both
  builds for another reason and saw four walls on the old one only; hiding
  meshes one by one named them, and the count per town showed it was not the
  planting that varies between loads. Not looked at: whether a fine ground
  tile that covers part of a town's fields but none of `grainOf`'s nine
  points leaves the same hole.

### The trees that never came to rest (2026-12-24, wave 9)

- **What.** On main a desktop tab flown to Jericó at 30 E.C. sometimes planted
  for as long as it was open: 1 of 6 fresh tabs, and 2 of 2 in a later run
  (120 s each). Its list went between some 8,000 and 16,000 copies, at
  1.4-2.5 ms a frame. The ecology, the fields and the worker's counts stood
  still meanwhile, so it was not finer ground arriving.
- **Why.** How far the woods are thinned was worked out from the last count
  and every tile chosen again by it. A rebuild that fell half way counted a mix
  of two thinnings. (From the code and by elimination: `crowd` itself was not
  recorded.)
- **The fix.** `vegetation.ts` keeps, for each plant, the last thinning it
  stands through, and takes the least one that fits the budget. After it: on
  the code as merged with main 859fd57, 6 of 6 fresh desktop tabs at rest by
  15 s, all with the same 11,857 copies and no list pushed in the last 10 of
  50 s (the 5 of main that rested had 9,664 to 12,471). Main did not rest at
  the Carmelo either in one of its runs; this does. A slow pan there and at
  the Lebanon moves the thinning a step at a time, not to and fro.
- **Cost.** Planting again after a change of the fields, ms in all: the first
  way of doing it looked at every place of the full woods and took 1.7-2.6
  times as long on the phone proxy (Jericó 156 to 397, the Lebanon 405 to
  708). Only the plants within 6 steps of the thinning in use are looked at
  now (`floor`). Two rounds, main and after: phone, Jericó 156 and 163, 132
  and 150; the Lebanon 405 and 388, 262 and 397 (the second beside a busier
  GPU); desktop, Jericó 36 and 50, the Lebanon 97 and 94.

### Finer ground under part of a town's fields (2026-12-24, wave 9)

- Asked: can a fine tile come under some of a town's fields and none of
  `grainOf`'s nine points? By the tiles' sizes yes, for 9 of 147 towns with
  the ultra tiles and 2 with the fine ones: at most 3.6 % of a town's fields
  (Mahanaim), 1.6 % (Migdol), about 1 % or less in the rest.
- Not seen: Belén, Nazaret, Hebrón, Siquem, Betel and Samaria, a fresh page
  each, have 1-2.4 % steep and not terraced (Betel 3.9 %, 11 of 282), about as many terraced and not
  steep, the same at 20 and 40 s and after the tiles are worked out again: the
  layout reads the slope at another point than the check. In Hebrón's and
  Mahanaim's own strips (7 and 18 fields) none was wrong at 25 or 55 s.
- Left as it was: moving the points out to the edge would lay towns out again
  for nothing seen.
