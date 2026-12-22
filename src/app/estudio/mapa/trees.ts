// Trees grown in code, as a stand-in for the generated models that ran out
// with the Meshy credits (plans/3d-workflow.md). A seeded branching skeleton
// (trunk, limbs, branches, twigs) swept into tapered tubes of bark, and a
// crown of leaf cards: small crossed pictures of leaves, cut out by their
// alpha, lit as one rounded mass (their normals point out of the crown, as
// foliage in games is usually lit) and darker inside. The bark and leaf
// pictures are drawn here too, so a tree is numbers only: nothing to
// download, the same every time, and as many variants as seeds.
//
// The levels share one skeleton: the lighter ones drop the twigs, use fewer
// sides round each tube and fewer, larger leaf cards, so the crown keeps its
// outline as it steps down. buildings.ts registers them in PROCEDURAL, so
// models.ts and webgpu/models.ts draw them like any model, cards from afar
// included (baked in the browser).
//
// The terebinth (Hebrew ’elah, Pistacia; Génesis 35:4, Jueces 6:11, 1 Samuel
// 17:2 «valle de Elá», Isaías 6:13 «como un árbol grande... y como un
// roble»): a big tree of the hills, a short thick trunk that parts low into a
// few spreading limbs, a broad rounded crown wider than it is tall, grey
// bark, dark leathery leaves of a few pairs of leaflets. Up to about 10 m.
import * as THREE from "three";

type Part = { geometry: THREE.BufferGeometry; material: THREE.Material; local: THREE.Matrix4 };
type V = THREE.Vector3;

/** A seeded random number in [0, 1) (mulberry32). */
function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- The pictures --------------------------------------------------------------

/**
 * Mip levels made here rather than by the GPU: an averaged alpha thins
 * cut-out leaves to nothing a few levels down (the crown goes see-through
 * from afar). Each level's alpha is scaled until as much of it passes the
 * cut as of the full picture (coverage kept).
 */
function mipChain(data: Uint8Array, size: number, cut: number, keepCoverage: boolean) {
  const coverage = (d: Uint8Array, s = 1) => {
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] * s > cut * 255) n++;
    return n / (d.length / 4);
  };
  const want = coverage(data);
  const levels = [{ data, width: size, height: size }];
  let prev = data;
  for (let s = size >> 1; s >= 1; s >>= 1) {
    const d = new Uint8Array(s * s * 4);
    const ps = s * 2;
    for (let y = 0; y < s; y++)
      for (let x = 0; x < s; x++) {
        let r = 0, g = 0, b = 0, a = 0;
        for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          const o = ((y * 2 + dy) * ps + x * 2 + dx) * 4;
          // Colour weighted by alpha: no dark fringe from the empty texels.
          const w = prev[o + 3] / 255 + 1e-3;
          r += prev[o] * w;
          g += prev[o + 1] * w;
          b += prev[o + 2] * w;
          a += w;
        }
        const o = (y * s + x) * 4;
        d[o] = r / a;
        d[o + 1] = g / a;
        d[o + 2] = b / a;
        d[o + 3] = Math.min(255, (a / 4) * 255);
      }
    if (keepCoverage) {
      let lo = 1, hi = 4;
      for (let k = 0; k < 12; k++) {
        const mid = (lo + hi) / 2;
        if (coverage(d, mid) < want) lo = mid;
        else hi = mid;
      }
      for (let i = 3; i < d.length; i += 4) d[i] = Math.min(255, d[i] * hi);
    }
    levels.push({ data: d, width: s, height: s });
    prev = d;
  }
  return levels;
}

