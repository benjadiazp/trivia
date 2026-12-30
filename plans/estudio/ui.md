# Map UI

Moved verbatim from `plans/estudio.md` on 2026-12-22 (sections in their
original order; "below" and "above" in them may point to another file:
see the index "Moved sections" in `plans/estudio.md`).

## Map UI (row 51, 2026-12-10)

The owner's screenshot (2576×1300) showed the VIAJES row, two columns of
about 15 toolbar buttons, the ?depurar profiler and the timeline covering
half the map. Rethought so the map comes first and everything stays one or
two taps away. BibleMap.tsx holds the state; each part is its own file.

- **Zones** (nothing is placed by magic offsets any more): top left the
  slim bar, then who is followed and a story's card; top right the toolbar,
  under it the profiler, at its bottom a place's card; bottom the timeline.
  The root sets `--dock` (the timeline's room) and every column ends above it.
- **Top bar** (MapTopBar.tsx): home, «Mapa bíblico», the place search as an
  icon that opens into a field, «Historias» (H), and «⋮» with Genealogía and
  Inicio. The games' bar (GameNav) is off on /estudio/mapa only.
- **Historias** (StoriesPanel.tsx, stories.ts): every journey as a card
  (colour, title, steps, about how long, "Ur → Hebrón · 1950–1843 a.E.C."),
  grouped by period (Creación, Patriarcas, Egipto y Éxodo, Conquista, Reyes,
  Exilio y regreso, Jesús, Apóstoles) from the first step's year, with a
  search over titles, people, steps and places. journeys.json has no period
  or summary: both come from the steps, so new stories file themselves. An
  empty period (Reyes, for now) isn't listed. The duration was an
  estimate until 2026-12-23 (now what it plays: see "The UI's open items"). A drawer on the
  left on wide screens, a bottom sheet under 900 px (an iPad held upright).
  Opened from a place («Historias de este lugar», a place card's «N historias
  pasan por aquí») it lists only the stories through there.
- **Story player** (StoryPlayer.tsx): with a story open only its card shows:
  step title, place and year, text, refs, a dot per step (each jumps), back,
  play/pause, «Siguiente paso», Cine, «⋯» (brings back the bar, toolbar and
  timeline) and ✕ (Esc). The Inspector's card moves to the right meanwhile.
  Cine works as before (`.filming` hides every panel); the card's film
  button and C toggle it.
- **Toolbar** (MapToolbar.tsx): five 44 px buttons, each with a popover
  beside it, one at a time, a tap elsewhere or Esc closes it, placed so it
  ends above the timeline (a tall one moves up and scrolls only on a short
  screen); a bottom sheet under 640 px.
  - Cámara: Acercar, Alejar, Ver todo (0), Pantalla completa (F), Cine (C),
    Caminar, «Tomar la cámara» while a story films.
  - Capas: Territorios (T), Lugares, Rutas de los viajes, ¿Qué es esto? (Q),
    Personas, Animación. Lugares, Rutas and Personas are session-only (not
    saved). Personas (2026-12-11) filters the copies sent to the model layer
    (scene.ts `setPeople`, a marked hook): moving people and animals go,
    a story's stay; the countryside's crews stop being chosen.
  - Hora y clima: the hour slider, presets, «El tiempo pasa»; a marked slot
    for WeatherControls (row 50).
  - Sonido: Narrador, Música, Sonidos del lugar (ambience.ts follows the
    games' sound-effects setting).
  - Ajustes: the Gráficos panel and «Sobre este mapa» (the sources).
- **Timeline** (Timeline.tsx): one line (back, play, next, the year, the
  era chips on wide screens, the slider, Hoy). Hovered, focused, dragged or
  tapped it opens: what happens now above, a tick per event and the scale's
  years (only those that fit) below, the eras on narrow screens. In full
  screen it slides away after 3.5 s without a touch, move or key.
- **Context menu** (ContextMenu.tsx): right click without dragging (a right
  drag still turns the map) or a 650 ms long press (longer than
  inspect.ts's 600 ms tap, so lifting the finger doesn't open a card too):
  «¿Qué es esto?» (the card of what is there, or the names of everything in
  view), «Caminar aquí», «Historias de <place>» (the nearest place standing
  that year, within ~25 km; «Qué pasó en <place>» when no story passes),
  «Ver en la genealogía» when what is there links to a person. Off while
  walking, filming in Cine and in Hoy. The fixed «¿Qué es esto?» button is
  gone; its names are in Capas, the menu and Q, and the legend has «Quitar
  nombres».
- **Scene APIs** added for it (UI only): `scene.groundPoint(x, y)` (a ray
  marched over the height field), `scene.walk(true, { lat, lon })`,
  `inspect.peekAt(x, y)` and `inspect.tapAt(x, y)`.
- **Profiler**: BibleMap moves its `<pre>` out of the stage into a slot
  under the toolbar (10 px type), hidden while a popover is open, so it is
  never under or over a panel.
- **Keys**: ← → and space always (their buttons are on the timeline or the
  story card); + − 0 F C T Q H whenever the map shows (their buttons are one
  tap away in a popover or the bar); Esc closes one thing, nearest first:
  the menu, a popover, Historias, (walking: the scene's own), the shots, the
  Inspector's card, the place, the names, the story. BibleMap owns all the
  keys; the Inspector no longer listens, so one Esc never closes two things.
- **iPad**: every control 44 px, the bar and toolbar fit 820 px upright;
  Historias is a sheet there; a long press opens the menu; the stage turns
  off the iOS callout and text selection.

## The UI's open items (2026-12-23)

- **`content-visibility: auto`** on the rows of «Historias» and of a place
  card's events (`.row` in map.module.css). The closed panels needed nothing:
  React takes them out of the page. Looks the same. The gain is small with
  14 stories (the open list's style and layout: 0.2 ms before, 0.1 ms after)
  and grows with the list. Only where `overflow-clip-margin` exists, or the
  containment would cut the focus ring.
- **Real durations in «Historias»** («10 pasos · 2:30 min»). A step lasts as
  long as the longer of its scene and the narrator's reading, as BibleMap
  plays it. The scenes' lengths are in storyTimes.ts (no three.js), read by
  the scenes themselves and by stories.ts, so they cannot drift apart. The
  recordings' lengths are in `src/data/narration-seconds.json`, made by
  `node scripts/narration-seconds.mjs` after recording map lines (it counts
  the MP3 frames; `check:mapa` says when it is out of date). With the
  narrator off, the reading time counts instead, so the durations change
  with that switch.
  A line not recorded yet is read by the browser's voice: its length is
  estimated (1.5 s + 1 s for every 12 letters) and the duration shows "≈".
  Played against shown on this PC: the nine recorded stories within 4 s
  (Creación 148/150 s, Gabaón 106/105, Babilonia 141/140); the five with
  lines to record within 5 s (Jesús 296/300, Pablo 1 80/85).
- **A glow on what is picked** (webgpu/pickGlow.ts), instead of the box. The
  picked copy alone is drawn into a small mask with its own model and pose
  (or a great building's own shape, or a pool's box), and a card in the scene
  paints from it an amber line round the silhouette, fading outward, with a
  rim light inside. Faint (25%) through what stands in front. Its shaders
  are compiled off the frame. Cost at Jerusalén: 0.1-0.2 ms of CPU, GPU 0.7
  ms a frame against 0.65, no frame over 24 ms on picking; the first card of
  a person still takes ~90 ms, as it did before (the page's own work).
  **Fixed after the merge (2026-12-22):** with the snow on roofs
  (weather.md), tapping anything made every house leave the picture while
  it stayed picked. The houses' material read three's `normalWorldGeometry`,
  and the glow's mask draw in the same frame broke it (why, inside three
  0.187, was not found; the mask with a plain material did not). The roofs,
  plants and stones now read a value of our own (`varying(normalLocal.y)`,
  materials.ts and cover.ts). Don't use `normalWorldGeometry` in a material
  drawn through webgpu/models.ts. Checked: a house and a person picked with
  the houses standing, roofs white in snow.
- **Tags on the places of work** (inspect.ts `workTargets`): the threshing
  floor (Era), lime kiln (Horno de cal), potter's yard (Taller de alfarero)
  and fishing boats, always on and tappable, the nearest two of each within
  400 m. landmarks.json gained the kiln and the potter's yard.
- **The ground answers in «¿Qué es esto?»**: a tap or the pointer where
  nothing stands reads the territory there from the id textures, with
  "Territorios" off too. With the names on, every copy with a name can be
  tapped, not only the labelled few, so a house is never taken for its land
  (1.2 ms a pick at Jerusalén).
- **Territories on in the stories told across borders**: Jesús and Pablo's
  four (stories.ts `TERRITORY_STORIES`), not in Cine. T or Capas still
  decide. The others play in one land or before any borders.
- **Cine's React work**: it was not React's own. Opening a story ran the
  scene's setYear, camp and people inside one React task, and each handed the
  ~175,000 copies over to the models by itself. Now a change only asks for a
  new list and the next frame makes one (scene.ts `changeModels`). Longest
  React task on the GTX 1080 Ti: opening a story 37 ms -> 22, going to a step
  54 -> 21; turning Cine on or off 1-3 ms. The long frames left there (60 ms
  on, none to 80 off) are the frame's own drawing. `--hitch cine`: 117 ms
  before; the longest is a drawn frame, so it stays about that.
- **Offline save, tested end to end** on the production build in an isolated
  Chrome (wrangler on the build, «Guardar el estudio» pressed, the server then
  stopped): 1,819 files in 12 s from this PC, none failed. Without a server
  /estudio/mapa loads whole (Jerusalén with its towns' worker, a Gabaón step,
  Creación, a storm: no missing file), the narrator's files come from the
  saved copy, and /estudio/genealogia and the home page's links work (Next
  logs one failed RSC fetch and opens the page the plain way). Every chunk
  the map or the genealogy names was saved, the code split's and trees.ts's
  among them; the 12 not saved are the games' and the model workbench's.
  Nothing to fix. Not tested on Safari.
- **The model workbench draws with WebGPU**: `viewer.ts` uses the map's
  renderer (`createRenderer`) and materials (`standardNodeMaterial`,
  `masonryNodeMaterial`), so houses show their stone and plaster there, and
  `viewerAnimation.ts` poses a person in TSL from the same bone texture as
  the map, from a frame worked out on the CPU (any clip, paused or sought).
  Every one of the 266 entries drew (62 with clips) with no error; looked at:
  a walk, a fall held at its end, a Mixamo person, terebinth-0, a coded and a
  Meshy house, the test wall broken, the handles, the box, wireframe and the
  three levels. Its light is still the workbench's own (one sun and a room's
  reflections), not the map's sky. Without WebGPU it shows a message.
- **The territories' names with "Territorios" on** (sceneLabels.ts), after a
  fresh eye couldn't read them in Jesús's story: 1.4x larger, not faded near
  the ground, placed before the towns that aren't in the story (a little up
  or down to clear those that are), and only whole. When a territory's own
  spot is out of view, its name stands by the middle of the view, unless
  another territory is within 30 km. That last rule is for a fault in the
  data, not fixed here: the traced border puts Antioquía de Pisidia 15 km
  inside Asia (and Derbe in Antíoco's kingdom), while the study note on
  Hechos 13:14 and our own card for Galacia say Galacia. (Both lines fixed on
  2026-12-22, `plans/research/borders.md`; the 30 km rule stays.) Turning the view: p95 17.4 ms a frame, as before.

- **Approximate years on the cards (2026-12-22).** `whenText`, `whenNote` and
  `isApprox` (atlas.mjs) say an event's date for the place card, the story
  player, the Inspector and the review doc: "hacia X", or "entre X y Y" for
  an event with a `span`. The place card adds "año aproximado", and it and the
  story player show the note under the text unless it only repeats the date.
  On the timeline an approximate year is a short, pale tick, with a thin line
  over its span. Looked at in WebGPU Chrome: the cards of Tabor, Belén and
  Rabá, the open timeline, `?persona=debora-2`, two stories.
- **Names, tags and cards (2026-12-23).**
  - *A card closes when what it shows leaves the map* (`checkOpen` in
    `inspect.ts`): asked when the year or the story's people change, and when
    the camera is 50 km away from it (or twice as far as a wide view looks). A territory is judged at once; a building or a person once the
    year's towns stand, or as soon as the view is 50 km away from it. A place's
    card closes when the timeline leaves the place's years.
  - *Which name wins.* The names of the map (`sceneLabels.ts`) keep their spot;
    a building's or person's tag in the way goes up over them, at most 80 px,
    or leaves (what was tapped stays; a story's people stack, two or three of
    them). A tag stands over the far edge of what it names. A
    town is named only if its dot can be seen, and a name with no pill (seas,
    lands, territories) keeps off every dot, moving a little if it must.
    Within 30 km a region's name gives way to its towns'. A land is named
    once: the territory's name, the land's or the place's, in that order. With
    "Territorios" on, a joint name («Iturea y Traconítide») still stands beside
    its parts' own.
  - *A territory's card* lights its shape without "Territorios" on too
    (`emph` in `ground.ts` was multiplied by the layer's strength), and
    «Ver todo el territorio» frames it.
  - *Timeline on a phone*: the slider has a line of its own.
  - *Notes* on the place and story cards: smaller, paler, behind a thin line;
    the event's text is in the full ink.
  - *Search by other names*: `aka` in `places.json` (78 names in 63 places,
    each from a Perspicacia article or the TNM; Amman and Zerin are written
    without the marks the article has, so they can be typed); `check:mapa` refuses one
    that is another place's name (Rabá's Filadelfia).
  - `npm run serve` starts wrangler again when `out/` is rebuilt.
  - *Cost*: `labels` and `inspect` were measured while turning, old and new
    builds in turn, with five agents on this PC. The runs differ among
    themselves more than the builds do (medians: Jerusalén 30 E.C. from 1 km,
    `labels` 0.2-3.1 ms before, 0.2-0.3 after; the Mediterranean 0.3-3.7
    before, 0.3-8 after), so nothing can be said yet: measure again on a
    quiet PC.
- **Read from a sofa (2026-12-23).**
  - *Sizes follow the window's shorter side*: names about 21 px on a 1080p TV,
    16 on a tablet, 14 on a phone (12-13 everywhere before). The map page's
    root font grows too (`max(100%, 1.95vmin)`), so every card and panel does.
  - *Fewer names, none over what matters.* A name goes above its dot, with air
    round it; a place where nothing has happened yet hides at most three dots.
    In a story the place's name goes under its dot and the people's tags up
    from it, in the order the step names them, and other names make room.
  - *A territory's name* pushed off its spot goes only over its own land, and
    aside when its middle is under a card (Macedonia, in «El hombre de
    Macedonia»). With no room it isn't shown.
  - *A card never covers its place*: the camera puts the place in the part of
    the screen the card leaves free, and keeps it there. A long card fades at
    the bottom while there is more to scroll to; its title stays.
  - *Tablet*: the eras have a row of their own; the slider went from about
    150 px to 790 (1180 px wide).
  - *With the search open on a phone* «Hoy» is there and the eras come with
    one touch of the year's line, up to 640 px wide.
  - *Workbench*: models under the map's own sky, with one slider for the hour.
  - *Found on a first walk through the map*: coming back from the genealogy, a
    map left close down drew snow on every land above some 400 m (its module
    kept the last relief: `fieldMeters`) and one left in a year with borders
    kept them; on a phone «Tomar la cámara» lay over «Siguiente paso».
  - *Cost* (`labels`, ms a frame, still views, old and new builds not in turn,
    on a PC shared by five agents): tablet, Israel 0.21 to 0.46, Tabor 0.15 to
    0.36, a story 0.17 to 0.38; phone 0.18 to 0.31 at most. `inspect` stays
    under 0.2.
- **Wave 6 (2026-12-23): names, cards and the timeline.**
  - *Timeline*: the eras have a row of their own at every size but phones and
    low windows (22-24 px high on a TV); «Historias» ends above it.
  - *Cards*: notes and verses one step larger from 1400 px wide (21 px on a
    TV), and the people's buttons before the note, 36 px high at least. The
    toolbar lies across the top from 1400 px, so the Tabor card is read whole
    on a TV (it took 619 px and had 461).
  - *Names*: a land or river that fills the view is placed after the first
    3-8 towns; from 80 km the dots with no name keep 64 px apart (36 where
    something has happened). A people with no borders moves off the water.
  - *Routes*: outside a story each line carries its story's name, and a tap
    opens it. three took the pass's height for the canvas's, so on a phone a
    line of 2 came out some 6 px wide.
  - *Names by year*: Abrán, Sarái (to 1919 a.E.C.) and Saulo (to 47 E.C.);
    Silas alone. A table in `people.ts`.
  - *The second opening's GPU errors*: three's shared copy of the frame
    outlives the renderer, and a compile outlives the map. Reproduced (93
    errors in four returns; 136 in a control build of main), then none in 16.
  - *Cost*, counts at the same cameras on a TV, before and after: Israel 30
    E.C. 110 quads to 83 and 37 bare dots to 13; Jerusalén from 120 km 96 to
    90; the Mediterranean 153 to 105; the tribes 100 to 85; the peoples 44 to
    40. Atlas 1,446 rows of 2,048 at most before, 1,498 after (1,790 after ten views at one size). Not timed.

## The interface's leftover faults (2026-12-23, wave 8)

Measured on the GTX 1080 Ti with two other agents on the card.

- **The second opening in a page was dark** (2 of 2 before; three openings
  alike after). Not the masonry atlas: the sky's light map was empty. The
  sky dome's pipeline comes later than the first frame, so the cube map the
  light is blurred from was drawn without the dome, and on a second opening
  nothing asked for it again (the hour moved by hand healed it). `sky.ts`
  now draws it again until nothing was left out; `asyncPipelines.ts` says
  when something was. Render passes a frame at rest afterwards: 38 and 51 on
  a first opening, 39 and 37 on a second, 36 with `?pipelines=frame` (the
  card was busy). The first opening is no slower: Jerusalén at 1 km settled
  in 40.6, 46.4 and 44.4 s before and 42.4, 41.7 and 43.4 s after, in turns
  (`bench:mapa --against`). A second opening's wait was not compared so.
- **The KTX2 loader's workers** end with the scene (`gltf.ts`
  `releaseLoader`): 7 live workers on every opening, 9 on the second before;
  three's "Multiple active KTX2 loaders" is gone.
- **A voyage names those aboard.** By sea only the ship is drawn, so nobody
  carried the tags; now they stand over the ship and a tap opens the card.
- **Saulo until Pafos** (Hechos 13:9): `people.ts` `NAMED_BEFORE` can name
  the event of the change, for a name that changes within a year.
- **«Judea»** tries points inside Judea first (`sceneLabels.ts`
  `LAND_SPOTS`); the JW map prints it by the north edge.
- **A step ended with its travellers under the card** when frames were slow:
  found while opening Pablo's step 6 on a busy card (no tags in 4 of 11
  openings, all the slow ones). The camera followed by the frame, not by the
  time, and a freeze as long as the voyage left no frame to follow in.
  `scene.ts` `follow` goes by the clock, and `arrived` brings a view that
  fell behind. After: tags in 4 of 4 fresh openings (two of them slow), 2 of
  2 with the page frozen for 9 s, 2 of 2 at 9 frames a second.
  Tried on Pablo's second journey only (steps 2 and 6), though every step
  with travellers ends this way. Watched later the same day on Abrahán's step 2
  (not played, a regional view) and six steps of Pablo's first journey, played, a
  picture a second: it lands by them, no jump seen. The PC was idle, so the
  catch-up itself was not put to work there.

