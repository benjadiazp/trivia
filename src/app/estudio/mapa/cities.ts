// The cities as small 3D towns, like the map of a strategy game: from afar a
// cluster of roofs inside its wall, up close its houses, towers and main
// building. Each is built from simple shapes in the style of its land and
// age, following the JW illustrations studied for the map (see
// plans/estudio.md): flat-roofed stone houses in Canaan and Israel (study
// edition, "Una casa del siglo primero"), mud brick and domed granaries in
// Egypt (lfb lessons 15 and 17), brick and a stepped tower in Mesopotamia
// (Babel in lfb lesson 7 and "Seamos valientes"), white walls and tiled roofs
// in the Greek and Roman cities of Pablo's journeys. No idols or pagan
// statues: places are told by their architecture.
//
// Sizes are symbolic (a house is drawn some 200 m wide), so a town can be
// seen from the height a journey's step is shown at.
import * as THREE from "three";
import { existsAt, type Place } from "./atlas.mjs";

type Style = "levant" | "egypt" | "mesopotamia" | "classical";

// Cities of the Greek and Roman world (Pablo's journeys).
const CLASSICAL = new Set([
  "tarso", "antioquia", "seleucia", "salamina", "pafos", "perga", "antioquia-pisidia", "iconio", "listra", "derbe", "atalia", "troas",
  "neapolis", "filipos", "tesalonica", "berea", "atenas", "corinto", "efeso", "mileto", "mira", "siracusa", "regio", "puteoli", "roma", "cesarea",
]);
const MESOPOTAMIA = new Set(["ur", "haran", "babilonia"]);
const EGYPT = new Set(["rameses"]);
// The great cities, drawn larger.
const LARGE = new Set(["babilonia", "jerusalen", "roma", "ur", "efeso", "antioquia", "corinto", "atenas", "damasco", "tiro", "sidon", "rameses"]);
const MEDIUM = new Set(["hebron", "siquem", "jerico", "haran", "tarso", "tesalonica", "filipos", "cesarea", "beer-seba", "betel", "capernaum", "nazaret", "mileto", "pafos", "salamina", "siracusa", "puteoli"]);

const styleOf = (id: string): Style => (CLASSICAL.has(id) ? "classical" : MESOPOTAMIA.has(id) ? "mesopotamia" : EGYPT.has(id) ? "egypt" : "levant");

const PALETTE: Record<Style, { walls: string[]; roof?: string[]; wall: string; tower: string }> = {
  levant: { walls: ["#d9c9a6", "#cdb994", "#c2ab82", "#e3d6b8"], wall: "#b9a47c", tower: "#a8926a" },
  egypt: { walls: ["#c9ab78", "#e6dcc4", "#bf9e6c", "#d8c49b"], wall: "#b7955f", tower: "#a8865a" },
  mesopotamia: { walls: ["#c59c6a", "#b88d5c", "#d2ad7d", "#a97f52"], wall: "#a77b4e", tower: "#96703f" },
  classical: { walls: ["#efeadf", "#e6dfcf", "#f3efe6", "#ddd4c2"], roof: ["#b5532e", "#a6482a", "#c0613a"], wall: "#cfc6b2", tower: "#bfb6a0" },
};

/** A small random generator, so each city is always built the same way. */
const seeded = (text: string) => {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296;
};

type Instance = { part: string; x: number; z: number; y: number; w: number; h: number; d: number; yaw: number; color: string };
/** A city's buildings, and its wall drawn as segments (so a story can bring them down). */
export type CityModel = {
  place: Place;
  center: THREE.Vector3;
  radius: number;
  instances: Instance[];
  wall: Instance[];
  /** Jericó: Rahab's house, built into the wall (Josué 2:15): which wall
   * pieces carry it, where its window is and which way it looks (out of the city). */
  rahab?: { pieces: number[]; window: THREE.Vector3; outward: THREE.Vector3 };
};

export type CityContext = {
  scene: THREE.Scene;
  project: (lat: number, lon: number) => [number, number];
  /** Height of the ground at a world position. */
  groundAt: (x: number, z: number) => number;
};

