// The roads of each era, painted into the ground (src/data/roads.json, from
// the TNM appendix maps: plans/research/roads.md). They are drawn on a mask
// over the map's regions (the land of Israel in detail, the whole map
// coarser) as thin lines, which the ground's shader (life.ts,
// webgpu/ground.ts) paints. So the roads lie on the terrain at any relief
// and cost nothing to draw. A mask can't draw a line thinner than its
// texel, so close in the roads become strips. The mask is drawn again only
// when the year's set of roads changes.
//
// The GPU draws the mask: each stretch of road a thin quad with a soft edge,
// as a canvas line is, into one two-channel texture. It used to be two
// 4096-wide RGBA canvases (~100 MB on the GPU, and their redraw and upload
// most of a year switch's freeze); now 4096 × 5037 × 2 bytes, ~41 MB.
//
// Layout: the detailed region on top (4096 texels wide, ~130 m each), the
// whole map under it at half that (2048: ~1.8 km a texel, only seen from
// high up). Channels: red = highways and Roman roads, as their coverage
// 0-127 with 128 added where paved; green = tracks' coverage. Where lines
// overlap the larger value stays (max blending), so a paved road crossing
// another stays paved. Being packed, the mask is read texel by texel (four
// reads) and blended in the shader.
import * as THREE from "three";
import { runAll, type FrameWork, type WorkHandle } from "./frameWork";
import roads from "@/data/roads.json";

type Road = { id: string; kind: string; from: number | null; until: number | null; points: number[][]; pavedFrom?: number };
type Region = { lon: [number, number]; lat: [number, number] };

/** Texels across the detailed region; the whole map gets half. */
const DETAIL_WIDTH = 4096;
const WIDE_WIDTH = 2048;
/** A road's width on the mask, in detailed texels (as the canvases drew it). */
const LINE = 1.2;

export const roadUniforms = {
  roadMask: { value: null as THREE.Texture | null },
  roadWideBox: { value: new THREE.Vector4() },
  roadDetailBox: { value: new THREE.Vector4() },
  // Where each region lies in the mask, in texels: x, y, width, height.
  roadWideRect: { value: new THREE.Vector4() },
  roadDetailRect: { value: new THREE.Vector4() },
  roadOn: { value: 0 },
};

/** The roads' declarations in the ground's shader (life.ts): the mask read into r main, g track, b paved. */
export const ROAD_DECLARATIONS = /* glsl */ `
uniform sampler2D roadMask;
uniform vec4 roadWideBox, roadDetailBox, roadWideRect, roadDetailRect;
uniform float roadOn;
vec3 roadTexel(ivec2 c) {
  vec2 t = texelFetch(roadMask, c, 0).rg;
  float r = floor(t.r * 255.0 + 0.5);
  float paved = step(127.5, r);
  float cov = (r - 128.0 * paved) / 127.0;
  return vec3(cov, t.g, cov * paved);
}
vec3 roadAt(vec2 dU, vec4 rect) {
  vec2 q = rect.xy + dU * rect.zw - 0.5;
  vec2 i = floor(q);
  vec2 f = q - i;
  ivec2 lo = ivec2(rect.xy);
  ivec2 hi = ivec2(rect.xy + rect.zw) - 1;
  ivec2 a = clamp(ivec2(i), lo, hi);
  ivec2 b = clamp(ivec2(i) + 1, lo, hi);
  return mix(mix(roadTexel(a), roadTexel(ivec2(b.x, a.y)), f.x), mix(roadTexel(ivec2(a.x, b.y)), roadTexel(b), f.x), f.y);
}
`;

