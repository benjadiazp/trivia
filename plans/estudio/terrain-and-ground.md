# Terrain, ground, roads and territories

Moved verbatim from `plans/estudio.md` on 2026-12-22 (sections in their
original order; "below" and "above" in them may point to another file:
see the index "Moved sections" in `plans/estudio.md`).

### Territories by era (2026-12-10)

Row 47. Research notes in `~/trivia-research-cache/research/territories.md`
(Perspicacia articles and TNM chapters saved beside it).

- **Data** (`src/data/territories.json`, built by `node scripts/build-territories.mjs`):
  the shapes are the tracings of the JW maps of `plans/research/borders.json`
  (none redrawn); the texts, years, references, sources and genealogy links
  are in `scripts/territories/content.mjs` (edit there, then rebuild). Pieces
  of one territory are joined (Manasés east and west, Dan south and north,
  Tolomeo's two, Antíoco's two); shapes are clipped to the map, and labels go
  where the visible area is widest (Roma's over Italia). Each territory:
  id, name (TNM spelling), kind (tribe, kingdom, empire, province, people),
  from/until (half-open, so two eras never show on the year they meet), layer
  (draw order: empire, kingdom/people, province, tribe), colour hint, card
  text, refs (or `noRefs`), sources, `persona` (genealogy), `approx` with a
  note where the source map is schematic or its tint fades, `beyondMap` when
  the map cuts it, `noShape` for Simeón (cities inside Judá) and Leví (no
  land). The `src/data/borders.json` copy is gone.
- **Years:** conquest 1473-1467 (B4); tribes 1467-1077, through Saúl's reign
  (no JW map draws his kingdom; the tribes kept their land); David 1077-1037,
  Salomón 1037-997 (B7); Israel 997-740 and its neighbours, Judá 997-607;
  Asiria 740-632; Babilonia 632-539; Medopersia 539-331; Grecia 331-301;
  Casandro and Lisímaco 301-146, Seleuco 301-64 (Pompey), Tolomeo 301-30 (the map is
  the share-out after Ipso); Roma 63 a.E.C.-70 E.C. (drawn at its greatest
  extent); Judea (with Samaria and Idumea), Galilea, Perea, Iturea 2 a.E.C.-70
  E.C. (B10); the provinces of Asia Menor and Greece 33-70 E.C.
- **Drawing** (`territories.ts`): the year's territories are filled into one
  byte per texel (which territory; 0 none), 2048×1280 over the wide map
  (~1.8 km a texel) and 1536×1752 over Israel and Sinaí (~0.37 km), by a
  scanline fill on the CPU once per era change (2.5-5.5 ms: no worker
  needed). A 256×1 palette holds each territory's colour and its state, so a
  hover changes one texel. The ground's shader reads the four ids round each
  point and keeps the one that covers most of them (bilinear), so borders
  follow a smooth line rather than the texels' steps; where that share
  crosses one half it draws a line about a pixel wide at any zoom. Wash and
  lines fade down among the towns as before. WebGL: `TERRITORY_GLSL` in
  life.ts (replaces `BORDER_GLSL`, no new onBeforeCompile); WebGPU: the same in
  TSL in `webgpu/ground.ts`, with no branch on per-pixel values (derivatives
  need uniform flow). Samplers: 3 instead of the old border masks' 4.
- **Look:** by default the faint wash and thin lines the map always had
  (owner had them on: kept). The "Territorios" button (right toolbar, T) is off
  by default; on, the tints are livelier and stronger, the territory under
  the pointer is lit, a tap on it or on its name opens its card. Names fade
  from clear (far) to faint (close in).
- **Cards** (Inspector.tsx, type `territory`): kind, years, text, "Límites
  aproximados" with why, "Se extiende más allá del mapa", the genealogy link
  (tribes: their patriarch; kingdoms and empires: a king), a link to Leví on
  every tribe's card (and to Simeón on Judá's, its only way in besides its name), refs and sources.
- **Picking:** inspect.ts asks the ground only where no building or person is:
  the pointer's ray is stepped down to the ground and the id read from the
  CPU copy of the texture (no rays against polygons).
- **Checks:** `npm run check:mapa` now checks territories.json
  (`scripts/check-territories.mjs`): ids, kinds, years, rings (3+ points, on
  the map, not repeated, not crossing, with area), labels inside, sources,
  refs or noRefs, personas, no overlap within a layer in the same years.
