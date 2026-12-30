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
// - The highlight is a glow on the thing's own shape (webgpu/pickGlow.ts).
import * as THREE from "three";
import townData from "@/data/towns.json";
import { METER } from "./units";
import { bodyOf } from "./gaze";
import { MODELS, type ModelInstance } from "./models";
import type { Instance } from "./cities";
import { textWidth } from "./labels";
import { runAll } from "./frameWork";
import { GATES, LANDMARKS, MODEL_LANDMARKS, GROUPS, gateKey, kindOf, personOfModel, shortName, siteTowns } from "./landmarks";
import type { GlowRole, GlowThing } from "./webgpu/pickGlow";
import { drawnModels } from "./voyage";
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
  camera: THREE.PerspectiveCamera;
  /** `quiet`: nothing in the scene changed (the pointer moved: what it lights asks by itself). */
  requestRender: (quiet?: boolean) => void;
  project: (lat: number, lon: number) => [number, number];
  /** More copies to look at with the helper on (trees, travellers, boats): asked for only then. */
  extra: () => ModelInstance[][];
  /** The glow on what is picked (webgpu/pickGlow.ts); `same`: it already was. */
  glow?: (role: GlowRole, thing: GlowThing | null, same: boolean) => void;
  /** A great building's own shape in metres, by its block (towns.ts). */
  shapeOf?: (block: Instance) => THREE.BufferGeometry | undefined;
  /** Where people work in the open: kilns, potters' yards, boats (countryside.ts). */
  workplaces?: () => ModelInstance[];
  /** How far the camera is from the point it looks at (world units). */
  viewDistance: () => number;
  /**
   * What lies on the ground itself (territories.ts), asked only where no
   * building or person is: `hover` lights it and says whether there is one,
   * `choose` marks the one whose card is open.
   */
  /** The helper was turned on or off. */
  onHelper?: (on: boolean) => void;
  ground?: {
    pick: (ray: THREE.Ray) => Picked | null;
    hover: (ray: THREE.Ray | null) => boolean;
    choose: (picked: Picked | null) => void;
    /** Whether a territory is on the map in the year shown. */
    has: (id: string) => boolean;
  };
  /** The top of a name of the map (sceneLabels.ts) that a box of the screen would cover, or null. */
  nameOver?: (x0: number, y0: number, x1: number, y1: number) => number | null;
  /** Whether a panel of the page lies over a box of the screen (sceneLabels.ts). */
  underPanel?: (x0: number, y0: number, x1: number, y1: number) => boolean;
  /** Tells the names where a story's people have their tags, as x0, y0, x1, y1 (sceneLabels.ts). */
  makeRoom?: (boxes: number[]) => void;
  /** Whether the step's people are on their ship: they are drawn as the ship alone. */
  aboard?: () => boolean;
  /** A story's shots have the camera, or it is on its way back to the user's view (cinema.ts). */
  cameraTaken?: () => boolean;
  /** The towns of the year are still on their way (setTownSteps comes after). */
  settling?: () => boolean;
};

type Box = { x: number; y: number; z: number; hw: number; h: number; hd: number; yaw: number };
type Target = {
  key: string;
  picked: Picked;
  label: string;
  /** Larger first when tags compete for room; people above buildings. */
  priority: number;
  kind: "landmark" | "gate" | "person" | "work" | "kind";
  /** Where it is now: read from the live object on each frame. */
  box: () => Box;
  /** What glows when it is picked: its model's copy, or its own shape (else its box). */
  inst?: ModelInstance;
  shape?: () => GlowThing["shape"];
  /** The furthest it is tagged from (world units). */
  range: number;
  flat?: boolean;
  /** A story's named person: tagged however small, so the viewer can follow them. */
  story?: boolean;
  /** Can be tapped, but has no tag now (ModelInstance.untagged). */
  untagged?: boolean;
};

type Building = { id: string; name: string; lat: number; lon: number; model?: string; flat?: boolean; from?: number; until?: number; w: number; d: number };
type Era = { id: string; from: number; until: number; buildings: Building[]; water: Building[]; gates: { name: string; lat: number; lon: number }[] };
const TOWNS = [...(townData as unknown as { towns: { id: string; eras: Era[] }[] }).towns, ...siteTowns<Building>()];

