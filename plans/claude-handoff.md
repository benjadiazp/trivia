# Claude Code handoff · Trivia y Rosco and Mapa bíblico

**Checkpoint 2026-12-30, evening · Start here**

Everything described below as local and uncommitted is now committed, pushed
to GitHub and **live**: deployed on 2026-12-30 as `9eaf6ad8`, with Mesopotamia's
houses round their courts and the new wading and shipwreck sounds (the version
before it, to go back to: `2cee71fe`). Pushing starts no build.
Only `bun.lock` is untracked, and unrelated.

**After that deploy, pushed and not live yet:** people who stay along the lanes, and the towns of Egipto, Roma,
the Greek cities and the villages built up ([towns](estudio/towns-and-buildings.md), eighteenth round;
[people](estudio/people-and-crowds.md)). With it goes a fix the live site lacks: Éfeso, Babilonia and Nínive, reached in
one flight on a fresh page, could stay as a few houses on bare earth. Deploying needs the owner's yes.

- What was done, by topic: the entries of December 30 in
  [stories](estudio/stories.md), [towns](estudio/towns-and-buildings.md),
  [light](estudio/rendering-light.md), [ground](estudio/terrain-and-ground.md),
  [water](estudio/water.md), [people](estudio/people-and-crowds.md) and
  [performance](estudio/performance.md).
- What is left: [open map work](estudio/open-map-work.md).
- Pictures for the owner: `bench/results/*-1230/` (ignored by git).
- The owner's answers of December 30: shadow maps on by default; the young
  men's clothes are fine; ElevenLabs free to use for this project (dry run
  first). All 278 narration lines are recorded.
- Waiting for the owner: the review of the new stories' dates and staging choices; an ear for the three new sounds.

The rest of this file is the handoff of December 29, kept as it was.

**Checkpoint 2026-12-29**

The owner's main concern is that the map looks less convincing than its
rendering cost suggests. The strongest evidence is a focus error in a
close-up on a raised platform. The first proposed milestone is one
convincing temple conversation and its adjoining court, using the current
assets. The owner asked to preserve the findings.