function pictureTexture(data: Uint8Array, size: number, cut: number, cutOut: boolean) {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.mipmaps = mipChain(data, size, cut, cutOut) as unknown as typeof t.mipmaps;
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = cutOut ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

const LEAF_CUT = 0.4;

/**
 * A spray of terebinth leaves: a few compound leaves from a twig at the
 * picture's foot, each a stalk with pairs of dark oval leaflets and one at
 * its tip. Transparent between them.
 */
function leafPicture(size = 256) {
  const rnd = random(4111);
  const d = new Uint8Array(size * size * 4);
  // The empty texels carry a leaf colour too (filtering at the cut's edge).
  for (let i = 0; i < d.length; i += 4) {
    d[i] = 44;
    d[i + 1] = 62;
    d[i + 2] = 20;
  }
  const put = (x: number, y: number, r: number, g: number, b: number) => {
    const xi = Math.round(x);
    const yi = Math.round(y);
    if (xi < 0 || yi < 0 || xi >= size || yi >= size) return;
    const o = (yi * size + xi) * 4;
    d[o] = r;
    d[o + 1] = g;
    d[o + 2] = b;
    d[o + 3] = 255;
  };
  /** An oval leaflet along direction `a`, with a paler midrib and a lit side. */
  const leaflet = (cx: number, cy: number, a: number, len: number, wid: number, tone: number) => {
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const R = Math.ceil(len);
    for (let y = -R; y <= R; y++)
      for (let x = -R; x <= R; x++) {
        const u = (x * ca + y * sa) / len; // along, -1..1
        const v = (-x * sa + y * ca) / wid; // across
        if (u * u + v * v > 1) continue;
        // Pointed toward the tip.
        if (u > 0.3 && Math.abs(v) > (1 - u) * 1.3) continue;
        const rib = Math.abs(v) < 0.12 ? 18 : 0;
        const lit = v < 0 ? 12 : -8;
        // Leaves near the twig lie in the shade of those over them: the
        // spray has a dark heart and light tips, which is what tells one
        // spray from the next once the leaves are too small to see.
        const deep = Math.min(1, Math.max(0, (size * 0.92 - cy - y) / (size * 0.7)));
        const k = 0.55 + 0.6 * deep;
        const s = tone + lit;
        put(cx + x, cy + y, (50 + s + rib) * k, (72 + s * 1.2 + rib) * k, (22 + s * 0.4 + rib * 0.4) * k);
      }
  };
  const leaves = 6;
  for (let k = 0; k < leaves; k++) {
    // From near the foot, fanned upward.
    const a0 = -Math.PI / 2 + (k / (leaves - 1) - 0.5) * 2.2 + (rnd() - 0.5) * 0.25;
    const x0 = size / 2 + (rnd() - 0.5) * size * 0.1;
    const y0 = size * 0.92;
    const len = size * (0.42 + rnd() * 0.12);
    const pairs = 3 + Math.floor(rnd() * 3);
    const tone = Math.floor((rnd() - 0.5) * 22);
    // The stalk.
    for (let t = 0; t < len; t += 0.5)
      for (let w = -1; w <= 1; w++) put(x0 + Math.cos(a0) * t - Math.sin(a0) * w, y0 + Math.sin(a0) * t + Math.cos(a0) * w, 82, 86, 48);
    for (let p = 1; p <= pairs; p++) {
      const t = len * (0.25 + (0.7 * p) / pairs);
      const cx = x0 + Math.cos(a0) * t;
      const cy = y0 + Math.sin(a0) * t;
      const ll = size * 0.085;
      for (const side of [-1, 1]) {
        const a = a0 + side * (0.95 + (rnd() - 0.5) * 0.3);
        leaflet(cx + Math.cos(a) * ll * 0.9, cy + Math.sin(a) * ll * 0.9, a, ll, ll * 0.38, tone + Math.floor((rnd() - 0.5) * 12));
      }
    }
    const tip = len + size * 0.07;
    leaflet(x0 + Math.cos(a0) * tip, y0 + Math.sin(a0) * tip, a0, size * 0.08, size * 0.032, tone);
  }
  return pictureTexture(d, size, LEAF_CUT, true);
}

/** Grey bark in long fissured plates, one tile 1 m round and 2 m along. */
function barkPicture(size = 128) {
  const d = new Uint8Array(size * size * 4);
  const rnd = random(907);
  const cols = 9;
  // Fissures down the trunk, wavering, at whole-number places round it (it tiles).
  const wave = Array.from({ length: cols }, () => [rnd() * 6.28, 0.5 + rnd() * 1.5, rnd()]);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let crack = 1;
      for (let c = 0; c < cols; c++) {
        const [ph, amp, off] = wave[c];
        const cx = ((c + off * 0.6) / cols) * size + amp * 2 * Math.sin((y / size) * Math.PI * 4 + ph);
        let dx = Math.abs(x - cx);
        dx = Math.min(dx, size - dx);
        crack = Math.min(crack, Math.min(1, dx / 2.2));
      }
      // Cross breaks between the plates.
      const plate = Math.sin((y / size) * Math.PI * 14 + Math.floor((x / size) * cols) * 1.7);
      const across = plate > 0.96 ? 0.6 : 1;
      const grain = 0.88 + 0.12 * Math.sin(x * 0.9 + y * 0.13) * Math.sin(y * 0.37);
      const v = (0.35 + 0.65 * crack * across) * grain;
      const o = (y * size + x) * 4;
      d[o] = 128 * v + 18;
      d[o + 1] = 122 * v + 16;
      d[o + 2] = 110 * v + 14;
      d[o + 3] = 255;
    }
  return pictureTexture(d, size, 0, false);
}

