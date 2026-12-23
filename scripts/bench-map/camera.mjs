// The page's side of going somewhere and standing there, shared by the bench
// and the perf tools (each splices this source into its own window.B). Each
// had its own copy once: the bench's was fixed (d545416) and the others went
// on taking their pictures and timings from a height that depended on luck.
export const CAMERA = `
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const d = () => mapa.scene.debug();
  const go = async (year, place, distance) => {
    mapa.setYear(year);
    await sleep(3000);
    mapa.scene.flyTo([place], { distance });
    await sleep(4000);
    await rest();
  };
  // The flight may still be going (it follows the relief as it settles),
  // and a pose set meanwhile is flown away from: wait until the camera
  // rests, a minute at most (15 s was too short on a busy PC). True if it did.
  const rest = async () => {
    const { camera, controls } = d();
    let last = "";
    for (let i = 0, still = 0; i < 120; i++) {
      await sleep(500);
      const now = [...camera.position.toArray(), ...controls.target.toArray()].map((v) => v.toFixed(6)).join();
      still = now === last ? still + 1 : 0;
      last = now;
      if (still === 3) return true;
    }
    return false;
  };
  // The heights the camera is held above (scene.ts keepToGround), in metres,
  // under the target and under the camera: the ground and the town's
  // platforms. A town not built yet has none.
  const heights = () => {
    const { camera, controls, groundAt, towns } = d();
    return [controls.target, camera.position].flatMap((p) => [groundAt?.(p.x, p.z), towns?.surfaceAt?.(p.x, p.z)]).map((h) => (Number.isFinite(h) ? Math.round(h * 100000) / 10 : null));
  };
  const put = (dx, dy, dz) => {
    const { camera, controls, groundAt } = d();
    const t = controls.target;
    // From the ground as drawn now, not from where the flight left the
    // target: that height depended on how far the relief had settled, and
    // two builds were measured 90 m and 280 m up (2026-12-23).
    if (groundAt) t.y = groundAt(t.x, t.z);
    camera.position.set(t.x + dx, t.y + dy, t.z + dz);
    controls.update();
  };
  // The camera this far from the target, once what it stands on has come to
  // rest. Set only once, its distance depended on the PC's load: a town that
  // came in after it lifted the camera onto its platforms (at Jerusalén
  // first 116 m too high, then lower), and the camera never came down again:
  // it rested 126 m from its target, not 68 m (2026-12-23). So: posed (the
  // tiles of the view are asked for from there), and posed again on the
  // settled map until the heights under it stay the same. After 'limit' ms it
  // goes on as it is. 'posed' says which, and where the camera rests.
  let posed = null;
  const pose = async (dx, dy, dz = 0, limit = window.__poseLimit ?? 120000) => {
    const t0 = performance.now();
    const left = () => Math.max(0, limit - (performance.now() - t0));
    put(dx, dy, dz);
    let settled = false, times = 1, was = [], now = [];
    while (!settled && left() > 0) {
      await sleep(1000);
      if (!(await window.__settle(2000, left())).settled) break;
      put(dx, dy, dz);
      times++;
      was = heights();
      await sleep(1000);
      const still = await window.__settle(2000, left());
      now = heights();
      settled = still.settled && now.join() === was.join();
    }
    const { camera, controls } = d();
    posed = { settled, ms: Math.round(performance.now() - t0), times, camDistM: Math.round(camera.position.distanceTo(controls.target) * 10000), heightsM: now.length ? now : heights() };
    return posed;
  };
`;
