# Places of the Bible map: assessment (2026-12-21)

The owner asked for a full assessment of the map's cities and important
places: what to add and what to fix. This is the result. What has been
applied is listed in "Applied" at the end.

How it was made: an inventory of `src/data/places.json` (79 places: 58
cities, 16 natural places, 5 regions) against the events, the journeys, the
town tables and the borders gazetteer; then three research passes on
wol.jw.org: the Old Testament places, the New Testament places, and the
places missing. Sources: Perspicacia (article ids below, at
`https://wol.jw.org/es/wol/d/r4/lp-s/<id>`), the TNM text and its study
notes and maps (B3, B10). Coordinates marked **est.** are the researchers'
estimates of the site Perspicacia names: check each one before it goes into
places.json. "Derived" years come from the JW chronology of the event, not
from a date given for the place: they go in as `fromApprox` with a note.

## 1. Fixes to places already on the map

### Wrong coordinates (fix first)

| Place | Problem | Fix | Source |
|---|---|---|---|
| Betania del otro lado del Jordán | At the traditional site across from Jericó. Perspicacia and the TNM note on Juan 1:28 say it was more likely a little south of the Sea of Galilee; map B10 puts it east of the Jordan, north of Pela. ~76 km off. | ~32.52, 35.58 (read off B10, est.), keep `certain: false`, about: "probablemente algo al sur del mar de Galilea" | 1200000670; nwtsty Jn 1:28 |
| Listra | ~10 km off. Perspicacia: a mound north of Hatunsaray, ~32 km SSW of Konya | 37.602, 32.338 | 1200002802 |
| Monte Nebo | The point is Ras es-Siyagha, which Perspicacia takes as probably Pisgá; Nebo itself is usually Jebel en-Neba | B3's 31.782, 35.748, or keep it and say it is the Pisgá summit (Deuteronomio 34:1) | 1200003199 |
| Monte Sinaí (minor) | On Jebel Musa; Perspicacia says the site isn't known for sure, many favour Ras Safsafa over the plain of er-Raha (where the camp already is) | Optional: B3's 28.563, 33.97, or mention Ras Safsafa in the about | 1200004135 |
| Puteoli (minor) | 2.7 km east of the old town | Optional: 40.823, 14.122 | 1200003592 |

Cadés was checked: the map's point is ʽAin Qedeis, which Perspicacia
favours and B3 shows; keep it.

### Wrong or overstated text

- **Siló** (done, fe5160d): it was not abandoned after the Ark was taken;
  Jehová stopped using it as his sanctuary, and the prophet Ahíya lived
  there later (1 Reyes 14:2, 4; Jeremías 41:5).
- **Belén**: "cerca murió Raquel". The Bible says she died on the road, with
  some distance still to Efrat (Génesis 35:16, 19); Perspicacia places the
  tomb near Zelzah in Benjamín (1 Samuel 10:2). Follow the verse.
- **Egipto**: "José llegó a ser primer ministro". Perspicacia says virrey;
  Génesis 41:40: only Faraón above him.
- **Edén**: "El Diluvio borró el jardín" is stated as fact; Perspicacia
  says probably.
- **Guilgal**: "al este de Jericó"; the TNM says "en la frontera este de
  Jericó" (Josué 4:19).
- **Hai**: `until: -1473` ends it for good, but Hai (or a town near it) was
  lived in again (Isaías 10:28; Esdras 2:28; Nehemías 11:31). No source
  dates the resettlement: drop `until`, or keep the burning and say so in
  the about.

### Years (`from`, `whenSource`)

Several `from` years are the first Bible mention, not when the town stood,
so the town is missing in years it existed:

| Place | Now | What the sources support |
|---|---|---|
| Capernaúm | 29 | Existed well before; no date in Perspicacia (Hellenistic town: general knowledge) → ~-150, marked an estimate |
| Nazaret | -3 | Same → ~-150, estimate |
| Caná | 29 | Same → ~-150, estimate |
| Betania | 32 | Generally taken as Ananías of Nehemías 11:32 → ~-455, approximate (Perspicacia «Betania») |
| Listra, Derbe | -6, -50 | -6 is when Listra became a Roman colony; both much older → ~-300, estimates |
| Guerar | -1919 | Named in Génesis 10:19 like Sodoma (drawn from -2200) → same estimate |
| Ramesés | -1600 | The land of Ramesés is named when Jacob settled, 1728 (Génesis 47:11) → -1728, or note it |
| Jezreel, Jope | -1473 | Their verses belong to the division at Siló (~1467): note it, or -1467 |

Sources cited wrongly: Sodoma's `whenSource` cites Perspicacia for
Abrahán's age (the article has none: cite Génesis 17:1, 24; 19:24);
Siracusa's 734 is from the TNM note on Hechos 28:12, not Perspicacia;
Tarso's -850 and Antioquía de Pisidia's -290 are estimates Perspicacia
doesn't give. Corinto was razed in 146 a.E.C. and refounded in 44 a.E.C.:
optionally a gap, at least a line in the about.

