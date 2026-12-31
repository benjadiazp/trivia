# Towns and buildings

Moved verbatim from `plans/estudio.md` on 2026-12-22 (sections in their
original order; "below" and "above" in them may point to another file:
see the index "Moved sections" in `plans/estudio.md`).

### Early Jerusalén and the generated towns (2026-12-09)

Owner: Jerusalén in 1943 a.E.C. showed a round wall about 1 km across round a
grid of streets: the generic town, not history. Research in
`~/trivia-research-cache/research/jerusalem-early.md` (Perspicacia «Salem»,
«Jebús», «David, Ciudad de», «Ofel», «Guihón», «Moria», «Melquisedec»,
«Jerusalén», «Ciudad», «Calle», «Casa», «Fortificaciones»).

- **Jerusalén before David** (plans/research/jerusalem.json, built by
  `jerusalem/build.mjs`; the later eras are byte-identical):
  - `salem` (-1943 to -1473): the spur south of Moria, above Guihón; the
    same ring as the City of David (3.8 ha; Perspicacia says 4-6 ha). Walls
    are a modelling choice (no JW figure; the patriarchs' Canaanite towns had
    gates, Gé 19:1; 23:10; 34:20), lower (7 m), no stronghold. Gates toward
    Guihón and to the south. Moria is a bare hilltop (Gé 22:2).
  - `jebus` (-1473 to -1070): walled (Perspicacia «Jerusalén»: a wall found
    above the water shaft, believed Jebusite), the stronghold of Sión, gates
    north, toward Guihón and south. Canaanite houses and soldiers.
  - The Guihón spring is drawn in both (the shaft of 2 Sa 5:8 is in the
    research as a path). `ciudad-de-david` (-1070 to -1027) already existed
    and is unchanged.
  - Both grow street by street (`layout: "organic"`).
- **Generated towns** (townSpec.mjs, townPlan.ts, build-towns.mjs):
  - Size by town and age (early to 1070, kingdom to 332, classical): a
    table in hectares (modelling choices: typical tell and walled areas;
    great capitals drawn as their core, at most 100 ha and 1,200 houses).
  - Walls: villages none (Perspicacia «Ciudad»); Levant towns under 2.5 ha
    none; all others walled; Belén from Rehoboam (2 Cr 11:5, 6).
  - Outline fitted to the ground once, in build-towns.mjs, from the 30 m and
    100 m heights (towns.json `sites`), so it doesn't change as tiles load:
    the middle moves to the top of the nearest rise and the edge follows the
    contour that gives the town its size; on flat land an irregular mound;
    rivers and shores cut it in the browser.
  - Gates: one in a small town, more in a city: the main gate toward the
    nearest highway, then toward the water (or the valley below, where the
    spring is), then other roads. The well outside the gate nearest the
    water, the threshing floor on the highest ground outside.
  - Streets: the main ways from the gates to the square inside the main
    gate (kept open), lanes branching off every 20-35 m, wandering and
    turning along the contours on slopes, joining the next street they meet;
    alleys into what is left, from which lanes grow again. Greek and Roman
    cities (and large towns in that age) keep the grid.
  - Houses packed along both sides of every street, a back-to-back row
    behind, the blocks filled, each house facing its nearest street.
  - Guards by people: Canaanite, Philistine (Guerar), Egyptian, Assyrian,
    Babylonian, Persian, Roman.
  - `towns.layouts()` gives the vegetation work each town's outline,
    footprints taken, houses and fields (read only); `rebuildStats()` the
    last rebuild's time per town (`?depurar`). The fields code is unchanged.
- **Checked** (port 3028): Jerusalén 30 E.C. streets, network, gates, exits
  and people identical before and after; 1943 and 1300 small towns on the
  ridge; Siquem and Hebrón follow their hills, Guerar a mound. Rebuild on a
  busy machine (several map agents, not a quiet-machine figure): -1943 about
  1.0-1.7 s, -1300 0.7-1.3 s, -1070 2-3 s, 30 E.C. 2.9-6.9 s (before, same
  conditions roughly: 0.6, 0.6, 0.1 cached, 1.9 s); the great capitals cost
  0.3-0.8 s each. To do: build towns in a worker, fewer houses for the
  capitals far from the camera, compounds round shared courtyards, the
  Euphrates through Babilonia drawn as such.

#### Towns without a researched plan (audit)

Every place that gets a generated town, by age (years clipped to the place's
own; Jericó lies burned from 1472 to about 940, Jerusalén after 70; the
researched eras cover Jerusalén from 1943 a.E.C. to 70 E.C. and Jericó to
1472). Size, walls, gates and street layout as the generator now draws them
(villages and camps have entries, not gates). Menfis is not a place on the
map. Before this change every one of them was an oval of 110-520 m with two
gates, walls (except the 7 villages) and the lane grid.

| Place | Style | Ages |
|---|---|---|
| ur | mesopotamia | -2078…-1070: 50 ha, walls, 3 gates, organic; -1070…-332: 50 ha, walls, 3 gates, organic; -332…100: 50 ha, walls, 3 gates, grid |
| haran | mesopotamia | -1950…-1070: 15 ha, walls, 2 gates, organic; -1070…-332: 15 ha, walls, 2 gates, organic; -332…100: 15 ha, walls, 2 gates, grid |
| babilonia | mesopotamia | -2269…-1070: 100 ha, walls, 4 gates, organic; -1070…-332: 100 ha, walls, 4 gates, organic; -332…100: 100 ha, walls, 4 gates, grid |
| siquem | levant | -1943…-1070: 6 ha, walls, 1 gate, organic; -1070…-332: 6 ha, walls, 1 gate, organic; -332…100: 4 ha, walls, 1 gate, organic |
| betel | levant | -1943…-1070: 3 ha, walls, 1 gate, organic; -1070…-332: 3 ha, walls, 1 gate, organic; -332…100: 3 ha, walls, 1 gate, organic |
| hebron | levant | -1940…-1070: 5 ha, walls, 1 gate, organic; -1070…-332: 5 ha, walls, 1 gate, organic; -332…100: 6 ha, walls, 1 gate, organic |
| guerar | levant | -1919…-1070: 6 ha, walls, 1 gate, organic; -1070…-332: 5 ha, walls, 1 gate, organic; -332…100: 4 ha, walls, 1 gate, organic |
| beer-seba | levant | -1915…-1070: 1.5 ha, no walls, 1 gate, organic; -1070…-332: 1.5 ha, walls, 1 gate, organic; -332…100: 2 ha, no walls, 1 gate, organic |
| jerusalen | levant | 70…100: 80 ha, walls, 4 gates, grid |
| penuel | levant | -1761…-1070: 1.5 ha, village, 0 gates, organic; -1070…-332: 1.5 ha, village, 0 gates, organic; -332…100: 1.5 ha, village, 0 gates, organic |
| belen | levant | -1758…-1070: 1.5 ha, no walls, 1 gate, organic; -1070…-332: 2 ha, walls, 1 gate, organic; -332…100: 3 ha, walls, 1 gate, organic |
| dotan | levant | -1750…-1070: 3 ha, village, 0 gates, organic; -1070…-332: 3 ha, village, 0 gates, organic; -332…100: 2 ha, village, 0 gates, organic |
| madian | levant | -1750…-1117: 1 ha, camp, 0 gates, organic |
| rameses | egypt | -1600…-1070: 60 ha, walls, 3 gates, organic; -1070…-332: 60 ha, walls, 3 gates, organic; -332…100: 60 ha, walls, 3 gates, grid |
| cades | levant | -1943…-1070: 1.5 ha, village, 0 gates, organic; -1070…-332: 1.5 ha, village, 0 gates, organic; -332…100: 1.5 ha, village, 0 gates, organic |
| jerico | levant | -1070…-332: 3 ha, walls, 1 gate, organic; -332…100: 6 ha, walls, 1 gate, organic |
| nazaret | levant | -3…100: 1.5 ha, village, 0 gates, organic |
| cana | levant | 29…100: 2 ha, village, 0 gates, organic |
| capernaum | levant | 29…100: 5 ha, village, 0 gates, organic |
| betania | levant | 32…100: 1.5 ha, village, 0 gates, organic |
| damasco | levant | -1943…-1070: 10 ha, walls, 2 gates, organic; -1070…-332: 15 ha, walls, 2 gates, organic; -332…100: 40 ha, walls, 3 gates, grid |
| tarso | classical | -850…-332: 20 ha, walls, 2 gates, grid; -332…100: 30 ha, walls, 3 gates, grid |
| antioquia | classical | -300…100: 80 ha, walls, 4 gates, grid |
| seleucia | classical | -300…100: 20 ha, walls, 2 gates, grid |
| salamina | classical | -1100…-1070: 15 ha, walls, 2 gates, grid; -1070…-332: 15 ha, walls, 2 gates, grid; -332…100: 20 ha, walls, 2 gates, grid |
| pafos | classical | -320…100: 15 ha, walls, 2 gates, grid |
| perga | classical | -1000…-332: 10 ha, walls, 2 gates, grid; -332…100: 15 ha, walls, 2 gates, grid |
| antioquia-pisidia | classical | -290…100: 15 ha, walls, 2 gates, grid |
| iconio | classical | -1000…-332: 8 ha, walls, 2 gates, grid; -332…100: 10 ha, walls, 2 gates, grid |
| listra | classical | -6…100: 5 ha, walls, 1 gate, grid |
| derbe | classical | -50…100: 4 ha, walls, 1 gate, grid |
| atalia | classical | -150…100: 10 ha, walls, 2 gates, grid |
| troas | classical | -310…100: 20 ha, walls, 2 gates, grid |
| neapolis | classical | -650…-332: 6 ha, walls, 1 gate, grid; -332…100: 8 ha, walls, 2 gates, grid |
| filipos | classical | -356…-332: 15 ha, walls, 2 gates, grid; -332…100: 15 ha, walls, 2 gates, grid |
| tesalonica | classical | -315…100: 30 ha, walls, 3 gates, grid |
| berea | classical | -430…-332: 8 ha, walls, 2 gates, grid; -332…100: 10 ha, walls, 2 gates, grid |
| atenas | classical | -700…-332: 40 ha, walls, 3 gates, grid; -332…100: 60 ha, walls, 3 gates, grid |
| corinto | classical | -700…-332: 30 ha, walls, 3 gates, grid; -332…100: 50 ha, walls, 3 gates, grid |
| efeso | classical | -1000…-332: 40 ha, walls, 3 gates, grid; -332…100: 60 ha, walls, 3 gates, grid |
| mileto | classical | -700…-332: 25 ha, walls, 2 gates, grid; -332…100: 30 ha, walls, 3 gates, grid |
| tiro | levant | -1467…-1070: 16 ha, walls, 2 gates, organic; -1070…-332: 20 ha, walls, 2 gates, organic; -332…100: 40 ha, walls, 3 gates, grid |
| cesarea | classical | -22…100: 25 ha, walls, 2 gates, grid |
| sidon | levant | -2200…-1070: 15 ha, walls, 2 gates, organic; -1070…-332: 20 ha, walls, 2 gates, organic; -332…100: 30 ha, walls, 3 gates, grid |
| mira | classical | -500…-332: 8 ha, walls, 2 gates, grid; -332…100: 10 ha, walls, 2 gates, grid |
| siracusa | classical | -734…-332: 30 ha, walls, 3 gates, grid; -332…100: 40 ha, walls, 3 gates, grid |
| regio | classical | -720…-332: 15 ha, walls, 2 gates, grid; -332…100: 15 ha, walls, 2 gates, grid |
| puteoli | classical | -531…-332: 15 ha, walls, 2 gates, grid; -332…100: 20 ha, walls, 2 gates, grid |
| roma | classical | -753…-332: 60 ha, walls, 3 gates, grid; -332…100: 100 ha, walls, 4 gates, grid |
| ninive | mesopotamia | -2200…-1070: 60 ha, walls, 3 gates, organic; -1070…-632: 100 ha, walls, 4 gates, organic |
| hai | levant | -1943…-1473: 3 ha, walls, 1 gate, organic |
| sodoma | levant | -2200…-1919: 6 ha, walls, 1 gate, organic |

### Houses that don't repeat: the hybrid (owner, 2026-12-17)

The owner asked for cities made procedurally so every house differs, and
chose the hybrid: the Meshy houses kept, varied in code. Each modelled
house (`house-<style>-mN`) now gets, from a hash of its place (never the
town's seeded draws, which would move every later house and the ground
levelled under them):

- **Its own proportions** (townBuild.ts `houseShape`): across 0.86 up to
  the house's longer side (at most 1.18), depth 0.86-1, height 0.88-1.18.
  It stays inside the circle the packing kept for it, and never grows
  deeper toward its street. The copy is marked `varied`, so it keeps its
  card from afar: the card is stretched with it (as tall as the house, as
  wide as the sides the camera sees), and so is the stand-in block.
  Mirroring was left out (it turns the faces inside out).
- **Its own age** (cityProfiles.ts `houseTint`): fresh whitewash to years
  of dust and smoke (darker, yellower) on top of the land's palette, and a
  roof's clay a little newer or older. Through the tint the houses already
  had, so the cards follow too.
- **What its household left out** (townBuild.ts `houseExtras`), up to three
  things on the flat open spots measured on each model: laundry (a dye at
  most per line: several side by side read as flags), a shelter of dried
  branches, flax drying (Josué 2:6), figs, raisins or grain on a mat, a few
  jars on the roofs; the bread oven, a hand mill, firewood, a loom below.
  About two a house, one house in seven bare. Code-made (buildings.ts), in
  the Meshy houses' muted colours. A thing goes only where its corners
  stay on the spot's level ground, turned any of its four ways (townBuild.ts
  `roomFor`, from its model's metres), so the big shelter is rare.
- **The spots**: `scripts/models/house-roofs.mjs` casts rays down on each
  house's finest level every 25 cm and keeps the flat, open places (level
  within 12 cm round them, at least 60 cm across), roofs above 1.8 m, the
  yard's floor below 0.9 m; written to `src/data/house-spots.json`. Run it
  again when a house model changes. `house-cla-m1` has none (its roofs are
  pitched).
- **?variar=0** draws the houses as modelled, to compare (the towns'
  worker is told in its init message).
- Measured in my tab on the Windows PC (Jerusalén 30 E.C., over the roofs
  and from 1.5 km): 60 fps before and after, GPU about 0.8 ms either way,
  the models' CPU part 1.4 ms either way; 7-14 more draws (the new kinds).
  The bench wasn't run: this PC has no Chrome for Testing.
- Next, if wanted: people's outfits (a garment mask per person model and
  colours per copy), then more kinds of houses where the same model still
  shows (the stairs of house-jud-m2).

### Towns for the new places (2026-12-23)

- 28 new towns with a size in `townSpec.mjs` (guesses, in the table's
  scale), and Alejandría sized for the Greek and Roman age. On, Menfis and
  Tahpanhés are Egyptian, Ecbátana Mesopotamian in style, Tiberíades,
  Hierápolis and Cirene classical. `build-towns.mjs` changed no other town.
- **Cost:** towns stream near the camera, so only `towns.json` grows. Not
  benchmarked.