- **Cost:** GPU time the same with the layer on, off or empty (2.2-2.3 ms on
  `?webgpu`, Canaán from 150 km); about 5.3 MB of GPU memory for the id
  textures.
- **Gaps (not invented):** Saúl's own borders; Simeón's and Leví's shapes;
  a line between Judea, Samaria and Idumea; Cilicia apart from Siria; Chipre,
  Creta and Egipto as provinces; satrapies and the Assyrian and Babylonian
  provinces; the Decápolis.
  - 2026-12-23: read again. Perspicacia «Decápolis» says it had no precise
    borders, and «Idumea» gives only its reach (round Hebrón, north to
    Bet-Zur); B10 prints both names with no line, and the map already shows
    them so (`territories.json`, "labels", 2 a.E.C.-70 E.C.). Nothing to
    add: every gap stays, with no new source for a line.
- **For the owner to review:** the card texts in `scripts/territories/content.mjs`
  (54 territories), the years above (Babilonia from 632, B9 dates it 607), the
  colours.

## Roads painted on the ground at every zoom (owner, 2026-12-13)

The owner: roads and streets still read as floating over the terrain,
above all in first person — could they be painted over it? They could.
The far roads always were (roads.ts: a 2-channel mask the ground's
shader paints, ~130 m a texel), but close in a mesh of strips lifted
0.3 m over the ground took over — the floating the owner saw. Now:

- **A third mask follows the camera** (roads.ts `drawRing`): 2048²
  texels over a box a few times the viewing distance (1.2 m a texel at
  street level), redrawn on the GPU when the camera leaves its cell,
  zooms a step (×1.5) or the year's roads change, cut where it crosses
  a town. The ground's shader blends it over the regions' masks inside
  its box (webgpu/ground.ts `roadNearTexel`, `nearness`), so roads are
  painted on the terrain at any zoom: they follow every undulation,
  take the terrain's light, shadows and weather, and can never float.
  The strip meshes are gone, and with them their per-pan rebuilds
  (groundAt per 8 m sample), their Lambert lighting mismatch and their
  missing shadows.
- **Town streets are laid on the ground itself** (townBuild.ts
  streetRibbon: lift 0.25 m → 0): the street material raises them a
  whisker in the vertex stage, growing with camera distance
  (webgpu/materials.ts streetNodeMaterial positionNode), since far
  from the camera a coarser terrain level can drift a metre or two
  from the sampled ground. Near, they are flush: walkers' feet now
  stand on the street surface, not in it. Kept as ribbons (not the
  mask) so each town keeps its own paving colour and slabs.

Verified on the Jericó oasis roads (painted strip sweeping to the
gate, junctions, terrain shadows across it) and Jericó's streets
(flush, no z-fighting, 60 fps; the roads part of the frame now costs
0.00 ms). The masks don't care about terrain height, so reground no
longer touches roads.

### The towns' ground presentation (owner, 2026-12-14)

Three reports, one root: how a town sits on the ground.

- **"Zooming to a hill, the terrain disappears"**: first taken for snow,
  wrongly (see the second round below). What that work did leave is
  right in itself: roofs share the ground's ragged snow edge
  (webgpu/weather.ts snowRagged), and painted streets whiten with it.
- **Painted roads hit the walls instead of the gates.** The highway
  polylines cross the town wherever they cross it; the ring cut them at
  the town outline, leaving a blind stub at the wall. Now the run bends
  to the walled town's nearest gate (towns.ts gateNear, roads.ts
  drawRing), and the ring redraws when a build finishes
  (towns.version() in the ring key), so the approach road turns and
  enters through the gate's passage.
- **Streets looked disorganized**, and the owner asked for them painted.
  The street ribbons are gone end to end (towns.ts streetSteps and the
  mesh, townBuild.ts streetRibbon, the worker's ribbon packing,
  streetNodeMaterial, weatherStreet): the ring's mask gained a blue
  channel (RGBA near target; the far regions stay RG) carrying street
  coverage with a paved bit (kinds 3 and 4), and the ground shader
  paints trodden earth or stone slabs under the roads' layer. The gate
  exits are painted as the dirt roads they are (kind 0). Streets are
  flush with any terrain level by construction, get terrain shadows,
  snow and GI, and the per-town paving hex collapses to earth/stone
  (the data keeps the hex if we ever want it back). Street data
  (walkers, doors, crossings) is untouched.

