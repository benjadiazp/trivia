# Caminos antiguos por época, para el mapa bíblico

This is research for painting roads on the 3D map terrain. It uses JW publications only, with TNM spelling and JW chronology. Years are signed integers, as in `events.json` (negative means a.E.C.).

The data is in `roads.json`, next to this file. `roads/scripts/build.mjs` builds it. To rerun it, `cd roads && node scripts/build.mjs`: the SVG paths are relative to `roads/`. The scripts need the `sharp` and `pngjs` packages from the repo's `node_modules`, read through an absolute path.

- **Downloads:** `roads/img/` holds the map SVG and JPG files, and `roads/html/` holds the WOL pages.
- **Previews:** `roads/img/crop/pv_*.png` show each named road drawn back onto its source map.

## 1. The main finding: the TNM maps have the roads as vectors

The TNM appendix maps on WOL come as **SVG**: `wol.jw.org/es/wol/mp/r4/lp-s/nwt/2019/N`, and the JPG is at N+1. Each SVG has the roads as their own stroke paths, in a tan colour.

- A thicker stroke marks a main road. A thinner one marks a secondary road.
- The 2026 study edition (`nwtsty/2026/N`, about N−13) serves **byte-identical** SVGs, so 2019 and 2026 are the same and the most recent source is used either way.
- Map text is drawn as glyph shapes, not as text. I identified town dots by eye on overlays.

| Map | SVG (2019 / 2026) | Era painted | Road strokes | Control points | Fit |
|---|---|---|---|---|---|
| B2 «Génesis y los viajes de los patriarcas» (main map) | 100 / 87 | patriarchs → (Mesopotamia, Siria: no later map) | `c59` main, `c57`/`c72` secondary | 30 towns, 2nd-order polynomial | median ≈2 km; Mari 9 km, Asur 11 km |
| B2, Canaán inset | same | patriarchs | `c72` paths 238–253, clipped to the inset | 8 | ≤1.2 km |
| B3 «El éxodo de Egipto» | 102 / 89 | exodus; Sinaí and Négueb | `c6` main, `c5` secondary | 10 (affine) | 0–5 km in the east; **the west of Sinaí rests on Menfis alone** (leave-one-out 40 km) |
| B4 «La conquista…» | 104 / 91 | conquest | `c1`, `c2` main, `c3` | 25 | ≤1.5 km (Aroer 4) |
| B6 «La ocupación de la Tierra Prometida» | 108 / 95 | the Judges, and all the Israelite period (B7 draws **no** roads) | `c1`, `c2` main, `c3`, `c4` | 25 | ≤1.7 km (Beer-seba 2.3) |
| B10 «Israel en tiempos de Jesús» | 126 / 113 | Roman Israel | `c4`–`c6` main, `c3` | 41 | ≤1.8 km (Caná and Sarepta 3) |
| B13 «La difusión del cristianismo» | 162 / 149 | Roman empire, first century | `c50`–`c52` main, `c35` | 45, 2nd-order | median ≈2.5 km. Tarso 10 km and Laodicea or Colosas 9 km come out far off: the map is schematic there. Listra and Pátara miss by 14–27 km and no road touches them, so they are **not** pinned |

**How the coordinates were made.**

1. I parsed each path, applied its matrix, and flattened the curves.
2. I fitted a least-squares transform from map units to lat/lon on the town dots. The dots' real coordinates come from `places.json`, or from standard site positions used only as anchors.
3. A fading inverse-distance correction then puts every control dot exactly on its coordinate.
4. Roads cut at frame edges are joined, and so are roads that cross between vertices.
5. A router (Dijkstra) follows the drawn roads between the places each text names.
6. Where the map draws a town a few km beside its own road, the road is pulled through the town. The limit is 4 km, or 10 km on the small-scale maps. The pull is done once, on the whole network, so named roads and network strokes stay together. The build checks that every `via` town from `places.json` has a vertex on its exact coordinate, and none fails. A list of towns stays beside the road on purpose:
   - Nazaret: Perspicacia says no route passed through it.
   - Naín, Caná, Listra, Tiatira, Filadelfia de Asia, Cadés, Edréi, On, and the Puertas de Cilicia.
