# Working while the owner is away (from 2026-12-30)

A session that starts or wakes up reads this file first, then does the first
step not ticked. The log at the end says where things stand.

**What the owner asked** (2026-12-30, evening, right after approving the
deploy of `59a3bac3`): "I'll go out of the city for a few days, so I need you
to plan a multi-day strategy to keep working without my input. Keep iterating
on improvements and closing the remaining roadmap items."

## Rules

- **Nobody will answer.** Decide, write the decision down here, go on. Never
  start something that waits for an answer.
- **No paid recording.** The recording hook asks the owner each time, and
  would stop the work until they are back. So: no real `voice`, `sfx` or
  `music` run, and no way round the hook. Recorded texts don't change. New
  spoken texts are avoided; if one is needed, its dry run goes in the log.
- **Commit to `main` and push** after each finished piece (standing
  permission). **Deploy only if the owner said so for these days**: see "Owner's
  answers" below. If it is empty, nothing is deployed.
- `.env`, the untracked files, the old worktrees and the owner's Chrome and
  `localhost:3000` are left alone.
- One browser or speed test at a time. Speed tests run with no agent working.
- Before graphics work, look whether the owner's games or another program use
  the card (`nvidia-smi`).
- Agents: at most three at once, each in its own worktree with its own files,
  about two hours, one round of fixes ([brief](estudio/agent-brief.md)). The
  main session reads the change, runs the checks, looks at the pictures and
  merges. An agent's report is not proof.
- Every visible change gets a before-and-after picture in
  `bench/results/<topic>-<date>/`.
- Bible facts and looks come from the JW library with their source; what is
  ours is said to be ours.

## Order of work

Ranked by what someone looking at the map or playing would notice, that needs
no new model, no paid credit and no choice of the owner's.

### 1. Measure while the PC is quiet

- [x] Jerusalén's street, Rabá's and Babilonia: are the slowest frames worse
  since the last deploy? No (see the log).
- [x] The other rows of [open work](estudio/open-map-work.md) marked "time
  again on a quiet PC".

### 2. Faults people can see

- [x] Stories: the Carmelo's fire and trench, the ropes at Cauda, flames
  against a bright sky, stacked jars that read as brick towers, Amalec's lines
  that stand rather than fight, rain rings on decks, things gone for a
  moment as they change level of detail.
- [x] The faults listed as "to confirm in a playing clip": film them, then cure
  or strike them out.
- [x] Towns: the market's awning on Rabá's crossing, a town left on another
  ground than the one drawn (look again), doors missing on the streets of
  Mesopotamia and Egipto.

### 3. The games, which are what the group plays

- [x] Countdowns that keep true time when the page stalls (Trivia, Rosco,
  ¿Quién soy?), with tests.
- [x] Pause by itself when the page is hidden; the host resumes.
- [x] An offline update that fails half way must not lose the saved copy.
- [x] Go on with an interrupted game after a reload, answers hidden.

The rules, points and look of each game stay as they are.

### 4. Great places still missing

- [x] Éfeso's colonnaded street to its harbour (on the grid since the second round).
- [x] Roma's quarter of the rich on its hills.
- [x] Damasco's calle Recta.
- [x] Nínive's circuit with its gates and moat, if the sources give enough.
- [x] The packed ruins of Jerusalén after 607.

### 5. Smoothness

- [x] The long frames when a story opens or changes step.
- [x] Storms at 4K; the shade under the temple's porticoes made cheaper; the
  far shore drawn twice in the water's mirror. (Measured; none worth a change: see the log.)
- [x] Light and ground: far hills too bright on one side, houses shaded by the
  houses beside them, the sun near the horizon. (To be timed: see the log.)

### 6. Fresh eyes

- [x] Agents who haven't seen the code look at pictures of every story and of
  the main towns by era, and rank what looks wrong. The worst are cured, then
  looked at once more. At most two rounds.

### 7. Close

- [x] The full set of checks, a build, a last speed comparison against
  `59a3bac3`, the plans up to date, and a report for the owner with pictures.

**When to stop:** when what is left is only what nobody would notice, or what
waits for the owner. The list must not be filled again with polish.

## Not attempted

- What needs new 3D models (bucket C): lifelike oxen and flocks, more peoples,
  better houses, Belsasar, Daniel, Greek soldiers.
