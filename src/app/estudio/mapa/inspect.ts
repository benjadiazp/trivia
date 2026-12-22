// "What is this, who is that": name tags over the great buildings, gates,
// pools and named people when the camera comes close; a highlight on what
// the pointer is over (hover on the Mac, tap on the iPad); and, with the
// "¿Qué es esto?" helper on, a label for each kind of thing in view (a
// house, a winepress, a sheep, an olive tree) and the list of kinds for the
// legend. The card itself is React (Inspector.tsx); this module only says
// what was chosen.
//
// Cheap by design:
// - Targets are the live objects the towns and the story already keep (a
//   model copy, a monument block), each seen as an oriented box. Picking is
//   a ray against those boxes, and only on pointer events: the models'
//   instanced meshes are re-sorted on every pass with no copy-to-instance
//   map, people are posed in the shader, and the models are culled in a
//   compute pass, so neither instanceId nor a GPU picking pass would hold.
// - Tags are a small pool of DOM elements moved with transforms; their
//   widths are estimated from the text, so no layout is read per frame.
//   Helper candidates are gathered a few times a second, not every frame.
// - The highlight is a box drawn with built-in materials (lines and a faint
//   additive fill with soft edges). A true rim glow would be, in TSL:
//     const rim = float(1).sub(normalView.dot(positionViewDirection).abs()).pow(2);
//     material.colorNode = color(0xfbbf24); material.opacityNode = rim.mul(pulse);
//   on a copy of the picked model; not needed while boxes read well.
import * as THREE from "three";
import townData from "@/data/towns.json";
import { METER } from "./units";
import { MODELS, type ModelInstance } from "./models";
import type { Instance } from "./cities";
import { GATES, LANDMARKS, MODEL_LANDMARKS, GROUPS, gateKey, kindOf, personOfModel, shortName } from "./landmarks";
import styles from "./inspect.module.css";

/** What a tag or a click points at. */
export type Picked =
  | { type: "landmark"; id: string; name: string }
  | { type: "gate"; key: string; name: string }
  | { type: "person"; id: string }
  | { type: "kind"; model: string }
  | { type: "territory"; id: string };

export type LegendGroup = { group: string; name: string; kinds: { name: string; model: string; count: number }[] };

export type InspectContext = {
  container: HTMLElement;
  canvas: HTMLCanvasElement;
  /** A tap a place name took already (scene.ts): not a choice of what stands there. */
  tapTaken?: (e: PointerEvent) => boolean;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  requestRender: () => void;
  project: (lat: number, lon: number) => [number, number];
  /** More copies to look at with the helper on (trees, travellers, boats): asked for only then. */
  extra: () => ModelInstance[][];
  /** How far the camera is from the point it looks at (world units). */
  viewDistance: () => number;
  /**
   * What lies on the ground itself (territories.ts), asked only where no
   * building or person is: `hover` lights it and says whether there is one,
   * `choose` marks the one whose card is open.
   */
  ground?: {
    pick: (ray: THREE.Ray) => Picked | null;
    hover: (ray: THREE.Ray | null) => boolean;
    choose: (picked: Picked | null) => void;
  };
};

type Box = { x: number; y: number; z: number; hw: number; h: number; hd: number; yaw: number };
type Target = {
  key: string;
  picked: Picked;
  label: string;
  /** Larger first when tags compete for room; people above buildings. */
  priority: number;
  kind: "landmark" | "gate" | "person" | "kind";
  /** Where it is now: read from the live object on each frame. */
  box: () => Box;
  /** The furthest it is tagged from (world units). */
  range: number;
  flat?: boolean;
  /** A story's named person: tagged however small, so the viewer can follow them. */
  story?: boolean;
};

type Building = { id: string; name: string; lat: number; lon: number; model?: string; flat?: boolean; from?: number; until?: number; w: number; d: number };
type Era = { id: string; from: number; until: number; buildings: Building[]; water: Building[]; gates: { name: string; lat: number; lon: number }[] };
const TOWNS = (townData as unknown as { towns: { id: string; eras: Era[] }[] }).towns;

