---
name: map-code-assets
description: Make things for the Bible map in code rather than with Meshy - walls fitted to a town's outline, great buildings at researched sizes, ruins, fields, stalls, wells, particles, textures. Use for anything that must follow the research exactly or appears in great numbers.
---

# Assets made in code

The owner prefers generated assets to downloaded packs. Use code for what
must fit the research (sizes, outlines, layouts) or that varies endlessly;
use Meshy (map-models skill) for characterful things seen up close (people,
animals, houses, landmarks).

## Where things live

- `buildings.ts`: the `Builder` (boxes, gables, hips, cylinders, rings in
  metres, vertex colours) and the registry `PROCEDURAL` of small models
  (wells, threshing floors, folds, stalls, presses, carts, ruins...). Each is
  built at three levels of detail; `models.ts` draws them like the imported
  models, cards from afar included.
- Houses: the Meshy houses are varied per place in `townBuild.ts`
  (`houseShape`: proportions, `houseExtras`: household things on the flat
  spots of `src/data/house-spots.json`, made by
  `scripts/models/house-roofs.mjs`; run it again after changing a house
  model). New household things go in buildings.ts and `EXTRAS`.
- `monuments.ts`: the great buildings from `towns.json` sizes (courts, halls
  of pillars, palaces, fortresses, the temple mount, stoas), merged into one
  mesh in `towns.ts`.
- `masonry.ts`: the surface of everything built in code. PBR sets (albedo,
  normal, roughness, occlusion) of fieldstone, ashlar, plaster, mud brick,
  fired brick, packed earth, basalt and wood are drawn in code
  (`masonryTextures.ts`, in a worker at load) and laid on each face by
  position. The colour a piece is built with (as written, sRGB) picks the
  material: very dark = an opening, dark brown = wood, light = plaster, warm
  and saturated = brick (red = fired, tan = mud), dark grey = basalt, grey
  or grey-brown = fieldstone (ashlar in a `dressed` material, the great
  buildings), tops = earth. Keep using colours that way, so built things
  match the textured models. What is no wall (clay, cloth, fruit, nets)
  would get courses of brick: build it with `b.plain = true` (set it back
  after), or with `b.turned`, `b.jar` and `b.basket`, which do. What is
  picked at random per copy (a shut window) must reach the pixels as a
  `flat` varying, or its last digits differ and the pattern flickers.
  Whatever is worked out from steps between pixels (`dFdx`, `fwidth`: a
  slope, a face) needs a position measured from the camera, or near the
  viewer it is noise: white specks.
  Night lamps are in `webgpu/lamps.ts` (glow in the material, no light).
  The shader is `masonryNodeMaterial` in
  `webgpu/materials.ts` (the map draws only with WebGPU).
- `vfx.ts` (particles), `grass.ts`, `life.ts` (ground painting, clouds),
  `sky.ts`: their pictures and textures are made in code too.

## Rules

- Build in metres, feet on the ground, the front toward +z.
- Name every new model in `PROCEDURAL` and give it its `meters`.
- Cite the Bible or the publication a shape comes from in a comment
  (Perspicacia, the TNM appendix, `plans/research/`).
- Check the triangle budget with the profiler (`?depurar`).
