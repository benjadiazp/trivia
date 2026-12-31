# Sky, light, materials, shadows and reflections

Moved verbatim from `plans/estudio.md` on 2026-12-22 (sections in their
original order; "below" and "above" in them may point to another file:
see the index "Moved sections" in `plans/estudio.md`).

### The sky per hour (owner, 2026-12-09)

sky.ts, both paths (GLSL dome on WebGL, TSL in `webgpu/sky.ts`; the same
formula in JS gives the fog and the lights their colours):
- The daylight sky is Preetham's scattering model (as three's Sky.js) with
  an exposure and a filmic curve: deep blue overhead, pale haze at the
  horizon, gold and red round a low sun, the sun's disc. At night a dark
  blue sky, stars drawn in code (round points, bright and faint) turning
  about the pole with the hour, and the Milky Way. The moon has its own
  path (`moonAt`: a waxing gibbous moon, 10 days old), its phase lit from
  the sun, pale by day when it is up.
- The sun and the moon are two DirectionalLights, each with its colour
  (sunlight reddened through the air when low) and strength by the hour.
- The sky is drawn into a cube map (256 a face, half float, mipmapped) from
  the camera, with the clouds lent to it (WebGL; on WebGPU once the clouds
  are ported), when the light changes and every 2 s while the clouds move.
  `skyEnvironment()` / `skyUniforms.skyEnv` give it to the water (the water
  agent's reflections) and the ground's rivers sample it (Fresnel, the
  waves' normals, the sun's glint), on both paths. The models' environment
  is its blur (PMREM), made again only every half hour of the sun.
- Stories: `setCelestialOverride({ hour, moonDir, moonDay })` holds the sun
  at an hour's place while the clock goes on, puts the moon anywhere, and
  shows it clearly by day (Josué 10:12-14); `setStoryNight` as before.
  `window.mapa.setCelestialOverride` with `?depurar`.
- The dome itself stays drawn every frame (sharp stars and sun at any
  size); the cube map is only what is reflected.
- Clouds in the dome (row 49, 2026-12-10), so the sky and every reflection
  are no longer bare blue from street level and walk mode, where the flat
  cloud layers clear away:
  - Cumulus on a layer at the heaped clouds' base (`cloudY` in scene.ts,
    some 1-2 km over the ground at street level), cirrus 4.5 km above it;
    each pixel finds where its view ray meets the layer, so the clouds
    shrink toward the horizon and pale into its haze.
  - Where: the map's cloud field (life.ts `cloudDensity`), the one the
    heaped clouds and the ground's drifting shadows read, so the dome's
    masses are where the heaped clouds are seen from above (the shadows
    are drawn some 7 km off, as from a sun not overhead: `+ (0.6, 0.4)`
    in the ground shaders). Worked out at the dome's 2,000 vertices (it
    changes over kilometres); each pixel only reads the puffs: a tiling
    texture made in code (`puffTexture`: cellular noise in three sizes),
    read at two scales (puffs from about 1.2 km down to some 70 m).
  - How much: `cloudClimate(lat, lon, season)` (more over the coast and
    Lebanon and from autumn to spring, few over the deserts and Egypt),
    eased as the camera travels; a story's cover (`setStoryWeather`) turns
    it to a grey textured deck. The season comes from
    `fieldUniforms.fieldSeason` (Nisán by default; nothing changes it yet).
  - Light: lit side from the sunlight colour (reddened low, so gold and
    pink at dawn and dusk), grey bases where thick, a silver lining near
    the sun; at night faint and moonlit, hiding the stars and the moon.
  - Hand-over: scene.ts calls `sky.setClouds` each frame. The dome's
    cumulus show as `1 - clearSky` (the term that clears the heaped clouds
    near the ground) and fade as the camera climbs to the layer; the
    cirrus as `1 - midSky` and below their height. From high up only the
    flat layers show, so nothing is doubled. Off with the map's life.
  - The cube map follows them every 2 s while they show (also at street
    level now), and at once when they come or go. The wind (`blowClouds`) is slower near the ground: from
    0.06 world units a second (600 m/s, fine from 50 km up) to some 20 m/s
    at street level, which the ground's shadows follow too.
  - Cost (M5, with another map tab open, so noisy): WebGL timer query on
    the dome alone at 1470x689, cleared each draw: 0.21-0.33 ms without
    clouds, 0.37-0.59 ms with them, so about +0.2 ms a million pixels
    (the old dome itself costs about as much again); WebGPU whole frame
    at 1x, clouds on and off in the same session: 1.9-2.0 against 1.8 ms
    (Galilea), 2.7-3.4 against 2.6-2.7 ms (Capernaúm). At the full
    2572x1205 with the whole screen sky that is some 0.5-0.6 ms, over the
    0.5 ms budget. (Since row 50 the dome is drawn last with the depth test; see "Weather".) The dome was drawn first with no depth test, so it
    shades every pixel, under the land too: drawing it last with the depth
    test (or only where nothing was drawn) would save the clouds' and the
    old sky's cost under the land; next if needed. Both shaders skip the
    clouds in a branch on uniforms when none show (night under the layer
    stays on; high views, life off). `?nubes=0` builds the dome without
    them; with `?depurar`, `mapa.setDomeClouds(false)` turns them off.
  - Reflections: the WebGPU water reads the cube map: at Galilea the lake
    turns whiter and patchier with the clouds (`setDomeClouds` on and off),
    the shapes broken by the waves and the roughness blur. The WebGL water
    (water.ts) reflects one flat sky colour, so on the default path the
    lakes and the sea don't show them; the ground's rivers sample the cube
    map on both paths (not checked by eye).
  - Limits: the ground's shadows don't follow the region and season bias;
    Gabaón's storm is its own meshes, not the dome's cover.

Left: water (owned by the water agent), cards and stand-ins in the compute
pass with the shared nearest-first caps per level, particles and debris on
the GPU, grass by compute; towns, streets, fields and walls after the walls
work.

