// The colour groups of each generic person's picture, for the map's
// per-person dress (src/app/estudio/mapa/webgpu/dress.ts). A Meshy person's
// clothes, skin and hair are all painted into one picture, and a cream
// headcloth and a face can share a hue, so no rule on colour alone tells
// them apart. Here each model's lod0 is sampled over its surface (texels at
// its triangles, by area), its colours grouped (k-means, 10 groups), and
// each group given a role from where it sits on the body:
// - skin: the group the face is painted in (the front of the head);
// - hair: a dark group the top and back of the head are mostly painted in;
// - keep: very dark (belts, sandals, shadow) or rare groups;
// - cloth: the rest, undyed (greyish: linen, wool) or dyed.
// Writes src/data/dress-zones.json: model -> { face: [y, z] (metres: the
// face is above y and in front of z), groups: [[r, g, b, role, slot], ...] }
// (sRGB 0-1; role 0 keep, 1 skin, 2 hair, 3 undyed, 4 dyed; slot: which of
// the copy's colours a cloth group takes, so two garments differ).
// The groups' numbers are named by hand in src/data/aliases.json (`bases`) and
// dress.ts (MENDS), and a new run may order them another way:
// on 2026-12-31 a rerun moved thirteen people's, and all the persas went
// green. So whoever is in the file stays as they are unless named here; then
// write their numbers again in both places.
//   node scripts/models/dress-zones.mjs [id ...]
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import sharp from "sharp";
import fs from "node:fs";

const PEOPLE = [
  "israelite-man", "israelite-woman", "israelite-child", "israelite-elder", "israelite-shepherd", "israelite-farmer", "israelite-fisherman",
  "water-carrier", "merchant", "roman-citizen", "roman-woman", "greek-man", "egyptian-man", "egyptian-woman",
];
// Named characters whose picture is grouped only for the kinds made from them
// (src/data/aliases.json: another person's model in fixed clothes): marked
// `fixed`, they are never dressed at random themselves. Last, so the groups
// of the people above come out as before.
const BASES = [
  "maria", "rebeca", "sara", "isaac", "elias", "noe", "lot", "juan-apostol", "lucas", "nehemias", "jose", "jose-carpintero",
  "levite-priest", "timoteo", "centurion",
];
const K = 10;

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
const models = JSON.parse(fs.readFileSync("src/data/models.json", "utf8"));

// A small deterministic random, so the groups come out the same each run.
let seed = 7;
const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);

const sat = ([r, g, b]) => {
  const hi = Math.max(r, g, b);
  return hi > 0 ? (hi - Math.min(r, g, b)) / hi : 0;
};
const luma = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const dist2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

/** Colour samples over the model's surface: { c: sRGB, w: area, p: [x, y, z] }. */
async function samples(file) {
  const doc = await io.read("public" + file);
  const out = [];
  const images = new Map();
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const m = node.getWorldMatrix();
    for (const prim of mesh.listPrimitives()) {
      const tex = prim.getMaterial()?.getBaseColorTexture();
      if (!tex) continue;
      let img = images.get(tex);
      if (!img) {
        const { data, info } = await sharp(Buffer.from(tex.getImage())).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
        images.set(tex, (img = { data, w: info.width, h: info.height }));
      }
      const pos = prim.getAttribute("POSITION");
      const uv = prim.getAttribute("TEXCOORD_0");
      const idx = prim.getIndices();
      const n = idx ? idx.getCount() : pos.getCount();
      const at = (i) => (idx ? idx.getScalar(i) : i);
      const P = (v) => {
        const [x, y, z] = pos.getElement(v, []);
        return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
      };
      const texel = (u, v) => {
        const x = Math.min(img.w - 1, Math.max(0, Math.floor((u - Math.floor(u)) * img.w)));
        const y = Math.min(img.h - 1, Math.max(0, Math.floor((v - Math.floor(v)) * img.h)));
        const o = (y * img.w + x) * 4;
        return [img.data[o] / 255, img.data[o + 1] / 255, img.data[o + 2] / 255];
      };
      for (let t = 0; t < n; t += 3) {
        const [a, b, c] = [at(t), at(t + 1), at(t + 2)];
        const [pa, pb, pc] = [P(a), P(b), P(c)];
        const e1 = pb.map((x, i) => x - pa[i]);
        const e2 = pc.map((x, i) => x - pa[i]);
        const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        const area = Math.hypot(...cr) / 2;
        const [ua, ub, uc] = [uv.getElement(a, []), uv.getElement(b, []), uv.getElement(c, [])];
        // Four points in the triangle: its middle and toward each corner.
        for (const [wa, wb, wc] of [[1 / 3, 1 / 3, 1 / 3], [0.6, 0.2, 0.2], [0.2, 0.6, 0.2], [0.2, 0.2, 0.6]]) {
          const u = ua[0] * wa + ub[0] * wb + uc[0] * wc;
          const v = ua[1] * wa + ub[1] * wb + uc[1] * wc;
          const p = [0, 1, 2].map((i) => pa[i] * wa + pb[i] * wb + pc[i] * wc);
          out.push({ c: texel(u, v), w: area / 4, p });
        }
      }
    }
  }
  return out;
}

