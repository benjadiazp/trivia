// What the ground looks like close up, drawn in code: four tileable
// pictures (pebbly terra rossa soil, cracked limestone, wind-rippled sand,
// dry grass and litter) in one texture. The ground's shader (life.ts) lays
// them on the land near the camera at two sizes, turned against each other
// so they never visibly repeat, under the colours it already paints: the
// colour says what the ground is, these say what it is made of.
//
// Each picture is grey around 0.5 ("no change") in its red channel, with a
// height in green (stones stand up) the shader uses to shade them.
import * as THREE from "three";
import { METER } from "./units";
import { BUDGET } from "./memory";

/** One detail picture covers this much ground (world units): 3 m. */
export const GROUND_TILE = 3 * METER;

const S = BUDGET.groundDetail;

function tile(paint: (g: CanvasRenderingContext2D, rnd: () => number) => void, seed: number) {
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d")!;
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  g.fillStyle = "rgb(128,128,128)";
  g.fillRect(0, 0, S, S);
  paint(g, rnd);
  return c;
}

/** Draws at x, y and again across each edge, so the tile wraps. */
function wrapped(x: number, y: number, r: number, draw: (x: number, y: number) => void) {
  for (const ox of [0, -S, S])
    for (const oy of [0, -S, S]) {
      const px = x + ox;
      const py = y + oy;
      if (px + r < 0 || px - r > S || py + r < 0 || py - r > S) continue;
      draw(px, py);
    }
}

function grain(g: CanvasRenderingContext2D, rnd: () => number, amount: number) {
  const img = g.getImageData(0, 0, S, S);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rnd() - 0.5) * amount;
    img.data[i] += n;
  }
  g.putImageData(img, 0, 0);
}

function blotches(g: CanvasRenderingContext2D, rnd: () => number, count: number, strength: number) {
  for (let i = 0; i < count; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const r = 15 + rnd() * 70;
    const v = rnd() < 0.5 ? "0,0,0" : "255,255,255";
    wrapped(x, y, r, (px, py) => {
      const grad = g.createRadialGradient(px, py, 0, px, py, r);
      grad.addColorStop(0, `rgba(${v},${strength})`);
      grad.addColorStop(1, `rgba(${v},0)`);
      g.fillStyle = grad;
      g.fillRect(px - r, py - r, r * 2, r * 2);
    });
  }
}