Next if the port goes on: the ground's missing parts, cards and stand-ins in
the same compute pass, then the other layers file by file (each gets its
node material in webgpu/materials.ts and leaves the spike's hidden list).

### PBR textures (owner, 2026-12-09)

"Can the textures be PBR? including buildings and terrain?" The ground is
another agent's (TSL, WebGPU). Done here:

- **Masonry** (everything built in code: houses not modelled, monuments,
  walls, debris, ruins, wells): `masonryTextures.ts` draws eight tiling PBR
  sets from height fields in code: fieldstone, ashlar (with drafted margins),
  lime plaster (cracks, rain streaks, bare patches), mud brick, fired brick,
  packed earth with straw, basalt (with gas pits), wood. Two RGBA atlases
  (4×2 tiles of 512, 2 m a tile): albedo, roughness, occlusion / normal xy,
  height. Drawn in a worker at load (0.5–0.7 s of work in Node on this
  machine, off the main thread; the main thread draws them if the worker
  fails, e.g. offline before the chunk was cached); until then a neutral
  1×1 stands in; house cards are baked after.
- One material per face, from the vertex colour as written (sRGB; the old
  rules read linear colour and so took most hill stone for brick): dark
  brown wood, light plaster, saturated brick (red fired, tan mud), dark grey
  basalt, else fieldstone; tops earth; `dressed` materials (the monuments)
  read stone and light tones as ashlar, only the whitest as plaster. One
  tile read per face (3 texture reads, fewer than the 5 before).
- Relief: WebGL builds the tangent frame of the face's projection in the
  vertex shader (instance and model matrices exact); the TSL twin takes it
  from screen derivatives (the compute pass places the copies). The relief
  fades between 1.5 and 8 texels a pixel, so houses don't shimmer from afar;
  roughness from the map; occlusion on the indirect light only.
- **Meshy models, free route** (`scripts/models/blender-pbr.py`, step `pbr`
  of batch.py, ~10 s a model on the CPU): lod1 gets lod0's shape baked as a
  tangent-space normal map (short rays; strays beyond ~55° and island edges
  fall back to flat), every level fine relief from the albedo (high-passed
  luminance, low strength), occlusion baked from lod0 (Cycles AO), roughness
  from the albedo. lod2 has no maps, only lod1's mean roughness. The
  importer adds them as WebP (normals at 1024/512, ORM at half), and
  per-vertex tangents to lod1 so the browser's frame matches the bake's
  (without them every triangle's edge showed); the WebGPU placement turns
  the tangents with each copy. Animated people keep their bones (the levels
  are not exported again).
- Sizes: models 60.2 → 80.7 MB for all 131 (lod0 39.5 → 51.9, lod1 15.1 → 23.2, lod2 5.2 unchanged), which is also what "save the study tools" downloads more.
- **Meshy PBR test** (`texture_model`, meshy-7, `enable_pbr`, 2k; 70
  credits): the seven great buildings (Antonia, the palaces of David,
  Herodes and Salomón, the Porch of the Throne, the House of the Forest of
  Lebanon, Zorobabel's temple). Their tasks were not `texturable`, so the raw
  GLBs were uploaded and retextured with their original pictures. Imported
  as `<id>-pbr` to compare in the workbench, then left out of the app (files
  in the work folder, `pipeline/pbr-test.json`; `batch.py ... import` brings
  them back). Close up they are clearly sharper than the free route: crisp
  courses and joints from a real normal map and their own 2k
  metal-roughness; from the map's usual distance the difference is small.
  They are also whiter and greyer than the originals (the colour changes,
  not only the relief) and some came back turned (palacio-salomon-pbr faces
  the other way): each would need checking and a yaw. Recommendation:
  keep the free route for all (done); Meshy PBR only for the dozen great
  buildings seen up close in stories, after the owner looks at the pairs
  (~10 credits each, ~130 for all heroes); not for people or houses
  (~1,200 credits for 120 models, little to see at their distance).
- Measured: production builds, genealogia before vs this branch, same scripted
  views (Jerusalén in 30 E.C.: a city wall 25 m away filling the screen, and
  the city from 1 km), 1470×748, M-series Mac at load ~2-3 (quiet), median
  GPU of 15 s each, twice: WebGL street 7.6 / 7.6 → 7.6 / 7.2 ms, 1 km
  8.2 / 8.6 → 8.1 / 8.1 ms; WebGPU street 3.2 / 3.3 → 3.1 / 3.2 ms, 1 km
  2.8 / 3.0 → 3.3 / 3.2 ms. Within the noise (±0.3 ms), well under the
  +1 ms budget; masonry reads 3 textures a face instead of 5.
- **Great buildings switched to Meshy PBR** (owner approved the
  recommendation, 2026-12-09). The 13 hero models: temple-herodes,
  tabernacle, ark-noah, ziggurat, merchant-ship and temple-salomon already
  had Meshy's PBR (meshy-7 normal and metal-roughness pictures) from their
  making, which the first free-route import had covered with its own maps:
  the importer now keeps a model's own normal map (no credits). The seven
  tested (antonia, palacio-david, palacio-herodes, palacio-salomon,
  portico-trono, casa-bosque-libano, templo-zorobabel) replace the first
  versions under the same ids. blender-lods.py `matchTo` tries the four
  quarter turns against the old lod0 (all seven came back facing the same
  way: mean surface distance 0–1.7 m, the "turned" Salomón palace was a
  misreading of the side-by-side), `matchTone` scales the colour per channel
  to the old picture's mean (gains 0.6–1.19: the retextures were greyer, or
  in Salomón's case darker). The first versions are kept in the work folder
  (`models-orig/<id>`); `pipeline/pbr-test.json` has `"replaces"`. Seen in
  the workbench and in place in Jerusalén in 30 E.C. and 1000 a.E.C., no
  errors. 70 credits in all (517 → 447).

### Relief, measured (2026-12-16)

The owner: "most textures are still flat… Are normal and height maps being
used?" They were, but weakly. Five steps were tried, each switched off and
on from one camera and kept only if it showed:

- **How to measure**: `?medir&sombras=2&suavizado=no` (temporal AA blends a
  frame drawn after a switch with the old ones), life and people frozen,
  the year set, the window size checked on every shot (Chrome's viewport
  flips between two sizes here). Same settings twice give 0.0 % changed
  pixels; `scene.debug().reliefOff(bits)` turns parts off (1 masonry, 2
  ruts and the ways' bumps), `reliefGain(10)` proves a part is wired.
- **Kept: light** (15dcfb6): the sun ×1.45, the sky ×0.7 by day
  (`LIGHT_BALANCE`, sky.ts). Faces turned from the sun are what show relief.
- **Kept: masonry relief at any distance** (webgpu/materials.ts): the
  picture's brightness as a height (~4 cm), bumped through its screen
  derivatives (surface gradient), so the courses stay after the fine normals
  fade; joints darker (occlusion ^1.8), which is what shows on a face in
  shade. Jerusalén 1000 a.E.C., a street 40 m up: 4.4 % of pixels, detail
  6.30 → 6.77; at eye level 5.6 %, almost all on the walls.
- **Kept: ruts as dips** (webgpu/ground.ts): the across profile's slope by a
  wide difference times the rut's exact derivative; one wall of each rut
  catches the light. Earth roads' and streets' bumps doubled. Outside a
  gate, 3 m up: 1.1 % of pixels, all along the ruts.
- **Dropped: models' normal maps ×1.8** for buildings: 0.0 % at 40 m (their
  maps are gentle, ~6° on average; ×3 changed 0.8 % even close up).
- **Dropped: ground parallax** (two more reads a pixel, 10–20 m): 0.1 %.
  Stronger soil bumps (0.6 → 0.95): 0.0 %. Fading the soil pictures by the
  pixel's short side: 0.0 % (they fade from 0.8 to 4 m a pixel, far off).
  Those near-zero results had one cause, found after the owner's next
  screenshot (1943 a.E.C., a street at eye level, "the ground still looks
  flat"):
- **The ground pictures were read blurred.** Their texture reads took
  `fwidth` as both screen derivatives, so the sampler took a slanting
  view's long side for every side: a few metres off at eye level it read a
  blurred level, and anisotropic filtering never came in. Now `dFdx` and
  `dFdy` each (the paving too). And the pictures' stones were flat: a disc
  of one height, so only their 1-pixel rims had a slope (the faint rings),
  with a painted shadow that dug a moat in the height. Now domes (height in
  green, steep at the foot), the soil round each foot darker from every
  side, gentle swells in the soil, a few cobbles; normals from the height
  ×14 (the paving keeps 6), and the close-up ground's bump ×2.5 (0.6 →
  1.5: the two sizes are averaged, and below that the stones read as pale
  discs). Earth streets take the soil's pebbles in their colour. Same walk
  view, live against this: 16 % of pixels, almost all the ground.
  `scene.debug().soilTune(bump, hollows, contrast)` tunes it live (1 = as
  drawn). The white sparkles on some red soil were already on the live
  site (not from these pictures: they stay with the pictures off).

### Bakes, shadows and AO (owner, 2026-12-10)

The owner: "what happened to the shadows and ambient occlusion? everything
looks flat ... Substance Painter ... bake maps into the models; can we make
something like that as a pipeline ... all models could be processed like
that."

- **Bake pipeline** (scripts/models/blender-pbr.py, `batch.py - bake`, see
  the map-models skill): AO, cavity, thickness, curvature and ground contact
  baked in Blender from the full Meshy mesh, composited partly into the
  colour (so it shows in sunlight too) and partly into the ORM occlusion.
  People keep their skin and clips (the levels are not re-exported, only
  their textures). The house-jud-m1 prototype darkens 30% on average (eaves,
  doorways, the foot of the walls); a walking man 12%. Sizes don't change:
  the colour is the same picture multiplied (house 0.7 MB before and after).
  All 131 models baked (about a minute each on a quiet machine; hours under
  the load of other agents) and imported: public/models 97.6 → 98.2 MB.
  Average colour factor: people ~0.85, houses ~0.7.
- **Occlusion per vertex for what is built in code** (vertexAO.ts): every
  Builder records its solid blocks; each vertex probes a dozen directions at
  35 cm and 90 cm against them (a wall leaves out its own floor: the grime
  darkens the foot); the attribute `aAO` goes 55% into the colour and the
  rest onto the sky's light, in masonry.ts (WebGL) and its TSL twin
  (webgpu/materials.ts), which read 0 where a geometry has none. Covers
  buildings.ts and monuments.ts (court corners, colonnades, eaves). Walls
  (cityWalls.ts) not yet: their geometry is a different builder. Vertex AO
  is coarse: a face with vertices only at its corners darkens as a gradient
  across the face.
- **WebGL contact shadows** (contactShadows.ts): a soft dark card under each
  person, animal and small thing within 250 m, stock MeshBasicMaterial, one
  instanced mesh. No shadow maps on WebGL.
- **WebGPU cascaded shadows** (webgpu/shadows.ts): CSMShadowNode from the
  key light (the sun, or the moon at night, sky.ts `keyLight`; dimmer at
  night and in a story's overcast), three cascades sized by the camera's
  height in quarter-octave steps (50 m to 600 m at street level, a few km
  higher up), off above 6 km, far cascades redrawn every other frame, the
  terrain casting through twins on layer 1 (its own material samples the
  shadow map), the models' compute cull widened toward the light so
  off-screen casters still cast. Trees, vines, the battle's fallen soldiers
  and everyone else are models, so they cast and receive; the crops' stalks
  (grass.ts crop layer), stones and shrubs cast and receive, grass and
  flowers receive, the terraces' walls (farmland.ts) cast and receive.
  `?sombras=0|1|2`.
  - **Why they never showed (fixed 2026-12-10)**: the ground's material
    samples 14 textures; the three cascades' depth maps made 17, past
    WebGPU's default `maxSampledTexturesPerShaderStage` of 16, so its render
    pipeline failed to build (a GPUValidationError in the console, easy to
    miss among TSL warnings) and the ground with the lookup was never drawn.
    The maps themselves were fine (read back: every texel written). Now
    `webgpu/index.ts` asks the device for the adapter's limit (up to 32;
    Apple GPUs offer 48) and `createShadows` gives up below 17. Not
    explained by this: the earlier report that a plain (non-cascaded)
    shadow also read lit (14 + 1 fits in 16); that test was not repeated.
    The "stock box" test failed for another reason: scene.ts hides every
    scene child that is not in `spikeShown` and lacks `userData.webgpu`.
  - **Ground acne**: the ground has no normals, so three's normal offset
    did nothing and it shaded itself in fine stripes. Its
    `receivedShadowPositionNode` moves the point looked up along its own
    face (from the derivatives) by about a cascade texel (0.25% of the
    distance to the camera, at least 10 cm; more lifts it over low houses'
    shadows at 1 km).
  - **Shadow-pass cull** (webgpu/models.ts `castCopy`, the materials'
    `castShadowPositionNode`): each draw's list is the view's, so every
    cascade placed every copy in the view. A copy is now placed only if its
    centre falls in the cascade's box (give or take its size) and it is at
    least 3 texels across there; the rest collapse to a point. At street
    level the whole frame went from about 12 ms to about 7 ms with it
    (busy machine); the models still cost about 2 ms in the passes.
  - Cascades now 1.5×, 4× and 10× the camera's distance (at least 50, 200,
    500 m); the far two are redrawn by turns, one each frame, also while
    moving (their lookup keeps the matrix they were drawn with: three's
    `lightShadowMatrix` returns `shadow.matrix`, set only when drawn).
- **GTAO** (webgpu/ao.ts, same switch; since row 46 part of webgpu/post.ts's pipeline): three's GTAONode in a
  RenderPipeline over `pass(scene, camera)`, normals from depth, half
  resolution, 8 samples (12 at `sombras=2`), a 4-tap blur, multiplied into
  the colour. Fully on within 150 m of the target, gone by 500 m; reach
  2.5 m at a street, up to 12 m. When off, scene.ts draws straight to the
  screen as before. `scene.debug().ao.enabled` and `.shadowMaps.enabled`
  turn either off without a reload (?depurar).
- **Cost** (M-series, `?webgpu&nitidez=1`, 1470×745, 16:30, scripted
  poses, camera moving every frame; the machine was busy, load 4-7, other
  agents' map tabs on the same GPU, so ±1-2 ms; Apple timestamps per pass
  may also count overlapping passes twice). Jerusalén 30 E.C., street (9 m
  from the target): `sombras=0` 3.7 ms, `sombras=1` 8-11 ms, of which
  shadow passes about 3.4 ms, AO about 2.5-3.5 ms. 1 km: `sombras=0`
  3-4.3 ms, `sombras=1` 5.4-6 ms (shadows about 2.2 ms, AO off). **Over
  the 3 ms budget at street level, so still off by default.** Next: find
  why the passes cost 2 ms with no casters at all (perhaps the timestamps;
  measure with frame times on a quiet machine), and the AO's own cost
  against the pass indirection (offscreen MSAA target, resolve, composite:
  draw the pass alone).
- **Cost, again (package 5, 2026-12-11)**, by frame time (ablation in
  "Post-processing"): `sombras=1` (shadows and the AO) +3.5 ms at sunset and
  +4.9 ms at night orbiting, Jerusalén 1 km, at 2×; still over the 3 ms
  budget, still off. **Why the passes cost with no casters**: it is not the
  GPU drawing shadows but the work around it. The probe (street, 2×) counts
  ~135 shadow draws a frame (67 in the near cascade, ~34 in each far one):
  every model kind's indirect draw, the terrain's casting twins and the
  code-built pieces are submitted to every cascade whether anything of them
  falls inside (the compute cull collapses them to points, but the draw, its
  bindings and the pass still happen), ~0.8 ms of CPU; and every lit
  material samples three maps with a five-tap filter. **Cached far
  cascades** (webgpu/shadows.ts): a far map is drawn again only when the
  view, the light or the cascades' ends changed since it was last drawn, or
  after 8 frames (walkers and smoke move in it); before, every frame drew
  them by turns, also while TRAA settled or a story held a shot with nothing
  moving. The near cascade is still drawn every frame (the people).
  `scene.debug().shadows.skipped` counts the draws saved (the bench row
  records it: ~460-590 far-map draws saved in a 13 s street run while
  orbiting, so it hits between moves, not only when still). Next, if shadows
  are to fit: skip the casters' draws per cascade on the CPU from the
  models' per-cell index (package 1's), and the far cascades at 512.
- Not yet seen in the browser: people, trees, crops and terraces casting
  (only houses, the Temple and the terrain were looked at); Gabaón's held
  sun was checked through `setCelestialOverride` (the shadows follow it),
  not through the story.
- The towns, monuments, walls and streets now draw on WebGPU and cast and
  receive (2026-12-10, "WebGPU the default" above).

### Light of the land and reflections (2026-12-11, row 48)

WebGPU only; Gráficos «Luz y reflejos»: «Luz del cielo» (`?cielo=0|1`),
«Luz rebotada» (`?sondas=0|1`), «Reflejos» (`?reflejos=0|1`). The owner
asked to "bake global illumination ... variants per era and time of the
day ... reflection probes, specially for the water". What was built, and
why each part is computed where it is:

- **No classic lightmaps for the land and the towns.** Copies are
  instanced and placed at run time (rotated, on any slope), towns are built
  in the browser per year, the sun moves with the hour: a baked lightmap
  would be right for one sun on one placement. What can be baked once is
  what doesn't depend on the sun: how much sky a point sees. What depends on
  the sun is recomputed, and cheaply enough that stored variants per hour or
  era would cost more (memory, download) than redoing them.
- **Sky visibility** (webgpu/gi.ts, webgpu/giWorker.ts). Not per height
  tile but two windows round the point looked at, sampled from the ground as
  drawn (every level, pads and relief included, so the levels' hand-offs
  can't show a step, and the models standing there read the same field):
  near 256² at 25 m (6.4 km), far 256² at 200 m (51 km), on a grid snapped
  to 32 samples so a re-centred window agrees with the last where they
  overlap. A worker (from a Blob: the bundler's own workers ran the masonry
  worker's code, towns.ts says why) marches 16 directions from each sample
  to its horizon: near samples over the near heights, then on over the far
  ones to 15 km, the far ones to 20 km. Out: the cos²-weighted share of the
  sky (the horizon below the horizontal counts as open: the hemisphere
  light already darkens a slope by its normal) and the bent normal; RGBA8,
  one array texture for both windows. Lakes and the sea are their surfaces,
  not their beds. Costs: ~0.3 s (near) and ~0.2 s (far) of the worker per
  window, the heights' sampling 4-20 ms of the main thread per window in
  frameWork steps of 8 rows; a window is redone when the point looked at
  moves 1.6 km (near) or 12.8 km (far), when the relief changes, and when
  finer tiles arrive (24 samples checked every 3 s).
  - Applied: the ground's three ambient terms (the relit photo, the close-up
    materials, the fields: one factor, sampled once), and the sky colour
    the ground's ambient takes is looked up along the bent normal; the lit
    materials (models and great buildings through `standardNodeMaterial`,
    masonry, walls, streets) through `withGi`: their `aoNode` (their own
    aoMap or vertex AO) times the visibility, so only indirect light is
    darkened (hemisphere and environment), never the sun.
- **Irradiance probes** (same worker): every 4th sample (100 m near, 800 m
  far; 64² each), the light from every direction (16 azimuths × 12
  elevations): the sky above the horizon (the sky's own colours from
  sky.ts `skyColor`, flattened at night and under cover) and below it the
  land the march hit, lit by the key light unless that land's own horizon
  toward the sun hides it, plus the sky it sees. Two bands of spherical
  harmonics per colour (4 coefficients: the first-order "SH2"; nine would
  need 7 layers and 7 reads per pixel for detail irradiance doesn't show),
  stored as E(n) = A + B·n, half floats, 4 layers per window, one array
  texture (8 layers). **Calibrated to the hemisphere light**: the sky's
  radiance is scaled so open flat ground gets exactly the hemisphere's sky
  colour × intensity, and the land's light is the hemisphere's ground
  colour scaled by how much more or less light falls on that slope than on
  open flat ground. So on open flat ground nothing changes at any hour (the
  grade and the exposure were tuned to it), and the shape of the land moves
  the light round: less in a gorge, warm light off a slope facing a low sun,
  none off a slope in shadow. Checked in Node: flat ground gives the
  hemisphere's values to three decimals.
  - In the materials the probes take the hemisphere's place: `withGi` adds,
    through the material's light-map hook (an IrradianceNode), the probes'
    light less the hemisphere's (the hemisphere stays in the scene for every
    other material), divided by the visibility the AO will multiply in (the
    probes carry their own); finer than the probes where the 25 m field is
    (×V/Vprobe). The lightning flash scales them. Past both windows: the
    hemisphere. Two bands ring a little on a valley floor (the light from
    below came out near 0): held at 70 % of the hemisphere's ground light.
  - Recomputed when the hour moves 3 minutes, the night, cover, haze or key
    light change, or a window is new, at most every 0.3 s: ~50 ms of the
    worker, an upload of 2 × 64 KB.
  - **Recompute, not stored bakes**: a stored set would be the probes × hours
    × weather × places, megabytes to download for what the worker redoes in
    50 ms. Eras don't change the land (the towns are not in the heights:
    at 25 m a street isn't resolved; the buildings' own AO and GTAO do that
    scale).
  - Grass, crops, stones, shrubs and flowers (webgpu/cover.ts,
    `withSkyVisibility`): the sky visibility only, as their indirect
    light's occlusion, read once per vertex (two reads, not the probes'
    ten). The impostor cards (unlit, models.ts `pageMaterial`,
    `giCardFactor`): the ground's ambient factor at the copy's foot on the
    sky's share of their baked light (0.45: the hemisphere at 1.4 against
    the sun at 1.6 by day); the stand-in blocks through `withGi`. Checked at
    the hand-off in a valley (Siquem, 1000 a.E.C., 10:00, the town from
    1.5 km with live houses, then every copy a card): cards against live
    houses 0.891 with the light of the land, 0.893 without, so the card
    keeps its step from before (the house cards' `cardShade`) and adds none.
    (The town lies on the valley's open floor: the light of the land made it
    only ~1 % darker there.)
- **Great buildings' lightmaps (Blender)**: not baked, on purpose. Their
  Meshy models already carry the Cycles bake of the pipeline (AO, cavity,
  ground contact, into the colour and the ORM occlusion); an indirect bake
  under a uniform sky is that AO again; one under a sun would be wrong at
  every other hour and rotation, and per-hour variants would multiply their
  textures (1-2 MB each per variant). The probes give them the hour's bounce
  from the land round them and the sky they see. What a bake would still add
  is light bounced inside their own courts (a bright pavement into a
  colonnade): worth trying as an "indirect only, sky + bounce" Cycles bake
  into the ORM occlusion of the temple and the palaces if the courts look
  too dark. Not checked yet: no shot of a court (Jerusalén 1000 a.E.C.'s
  patios) with the visibility on top of the baked AO.
- **Reflections** (webgpu/reflections.ts, webgpu/water.ts): a planar mirror
  of the water the camera looks at (the sea, the Mar de Galilea or the Mar
  Salado, from scene.ts's `surfaceAt`; the camera within 600 m above it and
  looking at most 35° down): the ground and
  the code-built masonry (houses, walls, great buildings in code; their
  materials say `userData.reflect`, and the lights join the layer) drawn
  from the mirrored camera into a half-float target at half the CSS size,
  before the frame; the ground cut away below the water's plane in its own
  mask (`clipY`). Cleared transparent: the water mixes it over its sky cube
  only where something was drawn, bent by the waves, less where the water is
  rough; the sky, clouds and all, stays the cube map's (row 49). Drawn every
  frame while the camera moves, every 4th when still, never with no water
  under the view. ~0.6-0.8 ms of CPU and ~35 more draws while it runs (the
  probe's counter, Galilea). **Where it shows**: from a boat's height or a
  shore (walking, the stories' low shots) the hills across the Mar de
  Galilea stand mirrored in it (shots below); from 2 km up at the controls'
  steepest (72°) the on/off difference was nil (mean 1.9 of 255, waves), so
  the pass is skipped there. At the task's sunset pose the lake lay under
  the weather's valley mist in both shots.
  - Not three's ReflectorNode: it draws the whole scene again (people,
    trees, grass), and (read in its source, not tried) its oblique near
    plane looks written for a standard depth buffer, not this renderer's
    reversed one.
  - **The compute-placed models** (2026-12-11, webgpu/models.ts `cullFor`):
    the houses (Meshy and code), the great buildings, walls, gates, tents,
    boats and ships (`reflects`: not people, animals or trees), their
    cards and stand-ins. Their draws say `userData.reflect` themselves
    (materials are shared with people). Their lists are the view's, so
    before the mirror is drawn the cull runs for the mirrored camera (no
    occlusion test: the depth pyramid is the main view's), and after it
    again for the view (the pyramid this frame built is still there): two
    more small dispatches per mirror frame, kept in order with the renders
    by the GPU's queue. Checked: the main view's model triangles the same
    with the mirror on and off at the Galilea and Babilonia poses (4.4k and
    377k), no missing houses.
  - **Shadow maps held off in the mirror's render**: three draws a shadow
    map in the first render of a frame that reads it (ShadowNode), which
    was the mirror's, with the models culled for the mirrored view. Their
    `needsUpdate`/`autoUpdate` are held false for the mirror and put back.
  - **Babilonia's river** (babylon.ts `waterMaterial`, `surfaceAt`;
    reflections.ts `mirrorWaterMaterial`): on WebGPU with the mirror compiled
    in, its water is a Lambert node material (the water's colour lit as
    before) with the sky cube or the mirror by a flat surface's Fresnel,
    the mirror only within a few metres of the plane it was drawn for (the
    ribbon follows the plain's fall). Its plane: the ground under the
    river's course nearest the view plus the water's height, within 400 m
    of the course while it is drawn. Its quay walls and towers stand
    mirrored in it (shots below); its earth banks (stock material) are not
    in the mirror.
  - **Its pipelines warmed** (scene.ts `warm(…, mirror)`, post.warm's
    `into`; reflections.ts `warmInto`): the mirror's target has its own
    format and no outputs, so every material it draws needs pipelines of its
    own, which the first frames over a lake made. Now compiled ahead: once
    in idle time after the first warm, and with each batch of new model and
    town draws that the mirror draws, both unheld (frames go on). Held, the
    idle one froze the map for post.warm's 3 s cap after loading (seen in
    the ablation's logs: "still compiling after 3000 ms", target Scene, the
    mirror's ground pipelines); unheld it walks the ground pieces too, and
    no page errors or broken roads showed (the road mask warmNewDraws warns
    of). Hitch `lago` (Jerusalén → Capernaúm,
    then 1.2 km out over the water once the flight ends; the mirror checked
    running there: 59 drawn), two runs: longest frame 67 and 50 ms, none
    over 100 ms; 4 mirror pipelines still made in a frame (Galilea's ground
    pieces and terrain batches, not loaded when the idle warm ran), none of
    them over 70 ms. Before (the merged build, mirror unwarmed, but its
    `lago` pose was then off the water, so the mirror never ran): 267 and
    33 ms; the ~270 ms frame comes at the flight's start (~1.1 s) in both
    builds and has nothing of the mirror in it. Final build against main
    a2bdd30, `lago` interleaved (load 2-4): main 50 and 67 ms longest, 0-2
    frames over 50 ms; this build 83, 100, 67, 67, 83, 83 and once 1617 ms
    (one run in eight), 1-4 frames over 50 ms. The long frames are put on
    the terrain paint worker's answer (its `onmessage`, chunk line 437,
    col 544, and what its promises run) and the frame loop. First minute
    (`--first-minute`): no frame over 100 ms, nothing frozen, with and
    without `reflejos=0`.
  - **The lake flight's long frames, found and fixed** (2026-12-11,
    6884ae6, 97017d7; `hitch.mjs --profile` now profiles each long frame,
    `--long-ms`). Interleaved, unprofiled, three rounds at load 2-6
    (longest ms): main 50, 100, 83; this build 100, 117, 117; with
    `reflejos=0` 50, 83, 83; with `cielo=0&sondas=0` 100, 133, 100. Four
    causes, all row 48's or made worse by it:
    1. The 0.5-1.6 s frames (one flight in eight; reproduced at 1250 ms
       with 37 ms of script in it): the mirror's first frames over the lake
       made the ground's and the terrain batches' pipelines for its own
       target inside the frame, and the GPU process held the page while it
       compiled them. Now the mirror's render makes its pipelines
       asynchronously (reflections.ts `renderAsync`: three skips a draw
       until its pipeline is ready), so a piece of the reflection may come
       a few frames late instead.
    2. 50-120 ms frames in the paint worker's reply: each fine tile's
       pixels were put into a canvas and read back (`getImageData`, a GPU
       readback, slower with the mirror loading the GPU). They now go from
       the worker's reply into the data texture's rows directly (alpha is
       255 everywhere, so the bytes are the same).
    3. The light of the land made a new array texture for every worker
       answer, so three rebuilt the bind group of every draw reading it;
       now both textures are written in place, only their changed layers.
    4. A ~300 ms frame at the flight's start (one in eight; almost no
       script): the wide and detailed maps' batches, drawing nothing under
       the finer tiles at a town, got their pipelines in the frame the
       camera rose over them; the ground's shader is larger with row 48.
       They are warmed in idle time now (`warmLater`, unheld; no road
       mask or page errors in the sweep below).
    After (load 3-4, before 4.): 33, 50, 300 (cause 4), 50, 83, 100, 133,
    117 ms; after 4. (load 6-9, the machine busy): 133, 83, 100, 100, 117,
    117, 133, 167 ms, none at the flight's start; what is left is script in
    the frame loop when the camera lands over the lake (towns regrounding,
    the farmland's mask, the models' cull), on main too at this load.
  - Not a post-chain SSR: the pass has no normals or reflectivity (adding
    an attachment rebuilds every material, "one layout per visit"), and the
    water is transparent, not in the depth it would march. The mirror is the
    better answer for flat water anyway.
  - Not cube-map probes near towns for glossy materials: a capture would
    draw the town's models again six times (culled on the GPU for the main
    camera), and the only glossy things are wet stone (which mirrors the sky
    in puddles already) and the bronze sea. The models' environment stays
    the sky's PMREM.
  - Rivers painted in the ground keep the sky cube.
