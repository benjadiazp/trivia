# What the Bible map would want from Nielo

A wishlist from `../trivia` (the Bible map: three.js, WebGPU only, in the
browser) for the Nielo agent's backlog. Written 2026-12-22. It is a list of
needs and of the evidence behind each one, not a design: how each need is met
is Nielo's call, under its own rules and the owner's yes.

Where an item says *the map today*, the evidence is in this repo:
`plans/3d-workflow.md` (the asset routes compared, and a tree tried in Nielo),
`plans/estudio/open-map-work.md` (the open map work, bucket C waits on
models), and the files named.

## Why now

- The owner has no Meshy credits left. Seven groups of open map work wait
  on new models (bucket C of `open-map-work.md`): 15 kinds of people, 9 named characters, 7 animals, 4 soldiers'
  rigs and falls, tree species and more house kinds.
- The map's interim route (`plans/3d-workflow.md`) is code: trees grown in
  `trees.ts`, props in `buildings.ts`, people recombined from the ~150
  models it has. That works, but every asset is TypeScript the owner can't
  tune without an agent, made with no checks of its own. A recipe tool with
  measurements and a viewer is what Nielo is for.
- A tree written in Nielo's model language on 2026-12-22 (trunk `sweep`,
  limbs `arc` and `mirror`, lathe crowns riding limb bones) built cleanly in
  milliseconds. It came out as five skinned tubes and blobs with no colour.
  The gaps below are the difference between that and a tree on the map.

## Ranking

The order is the map's, by what it unblocks. **P1** unblocks open map
work now. **P2** replaces a step the map does by hand or with Blender
today. **P3** is wanted, with no date.

| # | Tool | Need | Rank |
|---|---|---|---|
| 1 | model | Seeded branching and repetition | P1 |
| 2 | model | Paths through many points | P1 |
| 3 | model | Surfaces displaced by noise | P1 |
| 4 | model | Cut-out cards (leaves, reeds, fringes) | P1 |
| 5 | model | Materials and vertex colour per part in the output; export without bones | P1 |
| 6 | model + finish | Detail levels and a far card (impostor) per model | P1 |
| 7 | finish | A web target profile the map's importer reads as it is | P1 |
| 8 | skin | Weights for a new garment or piece on an existing rig | P1 |
| 9 | motion | Human cycles: retarget clips to a rig, and layer drag on them | P2 |
| 10 | baker (O7 a) | Per-model maps that replace the Blender bake | P2 |
| 11 | baker | Per-vertex occlusion for code-built geometry | P2 |
| 12 | texture | The map's masonry and ground sets, in its own layout | P2 |
| 13 | sound | Ambience loops and simple effects from recipes | P2 |
| 14 | motion | Crowd animation textures (vertex animation) | P3 |
| 15 | model | Organic bodies, cloth over a body | P3 |
| 16 | light | A browser target for the real-time light | P3 |
| 17 | all | Reached from another repo as easily as a hosted service | P1 |

## The model language (O9)

1. **Seeded branching and repetition.** A node that repeats a part along a
   path or from a parent's bones, with counts, angles, lengths and taper
   drawn from ranges by a seed: a trunk that splits into limbs that split
   into twigs, recursively, to a depth. Also scatter on a surface (leaf
   clusters over a crown, stones over a wall top).
   - *The map today:* `trees.ts` grows the terebinth this way in about 480
     lines of TypeScript, and oak, juniper, poplar and reed are next. In
     Nielo every limb of the test tree was written by hand.
   - *Done when:* one document gives a tree, and changing the seed gives a
     different tree of the same species, deterministically (P7).
2. **Paths through many points.** A smooth curve (Catmull-Rom or B-spline)
   through N points, usable wherever `line` and `arc` are, with the sweep's
   radius able to vary along it (a list of radii, not only `end_scale`).
   - *The map today:* bent trunks, roots, vines, a shepherd's crook, a
     rope, a road's kerb.
