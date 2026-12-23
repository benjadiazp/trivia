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
  // rests, 15 s at most.
  const rest = async () => {
    const { camera, controls } = d();
    let last = "";
    for (let i = 0, still = 0; i < 30 && still < 3; i++) {
      await sleep(500);
      const now = [...camera.position.toArray(), ...controls.target.toArray()].map((v) => v.toFixed(6)).join();
      still = now === last ? still + 1 : 0;
      last = now;
    }
  };
  const pose = (dx, dy, dz = 0) => {
    const { camera, controls, groundAt } = d();
    const t = controls.target;
    // From the ground as drawn now, not from where the flight left the
    // target: that height depended on how far the relief had settled, and
    // two builds were measured 90 m and 280 m up (2026-12-23).
    if (groundAt) t.y = groundAt(t.x, t.z);
    camera.position.set(t.x + dx, t.y + dy, t.z + dz);
    controls.update();
  };
`;
