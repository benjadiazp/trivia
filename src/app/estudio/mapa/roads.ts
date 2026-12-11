// The roads of each era, painted into the ground (src/data/roads.json, from
// the TNM appendix maps: plans/research/roads.md). They are drawn on two
// masks over the map's regions (the whole map, and the land of Israel in
// more detail) as thin lines, which the ground's shader (life.ts) paints.
// So the roads
// lie on the terrain at any relief and cost nothing to draw. A mask can't
// draw a line thinner than its texel, so close in the roads become strips. The masks are
// redrawn only when the year crosses the start or end of a road.
//
// Channels: red = highways and Roman roads, green = tracks, blue = paved
// (Roman stone roads, once paved).
import * as THREE from "three";
import { runAll, type FrameWork, type WorkHandle } from "./frameWork";
import roads from "@/data/roads.json";

type Road = { id: string; kind: string; from: number | null; until: number | null; points: number[][]; pavedFrom?: number };
type Region = { lon: [number, number]; lat: [number, number] };


export const roadUniforms = {
  roadWide: { value: null as THREE.Texture | null },
  roadDetail: { value: null as THREE.Texture | null },
  roadWideBox: { value: new THREE.Vector4() },
  roadDetailBox: { value: new THREE.Vector4() },
  // Texel size of each mask, in world units.
  roadTexel: { value: new THREE.Vector2(1, 1) },
  roadOn: { value: 0 },
};

/** The roads part of the ground's shader; `px` (world size of a screen pixel) is in scope. */
export const ROAD_GLSL = /* glsl */ `
  if (roadOn > 0.5 && max(water, sea) < 0.5) {
    vec2 dU = (vLife - roadDetailBox.xy) / (roadDetailBox.zw - roadDetailBox.xy);
    bool inDetail = dU.x > 0.0 && dU.x < 1.0 && dU.y > 0.0 && dU.y < 1.0;
    vec4 rm = inDetail ? texture2D(roadDetail, dU) : texture2D(roadWide, (vLife - roadWideBox.xy) / (roadWideBox.zw - roadWideBox.xy));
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

export function createRoads(
  project: (lat: number, lon: number) => [number, number],
  wide: Region,
  detail: Region,
  scene: THREE.Scene,
  /** Ground height (world units, current relief) at a world position. */
  groundAt: (x: number, z: number) => number,
  /** Where no strip is laid: inside the towns, whose own streets carry the way through. */
  skip: (x: number, z: number) => boolean = () => false,
  /** The frame budget (frameWork.ts) the masks are redrawn on; without it, at once. */
  work?: FrameWork,
) {
  const make = (r: Region, width: number) => {
    const height = Math.round((width * (r.lat[1] - r.lat[0])) / (r.lon[1] - r.lon[0]));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.NoColorSpace;
    // Row 0 is the north edge, as the shader reads it.
    texture.flipY = false;
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    const [x0, z0] = project(r.lat[1], r.lon[0]);
    const [x1, z1] = project(r.lat[0], r.lon[1]);
    return { r, canvas, texture, box: new THREE.Vector4(x0, z0, x1, z1), texel: Math.abs(x1 - x0) / width };
  };
  // About 1 km a texel over the whole map, 130 m over Israel.
  const wideMask = make(wide, 4096);
  const detailMask = make(detail, 4096);
  roadUniforms.roadWide.value = wideMask.texture;
  roadUniforms.roadDetail.value = detailMask.texture;
  roadUniforms.roadWideBox.value.copy(wideMask.box);
  roadUniforms.roadDetailBox.value.copy(detailMask.box);
  roadUniforms.roadTexel.value.set(wideMask.texel, detailMask.texel);

  const draw = (mask: ReturnType<typeof make>, list: Road[], year: number) => {
    const g = mask.canvas.getContext("2d")!;
    g.globalCompositeOperation = "source-over";
    g.fillStyle = "black";
    g.fillRect(0, 0, mask.canvas.width, mask.canvas.height);
    g.globalCompositeOperation = "lighter";
    g.lineCap = "round";
    g.lineJoin = "round";
    const { r, canvas } = mask;
    const toX = (lon: number) => ((lon - r.lon[0]) / (r.lon[1] - r.lon[0])) * canvas.width;
    const toY = (lat: number) => ((r.lat[1] - lat) / (r.lat[1] - r.lat[0])) * canvas.height;
    for (const road of list) {
      const track = road.kind === "track";
      const paved = road.kind === "paved-roman" || (road.pavedFrom != null && year >= road.pavedFrom);
      g.strokeStyle = track ? "rgb(0,255,0)" : paved ? "rgb(255,0,255)" : "rgb(255,0,0)";
      g.lineWidth = 1.2;
      g.beginPath();
      road.points.forEach(([lat, lon], i) => (i ? g.lineTo(toX(lon), toY(lat)) : g.moveTo(toX(lon), toY(lat))));
      g.stroke();
    }
    mask.texture.needsUpdate = true;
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
    strip.geometry.dispose();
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
      // Each mask on a step of its own after the year changes (two 4096²
      // canvases and their upload were most of a year switch's 1 s freeze);
      // a newer year replaces one still waiting.
      masks?.cancel();
      const steps = function* () {
        draw(wideMask, list, year);
        yield;
        draw(detailMask, list, year);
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
      wideMask.texture.dispose();
      detailMask.texture.dispose();
    },
  };
}