## Touching the map (2026-12-24, wave 9)

- **A place's dot and name are finger-sized on touch** (`sceneLabels.ts`
  `touchAt`): 44 px across, as the buttons are. The reach of two places can
  overlap; the nearest wins. A near miss gives way to a name right under the
  finger and to a person, a tag or a building right there, if it is near
  enough to be named (`inspect.ts` `standsAt`), and comes before the land.
  A mouse or a pencil still has to be on the dot. Real touches at 402×874
  (`?memoria=baja`) and 1180×820, in Galilea and round Jerusalén from 20, 8
  and 3 km (Jerusalén, Gólgota, Getsemaní and the Monte de los Olivos in
  view): 0 to 20 px off a dot opened the nearest place every time, 32 px off
  opened one only where another's name or dot was within reach. From 500 m a
  finger 13 px off Jerusalén's dot opens the temple's Barrera, which stands
  there; from 800 m and up, Jerusalén, where a mouse opens the building.
- **A person touched in a filmed shot opens their card on a phone.** What a
  tap chooses was read when the finger lifted. The shot gives the camera back
  when the finger lands, so a tenth of a second later the person was
  kilometres away; a quick mouse click got there in time. Now it is read when
  the finger lands (`inspect.ts` and `sceneLabels.ts`, while `cinema.owns`;
  `cinema.ts` untouched). Amalec: 0 of 3 before on a phone, after it 4 of 4 on
  a phone, 4 of 4 on a tablet and 4 of 4 with the mouse, held or not.
