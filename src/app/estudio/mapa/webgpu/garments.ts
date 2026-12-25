// What an alias wears over its base's body (aliases.ts, src/data/aliases.json
// `wears`): a turban, a crown of feathers, an apron, a load on the back. As
// webgpu/kit.ts, made in code from the body as it stands, on every level, and
// skinned by its bones: a hat takes the head's, a sash or an apron those of
// the cloth under each of its points. Drawn as one more part with the kit's
// material; the pieces are always shown, or only on the copies in one look.
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { ALIASES, lookOf, type Worn } from "../aliases";
import { runAll } from "../frameWork";
import { worn } from "./dress";
import { KIT_MATERIAL, LOOK_PIECE, band, bodyOf, kitPart, piece, torsoOf, type Body, type Part } from "./kit";

/** A colour of the data, worn as the cloth painted on the body is. */
const dyed = (h: string) => new THREE.Color().setRGB(...worn(h), THREE.SRGBColorSpace);
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const DEG = Math.PI / 180;
type Shade = (around: number, up: number) => number | THREE.Color;

const BIN = 0.02;
/** The body measured: points spread over its surface, its torso and its head. */
function measure(parts: Part[], H: number) {
  const body = bodyOf(parts);
  if (!body) return null;
  const torso = torsoOf(body, H);
  // Points over the triangles (a light level has few vertices to measure by), and the nearest corner of each.
  const pts: number[] = [];
  const own: number[] = [];
  let base = 0;
  for (const part of parts) {
    const g = part.geometry;
    if (!g.getAttribute("skinIndex")) continue;
    const n = g.getAttribute("position").count;
    const index = g.index;
    const tris = (index ? index.count : n) / 3;
    const at = (i: number) => base + (index ? index.getX(i) : i);
    const { pos } = body;
    // Plain numbers: with vectors and small arrays for each of ~8,000
    // triangles this alone took 15 ms, in the frame a person's file came.
    for (let t = 0; t < tris; t++) {
      const [c0, c1, c2] = [at(t * 3) * 3, at(t * 3 + 1) * 3, at(t * 3 + 2) * 3];
      const [ax, ay, az] = [pos[c0], pos[c0 + 1], pos[c0 + 2]];
      const [bx, by, bz] = [pos[c1], pos[c1 + 1], pos[c1 + 2]];
      const [cx, cy, cz] = [pos[c2], pos[c2 + 1], pos[c2 + 2]];
      const [ux, uy, uz] = [bx - ax, by - ay, bz - az];
      const [vx, vy, vz] = [cx - ax, cy - ay, cz - az];
      const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      const area = Math.sqrt(nx * nx + ny * ny + nz * nz) / 2;
      const m = Math.min(6, Math.max(1, Math.ceil(Math.sqrt(area / 0.0002))));
      for (let a = 0; a <= m; a++)
        for (let b = 0; a + b <= m; b++) {
          const w0 = a / m;
          const w1 = b / m;
          const w2 = (m - a - b) / m;
          pts.push(ax * w0 + bx * w1 + cx * w2, ay * w0 + by * w1 + cy * w2, az * w0 + bz * w1 + cz * w2);
          own.push((w0 >= w1 && w0 >= w2 ? c0 : w1 >= w2 ? c1 : c2) / 3);
        }
    }
    base += n;
  }
  const k = H / 1.75;
  let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < own.length; i++) {
    const [x, y, z] = [pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]];
    if (y < 0.92 * H || y > 0.98 * H) continue;
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    z0 = Math.min(z0, z);
    z1 = Math.max(z1, z);
  }
  const head = V((x0 + x1) / 2, 0.95 * H, (z0 + z1) / 2);
  // The torso's points by height, a step of BIN each: `surface` asks for a
  // hand's breadth of them, hundreds of times a garment.
  const bins: number[][] = [];
  for (let i = 0; i < own.length; i++) if (torso[own[i]]) (bins[Math.max(0, Math.floor(pts[i * 3 + 1] / BIN))] ??= []).push(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]);
  return { body, torso, pts, own, bins, H, k, head };
}
type Fit = NonNullable<ReturnType<typeof measure>>;

type Shell = {
  /** Its rows, from the first to the last: height (share of the body's), how far off the surface (metres), narrowed to this share (1). */
  rows: [up: number, off: number, narrow?: number][];
  /** The stretch around it, degrees from the front toward the left; all round without it. */
  arc?: [number, number];
  /** Measured on the torso only (no arms), about its own axis; else on the head's. */
  torso?: boolean;
  /** At most this far from the axis (metres at 1.75 m tall): a cloth from the head doesn't take the shoulders' width. */
  reach?: number;
  /** Closed over the top, this far above the crown. */
  apex?: number;
  colour: THREE.Color;
  shade?: Shade;
  segments: number;
};

