# Jerusalén por épocas (y Jericó, breve), para el modelo 3D del mapa

This is research for the 3D city. It uses JW publications only, with TNM spelling and JW chronology. Years are signed integers, as in `events.json` (negative means a.E.C.).

The data is in `jerusalem.json`, next to this file. It is built by `jerusalem/scripts/build.mjs` from points read off JW map images, and you can rerun it with `node build.mjs`. Local copies of the sources are in `jerusalem/docs/` (HTML) and `jerusalem/img/` (images). Preview plots are in `jerusalem/img/preview_*.png`.

**Every position is approximate.** The JW maps are schematic: expect errors of 30 to 100 m, and more where noted.

## 1. Sources used

- **Perspicacia** articles: «Jerusalén», «Puerta, paso de entrada», «Templo», «Muros», «Casa», «Calle», «Palacio», «Palacio del gobernador», «Casa del Bosque del Líbano», «Pórtico», «Torre», «Antonia, Fortaleza», «Betzata», «Siloé», «Guihón», «Gólgotha», «Ofel», «Sión», «Jebús», «Moria», «Estanque», «Estanque del Canal», «Columnata de Salomón», «Herodes» and «Jericó».
- **Perspicacia maps and colour supplements.** These are the key sources.
  - Mapa «Jerusalén durante los reinados de David y Salomón», it-1 p. 752, `it-1/2020/423`. It is in the supplement «Ciudad de Jerusalén (David y Salomón)», doc 1200001398.
  - Mapa «Puertas de Jerusalén», it-2 p. 759, `it-2/2020/9`. It shows the walls of Ezequías and Manasés and every gate in Nehemías.
  - Mapa «Guihón durante los reinados de David y Salomón», it-1 p. 1068, `it-1/2020/437`. It shows David's house, the tunnel and the canal.
  - Mapa «La Jerusalén del primer siglo», it-2 p. 542, `it-2/2020/293`, with the temple diagram `it-2/2020/297`. They are in the supplement doc 1200003304.
  - «El templo de Salomón», plan and interior: `it-1/2020/414` and `/416`.
  - The illustration of Senaquerib's envoy before the walls: `it-1/2020/523`.
  - A photo of a Jerusalén house: `it-2/2020/496`.
  - Map «Jerusalén y sus alrededores» (region only): `it-2/2020/35`.
- **TNM study edition appendix**: B7, B8 «El templo de Salomón» (`nwtsty/2026/100`), B11 «El monte del templo en el siglo primero» (`/116`) and B12, whose map «Jerusalén y alrededores» is in `/117`.
- **Study-edition 2026 gallery**:
  - «Una casa del siglo primero» (518)
  - «Típicas casas de techo plano» (542)
  - «El cuarto de arriba» (616)
  - «El mercado» (614)
  - «Pórtico de Salomón» (780)
  - «Entrada al templo de Herodes» (653)
  - «La parte más alta del templo» (670)
  - «Piedras del monte del templo» (642)
  - «Estanque de Betzata» (749)
  - «Estanque de Siloam» (758)
  - «El muro que había en medio» (1057)
  - «El Sanedrín» (648)
  - «Betfagué, monte de los Olivos y Jerusalén» (731)
  - «Valle de Cedrón» (752)
  - «Valle de Hinón» (544)

  All of these are at `https://wol.jw.org/es/wol/mp/r4/lp-s/nwtsty/2026/N`.
  - **Not found:** «Jerusalén en el siglo primero». I swept media docs 1001071990–1001072345 and the chapters of the Gospels and Hechos, and it isn't there. The Perspicacia plate «La Jerusalén del primer siglo» takes its place.
- **lfb**:
  - lesson 43: David's palace
  - lesson 44: the temple, `lfb/2020/447`, `/450`, `/439`
  - lesson 58: the city burning in 607, `/584`, which is the best view of a whole city before the exile
  - lesson 67: Nehemías' wall, `/665`
  - lessons 72 and 76: temple courts, `/709`, `/747`
  - lesson 89: the courtyard of the high priest's house, `/871`
