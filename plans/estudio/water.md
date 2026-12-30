# Water

Moved verbatim from `plans/estudio.md` on 2026-12-22 (sections in their
original order; "below" and "above" in them may point to another file:
see the index "Moved sections" in `plans/estudio.md`).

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

### Water round of 2026-12-23

- **Wakes on the waves.** The ribbons were drawn before the water (same
  render order, both transparent), so they only showed through it, bent and
  tinted cyan. Now `wakes.ts` draws them from straight above into a 1024²
  one-byte picture round the view (`wakeUniforms`), and the water's shader
  reads it: a fine lace of bubbles over paler, smoothed water. It lies on the
  waves by construction, with no plank edges. Seen behind a Galilee fishing
  boat at 2.1 m/s from 45 m up and from 18 m up behind the stern (the orbit
  camera's floor there). Cost: within the noise (0.92 / 0.93 ms with /
  without it for the water and what is drawn after it, GTX 1080 Ti,
  1470×745), nothing while no boat
  is under way.
- **Lightning on the water.** The sky's cube is not redrawn for a flash, so
  the water stayed dark under it. The water's shader now adds the lit cloud
  deck to its reflection (not where the land is mirrored), a little light
  back from the foam and the depths, and a broken streak of glitter under the
  bolt (`weatherUniforms.wStrike`, set by the strike, also for those too far
  for a bolt). It follows `wFlash`, so it lasts as long as the flash. Seen on
  the Mar de Galilea by day and on the open sea at night. In a branch: no
  cost without a flash.
- **Spray in storms** (`webgpu/spray.ts`, made by `webgpu/water.ts`). Tufts
  worked out in the vertex stage like the rain: each travels at the waves'
  own speed, so one that starts on a crest stays on it, shows only where the
  waves' textures say it breaks (or, on a lake's short squall waves, stands
  steep), and is blown on ahead of it. Within 110-440 m of the view, none
  from over 260 m up or under a stormy-water level of 0.08. Seen in
  «Tormenta» on the Mar de Galilea and the open sea, and in 'Calma una
  tormenta' (there at 9 s; gone at 14 s, after the calm). Cost while it
  shows: +0.07-0.13 ms of GPU (0.68 / 0.60 ms on the lake, 1.3 / 1.2 ms on
  the sea, for the water and what is drawn after it; GTX 1080 Ti at 1470×745); hidden otherwise. A tighter threshold
  than the first try: spray over every high crest lay on the sea as a haze
  and cost 1.7 ms.
**The Mar de Galilea's bed (2026-12-23).** The elevation data has the
lake's surface, so the ground lay ~1 m under it and storm troughs were
cut flat there (smooth green patches between the crests). The ground's meshes
now go down to a made-up bed (`galileaDepth` in `lakes.ts`: ~1 m at 200 m from
the shore, 19 m at 1 km, 43 m at most; `bedDrop` in `terrain.ts`), and the
water's depth picture reads the same bed. Only the mesh and the water know of
it: `groundY`, which boats, names and stories stand on, the paint and the
shoreline are as before. 300–400 m off Capernaúm the depth went from 1 m
everywhere to 3–18 m. GPU time of the whole pass in the
storm view, three runs each by turns: 4.1, 4.1, 2.9 ms before, 3.5, 3.7 ms
after: no cost to see. The Mar Muerto has none yet: in a storm its water lies flat.

### Water round 2 of 2026-12-23

- **Waves and wind.** The waves did run against the wind, on every water:
  the spectrum's time had its sign reversed, on the GPU (`waterWaves.ts`)
  and in the CPU's copy that boats ride (`heaves`). Measured as the power of
  the wave pattern moving with the wind over that moving into it. Three
  more disagreed: the fair breeze of the weather (always π/5) was not the
  usual wind the sea was given (`breezeToward` in `water.ts` serves both
  now); a ship's sails filled forward whatever the wind (now by the wind in
  the ship's own axes, aback when it is ahead); and in the calmed storm the
  spray burst on the lee side.
