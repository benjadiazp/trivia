// A town's walls made in code, along its wall lines (towns.json, or the
// oval of a generated town): one continuous mesh per town that follows the
// ground, instead of copies of one wall model that left a staircase of
// separate blocks with gaps on slopes.
//
// - The line is cut into stations a few metres apart; at each corner the
//   two faces meet on the mitre, so corners close.
// - The foot goes below the lowest ground across the wall's thickness (no
//   gap under it on a slope); the top follows the ground smoothed along the
//   wall plus its height, stepped in courses where the ground climbs, as
//   real walls stepped their tops.
// - Both faces, the walk on top, a parapet on the outer side with merlons;
//   towers at the corners and along the straight stretches; gates with two
//   towers and a passage at street height; all in the masonry material
//   (webgpu/materials.ts wallNodeMaterial), coloured with the stone (or mud brick on a stone base) of
//   the land.
// - Every ~10 m stretch carries its own moment to fall (Jericó): the
//   vertex shader brings a fallen stretch down to a stub of its lowest
//   courses, so a whole wall stays one draw call while it crumbles.
//
// Built in metres around the town's middle (the mesh is placed and scaled
// there), so far from the map's origin (Babilonia) nothing wobbles.
import * as THREE from "three";
import { METER } from "./units";
import type { Style } from "./cities";
import { townStone } from "./cityProfiles";
import { prismOcclusionSteps, type Prism } from "./vertexAO";

type XZ = [number, number];

// --- Sizes ---------------------------------------------------------------------
// Perspicacia «Fortificaciones» (it-1): the wall of Tell en-Nasbeh (Mizpá?)
// about 4 m thick and 12 m high, with battlements; towers rising some 3 m
// above the wall, never more than two bowshots apart and usually much
// closer; Solomon's gates (Megiddo, Hazor, Gezer) about 17 m wide between
// two square towers. «Babilonia» (it-1): an inner wall of mud brick 6.5 m
// thick with towers. The other figures (Jericó, the Herodian walls, the
// generated towns) are modelling choices within those, noted below.

export type WallSpec = {
  /** How much larger than life the gate's model stands in it (1). */
  gateScale?: number;
  /** Thickness and height over the ground (m). */
  thick: number;
  height: number;
  /** The stone of the base, and what the wall above it is built of (the same for a stone wall). */
  stone: string;
  upper: string;
  /** Height of the stone base over the ground (0: one material), and how far it slopes out at the foot (a glacis). */
  baseH: number;
  glacis: number;
  /** Courses the top steps by on a slope. */
  course: number;
  /** Towers: along the wall, out beyond its face, above its walk; one every so many metres. */
  towerW: number;
  towerOut: number;
  towerUp: number;
  towerEvery: number;
  /** The parapet on the outer side, its merlons. */
  parapet: number;
  parapetH: number;
  merlonH: number;
  merlonW: number;
  merlonEvery: number;
  /** A gate's passage: width and height. */
  pass: number;
  passH: number;
};

const BASE: WallSpec = {
  thick: 4,
  height: 10,
  stone: "#9a8d76",
  upper: "#9a8d76",
  baseH: 0,
  glacis: 0,
  course: 0.5,
  towerW: 8,
  towerOut: 3,
  towerUp: 3,
  towerEvery: 35,
  parapet: 0.7,
  parapetH: 1.1,
  merlonH: 0.9,
  merlonW: 1.2,
  merlonEvery: 2.4,
  pass: 4.5,
  passH: 5.5,
};

// Colours chosen for the masonry shader: greys and grey-browns read as
// stone, warm saturated ones as mud brick (masonry.ts).
const LIMESTONE = "#ab9c7f"; // Judea's pale limestone
const FIELDSTONE = "#9a8d76";
const BASALT = "#57524c"; // Galilee and Basán
const ASHLAR = "#a09886"; // Greek and Roman dressed stone
const RUBBLE = "#958a76"; // a stone base under mud brick
const COAST_STONE = "#a3957a"; // the coast's dressed sandstone (cityProfiles.ts townStone)
const MARBLE = "#b2aa9a"; // the marble cities' paler ashlar

/** The walls of a town in a year: by town and era where researched, else by its land. */
export function wallSpec(o: { town: string; era: string; style: Style; basalt: boolean; judean: boolean; radius: number }): WallSpec {
  if (o.town === "jerusalen") {
    // Jerusalén's limestone. The Muro Ancho of the time of the kings
    // (Nehemías 3:8; «Puerta, paso de entrada»: the Puerta de Efraín stood
    // in it) is drawn 5 m thick; Nehemías' wall, rebuilt in 52 days, thinner;
    // the Herodian walls tall, with many towers and courses of large ashlar
    // (the platform's lower courses are about 90 cm, plans/research).
    const era: Record<string, Partial<WallSpec>> = {
      // Salem: a lower wall, a modelling choice (no JW figure); Jebús: the
      // stronghold that held out four centuries (Josué 15:63; 1 Crónicas 11:7).
      salem: { thick: 3, height: 7, towerEvery: 45, towerW: 6 },
      jebus: { thick: 4, height: 9, towerEvery: 35 },
      "ciudad-de-david": { thick: 4, height: 10, towerEvery: 40 },
      salomon: { thick: 4, height: 11, towerEvery: 40 },
      "reino-dividido": { thick: 5, height: 12, towerEvery: 35, towerW: 9 },
      "ezequias-manases": { thick: 5, height: 12, towerEvery: 35, towerW: 9 },
      nehemias: { thick: 3.5, height: 10, towerEvery: 40 },
      "siglo-primero": { thick: 4.5, height: 13, towerEvery: 30, towerW: 10, towerUp: 4, course: 0.9, merlonW: 1.4, merlonEvery: 2.8 },
    };
    return { ...BASE, stone: LIMESTONE, upper: LIMESTONE, ...era[o.era] };
  }
  if (o.town === "jerico" && o.era === "jerico-josue")
    // Mud brick on a sloping stone revetment (plans/research/jericho.md:
    // lfb 30, «Ladrillo»); 10 m in all, as the wall model was.
    return { ...BASE, thick: 3.5, height: 10, stone: "#8f8574", upper: "#a8774c", baseH: 4.5, glacis: 2.5, course: 0.4, towerEvery: 30, towerW: 8 };
  // Generated towns: a small town's wall lower than a great city's.
  const size = Math.max(0, Math.min(1, (o.radius - 60) / 200));
  // Samaria of the kings: massive double walls, in places a bulwark almost 10 m
  // wide, of splendid masonry (Perspicacia «Arqueología»): drawn as one wall.
  if (o.town === "samaria" && o.era.startsWith("auto-kingdom")) return { ...BASE, thick: 8, height: 12, stone: LIMESTONE, upper: LIMESTONE, towerEvery: 32, towerW: 9, course: 0.6 };
  // Nínive's great circuit (Senaquerib's): the same sources' sizes at its real
  // length. 15 m thick is ours, for "up to 45 in places"; a tower every 40 m
  // makes the hundreds. Its gates' model stands as much higher as the wall does.
  if (o.town === "ninive" && /^ninive-/.test(o.era))
    return { ...BASE, thick: 15, height: 30, stone: RUBBLE, upper: "#a77b4e", baseH: 7, towerEvery: 40, towerW: 13, towerOut: 5, towerUp: 5, parapet: 1, parapetH: 1.4, merlonH: 1.4, merlonW: 1.8, merlonEvery: 3.6, gateScale: 1.9 };
  // Nínive's were a boast: probably 30 m high, in places up to 45 m thick (La
  // Atalaya 15/8/1976 págs. 508-510), with hundreds of towers (15/11/2007 págs. 8-11).
  // Jonás's town is drawn a seventh of that, 3.5 km round and not 12, so its wall
  // is thicker and has closer towers than its neighbours', at the height the
  // gate's model goes with.
  if (o.town === "ninive" && o.style === "mesopotamia")
    return { ...BASE, thick: 11, height: 14, stone: RUBBLE, upper: "#a77b4e", baseH: 3, towerEvery: 19, towerW: 9, towerOut: 4, towerUp: 5, merlonW: 1, merlonEvery: 2 };
  if (o.style === "mesopotamia")
    // Babilonia's inner wall: mud brick, 6.5 m thick, with towers (it-1 «Babilonia»).
    return { ...BASE, thick: 6.5, height: 12, stone: RUBBLE, upper: "#a77b4e", baseH: 1.5, towerEvery: 22, towerW: 8, merlonW: 1, merlonEvery: 2 };
  if (o.style === "egypt") return { ...BASE, thick: 6, height: 10, stone: RUBBLE, upper: "#b38c5e", baseH: 1.5, towerEvery: 30, merlonW: 1, merlonEvery: 2 };
  // The stone of its land, by the city's profile (cityProfiles.ts).
  const land = townStone(o.town, o.style);
  if (o.style === "classical") {
    const dressed = land === "marble" ? MARBLE : ASHLAR;
    return { ...BASE, thick: 3, height: 9, stone: dressed, upper: dressed, towerEvery: 45, towerW: 7, towerUp: 4, course: 0.6 };
  }
  // The Phoenician and coastal towns: dressed blocks in courses, more towers.
  if (land === "coast") return { ...BASE, thick: 4.5, height: 9 + size * 4, stone: COAST_STONE, upper: COAST_STONE, towerEvery: 30, towerW: 8, course: 0.6 };
  const stone = o.basalt || land === "basalt" ? BASALT : o.judean || land === "limestone" ? LIMESTONE : FIELDSTONE;
  return { ...BASE, thick: 4, height: 7 + size * 5, stone, upper: stone, towerEvery: 35, towerW: 7 };
}