- What needs the owner (bucket D): the iPhone, the iPads and the Mac; listening
  to the music and the three new sounds; the review of dates and staging; what
  a touch does in a filmed shot; new game modes, host mode, tournaments.
- Anything with a new service, account or cost, or a change to the published
  site's address or hosting.

## Owner's answers

(None yet about deploying in these days.)

## Log

- **2026-12-30, 22:00.** Live is `59a3bac3` (main at 3571bd07): its pages were
  compared with the build, and Éfeso was flown to on the live site. To go back:
  `9eaf6ad8`. The plan written; the first speed comparison started.
- **2026-12-30, 22:30.** `59a3bac3` less `9eaf6ad8`, 4K, pairs in turns: 95th
  percentile in Jerusalén's street -1.5, -1.7, +7.5 ms; at Rabá -0.1, +0.3,
  +0.1; in Babilonia +6.9 (disturbed) and +0.6. The card's time is the same
  within 0.7 ms. The earlier worse figures were other programs. What disturbs
  the tests is the sibling project Nielo compiling (`rustc`), now and then: not
  ours to stop, so look for it before trusting a number.
- **2026-12-30, 22:35.** First round of agents: story faults, town faults, the
  games' countdowns.
- **2026-12-31, night.** Merged and pushed, not deployed: the filmed stories'
  faults (the Carmelo's fire and trench, flames against the sky, the bush,
  Cauda's ropes, Amalec's ranks, jars, a hillside the camera cut away; pictures in
  `bench/results/historias-1231/`) and the games' countdowns and automatic pause
  (a 2 s stall gave 2 s free in all three games; now none). Left from the
  stories: the pillar of fire of `exodo` 8 is two hard-edged cylinders. Not
  tried: the pause on an iPad with a real lock or AirPlay.
- Started: the offline update and interrupted games; a fresh viewer over every
  story. The town agent is still at work.
- **2026-12-31, after midnight.** Towns merged (b40942de) and pushed, not
  deployed: no awning on a crossing in any town, street doors in Mesopotamia and
  Egipto (Babilonia 20 to 78 % of the houses, Menfis 36 to 90 %), Éfeso's street
  to the harbour; no town found off its ground in 40 readings. Pictures in
  `bench/results/ciudades-1231/`. The seven story steps looked at in those towns
  are as they were. Under way: Éfeso's street on the grid, Damasco's calle Recta,
  Roma's rich quarter, Jerusalén's ruins; the offline update and interrupted
  games; the fresh viewer.
- **2026-12-31, 02:45.** Merged, not deployed: an offline update that takes the
  saved copy's place only when whole, and games that go on after a reload or a
  crash. Tried on a device that had saved the live version: offline it went on
  with the old copy, offered "Actualizar los juegos (10 archivos nuevos)", took
  no recording again, and then played the new one offline. (The benchmarks'
  Chrome makes `localStorage.setItem` do nothing: put it back, or the button
  reads as if nothing had been saved.) Not tried: Safari, an iPad, the real
  Cloudflare. Merged too: Éfeso's street on the grid, Damasco's calle Recta,
  Roma's rich quarter (faint from 1 km), Jerusalén's ruins of 607 to 455.
- **2026-12-31, morning.** The merged towns looked at: nothing off its ground at
  Éfeso 55, Damasco 34, Roma 60, Jerusalén -606, -460 and 30. The fresh viewer's
  list is in, and the main session agrees with it. First half, with an agent:
  `jesus` 18 (the entry in Jerusalén shows nobody), `exodo` 8, `jesus` 1, `exodo`
  23, `jesus` 0, `jesus` 13 and `exodo` 1 (hidden by the card), `creacion` 8, 9.
  Second half, next (steps count from 0): `pablo-roma` 6 (a dark mass fills
  the picture at 6-8 s), `elias` 4 (the ground, not the cloud; the cloud a flat
  blob), `gabaon` 5 (a bare faceted cave, nobody seen), `babilonia-539` 1 (the
  river a ruler-straight strip, no men), `sodoma` 1 (the cloak stretched up to
  the staff), `elias` 0 (crude ravens), `samuel` 0 (white patches through the
  coat), `gabaon` 3 (hail over empty hills), `elias` 5 (Elías a speck, horses
  cut off), `pablo-3` 6-8 (islands cut in two colours). `babilonia-539` 6 shows
  no Darío: it needs a model, so it waits. Pictures of all, until the PC
  cleans up: the session's scratchpad, `viewer/`. Also at work: Nínive, light.
