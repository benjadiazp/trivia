# Stories, music and cinematic cameras

Moved verbatim from `plans/estudio.md` on 2026-12-22 (sections in their
original order; "below" and "above" in them may point to another file:
see the index "Moved sections" in `plans/estudio.md`).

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
  `stillness` wait for their stories.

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
| Adán, 4026 a.E.C. (2:7, 8, 21, 22) | Adán formed, then Eva; Edén's traditional site south of Lake Van (Perspicacia «Edén»), gone with the Flood | a garden of trees at Edén until 2370 a.E.C.; links to Adán and Eva in the genealogy; since December 31 the two of them, near | where exactly |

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
  opposite the lampstand, a hand writing them), writing (the wise men, Daniel comes in,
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
  or Daniel model); the Hanging Gardens; the town's walkers cross the
  bridge's street at ground level, under the deck. (Done 2026-12-23: the
  info cards, and «Decreto de Ciro» is now a step of the journey.)

### New steps, events and cards (2026-12-23)

- 15 steps in exodo, abrahan, jacob, jose and elias; four loose events moved
  into those journeys, and «Decreto de Ciro» into babilonia-539; 32 events
  from Jefté to Nehemías; seven Babilonia cards. The new steps are plain
  flights with no filmed scene.
- **Cost:** data only, plus three story stops for Israel's camp
  (`campLayout.ts`) and 47 lines still to record. No recorded line changed.
- Facts to review: `plans/places-assessment.md`, "Applied". Stories still to
  make: `plans/research/stories/`.

## Camp and stories round (2026-12-23)

- **Filmed shots are clean:** arcs, place names and building tags hide while
  shots play and return with the camera (the story people's tags stay).
- **No pillar at Guilgal:** the cloud's last mention is Deuteronomio 31:15,
  before the Jordán, so it was removed.
- **Music when seeking:** `ctx.cue` cues with an `at` come back like
  `scene.music`: the bed, not the one-shots (hits). No story calls `ctx.cue` yet.
- **People:** a company keeps its size to the camera after its step; Elías
  kneels, the disciples bow in the boat, the crowd on the Carmelo falls face
  down (their models have no clip, so they are tilted).
- **Elim:** 70 palms, 12 springs, people at the water (`campOasis.ts`).
- **The march strikes the camp** side by side in the order of Números 10
  (`camp.strike`, pure in t).
- **Babilonia:** the bridge's street runs on the deck, with steps at both
  ends (checked by the street's heights; nobody was caught walking there);
  no plants through the feast hall's floor.
- **Camp wait:** laid out in a worker (`camp.worker.ts`). Opened directly,
  phone proxy, the Law at Sinaí: layout 9.7 s to 1.1-1.8 s, blocks drawn 11.7 s
  to 4.8 s. PC: the largest camp 6.1 s to 4.0 s, others hardly change.
- **Compiling ahead:** already covered. `hitch.mjs` story and cine: 0
  pipelines made in a frame, longest frame 83 and 100 ms.
- **Lava** ribbons on Creation's volcanoes; `ash` and `lava` seen
  drawing on WebGPU; `cinder` was not told apart in the pictures.
- **Shots** for Belén, Nazaret, the entry into Jerusalén, the ascension,
  Nínive, the twelve spies and Nebo. A step's default subject is its place's
  point, often not the town's middle: give `subject`. After `seek` a
  shot's picture can be under the ground (one frame is drawn, then the
  ground settles). One `seek` is enough since 2026-12-23: it settles over
  the next three frames by itself; wait a second before the picture.
- **Writing** (`inscription.ts`): the altar of Hechos 17:23. Where it stood is
  not known; it is put outside the wall.
- **Camp crowd on the GPU: not done.** With its 180 people walking the camp
  costs 0.16-0.18 ms a frame on the PC and 0.6-0.9 ms on the phone proxy
  (0.05-0.09 and 0.2-0.4 without them): too little to win.
- **Left:** see "Camp" and "Stories" in open-map-work.md.

## Stories round (2026-12-22)

- **The ascension** (tale `ascension`): Jesús goes up from a clearing on the
  Olivos while the eleven look on, and a cloud hides him (Hechos 1:9).
- **The march** (tale `march`) follows the valley floor (today's Wadi
  esh-Sheikh), with 40 people to a tribe; before, it went over the mountains
  and the shots never found it. The middle-distance tent's roof was wound
  facing down, so from above it was not drawn: that was both the "slivers"
  of struck tents and the "slabs" of the camp. All tents are lighter
  toward the ridge now.
- **'Calma una tormenta'** is told 4 km out at dusk (17:30; it was too dark),
  waves break on the hull (vfx `splash`), and it is filmed from astern, where
  Jesús is.
- **Volcanoes** have cones with the lava on them; cinders are black, hard and
  thrown in arcs. **The feast** has laid tables, vessels and lampstands.
- **`scene.party`** says who of the people a step names is seen in it, and
  `scene.at` the spot they stand on (`atlas.mjs`, checked by `check:mapa`).
  Lot no longer walks to Dan with Abrán, and Esaú is named in Sucot again.
- **`seek`** settles the people and the camera again over the next three
  frames.
- **Shots** for the bush (tale `bush`: the thorn bush burns, no angel shown),
  Ur and Moria; nearer ones for Nínive.
- **Cost:** the march, whole pass, medians 9.7 and 8.4 ms before, 10.0 and
  8.7 after (GPU shared); draws 109 before, 105 after. The feast, the calm
  and the volcanoes were not timed.

## Accounts staged (2026-12-23)

`stages.ts`, effect `{ type: "stage", scene }`: each scene is laid out in real
metres round a spot and a bearing (`SPOTS`), its people and props are pure in
t, and its shots name `@stage`, `@stage2` and `@stageLead`. No step's title or
text changed.

| Step | What is shown | Verses | Ours, not in the text |
|---|---|---|---|
| Betel, «La escalera» | Night; Jacob lies with his head on a stone; the stairway goes up from the ground and fades; in the morning the stone stands as a pillar | Génesis 28:11, 12, 18 | The look of the stairway (plain steps of light), the spot, that the pillow and the pillar are drawn as one long stone. Not shown: the angels, what was above, the oil |
| José, «Primer ministro» | José in a chariot, men ahead, people bowing | Génesis 41:42, 43 (its note: the cry asked for honour) | The place (open ground 150 m south of Menfis, toward it), how many |
| «Bautismo» | Jesús wades in, Juan puts him wholly under, he comes up, a dove comes down, he goes to the bank | Mateo 3:13-16; Lucas 3:22; Perspicacia «Bautismo» (immersion) | The stretch of river, the hour, the plants of the bank, that nobody else is seen; the dove is drawn half as big again |
| «Resucita a Lázaro» | A cave outside the village with a stone; men take it away; Jesús looks up, calls; Lázaro comes out bound in linen | Juan 11:38-44; Perspicacia «Tumba conmemorativa» | How the stone moves, the crowd's number |
| «Arrestado en Getsemaní» | Jesús kneels; three sleep apart; the crowd comes with torches; Judas goes up to him. It ends before the kiss | Mateo 26:36-49; Lucas 22:41; Juan 18:3 | The olive trees (Perspicacia: "probably" an olive grove), the full moon (14 nisán) |
| «Muere y resucita» | The stake with its title and nobody on it, a stake at each side, the city wall behind; then the garden tomb open at dawn, the round stone aside, two women coming | Juan 19:18-20, 41; Mateo 27:60; 28:1, 2; Perspicacia «Tumba conmemorativa» | The board, the wording in Hebrew and Latin (below), an empty stake. Not shown: the angel |

- **The title's words:** the Greek is Juan 19:19 itself. Juan 19:20 says it
  was also in Hebrew and in Latin, but the wording is not given: ישוע הנצרי
  מלך היהודים and IESVS NAZARENVS REX IVDAEORVM put the same words into
  them. No source in the JW library was found for those two lines.
- **Belsasar's hall:** the walls go down to a fifth of their light from the
  first letter (9.5 s) and stay low while the words are read; the letters
  glow. Daniel 5:5 only says the wall was opposite the lampstand: the lamps
  going down is ours.
- **Light on people by night** (`sky.ts` `setStoryFill`): a colour added to
  the sky's light, by the way the lightning takes, so no light is added and
  nothing is compiled again. It lights every model in view, trees too. In the
  hall it is on only while the camera is inside.
- **Bare spots** (`stageGround`): no grass, shrubs or trees within 4-7 m of
  where these people stand, in every year.
- **Grade** (`grade`), light, on seven steps: Carmelo (`dust` 0.45, the
  drought), the twelve spies (`dust` 0.35), Jonás's storm (`storm` 0.5), the
  hail (`storm` 0.5), Nebo (`golden` 0.5), Nazaret (`warm` 0.6), the ascension
  (`warm` 0.6). Only Nebo shows it clearly; in the others the picture's mean
  colour moves by 1 to 4 of 255. Tried and left out: the Law at Sinaí, already dark.
- **Lázaro's tomb:** nobody but Jesús has a name tag: the verses name no
  disciple, and the model `maria` is his mother, not Marta's sister.
- **Written words with no step for them:** Ciro's decree (Esdras 1:1-4: in
  writing, but not on what). The step «Decreto de Ciro» stays as it is.
- **Traps met.** A wide title board makes a T of its stake: keep it narrower
  than tall. The clip `bow` is upright again a second in: hold it by moving
  its start with t. Near a river, with the sun ahead, its reflection crosses
  the picture as a soft white glow: put the sun behind the camera (the baptism
  is set at 15:30 for this; no account gives the hour).
- **A town that grows can swallow a scene.** Menfis did, on the same day, and
  the chariot drove through walls. After any change of a town's size, look at
  the staged steps near it: `SPOTS` are fixed points. `check:mapa` refuses a
  scene or a tableau inside a town's outline in its step's year
  (`stageSpots.mjs` `townAt`; true only for the outline, not a single house).
- **Also filmed:** Capernaúm and Corinto (establish, then nearer). Éfeso was
  tried and left out: from above it is a plain round town, with no theatre or
  harbour in sight.
- **Cost** (PC, 1280×720, GPU shared with other work, so times are rough).
  Second shown, before → after:

  | Step | Draws | M triangles | Copies placed by hand |
  |---|---|---|---|
  | Betel | 81 → 123 | 1.2 → 5.4 | 1 |
  | José | 169 → 92 | 1.3 → 2.8 | 30 |
  | Bautismo | 128 → 109 | 2.8 → 6.0 | 2 |
  | Lázaro | 172 → 140 | 2.8 → 6.9 | 18 |
  | Getsemaní | 174 → 121 | 2.9 → 6.2 | 40 |
  | Gólgota | 179 → 145 | 2.9 → 6.5 | 6 |
  | The feast | 65-69 → 69-71 | 3.1 → 3.3 | none new |

  All hold 17.4 ms (60 a second) when the GPU is free; with it near full the
  baptism and Lázaro fell to 33 ms, where the old far views had stayed at 17.6.
  The triangles are the ground and plants seen from near.
  **Arriving at the step** is a cut now, not a flight: its longest frame is
  about 75-320 ms (Getsemaní the longest), where it was 30-130. Steps filmed before cost the same
  (110-295 ms in the build before this one). Why is not known: the profile
  had no samples inside that frame. Making the props adds 26-48 ms
  while the map opens (42-62 before the boulders shared their spheres).

### What was weak, made better (2026-12-23, wave 5)

- **Ships ride the sea as drawn.** `water.ts` keeps a copy of the waves' sum
  on the CPU and lays each hull on it (height, pitch and roll over its whole
  length), so a frozen second shows the hull in the water. Drafts:
  `SHIP_DRAFT` 2.4 m, `BOAT_DRAFT` 0.3 m (0.5 drew water over the planks).
- **The baptism:** both from the side: Juan stands beside Jesús and lays him
  back under the water, rings spread, the bank with its thicket behind
  (Jeremías 12:5; Perspicacia, «Jordán»). The spot asks the river as it is
  painted where its edge is (`ctx.inRiver`, `SHORE` 9 m out), so a change of
  its width moves it.
- **The tombs** are one surface with a way in that goes dark. **Lázaro** is a
  person who walks out, bound in strips with a cloth round his face (Juan
  11:44): the alias `lazaro`. He is not in the list before he comes out, since
  a hidden copy keeps its name tag.
- **José** (`jose-gobernante`): white linen, a gold chain (Génesis 41:42), in
  the chariot beside its driver, who is part of the model `chariot-egypt` and
  had been taken for him.
- **The feast:** `belsasar` is dressed as a king and has his tag; the fingers
  of a man's hand write each letter (Daniel 5:5; lfb 627); Daniel, white-haired,
  comes in and is filmed near.
- **A subject that drifts:** the boat's scenes move ~3 m a second, so a `locked`
  shot loses its people in a few seconds, and `relative` angles swing as they
  stop or turn (the heading comes from the motion): use `ground` with `lag` 0
  and a compass angle. Look at such a step played, not only frozen.
- **Names:** a person with `visible: false` gets no name and can't be tapped
  (`inspect.ts` `storyTargets`).
- **Ours, not in the text:** the baptism's hour (15:30) and plants; the hand's
  size (8 times life, to be seen from the hall) and that it fades in and out;
  Belsasar's crown and purple; Daniel's blue robe; the shape of José's chain,
  that he stands at the driver's side; Lázaro's steps; the rock's shape.
- **Cost:** no more than before: the travel part of a frame stays at 0.1 ms or
  less and the models at 0.5-0.8 ms (profiler, 1280×720); 60 a second held once
  the place is loaded, but in the baptism (33 ms a frame, the same before this work). No quiet benchmark was run.

### Moments set out in data (2026-12-23)

`tableau.ts` and `src/data/tableaux.json`, effect `{ type: "tableau", id }`:
who stands where, facing where, holding which clip, walking to where, between
which seconds, round a spot and a bearing. For a step whose text is one moment
and needs no script; what happens one thing after another stays in `stages.ts`.
`check:mapa` checks its models, its place and that no town's outline of that
year covers it (`inTown` where it should be in one: the metres round it that the town
keeps open, 0 on a court of its own).

| Step | What is shown | Verses | Ours, not in the text |
|---|---|---|---|
| Llega a Canaán; Altar cerca de Betel | An altar of unhewn stones, Abrahán praying, his people and tents | Génesis 12:7, 8; Éxodo 20:25 (unhewn: the later law) | Who stands by |
| Vive en Hebrón | Tents under big trees, flocks | Génesis 13:18 | Terebinths and oaks: the kind is not said |
| Melquisedec | Bread and wine; he speaks, Abrán before him with the spoil | Génesis 14:17-20 | His white robe and gold band; the spot south of Salem |
| Pacto en Beer-Seba | Abrahán plants a young tamarisk by a well | Génesis 21:33 | Who watches |
| Lo venden | José in his tunic only, nine brothers, merchants with camels, who then take him off | Génesis 37:23-28; Rubén was away (37:29) | Which way they go |
| Salen de Egipto | Moisés and Míriam ahead of families and flocks | Éxodo 12:37, 38 | About 100 people stand for all. Aarón is not named: his model wears the high priest's clothes, made later at Sinaí |
| Guilgal | Twelve stones, Josué, the camp and tabernacle behind | Josué 4:19-24 | The ring they stand in, the spot in the camp's open ground |
| Los cuervos; La viuda | Elías with ravens, bread and meat; the widow, her son, a jar of flour and one of oil before the town | 1 Reyes 17:6, 10-16 | The flat stone. No brook is drawn at Kerit |
| Jonás huye | Jonás goes down to the shore, a ship waiting | Jonás 1:3 | The beach and its boats |
| Huyen a Egipto | José leads a donkey with María, a child wrapped in her lap | Mateo 2:14 | The donkey: Mateo names none |
| Primer milagro | Six stone jars, full of wine; Jesús, María, servants, guests | Juan 2:1-11 | A shelter outside the village instead of the house |
| La mujer samaritana | Jesús seated at the well, the woman before him, people coming | Juan 4:6, 7, 30 | The well's frame |
| El hijo de la viuda | The bier carried out, Jesús touches it, the young man sits up | Lucas 7:12-15 | |
| Da de comer a 5.000 | Groups seated on green ground, five loaves and two fish, twelve baskets | Marcos 6:39-43 | About 150 people stand for all |
| «Tú eres el Cristo» | Pedro speaks to Jesús, the others round them | Mateo 16:15, 16 | |
| La transfiguración | Jesús in light, Moisés and Elías speaking with him, the three disciples | Mateo 17:1-8 | The glow; night (the three were heavy with sleep, and came down the next day: Lucas 9:32, 37); Moisés and Elías appear at a cut. The cloud and the white clothes are not shown |
| Zaqueo | Zaqueo up in a sycamore fig, Jesús looks up | Lucas 19:3-5 | |
| Camino a Emaús | Three walk side by side | Lucas 24:13-15 | The meal is not shown |
| Llega a Roma | A street, Pablo before a house speaking to people seated, a soldier by him | Hechos 28:16, 30, 31 | That they are at the door and not inside; Timoteo there (Filipenses 1:1, written in Roma) |

- **Traps met.** `pray` kneels. Only the main characters and some aliases have
  the clip `sit`: the others stay standing. A model of ours with a name shows
  its tag, so a passer-by must be one with none. In Roma keep the camera 14 m
  or more away (`open-map-work.md`, Stories: vertices in blocks).
- **Cost:** 70-230 draws and 3-9 M triangles, as the staged accounts; the most
  is Zaqueo's tree (9.4 M). Nothing is made until its step.

### Staged moments, wave 8 (2026-12-23)

New in `tableau.ts` (the header of the file says how each is written): a clip
held at one second (`hold`) or played once from a second (`begin`); a brook
that fills from its source (`path` with `t`); people level with the scene's
middle (`level`, on a ledge made there); people on a town's court (`floor`:
the metres it stands over the ground; they are shown when the town has come,
also when the step is paused or over by then). Props: `+crag` and `+spout`
(the rock that was struck), `+ledge` (Nazaret), `+cairn` and `+pillar`
(Galeed), `+reef` (Jope).

