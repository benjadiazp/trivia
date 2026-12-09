// The surface of everything built in code (houses of every land, the great
// buildings, ruins, wells, folds), so it matches the textured models beside
// it: fieldstone laid in mortar, lime plaster with its stains and cracks,
// courses of mud brick, packed earth on the roofs. The pictures are drawn
// here in code and laid on each face from its own position (no UVs needed),
// a metre of wall always the same size; the colour each piece was built
// with still decides its tone, and also which material it is:
//
// - nearly black: a door or a window, left as it is;
// - dark and warm: wood, with a faint grain;
// - light: plaster;
// - grey or grey-brown: stone;
// - warm and saturated: mud brick;
// - tops of things: packed earth (or the plaster or stone they are made of).
//
// Walls darken toward the ground (dust and rain splash) and vary over the
// whole building, so no two look freshly painted.
import * as THREE from "three";

const SIZE = 512;

/** A tileable picture drawn in a 2D canvas: a value around 0.5 is "no change". */
function draw(paint: (g: CanvasRenderingContext2D, rnd: () => number) => void, seed: number) {
  const c = document.createElement("canvas");
  c.width = c.height = SIZE;
  const g = c.getContext("2d")!;
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  paint(g, rnd);
  return c;
}

/** Fine grain over a whole tile, so close up nothing is flat. */
function grain(g: CanvasRenderingContext2D, rnd: () => number, amount: number) {
  const img = g.getImageData(0, 0, SIZE, SIZE);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rnd() - 0.5) * amount;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
}

/** Soft blotches (stains, damp, sun-bleaching), wrapped so the tile repeats. */
function blotches(g: CanvasRenderingContext2D, rnd: () => number, count: number, dark: number, light: number) {
  for (let i = 0; i < count; i++) {
    const x = rnd() * SIZE;
    const y = rnd() * SIZE;
    const r = 20 + rnd() * 90;
    const v = rnd() < 0.5 ? -dark : light;
    for (const ox of [-SIZE, 0, SIZE])
      for (const oy of [-SIZE, 0, SIZE]) {
        const grad = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        const c = v < 0 ? "0,0,0" : "255,255,255";
        grad.addColorStop(0, `rgba(${c},${Math.abs(v)})`);
        grad.addColorStop(1, `rgba(${c},0)`);
        g.fillStyle = grad;
        g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      }
  }
}

// One tile is 2 m of wall. Fieldstone: rough stones in uneven courses, mortar between.
const stone = () =>
  draw((g, rnd) => {
    g.fillStyle = "rgb(150,150,150)"; // mortar, a little lighter than the stones' mean
    g.fillRect(0, 0, SIZE, SIZE);
    let y = 0;
    while (y < SIZE) {
      const h = 34 + rnd() * 40;
      let x = -rnd() * 60;
      while (x < SIZE) {
        const w = h * (1 + rnd() * 1.4);
        const v = 95 + rnd() * 55;
        g.fillStyle = `rgb(${v},${v},${v})`;
        for (const ox of [0, SIZE, -SIZE])
          for (const oy of [0, SIZE, -SIZE]) {
            g.beginPath();
            g.ellipse(x + w / 2 + ox, y + h / 2 + oy, w / 2 - 3, h / 2 - 3, (rnd() - 0.5) * 0.2, 0, Math.PI * 2);
            g.fill();
          }
        // A lit top edge and a shadowed bottom edge give the stones relief.
        g.strokeStyle = "rgba(255,255,255,0.12)";
        g.beginPath();
        g.ellipse(x + w / 2, y + h / 2 - 2, w / 2 - 5, h / 2 - 5, 0, Math.PI * 1.1, Math.PI * 1.9);
        g.stroke();
        g.strokeStyle = "rgba(0,0,0,0.22)";
        g.beginPath();
        g.ellipse(x + w / 2, y + h / 2 + 2, w / 2 - 4, h / 2 - 4, 0, Math.PI * 0.1, Math.PI * 0.9);
        g.stroke();
        x += w;
      }
      y += h;
    }
    blotches(g, rnd, 20, 0.12, 0.08);
    grain(g, rnd, 26);
  }, 101);

