// The 3D scene of the Bible map: terrain from real elevation data, water,
// rivers, place markers and journey routes. Plain three.js, driven by the
// React page through a small API. Renders only when something changes.
import * as THREE from "three";
import { MapControls } from "three/addons/controls/MapControls.js";
import { CSS2DObject, CSS2DRenderer } from "three/addons/renderers/CSS2DRenderer.js";
import type { Place } from "./atlas.mjs";

type Region = { lon: [number, number]; lat: [number, number]; width: number; height: number; file: string };
type TerrainMeta = { midLat: number; source: string; regions: { wide: Region; detail: Region } };

// World units: 1 unit = 10 km. Heights are exaggerated so the hills show.
const KM_PER_DEGREE = 111.32;
const UNIT_KM = 10;
const EXAGGERATION = 7;
const CENTER = { lon: 35.2, lat: 32 };

// Lakes below sea level and the Jordan valley: the sea level isn't the
// waterline there. Simple outlines, good enough at this scale.
const RIFT = { lon: [35.2, 35.8], lat: [29.5, 33.4] };
const LAKES: { lat: number; lon: number; rLat: number; rLon: number }[] = [
  { lat: 32.82, lon: 35.59, rLat: 0.1, rLon: 0.055 }, // Mar de Galilea
  { lat: 31.55, lon: 35.49, rLat: 0.3, rLon: 0.07 }, // Mar Muerto (cuenca norte)
];
// Main rivers, as rough polylines [lat, lon].
const RIVERS: [number, number][][] = [
  // Jordán
  [[32.71, 35.57], [32.5, 35.57], [32.3, 35.55], [32.1, 35.53], [31.9, 35.54], [31.77, 35.56]],
  // Nilo (hasta el delta)
  [[24.1, 32.9], [25.7, 32.65], [26.6, 32.0], [27.6, 30.85], [28.6, 30.8], [29.6, 31.25], [30.1, 31.25], [30.6, 31.0], [31.2, 30.6], [31.45, 30.4]],
  [[30.1, 31.25], [30.5, 31.5], [31.0, 31.7], [31.4, 31.85]],
  // Éufrates
  [[38.5, 39.0], [37.5, 38.2], [36.8, 38.05], [36.0, 38.3], [35.5, 39.6], [34.9, 40.5], [34.4, 41.0], [33.5, 42.5], [33.0, 43.8], [32.5, 44.4], [31.3, 45.8], [31.0, 46.5], [30.5, 47.5]],
  // Tigris
  [[37.8, 40.6], [37.3, 42.2], [36.3, 43.2], [35.3, 43.6], [34.2, 44.0], [33.3, 44.4], [32.5, 45.8], [31.6, 46.9], [31.0, 47.4], [30.5, 47.5]],
];

const toRad = (d: number) => (d * Math.PI) / 180;

export type MapScene = {
  setMarkers: (states: Map<string, "active" | "past" | "idle" | "selected" | "hidden">) => void;
  setRoutes: (routes: { id: string; color: string; points: string[]; visibleSegments: number; emphasis: boolean }[]) => void;
  flyTo: (placeIds: string[], options?: { distance?: number }) => void;
  onPick: (fn: (placeId: string) => void) => void;
  dispose: () => void;
};

