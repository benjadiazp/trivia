# Animated stories for the Bible map — research

Sources are JW publications only:

- Perspicacia (it), read from the local cache.
- TNM 2019 (Spanish), read from the local cache.
- "Lecciones que aprendo de la Biblia" (lfb).
- "Seamos valientes" (wcg 2025).
- "Imitemos su fe" (ia).
- "Testimonio completo" (bt).
- "Jesús: el camino, la verdad y la vida" (jy).
- "Ve la buena tierra" (gl).

Spelling follows the TNM. Examples: valle de Sidim, alquitrán, Zóar, Cisón, Riblá, Betfagué, Capernaúm, gerasenos, euroaquilón, Cauda, Sirte, Fenice.

Years use the repo convention: negative means a.E.C.

The narration lines (`narr`) are our own words, short enough for TV.

The `show` lines describe what to animate. **[text]** marks something the Bible or a JW publication states. **[staging]** marks our own inference, chosen to fit the text.

## Coordinate basis

Each coordinate has one of these tags:

- **(places.json)**: the value is already in `src/data/places.json`; reuse it.
- **(it-site)**: the modern site that Perspicacia identifies. The coordinates are our own estimates for that site and **have not been checked against a gazetteer**. Verify them before they go into `places.json`.
- **(jw-map)**: the place appears on a JW map we saw. The coordinates are still ours.

**What we checked.**

- **lfb:** every relevant lesson.
- **wcg 2025:** ch. 3, 4, 5, 29, 30, 38, 39, 41–46 and 53.
- **ia:** ch. 3, 10, 11, 17, 18, 19 and 21.
- **bt:** ch. 26 and the Mapas page.
- **jy:** ch. 5, 8, 12, 44, 52, 53, 102, 131 and 134.
- **gl:** "El mundo de los patriarcas".
- **Perspicacia:** the art cached with its articles.

**Not checked.**

- Other ia and wcg chapters. As far as we know, none covers Babel, Sodoma, 607 or 539 as a story.
- The Perspicacia "GRABADO" plate pages.
- The nwt Apéndice B maps.
- **(unc)**: uncertain. JW publications don't settle the spot.

## Illustration URLs

- Only full-size images we actually viewed are listed. Each was paired with its own alt text by reading the `<img>` tag: `src` is the full-size image and `data-img-small-src` is the crop.
- In lfb, each picture also has a small crop under a neighbouring number. Those crops are not listed.
- The base for the paths below is `https://wol.jw.org/es/wol/mp/r4/lp-s/`.
- Downloaded copies are in `/private/tmp/claude-501/s/778075392028/scratchpad/research/stories/img/`.

---

## 1. La Torre de Babel (Génesis 11:1-9)

**Year.**

- The Bible gives no date.
- Perspicacia ("Cronología", "Babel") says the scattering happened "en los días de Péleg", who lived 2269–2030 a.E.C. It also says it was not necessarily at his birth.
- It offers about 180 years after the Flood (≈2189 a.E.C.) only as a population estimate.
- Show it as the range -2269 to -2030 if the timeline allows ranges. Otherwise use `around: -2200`, marked approximate, with the note «En los días de Péleg (2269-2030 a.E.C.); la Biblia no da el año». Don't use -2269 itself: Perspicacia says it was not necessarily at Péleg's birth.
- **Unsettled.**

**Places.**

| id | name | lat, lon | basis |
|---|---|---|---|
| babel | Babel (en la tierra de Sinar) | 32.536, 44.421 | (places.json "babilonia"). The Perspicacia article "Babilonia" begins: "Nombre que más tarde se dio a Babel". It was on the Éufrates in the plain of Sinar. |
| sinar | llanura de Sinar (region label) | ≈32.3, 44.6 | (unc) Lower Mesopotamian plain. Use as an area label. |

**What the publications say about the building.**

- **Materials** [text]. There was no stone, so they made fired bricks. They used alquitrán (bitumen) as mortar (Gé 11:3 TNM; it "Babel").
- **The tower** [text]. It was a religious tower "que llegue hasta los cielos", built to make a name for themselves (Gé 11:4). Perspicacia calls it "una torre religiosa", devoted to false worship, not to Jehová.
- **Shape** [text]. Perspicacia mentions a temple-tower that a later king of Agadé repaired in Babilonia. The lfb picture draws the tower as a stepped, terraced mass of mud-brick.

**Illustration.**

- `lfb/2020/67`. Alt: «La gente no pudo seguir trabajando en la Torre de Babel después que Jehová les confundió el idioma».
- **Foreground:** builders stand amid bundles of reeds, baskets and bricks. They gesture at each other in confusion; one holds his head and another points.
- **Behind them:** a wide sandy plain, wooden scaffolding, palm trees, and on the right a massive stepped brick tower under construction.
- **Light:** hazy and pale.

**Beats.**

1. **Gé 11:1-2**
   - `narr`: «Después del Diluvio, toda la gente hablaba un mismo idioma. Al ir hacia el este, se asentaron en una llanura de Sinar.»
   - `show`: [text] Groups of people with flocks travel east and settle on a flat river plain between the Éufrates and Tigris. [staging] Camera starts wide over Mesopotamia and settles on the plain.
2. **Gé 11:3**
   - `narr`: «Como allí no había piedras, hicieron ladrillos de barro, los cocieron al fuego y los pegaron con alquitrán.»
   - `show`: [text] Brick-making: clay moulds, kilns with smoke, dark pitch. [staging] Small kiln smoke plumes and a grid of drying bricks around the site.
3. **Gé 11:4**
   - `narr`: «Se propusieron levantar una ciudad con una torre altísima. Querían hacerse un gran nombre y quedarse todos juntos.»
   - `show`: [text] A city of mud-brick houses grows. A stepped tower rises in tiers (as in lfb 67), with scaffolding and ramps, and lines of workers carrying baskets.
   - [staging] Time-lapse growth of the tower. No statues, shrines or symbols on top: a plain unfinished brick summit.
4. **Gé 11:5-7**
   - `narr`: «Pero Jehová vio lo que hacían, y decidió confundir su idioma.»
   - `show`: [staging] Work pauses and the light shifts. Speech bubbles or murmurs from the workers turn into mixed, unintelligible sounds.
   - Do not depict Jehová. Show only the effect on the people.
5. **Gé 11:7-8**
   - `narr`: «De repente, ya no se entendían. Dejaron la obra a medio hacer.»
   - `show`: [text] Building stops (lfb 67: people gesturing, confused). [staging] Workers drop tools; scaffolding stays empty; the tower is left unfinished.
6. **Gé 11:8-9; 10:25**
   - `narr`: «Por eso la ciudad se llamó Babel, que significa “confusión”. Y Jehová los dispersó por toda la tierra.»
   - `show`: [text] Dispersal. [staging] From the city, many small family groups (dots with dust trails) stream out in every direction: west to Canaán, north to the mountains, south and east. The tower stays behind, abandoned. Pull back to a wide map.

**Sound.** Ambient wind on the plain; brick tapping, mallets and creaking scaffolding; a growing crowd murmur that turns into overlapping, garbled voices (no real words); tools dropping; footsteps and livestock moving away; the wind returns.

---

## 2. Sodoma y Gomorra (Génesis 18–19)

**Year.**

- Isaac was born in 1918 a.E.C. (it "Isaac").
- At Mamré the visitor promised a son "el año que viene por estas fechas" (Gé 18:10, 14 TNM). Sodoma was destroyed the next morning (Gé 19).
- So the year is **c. 1919 a.E.C.** This is **derived**; no publication states it.
- Use `around: -1919`, note «Un año antes del nacimiento de Isaac (1918 a.E.C.)».

**Places.**

| id | name | lat, lon | basis |
|---|---|---|---|
| mamre | Mamré | 31.555, 35.103 | (it-site) Perspicacia: usually identified with er-Ramat el-Khalil, about 3 km N of Hebrón. This point is 3.4 km N of the places.json Hebrón. Some put it further W. |
| sodoma | Sodoma | ≈31.12, 35.43 | (unc) The JW map (gl "El mundo de los patriarcas") labels it **"Sodoma(?)"**. Perspicacia says many scholars put it under the shallow S basin of the mar Salado, S of El-Lisan; others put it in wadis E/SE of the sea. Place it in the S basin and mark it uncertain. |
| gomorra | Gomorra | ≈31.08, 35.39 | (unc) "Probablemente cerca del extremo meridional del mar Muerto." No JW map position. Placed W of Sodoma so that the spared Zóar sits on the SE edge of the plain, about 8–10 km from both. |
| zoar | Zóar | ≈31.03, 35.50 (es-Safi, SE edge of the plain) | (unc) Perspicacia: in or near Moab, SE of the Dead Sea. Aharoni identifies it with es-Safi on the Zered delta; others put it under the S basin or N of the sea. |
| valle-sidim | valle de Sidim | area ≈31.0–31.25, 35.40–35.55 | (unc) Gé 14:3 TNM: "el valle de Sidim, es decir, el mar Salado". Perspicacia: perhaps the bay S of El-Lisan, once fertile, now submerged, with "pozo tras pozo de betún". The TNM (Gé 14:10) says "muchos pozos de alquitrán". |
| cueva-lot | cave in the mountains | ≈31.05, 35.6 | (unc) Gé 19:30. Mountains of Moab near Zóar; for an optional end beat. |