| Step | What it shows | From |
|---|---|---|
| The temple at twelve | The boy sits among the teachers by Salomón's portico; María and José come | Lucas 2:46-48 and its study note (teachers sat in the porticoes) |
| Nazaret | A crag of some 12 m south-west of the town; the crowd has him at the edge; he walks back through the middle of them | Lucas 4:29, 30; Perspicacia, «Nazaret» («algunos» name such a crag) |
| Pacto con Labán | The heap of stones, the bread on it, the pillar; Jacob and Labán on each side, the brothers seated, the tents | Génesis 31:44-54; Perspicacia, «Galeed» |
| Entra en Egipto | Jacob comes with his eleven sons, the women, children and flocks; José goes to meet him | Génesis 46:5-7, 29 |
| Agua de la roca | Moisés strikes with the elders by; the water runs down, and some of the people and the sheep go to it | Éxodo 17:5, 6 |
| Victoria sobre Amalec | The staff held up on the hill, Aarón and Hur reaching to his arms, the stone behind him, the battle below | Éxodo 17:8-13 |
| Meribá | He strikes twice, Aarón beside him; then the water, and they go to it; Míriam is not shown (she had died) | Números 20:1-11 |
| Mercado de Apio, Tres Tabernas | On the Vía Apia: the brothers walk to meet Pablo; he prays with them by the inns | Hechos 28:15 |

Mended: Beer-Seba has the pact first (Abimélec, seven lambs apart, Génesis
21:27-31), then the tree; Jope has its shore, houses, boats and reef; the
sailors stand on the deck, two throw Jonás, and a great fish shows its back;
Jesús is seen asleep in the stern from above; the end of the walk on the water
is filmed from near, with moonlight; the rings at the baptism are where Jesús
goes under; José's chariot passes sixty people; the two women at the tomb
differ; Daniel comes in with nobody under the card; Roma's guard stands at
Pablo's shoulder; Siquem's altar is bedded in the ground.

Who talks: each character with `talk` was looked at through the whole clip,
eleven moments about a second apart. Melquisedec's bowl and staff, Elías's
strap, Pablo's staff and the merchant's bag swing through the air: they stand
(`idle`); the fisherman's tools do too: he looks on (`look`). Jesús, Pedro and
Cleopas hold nothing and still talk.

**For the owner** (no verse settles these, or the staging falls short of one):
no angel at the tomb, though the step cites Mateo 28:5-7; Moisés stands at
Amalec where Éxodo 17:12 has him sit on the stone; the fish is
no known kind and is not seen swallowing; which sailors throw Jonás and how
many; that Abimélec brings one soldier and one man (Ficol is not named); the
looks of Labán, Abimélec, Hur, Lea and Aristarco; which people sat round the
boy; Aarón at Amalec without priestly clothes (they were made later).

## The Flood (built 2026-12-25, wave 15)

Research: `plans/research/flood.md` and `plans/research/stories/diluvio.md`.
Journey `diluvio`, eight steps, one effect `{ "type": "flood", "scene": … }`.
The story lives in its own files: `flood.ts` (who stands where, the water's
height, the sky, the sounds, all functions of the second), `floodTimes.ts`
(lengths and cues), `floodSpots.ts` (the two places), `floodArk.ts` and
`floodRange.ts` (the ark and the summit, in code), `floodState.ts` (what the
rest of the map must know: water level, land hidden, nobody about) and
`webgpu/flood.ts` (the materials). `npm run check:mapa` checks its lengths.

| # | What is shown |
|---|---|
| 1 | The frame of the ark, then its planks, then the pitch darkening them, with scaffolds, timber, pitch pots and the family at work |
| 2 | Pairs up the ramp (lions, zebras, giraffes, bears, elephants…), seven sheep and seven goats, jars and baskets of food |
| 3 | The eight inside the door; it closes with nobody touching it; springs break out of the ground, then rain |
| 4 | Brown water climbs the ark's side and the trees by it; it lifts her while the trees go under |
| 5 | Sea to the horizon, the ark near, then small from high up |
| 6 | Wind and a lighter sky; the ark stops with no land in sight; on the last sentence its summit comes out, then others |
| 7 | The dove goes out over water and comes back; the second time she comes at sunset with the leaf, to Noé at the window |
| 8 | The family by couples, the animals, Noé's altar going up stone by stone, its smoke, clouds, and the rainbow last |

**Decisions**

- **The ark is made in code.** The model `ark-noah` has the right box
  (133 × 22 × 13 m, no bow, keel or rudder), but it is one closed piece: it
  can't be built up, pitched, or have its door open and shut.
- **Steps 1-5 have no place** (`"place": ""`): no name, pin or route. The card
  shows only the date.
- **The summit of steps 6-8 is made in code** (`floodRange.ts`), at `ararat`.
  The map has a height every 2.2 km there, a bare pyramid with a 27 % slope,
  and it showed above the water from the step's first second. Every other
  summit made is lower than the ark's floor, so none shows before the text says.
- **The water** is one sheet that follows the camera, with the sea's waves and
  no shore effects or copy of the frame. The map's sea level is untouched.
- **Step 4's trees** (seven acacias, there in steps 1-3 too) and a camera that
  stays with the land until second 10.7: with neither, the ark floated in every
  picture and nobody saw it lifted.
- **The rain** of steps 3-4 has rods of its own (`webgpu/flood.ts`) over the
  map's: a pixel wide, that was lost against a grey sky.
- **Shared fixes**: a flame's glow follows the flame, not its card (every fire
  of the map); `vfx.sweep()` clears the air at each step; on the summit, over
  the map's cloud layer, the sky's clouds are lifted above the camera.
- **Life size throughout**, step 5 too: the camera comes nearer instead.
- **The event «El arca se detiene»** is as it was. In the journey only the
  step's card shows.
- Step 1 is "hacia 2400 a.E.C." with a note: the Bible does not say how long
  the building took; the publications say perhaps some 50 years.
- Not in the Bible, so illustration: the looks of all eight, which kinds are
  seen, the window's place, the altar's shape, the colour of the water.

**Numbers** (2026-12-25, each step while it plays; the owner's PC; GPU p50 / p95).
"4K" is 3840x2160 with no limit on the frames; the scale is the picture's
(`pictureScale.ts`) in a normal 60 Hz page. The phone is the bench's proxy
(402x874, slowed CPU), not a real one.

| Step | 4K, GPU ms | 4K, fps | Scale | Phone proxy, fps (p95 gap, ms) |
|---|---|---|---|---|
| Jerusalén, 1 km | 14.1 / 15.9 | 63 | 0.88 | 37 (34) |
| 1 | 8.6 / 9.7 | 94 | 1 | 42 (34) |
| 2 | 9.6 / 10.0 | 91 | 1 | 28 (75) |
| 3 | 8.7 / 10.7 | 93 | 1 | 34 (69) |
| 4 | 10.6 / 11.5 | 73 | 1 | 29 (77) |
| 5 | 7.3 / 7.9 | 106 | 1 | 34 (54) |
| 6 | 7.5 / 8.1 | 104 | 1 | 39 (43) |
| 7 | 8.0 / 11.3 | 94 | 1 | 37 (57) |
| 8 | 7.8 / 9.1 | 101 | 1 | 23 (78) |

Taken before the last merge of `main`; the scale column also before the last
round of fixes. Step 4's p95 went from 10.9 to 14.3 ms between runs.

One long frame, cause not known: in 3 of 6 runs at 4K a single frame took
0.7-1.7 s, each time in another step (3, 4, 2), never in 5-8 or in Jerusalén.
Otherwise the longest was 171 ms. Other agents were using the PC: whether it is
the story, the map or the machine was not found out.

**Still weak** (a fresh viewer looked twice, at stills; most of what it named
was changed, and these are left):

- Steps 8, 2 and 4 are slower than Jerusalén on the phone proxy, by the CPU:
  its GPU takes under 1 ms.
- Step 4: the water is seen rising, the lift itself only guessed. Its trees'
  lower leaves look like grey scales close by.
- Step 6: the ark's touching ground is not seen; at 16 s the summit is a flat
  slab of sand with a hard edge.
- Step 2: dark patches on some heads seen near (Noé's too, and in step 7's
  close-up); both lions have manes.
- Step 7: the dove is smooth as plastic, and the sill's edge glares at sunset.
- Step 8: the flames are loose petals over logs that do not burn, nobody is seen
  laying a stone, and someone stands behind the altar's fire around second 14.
- The sons and the wives are townspeople.

### The eight texts (2026-12-25)

The owner said yes to the story and to its recordings on 2026-12-25 ("I accept
the Flood story and all the recordings you need"), and did not ask for people
outside the ark: step 3 shows none. The texts below were written by three
writers, joined by an editor and checked verse by verse against Génesis 6-9
(TNM, wol.jw.org) and for reading aloud; they are to be used word for word,
since each is a recorded clip. Journey: `diluvio`, title «El Diluvio». The
first text does not say that the land was different then, so the camera stays
near the ark while land is in view. Step 6: the peaks come out only on the
last sentence. Step 7: the dove's first flight is seen, and the leaf not
before the third sentence.

1. **Noé construye el arca** (Génesis 6:9-17, 22)

   La tierra está llena de violencia, y Jehová decide traer un diluvio. A Noé, un hombre justo, le manda construir un arca: una caja enorme de madera, de unos 133 metros de largo. La Biblia no dice en qué lugar. Noé y su familia construyen el arca y la cubren de alquitrán por dentro y por fuera.

2. **Llegan los animales** (Génesis 6:21; Génesis 7:1-10; Génesis 8:20)

   Faltan siete días para el Diluvio. Los animales llegan adonde está Noé y entran en el arca de dos en dos, macho y hembra. Pero de los animales puros, los que se pueden ofrecer a Jehová, entran siete de cada tipo. Noé también guarda comida para todos.

3. **Jehová cierra la puerta** (Génesis 7:11-13, 16; 1 Pedro 3:20)

   Noé y su esposa ya están dentro del arca con sus tres hijos, que se llaman Sem, Cam y Jafet, y con sus tres nueras. Son ocho personas. Entonces Jehová cierra la puerta. Ese mismo día, el agua brota de las profundidades y empieza a llover con fuerza.

4. **El agua levanta el arca** (Génesis 6:15; Génesis 7:12, 17, 18; 2 Pedro 2:5)

   Llueve durante 40 días y 40 noches. El agua crece y crece, hasta que levanta el arca del suelo. La tierra se inunda. El arca es una caja, no un barco, y no tiene timón, pero Jehová mantiene a salvo a los que van dentro.

5. **Un mar sin orillas** (Génesis 7:19, 20, 23, 24)

   El agua cubre hasta las montañas más altas, y ya no se ve tierra por ningún lado. Solo sobreviven Noé y los que están con él en el arca. Pasan 150 días, contando los de lluvia, y el agua sigue cubriendo la tierra.

6. **El arca toca tierra** (Génesis 8:1-5)

   Dios no se olvida de Noé ni de los animales. Hace que sople un viento, y el agua empieza a bajar. El arca toca tierra sobre las montañas de Ararat, que todavía están bajo el agua. Más de dos meses después, por fin se asoman las cimas.

7. **La paloma y la hoja de olivo** (Génesis 8:8-11)

   Noé suelta una paloma para ver si ya hay menos agua, pero ella no encuentra dónde posarse y vuelve. Siete días después, la suelta otra vez. Al atardecer, la paloma regresa con una hoja fresca de olivo en el pico. Así Noé sabe que el agua ha bajado.

8. **El arcoíris** (Génesis 8:14-20; Génesis 9:8-17)

   El suelo ya está seco, y Dios le dice a Noé que salga del arca con su familia. Los animales salen también, y Noé le construye un altar a Jehová. Dios promete que nunca más destruirá a todos los seres vivos con un diluvio. Y en las nubes pone la señal de su promesa: el arcoíris.

## The lake's purple hill (2026-12-23)

In «Calma una tormenta» the hills were purple and yellow with a hard edge:
the wash of Galilea beside Iturea's. Jesús and Pablo's journeys turn
"Territorios" on by themselves (`TERRITORY_STORIES`), so it was the strong
wash, and at dusk its flat colour is brighter than the land. The territories'
colours now go with the camera's height over the ground: none under 500 m,
whole from 2.5 km (`territories.ts` `setEyeHeight`), except on the territory
picked or under the pointer. So "Territorios" shows no colours from street
level. `?depurar`'s `groundView(5)` draws the ground without them.

## Looked at, playing and at phone size (2026-12-23)

Only looked at, nothing changed; the faults are rows in `open-map-work.md`.
- **The lake at phone size** (402×874 at 3×, `?memoria=baja`): Capernaúm's first
  houses come at 10 s and all by 15-20 s, the lake is drawn and its waves move.
  1 try. The storm plays and calms, but the card hides the boat at the end.
- **The territories' fade** (30 E.C., "Territorios" on, flown from 4 km to 130 m
  over Israel and back, a picture a second, 1 try): colour and border lines thin
  out together from about 2.4 km and are gone between 700 and 500 m. The same on the way up. No pop.

## The first seconds, wave 9 (2026-12-24)

Why the named people came late: their files arrive in under a second, but
their pipelines waited ~8 s behind some 55 kinds of town model in the warm-up,
which makes one at a time.
- **Turns** (`sceneWarm.ts`): a step's named people first (`WARM_STORY`), the
  rest of its scene after the houses (`WARM_CAST`), the next step's named
  people last. `story.ts` `cast(step)` says who they are, `models.ts`
  `prefer` and `ahead` ask for them. A tableau marks a thing the shot is close
  to with `"first": true` (Zaqueo's tree: its full model is read first).
- **Names** wait until their person has been drawn (`scene.ts` `nameStory`).
- **The temple**: who stands in a court waits until that town's great
  buildings are the ones drawn (`towns.ts` `courtsDrawn`): their heights are
  known before, while the last place's are still shown or the shader is made.
  Nor do they stand on a court built before the ground's finer tiles came: it
  is drawn 36 m under them, inside the hill, until its town is built again.
- **The white ground** was two faults: the coarser map left its hole for fine
  tiles whose shader was still being made (~1 s), and camera and people were
  set on the fine heights while the coarse map was drawn, so it was seen from
  below. Both streamed levels now share one material, asked for as the map
  opens; a tile takes the coarser one's place only once it can be drawn.
- **On a phone** the filmed camera puts its subject in the middle of what the
  card leaves free and opens the view up to 1.45 times (`cinema.ts` `covered`).
  Not in Cine, nor on desktop.
- **Nínive**: tableau `ninive`, Jonás and 20 Ninevites, some on their knees.
- **Room in a town**: the towns' new plan put a house on the crossroads where
  Jonás preached (14 of the 21 stood inside houses), and Pablo's guard in Roma
  in another. A tableau's `inTown` is now the metres its town keeps open round
  it (20 in both): no house, yard, stall or grown lane, the ground trodden or
  paved as its streets are (`townBuild.ts` `clearings`). Not the market: its
  place follows the plan, and it has a crowd and stalls of its own.
  `npm run check:casas` builds the towns round every tableau, staged account
  and life-size step in its year, and fails if anyone is in a house, a yard
  wall or a great building.
- **Names of who sits, kneels or lies** are over the body (`gaze.ts` `bodyOf`):
  for who lies, over the waist, not the feet. Under the water at the baptism
  that is still some 1.7 m of body away from Juan.

Seconds from the cut to the person's first frame, first story in a fresh tab:

| Step | Before, desktop | After, desktop | Before, phone size | After, phone size |
|---|---|---|---|---|
| Lázaro: Jesús | 9.6, 9.1 | 3.2, 2.9 | 8.5, 8.1 | 3.5, 3.4 |
| Temple: the boy Jesús | not timed | 6.3, 6.2 | 11.1, 14.1 | 6.7, 4.5 |
| Temple: María / José, who walk in | not seen, 14.6 / 11.3, 14.6 | 9.7, 9.7 / 10.1, 10.1 | 11.9, 14.3 / not seen | 10.9, 10.7 / not seen |
| Zaqueo: Jesús / Zaqueo | 11.9, 12.4 / 11.3, 11.8 | 2.7, 2.8 / 3.1, 3.1 | 8.8, 9.5 / 8.6, 8.1 | 3.3, 2.8 / 3.7, 3.2 |
| Bautismo: Jesús / Juan | 6.0, 6.6 / 6.3, 7.0 | 3.0, 3.0 / 3.0, 3.0 | 5.5, 5.5 / 5.7, 5.8 | 3.2, 2.8 / 3.2, 2.8 |

Desktop after: with the towns' wave 9 merged. The boy came at 5.1 and 5.4 s
before that merge: his town now shows sooner but on coarse ground, and is built
again on the fine one. The phone's other times are from before it.
Phone size: 402×874 at 3×, `?memoria=baja`, CPU not slowed; in the
first run other programs had the card at 98 %. A name stood over nobody 0.7 to
7.0 s before on the phone, 0.0 to 0.1 s after; 0.0 s on desktop. No white
ground in the pictures of the 8 desktop runs. Played on from the step before
(desktop) it is better too: names over nobody for 6.6-7.1 s before in the
temple (3 of 3) and 5.9 s at the baptism (1 of 1), 0.0 s after; the temple's
people come with the court, at 4.8-5.5 s, and none stands on the bare hill (4 of 4).

Cost (PC, uncapped, against the build before): a story step playing 0, +0.1,
-0.6 ms a frame and +16 MB of GPU memory; Jerusalén's street +0.4, -0.1 ms. It
was +0.4 ms in the story while the names were looked for every frame: in a
crowd somebody is always out of the picture, so the looking never ended.

### Staged moments, wave 10 (2026-12-24)

- **Weak moments staged again.** Nazaret: the crowd walks Jesús to the crag,
  he comes back through it along an open lane, seen from the front (Lucas
  4:29, 30). Baptism: Juan's arms hold Jesús (`carry` held, tilted); while he is
  wholly under, his name goes with him. Abrán kneels by the altar, his staff off
  his face; Abrahán's tamarisk is a sapling (0.2). Meribá: the camp lights no
  fire within 45 m of a tableau (`camp.ts` `lightFires`). Lázaro: the stone
  behind the passage is dark and no grass grows inside. The writing on the wall:
  the king, the letters and Daniel in one shot. Amalec: a shot of Josué ahead of
  his men. Galeed: the cairn is broad and tumbled, Lea out from under the card.
  Jonás falls 5 units from the side, not 7.5, and the shot follows him.
- **New.** Jacob: Sucot (Génesis 33:17), the field and the altar at Siquem
  (33:18-20), Raquel's pillar (35:16-20), Isaac at Mamré (35:27). Pablo:
  Cesarea (Hechos 27:1, 2), Sidón (27:3), Bellos Puertos (27:9-12), Malta's
  fire (28:1-3), Puteoli (28:13, 14). Not told by the Bible: how many people,
  what they wear, the meal at Puteoli.
- **Tools.** `+fire`: sticks, with flames only while the step plays (a
  `seek` shows none); no smoke, whose puffs show as squares so near. The
  fields' own trees (`farmland.ts`) now stay out of a tableau's `bare` too:
  an olive's leaf had hung before the lens at Siquem.
- **`npm run check:casas` plays the scenes told in code** (`tales.ts`,
  `gabaon.ts`, `babylon.ts`, `stages.ts`) every 0.5 s. Left out, because the
  place is known only on the drawn map: Jericó's march (it follows the walls as
  drawn) and how far out in the river the baptism is. It found, and these were
  moved: Gabaón's rout through Maquedá's houses, the end of Elías's run
  inside Jezreel, and Babilonia's troops and Persians in houses and walls.
- **Left bare.** Mahanaim and Penuel (angels, a wrestling clip), Pablo's ship
  steps, Malta's viper and wreck (no models).
- **Every thing of a kind is drawn.** A tableau with several `+seat` showed only
  the last (one mesh a name); each has its own mesh now.
- **Cost** (draws / M tris, 1280×720, the same seconds before and after):
  Nazaret 168-203 / 2.7-3 to 172-236 / 2.7-2.9; Amalec 60-95 / 1.2-2.6 to
  60-101 / 1.2-2.7; Galeed and Meribá the same; the writing 48-73 / 1.1-1.3 to
  67-90 / 1.3-2.0 (the king and the hall are in the shot now). The new steps:
  46-70 / 0.4-1.1 at sea, 99-113 at Sucot, 129-167 / 2-2.3 at Raquel and Mamré,
  108-210 / 1.8-2.8 at Puteoli and Cesarea.
- **Flames against the sky blow out to white, hard-edged patches** (`webgpu/vfx.ts`
  or the post-processing; the cause was not looked for). At Malta the camera
  stands higher, so the ground is behind the fire.

### The moments on water, wave 11 (2026-12-24)

- **Pablo's six ship steps** (`voyage.ts`, a table per step; drawn by
  `tales.ts`). Mira: the small boat rows Pablo, Lucas, Aristarco, the centurion
  and a soldier from the ship of Cesarea to the grain ship. Cnido: her bow in
  the seas, three hours of the day at the cuts and a line on the screen for the
  many days. Salmone: past the cape. Cauda: the euroaquilón, blowing toward the
  west-south-west, the mainsail gathered up, four doubled ropes passed under
  the hull one after another and hauled tight. Siracusa: at anchor, three days.
  Regio: the travellers at the bow, Italia ahead. Told: the ship of Alejandría,
  the wind, the island, the ropes, the three days (Hechos 27:5-17; 28:12, 13).
  Not told: who stands where, the small boat, how the ropes were hauled, the
  hours. About 30 people are drawn of the 276 (27:37). Not shown: the skiff
  hoisted in (27:16, 17), the figurehead of the ship from Malta (28:11).
