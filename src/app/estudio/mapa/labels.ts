// The place names, drawn by the GPU: every name, dot and tag is a picture in
// one canvas atlas, and all of them are one instanced draw of quads facing
// the screen, sized in CSS pixels, over the scene as the DOM names were (a
// name behind a hill is hidden whole by scene.ts, which checks the line of
// sight: a depth test cut names on the exaggerated relief pixel by pixel).
// The CSS2DRenderer this replaces moved hundreds of DOM elements every frame
// (5-10 ms of CPU).
//
// The buttons stay in the page, out of sight, for screen readers and for
// anything that finds a place by its name; clicks on the map are picked
// against the quads' rectangles of the last frame.
import * as THREE from "three";

/** What scene.ts keeps for each name (in place of a CSS2DObject). */
export class LabelAnchor {
  readonly position = new THREE.Vector3();
  visible = true;
  constructor(readonly element: HTMLElement) {}
}

/** A picture in the atlas: its place (UV, flipped as canvas textures are) and size in CSS pixels. */
export type Sprite = { u0: number; v0: number; u1: number; v1: number; w: number; h: number };

/** How to draw one sprite: its size in CSS pixels and a function painting it at that size. */
export type SpriteSpec = { w: number; h: number; draw: (ctx: CanvasRenderingContext2D) => void };

const ATLAS_W = 4096;
const ATLAS_H = 2048;
// Floats per copy: anchor (3), centre offset and size in px (4), UV rect (4), opacity (1).
const STRIDE = 12;

export type LabelLayer = ReturnType<typeof createLabelLayer>;

/**
 * `gpuMaterial`: on WebGPU, the node material (webgpu/labels.ts) for the
 * atlas; otherwise a plain shader (with the logarithmic depth where the
 * WebGL renderer uses it: its chunks follow the renderer's define).
 */
