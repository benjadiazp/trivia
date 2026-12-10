// What lies and grows on the bare land around the camera, placed by the
// GPU like the grass (grass.ts): stones everywhere there is land, more on
// the rocky and dry ground, and low thorny shrubs (the burnet and
// broom of the hills, the "thorns" of the Bible's fields) where it isn't
// sand or water. Each is one instanced mesh over a square patch that wraps
// around the camera's target; a small map of the ground's height and of
// what the land is tells the GPU where each one stands, how big, or that
// it isn't there at all. The CPU only refills those maps when the camera
// has moved a fair way.
import * as THREE from "three";
import { METER } from "./units";
import { lifeTime } from "./life";

export type GroundCoverContext = {
  groundAt: (x: number, z: number) => number;
  /** What the land is at a world point: green (0-1, moist scrubland), sand (0-1), water, and open (0-1: not a tilled field). */
  landAt: (x: number, z: number) => { green: number; sand: number; water: boolean; open: number };
  /** Inside a town's buildings and streets: nothing grows there. */
  inTown: (x: number, z: number) => boolean;
  /** On the WebGPU path: the stones' and shrubs' node material (webgpu/cover.ts). */
  gpu?: typeof import("./webgpu/cover").coverNodeMaterial;
};

const TEX = 96;
const PATCH = 140 * METER;
const SPAN = PATCH * 1.4;

/** A rough stone: a low icosahedron pushed about, flatter than tall. */
function stoneGeometry() {
  const g = new THREE.IcosahedronGeometry(0.5, 0);
  const p = g.attributes.position;
  let s = 3;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  // Same corner, same push (the icosahedron repeats its corners per face).
  const moved = new Map<string, [number, number, number]>();
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    let m = moved.get(key);
    if (!m) moved.set(key, (m = [0.75 + rnd() * 0.5, 0.45 + rnd() * 0.3, 0.75 + rnd() * 0.5]));
    p.setXYZ(i, p.getX(i) * m[0], p.getY(i) * m[1] + 0.12, p.getZ(i) * m[2]);
  }
  g.computeVertexNormals();
  return g;
}