- **Costs** (2026-12-11, final code 22e1212; bench:mapa `--ablate`, Mac,
  `--nitidez 2 --uncapped --no-profiler --runs 2 --warm 15 --secs 8
  --wait-quiet --quiet 7`: the machine's floor was load ~5 all day, so 7 was
  taken as quiet, and runs went on at 2-7; about one run in eight fell back
  to WebGL and was dropped; medians of what was left, often one run).
  `cielo=0&sondas=0` compiles the light of the land out (GI_BUILT false),
  `reflejos=0` the mirror; a single switch off at run time compiles nothing
  out, so it saves no GPU time. Mean frame ms, default and the change with
  each off:

  | Scenario | default | cielo=0&sondas=0 | reflejos=0 | all three off |
  |---|---|---|---|---|
  | galilea (mirror running) | 25.3 | −0.4 | +1.5 | −2.9 |
  | wadi-qelt | 34.0 | −1.2 | +5.0 | −1.6 |
  | hora (time flowing) | 24.9 | +1.7 | +6.3 | +23.2 (noisy) |
  | jerusalen-calle | 30.1 | −7.4 | WebGL | +7.9 (noisy) |

  Read: the spread between runs of one variant was ±5 ms and more (the
  "all off" being 23 ms slower at `hora` is the machine, not the switch),
  so this run cannot price the three to the 2 ms budget. The one clean
  reading, Galilea with the mirror running, puts all three together at
  ~3 ms at 2× (−2.9) with the light of the land about nothing (−0.4); it
  is one run. Not decided from it: nothing turned off by default. To redo
  when the machine is quiet (load under 4.5): the same command with
  `--runs 3`.
