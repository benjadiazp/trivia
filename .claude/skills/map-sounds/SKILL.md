---
name: map-sounds
description: Record sound effects and ambience loops for the Bible map (and the games) with ElevenLabs through scripts/generate-sfx.mjs. Use when a story or a place needs a new sound.
---

# Sounds for the Bible map

- Sounds are made with `scripts/generate-sfx.mjs` (model
  `eleven_text_to_sound_v3`). The map's set is `--set mapa`; files go to
  `public/sfx/mapa/<name>.mp3`. Existing files are kept unless `--force`.
- The key is in `.env` (read through `node --env-file=.env`). Never open,
  print or commit it.

## Steps

1. Add the sound to the script's map set: a name, a prompt (what it sounds
   like, where, how near; no music unless it is a loop of music), a duration
   (0.5–30 s), and `loop: true` for ambience.
2. Dry run first: `npm run sfx -- --set mapa --only <name> --dry-run`.
3. Credits are scarce and the ElevenLabs quota resets on the 7th: say what
   the run costs before recording. Then
   `npm run sfx -- --set mapa --only <name>`.
4. Listen-check is by the owner; never use speech-to-text to check (it costs
   credits).
5. Wire it: ambience loops in `ambience.ts` (their volume follows what is
   near the camera), story sounds through the story context's `sound()`.
   Add new kinds of files to `src/app/offlineFiles.ts` (study-tools group).
6. Respect the games' sound setting and never change the user's
   localStorage while testing.
