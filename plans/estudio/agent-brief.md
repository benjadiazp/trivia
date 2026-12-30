# Brief for the agents finishing the open map work (2026-12-23)

The main session points each area's agent here; the area and its items come in
the agent's own prompt.

## Round of December 30, 2026 (read this first; it wins over what follows)

- Start with `git fetch . main && git merge --ff-only main` in your worktree:
  it may have been made from an older commit. Then `npm ci`.
- About two hours, one fix round. Finish the items a viewer would notice
  first. Don't chase what nobody would see; say so and leave it.
- Look with `node scripts/bench-map/look.mjs my-look.mjs` (its top says how).
  It waits its turn for the lock, so put several pictures in one script of a
  few minutes and read them as one sheet (`scripts/bench-map/sheet.mjs`).
  Don't keep a browser open between looks, and don't use the owner's Chrome.
- Read your pictures yourself, honestly, before you say something is good.
  A test that passes on numbers is not a picture that looks right.
- Checks: tsc, lint, `npm run check:mapa`, `npm run check:casas` (if places,
  towns or tableaux changed) and a build, run side by side. Never chain a
  commit after a check without its result: commit only when all passed.
- No benchmark runs unless your task says so: the main session measures the
  merged build. Give the counts (draws, triangles) if you add things.
- Texts already recorded (`src/data/voice-clips.json`) can't change. New
  texts are fine and stay unrecorded: report their dry run.
- Put your dated notes in your topic file under a heading of its own at the
  end, and delete finished rows from `open-map-work.md`: that keeps merges easy.

## The older rounds

HOW TO WORK (the same for every agent of this round)