**Geography the publications give.**

- From near Mamré, Abrahán could see toward Sodoma and the smoke (it "Mamré"; Gé 19:27, 28: "miró abajo").
- The district was "bien regada, como el jardín de Jehová" (Gé 13:10). Today the SE plain still grows wheat, barley, dates and vines.
- There was a lot of bitumen and salt in the S zone (it "Mar Salado").
- Animation hint: show a green, well-watered plain before, and a smoking, salt-white plain after.

**Illustrations.**

- `lfb/2020/97`. Alt: «La esposa de Lot se convierte en una estatua de sal mientras que Lot y sus hijas escapan de Sodoma».
  - Lot (bearded, with a staff) and his two daughters run out through heavy wooden city gates with bundles. One daughter weeps with a hand over her mouth.
  - Behind them, on the path among bushes and rocks, stands a pale whitish pillar shaped like a woman looking back.
  - The sky is orange with streaks of fire falling.
- `lfb/2020/99`. Alt: «Cae una lluvia de fuego y azufre sobre Sodoma y Gomorra».
  - A low flat-roofed city burns under many diagonal meteor-like fire streaks.
  - Columns of black smoke rise; the sky is orange-red.
- `wcg` ch. 5 (Abrahán) only mentions the intercession in passing; we saw no picture of it.

**Beats.**

1. **Gé 18:1-8**
   - `narr`: «En Mamré, a la hora más calurosa, Abrahán recibió a tres visitantes y les dio de comer bajo los árboles.»
   - `show`: [text] Abrahán's tent among big trees at Mamré; three men standing; Abrahán runs to them and bows; a meal under a tree. [staging] Midday light, heat haze.
2. **Gé 18:16, 20-22**
   - `narr`: «Luego los visitantes miraron hacia Sodoma. Jehová le dijo a Abrahán que el clamor contra esas ciudades era muy grande.»
   - `show`: [text] The men walk off toward Sodoma; Abrahán goes with them a short way, to a height looking down E toward the Dead Sea. [staging] Camera follows the look-line from Mamré to the distant green plain.
3. **Gé 18:23-33**
   - `narr`: «Abrahán le rogó a Jehová por la ciudad, bajando cada vez el número de justos: de 50 hasta solo 10. Jehová aceptó perdonarla aunque hubiera solo 10.»
   - `show`: [text] Abrahán stands alone on the height. [staging] A counter on screen goes 50 → 45 → 40 → 30 → 20 → 10. Do not depict Jehová: only Abrahán speaking toward the sky.
4. **Gé 19:1-3**
   - `narr`: «Al atardecer, dos ángeles llegaron a Sodoma. Lot los vio en la puerta de la ciudad y los llevó a su casa.»
   - `show`: [text] Two men arrive at the city gate at dusk; Lot is sitting there and bows; they go to his house. Draw the angels as ordinary men, as the text calls them "hombres".
5. **Gé 19:4-11**
   - `narr`: «Esa noche, los hombres de la ciudad rodearon la casa. Los ángeles los dejaron ciegos.»
   - `show`: [text] A crowd surrounds a house at night; the door is shut; the crowd gropes, blinded. [staging] Keep it distant: a dark mass of people around a lit house, then confusion. Nothing graphic.
6. **Gé 19:12-16**
   - `narr`: «Al despuntar el día, Lot todavía dudaba. Entonces los ángeles agarraron a la familia, cuatro en total, y la llevaron fuera de las murallas.»
   - `show`: [text] Dawn. Four people led by the hand out through the gate (lfb 97 composition: heavy wooden gate, bundles, staff).
7. **Gé 19:17-22**
   - `narr`: «La orden era huir sin detenerse y sin voltear. Lot pidió refugiarse en un pueblo pequeño cercano: Zóar.»
   - `show`: [text] Path from Sodoma toward Zóar. [staging] Animated dotted route across the plain toward the SE edge, small figures running.
8. **Gé 19:23**
   - `narr`: «El sol ya asomaba sobre los montes cuando llegaron a Zóar.»
   - `show`: [text] The sun rises over the Moab mountains as the group reaches Zóar.
9. **Gé 19:24-25**
   - `narr`: «En ese momento cayó del cielo una lluvia de fuego y azufre. Sodoma, Gomorra y toda la llanura quedaron arrasadas.»
   - `show`: [text] Fire and sulphur fall from the sky on the cities and the whole district, including the vegetation (lfb 99: diagonal fire streaks, burning flat city, black smoke columns). [staging] The green plain turns black and grey; the cities collapse in flame.
10. **Gé 19:26; Lu 17:32**
    - `narr`: «La esposa de Lot se volvió para mirar lo que dejaba. Allí mismo quedó convertida en sal.»
    - `show`: [text] Behind Lot on the path, one figure stops, turns and becomes a white pillar shaped like a woman looking back (as in lfb 97). [staging] A white crust spreads over the figure; Lot and his daughters keep running and don't turn.
11. **Gé 19:27-28**
    - `narr`: «Desde las alturas de Mamré, Abrahán vio subir de la llanura una columna de humo negro y espeso.»
    - `show`: [text] Back at the height near Mamré: Abrahán looks E; dense smoke rises from the plain like a furnace. [staging] Camera returns along the same look-line, now filled with a tall smoke column.

**Sound.** Wind and birds at Mamré; crowd noise at night (muffled, distant); hurried footsteps, gate creak, heavy breathing; a deep rumbling sky, whooshing fire streaks, crackling flames and distant crashes; a soft crystallising hiss for the salt; low wind over the smoking plain at the end.

---

## 3. Elías en el monte Carmelo (1 Reyes 17:1; 18)

**Year.**

- Not given.
- Acab began to reign c. 940 a.E.C. and reigned to c. 920 (it "Elías", "Acab"). The ia timeline: «Elías profetiza: desde cerca del 940 hasta cerca del 905 a.e.c.».
- The drought lasted 3 años y 6 meses (Lu 4:25; Snt 5:17). The ia box explains why "al tercer año" fits that.
- Use `around: -935` with a note: «En el reinado de Acab (c. 940-920 a.E.C.); la Biblia no da el año».
- **Unsettled.**

**Places.**

| id | name | lat, lon | basis |
|---|---|---|---|
| carmelo | monte Carmelo (lugar de la prueba) | ≈32.670, 35.087 | (unc) Perspicacia doesn't name a spot on the ridge. This point is the traditional el-Muhraqa site, on the SE side of the NW ridge, looking down on the Cisón. The ia map (ia/2013/302) only marks "Mte. Carmelo" by the coast. ia ch. 10 says the summit sees the mar Grande, the Cisón below and the Líbano far N. |
| cima-carmelo | cima del Carmelo (Elías ora) | ≈32.69, 35.05 | (unc) 1 Re 18:42: Elías goes up to the top. Perspicacia: the highest peak is about 545 m, NW of ʽIsfiya. Any point with a sea view works. |
| cison | arroyo de Cisón | ≈32.685, 35.115 | (unc) Perspicacia: it runs along the E base of the Carmelo to the bay of Akkó (1 Re 18:40). |
| jezreel | Jezreel | 32.557, 35.329 | (it-site) Zerʽin / Tel Yizreʽel, about 11 km NNE of Jenin. This point is ≈26 km in a straight line from the Carmelo point. Perspicacia and ia say Elías ran "al menos 30 km" / "unos 30 kilómetros"; the road is longer than the straight line. |
| samaria | Samaria (capital, optional) | 32.276, 35.197 | (it-site) Acab's capital. Jezreel was his residence (it "Jezreel"). |

**What the publications say about the scene.**

- **The crowd** [text, ia 10].
  - At dawn the people climb the slopes; they are impoverished by 3½ years of drought.
  - The 450 prophets of Baal push through proudly. Acab comes in his carriage.
  - The Carmelo, usually green from sea moisture, is now barren and sun-scorched. ia 10 note b: Baal was thought to bring rain, which made the Carmelo the right place for the test.
- **Baal's altar** [text].
  - A young bull on wood with no fire set (1 Re 18:23). They call from morning to noon and "no dejaban de bailar cojeando alrededor del altar que habían hecho" (18:26). They cut themselves until blood ran (18:28).
  - ia 10 note c: some idolaters used altars with a hidden cavity to fake fire. Elías forbade setting fire.
  - **Show the altar only as a plain heap of stones with wood and the bull. No image, pole or symbol.** Keep the blood off-camera or very distant.
- **Elías' altar** [text].
  - He repaired the demolished altar of Jehová with **12 stones**, one per tribe (18:30-32).
  - The trench enclosed an area enough to sow "dos seas de semilla". Perspicacia: perhaps about 32 m per side.
  - Wood, then the bull, then 4 jars of water poured three times (12 jars in all). Water ran all around and filled the trench (18:33-35).
  - ia 10: the water was "posiblemente obtenida del cercano mar Mediterráneo". wcg 29 also asks where the water came from (ba 17).