- **Malta**: a whole ship lies aground and heeled off the beach behind the
  fire. The breaking up (27:41) and the viper are not shown: no models.
- **Jonás**: the sailors stood half a metre over the deck; its height is now
  read off the model (3.4 m over the keel, 4.7 fore and aft). Two men carry him
  laid across their arms and he goes over the rail; he floats beside the hull
  with his name until the fish has him at 15.6 s, then both are gone. No
  throwing clip: they stand with their arms out.
- **The lake's storm**: the blades follow the water as drawn; drops fly off
  the bow as it goes down (`breakOn`), in two pictures and many sizes.
- **Baptism**: Juan stands a step farther in, so two bodies are seen; Jesús's
  name is on him. They stand in the river where it is drawn.
- **The camera goes up and down with a ship** (`@ship`, `@pablo`, `@jonas`),
  and is kept over the waves as drawn, not over still water (`scene.ts`
  `waterLevel`): in a storm it was under them.
- **`npm run check:casas`** also looks that whoever a boat carries stands in the
  hull, on its planks. It fails with the old deck height.
- **A fresh viewer found, left:** Malta's ship is whole and the viper cannot be
  seen; the great fish is a smooth dark shape and the swallowing does not read;
  Jesús asleep is behind a plank of the stern and no water fills the boat; the
  headwind at Cnido is only told by the line on the screen; no town at Cnido
  or Siracusa, no port at Regio; the ropes at Cauda look stiff; bodies end in a
  hard cut at the Jordán's water; rain rings lie on hulls and in the air
  beside them (`webgpu/weather.ts`).
- **`window.mapa.seek` in a storm** (a testing tool): the sea runs on and the
  camera stays, so a close shot of a ship can end under a wave. Look at these
  steps while they play.
- **Cost** (draws / M tris, 1280×720): the ship steps 49-109 / 0.5-0.9, the bare
  map at Mira and Cauda before 175 / 1.7 and 28 / 0.4; Malta 65 / 0.6 to 67 /
  0.7; the baptism, the lake and Jonás the same as before.

### The moments on water, wave 12 (2026-12-24)

- **The storm on the lake** (`tales.ts`, `storyTimes.ts`), in the order of Marcos
  4:35-41: the crossing at evening; Jesús asleep on the planked stern, his head
  on a cushion; the waves over the side and water in the boat; Pedro and Juan
  bend over him; he stands, his hand raised; the calm. Not told: who woke him
  and which cushion (the study note on 4:38 gives a helmsman's fleece or a
  sandbag).
- **The baptism** (`stages.ts`): the two stand apart as he is laid back, and the
  water darkens round each body in place of a hard cut.
- **The dark band**: `terrain.ts` paints linear light and `scene.ts` reads the
  picture as sRGB, so the whole painted map is drawn darker than its photo (a
  hill of 0.10 at 0.01). The atlas was tuned that way, so the paint stays; the
  far land's darkness is lifted only from a low camera (`webgpu/ground.ts`,
  `FAR_LAND`). `groundView(6)` turns the lift off to compare.
- **Pablo's ships** (`voyage.ts`): Mira, the boat goes from one ship to the other
  and they climb a ladder; Cnido, the wind on her bow, her sail half gathered,
  a pennant; Siracusa and Regio, a town on the shore made of the map's own
  houses (its shape is not from a source), and at Regio the sail is gathered up.
  Nobody is seen to land at Regio. A ship within about 500 m of the coarse
  coast floats over shallow ground painted as sand: keep her further out.
- **Jonás's fish** (`greatFish.ts`): made in code, with jaws that open, an eye, a
  gill and fins. Jonás 1:17 says only "un gran pez".
- **Cost** at 2560x1440 by 1.5 (the owner's game and other agents running, so
  pairs only). The far land's lift, on and off in one page at full sharpness,
  GPU ms: Cauda +0.1 of 12.3, Mira +0.5 of 14.5 (3.4 %, 10 pairs of 12 slower),
  Regio and the storm over Jerusalén nothing measurable. It works by the
  camera's height over the sea (whole under 500 m, gone at 3 km), so far hills
  in low views of the land are lighter too. At the map's own scale (it stayed
  at 0.667) the GPU time is as before: the lake storm 10.5-10.8 ms, now
  10.3-10.5; Cauda 8.9 (and one disturbed 15.5), now 9.0-9.2. The lake storm
  makes some 40 % more draw calls (128 against 90 on average, 259 at 13.5 s,
  as he stands); its triangles are the same but for that second. Its frames:
  18.9 and 21.3 ms before, 21.4 and 21.2 now: not settled.

## The first seconds, wave 11 (2026-12-24)

Why models of the temple step were "drawn late", per model. Two causes:

- **The teachers and the others (5.2-6.5 s)**: a fault. Each kind of person has
  a pipeline of its own that takes the GPU driver 0.15-0.4 s, and the warm-up
  made them one at a time, the copies long placed. Now up to four wait for the
  driver at once (`sceneWarm.ts` `enqueue` `together`; one on phones). Only
  the waiting overlaps: three keeps one state for the compile under way, so
  the next starts once the one before has asked for all its pipelines
  (`asyncPipelines.ts` `whenAsked`). Two real `compileAsync` at once
  are not safe.
- **María and José (3.5-4.3 s, at times 10)**: the same queue, behind the boy's
  finest level. Their pipelines came just before or just after the cut at
  4.2 s; the next shots don't show them until the camera turns at 9.3 s, so
  who missed the first shot came 6 s later. Waiting for the driver together
  mends it on a quiet PC. (Each person's lightest level before anybody's finest
  was tried too: no effect on desktop or at phone size, taken out.)
- **The Temple (10 s)**: no fault. No shot looks at it before that: on a settled
  page it is not among the drawn at 0.5, 2, 4, 6 and 9 s of the step, and is at
  10. The colonnade and the wall behind the people are other models.

Seconds from the step's cut to the first frame, fresh tab, the step opened 0.3 s
after the map can be used, builds in turns. Quiet PC, 1600x900: three openings
each and a fourth, filmed (that build still had the order of levels told above):

| Model | Before | After |
|---|---|---|
| The boy Jesús | 2.97, 3.15, 3.27; 3.59 | 3.24, 3.38, 3.40; 3.42 |
| María | 3.72, 3.71, 3.68; 4.22 | 3.24, 3.38, 3.40; 3.42 |
| José | 4.16, 4.14, 4.10; 10.3 | 3.24, 3.38, 3.40; 3.42 |
| Pharisee, Levite | 5.19, 5.42, 5.35; 5.87 | 3.40, 3.58, 3.65; 3.88 |
| Townsman | 5.40, 5.63, 5.56; 6.08 | 3.92, 4.03, 4.06; 4.26 |
| Elder | 5.82, 5.84, 5.98; 6.50 | 3.92, 4.03, 4.06; 4.46 |

PC with other programs on the GPU (30-60 %), 1280x720, six openings of main, five of this:
teachers 8.1-8.6 -> 5.0-5.8, townsman 8.5-9.0 -> 5.5-6.3, elder 9.0-9.5 ->
5.7-6.4 (one of main's at 4.4, drawn as a card). María and José at 9.6-9.9 and
10.1-10.3 in both builds: they miss the cut at 4.2 s. Phone size: no change
(teachers 6.4-7.6 s, ten openings each), one at a time there on purpose.

The cost: the boy himself is 0.1-0.4 s later, and between 2 and 7 s the frames
are longer, since the shaders are written closer together and the people are
there to draw: over 33 ms 17-21 against 14 of some 230 on the quiet PC, 30-37
of 160 against 16-23 of 200 on the busy one.
Jerusalén's first houses on a plain flight (theirs wait together too): quiet
3.71, 3.61, 4.02, 3.83 -> 3.08, 3.29, 3.60, 3.47 s; busy 4.60, 4.70, 5.10, 4.79
-> 3.84, 4.22, 4.33, 4.11; in three pairs before those, as the load rose, 4.76,
4.97, 6.47 -> 5.10, 5.40, 5.79.

**Names**: a tag needs people.json, asked for only in the browser's idle time,
which a story opened at once doesn't leave (up to 4 s). `chooseJourney` asks for
it now. Tag after its person on the quiet PC: at most 0.17 s in 8 openings
(temple 4, Lázaro and Zaqueo 2 each), up to 1.2 s on main in the same runs. The
cause fits: with 6 s of idle page before the story, main's tags came within
0.17 s too (2 openings). The 2-3 s reported before were not seen again.

**Long frames** of a cut: the near roads' mask (`roads.ts`) laid all its
stretches in the frame of the cut, 17-29 ms. Now it gathers them for 4 ms a
frame and paints once, the same texels as before in three views. (In the
queue of the other work it waited behind the towns: no near roads for over 6 s
at Zaqueo's cut.) They are painted 0.6-1.05 s after a cut, 0.65 on main.
Longest frame in 5 s, page settled at Jerusalén, a probe of its own (not
`--hitch`), four rounds each (the last two of the final build):
opening Babilonia 172, 172, 203, 181 -> 134, 150, 147, 149; its feast 86, 92,
78, 85 -> 87, 81, 97, 78; Jesús 126, 86, 74, 144 -> 66, 64, 278, 120 (the 278
came once, 2.8 s after the cut: not explained); Getsemaní 68, 66, 80, 91 -> 118,
58, 69, 62; the temple 76, 70, 80, 84 -> 71, 70, 70, 63; Lázaro 117, 95, 92,
70 -> 71, 66, 56, 73. What
is left is in open-map-work.md.

Checked by the main session after the merges (final main, loaded PC, the
temple step opened at once on a fresh page, 1920 wide): the boy at 4.5-4.6 s,
the teachers at 5.1-5.2, townsman 5.5, elder 5.7-5.8, María and the Temple at
9.9-10.0, José at 10.3-10.4. On the builds before (same load): teachers at
7.2 and 8.2 s. So the teachers' gain holds on a loaded PC, and the 3 s goal
is not met: María and José still miss the first shot there. Names were on
their people; no uncaught errors in six openings; `?memoria=baja` opened
Lázaro clean. Left mid-step (the page changed 1.2-1.3 s after a step opened,
with shaders still being made) by the home page, by a full page change and
Back, and by reload: the map came back each time, nothing off the ground, no
wrong slots or walks. With `?depurar` two console errors come as the device
is freed (three's GPU timer: "Error resolving queries ... Buffer was
unmapped"); none without it was looked for.

### The moments on water: the main session's review before merging (2026-12-25)

Merged build (82d61c8 plus the branch), five reviewers and a second agent to
refute each code finding; pictures in `bench/results/merge-water12/`. Types,
lint, `check:mapa`, `check:casas -- --all --max 0` and the build pass; the 366
titles and texts of `journeys.json` are identical; the voice dry run is still
1 clip. No uncaught error on a step opened as the page starts (lake, Mira).

Gone, of what the outside reviewer held on the old build: the camera through
the lake boat at 13 s, Jesús inside the stern bench, the reflection's straight
edge, the black band of land (dark olive and flat at Cnido still).

New with the branch, to fix:
- Pedro and Juan jump 1.4-1.7 m in one frame at 9.4 s of the lake step, in
  plain view (tales.ts places them at the stern from `C.wake - 1`; the shot
  cuts at 10 s), and slide back in the last tenth before the cut at 12.7 s.
- On a page just opened the stern planks and the pillow are drawn before the
  boat's model has come: Jesús lies on loose boards on the open lake for about
  a second. The same for Pablo's ships: pennant, ropes and ladder in the air,
  named people on the sea, up to 5 s after opening.
- `untagged` also takes the person out of tapping (inspect.ts storyTargets).
- The far land's lift: far land already bright turns greyer (Moab from
  Jericó), the drifting cloud shadows are lost on lifted land, and the bank's
  `fwidth` now sits inside an `If` and is worked out twice.
- Small: the water in the boat and the baptism's collars are drawn twice
  (transparent, double-sided, no `forceSinglePass`); the fish is 14 draws.

The lake step's draw calls, settled: the 259 at 13.5 s are the far shore and
26 far towns drawn in the view and again in the water's mirror (119 + 98 + 26
+ 16 models), not the boat's new things (4 draws). What the branch does add:
four hard cuts instead of one, and each wakes the models' empty draws for 2 s
(webgpu/models.ts, the jump rule): 230-390 model draws a frame after a cut
against 75-105. Not timed on a quiet PC.

Still there from before, not this branch's: oars that move with nobody at
them (lake, Mira); boats, ships, trees and people that arrive 0.5-2 s into a
played step; at the baptism Jesús behind the reeds from 19.5 s with his name
over the bush, and the dove behind Juan's name from 14.7 s; at Cauda the rain
rings on the deck and the men (8.5-12 s), the hauling men's cloaks drawn into
spikes, a water-coloured patch on the deck at 10.5 s; names bigger than the
boat at Mira, Cauda and Jonás's storm; Jonás upright on the water in one of
two plays at 13 s; the fish's upper jaw an open tube and the sea seen between
the jaws at 16.25 s; Regio's sail over the people in the deck shot; a pale
band of still water with a straight edge before Siracusa and Regio.

## The first seconds, wave 12 (2026-12-24)

- **People of a level share one pipeline.** Each kind of person had its own
  shader text (its colours, clips and bones written in it). They are numbers in
  a buffer now (`models.ts` `kindRow`, `dress.ts` `zoneOf`), so people and
  beasts with the same kinds of pictures share the nodes (`bodyMaterial`). Apart
  still: one for each level of detail (the vertex layouts differ), the fades,
  what people carry (`kit`), the shadow passes, and anyone with a different set
  of maps. Houses and trees keep their own.
- **A story's people go in the loose list** (`scene.ts` `pushLoose`): they
  are placed at once, without placing the whole city again. A step's named
  people have their first level asked for before the crowd's, and a draw whose
  pipeline is already being made doesn't wait in line (`WARM_KNOWN`).
- **Long frames cut into steps**: a garment is sewn in about half the time and
  over frames (`garments.ts` `sewSteps`; 138 models sewn with the old code and
  the new give the same 3.2 million numbers), workplaces are looked for in steps
  (`countryside.ts` `search`), Babilonia's feast is laid a table a frame.
- A fault on the way: a crew standing still, kept through a new choice of
  workers, was posed again with the list unchanged, so nobody wrote it to the
  GPU (99 copies at the temple). The search in steps chooses again, which
  showed it. Only new crews are posed there now.

**What the people wait for now is the temple's court**, in either build
(`tableau.ts` `footing().built`), read from the towns' own log
(`towns.workStats().log`), PC loaded:

1. Jerusalén is asked of the towns' worker 0.6-1.3 s after the step opens and
   takes it 3.0-5.7 s (`towns.ts`, "post build" to "got built jerusalen").
2. If a ground tile came in meanwhile ("other ground now", 5 of 8 openings),
   `groundIn` holds the early showing up to `TILES_WAIT_MS` (3 s from the
   job's start) more, or the town is built again: "early: begun" at 8.1-8.8 s,
   against 4.6-6.3 when no tile came.
3. Shown 0.2-0.5 s after that.

So the gain is seen only from the court on. Seconds from the court (its copy
there) to each one's first frame, builds in turns, PC loaded (GPU 50-98 %).
Phone: `?memoria=baja`, 402 wide. Openings where the court never came in the
12.5 s are left out:

| Size, openings | Who | Before | After |
|---|---|---|---|
| Phone, 5 and 5 | the boy | 0.43, 0.50, 0.76, 0.99, 0.42 | 0.27, 0.48, 0.34, 0.30, 0.51 |
| | teachers | 0.43, 1.76, 3.02, 1.84, 2.50 | the same as the boy |
| | elder | 0.43, 2.62, 4.24, 2.91, 3.54 | the same as the boy |
| 1280x800, 3 of 5 and 4 of 5 | all | 0.70, 0.77, 0.76 | 0.56, 0.47, 0.55, 0.51 |
| 2560x1440 at 1.5, 11 of 12 and 10 of 12 | all but one opening | 0.45-1.20 | 0.25-0.75 |
| | elder, that opening | 2.16 (the boy 0.63) | - |

From the step's cut they are no sooner on this loaded PC, as the court comes
when it comes: at 2560x1440 people at 5.6-10.4 s before, 4.9-11.8 after; phone,
teachers 7.6-9.0 before, 4.2-10.0 after. The 3 s goal is not met.

**What the shared shader costs to draw: nothing that can be measured.** The
temple's crowd paused, 3840x2160 drawn (`--nitidez 1.5` at 2560x1440 at 1.5),
quiet PC, GPU ms, median of 20 half seconds, three rounds in turns: main 27.5,
27.4, 27.7; shared, its table in a storage buffer 27.6, 27.5, 28.1; in a
uniform buffer (kept) 27.8, 27.0, 27.4; nobody dressed at all 27.0, 27.0, 26.8,
so all the dyeing is ~0.5 ms. (Two rounds on a busy PC had said +10 %.) The
bench at the same size had one pair a scene, noisy: street 35.6 ms a frame, p95
62.9, against main's 37.9 and 76.7; the feast 19.8 and 42.2 against 35.8 and
49.3, unsettled.

**A level just made ready is drawn at once.** The cull puts the copies in a
level as soon as it is ready, but by the code a draw made more than 2 s earlier
stayed hidden until a read-back found them. A level's draws are awake now from
the moment it is ready, and while a copy fades into or out of it (`models.ts`).
Found by reading, not proven by a test: the script that looked for blinks (one
play a step and build) can't tell a new draw from a hidden one for up to a
second. The lake boat's hull, which the review of the water stories saw vanish,
was not caught vanishing in either build (found and mended since: "the
review's points, second round", below).

"Is this copy there and its kind drawn?": `models.seen(inst)` (`scene.ts` asks
it for the name tags). It stays true once a kind has been on screen, so on a
replay it says yes before the new copy is drawn; it is a read-back late, and a
card counts as drawn.

### The first seconds, wave 12: the main session's review before merging (2026-12-25)

Merged build (3bc8422 plus the branch). Types, lint, `check:mapa`,
`check:casas -- --all --max 0` and the build pass; the voice dry run is still
1 clip. Looks in one tab (`bench/results/merge-people12/`): the temple at 12
opened as the page starts has its court, teachers and Jesús by 6 s; the feast
frozen at second 10 has its tables on the first picture; no uncaught error.
Three readers of the code and a second agent to refute each finding, in Node,
no browser:
- The garments' "identical output" holds: 264 cases (44 kinds, 3 levels, both
  picture sets), 1,044 buffers, 6,023,808 numbers, 0 differences.
- **The shared pipeline reaches only the far level.** Every person's and
  beast's levels 0 and 1 carry an occlusion map (62 of 62 materials, the same
  picture as roughness; level 2 has none), and `bodyMaterial` shares nodes
  only when there is none (`plain`, webgpu/models.ts ~1503). So near levels
  still build their shader text per kind and still wait their turn.
- **A level just made ready can leave its copies undrawn for up to 1.5 s**
  (older than the branch; 2bc698b does not cover it): the draw's own warm sets
  the level's bit for the cull while sceneWarm.ts still hides its meshes
  (`userData.waits`, up to WARM_DRAWS_FOR) for everything the water mirrors
  (boats, ships, houses) and every model the step did not ask for. This fits
  the lake boat's hull vanishing. The water agent found a second way to the
  same picture: a draw whose list was empty for 2 s is hidden, and a copy that
  changes level into it is not drawn until the next read-back (Jesús at the
  baptism at 2.4 and 18.7-18.9 s); on a fresh page `seen` is set when the draw
  is made, so a shader that takes over 2 s arrives already counted as empty.
- New with the branch, small: a town's workplaces vanish and come back when
  its fields change twice before the stepped search has run (countryside.ts
  ~936: Jerusalén 30 went 2, 0, 1 where it was 2, 1); kept still crews stay
  frozen up to 1.4 s after a cut close to them when the ground arrived just
  before (the crew fix 0e0cf1f); the feast plays its first 9 frames without
  furniture if its idle task has not run; `loadAsked` puts the next step's
  people ahead of this step's crowd when a page opens straight into a story;
  one sewing step is still up to 27 ms in Node (every look of a kind in one
  step); the colours' new weight cut changes 41 of 348,000 face texels.

### The moments on water: the review's points, second round (2026-12-25)

Seen at 1280x720 in a headless Chrome of its own: pages just opened with the
step chosen at once, and played steps. Pictures in
`bench/results/water12b/`. Nothing was timed.

Fixed:
- Lake: Pedro and Juan change places on the two cuts (10 and 12.7 s, `C.there`
  and `C.stands`), no longer in view.
- What is made in code (stern, pillow, bilge, oars, ropes, ladder, pennant,
  crates, bow spray) and whoever rides a hull wait until that hull's model has
  been on screen (`voyage.ts` `drawnModels`, filled by `inspect.ts` `setStory`
  from the list `scene.ts` already makes with `gpuModels.seen`). This holds
  for the first time a model comes; see "Not fixed" for the second.
- `untagged` keeps the person tappable; only the tag goes (Juan tapped at
  14.8 s of the baptism opens his card).
- `forceSinglePass` on the bilge and the collars; the fish is 5 meshes, not
  14; stern and pillow are one.
- Fish: snout closed, a tongue fills the back of the mouth, the floor is
  nearly flat (the sea lay in it as if through a hole).
- Jonás in the water: he stood on the bare wave, but the drawn sea is lowered
  round a hull (`waterCuts`). `seaBy` in `tales.ts` lowers his the same way.
- Baptism: Juan has no tag while Jesús passes behind him or the dove comes;
  the growth on Jesús's way down the bank was moved aside.
- Cauda: the hull's cut in the waves is wider in the deck shot (the sea came
  through by the step to the bow), and the bow spray starts outside the planks.
