# Study tools ("Estudio"): requirements and plan

The owner's requirements for study tools, next to the games. Keep this file
up to date as decisions are made. Newest decisions go at the end of their
section.

## Proposals for the next session

[Start with the Claude Code handoff](claude-handoff.md) for the local
baseline, evidence package, visual findings and first proposed experiment.

The [project handoff](project-improvements-proposal.md) covers the games,
offline updates and shared engineering work. The [visual quality review](estudio/visual-quality-proposal.md)
includes a reproducible temple focus defect and a ranked rendering backlog.
The focus defect, the temple's floor and its seats are fixed (December 29);
the rest are proposals.

## Map roadmap (owner asked to finish it autonomously, 2026-12-09)

One line per request: its status and what is still open, in a few words.
The full rows, as they were written, are in
[`estudio/roadmap-full.md`](estudio/roadmap-full.md); the dated logs are in
`plans/estudio/` (index at the end). Every open item, triaged into what an
agent can do in code, content research, Meshy, and what needs the owner:
[`estudio/open-map-work.md`](estudio/open-map-work.md). Keep this table
short: details go in the topic files.

| # | Request | Status, and what is open | Details |
|---|---------|--------------------------|---------|
| 1 | Crowd system | done (crowd.ts) | [people](estudio/people-and-crowds.md) |
| 2 | Each city its own look | mostly done (stone, palettes, temple mount); left: the mount gates' ground heights `G` | [full row](estudio/roadmap-full.md), [towns](estudio/towns-and-buildings.md) |
| 3 | People behave by city | done | |
| 4 | First-person walk | done (walk.ts) | |
| 5 | Affordable shadows | built (cascades, GTAO, contact shadows); on by default since 2026-12-30 (owner), off on phones. With them off, houses, walls and the temple lay their own shade since 2026-12-30 (houseShade.ts, sunShade.ts); left: houses shade no houses, trees and stalls cast none | [light](estudio/rendering-light.md), [triage E](estudio/open-map-work.md) |
| 6 | Occlusion culling | partly (hills, Hi-Z done); to do: hill test for whole towns, fields, plant groups | [performance](estudio/performance.md) |
| 7 | Forests from afar | done; next: a bigger far budget | [plants](estudio/countryside-and-plants.md) |
| 8 | Houses vary | done; Meshy houses of other styles waited on credits | [towns](estudio/towns-and-buildings.md) |
| 9 | Solomon's palace on slopes | done | |
| 10 | Travellers | done | |
| 11 | Cloud layers | done | |
| 12 | Profiler, dynamic resolution | Profiler and dynamic resolution. Films can recover sharpness at hard cuts when timing allows. | [performance](estudio/performance.md) |
| 13 | Camera clipping the terrain | done | |
| 14 | Thin clouds repeating | done | |
| 15 | Story groups too regular | done | |
| 16 | A model per kind of person and character | in progress; 15 kinds, 7 animals and 9 characters wait for 3D (Meshy) | [full row](estudio/roadmap-full.md) |
| 17 | Decorative assets | done | |
| 18 | Ruins by fate | done | |
| 19 | Asset skills | done | |
| 20 | Houses textured alike | done | |
| 21 | Landmarks with Meshy | done; the Pharos lacks its island in the terrain | [full row](estudio/roadmap-full.md) |
| 22 | Performance headroom | Full-resolution Jerusalén met the GPU target in two runs under CPU load. Storms and frame pacing remain open. | [performance](estudio/performance.md) |
| 23 | Animations | done for most; left: dinosaurs, 4 soldiers, work clips (Meshy) | [full row](estudio/roadmap-full.md) |
| 24 | Destruction in stories | done | |
| 25 | Ground detail up close | done; next: soften the patch edge, more grass and flowers on dry land | [terrain](estudio/terrain-and-ground.md) |
| 26 | Placement on terrain | done | [bug reports](estudio/bug-reports-and-reviews.md) |
| 27 | Streets and gates | done | |
| 28 | GPU breakdown | done | |
| 29 | The countryside at work | first version (the hamlets' ovens smoke, 2026-12-23); next: work clips (Meshy), smiths, tanners, quarries, farmsteads | [countryside](estudio/countryside-and-plants.md) |
| 30 | WebGPU | WebGPU only. Terrain tiles now share grid data and use direct lookups. | [WebGPU](estudio/rendering-webgpu.md) |
| 31 | Sky per hour | done | [light](estudio/rendering-light.md) |
| 32 | Realistic water | done (waves run with the wind, wakes with raised waves and foam, 2026-12-23); next: the wake's V seen from afar | [water](estudio/water.md) |
| 33 | Gabaón story | done; left: an unarmed model for the kings (Meshy) | [stories](estudio/stories.md) |
| 34 | Walls on terrain | done | |
| 35 | Cinematic cameras | done (December 29: [the lens follows the subject](estudio/post-processing.md#the-lens-follows-the-subject-december-29); nine more moments staged on 2026-12-23, nine more and ten restaged on 2026-12-24, then Pablo's ship steps and Jonás over the rail in wave 11); next: the lake storm's sleeping Jesús, Amalec's raised hands (needs a clip). New stories on 2026-12-30: Pablo's shipwreck, Jerusalén 607, Babel, the hail on Egypt, Samuel's thunder, Sodoma and Jonás 4, their narration recorded the same day, people still late on a loaded PC (María and José at ~10 s) | [stories](estudio/stories.md) |
| 36 | What is what (tags, cards) | done; next: rim glow, tags for workplaces; owner reviews the cards | [UI](estudio/ui.md) |
| 37 | Music | first version; the owner listens | [stories](estudio/stories.md) |
| 38 | Creation | Narrated, with flowing lava. Settled views now rest with animation off. Dinosaur rigs still need assets. | [stories](estudio/stories.md) |
| 39 | Israel's camp | Elim, the march and the layout worker are in. Distant tent runs are grouped in the worker. Check a physical phone. | [full row](estudio/roadmap-full.md) |
| 40 | PBR textures | done | [light](estudio/rendering-light.md) |
| 41 | Towns without a plan | done; walled towns of the land filled with rooms wall to wall (townInsulae.ts, 2026-12-30), Mesopotamia's and Egipto's with houses round courts, Roma and the Greek cities with blocks under tiles, villages with rooms round shared courts; people stay along the lanes | [towns](estudio/towns-and-buildings.md) |
| 42 | Trees and crops | done; next: oak, terebinth, juniper, poplar, reed models (Meshy); quiet-machine measure | [plants](estudio/countryside-and-plants.md) |
| 43 | Bakes, shadows and AO | bakes and AO done; shadows on by default since 2026-12-30 (as row 5) | [light](estudio/rendering-light.md), [triage E](estudio/open-map-work.md) |
| 44 | Fall of Babilonia | first version (narration recorded 2026-12-23); sounds of its own 2026-12-30; left: people models, cards | [stories](estudio/stories.md) |
| 45 | Cleanup and performance | [Module boundaries](#map-code-organization), shared cleanup and [regression checks](estudio/performance.md#map-refactor-december-29) are in. Low-end startup, layout work and inscriptions remain. | [performance](estudio/performance.md), `plans/performance-assessment.md` |
| 46 | Post-processing | first version; next: storm clouds, motion vectors for walkers and waves, quiet-machine bench | [post](estudio/post-processing.md) |
| 47 | Territories by era | first version, with «¿Qué es esto?» and on in the stories told across borders (2026-12-22); left: near Belén the card says «Judea, Samaria e Idumea», one land in the source map; owner review | [terrain](estudio/terrain-and-ground.md) |
| 48 | Light of the land, reflections | first version; quiet-machine ablation left | [light](estudio/rendering-light.md) |
| 49 | Clouds in the sky | done | [light](estudio/rendering-light.md) |
| 50 | Weather | Weather, dew and running wadis are in. Snow on distant roofs remains open. | [weather](estudio/weather.md) |
| 51 | The UI rethought | done (durations from the recorded narration, 2026-12-23) | [UI](estudio/ui.md) |

Modern borders for Hoy still need a data source. The Flood's eight scenes
are live. The December 29 deployment at `56ab977b` covered [terrain, city changes
and camp generation](estudio/performance.md#terrain-cities-and-camp-on-december-29-second-session),
[repeated visits](estudio/performance.md#repeated-visits-december-29),
[shadow cleanup](estudio/performance.md#settled-visits-and-the-shadow-caster-december-29),
[terrain buffers](estudio/performance.md#fewer-terrain-buffer-copies-december-29),
[4K, playback and step 6](estudio/performance.md#full-resolution-and-playback-december-29),
[recordings](estudio/stories.md#the-flood-guilgal-and-the-crossing-to-siracusa-december-29),
[portrait framing](estudio/stories.md#fitting-the-ark-on-a-phone-december-29),
[integrated measurements](estudio/performance.md#integrated-measurements-and-continuation-december-29)
and [search and navigation](estudio/ui.md#search-and-timeline-december-29).
The second deployment (`7452f25c`, Cloudflare `e515700f`) covered [placing models and fields](estudio/performance.md#after-publishing-december-29),
[terrain pads, monuments and weather](estudio/performance.md#terrain-pads-monuments-and-weather-december-29),
[film effects](estudio/post-processing.md#sampling-the-intended-pixels-december-29)
and [waiting for the temple](estudio/stories.md#waiting-for-the-temple-court-december-29).
The 1.5–2.3 s in-play pause has not recurred. Cold starts still take time.
The [triage](estudio/open-map-work.md) tracks the remaining work.


## Map code organization

- Keep React bindings in components or `use*.ts` hooks. The page imports
  the contract from `sceneApi.ts` and loads `scene.ts` dynamically.
  `atlasLayers.ts` selects markers and routes from the shared atlas.
  It can run in Node without a renderer.
- `BibleMap.tsx` composes the page. `useMapScene.ts` owns the visit and
  viewport. `useMapTimeline.ts` owns the selection in time, `useMapLayers.ts`
  synchronizes independent layer changes and `useMapPlayback.ts` plays the
  selected step. Keep decisions that need no React in `mapNavigation.ts`
  and `mapPlayback.ts`. See the [UI checks](estudio/ui.md#map-page-and-model-viewer-december-29).
- Put downloads and asynchronous preparation in `sceneStartup.ts`.
  `scene.ts` assembles layers synchronously so callbacks cannot see a
  half-built scene. Pass each layer the dependencies it uses.
  `sceneNavigation.ts` handles the orbit camera, `scenePacing.ts` adjusts
  resolution and `sceneRoutes.ts` owns route geometry. For queued work
  that a newer request replaces, use `latestWork` in `frameWork.ts`.
- `towns.ts` coordinates the active cities. Its contracts, plans, terrain,
  worker, rebuild decisions and model handoff live in `townContext.ts`,
  `townCatalog.ts`, `townSites.ts`, `townWorkerClient.ts`, `townJobs.ts`
  and `townModels.ts`. Housing checks share terrain units and town bounds.
- `webgpu/models.ts` coordinates model placement. Keep the GPU data
  layout in `modelLayout.ts` and the matching allocation and writing code
  in `modelBuffers.ts` and `modelCopies.ts`. The other `webgpu/model*.ts`
  files own loading, materials, cards, draws, poses and culling.
- Register cleanup beside acquisition. In `sceneLifetime.ts`, `onStop`
  cancels work and listeners before `own` disposes layer resources.
  `onRelease` lets go of the renderer and its host elements last.
  For worker scripts built from strings, use `blobWorker` in
  `bundledWorker.ts` so early exits release the script URL too.
- `npm run lint` checks direct static imports at these boundaries.
  `npm run check:mapa` checks the atlas and runs `scripts/test-map/`.
  For changes to startup or disposal, also check the production build
  with [client visits and cancellation](estudio/performance.md#scene-lifetime-and-atlas-layers-december-29).
  For the viewer, layers and timeline run `node scripts/bench-map/ui.mjs`
  after `npm run build`. This requires Chrome for Testing and WebGPU.

## Goals (from the owner, 2026-12-08)

- A fun way to explore Bible events, as study tools beside the games.
- **3D map of the Bible lands:**
  - Mark every relevant place, with the events that happened there.
  - A **timeline UI**: pick any point in time and see what happened and where.
  - Show journeys, e.g. the places Jesus visited and the apostles' trips.
  - Allowed tools: Three.js, Meshy (the owner's account, logged in in
    Chrome), Blender MCP, ElevenLabs for audio, or anything else useful.
  - "Process everything that happened in the Bible" into places, points and
    events on the map.
- **Genealogy tool:**
  - Show how every person is related to the others.
  - Show the times they lived in.
  - **Every Bible character** (owner, 2026-12-08), not just the main lines:
    about 3,000 named people. This means:
    - **Source (owner's decision, 2026-12-08): the Bible itself, plus
      Perspicacia.** No third-party dataset. People, names (TNM spelling),
      parents, spouses and verses come from reading the TNM text, book by
      book. Perspicacia tells apart people who share a name and adds facts
      (written in our own words, with the article cited; never copied).
    - Batches, in Bible order, each checked and listed for review: first the
      rest of Génesis (Caín's line, the nations of Génesis 10, Nacor's,
      Ismael's, Keturá's and Esaú's families, Jacob's grandsons in Génesis
      46), then Éxodo–Deuteronomio, Rut and the lists of 1 Crónicas 1–9, and
      so on.
    - Batch 1 status (2026-12-08): Génesis 4, 10, 22:20-24, 25:1-16, 36 and
      46:8-27 read verbatim from the TNM; about 250 people extracted, with
      homonyms flagged (Enoc, Lamec, Seba, Dedán, Havilá, Uz, Aram, Coré,
      Timná, Oholibamá, Zérah, Aná, Disón, Shaúl, Bela, Hezrón, Elón).
      Spelling notes: "Sebá" (son of Cus) vs "Seba" (son of Raamá);
      "Queturá". Génesis 36:20-24 gives Aná both as a son of Seír and of
      Zibeón: two people, check Perspicacia. Not imported yet: the UX review
      of the genealogy came first.
    - **Done (2026-12-08): every Bible character, 3,074 people** (see
      `plans/genealogia-import.md`). The whole TNM and all of Perspicacia
      were read from a local copy outside the repo. Perspicacia's numbered
      name articles give each person an identity; spellings come from the
      TNM verses; parent and spouse links are kept only when the verses
      around the stated link name both people. This supersedes the batch
      plan above (`plans/batches/genesis-1.md` was the pilot).
      - About 1,400 people with a father, 155 with a mother, 135 married;
        about 1,200 named people with no family in the text (officials,
        witnesses…).
      - Unbroken lines, checked by `check:genealogia`: the kings of Judá to
        Zorobabel, Mateo 1 (José) and Lucas 3 (Helí), all back to Adán.
      - Open for the owner: `docs/genealogia-pendientes.md` (about 210 links
        with several possible people, 40 the verses don't show, 60
        disagreements, unjoined cross-references). Corrections go in `scripts/genealogia/overrides.json`.
      - María's father is Helí (owner, 2026-12-08: accepts Perspicacia's
        explanation of Lucas 3:23, José as Helí's son-in-law), so Jesús's
        line runs back to Adán through María as well as through José.
      - Joined identities get a combined name, the parts still searchable
        (owner, 2026-12-08): "Judas Tadeo", "Natanael Bartolomé", "Silas
        Silvano", "María Magdalena". Set in `overrides.json` (`names`).
      - People the Bible doesn't name but tells about (owner, 2026-12-08:
        "la niña israelita", "la sulamita" matter too): 67 so far, written
        by hand in `scripts/genealogia/unnamed.mjs`, every verse checked in
        the TNM text, linked to named relatives (Sansón's mother, Lot's
        wife and daughters…). More can be added there.
      - Each person links to their Perspicacia article on wol.jw.org
        (`itId`), in the app and in `docs/genealogia.md` (owner,
        2026-12-08).
      - The reading copy now lives in `~/.cache/trivia-sources` (survives a
        reboot; outside the repo).
      - Kings' reigns (2026-12-08): `src/data/reigns.json`, 43 monarchs
        from the TNM appendix A6 and Perspicacia «Cronología» (Toda
        Escritura gives one year later for four kings: it counts from the
        first full year; A6's years used). When a verse gives the age at the
        start of the reign, the birth year follows (Josías, 8 in 659 → 667
        a.E.C.); 18 kings. The others show as their reign. Plus 11 dated
        events, from the division of the kingdom to Apocalipsis (c. 96 E.C.).

UI review (2026-12-08, owner: "the timeline finishes at 0 E.C.", "styling
is a bit broken", "how deep are the generations"):
- Timeline: era buttons (Antes del Diluvio … Jesús y los apóstoles) show
  only the people of that era, zoomed to fit; the axis goes to 130 E.C.;
  kings' reigns as a gold band; names outlined so lines don't cut them;
  jumping to a person now scrolls after the zoom is drawn (it used to land
  on empty space).
- Family: wives stay beside the person (a two-column box), not below where
  they looked like children; "N generaciones antes, hasta Adán" with the
  line of names above the parents, and "N generaciones de descendientes
  (X personas), hasta …" below the children; reigns on the cards.
- Every card (family view and tree) shows "↑ N ↓ M": generations above, to
  the oldest ancestor in the tree, and below, to the furthest descendant.
- Third view, "🌳 Árbol" (owner, 2026-12-08: "a full visualization similar
  to an organigram or inverted tree"; then "it should enable dragging and
  zooming. All generations should be visible at once"): the whole family of
  the person in view, from their oldest ancestor down (Adán's tree: 570
  people, 73 generations), each child under the father (the mother when the
  father isn't in the tree), subtrees packed by their per-generation edges.
  Moves like a map: drag, wheel or pinch to zoom, "Ver todo", and a button
  back to the person; the line from the top to them is gold. At full size
  Adán's tree is about 27,800 × 9,400 px, so "Ver todo" shows its shape,
  not readable names.
- Timeline labels (owner: "a lot of text overflowing"): moments in two
  rows at most, the rest as marks with their name on hover until zoomed in;
  bars show the name and one grey line (the role when the name is shared,
  else the parents), placed left of the bar near the right edge.
- Still open: the apostles and most New Testament people have no dates (the
  Bible doesn't give them); a ministry period could place them.
    - People without dates still belong: placed by generation, not by year.
    - A view that scales: one person and their family around them, search,
      and the timeline only for what is on screen, not 3,000 rows at once.
    - A client-side graph library (Graphology) is worth it at this size; a
      server database is not (static site, offline).

## Decisions

- Both tools share one base of people, places and events, with Bible
  references. The genealogy is built first, then the map reuses its people.
- Content rules are the same as for the games (see AGENTS.md):
  - JW library only.
  - TNM spelling.
  - Dates follow the JW chronology (Adán created 4026 a.E.C., the Flood 2370
    a.E.C., Abrahán born 2018 a.E.C., …).
  - Every person, date and place is checked on wol.jw.org and has a source.
  - The owner reviews content in batches.
- Don't copy maps or charts from JW publications (copyright). Build our own.
  The TNM maps and appendices (and the other publications) are the
  reference: check our places, dates and lines against them, and compare
  our map with theirs by looking at both. Never use their files or images.
- Chronology reference: "Cuadro de fechas históricas sobresalientes" in
  "Toda Escritura", Estudio 3
  (https://wol.jw.org/es/wol/d/r4/lp-s/1101990130), and Perspicacia,
  "Cronología" (https://wol.jw.org/es/wol/d/r4/lp-s/1200000970).
- Uncertain data is shown as uncertain (approximate dates, probable
  locations), never with false precision.
- The UI is in Spanish, like the games. It must work on a laptop, a tablet
  and a TV via AirPlay.

### Map engine (owner, 2026-12-09)

- The machine that counts (owner, 2026-12-24): the owner's Windows PC, and
  the map must be extra fast on it. A GTX 1080 Ti on a 4K screen at 150 %
  scaling: a 2560x1440 page at pixel ratio 1.5, so about seven times the
  pixels of the benchmarks' usual 1470x745 window. Measure there
  (`npm run bench:mapa -- --display 2560x1440@1.5`, with the map's own
  dynamic resolution) and say the render scale the map settled on beside the
  frames a second: a steady 60 at a lowered scale is not headroom. The Mac,
  Safari, iPhone and iPad need no testing for now (browsers behave about the
  same); keep phones from getting worse with one `?memoria=baja` look a
  change.
- Stay on three.js in TypeScript. No engine rewrite in Rust or anything
  else: the costs are on the GPU and in a few CPU loops, not in the
  language, and a rewrite would stop the content for weeks.
- WebGPU is the target (owner, 2026-12-09, after the spike): the map moves
  fully to `WebGPURenderer` with TSL materials, which also compile to
  WebGL 2 where WebGPU is missing, so the old `WebGLRenderer` path and its
  GLSL patches are deleted once every layer is ported. No new
  `onBeforeCompile` GLSL: new materials are written in TSL. Until parity,
  `?webgpu` turns it on (or the Gráficos panel). Since 2026-12-10 every
  layer is at parity; the default flips (`GRAPHICS_DEFAULTS.renderer`) once
  WebGPU is measured not slower on an idle machine, and `?webgl` then stays
  as the escape hatch until the WebGL path is deleted, a separate step.
- Then move per-copy work to compute shaders: picking which copies to draw
  and at what detail (now 3-5 ms of CPU per frame in Jerusalén), grass and
  ground cover with compaction, debris physics and falling bodies in
  battles, crowds steering, particles.
- Keep drawing everything instanced and pooled: one instanced mesh per
  model and level, buffers allocated once and rewritten in place, story
  copies reused, only `dynamic` copies rewritten each frame.
- When the countryside and battles add tens of thousands of entities,
  keep them data-oriented, ECS style (like Unity DOTS): components in
  typed arrays (structure of arrays) the GPU can read directly, and town
  building, terrain sampling and paths in Web Workers (SharedArrayBuffer
  needs the COOP and COEP headers).
- Rust compiled to WebAssembly only for one hot CPU function, if profiling
  ever shows one worth it.

### Creation era (owner, 2026-12-09)

- Before Adán the timeline shows no dates or year numbers: the creative days
  are not literal and may span millions of years. Only labels: "En el
  principio", "Primer día creativo" … "Sexto día creativo" (Adán and Eva at
  its end). Dated history starts with Adán (4026 a.E.C.).

## Genealogy: plan

1. **First version (started 2026-12-08):**
   - Adán to Jacob and his 12 sons (plus Dina), with spouses and mothers.
   - A family tree laid along time: each person is a bar from birth to death,
     and lines join parents to children. Zoom and pan.
   - Tapping a person shows who they were, their dates and the references.
   - "¿Qué relación hay entre…?": pick two people, and the path between them
     is highlighted and put into words ("Rut es bisabuela de David").
   - Search by name.
2. Next lines, in batches, each reviewed by the owner:
   - Judá to David.
   - The kings of Judá and Israel, with their reigns.
   - The line to Jesús (Mateo 1, Lucas 3).
   - Jesús's family and the apostles.
3. Links to the map: tap a person to see where they lived. **Done:** "Ver en
   el mapa" in the person panel opens `/estudio/mapa?persona=<id>`.

Status (2026-12-08): 78 people. Besides Adán to Jacob's sons, a first set
for the map: Leví → Cohat → Amram + Jokébed → Míriam, Aarón, Moisés; Nun and
Josué; Zacarías, Elisabet and Juan; José, María and Jesús; Pablo, Bernabé,
Silas, Loida, Eunice and Timoteo. The gaps between them (Judá to David, the
kings) are still empty.

UX review (2026-12-08, owner: "overlapping text", "not clear whether people
are children or married to the person above"):
- New default view "Familia" (`FamilyView.tsx`): one person in the middle,
  "Padres" above, spouses in one box beside them (never joined to each
  other), siblings (half siblings marked), and children below grouped by the
  other parent ("Hijos con Sara", "Hijos con Agar"). Every card carries its
  role. "Volver a X" goes back. It scales to every Bible character.
- "Línea del tiempo" kept as the second tab: moment labels in lanes (no
  overlap), a caption on every row ("esposa de Abrahán", "hija de Betuel ·
  esposa de Isaac"), the selected person's family lit up and the rest
  dimmed, a legend instead of "≈", taller rows, compact header.
- For 3,000 people (2026-12-08): search ranks exact names first and shows
  each person's note; "¿Qué relación hay?" picks people by typing; the
  timeline has rows only for people with dates (a note says so when the
  person shown has none); bars show a note only for shared names.
- Still to design: the timeline for a chosen line or period once more
  people have dates (kings).

## Way of working (owner, 2026-12-08)

- After the first version of the genealogy, start the 3D map right away, and
  then connect the two (person ↔ places). Do all of it on your own, without
  stopping to ask. The owner reviews afterwards and we iterate.

## Moved sections

The long dated logs that were here now live in `plans/estudio/`, moved
verbatim (2026-12-22). Code comments and older notes that say `see "X"`
or `plans/estudio.md "X"` mean the section of that name below. Open
work from all of them: [`estudio/open-map-work.md`](estudio/open-map-work.md).

| Old heading (exact) | Now in |
|---|---|
| ## Proposals for the next session

[Start with the Claude Code handoff](claude-handoff.md) for the local
baseline, evidence package, visual findings and first proposed experiment.

The [project handoff](project-improvements-proposal.md) covers the games,
offline updates and shared engineering work. The [visual quality review](estudio/visual-quality-proposal.md)
includes a reproducible temple focus defect and a ranked rendering backlog.
The focus defect, the temple's floor and its seats are fixed (December 29);
the rest are proposals.

## Map roadmap (owner asked to finish it autonomously, 2026-12-09) | [estudio/roadmap-full.md](estudio/roadmap-full.md) |
| ## Map: plan | [estudio/early-rounds.md](estudio/early-rounds.md) |
| ## Way of working (owner, 2026-12-08), all but its first rule: map performance, detail streaming, offline, map rounds 3-5 | [estudio/early-rounds.md](estudio/early-rounds.md) |
| ### Round 6 (2026-12-09): detailed cities and real models | [estudio/early-rounds.md](estudio/early-rounds.md) |
| ### Round 7 (2026-12-09): water, sound, roads, today, UI | [estudio/early-rounds.md](estudio/early-rounds.md) |
| ### Music (2026-12-09) | [estudio/stories.md](estudio/stories.md) |
| ### Cinematic cameras (2026-12-09) | [estudio/stories.md](estudio/stories.md) |
| ### Creation (2026-12-09) | [estudio/stories.md](estudio/stories.md) |
| ### The battle for Gabaón (2026-12-10) | [estudio/stories.md](estudio/stories.md) |
| ### The fall of Babilonia (2026-12-10) | [estudio/stories.md](estudio/stories.md) |
| ### WebGPU spike (2026-12-09) | [estudio/rendering-webgpu.md](estudio/rendering-webgpu.md) |
| ### WebGPU port (2026-12-09, after the decision) | [estudio/rendering-webgpu.md](estudio/rendering-webgpu.md) |
| ### WebGPU the default (2026-12-10) | [estudio/rendering-webgpu.md](estudio/rendering-webgpu.md) |
| ### WebGPU only (2026-12-11, row 30) | [estudio/rendering-webgpu.md](estudio/rendering-webgpu.md) |
| ### The sky per hour (owner, 2026-12-09) | [estudio/rendering-light.md](estudio/rendering-light.md) |
| ### PBR textures (owner, 2026-12-09) | [estudio/rendering-light.md](estudio/rendering-light.md) |
| ### Relief, measured (2026-12-16) | [estudio/rendering-light.md](estudio/rendering-light.md) |
| ### Bakes, shadows and AO (owner, 2026-12-10) | [estudio/rendering-light.md](estudio/rendering-light.md) |
| ### Light of the land and reflections (2026-12-11, row 48) | [estudio/rendering-light.md](estudio/rendering-light.md) |
| ### Post-processing (2026-12-10, row 46) | [estudio/post-processing.md](estudio/post-processing.md) |
| ### WebGPU water (2026-12-09) | [estudio/water.md](estudio/water.md) |
| ### Map still white from atlas heights (owner, 2026-12-13, second report) | [estudio/water.md](estudio/water.md) |
| ### The sea from afar (owner, 2026-12-16 and 12-17) | [estudio/water.md](estudio/water.md) |
| ### Quiet-machine measurements (2026-12-09) | [estudio/performance.md](estudio/performance.md) |
| #### Where WebGPU's CPU went, and what was cut (2026-12-10, second pass) | [estudio/performance.md](estudio/performance.md) |
| #### The untimed work found: tile churn and town rebuilds (2026-12-10, third pass) | [estudio/performance.md](estudio/performance.md) |
| #### Benchmarks (npm run bench:mapa, 2026-12-10) | [estudio/performance.md](estudio/performance.md) |
| #### The heap leak and the phones' memory (2026-12-10) | [estudio/performance.md](estudio/performance.md) |
| #### WebGPU per-draw CPU (2026-12-10) | [estudio/performance.md](estudio/performance.md) |
| #### The performance assessment (2026-12-10) | [estudio/performance.md](estudio/performance.md) |
| ### Benchmarks of the week's fixes (2026-12-13, owner's Windows PC) | [estudio/performance.md](estudio/performance.md) |
| ### Early Jerusalén and the generated towns (2026-12-09) | [estudio/towns-and-buildings.md](estudio/towns-and-buildings.md) |
| #### Towns without a researched plan (audit) | [estudio/towns-and-buildings.md](estudio/towns-and-buildings.md) |
| ### Houses that don't repeat: the hybrid (owner, 2026-12-17) | [estudio/towns-and-buildings.md](estudio/towns-and-buildings.md) |
| ### The countryside at work (2026-12-11, row 29) | [estudio/countryside-and-plants.md](estudio/countryside-and-plants.md) |
| ### Plants and farmland (2026-12-10) | [estudio/countryside-and-plants.md](estudio/countryside-and-plants.md) |
| ### Territories by era (2026-12-10) | [estudio/terrain-and-ground.md](estudio/terrain-and-ground.md) |
| ## Roads painted on the ground at every zoom (owner, 2026-12-13) | [estudio/terrain-and-ground.md](estudio/terrain-and-ground.md) |
| ### The towns' ground presentation (owner, 2026-12-14) | [estudio/terrain-and-ground.md](estudio/terrain-and-ground.md) |
| ### The towns' ground, second round (owner, 2026-12-14) | [estudio/terrain-and-ground.md](estudio/terrain-and-ground.md) |
| ### Roads and streets as materials (owner, 2026-12-15) | [estudio/terrain-and-ground.md](estudio/terrain-and-ground.md) |
| ### Nínive's noisy ground (owner, 2026-12-15) | [estudio/terrain-and-ground.md](estudio/terrain-and-ground.md) |
| ## Map UI (row 51, 2026-12-10) | [estudio/ui.md](estudio/ui.md) |
| ### Weather (2026-12-10, row 50) | [estudio/weather.md](estudio/weather.md) |
| ## Owner's bug reports fixed (2026-12-12) | [estudio/bug-reports-and-reviews.md](estudio/bug-reports-and-reviews.md) |
| ## Quality and performance review (2026-12-13) | [estudio/bug-reports-and-reviews.md](estudio/bug-reports-and-reviews.md) |
| ### Feet on hills: the first step of procedural animation (owner, 2026-12-17) | [estudio/people-and-crowds.md](estudio/people-and-crowds.md) |
| ### People that don't repeat: each dressed their own way (owner, 2026-12-17) | [estudio/people-and-crowds.md](estudio/people-and-crowds.md) |
| (new, never here) An outside reviewer for recorded clips (owner, 2026-12-24) | [estudio/outside-review.md](estudio/outside-review.md) |

Code comments that name `plans/estudio.md` without a section:
- `buildings.ts` (`FLAWED`, house-mes-m1's roof): "Nínive's noisy ground",
  [estudio/terrain-and-ground.md](estudio/terrain-and-ground.md).
- `cities.ts` and `models.ts` (houses and models after the JW
  illustrations): "Round 6" and the rounds before it,
  [estudio/early-rounds.md](estudio/early-rounds.md).
- `webgpu/shadows.ts` (the shadows' budget): "Bakes, shadows and AO",
  [estudio/rendering-light.md](estudio/rendering-light.md).
- `webgpu/models.ts` (feet on hills): "Feet on hills",
  [estudio/people-and-crowds.md](estudio/people-and-crowds.md).
