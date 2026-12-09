// Merges the extraction lines (<cache>/extract/*.jsonl) into
// src/data/people.json. See plans/genealogia-import.md.
//
//   node scripts/genealogia/import.mjs <cache> [--dry-run]
//
// People written by hand (no "auto" field) keep everything they have; the
// import only adds what they lack (a parent, a spouse, the Perspicacia key).
// Imported people ("auto": true) are rebuilt on every run, so corrections go
// in scripts/genealogia/overrides.json, never in people.json.
import { readFileSync, readdirSync, writeFileSync, existsSync } from "fs";
import { join } from "path";
import { BOOKS, fold, loadBible, parseRefs } from "./sources.mjs";
import { UNNAMED } from "./unnamed.mjs";

const [cache, flag] = process.argv.slice(2);
if (!cache) {
  console.error("Usage: node scripts/genealogia/import.mjs <cache> [--dry-run]");
  process.exit(1);
}
const root = new URL("../../", import.meta.url).pathname;
const peoplePath = join(root, "src/data/people.json");
const overridesPath = join(root, "scripts/genealogia/overrides.json");
const reportPath = join(cache, "import-report.json");

const bible = loadBible(cache);
const index = JSON.parse(readFileSync(join(cache, "it/index.json"), "utf8"));
const overrides = existsSync(overridesPath) ? JSON.parse(readFileSync(overridesPath, "utf8")) : {};

// --- Read the extraction ----------------------------------------------------

const lines = [];
// The readers' lines live in the repo (names, verses and short roles in our
// own words; no source text), so the import can be rerun without reading again.
const extractDir = join(root, "scripts/genealogia/extract");
for (const f of readdirSync(extractDir).filter((f) => f.endsWith(".jsonl")).sort()) {
  for (const [i, line] of readFileSync(join(extractDir, f), "utf8").split("\n").entries()) {
    if (!line.trim()) continue;
    try {
      lines.push({ ...JSON.parse(line), repair: f.startsWith("zz") });
    } catch {
      console.error(`${f}:${i + 1}: not JSON`);
    }
  }
}
// The repair pass (files "zz-…") replaces earlier lines for the same person.
{
  const repaired = new Set(lines.filter((l) => l.repair && !l.kind).map((l) => `${l.art}#${l.n ?? 0}`));
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i];
    if (!l.kind && !l.repair && repaired.has(`${l.art}#${l.n ?? 0}`)) lines.splice(i, 1);
  }
}
const report = { kinds: {}, unresolved: [], unverified: [], ambiguous: [], spelling: [], sex: [], seeMissing: [], cycles: [] };
const entries = [];
for (const l of lines) {
  if (l.kind) {
    report.kinds[l.kind] = (report.kinds[l.kind] ?? 0) + 1;
    continue;
  }
  if (!l.name || !l.art) continue;
  // Perspicacia's number tells people apart; two unnumbered people in one
  // article (a nickname article) are told apart by name.
  let key = `${l.art}#${l.n ?? 0}`;
  if (entries.some((e) => e.key === key)) key = `${key}~${l.name}`;
  const o = overrides[key] ?? {};
  if (o.drop) continue;
  entries.push({ ...l, ...o, key, verses: parseRefs([o.refs ?? l.refs, ...(o.extraRefs ?? [])].filter(Boolean).join("; ")) });
}

