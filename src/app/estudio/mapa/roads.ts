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
// on the GPU when the camera leaves its cell, the year's roads change or a
// town is built (the roads go round the walled towns: roadRoute.ts). The ring
// also holds the towns' streets, in its blue channel.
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
// another stays paved. The ring's alpha holds where across the nearest
// way a point is (1 on its middle line): ruts, crowns and kerbs. Blue, the
// towns' streets: how near their middle a point is, 0-127 (over 76 anywhere
// on one), 128 more where paved. Being packed, the mask is read texel by texel (four
// reads) and blended in the shader.
import * as THREE from "three";
import type { WebGPURenderer } from "three/webgpu";
import { exitWay, routeRoad, wellInside, type RoadTown } from "./roadRoute";
import { runAll, type FrameWork, type WorkHandle } from "./frameWork";
import roads from "@/data/roads.json";

type Road = { id: string; kind: string; from: number | null; until: number | null; points: number[][]; pavedFrom?: number };
type Region = { lon: [number, number]; lat: [number, number] };

/** Texels across the detailed region; the whole map gets half. */
const DETAIL_WIDTH = 4096;
const WIDE_WIDTH = 2048;
/** A road's width on the mask, in detailed texels (as the canvases drew it). */
const LINE = 1.2;
/** Milliseconds a frame for gathering what that ring holds. */
const RING_MS = 4;
/** Texels across the ring that follows the camera (its box spans 2× the ring's radius). */
const NEAR_WIDTH = 2048;
/** A road's half width on the ground, in metres, by kind. */
const HALF_M = { paved: 3.5, dirt: 3, track: 1.6, path: 2.1 };
/** How far round a house's middle the ground is trodden bare (world units: 17 m, so that those of a row and of the next one meet). */
const HOUSE_GROUND = 17 * 0.0001;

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
  renderer: Pick<WebGPURenderer, "getRenderTarget" | "setRenderTarget" | "getClearColor" | "getClearAlpha" | "setClearColor" | "clear" | "render" | "readRenderTargetPixelsAsync">;
  gpuMaterial: () => THREE.Material;
};

/** The hamlets' paths and trodden ground (x, z, radius) in the country round the view (countryside.ts); the key changes with them. */
export type Trodden = { key: string; lines: [number, number][][]; patches: [number, number, number][] };
type Line = { points: [number, number][]; width: number; loose?: number };
export type PaintTown = RoadTown & { /** Its houses' middles. */ houses: [number, number][]; streets: Line[]; /** The paths from the doors of its steep quarters (townStreets.ts). */ paths: Line[]; exits: Line[]; paved: boolean; /** Its open squares: x, z, radius. */ plazas: [number, number, number][] };

