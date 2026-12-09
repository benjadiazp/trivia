// People the Bible tells about without giving their name ("la niña
// israelita", "la sunamita"). Written by hand, here, and merged into
// src/data/people.json as hand-written people ("unnamed": true), with the
// links to their named relatives.
//
//   node scripts/genealogia/unnamed.mjs <cache>
//
// One of each entry's verses must contain its `word` in the TNM text (the
// cache), so a wrong reference can't slip in. Notes are our own words.
import { readFileSync, writeFileSync } from "fs";
import { join } from "path";
import { loadBible, parseRefs } from "./sources.mjs";

/** [id, name, sex, note, refs, word in the first verse, links] */
export const UNNAMED = [
  // Génesis
  ["esposa-de-cain", "La esposa de Caín", "f", "madre de Enoc, el hijo de Caín", ["Génesis 4:17"], "esposa", { spouses: ["cain"], children: ["enoc-1"] }],
  ["esposa-de-noe", "La esposa de Noé", "f", "una de las ocho personas que entraron en el arca", ["Génesis 7:7, 13", "1 Pedro 3:20"], "esposa", { spouses: ["noe"] }],
  ["esposa-de-sem", "La esposa de Sem", "f", "entró en el arca con su esposo", ["Génesis 7:13", "Génesis 8:16, 18"], "nueras", { spouses: ["sem"] }],
  ["esposa-de-cam", "La esposa de Cam", "f", "entró en el arca con su esposo", ["Génesis 7:13", "Génesis 8:16, 18"], "nueras", { spouses: ["cam"] }],
  ["esposa-de-jafet", "La esposa de Jafet", "f", "entró en el arca con su esposo", ["Génesis 7:13", "Génesis 8:16, 18"], "nueras", { spouses: ["jafet"] }],
  ["faraon-de-abrahan", "El faraón de los días de Abrahán", "m", "rey de Egipto que tomó a Sara", ["Génesis 12:14-20"], "Faraón", {}],
  ["siervo-de-abrahan", "El siervo de Abrahán", "m", "fue a buscar esposa para Isaac", ["Génesis 24:2-67"], "siervo", {}],
  ["esposa-de-lot", "La esposa de Lot", "f", "miró atrás al huir de Sodoma", ["Génesis 19:15, 16, 26", "Lucas 17:32"], "esposa", { spouses: ["lot"] }],
  ["hija-mayor-de-lot", "La hija mayor de Lot", "f", "madre de Moab", ["Génesis 19:30-37"], "hijas", { father: "lot", mother: "esposa-de-lot", children: ["moab"] }],
  ["hija-menor-de-lot", "La hija menor de Lot", "f", "madre de Ben-Ammí", ["Génesis 19:30-38"], "hijas", { father: "lot", mother: "esposa-de-lot", children: ["ben-ammi"] }],
  ["esposa-de-potifar", "La esposa de Potifar", "f", "acusó falsamente a José", ["Génesis 39:7-20"], "esposa", { spouses: ["potifar"] }],
  ["jefe-de-los-coperos", "El jefe de los coperos", "m", "copero del faraón; José interpretó su sueño", ["Génesis 40:1-23", "Génesis 41:9-13"], "coperos", {}],
  ["jefe-de-los-panaderos", "El jefe de los panaderos", "m", "panadero del faraón; José interpretó su sueño", ["Génesis 40:1-22"], "panaderos", {}],
  ["faraon-de-jose", "El faraón de los días de José", "m", "rey de Egipto que puso a José sobre el país", ["Génesis 41:14-46"], "Faraón", {}],
  // Éxodo a Rut
  ["hija-de-faraon", "La hija del faraón", "f", "sacó a Moisés del Nilo y lo crio", ["Éxodo 2:5-10", "Hebreos 11:24"], "hija", {}],
  ["faraon-del-exodo", "El faraón del Éxodo", "m", "rey de Egipto que no dejó ir a Israel", ["Éxodo 5:1-2", "Éxodo 14:5-9", "Romanos 9:17"], "Faraón", {}],
  ["mujer-de-tebez", "La mujer de Tebez", "f", "hirió de muerte a Abimélec con una piedra de molino", ["Jueces 9:50-54", "2 Samuel 11:21"], "mujer", {}],
  ["hija-de-jefte", "La hija de Jefté", "f", "sirvió toda su vida en el tabernáculo", ["Jueces 11:34-40"], "hija", { father: "jefte" }],
  ["esposa-de-manoah", "La esposa de Manóah", "f", "madre de Sansón; un ángel le anunció su nacimiento", ["Jueces 13:2-24"], "esposa", { spouses: ["manoah"], children: ["sanson"] }],
  ["levita-de-efrain", "El levita de Efraín", "m", "su concubina fue asesinada en Guibeá", ["Jueces 19:1-30"], "levita", {}],
  ["concubina-del-levita", "La concubina del levita", "f", "asesinada por hombres de Guibeá", ["Jueces 19:1-30"], "concubina", { spouses: ["levita-de-efrain"] }],
  // Samuel a Reyes
  ["medium-de-endor", "La médium de En-Dor", "f", "Saúl la consultó antes de morir", ["1 Samuel 28:7-25"], "médium", {}],
  ["mujer-sabia-de-tecoa", "La mujer sabia de Tecoa", "f", "convenció a David de que hiciera volver a Absalón", ["2 Samuel 14:2-20"], "mujer", {}],
  ["mujer-sabia-de-abel", "La mujer sabia de Abel-Bet-Maacá", "f", "salvó su ciudad del ejército de Joab", ["2 Samuel 20:16-22"], "mujer", {}],
  ["hija-de-faraon-esposa-de-salomon", "La hija del faraón, esposa de Salomón", "f", "esposa egipcia del rey Salomón", ["1 Reyes 3:1", "1 Reyes 7:8", "1 Reyes 9:24"], "hija", { spouses: ["salomon"] }],
  ["reina-de-saba", "La reina de Saba", "f", "visitó a Salomón para probar su sabiduría", ["1 Reyes 10:1-13", "Mateo 12:42"], "reina", {}],
  ["hombre-de-dios-de-juda", "El hombre de Dios de Judá", "m", "profeta que habló contra el altar de Betel", ["1 Reyes 13:1-32"], "hombre", {}],
  ["profeta-anciano-de-betel", "El profeta anciano de Betel", "m", "engañó al hombre de Dios de Judá", ["1 Reyes 13:11-32"], "profeta", {}],
  ["viuda-de-sarepta", "La viuda de Sarepta", "f", "alimentó a Elías; él resucitó a su hijo", ["1 Reyes 17:9-24", "Lucas 4:25, 26"], "viuda", {}],
  ["hijo-de-la-viuda-de-sarepta", "El hijo de la viuda de Sarepta", "m", "Elías lo resucitó", ["1 Reyes 17:17-24"], "hijo", { mother: "viuda-de-sarepta" }],
  ["la-sunamita", "La sunamita", "f", "hospedó a Eliseo; él resucitó a su hijo", ["2 Reyes 4:8-37", "2 Reyes 8:1-6"], "sunamita", {}],
  ["hijo-de-la-sunamita", "El hijo de la sunamita", "m", "Eliseo lo resucitó", ["2 Reyes 4:17-37"], "hijo", { mother: "la-sunamita" }],
  ["nina-israelita", "La niña israelita", "f", "sierva de la esposa de Naamán; habló de Eliseo", ["2 Reyes 5:2-4"], "niña", {}],
  ["esposa-de-naaman", "La esposa de Naamán", "f", "la niña israelita la servía", ["2 Reyes 5:2"], "esposa", { spouses: ["naaman-2"] }],
  ["rabsaque", "El rabsaqué", "m", "oficial asirio que se burló de Jehová ante Jerusalén", ["2 Reyes 18:17-37", "Isaías 36:2-22"], "rabsaqué", {}, ["Rabsaqué", "1200003618"]],
  // Job a Malaquías
  ["esposa-de-job", "La esposa de Job", "f", "le dijo a Job que maldijera a Dios", ["Job 2:9, 10"], "esposa", { spouses: ["job"] }],
  ["la-sulamita", "La sulamita", "f", "joven del Cantar de los Cantares, fiel a su pastor", ["El Cantar de los Cantares 6:13"], "sulamita", {}, ["Sulamita", "1200004094"]],
  ["esposa-de-isaias", "La profetisa, esposa de Isaías", "f", "madre de Maher-Salal-Has-Baz", ["Isaías 8:3"], "profetisa", { spouses: ["isaias"], children: ["maher-salal-has-baz"] }],
  ["esposa-de-ezequiel", "La esposa de Ezequiel", "f", "murió y Ezequiel no hizo duelo, como señal", ["Ezequiel 24:16-18"], "esposa", { spouses: ["ezequiel"] }],
  ["rey-de-ninive", "El rey de Nínive", "m", "se arrepintió al oír a Jonás", ["Jonás 3:6-9"], "rey", {}],
  // Evangelios
  ["hija-de-herodias", "La hija de Herodías", "f", "bailó ante Herodes y pidió la cabeza de Juan", ["Mateo 14:6-11", "Marcos 6:22-28"], "hija", { father: "filipo-1", mother: "herodias", spouses: ["filipo-2"] }, ["Salomé, 2", "1200003808"]],
  ["suegra-de-pedro", "La suegra de Pedro", "f", "Jesús le quitó la fiebre", ["Mateo 8:14, 15", "Marcos 1:30, 31"], "suegra", {}],
  ["esposa-de-pedro", "La esposa de Pedro", "f", "acompañaba a Pedro en sus viajes", ["1 Corintios 9:5", "Mateo 8:14"], "esposa", { spouses: ["pedro"], mother: "suegra-de-pedro" }],
  ["hija-de-jairo", "La hija de Jairo", "f", "niña de 12 años que Jesús resucitó", ["Marcos 5:22-43", "Lucas 8:41-56"], "hija", { father: "jairo" }],
  ["mujer-con-flujo-de-sangre", "La mujer con flujo de sangre", "f", "se curó al tocar el manto de Jesús", ["Marcos 5:25-34", "Lucas 8:43-48"], "mujer", {}],
  ["mujer-samaritana", "La mujer samaritana", "f", "habló con Jesús junto al pozo de Jacob", ["Juan 4:7-42"], "mujer", {}],
  ["mujer-sirofenicia", "La mujer sirofenicia", "f", "su fe hizo que Jesús sanara a su hija", ["Marcos 7:24-30", "Mateo 15:21-28"], "mujer", {}, ["Sirofenicia", "1200004286"]],
  ["hija-de-la-sirofenicia", "La hija de la mujer sirofenicia", "f", "Jesús la libró de un demonio", ["Marcos 7:25-30"], "hija", { mother: "mujer-sirofenicia" }],
  ["viuda-de-nain", "La viuda de Naín", "f", "Jesús resucitó a su único hijo", ["Lucas 7:11-17"], "viuda", {}],
  ["hijo-de-la-viuda-de-nain", "El hijo de la viuda de Naín", "m", "Jesús lo resucitó", ["Lucas 7:12-15"], "hijo", { mother: "viuda-de-nain" }],
  ["mujer-que-unjio-los-pies", "La mujer que ungió los pies de Jesús", "f", "pecadora perdonada en casa de un fariseo", ["Lucas 7:36-50"], "mujer", {}],
  ["viuda-pobre", "La viuda pobre", "f", "dio dos monedas pequeñas, todo lo que tenía", ["Marcos 12:41-44", "Lucas 21:1-4"], "viuda", {}],
  ["joven-rico", "El joven rico", "m", "no quiso dejar sus bienes para seguir a Jesús", ["Mateo 19:16-22", "Marcos 10:17-22"], "joven", {}],
  ["centurion-de-capernaum", "El oficial del ejército de Capernaúm", "m", "Jesús alabó su fe y sanó a su siervo", ["Mateo 8:5-13", "Lucas 7:1-10"], "oficial", {}],
  ["funcionario-del-rey", "El funcionario del rey", "m", "Jesús sanó a su hijo desde Caná", ["Juan 4:46-54"], "funcionario", {}],
  ["ciego-de-nacimiento", "El hombre ciego de nacimiento", "m", "Jesús le dio la vista en sábado", ["Juan 9:1-41"], "ciego", {}],
  ["endemoniado-gadareno", "El endemoniado de los gerasenos", "m", "Jesús echó de él a los demonios llamados Legión", ["Marcos 5:1-20", "Lucas 8:26-39"], "hombre", {}],
  ["delincuente-arrepentido", "El delincuente arrepentido", "m", "colgado junto a Jesús; Jesús le prometió el Paraíso", ["Lucas 23:32, 39-43"], "delincuentes", {}],
  ["centurion-de-la-ejecucion", "El oficial del ejército en la ejecución", "m", "dijo que Jesús era Hijo de Dios", ["Mateo 27:54", "Marcos 15:39, 44, 45"], "oficial", {}],
  ["esposa-de-pilato", "La esposa de Pilato", "f", "avisó a Pilato por un sueño sobre Jesús", ["Mateo 27:19"], "esposa", { spouses: ["pilato"] }],
  ["sirvienta-del-sumo-sacerdote", "La sirvienta portera", "f", "le preguntó a Pedro si era discípulo de Jesús", ["Juan 18:16, 17", "Mateo 26:69"], "sirvienta", {}],
  // Hechos
  ["cojo-de-la-puerta-hermosa", "El cojo de la Puerta Hermosa", "m", "Pedro lo sanó en el templo", ["Hechos 3:2-10", "Hechos 4:22"], "hombre", {}],
  ["eunuco-etiope", "El eunuco etíope", "m", "Felipe le predicó y lo bautizó", ["Hechos 8:26-39"], "eunuco", {}],
  ["sirvienta-de-filipos", "La sirvienta de Filipos", "f", "Pablo echó de ella un demonio de adivinación", ["Hechos 16:16-19"], "sirvienta", {}],
  ["carcelero-de-filipos", "El carcelero de Filipos", "m", "se bautizó con su familia", ["Hechos 16:23-34"], "carcelero", {}],
  ["hermana-de-pablo", "La hermana de Pablo", "f", "madre del sobrino que salvó a Pablo", ["Hechos 23:16"], "hermana", {}],
  ["sobrino-de-pablo", "El sobrino de Pablo", "m", "avisó del complot para matar a Pablo", ["Hechos 23:16-22"], "hijo", { mother: "hermana-de-pablo" }],
];