- **A card that opened under the finger closed itself.** The browser follows a
  touch with a click of its own, on whatever is there by then; where the new
  card's «Cerrar» fell under the finger it took that click. On a phone the
  Pórtico Real's card closed as it opened, 5 of 5, in the build before too.
  `inspect.ts` `onTouchEnd` stops that click after a tap that chose something.
- **The owner's call: what one touch does while a shot is on the screen.** As
  it is, any touch ends the shot. Three choices:
  1. *Go back, as now.* The camera flies to where the user was before the
     story, often the whole region (664 km up at Amalec). It costs nothing to
     keep, and nobody is left standing somewhere odd; but a tap by mistake
     loses the scene, and the way back is to leave the step and return.
  2. *Stay where the shot was.* The user can look round the scene from there.
     The code has this mode already (`release("inPlace")`, used when a story
     ends), so it is small. It costs the shots that follow (the scene plays
     on without them), a small jump when the shot was lower or closer than the
     map's own camera may go, and flying out by hand afterwards.
  3. *A tap on a person opens their card and the film goes on; only a drag or
     a pinch takes the camera.* The kindest to a tap by mistake, and the card
     is read beside its person. It costs the most work: a touch must be told
     from a drag before the camera is let go, the card has to leave the person
     in view on a phone (it takes up to 45 % of the height), and a tap would
     no longer be a way out («Tomar la cámara» and Esc stay).
  2 and 3 go together well: a tap opens the card, a drag starts from where the
  shot stood.
