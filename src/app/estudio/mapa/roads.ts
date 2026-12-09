// The roads of each era, painted into the ground (src/data/roads.json, from
// the TNM appendix maps: plans/research/roads.md). They are drawn on two
// masks over the map's regions (the whole map, and the land of Israel in
// more detail) as soft ridges, highest on the road's middle line. The
// ground's shader (life.ts) cuts each ridge where the road's edge is: its
// real width up close (a few metres), about a pixel from afar. So the roads
// lie on the terrain at any relief and cost nothing to draw. The masks are
// redrawn only when the year crosses the start or end of a road.
//
// Channels: red = highways and Roman roads, green = tracks, blue = paved
// (Roman stone roads, once paved).
import * as THREE from "three";
import roads from "@/data/roads.json";

type Road = { id: string; kind: string; from: number | null; until: number | null; points: number[][]; pavedFrom?: number };
type Region = { lon: [number, number]; lat: [number, number] };

// Wide enough that the ridge spans two texels either side of the line: the
// shader can then place the edge anywhere inside it.
const RIDGE = [4, 3, 2, 1];

export const roadUniforms = {
  roadWide: { value: null as THREE.Texture | null },
  roadDetail: { value: null as THREE.Texture | null },
  roadWideBox: { value: new THREE.Vector4() },
  roadDetailBox: { value: new THREE.Vector4() },
  // Texel size of each mask, in world units: how far the ridge reaches.
  roadTexel: { value: new THREE.Vector2(1, 1) },
  roadOn: { value: 0 },
};

/** The roads part of the ground's shader; `px` (world size of a screen pixel) is in scope. */
export const ROAD_GLSL = /* glsl */ `
  if (roadOn > 0.5 && max(water, sea) < 0.5) {
    vec2 dU = (vLife - roadDetailBox.xy) / (roadDetailBox.zw - roadDetailBox.xy);
    bool inDetail = dU.x > 0.0 && dU.x < 1.0 && dU.y > 0.0 && dU.y < 1.0;
    vec4 rm = inDetail ? texture2D(roadDetail, dU) : texture2D(roadWide, (vLife - roadWideBox.xy) / (roadWideBox.zw - roadWideBox.xy));
    float reach = (inDetail ? roadTexel.y : roadTexel.x) * 2.0;
    // Half-widths: highways about 4 m, tracks 1.5 m; never under a pixel.
    float hMain = max(0.0004, px * 0.8);
    float hTrack = max(0.00015, px * 0.55);
    // Never below 0.35: once a pixel is wider than the ridge, the whole
    // ridge is the line (and the ground between roads stays ground).
    float tMain = max(1.0 - hMain / reach, 0.35);
    float tTrack = max(1.0 - hTrack / reach, 0.35);
    float fwM = max(fwidth(rm.r), 0.004);
    float fwT = max(fwidth(rm.g), 0.004);
    float main_ = smoothstep(tMain - fwM, tMain + fwM, rm.r);
    float track = smoothstep(tTrack - fwT, tTrack + fwT, rm.g) * 0.8;
    // From very high up, only the great roads, and faintly.
    float far = smoothstep(0.02, 0.2, px);
    track *= 1.0 - far;
    main_ *= 1.0 - far * 0.5;
    vec3 earth = vec3(0.55, 0.45, 0.32) * (0.92 + 0.16 * lifeNoise(vLife * 3000.0));
    vec3 stone = vec3(0.56, 0.54, 0.5) * (0.85 + 0.3 * lifeNoise(vLife * 9000.0));
    vec3 roadC = mix(earth, stone, smoothstep(0.5, 0.9, rm.b));
    // Close in, the roads are real strips on the ground instead (roadStrips).
    float handOff = smoothstep(0.0003, 0.0009, px);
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
) {
  const make = (r: Region, width: number) => {
    const height = Math.round((width * (r.lat[1] - r.lat[0])) / (r.lon[1] - r.lon[0]));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.NoColorSpace;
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
      // Each stroke adds a quarter: the ridge rises to 1 on the middle line.
      const color = track ? "rgb(0,64,0)" : paved ? "rgb(64,0,64)" : "rgb(64,0,0)";
      g.strokeStyle = color;
      for (const w of RIDGE) {
        g.lineWidth = w;
        g.beginPath();
        road.points.forEach(([lat, lon], i) => (i ? g.lineTo(toX(lon), toY(lat)) : g.moveTo(toX(lon), toY(lat))));
        g.stroke();
      }
    }
    mask.texture.needsUpdate = true;
  };

  // Close in, the mask is too coarse (130 m a texel): the roads near the
  // camera become strips on the ground, at their real width, sampled every
  // few metres so they follow it.
  let current: Road[] = [];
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
      const half = (track ? 1.6 : paved ? 3.5 : 3) * METER;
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
        const n = Math.max(1, Math.ceil(len / step));
        for (let j = 0; j <= n; j++) {
          if (j === n && k < road.points.length - 2) continue;
          const x = ax + ((bx - ax) * j) / n;
          const z = az + ((bz - az) * j) / n;
          if (Math.hypot(x - cx, z - cz) < radius) pts.push([x, z]);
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
  return {
    /** Road strips around the camera's target when it is close. */
    update(target: THREE.Vector3, distance: number) {
      if (distance > 0.6 || roadUniforms.roadOn.value < 0.5) {
        if (strip) clearStrip();
        stripKey = "";
        return false;
      }
      const radius = Math.max(0.03, distance * 3);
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
      draw(wideMask, list, year);
      draw(detailMask, list, year);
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
