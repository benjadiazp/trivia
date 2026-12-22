# Map: the first plan and rounds 1-7 (2026-12-08 and 12-09)

Moved verbatim from `plans/estudio.md` on 2026-12-22 (sections in their
original order; "below" and "above" in them may point to another file:
see the index "Moved sections" in `plans/estudio.md`).

## Map: plan

1. A prototype first: the terrain from real elevation data, plus 2 journeys,
   so the owner can see how it looks and feels.
2. A first version:
   - About 30 well-known places.
   - 4 journeys: Abrahán, the Exodus, Jesús, Pablo.
   - The timeline.
3. More events in sourced batches; narration with ElevenLabs.
4. Landmarks with Meshy/Blender (optional); a "¿Dónde ocurrió esto?" quiz
   tied to the games.

Status (2026-12-08): first version built, on branch `genealogia`, not pushed.
- Route `/estudio/mapa` (`src/app/estudio/mapa/`): `scene.ts` (three.js,
  MapControls, CSS2D labels, renders only on change, disposes on leave),
  `BibleMap.tsx` (journey buttons, step card, place panel, timeline with play
  and era jumps), `atlas.mjs` (joins the data).
- Data: `src/data/places.json` (61 places, `certain: false` = probable site),
  `journeys.json` (9 journeys: Abrahán, Jacob, José, El Éxodo, Jesús, Pablo's
  three journeys and the voyage to Rome), `events.json` (single events).
  Every dated step has a `source`; every approximate one has a `note`.
- Spellings checked against the TNM text (2026-12-08): Beer-Seba, Mará,
  Cadés, Ezam (Éxodo 13:20, read verbatim; not used yet), Cohat, Perga,
  Bellos Puertos, Peniel/Penuel. Aarón died in 1474 a.E.C. (Perspicacia,
  «Aarón»).
- Terrain: `scripts/build-terrain.mjs`, run by hand with a cache folder
  outside the repo. Source: Terrain Tiles on AWS Open Data (terrarium PNG;
  SRTM, GMTED2010, ETOPO1 and others; attribution shown on the map). 300
  tiles (19 MB) downloaded; output in `public/terrain/`: wide (lon 10–50,
  lat 22–43, 1600×996) and detail (Israel and Sinai, 720×1105), Int16
  meters, 4.6 MB in all. Spot checks: Hermón 2801 m, Dead Sea −415 m, Sea of
  Galilee −216 m, Jerusalén 727 m.
- Lakes below sea level and the Jordan rift are drawn with simple outlines;
  rivers (Jordán, Nilo, Éufrates, Tigris) are rough polylines. Routes are
  schematic arcs between stops.
- Checks: `npm run check:mapa` (places on land and inside the map, sources
  and notes, people exist, exact events inside exactly dated lives, steps in
  time order). Review list: `npm run review:mapa` → `docs/mapa.md`.

