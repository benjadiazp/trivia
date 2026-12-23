// What a generic person carries (plans/estudio.md "People that don't
// repeat"): a shoulder bag on its strap, a goatskin of water, a bundle on
// the back, a purse at the belt. Made in code, fitted to each model's body
// as it stands in its own pose, and added to its near levels as one more
// part, skinned by the same bones: each piece takes the bone weights of the
// body where it hangs (the hip, the chest, the back), so it moves with the
// walk as one rigid thing. Every copy draws the part; the pieces it does
// not carry (its code, webgpu/dress.ts) fold to nothing in the vertex
// stage. One draw more per kind and level, no work per copy on the CPU.
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { uint } from "three/tsl";

// Typed loosely: TSL's node types don't follow chained calls well.
type N = any;

export type Part = { geometry: THREE.BufferGeometry; material: THREE.Material; local: THREE.Matrix4 };

/** The pieces, numbered as the vertices' `kit` attribute. */
export const enum Piece {
  Bag = 1,
  Skin = 2,
  Bundle = 3,
  Purse = 4,
  Staff = 5,
}
/** The first piece number that belongs to a look (aliases.ts), past those above. */
export const LOOK_PIECE = 8;
/**
 * What a copy carries, by its 3-bit pick: a mask of pieces. Half carry
 * nothing; the picks' odds are in `kitPick`.
 */
const SETS = [0, 1 << Piece.Bag, 1 << Piece.Skin, 1 << Piece.Bundle, 1 << Piece.Purse, (1 << Piece.Bag) | (1 << Piece.Skin), (1 << Piece.Purse) | (1 << Piece.Bundle), 1 << Piece.Staff];
/** Pick weights for SETS (out of their sum). */
// Nobody has this staff: it rides the hand, and swings out level behind a
// walker whose clip swings his arms. Those whose model has a staff walk with
// it planted (staff.ts), and they are many.
const ODDS = [46, 14, 10, 10, 12, 3, 5, 0];
/** The kinds that carry nothing on the back (the water carrier's jar rides her shoulder). */
const NO_BUNDLE = new Set(["water-carrier"]);
/** Those who could have this one (?llevar=7): grown men whose model holds none (the generic man, the shepherd and the elder have their own: staff.ts). */
const STAFF = new Set(["israelite-farmer", "israelite-fisherman"]);

/** The 3-bit pick from a random number in [0, 1), for this kind. */
export function kitPick(model: string, r: number): number {
  const odds = ODDS.map((o, i) => ((NO_BUNDLE.has(model) && SETS[i] & (1 << Piece.Bundle)) || (SETS[i] & (1 << Piece.Staff) && !STAFF.has(model)) ? 0 : o));
  let t = r * odds.reduce((a, b) => a + b, 0);
  for (let i = 0; i < odds.length; i++) if ((t -= odds[i]) < 0) return i;
  return 0;
}

/** Whether a vertex of this piece is carried by a copy with this pick (shader). */
export function kitShown(pick: N, piece: N, look: N): N {
  // An alias's own clothes (webgpu/garments.ts): piece 0 worn by every copy,
  // LOOK_PIECE + n by the copies in look n.
  let mask: N = uint(SETS[0]);
  for (let i = 1; i < SETS.length; i++) mask = pick.equal(uint(i)).select(uint(SETS[i]), mask);
  return piece
    .equal(uint(0))
    .or(piece.equal(look.add(uint(LOOK_PIECE))))
    .or(piece.lessThan(uint(LOOK_PIECE)).and(mask.shiftRight(piece).bitAnd(uint(1)).equal(uint(1))));
}

const LEATHER = new THREE.Color("#5e4129");
const DARK_LEATHER = new THREE.Color("#3f2b1b");
const GOATSKIN = new THREE.Color("#6a4a30");
// The bundle's cloth is each person's own (webgpu/dress.ts bundleTint).
const WHITE = new THREE.Color("#ffffff");
const WOOD = new THREE.Color("#6e5236");

// One material for every kind's pieces (their colours are the vertices'):
// one pipeline per level kind, not one per person model.
export const KIT_MATERIAL = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 });
KIT_MATERIAL.userData.kit = true;

export type Body = { pos: Float32Array; index: Uint16Array; weight: Float32Array; count: number };