- **Left:** a town has one style for all ages, so Bet-San and Rabá look
  Israelite or Canaanite in Roman times too.
  From close up, the label «Egipto» (a region's point 500 m from Menfis) hides
  «Menfis».

### The open towns work, 2026-12-23

Measured with the 149 places (110 towns standing in 30 E.C., 79 walled).
"Phone proxy": headless Chrome with the phone tier and the CPU 4x slower.

- **Walls of towns no longer standing** leave the GPU (townWalls.ts
  `drawWalls`); the mesh stays on the CPU and is uploaded again when the
  town stands again. Over 30 / -1000 / 30 / -539 / 30... the renderer's
  geometries were 656 to 691 and never fell; now 580 / 537 / 580 / 554 /
  580, the same at each return.
- **`hearths()`**: the same list until the towns near the camera change.
  87 µs a call before, 2 µs now.
- **Great buildings and city walls in steps** where there is no worker
  (`?pueblos=principal`): `monumentGeometrySteps`, `buildCityWallSteps`,
  `vertexOcclusionSteps`, `prismOcclusionSteps`. Babilonia's wall was one
  step of 158-165 ms (676-873 ms with the CPU 4x slower); it is now 13-22 ms
  at full speed and no longer among the slowest at 4x. The 23 geometries
  compared were byte-identical before and after. Seen once at full speed,
  not explained: "towns jerusalen 14", 621 ms, at -1000.
- **The temple mount's gates** stand on the ground measured against the
  walls as they are (monuments.ts `SILL`, `HULDA`, `ROBINSON`,
  `WILSON_GROUND`). The Huldah steps follow the hill, the other gates have
  a sill with steps, and the east gate came down some 55 m to where its road
  arrives. build.mjs holds no heights and was not changed. No street
  reaches Barclay's gate: the nearest is 40 m away.
- **West of the platform**: Robinson's stair on open arches down to the
  street; Wilson's bridge slopes to the western hill and ends square; both
  in a darker stone than the mount. Pictures for the owner:
  `bench/results/towns/west-3km-before-after.png`.
- **Terraces, not pedestals**: a house on a slope stands on a terrace a
  little wider than itself, a lower one before it over a big drop, with
  steps to its door (townBuild.ts `footing`), in the masonry's fieldstone
  and lit as the houses are (webgpu/blocks.ts `stone`). Some 0.5 million
  more triangles in Jerusalén's streets; still 60 fps, GPU 0.7 ms.
- **The temple's courts** (`templeCourt`, `soreg`): gate houses with gilded
  doors, pilasters, storerooms, porticoes, treasury chests, the way through
  from the Women's Court, and paving in slabs of near tones. Not drawn: the
  14 and 15 steps between the courts (they all stand at one level, and the
  temple model with them).
- **Babilonia** (`brickPalace`, `precinctWall`): palaces and Esagila with
  courts, buttresses and glazed gates; one wall round the ziggurat's
  precinct. The three courts are fewer than the real palace's five.
- **Shared courtyards** (townPlan.ts `packHousesSteps` `compounds`): two or
  three houses round a yard with a wall to the street, an oven and often a
  mill. Only in the generated towns, whose houses therefore all moved
  (Hebrón -1000: 290 houses before, 260 now; Nazaret 30 E.C.: 84, 79). Researched towns keep theirs.
- **After the swap**: name tags, highways, farmland and plants follow the
  towns a part a frame (scene.ts `afterTownsSteps`). On the phone proxy
  the swap's frame was 149-373 ms; its parts now add up to 19-45 ms plus
  the models' list (7-22 ms before). The longest parts left are the name
  tags' index (46-102 ms before, now a frame of its own) and
  `ecology.setRoads` (41-107 ms).
- **Far towns as cards or one merged mesh (PA #21): measured, not built.**
  From 3, 6 and 12 km over Jerusalén 30 E.C. every house is already a card
  (3,300-3,600 of them), and all the houses are 3-7 of the 60-80 draws: a
  merged mesh or fewer houses would not clearly lower either. What was
  dropped from afar is the new door steps, left out past 2 km (cities.ts
  `show`).
- **Gólgota against the town plan** (looked at, nothing moved): in 30 E.C.
  the plan draws the second wall from Perspicacia's map «La Jerusalén del
  primer siglo» (it-2 p. 542; `fcRing` in jerusalem/build.mjs), compared
  with the TNM's B12. The place (31.778, 35.23) falls 5.8 m inside it. The
  research's own Gólgota (31.77751, 35.2286) is 40.7 m outside the wall, as
  B12 has it: the point looks wrong (rounded to three decimals), not the
  plan.

#### Design note: things placed along the painted streets

The owner's idea, not started. What there is: `Street` (points and width)
for every town, `pointGrid` for the nearest street, `taken` / `onStairs` /
`houses` for what is occupied, and seven separate loops in townBuild.ts that
each place one kind of thing with their own tests (yards, stalls, well,
presses, carts, threshing floor, courtyards).

1. **Slots.** Walk each street once and give slots along both edges: place,
   way to the street, free width and depth, slope, and a role from where it
   is (gate, market, crossing, lane, dead end, beside a door).
2. **One occupancy grid** for houses, great buildings, stairs, yards and
   props, asked and filled by everything that places.
3. **Rules as data**: a prop, the roles it fits, its room, how often, its
   ages and peoples (a trough by a gate, jars by a door, a bench at a
   crossing). A pad is a slot that also paints the ground under it, through
   `paintable()` as the streets are.
4. **Seeds**: pick by `hashOf` the slot's place, never by the town's seeded
   draws, or every house after it moves.
5. **Order**: slots and grid first with nothing new placed (the fingerprints
   must not change), then the yards and stalls moved over one at a time,
   then new props. All of it in the worker; no renderer in its imports.

### Towns and buildings, third round (2026-12-23)

- **Houses in the walls.** The tapped house seen through a tower was no
  fault: the glow shows faintly through whatever stands in front
  (`webgpu/pickGlow.ts`), and only two of Jerusalén's houses touched a tower,
  by 0.4 m. But houses were kept from the wall's line and not from its
  towers, which are built later: at 30 E.C., of 125,918 houses in 98 walled
  towns, 120 reached into a tower or gate (up to 3 m, in Babilonia) and 227
  into a wall's length. `wallKeepOut` (cityWalls.ts) now works out where the
  walls will stand before the houses are set down, and a house that would
  reach in is left out after its draws. All seven years measured: none left.
  About 0.4 % fewer houses at 30 E.C.; a town that lost one has other yard
  props and people, its streets are the same.
- **The great cities are full.** Nínive looked empty because of three limits
  in the code, not a decision: at most 1,200 houses a town (2,400 in
  Babilonia) whatever its size, a share of lots that fell to 0.4, and at most
  700 streets, which left 38 % of Nínive's 103 ha without one. Now a city has
  no limit on its houses, and its streets go by its hectares, in wider blocks
  over 40 ha (`spread`). The density comes from Perspicacia «Nínive» (some
  65,000 people in Cálah, Nínive over 120,000, Jonás 4:11) and «Cálah» (358 ha
  with gardens and orchards): 180 people a hectare, about 36 houses if five
  lived in each. The five is a guess. Houses, before and after:
  - -700: Nínive 1,200 → 4,223, Cálah → 4,156, Babilonia → 4,148, Tebas →
    4,511, Menfis → 4,325, Carquemis → 3,585, Rameses → 3,318, On → 3,173,
    Ecbátana → 2,785, Zoán → 2,391, Ur → 2,360, Gat → 1,775; Tiro, Sidón and
    Gaza → about 1,400 (each 1,200 before).
  - -539: Babilonia (472 ha) 2,400 → 16,379, 35 a hectare; Susa 1,200 → 3,862.
  - -1300: Hazor 1,200 → 3,649. Towns under 20 ha change a little.
  - Copies: -1900 50,459 → 81,381; -1300 128,167 → 201,325; -1000 144,925 →
    231,664; -700 209,741 → 302,271; -539 213,636 → 336,595; -400 240,959 →
    319,722; 30 E.C. 428,661 → 426,629. From -700 to -332 they now pass the
    copy buffers' first size (262,144), which grow there once, as they
    already did at 30 E.C.
  Nínive and Cálah are still drawn as cores of 100 ha, not their full size.
- **The steps between Herodes' temple courts** (`COURT_LEVEL`, `courtBase`,
  `courtStairs` in monuments.ts). Perspicacia «Templo»: fourteen steps up to
  the Women's Court, fifteen half-round ones from it to the court of Israel.
  The courts now stand 3.1 m and 6.4 m over the esplanade, and the altar, the
  temple and the people with them. Guesses: 0.22 m a step (the article gives
  no height), the treads, and the straight flights to the side gates, which
  the levels need and the article does not describe.
- **A town's style goes with the year** (`townSpec.mjs`: `styleOf(id, year)`,
  `RESTYLED`, `townKind(id)`). It was three id lists in `cities.ts` and four in
  `scene.ts`, and `cityProfiles.ts` had a fourth of Roman cities, which gave
  Samaria dressed stone and a forum under Israel's kings. Now one file says a
  town's style, whether it is Israel's, and whether it is a village or a camp;
  a new town goes there. When the style changes, so do houses, walls, market
  and dress, and the plan's key; a town in its first style keeps the
  key, so its layout. Which change:
  - Rabá, Greek from -265: Tolomeo Filadelfo rebuilt it in the 3rd century as
    Filadelfia (Perspicacia «Rabá»; his reign, 285-246, in «Alejandría»). The
    year inside the reign is a guess.
  - Bet-san, from -168: Escitópolis in the Maccabees' time («Bet-seán»), a
    centre of Greek culture («Decápolis»). The year is a guess.
  - Damasco, from -63: Rome took Syria in 64-63, and Plinio lists the city in
    the Decápolis («Damasco»). That its houses changed then is a guess: in
    Pablo's day it was the Nabatean king Aretas's.
  - Samaria, from -25: Herodes' works, renamed Sebaste («Samaria», no year
    given: a guess).
  - Alejandría, Greek from its founding by Alejandro («Alejandría»); it had
    houses of Canaan.
  Samaria before -25 lost the forum and dressed stone it had by mistake, so
  its layout moved. Not right yet: `guardOf` has no Greek guard, so Rabá and
  Bet-san get Israel's soldiers until -63, as Atenas already did.
  Left as they were, for want of a word on building: Tolemaida and Hamat
  (Epifanía), only renamed; Gaza, rebuilt by order of Gabinio "probably" on
  another site («Gaza»), so in what style and where is open.
- **Barclay's and Warren's gates have a street** (`gateStreets`), from the
  nearest one, up to the sill (40 m short before for Barclay's). The houses in
  its way are left out after their draws, so the rest stay.
- **Terraces stop at the neighbour's wall** (`terraceSteps`): they are made
  once all the houses stand, each no wider than the gap. At 30 E.C., terraces
  reaching into another house: Jerusalén 1,430 → 3, Hebrón 53 → 6, Éfeso
  735 → 0. What is left there is houses standing in houses, not touched:
  2,632 of Éfeso's 3,013 overlap one, 1,056 of Jerusalén's 3,611, because the
  grid's plots are 8.5 m and many houses are wider.
- **Before the gates of Babilonia's palaces and Esagila** no house stands
  (`GATED`, 24 m).
- **The temple platform that seems to float.** Its walls do reach the ground:
  their foot is 14 to 129 m under it at 16 points round it, from 250 m to
  30 km. It reads as floating from the north-east and south-east, about 900 m
  away, because the walls stay pale in the shade while the hill under them
  goes dark, with a clean edge between: with the sun in the east (8:00) the
  same view stands on the ground. A course of rough stones along the
  foot was tried and dropped: nothing changed from there. Another thing gives
  a real floating temple: once in some 13 openings the great buildings were
  not drawn at all while the temple's model was (`3-courts-east-before.jpg`
  was retaken after it); not seen again in 8 openings, cause not found.
- **Babilonia's palace keeps three courts**: Perspicacia «Babilonia» gives no
  number, and the five come from the excavations, not from the publications.

### Towns and buildings, fourth round (2026-12-23)

- **No house in another in the towns on a grid.** The rows had plots of 8.5 m
  whatever the house (Greek ones reach 12 m), and a house could stand in a
  street that crossed the row. Now each house takes the room it needs and is
  tested against its neighbours and the streets (`rowHousesSteps`,
  townPlan.ts); the lots left open are counted so that a town keeps about its
  old number. At 30 E.C., of 116,304 houses 83,654 stood over 10 cm in another
  and 61,032 in a street; now none of 117,529. None either at -1000, -539 and
  -300. Éfeso 3,013 -> 3,061, Jerusalén 3,611 -> 3,468; all grid
  towns together +0.5 to +2.7 %, one town from -6 % to +11 %. At 1 km the
  triangles in view fell (Éfeso 3.28 -> 2.16 M, Jerusalén 4.18 -> 3.59 M); the
  frame time was not benchmarked on a quiet machine.
- **`npm run check:casas`** builds the towns in Node and counts the houses in
  houses and in streets (`--years`, `--towns`, `--all` for the grown towns too,
  `--max N` to fail). About 8 s a year. Run it after moving houses.
- **The great buildings' walls darken toward their foot** (`aFoot`, height over
  the ground, townMonuments.ts; `FOOT_SHADE`, `FOOT_SOIL` in
  webgpu/materials.ts). Costs one float a vertex; the temple mount's sides
  are cut every 12 m so the shade follows the hill.
- **Guards**: Roma has its own soldiers at any year, Greek towns before Rome a
  Greek watchman.
- **After a year change**, on the phone proxy (busy PC, two openings of each):
  the name tags' index was 101-235 ms in one step and the roads' 43-211 ms;
  neither is among a change's 12 slowest steps now. The tags are the same as
  before at Jerusalén (-1000, 30) and Babilonia (-539).


### Towns and buildings, fifth round (2026-12-23)

Heights near the camera are drawn 1.5 times the true ones; each is marked.

- **Houses on steep ground.** They stood on two-step stone bases wider than
  themselves, "towers on pyramids". Now a house is dug into the hill (at most
  half its height, or 3 m drawn; less where its court is inside it), its door
  goes to the lower side where the street runs over 1.8 m (drawn) above it, and its
  base is as wide as the house; over 2.2 m drawn it is a lower storey with
  small windows (`sinkOf`, `TURNED`, townStanding.ts; `KIND.cellar`). At
  30 E.C., of 131,800 houses, bases over 2 m (true) went from 3,035 to 1,813
  and over 2.7 m from 1,553 to 835; the tallest from 8.3 to 6.7 m. Rabá is
  still the steepest, with 570 over 2.7 m. There is no cap on a base. No house was taken away for its slope: which stand must not
  depend on how fine the ground is.
- **Yards between neighbours** (townYards.ts, Levantine houses only): a
  terrace, a wall to the street with a way in, a wall behind, now and then a
  store. Worked out from where the houses already stand, never from the
  seeded draws, and only for towns near the camera (`skipYards`, `stale`;
  built from 4 km in, shown from 2.5 km). Perspicacia «Casa»: the yard was
  part of the house, and houses stood close enough to walk from roof to roof.
  Jerusalén gets 10,738 blocks. Checked at 30 E.C.: of
  29,217 walls none reaches over 30 cm into a house or 50 cm into a street
  (the floors were not checked), and one yard thing stands in a wall.
- **No house in another in the grown towns** (`packHousesSteps`): each is tried
  as the box it is drawn as, then smaller, then a little further on. In
  another house, 3,312 -> 0 of 14,257 at 30 E.C. and 17,392 -> 0 of 74,796 at
  -539; in a street, 2,361 -> 0 and 10,301 -> 0. Houses in all: 14,282 and
  75,184 before (Babilonia 16,372 -> 16,725; the most lost: Hazor 302 -> 267,
  Belén 164 -> 146). The ground they cover fell 7-8 %, part of it the old
  overlaps. Building them takes longer: in Node on a busy PC 2.4 -> 6.2 s for
  all of 30 E.C. and 10.5 -> 20 s for -1000 (in the worker in the app); not
  timed on a quiet one. No figure of the 21 story scenes ends in a house or a
  yard wall in its years.