- **GPU cost at the street, 2×** (`--probe calle --params nitidez=2`,
  load 3-4, interleaved; the profiler's GPU timestamps, an upper bound on
  Apple GPUs, ±3 ms run to run): all on 30.1, 33.4, 31.4 (mean 31.6 ms);
  probes compiled out (`sondas=0`) 33.0, 30.1 (31.5); probes and mirror out
  29.2 (30.7, 27.7); all three out 33.4, 28.0, 28.9, 27.8 (29.5). So all
  three together ~2.1 ms at 2× at the street (the mirror not running
  there), at the budget's edge, and the noise is larger than any one
  switch's share. Done for it: the ground reads the sky field once instead
  of twice (`giGround`), and the probes are compiled in only when «Luz
  rebotada» is on as the page loads (`PROBES_BUILT`; the panel reloads to
  turn them on), so turning it off now saves their eight reads per pixel.
  Kept on by default (quality first; no measurable saving with them off
  here). The mirror's own GPU cost is not priced beyond its CPU (0.5-1.1 ms
  a mirror frame, `debug().reflections.ms`).
- **GPU cost at the street, 1×** (`--probe calle`, the profiler's GPU
  timestamps, load ~3; the mirror does not run there): GPU 17.0 ms with
  all three on, 15.2 ms with all three off (+1.8 ms: the light of the land
  in the ground, models, masonry, streets and cover), CPU in render()
  2.0 against 1.7 ms. GPU memory +8 MB (textures 608 against 603 MB,
  buffers 298 against 295 MB), 22 more pipelines.
