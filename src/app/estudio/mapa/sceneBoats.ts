// Fishing boats on the Mar de Galilea (Lucas 5:2) and ships at anchor
// off the coast. The inspector and model placement share one instance list.
import * as THREE from "three";
import type { Place } from "./atlas.mjs";
import type { ModelInstance } from "./models";
import type { PreparedScene } from "./sceneStartup";
import { METER } from "./units";
import { floatShip, LAKE_RAISE, rideHeight } from "./water";
import { sailSet } from "./weather";

export function createSceneBoats(
  places: Place[],
  terrain: Pick<PreparedScene["terrain"], "project" | "yRift">,
  isWaterAt: (lat: number, lon: number) => boolean,
  relief: () => number,
) {
  type Boat = { inst: ModelInstance; home: [number, number]; r: number; phase: number; speed: number; lake: boolean };
  const boats: Boat[] = [];
  let seed = 99;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // Off Capernaúm, Betsaida, Magdala and Tiberíades.
  const lakeSpots: [number, number][] = [
    [32.875, 35.578],
    [32.868, 35.62],
    [32.835, 35.525],
    [32.8, 35.545],
    [32.84, 35.59],
    [32.81, 35.6],
  ];
  for (const [la, lo] of lakeSpots)
    for (let k = 0; k < 2; k++) {
      const lat = la + (rnd() - 0.5) * 0.01;
      const lon = lo + (rnd() - 0.5) * 0.01;
      if (!isWaterAt(lat, lon)) continue;
      const [x, z] = terrain.project(lat, lon);
      boats.push({ inst: { model: "fishing-boat", position: new THREE.Vector3(x, 0, z), yaw: rnd() * 6.28, scale: 1, dynamic: true }, home: [x, z], r: (60 + rnd() * 120) * METER, phase: rnd() * 6.28, speed: 0.01 + rnd() * 0.015, lake: true });
    }
  // Ships at anchor off the ports (a little out to sea).
  for (const id of ["tiro", "sidon", "cesarea"]) {
    const p = places.find((q) => q.id === id);
    if (!p) continue;
    for (let k = 0; k < 3; k++) {
      const lat = p.lat + (rnd() - 0.5) * 0.012;
      const lon = p.lon - 0.012 - rnd() * 0.015;
      if (!isWaterAt(lat, lon)) continue;
      const [x, z] = terrain.project(lat, lon);
      boats.push({ inst: { model: "merchant-ship", position: new THREE.Vector3(x, 0, z), yaw: rnd() * 6.28, scale: 1, dynamic: true }, home: [x, z], r: 4 * METER, phase: rnd() * 6.28, speed: 0.004, lake: false });
    }
  }

  let sailedAt = 0;
  const moveBoats = (seconds: number) => {
    // The lake's surface, at its own level below the sea.
    const lakeY = terrain.yRift(-212) * relief();
    for (const b of boats) {
      const a = b.phase + seconds * b.speed;
      const x = b.home[0] + Math.cos(a) * b.r;
      const z = b.home[1] + Math.sin(a) * b.r * 0.6;
      // Heading along the way it drifts.
      b.inst.yaw = Math.atan2(-Math.sin(a) * b.r, Math.cos(a) * b.r * 0.6);
      // The sail hoisted or taken in over some three seconds, as the way it goes meets the wind.
      if (b.lake) {
        const want = sailSet(b.inst.yaw, (Math.hypot(Math.sin(a), Math.cos(a) * 0.6) * b.r * b.speed) / METER);
        const now = b.inst.sail ?? want;
        const step = Math.min(0.1, Math.max(0, seconds - sailedAt)) / 3;
        b.inst.sail = now + Math.max(-step, Math.min(step, want - now));
      }
      // The fishing boats ride over the waves. The ships sit deeper.
      if (b.lake) b.inst.position.set(x, lakeY + LAKE_RAISE + rideHeight(seconds, b.phase) * METER, z);
      else floatShip(b.inst, x, z);
    }
    sailedAt = seconds;
  };
  moveBoats(0);
  return { instances: boats.map((boat) => boat.inst), update: moveBoats };
}