// One shape per part, 1 unit in size, standing on the ground.
const SHAPES: Record<string, () => THREE.BufferGeometry> = {
  box: () => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
  // A pitched tiled roof (classical houses): a prism along x.
  roof: () => new THREE.CylinderGeometry(0.62, 0.62, 1, 3, 1).rotateZ(Math.PI / 2).scale(1, 0.55, 1).translate(0, 0.27, 0),
  dome: () => new THREE.SphereGeometry(0.5, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2),
  column: () => new THREE.CylinderGeometry(0.5, 0.5, 1, 8).translate(0, 0.5, 0),
  // A pyramid: four sides.
  pyramid: () => new THREE.ConeGeometry(0.71, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0),
};

export function buildCity(place: Place, ctx: CityContext, year: number): CityModel {
  const style = styleOf(place.id);
  const random = seeded(place.id);
  const [cx, cz] = ctx.project(place.lat, place.lon);
  const size = LARGE.has(place.id) ? 1 : MEDIUM.has(place.id) ? 0.7 : 0.5;
  const radius = 0.24 * size + 0.06;
  const pal = PALETTE[style];
  const pick = <T>(list: T[]) => list[Math.floor(random() * list.length)];
  const instances: Instance[] = [];
  const wall: Instance[] = [];
  const at = (x: number, z: number) => ctx.groundAt(cx + x, cz + z);
  const add = (i: Omit<Instance, "y"> & { y?: number }, list = instances) => list.push({ ...i, x: cx + i.x, z: cz + i.z, y: i.y ?? at(i.x, i.z) });

  // The main building in the middle, by land and age.
  let core = 0;
  if (place.id === "jerusalen") core = jerusalemTemple(year, add);
  else if (place.id === "babilonia" || place.id === "ur") {
    // A stepped brick tower (Babel in lfb lesson 7; Babylon's in "Seamos
    // valientes"): plain, with no shrine on top.
    const tiers = place.id === "babilonia" ? 6 : 3;
    let w = place.id === "babilonia" ? 0.16 : 0.13;
    let y = at(0, 0);
    for (let t = 0; t < tiers; t++) {
      const h = 0.03;
      add({ part: "box", x: 0, z: 0, y, w, h, d: w, yaw: 0, color: t % 2 ? "#e3d3b0" : "#d6c19a" });
      y += h;
      w *= 0.78;
    }
    // The stairway up the front.
    add({ part: "box", x: 0, z: 0.1, y: at(0, 0), w: 0.03, h: 0.05, d: 0.08, yaw: 0, color: "#cdb68f" });
    core = 0.1;
  } else if (style === "classical") {
    // A square with colonnades (a forum or agora), as in Pablo's cities.
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      add({ part: "column", x: Math.cos(a) * 0.06, z: Math.sin(a) * 0.06, w: 0.008, h: 0.035, d: 0.008, yaw: 0, color: "#f4f0e6" });
    }
    add({ part: "box", x: 0, z: -0.085, w: 0.12, h: 0.045, d: 0.035, yaw: 0, color: "#ece6d8" });
    add({ part: "roof", x: 0, z: -0.085, y: at(0, -0.085) + 0.045, w: 0.12, h: 0.025, d: 0.04, yaw: 0, color: "#b5532e" });
    core = 0.08;
    if (place.id === "efeso") {
      // The theater (Hechos 19:29): a half-ring of seats in the hillside.
      for (let r = 0; r < 4; r++)
        for (let i = 0; i <= 8; i++) {
          const a = Math.PI * (i / 8);
          const rr = 0.05 + r * 0.012;
          add({ part: "box", x: 0.16 + Math.cos(a) * rr, z: 0.1 + Math.sin(a) * rr, y: at(0.16, 0.1) + r * 0.006, w: 0.018, h: 0.006, d: 0.01, yaw: -a, color: "#e9e3d4" });
        }
    }
  } else if (style === "egypt") {
    // Domed granaries (lfb lesson 15).
    for (let i = 0; i < 6; i++) add({ part: "dome", x: -0.06 + (i % 3) * 0.04, z: -0.05 + Math.floor(i / 3) * 0.04, w: 0.035, h: 0.04, d: 0.035, yaw: 0, color: "#c8ab7c" });
    core = 0.07;
  }

  // Houses: a crowd of flat-roofed boxes (or tiled roofs in the classical
  // cities), denser toward the middle.
  const houses = Math.round(70 * size * size + 14);
  for (let i = 0, tries = 0; i < houses && tries < houses * 8; tries++) {
    const r = core + Math.sqrt(random()) * (radius * 0.9 - core);
    const a = random() * Math.PI * 2;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const w = 0.018 + random() * 0.016;
    const d = 0.016 + random() * 0.014;
    const h = (style === "classical" ? 0.016 : 0.012) + random() * 0.01 + (r < radius * 0.4 ? 0.006 : 0);
    const yaw = Math.round(random() * 4) * (Math.PI / 2) + (random() - 0.5) * 0.3;
    add({ part: "box", x, z, w, h, d, yaw, color: pick(pal.walls) });
    if (pal.roof) add({ part: "roof", x, z, y: at(x, z) + h, w: w * 1.05, h: 0.012, d: d * 1.1, yaw, color: pick(pal.roof) });
    i++;
  }

  // The city wall with towers (not in Egypt's open towns, nor in a city whose
  // walls were down at the time).
  const walled = style !== "egypt" && wallsStand(place.id, year);
  let rahab: CityModel["rahab"];
  if (walled) {
    const segments = Math.round(20 + size * 16);
    // Rahab's house stood on Jericó's wall, its window looking out of the
    // city (Josué 2:15; lfb lesson 30). Which side isn't known: the west,
    // toward the hills where the spies hid (2:16).
    const rahabAt = place.id === "jerico" ? Math.round(segments * 0.5) : -1;
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      // A little irregular, following the hill.
      const r0 = radius * (1 + Math.sin(a0 * 3 + size) * 0.06);
      const r1 = radius * (1 + Math.sin(a1 * 3 + size) * 0.06);
      const x0 = Math.cos(a0) * r0;
      const z0 = Math.sin(a0) * r0;
      const x1 = Math.cos(a1) * r1;
      const z1 = Math.sin(a1) * r1;
      const len = Math.hypot(x1 - x0, z1 - z0);
      const mx = (x0 + x1) / 2;
      const mz = (z0 + z1) / 2;
      const yawW = -Math.atan2(z1 - z0, x1 - x0);
      if (i === rahabAt) {
        // A taller stretch of mud-brick wall with the house on it, a small
        // window high on the outside face.
        const first = wall.length;
        add({ part: "box", x: mx, z: mz, w: len * 1.02, h: 0.034, d: 0.016, yaw: yawW, color: "#b0805c" }, wall);
        add({ part: "box", x: mx * 0.97, z: mz * 0.97, y: at(mx, mz) + 0.034, w: len * 0.7, h: 0.02, d: 0.022, yaw: yawW, color: "#c9a27a" }, wall);
        const out = new THREE.Vector3(mx, 0, mz).normalize();
        add({ part: "box", x: mx + out.x * 0.0085, z: mz + out.z * 0.0085, y: at(mx, mz) + 0.038, w: 0.006, h: 0.007, d: 0.002, yaw: yawW, color: "#2a1d14" }, wall);
        rahab = {
          pieces: [first, first + 1, first + 2],
          window: new THREE.Vector3(cx + mx + out.x * 0.0095, at(mx, mz) + 0.038, cz + mz + out.z * 0.0095),
          outward: out,
        };
        continue;
      }
      add({ part: "box", x: mx, z: mz, w: len * 1.02, h: 0.028, d: 0.012, yaw: yawW, color: pal.wall }, wall);
      if (i % 3 === 0) add({ part: "box", x: x0, z: z0, w: 0.026, h: 0.042, d: 0.026, yaw: -a0, color: pal.tower }, wall);
    }
  }
  return { place, center: new THREE.Vector3(cx, at(0, 0), cz), radius, instances, wall, rahab };
}