// --- The plan --------------------------------------------------------------------

/** A wall line in world x, z: the ring (closed) or an inner wall (open); the gates on it; Rahab's house in it. */
export type WallLine = { points: XZ[]; closed: boolean; inner: boolean; gates: XZ[]; house?: XZ };

/** A line in metres around the town's middle, measured along its length. */
type Path = { p: XZ[]; S: number[]; L: number; closed: boolean; sgn: number };

function pathOf(points: XZ[], closed: boolean, center: XZ): Path {
  const p: XZ[] = [];
  for (const q of points) {
    const prev = p[p.length - 1];
    if (!prev || Math.hypot(q[0] - prev[0], q[1] - prev[1]) > 0.5) p.push(q);
  }
  if (closed && p.length > 2 && Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) < 0.5) p.pop();
  const n = closed ? p.length : p.length - 1;
  const S = [0];
  for (let i = 0; i < n; i++) {
    const a = p[i];
    const b = p[(i + 1) % p.length];
    S.push(S[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  // Out: for the ring, by its winding (the town is concave in places, so
  // not from its middle); for an inner wall, the side away from the middle.
  let sgn: number;
  if (closed) {
    let area = 0;
    for (let i = 0; i < p.length; i++) {
      const a = p[i];
      const b = p[(i + 1) % p.length];
      area += a[0] * b[1] - b[0] * a[1];
    }
    sgn = area > 0 ? 1 : -1;
  } else {
    const m = Math.floor((p.length - 1) / 2);
    const a = p[m];
    const b = p[m + 1] ?? a;
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    sgn = dz * ((a[0] + b[0]) / 2 - center[0]) - dx * ((a[1] + b[1]) / 2 - center[1]) > 0 ? 1 : -1;
  }
  return { p, S, L: S[S.length - 1], closed, sgn };
}

/** The edge a length along the line falls on (wrapped round a ring). */
function edgeAt(path: Path, s: number) {
  const { S, L } = path;
  let t = path.closed ? ((s % L) + L) % L : Math.max(0, Math.min(L, s));
  let lo = 0;
  let hi = S.length - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (S[mid] <= t) lo = mid;
    else hi = mid - 1;
  }
  if (t > S[lo + 1]) t = S[lo + 1];
  return { i: lo, t };
}
function pointAt(path: Path, s: number): { x: number; z: number; tx: number; tz: number } {
  const { i, t } = edgeAt(path, s);
  const a = path.p[i];
  const b = path.p[(i + 1) % path.p.length];
  const len = path.S[i + 1] - path.S[i] || 1;
  const f = (t - path.S[i]) / len;
  return { x: a[0] + (b[0] - a[0]) * f, z: a[1] + (b[1] - a[1]) * f, tx: (b[0] - a[0]) / len, tz: (b[1] - a[1]) / len };
}
/** The nearest place on the line to a point: its length along, and how far off. */
function nearestOn(path: Path, [x, z]: XZ) {
  let best = { s: 0, d: Infinity };
  const n = path.S.length - 1;
  for (let i = 0; i < n; i++) {
    const a = path.p[i];
    const b = path.p[(i + 1) % path.p.length];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
    const d = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
    if (d < best.d) best = { s: path.S[i] + t * (path.S[i + 1] - path.S[i]), d };
  }
  return best;
}

/** A gate kept off the line's corners when its edge is long enough. */
function slideOffCorner(path: Path, s: number, width: number) {
  const { i } = edgeAt(path, s);
  const a = path.S[i] + width / 2 + 1;
  const b = path.S[i + 1] - width / 2 - 1;
  const base = path.closed ? Math.floor(s / path.L) * path.L : 0;
  return a <= b ? base + Math.max(a, Math.min(b, s - base)) : s;
}

/**
 * How far inside a ring's corner the temple mount may lie and the corner be
 * drawn in onto it (m). The research's first-century ring follows the
 * mount's real east wall, which is ~9 m east of the platform as drawn (a
 * box of its mean size, towns.json; the real one is a little wider on the
 * north): without this the city wall stood in front of the mount's east
 * face and hid its east gate, though that face WAS the city wall there
 * (plans/research/jerusalem.md (f), «FC ring snapped»).
 */
const HUG = 16;

/**
 * The ring's corners that lie just outside a place with no wall of its own
 * (`off`: the temple mount), moved in along the corner's inward bisector
 * until they are on it. Only inward, and only corners: where a ring crosses
 * a river, the inward normal runs along the bank, so its corners stay put.
 */
function hugSkip(path: Path, off: (x: number, z: number) => boolean): XZ[] {
  const { p, sgn } = path;
  const n = p.length;
  const inward = (a: XZ, b: XZ): XZ => {
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const l = Math.hypot(dx, dz) || 1;
    return [(-sgn * dz) / l, (sgn * dx) / l];
  };
  return p.map((q, i): XZ => {
    if (off(q[0], q[1])) return q;
    const a = inward(p[(i - 1 + n) % n], q);
    const b = inward(q, p[(i + 1) % n]);
    const l = Math.hypot(a[0] + b[0], a[1] + b[1]);
    if (l < 1e-6) return q;
    const nx = (a[0] + b[0]) / l;
    const nz = (a[1] + b[1]) / l;
    for (let d = 1; d <= HUG; d++) if (off(q[0] + nx * d, q[1] + nz * d)) return [q[0] + nx * (d + 1), q[1] + nz * (d + 1)];
    return q;
  });
}

/** How far a gate may be from a line and still be on it (m). */
const ON_LINE = 25;

/**
 * Where the plan's gates stand on the ring, and their way out: snapped to
 * the line (as the walls will be cut), the way out square to the wall.
 * Gates far from the ring (the temple mount's own gates) are left out.
 */
export function gatesOnRing(points: XZ[], gates: XZ[], spec: WallSpec, modelWidth = 0): { x: number; z: number; out: XZ; index: number }[] {
  if (points.length < 3) return [];
  const c = points.reduce((a, p) => [a[0] + p[0] / points.length, a[1] + p[1] / points.length] as XZ, [0, 0] as XZ);
  const local = (p: XZ): XZ => [(p[0] - c[0]) / METER, (p[1] - c[1]) / METER];
  const path = pathOf(points.map(local), true, [0, 0]);
  return placeGates(path, gates.map(local), spec, modelWidth).map(({ s, index }) => {
    const q = pointAt(path, s);
    return { x: c[0] + q.x * METER, z: c[1] + q.z * METER, out: [path.sgn * q.tz, -path.sgn * q.tx] as XZ, index };
  });
}

/**
 * Where the gates stand along a line (lengths along it): the plan's gates
 * near it, moved off its corners when the edge is long enough for the gate
 * and its towers, one gate where two would overlap. The streets and the
 * walls both place them so, and so agree.
 */
function placeGates(path: Path, gates: XZ[], spec: WallSpec, modelWidth: number) {
  const gateW = modelWidth || spec.pass;
  const out: { s: number; index: number }[] = [];
  gates.forEach((g, index) => {
    const n = nearestOn(path, g);
    if (n.d > ON_LINE) return;
    const s = slideOffCorner(path, n.s, gateW + (modelWidth ? 0 : spec.towerW * 1.7));
    if (out.some((q) => Math.abs(q.s - s) < gateW + spec.towerW * 2)) return;
    out.push({ s, index });
  });
  return out;
}

// --- The geometry -----------------------------------------------------------------

/** Vertices without an index (flat faces), each with the moment its stretch falls and the stub it falls to. */
class Geo {
  // Typed arrays grown by doubling: a city's walls are some 250 000 vertices.
  pos = new Float32Array(3 * 4096);
  nor = new Float32Array(3 * 4096);
  col = new Float32Array(3 * 4096);
  delay = new Float32Array(4096);
  stub = new Float32Array(4096);
  /** Each vertex's anchor: the place on the ground it moves up and down with when the relief changes. */
  anchor = new Uint32Array(4096);
  /** Vertices written. */
  n = 0;
  /** The solid blocks drawn (for the ambient occlusion, vertexAO.ts prismOcclusion). */
  solids: Prism[] = [];
  color = new THREE.Color();
  /** Nothing is written (a wall only planned). */
  off = false;
  d = 1e6;
  s = 0;
  a = 0;
  private grow() {
    const more = (a: Float32Array) => {
      const b = new Float32Array(a.length * 2);
      b.set(a);
      return b;
    };
    this.pos = more(this.pos);
    this.nor = more(this.nor);
    this.col = more(this.col);
    this.delay = more(this.delay);
    this.stub = more(this.stub);
    const anchor = new Uint32Array(this.anchor.length * 2);
    anchor.set(this.anchor);
    this.anchor = anchor;
  }
  private vertex(v: number[], nx: number, ny: number, nz: number) {
    if (this.n >= this.delay.length) this.grow();
    const i = this.n++;
    const j = i * 3;
    this.pos[j] = v[0];
    this.pos[j + 1] = v[1];
    this.pos[j + 2] = v[2];
    this.nor[j] = nx;
    this.nor[j + 1] = ny;
    this.nor[j + 2] = nz;
    this.col[j] = this.color.r;
    this.col[j + 1] = this.color.g;
    this.col[j + 2] = this.color.b;
    this.delay[i] = this.d;
    this.stub[i] = this.s;
    this.anchor[i] = this.a;
  }
  tri(a: number[], b: number[], c: number[], want: number[]) {
    if (this.off) return;
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-6) return;
    nx /= len;
    ny /= len;
    nz /= len;
    // Facing the way asked (the shape decides the winding).
    this.vertex(a, nx, ny, nz);
    if (nx * want[0] + ny * want[1] + nz * want[2] < 0) {
      this.vertex(c, -nx, -ny, -nz);
      this.vertex(b, -nx, -ny, -nz);
      // (the first vertex's normal, turned too)
      const j = (this.n - 3) * 3;
      this.nor[j] = -nx;
      this.nor[j + 1] = -ny;
      this.nor[j + 2] = -nz;
    } else {
      this.vertex(b, nx, ny, nz);
      this.vertex(c, nx, ny, nz);
    }
  }
  quad(a: number[], b: number[], c: number[], d: number[], want: number[]) {
    this.tri(a, b, c, want);
    this.tri(a, c, d, want);
  }
  /**
   * A block on four ground corners (in order round it), each with its own
   * bottom and top: its sides face away from its middle, its top up.
   */
  prism(c: XZ[], yb: number[], yt: number[], bottom = false) {
    if (this.off) return;
    this.solids.push({ c, y0: Math.min(...yb), y1: (yt[0] + yt[1] + yt[2] + yt[3]) / 4 });
    const mx = (c[0][0] + c[1][0] + c[2][0] + c[3][0]) / 4;
    const mz = (c[0][1] + c[1][1] + c[2][1] + c[3][1]) / 4;
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      const ex = c[j][0] - c[i][0];
      const ez = c[j][1] - c[i][1];
      let wx = ez;
      let wz = -ex;
      if (wx * ((c[i][0] + c[j][0]) / 2 - mx) + wz * ((c[i][1] + c[j][1]) / 2 - mz) < 0) {
        wx = -wx;
        wz = -wz;
      }
      this.quad([c[i][0], yb[i], c[i][1]], [c[j][0], yb[j], c[j][1]], [c[j][0], yt[j], c[j][1]], [c[i][0], yt[i], c[i][1]], [wx, 0, wz]);
    }
    this.quad([c[0][0], yt[0], c[0][1]], [c[1][0], yt[1], c[1][1]], [c[2][0], yt[2], c[2][1]], [c[3][0], yt[3], c[3][1]], [0, 1, 0]);
    if (bottom) this.quad([c[0][0], yb[0], c[0][1]], [c[1][0], yb[1], c[1][1]], [c[2][0], yb[2], c[2][1]], [c[3][0], yb[3], c[3][1]], [0, -1, 0]);
  }
  tint(hex: string, k: number) {
    this.color.set(hex).multiplyScalar(k);
  }
}

