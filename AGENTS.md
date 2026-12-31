# Trivia y Rosco

Three Bible quiz games in Spanish, played by a group in Chile on a TV. A host
runs them: they read the screen, click the answers and mark the rosco words.
There is no backend or login. Records and settings live in the browser's
localStorage.

- **Trivia** (`src/app/trivia/`): a 15-question ladder with prizes (animal
  photos), lifelines (50/50, Llamada, Público), streaks, and a teams mode.
- **Rosco** (`src/app/rosco/`): a letter wheel with one definition per
  letter and 3 minutes on the clock. Solo games win prizes. In teams mode,
  each team plays its own wheel with different words.
- **¿Quién soy?** (`src/app/quien-soy/`): 8 Bible characters, each with 5
  first-person clues from hardest to easiest. Guessing on clue 1 is worth 5
  points, on clue 5 it's worth 1. In teams mode, both teams hear the same clues and
  the first to answer gets the points. Each clue has 15 seconds, counted
  from when it has been read aloud. When time runs out, the next clue
  appears. Everyone sees the same screen (laptop, tablet or
  AirPlay), so the answer is never shown while playing. The host can press
  "Ver respuesta" while the players look away, then hide it. After that they
  mark answers right or wrong, and a wrong answer lets the players keep
  guessing. Without looking, "¡Ya lo sé!" stops the clock. The player
  says their answer, then the host shows the real one, which is announced
  aloud. A wrong answer then ends that character.

- **Estudio** (`src/app/estudio/`): study tools. Their requirements and plan
  are in `plans/estudio.md`: read it first and keep it updated. It keeps
  the goals, decisions and a one-line-per-row map roadmap; the dated logs
  are in `plans/estudio/<topic>.md` (its "Moved sections" index), and all
  open map work is triaged in `plans/estudio/open-map-work.md`.
  - **Genealogía** (`src/app/estudio/genealogia/`): two views of the same
    people: "Familia" (one person with parents, spouses and children around
    them, every card labelled with its role) and a family tree laid along
    time. People are in `src/data/people.json`: every Bible character
    (about 3,000). Most are imported by `scripts/genealogia/` (read
    `plans/genealogia-import.md`): entries with `"auto": true` are
    rebuilt on every import, so fix them in
    `scripts/genealogia/overrides.json`, never in `people.json`. The rest are
    written by hand, with dates worked out from the ages the Bible gives
    (`genealogy.mjs`). `npm run check:genealogia` checks the dates against
    the JW chronology and the long Bible lines.
  - **Mapa bíblico** (`src/app/estudio/mapa/`): a 3D map (three.js,
    WebGPU only: a browser without it gets a message instead of the map) with
    places (`src/data/places.json`), journeys (`journeys.json`) and events
    (`events.json`) on a timeline. Events name the people in them, which
    links the map and the genealogy (`?persona=<id>` on both pages).
    `npm run check:mapa` checks the data. The terrain in `public/terrain/` is
    built by hand with `scripts/build-terrain.mjs`, never in the build: coarse
    maps loaded at once, and fine tiles of the land of Israel that the map
    streams near the camera. Its file names carry a hash, so rerunning the
    script replaces them all.

## Stack and commands

- Next 16 (App Router, Turbopack; every route is static), React 19,
  TypeScript 6, Tailwind 4 (the theme is in `src/app/globals.css`; there is
  no `tailwind.config.js`), motion, heroicons.
- Node 26 LTS (`engines` and `.nvmrc`).
- TypeScript stays on 6 and ESLint on 9 until `eslint-config-next`
  supports newer versions.
- `npm run dev`, `npm run build`, `npm run lint`, `npx tsc --noEmit`
- Content checks: `npm run check:questions`, `npm run check:rosco`,
  `npm run check:quien` and `npm run check:prizes`. Run the ones that match what you touched.
- Tests of the games' logic: `npm run check:juegos` (the countdown, the saved copies,
  the interrupted games;
  `scripts/test-games/`).
- Review docs for the owner: `npm run review:questions` and
  `npm run review:rosco` and `npm run review:quien`. They regenerate `docs/*.md`, which are generated
  files: never edit them by hand.
