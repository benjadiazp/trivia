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
import { SKY, buildTerrain, type Chunk, type TerrainMeta } from "./terrain";

export type MarkerState = "active" | "past" | "idle" | "selected" | "hidden";

const toRad = (d: number) => (d * Math.PI) / 180;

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
  const load = async (file: string) => {
    const response = await fetch(file);
    if (!response.ok) throw new Error(`${file}: ${response.status}`);
    return new Int16Array(await response.arrayBuffer());
  };
  const [wideData, detailData] = await Promise.all([load(meta.regions.wide.file), load(meta.regions.detail.file)]);
  const built = await buildTerrain(meta, wideData, detailData);
  const terrain = built.m;
  const project = (lat: number, lon: number) => {
    const [x, z] = terrain.project(lat, lon);
    return new THREE.Vector2(x, z);
  };
  const groundY = terrain.groundY;
  const SKY_COLOR = new THREE.Color(SKY);

  // --- Renderer, camera, controls -------------------------------------------
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  // Full sharpness at rest. On a device too slow to keep up while the map
  // moves (frames over ~22 ms), it moves at normal resolution and sharpens
  // again when it stops.
  const FULL_RATIO = Math.min(window.devicePixelRatio, 2);
  const MOVING_RATIO = Math.min(FULL_RATIO, 1);
  let slowDevice = false;
  renderer.setPixelRatio(FULL_RATIO);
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
  const wideTexture = texture(built.wideCanvas);
  const detailTexture = texture(built.detailCanvas);

  // Both sides: the skirts under the chunk edges are seen from either side.
  const detailMaterial = new THREE.MeshBasicMaterial({ map: detailTexture, side: THREE.DoubleSide });
  const wideMaterial = new THREE.MeshBasicMaterial({ map: wideTexture, side: THREE.DoubleSide });
  // The wide terrain isn't drawn where the detailed patch is.
  wideMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.holeMin = { value: new THREE.Vector2(...terrain.hole.min) };
    shader.uniforms.holeMax = { value: new THREE.Vector2(...terrain.hole.max) };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vGround;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGround = (modelMatrix * vec4(position, 1.0)).xz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vGround;\nuniform vec2 holeMin;\nuniform vec2 holeMax;")
      .replace(
        "void main() {",
        "void main() {\n  if (vGround.x > holeMin.x && vGround.x < holeMax.x && vGround.y > holeMin.y && vGround.y < holeMax.y) discard;"
      );
  };
  const disposables: { dispose: () => void }[] = [detailMaterial, wideMaterial, wideTexture, detailTexture];

  // Level of detail: each chunk shows a finer mesh near the camera and a
  // coarser one far away, and chunks off screen aren't drawn at all. The
  // whole map at once used to be 1.2 million triangles on every frame.
  const addChunks = (chunks: Chunk[], material: THREE.Material) => {
    for (const chunk of chunks) {
      const lod = new THREE.LOD();
      lod.position.set(...chunk.center);
      for (const level of chunk.levels) {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.BufferAttribute(level.positions, 3));
        geometry.setAttribute("uv", new THREE.BufferAttribute(level.uvs, 2));
        geometry.setIndex(new THREE.BufferAttribute(level.index, 1));
        geometry.computeBoundingSphere();
        disposables.push(geometry);
        // A little hysteresis, so a chunk on the edge of two levels doesn't flicker.
        lod.addLevel(new THREE.Mesh(geometry, material), level.distance, 0.1);
      }
      lod.matrixAutoUpdate = false;
      lod.updateMatrix();
      scene.add(lod);
    }
  };
  addChunks(built.wideChunks, wideMaterial);
  addChunks(built.detailChunks, detailMaterial);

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
  let lastFrame = 0;
  let slowFrames = 0;
  let settle = 0;
  const setRatio = (ratio: number) => {
    if (renderer.getPixelRatio() === ratio) return;
    renderer.setPixelRatio(ratio);
    renderer.setSize(container.clientWidth, container.clientHeight, false);
  };
  const render = () => {
    frame = 0;
    const now = performance.now();
    // Frame times while moving tell a slow device apart.
    if (lastFrame && now - lastFrame < 200) {
      slowFrames = now - lastFrame > 22 ? slowFrames + 1 : Math.max(0, slowFrames - 1);
      if (slowFrames > 8) slowDevice = true;
    }
    lastFrame = now;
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
    if (flight || moving) {
      if (slowDevice) setRatio(MOVING_RATIO);
      clearTimeout(settle);
      // Once still, draw once more at full sharpness.
      settle = window.setTimeout(() => {
        lastFrame = 0;
        if (renderer.getPixelRatio() !== FULL_RATIO) {
          setRatio(FULL_RATIO);
          requestRender();
        }
      }, 180);
      requestRender();
    }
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
    clearTimeout(settle);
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