- Aboard, people under 60 px tall: one name a boat, 26 px higher
  (`inspect.ts` `SMALL_ABOARD`).

Not fixed, `webgpu/models.ts`: **a model vanishes as it changes level of
detail.** A draw whose list was empty for 2 s is hidden, and when the cull
moves the copy to that level nothing is drawn until the next read-back.
Logged on Jesús at the baptism: level 1 to 0 at 2.4 s and 0 to 1 at 18.7-18.9
s, him gone and his name left (`play2-bautismo/p18.81.jpg`, `watch.json`).
The review's lake hull at 2.3-2.7 s fits it (2 s after the cut); that one did
not come back in two plays here. On a page just opened the same happens when
the finer level comes in: `seen` is set when the draw is made, and its shaders
can take over 2 s, so it arrives already "empty for 2 s". The hull is drawn,
goes for some 0.3-1 s, and returns, with the crew left on the sea
(`fresh-cauda-1`, `fresh-cauda-2`, `fresh-lago-1`). Suggested, not tried: set
`d.seen` to now where `warmDraws` marks a draw ready, and keep the main draws
of the levels next to the one shown.

Not fixed, `webgpu/weather.ts`: the rain's rings lie on the ground's height,
which over the sea is still water; a deck in a trough is under it. Suggested,
not tried: no rings where that height is the sea's.

Seen once, cause not looked for: at 7 s of a played Mira every person drawn
black in one still (`play-mira/p07.01.jpg`); not in a second play.

Checked by the main session on the merged build (ce3d379 plus this round,
2026-12-25, one tab, `bench/results/merge-water12b/`): types, lint,
`check:mapa`, `check:casas` and the voice dry run as before. The lake step and
Cauda each opened once on a page just started, a still every half second: bare
sea, then the boat or ship with everything aboard; no boards, ropes or people
without a hull, and no hull seen to vanish (one opening each, so the fault the
agent saw in two of four openings is not ruled out). Pedro and Juan are by the
mast at 9.3 and 9.6 s and at the stern at 10.1 s. No uncaught error.

### The first seconds, wave 12: the review's points, second round (2026-12-25)

One headless tab at 1280x720, main (a930fbd) against the branch, other
programs on the PC's graphics card; stills in `bench/results/people12/`
(`r2-*.jpg`). No bench.

- **Nothing vanishes as it changes level of detail.** The cull is told which
  levels are shown in this very frame (`LEVEL_SHOWN` in the loaded mask,
  worked out before the cull, not after), and a draw the scene still hides for
  its warm (`userData.waits`) does not count. A copy whose level is not shown
  asks for it (`ASK_SHOW`) and stays in one that is: the next lighter, else a
  finer one, else its card. Seen, one opening each a
  build, looked at some nine times a second: the lake opened on a fresh page, the hull
  gone 255 ms before and never after; Cauda, 164 ms and never. The baptism's
  own changes did not blink in two plays of either build, so they were forced
  (`setLodScale`, Jesús between levels 0 and 2): gone 226-286 ms in each of
  three changes before, in none after. It was both faults of the review.
- **A cut wakes the empty draws only until two read-backs have told which are
  needed**, not for 2 s; a step's own models keep the 2 s. Model draws shown on
  the lake after the cut at 12.7 s: ~110 before, ~66 after. Frame time not
  measured. A copy that comes into view later in a shot, of a kind nobody else
  shows, comes a read-back late, as it always did after the 2 s.
- **Near levels share the people's pipeline.** The occlusion map is read
  through the drawn material (`gi.ts` `materialReference`) and counts in
  `shape` only when it is the roughness picture. Sets of nodes for the lake's,
  the baptism's and Cauda's people: level 0, 6 and 9 kinds in 2 (body and kit),
  level 1, 8 kinds in 2. On the temple step the near levels of the kinds that
  come after the first three are ready 0.7-1.2 s sooner (4.2-4.8 s against
  5.4-5.6; those with a kit 0.3-0.7 s), three openings each. The people are
  first seen no sooner (3.9-4.4 s in both; María and José in one of the three
  new openings only at 9.8 and 10.2 s, the first shot missed): that is the far
  level, and the court. Pipelines made in the 12.5 s did not fall (141-153
  against 127-144): more of the later warms (the fades) get done in that time,
  which may not be all of it. Ten kinds from close by, a fresh viewer: "no clear
  renderer difference in any pair".
- Workplaces stay through any number of layouts of the fields, until their town
  goes (Node: Jerusalén 30 goes 2, 1; it went 2, 0, 1).
- Still crews a cut comes close to move from the same frame (Node: 50 copies
  frozen for 85 frames before, none after).
- The feast lays each table as it is made, and joins them at the end (Node: all
  there by the 9th frame, the first in the 1st; before, nothing till the 10th).
- `loadAsked`: the step's named, its crowd, then the next step's.
- Garments: a step is one garment of one look (Node: the girl's longest 6.9 ms,
  27.5 before; the 264 cases still identical). The longest left is one garment,
  Lázaro's windings, 13 ms.
- The dyes' weight cut is at 0.075: 0 of 174,000 samples differ by 1/255 or more
  (1,873 at 0.046, the same samples).

A correction: the look of the first round called "the lake" was
`goToStep(9)`, the widow's son of Naín; the lake is 10.

Checked by the main session on the merged build (a930fbd plus this round,
2026-12-25): types, lint, `check:mapa`, `check:casas`, the voice dry run as
before. Looks in one tab (`bench/results/merge-people12b/`): the temple at 12
on a page just opened (people and court together from 4 s, each kind in its
own colours and clothes), the baptism played, a still a second (Jesús and Juan
in every one); no uncaught error. Two readers of the code in Node, each
finding checked by a second agent; the near levels' sharing was found sound
(every picture read by the drawn material's reference). Left, all small:
- New: what only the water's mirror sees (a level out of the main view) now
  wakes, shows 2 s, sleeps and asks again, so its reflection blinks about
  every 2 s where before it was gone for good after 2 s (the read-back takes
  the main cull's counts only; models.ts ~2689, cullFor ~2972).
- New: with life off (reduced motion) a copy can rest at the wrong level:
  ASK_SHOW wakes the draw but asks for no frame (the settle frames of the
  antialiasing hide most of it).
- Older, now a visible mismatch: a copy's shadow still moves to the new
  level's caster while that is asleep or waits (`by` from the loaded bits,
  ~1153); and past the last level a copy goes into a card that is loaded but
  still hidden by sceneWarm (~1060: CARD, not CARD_SHOWN).
- The still-crew fix works only when a cut moves the target over 250 m
  (countryside.ts ~771: inside choose()); a closer cut can still show frozen
  workers up to 1.4 s.

### The first seconds, wave 12: the leftovers, third round (2026-12-25)

In Node, `readBack` and the mask code of main (5cf12da) and of the branch as
they are, the cull ported by hand; then two openings of the new build in one
tab (`bench/results/people12/r3-*.jpg`). Nothing was timed.

- The water's mirror: its cull (`mirrored`) asks for the levels it uses even
  when shown, and for the fade draws. Node: a boat only the mirror sees went
  every 2 s for 0.2 s, now never. On screen only a boat the main view
  sees too was looked at (lake, forced levels): its reflection stays. A
  stand-in only the mirror sees still sleeps after 2 s.
- A still map (life off): waking a sleeping draw asks for a frame. Node: a copy
  that crossed to level 0 rested at level 1, now reaches 0 in 0.3 s.
- Found on the way: a draw's 2 s ran on while the map rested, so the first
  frame after a rest had no models at all until the read-back (Node: 0.07 s
  with none, now none missing). They count time with frames now
  (so after any frame over 0.5 s they also sleep that much later).
- Shadows: a bit a cast list (`CAST_SHOWN`), as for the levels; meanwhile a
  shown level casts. Node: the shadow gone 0.13 s at a change, now never. Shadow
  maps are off by default, so this shows only with `?sombras=1|2`: looked at
  with 2 at the temple, a teacher through four forced changes: no shadow list in use was
  hidden, and he is in every still looked at (in the first change the log lost
  his body, drawn by something made after it listed the draws). Main was not
  looked at with shadows on, so the screen shows no harm, not the cure.
- Cards: past the last level a copy goes into a card only when it is shown.
  Till then one just past the limit (1.5 times) stays in the last level, the
  rest keep their stand-in. Node: 1.5 s with nothing before, now none.
- Still crews: a cut is told by the camera's own jump, at any distance (Node,
  a cut to a kiln 68 m away: 6 copies frozen for 85 frames, now none).

#### Checked by the main session on the merged build (2026-12-25)

A code-only review (one reader in Node, each finding run again by a second
agent) found the bits sound (highest used 18 of 32, never through a float), the
mirror's flag reset, no endless asking for frames, and the crews' cut rule not
firing on a push-in or once a frame in a flight. Three small points:

- Fixed here by the main session: the sleep clock moved every draw's `seen` by a
  whole long frame but not the jump's mark, so one frame over 0.5 s after a cut
  left every draw the cut woke awake for 2 s; and with every frame over 0.5 s no
  draw ever slept. Now a long frame counts for half a second and the mark moves
  with its draws. The reader's Node run on the fixed file gives main's figures
  again (0.26 s, 0.06 s, 0.55 s; 1 of 11 awake at the end).
- Left: the mirror's cull keeps awake the levels of models it never draws
  (people, animals, trees: `reflects()`), wherever a camera under 600 m looks
  across water. A `REFLECTS` bit a model in the mask would cure it.
- Looks (1280x720, a fresh page each): the lake step played twice, a still every
  0.7 s and every 1.5 s: boat, sleeper, Pedro and Juan in every still from the
  first with a boat, no errors. Jerusalén with `?sombras=2` from 6 km to 200 m
  and back: houses, temple and walls in every still, no errors.
- Not new, found on the way: with «Animación» off the map never rests at
  Jerusalén or Hebrón (about 57 frames a second for 30 s with nothing moving);
  it rests after 11 s at Capernaúm. The build before this round does the same,
  frame for frame.

## The outside review's faults, wave 15 (2026-12-25)

What the review of recorded clips found in the filmed boat, baptism and temple
steps (open-map-work.md, "review12"). Each step was recorded warm at 1280x720,
three plays of `main` (e5505827) and three of the fixed build. Sheets, before
and after: the main folder's `bench/results/stories15/` (`-after-`: before the
fix of the storm carried over a cut; `-final-`: the last code, three plays of
Cauda, Siracusa and the lake, one of the other boat steps).

**Already gone on `main`** (the clips were older, 9742a86; three plays of
`main` agree, and nothing was changed here):

- The camera through the boat (`jesus` 10, 13 s): the shots cut hard there.
- Jesús in the stern bench, and the foot under the hull: he stands on the
  stern's planks from 12.9 s on.
- The baptism: his way out is clear of plants, he is in view to the end, and
  Juan's label is away while Jesús goes in, while the dove comes and while he
  goes out.
- The far ship behind Jonás's label: the label stands over it, on a stem.
- Things that came ~2 s late. The boats of the lake, the men and
  trees at the baptism and the ship at Cauda are there at 0.3 s (3 of 3). Only
  Mira's ships are later: not at 0.3 s, there at 0.6 s (3 of 3, both builds).

**Oars.** Marcos 4 and Hechos 27 tell of sailing, and nobody sat at the oars:
they are not drawn on the lake in the storm, at Mira or at Siracusa (the boat's
own shipped oars lie along the rails). The small boat comes to the ship at Mira
under sail, furls it (1.4-3.6 s) and runs on by her way; at Siracusa she does
the same near the end. The oars that row are left in the step where Jesús walks
on the water, where the account has the men at them (Marcos 6:48).

**Ropes in the air (Mira, the lake).** The model's ropes run up to where its
yard hangs when it is raised, beside the mast, not to the mast. With the yard
down nothing was there. `setSail` (`webgpu/sway.ts`) now draws the head of each
rope in to the masthead as the yard comes down.

**Rain's rings over the deck (Cauda).** The rings lie on the ground's height
picture, which gives the still water's level over the sea; a deck in a trough
is under that level. With the camera over water, no ring is drawn at that level
or under it (`webgpu/weather.ts`). So there are none on the open sea either:
the waves hid nearly all of them. Over land nothing changes (a deck seen by a
camera over land would still take them), and the lake was not measured: its
bed, not its surface, may be what the camera's place gives there.

**Clothes in spikes (Cauda).** The clip `pull` bends the body low, and the long
mantle of the robed models is pulled out by its weights. The haulers are
sailors now, in short clothes. The mantles themselves are not mended.

