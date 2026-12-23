// The leg joints of the Meshy-rigged people, for the feet on hills
// (src/app/estudio/mapa/webgpu/models.ts makeIk). Their files carry the baked
// bone matrices and each vertex's bones, but not the skeleton, so each joint
// is worked out from what is there: a knee is the place that the thigh's
// matrix and the shin's both move to the same spot, in every frame. A knee
// turns about one axis only, so along it any place would do: held weakly to
// the middle of the vertices the two bones share.
// The spine's, the neck's and the head's joints come the same way, for people
// who look at something (webgpu/gaze.ts).
// Writes src/data/meshy-legs.json: model -> { rest: the joints at rest in
// mixamo.ts LEG_JOINTS' order (metres), upper: the spine's, the neck's and
// the head's, arms: the shoulder's, the elbow's and the hand's middle, left and right, error: how far apart the two bones
// leave the worst of them in any frame (millimetres) }.
//   node scripts/models/meshy-legs.mjs     (after importing one again)
import { readFileSync, writeFileSync } from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";

// Meshy's rig always has these 28 bones in this order (checked on every one
// by where its vertices are: `order` below).
const BONES = 28;
const LEGS = { hips: 0, left: [18, 19, 20], right: [23, 24, 25] };
// The hips and the first of the spine; the chest and the neck; the neck and the head.
const UPPER = [[0, 1], [3, 4], [4, 5]];
// The left arm's bones from the collar to the hand, and the right's: for a
// staff held (staff.ts) and for falling face down (prostrate.ts).
const ARMS = [[8, 9, 10, 11], [13, 14, 15, 16]];

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
const models = JSON.parse(readFileSync("src/data/models.json", "utf8"));

const half = (h) => {
  const s = h >> 15 ? -1 : 1;
  const e = (h >> 10) & 31;
  const f = h & 1023;
  return e === 0 ? s * f * 2 ** -24 : s * (1 + f / 1024) * 2 ** (e - 15);
};

/** Solves a 3×3 system (symmetric, positive). */
function solve(A, b) {
  const m = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < 3; c++) {
    let p = c;
    for (let r = c + 1; r < 3; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    [m[c], m[p]] = [m[p], m[c]];
    for (let r = 0; r < 3; r++) if (r !== c) {
      const f = m[r][c] / m[c][c];
      for (let k = c; k < 4; k++) m[r][k] -= f * m[c][k];
    }
  }
  return [0, 1, 2].map((r) => m[r][3] / m[r][r]);
}

const out = {};
for (const [id, model] of Object.entries(models)) {
  const { anim } = model;
  if (!anim || anim.family === "mixamo" || anim.bones !== BONES || !anim.clips.walk) continue;
  const file = readFileSync("public" + anim.file);
  const data = new Uint16Array(file.buffer, file.byteOffset, file.length / 2);
  const rows = data.length / (BONES * 12);
  const M = (row, bone) => Array.from({ length: 12 }, (_, i) => half(data[(row * BONES + bone) * 12 + i]));
  // The vertices each bone leads, and those two bones share.
  const own = Array.from({ length: BONES }, () => [0, 0, 0, 0]);
  const shared = new Map();
  const doc = await io.read("public" + model.files[0]);
  for (const node of doc.getRoot().listNodes()) {
    const world = node.getWorldMatrix();
    for (const prim of node.getMesh()?.listPrimitives() ?? []) {
      const [pos, joints, weights] = ["POSITION", "JOINTS_0", "WEIGHTS_0"].map((n) => prim.getAttribute(n));
      if (!joints) continue;
      for (let v = 0; v < pos.getCount(); v++) {
        const p = pos.getElement(v, []);
        const x = [0, 1, 2].map((r) => world[r] * p[0] + world[4 + r] * p[1] + world[8 + r] * p[2] + world[12 + r]);
        const js = joints.getElement(v, []);
        const ws = weights.getElement(v, []);
        const add = (to, w) => {
          for (let r = 0; r < 3; r++) to[r] += x[r] * w;
          to[3] += w;
        };
        js.forEach((j, k) => add(own[j], ws[k]));
        for (let a = 0; a < 4; a++)
          for (let b = 0; b < 4; b++) {
            if (js[a] >= js[b] || !ws[a] || !ws[b]) continue;
            const key = `${js[a]}-${js[b]}`;
            if (!shared.has(key)) shared.set(key, [0, 0, 0, 0]);
            add(shared.get(key), ws[a] * ws[b]);
          }
      }
    }
  }
  const middle = (c) => c.slice(0, 3).map((v) => v / c[3]);
  const height = (bone) => own[bone][1] / own[bone][3];
  const order = [LEGS.left, LEGS.right].every(([thigh, shin, foot]) => height(thigh) > height(shin) && height(shin) > height(foot)) && height(LEGS.hips) > height(LEGS.left[0]);
  const sides = middle(own[LEGS.left[2]])[0] > middle(own[LEGS.right[2]])[0];
  if (!order || !sides) {
    console.warn(`${id}: its bones are not where Meshy's rig has them; left out`);
    continue;
  }
  let error = 0;
  const joint = (a, b) => {
    const prior = middle(shared.get(`${a}-${b}`) ?? own[b]);
    const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    const rhs = [0, 0, 0];
    for (let row = 0; row < rows; row++) {
      const [p, q] = [M(row, a), M(row, b)];
      for (let r = 0; r < 3; r++) {
        const d = [0, 1, 2].map((c) => p[r * 4 + c] - q[r * 4 + c]);
        const e = q[r * 4 + 3] - p[r * 4 + 3];
        for (let i = 0; i < 3; i++) {
          rhs[i] += d[i] * e;
          for (let j = 0; j < 3; j++) A[i][j] += d[i] * d[j];
        }
      }
    }
    const weak = 1e-3 * rows;
    for (let i = 0; i < 3; i++) {
      A[i][i] += weak;
      rhs[i] += weak * prior[i];
    }
    const at = solve(A, rhs);
    for (let row = 0; row < rows; row++) {
      const [p, q] = [M(row, a), M(row, b)];
      const apart = Math.hypot(...[0, 1, 2].map((r) => [0, 1, 2].reduce((s, c) => s + (p[r * 4 + c] - q[r * 4 + c]) * at[c], p[r * 4 + 3] - q[r * 4 + 3])));
      error = Math.max(error, apart);
    }
    return at;
  };
  const side = ([thigh, shin, foot]) => [joint(LEGS.hips, thigh), joint(thigh, shin), joint(shin, foot)];
  const [left, right] = [side(LEGS.left), side(LEGS.right)];
  const hips = left[0].map((v, i) => (v + right[0][i]) / 2);
  const upper = UPPER.map(([a, b]) => joint(a, b));
  const round = (list) => list.map((p) => p.map((v) => +v.toFixed(4)));
  out[id] = { rest: round([hips, ...left, ...right]), upper: round(upper), arms: round(ARMS.flatMap(([a, b, c, d]) => [joint(a, b), joint(b, c), middle(own[d])])), error: +(error * 1000).toFixed(1) };
  console.log(id.padEnd(20), JSON.stringify(out[id].rest), "upper", JSON.stringify(out[id].upper), "worst", out[id].error, "mm");
}
writeFileSync("src/data/meshy-legs.json", `{\n${Object.entries(out).map(([id, v]) => `  ${JSON.stringify(id)}: ${JSON.stringify(v)}`).join(",\n")}\n}\n`);