- **2026-12-31, midday.** Nínive merged, not deployed: from Senaquerib (732) the
  12 km circuit, 15 gates, moat and Tigris, its fields inside; burned where it
  stood after 632; a bank of earth from 400. Jonás's town is as it was. The year
  732 and the outline (OpenStreetMap's line of the remains) are ours:
  `plans/research/ninive.md`. The siege bank of `jerusalen-607` had NaN corners:
  cured. Started: the second half of the story faults. Still at work: the first
  half, and light.
- **2026-12-31, afternoon.** Light merged, not deployed: the ground outside the
  land of Israel's tiles had no shadow at all with the shadow maps on (zero
  normals in its batches), cured; lanes darker at the foot of their walls; houses
  and people shaded without the maps too; a twilight in place of a black sky at
  sunset. The far hills had been cured before. Pictures in
  `bench/results/luz-1231/`. **Owed:** time Jerusalén's street and Babilonia's at
  4K on a quiet PC, the build before (b72d2a16) first in each pair: the agent's
  pairs gave +1 ms in the street, its GPU probe none. If it is real, find it or
  make it cheaper; `terrainBatch.ts` can be judged alone. Nínive looked at in the
  merged build: nothing off its ground, the stories near it as they were.
- **2026-12-31, evening.** The look after the light merge found a fault the
  checks could not: Jacob, Getsemaní's trees and the far hills shone at night.
  First guess (the blurred sky drawn from a day's sky) was wrong, and a build
  proved it. Cause: the twilight took away the night sky's own faint glow, and
  the stories' light at night (`setStoryFill`) is a share of it. Now only the
  sun's part of the sky fades (`sky.ts` `skyColor`, `webgpu/sky.ts` `daySky`).
  Five night and dusk steps match the build before the light, maps on and off
  (`bench/results/luz-1231/noche-arreglada.jpg`); the new sunset is kept.
- **2026-12-31, evening.** First half of the story faults merged, not deployed:
  `jesus` 0, 1, 13, 18, `exodo` 1, 8, 23, `creacion` 8, 9 (what is told and what
  is ours: `plans/estudio/stories.md`). Looked at in the merged build with
  shadow maps: right, and `jesus` 16 and `exodo` 9 beside them as they were;
  Jerusalén and Belén 30 E.C. with nothing off its ground. Over their share of
  draws: `creacion` 8 and 9, for the near camera; to be timed with the rest.
  Seen: the townswoman's mantle has a dark blot on its back (her model).
- **2026-12-31, night.** Second half of the story faults merged, not deployed:
  `pablo-roma` 6 (at sea the camera rides over the moving crests, in every
  scene), `elias` 0, 4, 5, `gabaon` 3, 5, `babilonia-539` 1, `pablo-3` 6–8, and
  the cloaks of Abrahán, Moisés and Samuel. All checks at 0; 13 steps looked at
  in the merged build with shadow maps, `exodo` 8 too; Babilonia -539 and
  Maquedá with nothing off its ground.
- **2026-12-31, night.** Fresh eyes on 20 towns: 20 faults. The worst is ours and
  is live since 59a3bac3: past 2.5 km the shapes `yard`, `court` and `tiled`
  were not drawn. They were only yards once; since the towns were built denser
  they are most of the houses, so a town was bare ground with dots. Being cured
  in `towns.ts` (`setFocus`). The rest went to three agents: great buildings;
  streets and people; sites, waters and house models.
  **For the owner:** in `gabaon` 2 and 4 some Amorites fall while they flee, as
  the story was first planned; left as it is unless the owner wants otherwise.
- **2026-12-31, night.** Towns whole from afar: the houses drawn as far as the
  towns' blocks reach (30 km). Antioquía from 2.7 km goes from bare ground to a
  city of red roofs; Babilonia shows its streets. **Owed:** its time at 4K from
  2.7, 6 and 12 km over Babilonia and Jerusalén. Seen: past about 2 km some
  houses turn nearly black among the rest (being measured, by model).
- **2026-12-31, night.** The dark dots in the towns from 2-3 km are the imported
  (Meshy) houses, whose roofs are darker than the houses made in code: half the
  copies of `house-jud-m2` and `m0`. Two guesses were wrong and are not in the
  code: the cards' small mip levels, and the cards' shade. Given to the agent on
  the house models.
- **2026-12-31, late.** Towns' sites and houses merged, not deployed: Cesarea along
  its shore with Herodes' harbour, Roma's Tíber, forum and Circo Máximo, Ur's
  ziggurat, river and canal, Babilonia's precinct paved, Belén an open village in
  -2, long plots in Egypt and Babilonia, names over their towns, most imported
  houses replaced by those made in code, and the dark roofs lifted (Jerusalén from
  2.7 km: 166 dark roofs to 41). The look caught one fault: Abrahán's family
  stood waist-deep in wheat outside Ur; cured (`tableau.ts` `UNSOWN`). All checks
  at 0; 22 story steps in those lands looked at, the rest as they were or better.
  Left: Tiro's island city, roads that meet Ur's and Roma's rivers with no
  bridge, pale angular patches in the sea off Tiro and Cesarea (the water's
  shader), a few upper rooms with no house under them (Cesarea 2, Damasco 1).
  Belén and Nazaret from afar draw more than before: time them with the rest.
- **2026-12-31, night.** Great buildings merged, not deployed: Salomón's temple
  court paved and level, his palaces, the Antonia, the Parthenon and Betzata made
  in code, Atenas' Acrópolis on its rock, roofs on the palaces of Nínive and
  Samaria, every pool of Jerusalén with its stone edge and its water down inside.
  All checks at 0; offGround, slots and poll at 0 in Jerusalén 30 and -1000,
  Atenas, Cesarea, Ur and Babilonia; 12 story steps looked at, as they were or
  better. Left: the pools mirror no sky, the Acrópolis' rock shows its facets from
  near, Guihón's edge stands proud downhill. Five Meshy models are no longer drawn
  but still shipped (`open-map-work.md`): the owner's to decide.
- **2026-12-31, night.** Streets and people merged, not deployed: nobody stands inside
  another (Éfeso 43.9 pairs to 1.1), windows no longer flicker, no brick courses on
  jars, fruit and cloth, six people's models mended and their dyes cleaned, no
  white specks on the ground near the viewer, ground and walls in one night light
  with a few lamps. Told stories keep their own light. All checks at 0; offGround,
  slots and poll at 0 in six towns; 13 story steps as they were. Left: the Greek
  man's cloak, sitting poses, far levels' small holes, about one pair in Damasco at
  one point, few lamps in small towns. The three branches of this round are in.
- **2026-12-31, later.** Timed at 4K in turns, `59a3bac3` against this day's main (no
  agent working): the card takes +1.2 ms at Jerusalén 1 km, +1.4 in Babilonia,
  +0.9 in the courts of -1000, +0.8 in the storm, -0.3 in Roma, of 14 to 18. Each
  build in between timed: the light +0.3 to +0.6 (the ground outside Israel's tiles
  now has shade; it had none by a fault), the sites +0.3 in Babilonia, the great
  buildings +0.5 in Jerusalén (cause not found; not the pools nor the paving), the
  streets +0.7 to +1.0, half of it the cure of the white specks. Switched off one
  by one, the crowd's neighbours, night walls, lamps, flat windows, pools and the
  houses' sun shade cost nothing that shows; the lanes' sky 0.1 to 0.2. The ground
  now gives each pixel one position, not two (some 0.1 back; no specks in five
  views, shade maps on and off). Accepted: what is left is shade and cured faults.