**The pale strip off the island (Cauda; Siracusa had it too).** Foam. The coarse
ground is drawn from every other sample of the height data; where the skipped
samples alone say "land", the eye sees sea, but the shore's picture
(`webgpu/water.ts`, `runJob`) read land with the water at its foot: 2 km of
solid foam. It now asks the drawn mesh too (`floorAt`). Worked out when the
picture is taken, not in every frame.

**The label on the boy's head (`jesus` 3).** The top of who sits was put at 0.65
of the height; a child's head is a bigger part of it: 0.72 (`gaze.ts`), for
everyone who sits, so the names of seated men stand about 12 cm higher.

**The storm carried over a cut (Siracusa).** Found by the fresh viewer, and on
`main` too: the sea eases to its new weather in about 2 s, so Malta's storm
went on over the still harbour and hid the ship (2 of 3 plays). A look moved
over 20 km in one frame, and seen close, takes a calmer place's weather at once
(`webgpu/water.ts`, `FAR_CUT`). A rising sea still eases: tried at once too, the
whole gale met the first shot of Cauda and a swell hid the ship (1 of 2 plays;
`main` lost her there in 1 of 3). That shot stands higher now (34-30 m over
her, not 20-14): she is in view from the first frame in 3 of 3.

What is still weak:

- From the fresh viewer (stills only, one round; each seen in 3 of 3 unless it
  says): the dove at the baptism reads as a white egg; at Mira the boat glides
  5-8.8 s with a strong wake, sail furled and no oars; Jesús goes from lying to
  standing at a cut (12.9 s); Pedro's label stands high over him when he bends
  (11 s); a ship's rope crosses in front of Jonás as he is seized (9.5-11 s);
  at 11 s in the temple Jesús' label covers the face of the teacher behind him.
- The small boat's sail, set, has a dark triangle by the mast (`jesus` 10,
  4-6 s): there before, looks like a tear.
- Jesús' robe and cloak have jagged edges near by (13 s); not traced.
- The stretcher of the step before goes a frame before the cut into `jesus` 10.
- In a wide shot of the rain at sea there are no rings at all.
- `jesus` 10, 13.2-13.6 s: a wave went through the stern, over the feet of the
  three who stand there, in 1 of 6 plays of this build and 0 of 5 of `main`.
  The waves differ from play to play; whether the change has a part in it is
  not known.
- Siracusa's ship is not there yet at 0.3 s, it is at 0.6 s (as on `main`).
- `chooseJourney` and `goToStep` called in the same tick: the step is lost
  without an error (the second call still sees the page before the journey).
  Only scripts do that; retry until the step is on.

Cost, Jerusalén 1 km at 4K, four pairs in both orders against `main`: +1.1,
-0.7, +0.6 and -0.2 ms a frame, with the processor 65-88% busy with other work;
the storm step (two pairs) -0.1 and -0.8 ms. No difference above that noise.

#### Checked by the main session before the merge (2026-12-25)

A review in Node (two readers, each with an adversarial check; nothing seen
by them) found no fault that blocks the merge. No title or text of any step
differs from main; the voice dry run on the merged code says 247 lines, 247
recorded. Two of its points I fixed in the merge, the rest are rows.

- **Fixed: the sea fell flat before Malta's wreck.** The new rule (a far cut
  to a calmer water is calm at once) could not tell a calmer place from a
  storm that has not started: «Naufragio en Malta» raises its own storm from
  nothing, so straight after Cauda's gale the sea dropped to 1 m waves for
  half a second and swelled again (8.4 m by 3 s). A step with a `storm`
  effect now says so (`setSeaWeather(…, true)`, `seaBrewing`) and the sea
  never takes the jump there: as on main.
- **Fixed: the yard ropes' heads stood 10 cm over the mast with the sail
  set** (`sway.ts`: the hoist's share was divided by 1.73 instead of the
  height up to the masthead).
- **Seen in the browser** (1920x1080, the merged build, steps played live, no
  page errors): Malta opened straight after 12 s of Cauda has a rough sea at
  1 s; Siracusa opened straight after Malta has a still harbour and the ship
  in full view at 1 s (thin rain still falls, see the row); on the lake at
  4.5 s the ropes run to the masthead and no oar swings; at Mira at 5 s the
  ropes meet at the masthead and the boat has neither sail nor oars out.
  Not looked at by me: Cauda's deck for rings, the names over the seated.
- **Left, as a row in open-map-work.md**: Mira's glide runs 3.6-9.4 s by the
  code.
- **Done later (2026-12-25)**: the rain, clouds, storm and wind of the place
  left are over at once after a far cut, by the sea's own signal (`water.ts`
  `watchCuts`, `justCutFar`; Malta to Siracusa: rain 0.89 to 0 and wind 23.8
  to 2.5 m/s by 60 ms); the rain's rings are hidden only where the drawn
  ground too lies under the water; Siracusa's small boat has her sail in at
  13.4 s and lies alongside at 14; the lake's boats slow from 0.6 to 0.2 m/s
  on the calm.

## The Flood: checked by the main session before the merge (2026-12-25)

Merged on top of the towns' and the stories' merges of the same day; tsc,
eslint, check:mapa and the build pass, and the voice dry run says 255 lines,
247 recorded, 8 to generate (about 2,162 credits).

- **The review** (three readers in Node, each with an adversarial check;
  nothing seen by them): the eight titles and texts equal "The eight texts"
  character for character; the other 14 journeys and events.json are as on
  main; nobody is shown in the water; no thunder is asked for. No finding
  blocks the merge.
- **Seen in the browser by me** (1920x1080, the merged build, each step
  opened in order and played live, pictures at three seconds of each in
  `bench/results/merge-flood15`, no page errors): the ark under its
  scaffolding with the family at work; giraffes, zebras, lions and bears on
  the ramp; the door shut; rain and brown water up the ark's side; grey sea
  to the horizon; the ark aground on a summit (a flat slab of sand: weak);
  Noé and the dove at the window; the altar's smoke and the rainbow over the
  ark. Left half way through step 5: Capernaúm afterwards is as before (the
  lake at its level, the town, the fields, the weather), and «Calma una
  tormenta» plays normally after it.
- **Fixed by me in the merge**: the «Historias» card read « → Montañas de
  Ararat» (a route from a step without a place: `stories.ts`);
  `npm run review:mapa` crashed on the five steps without a place; the
  comment in `floodTimes.ts` said a recording that runs otherwise only needs
  the cues moved, while the same seconds are also literals in `flood.ts` and
  shots' and music's `at` in journeys.json.
- **Sent back to its agent, one short round** (confirmed by the review, not
  seen by me): at every step change one frame is drawn with the Flood off
  (dry land, no ark); touching the map during a flood step gives back the far
  view with the whole map under water and the places' names on it; every
  fire's glow on the map fell to 10-40 % of main's (the mask of `vfx.ts`);
  the whole Flood (about 200 ms) is built at every opening of the map.
- **Rows** (open-map-work.md): outside the story, stepping the timeline or
  following Noé tells the five steps without a place over whatever is on
  screen, and counts the empty place («2 lugares»); «El arca se detiene»
  comes after the rainbow there and tells the landing again; both lions have
  manes; a flood step opened during a thunderstorm can still flash for some
  3.7 s; only Noé can be tapped or has a name; check:mapa does not compare a
  scene's length with its narration; the rain's rods are thinner than the
  position's precision; the cues against the real clips once recorded.