/** The roads part of the ground's shader; `px` (world size of a screen pixel) is in scope. */
export const ROAD_GLSL = /* glsl */ `
  if (roadOn > 0.5 && max(water, sea) < 0.5) {
    vec2 dU = (vLife - roadDetailBox.xy) / (roadDetailBox.zw - roadDetailBox.xy);
    bool inDetail = dU.x > 0.0 && dU.x < 1.0 && dU.y > 0.0 && dU.y < 1.0;
    vec3 rm = inDetail ? roadAt(dU, roadDetailRect) : roadAt(clamp((vLife - roadWideBox.xy) / (roadWideBox.zw - roadWideBox.xy), 0.0, 1.0), roadWideRect);
    // A thin line one texel of the mask wide; close in, strips take over.
    float main_ = smoothstep(0.15, 0.6, rm.r);
    float track = smoothstep(0.15, 0.6, rm.g) * 0.7;
    // From very high up, only the great roads, and faintly.
    float far = smoothstep(0.02, 0.2, px);
    track *= 1.0 - far;
    main_ *= 1.0 - far * 0.5;
    vec3 earth = vec3(0.55, 0.45, 0.32) * (0.92 + 0.16 * lifeNoise(vLife * 3000.0));
    vec3 stone = vec3(0.56, 0.54, 0.5) * (0.85 + 0.3 * lifeNoise(vLife * 9000.0));
    vec3 roadC = mix(earth, stone, smoothstep(0.5, 0.9, rm.b));
    // Close in, the roads are real strips on the ground instead (roadStrips).
    float handOff = smoothstep(0.0025, 0.0035, px);
    diffuseColor.rgb = mix(diffuseColor.rgb, roadC, max(main_, track) * 0.75 * handOff);
  }
`;

/**
 * The mask's quads on WebGL. Each carries its stretch (a, b in mask texels),
 * its half width and kind, and the rectangle of its region, which it may not
 * leave.
 */
