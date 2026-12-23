# Fronteras por época (naciones, reinos, tribus y provincias), para pintarlas sobre el relieve del mapa

This is research for the map. It uses JW publications only, with TNM spelling and JW chronology. Years are signed integers (negative = a.E.C.).

The data is in `borders.json`, next to this file. It is rebuilt by `borders/scripts/build.mjs` from the map images saved in `borders/img/` (and `borders/dl/gl/`), with no network access: `node borders/scripts/build.mjs` (about 2 minutes), then `node borders/scripts/correct.mjs` (the corrections made by hand, below) and `node borders/scripts/validate.mjs`. `node build.mjs <mapId>` re-traces one map and reuses the cache for the rest. `node plot.mjs <eraId>` draws an era's output polygons to `borders/preview/era_<id>.png`; `borders/preview/<map>_polys.jpg` shows each traced outline over its JW map.

**Every border is a tracing of a schematic map.** The fit errors below say how far the drawing can be from the real ground; on top of that, the JW maps themselves generalise. Inland borders on the TNM maps of Israel are good to 1-2 km; the empire maps are good to 5-50 km.

## 1. Which JW maps draw borders

Only some JW maps draw borders. Many others only print names. The search covered:
- the TNM (2019) appendix B (B2-B13, SVG and JPG from wol);
- the 2026 study edition (nwtsty/2026: the gospel maps 827-833, Acts 835-849);
- every colour map supplement in Perspicacia (the «Artículos especiales en color», plus the maps inside «Asia», «Acaya», «Aram», «Edom», «Decápolis» and «Medos, Media»);
- *Veamos «la buena tierra»* (gl, 2003). Its maps are not on wol, but the JWPUB from jw.org holds them.

| Era | Map used (newest that draws the border) | Also checked |
|---|---|---|
| Patriarchs | none draws borders: B2 and Perspicacia it-1 p. 738 (`it-1/2020/342`) only name the peoples | gl «El mundo de los patriarcas» |
| Conquest 1473-1467 | **TNM B4** (`nwt2019` image 105 + SVG 104) | Perspicacia it-1 p. 737 |
| Tribes 1467-1117 | **TNM B6** (image 109 + SVG 108) | Perspicacia it-1 p. 744 (`it-1/2020/381`), gl p. 15 |
| David | **TNM B7**, «Reino de David» line (image 111 + SVG 110) | Perspicacia it-1 p. 746 |
| Salomón | **TNM B7**, «Reino de Salomón» line | Perspicacia «Los dominios de Salomón» (`it-1/2020/404`), gl p. 24 |
| Divided kingdom 997-740 | **Perspicacia «La división del reino»** (`it-1/2020/458`) + **«Reinos fronterizos de Israel»** (`it-1/2020/449`) | TNM has no B map for this era |
| Assyria 740-632 | **Perspicacia «El Imperio asirio»** (`it-1/2020/516`) | gl «Imperios que atacaron…» (2003) draws the same crescent as a soft halo, with no edge to trace |
| Babylon 632-539 | **TNM B9** upper map | Perspicacia `it-2/2020/78`, gl p. 23 |
| Medo-Persia 539-331 | **TNM B9** upper map | Perspicacia `it-2/2020/104`, gl p. 24 |
| Greece 331-301 | **TNM B9** lower map | Perspicacia `it-2/2020/144`, gl p. 26 |
| Greece divided 301-30 | **Perspicacia** division map (`it-2/2020/146`, flat colours) | gl p. 26 (2003) shows the same four kingdoms, but as glows along the edges |
| Rome 63 a.E.C.-70 E.C. | **TNM B9** lower map | Perspicacia `it-2/2020/234`, gl p. 27 |
| Jesus' time 2 a.E.C.-33 E.C. | **TNM B10** (image 127 + SVG 126) | 2026 gospel maps, gl p. 29 |
| Provinces 33-70 E.C. | **Perspicacia «Asia Menor. Nombres de las provincias romanas»** (`it-1/2020/53`), **«Acaya»** (`it-1/2020/17`) and B10 for Judea and Galilea | B13, 2026 Acts maps, `it-2/2020/366` and gl p. 32 print the names only |

