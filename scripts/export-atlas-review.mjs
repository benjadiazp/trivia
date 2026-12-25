// Writes docs/mapa.md, a review list of the map's places, journeys and
// events for the owner. Generated: never edit docs/mapa.md by hand.
// Usage: npm run review:mapa
import { writeFileSync } from "fs";
import { events, journeys, placeById, places, whenText } from "../src/app/estudio/mapa/atlas.mjs";
import { formatYear } from "../src/app/estudio/years.mjs";

// Before Adán: the period by name, never "hacia" a year.
const when = (e) => (e.period !== undefined ? `${formatYear(e.when)} — ${e.note}` : e.exact ? `${formatYear(e.when)} (${e.source}).` : `${whenText(e)} — ${e.note}`);
const lines = ["# Mapa bíblico: revisión", "", "Generado por `npm run review:mapa`. No editar a mano.", ""];
lines.push(`## Lugares (${places.length})`, "", "Los marcados con (probable) no tienen una ubicación segura.", "");
for (const p of places) lines.push(`- **${p.name}**${p.certain ? "" : " (probable)"}: ${p.about} _${p.refs.join("; ")}_`);
for (const j of journeys) {
  lines.push("", `## ${j.title}`, "");
  events.filter((e) => e.journey === j.id).sort((a, b) => a.step - b.step).forEach((e, i) => {
    // Before Adán: no place (the creative days happen over the whole earth).
    // Nor where the Bible names none (the Flood before the ark comes to rest).
    const place = e.period !== undefined ? undefined : placeById.get(e.place);
    lines.push(`${i + 1}. **${e.title}** · ${place ? `${place.name} · ` : ""}${when(e)} ${e.text} _${e.refs.join("; ")}_`);
  });
}
lines.push("", "## Otros sucesos", "");
for (const e of events.filter((x) => !x.journey)) lines.push(`- **${e.title}** · ${placeById.get(e.place).name} · ${when(e)} ${e.text} _${e.refs.join("; ")}_`);
writeFileSync(new URL("../docs/mapa.md", import.meta.url), lines.join("\n") + "\n");
console.log("Wrote docs/mapa.md");