/** The body's vertices in the model's metres, with their bones. */
export function bodyOf(parts: Part[]): Body | null {
  const all: { p: THREE.BufferAttribute; i: THREE.BufferAttribute; w: THREE.BufferAttribute; m: THREE.Matrix4 }[] = [];
  for (const part of parts) {
    const g = part.geometry;
    const i = g.getAttribute("skinIndex") as THREE.BufferAttribute;
    const w = g.getAttribute("skinWeight") as THREE.BufferAttribute;
    if (!i || !w) continue;
    all.push({ p: g.getAttribute("position") as THREE.BufferAttribute, i, w, m: part.local });
  }
  const count = all.reduce((n, a) => n + a.p.count, 0);
  if (!count) return null;
  const pos = new Float32Array(count * 3);
  const index = new Uint16Array(count * 4);
  const weight = new Float32Array(count * 4);
  const v = new THREE.Vector3();
  let k = 0;
  for (const a of all)
    for (let j = 0; j < a.p.count; j++, k++) {
      v.fromBufferAttribute(a.p, j).applyMatrix4(a.m);
      pos.set([v.x, v.y, v.z], k * 3);
      for (let c = 0; c < 4; c++) {
        index[k * 4 + c] = a.i.getComponent(j, c);
        weight[k * 4 + c] = a.w.getComponent(j, c);
      }
    }
  return { pos, index, weight, count };
}

/**
 * The torso: vertices led by a bone that leads somewhere on the body's
 * middle line (spine, hips, the robe over the legs). The arms hang close
 * beside a robe with no gap between, so width alone would take the hands.
 */
export function torsoOf(body: Body, H: number) {
  const { pos, count } = body;
  const lead = (k: number) => {
    let b = 0;
    for (let c = 1; c < 4; c++) if (body.weight[k * 4 + c] > body.weight[k * 4 + b]) b = c;
    return body.index[k * 4 + b];
  };
  const middle = new Set<number>();
  for (let k = 0; k < count; k++) {
    const y = pos[k * 3 + 1];
    if (Math.abs(pos[k * 3]) < 0.03 * (H / 1.75) && y > 0.3 * H && y < 0.84 * H) middle.add(lead(k));
  }
  const torso = new Uint8Array(count);
  for (let k = 0; k < count; k++) torso[k] = middle.has(lead(k)) ? 1 : 0;
  return torso;
}

/**
 * One piece's geometry, coloured, with the bones of the body vertex nearest
 * its anchor on every vertex (a rigid thing) and its number.
 */
export function piece(g: THREE.BufferGeometry, colour: THREE.Color, body: Body, anchor: THREE.Vector3, kit: number) {
  const geo = g.index ? g.toNonIndexed() : g;
  geo.deleteAttribute("uv");
  const n = geo.getAttribute("position").count;
  let best = 0;
  let bestD = Infinity;
  for (let k = 0; k < body.count; k++) {
    const d = (body.pos[k * 3] - anchor.x) ** 2 + (body.pos[k * 3 + 1] - anchor.y) ** 2 + (body.pos[k * 3 + 2] - anchor.z) ** 2;
    if (d < bestD) {
      bestD = d;
      best = k;
    }
  }
  const index = new Uint16Array(n * 4);
  const weight = new Float32Array(n * 4);
  const colours = new Float32Array(n * 3);
  // A little light and dark by height (the light falls from above).
  const pos = geo.getAttribute("position");
  for (let j = 0; j < n; j++) {
    index.set(body.index.subarray(best * 4, best * 4 + 4), j * 4);
    weight.set(body.weight.subarray(best * 4, best * 4 + 4), j * 4);
    const shade = 0.92 + 0.08 * Math.sin(pos.getY(j) * 97 + pos.getX(j) * 53);
    colours.set([colour.r * shade, colour.g * shade, colour.b * shade], j * 3);
  }
  geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(index, 4));
  geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(weight, 4));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
  geo.setAttribute("kit", new THREE.Float32BufferAttribute(new Float32Array(n).fill(kit), 1));
  return geo;
}

/** A box from a to b (its length), `w` wide across the body and `t` thick. */
export function band(a: THREE.Vector3, b: THREE.Vector3, w: number, t: number) {
  const g = new THREE.BoxGeometry(w, a.distanceTo(b) + 0.01, t);
  const up = b.clone().sub(a).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
  g.applyQuaternion(q);
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}

/**
 * The pieces fitted to this body, merged as one part (null when the level
 * has no bones). Kept for the model: the same part serves its near levels.
 * `off`: how far the body stands from its model's middle (staff.ts OFF_MIDDLE).
 * `bagOnly`: the shoulder bag alone, always shown (an alias's own, webgpu/garments.ts).
 */
