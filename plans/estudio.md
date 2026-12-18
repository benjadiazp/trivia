# Study tools ("Estudio"): requirements and plan

The owner's requirements for study tools, next to the games. Keep this file
up to date as decisions are made. Newest decisions go at the end of their
section.

## Map roadmap (owner asked to finish it autonomously, 2026-12-09)

Status of every open request, newest first. Details of each round are in
the rounds below.

| # | Request | Status |
|---|---------|--------|
| 1 | Crowd system: groups of people moving realistically (steering, avoiding each other, gathering) | done (crowd.ts) |
| 2 | City system: each city its own look and feel (architecture mix, density, colours, landmarks) | mostly done (cityProfiles.ts: regional stone, markets, shore, crowds by role; 2026-12-11: `townStone` gives each town its land's stone, read by cityWalls.ts without touching towns.ts: Judean limestone, Galilean basalt, the coast's dressed sandstone for Jope, Tiro and Sidón (courses, more towers), Greek and Roman ashlar, paler for the marble cities Atenas, Corinto and Éfeso; Egypt's and Mesopotamia's great buildings in brick (monuments.ts)). 2026-12-11: vertex AO on the city walls (cityWalls.ts, vertexAO.ts `prismOcclusionSteps`: the towers, curtains and parapets as prisms; the corners where towers meet the curtain, the walk under the parapet, between merlons, the foot of each face by its anchor's ground; worked out in steps after the wall is made, ~47 ms in all for Jerusalén's walls, ~1 ms a step, one marked hook in towns.ts); the temple mount's gates (monuments.ts `templeGates`, from the research's positions: Huldah double and triple on the south wall at the top of steps from the Ofel, Robinson's Arch with its stair down to the Tiropeón, Barclay's and Warren's at the street, Wilson's bridge, Tadi, the east gate; seen: the Huldah gates and their steps, Robinson's stair, Barclay's gate, Wilson's bridge end-on; the east gate's openings drew only their stone frames with a gatehouse, now on the wall itself, not seen again). The towns.ts part (2026-12-11, after package 0's merge): footings in the town's land stone, streets paved with slabs in the Greek and Roman towns (seen at Éfeso), packed earth elsewhere (Jerusalén unpaved, research §4), darker on Galilee's basalt (seen at Capernaúm), silt in Egypt and Mesopotamia. The temple mount's west and east (2026-12-11, second pass): Wilson's bridge is now the arched causeway (monuments.ts `wilsonBridge`: 13 m round arches on 4 m piers at the court's level, from the west wall across the Tiropeón until the drawn western hill reaches the road, ~250 m, since the drawn upper city stands lower than the court; seen side-on, from the west and from the north); the first-century city wall no longer stands in front of the mount's east face (cityWalls.ts `hugSkip`: the ring's corners within 16 m outside the mount drawn in onto it, so the wall meets the NE and SE corners); the Pórtico de Salomón and the north/west porticoes moved 8 m in, onto the mount as drawn (their outer edge stood off it and got a base from the Cedrón's floor that hid the face): the east gate's double opening now seen from the Cedrón. Left: the mount is drawn as a box of its mean size (towns.ts, package 3), ~9 m short of the research's real east wall and 23 m short at the NW; drawing it as the research's polygon would let the porticoes go back to their places; the bridge's piers stand among the houses under it (towns.ts doesn't reserve its footprint). Left (then): a roof and plaster palette per land, the stalls in the land's stone. Third pass (2026-12-11, agent a0b): the temple mount is drawn on the research's four corners (towns.json `polygon`, monuments.ts `mountWalls`/`Builder.prism`; its pilasters, courses and gates on the real walls; townBuild.ts `inShape` for who stands on it, the camera's surface, the wall's cut; the outline rides with the monument's id to the worker); the Pórtico de Salomón and the west portico back 10 m in from their walls, each along its own wall's bearing, and the Pórtico Real along the south wall's (research build.mjs `bearing`, `turned`); Wilson's bridge's footprint kept from the houses (monuments.ts `wilsonFootprint`); seen from above (the trapezoid, the NW corner further west), from the east (the Pórtico de Salomón on the wall's edge, the east gate), from the west at 600 m and 3 km (the pale mass west of the mount is the bridge, read as a causeway on arches). The gates' ground heights (`G`) are still those measured 12 m out from the box's walls (the walls moved 2-22 m). House cards were 26-38 % brighter than the live houses at the switch (measured on the houses alone): drawn darker per kind (impostors.ts `cardShade`), within ~3 % at 1 km, the city no longer pale grey from 3 km; no re-bake needed. Market stalls: a counter of the land's stone (buildings.ts `STALL_STONE`, `market-stall-<stone>-<v>`, 28 cards baked). Roof and plaster palette per land (2026-12-11, agent a1d): a tint per copy (models.ts `tint`, `packTint`: plaster and roof, 8 bits a channel, 128 = unchanged) rides in webgpu/models.ts's lean buffer (vec2 → vec4, no new buffer: an animated material's vertex stage binds 7 of the 8 allowed), read in the vertex stage of the house materials only (people's and trees' pipelines unchanged) and multiplied on the light parts of the albedo (plaster, whitewash, rolled clay; doors, timber and openings keep theirs), the roof's where the normal faces up; the cards (roof's share by the view's elevation) and stand-ins carry it too. Palettes in cityProfiles.ts `houseTint`, by land: Judean limestone and lime whitewash with rolled-clay roofs (research §4, Dt 22:8), Galilean basalt in mud plaster with earth-and-straw roofs (Mr 2:4), the coast's sandstone, Egypt's Nile mud brick (some washed white), Mesopotamia's buff brick with bitumen-sealed roofs (Gé 11:3), Greek and Roman stucco (white, ochre, pink washes) and fired tile (Lu 5:19); each house picks by a hash of its place (never the town's seeded draws: the layouts are unchanged), applied on the main thread at the towns' swap (towns.ts, marked hook). Restrained: ±4-16 % a channel; Roman houses on the coast (Cesarea, Jope...) get a warmer stucco over the coast's sandstone. `?tinte=0` shows the houses as modelled. Cards against models at 300 m (every copy a card by `setLodScale`): the cards' colour against the models' is the same with the tint and without (Capernaúm −5 % red both ways, Jerusalén +1-2 %), so the hand-off didn't move. Shots: bench/results/palette-2026-12-12/ (git-ignored). Same-pose shots before/after (houses close, 300 m, 1 km) at Jerusalén, Capernaúm, Cesarea, Babilonia, Éfeso: the variation reads house to house, Capernaúm greyer and browner, the Greek tile roofs a little varied. Capernaúm is a village (cityProfile returns before `houses = "basalt"`), so it keeps the Israelite models; the palette follows its land anyway. The code-built houses (masonry, used only where a style has no Meshy houses) take the tint on their whole colour. |
| 3 | People behave differently by city (fishermen, soldiers, merchants, market crowds, pilgrims) | done (roles per city profile) |
| 4 | First-person walk through a city (mouse/keys on the Mac, touch on the iPad) | done (walk.ts; collisions with houses, buildings, walls) |
| 5 | Shadows the M5/M4 can afford (sun shadow map near the camera) | in progress (shadows agent): cascaded sun/moon shadows and screen-space AO on ?webgpu, contact shadows on WebGL, Substance-style bakes (AO, curvature, cavity, ground contact) for all models |
| 6 | Occlusion culling (owner asked, 2026-12-10) | partly: terrain chunks hidden by hills (CPU line-of-sight over the heights, when looking across the land), place names by line of sight; **Hi-Z occlusion on WebGPU done (2026-12-11, perf package 1)**: webgpu/models.ts folds the scene pass's depth of the last frame (post.depth()) into a pyramid of farthest depths in compute passes before the cull, and the cull tests the box round each copy and where its shadow ends against it with that frame's camera, so a hidden copy is drawn in no pass, the shadow maps' included (a camera jump or a frame without the effects skips the test; `mapa.scene.debug().models.setOcclusion(false)` to compare). At Jerusalén's streets it cut the models' triangles 5.6 M → 3.7 M and draws 129 → 80; little from above. To do: the hill test extended to whole towns, fields and plant groups (fewer render objects: the CPU) |
| 7 | Forests from afar (trees as cards out to ~12 km) | done (2026-12-10, vegetation.ts): beyond the near 500 m tiles, 2 km tiles of a 45 m lattice of the same ecology read coarsely (ecology.ts `coarse`: the ground and the map's land, no tile of hollows), trees only and a little bigger, out to ~12 km; past ~2 km models.ts draws them as cards. On WebGPU only (its compute pass picks the copies): on WebGL they cost ~7 ms of CPU a frame moving (Galilea at 1 km, models 26 against 19 ms), `?bosques=0|1` to measure. The outer edge ragged by a noise of a few km and thinning over its last third, so no square edge; a budget of 6,000 far copies (the Lebanon's cedars reach it, and there the near disc still reads a little thicker). Next: on WebGL too, and a bigger far budget, once WebGL's CPU picking is gone |
| 8 | Jerusalén's houses all alike: more variety | done: houses modelled with Meshy per style (hill country, Galilee basalt, Judean limestone; Canaanite, Egyptian, Mesopotamian, Greek and Roman under way). A style with modelled houses uses only those |
| 9 | Solomon's palace blocks on slopes | done (monuments stand on a stone base) |
| 10 | Travellers between cities (roads, ships) | done |
| 11 | Cloud layers with their own winds; clouds clear near the ground | done |
| 12 | Profiler (`?depurar`) and dynamic resolution | done |
| 13 | Camera clips the terrain; orbit point inside the mountain | done (target kept on the ground, camera floor) |
| 14 | Thin cloud layers repeat from afar | done (fade out far, warped) |
| 15 | Story groups too regular, overlapping | done (spacing by animal length, loose flocks, sway) |
| 16 | People of every background and job; each relevant character their own model | in progress: 49 people modelled (Jesús as JW illustrations show him). 2026-12-10: María, José (Mary's husband), Daniel, Ester, Juan (apostle), Silas, Timoteo, Lucas, Nehemías, Jonás, Faraón (as the Exodus's), Nabucodonosor, Adán and Eva (in garments of skin, Génesis 3:21; the Creation journey names them); static, not rigged. Still pictured, waiting for 3D (~15 credits each): 15 kinds of people (Babylonian, Assyrian, Persian, Canaanite, Philistine, Midianite, Egyptian priest and noble, girl, carpenter, potter, porter, beggar, Levite singer, sailor, Greek woman, tax collector) and 7 animals. Not pictured (~21 each): Débora, Rut, Noemí, Booz, Ana, Eliseo, Taré, Benjamín, Judá (the last three named by stories); 2026-12-12: 50 of the 52 static people now walk and stand with Mixamo's motions (row 23) |
| 17 | Decorative assets | done in code: jars, carts, olive and wine presses, looms, field booths, woodpiles, market stalls, net racks |
| 18 | Cities that disappear leave ruins by what happened to them | done: places carry `until` and `fate` (ruins, burned, fire); Nínive, Hai, Sodoma added; Jericó burned until rebuilt, Jerusalén after 70 |
| 19 | Skills to generate models, sound effects and other assets | done: .claude/skills (map-models, map-sounds, map-code-assets, map-test, bible-research); scripts/models |
| 20 | Houses inconsistent: some textured, some flat | done: Meshy houses per style; masonry.ts draws stone, plaster, brick and earth on everything still built in code |
| 21 | Landmarks and great buildings with Meshy | done: 13 great buildings on Meshy PBR; still in code: the Royal Portico (its model broke; monuments.ts draws it as a basilica of four rows of columns with a high nave, Josefo's description: kept), the stronghold of Zion; landmarks of other lands done (2026-12-10, meshy-t2 15000 + n1, 15 credits each, free PBR step): temple of Ártemis at Éfeso, Parthenon at Atenas, Ishtar gate at Babilonia (redone with bulls only, no dragons: owner, Marduk's symbol), Caesarea's theatre and aqueduct (its picture redone without the tiled roof), the Pharos at Alejandría (new place). In src/data/sites.json (real coordinates, years, fitted measures from the sources), taken as buildings by the generated towns; cards in landmarks.json. The Pharos stands in the sea: the terrain has no Pharos island |
| 22 | Performance for what is still to come | done: reversed depth buffer (the ground's GPU time halved), detail chosen once for all models, full pass only when the camera moves, grass in two layers; next: animation by vertex textures |
| 23 | Animations for the models | done for 7 townspeople (man, woman, shepherd, child, farmer, water carrier with her jar held on the shoulder, elder remade in an A-pose so Meshy rigs him, library "Casual Walk") and 4 soldiers (Israel, Canaan, Egypt, Rome: walk, idle, fall-back, fall-front; shield and spear rigid); left: dinosaurs (quadruped rig), the other 4 soldiers (~24 credits); 2026-12-12: 50 more people (every named character and generic kind without Meshy's rig) with Mixamo's motions (owner's decision): Mixamo's auto-rigger refused them (arms against the body, robes), so they are rigged in Blender (scripts/models/autorig.py: a 22-bone Mixamo-named skeleton fitted from the mesh, the robe shared between the legs) and 21 motions downloaded once on X Bot (walk, walk-female, walk-old, idle, idle-female, talk, pray, sit, point, carry, bow, look, work, dig, and the Farming Pack's plant, water, pick-fruit, milk, kneel, carry-walk, pull) are one shared file retargeted in the browser (mixamo.ts: world turns against a T-pose on both sides); a copy's own clip now loops unless played once (map-models skill, «Mixamo»). soldier-philistine and silas stay static (loose striped cloth tangling with the legs; a cloak flapping apart), and faraon, adan and david have no kneeling clips (an arm or a leg flung out). Left: the countryside's workers are Meshy's people (no work clips) |
| 24 | Destruction in the stories (Jericó's walls) | done: debris.ts (blocks fall, bounce, settle; seekable). Battle falls: ModelInstance.clip = { name, start } plays a fall once from a time on the story clock (clipClock) and holds it, seekable, WebGL and WebGPU (see map-models skill); Gabaón's fallen Amorites use it (2026-12-11) |
| 25 | Ground detail up close | done: groundDetail.ts pictures on land, fields and streets; groundCover.ts stones and shrubs; next: soften the patch edge, more grass and flowers on dry land |
| 26 | Accurate placement; terrain adapting around buildings | done: things sampled over their footprint; stone footings on slopes; the ground levelled under great buildings of 20 m and more (pads.ts, in the tiles' own heights, so mesh and groundAt agree). Houses get footings, not pads: the finest mesh has a vertex every 30 m. 2026-12-12: a tile's LOD now follows the tile's own box, not its centre, so that finest mesh truly shows under towns (see «Owner's bug reports fixed») |
| 27 | Streets connected; clear exits through the gates | done: streets.ts; one network per town, a main street from each gate to the market round the buildings, a gate where a street crosses an inner wall, a road from each gate to the nearest highway |
| 28 | GPU breakdown in the profiler | done: G with ?depurar |
| 29 | The countryside at work | first version done (2026-12-11, countryside.ts, see "The countryside at work" below): crews by parcel and season from farmland.ts's `parcels()` and `WORK` (ploughing and sowing with a yoke of oxen, reaping with binders and stooks of sheaves, gleaning, pulling flax, pruning, the vintage, beating olives), flocks with their shepherds on fallow, oxen treading the threshing floors in summer, a lime kiln and a potter's yard outside walled towns, fishermen's boats on the Mar de Galilea, cedar loggers and oxen hauling logs in the Lebanon; existing models only (walk and idle clips: work shown by place, pace and pauses), props in code; 420 copies at most (120 on the low budget) within ~1 km of the camera. Third check (2026-12-11): threshing, kiln, potter's yard and fishing boats seen; props regrounded; far crews still (see the section). Next: work clips (bending, swinging: a Meshy animation per kind, ~3 credits each, from the library), smiths, tanners, quarries, farmsteads and hamlets, kiln smoke Lakes (2026-12-11): the ecology counts ground under a lake's drawn surface as water (lakes.ts `underLake`, worker and main alike), and the wild plants keep off ground drawn under it (scene.ts `underLake`): tamarisks stood in the Mar de Galilea off Capernaúm; the fields along its shore kept (a margin of 1.5 m had cleared them). |
| 30 | WebGPU and compute shaders (owner approved, 2026-12-09) | done: WebGPU is the only renderer (owner, 2026-12-11: browsers without WebGPU get a message instead of the map); the WebGL path is deleted (see "WebGPU only" below). Next: three's per-draw CPU (merge terrain pieces) |
| 31 | Textured sky per hour; sun and moon as lights; story control of the sky | done (sky.ts per-hour physical sky, cube map, stars, moon phase, setCelestialOverride) |
| 32 | Water more realistic (owner: "water takes a huge portion of the map"), sky reflected in it | done on `?webgpu` (webgpu/water.ts, waterWaves.ts; see "WebGPU water" below); WebGL keeps water.ts as it was. Boat wakes (2026-12-11, wakes.ts): two arms of soft foam at the Kelvin angle behind boats under way (over 0.8 m/s), from each boat's track, both renderers; second pass (2026-12-11): the track kept ~19 s (was 5.6 s: a V 12 m long behind a fishing boat, never seen), the arms broaden with age, and a third ribbon of churned water behind the stern: seen from above as a V behind a Galilee fishing boat at 2.2 m/s. Boats ride the waves (water.ts `rideHeight`, 2026-12-11): 0.85 of the drawn waves' significant height (the WebGPU water publishes it; a JONSWAP estimate from the weather elsewhere) heaving 0.3 of it, plus the lakes' 0.5 m raise (`LAKE_RAISE`), in tales.ts, scene.ts's lake boats and travel.ts's ships: the calmed storm's disciples stand in the boat at 8 s (were chest-deep). Next: caustics, spray in storms, sky.ts's cube of the sky in the reflection Third pass (2026-12-11, agent a0b): the waves give way to what floats (water.ts `waterCuts`, WebGPU water only): inside a hull they stay under its floor and round it under its gunwale, so from inside the boat ('Camina sobre el agua' 5 s, 'Calma una tormenta' 8 s) the disciples stand in it, its sides and floor seen (they stood chest-deep, the lake filling the hull); round who stands on the water the surface is held at their feet, so Jesús walks on the crests and Pedro sinks into them to the chest. The lake boats ride half the crests' height now (none inside them). Jonás's ship heaves with the storm's waves (a fifth of their height up, ~0.6 of their swing; at 0.85 of it the hull stood clear of the sea, at the mean water the sea broke over the deck). Wakes: solid white and full across for the first third behind the stern. Left: the cuts on WebGL; the wake's arms are flat ribbons over the waves, bright planks when seen low from inside the wake. |
| 33 | Story: the battle for Gabaón, the sun stands still (Josué 10) | done (gabaon.ts, journey "gabaon", see "The battle for Gabaón" below): six steps (the five kings camped round Gabaón, the night march from Guilgal with torches, the rout at dawn up Bet-Horón, hail on the descent to Azecá under a storm bank, the sun held over Gabaón and the moon over the valley of Ayalón with the hours passing on screen, the kings shut in the cave at Maquedá), and a seventh (2026-12-11): the five kings brought out of the cave before Josué and the cave closed again at sunset (Josué 10:22-27, told without the executions); the fallen play their fall clips (both renderers); narration recorded for the first six |
| 34 | Walls that adapt to the terrain and stay contiguous | done: cityWalls.ts builds each town's walls in code, one mesh per town in metres around its middle. Stations every 4 m, mitred corners, the foot below the lowest ground across the wall, the top smoothed along it and stepped in courses; parts follow a new relief by anchors along the wall. A parapet with merlons (dropped beyond 1.5 km by draw range), towers at corners and every 22–45 m. Gates: in stone walls built in code (two towers, a passage at street height); in mud-brick walls (Jericó, Egypt, Mesopotamia) the Meshy city-gate, made in that style; both tried. Rahab's house in Jericó's gap. Stone or mud brick by land and era (plans/research/walls.md). Each ~10 m stretch carries its fall time; the vertex shader takes it down to a stub (cityWallMaterial.ts: one uniform per falling town; a TSL positionNode later). Walk collisions follow the wall line, with a clear passage at every gate (91 gates in 41 towns probed in 30 E.C.). Gates far from the ring (the temple mount's own) no longer cut it; gates onto the temple courts get no street; inner walls along the ring are left to the ring. Jerusalén in 30 E.C.: 80k triangles, built in 50–100 ms |
| 35 | Cinematic cameras for storytelling (owner, 2026-12-09) | done (cinema.ts): shots on the story clock (establish, dolly, orbit, crane, track, ground, path, locked, lookUp), cuts and blends, handheld, clearance over ground, sea and buildings; Jericó and the Red Sea filmed; "Cine" mode (bars, no panels, C; Esc or a touch gives the camera back); camera keyframes in the workbench. Next: shots for more steps, depth of field on ?webgpu |
| 36 | UI to show what is what and who is who: name tags, highlight, info cards | done (inspect.ts, Inspector.tsx, src/data/landmarks.json): tags over the great buildings, named gates, pools and named people when close (by importance, faded by distance, no overlaps, 12 at most); hover (Mac) or tap (iPad) highlights a building or person with a box; a tap opens a card (what it is, years it stood or the periods it is shown in, a summary, references, sources, related events; people link to the genealogy and list their events); "¿Qué es esto?" (Q) labels one or two of each kind of thing in view and lists the kinds; hidden in Hoy. Content for the owner to review: 51 buildings, 15 gates, 80 kinds. Next: a rim glow in TSL on the picked model, tags for the countryside's workplaces once they exist |
| 37 | Music for the stories: suspense, epic, sacred... fitting each story | first version done (score.ts, see "Music" below): 12 ElevenLabs cues (about 5,300 credits), beds per step, the Jericó and Red Sea hits on their moments, a music button. The owner listens and judges; the exploring bed is recorded but off |
| 38 | The Earth before Adán: the creative days of Génesis 1 on the timeline, with dinosaurs and volcanoes (owner, 2026-12-09) | done (see "Creation" below): a "Creación" era without dates, a 10-step story, creation.ts, six dinosaur models; to do: narration clips, animated dinosaurs, the WebGPU materials adopting the hooks |
| 39 | Israel's camp in the wilderness, with the tents (owner, 2026-12-09) | done (camp.ts; research in ~/trivia-research-cache/research/stories/camp.md): ~300,000 goat-hair tents for ~3 million people laid out by Números 2-3 (tabernacle court 44.5 × 22.2 m in the middle, Levites round it, four divisions of three tribes with plain banners), on flat-ground masks per stop (scripts/build-camp-sites.mjs → src/data/camp-sites.json; at Sinaí the plain of er-Raha and the wadis within ~7 km on foot, ~1/3 of the tents fit); shown only while Israel is there (Sinaí 1513 loose and 1512 with the tabernacle, Cadés 1511 and 1474, Moab 1473, Guilgal 1472-1468; Sucot, Mará, Elim, Hor on their Éxodo steps); far rows / small tents / code tents / Meshy tents by distance, people on the lanes (crowd.ts), folds, fires, morning manna, pillar of cloud by day and fire by night. The march of Números 10 (2026-12-11): an Éxodo step at Sinaí in 1512 (tales.ts `march`, camp.ts `MARCH_ORDER`), the Ark ahead, the four divisions in their order with their banners, the tabernacle's carriers and carts after Judá's, the holy things after Rubén's. From the middle distance (2026-12-11): at 1.2-3 km Sinaí's camp was a faint dotted grid; the small tents are now wider once a block has no near tents and the rows of runs take over from 900 m (was 1.6 km): at 1.2 km the rows round the tabernacle now read. From 3 km the camp round the tabernacle is still almost unseen although ~18,000 row and ~15,000 small-tent copies are drawn (the far band toward the wadi shows): not yet explained (a 1.5 m lift of the rows did not change it); to look into with the ground hidden. Looked into (2026-12-11, from ~2.2 km, ?depurar): 58 blocks drawn, 23,000 copies, the rows set 1-1.5 m over the sampled ground (groundAt) and the small tents on it; with every other object hidden they are there (a dark dotted grid); recoloured plain red they still don't show from 2-3 km, nor lifted 6 m, while at 500 m the small tents read; so they are under the drawn surface there by more than 6 m: the plain is drawn by a coarser chunk than the fine tile groundAt reads (fine tiles are loaded for the samples but not drawn that far out), and scene.ts's drawnGround evidently answers the samples for these blocks (a per-100-m drawnGround per block, tried, changed nothing: dy stayed +1.5 against the samples). Next: expose which chunk drawnGround finds at the camp's blocks (camp.debug) and its height against the samples, then set the far rows on the coarse chunk actually drawn (scene.ts hook, package 4), or a ground tint under the camp drawn with the terrain. Next: Elim's 70 palms and 12 springs; the tents struck as the march leaves. Laid out in budgeted steps (2026-12-11, release check in plans/performance-assessment.md): the same tents, no ~0.45 s freeze when a step starts; the next story step's camp worked out ahead (camp.prepare), so Sinaí shows at once when stepped through; a step jumped to directly waits ~2 s on the Mac, ~10-20 s on the phone proxy Unseen from 3 km, explained and fixed (2026-12-11, agent a0b): not the ground. The rows sat 1.5 m over the chunk drawn there (camp.debug().rows, scene.debug().terrainAt), and with the terrain hidden they were still not drawn from above: the small tents' and the rows' slopes were wound facing down and culled from above, only the rows' end triangles drawing (the 'dotted grid'). Wound up and out, the camp reads from 3 km as its dark rows round the tabernacle. |
| 40 | PBR textures (owner: "can the textures be PBR? including buildings and terrain?") | done for masonry and the Meshy models, free route (see "PBR textures" below); the ground is the WebGPU ground work. The 13 great buildings use Meshy's own PBR (owner approved, 2026-12-09): 7 retextured (70 credits), 6 already had it |
| 41 | Jerusalén in 1943 was the generic round town; towns without a plan must look like real towns (owner, 2026-12-09) | done (see "Early Jerusalén and the generated towns" below): Salem and Jebús researched and drawn; generated towns sized by age, walled by rule, fitted to their hill, gates to the roads and the water, streets grown street by street; a new year's towns built a few at a time between frames, nearest first (row 45); towns built in a worker since 2026-12-11 (perf package 3, row 45); to do: courtyard compounds |
| 42 | Trees in a grid; crops not realistic (owner, 2026-12-09: "make a system for trees and foliage placement"; "the crops are not looking realistic at all") | done (see "Plants and farmland" below): ecology.ts fields (moisture, slope, hollows, water, use) read by every plant layer; wild trees scattered by the fields, no cells; farmland.ts: a Voronoi patchwork of parcels round each town of the year, terraced along the contours on slopes, crops by season (Nisán default), painted by the ground shader on both paths, 3D stalks up close, stone terrace walls in code. Next: oak, terebinth, juniper, poplar and reed models; measure on a quiet machine; workers in the fields (row 29) |
| 43 | "What happened to the shadows and ambient occlusion? Everything looks flat" (owner, 2026-12-10): a Substance-style bake for every model, occlusion for what is built in code, real-time shadows | in progress (see "Bakes, shadows and AO" below): bake pipeline done, all 131 models baked and imported (public/models 97.6 → 98.2 MB); vertex AO for buildings and great buildings done (subtle: inner court walls and corners); WebGL contact shadows done; WebGPU cascaded shadows working (2026-12-10: the ground's pipeline had failed on the 16-texture limit) with GTAO near the ground, `?sombras=1|2`, still off by default: over the 3 ms budget at street level (2026-12-11, package 5: +3.5-4.9 ms at 2× by frame time; far cascades now cached while nothing moves) |
| 44 | The fall of Babilonia to the Persians, 539 a.E.C. (owner, 2026-12-10) | first version done (see "The fall of Babilonia" below): Babilonia researched for 625-520 a.E.C. on both banks of the Éufrates, the river drawn through it with its quays, moat and bridge, and a story of 8 steps (dusk, the river turned, Belsasar's feast and the writing, Daniel reads it, the troops in the riverbed, the city taken, Darío, the return in 537); narration not recorded yet |
| 45 | Cleanup and performance after the three.js manual (owner approved, 2026-12-10) | in progress (2026-12-10; the full assessment and its work packages: plans/performance-assessment.md): **leaks**: switching -1943, -1000, 30, -539, 50 in rounds on WebGPU (renderer.info.memory, Jerusalén at 1 km), per round after a warm-up: 460/254/547 MB (geometries, textures, GPU bytes), then 462/260/549, 462/260/549, 583/362/727, 606/413/839, 606/413/839, 606/413/839: flat over five of six rounds, two steps of first loads arriving late on a loaded machine (models and their levels), so no leak per year change; an earlier run of 30 switches grew +115 geometries, +163 textures and +242 MB overall, likewise in steps and flat over its last ten; walls were already disposed on rebuild; the towns' generated plans, keyed by each year's highways too, piled up and are now kept for the last eight years only. **Towns off the main thread, first step**: a rebuild builds the towns that changed a few at a time between frames (12 ms slices, nearest first) and shows them together once all are built: same result (Jerusalén 30 E.C. 163 streets, 12,673 points, 11 gates, 7 exits, 600 people; Hebrón, Siquem, Belén, Jericó, Capernaúm, Babilonia; 58,543 houses and 16,352 blocks in all, against the build before), and the longest freeze of -1000 to 30 went from 11.3 s to 4.6 s on a loaded machine; what still holds a frame is the finishing step (blocks, monuments and streets meshes, ~1.2 s there) and onModels (~0.4 s); `rebuildStats()` gives plan, finish and onModels times and the restarts (14 while tiles streamed in at load, Jerusalén 30 E.C.: the towns already built are kept through them, the far ones regrounded). Until it is done the old year's towns stand for a few seconds after a change. **The towns' worker** (perf package 3, 2026-12-11): done, see its status in plans/performance-assessment.md: the building (townBuild.ts) runs in towns.worker.ts on an exact copy of the ground near each town (townGround.ts: 0 difference against the scene's), the results come back as transferred typed arrays, the same towns (layout fingerprints and same-pose screenshots); a year change's main-thread time 0.8-1.9 s → 0.06-0.22 s on the Mac and 3.7-7.4 s → 0.2-0.8 s on the phone proxy, towns shown after 1-2 s (phone 1-3 s instead of 11-19 s); `?pueblos=principal` builds on the main thread as before. **Place names on the GPU** (labels.ts, webgpu/labels.ts): done, one draw on both renderers from a canvas atlas (pills, dots by state, fonts, colours and shadows read from map.module.css), a screen grid for overlaps, fades as before, a name behind a hill hidden whole by a line-of-sight check (a depth test cut names on the exaggerated relief), hover and clicks picked against the quads (inspect.ts skips a tap a name took; the event goes on, so the controls see the button go up), the buttons kept out of sight for screen readers; 0.4-0.7 ms a frame instead of 5-16. **Forests as cards** (row 7): done, WebGPU only. BatchedMesh: not needed (the small pieces are model copies, not draws). **Plants in a worker** (#28, 2026-12-11): the ecology's tiles and the wild plants' candidates are worked out in plants.worker.ts from heights the main thread reads off its own ground, so the same plants (lockstep and in-page checks; `?plantas=principal` plants on the main thread); the year's roads indexed in typed arrays (the year change's swap frame lost its 70 ms, phones 200 ms); the scene's list of copies handed over at most every 0.3 s while the camera moves (it was ~25 times a second panning at 1 km): see plans/performance-assessment.md, "Follow-ups: ecology, planting, terrain batches, the crowds' API". **The towns' crowds on the GPU** (#13, 2026-12-11): stepped in compute passes (webgpu/crowd.ts: the walking, the neighbours, the groups, the ground of crowdGround.ts and the raised courts), the decisions kept on the CPU and read back at 5 Hz, contact shadows drawn from the GPU's places; the same statistics as the CPU's (trips, share walking, speed, spacing, groups) and feet within 0.2 mm of the CPU's surface at Jerusalén, Capernaúm, Cesarea, Babilonia and Éfeso; the towns part of a frame 0.4-1.0 → ~0.05 ms on the Mac, 0.6-0.8 → 0.07-0.13 ms on the phone proxy; `?gente=cpu` as before: see "Follow-ups…", 5. Still to do: the farmland's parcels in the worker (they are laid out a few ms a frame near the camera; no OffscreenCanvas renderer for now: the slow part is the CPU work around drawing); the towns' finishing step spread or moved too; writing in the world (the wall at Babilonia, inscriptions, signs) as canvas textures on surfaces (the labels' atlas can draw them). **Tile churn** (2026-12-10): orbiting reloaded ground tiles ~20 a second and each rebuilt the towns (~1.3 s); fixed, see "The untimed work found" under WebGPU the default. **Benchmarks**: `npm run bench:mapa` (scripts/bench-map.mjs), see "Benchmarks" there; the year switch's freeze and memory over rounds are one of its scenarios. **GPU passes and post** (2026-12-11, package 5): the effects priced by frame time, upsampling as an option, post targets 180 MB at 2×, far shadow maps cached: see "Post-processing" and "Bakes, shadows and AO". **The JS heap leak** (2026-12-10): found and fixed, three r187 kept a WebGPU render object (and its geometry's arrays) for every rebuilt mesh; and a **memory budget for phones** (memory.ts, `?memoria=baja`), the towns waiting for a dragged timeline to rest: see "The heap leak and the phones' memory" under WebGPU the default; **perf package 1** (2026-12-11, models, cards, contact shadows; plans/performance-assessment.md, its status): no garbage per frame in the models, crowds and travellers; contact shadows from a grid of the still copies; cards by size in shared array textures, baked only for kinds in card range, and baked offline as KTX2 (scripts/bake-cards.mjs, src/data/cards.json) — and the WebGPU cards had been their last view stretched over the atlas (a target's viewport is the target's on WebGPU), fixed; level of detail by size on screen with a triangle budget; the parts' matrices in one storage buffer; Hi-Z occlusion (row 6); every model's pictures as KTX2 (ETC1S; KTX-Software's `ktx`, ~/tools/ktx/bin); **perf package 6** (2026-12-18, owner: freezes at different distances on the iPad, levels that pop): no pipeline compiled inside a frame (pipelines kept when let go, the scene's and the sky cube's made asynchronously, compute passes and card bakes compiled first), the copies' hand-over within its budget, and levels that dissolve into each other in a dithered band instead of switching (`?fundido=0` as before), the level scale eased; «Reescalado» automático the default on Macs and iPads (big screens drew every pixel), the models' buffers sized for Jesús-era Jerusalén from the start (growing compiled its passes in a 1.8 s frame), the models' draws sharing one shader per material and hidden until it is built (the iPhone's 1-4 s freezes after loading): see plans/performance-assessment.md, package 6 |
| 46 | Post-processing and natural effects on WebGPU (owner approved all, 2026-12-10) | first version done (see "Post-processing" below): webgpu/post.ts, one RenderPipeline over one scene pass (colour, depth, a glow mask), the GTAO folded in; glow only from what glows (fire, torches, hearths, lamps, the feast hall's windows, lightning, the sun's disc; run only at night, with the sun on screen, in a flash or a story); TRAA by default with motion vectors from the depth (SMAA, FXAA, none); a colour grade per hour and weather from five moods made in code into one LUT; depth of field, grain, vignette and motion blur on fast moves in Cine and the stories' shots; light shafts toward a low sun and heat shimmer over hot land, written here; caustics in the shallows; fire that licks and flickers, smoke that turns; «Postproceso» in Gráficos and URL switches. Next: raymarched clouds for storm cells, motion vectors for walkers and waves, a quiet-machine benchmark of each effect |
| 47 | Territories by era (owner approved, 2026-12-10) | first version done (see "Territories by era" below): territories.ts replaces borders.ts: 52 territories with shapes plus Simeón and Leví without (tribes, the united kingdom, Judá and Israel and their neighbours, Asiria, Babilonia, Medopersia, Grecia and its four kingdoms, Roma, the regions of the Gospels and the provinces of Pablo's journeys), drawn from an id texture per map region and a palette texture on both paths; a "Territorios" button (T) makes them stronger, lights the one under the pointer and opens its card on a tap (tribes link their patriarch in the genealogy). Next: the same id-texture trick for picking in «¿Qué es esto?», territories on in the stories where they help |
| 48 | Global illumination and reflections (owner approved, 2026-12-10: "bake global illumination ... variants per era and time of the day ... reflection probes, specially for the water") | first version done (2026-12-11, see "Light of the land and reflections" below; WebGPU only, Gráficos «Luz y reflejos», on by default on Macs and iPads, off on phones): sky visibility (16 horizons per sample, near 25 m and far 200 m windows round the view, in a worker from the ground as drawn) darkening the indirect light of the ground, the models, masonry and streets in valleys and gorges; irradiance probes (two SH bands, every 100 m and 800 m, sky above the horizon and the sunlit or shaded land below, calibrated to the hemisphere so open ground is unchanged) in the hemisphere's place, recomputed per hour and weather in ~50 ms (no stored bakes); a planar mirror of the land, the code-built buildings and (2026-12-11) the compute-placed houses, great buildings and boats (their cull run again for the mirrored camera) for the water under the view (sea, Galilea, Mar Salado, Babilonia's Éufrates), the sky cube elsewhere, its pipelines warmed ahead (hitch `lago`: no frame over 100 ms); grass, cover, flora, cards and stand-ins take the sky visibility too; shadows at both qualities checked (17 textures a shader). Cost on the Mac: ~+2 ms GPU at the street at 2× for all three (probe, ±3 ms run to run; +1.8 at 1×), the frame-time ablation not settled (load 5-7, ±5 ms between runs; Galilea with the mirror running ~3 ms for all three, one run); +8 MB GPU memory; the phone proxy the same as main (compiled out). Not done, with reasons below: Blender lightmaps of the great buildings (their Cycles AO bake already is the sky-only bake), cube-map probes for glossy materials, SSR in the post chain |
| 49 | Clouds in the sky itself, so the water reflects them (owner, 2026-12-10: "a sky with some clouds during the day, so the reflections would add realism") | done (sky.ts, both paths): cumulus and cirrus painted in the dome on a layer over the camera, placed by the cloud field the ground's shadows read, coverage by region, season and story cover, lit by the sun and moon, in the cube map; see "The sky per hour" |
| 50 | Weather system (owner, 2026-12-10: "can we add a weather system?") | first version done (see "Weather" below): weather.ts draws the weather by region, month and day from Perspicacia's climate (Nisán ... Adar, also the crops' season); «Clima» choice (Automático, Despejado, Nublado, Lluvia, Tormenta, Niebla, Viento del desierto, Nieve) in WeatherControls.tsx; story effect `weather`, fair weather in steps without it; WebGPU: rain, snow, hail and dust round the camera, splashes, lightning, wet ground and streets with puddles, snow by altitude, valley mist; both paths: grey deck, dust haze, flash, cloud cover and shadows, wind on the clouds, grass and water; 5 new sounds; Gabaón's hail on it. Weather stories (2026-12-11, tales.ts): Elías on the Carmelo (3 steps), Jonás (3), the calming of the sea and the walk on the water (2 Jesús steps), Sinaí's thunder on the Law step, the march from Sinaí (Números 10); narration recorded. Next: wadis running, sails and tree sway, snow on roofs from afar |
| 51 | The UI rethought (owner, 2026-12-10: "the panels are overlapping each other ... they take a huge portion of the screen ... contextual menus, hide a bit more elements ... grouping the stories in a dedicated section") | done (see "Map UI" below): a slim top bar, «Historias» by period, a story player mode, five toolbar buttons with popovers, a one-line timeline, a context menu, the profiler in its own corner, 44 px targets and bottom sheets for the iPad. A people layer in «Capas» (2026-12-11: «Personas», `scene.setPeople`, hides the moving people and animals of the towns, roads, camps and fields, not a story's). Next: real durations per story once the scenes report them |

Still open from earlier rounds: modern borders for Hoy (needs the owner's
data source), the Flood scene, roads looking more real.

## Goals (from the owner, 2026-12-08)

- A fun way to explore Bible events, as study tools beside the games.
- **3D map of the Bible lands:**
  - Mark every relevant place, with the events that happened there.
  - A **timeline UI**: pick any point in time and see what happened and where.
  - Show journeys, e.g. the places Jesus visited and the apostles' trips.
  - Allowed tools: Three.js, Meshy (the owner's account, logged in in
    Chrome), Blender MCP, ElevenLabs for audio, or anything else useful.
  - "Process everything that happened in the Bible" into places, points and
    events on the map.
- **Genealogy tool:**
  - Show how every person is related to the others.
  - Show the times they lived in.
  - **Every Bible character** (owner, 2026-12-08), not just the main lines:
    about 3,000 named people. This means:
    - **Source (owner's decision, 2026-12-08): the Bible itself, plus
      Perspicacia.** No third-party dataset. People, names (TNM spelling),
      parents, spouses and verses come from reading the TNM text, book by
      book. Perspicacia tells apart people who share a name and adds facts
      (written in our own words, with the article cited; never copied).
    - Batches, in Bible order, each checked and listed for review: first the
      rest of Génesis (Caín's line, the nations of Génesis 10, Nacor's,
      Ismael's, Keturá's and Esaú's families, Jacob's grandsons in Génesis
      46), then Éxodo–Deuteronomio, Rut and the lists of 1 Crónicas 1–9, and
      so on.
    - Batch 1 status (2026-12-08): Génesis 4, 10, 22:20-24, 25:1-16, 36 and
      46:8-27 read verbatim from the TNM; about 250 people extracted, with
      homonyms flagged (Enoc, Lamec, Seba, Dedán, Havilá, Uz, Aram, Coré,
      Timná, Oholibamá, Zérah, Aná, Disón, Shaúl, Bela, Hezrón, Elón).
      Spelling notes: "Sebá" (son of Cus) vs "Seba" (son of Raamá);
      "Queturá". Génesis 36:20-24 gives Aná both as a son of Seír and of
      Zibeón: two people, check Perspicacia. Not imported yet: the UX review
      of the genealogy came first.
    - **Done (2026-12-08): every Bible character, 3,074 people** (see
      `plans/genealogia-import.md`). The whole TNM and all of Perspicacia
      were read from a local copy outside the repo. Perspicacia's numbered
      name articles give each person an identity; spellings come from the
      TNM verses; parent and spouse links are kept only when the verses
      around the stated link name both people. This supersedes the batch
      plan above (`plans/batches/genesis-1.md` was the pilot).
      - About 1,400 people with a father, 155 with a mother, 135 married;
        about 1,200 named people with no family in the text (officials,
        witnesses…).
      - Unbroken lines, checked by `check:genealogia`: the kings of Judá to
        Zorobabel, Mateo 1 (José) and Lucas 3 (Helí), all back to Adán.
      - Open for the owner: `docs/genealogia-pendientes.md` (about 210 links
        with several possible people, 40 the verses don't show, 60
        disagreements, unjoined cross-references). Corrections go in `scripts/genealogia/overrides.json`.
      - María's father is Helí (owner, 2026-12-08: accepts Perspicacia's
        explanation of Lucas 3:23, José as Helí's son-in-law), so Jesús's
        line runs back to Adán through María as well as through José.
      - Joined identities get a combined name, the parts still searchable
        (owner, 2026-12-08): "Judas Tadeo", "Natanael Bartolomé", "Silas
        Silvano", "María Magdalena". Set in `overrides.json` (`names`).
      - People the Bible doesn't name but tells about (owner, 2026-12-08:
        "la niña israelita", "la sulamita" matter too): 67 so far, written
        by hand in `scripts/genealogia/unnamed.mjs`, every verse checked in
        the TNM text, linked to named relatives (Sansón's mother, Lot's
        wife and daughters…). More can be added there.
      - Each person links to their Perspicacia article on wol.jw.org
        (`itId`), in the app and in `docs/genealogia.md` (owner,
        2026-12-08).
      - The reading copy now lives in `~/.cache/trivia-sources` (survives a
        reboot; outside the repo).
      - Kings' reigns (2026-12-08): `src/data/reigns.json`, 43 monarchs
        from the TNM appendix A6 and Perspicacia «Cronología» (Toda
        Escritura gives one year later for four kings: it counts from the
        first full year; A6's years used). When a verse gives the age at the
        start of the reign, the birth year follows (Josías, 8 in 659 → 667
        a.E.C.); 18 kings. The others show as their reign. Plus 11 dated
        events, from the division of the kingdom to Apocalipsis (c. 96 E.C.).

UI review (2026-12-08, owner: "the timeline finishes at 0 E.C.", "styling
is a bit broken", "how deep are the generations"):
- Timeline: era buttons (Antes del Diluvio … Jesús y los apóstoles) show
  only the people of that era, zoomed to fit; the axis goes to 130 E.C.;
  kings' reigns as a gold band; names outlined so lines don't cut them;
  jumping to a person now scrolls after the zoom is drawn (it used to land
  on empty space).
- Family: wives stay beside the person (a two-column box), not below where
  they looked like children; "N generaciones antes, hasta Adán" with the
  line of names above the parents, and "N generaciones de descendientes
  (X personas), hasta …" below the children; reigns on the cards.
- Every card (family view and tree) shows "↑ N ↓ M": generations above, to
  the oldest ancestor in the tree, and below, to the furthest descendant.
- Third view, "🌳 Árbol" (owner, 2026-12-08: "a full visualization similar
  to an organigram or inverted tree"; then "it should enable dragging and
  zooming. All generations should be visible at once"): the whole family of
  the person in view, from their oldest ancestor down (Adán's tree: 570
  people, 73 generations), each child under the father (the mother when the
  father isn't in the tree), subtrees packed by their per-generation edges.
  Moves like a map: drag, wheel or pinch to zoom, "Ver todo", and a button
  back to the person; the line from the top to them is gold. At full size
  Adán's tree is about 27,800 × 9,400 px, so "Ver todo" shows its shape,
  not readable names.
- Timeline labels (owner: "a lot of text overflowing"): moments in two
  rows at most, the rest as marks with their name on hover until zoomed in;
  bars show the name and one grey line (the role when the name is shared,
  else the parents), placed left of the bar near the right edge.
- Still open: the apostles and most New Testament people have no dates (the
  Bible doesn't give them); a ministry period could place them.
    - People without dates still belong: placed by generation, not by year.
    - A view that scales: one person and their family around them, search,
      and the timeline only for what is on screen, not 3,000 rows at once.
    - A client-side graph library (Graphology) is worth it at this size; a
      server database is not (static site, offline).

## Decisions

- Both tools share one base of people, places and events, with Bible
  references. The genealogy is built first, then the map reuses its people.
- Content rules are the same as for the games (see AGENTS.md):
  - JW library only.
  - TNM spelling.
  - Dates follow the JW chronology (Adán created 4026 a.E.C., the Flood 2370
    a.E.C., Abrahán born 2018 a.E.C., …).
  - Every person, date and place is checked on wol.jw.org and has a source.
  - The owner reviews content in batches.
- Don't copy maps or charts from JW publications (copyright). Build our own.
  The TNM maps and appendices (and the other publications) are the
  reference: check our places, dates and lines against them, and compare
  our map with theirs by looking at both. Never use their files or images.
- Chronology reference: "Cuadro de fechas históricas sobresalientes" in
  "Toda Escritura", Estudio 3
  (https://wol.jw.org/es/wol/d/r4/lp-s/1101990130), and Perspicacia,
  "Cronología" (https://wol.jw.org/es/wol/d/r4/lp-s/1200000970).
- Uncertain data is shown as uncertain (approximate dates, probable
  locations), never with false precision.
- The UI is in Spanish, like the games. It must work on a laptop, a tablet
  and a TV via AirPlay.

### Map engine (owner, 2026-12-09)

- Stay on three.js in TypeScript. No engine rewrite in Rust or anything
  else: the costs are on the GPU and in a few CPU loops, not in the
  language, and a rewrite would stop the content for weeks.
- WebGPU is the target (owner, 2026-12-09, after the spike): the map moves
  fully to `WebGPURenderer` with TSL materials, which also compile to
  WebGL 2 where WebGPU is missing, so the old `WebGLRenderer` path and its
  GLSL patches are deleted once every layer is ported. No new
  `onBeforeCompile` GLSL: new materials are written in TSL. Until parity,
  `?webgpu` turns it on (or the Gráficos panel). Since 2026-12-10 every
  layer is at parity; the default flips (`GRAPHICS_DEFAULTS.renderer`) once
  WebGPU is measured not slower on an idle machine, and `?webgl` then stays
  as the escape hatch until the WebGL path is deleted, a separate step.
- Then move per-copy work to compute shaders: picking which copies to draw
  and at what detail (now 3-5 ms of CPU per frame in Jerusalén), grass and
  ground cover with compaction, debris physics and falling bodies in
  battles, crowds steering, particles.
- Keep drawing everything instanced and pooled: one instanced mesh per
  model and level, buffers allocated once and rewritten in place, story
  copies reused, only `dynamic` copies rewritten each frame.
- When the countryside and battles add tens of thousands of entities,
  keep them data-oriented, ECS style (like Unity DOTS): components in
  typed arrays (structure of arrays) the GPU can read directly, and town
  building, terrain sampling and paths in Web Workers (SharedArrayBuffer
  needs the COOP and COEP headers).
- Rust compiled to WebAssembly only for one hot CPU function, if profiling
  ever shows one worth it.

### Creation era (owner, 2026-12-09)

- Before Adán the timeline shows no dates or year numbers: the creative days
  are not literal and may span millions of years. Only labels: "En el
  principio", "Primer día creativo" … "Sexto día creativo" (Adán and Eva at
  its end). Dated history starts with Adán (4026 a.E.C.).

## Genealogy: plan

1. **First version (started 2026-12-08):**
   - Adán to Jacob and his 12 sons (plus Dina), with spouses and mothers.
   - A family tree laid along time: each person is a bar from birth to death,
     and lines join parents to children. Zoom and pan.
   - Tapping a person shows who they were, their dates and the references.
   - "¿Qué relación hay entre…?": pick two people, and the path between them
     is highlighted and put into words ("Rut es bisabuela de David").
   - Search by name.
2. Next lines, in batches, each reviewed by the owner:
   - Judá to David.
   - The kings of Judá and Israel, with their reigns.
   - The line to Jesús (Mateo 1, Lucas 3).
   - Jesús's family and the apostles.
3. Links to the map: tap a person to see where they lived. **Done:** "Ver en
   el mapa" in the person panel opens `/estudio/mapa?persona=<id>`.

Status (2026-12-08): 78 people. Besides Adán to Jacob's sons, a first set
for the map: Leví → Cohat → Amram + Jokébed → Míriam, Aarón, Moisés; Nun and
Josué; Zacarías, Elisabet and Juan; José, María and Jesús; Pablo, Bernabé,
Silas, Loida, Eunice and Timoteo. The gaps between them (Judá to David, the
kings) are still empty.

UX review (2026-12-08, owner: "overlapping text", "not clear whether people
are children or married to the person above"):
- New default view "Familia" (`FamilyView.tsx`): one person in the middle,
  "Padres" above, spouses in one box beside them (never joined to each
  other), siblings (half siblings marked), and children below grouped by the
  other parent ("Hijos con Sara", "Hijos con Agar"). Every card carries its
  role. "Volver a X" goes back. It scales to every Bible character.
- "Línea del tiempo" kept as the second tab: moment labels in lanes (no
  overlap), a caption on every row ("esposa de Abrahán", "hija de Betuel ·
  esposa de Isaac"), the selected person's family lit up and the rest
  dimmed, a legend instead of "≈", taller rows, compact header.
- For 3,000 people (2026-12-08): search ranks exact names first and shows
  each person's note; "¿Qué relación hay?" picks people by typing; the
  timeline has rows only for people with dates (a note says so when the
  person shown has none); bars show a note only for shared names.
- Still to design: the timeline for a chosen line or period once more
  people have dates (kings).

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

## Way of working (owner, 2026-12-08)

- After the first version of the genealogy, start the 3D map right away, and
  then connect the two (person ↔ places). Do all of it on your own, without
  stopping to ask. The owner reviews afterwards and we iterate.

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

### Music (2026-12-09)

- **Cues** (`scripts/generate-music.mjs`, ElevenLabs `music_v2_5`, instrumental,
  ancient Near Eastern colour, no imitation of any film or composer):
  `npm run music -- --dry-run`, then `--only <name>`. Raw takes are kept in
  `~/trivia-research-cache/music-raw/`; `--reprocess` redoes the processing
  from them for free (leading silence trimmed, a bed's faded tail cut,
  loudness evened out by `normalize-audio.mjs` in stereo). Files go to
  `public/audio/musica/<name>.<hash>.mp3`, listed in `src/data/music.json`
  with their length and, for a hit, `hitAt` (where its peak comes). They are in
  the study tools' offline group. About 14 credits a second.
  - Beds (loop under a step): `journey` (travel, hopeful), `pastoral`
    (village, Galilee), `sacred` (Sinaí, the tabernacle, God speaking),
    `creation` (calm, vast wonder), `lament` (a death, mourning), `pursuit`
    (suspense at night), `battle` (march, battle; no horn calls, so the
    recorded shofars carry), `storm` (danger at sea), `explore` (very soft,
    for exploring; off: `EXPLORE_BED` in score.ts).
  - Hits (once, on a moment): `miracle` (a swell; the sea standing open, the
    pillar), `triumph` (walls falling, victory), `stillness` (the calm after
    a storm).
- **Director** (`score.ts`, created in scene.ts): a step's music comes from
  `scene.music` in journeys.json (a bed's name, or a list
  `[{ "cue": "battle", "at": 0, "fade": 2 }, { "cue": "silence", "at": 14.6 },
  { "cue": "triumph", "at": 16 }]`, seconds of the step; for a hit, `at` is
  when its peak lands), else the journey's `music`, else defaults by effect:
  Jericó (battle, silence for the long blast and the shout, triumph exactly at
  `JERICHO.fall`), the Red Sea (pursuit, the miracle swell as the sea stands
  open, pursuit again as the army follows, triumph as it closes), pursuit,
  pillar; otherwise `journey`. `npm run check:mapa` checks the names.
  The same bed carried into the next step keeps playing; another crossfades.
  A bed lingers 30 s after its scene ends, then fades. Seeking plays the bed
  at the right place and no hits. The music follows the music setting
  (button on the map's toolbar), drops under the narrator, and the land's
  ambience drops under it. `scene.debug().score` logs what played and when.
- **For new stories** (Creation, Gabaón, the camp at Sinaí, the storm on
  Galilee, the shipwreck): either put `scene.music` on the step, or call
  `ctx.cue(name, { at, fade })` from the story's code (StoryContext): `at`
  is the step's second (now if left out), `fade` the crossfade for a bed;
  safe to call every frame (each name and second plays once per step).
  E.g. the storm calmed: `ctx.cue("storm", { at: 0 })`, `ctx.cue("silence",
  { at: 9, fade: 1 })`, `ctx.cue("stillness", { at: 9.5 })`. A new mood is a new
  entry in `CUES` (generate-music.mjs) and a volume in `VOLUME` (score.ts).
- **Open:** the owner has not listened yet (triumph ends on a cut near
  9.5 s, softened by a fade; lament has quiet gaps); `creation` and
  `stillness` wait for their stories; cues added by `ctx.cue` are not
  restored when seeking (only `scene.music` and the defaults are).

### WebGPU spike (2026-12-09)

Switches (all with `?depurar` to read the profiler):
- `?webgpu`: WebGPURenderer (loaded only then, its own 665 KB chunk; where
  WebGPU is missing the map stays on WebGL). Only the ported parts are drawn:
  the sky, the terrain and the models.
- `?spike`: the same parts on WebGL (models without cards or stand-ins), to
  compare like with like.
- `?nitidez=1.5`: holds the drawing size still (no dynamic resolution, no
  frame skipping on a device found slow).

Ported (`src/app/estudio/mapa/webgpu/`):
- Models (`models.ts`): every copy in storage buffers, sent only when the
  copies change (`set`) or, for the moving ones, their positions each frame.
  Compute passes cull by view and size, choose the level by distance, append
  each copy to its model's list and write the counts into indirect draw
  arguments (`IndirectStorageBufferAttribute` + `setIndirect`: works in
  three r187). Levels load when the GPU asks for them (read back 3 times a
  second). The walking gait (animation.ts `gaitOf`) runs on the GPU too.
- Materials (`materials.ts`): glTF materials as node materials, masonry.ts,
  the bone-texture skinning of animation.ts, the ground of life.ts (photo,
  holes under finer tiles, the painted ground up close with the detail
  pictures, sun, tint), and the sky dome.

Missing for parity: the shared cap per level (the nearest 120 / 1500 /
12000; the level is by distance alone, no difference seen in Jerusalén),
cards and house stand-ins past the last level; on the ground: rivers, surf,
dunes, swaying grass, cloud shadows, the parting of the sea, roads and
borders; stars and moon; and every other layer (water, grass, ground cover,
flora, clouds, birds, towns' blocks, walls, streets and fields, roads,
particles, debris, story pieces, journey lines).

Measured (M-series Mac, 2205×1038, orbiting Jerusalén in the year 30; the
machine shared with other agents, so fps moved ±30 % between runs):
- CPU for the models: 5–13 ms a frame on WebGL, 0.8–1.7 ms on WebGPU. At
  rest WebGL does less (0.2–0.9 ms) than WebGPU (~1 ms).
- CPU to render: 1.2–2.3 ms on WebGL, 2.6–5.2 ms on WebGPU.
- Same triangles and draws on both (±2 %).
- GPU time can't be compared yet: the WebGPU ground is a subset.

### WebGPU port (2026-12-09, after the decision)

Layer by layer, each in TSL under `webgpu/` (one function per effect in
`webgpu/common.ts`: noise, the clouds' density, the trains of waves, the
parting of the sea, shared uniforms and textures), so the GLSL path can be
deleted at parity. The default stays WebGL.

Ported:
- Ground (`webgpu/ground.ts`): everything life.ts and groundDetail.ts draw
  on it: cloud shadows, the waves' light on rivers and lakes, the parting of
  the sea, dunes, ripples, heat shimmer, swaying grass, the painted ground
  up close, borders and roads of the year, the tint of the hour. In life.ts
  the rivers' branch shadows `sea` with 0, which turns off its reflection,
  glint, shallows, whitecaps, breakers and shore surf: the port draws what
  WebGL really shows. The road strips close in draw on both paths.
- Sky dome (`webgpu/sky.ts`): the sky below, in TSL.
- Grass, ground cover and wildflowers (`webgpu/cover.ts`): same placement
  in the vertex stage as WebGL (each copy finds its spot in the patch and
  reads the small height and land maps). Moving it to a compute pass with
  compaction and indirect draws is left for later: the patches are small.
  Node materials flip the normal of a double-sided card's back face, which
  WebGL doesn't show here (the backs went black): these use the geometry's
  normal on both sides.
- Clouds, cirrus and scud, birds (`webgpu/clouds.ts`); the journeys' arcs
  (three's WebGPU Line2 with Line2NodeMaterial); the clouds show in the
  sky's cube map on both paths.
- Particles (`webgpu/vfx.ts`: cards facing the camera from its right and up
  axes, so fog works) and debris (masonry node material, reading the
  instance colour to tell stone from plaster). Still moved on the CPU.
- The block layers (`webgpu/blocks.ts`, cities.ts facade in TSL): the
  symbolic towns; each copy's size in an `aSize` attribute on this path.
- The ground lit by the hour (owner, 2026-12-09; WebGPU only, WebGL as
  it was): terrain.ts paints, on this path, a normal map from the elevation
  data at each map's and tile's resolution (normal x, z, and the relief
  shading it baked into the colours). The shader divides that shading out
  and lights the hills with the sun where it is (the moon at night, a
  story's held sun), the sky's cube map tinting the shadows; with the sun in
  the north-west the map looks as before. Up close the ground pictures are
  a PBR set made in code (grain as albedo, height, a normal from the
  height, roughness per ground, AO from the height), height-blended between
  soil, rock, sand, gravel, grass and scrub, lit through the ground's normal
  bent by the pictures' one, with a little sheen on rock. Cost: one more
  texture read per pixel (the normal map) and one tiny cube read; up close
  no extra reads (the normals ride in the pictures' B and A channels).
- Ported layers are listed in scene.ts (`spikeShown`, or `userData.webgpu`
  for meshes added later), so `?spike` on WebGL draws the same set.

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

### Cinematic cameras (2026-12-09)

- cinema.ts directs the camera through a story step's shot list. Where the
  camera is at second t comes from t alone (subjects at t, lag as the
  subject at t − lag, handheld as sines of t), so `seek(t)` always shows
  the same frame. It moves the real camera and `controls.target` (kept on
  the ground under what is filmed), so tiles, towns, grass and every level
  of detail follow it. While it directs, OrbitControls and keepToGround
  are off (they would clamp low and close shots and undo the roll).
- Shot format (shots.mjs, checked by `npm run check:mapa`), in a step's
  `scene.shots` (journeys.json; events.json too) or in code:
  - `kind`: establish, dolly, orbit, crane, track, ground (eye height,
    over the shoulder), path (Catmull-Rom through `keys`), locked, lookUp.
    Each kind is a preset of one rig: what a shot leaves out comes from it.
  - `at`: second the shot starts; it lasts until the next one. `blend`:
    seconds to blend in from the shot before (0 is a cut). `ease`.
  - `subject` / `look`: a place id, [lat, lon], or a story subject
    (`@from @to @company @leader @rear @army @pillar @sea @town @wall
    @marchers @horns @ark`).
  - `distance`, `height` (metres), `angle` (compass bearing to the camera,
    or from the subject's heading with `relative`), `tilt`, `fov`, `roll`
    (degrees): a number, or [from, to] eased over the shot. `side`, `aim`
    (metres), `shift` [x, y] (screen share), `lag`/`lead` (seconds),
    `handheld` (0–1).
  - `keys` (path): `{ t, pos, look, fov?, roll? }`, metres from the
    subject, seconds from the shot's start. The workbench (modelos,
    "Tomas de cámara") records them: its middle is the subject.
  - `scene.scale`: people drawn that many times life size for the whole
    step (fixed, not from the camera), and the shots' metres with them.
    The Red Sea is 400.
- Showcases: Jericó in story.ts on the JERICHO clock (wide over the plain,
  behind the Ark, among the horn priests, low at the wall for the blast,
  wide as the walls fall, in over the rubble); the Red Sea in
  journeys.json (wide from Egypt's side, up at the pillar from among the
  last, behind Moisés between the walls of water, among the last of
  them, ahead of the chariots, crane up as the sea closes).
- "Cine" (film button, C): black bars, a vignette, the panels, names and
  journey lines step aside while shots play. Esc, a click, a touch or the
  wheel gives the camera back, easing to the view the user had. A step
  with no shots eases the field of view back and frames as before.
- Not done: depth of field and film grain (only worth it in TSL on
  ?webgpu); the clearance lifts the camera over buildings found by
  `towns.blocked`, which misses some wall pieces close in.
### WebGPU water (2026-12-09)

On `?webgpu` the sea, the Mar de Galilea and the Mar Salado are new
(`webgpu/water.ts`, `webgpu/waterWaves.ts`); the WebGL path keeps `water.ts`.
- **Mesh:** a clipmap that follows the camera (10 rings of 128×128 cells,
  each twice as coarse; the finest cell ~1/48 of the camera's height),
  rings snapped to their own cells, vertices sliding onto the coarser ring
  near the edge (no cracks), the last ring out to the horizon, all held in
  each water's box. Waves move the vertices close in, flat far away. The
  coast is the terrain's own (land drawn above the water, seabed below).
- **Waves:** an FFT ocean in compute shaders: JONSWAP spectrum from wind,
  direction, fetch, plus swell; three patches (500, 85, 13 m) of 128²;
  Stockham inverse FFT; choppy displacement, slopes, whitecaps from the
  Jacobian kept a few seconds; mipmapped. `?olas=gerstner` for 12 Gerstner
  waves instead.
- **Weather:** `water.ts` `seaWeatherAt` (usual wind per water and hour:
  Galilea glassy at dawn, breeze by afternoon; north winds in the Red Sea
  gulfs) and `setSeaWeather` for stories. Story effect `storm` (Pablo off
  Malta); the Red Sea crossing blows a strong east wind.
- **Shading:** a "shallows" picture of depth and distance to the shore
  around the camera, taken from the ground as drawn (remade as the camera
  moves and when finer tiles arrive; the elevation data farther out);
  seabed seen through (screen copy) and bent by the waves, light taken away
  with depth; sky Fresnel reflection blurred by the waves too small to see;
  sun/moon glitter with wave roughness; light through the crests; foam
  (whitecaps, breakers broken along their crests, wash at the waterline);
  cloud shadows; story night and tint; the parting corridor.
- The scene's depth can't be read (multisampled canvas), hence the shallows
  picture. The sky probe (scene.environment) sampled black on this path, so
  the reflection is the dome's gradient worked out in the shader, behind one
  function (`?reflejo=sonda` for the probe) for sky.ts's cube when it comes.
- Measured (production build, `?webgpu&depurar&nitidez=1`, 1470×692, M-series
  Mac shared with 2–6 other agents' map tabs, so ±0.3 ms): water (mesh +
  FFT) ~0.45 ms at Galilee close up, within noise at the Jope coast, ~0.8 ms
  with open sea filling the screen from 2 km; the FFT compute ~0.12–0.15 ms.
- Boat wakes (2026-12-11, `wakes.ts`, marked hooks in scene.ts): the boats
  among the map's copies (fishing boats, merchant ships, the stories'
  boats) keep a track of 16 points, one every 0.35 s; two arms of foam
  spread from behind the stern at 19.5° each side, thinning with age, a
  streaked alpha texture across and along them; nothing for a boat slower
  than 0.8 m/s (a fishing boat drifting over its nets left white flakes)
  or over 4 km from the eye. One mesh, 40 boats at most. Seen only as
  flakes behind a drifting fishing boat (hence the threshold). Second
  pass: the track was 16 points every 0.35 s (5.6 s): behind a fishing
  boat at 2 m/s a V 12 m long, under a few pixels; now 24 every 0.8 s
  (~19 s, ~40 m at 2 m/s), the arms broadening with the way gone, and a
  middle ribbon (the stern's churned water). Seen from 120 m above as a V
  of three streaks some 50 m long behind a Galilee fishing boat at 2.1 m/s,
  and from 45 m up behind it as a faint V; the foam reads pale teal rather
  than white over the deep water (its alpha is soft): stronger alpha near
  the stern next. (`wakes.report()` and `boats()` in `?depurar`; the boats'
  heading is not the models' +z, so a camera "behind" by yaw looks ahead.)
  The story boats move far faster than real (the calmed storm's ~180 m/s:
  its 3 km in 18 s) and reset their track every step: no wake there.
  The calmed storm's boats sat under the squall's waves (the disciples
  chest-deep at 6.5-8 s): the boats were at the lake's level, which the
  water draws 0.5 m higher, with a fixed 0.5 m ride; now `rideHeight`
  and `LAKE_RAISE` (water.ts): at 8 s the disciples stand in the boat,
  hull and gunwales above the water. Jonás's ship keeps its own pitch
  (tales.ts, hull 1.4 m down) — not checked against its storm's waves.
- Not done: caustics, spray in storms, the lakes' real beds
  (Galilea's bed is ~1 m under its surface in the data: storm troughs are
  clamped there), trees standing in the lake near Capernaúm (vegetation).

### Creation (2026-12-09)

Owner: "see the Earth before Adán and Eva, rewinding thousands and millions
of years ... dinosaurs, volcanoes erupting". Research in
`~/trivia-research-cache/research/stories/creation.md` (Perspicacia
«Creación» and «Día», ijwbq 138 on dinosaurs, ¡Despertad! 2021 núm. 3).

**No dates before Adán** (owner, 2026-12-09): the creative days aren't
literal 24-hour days and may span millions of years, so nothing before Adán
(4026 a.E.C.) shows or reads a year: not the axis, the ticks, the readout,
the cards or the narration. Only the names: "En el principio", "Primer día
creativo" ... "Sexto día creativo", and the note "La Biblia no dice cuánto
duró cada día creativo; cada uno duró al menos miles de años."
- `years.mjs`: `ADAN_YEAR`, `CREATION_PERIODS`, `creationStage`; the
  timeline's knots and weights (`TIMELINE`, the era takes about a sixth of
  the bar). Inside, the periods are stand-in numbers before Adán (1,000 a
  period), never shown: `formatYear` turns any of them into the period's
  name.
- Data: a step before Adán has `period` (0 to 6.99) instead of a year
  (`journeys.json`, journey `creacion`), and `scene.view` for its camera.
- `check:mapa` rejects a year or `around` before Adán, a digit or "a.E.C."
  in a period step's title, text or note, and sweeps every slider position
  and knot label for a date before Adán.

**What the sources say, and what is illustration:**

| Period | Sources (own words) | On the map | Illustration |
|---|---|---|---|
| En el principio (Gé 1:1, 2) | heavens and earth created, undated (perhaps billions of years); earth formless, empty, dark, a watery deep; cloud as its garment (Job 38:9); waters above the mountains (Sal 104:6) | dark, a deep above every mountain (5,600 m), mist, grey cloud ceiling, storm sound | the exact look |
| Día 1 (1:3-5) | light through the cloud cover, gradually; day and night | the light comes up, grey and diffuse, no sun disk | |
| Día 2 (1:6-8) | the expanse: waters below parted from the vapour above | the mist lifts: clear air under the cloud ceiling | |
| Día 3 (1:9-13; Sal 104:6-9) | dry land appears; grass, plants, trees by kinds | the deep goes down to the seas; bare rock, then green; trees | **volcanoes**: not in the sources; erupting in the Golán and Haurán (Basán) where the basalt shows real old lava, and at Ararat, Süphan and Nemrut; the step's text says it is an illustration |
| Día 4 (1:14-19) | sun, moon and stars made visible from the earth (created "in the beginning"); the haze clears to a blue sky (g21.3) | the cloud cover clears, a night with stars and moon, then day | |
| Día 5 (1:20-23) | sea creatures, "great sea creatures", flying creatures | plesiosaurs off Carmel and Jope, pterosaurs over the coast, birds | the kinds (fossil animals as museum reconstructions) |
| Día 6 (1:24-25) | land animals; the Bible doesn't name dinosaurs but God made all things; they fit days 5 and 6; the Bible doesn't say when or how they disappeared | herds of sauropods, ceratopsians, stegosaurs and theropods in the valleys of Jezreel and Hula and on the Golán | the kinds, places and herds |
| Adán, 4026 a.E.C. (2:7, 8, 21, 22) | Adán formed, then Eva; Edén's traditional site south of Lake Van (Perspicacia «Edén»), gone with the Flood | a garden of trees at Edén until 2370 a.E.C.; links to Adán and Eva in the genealogy; no people models | where exactly |

The dinosaurs are gone in the Adán step: the map never shows them with
humans (the sources say Job lived long after them; not when they ended).

**Built:**
- `creation.ts`, loaded only when the timeline goes before the Flood
  (`import()` in `scene.ts`): `lookAt(stage)` is a pure function of the
  stage (gloom, overcast, mist, the deep's level, volcanoes, bare rock,
  plants, which animals); scrubbing eases to it, a story step plays from its
  period to the next one's in 10 s. Its own deep (a wide standard-material
  plane with code-made ripples), cloud ceiling over the camera, volcano
  glows and particles, herds that wander loops (bigger from afar, like the
  stories' pieces), the third day's groves and Edén's garden. Only stock
  three.js materials, so the WebGPU renderer draws them as they are.
- In the creative days the map hides towns, roads' travellers, boats,
  hearths, orchards (vegetation), place and feature names, and the birds
  until the fifth day; grass, flowers and ground cover come with the plants.
  The camera rides on the deep's water while it covers the land.
- Models (Meshy, nano-banana-2 picture then meshy-t2 + meshy-n1, 6,000 /
  2,000 / 500 triangles): `sauropod` (22 m), `theropod` (12 m),
  `ceratopsian` (8 m), `stegosaur` (8 m), `pterosaur` (7 m wingspan),
  `plesiosaur` (10 m). Static: the ceratopsian rigged as a quadruped, but
  Meshy's animation library refused its skeleton ("not recognized"), so no
  clip was made; the bake (blender-anim.py) is also only proven on bipeds.
  They drift slowly and sway.
- Sounds: `storm` (ambience loop), `eruption`, `dinoCalls` (story sounds).

**Hooks added to shared files** (for the agents porting to WebGPU and
reworking the sky):
- `sky.ts`: `setStoryWeather(overcast, gloom)`: overcast greys the sky and
  hides the sun's disk, stars and moon; gloom darkens like night without
  stars under the clouds. Changes values only, no shader change.
- `life.ts`: `storyUniforms.barren` and 4 lines in the ground's GLSL
  (desaturate to rock). The WebGPU ground (`webgpu/materials.ts`) still
  needs it.
- `vfx.ts`: kinds `ash`, `lava`, `cinder`; optional `gravity` and `out`.
- `ambience.ts`: `storm` loop, `eruption` and `dinoCalls` sounds.
- `scene.ts`: `frameAt(lat, lon, distance)` (with a pitch), `playCreation`,
  the creation layer's look applied in the frame loop.

**Left to do:** narration clips (`npm run voice -- --game mapa`, owner's
call: the browser voice reads them now); animated dinosaurs (another rig
attempt or a quadruped bake); the barren ground and new particles in the
WebGPU materials; more creatures (fish, a small herd dinosaur); a lava
flow on the ground.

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

### Quiet-machine measurements (2026-12-09)

Production build, 1470×692 at 1× (`?nitidez=1`), one tab, no other map
servers, load ~3.7. Year 30. Medians of 6 one-second readings, camera still,
then orbiting. GPU times come from different timers on the two renderers
(WebGL timer queries vs WebGPU timestamps), so compare fps and CPU first.

| View | Path | fps still / moving | GPU ms still / moving | CPU models ms moving | CPU render ms moving |
|---|---|---|---|---|---|
| Jerusalén ~1 km | WebGL, everything | 60 / 52 | 8.1 / 7.0 | 5.6 | 3.7 |
| Jerusalén street | WebGL, everything | 60 / 43 | 6.2 / 15.9 | spikes (models 100, towns 56: to investigate) | 17.5 |
| Capernaúm | WebGL, everything | 47 / 55 | 9.8 / 7.1 | 5.3 | 4.4 |
| Jerusalén ~1 km | WebGL `?spike` (same layers as WebGPU) | 57 / 54 | 14.9 / 11.2 | 5.8 | 3.4 |
| Capernaúm | WebGL `?spike` | 60 / 35 | 9.8 / 11.0 | 5.8 | 2.9 |
| Jerusalén ~1 km | `?webgpu` | 60 / 63 | 3.8 / 3.1 | 1.2 | 4.9 |
| Capernaúm | `?webgpu` | 59 / 59 | 4.0 / 3.2 | 1.7 | 6.6 |

- WebGPU holds 60 fps while moving where WebGL drops (Capernaúm 35 → 59);
  choosing what to draw costs 1.2-1.7 ms of CPU instead of ~5.8.
- three's WebGPU renderer spends more CPU itself (render 4.9-6.6 vs 2.9-3.4 ms).
- The towns, streets, fields and walls are not on WebGPU yet, so the full
  map is not compared; WebGL stays the default until they are.
- To investigate: at Jerusalén street level on WebGL, orbiting shows
  `models` ~100 ms and `towns` ~56 ms per frame in the profiler while fps
  reads 43 (likely rebuilds on some frames, or the profiler's window).

### WebGPU the default (2026-12-10)

The owner asked why WebGPU wasn't the default. What it lacked, and what was
done (each looked at on the production build, side by side with `?webgl`).
**Status**: at parity, but the default stays WebGL (graphics.ts
`GRAPHICS_DEFAULTS.renderer`, one line): measured on a quiet machine
(2026-12-10, "The untimed work found" below) both hold 60 fps at Jerusalén,
but with frames uncapped WebGL is still faster; the code paths and the
Gráficos panel are ready for the switch.

- **Nothing is hidden any more.** The spike's allow-list (`spikeShown`,
  `userData.webgpu`) is gone from scene.ts: a layer someone adds later
  draws on WebGPU too (three converts stock materials; an `onBeforeCompile`
  patch is silently left out, so new materials are still written in TSL).
  `?spike` is gone with it.
- **Renderer choice** (graphics.ts, scene.ts): the default, else `?webgpu` /
  `?webgl` or the user's setting; WebGL wherever there is no
  `navigator.gpu` or no adapter. The adapter is asked
  for while the terrain loads; the WebGPU chunk is downloaded only where it
  can run, and the ground's normal maps are made only for it.
- **Towns** (towns.ts, `ctx.gpu`): walls by `wallNodeMaterial` (masonry in
  metres, the fallen stretches brought to their stub in `positionNode`,
  as cityWallMaterial.ts describes; one per falling town, as before), the
  great buildings by `masonryNodeMaterial(METER, { dressed })` with `aAO`,
  the streets by `streetNodeMaterial` (the soil picture at two sizes; the
  node material multiplies the vertex colour in itself, so the colour node
  must not). The block layers already had `blockNodeMaterial`. All cast and
  receive with `?sombras`.
- **Models** (webgpu/models.ts): cards and house stand-ins past the last
  level, as two more lists per model in the same compute cull (cards baked
  on the WebGPU renderer into a RenderTarget, impostors.ts; a TSL card faces
  the camera and picks the view; stand-ins are boxes with the facade). A
  copy playing its own clip keeps a real level out to the card range. The
  lean (`tilt`: trees on slopes, carts, Gabaón's fallen) now applies. The
  copy's flags (shown, not stretched, has a clip) are packed in `info.w`:
  a compute stage may bind only 8 storage buffers on most devices (Apple
  offers 10), and a ninth broke the cull pass (no houses at all).
- **Camp** (camp.ts `points`): on WebGPU a THREE.Points is one pixel, so the
  hearths' glow and the manna are quads (PointsNodeMaterial, one copy per
  point; webgpu/materials.ts `pointSprites`).
- **Creation**: the barren ground (`storyUniforms.barren`) in the TSL ground.
- **Contact shadows** (contactShadows.ts) are drawn wherever there are no
  shadow maps: WebGL, and WebGPU with `sombras=0` (the default).
- **Empty draws**: three's WebGPU renderer spends CPU on every indirect draw,
  even one whose list is empty (Jerusalén at 1 km: about 200 draws a frame,
  most empty, ~50 µs each on a busy machine, 15-25 ms of "render"). A draw
  empty in the read-backs of the last two seconds is now hidden; the first
  read-back that finds copies in it brings it back (≤ 0.2 s; it asks for
  a frame, and a frame that read nothing back asks for one more 250 ms
  later, so a still map ends with the draws its view needs). Render objects
  went from ~280 to ~106 a frame there.
- **Offline**: the save also stores the chunks the page's scripts load
  later (sw.js `lazyChunks`): the WebGPU renderer's chunks were saved only if
  the map had been opened online first. Checked on the production build
  (port 3042): with the chunks deleted from the cache, "Guardar el estudio"
  puts them back. Without them the map still opens, on WebGL.
- **Gráficos panel** (GraphicsPanel.tsx, gear in the right toolbar, Esc
  closes it): Renderizador (WebGPU / WebGL, reloads), Sombras (Apagadas /
  Normales / Altas, WebGPU only), Oclusión ambiental (with the shadows),
  Nitidez (Automática = dynamic resolution, 1×, 1,5×, 2×), Rendimiento en
  pantalla (the profiler), Restablecer. Saved in localStorage under
  `mapa-graficos`; `?webgpu`, `?webgl`, `?sombras`, `?nitidez`, `?depurar`
  win and are kept out of what is saved. Live where the scene allows
  (`scene.setGraphics`): shadows and AO off and back on at the quality they
  were made with, sharpness, hiding the profiler; a new shadow quality, the
  profiler when it was never made, and the renderer reload. Vegetation
  detail is not offered: the grass and cover patches are sized once, and
  changing them means rebuilding them. Test with `?…` switches, or with
  `Storage.prototype.setItem` stubbed for that key, never the owner's.
- Debug: `window.mapa.chooseJourney(id)` and `goToStep(i)` (with ?depurar).

Side by side (production build, 1470×689, `nitidez=1`, 10:00; screenshots
kept in the agent's scratchpad, not in the repo): Jerusalén 30 E.C. at
250 m and 1 km, and in the lower city at street height; Jericó's walls
fallen; Gabaón steps 4 and 5; Babilonia steps 2 and 5; the camp at Cadés
by night; the creative days 3 and 6; the Gráficos panel. At parity apart
from: the ground lit by the hour on WebGPU (intended; under the creative
days' gloom it reads darker than WebGL's); haze and dust differ slightly.
Not compared yet: walk mode, Salem 1943 up close, Jerusalén 1000 a.E.C.
courts, the Lebanon from 2 km, Capernaúm's fields (Capernaúm itself was
looked at on WebGPU only).

Measured on a **busy** machine (load 6-14, another agent's map tab on
3044 and other servers running; one tab of ours), so only a rough guide,
orbiting, medians of one-second readings:

| View | Path | fps | ms/frame | GPU ms | CPU render ms | CPU models ms | tris |
|---|---|---|---|---|---|---|---|
| Jerusalén street | WebGL | 32 | 31 | 16.6 | 4.0 | 10.2 | 4.6 M |
| Jerusalén street | WebGPU (before hiding empty draws) | 58 | 17 | 1.7 | 13.6 | 1.9 | 5.0 M |
| Jerusalén 1 km | WebGL | 40 | 25 | 21.1 | 3.3 | 11.1 | 3.7 M |
| Jerusalén 1 km | WebGPU (before) | 29 | 34 | 3.2 | 14.8 | 2.1 | 3.8 M |

- WebGPU's GPU time is a fifth of WebGL's and its model picking a fifth of
  the CPU; but three's renderer spends far more CPU per draw, which at 1 km
  made it slower. Hiding the empty draws cuts the draws by more than half;
  it was not measured again on a quiet machine. A second run after it,
  load 18: WebGL street 18 fps / 1 km 18 fps (GPU 26-35 ms), WebGPU
  15 / 17 fps (GPU 2.4-3.2 ms, CPU render 25-38 ms): both swamped by the
  load, WebGPU a little behind, so the default was left on WebGL.
  **To do before deleting WebGL**: measure on an idle machine; if the 1 km
  view is still CPU-bound, look at the per-object uniforms the model draws
  update (`onObjectUpdate`, five per draw) and the terrain's ~50 chunks,
  and add the shared level cap (120 / 1500 / 12000) that WebGL has (the GPU
  path draws up to 5 M triangles at street level).

#### Where WebGPU's CPU went, and what was cut (2026-12-10, second pass)

Found by timing three's renderer from inside the page (its `_renderObjectDirect`,
`nodes`, `bindings`, `pipelines`, `backend.draw`) and a JS self-profile.
Not the per-draw uniforms: **27 of the 34 ms** of "render" orbiting at 1 km
(first lap, tiles streaming) went to `RenderObject.getMonitor()`, i.e.
three building the ground's whole shader again (~25 ms each) for each fine
tile that streamed in, about one a frame, because every tile had its own
`groundNodeMaterial`. WebGL never paid it: its tiles share a program by
`customProgramCacheKey`.

- **Ground**: one material per streamed level (`perTile`), each mesh
  bringing its pictures in `userData.ground`, read per object
  (`onObjectUpdate` on the texture nodes; textures sit in the per-object
  bind group, so each mesh keeps its own). Checked: 2,232 bindings over 29
  tiles, all their own pictures; tiles let go 800 km away and loaded again;
  no WebGPU errors, with and without `?sombras=1`.
- **Shared uniforms** (`shared()` in webgpu/common.ts, the models' clocks) in
  three's `renderGroup`: written once a render, not into every draw's buffer
  (its saving was not measured: render stayed about 10 ms).
- **Routes**: a journey's hops are one line (segment pairs), not a `Line2` a
  hop (Pablo's journeys were 40 draws).
- **Place names** on the GPU (labels.ts): see row 45.
- What draws now (census, WebGPU, Jerusalén 30 E.C.): street ~140 objects
  (terrain chunks 38, model draws 37, the rest towns, water, sky); 1 km ~50.
  At Jerusalén the small code-built pieces (stalls, presses, jars...) are
  not separate draws (they are model copies), so BatchedMesh would not save
  anything there (other views not counted);
  merging the terrain chunks would, a little (~40 µs each).

Busy machine only (load 10-60 all day: other projects' Playwright and
video jobs, other agents' map servers on 3050 and 3052 and their map tabs on
the same GPU), so this is a guide, not the quiet-machine figure. Same
protocol for both builds: production, 1470×689 at 1× (`?nitidez=1`), year
30, one full warm-up lap at 12°/s, then medians of 8 one-second readings
orbiting; nothing instrumented. CPU ms a frame by part:

| View | Build | Path | GPU ms | render | models | labels | towns | sum |
|---|---|---|---|---|---|---|---|---|
| 1 km | before (e7a6255) | WebGPU | 3.0 | 80.5 | 11.1 | 16.0 | 11.3 | 119 |
| 1 km | before | WebGL | 30.0 | 14.3 | 19.9 | 11.3 | 3.6 | 49 |
| 1 km | after (bf0feb4) | WebGPU | 1.8 | 10.9 | 5.1 | 0.5 | 3.0 | 19.5 |
| 1 km | after | WebGL | 30.8 | 7.2 | 26.7 | 0.6 | 2.2 | 36.7 |
| street | before | WebGPU | 3.1 | 79.6 | 7.5 | 8.0 | 4.5 | 99.6 |
| street | before | WebGL | 12.8 | 44.5 | 34.8 | 10.0 | 4.7 | 94 |
| street | after | WebGPU | 2.4 | 9.9 | 4.5 | 0.5 | 2.1 | 17.0 |
| street | after | WebGL | 19.9 | 7.2 | 16.3 | 0.4 | 1.5 | 25.4 |

(Vegetation, still planting during some runs, is left out of the sum.)
WebGPU's CPU is now below WebGL's at both views, and its GPU time a tenth.
**But** its frames still came slower on this machine (14 fps against WebGL's
16-18 orbiting: 74 ms a frame for ~20 ms of CPU in the page): something
outside the parts timed paces them. Not the GPU process: a long-task probe
(PerformanceObserver, orbiting at 1 km, tiles settled) found the main thread
in tasks over 50 ms half the time, 56 of them in 8 s at ~74 ms each, so each
frame is a ~74 ms task of which the panel's parts account for ~17 ms. The
rest is page work no part times: the first suspects are the tile streams
(they keep loading tiles while orbiting, and normal maps
are made only on WebGPU; not yet measured) and three's submit and timestamp queries
outside `render`.
So the default stays WebGL until the quiet-machine run (load under 3, no
other map tab or server) confirms it; the switch is still one line.

#### The untimed work found: tile churn and town rebuilds (2026-12-10, third pass)

Found with long animation frames (PerformanceObserver
`long-animation-frame`, scripts attributed by chunk and character): the
~55 ms a frame outside the profiler's parts was two timers, not three's
submit or the profiler.

- **Tiles loaded again and again.** The ultra stream (30 m, ~7.7 km tiles)
  had a budget of 24 while some 33 lie within its 25 km; over the budget it
  let go of the *farthest* loaded tile, often one ahead of the camera, while
  nearer ones behind it stayed, so orbiting reloaded the same tiles ~20 times
  a second (561 canvases in 10 s at Jerusalén from 1 km), each painted anew
  (`buildFineTile`; on WebGPU with its normal map too, about 3× the WebGL
  cost: ~500 ms a second in the paint after `loadTile`'s yield). Now tiles
  out of view go first, and the ultra budget is 40 (the ring around the
  camera, once seen, stays: +~150 MB of GPU memory at 1 km, 958 MB in all).
  The fine stream (~123 tiles within 160 km, budget 64) still swaps about
  one a second at street level while turning (left: a fine tile is ~6 MB).
- **Every tile rebuilt the towns by the camera.** A tile coming or going
  anywhere called `towns.reground()`, which rebuilt Jerusalén's blocks,
  monuments and streets (~1.3-1.8 s a time, ~600 ms a second orbiting) and
  moved every city symbol (~165 ms). Now the changed tiles' boxes go along
  (scene.ts `groundChanged(state.box)`): only towns whose reach (streets,
  exits, blocks, houses, walls, + 200 m) meets a changed tile are rebuilt;
  one past 30 km from the view is marked inexact and built again when the
  camera comes near (`setFocus`), and the city symbols move only inside the
  boxes. Checked: blocks' heights against `groundAt` at Jerusalén (3,320
  blocks) and Belén (181) identical to the build before.
- Both renderers paid for it (WebGL ~430 ms a second in the town rebuilds),
  WebGPU most. The profiler's own timestamps are not a cost worth counting
  (WebGPU at 1 km 60 fps with or without `?depurar`).
- `?medir` gives `window.mapa` without the profiler (no GPU timestamps).
- A WebGPU page that never got past «Cargando» (no canvas, seen in the
  benchmarks' headless Chrome with frames uncapped, third WebGPU page in one
  browser) now falls back to WebGL after 10 s (scene.ts); the cause (adapter
  or device request) was not confirmed, and the fallback has not been seen
  to fire.

Measured with the benchmarks (below), production build, 1470×745 at 1×,
year 30, 30 s warm-up lap at 12°/s then 10 s orbiting, a fresh headless Chrome
each run (Apple metal-3 adapter), load under 3 at the start of each.
**Held to 60 a second** (what the owner sees on a 60 Hz screen), three runs
each, with the profiler:

| View | Path | fps | mean ms | p95 ms | GPU ms | CPU parts ms |
|---|---|---|---|---|---|---|
| 1 km | WebGL | 60 / 60 / 60 | 16.7 | 16.7-16.8 | 12.5-13.5 | ~7-11 (models 5-9) |
| 1 km | WebGPU | 60 / 60 / 56 | 16.7-17.8 | 16.7-33 | 3.1-3.5 | ~4.5 (render 2.2, models 1.4) |
| street | WebGL | 52 / 60 / 60 | 16.7-19.1 | 16.7-33 | 11.8-12.1 | ~8-15 |
| street | WebGPU | 60 / 60 / 60 | 16.7 | 16.7-16.8 | 2.5-2.7 | ~5 (render 2.9, models 1.6) |

(the one WebGPU run at 56 fps had its CPU parts doubled, another load on the
machine; WebGL's 52 likewise.)

**Not held to 60** (`--uncapped`, no profiler; before = the build before the
fix, served from a copy), mean frame ms by round:

| View | Path | before (2 rounds) | after (3 rounds) | after p95 | LoAF ms/s before → after |
|---|---|---|---|---|---|
| 1 km | WebGL | 8.1 / 8.9 | 12.8 / 9.0 / 10.4 | 25 / 10 / 15 | 7 / 0 → 0 |
| 1 km | WebGPU | 13.9 / 16.7 | 15.0 / 12.9 / 9.3 | 25 / 25 / 12.5 | 562 / 603 → 0 |
| street | WebGL | 13.2 / 11.4 | 8.7 / 8.6 / 11.4 | 11-18 | 48 / 62 → 0-24 |
| street | WebGPU | 14.0 / 18.6 | 14.3 / 13.8 / 11.1 | 22-32 | 574 / 641 → 17-53 |

WebGPU's p95 before was 73-91 ms (the tile paints); after, 12-32. But
uncapped, WebGL is still faster in two rounds of three at both views:
WebGPU's frames are CPU-bound in three's renderer (`render` 4-9 ms against
WebGL's 1-3 ms when not held to 60), while WebGL's are bound by its GPU time.
**Decision: the default stays WebGL** (graphics.ts says why). At 60 Hz it is
a tie, WebGPU on about half the CPU and a quarter of the GPU time; on a
120 Hz screen (the M5 MacBook Pro's ProMotion, if the browser runs the map
at 120) WebGL would hold more frames. To the owner: which refresh rate the
map runs at on the Mac and the iPads decides it. **Next**: three's per-draw
CPU on WebGPU (merge the ~38 terrain chunks; the model draws' per-object
uniforms), the fine stream's swaps at street level (paint in a worker, or a
cache of painted tiles), then `npm run bench:mapa -- --uncapped` again.

#### Benchmarks (npm run bench:mapa, 2026-12-10)

The owner asked for automated benchmarks. scripts/bench-map.mjs serves the
production build (port 3056; `--build`, or `--url` for another server),
starts a fresh headless Chrome for every run (temporary profile,
`--enable-unsafe-webgpu`, muted; over the DevTools protocol with Node's own
WebSocket, no dependency) and runs the scenarios of
scripts/bench-map/scenarios.mjs for webgl and webgpu: Jerusalén 30 E.C. at
1 km and street level, the Mediterranean, Jerusalén 1000 a.E.C.'s courts from
250 m, Babilonia 539, a storm at Jerusalén, a story step (Babilonia 539, step
3), and the year switch -1000 → 30 (longest frame and task) followed by three
rounds of -1943, -1000, 30, -539, 50 (GPU memory and heap per round, for
leaks). Per scenario: fps, frame time mean/p50/p95/p99 and share over 20 ms,
long animation frames with the scripts behind them, the profiler's CPU parts
and GPU ms (`window.mapa.bench()`, panel hidden), draws, triangles, GPU memory,
heap; machine state (load, other 30xx servers, Chrome, GPU adapter). Results
in bench/results/ (git-ignored); bench/baseline.json is committed;
`--compare bench/baseline.json` exits 1 when mean or p95 frame time, the CPU
parts' sum or the GPU time is worse by over 10 % and 0.5 ms. `--uncapped`
lifts the 60 fps cap (both renderers sit at 16.7 ms otherwise),
`--wait-quiet` waits for load under 4.5 (`--quiet`; the owner's own apps keep this Mac at ~2.5-3.3 idle), `--runs N` interleaves rounds (webgl, webgpu, webgl, webgpu… so background load hits both). The
map-test skill says to use it first, and a tab by hand only to look.

First full run (49cd28c, load 1.9-2.9, held to 60; bench/baseline.json): every
scenario at 60 fps on both renderers (WebGPU street 57.5, one stall over
20 ms in 25); GPU ms WebGL / WebGPU: Jerusalén 1 km 12.8 / 3.5, street
11.9 / 2.3, Mediterranean 8.3 / 4.0, 1000 a.E.C. courts 11.6 / 3.9,
Babilonia 11.3 / 3.6, storm 11.4 / 3.1, story 6.3 / 0.7. Year switch
-1000 → 30: longest task 574 ms on WebGL, 1,090 ms on WebGPU. GPU memory
flat over three rounds of years (WebGPU 908 MB each; WebGL 636 geometries,
153 textures each), but the **JS heap grew each round** (WebGL 1.15 → 1.95 →
2.56 GB, WebGPU 2.0 → 2.2 → 2.7 GB, `usedJSHeapSize` without forcing a
collection): found and fixed, see "The heap leak and the phones' memory"
below. Warnings on every page (fixed there too): WebGPU "THREE.TSL: Return statement used in an inline
'Fn()'", WebGL "THREE.Material: parameter 'map' has value of undefined".

#### The heap leak and the phones' memory (2026-12-10)

**The leak** (row 45). Found with heap snapshots in the benchmarks' own
Chrome (scripts/bench-map/heap.mjs, snapshot.mjs; the map-test skill says
how). Between rounds 2 and 5 of the year switch, 277 MB of new ArrayBuffers
stayed alive, all held by three's WebGPU `RenderObject`s of meshes no longer
in the scene: the towns' streets, monuments and walls and the road strips,
rebuilt on every year change. three r187 frees a geometry's GPU buffers on
`geometry.dispose()` (so `renderer.info.memory` stayed flat), but keeps the
render object of each mesh that drew it, with the geometry and its arrays,
in a strong set until the mesh or the material is disposed, and those
materials live as long as the map. A probe confirmed it: render objects of
disposed geometries, created normally while the mesh was drawn, 35 after 8
switches and growing. Fix (webgpu/index.ts `releaseWithGeometry`): a
geometry's dispose also disposes the render objects drawing it, as three
did before; a mesh drawn again gets a new one (its pipeline is cached).
It also covers the streamed ground tiles (one material per level). It hooks
three's private `RenderObjects.createRenderObject` and does nothing if a
later three renames it: the bench's leak threshold is the guard.
After: none left; the 77 MB of new buffers between rounds 2 and 5 are all
live (this year's street mesh, model levels loaded for the first time).
WebGL never leaked: its growth was garbage not yet collected (flat once a
collection is forced). bench:mapa now reads the heap after a forced
collection per round, and `--compare` calls a leak when it grows over 60 MB
from the second round to the last (`--heap-growth`).

JS heap after a forced collection, round by round (year switch, Jerusalén
1 km; production build, before = d382368):

| Renderer | before | after |
|---|---|---|
| WebGPU | 1047 → 1205 → 1286 → 1364 MB | 909 → 1233 → 1070 → 1128 MB (load 8; heap.mjs on a quiet run: 800 → 837 → 837 → 838) |
| WebGL | 877 → 1083 → 1084 → 1084 MB | 876 → 1092 → 1087 → 1085 MB |

**The warnings** on every page are gone (bench `errors` empty on both
renderers): TSL `If` bodies written as expressions (`() => x.assign(y)`)
returned the assign node, which three turned into a commented-out
`return` with a warning (the assignment itself was made, so nothing looked
different): blocks.ts, ground.ts, models.ts now use block bodies. The
ground cover's material got `map: undefined` (now null).

**Phones and tablets** (owner, 2026-12-10: the iPhone 17 reloaded the page
when the timeline moved: iOS kills a tab past a memory limit Apple doesn't
publish, thought to be ~1.5-2 GB; not measured here).
- **memory.ts**: a "low" budget on iOS and Android, where
  `navigator.deviceMemory` is 4 GB or less, and on small screens;
  `?memoria=baja` / `?memoria=normal` choose it by hand (bench:
  `--memoria baja`). It lowers: ground tiles kept and how far they load
  (fine 64 → 24, ultra 40 → 16), the plans kept by year (8 → 2), people in
  a town (600 → 160), trees near and far (6000 → 2500), particles (6000 →
  2500) and rain or snow (× 0.4), the ground detail pictures (512 → 256),
  model cards (128 → 64 a view), the fields' mask (2048 → 1024 texels over
  the same span), the crops' 3D patch (46 → 33 m, same density), shadow
  maps (≤ 1024); only the towns standing now are kept; towns past 15 km are
  built without their walls (their geometry and relief were ~175 MB: every
  walled town on the map) and again with them once the camera is within
  14 km of the walls' middle (a margin, so a town on the edge isn't rebuilt
  over and over), and at once for a story that brings them down (Jericó,
  checked: the same fall as on the normal budget). The WebGPU ground read
  the fields' mask at a fixed 2048 texels: now at its own size. Looked at
  from above Jerusalén on both renderers: as on the normal budget.
  **Note for the owner**: the rule puts the M4 iPads on the low budget too
  (their Safari tabs have the same kind of limit); `?memoria=normal` gives
  them the full one, and the rule is one line if they should have it.
  Not lowered: the place names' atlas (4096 × 2048): when full it starts
  again, so a smaller one would repaint the names over and over.
- **The timeline dragged** (towns.ts `setYear`): years coming within
  300 ms of each other wait for the slider to rest (at most 1.5 s while it
  keeps moving), and a rebuild under way for a year already gone is
  dropped. `flush()` (stories, ?depurar) builds at once. Before, ten years
  scrubbed through started ten rebuilds, each holding the last one's towns.
- bench:mapa `arrastre`: 10 years in 2 s at Jerusalén 1 km, peak JS heap
  (not collected: what the tab must hold) and GPU memory, sampled every
  100 ms.

Peaks (quiet machine for "low"; normal runs at load 8-20):

| Build, budget | Renderer | heap after a collection (year rounds) | drag: heap → peak → after | GPU memory |
|---|---|---|---|---|
| before, normal | WebGPU | 1205 → 1364 MB (growing) | 1273 → 1539 → 1292 MB | 771-915 MB |
| before, normal | WebGL | 1083-1084 MB | 1228 → 1473 → 1072 MB | (not reported) |
| after, normal | WebGPU | 1070-1233 MB (flat) | 942 → 1205 → 1015 MB | 774-915 MB |
| after, normal | WebGL | 1085-1092 MB | 1102 → 1285 → 697 MB | |
| after, low | WebGPU | 498 → 498 → 498 MB | 862 → 1057 → 1040 MB | 530-642 MB |
| after, low | WebGL | 449 → 451 MB | 648 → 810 → 444 MB | |

At Jerusalén 1 km the low budget holds ~500 MB of JS heap (collected) and
~560-640 MB of GPU memory on WebGPU: ~1.1 GB, not yet "well under 1 GB";
a drag still peaks at ~1.06 GB of heap (garbage not yet collected) plus
~530 MB of GPU memory, so the phone's limit may still be near. The old
year's towns are not freed before the new ones are built (they stay drawn
until the new ones are ready): with the settle wait a drag builds once, but
that once still holds both. Nothing was run on an iPhone. **Still to do**: the GPU side is now the larger
part, 439 MB of it textures (321 textures, 84 render targets; most sit in
node materials, so a scene walk can't name them yet: the next step is to
list them from three's `Textures` data); then the crowds (39 MB a town
built), the towns' `surfaceAt` grids (19 MB) and the terrain's own
geometries (42 MB). Not checked on a real iPhone (only `?memoria=baja` on
the Mac).

#### WebGPU per-draw CPU (2026-12-10)

Measured inside three's `_renderObjectDirect` (uncapped, quiet machine,
production build, Jerusalén 30 E.C. orbiting): `render` 3.5 ms a frame at
1 km and 5.1-5.5 ms at street level, by kind of object (µs a draw, then its
phases):
- **terrain**: 21 draws at 1 km, 41 at street; 24-27 µs each (1.0-1.1 ms):
  half of it the per-object update of its pictures (`userData.ground`,
  ~8 µs nodes + ~8 µs bindings);
- **models**: ~55 draws, 17-35 µs each (~1.5 ms), likewise their per-object
  uniforms (listBase, local, localNormal, localInverse);
- **the sea**: ~220-250 µs a draw, 165 of them regenerating the FFT wave
  textures' mipmaps (`generateMipmaps`, every frame, needed for the far
  water's filtering: left);
- **particles** (vfx.ts): ~160 µs a draw sending the whole 6,000-particle
  pool each frame. **Fixed**: only the live particles go, nothing when
  there are none (74 µs with Jerusalén's smoke alive).
- The sea's, the stars', the birds' and the names' per-render uniforms
  moved to the render group, as common.ts's `shared` does (no measurable
  change).

Uncapped (`--uncapped --no-profiler`), interleaved, mean frame ms (fps):

| View | Renderer | before (3 rounds) | after (3 rounds) |
|---|---|---|---|
| 1 km | WebGPU | 14.9 / 14.7 / 13.5 (67-74 fps) | 14.8 / 14.6 / 15.1 (66-69 fps) |
| 1 km | WebGL | 16.7 ×3 (held at 60) | 16.7 ×3 (held at 60) |
| street | WebGPU | 18.4 / 17.9 / 17.1 | 18.9 / 18.7 / 13.8 |
| street | WebGL | 20.6 / 19.7 / 19.1 | 18.7 / 19.7 / 13.1 |

All noisy (load 4-13: another agent's Chrome on the same GPU and a
Playwright job), so no change can be read from it: the gain measured inside
three (~0.1-0.2 ms a frame from the particles) is below this noise. WebGL
read 16.7 ms even uncapped at 1 km in these runs (the headless Chrome held
it to the display; it did not on 2026-12-10 morning's runs). The baseline
(bench/baseline.json) was not updated.

Full bench on the final code (adc1cc5 / 772aab0, 2026-12-10 23:07-23:45): load 27-72 all along (a VM, another agent's Chrome at 150 % CPU), so `--compare` flagged every scenario's CPU parts (2-3× on both renderers, WebGL too, with GPU times lower: contention, not the code); no page errors or warnings in any scenario on either renderer, normal or low budget (the sea, the storm and the story included); the leak check flat (WebGL 855 → 854 → 855, WebGPU 1103 → 1102 → 1101 MB after a collection). Low budget, same run: WebGPU 519 → 542 → 451 → 520 MB, WebGL 466 → 482 → 488 → 535 MB (noisy; on the quiet run before, 449 → 451): to watch. The baseline was not updated.

Not done, by size of the measured gain: merging the terrain's pieces (a
texture array or atlas for the tiles' pictures, one geometry or an indirect
draw per level) would save at most ~0.8 ms of the ~1.1 ms at street level,
but must keep the per-piece LOD, the ridge hiding (`occluded`),
`drawnGround`, the pads' edits and the shadow twins: a day's work, left
for now. The models' per-part uniforms could move into a storage buffer
indexed per draw (~0.5 ms). The fine tiles' swaps at street level were not
looked at again.

#### The performance assessment (2026-12-10)

The owner asked for a full assessment ("the richer look, but definitely
needs more optimization"), then for every technique found to be
implemented. The plan, numbers and work packages are in
`plans/performance-assessment.md`. Package 0, the freezes right after
loading and on first use, goes first. The tools are in
`scripts/bench-map/perf/`.

- **The WebGPU GPU times above are a quarter of what the timestamps say.**
  three's `resolveTimestampsAsync` returns the last frame's time, and
  profiler.ts divided it by the ~4 frames since its last read (fixed).
  On Apple GPUs the per-pass timestamps overlap: a 91×46 bloom pass reads
  2.5 ms. So the sum is an upper bound, not a cost. Effects are priced by
  frame-time ablation from now on.
- Fixed with it:
  - the model cards' bakes share one depth texture: −121 MB of GPU memory
    at Jerusalén;
  - hashed models, tiles and music are served `immutable`, and the service
    worker serves models from its copy first;
  - the sea's FFT is skipped while no water is in view.
- **Package 0, the freezes (2026-12-11).** The owner saw them on the
  iPhone 17. Its tables, before and after, are in the assessment file.
  - **The bench:**
    - `npm run bench:mapa` now runs the performance tools: `--first-minute`,
      `--hitch`, `--probe`, `--load`, `--ablate`.
    - `--phone` is a proxy for the iPhone: 402×874 at 3×, `?memoria=baja`,
      the CPU slowed 4×.
    - Every scenario waits for the map to settle before it is measured.
    - Only one bench runs on the machine at a time, under a lock
      (guard.mjs). Its Chrome and its server die with it, and an orphaned
      Chrome is cleared at the next start.
    - The baseline was saved again (the old one predated the profiler fix).
  - **One frame budget for the building work** (frameWork.ts). The
    builders run as generators, a few milliseconds at a time after each
    frame:
    - the towns, whose new year shows in one swap;
    - the reground after finer ground arrives;
    - the card bakes, a row of views at a time;
    - the road masks.
  - **The storm's freeze was the sky.** Each new environment probe was a
    new texture, and three rebuilt every material's nodes for it, every
    second while clouds were out. The probe now redraws into its own
    target. A storm went from 316 new pipelines to 11.
  - **A storm's fog no longer makes the tiles reload.** Tiles stream for
    the clear-weather view.
  - **Pipelines are compiled before the first picture.** This uses
    `compileAsync`, for the scene pass's own target and outputs, with
    frames held meanwhile; «Preparando el mapa…» shows while it runs. When
    the map is idle, the weather layers and the effects' gated passes are
    compiled too.
  - **The ground's photos and height files are read in a worker.** It is
    built from a Blob, because the bundled worker never started. That may
    also be true of masonry.worker.ts: still to check.
  - **Phones** start with SMAA instead of TRAA, and without the shimmer.
- **Package 2, ground and roads (2026-12-11)**, details under the package in
  the assessment:
  - The road mask is drawn by the GPU into one two-channel texture: 41 MB
    instead of 100 MB, and no canvas redraw or upload at a year change.
  - The ground's normals are RG8. The painted relief shade is worked out
    in the shader from the normal.
  - The label atlas has no mips on Retina screens.
  - The ground's WebGPU shader samples 12 textures instead of 13, so three
    shadow cascades fit WebGPU's default limit of 16.
  - Streamed tiles' painted pictures are kept in IndexedDB
    (tileCache.ts). Going back to a place, or reloading the page, builds
    only the tiles' meshes: 37 of 40 tiles came from the cache at street
    level.
  - The terrain pieces can be merged per level, one BatchedMesh for each
    map and streamed level (terrainBatch.ts). It is behind
    `?terreno=lotes` on WebGPU. It saved draws and CPU but set aside
    +420 MB of buffers (every level of every slot). Since 2026-12-11 only
    the level each piece draws is in the batch (geometries kept by level
    and handed between pieces): at street level on the Mac 103 MB less than
    the pieces, fewer draws and less CPU. `?terreno=mapas` batches only the
    wide and detailed maps, and is the default on WebGPU now (within the
    pieces' memory, fewer draws); `?terreno=lotes` still takes more
    memory at 1 km (texture arrays for every slot, 32-bit indices).
    It draws the same as the pieces.
- **Package 4, frame loop, labels and loading (2026-12-11)**, with package
  0's leftovers; the tables are in the assessment:
  - The page's first load lost `people.json`, `voice-clips.json`,
    `territories.json` and three.js: 266 kB of JS brotli instead of 500.
    The genealogy's people come after the first picture; the voice list
    with the first line (a line spoken before waits for it, so it still
    plays its recording); the territories with the scene.
  - The first view's files (terrain.json, the coarse heights and photos)
    are preloaded from the page's head; the scene's and the WebGPU chunks
    are asked for at once.
  - The ground is painted in a worker (terrainPaint.worker.ts): the coarse
    maps at load and every streamed fine tile, which the stories' and the
    flights' arrivals painted several at a time in one long frame. It is
    started from a Blob (bundledWorker.ts, package 3's way): the bundler's
    own shared worker entry ran masonry's worker in its place, which never
    answered. `scene.debug().paint` says where the ground was painted.
  - The place names are placed again only when something about them
    changed; the borders and the far towns' symbols of a new year are
    built in budgeted steps; a model's new draws have their pipelines made
    before they first show, when the view is still.
  - Idle frames: with nothing moving for 1.5 s the map draws at most 60
    pictures a second, 30 when only the far water and clouds move.
  - The next story step's tiles and characters are fetched ahead.
  - Masonry's bundled worker does run (checked).
  - The journeys' lines blend on the GPU instead of mixing with a
    mipmapped copy of the frame (a full-screen copy a frame); the offline
    save follows the chunks to any depth (the workers' chunks were
    missed); the ground lookups walk arrays; the batched ground has a
    zero normal, so three no longer warns per pipeline.
  - Left: the hills test (#17) is in package 2's terrainBatch.ts now; the
    five render() calls a frame (#12c) are the post chain's passes
    (package 5); Gabaón's and the Éxodo's camp is laid out at once when a
    step starts (camp.ts, ~0.45 s on the Mac: for the content agent).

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

### The battle for Gabaón (2026-12-10)

Research: `~/trivia-research-cache/research/stories/gabaon.md` and its
folder (TNM Josué 10; Perspicacia «Gabaón», «Ayalón», «Bet-horón», «Azeqá»,
«Maquedá»). The Bible gives no year: the steps say "hacia 1473 a.E.C." with
the note that it was after Jericó and Hai.
- **Places added:** Gabaón (el-Jib, city), Valle de Ayalón and Subida de
  Bet-Horón (natural: no town drawn), Azecá (Tell Zakariyeh), Maquedá
  (probable: Khirbet el-Kheishum, ~4 km NNE of Azecá).
- **gabaon.ts**, effect `{ type: "gabaon", phase }` (siege, march, rout,
  hail, sun, cave), each step with `scene.scale` (1, 6, 2, 3, 2, 1). Every
  frame is a function of t; only particles and sounds need playing. Armies
  of 250 Amorites and 200 Israelites (soldier-canaan, soldier-israel), the
  kings' five camps of goat-hair tents, torches (fire particles) on the
  night march, the Guilgal camp shown on the first two steps (camp.ts).
  The fallen topple (`tilt`, no fall clip yet); no Israelite falls (Josué
  10:21). The flight is told fast while the camera is wide and slow while
  it is close. The figures stand on the ground as drawn (`standAt` in the
  story context: a chunk can stand metres above the samples).
- **Hail:** vfx kind `hail` (solid pale stones, ~3,000 alive), dust where
  they strike, a bank of dark clouds over the fleeing army only and a
  little gloom; Israel follows 1.4 km behind, out of it.
- **Sun and moon:** `setCelestialOverride` holds the sun at the hour whose
  bearing, seen from Josué's place below Bet-Horón Baja, is Gabaón's (about
  9:40, ~44° up), the moon low over the valley of Ayalón (Perspicacia
  «Ayalón»: Josué was probably near that plain), shown by day; the sun stays
  there through the cave step. A line on screen counts the hours passing
  ("Han pasado N horas y el sol sigue sobre Gabaón") while the pursuit goes on.
- **Shots** in journeys.json (new subjects `@israel @amorites @josue @sun
  @moon @cave @kings`); music `pursuit`, `battle`, `miracle` (hail; Josué's
  words), `triumph` (the cave closed); sounds `battle` and `hail` (new,
  220 credits), `warCry`, `march`.
- **Illustration, not from the Bible:** numbers of men, tents, torches, the
  routes between the named places, the clouds, Josué's exact place, the
  cave's look.
- **Falls** (2026-12-11): a man who falls plays his model's `fall-back` or
  `fall-front` clip from the second he falls (`ModelInstance.clip`, on the
  story clock), so seeking stands him up again; the toppling (`tilt`) is
  kept only for models without fall clips. The camera's subjects and the
  dust skip the fallen either way. Checked at the hail step, second 9: 80 of
  the 250 Amorites playing a fall on ?webgpu.
- **The kings brought out** (2026-12-11, phase `kings`, 17 s, step 7,
  Josué 10:22-27): the stones rolled away from the cave's mouth, the five
  kings led out to stand before Josué with his men in a half ring, Josué
  turning to his men (10:25), the kings led aside and out of sight before
  the evening (the executions and the stakes of 10:26 are not shown, only
  said in the text), and the stones rolled back as the sky goes to sunset
  (16:00 to 18:00). Shots: the knoll from the plain, the stones, the kings
  from in front with the cave behind, Josué, a crane up into the dusk.
  Music `stillness`, then `sacred`. Its narration line is new (recorded with
  the weather stories' lines).
- **Seen** (2026-12-11, free camera after `seek` with
  `scene.debug().cinema.release("inPlace")`): a fallen Amorite close up
  lies in his `fall-front` pose on the ground; the kings step at 7, 10 and
  14 s (the kings out of the cave, Josué turned to his men, the crane into
  the dusk). A rolled-away stone hung in the air beside the cave (placed on
  the drawn chunk's height, metres above the samples by the knoll): now on
  the ground's samples. Left: the kings come out with the Canaanite
  soldier's sword and shield (the only rigged Canaanite model); an unarmed
  royal model would need Meshy (~6 credits with its rig and walk).
- **Babilonia by day** (2026-12-11): the Persian soldier (rigged with a walk
  the pass before) seen close in Ciro's camp at the diversion step,
  standing with his spear; his walk itself not caught in a still.
  Caught (2026-12-11): the 96 in the riverbed at «Por el cauce del río»,
  seeked to 6, 6.25 and 6.5 s with the camera following one soldier: arms,
  spear and torso swing between the stills as he moves on (his legs are
  under the water to the thighs, as the step says), so the walk plays.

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
- Known: fields depend on which ground tiles were loaded when a town was
  laid out (heights from the mesh); the woods round Nazaret stay thin (the
  photo is brown there, moisture ~0.3); Edén keeps creation.ts's own trees.

### The fall of Babilonia (2026-12-10)

Owner: "I'd like to see the conquest of Babilonia by the Persians." Research
in `~/trivia-research-cache/research/stories/babilonia-539.md` (Perspicacia
«Babilonia», «Belsasar», «Ciro», «Darío», «Nabonido», «Mené»; Profecía de
Daniel cap. 7; Profecía de Isaías II on Isaías 45; La Atalaya 1/11/2011;
¡Despertad! on Ciro and on bridges; the TNM chapters).

- **Settled.** The night of 5 to 6 October 539 a.E.C. (16 Tisri); Ciro
  entered 17 days later. Nabonido away in Borsipa, Belsasar co-regent. The
  river turned upstream into a canal and a marsh (Heródoto, as Perspicacia
  quotes him); the troops in along the bed at mid-thigh, in by the open gates
  on the quay (Isaías 45:1); "MENÉ, MENÉ, TEQUEL y PARSÍN" (TNM). Darío's
  identity is left open, as Perspicacia leaves it (not equated with Gobrias).
  The moon: a day or so past full (inferred from the calendar).
- **The town** (`plans/research/babilonia/build.mjs` → `babilonia.json` →
  `scripts/build-towns.mjs` → towns.json, era 625-520 a.E.C.): the
  publications give the walls' measures, the moat, the eight gates, the
  quays and river gates, the Vía Procesional, the Ishtar gate, the palace,
  the summer palace, a ziggurat over 70 m and the bridge, but no plan; the
  layout is the excavated one placed in metres from the Etemenanki, so every
  position is a modelling choice. Inner city on both banks (about 470 ha),
  the double wall (both lines drawn at 6.5 m), the moat, Nabucodonosor's
  outer wall east of the river, Nabonido's river wall with three gates onto
  the quay, the palace and its court (where the hall stands), the Vía
  Procesional, the Ishtar gate (the Meshy model `ishtar-gate` where
  sites.json puts it), the Etemenanki (the ziggurat model fitted to 91 m and
  72 m), Esagila, the summer palace. towns.ts: a river through a town
  (`era.river`, cityRiver.ts) is water for houses, streets and walls, except
  on the bridge; such a town plans its streets on coarser cells and packs up
  to 2,400 houses. Built in about 1 s.
- **The river** (babylon.ts, `createBabylonRiver`): the ground there has a
  sample every 2 km or so, so the river is drawn on its own, raised between
  levees (brick quays in the city), its water at one level the story sets;
  the moat with brick rims, the bridge (piers and a timber deck), the canal
  and marsh of the diversion (shown only once dug). Above the canal's mouth
  the river keeps its level. Farmland keeps off the river, moat, canal, marsh
  and the camps (`keepOut`).
- **The story** (journey `babilonia-539`, effect `{ type: "babylon", stage }`,
  babylon.ts `createBabylon`): secure (dusk), siege (camps, the canal fills,
  the water falls), feast (the hall at real size lit from inside, the
  vessels, the Aramaic letters appearing right to left on the plaster
  opposite the lampstand; no hand), writing (the wise men, Daniel comes in,
  the words in the TNM's spelling appear under the letters), wade (96
  Persian soldiers down the riverbed and in by the palace's river gate),
  taken (into the court and the streets, the hall goes dark; no fighting
  shown), dawn (Darío; Persians at the palace and the Vía Procesional), then
  the return to Jerusalén in 537 (an ordinary travelling step). The sky is
  held at each stage's hours with the moon of 16 Tisri; the river's level,
  the sky and everyone are a function of the stage and t, so seeking any
  step shows the same frame. Music by `scene.music` (pursuit; silence then
  sacred as the writing comes; battle then triumph; stillness at dawn).
  Played through on the build (port 3036): every cue on its second, step 1
  restores the full river and the afternoon, the sky back to normal after.
  On `?webgpu` the river, hall and letters draw (the towns themselves aren't
  on WebGPU yet). The siege is by day into dusk, so the water is seen falling.
- **2026-12-11:** the Persian soldier rigged and given a walk (Meshy
  check 1 + rig 5 credits, the rig's own walk, the idle made in the bake,
  his spear held rigid; re-baked and imported), so the 96 in the riverbed
  and the guards walk instead of gliding; the great buildings drawn in code
  in Mesopotamia and Egypt (palace, courts, Esagila, the summer palace) are
  now brick (monuments.ts reads each building's era style in towns.json:
  fired brick in Mesopotamia, mud brick in Egypt), the stone tones turned
  to brick, wood and gold kept. The ziggurat and the Ishtar gate are Meshy
  models and keep their own colours.
- **Left:** sounds of the feast, wading and a gate
  (only existing sounds are used: crowd, march, fire); Persian soldiers have
  no fall clips; the hall's people are generic models (no Belsasar
  or Daniel model); info cards for the new buildings; the Hanging Gardens;
  the town's walkers cross the bridge's street at ground level, under the
  deck; the existing event «Decreto de Ciro» (537, at Babilonia) stands
  beside the journey's last step.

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
- **For the owner to review:** the card texts in `scripts/territories/content.mjs`
  (54 territories), the years above (Babilonia from 632, B9 dates it 607), the
  colours.

## Map UI (row 51, 2026-12-10)

The owner's screenshot (2576×1300) showed the VIAJES row, two columns of
about 15 toolbar buttons, the ?depurar profiler and the timeline covering
half the map. Rethought so the map comes first and everything stays one or
two taps away. BibleMap.tsx holds the state; each part is its own file.

- **Zones** (nothing is placed by magic offsets any more): top left the
  slim bar, then who is followed and a story's card; top right the toolbar,
  under it the profiler, at its bottom a place's card; bottom the timeline.
  The root sets `--dock` (the timeline's room) and every column ends above it.
- **Top bar** (MapTopBar.tsx): home, «Mapa bíblico», the place search as an
  icon that opens into a field, «Historias» (H), and «⋮» with Genealogía and
  Inicio. The games' bar (GameNav) is off on /estudio/mapa only.
- **Historias** (StoriesPanel.tsx, stories.ts): every journey as a card
  (colour, title, steps, about how long, "Ur → Hebrón · 1950–1843 a.E.C."),
  grouped by period (Creación, Patriarcas, Egipto y Éxodo, Conquista, Reyes,
  Exilio y regreso, Jesús, Apóstoles) from the first step's year, with a
  search over titles, people, steps and places. journeys.json has no period
  or summary: both come from the steps, so new stories file themselves. An
  empty period (Reyes, for now) isn't listed. The duration is an estimate
  (each step's reading time, at least 9 s, plus the pause; Abrahán measured at about 10 s a step). A drawer on the
  left on wide screens, a bottom sheet under 900 px (an iPad held upright).
  Opened from a place («Historias de este lugar», a place card's «N historias
  pasan por aquí») it lists only the stories through there.
- **Story player** (StoryPlayer.tsx): with a story open only its card shows:
  step title, place and year, text, refs, a dot per step (each jumps), back,
  play/pause, «Siguiente paso», Cine, «⋯» (brings back the bar, toolbar and
  timeline) and ✕ (Esc). The Inspector's card moves to the right meanwhile.
  Cine works as before (`.filming` hides every panel); the card's film
  button and C toggle it.
- **Toolbar** (MapToolbar.tsx): five 44 px buttons, each with a popover
  beside it, one at a time, a tap elsewhere or Esc closes it, placed so it
  ends above the timeline (a tall one moves up and scrolls only on a short
  screen); a bottom sheet under 640 px.
  - Cámara: Acercar, Alejar, Ver todo (0), Pantalla completa (F), Cine (C),
    Caminar, «Tomar la cámara» while a story films.
  - Capas: Territorios (T), Lugares, Rutas de los viajes, ¿Qué es esto? (Q),
    Personas, Animación. Lugares, Rutas and Personas are session-only (not
    saved). Personas (2026-12-11) filters the copies sent to the model layer
    (scene.ts `setPeople`, a marked hook): moving people and animals go,
    a story's stay; the countryside's crews stop being chosen.
  - Hora y clima: the hour slider, presets, «El tiempo pasa»; a marked slot
    for WeatherControls (row 50).
  - Sonido: Narrador, Música, Sonidos del lugar (ambience.ts follows the
    games' sound-effects setting).
  - Ajustes: the Gráficos panel and «Sobre este mapa» (the sources).
- **Timeline** (Timeline.tsx): one line (back, play, next, the year, the
  era chips on wide screens, the slider, Hoy). Hovered, focused, dragged or
  tapped it opens: what happens now above, a tick per event and the scale's
  years (only those that fit) below, the eras on narrow screens. In full
  screen it slides away after 3.5 s without a touch, move or key.
- **Context menu** (ContextMenu.tsx): right click without dragging (a right
  drag still turns the map) or a 650 ms long press (longer than
  inspect.ts's 600 ms tap, so lifting the finger doesn't open a card too):
  «¿Qué es esto?» (the card of what is there, or the names of everything in
  view), «Caminar aquí», «Historias de <place>» (the nearest place standing
  that year, within ~25 km; «Qué pasó en <place>» when no story passes),
  «Ver en la genealogía» when what is there links to a person. Off while
  walking, filming in Cine and in Hoy. The fixed «¿Qué es esto?» button is
  gone; its names are in Capas, the menu and Q, and the legend has «Quitar
  nombres».
- **Scene APIs** added for it (UI only): `scene.groundPoint(x, y)` (a ray
  marched over the height field), `scene.walk(true, { lat, lon })`,
  `inspect.peekAt(x, y)` and `inspect.tapAt(x, y)`.
- **Profiler**: BibleMap moves its `<pre>` out of the stage into a slot
  under the toolbar (10 px type), hidden while a popover is open, so it is
  never under or over a panel.
- **Keys**: ← → and space always (their buttons are on the timeline or the
  story card); + − 0 F C T Q H whenever the map shows (their buttons are one
  tap away in a popover or the bar); Esc closes one thing, nearest first:
  the menu, a popover, Historias, (walking: the scene's own), the shots, the
  Inspector's card, the place, the names, the story. BibleMap owns all the
  keys; the Inspector no longer listens, so one Esc never closes two things.
- **iPad**: every control 44 px, the bar and toolbar fit 820 px upright;
  Historias is a sheet there; a long press opens the menu; the stage turns
  off the iOS callout and text selection.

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
  (Jon 4:8).

### Post-processing (2026-12-10, row 46)

WebGPU only (webgpu/post.ts); WebGL draws as before. One `RenderPipeline`
over a single scene pass; when no effect has anything to do the frame goes
straight to the screen as before (`post.render()` returns false).

- **The chain**, in linear light: the scene pass (colour, depth and a glow
  mask; no MSAA) → GTAO (the old ao.ts, folded in, same switch and
  distances) → TRAA → heat shimmer → depth of field or motion blur → light
  shafts and glow added → `renderOutput` (to sRGB; `outputColorTransform`
  off) → the grade's LUT → SMAA or FXAA → vignette and grain → the place
  names laid over it.
- **One layout for the whole visit.** Every scene material is compiled for
  the render target it draws into; changing the pass's attachments would
  build them all again. So the pass (colour, depth, glow) never changes;
  the panel's switches rebuild only the effects after it, and the
  contextual effects (Cine, shafts, glow, shimmer) are gated: uniforms pick
  them in the final quad (branches on uniforms only) and the effects with
  passes of their own skip them when idle (`gate()` wraps their
  `updateBefore`; RTTs use `autoUpdate`). Entering Cine builds nothing.
- **Glow (bloom)**: three's BloomNode over the colour times the glow mask,
  never over the colour alone: sunlit limestone is as bright as a flame here
  (no tone mapping; sun 1.6 + sky 1.4), so a luminance threshold could not
  keep daylight stone from glowing. The mask is an 8-bit attachment written
  by a node decided per material when it compiles (`GlowMask`): 1 for
  additive blending (vfx fire, sparks, lava, the camps' hearths, the feast
  hall's lamp flames, the lightning bolt), `userData.glow` where a material
  says so (the feast hall's windows 0.8), `userData.glowNode` for the sky
  dome (only the sun's disc and a thin ring). The sun's ~80 is held to 8
  before the blur. The bloom passes run only when something may glow: at
  night (dark > 0.15), with the sun on screen and no grey cover, during a
  lightning flash, or while filming a story; it fades in and out over a few
  frames.
- **Anti-aliasing** («Suavizado»: Temporal / SMAA / FXAA / No): TRAA by
  default. Three's `velocity` node compares each vertex with
  `positionPrevious`, which only Instance, Skinning and Batch rewrite: every
  material that places its own vertices (`positionNode`: the compute-placed
  models, grass, cover, water, rain, labels, sprites) would get a motion
  vector from the raw geometry, wrong even at rest. So the motion vectors
  come from the depth: a small pass rebuilds each pixel's point with the
  jittered inverse projection and projects it with this frame's and the last
  frame's unjittered camera (camera-relative matrices, so no float trouble
  at map scale). Checked at rest: zero everywhere (`post.show("velocity")`).
  Exact for everything that stands still (nearly all the map); walkers,
  waves and rain have no motion of their own in it and lean on TRAA's
  variance clipping. TRAA's reversed-depth handling was read in TAAUtils
  (current depth flipped, previous depth rebuilt through the inverse
  projection: consistent). Rendering on demand: after the camera stops, 24
  more frames are asked for (`wantsFrame`) so the history settles, then the
  map is still and costs nothing. SMAA and FXAA run on display colours
  (after the grade), each with a copy of the picture first.
- **Colour grade** («Color»): five moods written as functions of a display
  colour (warm afternoon, golden hour, cool night, grey storm or overcast,
  dust haze: white balance, saturation, contrast, split toning, lifted
  blacks), mixed by weights into one 32³ LUT on the CPU (Data3DTexture,
  rebaked at most every 250 ms when a weight moves by 0.01; ~1 ms), read
  by three's `lut3D`. Weights (`moodWeights`): the night by sky.ts's dark,
  golden by its gold (low sun, not under cover), storm by the grey cover
  (a story's or the weather's), rain and thunder, dust by the east wind's
  haze and dust, warm by the afternoon hours; never more than 1 in all, so
  some of the plain picture stays. sky.ts exports `skyMood` (dark, gold,
  cover, haze, hour) from its `apply()`. Story overrides come through the
  sky and the weather the stories already set (night, cover, storm, dust):
  a story effect for a mood of its own is not added.
- **Cine effects** («Efectos de cine», only while shots direct the camera or
  Cine is on): three's DepthOfFieldNode on the scene's view z, focused on
  the distance to the controls' target (cinema.ts puts it on the shot's
  subject), in focus over 60 % of that distance (at least 15 m), bokeh 2.2;
  a soft vignette and a fine grain (darker parts grainier); motion blur
  along the depth-derived vectors, 8 taps, only on fast camera moves
  (turning over ~40°/s or travelling over 1.5 view distances a second),
  instead of the DOF on those frames. They fade in over a few frames.
- **Light shafts** («Rayos de luz», written here): from each pixel at half
  resolution, 28 steps toward the sun's place on screen, gathering the
  bright sky (depth at the far plane, luminance over 0.35, near the sun) that
  shows through the gaps of the land, the walls and the dome's clouds, each
  step weaker; added in the sun's colour. Strength: the sun up and within
  ~1.8 screens, 0.25 + 0.75 golden hour + 0.7 haze, dust or mist, less under
  cover, none at night; the pass is skipped at 0.
- **Heat shimmer** («Calima», written here): in the final quad, pixels of
  land 60-600 m and more away, near the horizon, sampled a few pixels off
  along two crossing sine waves rising with time. Strength: midday sun
  (height 0.5-0.8), hot air (24-33 °C from weather.ts's temperature, so the
  Négueb, the Arabá, Egypt and summer), dry, clear, and the camera within a
  few km of the ground.
- **The place names** are drawn in a small pass of their own (an overlay
  scene, clear background) and laid over the finished picture in display
  colours: never graded, glowing, blurred or jittered. (A second render
  straight to the canvas after the pipeline did not work: the canvas's
  multisampled buffer was resolved over the pipeline's picture.)
- **Natural effects outside the pipeline**: caustics on the bed of the
  shallows in the WebGPU water (three wavy line sets a third of a turn
  apart, the brightest kept, bent by the waves' slope; only in the first
  couple of metres of water, close in, under a shining sun; skipped by a
  branch elsewhere); fire that licks and flickers per particle (its spin is
  its seed), white-hot at the root and redder at the tip, 1.3× brighter so
  the glow takes it; smoke and dust puffs that turn slowly as they rise.
- **Not done**: raymarched volumetric clouds for the storm cells (the
  dome's clouds and the cloud layers stand in; a raymarch at quarter
  resolution inside the storm cell's circle, `weatherUniforms.wCell`, would
  be the place to start, with its own switch); a story effect for a grade of
  its own; motion vectors for things that move on their own (walkers,
  waves): would need a previous-position node in each `positionNode`
  material.
- **Gráficos** («Postproceso»): Brillo, Suavizado, Color, Efectos de cine,
  Rayos de luz, Calima; live (no reload). URL: `?post=0` (all off),
  `?brillo=0|1`, `?suavizado=traa|smaa|fxaa|no`, `?color=0|1`,
  `?efectos=0|1`, `?rayos=0|1`, `?calima=0|1`; the panel drops them on a
  reload (`GRAPHICS_PARAMS`). `?depurar`: `scene.debug().post` (`.debug()`
  for the weights and gates, `.show("color" | "glow" | "velocity" | null)`,
  `.setSettings`), `.ao.enabled` as before.
- **Benchmarks**: `npm run bench:mapa -- --params "post=0"` (any URL
  parameters) and `--nitidez 2`.
- **Measured** (production build, WebGPU, 1470×745 at 1×; the machine was
  swamped all evening: load 8-25, once 168, other agents' builds and map
  tabs, so only a guide). bench:mapa `--uncapped --no-profiler`, `post=0`
  against the defaults, alternating, one run each: Jerusalén 1 km 58 / 52.9
  fps off against 59.8 / 53.4 on; street 13.6 / 16.9 off against 15.7 /
  18.3 on (the street runs were stalled by the load, p95 145-212 ms in
  both). No sign that the defaults are slower: the pass drops the canvas's
  4× MSAA, which pays for TRAA. GPU memory +50 MB with the defaults (the
  pass's targets, TRAA's history, the bloom chain). **Apple's timestamps
  can't price the effects**: each extra pass adds about 1 ms to the
  profiler's GPU figure (bloom's 12 passes read ~5-7 ms, TRAA ~3, FXAA ~2),
  far beyond what they draw (a full-screen pass at this size is ~0.1 ms of
  work), as the plan already found for the shadow passes; and a burst test
  in the page (24 frames back to back, then `onSubmittedWorkDone`) put
  pipeline-with-TRAA frames at or below the direct MSAA frames (8.5 against
  10-13 ms with the scene, ±3 ms noise). bench/baseline.json is not
  changed: the defaults were not measured on a quiet machine. **To do**: a
  quiet-machine run, `--runs 3 --compare bench/baseline.json` with and
  without `--params post=0`, and each effect alone (`--params
  "post=0&brillo=1"`, …) by frame time.
- **Seen** (screens in the agent's scratchpad, not in the repo): Jerusalén
  street at 17:24 and the city at sunset from 1 km (warmer, the sun's glow,
  edges smoothed by TRAA), the Négueb by Beer-seba at midday in Ab (the
  horizon swims), Gabaón step 4 (grey storm grade, the bolt glowing,
  vignette and depth of field), step 2 by night (torches glowing, cool
  night), the feast hall (the night grade first greyed the lamp-lit room:
  it now keeps bright warm light), Babilonia step 5 in Cine (the near
  troops out of focus). Seen in passing, not from this work: ground cover
  (dark shrubs) shows through the feast hall's floor on both paths.
- **Package 5 (2026-12-11, plans/performance-assessment.md)**: what each
  effect costs, measured by frame time (Apple's per-pass timestamps overlap
  and can't price them), and what was changed.
  - **Ablation** (bench:mapa `--ablate`, WebGPU, `--uncapped --no-profiler`,
    production build, interleaved; medians of 2 runs where both were good,
    else the one; load 2-5 with other agents' benches queued, so ±1-2 ms;
    p95 is set by streaming and town building, not by the effects).
    Scenes where the gated effects run: `ocaso` (Jerusalén 1 km at 17:24,
    facing the sun: glow on the sun, light shafts, the golden grade; still),
    `noche` (22:00, glow on lamps and fires, the night grade; orbiting),
    `jerusalen-calle` (street, orbiting). The bench now records which effects
    ran in each row (`post`: bloom, rays, shimmer, AO, film, scale).

    | Mac, 1470×745 at 2× (2940×1490) | street | sunset | night |
    |---|---|---|---|
    | defaults (mean frame) | 23.1 ms | 22.2 ms | 21.0 ms |
    | `post=0` (all off: back to the canvas's 4× MSAA) | +2.5 | +5.8 | +4.5 |
    | `brillo=0` (glow) | −1.0 | 0 | +0.9 |
    | `suavizado=smaa` (TRAA → SMAA) | −1.3 | −0.7 | −0.2 |
    | `suavizado=no` | −1.5 | −1.9 | −1.2 |
    | `rayos=0` (shafts) | −1.6 | −0.4 | +0.8 |
    | `color=0` (grade) | (noisy) | +0.4 | +0.9 |
    | `nubes=0` (the dome's and layers' clouds) | +1.2 | +2.5 | +0.7 |
    | `sombras=1` (shadows; with the AO at the street) | +3.6 | +3.5 | +4.9 |
    | `sombras=2` | +2.9 | | |
    | `clima=0` (weather off) | +2.8 (noise) | | |
    | `escala=0.67` (upsampling, below) | **−44 %** (12.9) | **−39 %** (13.6) | **−37 %** (13.3) |

    | Phone proxy (402×874 at 2×, CPU ÷4, memoria baja; defaults SMAA, no shimmer) | street | sunset |
    |---|---|---|
    | defaults | 12.0 ms | 10.2 ms |
    | `suavizado=traa` | +3.2 | +2.3 |
    | `suavizado=traa&escala=0.67` | 0 (12.0) | — |
    | `suavizado=no` | (noisy) | +0.9 |
    | `brillo=0` | (noisy) | +0.7 |
    | `rayos=0` | (noisy) | +1.0 |
    | `post=0` | +4.7 | +6.1 |

    Rows where the map drew nothing (0.1-0.2 ms, thousands of fps) were
    dropped: in the storm the post chain's `warming` (package 0's
    `post.warm`, which holds the frames while a compile runs) stayed set for
    the whole run, so the map froze. Now a warm holds the frames at most 3 s
    (`WARM_HOLD_MS`, a console warning says so; the storm then drew at
    ~24 ms, and the warning fired once): which compile never ends is for
    package 0 to find. The storm's own numbers (`sombras=2` +27.7 ms against
    a frozen default) are not usable.
    Read: the chain as a whole is cheaper than no chain (the pass has no
    MSAA; TRAA does the edges). Glow, shafts, the grade and the clouds are
    within the noise (under ~1 ms) everywhere, so they stay on everywhere.
    TRAA costs ~1-1.5 ms at 2× on the Mac and ~2-3 ms on the phone proxy, so
    the phones keep SMAA (package 0's choice, now `LOW_TIER_DEFAULTS` in
    graphics.ts) and no shimmer; the Macs and iPads keep TRAA. Shadows with
    AO cost 3.5-5 ms at 1 km at 2×: over the 3 ms budget, so still off.
    Shimmer and the Cine effects run only at hot middays and while filming
    (uniform branches in the final quad, and their passes gated), not priced
    here. **To redo on a quiet machine** (`--runs 3`); nothing here moved a
    desktop default.
  - **Upsampling** («Reescalado», `?escala=0.67|auto|1`, graphics.ts
    `renderScale`; WebGPU with «Temporal» only): the scene pass is drawn at a
    share of the canvas and rebuilt at full size by three's TAAUNode (the
    jittered frames gathered on the finer grid, a Blackman-Harris filter,
    like FSR 2). The canvas, the names (their own pass) and every effect
    after the pass keep the full size; the pass, the motion vectors and the
    AO's input follow the scale. At 2× it saves 37-44 % of the frame at 0.67.
    Seen side by side (bench `--shots`, same pose, settled): the city at
    sunset is very slightly softer at 0.67 (house edges, the pebbles of the
    ground), sharper names; in motion TAAU smears fine ground detail more
    than TRAA. **Not the default** (owner: keep quality): `renderScale` 1.
    «Automático» (0) lets dynamic resolution lower the pass instead of the
    canvas (scene.ts `setRatio`: the canvas stays at full sharpness, so the
    names and the picture's edges stay crisp when the GPU is short); TAAU
    settles over 48 frames instead of TRAA's 24. Checked on the phone proxy
    (dynamic resolution on, `suavizado=traa&escala=auto`): the pass went to
    0.5 of the canvas. «Automático» builds TAAU only on screens over 1×
    (on 1× dynamic resolution never goes below 1). Screenshots in
    bench/results/shots/ (git-ignored; a 2× canvas captured at 1×, which
    hides some softness; the street pose faces a slope).
  - **Targets**: the glow mask one 8-bit channel (was RGBA8), the motion
    vectors two half floats (was four), the names' pass 8-bit RGBA (was half
    floats; PassNode's setup() resets the type, so it is set after it), the
    shafts one channel; the glow, the shafts and the AO sized in CSS pixels
    (half of 1470×745, not of 2940×1490: at 2× or 3× device pixels add
    nothing to a blur and cost 4-9×). After package 0's warm frames
    (`warmPasses`, every gated pass run once so its pipelines are made), the
    targets of the effects that are off are let go (pipelines kept): the
    depth of field alone held ~150 MB at 2× for a Cine never opened. Measured
    (probe, street, 2×, twice with the same settings, live textures): the
    chain's targets **180 MB** (scene colour 35, depth 17.5, glow 4.4,
    motion 17.5, TRAA history, resolve and previous depth 87.5, names 17.5,
    shafts 0.5); before, from the formats, ~255 MB, and ~400 MB once the
    warm had run the depth of field (its 105 MB of full-size blur and
    composite stayed live until they were shrunk rather than disposed). Not post's, found on the
    way: the water's seabed reads `viewportSharedTexture` (a full-size copy
    of the frame, 35 MB at 2×, each frame the shallows are in view), and
    three's **Line2NodeMaterial with `transparent`** (the journeys' routes,
    scene.ts) copies the whole frame **with mipmaps** every frame to blend
    by hand (`viewportOpaqueMipTexture`: 47 MB at 2×, a full-screen copy and
    a mip chain a frame): for package 4 (routes drawn with plain blending).
  - `post.warm()` and `warmPasses()` are package 0's (in post.ts); added:
    a switch in Gráficos runs the new chain's gated passes once at once
    (`forceGates`), so its pipelines are made where a pause is expected.
  - `post.depth()`: package 1 added it (the scene pass's depth texture of
    the last frame drawn through the effects, for its Hi-Z); under
    upsampling it is at the pass's own size, jittered under a pixel.
  - Clouds at half resolution (#25): not done, the clouds' ablation is in
    the noise (`nubes=0` saved nothing). The sea's two larger patches make
    their mip chains every other frame, by turns (waterWaves.ts).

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

### WebGPU only (2026-12-11, row 30)

The owner approved deleting the WebGL path: a browser without WebGPU gets a
message instead of the map (BibleMap.tsx: «El mapa en 3D necesita un
navegador reciente: Safari 26 o más nuevo, o Chrome. El resto del sitio
funciona igual en este.»), shown when `navigator.gpu` is missing, or (thrown
by scene.ts as `MapUnsupported`) when there is no adapter or three would
fall back to its WebGL 2 backend. A GPU that never answers gives up after
20 s with «El mapa no pudo preparar los gráficos. Vuelve a cargar la
página.» instead of waiting at «Cargando» (it used to fall back to WebGL
after 10 s).

- Gone: the renderer choice in Gráficos and the «solo WebGPU» marks;
  `renderer` in graphics.ts (SAVED_VERSION 4 drops what older versions
  saved; `?webgl`/`?webgpu` are ignored); `?profundidad-log`; every GLSL
  patch the map drew with (the ground in life.ts and scene.ts's
  holeUnder, the roads', borders' and fields' GLSL, the sky dome, the
  water, the clouds and birds, the facade, masonry's patch,
  cityWallMaterial.ts, the cover, flora, grass, particles and labels'
  shaders); models.ts createModels (the CPU-culled models), impostors'
  WebGL cards, the profiler's WebGL timer queries, the terrain painted
  without normals. bench:mapa measures WebGPU only.
- Kept, as the WebGPU path uses them: the uniforms those modules hold (the
  node materials read them), createMasonryMaterial as a marker material
  for the code-built models, the impostor bake, contact shadows (shadows
  off), the tile cache (its keys unchanged, so saved tiles still load).
- The model workbench (/estudio/mapa/modelos, viewer.ts) still draws with
  WebGL, a development tool: its clip patch moved to viewerAnimation.ts
  (the map no longer loads it); its debris blocks are plain vertex colours
  now that masonry's GLSL is gone. Porting it to WebGPU is open.
- Size: the map page's first load is unchanged (969 kB of scripts; the
  map's code loads after). What the map loads in all (Chrome's resource
  entries after it settled): 35 → 36 files, 4391 → 3926 kB (−465 kB),
  1791 → 1670 kB gzipped. All static JS 5095 → 4961 kB (brotli 1279 →
  1237 kB). three.module.js (the WebGL renderer, 348 kB) is now only in
  the workbench's chunk. three/webgpu still carries three's WebGL 2
  backend (createRenderer refuses it).
- Checked: same-pose sweep of 16 poses against production a2bdd30 on the
  Mac and the phone proxy (shots and logs in ~/trivia-research-cache/shots/webgpu-only/, look.mjs): differences only where
  row 48 changes the light on the Mac (Jerusalén at 1 km also had its
  fields drawn in one shot and not yet in the other); the phone the same
  within 1-4 % of pixels; 0 page errors (two «post.warm: still
  compiling after 3000 ms» warnings on the Mac at load ~7, frames going
  on). The message shown with `navigator.gpu` removed before the page's
  scripts, no canvas, no page errors.
- Benches at 97017d7 (load 5-7, noted as near the floor; the Mac's
  default set stopped after 6 scenarios at the 20-minute cap, so
  bench/baseline.json was NOT re-saved): Mac default scenarios all 60 fps
  except babilonia-539 58.7, longest frame 0; phone proxy 46-60 fps
  (jerusalen-1000-patios 46, calle 49). First minute: Mac first picture
  2.6 s cold / 2.0 s warm, no frame > 100 ms; phone 5.0 / 4.3 s, one
  133 ms frame. Hitches on the Mac: storm 17, cine 117, year 150, new-era
  133, fly 83, lago 133 ms.
- **The story hitch, settled** (2026-12-11, ddedd65). A/B on the same
  machine (`--hitch story`, load 4-7, `--wait-quiet --quiet 7`): production
  a2bdd30 made 17-23 pipelines in the story's frames, b68b6a8 (row 48
  alone) 28, main before this fix 18 (+2 by a warm). So the «30 against
  22» above was row 48's mirror (b68b6a8's extra 10 were its own target's
  pipelines, which 6884ae6's `renderAsync` and the idle mirror warm had
  already taken out); the rest are made on production too: Babilonia's
  hall (stock MeshBasic ×3) and river (×4, its water now the mirror's
  Lambert), the people's models (MeshStandardNode ×5), the flora, grass
  and stones (MeshLambertNode ×5, hidden at 1 km), a mask (1). Not new.
  - Fixed anyway: `story.kit()` (the sea's walls and pillar, Gabaón,
    Babilonia's hall and troops, the tales' objects) and the flora, grass
    and stones are warmed unheld in idle time after the first warm
    (`warmLater`); while a story runs, its own flights and shots no longer
    count as steering in `warmNewDraws`, so the draws it brings (its
    people's models, the year's towns, and Babilonia's river, now watched)
    wait hidden for their warm, at most `WARM_DRAWS_FOR` (draw warm in the
    action: 91-94 draws in 19-24 batches, none timed out, none shown
    unwarmed). There is no title card to warm behind: step 0 plays as the
    journey is chosen, so the idle warm is what covers it.
  - After, Mac (interleaved with a2bdd30, 3 rounds, longest ms / frames
    over 100 ms / made in a frame): this build 167/3/3, 150/1/3, 133/2/3,
    167/2/3; a2bdd30 150/1/22, 117/2/23, 133/1/22. Phone proxy (2+2
    rounds): this build 233/4/3, 517/12/5 (load rising to 8.5), 217/5/1,
    217/5/3; a2bdd30 350/6/22, 333/11/20, 367/10/18, 350/6/21. Phone
    better; Mac the same within the noise (±50 ms between runs of one
    build), the step change (`goToStep(2)`, 4 s in) 133-167 ms here
    against 67-83 on a2bdd30, whose longest frames fall elsewhere: profiled
    (MAP_PROFILE builds), that frame's extra ~40-70 ms is the scene pass
    drawing about twice the objects (the mirror over Babilonia's river
    starting, its first draws), and the farmland's mask (its raster seen
    at 20-35 ms in that frame on both builds; instrumented, two rows of a
    small parcel once took 16 ms: the thread stalled, not the raster's
    work). With
    `reflejos=0` the step change was 83 ms twice; with the mirror 67-167.
  - Same-pose story steps against a2bdd30 (look.mjs; Gabaón 3, Babilonia
    2, Elías 1, Jesús 7 on the lake, the Éxodo's camp 7, each seeked to
    6 s; and the Babilonia flight at 2.5 and 5.5 s): Mac 0.2-1.9 % of
    pixels visibly different at the steps, phone 0.4-1.3 % (Gabaón's
    sky 8 %: its clouds moving); 0 page errors on both. The flight shots
    differ by where the flight is (its timing varies run to run on either
    build: a second run of this one matched a2bdd30's frame); nothing
    missing once the step plays.
  - **Lake flight** (`lago`, interleaved with a2bdd30, 3 rounds, load
    4-7): this build 100, 100, 117 ms longest (0-2 frames over 100 ms);
    a2bdd30 67, 83, 100 (none). Profiled (MAP_PROFILE, one run each), no
    single new hitch: the extra is row 48's per-frame cost spread over the
    flight (the mirror's `renderAsync` ~160 ms over the 7 s, its warms'
    node builds ~+120 ms, more node updates per draw) plus the towns'
    rebuild restarting on streamed tiles (9-18 restarts on both builds,
    the same code). Left as row 48's price; `reflejos=0` takes the
    mirror's part away.
  - **Final, on the merged build** (563d413: this work plus the static
    export, served by `wrangler dev`), machine quiet (load 3-5),
    interleaved with a2bdd30 (`next start`), longest ms / frames over
    50 ms / made in a frame: story, Mac, this build 100/1/3, 67/1/3;
    a2bdd30 83/2/22, 67/2/23. Story, phone proxy: this build 317/14/6,
    200/16/5; a2bdd30 183/13/19, 200/13/19 (the longest on both the frame
    ~130 ms after the journey is chosen, year change and flight start).
    Lake: this build 83/1, 83/6; a2bdd30 83/8, 183/3. At this load the
    story and the lake are at production's level; the 30-50 ms gaps seen
    at load 5-7 above did not show.
  - `bench/baseline.json` re-saved on 563d413 (runs 2, all 14 default
    scenarios in three parts merged, WebGPU only, load 3-7): 59.9-60 fps
    everywhere, p95 16.7-16.8 ms, longest frame 0; year rounds flat
    (709-760 MB GPU, heap after a collection ~850-866 MB); `arrastre`
    peak heap 1081-1112 MB.
  - `bench/baseline-baja.json` re-saved on 563d413 (`--memoria baja`,
    runs 1, all 14 scenarios in two parts, load 4-7): 59.8-60.1 fps
    everywhere; year rounds flat at 395 MB GPU, heap after a collection
    ~578 MB. `baseline-uncapped.json` NOT re-saved: the run (load 6-15,
    other projects' ffmpeg) was marked noisy, cut at its 20 minutes, and 2
    of its 10 pages never drew: «El mapa no pudo preparar los gráficos»
    (no adapter answer within 20 s): 4 of 10 pages in a first uncapped
    attempt (on the pre-merge build, load 6-23) and 2 of 10 in this one,
    never in the 60+ capped runs today. Seen only with Chrome's
    `--disable-gpu-vsync --disable-frame-rate-limit` under load; older
    notes (the row 48 ablation) had such pages fall back to WebGL, which
    no longer exists. **Open, for the owner**: a WebGPU-only risk (an
    adapter that never answers leaves the message), not proven to be the
    bench's alone; worth watching on a busy iPad.
  - First minute on 0c36c0e (the idle warm of the stories' objects and
    plants included): Mac first picture 1.22 s cold / 1.00 s warm, no
    frame over 100 ms after it, one 287 ms frame before it (the page's
    load); phone proxy 2.71 / 2.59 s, no frame over 100 ms (longest 67 /
    83 ms; 97017d7 had one 133 ms frame); no «still compiling» warnings.
    Hitches `cine` and `gabaon` (stories, after the warmNewDraws change):
    longest 50 ms each, 5 pipelines made in a frame, draw warm 50-51 draws
    in 19-22 batches, none timed out, no page errors.
  - What is still made in a story's frame (3-6): a hidden MeshBasicNode
    quad in the scene (ids 74-76, two formats), a terrain batch on the
    phone, and an rg8unorm mask; the same on a2bdd30.

  - **Benches on Chrome for Testing** (2026-12-12). A headless copy of
    /Applications/Google Chrome.app made macOS take Chrome for open, so the
    owner's own Chrome would not start while a bench ran. Every automated
    launch (bench-map.mjs, heap.mjs, the perf tools, bake-cards.mjs) now
    goes through `chrome.mjs` `chromePath()`: `$BENCH_CHROME`, else the
    newest Chrome for Testing in `~/.cache/chrome-for-testing`
    (`npm run bench:chrome` installs or updates it), else an error; the
    owner's bundle is refused. Chrome for Testing 159.0.8154.59 (the
    owner's is 159.0.8154.58): WebGPU works headless, adapter
    `apple metal-3`. While a bench ran, its Chrome's whole process tree was
    Chrome for Testing and no process of the owner's bundle had a bench
    profile. Capped `--quick` (profiler on): the old Chrome at load 3.2,
    1 km and storm 60 fps, 0 % over 20 ms, render 2.3 / 3.0 ms; Chrome for
    Testing at load 2.4-2.7 (two runs), both 60.1 fps, 0 % over 20 ms,
    render 2.1 ms. GPU ms swing run to run on both (1 km 26-37, storm
    25-63). Earlier Chrome for Testing runs at load 5-15 had 1 km at
    57-58 fps (3-4 % of frames over 20 ms). One capped page (1 km, the
    first of a fresh Chrome, load 4.2) hung past `--scenario-minutes`:
    1 hang in 10 capped profiler pages on Chrome for Testing, against
    none in 60+ on the old Chrome; a failed scenario now records its step
    and what the page showed, to tell next time. The 27 uncapped pages
    ran without the profiler, so they don't speak to it.
  - `bench/baseline-uncapped.json` re-saved on Chrome for Testing (app as
    758800e; 5 scenarios × runs 2, `--no-profiler --warm 15 --secs 8`,
    one invocation per page, each started at load < 7, none noisy): 1 km
    95-127 fps, street 81-95, Mediterranean 160-161, storm 108-138, story
    166-176. «El mapa no pudo preparar los gráficos» did not appear in any
    of the 27 uncapped pages on Chrome for Testing (load 3-50), so the open
    WebGPU risk above was not reproduced here. A first pass taken while
    other projects' tests ran (load up to 50) was thrown away. Uncapped,
    the bench's own Chrome takes ~4 cores, so the load rises 2-5 during
    each page. The two runs differ by 15-30 % (1 km 127 against 95 fps):
    a loose gate.

## Owner's bug reports fixed (2026-12-12)

The owner sent screenshots: Siquem's houses buried to their roofs, guards
waist-deep at Jericó's gates, roads and streets floating, Nínive under a
lake, the whole map white when zoomed far out, and at La Creación's last
step no Adán y Eva and an Edén that wasn't green. Four causes, all fixed:

- **Towns buried / people sunk / roads floating** (breaks row 26's
  guarantee): a streamed tile's level of detail was chosen by the camera's
  distance to the tile's *centre* (THREE.LOD, and terrainBatch.ts alike),
  but an ultra tile is 7.7 km wide and its every-sample level only showed
  within 1.8 km of the centre — so towns near a tile's edge stood on the
  full-res *sampled* ground while the eye saw a coarser mesh metres above
  it (3.45 m at Siquem's centre, more on slopes). Now the level is chosen
  by the distance to the tile's own box (scene.ts `updateTileLod`, always
  manual, `lod.userData.levelled` applies the first pass; terrainBatch.ts
  `update` same rule), so the every-sample mesh shows wherever the camera
  is near any part of the tile and drawn == sampled there exactly. Worth
  watching on the Mac bench: near a four-tile corner up to 4 ultra tiles
  can now draw at full resolution (~130 k triangles each).
- **Nínive flooded**: the Tigris is stroked into the *wide* map's kind
  canvas as full fresh water (G 255), but a wide texel is ~2.3 km, so the
  ground shader painted a moving-water band kilometres wide (mips widen it
  further with distance) right through the generated town. The wide map's
  kind rivers are now stroked at G 96 (terrain.ts `kindRiver`), under the
  shader's water threshold (0.4) and the ecology's (>120): rivers keep
  their painted colour line, and only the detail map (443 m texels) and
  the fine tiles keep animated rivers.
- **Map white when zoomed out**: the weather's valley mist
  (webgpu/weather.ts fog node) whitened every fragment below `mistTop`
  (local low ground + ~60-75 m) by distance — from map-wide zoom that is
  the sea and every lowland, with only mountains poking through. The mist
  now fades as the camera climbs above its top (gone between 600 m and
  3 km above `mistTop`), so dawn mist still lies in the valleys at street
  level but never veils the whole map. What remains at far zoom under
  cloudy weather is the grey sky mirrored by the sea — real weather,
  owner to say if it should also fade with zoom.
- **Edén**: the garden's 700 trees were sown over ~4 km (r 0.02°) and read
  as scattered scrub; now ~700 m across (r 0.003, creation.ts), a solid
  green garden at the step's framing. And a step that nobody travels to
  but that names people (journeys.json `people`) now stands those
  characters at the place (story.ts `build`: a standing company sized to
  the named list) — Adán and Eva stand in the garden; a journey's first
  step with named people gains the same. Known pre-existing quirk: a
  company's symbolic size freezes when the step ends, so zooming close
  after it shows outsized figures (true of every step).
- **Apostles walking in the boat** (reported 2026-12-13): the gait
  (animation.ts `gaitOf`) counts any copy that covers ground as walking,
  and a boat's passengers move with the boat — so the disciples played
  their walk cycle aboard. A copy can now say `ride: true`
  (models.ts): carried by a vehicle, its walking is held at zero and it
  stands in its idle loop (webgpu/models.ts `writeStart`). tales.ts sets
  it on everyone put in a boat (`inBoat`, the calm scene's other boats,
  Jonás on the ship) and clears it when Jesús and Pedro step onto the
  water, where their steps are their own. The models all have a `sit`
  clip (unused so far): seated passengers would look better still, but
  the pose is untried — owner to say if we try it.

## Quality and performance review (2026-12-13)

The owner asked for a full quality and performance pass: three code
reviewers (hot path, terrain/streaming/memory, story logic) plus a
visual tour of Jerusalén, Babilonia, Nínive, Capernaúm, the Jericó
march and the Galilea tales. Fixed right away:

- **ride only held at placement** (review of the 2026-12-13 fix): the
  GPU gait pass recomputes the walk blend from measured motion every
  frame, so boat passengers still walked during continuous play (seeks
  re-place the list, which masked it). ride now travels as a flag bit
  (webgpu/models.ts RIDE) the gait pass reads, taking no step while
  riding, and the dynamic loop refreshes a copy's flags whenever they
  change in place.
- **visible toggles never reached the GPU**: flags were written at
  placement only, so Jonás was never seen thrown into the sea
  (tales.ts sets jo.visible per frame) and Gabaón's kings never left
  their cave. The same dynamic-loop flag refresh fixes both.
- **The standing-company fallback fired on scripted scenes**: steps
  whose tale/Gabaón/Babilonia scene stages its own named people got a
  second, symbolic-scale copy standing at the marker (an ~11 m Josué at
  Gabaón), and a moved step's stand-ins walked the whole path. The
  fallback now requires no scripted effect and no from.

Open findings for later rounds, in rough order of value:
1. Relief changes rebuild every city block and journey route line
   synchronously at per-frame cadence during zooms and flights (the
   biggest p95 win): make relief a uniform of the block material (the
   per-instance ground height can ride in an attribute), update route
   y in place, and skip the whole-map setRelief fan-out when
   groundChanged already ran the area-limited refresh.
2. Fine step-1 tiles fully vertex-process under loaded ultra tiles
   whose mask discards their pixels (up to ~530k wasted triangles in
   the closest views): floor the fine tile's level at step 2 where the
   ultra mask covers it. Worst case after the LOD fix is 4 tiles per
   level at a corner (~1M ground tris with shadows multiplying).
3. pushModels replaces the whole ~100k copy list when any one
   traveller or tree crosses its range; coalesce the three per-frame
   triggers into one end-of-frame push, later an incremental path.
4. towns.hearths() scans a town's whole model list per frame at street
   level; compute camp-ness at build and version-count the result.
5. fineGround copies every tile's heights eagerly (~15-25 MB mostly
   identical); copy-on-write when a pad first touches the tile.
6. Wall geometry of towns no longer standing stays GPU-resident on the
   normal tier; dispose in drawWalls when the town left built.
7. tileCache.readTile puts an IndexedDB write on every cached tile
   load; read readonly, update the LRU stamp fire-and-forget.
8. The cached-tile path builds the 5-level mesh on the main thread;
   move it to the paint worker like the uncached path.
9. Visual polish from the tour: town ground discs are flat tints (grey
   over Nínive, bright green at Capernaúm) that ignore the local
   ecology; houses sit on footing slabs that read as pedestals from
   the street; the journey's red arc and map labels stay up inside
   filmed story shots; a plain white smoke pillar near Guilgal reads
   as a placeholder; Jerusalén's temple court and Babilonia's blocks
   are bare compared to their walls; the Jericó march shot draws 9.7M
   triangles.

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

### Benchmarks of the week's fixes (2026-12-13, owner's Windows PC)

`bench:mapa --runs 2 --uncapped --no-profiler` on six scenarios, 1f0d705
against e5018f8 (before the tile-LOD, roads and story fixes), Chrome for
Testing 159 on the PC's NVIDIA Pascal (not the Mac: absolute numbers
differ, the delta is what counts). Mean frame: jerusalen-1km 2.7→2.9 ms,
galilea 2.85→3.1, wadi-qelt 2.8→3.0, babilonia 2.2→2.3, tormenta and
jerusalen-calle unchanged within run noise — and the street view's p95
IMPROVED 5.85→5.45 ms (the strips' rebuilds are gone). No frame over
20 ms anywhere; every scenario 230+ fps uncapped. GPU memory rose
~50-120 MB per scene: the always-on step-1 tiles' geometry, as expected
(open finding 2, flooring fine tiles under the ultra mask, would claw
back most of it). Worth re-running on the Mac against its own baseline
before the next deploy.

### Map still white from atlas heights (owner, 2026-12-13, second report)

The mist fade had removed the fog veil, but two more layers whitened
the far view under winter weather. The sea at grazing angles is all
Fresnel, so from high up it mirrored the overcast sky paper-white: the
Fresnel now eases away as the camera climbs 10-40 km (webgpu/water.ts
`atlas`), letting the sea settle into its own deep scatter blue, which
every weather lights and none whitens. And the heaped clouds never
faded with height (the thin layers already did, scene.ts midSky):
their specks covered the map in white confetti. They now fade over the
same 40-90 km band (farSky), and their ground and water shadows with
them (life.ts cloudUniforms.cloudShade, read by webgpu/ground.ts and
water.ts). Street, town and storm views are untouched: both fades
begin far above them.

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


### The sea from afar (owner, 2026-12-16 and 12-17)

"From the distance the water still looks flat and quiet." From some
kilometres up every wave is far below a pixel, and their average (with
the Fresnel eased away at atlas heights, so overcast skies don't whiten
the sea) left one even dark blue. A far layer in webgpu/water.ts shows
how the sea's roughness varies, as a sea does from a plane. It fades in
with a pixel's size (10-60 m) and the camera's height (2-15 km), so
street and town views are untouched.

The first round (blotchy "gust" patches multiplying the blue, a fine
hatched octave of streaks, a drift in real metres) read as paint and
moved under a pixel a minute: 0.1 % of the sea's pixels changed in 20 s
seen from 350 km. Second round ("still unrealistic and no visible
animation"):
- Texture lives where a real far sea shows it: in the sun's glint (far
  glint gain 0.25 -> 0.9, full Fresnel), where slicks (smoother) and
  the gusty lanes between them (rougher) make bright and dark lanes.
  Away from the glint the streaks are only +-4 % of the blue, the slicks
  give back up to 15 % of the sky, and the shelf's silty water is paler.
- Streaks: two layers of value noise stretched ~3:1 along the wind,
  both bent by a slow warp (hides the noise grid). No blotches, no hatch.
- Motion: `farDrift`, added up on the CPU each frame at ~4 pixels a
  second of the sea straight below (metres a pixel from the camera's
  height and field of view), the second layer slower and at an angle so
  the pattern changes rather than slides. Worked out per pixel in the
  shader it would shear the pattern over time. Measured: 23 % of the
  sea's pixels change in ~5 s from 350 km.
- Overcast: no whitening. The glint keeps its strength under clouds, as
  the near sea's always has: no cloud-cover value reaches the water.
`?depurar`: `scene.debug().water.far = 0` turns the layer off,
`water.view = 9` shows it (slicks red, gusts green, shelf blue).

A server left on a test port keeps its service worker: a page on the same
port after a new build can run the old chunks. Unregister it (and clear
its caches) in the test tab before comparing.

### Feet on hills: the first step of procedural animation (owner, 2026-12-17)

The owner asked for people that "realistically walk through the hills",
look at things and grab them: rigging and IK instead of only baked clips,
or a hybrid. The plan is a hybrid, in steps: (1) per-frame corrections on
top of the baked clips for the people nearest the camera, drawn exactly as
before when there is nothing to correct; (2) feet on hills; later (3)
look-at (spine, neck and head) and (4) grabbing (arm IK, the object riding
the hand; no finger bones, so whole-hand). Steps 1 and 2 are done.

- **How** (webgpu/models.ts `makeIk`): the clips stay baked. While a
  Mixamo person's texture is baked (mixamo.ts), the leg joints' places at
  every row are kept (`LEG_JOINTS`: hips, both hips, knees and ankles) and
  each bone's part of the body (8 groups). Each frame, a pass picks the
  copies of those people within 45 m of the camera (96 at most; their
  slot rides in the lean buffer's third number, which only the houses'
  tint uses), and a second pass samples their pose exactly as the vertex
  stage does, reads the ground under each foot and writes one rigid
  correction per group: hips lowered, two-bone leg IK (the knee in the
  clip's bending plane, forward for a straight leg), a planted foot tilted
  to the ground (11° at most), the body above the hips leaned into a climb
  (about 7° at most). The vertex stage blends the corrections by the
  vertex's bone weights in front of the baked matrix. A copy without a
  slot runs the old path; the eased-out ones get the identity (read back:
  0 error).
- **Ground**: a grid of the drawn terrain's own vertices 120 m across
  round the camera (scene.ts `footGround`, crowdGround.ts), made again
  after 25 m or when the ground changes (relief, tiles, pads). A foot is
  set against the ground under the copy's middle, and the correction fades
  out where the copy doesn't stand on that ground (raised courts, a stale
  grid) or is out of it.
- **Robes**: a straight leg made 5 cm shorter pushes its knee 15 cm
  forward, and a long robe skinned to the thighs (the priests') flared out
  in a sheet with it. So one leg bends at most 2 cm more than the other
  standing, 20 cm walking (legs already bent most of the stride); past
  that the remainder is split between the feet. Each foot follows at most
  35 cm, the hips go down at most 30 cm.
- **Measured** (Jerusalén 30 E.C.): on the streets (the drawn ground there
  is a 30 m grid, gentle) planted feet were off by 0.9 cm on average,
  4.5 cm at most, as baked; 0 after. On the steepest spot within 600 m (a
  slope of 0.87): standing across it, +7 and -13 cm as baked, ±9-10 cm
  after (the 2 cm cap); walking straight up it, 18.5 cm on average (39 at
  most) as baked, 11.8 (25) after.
- **Who**: only the Mixamo family (the named characters and 11 generic
  kinds). In Jerusalén's crowd that is 42 of ~600 walkers (priests and
  Pharisees); water carriers, Israelite men, women, farmers, children and
  Roman soldiers are Meshy-rigged and unchanged. To widen it: work out each
  leg joint on the GPU as the bone texture's matrix times the joint's rest
  place, which needs each Meshy model's rest joints and leg bone numbers
  (check that their level files still carry the skeleton).
- **Not on the phones** (`?memoria=baja`): no person gets legs, so the
  passes never run. Cost on the PC: the compute passes are a fraction of a
  millisecond; not benched on the Mac yet.
- **Limits**: a Mixamo person's vertex stage now binds 8 storage buffers,
  the limit outside Apple GPUs: look-at and grab must add rows per slot in
  `ikOut`, not buffers. Shorter steps uphill were left out (the clip's feet
  would slide).
- **?depurar**: `scene.debug().models.feet()` (per person its weight,
  hips' drop, lean and each planted foot's sole against the ground before
  and after, in metres; `idleError`), `.feetOn = 0|1`, `.footCap = m`
  (walking), `.footTest(left, right)` (metres added to every left and right
  foot's ground, to see the legs follow), `.whereAre([models])` (live
  places: the crowds walk on the GPU). The orbit controls keep 60 m away:
  set `controls.minDistance` in a test tab to look closer.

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

### People that don't repeat: each dressed their own way (owner, 2026-12-17)

The owner asked for crowds where outfits, hair and faces don't repeat. The
generic people (14 Meshy kinds: Israelite man, woman, child, elder,
shepherd, farmer, fisherman, water carrier, merchant, Roman citizen and
woman, Greek, Egyptian man and woman) now each wear their own colours:

- `scripts/models/dress-zones.mjs` samples each kind's lod0 picture over
  its surface, groups the colours (k-means, 10 groups) and gives each a
  role from where it is painted: skin (the centre of the face and the
  hands, plus groups that paint much of them or sit very near the face's
  colour, a bare torso), hair (a dark group on the crown and back of the
  head, at most 15%), kept (very dark or rare: belts, sandals), else
  undyed cloth (greyish) or dyed. Written to `src/data/dress-zones.json`.
  A rule on colour alone failed: a cream headcloth, white linen and a face
  share hue and saturation on these pictures. Rerun it when a generic
  person is imported again.
- Each copy gets a code from where it was first seen (`webgpu/dress.ts`,
  in its second tint, negative; houses' are positive): the shader moves
  each texel's group to the copy's colours, keeping its folds (the texel's
  brightness against its group's). Undyed cloth takes a natural shade
  (bleached linen to goat hair), dyed cloth a dye of the time faded by the
  sun (madder, indigo, woad, saffron, weld, walnut...; purple one in a
  hundred), each garment its own; skin a little lighter or darker; hair
  black to brown, one in eight going grey. One person in four keeps the
  clothes as modelled. Skin wins a close call between groups, and the
  face (a box the script measures: above the chin, the front of the head)
  takes no dye at all: a lit cheek can lie nearer a garment's colour than
  the skin's.
- The code comes from where a copy is first seen, so a town built again
  dresses the same people the same. A crowd group's members start a step
  apart (crowd.ts), or a household made on its head's spot would share one
  set of clothes and one height.
- Heights: each generic person 0.94-1.06 of the model's
  (`townBuild.ts`, from the hash of their place; off with `?variar=0`,
  as the houses).
- Named characters, soldiers and priests are left as modelled.
- `?vestir=0` turns the clothes off; `?vestirmascaras` paints the roles (green
  skin, blue hair, white undyed, red dyed, grey kept).
- Things carried (`webgpu/kit.ts`): a shoulder bag with its strap across
  the chest, a waterskin, a bundle tied on the back and a purse at the
  belt. They are built in code when a generic person's first two levels
  load, fitted to that model's torso (the vertices led by the bones of the
  body's middle, so hanging arms don't count), and ride the bone of the
  body vertex nearest each one. One more draw per kind shown, no new
  texture. Each copy picks a set from the same seed as its clothes (about
  half carry nothing; the water carrier never a bundle); the shader folds
  away the pieces it doesn't carry. `?llevar=N` gives everyone set N
  (`SETS` in kit.ts), to look at them.
- Not yet: the far cards keep the model's colours and carry nothing; the
  bundle's cloth is one of five fixed colours per kind, not per person;
  staffs (many models already hold one) and builds (stouter, thinner) are
  not done.
