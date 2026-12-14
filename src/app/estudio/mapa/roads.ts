// The roads of each era, painted into the ground (src/data/roads.json, from
// the TNM appendix maps: plans/research/roads.md). They are drawn on a mask
// over the map's regions (the land of Israel in detail, the whole map
// coarser) as thin lines, which the ground's shader
// (webgpu/ground.ts) paints. So the roads lie on the terrain at any relief
// and cost nothing to draw. A mask can't draw a line thinner than its
// texel, so close in the roads become strips. The mask is drawn again only
// when the year's set of roads changes.
//
// The GPU draws the mask: each stretch of road a thin quad with a soft edge,
// as a canvas line is, into one two-channel texture. It used to be two
// 4096-wide RGBA canvases (~100 MB on the GPU, and their redraw and upload
// most of a year switch's freeze); now 4096 × 5037 × 2 bytes, ~41 MB.
//
// Close in, those texels (~130 m) are far too coarse, so a third mask
// follows the camera: a 2048² ring over a box that shrinks as the camera
// comes down (1.2 km of radius at street level: ~1.2 m a texel), redrawn
// on the GPU when the camera leaves its cell or the year's roads change.
// The ground's shader blends it over the regions' masks inside its box, so
// near roads are painted on the terrain too — never a strip hovering over
// it, lit and shadowed and weathered as the ground is. (Strips laid as
// meshes did this job before: lifted 0.3 m over the ground, they read as
// floating in the street views.)
//
// Layout: the detailed region on top (4096 texels wide, ~130 m each), the
// whole map under it at half that (2048: ~1.8 km a texel, only seen from
// high up). Channels: red = highways and Roman roads, as their coverage
// 0-127 with 128 added where paved; green = tracks' coverage. Where lines
// overlap the larger value stays (max blending), so a paved road crossing
// another stays paved. Being packed, the mask is read texel by texel (four
// reads) and blended in the shader.
import * as THREE from "three";
import type { WebGPURenderer } from "three/webgpu";
import { runAll, type FrameWork, type WorkHandle } from "./frameWork";
import roads from "@/data/roads.json";

type Road = { id: string; kind: string; from: number | null; until: number | null; points: number[][]; pavedFrom?: number };
type Region = { lon: [number, number]; lat: [number, number] };

/** Texels across the detailed region; the whole map gets half. */
const DETAIL_WIDTH = 4096;
const WIDE_WIDTH = 2048;
/** A road's width on the mask, in detailed texels (as the canvases drew it). */
const LINE = 1.2;
/** Texels across the ring that follows the camera (its box spans 2× the ring's radius). */
const NEAR_WIDTH = 2048;
/** A road's half width on the ground, in metres, by kind. */
const HALF_M = { paved: 3.5, dirt: 3, track: 1.6 };

export const roadUniforms = {
  roadMask: { value: null as THREE.Texture | null },
  roadWideBox: { value: new THREE.Vector4() },
  roadDetailBox: { value: new THREE.Vector4() },
  // Where each region lies in the mask, in texels: x, y, width, height.
  roadWideRect: { value: new THREE.Vector4() },
  roadDetailRect: { value: new THREE.Vector4() },
  roadOn: { value: 0 },
  // The ring near the camera: its own small mask, so close in the roads
  // stay thin and sharp, painted on the ground like the rest.
  roadNearMask: { value: null as THREE.Texture | null },
  roadNearBox: { value: new THREE.Vector4() },
  roadNearRect: { value: new THREE.Vector4(0, 0, NEAR_WIDTH, NEAR_WIDTH) },
  roadNearOn: { value: 0 },
};

/**
 * What draws the mask: the map's renderer and the mask's node material
 * (webgpu/ground.ts roadMaskNodeMaterial). Each quad carries its stretch (a,
 * b in mask texels), its half width and kind, and the rectangle of its
 * region, which it may not leave.
 */
export type RoadPainter = {
  renderer: Pick<WebGPURenderer, "getRenderTarget" | "setRenderTarget" | "getClearColor" | "getClearAlpha" | "setClearColor" | "clear" | "render">;
  gpuMaterial: () => THREE.Material;
};