/** A sheet laid over the body: at each height and angle, just off the surface there. */
function shell(fit: Fit, o: Shell, kit: number) {
  const { H, k, pts, own, body, torso, head } = fit;
  const open = !!o.arc;
  const [a0, a1] = o.arc ?? [0, 360];
  const n = Math.max(3, Math.round((o.segments * (a1 - a0)) / 360));
  const axis = { x: o.torso ? 0 : head.x, z: head.z };
  if (o.torso) {
    let sum = 0;
    let c = 0;
    const mid = (o.rows[0][0] + o.rows[o.rows.length - 1][0]) / 2;
    for (let i = 0; i < own.length; i++)
      if (torso[own[i]] && Math.abs(pts[i * 3 + 1] / H - mid) < 0.05) {
        sum += pts[i * 3 + 2];
        c++;
      }
    if (c) axis.z = sum / c;
  }
  const cols = n + 1;
  const pos: THREE.Vector3[] = [];
  const radii: number[][] = [];
  const from = a0 * DEG;
  const step = ((a1 - a0) / n) * DEG;
  const wide = Math.max((a1 - a0) / n, 14) * 0.6 * DEG;
  const reach = Math.ceil(wide / step) + 1;
  const turn = (2 * Math.PI) / step;
  const far = new Float64Array(cols);
  for (const [up] of o.rows) {
    const y = up * H;
    far.fill(0);
    for (let i = 0; i < own.length; i++) {
      if (Math.abs(pts[i * 3 + 1] - y) > 0.018 * k) continue;
      if (o.torso && !torso[own[i]]) continue;
      const dx = pts[i * 3] - axis.x;
      const dz = pts[i * 3 + 2] - axis.z;
      const d = dx * dx + dz * dz;
      const a = Math.atan2(dx, dz);
      // Only the columns near it, where the sheet closes on itself too: every
      // point against every column took most of a garment's 25-40 ms.
      const at = (a - from) / step;
      for (let c = at - Math.floor(at / turn) * turn - turn; c < cols + reach; c += turn)
        for (let j = Math.max(0, Math.floor(c) - reach); j <= Math.min(cols - 1, Math.ceil(c) + reach); j++) {
          if (d <= far[j]) continue;
          let off = Math.abs(a - (a0 + ((a1 - a0) * j) / n) * DEG) % (2 * Math.PI);
          if (off > Math.PI) off = 2 * Math.PI - off;
          if (off < wide) far[j] = d;
        }
    }
    const row = Array.from(far, Math.sqrt);
    const known = row.filter((r) => r > 0);
    const above = radii[radii.length - 1];
    const mean = known.length ? known.reduce((a, b) => a + b, 0) / known.length : above ? above.reduce((a, b) => a + b, 0) / cols : 0.1 * k;
    const limit = (o.reach ?? 1) * k;
    for (let j = 0; j < cols; j++) row[j] = Math.min(limit, row[j] || mean);
    // Cloth bridges the hollows between.
    radii.push(
      row.map((r, j) => {
        const l = open ? row[Math.max(0, j - 1)] : row[(j - 1 + n) % n];
        const q = open ? row[Math.min(n, j + 1)] : row[(j + 1) % n];
        return Math.max(r, (l + q) / 2);
      })
    );
  }
  o.rows.forEach(([up, off, narrow = 1], i) => {
    for (let j = 0; j < cols; j++) {
      const a = (a0 + ((a1 - a0) * j) / n) * DEG;
      const r = radii[i][j] * narrow + off * k;
      pos.push(V(axis.x + Math.sin(a) * r, up * H, axis.z + Math.cos(a) * r));
    }
  });
  const index: number[] = [];
  const quad = (a: number, b: number, c: number, d: number) => index.push(a, b, c, a, c, d);
  // Outward whichever way the rows run.
  const upward = o.rows[o.rows.length - 1][0] > o.rows[0][0];
  for (let i = 0; i + 1 < o.rows.length; i++)
    for (let j = 0; j < n; j++) {
      const p = i * cols + j;
      if (upward) quad(p, p + 1, p + cols + 1, p + cols);
      else quad(p + cols, p + cols + 1, p + 1, p);
    }
  if (o.apex != null) {
    const top = pos.length;
    const last = (o.rows.length - 1) * cols;
    // Clear of the head it covers.
    let crown = 0;
    for (let i = 0; i < own.length; i++) if (Math.hypot(pts[i * 3] - axis.x, pts[i * 3 + 2] - axis.z) < 0.06 * k) crown = Math.max(crown, pts[i * 3 + 1]);
    pos.push(V(axis.x, Math.max(crown, o.rows[o.rows.length - 1][0] * H) + o.apex * k, axis.z));
    for (let j = 0; j < n; j++) index.push(last + j, last + j + 1, top);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos.flatMap((p) => [p.x, p.y, p.z]), 3));
  g.setIndex(index);
  g.computeVertexNormals();
  let flat = g.toNonIndexed();
  if (open) {
    // Seen from inside too (a cloth hanging open): the same faces turned over.
    const m = index.length;
    const twice = new THREE.BufferGeometry();
    for (const name of ["position", "normal"]) {
      const from = flat.getAttribute(name).array;
      const to = new Float32Array(m * 6);
      to.set(from);
      const sign = name === "normal" ? -1 : 1;
      for (let v = 0; v < m; v++) {
        const w = v - (v % 3) + (2 - (v % 3));
        for (let c = 0; c < 3; c++) to[(m + v) * 3 + c] = sign * from[w * 3 + c];
      }
      twice.setAttribute(name, new THREE.Float32BufferAttribute(to, 3));
    }
    for (let v = 0; v < m; v++) index.push(index[v - (v % 3) + (2 - (v % 3))]);
    flat = twice;
  }
  const count = flat.getAttribute("position").count;
  const colours = new Float32Array(count * 3);
  const tint = new THREE.Color();
  for (let v = 0; v < count; v++) {
    const at = index[v];
    const top = at >= cols * o.rows.length;
    const s = o.shade?.(top ? 0 : (at % cols) / n, top ? 1 : Math.floor(at / cols) / Math.max(1, o.rows.length - 1)) ?? 1;
    if (typeof s === "number") tint.copy(o.colour).multiplyScalar(s);
    else tint.copy(s);
    colours.set([tint.r, tint.g, tint.b], v * 3);
  }
  const headAt = o.torso ? 0 : headBone(fit);
  return finish(flat, colours, body, (p) => (o.torso ? softly(fit, p) : headAt), kit);
}

