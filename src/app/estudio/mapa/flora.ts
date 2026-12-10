// Wildflowers and grass up close: when the camera comes down to the ground,
// the green land around it fills with clumps of red anemones (the "lilies of
// the field", Mateo 6:28, as the publications explain), yellow crown
// daisies, purple crocus, white chamomile and tufts of grass. Each clump is
// two crossed cards with a painted picture; a few thousand of them cost
// little. From higher up only faint drifts of colour show (life.ts).
import * as THREE from "three";
import { METER } from "./models";

export type FloraContext = {
  unproject: (x: number, z: number) => [number, number];
  /** How green the land is at a spot (0-1), and whether it is water. */
  greenAt: (lat: number, lon: number) => { green: number; water: boolean };
  groundAt: (x: number, z: number) => number;
  inTown: (x: number, z: number) => boolean;
  /** On the WebGPU path: the clumps' node material (webgpu/cover.ts). */
  gpu?: typeof import("./webgpu/cover").floraNodeMaterial;
};

// The picture atlas: 5 kinds side by side.
const KINDS = 5;
function atlas() {
  const S = 128;
  const canvas = document.createElement("canvas");
  canvas.width = S * KINDS;
  canvas.height = S;
  const g = canvas.getContext("2d")!;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const stem = (x: number, top: number) => {
    g.strokeStyle = "#3f6b2a";
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x, S);
    g.quadraticCurveTo(x + (rnd() - 0.5) * 12, (S + top) / 2, x + (rnd() - 0.5) * 6, top);
    g.stroke();
  };
  const blossom = (x: number, y: number, r: number, petals: number, petal: string, middle: string) => {
    g.fillStyle = petal;
    for (let i = 0; i < petals; i++) {
      const a = (i / petals) * Math.PI * 2;
      g.beginPath();
      g.ellipse(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.35, r * 0.5, r * 0.3, a, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = middle;
    g.beginPath();
    g.arc(x, y, r * 0.28, 0, Math.PI * 2);
    g.fill();
  };
  const grass = (x0: number, n: number, color: string) => {
    g.strokeStyle = color;
    g.lineWidth = 2;
    for (let i = 0; i < n; i++) {
      const x = x0 + 10 + rnd() * (S - 20);
      const top = S * (0.25 + rnd() * 0.5);
      g.beginPath();
      g.moveTo(x, S);
      g.quadraticCurveTo(x + (rnd() - 0.5) * 20, (S + top) / 2, x + (rnd() - 0.5) * 26, top);
      g.stroke();
    }
  };
  const kinds: [string, string, number][] = [
    ["#c8141c", "#1d1208", 6], // anemone
    ["#f2c21a", "#d98a0c", 14], // crown daisy
    ["#8a4fc0", "#f0c020", 6], // crocus
    ["#f4f2ea", "#f0c020", 16], // chamomile
  ];
  kinds.forEach(([petal, middle, petals], k) => {
    const x0 = k * S;
    grass(x0, 10, "#5c8a3a");
    for (let i = 0; i < 6; i++) {
      const x = x0 + 18 + rnd() * (S - 36);
      const y = S * (0.3 + rnd() * 0.35);
      stem(x, y);
      blossom(x, y, 9 + rnd() * 6, petals, petal, middle);
    }
  });
  grass(4 * S, 26, "#6a9440");
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const RANGE = 0.007; // 70 m around the camera's target
const CELL = 0.0012; // 12 m cells

export function createFlora(ctx: FloraContext) {
  // Two crossed cards, the picture's bottom on the ground.
  const a = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  const b = a.clone().rotateY(Math.PI / 2);
  const geometry = new THREE.BufferGeometry();
  const merge = (geos: THREE.BufferGeometry[]) => {
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    let base = 0;
    for (const g of geos) {
      pos.push(...g.attributes.position.array);
      uv.push(...g.attributes.uv.array);
      idx.push(...Array.from(g.index!.array, (i) => i + base));
      base += g.attributes.position.count;
    }
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geometry.setIndex(idx);
  };
  merge([a, b]);
  const kindAttr = new THREE.InstancedBufferAttribute(new Float32Array(6000), 1);
  geometry.setAttribute("aKind", kindAttr);
  const pictures = atlas();
  const material = ctx.gpu ? (ctx.gpu(pictures, KINDS) as unknown as THREE.MeshLambertMaterial) : new THREE.MeshLambertMaterial({ map: pictures, alphaTest: 0.5, side: THREE.DoubleSide });
  if (!ctx.gpu) material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nattribute float aKind;`)
      .replace("#include <uv_vertex>", `#include <uv_vertex>\nvMapUv = vec2((uv.x + aKind) / ${KINDS}.0, uv.y);`);
  };
  const mesh = new THREE.InstancedMesh(geometry, material, 6000);
  mesh.count = 0;
  mesh.frustumCulled = false;
  const dummy = new THREE.Object3D();
  let lastKey = "";

  /** A cell's clumps, always the same. */
  const hash = (x: number, z: number, k: number) => {
    const h = Math.sin(x * 127.1 + z * 311.7 + k * 74.7) * 43758.5453;
    return h - Math.floor(h);
  };

  return {
    mesh,
    /** Fills the ground around this point, when the camera is this close. */
    update(target: THREE.Vector3, distance: number) {
      const on = distance < 0.012;
      if (!on) {
        mesh.visible = false;
        lastKey = "";
        return;
      }
      mesh.visible = true;
      const key = `${Math.round(target.x / CELL)},${Math.round(target.z / CELL)}`;
      if (key === lastKey) return;
      lastKey = key;
      let n = 0;
      const cx = Math.round(target.x / CELL);
      const cz = Math.round(target.z / CELL);
      const r = Math.ceil(RANGE / CELL);
      for (let i = -r; i <= r && n < 6000; i++)
        for (let j = -r; j <= r && n < 6000; j++) {
          const gx = cx + i;
          const gz = cz + j;
          const [lat, lon] = ctx.unproject(gx * CELL, gz * CELL);
          const land = ctx.greenAt(lat, lon);
          if (land.water || land.green < 0.15) continue;
          // More clumps where greener; a few kinds per cell.
          const count = Math.floor(land.green * 6 * hash(gx, gz, 0) + 1);
          for (let k = 0; k < count && n < 6000; k++) {
            const x = (gx + hash(gx, gz, k + 1) - 0.5) * CELL;
            const z = (gz + hash(gx, gz, k + 9) - 0.5) * CELL;
            if (ctx.inTown(x, z)) continue;
            // Mostly grass; anemones and daisies most often among the flowers.
            const pick = hash(gx, gz, k + 17);
            const kind = pick < 0.45 ? 4 : pick < 0.68 ? 0 : pick < 0.84 ? 1 : pick < 0.92 ? 3 : 2;
            const size = (0.5 + hash(gx, gz, k + 23) * 0.5) * METER;
            dummy.position.set(x, ctx.groundAt(x, z), z);
            dummy.rotation.set(0, hash(gx, gz, k + 31) * Math.PI, 0);
            dummy.scale.set(size * 1.4, size, size * 1.4);
            dummy.updateMatrix();
            mesh.setMatrixAt(n, dummy.matrix);
            kindAttr.setX(n, kind);
            n++;
          }
        }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      kindAttr.needsUpdate = true;
    },
    /** The ground changed: lay them again. */
    reground() {
      lastKey = "";
    },
    dispose() {
      geometry.dispose();
      pictures.dispose();
      material.dispose();
    },
  };
}