- **Phone proxy** (`--phone`, defaults, main a2bdd30 against this build,
  interleaved, two runs each, mean frame ms): Jerusalén 1 km 17.2 / 17.4
  against 17.1 / 17.5; at the street 18.0 / 18.9 against 23.0 (load 5.2) /
  18.9; Galilea 17.0 / 21.8 against 18.2 / 18.2; GPU memory 336-369 MB on
  both. The same within the noise, as it should be: on phones everything of
  row 48 is compiled out (the ground's shader keeps two multiplications by
  one, nothing else).
- **Textures per shader and shadows** (poses.mjs `__textures()`, Jerusalén
  at the street): the ground's fragment shader reads 12 textures with
  everything off, 14 with the light of the land, 17 with shadows at either
  quality; the device is asked for up to 32 (Apple GPUs: 48), shadows.ts
  needs 17. `sombras=1` and `2` draw (shots in row48b/sombras), no page
  errors. Nothing to fix.
- **Defaults**: on for the Macs and iPads (quality first); off on phones
  (`LOW_TIER_DEFAULTS`), where they are compiled out (no worker, no extra
  texture reads, the ground's mask as before), so the phone draws as on
  main until the phone proxy is measured with them on.
- **Shots, second round** (2026-12-11, ~/trivia-research-cache/shots/row48b/,
  look.mjs with `steps.mjs` there; `on` the defaults, `off`
  `?cielo=0&sondas=0&reflejos=0`, `on/diff-*` ×4): Jerusalén at 8:00 (diff
  mean 4.9) and 17:36 (12.5: the land warmer and greener at sunset, the
  probes' light off the slopes), the Wadi Qelt from upstream of St
  George's at 10:00 (8.6, the gorge's floor and walls darker), the Mar de
  Galilea from a boat 3 m over the water at sunset (the hills and the
  shore mirrored), Babilonia 539 a.E.C. from ~10 m over the Éufrates (its
  quay walls, towers and the bridge's piers mirrored; before, the river
  showed only the sky). `cards/` the valley hand-off check, `sombras/`
  shadows at both qualities with everything on.
- **Shots, first round** (~/trivia-research-cache/shots/row48/; `on`/`off` the same
  poses, `diff-*` where they differ ×4): Jerusalén at 8:00 and at 17:36 (the
  houses and the Temple change too, not only the ground), the Wadi Qelt by
  St George's at 10:00 (the gorge's floor and walls darker, the plateau as
  before: diff mean 9.3), Galilea at sunset (under mist), Babilonia by the
  river (unchanged but for the light); `gal4/barca.png` the mirror from a
  boat's height and `gal4/barca-espejo.png` the mirror's own picture;
  `gal3` the same lake from 2 km at 72°, mirror on and off (no difference).
