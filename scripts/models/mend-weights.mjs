// Closes the seams of the people rigged in Blender (autorig.py), in their
// files. import-models.mjs runs it on each it imports; by hand, on the files
// already in public/models (WebP and KTX2 sets, renamed by their new hash):
//
//   node scripts/models/mend-weights.mjs [--dry] --all | <id> …
//
// A model's skin is cut in some 130 pieces for its texture, and Blender's
// automatic weights take each piece for a body of its own: of two points at
// one place on either side of a cut, one went with the thigh and the other
// with the shin. Half of all the cuts opened when anybody moved: slits in
// necks and faces, jagged edges on cloaks, robes in loose sheets, and a robe
// coming through the cloak over it.
//
// So, on the full level: points at one place get one weight, the average of
// theirs; and where the weights still jump, along the cloth or from one layer
// to the one lying on it, the change is spread over what is round it. The
// lighter levels, thinned piece by piece, take theirs from the full one.
// Points and pictures stay as they are. Safe to run twice: there is then
// little left to spread.
//
// The people with a file of motions of their own (rigged by Meshy: `OWN`) have
// no such cuts, but their clothes are shells, a cloth and its dark lining, and
// the two were bound apart: as they walked the lining came through the skirt,
// black patches in it; a jar left its handle, a spear its head (2026-12-31).
// Mended otherwise (mendOwn), by the same command.
import { createHash } from "node:crypto";
import { readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";
import { Matrix3, Matrix4, Quaternion, Vector3 } from "three";
import { boneKey } from "../../src/app/estudio/mapa/mixamo.ts";

/** Points this near are one point, cut only by the texture (metres). */
const WELD = 0.0005;
/** How far a layer of cloth lies from the one under it, at most (metres). */
const LAYER = 0.035;
/** How often the weights are spread, and how much two neighbours may differ (0 to 1) before they are. */
const ROUNDS = 40;
const JUMP = 0.2;
/**
 * Whose clothes are bound again to the limbs under them, from the waist to
 * the hem (metres). Blender gave the priest's sleeves to his chest (his hands
 * left them when he walked) and most of his skirt to one thigh (it stood up
 * like a sail when he sat); the Assyrian's kilt hung from his spear arm, and
 * his shield bent as he walked (`shield`: what lies wholly beyond this x is
 * one stiff thing on the left forearm).
 */
const ROBES = { "levite-priest": { waist: 0.93, hem: 0.13, sleeves: true }, "soldier-assyria": { waist: 1.14, hem: 0.3, shield: 0.22 } };

/**
 * Whose cloak or coat hangs from the shoulders, not from the arms (metres:
 * how near an arm cloth goes with it, and how far it no longer does). The
 * rigger tied whole sides of them to a forearm: with a hand held out,
 * Abrahán's cloak and Moisés's rose with it like a sheet, their staff through
 * it, and Samuel's coat left the robe under it, which came through.
 * `under`: the coat is closed all round, so the robe it hides is left out
 * (hiddenOf).
 */
const CLOAKS = { abrahan: { near: 0.09, far: 0.2 }, moises: { near: 0.09, far: 0.2 }, samuel: { near: 0.09, far: 0.17, under: 0.12 } };

/**
 * Whose hair under the veil is left out (metres: from this height up, behind
 * this z, painted darker than this). It goes with the head and the veil's
 * back with the neck: whenever Sara looked up, or only breathed, the hair at
 * her crown came through as a black hole (2026-12-31). What frames the face stays.
 */
const HAIR = { sara: { from: 1.44, behind: 0.075, dark: 0.24 } };

/**
 * The people Meshy rigged that need it (the child, the farmer, the shepherd
 * and the other soldiers walk well as they came), in metres, in the pose of
 * the file: `robe`, as ROBES (`hands`: what is nearer the middle, or lower, than this,
 * below the waist, is skirt though a hand moved it; `lining`: the skirt's
 * triangles painted darker than this are its lining, wherever a lighter level
 * left them, and go), its layers then evened;
 * `cloak`, as CLOAKS; `stiff`, what is one hard thing with something held, by a box round it
 * ([x, y, z] from and to) and the bone it goes with.
 */
const OWN = {
  "israelite-man": { robe: { waist: 1.0, hem: 0.13 }, cloak: { near: 0.07, far: 0.13 } },
  "israelite-woman": { robe: { waist: 0.98, hem: 0.17 } },
  "israelite-elder": { robe: { waist: 1.0, hem: 0.1 } },
  "water-carrier": { robe: { waist: 0.95, hem: 0.22, lining: 0.2, hands: [0.265, 0.585] }, stiff: [{ from: [-0.12, 1.49, -0.02], to: [-0.02, 1.62, 0.06], bone: "RightForeArm" }] },
  "soldier-egypt": { stiff: [{ from: [-0.4, 1.3, 0.2], to: [-0.28, 2, 0.5], bone: "RightForeArm" }] },
  "soldier-persia": { stiff: [{ from: [-0.22, 0, 0.13], to: [-0.11, 2, 0.36], bone: "RightForeArm" }] },
};
/** The bones those files number, those that matter here named as Mixamo's. */
const OWN_BONES = { 0: "Hips", 1: "Spine", 2: "Spine2", 5: "Head", 9: "LeftArm", 10: "LeftForeArm", 11: "LeftHand", 14: "RightArm", 15: "RightForeArm", 16: "RightHand", 18: "LeftUpLeg", 19: "LeftLeg", 20: "LeftFoot", 21: "LeftToeBase", 23: "RightUpLeg", 24: "RightLeg", 25: "RightFoot", 26: "RightToeBase" };
/** How far cloth goes on being the same cloth: a layer, its lining and the folds between (metres). */
const EVEN = 0.022;

const smooth = (v, a, b) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** A grid of points: `each(p, r, visit)` calls visit(i, distance) for those within r (at most its cell). */
function gridOf(points, size) {
  const cells = new Map();
  const key = (x, y, z) => `${x},${y},${z}`;
  const at = (p) => [p.x, p.y, p.z].map((q) => Math.floor(q / size));
  points.forEach((p, i) => {
    const k = key(...at(p));
    if (cells.has(k)) cells.get(k).push(i);
    else cells.set(k, [i]);
  });
  return (p, r, visit) => {
    const [x, y, z] = at(p);
    const n = Math.ceil(r / size);
    for (let i = -n; i <= n; i++)
      for (let j = -n; j <= n; j++)
        for (let k = -n; k <= n; k++)
          for (const q of cells.get(key(x + i, y + j, z + k)) ?? []) {
            const d = points[q].distanceTo(p);
            if (d <= r) visit(q, d);
          }
  };
}

/** The pieces that hold together among the points that pass `test`. */
function piecesOf(next, test) {
  const seen = new Set();
  const pieces = [];
  next.forEach((_, first) => {
    if (seen.has(first) || !test(first)) return;
    const piece = [first];
    seen.add(first);
    for (const a of piece) for (const b of next[a]) if (!seen.has(b) && test(b)) seen.add(b), piece.push(b);
    pieces.push(piece);
  });
  return pieces;
}

/** Where each bone is at rest. */
function jointsOf({ parents, rest, base }) {
  const world = [];
  const at = (i) =>
    (world[i] ??= new Matrix4()
      .compose(new Vector3(...rest[i].slice(0, 3)), new Quaternion(...rest[i].slice(3, 7)), new Vector3(...rest[i].slice(7)))
      .premultiply(parents[i] >= 0 ? at(parents[i]) : new Matrix4().fromArray(base ?? new Matrix4().elements)));
  return parents.map((_, i) => new Vector3().setFromMatrixPosition(at(i)));
}

/** How far a point is from the line between two others. */
function off(p, a, b) {
  const ab = b.clone().sub(a);
  const t = Math.min(1, Math.max(0, p.clone().sub(a).dot(ab) / ab.lengthSq()));
  return a.clone().addScaledVector(ab, t).distanceTo(p);
}

/** The skirt to the thigh and shin of each side (the middle to both), the sleeves to the arms in them. */
function bindRobe(rig, nodes, w, next, { waist, hem, sleeves, shield }, kept) {
  const bones = rig.names.length;
  const keys = rig.names.map(boneKey);
  const bone = (k) => keys.indexOf(k);
  const place = jointsOf(rig);
  const middle = (place[bone("LeftUpLeg")].x + place[bone("RightUpLeg")].x) / 2;
  const hands = keys.flatMap((k, b) => (/Hand/.test(k) ? [b] : []));
  const chest = bone("Spine2");
  const props = propsOf(rig, nodes, w, next);
  const stiff = new Set();
  if (shield) for (const piece of piecesOf(next, () => true)) if (piece.every((k) => nodes[k].x > shield)) for (const k of piece) stiff.add(k);
  nodes.forEach((p, i) => {
    const own = i * bones;
    if (stiff.has(i)) {
      w.fill(0, own, own + bones);
      w[own + bone("LeftForeArm")] = 1;
      return;
    }
    // Skin keeps its bones (the hands, and the feet under the hem), and what is held.
    if (props.has(i) || (kept ? kept(i) : hands.some((b) => w[own + b] > 0.5))) return;
    for (const side of sleeves ? ["Left", "Right"] : []) {
      const [shoulder, elbow, hand] = ["Arm", "ForeArm", "Hand"].map((k) => place[bone(side + k)]);
      const out = Math.sign(shoulder.x - middle);
      const arm = (1 - smooth(Math.min(off(p, shoulder, elbow), off(p, elbow, hand)), 0.1, 0.15)) * smooth(out * (p.x - shoulder.x), -0.03, 0.05);
      if (arm <= 0) continue;
      const along = elbow.clone().sub(shoulder).normalize();
      const fore = smooth(p.clone().sub(elbow).dot(along), -0.06, 0.06);
      for (let b = 0; b < bones; b++) w[own + b] = b === chest ? 1 - arm : 0;
      w[own + bone(`${side}Arm`)] += arm * (1 - fore);
      w[own + bone(`${side}ForeArm`)] += arm * fore;
      if (arm > 0.5) return;
    }
    if (p.y > waist || p.y < hem) return;
    const thighs = place[bone("LeftUpLeg")].y;
    const knees = place[bone("LeftLeg")].y;
    const up = smooth(p.y, thighs - 0.06, waist);
    const left = smooth(p.x, middle - 0.13, middle + 0.13);
    const below = 1 - smooth(p.y, knees - 0.1, knees + 0.1);
    w.fill(0, own, own + bones);
    w[own + bone("Hips")] = up;
    for (const [side, share] of [["Left", left], ["Right", 1 - left]]) {
      w[own + bone(`${side}UpLeg`)] += (1 - up) * share * (1 - below);
      w[own + bone(`${side}Leg`)] += (1 - up) * share * below;
    }
  });
}

/**
 * autorig.py took a few belts for something carried, and tied them to a
 * forearm: Jacob's flew at his side and left his waist open. What goes with
 * an arm but reaches the body's other side, or lies nowhere near that arm (the
 * end of a sash), takes the bones of the cloth by it.
 */
function beltsOf(rig, nodes, w, next) {
  const bones = rig.names.length;
  const keys = rig.names.map(boneKey);
  const place = jointsOf(rig);
  // (Of the hips or of the shoulders: some rigs have one of them off to a side.)
  const middles = [place[keys.indexOf("Hips")].x, (place[keys.indexOf("LeftArm")].x + place[keys.indexOf("RightArm")].x) / 2];
  const armOf = (side) => {
    const own = keys.flatMap((k, b) => (new RegExp(`^${side}(Arm|ForeArm|Hand)`).test(k) ? [b] : []));
    return (k) => own.reduce((n, b) => n + w[k * bones + b], 0);
  };
  const arms = ["Left", "Right"].map(armOf);
  const lost = new Set();
  ["Left", "Right"].forEach((side, s) => {
    const out = side === "Left" ? 1 : -1;
    const limb = ["Arm", "ForeArm", "Hand"].map((k) => place[keys.indexOf(side + k)]);
    // (And one that is a thing of its own, tied to the arm for the most part.)
    const whole = piecesOf(next, () => true).filter((piece) => piece.reduce((n, k) => n + arms[s](k), 0) > piece.length / 2);
    for (const piece of [...piecesOf(next, (k) => arms[s](k) >= 0.8), ...whole]) {
      const across = middles.some((middle) => piece.some((k) => out * (nodes[k].x - middle) < -0.06));
      if (across || piece.every((k) => Math.min(off(nodes[k], limb[0], limb[1]), off(nodes[k], limb[1], limb[2]), nodes[k].distanceTo(limb[2]) - 0.08) > 0.1)) for (const k of piece) lost.add(k);
    }
  });
  if (!lost.size) return;
  const good = nodes.flatMap((_, k) => (!lost.has(k) && arms[0](k) + arms[1](k) < 0.2 ? [k] : []));
  const by = gridOf(good.map((k) => nodes[k]), 0.05);
  for (const k of lost) {
    let found = [];
    for (let r = 0.05; found.length < 4 && r < 0.6; r *= 2) {
      found = [];
      by(nodes[k], r, (g, d) => found.push([good[g], d]));
    }
    w.fill(0, k * bones, (k + 1) * bones);
    for (const [g, d] of found.sort((a, b) => a[1] - b[1]).slice(0, 4)) for (let j = 0; j < bones; j++) w[k * bones + j] += w[g * bones + j] / (d + 0.01);
    const sum = w.subarray(k * bones, (k + 1) * bones).reduce((a, b) => a + b, 0);
    for (let j = 0; j < bones; j++) w[k * bones + j] /= sum || 1;
  }
}

/**
 * An arm bends at its elbow and its wrist: what is round it goes with the
 * bone it lies along. (José's bare arms were tied whole to the hands, and
 * stuck out of the sleeves behind the elbow; the merchant's came off.)
 */
function elbowsOf(rig, nodes, w, props) {
  const bones = rig.names.length;
  const keys = rig.names.map(boneKey);
  const place = jointsOf(rig);
  for (const side of ["Left", "Right"]) {
    const [upper, fore, hand] = ["Arm", "ForeArm", "Hand"].map((k) => keys.indexOf(side + k));
    const past = (p, from, to) => p.clone().sub(place[to]).dot(place[to].clone().sub(place[from]).normalize());
    nodes.forEach((p, k) => {
      const own = k * bones;
      const arm = w[own + upper] + w[own + fore] + w[own + hand];
      if (props.has(k) || arm < 0.8 || Math.min(off(p, place[upper], place[fore]), off(p, place[fore], place[hand])) > 0.09) return;
      const elbow = smooth(past(p, upper, fore), -0.05, 0.05);
      const wrist = elbow * smooth(past(p, fore, hand), -0.05, 0.02);
      w[own + upper] = arm * (1 - elbow);
      w[own + fore] = arm * (elbow - wrist);
      w[own + hand] = arm * wrist;
    });
  }
}

/** Cloth that lies off the arms goes with what hangs under it or by it, not with them. */
function loosen(rig, nodes, w, skin, { near, far }) {
  const bones = rig.names.length;
  const keys = rig.names.map(boneKey);
  const place = jointsOf(rig);
  const arms = ["Left", "Right"].map((side) => ({
    own: keys.flatMap((k, b) => (new RegExp(`^${side}(Arm|ForeArm|Hand)`).test(k) ? [b] : [])),
    limb: ["Arm", "ForeArm", "Hand"].map((k) => place[keys.indexOf(side + k)]),
  }));
  const share = (k, own) => own.reduce((n, b) => n + w[k * bones + b], 0);
  const loose = nodes.map((p, k) => (skin[k] ? [0, 0] : arms.map(({ own, limb: [a, b, c] }) => share(k, own) * smooth(Math.min(off(p, a, b), off(p, b, c)), near, far))));
  const good = nodes.flatMap((_, k) => (!skin[k] && arms.every(({ own }) => share(k, own) < 0.05) ? [k] : []));
  const by = gridOf(good.map((k) => nodes[k]), 0.05);
  const was = w.slice();
  loose.forEach(([left, right], k) => {
    if (left + right < 0.01) return;
    let found = [];
    for (let r = 0.05; found.length < 6 && r < 0.6; r *= 2) {
      found = [];
      by(nodes[k], r, (g, d) => found.push([good[g], d]));
    }
    found = found.sort((a, b) => a[1] - b[1]).slice(0, 6);
    const all = found.reduce((n, [, d]) => n + 1 / (d + 0.01), 0);
    if (!all) return;
    [left, right].forEach((part, s) => {
      const had = share(k, arms[s].own);
      if (had) for (const b of arms[s].own) w[k * bones + b] -= (was[k * bones + b] * part) / had;
    });
    for (const [g, d] of found) for (let b = 0; b < bones; b++) w[k * bones + b] += ((left + right) * was[g * bones + b]) / (d + 0.01) / all;
  });
}

/**
 * The triangles that lie wholly under another layer, within `depth` of it:
 * nobody sees them until the cloth over them bends otherwise. Kept: what has
 * a corner in the open, and what is round it. `lining`: only the inside of
 * a skirt, from `hem` to `waist`, out from the body's middle at `x`, `z`,
 * and nothing of the arms (`onArm`).
 */
function hiddenOf(points, normals, index, depth, lining) {
  const under = new Uint8Array(points.length);
  const [a, b, c, ab, ac, n] = Array.from({ length: 6 }, () => new Vector3());
  const boxes = [];
  for (let t = 0; t < index.length; t += 3) {
    const p = [0, 1, 2].map((e) => points[index[t + e]]);
    boxes.push(["x", "y", "z"].flatMap((d) => [Math.min(...p.map((q) => q[d])), Math.max(...p.map((q) => q[d]))]));
  }
  // Straight out from it, level: cloth hangs. (In a fold, out from the body; not in a sleeve.)
  const ways = points.flatMap((p, i) => {
    if (lining) {
      const out = new Vector3(p.x - lining.x, 0, p.z - lining.z).normalize();
      return p.y < lining.waist && p.y > lining.hem && normals[i].dot(out) < 0.2 && !lining.onArm(p) ? [[p, i, out]] : [];
    }
    const own = n.copy(normals[i]).setY(0);
    const out = own.lengthSq() < 0.2 ? [] : [[p, i, own.clone().normalize()]];
    if (Math.abs(p.x) < 0.16) out.push([p, i, new Vector3(p.x, 0, p.z).normalize()]);
    return out;
  });
  // (A lining is hidden even where it lies through its cloth by a little: down to `least`: there it showed as black nicks.)
  const least = lining ? lining.least : 0.001;
  ways.forEach(([p, i, dir]) => {
    const [x0, x1] = [p.x + dir.x * least, p.x + dir.x * depth].sort((m, o) => m - o);
    const [z0, z1] = [p.z + dir.z * least, p.z + dir.z * depth].sort((m, o) => m - o);
    for (let t = 0; t < index.length && !under[i]; t += 3) {
      const box = boxes[t / 3];
      if (box[0] > x1 || box[1] < x0 || box[2] > p.y || box[3] < p.y || box[4] > z1 || box[5] < z0) continue;
      a.copy(points[index[t]]);
      ab.copy(points[index[t + 1]]).sub(a);
      ac.copy(points[index[t + 2]]).sub(a);
      const h = dir.clone().cross(ac);
      const det = ab.dot(h);
      // (Only a side that faces out as it does: the coat's, not the body's other side.)
      if (Math.abs(det) < 1e-12 || c.copy(ab).cross(ac).dot(dir) <= 0) continue;
      const s = b.copy(p).sub(a);
      const u = s.dot(h) / det;
      const q = s.clone().cross(ab);
      const v = dir.dot(q) / det;
      const d = ac.dot(q) / det;
      if (u >= 0 && v >= 0 && u + v <= 1 && d > least && d < depth) under[i] = 1;
    }
  });
  // (By place, not by point: a cut of the texture is no edge of the cloth.)
  const place = points.map((p) => [p.x, p.y, p.z].map((v) => Math.round(v * 1000)).join());
  const open = new Set();
  const corners = (t) => [index[t], index[t + 1], index[t + 2]];
  for (let t = 0; t < index.length; t += 3) if (corners(t).some((i) => !under[i])) for (const i of corners(t)) if (!lining || !under[i]) open.add(place[i]);
  const kept = [];
  for (let t = 0; t < index.length; t += 3) if (corners(t).some((i) => open.has(place[i]))) kept.push(...corners(t));
  return kept;
}

/** What is held stiff in a hand (a staff, a spear): all of it on the forearm, and longer than it. Left as it is, or it bends. */
function propsOf(rig, nodes, w, next) {
  const bones = rig.names.length;
  const place = jointsOf(rig);
  const props = new Set();
  rig.names.map(boneKey).forEach((key, bone) => {
    if (!/ForeArm|Hand/.test(key)) return;
    for (const piece of piecesOf(next, (k) => w[k * bones + bone] >= 0.97)) if (piece.some((k) => nodes[k].distanceTo(place[bone]) > 0.5)) for (const k of piece) props.add(k);
  });
  return props;
}

/** One point for each place, with the facing and the weights of those there. */
function weld({ points, normals, bonesOf }, bones) {
  // (By distance, not by rounding, which splits a pair at a cell's edge.)
  const node = new Int32Array(points.length).fill(-1);
  const nodes = [];
  const facing = [];
  const near = gridOf(points, WELD * 4);
  points.forEach((p, i) => {
    if (node[i] >= 0) return;
    near(p, WELD, (j) => node[j] < 0 && (node[j] = nodes.length));
    nodes.push(p);
    facing.push(new Vector3());
  });
  const w = new Float64Array(nodes.length * bones);
  points.forEach((_, i) => {
    facing[node[i]].add(normals[i]);
    for (const [b, share] of bonesOf(i)) w[node[i] * bones + b] += share;
  });
  facing.forEach((n) => n.normalize());
  for (let k = 0; k < nodes.length; k++) {
    let sum = 0;
    for (let b = 0; b < bones; b++) sum += w[k * bones + b];
    for (let b = 0; b < bones; b++) w[k * bones + b] /= sum || 1;
  }
  return { node, nodes, facing, w };
}

/** The full level of a person Meshy rigged (OWN), with weights that keep its layers together. */
function mendOwn(id, bones, skin) {
  const { robe, cloak, stiff = [] } = OWN[id];
  const { node, nodes, facing, w: raw } = weld(skin, bones);
  let w = raw;
  const next = nodes.map(() => new Set());
  for (let t = 0; t < skin.index.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const [a, b] = [node[skin.index[t + e]], node[skin.index[t + ((e + 1) % 3)]]];
      if (a !== b) next[a].add(b), next[b].add(a);
    }
  // Its joints, which the file doesn't tell: where the weights of a bone and the one before it meet.
  const names = Array.from({ length: bones }, (_, b) => OWN_BONES[b] ?? `bone${b}`);
  const before = { 1: 0, 2: 1, 5: 2, 9: 8, 10: 9, 11: 10, 14: 13, 15: 14, 16: 15, 18: 0, 19: 18, 20: 19, 21: 20, 23: 0, 24: 23, 25: 24, 26: 25 };
  const rest = names.map((_, b) => {
    const at = new Vector3();
    let all = 0;
    nodes.forEach((p, k) => {
      const share = before[b] === undefined ? w[k * bones + b] : Math.min(w[k * bones + b], w[k * bones + before[b]]);
      at.addScaledVector(p, share);
      all += share;
    });
    at.divideScalar(all || 1);
    return [at.x, at.y, at.z, 0, 0, 0, 1, 1, 1, 1];
  });
  const rig = { names, parents: names.map(() => -1), rest };
  const hard = new Set();
  for (const { from, to, bone } of stiff)
    nodes.forEach((p, k) => {
      if ([p.x, p.y, p.z].some((v, i) => v < from[i] || v > to[i])) return;
      w.fill(0, k * bones, (k + 1) * bones);
      w[k * bones + names.indexOf(bone)] = 1;
      hard.add(k);
    });
  for (const k of propsOf(rig, nodes, w, next)) hard.add(k);
  // The arms and hands keep the weights they had, sleeves and all: those were good, and a skirt's or a
  // cloak's would tear them. In a cloak that Meshy hung on the arms, only the pieces that are an arm.
  const place = jointsOf(rig);
  const share = (k, keys) => keys.reduce((n, key) => n + w[k * bones + names.indexOf(`Left${key}`)] + w[k * bones + names.indexOf(`Right${key}`)], 0);
  const skirt = (k) => robe?.hands && nodes[k].y < robe.waist && (Math.abs(nodes[k].x) < robe.hands[0] || nodes[k].y < robe.hands[1]);
  const inArm = new Uint8Array(nodes.length);
  for (const piece of piecesOf(next, () => true)) if (piece.reduce((n, k) => n + share(k, ["ForeArm", "Hand"]), 0) > 0.6 * piece.length) for (const k of piece) inArm[k] = 1;
  const kept = nodes.map((_, k) => hard.has(k) || (cloak ? inArm[k] === 1 : !skirt(k) && share(k, ["Arm", "ForeArm", "Hand"]) > 0.5));
  // (A hand near the skirt has no say in it.)
  const far = nodes.map((_, k) => hard.has(k) || (cloak ? inArm[k] === 1 : !skirt(k) && share(k, ["ForeArm", "Hand"]) > 0.3));
  const of = (i) => w.subarray(node[i] * bones, (node[i] + 1) * bones);
  if (!robe) return { nodes, facing, w, of };
  bindRobe(rig, nodes, w, next, robe, (k) => kept[k]);
  if (cloak) loosen(rig, nodes, w, kept, cloak);
  // Even over whatever lies this near, whichever way it faces: the cloth, its lining and the folds move as one.
  const cloth = nodes.flatMap((_, k) => (kept[k] ? [] : [k]));
  const round = nodes.flatMap((_, k) => (far[k] ? [] : [k]));
  const by = gridOf(round.map((k) => nodes[k]), EVEN * 2);
  for (let turn = 0; turn < 4; turn++) {
    const out = w.slice();
    for (const k of cloth) {
      const own = out.subarray(k * bones, (k + 1) * bones).fill(0);
      let all = 0;
      by(nodes[k], EVEN * 2, (g, d) => {
        const weight = Math.exp(-((d / EVEN) ** 2));
        all += weight;
        for (let b = 0; b < bones; b++) own[b] += weight * w[round[g] * bones + b];
      });
      if (all) for (let b = 0; b < bones; b++) own[b] /= all;
      else own.set(w.subarray(k * bones, (k + 1) * bones));
    }
    w = out;
  }
  return { nodes, facing, w, middle: { x: place[0].x, z: place[0].z }, of };
}

/** The full level's points, one per place, with their mended weights. */
function mendFull(id, rig, { points, normals, index, bonesOf }) {
  const bones = rig.names.length;
  const keys = rig.names.map(boneKey);
  const { node, nodes, facing, w: raw } = weld({ points, normals, bonesOf }, bones);
  let w = raw;
  // Its neighbours along the cloth, and in the layer over or under it. Not
  // hands and feet, which only touch the cloth beside them.
  const next = nodes.map(() => new Set());
  for (let t = 0; t < index.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const [a, b] = [node[index[t + e]], node[index[t + ((e + 1) % 3)]]];
      if (a !== b) next[a].add(b), next[b].add(a);
    }
  if (ROBES[id]) bindRobe(rig, nodes, w, next, ROBES[id]);
  beltsOf(rig, nodes, w, next);
  const held = propsOf(rig, nodes, w, next);
  elbowsOf(rig, nodes, w, held);
  const bare = keys.flatMap((k, b) => (/Hand|Foot|Toe/.test(k) ? [b] : []));
  const skin = nodes.map((_, k) => held.has(k) || bare.reduce((n, b) => n + w[k * bones + b], 0) > 0.4);
  if (CLOAKS[id]) loosen(rig, nodes, w, skin, CLOAKS[id]);
  for (const a of held) for (const b of next[a]) if (!held.has(b)) next[a].delete(b), next[b].delete(a);
  const by = gridOf(nodes, LAYER);
  const to = new Vector3();
  nodes.forEach((p, a) => {
    if (skin[a]) return;
    let [best, most] = [-1, LAYER];
    by(p, LAYER, (b, d) => {
      if (b === a || d >= most || skin[b] || next[a].has(b) || facing[a].dot(facing[b]) < 0.4) return;
      if (Math.abs(to.copy(nodes[b]).sub(p).dot(facing[a])) < d * 0.6) return;
      for (const c of next[a]) if (next[c].has(b)) return;
      [best, most] = [b, d];
    });
    if (best >= 0) next[a].add(best), next[best].add(a);
  });
  const apart = (a, b) => {
    let d = 0;
    for (let j = 0; j < bones; j++) d += Math.abs(w[a * bones + j] - w[b * bones + j]);
    return d / 2;
  };
  // Spread only where it jumps: elbows and knees keep their bend.
  for (let round = 0; round < ROUNDS; round++) {
    const out = w.slice();
    nodes.forEach((_, a) => {
      if (held.has(a)) return;
      let jump = 0;
      for (const b of next[a]) jump = Math.max(jump, apart(a, b));
      const rate = Math.min(0.8, Math.max(0, (jump - JUMP) * 3));
      if (rate)
        for (let j = 0; j < bones; j++) {
          let sum = 0;
          for (const b of next[a]) sum += w[b * bones + j];
          out[a * bones + j] = w[a * bones + j] * (1 - rate) + (rate * sum) / next[a].size;
        }
    });
    w = out;
  }
  return { nodes, facing, w, of: (i) => w.subarray(node[i] * bones, (node[i] + 1) * bones) };
}

/** The four strongest bones as the file holds them: bytes that add up to 255. */
function fourOf(own) {
  const top = [...own.keys()].sort((a, b) => own[b] - own[a]).slice(0, 4);
  const sum = top.reduce((n, b) => n + own[b], 0);
  const bytes = top.map((b) => Math.round((own[b] / sum) * 255));
  bytes[0] += 255 - bytes.reduce((n, b) => n + b, 0);
  return [top.map((b, c) => (bytes[c] ? b : 0)), bytes];
}

/** A level's skin: its points and facing in metres, its triangles and what it is bound to. */
function skinOf(doc) {
  const node = doc.getRoot().listNodes().find((n) => n.getMesh());
  const prims = node.getMesh().listPrimitives();
  if (prims.length !== 1) throw new Error("more than one piece");
  const [prim] = prims;
  const local = new Matrix4().fromArray(node.getWorldMatrix());
  const turn = new Matrix3().getNormalMatrix(local);
  const [pos, normal, joints, weights] = ["POSITION", "NORMAL", "JOINTS_0", "WEIGHTS_0"].map((s) => prim.getAttribute(s));
  const each = (a, f) => Array.from({ length: a.getCount() }, (_, i) => f(new Vector3(...a.getElement(i, []))));
  return {
    points: each(pos, (v) => v.applyMatrix4(local)),
    normals: each(normal, (v) => v.applyMatrix3(turn).normalize()),
    index: prim.getIndices().getArray(),
    bonesOf: (i) => joints.getElement(i, []).map((b, c) => [b, weights.getElement(i, [])[c]]),
    // (Arrays of their own: the two may be shared with other data in the file.)
    leaveOut(depth, lining) {
      const kept = hiddenOf(this.points, this.normals, this.index, depth, lining);
      const was = prim.getIndices();
      this.index = new (was.getArray().constructor)(kept);
      was.setArray(this.index);
    },
    /** Leaves out the triangles whose middle passes `test` (its place, and its spot on the picture). */
    drop(test) {
      const uv = prim.getAttribute("TEXCOORD_0");
      const was = prim.getIndices();
      const kept = [];
      for (let t = 0; t < this.index.length; t += 3) {
        const three = [0, 1, 2].map((e) => this.index[t + e]);
        const [u, v] = [0, 1].map((e) => three.reduce((n, i) => n + uv.getElement(i, [])[e], 0) / 3);
        const middle = three.reduce((p, i) => p.addScaledVector(this.points[i], 1 / 3), new Vector3());
        if (!test(middle, u, v)) kept.push(...three);
      }
      this.index = new (was.getArray().constructor)(kept);
      was.setArray(this.index);
    },
    write(of) {
      const j = new Uint8Array(pos.getCount() * 4);
      const w = new Uint8Array(pos.getCount() * 4);
      for (let i = 0; i < pos.getCount(); i++) {
        const [bones, bytes] = fourOf(of(i));
        j.set(bones, i * 4);
        w.set(bytes, i * 4);
      }
      joints.setArray(j);
      weights.setArray(w).setNormalized(true);
    },
  };
}

/** Mends the levels of one person, the full one first (gltf-transform documents, whose scene has its `mixamoRig`). */
/** How light (0-1, as painted) a file's picture is at a spot of it. */
async function lightOf(doc) {
  const image = doc.getRoot().listMaterials()[0].getBaseColorTexture().getImage();
  const { data, info } = await sharp(Buffer.from(image)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const at = (v, n) => Math.min(n - 1, Math.floor((((v % 1) + 1) % 1) * n));
  return (a, b) => {
    const i = (at(b, info.height) * info.width + at(a, info.width)) * info.channels;
    return (data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11) / 255;
  };
}

export function mendPerson(id, docs, own = 0, pictures = []) {
  const rig = docs[0].getRoot().listScenes()[0].getExtras().mixamoRig;
  const skins = docs.map(skinOf);
  const bones = own || rig.names.length;
  const full = own ? mendOwn(id, bones, skins[0]) : mendFull(id, rig, skins[0]);
  const near = gridOf(full.nodes, 0.03);
  skins.forEach((skin, level) => {
    if (CLOAKS[id]?.under) skin.leaveOut(CLOAKS[id].under);
    const hair = HAIR[id];
    if (hair && pictures[level]) skin.drop((p, a, b) => p.y > hair.from && p.z < hair.behind && pictures[level](a, b) < hair.dark);
    // (Without its dark lining a skirt shows the back of its own cloth inside, and nothing comes through it.)
    if (own && OWN[id].robe) {
      const arms = Object.keys(OWN_BONES).filter((b) => /Arm|Hand/.test(OWN_BONES[b])).map(Number);
      const onArm = (p) => {
        let [least, k] = [Infinity, -1];
        near(p, 0.06, (g, d) => d < least && ([least, k] = [d, g]));
        return k < 0 || arms.reduce((n, b) => n + full.w[k * bones + b], 0) > 0.15;
      };
      // (The lighter levels' cloth and lining cross by more.)
      skin.leaveOut(level ? 0.08 : 0.05, { ...full.middle, least: level ? -0.035 : -0.012, waist: OWN[id].robe.waist, hem: OWN[id].robe.hem, onArm });
      const { waist, hem, lining } = OWN[id].robe;
      if (lining && pictures[level]) skin.drop((p, a, b) => p.y > hem && p.y < waist - 0.1 && pictures[level](a, b) < lining);
    }
    if (!level) return skin.write(full.of);
    // What of the full level is nearest and faces the same way.
    skin.write((i) => {
      const own = new Float64Array(bones);
      for (const [r, facing] of [[0.03, 0.3], [0.09, 0], [0.3, -1]]) {
        const found = [];
        near(skin.points[i], r, (k, d) => full.facing[k].dot(skin.normals[i]) >= facing && found.push([k, d]));
        if (!found.length) continue;
        for (const [k, d] of found.sort((a, b) => a[1] - b[1]).slice(0, 4)) for (let b = 0; b < bones; b++) own[b] += full.w[k * bones + b] / (d * d + 1e-7);
        break;
      }
      return own;
    });
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const only = args.filter((a) => !a.startsWith("--"));
  if (!only.length && !args.includes("--all")) throw Error("which people? (see the top of this file)");
  const root = new URL("../../", import.meta.url);
  const listFile = new URL("src/data/models.json", root);
  const list = JSON.parse(readFileSync(listFile, "utf8"));
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });
  for (const [id, m] of Object.entries(list)) {
    const own = m.anim?.file && OWN[id] ? m.anim.bones : 0;
    if ((m.anim?.family !== "mixamo" && !own) || (only.length && !only.includes(id))) continue;
    // (Read from the WebP files for both sets: they share their triangles and their picture's layout.)
    let pictures = [];
    for (const set of ["files", "ktx2"]) {
      if (!m[set]) continue;
      const docs = [];
      for (const file of m[set]) docs.push(await io.readBinary(new Uint8Array(readFileSync(new URL(`public${file}`, root)))));
      if (set === "files" && ((own && OWN[id].robe?.lining) || HAIR[id])) pictures = await Promise.all(docs.map(lightOf));
      mendPerson(id, docs, own, pictures);
      for (const [level, doc] of docs.entries()) {
        const bytes = await io.writeBinary(doc);
        const name = `/models/${id}-lod${level}-${createHash("sha1").update(bytes).digest("hex").slice(0, 12)}.glb`;
        const old = m[set][level];
        if (args.includes("--dry") || name === old) continue;
        writeFileSync(new URL(`public${name}`, root), bytes);
        unlinkSync(new URL(`public${old}`, root));
        m[set][level] = name;
      }
    }
  }
  if (!args.includes("--dry")) writeFileSync(listFile, JSON.stringify(list, null, 1) + "\n");
}
