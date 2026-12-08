// The 3D scene of the Bible map: terrain from real elevation data, water,
// rivers, place markers and journey routes. Plain three.js, driven by the
// React page through a small API. Renders only when something changes.
//
// The look comes from a texture painted at the data's full resolution
// (colors, relief shading, coasts, lakes and rivers), draped over a lighter
// mesh: sharp coastlines and hills without more triangles for tablets.
import * as THREE from "three";
import { MapControls } from "three/addons/controls/MapControls.js";
import { CSS2DObject, CSS2DRenderer } from "three/addons/renderers/CSS2DRenderer.js";
import type { Place } from "./atlas.mjs";
import styles from "./map.module.css";

type Region = { lon: [number, number]; lat: [number, number]; width: number; height: number; file: string };
type TerrainMeta = { midLat: number; source: string; regions: { wide: Region; detail: Region } };
export type MarkerState = "active" | "past" | "idle" | "selected" | "hidden";

// World units: 1 unit = 10 km. Heights are exaggerated so the hills show.
const KM_PER_DEGREE = 111.32;
const UNIT_KM = 10;
const EXAGGERATION = 7;
const CENTER = { lon: 35.2, lat: 32 };
// The sky, the fog and the map's faded edges share one color, so the map
// has no hard edge against the sky.
const SKY = "#e4eef4";

// The Jordan valley is below sea level: there the sea level isn't the
// waterline. The lakes are flat in the elevation data, so their real shores
// come from their surface height.
const RIFT = { lon: [35.2, 35.8], lat: [29.5, 33.4] };
const inRift = (lat: number, lon: number) => lon >= RIFT.lon[0] && lon <= RIFT.lon[1] && lat >= RIFT.lat[0] && lat <= RIFT.lat[1];
const isLake = (h: number, lat: number, lon: number) =>
  // Mar Muerto (northern basin, surface about −415 m)
  (lat > 31.2 && lat < 31.85 && lon > 35.3 && lon < 35.65 && h <= -405) ||
  // Mar de Galilea (about −212 m)
  (lat > 32.69 && lat < 32.93 && lon > 35.5 && lon < 35.67 && h <= -205 && h >= -225);

// Main rivers, as rough polylines [lat, lon]. They are snapped to the
// valley floor before drawing, so they follow the terrain.
const RIVERS: { points: [number, number][]; width: number }[] = [
  // Jordán
  { width: 1, points: [[32.7, 35.57], [32.5, 35.57], [32.3, 35.55], [32.1, 35.53], [31.9, 35.54], [31.77, 35.56]] },
  // Nilo y los dos brazos del delta
  { width: 1.6, points: [[24.1, 32.9], [25.7, 32.65], [26.6, 32.0], [27.6, 30.85], [28.6, 30.8], [29.6, 31.25], [30.1, 31.25], [30.6, 31.0], [31.2, 30.6], [31.45, 30.4]] },
  { width: 1.2, points: [[30.1, 31.25], [30.5, 31.5], [31.0, 31.7], [31.4, 31.85]] },
  // Éufrates
  { width: 1.4, points: [[38.5, 39.0], [37.5, 38.2], [36.8, 38.05], [36.0, 38.3], [35.5, 39.6], [34.9, 40.5], [34.4, 41.0], [33.5, 42.5], [33.0, 43.8], [32.5, 44.4], [31.3, 45.8], [31.0, 46.5], [30.5, 47.5]] },
  // Tigris
  { width: 1.4, points: [[37.8, 40.6], [37.3, 42.2], [36.3, 43.2], [35.3, 43.6], [34.2, 44.0], [33.3, 44.4], [32.5, 45.8], [31.6, 46.9], [31.0, 47.4], [30.5, 47.5]] },
];

const toRad = (d: number) => (d * Math.PI) / 180;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export type MapScene = {
  setMarkers: (states: Map<string, MarkerState>) => void;
  setRoutes: (routes: { id: string; color: string; points: string[]; visibleSegments: number; emphasis: boolean }[]) => void;
  /** shiftX: move the places right on screen by this share of its width,
   *  to clear a card on the left. */
  flyTo: (placeIds: string[], options?: { distance?: number; shiftX?: number }) => void;
  zoomBy: (factor: number) => void;
  reset: () => void;
  onPick: (fn: (placeId: string) => void) => void;
  dispose: () => void;
};