export function createRoads(
  project: (lat: number, lon: number) => [number, number],
  wide: Region,
  detail: Region,
  /** The frame budget (frameWork.ts) the mask is redrawn on; without it, at once. */
  work?: FrameWork,
  /** Without it, no masks (and so no roads on the ground). */
  painter?: RoadPainter,
  /** The towns standing now (towns.ts paintable): the roads go round them (roadRoute.ts), and their streets and gate roads are painted into the ring. */
  townsNow: () => PaintTown[] = () => [],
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
  /** The buffers a mask's quads are gathered into, with room for `room` of them, `n` in (a great town has some 25,000: plain arrays took too long in the frame of a year change). */
  type Quads = { n: number; room: number; pos: Float32Array; seg: Float32Array; info: Float32Array; clip: Float32Array };
  const newQuads = (room = 1024): Quads => ({ n: 0, room, pos: new Float32Array(room * 12), seg: new Float32Array(room * 16), info: new Float32Array(room * 16), clip: new Float32Array(room * 16) });
  const roomier = (q: Quads) => {
    const more = newQuads(q.room * 2);
    for (const k of ["pos", "seg", "info", "clip"] as const) more[k].set(q[k]);
    Object.assign(q, more, { n: q.n });
  };
  /** One stretch of road as a quad grown by the soft edge on every side (round ends), in some mask's texels. */
  const pushQuad = (q: Quads, ax: number, ay: number, bx: number, by: number, half: number, kind: number, rect: THREE.Vector4, seed = 0, faint = 0) => {
    const reach = half + 1;
    const len = Math.hypot(bx - ax, by - ay) || 1;
    const ux = ((bx - ax) / len) * reach;
    const uy = ((by - ay) / len) * reach;
    if (q.n === q.room) roomier(q);
    const { pos, seg, info, clip } = q;
    for (let k = 0; k < 4; k++) {
      // Its corners: before a on one side and the other, past b on the other and the first.
      const end = k < 2 ? -1 : 1;
      const side = k === 0 || k === 3 ? 1 : -1;
      const p = (q.n * 4 + k) * 3;
      pos[p] = (k < 2 ? ax : bx) + end * ux - side * uy;
      pos[p + 1] = (k < 2 ? ay : by) + end * uy + side * ux;
      const o = (q.n * 4 + k) * 4;
      seg[o] = ax;
      seg[o + 1] = ay;
      seg[o + 2] = bx;
      seg[o + 3] = by;
      info[o] = half;
      info[o + 1] = kind;
      info[o + 2] = seed;
      info[o + 3] = faint;
      clip[o] = rect.x;
      clip[o + 1] = rect.y;
      clip[o + 2] = rect.x + rect.z;
      clip[o + 3] = rect.y + rect.w;
    }
    q.n++;
  };
  const quadGeometry = (q: Quads) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(q.pos.subarray(0, q.n * 12), 3));
    geometry.setAttribute("aSeg", new THREE.BufferAttribute(q.seg.subarray(0, q.n * 16), 4));
    geometry.setAttribute("aInfo", new THREE.BufferAttribute(q.info.subarray(0, q.n * 16), 4));
    geometry.setAttribute("aClip", new THREE.BufferAttribute(q.clip.subarray(0, q.n * 16), 4));
    const idx = new Uint32Array(q.n * 6);
    for (let k = 0; k < q.n; k++) for (let i = 0; i < 6; i++) idx[k * 6 + i] = k * 4 + (i < 3 ? i : i === 3 ? 0 : i - 2);
    geometry.setIndex(new THREE.BufferAttribute(idx, 1));
    return geometry;
  };
  const renderMask = (into: THREE.RenderTarget) => {
    if (!painter || !maskMesh) return;
    // No road in the box: the mask is only cleared (Chrome warns of an empty draw).
    maskMesh.visible = !!maskMesh.geometry.getIndex()?.count;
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
  let shown = "";
  let ringKey = "";
  let gathering: Generator<unknown, void, undefined> | null = null;
  let ringGeometry: THREE.BufferGeometry | null = null;
  const METER = 0.0001;
  // The year's roads led round the towns standing now: worked out when
  // either changes, not at every redraw of the ring.
  let routed: { key: string; towns: PaintTown[]; list: { kind: number; runs: [number, number][][] }[] } = { key: "", towns: [], list: [] };
  // Keyed by the towns' outlines, not by every rebuild of them (a rebuild
  // on new ground keeps its outline): the plants keep off these ways, and
  // are placed again when they change.
  // (`ahead`: the same for towns about to be shown, kept for when they are.)
  let routedAhead: typeof routed | null = null;
  const waysOf = ({ key, list, towns }: typeof routed) => ({ key, list: [...list.flatMap((r) => r.runs), ...towns.flatMap((t) => t.exits.map((e) => exitWay(e.points, t)))] });
  const route = () => runAll(routeSteps());
  function* routeSteps(ahead?: PaintTown[]): Generator<unknown, typeof routed, undefined> {
    const towns = ahead ?? townsNow();
    // `shown` already changes with the paving (setYear), so not the year itself:
    // moving along the timeline must not place every plant again.
    const key = `${shown}|${towns.map((t) => `${t.id}:${t.poly.length}:${t.poly[0][0].toFixed(5)}:${t.walled ? 1 : 0}`).join(",")}`;
    if (routed.key === key) return routed;
    if (routedAhead?.key !== key) {
      const made: typeof routed = { key, towns, list: [] };
      for (const road of current) {
        made.list.push({ kind: kindOf(road, currentYear), runs: routeRoad(road.points.map(([lat, lon]) => project(lat, lon)), towns) });
        yield "ways";
      }
      if (ahead) return (routedAhead = made);
      routed = made;
    } else {
      if (ahead) return routedAhead;
      routed = { ...routedAhead, towns };
    }
    routedAhead = null;
    return routed;
  }
  const ring = { radius: 0, texel: 0, roads: 0, streets: 0 };
  /** What the ring's box holds, gathered in steps that draw nothing; `paintRing` paints it. */
  function* ringSteps(cx: number, cz: number, radius: number, trodden: Trodden): Generator<unknown, void, undefined> {
    if (!painter || !nearTarget || !maskMesh) return;
    const texel = (2 * radius) / NEAR_WIDTH;
    const rect = roadUniforms.roadNearRect.value;
    const toX = (x: number) => (x - (cx - radius)) / texel;
    const toY = (z: number) => (z - (cz - radius)) / texel;
    const q = newQuads();
    /** A line's stretches inside the ring's box, `half` texels to each side; how many. */
    const lay = (points: [number, number][], kind: number, half: number, seed = 0) => {
      const r = radius + (half + 1) * texel;
      let n = 0;
      for (let k = 0; k < points.length - 1; k++) {
        const [ax, az] = points[k];
        const [bx, bz] = points[k + 1];
        if (Math.min(ax, bx) > cx + r || Math.max(ax, bx) < cx - r || Math.min(az, bz) > cz + r || Math.max(az, bz) < cz - r) continue;
        pushQuad(q, toX(ax), toY(az), toX(bx), toY(bz), half, kind, rect, seed);
        n++;
      }
      return n;
    };
    /** How wide a path from a house to the street is (townStreets.ts). */
    const PATH = 1.3 * METER;
    /** A street, narrowing to where a loose end stops: cut off at its full width it read as a painted strip. */
    const layStreet = (st: Line, paved: boolean, least = 0.5, faint = 0) => {
      const { points, loose = 0 } = st;
      // (`least`, in texels: a path narrower than two came out in pieces.)
      const half = Math.max(least, st.width / 2 / texel);
      const last = points.length - 2;
      const r = radius + (half + 1) * texel;
      let n = 0;
      for (let k = 0; k <= last; k++) {
        const [ax, az] = points[k];
        const [bx, bz] = points[k + 1];
        if (Math.min(ax, bx) > cx + r || Math.max(ax, bx) < cx - r || Math.min(az, bz) > cz + r || Math.max(az, bz) < cz - r) continue;
        const left = Math.min(loose & 1 ? k : 9, loose & 2 ? last - k : 9);
        pushQuad(q, toX(ax), toY(az), toX(bx), toY(bz), left > 2 ? half : Math.max(0.4, half * (0.35 + left * 0.22)), paved && left > 2 ? 4 : 3, rect, 0, faint);
        n++;
      }
      return n;
    };
    const { list, towns } = yield* routeSteps();
    const count = { radius, texel, roads: 0, streets: 0 };
    for (const { kind, runs } of list) {
      const half = Math.max(0.6, ((kind === 2 ? HALF_M.track : kind === 1 ? HALF_M.paved : HALF_M.dirt) * METER) / texel);
      for (const run of runs) count.roads += lay(run, kind, half);
    }
    yield "roads";
    // The hamlets' paths, and the ground trodden bare round their houses
    // (kind 5: a ragged patch, no way with a middle and edges).
    for (const line of trodden.lines) lay(line, 2, Math.max(0.8, (HALF_M.path * METER) / texel));
    for (const [x, z, r] of trodden.patches) lay([[x - METER, z], [x + METER, z]], 5, Math.max(0.6, r / texel), (Math.abs(x + z) * 977) % 6.28);
    yield "paths";
    // The ground between a town's houses, trodden bare as a hamlet's is:
    // without it the strips between the rows were the fields' red earth, and
    // read as empty lots. Half as strong as a street, so these stay a shade apart.
    if (texel < 12 * METER)
      for (const t of towns) {
        if (Math.max(Math.abs((t.box[0] + t.box[2]) / 2 - cx) - (t.box[2] - t.box[0]) / 2, Math.abs((t.box[1] + t.box[3]) / 2 - cz) - (t.box[3] - t.box[1]) / 2) > radius * 1.5) continue;
        const bare = (x: number, z: number, r: number) => lay([[x - METER, z], [x + METER, z]], 5, Math.max(0.6, r / texel), (Math.abs(x * 7 + z) * 97700) % 6.28);
        for (const [x, z] of t.houses) bare(x, z, HOUSE_GROUND);
        // And out past the edge of its squares and, in a village on the grass,
        // of its lanes: the grass began at a ruled line beside the market.
        for (const [x, z, r] of t.plazas) bare(x, z, r + 9 * METER);
        if (!t.walled) for (const st of t.streets) for (let i = 1; i < st.points.length; i += 2) bare(...st.points[i], st.width / 2 + 5 * METER);
        yield "house ground";
      }
    // The towns' streets (kind 3, or 4 paved: the blue channel) and the
    // roads out of their gates (dirt). From farther than this the shader
    // has faded the streets out (webgpu/ground.ts `lanes`).
    if (texel < 12 * METER)
      for (const t of towns) {
        for (const st of t.streets) count.streets += layStreet(st, t.paved);
        // (Trodden earth in a paved town too. Laid two texels wide at least, or
        // they came out in pieces; where that is wider than they are, as much
        // fainter, down to nothing on the coarsest ring that has them.)
        const share = Math.min(1, PATH / (1.6 * texel)) * Math.min(1, Math.max(0, (6 * METER - texel) / (3 * METER)));
        // (The ground shows a street from 0.12 of a texel on, whole at 0.4: webgpu/ground.ts `sCov`.)
        if (share > 0) for (const p of t.paths) layStreet(p, false, 1, share > 0.97 ? 0 : 0.88 - 0.28 * share);
        // Its squares, trodden as its streets are (a stretch as short as a step, with round ends).
        for (const [x, z, r] of t.plazas) lay([[x - METER, z], [x + METER, z]], t.paved ? 4 : 3, (r * 0.85) / texel);
        for (const e of t.exits) lay(exitWay(e.points, t), 0, Math.max(0.6, Math.max(e.width / 2, HALF_M.dirt * METER) / texel));
        yield "streets";
      }
    gathered = { cx, cz, radius, count, geometry: quadGeometry(q) };
  }
  let gathered: { cx: number; cz: number; radius: number; count: typeof ring; geometry: THREE.BufferGeometry } | null = null;
  const paintRing = () => {
    if (!gathered || !nearTarget || !maskMesh) return;
    const { cx, cz, radius, count, geometry } = gathered;
    gathered = null;
    Object.assign(ring, count);
    ringGeometry?.dispose();
    ringGeometry = geometry;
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

  let lines: { key: string; list: [number, number][][] } = { key: "", list: [] };
  return {
    /** The roads of the year as world x, z lines, and a key that changes with them (towns join their gates to them). */
    lines() {
      if (lines.key !== shown) lines = { key: shown, list: current.map((r) => r.points.map(([lat, lon]) => project(lat, lon))) };
      return lines;
    },
    /** The ways as painted (the roads led round the towns, the ways out of the gates), and a key that changes with them: the plants keep off them. */
    paths: () => waysOf(route()),
    /** As paths(), with these towns standing instead, in steps. */
    *pathsAheadSteps(towns: PaintTown[]): Generator<unknown, ReturnType<typeof waysOf>, undefined> {
      return waysOf(yield* routeSteps(towns));
    },
    /** The ring of the near mask follows the camera's target when it is close. `townsKey` grows as towns build (towns.ts version): the roads go round them. */
    update(target: THREE.Vector3, distance: number, townsKey = 0, trodden: Trodden = { key: "", lines: [], patches: [] }) {
      if (distance > 2.5 || roadUniforms.roadOn.value < 0.5) {
        roadUniforms.roadNearOn.value = 0;
        ringKey = "";
        gathering = null;
        return false;
      }
      // In steps (×1.5), so zooming redraws it only now and then.
      const level = Math.pow(1.5, Math.round(Math.log(Math.max(distance, 0.01)) / Math.log(1.5)));
      const radius = Math.max(0.12, level * 3);
      const cell = radius / 3;
      const key = `${shown}|${townsKey}|${trodden.key}|${Math.round(target.x / cell)},${Math.round(target.z / cell)},${radius.toFixed(3)}`;
      // Gathered in parts, a few ms a frame, and painted when it is all there:
      // at a story's cut it was 17-29 ms of the longest frame. Here and not in
      // the queue of the other work, where a town being built kept it waiting
      // for seconds. One under way is finished first: a long pan would starve it.
      if (gathering) {
        const until = performance.now() + RING_MS;
        while (performance.now() < until)
          if (gathering.next().done) {
            gathering = null;
            paintRing();
            break;
          }
        return true;
      }
      if (key === ringKey) return false;
      ringKey = key;
      // The box centred on the cell, not the camera: panning inside it is free.
      gathering = ringSteps(Math.round(target.x / cell) * cell, Math.round(target.z / cell) * cell, radius, trodden);
      // Until it is painted the last one stays, unless the camera left it:
      // then the regions' coarser masks.
      const box = roadUniforms.roadNearBox.value;
      if (target.x < box.x || target.x > box.z || target.z < box.y || target.z > box.w) roadUniforms.roadNearOn.value = 0;
      return true;
    },
    /**
     * For ?depurar (the map-visual-review skill): the ring as last drawn, in
     * numbers. `roadMetresInside`: metres of road inside each walled town
     * (should be none); `streetTexels`, `roadTexels`: what the GPU painted.
     */
    async report() {
      const roadMetresInside: Record<string, number> = {};
      for (const t of routed.towns) {
        if (!t.walled) continue;
        let m = 0;
        for (const { runs } of routed.list)
          for (const run of runs)
            for (let k = 0; k + 1 < run.length; k++) {
              const [a, b] = [run[k], run[k + 1]];
              if (Math.min(a[0], b[0]) > t.box[2] || Math.max(a[0], b[0]) < t.box[0] || Math.min(a[1], b[1]) > t.box[3] || Math.max(a[1], b[1]) < t.box[1]) continue;
              const len = Math.hypot(b[0] - a[0], b[1] - a[1]) / METER;
              const n = Math.max(1, Math.ceil(len / 2));
              for (let j = 0; j < n; j++) if (wellInside(a[0] + ((b[0] - a[0]) * (j + 0.5)) / n, a[1] + ((b[1] - a[1]) * (j + 0.5)) / n, t)) m += len / n;
            }
        if (m > 0) roadMetresInside[t.id] = Math.round(m);
      }
      let streetTexels = 0;
      let roadTexels = 0;
      if (painter && nearTarget && roadUniforms.roadNearOn.value) {
        const px = (await painter.renderer.readRenderTargetPixelsAsync(nearTarget, 0, 0, NEAR_WIDTH, NEAR_WIDTH)) as Uint8Array;
        for (let i = 0; i < px.length; i += 4) {
          if (px[i] || px[i + 1]) roadTexels++;
          if (px[i + 2]) streetTexels++;
        }
      }
      return { on: roadUniforms.roadNearOn.value > 0, ...ring, texelMetres: ring.texel / METER, streetTexels, roadTexels, walled: routed.towns.filter((t) => t.walled).length, roadMetresInside };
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