- **The temple mount's foot** (rockFoot.ts): rock and loose blocks along the
  walls, clear of the gates; courses and blocks of another tone down to the
  ground (they stopped at the court's base before): the mount goes
  from 22,430 to 37,364 triangles. The masonry's wide
  variation is laid across each face: laid over the ground it drew every
  tall wall in upright streaks.
- **Shadow pieces** (castPieces.ts): cut twice, by squares of 160 m for the
  nearest map (a sorted list of triangles, 12 bytes each, only near the camera:
  about 1.6 MB at Jerusalén) and by count for the wide maps. In the nearest
  map, counted from its camera's bounds with `?sombras=1` at 30 E.C.: on
  Jerusalén's street 10 draws of 115,000 triangles -> 11 of 47,000; before the
  temple mount 10 -> 26 draws, 115,000 -> 76,000; by Herodes' palace from
  300 m 10 -> 31 draws, 115,000 -> 89,000. The wide maps draw 12 pieces of
  134,000 (the temple mount has more triangles). Squares in every map for
  every town cost 28 MB and hundreds of draws.
- **Draws and triangles** at the same cameras, before -> after: the steep
  quarter from above 155 -> 152 and 4.58 -> 4.39 M; Jerusalén's street
  219 -> 234 and 5.26 -> 5.11 M; from 300 m 132 -> 134 and 2.94 -> 2.73 M; from
  1 km 128 -> 129 and 3.83 -> 3.61 M; Babilonia from 1 km 79 -> 78 and
  4.16 -> 4.02 M. The frame time was not measured: the PC was in use.

### Towns and buildings, sixth round: arriving at a great town (2026-12-23)

- **The packing's time**: setting houses down by their own box (fifth round)
  had doubled the towns' building. A profile put half of it in looking up
  street points, little in house against house. Now the streets are flat lists
  read only in the cells the house reaches, a spot already taken is told before
  its nearest street is looked for, and a new alley's search for a street near
  it stops at the first. Still no house in a house or a street.
- **In Node** (busy PC, runs of the three builds in turn; before the fifth
  round / after it / now): all towns of -539 7.9-9.6 / 16.1-19.5 / 5.5-6.6 s; of
  -1000 5.7-6.6 / 13.2-15.3 / 4.5-5.3 s; Babilonia at -539 2.2-3.0 / 3.1-4.5 /
  1.2-1.7 s; Jerusalén at -1000 (medians) 81-104 ms before, 65-70 now.
- **The town in the river**: a change of year keeps the towns of the year
  before until all the new ones are built. Coming from 30 E.C. to Babilonia at
  -539, its grid town of 30 E.C. stood in the river of -539, which came at once.
  The same before the fifth round (13.8 s), longer after it (31.8 s), 12-13 s now.
  The river now comes and goes with the town shown (`eraShown`).

### Towns and buildings, seventh round: how towns arrive (2026-12-23)

- **The giant boxes** in front of the camera after a cut or a flight were the
  symbolic towns (`cities.ts`, houses ~200 m wide), shown until the real towns
  came: with that group hidden the old build shows none. Each of their blocks
  now goes at its own distance, 20 to 40 km from the camera
  (`webgpu/blocks.ts`). Nothing stands there until the town is built.
- **The towns round the camera first** (`towns.ts` `showEarly`): the nearest
  are built first, sorted again when the camera flies away, and shown before
  the rest of the map's. The towns' work also goes on while pipelines compile
  (it draws nothing): held, the first town waited 6-8 s on a fresh page. A
  near town first shown on coarse ground is replaced by the exact one later
  (Capernaúm 326 -> 317 houses).
- **One relief for building**: every town is built for the relief near the
  ground. Built during a flight, Jerusalén's platforms were nearly five times
  too tall: the view's target was lifted 157 m and came down at 33.5 s; now it
  goes straight to the platform's 41 m.
- **While zooming**, towns, walls, blocks and great buildings are stretched to
  the relief drawn, and set on it again together at the end. Largest lag over
  some 300 blocks, 15 to 200 km in 6 s: 5,108 m -> 434 m (what is left is the
  platforms' own height).
- **People in Roma** were cut into blocks of 15 cm: copies are now measured
  from a point near the camera, not from the map's middle. Clean from ~5 m, so
  Pablo's house in Roma can be filmed nearer than the 15 m chosen for this
  (the shot is left as it was).
- **Blocks and great buildings** are listed only for the towns within 30 km
  of the view: a town farther than that stands without its platform or ziggurat. The same
  settled views: Jerusalén 160 -> 131 draws, 2,604k -> 2,244k triangles;
  Babilonia 101 -> 102 and 2,309k -> 2,005k.
- **Nothing goes at a rebuild**: a new mesh waits hidden for its pipelines
  (`sceneWarm.ts`), and one that replaced its like did too, so the Temple's
  platform went for a moment at each rebuild. Those are now shown at once
  (`userData.warmed`). Footings and yards wait
  for half of the nearest town's house models, once a page and 20 s at most: a
  later year whose houses aren't in yet can still show yards alone.
- **Shaders in turn** (`sceneWarm.ts` WARM_FIRST and the rest): some 150
  compiles wait in one line on a fresh page. Now the houses go first, then the
  other models, the cross-fades, and what is made ready for later. Betania's
  houses were drawn at 10.8 s, now at 6.0.
- **Times** (first real town in place, old build / new, turn about; the card at
  1-31 % before each run): Capernaúm 30 E.C. on a fresh page 18.6-20.0 /
  2.8-3.0 s, its houses in the pictures at ~20 / 6 s; Jerusalén 1000 a.E.C.
  after 30 E.C. 6.3-7.0 / 0.3-0.5 s; Babilonia 539 a.E.C. from Jerusalén
  9.5-10.8 / 3.0-3.3 s. All the map's towns are in at 10-12 s, as before or
  sooner. The year change's longest frame (`--hitch year`, one run each): 150 / 83
  ms. Not timed on the phone proxy.

### Towns and buildings, eighth round: near by, and while they change (2026-12-24)

- **One town at a time** (`towns.ts` `coming`, `showComing`): the walls, yards,
  great buildings, streets and pads were swapped 0.35-0.45 s before the houses,
  whose 400,000 copies take that long to be placed. Now they come in the step
  that puts the copies on screen (`webgpu/models.ts` `set(..., shown)`), and
  only once the files of the towns near the camera are in and their draws
  compiled (`bring`, 5 s at most). The old town stays whole till then
  (Jerusalén ~1.0-1.1 s, Babilonia ~2.4-2.6 s after the change). Left: the new
  Babilonia stands on the old fields for ~0.2 s and gets its river ~0.4 s
  later; Jerusalén's old fields also go ~0.2 s later.
- **Its frame**: all of it at once made that frame longer (153 ms at
  Babilonia), so the walls and great buildings are put in the scene ahead with
  a count of 0: their buffers reach the GPU in the frames before
  (`bringWalls`, `bringMonuments`). The streets are painted one frame later.
  Longest frame round the swap, old / new, card at 34-60 %: Babilonia
  138-140 / 72 and under 70 ms; Jerusalén under 70 / 80 and under 70. Phone
  size: Babilonia 138-139 / under 70 ms. Later, away from the swap, both builds
  have a stray frame of 100-146 ms now and then with next to no script in it
  (new: 146 at 9.3 s and 109 at 8.6 s; old: 136 at 0.4 s, 100 at 11.7 s).
- **Great models with their town**: their files are asked for when the town is
  sent to be built (`bringGreat`), its houses' when it comes back
  (`bringTown`). Fresh page, seconds from the start of the flight, two openings
  each, old / new: the Temple 8.5, 8.0 / 4.6, 4.9; the ziggurat 7.7, 5.9 / 4.4,
  4.3; first houses in Babilonia 5.4, 4.9 / 4.4, 4.4 and Capernaúm 4.0, 3.8 /
  3.3, 3.0.
- **No far stand-in** for the platform or ziggurat of a town over 30 km away:
  hidden and shown from the same cameras, the Temple's platform is plain at 10
  km; at 20 and 31 km it is a pale spot some 10 pixels wide, half of it under
  the town's name and dot.
- **Trodden ground**: every house lays a ragged patch 17 m round into the
  roads' near mask (kind 5, as the hamlets' houses), a shade off the streets.
  The mask's quads are now in typed arrays (Babilonia has some 25,000).
- **Fewer lanes** in the grown towns (`townPlan.ts` LANE_EVERY and the rest):
  one every 44 and 36 m, joined at 14 m, where it was 28, 22 and 9. At 30 E.C.
  257 km of street became 158, with 16,533 houses for 14,364; Mahanaim 26.6 m
  of street a house became 11.3. No house in another or in a street (all four
  years). Cutting back the loose ends instead did nothing: every end has a
  house by it.
- **Yard walls**: most of those standing alone were the shared courtyards',
  whose houses are narrower than the yard. Each side is now walled wherever no
  house stands against it, up to the house. 1.5 m tall instead of 1.9; in
  Galilee the basalt is laid in brown mud, as the houses' walls are.
- **Tall bases** (Rabá, Jerusalén's south slope): not touched.

### Towns and buildings, ninth round: houses buried by their own pads (2026-12-24)

Closed: 76 of Jerusalén's 4,400 houses 20-34 m under the ground on some fresh
pages, and the older row of 74 houses off the ground "for a while" (wave 5).
One fault. With them went 1,981 models, 2,210 blocks and 298 parts of walls.

- **Cause**: the scene levels the ground under a town's own pads only when the
  town is shown (since 0c82c39, 2026-12-16: levelled before, the old town's
  houses hung over it). But a town built on one version of the ground and
  finished on the next was stood again before that (`regroundOne`), so on
  ground levelled by the pads of the town shown until then; on a fresh page
  those come from the coarse heights. It mended only if something built it
  again later. It stays when the last fine tile is in before the town is sent
  to the worker and the ground's version grows after (some 270 ms later): the
  tiles are the same, so the town passes for exact. The bad runs are those
  with an eighth rebuild, begun just after Jerusalén was sent.
- **Fix**: `regroundOne` reads the ground as it will be with the pads of the
  towns about to be shown (`groundWith`, pads.ts `levelledBy`), and so do the
  walls and the great buildings' feet. What was read is kept until the pads
  under that town change, not any pad on the map. Nothing is built again for it.
- **Count**: `towns.offGround()` (agent-brief.md, the map-test skill).
- **Measured**, fresh tabs at Jerusalén 30 E.C., read at 10, 20, 30 and 45 s:
  before 4 of 11 buried, after 0 of 23 (10 before and 10 after merging
  d865976, 3 after a step of Jonás). The bad order made on purpose
  (`reground([], [])` while the worker has the town): before, 2,384 and 1,052
  models off in Jerusalén's two year changes; after, 0. Jerusalén is built 4
  times on a fresh page, before and after, in 7 rebuilds (8 now and then).
- Left: a tower or gate stands on the mean of the ground under it but is moved
  by the ground at its middle, so when a wall is stood again it can shift by
  up to 1.5 m.

### Towns and buildings, tenth round: how a town arrives and stands (2026-12-24)

Measured in Chrome for Testing on the PC, builds in turns, main at 93a3d03
(later d5e8384) against the branch; ranges are of all the tabs.

- **Built once on arrival.** Jerusalén's four builds on a fresh page were: far
  from the camera, without yards; on the coarse ground, with yards (shown
  first); on the fine ground; and that one again, asked for while its answer
  was being unpacked. The ground and the towns are now told where the camera is
  going (`setBound`; `sceneGround.ts` asks for those tiles first), a town waits
  up to 0.9 s for them (`GROUND_WAIT_MS`; 3 s when they are on their way), and
  one being unpacked is not asked for again. Five fresh tabs each, before /
  after: the step in the temple 3 builds / 1, a flight to Jerusalén 4 / 2 (the
  other is of the page's opening year); first houses 3.33-3.62 / 3.38-3.71 s;
  the boy 6.01-6.27 / 3.23-3.52 s, María 9.52-9.64 / 3.72-3.98, the teachers
  6.01-6.52 / 5.64-6.07. `temple-herodes` is drawn at ~10 s in both builds,
  though the flight draws it at ~3 s: probably when the shot turns to it.
- **Walls with the town**: an empty wall mesh is in the group from the start
  (`townWalls.ts` `standIn`), so their pipelines are made before the first town
  is: 4.41-4.65 / 2.93-3.20 s.
- **A year's town, fields and river at once** (`fieldsIn`, `aheadSteps`,
  `showAhead`): the fields the new towns will have, off the roads they will
  have, are laid out and drawn while the old town stands, and shown in the
  frame of the swap. Before: 0.15-0.25 s on the old fields, then bare land till
  1.8-2.4 s (Babilonia 3.8 s, its river 0.2 s after it). After, all in one
  sample: Jerusalén to 1000 a.E.C. 1.1 s (town alone before 0.8-0.9), back
  1.6 s (1.0-1.1), Babilonia 2.7-2.9 s (2.2). The hold is 6 s at most.
  Their trees and vines follow in a few ms a frame (`plantSome`): planted in
  the swap's frame they held it 220 ms on the phone proxy.
- **Phone proxy**, two tabs each, before / after: town 5.7-6.6 / 9.4-11.7 s;
  its fields right at 13 s or later / with it; worst frame 335-351 / 280-301 ms
  there, 209-283 / 195-247 back. No step of the fields over 8 ms. Steps over it
  that were there before: "models place" (47-50 ms), "cities" (49-58), "towns
  early".
- **Low walls along steep slopes** (`bankSteps`): where a base is over 2.3 m,
  retaining walls level along the slope, before its lowest corner and, over
  4.2 m, from its sides halfway up; at least three lengths long, clear of
  streets and houses, some with a vine, an olive or jars. Taller bases have a
  row of cellar windows a storey (`webgpu/blocks.ts`). 16,533 houses at 30
  E.C., as before. A viewer who had not seen the code, after two rounds:
  Jerusalén "yes, at a glance", Rabá "no. It is still villas on pedestals, now
  with stray beams between them".
- `offGround()` 0 in every reading, on the final build: five fresh tabs at
  Jerusalén 30 E.C. (at 10, 20 and 30 s), to 1000 a.E.C. and back, two changes
  0.6 s apart, Babilonia 539 a.E.C., and all but Babilonia with
  `?memoria=baja`. Jericó keeps 144 fields terraced, of 143 on steep ground.

- Found by the main session after the merge (d0c23a5): a story opened as soon
  as a fresh page had its map (`chooseJourney`, then `goToStep`) threw in
  four or five frames, `setPipeline` without a pipeline, twice in two
  openings of Jonás at Nínive; the build before wave 10 did not (two
  openings). The walks' passes (`gait`, `carry`, `settle`) were compiled off
  the frame since 95ad97e (2026-12-18) but run without waiting for it; with
  the towns and their people coming sooner, the frame now got there first.
  They wait as the feet's passes do: three clean openings after.
- Checked by the main session on the merged build: houses and fields change
  in the same tenth of a second at Jerusalén (2.4 s to 1000 a.E.C., 2.1 s
  back, one run each, right after a story); seven year changes 2 s apart
  each swapped the town, none held it; Nazaret, Siquem, Puteoli and Nínive's
  staged people stand clear of the new slope walls; Jericó's trees at rest
  (11,889 twice, 15 s apart). Not confirmed by it: the count of builds, María
  at 3.7-4.0 s (she has a copy at 3.9 s but is first drawn at 9.8-10.1 s, as
  the Temple is, in two openings) and the teachers' 5.6-6.1 s (6.7-7.0 s
  here), nor anything on the phone proxy.

### Towns and buildings, eleventh round: houses that belong to their hill (2026-12-24)

- **Cause of the pedestals:** houses were laid square to streets that run
  aslant over the slope. Rabá's had 4 m of fall under half of them, 7.6 m
  under a tenth; bases 2.4 m (half) to 10.3 m, cut to a wedge.
- **Houses turned to the slope** (`townSlopes.ts`, new): one with over 2.6 m
  of fall on a slope over 0.2 faces down it, its back dug in (at most 0.62 of
  its height). One too deep for the hill gives way to another kind of its land,
  or is made shallower; clashes are moved apart by 3.2 m at most. No seeded
  draw is used, so the rest of a town's plan stays. Bases now, m at 50 / 90 /
  100 % of the houses, before / after: Rabá 2.4 / 5.5 / 10.3 to 0.6 / 1.4 /
  3.9, Jerusalén 0.9 / 2.9 / 6.5 to 0.6 / 1.2 / 2.1 (fine ground, browser).
  2,340 to 2,296 houses at Rabá, 3,468 to 3,458 at Jerusalén.
- **Terraces before the doors** (`bankSteps`, rewritten; `KIND.terrace`):
  earth level with the floor behind a low wall, steps at one end, and a lane
  on along the slope to the next house, terrace or street.
- **The floor is read at the front wall, not at the box's edge** (`SET_BACK`):
  a model's front stands back 0.2-0.7 m under its eaves, and on Rabá's 0.8
  slope the hill rose half a metre in between, over the doors and between a
  house and its terrace. Two guesses (the front's middle; the box's edge) did
  not mend it: the houses' own numbers did (drawn and sampled ground agree to
  1 cm there).
