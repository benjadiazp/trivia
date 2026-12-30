---
name: map-test
description: Check a change to the Bible map in the browser - build, serve on port 3001, open ?depurar, move the camera by script, read the profiler, take screenshots. Use after any change to src/app/estudio/mapa.
---

# Testing the Bible map

The machine that counts is the owner's Windows PC (owner, 2026-12-24): a
GTX 1080 Ti on a 4K screen at 150 % scaling, so a 2560x1440 page at pixel
ratio 1.5. Measure at that size (`--display 2560x1440@1.5`, below) and say
the render scale the map settled on: the default 1470x745 window has a
seventh of its pixels. The Mac and the iPads need no testing for now. Never test on the owner's
`localhost:3000`, never change their localStorage, keep audio muted.

## Benchmarks first

For anything about speed, run the benchmarks before opening a tab by hand:
`npm run bench:mapa` (scripts/bench-map.mjs, scenarios in
scripts/bench-map/scenarios.mjs). It serves the production build on port
3056 (`--build` builds first; `--url` measures a server already running,
e.g. another build), opens its own headless Chrome for Testing (temporary
profile, WebGPU on, muted) and runs each scenario in a fresh tab (WebGPU: the map has
had no WebGL path since 2026-12-11; without WebGPU it shows a message):
Jerusalén 30 E.C. at 1 km and at street level, the Mediterranean, Jerusalén
1000 a.E.C.'s courts, Babilonia 539, a storm, a story step, and the year
switch (freeze and memory over rounds of years).

- **Chrome for Testing, never the owner's Chrome.** Every bench and tool
  launches Chrome through `scripts/bench-map/chrome.mjs` (`chromePath()`):
  `$BENCH_CHROME` if set, else the newest Chrome for Testing in
  `~/.cache/chrome-for-testing`, else an error. Install or update it with
  `npm run bench:chrome`. It is a separate app bundle: a headless copy of
  `/Applications/Google Chrome.app` made macOS take Chrome for open, and the
  owner's own Chrome would not start while a bench ran. Never point
  `BENCH_CHROME` or `--chrome` at that bundle (refused).
- It records fps, frame time mean/p50/p95/p99, long animation frames with
  the scripts behind them (work the profiler's parts don't time shows up
  here, by file and character position in the chunk), the profiler's CPU
  parts and GPU ms (`window.mapa.bench()`), draws, triangles, JS heap and
  GPU memory; the load average and other 30xx servers. Results go to
  bench/results/ (git-ignored) as JSON and a markdown table.
- `--only a,b`, `--runs 3` (interleaved),
  `--warm 30 --secs 10`, `--wait-quiet` (load under 4.5, `--quiet N`, before each scenario: this Mac idles at ~2.5-3.3;
  noisier ones are marked), `--uncapped` (frames not held to 60: headroom),
  `--no-profiler` (?medir: window.mapa without the GPU timestamps).
- `--compare bench/baseline.json` prints the change and exits 1 when frame
  time (mean or p95) is worse by over 10 % (`--threshold`), or when a row's
  runs drew different views (`DIFFERENT VIEW`: `camDistM` or the fine tiles
  wanted differ), which it doesn't compare. `FINE TILES DIFFER` marks a row
  where fewer of them had come in: on a busy PC they lag behind the camera;
  `--save-baseline` writes a new baseline (commit it only after a quiet run).
- To find a chunk position from the table, read the built chunk in
  .next/static/chunks at that character.
- The year switch waits until each year's towns are placed (90 s at most) and
  says when they were, with the moving copies before and after;
  `TOWNS NOT SEEN TO ARRIVE` means its freeze is not the switch's. It takes
  5 minutes and more (`--rounds 2` for less; its own cap is 12).
- The year switch also reads the JS heap after a forced collection per
  round (`--rounds 4`); `--compare` calls it a leak when that grows over
  60 MB from the second round to the last (`--heap-growth`). `arrastre`
  drags the timeline through 10 years in 2 s and reports the peak JS heap
  and GPU memory. `--memoria baja` runs the phones' budget (memory.ts,
  `?memoria=baja`).
- It refuses a port already taken: a server left over from an older build
  hangs the page at «Cargando» (its chunks are gone).