Polish left from this round: scrub and stones still grow on painted
roads outside the gates (the old ribbons merely covered them) — carve
the ring's roads out of the ground cover; the bend into a gate meets
the road at a right angle, which could ease into a diagonal; a plaza
by the market could be painted like the streets; and the owner's idea
of a layout system that places houses and props along the painted
streets (the generator already lays houses in rows along the lanes,
but pads and props ignore them).

### The towns' ground, second round (owner, 2026-12-14)

- **The vanished hill was a hidden tile.** hideBehindHills (scene.ts)
  hid a terrain piece when five points at its top were behind a ridge. A
  tile is 7.7 km wide: standing low on it, all five can be, and the
  coarser maps leave a hole under it, so the sky showed through. 13 of 80
  low cameras round Jerusalen had the finest tile missing underfoot. Now a
  piece within 5 km of the eye or the target is always drawn, the others
  are looked at on a 5 x 5 grid, and their top comes from the finest level
  (the coarse one steps over the peaks).
- **Streets were never drawn** after they moved into the ring's blue
  channel: three types a texture read by the texture the node is made
  with, and the stand-in had two channels. It has four now.
- **Roads through the cities**: bending a cut road to the nearest gate drew
  a straight line across the town. roadRoute.ts now leads each highway
  round a walled town, 35 m outside its walls (its convex hull), the
  shorter way; one that ends in the town goes round to the nearest gate.
  Worked out when the year or the towns change, not at every redraw.
- **Review by numbers**: `debug().roads()` and `debug().hidden()`, used by
  the new skill `.claude/skills/map-visual-review`.

### Roads and streets as materials (owner, 2026-12-15)

The ways were a flat colour painted over the lit ground: no sun, no
shadows, no relief, which is most of why they looked pasted on. Now
they are layers of the close-up ground (webgpu/ground.ts), lit, shaded,
height-blended and weathered with it:
- dirt roads: the soil pressed flat and paler, two wheel ruts, a crown
  with litter between them, loose stones at the edges;
- paved roads and the classical towns' streets: polygonal flags with
  joints (groundDetail.ts pavingCanvas, a code-drawn PBR set) and a kerb;
- earth streets: trodden, darker, with the town's litter.
The ring's alpha now holds where across the way a point is (1 on the
middle line), which places ruts, crown and kerbs. From afar, where the
close-up fades, the old colours remain, lit by the relief. Fields no
longer paint over a way.
- The plants (grass, shrubs, stones, flowers, trees) keep off the ways as
  painted (roads.ts paths: round the towns, the ways out of the gates);
  before, they grew on the ways round the walls.
- Cost on the Windows PC (bench, 2 runs, uncapped): +0.1-0.2 ms a frame
  on average, p95 +0.5 ms (jerusalen-1km 3.05 -> 3.25, wadi-qelt 3.05 ->
  3.15; jerusalen-calle within its noise).
- Checked on screen: the Via Egnatia at Filipos (50 E.C.) paved in flags,
  Cesarea's paved streets, Siquem's dirt roads with ruts, a road in a
  wall's shadow at 16:30 darkening with the ground beside it.
- The road index for the plants is keyed by the roads and the towns'
  outlines, never the year alone: moving along the timeline places
  nothing again (0 rebuilds over three years).
- Still to do: ruts run perfectly parallel (a little wander would help);
  the orbit camera stops ~20 m up, where the soil's grain has mostly
  faded, so the textures show best walking (Caminar aquí).

### Nínive's noisy ground (owner, 2026-12-15)

Not a regression of the road work: it showed with the roads hidden, and
in the "Hoy" view with no town at all. Three causes, found by switching
parts of the close-up ground off (`debug().groundView(1-4)`):
- **Precision far from the map's origin** (the real speckle). Nínive lies
  ~750 km out, where a 32-bit world position keeps only ~8 cm. The slope
  and pixel size the ground works out per pixel from it came out random
  where a pixel is 2-3 cm, which strewed steep-rock and scree specks over
  flat ground; its fine noise broke into blocks. Now the ground measures
  from a camera-relative position taken in the vertex stage
  (groundDetail.ts groundNoiseOrigin, on a 100 km grid so no pattern
  slides). The shadow offset had the same flaw (on a Mac with shadows it
  would have shown as acne far from Israel).