- Long frames: a film opens with a frame of 230 ms (live: 150), a story with 120 and
  260 (live: 105 and 112). Being looked into.
- **2026-12-31, evening.** The long frames of stories. Causes: at a cut, the shade
  maps wrote the shaders of a dozen new things in one frame, and near water they
  did it inside the mirror, which was meant to leave them alone but did not know
  the cascades' lights (so it also drew them with the mirrored view's casters); the
  longer Éufrates was asked for its distance by every plot of field (1.3 s of the
  story). Now: 4 ms of new casters a frame, the mirror holds the cascades, the
  river's test passes over far stretches (same answers on 180,000 points, 12 times
  quicker), the walls' shade pieces and the river's banks are made in steps (46 and
  30 ms before, 16 and 11 now). Longest frame in turns, two runs each: story
  217/300 -> 133/133 ms, film 234/117 -> 100/117; no gap between pictures over
  100 ms (they were up to 249). What is left is the story's first frame (133 ms),
  spread over many small parts. Pictures of ten views as before.
- **2026-12-31, night.** Fresh eyes, first round: three viewers over the stories up
  to Pablo's journeys, the last six stories and 17 towns looked at by the main
  session. The weakest scenes went to three agents (Gabaón and Éxodo; Creación to
  Jesús; Pablo). Cured by the main session: a square in the sea round the camera
  (the near picture of the depths is shallower than the data), islands and woods
  nearly black from high up, the map's end (a white ragged border; now the
  horizon's colour, sea and land alike), snow like white lumps, a black band on
  Sinar's horizon, Babilonia's ground like snow at night, the Mar Grande named
  twice and «Imperio romano» across the sea, Sarepta's wheat green in the drought,
  and the beaches of Sidón and Bellos Puertos cut by a ruled line (their sand was
  laid on the heights of its other side). Pictures in
  `bench/results/lejos-1231/`. Malta's fire and Jerusalén's in 607 are particles:
  a still picture does not show them, no fault.
