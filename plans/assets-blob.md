# Generated assets in Vercel Blob

Status: on hold (owner, 2026-12-10: "let's wait, git is okay for now").
Revisit when the repository nears GitHub's ~1 GB warning or regenerations
become frequent; Cloudflare R2 is the preferred provider then.

## Why

Measured on 2026-12-10: `public/` holds 266 MB (audio 121, models 96, terrain
34, prizes 8), and the git object store is about 520 MB. Generated files carry
a content hash in their names, so every regeneration adds new files and git
keeps the old ones forever: 1,458 different model files so far, and one
re-bake of the 131 models added about 100 MB. Serving is fine (Vercel's CDN,
same origin); the repository's growth is the problem.

Not done, on purpose:
- No history rewrite to shrink the past: it is destructive and breaks every
  branch and worktree.
- No Git LFS: GitHub's free LFS bandwidth is small and every Vercel deploy
  would download all of it.
- Prize photos stay in git: small, rarely changed.

## What moves

| Files | Size | Written by | List that names them |
|---|---|---|---|
| `public/models/*.glb`, maps | 96 MB | `scripts/import-models.mjs` | `src/data/models.json` |
| `public/terrain/**` | 34 MB | `scripts/build-terrain.mjs` | `public/terrain/terrain.json` |
| `public/audio/{trivia,rosco,quien,mapa}/` | ~110 MB | `scripts/generate-voice.mjs` | `src/data/voice-clips.json` |
| `public/audio/musica/`, sfx | ~11 MB | `scripts/generate-music*.mjs`, `generate-sfx.mjs` | `src/data/music.json`, `sfx.ts` |

## How

1. One public Blob store for the project (owner creates it or approves its
   creation; the token goes in `.env` as `BLOB_READ_WRITE_TOKEN`, read by the
   scripts with `node --env-file=.env`, never in code).
2. `scripts/blob-sync.mjs`: uploads any file under the moved folders that the
   store lacks, under the same path (`models/…`, `terrain/…`, `audio/…`),
   with `cacheControlMaxAge` of a year (names are content hashes, so files
   never change), no random suffix; `--dry-run` lists what it would upload.
3. One base address, `ASSET_BASE` (the store's public URL in production;
   empty in local dev so `public/` is used), applied where files are loaded:
   the model loader, the terrain loader, `useSpeech.ts`, `score.ts`, `sfx.ts`.
   The lists keep plain paths; only the loaders prefix them.
4. The generators keep writing into `public/` and then run the sync, so local
   work needs no network; `public/models`, `public/terrain` and the audio
   folders become git-ignored, and `scripts/blob-pull.mjs` fills them on a
   new machine.
5. Offline: `public/sw.js` and `src/app/offlineFiles.ts` save and serve the
   Blob addresses (cross-origin: CORS on the store, cache keyed by the full
   URL, range requests for audio as today). Test on a production build on
   another port.
6. Move in one change, after a full sync and a check that every listed file
   answers 200 from the store; then remove the moved files from the working
   tree (git keeps their history).

## Prices on the account's plan (Hobby, `vercel pricing blob`, 2026-12-10)

Included per month: 1 GB stored, 10,000 simple operations (reads), 2,000
advanced operations (writes, listing), 10 GB transfer. Our files: 3,170
(models 464, terrain 871, audio 1,830). The first upload alone exceeds the
month's 2,000 writes; a model re-bake is ~460 writes and a terrain rebuild
~870; 10 GB is less transfer than the plain CDN gives today. Blob on Hobby
does not fit. If this is taken up again: Cloudflare R2 (no transfer fees;
check its free tier before creating anything), with the same plan above.

## Open

- Prices: storage per GB-month, transfer per GB and operations for the
  account's plan (`vercel pricing blob`, or the dashboard's Usage page).
  Expected use: about 270 MB stored, growing with regenerations (old
  versions can be deleted from the store, unlike git); transfer of a few
  hundred MB per full visit or offline save, for a handful of people.
- Whether old versions are kept in the store for a while (rollback of a
  deploy needs the files it names) or pruned after a month.