/** The body vertex a hat rides on. */
const headBone = ({ body, head, H }: Fit) => nearest(body, V(head.x, 0.97 * H, head.z));
/** The torso vertex nearest a point of a cloth: it moves as the robe under it. */
const softly = ({ body, torso }: Fit, p: THREE.Vector3) => nearest(body, p, torso);
function nearest(body: Body, p: THREE.Vector3, only?: Uint8Array) {
  let best = 0;
  let bestD = Infinity;
  const { pos, count } = body;
  const { x, y, z } = p;
  for (let v = 0; v < count; v++) {
    // By height first: most of the body is already too far.
    const dy = pos[v * 3 + 1] - y;
    if (dy * dy >= bestD || (only && !only[v])) continue;
    const d = (pos[v * 3] - x) ** 2 + dy ** 2 + (pos[v * 3 + 2] - z) ** 2;
    if (d < bestD) {
      bestD = d;
      best = v;
    }
  }
  return best;
}
/** A cloth's colours, its bones (those of the body vertex `ride` gives for each point) and its piece number. */
function finish(g: THREE.BufferGeometry, colours: Float32Array, body: Body, ride: (p: THREE.Vector3) => number, kit: number) {
  const pos = g.getAttribute("position");
  const n = pos.count;
  const index = new Uint16Array(n * 4);
  const weight = new Float32Array(n * 4);
  const p = new THREE.Vector3();
  const seen = new Map<string, number>();
  for (let v = 0; v < n; v++) {
    p.fromBufferAttribute(pos, v);
    const key = `${p.x.toFixed(4)},${p.y.toFixed(4)},${p.z.toFixed(4)}`;
    let b = seen.get(key);
    if (b === undefined) seen.set(key, (b = ride(p)));
    index.set(body.index.subarray(b * 4, b * 4 + 4), v * 4);
    weight.set(body.weight.subarray(b * 4, b * 4 + 4), v * 4);
  }
  g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(index, 4));
  g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(weight, 4));
  g.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
  g.setAttribute("kit", new THREE.Float32BufferAttribute(new Float32Array(n).fill(kit), 1));
  return g;
}

type Make = (fit: Fit, colour: THREE.Color, kit: number, light: boolean) => THREE.BufferGeometry[];
const darker = (c: THREE.Color, by: number) => c.clone().multiplyScalar(by);
const folds =
  (n: number, deep: number): Shade =>
  (a) =>
    1 - deep * (0.5 + 0.5 * Math.sin(a * n * Math.PI * 2));
const seg = (light: boolean, n = 22) => (light ? 9 : n);

/** The torso's surface in front (1) or behind (-1) at a height, near x. */
function surface(fit: Fit, x: number, y: number, dir: number) {
  let best = 0;
  const [wide, tall] = [0.035 * fit.k, 0.03 * fit.k];
  for (let i = Math.max(0, Math.floor((y - tall) / BIN)); i <= Math.floor((y + tall) / BIN); i++) {
    const bin = fit.bins[i];
    if (!bin) continue;
    for (let v = 0; v < bin.length; v += 3) {
      if (Math.abs(bin[v] - x) > wide || Math.abs(bin[v + 1] - y) > tall) continue;
      best = dir > 0 ? Math.max(best, bin[v + 2]) : Math.min(best, bin[v + 2]);
    }
  }
  return best;
}
/** The torso's half width at a height, on a side. */
function half(fit: Fit, y: number, s: number) {
  let best = 0.1 * fit.k;
  for (let i = 0; i < fit.own.length; i++) if (fit.torso[fit.own[i]] && Math.abs(fit.pts[i * 3 + 1] - y) < 0.03 * fit.k) best = Math.max(best, fit.pts[i * 3] * s);
  return Math.min(best, 0.23 * fit.k);
}
/** The top of the shoulder at x. */
function shoulder(fit: Fit, x: number) {
  let top = 0.7 * fit.H;
  for (let i = 0; i < fit.own.length; i++) if (Math.abs(fit.pts[i * 3] - x) < 0.03 * fit.k && fit.pts[i * 3 + 1] < 0.855 * fit.H) top = Math.max(top, fit.pts[i * 3 + 1]);
  return top;
}
/** A hand: the outermost of the arm, hanging. */
function hand(fit: Fit, s: number) {
  const { pts, own, torso, H, k } = fit;
  let out = 0;
  const arm = (i: number) => !torso[own[i]] && pts[i * 3] * s > 0.08 * k && pts[i * 3 + 1] > 0.38 * H && pts[i * 3 + 1] < 0.52 * H;
  for (let i = 0; i < own.length; i++) if (arm(i)) out = Math.max(out, pts[i * 3] * s);
  const sum = V(0, 0, 0);
  let n = 0;
  for (let i = 0; i < own.length; i++)
    if (arm(i) && pts[i * 3] * s > out - 0.09 * k) {
      sum.add(V(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]));
      n++;
    }
  return n ? sum.multiplyScalar(1 / n) : V(s * 0.28 * k, 0.46 * H, 0.02);
}
const cap =
  (sides: [number, number][], apex: number, shade?: Shade, rows: Shell["rows"] = [...sides, [1.0, sides[sides.length - 1][1] * 0.9, 0.7]]): Make =>
  (fit, colour, kit, light) => [shell(fit, { rows: light ? rows.filter((_, i) => i % 2 === 0 || i === rows.length - 1) : rows, apex, colour, shade, segments: seg(light) }, kit)];
/** A cloth or a head of hair hanging from the head. */
const drape =
  (arc: [number, number], rows: [number, number][], reach: number, shade?: Shade): Make =>
  (fit, colour, kit, light) => [shell(fit, { rows, arc, reach, colour, shade, segments: light ? 14 : 34 }, kit)];