export function kitPart(height: number, parts: Part[], bagOnly = false, off: [number, number] = [0, 0]): Part | null {
  const body = bodyOf(parts);
  if (!body) return null;
  // Fitted about the body's own middle, then put back where the body is.
  for (let v = 0; v < body.count; v++) {
    body.pos[v * 3] -= off[0];
    body.pos[v * 3 + 2] -= off[1];
  }
  const H = height;
  const { pos, count } = body;
  const torso = torsoOf(body, H);
  /**
   * The torso's half width at these heights on one side (s ±1): nearly its
   * outermost (a staff tied to the hips is not the hip), at most a broad
   * man's.
   */
  const side = (y0: number, y1: number, s: number) => {
    const xs: number[] = [];
    for (let k = 0; k < count; k++) {
      const y = pos[k * 3 + 1];
      if (torso[k] && y >= y0 * H && y <= y1 * H && pos[k * 3] * s > 0) xs.push(pos[k * 3] * s);
    }
    xs.sort((a, b) => a - b);
    return Math.min(xs[Math.floor(xs.length * 0.95)] ?? 0.15, 0.24 * (H / 1.75));
  };
  /** The top of the torso at this x (the shoulder's), below the neck. */
  const topAt = (x: number) => {
    let top = 0;
    for (let k = 0; k < count; k++) if (Math.abs(pos[k * 3] - x) < 0.025 && Math.abs(pos[k * 3 + 2]) < 0.06 && pos[k * 3 + 1] < 0.86 * H) top = Math.max(top, pos[k * 3 + 1]);
    return top;
  };
  /** The body's surface in front (dir 1) or behind (-1) near (x, y) (the arms hang clear of the middle). */
  const surface = (x: number, y: number, dir: number) => {
    let best = dir > 0 ? -Infinity : Infinity;
    for (let k = 0; k < count; k++) {
      if (Math.abs(pos[k * 3] - x) > 0.04 || Math.abs(pos[k * 3 + 1] - y) > 0.04) continue;
      const z = pos[k * 3 + 2];
      best = dir > 0 ? Math.max(best, z) : Math.min(best, z);
    }
    return Number.isFinite(best) ? best : 0;
  };
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const out: THREE.BufferGeometry[] = [];
  const k = H / 1.75;

  // The bag: on the right hip, a little behind (clear of the hanging arm),
  // its strap over the chest and back to the left shoulder.
  {
    const hip = side(0.46, 0.6, 1);
    const at = V(hip + 0.045 * k, 0.5 * H, -0.05 * k);
    const bag = new THREE.BoxGeometry(0.07 * k, 0.2 * k, 0.24 * k, 1, 2, 2);
    bag.translate(at.x, at.y, at.z);
    out.push(piece(bag, LEATHER, body, V(hip, 0.52 * H, -0.03 * k), Piece.Bag));
    const flap = new THREE.BoxGeometry(0.075 * k, 0.08 * k, 0.245 * k);
    flap.translate(at.x + 0.002, at.y + 0.065 * k, at.z);
    out.push(piece(flap, DARK_LEATHER, body, V(hip, 0.52 * H, -0.03 * k), Piece.Bag));
    // The strap: from the bag's top to the left shoulder, on the body's
    // surface in front and behind, a few points each so it follows the chest.
    const top = V(at.x - 0.02 * k, at.y + 0.1 * k, at.z);
    const sx = -0.1 * k;
    const end = V(sx, topAt(sx) + 0.008 * k, 0);
    for (const dir of [1, -1]) {
      let prev = top.clone();
      for (let i = 1; i <= 5; i++) {
        const t = i / 5;
        const x = top.x + (end.x - top.x) * t;
        const y = top.y + (end.y - top.y) * t;
        const z = i === 5 ? surface(x, y, dir) * 0.6 : surface(x, y, dir) + dir * 0.012 * k;
        const p = V(x, y, z);
        out.push(piece(band(prev, p, 0.035 * k, 0.008 * k), DARK_LEATHER, body, V(0, 0.7 * H, 0), Piece.Bag));
        prev = p;
      }
    }
  }
  if (bagOnly) {
    const bag = mergeGeometries(out);
    bag.getAttribute("kit").array.fill(0);
    return { geometry: bag, material: KIT_MATERIAL, local: new THREE.Matrix4() };
  }
  // The waterskin: on a cord at the left hip, behind the arm, its neck up.
  {
    const hip = side(0.46, 0.6, -1);
    const at = V(-(hip + 0.06 * k), 0.47 * H, -0.06 * k);
    const skin = new THREE.SphereGeometry(1, 10, 8);
    skin.scale(0.06 * k, 0.12 * k, 0.085 * k);
    skin.translate(at.x, at.y, at.z);
    out.push(piece(skin, GOATSKIN, body, V(-hip, 0.52 * H, -0.03 * k), Piece.Skin));
    const neck = new THREE.CylinderGeometry(0.015 * k, 0.025 * k, 0.06 * k, 6);
    neck.translate(at.x, at.y + 0.14 * k, at.z);
    out.push(piece(neck, DARK_LEATHER, body, V(-hip, 0.52 * H, -0.03 * k), Piece.Skin));
    out.push(piece(band(V(at.x, at.y + 0.16 * k, at.z), V(-hip, 0.58 * H, -0.02 * k), 0.012 * k, 0.012 * k), DARK_LEATHER, body, V(-hip, 0.52 * H, -0.03 * k), Piece.Skin));
  }
  // The bundle: tied in a cloth on the back, below the shoulders.
  {
    const y = 0.68 * H;
    const back = surface(0, y, -1);
    const bundle = new THREE.SphereGeometry(1, 10, 8);
    bundle.scale(0.15 * k, 0.12 * k, 0.065 * k);
    bundle.translate(0, y, back - 0.05 * k);
    out.push(piece(bundle, WHITE, body, V(0, y, back), Piece.Bundle));
    // Its corners tied on top: a knot and two ears.
    const knot = V(0, y + 0.118 * k, back - 0.055 * k);
    const ball = new THREE.SphereGeometry(0.026 * k, 6, 5);
    ball.scale(1.25, 0.85, 1);
    ball.translate(knot.x, knot.y, knot.z);
    out.push(piece(ball, WHITE, body, V(0, y, back), Piece.Bundle));
    for (const s of [1, -1]) {
      const ear = new THREE.ConeGeometry(0.03 * k, 0.085 * k, 5);
      ear.scale(1, 1, 0.5);
      ear.rotateZ(s * 2.1);
      ear.translate(knot.x + s * 0.045 * k, knot.y + 0.016 * k, knot.z);
      out.push(piece(ear, WHITE, body, V(0, y, back), Piece.Bundle));
    }
    // And the cloth over the shoulders.
    for (const s of [1, -1]) {
      const sx = s * 0.09 * k;
      const a = V(sx, y + 0.08 * k, back - 0.04 * k);
      const b = V(sx, topAt(sx) + 0.008 * k, 0);
      out.push(piece(band(a, b, 0.03 * k, 0.01 * k), WHITE, body, V(0, y, back), Piece.Bundle));
    }
  }
  // The purse: at the belt, in front, a little to the right.
  {
    const y = 0.57 * H;
    const front = surface(0.08 * k, y, 1);
    const purse = new THREE.SphereGeometry(1, 8, 6);
    purse.scale(0.045 * k, 0.055 * k, 0.03 * k);
    purse.translate(0.08 * k, y - 0.03 * k, front + 0.02 * k);
    out.push(piece(purse, LEATHER, body, V(0.08 * k, y, front), Piece.Purse));
  }
  // The staff: upright in the hand that hangs farther out, to the shoulder.
  {
    let [s, reach] = [1, 0];
    const arm = (v: number) => !torso[v] && pos[v * 3 + 1] > 0.38 * H && pos[v * 3 + 1] < 0.52 * H;
    for (let v = 0; v < count; v++) if (arm(v) && Math.abs(pos[v * 3]) > reach) [s, reach] = [Math.sign(pos[v * 3]), Math.abs(pos[v * 3])];
    const hand = V(0, 0, 0);
    let n = 0;
    for (let v = 0; v < count; v++)
      if (arm(v) && pos[v * 3] * s > reach - 0.09 * k) {
        hand.add(V(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]));
        n++;
      }
    if (n) {
      hand.multiplyScalar(1 / n);
      const long = 1.45 * k;
      const staff = new THREE.CylinderGeometry(0.013 * k, 0.016 * k, long, 6, 4);
      const at = staff.getAttribute("position");
      // Not quite straight: cut from a branch.
      for (let v = 0; v < at.count; v++) at.setX(v, at.getX(v) + 0.01 * k * Math.sin((at.getY(v) / long) * 7));
      staff.translate(hand.x + s * 0.02 * k, long / 2, hand.z + 0.045 * k);
      out.push(piece(staff, WOOD, body, hand, Piece.Staff));
    }
  }
  const geometry = mergeGeometries(out);
  if (!geometry) return null;
  geometry.translate(off[0], 0, off[1]);
  geometry.computeBoundingSphere();
  return { geometry, material: KIT_MATERIAL, local: new THREE.Matrix4() };
}
