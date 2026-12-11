---
name: map-models
description: Make 3D models for the Bible map with Meshy (people, characters, animals, houses, great buildings, landmarks), cut them to three levels of detail in Blender and import them into the app. Use when the map needs a new model or a better one.
---

# Models for the Bible map

The owner has a Meshy plan and allows spending credits on the map. Tell the
owner when credits run short or a plan upgrade is needed, and report what was
spent. Check the balance with `get_balance` first.

## What a model must look like

- Follow how recent JW publications illustrate the thing, described in your
  own words (never their images). No idols, no figures of gods (no sphinx,
  no winged bulls); temples of other gods only as buildings without statues.
- Jesus as JW illustrations show him: short dark wavy hair, a short neat
  beard, olive Middle Eastern features, a plain light tunic and an
  earth-toned mantle, no halo.
- Realistic and textured, like the models already in `public/models/`, so
  everything on the map looks of one piece. "Low poly" means light for the
  browser (levels of detail, compressed textures), never a low-poly style.
- Names: people.json ids for characters (`abrahan`, `moises`, `juan-bautista`),
  English kebab-case for kinds (`israelite-elder`, `roman-woman`), `house-<style>-mN`
  for houses.

## Steps

1. **Prompt.** One sentence on what it is and when (period, age, clothes,
   colours, what it holds), then the fixed ending:
   - people: "Standing upright, calm, arms relaxed at the sides slightly away
     from the body, feet slightly apart, full body visible from head to feet,
     three-quarter front view, soft even studio lighting, plain white
     background, realistic proportions, no text, no other objects." (3:4)
   - animals: "Full body, three-quarter side view, standing naturally on all
     feet, …" (4:3)
   - buildings and landmarks: "Seen whole from a three-quarter elevated
     view, isolated, …, no people, no text, no ground plane." (4:3)
   Keep a batch file in `~/trivia-research-cache/scratchpad/pipeline/`
   (`<batch>.json`: id → kind, size, prompt, task ids) and save every task id
   as soon as it is created, so nothing is lost if the session breaks.
2. **Picture.** `text_to_image` with `nano-banana-2` (6 credits). Save the
   `list_tasks kind=images` answer to a file to read the signed links;
   download the pictures, make a contact sheet (ffmpeg) and look at it before
   spending on 3D. Redo any that are wrong.
3. **3D.** `image_to_3d` from the signed picture link (an unsigned link fails):
   - people, animals, houses: `ai_model: meshy-t2`, `target_polycount` 8000
     (people), 6000 (animals, houses), `texture_model: meshy-n1` (15 credits);
   - great buildings and landmarks: default geometry and `texture_model:
     meshy-7` (30 credits); or, for landmarks seen from afar (those of other
     lands), `meshy-t2` at 15000 with `meshy-n1` (15 credits) and the free
     PBR step. A single picture gives the depth badly (the Parthenon came
     out nearly square): place them with `fit` to their real measures.
   Meshy runs 10 at a time: start the next ten as earlier ones finish.