/** `importance`: how many events happen at each place; busier places keep their names first. */
export async function createMapScene(
  container: HTMLDivElement,
  places: Place[],
  importance: Map<string, number>
): Promise<MapScene> {
  const meta: TerrainMeta = await (await fetch("/terrain/terrain.json")).json();
  const cos = Math.cos(toRad(meta.midLat));
  const project = (lat: number, lon: number) =>
    new THREE.Vector2(((lon - CENTER.lon) * cos * KM_PER_DEGREE) / UNIT_KM, (-(lat - CENTER.lat) * KM_PER_DEGREE) / UNIT_KM);
  const yOf = (meters: number) => (Math.max(meters, -300) / 1000 / UNIT_KM) * EXAGGERATION;
  // In the rift, lakes and valley go below 0 for real (yOf caps the sea floor).
  const yRift = (meters: number) => (meters / 1000 / UNIT_KM) * EXAGGERATION;

  const load = async (r: Region) => {
    const response = await fetch(r.file);
    if (!response.ok) throw new Error(`${r.file}: ${response.status}`);
    return new Int16Array(await response.arrayBuffer());
  };
  const [wideHeights, detailHeights] = await Promise.all([load(meta.regions.wide), load(meta.regions.detail)]);
  const { wide: wideRegion, detail: detailRegion } = meta.regions;

  const inside = (r: Region, lat: number, lon: number) => lon >= r.lon[0] && lon <= r.lon[1] && lat >= r.lat[0] && lat <= r.lat[1];
  const sampleFrom = (r: Region, data: Int16Array, lat: number, lon: number) => {
    const fx = ((lon - r.lon[0]) / (r.lon[1] - r.lon[0])) * r.width - 0.5;
    const fy = ((r.lat[1] - lat) / (r.lat[1] - r.lat[0])) * r.height - 0.5;
    const x0 = Math.max(0, Math.min(r.width - 2, Math.floor(fx)));
    const y0 = Math.max(0, Math.min(r.height - 2, Math.floor(fy)));
    const tx = clamp01(fx - x0);
    const ty = clamp01(fy - y0);
    const at = (x: number, y: number) => data[y * r.width + x];
    return (at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx) * (1 - ty) + (at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx) * ty;
  };
  const heightAt = (lat: number, lon: number) =>
    inside(detailRegion, lat, lon) ? sampleFrom(detailRegion, detailHeights, lat, lon) : sampleFrom(wideRegion, wideHeights, lat, lon);
  const waterAt = (h: number, lat: number, lon: number) => (inRift(lat, lon) ? isLake(h, lat, lon) : h <= 0);

  // The ground's height in the scene: the sea is flat at 0, but the Jordan
  // valley and its lakes are drawn at their real height, below sea level.
  const groundY = (lat: number, lon: number) => {
    const h = heightAt(lat, lon);
    return inRift(lat, lon) ? yRift(h) : Math.max(0, yOf(h));
  };

  // How far a point of the wide map is from its edge (0 at the edge, 1 well
  // inside): the map fades into the sky and flattens toward its edges.
  const edgeFade = (col: number, row: number, r: Region) => {
    const e = Math.min(col / r.width, 1 - col / r.width, (row / r.height) * 1.4, (1 - row / r.height) * 1.4);
    return smoothstep(0, 0.06, e);
  };

  // --- Colors ---------------------------------------------------------------------------
  const SKY_COLOR = new THREE.Color(SKY);
  const SEA_SHALLOW = new THREE.Color("#8fd0ea");
  const SEA_DEEP = new THREE.Color("#3b80b0");
  const LAKE = new THREE.Color("#5aaed6");
  const RIVER = "#4a9fd0";
  const stops: [number, THREE.Color][] = [
    [-400, new THREE.Color("#c4b98a")],
    [0, new THREE.Color("#b5c98c")],
    [300, new THREE.Color("#cdc68e")],
    [800, new THREE.Color("#c8a870")],
    [1600, new THREE.Color("#a47e57")],
    [2600, new THREE.Color("#8d725e")],
    [3600, new THREE.Color("#f1eee9")],
  ];
  const DESERT = new THREE.Color("#e6d4a2");
  const landColor = (h: number, lat: number, out: THREE.Color) => {
    let i = 0;
    while (i < stops.length - 2 && h > stops[i + 1][0]) i++;
    const [h0, c0] = stops[i];
    const [h1, c1] = stops[i + 1];
    out.copy(c0).lerp(c1, clamp01((h - h0) / (h1 - h0)));
    // Drier toward the south (Egypt, Sinai, Arabia).
    const dry = clamp01((31.5 - lat) / 4);
    if (h < 2000) out.lerp(DESERT, dry * 0.65);
    return out;
  };

  // Rivers, snapped to the lowest ground near each point, then smoothed.
  const snapRiver = (points: [number, number][]) => {
    const dense: [number, number][] = [];
    for (let i = 0; i < points.length - 1; i++) {
      const [a, b] = [points[i], points[i + 1]];
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.03));
      for (let k = 0; k < n; k++) dense.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
    }
    dense.push(points[points.length - 1]);
    const snapped = dense.map(([lat, lon]) => {
      const radius = inRift(lat, lon) ? 0.02 : 0.07;
      let best: [number, number] = [lat, lon];
      let lowest = Infinity;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const la = lat + (dy * radius) / 2;
          const lo = lon + (dx * radius) / 2;
          const h = heightAt(la, lo);
          // Never into the sea: the river would vanish under the water.
          if (h <= 0 && !inRift(la, lo)) continue;
          if (h < lowest) {
            lowest = h;
            best = [la, lo];
          }
        }
      }
      return best;
    });
    // Smooth the zigzag that snapping leaves.
    return snapped.map((p, i) => {
      const from = Math.max(0, i - 2);
      const to = Math.min(snapped.length - 1, i + 2);
      if (i === 0 || i === snapped.length - 1) return p;
      let lat = 0;
      let lon = 0;
      for (let k = from; k <= to; k++) {
        lat += snapped[k][0];
        lon += snapped[k][1];
      }
      return [lat / (to - from + 1), lon / (to - from + 1)] as [number, number];
    });
  };
  const rivers = RIVERS.map((r) => ({ width: r.width, points: snapRiver(r.points) }));

  // Paints a region at full resolution: colors, relief shading, water,
  // rivers. `fade`: the wide map fades into the sky at its edges.
  const paint = (r: Region, data: Int16Array, fade: boolean, riverScale: number) => {
    const canvas = document.createElement("canvas");
    canvas.width = r.width;
    canvas.height = r.height;
    const ctx = canvas.getContext("2d")!;
    const image = ctx.createImageData(r.width, r.height);
    // Meters per pixel, for slopes.
    const dxm = ((r.lon[1] - r.lon[0]) / r.width) * cos * KM_PER_DEGREE * 1000;
    const dym = ((r.lat[1] - r.lat[0]) / r.height) * KM_PER_DEGREE * 1000;
    // More relief on the coarse map, where slopes look flatter.
    const z = fade ? 5 : 2.5;
    // Light from the north-west, 45° high: the classic relief map.
    const L = [-0.5, 0.5, Math.SQRT1_2];
    const color = new THREE.Color();
    const at = (x: number, y: number) =>
      data[Math.min(r.height - 1, Math.max(0, y)) * r.width + Math.min(r.width - 1, Math.max(0, x))];
    for (let row = 0; row < r.height; row++) {
      const lat = r.lat[1] - ((row + 0.5) / r.height) * (r.lat[1] - r.lat[0]);
      for (let col = 0; col < r.width; col++) {
        const lon = r.lon[0] + ((col + 0.5) / r.width) * (r.lon[1] - r.lon[0]);
        const h = data[row * r.width + col];
        if (waterAt(h, lat, lon)) {
          if (inRift(lat, lon)) color.copy(LAKE);
          else color.copy(SEA_SHALLOW).lerp(SEA_DEEP, Math.sqrt(clamp01(-h / 2500)));
        } else {
          landColor(h, lat, color);
          const east = ((at(col + 1, row) - at(col - 1, row)) / (2 * dxm)) * z;
          const north = ((at(col, row - 1) - at(col, row + 1)) / (2 * dym)) * z;
          const len = Math.hypot(east, north, 1);
          const shade = Math.max(0, (-east * L[0] - north * L[1] + L[2]) / len);
          color.multiplyScalar(Math.min(1.3, 0.32 + (0.74 * shade) / Math.SQRT1_2));
        }
        if (fade) color.lerp(SKY_COLOR, 1 - edgeFade(col, row, r));
        const i = (row * r.width + col) * 4;
        image.data[i] = Math.round(clamp01(color.r) * 255);
        image.data[i + 1] = Math.round(clamp01(color.g) * 255);
        image.data[i + 2] = Math.round(clamp01(color.b) * 255);
        image.data[i + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
    ctx.strokeStyle = RIVER;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const river of rivers) {
      ctx.lineWidth = river.width * riverScale;
      ctx.beginPath();
      river.points.forEach(([lat, lon], i) => {
        const x = ((lon - r.lon[0]) / (r.lon[1] - r.lon[0])) * r.width;
        const y = ((r.lat[1] - lat) / (r.lat[1] - r.lat[0])) * r.height;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }
    return canvas;
  };

  // A terrain mesh for a region, every `step` samples, with texture coordinates.
  const buildTerrain = (r: Region, data: Int16Array, step: number, fade: boolean) => {
    const cols = Math.floor((r.width - 1) / step) + 1;
    const rows = Math.floor((r.height - 1) / step) + 1;
    const positions = new Float32Array(cols * rows * 3);
    const uvs = new Float32Array(cols * rows * 2);
    for (let row = 0; row < rows; row++) {
      const py = row * step;
      const lat = r.lat[1] - ((py + 0.5) / r.height) * (r.lat[1] - r.lat[0]);
      for (let col = 0; col < cols; col++) {
        const px = col * step;
        const lon = r.lon[0] + ((px + 0.5) / r.width) * (r.lon[1] - r.lon[0]);
        const h = data[py * r.width + px];
        const p = project(lat, lon);
        let y = inRift(lat, lon) ? yRift(h) : waterAt(h, lat, lon) ? 0 : yOf(h);
        // Flatten toward the faded edges, so no cliff shows against the sky.
        if (fade) y *= edgeFade(px, py, r);
        const i = row * cols + col;
        positions[i * 3] = p.x;
        positions[i * 3 + 1] = y;
        positions[i * 3 + 2] = p.y;
        uvs[i * 2] = (px + 0.5) / r.width;
        uvs[i * 2 + 1] = 1 - (py + 0.5) / r.height;
      }
    }
    const index = new Uint32Array((cols - 1) * (rows - 1) * 6);
    let k = 0;
    for (let row = 0; row < rows - 1; row++) {
      for (let col = 0; col < cols - 1; col++) {
        const a = row * cols + col;
        const b = a + 1;
        const c = a + cols;
        const d = c + 1;
        index[k++] = a;
        index[k++] = c;
        index[k++] = b;
        index[k++] = b;
        index[k++] = c;
        index[k++] = d;
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    return geometry;
  };

  // --- Renderer, camera, controls -------------------------------------------
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);
  renderer.domElement.style.display = "block";
  renderer.domElement.style.touchAction = "none";

  const labels = new CSS2DRenderer();
  labels.domElement.style.position = "absolute";
  labels.domElement.style.inset = "0";
  labels.domElement.style.pointerEvents = "none";
  container.appendChild(labels.domElement);

  const scene = new THREE.Scene();
  scene.background = SKY_COLOR;
  const fog = new THREE.Fog(SKY, 260, 620);
  scene.fog = fog;

  const camera = new THREE.PerspectiveCamera(45, 1, 0.5, 3000);
  const HOME = { position: new THREE.Vector3(0, 150, 125), target: new THREE.Vector3(0, 0, 8) };
  camera.position.copy(HOME.position);

  const controls = new MapControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  controls.screenSpacePanning = false;
  controls.minDistance = 5;
  controls.maxDistance = 420;
  controls.maxPolarAngle = toRad(72);
  controls.zoomToCursor = true;
  controls.target.copy(HOME.target);

  const texture = (canvas: HTMLCanvasElement) => {
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return t;
  };
  const wideTexture = texture(paint(wideRegion, wideHeights, true, 1));
  const detailTexture = texture(paint(detailRegion, detailHeights, false, 2.2));

  const detailMaterial = new THREE.MeshBasicMaterial({ map: detailTexture });
  // The wide terrain isn't drawn where the detailed patch is (a little inside
  // its edge, so the two overlap instead of leaving a gap).
  const margin = 0.012;
  const corner0 = project(detailRegion.lat[1] - margin, detailRegion.lon[0] + margin);
  const corner1 = project(detailRegion.lat[0] + margin, detailRegion.lon[1] - margin);
  const wideMaterial = new THREE.MeshBasicMaterial({ map: wideTexture });
  wideMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.holeMin = { value: new THREE.Vector2(corner0.x, corner0.y) };
    shader.uniforms.holeMax = { value: new THREE.Vector2(corner1.x, corner1.y) };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vGround;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGround = position.xz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vGround;\nuniform vec2 holeMin;\nuniform vec2 holeMax;")
      .replace(
        "void main() {",
        "void main() {\n  if (vGround.x > holeMin.x && vGround.x < holeMax.x && vGround.y > holeMin.y && vGround.y < holeMax.y) discard;"
      );
  };
  const wide = new THREE.Mesh(buildTerrain(wideRegion, wideHeights, 2, true), wideMaterial);
  const detail = new THREE.Mesh(buildTerrain(detailRegion, detailHeights, 2, false), detailMaterial);
  scene.add(wide, detail);
  const disposables: { dispose: () => void }[] = [
    detailMaterial,
    wideMaterial,
    wideTexture,
    detailTexture,
    wide.geometry,
    detail.geometry,
  ];

  // --- Places ------------------------------------------------------------------
  const placePosition = new Map<string, THREE.Vector3>();
  type Marker = { object: CSS2DObject; label: HTMLElement; width: number; name: string; importance: number };
  const markers = new Map<string, Marker>();
  let pick: (id: string) => void = () => {};
  for (const place of places) {
    const p = project(place.lat, place.lon);
    const position = new THREE.Vector3(p.x, groundY(place.lat, place.lon) + 0.05, p.y);
    placePosition.set(place.id, position);
    const el = document.createElement("button");
    el.className = styles.marker;
    el.dataset.state = "idle";
    el.dataset.label = "0";
    const dot = document.createElement("span");
    dot.className = styles.dot;
    const label = document.createElement("span");
    label.className = styles.label;
    label.textContent = place.name;
    el.append(dot, label);
    el.title = place.certain ? place.name : `${place.name} (ubicación probable)`;
    el.setAttribute("aria-label", el.title);
    el.style.pointerEvents = "auto";
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      pick(place.id);
    });
    const object = new CSS2DObject(el);
    object.position.copy(position);
    object.center.set(0.5, 1);
    scene.add(object);
    markers.set(place.id, { object, label, width: 0, name: place.name, importance: importance.get(place.id) ?? 0 });
  }

  // Which names to show: the most important first, and only where they don't
  // overlap a name already shown. Runs after each frame, so zooming in
  // reveals more names and zooming out keeps the map readable.
  const RANK: Record<string, number> = { selected: 4, active: 3, past: 1, idle: 0, hidden: -1 };
  const projected = new THREE.Vector3();
  const placeLabels = () => {
    const w = container.clientWidth;
    const h = container.clientHeight;
    const order = [...markers.values()]
      .filter((m) => m.object.visible)
      .sort(
        (a, b) =>
          RANK[b.object.element.dataset.state ?? "idle"] - RANK[a.object.element.dataset.state ?? "idle"] ||
          b.importance - a.importance
      );
    const taken: [number, number, number, number][] = [];
    for (const m of order) {
      projected.copy(m.object.position).project(camera);
      const x = ((projected.x + 1) / 2) * w;
      const y = ((1 - projected.y) / 2) * h;
      let show = projected.z < 1 && x > -50 && x < w + 50 && y > -20 && y < h + 20;
      if (show) {
        if (!m.width) m.width = m.label.offsetWidth || m.name.length * 7.5 + 14;
        const box: [number, number, number, number] = [x - m.width / 2 - 3, y - 34, x + m.width / 2 + 3, y - 10];
        show = !taken.some((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1]);
        if (show) taken.push(box);
      }
      const value = show ? "1" : "0";
      if (m.object.element.dataset.label !== value) m.object.element.dataset.label = value;
    }
  };

  // --- Routes ---------------------------------------------------------------------
  const routeGroup = new THREE.Group();
  scene.add(routeGroup);
  const clearRoutes = () => {
    for (const child of [...routeGroup.children]) {
      const mesh = child as THREE.Mesh;
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      routeGroup.remove(mesh);
    }
  };
  // An arc between two places, higher for longer hops (sea voyages).
  const arc = (a: THREE.Vector3, b: THREE.Vector3) => {
    const mid = a.clone().add(b).multiplyScalar(0.5);
    mid.y = Math.max(a.y, b.y) + Math.min(14, a.distanceTo(b) * 0.18) + 0.4;
    return new THREE.QuadraticBezierCurve3(a.clone().setY(a.y + 0.15), mid, b.clone().setY(b.y + 0.15));
  };

  // --- Rendering on demand -----------------------------------------------------------
  let frame = 0;
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = container;
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = `${w}px`;
    renderer.domElement.style.height = `${h}px`;
    labels.setSize(w, h);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
    requestRender();
  };
  let flight: { from: THREE.Vector3; to: THREE.Vector3; fromTarget: THREE.Vector3; toTarget: THREE.Vector3; start: number } | null = null;
  const render = () => {
    frame = 0;
    if (flight) {
      const t = Math.min(1, (performance.now() - flight.start) / 1100);
      const ease = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
      camera.position.lerpVectors(flight.from, flight.to, ease);
      controls.target.lerpVectors(flight.fromTarget, flight.toTarget, ease);
      if (t >= 1) flight = null;
    }
    const moving = controls.update();
    // Fog follows the zoom: close views stay crisp, far ones fade at the horizon.
    const distance = camera.position.distanceTo(controls.target);
    fog.near = distance * 1.3;
    fog.far = distance * 3.6 + 60;
    renderer.render(scene, camera);
    labels.render(scene, camera);
    placeLabels();
    if (flight || moving) requestRender();
  };
  const requestRender = () => {
    if (!frame) frame = requestAnimationFrame(render);
  };
  controls.addEventListener("change", requestRender);
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();

  const fly = (to: THREE.Vector3, toTarget: THREE.Vector3) => {
    flight = { from: camera.position.clone(), to, fromTarget: controls.target.clone(), toTarget, start: performance.now() };
    requestRender();
  };

  return {
    setMarkers(states) {
      for (const [id, m] of markers) {
        const state = states.get(id) ?? "idle";
        m.object.element.dataset.state = state;
        m.object.visible = state !== "hidden";
      }
      requestRender();
    },
    setRoutes(routes) {
      clearRoutes();
      for (const route of routes) {
        const points = route.points.map((id) => placePosition.get(id)).filter((p): p is THREE.Vector3 => !!p);
        for (let i = 0; i < points.length - 1 && i < route.visibleSegments; i++) {
          if (points[i].distanceTo(points[i + 1]) < 0.01) continue;
          const geometry = new THREE.TubeGeometry(arc(points[i], points[i + 1]), 32, route.emphasis ? 0.32 : 0.16, 6, false);
          const routeMaterial = new THREE.MeshBasicMaterial({
            color: route.color,
            transparent: !route.emphasis,
            opacity: route.emphasis ? 1 : 0.45,
            fog: false,
          });
          routeGroup.add(new THREE.Mesh(geometry, routeMaterial));
        }
      }
      requestRender();
    },
    flyTo(placeIds, options) {
      const points = placeIds.map((id) => placePosition.get(id)).filter((p): p is THREE.Vector3 => !!p);
      if (!points.length) return;
      const box = new THREE.Box3().setFromPoints(points);
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      const distance = options?.distance ?? Math.min(380, Math.max(18, Math.max(size.x, size.z) * 1.35));
      // Look a little south of the middle, so the places sit above the
      // timeline card at the bottom of the screen.
      center.z += distance * 0.12;
      const direction = camera.position.clone().sub(controls.target).normalize();
      if (direction.y < 0.55) direction.set(direction.x, 0.8, direction.z).normalize();
      if (options?.shiftX) {
        // Aim left of the places, so they appear right of the card.
        const right = new THREE.Vector3().crossVectors(direction.clone().negate(), new THREE.Vector3(0, 1, 0)).normalize();
        const visibleWidth = 2 * distance * Math.tan(toRad(camera.fov / 2)) * camera.aspect;
        center.addScaledVector(right, -options.shiftX * visibleWidth);
      }
      fly(center.clone().add(direction.multiplyScalar(distance)), center);
    },
    zoomBy(factor) {
      const offset = camera.position.clone().sub(controls.target);
      const distance = Math.min(controls.maxDistance, Math.max(controls.minDistance, offset.length() * factor));
      fly(controls.target.clone().add(offset.setLength(distance)), controls.target.clone());
    },
    reset() {
      fly(HOME.position.clone(), HOME.target.clone());
    },
    onPick(fn) {
      pick = fn;
    },
    dispose() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.dispose();
      clearRoutes();
      for (const d of disposables) d.dispose();
      for (const m of markers.values()) m.object.element.remove();
      renderer.dispose();
      renderer.domElement.remove();
      labels.domElement.remove();
    },
  };
}