- **Bench scenarios added**: `galilea` (targets Capernaúm on the shore; the
  camera 1.2 km out toward the lake's middle and ~300 m up: first posed
  500 m east along the shore at 35.0° down, where the mirror never ran),
  hitch `lago` (above),
  `wadi-qelt` (Jericó at 1 km, 10:00: the gorge's mouth, not the gorge),
  `hora` (the street with time flowing: the probes recomputed as the sun
  moves; not measured yet).
### Shadows: less to draw (2026-12-22, wave 2)

Still off by default (the owner decides). With `?sombras=1`, each of the
three maps drew every copy in view and the whole of the town's walls and
great buildings, one of the maps being only 80 m wide. Now:

- **Models**: the GPU cull (`webgpu/models.ts`) also makes a list per
  cascade: a copy goes in where its shadow falls in that map's square and
  is at least three texels across, at the shown level or, in the far maps,
  a lighter one. Twin draws on a layer per cascade read them. There is no
  per-cell index on the CPU, as the plan had supposed; the lists on the GPU
  also cover the crowds stepped there. Copies out of view that only cast
  into it no longer go to the view's own draws.
- **Great buildings and walls** (`castPieces.ts`): the merged meshes cast in
  stretches of 12,000 triangles with their own bounds, sharing the
  buffers, so three leaves out those outside the map.
- **Counted, not timed** (triangles sent to each map and draw calls, read
  back from the GPU's own arguments; mean of 12 angles round each view;
  Jerusalén 30 E.C., 15:00, 1470×745; load on the PC does not change these):

  | View | Map | Before | After |
  | --- | --- | --- | --- |
  | 1 km | near | 3.02 M, 189 draws | 2.86 M, 117 |
  | 1 km | middle | 3.15 M, 191 | 1.68 M, 115 |
  | 1 km | far | 3.42 M, 193 | 1.87 M, 121 |
  | On the Temple's court | near | 3.22 M, 169 | 2.21 M, 93 |
  | On the Temple's court | middle | 3.22 M, 185 | 2.56 M, 110 |
  | On the Temple's court | far | 3.30 M, 191 | 2.53 M, 98 |
  | A street of houses | near | 3.77 M, 231 | 2.62 M, 141 |
  | A street of houses | middle | 3.77 M, 235 | 2.96 M, 131 |
  | A street of houses | far | 3.82 M, 225 | 2.58 M, 98 |

  Of what is left, ~1.65 M in the near map (one frame, on the court) are
  three batches of the ground, drawn whole; the ground's casters alone took
  0.12-0.21 ms there, so they were left.
- **Times are not settled.** This PC (GTX 1080 Ti) was shared by five
  agents, at 60-98 % GPU. The least disturbed runs, at 1 km, before
  the buildings were cut in pieces: near map 1.94-2.23 ms before, 1.34-1.51
  after; middle 1.06-1.29 before, 0.41-0.74 after; far 1.05-1.18 before,
  0.45-0.72 after. At the street several
  earlier runs read the new build as slower (in one, 51 ms a frame against
  33). The last build, old and new opened by turns twice, two laps each, in
  the street of houses: 31.4, 43.5, 32.3, 40.4 ms a frame before and 27.5,
  27.4, 23.9, 25.4 after; CPU in the frame 23.8, 36.3, 26.5, 31.8 before and
  21.1, 21.4, 19.0, 20.6 after. All four laps faster, but to be repeated on
  a quiet machine.
- **Same picture**: the 1 km view, the court and the street compared by eye
  with the build before (bench/results/post-shadows/ `s1-*`, `st-*`). A
  house tapped with the shadows on glows and the rest stay (`new-tap.png`).
- **`?sombraslejos=512`** draws the far map at 512 (its texels go from 1 m to
  2 m). It draws without errors and the 1 km view looks right
  (`far512-1km.png`); not measured, so 1024 stays.
- **Looked at with shadows on**: people, an ox, a sheep and the three
  terebinths near Belén cast from their feet and trunks, the same as in the
  build before; the houses' shadows cross the streets as they should. In
  Gabaón's «El sol se queda quieto», opened as a story and looked at 2, 7
  and 12 s in, the sun stays over the hills while the caption counts the
  hours; the soldiers' own shadows are too small to judge from that shot.
  The terraces' low walls and the crops show almost no shadow at ~100 m.
  One fault, there before too and left: things drawn as cards cast nothing.
- **Courts with the sky's light** (`?cielo=1&sondas=1` against `0`, at noon,
  houses with open courts of 1000 a.E.C., `p-court-a/b/c.png`): the courts
  are barely darker and everything in them reads. Not too dark; nothing
  tuned.