4. **Bring in.** Save a `list_tasks` answer (models) to a file, then:
   ```sh
   python3 scripts/models/batch.py <batch.json> download --tasks <saved.json>
   python3 scripts/models/batch.py <batch.json> lods      # headless Blender
   python3 scripts/models/batch.py <batch.json> manifest
   python3 scripts/models/batch.py <batch.json> import    # public/models + models.json
   ```
   The import writes every level twice, both from the PNGs: pictures as
   WebP (`files` in models.json, what the Mac and the iPads load) and as
   KTX2 (`ktx2`, Basis ETC1S kept compressed on the GPU, for the phones'
   memory budget; scripts/models/ktx2.mjs) with KTX-Software's `ktx`: run it
   with `KTX=~/tools/ktx/bin/ktx` (the owner's copy, v4.4.2) or
   `--ktx <path>`; `--webp` writes the WebP set only. Then bake the new kinds' far cards in the
   bench's Chrome (a build served, e.g. on 3071):
   `KTX=~/tools/ktx/bin/ktx node scripts/bake-cards.mjs --url http://localhost:3071`
   (only kinds whose lightest level changed; until then the map bakes them
   in the browser). `node scripts/models-ktx2.mjs` makes the KTX2 set of
   models that have only WebP (from the WebP: a second lossy step).
   Sizes are real: `["height", 1.76]` for a man, the building's real height
   for landmarks. Look at the previews (`models/<id>/preview.jpg`) together.
   Before `import`, bake the maps (free, see "PBR maps and the bake" below):
   `python3 scripts/models/batch.py <batch.json> pbr` (or `-` for every
   model in `src/data/models.json`).
5. **Use it.** Characters are picked by the people a story step names
   (`charactersOf` in `story.ts`); kinds of people by land and role
   (`dressOf` in `cityProfiles.ts`); a researched building uses a model with
   `model` and `fit` in `towns.json` (stretched to its real size). A great
   building of a town not researched in full (the temple of Ártemis at
   Éfeso) goes in `src/data/sites.json` under the town's place id, in the
   same shape (lat, lon, w, d, h, bearing `yaw`, `model`, `fit`, `from`,
   `until`): the generated town takes it as a building and keeps its houses
   clear. Add the model to `BUILT` in towns.ts (footings on slopes) and its
   card to `landmarks.json` (`landmarks` and `"models"`).
6. Build, look at it on the map (map-test skill), commit `public/models/*`
   and `src/data/models.json` with the code.

## PBR maps and the bake

Meshy's `meshy-n1` and smart-topology models carry only a colour picture.
`scripts/models/blender-pbr.py` (step `bake`, same as `pbr`, of batch.py,
headless Blender, CPU, 30-60 s a model on a quiet machine, several minutes
under load) adds, from what the model already has, next to its levels in the
work folder:

- **The Substance-style bake**, from the full Meshy mesh (the download in
  `dl/<id>-pbr` or `dl/<id>`, or the rig for a person; picked when its UVs
  match lod0's colour, else lod0 itself). Meshy's levels keep the full
  mesh's UV layout, so maps baked once in UV space fit every level:
  - ambient occlusion (16 samples, reach 10% of the model's size; the
    maximum of both sides, because Meshy shells have faces turned inwards),
  - cavity (a short-reach AO: cracks, joints, folds),
  - thickness (AO from inside; light through thin cloth, leaves, ears; not
    for stone),
  - curvature (bevel normal against the true normal, and pointiness),
  - ground contact (the model on a plane: darker toward its foot).
  Composited into `lod0_bake.png`: R is the factor the colour is multiplied
  by (40% of the occlusion and 50% of the cavity for things, 25% / 30% for
  animated people, whose bake must not fight their moving limbs), G the
  brightening of worn convex edges (stone 12%, the rest 4%); the rest of the
  occlusion goes in the ORM's R so it only darkens the sky's light; convex
  edges are a little smoother, cavities rougher. The single maps stay as
  `bake_{ao,cavity,thickness,curvature,contact}.png` to look at.
- `python3 scripts/models/batch.py - bake` bakes every model whose bake is
  older than blender-pbr.py (several runs can share the list); `rebake`
  bakes all again and imports them; then `import` as usual. The importer
  multiplies the colour of every level by `lod0_bake.png` (skinning and
  animation untouched: levels are not exported again). Heroes with Meshy's
  own PBR keep their maps and get our occlusion as a separate texture.

The PBR maps themselves:

- `lod<i>_normal.png`: lod1 gets the full mesh's (lod0's) shape baked onto
  it (tangent space, a short ray so other cloth layers aren't hit; where the
  bake strays more than ~55° it falls back to flat); every level gets fine
  relief from the albedo's high-passed luminance, gently, and none near UV
  island edges;
- `lod<i>_orm.png`: occlusion baked from lod0 (Cycles AO, 1 outside the
  islands), roughness from the albedo (saturated dark cloth and bright
  plaster rougher), metal 0 (`"metal": true` in the batch for a polished
  metal thing).

Sizes: lod0 1024, lod1 512, lod2 none (`PBR_SIZES`). `import` puts them in
each level as WebP (normals at their size, the ORM at half: occlusion and
roughness change slowly) and compresses only the colour itself. Levels are
not exported again, so a walking person keeps its bones.

Great buildings and landmarks use Meshy's own PBR (`meshy-7` texture with
`enable_pbr`: normal and metal-roughness pictures); the importer keeps a
model's own normal map and adds ours only where there is none. To give an
old model Meshy's PBR (`texture_model`, 10 credits): a task that is not
`texturable` must be uploaded (`create_upload`, the raw
`dl/<id>/model/meshy.glb`) and retextured from its `model_upload_id` with
the original picture (`source_image_url` of the task) as reference. Cut it
as `<id>-pbr` with `"replaces": "<id>"` in the batch (blender-lods.py turns
it to face like the old one and brings its colour to the old tone), check
the pair in the workbench, then move `models/<id>` to `models-orig/<id>`,
`models/<id>-pbr` to `models/<id>`, and import (see plans/estudio.md).