/** Whether a city's walls stood in a year. */
function wallsStand(id: string, year: number) {
  // Jericó's walls fell in 1473 a.E.C. (Josué 6:20); Hiel rebuilt the city in
  // Acab's days (1 Reyes 16:34), some 940 a.E.C.
  // (They stand through 1473 itself: the story brings them down.)
  if (id === "jerico") return year <= -1473 || year >= -940;
  // Jerusalén's walls were torn down in 607 a.E.C. (2 Reyes 25:10) and
  // rebuilt under Nehemías in 455 a.E.C. (Nehemías 6:15), down again in 70 E.C.
  if (id === "jerusalen") return year < -607 || (year >= -455 && year < 70);
  return true;
}

/**
 * Jerusalén's temple, by age: Salomón's (finished 1027 a.E.C., burned 607 a.E.C.)
 * as the TNM's appendix B8 shows it; the one rebuilt in 515 a.E.C.; and, in
 * Jesús's day, Herodes' great platform with its colonnades (study edition,
 * "Pórtico de Salomón"). Returns how much of the middle it takes.
 */
function jerusalemTemple(year: number, add: (i: Omit<Instance, "y"> & { y?: number }) => void) {
  // The temple faces east (+x on the map).
  if (year >= -1027 && year < -607) {
    const L = 0.09;
    const W = L / 3;
    // Courtyard and its wall.
    add({ part: "box", x: 0.01, z: 0, w: 0.17, h: 0.004, d: 0.11, yaw: 0, color: "#e9e2d2" });
    for (const [x, z, w, d] of [[0.01, 0.055, 0.17, 0.006], [0.01, -0.055, 0.17, 0.006], [-0.075, 0, 0.006, 0.11], [0.095, 0, 0.006, 0.11]] as const)
      add({ part: "box", x, z, w, h: 0.012, d, yaw: 0, color: "#d8cfbb" });
    // The house: the tall middle, the side chambers, the porch to the east.
    add({ part: "box", x: -0.015, z: 0, w: L * 0.85, h: 0.06, d: W * 0.7, yaw: 0, color: "#ede6d8" });
    add({ part: "box", x: -0.017, z: 0, w: L * 0.92, h: 0.042, d: W * 1.25, yaw: 0, color: "#e4dccb" });
    add({ part: "box", x: 0.032, z: 0, w: L / 6, h: 0.045, d: W, yaw: 0, color: "#efe9dc" });
    // Jaquín and Boaz, copper pillars by the steps.
    for (const z of [-0.011, 0.011]) add({ part: "column", x: 0.044, z, w: 0.006, h: 0.04, d: 0.006, yaw: 0, color: "#c46a36" });
    // The copper altar, east of the porch.
    add({ part: "box", x: 0.07, z: 0, w: 0.018, h: 0.012, d: 0.018, yaw: 0, color: "#b8643a" });
    return 0.12;
  }
  if (year >= -515 && year < -18) {
    add({ part: "box", x: 0, z: 0, w: 0.16, h: 0.004, d: 0.1, yaw: 0, color: "#e6dfcf" });
    add({ part: "box", x: -0.01, z: 0, w: 0.08, h: 0.05, d: 0.03, yaw: 0, color: "#ebe4d4" });
    add({ part: "box", x: 0.03, z: 0, w: 0.014, h: 0.055, d: 0.04, yaw: 0, color: "#efe9dc" });
    return 0.11;
  }
  if (year >= -18 && year < 70) {
    // Herodes' platform: high plain walls, colonnades on top, the Royal
    // Stoa along the south, the inner courts and the white temple with its
    // gold front.
    const W = 0.2;
    const D = 0.3;
    add({ part: "box", x: 0, z: 0, w: W, h: 0.03, d: D, yaw: 0, color: "#ddd6c6" });
    add({ part: "box", x: 0, z: D / 2 - 0.012, y: undefined, w: W, h: 0.05, d: 0.022, yaw: 0, color: "#e8e1d2" });
    for (const [x, z, w, d] of [[0, -D / 2 + 0.006, W, 0.012], [-W / 2 + 0.006, 0, 0.012, D], [W / 2 - 0.006, 0, 0.012, D]] as const)
      add({ part: "box", x, z, w, h: 0.042, d, yaw: 0, color: "#e3dccc" });
    add({ part: "box", x: 0, z: -0.02, w: 0.1, h: 0.04, d: 0.08, yaw: 0, color: "#ece6d9" });
    add({ part: "box", x: -0.01, z: -0.02, w: 0.05, h: 0.08, d: 0.03, yaw: 0, color: "#f4f1ea" });
    add({ part: "box", x: 0.016, z: -0.02, w: 0.004, h: 0.08, d: 0.032, yaw: 0, color: "#d9b44a" });
    return 0.19;
  }
  return 0;
}