- **2026-12-31, late.** The other nine towns looked at: nothing to cure (the straight
  line east of the Jordán in 30 E.C. is the Imperio romano as its source map draws
  it, very roughly). Merged: Creación 5 to 7 and 9 filmed from near, José in his
  first two steps, Sodoma, the Moria, the entry into Jerusalén, and no crop rows
  under the people of any scene; no text changed. `jose` 0 costs 4.7 ms instead of
  2.2 (at 1200x675): it was an empty land from afar, and now costs what the other
  filmed steps do. Accepted. The light of the transfiguration, which had come out
  too faint, made stronger. Pictures in `bench/results/historias4-1231/`.
- **2026-12-31, near midnight.** Merged: seven of Pablo's steps filmed (the arrest,
  Eutico, Listra, Filipos, Corinto, Mileto, Pafos), each with its verses and what is
  our guess in `plans/estudio/stories.md`; no text changed, nothing to record. 12.6
  to 17.5 ms a frame at 4K, as Atenas. Marcos, Áquila and Priscila have labels; the
  labels say «Sergio Paulo» and «Priscila», as the texts do. Left: Filipos' prison
  (a step has one scene), Listra's temple of Zeus. Pictures in
  `bench/results/pablo-1231/`.
- **2027-01-01, early.** Merged: Gabaón 0, 1, 2, 4, 5 and Éxodo 8, 13, 17, 25 filmed
  again, and Sinaí's rock without its two-tone blotches; no text changed. They cost
  more than the old shots (4 to 26 %, table in `plans/estudio/stories.md`), for people
  now stand near the camera; `exodo` 17 takes 19 ms at 4K, within what the filmed
  steps take (the burning bush: 18 to 29, as before). Accepted. Left: Jericó's dust
  hides much of the ruins after 13 s. Pictures in `bench/results/exodo-gabaon-0101/`.
  With this the first round of fresh eyes is cured.
- **2027-01-01, before dawn.** Timed at 4K in turns, live (`59a3bac3`) against this
  day's main. The card takes +1.4 ms at Jerusalén 1 km (of 18.6), +1.3 in Babilonia,
  +1.1 in the storm, +0.8 at the lake, +0.65 over the Mediterranean, +0.2 in a story
  step; from 6 km +2.1 over Jerusalén and +1.5 over Babilonia, whose towns the live
  version leaves empty. Babilonia's slowest frames are better (p95 34.5 -> 22).
  Uncapped, Jerusalén and the storm show frames of 350 to 400 ms in both versions:
  the test's own, for held to 60 a second none passes 51 ms.
  - Step 5's second box: the water's mirror costs 0.3 ms at the lake, within the
    noise: the far shore stays in it. The storm costs what fair weather does; shade
    4.6 ms, rain, haze and clouds some 1.4 each: nothing to cut. The cheaper shade
    under the porticoes only runs with the shade maps off, which nobody has by
    default: left.
  - The bench has two new views, `jerusalen-6km` and `babilonia-6km`.