- **The fire** [text]. At about the time of the evening grain offering, "el fuego de Jehová cayó de arriba y devoró la ofrenda quemada, la leña, las piedras y el polvo, y lamió el agua de la zanja" (18:38). The people fell on their faces: "¡Jehová es el Dios verdadero!" (18:39).
- **Rain** [text].
  - Elías on the summit, crouched with his face between his knees (18:42).
  - His servant looks toward the sea 7 times. The 7th time there is "una nubecita como del tamaño de una mano" rising from the sea (18:43-44).
  - The sky goes black with clouds and wind, then a downpour (18:45). ia 11: the Cisón swells and washes away the blood.
- **The run** [text]. Acab goes in his chariot to Jezreel. Elías ties up his robe at the waist and runs ahead of the chariot all the way to Jezreel (18:46). ia 11: on a rain-soaked road, he catches up with the chariot and leaves it behind.

**Illustrations.**

- `lfb/2020/469`. Alt: «Jehová envía fuego del cielo para quemar la ofrenda de Elías».
  - Aerial view: a square stone altar inside a circular water-filled trench.
  - A twisting column of fire comes down onto the altar.
  - Elías (white hair and beard, sheepskin mantle, long staff) stands with one arm raised.
  - Water jars lie scattered. The crowd in robes covers their faces.
  - In the foreground, shaven-headed Baal prophets in loincloths, some holding knives, kneel or crawl away.
  - No idol is shown.
- `ia/2013/85`. Alt: «Cae fuego del cielo y consume el sacrificio de Elías a la vista de los profetas de Baal».
  - Close dramatic view: fire bursting on the altar.
  - Elías behind it with arms raised.
  - Shaven prophets in the foreground shield their faces from the glare.
- `wcg/2025/1085` (wcg ch. 44, Juan el Bautista). Alt: «Serie de imágenes: 1. Juan el Bautista mira al frente con confianza. 2. En el monte Carmelo, Elías muestra valor y manda que baje fuego del cielo.»
  - A small Elías stands on a stone altar-top with fire and smoke behind him, under a large portrait of Juan.
- `ia/2013/95`. Alt: «Elías se arrodilla para orar». Elías crouches on dry yellow ground, forehead down toward his knees, in a fur mantle.
- `ia/2013/97`. Alt: «El profeta Elías y otros israelitas se alegran de que esté lloviendo».
  - Heavy rain; Elías with staff raised.
  - Men, women and children lift their faces and arms to the rain.
  - Bare trees in the background.

**Beats.**

1. **1 Re 17:1; Snt 5:17**
   - `narr`: «Elías le anunció al rey Acab que no llovería. La sequía duró tres años y medio.»
   - `show`: [text] Israel dries up. [staging] The land from Carmelo to Jezreel fades from green to brown; dry riverbeds; the Cisón shrinks to a thread.
2. **1 Re 18:19-20**
   - `narr`: «Elías pidió reunir a todo Israel y a los 450 profetas de Baal en el monte Carmelo.»
   - `show`: [text] Crowds climbing the Carmelo at dawn; Acab's carriage; the 450 prophets as a distinct group (ia 10). [staging] Streams of people converge from the valley of Jezreel onto the ridge.
3. **1 Re 18:21-24**
   - `narr`: «Elías le dijo al pueblo que dejara de ir de un lado a otro: el Dios que enviara fuego demostraría ser el verdadero.»
   - `show`: [text] Elías before the people. Two bulls, two altars, wood, no fire.
4. **1 Re 18:25-29**
   - `narr`: «Los profetas de Baal gritaron y bailaron desde la mañana hasta la tarde. Nadie respondió.»
   - `show`: [text] Around a plain stone altar the prophets limp-dance and shout; the sun moves from morning to past noon; nothing happens. **No idol, no pole, no symbol: just stones, wood and the bull.** [staging] A sun-arc timer across the sky.
5. **1 Re 18:30-32**
   - `narr`: «Entonces Elías reparó el altar de Jehová con 12 piedras, una por cada tribu, y cavó una zanja alrededor.»
   - `show`: [text] Elías sets 12 stones one by one (counter 1-12) and digs a trench around a wide square.
6. **1 Re 18:33-35**
   - `narr`: «Mandó echar agua sobre la ofrenda tres veces, hasta que la zanja se llenó.»
   - `show`: [text] Jars poured three times; the water runs down and fills the trench. [staging] People carry jars up from the direction of the sea (ia 10 suggests the water came from the Mediterranean).
7. **1 Re 18:36-39**
   - `narr`: «Elías hizo una oración corta, y bajó fuego de Jehová. No dejó nada: ni la ofrenda, ni la leña, ni las piedras, ni el agua. El pueblo, rostro en tierra, reconoció que Jehová es el Dios verdadero.»
   - `show`: [text] At about the evening offering, a column of fire comes down onto the altar (lfb 469). It burns the offering, wood, stones and dust, and licks up the trench water until it steams dry. The people fall on their faces. [staging] A brief blinding flash, then steam and glowing stones.
8. **1 Re 18:40**
   - `narr`: «Los profetas de Baal fueron llevados al arroyo de Cisón, y ninguno escapó.»
   - `show`: [text] The prophets are led down to the Cisón. [staging] Show only a group moving downhill toward the stream; cut away before anything violent.
9. **1 Re 18:41-44**
   - `narr`: «Elías subió a la cima a orar. Siete veces su ayudante miró hacia el mar. A la séptima, vio una nubecita del tamaño de una mano.»
   - `show`: [text] Elías crouched on the summit (ia 95). The servant goes up to look at the sea; the counter goes 1…7; at 7 a tiny cloud rises over the Mediterranean horizon. [staging] Camera looks W from the summit over the sea; the cloud is a speck that the camera zooms in on.
10. **1 Re 18:45**
    - `narr`: «En pocos minutos, el cielo se puso negro, empezó a soplar el viento y se largó a llover con fuerza. La sequía había terminado.»
    - `show`: [text] Black clouds roll in from the sea; wind; heavy rain; the land greens; the Cisón swells (ia 11). People rejoice in the rain (ia 97).
11. **1 Re 18:44-46**
    - `narr`: «Acab partió en su carro rumbo a Jezreel. Elías, con la fuerza que le dio Jehová, corrió unos 30 kilómetros bajo la lluvia y llegó antes que el rey.»
    - `show`: [text] Acab's chariot leaves for Jezreel along the valley of Jezreel. Elías, robe tied at the waist, runs on the rain-soaked road, catches up with and passes the chariot, and reaches Jezreel first. [staging] The route goes from the Carmelo SE along the N edge of the Jezreel plain to Jezreel (≈30 km). The camera tracks two markers, with the runner pulling ahead.

**Sound.**

- Dry wind and cicadas through the drought.
- A gathering crowd; rhythmic shouting and stamping around Baal's altar (no words of prayer to Baal needed), which fades into silence.
- Stones set down, digging, water pouring and splashing.
- A sudden roaring whoosh of fire, crackling, hissing steam, then the crowd's shout.
- Distant thunder; wind rising; heavy rain on rock; a swelling stream.
- Chariot wheels and horses on wet ground, splashing footsteps running.

---

## 4. La destrucción de Jerusalén en 607 a.E.C. (2 Re 25; Jer 39; 52)

**Dates** (it "Jerusalén", "Sedequías", "Nebuzaradán", "Cronología"):

- **Siege starts:** year 9 of Sedequías, 10th month, day 10 = **609 a.E.C.** (2 Re 25:1; Eze 24:1, 2).
- **Lull:** an Egyptian force makes the Babylonians withdraw for a time, then they return (Jer 37:5-10).
- **Wall breached:** year 11, 4th month (Tamuz), day 9 = **607 a.E.C.** (2 Re 25:3, 4; Jer 39:2). The siege had lasted about 18 months; famine.
- **Nebuzaradán arrives:** 5th month (Ab), day 7 (2 Re 25:8).
- **Temple burned:** 5th month (Ab), day 10 (Jer 52:12, 13). The temple, the king's house and every house are burned and the walls pulled down.
- **Exile:** "most of the people" are taken to Babilonia (it). The 70 years of desolation start in Tisri 607 (it "Ciro").
- Use `year: -607`.

**Places.**

| id | name | lat, lon | basis |
|---|---|---|---|
| jerusalen | Jerusalén | 31.778, 35.235 | (places.json) |
| templo | casa de Jehová (monte del templo) | 31.778, 35.2355 | (it-site) Temple mount. |
| jardin-rey | puerta entre las dos murallas, junto al jardín del rey | ≈31.770, 35.235 | (unc) 2 Re 25:4; Jer 39:4. The S end of the city near the Tyropeon/Kidron junction is the usual reading, but no JW map was seen. |
| jerico-llanuras | llanuras desérticas de Jericó | 31.85, 35.46 | (it-site) Near places.json "jerico" 31.871, 35.444. Sedequías is caught here. |
| ribla | Riblá, en la tierra de Hamat | 34.45, 36.55 | (it-site) Modern Ribleh on the Orontes. Nabucodonosor's HQ; Sedequías is judged there. |
| babilonia | Babilonia | 32.536, 44.421 | (places.json) |

**Captive route.**

- [staging] Jerusalén → N along the hill road → Damasco (places.json) → Riblá → along the Fertile Crescent (Hamat → the Éufrates, by Carquemis or down the river) → Babilonia.
- No JW map of the exile route was seen. Draw it as a broad arc, not a precise road.
- The gl "El mundo de los patriarcas" text explains why travellers went around the Syrian desert rather than across it.

**Illustration.**