- **«¿Qué es esto?» on open land** already said whose land it is (since
  2026-12-22, "The ground answers" above). Tried with real taps: Judea and
  Galilea at 30 E.C., Judá in 1100 a.E.C. At 30 E.C. the card near Belén says
  «Judea, Samaria e Idumea»: the source map draws the three as one land, with
  no line between them, so the map can't tell them apart.
- **The names cost half as much over a wide view.** Wave 6 gave the lands and
  rivers that fill the view their turn before the lesser towns, and each spot
  tried for a name went through every place to see whose dots it would cover;
  each route's line was projected whole every frame too, and whether a name
  shows was read back from the page's button. Now a name asks only of the dots
  in the 64 px squares under it (`someDot`), the lines are projected when a
  name looks for its spot, and the button is only written to
  (`LabelAnchor.setNamed`). The rules are the same. The profiler's `labels`,
  build before and after in turns, two pairs (no other program on the card,
  but the processor 27-49 % busy, so the bench calls them noisy): the Mediterranean 0.64 to 0.28 and 0.59 to 0.27 ms, Jerusalén from
  1 km 0.15 to 0.10 and 0.14 to 0.09. The whole frame over the sea: 3.6 to 2.8
  and 3.5 to 2.9 ms. A CPU profile of the same view says the same: 0.85 to
  0.43 ms a frame in `placeLabels`. Names shown at 24 views (three sizes): the same but for a
  few lesser towns and one route in 4, and the build before differs from
  itself as much between two openings (which name wins a tight spot depends on
  where the names were on the way there).