/** Stones lying on the ground: lit tops, a shadow below; height in green. */
function stones(g: CanvasRenderingContext2D, rnd: () => number, count: number, size: [number, number], tone: [number, number]) {
  for (let i = 0; i < count; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const r = size[0] + rnd() * (size[1] - size[0]);
    const a = rnd() * Math.PI;
    const ry = r * (0.55 + rnd() * 0.4);
    const v = Math.round(tone[0] + rnd() * (tone[1] - tone[0]));
    wrapped(x, y, r * 1.4, (px, py) => {
      // Shadow toward the lower right (the light's side is fixed: the
      // shader only tints it).
      g.fillStyle = "rgba(40,40,40,0.5)";
      g.beginPath();
      g.ellipse(px + r * 0.25, py + r * 0.3, r, ry, a, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = `rgb(${v},${Math.min(255, 150 + r * 3)},${v})`;
      g.beginPath();
      g.ellipse(px, py, r, ry, a, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = `rgba(255,255,255,0.18)`;
      g.beginPath();
      g.ellipse(px - r * 0.2, py - r * 0.25, r * 0.55, ry * 0.45, a, 0, Math.PI * 2);
      g.fill();
    });
  }
}

const soil = () =>
  tile((g, rnd) => {
    blotches(g, rnd, 40, 0.12);
    grain(g, rnd, 40);
    stones(g, rnd, 260, [1.5, 4], [95, 175]);
    stones(g, rnd, 45, [5, 11], [110, 190]);
  }, 11);

const rock = () =>
  tile((g, rnd) => {
    blotches(g, rnd, 30, 0.18);
    // Bedding planes and the cracks across them.
    for (let i = 0; i < 9; i++) {
      const y = rnd() * S;
      g.strokeStyle = `rgba(0,0,0,${0.25 + rnd() * 0.25})`;
      g.lineWidth = 1 + rnd() * 3;
      wrapped(0, y, 10, (_, py) => {
        g.beginPath();
        g.moveTo(0, py);
        for (let x = 0; x <= S; x += 16) g.lineTo(x, py + Math.sin(x * 0.02 + i) * 6 + (rnd() - 0.5) * 4);
        g.stroke();
      });
    }
    for (let i = 0; i < 40; i++) {
      let x = rnd() * S;
      let y = rnd() * S;
      g.strokeStyle = "rgba(0,0,0,0.35)";
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x, y);
      for (let k = 0; k < 6; k++) {
        x += (rnd() - 0.5) * 18;
        y += 6 + rnd() * 12;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    grain(g, rnd, 50);
    stones(g, rnd, 50, [2, 6], [120, 190]);
  }, 22);

const sand = () =>
  tile((g, rnd) => {
    // Ripples across the wind, wavy.
    for (let y = 0; y < S; y += 7) {
      g.strokeStyle = `rgba(0,0,0,${0.08 + rnd() * 0.05})`;
      g.lineWidth = 2;
      g.beginPath();
      for (let x = 0; x <= S; x += 8) {
        const yy = y + Math.sin((x / S) * Math.PI * 4 + y * 0.05) * 3;
        if (x === 0) g.moveTo(x, yy);
        else g.lineTo(x, yy);
      }
      g.stroke();
    }
    blotches(g, rnd, 20, 0.06);
    grain(g, rnd, 22);
    stones(g, rnd, 25, [1, 2.5], [120, 170]);
  }, 33);

const litter = () =>
  tile((g, rnd) => {
    blotches(g, rnd, 50, 0.14);
    // Blades and stalks of dry grass lying every way, and seeds.
    for (let i = 0; i < 1800; i++) {
      const x = rnd() * S;
      const y = rnd() * S;
      const a = rnd() * Math.PI;
      const l = 4 + rnd() * 12;
      const v = rnd() < 0.5 ? "255,240,200" : "30,30,20";
      g.strokeStyle = `rgba(${v},${0.15 + rnd() * 0.25})`;
      g.lineWidth = 1;
      wrapped(x, y, l, (px, py) => {
        g.beginPath();
        g.moveTo(px, py);
        g.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l);
        g.stroke();
      });
    }
    grain(g, rnd, 30);
    stones(g, rnd, 60, [1, 3], [110, 170]);
  }, 44);

let texture: THREE.Texture | null = null;
/** The four pictures, two by two: soil, rock / sand, litter. */
export function groundDetailTexture() {
  if (texture) return texture;
  const c = document.createElement("canvas");
  c.width = c.height = S * 2;
  const g = c.getContext("2d")!;
  g.drawImage(soil(), 0, 0);
  g.drawImage(rock(), S, 0);
  g.drawImage(sand(), 0, S);
  g.drawImage(litter(), S, S);
  const t = new THREE.CanvasTexture(c);
  // Rows as drawn: soil and rock at v 0, sand and litter at v 0.5.
  t.flipY = false;
  t.colorSpace = THREE.NoColorSpace;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  return (texture = t);
}

/**
 * Where the detail pictures start: a point near the camera, moved only in
 * whole tiles so the pictures never slide. Kept small so the shader's sums
 * stay precise (the world is in units of 10 km).
 */
export const groundDetailUniforms = {
  groundDetailMap: { value: null as THREE.Texture | null },
  groundDetailOrigin: { value: new THREE.Vector2() },
};

/**
 * Lays the ground pictures on another ground-hugging material (the towns'
 * fields and streets): `kind` picks the picture (soil, or dry grass and
 * litter), at the same two sizes as the open ground.
 */
export function withGroundDetail(shader: THREE.WebGLProgramParametersWithUniforms, kind: "soil" | "litter", strength = 1) {
  groundDetailUniforms.groundDetailMap.value ??= groundDetailTexture();
  Object.assign(shader.uniforms, groundDetailUniforms);
  const o = kind === "soil" ? "vec2(0.0)" : "vec2(0.5)";
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nuniform vec2 groundDetailOrigin;\nvarying vec2 vGroundUV;")
    .replace("#include <begin_vertex>", `#include <begin_vertex>\nvGroundUV = ((modelMatrix * vec4(transformed, 1.0)).xz - groundDetailOrigin) / ${GROUND_TILE.toFixed(6)};`);
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>\nuniform sampler2D groundDetailMap;\nvarying vec2 vGroundUV;")
    .replace(
      "#include <color_fragment>",
      `#include <color_fragment>
      {
        vec2 gA = fract(vGroundUV) * 0.49 + 0.005;
        vec2 gB = fract(mat2(0.8, 0.6, -0.6, 0.8) * vGroundUV * 0.37 + 0.31) * 0.49 + 0.005;
        vec2 dA = fwidth(vGroundUV) * 0.49;
        vec2 dB = fwidth(vGroundUV * 0.37) * 0.49;
        float t = (textureGrad(groundDetailMap, gA + ${o}, dA, dA).r + textureGrad(groundDetailMap, gB + ${o}, dB, dB).r) * 0.5;
        // Faded out where a picture would be under a pixel (from high up).
        float fd = 1.0 - smoothstep(0.03, 0.15, length(dA));
        diffuseColor.rgb *= mix(1.0, pow(t * 2.0, 1.6), fd * ${strength.toFixed(2)});
      }`
    );
}
