# Weather

Moved verbatim from `plans/estudio.md` on 2026-12-22 (sections in their
original order; "below" and "above" in them may point to another file:
see the index "Moved sections" in `plans/estudio.md`).

### Weather (2026-12-10, row 50)

Research: `~/trivia-research-cache/research/weather.md` and its folder
(Perspicacia «Lluvia», «Rocío», «Nieve», «Viento», «Granizo», «Estación»,
«Calendario» and its month table, «Euroaquilón», «Neblina», «Nube»,
«Trueno», «Relámpago», «Palestina» "Condiciones climáticas», «Galilea», «Galilea,
Mar de», «Líbano», «Hermón», «Egipto», «Malta»; the Watchtower 2022 box on
the Hebrew calendar). Perspicacia has no «Clima» or «Tormenta»; the TNM
appendix B15 was not found by the search.

- **State** (`weather.ts`, no three.js scene code): the month (0 Nisán ...
  11 Adar, Nisán by default) sets `fieldSeason` piecewise on farmland's
  anchors (Hesván 0.08 ... Nisán 0.45, Siván 0.65, Ab 0.82) and the
  chances per month (rain, thunder, hail, the east wind's dust, morning
  mist, the Levant's snow line, cold spells). The climate is a field of
  ~30 anchors blended by distance (coast, Sefelá, Judea, Samaria, Galilea,
  Carmelo, the lake with squalls, the Jordán, Mar Salado, Négueb, Arabá,
  Sinaí, Lebanon, Hermón, Damasco, the Nile, the Delta, Mesopotamia,
  Asiria, Arabia, Persia, Anatolia, Greece, Italy, Chipre, Creta, the open
  sea): rain, dust, January and August temperatures, squalls, snow line
  shift. Outside the Levant the Mediterranean pattern is an illustration.
- **Days:** fronts from the west and showers are a noise in lon, lat and
  time (day + hour/24): the same year (`setWeatherYear`), month, day and
  hour give the same weather; the day counter moves when the clock passes
  midnight. Wetness and fallen snow look back 10 hours. Lightning strikes
  hash the clock's half seconds. Sampled stats (`npx tsx` on the sampler):
  Jerusalén rains ~27 % of hours in Kislev-Tebet, none in Tamuz-Ab, snows
  a few % in Tebet-Sebat; Capernaúm squalls 8-13 % in winter; Cairo and
  Babilonia dust, almost no rain; the Hermón snows a third of winter hours.
- **Who wins:** a story's weather, then the «Clima» choice, then the drawn
  weather. Story effect `{ type: "weather", mode?, rain?, storm?, hail?,
  overcast?, fog?, haze?, dust?, wind?, windDir? }` (check:mapa knows it);
  `storm` steps (Malta) get rain, wind and lightning; the Red Sea crossing
  a strong east wind (Éxodo 14:21); Gabaón's hail step a storm with hail in
  a cell over the fleeing army (`cell`, drawn larger from afar); any other
  step **fair weather**, so nothing rains by chance on a story. Before Adán
  the weather is off (creation.ts has its own sky).
- **UI:** `WeatherControls.tsx` (props: month, mode, now, enabled, onMonth,
  onMode) and `ConnectedWeatherControls` (weather.ts's own store), mounted
  in the hour panel for now (the UI redesign moves it). Gráficos: «Clima»
  (Sí/No) and «Lluvia y nieve» (No/Media/Toda, WebGPU), `?clima=0`,
  `?lluvia=0|1|2`. `?depurar`: `mapa.weather.setWeatherMonth(9)`,
  `setWeatherMode("storm")`, `forceStrike(km, holdSeconds)`, `currentWeather()`.
- **Both paths:** sky.ts `setWeatherSky` joins the grey deck and the dust
  haze (a yellowed deck) to a story's cover in `apply()` (fog colour,
  lights, the models' blurred sky re-made when it changes by 0.15), dims
  the land's tint, and the flash brightens the deck and the sky light each
  frame (not through `apply`, so no cube redraw). The cloud cover is one
  eased value: the dome's `cloudCover`, and `cloudBias` added to
  cloudDensity on both paths, so the ground's cloud shadows and the heaped
  clouds now follow region, season and weather (they ignored them before).
  The clouds drift with the weather's wind (`setCloudWind`); grass and crop
  stalks sway harder and faster with it (GLSL and TSL). water.ts
  `setWeatherSea`: the weather's wind raises the waves when stronger than
  the usual (WebGPU FFT), and the WebGL water gets rougher and greyer
  (`seaStorm`). Fog range: rain, snow, hail and dust shorten it.
- **WebGPU** (`webgpu/weather.ts`): rain streaks (40,000 at most in a
  42 × 22 m box), snowflakes, hail and dust motes, each a pure function of
  time and its seeds in the vertex stage (no compute buffer needed: seekable,
  paused stories show the same drops), wrapped round the camera, the draw
  range following the rate; splashes as rings on the grass's height picture
  round the target; lightning bolts (a jagged ribbon with a branch, added
  light, flickering) with thunder delayed by distance (3 s a km up to 3 km,
  then faster); the ground wet and darker, puddles on the flat close in
  mirroring the sky cube with rain rings, snow above the snow line on
  gentle slopes (in metres: the relief is exaggerated from afar), dew
  glinting at dawn; streets wet with puddles (emissive mirror); masonry
  wetter, glossier, snow on tops; Meshy models glossier and darker when wet
  (colour and alpha kept); valley mist as `scene.fogNode`: below the lowest
  ground within 3 km + 60-200 m, thickening with depth and distance.
  WebGL: no falling particles, no wet ground, no mist layer (the fog range
  stands in for it).
- **Dome order:** the sky dome is drawn last among the opaque things,
  just inside the far plane, with the depth test (renderOrder 1000), so
  only the sky's own pixels pay for it and its clouds. The bolt and the
  rain are drawn after the WebGPU water (renderOrder 20): the water covers
  transparent things drawn before it.
- **Sounds** (ElevenLabs sfx, 73 s): `rain`, `rainWater`, `gale`,
  `thunderNear`, `thunderFar`; heavy rain reuses `downpour`, hail `hail`
  (ambience.ts maps loop names to files). Mixed in `weatherView.hear`:
  rain light/heavy near the ground, rain on water by the share of sea and
  lake, the gale by the wind, birds quiet in the rain.
- **Measured** (production build, `?webgpu&nitidez=1&depurar`, 1470×689,
  machine busy: load 15-25 with other agents' map tabs): Jerusalén at
  street level in walk mode, medians of ten one-second readings, storm
  1.9 / clear 1.75 / storm 1.75 ms GPU, so heavy rain's particles cost
  ~0.1-0.2 ms (within the noise; budget 1 ms). That pair does not isolate
  the ground's and streets' always-on part: since then snow is worked out
  only near the snow line and puddles only in wet weather, so a dry pixel
  below the snow line pays two tests; not measured on its own. Gabaón step
  4: 3.4 ms wide; the close shot over the hail cell read 9 ms before the
  stones were sized by the distance outside the cell, 3-6 ms after (seek
  2 s). Sounds checked by the files fetched in a storm at Capernaúm
  (`rain`, `downpour`, `gale`, `thunderNear` after a strike) and
  `debug().heard` (rainHeavy 1, gale 0.8, wind 0.9).
- **Screens** (agent scratchpad, not in the repo): Jerusalén street before
  and in rain, Capernaúm market in a storm with a flash, the Mar de Galilea
  in a storm with a bolt, the Hermón and Anti-Lebanon under snow from
  ~20 km (Sebat), Siquem's valley in dawn mist (Tamuz), Beer-seba in the
  east wind's dust, Gabaón step 4 before and after, the hour panel.
- **Stories told with the weather** (2026-12-11, `tales.ts`, effect
  `{ type: "tale", scene }`, check:mapa knows its scenes; research in
  ~/trivia-research-cache/research/stories.md §3 and §7d). Like gabaon.ts,
  each frame a pure function of the step's second; each scene returns its
  people, its night and a weather that changes over the step (the story's
  weather, not the «Clima» choice), sets the sea's waves (water.ts) and holds
  the sky at its hour.
  - New journey **Elías y la sequía** (hacia 935 a.E.C., Acab's reign; places
    Monte Carmelo, natural, at el-Muhraqa, and Jezreel, a city):
    `carmel` (20 s) a dry hazy afternoon, Baal's prophets circling a plain
    heap of stones (no image), 140 people on the slope, Elías building
    Jehová's altar of 12 stones, the trench filling, a column of fire coming
    down and everything consumed (fire, sparks, steam); `cloud` (19 s) Elías
    on the summit facing the sea, his servant going to look seven times (a
    counter on screen), a small cloud rising from the sea (sprites growing
    and darkening as they come in), the sky going black, the wind from the
    sea and a downpour; `run` (16 s, scale 6) Acab's chariot and Elías in the
    rain along the north edge of the plain to Jezreel, Elías ahead.
  - New journey **Jonás** (hacia 844 a.E.C.; place Jope, a city): Jope, the
    `jonahStorm` (20 s) some 20 km out on the way west (the cargo thrown over,
    Jonás thrown in, the sea calm at once; the fish is not shown), Nínive.
  - **Jesús** gets two steps at Capernaúm: `calm` (hacia 31 E.C., 18 s) three
    boats crossing at nightfall, Jesús in the stern, the squall and the sudden
    calm at 11 s; `walkWater` (hacia 32 E.C., 21 s, the fourth watch) the boat
    rowing against the wind, Jesús coming over the water, Pedro walking out,
    sinking to the chest, caught, both back in the boat and the wind stopping.
    Boats and people ride at the lake's level (its ground reads 1 m below
    it); the waves are drawn but not felt, so the lake's storm is kept to
    10 m/s of wind (stronger waves hid the boat).
  - **Éxodo**: the Law step at Sinaí gets `sinai` (16 s, scale 2): the people
    led out to the foot of Ras Safsafa, a storm cell over the mountain
    (lightning, thunder, a thick cloud), smoke rising as from a kiln, the
    horn growing louder (Éxodo 19:16-19); no snow (the third month). A new
    step **El campamento se pone en marcha** (1512) with `march` (above).
  - Shots: new subjects `@elias @altar @baal @crowd @servant @raincloud
    @chariot @ship @jonas @boat @jesus @pedro @mountain @people @ark @column`.
    Fast subjects (Elías's run) take no lag or lead: at story speed a lead
    of 0.2 s is hundreds of metres.
  - Checked on the production build (?webgpu, headless): each scene seeked
    at two or three seconds; fixes made from what was seen (the Carmelo got
    a generated town until added to the places without towns; the boat sank
    under the lake's storm waves; the walk's close shot went under the
    water; the Sinaí peaks got snow from the storm preset).
  - Third check (2026-12-11): the small cloud was in its shot (sprites
    at the frame's middle, full opacity) but white against the low sun's
    glare over the sea; now grey, backlit, darkening to slate as it grows:
    seen at 9.5 s and growing at 11.5 s.
  - Left: the route lines of the journeys cross the close shots (all
    stories); the run's chariot is the Egyptian chariot model; people can't
    kneel or fall on their faces (no clips); the walk's Jesús and Pedro
    stand on the drawn water, which moves more than the level they keep.
- **Not done:** wadis running after rain; tree sway (webgpu/models.ts is
  the performance agent's), sails; dew only on the ground; snow on Meshy
  roofs only by the faces' normal; WebGL particles; the WebGPU water's
  reflection of the flash. Story ideas for later (the first five
  are done, above): the seventh plague's hail in Egypt (Éx 9:23-26), Samuel's thunder at the
  wheat harvest (1 Sa 12:17, 18), the east wind that dried Jonás's plant
  (Jon 4:8). The hail and the thunder are researched in
  `plans/research/stories/`.

  (Jon 4:8).

### Weather round of 2026-12-23
- **Wadis running after rain** (`wadis.ts`, `webgpu/wadis.ts`, laid on by
  `webgpu/ground.ts`). No data has the stream beds, so they come from the
  terrain's shape: rain run downhill over two grids of heights (16 km round,
  to know what comes in; 2.4 km near, drawn), hollows filled, and a bed
  wherever 0.12 km² or more drains through; the beds go into a 1024² picture.
  Brown water with ripples and foam, wider with the ground drained, damp
  banks; not in a town, a river or the sea. `weather.ts` has a new value,
  `run`: fills in ~10 s of rain, dries with a 70 s constant (small beds
  first), in a story at once. In fair weather nothing is made or read; the
  picture there is the same. Cost while it runs, by Jericó: 3.25 / 3.23 ms
  of GPU for the whole pass with and without; water this muddy shows little
  sky, and pools left behind have no white (else it read as a road); the picture is made in steps of
  the frame's work budget, again every ~480 m the view moves.
- **Trees sway, sails fill** (`webgpu/sway.ts`, called in the models' vertex
  stage, `webgpu/models.ts` placeCopy). The olive, palm, acacia, cedar,
  sycamore fig, tamarisk, terebinths, shrub, vine and papyrus lean the way the
  weather's wind blows, each in its own gusts, with the leaves shaking on top:
  a few cm in fair weather, about a sixth of the height, a third in the gusts, in «Tormenta».
  Still from ~70 heights away (400 m for an olive), under a pixel, so the
  cards match. The merchant ship's two sails hang nearly flat in a calm and
  belly out in a storm; the model is one mesh, so each sheet is known by
  where it is. The fishing boat's sail is modelled rolled on its yard:
  nothing to fill. Only those models' shaders changed. Cost: none to see (whole
  pass among the olives by Getsemaní in «Tormenta», three runs each by turns:
  4.8-5.7 ms before, 3.7-4.9 after).
- **Snow on roofs, near and far** (`webgpu/weather.ts` snowLies,
  `webgpu/materials.ts`, the cards in `webgpu/models.ts`). Three causes. The
  cards had no snow at all: a card's picture says nothing of what faces up,
  so a house's roof is worked out as a box's from the side and height the
  view was baked from (all above the top of its near walls whitens), and a
  tree's crown whitens. The masonry's snow was multiplied by the face's own
  colour (a tan "white": the temple's court, the markets, the walls, earth
  roofs). The Meshy roofs took snow only on their flattest faces; now by the
  lie of the face or its normal picture, from ~35° off the vertical. The
  stand-in blocks' tops too. Seen at Jerusalén in «Nieve» from 120 m, 1 km
  and 2.9 km. Whole pass at 120 m: 5.2-6.9 ms of GPU
  before, 5.4-6.7 after; other work on the GPU moved it by ±1 ms, so a cost
  under that would not show.
- **Dew on plants and roofs** (`webgpu/weather.ts` dewed, used by
  `webgpu/materials.ts` and `webgpu/cover.ts`). At dawn in the dry months a
  pale film on the roofs, the walls' tops, the trees' crowns, the grass's
  tips, the shrubs, flowers and stones, glossier toward the low sun, with
  single drops glinting within ~70 m. People and beasts take none; the far
  cards don't show it. Nothing is worked out without dew. Cost at 6:36 in
  Ab: whole pass 5.6-7.4 ms of GPU at Jerusalén before, 4.6-6.5 after, with
  other work on the GPU: none to see, under ±1 ms. In a still the single
  drops, a pixel each, read as nothing: grass, crops, shrubs and flowers
  have round beads since (`dewBeads`; water.md, "Water round 2 of
  2026-12-23").

### Weather round of 2026-12-22

- **Snow line.** Sinaí's is 450 m higher than the Levant's (it was 300 lower):
  snow on its peaks in winter only. A place whose line is lower than the
  Levant's keeps that in the cold months only, so in Nisán Asia Menor's low
  land is bare (its line is near 1,965 m).
- **Its edge** (`webgpu/weather.ts`): a wider band, broken up by turned and
  warped noise, and steep slopes shed it. The dotted roofs could not be
  seen again once the view had settled: probably the dither of houses
  changing detail.
- **Cost:** 0.60 ms before and after at 9 km over snow, but that is the
  profiler's own figure (what comes after the seabed's copy only).

### Snow's edge from afar, 2026-12-23

The ragged edge's drifts (260, 83 and 24 m) were drawn at any distance, so
from far off each pixel took one at random: specks over dark woods. Each size
now fades before it is about two pixels wide, and the belt widens by up to
90 m of height from afar (`weatherGround`). Close in nothing changes, so the
roofs' snow still meets the ground's.