// "véase X": the same person under another article. Join them.
const byTitle = new Map();
for (const e of entries) {
  const t = fold(index[e.art] ?? e.title);
  if (!byTitle.has(t)) byTitle.set(t, []);
  byTitle.get(t).push(e);
}
const chapterOfVerse = (v) => v.replace(/:\d+$/, "");
for (const e of entries.filter((x) => x.see || x.mergeInto)) {
  const targets = e.mergeInto ? entries.filter((t) => t.key === e.mergeInto) : (byTitle.get(fold(e.see)) ?? []).filter((t) => t !== e);
  // The one sharing a verse with this entry; else the only one sharing a chapter.
  const best = (score) => {
    const ranked = targets.map((t) => [t, score(t)]).sort((a, b) => b[1] - a[1]);
    return ranked[0]?.[1] > 0 && !(ranked[1]?.[1] === ranked[0][1]) ? ranked[0][0] : null;
  };
  let target =
    targets.length === 1
      ? targets[0]
      : (best((t) => t.verses.filter((v) => e.verses.includes(v)).length) ??
        best((t) => t.verses.filter((v) => e.verses.some((w) => chapterOfVerse(w) === chapterOfVerse(v))).length));
  // Two articles that send to each other: follow to the one that stays.
  for (let i = 0; target?.mergedInto && i < 5; i++) target = target.mergedInto;
  if (!target || target === e) {
    report.seeMissing.push(`${e.key} ${e.name} → ${e.see}`);
    e.see = null;
    continue;
  }
  target.aka = [...new Set([...(target.aka ?? []), e.name, ...(e.aka ?? [])])];
  target.verses = [...new Set([...target.verses, ...e.verses])];
  target.refs = [target.refs, e.refs].filter(Boolean).join("; ");
  for (const k of ["father", "mother"]) if (!target[k] && e[k]) target[k] = e[k];
  target.spouses = [...(target.spouses ?? []), ...(e.spouses ?? [])];
  target.children = [...(target.children ?? []), ...(e.children ?? [])];
  e.mergedInto = target;
}
// A cross-reference that couldn't be joined and has no verses of its own is
// only a pointer: leave it out.
report.droppedPointers = [];
const kept = entries.filter((e) => {
  if (e.mergedInto) return false;
  if (!e.verses.length) {
    report.droppedPointers.push(`${e.key} ${e.name}${e.see ? ` → ${e.see}` : ""}`);
    return false;
  }
  return true;
});

// --- Spelling: the TNM's, from the person's own verses ------------------------

const words = (text) => text.match(/[A-ZÁÉÍÓÚÑ][\p{L}]*(?:-[A-ZÁÉÍÓÚÑ]?[\p{L}]+)*/gu) ?? [];
// Every name the Bible prints, to tell Bible people from others Perspicacia
// describes (Alejandro Magno, Nabonido…), who are not named in the Bible.
const bibleNames = new Set();
for (const text of bible.values()) for (const w of words(text)) bibleNames.add(fold(w));
report.notInBible = [];
const people = kept.filter((p) => {
  const inVerses = (wanted) => {
    const seen = new Map();
    for (const v of p.verses) for (const w of words(bible.get(v) ?? "")) if (fold(w) === wanted) seen.set(w, (seen.get(w) ?? 0) + 1);
    return [...seen].sort((a, b) => b[1] - a[1])[0]?.[0];
  };
  // "Herodes Agripa II" is "Agripa" in the verses; "Tiglat-piléser III" is "Tiglat-piléser".
  const tries = [
    p.name,
    p.name.replace(/\s+[IVX]+$/, ""),
    ...p.name.split(/\s+/).filter((w) => /^[A-ZÁÉÍÓÚÑ]\p{L}{2,}/u.test(w)).reverse(),
    ...(p.aka ?? []),
  ];
  let best = null;
  for (const t of tries) if ((best = inVerses(fold(t)))) break;
  if (best && best !== p.name) {
    p.aka = [...new Set([...(p.aka ?? []), p.name])];
    p.name = best;
  } else if (!best) {
    if (![p.name, ...(p.aka ?? [])].some((n) => bibleNames.has(fold(n)))) {
      report.notInBible.push(`${p.key} ${p.name}`);
      return false;
    }
    report.spelling.push(`${p.key} ${p.name}: not found in ${p.verses.slice(0, 3).join(", ")}`);
  }
  p.aka = [...new Set(p.aka ?? [])].filter((n) => fold(n) !== fold(p.name));
  return true;
});