- **Stone** (`webgpu/blocks.ts`): courses of ashlar on pale stone, mud brick
  on tan, field stone otherwise; rows slid so the picture does not repeat.
  Galilee's bases and Babilonia's yard walls in their houses' own material.
- **Towers** keep the ground at their own middle (`cityWalls.ts`), so a wall
  stood again no longer moves them; `offGround()` lost its 2 m allowance for
  walls and still reads 0.
- **Source:** Perspicacia «Casa» and «Ciudad» (read this day) do not say
  hill towns stood on terraces; comments that said so are corrected. «Casa»
  tells of foundations on the rock or as deep as the stone wall over them.
- **Fresh viewers**, pictures only. First: terraces "detached from their
  houses", house bottoms "cut raggedly by the ground" (mended after). Second:
  Rabá "partly, closer to no" (one house everywhere, separate stone boxes, steps
  that end in dirt, streets "like flat stickers"), Jerusalén "partly, closer to
  yes" ("too empty", no real streets). Left as rows in open-map-work.md.
  Pictures: bench/results/towns11 (before-*, a5-*).
- **Arrival, before / after**, fresh tabs in turns, first houses (median, s):
  Jerusalén 3.87 / 3.36 (five each, quiet PC, a build before `SET_BACK`) and
  4.82 / 4.84 (five each, `SET_BACK` in, GPU busy with other work); Rabá 4.07 /
  3.80 (three each). The last change of blocks: Jerusalén 11.3 / 10.4 s, then
  18.6 / 22.6 s in the busy run (later in four of five pairs: not known whether
  it is the code or the load); Rabá 15.2 / 14.6 s. Worked out in Node, the
  worker's build is 0.1-0.2 s longer at Rabá, Jerusalén's within the noise.
- **Walking:** a terrace before a house blocks the walk (`surfaceAt` does not
  know its top, so a walker went into its earth); read in code, not walked.
- `check:casas`, all four years: 0 overlaps, 0 in a street, nobody in a house.
  At 30 E.C. 16,484 grown houses (16,533 before) and 116,160 on grids
  (117,526): the rest found no room once turned.
- `offGround()` 0 once `busy` is false in every tab. The slowest took between
  20 and 30 s to get there on the busy PC, on both builds.
- Checked by the main session on the merged build (243047f), fresh tabs:
  Jerusalén 30 E.C. three times and Rabá twice, `offGround()` 0/0/0 once not
  busy, also after a year change to 1000 a.E.C. and back; a house and two
  people tapped; no wrong slots, no stale polls; the temple step and Lázaro
  open with nobody off the ground; Jericó's terraces and trees as before
  (144 of 457 fields terraced, 11,889 trees). Rabá's tall bases are gone in
  two live views. Not measured: arrival times.
- `lastRebuild.restarts` at the temple step opened at once reads 10-11 on
  the builds before and after this round (86fbddd, 243047f, final), on a
  loaded PC: the count does not tell this round's code from load.
- A far town dips while a page arrives (Betel's houses ~20 m under the drawn
  ground for 6-12 s, then right): on the build before this round too. Its
  row is in open-map-work.md.

### Towns and buildings, twelfth round: a hill town of more than one house (2026-12-24)

- **Houses** (`townSlopes.ts`, `townData.ts` `localHousesFor`): Greek and Roman
  towns of the land of Israel and round it mix in the country's own flat-roofed
  houses (half, a guess, said so in the code), deep kinds are drawn a little
  smaller, and on a steep slope a second house stands wall to wall with the
  first. Rabá: `house-cla-m1` 1,566 of 2,296 before, 856 of 2,482 after, the
  rest of five other kinds. Wider plaster and roof tints for all classical towns.
- **Streets** (`townStreets.ts`, new): loose ends cut back to the last house or
  crossing and drawn narrowing; worn edges, smaller stones, earth over the
  flags. Steps painted where they climb were tried and taken out: about 2 of the
  3 ms the new streets cost at 4K, and a viewer took them for paint. Paths 1.3 m wide from the foot of the
  doors' steps to the street, where one can be reached within 26 m.
- **Terraces**: a shape of their own (`bank`, `cities.ts`): leaning wall, uneven
  top. Earth piled at the foot was tried and taken out: a viewer took it
  for the underside of a floating plinth.
- **Jerusalén's south slope**: a house's grey slab is sunk or earth-coloured; a
  yard's store has a plank door, lintel and beam ends; jars and barrels stand on
  the terrace by a door or are left out.
- **Walking** (`townQueries.ts` `terraceAt`, `blockedIn` with the feet's height):
  up the steps onto a terrace. Browser, Rabá: 141 of 151 flights tried climbed, 10
  stopped by something beside them.
- **Towns under or over the ground** (`towns.ts` `sunk`): a town shown early
  on coarse ground was not stood on the finer tiles until all ~150 towns were
  built (15-25 s): up to 14,890 models off, Rabá 80 m under or 400 m over. Now
  mended 0.4 s after the tiles rest near the camera, 1.5 s farther off, on a
  timer of its own: asked only as a town came from the worker, it waited 8 s
  behind Jerusalén on a busy PC. Left: towns 3 km and more from Betel are off
  for 3-4 s.
- **First houses** (`showBlocks`): a town shows once half of its *houses* can be
  drawn, not half of its kinds, and its commonest kinds are asked for first. With
  six kinds for three Rabá came 0.7 s later in five pairs of five.
  After: medians of five in turns, busy PC, main and this: Rabá 4.05 and 3.99 s,
  Jerusalén 4.13 and 4.11 s.
- **Cost at 4K** (3840x2160, scale held at 1.5, main and this in turns, PC busy,
  GPU ms). First build, in a quiet hour: Rabá from close 21.4 to 24.5, Jerusalén 22.0 to 24.2.
  Final, lowest of two runs each beside main's: Rabá from close 21.2 to 22.1, Rabá wider
  23.2 to 23.3, Jerusalén 21.8 on this against 21.5-21.8 of main's quiet runs.
  So Rabá from close may still cost some 4 %; the noise is larger than that.
- **After a code review** (2026-12-25; counts from Node, 30 E.C.):
  - A walker who stepped off a terrace stood with half a body in its wall and could
    not move again. He may now go along it or away, never deeper; cracks of up to
    18 cm between two terraces are closed, and he does not step down into a slot
    with no way on. 0 stuck of 960 walk-offs over 0.6 m at Rabá and Jerusalén (all
    of 999 before), nobody up a wall or into a house. Flights climbed 264 of 274
    (263 before); why ten are not was not looked at.
  - The streets' worn edge is worked out only where the mask has a street.
  - Terraces have a back again. A second house keeps 1.6 m clear before doors:
    houses with another within 1.2 m of the door, Jerusalén 111 to 2, Rabá 82 to
    52, Belén 16 to 8. Fewer second houses: Jerusalén 3,871 (3,436 without any),
    all houses 117,969 on grids and 16,768 grown.
  - Paths keep off shared courtyards' walls (Belén 18 and Betania 12 to 0), and are
    laid only while a texel is under 2 m. The paved bit only from half coverage.
    Sunk towns are mended with none by the view's aim, or one still to build. These
    last three by reading, not measured.
  - Rabá from close at 4K, two turns each, PC very busy (GPU ms, lowest): main 35.7
    and 34.1, this 28.4 and 29.0; medians 36.2 and 34.5, 32.9 and 34.3. But the
    95th percentile of the frames was worse both times: 48.5 and 49.6 to 70.5 and
    71.5 ms. Not explained; to time again on a quiet PC.
- **The worker under `npm run dev`** (`bundledWorker.ts`): there every chunk takes
  its name from the list in turn, and our start dropped the first. 152 towns
  now come from it, none built on the page.
- **Houses at 30 E.C.**: 118,973 on grids (116,160 before) and 16,991 grown
  (16,484); Jerusalén 4,079 by the check. The rise is the second
  houses, not overlap (`check:casas --all --max 0`: 0 overlaps, 0 in a street).
- **Fresh viewer**, pictures only, before the last changes: Rabá "partly, closer
  to no" (floating plinths with "brown undersides", emptiness, "the same three-storey,
  red-tiled block everywhere"), Jerusalén "partly" ("far too sparse", terraces and
  stairs "look attached to the slope", copy-paste houses). With the brown band
  out, a second one: Rabá "no" ("isolated houses on separate plinths, with empty dirt
  between", the red-roofed block "wrong for the period", "stairs, painted steps and
  streets that connect to nothing"), Jerusalén "partly; good from afar, weak close up"
  (on pictures framed wrongly). The painted steps went after it; no third viewer.

#### Checked by the main session on the merged build (2026-12-25)

The first review of the merged tree (three readers in Node, each finding run
again by a second agent) sent the branch back with one blocker and six faults;
the second, on the fix round, found nothing that blocks. What it leaves:

- The walker. The author's test walked off terraces in the four square
  directions only, on Node's ground (see below): 0 stuck of 960. On the page's
  own tiles and relief, in eight directions, 17 of 1,822 walk-offs at Rabá and
  19 of 2,079 at Jerusalén still ended stuck for good, in a gap aslant between
  a terrace's foot and a house: each axis alone went deeper into one of them.
  Fixed here by the main session (`walk.ts`: the whole step first, then one
  axis at a time): 1 and 6 stuck, 0 and 1 of them for good, by the reader's
  test on the real file. Left: `pit()` probes a 0.5 m jump the walker cannot
  make.
- Older, shown more by the walkable terraces: a house stops a walker only as a
  3.7 m circle, and two thirds of Rabá's houses are over 7.4 m wide, so he goes
  up to 2.8 m into their ends (120 of 1,688 walks over 1 m at Rabá).
- `check:casas` and every Node count of this round build towns on the coarse
  map at full relief, hills 4.67 times steeper than the page draws near a town
  (relief 1.5/7 on the fine tiles): Rabá 5,708 terraces there, 3,114 on the
  page; Jerusalén 9,970 against 2,965, and 3,871 houses against 3,565. The
  check should load the fine tiles and the near relief.
- Paths: still wider than a 2.5 m street on the 1.71 m ring (camera 480-720 m),
  and all gone at once past 720 m. Five paths still start through a courtyard
  wall (Meguido, Magadán, Corazín, Jabés-Galaad, Anatot), of 351 before.
- A mend while a year change is still building can show a near town in the new
  year beside a neighbour in the old one (`showEarly` no longer waits for all).
- The slow frames at Rabá (p95 70 against 49 ms in the author's two pairs) did
  not come back: `bench:mapa`, raba-calle, 3840x2160 held, uncapped, main
  (2b32388a) and the merged build in turns, three pairs, PC busy: mean 32.6 /
  29.4 / 24.3 ms on main against 25.0 / 27.9 / 23.9; p95 57.1 / 49.5 / 39.6
  against 41.5 / 49.4 / 28.0. A reader found nothing in the branch that runs
  at rest and could take 20 ms.
- Looks (1280x720, `bench/results/merge-towns12b`): Rabá from the street, 80 m
  to 1.2 km, from behind and straight down: mixed houses, streets that arrive,
  no terrace open at the back, no errors. Open ground east of Jericó: no street
  spots; pale patches at 300 m that the street code can no longer paint.
  Jerusalén's south slope was not framed.

### Towns and buildings, thirteenth round: the walker and the check (2026-12-25)

All measured in Node, on the page's own tiles and relief.

- **`check:casas` stands each town on the page's ground**: the fine tiles of
  `public/terrain/` and the near relief (1.5/7, read from `scene.ts`). Houses as
  the real `towns.worker.ts` gives them in Node: Jerusalén 3,565, Rabá 2,413,
  Hebrón 365, Belén 189, Capernaúm 373, Babilonia (539 a.E.C.) 15,545. `--all
  --max 0` passes, with no new fault; 40.6 s against 49.5 s (fewer terraces).
- **A house stops a walker by its own turned box**, and so do the great
  buildings that are models, which he walked through. 300 walks of 60 s along
  the streets, deepest into a house and share of the houses reached that he
  entered over 0.3 m: Rabá 2.89 m, 67 %; Jerusalén 2.23 m, 60 %; Capernaúm
  1.66 m, 56 %; Babilonia 2.98 m, 66 %. Now 0 at all four, nobody stuck.
  The story's camera keeps its 3.4 m circle, so its shots stay as they were set (0-13 of 20,000
  points answer otherwise: thin walls the old test missed).
- `blocked` looks in squares of 12 m listed once a town (5-26 ms): 100,000
  questions at Rabá 4.6 s to 0.14 s, Jerusalén 14.8 to 0.37, Capernaúm 0.50 to
  0.02, Babilonia 27.5 to 1.7 (the rest is `wallBlocks`).
- **Ways out**: `pit()` follows the ground in paces of 10 cm in place of one
  0.5 m leap. The walk-off stuck for good at Jerusalén had fallen 0.68 m between a
  terrace and a house's footing; the leap at 45 degrees was free, but no pace that way was.
  Where neither axis is free he takes the nearest way that is.
  Off terraces: 0 stuck of 4,328 walks at Rabá and 4,240 at Jerusalén (1 and 6).
- **Doors' paths**: the five of the twelfth round are of the coarse ground. On the
  page's there were 11 in four years, of 9,129: Gat and Rabá (-1000 and -539; Rabá
  two each), Laquis and Bet-san (-300), Jerusalén and Mahanaim (30; Mahanaim two).
  Steps beside a door ended against a yard's wall and the way from their foot to the
  path's first point was never tested. Six are left to the front now; five have no
  clear way and no path. Houses, yards, blocks and streets are the same in every town.
- Seen once in the browser (`bench/results/towns14`): at Rabá he walks at the end of a
  12.4 m wide house, stops 0.30 m from its wall (his body's radius) and slides
  along it; a story step opened at once on a fresh page, no errors.

#### Checked by the main session on the merged build (2026-12-25, thirteenth round)

A code-only review (three readers in Node, each finding run again by a second
agent; scratch folders `rev14-walker`, `rev14-doorpaths`):

- The box test is right: 400,000 points a town against every house's turned
  box at Rabá, Jerusalén, Capernaúm and Babilonia: none called free inside a
  box, none called blocked outside one. The index is thrown away with its
  town (no stale answer found); only the walker and the story's camera ask
  it, and the crowds stand where they stood (the same hash of people for 147
  towns at 30 E.C.). A walker started inside a house gets out (Rabá 377 of
  500 shut in before, 4 now).
- The houses' check builds the towns the worker builds (same reach, level
  order and relief; counts agree), and still fails on a planted fault.
- One regression, fixed here by the main session: at Babilonia 539 a.E.C. the
  Ishtar gate's new side box stood across the wall's own gate and the main
  street, 9 m beside its middle (147 walks through each way: 141 on main, 45
  with the branch, 141 again now). The gate's sides are now as wide as its
  3.2 m arch leaves them, and a side that would close a wall gate is left out.