// Lime plaster: smooth but never even, stains, a few hairline cracks.
const plaster = () =>
  draw((g, rnd) => {
    g.fillStyle = "rgb(128,128,128)";
    g.fillRect(0, 0, SIZE, SIZE);
    blotches(g, rnd, 50, 0.1, 0.1);
    // Streaks where rain ran down.
    for (let i = 0; i < 14; i++) {
      const x = rnd() * SIZE;
      const grad = g.createLinearGradient(0, 0, 0, SIZE);
      grad.addColorStop(0, "rgba(0,0,0,0)");
      grad.addColorStop(1, "rgba(0,0,0,0.12)");
      g.fillStyle = grad;
      g.fillRect(x, 0, 3 + rnd() * 8, SIZE);
    }
    g.strokeStyle = "rgba(0,0,0,0.3)";
    g.lineWidth = 1;
    for (let i = 0; i < 6; i++) {
      let x = rnd() * SIZE;
      let y = rnd() * SIZE;
      g.beginPath();
      g.moveTo(x, y);
      for (let k = 0; k < 8; k++) {
        x += (rnd() - 0.5) * 30;
        y += rnd() * 22;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    grain(g, rnd, 14);
  }, 202);

// Mud brick: courses of sun-dried bricks, thick mud mortar, patches of plaster left.
const brick = () =>
  draw((g, rnd) => {
    g.fillStyle = "rgb(112,112,112)";
    g.fillRect(0, 0, SIZE, SIZE);
    const bh = SIZE / 16;
    const bw = SIZE / 5;
    for (let r = 0; r < 16; r++) {
      const off = r % 2 ? bw / 2 : 0;
      for (let k = -1; k < 6; k++) {
        const v = 118 + rnd() * 40;
        g.fillStyle = `rgb(${v},${v},${v})`;
        g.fillRect(off + k * bw + 3, r * bh + 3, bw - 6, bh - 5);
      }
    }
    blotches(g, rnd, 18, 0.12, 0.16);
    grain(g, rnd, 22);
  }, 303);

// Packed earth with straw, for roofs and courtyards.
const earth = () =>
  draw((g, rnd) => {
    g.fillStyle = "rgb(128,128,128)";
    g.fillRect(0, 0, SIZE, SIZE);
    blotches(g, rnd, 60, 0.12, 0.1);
    g.strokeStyle = "rgba(255,240,200,0.25)";
    for (let i = 0; i < 400; i++) {
      const x = rnd() * SIZE;
      const y = rnd() * SIZE;
      const a = rnd() * Math.PI;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * 8, y + Math.sin(a) * 8);
      g.stroke();
    }
    grain(g, rnd, 30);
  }, 404);

let atlas: THREE.Texture | null = null;
/** The four pictures in one texture, two by two. */
export function atlasTexture() {
  if (atlas) return atlas;
  const c = document.createElement("canvas");
  c.width = c.height = SIZE * 2;
  const g = c.getContext("2d")!;
  g.drawImage(stone(), 0, 0);
  g.drawImage(plaster(), SIZE, 0);
  g.drawImage(brick(), 0, SIZE);
  g.drawImage(earth(), SIZE, SIZE);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 8;
  return (atlas = t);
}

/**
 * A change to where a masonry material's vertices go (cityWalls.ts: walls
 * brought down to a stub): GLSL declarations, code run after
 * `begin_vertex` on `transformed`, its uniforms, and a key that names it
 * (it gets a shader program of its own).
 */
export type MasonryVertexHook = { key: string; head: string; body: string; uniforms: Record<string, THREE.IUniform> };

/**
 * A material for code-built things with vertex colours. `unitsPerMeter`:
 * how many of the geometry's own units make a metre (1 for models built in
 * metres, 1/METER for geometry already placed in the world).
 */
export function createMasonryMaterial(unitsPerMeter = 1, options: THREE.MeshStandardMaterialParameters = {}, hook?: MasonryVertexHook) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, flatShading: true, envMapIntensity: 0.45, ...options });
  const perMeter = { value: unitsPerMeter };
  // The WebGPU path (webgpu/materials.ts) draws it with its own node material.
  material.userData.masonry = unitsPerMeter;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.masonryMap = { value: atlasTexture() };
    shader.uniforms.masonryPerMeter = perMeter;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float masonryPerMeter;\nvarying vec3 vMasonryP;\nvarying vec3 vMasonryN;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvMasonryP = position / masonryPerMeter;\nvMasonryN = normal;");
    if (hook) {
      Object.assign(shader.uniforms, hook.uniforms);
      shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>\n${hook.head}`).replace("vMasonryN = normal;", `vMasonryN = normal;\n${hook.body}`);
    }
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D masonryMap;\nvarying vec3 vMasonryP;\nvarying vec3 vMasonryN;")
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
        {
          vec3 base = vColor.rgb;
          float lum = dot(base, vec3(0.299, 0.587, 0.114));
          float sat = (max(base.r, max(base.g, base.b)) - min(base.r, min(base.g, base.b))) / max(1e-3, max(base.r, max(base.g, base.b)));
          // Doors and windows (nearly black) keep their colour.
          float opening = 1.0 - smoothstep(0.035, 0.05, lum);
          vec3 n = normalize(vMasonryN);
          float top = smoothstep(0.6, 0.9, n.y);
          // Which material, from the colour it was built with.
          // Dark and warm is wood (beams, doors, posts): the plaster's faint
          // grain suits it better than courses of brick.
          float wood = smoothstep(0.3, 0.4, sat) * (1.0 - smoothstep(0.1, 0.14, lum));
          float wPlaster = max(smoothstep(0.62, 0.72, lum), wood);
          float wBrick = (1.0 - wPlaster) * smoothstep(0.28, 0.4, sat);
          float wStone = (1.0 - wPlaster) * (1.0 - wBrick);
          float wEarth = top * (1.0 - wPlaster * 0.6);
          wPlaster *= 1.0 - wEarth; wBrick *= 1.0 - wEarth; wStone *= 1.0 - wEarth;
          // Laid on each face from its own position: 2 m of wall per tile.
          vec3 p = vMasonryP * 0.5;
          vec3 an = abs(n);
          vec2 uv = an.x > an.z ? (an.y > an.x ? p.xz : p.zy) : (an.y > an.z ? p.xz : p.xy);
          vec2 f = fract(uv) * 0.49 + 0.005;
          vec2 gx = dFdx(uv) * 0.49;
          vec2 gy = dFdy(uv) * 0.49;
          float s = textureGrad(masonryMap, f, gx, gy).r;
          float pl = textureGrad(masonryMap, f + vec2(0.5, 0.0), gx, gy).r;
          float br = textureGrad(masonryMap, f + vec2(0.0, 0.5), gx, gy).r;
          float ea = textureGrad(masonryMap, f + vec2(0.5, 0.5), gx, gy).r;
          float detail = (s * wStone + pl * wPlaster + br * wBrick + ea * wEarth) * 2.0;
          // Large-scale variation over the building, and grime near the ground.
          float wide = textureGrad(masonryMap, fract(vMasonryP.xz * 0.037) * 0.49 + 0.505, dFdx(vMasonryP.xz) * 0.018, dFdy(vMasonryP.xz) * 0.018).r * 2.0;
          float grime = mix(0.72, 1.0, smoothstep(0.0, 1.4, vMasonryP.y)) ;
          float k = mix(detail * mix(1.0, wide, 0.35) * mix(grime, 1.0, top), 1.0, opening);
          diffuseColor.rgb *= k;
        }`
      );
  };
  material.customProgramCacheKey = () => `masonry-${unitsPerMeter === 1 ? "m" : "w"}${hook ? `-${hook.key}` : ""}`;
  return material;
}
