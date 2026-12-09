---
name: bible-research
description: Find and settle Bible facts for the games and the study tools (dates, places, people, how things looked) from the JW library - TNM, Perspicacia, the magazines, wol.jw.org. Use before adding or changing content, a place, a date, a character's look or a building.
---

# Bible research

Scope: the whole JW library: the TNM Bible (its appendices and maps),
Perspicacia para comprender las Escrituras, the Watchtower and Awake!,
wol.jw.org and jw.org. Use the TNM's spelling ("Abrahán", "Míriam",
"Jericó").

1. Look in the cache first: `~/trivia-research-cache/` (and the research
   notes in `plans/research/`). Add what you fetch there.
2. When sources disagree or say nothing: Perspicacia, then the TNM appendix,
   then the Watchtower. Ask the owner only if they still disagree.
3. Dates follow the JW chronology (607 a.E.C. for Jerusalén's fall, 1513 for
   the Exodus, 1473 for Jericó...). Write what a date rests on in the data
   (`whenSource`, `source`, `refs`).
4. Never copy text or pictures from the publications: summarize in your own
   words, quote at most a short phrase with its source.
5. For how things looked (clothes, houses, buildings), describe what the
   recent illustrations show, in words, for the map-models skill.
6. Content files have their own checks: `npm run check:mapa`,
   `check:genealogia`, `check:questions`, `check:rosco`, `check:quien`.