- Also by the main session: `check:casas -- --all --max 0` now fails for any
  town and for a house in a street (it only looked at towns on a grid; all of
  these counts are 0 in the four years today).
- Left, written to open-map-work.md: from the low end of a door's steps to
  its path's first point, 63 of 9,124 paths still pass a shared courtyard's
  wall (the test starts 0.6 m past the steps); three of the four doors left
  without a path have steps that end against a wall; 109 paths begin inside a
  neighbour's footprint (older); six of Jerusalén's 12,471 street points lie
  in the city wall's collider and «Caminar aquí» can start there, unable to
  move (older).
- Seen by the main session (1280x720, one tab under the lock,
  `bench/results/merge-towns14`): a story step opened at once on a fresh
  page, Rabá and Mahanaim from the street, 200 m and above, and a walk of six
  legs in Rabá (3.9-5.7 m a leg, ending stopped at a house's wall, eye 1.6 m
  over the ground): no page errors.

### Fourteenth round: doors, steps, paths and the walker's walls (2026-12-25)

Worked in Node only; nothing here was seen in a browser. Counts are of the
towns of -1000, -539, -300 and 30 (463 town-years) unless a town is named.
Houses, streets, people and animals are the same as on main in every one. The
first version left too many doors bare and drew 11.6 % more blocks; the second
cut the shared courtyards' walls at the doors, and they read as loose stubs.
This is what stands after the third.