7. Lines are simplified to 0.2 km, or 0.8 km on B2 and B13, keeping the town vertices. They are then densified so that points are at most 10 km apart.
8. Points that a small-scale coast leaves in the sea are moved to the nearest land within 10 km. Each road's `notes` says how many were moved.

**Checks.**

- **The same road on two maps:**
  - The ridge road, B2 inset against B6: median 0.4 km, at most 2.2 km.
  - Hebrón to Jerusalén, B6 against B10: 0.5 km.
  - Camino del Rey, B4 against B6: 0.3 km. B3 against B6: 3 km.
  - Jericó to Hesbón, B2 inset against B6: 1.9 km.
  - Meguidó to Hazor differs by 13 km between B4 and B6. B4 has no direct road there, so the router goes around.
- **Elevation:** I sampled every point and midpoint against the cached terrarium tiles. Before the correction in step 8, about 65 samples sat offshore, all on small-scale coasts: the coast north of Sidón, the Orontes mouth, the gulf of Iskenderun, Mileto and the Nile delta. After it, only 17 midpoints between two moved points remain offshore, at most a few hundred metres to 1–2 km out.

## 2. What is in `roads.json`

- **`roads`, 39 named entries.** Each has:
  - `id`, `name` (Spanish), `from`, `until` and `fromApprox`
  - `kind`
  - `via`: the place ids it passes, with `~` for ids not in `places.json`
  - `lengthKm` and `points` ([lat, lon])
  - `geometry`: which map and which waypoints it was traced from, or "interpolated"
  - `sources`, `certainty` and `notes`. The notes include the router's warnings, for example a town that is N km off the drawn road.
- **268 unnamed network entries** (`network`: B2, B2i, B3, B6, B10 or B13): the road strokes each map draws, with that map's era. Paint these as the general road net, and the named roads on top.
  - Each network is clipped to the area of its own control points, plus a margin.
  - Where a larger-scale map covers the same place, the smaller one ends the year before the larger one begins: B3 ends at −1468 in Canaán, B2 at −1514 in Sinaí and at −101 inside B13's area, and B13 at −64 inside Israel. If the two maps cover the same years, the smaller one is removed there. The order of scale is B10 > B6 > B2 inset > B3 > B13 > B2.
- **`kind`:**
  - `paved-roman`: only where a text says the road was paved, which is the Vía Apia and the Vía Egnatia. The Camino del Rey has `pavedFrom: 101 (approx)`, because Trajan paved it in the 2nd century.
  - `roman` and `roman-main`
  - `highway`: a main or trade route, drawn thick
  - `track`: a secondary road or caravan route
- **Eras:**
  - **`-2100` with `fromApprox`** means "already there for the patriarchs (B2)". It is not a construction date. For named roads with an approximate date, `from` is raised to the latest `from` of the `places.json` towns the road passes, so a road never appears before its towns. For example, `ruta-eufrates` starts at −2078 because of Ur, `tiro-damasco` and `camino-costa-fenicia` at −1467 because of Tiro, and `siria-cilicia-efeso` at −6. Drop this step if you'd rather show the roads earlier.
  - **Canaán** switches from the B6 geometry (until −64) to B10 (from −63, when Rome took Jerusalén; see B9). Roads that keep one geometry for all eras say so in `notes`.
  - **`until: null`** means the road is still drawn on the last map that covers that area. Mesopotamia, Siria, Sinaí and Négueb appear on no later map with roads. A road that is missing from a later map is **not** evidence that it closed.

### Named roads

