# People and crowds

Moved verbatim from `plans/estudio.md` on 2026-12-22 (sections in their
original order; "below" and "above" in them may point to another file:
see the index "Moved sections" in `plans/estudio.md`).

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

### People made from other people: aliases (2026-12-22)

No Meshy credits, so new people reuse a model that is already rigged.

- **What an alias is** (`src/data/aliases.json`, `aliases.ts`): a new id
  with a `base` (its files, bones, clips and size), one or more `looks`
  (a fixed colour for each named part of the base, and `bands` painted by
  height) and what it `wears` (pieces built in code). It works wherever a
  model id does: crowds, stories, the workbench, name tags and cards, far
  cards. `npm run check:mapa` checks bases, parts, colours and pieces.
- **Parts**: `scripts/models/dress-zones.mjs` splits a base's colours into
  clusters; `bases` in aliases.json names them (tunic, mantle, belt...). A
  new base goes in `BASES` there and in `bases`.
- **Pieces** (`webgpu/garments.ts`): caps, crowns, turbans, wigs, beards,
  aprons, loads, a lyre, a staff. Each is fitted to its base's mesh when it
  loads and rides the bones under it, on all three levels.
- **Far cards**: baked with the alias's first look and what it wears.
- **Where they walk** (`cityProfiles.ts` `castOf`): Philistines in Filistea,
  Babylonians, Assyrians and Persians in their cities, Canaanites before
  Israel, Egyptian priests and nobles in Egypt; carpenters, potters, porters,
  beggars, girls, sailors, singers and tax collectors by town and age;
  Midianite caravans before 1100 a.E.C. (`travel.ts`).
- **Characters**: Eliseo, Taré (until he dies in Harán), Benjamín (from the
  way to Egypt) and Judá appear in the stories that name them. Débora, Rut,
  Noemí and Booz are ready but have no event on the map (Ana has one since
  2026-12-23): only the
  workbench shows them.
- **Found on the way and fixed**: the dress code was blended across each
  face and lost its last bits (cloth speckled with other colours), and every
  card baked in the browser was upside down.

What the looks rest on (all in our own words):

- Clothes in general, beards, hair, headgear: Perspicacia «Indumentaria»,
  «Barba», «Cabello», «Prenda para la cabeza», «Vestido oficial». Common
  people mostly went bareheaded or under the mantle; a cap marks rank or
  another nation (Daniel 3:21; Ezequiel 23:14, 15).
- Assyrians, Philistines, Persians, Canaanites, Egyptians: the soldiers'
  colours in `plans/research/references-ot.md` and `references-nt.md`, on
  people without weapons.
- Trades: Perspicacia «Alfarero», «Recaudador de impuestos»; the Levite
  singers' white linen, 2 Crónicas 5:12.
- Débora, Rut, Noemí, Booz, Ana, Eliseo, the Midianites, José's brothers and
  the courts of Egypt and Babylon: how the recent illustrations of «Lecciones
  que aprendo de la Biblia» show them. Sailors and Greek women: «Testimonio
  cabal», pages 198 and 204.
- Taré, Benjamín and Judá: no particular source for their look; period
  clothes in colours that tell them apart.

### Builds, bundles, cards and feet (2026-12-22)

- **Builds** (`townStanding.ts` `buildOf`): a generic person is up to 13%
  narrower or wider than the model (a child 6%), most of them near it.