// How many tags at once: a few at rest, more with the helper on.
const MAX_TAGS = 12;
const MAX_HELPER_TAGS = 36;
// Labels per kind with the helper on: one or two of each is enough to learn it.
const PER_KIND = 2;
const POOL = MAX_HELPER_TAGS + 8;
// Places of work in the open are named from as far as a small building.
const WORK_RANGE = 400 * METER;
// A tag stands over the far edge of what it names, not over its middle (a
// threshing floor seen from above was half hidden by its own tag), but no
// more than this many pixels up: a temple's courtyard keeps its tag in it.
const EDGE_LIFT = 60;
// 50 km from what a card shows, a near view is of another land.
const FAR_AWAY = 5;
// How far up a tag may go to leave a place's name readable, in rows of tags.
const NAME_ROWS = 3;
// A story's people at one spot have their tags one over the other, each with
// a line down to its own: as many as this (the transfiguration names six).
const STORY_ROWS = 7;
// People aboard a boat, drawn smaller than this (pixels tall): the first of
// them alone is named, over the boat and not on it, until they are nearer.
const SMALL_ABOARD = 60;
const ONE_BOAT = 90;
const CLEAR_OF_BOAT = 26;
// How far a tag stands over what it names (its stem), and off the screen's edges.
const STEM = 6;
const EDGE = 4;
/** The tags' sizes against the layer's own (inspect.module.css): the letters, and the room round them. */
const TAG_FONT: Record<Target["kind"], { size: number; weight: number }> = { landmark: { size: 1, weight: 700 }, person: { size: 1, weight: 700 }, gate: { size: 0.92, weight: 700 }, work: { size: 0.92, weight: 700 }, kind: { size: 0.88, weight: 600 } };
const WORK = new Set(["threshing-floor", "lime-kiln", "potter-yard", "smithy", "tannery", "quarry", "farmstead", "fishing-boat"]);

const boxOfInstance = (inst: ModelInstance): Box => {
  const m = MODELS[inst.model]?.meters ?? [1, 1, 1];
  const k = inst.scale * METER;
  const s = inst.stretch ?? [1, 1, 1];
  return { x: inst.position.x, y: inst.position.y, z: inst.position.z, hw: (m[0] * k * s[0]) / 2, h: m[1] * k * s[1], hd: (m[2] * k * s[2]) / 2, yaw: inst.yaw };
};
const boxOfBlock = (b: Instance): Box => ({ x: b.x, y: b.y, z: b.z, hw: b.w / 2, h: b.h, hd: b.d / 2, yaw: b.yaw });