/** A breakable piece, as debris.ts takes it (world units, metres for sizes), without its colour. */
export type WallPiece = { x: number; z: number; y: number; yaw: number; w: number; h: number; d: number; delay: number; out: XZ };
/** For the walk: lengths of solid wall (world), and boxes (towers). */
export type WallCollider = { segs: number[]; half: number[]; boxes: { x: number; z: number; yaw: number; hw: number; hd: number }[]; minX: number; maxX: number; minZ: number; maxZ: number };

export type CityWall = {
  geometry: THREE.BufferGeometry;
  /** Vertices before this are the wall; after it, the small detail (merlons, doors) dropped from afar. */
  detailStart: number;
  /** Where the mesh stands: the town's middle and the ground there (world). */
  origin: [number, number, number];
  pieces: WallPiece[];
  collider: WallCollider;
  /** The gates (world): where, which way is out, their floor; for gate models, guards and streets. */
  gates: { x: number; z: number; out: XZ; y: number; line: number }[];
  house?: { x: number; z: number; out: XZ };
  tris: number;
  /** How long it took to build (ms), for ?depurar. */
  ms: number;
  /** The ambient occlusion's own time (in steps, after), and from its start to its end. */
  aoMs: number;
  aoSpan?: number;
  /** Works out the ambient occlusion in steps (run by the town's build after the wall is made). */
  occlusion: () => Generator<string, void, undefined>;
  /** For a new relief (regroundWall): the anchors (x, z, ground as built; local metres), each vertex's and piece's anchor, their heights as built. */
  relief: { anchors: Float32Array; vertexAnchor: Uint32Array; baseY: Float32Array; baseStub: Float32Array; pieceAnchor: Uint32Array; pieceY: Float64Array; applied: Float32Array };
};

/**
 * The ground changed (relief, finer tiles): each part of the wall moves up
 * or down with the ground at its own anchor (a station along the wall, a
 * tower, a gate), not the town's middle alone, so on a hill nothing floats
 * or sinks while the relief is exaggerated from afar. Worked out here; the
 * function returned moves it, with the rest of its town.
 */
export function regroundWall(w: CityWall, groundWorld: (x: number, z: number) => number): () => void {
  const { anchors, vertexAnchor, baseY, baseStub, pieceAnchor, pieceY } = w.relief;
  const [cx, y0, cz] = w.origin;
  const n = anchors.length / 3;
  const delta = new Float32Array(n);
  let moved = false;
  let most = 0;
  for (let i = 0; i < n; i++) {
    delta[i] = (groundWorld(cx + anchors[i * 3] * METER, cz + anchors[i * 3 + 1] * METER) - y0) / METER - anchors[i * 3 + 2];
    moved ||= Math.abs(delta[i] - w.relief.applied[i]) > 0.01;
    most = Math.max(most, Math.abs(delta[i]));
  }
  // Most regrounds (finer tiles streaming in near the camera) leave a far
  // town's ground as it was: nothing to move or upload.
  if (!moved) return () => {};
  const pos = w.geometry.getAttribute("position") as THREE.BufferAttribute;
  const stub = w.geometry.getAttribute("aStub") as THREE.BufferAttribute;
  return () => {
    w.relief.applied = delta;
    const p = pos.array as Float32Array;
    const s = stub.array as Float32Array;
    for (let v = 0; v < baseY.length; v++) {
      const d = delta[vertexAnchor[v]];
      p[v * 3 + 1] = baseY[v] + d;
      s[v] = baseStub[v] + d;
    }
    pos.needsUpdate = true;
    stub.needsUpdate = true;
    // What keeps bounds of it makes room for the move: its own, and its pieces' (castPieces.ts).
    w.geometry.userData.movedBy = most;
    const sphere = w.geometry.boundingSphere;
    if (sphere) sphere.radius = (w.geometry.userData.reach ??= sphere.radius) + most;
    (w.geometry as unknown as THREE.EventDispatcher<{ moved: object }>).dispatchEvent({ type: "moved" });
    w.pieces.forEach((piece, i) => (piece.y = pieceY[i] + delta[pieceAnchor[i]] * METER));
  };
}