export async function createMapScene(container: HTMLDivElement, places: Place[]): Promise<MapScene> {
  const meta: TerrainMeta = await (await fetch("/terrain/terrain.json")).json();
  const cos = Math.cos(toRad(meta.midLat));
  const project = (lat: number, lon: number) =>
    new THREE.Vector2(((lon - CENTER.lon) * cos * KM_PER_DEGREE) / UNIT_KM, (-(lat - CENTER.lat) * KM_PER_DEGREE) / UNIT_KM);
  const yOf = (meters: number) => (Math.max(meters, -300) / 1000 / UNIT_KM) * EXAGGERATION;

  const load = async (r: Region) => {
    const buffer = await (await fetch(r.file)).arrayBuffer();
    return new Int16Array(buffer);
  };
  const [wideHeights, detailHeights] = await Promise.all([load(meta.regions.wide), load(meta.regions.detail)]);

  const inside = (r: Region, lat: number, lon: number) => lon >= r.lon[0] && lon <= r.lon[1] && lat >= r.lat[0] && lat <= r.lat[1];
  const sampleFrom = (r: Region, data: Int16Array, lat: number, lon: number) => {
    const fx = ((lon - r.lon[0]) / (r.lon[1] - r.lon[0])) * r.width - 0.5;
    const fy = ((r.lat[1] - lat) / (r.lat[1] - r.lat[0])) * r.height - 0.5;
    const x0 = Math.max(0, Math.min(r.width - 2, Math.floor(fx)));
    const y0 = Math.max(0, Math.min(r.height - 2, Math.floor(fy)));
    const tx = Math.min(1, Math.max(0, fx - x0));
    const ty = Math.min(1, Math.max(0, fy - y0));
    const at = (x: number, y: number) => data[y * r.width + x];
    return (at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx) * (1 - ty) + (at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx) * ty;
  };
  const heightAt = (lat: number, lon: number) =>
    inside(meta.regions.detail, lat, lon)
      ? sampleFrom(meta.regions.detail, detailHeights, lat, lon)
      : sampleFrom(meta.regions.wide, wideHeights, lat, lon);

  const isLake = (lat: number, lon: number) =>
    LAKES.some((l) => ((lat - l.lat) / l.rLat) ** 2 + ((lon - l.lon) / l.rLon) ** 2 <= 1);
  const inRift = (lat: number, lon: number) => lon >= RIFT.lon[0] && lon <= RIFT.lon[1] && lat >= RIFT.lat[0] && lat <= RIFT.lat[1];

  // The ground's height in the scene: the sea is flat at 0, but the Jordan
  // valley and its lakes are drawn at their real height, below sea level.
  const groundY = (lat: number, lon: number) => {
    const y = yOf(heightAt(lat, lon));
    return inRift(lat, lon) ? y : Math.max(0, y);
  };

  // Colors by height: blue seas, green lowlands, tan hills, brown and white
  // mountains, sandy deserts in the south.
  const SEA_SHALLOW = new THREE.Color("#7cc4e4");
  const SEA_DEEP = new THREE.Color("#2b6f9e");
  const LAKE = new THREE.Color("#5fb1d8");
  const stops: [number, THREE.Color][] = [
    [-400, new THREE.Color("#c9b98a")],
    [0, new THREE.Color("#b8c98f")],
    [300, new THREE.Color("#cfc58f")],
    [800, new THREE.Color("#c7a66f")],
    [1600, new THREE.Color("#a27c55")],
    [2600, new THREE.Color("#8a6d57")],
    [3600, new THREE.Color("#e8e4df")],
  ];
  const DESERT = new THREE.Color("#e2cf9c");
  const landColor = (h: number, lat: number, out: THREE.Color) => {
    let i = 0;
    while (i < stops.length - 2 && h > stops[i + 1][0]) i++;
    const [h0, c0] = stops[i];
    const [h1, c1] = stops[i + 1];
    out.copy(c0).lerp(c1, Math.min(1, Math.max(0, (h - h0) / (h1 - h0))));
    // Drier toward the south (Egypt, Sinai, Arabia).
    const dry = Math.min(1, Math.max(0, (31.5 - lat) / 4));
    if (h < 2000) out.lerp(DESERT, dry * 0.65);
    return out;
  };
  const waterAt = (h: number, lat: number, lon: number) => (inRift(lat, lon) ? isLake(lat, lon) : h <= 0);

  // A terrain mesh for a region, every `step` samples.
  const buildTerrain = (r: Region, data: Int16Array, step: number) => {
    const cols = Math.floor((r.width - 1) / step) + 1;
    const rows = Math.floor((r.height - 1) / step) + 1;
    const positions = new Float32Array(cols * rows * 3);
    const colors = new Float32Array(cols * rows * 3);
    const color = new THREE.Color();
    for (let row = 0; row < rows; row++) {
      const lat = r.lat[1] - ((row * step + 0.5) / r.height) * (r.lat[1] - r.lat[0]);
      for (let col = 0; col < cols; col++) {
        const lon = r.lon[0] + ((col * step + 0.5) / r.width) * (r.lon[1] - r.lon[0]);
        const h = data[row * step * r.width + col * step];
        const water = waterAt(h, lat, lon);
        const p = project(lat, lon);
        const y = water ? (inRift(lat, lon) ? yOf(h) : 0) : yOf(h);
        const i = (row * cols + col) * 3;
        positions[i] = p.x;
        positions[i + 1] = y;
        positions[i + 2] = p.y;
        if (water) {
          if (inRift(lat, lon)) color.copy(LAKE);
          else color.copy(SEA_SHALLOW).lerp(SEA_DEEP, Math.min(1, -h / 2500));
        } else landColor(h, lat, color);
        colors[i] = color.r;
        colors[i + 1] = color.g;
        colors[i + 2] = color.b;
      }
    }
    const index: number[] = [];
    for (let row = 0; row < rows - 1; row++) {
      for (let col = 0; col < cols - 1; col++) {
        const a = row * cols + col;
        const b = a + 1;
        const c = a + cols;
        const d = c + 1;
        index.push(a, c, b, b, c, d);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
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
  scene.background = new THREE.Color("#dceefa");
  scene.fog = new THREE.Fog("#dceefa", 260, 620);

  const camera = new THREE.PerspectiveCamera(45, 1, 0.5, 2000);
  camera.position.set(0, 140, 120);

  const controls = new MapControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  controls.screenSpacePanning = false;
  controls.minDistance = 6;
  controls.maxDistance = 420;
  controls.maxPolarAngle = toRad(72);
  controls.target.set(0, 0, 0);

  scene.add(new THREE.HemisphereLight("#ffffff", "#8a7a60", 1.6));
  const sun = new THREE.DirectionalLight("#fff4e0", 2.2);
  sun.position.set(-120, 160, -60); // light from the north-west: classic relief shading
  scene.add(sun);

  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  // The wide terrain isn't drawn where the detailed patch is (a little inside
  // its edge, so the two overlap instead of leaving a gap).
  const d = meta.regions.detail;
  const margin = 0.012;
  const corner0 = project(d.lat[1] - margin, d.lon[0] + margin);
  const corner1 = project(d.lat[0] + margin, d.lon[1] - margin);
  const wideMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });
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
  const wide = new THREE.Mesh(buildTerrain(meta.regions.wide, wideHeights, 2), wideMaterial);
  const detail = new THREE.Mesh(buildTerrain(meta.regions.detail, detailHeights, 2), material);
  scene.add(wide, detail);

  // Rivers: thin tubes resting on the ground.
  const riverMaterial = new THREE.MeshBasicMaterial({ color: "#4fa3d1" });
  const disposables: { dispose: () => void }[] = [material, wideMaterial, riverMaterial, wide.geometry, detail.geometry];
  for (const river of RIVERS) {
    const points = river.map(([lat, lon]) => {
      const p = project(lat, lon);
      return new THREE.Vector3(p.x, groundY(lat, lon) + 0.08, p.y);
    });
    const geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), points.length * 8, 0.12, 5, false);
    disposables.push(geometry);
    scene.add(new THREE.Mesh(geometry, riverMaterial));
  }

  // --- Places ------------------------------------------------------------------
  const placePosition = new Map<string, THREE.Vector3>();
  const markers = new Map<string, CSS2DObject>();
  let pick: (id: string) => void = () => {};
  for (const place of places) {
    const p = project(place.lat, place.lon);
    const position = new THREE.Vector3(p.x, groundY(place.lat, place.lon) + 0.05, p.y);
    placePosition.set(place.id, position);
    const el = document.createElement("button");
    el.className = "map-marker";
    el.dataset.state = "idle";
    el.innerHTML = `<span class="map-marker-dot"></span><span class="map-marker-label"></span>`;
    (el.querySelector(".map-marker-label") as HTMLElement).textContent = place.name;
    el.title = place.certain ? place.name : `${place.name} (ubicación probable)`;
    el.style.pointerEvents = "auto";
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      pick(place.id);
    });
    const marker = new CSS2DObject(el);
    marker.position.copy(position);
    marker.center.set(0.5, 1);
    scene.add(marker);
    markers.set(place.id, marker);
  }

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
  let animating = false;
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
      const t = Math.min(1, (performance.now() - flight.start) / 1200);
      const ease = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
      camera.position.lerpVectors(flight.from, flight.to, ease);
      controls.target.lerpVectors(flight.fromTarget, flight.toTarget, ease);
      if (t >= 1) flight = null;
    }
    const moving = controls.update();
    renderer.render(scene, camera);
    labels.render(scene, camera);
    if (flight || moving || animating) requestRender();
  };
  const requestRender = () => {
    if (!frame) frame = requestAnimationFrame(render);
  };
  controls.addEventListener("change", requestRender);
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();

  return {
    setMarkers(states) {
      for (const [id, marker] of markers) {
        const state = states.get(id) ?? "idle";
        marker.element.dataset.state = state;
        marker.visible = state !== "hidden";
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
      flight = {
        from: camera.position.clone(),
        to: center.clone().add(direction.multiplyScalar(distance)),
        fromTarget: controls.target.clone(),
        toTarget: center,
        start: performance.now(),
      };
      requestRender();
    },
    onPick(fn) {
      pick = fn;
    },
    dispose() {
      cancelAnimationFrame(frame);
      animating = false;
      observer.disconnect();
      controls.dispose();
      clearRoutes();
      for (const d of disposables) d.dispose();
      for (const marker of markers.values()) marker.element.remove();
      renderer.dispose();
      renderer.domElement.remove();
      labels.domElement.remove();
    },
  };
}