export function createInspect(ctx: InspectContext) {
  const { container, canvas, camera } = ctx;

  // --- Highlight: the hovered thing and the chosen one glow ---------------------
  const glowing: Record<GlowRole, string | null> = { chosen: null, hover: null };
  const light = (role: GlowRole, target: Target | null) => {
    ctx.glow?.(role, target && { box: target.box(), inst: target.inst, shape: target.shape?.() }, glowing[role] === target?.key);
    glowing[role] = target?.key ?? null;
  };

  // --- The tag layer -------------------------------------------------------------
  const layer = document.createElement("div");
  layer.className = styles.layer;
  container.appendChild(layer);
  type Tag = { el: HTMLDivElement; text: string; kind: string; x: number; y: number; w: number; h: number; stem: string; target: Target | null; shown: boolean };
  const tags: Tag[] = [];
  for (let i = 0; i < POOL; i++) {
    const el = document.createElement("div");
    el.className = styles.tag;
    el.dataset.on = "0";
    // The first are placed lowest: over the lines of those stacked on them.
    el.style.zIndex = String(POOL - i);
    layer.appendChild(el);
    tags.push({ el, text: "", kind: "", x: 0, y: 0, w: 0, h: 0, stem: "", target: null, shown: false });
  }
  // The tags' letters follow the window (inspect.module.css). Measured with a
  // canvas, once a name, so no layout is read per frame.
  let letters = 13;
  let family = "system-ui";
  let sizeOf = "";
  const widths = new Map<string, number>();
  const readSize = (w: number, h: number) => {
    const key = `${w}x${h}`;
    if (key === sizeOf) return;
    sizeOf = key;
    const cs = getComputedStyle(layer);
    letters = parseFloat(cs.fontSize) || 13;
    family = cs.fontFamily;
    widths.clear();
  };
  void document.fonts?.ready.then(() => {
    sizeOf = "";
    ctx.requestRender();
  });
  const widthOf = (t: Target) => {
    const f = TAG_FONT[t.kind];
    const key = `${t.kind}|${t.label}`;
    let width = widths.get(key);
    // Its padding (0.62 em a side) and the coloured edge.
    if (width === undefined) widths.set(key, (width = textWidth(t.label, `${f.weight} ${letters * f.size}px ${family}`, 0) + letters * f.size * 1.24 + 4));
    return width;
  };
  const heightOf = (t: Target) => letters * TAG_FONT[t.kind].size * 1.3 + 4;

  // --- Targets -----------------------------------------------------------------------
  let year = NaN;
  let townTargets: Target[] = [];
  let townModels: ModelInstance[] = [];
  let storyModels: ModelInstance[] = [];
  // The people the story's step names, in its order: their tags go first.
  let storyPeople: string[] = [];
  let helper = false;
  // The names of the people (people.json), given by the page, which has them already.
  let nameOf: (id: string, year?: number, eventId?: string) => string | undefined = () => undefined;
  // The event the story is telling (atlas.mjs), whose people have their name of that moment.
  let storyEvent: string | undefined;
  const isPerson = (id: string) => nameOf(id) !== undefined;
  let hidden = false;
  let filmed = false;
  let today = false;

  const personTarget = (inst: ModelInstance, id: string): Target => ({
    key: `person:${id}`,
    picked: { type: "person", id },
    // As they were called this year (Abrán, not yet Abrahán).
    label: nameOf(id, year, storyEvent) ?? id,
    priority: 20,
    kind: "person",
    box: () => ({ ...boxOfInstance(inst), ...bodyOf(inst) }),
    inst,
    // A story's people are drawn larger from afar: named from as far.
    range: 600 * METER * Math.max(1, inst.scale),
  });

  /** The researched towns' buildings, gates and pools standing this year, matched to what the towns built. */
  let townBlocks: Instance[] = [];
  const CELL = 200 * METER;
  const cellKey = (i: number, j: number) => i * 100003 + j;
  let townGrid = new Map<number, ModelInstance[]>();
  // The copies that can carry a name (gates, one-of-a-kind things, named
  // people, the towns' own modelled buildings), by model.
  let named = new Map<string, ModelInstance[]>();
  const NAMED = new Set(["city-gate", "threshing-floor", ...Object.keys(MODEL_LANDMARKS), ...TOWNS.flatMap((t) => t.eras.flatMap((e) => e.buildings.flatMap((b) => b.model ?? [])))]);
  /**
   * The towns built now, looked through in steps: a year holds over 400,000
   * copies, 40-100 ms of a phone's in one go. The old towns keep their names
   * until the last step.
   */
  function* setTownSteps(models: ModelInstance[], blocks: Instance[]): Generator<unknown, void, undefined> {
    // Every town's copies in cells, so the helper only looks near the camera
    // (the whole map holds tens of thousands of them).
    const grid = new Map<number, ModelInstance[]>();
    const byModel = new Map<string, ModelInstance[] | null>();
    // Copies come by town: most fall in the cell of the one before.
    const names = nameOf;
    let lastKey = NaN;
    let cell: ModelInstance[] = [];
    for (let i = 0; i < models.length; i++) {
      if (i % 8192 === 8191) yield "inspect";
      const m = models[i];
      const key = cellKey(Math.floor(m.position.x / CELL), Math.floor(m.position.z / CELL));
      if (key !== lastKey) {
        lastKey = key;
        const l = grid.get(key);
        if (l) cell = l;
        else grid.set(key, (cell = []));
      }
      cell.push(m);
      let own = byModel.get(m.model);
      if (own === undefined) byModel.set(m.model, (own = NAMED.has(m.model) || personOf(m.model) ? [] : null));
      own?.push(m);
    }
    yield "inspect";
    // The page gave the people's names meanwhile: who is named has changed.
    if (nameOf !== names) return yield* setTownSteps(models, blocks);
    townModels = models;
    townBlocks = blocks;
    townGrid = grid;
    named = new Map([...byModel].filter((e): e is [string, ModelInstance[]] => !!e[1]));
    setTargets();
  }
  /** The names of the year's towns, from the copies kept in `named`. */
  const setTargets = () => {
    const blocks = townBlocks;
    const byModel = named;
    const list: Target[] = [];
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
        let copy: ModelInstance | undefined;
        let shape: Target["shape"];
        if (b.model) {
          const inst = byModel.get(b.model)?.find((m) => near(m.position.x, m.position.z, x, z, 1e-7));
          if (inst) {
            copy = inst;
            box = () => boxOfInstance(inst);
          }
        } else if ("water" in b) {
          const block = blocks.find((k) => !k.monument && near(k.x, k.z, x, z, 1e-7));
          if (block) box = () => boxOfBlock(block);
        } else {
          const block = monuments.get(b.id);
          if (block) {
            box = () => boxOfBlock(block);
            shape = () => {
              const geometry = ctx.shapeOf?.(block);
              return geometry && { geometry, scale: METER };
            };
          }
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
          inst: copy,
          shape,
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
          inst,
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
        list.push({ key: `landmark:${id}`, picked: { type: "landmark", id, name: info.tag }, label: info.tag, priority: info.priority, kind: "landmark", box: () => boxOfInstance(inst), inst, range: (150 + 60 * info.priority) * METER });
      }
    for (const [model, insts] of byModel) {
      const id = personOf(model);
      if (id) for (const inst of insts) list.push(personTarget(inst, id));
    }
    floors = byModel.get("threshing-floor") ?? [];
    townTargets = list;
    gatherAt = 0;
    ctx.requestRender();
  };

  // --- Places of work in the open country ----------------------------------------------
  // The towns' threshing floors, and what the countryside puts out: named
  // like a building, the nearest few of each.
  let floors: ModelInstance[] = [];
  const workTargets = (): Target[] => {
    const list: Target[] = [];
    const near = new Map<string, { inst: ModelInstance; d: number }[]>();
    for (const insts of [floors, ctx.workplaces?.() ?? []])
      for (const inst of insts) {
        const d = inst.position.distanceTo(eye);
        if (d > WORK_RANGE || inst.visible === false) continue;
        const l = near.get(inst.model);
        if (l) l.push({ inst, d });
        else near.set(inst.model, [{ inst, d }]);
      }
    for (const [model, l] of near) {
      const kind = kindOf(model);
      if (!kind) continue;
      l.sort((a, b) => a.d - b.d);
      for (const { inst } of l.slice(0, PER_KIND))
        list.push({ key: `work:${copyId(inst)}`, picked: { type: "kind", model }, label: kind.name, priority: 2, kind: "work", box: () => boxOfInstance(inst), inst, range: WORK_RANGE });
    }
    return list;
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
    const add = (inst: ModelInstance, id: string) => {
      seen.add(id);
      const named = storyPeople.indexOf(id);
      // Followed from afar in a story, like the place names. Those the step
      // names come before the rest, whoever stands nearer.
      const target = personTarget(inst, id);
      list.push({ ...target, priority: target.priority + (named < 0 ? 0 : Math.max(1, 20 - named)), story: true, untagged: inst.untagged, range: 2500 * METER * Math.max(1, inst.scale) });
    };
    for (const inst of storyModels) {
      const role = inst.partyIndex === undefined ? undefined : storyPeople[inst.partyIndex];
      const id = role && isPerson(role) ? role : personOf(inst.model);
      // One not on stage yet, or gone from it, has no name over an empty place.
      if (!id || seen.has(id) || inst.visible === false) continue;
      add(inst, id);
    }
    // A voyage draws the ship and nobody on it: its travellers are named over it.
    const ship = ctx.aboard?.() ? storyModels.find((m) => m.model === "merchant-ship" && m.visible !== false) : undefined;
    if (ship) for (const id of storyPeople) if (!seen.has(id) && isPerson(id)) add(ship, id);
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
  // How far from the camera things are named.
  let helperReach = 0;
  /** The copies that may be within reach: the story's, the country's, and the town cells around (one more, for walkers that left theirs). */
  const helperLists = (reach: number) => {
    const lists: ModelInstance[][] = [storyModels, ...ctx.extra()];
    const n = Math.ceil(reach / CELL) + 1;
    const ci = Math.floor(eye.x / CELL);
    const cj = Math.floor(eye.z / CELL);
    for (let i = ci - n; i <= ci + n; i++)
      for (let j = cj - n; j <= cj + n; j++) {
        const l = townGrid.get(cellKey(i, j));
        if (l) lists.push(l);
      }
    return lists;
  };
  const kindTarget = (inst: ModelInstance, range: number): Target => ({ key: `kind:${copyId(inst)}`, picked: { type: "kind", model: inst.model }, label: kindFor(inst.model)!.name, priority: 0, kind: "kind", box: () => boxOfInstance(inst), inst, range });
  const gather = (reach: number) => {
    helperReach = reach;
    camera.updateMatrixWorld();
    projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(projScreen);
    const reach2 = reach * reach;
    const best = new Map<string, { inst: ModelInstance; d: number }[]>();
    const counts = new Map<string, number>();
    const lists = helperLists(reach);
    for (const list of lists)
      for (const inst of list) {
        if (inst.visible === false || inst.partyIndex !== undefined) continue;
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
    for (const l of best.values()) {
      // Named already, helper or not (workTargets).
      if (WORK.has(l[0].inst.model)) continue;
      l.sort((a, b) => a.d - b.d);
      const kept: ModelInstance[] = [];
      for (const { inst } of l) {
        if (kept.length >= PER_KIND) break;
        if (kept.some((k) => k.position.distanceTo(inst.position) < 25 * METER)) continue;
        kept.push(inst);
      }
      for (const inst of kept)
        list.push(kindTarget(inst, reach));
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
  // What the open card shows: with no target when it was opened from the
  // legend, a link or a territory.
  let open: Picked | null = null;
  let selectListener: (picked: Picked | null) => void = () => {};
  let current: Target[] = [];
  // --- A card closes when what it shows leaves the map ------------------------------------
  // Asked when the year or the story's people change, never for the camera:
  // the host may look around with a card open.
  let leaveTimer = 0;
  /** The same copy, or the one in its place in a town built again. */
  const copyNow = (inst: ModelInstance) => {
    let again: ModelInstance | null = null;
    for (const list of [townModels, storyModels, ...ctx.extra(), ctx.workplaces?.() ?? []])
      for (const m of list) {
        if (m === inst) return inst;
        if (m.model === inst.model && m.position.distanceToSquared(inst.position) < METER * METER) again = m;
      }
    return again;
  };
  const stillThere = (picked: Picked): boolean => {
    if (picked.type === "territory") return ctx.ground?.has(picked.id) ?? true;
    if (picked.type === "landmark") return townTargets.some((t) => t.key === `landmark:${picked.id}`);
    if (picked.type === "gate") return townTargets.some((t) => t.key === `gate:${picked.key}`);
    if (picked.type === "person") return [...townTargets, ...storyTargets()].some((t) => t.key === `person:${picked.id}`);
    if (chosen?.inst) {
      const inst = copyNow(chosen.inst);
      if (inst && inst !== chosen.inst) chosen = kindFor(inst.model) ? kindTarget(inst, chosen.range) : chosen;
      return !!inst;
    }
    // A kind from the legend («En esta vista»): one of them still near.
    const name = kindOf(picked.model)?.name;
    return helperLists(helperReach).some((l) => l.some((m) => m.position.distanceTo(eye) < helperReach && kindFor(m.model)?.name === name));
  };
  /** The view has flown to another land: what the card shows is far behind, though its town may still stand. */
  const leftBehind = () => {
    const at = chosen?.box();
    // A wide view (a story's) stands far from what it looks at.
    return !!at && Math.hypot(at.x - eye.x, at.z - eye.z) > Math.max(FAR_AWAY, 2 * ctx.viewDistance());
  };
  const checkOpen = () => {
    leaveTimer = 0;
    if (!open) return;
    const behind = leftBehind();
    // A territory's years are known at once, and the rest once the year's towns stand (many seconds on a slow PC).
    if (!behind && open.type !== "territory" && ctx.settling?.()) return void (leaveTimer = window.setTimeout(checkOpen, 300));
    if (!behind && stillThere(open)) return;
    chosen = open = null;
    ctx.ground?.choose(null);
    selectListener(null);
    ctx.requestRender();
  };
  const checkSoon = () => {
    clearTimeout(leaveTimer);
    // From the legend it depends on what is in view: once the camera has flown there.
    if (open) leaveTimer = window.setTimeout(checkOpen, open.type === "territory" ? 0 : open.type === "kind" && !chosen ? 3000 : 600);
  };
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
  const copyUnder = (ray: THREE.Ray): Target | null => {
    let best: ModelInstance | null = null;
    let bestT = helperReach;
    for (const list of helperLists(helperReach))
      for (const inst of list) {
        if (inst.visible === false || !MODELS[inst.model]) continue;
        // Near the ray first: the boxes only of those it may cross.
        const m = MODELS[inst.model].meters;
        const st = inst.stretch;
        const r = Math.max(m[0], m[1], m[2]) * inst.scale * METER * (st ? Math.max(st[0], st[1], st[2]) : 1);
        local.copy(inst.position).sub(ray.origin);
        const along = local.dot(ray.direction);
        if (along < -r || along - r > bestT || local.lengthSq() - along * along > r * r) continue;
        if (!kindFor(inst.model)) continue;
        const t = hitBox(ray, boxOfInstance(inst), 1);
        if (t < bestT) {
          bestT = t;
          best = inst;
        }
      }
    return best && kindTarget(best, helperReach);
  };
  const pickAt = (clientX: number, clientY: number): Target | null => {
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    // A tag on screen first: it is what the eye goes to.
    for (const t of tags) if (t.shown && t.target && x > t.x - t.w / 2 && x < t.x + t.w / 2 && y > t.y - STEM - t.h - 2 && y < t.y - STEM + 2) return t.target;
    ndc.set((x / rect.width) * 2 - 1, -(y / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const ray = raycaster.ray;
    let best: Target | null = null;
    let bestT = Infinity;
    let bestFlat = true;
    const pool = [...townTargets, ...storyTargets(), ...workTargets(), ...(helper ? helperTargets : [])];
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
    // «¿Qué es esto?»: any copy with a name of its kind, not only the few
    // labelled, so a tap on a house is never taken for the land it stands on.
    return best ?? (helper ? copyUnder(ray) : null);
  };
  let pendingHover: [number, number] | null = null;
  const onMove = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || e.buttons) return;
    pendingHover = [e.clientX, e.clientY];
    ctx.requestRender(true);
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
  /** A press; `at`: what was under it, read then when the camera wasn't going to stay. */
  let down: { x: number; y: number; t: number; at?: Choice } | null = null;
  const onDown = (e: PointerEvent) => {
    // The main button only: a right click opens the map's menu (BibleMap.tsx), not a card.
    down = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY, t: performance.now() } : null;
    // Touching a filmed shot gives the camera back (cinema.ts), and it flies
    // off at once: by the time a finger lifts, a tenth of a second later, the
    // person it touched is kilometres away and nothing of theirs opened.
    if (down && !hidden && !today && ctx.cameraTaken?.()) down.at = choiceAt(e.clientX, e.clientY);
  };
  // A finger's tap is followed by a click of the browser's own, on whatever is
  // there by then: a card that came up under the finger took it, and where its
  // «Cerrar» fell there it closed as it opened (on a phone, low on the right).
  let opened = false;
  const onTouchEnd = (e: TouchEvent) => {
    if (opened && e.cancelable) e.preventDefault();
    opened = false;
  };
  const onUp = (e: PointerEvent) => {
    opened = false;
    if (!down || !e.isPrimary || hidden || today) return;
    if (ctx.tapTaken?.(e)) {
      down = null;
      opened = true;
      return;
    }
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    const long = performance.now() - down.t > 600;
    const at = down.at;
    down = null;
    // A drag or a pinch moves the map; only a tap chooses.
    if (moved > 6 || long) return;
    opened = !!choose(at ?? choiceAt(e.clientX, e.clientY));
  };
  // What a tap at this point of the screen chooses: a building or person,
  // else what lies on the ground (a territory).
  type Choice = { target: Target | null; picked: Picked | null };
  const choiceAt = (clientX: number, clientY: number): Choice => {
    const target = pickAt(clientX, clientY);
    return { target, picked: target ? target.picked : (ctx.ground?.pick(rayAt(clientX, clientY)) ?? null) };
  };
  const choose = ({ target, picked }: Choice): Picked | null => {
    chosen = target;
    open = picked;
    ctx.ground?.choose(target ? null : picked);
    selectListener(picked);
    ctx.requestRender();
    return picked;
  };
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerleave", onLeave);
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("touchend", onTouchEnd, { passive: false });

  // --- Each frame -------------------------------------------------------------------------
  const projected = new THREE.Vector3();
  const anchor = new THREE.Vector3();
  const taken: number[] = [];
  /** The boxes of the story people's tags and their lines, this frame. */
  const room: number[] = [];
  /** Where in `taken` a tag that this box would cover is, or -1. */
  const takenOver = (box: number[]) => {
    for (let i = 0; i < taken.length; i += 4) if (box[0] < taken[i + 2] && box[2] > taken[i] && box[1] < taken[i + 3] && box[3] > taken[i + 1]) return i;
    return -1;
  };
  const stats = { ms: 0, gatherMs: 0, candidates: 0, shown: 0 };
  const smooth = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const hideAll = () => {
    ctx.makeRoom?.([]);
    for (const t of tags)
      if (t.shown) {
        t.shown = false;
        t.target = null;
        t.el.dataset.on = "0";
      }
    light("hover", null);
    light("chosen", null);
  };
  const update = () => {
    const start = performance.now();
    if (hidden || today) {
      hideAll();
      return;
    }
    camera.getWorldPosition(eye);
    if (open && leftBehind()) checkOpen();
    const w = container.clientWidth;
    const h = container.clientHeight;
    readSize(w, h);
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
    // In a filmed shot only the story's own people are named, not the buildings or workplaces behind them.
    current = [...(filmed ? [] : townTargets), ...story, ...(filmed ? [] : workTargets()), ...(helper ? helperTargets : [])];
    // A copy picked that isn't among the labelled few keeps its tag and glow.
    for (const t of [chosen, hovered]) if (helper && t?.kind === "kind" && !current.some((c) => c.key === t.key)) current.push(t);
    // Which tags: the chosen and hovered ones first, then people, then by
    // importance and nearness; none overlapping, at most a handful.
    const scored: { t: Target; x: number; y: number; d: number; fade: number; score: number; small: boolean }[] = [];
    for (const t of current) {
      if (t.untagged) continue;
      const b = t.box();
      anchor.set(b.x, b.y + b.h, b.z);
      const d = anchor.distanceTo(eye);
      const pinned = t === chosen || t.key === chosen?.key || t.key === hovered?.key;
      if (!pinned && (d > t.range || (!helper && t.kind === "kind"))) continue;
      // Keep the wide view of the ark clear. The family can still be
      // picked from afar, and Noé remains the point of reference.
      if (!pinned && !helper && t.inst?.partyIndex && (b.h / Math.max(1e-9, d)) * pixels < 24) continue;
      // Too small on screen to tell what it is.
      if (!pinned && !t.story && ((Math.max(b.hw, b.hd, b.h / 2) * 2) / Math.max(1e-9, d)) * pixels < (t.kind === "person" ? 5 : 10)) continue;
      projected.copy(anchor).project(camera);
      if (projected.z > 1 || projected.z < -1) continue;
      const x = ((projected.x + 1) / 2) * w;
      let y = ((1 - projected.y) / 2) * h;
      if (x < -40 || x > w + 40 || y < 10 || y > h + 30) continue;
      // Behind a taller building (a gate behind the Antonia): not named.
      if (!pinned && hiddenBehind(t, anchor, d)) continue;
      // Over its highest edge on the screen. People are thin: over their head.
      if (t.kind !== "person") {
        const c = Math.cos(b.yaw);
        const s = Math.sin(b.yaw);
        let top = y;
        for (let i = 0; i < 4; i++) {
          const lx = i & 1 ? b.hw : -b.hw;
          const lz = i & 2 ? b.hd : -b.hd;
          projected.set(b.x + lx * c + lz * s, b.y + b.h, b.z - lx * s + lz * c).project(camera);
          if (projected.z < 1 && projected.z > -1) top = Math.min(top, ((1 - projected.y) / 2) * h);
        }
        y = Math.max(top, y - EDGE_LIFT);
      }
      const fade = pinned ? 1 : 1 - smooth(t.range * 0.7, t.range, d);
      const score = (pinned ? 1000 : 0) + t.priority * 10 - d / t.range;
      // Aboard, and small: the names of all of them hid the boat.
      const small = !pinned && !!t.story && !!t.inst?.ride && (b.h / Math.max(1e-9, d)) * pixels < SMALL_ABOARD;
      scored.push({ t, x, y, d, fade, score, small });
    }
    scored.sort((a, b) => b.score - a.score);
    stats.candidates = scored.length;
    const limit = helper ? MAX_HELPER_TAGS : MAX_TAGS;
    taken.length = room.length = 0;
    let n = 0;
    const alone: number[] = [];
    for (const s of scored) {
      if (n >= limit) break;
      if (s.small && alone.some((x) => Math.abs(x - s.x) < ONE_BOAT)) continue;
      const width = widthOf(s.t);
      const height = heightOf(s.t);
      // Moved in from the edge of the screen, to be read whole.
      const x = Math.max(EDGE + width / 2, Math.min(w - EDGE - width / 2, s.x));
      const from = s.y;
      const box = [x - width / 2 - 3, 0, x + width / 2 + 3, 0];
      const stand = (y: number) => {
        s.y = y;
        box[1] = y - STEM - height - 2;
        box[3] = y - STEM + 2;
      };
      stand(s.small ? s.y - CLEAR_OF_BOAT : s.y);
      // The map's names keep their spot (a town's name is fixed to its dot);
      // a tag in the way goes up over them, or leaves if that is too far. What
      // was tapped stays even so, and a story's people side by side have their
      // tags one over the other.
      if (ctx.nameOver) {
        // When the family is filing out of the ark a seven-row stack
        // covers half the shot. Keep short stems in the wide shots.
        // The helper and a tap still name anyone in the group.
        const family = s.t.inst?.partyIndex !== undefined && !helper && s.score < 1000;
        const rows = family && (s.t.box().h / Math.max(1e-9, s.d)) * pixels < SMALL_ABOARD ? 2 : s.t.story ? STORY_ROWS : NAME_ROWS;
        for (let i = 0; i <= rows; i++) {
          let top = ctx.nameOver(box[0], box[1], box[2], box[3]);
          if (top === null && s.t.story) {
            const j = takenOver(box);
            if (j >= 0) top = taken[j + 1];
          }
          if (top === null) break;
          stand(top + STEM - 3);
        }
        if (from - s.y > rows * (height + 6)) {
          if (family || (s.score < 1000 && !s.t.story)) continue;
          stand(from);
        }
      }
      if (takenOver(box) >= 0) continue;
      // Half under a panel it can't be read; what was tapped keeps its tag.
      if (s.score < 1000 && (box[1] < 0 || ctx.underPanel?.(box[0], box[1], box[2], box[3]))) continue;
      taken.push(box[0], box[1], box[2], box[3]);
      if (s.t.story) {
        room.push(box[0], box[1], box[2], box[3]);
        if (from - box[3] > 4) room.push(s.x - 4, box[3], s.x + 4, from);
      }
      if (s.small) alone.push(s.x);
      const tag = tags[n++];
      tag.target = s.t;
      tag.x = x;
      tag.y = s.y;
      tag.w = width;
      tag.h = height;
      // The line down to what it names, from wherever the tag had to go.
      const stem = `${Math.round(from - s.y + STEM)}|${Math.round(Math.max(-width / 2 + 8, Math.min(width / 2 - 8, s.x - x)))}`;
      if (tag.stem !== stem) {
        tag.stem = stem;
        const [long, aside] = stem.split("|");
        tag.el.style.setProperty("--stem", `${long}px`);
        tag.el.style.setProperty("--aside", `${aside}px`);
      }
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
      tag.el.style.transform = `translate3d(${x.toFixed(1)}px, ${s.y.toFixed(1)}px, 0)`;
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
    ctx.makeRoom?.(room);
    stats.shown = n;
    // The chosen thing may have been rebuilt (a new year): follow it by key.
    if (chosen) chosen = current.find((t) => t.key === chosen!.key) ?? chosen;
    light("chosen", chosen && current.some((t) => t.key === chosen!.key) ? chosen : null);
    // What the pointer rests on may be gone with its year (the pointer still,
    // the year changed by a key or by Play): its glow stood on over the new
    // town, in the shape of a building no longer there.
    // (Among all that a pointer can land on, as pickAt has it: in a filmed shot `current` leaves the buildings out.)
    if (hovered && hovered.kind !== "kind" && ![...townTargets, ...story, ...workTargets(), ...(helper ? helperTargets : [])].some((t) => t.key === hovered!.key)) hovered = null;
    light("hover", hovered && hovered.key !== chosen?.key ? hovered : null);
    stats.ms = performance.now() - start;
  };

  return {
    setTownSteps,
    setPeople(names: (id: string, year?: number, eventId?: string) => string | undefined) {
      nameOf = names;
      personCache.clear();
      kindCache.clear();
      runAll(setTownSteps(townModels, townBlocks));
    },
    setStory(list: ModelInstance[]) {
      storyModels = list;
      // Those drawn (scene.ts nameStory): what is made in code waits for its hull.
      drawnModels.names ??= new Set();
      for (const o of list) drawnModels.names.add(o.model);
      if (open?.type === "person") checkSoon();
    },
    /** The people the step playing names (journeys.json), the most important first. */
    setStoryPeople(ids: string[], event?: string) {
      storyPeople = ids;
      storyEvent = event;
    },
    setYear(y: number) {
      if (y === year) return;
      year = y;
      checkSoon();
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
      ctx.onHelper?.(on);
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
      chosen = open = null;
      ctx.ground?.choose(null);
      ctx.requestRender();
    },
    /** Opens a card for something not picked on screen (a territory's name, a link in a card). */
    select(picked: Picked) {
      chosen = null;
      open = picked;
      ctx.ground?.choose(picked);
      selectListener(picked);
      ctx.requestRender();
    },
    update,
    /** Where the thing picked on the map stands, if its card is open. */
    chosenAt(into: THREE.Vector3) {
      const b = chosen?.box();
      return b ? into.set(b.x, b.y + b.h / 2, b.z) : null;
    },
    /**
     * Whether a tag, a person or a building near enough to be named is right
     * at a point of the screen: a finger's tap there is for it, not for the
     * place whose dot is close by (sceneLabels.ts). From further away a
     * building is a few pixels that nobody aimed at.
     */
    standsAt(clientX: number, clientY: number) {
      if (hidden || today) return false;
      const target = pickAt(clientX, clientY);
      if (!target) return false;
      const b = target.box();
      return camera.position.distanceTo(anchor.set(b.x, b.y, b.z)) <= target.range;
    },
    /** What is at a point of the screen, without choosing it (the context menu). */
    peekAt: (clientX: number, clientY: number) => (hidden || today ? null : choiceAt(clientX, clientY).picked),
    /** Chooses what is at a point of the screen, as a tap would (the context menu's «¿Qué es esto?»). */
    tapAt: (clientX: number, clientY: number) => (hidden || today ? null : choose(choiceAt(clientX, clientY))),
    /** For ?depurar: choose or hover a target by key ("landmark:antonia"), and the cost. */
    debug: () => ({
      stats,
      keys: () => current.map((t) => t.key),
      select: (key: string) => {
        chosen = current.find((t) => t.key === key) ?? null;
        open = chosen ? chosen.picked : null;
        selectListener(open);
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
      clearTimeout(leaveTimer);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerleave", onLeave);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("touchend", onTouchEnd);
      layer.remove();
    },
  };
}

export type Inspect = ReturnType<typeof createInspect>;