## Matched shadow views, December 29

Local production build at 1600 × 900, clear at 15:00, year 30,
fixed ratio 1. With the default and normal shadow options respectively,
the median of seven static profiler windows was 3.83 and 4.43 ms GPU
at the 860 m Jerusalem pose. At the 68 m court pose it was 2.55 and
3.62 ms. The court columns gained convincing directional depth. A thin
shadow line remains and several seated figures still lack clear support.
The options also change contact and ambient occlusion behavior. Do not
extrapolate the difference to moving cameras at 4K. Keep the current
defaults while isolating these costs. See the [visual proposal](visual-quality-proposal.md#lighting-experiment)
and [handoff](../claude-handoff.md).

## Contact in the temple, December 29

The contact cards were never missing: each of the 13 people had one, and 17 of
the 4,000 slots were used. They lay under the esplanade's slabs (see
[the esplanade](towns-and-buildings.md#the-esplanade-stood-20-cm-over-everybodys-feet-december-29)).
With the floor at its height they show. A story's seats now get a card too, in
the same instanced mesh (`setSeats`, no new draw), which also covers the rocks
at Puteoli and Hebrón.

Tried or read, and not done:

- Real sun shadows here (`sombras=1`): long faint silhouettes on the
  portico's wall and weaker contact at the feet. 3.7 against 2.6 ms GPU at
  1600 × 900, one reading each: an indication, not a measurement. The default
  stays.
- The lens's depth for the AO's reach: below 125 m of distance the reach is
  already at its least (2.5 m), so nothing would change.
- Still open: a shadow bounded tightly to the cast, and shade under the
  porticoes.

## Shade without shadow maps, December 30, 2026

With the default (`sombras=0`) nothing darkened under a roof: the baked
occlusion looks 0.9 m away at most and only at a building's own parts, so the
temple's porticoes stood in full sun from floor to roof. Now the sun is asked
for directly, with no map and no extra pass:

- **Great buildings** (`sunCasters.ts`, `webgpu/sunShade.ts`): a short list of
  plain shapes (walls, roofs, rows of columns; the measures `monuments.ts`
  builds with, to be changed together) in uniforms. Each lit pixel asks whether
  its way to the sun goes through one. three takes it as the key light's shadow
  (`light.shadow.shadowNode`), so it darkens the sunlight alone, on the masonry
  and on the models that receive shadows (not the far cards, which have no room
  for another varying). A place with no such building pays one comparison.
  What it costs, at 4K (2560x1440 at 1.5) on the GTX 1080 Ti: 0.9 ms of 7.1
  where the temple's paving fills the screen, which is where the benchmark's
  `jerusalen-calle` stands (not in a street); nothing measurable elsewhere. The
  tests are 0.6 of it, and having them in the shader 0.3. A wall that looks
  away from the sun, what lies under the temple's floors and the houses do
  not ask.
- **Houses and town walls on the ground** (`houseShade.ts`, `housesShade` in
  `webgpu/ground.ts`): a picture from above of 512 x 512 texels (0.75 m each, up
  to 3 m farther out) of how high over each spot the shade reaches, made on the
  processor when the camera moves on, the towns change or the sun has turned a
  degree: what stands there is drawn (2 to 4 ms for 620 pieces in
  Jerusalén), then its shade is carried away from the sun texel by texel
  (`castAway`, 5 to 8 ms). The ground reads it once, and once a blurred copy for how
  closed in a lane is. The first try looked at five points toward the sun from
  every pixel, and took a tall wall for a house of 7 m; this one
  gives a town's wall its whole shade, as the shadow maps do.
  In a street of Rabá at 4K, the scale held at 1, the frame is 11.3 to 11.5 ms
  with it and 11.3 without (`--params escala=1`: with the scale left free, two
  builds draw different sizes and compare nothing).
  One more texture for the ground: 15. Gone past 600 m, and with `sombras=1`.
- Both are as strong as the key light's own shadows are (`shadeStrength`): faint
  by the moon, almost none under a story's cloud.
- **The porticoes had no ceiling.** Boxes are made without an underside, so from
  among the columns one saw the sky through the roof. `ceiling` in `monuments.ts`
  (drawn as wood: a guess, no source found yet).

Left out: houses and people were not shaded by the houses beside them, only the
ground was (done on December 31, below); the mount lays no shade on the Kidron's slope or the streets under it
(the ground does not ask `sunShade.ts`); trees, stalls and awnings lay none.

## Far hills, streets and the low sun, December 31, 2026

**Far hills too bright on one side: cured already** (e23909aa, December 30:
the lift judges the photo without its painted relief, terrain-and-ground.md).
Looked at again from 40 m over the Mar de Galilea at 9:00 and 15:00, the build
before that commit against today's, each with the lift and without it
(`groundView(6)`): on the dark hills behind Genesaret the old lift was 1.24
times today's in the middle of the range, 1.1 at least and 1.9 on the darkest
tenth; near ground is the same. Pictures: `bench/results/luz-1231/item1-colinas-lejanas.jpg`
(before, now, now without the lift). Nothing was changed; only the list's row was stale.

**Houses and people in the shade of the houses beside them.** What the shadow
maps (the default on computers) gave, looked at in seven towns:

- In the land of Israel's fine tiles they do it well: walls, people and ground
  lose the sun where a house stands in its way.
- **Everywhere else the ground had no shadow at all**: Damasco, Babilonia,
  Nínive and Roma stood in streets as light as a square, while their walls and
  roofs were shaded. The wide maps' ground is drawn in batches, whose vertices
  carried a normal of nought (terrainBatch.ts, there only to quiet a warning);
  three makes the normal one long before it moves the point it looks up along
  it, and nought by nought is no number, so every lookup answered "lit". The
  normals point straight up now, as three supposes for the tiles, which have none.
- A wall in a lane was as light at its foot as under its eaves: the maps take
  only the sun. `webgpu/streetShade.ts` (`streetSky`) leaves it 0.4 of the sky's
  light at the foot of a closed lane, all of it at the height of the roofs,
  asked 3.5 m in front of the wall (nearer, the wall's own house counted, and
  one alone in a field darkened). It reads houseShade.ts's picture once, blurred
  to 3.5 m a texel. With the maps on that picture is made too now, of 256 x 256
  texels and without the sun's shade: 4 to 8 ms of processor when the view has
  moved on, spread over 2 or 3 frames.

Without the maps (phones, or `sombras=0`) houses and people take the sun's shade
from the same picture the ground does (`streetSun`, through `sunShade.ts`): the
shade of a house climbs the wall across the street from where it ends on the
ground. The houses ask only for this, not for the great buildings' shapes.

Not done: the far cards and stand-ins (no varying to spare, and a few pixels);
trees, stalls and awnings lay no shade without the maps; the mount lays none on
the streets under it there. Pictures: `bench/results/luz-1231/item2-calles.jpg`
(maps on) and `item2-calles-sin-mapas.jpg`, before and after.

**The sun near the horizon.** Seen at Jerusalén, the Mar de Galilea and Monte
Sinaí from 17.6 to 18.7 h. Until 17.8 the light was right. The two worst
faults came after:

- **The sky was black at sunset over a land still half lit in orange.** The
  sky's formula puts its sun out at the horizon. Its light is held now at what
  it is with the sun 6° up (`SKY_LEAST_SUN`, in both copies of the formula) and
  fades with the twilight (`dusk`: from the sunset until the sun is 10° down,
  18.7 h): bright in the west first, then blue, then the stars. The clouds take
  the sky's own light once the sun is off them (in grey they were specks on it).
- **The sun never set on the ground.** Its strength was a fixed number in the
  shader, so at 18.2 h the streets shone between dark houses until the moon
  took over. `u.sunK` goes down with the models' sun and comes back with the
  moon's light. The sky's share (`skyK`) no longer rises as the sun sets, the
  gold stays only while there is sun, and the models' blurred sky is made again
  at each tenth of the twilight (the walls kept the sunset until late).

By day (15 h) nothing changes, and little until 17.8 h. Left alone: the
softness of a shadow, which is the same at noon and at dusk (1.8 texels of its
map). Pictures: `bench/results/luz-1231/item3-sol-bajo.jpg`, before and after.

**What the three cost at 4K** (`--display 2560x1440@1.5`, the machine shared and
busy). The GPU's passes at Jerusalén's street, one reading a build: 10.55 ms
before and after, the main pass 6.13 and 6.17. The bench's pairs (after less
before, mean frame): street +1.0, +1.1, +7.7; 1 km +1.1, +5.5, -1.5; Babilonia's
houses 0, +0.2, +0.7; sunset -2.2, +0.1. The street's millisecond is not in the
GPU's passes; whether it is the processor's or the order (the new build always
ran first) is not known: time it again with the order turned round. Outside the
fine tiles the ground now pays for the shadows it takes (Babilonia).