// --- The people written by hand -------------------------------------------------

const data = JSON.parse(readFileSync(peoplePath, "utf8"));
const core = data.filter((p) => !p.auto);
const coreVerses = new Map(core.map((p) => [p.id, parseRefs((p.refs ?? []).join("; "))]));
const coreOf = new Map(); // entry key -> core id
for (const c of core.filter((p) => !p.unnamed)) {
  const names = c.names.map(fold);
  const candidates = people.filter((p) => names.includes(fold(p.name)) || (p.aka ?? []).some((a) => names.includes(fold(a))));
  const forced = Object.entries(overrides).find(([, o]) => o.core === c.id)?.[0];
  const overlap = (p) => p.verses.filter((v) => coreVerses.get(c.id).includes(v)).length;
  const match = forced
    ? people.find((p) => p.key === forced)
    : candidates.length === 1
      ? candidates[0]
      : candidates.toSorted((a, b) => overlap(b) - overlap(a)).find((p, i, all) => overlap(p) > 0 && (all.length === 1 || overlap(all[1]) < overlap(p)));
  if (match && !coreOf.has(match.key)) coreOf.set(match.key, c.id);
  else if (!match) report.ambiguous.push(`core ${c.id}: ${candidates.length} candidates`);
}

// --- Ids ------------------------------------------------------------------------