## Animation

Crowds can't each be a skinned mesh with a skeleton. A person's clips are
baked in Blender into a small texture of bone matrices (a row per frame, 3
texels per bone, half floats: ~60 KB for walk + idle), its levels keep 4
bones and weights per vertex, and the instancing shader moves the vertices
(`animation.ts`). One texture drives all three levels; the cards stay still.
The walk advances with the distance a copy covers (no sliding feet), the idle
with the clock; standing and walking blend. A model without `anim` in
`models.json` is drawn as before. The workbench (`/estudio/mapa/modelos`)
plays the baked clips. About 6 credits a person:

1. `check_rigging` (1) on the model's Meshy task (`m3d_task` in the batch
   files of `~/trivia-research-cache/scratchpad/pipeline/`, or `list_tasks`),
   then `rig_model` (5) with `animation_type: biped` and the height. The rig
   comes with a walking clip (`download_model` with `animation: walking`).
   A model with arms touching the body is refused (`limbs_not_separated`).
2. The idle is made in the bake, free: breathing, a little sway and a turn of
   the head in the model's own pose. Meshy's idles (0, 11, 12, 243...) lift
   the forearms or twist the body on these models; one can still be used
   with `"meshyIdle": true` in the batch and `idle.glb` (`animate_model`, 3).
3. Keep it in `pipeline/animation.json`: id → `rig_task` and `urls` (`rig`:
   the rigging task's `preview_glb_url`, `walk`). Save each task id as soon
   as it is made, and never retry with a new request id.
4. Then:
   ```sh
   python3 scripts/models/batch.py <animation.json> anim-download <id>
   python3 scripts/models/batch.py <animation.json> anim-bake <id>   # Blender
   python3 scripts/models/batch.py <animation.json> import <id>
   ```
   The bake keeps the levels' triangles and the height the model already
   has in `models.json`, prints each clip's loop error (should be ~0) and
   pace, and replaces `models/<id>/` (copy the static one aside first:
   running plain `lods` on it again would drop the skin). Look at it walking
   and standing in the workbench.

Loose pieces held in a hand stay rigid (`PROP` in the bake's output): a
long thin one whose top weight is a hand (a staff, a spear: Meshy spreads
its weight over the hand, a foot and the head), and a broad one weighted
0.6 or more to one hand and its forearm (a shield, a jar), are bound to that
forearm alone. Batch options for the bake (`animation.json`):

- `"freeze": [bones]`: held in the model's own pose in every clip. The water
  carrier's raised right arm (`RightArm`, `RightForeArm`, `RightHand`), so
  the jar on her shoulder rides with it instead of stretching.
- `"armsDown": degrees`: a model made in an A-pose so Meshy would rig it
  (the elder) lowers its arms in the made idle.
- `"propUpright": true`: its staff, upright in the A-pose with the arm out,
  is turned about the wrist so it is upright when the arm hangs.

A walk from the library (`animate_model`, e.g. action 30 "Casual Walk")
moves forward; the bake takes the hips' drift out so it walks in place. Use
it when the rig's own walk can't be downloaded; check the loop error.

**Falls (one clip played once).** Fall clips from the library, one action
per `animate_model` call (3 credits): 183 "Shot and Fall Backward", 184
"Shot and Fall Forward" (also 180, 185, 186, 188, 366). Save them as
`fall-back.glb`, `fall-front.glb`... next to the walk: every `fall*.glb` is
baked with its last frame (`"once": true` in anim.json). On the map a copy
plays one with `clip: { name: "fall-back", start }` on its `ModelInstance`:
from `start` seconds on the story's clock (`clipClock`, set by story.ts to
the step's time) it plays once and holds the last frame; before, it walks
or stands. It is a pure function of the clock, so seeking backward stands
it up again (WebGL `animPlay` attribute, WebGPU `play` buffer). A copy with
a clip is never drawn as a card (a card would stand it up). Soldiers with
falls: soldier-israel, -canaan, -egypt, -rome. Try it with `?depurar`:
`mapa.scene.debug().showModels([...])` and `mapa.clipClock.value = t`.
