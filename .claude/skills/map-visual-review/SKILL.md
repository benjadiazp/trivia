---
name: map-visual-review
description: Visual inspection of the Bible map by subagents - build, serve, then spawn parallel inspectors that fly to towns, gates, roads and weather vantages, screenshot them and judge a written checklist. Measures first (roads inside walls, streets painted, hidden terrain). Use after changes to towns, roads, streets, terrain, weather or models, or when the owner reports something looking wrong.
---

# Visual review of the Bible map

A change can pass tsc, eslint and the data checks and still look wrong on
screen: a road through a city, streets missing at the distance people
actually look from, a town buried, a white wash. The only way to catch
these is to look. This skill runs that look as a repeatable checklist,
with subagents inspecting scenes in parallel.

## Setup (once, by the orchestrator)

1. `npx tsc --noEmit && npx eslint src/app/estudio/mapa` must already pass.
2. `npm run build`, then serve `out/` in the background:
   `npm run serve -- --port 3002`
   If the port
   answers 000 or hangs, use another port and `--inspector-port`: an
   earlier server may still hold it.
3. Probe `http://127.0.0.1:3002/estudio/mapa` until it answers 200.
4. After the review, stop the server you started (its task, no other process).

## Measure first

Looking is not enough: "faint lanes" was once judged to be there when the
shader drew no street at all, and a missing terrain tile was taken for
snow. The map answers these in numbers. For each town and year, with the
whole town in frame (camera about one town's width up) and
`debug().towns.busy()` false:

```js
const d = window.mapa.scene.debug();
await d.roads();   // the painted ring
d.hidden();        // terrain pieces not drawn because hills cover them
d.towns.network("<id>");
d.terrainAt(x, z); // the pieces over a point, and drawn vs sampled height
```

- `roads().roadMetresInside` must be `{}`: metres of highway inside each
  walled town's walls.
- `roads().streetTexels` must be in the thousands when `texelMetres` < 12:
  what the GPU painted. It says the mask is full, not that the ground's
  shader reads it: confirm on a screenshot that the lanes are there.
- `hidden().near` must be 0, from at least 16 low cameras round a town on a
  hill (Jerusalen): a hidden tile under the eye or the target is a hole.
- `network()`: `parts` 1, `gatesToMarket` equal to `gates`.
- Far from the map's origin (Israel is near it) precision bites: check a
  town ~700 km out (ninive, babilonia) at street level, not only
  Jerusalén. Speckle or blocks there that Jerusalén doesn't have are a
  32-bit precision bug, not art.
- `debug().groundView(n)` turns one part of the close-up ground off (1 the
  pictures, 2 the fine noise, 3 the whole close-up layer, 4 rivers and
  lakes; 0 back): screenshot each to find where a look comes from before
  changing anything.

## Spawning inspectors

Once the numbers pass, spawn 2-3 general-purpose subagents in one message, each with:
- The server URL and a DISTINCT list of scenes from the checklist below
  (so two agents never fight over the same page).
- The page recipe and the checklist items, copied into the prompt (the
  subagent does not inherit this conversation).
- Instructions to answer with one line per check: `PASS/FAIL scene check -
  what was seen`, plus the screenshot paths of every FAIL.

Each inspector uses the chrome-devtools MCP tools (`new_page`,
`evaluate_script`, `take_screenshot`, `close_page`) on its OWN page, and
closes it when done. Keep to at most 3 pages at once: they share one GPU.

## Page recipe (every inspector, every page)

Open `http://127.0.0.1:<port>/estudio/mapa?depurar`, then IMMEDIATELY run,
before pressing anything (mutes Web Audio and media; never test unmuted):

```js
if (!window.__muted) {
  window.__muted = true;
  const AC = window.AudioContext;
  window.AudioContext = class extends AC { constructor(...a) { super(...a);
    const g = this.createGain(); g.gain.value = 0; g.connect(super.destination);
    Object.defineProperty(this, "destination", { get: () => g, configurable: true }); } };
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (...a) { this.muted = true; return play.apply(this, a); };
}
```

(The guard matters: run twice without it, the second wrap throws «Cannot
redefine property: destination» when the map makes its sound, and the page
shows «This page couldn't load». That is the snippet, not the map.)

Wait for `window.mapa` (poll up to 40 s). Then per scene:
- `window.mapa.setYear(year)`, wait ~2 s.
- Place the camera: either `window.mapa.scene.flyTo(["<place id>"], { distance })`
  or set `debug().controls.target` + `debug().camera.position` +
  `controls.update()` by hand. 1 world unit = 10 km; METER = 0.0001.
- Wait 10-25 s for tiles and towns (this PC is slow; the fps meter being
  low during streaming is NOT a finding), then screenshot (jpeg, quality
  ~60) and judge. When a town seems missing, first check
  `debug().towns.workStats().log` - it may still be building, and the
  place marker can sit a few hundred metres off the town's footprint.
- Gates of a town: `debug().towns.wall("<id>")?.gates` gives world
  `{x, z, out}` - put the camera at `gate + out * 0.008`, y about
  `gate.y + 0.004`, target the gate.
- Weather: `window.mapa.weather.setWeatherMode("snow"|"storm"|"clear"|...)`.
- `Esc` closes the story overlay - never send it while driving a story.

## The checklist

Walled towns (at least THREE of: jerusalen at -1070, -700 or 30, jerico at
-1480 (in ruins from -1473), siquem at -1070, ninive at -700, babilonia at
-539; `debug().towns.paintable()` lists the ones standing):

- **town-overview** (whole town in frame, camera ~1-2x the town's width
  away): streets plainly visible as pale lanes with the houses along them,
  without having to look for them; every highway goes round the walls, none
  crosses them; no stub ending beside a wall or a gate; walls unbroken; no house inside another or
  floating; no terrain poking through the town ground.
- **gate** (just outside a gate, looking in): the painted road goes
  INTO the gate passage, straight out of the gate for ~35 m, and meets the
  way round the town or the highway;
  no z-fighting on the road; gate model sits in a wall gap.
- **street-level** (inside the town, distance ~0.01): streets flush with
  the ground (no floating, no z-stripes); people stand ON streets and
  ground; no buried or floating props.

Ways up close (street level, distance ~0.01, by a road out of a gate and
inside a town; one paved road too, e.g. a Roman road after its `pavedFrom`
in roads.json):
- a road's shadow side: where a house, tree or wall shades it, the road
  darkens exactly as the ground beside it does (an unlit road stays bright:
  FAIL); at dusk it dims with the land;
- dirt roads show two wheel ruts and loose stones at the edges, paved ones
  flags with joints and a kerb; earth streets trodden, paved streets
  flagged;
- no seam where the close-up ground fades out (zoom from 0.01 to 0.1
  slowly): the way keeps its colour and width.

Roads (around jerico or jerusalen, distance ~0.3-0.8): painted on the
terrain at every zoom step while zooming in (no popping to floating
geometry), reaching gates, not ending blind, not crossing water.

Weather (one walled town):
- **snow** (`setWeatherMode("snow")`): ground, streets AND roofs whiten
  together; nothing reads as missing texture; dark ribbons = FAIL.
- **storm**: no whiteout of the whole frame at town distance.
- **clear, far atlas view** (camera y > 50): seas deep blue, no white
  cumulus confetti on land, snow only on high mountains.

Sanity everywhere: no WebGPU errors in the console
(`list_console_messages` filtered to errors; "pipeline creation failed"
or "Binding doesn't exist" = FAIL even if the frame looks right), and no
page errors.

## Judging

- Ground that is one flat colour matching the sky is a HOLE, not snow or
  fog: foundations seen hanging below their houses, or trees in the air,
  prove it. Check `terrainAt` and `hidden` there.
- When the owner reports something, reproduce it at their camera and year
  before naming a cause, and show the same view after the fix.
- Compare against intent, not pixels: the checklist says what SHOULD be
  true; a screenshot that leaves it ambiguous needs a closer camera, not
  a guess.
- 5-15 fps during tile streaming on the Windows PC is normal; judge looks,
  not speed. Speed questions go to `npm run bench:mapa` (map-test skill).
- Every FAIL needs: the screenshot path, the camera (target + position +
  year + weather), and one sentence of what is wrong, so the fix can be
  verified at the same spot.