/** All the cities, drawn many at once; updated when the year changes. */
export function createCities(ctx: CityContext, places: Place[]) {
  const group = new THREE.Group();
  ctx.scene.add(group);
  const meshes = new Map<string, THREE.InstancedMesh>();
  const material = new THREE.MeshLambertMaterial({ color: "#ffffff" });
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const cities = new Map<string, CityModel>();
  // Parts of a wall hidden by a story (Jericó's walls falling).
  let hiddenWall: { id: string; keep: (i: number) => boolean; drop: number } | null = null;

  const draw = () => {
    const counts = new Map<string, number>();
    const all: Instance[] = [];
    for (const c of cities.values()) {
      all.push(...c.instances);
      c.wall.forEach((w, i) => {
        if (hiddenWall?.id === c.place.id && !hiddenWall.keep(i)) {
          // Falling: sinking into rubble.
          if (hiddenWall.drop < 1) all.push({ ...w, h: w.h * (1 - hiddenWall.drop), w: w.w * (1 + hiddenWall.drop * 0.3), color: "#9c8a68" });
        } else all.push(w);
      });
    }
    for (const i of all) counts.set(i.part, (counts.get(i.part) ?? 0) + 1);
    for (const [part, n] of counts) {
      let mesh = meshes.get(part);
      if (!mesh || mesh.instanceMatrix.count < n) {
        if (mesh) {
          group.remove(mesh);
          mesh.dispose();
        }
        mesh = new THREE.InstancedMesh(SHAPES[part](), material, Math.ceil(n * 1.3) + 16);
        mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count * 3), 3);
        group.add(mesh);
        meshes.set(part, mesh);
      }
    }
    const used = new Map<string, number>();
    for (const i of all) {
      const mesh = meshes.get(i.part)!;
      const k = used.get(i.part) ?? 0;
      dummy.position.set(i.x, i.y, i.z);
      dummy.rotation.set(0, i.yaw, 0);
      dummy.scale.set(i.w, i.h, i.d);
      dummy.updateMatrix();
      mesh.setMatrixAt(k, dummy.matrix);
      mesh.setColorAt(k, color.set(i.color));
      used.set(i.part, k + 1);
    }
    for (const [part, mesh] of meshes) {
      mesh.count = used.get(part) ?? 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  };

  let lastYear = NaN;
  return {
    group,
    get: (id: string) => cities.get(id),
    /** Builds the towns that stood in this year, as they were then. */
    setYear(year: number) {
      if (year === lastYear) return;
      lastYear = year;
      cities.clear();
      for (const p of places) if (p.kind === "city" && existsAt(p, year)) cities.set(p.id, buildCity(p, ctx, year));
      draw();
    },
    /** For stories: which of a city's wall segments still stand, and how far the rest has fallen (0-1). */
    setWall(id: string, keep: ((i: number) => boolean) | null, drop = 1) {
      hiddenWall = keep ? { id, keep, drop } : null;
      draw();
    },
    dispose() {
      for (const mesh of meshes.values()) {
        mesh.geometry.dispose();
        mesh.dispose();
      }
      material.dispose();
      ctx.scene.remove(group);
    },
  };
}