export function createRoads(
  project: (lat: number, lon: number) => [number, number],
  wide: Region,
  detail: Region,
  /** Where no road is painted: inside the towns, whose own streets carry the way through. */
  skip: (x: number, z: number) => boolean = () => false,
  /** The frame budget (frameWork.ts) the mask is redrawn on; without it, at once. */
  work?: FrameWork,
  /** Without it, no masks (and so no roads on the ground). */
  painter?: RoadPainter,
  /** The nearest gate of the walled town on this point (towns.ts): a cut road bends to it instead of ending blind at the wall. */
  gateFor: (x: number, z: number) => [number, number] | null = () => null,
  /** The towns' streets and the roads out of their gates (towns.ts paintable): painted into the ring with the roads. */
  townPaint: () => { streets: { points: [number, number][]; width: number }[]; exits: { points: [number, number][]; width: number }[]; paved: boolean }[] = () => [],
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
  const targetOptions = { format: THREE.RGFormat, type: THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
  const target = painter ? new THREE.RenderTarget(maskWidth, maskHeight, targetOptions) : null;
  if (target) target.texture.colorSpace = THREE.NoColorSpace;
  roadUniforms.roadMask.value = target?.texture ?? null;
  // The ring also carries the towns' streets in its blue channel (the far
  // regions' texels could never hold a street, so they stay two channels).
  const nearTarget = painter ? new THREE.RenderTarget(NEAR_WIDTH, NEAR_WIDTH, { ...targetOptions, format: THREE.RGBAFormat }) : null;
  if (nearTarget) nearTarget.texture.colorSpace = THREE.NoColorSpace;
  roadUniforms.roadNearMask.value = nearTarget?.texture ?? null;
  roadUniforms.roadWideBox.value.copy(wideRegion.box);
  roadUniforms.roadDetailBox.value.copy(detailRegion.box);
  roadUniforms.roadWideRect.value.copy(wideRegion.rect);
  roadUniforms.roadDetailRect.value.copy(detailRegion.rect);

  // The quads, seen by a camera whose units are the mask's texels, row 0 the
  // north edge of the detailed region (a render target has its row 0 at the
  // top of the picture).
  const maskScene = new THREE.Scene();
  const maskCamera = new THREE.OrthographicCamera(0, maskWidth, 0, maskHeight, -1, 1);
  const maskMaterial = painter ? painter.gpuMaterial() : null;
  let maskGeometry = new THREE.BufferGeometry();
  const maskMesh = maskMaterial ? new THREE.Mesh(maskGeometry, maskMaterial) : null;
  if (maskMesh) {
    maskMesh.frustumCulled = false;
    maskScene.add(maskMesh);
  }
  const clearColor = new THREE.Color();
  /** The buffers a mask's quads are gathered into. */
  type Quads = { pos: number[]; seg: number[]; info: number[]; clip: number[]; idx: number[] };
  const newQuads = (): Quads => ({ pos: [], seg: [], info: [], clip: [], idx: [] });
  /** One stretch of road as a quad grown by the soft edge on every side (round ends), in some mask's texels. */
  const pushQuad = (q: Quads, ax: number, ay: number, bx: number, by: number, half: number, kind: number, rect: THREE.Vector4) => {
    const reach = half + 1;
    const len = Math.hypot(bx - ax, by - ay) || 1;
    const ux = ((bx - ax) / len) * reach;
    const uy = ((by - ay) / len) * reach;
    const base = q.pos.length / 3;
    for (const [x, y] of [
      [ax - ux - uy, ay - uy + ux],
      [ax - ux + uy, ay - uy - ux],
      [bx + ux + uy, by + uy - ux],
      [bx + ux - uy, by + uy + ux],
    ]) {
      q.pos.push(x, y, 0);
      q.seg.push(ax, ay, bx, by);
      q.info.push(half, kind, 0, 0);
      q.clip.push(rect.x, rect.y, rect.x + rect.z, rect.y + rect.w);
    }
    q.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const quadGeometry = (q: Quads) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(q.pos, 3));
    geometry.setAttribute("aSeg", new THREE.Float32BufferAttribute(q.seg, 4));
    geometry.setAttribute("aInfo", new THREE.Float32BufferAttribute(q.info, 4));
    geometry.setAttribute("aClip", new THREE.Float32BufferAttribute(q.clip, 4));
    geometry.setIndex(q.idx);
    return geometry;
  };
  const renderMask = (into: THREE.RenderTarget) => {
    if (!painter) return;
    const r = painter.renderer;
    const before = r.getRenderTarget();
    r.getClearColor(clearColor);
    const alpha = r.getClearAlpha();
    r.setRenderTarget(into);
    r.setClearColor(0x000000, 0);
    r.clear(true, false, false);
    r.render(maskScene, maskCamera);
    r.setRenderTarget(before);
    r.setClearColor(clearColor, alpha);
  };
  const kindOf = (road: Road, year: number) => (road.kind === "track" ? 2 : road.kind === "paved-roman" || (road.pavedFrom != null && year >= road.pavedFrom) ? 1 : 0);
  const drawMask = (list: Road[], year: number) => {
    if (!painter || !target || !maskMesh) return;
    const q = newQuads();
    for (const { r, rect, scale } of [detailRegion, wideRegion]) {
      // The same width on the ground in both regions, but never under a
      // texel: a thinner line would only read fainter from high up.
      const half = Math.max(0.5, (LINE / 2) * scale);
      const reach = half + 1;
      const toX = (lon: number) => rect.x + ((lon - r.lon[0]) / (r.lon[1] - r.lon[0])) * rect.z;
      const toY = (lat: number) => rect.y + ((r.lat[1] - lat) / (r.lat[1] - r.lat[0])) * rect.w;
      for (const road of list) {
        const kind = kindOf(road, year);
        for (let k = 0; k < road.points.length - 1; k++) {
          const ax = toX(road.points[k][1]);
          const ay = toY(road.points[k][0]);
          const bx = toX(road.points[k + 1][1]);
          const by = toY(road.points[k + 1][0]);
          // A stretch wholly outside the region isn't drawn there.
          if (Math.max(ax, bx) < rect.x - reach || Math.min(ax, bx) > rect.x + rect.z + reach || Math.max(ay, by) < rect.y - reach || Math.min(ay, by) > rect.y + rect.w + reach) continue;
          pushQuad(q, ax, ay, bx, by, half, kind, rect as unknown as THREE.Vector4);
        }
      }
    }
    // A new geometry each time: its buffers' sizes change with the year.
    maskGeometry.dispose();
    maskGeometry = quadGeometry(q);
    maskMesh.geometry = maskGeometry;
    // The regions' camera: their rows, from the top of the texture.
    maskCamera.top = 0;
    maskCamera.bottom = maskHeight;
    maskCamera.right = maskWidth;
    maskCamera.updateProjectionMatrix();
    if (target) renderMask(target);
  };

  // Close in, the regions' masks are too coarse (130 m a texel): a third
  // mask follows the camera, its box a few times the viewing distance, so
  // the roads near the camera stay at their real width, still painted on
  // the ground by its shader.
  let current: Road[] = [];
  let masks: WorkHandle | null = null;
  let currentYear = 0;
  let ringKey = "";
  let ringGeometry: THREE.BufferGeometry | null = null;
  const METER = 0.0001;
  const drawRing = (cx: number, cz: number, radius: number) => {
    if (!painter || !nearTarget || !maskMesh) return;
    const texel = (2 * radius) / NEAR_WIDTH;
    const rect = roadUniforms.roadNearRect.value;
    const toX = (x: number) => (x - (cx - radius)) / texel;
    const toY = (z: number) => (z - (cz - radius)) / texel;
    const q = newQuads();
    // Cut where a segment runs through a town (their own streets carry the
    // way): sampled only on segments that touch one, in steps a few texels
    // long, and laid as runs between the cuts.
    const step = Math.max(10 * METER, texel * 6);
    for (const road of current) {
      const kind = kindOf(road, currentYear);
      const half = Math.max(0.6, ((kind === 2 ? HALF_M.track : kind === 1 ? HALF_M.paved : HALF_M.dirt) * METER) / texel);
      const reachW = (half + 1) * texel;
      for (let k = 0; k < road.points.length - 1; k++) {
        const [ax, az] = project(road.points[k][0], road.points[k][1]);
        const [bx, bz] = project(road.points[k + 1][0], road.points[k + 1][1]);
        // A stretch wholly outside the ring's box isn't drawn.
        if (Math.min(ax, bx) > cx + radius + reachW || Math.max(ax, bx) < cx - radius - reachW || Math.min(az, bz) > cz + radius + reachW || Math.max(az, bz) < cz - radius - reachW) continue;
        const len = Math.hypot(bx - ax, bz - az);
        const mx = (ax + bx) / 2;
        const mz = (az + bz) / 2;
        if (!skip(ax, az) && !skip(mx, mz) && !skip(bx, bz)) {
          pushQuad(q, toX(ax), toY(az), toX(bx), toY(bz), half, kind, rect);
          continue;
        }
        // Through a town: keep only the runs outside it. Where a run meets
        // a walled town, its end bends to the town's nearest gate (the wall
        // point the polyline happened to hit has no way in).
        const n = Math.max(1, Math.ceil(len / step));
        const at = (j: number): [number, number] => [ax + ((bx - ax) * j) / n, az + ((bz - az) * j) / n];
        let from = -1;
        for (let j = 0; j <= n; j++) {
          const ok = !skip(...at(j));
          if (ok && from < 0) {
            from = j;
            // Coming out of a town: the run starts at its gate.
            if (j > 0) {
              const gate = gateFor(...at(j - 1));
              const [sx, sz] = at(j);
              if (gate && Math.hypot(gate[0] - sx, gate[1] - sz) < radius) pushQuad(q, toX(gate[0]), toY(gate[1]), toX(sx), toY(sz), half, kind, rect);
            }
          }
          if ((!ok || j === n) && from >= 0) {
            const to = ok ? j : j - 1;
            const [tx, tz] = at(to);
            if (to > from) {
              const [fx, fz] = at(from);
              pushQuad(q, toX(fx), toY(fz), toX(tx), toY(tz), half, kind, rect);
            }
            // Going into a town: the run ends at its gate.
            if (!ok) {
              const gate = gateFor(...at(j));
              if (gate && Math.hypot(gate[0] - tx, gate[1] - tz) < radius) pushQuad(q, toX(tx), toY(tz), toX(gate[0]), toY(gate[1]), half, kind, rect);
            }
            from = -1;
          }
        }
      }
    }
    // The towns' streets (kind 3, or 4 paved: the blue channel) and the
    // roads out of their gates (kind 0, dirt, as the exits they are), close
    // enough that a street spans a texel or two; from farther away a town
    // is a dot and painting its lanes would only cost quads.
    if (texel < 3 * METER) {
      const lay = (line: { points: [number, number][]; width: number }, kind: number, half: number) => {
        for (let k = 0; k < line.points.length - 1; k++) {
          const [ax, az] = line.points[k];
          const [bx, bz] = line.points[k + 1];
          if (Math.min(ax, bx) > cx + radius || Math.max(ax, bx) < cx - radius || Math.min(az, bz) > cz + radius || Math.max(az, bz) < cz - radius) continue;
          pushQuad(q, toX(ax), toY(az), toX(bx), toY(bz), half, kind, rect);
        }
      };
      for (const t of townPaint()) {
        for (const s of t.streets) lay(s, t.paved ? 4 : 3, Math.max(0.6, s.width / 2 / texel));
        for (const e of t.exits) lay(e, 0, Math.max(0.6, Math.max(e.width / 2, HALF_M.dirt * METER) / texel));
      }
    }
    ringGeometry?.dispose();
    ringGeometry = quadGeometry(q);
    maskMesh.geometry = ringGeometry;
    // The ring's camera: its texels, row 0 at the box's north edge.
    maskCamera.top = 0;
    maskCamera.bottom = NEAR_WIDTH;
    maskCamera.right = NEAR_WIDTH;
    maskCamera.updateProjectionMatrix();
    renderMask(nearTarget);
    roadUniforms.roadNearBox.value.set(cx - radius, cz - radius, cx + radius, cz + radius);
    roadUniforms.roadNearOn.value = 1;
  };

  let shown = "";
  let lines: { key: string; list: [number, number][][] } = { key: "", list: [] };
  return {
    /** The roads of the year as world x, z lines, and a key that changes with them (towns join their gates to them). */
    lines() {
      if (lines.key !== shown) lines = { key: shown, list: current.map((r) => r.points.map(([lat, lon]) => project(lat, lon))) };
      return lines;
    },
    /** The ring of the near mask follows the camera's target when it is close. `townsKey` grows as towns build (towns.ts version): their gates bend the roads. */
    update(target: THREE.Vector3, distance: number, townsKey = 0) {
      if (distance > 2.5 || roadUniforms.roadOn.value < 0.5) {
        roadUniforms.roadNearOn.value = 0;
        ringKey = "";
        return false;
      }
      // In steps (×1.5), so zooming redraws it only now and then.
      const level = Math.pow(1.5, Math.round(Math.log(Math.max(distance, 0.01)) / Math.log(1.5)));
      const radius = Math.max(0.12, level * 3);
      const cell = radius / 3;
      const key = `${shown}|${townsKey}|${Math.round(target.x / cell)},${Math.round(target.z / cell)},${radius.toFixed(3)}`;
      if (key === ringKey) return false;
      ringKey = key;
      // The box centred on the cell, not the camera: panning inside it is free.
      drawRing(Math.round(target.x / cell) * cell, Math.round(target.z / cell) * cell, radius);
      return true;
    },
    /** The ground changed: nothing to lay again (a mask lies on it whatever its height). */
    reground() {},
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
      masks?.cancel();
      maskGeometry.dispose();
      ringGeometry?.dispose();
      maskMaterial?.dispose();
      target?.dispose();
      nearTarget?.dispose();
    },
  };
}