- **The machine is shared** (several agents, the owner's apps). Rules:
  - Only through `npm run bench:mapa` or the scripts in `scripts/bench-map/`:
    never a Chrome launched by hand for timing.
  - They take a machine-wide lock (`$TMPDIR/trivia-bench.lock`, guard.mjs),
    so a second bench waits for the first. Never work around it, and don't
    run two benches at once.
  - Waiters are served in order (a ticket each in
    `$TMPDIR/trivia-bench.queue/`; a dead waiter's is dropped), and print
    their place in the queue. A run that has held the lock `--hold-minutes`
    (10) hands it on between scenarios when someone waits, and queues again.
    Keep runs short anyway: `--quick`, `--only`, one tool at a time.
  - A run refuses to start over load 12 (`--max-load N`, `--force` marks the
    results noisy). It stops after `--max-minutes` (20) and gives up a
    scenario after `--scenario-minutes` (4).
  - Its Chrome and its server (`wrangler dev`) are killed however it ends. Orphans of
    crashed runs (a `bench-map-chrome-*` profile whose parent is gone) are
    killed at the next start.
  - Stop any server you started yourself (`npm run serve`, `wrangler dev`)
    as soon as you are done with it.
- **On Windows** (the owner's PC, GTX 1080 Ti; since 2026-12-22) the same
  commands work, from Git Bash or PowerShell. What differs:
  - Load is a percentage: the busier of CPU and GPU (GPU use scaled by its
    clock, from `nvidia-smi`), read before and after each scenario with the
    bench's own tab closed. Noisy from 25 (`--quiet`), refused over 85
    (`--max-load`).
  - While it measures, Windows' own counters are read once a second for what
    other programs use: `others` in the result (share of the card's time,
    mean and peak; the busiest program; CPU). A mean of 25 or a peak of 35
    marks the run noisy. A program opened in the last 4 s before the
    measuring, or during it, is not told apart: compare `others.card`.
  - `GPU ms` is the whole pass (on the Mac, and in `?depurar`'s panel, it
    leaves out what is drawn before the sea's copy). The report also gives
    the GPU clock: compare GPU ms only at like clocks.
  - It prints the adapter, and stops if Chrome draws in software.
  - The Mac's baselines mean nothing here (`--save-baseline` won't
    overwrite them). A map that never settled in 90 s is marked noisy.
  - Only the processes a run wrote down as its own are ever killed.
- **Two builds on a shared machine**: serve each on its own port, then
  `npm run bench:mapa -- --url http://localhost:3015 --against http://localhost:3016 --only a,b --uncapped --no-profiler`:
  each scenario on A, then on B, `--runs` times (3), in one turn of the lock.
  It prints B less A pair by pair and the median of those, so that others'
  load falls on both alike; pairs with an error or different views are left
  out and named. Add `--force` when the PC is busy: the load is looked at only
  at the start, and a rise later marks rows noisy, it stops nothing.
- **Two builds, one after the other** (a quiet machine): serve each on its own port, then
  `npm run bench:mapa -- --url http://localhost:3015 --name before --only a,b --runs 3 --uncapped --no-profiler --max-minutes 60 --save-baseline bench/results/before.json`,
  the same with the other port, `--name after` and `after.json`, and
  `npm run bench:mapa -- --compare bench/results/before.json --with bench/results/after.json`
  (measures nothing, exits 1 on a regression). With `--url` the commit in the
  report is the folder's the bench ran from: `--name` says which build it was.
  Stop the servers after.
- `--quick`: two WebGPU scenarios, shorter, for an inner loop. One Chrome
  serves the whole run, a tab per scenario (`--fresh-chrome` for one each).
- Every frame scenario first waits for the map to settle (tiles in, no new
  texture for 3 s, no card bake or budgeted work queued), then warms up.
- `--compare` takes the median over runs; the GPU figure is an upper bound
  (overlapping pass timestamps on Apple GPUs): flagged, never a failure alone.
  Other configurations keep their own baseline
  (`--save-baseline bench/baseline-uncapped.json`).
- `--ablate post=0,nubes=0,clima=0` runs each switch interleaved against
  the default (`--runs 3 --uncapped --no-profiler`) and prints the deltas:
  how effects are priced (per-pass GPU timestamps can't be on Apple GPUs).
- Freezes: `--first-minute [--orbit]` (the first 60 s, cold then warm),
  `--hitch storm,story,cine,year,new-era,fly`, `--probe calle,1km,…`,
  `--load none,4g,slow` (scripts/bench-map/perf/README.md). Build with
  `MAP_SOURCEMAPS=1` (or `MAP_PROFILE=1`, unminified) to name the scripts.
  Unminified, `--probe` and `--profile` also say on which lines the busiest
  functions and `render` spend their own time; `--timers` (with
  `--first-minute` or `--hitch`) names slow `setTimeout` callbacks.
- `--phone` on any of these: a proxy for the iPhone 17 (402×874 at 3×,
  `?memoria=baja`, CPU slowed 4×, dynamic resolution). The owner's freezes
  were on the iPhone: check changes there too.

## Leaks

`node scripts/bench-map/heap.mjs --rounds 5 [--snapshot]`
switches years in rounds in the benchmarks' Chrome, prints the heap after a
forced collection per round and what the sampling profiler still holds by
allocating line (named through source maps when built with
`MAP_SOURCEMAPS=1 npm run build`). With `--snapshot` it writes heap
snapshots after rounds 2 and N to /tmp/bench-map-heap/; then
`node --max-old-space-size=12000 scripts/bench-map/snapshot.mjs A B`
(`ORPHANS=1`, `DETAIL=1`, `CLASSES=n`) lists what grew by class, three's
WebGPU render objects by what they draw, and the paths that hold samples.
Snapshots are ~700 MB each: delete them after.

`node scripts/bench-map/visits.mjs --url URL --visits 8 --route client|reload`
leaves the map and comes back in one tab and prints what stays: workers, GPU
devices, heap, the tab's memory and CPU, the card (`--leave-early 2500` leaves
while it loads). Run it after adding a worker, a timer or a module-level
cache. For a snapshot add `--params "&memoria=baja"`: a full one crashes the tab.

`heap.mjs --calle` instead reads what the street allocates a second, garbage
included, by function (build with `MAP_PROFILE=1` for the names).

Use the steps below (a tab of your own) to look at things, not to time them.

## Looking

Quickest: `node scripts/bench-map/look.mjs my-look.mjs` takes pictures of
story steps, people from near and places from a short script, in the benches'
own Chrome and lock, and closes everything after (its top says how);
`scripts/bench-map/sheet.mjs` puts them on one sheet. By hand:

1. `npx tsc --noEmit && npx eslint src/app/estudio/mapa && npm run check:mapa`
2. `npm run build`, then `npm run serve -- --port 3001` in the background: wrangler dev
   on the static export (out/) at port 3001, with Cloudflare's headers and
   the voice Worker (`next start` refuses a static export). Stop any earlier
   one: `pkill -f "wrangler.* dev --port 3001"` (on Windows, stop the task you
   started). Another agent may hold 3001: take a port of your own.
3. Open your own tab at `http://localhost:3001/estudio/mapa?depurar`.
   First mute media in the page:
   `HTMLMediaElement.prototype.play` wrapped to set `muted = true`.
   That is not enough: the music and sound effects play through Web Audio
   (score.ts, sfx.ts), which still sound. Also, before anything plays, wrap
   `AudioContext` so every context's output is silenced:
   `if (!window.__muted) { window.__muted = true; const AC = window.AudioContext; window.AudioContext = class extends AC { constructor(...a) { super(...a); const g = this.createGain(); g.gain.value = 0; g.connect(super.destination); Object.defineProperty(this, "destination", { get: () => g, configurable: true }); } }; }`
   (run it right after navigating, before pressing play). Keep the guard:
   run twice without it, the wrap wraps itself, the page throws «Cannot
   redefine property: destination» and shows «This page couldn't load»,
   which looks like the map crashing and is not (2026-12-24). Muted clips
   still fire their play calls, so log those to check the narrator rather
   than listening.
4. `window.mapa` (with `?depurar`, or `?medir` for the same without the profiler):
   - `setYear(y)`, `seek(t)` (a story step frozen at second t; one is enough:
     the ground and the people settle over the next three frames by
     themselves, so wait a second before a picture). The sea, the rain and
     the boats' wakes keep the real clock: judge them with the step playing;
     so do people's looping clips (`talk`, `idle`), which start with the
     page: the same second of a step shows another moment of the clip on
     each load, so never blame a change for a pose seen in one picture of
     each build; take several a second apart in both;
   - `chooseJourney(id)`, then `goToStep(i)` on a fresh `window.mapa` (it is
     made again at every render);
   - `scene.flyTo(["jerusalen"], { distance: 0.05 })` (world units: 1 = 10 km);
   - `scene.debug()`: `camera`, `controls`, `renderer`, `towns`
     (`people(id)` lists a town's crowd), `groundAt(x, z)`, `streams`.
     `models.copiesOf(name)` gives each copy's own place in `inst.position`;
     its `pos` is measured from an origin near the camera (since 2026-12-23),
     so never read `pos` as a place on the map.
     After touching towns, pads or the ground, and after every merge, run
     `towns.offGround()` 15 s after flying to a town on a fresh page: the
     models, blocks and wall parts of the towns within 30 km standing over 1 m
     off the ground drawn now (walls over 3 m). All must be 0 once its `busy` is false. Open at
     least five fresh tabs: the fault it was made for came in 1 of 5. Beside
     it, `await models.slotsCheck()` and `models.pollCheck()` (every count
     under `wrong`, and `stale`, 0).
   - A fresh tab for every timed load: close the tab and open a new one.
     Loading the map again in the same tab keeps the old page's GPU memory
     for a while (five loads held 7 GB of an 11 GB card on 2026-12-23, and
     the fifth stalled 14 s), so the later loads are slower for no fault of
     the build.
   Put the camera by hand: `controls.target.set(...)`,
   `camera.position.set(...)`, `controls.update()`; wait a few seconds for
   tiles and towns before a screenshot.
5. The profiler panel (top right) gives fps, GPU time, size, draw calls,
   triangles and CPU time per part of the frame. Aim for 60 fps on the
   owner's PC at its screen's full sharpness (pixel ratio 1.5); dynamic
   resolution lowers the size when the GPU is short, which hides the cost.
6. Close your tab and stop the 3001 server at the end.
