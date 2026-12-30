# Post-processing

Moved verbatim from `plans/estudio.md` on 2026-12-22 (sections in their
original order; "below" and "above" in them may point to another file:
see the index "Moved sections" in `plans/estudio.md`).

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
  what the shot looks at (`cinema.lens()`: its depth along the camera's
  axis, not the way to the orbit's point), in focus over 60 % of that depth
  (at least 15 m), bokeh 2.2, fading out from 40 to 160 m of the shot's own
  scale;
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
### Wave 2 (2026-12-22)

- **Failed pipelines are asked for again** (`webgpu/asyncPipelines.ts`).
  Three keeps a pipeline whose async creation failed in its cache with
  nothing in it and never asks again, so what it draws stayed missing until
  a reload. Now it is asked for again after 0.5, 2 and 8 s, into the same
  cached pipeline; one that is truly wrong stops after the third. Checked by
  making the routes' pipeline fail once as the page loads: before, one
  request and no more; after, a second one that went through. It costs a
  map lookup per draw. It covers what is drawn through `asyncDraws` (the
  scene, the sky's cube map, the picked glow), not `compileAsync` or the
  full-screen effects.
- **"Color target has no corresponding fragment stage output" on the routes**
  (reported once in headless Chrome with `?memoria=baja`): not seen again
  in two runs of the phone proxy with that switch, each opening five
  journeys (one as soon as the map was there, one 20 s later). Cause not found, nothing changed for it.
- **The "stuck" compile behind `post.warm`'s storm freeze**: no stuck compile
  found. The storm opened on the desktop and on the phone proxy: the
  longest hold was 3.3 s and every warm ended. The stalls that do pass
  `WARM_HOLD_MS` on a busy PC (seen twice, opening Jerusalén) were a town's
  group with 107 and 97 of its 109 objects done and pipelines 0.1-0.3 s old
  in flight: a long list, not one that hangs. The 20 s freeze of 2026-12-11
  was not reproduced, so its cause is still unknown and the 3 s cap stays;
  `scene.debug().warmStalls` now says how long each stalled warm `took` (0:
  never ended), which tells the two apart if it comes back.
- **A story step can have a grade of its own**: the effect `{ "type":
  "grade" }` in `journeys.json`, with either a `mood` (warm, golden, night,
  storm, dust) or a `tint` per channel, `saturation` and `contrast`, and an
  `amount` (0-1). It is laid over the hour's and the weather's grade in the
  same LUT, so it adds no pass: the LUT is baked again (32³, on the CPU) at
  most every 80 ms while it eases in (3 s) and out (the last 2 s). It needs
  «Color» on. `check:mapa` checks the values. **No step uses it yet.** Seen
  working on two and taken off both: Gólgota (no shots there, so it only
  dulled the wide map) and «Escrito en la pared» (cold, the wall looked like
  a projector's screen; darkened, the letters went dull with it, since they
  are hardly brighter than the wall).
- **Motion vectors for walkers and waves: not done, not worth it.** A walker
  ~30 px tall in Jerusalén's streets, TRAA against no smoothing
  (`p-walker.png` in bench/results/post-shadows/): no trail behind him, only
  softer edges. The vectors would need one more target in the scene pass,
  written by every material. Not looked at: people filling the screen
  in Cine, and waves; look there first if a trail is ever reported.

### Sampling the intended pixels, December 29

The compiled shader on the default TRAA path took all eight motion blur
samples at the centre pixel. Shimmer also sampled the centre. The
installed three PassTextureNode clone drops the previous UV when
`.level(0)` clones the result of `.sample(uv)`. Passing UV and mip
together to `texture` keeps both. The blur spans at most 14 pixels,
two pixels between taps. A turn over 0.25 radians or a move over 35%
of the focus distance in one frame is treated as a cut and skips blur.

The two `wave39-effects.mp4` and `wave40-effects.mp4` recordings use the
same approach to Jerusalén, clear midday heat at 37 °C, a low orbit in
Cine, then the temple shot. Both report active shimmer and blur, no page
errors and no warm timeouts. The corresponding `0.wgsl` files show the
old samples sharing one UV and the new ones displaced by the heat and
camera motion. The final edit moves the one velocity lookup outside
the loop. The actual camera path depends on when the page draws.

A separate trial skipping compositing work on invisible labels, rays
and glow (`post40.json`) gave no consistent change in GPU time in a
stationary storm. No such change was kept.

The final `wave41-effects.mp4` run reported both effects active, with
no errors or warm timeouts. In its compiled `0.wgsl`, line 152 reads
velocity, the loop starts at 157 and line 159 samples eight different
colour coordinates during motion. Keep this check when upgrading three.

## Optical focus audit, December 29

The raised temple court exposed a mismatch between camera aim and
optical depth. At Jesús step 4, second 6, the orbit target on the land
was 61.643 m from the camera. The seated child's sampled depth along
the camera axis was 5.952 m. Changing only the post focus input in the
test browser restored the scroll, face and garment detail. Repeated
with shadows on. The film pass was active with zero motion blur or
shimmer, at full scale. This is separate from the earlier UV fix.
Fixed the same day (next section). See the [reproduction and
proposal](visual-quality-proposal.md) and [evidence index](../claude-handoff.md).
Keep the terrain anchor for controls. Test an independent cinematic
subject depth before changing assets, AA or the global film settings.

## The lens follows the subject, December 29

Each cinematic pose carries `optic`, the point its lens is focused on: what
the shot looks at, taken before the view is moved aside for the card, tilted
or shaken. It blends when shots blend and jumps at a cut. The orbit's point
stays on the land for streaming, towns and the controls. `lensFor`
(cinema.ts) turns it into a depth along the camera's final axis; the post
frame takes `lens` instead of `focus`. A subject behind the eye and a look
up at the sky give no blur, not a wrong one.

- Temple, step index 3, 6 s: the lens sits at 5.93 m; it was 61.6 m. Portrait
  5.90 m. The parents' approach 7.42 and 8.35 m (10.4 and 13 s).
- **Landscapes.** The blur fades out between 40 and 160 m (metres of the
  shot's own scale), where a real lens has everything sharp. At 0 the passes
  don't run. The ark afloat at 137-153 m gets its edges, rain and waves back.
- The boat of «Calma una tormenta» is sharp. «Huyen a Egipto», whose orbit
  point was already right, looks the same as before.
- A cut that turns the blur on: worst frame 23 ms, twice each way, on a page
  warmed as usual (`forceGates`). Taking the camera: the lens holds its depth
  while the film fades out over 0.6 s.
- «Cine» in free orbit focuses on the orbit's point as before. At 860 m it no
  longer blurs the edges of the city; at 100 m it blurs half as much. The
  40-160 m fade (`LANDSCAPE` in cinema.ts) is the look the owner chose
  (2026-12-29): wide shots stay sharp.
- **Cost**, paired with the build before (the lens, the floor and the seats
  together), GTX 1080 Ti, 2560x1440@1.5, GPU ms, median of three pairs:
  Jerusalén 1 km 12.48, -0.42; storm 12.83, -0.14; a filmed step of Babilonia
  5.47, -0.09. No change to speak of: six of the nine pairs had other programs
  busy, and the clean ones agree. The temple's close-up standing at 6 s, at
  3840x2160: 11.00 and 10.76 before, 8.79 and 8.54 after. Which of the three
  changes saves it was not isolated.
  `bench/results/2026-12-29T2347-7452f25c+dirty.md`.
- Hitches (`--hitch story,cine`, builds alternated, three quiet rounds): no
  frame over 100 ms in either; over 50 ms, story 4, 2, 1 against 2, 1, 1 before,
  cine 3, 3, 2 against 6, 2, 2. No pipeline made in a frame.
- Played through: `bench/results/visual-fix-2026-12-29-clip/jesus-3.mp4`.
- Tests: `scripts/test-map/cinema.test.mjs`.
