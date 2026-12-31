# Trivia y Rosco improvement proposal

**Claude Code handoff · 2026-12-29 · Proposed work**

See the [handoff index](claude-handoff.md) for the baseline, visual evidence
and review package.

The owner wants a reliable, polished experience for a Spanish-speaking
group in Chile. The host controls three games on a shared display. Estudio
adds a genealogy and a 3D map. Keep the current static, local-first
experience. The owner's latest concern is how much rendering work the
map spends for the realism it delivers. See the separate
[visual quality review and experiments](estudio/visual-quality-proposal.md).

This is a backlog for discussion. None of the items below authorize a
deployment, a purchase, a recording session or a new online service.

## Starting point

1. Read `AGENTS.md`, check `git status --short --branch` and inspect both
   the diff and new files. The verified live release at handoff is
   `7452f25c`. Substantial later map work is local on main, including
   untracked **source files and tests**. Preserve it. Leave the unrelated
   `bun.lock` alone. Never open `.env`, delete untracked files or run
   `git clean`.
2. For Estudio read [the plan](estudio.md), [open map work](estudio/open-map-work.md)
   and the [latest measurements](estudio/performance.md#map-refactor-december-29).
   Existing improvements include the separated page hooks, renderer
   lifetime, indexed atlas, town and model modules, dynamic resolution,
   map lint boundaries, 47 map tests and a browser regression script.
   Reuse these before introducing infrastructure.
3. Use Node 26 and npm. Follow the installed Next guides. Keep UI and
   spoken text in Spanish and code in English. Preserve the host shortcuts
   and the distinction between what the host and the room can see.
   Test in disposable muted profiles with no writes to the owner's
   settings or records. No paid APIs, push or deployment without explicit
   permission. Preserve existing clips and their exact spoken text.

## Recommended sequence

Start with timing and offline integrity. Add tests as each change lands,
then extract the game logic that has proved common. Keep cloud CI,
new game modes and any cross-device service independent. If working
specifically on the map, start with the paired visual experiments in
the linked review. The order and scope below are recommendations.

### 1. Reliability during a live session

| Item | Impact / size | First implementation and acceptance check |
| --- | --- | --- |
| Accurate countdowns | High / small | Trivia and Rosco subtract 0.01 per callback, ¿Quién soy? 0.1. Share an elapsed-time clock using a monotonic deadline. Schedule UI updates separately. Simulate a 2 s stall, pause, resume and an answer at expiry. Score and time must agree and timeout must fire once. Preserve voice-dependent start times. **Done 2026-12-30:** `src/app/countdown.ts`, tests in `npm run check:juegos`. |
| Automatic pause | Medium / small | On a hidden page, suspend the active game and its cues. On return let the host resume explicitly. Preserve manual pauses. Test tab switch, sleep, AirPlay and an interruption during narration. Do not lose a team turn or expose a hidden answer. **Done 2026-12-30** for the three games' own pause (`usePauseWhenHidden.ts`). Trivia's call and audience panels and ¿Quién soy?'s answer check have no pause. |
| Recover interrupted games | High / medium | Save a versioned checkpoint at durable transitions, including question order, current clue, teams, remaining time, lifelines and scores. Offer «Continuar» or «Descartar» after reload. Restore paused and hide answers. An already completed round must not award points twice. Handle an incompatible content version safely. **Done 2026-12-31** (`src/app/checkpoint.ts`). |
| Offline updates and rollback | High / medium | In `public/sw.js`, `saveAll` currently prunes older files before all downloads succeed. `countMissing` checks explicit pages/files and omits discovered scripts. Stage an update, validate pages, CSS, lazy chunks, workers and assets, switch the saved group only after success, then prune unreferenced versions. Handle shared assets and quota errors. Test an interrupted update and a real offline reload of both groups. **Done 2026-12-31:** both claims were true, and a visit online wrote over the saved pages too. How an update goes: the comments in `public/sw.js`; tests in `scripts/test-games/offline.test.mjs`. |
| Export/import records and preferences | Medium / small | Use a versioned JSON format with validation, a preview, merge/replace choice and a backup before replacement. Test malformed files, unknown versions, duplicate records and tie breaks. Exclude credentials, asset caches and hidden answers. |
| Automatic map calibration | High / medium | Extend existing `memory.ts`, `pictureScale.ts` and `scenePacing.ts`. Measure settled frames and memory pressure before selecting optional effects, with hysteresis, manual overrides and a reset. Verify cold start, a busy machine that later quiets down, low memory and a 4K display. |

For timing, start in `src/app/trivia/Question.tsx`, `rosco/Match.tsx`,
`quien-soy/Match.tsx`, `useInterval.ts` and `useSpeech.ts` under
`src/app/`. Keep lifeline rules, the 3-minute Rosco clock and the 15 s
per clue in ¿Quién soy? distinct. For offline work also inspect
`OfflineSupport.tsx`, `offlineFiles.ts` and `worker/index.ts`. Preserve
range playback, the separate Juegos/Estudio downloads and both model
texture sets. Verify on a production build on a fresh port.

### 2. Shared architecture and maintenance

| Proposal | Design and verification |
| --- | --- |
| Shared game engine | Extract clock, turn order, team handling, scoring helpers and end-of-round bookkeeping as small pure functions. Preserve each game's rules and screen flow. Start with the clock, then a second concrete use before generalizing. |
| Explicit game states | Represent loading, reading, answering, pause, reveal and results with game-specific typed transitions. Prevent double submissions, stale narration callbacks and timeouts after a round ends. Test lifelines, passing a letter, incorrect guesses and both team modes. |
| Reusable design system | Build on `globals.css`, `ui/motion.ts` and existing buttons and overlays. Share focus behavior, dialogs, type sizes, spacing, contrast and motion preferences. Compare tablet, TV and compact layouts before migrating each game. |
| Typed persistence | Centralize safe reads, validated writes, migrations and unavailable-storage fallbacks for `records.ts`, `recentlyPlayed.ts`, `GameSetup.tsx`, audio choices and checkpoints. Test corrupt and legacy values without changing the user's data. |
| Documentation | Replace the starter README with a host guide, project structure, supported runtime, content checks, offline workflow, local browser checks, benchmark instructions and explicit publishing and paid-audio boundaries. |

### 3. Automated quality checks

- **Continuous integration.** Provide one local verification command and
  reuse it in CI for type checks, lint, the matching content and logic
  checks, a static production build and export limits (fewer than 20,000
  files, no file over 25 MiB). No secrets, paid generation or deployment.
  Keep real WebGPU timing on known hardware.
- **Browser regression tests for the games.** Cover solo and teams, host
  keys, countdown start, pauses, lifelines, hints, Rosco passes, reveal
  privacy, scoring, replay and offline start. Use isolated test storage,
  deterministic inputs and mocked speech completions. Extend the existing
  map browser checks separately.
- **Performance budgets.** Record initial and lazy JS transfer, startup,
  longest input stalls, frame percentiles, heap and GPU memory by scenario.
  Establish repeatable baselines before making them blocking checks.
  Compare equivalent builds, views and devices. Document the map's
  12.5 ms GPU goal separately from CPU frame time.

### 4. Map rendering and study experience

- **Rendering efficiency.** Reach 12.5 ms consistently at full 4K in
  clear weather and storms. Investigate the remaining startup cost on
  slow PCs, historical city changes, repeated visits and occasional
  Flood step 6 stalls. Track time until the nearby town is useful as
  well as the time until all towns finish. Verify physical devices.
- **Visual realism.** Prioritize light, material scale, believable
  ground, vegetation, distant silhouettes, movement, water and weather.
  [The visual proposal](estudio/visual-quality-proposal.md) lists
  concrete experiments, evidence and checks. No new paid assets assumed.
- **Bookmarks and shareable views.** Encode a validated camera, year,
  place or journey step and optional layers. Preserve existing persona
  links. Keep local bookmarks editable. A shared link must open safely
  offline when saved and must not change the recipient's preferences.
- **Guided study.** Connect a person, family relationship, event,
  passage and map stop into a path with back/forward navigation and a
  clear return to the original view. Use the project's approved sources
  and TNM spelling. Begin with one existing journey.

### 5. Optional host and player features

| Feature | First usable version | Important constraint |
| --- | --- | --- |
| Host mode | A phone controls the shared TV screen and can privately preview answers. Start with a same-device second-window prototype to test the roles. | Separate devices require an explicit pairing and transport design. Evaluate local connectivity, reconnection and offline fallback before introducing a service. Never put hidden answers on the audience screen. |
| Tournament | Carry teams and standings across Trivia, Rosco and ¿Quién soy? with a final table. | Agree on normalization, ties and abandoned rounds before fixing the rules. Preserve ordinary standalone play. |
| Smarter question selection | Extend recent-play exclusion with opt-in difficulty adjustment using local results. | Avoid starving small pools, repeating clues or giving one team easier content. Keep a fixed-difficulty option. |
| Study mode | After a round, review missed answers with references and related places or people where available. | Do not reveal answers early. Only link verified references. |
| Game statistics | Local history by game and topic, accuracy trends, strongest areas and areas for review. | The current top five records cannot reconstruct history. Start collecting prospectively, allow clearing and explain what is saved. |
| TV calibration | Preview text size, contrast, margins and remote/keyboard focus on a sample question. | Test across TVs and mirrored tablets, preserve the current defaults and provide a reset. |

## Handoff standard

For each implemented item record the starting behavior, exact change,
case that would have failed before, result and remaining device checks.
Use the repository's verification policy. Log map changes in the matching
topic files. Keep speculative product decisions in the proposal until
the owner selects them.