- **wcg 2025**:
  - ch. 40 Nehemías: the wall being rebuilt, `wcg/2025/987`
  - ch. 26 Natán: David's roof (azotea)
  - ch. 33 Jehoiadá: the temple
  - ch. 35 Manasés: fortifies Jerusalén
- **TNM 2 Crónicas 3:4** with its footnote: the pórtico is 20 codos high; some manuscripts say 120.

## 2. How the coordinates were made (georeferencing)

I read pixel points off each JW map, using grid overlays (`scripts/grid.cjs`). I then fitted a transform from pixels to metres around the Dome of the Rock, using real control points. Those real coordinates come from OpenStreetMap or from standard site positions, and they are used only as anchors.

| Map | Fit | Control points | Residuals | Scale |
|---|---|---|---|---|
| David y Salomón (DS) | affine, exact | temple house = Dome of the Rock 31.77802, 35.23530 (Perspicacia: Solomon's temple «probablemente» there); Guihón 31.7731, 35.2366; lower pool / Birket el-Hamra 31.7704, 35.2350 | 0 (exact); En-roguel then comes out 182 m off, because the map squeezes the south | ≈0.5 m/px |
| Guihón (GH) | similarity with rotation | Guihón; Birket Silwan 31.7708, 35.2346; lower pool | 5 / 31 / 26 m | 0.28 m/px |
| Puertas (PU) | similarity, north up | temple house; Guihón; En-roguel (Bir Ayyub) 31.7675, 35.2349 | 31 / 48 / 17 m | 1.455 m/px |
| Primer siglo (FC) | affine | the 4 corners of the Temple Mount (OSM polygon); Betzata (OSM); Fasael = base of the «Torre de David» 31.7763, 35.2283 (it «Torre»: the modern tower incorporates Fasael) | 7–35 m | ≈1.2 m/px |
| B12 | affine | the 4 platform corners | ≈9 m | ≈3.4 m/px |

Checks:
- **FC map:** Guihón comes out 6 m from the real spring, Siloam 58 m off, Betzata 9 m off.
- **B12:** Siloam comes out 22 m off and Betzata 21 m off.
- **Guihón–En-roguel on PU:** 702 m. Perspicacia says «c. 700 m».
- **Text distances against PU:** these do **not** match.
  - Esquina–Efraín: 242 m on the map, but the text says 400 codos (178 m).
  - Valle–Montones de Ceniza: 619 m on the map, but the text says 1.000 codos (445 m).
  - I kept the terrain fit. The other choice, a scale of about 1.07 m/px, would put the west wall in the middle of the western hill instead of on the edge of the Hinón. With the terrain fit, the Puerta de la Esquina falls about 50 m from the Jaffa Gate. That matches it «Torre»: Herodes' palace stood «cerca del lugar de la antigua Puerta de la Esquina».
- **Hezekiah's tunnel on GH:** about 440 m. Perspicacia says 533 m. My traced line is simpler than the real winding tunnel.
- **Temple of the first century:** FC draws the sanctuary about 90 m **north** of the Dome, and B12 draws it about 90 m **east**. The two maps disagree, so I placed every temple at the Dome, following the text of Perspicacia.
- **City of David east wall:** on DS (David and Salomón) it runs lower down the Cedrón slope, just above Guihón. On PU (the time of Nehemías) it runs about 50–70 m further west, on the crest. I kept each map in its own era, so the wall shifts between eras.
- **I did not use the OSM "Ein Rogel" points:** they are about 1.2 km to the southwest and are not the spring.

## 3. Eras (JW chronology)

| id | from | until | Walls from |
|---|---|---|---|
| `salem` | -1943 | -1473 | DS, south lobe (walls a modelling choice; see `~/trivia-research-cache/research/jerusalem-early.md`) |
| `jebus` | -1473 | -1070 | DS, south lobe (Jebusite wall above the shaft, Perspicacia «Jerusalén») |
| `ciudad-de-david` | -1070 | -1027 | DS, south lobe only |
| `salomon` | -1027 | -830 (approx.) | DS, full ring |
| `reino-dividido` | -830 | -732 | PU west/south/east + DS north arc (spliced) |
| `ezequias-manases` | -732 | -607 | PU full ring |
| `destruida` | -607 | -455 | same ring, `state: "razed"` |
| `nehemias` | -455 | -37 | PU full ring |
| `siglo-primero` | -37 | 70 (snapshot of 33 E.C.) | FC |

Where these depart from the brief:
- **Era (c).** Perspicacia dates Ezequías to 745–717 and Senaquerib's attack to **732**, not about 700.
  - The western hill was already walled **before the 8th century**. Under Amasías (858–830), 400 codos of the Muro Ancho were broken down. Under Uzías (829–778), towers were added at the Esquina and Valle gates.
  - Ezequías' wall is only the west side of the «segundo barrio», up to the Puerta del Pescado (the dotted line on PU).
  - Manasés added the north, northeast and east (the dashed line), «al oeste de Guihón». I dated this to about -680, which is a guess.
  - The tunnel may be earlier than the attack: Perspicacia calls it perhaps «un proyecto en tiempo de paz».
  - So (c) is split into `reino-dividido` and `ezequias-manases`.
- **End of era (b).** JW gives no date for when the western hill was walled. -830 is the latest date the texts allow.
- **Era (f).** This is the city of 33 E.C., with two walls and the Betzata pool outside them. The third wall, of Herodes Agripa I (c. 41–44), is in `inner_walls` with `from: 41`.
- **Dates in the temple's story:**
  - Solomon's temple: built 1034–1027, inaugurated 1026 (B8). Government buildings: 1027–1014.
  - Back from exile: altar in 537, foundations in 536, finished in 515.
  - Herodes: controls Jerusalén from 37/36. Temple rebuilt from his 18th year (about -17, from Jn 2:20).
  - Destroyed in 70.

### (a) Ciudad de David, -1070

- **Wall:** the Jebusite ring at the south end of the eastern ridge. It is bounded by the Cedrón and the Tiropeón, and on the north by a cross wall with a gate. Before -1070 this same ring was Jebús.
- **Gates (DS map):**
  - Agua (11), by Guihón
  - Fuente (12), at the south tip
  - Occidental (13)
  - an unnamed north gate
- **Buildings:**
  - **«Casa de David»**: a walled compound with rounded corner towers (as GH draws it), about 60 × 57 m. Inside are David's palace of cedar and hewn stone, built by Hiram's workmen, with an azotea (2 Sa 5:11; 11:2), and the **tent of the Ark**.
  - **Threshing floor of Arauna**: on the site of the later temple, late in David's reign.
  - **Millo / «el Montículo»**: Perspicacia says it is «imposible de identificar hoy». Not modelled.
- **Water:** the «túnel del agua» (Warren's shaft): a channel of about 20 m, a vertical shaft of about 11 m and a sloping passage of about 39 m (it «Guihón»).

### (b) Salomón, -1027

- **Wall:** the DS ring takes in the Ofel and the monte Moria. The old cross wall becomes an inner wall.
- **Gates:** Ovejas (14, north), Inspección (15) and Caballos (16) on the east; Agua, Fuente and Occidental.
- **Temple** (codo 44,5 cm):
  - **The house:** Santo 40 × 20 codos, 30 high; Santísimo a cube of 20. Side rooms in 3 storeys on three sides; upper rooms above. White ashlar cut at the quarry.
  - **Inside:** cedar carved with cherubs, palm trees and flowers, all covered in gold; juniper floor.
  - **Pórtico:** 20 × 10 codos. **Height 20 codos (TNM)**. Perspicacia says 120; I used the TNM, which matches the B8 drawing.
  - **Jakín and Boaz:** 18 + 5 codos, copper, with lily-shaped capitals covered by a network.
  - **Copper altar:** 20 × 20 × 10 codos, with a ramp on the south (B8).
  - **Mar fundido:** 10 codos across, on 12 bulls, southeast of the house.
  - **Carts:** 10 copper carts. **Copper platform:** 5 × 5 × 3 codos.
  - **Inner court:** walls of 3 rows of hewn stone and 1 of cedar beams; dining rooms with columns (comedores).
  - **Great court** around it.
- **Palace complex, south of the temple** (map numbers 3–8):
  - **Pórtico del Trono:** closed, lined with cedar.
  - **Pórtico de las Columnas:** 50 × 30 codos, with a front porch.
  - **Casa del Bosque del Líbano:** 100 × 50 × 30 codos. Stone walls; 4 rows of cedar columns; cedar rooms in 3 storeys with facing light openings; square doors and windows. It was also an arsenal of gold shields.
  - **Salomón's palace**, with foundation stones of 8–10 codos.
  - **House of Faraón's daughter.**
  - **The long staircase** up to the courts.
- **Water:** the Siloé canal (believed to be from Salomón's reign): a trench covered with slabs, falling 4–5 mm per metre, ending in the lower pool.

### (c) Reino dividido (-830) and Ezequías–Manasés (-732)

- **Ring:** the PU map, from the Puerta de la Esquina clockwise:
  - Esquina, with the Torre de los Hornos de Cocer and a tower of Uzías
  - Muro Ancho
  - Efraín, with its public square
  - Ciudad Vieja (perhaps the «Puerta del Medio»)
  - Ezequías' wall north to the Pescado gate
  - Manasés' wall: Torre de Hananel, castle, Torre de Meah, Ovejas (perhaps the Puerta de Benjamín), Guardia, Inspección, Caballos
  - Ofel, Agua, Fuente, the Jardín del Rey with the «muro doble», Montones de Ceniza (the Tiestos gate)
  - the south wall to the Valle gate, with a tower of Uzías
- **Inner walls:** the old north wall, from the Ciudad Vieja gate to the temple, and the old west line of the Ciudad de David.
- **Not shown on the map; placed from the text only:**
  - the Contrafuerte tower
  - the Patio de la Guardia and the Casa del Rey, on the Ofel
  - the Estanque del Rey
- **Water:** Ezequías' tunnel: about 533 m, 1,8 m high on average, at times only 50 cm wide. It ends at the Siloam pool (Birket Silwan). The lower pool is the Estanque del Canal.
- **Look:** the Senaquerib plate shows tall walls of pale ashlar with square towers and stepped battlements. lfb 58 shows a dense city of flat-roofed boxes, crenellated walls with towers, and a gate with a ramp.

### (d) Destruida, -607

- **Same ring, razed.** The breach was made on 9 Tamuz 607 a.E.C. On 10 Ab Nebuzaradán burned the temple and the large houses and pulled down the walls.
- **The temple site:** ruins, then the altar again from -537, then Zorobabel's temple from -515: 60 codos high and 60 wide, with 3 rows of large stones and 1 row of timber.

### (e) Nehemías, -455

- **Wall:** the same PU ring and gates. It was rebuilt in 52 days.
- **The order of Nehemías 3** is listed in the JSON (`nehemiah3_order`).
- **Places named in the account:**
  - the castle north of the temple, the site of the later Antonia (Ne 2:8)
  - the public squares at the Agua gate (Esdras' reading) and the Efraín gate (booths)
- **Look:** wcg 40 and lfb 67 show walls of large squared, sand-coloured limestone blocks and crenellated towers, with timber scaffolding, ropes and pulleys during the work.

### (f) Siglo primero (33 E.C.)

- **Ring (FC map):** Herodes' palace towers (NW) → the west wall down to the Hinón → the south wall → the southeast (Siloam) → up the Cedrón to the platform → the platform's east wall → its north side → Antonia → the second wall around the northern «Casas» quarter → back to the towers.
- **Inner walls:**
  - the first wall's north stretch, from the towers to the platform. Its west end is the Puerta de Genat (?), which Perspicacia links to the old Efraín gate.
  - a wall along the west of the Tiropeón, between the upper and lower city (drawn on FC)
  - the third wall, from 41
- **Gates of the Temple Mount**, from Perspicacia «Puerta» (real archaeological positions):
  - Julda, double and triple, on the south
  - Robinson's Arch (a stair down to the Tiropeón)
  - Barclay
  - Wilson's Arch (a bridge over the Tiropeón; perhaps the Coponio gate)
  - Warren
  - Tadi on the north (its position is invented)
  - the east gate (the Golden Gate, by tradition)
  - The Puerta Hermosa is the east gate of the Patio de las Mujeres.
- **Buildings, from B11, Perspicacia and the gallery:**
  - **Platform:** ashlar retaining walls; the lower courses are about 90 cm tall.
  - **Patio de los Gentiles:** paved.
  - **Pórtico Real:** 162 Corinthian columns in 4 rows and 3 aisles, with a red-tiled gabled roof.
  - **Pórtico de Salomón:** 2 aisles of marble columns, on the east.
  - **Soreg:** a stone lattice 3 codos high, with warning stones.
  - **Patio de las Mujeres:** 14 steps up, with a storeroom in each corner and 13 trumpet-shaped treasury chests.
  - **Patios de Israel / de los Sacerdotes:** 15 semicircular steps; gate towers on the north and south; an altar of unhewn stones, 32 × 32 codos.
  - **Sanctuary:** its front is wider (wings of 20 codos), covered in gold and dazzling at sunrise. Golden doors 55 × 16 codos; floor 12 steps above the court. Height: «15 pisos». I used 100 codos (about 44 m), which is Josefo's figure, not JW's.
  - **Antonia:** on a rock 22 m high, with walls of 18 m and 4 towers (three of 22 m, the southeast one 31 m); a central court; stairs down to the temple courts.
  - **Herodes' palace / the governor's residence:** walls of 13 m with towers; peristyles, groves, rooms for a hundred; 3 towers at its NW corner (Fasael is the one that survives).
  - **Sala del Sanedrín (?):** seats of stone in 3 rows in a semicircle.
  - **From B12, all marked (?):** Palacio de Antipas, Casa de Caifás, Gólgota, Getsemaní, Akéldama.
  - **Gólgota (?)** is placed about 40 m west of the FC second wall. The B12 dot fell right on the FC wall, because the two maps differ there; B12 draws it just outside the wall's west face.
  - **Pools:** Betzata, a double pool of 46 × 92 m with 5 porticoes, outside the wall; Siloam, the large stepped pool found in 2004.
  - **The aqueduct** to Wilson's Arch.
- **Not placed:** the theatre, gymnasium and hippodrome. Perspicacia names them but gives no position.

## 4. Houses, streets and markets (from the illustrations, in our own words)

- **Iron Age, eras a–d** (it «Casa», lfb 58, the house photo):
  - Stone houses, or mudbrick on 2–3 courses of stone.
  - Walls about 1 m thick and whitewashed; rooms 3,5–4,5 m square.
  - A courtyard with an oven and a cistern.
  - Small rectangular windows, with lattices on the street side; wooden doors turning on pivots.
  - Flat roofs: beams, then branches, then rolled clay, with a parapet (Dt 22:8).
  - Outside stairs or a ladder; a roof room on some.
  - Rich houses: cedar panelling painted vermilion.
- **First century** (nwtsty 518, 542, 616; lfb 89):
  - **Houses:** one-room houses of plastered stone or mudbrick. Inside, wooden posts carry the roof beams, and the roof is made of reeds and rolled earth. A ladder outside.
  - **Roofs:** dense clusters of roofs with parapets. On them: jars, mats, flax drying, clay ovens, awnings and vine pergolas.
  - **Upper rooms:** two-storey stone houses with an outside stone stair to the upper room.
  - **Rich houses (upper city):** an arcaded court with a gallery and railing.
- **Streets and markets:**
  - Narrow, winding streets, unpaved; the «calle de los panaderos» (Jer 37:21).
  - Public squares inside the gates.
  - The fish market by the Pescado gate (Ne 13:16).
  - In the first century (nwtsty 614), markets in narrow streets with cloth awnings and stalls blocking the way.
  - The FC map marks «CASAS» in the upper city and in the north quarter.

## 5. JSON schema (`jerusalem.json`)

- **`conventions`:** the rules for coordinates, years, `yaw_deg`, the codo and images.
  - **`yaw_deg`:** the compass bearing (clockwise from north) that the building's front or main door faces. `w_m` is the width across the front and `d_m` the depth.
  - Long things (a stair, a stretch of wall) take their yaw along their length, so their length is `d_m`.
  - The temple axis is at **84°**, because the platform is turned about 6°.
- **`georef`:** the scale and residuals of each fit.
- **`eras[]`:**
  - `{ id, name, from, until, note, walls, inner_walls[{name, path, from?}], gates[{name, lat, lon, refs, tower?, note?, temple?}], buildings[...], water[...], extras[...], houses{description, images} }`
  - `walls` is a single outer ring.
  - Buildings can carry their own `from`/`until`, `polygon`, `approx` and `note`.
  - `destruida` has `state: "razed"`.
- **FC ring snapped:** where it meets the Temple Mount (NE and SE corners, the Antonia junction, the east end of the first wall), the ring is moved onto the real corners, so there is only one east wall.
- **Flat areas go in `extras`, not `buildings`:** the segundo barrio, the plazas, Gólgota, the city districts and Getsemaní, each with a `point`.
- **`build.mjs` checks the data** and prints «validation ok»:
  - Gólgota, Betzata, Getsemaní and Akéldama are outside the 33 E.C. ring.
  - Siloam, Caifás, Antipas and the Sanedrín are inside it.
  - Guihón is outside the earlier rings, and Birket Silwan is inside the ring of Ezequías.
  - Every city gate is within 15 m of a wall.
  - No field is missing.
  - The tent of the Ark has `until: -1026`.
- **`images`:** wol URLs, for reference only. Do not copy them into the app.
- **`jerico`:** a brief entry, described in section 6.

## 6. Jericó (brief)

`jericho.md` already covers the regional layout (Guilgal, the crossing, Adán, Sitim) and what the illustrations look like. It has no wall plan, so I added one to the JSON.

- **No JW text gives a size or a plan.** The texts only say:
  - Jericó «no era tan grande»
  - it was «rodeada por una enorme muralla», tall
  - in the lowlands, walls and houses were of mudbrick (it «Ladrillo»)
  - some houses stood on the wall (it «Casa»; Jos 2:15)
- **The ring** is my modelling choice: an ellipse of about 300 × 150 m, turned 15°, centred on Tell es-Sultan (31.8711, 35.4440).
- **Rahab's house** is on the west side, because the spies fled to the hill country. The Bible doesn't say which side.
  - Window facing out; flax on the roof.
  - Her stretch of wall is the only one left standing (Jos 6:22, 23).
- **The gate** is put on the east; this is a choice, not a source.
- **Look:** use `jericho.md` §3 for the details, such as the sloping stone base and the crenellated mudbrick wall.

## 7. What is uncertain

- **All coordinates:** the maps are schematic, so allow 30–100 m. Positions marked `approx: "solo por el texto"` are not drawn on any map.
- **Where era (b) ends** (-830): no JW date.
- **The `reino-dividido` ring** is spliced from two maps; it may be off by about 50 m near the temple.
- **Manasés' wall date** (-680) is a guess.
- **Building sizes** not given in the Bible were scaled from the maps, and are rough:
  - David's compound
  - Salomón's palace
  - the House of Faraón's daughter
  - the stair
  - the courts
  - the Herodian courts (FC/B11 proportions; Mishnah-like)
- **Heights** of palaces and walls are guesses, except where a source gives one: the Antonia, Herodes' palace walls, the temple dimensions.
- **Height of the Herodian sanctuary:** «15 pisos» comes from the gallery; 100 codos is Josefo's figure.
- **Text against map:** the Bible distances (400 and 1.000 codos) don't fit the PU map. The tunnel traced on GH is short of 533 m.
- **Uncertain identifications:** Gólgota, Getsemaní, Akéldama, the Casa de Caifás, the Palacio de Antipas and the Sanedrín are all marked (?) in JW sources.
- **Not modelled:** the Hasmonean changes (-165 to -37) and Herodes' building before 33 E.C. that has no location (theatre, hippodrome).
- **Not found:** the gallery item «Jerusalén en el siglo primero».