export function createLabelLayer(o: { gpuMaterial?: (atlas: THREE.Texture, size: { value: THREE.Vector2 }) => THREE.Material; max?: number }) {
  // Drawn twice as fine as CSS pixels, so the names stay sharp on Retina.
  const scale = 2;
  const canvas = document.createElement("canvas");
  canvas.width = ATLAS_W;
  canvas.height = ATLAS_H;
  const ctx = canvas.getContext("2d")!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  // The names are drawn at their atlas size or larger on a Retina screen
  // (the Mac, the iPads and iPhones: 2-3 device pixels a CSS pixel), so the
  // atlas needs no smaller copies there (11 MB of them). On a plain screen it
  // is drawn at half size: there the mips keep the letters smooth.
  const mips = window.devicePixelRatio < 1.5;
  texture.generateMipmaps = mips;
  texture.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  const sprites = new Map<string, Sprite>();
  // Shelves: rows of sprites, each as tall as its tallest.
  let shelfX = 0;
  let shelfY = 0;
  let shelfH = 0;
  let dirty = false;
  const pack = (w: number, h: number): [number, number] | null => {
    const pw = Math.ceil(w * scale) + 2;
    const ph = Math.ceil(h * scale) + 2;
    if (shelfX + pw > ATLAS_W) {
      shelfX = 0;
      shelfY += shelfH;
      shelfH = 0;
    }
    if (shelfY + ph > ATLAS_H) return null;
    const at: [number, number] = [shelfX + 1, shelfY + 1];
    shelfX += pw;
    shelfH = Math.max(shelfH, ph);
    return at;
  };
  const specs = new Map<string, SpriteSpec>();
  const paint = (key: string, spec: SpriteSpec): Sprite | null => {
    let at = pack(spec.w, spec.h);
    if (!at) {
      // Full (many states seen over a long visit): start again with what is asked for from now on.
      sprites.clear();
      ctx.clearRect(0, 0, ATLAS_W, ATLAS_H);
      shelfX = shelfY = shelfH = 0;
      at = pack(spec.w, spec.h);
      if (!at) return null;
    }
    const [x, y] = at;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    spec.draw(ctx);
    ctx.restore();
    const s: Sprite = { u0: x / ATLAS_W, u1: (x + spec.w * scale) / ATLAS_W, v1: 1 - y / ATLAS_H, v0: 1 - (y + spec.h * scale) / ATLAS_H, w: spec.w, h: spec.h };
    sprites.set(key, s);
    dirty = true;
    return s;
  };

  const max = o.max ?? 2048;
  const data = new Float32Array(max * STRIDE);
  const buffer = new THREE.InstancedInterleavedBuffer(data, STRIDE);
  buffer.setUsage(THREE.DynamicDrawUsage);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute("aPos", new THREE.InterleavedBufferAttribute(buffer, 3, 0));
  geometry.setAttribute("aRect", new THREE.InterleavedBufferAttribute(buffer, 4, 3));
  geometry.setAttribute("aUV", new THREE.InterleavedBufferAttribute(buffer, 4, 7));
  geometry.setAttribute("aAlpha", new THREE.InterleavedBufferAttribute(buffer, 1, 11));
  geometry.instanceCount = 0;
  const size = { value: new THREE.Vector2(1, 1) };
  const material =
    o.gpuMaterial?.(texture, size) ??
    new THREE.ShaderMaterial({
      uniforms: { atlas: { value: texture }, uSize: size },
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        attribute vec3 aPos;
        attribute vec4 aRect;
        attribute vec4 aUV;
        attribute float aAlpha;
        uniform vec2 uSize;
        varying vec2 vUv;
        varying float vAlpha;
        void main() {
          vec4 clip = projectionMatrix * viewMatrix * vec4(aPos, 1.0);
          // The corner in CSS pixels from the projected point (y down on screen).
          vec2 px = vec2(aRect.x + position.x * aRect.z, aRect.y - position.y * aRect.w);
          clip.xy += vec2(px.x, -px.y) * 2.0 / uSize * clip.w;
          gl_Position = clip;
          vUv = mix(aUV.xy, aUV.zw, position.xy + 0.5);
          vAlpha = aAlpha;
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_fragment>
        uniform sampler2D atlas;
        varying vec2 vUv;
        varying float vAlpha;
        void main() {
          #include <logdepthbuf_fragment>
          vec4 c = texture2D(atlas, vUv);
          gl_FragColor = vec4(c.rgb, c.a * vAlpha);
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
    });
  material.transparent = true;
  material.depthWrite = false;
  material.depthTest = false;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  // After everything else, so the names lie over the ground and the towns.
  mesh.renderOrder = 1000;
  mesh.name = "labels";

  let count = 0;
  return {
    mesh,
    /** The sprite for `key`, painted the first time it is asked for. */
    sprite(key: string, spec: () => SpriteSpec): Sprite | null {
      const s = sprites.get(key);
      if (s) return s;
      let sp = specs.get(key);
      if (!sp) specs.set(key, (sp = spec()));
      return paint(key, sp);
    },
    /** Forgets every sprite (the fonts have loaded): each is measured and painted again when next asked for. */
    repaint() {
      sprites.clear();
      specs.clear();
      ctx.clearRect(0, 0, ATLAS_W, ATLAS_H);
      shelfX = shelfY = shelfH = 0;
      dirty = true;
    },
    setSize(w: number, h: number) {
      size.value.set(Math.max(1, w), Math.max(1, h));
    },
    begin() {
      count = 0;
    },
    /** One quad: centred `dx, dy` CSS pixels from where `at` falls on screen (y down). */
    push(at: THREE.Vector3, s: Sprite, dx: number, dy: number, alpha: number, sizeScale = 1) {
      if (count >= max || alpha <= 0.003) return;
      const i = count * STRIDE;
      data[i] = at.x;
      data[i + 1] = at.y;
      data[i + 2] = at.z;
      data[i + 3] = dx;
      data[i + 4] = dy;
      data[i + 5] = s.w * sizeScale;
      data[i + 6] = s.h * sizeScale;
      data[i + 7] = s.u0;
      data[i + 8] = s.v0;
      data[i + 9] = s.u1;
      data[i + 10] = s.v1;
      data[i + 11] = alpha;
      count++;
    },
    end() {
      geometry.instanceCount = count;
      buffer.clearUpdateRanges();
      buffer.addUpdateRange(0, count * STRIDE);
      buffer.needsUpdate = true;
      if (dirty) {
        dirty = false;
        texture.needsUpdate = true;
      }
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}

// --- Drawing the pictures (scene.ts reads their looks from map.module.css) ----------

/** A text-shadow list ("rgb(..) 0px 1px 3px, ...") as canvas shadows. */
export function shadowsOf(css: string) {
  if (!css || css === "none") return [];
  const out: { color: string; x: number; y: number; blur: number }[] = [];
  for (const part of css.split(/,(?![^(]*\))/)) {
    const color = part.match(/rgba?\([^)]*\)|#[0-9a-f]+/i)?.[0] ?? "black";
    const nums = part.replace(color, "").trim().split(/\s+/).map(parseFloat).filter((n) => !Number.isNaN(n));
    out.push({ color, x: nums[0] ?? 0, y: nums[1] ?? 0, blur: nums[2] ?? 0 });
  }
  return out;
}

const measure = document.createElement("canvas").getContext("2d")!;
/** Text width in CSS pixels with letter spacing. */
export function textWidth(text: string, font: string, spacing: number) {
  measure.font = font;
  return measure.measureText(text).width + spacing * Math.max(0, [...text].length);
}

/** Text drawn with letter spacing (canvas `letterSpacing` where there is one). */
export function fillText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, spacing: number) {
  const c = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
  if ("letterSpacing" in c) {
    c.letterSpacing = `${spacing}px`;
    ctx.fillText(text, x, y);
    c.letterSpacing = "0px";
    return;
  }
  let at = x;
  for (const ch of text) {
    ctx.fillText(ch, at, y);
    at += ctx.measureText(ch).width + spacing;
  }
}

/** A rounded rectangle path. */
export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/**
 * A grid of screen cells for "does this box overlap one already taken": a
 * box checks only the cells it covers, not every name shown before it.
 */
export function createScreenGrid(cell = 64) {
  let cols = 1;
  let cells: number[][][] = [];
  return {
    reset(w: number, h: number) {
      cols = Math.ceil((w + 200) / cell) + 1;
      const rows = Math.ceil((h + 200) / cell) + 1;
      if (cells.length !== cols * rows) cells = Array.from({ length: cols * rows }, () => []);
      else for (const c of cells) c.length = 0;
    },
    /** Takes the box if nothing taken overlaps it; false if something does. */
    take(b: [number, number, number, number]) {
      const c0 = Math.max(0, Math.floor((b[0] + 100) / cell));
      const c1 = Math.min(cols - 1, Math.floor((b[2] + 100) / cell));
      const r0 = Math.max(0, Math.floor((b[1] + 100) / cell));
      const r1 = Math.floor((b[3] + 100) / cell);
      const rows = cells.length / cols;
      for (let r = r0; r <= Math.min(rows - 1, r1); r++)
        for (let c = c0; c <= c1; c++) for (const t of cells[r * cols + c]) if (b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1]) return false;
      for (let r = r0; r <= Math.min(rows - 1, r1); r++) for (let c = c0; c <= c1; c++) cells[r * cols + c].push(b);
      return true;
    },
  };
}