let bark: THREE.MeshStandardMaterial | null = null;
/** One bark for every tree made here (its colour is in the vertices). The sky's reflection as faint as the imported models' (webgpu/models.ts load). */
const barkMaterial = () => (bark ??= new THREE.MeshStandardMaterial({ map: barkPicture(), vertexColors: true, roughness: 0.95, metalness: 0, envMapIntensity: 0.6 }));

const PICTURES: Record<string, () => THREE.DataTexture> = { terebinth: leafPicture };
const leaves = new Map<string, THREE.MeshStandardMaterial>();
/** A species' leaves, one material for all its variants. */
function leafMaterial(name: string) {
  let m = leaves.get(name);
  if (!m) {
    // Front faces only: each card is written twice, one per side, each
    // with the crown's outward normal leaning to the side it shows
    // (leafGeometry says why). No gloss, and a faint reflection: the sky's
    // greyed the crown.
    m = new THREE.MeshStandardMaterial({ map: PICTURES[name](), vertexColors: true, roughness: 1, metalness: 0, alphaTest: LEAF_CUT, envMapIntensity: 0.6 });
    leaves.set(name, m);
  }
  return m;
}

// --- The skeleton --------------------------------------------------------------

type Branch = { points: V[]; radii: number[]; depth: number };

/** A species' shape, in metres. */
type Species = {
  /** Its name in the models' ids (`<name>-<variant>`), and its leaf picture. */
  name: string;
  /** Trunk height before it parts, and its radius at the foot. */
  trunk: number;
  trunkRadius: number;
  /** Limbs from the trunk's top, how far they lean from upright (radians; every other one between), lengths by depth. */
  limbs: [number, number];
  spread: [number, number];
  lengths: number[];
  /** Children of a limb or branch. */
  forks: [number, number];
  /**
   * Instead of a trunk that parts: one stem to the top (`trunk` is then the
   * whole height), with this many branches along it from `from` (0-1) up,
   * as long as `reach` says at each height (0 the lowest branch, 1 the top)
   * and leaning from upright by `lean` at the foot and at the top.
   */
  leader?: { branches: number; from: number; reach: (t: number) => number; lean: [number, number]; bend: number };
  /** Leaf cards at each level of detail, and their size (m). */
  cards: number[];
  cardSize: number[];
  /** The bark's colour over the shared grey picture (linear). */
  bark: [number, number, number];
};

const TEREBINTH: Species = {
  name: "terebinth",
  trunk: 1.9,
  trunkRadius: 0.44,
  limbs: [5, 6],
  spread: [0.35, 1.05],
  lengths: [1.9, 2.6, 1.8, 1.15],
  forks: [2, 3],
  cards: [1100, 420, 120],
  cardSize: [1.3, 1.95, 3.3],
  bark: [1, 1, 1],
};