/** A band over one shoulder and round to the other hip, front and back: a strip of cloth laid along the body. */
const cross =
  (wide: number): Make =>
  (fit, colour, kit, light) => {
    const { H, k, body } = fit;
    const from = V(half(fit, 0.6 * H, 1) * 0.92, 0.585 * H, 0);
    const sx = -0.1 * k;
    const end = V(sx, shoulder(fit, sx) + 0.014 * k, 0);
    const steps = light ? 4 : 12;
    const along = end.clone().sub(from).normalize();
    // Its edges lie across its length, up and down the body.
    const across = V(along.y, -along.x, 0).multiplyScalar((wide * k) / 2);
    const pos: number[] = [];
    const push = (...p: THREE.Vector3[]) => p.forEach((q) => pos.push(q.x, q.y, q.z));
    for (const dir of [1, -1]) {
      const edge = (t: number, side: number) => {
        const p = from.clone().lerp(end, t).addScaledVector(across, side);
        // Off the body where the middle of the band is, so it lies flat, closing over the shoulder and the hip.
        const mid = from.clone().lerp(end, t);
        const off = surface(fit, mid.x, mid.y, dir) + dir * 0.02 * k;
        return p.setZ(off * (t > 0.9 ? 1 - (t - 0.9) * 8 : 1));
      };
      for (let i = 0; i < steps; i++) {
        const [a, b, c, d] = [edge(i / steps, -1), edge(i / steps, 1), edge((i + 1) / steps, 1), edge((i + 1) / steps, -1)];
        push(a, b, c, a, c, d, c, b, a, d, c, a);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    const colours = new Float32Array(pos.length);
    for (let v = 0; v < pos.length / 3; v++) {
      const s = 0.93 + 0.07 * Math.sin(pos[v * 3 + 1] * 60);
      colours.set([colour.r * s, colour.g * s, colour.b * s], v * 3);
    }
    return [finish(g, colours, body, (p) => softly(fit, p), kit)];
  };
const apron =
  (from: number, to: number): Make =>
  (fit, colour, kit, light) => [
    shell(
      fit,
      {
        rows: (light ? [0, 1] : [0, 0.2, 0.4, 0.6, 0.8, 1]).map((t): [number, number] => [from + (to - from) * t, 0.034 + 0.012 * t]),
        arc: [-58, 58],
        torso: true,
        colour,
        shade: folds(3, 0.12),
        segments: light ? 16 : 36,
      },
      kit
    ),
  ];
const sash: Make = (fit, colour, kit, light) => {
  const { H, k, body } = fit;
  const out = [shell(fit, { rows: [[0.562, 0.002], [0.572, 0.016], [0.598, 0.016], [0.608, 0.002]], torso: true, colour, shade: (_, up) => 0.82 + 0.18 * up, segments: seg(light, 26) }, kit)];
  // The ends hanging from its knot.
  const x = 0.06 * k;
  const top = V(x, 0.575 * H, surface(fit, x, 0.575 * H, 1) + 0.026 * k);
  const foot = V(x + 0.015 * k, 0.42 * H, surface(fit, x, 0.43 * H, 1) + 0.024 * k);
  out.push(piece(band(top, foot, 0.055 * k, 0.01 * k), darker(colour, 0.9), body, V(x, 0.56 * H, top.z), kit));
  return out;
};
const lathe = (k: number, points: [number, number][], n: number) => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r * k, y * k)), n);
const headband: Make = (fit, colour, kit, light) => [shell(fit, { rows: [[0.937, 0], [0.94, 0.009], [0.957, 0.009], [0.96, 0]], colour, segments: seg(light) }, kit)];
const ROPE = new THREE.Color("#6b4f30");