| id | name | from | until | kind | km | certainty |
|---|---|---|---|---|---|---|
| ruta-eufrates | Ruta del Éufrates (Ur–Babilonia–Mari–Alepo) | −2078~ | — | highway | 1110 | medium |
| abrahan-ur-haran | Camino de Abrahán de Ur a Harán | −1945~ | — | highway | 1212 | medium |
| haran-damasco | Ruta de Harán a Damasco por Carquemis | −1943~ | — | highway | 691 | medium |
| ruta-tadmor | Ruta del desierto por Tadmor | −1943~ | — | track | 462 | medium |
| ninive-haran | Ruta de Nínive a Harán y Carquemis | −1950~ | — | track | 470 | medium |
| babilonia-ninive | Ruta del Tigris | −2100~ | — | track | 468 | medium |
| damasco-hazor | De Damasco a Canaán por Hazor | −1943~ | −64 | highway | 92 | high |
| regreso-babilonia | Regreso desde Babilonia (camino largo) | −537 | −468 | highway | 1507 | low |
| camino-tierra-filisteos | Camino a la tierra de los filisteos | −2100~ | — | highway | 378 | medium |
| camino-a-sur | Camino a Sur | −1915~ | — | track | 423 | medium |
| camino-mar-rojo | Camino del mar Rojo | −1513~ | — | track | 156 | low |
| camino-del-rey | Camino del Rey | −1943~ | −64 | highway | 539 | medium |
| camino-del-rey--romano | Camino del Rey (época romana) | −63 | — | highway | 240 | medium |
| camino-de-basan | Camino de Basán (part of the Camino del Rey) | −1473 | −64 | highway | 137 | medium |
| camino-del-mar | Camino del Mar | −1943~ | −64 | highway | 307 | high |
| camino-del-mar--romano | Camino del Mar (época romana) | −63 | — | highway | 331 | medium |
| camino-costa-fenicia | Camino de la costa (Akkó–Tiro–Sidón) | −1467~ | — | highway | 85 | high |
| ruta-montanosa | Ruta de la región montañosa (Beer-seba–Dotán) | −1750~ | −64 | highway | 161 | high |
| ruta-montanosa--romano | Ruta de la región montañosa (época romana) | −63 | — | highway | 132 | high |
| jerusalen-galilea | Ruta directa de Jerusalén a Galilea por Samaria | −63 | — | highway | 123 | medium |
| jerusalen-jerico | Camino de Jerusalén a Jericó (subida de Adumim) | −1467 | — | highway | 25 | high |
| raba-jope | Ruta de Rabá a Jope (Jericó, Jerusalén, Bet-horón) | −1467 | −64 | highway | 136 | medium |
| jerusalen-emaus | Camino de Jerusalén a Emaús | −63 | — | roman | 15 | low |
| jerusalen-jope | Camino de Jerusalén a Jope por Lida | −63 | — | roman | 60 | medium |
| jerusalen-cesarea | Jerusalén–Antípatris–Cesarea | −9 | — | roman | 106 | medium |
| jerusalen-gaza | Camino que baja de Jerusalén a Gaza | −63 | — | roman | 87 | low |
| galilea-nazaret-cana-capernaum | Nazaret–Caná–Capernaúm | −63 | — | track | 46 | medium |
| capernaum-cesarea-filipo-damasco | Capernaúm–Cesarea de Filipo–Damasco | −63 | — | roman | 116 | medium |
| tiro-damasco | Ruta de Tiro a Damasco por Dan | −1467~ | — | track | 116 | medium |
| caravana-galaad-egipto | Caravanas de Galaad a Egipto por Dotán (Gé 37:25) | −1750~ | −64 | track | 280 | low |
| damasco-jerusalen-saulo | Jerusalén a Damasco (Saulo) | −63 | — | roman | 239 | low |
| via-apia | Vía Apia | −312 | — | paved-roman | 522 | high |
| puteoli-capua | Puteoli–Capua | −312~ | — | roman | 71 | medium |
| via-egnatia | Vía Egnatia | −145~ | — | paved-roman | 497 | high |
| siria-cilicia-efeso | Ruta principal de Siria a Éfeso | −6~ | — | roman | 1163 | medium |
| valle-lico | Éfeso por el valle del Lico | −100~ | — | roman | 199 | medium |
| perga-antioquia-pisidia | Perga–Antioquía de Pisidia | −100~ | — | roman | 168 | low (interpolated) |
| troas-ason | Troas–Asón | −100~ | — | roman | 33 | low (interpolated) |
| ciudades-apocalipsis | Las siete congregaciones de Asia | −100~ | — | roman | 612 | medium |

## 3. What the sources say (our own words)

### Names

- **Camino del Mar:**
  - The TNM has «el camino junto al mar» in Isa 9:1 and «el camino que va al mar» in Mt 4:15.
  - Perspicacia («Capernaum», «Beer-seba», «Calzada, camino») says «Camino del Mar».
  - gl adds «Via Maris».
  - No TNM map labels it. B2, B3, B6 and B10 draw it as the thick road.