- **Doors' steps** (`townDoors.ts`, new) are laid last, when all they could
  run into stands: along the front, else on the door's other side, steeper,
  narrower (0.8 m, nearer the door), straight out (3 m high at most, twice the
  door's rise at most), then without room to step off, then only a stone
  landing. None is steeper than 52 degrees (7 before). Of 13,531 doors that need them
  10,521 stay on their side, 1,602 are mirrored, 185 steeper, 501 narrow, 60
  straight, 309 have a landing, 353 are bare. 1,080 flights (doors' and
  terraces') run through a courtyard's wall, 1,620 on main: the wall can stand
  half a metre before the door.
- **Doors still without a way down**: 176 stand 1.5 m or more up: 84 bare (7
  with 3 m open before them) and 92 with a stone landing (56 with 3 m open).
  A landing's block is up to 2.5 m high and reads as a pillar, and no walker
  can climb it: its top is over the 0.55 m he steps up. Not solved.
- **Terraces** try the same, and one less deep where only so its steps find room.
  Those of main that kept their terrace and lost their steps: 2 (Mahanaim
  -1000 and -539, Tirza 30). Terrace groups without steps 1,970 to 467. Of all
  flights, 2,071 reach more than 0.4 m over a street's edge, where the crowd's
  people walk through them (1,875 on main, counted the same way). Not solved.
- **Market stalls** are listed before the terraces' steps, and no steps run
  through one (main: 14 of terraces, 26 of doors).
- **Shared courtyards' walls are drawn as on main**: the same pieces in 453 of
  463 town-years. In the other 10 the way in moved to where there is room
  behind it (20 pieces replaced by 19). No door's steps stand in a way in.
  Courtyards nobody can enter: 3 (Hazor -1000 and -539, Laquis 30).
- **They stop nobody, as on main** (the main session, before the merge): the
  branch made them stop a walker except right at a door (`atDoor`), and that
  is taken out again. See "Checked by the main session" below.
- **Blocks**: 382,083 on main, 382,528 now; Babilonia -539 12,329 and Menfis
  3,560, both as on main.
- **A year changed under a walker** (`walk.ts` `setDown`, called as the new
  towns are shown): if he stands inside something and no step is free, he is
  set down at `streetNear`. Of 2,500 standing points, frozen before and now:
  Belén -1000 to 30 115 and 0, Jerusalén 58 and 0. He is moved 10 m (Belén)
  and 29 m (Jerusalén) in the median, 101 m at most. The same year built again
  moves nobody.
- **Doors a walker cannot stand at, and starts shut in between a wall and a
  front**: the branch's counts were taken with the courtyards' walls stopping
  him, which is not merged; they are not repeated here. One walk of some 350
  at Rabá -1000 still ends shut in, on main too (another spot): he drops off a
  terrace into a slot behind a house (open-map-work.md).
- **Paths**: 9,124 to 9,109; none through a wall or a house (63 a courtyard's
  wall, 4 a yard's and 106 a house before), none too tight (103 before).
- **Streets too tight**: 196 to 20; 176 had a yard's wall across their last
  stretch. The yards and terraces ask the street every 2 m now, and lost what stood in it.
- **Household things** in a street: 570 on main, 0 (asked after the draws). In
  all 254,373 of 256,216: those touching a street's edge or a flight are gone too.
- **Steps through a market stall or a wood pile**: 82 on main, 1.
- **«Caminar aquí»** passes over points where the walker is blocked (45 of
  1,213,578 street points, in six towns). Babilonia's gate: 141 of 147 each way, as before.
- **`wallBlocks`** asks only the parts in the squares beside him: 100,000
  questions at Babilonia 1,274 ms to 16; 0 answers differ.
- **Build in Node**, medians of two runs of six, main and now: Jerusalén
  837/759 and 879/814 ms, Rabá 314/285 and 373/359, Babilonia 2,329/2,124 and
  2,217/2,248.
- **The Ishtar gate** was only looked into (open-map-work.md): nothing changed.

#### Checked by the main session before the merge (2026-12-25)

Three rounds. The first was sent back after its review (1,040 doors without
steps, 44,000 more blocks). The second cut the courtyards' walls at the doors:
my pictures of Babilonia showed loose stubs, and its review counted 4,135 of
23,722 courtyards with a second opening. I decided the walls are drawn as on
main. The third did that, and its review (one reader, one adversarial check,
Node only, scripts in the session's scratch folder `r3-review`) confirmed the
drawn claims: courtyard walls identical in 453 of 463 town-years, 20 pieces
replaced by 19 in the other 10; stalls identical everywhere and no flight in
one; 1,080 flights through a courtyard's wall against 1,620, none new in kind.

- **Taken out by me: the walls that stop a walker.** The third round made the
  shared courtyards' walls solid for the walker, with an opening 0.6 m to
  each side of a door's line. The review walked the real `walk.ts` to such
  doors and tried to leave: 33 of 462 walks at Belén 30, 104 of 1,188 at
  Capernaúm 30, 29 of 288 at Nazaret 30, 159 of 1,620 at Rabá -1000 and 63 of
  1,200 at Babilonia -539 ended where he could not get 1 m away (0 on main
  and in the second round). He goes in at the door, slides along the front
  out of the opening, and is then inside the wall with the front at his back.
  `townQueries.ts` now lists those walls for nobody, as main does (a comment
  there says why). The same test on the merged code: 0 of 468 walks at Belén
  30 and 0 of 1,656 at Rabá -1000, as on main. The longer walks (six legs)
  end shut in 0, 1, 1 and 3 times at Belén, Capernaúm, Nazaret and Rabá -1000
  (main 0, 1, 1 and 2; the same spots but one at Rabá, by a terrace).
  So a walker still goes through those walls, as before: the row is back in
  open-map-work.md. What would settle it is gates in the layout, not a rule
  in the walker's questions.
- **What is drawn differently from main** (the review's table, 463
  town-years): steps 23,218 to 24,367 (3,365 gone, 4,514 new, in 187
  town-years); terraces and landings 29,413 to 29,373; yard walls 93,478 to
  92,999 and yard floors 32,588 to 32,404 (those across a street); jars
  197,176 to 196,475, wood piles 30,846 to 29,961, looms 28,194 to 27,937,
  vines 1,978 to 1,952, olive trees 728 to 720 (those in a street or a
  flight). Every other kind is identical.
- **The set-down** (`walk.ts` `setDown`) never moves a walker who is free
  where he stands (0 in every run of the review), and nobody is left frozen
  after Belén, Jerusalén, Jericó and Hazor change year. It tries only 16
  directions at 2 cm, so it also moves some who could have walked out
  (Jerusalén -1000 to 30: 58 of the 96 moved, 30 m in the median, 107 m at
  most). It runs at every show of the towns, not only a year change.
  **Since then (2026-12-25)** it feels for a way out every 3 degrees, as his
  own steps do, then looks for the nearest free place within 1.5 m, and only
  then takes him to a street. Longer steps are no test of a way out: one of
  25 or 50 cm jumps out of a city wall that his own steps never leave.
  1,500 points a run, frozen after 0 in all, moved before and now (median
  and most, m): Belén -1000 to 30 75 (9.5, 26.6) and 75 (1.2, 26.6), back 65
  (13.1, 39.2) and 64 (1.2, 34.5); Jerusalén -1000 to 30 96 (29.7, 107.0)
  and 39 (1.3, 28.1), back 3 (8.0, 9.9) and 3 (0.7, 1.2); Jericó -1473 to 30
  36 (7.9, 14.3) and 35 (4.4, 13.1); Hazor -1473 to -1000 12 (18.8, 28.8)
  and 12 (1.3, 22.6), back 6 (11.9, 23.6) and 2 (1.4, 1.4). Moved though he
  could have got 3 m away: 71 before, 9 now, by 1.4 m at most. The same year
  built again moves nobody, before or now, not even walkers led into corners.
- **A walker's step costs** (100,000 steps, main and merged): Babilonia -539
  about 1,800 and 220-290 ms, Jerusalén 30 about 600 and 260-350, Rabá -1000
  about 420 and 435-485 (the review's figures, with the walls solid; without
  them it asks a little less).
- **Seen in the browser** (1920x1080, the merged build with my change, no
  page errors): Babilonia -539's courtyards from the pose of main's picture
  are closed yards again; Samaria 30's market has no steps in a stall;
  Azecá -1000 and Jerusalén -300 keep their new steps. Walks of four legs
  at Belén 30 (three starts) and Babilonia -539 move 2 to 3.6 m a leg. A
  year changed under a walker at three spots of Belén left him where he
  stood, free: none of my spots fell under the new wall, so the set-down
  itself was not seen in the browser.
- **Not done**: the build times were not measured by me (the branch's: Rabá
  30 some 19-26 % slower to lay, Jerusalén and Babilonia level).


### Flights clear of a street, December 29

A house's first choice of steps could extend into a street even when a
second flight fit clear of it. The original flight is now a fallback when
it crosses the edge by more than 40 cm. A replacement has to leave room
to step off and extend no more than 30 cm into the street.

Local all-town comparison (`bench/results/town20-all.mjs --all`, four
years, 226 layouts with door flights). At 20 cm intervals along street
centres, intrusions over 40 cm fell from 2,068 to 760, of which 462 were
at doors and 298 at terraces. All 24,367 flights remained. No additional
bare doors, landings or intersections with courtyards. Paths increased
from 9,109 to 9,123. The houses and street points matched. Placing the
steps cost about 134 ms more across the 226 layouts together. In
`wave17-streets.mp4` and `wave18-streets.mp4` the cameras descend over
Rabá in 30 E.C. (31.952065, 35.936191) and Jerusalén in 1000 a.E.C.
(31.776544, 35.237455). Both had over a metre of overlap and now clear
the street by the geometry check. The spacing between the houses and the
repeating red roofs at Rabá still show.

## Town refactor, December 29

`towns.ts` connects the catalog, terrain, rebuild jobs, worker and model
handoff. The worker retires a request before posting its cancellation.
Keep the next plan's staged pads separate from the visible city's pads
until the model swap. `check-houses.mjs` now imports `townReach` and the
same near relief as the scene instead of parsing the scene's source.
See [model and town checks](performance.md#map-refactor-december-29)
and `scripts/test-map/towns.test.mjs` for the regression cases.

## The esplanade stood 20 cm over everybody's feet, December 29

The temple mount drew three level sheets: the ashlar's top at H, paving at
H + 5 cm, and slabs at H + 20 cm. People, courts, stairs and gates all stand
at H (`townBuild.ts`), so the slabs cut off feet, hems and seated legs and hid
every contact shadow on the esplanade. This settles the open question of the
seated legs in `jesus` 3: they were cut by the floor.

Now it is one sheet at H, the slabs themselves (`Builder.paved`), trimmed to
the mount's slanted outline, so the strip along the walls is paved too.
`Builder.prism` takes `open` for a block with no top. With one sheet nothing
can flicker: from ~860 m, six small camera moves, 0.04 pixels in 1,000 jumped
and came back (0.09 before). `check:casas` passes. Test:
`scripts/test-map/esplanade.test.mjs`.

## Towns told apart, and set on their slopes: fifteenth round, December 30

An outside review called the towns the weakest part: regular roads, repeated
roofs, thin construction, sudden foundations. All of this comes from each
house's place (`hashOf`, and `quarterOf`: noise some 55 m across, one value a
quarter), never from the seeded draws, and nothing adds a draw call.

- **Rooms and wings** (`townRooms.ts`, new): an upper room on the roof of
  12-60 % of the flat-roofed houses by quarter (2 Reyes 4:10; Perspicacia
  «Cámara superior»), rooms across the shared yards instead of only walls, and
  a one-storey wing against a house's side or back where the ground is free
  (`wingSteps`; 45-90 % by quarter). They are copies of the yards' one shape,
  whose material draws a door, windows, beams and an earth roof, and sinks the
  roof 45 cm behind a real parapet (`KIND.room`, `KIND.shed`).
- **Which house**: `recast` in `townSlopes.ts` turns most red-roofed
  `house-cla-m1` of a Greek town of the land into the land's own (Rabá 30 E.C.:
  845 of 2,413 before, 145 of 2,463 now), and some two-storey houses into low
  ones by quarter (Jerusalén -1000 and 30, Rabá -1000).
- **Winding lanes**: Jerusalén was a ruled grid, lanes 24 m apart at one angle.
  In the towns with a grid and the land's own style the lanes now bend together
  (18 m at most) and the cross streets, 45-75 m apart, wave and miss one
  block in four. A Greek or Roman grid stays ruled. All gates still reach the
  market in the seven towns looked at.
- **No fan at Mahanaim**: with the market right inside the gate, each alley was
  led to the market and ran straight at it. There (main street under 0.35 of
  the town's reach) an alley now joins the nearest lane (`growLanes`'s
  `nearest`). 196 houses became 220.
- **Yard walls**: their heights vary from 1.2 to 2.3 m, front walls stand back,
  and long parallel ones are broken by rooms.
- **Bases**: of the house's own stone, lighter or darker by quarter, darker at
  the foot, with earth splashed on it. A house turns up to 0.3 rad to its
  slope as long as its base grows no more than 0.25 m.
- **Doors**: two or more stone treads before a landing too high to climb
  where there is room (few: 8 at Rabá -1000), and a path found on a 1.2 m grid
  (`wayRound`) when neither the straight way nor one corner reaches the street.
- **Their paths** are painted at their share of a texel and fade out by 6 m a
  texel, instead of stopping at 720 m (`faint` in `roads.ts`).
- **Babilonia -539**: decided: the gate goes on the axis. The outline's corner at the
  Ishtar gate was moved 37 m west along its own edge, so the wall opens right
  behind the arch; no other gate moved and no rule for other towns changed.
  Every house and street was laid anew (15,545 to 14,730; 1,402 to 1,259).
- **Bare ground** in a village fades out past its lanes and its market.
- **The walk** (`walk.ts` `leadsOn`): before a drop, and before he is set down,
  a flood over 10 cm steps asks whether the place leads anywhere. Rabá -1000:
  1 of 500 walks stuck and 3 of 16 nudges into closed places before, none now.
  None of 300 stuck at Jerusalén 30, Belén, Mahanaim or Rabá -1000 on the final layout.

| | houses | blocks | base 50/90/99 % (m) | paths |
|---|---|---|---|---|
| Jerusalén 30 | 3,565 → 3,686 | 13,093 → 15,512 | 0.81/1.58/1.95 → 0.89/1.58/2.00 | 889 → 1,037 |
| Jerusalén -1000 | 504 → 519 | 1,954 → 2,174 | 0.95/1.58/2.10 → 1.09/1.71/2.33 | 138 → 170 |
| Rabá 30 | 2,413 → 2,463 | 7,012 → 7,874 | 0.81/1.71/2.25 → 1.05/1.83/2.26 | 1,036 → 1,138 |
| Rabá -1000 | 1,187 → 1,191 | 4,060 → 4,662 | 0.89/1.70/2.06 → 1.03/1.83/2.14 | 190 → 220 |
| Belén 30 | 189 → 192 | 525 → 693 | 0.95/1.59/1.96 → 0.96/1.72/1.98 | 21 → 27 |
| Capernaúm 30 | 373 → 373 | 511 → 736 | 0.49/0.70/1.32 → same | 0 → 0 |
| Mahanaim 30 | 196 → 220 | 824 → 1,024 | 0.81/1.63/1.87 → 0.96/1.75/2.03 | 66 → 71 |

So the bases are 1-24 cm taller at the median than before, not lower: the turning costs that.
Building a town in the worker, on a busy PC (best of 8, in Node, several runs):
Jerusalén 30 382-487 before, 444-494 ms now; Rabá 30 213-351, 245-268;
Jerusalén -1000 88-103, 95-125. In the browser, from another place to the town
standing (one opening each, busy PC): Jerusalén -1000 7.4 s before, 7.3 now;
Babilonia -539 5.7 before, 6.5 now, though it has fewer houses. To time again on a quiet PC.

Draws and triangles, the same cameras (the whole frame):

| | draws | triangles |
|---|---|---|
| Jerusalén 30, 1 km | 81 → 81 | 1.89 → 2.07 M |
| Jerusalén 30, 300 m | 87 → 87 | 1.92 → 2.09 M |
| Jerusalén 30, south slope | 94 → 94 | 1.50 → 1.67 M |
| Rabá 30, 300 m | 52 → 54 | 1.11 → 1.14 M |
| Rabá -1000, 1 km | 56 → 56 | 1.16 → 1.19 M |
| Belén, 300 m | 84 → 84 | 2.149 → 2.154 M |
| Mahanaim, 300 m | 60 → 60 | 1.29 → 1.28 M |

(The parapet costs 16 triangles a yard block: 26, not 10.)

A fresh viewer of the pictures, told nothing: Rabá -1000 and Capernaúm read as
inhabited, Belén nearly, Jerusalén and Mahanaim partly (Jerusalén from afar
yes, near no), Rabá 30 and Babilonia no. Its faults in order: houses apart on
bare earth; the same few houses recognised (the arched two-storey one above
all); the rooms as blank boxes; combed rows of lanes; loose walls and a plinth
with the same stair to each house. After that the rooms got framed windows, a
coping, rain stains and a warmer plaster, more gaps between houses are built
up, and fewer hillside walls stand in line. The first two need a denser plan and more models.

Rabá 30's two draws more are the yards' shape and its shadow: a Greek or Roman
town of the land had no yards before, and pays the same.

Seen on the way: a town in the view's reach may stay on another ground than the
one drawn (`offGround()`: 1,572 houses of Hesbón 41.6 m off with `busy` false,
for 30 s; others beside Belén), on the build before this round as on this one.
Once, on a build of this round only (one opening of four), a quarter of Rabá 30
itself was hidden under the hill, 5,115 houses and people and 4,586 blocks off. The layout gives
heights over the ground, so `townSites.ts` is where to look first; the cause is not known.

Doors that need steps and have none, or only a landing: Jerusalén 30 141 + 41 →
149 + 28 (some 110 of the bare ones stand by the temple mount, where the count
leaves out its levelled ground, so they may not be bare), Rabá 30 25 + 10 → 10 + 11,
Rabá -1000 32 + 50 → 29 + 52. More doors need steps now, as more houses stand
on slopes. The rest need the houses farther apart.

## Nínive's and Samaria's palaces, December 30

Both had houses only. `sites.json` takes great buildings made in code now
(no `model`): drawn by their id in `monuments.ts`, named and with their card
by it (`siteTowns`, landmarks.ts).

- **Nínive, palace of Senaquerib** (732-632 a.E.C.). 450 × 210 m, halls,
  courts and rooms (Perspicacia «Senaquerib»). La Atalaya 15/8/1976 says
  180 × 190 m and 80 rooms: Perspicacia wins. Ten winged bulls at the entrance
  and bands of glazed brick, blue, orange and red (La Atalaya 15/11/1960
  págs. 685-688): the bulls are plain blocks of alabaster, no figure cut in
  them. No source gives the year it was built: 732 is the year we know he
  reigned (2 Reyes 18:13). Illustration: the layout, the height (13 m), the
  terrace, the spot (the west side, toward the Tigris).
- **Nínive, the king's palace** (from about 844, Jonás's year, until 732). That Jonás's king had a throne
  there is all that is known (Jonás 3:6): the rest is illustration, and the
  card says so.
- **Nínive's wall**: 11 m thick, 14 m high, towers every 19 m. La Atalaya
  15/8/1976: 12 km round, probably 30 m high, up to 45 m thick in places, 15
  great gates. The town is drawn as a generated one of 100 ha, 3.5 km round,
  and the gate's model is 13 m high. Since December 31 it is only Jonás's
  town's: the real circuit stands from Senaquerib on (twenty-first round).
- **Samaria, the kings' palace** (until 740). 90 × 180 m, what seem to be its
  foundations, given to the time of Omrí, Acab and Jehú (Perspicacia
  «Arqueología»). Illustration: its spot near the top, its height and shape;
  that it stood until the Assyrians took the city is ours.
  Its courts too are ours; of the masonry the article only says how fine it is.
- With the rooms of the sixteenth round none stands on a palace or before its
  entrance, and a street passes each front (8 m from Samaria's door, 13 m from
  Senaquerib's; 32 m, over open ground, from the king's of Jonás's day).
- Triangles: 3,620, 14,740 and 5,400, in the town's one mesh of great
  buildings. The thicker walls and Nínive's closer towers were not counted.
- **Samaria's wall of the kings**: 8 m thick, for the double walls that in
  places were a bulwark of almost 10 m (same article).
- **Left out, and why**:
  - Baal's temple in Samaria, Astoret's and Dagón's in Bet-san: pagan
    temples, no measures given.
  - The theatres, temples and baths of Escitópolis and Filadelfia:
    Perspicacia «Decápolis» names them for Gerasa and "other cities" and puts
    their height in the second century E.C., after the map's years; «Rabá»
    says of its great amphitheatre only that it is Roman.
  - Sebaste's buildings: «Samaria» says Herodes built, not what.
  - Damasco's calle Recta has measures (1.5 km long, 26 m wide with its
    colonnades, Perspicacia «Recta») and fits the town as drawn, 1 km from
    west to east. A `flat` building stops every lane that meets it, so the
    town's plan must learn to cross it first. The best next one.
  - Samaria's pool, 10 × 5 m: too small to read, and a generated town has no
    `water` yet.

## Rooms wall to wall, sixteenth round (December 30)

The walled towns of the land read as houses set apart on bare earth. They are now
built up: `townInsulae.ts` fills the ground between the modelled houses with rooms that
share walls, round small yards, and the models are what stands out along the lanes.
What supports it is in `plans/research/jerusalem.json` (Perspicacia «Casa», «Calle»,
«Ciudad»): rooms 3.5 to 4.5 m across round a yard with its oven, flat roofs of beams and
earth with a parapet, stairs outside, houses so close that one could go from roof to
roof, narrow winding lanes.

- **How**: the town is a grid of half-metre squares (lanes, great buildings, walls, terraces and
  each house's way to its lane are kept). From every house, then from every room, a room
  or a yard is tried against each side until the ground runs out; then from the lanes into
  blocks with no house; then smaller rooms in what is left. Last of all, so every door
  keeps its way. Nothing is taken from the town's seeded draws: crowds stay the same.
- **No new draws**: rooms are the yards' one shape. What a room's door does goes in
  the fraction of its `kind` (+0.1 a door, +0.2 in the lower of two storeys, +0.4 none).
- **Which towns** (`dense` in `townBuild.ts`): every walled one in the land's style, Fenicia's and
  Siria's too (11 at -1800, 41 to 51 from -1200 to 30; the largest Hazor at -1200, 14,720 rooms, and Jerusalén, some 25,000), and the Greek or
  Roman ones as far north as Damasco (at 30: Bet-san, Rabá, Damasco, Tiberíades, Cesarea, Cesarea de
  Filipo, Samaria). Not Antioquía, Seleucia or Tarso, not villages, ruins, or towns drawn from afar.
- **Fewer models** (`givenUp`): 38 to 85 % of the houses by kind give their plot to rooms,
  most of all the arched one, the tiled villas and those modelled open to the sky.
- **Lanes**: decided that a walled town of the land whose plan names no streets is laid with winding
  lanes (`organic`), Jerusalén too, in place of its bent grid; and Rabá -1000 is no
  longer a fan from its market. Every gate still reaches the market.
- **Looks** (`webgpu/blocks.ts`): windows few, small, of several sizes, some shuttered, a third
  of the walls with none; roofs worn along the parapet, a mat on some; joints of
  stones no longer black close by; plaster without its stamped cracks. A bench, jars or
  firewood by some doors: the bench is ours (Ezequiel 33:30 has them talking at their doors).
- **Jerusalén, 607**: the lane behind the breach stays open (`BREACH_LANE` is among the circles kept
  clear). Looked at steps 2, 3 and 5: the soldiers' way in is clear, the fires burn among the rooms, and the
  ruins that follow have none of them.

Before and after (houses: the models drawn; build: best of 3 or 4 in Node, busy PC):

| | houses | blocks | models | paths | build (ms) |
|---|---|---|---|---|---|
| Jerusalén 30 | 3,686 → 1,848 | 15,512 → 40,077 | 11,646 → 12,516 | 1,037 → 460 | 541 → 717 |
| Jerusalén -1000 | 519 → 374 | 2,174 → 5,337 | 2,062 → 2,657 | 170 → 108 | 97 → 151 |
| Rabá -1000 | 1,191 → 595 | 4,662 → 6,288 | 3,530 → 2,804 | 220 → 206 | 192 → 152 |
| Rabá 30 | 2,463 → 832 | 7,874 → 20,665 | | 1,138 → 503 | 286 → 265 |
| Belén 30 | 192 → 79 | 693 → 1,203 | 627 → 517 | 27 → 16 | 24 → 23 |

| the same cameras, whole frame | draws | triangles |
|---|---|---|
| Jerusalén 30, 1 km | 82 → 81 | 2.06 → 2.57 M (+24.9 %) |
| Jerusalén 30, 300 m | 88 → 87 | 2.08 → 2.59 M (+24.6 %) |
| Jerusalén -1000, 300 m | 79 → 79 | 1.61 → 1.68 M |
| Rabá -1000, 300 m | 49 → 49 | 1.03 → 1.07 M |
| Belén, 300 m | 84 → 84 | 2.05 → 2.19 M |
| Rabá 30, 300 m | 53 → 53 | 1.13 → 1.42 M (+25 %) |
| Bet-san 30, 300 m | 58 → 58 | 1.37 → 1.72 M (+26 %) |
| Hazor -1200, 300 m | 46 → 46 | 1.05 → 1.36 M (+30 %) |
| Damasco 30, 300 m | 25 → 27 | 0.12 → 0.49 M |
| Capernaúm 30 (a village: the look of its rooms only) | 51 → 51 | 1.10 → 1.10 M |

Again on the merged build, Jerusalén 30: 87 draws and 2.60 M at 300 m, 74 and 2.56 M at 1 km, nothing in the
console. A lane there with things by its doors took 6 draws more. Looked at too: Jericó's walls falling round
its rooms, and Zaqueo. Not looked at: the moment a town built from afar, without rooms, is
built again near by with them, and about half of its houses give way.

From another year to the town standing whole, median of three openings each, the two builds
by turns: Jerusalén 30 8.25 → 8.34 s, Jerusalén -1000 6.03 → 6.19, Belén 8.25 → 8.58.

In Node, then, a town's layout takes about a third longer at Jerusalén 30 and half as long again at -1000.

Doors of the models that need steps and have none: Jerusalén 30 149 of 1,344 → 78 of 592, -1000 91 of 335 → 65 of
221 (fewer because there are fewer models: the share went up from 11 to 13 % and from 27 to 29 %), Rabá -1000 29 of 811 → 5 of 385.
Some 38 % of Jerusalén's rooms show no door: their sides are all shared, or the ground is too low before them.
Walks that end shut in: 1 of 2,400 over six layouts, and 2 of 1,500 over ten more (Tiberíades, Cesarea de Filipo). About half of the ground inside the walls is
now under a roof at Rabá, Belén and Jerusalén 30 (45-48 %; 13-34 % is bare, the temple mount included).

A blind viewer, on the pictures before the last changes: Jerusalén 30 from 300 m and 1 km and Rabá
-1000 yes; Belén and Jerusalén -1000 partly; Rabá 30 and three of four views from a lane no.
Its faults: bare lanes, black outlines on the stones and stamped plaster, Rabá 30's half-empty
blocks, villas, roofless houses, bare roofs and yards. Those were then worked on, and not judged
again. It also named what this round did not touch: the great buildings' blank or bluish faces,
people close by, town walls too tall for Belén, three parallel tracks down to Rabá's wall.

## Mesopotamia's houses round their courts, seventeenth round (December 30)

Babilonia and Nínive read worst of all: small houses scattered on bare earth. They are
now built up as the land's towns are, with houses of their own country (`river` in `townInsulae.ts`).

- **What supports it** (Perspicacia): «Casa»: a single door, as a rule, gives onto an inner court, from
  which one enters every room; roofs one could walk across; some houses of two storeys. «Arquitectura»:
  the south, without wood or stone, built above all with mud brick; Ur had streets and buildings of
  two storeys. «Cálah»: gardens and orchards within the walls. Jeremías 29:5: the exiles plant
  gardens in Babilonia. 2 Reyes 18:32: Asiria, a land of vineyards and olive trees. **Ours**: the houses'
  sizes, how many are of two storeys, how many gardens there are and where, and what grows in them.
- **How**: one new block shape, `court` (40 triangles): four wings round an open court, in one copy,
  where rooms would take three or four. Houses of 8 to 15 m grow from the lanes and from the
  houses there; three houses in, most places become a walled garden; then small stores in what is left.
  No house within 1 m of water (all its corners are asked, not only its middle).
- **Trees**: date palms south of 34° N (Babilonia, Ur, Susa), olive trees north of it.
- **Which towns**: every walled one in Mesopotamia's style: Ur, Harán, Cálah, Carquemis, Susa and Ecbátana
  too. Not those drawn from afar. The land's towns are as they were (Jerusalén 30: 40,077 blocks still).

| Node, one town | house models | blocks | build (ms) |
|---|---|---|---|
| Babilonia -539 (472 ha) | 14,730 → 2,449 | 11,571 → 51,945 | 1,289 → 1,639 |
| Nínive -700 (104 ha) | 3,561 → 524 | 2,877 → 11,612 | 312 → 363 |

About 48 % of the ground inside the walls is under a roof. Half of the new houses show no street
door: they stand behind others, and no passage to them is drawn.

The price, both builds in turns, 2560×1440 at 1.5 with the sharpness held, three pairs (the PC was
not quiet, but the pairs' GPU times agree):

| Babilonia -539 | GPU ms | draws | triangles |
|---|---|---|---|
| from 1 km | 15.5 → 16.3 | 240 → 249 | 4.4 → 7.0 M |
| its houses from 300 m (`babilonia-539-calles`, a new scenario) | 14.2 → 15.6 | 137 → 148 | 2.8 → 5.7 M |

With the sharpness free the new one looked faster (12.4 → 10.1 ms), which was only the map drawing with
fewer pixels: compare builds with `--nitidez`. A year change to Babilonia stands whole in 8.1 to 9.6 s (7.8 to 8.0
before), to Nínive in 6 as before; the worst frames are alike (74 to 151 ms, before 75 to 117).

Checked: nothing off the ground and no wrong slot in five fresh tabs of each city; `check:casas` in every year with a scene there;
pictures of Jonás in Nínive, the fall of Babilonia, Babel, and the six other cities.

## Egipto, Roma, the Greek cities and the villages, eighteenth round (December 30)

The last towns that read as houses set apart on bare earth. All by `townInsulae.ts`, each land with
what its sources say:

| Where | Built as | What supports it | Ours |
|---|---|---|---|
| Egipto | Mesopotamia's houses round open courts, in Egypt's plaster (`river`) | Perspicacia «Egipto»: common houses, and even palaces, of adobe; those of some size round open courts, where bread was kneaded and food cooked; the rich had gardens, orchards and pools | that they stood wall to wall; flat roofs; the plaster's colour |
| Roma | blocks of 3 to 6 floors under tiles, at most 21 m (`tiled: "roma"`) | Perspicacia «Roma»: people crowded in tenements of several floors, at most 21 m by Augusto's order, between narrow winding streets. The study Bible's drawing of Roma's blocks: an inner court, every front on a street, flats let as shops on the ground floor, pitched roofs, red over the windows | how many floors each has |
| The other Greek and Roman cities | the same shape, 1 to 3 floors, gardens deep in the blocks (`tiled: "other"`) | La Atalaya 1/1/2010, pages 16-18, of a typical first-century city: houses of more than one floor along paved streets, small ones heaped in alleys or round little courts, mansions with walled gardens | that they had courts and tiles like Roma's |
| Places without walls | a few rooms and shared courts by each house, one storey, open ground between (`village`) | the same article, of Capernaúm: one-storey houses likely gathered round a shared court, whose groups made the streets and passages | that Nazaret, Betania and the others were alike |

- The new shape `tiled` (cities.ts, 40 triangles): four wings round a court, each roof pitched to the street and
  to the court. Its walls are drawn in `webgpu/blocks.ts` (`KIND.tiled`, a tenth more for each floor): windows with
  red over them, shops and doors along the street.
- Greek and Roman towns filled by the land's own rooms already (south of Damasco) stay as they were. A village keeps
  every modelled house: each may be an account's.
- **Fixed on the way: towns kept their far version.** A town built while the camera is far is built without its yards
  and rooms, and again on arriving; `noYards`, which asks for that, was set only where the houses had yards
  between them (`joined`). Éfeso, Babilonia and Nínive reached in one flight on a fresh page could stay as a few houses
  on bare earth: Babilonia's new houses, live since the round before, too. Now any town says so (`far-towns.test.mjs`).
- A speckle in the windows: a random number made from a varying's last digits differs from pixel to pixel. Taken in steps
  of a 64th first.

Checked: `check:casas` (120 scenes, nobody in a house or a wall); 31 story steps in these towns looked at; five fresh tabs
each of Menfis and Roma: nothing off the ground, no wrong slot, a year change as long as before (Menfis 3.3 to 3.6 s,
Roma 0.6 to 0.7), worst frames alike.

The price, new less live in turns, 2560×1440 at 1.5 with the sharpness held, three pairs each (two in Menfis). The
street people are in it too:

| View | GPU ms, live | GPU ms, pair by pair | GPU memory |
|---|---|---|---|
| Jerusalén 30, in the street | 8.3 | +0.05, +0.01, -0.18 | +14 MB |
| Babilonia -539, from 300 m | 15.5 | -18.33, +0.2, +0.3 | +26 MB |
| Roma 60, from 300 m (`roma-60-calles`, new) | 21.6 | +7.54, -7.81, -8.02 | +22 MB |
| Menfis -1500, from 300 m (`menfis-1500-calles`, new) | 15.9 | -1.04, -0.65 | +15 MB |

The card's time is no worse, and neither are the slowest frames: a first run had Jerusalén's 95th percentile 12 to
14 ms worse in two pairs of three, but on the quieter PC the same night it was -1.5, -1.7 and +7.5, and Rabá's
-0.1, +0.3 and +0.1. The first was other programs (another project compiling). (Menfis was measured before its camera was set by hand; its third pair had another view and is left out.)

## Market, doors and Éfeso's street, nineteenth round (December 30)

**The market's awning and stalls.** Rabá's awning stood on the crossing by rule: it was set on the very
point every main street is led to, and a town on a grid keeps no square there. At 30 it was so in all 52
towns with their market in the middle, 3.5 to 5.5 m into a street; and of all towns' 1,581 stalls, 580
stood in a street that crosses theirs, or inside the awning. Now the awning and each stall stand
beside a street, clear of every other, of the houses and of each other: the awning as near the middle as there is
room, a stall on the other side of its street, or a little further out, where one side is taken. All 52 have their
awning, 7 stalls of 1,583 still reach into a street. The crowds' draws are as before in all 147 towns
(the awning's own draw is still taken). `townBuild.ts`; `far-towns.test.mjs`, which fails on the old code.

**A way in for Mesopotamia's and Egipto's houses.** Half of the new houses showed no door, and of
the doors there were, many opened into a slot nobody could reach. `passages` in `townInsulae.ts`:

- Once all is built, a house with no way draws the least it can from what stands between it and the
  lane: that house, store or garden (or the house itself) draws back 1.7 m along one side, and the strip is
  the passage; the next one in goes on from its end. No house is lost or added, and what is drawn by a
  house's place (its colour, its upper room, its things) stays as it was. Bare ground joined to a lane counts as a way where a body fits.
- Its door goes where the way is: the shader puts a door by a number made from the front's width, so the
  front is made up to 11 cm narrower to say where (`withDoorAt`, `doorOf`). Before, a door could be drawn in the part of the front its neighbour covers.
- **Tried and dropped**: alleys cut into the blocks before the houses grow. They gave doors to two in three only,
  and took a third to two fifths of the houses, whose plots they broke up.
- **What supports it**: Perspicacia «Casa» gives the single door and the court behind it. That passages ran
  between the houses, how wide and where, is ours.

Walked over the finished town, from the lanes, by a body 56 cm wide, apart from the builder's own count:

| Houses with a door one can walk to | before | after |
|---|---|---|
| Babilonia -539 (14,082) | 2,762 (20 %) | 10,997 (78 %) |
| Menfis -539 (2,726) | 993 (36 %) | 2,446 (90 %) |
| Ur -539 (1,437) | 501 (35 %) | 1,307 (91 %) |
| Tebas -539 (2,833) | 834 (29 %) | 2,539 (90 %) |

With a door at all: 40 to 69 % of the houses by town → 96 to 100 %. In Babilonia the check's squares are 54 cm, not 50, and some
passages it takes for wide enough are not. Blocks: Babilonia 52,766 → 57,097, Menfis -1500 12,373 → 13,478 (garden
walls along the passages, benches by the doors). Its layout in Node, busy PC: 1.8-2.0 → 2.3 s.
Roma and the Greek cities were left as they were: their shops are drawn on every front.

**A town left on another ground.** Not seen again: five fresh tabs each of Hesbón and Rabá at 30 and -1000 on
f113f648, two readings 12 s apart: 40 readings, nothing off the ground in either town, no wrong slot, no stale copy. (Five more of each at 30, one reading, and two of each on this round's build: 0 too.) Row struck.

**Éfeso's street from the theatre to the harbour**, years 50 to 260 (`via-puerto-efeso` in `sites.json`, `avenue` in `monuments.ts`).

- **The source** (Perspicacia «Éfeso»): before the theatre, a broad street paved with marble led to the harbour: nearly 500 m
  by some 11 m, porticoes some 4.5 m deep along it with shops and other buildings behind, a monumental gate at its beginning and at its end.
  (The older «Ayuda» says nearly 800 m; La Atalaya 15/12/2004, some 500 by 11.) **None gives it a date**; the study Bible's picture
  of the theatre (Hechos 19:29) names it too, and dates only the gymnasium, to the end of the first century. So it was built, from
  Pablo's years there on: those years are ours, not a source's.
- **Ours**: its bearing and exact place, 470 m to stay inside the walls, the height of all of it, how far apart the columns
  stand, the tiled roof, the gates' shape.
- **What the map lacks round it**: no theatre is drawn at its head, and no harbour at its foot (no water within 1.5 km): it ends at
  its gate, some 20 m short of the town's wall.
- **How**: `road` in `sites.json` says such a street. Houses keep off it after their draws (15 of Éfeso's 690 gone, the rest where they were; left out before them, nearly half of the others moved); the
  lanes go on under its porticoes, and it joins their network once the houses stand. The porticoes are in pieces a column wide (4 m), each on the
  ground under it; where a lane comes in, the pieces are open behind: 125 of 230 have their shop. All in the great buildings' one mesh.
- **Seen in our own pictures and cured**: the roofs were a brighter red than the town's; from below there was no roof at all (a slope has
  no underside); the columns stood in the bare earth, with their bases and the paving under it.
- **Cured the next day** (twentieth round, below): thin lines between the roof's pieces, and a slant across the grid that left 105 of 230 pieces bare.

Draws and thousands of triangles in the picture, 1200x675, before → after (no benchmark):

| View | draws | triangles |
|---|---|---|
| Rabá 30, the market, from 45 m | 73 → 75 | 1,285 → 1,285 |
| Rabá 30, from 300 m | 167 → 167 | 2,192 → 2,192 |
| Babilonia -539, from 40 m | 42 → 46 | 2,188 → 2,240 |
| Babilonia -539, from 110 m | 62 → 61 | 2,293 → 2,325 |
| Babilonia -539, from 300 m | 118 → 118 | 2,926 → 2,980 |
| Menfis -1500, from 110 m | 97 → 97 | 952 → 966 |
| Menfis -1500, from 300 m | 139 → 139 | 1,913 → 1,926 |
| Éfeso 55, the street from 420 m | 147 → 144 | 1,814 → 1,786 |
| Éfeso 55, along the street | 146 → 145 | 1,376 → 1,413 |
| Éfeso 55, the gate | 180 → 171 | 1,417 → 1,382 |
| Éfeso 55, across it from 60 m | 118 → 112 | 972 → 934 |

The few draws more are most likely kinds of model that came into the view: no new mesh was added.

## Great streets on the grid, Roma's rich and Jerusalén burned, twentieth round (December 31)

**Éfeso's street now runs along the grid.** It cut it at a slant (the round before), and 105 of its 230 pieces stood bare on the earth.
A `road` in `sites.json` is now turned to the nearer of the town's two directions and laid on the grid's middle line, the one from its
first gate through its centre (`avenueLine` in `townBuild.ts`): here from the centre to the west gate, 466 m. The lane that ran there, or
swayed beside it, goes into it; those that cross it pass under pieces with no column in their way. 196 of its 230 pieces have shops, 17 are
open behind, 15 are a lane's way, 2 are the gates. Houses: 681 (690 with no street, 675 with the slanted one); none moved, and a test says so.

- **The thin lines between the roof's pieces** are closed: each piece leans to its neighbours' height (`tilt`, a shear, so its columns stay upright).
- **The gates** are one arch as wide as the roadway between two piers, so nobody walks through a pier. Their shape is ours.
- **People**: nobody was on it when a town appeared, for no house stands near its middle. One walker in four now starts there and
  comes back to it (`busy` in `crowd.ts`); of the 941 people who walk in Éfeso, 213 are on it when the town appears.

**Damasco's calle Recta** (Hechos 9:11), from 63 a.E.C. on (`calle-recta-damasco`).

- **The sources**: in the Roman age one of the city's great ways, from its eastern gate to the west, some 1.5 km; a roadway of some
  15 m and, between columns, covered ways for those on foot, 26 m in all (Perspicacia «Recta»). The study note to Hechos 9:11 is more
  careful: the street *may* have had columns, and is thought to be the main one of a town laid out in a grid.
- **Its years**: no source gives a year for its building. Rome took Siria in 64-63 a.E.C. (Perspicacia «Damasco»), and it is described as a street of the Roman age:
  hence -63, which is ours. Nothing read gives it an end, so it has none.
- **Ours too**: shops behind the columns, the tiled roof, every height. No gates: no source was found for any.
- **Shorter than it was**: the map's Damasco is some 1,060 m across, so 957 m of it are drawn, from the eastern gate almost to the western wall.
  427 of its 478 pieces have shops. Houses 468 → 441.

**Roma's rich on its high ground** (`rich` in `townInsulae.ts`), from the city's first year on the map under tiles.

- **The source** (Perspicacia «Roma»): the rich lived in palatial homes on the hills, with many servants; the common people crowded in the valleys in
  tenements of several floors.
- **The map's ground has no seven hills there**: one low ridge from west to east, 6 or 7 m high. So the quarter is the highest fifth of the town, along that ridge: large houses of
  one or two floors round their courts, with walled gardens in most of what they leave. How large, how many gardens and how much of the city are ours.
- 3,190 → 2,818 blocks under tiles, of them 379 of one or two floors where nearly all had three to six. The modelled houses and the lanes are where they were. Pablo's rented house keeps the
  tenements round it (50 m).
- **How it reads**: plainly as a low quarter with gardens from 600 m and nearer. From 1 km only as a slightly greener, lower patch along the ridge: the town
  as a whole is still an even carpet of tiles from there.
- Their fronts are blank but for a door or two, without the tenements' shops: ours.

**Jerusalén from 607 to 455 a.E.C. lies where it stood** (`townRuins.ts`). It was some shells strewn at random on a bare hill.

- **The sources**: the king's house and all the houses of Jerusalén burned, its walls pulled down all round (2 Reyes 25:9, 10). In Nehemías'
  time the walls in ruins, the gates burned, and a place where his mount could not get by (2:13-17); very many heaps, of burned stones (4:2, 10); a wide city with few
  people in it, its houses not built again (7:4).
- **How**: the town of 608 is laid again in full, then broken where it stands: each house a burned shell of its own size, each room its
  walls broken at every corner to a height of its own, soot on them and ash on its floor (on a slope, the hill's earth has come in over it), terraces and yard walls still there,
  a few heaps where the palaces were, and the city's wall as low stretches with gaps. The temple's ground, and whatever is staged there, stays clear. The lanes can still be made out as the gaps between.
- **Weeds**: none for three years, some until the fifteenth, then over most floors. A town is built again only when it passes one of those two years. How fast, and how high the walls were left, are ours.
- **Cost**: laying it takes as long as laying the whole city, for that is what it does: 1.1-1.4 s in Node on a busy PC, in the worker. The draws are as they were; the triangles from afar, half as many again.
- **Tried and dropped**: floors level with the uphill edge (each room was a solid block), pale stones, and heaps over the temple's courts. The mounds of the ruin models (`heap` in
  `buildings.ts`) are now low and uneven in every ruined town: as round domes they were tents of stone.
- **The temple**: its stones lay half under the earth and its floor showed as a slab; they lie on the ground now. In 537 and 536 the altar stands alone on clear ground,
  with the ruins round it. The last step of `babilonia-539` shows only the wide map, so the ruins aren't in its picture.
- **Not done**: Jerusalén after 70 E.C. is still shells at random; it has no plan of its own after that year.

Draws and thousands of triangles in the picture, 1200x675, before → after (no benchmark):

| View | draws | triangles |
|---|---|---|
| Éfeso 55, the street from 420 m | 148 → 148 | 1,508 → 1,495 |
| Éfeso 55, along the street | 153 → 146 | 1,394 → 1,329 |
| Éfeso 55, across it from 60 m | 127 → 119 | 977 → 871 |
| Éfeso 55, the gate | 188 → 158 | 1,296 → 1,134 |
| Damasco 34, from 700 m | 127 → 129 | 1,752 → 1,704 |
| Damasco 34, from 250 m | 215 → 207 | 1,936 → 1,873 |
| Damasco 34, along the street | 258 → 245 | 2,256 → 2,097 |
| Roma 60, from 1 km | 91 → 91 | 2,062 → 2,149 |
| Roma 60, the high ground from 300 m | 122 → 125 | 1,308 → 1,536 |
| Roma 60, from 110 m | 104 → 110 | 788 → 941 |
| Roma 60, from 40 m | 71 → 137 | 756 → 1,179 |
| Roma 60, along the ridge from 1 km | 89 → 91 | 2,094 → 2,240 |
| Roma 60, along the ridge from 600 m | 120 → 122 | 1,996 → 2,294 |
| Jerusalén -606, from 900 m (-608: 129; 3,433) | 102 → 97 | 1,654 → 2,559 |
| Jerusalén -606, from 300 m (-608: 174; 3,075) | 84 → 90 | 1,292 → 2,190 |
| Jerusalén -606, from 100 m (-608: 149; 2,510) | 68 → 76 | 1,202 → 2,062 |
| Jerusalén -606, from 25 m | 155 → 164 | 1,543 → 2,418 |

From 40 m Roma's high ground shows far more than it did: a tenement of five floors filled the picture before. The other draws more are kinds
of model that came into the view: no new mesh was added.

Seen in the console during `jerusalen-607`, on the build before this round too: "computeBoundingSphere(): Computed radius is NaN". Cured in the next round.

## Nínive's great circuit and its ruins, twenty-first round (December 31)

The sources and what is ours, row by row: [ninive.md](../research/ninive.md). The plan is `plans/research/ninive.json`, written by `ninive/build.mjs`,
and `scripts/build-towns.mjs` puts it in `towns.json` with Jerusalén's, Jericó's and Babilonia's.

**From 732 to 632 a.E.C.** (`ninive-senaquerib`): 12.1 km of wall 30 m high round 778 ha, fifteen gates, a moat, the Tigris along the west.

- **Sourced**: the 12 km, the probable 30 m, "up to 45 m thick in places" and the fifteen gates (La Atalaya 15/8/1976), hundreds of towers (15/11/2007), twice Cálah's
  area and the Tigris (Perspicacia «Nínive»), the moat, gardens and parks, and the palace of 450 × 210 m (Perspicacia «Senaquerib»).
- **Ours**: the outline, which is the line of the wall's remains in OpenStreetMap (no publication gives the shape; its length and area agree with those they give);
  where the gates stand (its marks, less one of two 120 m apart); 732, the year his reign is known, for want of one for the wall; 15 m of thickness, a tower every
  40 m; the moat's 24 m and the earth left at each gate to cross it; the river's course and its 170 m.
- **Houses on 367 of the 778 ha**, by the river and round the two mounds; the rest of the inside is fields and orchards, the countryside's own (`Era.built`, `fieldsWithin`).
  The gardens are sourced; how many and where is ours, and what holds the cost to Babilonia's.
- **The Josr is not drawn**: no publication read names it. Nor the palaces of Asurbanipal and Esar-hadón: no sizes.
- **Drawn by** `nineveh.ts` (river and moat), `cityWaterside` in `cityRiver.ts` (where they are, for the streets, the fields and the plants), `wallSpec` (the wall; its gates' model at 1.9 times its size).
- **The palace** moved 370 m east with the plan: its old place is on the line of the real wall.

**Jonás's town (844) is untouched**: the same models and blocks, one by one (a digest of them all), and each step of `jonas` looks as before. His booth would be inside the
great wall. That the great wall is later than Jonás is ours too: the sources tell of Senaquerib's works and don't say what he found standing.

**After 632** (Nahúm 2:6-10; 3:7, 15; Sofonías 2:13-15; Perspicacia «Nínive»): until 400 the city lies burned where it stood, as Jerusalén's (`townRuins.ts`), its wall in banks 4 to 8 m
high, its moat dry, nobody there. From 400, when Jenofonte went by and didn't hear its name (La Atalaya 1960), only the wall as a long bank of earth up to 6 m high, with stones at its foot: one mesh and 343 heaps,
so the first century pays nothing for it. The years are ours. The ground under both is no longer today's grey Mosul (`soiledOf`).

Draws and thousands of triangles, 1200x675 (no benchmark):

| View | Nínive before | Nínive now | Babilonia -539 |
|---|---|---|---|
| -700, from 6 km | 36; 477 | 37; 846 | 41; 1,195 |
| -700, from 2.5 km | 76; 1,449 | 67; 1,914 | 75; 2,856 |
| -700, from 1 km | 83; 1,878 | 81; 2,794 | 91; 3,810 |
| -700, the market from 300 m | | 133; 2,535 | 138; 2,782 |
| -700, the market from 100 m | | 150; 2,492 | 137; 2,648 |
| -700, the market from 25 m | | 142; 2,229 | 147; 3,213 |
| -700, 430 m east of the market, from 100 m | | 128; 2,022 | 146; 2,793 |
| -700, the same from 25 m | | 125; 1,840 | 106; 2,559 |
| -600, from 2.5 km | 31; 320 | 33; 1,254 | |
| -600, from 1 km | 34; 312 | 35; 1,286 | |
| -600, the market from 300 m | 44; 53 | 51; 1,026 | |
| 30 E.C., from 2.5 km | | 23; 313 | |

Always fewer triangles than Babilonia, and no more draws but in two near views (13 and 19 more): from there a draw is a kind of model in the picture, and who
walks by changes it by some ten from one visit to the next.

**The highways** go round outside the moat and in over a causeway (`Built.round`); led round the houses only, they went through wall and moat.

**Weak**: from 2.5 km the houses are dark specks on earth (Babilonia's too) and the ruins hardly show; the bank of 30 E.C. is a plain yellowish strip near by; a highway
still meets the Tigris with no ford or bridge; only Babilonia's river has its own level for the mirror; the gates' model at 1.9 times has stones as large as a man.

Laying it out takes 2.8 s in Node on a busy PC, as Babilonia (2.8): in the worker.

**The NaN in `jerusalen-607`**: the siege bank's ring (`siege607.ts`) ended on the point it began with, so its last stretch had no direction and 15 of its corners were NaN: a gap of
5 m in the bank and an error in the console. The repeated point is dropped.

## Sites and houses seen by fresh eyes, twenty-second round (December 31)

Seven faults from still pictures; what each was.

- **Two kinds of house side by side**: Meshy's worst from near by are `house-cla-*` (black frames, smudged walls), `house-mes-*`, `house-egy-m0` to `m2` and `house-jud-m0` (arches and corner
  blocks like a castle's). Their plots go to rooms made in code (`GONE`, `townInsulae.ts`); of `house-jud-m1`, `house-can-m1` and `house-egy-m3` more than half do. A far camera's towns still draw the
  models. In a village a plot of `house-jud-m0` takes `house-jud-m2`. Babel's and the voyages' staged scenes still use them.
- **The name outside the town** (Belén, Nazaret, Hebrón, Laquis): the place's point is where stories and journeys need it, and the town drawn is fitted to the ground beside it. The label alone moves over what is
  drawn that year (`standOver`, `sceneLabels.ts`).
- **Ur**: its ziggurat, 61 by 46 m and 21 m high, in a walled court; the Éufrates at the foot of the western wall and a broad canal under 50 m from the eastern one (Perspicacia «Ur»).
  Its place in the town, its stages, stairs and court, and the river's course are ours.
- **Cesarea**: the town was a round one fitted 300 m from its own shore. It is now a long one by the sea, with the theatre inside, and Herodes' harbour before it: a breakwater 60 m wide, open to the
  north by some 165 m (Ayuda «Cesarea»). How far out it goes, its curve, stores and towers are ours. Not drawn: temple, amphitheatre, hippodrome.
- **Roma**: the Tíber on its real course, 100 m wide, the city on its eastern bank, a forum and the Circo Máximo on their real places (`riversides.ts`, `cityWorks.ts`). No bridge, no palace, no hills, and
  nothing on the western bank.
- **Tiro was right as it was**: the city drawn is the one of the mainland, 2 km from the end of today's cape. The island one is not drawn: the map's ground has the isthmus that grew on Alejandro's mole (332 a.E.C.),
  and it would have to be cut before that year. The pale angular patches in the sea come with every sea seen from 2 km (Cesarea too), so they are the water's, not Tiro's.
- **Babilonia's precinct** had its walls and gates, and a paved floor nobody ever saw: it was drawn from its foot, half a metre under the ground, and so was the Vía Procesional. Now there are paved ways
  from the four gates to a court round the tower, and the houses of priests and pilgrims along the walls (number and size ours). The quays in the city stay straight: they were (Perspicacia «Babilonia»). The
  earth levees outside run in and out. The floor's slices are measured before any is laid: each took the edge of the last for ground, and the court was a saw of 15 cm kerbs.
- **Belén** in Jesús' day is an open village (Juan 7:42; Perspicacia «Belén»: only a village); under the kings it keeps Rehoboam's wall (2 Crónicas 11:5, 6).
- **Fields of Egipto and Babilonia**: long plots of 44 by 180 m side by side in blocks, not a patchwork on sand. Their measures and direction are ours. Flax in flower is less blue from afar. No ditch is drawn between them. Few orchards:
  with 15% of them Ur's far view cost 2.5 million triangles against 1.2.
- **The man sitting on a slope of Samaria** was not found sitting: he is most likely a walker in full stride uphill.
- **Dark dots all over the towns from 2-3 km** (found by the main session: the live models' roofs, not the cards). The roofs of `house-jud-m0`, `-m2` and `house-isr-m2` are lifted 1.5 to 1.65 times
  where they are dark (`LIFT`, `cityProfiles.ts`; a common tint leaves the dark parts alone), and nearly all of `house-isr-m2` (rubble with heavy corner blocks and a sunken dark roof) and more of
  `house-isr-m1` go to rooms. From 2.7 km, roofs under 90 of 255: Jerusalén's `house-jud-m2` 166 of 1313, now 41; Samaria's dark pixels 6.1%, now 3.3%; Laquis' 7.1%, now 4.2%.
- Still weak: Belén keeps a modelled house on every plot, 16 of them that rubble one (put there by the fit to its slope); Tiro's `house-can-m0` is still a tenth dark from afar; Ur's far fields don't follow the canal; the roads meet the rivers with no bridge or ford.

## The great buildings, cured after fresh eyes (December 31)

A fresh viewer's pictures of six places. Each fault, its cause and its cure:

- **Jerusalén -1000 and -700, the great court.** A bare red field with brown bars along its south edge. The court was cut into some 27 slices to follow the ground,
  each slice drawn as a whole walled court: the bars were their walls and beams, and the paving lay 25 cm under the ground. Now one level court on retaining walls
  (`levelCourt`), with paving, gatehouses and steps up; the inner court and Nehemías' (`recinto-templo`) too.
  - Sourced: the inner court's wall of three rows of hewn stone and one of cedar (1 Reyes 6:36), and the great court's the same (7:12); chambers and dining
    halls in the courts (1 Crónicas 28:12; Jeremías 36:10; Nehemías 13:4, 5). Ours: the slabs, the steps, the gatehouses, where the chambers stand.
- **Jerusalén -1000 and -700, Salomón's palace.** Crumpled foil and a green building: three near-square Meshy models stretched to the plan. In code now
  (`forestHouse`, `throneHall`, `solomonsHouse`).
  - Sourced: 1 Reyes 7:2-11; Perspicacia «Casa del Bosque del Líbano» (100 × 50 × 30 codos, cedar pillars, chambers in three tiers, and that some rebuild it round an
    open court) and «Palacio». Ours: the fronts, the windows' measures, the house's plan.
- **Jerusalén 30, Betzata.** A blue box 60 cm thick laid at its middle's height on a slope, with the highway round the town crossing it. Now a pool with its edge over
  the ground and the water inside (`pool`), on a levelled place, and the ways go round it (`roundPools`). The other pools and Guihón's spring too, and a pool is moved clear of a wall that would cross it
  (Ezequías' ran through the lower one).
  - Sourced: two pools parted by rock, some 46 × 92 m in all, with colonnades (Perspicacia «Betzata»; Juan 5:2). Ours: that it stands on a levelled terrace, that the fifth portico runs over the rock
    between them, the columns, the steps down.
- **Jerusalén 30, the Antonia.** A Meshy model stretched to half its width one way; the town's wall ran through it. In code (`antonia`), and the wall stops at it.
  - Sourced (Perspicacia «Antonia, Fortaleza»; Hechos 21:30-40): the rock of some 22 m, walls of more than 18, three towers of 22 and the south-east one of 31,
    courts and quarters for the troops, steps. Ours: how the inside is shared out, the way up on the west.
- **Atenas 50, the Partenón.** Another stretched model. In code (`peripteral`): 8 by 17 columns, three steps, pediments and a tiled gable on its real base, 30.9 × 69.5 m.
  - And its hill (`acropolis`): the map's ground slopes evenly there, so the rock is a building, 270 × 150 m, with the wall round its top, the gateway, the Erecteion
    and the little temple of the Victoria, drawn plainly. Sourced: long, three very steep sides (Perspicacia «Atenas»), the three temples' names («Arquitectura»), the gateway and the marble steps to it (¡Despertad! 1981, a1981489 in the cache). Ours: 36 m over
    the houses (the real one stands higher), the way up by the west in steps. The plaza moves to its north-west («Testimonio cabal» cap. 18 párr. 4).
- **Nínive -700 and Samaria -850, the palaces.** The code left every other bay without a roof: a tray. Now two to four courts are open and the rest is roofed,
  at more than one height; Samaria has the king's upper chamber with its lattice (2 Reyes 1:2). Nínive's stone and alabaster were turned to red brick (`BUILT_OF`): pale again.

**Still weak**: the pools' water has a ripple but mirrors no sky; the Acrópolis' rock shows its facets from near; the first temple's own model stays grey beside its pale court.

**Kept in mind for the next ones**

- The shade is baked at each face's corners: a long wall whose corners lie inside its towers comes out black from end to end. Part it at the towers' faces (`antonia`, `wall`).
- A floor less than half a metre over a building's foot is buried (`SUNK`).
- A near-square model fitted to a long plan (`fit`) melts. `palacio-herodes`, `palacio-david` and `templo-zorobabel`'s court are what is left of those.
- The models antonia, palacio-salomon, portico-trono, casa-bosque-libano and parthenon are not drawn any more; their files stay in `public/` until the owner says.

Draws and thousands of triangles, 1600x900, the frames without a new shadow map (no benchmark; the court has bursts of 194 draws in both builds, 3,367 before and 3,404 now):

| View | Before | Now |
|---|---|---|
| Jerusalén -1000, the court from 230 m | 171; 2,714 | 170; 2,734 |
| Jerusalén -1000, the palaces from 200 m | 162; 2,722 | 159; 2,730 |
| Jerusalén -1000 from 600 m | 232; 4,380 | 234; 4,386 |
| Jerusalén 30, Betzata from 200 m | 122; 6,341 | 126; 6,257 |
| Jerusalén 30, the Antonia from 220 m | 249; 5,029 | 255; 4,966 |
| Jerusalén 30 from 650 m | 235; 5,391 | 235; 5,404 |
| Atenas 50, the Partenón from 190 m | 182; 2,110 | 167; 1,897 |
| Atenas 50 from 600 m | 178; 2,498 | 176; 2,250 |
| Nínive -700, the palace from 380 m | 146; 3,498 | 146; 3,503 |
| Samaria -850, the palace from 210 m | 180; 3,102 | 180; 3,102 |

`offGround()` 0 in the three towns with most changed (Jerusalén -1000 and 30, Atenas 50).