export type WallOptions = {
  lines: WallLine[];
  spec: WallSpec;
  /** Ground height (world) at a world position. */
  ground: (x: number, z: number) => number;
  /** Where no wall stands (the temple mount's own retaining walls make the wall there). */
  skip?: (x: number, z: number) => boolean;
  /** The moment each piece gives way, by its number. */
  delayOf: (i: number) => number;
  /** A gate's width taken by a model rather than built (the Meshy gate), or 0 for gates built here. */
  gateModelWidth?: number;
  /** Rahab's house's width along the wall. */
  houseWidth?: number;
  /** Seen from afar only: fewer stations. */
  step?: number;
  /** Only where everything stands (wallKeepOut): no geometry, no ground read; the build ends there and gives null. */
  plan?: (collider: WallCollider, gates: CityWall["gates"]) => void;
};

const BURY = 1.0;
const STUB = 1.2;

/**
 * In steps of a few milliseconds (Babilonia's walls took ~150 ms in one go
 * where the towns are built on the main thread): every few dozen stations or
 * segments, every few towers, each gate.
 */
export function* buildCityWallSteps(o: WallOptions): Generator<string, CityWall | null, undefined> {
  // Its own time, without the frames between its steps (`ms`, for ?depurar).
  let ms = 0;
  let since = performance.now();
  const rest = (name: string) => {
    ms += performance.now() - since;
    return name;
  };
  const resume = () => (since = performance.now());
  const lines = o.lines.filter((l) => l.points.length >= 2);
  if (!lines.length) return null;
  const all = lines.flatMap((l) => l.points);
  const cx = all.reduce((a, p) => a + p[0], 0) / all.length;
  const cz = all.reduce((a, p) => a + p[1], 0) / all.length;
  const y0 = o.plan ? 0 : o.ground(cx, cz);
  const toLocal = (p: XZ): XZ => [(p[0] - cx) / METER, (p[1] - cz) / METER];
  const ground = (x: number, z: number) => (o.plan ? 0 : o.ground(cx + x * METER, cz + z * METER) - y0) / METER;
  const skip = o.skip;
  const step = o.step ?? 4;
  const main = new Geo();
  const detail = new Geo();
  main.off = detail.off = !!o.plan;
  const pieces: WallPiece[] = [];
  const collider: WallCollider = { segs: [], half: [], boxes: [], minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
  const gatesOut: CityWall["gates"] = [];
  let house: CityWall["house"];
  let pieceCount = 0;
  // Anchors: places on the ground (x, z and the ground there, local metres)
  // that the vertices and pieces near them follow when the relief changes.
  const anchors: number[] = [];
  // Where each one's part meets the ground (its occlusion starts there): the
  // mean under a tower. The anchor itself keeps the ground at its own point,
  // which is what a new ground is read at: with the mean there, a tower was
  // moved by the difference, up to 1.5 m, the first time its wall was stood again.
  const feet: number[] = [];
  const anchorAt = (x: number, z: number, g: number, foot = g) => {
    feet.push(foot);
    anchors.push(x, z, g);
    return anchors.length / 3 - 1;
  };
  const pieceAnchor: number[] = [];
  const world = (x: number, z: number): XZ => [cx + x * METER, cz + z * METER];
  const addBox = (x: number, z: number, tx: number, tz: number, hw: number, hd: number) => {
    const [wx, wz] = world(x, z);
    collider.boxes.push({ x: wx, z: wz, yaw: -Math.atan2(tz, tx), hw: hw * METER, hd: hd * METER });
  };
  /** A tower or a gate's tower: a block across the wall, its parapet and merlons; its piece to break. */
  const tower = (spec: WallSpec, x: number, z: number, tx: number, tz: number, nx: number, nz: number, w: number, u0: number, u1: number, top: number, delay: number, out: XZ) => {
    const corner = (a: number, u: number): XZ => [x + tx * a + nx * u, z + tz * a + nz * u];
    const c = [corner(-w / 2, u0), corner(w / 2, u0), corner(w / 2, u1), corner(-w / 2, u1)];
    let gmin = Infinity;
    let gmax = -Infinity;
    let gsum = 0;
    for (const fa of [-0.5, 0, 0.5])
      for (const fu of [0, 0.5, 1]) {
        const [px, pz] = corner(fa * w, u0 + (u1 - u0) * fu);
        const g = ground(px, pz);
        gmin = Math.min(gmin, g);
        gmax = Math.max(gmax, g);
        gsum += g;
      }
    const base = gmin - BURY;
    const t = Math.max(top, gmax + spec.height * 0.7 + spec.towerUp);
    const anchor = anchorAt(x, z, ground(x, z), gsum / 9);
    for (const g of [main, detail]) {
      g.d = delay;
      g.s = Math.min(t, gmax + STUB);
      g.a = anchor;
    }
    const band = spec.baseH > 0 ? Math.min(t - 2, gsum / 9 + spec.baseH) : base;
    const k = 0.94 + Math.abs(Math.sin(x * 12.9898 + z * 78.233)) * 0.1;
    if (band > base) {
      main.tint(spec.stone, k);
      main.prism(c, [base, base, base, base], [band, band, band, band]);
    }
    main.tint(spec.upper, k);
    main.prism(c, [band, band, band, band], [t, t, t, t]);
    // A parapet round its top, merlons on it.
    const p = spec.parapet;
    const ring: [number, number, number, number][] = [
      [-w / 2, w / 2, u1 - p, u1],
      [-w / 2, w / 2, u0, u0 + p],
      [-w / 2, -w / 2 + p, u0 + p, u1 - p],
      [w / 2 - p, w / 2, u0 + p, u1 - p],
    ];
    const ph = t + spec.parapetH;
    for (const [a0, a1, b0, b1] of ring) main.prism([corner(a0, b0), corner(a1, b0), corner(a1, b1), corner(a0, b1)], [t, t, t, t], [ph, ph, ph, ph]);
    detail.tint(spec.upper, k);
    const mt = ph + spec.merlonH;
    const merlons = (len: number, at: (a: number, b: number) => [XZ, XZ, XZ, XZ]) => {
      const n = Math.max(1, Math.floor(len / spec.merlonEvery));
      const gap = (len - n * spec.merlonW) / n;
      for (let i = 0; i < n; i++) {
        const a = -len / 2 + gap / 2 + i * (spec.merlonW + gap);
        detail.prism(at(a, a + spec.merlonW), [ph, ph, ph, ph], [mt, mt, mt, mt]);
      }
    };
    merlons(w, (a, b) => [corner(a, u1 - p), corner(b, u1 - p), corner(b, u1), corner(a, u1)]);
    merlons(w, (a, b) => [corner(a, u0), corner(b, u0), corner(b, u0 + p), corner(a, u0 + p)]);
    const um = (u0 + u1) / 2;
    const d = u1 - u0;
    merlons(d - 2 * p, (a, b) => [corner(-w / 2, um + a), corner(-w / 2 + p, um + a), corner(-w / 2 + p, um + b), corner(-w / 2, um + b)]);
    merlons(d - 2 * p, (a, b) => [corner(w / 2 - p, um + a), corner(w / 2, um + a), corner(w / 2, um + b), corner(w / 2 - p, um + b)]);
    addBox(x + nx * um, z + nz * um, tx, tz, w / 2, d / 2);
    const [wx, wz] = world(x + nx * um, z + nz * um);
    pieces.push({ x: wx, z: wz, y: y0 + (gsum / 9) * METER, yaw: -Math.atan2(tz, tx), w, h: t - gsum / 9, d, delay, out });
    pieceAnchor.push(anchor);
    return t;
  };

  const ringLine = lines.find((l) => l.closed && !l.inner);
  const ringPath = ringLine ? pathOf(ringLine.points.map(toLocal), true, [0, 0]) : null;
  for (const [lineIndex, line] of lines.entries()) {
    const spec: WallSpec = line.inner ? { ...o.spec, thick: o.spec.thick * 0.75, height: o.spec.height * 0.85, towerEvery: o.spec.towerEvery * 1.5 } : o.spec;
    let path = pathOf(line.points.map(toLocal), line.closed, [0, 0]);
    // Where the ring runs just outside the temple mount, its corners are drawn
    // in onto the mount, so the stretch along it is cut below and the wall
    // meets the mount at its corners instead of standing in front of it.
    if (skip && line.closed && !line.inner) path = pathOf(hugSkip(path, (x, z) => skip(...world(x, z))), true, [0, 0]);
    if (path.L < 4) continue;
    const { L, sgn } = path;
    const h = spec.thick / 2;
    const cuts: [number, number][] = [];
    // Gates: a model's width, or a passage between two towers built here.
    const gateW = o.gateModelWidth || spec.pass;
    const placed = placeGates(path, line.gates.map(toLocal), spec, o.gateModelWidth ?? 0).map((g) => g.s);
    let houseS: number | null = null;
    if (line.house && o.houseWidth) {
      const n = nearestOn(path, toLocal(line.house));
      if (n.d < ON_LINE) {
        houseS = slideOffCorner(path, n.s, o.houseWidth);
        cuts.push([houseS - o.houseWidth / 2, houseS + o.houseWidth / 2]);
      }
    }
    /** Cuts where `off` holds along the line, at least `min` m long. */
    const cutWhere = (off: (x: number, z: number) => boolean, min: number) => {
      let from: number | null = null;
      for (let s = 0; s <= L; s += 2) {
        const q = pointAt(path, s);
        const hit = off(q.x, q.z);
        if (hit && from == null) from = s;
        if ((!hit || s + 2 > L) && from != null) {
          if (s - from >= min) cuts.push([from - 1, s + 1]);
          from = null;
        }
      }
    };
    // Where the line runs along the temple mount, its retaining wall is the town's wall.
    if (skip) cutWhere((x, z) => skip(...world(x, z)), 0);
    // An inner wall that runs along the ring (Manasés' wall on the east) is
    // the ring there; where it only meets the ring, it goes on up to it.
    if (line.inner && ringPath) cutWhere((x, z) => nearestOn(ringPath, [x, z]).d < o.spec.thick, 20);
    // The gates, but none where there is no wall to cut (along the temple mount).
    const inCut = (s: number) => cuts.some(([a, b]) => (s >= a && s <= b) || (path.closed && s - L >= a && s - L <= b) || (path.closed && s + L >= a && s + L <= b));
    const gateAt = placed.filter((s) => !inCut(s));
    for (const s of gateAt) cuts.push([s - gateW / 2, s + gateW / 2]);
    // The solid lengths between the cuts.
    const runs: { a: number; b: number; loop: boolean }[] = [];
    if (!cuts.length) runs.push({ a: 0, b: L, loop: path.closed });
    else {
      const list = cuts
        .flatMap(([a, b]): [number, number][] => {
          if (!path.closed) return [[Math.max(0, a), Math.min(L, b)]];
          const aa = ((a % L) + L) % L;
          const bb = aa + (b - a);
          return bb > L ? [[aa, L], [0, bb - L]] : [[aa, bb]];
        })
        .sort((p, q) => p[0] - q[0]);
      const merged: [number, number][] = [];
      for (const c of list) {
        const last = merged[merged.length - 1];
        if (last && c[0] <= last[1]) last[1] = Math.max(last[1], c[1]);
        else merged.push([...c]);
      }
      let s = 0;
      for (const [a, b] of merged) {
        if (a > s) runs.push({ a: s, b: a, loop: false });
        s = Math.max(s, b);
      }
      if (s < L) runs.push({ a: s, b: L, loop: false });
      // On a ring, the length across its start is one.
      if (path.closed && runs.length > 1 && runs[0].a === 0 && runs[runs.length - 1].b === L) {
        const first = runs.shift()!;
        runs[runs.length - 1].b = L + first.b;
      }
    }

    for (const run of runs) {
      if (run.b - run.a < 3) continue;
      // Stations: the line's corners, the stretches' ends, and between them every few metres.
      const R = run.b - run.a;
      const stretches = Math.max(1, Math.round(R / 10));
      const keys: { s: number; boundary: boolean; corner: boolean }[] = [];
      for (let j = 0; j <= stretches; j++) keys.push({ s: run.a + (R * j) / stretches, boundary: true, corner: false });
      for (const base of path.closed ? [0, L] : [0])
        for (let i = 0; i < path.S.length - (path.closed ? 1 : 0); i++) {
          const s = path.S[i] + base;
          if (s > run.a + 0.3 && s < run.b - 0.3) keys.push({ s, boundary: false, corner: true });
        }
      // A closed ring's first corner is where it starts.
      if (run.loop) keys[0].corner = true;
      keys.sort((p, q) => p.s - q.s);
      const merged: typeof keys = [];
      for (const k of keys) {
        const last = merged[merged.length - 1];
        if (last && k.s - last.s < 1.5) {
          // A corner wins its place; the stretch's end moves onto it.
          if (k.corner) {
            last.s = k.s;
            last.corner = true;
          }
          last.boundary ||= k.boundary;
        } else merged.push({ ...k });
      }
      const st: { s: number; x: number; z: number; boundary: boolean; corner: boolean }[] = [];
      for (let j = 0; j < merged.length; j++) {
        const k = merged[j];
        const q = pointAt(path, k.s);
        st.push({ s: k.s, x: q.x, z: q.z, boundary: k.boundary, corner: k.corner });
        const next = merged[j + 1];
        if (!next) break;
        const n = Math.ceil((next.s - k.s) / step - 0.01);
        for (let i = 1; i < n; i++) {
          const s = k.s + ((next.s - k.s) * i) / n;
          const p = pointAt(path, s);
          st.push({ s, x: p.x, z: p.z, boundary: false, corner: false });
        }
      }
      const N = st.length;
      if (N < 2) continue;
      // Each segment's direction and outward side; the mitre at each station.
      const seg: { tx: number; tz: number; nx: number; nz: number; len: number }[] = [];
      for (let k = 0; k < N - 1; k++) {
        const dx = st[k + 1].x - st[k].x;
        const dz = st[k + 1].z - st[k].z;
        const len = Math.hypot(dx, dz) || 1;
        seg.push({ tx: dx / len, tz: dz / len, nx: (sgn * dz) / len, nz: (-sgn * dx) / len, len });
      }
      const mit = st.map((_, k) => {
        const a = seg[k - 1] ?? (run.loop ? seg[N - 2] : seg[k]);
        const b = seg[k] ?? (run.loop ? seg[0] : seg[k - 1]);
        const mx = a.nx + b.nx;
        const mz = a.nz + b.nz;
        const dot = a.nx * b.nx + a.nz * b.nz;
        let fx = mx / (1 + dot);
        let fz = mz / (1 + dot);
        const len = Math.hypot(fx, fz);
        // A very sharp corner: the mitre held, a tower covers it.
        if (!(len < 2.5)) {
          fx = (mx / (Math.hypot(mx, mz) || 1)) * 2.5;
          fz = (mz / (Math.hypot(mx, mz) || 1)) * 2.5;
        }
        return [fx, fz];
      });
      const at = (k: number, u: number): XZ => [st[k].x + mit[k][0] * u, st[k].z + mit[k][1] * u];
      yield rest("wall stations");
      resume();
      // The ground under each station, across the wall.
      const g: { lo: number; hi: number; mid: number }[] = [];
      for (let k = 0; k < N; k++) {
        if (k % 128 === 127) {
          yield rest("wall ground");
          resume();
        }
        let lo = Infinity;
        let hi = -Infinity;
        for (const u of [-h - 0.4, 0, h + 0.4 + spec.glacis]) {
          const [x, z] = at(k, u);
          const y = ground(x, z);
          lo = Math.min(lo, y);
          hi = Math.max(hi, y);
        }
        const [x, z] = at(k, 0);
        g.push({ lo, hi, mid: ground(x, z) });
      }
      const stAnchor = st.map((p, k) => anchorAt(p.x, p.z, g[k].mid));
      // A dip between stations must not open a gap under the wall.
      const between = seg.map((_, k) => ground((st[k].x + st[k + 1].x) / 2, (st[k].z + st[k + 1].z) / 2));
      const B = g.map((q, k) => Math.min(q.lo, between[k - 1] ?? Infinity, between[k] ?? Infinity) - BURY);
      // The top: the ground smoothed along the wall (some 12 m each way), plus
      // the wall's height; never lower than most of its height over the
      // ground's highest point across it.
      // (A window sliding along the stations, which are in order.)
      let lo = 0;
      let hi = 0;
      let sum = 0;
      const T = g.map((q, k) => {
        while (hi < N && st[hi].s - st[k].s <= 12) sum += g[hi++].mid;
        while (st[k].s - st[lo].s > 12) sum -= g[lo++].mid;
        return Math.max(sum / (hi - lo) + spec.height, q.hi + spec.height * 0.75);
      });
      // Stepped in courses: each segment level, a step where the ground climbs.
      const top = seg.map((_, k) => Math.ceil(Math.max(T[k], T[k + 1]) / spec.course) * spec.course);
      const band = g.map((q, k) => (spec.baseH > 0 ? Math.max(B[k] + 0.5, Math.min(q.mid + spec.baseH, Math.min(top[k - 1] ?? Infinity, top[k] ?? Infinity) - 1.5)) : B[k]));
      const two = spec.baseH > 0;
      const p = spec.parapet;
      const ph = spec.parapetH;
      const gl = spec.glacis;
      // Which stretch each segment is in, and its moment to fall.
      let stretch = -1;
      const pieceOf: number[] = [];
      const stretchInfo = new Map<number, { k0: number; k1: number }>();
      for (let k = 0; k < N - 1; k++) {
        if (k === 0 || st[k].boundary) stretch = pieceCount++;
        pieceOf.push(stretch);
        const info = stretchInfo.get(stretch);
        if (info) info.k1 = k + 1;
        else stretchInfo.set(stretch, { k0: k, k1: k + 1 });
      }
      /** A section across the wall at station k, facing `want`: the end of a stretch. */
      const cap = (k: number, T: number, want: number[], geo: Geo) => {
        const y = (u: number, yy: number) => {
          const [x, z] = at(k, u);
          return [x, yy, z];
        };
        if (two) {
          geo.tint(spec.stone, 0.97);
          geo.quad(y(-h, B[k]), y(h + gl, B[k]), y(h, band[k]), y(-h, band[k]), want);
        }
        geo.tint(spec.upper, 0.97);
        const b = two ? band[k] : B[k];
        geo.quad(y(-h, b), y(h, b), y(h, T), y(-h, T), want);
        geo.quad(y(h - p, T), y(h, T), y(h, T + ph), y(h - p, T + ph), want);
      };
      for (let k = 0; k < N - 1; k++) {
        if (k % 64 === 63) {
          yield rest("wall faces");
          resume();
        }
        const s = seg[k];
        const T0 = top[k];
        const k1 = k + 1;
        const delay = o.delayOf(pieceOf[k]);
        main.d = detail.d = delay;
        main.s = detail.s = Math.min(T0, Math.max(g[k].hi, g[k1].hi) + STUB);
        main.a = detail.a = stAnchor[k];
        const v = (kk: number, u: number, yy: number) => {
          const [x, z] = at(kk, u);
          return [x, yy, z];
        };
        const out = [s.nx, 0, s.nz];
        const inn = [-s.nx, 0, -s.nz];
        const kTone = 0.93 + Math.abs(Math.sin(st[k].s * 0.37 + lineIndex)) * 0.12;
        // The outer face: the stone base (sloping out at its foot), the wall above to the parapet's top.
        if (two) {
          main.tint(spec.stone, kTone);
          main.quad(v(k, h + gl, B[k]), v(k1, h + gl, B[k1]), v(k1, h, band[k1]), v(k, h, band[k]), out);
          main.quad(v(k, -h, B[k]), v(k1, -h, B[k1]), v(k1, -h, band[k1]), v(k, -h, band[k]), inn);
        }
        const b0 = two ? band[k] : B[k];
        const b1 = two ? band[k1] : B[k1];
        main.tint(spec.upper, kTone);
        main.quad(v(k, h, b0), v(k1, h, b1), v(k1, h, T0 + ph), v(k, h, T0 + ph), out);
        main.quad(v(k, -h, b0), v(k1, -h, b1), v(k1, -h, T0), v(k, -h, T0), inn);
        // The walk, the parapet's inner face and its top.
        main.quad(v(k, -h, T0), v(k1, -h, T0), v(k1, h - p, T0), v(k, h - p, T0), [0, 1, 0]);
        main.quad(v(k, h - p, T0), v(k1, h - p, T0), v(k1, h - p, T0 + ph), v(k, h - p, T0 + ph), inn);
        main.quad(v(k, h - p, T0 + ph), v(k1, h - p, T0 + ph), v(k1, h, T0 + ph), v(k, h, T0 + ph), [0, 1, 0]);
        // Its solid for the occlusion: the body to the walk, the parapet on it.
        main.solids.push({ c: [at(k, -h), at(k1, -h), at(k1, h), at(k, h)], y0: Math.min(B[k], B[k1]), y1: T0 });
        main.solids.push({ c: [at(k, h - p), at(k1, h - p), at(k1, h), at(k, h)], y0: T0, y1: T0 + ph });
        // Ends: of the run, and of each stretch (back to back while both stand).
        if (k === 0 || st[k].boundary) cap(k, T0, [-s.tx, 0, -s.tz], main);
        if (k1 === N - 1 || st[k1].boundary) cap(k1, T0, [s.tx, 0, s.tz], main);
        else if (top[k1] < T0) {
          // A step down to the next segment: this one's face above it.
          const lo = top[k1];
          main.tint(spec.upper, kTone);
          main.quad(v(k1, -h, lo), v(k1, h - p, lo), v(k1, h - p, T0), v(k1, -h, T0), [s.tx, 0, s.tz]);
          main.quad(v(k1, h - p, lo + ph), v(k1, h, lo + ph), v(k1, h, T0 + ph), v(k1, h - p, T0 + ph), [s.tx, 0, s.tz]);
        }
        if (k > 0 && !st[k].boundary && top[k - 1] < T0) {
          const lo = top[k - 1];
          main.tint(spec.upper, kTone);
          main.quad(v(k, -h, lo), v(k, h - p, lo), v(k, h - p, T0), v(k, -h, T0), [-s.tx, 0, -s.tz]);
          main.quad(v(k, h - p, lo + ph), v(k, h, lo + ph), v(k, h, T0 + ph), v(k, h - p, T0 + ph), [-s.tx, 0, -s.tz]);
        }
        // Merlons along the parapet, spaced along the whole run.
        detail.tint(spec.upper, kTone);
        const sa = st[k].s - run.a;
        const sb = st[k1].s - run.a;
        const yb = T0 + ph;
        const yt = yb + spec.merlonH;
        for (let j = Math.floor(sa / spec.merlonEvery); j * spec.merlonEvery < sb; j++) {
          const m0 = Math.max(sa, j * spec.merlonEvery + 0.5);
          const m1 = Math.min(sb, j * spec.merlonEvery + 0.5 + spec.merlonW);
          if (m1 - m0 < 0.2) continue;
          const f0 = (m0 - sa) / (sb - sa);
          const f1 = (m1 - sa) / (sb - sa);
          const lerp = (f: number, u: number): XZ => {
            const a = at(k, u);
            const b = at(k1, u);
            return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
          };
          detail.prism([lerp(f0, h - p), lerp(f1, h - p), lerp(f1, h), lerp(f0, h)], [yb, yb, yb, yb], [yt, yt, yt, yt]);
        }
        // For the walk: the wall's length, as thick as it is.
        const [ax, az] = world(st[k].x, st[k].z);
        const [bx, bz] = world(st[k1].x, st[k1].z);
        collider.segs.push(ax, az, bx, bz);
        collider.half.push((h + gl * 0.5) * METER);
      }
      // Each stretch, as a piece to break.
      for (const [id, { k0, k1 }] of stretchInfo) {
        const a = st[k0];
        const b = st[k1];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const len = Math.hypot(dx, dz) || 1;
        let gy = 0;
        let ty = 0;
        for (let k = k0; k < k1; k++) {
          gy += g[k].mid;
          ty += top[k];
        }
        gy /= k1 - k0;
        ty /= k1 - k0;
        const [wx, wz] = world((a.x + b.x) / 2, (a.z + b.z) / 2);
        pieces.push({ x: wx, z: wz, y: y0 + gy * METER, yaw: -Math.atan2(dz, dx), w: len, h: ty + ph - gy, d: spec.thick, delay: o.delayOf(id), out: [(sgn * dz) / len, (-sgn * dx) / len] });
        pieceAnchor.push(stAnchor[k0]);
      }
      // Towers: at the corners, and along the straight lengths.
      // Clear of a gate's own towers at the run's ends.
      const margin = spec.towerW * 0.85 + spec.towerW / 2 + 2;
      let last = -Infinity;
      let towers = 0;
      for (let k = 0; k < N; k++) {
        const fromEnd = Math.min(st[k].s - run.a, run.b - st[k].s);
        if (!run.loop && fromEnd < margin) continue;
        const a = seg[k - 1] ?? (run.loop ? seg[N - 2] : null);
        const b = seg[k] ?? (run.loop ? seg[0] : null);
        const turn = a && b ? Math.acos(Math.max(-1, Math.min(1, a.tx * b.tx + a.tz * b.tz))) : 0;
        const corner = st[k].corner && turn > 0.35;
        if (!corner && st[k].s - last < spec.towerEvery) continue;
        if (st[k].s - last < spec.towerW + 2) continue;
        if (run.loop && k === N - 1) continue;
        last = st[k].s;
        if (++towers % 16 === 0) {
          yield rest("wall towers");
          resume();
        }
        let tx = (a?.tx ?? 0) + (b?.tx ?? 0);
        let tz = (a?.tz ?? 0) + (b?.tz ?? 0);
        const tl = Math.hypot(tx, tz) || 1;
        tx /= tl;
        tz /= tl;
        const nx = sgn * tz;
        const nz = -sgn * tx;
        const nearTop = Math.max(top[k - 1] ?? -Infinity, top[k] ?? -Infinity, top[k - 2] ?? -Infinity, top[k + 1] ?? -Infinity);
        const t = Math.ceil((nearTop + spec.towerUp) / spec.course) * spec.course;
        tower(spec, st[k].x, st[k].z, tx, tz, nx, nz, spec.towerW, -h - 0.5, h + spec.towerOut, t, o.delayOf(pieceOf[Math.min(k, N - 2)]), [nx, nz]);
      }
    }

    // The gates.
    for (const s of gateAt) {
      const q = pointAt(path, s);
      const nx = sgn * q.tz;
      const nz = -sgn * q.tx;
      const floor = ground(q.x, q.z);
      const [wx, wz] = world(q.x, q.z);
      gatesOut.push({ x: wx, z: wz, out: [nx, nz], y: y0 + floor * METER, line: lineIndex });
      if (o.gateModelWidth) continue;
      const id = pieceCount++;
      const delay = o.delayOf(id);
      // Two towers, the passage between them at the street's height, a lintel over it.
      let gh = -Infinity;
      for (const u of [-h, 0, h]) gh = Math.max(gh, ground(q.x + nx * u, q.z + nz * u));
      const T = Math.ceil(Math.max(gh + spec.height, floor + spec.passH + 2.5) / spec.course) * spec.course;
      const gw = spec.towerW * 0.85;
      const off = spec.pass / 2 + gw / 2;
      for (const side of [-1, 1])
        tower(spec, q.x + q.tx * side * off, q.z + q.tz * side * off, q.tx, q.tz, nx, nz, gw, -h - 1.5, h + spec.towerOut, T + spec.towerUp, delay, [nx, nz]);
      main.d = detail.d = delay;
      main.s = detail.s = Math.min(T, gh + STUB);
      main.a = detail.a = anchorAt(q.x, q.z, floor);
      const c = (a: number, u: number): XZ => [q.x + q.tx * a + nx * u, q.z + q.tz * a + nz * u];
      const w2 = spec.pass / 2 + 0.3;
      const y1 = floor + spec.passH;
      main.tint(spec.upper, 0.95);
      main.prism([c(-w2, -h), c(w2, -h), c(w2, h), c(-w2, h)], [y1, y1, y1, y1], [T, T, T, T], true);
      main.prism([c(-w2, h - spec.parapet), c(w2, h - spec.parapet), c(w2, h), c(-w2, h)], [T, T, T, T], [T + spec.parapetH, T + spec.parapetH, T + spec.parapetH, T + spec.parapetH]);
      // The doors, open against the passage's sides (dark wood).
      detail.tint("#4a3220", 1);
      const dh = y1 - 0.3;
      for (const side of [-1, 1]) {
        const a = side * (spec.pass / 2 - 0.2);
        detail.prism([c(a - 0.12, -0.2), c(a + 0.12, -0.2), c(a + 0.12, -0.2 - spec.pass / 2), c(a - 0.12, -0.2 - spec.pass / 2)], [floor - 0.2, floor - 0.2, floor - 0.2, floor - 0.2], [dh, dh, dh, dh]);
      }
    }
    if (houseS != null) {
      const q = pointAt(path, houseS);
      const [wx, wz] = world(q.x, q.z);
      house = { x: wx, z: wz, out: [sgn * q.tz, -sgn * q.tx] };
    }
    yield rest("wall gates");
    resume();
  }

  if (o.plan) {
    o.plan(collider, gatesOut);
    return null;
  }
  if (!main.n) return null;
  for (let i = 0; i < collider.segs.length; i += 2) {
    collider.minX = Math.min(collider.minX, collider.segs[i]);
    collider.maxX = Math.max(collider.maxX, collider.segs[i]);
    collider.minZ = Math.min(collider.minZ, collider.segs[i + 1]);
    collider.maxZ = Math.max(collider.maxZ, collider.segs[i + 1]);
  }
  for (const b of collider.boxes) {
    collider.minX = Math.min(collider.minX, b.x);
    collider.maxX = Math.max(collider.maxX, b.x);
    collider.minZ = Math.min(collider.minZ, b.z);
    collider.maxZ = Math.max(collider.maxZ, b.z);
  }
  const join = (a: Float32Array, b: Float32Array, k: number) => {
    const out = new Float32Array((main.n + detail.n) * k);
    out.set(a.subarray(0, main.n * k));
    out.set(b.subarray(0, detail.n * k), main.n * k);
    return out;
  };
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(join(main.pos, detail.pos, 3), 3));
  yield rest("wall arrays");
  resume();
  geometry.setAttribute("normal", new THREE.BufferAttribute(join(main.nor, detail.nor, 3), 3));
  yield rest("wall arrays");
  resume();
  geometry.setAttribute("color", new THREE.BufferAttribute(join(main.col, detail.col, 3), 3));
  yield rest("wall arrays");
  resume();
  geometry.setAttribute("aDelay", new THREE.BufferAttribute(join(main.delay, detail.delay, 1), 1));
  yield rest("wall arrays");
  resume();
  geometry.setAttribute("aStub", new THREE.BufferAttribute(join(main.stub, detail.stub, 1), 1));
  yield rest("wall arrays");
  resume();
  // Ambient occlusion by vertex (masonry.ts reads aAO): where towers meet
  // the curtain, under the parapets, between merlons, and the foot of each
  // face by the ground at its anchor. The merlons themselves (detail) are
  // left open: small, and dropped from afar. Worked out after the wall is
  // made, in steps (`occlusion`, run by the town's build: ~70 ms for
  // Jerusalén's walls in one go); open until then.
  const ao = new THREE.BufferAttribute(new Float32Array(main.n + detail.n), 1);
  geometry.setAttribute("aAO", ao);
  const solids = [...main.solids, ...detail.solids];
  const mainAnchor = main.anchor;
  const mainN = main.n;
  const built: CityWall = { geometry, detailStart: main.n, origin: [cx, y0, cz], pieces, collider, gates: gatesOut, house, tris: 0, ms: 0, aoMs: 0, relief: null!, occlusion: null! };
  built.occlusion = function* () {
    const t0 = performance.now();
    let ms = 0;
    const steps = prismOcclusionSteps(geometry.getAttribute("position").array as Float32Array, geometry.getAttribute("normal").array as Float32Array, solids, (v) => feet[mainAnchor[v]], ao.array as Float32Array, 0, mainN);
    for (;;) {
      const s0 = performance.now();
      const r = steps.next();
      ms += performance.now() - s0;
      if (r.done) break;
      yield r.value;
    }
    ao.needsUpdate = true;
    built.aoMs = ms;
    built.aoSpan = performance.now() - t0;
  };
  // The bounds from the plan (walls a few tens of metres high), not from every vertex.
  const bx = ((collider.minX + collider.maxX) / 2 - cx) / METER;
  const bz = ((collider.minZ + collider.maxZ) / 2 - cz) / METER;
  const r = Math.hypot(collider.maxX - collider.minX, collider.maxZ - collider.minZ) / 2 / METER + 20;
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(bx, 0, bz), Math.hypot(r, 150));
  const total = main.n + detail.n;
  const vertexAnchor = new Uint32Array(total);
  vertexAnchor.set(main.anchor.subarray(0, main.n));
  vertexAnchor.set(detail.anchor.subarray(0, detail.n), main.n);
  const position = geometry.getAttribute("position").array as Float32Array;
  const baseY = new Float32Array(total);
  for (let v = 0; v < total; v++) baseY[v] = position[v * 3 + 1];
  const relief = {
    anchors: new Float32Array(anchors),
    vertexAnchor,
    baseY,
    baseStub: (geometry.getAttribute("aStub").array as Float32Array).slice(),
    pieceAnchor: new Uint32Array(pieceAnchor),
    pieceY: new Float64Array(pieces.map((p) => p.y)),
    applied: new Float32Array(anchors.length / 3),
  };
  built.tris = total / 3;
  rest("");
  built.ms = ms;
  built.relief = relief;
  return built;
}

