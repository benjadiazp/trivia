# Owner's bug reports and the quality review

Moved verbatim from `plans/estudio.md` on 2026-12-22 (sections in their
original order; "below" and "above" in them may point to another file:
see the index "Moved sections" in `plans/estudio.md`).

## Owner's bug reports fixed (2026-12-12)

The owner sent screenshots: Siquem's houses buried to their roofs, guards
waist-deep at Jericó's gates, roads and streets floating, Nínive under a
lake, the whole map white when zoomed far out, and at La Creación's last
step no Adán y Eva and an Edén that wasn't green. Four causes, all fixed:

- **Towns buried / people sunk / roads floating** (breaks row 26's
  guarantee): a streamed tile's level of detail was chosen by the camera's
  distance to the tile's *centre* (THREE.LOD, and terrainBatch.ts alike),
  but an ultra tile is 7.7 km wide and its every-sample level only showed
  within 1.8 km of the centre — so towns near a tile's edge stood on the
  full-res *sampled* ground while the eye saw a coarser mesh metres above
  it (3.45 m at Siquem's centre, more on slopes). Now the level is chosen
  by the distance to the tile's own box (scene.ts `updateTileLod`, always
  manual, `lod.userData.levelled` applies the first pass; terrainBatch.ts
  `update` same rule), so the every-sample mesh shows wherever the camera
  is near any part of the tile and drawn == sampled there exactly. Worth
  watching on the Mac bench: near a four-tile corner up to 4 ultra tiles
  can now draw at full resolution (~130 k triangles each).
- **Nínive flooded**: the Tigris is stroked into the *wide* map's kind
  canvas as full fresh water (G 255), but a wide texel is ~2.3 km, so the
  ground shader painted a moving-water band kilometres wide (mips widen it
  further with distance) right through the generated town. The wide map's
  kind rivers are now stroked at G 96 (terrain.ts `kindRiver`), under the
  shader's water threshold (0.4) and the ecology's (>120): rivers keep
  their painted colour line, and only the detail map (443 m texels) and
  the fine tiles keep animated rivers.
- **Map white when zoomed out**: the weather's valley mist
  (webgpu/weather.ts fog node) whitened every fragment below `mistTop`
  (local low ground + ~60-75 m) by distance — from map-wide zoom that is
  the sea and every lowland, with only mountains poking through. The mist
  now fades as the camera climbs above its top (gone between 600 m and
  3 km above `mistTop`), so dawn mist still lies in the valleys at street
  level but never veils the whole map. What remains at far zoom under
  cloudy weather is the grey sky mirrored by the sea — real weather,
  owner to say if it should also fade with zoom.
- **Edén**: the garden's 700 trees were sown over ~4 km (r 0.02°) and read
  as scattered scrub; now ~700 m across (r 0.003, creation.ts), a solid
  green garden at the step's framing. And a step that nobody travels to
  but that names people (journeys.json `people`) now stands those
  characters at the place (story.ts `build`: a standing company sized to
  the named list) — Adán and Eva stand in the garden; a journey's first
  step with named people gains the same. Known pre-existing quirk: a
  company's symbolic size freezes when the step ends, so zooming close
  after it shows outsized figures (true of every step).
- **Apostles walking in the boat** (reported 2026-12-13): the gait
  (animation.ts `gaitOf`) counts any copy that covers ground as walking,
  and a boat's passengers move with the boat — so the disciples played
  their walk cycle aboard. A copy can now say `ride: true`
  (models.ts): carried by a vehicle, its walking is held at zero and it
  stands in its idle loop (webgpu/models.ts `writeStart`). tales.ts sets
  it on everyone put in a boat (`inBoat`, the calm scene's other boats,
  Jonás on the ship) and clears it when Jesús and Pedro step onto the
  water, where their steps are their own. The models all have a `sit`
  clip (unused so far): seated passengers would look better still, but
  the pose is untried — owner to say if we try it.

## Quality and performance review (2026-12-13)

The owner asked for a full quality and performance pass: three code
reviewers (hot path, terrain/streaming/memory, story logic) plus a
visual tour of Jerusalén, Babilonia, Nínive, Capernaúm, the Jericó
march and the Galilea tales. Fixed right away:

- **ride only held at placement** (review of the 2026-12-13 fix): the
  GPU gait pass recomputes the walk blend from measured motion every
  frame, so boat passengers still walked during continuous play (seeks
  re-place the list, which masked it). ride now travels as a flag bit
  (webgpu/models.ts RIDE) the gait pass reads, taking no step while
  riding, and the dynamic loop refreshes a copy's flags whenever they
  change in place.
- **visible toggles never reached the GPU**: flags were written at
  placement only, so Jonás was never seen thrown into the sea
  (tales.ts sets jo.visible per frame) and Gabaón's kings never left
  their cave. The same dynamic-loop flag refresh fixes both.
- **The standing-company fallback fired on scripted scenes**: steps
  whose tale/Gabaón/Babilonia scene stages its own named people got a
  second, symbolic-scale copy standing at the marker (an ~11 m Josué at
  Gabaón), and a moved step's stand-ins walked the whole path. The
  fallback now requires no scripted effect and no from.

Open findings for later rounds, in rough order of value:
1. Relief changes rebuild every city block and journey route line
   synchronously at per-frame cadence during zooms and flights (the
   biggest p95 win): make relief a uniform of the block material (the
   per-instance ground height can ride in an attribute), update route
   y in place, and skip the whole-map setRelief fan-out when
   groundChanged already ran the area-limited refresh.
2. Fine step-1 tiles fully vertex-process under loaded ultra tiles
   whose mask discards their pixels (up to ~530k wasted triangles in
   the closest views): floor the fine tile's level at step 2 where the
   ultra mask covers it. Worst case after the LOD fix is 4 tiles per
   level at a corner (~1M ground tris with shadows multiplying).
3. pushModels replaces the whole ~100k copy list when any one
   traveller or tree crosses its range; coalesce the three per-frame
   triggers into one end-of-frame push, later an incremental path.
4. towns.hearths() scans a town's whole model list per frame at street
   level; compute camp-ness at build and version-count the result.
5. fineGround copies every tile's heights eagerly (~15-25 MB mostly
   identical); copy-on-write when a pad first touches the tile.
6. Wall geometry of towns no longer standing stays GPU-resident on the
   normal tier; dispose in drawWalls when the town left built.
7. tileCache.readTile puts an IndexedDB write on every cached tile
   load; read readonly, update the LRU stamp fire-and-forget.
8. The cached-tile path builds the 5-level mesh on the main thread;
   move it to the paint worker like the uncached path.
9. Visual polish from the tour: town ground discs are flat tints (grey
   over Nínive, bright green at Capernaúm) that ignore the local
   ecology; houses sit on footing slabs that read as pedestals from
   the street; the journey's red arc and map labels stay up inside
   filmed story shots; a plain white smoke pillar near Guilgal reads
   as a placeholder; Jerusalén's temple court and Babilonia's blocks
   are bare compared to their walls; the Jericó march shot draws 9.7M
   triangles.