- **Wakes** (`wakes.ts`, `webgpu/wakes.ts`). Foam alone, with nothing raised
  under it, is what read as flat patches. The picture now holds the height
  of Kelvin's waves too (worked out at each point for the boat's speed), and
  the water leans by their slope; the foam is a web of bubbles, thinner as it
  ages. One strip a boat, one picture of 1024² in two half floats (4 MB).
  In a storm the lake's own waves hide most of the wake: that is so at sea.
- **The dark hood round a boat** near the camera was its own underside in
  the mirror: the hull below the water stood in the reflection. Ships' models
  are now flattened at the water in the mirror's pass (`webgpu/models.ts`).
- **The fishing boat's sail** can be set: the shader unrolls the modelled
  roll into a sheet, with the yard hoisted and braced half to the wind, no
  added draw or triangle. Set while it goes with a wind of 2-11 m/s that is
  not ahead; furled at rest and into the wind (rowed). In «Calma una
  tormenta» set at first ("navegaban", Lucas 8:23), taken in as the squall
  strikes, rowed in the calm. The JW library gives the boat a sail and oars
  but not when it was taken in: that part is ours.
- **The seabed's copy** was made once for every water in the view's box, up
  to three times a frame: three copies per material. Once a render now
  (`drawnSoFar`). And a water that no line of sight reaches is not drawn at
  all (`webgpu/waterSeen.ts`: 240 lines over the ground's heights, 40 a
  frame, the eye taken 14 m higher; in doubt it is drawn). Copies a frame,
  before and after: Jerusalén's street 2, 1 and 2 to 0, 0 and 1 (three
  views), Capernaúm 3 to 1, Olivos and Jericó 2 to 1, Jope 1 to 1. A copy
  was measured at 0.2 ms earlier; the time saved was not measured.
  `water.sightOn = false` (`?depurar`) turns the test off.
- **The profiler** times the whole pass (`timeWholePass`, as the bench
  does): the panel's GPU time is higher than before for the same work.
- **A brook** (tableau `+brook`) and **the bright cloud** (`+cloud`) for
  Kerit and the transfiguration: `tableau.ts`, `webgpu/brook.ts`. The brook
  lies on the ground, not in a bed cut into it.
- **Dew near the ground** (`dewBeads` in `webgpu/weather.ts`): beads on
  grass, crops, shrubs and flowers, larger than life, fading by the pixel's
  size, with a silver film toward the tips.
- **A fresh look** (a reviewer with only the pictures) named: the calm not
  calm at 14.6 s (the sea's height eases from 0.46 m in the squall to 0.07
  there and 0.04 at 16 s: the look is ripples, left so), the sail not
  filled, the cloud burnt out to white with a hard-edged glow, the wake's
  foam in scraps, too much dew on the shrubs: the last four eased. Left: the
  spray like smoke, the wake from close astern (open-map-work.md).

**The seabed's copy, and a hole in the profiler (2026-12-23).** The water
reads the frame drawn so far (`viewportSharedTexture`) for the seabed bent by
the waves. three makes the copy by ending the render pass and beginning it
again with the same two timestamp slots, so `gpuMs` in `?depurar` is only
what is drawn after the copy: 1.35 ms shown, 8.0 ms for the whole pass (at
2×, by the shallows; 7.8 without the copy). It happens in any view the sea's
box is in, Jerusalén too (until the round above). To time the whole pass, wrap
`renderer.backend.copyFramebufferToTexture` and take
`beginningOfPassWriteIndex` out of the descriptor's `timestampWrites` for the
second half (`npm run bench:mapa` does this on Windows since 2026-12-22:
0.83 ms by three's count, about 4 for the whole pass, Jerusalén at 1 km and
1×; the panel does too since the round above). The copy was left as it is: 0.2 ms of 8; blending in place
of the copy would lose the bending, and a smaller copy would blur the bed.

