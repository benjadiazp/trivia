# Brief for the agents finishing the open map work (2026-12-23)

The main session points each area's agent here; the area and its items come in
the agent's own prompt.

HOW TO WORK (the same for every agent of this round)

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
- Houses missing over their streets, people still there: check the houses' height before the shaders (`models.copiesOf("house-jud-m0")` against `groundAt`). On 2026-12-22 they stood 4 km up, at the far view's relief: a ground change queued in scene.ts was dropped by a newer one (fixed there).
- A copy that moves (`dynamic`) is read every frame by `webgpu/models.ts` `update`, 55,000 of them at 30 E.C. They must all be one shape of object: `townPack.ts` `unpackBuiltSteps` gives them every field of `ModelInstance` from the start. A new optional field on `ModelInstance` goes into that literal too; added to some copies only, it cost 0.7 ms a frame everywhere (wave 2, found 2026-12-23). Since wave 4 `update` reads only the copies the page moves (about 5,700), and the plants, travellers, field workers and hamlets are "loose" copies with slots of their own (`models.setLoose`). After any change to how copies are listed or moved, run `models.slotsCheck()` and `models.pollCheck()` from `scene.debug()` in a street view, a story and while panning: every count under `wrong` and `stale` must be 0.
- A still copy that the page moves in place must say so (`changeModels()` or `dynamic`): a plant's change no longer sends every copy again.
- A whole wave once measured 30 % slower at street level and was not: the two builds' cameras stood at different heights. Before comparing two timings, compare what is drawn (`models.drawn()`, draws, textures, `camDistM` in the bench's result file). Counts and megabytes do not wander on a busy GPU; milliseconds do.
- With several agents on one GPU, shaders can take 10 s or more to compile and a tab can fail to get a device («El mapa no pudo preparar los gráficos»): open a fresh tab rather than reloading, and wait for the profiler's draw count to stop changing before a picture.

Rules: spend no paid credits of any service (no Meshy, no ElevenLabs: a real voice, sfx or music run is blocked by a hook; report the dry run instead). No push, no deploy. Stop only the servers and tabs you started. Never run git clean or delete untracked files. Do not edit AGENTS.md. Other agents work in parallel on other areas: keep your edits to shared files (webgpu/models.ts, scene.ts, story.ts) small and local, and leave other areas' items alone even if you see how to fix them: list them.

Keep the plan current: in plans/estudio/open-map-work.md, in YOUR section only, delete each line you finish (or rewrite it to what is left), and add a short dated note (2026-12-23) of what was done and what it cost to the topic file under plans/estudio/.

Aim for about three hours of work. Do the items well in order rather than all of them thinly; when you reach the target or run low on context, stop cleanly. At the end: merge local `main` into your branch (others will have merged), re-run tsc, lint, check:mapa and `npm run build` once, and report your branch name. You cannot move `main` yourself: do not try.

Report, per item: done / already done / not done and why; the evidence (numbers before and after, screenshot paths); what is still weak; what you could not check; and at the end, other work you noticed and left alone.