- **The photo is today's city.** Ancient Nínive lies under Mosul: the
  satellite photo is grey concrete there, and the land classes read from
  it call it sand. In and round the standing towns (townZones, the 32
  nearest) the close-up ground now takes natural soil's hue and no sand.
  From far off (the close-up faded) the photo's grey still shows.
- Water was ruled out (groundView 4).

House-mes-m1's roof (the dark triangle seen from above): rendered top
down in Blender, a tilted slab, its stair's cover, crosses the flat roof,
above it on one side and under it on the other. Out of the towns for now
(buildings.ts FLAWED); m0, m2 and m3 render sound. To bring it back:
make it again with map-models (a new picture and image_to_3d, ~21
credits), or cut the slab in Blender on the Mac's work folder.

The houses' other glitch was the same precision far out: each model
copy's vertices were placed at their absolute place on the GPU (~8 cm of
precision at Nínive), so a house's pieces snapped apart and into each
other: dark slashes and slits that flickered as the camera moved. The
copies (models, cards and stand-ins, webgpu/models.ts originNode) are now
placed relative to a point by the camera, and their group stands there,
its matrix worked out on the CPU in doubles. Jerusalén unchanged.

### Terrain, ground and roads, open items (2026-12-22)

- **Relief while zooming.** The symbolic towns' blocks take the relief from
  a uniform and the journeys' lines are moved in their own buffers. The real
  cost was the real-size towns: their ground is now kept at full relief
  (towns.ts `footings`) and only multiplied, and they stand again once the
  relief rests (220 ms). In a 16 s zoom, in all: setRelief 124-138 -> 45-50
  ms, the towns' reground 1130-1205 -> 509-541, their finish 1660-1823 ->
  692-727 (measured at a 400 ms wait and bigger steps).
  The longest frames did not get shorter: they are shader builds, model
  placement and crowds. Zoom, 2 runs each: 70 and 71 ms before the branch,
  71 and 71 with it but without the new looks, 159 and 107 with them; three
  earlier runs were too noisy to compare (89-428 before, 123-396 after).
  The looks' part in that is not explained.
- A flaw found on the way (sceneWarm.ts): a new draw that waited over 1.5 s
  was shown, then hidden for good by its late warm. The journeys' lines
  vanished that way once they stopped being made again at every zoom step.
- **Missing tiles.** A 404 carries its folder's immutable rule (`_headers`
  can't tell the status). A file that isn't there is asked for once more past
  the cache; 403/404 is then final, other failures wait 2 s to 1 min, six
  tries. Checked with a server that fails: 2 requests a file for a 404 (and
  the tile stands if the second answers), 7 for a lasting 500.
- **Tiles.** Saved ones are read without writing (last use stamped at most
  hourly); their mesh is made in the paint worker; heights are copied only
  under a pad. A fine tile's level goes by the parts no loaded ultra tile
  covers: at Jerusalén street level its triangles went from 623-657k to
  492-526k, the same picture. Hills are tested a quarter a frame.
- NaN for "outside" in the samplers: measured, no garbage saved; left.
  `buildTerrain`'s arrays were already made in the worker.
- **Looks.** Town ground takes its moisture from the land round it
  (townLand), has a ragged edge and is trodden between the houses; the
  photo's grey is taken out from afar too. Ruts wander, verges break up, the
  market square is painted, ways bend into gates. Grass thins with no round
  edge, and dry land has some grass and a few flowers.
  The looks' GPU cost is not measured: the test that drew frames directly
  raised "Invalid CommandBuffer" errors in both builds, so its times don't
  count. To measure on the Mac.

### The shores, 2026-12-23

In code only; the files in `public/terrain/` are the same.

- **Tiro's coast was land** to a ruled line: the rift's box (`lakes.ts`,
  where the sea level is not the shore) took in 1 km of it. A corner is cut
  off the box.
- **The brown strip across the sea** was a fine tile's edge, eased to the
  coarse ground clamped at the water. Every tile on the coast had
  one, and so did the Mar Salado (off En-Guedí).
- **White patches on the coast's land** (Tiro, Cesarea): the sea's surface
  rose with the ground and came up through flat land. It now stops at 0.
- **The stepped outline:** the ground fell from 2 m to -6 m between two
  samples. Land and sea are blurred together over two samples and the shore
  is their middle line (`shoreHeights`).
- **Stray ponds:** patches of a few samples at or under the water are land
  (`fillPuddles`): under 5 ha by a lake, 36 ha by the sea.