function grow(sp: Species, seed: number) {
  const rnd = random(seed);
  const out: Branch[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  const branch = (start: V, dir: V, length: number, r0: number, depth: number) => {
    const steps = depth === 0 ? 4 : 4;
    const points = [start.clone()];
    const radii = [depth === 0 ? r0 * 1.35 : r0];
    const d = dir.clone();
    const p = start.clone();
    const r1 = r0 * (depth === 0 ? 0.8 : 0.62);
    for (let i = 1; i <= steps; i++) {
      // A wandering line: a little bend each step, limbs curving up at their
      // ends and twigs drooping a little under their leaves.
      d.x += (rnd() - 0.5) * 0.35;
      d.z += (rnd() - 0.5) * 0.35;
      d.y += depth === 1 ? 0.08 : depth >= 3 ? -0.05 : 0.02;
      d.normalize();
      p.addScaledVector(d, length / steps);
      points.push(p.clone());
      radii.push(r0 + (r1 - r0) * (i / steps));
    }
    out.push({ points, radii, depth });
    if (depth >= sp.lengths.length - 1) return;
    const n = depth === 0 ? sp.limbs[0] + Math.floor(rnd() * (sp.limbs[1] - sp.limbs[0] + 1)) : sp.forks[0] + Math.floor(rnd() * (sp.forks[1] - sp.forks[0] + 1));
    // Pipe model: the children's sections add up to the parent's.
    const rc = r1 / Math.sqrt(n) * 1.05;
    const turn0 = rnd() * Math.PI * 2;
    for (let k = 0; k < n; k++) {
      let cd: V;
      if (depth === 0) {
        // Limbs fanned all round, leaning out wide: the broad dome.
        const az = turn0 + (k / n) * Math.PI * 2 + (rnd() - 0.5) * 0.6;
        // One nearly upright, the next wide: a closed dome, not a ring of separate puffs.
        const wide = k % 2 ? 0.75 + 0.25 * rnd() : rnd() * 0.45;
        const lean = sp.spread[0] + wide * (sp.spread[1] - sp.spread[0]);
        cd = new THREE.Vector3(Math.sin(lean) * Math.cos(az), Math.cos(lean), Math.sin(lean) * Math.sin(az));
      } else {
        // Forks off the parent's line, turned round it.
        const side = new THREE.Vector3().crossVectors(d, up);
        if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
        side.normalize();
        const a = 0.45 + rnd() * 0.4;
        const az = turn0 + (k / n) * Math.PI * 2;
        const across = side.clone().applyAxisAngle(d, az);
        cd = d.clone().multiplyScalar(Math.cos(a)).addScaledVector(across, Math.sin(a));
        // Out more than up, so the crown spreads.
        cd.y *= 0.8;
        cd.normalize();
      }
      // Forks start a little before the parent's end, so the joint is hidden.
      const from = points[steps].clone().lerp(points[steps - 1], depth === 0 ? 0.05 : 0.15 * rnd());
      branch(from, cd, sp.lengths[depth + 1] * (0.8 + rnd() * 0.4), rc, depth + 1);
    }
  };
  branch(new THREE.Vector3(0, 0, 0), new THREE.Vector3((rnd() - 0.5) * 0.25, 1, (rnd() - 0.5) * 0.25).normalize(), sp.trunk * (0.9 + rnd() * 0.25), sp.trunkRadius, 0);
  return out;
}

// --- The meshes ----------------------------------------------------------------

/** Every branch as a tapered tube with bark texture coordinates in metres (1 m round, 2 m along a tile). */
function barkGeometry(branches: Branch[], level: number, crownTop: number, tint: [number, number, number]) {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  // Lighter levels: fewer sides, and no twigs (hidden in the leaves anyway).
  const maxDepth = [3, 2, 1][level];
  const t = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  for (const br of branches) {
    if (br.depth > maxDepth) continue;
    const sides = br.depth >= 3 ? 3 : br.depth === 2 ? [5, 4, 4][level] : [7, 5, 4][level];
    const base = pos.length / 3;
    let along = 0;
    const n = br.points.length;
    for (let i = 0; i < n; i++) {
      const p = br.points[i];
      t.subVectors(br.points[Math.min(n - 1, i + 1)], br.points[Math.max(0, i - 1)]).normalize();
      a.set(0, 1, 0).cross(t);
      if (a.lengthSq() < 1e-4) a.set(1, 0, 0);
      a.normalize();
      b.crossVectors(t, a);
      if (i > 0) along += br.points[i].distanceTo(br.points[i - 1]);
      const r = br.radii[i];
      // Shaded inside the crown, the trunk's foot in the dark of the ground.
      const shade = br.depth === 0 ? 0.6 + 0.4 * Math.min(1, p.y / 1.2) : 0.62 + 0.38 * Math.min(1, p.y / crownTop);
      for (let s = 0; s <= sides; s++) {
        const ang = (s / sides) * Math.PI * 2;
        const nx = a.x * Math.cos(ang) + b.x * Math.sin(ang);
        const ny = a.y * Math.cos(ang) + b.y * Math.sin(ang);
        const nz = a.z * Math.cos(ang) + b.z * Math.sin(ang);
        pos.push(p.x + nx * r, p.y + ny * r, p.z + nz * r);
        nor.push(nx, ny, nz);
        uv.push((s / sides) * Math.max(1, Math.round(2 * Math.PI * r)), along / 2);
        col.push(shade * tint[0], shade * tint[1], shade * tint[2]);
      }
    }
    for (let i = 0; i < n - 1; i++)
      for (let s = 0; s < sides; s++) {
        const o = base + i * (sides + 1) + s;
        const o2 = o + sides + 1;
        idx.push(o, o2, o + 1, o + 1, o2, o2 + 1);
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  // Unindexed, as the other models made in code: webgpu/models.ts counts a level's triangles by its corners.
  return g.toNonIndexed();
}

/**
 * The crown: leaf cards gathered round the branch ends, facing mostly out
 * of the crown, lit by the crown's own rounded normal and darker toward its
 * heart and underside.
 */
function leafGeometry(sp: Species, branches: Branch[], level: number, seed: number) {
  const rnd = random(seed * 31 + 7);
  // Where leaves grow: along the outer branches, most at their ends.
  const anchors: V[] = [];
  for (const br of branches)
    if (br.depth >= 2) for (let i = 1; i < br.points.length; i++) if (br.depth === 3 || i >= 2) anchors.push(br.points[i]);
  const box = new THREE.Box3().setFromPoints(anchors);
  const centre = box.getCenter(new THREE.Vector3());
  // The crown's middle sits a little low: the dome is flatter below.
  centre.y -= (box.max.y - box.min.y) * 0.1;
  const half = box.getSize(new THREE.Vector3()).multiplyScalar(0.5).addScalar(0.6);
  const count = sp.cards[level];
  const size = sp.cardSize[level];
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const out = new THREE.Vector3();
  const face = new THREE.Vector3();
  const u = new THREE.Vector3();
  const v = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let k = 0; k < count; k++) {
    const at = anchors[Math.floor(rnd() * anchors.length)];
    // Round the anchor, pushed outward a little (leaves gather at the surface).
    c.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(size * 0.9).add(at);
    out.subVectors(c, centre).divide(half);
    const depth = Math.min(1.2, out.length());
    out.normalize();
    c.addScaledVector(out, size * 0.25);
    // The crown's normal at this card (the ellipsoid's), tipped toward the sky.
    const n = new THREE.Vector3(out.x / half.x, out.y / half.y, out.z / half.z).normalize().lerp(new THREE.Vector3(0, 1, 0), 0.2).normalize();
    // The card faces out of the crown, give or take.
    face.copy(out).add(new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(1.6)).normalize();
    u.set(0, 1, 0).cross(face);
    if (u.lengthSq() < 1e-4) u.set(1, 0, 0);
    u.normalize();
    v.crossVectors(face, u);
    // Turned round its own face, so the sprays don't all point one way.
    const spin = rnd() * Math.PI * 2;
    const uu = u.clone().multiplyScalar(Math.cos(spin)).addScaledVector(v, Math.sin(spin)).multiplyScalar(size / 2);
    const vv = v.clone().multiplyScalar(Math.cos(spin)).addScaledVector(u, -Math.sin(spin)).multiplyScalar(size / 2);
    // Darker in the heart of the crown and below (its own shade).
    const below = 0.5 + 0.5 * Math.max(-1, Math.min(1, out.y * 1.4));
    const occ = (0.42 + 0.58 * Math.min(1, Math.max(0, (depth - 0.35) / 0.65))) * (0.72 + 0.28 * below);
    // The leaves of a branch's end make a clump, light on top and dark below
    // where it shades itself; a card at its side falls between.
    const clump = 0.78 + 0.34 * Math.max(-1, Math.min(1, (c.y - at.y) / (size * 0.5)));
    // One tree's leaves not all one green, nor one brightness.
    const hue = 0.92 + rnd() * 0.16;
    const tone = clump * (0.84 + rnd() * 0.32);
    const r = occ * tone * hue;
    const g = occ * tone * (0.96 + rnd() * 0.08);
    const bl = occ * tone * hue * 0.95;
    const corners = [
      [-1, -1, 0, 0],
      [1, -1, 1, 0],
      [1, 1, 1, 1],
      [-1, 1, 0, 1],
    ];
    // The crown's normal leaned to the side of the card that is seen. With the
    // crown's alone, a card on the far side of a clump showed a face whose
    // normal points away from the eye, and there every surface mirrors the
    // sky: those clumps were grey and flat (seen 2026-12-22). It also lights
    // each card a little differently, so the crown reads as leaves.
    const quad = (order: number[], side: number) => {
      const m = n.clone().addScaledVector(face, side * 1.1).normalize();
      for (const q of order) {
        const [cu, cv, tu, tv] = corners[q];
        pos.push(c.x + uu.x * cu + vv.x * cv, c.y + uu.y * cu + vv.y * cv, c.z + uu.z * cu + vv.z * cv);
        nor.push(m.x, m.y, m.z);
        uv.push(tu, tv);
        col.push(r, g, bl);
      }
    };
    // Both sides, each wound to face its way.
    quad([0, 1, 2, 0, 2, 3], 1);
    quad([0, 2, 1, 0, 3, 2], -1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** Variants of a species: their skeletons (the same for every level) and size. */
const grown = new Map<string, { branches: Branch[]; meters: [number, number, number] }>();
function skeleton(sp: Species, seed: number) {
  const key = `${sp.name}|${seed}`;
  let s = grown.get(key);
  if (!s) {
    const branches = grow(sp, seed);
    const box = new THREE.Box3();
    for (const b of branches) for (const p of b.points) box.expandByPoint(p);
    // The leaves reach past the branch ends by about a card.
    box.expandByScalar(sp.cardSize[0] * 0.9);
    const size = box.getSize(new THREE.Vector3());
    s = { branches, meters: [Math.max(size.x, size.z), box.max.y, Math.max(size.x, size.z)] };
    grown.set(key, s);
  }
  return s;
}

// Seeds chosen by eye among a few, a species' variants 977 apart.
const TREES: Record<string, { species: Species; seed: number; variants: number }> = {
  terebinth: { species: TEREBINTH, seed: 5101, variants: 3 },
};

/**
 * Every tree made here, for buildings.ts: id (`<species>-<n>`), size and
 * parts at a level. A species' variants share one height: the wind's shader
 * is made per height (webgpu/sway.ts), so three heights were three shaders.
 */
export function grownTrees(): { id: string; meters: [number, number, number]; build: (level: number) => Part[] }[] {
  return Object.entries(TREES).flatMap(([name, { species, seed, variants }]) => {
    const seeds = Array.from({ length: variants }, (_, v) => seed + v * 977);
    const top = Math.max(...seeds.map((n) => skeleton(species, n).meters[1]));
    return seeds.map((n, v) => {
      const { branches, meters } = skeleton(species, n);
      return {
        id: `${name}-${v}`,
        meters: [meters[0], top, meters[2]] as [number, number, number],
        build: (level: number): Part[] => {
          const local = new THREE.Matrix4();
          return [
            { geometry: barkGeometry(branches, level, meters[1] * 0.6, species.bark), material: barkMaterial(), local },
            { geometry: leafGeometry(species, branches, level, n), material: leafMaterial(name), local },
          ];
        },
      };
    });
  });
}
