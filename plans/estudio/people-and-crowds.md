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
- Not yet: the far cards keep the model's colours and carry nothing; the
  bundle's cloth is one of five fixed colours per kind, not per person;
  staffs (many models already hold one) and builds (stouter, thinner) are
  not done.