- `lfb/2020/584`. Alt: «Jerusalén y el templo quemándose».
  - A wide view of the walled city on its hills: flames along the rooftops; the temple (upper right, a tall rectangular building in its courtyard) burning.
  - Smoke drifts; a section of wall is in the foreground.
  - No soldiers in the frame.
- We found no other JW picture for the siege, the breach or the captives. Perspicacia cites plates (GRABADO vol. 2, p. 326) that are not in the cached article.
- The art in the cached "Jerusalén" article (`it-2/2020/35`, `37`, `39`) is a map of the roads around Jerusalén and two coins from the first century E.C., which don't help this story.

**Beats.**

1. **2 Re 24:20; Jer 27:12-14**
   - `narr`: «El rey Sedequías se rebeló contra Babilonia, aunque Jeremías le advirtió que no lo hiciera.»
   - `show`: [staging] Jerusalén in peace from above; then an army column marches down from the N toward the city.
2. **2 Re 25:1; Eze 24:1, 2**
   - `narr`: «En el año 609 antes de nuestra era, el ejército de Nabucodonosor rodeó Jerusalén y levantó un muro de asedio.»
   - `show`: [text] Camps all around the city and a siege wall (rampart) encircling it. [staging] A ring of tents and earthworks closes around the walls.
3. **Jer 37:5-10**
   - `narr`: «Un ejército de Egipto hizo que los babilonios se retiraran un tiempo, pero volvieron.»
   - `show`: [text] The besieging ring pulls back S-westward, then returns. [staging] Optional quick beat.
4. **2 Re 25:2, 3**
   - `narr`: «El asedio duró unos 18 meses, y en la ciudad hubo un hambre terrible.»
   - `show`: [text] Famine. [staging] Dim the city; empty markets; time-lapse of 18 months shown as day/night flicker. Keep people small and nothing graphic.
5. **2 Re 25:4; Jer 39:2**
   - `narr`: «En el año 607, los babilonios abrieron una brecha en la muralla.»
   - `show`: [text] A section of the wall breaks and soldiers pour in. [staging] The breach is on the N side, the side armies usually attacked; this is not stated.
6. **2 Re 25:4-7; Jer 39:4-7**
   - `narr`: «Sedequías huyó de noche hacia el Jordán, pero lo atraparon en las llanuras de Jericó y lo llevaron a Riblá.»
   - `show`: [text] Night: a small group slips out by the gate between the two walls near the king's garden and goes down the road to the Arabá. The pursuit catches them near Jericó. Then the route jumps N to Riblá. [staging] Dotted line Jerusalén → Jericó, then a long jump to Riblá. Do not show the execution of the sons or the blinding; just the capture.
7. **2 Re 25:8-10; Jer 52:12-14**
   - `narr`: «Un mes después, Nebuzaradán quemó el templo de Jehová, el palacio y todas las casas, y derribó las murallas.»
   - `show`: [text] The temple burns (lfb 584 composition), then the palace and houses; wall sections are pulled down. [staging] Fire spreads from the temple outward; the walls crumble into rubble lines.
8. **2 Re 25:13-17**
   - `narr`: «Se llevaron a Babilonia los objetos de cobre, oro y plata del templo.»
   - `show`: [text] Bronze pillars broken up; vessels carried out on carts.
9. **2 Re 25:11; 2 Cr 36:20**
   - `narr`: «Y la mayor parte del pueblo fue llevada cautiva a Babilonia.»
   - `show`: [text] Long lines of captives with soldiers and carts. [staging] They leave N, along a broad arc through Riblá and up the Éufrates, down to Babilonia. Many small walking figures.
10. **Jer 25:11; 2 Cr 36:21**
    - `narr`: «Judá quedó desolada. Jehová había dicho que esa desolación duraría 70 años.»
    - `show`: [staging] Back to Jerusalén: smoking ruins, empty land. A "70 años" counter starts (ties to story 5 and the return in 537).

**Sound.** A distant army (drums are optional; marching feet, horses, wagons); digging and earthworks; a hushed city; a heavy crash and rumble at the breach; shouts; quiet hurried night footsteps for the flight; roaring fire, cracking timber, collapsing stone; clanking metal for the vessels and pillars; a long shuffle of footsteps and cart wheels for the march; wind over ruins.

---

## 5. La caída de Babilonia en 539 a.E.C. (Daniel 5; Isaías 44:27–45:2)

**Date.**

- The night of 5 October 539 a.E.C., Gregorian (11 Oct Julian) = Tisri 16 (it "Babilonia", "Belsasar", "Ciro").
- Ciro himself entered 17 days later, on 3 Marhesván.
- Use `year: -539`.

**Places.**