3. **Surfaces displaced by noise.** Move a part's vertices along their
   normals by a seeded noise (the texture tool's noise nodes would do),
   in metres, with a mask by height or by facing.
   - *The map today:* bark relief, lumpy crowns, boulders, a rough wall top,
     a heap of grain. A lathe crown with no relief reads as a ball.
4. **Cut-out cards.** A flat quad or a crossed pair, mapped to a region of
   an atlas whose alpha cuts its outline, scattered and oriented by a rule
   (face out from the crown's centre, a little random tilt).
   - *The map today:* the terebinth's leaves are alpha-cut cards; reeds,
     grass tufts, palm fronds, a fringe on a garment and a banner's tassels
     are the same thing.
   - *Note:* the map draws cut-out with alpha-to-coverage on WebGPU. Cards
     cost more on Apple GPUs than solid geometry, so a check on how much of
     the screen cards cover at a given distance would help (see 6).
5. **Materials and colour in the output, and static export.**
   - Each part names a material (a texture set, or flat PBR values) and the
     glTF carries it, so the map gets colour without a second step.
   - Vertex colour from a rule (darker at the base, a tint varying by
     seed), because the map tints copies per instance and needs a
     neutral base it can multiply.
   - An export with no bones and no skin, for things that never move: most
     of the map's models are static, and a skin costs the map draw time.
6. **Detail levels and a far card.** The map draws each model at three
   detail levels plus a far card (`impostors.ts`, baked in the browser
   today).
   - Detail chosen at export is already Nielo's way (`sides`,
     `rings_per_bone`): wanted are three named levels from one document
     with triangle budgets the check enforces (the map's are about 6k, 2k
     and 0.6k for a tree), and fewer cards and twigs at the far levels.
   - A far card baked by the renderer: front and side pictures with albedo,
     normal and alpha, sized to a pixel budget.
   - *Done when:* the map can drop a Nielo model in place of `trees.ts`'s
     output and its levels and card hand over without a pop.

## Finishing and the web target

7. **A web target profile.** The map's importer reads, per model:
   glTF 2.0 with meshopt compression, KTX2 (UASTC/ETC1S) or WebP textures,
   content-hash file names, and an entry in `src/data/models.json` (id,
   kind, height in metres, levels, files, clips). Today Blender,
   glTF-Transform and KTX tools do this on the owner's Mac only, so a model
   can't be finished on the Windows PC.
   - Wanted: the profile as data (P4), its manifest written as the map's
     `models.json` entry or a file a small map script turns into one, and
     a check that the result is within the map's budgets (triangles per
     level, texture size, file size).
   - Nielo's roadmap leaves mesh finishing to existing tools. The ask is
     only that Nielo's own output arrives already in this shape, so no
     Blender step is needed for Nielo models.

## Skin and motion