const maskMaterialGL = () =>
  new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      attribute vec4 aSeg;
      attribute vec4 aInfo;
      attribute vec4 aClip;
      varying vec2 vP;
      varying vec4 vSeg;
      varying vec4 vInfo;
      varying vec4 vClip;
      void main() {
        vP = position.xy;
        vSeg = aSeg;
        vInfo = aInfo;
        vClip = aClip;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vP;
      varying vec4 vSeg;
      varying vec4 vInfo;
      varying vec4 vClip;
      void main() {
        if (vP.x < vClip.x || vP.y < vClip.y || vP.x > vClip.z || vP.y > vClip.w) discard;
        vec2 ab = vSeg.zw - vSeg.xy;
        float t = clamp(dot(vP - vSeg.xy, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
        float d = length(vP - vSeg.xy - ab * t);
        // A line of the given half width as a canvas draws it (box filtered), round ends.
        float cov = clamp(vInfo.x + 0.5 - d, 0.0, 1.0);
        if (cov < 0.5 / 127.0) discard;
        float kind = vInfo.y;
        float r = kind < 1.5 ? (floor(cov * 127.0 + 0.5) + (kind > 0.5 ? 128.0 : 0.0)) / 255.0 : 0.0;
        gl_FragColor = vec4(r, kind > 1.5 ? cov : 0.0, 0.0, 0.0);
      }`,
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.MaxEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
  });

/** What draws the mask: the map's renderer, and on WebGPU the node material (webgpu/ground.ts roadMaskNodeMaterial). */
export type RoadPainter = {
  renderer: Pick<THREE.WebGLRenderer, "getRenderTarget" | "setRenderTarget" | "getClearColor" | "getClearAlpha" | "setClearColor" | "clear" | "render">;
  gpuMaterial?: () => THREE.Material;
};

export function createRoads(
  project: (lat: number, lon: number) => [number, number],
  wide: Region,
  detail: Region,
  scene: THREE.Scene,
  /** Ground height (world units, current relief) at a world position. */
  groundAt: (x: number, z: number) => number,
  /** Where no strip is laid: inside the towns, whose own streets carry the way through. */
  skip: (x: number, z: number) => boolean = () => false,
  /** The frame budget (frameWork.ts) the mask is redrawn on; without it, at once. */
  work?: FrameWork,
  /** Without it, no mask (the roads show only as strips close in). */
  painter?: RoadPainter,
) {
  const regionOf = (r: Region, width: number, y: number) => {
    const height = Math.round((width * (r.lat[1] - r.lat[0])) / (r.lon[1] - r.lon[0]));
    const [x0, z0] = project(r.lat[1], r.lon[0]);
    const [x1, z1] = project(r.lat[0], r.lon[1]);
    return { r, rect: new THREE.Vector4(0, y, width, height), box: new THREE.Vector4(x0, z0, x1, z1), scale: width / DETAIL_WIDTH };
  };
  const detailRegion = regionOf(detail, DETAIL_WIDTH, 0);
  const wideRegion = regionOf(wide, WIDE_WIDTH, detailRegion.rect.w);
  const maskWidth = DETAIL_WIDTH;
  const maskHeight = detailRegion.rect.w + wideRegion.rect.w;
  const gpu = !!painter?.gpuMaterial;
  const targetOptions = { format: THREE.RGFormat, type: THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
  const target = painter ? (gpu ? new THREE.RenderTarget(maskWidth, maskHeight, targetOptions) : new THREE.WebGLRenderTarget(maskWidth, maskHeight, targetOptions)) : null;
  if (target) target.texture.colorSpace = THREE.NoColorSpace;
  roadUniforms.roadMask.value = target?.texture ?? null;
  roadUniforms.roadWideBox.value.copy(wideRegion.box);
  roadUniforms.roadDetailBox.value.copy(detailRegion.box);
  roadUniforms.roadWideRect.value.copy(wideRegion.rect);
  roadUniforms.roadDetailRect.value.copy(detailRegion.rect);

  // The quads, seen by a camera whose units are the mask's texels, row 0 the
  // north edge of the detailed region. (A WebGPU render target has its row 0
  // at the top of the picture, WebGL's at the bottom: the camera flips.)
  const maskScene = new THREE.Scene();
  const maskCamera = gpu ? new THREE.OrthographicCamera(0, maskWidth, 0, maskHeight, -1, 1) : new THREE.OrthographicCamera(0, maskWidth, maskHeight, 0, -1, 1);
  const maskMaterial = painter ? (painter.gpuMaterial?.() ?? maskMaterialGL()) : null;
  let maskGeometry = new THREE.BufferGeometry();
  const maskMesh = maskMaterial ? new THREE.Mesh(maskGeometry, maskMaterial) : null;
  if (maskMesh) {
    maskMesh.frustumCulled = false;
    maskScene.add(maskMesh);
  }
  const clearColor = new THREE.Color();
  const drawMask = (list: Road[], year: number) => {
    if (!painter || !target || !maskMesh) return;
    const pos: number[] = [];
    const seg: number[] = [];
    const info: number[] = [];
    const clip: number[] = [];
    const idx: number[] = [];
    for (const { r, rect, scale } of [detailRegion, wideRegion]) {
      // The same width on the ground in both regions, but never under a
      // texel: a thinner line would only read fainter from high up.
      const half = Math.max(0.5, (LINE / 2) * scale);
      const reach = half + 1;
      const toX = (lon: number) => rect.x + ((lon - r.lon[0]) / (r.lon[1] - r.lon[0])) * rect.z;
      const toY = (lat: number) => rect.y + ((r.lat[1] - lat) / (r.lat[1] - r.lat[0])) * rect.w;
      for (const road of list) {
        const kind = road.kind === "track" ? 2 : road.kind === "paved-roman" || (road.pavedFrom != null && year >= road.pavedFrom) ? 1 : 0;
        for (let k = 0; k < road.points.length - 1; k++) {
          const ax = toX(road.points[k][1]);
          const ay = toY(road.points[k][0]);
          const bx = toX(road.points[k + 1][1]);
          const by = toY(road.points[k + 1][0]);
          // A stretch wholly outside the region isn't drawn there.
          if (Math.max(ax, bx) < rect.x - reach || Math.min(ax, bx) > rect.x + rect.z + reach || Math.max(ay, by) < rect.y - reach || Math.min(ay, by) > rect.y + rect.w + reach) continue;
          const len = Math.hypot(bx - ax, by - ay) || 1;
          const ux = ((bx - ax) / len) * reach;
          const uy = ((by - ay) / len) * reach;
          const base = pos.length / 3;
          // The stretch's box, grown by the soft edge on every side (round ends).
          for (const [x, y] of [
            [ax - ux - uy, ay - uy + ux],
            [ax - ux + uy, ay - uy - ux],
            [bx + ux + uy, by + uy - ux],
            [bx + ux - uy, by + uy + ux],
          ]) {
            pos.push(x, y, 0);
            seg.push(ax, ay, bx, by);
            info.push(half, kind, 0, 0);
            clip.push(rect.x, rect.y, rect.x + rect.z, rect.y + rect.w);
          }
          idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
        }
      }
    }
    // A new geometry each time: its buffers' sizes change with the year.
    maskGeometry.dispose();
    maskGeometry = new THREE.BufferGeometry();
    maskGeometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    maskGeometry.setAttribute("aSeg", new THREE.Float32BufferAttribute(seg, 4));
    maskGeometry.setAttribute("aInfo", new THREE.Float32BufferAttribute(info, 4));
    maskGeometry.setAttribute("aClip", new THREE.Float32BufferAttribute(clip, 4));
    maskGeometry.setIndex(idx);
    maskMesh.geometry = maskGeometry;
    const r = painter.renderer;
    const before = r.getRenderTarget();
    r.getClearColor(clearColor);
    const alpha = r.getClearAlpha();
    r.setRenderTarget(target as THREE.WebGLRenderTarget);
    r.setClearColor(0x000000, 0);
    r.clear(true, false, false);
    r.render(maskScene, maskCamera);
    r.setRenderTarget(before);
    r.setClearColor(clearColor, alpha);
  };

  // Close in, the mask is too coarse (130 m a texel): the roads near the
  // camera become strips on the ground, at their real width, sampled every
  // few metres so they follow it.
  let current: Road[] = [];
  let masks: WorkHandle | null = null;
  let currentYear = 0;
  const stripMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  let strip: THREE.Mesh | null = null;
  let stripKey = "";
  const METER = 0.0001;
  const clearStrip = () => {
    if (!strip) return;
    scene.remove(strip);
    // Freed a little later: three drops a pipeline with its last user, so
    // freeing the old strip before the new one is first drawn made its
    // pipeline anew inside a frame at every rebuild (six times in a year
    // change's first seconds, and while panning near a road).
    const old = strip.geometry;
    setTimeout(() => old.dispose(), 2000);
    strip = null;
  };
  let stripPixel = 0;
  const buildStrips = (cx: number, cz: number, radius: number) => {
    clearStrip();
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const c = new THREE.Color();
    const step = Math.max(8 * METER, radius / 400);
    for (const road of current) {
      const track = road.kind === "track";
      const paved = road.kind === "paved-roman" || (road.pavedFrom != null && currentYear >= road.pavedFrom);
      // Real width, but never thinner than about two pixels on screen.
      const half = Math.max((track ? 1.6 : paved ? 3.5 : 3) * METER, stripPixel * (track ? 0.8 : 1.1));
      // The road resampled every few metres, only where it is near.
      const pts: [number, number][] = [];
      const flush = () => {
        if (pts.length > 1) {
          for (let i = 0; i < pts.length; i++) {
            const [x, z] = pts[i];
            const [ax, az] = pts[Math.max(0, i - 1)];
            const [bx, bz] = pts[Math.min(pts.length - 1, i + 1)];
            const len = Math.hypot(bx - ax, bz - az) || 1;
            const nx = (-(bz - az) / len) * half;
            const nz = ((bx - ax) / len) * half;
            const base = pos.length / 3;
            for (const side of [-1, 1]) {
              const px = x + nx * side;
              const pz = z + nz * side;
              pos.push(px, groundAt(px, pz) + 0.3 * METER, pz);
              c.set(paved ? "#8c8579" : track ? "#a08a66" : "#9b8260").multiplyScalar(0.9 + ((i * 7 + side) % 5) * 0.03);
              col.push(c.r, c.g, c.b);
            }
            if (i > 0) idx.push(base - 2, base - 1, base, base - 1, base + 1, base);
          }
        }
        pts.length = 0;
      };
      for (let k = 0; k < road.points.length - 1; k++) {
        const [ax, az] = project(road.points[k][0], road.points[k][1]);
        const [bx, bz] = project(road.points[k + 1][0], road.points[k + 1][1]);
        const len = Math.hypot(bx - ax, bz - az);
        // A stretch far from the camera's ground is skipped whole (only the
        // near ones are cut into steps of a few metres).
        if (Math.min(ax, bx) > cx + radius || Math.max(ax, bx) < cx - radius || Math.min(az, bz) > cz + radius || Math.max(az, bz) < cz - radius) {
          flush();
          continue;
        }
        const n = Math.max(1, Math.ceil(len / step));
        for (let j = 0; j <= n; j++) {
          if (j === n && k < road.points.length - 2) continue;
          const x = ax + ((bx - ax) * j) / n;
          const z = az + ((bz - az) * j) / n;
          if (Math.hypot(x - cx, z - cz) < radius && !skip(x, z)) pts.push([x, z]);
          else flush();
        }
      }
      flush();
    }
    if (!pos.length) return;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geometry.setIndex(idx);
    geometry.computeVertexNormals();
    strip = new THREE.Mesh(geometry, stripMaterial);
    strip.frustumCulled = false;
    scene.add(strip);
  };

  let shown = "";
  let lines: { key: string; list: [number, number][][] } = { key: "", list: [] };
  return {
    /** The roads of the year as world x, z lines, and a key that changes with them (towns join their gates to them). */
    lines() {
      if (lines.key !== shown) lines = { key: shown, list: current.map((r) => r.points.map(([lat, lon]) => project(lat, lon))) };
      return lines;
    },
    /** Road strips around the camera's target when it is close. */
    update(target: THREE.Vector3, distance: number) {
      if (distance > 2.5 || roadUniforms.roadOn.value < 0.5) {
        if (strip) clearStrip();
        stripKey = "";
        return false;
      }
      // In steps (×1.5), so zooming rebuilds them only now and then.
      const level = Math.pow(1.5, Math.round(Math.log(Math.max(distance, 0.01)) / Math.log(1.5)));
      const radius = Math.max(0.03, level * 3);
      // About the world size of a screen pixel at the target.
      stripPixel = level * 0.0004;
      const cell = radius / 3;
      const key = `${shown}|${Math.round(target.x / cell)},${Math.round(target.z / cell)},${radius.toFixed(3)}`;
      if (key === stripKey) return false;
      stripKey = key;
      buildStrips(target.x, target.z, radius);
      return true;
    },
    /** The ground changed (relief, fine tiles): lay them again. */
    reground() {
      stripKey = "";
    },
    /** The roads in use in this year. */
    setYear(year: number) {
      const list = (roads as Road[]).filter((r) => (r.from == null || year >= r.from) && (r.until == null || year <= r.until));
      const key = list.map((r) => r.id + (r.pavedFrom != null && year >= r.pavedFrom ? "p" : "")).join(",");
      current = list;
      currentYear = year;
      if (key === shown) return;
      shown = key;
      // On a step of the frame budget, after the frame is drawn (never in
      // the middle of one); a newer year replaces one still waiting.
      masks?.cancel();
      const steps = function* () {
        drawMask(list, year);
      };
      if (work) masks = work.add("roads", steps());
      else runAll(steps());
    },
    setVisible(on: boolean) {
      roadUniforms.roadOn.value = on ? 1 : 0;
    },
    dispose() {
      clearStrip();
      stripMaterial.dispose();
      masks?.cancel();
      maskGeometry.dispose();
      maskMaterial?.dispose();
      target?.dispose();
    },
  };
}