const MAKE: Record<string, Make> = {
  // --- On the head ---
  headband,
  knitCap: cap([[0.93, 0.004], [0.94, 0.014], [0.955, 0.016], [0.97, 0.016], [0.985, 0.016]], 0.02, folds(11, 0.22)),
  // The Persians' tall fluted cap, a little wider at its flat top.
  flutedCap: (fit, colour, kit, light) => [
    shell(fit, { rows: [[0.922, 0.004], [0.93, 0.015], [0.965, 0.016], [1.0, 0.02], [1.022, 0.025], [1.026, 0.018]], apex: 0.003, colour, shade: (a, up) => (up > 0.95 ? 0.6 : 0.5 + 0.5 * Math.abs(Math.cos(a * Math.PI * 14))), segments: light ? 14 : 84 }, kit),
  ],
  // Wound round the head: each turn a lit ridge.
  turban: cap([[0.925, 0.004], [0.936, 0.022], [0.95, 0.034], [0.964, 0.037], [0.98, 0.034]], 0.026, (a, up) => 0.82 + 0.18 * Math.sin((a * 2 + up * 2.6) * Math.PI * 2)),
  headscarf: (fit, colour, kit, light) => {
    const { H, k, head, body } = fit;
    const back = head.z - 0.105 * k;
    const ride = V(head.x, 0.97 * H, head.z);
    return [
      ...cap([[0.935, 0.004], [0.943, 0.013], [0.96, 0.014], [0.98, 0.015]], 0.02, folds(5, 0.15))(fit, colour, kit, light),
      piece(band(V(head.x + 0.02 * k, 0.94 * H, back), V(head.x + 0.045 * k, 0.86 * H, back - 0.035 * k), 0.05 * k, 0.012 * k), darker(colour, 0.85), body, ride, kit),
      piece(band(V(head.x - 0.01 * k, 0.94 * H, back), V(head.x - 0.03 * k, 0.875 * H, back - 0.03 * k), 0.045 * k, 0.012 * k), darker(colour, 0.75), body, ride, kit),
    ];
  },
  headcloth: (fit, colour, kit, light) => [
    ...cap([[0.94, 0.006], [0.95, 0.015], [0.97, 0.016], [0.985, 0.018]], 0.024)(fit, colour, kit, light),
    ...drape([82, 278], [[0.955, 0.014], [0.92, 0.02], [0.88, 0.032], [0.84, 0.05], [0.8, 0.06]], 0.155, folds(7, 0.2))(fit, colour, kit, light),
    ...headband(fit, darker(colour, 0.45), kit, light),
  ],
  // Hair to the shoulders, in rows of curls (Assyrians and Babylonians).
  locks: drape([88, 272], [[0.935, 0.004], [0.915, 0.018], [0.895, 0.03], [0.875, 0.036], [0.857, 0.034], [0.845, 0.022]], 0.115, (a, up) => 1 + 0.9 * Math.max(0, Math.sin(a * 40)) * (Math.round(up * 5) % 2 ? 1 : 0.35)),
  longHair: drape([95, 265], [[0.95, 0.006], [0.91, 0.016], [0.87, 0.02], [0.82, 0.03], [0.76, 0.045], [0.7, 0.05]], 0.15, folds(9, 0.35)),
  // Egyptian: to the shoulders, cut straight, a fringe over the brow.
  bobWig: (fit, colour, kit, light) => [
    ...cap([[0.94, 0.006], [0.948, 0.02], [0.965, 0.024], [0.985, 0.024]], 0.026, folds(16, 0.3))(fit, colour, kit, light),
    ...drape([52, 308], [[0.955, 0.022], [0.92, 0.03], [0.885, 0.038], [0.85, 0.045]], 0.15, folds(18, 0.35))(fit, colour, kit, light),
  ],
  hairKnot: (fit, colour, kit, light) => {
    const { H, k, head, body } = fit;
    const g = new THREE.SphereGeometry(0.05 * k, light ? 5 : 10, light ? 4 : 7);
    g.scale(1, 0.85, 1);
    g.translate(head.x, 0.95 * H, head.z - 0.13 * k);
    return [piece(g, colour, body, V(head.x, 0.97 * H, head.z), kit)];
  },
  // The Philistines' headdress in the Egyptian reliefs: a band and upright plumes.
  featherCrown: (fit, colour, kit, light) => {
    const { H, k, head, body } = fit;
    const out = [shell(fit, { rows: [[0.93, 0], [0.934, 0.014], [0.956, 0.016], [0.96, 0.004]], colour: new THREE.Color("#7a5230"), segments: seg(light) }, kit)];
    const n = light ? 11 : 26;
    for (let i = 0; i < n; i++) {
      const g = new THREE.BoxGeometry((light ? 0.05 : 0.021) * k, 0.125 * k, 0.007 * k);
      g.translate(0, 0.0625 * k, 0);
      g.rotateX(0.16);
      g.translate(0, 0, 0.098 * k);
      g.rotateY((i / n) * Math.PI * 2);
      g.translate(head.x, 0.955 * H, head.z);
      out.push(piece(g, i % 2 ? colour : darker(colour, 0.78), body, V(head.x, 0.97 * H, head.z), kit));
    }
    return out;
  },
  // Long, cut square, in rows of curls.
  squareBeard: (fit, colour, kit, light) => {
    const { H, k, head } = fit;
    let front = head.z;
    for (let i = 0; i < fit.own.length; i++) if (Math.abs(fit.pts[i * 3] - head.x) < 0.03 && Math.abs(fit.pts[i * 3 + 1] - 0.885 * H) < 0.02) front = Math.max(front, fit.pts[i * 3 + 2]);
    const g = new THREE.BoxGeometry(0.084 * k, 0.115 * k, 0.046 * k, light ? 1 : 6, light ? 2 : 9, 1).toNonIndexed();
    const pos = g.getAttribute("position");
    const colours = new Float32Array(pos.count * 3);
    for (let v = 0; v < pos.count; v++) {
      const [x, y] = [pos.getX(v), pos.getY(v)];
      const s = Math.round(y / (0.0145 * k)) % 2 ? 1.5 : 0.9;
      colours.set([colour.r * s, colour.g * s, colour.b * s], v * 3);
      // Narrower at the chin.
      pos.setX(v, x * (0.96 - 0.8 * (y / k)));
    }
    g.translate(head.x, 0.822 * H, front - 0.024 * k);
    g.computeVertexNormals();
    const at = headBone(fit);
    return [finish(g, colours, fit.body, () => at, kit)];
  },
  // A shaved head (the Egyptians): smooth skin over the hair.
  // Over the brow only from the hairline up, behind down to the nape.
  shavenHead: (fit, colour, kit, light) => [
    ...cap([[0.936, 0], [0.952, 0.005], [0.972, 0.005], [0.985, 0.004]], 0.008)(fit, colour, kit, light),
    ...drape([78, 282], [[0.965, 0.004], [0.94, 0.005], [0.915, 0.006], [0.89, 0.006], [0.872, 0]], 0.125)(fit, colour, kit, light),
  ],
  // --- On the body ---
  sash,
  crossSash: cross(0.085),
  shawl: cross(0.15),
  // A chain round the neck and down the breast, its links one by one (Génesis 41:42).
  chain: (fit, colour, kit, light) => {
    const { H, k, body } = fit;
    const n = light ? 14 : 34;
    const at = (a: number) => {
      // From behind the neck (a = 0) over the shoulders to the breastbone (π).
      const x = Math.sin(a) * 0.115 * k;
      const down = (1 - Math.cos(a)) / 2;
      const y = H * (0.835 - 0.15 * down ** 1.6);
      return V(x, Math.max(y, Math.abs(a - Math.PI) > 1.9 ? shoulder(fit, x) + 0.012 * k : 0), 0);
    };
    return Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      const p = at(a);
      const front = Math.cos(a) < 0.1;
      p.z = surface(fit, p.x, Math.min(p.y, 0.8 * H), front ? 1 : -1) * (Math.abs(Math.cos(a)) < 0.35 ? 0.55 : 1) + (front ? 0.045 : -0.014) * k;
      const g = new THREE.SphereGeometry(0.0165 * k, light ? 4 : 7, light ? 3 : 5);
      if (!light) g.scale(i % 2 ? 1.25 : 0.8, i % 2 ? 0.8 : 1.25, 0.8);
      g.translate(p.x, p.y, p.z);
      return piece(g, i % 2 ? colour : darker(colour, 0.72), body, V(p.x, Math.min(p.y, 0.8 * H), p.z), kit);
    });
  },
  // A king's tall cap: a band, straight sides, a small point.
  royalCap: (fit, colour, kit, light) => [
    ...cap([[0.93, 0.006], [0.945, 0.02], [0.97, 0.022], [0.995, 0.02], [1.03, 0.014]], 0.05, (_, up) => (up < 0.3 ? 1 : 0.82))(fit, colour, kit, light),
    ...headband(fit, darker(colour, 1.15), kit, light),
  ],
  // The dead bound in linen: his face in a cloth, strips wound round him (Juan 11:44).
  boundHead: cap([[0.79, 0.004], [0.812, 0.03], [0.835, 0.024], [0.855, 0.014], [0.875, 0.016], [0.9, 0.018], [0.925, 0.018], [0.95, 0.018], [0.975, 0.018]], 0.016, (a, up) => 0.66 + 0.34 * Math.abs(Math.sin((up * 3.4 + 0.2 * Math.sin(a * Math.PI * 2)) * Math.PI))),
  windings: (fit, colour, kit, light) => {
    const n = light ? 8 : 33;
    const rows = Array.from({ length: n }, (_, i) => i / (n - 1));
    return [shell(fit, { rows: rows.map((t): [number, number] => [0.4 + 0.4 * t, 0.012 + 0.012 * ((t * 8) % 1)]), torso: true, colour, shade: (_, up) => 0.68 + 0.32 * ((up * 8) % 1), segments: seg(light, 26) }, kit)];
  },
  // The Canaanites' wrapped kilt, in woven stripes, round the whole hips.
  stripedKilt: (fit, colour, kit, light) => {
    // A stripe has rows of its own, so its edges are sharp.
    const stripes = [colour, new THREE.Color("#8e3b2e"), colour, new THREE.Color("#a5702f")];
    const n = 13;
    const rows = Array.from({ length: n * 2 }, (_, i) => (i % 2 ? (i + 1) / 2 : i / 2) / n);
    return [shell(fit, { rows: rows.map((t): [number, number] => [0.578 - 0.19 * t, 0.014 + 0.03 * t]), torso: true, colour, shade: (_, up) => stripes[Math.floor(Math.round(up * (n * 2 - 1)) / 2) % 4], segments: seg(light, 30) }, kit)];
  },
  // A priest's linen: fine pleats from the waist to the shins (Perspicacia «Sacerdote»: linen, a shaved head, sandals).
  pleatedLinen: (fit, colour, kit, light) => {
    const rows: [number, number][] = [[0.585, 0.004], [0.572, 0.016], [0.5, 0.022], [0.4, 0.032], [0.3, 0.042], [0.2, 0.05]];
    return [shell(fit, { rows, torso: true, reach: 0.24, colour, shade: (a, up) => (up < 0.15 ? 0.82 : 0.74 + 0.26 * Math.abs(Math.sin(a * Math.PI * 26))), segments: light ? 14 : 78 }, kit)];
  },
  // Gold rings in the ears (the Midianites, Jueces 8:24-26; Perspicacia «Arete»).
  earrings: (fit, colour, kit, light) => {
    const { H, k, head, body } = fit;
    const out: THREE.BufferGeometry[] = [];
    let wide = 0.07 * k;
    for (let i = 0; i < fit.own.length; i++) if (Math.abs(fit.pts[i * 3 + 1] - 0.915 * H) < 0.015 * k && Math.abs(fit.pts[i * 3 + 2] - head.z) < 0.03 * k) wide = Math.max(wide, Math.min(0.095 * k, Math.abs(fit.pts[i * 3] - head.x)));
    for (const s of [1, -1]) {
      const ring = new THREE.TorusGeometry(0.02 * k, 0.0045 * k, light ? 3 : 5, light ? 6 : 12);
      ring.translate(head.x + s * (wide + 0.004 * k), 0.895 * H, head.z + 0.01 * k);
      out.push(piece(ring, colour, body, V(head.x, 0.97 * H, head.z), kit));
    }
    return out;
  },
  clayApron: apron(0.62, 0.35),
  // Over a child's short tunic, down to the shins; it swings with the tunic's hem.
  skirt: (fit, colour, kit, light) => {
    const g = shell(fit, { rows: [[0.55, 0.004], [0.48, 0.016], [0.4, 0.026], [0.3, 0.05], [0.2, 0.068]], torso: true, reach: 0.2, colour, shade: folds(9, 0.2), segments: seg(light, 26) }, kit);
    const p = new THREE.Vector3();
    const [pos, index, weight] = ["position", "skinIndex", "skinWeight"].map((name) => g.getAttribute(name));
    for (let v = 0; v < pos.count; v++) {
      p.fromBufferAttribute(pos, v);
      if (p.y > 0.42 * fit.H) continue;
      const b = softly(fit, p.setY(0.42 * fit.H));
      for (let c = 0; c < 4; c++) {
        index.setComponent(v, c, fit.body.index[b * 4 + c]);
        weight.setComponent(v, c, fit.body.weight[b * 4 + c]);
      }
    }
    return [g];
  },
  // --- Carried ---
  plank: (fit, colour, kit) => {
    const { k, body } = fit;
    const x = -0.15 * k;
    const y = shoulder(fit, x) + 0.02 * k;
    return [0, 1].map((i) => {
      const g = new THREE.BoxGeometry(0.13 * k, 0.028 * k, 2.1 * k);
      g.rotateX(0.05);
      g.translate(x - i * 0.025 * k, y + i * 0.03 * k, 0.12 * k);
      return piece(g, i ? darker(colour, 0.85) : colour, body, V(x, y, 0), kit);
    });
  },
  load: (fit, colour, kit, light) => {
    const { H, k, body } = fit;
    const y = 0.79 * H;
    const back = surface(fit, 0, 0.74 * H, -1);
    const ride = V(0, 0.74 * H, back);
    const g = new THREE.SphereGeometry(1, light ? 7 : 14, light ? 5 : 10);
    // A full sack, lumpy and sagging, not a ball.
    const bag = g.getAttribute("position");
    for (let v = 0; v < bag.count; v++) {
      const [x, y, z] = [bag.getX(v), bag.getY(v), bag.getZ(v)];
      // Drawn in toward its tied mouth, full below.
      const r = 1 + 0.12 * Math.sin(x * 6 + y * 3) * Math.sin(z * 5 - y * 4) - (y > 0 ? 0.42 * y * y : 0);
      bag.setXYZ(v, Math.sign(x) * Math.abs(x) ** 0.8 * r, y * (y > 0 ? 1.05 : 0.92), Math.sign(z) * Math.abs(z) ** 0.85 * r);
    }
    g.computeVertexNormals();
    g.scale(0.25 * k, 0.21 * k, 0.17 * k);
    g.translate(0, y, back - 0.14 * k);
    const out = [piece(g, colour, body, ride, kit)];
    for (const s of [1, -1]) {
      const x = s * 0.1 * k;
      const top = V(x, shoulder(fit, x) + 0.012 * k, -0.01 * k);
      out.push(piece(band(V(x, y + 0.1 * k, back - 0.05 * k), top, 0.028 * k, 0.014 * k), ROPE, body, ride, kit));
      out.push(piece(band(top, V(x * 1.1, 0.68 * H, surface(fit, x, 0.68 * H, 1) + 0.012 * k), 0.028 * k, 0.014 * k), ROPE, body, ride, kit));
    }
    // Its mouth gathered and tied, the cloth flaring above the cord.
    const mouth = lathe(k, [[0.1, -0.04], [0.045, 0.02], [0.028, 0.045], [0.045, 0.075], [0.062, 0.1], [0.04, 0.094]], light ? 6 : 11);
    mouth.translate(0, y + 0.19 * k, back - 0.14 * k);
    out.push(piece(mouth, darker(colour, 0.9), body, ride, kit));
    const tie = new THREE.TorusGeometry(0.031 * k, 0.009 * k, 4, light ? 6 : 10).rotateX(Math.PI / 2);
    tie.translate(0, y + 0.235 * k, back - 0.14 * k);
    out.push(piece(tie, ROPE, body, ride, kit));
    // Tied round the sack.
    for (const dx of [-0.09, 0.09]) {
      const ring = new THREE.TorusGeometry(1, 0.055, 4, light ? 8 : 16);
      ring.rotateY(Math.PI / 2);
      ring.scale(0.16 * k, 0.2 * k, 0.162 * k);
      ring.translate(dx * k, y, back - 0.14 * k);
      out.push(piece(ring, ROPE, body, ride, kit));
    }
    return out;
  },
  pot: (fit, colour, kit, light) => {
    const { k, body } = fit;
    const at = hand(fit, -1);
    const g = lathe(k, [[0.03, 0], [0.075, 0.03], [0.1, 0.1], [0.085, 0.17], [0.045, 0.205], [0.055, 0.23], [0.04, 0.228]], light ? 7 : 14);
    g.translate(at.x - 0.02 * k, at.y - 0.24 * k, at.z + 0.02 * k);
    return [piece(g, colour, body, at, kit)];
  },
  bowl: (fit, colour, kit, light) => {
    const { k, body } = fit;
    const at = hand(fit, 1);
    const g = lathe(k, [[0.025, 0], [0.06, 0.02], [0.08, 0.055], [0.072, 0.055], [0.05, 0.025], [0, 0.015]], light ? 7 : 12);
    g.translate(at.x, at.y - 0.02 * k, at.z + 0.07 * k);
    return [piece(g, colour, body, at, kit)];
  },
  tablet: (fit, colour, kit) => {
    const { k, body } = fit;
    const at = hand(fit, 1);
    const place = (g: THREE.BufferGeometry) => g.rotateX(-0.25).rotateY(0.5).translate(at.x + 0.01 * k, at.y - 0.02 * k, at.z + 0.055 * k);
    return [
      piece(place(new THREE.BoxGeometry(0.17 * k, 0.24 * k, 0.018 * k)), colour, body, at, kit),
      // Its wax.
      piece(place(new THREE.BoxGeometry(0.14 * k, 0.2 * k, 0.021 * k)), new THREE.Color("#c9a45c"), body, at, kit),
    ];
  },
  moneyBag: (fit, colour, kit, light) => {
    const { H, k, body } = fit;
    const x = -half(fit, 0.52 * H, -1) * 0.7;
    const y = 0.5 * H;
    const z = surface(fit, x, y, 1) + 0.05 * k;
    const g = lathe(k, [[0.03, -0.1], [0.075, -0.07], [0.08, -0.02], [0.05, 0.035], [0.022, 0.055], [0.045, 0.085]], light ? 6 : 12);
    g.translate(x, y, z);
    return [piece(g, colour, body, V(x, 0.55 * H, z), kit)];
  },
  ropeCoil: (fit, colour, kit, light) => {
    const { H, k, body } = fit;
    const x = half(fit, 0.5 * H, 1) + 0.035 * k;
    return [0, 1, 2].map((i) => {
      const g = new THREE.TorusGeometry((0.115 - i * 0.012) * k, 0.015 * k, light ? 3 : 6, light ? 8 : 18);
      g.rotateY(Math.PI / 2);
      g.translate(x + (i - 1) * 0.022 * k, (0.47 + i * 0.006) * H, -0.02 * k);
      return piece(g, i === 1 ? darker(colour, 0.8) : colour, body, V(x, 0.53 * H, 0), kit);
    });
  },
  lyre: (fit, colour, kit, light) => {
    const { H, k, body } = fit;
    const z = surface(fit, -0.05 * k, 0.68 * H, 1) + 0.022 * k;
    const ride = V(-0.05 * k, 0.7 * H, z);
    const place = (g: THREE.BufferGeometry) => g.rotateZ(0.22).rotateY(-0.2).translate(-0.07 * k, 0.66 * H, z);
    const out = [piece(place(new THREE.BoxGeometry(0.24 * k, 0.11 * k, 0.05 * k).translate(0, -0.1 * k, 0)), colour, body, ride, kit)];
    for (const s of [1, -1]) {
      const arm = new THREE.CylinderGeometry(0.011 * k, 0.015 * k, 0.32 * k, light ? 4 : 7);
      arm.rotateZ(-s * 0.16).translate(s * 0.125 * k, 0.1 * k, 0);
      out.push(piece(place(arm), darker(colour, 0.85), body, ride, kit));
    }
    out.push(piece(place(new THREE.CylinderGeometry(0.012 * k, 0.012 * k, 0.37 * k, light ? 4 : 7).rotateZ(Math.PI / 2).translate(0, 0.25 * k, 0)), darker(colour, 0.7), body, ride, kit));
    if (!light)
      for (let i = 0; i < 8; i++) out.push(piece(place(new THREE.BoxGeometry(0.004 * k, 0.33 * k, 0.004 * k).translate((i - 3.5) * 0.023 * k, 0.09 * k, 0.012 * k)), new THREE.Color("#e9dfc6"), body, ride, kit));
    return out;
  },
  staff: (fit, colour, kit, light) => {
    const { k, body } = fit;
    const at = hand(fit, 1);
    const long = 1.5 * k;
    const g = new THREE.CylinderGeometry(0.013 * k, 0.016 * k, long, light ? 4 : 7, light ? 1 : 6);
    // Not quite straight: cut from a branch.
    const pos = g.getAttribute("position");
    for (let v = 0; v < pos.count; v++) pos.setX(v, pos.getX(v) + 0.012 * k * Math.sin((pos.getY(v) / long) * 7));
    g.translate(at.x + 0.02 * k, long / 2, at.z + 0.045 * k);
    return [piece(g, colour, body, at, kit)];
  },
};