**Update, later on 2026-12-29 (local, uncommitted).** The first experiment is
in the app: the lens follows the subject. Behind it was a second defect: the
esplanade was drawn 20 cm over the height people stand at, which cut off
their feet and hid their contact shadows. The seated teachers have benches.
Read [the lens](estudio/post-processing.md#the-lens-follows-the-subject-december-29),
[the floor](estudio/towns-and-buildings.md#the-esplanade-stood-20-cm-over-everybodys-feet-december-29),
[contact](estudio/rendering-light.md#contact-in-the-temple-december-29) and
[the seats](estudio/stories.md#the-teachers-have-seats-december-29). Matched
images: `bench/results/visual-fix-2026-12-29-*`. The text below describes
the build before that.

## Recover the right baseline

1. Read [AGENTS.md](../AGENTS.md) and [Estudio](estudio.md). Inspect
   `git status --short --branch`, `git diff` and the untracked modules
   and tests. The shared Windows checkout is `C:\Users\benja\git\me\trivia`.
2. The last verified release at handoff is `7452f25c` on main, Cloudflare
   version `e515700f-c594-45e4-916c-ae19fc23b7da`. The substantial
   refactor after that release is **local and uncommitted**. Check for
   `src/app/estudio/mapa/sceneApi.ts`, `webgpu/modelLayout.ts` under
   that same map directory, and `scripts/test-map/`. A clean checkout of
   that release lacks them. Use the working tree that includes those files
   to reproduce this review. The pre-existing `bun.lock` is unrelated.
3. Follow [module responsibilities](estudio.md#map-code-organization)
   and [open work](estudio/open-map-work.md). The older agent brief
   describes an earlier worktree round. Current owner instructions and
   actual code take precedence. Preserve ongoing changes. Never open
   `.env`, clean the tree or remove untracked files. No push, deployment,
   paid API calls or voice, music or sound generation without new permission.
4. Read the [visual experiments and ranked backlog](estudio/visual-quality-proposal.md)
   and [project-wide proposals](project-improvements-proposal.md).
   The second document covers reliability, shared game architecture,
   CI, performance budgets, study links, host mode and future features.
   Those ideas await selection.

## What to inspect first

Open [the local comparison gallery](../bench/results/visual-comparison.html).
Use the slider and the full-width buttons. The gallery contains eight
embedded PNGs in five comparisons. The **Focus** pair isolates the
optical input. The **Film** pair changes several effects. The court and
city pairs compare the combined shadow option, including its effect on
ambient occlusion and contact shading.

**Reproduction.** Use a muted, isolated production map on its own port,
at 1600 × 900 with `?depurar&nitidez=1&sombras=0`. Select journey
`jesus`, step index 3, wait for the temple to finish preparing and
seek to 6 seconds. Read `window.mapa` fresh after changing steps. The
original camera aimed at the people, while the post pass used **61.643 m**
to the orbit target. A reference point 0.8 m above `jesus-nino` was
**5.952 m** deep along the camera axis. Focus alone restored visible face,
hair, scroll and clothing detail. The same mismatch occurred with
`sombras=1`. Film was active, motion blur and shimmer were zero, and the
render scale was 1. See [the original frame](../bench/results/visual-original-0.png)
and [the focus-only experiment](../bench/results/visual-subject-0.png).

**Code path.** In `cinema.ts`, `clearance` puts `pose.focus.y` on terrain
and `at` copies that point to the controls target. The view aims at
`pose.look`. In `scene.ts` the post frame receives the controls target.
In `webgpu/post.ts`, `camera.position.distanceTo(f.focus)` supplies a
radial distance to a depth-of-field pass comparing axial depth. The
`templo-doce` cast stands on a raised court in `tableau.ts` and
`src/data/tableaux.json`.

**First experiment to implement if authorized.** Track an optical anchor
independently of the orbit target. Use the visible subject before UI
composition shifts, projected along the final camera forward direction.
Blend only when shots blend, reset on cuts and avoid invalid focus behind
the eye. Preserve terrain clearance, streaming, camera handoff and orbit.
Keep the 0.8 m sample as a diagnostic. Test the whole sequence, a boat,
a landscape, Flood landing and portrait framing. Add a regression case
under `scripts/test-map/` for the elevated subject.

## What still looks wrong

These ratings are subjective impressions from the actual recordings and
matched screenshots. They describe the reviewed build, not measured scores.

| Area | /10 | Observation |
| --- | ---: | --- |
| Regional geography | 8 | Readable terrain, coastlines and routes |
| Sky and atmosphere | 7 | Convincing at times, depth varies |
| Water | 7 | Good reflections and waves, weaker wake and hull contact |
| Buildings | 5 | Repeated roofs, thin construction and sudden foundations |
| Close terrain | 5 | Flat surfaces and repeated procedural patterns |
| Lighting | 4 | Weak contact and local directional shading |
| Textures | 5 | Inconsistent material scale and wear |
| Characters | 5 | Clothing folds and deformation break silhouettes |
| Animation | 4 | Stiff poses, missing supports and limited interaction |
| Cinematography | 6 | Useful shot ideas weakened by focus and framing |
| Overall realism | 5 | Stronger at regional scale than at eye level |
| Visual quality for cost | 4 | Some expensive detail disappears in the final image |

After focus, inspect the unsupported seated teacher in blue, the stretched
white robe, hands and scrolls, then local light and contact. The cause of
each pose artifact still needs isolation. Test pose, skin weights,
garment layers and floor placement separately. Check roof casters, bias,
the sharp blue patch outside the mount and the repetition of paving before
buying assets or increasing texture sizes. The map already has PBR
channels, terrain lighting, foot correction, gaze and post-processing.
The evidence supports improving their interaction first.

Use four visual reference scenes in order. Keep the historic layout and
Spanish labels readable, including on a TV and a portrait phone.

1. **Temple conversation** for focus, seated poses and cast lighting.
2. **An inhabited Jerusalem street** for scale, materials, shadows and
   animation. The current bench pose named `calle` landed over the court.
3. **A Galilee hillside** for vegetation, geology and distant transitions.
4. **A storm voyage** for hull contact, spray, wind, weather and motion.

## Evidence and limits

| Check | Saved result and interpretation |
| --- | --- |
| Lighting | At 1600 × 900, city 860 m from target, 3.83 → 4.43 ms GPU. Court 68 m, 2.55 → 3.62 ms. Median of seven static windows per setting. Pillar shadows helped. Changing the global default needs a separate moving 4K test. |
| Full 4K | GTX 1080 Ti, 1898 MHz, 100% render scale, uncapped. Clear 75.5 fps, GPU 12.48 ms, frame p95 30.1 ms. Storm 72.2 fps, GPU 13.04 ms, frame p95 29.7 ms. Prior GPU values were 12.20 and 12.86 ms. The storm misses the 12.5 ms goal. One storm warm-up exceeded 3 s while rendering continued. |
| Geometry and memory | Clear 2.672 million triangles and 1,689 MB reported GPU memory. Storm 2.774 million and 1,727 MB. The [benchmark report](../bench/results/2026-12-29T2130-refactor-final-7452f25c+dirty.md) has the frame and heap readings. Do not add GPU and JS counters together. |
| Year switch | Low memory, year 30, 395,782 copies after 5.63 s with zero wrong or stale slots. Largest frame 50 ms. The preceding 5.24 s sample was faster. Do not claim a generation speedup from this refactor. |
| Repeated visits | Two shadow-enabled low-memory visits settled at 60 fps. Local GPU usage fell to 76 and 75 MB. No tracked workers, worker URLs, devices, canvas or animation callbacks remained. Windows dedicated readings still rose 76 → 110 MB while committed went 106 → 108 MB. Root cause remains open. |
| Flood step 6 | The original intermittent 1.5–2.3 s in-play freeze has not recurred. Keep first-picture latency and later stalls separate. Check [cold and settled runs](estudio/performance.md#full-resolution-and-playback-december-29). A physical low-end PC and Apple devices remain unverified. |

The [refactor log](estudio/performance.md#map-refactor-december-29),
[UI log](estudio/ui.md#map-page-and-model-viewer-december-29),
[town log](estudio/towns-and-buildings.md#town-refactor-december-29)
and [story log](estudio/stories.md#waiting-for-the-temple-court-december-29)
record what is already done. These include the 47 passing map tests,
placement parity, the shared viewer lifetime, indexed atlas selection,
route reuse, narrower layer updates, new import checks and UI recordings.
The late visual findings are also in the [post-processing log](estudio/post-processing.md#optical-focus-audit-december-29)
and [lighting log](estudio/rendering-light.md#matched-shadow-views-december-29).

## Files and verification

`bench/results/` is ignored by Git. The portable local archive
`bench/results/claude-handoff-2026-12-29.zip` preserves this handoff,
the proposals and topic logs, the gallery, original diagnostic captures,
measurement JSON, diagnostic scripts, both refactor recordings and a
contact sheet for each of 54 recordings. See `CONTENTS.md` in the archive.
The full recording collection stays in the original checkout. The archive
is a review package. Use a separate directory to unpack it so it cannot
overwrite more recent work. It does not replace the local application code.

In the original checkout, the diagnostic scripts are
`bench/results/visual-audit.mjs` and `bench/results/visual-focus.mjs`.
They use the production export and the repo's muted Chrome for Testing.
Preserve the previous captures under a new name before collecting a
new baseline. They write fixed filenames. The browser-only focus override
is diagnostic and must stay out of application code.

After a related implementation change, follow AGENTS.md and run the
relevant checks once. Node 26 commands for the map include

```sh
npx tsc --noEmit
npm run lint
npm run check:mapa
npm run check:casas
npm run build
node scripts/bench-map/ui.mjs --port 3084
npm run bench:mapa -- --port 3082 --only jerusalen-1km,tormenta --display 2560x1440@1.5 --nitidez 1.5 --uncapped --warm 12 --secs 7 --runs 3
```

Use the machine-wide lock, run one browser test at a time and close only
your own tabs and servers. Compare paired builds at matched camera, scale
and load. Record GPU time and frame p95 separately. For lifetime changes
include `visits.mjs --verify-exit` and `--hold-terrain`. For model placement
include the year hitch test with `--verify-slots`. Keep the matched images
and a moving clip with each conclusion. Update the roadmap and relevant
topic logs with what changed and what remains open.