- **Recorded** (2026-12-25, with the owner's yes): the eight clips, 8 of 8,
  about 2,162 credits by the dry run; 255 lines, 255 recorded. They run
  17.6, 18.3, 19.1, 19.3, 20.8, 21.2, 22.5 and 23.7 s: by their order of
  length, each within about 2 % of what its cues assumed (0.0762 s a
  letter), but one about 7 % faster (most likely step 2, 19.3 s for 20.7),
  and each at least 2 s shorter than its scene. So no cue was moved. Nobody
  has listened to them.
- **Outside its story** (2026-12-25): the timeline, event by event, no longer
  stops at a step without a place, nor at «El arca se detiene», which the
  journey's steps tell (`toldBy` in events.json, `isStop` in atlas.mjs; its
  text is untouched, and Ararat's card and the tick keep it); a person's
  count, route and first view use only the events with a place (Noé: 1).

## Wave 16 and the Flood's fix round: checked by the main session (2026-12-25)

Light merges, as agreed with the owner (checks, a build, one look; no review
round). tsc, eslint, check:mapa, check:casas (96 scenes) and the voice dry
run (255 of 255) pass on the result; the build passes.

- **Seen in the browser** (1920x1080, steps played live, no page errors):
  Siracusa opened after Malta's storm is clear, dry and calm at 0.5 s (rain,
  overcast and storm 0, wind 2.5 by the step's end); Malta opened after
  Cauda keeps its own storm (rain 0.87 at 6 s); the Flood's steps 5 and 6
  show the sea and the ark in the first frame after the change; a wheel
  turn during step 5 leaves the camera by the ark with no names; Malta's
  fire glows; leaving the Flood gives Capernaúm back as before.
- **Not seen by me**: the lake's boats at 0.2 m/s and Siracusa's furl (by
  the agent's numbers), the rain rings on a shore strip (by reading), the
  walker's set-down (Node figures in towns-and-buildings.md), following Noé
  with Next (the agent's pictures), the Flood's opening cost (the agent's:
  196-241 ms longest frame on a settled map, once 2.4 s opened 12 s after a
  cold load).
- **The Flood's late steps opened directly** (after the deploy; a fresh test
  browser for each): step 8 has the ark, the family and the ground at 0.3 s
  and no frame over 0.18 s, twice; step 6 is right too but froze once for
  1.5 s and once for 2.3 s (a row). A run that reused one browser for
  several pages stalled for seconds and then hung: the test's fault, not
  seen in a fresh browser. Following Noé (`?persona=noe`): «1 lugar», and
  Next opens Ararat's card with «El arca toca tierra» first.

### Reading the writing in Babilonia (2026-12-29)

The first capture showed the hand in the feast, then the writing disappeared
as the camera cut to «Escrito en la pared». The canvas still held the letters.
At a shallow angle the plaster covered them. The letters now stand 20 cm
from the wall, still behind the hand at 25 cm. In the second recording the
letters stayed visible through the cut at 22 s and the reading through 36 s.
Also reviewed the storm on the lake, Noé and the dove, the family leaving
the ark, Abrán at the altar and the meeting with Melquisedec.

### The Flood, Guilgal and the crossing to Siracusa, December 29

Reviewed all nine earlier `review*.mp4` recordings locally. The letters
vanish after the cut in review1-babylon and hold in review2-babylon.
The review4 Flood recording leaves the sixth step before the last shot.
New local recordings show the rest of it.

- `wave17base-flood.mp4` showed a rectangular slab as the ark came aground.
  It now rests on a ridge with a shorter spur for the altar and flocks.
  The outline breaks up as it falls away. Rock beds show through wet soil
  on the shoulders. These shapes are illustrations. The family, ramp and
  ark keep their shelf. In `wave17-flood.mp4` and `wave18-flood.mp4` land
  appears under the ark first, then the neighbouring peaks. The last
  step was watched through the fire and rainbow.
- The cold jump previously started the story clock while «Preparando el
  mapa…» was still visible. Playback and narration now wait for the first
  picture. The opening screen covers unfinished terrain. Cold step 6 can
  still show the sky for a fraction of a second before the ark appears.
  The first 4.5 seconds of deep water allow the summit and the water's
  depth picture to be built in slices. A seek past these seconds, or
  straight to the dove, finishes what is needed immediately. The dove
  reuses the same depth samples, even when the shelf changes elevation.
  The weather warm no longer holds frames after startup.
- `wave18-camp.mp4`: Guilgal in 1472 a.E.C., from 2.5 to 9 km, then 21 h.
  64 of 64 blocks in place by 4.5 s of the clip, 64 fire layers enabled at
  night. No whole band disappeared at 6 km. Fine patterns can still shimmer
  across the distant rows. `wave18-voyage.mp4`: Cauda's lines, the fire on
  Malta and a clear Siracusa with the little boat coming alongside.
- `wave18-scrub.mp4` visits 30 and 31 E.C., switches among -1000, -539
  and 30, then returns to the first century. In the 4× throttled
  `wave18-lowhills.mp4`, the city was still well behind the requested
  year when the camera left for Capernaúm. That build predates active
  worker cancellation and the new model slot lookup. No page errors or
  warm stalls in those six recordings. All captures are muted and
  git-ignored under `bench/results/`.

### Ararat navigation, the people and the downpour, December 29

The timeline can visit all three events of 2369 a.E.C. in order. The
party list in journeys.json provides the identity of each family member
even where a townsman or townswoman stands in for them. The camera and
labels are illustrative. The placements and spoken text are unchanged.
The eight labels are visible at the doorway in `wave22-ark.mp4` around
25 s. Wide views need fewer labels than this first pass gave them.

The Flood downpour now draws each streak in metres relative to the eye
and moves the mesh with the camera. Camera offsets are reduced to the
rain box on the CPU. This preserves the differences between corners
that world-coordinate rounding could lose. A cut from a thunderstorm
clears any lightning, bolt and delayed thunder from the preceding view.
In a muted test with a forced strike, the storm was at zero 0.9 s after
the cut to the construction site. The rain, lifting of the ark, step 6
and the final rainbow were visible. The largest gap over the whole
90.6 s recording was 232 ms before the cut, no frame over 120 ms after
the first five seconds, no page errors or warm stalls. No audio reviewed.

In the follow-up `wave23-family.mp4` the close view at the door still
shows all eight names. In distant shots shorter leader lines and the
two-row limit on displacement keep more of the ark visible. The helper
or pointing to a person overrides the distance rule. The same family
order is used by the journey's party and the character layout. If that
order changes, check both. Captured in Chrome at 1360 × 768 with no
page errors.

Creation, static and moving. The wide view on day 1 showed a sharp
triangular gap at the edge of the water plane in `wave19-idle-sea.jpg`.
The plane now extends past the view in whole wave tiles. In the same
view in `wave23-idle-sea.jpg` the edge is gone. Days 1, 3 and 6 still
rest with animation off and advancing from day 3 to 4 still draws.

### Fitting the ark on a phone, December 29

In the portrait recording `wave23-phone.mp4` the ark went outside the
picture on both sides in step 6. Its full-width shots now pull back
according to aspect and field of view. The width comes from the model's
133 m length. Close shots of the door, altar and window keep their
distances. In `fit24.mjs` a projected bounding box at 30 samples/s
through step 6 crossed the left or right edge in 447 of 675 samples before
and zero after at 402 × 874, 390 × 844 and 820 × 1180. The maximum
horizontal extents were the same before and after in landscape at
1360 × 768 and 2560 × 1440. A projection check cannot cover all camera
clearance and water motion, so also inspect the recorded application.

The follow-up film `wave24-phone.mp4` at 402 × 874, DPR 3, 4× CPU
throttling and low memory shows both ends of the ark during the landing
and the family at the door afterwards. No page errors or pipeline warm
timeouts in 65 s. The largest interval marked after 32 s was 213 ms.
There were still long waits at startup and on the first cut to the
story. This is Chrome emulation on Windows. The portrait comparison
brings the new recordings reviewed locally to 20, in addition to the
nine original review films.

### Phone proxy, early and late jumps to Ararat, December 29

T1949, `node scripts/bench-map.mjs --phone --hitch flood-cold,flood
--secs 26`. On a cold opening, the timer scheduled for 350 ms ran at
732 ms, then 2,236 ms to the first canvas request. Longest interval
between requests afterwards 661 ms, longest animation frame after the
jump 850 ms. In the other run the jump came 2,538 ms after choosing
the story on a settled map. First picture 16 ms later, longest interval
afterwards 197 ms, longest animation frame after the jump 217 ms.
There was a 733 ms frame opening the story **before** the jump. Neither
run reported a warm timeout. In this test the desktop Chrome CPU was
slowed 4× and its screen emulated a phone. The startup stall has a
similar duration to the old mid-shot freeze but happens at a different
point. Preserve the two measurements separately.

### Leaving the landing scene, December 29

`wave29-return.mp4` and `wave34-return.mp4` both enter «En el templo a
los 12 años» on a fresh page, switch to the Flood, watch the landing and
close the story. After the filmed ridge disappeared, the old exit left
a near-blank slope in view at 850 m. The new exit pulls back to the
labelled Montañas de Ararat, at 150 km. The scene leaves the camera
alone if the visitor already dragged it, is walking or has another
flight in progress. The recording checks the normal exit at 41.5–49 s.
The change in terrain during the pullback is still visible. No page
errors, failed tasks or pipeline timeouts. In both films the temple
scene initially showed a hillside before its court and people arrived.
That startup issue remains open.

There are 37 muted local recordings from this session, including the
short diagnostic flights. The nine original `review*.mp4` files remain
untouched. See the performance log for the two terrain gaps and the
differences between normal and optional shadow rendering.

### Waiting for the temple court, December 29

In `wave34-return.mp4` the camera spent much of the opening shot
looking at a hill. A filmed tableau that depends on a built floor now
holds the first pose while the court is unavailable. At present only
`templo-doce` has this requirement. The status reads «Preparando el
templo…». The shot clock, narration, reading time and score wait for the
same signal. Loading takes place in view at the stationary frame budget.
Taking the camera releases the wait, as does a 20 s limit in case a
missing asset prevents the court from appearing. Skipping to a new step
or closing cancels the old request.

The local recording `wave36-return.mp4` showed the clock at zero up to
the arrival of the court, about 3.3 s after the request. The parents and
teachers were in view for the opening shot. The 14 s scene ran in full.
No errors or warm timeouts. The browser was muted. For the control test
`cancel36.mjs wave36-cancel low`, wait for the first picture, simulate
a court that is never ready and check skip, close and camera release.
The first two cancelled, the last started, no lingering notice or
pending promise. The first test did not wait for the page's opening
picture and was discarded.

## The teachers have seats, December 29

The clip `sit` is of somebody on a chair, and nobody in `templo-doce` had
one. Five low benches (`+bench`, tableau.ts) now stand under the seated.
They come after the last person in `cast`, because `looks` counts from the
start of it. A bench waits, like the people, for the court to be built, and
follows its `scale` (Jesús is at 0.84).

No source read says what the teachers sat on. The study note on Lucas 2:46 says that
leaders taught in the temple's spacious porches after the festivals and that people
could sit at their feet, and the one on Mateo 5:1 that teachers sat to teach.
Neither names a seat, nor does *Jesús: el camino*, chapter 10; its picture
(jy/2015/118) stops at chest height, and shows a boy without a beard among
bearded men in turbans, by pale fluted columns. The two articles of
Perspicacia that could settle it («Templo», «Maestro») were not read. So the
bench is plain.

The robe of `levite-priest` tears into sheets in `sit`, also on the right
floor: its skin weights. It stands now, and a townsman and a Pharisee sit in
the two priests' places. Eighteen models were compared sitting; those that hold best
are `isaac` (townsman), `pharisee`, `bernabe`, `nehemias` and `lucas`.

Still seen: Jesús at 12 has a beard, because `jesus-nino` is Juan's model
recoloured; small tears in the Pharisee's lap and the townsman's mantle.

### The other scenes with people sitting on nothing, December 29

- `roma`: a bench each. `kerit` and `galeed`: a rock each (`+seat`).
- `cinco-mil` and `cana`: people sit on the ground, let down 40 cm
  (`"up": -0.4`), so the shins are under it. Marcos 6:39 has the crowd recline
  on the grass. In long robes it passes for sitting on the heels; close up,
  bare knees show cut by the ground. The story's shots stay further off. A
  floor-sitting clip would be better.
- Their contact shadow went down with them: `sunk` (models.ts) keeps it on
  the ground.
- `cana`: six of the seven guests were models without the clip `sit`, so
  they stood. They are now `townsman`, `townswoman`, `potter` and `porter`.
- The plants are cleared as far as the guests sit: `bare` 9 to 13 in
  `cana`, 42 to 46 in `cinco-mil`.
- `sicar` needed nothing: Jesús sits on the ledge of the well's model.
- `scripts/test-map/seats.test.mjs` fails if anybody sits on nothing again.
- Seen at 8 s of each step and close up. Not benchmarked.

### People who only stood have their poses, December 30

- The five crowd models (`israelite-*`), the child and the water carrier have
  only `walk` and `idle`. In 14 scenes they were given something to do
  (talk, carry, water, pray, work) and just stood. Most of those people are now
  `townsman`, `townswoman` or `israelite-fisherman`, which have the clips.
- Three have no stand-in and are set to `idle`: the Samaritan woman
  (`water-carrier`, her jar is part of the model), a child in `guilgal` and
  the companion in `emaus`, who walks all through the step.
- `look` stays on the old models: standing is much the same, and the crowds
  keep their variety.
- Whoever moved lost their clip, so nobody carried anything while walking.
  Someone with `carry` who moves now plays `hold-walk` (below), stepped by the
  distance covered (`steppedClip`, animation.ts) and on the story's clock, so a
  pause stops it. It also reaches `precipicio`, `jope` and `dotan`.
- `scripts/test-map/poses.test.mjs` checks both. Seen at two or three moments
  of 12 of the scenes, not benchmarked.

### The disciples have baskets, December 30

- `holds` (a cast member's field, tableau.ts) puts a prop in the hands of
  someone whose clip is `carry`, wherever they go. The six disciples of
  `cinco-mil` hold a basket of bread (`+breadBasket`). The picture listed in
  plans/research/stories.md for lfb 2020/817 has an apostle with one.
- The shared clips have no walk with both hands in front: in `carry-walk` one
  hand hangs at 0.72 m and the other is at the hip. `hold-walk`
  (holdWalk.ts) is made when they load: the arms of `carry` on the body of
  `carry-walk`. It adds 41 rows to a person's 3,305. The Flood still
  uses `carry-walk`.
- Its rows start after every clip of the shared file: David, Faraón and Adán
  list fewer. `scripts/test-map/holdWalk.test.mjs` checks that for everybody
  and where the hands are, on three real skeletons.
- Not benchmarked: six small meshes more in this scene.

### Four people's legs, December 30

- What looked like the fisherman's bag stretching, or a lifted knee, was his
  thighs. Blender's automatic weights had bound his bare legs (one piece,
  hidden under the tunic up to the hips) 70 % to the left shin. Elías, the
  centurion and Josué had the same fault, and so their aliases (the porter,
  the potter, the beggar, the Canaanite, Eliseo).
- `legs.ts` binds that piece again as a level loads, to the thigh, shin and
  foot of its own side. No model file changed. The clothes are left alone.
  The skin the clothes hide is left out, or thighs show through the tunic of
  whoever sits, and so are laces that joined the centurion's sandals.
- `scripts/test-map/legs.test.mjs` measures how far the legs' edges stretch in
  six clips at each level, and fails if anybody else has the fault. The
  worst edge of the fisherman's legs grew 54 cm as made; now 17, sitting.
- The far cards were baked before this. A new person rigged with
  `autorig.py` can have the fault again: the test says so.

### What came from the sky: Egipto, Guilgal, Sodoma, December 30

Three accounts of `plans/research/stories/`, eleven new steps, none recorded.

- **The seventh plague** (Éxodo 9:13-35), three steps of `exodo` between the
  burning bush and leaving Egipto: the hail and the fire, Gosén with none, and
  Moisés's hands held out as it stops. `exodo` 2 on are now 5 on; nothing in
  the code, the data or the tests names them by number (older logs here do).
- **Samuel's thunder** (1 Samuel 11:14 to 12:25), a journey of its own.
- **Sodoma** (Génesis 18 and 19), a journey of its own: the visitors, the
  plea, led out by the hand, the fire, the smoke. Lot at the gate and the
  crowd at his door are left out.
- **How it is made.** `signs.ts`, the effect `{ type: "sign", scene }`, goes
  over a step's tableau and measures in its metres. Fire, smoke, lightning,
  the drops and the storm seen from Gosén are pictures that face the camera,
  four draws at most, laid out again each frame from the step's second alone, so
  a step that is paused shows them too. The barley, the flax and the wheat
  are three instanced draws. `scripts/test-map/signs.test.mjs` checks it.
- **Poses** (codeClips.ts): `raise-staff`, `spread-hands`, and hand in hand
  `lead-walk`, `led-left`, `led-right`; 153 rows more in a person's texture.
- `sodoma` now lasts until 1918 in `places.json`: it has to stand in the 1919
  step in which Lot leaves it. Its ruins are drawn from 1918.
- **Chosen, not told by the Bible:** the spot at Guilgal (31.8665, 35.4605, 3 km
  south of the map's point, on greener ground), the height near Mamré (31.5286, 35.1222:
  of the ones around, it sees the lowest over the south basin, by the relief), where in the
  plain the other fires burn, the size of the hail, the hours of the day where
  the text gives none, and Saúl's look (a townsman, taller: he has no model).
- **A far view beside people** aims at something near, at the far thing's
  tilt: aimed at Sodoma itself, 4 km off, the map drew the ground and the
  people by the camera as if they were as far.
- `look.mjs` calls `sodoma` 3 "late": it waits for story people on screen, and
  that step ends with none.
- **Left:** Samuel's robe shows white holes in some moments of his standing
  and talking clips; a mantle still stretches like a wing from raised arms;
  the oxen and servants of the hail are small in their shot; nobody is seen
  running for shelter. Not benchmarked.

### Three new stories, December 30

Told in code, each by a module of its own through one new effect,
`{ "type": "act", "scene": … }` (`acts.ts`; small shared tools in
`actKit.ts`). A new account is a module, its scenes in `SCENES`, and its
shots' subjects in `shots.mjs`. `check:mapa` reads the scenes from there;
`check:casas` plays each one against the town of its year.

- **Pablo's shipwreck** (`wreck.ts`, Hechos 27:39-44): two steps in
  `pablo-roma` before «Naufragio en Malta», so that step and those after it
  are two numbers higher. The merchant ship's own model is cut in code into a
  fore part and a stern that comes apart; planks and spars drift in. At
  Malta's fire what is left of her replaces the whole ship.
  - The storm's open-sea waves (5 m) stood over the ship at each crest: the
    scene has a bay's `fetch`. Their troughs laid 100 m of sand bare, because
    the water took the data's depth (6 m at once) and not the ground's as
    drawn, which slopes. It now keeps both (webgpu/water.ts `floor`), off
    every coast drawn on the coarse maps.
- **Jerusalén, 607** (`siege607.ts`, 2 Reyes 25): journey `jerusalen-607`,
  five steps: siege, breach, fire, captives, empty land. «Jerusalén
  destruida» keeps its recorded words, and the single event is `toldBy` it.
  - `scene.standing` in a step: the towns are drawn as in that year. The city
    of 608 stands until it has burned.
  - The city of that siege keeps a lane open behind the breach
    (`stageSpots.mjs` BREACH_LANE, a clearing with a year): when the towns'
    lanes began to wind, its soldiers walked into houses.
  - A wall can fall in one place only (`fallWalls` with a breach).
  - The era `destruida` was bare ground. It has `"fate": "burned"`
    (`plans/research/jerusalem.json`): wall stumps and burnt houses, closer
    together in the researched towns than elsewhere.
  - `soot` (vfx.ts): dark smoke for a city on fire.
- **Babel** (`babel.ts`, Génesis 11:1-9): journey `babel`, four steps. The
  town the map draws there from 2269 stands back (`standing` -2300).
- Staging, not stated by the Bible: the breach on the north side, where it is
  level; the captives leaving northward; the look of the siege wall, ramp and
  ram; the tower's size and three steps, its ramps and scaffolds; how many
  people are seen.
- Not shown on purpose: Sedequías' capture and what followed (told in words;
  Riblá has its own event), anybody hurt, any shrine on the tower. Nemrod is
  not named: the account of the tower doesn't name him.
- Unrecorded: ten lines (`npm run voice -- --game mapa --dry-run`).

## Staging faults, December 30

Each step was looked at first as it was. Gone already, or not seen in the
paused pictures taken at the seconds noted: the pale ring under Jesús and
Pedro, the people cut at the waterline, the label on a teacher in `jesus` 3,
the straight edge of the hills' reflection in `jesus` 10, the white faces in
`gabaon` 3, the grass that appeared at once in `elias` 2 (it was there all
the time), and the fish without eye or mouth (greatFish.ts has both).

- **`abrahan` 10, Monte Moria** (tableau `moria`; Génesis 22:3-14). Abrahán
  and Isaac come up, Isaac with the wood; the altar of unhewn stones with the
  wood set out on it; then Abrahán points to the ram, its horns in a thicket.
  Isaac is never bound nor on the altar, and there is no knife. `+firewood`,
  `+altarWood` and `+ramHorns` (put on the sheep) are new. A field's
  rows were painted on the ground there: with `wild` (of a tableau) no field
  is laid out within so many metres.
- **`pablo-2` 11, Atenas** (tableau `areopago`; Hechos 17:22-34). First the
  altar, with Pablo looking at it, then Pablo speaking from a shelf of bare
  limestone to some twenty listeners, a few of them seated. The caption with
  what the altar says is up while the altar is on screen (`when` of the
  effect `inscription`). Scholars differ on whether he spoke on the hill or
  near it; the seats and who stands where are illustration.
- **`jesus` 13, the walk on the water**. Four men sit to the oars, their backs
  to the bow (Marcos 6:48). `row` (rowing.ts) is made when the clips load, as
  `hold-walk` is: the legs of `sit`, the back swinging, the arms bent so that
  the hands follow the handle. It adds 30 rows. The oars were moved so that
  each lies behind a thwart, and rest when the wind stops. The hands are up
  to some 30 cm from the handle at the far end of the stroke
  (`scripts/test-map/rowing.test.mjs`).
- **The baptism's dove** has a breast, head, beak, eyes, a tail spread like a
  fan and wings with feathers. It comes down aslant, so it is seen from the
  side, and rears back on its wings as it arrives.
- **Mira**: the small boat keeps its sail until it is nearly alongside
  (7-9.2 s), so its wake has a cause.
- **Cauda**: each rope is paid out over the side, under the keel and up the
  other in 1.5 s, sags from the rail to the hands, and ends in a bight on the
  deck.
- **Malta**: Pablo holds the bundle he gathered (Hechos 28:3).
- **Jope** has a stone quay with the ship across its end and a gangway, and
  trodden sand instead of a lawn. Perspicacia («Jope») tells of a reef and of
  probable works; what the quay was like is illustration. **Nínive**: houses
  closer behind the hearers and beside them.
- **Roma**: the court of a Roman house (`+romanCourt`) round Pablo and those
  who listen, a porch on posts round three sides. The text says only that he
  rented it (Hechos 28:30).
- **Sidón and Bellos Puertos**: the "pale sand" was the sea. Both scenes
  stood 40-60 m out from the shore as the finest tiles have it. They are on
  the beach now, and `npm run check:casas` fails if anybody of a tableau
  stands where the sea is.
- **`elias` 2**: nothing grows round the altar on the Carmelo, in the third
  year of the drought (`taleGround`, tales.ts). It is bare in every other
  year too, 52 m round, as the other stages are.
  With the grass gone, both altars' stones showed as twelve-sided blocks, the
  lower ones hanging over the slope: each is a worn stone on its own ground
  now, and the tops are level under the wood.
- **`jesus` 10**: a name tag comes down with whoever bends over (`bodyOf`,
  gaze.ts). **`jonas` 1**: the camera stands where the stay does not cross him.
- The stacks of jars of the town kit looked like brick towers in the shots by
  the shore and at the inns: `+amphorae` stands there now. The camps and the
  houses of other times keep the stacks, so there they still look like that.
- New in the tableaux: `decks` (floors made in code that people stand on) and
  things laid on the ground as it lies (`DRAPED`, tableau.ts).
- Each new thing is one mesh and one draw (two for a rope, three for the
  dove). Not benchmarked.
- **`jesus` 13**: feet came out through the hull at its ends, where it is
  20-60 cm to a side at the floor: whoever is there sits 20 cm higher
  (`ENDS`, tales.ts).
- The clips made in code go through one chain, `withMadeClips` (rowing.ts), in
  the order they are listed as they load. In another order people play one
  another's clips; `scripts/test-map/rowing.test.mjs` checks every row.
- Left, small: a field's straight edge shows beside the sand as Sidón opens (`wild` would
  cure it) and a faint straight change of tone in the sand at Bellos Puertos.
- Left: a lioness for the Flood (the mane is part of the lion's mesh and its
  picture, so it needs a model).

## Jonás 4, December 30

The journey's "Una planta le da sombra" and "La lección de la planta"
(`jonas-planta`, `jonas-gusano` in `tableaux.json`; research and what is illustration in
`../research/stories/jonas-planta.md`).

- The shelter, the plant, the dry plant and the worm are made in code
  (`jonahPlant.ts`). The leaves are listed from the root outward, so the plant
  grows and withers along its stem by its draw range alone (`grow`, `wilt`).
- `dark` [from, until] of a tableau: its `night` comes and goes, for the night
  the plant grew in and the dawn of the worm.
- A prop's own x runs the other way from its tableau's: at first the plant grew
  away from the shelter. The worm is the first of its cast, so `@stageLead`
  finds it. Withered, the plant drops more than half its leaves.
- Weak: the wind shows only as dust and haze in the paused pictures (no clip was
  watched); the people and animals before the city are small and soft.
- Two new lines to record.

## Nine small faults, December 30

- **Jonás 4** (`jonahPlant.ts`, `webgpu/leaf.ts`): four stems leave one root at
  the foot of the front post and hold on to the posts. A leaf's place in the
  list is a little after its stem's, so nothing hangs in the air as it grows.
  Leaves are lobed, creased and rolled; veins, mottling and the light through
  the blade are in the material. The worm is on the stem, where only small
  leaves grow. It slid some 5 cm across the stem as the camera moved: 32-bit
  places at Nínive go in steps of 8 cm. The plant's material now takes its
  matrices worked out on the CPU (`highpModelViewMatrix`).
- **`templo-doce`**: the teacher in white sits, on a bench; close up his lap
  holds, and his hem flares out stiffly in front of his shins.
- **`muchacho`, `jose-joven`**: made from `timoteo`, who has no beard, and no
  longer from Juan. Both now wear Timoteo's clothes, his satchel too.
- **Malta** (`maltaShore.ts`): shelves of rock at the bay's ends, loose blocks,
  driftwood, a line of weed, brush inland, a darker strip of wet sand. An act
  beside a tableau now shows its own copies too (`joined`, story.ts).
- **Carmelo** (`logs.ts`): two courses of six stones, split logs laid
  crosswise, the bull in pieces on top (1 Reyes 18:23, 31, 33).
- **Babel, Egypt's hail**: shots nearer. **607**: a third of the breach's dust.
- **The rowed boat**: the oars' blades follow each wave by 32 cm at most, so a
  handle strays some 14 cm (worked out, not measured), not 30-38.
- Weak: Malta's wet sand hardly shows under the storm; in Babel's last seconds
  the groups are small again; a blade may hang over a deep trough.
- Seen and not touched: the fire on the Carmelo is a hard-edged slab of light
  and the water of its trench a thin line far wider than the altar; a round
  patch of another colour on the backs of some mantles (the boat in the storm).

## Faults seen in the filmed stories, December 31

Looked at playing (a picture some 0.3-0.7 s apart), before and after.
Pictures: the main folder's `bench/results/historias-1231/`.

- **Carmelo's fire** (`altarFire.ts`): it was a cylinder with hard edges. Now
  some 270 flame pictures: three strands wound round one another that fall
  from out of the picture between 11.35 and 11.75 s, stand up where they
  strike, run round the trench and thin out by 14.2. It is a function of the
  second, so a paused step shows it. The text says it fell and devoured the
  offering, the wood, the stones and the dust, and licked up the water
  (1 Reyes 18:38); that it twists is from the picture in lfb/2020/469.
- **Its trench**: banks of dug earth and water some 3 m from the altar, no
  longer a line 16 m across. Ours: Perspicacia («Elías») thinks the trench was
  perhaps some 32 m a side; the picture in lfb/2020/469 has a round one close
  to the stones, and only so is it seen with him. Nobody digs it: the banks
  rise as the stones go up. The hillside is steep, so the water lies along the
  slope; held level behind little dams it looked like a ladder.
- **Flames against the sky** (`webgpu/vfx.ts`): their light was added to a
  sky already bright, which sums to white, and the bloom took the sky too.
  Now they cover what is behind them and glow by their own shape. Seen again:
  Malta's and Noé's fires, the torches to Gabaón, Jerusalén in 607, Sodoma.
- **The burning bush** has real tongues of flame out of its branches
  (`altarFire.ts` `bush`), paused too; the particles alone were loose petals.
- **Stacked jars**: `+amphorae` in Mamré (twice), Hebrón and Nínive. In Sarepta
  they are gone: the widow had a handful of flour and a little oil
  (1 Reyes 17:12).
- **Cauda's ropes** (`voyage.ts`): thinner; the hauled ends sag from the rail
  to each man's hands, follow them as he pulls (his clip's hands, measured) and
  fall in a coil on the deck.