- **2027-01-01, morning.** Second and last round of fresh eyes: all 208 steps
  taken again, two viewers who have not seen the code, 30 findings. Two agents
  film the scenes that don't show their card (Old Testament; Jesús, Pablo and
  Jonás); the drawing faults were cured here:
  - A man in eight whose tunic shone pure white (`abrahan` 2, 7; `jacob` 4, 7):
    the pale of the Israelite man's cloth was listed as hair, and whitened with age.
  - The straight bands that cut Josué's soldiers at the shins (`gabaon` 1): the
    fields' terrace walls. The fields now leave free the stretches that are
    filmed there, as the plants did.
  - The sea's step off Regio: the coast stood whole in the water's mirror. The
    open sea's swell breaks it up, as a storm's waves did.
  - Babilonia snowed over by night (`babilonia-539` 5): a story puts out the
    towns' own night, and this one brought no light in its place. It keeps the
    town's (`townNight` in sky.ts). The near ground's night is a little less blue.
  - The blue smear behind Babilonia: the wide map's rivers are strokes of atlas
    blue in the photo. From low they are now the colour of far water.
  - Merged: the herd of the gerasenos (`jesus` 11, which was the plain map: a new
    scene, swine.ts) and eight scenes of Jesús, Pablo and Jonás filmed again
    (stories.md). Left: the embrace at Mileto still passes an arm through a
    shoulder (hidden by the angle), the sandbank of Malta is a plain patch, the
    Greek man's blue cloak keeps its holes (his skin and his cloak are nearly one
    colour in the model's picture). Seen once and not explained: `jesus` 11 opened
    straight on a cold page had no Jesús at second 3, and green discs on the beach.
  - Merged: twelve steps of the Old Testament that show what their card says
    (stories.md): Jerusalén burns, Ciro, Belsasar's hall and Darío, Elías bowed,
    the whole camp and the cloud, the five kings, José's last day.
  - The clothes: a rerun of dress-zones.mjs on 2026-12-31 put the colour groups of
    seventeen people in another order, and the numbers written by hand for them
    (aliases.json, MENDS) then named the wrong ones. All seventeen have their old
    groups back (the branch had cured thirteen; the Israelite man, woman and elder
    and the water carrier were left), and the script keeps whoever is in the file.
    The white tunic of this morning came from the same: its patch is gone.
  - Lidia's cream veil had a bright orange edge: what comes as far forward as the
    cheeks was kept undyed. Cured for those made from Rebeca only (MENDS `veil`).
    Débora, made from Rebeca too, was not looked at.
- **2027-01-01, close.** All checks at 0 (tsc, lint, the eight check:*), build of 4,311
  files. Nothing deployed: live is still `59a3bac3`. Last timing at 4K, live
  against this build, no agent working, GPU ms a frame: Jerusalén 1 km +0.96 of
  17.3, the open sea +0.63 of 8.8, Galilea +0.64 of 16.7, a story +0.41 of 9.8.
  - Babilonia can't be told from this run: two pairs, +1.2 and -5.8 (one on a
    loaded PC); 2026-12-31 gave +1.3. Its slowest frames are 14 ms shorter in both.
  - The storm read +2.4, but both builds go between some 125 and 245 draws from one
    run to another, and here each side was caught in another state (why it has two
    is not known). Of 2026-12-31's two pairs, the one in the same state: +1.0.
  - "Jerusalén's street" had not been the same view since 2026-12-31, and nobody
    wrote it down: its camera stood 68 m off and now stands at the 60 m asked for, so
    the city behind the court is in the picture (11.9 ms). Put at the very same
    point: 8.65 against 7.8, +0.85. (What lets it go lower was not looked for.)
  - Not timed at 4K: `jesus` 11 with its herd. The near story scenes cost the card
    13 to 28 ms at full sharpness, as the ones before them did (13 to 26): there the
    map lowers its sharpness to keep up.
  - Left, for another day: `estudio/open-map-work.md`, "Left by the away plan".