/** A shrub: three crossed cards with a painted thorny bush. */
function shrubGeometry() {
  const parts: number[] = [];
  const uvs: number[] = [];
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI;
    const c = Math.cos(a) * 0.5;
    const s = Math.sin(a) * 0.5;
    parts.push(-c, 0, -s, c, 0, s, c, 1, s, -c, 0, -s, c, 1, s, -c, 1, -s);
    uvs.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(parts, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  // Lit from above, like a soft round bush.
  g.setAttribute("normal", new THREE.Float32BufferAttribute(parts.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}

/** The shrub pictures: two kinds side by side, dark olive and grey-green. */
function shrubTexture() {
  const W = 256;
  const c = document.createElement("canvas");
  c.width = W * 2;
  c.height = W;
  const g = c.getContext("2d")!;
  let s = 9;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 2; k++) {
    const ox = k * W;
    const tones = k === 0 ? ["#4a5326", "#5f6a2e", "#3a4220", "#727a3a"] : ["#6f7a5a", "#86907060", "#5b6449", "#9aa182"];
    // A dome of twiggy tufts, densest low and in the middle.
    for (let i = 0; i < 900; i++) {
      const a = rnd() * Math.PI;
      const r = Math.sqrt(rnd());
      const x = ox + W / 2 + Math.cos(a) * r * W * 0.46 * (rnd() < 0.5 ? -1 : 1);
      const y = W - Math.sin(a) * r * W * 0.8 - 4;
      g.fillStyle = tones[Math.floor(rnd() * tones.length)];
      g.beginPath();
      g.arc(x, y, 2 + rnd() * 5, 0, Math.PI * 2);
      g.fill();
    }
    // Twigs and thorns poking out.
    g.strokeStyle = "#4a3b28";
    for (let i = 0; i < 60; i++) {
      const x = ox + W / 2 + (rnd() - 0.5) * W * 0.8;
      const y = W - rnd() * W * 0.75;
      g.lineWidth = 1 + rnd();
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (rnd() - 0.5) * 20, y - rnd() * 16);
      g.stroke();
    }
    // Yellow flowers on the broom in spring, a few.
    if (k === 0)
      for (let i = 0; i < 70; i++) {
        g.fillStyle = "#d9b52c";
        g.beginPath();
        g.arc(ox + W / 2 + (rnd() - 0.5) * W * 0.7, W - rnd() * W * 0.7, 2, 0, Math.PI * 2);
        g.fill();
      }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** One layer: `side`² copies over the patch, with random values per copy. */
function layer(geometry: THREE.BufferGeometry, side: number) {
  const g = new THREE.InstancedBufferGeometry().copy(geometry as unknown as THREE.InstancedBufferGeometry);
  g.instanceCount = side * side;
  const offsets = new Float32Array(side * side * 2);
  const rands = new Float32Array(side * side * 4);
  let seed = 4242 + side;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < side; i++)
    for (let j = 0; j < side; j++) {
      const n = i * side + j;
      offsets[n * 2] = ((i + rnd()) / side - 0.5) * PATCH;
      offsets[n * 2 + 1] = ((j + rnd()) / side - 0.5) * PATCH;
      for (let k = 0; k < 4; k++) rands[n * 4 + k] = rnd();
    }
  g.setAttribute("aOffset", new THREE.InstancedBufferAttribute(offsets, 2));
  g.setAttribute("aRand", new THREE.InstancedBufferAttribute(rands, 4));
  return g;
}

export function createGroundCover(ctx: GroundCoverContext) {
  const heights = new Float32Array(TEX * TEX);
  // r: green, g: sand, b: land (0 water or town), a: open (0 in a field).
  const land = new Uint8Array(TEX * TEX * 4);
  const heightTex = new THREE.DataTexture(heights, TEX, TEX, THREE.RedFormat, THREE.FloatType);
  const landTex = new THREE.DataTexture(land, TEX, TEX, THREE.RGBAFormat);
  for (const t of [heightTex, landTex]) {
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearFilter;
  }
  const uniforms = {
    coverCenter: { value: new THREE.Vector2() },
    coverTexCenter: { value: new THREE.Vector2() },
    coverPatch: { value: PATCH },
    coverSpan: { value: SPAN },
    coverHeight: { value: heightTex },
    coverLand: { value: landTex },
    coverFade: { value: 1 },
    lifeTime,
  };
  const HEAD = `
attribute vec2 aOffset;
attribute vec4 aRand;
uniform vec2 coverCenter;
uniform vec2 coverTexCenter;
uniform float coverPatch;
uniform float coverSpan;
uniform sampler2D coverHeight;
uniform sampler2D coverLand;
uniform float coverFade;
uniform float lifeTime;
varying vec3 vCoverTint;`;
  // Where a copy stands, and whether (and how big) it is there.
  const PLACE = `
    vec2 world = aOffset + coverPatch * floor((coverCenter - aOffset) / coverPatch + 0.5);
    vec2 rel = (world - coverCenter) / coverPatch;
    vec2 uvC = (world - coverTexCenter) / coverSpan + 0.5;
    vec4 landHere = texture2D(coverLand, uvC);
    float ground = texture2D(coverHeight, uvC).r;
    float edge = 1.0 - smoothstep(0.08, 0.5, length(rel) + (aRand.y - 0.5) * 0.25);
    // The slope, from the height map around: rocky slopes have more stones.
    vec2 texel = vec2(1.0 / ${TEX}.0);
    float slope = length(vec2(texture2D(coverHeight, uvC + vec2(texel.x, 0.0)).r - texture2D(coverHeight, uvC - vec2(texel.x, 0.0)).r,
                              texture2D(coverHeight, uvC + vec2(0.0, texel.y)).r - texture2D(coverHeight, uvC - vec2(0.0, texel.y)).r)) / (2.0 * coverSpan / ${TEX}.0);
    float c = cos(aRand.z * 6.2832), s = sin(aRand.z * 6.2832);`;
  const makeMaterial = (kind: "stone" | "shrub", map?: THREE.Texture): THREE.Material => {
    if (ctx.gpu) return ctx.gpu(uniforms, kind, map ?? null, TEX) as unknown as THREE.Material;
    const material = new THREE.MeshLambertMaterial({ map: map ?? null, alphaTest: map ? 0.5 : 0, side: map ? THREE.DoubleSide : THREE.FrontSide });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      const body =
        kind === "stone"
          ? `
    // Stones everywhere on land, more on the bare and steep ground.
    float want = landHere.b * (0.12 + 0.25 * (1.0 - landHere.r) + 0.9 * smoothstep(0.08, 0.35, slope)) * (1.0 - landHere.g * 0.7) * (0.35 + 0.65 * landHere.a);
    float grow = step(aRand.x, want) * edge * coverFade;
    float size = (0.08 + 0.5 * pow(aRand.w, 4.0)) * ${METER.toFixed(6)} * grow;
    vec3 p = position * size;
    vec3 transformed = vec3(p.x * c - p.z * s, p.y - size * 0.08, p.x * s + p.z * c) + vec3(world.x, ground, world.y);
    // Limestone, flint and the odd dark basalt.
    vCoverTint = aRand.y < 0.15 ? vec3(0.22, 0.21, 0.2) : mix(vec3(0.42, 0.38, 0.32), vec3(0.56, 0.52, 0.45), aRand.y);`
          : `
    // Shrubs where the land isn't sand, thickest on the scrubby hills.
    float want = landHere.b * landHere.a * (1.0 - landHere.g) * (0.12 + 0.35 * (1.0 - abs(landHere.r - 0.45) * 2.0)) * (1.0 - smoothstep(0.3, 0.6, slope));
    float grow = step(aRand.x, want) * edge * coverFade;
    float size = (0.35 + 0.8 * aRand.w * aRand.w) * ${METER.toFixed(6)} * grow;
    vec3 p = position * vec3(size * (1.1 + aRand.y * 0.6), size, size * (1.1 + aRand.y * 0.6));
    // A breath of wind in the tops.
    p.x += sin(lifeTime * 1.3 + world.x * 3000.0) * position.y * size * 0.05;
    vec3 transformed = vec3(p.x * c - p.z * s, p.y - size * 0.05, p.x * s + p.z * c) + vec3(world.x, ground, world.y);
    vCoverTint = vec3(0.85 + 0.3 * aRand.y);
    vUvKind = aRand.y < 0.5 ? 0.0 : 0.5;`;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\n" + HEAD + (kind === "shrub" ? "\nvarying float vUvKind;" : ""))
        .replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\n{ float cn = cos(aRand.z * 6.2832), sn = sin(aRand.z * 6.2832); objectNormal = vec3(objectNormal.x * cn - objectNormal.z * sn, objectNormal.y, objectNormal.x * sn + objectNormal.z * cn); }")
        .replace("#include <begin_vertex>", PLACE + body);
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vCoverTint;" + (kind === "shrub" ? "\nvarying float vUvKind;" : ""));
      if (kind === "shrub")
        shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", "vec4 sampledDiffuseColor = texture2D(map, vec2(vMapUv.x * 0.5 + vUvKind, vMapUv.y));\ndiffuseColor *= sampledDiffuseColor;");
      shader.fragmentShader = shader.fragmentShader.replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= vCoverTint;");
    };
    material.customProgramCacheKey = () => `cover-${kind}`;
    return material;
  };
  const stoneGeo = stoneGeometry();
  const shrubGeo = shrubGeometry();
  const shrubMap = shrubTexture();
  const stones = new THREE.Mesh(layer(stoneGeo, 190), makeMaterial("stone"));
  const shrubs = new THREE.Mesh(layer(shrubGeo, 130), makeMaterial("shrub", shrubMap));
  const group = new THREE.Group();
  for (const m of [stones, shrubs]) {
    m.frustumCulled = false;
    group.add(m);
  }
  group.visible = false;

  let filled: { x: number; z: number } | null = null;
  const fill = (cx: number, cz: number) => {
    for (let j = 0; j < TEX; j++)
      for (let i = 0; i < TEX; i++) {
        const x = cx + (i / (TEX - 1) - 0.5) * SPAN;
        const z = cz + (j / (TEX - 1) - 0.5) * SPAN;
        const n = j * TEX + i;
        heights[n] = ctx.groundAt(x, z);
        const l = ctx.landAt(x, z);
        land[n * 4] = Math.round(l.green * 255);
        land[n * 4 + 1] = Math.round(l.sand * 255);
        land[n * 4 + 2] = l.water || ctx.inTown(x, z) ? 0 : 255;
        land[n * 4 + 3] = Math.round(l.open * 255);
      }
    heightTex.needsUpdate = true;
    landTex.needsUpdate = true;
    uniforms.coverTexCenter.value.set(cx, cz);
    filled = { x: cx, z: cz };
  };

  return {
    group,
    /** Each frame: the camera's target and distance. True when it changed. */
    update(target: THREE.Vector3, distance: number) {
      // From some 300 m down, fully from 150 m.
      const fade = 1 - THREE.MathUtils.smoothstep(distance, 0.015, 0.03);
      group.visible = fade > 0.01;
      uniforms.coverFade.value = fade;
      if (!group.visible) return false;
      uniforms.coverCenter.value.set(target.x, target.z);
      if (filled && Math.hypot(target.x - filled.x, target.z - filled.z) < PATCH * 0.15) return false;
      fill(target.x, target.z);
      return true;
    },
    /** The ground changed (finer tiles, relief): stand everything on it again. */
    reground() {
      if (filled) fill(filled.x, filled.z);
    },
    dispose() {
      for (const m of [stones, shrubs]) {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
      stoneGeo.dispose();
      shrubGeo.dispose();
      shrubMap.dispose();
      heightTex.dispose();
      landTex.dispose();
    },
  };
}