Quality and navigation pass (2026-12-08, owner: "improve the quality and
navigation"):
- Era jumps on every width; a piecewise timeline (each era gets the same
  width, so 47–59 E.C. is usable); previous/next event buttons; zoom and
  "Ver todo"; place search (ignores accents); host keys ← → (event or
  step), space (play), + − 0 (zoom), Esc (close the panel).
- Names shown without hover, by priority, hiding the ones that would
  overlap; more appear when zooming in.
- The terrain painted as a texture at full data resolution with baked
  relief shading; lakes from the elevation data; rivers snapped to valley
  floors and painted in; the map's edge fades into the sky. Download
  unchanged (4.6 MB); about 10 MB of GPU memory; ~17 ms per frame on a Mac.
- Journey steps no longer open the place panel (it covered the map on a
  tablet), and the camera aims right of the step card.

Open points:
- Not tested on a real tablet yet (performance, pinch on the map).
- Pablo's journey years follow the "hacia" ranges of Toda Escritura; the
  voyage to Rome is dated approximately (58–59 E.C.), marked as such.
- Next: more events per era (judges, kings, prophets, exile), the Exodus
  route reviewed against the TNM appendix maps, narration and landmarks
  only with the owner's approval (credits).

## Way of working (owner, 2026-12-08): the map rounds that followed

Map performance (2026-12-08, owner: "could the map implement LOD and other
optimizations?"). Measured on an M-series Mac before → after:
- Terrain in chunks of 128×128 samples (wide map 104, minus the ones under
  the detailed patch; detailed patch 54), each with 4 levels of detail
  (every 2, 4, 8, 16 samples) switched by distance, with skirts so seams
  don't gap, and culled off screen: 1.19 M → 112 k triangles at the start
  view, 174 k up close (49 draw calls).
- Terrain built in steps without temporary objects: 662 → 323 ms, the
  loading message keeps moving. A worker was tried and dropped: macOS ran it
  about 3× slower, and the offline cache served an old copy after a rebuild
  (Turbopack keeps a worker chunk's name when its code changes).
- On a slow device (frames over 22 ms while moving) the map moves at 1×
  resolution and sharpens when it stops.
- Not done: occlusion culling (from above, hills hide little; WebGL
  occlusion queries arrive a frame late and cost more than they save).

Detail streaming (owner: "yes please", 2026-12-08):
- build-terrain.mjs also cuts the land of Israel (lon 34.2–36, lat
  30.5–33.5) at ~100 m (the detailed map is ~470 m) into 82 tiles of 256×256
  samples with a one-sample border (open-sea tiles skipped), 3.45 MB.
- All height files are now row differences, gzipped, unpacked in the
  browser with DecompressionStream: the two loaded at start went 4.8 →
  2.6 MB. Their names carry a hash, so the offline cache keeps them for good
  (terrain.json, refreshed, names the current ones).
- The map loads tiles within 16 units of the camera and in view, 3 at a
  time, paints them with the same colors (rivers as wide on the ground), and
  lets them go beyond 24 units (at most 64; recent heights kept in memory).
  The detailed map isn't drawn under a loaded tile (a mask, one texel per
  tile). Tested: 41 tiles on zooming into Jerusalén, each fetched once, no
  seams; the fine-to-coarse edge shows only as smoother relief.

Offline (owner: "separate buttons to download either the games or the
study materials"): two buttons on the home page. Saving a group deletes
only its own old files (recordings for the games, height files for the
study), so saving the study doesn't drop the games' recordings.

Map, round 3 (owner, 2026-12-08: why only part is detailed; "looks like a
heatmap"; borders; cities by date; trees, landmarks, travellers. Owner
allowed downloads, Meshy, Blender MCP, ElevenLabs and new MCPs or APIs):
1. Cities by date (done): places.json has kind (city, region, natural),
   from (founding or first mention, estimates marked), until, whenSource.
   A city isn't drawn before it existed; check:mapa makes sure no event
   happens at a place before its "from", and no city predates the Flood.
2. Natural colors (done): NASA Blue Marble Next Generation (public domain,
   ~500 m, via NASA GIBS) under our relief shading, gentler over the photo.
   build-terrain.mjs writes one hashed JPEG per region (0.4 MB in all);
   the modern evaporation ponds south of the Dead Sea become salt flats.
   Fine-tile edges ease into the coarse ground, and the coarse ground stays
   under a tile edge with no loaded neighbour, so no cracks.
3. Next: trees and landmarks; 4. travellers on the journeys; 5. borders by
   era; 6. finer terrain beyond Israel (tile pyramid).

Map, round 4 (owner, 2026-12-08: "fauna and shaders to make the map feel
more alive": birds, flowers where they belong, whales and other animals,
water and sand shaders; more features welcome):
- life.ts (done): the terrain shaders read a second small texture of what
  the ground is (sea depth, fresh water, sand or green, from paint) and add
  moving water with glints, a thin surf line where a texel is small on screen,
  dunes and sand ripples, swaying grass and wildflowers up close, and cloud
  shadows. Flocks of birds (storks, cranes, gulls) circle where they gather
  (Hula, Jordan, Nile delta, Mesopotamian rivers, coasts), moved entirely in
  the vertex shader. A button on the map turns it on or off; off by default
  when the device asks for reduced motion. While on, the map redraws ~30 times
  a second (15 on a slow device); only chained frames count as slow.
- Fine tiles take their sea depth from the coarse maps (the fine data reads 0
  at sea), so the sea's color matches across tiles.
- Next: Meshy models (travellers, soldiers by nation and era, characters,
  landmarks, animals: whales and dolphins, herds), following JW
  illustrations described in our own words (references in the scratchpad;
  owner approves the list and credits first).

Map, round 5 (owner, 2026-12-08: storytelling is the focus; cities as simple
3D models with detail up close; the Exodus with Egypt's army and the sea
opening; every Bible story animated in time; labels for seas, rivers,
deserts; Play at storytelling pace; a narrator reading each step):
- Labels (done): src/data/features.json, TNM names with refs, quieter style,
  never over a city's name; regions with from/until.
- Terrain (done): detail and fine tiles widened over the Nile delta, the Gulf
  of Suez and Sinai (fine: 284 tiles, 12.5 MB, streamed).
- Stories (story.ts, first version done): every journey step plays as a
  scene: the company (single, pair, family, caravan, crowd, group, or a ship
  when the way is over water) travels from the last place, the camera
  frames it and follows; effects partSea, pursuit, pillar, night. Steps
  declare scene.travel / scene.effects in journeys.json; check:mapa checks
  them (partSea from shore to shore over water). Play waits for the scene
  and the reading time. ?depurar exposes window.mapa.seek(t).
- Next: city models (procedural, by culture and era, more detail up close),
  effects for the other stories (Jericó's walls, Sodoma, the Flood, Babel,
  Elías on Carmel, the destruction of Jerusalén, Pablo's shipwreck...),
  narration (ElevenLabs: dry run and the owner's yes first), Meshy models
  replacing the simple actors (list and credits approved first).

### Round 6 (2026-12-09): detailed cities and real models

- The owner's standard: "low poly" means optimized for the browser, not a
  stylized look. Models must be good quality, with LODs (detailed up close,
  light from afar), textures and dedicated shaders, following the JW
  publications (the Study Bible's media included).
- Done: a facade shader on the code-built towns (masonry courses, mud
  bricks, a door with its lintel, small high windows, parapets, roof
  hatches, gate passages, arrow slits). Its detail fades with distance.
  Also real battlements, gatehouses, outside stairs, Jerusalén's size by era,
  and Rahab's house in Jericó's wall.
- Approved and running: about 1,270 Meshy credits for 42 models (6 hero
  pieces and 36 props), each exported in 3 LODs from Blender. At runtime:
  far = code-built boxes, mid = lod2, near = lod0 only for the nearest
  instances; crowds always on lod2; keep a triangle budget.
- Next: Jerusalén laid out by era from the JW maps (walls, gates, the temple
  hill, Ofel, the western hill), not the generic round town. Then the scenes
  for Jericó, the wilderness (58 stops, 98 events) and the Flood, from the
  research files.

### Round 7 (2026-12-09): water, sound, roads, today, UI

- **Water is its own surface** (`water.ts`): the sea at sea level, the Mar de Galilea and the Mar Salado at their own levels. The terrain under them is the seabed. Land is always drawn above the water (at least 2 m), and the Delta's fields inland of the coastal lagoons are dry, so the two never cut through each other. Shore towns are moved inland until they stand on land (`cities.ts`, `onLand`).
- **Flowers:** real wildflowers and grass up close (`flora.ts`: crossed cards, 70 m around the camera); no painted dots or colour drifts from afar.
- **Sound** (`ambience.ts`): 12 ambience loops and 12 story sounds, recorded with `npm run sfx -- --set mapa` (into `public/sfx/mapa/`). Each loop's volume follows what is around the camera's target; the games' sound setting turns them off. Story sounds so far: the sea opening and closing. The rest wait for their scenes (Jericó, the Flood).
- **Roads** (`roads.ts`, `src/data/roads.json`, research in `plans/research/roads.md`): from the TNM appendix maps' own vector roads, by era. They are painted into the ground through two masks; the shader cuts them to their real width.
- **Hoy:** today's countries, capitals, cities, seas and landmarks (`src/data/modern.json`) instead of the Bible's names. Modern borders are still to draw: they will use the same painting as the ancient borders.
- **UI:**
  - compact glass panels;
  - the map's controls in a column on the right;
  - eras over the timeline's track;
  - sources behind an info button;
  - full screen (button and F);
  - the borders of each era, with their names;
  - the ambience is lowered while the narrator speaks.
  - stories use the 3D models (people, animals, chariots, ships), scaled up from afar;
  - Jericó: the march around the walls, the shout, the walls fall (Rahab's stretch stands);
  - Play starts at the story's first place;
  - a real-size town for every place on the fine terrain, built near the camera.
  - cities are the real-size towns at every distance (no symbols), every place gets one;
  - the ground's height follows the drawn triangles exactly;
  - sky dome, hour of the day, light and reflection probe (sky.ts);
  - ~30 m terrain of the land of Israel, streamed (ultra level);
  - the ground painted close in from materials made in code;
  - grass tufts (grass.ts); houses made in code by land and age (buildings.ts);
  - open villages, tent camps; wells, threshing floors, sheepfolds, fields;
  - particles (vfx.ts): Jericó's dust, chariot dust, fire, spray, oven smoke;
  - fishing boats on Galilee, ships off the ports.
  - hardware: an M5 MacBook and M4 iPads, not a TV; budgets raised (more full models, longer
    reach, ~100k grass tufts); animation on every display frame; dynamic resolution keeps ~60 fps;
  - profiler (`?depurar`, profiler.ts): fps, GPU time, size, draw calls, triangles, CPU per part;
  - clouds clear away near the ground; Jericó's ruins after the conquest, a generated town in the
    years a researched plan doesn't cover;
- **To do (owner's requests, 2026-12-09):**
  - a city system: each city its own look and feel, its people's behaviour;
  - first-person walk through a city;
  - shadows that a TV can afford, and baked occlusion culling;
  - forests from afar (the near trees extended as cards);
  - Solomon's palace blocks rise to their highest corner on slopes;
  - Jericó has no town after 1472 a.E.C. (Hiel rebuilt it some 940 a.E.C.);
  - modern borders in Hoy (needs a source such as Natural Earth: ask first);
  - the Jericó and Flood scenes with their sounds;
  - Saúl's reign has no borders of its own (no JW map between −1117 and −1077): the tribes' land is shown through it (row 47).