- **White beaches** at Capernaúm: a surf line at full strength on still
  water; and blue holes in the lake, where the coarse heights read above it.
- `PAINT_VERSION` 4: every device paints its saved tiles once more.

### Shores, rock, rivers and ruts, 2026-12-23

In code only; the files in `public/terrain/` are the same. `PAINT_VERSION` 5:
every device paints its saved tiles once more.

- **The lakes' shores** are smoothed as the sea's are (`shoreHeights`). Their
  spikes, green shoals and dry specks were the data's noise of a metre round
  the lake's level: samples at that very level were painted as land and lay
  under the drawn water. Specks under 5 ha in a lake are water.
- **The orange rim** was sea-floor sand on dry ground: the paint asked the raw
  heights what was sea, the mesh used the smoothed shore. Both use the shore
  now.
- **Ponds by the shore.** At Tiro, small water cut by a tile's edge was taken
  for open sea, and a narrow inlet was dammed by the tile's edge easing to the
  coarse ground. At Cesarea it was no pond: a field of flax in flower, painted
  solid blue.
- **The cones on Tiro's cape are in the terrain data**: samples of 57 and 70 m
  beside holes of -16 m at 33.27, 35.19 (radar noise). `fellTowers` levels a
  sample over three times the ground round it plus 10 m where that ground is
  under 12 m, north of 30.9: 62 samples on the ultra tiles.
- **Rock like camouflage** (Sinaí): the noise that breaks the rock's edge up
  close made a hard two-tone pattern from afar. It fades with distance, and
  the rock takes more of the place's own colour there.
- **The smear below Jope** was the low cloud layer seen from above. A quarter
  as strong from there.
- **The rivers' banks** come from a distance to the river's line, kept in the
  kinds' G (`riversInto`, a half on the bank), instead of a stroke; the shader
  draws the edge a pixel wide. A lake is marked with a little R.
- **The rivers are half as wide** (`RIVER_METRES`). What reads the width:
  `riverTest` (plants, grass, hamlets), the kinds' G (`ecology.ts`
  `riverShare`: reeds and bank trees), the land's sounds, and the baptism's
  place, moved some 300 m to the new bank. No other story stands on a river.
  Menfis no longer stands half in the Nilo. Their lines wind a little, corners
  rounded (`meander`: invented, 110 m to each side on the Jordán), and from
  near the water goes from silty shallows to a deeper middle.
- **Ruts at a crossing** fade where the two ways' profiles crease (the slope
  over 2.4 m is less there). Tried first and dropped: one road's ruts yielding
  to the other's in the mask; at a fork they ended in a blunt U.
- Cost: no difference above the noise. `bench:mapa`, whole pass, uncapped, 1×,
  before and after in turn, three rounds on a PC other agents were using, GPU
  ms: Jerusalén at 1 km 14.5, 11.5, 5.1 before and 5.7, 10.4, 4.7 after; its
  street 13.1, 11.8, 10.4 before and 9.5, 10.3, 11.1 after. The load moved it
  far more than the change: repeat on a quiet machine for a real figure.
  Smoothing a coast tile's shore and painting its rivers is in the worker; the winding line adds 1-2 ms a tile.

### The ground near and far, December 30, 2026

All in `webgpu/ground.ts`, with no new picture read (the houses' shade is in
rendering-light.md).

- **The 3 m lattice.** The detail picture is laid bent by the 10 and 30 m noise,
  its two sizes take turns, stones gather in some spots and leave others swept
  (`stony`), the soil's tone goes from place to place, sand is rippled in fields
  with smooth sand between (`blown`), and the metre beside a way is trodden
  (`trod`).
- **The far land's lift from low** is one number a picture (`farFromLow`) and
  judges the photo without its painted relief. Before, a slope painted in shade
  passed for dark woods and was lifted, then had its shade taken out: too bright
  on the south-east sides.
- **Detail by the canvas's pixels.** `px` is multiplied by `drawnScale`
  (`webgpu/common.ts`, set by `post.ts`): the close-up ground no longer comes and
  goes with the picture's scale. Only where the pass is scaled; on phones, where the
  canvas itself is, it is as before.
- **The Black Sea's seam.** Roma's and Persia's shapes cut across the coast from
  Sinope to Trebisonda. Their colour and line fade toward that edge over about
  100 km (`territories.ts` `SEAM`). No border was added or moved.
- **Low shrubs**: the painted ones beyond the patch are a little denser, nearer
  the standing ones'.