**The FFT's mip chains (2026-12-23, checked).** The turns work: over 240
frames the 500 m patch's two pictures were made again 240 times and the
other four 120 times. A chain takes ~0.02 ms of CPU and under 0.1 ms in all, so
about 0.2 ms a frame is saved. Nothing left to do.

### Water round of 2026-12-22

- **No more white sheets.** In fair weather and in storms, the lakes' shores
  and far water drew as flat white polygons. A storm's water is now rough
  (duller, its mirror smeared), so the hills' reflection has no sharp edge
  and the bright band at the horizon in Jonás's storm is gone.
- **The Mar Muerto has a bed** (`lakes.ts`, `terrain.ts`), so its storm has
  waves. Anything that changes what `paint()` draws needs a new
  `PAINT_VERSION` (`tileCache.ts`): painted tiles are kept in IndexedDB, and
  the old blue belt round the lake came from there.
- **Ships lie in the water** (`floatShip`, `water.ts`): keel 1.4 m down, half
  the waves' swing, and the drawn waves kept out of the hull. `?depurar`:
  `scene.debug().boats()` lists them.
- **Lightning and wakes.** The glow is wider and fades over the waves; the
  wake's picture is read through noise, so its arms bend.
- **Wakes were squares close in.** three.js decides when a shader is made
  whether a texture is filtered, from the texture in place then. The stand-in
  before the first wake was a `DataTexture` (nearest by default), so the real
  picture was read texel by texel. `wakes.ts` has its own, filtered. The
  shared stand-in in `webgpu/common.ts` is still nearest: worth a look for
  the clouds and the roads' masks.
- **The cut round a hull** is taken where the waves carry each point to; it
  was taken where they started, and high waves covered the hull. The waves
  are kept low out to nearly three times the hull's size, or a crest hides
  those aboard from a camera at its side.
- **Cost** (PC, GPU shared with other agents, ±1-3 ms): whole pass, Mar
  Muerto in a storm 7.8 and 6.2 ms before, 6.2 and 6.3 after (medians of 8,
  two rounds back to back); two earlier rounds under load read about double
  after. Not settled: time it again on a quiet machine.

### Rivers and ponds under cloud, 2026-12-23

Fresh water painted on the ground (rivers, ponds) was left out of the hour's
light (`webgpu/ground.ts`), so it stayed bright blue in a storm, at dusk and
at night beside a grey lake. It now darkens and takes the sky with
`skyK`. Day is the same. The mean colour of the pond by Capernaúm and of the
lake next to it: storm 62,97,134 and 104,114,128 before, 79,90,105 and
89,98,105 after; night 17,44,88 and 14,34,72 before, 14,24,47 and 13,26,50
after.

### The lakes' shores, 2026-12-23

Galilea and the Mar Salado have a smooth shelf under their drawn surface; its
first 20 cm are painted as silt and the lake's own colour is full 70 cm down: terrain-and-ground.md, "Shores,
rock, rivers and ruts". The Mar Salado's floor has its own duller colour; the
blue it shared with Galilea glowed through the shelf.

### The wake, third pass, and small ones, 2026-12-24

- **The dent.** The story's boats («Calma una tormenta», «Camina sobre el
  agua») sat 1.6 m too low: `tales.ts` read the lake's level off one point of
  its bed, which now has a hollow, and the waves were cut into a bowl to keep
  them dry. The level comes from the water (`drawnSea.galilea`), also for the
  net-casting crews (`countryside.ts`), whose boat lay sunk to its gunwales. The everyday boats hung over a calm
  lake: `rideHeight` puts their keel 65 cm down.
- **The cut in the waves** is pointed like the hull for a fishing boat (known
  by its length under 3 times its half width); a ship keeps the ellipse.