export type WallKeepOut = { boxes: WallCollider["boxes"]; hits: (x: number, z: number, yaw: number, hw: number, hd: number) => boolean };
/**
 * What the walls will take of the ground (their lengths, towers and gates),
 * known before they are built: a town's houses are set down first, and one
 * within a tower's block stood through it. The towers' places follow from
 * the line alone, never from the ground, so the wall built later stands
 * exactly here. Gives a test for a footprint (middle, turn, half sizes) and
 * the turned boxes it tests against.
 */
export function* wallKeepOut(o: WallOptions, gateModel?: [number, number]): Generator<string, WallKeepOut, undefined> {
  type Box = WallCollider["boxes"][number];
  const boxes: Box[] = [];
  const plan = (c: WallCollider, gates: CityWall["gates"]) => {
    boxes.push(...c.boxes);
    for (let i = 0, j = 0; i < c.segs.length; i += 4, j++) {
      const dx = c.segs[i + 2] - c.segs[i];
      const dz = c.segs[i + 3] - c.segs[i + 1];
      boxes.push({ x: c.segs[i] + dx / 2, z: c.segs[i + 1] + dz / 2, yaw: -Math.atan2(dz, dx), hw: Math.hypot(dx, dz) / 2, hd: c.half[j] });
    }
    // A gate that is a model is no part of the collider: its own footprint (m).
    if (gateModel) for (const g of gates) boxes.push({ x: g.x, z: g.z, yaw: Math.atan2(g.out[0], g.out[1]), hw: (gateModel[0] * METER) / 2, hd: (gateModel[1] * METER) / 2 });
  };
  yield* buildCityWallSteps({ ...o, plan });
  // In cells, each box in all it may touch: a town has over a thousand.
  const CELL = 30 * METER;
  const cells = new Map<string, Box[]>();
  const each = (x: number, z: number, r: number, visit: (key: string) => void) => {
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++)
      for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) visit(`${i},${j}`);
  };
  for (const b of boxes)
    each(b.x, b.z, Math.hypot(b.hw, b.hd), (key) => {
      const list = cells.get(key);
      if (list) list.push(b);
      else cells.set(key, [b]);
    });
  /** Two turned boxes overlap when no side of either separates them. */
  const overlap = (a: Box, b: Box) => {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    for (const q of [a, b]) {
      const o2 = q === a ? b : a;
      const c = Math.abs(Math.cos(a.yaw - b.yaw));
      const s = Math.abs(Math.sin(a.yaw - b.yaw));
      if (Math.abs(dx * Math.cos(q.yaw) - dz * Math.sin(q.yaw)) >= q.hw + o2.hw * c + o2.hd * s) return false;
      if (Math.abs(dx * Math.sin(q.yaw) + dz * Math.cos(q.yaw)) >= q.hd + o2.hw * s + o2.hd * c) return false;
    }
    return true;
  };
  return {
    boxes,
    hits(x: number, z: number, yaw: number, hw: number, hd: number) {
      const a: Box = { x, z, yaw, hw, hd };
      let hit = false;
      each(x, z, Math.hypot(hw, hd), (key) => (hit ||= !!cells.get(key)?.some((b) => overlap(a, b))));
      return hit;
    },
  };
}