- **Staffs**: built (set 7 in kit.ts, `?llevar=7`) but given to nobody: it
  rides the hand, upright on a man who stands, but level behind him as his
  arm swings in the walk. It needs a walk that holds that arm (as the water
  carrier's `freeze`).
- **Bundles**: tied in one of eight cloths, by the copy's own code.
- **Far cards of the generic people** take the copy's wool and dye
  (`dress.ts` `cardDress`), told apart by how coloured the picture is, not
  by a mask; they still don't show what the copy carries. A card's shader
  has no room for another number between its stages (16): the colours travel
  in the two a house's tints use.
- **Feet on hills for the Meshy-rigged people**: their files have the baked
  bone matrices but no skeleton, so `scripts/models/meshy-legs.mjs` works
  out each leg joint as the spot two bones move alike (0.8 to 4.2 mm off at
  worst) into `src/data/meshy-legs.json`. **Run it again after importing one
  of the 12.** Read back in Jerusalén, year 30: the water carriers' planted
  feet from 1.3 cm off the ground to 0.2 (worst 3.3 to 0.8), as the Mixamo
  people. On a 31° slope everyone keeps 5 to 9 cm: the limit on how far a
  robe's leg may bend. The elder's model stands 41 cm beside its own middle
  (the staff counts in its box), so on that slope he is still in the ground.
- **The GPU crowds' way back**: if a town's passes don't compile, the
  hand-over throws or five read-backs in a row fail, its people are stepped
  on the CPU for good, with a warning in the console. Tried by making the
  compile fail: 58 of 60 people walked on.
- **Not done**: grabbing, and the flocks on the GPU (looking: 2026-12-23,
  below, with the staffs, the elder's middle, the cord and the knots).
- **What it costs** (Jerusalén, year 30, street level, 1600×900, three runs
  each back to back on a busy machine, against the build before all of
  this): a frame 18.5-22.9 ms before and 17.9-26.4 after, so no difference
  outside the noise; the models' share of the CPU about 0.45 ms more in
  every run (3.0 to 3.5: more kinds drawn). To be measured again on a
  quiet machine.
- **Blotched tunics fixed**: shades of one cloth came as several colour
  groups and each was dyed apart. `dress.ts` `garmentsOf` dyes those of
  about the same colour together.
- **What a fresh pair of eyes still found weak**: the headcloth with a black
  cord on the generic men looks like today's (it is in the model); an
  alias's far card can differ from its near clothes when the copy wears its
  second or third look; bundles are plain balls without a knot; the
  porter's sack and the carpenter's beam are not held; the Persian, the
  Canaanite, the Midianite and the Egyptian priest are the least
  recognizable; a red dress dyed white keeps pinkish folds.

### Looks, staffs, a fall on the face, clearer peoples (2026-12-23)

- **People look at each other** (`gaze.ts`): `lookAt(who, point | null)`
  turns the head, then the neck, then a little the spine, with limits
  (72° to a side, 32° up, 30° down), eased by a spring, so a new point or
  none makes no jump. Up to 48 people at once, within 45 m of the camera,
  and not on phones, as the feet. They sit first in the 96 slots of the feet
  on hills and share its rows (`ikOut`, 26 to 32 rows: 9.2 KB more, and 3 KB
  of what each looks at). The pass runs only while somebody looks.
  Used in the staged moments: `looks` in `tableaux.json` ([first, last, at]
  of the cast) and `turnHeads` in `stages.ts`.
  Not done: town people glancing at a traveller who passes, and grabbing.
- **Staffs planted** (`staff.ts`): the generic man, the shepherd and the
  elder always had a staff in their model, bound to the forearm: it is what
  went out level behind them. As their clips load, that arm is held as when
  they stand, with a little swing, and the staff takes the hand's end bone
  (which leads nothing): down with the other foot, still while the body goes
  by, lifted forward. No work per copy or frame. The staff's points are told
  from the body's by a line along it (`STAFFS`): after importing one of the
  three again, set them again.
- **Falling on the face** (`prostrate.ts`): a clip made as the file loads
  for Meshy's walking people: to the knees, then the brow and hands to the
  ground, the staff laid in front. It replaces the leaning board in Carmelo
  (1 Reyes 18:39). Its joints come from `meshy-legs.mjs` (`arms`).
- **The elder** is brought to his own middle as his bones load
  (`OFF_MIDDLE`); his far card is not, until it is baked again.
- **The headcloth's black cord** is painted as a twisted band of the cloth
  (`dress.ts` `CORD`); its shape is still in the model.
- **Bundles** have a knot with two ears, the porter's sack a tied mouth.
- **The four peoples**: the Persian a fluted cap and a wide yellow sash (the
  officer of `references-ot.md` 4); the Canaanite a head cloth and a wrapped
  striped kilt (7); the Midianite a knotted headscarf and gold earrings
  (Jueces 8:24-26, Perspicacia «Arete»); the Egyptian priest pleated linen
  under his shaved head (Perspicacia «Sacerdote», «Cabello»). Their cards
  still show the old clothes.
- **What a fresh pair of eyes still found weak**: the generic man's tunic
  has holes in mid-stride and comes through his cloak when he bows; the
  hand slides a little on the staff; the Midianite would not be named by
  his look; the priest's shaved head reads as a cap and his sash as a
  plank; the porter's straps are stiff bars.
- **Ana at Siló**: an event about 1180 a.E.C. with a span of 1185-1175. Only
  1 Samuel's opening (c. 1180, Toda Escritura) dates her; the span is a
  reckoning. Its narration is not recorded.
- **Moisés's staff at the transfiguration** went level across him for the
  first half of his `talk` clip (10.3 s, on the free clock, so the same
  second of a step shows another moment of it each time): he gestures with
  the hand that holds it. Not from the looks or `staff.ts`: at ten moments
  of the clip it is the same in the build from before them, with them and
  with `?miradas=0`. He stands (`idle`) while Elías talks. Whoever holds a
  staff in the hand on the Mixamo rig should not be given `talk`.
- **What the looks cost** at the transfiguration, against `?miradas=0`
  (nobody looks), three turns each, ten readings a turn, the card at 97-100 %
  from other programs: `render` medians 2.00, 2.08, 2.08 ms with them and
  2.12, 2.34, 2.01 without; `models` 0.56, 0.57, 0.56 and 0.54, 0.65, 0.53.
  No reading over 2.12 with them (3.04 without): the 10-15 ms seen after the
  merge did not come back, so nothing was changed.

## Walkers and the yards' walls, watched (2026-12-23)

30 E.C., 51 s in each town, every person's place read ten times a second and
compared with the yards' wall blocks. Jerusalén: 600 people, 42.8 km walked,
8,578 lengths of wall; one soldier was inside a wall for a single reading: one
possible crossing, not told apart from the reading itself (places are carried on
between read-backs) nor seen by eye. Nobody stood stuck (4 s still, not waiting). Capernaúm: 95 people (60 moved), 3.7 km, 105 lengths; nobody inside
a wall, nobody stuck. Pictures from two streets of Jerusalén and one of
Capernaúm show nobody in a wall, but few people to judge by: in the 100 s at
Jerusalén, a caravan of camels and two or three walkers.

## Clothes in one piece, and poses made in code (2026-12-30)

- **Why clothes came apart.** Blender's automatic weights (autorig.py) took
  each of the ~130 pieces a model's skin is cut in for its texture as a body
  of its own: of two points at one place, one went with the thigh and one
  with the shin. In every clip the stories use, 90 to 1,000 such points opened
  (worst: Pablo sitting, 76 cm). The fault is in the rigging, not in Meshy's
  models: the 12 people Meshy rigged have none.
- **`scripts/models/mend-weights.mjs`** mends the files (50 people, three
  levels, WebP and KTX2; only the weights change, 1.2 MB more in all): one
  weight at one place; what still jumps is spread; belts and sashes tied to a
  forearm go back to the waist; arms bend at elbow and wrist; the priest's
  robe and the Assyrian's kilt are bound again to the legs. The lighter levels
  take theirs from the full one. `import-models.mjs` runs it on every person it
  imports, and `legs.test.mjs` checks that no seam is open. Mending when the
  files load was tried first: 17 to 80 ms a file, too much.
- **Measured after:** no seam opens. The most an edge still grows:
  Moisés with both arms up 31 cm, the angry fisherman 31, the fisherman
  pulling 26, Pablo sitting 25: cloth stretched between two limbs, not torn.
- **Poses** (`codeClips.ts`, added when the shared motions load, after
  `hold-walk`): `sit-ground` (legs crossed), `arms-up` (seated, both arms),
  `hold-up` (standing, hands ahead under another's arm), `embrace` (played
  once, with `begin`), `angry`, and `angry-walk`, which whoever has `angry`
  plays while he moves. Each says where a few bones point; the rest is a clip
  of the file. 325 rows more in each person's texture (172 kB).
- **Used:** the 5,000 and Caná sit on the ground (the chair's pose let down
  40 cm is gone, with `sunk`); Moisés sits on the stone with Aarón and Hur at
  his forearms (Éxodo 17:12; `codeClips.test.mjs` measures their hands); José
  and Jacob embrace (Génesis 46:29); 14 of Nazaret's crowd shake their arms
  and push (Lucas 4:28, 29).
- **Jesús at 12** is `timoteo`'s model, a beardless young man in a tunic and
  mantle, at 0.84: no beard, but still a grown youth's shoulders. A model of a
  boy that can sit would be better (`israelite-child` has no `sit`).
- **Still weak:** the robe under Jesús' mantle at the left shoulder; a flap of
  skin by the Assyrian's spear hand; a cloak pinned to the hand (Isaac's base)
  opens like a wing when he raises the arm. The far cards were baked from the
  files before the mending: the same shapes, but `bake-cards.mjs` (it needs
  KTX-Software) will list them as changed.

## People who stay along the lanes (2026-12-30)

A great city's 600 walkers are shared between tens of kilometres of lanes (Babilonia 115, Menfis 45), so
most lanes had nobody. `townFolk.ts` sets people who stay in one place by the lanes' edges, about one
group every 17 m of lane where nothing thins them, at most six times the crowd's cap in a town:

- Two talking (Ezequiel 33:30), one or two seated by the wall (Zacarías 8:4), a seller seated by jars and a mat
  (Nehemías 13:16, 20), women kneeling at the hand mill (Mateo 24:41), children (Zacarías 8:5; Mateo 11:16),
  a tied donkey. How many, where and by whose door is ours.
- They are placed by a hash of the spot, never by the town's seeded draws: no layout or walker changed. They stay
  clear of houses, rooms, stalls, walls, stairs, water and what an account keeps open, and off lanes under 2.2 m.
- Those who sit have a stone under them (the clip `sit` is of someone on a chair).
- `townPack.ts` carries a copy's looping clip out of the worker. The land's plainest models only walk and stand, so
  who sits or talks there is `townsman` or `townswoman`.