- **Camino del Rey:** this is the TNM name (Nú 20:17; 21:22). B3 and B4 label it.
- **Camino de Basán:** TNM Nú 21:33, and B4 labels it. Perspicacia says it is the northern part of the Camino del Rey, from Hesbón to Astarot.
- **Camino a Sur:** B3 labels it, and the TNM in Gé 16:7 says «el camino que va hacia Sur».
- **Camino a la tierra de los filisteos:** B3 labels it, and Éx 13:17 has «el camino de la tierra de los filisteos».
- **Vía Apia:** B13 labels it, and the study notes and Perspicacia use the name.
- **Vía Egnatia:** this is the spelling on B13 and in Perspicacia. The magazines spell it «Vía Egnacia».
- **No JW name exists** for the ridge road (Beer-seba–Hebrón–Jerusalén–Siquem–Dotán). "Camino de los patriarcas" is a modern term that I did not find in the publications. Perspicacia «Jerusalén» calls this road the «columna vertebral» of ancient Palestina, so the data uses a descriptive name.

### Routes in the texts

- **Camino del Mar:**
  - It ran from Egypt to Gaza and Asquelón. It then turned NE toward Meguidó, went past Hazor north of the sea of Galilea, and reached Damasco (it «Calzada, camino»). God did not lead Israel by it (Éx 13:17).
  - It was the great trade route from Mesopotamia to Egypt by way of Damasco (it «Capernaum»).
  - A road ran from the Jordan through Capernaum and Genesaret to the Camino del Mar (it «Capernaum»). The note on Mt 4:15 says the road possibly bordered the sea of Galilea and then went to the Mediterranean.
  - From Gaza, a branch of it went SE to Beer-seba (it «Beer-seba»).
- **Camino del Rey:**
  - It ran from the gulf of ʽAqaba at least to the Jaboq, and many think it went on to Damasco.
  - It largely matches Trajan's paved Roman road of the 2nd century CE. The modern Tariq es-Sultani follows it (it «Camino del rey»).
  - It crossed Basán by Astarot (it «Basán»). It went near Aroer (it «Aroer»). Rabá stood on the trade route from Damasco to Arabia (it «Rabá»).
- **Jerusalén's two national routes** (it «Jerusalén»):
  - N–S along the plateau: Dotán, Siquem, Betel, Belén, Hebrón, Beer-seba.
  - E–W: from Rabá through the valleys to the Jordan, up into Judea, and down to the coast at Jope.
  - The approach from the coast was through Bet-horón and the valley of Ayalón (it «Bet-horón»).
- **Beer-seba** (it «Beer-seba»):
  - The «Camino de los Pozos» went from Egypt by Qadés-barnea.
  - Camel caravans came from the spice kingdoms of Arabia.
  - A route came from Ezión-guéber up the Arabá and the Subida de Aqrabim.
  - The Camino del Mar branch came from Gaza.
  - A road went NE up to Jerusalén.
- **Camino a Sur:** it went through the Négueb to Egypt (it «Beer-lahai-roí»). It may be the modern Darb el-Shur, from Hebrón to Egypt (it «Qadés»).
- **Gé 37:25:** a route connected Galaad, east of the Jordan, with the coast and Egypt, passing the pastures north of Dotán. The Ishmaelite caravan may have used it (it «Dotán»).
- **Meguidó** controlled the trade and military routes that crossed there (it «Meguidó»). A main route also went south from Meguidó around the Carmelo and then west to the coast through the plain of Dotán (it «Carmelo»).
- **Jerusalén–Jericó:**
  - The road has always passed the subida de Adumim, about 12 km ENE of Jerusalén. It ran along the Wadi Qelt, and a fort protected travellers from robbers (it «Adumim»).
  - Media 695 says the road wound downhill for more than 20 km and dropped 1 km. Roman Jericó stood where the road left the desert, almost 2 km from the old town.