/** k-means++ on the colours, weighted by area. */
function groups(s) {
  const centres = [s[Math.floor(random() * s.length)].c];
  while (centres.length < K) {
    const d = s.map((x) => Math.min(...centres.map((c) => dist2(x.c, c))) * x.w);
    let r = random() * d.reduce((a, b) => a + b, 0);
    let i = 0;
    while (i < d.length - 1 && (r -= d[i]) > 0) i++;
    centres.push(s[i].c);
  }
  const of = new Int32Array(s.length);
  for (let round = 0; round < 40; round++) {
    s.forEach((x, i) => {
      let best = 0;
      for (let k = 1; k < K; k++) if (dist2(x.c, centres[k]) < dist2(x.c, centres[best])) best = k;
      of[i] = best;
    });
    for (let k = 0; k < K; k++) {
      const sum = [0, 0, 0];
      let w = 0;
      s.forEach((x, i) => {
        if (of[i] !== k) return;
        sum[0] += x.c[0] * x.w;
        sum[1] += x.c[1] * x.w;
        sum[2] += x.c[2] * x.w;
        w += x.w;
      });
      if (w > 0) centres[k] = sum.map((v) => v / w);
    }
  }
  return { centres, of };
}

const again = new Set(process.argv.slice(2));
const before = JSON.parse(fs.readFileSync("src/data/dress-zones.json", "utf8"));
const out = {};
for (const id of [...PEOPLE, ...BASES]) {
  const entry = models[id];
  if (!entry) continue;
  if (before[id] && !again.has(id)) {
    out[id] = before[id];
    continue;
  }
  const s = await samples(entry.files[0]);
  const ys = s.map((x) => x.p[1]);
  const bottom = Math.min(...ys);
  const height = Math.max(...ys) - bottom;
  const h = (x) => (x.p[1] - bottom) / height;
  const { centres, of } = groups(s);
  const share = new Array(K).fill(0);
  s.forEach((x, i) => (share[of[i]] += x.w));
  const total = share.reduce((a, b) => a + b, 0);
  const count = (pick) => {
    const c = new Array(K).fill(0);
    s.forEach((x, i) => pick(x) && (c[of[i]] += x.w));
    return c;
  };
  const top = (c) => c.indexOf(Math.max(...c));
  // Skin: the group the centre of the face (eyes and nose, the front-most
  // few centimetres) and the hands (the outermost points low on the arms)
  // are painted in, among groups that look like skin (orange, lightly
  // coloured): the face's edge is headcloth and beard.
  const faceBand = s.filter((x) => h(x) > 0.875 && h(x) < 0.915);
  const front = Math.max(...faceBand.map((x) => x.p[2]));
  const handBand = s.filter((x) => h(x) > 0.36 && h(x) < 0.56);
  const reach = Math.max(...handBand.map((x) => Math.abs(x.p[0])));
  const face = count((x) => h(x) > 0.875 && h(x) < 0.915 && x.p[2] > front - 0.025);
  const hands = count((x) => h(x) > 0.36 && h(x) < 0.56 && Math.abs(x.p[0]) > reach - 0.05);
  const skinLike = ([r, g, b]) => {
    const hue = r > Math.max(g, b) ? (g - b) / (r - Math.min(g, b)) : 0;
    const q = sat([r, g, b]);
    return hue > 0.15 && hue < 0.8 && q > 0.15 && q < 0.7 && Math.max(r, g, b) > 0.3 ? 1 : 0.05;
  };
  const faceTotal = face.reduce((a, b) => a + b, 0) || 1;
  const handTotal = hands.reduce((a, b) => a + b, 0) || 1;
  const skin = top(centres.map((c, k) => (face[k] / faceTotal + 0.5 * (hands[k] / handTotal)) * skinLike(c)));
  // Hair: a dark group the top and back of the head are mostly painted in,
  // and not much of the rest (a dark mantle over the head is cloth).
  const crown = count((x) => h(x) > 0.93 || (h(x) > 0.86 && x.p[2] < front - 0.12));
  const hairK = top(crown.map((v, k) => (k === skin || luma(centres[k]) > 0.22 || share[k] / total > 0.15 ? 0 : v)));
  // A group that paints much of the face or the hands is skin too (its
  // shade), whatever else it covers: a dyed face is worse than a sash left
  // its own colour. Not a big group: that is the main garment.
  const skins = new Set([skin]);
  centres.forEach((c, k) => {
    if (skinLike(c) > 0.5 && share[k] / total < 0.2 && (face[k] / faceTotal > 0.1 || hands[k] / handTotal > 0.15)) skins.add(k);
  });
  // And a skin-like group very near the face's own (a bare torso, lit).
  centres.forEach((c, k) => {
    if (skinLike(c) > 0.5 && dist2(c, centres[skin]) < 0.075 ** 2) skins.add(k);
  });
  let slot = 0;
  const groupsOf = centres.map((c, k) => {
    const role = skins.has(k) ? 1 : k === hairK && crown[hairK] > 0 ? 2 : luma(c) < 0.09 || share[k] / total < 0.03 ? 0 : sat(c) < 0.25 ? 3 : 4;
    return [...c.map((v) => Math.round(v * 1000) / 1000), role, role >= 3 ? slot++ : 0];
  });
  // The face, in the model's metres: above the chin, the front few
  // centimetres of the head. No dye there: a lit cheek can lie nearer a
  // garment's colour than the skin's, and a dyed face is the worst miss.
  const round = (v) => Math.round(v * 1000) / 1000;
  out[id] = { face: [round(bottom + 0.845 * height), round(front - 0.07)], groups: groupsOf, ...(BASES.includes(id) ? { fixed: true } : {}) };
  const name = ["keep", "skin", "hair", "undyed", "dyed"];
  console.log(id.padEnd(20), out[id].groups.map(([r, g, b, role, sl], k) => `${name[role]}${role >= 3 ? sl : ""} #${[r, g, b].map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("")} ${Math.round((100 * share[k]) / total)}%`).join("  "));
}
fs.writeFileSync("src/data/dress-zones.json", JSON.stringify(out) + "\n");
