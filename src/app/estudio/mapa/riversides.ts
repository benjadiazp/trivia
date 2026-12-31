// The rivers beside great cities where the map's ground, with a sample every
// 2 km or so, is too coarse to hold one, and the canals that watered their
// land: where they run (drawn by riversideWater.ts). The town keeps its houses,
// walls and streets off them (townPlan.ts, townBuild.ts), and so do its
// fields and trees (sceneLand.ts).
//
// - Roma's Tíber (Perspicacia «Roma»: on both banks of it, its first villages
//   on hills to the east of it): its course as it runs today, some 100 m wide.
//   The city drawn is the part on the eastern bank. No bridge is drawn.
// - Ur's Éufrates (Perspicacia «Ur»: it washed the foot of the western wall,
//   and a broad canal left it at the city's northern end and ran less than
//   50 m from the eastern wall, so that water guarded it on three sides). The
//   course beyond the city and the widths are ours.
import { CatmullRomCurve3, Vector3 } from "three";
import { nearestOnLine } from "./cityRiver";
import { METER } from "./units";

type LatLon = [number, number];
type XZ = [number, number];
type Course = { path: LatLon[]; width: number };
type Riverside = { at: LatLon; courses: Course[] };

/** Metres east and north of a point, as latitude and longitude. */
const from = ([lat, lon]: LatLon, list: XZ[]) => list.map(([e, n]): LatLon => [lat + n / 110940, lon + e / (111320 * Math.cos((lat * Math.PI) / 180))]);

const UR: LatLon = [30.962, 46.103];
export const RIVERSIDES: Record<string, Riverside> = {
  roma: {
    at: [41.893, 12.483],
    courses: [
      {
        width: 100,
        path: [
          [41.9355, 12.467], [41.929, 12.4705], [41.922, 12.4715], [41.9165, 12.4725], [41.911, 12.4742], [41.9065, 12.475], [41.9035, 12.4725], [41.9018, 12.4685],
          [41.9012, 12.465], [41.8985, 12.4637], [41.8958, 12.4663], [41.8925, 12.4705], [41.8907, 12.475], [41.8893, 12.4785], [41.887, 12.4795],
          [41.8835, 12.4775], [41.8795, 12.4745], [41.875, 12.4712], [41.87, 12.4718], [41.8655, 12.475], [41.86, 12.4745],
        ],
      },
    ],
  },
  ur: {
    at: UR,
    courses: [
      { width: 130, path: from(UR, [[-1500, 6500], [-1150, 4700], [-1300, 3300], [-900, 2100], [-560, 1150], [-430, 620], [-500, 250], [-565, -20], [-525, -320], [-400, -700], [-420, -1300], [-120, -2300], [-330, -3500], [150, -4900], [60, -6500]]) },
      { width: 26, path: from(UR, [[-440, 660], [-150, 610], [140, 575], [330, 430], [470, 210], [505, -40], [470, -300], [560, -900], [900, -1700], [1050, -2700], [1500, -3900]]) },
    ],
  },
};

const known = new Map<string, ReturnType<typeof read>>();
/** Points through a course's own, bending from one to the next (Catmull-Rom). */
const bent = (line: XZ[], step: number) => {
  const curve = new CatmullRomCurve3(line.map(([x, z]) => new Vector3(x, 0, z)), false, "centripetal");
  return curve.getPoints(Math.max(8, Math.ceil(curve.getLength() / step))).map((p): XZ => [p.x, p.z]);
};
function read(id: string, project: (lat: number, lon: number) => XZ) {
  const side = RIVERSIDES[id];
  if (!side) return null;
  const courses = side.courses.map((c) => ({ width: c.width, line: bent(c.path.map(([a, b]) => project(a, b)), 40 * METER) }));
  const boxes = courses.map(({ line }) => [Math.min(...line.map((p) => p[0])), Math.max(...line.map((p) => p[0])), Math.min(...line.map((p) => p[1])), Math.max(...line.map((p) => p[1]))]);
  /** In one of its waters, or within `margin` metres of it. */
  const within = (x: number, z: number, margin = 0) =>
    courses.some(({ line, width }, i) => {
      const r = (width / 2 + margin) * METER;
      const [a, b, c, d] = boxes[i];
      return x > a - r && x < b + r && z > c - r && z < d + r && nearestOnLine(line, x, z, r).d < r;
    });
  // The houses keep farther from the bank than the wall does.
  const wetAt = (x: number, z: number) => within(x, z, 6);
  return { middle: project(...side.at), courses, within, wetAt, wetForStreets: wetAt };
}
/** What runs beside a town, in world x and z (null: nothing drawn here). */
export const riversideOf = (id: string, project: (lat: number, lon: number) => XZ) => {
  if (!RIVERSIDES[id]) return null;
  if (!known.has(id)) known.set(id, read(id, project));
  return known.get(id)!;
};

/** A soft wandering, -1 to 1, the same for a place every time: no bank is a ruled line. */
export const wander = (x: number, z: number, salt: number) => {
  const [u, w] = [x / METER, z / METER];
  return 0.5 * Math.sin(u / 61 + w / 83 + salt) + 0.3 * Math.sin(u / 27 - w / 19 + salt * 2.3) + 0.2 * Math.sin(u / 11 + w / 9 + salt * 4.1);
};