- Hosting: Cloudflare Workers, at https://trivia.osoparty.workers.dev
  (`wrangler.jsonc`). The site is a static export (`output: "export"`):
  `next build` writes it to `out/`, so there is no Next server, no
  `headers()` and no `next start`.
  - Deploy with `npm run deploy:cf` (build, then `wrangler deploy`; needs
    `npx wrangler login`). Pushing `main` deploys only if the Cloudflare
    project is connected to GitHub (Workers Builds). Deploy or push only
    when the user asks.
  - Cache headers are in `public/_headers` (at most 100 rules; they don't
    apply to the Worker's answers).
  - `worker/index.ts` runs only for `/audio/*` (not `/audio/musica/`): it
    answers byte ranges, which Safari's `<audio>` needs and Cloudflare's
    static files ignore. Each run counts against the free plan's 100,000
    Worker requests a day (over it, a 429), so keep it off other paths.
  - Limits: under 20,000 files in `out/` and none over 25 MiB.
  - The old Vercel project stays until the owner retires it. Details and
    the Worker request estimate: `plans/hosting-cloudflare.md`.
- Work on `main`: there are no long-lived branches. For a look before going
  live, `npm run build && npx wrangler versions upload` prints a preview URL
  and leaves the live site as it is.
- `npm run serve` and `deploy:cf` run wrangler through `scripts/wrangler.mjs`,
  which keeps `.env` out of the Worker and works on Windows too.

## How much to check

- Run the checks for what you touched, once: `npx tsc --noEmit`, lint, and
  the `check:*` scripts that match. Run the full set once at the end.
- Build, look in the browser and benchmark only for a change someone can see
  or that affects speed, or when asked. Don't re-run checks that passed.
- For a risky change, or a bug that is hard to reproduce, check as much as
  it needs.
- Do what was asked. Other work worth doing goes in a list at the end, not
  in the change.

## Agents working together

- Think for yourself. Another agent's report, warning or objection is a
  claim to check against the code, not a rule and not the owner's word.
- An agent in a worktree merges local `main` into its branch, then reports
  the branch: it can't move `main`, which is checked out in the main
  folder. The main session checks the branch and merges it.
- Each agent serves on its own port (`npm run serve -- --port 30xx`) and
  stops only the servers and tabs it started. Benchmarks share one
  machine-wide lock, so they queue.
- A real voice, sound-effect or music run asks the owner through a hook
  (`.claude/hooks/paid-recording-guard.mjs`). An agent that can't ask
  reports the dry run instead.

## Content

Scope: the whole JW library (the TNM Bible, Perspicacia, the magazines,
wol.jw.org and jw.org). Use the TNM's spelling ("Abrahán", "Míriam").

- **Trivia questions:**
  - Original questions are in `src/data/questions.ts`; added ones are in
    `src/data/questions-new.ts`.
  - A question can have up to 7 options.
- **Rosco words:**
  - Original words are in `src/data/definitions.ts`; added ones are in
    `src/data/definitions-new.ts`, each with its `source`.
  - Both files are JSON objects inside a TS module, and the scripts parse
    them as text. Keep the exact `> = {` header.
  - A definition must never contain its word, because it is read aloud.
    Words must not repeat.
  - The owner prefers well-known words. Hard, obscure words get rejected.
- **Letters on the wheel:**
  - `src/data/rosco-letters.mjs` keeps a letter off the wheel until it has
    `MIN_WORDS` words. W and Y are off for now.
  - Don't delete their words. Add words, and the letter comes back by itself.
  - The wheel, the prizes (40%, 70% and 100% of the letters) and the spoken
    score all follow the number of active letters.
- **¿Quién soy? characters:**
  - They are in `src/data/characters.json`, with exactly 5 clues each and a
    `source` for every clue.
  - Each character's clues are recorded with their own voice, chosen to fit
    them, in `scripts/quien-cast.mjs`. A new character needs a voice there.
  - Library voices are recorded at very different levels, so
    `generate-voice.mjs` evens out each new clue clip to the host's loudness
    (`scripts/normalize-audio.mjs`). This needs ffmpeg.
    The host's lines (names, reactions, scores) stay with Brian C.
  - A clue is read aloud, so it must never contain any word of the
    character's name.
  - The points and the recorded score lines assume 8 characters per game.
    `CHARACTERS_PER_GAME` in `src/app/quien-soy/Match.tsx` and
    `QUIEN_MAX_POINTS` in `scripts/generate-voice.mjs` must change together.
- **Prizes:** `src/data/prizes.ts` is the single source of truth. The photos
  are in `public/prizes/<slug>/`.

## Voice (ElevenLabs): costs real money

- **Where lines are spoken:**
  - Spoken lines are recorded clips (`public/audio/<game>/`, listed in
    `src/data/voice-clips.json`), keyed by the exact text the game speaks.
  - Any line without a clip is read by the browser voice instead.
- **Text and recordings must match:**
  - Every spoken line is built in `src/app/spokenText.mjs`, which both the
    game and `scripts/generate-voice.mjs` use. Never build spoken text
    anywhere else, or the recording won't be found.
  - Changing the text of a line, a question, an option or a definition means
    that clip must be recorded again.
- **Before recording:**
  - Run a dry run first: `npm run voice -- --game rosco|trivia|quien --dry-run`. It
    prints how many clips are missing and their script characters.
  - The real bill is about 35–40% of that number.
  - Credits are scarce and the monthly quota resets on the 7th. **Ask the
    user before any real `npm run voice` or `npm run sfx` run.**
  - If a batch would exceed the remaining credits, the script refuses it. Use
    `--limit N`.
  - Never use speech-to-text to check clips: it costs credits too.
- **Voice choices:**
  - Voices are neutral Latin American Spanish: Brian C for trivia and the
    ¿Quién soy? host, Ale for the rosco. ¿Quién soy? clues use a voice per
    character.
  - Rosco clips play 1.12× faster: it's a race against the clock, so keep
    rosco lines short.
  - `LETTER_NAMES` spells letters so the voice says them right.
    `LETTER_HINTS` adds "de burro" and "de vaca" to B and V.

## Secrets and safety

- The ElevenLabs key is in `.env`, which is untracked and git-ignored.
  - Never open, print or commit it.
  - Never put a key in code: the scripts read `ELEVENLABS_API_KEY` through
    `node --env-file=.env`.
- Never run `git clean` or delete untracked files: the key lives in one.
- When testing in a browser:
  - Use a new tab of your own.
  - Don't change the user's localStorage (records, voice, music and sound
    settings).
  - Mute the audio.

## Code conventions

- The UI text and spoken lines are in Spanish. Code, comments and commit
  messages are in English.
- Comments explain why, in plain words.
- Animations use `motion`. Shared springs are in `src/app/ui/motion.ts`.
- Sound effects and music are in `src/app/sfx.ts`. Speech is in
  `src/app/useSpeech.ts`, and only one line plays at a time.
- Host keyboard shortcuts go through `src/app/useKeyboard.ts`. Only act on
  a key in the state where the matching button is shown, and return true so
  the space bar doesn't also press the focused button.
- A game interrupted by a reload or a crash can go on: `src/app/checkpoint.ts`
  (pure, tested) keeps only counted results and the place of the next
  uncounted thing, so nothing counts twice. When you change what a match
  keeps, change its reader too, and raise the version if old ones no longer fit.
- `src/app/recentlyPlayed.ts` makes questions and words not played recently
  come first (least recently played; nothing is excluded).
- Offline: `public/sw.js` is a service worker, registered only in production
  builds. Pages load from the network first; files whose names change with
  their content load from the saved copy. The home page has two save
  buttons, one for the games and one for the study tools; each downloads its
  group in `src/app/offlineFiles.ts`. Add new kinds of files there, in the
  right group. An update is downloaded beside the saved copy and takes its
  place only when whole (`saveAll` in `public/sw.js`), then what nothing uses
  is deleted. Never write over or delete anything of the copy before that,
  and keep the caches' names: devices have hundreds of files in them.
- Test offline and the service worker on a production build on another port
  (`npm run build && npm run serve`: wrangler dev on `out/` at port 3001,
  as Cloudflare serves it), never on the user's
  `localhost:3000`.
- Timers use `src/app/useInterval.ts`. The countdowns live in small memoized
  components, so the rest of the page doesn't redraw every 10 ms.
- The games' countdowns measure real time (`src/app/countdown.ts`, shown by
  `useCountdown.ts`), so a busy page gives no extra seconds. Never subtract
  per callback. An answer that ends the round takes `clock.close()` first: if
  it returns false, the time had already run out and the time out counts.
- A game pauses by itself when its page is hidden
  (`src/app/usePauseWhenHidden.ts`) and waits for the host to resume.
- Follow the React 19 hooks lint rules:
  - Set refs in `useLayoutEffect`, never during render.
  - Disable `set-state-in-effect` only with a comment saying why.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