- **Amalec** (`tableaux.json`, `spar`): two and two, they go in at each other
  and give way, leaning, as Israel presses forward 5 m. Those behind follow and
  Amalec's last ones turn back. Eight men used to fall: nobody does now. How
  each man stands and moves is ours. The soldiers have no clip for fighting:
  close up their arms hardly move.
- **Names** (`gaze.ts` `bodyOf`): Pedro's hung over his bent back (someone
  digging or planting has his head at 0.45-1 m) and Juan's lay on his chest
  (`bow` is only a nod).
- **Looked for and not there, playing**: a straight edge to the hills'
  reflection in `jesus` 10 (it has the hills' own outline, sharp for so rough a
  sea), a pale ring or people cut at the waterline in `jesus` 13, the two
  teachers vanishing in `jesus` 3 at 10.4 s (one warm play). Rain rings on decks: cured on December 25
  (`overWater`, webgpu/weather.ts).
- **The white faces in the hail** (`gabaon` 3, 10.3-10.9 s; `scene.ts`): they
  were the sky, seen where the ground beside the camera was cut away. The near
  plane is 2 % of the way to what the shot aims at; as that shot turns from one
  near the runners to one from afar it stood 35-41 m out with the camera 10 m
  over the ground. It never goes beyond half the camera's height over the
  ground now.
- Cost: one more draw on the Carmelo and at the bush (some 3,400 and 200
  triangles), none elsewhere; Cauda's ropes 27,500 triangles for 19,200 in the
  same 8 draws. Worked out, not benchmarked.

## Seven scenes a fresh viewer found wanting (2026-12-31)

What each step shows now, what it rests on and what is ours. No recorded text
nor any step's length changed; no new models: what was missing is made in code.

- **Entra en Jerusalén** (`jesus` 18; `entry.ts`, `donkey.ts`). Jesús rides the
  colt down the Monte de los Olivos, its mother beside it, cloaks on both
  animals and on the road, branches in the people's hands and on the ground,
  people ahead and behind, the city and the temple across the valley.
  Told: Mateo 21:1-11 (both animals, cloaks, branches, crowds ahead and
  behind), Lucas 19:29-38, Juan 12:12-15 (palm branches); «Jesús:
  el camino», cap. 102; Perspicacia, «Olivos, Monte de los», «Palmera». Ours:
  how many people, where each stands, the line of the road.
- **Cruzan el mar Rojo** (`exodo` 8; `redSea.ts`). The waters are two walls of
  water with a rough face, foam at the top and the foot; the people come
  between them towards the camera with the pillar of fire behind, whose light
  falls on the sea bed and the walls. The chariots never pass the pillar.
  Told: Éxodo 14:19-31 (the pillar between the two camps, light for one side;
  a wall of water at their right and left; the sea closing at dawn); the
  pillar's light helped them cross and the waters stood like two huge walls
  («Jehová... "persona varonil de guerra"», wol 1991605). Nobody is shown in
  the water when it closes. Ours: how high the walls are and how wide the way
  is (Perspicacia, «Éxodo», says only that the waters opened widely: ours is
  narrow, so both walls are in sight), the shape of the pillar.
- **Huyen a Egipto** (`jesus` 1; `flight.ts`, `infant.ts`). María sits sideways
  on the donkey with the child in her arms; José leads it by the halter.
  Told: Mateo 2:13-15. That they had a donkey is not said: the publications
  draw one («Lecciones que aprendo de la Biblia», lección 71).
- **Muere Moisés** (`exodo` 23; tableau `nebo`). Moisés, alone, walks to the
  edge of the Nebo and looks over the land, seen from behind and beside. His
  death is not shown. Told: Deuteronomio 32:48-52; 34:1-7; Perspicacia, «Nebo».
  `sharp: true` on a shot keeps far and near sharp (cinema.ts).
- **Nace en Belén** (`jesus` 0; `birth.ts`). From the air at dusk, then near:
  María and José by the manger with the child wrapped in cloth, by lamplight.
  Told: Lucas 2:4-7. No star, no astrologers, no shepherds (they come later:
  Lucas 2:16; Mateo 2:11) and no animals: none is mentioned. The study
  edition's note on Lucas 2:7 leaves open whether the manger was in the open or
  under a roof: the poor roof, the stone walls and the place are ours.
- **Camina sobre el agua** (`jesus` 13) and **La zarza** (`exodo` 1): framed
  again so that who the step is about stands right of the card. The lake's
  night is lighter: it was near the Pascua (Juan 6:4), so near a full moon.
- **Los animales de la tierra** (`creacion` 8) and **Edén** (`creacion` 9;
  `meadow.ts`, `creation.ts`). Green ground over the map's dry one. Tame and
  wild animals near the camera and dinosaurs behind them (Génesis 1:24, 25);
  that they lived at the same time is not said, nor meant. Edén is a garden
  about 1 km across with glades, animals together and none hunting (Génesis
  1:30; 2:8, 9, 19, 20) and a river that divides into four (Génesis 2:10-14).
  Where the garden was, its size and the river's course are ours
  (Perspicacia, «Edén»: not known). Adán and Eva are names, not figures.
  A step's `view` takes a `pitch` now.
- **A view close to the ground could end 25 km up** (`sceneNavigation.ts`
  `keepToGround`): going straight from the first day to the sixth, the water of
  the first days lifted the camera at once and what it aims at little by little.
  They go up together now. The old step had it too: opened straight from the
  first day it showed the valley from high above.
- **Cost** (1200x675, shadows on, heaviest second seen; draws / triangles).
  `jesus` 18: 274 / 8.7 M, for 299 / 8.6 M before (`jesus` 16: 181 / 8.6 M).
  `jesus` 1: 96 / 1.5 M (94 / 1.8 M). `jesus` 0: 253 / 4.8 M (204 / 4.4 M).
  `exodo` 8: 112 / 2.2 M (109 / 2.6 M). `exodo` 23: 148 / 4.3 M (107 / 1.9 M;
  `exodo` 5: 174 / 4.1 M). `creacion` 8: 90 / 2.6 M (33 / 0.8 M) and 9:
  65 / 1.5 M (36 / 0.6 M) are over that journey's heaviest (66 / 1.1 M). It is
  the near camera: from the same view the old build draws 67 / 1.8 M in 8 and
  52 / 2.1 M in 9. GPU in that view, single readings: 2.9 ms in 8 (2.2 old), 2.9
  in 9 (3.9 old); 9 runs at 30 frames a second in both. One reading of 10.5 ms
  in 9 did not come again. Not benchmarked.
- **Weak**: the townswoman's mantle has a dark blot on its back (kept out of
  those who walk away from the camera, `entry.ts`); the walls of water end at
  the shore in plain slopes; Edén's herds and the sixth day's stand almost
  still, for the animals have no clips; Edén's are small on the screen; the rivers have flat banks;
  behind Edén's trees the hills are still the coarse ground's large flat
  triangles, whose hard shading was the dark straight-edged patch of before.

## Eight filmed faults, December 31

Ranked by somebody who had never seen the code. Pictures, before and after:
`bench/results/historias3-1231/` (main folder). They were taken in batches,
several items to a build, because the queue for the lock was long.

- **Cauda** (`pablo-roma` 6). The brown mass was the bottom of the sea, seen
  from under the water: the shot stood over a trough, and a crest rose over
  the camera. While a step is held the sea and the ship went on moving and the
  shot did not. Now a shot over water is worked out again as they move, and
  one close to the sea goes over the crests that stand between it and what it
  films (`cinema.ts`). Its second shot is higher too. The rule holds for every
  scene at sea: 18 pictures of 11 other steps before and after show none worse
  (Jonás, Cnido, Salmone and Regio are framed a little differently).
- **The small cloud** (`elias` 4; 1 Reyes 18:41-45). The summit was one with a
  hill between it and the sea. It is now at 32.709 N, 35.026 E, a real top of
  the ridge with the sea open before it (worked out on the fine terrain).
  Which top it was is not known. The servant walks to a lookout, looks and
  points. The cloud is `handCloud.ts`: small on the horizon at 8 s, heaped at
  12, over them at 14, then the rain. How the servant looks is ours.
- **Maquedá's cave** (`gabaon` 5 and 6; Josué 10:16-27) is `gabaonCave.ts`:
  weathered rock with the boulders' surface, five stones that roll on the
  ground, two men leaning on each, Josué pointing them to it. The number of
  stones and men, and the cave's shape, are ours.
