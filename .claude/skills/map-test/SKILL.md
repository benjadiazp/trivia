---
name: map-test
description: Check a change to the Bible map in the browser - build, serve on port 3001, open ?depurar, move the camera by script, read the profiler, take screenshots. Use after any change to src/app/estudio/mapa.
---

# Testing the Bible map

The map is made for an M5 MacBook and M4 iPads. Never test on the owner's
`localhost:3000`, never change their localStorage, keep audio muted.

1. `npx tsc --noEmit && npx eslint src/app/estudio/mapa && npm run check:mapa`
2. `npm run build`, then `npx next start -p 3001` in the background
   (stop any earlier one: `pkill -f "next start -p 3001"`).
3. Open your own tab at `http://localhost:3001/estudio/mapa?depurar`.
   First mute media in the page:
   `HTMLMediaElement.prototype.play` wrapped to set `muted = true`.
   That is not enough: the music and sound effects play through Web Audio
   (score.ts, sfx.ts), which still sound. Also, before anything plays, wrap
   `AudioContext` so every context's output is silenced:
   `const AC = window.AudioContext; window.AudioContext = class extends AC { constructor(...a) { super(...a); const g = this.createGain(); g.gain.value = 0; g.connect(super.destination); Object.defineProperty(this, "destination", { get: () => g }); } };`
   (run it right after navigating, before pressing play). Muted clips
   still fire their play calls, so log those to check the narrator rather
   than listening.
4. `window.mapa` (only with `?depurar`):
   - `setYear(y)`, `seek(t)` (a story step frozen at second t);
   - `scene.flyTo(["jerusalen"], { distance: 0.05 })` (world units: 1 = 10 km);
   - `scene.debug()`: `camera`, `controls`, `renderer`, `towns`
     (`people(id)` lists a town's crowd), `groundAt(x, z)`, `streams`.
   Put the camera by hand: `controls.target.set(...)`,
   `camera.position.set(...)`, `controls.update()`; wait a few seconds for
   tiles and towns before a screenshot.
5. The profiler panel (top right) gives fps, GPU time, size, draw calls,
   triangles and CPU time per part of the frame. Aim for 60 fps on the
   Mac; dynamic resolution lowers the size when the GPU is short.
6. Close your tab and stop the 3001 server at the end.