if (import.meta.url === `file://${process.argv[1]}`) {
  const [cache] = process.argv.slice(2);
  if (!cache) {
    console.error("Usage: node scripts/genealogia/unnamed.mjs <cache>");
    process.exit(1);
  }
  const bible = loadBible(cache);
  const root = new URL("../../", import.meta.url).pathname;
  const path = join(root, "src/data/people.json");
  const data = JSON.parse(readFileSync(path, "utf8")).filter((p) => !p.unnamed);
  const byId = new Map(data.map((p) => [p.id, p]));
  const ids = new Set(UNNAMED.map((u) => u[0]));
  const problems = [];
  const added = [];
  for (const [id, name, sex, note, refs, word, links, it] of UNNAMED) {
    const verses = refs.flatMap((r) => parseRefs(r));
    if (!verses.some((v) => (bible.get(v) ?? "").toLowerCase().includes(word.toLowerCase()))) problems.push(`${id}: "${word}" not in ${refs.join("; ")}`);
    for (const r of refs) if (!parseRefs(r).every((v) => bible.has(v))) problems.push(`${id}: no such verse in ${r}`);
    for (const other of [links.father, links.mother, ...(links.spouses ?? []), ...(links.children ?? [])].filter(Boolean))
      if (!byId.has(other) && !ids.has(other)) problems.push(`${id}: unknown person ${other}`);
    const p = { id, names: [name], note, sex, unnamed: true };
    if (links.father) p.father = links.father;
    if (links.mother) p.mother = links.mother;
    if (links.spouses) p.spouses = links.spouses;
    p.refs = refs;
    if (it) [p.it, p.itId] = it;
    added.push(p);
    // A named child gets this person as their mother or father.
    for (const c of links.children ?? []) {
      const child = byId.get(c);
      const kind = sex === "f" ? "mother" : "father";
      if (child && child[kind] && child[kind] !== id) problems.push(`${c} already has a ${kind}: ${child[kind]}`);
      else if (child) child[kind] = id;
    }
  }
  if (problems.length) {
    console.error(problems.join("\n"));
    process.exit(1);
  }
  const all = [...data, ...added];
  writeFileSync(path, "[\n" + all.map((p) => "  " + JSON.stringify(p)).join(",\n") + "\n]\n");
  console.log(`${added.length} unnamed people added (${all.length} in all)`);
}