Things no JW map draws, which are therefore not invented here:
- Borders between the Canaanite peoples. They are given as `labels`.
- A border between Judea, Samaria and Idumea. B10, the 2026 gospel maps and gl all treat them as one territory.
- The outline of the Decápolis. B10 marks its cities only.
- Separate provinces of Siria and Egipto, and borders for Saúl's kingdom (1117-1077).
- The Persian satrapies, and the Babylonian and Assyrian provinces.

## 2. Output (`borders.json`)

- **`meta`**
- **`maps`**: for each traced map, its source and georeference (`kind`, `rmsKm`, `looRmsKm`, the methods compared, the residuals of each anchor).
- **`eras[]`**: `{ id, name, from, until, note, sources, regions[], labels[] }`
  - **`regions[]`**:
    - `id`, `name`, `kind` (`empire|kingdom|tribe|province|people`) and `polygon` (`[[lat, lon], …]`, closed implicitly, clockwise with north up).
    - `labelAt` (the point farthest inside) and `color` (a hint taken from the map's tint).
    - `approximate`: where the border is uncertain, and why.
    - `edgeOfMap: true`: the region is cut by the edge of the source map.
    - `note`, `refs`, `map`, `fitRmsKm` and `simplifyKm` (the simplification tolerance).
  - **`labels[]`**: names the map prints without a border: `{ name, kind, at: [lat, lon], note?, map }`.

Topology:
- Regions traced from the same map share their common borders vertex for vertex. The image is partitioned into a label map, every shared border is simplified once, and both neighbours reuse it.
- In eras built from two maps (`reino-dividido`, `primer-siglo`) the regions are re-cut on a 0.01° grid, with the earlier ones in the list winning. They don't overlap, and they share borders exactly.
- **Layers.** An `empire` may contain a `kingdom` of the same era (Judá inside Asiria). Draw the empire first.
- **Holes are not kept.** A region's polygon is its outer ring. Seas inside an empire's drawn blob (the Persian Gulf in Medopersia) are inside its polygon, as the JW maps paint them. The Dead Sea and the Sea of Galilee are inside David's and Salomón's outlines.
- A region split in pieces (Manasés east/west, Dan south/north, Rome + Britain, Tolomeo, Antíoco) is several entries with the same `name`.

Size:
- 14 eras, 62 regions, 55 labels.
- Each ring has 14-200 points. The tolerance is raised automatically until no ring of a map has more than 200 points and none crosses itself.

## 3. Method

1. **Images.** The TNM B maps were downloaded as wol JPG plus their SVG. The SVG holds the town markers as vector dots. The Perspicacia maps are wol JPGs (1200 px). The gl maps come from the jw.org JWPUB (`gl_S.jwpub`, unzipped in `borders/dl/gl`).
2. **Georeference.**
   - Each map gets its own least-squares fit from pixels to lat/lon, using anchors from `scripts/gazetteer.mjs`. These are standard site positions: tells and modern sites, used only as anchors.
   - On TNM maps each anchor snaps to the exact centre of its SVG dot.
   - Where a map marks few towns, lakes, river mouths and capes read off the image were added (marked in `maps.mjs`).
   - Affine, quadratic and "Mercator-affine" fits were compared by leave-one-out error. B9 fits much better as Mercator: its LOO error is 8 km against 14 km affine.
3. **Tracing.** There are three methods, in `build.mjs` and `partition.mjs`:
   - **partition** (tinted areas: B4, B6, B9, Perspicacia). Each pixel is classed by its nearest sample colour (Lab, with lightness down-weighted so that hillshading doesn't matter). A majority filter removes labels, roads and rivers. Each region is the connected tint area containing its seed.
   - **rings** (outlines: B7's two lines; B10's glowing bands). A band is closed with a large morphological closing to find its inside, and the band itself keeps its true shape. Short gaps where a line fades are patched with hand-read polylines (`lines`).
   - **barriers** (dotted lines on a flat colour: Asia Menor). The dots are dilated into walls and each province is flood-filled from a seed.
   - Every hand-placed patch is commented in `maps.mjs`: forced polygons, extra lines and erased labels.

## 4. Fit errors (km)

| Map | Fit | Anchors | RMS | Leave-one-out RMS | Worst anchor |
|---|---|---|---|---|---|
| B4 | affine | 24 | 1.1 | 1.2 | 3.6 |
| B6 | affine | 26 | 1.2 | 1.3 | 4.0 |
| B7 (both lines) | affine | 22 | 1.1 | 1.5 | 2.0 (Riblá dropped: 11 km off) |
| B10 | affine | 32 | 1.0 | 1.1 | 2.9 |
| it-1 «División del reino» | affine | 15 | 1.8 | 2.4 | 5.1 |
| it-1 «Reinos fronterizos» | affine | 9 (only Jerusalén is a town; the rest are lakes and river mouths) | 2.4 | 4.1 | 4.0 |
| it-1 «Imperio asirio» | affine (quadratic over-fits: LOO 67) | 10 | 16.8 | 22.9 | 39 (Damasco) |
| B9 upper (Babilonia, Medopersia) | Mercator | 7 | 3.9 | 8.0 | 6.3 |
| B9 lower (Grecia, Roma) | Mercator | 13 (7 towns + 6 coast points) | 16.3 | 19.1 | 38 (Cabo Bon) |
| it-2 Greek division | affine | 7 | 28.4 | 48.3 | 53 (Antioquía: the map puts it on the coast) |
| it-1 «Asia Menor» | affine | 15 | 5.6 | 12.2 | 13.5 |
| it-1 «Acaya» | affine | 5 | 2.6 | 7.6 | 4.8 |

## 5. Validation (`validate.mjs`)

What it checks:
- Every ring has at least 4 points, at most 200, lat/lon in range, clockwise and no self-intersection.
- `labelAt` lies inside its polygon and `from < until`.
- Regions of the same layer in one era overlap by no more than 30 km².
- 138 town tests, using towns that are not anchors of that map wherever possible, including negatives:
  - Jerusalén in Judá and not in Israel; Samaria in Israel and not in Judá.
  - Damasco in Siria; Damasco outside Canaan in B4.
  - Hamat outside David's kingdom but inside Salomón's; Gerasa and Gadara outside Perea.
  - Atenas outside Medopersia; Roma outside the Greek empire.
- A town on a coast or a border may fall just outside. It passes if it lies within max(3 km, 1.5 × fit RMS, the simplification tolerance) of the expected region, and the script lists these cases ("near").

Current result: 0 errors, 0 warnings, 138/138 tests. 12 of the tests pass as "near": coastal towns such as Akkó, Tiro, Jope, Cesarea and Capernaúm, and Atenas and Damasco on the schematic Greek-division map.

## 6. Uncertainties and decisions for the caller

- **Fading tints.** The tint fades out instead of ending at a line in these places. The border there is where the tint becomes too faint to classify, and the region is marked `approximate`:
  - B4: Ammón, Moab, Edom to the east; Og's east is cut by the map edge.
  - B6: Manasés-east and Rubén to the east.
  - Perspicacia «Reinos fronterizos»: Moab, Siria, Edom.
- **B4, north-east of Basán.** Canaan's green is the same colour as the natural terrain, so the edge is invisible. Canaan was stopped on a hand line from Basán's north-west corner along the Antilebanon towards Lebo-Hamat, so that Damasco stays outside. In the south-west the green fades, and the Torrente de Egipto (Nm 34:5, drawn on B4) was used.
- **B6.**
  - Judá's tint is almost the colour of the untinted land. Its outline (Dead Sea, Acrabim, Cadés, Torrente de Egipto, coast) was read by hand and fills only pixels that aren't another tribe's colour.
  - Benjamín and the south of Dan are pale. Small unassigned slivers remain between Benjamín, Dan and Judá around Zorá, Estaol and Quiryat-jearim.
  - Simeón has no colour of its own (its cities are inside Judá) and is a label.
  - Ramot-Galaad sits on the Gad–Manasés line in B6. Jos 20:8 puts it in Gad.
- **B7.** David's outline includes Zobá up to Tifsá on the Éufrates and leaves Hamat out. Salomón's includes Hamat. Both enclose the Philistine coast, Ammón, Moab and Edom as subject lands.
- **Saúl (1117-1077).** No JW map draws his kingdom, so there is a gap between `tribus` and `david`. One option is to extend `tribus` to -1077.
- **Divided kingdom.**
  - The neighbours come from a second Perspicacia map, georeferenced separately (only Jerusalén is a marked town). Where they overlapped Israel or Judá they were cut back.
  - Israel's Transjordan edge and the north and east of Siria are the edges of those maps.
  - After 740 Judá is reused inside the Assyrian era.
- **Dates.**
  - Assyria runs from 740 (fall of Samaria) to 632 (fall of Nínive, Perspicacia). Babylon is given from 632. B9's own date for Babylon is 607 (destruction of Jerusalem), if the caller prefers it.
  - Greek division 301-30 is the map's state at Ipsos only. Lisímaco fell in 281, and Judea passed from the Ptolemies to the Seleucids in 198.
  - Rome is given from 63 a.E.C., when it rules Israel (B9).
- **B9's world maps are very generalised.**
  - Rome is drawn at its greatest extent, reaching the Persian Gulf, so Babilonia is inside it.
  - At 200 points the traced Roman outline cuts across Cape Bon, about 60 km from Cartago (the Cartago test is left out).
  - Medopersia's blob includes inland seas.
- **Greek division (Perspicacia).** It is the least accurate map (RMS 28 km). The leopard drawing hides the north edge of Seleuco's kingdom, which is closed on a straight line between the visible ends. Chipre, Ptolemaic on the map, is too small at that scale and wasn't traced.
- **Provinces, 33-70 E.C.**
  - The Asia Menor map draws «Cilicia y Siria» as one province and also shows «Reino de Antíoco» and «Reino de Polemón» (client kingdoms).
  - The word «Antíoco» splits Antíoco's kingdom into two pieces.
  - The south and east of Cilicia y Siria are the map's edge.
  - **Corrected by hand on 2026-12-22 (`correct.mjs`), two stretches of Galacia's border.** Both keep the points shared by Asia/Galacia and Galacia/Antíoco identical.
    - *Antioquía de Pisidia* was 15 km inside Asia. This was a tracing fault: the map's dotted line passes north of the town, but the town's dot and name touch it and the tracing cut through them. The stretch follows the map's dots now, moved near the town by the fit's error there (13.5 km). It passes 6 km north of the town. The study note on Hechos 13:14 calls it a city of the province of Galacia.
    - *Derbe* was in Antíoco's kingdom. Here the correction goes against the map, which doesn't print Derbe and draws the line about 30 km west of it. Perspicacia «Derbe» says that after 41 E.C. it became the easternmost city of the province of Galacia, and «Galacia» counts it among the Galatian cities. The new line goes round it 8 km away, a guess as small as it can be: no source draws it.
  - Macedonia's northern edge is a dashed line on the Perspicacia map.
  - Judea, Galilea, Perea and the land of Filipo are reused from B10.
- **Assyria (Perspicacia).** The map is cut at its bottom edge in Upper Egypt (`edgeOfMap`).
- **Colours** are hints sampled from each map's tint. Where two eras use one map, the colour is the map's.