THE MACHINE THAT COUNTS (owner, 2026-12-24): this PC, and the map must be extra fast on it. Its screen is 4K at 150 % scaling: a 2560x1440 page at pixel ratio 1.5, about seven times the pixels of the bench's default 1470x745 window. Anything drawn is measured there before and after, main against your build in turns (`npm run bench:mapa -- --url <yours> --against <main's> --display 2560x1440@1.5 --uncapped`), and reported as mean and p95 frame, GPU ms and the render scale the map settled on. A change that costs more than about 3 % of a frame there is made cheaper or left out. The Mac, Safari and the iPad need no testing for now; one `?memoria=baja` look keeps phones from getting worse.

You are in a git worktree of C:\Users\benja\git\me\trivia, on a Windows 11 PC (GTX 1080 Ti; Git Bash and PowerShell). The owner asked for the Bible map's remaining open work to be finished autonomously: nobody will answer questions, so decide, note the decision, and go on. A main session will check your branch and merge it.

Read first: AGENTS.md (its sections "How much to check" and "Agents working together" are new and apply to you), then plans/estudio.md, then YOUR section of plans/estudio/open-map-work.md and the topic file it points to. On 2026-12-22 scene.ts, camp.ts, towns.ts and townBuild.ts were split into smaller modules (sceneGround.ts, sceneLabels.ts, sceneWarm.ts, sceneLand.ts, labelLooks.ts, campLayout.ts, campShapes.ts, campBlocks.ts, campPillar.ts, townWalls.ts, townMonuments.ts, townCrowds.ts, townWalkers.ts, townQueries.ts, townsDebug.ts, townData.ts, townStanding.ts, townPack.ts), so the files named in the plan may now be one of those: grep for the function. Run `npm ci` if node_modules is missing.

For each item, in the order given:
1. Look at the code first. Items marked "(check first)" may already be done: if so, say so with the evidence and move on.
2. Make the change. Whatever the item does not name stays as it was. Comments say why, in plain English.
3. Check it: tsc, lint and `npm run check:mapa` for what you touched. For anything seen on the map, build, serve on YOUR port (given below; `npm run serve -- --port <port>` works on Windows now) and look with the `map-test` skill (Skill tool): own isolated tab, audio muted, localStorage untouched. The map is WebGPU only: if the tab shows the no-WebGPU message, the look proves nothing, so say that instead of claiming it passed. Save before and after screenshots of the same camera under C:\Users\benja\git\me\trivia\bench\results\<your-area>\ (git-ignored).
4. Hold the frame budget: read the profiler (?depurar) for the same scene and camera before and after. Keep a change only if the map is no slower, or, for a new visible feature, if its cost is small and you report it. If your item is about speed, use `npm run bench:mapa` (`--quick`, or `--only` with `--runs 3`).
5. Commit that item alone (English message; end it with the attribution lines your session gives you).

For work people will see: get it working end to end first, then treat it as a first draft. If you can start subagents, have ONE fresh subagent look at your after-screenshots like a picky expert who has not seen the code (give it the pictures and what the scene should show, not your opinion), fix the worst of what it finds, and stop after two rounds.

Learned in the first round:
- All agents share one scratchpad folder: make a subfolder of your own there (named for your area) and write nothing at its top level, or you will run another agent's script by mistake.
- Several agents use this PC's GPU at once, so fps and millisecond readings wander by about 1 ms and more. Compare before and after back to back in one session, take several samples, and do not call a change of under ~1 ms real. `npm run bench:mapa` works on this PC since 2026-12-22 (one bench at a time, the others wait; the `map-test` skill says what differs on Windows): use it for questions of speed, not timings by hand, and keep runs short. Results marked noisy were taken while others used the machine.
- The profiler's `gpuMs` leaves out most of the frame in any view with the sea's box in it (plans/estudio/water.md, "The seabed's copy", has a way to time the whole pass).
- `window.mapa.seek(t)` settles the ground over the next three frames (since 2026-12-22): wait about a second before a picture. `window.mapa` is made again at every render: call `window.mapa.goToStep(i)` fresh after `chooseJourney`, not through a variable kept from before. `scene.debug()` is a snapshot too: its `relief` does not follow.
- `npm run serve` starts wrangler again by itself a few seconds after `out/` is rebuilt (since 2026-12-23): wait for a 200 before opening a tab. Lint with `npx eslint src scripts` from your worktree.
- Use today's date in your notes, not the one in this file's title.
- Two branches that each worked alone broke together once: the snow on roofs (a house material reading three's `normalWorldGeometry`) and the glow on what is picked (a second draw in the frame) made every house vanish on a tap. After merging main, and after changing a material drawn through webgpu/models.ts, tap a house and a person once (`window.mapa.scene.inspect.setHelper(true)`, then `inspect.tapAt(x, y)`) and look at the picture. Don't use `normalWorldGeometry` in those materials.
- The far-card material in webgpu/models.ts is at WebGPU's limit of 16 varyings: one more and its pipeline fails with only a console warning, and far people and houses vanish. Add none there; after touching it, look at a town from 1 km and read the console.
- Houses missing over their streets, people still there: check the houses' height before the shaders (`models.copiesOf("house-jud-m0")`, each copy's `inst.position` against `groundAt`; its `pos` is measured from an origin near the camera since wave 8, and read as a place it made the main session count 3,914 of 4,265 good houses as off the ground). On 2026-12-22 they stood 4 km up, at the far view's relief: a ground change queued in scene.ts was dropped by a newer one (fixed there).
- A copy that moves (`dynamic`) is read every frame by `webgpu/models.ts` `update`, 55,000 of them at 30 E.C. They must all be one shape of object: `townPack.ts` `unpackBuiltSteps` gives them every field of `ModelInstance` from the start. A new optional field on `ModelInstance` goes into that literal too; added to some copies only, it cost 0.7 ms a frame everywhere (wave 2, found 2026-12-23). Since wave 4 `update` reads only the copies the page moves (about 5,700), and the plants, travellers, field workers and hamlets are "loose" copies with slots of their own (`models.setLoose`). After any change to how copies are listed or moved, run `models.slotsCheck()` and `models.pollCheck()` from `scene.debug()` in a street view, a story and while panning: every count under `wrong` and `stale` must be 0.
- `scene.debug().towns.offGround()` (since 2026-12-24) counts what of the towns within 30 km of the view stands over 1 m off the ground drawn now (models, blocks, wall parts over 3 m, the worst and where): 0 once its `busy` is false. Run it with `slotsCheck()` and `pollCheck()` after any change to towns, pads or streamed ground and after every merge, in five fresh tabs at Jerusalén 30 E.C.: a town stood on ground about to change was buried in some openings only, and two clean ones had cleared it.
- A fault that comes in some openings only is not pinned on a commit by a few runs. The main session blamed a merge for those buried houses (three bad openings with it, two clean without), and the build before it then gave them too: the cause was eight days old and the newer merges had only changed how often it struck. Take five fresh tabs of each build, in turns, before naming a commit; and when the count that fails is new, search `open-map-work.md` for an older sighting first (this one had a row since wave 5).
- A still copy that the page moves in place must say so (`changeModels()` or `dynamic`): a plant's change no longer sends every copy again.
- A whole wave once measured 30 % slower at street level and was not: the two builds' cameras stood at different heights. Before comparing two timings, compare what is drawn (`models.drawn()`, draws, textures, `camDistM` in the bench's result file). Counts and megabytes do not wander on a busy GPU; milliseconds do.
- With several agents on one GPU, shaders can take 10 s or more to compile and a tab can fail to get a device («El mapa no pudo preparar los gráficos»): open a fresh tab rather than reloading, and wait for the profiler's draw count to stop changing before a picture.
- A stand-in texture (one texel until the real one arrives) must be filtered as the real one is. three writes a shader for the kind of texture it sees, with no sampler for one with no filter; a shader built over several frames while the real texture arrives then fails for good, with one console warning ("Binding doesn't exist"), and what it draws is missing until a reload (the light probes, wave 4; the masonry atlas, the fields' mask and the shared placeholder were filtered on 2026-12-23).
- The sea runs on its own clock under a frozen story second (`seek`): two pictures of the same second can show different waves, and a boat riding them a different height. Judge a look at sea over several moments, never from one picture of each build.
- `groundAt` reads the coarse ground until the fine tiles under the view arrive, which took up to a minute on a busy PC in wave 5 (7 m apart at one spot in Jerusalén). Before judging a height, a slope or a house's base, wait until two readings a few seconds apart agree.
- To stop `npm run serve`, stop the task you started it with (the `scripts/wrangler.mjs` process): the wrangler under it is started again when killed alone.
- A build that fails while prerendering `/_global-error` (seen once in a worktree, cause not found): delete `.next` and `out` in YOUR worktree and build again.
- A story step's or an event's `title` and `text` are recorded clips: change neither (a step's `scene` is free). `npm run check:casas` counts houses standing in houses; run it after touching how a town is laid out.
- Compare two builds at the same number of seconds after arriving. The main session once blamed a wave for trees and an orchard standing in the Sea of Galilee: it had looked at the new build 14 s after the flight and at the old one after 32 s. Both showed them until the fine ground came (the coarse map lies up to 6 m over it along a shore), and both were clean once settled. Since wave 6 plants and fields ask `underWater` (sceneLand.ts) again when finer ground arrives; anything new that is placed on the ground should ask it too.
- A wait or a freeze seen once or twice is not a regression until the card's memory was read beside it. The main session blamed a wave for a second opening that took 80-101 s against 30 s: an agent's 17 runs on both builds found no difference, and the one `nvidia-smi` reading beside the slow run showed the card at 9.9 of 11 GB, filled by another program. Before timing two builds, log `nvidia-smi --query-gpu=utilization.gpu,memory.used --format=csv,noheader` before and after every run, take the builds in turns, and report the readings with the numbers.
- A pose seen in one picture of each build is not a change either. The main session blamed a merge for Moisés's staff lying level: his `talk` clip swings it level for half of its 10 s, and looping clips start with the page, so the two pictures had caught two moments of the same clip. Take several pictures a second apart on both builds before saying which changed.
- Before reporting, open one story step as soon as a fresh page has its map (`chooseJourney`, then `goToStep`, with no wait) and read the uncaught errors, not only the warnings. Wave 10's towns branch reported a clean console from flights and from steps opened later; a step opened at once threw in four or five frames (a compute pass run before its off-frame compile ended).
- A fresh tab for every timed load (close it, open a new one) is still the clean way, but no longer because old maps pile up: since 2026-12-24 a map left lets go of its card memory, workers and scene, and eight loads in one tab ran at full pace (performance.md, "opened many times"). Builds before that day do pile up (2 GB on the card a reload, seven cores from the fourth), so comparing with one needs fresh tabs. In a tab used again some 30 MB of the card stay a visit, and a script's question sent in the first seconds after a reload may never be answered (`waitForMap` has a limit for it; give your own one). Say which you used. `scripts/bench-map/visits.mjs` measures leaving and coming back.
- When a picture of the new build lacks something the old one has, find out what the thing is before calling it noise: hide meshes one at a time, read the data behind it (`debug().farmland.parcels()`, `ecology.sample`), count it on both builds. Wave 8's missing terrace walls at Jericó were first taken for the planting that varies between loads; the count (45 flagged of 146 steep on main, 143 of 142 before) showed a regression.
- How long a town takes to appear is part of its look. Wave 6's house packing took a third longer to show Babilonia (25 s to about 38 s of bare plain on a busy PC, one run each). After changing how a town is laid out, time a fresh page to the first houses at Babilonia 539 a.E.C. and Jerusalén 1000 a.E.C. (`towns.blocks().length` every 5 s) on both builds, and look at the town while it arrives, not only once it rests.
- A scratch script that opens its own headless Chrome goes through `guard()` (scripts/bench-map/guard.mjs) like the benches, so it queues with them instead of running beside one.

Rules: spend no paid credits of any service (no Meshy, no ElevenLabs: a real voice, sfx or music run is blocked by a hook; report the dry run instead). No push, no deploy. Stop only the servers and tabs you started. Never run git clean or delete untracked files. Do not edit AGENTS.md. Other agents work in parallel on other areas: keep your edits to shared files (webgpu/models.ts, scene.ts, story.ts) small and local, and leave other areas' items alone even if you see how to fix them: list them.

Keep the plan current: in plans/estudio/open-map-work.md, in YOUR section only, delete each line you finish (or rewrite it to what is left), and add a short dated note (2026-12-23) of what was done and what it cost to the topic file under plans/estudio/.

Aim for about three hours of work. Do the items well in order rather than all of them thinly; when you reach the target or run low on context, stop cleanly. At the end: merge local `main` into your branch (others will have merged), re-run tsc, lint, check:mapa and `npm run build` once, and report your branch name. You cannot move `main` yourself: do not try.

Report, per item: done / already done / not done and why; the evidence (numbers before and after, screenshot paths); what is still weak; what you could not check; and at the end, other work you noticed and left alone.