| id | name | lat, lon | basis |
|---|---|---|---|
| babilonia | Babilonia | 32.536, 44.421 | (places.json) |
| eufrates | río Éufrates (through the city) | runs N→S through the city | features.json "eufrates". The Perspicacia map (it-1/2020/65) shows the river running through the city. The old city with the palace is on the E bank; the "Ciudad nueva" is on the W bank. |
| palacio | palace (Belsasar's banquet) | ≈32.543, 44.426 | (it-site) The N end of the old city, E bank ("Palacio de la ciudad" on the it map, by the river). Daniel 5 doesn't say which palace. |
| puerta-rio | gates on the river quay | along the E bank inside the walls | (unc) it "Ciro" quotes Heródoto: many bronze gates in the walls along the river. The it map shows a "Puerta del río" and "Muro del río". |
| borsipa | Borsipa (Nabonido took refuge there) | 32.392, 44.341 | (it-site) Optional. Perspicacia: Nabonido was not in Babilonia that night. |

**What the publications say.**

- **City defences** [text].
  - A double inner wall: 6.5 m and 3.5 m thick, 7 m apart, with towers.
  - A moat fed by the Éufrates N and S of the city. Eight gates.
  - The broad processional street (it "Babilonia").
  - The it map shows the outer walls of Nabucodonosor, canals, the river wall and the river gate.
- **The feast** [text].
  - Belsasar gives a feast for 1,000 nobles.
  - They drink from the gold and silver vessels taken from the temple of Jerusalén, and praise gods of gold, silver, copper, iron, wood and stone (Da 5:1-4).
  - Heródoto: the city was dancing and celebrating; the Babylonians thought the walls impregnable.
- **The writing** [text].
  - "Los dedos de la mano de un hombre" write on the plaster of the palace wall, opposite the lampstand (Da 5:5). The king's knees knock (5:6).
  - The words are MENÉ, MENÉ, TEQUEL y PARSÍN (5:25). Daniel reads them as: numbered and ended; weighed and found lacking; divided and given to the medos y persas (5:26-28).
- **The attack** [text, it "Babilonia", "Ciro"; Isa 44:27–45:2; Jer 50:38; 51:30-32].
  - Ciro's engineers divert the Éufrates (Heródoto: into a lake/marsh by a canal). The water drops to about mid-thigh.
  - The troops wade in along the riverbed past the walls and enter "por las puertas que había en el muelle", which were left open ("las puertas dobles... no estén cerradas", Isa 45:1).
  - They run through the streets and take the palace; Belsasar is killed that night (Da 5:30).
  - The Nabonidus Chronicle: "Gobrias... y el ejército de Ciro entraron en Babilonia sin combate". Babylonian soldiers in the citadels surrendered the next morning (Jenofonte).

**Illustrations.**

- `lfb/2020/627`. Alt: «Una mano escribiendo un mensaje en la pared».
  - A glowing golden hand (forearm only) writes three lines of glowing letters in an old Semitic script on a pale plastered wall.
- `lfb/2020/628`. Alt: «Los soldados del rey Ciro cruzan el río para llegar a las puertas de Babilonia».
  - Night under a blue-grey sky: helmeted soldiers wade waist- to chest-deep through dark water toward a massive crenellated brick wall and gate towers.
  - The gate's arched doorway is open and glowing with light from inside.
  - The towers are plain, with no reliefs or animal figures. Keep them plain (no Ishtar-gate animals).
- `it-1/2020/65` (map). Line drawing «La antigua ciudad de Babilonia».
  - It shows the river, the outer walls of Nabucodonosor, the inner walls, the river wall, the river gate, the city palace, the Ishtar gate, the hanging gardens, the processional way and canals.
  - Use it for layout. It also labels the ziggurat and the Marduk temple: render those only as plain massing, or omit them.

**Beats.**

1. **Jer 25:11, 12; Isa 44:27–45:2**
   - `narr`: «Babilonia parecía imposible de conquistar: murallas enormes y un río profundo que la atravesaba.»
   - `show`: [text] Double walls, towers, moat and the Éufrates through the middle (it map layout). [staging] Slow orbit at dusk.
2. **it "Ciro"**
   - `narr`: «Afuera, el ejército de Ciro, rey de Persia, rodeaba la ciudad.»
   - `show`: [text] The medo-persa camp around the walls. [staging] Camp fires in a ring; activity at night.
3. **Da 5:1-4**
   - `narr`: «Dentro, el rey Belsasar hizo un gran banquete para mil nobles. Bebieron vino en los vasos sagrados del templo de Jehová.»
   - `show`: [text] A lit palace hall on the E bank; many guests; gold and silver vessels. [staging] Zoom into a warm-lit palace among dark streets; music and revelry. Show no statues of gods. If needed, just the vessels raised.
4. **Da 5:5-6**
   - `narr`: «De repente, apareció una mano que escribía en la pared, frente al candelabro. El rey se puso pálido y le temblaban las rodillas.»
   - `show`: [text] The fingers of a hand writing on plaster beside the lampstand (lfb 627: glowing hand, glowing letters). The king terrified.
5. **Da 5:7-25**
   - `narr`: «Nadie podía leerlo. Llamaron a Daniel, y él leyó: MENÉ, MENÉ, TEQUEL y PARSÍN.»
   - `show`: [text] Wise men fail; the queen suggests Daniel; Daniel reads. [staging] The four words appear large on screen.
6. **Da 5:26-28**
   - `narr`: «Significaba que Dios había puesto fin a su reino y que se lo daría a los medos y los persas.»
   - `show`: [staging] Three quick icons: a count ending, a balance tipping, the kingdom split in two.
7. **Isa 44:27; it "Ciro"**
   - `narr`: «Mientras tanto, los hombres de Ciro desviaron el río Éufrates.»
   - `show`: [text] Upstream (N), a channel diverts water into a basin or marsh; the river level through the city drops. [staging] Animate the water level falling and the riverbanks drying.
8. **Isa 45:1, 2; it "Babilonia"**
   - `narr`: «Los soldados avanzaron por el cauce del río, con el agua hasta los muslos, y encontraron las puertas abiertas.»
   - `show`: [text] Soldiers wade along the lowered river under the walls; the river-quay gates stand open (lfb 628: night, wading men, glowing open gate). [staging] Torches; a camera at water level.
9. **Da 5:30; Jer 51:30-32**
   - `narr`: «Esa misma noche tomaron la ciudad, y el rey Belsasar murió.»
   - `show`: [text] The troops run through the streets and take the palace. [staging] Lights go out in the banquet hall; Persian banners at the gates. Nothing graphic.
10. **Da 5:31; Esd 1:1-4**
    - `narr`: «Darío el medo recibió el reino. Poco después, Ciro dejó que los judíos volvieran a Jerusalén.»
    - `show`: [text] The new rulers. [staging] Link to the existing event «Decreto de Ciro» (-537): a column leaves Babilonia W toward Jerusalén, closing the 70-year counter from story 4.

**Sound.**

- Night crickets; distant camp noises; music, laughter and clinking cups in the hall, all cut to silence at the hand.
- A faint scratching/etching sound and a low hum while the hand writes.
- Rushing water fading to a trickle; sloshing footsteps in water.
- A heavy gate creak; running sandals on brick; shouts; then quiet morning wind.

---

## 6. El naufragio de Pablo (Hechos 27–28)

**Year.**

- Paul sails from Cesarea "alrededor del 58 E.C." (it "Pablo"; it "Bellos Puertos": "Sobre el año 58 E.C.").
- The bt map says "Hacia 58-59. Viaje a Roma".
- He left Bellos Puertos after the Día de Expiación (late Sept/early Oct) (it "Malta", "Bellos Puertos"; Hch 27:9). He wintered three months in Malta and reached Roma in spring 59.
- Use `around: 58` (as in journeys.json `pablo-roma`).

**Existing journey.** `pablo-roma` in journeys.json already has the steps cesarea → sidon → mira → bellos-puertos → malta → siracusa → regio → puteoli → roma. Add the storm steps between bellos-puertos and malta, with these place ids.

| id | name | lat, lon | basis |
|---|---|---|---|
| mira | Mira de Licia | 36.259, 29.985 | (places.json) They change to a grain ship of Alejandría with 276 people. |
| cnido | Cnido | 36.686, 27.374 | (it-site; on the bt map) |
| salmone | cabo de Salmone | 35.31, 26.31 | (it-site; on the bt map) The E tip of Creta (Cape Sidero). |
| bellos-puertos | Bellos Puertos (near Lasea) | 34.95, 24.81 | (places.json; on the bt map) Perspicacia: Kalo-Limiones, about 8 km E of Cape Matala. |
| fenice | Fenice (intended harbour) | 35.198, 24.079 (Lutro) | (unc) Perspicacia: Lutro (about 65 km W of Bellos Puertos) or Fineka on the other side of the same cape. The TNM: "un puerto de Creta que se abre al noreste y al sureste" (Hch 27:12). The bt map marks Fenice on the SW coast. Never reached. |
| cauda | Cauda | 34.84, 24.08 | (it-site; on the bt map) Modern Gaudos. This point is ≈61 km from Bellos Puertos; bt says about 65 km. |
| sirte | la Sirte (feared sandbanks) | ≈31.5, 18.5 | (it-site; on the bt map) Perspicacia: probably the Gulf of Sidra (Gran Sirte), N África. A hazard marker only. |
| mar-adria | mar de Adria | label ≈36.0, 18.5 | (jw-map) The bt map labels "Mar de Adria" W of Greece. Perspicacia: in Paul's day it included the waters E of Sicilia and W of Creta. |
| bahia-pablo | Malta (bahía; St Paul's Bay) | 35.955, 14.405 | (it-site) The NE of the island. places.json "malta" is 35.95, 14.4, so reuse it. Perspicacia: reached sailing WNW without touching other land; breakers on Qawra point (≈35.958, 14.425) warned of land; soundings of 20 and 15 brazas match surveys of the bay. Cauda→here ≈ 860–870 km (bt: "unos 870 kilómetros"). |
| banco | banco de arena "bañado por el mar por ambos lados" | ≈35.96, 14.40 | (unc) Hch 27:41 TNM. Perspicacia: one of two inlets at the W end of the bay, or a place where two currents meet. The exact spot is not settled. |

**Drift track** (bt map `bt/2023/347`, the "Hacia 58-59" dotted line, which we viewed):

- From Bellos Puertos the line runs W past Cauda, bowing S of Creta's longitude to about 34.3° N, then curves WNW across the open sea to Malta.
- It doesn't touch Sicilia; Malta is at its W end.
- Perspicacia: the euroaquilón blew from the ENE. A wind from the ENE could not have carried the ship to Mljet (Adriatic).

**Ship** (it "Nave"; bt ch. 26; bt diagram `bt/2023/337`, alt «Un barco antiguo y cuatro de sus elementos principales…»):

- A large grain ship with a mainsail and a foresail (trinquete).
- Steered by **two big steering oars at the stern** (remos timoneros). A small boat (esquife) is towed behind.
- The bt diagram shows the stern rising in a curved post. Draw the figurehead plain, with no deity.
- The cargo is wheat. On board: crew, soldiers, prisoners and other travellers, **276 people** (Hch 27:37).

**Illustrations.**

- `bt/2023/337`. Labelled ship diagram: Popa, Vela mayor, Trinquete, Anclas, Remos timoneros, Proa.
- `bt/2023/347`. Map "Países y ciudades de la antigüedad" with the dotted route to Roma.
- `wcg/2025/1299`. Alt: «Pablo y otros hombres van a bordo de un barco que está siendo sacudido por una terrible tormenta. Pablo les dice con firmeza a unos marineros muy asustados que no se suban a un bote para escapar.»
  - Lightning, grey heaving sea; a crowded deck.
  - The small boat is alongside, and Paul gestures at the sailors trying to get into it.
  - Use for beat 10.
- `wcg/2025/1301`. Alt: «Pablo y todos los que van en el barco saltan al mar mientras el barco se hace pedazos. Nadan para llegar a la isla de Malta, que está muy cerca.»
  - The ship lies broken in the surf near a hilly shore under a stormy sky; the mast is snapped.
  - The stern ornament is a plain curved swan-neck post, as in the bt diagram.
  - Men struggle through the waves and over wreckage.
  - Use for beats 12–13.
- `lfb/2020/977`. Alt: «Pablo y otros nadan o flotan agarrados de las piezas de un barco que se hunde en la costa de Malta».
  - Blue-green sea, the ship broken in breaking waves with a red sail.
  - Swimmers and men holding planks; Paul (bald, bearded) in the foreground clinging to wood; rocky coast at the right.

**Beats.**

1. **Hch 27:1-6**
   - `narr`: «Pablo, preso, viajó hacia Roma. En Mira lo subieron a un gran barco de trigo con 276 personas.»
   - `show`: [text] Coastal ship Cesarea → Sidón → N of Chipre (bt map) → Mira; change to the big grain ship. [staging] Reuse the existing steps.
2. **Hch 27:7-8**
   - `narr`: «Con viento en contra, avanzaron muy despacio y se refugiaron en la costa sur de Creta, en Bellos Puertos.»
   - `show`: [text] Slow progress to Cnido; the wind pushes them S; they round cabo de Salmone and creep W along S Creta to Bellos Puertos.
3. **Hch 27:9-12**
   - `narr`: «Ya era otoño. Pablo advirtió que seguir sería peligroso, pero decidieron ir a Fenice para pasar el invierno.»
   - `show`: [text] Anchored ship; Paul speaks; the decision. A dashed "intended" line to Fenice that is never reached.
4. **Hch 27:13-15**
   - `narr`: «Con una brisa suave del sur salieron, pero de pronto los golpeó un viento muy fuerte, el euroaquilón.»
   - `show`: [text] A gentle S breeze along the coast, then a violent ENE wind hits. The ship can't head into the wind and is driven. [staging] Wind arrows from the NE sweep across Creta; the ship spins off its course.
5. **Hch 27:16-17**
   - `narr`: «Al abrigo de la isla de Cauda, subieron el esquife y reforzaron el barco con cuerdas por debajo del casco.»
   - `show`: [text] In Cauda's lee they hoist the swamped skiff aboard and pass ropes or chains under the hull to hold the planks; they lower the gear (sails) and let themselves be carried, fearing the Sirte. [staging] A close-up of ropes wrapping under the hull; a red "Sirte" hazard zone far to the S on the map.
6. **Hch 27:18-19**
   - `narr`: «La tormenta los sacudía. Tiraron carga al mar, y al tercer día arrojaron las jarcias.»
   - `show`: [text] Cargo thrown overboard; on day 3 the tackle (ropes, pulleys) is thrown out.
7. **Hch 27:20**
   - `narr`: «Pasaron muchos días sin ver el sol ni las estrellas, y perdieron la esperanza.»
   - `show`: [text] Black sky, constant rain, no sun or stars (bt). [staging] A day counter 1→14; the ship drifts along the bt dotted track W across the sea.
8. **Hch 27:21-26**
   - `narr`: «Pablo animó a todos: Dios le había asegurado que nadie moriría. Lo único que se perdería sería el barco.»
   - `show`: [text] Paul standing among exhausted people. Don't depict the angel (it appeared to Paul at night; no JW picture seen).
9. **Hch 27:27-28**
   - `narr`: «La noche 14, en el mar de Adria, los marineros sospecharon que había tierra cerca. Midieron: 20 brazas… luego 15.»
   - `show`: [text] Midnight; sounding line dropped; depth labels "20 brazas (36 m)" then "15 brazas (27 m)". Perspicacia: they probably heard breakers on Qawra point. [staging] The sound of surf before anything is visible.
10. **Hch 27:29-32**
    - `narr`: «Para no chocar contra las rocas, soltaron cuatro anclas atrás. Unos marineros intentaron huir en el bote pequeño, pero los soldados lo dejaron ir vacío.»
    - `show`: [text] Four anchors from the stern. Sailors lowering the skiff; Paul warns (wcg 1299); soldiers cut the ropes and the empty skiff drifts away.
11. **Hch 27:33-38**
    - `narr`: «Antes del amanecer, Pablo dio gracias a Dios por el pan y todos comieron. Luego echaron el trigo al mar.»
    - `show`: [text] Paul breaks bread and gives thanks; everyone eats; wheat sacks go overboard to lighten the ship.
12. **Hch 27:39-41**
    - `narr`: «Al amanecer vieron una bahía con playa. Soltaron las anclas, izaron el trinquete… y encallaron en un banco de arena.»
    - `show`: [text] Dawn: a bay with a beach. They cut the anchors, loosen the steering oars and raise the foresail. They hit a sandbank washed by the sea on both sides: the bow sticks fast, and the stern breaks apart in the waves (wcg 1301, lfb 977). [staging] Camera at St Paul's Bay; the stern disintegrates plank by plank.
13. **Hch 27:42-44**
    - `narr`: «El oficial salvó a Pablo. Unos nadaron y otros se agarraron de tablas, y las 276 personas llegaron a tierra.»
    - `show`: [text] Soldiers want to kill the prisoners; the officer stops them. Swimmers first, the rest on planks and debris. [staging] A counter climbs 0→276 as dots reach the shore.
14. **Hch 28:1-6**
    - `narr`: «Era la isla de Malta. Los habitantes encendieron un fuego. Una víbora mordió a Pablo en la mano, pero no le pasó nada.»
    - `show`: [text] Rain and cold; the islanders light a fire. Paul puts a bundle of sticks on it; a viper comes out from the heat and fastens on his hand. He shakes it into the fire and doesn't swell up or die. [staging] Close beach scene with the fire glow.
15. **Hch 28:7-11**
    - `narr`: «Pablo curó al padre de Publio y a muchos enfermos. Tres meses después, siguieron hacia Roma.»
    - `show`: [text] Three months; a new ship. Continue on the existing steps Siracusa → Regio → Puteoli → Roma.

**Sound.**

- Creaking hull and rigging; a gentle breeze turning to a howling gale; waves slamming; rain on deck; ropes groaning under the hull.
- Splashes as cargo goes over; a weighted line splashing in.
- Distant surf on rocks growing louder; anchor chains/ropes running out.
- A grinding crunch on the sandbank; timbers splitting; swimmers splashing.
- On land: rain, a crackling fire, a short hiss for the viper.

---

## 7. Jesús: escenas clave para el mapa

**Rule for every scene:**

- Draw only what the text and the JW pictures show.
- **Birth:** no star and no astrólogos at the stable. They came later, to a house (Mt 2:11; it "Jesucristo").
- **Death:** a single upright stake (madero), hands above the head, as in lfb 878 and jy 1248. **Never a cross.**
- **Angels:** shown as in lfb 693, as bright, white-robed figures in a band of light. Do not depict Jehová.

**Existing journey.** journeys.json `jesus` has belen (-2), egipto (-1), nazaret (1), betania-jordan (29), cana, capernaum, betania (33), jerusalen (33). Reuse those ids.

| id | name | lat, lon | basis |
|---|---|---|---|
| belen | Belén | 31.705, 35.200 | (places.json) |
| campos-pastores | campos cerca de Belén | ≈31.700, 35.215 | (unc) Lu 2:8 says only "en aquella misma zona". This point is just E of the town (staging). |
| egipto | Egipto | 29.85, 31.25 | (places.json, unc) The Bible doesn't say where in Egypt. |
| nazaret | Nazaret | 32.700, 35.297 | (places.json) |
| betania-jordan | Betania del otro lado del Jordán | 31.837, 35.552 | (places.json, unc) Perspicacia: "Se desconoce la ubicación". The spot of Jesús' baptism is not named. journeys.json already says so. |
| capernaum | Capernaúm | 32.881, 35.575 | (places.json) |
| mar-galilea | mar de Galilea | features.json | jy 44: about 21 km long and 12 km wide, ringed by mountains, with sudden storms. |
| gerasenos | región de los gerasenos (E shore) | ≈32.83, 35.65 (Kursi) | (unc) Perspicacia: perhaps around Kursi (Gergesa), the only spot with cliffs near the shore. Other options: Gadara's district or Gerasa's district. The it chart puts the demon cure at "Gadara, SE. del mar de Galilea". |
| betsaida | Betsaida | ≈32.91, 35.63 | (unc) Perspicacia: N shore. Julias ruins are at et-Tell, about 3 km inland; a fishing village is at el-ʽAraj on the shore (≈32.89, 35.62). |
| prado-5000 | prado cerca de Betsaida (alimentación de los 5.000) | ≈32.88, 35.64 | (unc) The it chart: "lado NE. del mar de Galilea". jy 52: "un lugar retirado al este del río Jordán, más allá de Betsaida". Perspicacia ("Betsaida"): "probablemente un poco al S. de Betsaida". Grassy hills. |
| betfague | Betfagué | ≈31.781, 35.250 | (jw-map, unc) The Perspicacia map "Jerusalén y sus alrededores" (`it-2/2020/35`, which we viewed) marks Betfagué with an open circle (uncertain site), about 1.5 km E of Jerusalén on the road toward Betania. Betania is shown about 3 km ESE. TNM Mt 21:1: "Betfagué, en el monte de los Olivos". |
| betania | Betania | 31.771, 35.261 | (places.json) Perspicacia: 2.5 km ESE of the temple mount, on the E slope of the monte de los Olivos. |
| olivos | monte de los Olivos | ≈31.778, 35.244 | (it-site) |
| jerusalen | Jerusalén / templo | 31.778, 35.235 | (places.json) |
| golgota | Gólgota | outside the wall, ≈ N or NW of the city | (unc) Perspicacia: "fuera de los muros… probablemente hacia el N., no se sabe con certeza el sitio exacto". It reviews the Holy Sepulchre and Gordon's Calvary, rejects neither as certain, and says the Bible doesn't say it was on a hill. Draw it as a generic place outside the wall near a road and a garden. |
| tumba | tumba nueva en un jardín | near the Gólgota | (unc) Jn 19:41. |

### 7a. Birth at Belén and the shepherds (2 a.E.C., about 1 Oct, Etanim)

- **Year/source.** The it chart: «2 a. E.C., c. 1 oct.»; it "Jesucristo": born in Etanim (Sept–Oct). Shepherds out at night fits early autumn.
- **Illustrations.**
  - `jy/2019/66`. Alt: «María va sentada en un burro mientras José guía al animal hacia Belén». Sunset; rolling green hills, olive trees; a town on a ridge.
  - `ia/2013/187`. Alt: «En el establo, María y José escuchan a los pastores mientras ella tiene en brazos a Jesús».
    - Warm lamplight inside a dark shelter: María holding the swaddled baby, José behind with a small oil lamp, shepherds around them gesturing.
  - `lfb/2020/693`. Alt: «Los ángeles anuncian el nacimiento de Jesús a los pastores».
    - Night fields with sheep and a small fire; shepherds shielding their eyes.
    - Across the sky, a long band of bright light full of white-robed angel figures, and one brighter figure near the ground.
- **Beats.**
  1. **Lu 2:1-5**
     - `narr`: «Por orden de César Augusto, José y María viajaron de Nazaret a Belén para inscribirse.»
     - `show`: [text] The trip Nazaret → Belén (María on a donkey per jy 66 is JW staging). [staging] A dotted route down the hill country.
  2. **Lu 2:6, 7**
     - `narr`: «En Belén, Jesús nació y María lo acostó en un pesebre.»
     - `show`: [text] A simple animal shelter; a manger. [staging] A warm small light in the town at night. No star.
  3. **Lu 2:8-14**
     - `narr`: «Cerca de allí, unos pastores cuidaban sus ovejas de noche. Un ángel les dio la noticia, y muchos ángeles alabaron a Dios.»
     - `show`: [text] Fields with flocks; sudden glory light; an angelic host in the sky (lfb 693).
  4. **Lu 2:15-20**
     - `narr`: «Los pastores fueron enseguida a Belén y encontraron al niño, tal como se les había dicho.»
     - `show`: [text] Shepherds hurry from the fields to the town.
- **Sound.** Night crickets, sheep bells and bleating, a crackling fire; a soft swelling choral pad (wordless) for the angels; running footsteps.

### 7b. The flight to Egypt (1 a.E.C. or 1 E.C.)

- **Year/source.** The it chart: «1 a. E.C. ó 1 E.C.» for the astrólogos, the flight, the killing of the boys and the return. Herod's death is likely 1 a.E.C. (it). The existing journey uses `around: -1`.
- **Place.** Egypt, unspecified.
- **Illustrations.**
  - `lfb/2020/701`. Alt: «María y el niño Jesús van montados en un burro, y José camina al lado de ellos». A hilly path with palms and rocks at dawn; a valley and town below.
  - `ia/2013/199`. Alt: «De noche, José pasándole el bebé a María para marcharse». A dark stone street; María on a loaded donkey; José hands up the child.
  - `wcg/2025/1059` (wcg ch. 43, José). Alt: «José lleva a su familia a un pueblo de Egipto. María, que va montada en un burro, lleva al bebé en brazos, y algunos residentes judíos y egipcios los miran.»
    - A riverside town with palms, boats on the water at sunset, and onlookers.
    - JW staging for the arrival: a Nile-side town, with no named city.
- **Beats.**
  1. **Mt 2:1-11**
     - `narr`: «Tiempo después, unos astrólogos visitaron al niño en una casa de Belén.»
     - `show`: [text] A house, not the stable (it "Jesucristo"). [staging] Optional; keep it brief and don't animate the "star".
  2. **Mt 2:13-15**
     - `narr`: «Un ángel le advirtió a José en un sueño. Esa misma noche huyeron a Egipto.»
     - `show`: [text] Night departure. [staging] A route SW along the coast road toward the Nile delta. The family travels as in lfb 701.
  3. **Mt 2:16**
     - `narr`: «Herodes, furioso, mandó matar a los niños pequeños de Belén.»
     - `show`: [staging] Show only Belén darkening; nothing graphic. jy 8's picture shows soldiers; we don't need it.
  4. **Mt 2:19-23**
     - `narr`: «Cuando Herodes murió, volvieron y se fueron a vivir a Nazaret.»
     - `show`: [text] Route back N to Nazaret, avoiding Judea (Arquelao).
- **Sound.** Night wind, donkey hooves on stone, quiet footsteps; desert wind on the way to Egypt.

### 7c. Baptism in the Jordan (autumn 29 E.C.)

- **Year/source.** it "Jesucristo": baptized "hacia la misma época del año 29 E.C." (Etanim), at about 30 years old.
- **Place.** The Jordán; Betania del otro lado del Jordán is where Juan was baptizing (Jn 1:28). Location unknown.
- **Illustrations.**
  - `lfb/2020/727`. Alt: «Después que Juan bautiza a Jesús, el espíritu de Jehová baja sobre él como una paloma».
    - Jesús waist-deep in a green river among lush trees, looking up; Juan beside him.
    - A white dove descends in a shaft of light.
  - `jy/2019/140`. Alt: «Jesús le pide a Juan que lo bautice, pero Juan no cree que deba hacerlo». Jesús and Juan on the riverbank.
- **Beats.**
  1. **Mt 3:13-15**
     - `narr`: «A los 30 años, Jesús fue desde Galilea al río Jordán para que Juan lo bautizara.»
     - `show`: Route Nazaret → the Jordán.
  2. **Mt 3:16; Lu 3:21, 22**
     - `narr`: «Juan lo sumergió en el agua. Al salir, mientras oraba, el espíritu de Dios bajó sobre él como una paloma.»
     - `show`: [text] Full immersion; the heavens open; a dove descends (lfb 727).
  3. **Mt 3:17**
     - `narr`: «Desde el cielo, Jehová dijo que Jesús era su Hijo amado y que lo aprobaba.»
     - `show`: [staging] Light from above. Do not depict God; text on screen at most.
- **Sound.** River flow, birds, a splash; a dove's wing flutter; a soft resonant swell.

### 7d. Mar de Galilea

**Calming the storm (31 E.C., derived).**

- **Source.** The it chart lists it between "31, Pascua" and "32, cerca de la Pascua", so the year 31 is derived; the chart doesn't state it. Place: "Mar de Galilea".
- **Route.** Mr 4:35–5:1: from near Capernaúm to "la otra orilla", the region of the gerasenos (E shore).
- jy 44: at nightfall, with other boats following. The lake is ringed by mountains; cold air drops onto warm water and brings sudden storms. Waves fill the boat. Jesús is asleep in the stern (Mr 4:38).
- **Illustration.** `jy/2019/480`. Alt: «Jesús calma una tormenta en el mar de Galilea».
  - Blue night tones: Jesús standing in a pitching boat with arms outstretched.
  - Apostles clinging to the sides; a towering wave behind.
- **Beats.**
  1. **Mr 4:35-37**
     - `narr`: «Al anochecer, Jesús y sus discípulos cruzaron el mar de Galilea. De pronto se levantó una tormenta muy fuerte.»
     - `show`: [text] A boat leaves Capernaúm heading E; wind drops off the mountains; waves fill the boat.
  2. **Mr 4:38**
     - `narr`: «Jesús dormía en la popa. Lo despertaron gritando que se hundían.»
     - `show`: [text] Jesús asleep in the stern.
  3. **Mr 4:39-41**
     - `narr`: «Jesús se levantó y le dio una orden al viento y a las olas. Al instante, el lago quedó quieto.»
     - `show`: [text] The wind stops instantly and the sea goes flat (jy 480 pose). [staging] Waves flatten outward in a ring.
- **Sound.** Gusting wind, slapping waves, water sloshing in the boat, shouts; sudden silence, then gentle lapping.

**Feeding the 5,000 (shortly before Passover 32 E.C.).**

- **Source.** lfb 83 and the it chart: "32, cerca de la Pascua (Jn 6:4)"; place "lado NE. del mar de Galilea". Lu 9:10: toward Betsaida.
- jy 52:
  - They sailed, probably from near Capernaúm, to a secluded spot E of the Jordán beyond Betsaida. Crowds ran along the shore and got there first.
  - It was spring, so the hills were green with grass. People sat in groups of 50 and 100.
  - 5 loaves and 2 fish fed 5,000 men plus women and children (perhaps over 10,000 in all). 12 baskets were left over.
- **Illustrations.**
  - `lfb/2020/817`. Alt: «Los apóstoles reparten comida a un gran grupo de personas». An apostle with a bread basket among families seated on green grass.
  - `lfb/2020/818`. Alt: «Un niño da a Jesús una canasta con panes y pescados».
  - `jy/2019/556`. Alt: «Jesús partiendo los cinco panes…». Shoreline with a boat, crowds, baskets.
- **Beats.**
  1. **Lu 9:10; Mr 6:32, 33**
     - `narr`: «Jesús se fue en barca con los apóstoles hacia Betsaida para descansar, pero miles de personas llegaron antes caminando por la orilla.»
     - `show`: [text] Boat crossing NE; dots of people moving around the N shore faster than the boat.
  2. **Mr 6:34-39; Jn 6:5-10**
     - `narr`: «Jesús les enseñó todo el día. Al atardecer, pidió que se sentaran sobre la hierba en grupos.»
     - `show`: [text] Green hillside; people arranged in blocks of 50 and 100. [staging] A grid of seated groups appears.
  3. **Jn 6:9-11**
     - `narr`: «Con cinco panes y dos pescados, Jesús oró, y los apóstoles repartieron comida para todos.»
     - `show`: [text] Jesús gives thanks and the apostles distribute (lfb 817).
  4. **Jn 6:12, 13**
     - `narr`: «Comieron unos 5.000 hombres, además de mujeres y niños, y sobraron 12 canastas.»
     - `show`: [staging] A counter "5.000+" and 12 baskets lined up.
- **Sound.** A crowd murmur on an open hillside, birds, breeze in the grass; baskets rustling, bread breaking.

**Walking on the water (the same night, spring 32 E.C.).**

- **Source.** The it chart: «Intentan hacer rey a Jesús; camina sobre el mar»; "lado NE. del mar de Galilea; Genesaret".
- jy 53:
  - The disciples row toward Betsaida and then Capernaúm; Jesús goes up a mountain alone to pray.
  - Before dawn, by moonlight, he sees them rowing against the wind after "unos cinco o seis kilómetros" (Jn 6:19).
  - Pedro walks, then sinks; Jesús takes his hand. When they get in, the wind stops. They land at Genesaret / near Capernaúm.
- **Illustrations.**
  - `lfb/2020/827`. Alt: «Jesús camina sobre el agua y le dice a Pedro que vaya hacia él». Stormy grey-blue sea; Jesús standing on the waves; Pedro stepping out of a boat with a mast.
  - `jy/2019/566`. Alt: «Pedro camina sobre el mar, pero empieza a hundirse; Jesús lo agarra». Night, moonlit waves, the boat behind.
  - `ia/2013/226`. Alt: «Pedro camina sobre el agua hacia Jesús, pero duda, se llena de miedo y empieza a hundirse». Pedro, frightened, in churning water under storm clouds.
- **Beats.**
  1. **Jn 6:14-17**
     - `narr`: «La gente quería hacerlo rey. Jesús subió solo a una montaña a orar, y los discípulos cruzaron el mar de noche.»
     - `show`: [text] A lone figure on a hillside; the boat heads W along the N shore.
  2. **Mr 6:47-50; Jn 6:19**
     - `narr`: «De madrugada, con viento en contra, vieron a Jesús caminando sobre el agua hacia ellos.»
     - `show`: [text] Moonlight, rough water; a figure walking on the waves toward the boat.
  3. **Mt 14:28-31**
     - `narr`: «Pedro bajó de la barca y caminó hacia él, pero tuvo miedo y empezó a hundirse. Jesús lo agarró de la mano.»
     - `show`: [text] lfb 827 / jy 566.
  4. **Mt 14:32-34**
     - `narr`: «Cuando subieron a la barca, el viento se calmó. Llegaron a Genesaret.»
     - `show`: [text] The sea calms; the boat lands on the NW shore.
- **Sound.** Night wind, oars creaking, waves; a splash and a cry; calm lapping.

### 7e. Entry into Jerusalén (Sunday, 9 Nisán, 33 E.C.)

- **Source.** jy 102: from Betania to Betfagué on the monte de los Olivos. A donkey and colt; cloaks on them; Jesús rides the colt. The crowd spreads cloaks and branches and shouts «¡Salva, rogamos! ¡Bendito el que viene en el nombre de Jehová!». Then the temple, and back to Betania for the night. it "Betania": "seguramente por el camino que cruzaba el monte de los Olivos desde Betania".
- **Illustration.** `jy/2019/1002`. Alt: «Jesús entra en Jerusalén montado en un burrito, y una multitud lo aclama como Rey».
  - A street crowd waving palm fronds and laying cloaks; Jesús in a white robe on a small donkey; a city wall/house at the left.
- **Beats.**
  1. **Mt 21:1-7**
     - `narr`: «Jesús salió de Betania. En Betfagué, sus discípulos le trajeron un burrito.»
     - `show`: Route Betania → Betfagué.
  2. **Mr 11:8-10**
     - `narr`: «Montado en el burrito, bajó del monte de los Olivos. La multitud ponía mantos y ramas en el camino y gritaba de alegría.»
     - `show`: [text] The procession down the W slope of the Olivos toward the city, growing as it goes (jy 1002). [staging] The camera looks W across the Cedrón to the temple.
  3. **Mt 21:10, 11**
     - `narr`: «Al verlo entrar, toda la ciudad se preguntaba quién era.»
     - `show`: [text] Entering the city; the crowd stirs.
- **Sound.** A joyful crowd, rustling palm branches, donkey hooves, distant city noise.

### 7f. Death and resurrection (14–16 Nisán, 33 E.C.)

- **Source.**
  - it "Jesucristo": died about 3 p.m. on Friday 14 Nisán 33 E.C.
  - The it chart: «Gólgota (Jerusalén)» for the death; burial the same day. The tomb is guarded on 15 Nisán; he is resurrected on 16 Nisán.
  - lfb 90/91 and jy 131/134.
- **Illustrations.**
  - `lfb/2020/878`. Alt: «Jesús cuelga del madero; cerca de él están de pie un oficial del ejército y algunos discípulos, como María y Juan».
    - The scene is framed between upright wooden stakes. Below them stand mourners, María, Juan and a Roman officer with a red crest.
  - `jy/2019/1248`. Alt: «Jesús le promete al delincuente… “Estarás conmigo en el Paraíso”».
    - Two men on single upright stakes, hands nailed above their heads, against a dark violet sky. **Use this form: one upright pole, no crossbeam.**
  - `wcg/2025/1131` (wcg ch. 46, María Magdalena). Alt: «María Magdalena abrazando a la madre de Jesús mientras miran a Jesús colgado en el madero…».
    - Seen from beside the base of a single dark upright stake under a stormy sky; Roman soldiers, religious leaders and mourners.
    - A good wide composition for the map; it doesn't show Jesús himself.
  - `lfb/2020/886`. Alt: «Las mujeres se sorprenden al ver que la tumba de Jesús está vacía».
    - A rock-cut tomb in a garden with olive trees; a large round stone rolled aside; one woman stooping to look in, another nearby.
- **Beats.**
  1. **Jn 19:16, 17; Mr 15:22**
     - `narr`: «Jesús fue llevado fuera de la ciudad, a un lugar llamado Gólgota.»
     - `show`: [text] From the city, out through a gate to a place outside the wall near a road. [staging] Don't pin it to a modern site.
  2. **Lu 23:33, 44, 45**
     - `narr`: «Allí lo clavaron en un madero. Al mediodía, todo se oscureció durante tres horas.»
     - `show`: [text] A single upright stake (jy 1248). Darkness over the land from about noon to 3 p.m. [staging] Keep the camera wide; dim the map lighting. No close-ups of wounds.
  3. **Jn 19:30; Mt 27:51, 54**
     - `narr`: «Por la tarde, Jesús murió. La tierra tembló, y en el templo la gran cortina se partió de arriba abajo.»
     - `show`: [text] An earthquake tremor; inside the temple the great curtain tears top to bottom. [staging] A camera shake; a quick cut to the temple.
  4. **Jn 19:38-42**
     - `narr`: «José de Arimatea puso el cuerpo en una tumba nueva, en un jardín cercano, y rodaron una gran piedra.»
     - `show`: [text] A garden tomb near the place; a large stone rolled across the entrance; later sealed and guarded.
  5. **Mt 28:1-6; Jn 20:1-18**
     - `narr`: «Al tercer día, temprano, unas mujeres encontraron la piedra quitada y la tumba vacía. Jesús había sido resucitado.»
     - `show`: [text] Dawn; the stone rolled aside; the empty tomb (lfb 886). [staging] Light grows over the garden; the map brightens. Don't depict the resurrection moment itself; the publications show only the empty tomb and the later appearances.
- **Sound.** Crowd noise outside the walls; low wind; a rumble for the darkness; a deep earthquake rumble and cracking; a heavy stone grinding into place; dawn birds; footsteps running from the garden.

---

## What the JW publications don't settle

- **Babel:** no year. Only "en los días de Péleg" (2269–2030 a.E.C.). The exact site of the tower within Babilonia/Sinar is unknown.
- **Sodoma:**
  - The year c. 1919 a.E.C. is derived, not stated.
  - Sodoma, Gomorra and Zóar have no fixed site. The JW map labels "Sodoma(?)". Perspicacia gives the S basin of the Dead Sea vs. the wadis E/SE; Zóar may be es-Safi.
  - The valle de Sidim is "perhaps" the bay S of El-Lisan, now under water.
  - Mamré is usually er-Ramat el-Khalil, but some put it further W.
- **Carmelo:**
  - The year is not given; it falls in Acab's reign, c. 940–920.
  - The exact spot of the contest on the ridge is not given; el-Muhraqa is tradition, not JW.
  - The water came "posiblemente" from the Mediterranean (ia).
  - The 30 km run is "al menos"; the exact road is not given.
- **607:**
  - The point of the breach is not stated.
  - The location of the king's-garden gate is ours, not from a JW map.
  - The exile route is not mapped in anything we saw.
  - No JW pictures of the siege or the captives were found (only lfb 584, the burning city). The Perspicacia GRABADO plates it cites are not in the cache.
- **539:**
  - Which palace held the feast is not said.
  - How the river was diverted comes only from Heródoto and Jenofonte, as Perspicacia quotes them. The Babylonian tablets confirm only the sudden fall "sin combate".
- **Pablo:**
  - Fenice could be Lutro or Fineka.
  - The exact wreck point in St Paul's Bay is not settled: one of two inlets, a sandbank "bañado por el mar por ambos lados", or two currents meeting.
  - The year is "alrededor del 58".
- **Jesús:**
  - The shepherds' field is not located.
  - The destination in Egypt is not given; the flight is dated "1 a.E.C. ó 1 E.C.".
  - The baptism spot and Betania del otro lado del Jordán have unknown locations.
  - Betsaida is et-Tell or el-ʽAraj, and the feeding meadow is "probably" just S of it.
  - The region of the gerasenos is Kursi, Gadara's district or Gerasa's district.
  - Betfagué's site is uncertain: the Perspicacia map uses an open circle.
  - The Gólgota and the tomb are unknown: outside the wall, "probablemente hacia el N.".
