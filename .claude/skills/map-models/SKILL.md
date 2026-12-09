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
     meshy-7` (30 credits).
   Meshy runs 10 at a time: start the next ten as earlier ones finish.
4. **Bring in.** Save a `list_tasks` answer (models) to a file, then:
   ```sh
   python3 scripts/models/batch.py <batch.json> download --tasks <saved.json>
   python3 scripts/models/batch.py <batch.json> lods      # headless Blender
   python3 scripts/models/batch.py <batch.json> manifest
   python3 scripts/models/batch.py <batch.json> import    # public/models + models.json
   ```
   Sizes are real: `["height", 1.76]` for a man, the building's real height
   for landmarks. Look at the previews (`models/<id>/preview.jpg`) together.
5. **Use it.** Characters are picked by the people a story step names
   (`charactersOf` in `story.ts`); kinds of people by land and role
   (`dressOf` in `cityProfiles.ts`); a researched building uses a model with
   `model` and `fit` in `towns.json` (stretched to its real size).
6. Build, look at it on the map (map-test skill), commit `public/models/*`
   and `src/data/models.json` with the code.

## Animation

Meshy rigs a person (`check_rigging`, then `rig_model`, 5 credits) and
animates it (`animate_model`, 3 credits an action: walking 30, idle 0).
Crowds can't each be a skinned mesh: the walk is baked into a vertex
animation texture in Blender and played by the instancing shader.