### `certain` is applied unevenly

Dotán, Gabaón, Ur and Nebo are `true` with hedged Perspicacia wording; Siló,
Penuel and Mará are `false` with the same kind of wording. Proposed rule:
`true` when Perspicacia identifies one named site ("se identifica", "por lo
general", "se la relaciona"); `false` when it says "se cree", "posiblemente",
"tentativamente" or "se desconoce". Under it Siló, Penuel, Mará, Bellos
Puertos and Derbe become `true`; the others stay.

### Thin descriptions and refs

Many abouts are one short line (Seleucia, Perga, Iconio, Derbe, Atalia,
Siracusa, Tesalónica and Neápolis are under 21 characters) and 40 places
have one ref. Additions found worth making:

- Caná: the second miracle, the son of the king's servant (Juan 4:46-54);
  Natanael's town (Juan 21:2).
- Cesarea: Cornelio, the first uncircumcised Gentiles (Hechos 10).
- Tiro: Jesús in its region (Mateo 15:21; Marcos 7:24).
- Hebrón: David reigned there 7½ years (2 Samuel 5:5).
- Basán: Og, and the half tribe of Manasés (Deuteronomio 3:1-11; Josué 13:29-31).
- Dotán: Eliseo and the Syrian army (2 Reyes 6:13-18).
- Penuel: Gedeón tears down its tower; Jeroboán builds it (Jueces 8:17; 1 Reyes 12:25).
- Gabaón: the tabernacle there (1 Crónicas 16:39; 21:29).
- Cadés: Míriam died there; the water from the rock (Números 20:1-13).
- Babilonia: Babel (Génesis 10:10; 11:9), the fall in 539.
- Listra: probably Timoteo's town (Hechos 16:1, 2); Derbe: Gayo (Hechos 20:4).
- Antioquía de Pisidia: the return visit (Hechos 14:19-23); Capernaúm:
  "su propia ciudad" (Mateo 9:1); Betania: Juan 12:1, Lucas 24:50.

### How the towns are drawn

- Only Jerusalén, Jericó and Babilonia are researched in full; the rest are
  generated from `townSpec.mjs` (hectares per age) and the outlines fitted
  to the ground in `towns.json` `sites` (`scripts/build-towns.mjs`).
- Six cities have neither a size nor a fitted outline: Gabaón, Siló, Azecá,
  Maquedá, Jezreel and Jope. They are drawn at the default 3 ha as a circle
  on the place's point. Each new place needs both: a row in `HA` and a rerun
  of build-towns.
- Great buildings of other lands (`sites.json`) exist for Éfeso, Atenas,
  Babilonia, Cesarea and Alejandría only.

## 2. Places missing

`features.json` already has the Mar de Galilea, the Jordán and the region
of Samaria; the city of Samaria is missing.

### Tier 1: places people will look for

Old Testament:

| Place (TNM) | Why | Coordinates; how sure | from | P: |
|---|---|---|---|---|
| Samaria | Omrí's capital; sieges and fall (2 Reyes 17:5, 6); Felipe preaches (Hechos 8:5) | 32.276, 35.190 (gazetteer); identified | mid-10th c. (Perspicacia, no exact year); fall 740 | 1200003816 |
| Hazor | Josué burns it; Jabín; Salomón builds it | 33.017, 35.568; identified | conquest, derived | 1200001937 |
| Meguidó | Débora's song; Salomón; Josías dies; Armagedón (Revelación 16:16) | 32.585, 35.185; identified | conquest, derived | 1200002960 |
| Dan | Jueces 18; Jeroboán's calf; "de Dan a Beer-Seba" | 33.249, 35.652; identified | derived | 1200001115 |
| Lakís | Josué takes it; Senaquerib's base | 31.565, 34.849; identified | 1473 derived; 732 | 1200002659 |
| Monte Ebal and monte Guerizim | The Law read, blessings and curses (Josué 8:30-35); Juan 4:20 | 32.233, 35.273 / 32.199, 35.273 est. | 1473 derived | 1200001245, 1200001661 |
| Mizpá (Benjamín) | Samuel; Saúl presented; Guedalías | 31.886, 35.217 est.; doubtful | 1117; 607 | 1200003093 |
| Ramá (Ramataim-Zofim) | Samuel's home and grave; Israel asks for a king | 32.05, 35.02 est.; tentative | none | 1200003630 |
| Guibeá (de Saúl) | Jueces 19-20; Saúl's home | 31.823, 35.231 est.; probable | 1117 derived | 1200001679 |
| Quiryat-Jearim | The Ark 20 years | 31.806, 35.103 est.; probable | 1473 derived | 1200002627 |
| Bet-Semes | The Ark comes back on the cart | 31.751, 34.977 est.; identified | derived | 1200000710 |
| Afec (later Antípatris) | The Ark taken (1 Samuel 4); Pablo by night (Hechos 23:31) | 32.105, 34.930; identified | derived | 1200000300 |
| Monte Tabor | Barac against Sísara | 32.687, 35.390 est.; identified | none | 1200004298 |
| Monte Guilboa, manantial de Harod | Gedeón's camp; Saúl dies | 32.47, 35.42 / 32.551, 35.357 est.; traditional | 1078 derived | 1200001693 |
| En-Dor | Saúl and the spirit medium | 32.64, 35.39 est.; probable | 1078 derived | 1200001359 |
| Gaza, Asdod, Gat | Sansón; the Ark before Dagón; Goliat; Felipe (Hechos 8:26, 40) | gazetteer; Gat uncertain | derived | 1200001622, 1200000412, 1200001619 |
| Valle de Elá (Socó) | David and Goliat | Socó 31.68, 34.97 est.; next to Azecá | none | 1200004174 |
| Adulam, En-Guedí, Ziclag | David the fugitive; Saúl spared; Ziclag burned | En-Guedí gazetteer; others est. | none / 1078 | 1200000122, 1200001365, 1200004731 |
| Mahanaim | Jacob's angels; Is-bóset; David flees Absalón | 32.188, 35.682; uncertain | -1761 derived | 1200002842 |
| Sarepta, Sunem | The widow's flour and oil; the sunamita's son | gazetteer / est. | none | 1200004663, 1200004097 |
| Refidim, Ezión-Guéber | Water from the rock, Amalec; the camp and Salomón's fleet | est. / gazetteer | 1513, 1474 derived | 1200003698, 1200001473 |
| Carquemis, Riblá, Susa | Nabucodonosor beats Nekó (625); Sedequías blinded (607); Daniel, Ester, Nehemías | gazetteer | 625; 607; 455 | 1200000889, 1200003729, 1200004102 |

Gospels and Acts:

| Place (TNM) | Why | Coordinates; how sure | P: |
|---|---|---|---|
| Betsaida | Pedro, Andrés, Felipe; the blind man; the 5,000 fed near it | ~32.91, 35.63; disputed | 1200000708 |
| Corazín | Denounced by Jesús | 32.911, 35.564 est.; probable | 1200000965 |
| Magadán (Magdala) | María Magdalena's town | 32.825, 35.515 est. | 1200002829 |
| Naín | The widow's son (31 E.C.) | 32.632, 35.348; identified | 1200003175 |
| Sicar, pozo de Jacob | The Samaritan woman | 32.218, 35.293 est.; tentative | 1200004279 |
| Cesarea de Filipo | "Tú eres el Cristo" | 33.248, 35.694; identified | 1200000854 |
| Region of the gerasenos | Demons into the pigs | ~32.826, 35.650 (Kursi); uncertain, not Jerash | 1200001660 |
| Monte de los Olivos, Getsemaní, Gólgota | The sign, the arrest, the execution, the ascension | Olivos certain; the others not settled by Perspicacia: draw as approximate inside the Jerusalén plan | 1200003318, 1200001671, 1200001738 |
| Emaús | The two disciples | Unknown; ~11 km from Jerusalén: show as approximate | 1200001353 |
| Lida | Pedro heals Eneas | 31.951, 34.888; identified | 1200002797 |
| Cencreas, Samotracia, Anfípolis, Apolonia | Stops of the second journey | est.; the gazetteer's Apolonia is the Albanian one | 1200000909, 1200003822, 1200000249, 1200000306 |
| Hechos 20-21 stops: Asón, Mitilene, Quíos, Samos, Cos, Rodas, Pátara, Tolemaida | Pablo's return | gazetteer / est. | see report |
| Hechos 27-28: Cnido, Salmone, Cauda, Mercado de Apio, Tres Tabernas | The voyage to Rome | `plans/research/stories.md` / est. | see report |
| Patmos and the seven congregations (Éfeso is on the map; Esmirna, Pérgamo, Tiatira, Sardis, Filadelfia, Laodicea), Colosas | Revelación 1-3; the letters | gazetteer; identified | per place |

### Tier 2: good to have

Pitom, Hazerot and Quibrot-Hataavá, Arad, Hesbón, Guézer, Ofrá, Zorá,
Ecrón, Micmash, Nob, Jabés-Galaad, Bet-San, Rabá, Tirzá, torrente de
Kerit, torrente de Cisón, Abel-Meholá, Ramot-Galaad, Ramá (Benjamín),
Tecoa, Anatot, Mamré, Zóar, monte Hermón, Tiberíades, Genesaret,
Betfagué, Tahpanhés, On, Menfis, río Kebar, Ecbátana, Tarsis, Hierápolis,
Cirene, Fenice and the Sirte.

### Tier 3: minor

Ezam, Punón, Edréi; Peor; Timná; Queilá, Zif, Maón; Libná; Moréset;
Cálah, Hamat, Tadmor; Zoan, Tebas, Migdol; Arimatea; Efraín; Nicópolis;
the regions of Acts (Galacia, Frigia, Misia, Bitinia, Ponto, Ilírico).
Ofir, Sabá and Asur: no known site, or not named as a city.

### TNM spellings to watch

Meguidó (Perspicacia: Megidó), Guibeá, Quiryat-Jearim, Lakís, Guézer,
Ziclag, Tecoa, Micmash, Bet-San (1 Samuel 31:10), En-Dor, En-Guedí,
Ramot-Galaad, Magadán (Mateo 15:39), Asdod (not Azoto), Mercado de Apio,
Tres Tabernas, Afec, Gólgota. Recheck Guerizim and Bet-San/Bet-Seán in the
verse text before adding them.

## 3. Journeys that skip stops

- **pablo-3: the order is wrong.** Hechos runs Éfeso → Macedonia → Grecia
  (3 months) → back through Macedonia → Filipos → Troas → Asón, Mitilene,
  Quíos, Samos, Mileto, Cos, Rodas, Pátara, Tiro, Tolemaida, Cesarea,
  Jerusalén (Hechos 20:1-21:17). Fix this first.
- **pablo-2**: Samotracia (16:11), Anfípolis and Apolonia (17:1),
  Cencreas (18:18), Jerusalén (18:22, "subió": the TNM's note says
  apparently Jerusalén).
- **pablo-1**: the way back through Listra, Iconio and Antioquía de
  Pisidia (14:21), preaching in Perga (14:25). All these places exist.
- **pablo-roma**: Cnido, Salmone (27:7), Cauda (27:16), Mercado de Apio and
  Tres Tabernas (28:15).
- **jesus**: Jerusalén at 12, Sicar, the rejection at Nazaret, Naín,
  the gerasenos, Betsaida, Cesarea de Filipo, the transfiguration (perhaps
  Hermón), Jericó (Zaqueo), Betfagué and the Olivos, Getsemaní and
  Gólgota, Emaús, the ascension.
- **exodo**: Ezam, Refidim, Quibrot-Hataavá and Hazerot, Ezión-Guéber,
  Hesbón and Edréi, Sitim and Guilgal (both already places).
- **abrahan**: Hai (Génesis 12:8), Mamré, the pursuit to Dan and Hobá,
  Melquisedec at Salem. **jacob**: Mahanaim, Sucot east of the Jordán (not
  `sucot-egipto`), Galaad. **jose**: Siquem (Génesis 37:12-14).
- **gabaon**: the night march from Guilgal (Josué 10:7-9).
- **elias**: Kerit and Sarepta (1 Reyes 17), the Cisón (18:40).
  **jonas**: Tarsis.

## 4. Suggested order

1. The wrong coordinates (Betania del otro lado del Jordán, Listra, Nebo)
   and the text fixes: small, data only.
2. Sizes and fitted outlines for the six unsized cities.
3. pablo-3's order and the Acts stops (the places plus the journeys).
4. Tier 1 of the Old Testament, by period, each with its events: the
   judges and Samuel (Siló's neighbours), David, the kings (Samaria, Dan,
   Lakís, Meguidó), then Assyria, Babylon and Persia.
5. Tier 1 of the Gospels, with the Jesús journey's missing steps.
6. The `from` years and the `certain` rule across all places; the thin
   abouts.
7. Tier 2 as time allows.

Every new place needs its Perspicacia article read again when it is added
(the researchers read them, but the "est." coordinates and some "derived"
years must be settled then), `npm run check:mapa`, and a look on the map.

## Applied

- **Step 1 (2026-12-22).** Betania del otro lado del Jordán moved to
  32.52, 35.58 (TNM map B10; Perspicacia «Betania»: "algo al S. del mar de
  Galilea", not identified for sure). Listra moved to the mound north of
  Hatunsaray (37.602, 32.338). Nebo keeps its point, now described as the
  Pisgá summit, Ras es-Siyagha (Deuteronomio 34:1), with Jebel en-Neba
  just south-east. Sinaí keeps Jebel Musa; the about names Ras Safsafa.
  Puteoli moved to 40.828, 14.126 (the old town's exact point is sea at the
  terrain's resolution). Text fixed: Belén (Raquel died on the road), Egipto
  (only Faraón above José), Guilgal ("en la frontera este de Jericó"), Hai
  (keeps its burning; the about says it was lived in again, date unknown).
  **Edén not changed**: Perspicacia «Edén» states that the waters of the
  Flood made the garden disappear; it does not say "probably".
- **Step 2 (2026-12-22).** Sizes in `townSpec.mjs` and fitted outlines
  (`build-towns.mjs`) for Gabaón [6, 6, 4] ha, Siló [3, 2, 1.5], Azecá
  [5, 5, 3], Maquedá [3, 3, 2], Jezreel [1.5, 4.5, 1.5] and Jope [4, 4, 10]
  (early, kingdom, classical). Modelling choices like the rest of the
  table. Alejandría is still unsized (its great buildings in `sites.json`
  were placed against the default town; left as is).
- **Step 3 (2026-12-22).** 17 places added for the Acts stops: Samotracia,
  Anfípolis, Apolonia (the Macedonian one), Cencreas, Asón, Mitilene, Quíos,
  Samos, Cos, Rodas, Pátara, Tolemaida (Akkó), Cnido, Salmone, Cauda, Plaza
  del Mercado de Apio, Tres Tabernas (each checked against its Perspicacia
  article; Rodas, Tolemaida, Cnido and Salmone nudged onto land at the
  terrain's resolution). pablo-1: the way back through Listra, Iconio and
  Antioquía de Pisidia, and Perga. pablo-2: Samotracia, Anfípolis,
  Apolonia, Cencreas and Jerusalén (Hechos 18:22; the TNM note: "parece");
  the Cesarea step now only lands there. pablo-3: back through Macedonia
  to Filipos, then Asón, Mitilene, Quíos, Samos, Mileto, Cos, Rodas,
  Pátara, Tiro, Tolemaida, Cesarea. pablo-roma: Cnido, Salmone, Cauda,
  Mercado de Apio, Tres Tabernas. The new Greek towns are drawn in the
  classical style with sizes in `townSpec.mjs`; the two Vía Apia stops as
  open villages. Patmos, the seven congregations and Colosas went in with
  step 5.
- **Step 4 (2026-12-22).** 32 Old Testament places: Samaria, Hazor,
  Meguidó, Dan, Lakís, monte Ebal, monte Guerizim, Mizpá, Ramá
  (`rama-samuel`), Guibeá, Quiryat-Jearim, Bet-Semes, Afec, monte Tabor,
  monte Guilboa, manantial de Harod, En-Dor, Gaza, Asdod, Gat, valle de Elá,
  Adulam, En-Guedí, Ziclag, Mahanaim, Sarepta, Sunem, Refidim,
  Ezión-Guéber, Carquemis, Riblá, Susa; sizes in `townSpec.mjs`. 25 events
  with them (exact years only where Perspicacia or Toda Escritura give
  them: Samaria 740, Lakís 732, Mizpá 1117 and 607, Carquemis 625, Riblá
  607, Refidim 1513; the rest `around` with a note saying how). Stories
  with no year in any source (the Ark at Afec, Asdod, Bet-Semes and
  Quiryat-Jearim; Barac at the Tabor; Gedeón at Harod; Sansón at Gaza;
  David at Mahanaim) are told in the place's about, not as events. Points
  from the researchers' knowledge of the tell, still to check on a map:
  Ramá (Rentis), Adulam, En-Dor, Ziclag, Sunem, Guilboa, valle de Elá.
- **Step 5 (2026-12-22).** 21 places: Betsaida (et-Tell; disputed),
  Corazín, Magadán, Naín, Sicar, Cesarea de Filipo, región de los
  gerasenos (Kursi), monte de los Olivos, Getsemaní and Gólgota
  (approximate, `certain: false`), Emaús (El-Qubeiba; not settled), Lida,
  monte Hermón (the transfiguration, "probablemente", TNM A7-E), and
  Patmos, Esmirna, Pérgamo, Tiatira, Sardis, Filadelfia, Laodicea,
  Colosas, with an event for the Apocalipsis on Patmos (about 96 E.C.).
  The jesus journey gains 13 steps (Jerusalén at 12, Sicar, Nazaret's
  rejection, Naín, the gerasenos, the 5,000 near Betsaida, Cesarea de
  Filipo, the transfiguration, Zaqueo at Jericó, the entry from the
  Olivos, Getsemaní, Emaús, the ascension), dated by TNM appendix A7. The
  death step moved to Gólgota with its text unchanged (its recording is
  kept). Betfagué is named in the entry's text, not added as a place.
- **Step 6 (2026-12-22).** `certain` by the rule above: Siló, Penuel,
  Mará, Bellos Puertos, Derbe and Caná ("todos los indicios", Khirbet
  Kana) now `true`; Betel, Guerar, Cadés, Maquedá, Sitim ("se prefiere")
  and Guilgal stay `false`. `from`: Capernaúm, Nazaret, Caná -150 and
  Listra, Derbe -300 (estimates, marked); Betania -455 (Ananías,
  Nehemías 11:32); Guerar -2200; Ramesés -1728; Jezreel and Jope -1467.
  `whenSource` corrected for Sodoma, Siracusa (TNM note on Hechos 28:12),
  Tarso and Antioquía de Pisidia (estimates), Corinto (146 and 44 a.E.C.
  also in its about). Abouts written out for the 22 places listed under
  "Thin descriptions". Caná's point (32.8, 35.3) is about 4 km west of
  Khirbet Kana as usually mapped: to check.
- **Round of 2026-12-23, points checked against Perspicacia.** Each point
  was measured from the towns the article names. Right as they were: Ramá
  (34 km NW of Jerusalén; "unos 35"), En-Dor (11 km SE of Nazaret), Ziclag
  (7 km E of Guerar, 22 km NW of Beer-Seba), Sunem (5-6 km N of Jezreel),
  Guilboa, valle de Elá (between Azecá and Socó). Moved: Adulam to 31.65,
  35.002 (Tell esh-Sheikh Madhkur, 26 km from Jerusalén and 19 km from
  Belén; it was ~4 km too far west) and Caná to 32.822, 35.303 (Khirbet
  Kana, 13 km N of Nazaret; it was 2.5 km too far **south**, not west as
  noted above). TNM: "Cleopas" (Lucas 24:18) and "Asdod" (Hechos 8:40) are
  right. Alejandría: Perspicacia gives some 500,000 people at its height, so
  it has a size now (100 ha, the most a town is drawn at). Lucas is on every
  step of Hechos' "we" passages (16:10-17; 20:5-21:18; 27:1-28:16),
  Aristarco on the voyage to Roma (27:2) and at Troas (20:4, 5), and Timoteo
  at Troas.
- **Gólgota and Getsemaní (2026-12-23).** The point was wrong, not the wall:
  31.778, 35.230 fell on the inner side of the second wall by a few metres.
  The wall follows Perspicacia's map (it-2 p. 542). Gólgota is now at
  31.7785, 35.2296, the traditional site (the Holy Sepulchre): Perspicacia
  «Gólgotha» says it is believed to have been outside the walls and quotes
  that no other site has a better claim, but that it is still conjecture;
  «Jerusalén» says "probablemente hacia el N.". `certain: false` stays, and
  the about says so. Getsemaní was right (across the Cedrón, at the foot of
  the Olivos; not known exactly).
- **Journey gaps (2026-12-23).** 15 new steps, 9 new places; the four events
  of the same trips moved into their journeys word for word (Refidim ×2,
  Mahanaim, Sarepta), so their narration stays as it was.
  - exodo: Ezam, Quibrot-Hataavá, Hazerot, Cadés again (Meribá), Hesbón,
    Edréi, Sitim, Guilgal. Israel's camp now also shows at Cadés in 1474, at
    Sitim and at Guilgal (`campLayout.ts`).
  - abrahan: Dan (Lot's rescue) and Salem (Melquisedec). Hobá and the valle
    de Savé stay out: no sure site. Mamré and Hai were already in the texts.
  - jacob: Galaad (Labán) and Sucot. jose: Siquem. elias: Kerit, Cisón.
  - gabaon: nothing added, its first step already tells the night march from
    Guilgal. jonas: nothing added, Tarsis was probably in Spain, off the map
    (Perspicacia «Tarsis»), and the first step names it.
  - Not added: the copper snake (Números 21:4-9). It was on the way round
    Edom, at no named stop.
  - For the owner to review: Kerit's point only marks the area (Perspicacia:
    exact place unknown). Edréi, Hesbón and Sucot's sizes are guesses.
    1933 for Lot's rescue, 938 and 937 for Kerit and Sarepta, are estimates
    ordered from the account; the notes say the Bible gives no year.
- **Step 7 (Tier 2, 2026-12-23).** 29 places, each read again in
  Perspicacia: Arad, Guézer, Ofrá, Zorá, Ecrón, Micmash, Nob,
  Jabés-Galaad, Bet-San, Rabá, Tirzá, Abel-Meholá, Ramot-Galaad, Ramá of
  Benjamín (`rama-benjamin`), Tecoa, Anatot, Mamré, Zóar, Tiberíades,
  Genesaret, Betfagué, On, Menfis, Tahpanhés, Kebar, Ecbátana, Hierápolis,
  Cirene, Fenice; the Sirte as a sea label (`features.json`). Hesbón,
  Edréi, Kerit, the Cisón, Hazerot and Quibrot-Hataavá came with the
  journeys above; Hermón was already there.
  - Spellings read in the TNM's verses: Guerizim (Deuteronomio 11:29);
    both Bet-Seán (Josué 17:11) and Bet-San (1 Samuel 31:10), so the label
    is «Bet-San (Bet-Seán)».
  - Left out: Pitom (Perspicacia: not identified) and Tarsis (off the map).
  - Stories with no year in any source stay in the place's text: Gedeón at
    Ofrá, Sansón at Zorá, Urías at Rabá, Jehosafat at Tecoa.
  - For the owner to review. Sites Perspicacia calls uncertain, marked so:
    Ofrá (Afula), Nob (monte Scopus), Jabés-Galaad, Abel-Meholá,
    Ramot-Galaad, Zóar (es-Safi), Betfagué (tradition), Fenice
    (Lutro). Kebar's point only marks the area. `from` years of Menfis
    (1737), Hierápolis (190) and Cirene (630) are estimates, as is 1467
    for the towns first named in the judges' days. All sizes are guesses.
- **More events per era (2026-12-23).** 32 events, from Jefté to Nehemías'
  wall. Exact years only from "Toda Escritura" (Estudio 3, the chart) and
  Perspicacia: 997, 993, 732, 647, 642, 624, 617, 613, 607, 581, 536, 520,
  515, 468, 455. The rest are `around`, each with a note saying what the
  year rests on.
  - Estimates of mine for the owner to review: Micmash 1115, Nob 1083, the
    Ark in Jerusalén 1069, Eliseo's call 923, Naamán 912, Daniel's lions
    538, the scroll in Ecbátana 519.
  - Ramá 962 follows Perspicacia «Asá» (the 36th year counted from the
    division). Evil-Merodac 581 follows Perspicacia; the chart gives 580
    for the end of 2 Reyes.
  - Left out then (added below on 2026-12-22 as events between two years):
    Débora, Gedeón, Sansón, Rut, Samuel's
    thunder, Urías and Rabá, the statue of Dura, Jehosafat at Beracá.
- **Babilonia (2026-12-23).** Seven info cards in `landmarks.json` for the
  buildings named only by the research. Perspicacia names Etemenanki
  («Arqueología») and Esagila («Merodac»); the walled court rests on
  ¡Despertad! 1961 alone. «Decreto de Ciro» moved into the journey before
  its last step, word for word: it stood beside it as a loose event.
- **Towns by kind: done in 5233339.** Only cities get a town, and the
  Israelite and village lists are filled in.
- **Territories (2026-12-23).** Nothing added: no JW source draws a line for
  any of the gaps. Idumea and the Decápolis already show as names with no
  outline.
- **Story research (2026-12-23).** `plans/research/stories/`: each file ends
  with what is unsure.
- **Also for the owner to review (2026-12-23).** Ramá (Rentis) and Ziclag
  are tentative sites; Alejandría's 100 ha is the drawing's limit, not its
  real size; Aristarco is named only at the start of the voyage to Roma
  (Hechos 27:2) and is assumed on board to the end. The people a step names
  walk in its party, so Lot walks to Dan with Abrán though he was a captive
  there; taking him out of the step would also take it out of his entry in
  the genealogy.
- **Galacia's border (2026-12-22).** Antioquía de Pisidia and Derbe lie
  inside Galacia now. Corrected by `plans/research/borders/scripts/correct.mjs`
  and explained in `plans/research/borders.md`; `check:mapa` fails if
  Antioquía, Iconio, Listra or Derbe leaves the province.
  - Antioquía: the map's own dotted line (Perspicacia, «Asia Menor. Nombres
    de las provincias romanas») passes north of it; our tracing had cut
    through the town's dot. Study note on Hechos 13:14: a city of the
    province of Galacia. The line passes 8 km north of it.
  - Derbe: Perspicacia «Derbe» (after 41 E.C. the easternmost city of the
    province) and «Galacia». This goes against the drawn map, which doesn't
    print Derbe. The new line, 6 km beyond the town, is a guess: no source
    draws it.
- **Events with no year (2026-12-22).** An event can carry `span: [first,
  last]` besides `around` and `note`: the card says "entre 1450 y 1173
  a.E.C. · año aproximado" and shows the note, and `around` only sets its
  place on the timeline. Every approximate event shows its note now, journey
  steps too. The eight that had been left out, for the owner to review:
  - *Débora y Barac* (monte Tabor), 1450-1173. Perspicacia «Barac»: early in
    the time of the judges; «Jueces» gives the order (Ehúd, Barac, Gedeón,
    Jefté); «Jefté»: c. 1173. 1450 is where Toda Escritura starts the book.
    Perspicacia «Cronología» says the periods overlap and can't be shared
    out, so nothing narrower is claimed. Placed at 1350.
  - *Gedeón y sus 300* (manantial de Harod), same years and sources, after
    Débora. Placed at 1265, for the order only.
  - *Sansón derriba el templo de Dagón* (Gaza), 1173-1120: the last judge in
    Perspicacia «Jueces», after Jefté; Toda Escritura ends the book c. 1120.
  - *Rut y Boaz* (Belén), 1400-1301: Perspicacia «Boaz», around the 14th
    century a.E.C.; «Rut, Libro de»: no year.
  - *Mizpá* (Samuel), 1150-1117: over 20 years after the Ark was taken
    (1 Samuel 7:2; Perspicacia «Samuel»), before Saúl. **1150 is my
    reckoning**: 1 Samuel opens c. 1180 (Toda Escritura), some ten years for
    Samuel to be born and become a prophet, then the 20.
  - *David y Urías* (Rabá), 1070-1055: David in Jerusalén (1070), the siege of
    Rabá (Perspicacia «Urías», «Bat-seba»). **1055 is my reckoning**: Rehoboam
    was born c. 1038 (41 years old in 997, 1 Reyes 14:21), so Salomón, born
    after Urías' death and a first child's, was some 16 by then.
  - *Jehosafat* (Tecoa, for the valle de Beracá), 920-917: 2 Crónicas 20
    tells it "después" of Acab's death (c. 920) and before the alliance with
    Ocozías (20:35). Rests on the account's order; the reign is 936-911
    (Perspicacia «Jehosafat»).
  - *La estatua de Dura* (Babilonia), 605-582: Perspicacia «Imagen» (some
    time after the dream) and «Nabucodonosor» (dream 606 or 605, reign to
    582). «Dura»: the plain isn't identified.
  - Left out: Ana (added on 2026-12-23, with a span). No event was asked for, and nothing dates her but
    1 Samuel's opening, c. 1180.
- **Tier 3 (2026-12-22).** 15 places, each read in Perspicacia and its verses
  in the TNM. Coordinates are the usual ones of the site Perspicacia names
  (they are not in the publications), checked against the distance and
  direction it gives, in brackets where it gives one. `certain` by the rule
  above.
  - Certain: Queilá (Khirbet Qila; 14 km NW of Hebrón, it says 14), Zif (Tell
    Zif; 6 km SE, 6), Maón (Tell Maʽin; 13 km S, 13 SSE), Cálah (Nimrud; 33 km
    SSE of Nínive, 35), Hamat (Hama; 185 km N of Damasco, 190), Zoan (Tanis),
    No-Amón (Tebas).
  - Not certain: Punón (map B3's point; Perspicacia says "por lo general"
    Feinan, but first that the site is not sure), Timná (Tell el-Batashi; 7 km
    WNW of Bet-Semes, 7), Libná (Tell Bornat; 7.5 km NNE of Lakís, 8), Moréset
    (Tell el-Judeideh; 10 km SE of Gat, 10), Tadmor (Palmira; 216 km NE of
    Damasco, 210), Migdol (Tell el-Heir, the one of Jeremías 44:1, not the
    Éxodo's), Efraín (et-Taiyiba; 8 km ENE of Betel, it says 6), Nicópolis
    (the one in Epiro).
  - What the texts say comes from the verses in `refs`, and from the article
    for: Timná's two candidate sites, Cálah's palaces and end, Tadmor as a
    caravan stop, Zoan = Tanis, Tebas as Amón's centre, Efraín = Efrén
    (2 Crónicas 13:19), and why Epiro's Nicópolis fits best.
  - Years, for the owner to review: 1467 or 1473 for towns first named at the
    division or the conquest; Hamat 1512 (the spies); Tadmor 1017, Zoan 1943,
    Migdol 607, Nicópolis 31 and Efraín 980 from the articles; estimates of
    mine: Cálah 2200 like Nínive (ruins from 632), Moréset 777 (Miqueas),
    Tebas 1500 (ruins from 29 a.E.C., when the Romans laid it waste). All
    sizes are guesses but Cálah's.
  - Spellings read in the TNM: Timná (Perspicacia: Timnah), Zoan, No-Amón
    (Nahúm 3:8) and No, Hamat and Lebó-Hamat, Moréset, Efrén. Hebrón's card
    said "Zoán": now "Zoan" (Números 13:22).
  - Arimatea has no marker of its own: Perspicacia puts it at Rentis, where
    our Ramá of Samuel stands («Ramá» says the two would be the same). Ramá's
    card tells it, with Lucas 23:50-53. The search looks at names only, so
    "Arimatea" finds nothing yet.
  - Left out: Peor (Perspicacia «Peor» and «Bet-peor»: site unknown, only
    proposals). Pitom and Tarsis stay out as before.
- **The Éxodo's older stops against map B3 (2026-12-22).** None moved.
  - Ramesés, Sucot, Mará, Elim, Cadés, the Hor and Sitim match B3's points
    within 1 km. Sinaí and Nebo are 2.7 km off (the real peaks, step 1) and
    Jericó 2 km (the tell): inside B3's own error, up to 10 km.
  - The crossing is some 7 km from where B3's arrow meets the gulf, also at
    its head; Perspicacia «Éxodo» settles no exact spot.
  - Madián: B3 prints only the region's name, about 115 km north of our
    point. Not moved: a name is not a site, and Perspicacia «Madián» puts the
    land just east of the gulf of ʽAqaba, where ours is.
  - `certain`: B3 marks Ramesés, Sucot, Ezam and Elim with "(?)", and ours
    are `false`; Mará has none and is `true`.
- **Regions of Acts and Romans named (2026-12-30).** Eleven, in
  `features.json`, each with its refs and `whenSource`: Frigia, Misia,
  Pisidia, Licaonia, Ilírico, Italia, Chipre and Creta (from 33 E.C.), Libia,
  Elam and Media (from their first mention).
  - For the owner to review: the point each name stands on is the middle of
    the region as Perspicacia describes it, chosen by
    me; so are the years Libia 993 (2 Crónicas 12:3), Elam 1933 (Génesis
    14:1) and Media 740 (2 Reyes 17:6).
  - Left out: Bitinia, Ponto and Galacia (already named as provinces, as are
    Asia, Capadocia, Panfilia, Licia, Cilicia, Macedonia and Acaya); Dalmacia
    (the southern part of Ilírico, at the map's edge: two names on one land);
    Partia (its homeland, southeast of the Caspian, is off the map).
