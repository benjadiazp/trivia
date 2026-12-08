// A local reading copy of the TNM Bible and of Perspicacia, for building the
// genealogy. It lives in a cache folder outside the repo and is never
// committed (copyright): the repo keeps only our own data and the references.
//
//   node scripts/genealogia/sources.mjs <cache> fetch   # download what's missing
//   node scripts/genealogia/sources.mjs <cache> text    # pages -> plain text
//
// The other scripts read the plain text through the helpers exported here.
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "fs";
import { join } from "path";

export const BOOKS = [
  "Génesis", "Éxodo", "Levítico", "Números", "Deuteronomio", "Josué", "Jueces", "Rut", "1 Samuel", "2 Samuel",
  "1 Reyes", "2 Reyes", "1 Crónicas", "2 Crónicas", "Esdras", "Nehemías", "Ester", "Job", "Salmo", "Proverbios",
  "Eclesiastés", "El Cantar de los Cantares", "Isaías", "Jeremías", "Lamentaciones", "Ezequiel", "Daniel", "Oseas",
  "Joel", "Amós", "Abdías", "Jonás", "Miqueas", "Nahúm", "Habacuc", "Sofonías", "Ageo", "Zacarías", "Malaquías",
  "Mateo", "Marcos", "Lucas", "Juan", "Hechos", "Romanos", "1 Corintios", "2 Corintios", "Gálatas", "Efesios",
  "Filipenses", "Colosenses", "1 Tesalonicenses", "2 Tesalonicenses", "1 Timoteo", "2 Timoteo", "Tito", "Filemón",
  "Hebreos", "Santiago", "1 Pedro", "2 Pedro", "1 Juan", "2 Juan", "3 Juan", "Judas", "Apocalipsis",
];
export const CHAPTERS = [
  50, 40, 27, 36, 34, 24, 21, 4, 31, 24, 22, 25, 29, 36, 10, 13, 10, 42, 150, 31, 12, 8, 66, 52, 5, 48, 12, 14, 3, 9, 1,
  4, 7, 3, 3, 3, 2, 14, 4, 28, 16, 24, 21, 28, 16, 16, 13, 6, 6, 4, 4, 5, 3, 6, 4, 3, 1, 13, 5, 5, 3, 5, 1, 1, 1, 22,
];

// Perspicacia's abbreviations (and a few full names it also uses) -> book number.
const ABBR = {
  Gé: 1, Gn: 1, Éx: 2, Éxodo: 2, Le: 3, Nú: 4, Nm: 4, Dt: 5, Jos: 6, Josué: 6, Jue: 7, Rut: 8, "1Sa": 9, "2Sa": 10,
  "1Re": 11, "2Re": 12, "1Cr": 13, "2Cr": 14, Esd: 15, Ne: 16, Est: 17, Ester: 17, Job: 18, Sl: 19, Sal: 19, Salmo: 19,
  Pr: 20, Ec: 21, Can: 22, Isa: 23, Is: 23, Jer: 24, Lam: 25, Eze: 26, Da: 27, Os: 28, Oseas: 28, Joe: 29, Joel: 29,
  Am: 30, Amós: 30, Abd: 31, Jon: 32, Miq: 33, Na: 34, Hab: 35, Sof: 36, Ag: 37, Ageo: 37, Zac: 38, Mal: 39, Mt: 40,
  Mateo: 40, Mr: 41, Lu: 42, Lucas: 42, Jn: 43, Juan: 43, Hch: 44, Ro: 45, "1Co": 46, "2Co": 47, Gál: 48, Ef: 49,
  Flp: 50, Col: 51, "1Te": 52, "2Te": 53, "1Ti": 54, "2Ti": 55, Tit: 56, Tito: 56, Flm: 57, Heb: 58, Snt: 59,
  "1Pe": 60, "2Pe": 61, "1Jn": 62, "2Jn": 63, "3Jn": 64, Jud: 65, Judas: 65, Rev: 66,
};
for (const [i, name] of BOOKS.entries()) ABBR[name.replace(/ /g, "")] = i + 1;
ABBR.Cantar = 22;