/** The squares a wall's parts are listed by. */
const PART_CELL = 12 * METER;
const partKey = (i: number, j: number) => i * 4194304 + j;
/**
 * A wall's parts by the squares of ground they cover, made the first time
 * somebody walks near it: Babilonia's has nearly ten thousand, and each step
 * looked through them all. The segments by their number, then the boxes.
 */
const partsOf = new WeakMap<WallCollider, Map<number, number[]>>();
function partsIn(c: WallCollider) {
  const known = partsOf.get(c);
  if (known) return known;
  const cells = new Map<number, number[]>();
  const add = (n: number, x0: number, x1: number, z0: number, z1: number) => {
    for (let i = Math.floor(x0 / PART_CELL); i <= Math.floor(x1 / PART_CELL); i++)
      for (let j = Math.floor(z0 / PART_CELL); j <= Math.floor(z1 / PART_CELL); j++) {
        const list = cells.get(partKey(i, j));
        if (list) list.push(n);
        else cells.set(partKey(i, j), [n]);
      }
  };
  const s = c.segs;
  for (let i = 0, j = 0; i < s.length; i += 4, j++) {
    const h = c.half[j];
    add(j, Math.min(s[i], s[i + 2]) - h, Math.max(s[i], s[i + 2]) + h, Math.min(s[i + 1], s[i + 3]) - h, Math.max(s[i + 1], s[i + 3]) + h);
  }
  for (const [k, b] of c.boxes.entries()) {
    const cos = Math.abs(Math.cos(b.yaw));
    const sin = Math.abs(Math.sin(b.yaw));
    const rx = cos * b.hw + sin * b.hd;
    const rz = sin * b.hw + cos * b.hd;
    add(c.half.length + k, b.x - rx, b.x + rx, b.z - rz, b.z + rz);
  }
  partsOf.set(c, cells);
  return cells;
}