- **The hail** (`gabaon` 3; Josué 10:11). The Amorites hurry down from Bet-Horón
  all over the slope and the stones fall round the camera to 115 m
  (`hailFall.ts`, one draw; the weather's own hail is small and only near).
  Nobody falls. Israel, who came behind, isn't in this step any more.
- **Ciro at the river** (`babilonia-539` 1). The Éufrates bends and goes on
  out of sight (`cyrusCanal.ts` `bendingCourse`; by the city it keeps the
  plan). The canal opens through a gap in the bank, whose earth goes as the
  water comes; diggers, carriers with baskets, guards, tents, heaps of earth.
  No plants grow in the canal or the marsh (`atWorks`). Sourced: that they
  turned the river, that the camp lay round the walls (Perspicacia
  «Babilonia», «Ciro»). Ours: the place of the canal, the men and their tools.
- **Cloaks** (`sodoma` 1, `exodo` 4, `samuel` 0 and 2). The weights: Blender
  had tied whole sides of Abrahán's and Moisés's cloaks and of Samuel's coat
  to a forearm. `mend-weights.mjs` (`CLOAKS`) gives what lies 9 to 20 cm off
  the arms the bones of the cloth under it, and leaves out of Samuel the robe
  that his closed coat hides (8,000 to 6,445 triangles). Looked at in 12 clips
  drawn in Node, before and after: better or the same in all. Abrahán asks
  with one hand now (`ask-hand`): his staff is in the other.
  The far cards are the old ones: the same shapes at rest.
- **The ravens** (`elias` 0; 1 Reyes 17:4-6) are `ravens.ts`: beak, throat,
  folded wings, wedge tail, some 60 cm, jet black with a sheen (Perspicacia
  «Cuervo»). Four of them, and the food on a stone, are ours.
- **The run to Jezreel** (`elias` 5; 1 Reyes 18:45, 46): a real run
  (`codeClips.ts` `run`; stride 2.7 m at 4.2 m/s), the chariot 9 to 13 m
  behind, bare ground where they pass. The soldiers have no such clip: the
  Amorites under the hail still walk fast.
- **Lesbos and Quíos cut by a line** (`pablo-3` 6 to 8). Not the terrain: the
  tint of the Roman empire, whose traced edge ran straight through both
  islands. It goes by the sea now, west of the islands off Asia
  (`plans/research/borders/scripts/correct.mjs`, then build-territories.mjs).
  Land with no territory is still nearly black and in steps there (Psara,
  Lemnos): it is the satellite photo, 2.5 km a pixel.

Draws and thousands of triangles (`?depurar`, 1200x675, shadows off), the
dearest second counted, before and after, against the journey's dearest step
of those counted before the change:

| Step | Before | After | Its journey's dearest |
| --- | --- | --- | --- |
| `pablo-roma` 6 | 67, 621 | 78, 824 | step 0: 186, 1,936 |
| `elias` 0 | 79, 1,597 | 79, 1,628 | step 2: 185, 2,378 |
| `elias` 4 | 128, 2,149 | 121, 1,626 | the same |
| `elias` 5 | 110, 1,937 | 117, 1,678 | the same |
| `gabaon` 3 | 122, 1,661 | 111, 2,958 | step 0: 211, 3,987 |
| `gabaon` 5 | 189, 3,797 | 131, 2,945 | the same |
| `gabaon` 6 | 120, 2,625 | 127, 2,543 | the same |
| `babilonia-539` 1 | 117, 4,041 | 128, 4,013 | step 5: 167, 4,019; step 0: 104, 4,132 |
| `sodoma` 1 | 163, 1,975 | 163, 2,077 | step 2: 121, 2,203 |
| `samuel` 0 | 78, 1,906 | 78, 1,904 | not counted |

`gabaon` 3 costs up to twice what it did (the whole army is in sight), within
what its journey costs. The same second of the same build can differ by half a
million (Babilonia's 17 s: 3,463 and 4,041 before), so Babilonia costs as much
as it did, not less. Not counted: `exodo` 4, where only Moisés's weights
changed, and `pablo-3` 6 to 8, where only the territory did.

The dust of the hail, of the cave's stones and of the diggers, and the spray
of the chariot, hung as pale balls while the steps played (not in the stills):
smaller and fewer now.

Looked at still and playing, but for the end of `elias` 5 (from 12.2 s), the
ravens and the cloaks, seen only still. Weak: the hail is dark, and the men in it walk;
Elías is small from 9 s on, and Jezreel isn't in sight at the end; the bank
where Ciro's men dig is smooth and bare; Moisés's robe shows a little at the
shoulder.

## What a fresh viewer could not read, December 31

People new to the map saw every step at 4 s and at 11 s. This is what they
found in `creacion`, `diluvio`, `abrahan`, `sodoma`, `jacob`, `jose` and `jesus`.

- **Plants** (`creacion` 5; Génesis 1:11, 12): the camera stands on the ground
  of the Jezreel valley while grass, shrubs and trees with fruit come up
  (`THIRD`, `ORCHARD`). Ours: which trees, where, and that they grow in
  seconds. The pale angular patches were the bare rock's picture in the coarse
  far relief, still there from above and no longer in the frame.
- **Sun, moon and stars** (`creacion` 6; 1:14-19): from the lake's east shore,
  the clouds part, the sun sets, then a young moon and the stars. The order
  within those seconds is ours.
- **Sea and air** (`creacion` 7; 1:20-23): the camera 3 m over a quiet sea,
  plesiosaurs, a whale, dolphins and pterosaurs near (`makeShoal`). The kinds
  and that they are together are ours. A shot at sea counts its height from
  the sea's bed (here some 7 m down), not from the water.
- **Adán and Eva** (`creacion` 9; 2:8, 9, 22): near, on green ground, with fruit
  trees, the river and quiet animals. The garden had never been green when
  the year changed with the camera still far: it was made once, too early.
  They wear clothes here for decency only: they were naked (2:25).
- **Moria** (`abrahan` 10): both faces from 8 s on, the ram beside them.
- **Sarái's hair** came through her veil (`abrahan` 3, `sodoma` 2): bound to
  the head, and the veil to the neck. `mend-weights.mjs` (`HAIR`) leaves out
  the hair the veil hides. The women round Lot wear the same model.
- **Fields in a clearing** (`jesus` 6, 14, 21, `abrahan` 3): the painted rows, the
  tall crop and the terraces' walls thin out in an uneven line round the bare
  ground of every stage and tableau (`farmland.ts` `clearings`): one cure for all.
  Not yet round Babel, the sieges, the entry or the birth (`acts.ts`).
- **The smoke of Sodoma** seen from Mamré (`sodoma` 4; 19:28, "como el humo
  denso de un horno"): one broad column.
- **The stairway** (`jacob` 1): the wall across its foot was the fold of Betel's
  flock. No town's fold stands within 90 m of a staged account now.
- **Siquem** (`jacob` 8): three men that are not one.
- **José** (`jose` 0 and 1; 37:12-17): his father sends him off from the tents,
  and the man at Siquem points the way. Sourced: that Jacob sent him from
  the valley of Hebrón, and that a man found him wandering and told him of
  Dotán. Ours: who stands by and how they all look.
- **Transfiguration** (`jesus` 15; Mateo 17:1-8): the glow is laid over the snow
  instead of added to it, behind him, with a faint one on his face.
- **Into Jerusalén** (`jesus` 18): those who walk leave the middle of the road open,
  and the near view is from ahead of him.

Left as they are: the rainbow (`diluvio` 7) comes at 17.8 s with the words that
name it. The ark touching ground (`diluvio` 5) still looks afloat at 11 s:
the mountains are under the water then, as the text says. A lean, a splash
and a nearer camera were tried: the first two were not seen, and the third
showed the land too soon.

The card's work (ms a frame at 1200x675, shadows as they come, before and
after): `creacion` 5 2.8 and 2.8, 7 1.9 and 1.9, 8 3.5 and 3.2, 9 3.7 and 3.5.
`jose` 0 went from 2.2 to 4.7: it was an empty land from afar and is now
people, tents and a flock from near, as `jesus` 15 is (4.8). Not measured at
4K.

## Pablo's journeys filmed, December 31

Of the 51 steps of `pablo-1`, `pablo-2` and `pablo-3`, only Atenas had people
in it. Seven more are filmed now, each a tableau with its shots (18 to 21 s).
Not a letter of a title or a text changed (the narration's dry run: 0 clips).

| Step | What is seen | From the text | Ours |
| --- | --- | --- | --- |
| `pablo-3` 17, `arresto` | Two men drag Pablo over the temple's court, a crowd after them; Claudio Lisias and two officers run down the stairs, soldiers behind; Pablo in two chains between two soldiers, others holding the crowd off | Hechos 21:30-36; the Antonia at the north-west corner of the court, with its own way down to it (Perspicacia «Antonia») | where on the Antonia's wall the stairs and their gate stood, and their shape (none are drawn there: `+fortStairs`); how many people; Lisias's white cloak |
| `pablo-3` 5, `troas-eutico` | A house of three floors at night, its top windows lit; inside, Pablo speaks and Eutico nods in the window; the window empty; below, Pablo on his knees embraces him, alive | 20:7-12: midnight, many lamps, the third floor, the window; Timoteo, Aristarco and Lucas were there (20:4-6) | the house (`+upperRoom`) and its place in the town. The fall isn't shown, nor anyone lying there |
| `pablo-1` 7, `listra` | Before the gate a lame man listens, Pablo looks at him, he gets up and walks, the people cry out; then, farther out, stones on the ground, the disciples round Pablo, and he gets up | 14:8-11, 19, 20 | the spot by the gate (the text puts Zeus's temple there, which isn't drawn); how many disciples. The stoning isn't shown |
| `pablo-2` 6, `filipos-rio` | Pablo sits by a river and speaks to women; Lidia listens, her purple beside her; then both stand in the water, her household on the bank | 16:13-15 | the river's course: the map has none there (Perspicacia «Filipos»: the Gangites ran near the town). It is the brook of other stories, 6 m wide. The baptism stops just before |
| `pablo-2` 12, `corinto-taller` | The flight over the town, shorter, then a court: Áquila, Priscila and Pablo sew dark cloth; Silas and Timoteo arrive | 18:1-5 | the court and how they worked (`+workshop`, `+tentCloth`); tents of goat hair, the «cilicio», are in Perspicacia «Tarso»; what these three sewed, the text does not say |
| `pablo-3` 10, `mileto` | On a quay Pablo kneels and prays with the elders of Éfeso; they weep and embrace him, and go with him to the ship | 20:36-38 | the quay: the text says neither where they prayed nor how the harbour was |
| `pablo-1` 3, `pafos` | Before Sergio Paulo, Bar-Jesús speaks against Pablo, who looks at him and points; he feels about and is led by the hand; the proconsul rises, amazed | 13:6-12 | the proconsul's house (the Roman court of `roma`, on a footing with steps, `+podium`), and who else was there |

`arresto` stands on the temple's court as drawn (`floor`). Two of the seven
aren't where one would look for them:

- **Mileto** is some 7 km inland as the map is drawn: its gulf has silted up
  since, and the relief is today's. The scene is at the nearest shore with
  deep enough water, to the south-west, on a mole 100 m long, since the land
  as drawn goes under the water little by little (`far` in its tableau lets it
  stand over 6 km from its place).
- **Corinto**: the Acrocorinto isn't seen. The relief rises evenly to some
  590 m in the south, with no rock of its own over the town. It isn't faked.

New for these, and free for others:

- **Poses** (`codeClips.ts`): `rise` (up off the ground, once), `bound`,
  `kneel-hug`, `sew`, `doze`, `tell-ground` (speaking, seated on the ground),
  `weep`, `grope` (blind, feeling for somebody). Pablo's staff is part of his
  model; it goes away in the poses where his hands are busy (`staff.ts`
  `stowStaff`).
- **Tableaux**: a deck with a sixth number slopes (stairs people run down);
  `lamps` are small flames with a glow and one warm light on people, two draws
  for all of them.
- **People** (`aliases.json`): Eutico, Marcos, Áquila, Priscila, Lidia, Lisias,
  Bar-Jesús, Sergio Paulo, and a Silas who can walk. Their clothes are ours.

Marcos is now in the steps from Salamina to Perga (Hechos 13:5, 13), and
Priscila and Áquila in Corinto and Éfeso (18:2, 19) as well as Cencreas.

What they cost the card, at 4K (3840x2160, GTX 1080 Ti, one run on a machine
others were using): 13.1 to 17.5 ms a frame, 59 to 191 draws; Atenas takes
17.2, and the same before and after this work. The arrest draws 4.7 million
triangles (the temple and the town), 15.3 to 16.1 ms.

Left, or weak:

- The prison of Filipos (Hechos 16:25-34) isn't filmed, though the step's text
  names it too: the step has one scene, and the text begins with Lidia.
- Áquila and Priscila are half behind the story's card after 9 s.
- The labels say "Paulo" and "Prisca", the first names in `people.json`, where
  the texts say "Sergio Paulo" and "Priscila".
- The test that whoever sits on the ground isn't cut by it lets up to 5 % of
  the points of Pablo, Lidia's and Silas's models go under (the hem of a
  robe, a bag): looked at, they don't show.
- Houses of Pafos near the harbour stand in the sea as drawn; the shot starts
  nearer so as not to show them.

## The people the text is about: Gabaón and Éxodo (December 31)

People who had never seen the map looked at every step at 4 and at 11 s. In
these two stories the camera often filmed land. Each step now shows what its
card says from its first seconds on.

- **Marches kilometres long** (`gabaon` 1, 2 and 4). The men were drawn six
  times life size and run over the hills in seconds. They are life size now,
  at a man's pace, and each shot films them farther along the way (`Legs` in
  gabaon.ts; the hail already did so). No plants stand on the stretches filmed.
- **`gabaon` 0**: fourteen companies in ranks all round the hill, the tents
  behind them, and the five kings together before the nearest, each named
  (`partyIndex`).
- **`gabaon` 1**: Josué leads the column by moonlight, up from the Jordan, in
  the hills, and over the last crest with Gabaón below. The torches and the
  camps' fires are drawn from the step's second (`Pictures`), so a paused step
  has them too.
- **`gabaon` 2**: the camp fallen upon at dawn, then the flight up a slope the
  sun reaches (the old place lay in shade).
- **`gabaon` 4**: Josué is in every shot of the sun and the moon, and from
  12.6 s the pursuit. A shot that aims (`look`) at something a kilometre off
  cuts away whoever is nearer than some 10 m, since the near plane goes with
  the distance to what is aimed at: that was why he was missing.
- **`gabaon` 5**: the hill's loose blocks were laid level with its mouth, over
  ground that falls away. Each goes down to its own ground (`settle`).
- **`exodo` 8**: the sea stands open by second 2, not 5 (`RED_SEA` in
  storyTimes.ts, which the music follows): Israel between the two walls, the
  pillar behind them, and at the end the chariots in the same way as it closes. The
  names of those who led go from the sky in that last shot, which looks back.
- **`exodo` 13**: the smoke and the fire on the mountain are drawn from the
  step's second (mountainSmoke.ts, for the loose particles, which had drifted
  off by the time anyone looked), and Israel stands at its foot in every shot.
- **`exodo` 17**: a new scene, `espias`: Moisés sends the twelve off, and from
  6.8 s Josué and Caleb speak before the people (Números 13:17; 14:6-9). `who`
  in a tableau's cast names one whose model is nobody's own.
- **`exodo` 25**: the walls fall at 9.7 s, not 16. The march is at a man's walk, in two
  shots on two days, for a lap told in seconds went by at 130 m/s. Josué has no
  name over him once he is too far to be seen. The dust thins from the
  fall on, but after 13 s it still hides most of the ruins.
- **Sinaí's camouflage** (`exodo` 1, 13 and 14). Its heights are a point every
  100 m, so a whole mountainside has one slope, near the one at which the
  ground turns to rock: the noise that breaks that edge painted all of it in
  two tones. Within 9 to 12 km of the mountain the rock comes in as softly near
  as it does from afar, and with no beds (the stripes): it is granite. The paler
  rectangle was two triangles of the mesh a little steeper than their
  neighbours, for the rock went by the slope of the mesh's own face. There it
  goes by the smooth slope (the normals' picture).

What the steps cost, GPU ms at 3840x2160 on the GTX 1080 Ti, held at 2, 5, 8, 11
and 15 s (so without loose particles, such as Jericó's dust):

| Step | Before | After |
| --- | --- | --- |
| `gabaon` 0 | 21.4, 22.1, 26.0, 16.5, 16.6 | 18.3, 23.8, 23.6, 21.0, 20.4 |
| `gabaon` 1 | 18.1, 22.1, 20.1, 22.0, 18.1 | 24.9, 23.2, 24.6, 17.5, 17.0 |
| `gabaon` 2 | 16.7, 27.0, 23.8, 18.4, 16.9 | 22.5, 24.7, 25.2, 24.3, 24.4 |
| `gabaon` 4 | 19.7, 11.9, 11.6, 10.2, 19.7 | 22.6, 16.8, 16.9, 11.1, 18.7 |
| `exodo` 1 (same shots) | 18.5, 25.6, 24.0, 26.1, 28.8 | 18.8, 25.7, 24.3, 26.3, 29.3 |
| `exodo` 8 | 16.6, 13.6, 17.4, 10.0, 15.0 | 18.7, 15.7, 15.2, 13.8, 18.0 |
| `exodo` 13 | 13.6, 18.0, 19.2, 9.4, 16.0 | 16.2, 16.4, 15.0, 17.4, 16.4 |
| `exodo` 17 | 15.8, 15.9, 15.8, 14.5, 15.1 | 20.6, 20.1, 19.2, 18.5, 18.6 |
| `exodo` 25 | 19.1, 20.1, 22.3, 25.4, 15.6 | 20.7, 21.9, 21.9, 21.4, 22.8 |

**The 3 % a change may cost is met only by the ground** (`exodo` 1: 1 to 2 %). The
new shots cost more than the old in most seconds: over the five, 4 to 7 % more in
`gabaon` 0 and 1, `exodo` 13 and 25, 12 % in `exodo` 8, and 17 to 26 % in
`gabaon` 2 and 4 and `exodo` 17, which now takes over a 60 Hz frame (16.7 ms)
all along. By parts (the profiler's G): in `exodo` 17 the shade in the corners
(AO), which cost nothing from far, takes 4.4 ms from near, and the people 1.7;
in `exodo` 13 at 11 s the ground takes 5.1 more and the people 1.5; in `gabaon`
0 at 15 s the ground 3.7 and AO 3.6. That is the price of standing beside people.

Ours, not the Bible's: how many companies there were, their order and tents, and
that the kings stood together; the moon on the night of the march, the torches,
the crest; from which side the camp was attacked and the slope of the flight;
the commanders beside Josué as he speaks; the pace of every march and of the
crossing; where the twelve set out from, that people watched, that the other ten
stood behind Josué and Caleb, and Caleb's clothes; how high the smoke and the fire
were; Josué at the head of the column round Jericó, and two days shown for seven.

## Steps that did not show what their card says (January 1, 2027)

A viewer saw stills of every step at 4 and at 11 s. These twelve did not show
what their card tells, and do now. No title, text or note changed.

- **`jerusalen-607` 2** (2 Reyes 25:8-10; Jeremías 52:12-14). The temple was
  drawn lighter and lighter until it was gone, and the houses stood whole.
  Now (templeFire.ts) soldiers with torches have set it alight; its walls and roof, cut
  into pieces, come down from 4.9 s, and from 9 s it is a smoking heap in the
  court, whose wall is broken. The ruins the map has for the years after 607
  stand round it, burning. All of it goes by the step's second, so a paused step
  has it too.
- **`babilonia-539` 1** (Isaías 44:27; Jeremías 50:38). Ciro (`@ciro`) before
  the walls with his officers, then the digging. Where the canal leaves the
  river each bank ended in a cut with a dark gap between: the corners are one
  rounded heap now (`canalCorners`).
- **`babilonia-539` 5** (Daniel 5:30; Isaías 45:1; Jeremías 51:30, 31). Up from
  the riverbed with torches and in by the gate on the quay, which stands open
  (the map's model of a gate is shut: dark doorway and leaves are set before it).
  From 7.2 s in the hall: two files of soldiers between the tables of the
  banquet, and from 9.9 s what they see, Belsasar at his table. Nobody is seen killed.
- **`babilonia-539` 6** (Daniel 5:31). Darío, about 62, on a throne in that
  hall; officials of Babilonia bow before him, nobles at both sides.
- **`elias` 4** (1 Reyes 18:42-45). Elías on the ground, bent over his knees
  (a clip of its own, `face-to-knees`), filmed from before him: from behind, his
  mantle hides that he is a man. His helper goes and looks; at 11 s both are
  there, and the cloud over the sea. The scene stands 60 m south
  of where it was, on the level crest: there the ground fell away at 45°, which
  stretched its picture.
- **`exodo` 4** (Éxodo 9:23-33). No fire falls in a lane round Moisés, nor burns
  between him and the camera.
- **`exodo` 12** (Éxodo 17:12). Hur a step nearer: his hands are at Moisés' arm.
- **`exodo` 14** (Números 10:11-28, 33, 34). The camp whole and the cloud going up
  from over the tabernacle (`Struck.cloud`); from 5 s the ark and who carry it;
  then Judá's division with its banners (`@juda`), and the column. The camp is never
  seen whole again after it has been struck.
- **`gabaon` 5 and 6** (Josué 10:3, 16-27). The five kings were five of their
  own soldiers. Each has clothes and a headband or crown of his own
  (aliases.json), and his name. They run to the cave in sight of the camera; in
  6 they stand in a row before it at 4 and at 11 s. They are led away, and
  their death is not shown.
- **`sodoma` 0** (Génesis 18:1-15). At 11 s the three at the meal, Abrahán by them
  and Sara at the tent, none behind the card. The pale strip was the floor
  cloth of the tent's model, bluish in the shade: the tents stand 35 cm deeper,
  and the near one has reed mats over it (`+tentMat`).
- **`jose` 4** (Génesis 50:22-26). New, `jose-muere`: José, 110 years old, in white linen,
  seated on his bed, with his brothers and their families and two of his
  household round him. He is alive in every shot.

**Clothes of the wrong colour, in many stories.** aliases.json names a garment
by the numbers of its colour groups (`bases`), and so does dress.ts (`MENDS`).
On December 31 `dress-zones.mjs` ran again for one more person and came out
with the groups of thirteen others in another order (levite-priest, jose,
jose-carpintero, juan-apostol, nehemias, lucas, noe, lot, isaac, elias, maria,
rebeca, sara). Everyone made from them was painted in the wrong places: all the
persas were green. Their groups are the old ones again, and the script now
keeps whoever is already in the file.

Ours, not the Bible's: how the temple fell and who held the torches; where Ciro
stood and with whom; which gate they came in by, the torches, the files of
soldiers and where Belsasar was; that Darío was given the kingdom in that
hall, his throne, clothes and who was there; how far off the helper went; the
looks of the five kings, and that they stood in a row; how high the cloud rose;
José's house and his bed, which of his family were there besides his brothers
(Génesis 50:24), and that he was seated.

What they cost, GPU ms at 3840x2160 on the GTX 1080 Ti, held at 2, 4, 6.5 and
11 s (one run on a shared machine, without loose particles):

| Step | Before | After |
| --- | --- | --- |
| `jerusalen-607` 2 | 22.1, 21.3, 18.6, 23.2 | 17.7, 17.8, 13.7, 19.2 |
| `babilonia-539` 1 | 16.9, 16.3, 13.4, 12.8 | 18.0, 17.9, 13.6, 13.1 |
| `babilonia-539` 5 | 19.6, 18.2, 19.4, 17.8 | 21.1, 20.2, 20.1, 20.2 |
| `babilonia-539` 6 | 17.6, 17.6, 17.9, 17.3 | 19.2, 18.4, 17.5, 17.4 |
| `elias` 4 | 26.1, 24.7, 24.3, 18.5 | 26.0, 27.6, 27.0, 20.2 |
| `exodo` 14 | 24.6, 20.7, 22.6, 22.3 | 21.0, 21.5, 20.2, 22.5 |
| `gabaon` 5 | 22.5, 21.0, 20.3, 22.9 | 21.0, 20.9, 19.4, 21.5 |
| `gabaon` 6 | 20.5, 24.5, 25.0, 21.9 | 24.4, 24.7, 25.2, 24.4 |

`jerusalen-607` 2 costs less, for the ruins are fewer than the houses were.
Over the four, `babilonia-539` 5 costs 9 % more, `elias` 4 8 %, `gabaon` 6 7 %,
`babilonia-539` 1 5 % and 6 3 %: nearer people. Not
measured: `exodo` 4 and 12, `sodoma` 0 (nearly the same pictures as before) and
`jose` 4 (new).

## The demons and the pigs, and eight cards seen at 4 s and 11 s (2027-01-01)

Found by a viewer who looked at every step at 4 s and at 11 s; each cured and
seen again in stills at those seconds.

- **Los demonios y los cerdos** (`jesus` 11; tableau `gerasenos`, act `swine` in
  `swine.ts`) had only the high map. Now four shots: the man runs from the tombs to Jesús on
  the beach (Marcos 5:2, 6; Lucas 8:27); he kneels before him (Marcos 5:6);
  the herd, 2,000 (Marcos 5:13), comes down a break in a bluff into the
  lake, seen from 35 m over the water (Mateo 8:32), while its keepers
  run off (Marcos 5:14); he sits clothed and calm before Jesús, and people of the
  region look on from a way off (Marcos 5:15; Lucas 8:35). One man, as in
  Marcos and Lucas; Mateo 8:28 counts two (the study note on Marcos 5:2).
  - The place: the east shore 1.5 km south of Kursi, where the hills of the map come
    nearest the water. Perspicacia («Gadarenos») says that the ruins of Kursi fit
    the account best, and that it isn't certain.
  - The pigs are made in code (no model of one): lean, dark, bristly. They go
    under behind the foam and are gone by 14.6 s, when the shot is another.
  - GPU at 1920x1080 on the GTX 1080 Ti: 5.2 to 6.1 ms over the step, against 4.9 to
    6.4 in `jesus` 10, with the whole herd in sight 5.5.
  - The drawn lake is a hand deep for some 20 m off this shore and looks like
    wet sand there, so the bluff stands out into it (`OUT`).
- **`pablo-3` 10**: the embrace is filmed from behind the elder. Pablo's arm still
  goes through his shoulder, which from the side was a stump: the angle hides
  it, nothing else. The third head is out from between theirs. The elder is
  another model: why `greek-man` in light blue had white specks and holes wasn't
  looked for (probably how the clothes are painted, webgpu/dress.ts), and he can
  still be seen so elsewhere.
- **`pablo-2` 12**: Áquila, Priscila and Pablo at work in one picture (Hechos 18:3). The leather
  hangs further out, clear of Pablo's knee, which came through it.
- **`pablo-1` 3**: from 8.2 s Pablo, Sergio Paulo on his seat and Bar-Jesús
  together (Hechos 13:7-11).
- **`jesus` 16**: all of it sooner (`L` in stages.ts): the stone is being moved at 4 s and Lázaro is
  coming out at 11 (Juan 11:39-44). A natural rock's edge goes 2.6 m further down, for
  the hillside falls away beside it.
- **`pablo-roma` 7 and 8**: the dark of the hold stood up to her rail, over the
  deck: the black slab. The «ribbon of foam» was her own side that had
  fallen away, awash, with its pale strake and its jagged cut: it sinks now. The bank has the sea's
  colour under the water and wet sand at its top, so its edge is uneven
  and dark, no longer a straight cut; it is still a plain patch of sand. Pablo is followed as he comes up the beach.
- **`pablo-roma` 14**: nobody stands between the camera and Pablo.
- **`jesus` 18**: the name of whoever rides (the clips `ride` and `cradle`, María's on the way to Egipto) stands at a
  rider's height, not a standing man's (`bodyOf`, gaze.ts).
- **`jonas` 1**: the shot goes with Jonás, not with the ship, and from a side where
  no rope crosses him as he is lifted over the rail (Jonás 1:15).

Ours, not the Bible's: in `jesus` 11 the bluff and its break, that the tombs were two
doorways in rock (the study note says caves or chambers cut in it), where
each stood, how the man looked before and after (Lucas 8:27 says he wore no
clothes: he has a cloth round his waist), who came to look and how many, the looks of the
pigs, their pace and that it took six seconds; in the others, the places of the
people and the seconds.