/** An alias's own part for a level of its base (null when it wears nothing of its own there), sewn in one go. */
export const wornPart = (alias: string, height: number, parts: Part[], level: number) => runAll(sewSteps(alias, height, parts, level));
/** The same, a garment of a look a step: a scene's people come together, and each took 10-40 ms of one frame. */
export function* sewSteps(alias: string, height: number, parts: Part[], level: number): Generator<unknown, Part | null, undefined> {
  const a = ALIASES[alias];
  const out: THREE.BufferGeometry[] = [];
  const light = level >= 2;
  const wears = (a.wears ?? []).filter((w: Worn) => w.piece !== "satchel");
  const fit = wears.length ? measure(parts, height) : null;
  if (fit)
    for (const w of wears) {
      yield;
      // A colour named after a garment: that garment's in each look, a piece for each.
      if (w.colour.startsWith("#")) out.push(...MAKE[w.piece](fit, dyed(w.colour), 0, light));
      else
        for (const [i, look] of a.looks.entries()) {
          if (i) yield;
          out.push(...MAKE[w.piece](fit, dyed(look[w.colour] as string), LOOK_PIECE + lookOf(alias) + i, light));
        }
    }
  // The kit any of the crowd may carry (webgpu/kit.ts), or a bag that is always there.
  const satchel = wears.length !== (a.wears?.length ?? 0);
  yield;
  if ((a.carries && !light) || satchel) {
    const kit = kitPart(height, parts, satchel);
    if (kit) out.push(kit.geometry);
  }
  const geometry = out.length ? mergeGeometries(out.map(plain)) : null;
  if (!geometry) return null;
  geometry.computeBoundingSphere();
  return { geometry, material: KIT_MATERIAL, local: new THREE.Matrix4() };
}
/** Merged only with the same attributes on every piece. */
function plain(g: THREE.BufferGeometry) {
  const flat = g.index ? g.toNonIndexed() : g;
  for (const name of Object.keys(flat.attributes)) if (!["position", "normal", "color", "skinIndex", "skinWeight", "kit"].includes(name)) flat.deleteAttribute(name);
  return flat;
}
