// The Bible map's benchmark scenarios (scripts/bench-map.mjs).
//
// Each runs in its own fresh tab for each renderer. `setup` is the body of an
// async function run in the page once `window.mapa` is there (B is the
// page-side helper, see bench-map.mjs PAGE); then the page is warmed up for
// `warm` seconds and measured for `secs`, orbiting at 12° a second about the
// point the camera looks at, unless `motion` says otherwise. `kind:
// "switch"` scenarios measure a change instead (the year switch).
//
// Distances are world units: 1 = 10 km.
export const SCENARIOS = [
  {
    id: "jerusalen-1km",
    label: "Jerusalén 30 E.C., 1 km",
    setup: `await B.go(30, "jerusalen", 0.1);`,
  },
  {
    // From here a town is drawn whole from its far pictures (past 2.5 km it stood empty till 2026-12-31).
    id: "jerusalen-6km",
    label: "Jerusalén 30 E.C., 6 km",
    setup: `await B.go(30, "jerusalen", 0.6);`,
  },
  {
    id: "babilonia-6km",
    label: "Babilonia 539 a.E.C., 6 km",
    setup: `await B.go(-539, "babilonia", 0.6);`,
  },
  {
    id: "jerusalen-calle",
    label: "Jerusalén 30 E.C., street level",
    // 40 m from the point looked at, 8 m up (the ground keeps the camera above it).
    setup: `await B.go(30, "jerusalen", 0.1); await B.pose(0.004, 0.0008);`,
  },
  {
    // A hill town: terraces, stairs and paths on every slope.
    id: "raba-calle",
    label: "Rabá 30 E.C., street level",
    setup: `await B.go(30, "raba", 0.1); await B.pose(0.004, 0.0008);`,
  },
  {
    id: "mediterraneo",
    label: "Mediterranean overview",
    setup: `await B.go(30, "jerusalen", 60);`,
  },
  {
    id: "jerusalen-1000-patios",
    label: "Jerusalén 1000 a.E.C., the courts from 250 m",
    setup: `await B.go(-1000, "jerusalen", 0.025);`,
  },
  {
    id: "babilonia-539",
    label: "Babilonia 539 a.E.C., 1 km",
    setup: `await B.go(-539, "babilonia", 0.1);`,
  },
  {
    // The biggest town of all, houses wall to wall from edge to edge of the view.
    id: "babilonia-539-calles",
    label: "Babilonia 539 a.E.C., its houses from 300 m",
    setup: `await B.go(-539, "babilonia", 0.03); const { controls, camera, groundAt } = mapa.scene.debug(); const t = controls.target; const x = t.x + 0.055, z = t.z + 0.035, y = groundAt(x, z); const by = [camera.position.x - t.x, camera.position.y - t.y, camera.position.z - t.z]; t.set(x, y, z); camera.position.set(x + by[0], y + by[1], z + by[2]); controls.update(); await B.sleep(1500);`,
  },
  {
    // Blocks under tiles, each with its rows of windows (cities.ts "tiled"). (The camera set by hand: the flight there had not ended.)
    id: "roma-60-calles",
    label: "Roma 60 E.C., its blocks from 300 m",
    setup: `await B.go(60, "roma", 0.03); const { controls, camera, groundAt } = mapa.scene.debug(); const { x, z } = controls.target; const y = groundAt(x, z); controls.target.set(x, y, z); camera.position.set(x, y + 0.0155, z + 0.0257); controls.update(); await B.sleep(1500);`,
  },
  {
    id: "menfis-1500-calles",
    label: "Menfis 1500 a.E.C., its houses from 300 m",
    setup: `await B.go(-1500, "menfis", 0.03); const { controls, camera, groundAt } = mapa.scene.debug(); const { x, z } = controls.target; const y = groundAt(x, z); controls.target.set(x, y, z); camera.position.set(x, y + 0.0155, z + 0.0257); controls.update(); await B.sleep(1500);`,
  },
  {
    id: "tormenta",
    label: "Storm over Jerusalén 30 E.C., 1 km",
    setup: `await B.go(30, "jerusalen", 0.1); mapa.weather.setWeatherMode("storm");`,
  },
  {
    // Package 5: the gated effects at work (glow on the sun, light shafts, the golden grade).
    id: "ocaso",
    label: "Jerusalén 30 E.C. at sunset, 1 km, facing the sun (still)",
    motion: "still",
    // The camera put across the target from the sun (the key light), the sun low in the view.
    setup: `await B.go(30, "jerusalen", 0.1); mapa.scene.setTime(17.4, false); await B.sleep(1000); const { scene, camera, controls } = mapa.scene.debug(); let L = null; scene.traverse((o) => { if (o.isDirectionalLight && (!L || o.intensity > L.intensity)) L = o; }); const t = controls.target; const dx = L.position.x - L.target.position.x, dz = L.position.z - L.target.position.z, n = Math.hypot(dx, dz) || 1; camera.position.set(t.x - (dx / n) * 0.09, t.y + 0.02, t.z - (dz / n) * 0.09); controls.update(); await B.sleep(1500);`,
  },
  {
    // Package 5: night (glow on lamps and fires, the night grade).
    id: "noche",
    label: "Jerusalén 30 E.C. at night, 1 km",
    setup: `await B.go(30, "jerusalen", 0.1); mapa.scene.setTime(22, false); await B.sleep(1500);`,
  },
  {
    // Row 48: the Mar de Galilea at sunset, orbiting Capernaúm 1.2 km out
    // and 300 m up (the controls lift it a little), starting over the water
    // toward the lake's middle (the water's mirror runs only under 35° and
    // while the camera is over the water: before, 500 m east along the shore
    // at 35.0°, it never ran here), the probes' warm light off the slopes.
    id: "galilea",
    label: "Mar de Galilea 30 E.C. at sunset, over the lake",
    setup: `await B.go(30, "capernaum", 0.3); mapa.scene.setTime(17.4, false); await B.sleep(1000); const D = mapa.scene.debug(); const t = D.controls.target; const [lx, lz] = D.project(32.83, 35.59); const k = 0.12 / Math.hypot(lx - t.x, lz - t.z); D.camera.position.set(t.x + (lx - t.x) * k, t.y + 0.03, t.z + (lz - t.z) * k); D.controls.update(); await B.sleep(1500);`,
  },
  {
    // Row 48: the Wadi Qelt's gorge by Jericó, mid-morning (sky visibility, probes).
    id: "wadi-qelt",
    label: "Jericó and the Wadi Qelt 30 E.C., 1 km, 10:00",
    setup: `await B.go(30, "jerico", 0.1); mapa.scene.setTime(10, false); await B.sleep(1500);`,
  },
  {
    // Row 48: time flowing (a day in three minutes), at the street: the probes recomputed as the sun moves.
    id: "hora",
    label: "Jerusalén 30 E.C., street level, time flowing from 9:00",
    setup: `await B.go(30, "jerusalen", 0.1); await B.pose(0.004, 0.0008); mapa.scene.setTime(9, true); await B.sleep(1000);`,
  },
  {
    id: "historia",
    label: "A story step playing (Babilonia 539, step 3)",
    // The story's own shots move the camera.
    motion: "still",
    setup: `mapa.chooseJourney("babilonia-539"); await B.sleep(6000); await B.fresh(); mapa.goToStep(2); await B.sleep(2000);`,
  },
  {
    id: "cambio-de-año",
    label: "Year switch -1000 → 30 (freeze), then -1943, -1000, 30, -539, 50 in rounds (leaks)",
    kind: "switch",
    setup: `await B.go(-1000, "jerusalen", 0.1); await B.sleep(8000);`,
  },
  {
    id: "arrastre",
    label: "Timeline dragged through 10 years in 2 s at Jerusalén 1 km (peak memory)",
    kind: "scrub",
    setup: `await B.go(30, "jerusalen", 0.1); await B.sleep(8000);`,
  },
];