/** For the walk: is a body of radius r at x, z (world) inside a wall or a tower? */
export function wallBlocks(c: WallCollider, x: number, z: number, r: number) {
  const pad = r + 12 * METER;
  if (x < c.minX - pad || x > c.maxX + pad || z < c.minZ - pad || z > c.maxZ + pad) return false;
  const cells = partsIn(c);
  // (A part grown by r on its own sides reaches r times the root of two at its corners.)
  const reach = r * 1.4143;
  const i1 = Math.floor((x + reach) / PART_CELL);
  const j0 = Math.floor((z - reach) / PART_CELL);
  const j1 = Math.floor((z + reach) / PART_CELL);
  for (let i = Math.floor((x - reach) / PART_CELL); i <= i1; i++)
    for (let j = j0; j <= j1; j++) {
      const list = cells.get(partKey(i, j));
      if (list) for (const n of list) if (partBlocks(c, n, x, z, r)) return true;
    }
  return false;
}
/** The same of one part: a segment by its number, a box by its number after theirs. */
function partBlocks(c: WallCollider, n: number, x: number, z: number, r: number) {
  if (n < c.half.length) {
    const s = c.segs;
    const i = n * 4;
    const ax = s[i];
    const az = s[i + 1];
    const bx = s[i + 2];
    const bz = s[i + 3];
    const lim = c.half[n] + r;
    if ((x < ax - lim && x < bx - lim) || (x > ax + lim && x > bx + lim) || (z < az - lim && z < bz - lim) || (z > az + lim && z > bz + lim)) return false;
    // A box along the segment (not rounded at its ends: a gate's passage
    // starts right where the wall ends), as long as the body is wide.
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz) || 1e-9;
    const along = ((x - ax) * dx + (z - az) * dz) / len;
    return along >= -r && along <= len + r && Math.abs((x - ax) * dz - (z - az) * dx) / len < lim;
  }
  const b = c.boxes[n - c.half.length];
  const dx = x - b.x;
  const dz = z - b.z;
  if (Math.abs(dx) > b.hw + b.hd + r || Math.abs(dz) > b.hw + b.hd + r) return false;
  const lx = dx * Math.cos(b.yaw) - dz * Math.sin(b.yaw);
  const lz = dx * Math.sin(b.yaw) + dz * Math.cos(b.yaw);
  return Math.abs(lx) < b.hw + r && Math.abs(lz) < b.hd + r;
}