- **The arms** were dashes because the foam was drawn only where Kelvin's
  slanting waves stood high. Now each is one crest, drawn whole from the stem,
  with a second inside it; Kelvin's waves are fainter and only astern. The
  churned strip starts narrow at the pointed stern; ripples are smoothed in it.
- **Oars** made in code (12 instances, one draw), out once the sail is down,
  with a ring where each blade goes in. `wakes.ts` `rowing` keeps blades and
  rings on one clock: the way the boat has gone. `underWay` lays the wake a
  boat already under way would have left as a step opens.
- **Splashes** are a fourth picture in the particles' atlas, a scatter of
  drops. All particles drift with `weatherWind()`; it was always toward +x.
- **The orange specks** were the ground's dew (`webgpu/weather.ts`): each
  glint lit a whole 2.5 cm cell. Now round drops of 4 to 8 mm.
- **The far card's sail:** drawn over the baked picture in the card's shader;
  how far it is set travels in the snow's varying (a boat has no snow).
- **Cost** (GTX 1080 Ti, 1280x720, other agents on the PC, medians): two
  runs each in turns: lake close astern 6.5 and 9.1 ms GPU before, 6.9 and 3.7
  after; storm from astern 6.5 and 6.4 before, 7.5 and 6.3 after; the story's
  own shot 4.1 and 4.3 before, 3.9 and 3.9 after; ~56.5 fps (the screen's rate) in all.
  Draws +1. Triangles in the calm from astern: 2.070 M before, 2.072 M after,
  on fresh pages (two earlier runs gave +50,000 to +95,000; not explained). The water's own part could not be told
  from the noise (-2.3 to 3.8 ms for the same picture).

### The merchant ship lay askew in its file, 2026-12-24

Its keel is 17.75° from the file's z axis and 20 cm off its middle (read off
the two sides of the hull; its yards are square to the keel). Every ship on the
map went a little sideways, its wake and the cut in the waves off its line.
`webgpu/sway.ts` `fillSails` turns it straight in the vertex shader. The same
function gathers the mainsail up to its yard (`ModelInstance.sail` = 1 on a
merchant ship); the foresail stays set, because in the model it runs into the
stem.

A boat put back a few metres (a step played again) kept its track, which
doubled on itself: from above its arms were a net of crossed lines. `wakes.ts`
now starts the track again when a boat has gone astern.

### The sail at the mast, December 29

At 10.3 s in `wave20-wake.mp4`, looking from astern, a black triangle
extends over the sail. At the finest level the vertex near
(-0.062, 2.712, 0.202) m joins triangles reaching 1.45 m across the
rolled sail. It is inside the radius kept clear for the mast, so the
whole sheet rose except that point. The crown of the roll now rises
with the yard. In `wave21-wake.mp4` the same shot shows fabric all
the way across. The clips cover the squall and calm too.

The reflection cull now tests the same model categories as the mirror
layer before asking for visible levels. A stand-in only in the reflection
can ask to stay awake on a spare request bit without loading level zero.
At Capernaúm in three views over the lake, the slot checks and camera
passes succeeded in both builds. The number of non-reflected draws still
awake was the same on these runs. No frame-time saving attributed to it.
See `mirror20base.json` and `mirror21.json`.

### The wake from afar and the mirror, December 30, 2026

- `webgpu/wakes.ts`: the arms are never thinner than a texel of their picture
  (1-3 m from afar, where they fell between texels and broke into dashes), their
  foam thins as they widen, the fine grain gives way to its average there, there
  is more foam between the arms behind the stern, and the churned water follows
  the hull's speed. Little of it shows at a fishing boat's 2 m/s: near, the arms
  hold together a bit longer; from above there are still three streaks; from
  400 m no V is seen in either build.
- `webgpu/reflections.ts`: walls and great buildings over 5 km away are left out
  of the mirror (`BUILT_REACH`; `debug().left` counts them). The hills stay, and
  so does the terrain's detail. At Capernaúm's shore 100 of the 455 objects on the
  mirror's layer are left out; what that saves was not timed.