### Search and timeline, December 29

The button «Suceso siguiente» now includes the selected year when no event
has been visited yet. A change of event is state in its own right so three
events with both place and year in common can advance during playback.
The current event in the place card gets a violet inset ring,
`aria-current="step"` and a scroll within that card. In the muted
`wave22-eras.mp4`, choosing «Diluvio» then pressing Next four times
visits «El arca toca tierra», «La paloma y la hoja de olivo» and «El
arcoíris» at 2369 a.E.C., then «Nace Abrán» at 2018 a.E.C.

A search for something in the current area used to pull the camera all
the way out to 450 km. It now closes the distance by 35%, keeping the
current detail if already closer than 2 km. Longer flights leave space
for the region. In `wave20-search.mp4`, Belén went from 20 to 13 km,
Jerusalén to 8.45 km and Roma to 450 km. The last one shows the atlas
edge beside Italy. These distances are a design choice for review.

## Shared settings controls, December 29

`ChoiceButtons` in `mapUi.tsx` now renders graphics and weather options.
Each choice carries its typed value and display label. The graphics panel
reads the live scene's capabilities on selection. Its small FPS component
subscribes via `useInterval` and gets the formatted reading from the
profiler through `sceneApi.ts`. This removes a dependency on the first
`pre` element in the page. The people index is also usable independently
of React, with the subscription hook in `usePeople.ts`.