const slug = (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const taken = new Set(core.map((p) => p.id));
const bySlug = new Map();
for (const p of people) {
  if (coreOf.has(p.key)) continue;
  const s = slug(p.name);
  bySlug.set(s, [...(bySlug.get(s) ?? []), p]);
}
for (const [s, group] of bySlug) {
  for (const p of group) {
    let id = group.length === 1 && !taken.has(s) ? s : `${s}-${p.n ?? 1}`;
    for (let k = 2; taken.has(id); k++) id = `${s}-${p.n ?? 1}-${k}`;
    taken.add(id);
    p.id = id;
  }
}
for (const p of people) if (coreOf.has(p.key)) p.id = coreOf.get(p.key);
const byId = new Map(people.map((p) => [p.id, p]));

// --- Links -----------------------------------------------------------------------

const nameIndex = new Map();
const addName = (n, p) => {
  const f = fold(n);
  if (!nameIndex.has(f)) nameIndex.set(f, new Set());
  nameIndex.get(f).add(p);
};
for (const p of people) for (const n of [p.name, ...(p.aka ?? [])]) addName(n, p);

const chapterOf = (v) => v.replace(/:\d+$/, "");
// A verse and the four on each side (a whole chapter when the reference is
// a chapter): a family is often named over a few verses (Génesis 38:24-29).
const byChapter = new Map();
for (const v of bible.keys()) {
  const c = chapterOf(v);
  if (!byChapter.has(c)) byChapter.set(c, []);
  byChapter.get(c).push(v);
}
const near = (v) => {
  const m = v.match(/^(.*):(\d+)$/);
  if (!m) return byChapter.get(v) ?? [];
  return [-4, -3, -2, -1, 0, 1, 2, 3, 4].map((d) => `${m[1]}:${+m[2] + d}`).filter((x) => bible.has(x));
};
const namesIn = (verse) => new Set(words(bible.get(verse) ?? "").map(fold));
const mentions = (p, verse) => {
  const inVerse = namesIn(verse);
  return [p.name, ...(p.aka ?? [])].some((n) => inVerse.has(fold(n)));
};

let lastHow = "";
/** The person a link names, or null with the reason in the report. */
function resolve(from, link, kind) {
  const candidates = [...(nameIndex.get(fold(link.name)) ?? [])].filter((c) => c !== from);
  const where = parseRefs(link.refs ?? "");
  const context = [...new Set([...where, ...from.verses])];
  // Among people with the same name: the one whose own verses include the
  // verses that state the link; else the only one in the same chapter; else
  // the only one in the same book. The Bible text check below still applies.
  const bookOf = (v) => v.replace(/ \d+(:\d+)?$/, "");
  const tiers = [
    (c) => context.filter((v) => c.verses.includes(v)).length,
    (c) => context.filter((v) => c.verses.some((w) => chapterOf(w) === chapterOf(v))).length,
    (c) => context.filter((v) => c.verses.some((w) => bookOf(w) === bookOf(v))).length,
  ];
  let chosen = null;
  let how = "only one with that name";
  if (candidates.length === 1) chosen = candidates[0];
  else if (candidates.length > 1)
    for (const [i, tier] of tiers.entries()) {
      const ranked = candidates.map((c) => [c, tier(c)]).sort((a, b) => b[1] - a[1]);
      if (ranked[0][1] > 0) {
        if (ranked[0][1] > ranked[1][1]) chosen = ranked[0][0];
        how = `${candidates.length} with that name, chosen by ${["verse", "chapter", "book"][i]}`;
        break;
      }
    }
  if (!chosen) {
    report.unresolved.push(`${from.id} (${from.key}) ${kind} ${link.name}: ${candidates.length} candidates`);
    return null;
  }
  // The Bible text must show it: around a verse that states it (two verses
  // either side), both people are named.
  const shown = context.some((v) => near(v).some((w) => mentions(from, w)) && near(v).some((w) => mentions(chosen, w)));
  if (!shown) {
    report.unverified.push(`${from.id} ${kind} ${chosen.id}: not in ${context.slice(0, 4).join(", ")}`);
    return null;
  }
  lastHow = how;
  return chosen;
}

const links = [];
for (const p of people) {
  for (const kind of ["father", "mother"]) {
    if (!p[kind]?.name) continue;
    const parent = resolve(p, p[kind], kind);
    if (parent) {
      p[`${kind}Id`] = parent.id;
      links.push({ child: p.id, kind, parent: parent.id, from: "article", how: lastHow });
    }
  }
  p.spouseIds = [];
  for (const s of p.spouses ?? []) {
    const spouse = s?.name ? resolve(p, s, "spouse") : null;
    if (spouse && !p.spouseIds.includes(spouse.id)) p.spouseIds.push(spouse.id);
  }
}
// Children an article names ("padre de Adoniram"): the link from the other side.
const setParent = (child, parent, how) => {
  const sex = parent.sex === "f" || parent.sex === "m" ? parent.sex : null;
  if (!sex) return false;
  const kind = sex === "m" ? "fatherId" : "motherId";
  if (child[kind] && child[kind] !== parent.id) {
    report.conflicts ??= [];
    report.conflicts.push(`${child.id}: ${kind} ${child[kind]}, but ${how} says ${parent.id}`);
    return false;
  }
  if (child[kind]) return false;
  child[kind] = parent.id;
  links.push({ child: child.id, kind: sex === "m" ? "father" : "mother", parent: parent.id, from: how, how: lastHow });
  report.added ??= {};
  report.added[how] = (report.added[how] ?? 0) + 1;
  return true;
};
for (const p of people) {
  for (const c of p.children ?? []) {
    if (!c?.name) continue;
    const child = resolve(p, c, "child");
    if (child) setParent(child, p, "article: children");
  }
}

// What the Bible text itself says, for links Perspicacia doesn't spell out.
const NAME = String.raw`[A-ZÁÉÍÓÚÑ][\p{L}]*(?:-[A-ZÁÉÍÓÚÑ]?[\p{L}]+)*`;
// 1. "Abidán hijo de Guideoní", "Joab hijo de Zeruyá", in the person's own
//    verses. The parent's name is only looked ahead at, so in "hijo de
//    Janaí, hijo de José" (Lucas 3:24) Janaí is still there for the next link.
for (const p of people) {
  if (p.fatherId && p.motherId) continue;
  const mine = new Set([p.name, ...(p.aka ?? [])].map(fold));
  for (const v of p.verses) {
    // With the next verse: Lucas 3:25 ends "hijo de Nagái," and 3:26 goes on
    // "hijo de Maat".
    const next = v.replace(/:(\d+)$/, (_, n) => `:${+n + 1}`);
    const text = `${bible.get(v) ?? ""} ${bible.get(next) ?? ""}`;
    for (const m of text.matchAll(new RegExp(String.raw`(${NAME}),? (hijo|hija) de (?=(${NAME}))`, "gu"))) {
      if (!mine.has(fold(m[1]))) continue;
      if ((m[2] === "hija") !== (p.sex === "f")) continue;
      const parent = resolve(p, { name: m[3], refs: bible.has(next) ? `${v}; ${next}` : v }, "text: hijo de");
      if (parent) setParent(p, parent, "text: hijo de");
    }
  }
}
// 2. "Ram llegó a ser padre de Aminadab", "Los hijos de Sobal fueron Alván,
//    Manáhat…", "Los hijos de Judá: Pérez, Hezrón…". Only between people whose
//    own verses include that verse.
const LIST = String.raw`((?:(?:de )?${NAME}(?:, | y |,? y de ))*(?:de )?${NAME})`;
const listNames = (s) => s.split(/, | y |,? y de /).map((x) => x.replace(/^de /, "").trim()).filter(Boolean);
// The people with that name whose verses include this verse; if none, the
// ones with a verse at most two verses away ("Aquim fue padre de Eliud" is
// Mateo 1:14, Eliud's verses are 1:15, 16; but Jacob in Mateo 1:2 is not
// the Jacob of 1:15).
const withVerse = (name, v) => {
  const all = [...(nameIndex.get(fold(name)) ?? [])];
  const exact = all.filter((x) => x.verses.includes(v));
  if (exact.length) return exact;
  const close = new Set(near(v).filter((w) => Math.abs(+w.split(":")[1] - +v.split(":")[1]) <= 2));
  return all.filter((x) => x.verses.some((w) => close.has(w)));
};
for (const [v, text] of bible) {
  const pairs = [];
  for (const m of text.matchAll(new RegExp(String.raw`(${NAME}) (?:llegó a ser|fue) (?:el )?padre de ${LIST}`, "gu")))
    pairs.push([m[1], listNames(m[2])]);
  for (const m of text.matchAll(new RegExp(String.raw`[Ll]os hijos de (${NAME})(?: [a-zé ]{0,30}?)?(?: fueron|:) ${LIST}`, "gu")))
    pairs.push([m[1], listNames(m[2])]);
  for (const [parentName, kids] of pairs) {
    const parents = withVerse(parentName, v);
    if (parents.length !== 1) continue;
    for (const k of kids) {
      const found = withVerse(k, v);
      if (found.length === 1 && found[0] !== parents[0]) setParent(found[0], parents[0], "text: lists");
    }
  }
}

// Links set by hand (overrides.json), for what the matching can't settle.
// Keyed by Perspicacia's article and number, or by "id:<id>"; null removes
// a link the matching got wrong.
for (const p of people) {
  const o = { ...overrides[p.key], ...overrides[`id:${p.id}`] };
  if ("father" in o) p.fatherId = o.father ?? undefined;
  if ("mother" in o) p.motherId = o.mother ?? undefined;
  if ("spouses" in o) p.spouseIds = o.spouses;
}

// A parent's sex follows from being a father or a mother.
for (const p of people) {
  if (p.fatherId) byId.get(p.fatherId).sexFromLink ??= "m";
  if (p.motherId) byId.get(p.motherId).sexFromLink ??= "f";
}

// --- Write ------------------------------------------------------------------------

// Bible order of a person's first verse, and where the name is in it, so
// siblings listed in one verse keep the Bible's order.
const bookIndex = new Map(BOOKS.map((b, i) => [b, i]));
const position = (p) => {
  const first = p.verses
    .map((v) => {
      const m = v.match(/^(.*) (\d+):(\d+)$/);
      return m ? [bookIndex.get(m[1]) ?? 99, +m[2], +m[3], v] : [99, 0, 0, v];
    })
    .sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2])[0];
  if (!first) return [99, 0, 0, 0];
  const at = (bible.get(first[3]) ?? "").search(new RegExp(p.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  return [first[0], first[1], first[2], at < 0 ? 999 : at];
};

const compactRefs = (text) =>
  (text ?? "")
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((part, i, all) => {
      const m = part.match(/^((?:[1-3]\s?)?[A-ZÁÉÍÓÚ][a-záéíóúñ]*)\s+(.*)$/);
      if (!m) return part;
      const verses = parseRefs(part);
      const book = verses[0]?.replace(/ \d+(:\d+)?$/, "");
      return book ? `${book} ${m[2]}` : part;
    })
    // Bare continuations ("93:2") belong to the book before them.
    .reduce((acc, part) => {
      if (/^\d/.test(part) && acc.length) acc[acc.length - 1] += `; ${part}`;
      else acc.push(part);
      return acc;
    }, []);

const out = core.map((c) => {
  const e = people.find((p) => p.id === c.id);
  if (!e) return c;
  const merged = { ...c, it: `${index[e.art] ?? e.title}${e.n ? `, ${e.n}` : ""}`, itId: e.art };
  if (!merged.note && e.role) merged.note = e.role;
  if (!merged.father && e.fatherId) merged.father = e.fatherId;
  if (!merged.mother && e.motherId) merged.mother = e.motherId;
  const o = overrides[`id:${c.id}`] ?? {};
  if (o.father === null) delete merged.father;
  if (o.mother === null) delete merged.mother;
  const spouses = o.spouses ?? [...new Set([...(c.spouses ?? []), ...e.spouseIds])];
  if (spouses.length) merged.spouses = spouses;
  return merged;
});
const auto = people
  .filter((p) => !coreOf.has(p.key))
  .map((p) => ({ p, pos: position(p) }))
  .sort((a, b) => a.pos[0] - b.pos[0] || a.pos[1] - b.pos[1] || a.pos[2] - b.pos[2] || a.pos[3] - b.pos[3])
  .map(({ p }) => {
    // A combined name ("Judas Tadeo") or the sex can be set by hand; the
    // parts of a name stay searchable. Matching above used the plain names.
    const o = { ...overrides[p.key], ...overrides[`id:${p.id}`] };
    let sex = o.sex ?? (p.sex === "m" || p.sex === "f" ? p.sex : p.sexFromLink);
    if (p.sexFromLink && sex !== p.sexFromLink) report.sex.push(`${p.id}: "${p.sex}" but is a ${p.sexFromLink === "m" ? "father" : "mother"}`);
    if (!sex) {
      report.sex.push(`${p.id}: sex unknown, shown as a man`);
      sex = "m";
    }
    const entry = { id: p.id, names: o.names ?? [p.name, ...(p.aka ?? [])], sex };
    if (p.role) entry.note = p.role;
    if (p.fatherId) entry.father = p.fatherId;
    if (p.motherId) entry.mother = p.motherId;
    if (p.spouseIds.length) entry.spouses = p.spouseIds;
    entry.refs = compactRefs(p.refs);
    entry.it = `${index[p.art] ?? p.title}${p.n ? `, ${p.n}` : ""}`;
    entry.itId = p.art; // wol.jw.org/es/wol/d/r4/lp-s/<itId>
    entry.auto = true;
    return entry;
  });

const all = [...out, ...auto];
// The unnamed people (unnamed.mjs) are kept as they are; their named
// children, rebuilt above, get them back as mother or father.
{
  const get = new Map(all.map((p) => [p.id, p]));
  for (const [id, , sex, , , , links] of UNNAMED)
    for (const c of links.children ?? []) {
      const child = get.get(c);
      if (child) child[sex === "f" ? "mother" : "father"] = id;
    }
}
// No one may be their own ancestor: drop the link that closes a loop.
const get = new Map(all.map((p) => [p.id, p]));
for (const p of all) {
  for (const kind of ["father", "mother"]) {
    const seen = new Set();
    const stack = [p[kind]].filter(Boolean);
    while (stack.length) {
      const id = stack.pop();
      if (id === p.id) {
        report.cycles.push(`${p.id} ${kind} ${p[kind]}`);
        delete p[kind];
        break;
      }
      if (seen.has(id)) continue;
      seen.add(id);
      const q = get.get(id);
      if (q) stack.push(...[q.father, q.mother].filter(Boolean));
    }
  }
}

const counts = Object.fromEntries(Object.entries(report).map(([k, v]) => [k, Array.isArray(v) ? v.length : v]));
console.log(`${lines.length} lines → ${people.length} people (${core.length} by hand, ${auto.length} imported)`);
console.log(counts);
report.links = links;
writeFileSync(reportPath, JSON.stringify(report, null, 1));
console.log(`Report: ${reportPath}`);
// What the import couldn't settle, for the owner's review (names and verses
// only: no Bible or Perspicacia text).
// Cases already looked into (Perspicacia, the TNM, wol.jw.org) and settled,
// each with its decision and reason: the corrections themselves are in
// overrides.json. They stay out of the list of open cases.
const settledPath = join(root, "scripts/genealogia/settled.json");
const settled = existsSync(settledPath) ? JSON.parse(readFileSync(settledPath, "utf8")) : {};
const open = (x) => !settled[x.replace(/: \d+ candidates$/, "")];
const section = (title, why, list) => {
  const left = (list ?? []).filter(open);
  return left.length ? [`## ${title} (${left.length})`, "", why, "", ...left.map((x) => `- ${x}`), ""] : [];
};
const pending = [
  "# Genealogía · pendientes de la importación",
  "",
  "Generado por `scripts/genealogia/import.mjs`. No editar a mano: las correcciones van en `scripts/genealogia/overrides.json`.",
  `Los casos ya estudiados (${Object.keys(settled).length}) están en \`scripts/genealogia/settled.json\`, con la decisión y su razón.`,
  "",
  ...section("Parentescos sin resolver", "Perspicacia o el texto nombran al pariente, pero hay varias personas con ese nombre y los versículos no dicen cuál es.", report.unresolved),
  ...section("Parentescos que el texto no muestra", "El versículo que da Perspicacia (o los de alrededor) no nombra a las dos personas; se dejaron fuera.", report.unverified),
  ...section("Datos que no coinciden", "Dos fuentes dan un padre o una madre distintos; se dejó el primero.", report.conflicts),
  ...section("Sexo no indicado", "Se muestran como hombres.", report.sex),
  ...section("Referencias cruzadas sin unir", "Un artículo remite a otro («véase») y no se pudo saber a qué persona; quedan como personas aparte o se omiten si no tienen versículos.", report.seeMissing),
  ...section("Ciclos quitados", "Un vínculo hacía a alguien antepasado de sí mismo; se quitó.", report.cycles),
  ...section("No nombrados en la Biblia", "Perspicacia los describe, pero la Biblia no da su nombre; no se incluyen.", report.notInBible),
];
if (flag !== "--dry-run") writeFileSync(join(root, "docs/genealogia-pendientes.md"), pending.join("\n"));
if (flag !== "--dry-run") {
  writeFileSync(peoplePath, "[\n" + all.map((p) => "  " + JSON.stringify(p)).join(",\n") + "\n]\n");
  console.log(`Wrote ${all.length} people to src/data/people.json`);
}