- **Emaús:** the site is unknown. Lucas says it was 60 stadia (11 km) away. Perspicacia mentions El-Qubeiba, «on a Roman road» NW of Jerusalén, and B10 draws it there. The data takes Emaús's position from B10.
- **Antípatris:** it was rebuilt by Herodes in 9 BCE. It stood where the Roman military roads to Cesarea from Jerusalén and from Lida met. Pablo was taken about 50 km by night to get there, then 40 km more to Cesarea (it «Antípatris»).
- **Jerusalén–Gaza (Hch 8:26):** «el camino que baja de Jerusalén a Gaza. (Este es un camino por el desierto)». The study-edition map of Felipe's activities draws a possible route going SW and then W. No road course is given.
- **Nazaret:** it stood near the trade routes, but none passed through it (it «Nazaret»). En-ganim stood on the main road from Jerusalén to Nazaret (it «En-ganim»).
- **Abrahán and the patriarchs:**
  - Abrahán went about 960 km NW from Ur to Harán, which was a crossroads of the E–W trade routes (it «Abrahán»).
  - gl adds three points: Abrahán went up the Éufrates and not across the desert by Tadmor; from Harán he «tal vez» went to the ford at Carquemis and then south to Damasco; and the Via Maris passed Meguidó.
  - The assembled route here comes to 1,212 km by road, following B2 up the Éufrates to Carquemis and then east to Harán.
- **The return from Babilonia:** gl asks whether the exiles went the long way up the Éufrates or the short way by Tadmor, and says «La Biblia no lo especifica». The trip took about four months (Esd 7:9; it «Ciro»). The data gives the long way. The short way is `ruta-tadmor` plus `damasco-hazor`.
- **Vía Apia:**
  - It was begun in 312 BCE and reached Brundisium by about 244 BCE (media 805).
  - It was paved with large blocks of lava or volcanic rock. It was about 5.5 m wide (Perspicacia), or from under 3 m to over 6 m (note on Hch 28:14).
  - A canal ran beside it through the Pontine marshes.
  - From Puteoli, Pablo probably went first to Capua: 245 km from Puteoli to Roma, and 212 km from Capua.
  - **Distances conflict.** The Foro (Plaza del Mercado) de Apio is 64 km from Roma in Perspicacia, about 65 km in the 2026 notes, and 74 km in w06. The Tres Tabernas are 49 km, 50 km, or 14 km nearer than the Foro in w06. The data keeps the B13 positions and the 2026 note (65 and 50 km).
- **Vía Egnatia:**
  - It ran from Dirraquio and Apolonia (Ilírico) to beyond Neápolis, and on to Bizancio, more than 800 km.
  - It was begun in 145 BCE and took about 44 years (g97).
  - It was paved (it «Tesalónica») and ran through the centre of Filipos (it «Filipos»). Neápolis to Filipos was 16 km, 3 to 4 hours over a ridge.
- **Asia Menor:**
  - The trade route from Siria went through the Puertas de Siria (Amanus), across Cilicia to Tarso, and up to the Puertas de Cilicia, about 50 km north of Tarso. That gorge had room for a cart road (media 793). Pablo used it on his 2nd and 3rd journeys (it «Cilicia», «Tarso»).
  - Iconio and Antioquía de Pisidia stood on the main Éfeso–Siria and Cilicia–Éfeso routes.
  - The main road from Éfeso east went up the Lico valley by Laodicea and Colosas. On his 3rd journey Pablo took a more direct route to the north instead (it «Frigia»).
  - Roads linked Éfeso with the main cities of Asia (it «Éfeso»).

### What the roads were like (for drawing)

- **Before Roma:** nothing definite is known. Slopes were levelled, stones removed and roadbeds built up (Isa 40:3, 4; 57:14; 62:10). No traces survive, because the roads were unpaved (gl). Josefo says Salomón paved the road to Jerusalén with black stone. The roads to the cities of refuge had to be well marked and clear (Dt 19:3). Draw them as dirt roads, with the main ones wider.
- **Roman roads:** layered stone, mortar and sand, with paving slabs and kerbs. The centre was raised, with drains and ditches. There were milestones every Roman mile (1,480 m) and rest stations. They ran very straight.
  - **Most were only compacted gravel** (media 819). Width: 2.5 m at least between the ditches, 4 m normally, up to 14 m with the side walks (w06).
  - Travellers walked 25–30 km a day (w06). Perspicacia says about 30 km or more is a day's journey.

## 4. City streets (`streets` in `roads.json`)

