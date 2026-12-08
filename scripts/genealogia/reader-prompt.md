You are extracting Bible people from Perspicacia (a Bible encyclopedia in Spanish) into structured JSON lines, for a genealogy tool.

Read first, fully: plans/genealogia-import.md — the section "Extraction format" is your exact spec (including the `children` field and the rule to leave out hedged links). Follow it strictly.

Input: <cache>/chunks/NN.txt — about 220 articles. Each starts with "=== <art id> | <Title>" followed by the article text; Bible references are in [brackets]. Long articles are cut ("[…cut…]") but the first lines of later numbered entries follow the cut: those are separate people too.

Output: <cache>/extract/NN.jsonl — one JSON object per line, nothing else, covering EVERY article: either a `kind` line, or one line per human being the article is about (plus a kind line if it also describes a place etc.). Read the input in parts with the Read tool (offset/limit) so you see every article. Work in batches of ~25 articles: write each batch's lines in a compact scratch form if you like, but append the final JSON lines to the output progressively so nothing is lost. Keep any helper files inside <cache>/work-NN/. At the end validate: every line parses as JSON, and every article id in the input appears at least once in the output (write a small python check and fix gaps).

Rules:
- Facts only from the article; never invent. `role` is your own short words (max 8), never copied phrases.
- father/mother/spouses/children only for direct links the article states plainly. A link's `refs`: the verses given right next to that statement, as printed (e.g. "1Cr 11:41"); if none right there, the entry's verses.
- A parent named with an epithet ("Seír el horeo") → just the name ("Seír").
- Numbered entries are separate people; keep Perspicacia's number in `n`. Unnumbered single-person article → n null.
- Only the people an entry is about get lines; relatives merely mentioned don't (they have their own articles).
- God, angels, demons, false gods → kind "spirit". Nations/tribes/families as groups → "people". Places → "place".
- Do not touch anything in the repo /Users/benja/git/me/trivia.

When done, reply briefly: total lines, person lines, kind lines, and up to 8 unsure cases (art id + issue).