In the muted production recording `bench/results/cleanup-controls.mp4`,
the profiler appeared in Ajustes. The browser counted 16 groups with 39
buttons and one pressed in each. Turning Clima off disabled all three
precipitation choices. Turned it back on, chose Tormenta under Hora y
clima, then opened Abrahán and moved from Ur to Canaán. No page errors.
The recording used a fresh profile with storage writes disabled.

## Map page and model viewer, December 29

The page delegates scene lifetime, viewport, layers, timeline, menus and
playback to hooks. The place card and toolbar own their rendering.
Advancing the hour now redraws the toolbar independently. Changing
Narrador while playing starts the reading timer for the new mode so
playback cannot wait on a cancelled utterance. All checks were muted.

Compared with the original functions in memory, 6,448 event movements,
1,796 summaries and 552 framing decisions matched (184 stops at widths
395, 640 and 1366). In a production build six toggles of Lugares previously
called setMarkers, setYear and setToday six times each. Now there are six
marker updates, zero year changes and zero calls to setToday. Moving
from 30 to 31 then calls setYear and setRoutes once.

Local recordings in `bench/results/` include `refactor-controls.mp4`
(Ajustes, 16 rows, 39 buttons, Clima, Tormenta and Abrahán) and
`refactor-nav.mp4` (low memory, fullscreen, zoom, opening the menu in
Jerusalén, walking, the three Ararat events in 2369 a.E.C., and Flood
step 6). On leaving the landing shot the camera returned to 15 world
units. No browser or frame task errors.

The model viewer and map now use the same renderer lifetime. Two
simultaneous requests for the same cached model in single-model mode
produced two copies before and one after. Additions to a multi-model
scene can still finish together. Navigating back via the map link
released the device before and after, but previously left the old
viewer in window.visor. Now the reference is gone. Recheck the two
pages together after a build with `node scripts/bench-map/ui.mjs`.
