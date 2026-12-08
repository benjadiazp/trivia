# Study tools ("Estudio"): requirements and plan

The owner's requirements for study tools, next to the games. Keep this file
up to date as decisions are made. Newest decisions go at the end of their
section.

## Goals (from the owner, 2026-12-08)

- A fun way to explore Bible events, as study tools beside the games.
- **3D map of the Bible lands:**
  - Mark every relevant place, with the events that happened there.
  - A **timeline UI**: pick any point in time and see what happened and where.
  - Show journeys, e.g. the places Jesus visited and the apostles' trips.
  - Allowed tools: Three.js, Meshy (the owner's account, logged in in
    Chrome), Blender MCP, ElevenLabs for audio, or anything else useful.
  - "Process everything that happened in the Bible" into places, points and
    events on the map.
- **Genealogy tool:**
  - Show how every person is related to the others.
  - Show the times they lived in.

## Decisions

- Both tools share one base of people, places and events, with Bible
  references. The genealogy is built first, then the map reuses its people.
- Content rules are the same as for the games (see AGENTS.md):
  - JW library only.
  - TNM spelling.
  - Dates follow the JW chronology (Adán created 4026 a.E.C., the Flood 2370
    a.E.C., Abrahán born 2018 a.E.C., …).
  - Every person, date and place is checked on wol.jw.org and has a source.
  - The owner reviews content in batches.
- Don't copy maps or charts from JW publications (copyright). Build our own.
  The TNM maps and appendices (and the other publications) are the
  reference: check our places, dates and lines against them, and compare
  our map with theirs by looking at both. Never use their files or images.
- Chronology reference: "Cuadro de fechas históricas sobresalientes" in
  "Toda Escritura", Estudio 3
  (https://wol.jw.org/es/wol/d/r4/lp-s/1101990130), and Perspicacia,
  "Cronología" (https://wol.jw.org/es/wol/d/r4/lp-s/1200000970).
- Uncertain data is shown as uncertain (approximate dates, probable
  locations), never with false precision.
- The UI is in Spanish, like the games. It must work on a laptop, a tablet
  and a TV via AirPlay.

## Genealogy: plan

1. **First version (started 2026-12-08):**
   - Adán to Jacob and his 12 sons (plus Dina), with spouses and mothers.
   - A family tree laid along time: each person is a bar from birth to death,
     and lines join parents to children. Zoom and pan.
   - Tapping a person shows who they were, their dates and the references.
   - "¿Qué relación hay entre…?": pick two people, and the path between them
     is highlighted and put into words ("Rut es bisabuela de David").
   - Search by name.
2. Next lines, in batches, each reviewed by the owner:
   - Judá to David.
   - The kings of Judá and Israel, with their reigns.
   - The line to Jesús (Mateo 1, Lucas 3).
   - Jesús's family and the apostles.
3. Links to the map: tap a person to see where they lived.

## Map: plan

1. A prototype first: the terrain from real elevation data, plus 2 journeys,
   so the owner can see how it looks and feels.
2. A first version:
   - About 30 well-known places.
   - 4 journeys: Abrahán, the Exodus, Jesús, Pablo.
   - The timeline.
3. More events in sourced batches; narration with ElevenLabs.
4. Landmarks with Meshy/Blender (optional); a "¿Dónde ocurrió esto?" quiz
   tied to the games.

Open points:
- Check the license of any open place-coordinates dataset before using it.
- Test early how the 3D map performs on a tablet.

## Way of working (owner, 2026-12-08)

- After the first version of the genealogy, start the 3D map right away, and
  then connect the two (person ↔ places). Do all of it on your own, without
  stopping to ask. The owner reviews afterwards and we iterate.
