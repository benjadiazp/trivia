# Mapa bíblico visual quality proposal

**Review on 2026-12-29 · Local refactored build based on 7452f25c · Proposed work**

**Done since (December 29, local):** row 1 (the [lens follows the subject](post-processing.md#the-lens-follows-the-subject-december-29)),
row 2 for the temple ([seats](stories.md#the-teachers-have-seats-december-29)) and the
contact part of row 3 ([the floor hid the cards](rendering-light.md#contact-in-the-temple-december-29)).
The rest is still proposed. The text below is as reviewed.

See the [Claude handoff and visual ratings](../claude-handoff.md),
[project-wide proposals](../project-improvements-proposal.md),
[map architecture](../estudio.md#map-code-organization),
[performance measurements](performance.md#map-refactor-december-29)
and [open work](open-map-work.md). The source tree contains unpublished work.
Preserve it. Read AGENTS.md and the relevant topic logs before implementation.
No paid services, recordings, publishing or terrain regeneration are needed
to start. All experiments below used the local production app. The visual
experiments changed only a disposable browser session.

## Assessment

The map reads well at regional scale. Relief, coastlines, clouds, time
of day, routes and labels communicate where the viewer is. The maritime
sequences have some convincing highlights, ship reflections and waves.
The current quality is uneven for a cinematic reconstruction. At city
scale the regular roads, repeated roofs and abrupt transition from wall
to hillside make a settlement look like a miniature. At eye level a few
plain surfaces dominate the frame. In stories viewers notice faces,
hands, unsupported bodies and the way subjects meet the floor first.

There is evidence of wasted detail. In one reproducible shot the final
image blurs information already present in the models. Turning on all
shadows helped some views much more than others. Keep the useful
geography and the readable Spanish controls. Start with a small set of
shots that expose these problems before expanding the asset library.

## First fix to prototype · separate optical focus from orbit controls

**Confirmed at Jesús, step 4, “En el templo a los 12 años”, 6 s.**
At 1600 × 900, the camera-to-orbit-target distance was **61.643 m**.
The view-space depth of a point 0.8 m above the seated child's model origin
was **5.952 m**. The orbit point was about 60.3 m below that subject point.
The story uses a raised court. At this instant the film effect was active,
motion blur and heat shimmer were zero, and render scale was 1.

- `cinema.ts` in `clearance` sets the orbit point's elevation to the ground.
  The shot aims the camera at `pose.look`, then copies `pose.focus` to
  the controls' target. `scene.ts` passes that target as post-process focus.
- `webgpu/post.ts` uses Euclidean distance to the target. The installed
  `DepthOfFieldNode` compares that number with depth along the camera axis.
  At the measured distance the blur ramp spans about 37 m. The subject
  is roughly 56 m away from the intended plane, beyond the full ramp.
- In the same tab, supplied only a different post-process focus point,
  on the camera axis at the measured subject depth. The scroll, faces,
  hair, hands and garment edges became much clearer. Camera and target
  coordinates matched. Repeated with the normal shadow option. Also
  compared film effects off, then film and AA off. Small pose differences
  can remain because ambient animations continue. No extra texture or
  model was loaded to produce the improvement.

**Implementation proposal.** Preserve the ground anchor for orbit, streaming
and collision. Give each cinematic pose an independent optical subject or
depth. Prefer an authored subject anchor, e.g. the speaking person's eyes,
or center of a conversation. Determine the anchor before shifting the
composition to make room for the story card. Compute positive axial
depth using the rendered camera's forward direction dotted with
`subject − cameraPosition`. Blend focus with deliberate shot blends,
reset at cuts and reject points behind the camera. For landscapes, multiple
subjects at different depths or missing anchors, compare a much gentler
blur with bypassing the depth-of-field pass. Keep the other film controls
independent. Avoid hardcoding the temple coordinates or a universal 0.8 m.

**Acceptance.** Add a test with a six-metre subject on a raised floor and
an orbit point sixty metres below. Move the card between the left edge
and bottom edge. Face detail should survive both. Check the shot before,
during and after the parents' approach, a boat, a high landscape shot,
the Flood landing, manual takeover and returning to orbit. Check whether
other distance consumers such as shadow splits also need a better
reference before changing their inputs.

## Lighting experiment

Matched, settled camera coordinates at 15:00 in clear weather in Jerusalén,
30 E.C. A fresh muted profile used the existing shadow options 0 and 1.
The normal shadow option also enables the near AO path and changes how
contact shadows are provided. These results describe the combined setting.
The values are median whole-pass GPU readings from seven profiler windows
per static view, at 1600 × 900 and fixed sharpness 1. They cannot predict
the incremental cost at 4K or on mobile hardware.

| View | Default | Normal shadows | What changed |
| --- | ---: | ---: | --- |
| City, 860 m from target | 3.83 ms | 4.43 ms | Easier to read the outside wall and steps. The repetitive roof field and abrupt terrace remain. |
| Court, 68 m from target | 2.55 ms | 3.62 ms | Columns cast a rhythm of diagonal shadows. A thin line and weak roof shade warrant checking the shadow casters. |

The bench pose named `calle` actually landed over the temple court.
Keep this as a court test and add a separate inhabited street with
fixed coordinates. Inspect the bright blue angular patch to the right of
the mount in the city pair. Isolate water, ground and overlays to identify
the source before changing it.

The default has baked occlusion and soft cards under eligible objects.
It lacks directional shadow maps and the associated screen-space AO.
The terrain lighting uses sky visibility at 25 m and near irradiance
probes at 100 m (`webgpu/gi.ts`). These describe hills and valleys.
A doorway, hem or seated figure needs a much smaller-scale contact cue.

## Technical backlog, in recommended order

| Rank | Area and observed issue | First experiment and how to judge it |
| --- | --- | --- |
| 1 | Camera and focus | Prototype the separate optical depth above. Compare paused frames and moving cuts with film on and off. A crisp label above a blurred speaker is a failure. |
| 2 | Seated bodies and clothing | The blue-robed teacher looks suspended. The closest white robe stretches into angular sheets and hides or clips legs. In the viewer compare `sit` and idle on each temple actor at the same scale, with and without the extra garment and pose correction. Inspect skin weights, pelvis height, winding and floors. Match the pose to an actual support or use a floor-sitting pose. Require a clean silhouette from front and side and inspect transitions. |
| 3 | Lighting and contact | Inspect actor and roof caster coverage, receiver flags, bias, floor elevation, contact-card eligibility and the 4,000-card cap. Test a reserved allocation for story actors, static occlusion under porticoes and one tightly bounded sun shadow near the camera. Try simplified static casters, update on changes, and keep moving actors separate. Check feet, roof shade and softness at noon, late afternoon and overcast. Measure each option individually. |
| 4 | Animation and acting | `webgpu/modelPose.ts` already solves nearby feet and gaze. Add stance-phase foot locking, turn anticipation, acceleration and stop transitions where measured slip occurs. Match hands to scrolls and staffs. Stage eye contact, a question, listening and a delayed reaction using existing clips and additive poses. Record a fixed camera, track planted feet relative to the floor and check the timing at normal speed and slow motion. |
| 5 | Temple, walls and streets | The checker-like court and repeating columns lack scale cues. Prototype a single bay with a base, capital, roof thickness, beveled edges, believable support and a transition into paving. Check gates, terrain skirts, thresholds and stairs. Bake distant details. Preserve researched footprints and clearly distinguish conjectural detail. |
| 6 | Materials and textures | The map already has albedo, normals, packed material channels and baked AO. Inspect each channel under a neutral sky, grazing sun and rain. Match stone course size and texel density across buildings, tiled ground and props. Break up repeated paving with region-scale variation, local wear at entrances, seams and roughness variation tied to the material. Check UV stretching and mips before increasing resolution. |
| 7 | Urban layout and rural land | Repeated rows, large blank plazas and sharp edges reveal procedural placement. Keep known streets, walls and sacred areas fixed. In generated blocks vary courtyard groupings, roof heights, setbacks and occupations by district. Add life where people gather. Follow slopes, paths and water when clustering vegetation and softening transitions. Preserve the intentional organization of Israel's camp. Run housing, gate and walkability checks. |
| 8 | Story composition and scale | The ark often reads as an uninterrupted rectangle. Keep its dimensions. Make scale legible through the existing door, timber joints, waterline, figures where appropriate and visible motion relative to waves. Give the eye a foreground, subject and background. Avoid long holds across featureless paving. Limit competing purple tags in close shots and keep names accessible on demand. Check TV and portrait crops. |
| 9 | Water, weather and fire | Compare the storm crossing, calm ship and Malta fire. Attach foam and spray to hull speed and wave contact, break up regular wake streaks, darken wet ground locally, and give flames a limited warm response on nearby faces and soil. Check wind direction across sails, smoke, plants and precipitation. Profile the mirror and screen coverage of transparency. |
| 10 | Temporal stability and loading | The camera-only velocity reconstruction leaves animated people and waves dependent on temporal clamping. Compare stills, movement and stopped frames. Test rejecting history on cuts or locally on moving silhouettes before adding global motion buffers. Prewarm the first visible cast and cover a pending location with a meaningful establishing shot. Avoid a blank hillside followed by a sudden complete city. |
| 11 | Rendering cost by visible benefit | Measure the same view with one system changed at a time. Inspect GPU passes, resolution, render-target formats, duplicated shadow and reflection draws, invisible copies and resident textures. Test simpler far reflection geometry, cached terrain lighting, lower-bandwidth history where it preserves detail and per-shot effect gating. Keep full-size UI and compare equivalent model placement. |

## How to run the next review

Use the current production export on a separate port and the project
benchmark lock. Keep the app muted and the owner's storage untouched.
Record the build, device, GPU clock and load, memory tier, time of day,
weather, exact camera, shot time, resolution and effective render scale.
Use a fresh profile for each setting that needs a reload.

1. **Repeatable views.** Include the city, court and temple tests above,
   an actual street at eye level, a hillside village, Guilgal, Babilonia,
   a voyage in calm and storm, and Flood step 6. Review the opening and
   the settled state separately. Keep a moving sequence for every still.
2. **Reproduce the focus comparison.** At the local map with
   `?depurar&nitidez=1&sombras=0`, wait for the first picture and the
   court, choose `jesus`, step index 3, and seek to second 6 using the
   debug hooks. Read `jesus-nino` in `mapa.scene.debug().storyModels`.
   Compare the original focus against the projected depth of the model
   origin plus 0.8 m vertically. Change only the post input in the
   diagnostic session. Repeat with `sombras=1`. For the two open map
   poses use `B.go(30, "jerusalen", 0.1)` then `B.pose(0.07, 0.05)`
   and `B.pose(0.004, 0.0008)` in the existing benchmark harness.
3. **Budgets.** The [refactor run](performance.md#map-refactor-december-29)
   measured 12.48 ms GPU clear and 13.04 ms storm at full 3840 × 2160.
   The 12.5 ms target has almost no headroom in the clear run. Use
   paired runs on a quiet PC before making a new default. Report GPU
   and frame p95 separately, plus JS heap and GPU memory. Include
   low-memory mode and a physical low-end PC and Apple device when
   available. Do not treat one static sample as an optimization claim.
4. **Local evidence.** `bench/results/visual-comparison.html` is a portable
   slider gallery with eight embedded PNGs. `visual-audit.mjs` and
   `visual-focus.mjs` produced the captures and JSON in that directory.
   These are local ignored artifacts. Copy the gallery separately if
   moving to another computer. The recorded clips include
   `refactor-nav.mp4`, `refactor-controls.mp4`, `wave36-return.mp4`,
   `wave23-family.mp4`, `wave18-camp.mp4`, `wave18-voyage.mp4`,
   `wave20-streets.mp4`, `wave38-weather.mp4` and `wave41-effects.mp4`.
   Older films are useful for staging and continuity. Verify defects
   again on the current build.

The first milestone is a convincing temple conversation and adjoining
court. Keep the same assets for the first experiments so improvements
can be attributed to focus, animation, lighting and material treatment.
Only extend a treatment to the rest of the map after it passes those checks.