8. **Weights for a new piece on an existing rig.** Given a rigged glTF (the
   map's Mixamo-named 22-bone skeleton from `scripts/models/autorig.py`) and
   a new mesh (a helmet, a Philistine headdress, a potter's apron, a
   porter's load, a cloak), weight the new mesh to that skeleton so it
   moves with the body, and write the two as one model.
   - *The map today:* `kit.ts` hangs rigid code-built pieces on one bone
     each. Anything that bends (an apron over the legs, a hood over the
     neck) can't be done that way. The 15 people kinds and 9 characters
     are planned as recombinations of existing people plus such pieces.
   - Also: re-weight a loose robe so it does not tangle with the legs. The
     Philistine soldier is left without motion for that reason.
9. **Human cycles: retarget and layer.**
   - Retarget a clip from one skeleton to another of different proportions
     (Mixamo's X Bot to the map's people), keeping feet on the ground.
   - Layer a simulated drag (Nielo's hose and rigid-arm motion) on top of a
     keyframed cycle: a sickle that trails the swing, a cloak, a shepherd's
     crook, a carried jar that sways.
   - *The map today:* 21 Mixamo clips downloaded once, retargeted in
     Blender; the field crews have no work clips (bending, swinging).

## The baker (O7)

10. **Per-model maps (O7 a).** Occlusion, cavity, curvature, thickness,
    ground contact and normal transfer from the full-detail level to the
    reduced ones, written where the map's importer reads them. This
    replaces a headless Blender with Cycles step of about a minute a model,
    131 models, on the Mac only.
11. **Per-vertex occlusion for geometry with no UVs.** The map builds
    houses, walls and monuments in code at run time (`vertexAO.ts`,
    `prismOcclusionSteps` for walls). A library form of the same bake that
    the map could call from a worker, or a WGSL kernel it could run, would
    let every code-built thing share one tested method.
    - Scene lighting for whole towns (O7 b) is the harder one, and the map
      now has a sky-visibility pass of its own (`webgpu/gi.ts`), so it is
      not asked for here.

## Textures

12. **The map's sets in the map's layout.** `masonryTextures.ts` draws eight
    tiling sets (albedo, normal, roughness, occlusion, height) in a worker
    at load, 2 m a tile at 512 px, laid on by world position with no UVs;
    `groundDetail.ts` adds four. Nielo's M1 masonry atlas was built against
    this.
    - Wanted: those twelve as recipes, packed in the map's atlas layout,
      with a check of feature size at the map's real viewing distances,
      plus bark, linen, wool, reed matting and palm-frond sets for the
      models above.
    - *Done when:* the map loads the files instead of drawing them, looks
      the same or better, and loads faster than 0.5 to 0.7 s.

## Sound

13. **Ambience and simple effects.** The map has 34 recorded effects and
    loops in `public/sfx/mapa` (42 sounds across the site), crossfaded at play time because generated
    takes don't loop cleanly. Wanted from recipes: loops that loop (wind,
    rain, sea, fire, a crowd's murmur, sheep), simple effects (footsteps on
    stone and sand, a door, a hammer), checked for loudness at −22 LUFS and
    with no click at the seam. Voices stay recorded.

## Later

14. **Crowd animation textures.** Bake a clip into a texture of vertex
    positions per frame, so the map's GPU crowds can animate thousands of
    people in one draw. The map's plan names "animation by vertex textures"
    as its next step for performance.
15. **Organic bodies and cloth.** Smooth-blended volumes for animals and
    bodies; cloth draped over a body. Use-cases puts this at [far], and
    the map does not wait on it: people are recombined and animals wait
    for a generator. Listed so the need is on record: 7 animals (pictures
    ready) and named characters with faces.
16. **A browser target for the real-time light.** The light design (C98 to
    C100) is WGSL on wgpu. The map is WebGPU in the browser and finds
    shadows too dear (cascades cost 3.5 to 4.9 ms against a 3 ms budget,
    so they are off). If the light library could run as WGSL the map loads
    (or a TSL port), the map would be a second consumer of it. Its
    design's "Not now: wide landscapes" is the catch: the map is wide.

## How the map would call the tools

17. **From another repo, like a hosted service.** Nielo's
    reference-consumers notes that an agent reached for a hosted sound
    service because it had an API and an MCP server. For the map:
    - an install the map's scripts can find (a path in an env var, or
      `npx`/`cargo install`), so `scripts/` can run `nielo model build`
      on a document kept in this repo;
    - `--json` replies and stable error codes (already planned, P13);
    - outputs written to a folder the map names, with the manifest;
    - pictures sized for an agent to look at (already planned).

## What already fits

- Output is the same on every run; detail is chosen at export.
- The texture tool's tiling sets could feed the code-built trees' bark today.
- The renderer and viewer give an agent a way to look at a model before it
  reaches the map.
- `under` (a part riding another's bone) is how a crown rides a limb.
