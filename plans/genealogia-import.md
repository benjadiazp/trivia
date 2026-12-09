# Importing every Bible character into the genealogy

The owner asked for every Bible character (about 3,000 named people), taken
from the Bible itself, with Perspicacia telling apart people who share a
name (2026-12-08). This file is how it is done, so it can be repeated or
continued after a break.

## Sources: a local reading copy, never committed

`scripts/genealogia/sources.mjs <cache> fetch` downloads every TNM chapter
(1,189 pages, the study edition on wol.jw.org) and every Perspicacia article
(4,663 pages, from its A–Z index) into a cache folder **outside the repo**.
`... text` turns them into plain text: one line per verse, and one file per
article with the Bible references in [brackets]. The cache is for reading
only: no Bible or Perspicacia text goes into the repo, the app or the data.

## Why Perspicacia's articles are the backbone

Each name article lists every person with that name, numbered ("ZABAD:
1. Efraimita… 2. Descendiente de Judá… 3. Uno de los hombres poderosos de
David…"), with the verses for each. So every person gets a stable identity:
**article + number**. That separates people who share a name and joins the
same person when they appear in several books (Génesis 46, Números 26,
1 Crónicas) or with another spelling.

## Steps

1. `chunks.mjs <cache>` splits the articles into reading lists.
2. **Extraction** (one reader per list, with `reader-prompt.md`): each
   article becomes JSON lines in `<cache>/extract/NN.jsonl`, in the format
   below. Readers copy facts, never sentences. The lines are then kept in
   `scripts/genealogia/extract/` (names, verses and short roles: no source
   text), so the import can be rerun without reading again.
   `gaps.mjs <cache>` lists entries the readers missed or left without
   verses; a repair reader writes `extract/zz-repair.jsonl`, whose lines
   replace the earlier ones.
3. `import.mjs <cache>` merges the lines into `src/data/people.json`:
   - ids: the name (`zabad`), or name and Perspicacia's number when the name
     is shared (`zabad-3`). The ids that already exist never change (the map
     and `?persona=` use them).
   - spelling: the TNM's. Each name is looked up in its own verses, and the
     form printed there wins over Perspicacia's ("Ahlái", not "Ahlai").
   - parents and spouses: matched by name; when several people share it, the
     one whose verses include the verse that states the link.
   - the Bible text adds links Perspicacia doesn't spell out: "Abidán hijo de
     Guideoní" (Números 1:11) in a person's own verses, and lists like "Los
     hijos de Sobal fueron Alván, Manáhat…" (Génesis 36:23).
   - every link must be **in the Bible text**: the verse that states it (or
     one next to it) must contain both names. Links that can't be shown that
     way are left out and listed for review.
4. `npm run check:genealogia` and `npm run review:genealogia` (the list for
   the owner).
5. `coverage.mjs <cache>` lists the capitalized words of the TNM that are
   neither a person nor another kind of Perspicacia article. It shows that
   no name is missing altogether; it can't show a missing namesake.

## Result (2026-12-08)

- 5,852 pages read (1,189 TNM chapters, 4,663 Perspicacia articles), cached
  outside the repo; 22 readers plus a repair pass; 3,074 people.
- Each link records how it was made (the import report). The links chosen
  by chapter or book (about 100) were read one by one; 21 were the wrong
  person with that name and are fixed in `overrides.json`, along with
  duplicates from cross-references (Israel/Jacob, Zafenat-panéah/José,
  Joacaz/Jehoacaz, the Herods named Filipo…).
- Identities joined from Perspicacia (Bartolomé = Natanael, Tadeo = Judas
  son of Santiago, Silvano = Silas) are shown with a combined name ("Judas
  Tadeo"); the owner approved this and María's father Helí on 2026-12-08.
- Without the reading copy the import can't run; hand changes to imported
  people then go both in `overrides.json` and, the same, in `people.json`,
  so the next import keeps them.
- Notes were compared with the articles: the only shared runs are short
  factual phrases ("uno de los diez hijos de Hamán").

## Extraction format (one JSON object per line)

An article about something that is not a human being (a place, a nation, an
object, an idea, a book of the Bible, God, an angel, a false god):

```json
{"art":"1200004656","title":"Zalmón","kind":"place"}
```

`kind`: `place`, `people` (a nation, tribe or family as a group), `thing`,
`book`, `spirit` (God, angels, demons, false gods), `other`. When an article
covers both a person and a place, write only the person lines plus one line
with the other kind.

Every human being in an article, one line each:

```json
{"art":"1200004643","title":"Zabad","n":3,"name":"Zabad","aka":[],"sex":"m",
 "father":{"name":"Ahlai","refs":"1Cr 11:41"},"mother":null,"spouses":[],"children":[],
 "role":"uno de los valientes de David","refs":"1Cr 11:26, 41","see":null}
```

- `n`: the number Perspicacia gives the person, or `null` when the article is
  about one person. "5, 6, 7. Tres israelitas…" gives three lines (5, 6 and 7),
  each with its own father and verses when the article says which is which.
- `name`: as in the article's title (capitals only at the start).
- `aka`: other names the article says the same person had ("también se le
  llama Jozacar").
- `see`: when an entry only sends to another article for the same person
  ("véase JOZACAR"), that article's title. The importer joins them.
- `sex`: `m` or `f`, from the words used (hijo/hija, esposa, el/la, a
  feminine title). `?` only when nothing says it.
- `father`, `mother`: only when the article says this person was their son or
  daughter ("hijo de Ahlai", "su padre Zatú", "hija de Simeat"). Not for
  "descendiente de", "de la familia de", "de la línea de" or "nieto de".
  `refs` = the verses given for that link, as printed. `null` when not said.
- `spouses`: the same, for husbands and wives (concubines too).
- `children`: the same, for sons and daughters the article names ("padre de
  Adoniram", "sus hijos fueron…"), as `[{"name":…,"refs":…}]`. The importer
  links them from both sides, so a link is kept when either person's article
  states it.
- `role`: at most 8 words, **in our own words**, saying what tells this
  person apart: office, tribe, time, a relative ("rey de Edom", "levita,
  portero del templo", "valiente de David", "hermano de Lotán", "nieto de
  Judá"). Never a phrase copied from the article.
- `refs`: the person's verses exactly as printed, abbreviations included
  ("1Cr 11:26, 41"). For a person with a long article, the verses of the
  first paragraphs are enough.
- Links the article only supposes ("probablemente hija de", "al parecer
  hijo de", "debió ser hijo de") are left out: the genealogy shows only what
  is stated.
- Nothing that the article does not say. When unsure, leave it out.

## Pending cases studied (2026-12-08)

Owner: "resolve the pending people from genealogía using the Perspicacia book
and other sources from watchtower online; try to disambiguate names".
- 303 open cases (relatives with shared names, links the cited verse didn't
  show, parents that disagreed, unknown sex, "véase" pointers, cycles) were
  read against Perspicacia, the TNM and, where needed, wol.jw.org, and
  reviewed before merging. 295 are settled: the corrections are in
  overrides.json, and every decision with its reason is in
  `scripts/genealogia/settled.json`, which keeps them out of
  docs/genealogia-pendientes.md.
- Same person under two or three entries, each checked in Perspicacia (one
  names the other as the same person), merged with the other names kept:
  Juan/Jonás (Pedro's father), Sacar/Sarar, Maacá/Micaya, Deuel/Reuel,
  Jehoadá/Jará, Miqueas/Micá (twice), Zabdí/Zicrí, Sémer/Somer,
  Héled/Héleb, Josué/Jesúa (high priest), Mefibóset/Merib-baal,
  Elihú/Eliab/Eliel, Jetró/Reuel, Jéter/Itrá, Quisí/Cusayá,
  Jezanías/Jaazanías/Azarías, Tóah/Tohu, Itái/Ittái, Eliam/Amiel,
  Micaya/Miqueas, Acbor/Abdón. Amram 3 (the Valera's name for Hemdán)
  dropped. Not merged: Maoc/Maacá 8 and Zacur 4/Zabdí ("possibly" only).
- Overruled on review: "hijo de Asaf" for Zabdí and "hijo de Jedutún" for
  Galal mean descendants centuries later; Maaseya 8's father only hinted.
- Left open (15 lines): which Matanías, Jesúa or Salum is meant where
  Perspicacia only says "may be", three people whose sex neither source
  gives, and six people the Bible doesn't name.
- Merging renumbers ids when a name is left with one person (jonas-1 →
  jonas): overrides and map events were checked to still point at the same
  people.