const UA = { "User-Agent": "Mozilla/5.0 (personal study tool)" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchTo(url, path, minSize = 3000) {
  if (existsSync(path) && statSync(path).size > minSize) return readFileSync(path, "utf8");
  for (let i = 0; i < 4; i++) {
    try {
      const res = await fetch(url, { headers: UA });
      if (!res.ok) throw new Error(String(res.status));
      const text = await res.text();
      writeFileSync(path, text);
      await sleep(300);
      return text;
    } catch {
      await sleep(3000 * (i + 1));
    }
  }
  console.error("FAIL", url);
  return "";
}

async function pool(items, n, fn) {
  let next = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (next < items.length) await fn(items[next++]); }));
}

const unescape = (s) =>
  s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));

async function fetchAll(cache) {
  for (const d of ["tnm/html", "it/idx", "it/art"]) mkdirSync(join(cache, d), { recursive: true });
  const chapters = CHAPTERS.flatMap((n, b) => Array.from({ length: n }, (_, c) => [b + 1, c + 1]));
  await pool(chapters, 3, ([b, c]) =>
    fetchTo(`https://wol.jw.org/es/wol/b/r4/lp-s/nwtsty/${b}/${c}`, join(cache, `tnm/html/${String(b).padStart(2, "0")}-${String(c).padStart(3, "0")}.html`), 5000)
  );
  const index = {};
  for (const L of "abcdefghijklmnopqrstuvwxyz") {
    const html = await fetchTo(`https://wol.jw.org/es/wol/library/r4/lp-s/biblioteca/perspicacia/${L}`, join(cache, `it/idx/${L}.html`));
    for (const m of html.matchAll(/href="\/es\/wol\/d\/r4\/lp-s\/(\d+)"[^>]*>([\s\S]*?)<\/a>/g))
      index[m[1]] = unescape(m[2].replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
  }
  writeFileSync(join(cache, "it/index.json"), JSON.stringify(index, null, 0));
  await pool(Object.keys(index), 3, (id) => fetchTo(`https://wol.jw.org/es/wol/d/r4/lp-s/${id}`, join(cache, `it/art/${id}.html`)));
  console.log(`${chapters.length} chapters, ${Object.keys(index).length} Perspicacia articles`);
}

function toText(cache) {
  mkdirSync(join(cache, "tnm/text"), { recursive: true });
  mkdirSync(join(cache, "it/text"), { recursive: true });
  let missing = 0;
  const verseCount = [];
  for (let b = 1; b <= 66; b++) {
    const lines = [];
    for (let c = 1; c <= CHAPTERS[b - 1]; c++) {
      const path = join(cache, `tnm/html/${String(b).padStart(2, "0")}-${String(c).padStart(3, "0")}.html`);
      if (!existsSync(path)) { missing++; continue; }
      const html = readFileSync(path, "utf8");
      const verses = new Map();
      // A verse can be split in parts (v1-36-20-1, -2…) across paragraphs.
      const re = new RegExp(`<span id="v${b}-${c}-(\\d+)-\\d+" class="v">([\\s\\S]*?)</span>(?=\\s*(?:<span id="v|</p>|<p|<div|</div>))`, "g");
      for (const m of html.matchAll(re)) {
        const t = unescape(
          m[2]
            .replace(/<a [^>]*class="(?:b|fn|vl[^"]*|cl[^"]*)"[^>]*>[\s\S]*?<\/a>/g, "")
            .replace(/<[^>]+>/g, "")
        ).replace(/\s+/g, " ").trim();
        const v = +m[1];
        verses.set(v, ((verses.get(v) ?? "") + " " + t).trim());
      }
      for (const v of [...verses.keys()].sort((x, y) => x - y)) lines.push(`${BOOKS[b - 1]} ${c}:${v}\t${verses.get(v)}`);
    }
    verseCount.push(lines.length);
    writeFileSync(join(cache, `tnm/text/${String(b).padStart(2, "0")}.txt`), lines.join("\n") + "\n");
  }
  const index = JSON.parse(readFileSync(join(cache, "it/index.json"), "utf8"));
  let articles = 0;
  for (const id of Object.keys(index)) {
    const path = join(cache, `it/art/${id}.html`);
    if (!existsSync(path)) { missing++; continue; }
    const html = readFileSync(path, "utf8");
    let t = html.slice(html.indexOf("<article"), html.indexOf("</article>"));
    t = t
      .replace(/<a [^>]*class="b"[^>]*>([\s\S]*?)<\/a>/g, "[$1]")
      .replace(/<a [^>]*class="fn"[^>]*>[\s\S]*?<\/a>/g, "")
      .replace(/<(p|h\d|li|div)[^>]*>/g, "\n")
      .replace(/<[^>]+>/g, "");
    t = unescape(t).replace(/\]\[/g, " ").replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
    writeFileSync(join(cache, `it/text/${id}.txt`), t + "\n");
    articles++;
  }
  console.log(`${verseCount.reduce((a, b) => a + b, 0)} verses, ${articles} articles, ${missing} pages missing`);
  if (missing) process.exitCode = 1;
}

// --- Helpers for the other scripts -------------------------------------------

/** Every verse, keyed "Génesis 36:20". */
export function loadBible(cache) {
  const verses = new Map();
  for (const f of readdirSync(join(cache, "tnm/text"))) {
    for (const line of readFileSync(join(cache, "tnm/text", f), "utf8").split("\n")) {
      const tab = line.indexOf("\t");
      if (tab > 0) verses.set(line.slice(0, tab), line.slice(tab + 1));
    }
  }
  return verses;
}

/**
 * Perspicacia-style references ("1Cr 2:3, 25, 34-37; 11:26") -> single verses
 * with full book names ("1 Crónicas 2:3", …), ranges expanded.
 */
export function parseRefs(text) {
  const out = [];
  let book = null;
  let chapter = null;
  for (const part of text.split(/[;,]/).map((s) => s.trim()).filter(Boolean)) {
    let m = part.match(/^((?:[1-3]\s?)?[A-ZÁÉÍÓÚ][a-záéíóúñ]*(?:\s(?:de\s)?(?:los\s)?[A-Z][a-z]+)*)\s+(\d+)(?::(\d+)(?:-(\d+))?)?/);
    if (m) {
      const key = m[1].replace(/\s+/g, "");
      book = ABBR[key] ?? null;
      if (!book) continue;
      if (CHAPTERS[book - 1] === 1 && !m[3]) { chapter = 1; m = [null, null, "1", m[2], m[4]]; } // Judas 14
      else chapter = +m[2];
      if (!m[3]) { out.push(`${BOOKS[book - 1]} ${chapter}`); continue; }
      const from = +m[3];
      const to = m[4] ? +m[4] : from;
      for (let v = from; v <= Math.min(to, from + 60); v++) out.push(`${BOOKS[book - 1]} ${chapter}:${v}`);
      continue;
    }
    if (!book) continue;
    m = part.match(/^(\d+):(\d+)(?:-(\d+))?/);
    if (m) {
      chapter = +m[1];
      for (let v = +m[2]; v <= (m[3] ? +m[3] : +m[2]); v++) out.push(`${BOOKS[book - 1]} ${chapter}:${v}`);
      continue;
    }
    m = part.match(/^(\d+)(?:-(\d+))?$/);
    if (m && chapter) for (let v = +m[1]; v <= (m[2] ? +m[2] : +m[1]); v++) out.push(`${BOOKS[book - 1]} ${chapter}:${v}`);
  }
  return out;
}

/** Lower case, no accents, no h: "Jehoás" and "Joas" compare equal. */
export const fold = (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/h/g, "").replace(/qu(?=[ei])/g, "c").replace(/[qk]/g, "c").replace(/[^a-zñ]/g, "");
// (q, k and the "qu" of "Liquí" count as c: the 2019 TNM writes "Adonicam",
// "Bézec" and "Liquí" where Perspicacia has "Adoniqam", "Bézeq" and "Liqhí".)

if (import.meta.url === `file://${process.argv[1]}`) {
  const [cache, what] = process.argv.slice(2);
  if (!cache || !["fetch", "text"].includes(what)) {
    console.error("Usage: node scripts/genealogia/sources.mjs <cache folder outside the repo> fetch|text");
    process.exit(1);
  }
  if (what === "fetch") await fetchAll(cache);
  else toText(cache);
}