- **Ordinary streets:**
  - They were mostly unpaved, narrow and winding. Jericó and Guézer had drains for street water.
  - There were also «caminos anchos». Nínive's streets were wide enough for chariots. Babilonia and Damasco had wide or processional avenues, and some streets had names (it «Calle»).
- **The calle llamada Recta, Damasco:**
  - It crossed the city E–W for about 1.5 km from the east gate. It had a 15 m roadway and colonnaded walks on each side, about 26 m in all (it «Recta»).
  - First-century Damasco was laid out as a grid (note on Hch 9:11).
  - The study-edition plan «Saulo y Damasco» shows the Recta, the ágora, the temple of Júpiter, two theatres, the Barada river on the north, and the road to Jerusalén leaving to the SW.
  - `streets.rectaDamasco` gives an approximate polyline along the modern Darb al-Mustaqim, which Perspicacia says follows it. That line is a reference position, not traced from a JW map.
- **Gates, squares and markets:**
  - An open public square lay near a gate, for trade, judgment by the elders, and teaching. Children played there.
  - In Jerusalén: the square before the Puerta del Agua, and the one by the Puerta de Efraín.
  - Markets stood at the gates, and gates were named after the goods sold by them: the Puerta del Pescado had the Tyrians' fish market.
  - Trades gathered in one street, such as the «calle de los panaderos» (Jer 37:21).
  - Sources: it «Puerta, paso de entrada», «Calle».
- **First-century markets:** some filled a street, with stalls blocking the way (media 614). The Greek and Roman ágora was surrounded by statues and public buildings (it «Plaza de mercado»). Éfeso's street from the theatre to the harbour was wide, with porticoes on both sides (media 937).
- **Jerusalén:** see `plans/research/jerusalem.md` §4. The Lucas inset (nwtsty 831) and B12 draw:
  - a N–S street in the Tiropeón valley, beside the temple mount;
  - roads out of the city to Betfagué and Betania, to Belén and to Jericó.

## 5. Uncertainties and decisions for the caller

1. **The western Sinaí on B3** has one control point (Menfis). The Egyptian ends of the Camino a la tierra de los filisteos and the Camino a Sur may be 10–20 km off. Both start on the Nile 7 km from On, as drawn.
2. **B13 is small-scale and schematic** (1 px ≈ 1.5 km). The towns are pinned exactly, but the roads between them can be 5–10 km off. Listra is 26 km from any B13 road.
   - B13 does **not** join the Puertas de Cilicia road to the Derbe road. They meet only far north in Capadocia. I joined them by the shortest gap, south of 38.1° N near Tiana. This is the only connection I invented. Even so, the route still bulges north to about 38.1° N.
   - B13 draws no road to Troas, Asón, Perga or Atalia. Those two entries are straight lines, marked interpolated.
   - B13 doesn't join Esmirna to Pérgamo or Pérgamo to Tiatira, so the seven-churches circuit has straight stretches there.
3. **Eras:**
   - I used **B6** (the Judges period) for all of Israelite times, because B7 (David and Salomón) draws no roads. gl's monarchy road map exists only as text on WOL; jw.org offers no file.
   - Roman roads switch on in **−63**. Many Roman roads in Judea were built after 70 CE, but B10 shows them for Jesus' time.
   - Each named road's `from` is when the map era or the text puts it, not when it was built. The exceptions are the Vía Apia (−312, Brundisium −244), the Vía Egnatia (−145) and Antípatris (−9).
4. **Off-road towns stay off the road**, as the maps draw them: Nazaret 5.7 km, Naín 6, Caná 3, Listra 26, Tiatira 44, Filadelfia de Asia 27, and Edréi 10 on B4. Each road's `notes` lists them.
5. **Routes the Bible doesn't give** are marked `certainty: low`: Abrahán (partly), the return from Babilonia, Gé 37:25, Hch 8:26, Saulo to Damasco and Emaús.
6. **Conflicting numbers** for the Foro de Apio and the Tres Tabernas: see §3.
7. **Network duplicates:** the unnamed network entries overlap the named roads on purpose. Draw the network thinner.
8. **Quoting:** `sources` and `notes` paraphrase the publications. Only map labels, titles and short TNM phrases are quoted.