// How many tags at once: a few at rest, more with the helper on.
const MAX_TAGS = 12;
const MAX_HELPER_TAGS = 36;
// Labels per kind with the helper on: one or two of each is enough to learn it.
const PER_KIND = 2;
const POOL = MAX_HELPER_TAGS + 8;

const boxOfInstance = (inst: ModelInstance): Box => {
  const m = MODELS[inst.model]?.meters ?? [1, 1, 1];
  const k = inst.scale * METER;
  const s = inst.stretch ?? [1, 1, 1];
  return { x: inst.position.x, y: inst.position.y, z: inst.position.z, hw: (m[0] * k * s[0]) / 2, h: m[1] * k * s[1], hd: (m[2] * k * s[2]) / 2, yaw: inst.yaw };
};
const boxOfBlock = (b: Instance): Box => ({ x: b.x, y: b.y, z: b.z, hw: b.w / 2, h: b.h, hd: b.d / 2, yaw: b.yaw });

// A soft border for the highlight's faces: bright at the edges, fading in.
function edgeTexture() {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d")!;
  const img = g.createImageData(size, size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size;
      const v = (y + 0.5) / size;
      const d = Math.min(u, 1 - u, v, 1 - v);
      const a = Math.exp(-d / 0.07) * 0.9 + 0.12;
      const o = (y * size + x) * 4;
      img.data[o] = img.data[o + 1] = img.data[o + 2] = 255;
      img.data[o + 3] = Math.round(Math.min(1, a) * 255);
    }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createInspect(ctx: InspectContext) {
  const { container, canvas, camera } = ctx;
  const group = new THREE.Group();
  group.renderOrder = 10;
  ctx.scene.add(group);

  // --- Highlight: one box for the hovered thing, one for the chosen one -------
  const unit = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const edges = new THREE.EdgesGeometry(unit);
  const glow = edgeTexture();
  const makeHighlight = (strength: number) => {
    const fill = new THREE.MeshBasicMaterial({ color: 0xfbbf24, map: glow, transparent: true, opacity: 0.55 * strength, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    // Seen through what stands in front of it, but faintly.
    const ghost = new THREE.LineBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.35 * strength, depthTest: false, depthWrite: false, fog: false });
    const line = new THREE.LineBasicMaterial({ color: 0xfff7d6, transparent: true, opacity: 0.95 * strength, depthWrite: false, fog: false });
    const box = new THREE.Group();
    const a = new THREE.Mesh(unit, fill);
    const b = new THREE.LineSegments(edges, ghost);
    const c = new THREE.LineSegments(edges, line);
    a.renderOrder = b.renderOrder = c.renderOrder = 10;
    box.add(a, b, c);
    box.visible = false;
    group.add(box);
    return { box, materials: [fill, ghost, line] };
  };
  const hoverBox = makeHighlight(0.6);
  const chosenBox = makeHighlight(1);
  const fit = (h: { box: THREE.Group }, target: Target | null) => {
    if (!target) {
      h.box.visible = false;
      return;
    }
    const b = target.box();
    // A little larger than the thing, so its own faces don't hide the box.
    const pad = target.kind === "person" ? 0.25 * METER : 0.6 * METER;
    h.box.visible = true;
    h.box.position.set(b.x, b.y - pad * 0.5, b.z);
    h.box.rotation.set(0, b.yaw, 0);
    h.box.scale.set(b.hw * 2 + pad * 2, b.h + pad * 1.5, b.hd * 2 + pad * 2);
  };

  // --- The tag layer -------------------------------------------------------------
  const layer = document.createElement("div");
  layer.className = styles.layer;
  container.appendChild(layer);
  type Tag = { el: HTMLDivElement; text: string; kind: string; x: number; y: number; w: number; target: Target | null; shown: boolean };
  const tags: Tag[] = [];
  for (let i = 0; i < POOL; i++) {
    const el = document.createElement("div");
    el.className = styles.tag;
    el.dataset.on = "0";
    layer.appendChild(el);
    tags.push({ el, text: "", kind: "", x: 0, y: 0, w: 0, target: null, shown: false });
  }

  // --- Targets -----------------------------------------------------------------------
  let year = NaN;
  let townTargets: Target[] = [];
  let townModels: ModelInstance[] = [];
  let storyModels: ModelInstance[] = [];
  let helper = false;
  // The names of the people (people.json), given by the page, which has them already.
  let nameOf: (id: string) => string | undefined = () => undefined;
  const isPerson = (id: string) => nameOf(id) !== undefined;
  let hidden = false;
  let filmed = false;
  let today = false;

  const personTarget = (inst: ModelInstance, id: string): Target => ({
    key: `person:${id}`,
    picked: { type: "person", id },
    label: nameOf(id) ?? id,
    priority: 20,
    kind: "person",
    box: () => boxOfInstance(inst),
    // A story's people are drawn larger from afar: named from as far.
    range: 600 * METER * Math.max(1, inst.scale),
  });

  /** The researched towns' buildings, gates and pools standing this year, matched to what the towns built. */
  let townBlocks: Instance[] = [];
  const CELL = 200 * METER;
  const cellKey = (i: number, j: number) => i * 100003 + j;
  const townGrid = new Map<number, ModelInstance[]>();
  const setTown = (models: ModelInstance[], blocks: Instance[]) => {
    townModels = models;
    townBlocks = blocks;
    // Every town's copies in cells, so the helper only looks near the camera
    // (the whole map holds tens of thousands of them).
    townGrid.clear();
    for (const m of models) {
      const key = cellKey(Math.floor(m.position.x / CELL), Math.floor(m.position.z / CELL));
      const l = townGrid.get(key);
      if (l) l.push(m);
      else townGrid.set(key, [m]);
    }
    const list: Target[] = [];
    const byModel = new Map<string, ModelInstance[]>();
    for (const m of models) {
      let l = byModel.get(m.model);
      if (!l) byModel.set(m.model, (l = []));
      l.push(m);
    }
    const monuments = new Map<string, Instance>();
    for (const b of blocks) if (b.monument) monuments.set(b.monument.id, b);
    const near = (x: number, z: number, a: number, b: number, r: number) => Math.abs(x - a) < r && Math.abs(z - b) < r;
    for (const town of TOWNS) {
      const era = town.eras.find((e) => year >= e.from && year < e.until);
      if (!era) continue;
      const exists = (b: Building) => (b.from == null || year >= b.from) && (b.until == null || year < b.until);
      for (const b of [...era.buildings, ...era.water.map((w) => ({ ...w, flat: true, water: true }))]) {
        if (!exists(b)) continue;
        const [x, z] = ctx.project(b.lat, b.lon);
        let box: (() => Box) | null = null;
        if (b.model) {
          const inst = byModel.get(b.model)?.find((m) => near(m.position.x, m.position.z, x, z, 1e-7));
          if (inst) box = () => boxOfInstance(inst);
        } else if ("water" in b) {
          const block = blocks.find((k) => !k.monument && near(k.x, k.z, x, z, 1e-7));
          if (block) box = () => boxOfBlock(block);
        } else {
          const block = monuments.get(b.id);
          if (block) box = () => boxOfBlock(block);
        }
        if (!box) continue;
        const info = LANDMARKS[b.id];
        const size = Math.max(b.w, b.d);
        const priority = info?.priority ?? 3;
        list.push({
          key: `landmark:${b.id}`,
          picked: { type: "landmark", id: b.id, name: b.name },
          label: info?.tag ?? shortName(b.name),
          priority,
          kind: "landmark",
          box,
          // A temple is named from much further than a pool.
          range: (150 + 60 * priority + 2 * size) * METER,
          flat: !!b.flat,
        });
      }
      const gates = byModel.get("city-gate") ?? [];
      for (const g of era.gates) {
        const [x, z] = ctx.project(g.lat, g.lon);
        let best: ModelInstance | null = null;
        let bestD = 30 * METER;
        for (const m of gates) {
          const d = Math.hypot(m.position.x - x, m.position.z - z);
          if (d < bestD) {
            bestD = d;
            best = m;
          }
        }
        if (!best) continue;
        const inst = best;
        const key = gateKey(town.id, g.name);
        const info = GATES[key];
        const priority = info?.priority ?? 2;
        list.push({
          key: `gate:${key}`,
          picked: { type: "gate", key, name: g.name },
          // Gates without a name of their own in the Bible are just "Puerta".
          label: info?.tag ?? "Puerta",
          priority,
          kind: "gate",
          box: () => boxOfInstance(inst),
          range: (150 + 60 * priority) * METER,
        });
      }
    }
    // Things that are one of a kind wherever they stand (Rahab's house), and
    // named people placed by the towns.
    for (const [model, id] of Object.entries(MODEL_LANDMARKS))
      // One tag for a thing built of several copies (Cesarea's aqueduct, arch after arch).
      for (const inst of (byModel.get(model) ?? []).slice(0, 1)) {
        const info = LANDMARKS[id];
        list.push({ key: `landmark:${id}`, picked: { type: "landmark", id, name: info.tag }, label: info.tag, priority: info.priority, kind: "landmark", box: () => boxOfInstance(inst), range: (150 + 60 * info.priority) * METER });
      }
    for (const inst of models) {
      const id = personOfModel(inst.model, isPerson);
      if (id && MODELS[inst.model]?.meters[1] < 2.5) list.push(personTarget(inst, id));
    }
    townTargets = list;
    gatherAt = 0;
    ctx.requestRender();
  };

  // Named people of the story: its copies are reused and change model in
  // place, so they are looked at again on each frame (a few hundred at most).
  const personCache = new Map<string, string | null>();
  const personOf = (model: string) => {
    let id = personCache.get(model);
    if (id === undefined) {
      id = MODELS[model] && MODELS[model].meters[1] < 2.5 ? personOfModel(model, isPerson) ?? null : null;
      personCache.set(model, id);
    }
    return id;
  };
  const storyTargets = (): Target[] => {
    const list: Target[] = [];
    const seen = new Set<string>();
    for (const inst of storyModels) {
      const id = personOf(inst.model);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      // Followed from afar in a story, like the place names.
      list.push({ ...personTarget(inst, id), story: true, range: 2500 * METER * Math.max(1, inst.scale) });
    }
    return list;
  };

  // --- The helper: one or two labels for each kind of thing in view ----------------
  let helperTargets: Target[] = [];
  let gatherAt = 0;
  let legendKey = "";
  let legendListener: (groups: LegendGroup[]) => void = () => {};
  const frustum = new THREE.Frustum();
  const projScreen = new THREE.Matrix4();
  const sphere = new THREE.Sphere();
  const eye = new THREE.Vector3();
  const lastGatherEye = new THREE.Vector3(Infinity, 0, 0);
  const lastGatherLook = new THREE.Quaternion();
  const kindCache = new Map<string, ReturnType<typeof kindOf> | null>();
  // A copy keeps its key between gathers, so a chosen house stays chosen.
  const copyIds = new WeakMap<ModelInstance, number>();
  let nextCopy = 0;
  const copyId = (inst: ModelInstance) => {
    let id = copyIds.get(inst);
    if (id == null) copyIds.set(inst, (id = nextCopy++));
    return id;
  };
  const kindFor = (model: string) => {
    let k = kindCache.get(model);
    if (k === undefined) {
      k = MODEL_LANDMARKS[model] || personOf(model) ? null : kindOf(model) ?? null;
      kindCache.set(model, k);
    }
    return k;
  };
  const gather = (reach: number) => {
    camera.updateMatrixWorld();
    projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(projScreen);
    const reach2 = reach * reach;
    const best = new Map<string, { inst: ModelInstance; d: number }[]>();
    const counts = new Map<string, number>();
    // The town cells within reach (one more, for walkers that left their cell).
    const lists: ModelInstance[][] = [storyModels, ...ctx.extra()];
    const n = Math.ceil(reach / CELL) + 1;
    const ci = Math.floor(eye.x / CELL);
    const cj = Math.floor(eye.z / CELL);
    for (let i = ci - n; i <= ci + n; i++)
      for (let j = cj - n; j <= cj + n; j++) {
        const l = townGrid.get(cellKey(i, j));
        if (l) lists.push(l);
      }
    for (const list of lists)
      for (const inst of list) {
        if (inst.visible === false) continue;
        const dx = inst.position.x - eye.x;
        const dy = inst.position.y - eye.y;
        const dz = inst.position.z - eye.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > reach2) continue;
        const kind = kindFor(inst.model);
        if (!kind) continue;
        const m = MODELS[inst.model].meters;
        sphere.center.copy(inst.position);
        sphere.radius = Math.max(m[0], m[1], m[2]) * inst.scale * METER;
        if (!frustum.intersectsSphere(sphere)) continue;
        counts.set(kind.name, (counts.get(kind.name) ?? 0) + 1);
        let l = best.get(kind.name);
        if (!l) best.set(kind.name, (l = []));
        // The nearest few, kept apart from each other.
        if (l.length < PER_KIND * 3) l.push({ inst, d: d2 });
        else {
          let worst = 0;
          for (let i = 1; i < l.length; i++) if (l[i].d > l[worst].d) worst = i;
          if (d2 < l[worst].d) l[worst] = { inst, d: d2 };
        }
      }
    const list: Target[] = [];
    for (const [name, l] of best) {
      l.sort((a, b) => a.d - b.d);
      const kept: ModelInstance[] = [];
      for (const { inst } of l) {
        if (kept.length >= PER_KIND) break;
        if (kept.some((k) => k.position.distanceTo(inst.position) < 25 * METER)) continue;
        kept.push(inst);
      }
      for (const inst of kept)
        list.push({ key: `kind:${copyId(inst)}`, picked: { type: "kind", model: inst.model }, label: name, priority: 0, kind: "kind", box: () => boxOfInstance(inst), range: reach });
    }
    helperTargets = list;
    // The legend: the kinds in view, by group.
    const groups = new Map<string, LegendGroup>();
    for (const [name, count] of counts) {
      const model = best.get(name)![0].inst.model;
      const kind = kindFor(model)!;
      let g = groups.get(kind.group);
      if (!g) groups.set(kind.group, (g = { group: kind.group, name: GROUPS[kind.group] ?? kind.group, kinds: [] }));
      g.kinds.push({ name, model, count });
    }
    const order = Object.keys(GROUPS);
    const legend = [...groups.values()].sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));
    for (const g of legend) g.kinds.sort((a, b) => b.count - a.count);
    const key = legend.map((g) => g.kinds.map((k) => k.name).join(",")).join("|");
    if (key !== legendKey) {
      legendKey = key;
      legendListener(legend);
    }
  };

  // --- Choosing and hovering ------------------------------------------------------------
  let hovered: Target | null = null;
  let chosen: Target | null = null;
  let selectListener: (picked: Picked | null) => void = () => {};
  let current: Target[] = [];
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const local = new THREE.Vector3();
  const dir = new THREE.Vector3();
  /** Where the ray first enters a box, or Infinity. */
  const hitBox = (ray: THREE.Ray, b: Box, grow: number) => {
    const c = Math.cos(b.yaw);
    const s = Math.sin(b.yaw);
    const ox = ray.origin.x - b.x;
    const oz = ray.origin.z - b.z;
    local.set(ox * c - oz * s, ray.origin.y - b.y, ox * s + oz * c);
    dir.set(ray.direction.x * c - ray.direction.z * s, ray.direction.y, ray.direction.x * s + ray.direction.z * c);
    const min = [-b.hw * grow, 0, -b.hd * grow];
    const max = [b.hw * grow, b.h * Math.max(1, grow * 0.9), b.hd * grow];
    const o = [local.x, local.y, local.z];
    const d = [dir.x, dir.y, dir.z];
    let t0 = 0;
    let t1 = Infinity;
    for (let i = 0; i < 3; i++) {
      if (Math.abs(d[i]) < 1e-12) {
        if (o[i] < min[i] || o[i] > max[i]) return Infinity;
        continue;
      }
      let a = (min[i] - o[i]) / d[i];
      let bb = (max[i] - o[i]) / d[i];
      if (a > bb) [a, bb] = [bb, a];
      t0 = Math.max(t0, a);
      t1 = Math.min(t1, bb);
      if (t0 > t1) return Infinity;
    }
    return t0;
  };
  // Only buildings that rise above the point can hide it: a courtyard wall
  // round the temple doesn't hide the temple's top.
  const sight = new THREE.Ray();
  const hiddenBehind = (t: Target, at: THREE.Vector3, d: number) => {
    sight.origin.copy(eye);
    sight.direction.copy(at).sub(eye).normalize();
    for (const o of townTargets) {
      if (o === t || o.flat || o.kind === "person") continue;
      const b = o.box();
      if (b.y + b.h < at.y) continue;
      const hit = hitBox(sight, b, 1);
      if (hit < d - 2 * METER) return true;
    }
    return false;
  };
  const rayAt = (clientX: number, clientY: number) => {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    return raycaster.ray;
  };
  const pickAt = (clientX: number, clientY: number): Target | null => {
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    // A tag on screen first: it is what the eye goes to.
    for (const t of tags) if (t.shown && t.target && x > t.x - t.w / 2 && x < t.x + t.w / 2 && y > t.y - 30 && y < t.y - 4) return t.target;
    ndc.set((x / rect.width) * 2 - 1, -(y / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const ray = raycaster.ray;
    let best: Target | null = null;
    let bestT = Infinity;
    let bestFlat = true;
    const pool = [...townTargets, ...storyTargets(), ...(helper ? helperTargets : [])];
    for (const target of pool) {
      const b = target.box();
      // People are thin: a little room around them makes them easy to tap.
      const t = hitBox(ray, b, target.kind === "person" ? 2 : 1);
      if (t === Infinity) continue;
      // A courtyard or a platform under a building yields to the building on it.
      const flat = !!target.flat || target.picked.type === "landmark" && target.picked.id === "monte-templo";
      if (best && flat && !bestFlat) continue;
      if (t < bestT || (bestFlat && !flat)) {
        best = target;
        bestT = t;
        bestFlat = flat;
      }
    }
    return best;
  };
  let pendingHover: [number, number] | null = null;
  const onMove = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || e.buttons) return;
    pendingHover = [e.clientX, e.clientY];
    ctx.requestRender();
  };
  const onLeave = () => {
    pendingHover = null;
    ctx.ground?.hover(null);
    if (hovered) {
      hovered = null;
      canvas.style.cursor = "";
      ctx.requestRender();
    }
  };
  let down: { x: number; y: number; t: number } | null = null;
  const onDown = (e: PointerEvent) => {
    // The main button only: a right click opens the map's menu (BibleMap.tsx), not a card.
    down = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY, t: performance.now() } : null;
  };
  const onUp = (e: PointerEvent) => {
    if (!down || !e.isPrimary || hidden || today) return;
    if (ctx.tapTaken?.(e)) {
      down = null;
      return;
    }
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    const long = performance.now() - down.t > 600;
    down = null;
    // A drag or a pinch moves the map; only a tap chooses.
    if (moved > 6 || long) return;
    tapAt(e.clientX, e.clientY);
  };
  // What a tap at this point of the screen chooses: a building or person,
  // else what lies on the ground (a territory).
  const peekAt = (clientX: number, clientY: number): Picked | null => {
    const target = pickAt(clientX, clientY);
    return target ? target.picked : (ctx.ground?.pick(rayAt(clientX, clientY)) ?? null);
  };
  const tapAt = (clientX: number, clientY: number): Picked | null => {
    const target = pickAt(clientX, clientY);
    chosen = target;
    const picked = target ? target.picked : (ctx.ground?.pick(rayAt(clientX, clientY)) ?? null);
    ctx.ground?.choose(target ? null : picked);
    selectListener(picked);
    ctx.requestRender();
    return picked;
  };
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerleave", onLeave);
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointerup", onUp);

  // --- Each frame -------------------------------------------------------------------------
  const projected = new THREE.Vector3();
  const anchor = new THREE.Vector3();
  const taken: number[] = [];
  const stats = { ms: 0, gatherMs: 0, candidates: 0, shown: 0 };
  const smooth = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const hideAll = () => {
    for (const t of tags)
      if (t.shown) {
        t.shown = false;
        t.target = null;
        t.el.dataset.on = "0";
      }
    hoverBox.box.visible = chosenBox.box.visible = false;
  };
  const update = () => {
    const start = performance.now();
    if (hidden || today) {
      hideAll();
      return;
    }
    camera.getWorldPosition(eye);
    const w = container.clientWidth;
    const h = container.clientHeight;
    const pixels = h / (2 * Math.tan((camera.fov * Math.PI) / 360));
    const story = storyTargets();
    // The helper's candidates, a few times a second or when the view moved.
    if (helper) {
      const now = performance.now();
      const turned = 1 - Math.abs(lastGatherLook.dot(camera.quaternion)) > 1e-5;
      const view = ctx.viewDistance();
      const moved = eye.distanceTo(lastGatherEye) > Math.max(2 * METER, view * 0.05);
      if (now - gatherAt > 1000 || ((moved || turned) && now - gatherAt > 250)) {
        gatherAt = now;
        lastGatherEye.copy(eye);
        lastGatherLook.copy(camera.quaternion);
        // Around what the camera looks at: further from higher up, but never a whole region.
        const g0 = performance.now();
        gather(THREE.MathUtils.clamp(view * 1.5, 250 * METER, 900 * METER));
        stats.gatherMs = performance.now() - g0;
      }
    }
    if (pendingHover) {
      const target = pickAt(pendingHover[0], pendingHover[1]);
      const onGround = ctx.ground?.hover(target ? null : rayAt(pendingHover[0], pendingHover[1])) ?? false;
      pendingHover = null;
      if (target?.key !== hovered?.key) hovered = target;
      canvas.style.cursor = target || onGround ? "pointer" : "";
    }
    // In a filmed shot only the story's own people are named, not the buildings behind them.
    current = [...(filmed ? [] : townTargets), ...story, ...(helper ? helperTargets : [])];
    // Which tags: the chosen and hovered ones first, then people, then by
    // importance and nearness; none overlapping, at most a handful.
    const scored: { t: Target; x: number; y: number; d: number; fade: number; score: number }[] = [];
    for (const t of current) {
      const b = t.box();
      anchor.set(b.x, b.y + b.h, b.z);
      const d = anchor.distanceTo(eye);
      const pinned = t === chosen || t.key === chosen?.key || t.key === hovered?.key;
      if (!pinned && (d > t.range || (!helper && t.kind === "kind"))) continue;
      // Too small on screen to tell what it is.
      if (!pinned && !t.story && ((Math.max(b.hw, b.hd, b.h / 2) * 2) / Math.max(1e-9, d)) * pixels < (t.kind === "person" ? 5 : 10)) continue;
      projected.copy(anchor).project(camera);
      if (projected.z > 1 || projected.z < -1) continue;
      const x = ((projected.x + 1) / 2) * w;
      const y = ((1 - projected.y) / 2) * h;
      if (x < -40 || x > w + 40 || y < 10 || y > h + 30) continue;
      // Behind a taller building (a gate behind the Antonia): not named.
      if (!pinned && hiddenBehind(t, anchor, d)) continue;
      const fade = pinned ? 1 : 1 - smooth(t.range * 0.7, t.range, d);
      const score = (pinned ? 1000 : 0) + t.priority * 10 - d / t.range;
      scored.push({ t, x, y, d, fade, score });
    }
    scored.sort((a, b) => b.score - a.score);
    stats.candidates = scored.length;
    const limit = helper ? MAX_HELPER_TAGS : MAX_TAGS;
    taken.length = 0;
    let n = 0;
    for (const s of scored) {
      if (n >= limit) break;
      const width = s.t.label.length * 7.4 + 22;
      const box = [s.x - width / 2 - 3, s.y - 30, s.x + width / 2 + 3, s.y - 4];
      let free = true;
      for (let i = 0; i < taken.length; i += 4)
        if (box[0] < taken[i + 2] && box[2] > taken[i] && box[1] < taken[i + 3] && box[3] > taken[i + 1]) {
          free = false;
          break;
        }
      if (!free) continue;
      taken.push(box[0], box[1], box[2], box[3]);
      const tag = tags[n++];
      tag.target = s.t;
      tag.x = s.x;
      tag.y = s.y;
      tag.w = width;
      if (tag.text !== s.t.label) {
        tag.text = s.t.label;
        tag.el.textContent = s.t.label;
      }
      if (tag.kind !== s.t.kind) {
        tag.kind = s.t.kind;
        tag.el.dataset.kind = s.t.kind;
      }
      const state = s.t.key === chosen?.key ? "chosen" : s.t.key === hovered?.key ? "hover" : "";
      if (tag.el.dataset.state !== state) tag.el.dataset.state = state;
      tag.el.style.transform = `translate3d(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px, 0)`;
      tag.el.style.opacity = s.fade.toFixed(2);
      if (!tag.shown) {
        tag.shown = true;
        tag.el.dataset.on = "1";
      }
    }
    for (let i = n; i < tags.length; i++)
      if (tags[i].shown) {
        tags[i].shown = false;
        tags[i].target = null;
        tags[i].el.dataset.on = "0";
      }
    stats.shown = n;
    // The chosen thing may have been rebuilt (a new year): follow it by key.
    if (chosen) chosen = current.find((t) => t.key === chosen!.key) ?? chosen;
    fit(chosenBox, chosen && current.some((t) => t.key === chosen!.key) ? chosen : null);
    fit(hoverBox, hovered && hovered.key !== chosen?.key ? hovered : null);
    stats.ms = performance.now() - start;
  };

  return {
    group,
    setTown,
    setPeople(names: (id: string) => string | undefined) {
      nameOf = names;
      personCache.clear();
      kindCache.clear();
      setTown(townModels, townBlocks);
    },
    setStory(list: ModelInstance[]) {
      storyModels = list;
    },
    setYear(y: number) {
      year = y;
    },
    setToday(on: boolean) {
      today = on;
      ctx.requestRender();
    },
    /** The cinematic mode hides every tag and highlight. */
    setHidden(on: boolean) {
      hidden = on;
      layer.style.display = on ? "none" : "";
      ctx.requestRender();
    },
    /** A story's shots direct the camera: the buildings' names leave the frame until it is given back. */
    setFilmed(on: boolean) {
      filmed = on;
    },
    setHelper(on: boolean) {
      helper = on;
      gatherAt = 0;
      if (!on) {
        helperTargets = [];
        legendKey = "";
        legendListener([]);
      }
      ctx.requestRender();
    },
    onSelect(fn: (picked: Picked | null) => void) {
      selectListener = fn;
    },
    onLegend(fn: (groups: LegendGroup[]) => void) {
      legendListener = fn;
    },
    /** Lets go of the chosen thing (the card was closed). */
    clear() {
      chosen = null;
      ctx.ground?.choose(null);
      ctx.requestRender();
    },
    /** Opens a card for something not picked on screen (a territory's name, a link in a card). */
    select(picked: Picked) {
      chosen = null;
      ctx.ground?.choose(picked);
      selectListener(picked);
      ctx.requestRender();
    },
    update,
    /** What is at a point of the screen, without choosing it (the context menu). */
    peekAt: (clientX: number, clientY: number) => (hidden || today ? null : peekAt(clientX, clientY)),
    /** Chooses what is at a point of the screen, as a tap would (the context menu's «¿Qué es esto?»). */
    tapAt: (clientX: number, clientY: number) => (hidden || today ? null : tapAt(clientX, clientY)),
    /** For ?depurar: choose or hover a target by key ("landmark:antonia"), and the cost. */
    debug: () => ({
      stats,
      keys: () => current.map((t) => t.key),
      select: (key: string) => {
        chosen = current.find((t) => t.key === key) ?? null;
        selectListener(chosen ? chosen.picked : null);
        ctx.requestRender();
        return !!chosen;
      },
      hover: (key: string) => {
        hovered = current.find((t) => t.key === key) ?? null;
        ctx.requestRender();
        return !!hovered;
      },
    }),
    dispose() {
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerleave", onLeave);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointerup", onUp);
      layer.remove();
      unit.dispose();
      edges.dispose();
      glow.dispose();
      for (const m of [...hoverBox.materials, ...chosenBox.materials]) m.dispose();
      ctx.scene.remove(group);
    },
  };
}

export type Inspect = ReturnType<typeof createInspect>;
