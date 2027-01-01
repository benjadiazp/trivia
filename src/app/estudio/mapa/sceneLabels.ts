// The names on the map (scene.ts): places, seas and lands, today's names and
// the territories', drawn by the GPU in one layer (labels.ts). Which to show
// is chosen after each frame, the most important first where they don't
// overlap; their buttons stay in the page out of sight, for screen readers.
// Hover and taps on them are picked here before the map's own picking.
import * as THREE from "three";
import { LabelAnchor, createScreenGrid, type Sprite, type createLabelLayer } from "./labels";
import { existsAt, features, type Place } from "./atlas.mjs";
import styles from "./map.module.css";
import modern from "@/data/modern.json";
import { TERRITORIES, TERRITORY_LABELS, shownAt } from "./territories";
import { createLabelLooks } from "./labelLooks";
import type { MarkerState } from "./sceneApi";
import type { MapFrame } from "./terrain";

export type SceneLabelsDeps = {
  container: HTMLElement;
  canvas: HTMLCanvasElement;
  camera: THREE.PerspectiveCamera;
  controls: { target: THREE.Vector3 };
  labels: ReturnType<typeof createLabelLayer>;
  /** Where the names' buttons go (out of sight). */
  labelList: HTMLElement;
  places: Place[];
  importance: Map<string, number>;
  project: (lat: number, lon: number) => THREE.Vector2;
  groundY: (lat: number, lon: number) => number;
  frame: MapFrame;
  isDisposed: () => boolean;
  requestRender: () => void;
  /** A place's name or dot was tapped. */
  pick: (id: string) => void;
  /** A territory's name was tapped (with "Territorios" on). */
  selectTerritory: (id: string) => void;
  /** The name of the territory at a point of the scene, if one is drawn there. */
  territoryAt: (x: number, z: number) => string | null;
  /** Whether a point of the scene is sea, a lake or a river. */
  isWater: (x: number, z: number) => boolean;
  /** A journey's name on its line was tapped. */
  selectRoute: (id: string) => void;
  /** Whether a person, a tag or a building stands right at a point of the page (inspect.ts): it comes before a place's dot a finger only came near to. */
  standsAt: (clientX: number, clientY: number) => boolean;
  /** A story's shots have the camera, or it is on its way back to the user's view (cinema.ts). */
  cameraTaken: () => boolean;
};

/** A journey's line on the map, for its name: the segments' ends (x, y, z twice each), as they stand now. */
export type RouteName = { id: string; name: string; color: string; recent: number; ends: () => ArrayLike<number> };

/**
 * About how wide each land is (km) and how long each river is: named by
 * default while it fills a good part of the view, as the towns' names are.
 */
const LAND_KM: Record<string, number> = { empire: 600, kingdom: 90, province: 70, tribe: 35, people: 35 };
const FEATURE_KM: Record<string, number> = { mesopotamia: 600, libano: 120, galilea: 60, "samaria-region": 60, judea: 80, canaan: 200, jordan: 110, nilo: 900, eufrates: 700, tigris: 600 };
/** More points of the great rivers their name can stand at (lat, lon): one is in view wherever the river crosses it. */
const RIVER_SPOTS: Record<string, [number, number][]> = {
  jordan: [[32.5, 35.56], [32.1, 35.53], [31.9, 35.55]],
  nilo: [[28.1, 30.76], [25.7, 32.64], [24.98, 32.87]],
  eufrates: [[36.83, 38.02], [35.95, 39.02], [33.64, 42.82], [32.54, 44.42]],
  tigris: [[36.35, 43.13], [33.3, 44.4], [32.5, 45.82]],
};
/**
 * Better points for a land's name than the one the JW map prints it at, best
 * first. Judea's is by its north edge, so at 30 E.C. its name stood nearer
 * Sicar, in Samaria, than Jerusalén: here the hills by Belén, the desert's
 * edge, the low hills, and the wilderness over En-Guedí.
 */
const LAND_SPOTS: Record<string, [number, number][]> = {
  Judea: [[31.66, 35.1], [31.66, 35.34], [31.85, 34.95], [31.55, 35.27]],
};

export function createSceneLabels(deps: SceneLabelsDeps) {
  const { container, canvas, camera, controls, labels, labelList, places, importance, project, groundY, requestRender } = deps;
  const { x0, z0, perLat, perLon } = deps.frame;
  const { pillSpec, dotSpec, textSpec, modernSpec, routeSpec, spanLook, DOT_SCALE, unit, dotUnit, ...looks } = createLabelLooks(container);
  const groundXZ = (x: number, z: number) => groundY((z - z0) / perLat, (x - x0) / perLon);
  // --- Places ------------------------------------------------------------------
  // Places are kept on the ground, so the camera frames the town itself.
  // Their names float above it by an amount that follows the zoom: high
  // enough to clear the hills from afar, only metres up close (a fixed
  // 500 m left the camera circling a point in the air above the town).
  const placePosition = new Map<string, THREE.Vector3>();
  let labelLift = 0.05;
  /** Where the name stands instead, of a place whose town is drawn beside its point (`standOver`). */
  const besides = new Map<string, [number, number]>();
  /** `x`, `y`: where it falls on the screen in this placing; `below`: its name stands under its dot; `covered`: under another's name; `rank`: its place in the order; `keeper`: one of the first in view. */
  type Marker = { id: string; object: LabelAnchor; alpha: number; dotAlpha: number; x: number; y: number; onScreen: boolean; covered: boolean; rank: number; keeper: boolean; thin: boolean; below: boolean; dx: number; label: HTMLElement; width: number; name: string; importance: number; state: MarkerState; region: boolean };
  // Something the names show changed (placeLabels then places them again).
  let labelsDirty = true;
  const markers = new Map<string, Marker>();
  for (const place of places) {
    const p = project(place.lat, place.lon);
    const position = new THREE.Vector3(p.x, groundY(place.lat, place.lon), p.y);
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
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      deps.pick(place.id);
    });
    const object = new LabelAnchor(el);
    object.position.copy(position).setY(position.y + labelLift);
    labelList.append(el);
    markers.set(place.id, { id: place.id, object, label, alpha: 0, dotAlpha: 0, x: 0, y: 0, onScreen: false, covered: false, rank: 0, keeper: false, thin: false, below: false, dx: 0, width: 0, name: place.name, importance: importance.get(place.id) ?? 0, state: "idle", region: place.kind === "region" });
  }

  // Seas, rivers, deserts and lands: quieter names, no marker, and only where
  // no city's name already is.
  type FeatureLabel = { object: LabelAnchor; alpha: number; width: number; feature: (typeof features)[number]; spots: THREE.Vector3[]; spot: number };
  const featureLabels: FeatureLabel[] = features.map((feature) => {
    const el = document.createElement("span");
    el.className = styles.feature;
    el.dataset.kind = feature.kind;
    el.dataset.label = "0";
    el.textContent = feature.name;
    const p = project(feature.lat, feature.lon);
    const object = new LabelAnchor(el);
    object.position.set(p.x, Math.max(0, groundY(feature.lat, feature.lon)) + labelLift, p.y);
    labelList.append(el);
    const spots = (RIVER_SPOTS[feature.id] ?? []).map(([lat, lon]) => {
      const q = project(lat, lon);
      return new THREE.Vector3(q.x, Math.max(0, groundY(lat, lon)) + labelLift, q.y);
    });
    return { object, alpha: 0, width: 0, feature, spots: [object.position, ...spots], spot: 0 };
  });
  // Today ("Hoy"): the countries, cities and landmarks of now, in place of
  // the Bible's. Shown only in that mode.
  type ModernLabel = { object: LabelAnchor; alpha: number; width: number; name: string; rank: number; at: [number, number] };
  const MODERN_RANK: Record<string, number> = { country: 6, capital: 5, territory: 4, sea: 4, city: 3, landmark: 3, lake: 2, town: 1 };
  const modernLabels: ModernLabel[] = modern.map((m) => {
    const el = document.createElement("span");
    el.className = styles.modern;
    el.dataset.kind = m.kind;
    el.dataset.label = "0";
    const text = document.createElement("span");
    text.textContent = m.name;
    el.append(text);
    const p = project(m.lat, m.lon);
    const object = new LabelAnchor(el);
    object.position.set(p.x, Math.max(0, groundY(m.lat, m.lon)) + labelLift, p.y);
    object.visible = false;
    labelList.append(el);
    return { object, alpha: 0, width: 0, name: m.name, rank: MODERN_RANK[m.kind] ?? 0, at: [m.lat, m.lon] as [number, number] };
  });

  // The names of the nations, kingdoms, tribes and provinces of each era
  // (territories.ts), and the peoples the maps name without a border. With
  // "Territorios" on, a territory's name opens its card too.
  let territoriesOn = false;
  // A story is on the map: the places it has been to come before the territories' names.
  let storyOpen = false;
  const borderLabels = [
    ...TERRITORIES.filter((t) => t.labelAt).map((t) => ({ name: t.name.replace(/ \(.*\)$/, ""), at: t.labelAt as number[], kind: t.kind, from: t.from, until: t.until, id: t.id as string | null })),
    ...TERRITORY_LABELS.map((l) => ({ name: l.name, at: l.at, kind: l.kind, from: l.from, until: l.until, id: null as string | null })),
  ].map((l) => {
    const el = document.createElement("span");
    el.className = styles.feature;
    el.dataset.kind = "nation";
    el.dataset.label = "0";
    el.textContent = l.name;
    const id = l.id;
    if (id)
      el.addEventListener("click", (e) => {
        if (!territoriesOn) return;
        e.stopPropagation();
        deps.selectTerritory(id);
      });
    const p = project(l.at[0], l.at[1]);
    const object = new LabelAnchor(el);
    object.position.set(p.x, Math.max(0, groundY(l.at[0], l.at[1])) + labelLift, p.y);
    object.visible = false;
    labelList.append(el);
    // Empires named first, then kingdoms, provinces, tribes, peoples.
    const rank = { empire: 6, kingdom: 5, province: 5, tribe: 4, people: 4 }[l.kind] ?? 4;
    // Drawn by the maps as one land, named by its parts too («Iturea y
    // Traconítide»): with the parts' own names on the map it says nothing new.
    const parts = l.name.split(/, | [ye] /);
    const whole = parts.length > 1 && parts.every((p) => TERRITORY_LABELS.some((o) => o.name === p && o.from <= l.from && o.until >= l.until));
    return { object, alpha: 0, width: 0, name: l.name, rank, from: l.from, until: l.until, at: [l.at[0], l.at[1]] as [number, number], id, whole, km: LAND_KM[l.kind] ?? 35, spots: !id && LAND_SPOTS[l.name] ? [...LAND_SPOTS[l.name], [l.at[0], l.at[1]] as [number, number]] : null, spot: -1 };
  });

  // Seas first, then lands, deserts, lakes and rivers.
  /** The second spot of a sea named at two: only where the first is not in view (the mar Grande stood twice in one view). */
  const SAME_SEA: Record<string, string> = { "mar-grande-este": "mar-grande" };
  const FEATURE_RANK = { sea: 4, region: 3, desert: 2, lake: 1, river: 0 };

  // Painted again once the page's fonts are in (the first pictures may have
  // been drawn with a fallback).
  void document.fonts?.ready.then(() => {
    if (deps.isDisposed()) return;
    readSize();
    labels.repaint();
    labelsDirty = true;
    requestRender();
  });
  // Which names to show: the most important first, and only where they don't
  // overlap a name already shown (a grid of the screen). Runs after each
  // frame, so zooming in reveals more names and zooming out keeps the map
  // readable. Names fade in and out as the CSS ones did.
  /** A territory's name with "Territorios" on, against its size without: read from a TV. */
  const TERRITORY_SCALE = 1.4;
  /** How far a territory's name may move from its spot to stay clear of the towns' (pixels): it names a land, not a point. */
  const SHIFTS = [0, -30, 30, -60, 60].map((down) => ({ right: 0, down }));
  /** And aside when its middle is under a card or a panel, tried only on its own ground. */
  const ASIDE = [90, -90, 170, -170, 250, -250].flatMap((right) => [0, -50, 50].map((down) => ({ right, down })));
  /** Where the name of the territory being looked at goes, from the middle of the view (pixels, down). */
  const HERE_AT = [-70, 60, -110, 100, -150, 140];
  /**
   * If another territory lies within some 30 km of what is being looked at:
   * the borders are traced from small maps, so there the name could be the
   * wrong one (Antioquía de Pisidia, of Galacia, falls 15 km inside Asia).
   * The empire behind them all doesn't count.
   */
  const nearBorder = (name: string | null) => {
    const reach = Math.abs(deps.frame.perLat) * 0.27;
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const other = deps.territoryAt(controls.target.x + Math.cos(a) * reach, controls.target.z + Math.sin(a) * reach);
      if (other && other !== name && !EMPIRES.has(other)) return true;
    }
    return false;
  };
  const EMPIRES = new Set(TERRITORIES.filter((t) => t.kind === "empire").map((t) => t.name));
  /** If the ground at a point of the screen, at the height being looked at, is this territory's. */
  const groundIs = (name: string | null, px: number, py: number, w: number, h: number) => underPoint(px, py, w, h, (x, z) => deps.territoryAt(x, z) === name);
  const underPoint = (px: number, py: number, w: number, h: number, ask: (x: number, z: number) => boolean) => {
    projected.set((px / w) * 2 - 1, 1 - (py / h) * 2, 0.5).unproject(camera).sub(camera.position);
    if (projected.y > -1e-5) return false;
    const t = (controls.target.y - camera.position.y) / projected.y;
    return ask(camera.position.x + projected.x * t, camera.position.z + projected.z * t);
  };
  /** If a name in the middle of these pixels would lie over water, all or part of it. */
  const overWater = (px: number, py: number, half: number, w: number, h: number) => [-0.9, -0.45, 0, 0.45, 0.9].some((k) => underPoint(px + half * k, py, w, h, deps.isWater));
  /** Aside, in halves of the name: a people with no borders is one point, by the coast half its name lay over the sea. */
  const OFF_WATER = [0.3, -0.3, 0.6, -0.6, 0.9, -0.9, 1.2, -1.2];
  const nationShifts = new WeakMap<object, { right: number; down: number }>();
  const shifts = new WeakMap<object, number>();
  /** The territories, and the lands that are places (Egipto), named on the screen now: nothing is named twice. */
  const named = new Set<string>();
  const namedLands = new Set<string>();
  /**
   * Nearer than this (30 km) the view is inside a region, so its name, tied to
   * one point of it, gives way to the towns' («Egipto» hid «Menfis»).
   */
  const REGION_NEAR = 3;
  let inRegion = false;
  // The names' size against the 13 px the distances here were set for: read
  // again when the window's size changes (map.module.css follows it).
  let u = 1;
  let dotU = 1;
  const readSize = () => {
    looks.clear();
    const was = u;
    u = unit();
    dotU = dotUnit();
    if (was !== u) labels.repaint();
  };
  readSize();
  // The panels over the map (marked data-map-cover by the page), as x0, y0,
  // x1, y1: a name half under a button can't be read, so none goes there.
  // Looked at a few times a second, not every frame: they open, close and slide.
  let covers: [number, number, number, number][] = [];
  let coversAt = -Infinity;
  const readCovers = (now: number) => {
    if (now - coversAt < 250) return;
    coversAt = now;
    const box = container.getBoundingClientRect();
    const next: typeof covers = [];
    for (const el of (container.parentElement ?? container).querySelectorAll("[data-map-cover]")) {
      const r = el.getBoundingClientRect();
      if (r.width && r.height) next.push([Math.round(r.left - box.left), Math.round(r.top - box.top), Math.round(r.right - box.left), Math.round(r.bottom - box.top)]);
    }
    if (next.length === covers.length && next.every((r, i) => r.every((v, k) => v === covers[i][k]))) return;
    covers = next;
    labelsDirty = true;
  };
  // The names shown by the last placing, as x0, y0, x1, y1: the tags of
  // buildings and people (inspect.ts) keep clear of them.
  const nameBoxes: number[] = [];
  // The tags of a story's people and the lines down from them, as nameBoxes
  // (inspect.ts tells them): the names of the other places leave them room.
  let crowd: number[] = [];
  // The dots shown without a name, as x, y.
  const bareDots: number[] = [];
  /** How far a sea's or a land's name may move to stay clear of them: a little, or it would name something else. */
  const FEATURE_SHIFTS = [0, 13, -13, 24, -24];
  const takeName = (x0: number, y0: number, x1: number, y1: number) => {
    if (!grid.take([x0, y0, x1, y1])) return false;
    nameBoxes.push(x0, y0, x1, y1);
    return true;
  };
  /** The most important places in view (by the screen's width) are named before the lands; the lands before the rest. */
  const firstPlaces = (w: number) => Math.max(3, Math.min(8, Math.round(w / u / 180)));
  /** From here (80 km) the dots with no name thin out: this far apart at least (pixels), by what they are. */
  const THIN_FAR = 8;
  const APART: Record<string, number> = { idle: 64, past: 36 };
  // The journeys' names on their lines (none while a story is open).
  type RouteLabel = RouteName & { alpha: number; at: number; tried: number; anchor: THREE.Vector3; shown: boolean };
  let routeNames: RouteLabel[] = [];
  /** Kept this far from the other journeys' lines if it can (pixels), to say which one it names. */
  const ROUTE_APART = 90;
  const RANK: Record<string, number> = { selected: 4, active: 3, past: 1, idle: 0, hidden: -1 };
  /** How wide a place's dot and name are for a finger (CSS pixels), as the buttons are. */
  const FINGER = 44;
  const projected = new THREE.Vector3();
  const anchor = new THREE.Vector3();
  const grid = createScreenGrid();
  let lastLabels = 0;
  let hoverId: string | null = null;
  type Hit = { x0: number; y0: number; x1: number; y1: number; kind: "place" | "territory" | "route"; id: string; title: string };
  let hits: Hit[] = [];
  // A name behind a hill is hidden whole (and fades), not cut by the hill
  // pixel by pixel: the line from the eye to its point is checked against the
  // ground, each name a few times a second.
  const behindHill = new WeakMap<LabelAnchor, { hidden: boolean; at: number }>();
  const eyeLine = new THREE.Vector3();
  const hiddenByHill = (a: LabelAnchor, now: number) => {
    let c = behindHill.get(a);
    if (c && now - c.at < 150 + Math.random() * 100) return c.hidden;
    if (!c) behindHill.set(a, (c = { hidden: false, at: now }));
    c.at = now;
    const e = camera.position;
    const p = a.position;
    eyeLine.subVectors(p, e);
    c.hidden = false;
    for (let k = 1; k <= 9; k++) {
      const t = k / 10;
      const x = e.x + eyeLine.x * t;
      const z = e.z + eyeLine.z * t;
      const y = e.y + eyeLine.y * t;
      if (groundY((z - z0) / perLat, (x - x0) / perLon) > y + 0.0005) {
        c.hidden = true;
        break;
      }
    }
    return c.hidden;
  };
  // Placed again only when something about them changed (#18): the camera
  // (its matrices), the canvas size, a fade still running, or a change
  // marked by `labelsChanged` (states, the year, hover, relief, layers).
  // Otherwise last frame's quads stay as they are. A still camera re-places
  // them twice a second anyway, for the names a streamed hill now hides.
  const lastView = new Float32Array(32);
  let lastW = 0;
  let lastH = 0;
  let labelsFading = false;
  const viewUnchanged = (w: number, h: number) => {
    const e = camera.matrixWorld.elements;
    const p = camera.projectionMatrix.elements;
    let same = w === lastW && h === lastH;
    for (let i = 0; i < 16; i++) {
      if (lastView[i] !== e[i] || lastView[16 + i] !== p[i]) same = false;
      lastView[i] = e[i];
      lastView[16 + i] = p[i];
    }
    lastW = w;
    lastH = h;
    return same;
  };
  // The orders change only with the states, the year or the layers (all
  // marked), not with the camera: sorted then, not every frame.
  type Other = { f: ModernLabel | (typeof borderLabels)[number]; modern: boolean; kind: string; key: string };
  let markerOrder: [string, Marker][] = [];
  let otherOrder: Other[] = [];
  let featureOrder: { f: FeatureLabel; key: string }[] = [];
  const otherInfo = new WeakMap<object, Other>();
  const featureKey = new WeakMap<FeatureLabel, string>();
  const sortLabels = () => {
    const gives = (m: Marker) => (inRegion && m.region && m.state !== "selected" ? 1 : 0);
    markerOrder = [...markers.entries()].filter(([, m]) => m.object.visible).sort(([, a], [, b]) => gives(a) - gives(b) || (RANK[a.state] === RANK[b.state] ? b.importance - a.importance : RANK[b.state] - RANK[a.state]));
    otherOrder = [...modernLabels.map((f) => ({ f, modern: true })), ...borderLabels.map((f) => ({ f, modern: false }))]
      .filter(({ f }) => f.object.visible)
      .sort((a, b) => b.f.rank - a.f.rank)
      .map(({ f, modern: isModern }) => {
        let o = otherInfo.get(f);
        if (!o) {
          const kind = f.object.element.dataset.kind ?? "nation";
          otherInfo.set(f, (o = { f, modern: isModern, kind, key: isModern ? `m|${f.name}|${kind}` : `n|${f.name}` }));
        }
        return o;
      });
    featureOrder = featureLabels
      .filter((f) => f.object.visible)
      .sort((a, b) => FEATURE_RANK[b.feature.kind] - FEATURE_RANK[a.feature.kind])
      .map((f) => {
        let key = featureKey.get(f);
        if (!key) featureKey.set(f, (key = `f|${f.feature.name}|${f.feature.kind}`));
        return { f, key };
      });
  };
  // The sprites' keys per marker and state, made once (not a string a name a frame).
  const markerKeys = new WeakMap<Marker, { state: string; pill: string; dot: string }>();
  const keysOf = (m: Marker) => {
    let k = markerKeys.get(m);
    if (!k || k.state !== m.state) markerKeys.set(m, (k = { state: m.state, pill: `p|${m.name}|${m.state}`, dot: `d|${m.state}` }));
    return k;
  };
  // The quads of a placing, drawn in reverse once all are known (the least
  // important first, so the important ones lie on top); reused, not made a frame.
  type Quad = { at: THREE.Vector3; s: Sprite; dx: number; dy: number; a: number; k: number; dot: boolean };
  const quads: Quad[] = [];
  let quadCount = 0;
  const queue = (at: THREE.Vector3, s: Sprite, dx: number, dy: number, a: number, k = 1, dot = false) => {
    let q = quads[quadCount];
    if (!q) quads.push((q = { at, s, dx, dy, a, k, dot }));
    else {
      q.at = at;
      q.s = s;
      q.dx = dx;
      q.dy = dy;
      q.a = a;
      q.k = k;
      q.dot = dot;
    }
    quadCount++;
  };
  let repainted = false;
  let sx = 0;
  let sy = 0;
  let sz = 0;
  /** Air between two names (pixels, at the size the distances here were set for): fewer names, but each is read alone. */
  const AIR = [5, 2];
  /** The box a place's dot takes on the screen: 10 px round, its middle 3 px over the point. */
  const dotBox = (x: number, y: number): [number, number, number, number] => [x - 5 * dotU, y - 3 - 5 * dotU, x + 5 * dotU, y - 3 + 5 * dotU];
  /** Where a place's name goes, over its dot or under it. */
  const nameRows = (y: number, tall: number, below: boolean): [number, number] => (below ? [y + 6 * dotU, y + 6 * dotU + tall] : [y - 3 - 7 * dotU - tall, y - 3 - 7 * dotU]);
  /** Whether a name in this box would cover a place's dot, or part of it. */
  const dotUnder = (o: Marker, x0: number, y0: number, x1: number, y1: number) => o.x > x0 - 4 * dotU && o.x < x1 + 4 * dotU && o.y - 3 > y0 - 4 * dotU && o.y - 3 < y1 + 4 * dotU;
  // The dots in view by squares of the screen, for "which dots would a name
  // here cover": each name asks it of every spot it tries, and going through
  // all the places each time was most of the names' cost over a wide view.
  const DOT_CELL = 64;
  let dotCols = 1;
  let dotCells: Marker[][] = [];
  const clearDots = (w: number, h: number) => {
    dotCols = Math.ceil(w / DOT_CELL) + 1;
    const cells = dotCols * (Math.ceil((h + 10) / DOT_CELL) + 1);
    if (dotCells.length !== cells) dotCells = Array.from({ length: cells }, () => []);
    else for (const c of dotCells) c.length = 0;
  };
  /** Asks of each dot in view under a box, until `ask` says yes; whether one did. */
  const someDot = (x0: number, y0: number, x1: number, y1: number, ask: (o: Marker) => boolean) => {
    const c0 = Math.max(0, Math.floor((x0 - 4 * dotU) / DOT_CELL));
    const c1 = Math.min(dotCols - 1, Math.floor((x1 + 4 * dotU) / DOT_CELL));
    const r0 = Math.max(0, Math.floor((y0 + 3 - 4 * dotU) / DOT_CELL));
    const r1 = Math.min(dotCells.length / dotCols - 1, Math.floor((y1 + 3 + 4 * dotU) / DOT_CELL));
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) for (const o of dotCells[r * dotCols + c]) if (dotUnder(o, x0, y0, x1, y1) && ask(o)) return true;
    return false;
  };
  const placeLabels = () => {
    const now = performance.now();
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (w !== lastW || h !== lastH) readSize();
    readCovers(now);
    const still = viewUnchanged(w, h);
    if (still && !labelsDirty && !labelsFading && now - lastLabels < 500) return;
    const near = camera.position.distanceTo(controls.target) < REGION_NEAR;
    if (near !== inRegion) {
      inRegion = near;
      labelsDirty = true;
    }
    if (labelsDirty) sortLabels();
    labelsDirty = false;
    const dt = lastLabels ? Math.min(0.1, (now - lastLabels) / 1000) : 1;
    lastLabels = now;
    grid.reset(w, h);
    for (const c of covers) grid.block(c);
    const painted = labels.generation;
    nameBoxes.length = bareDots.length = 0;
    named.clear();
    namedLands.clear();
    labels.begin();
    quadCount = 0;
    const nextHits: Hit[] = [];
    let fading = false;
    const fade = (cur: number, target: number, secs: number) => {
      const step = dt / secs;
      const next = target > cur ? Math.min(target, cur + step) : Math.max(target, cur - step);
      if (next !== target) fading = true;
      return next;
    };
    const screenOf = (p: THREE.Vector3) => {
      projected.copy(p).project(camera);
      sx = ((projected.x + 1) / 2) * w;
      sy = ((1 - projected.y) / 2) * h;
      sz = projected.z;
    };
    // The territories' names: clear from afar, faint down among the towns.
    // With "Territorios" on they are what the map is showing: strong and
    // larger at any height, and placed before every town but the story's
    // own, a little up or down where one of those is in the way.
    const nation = territoriesOn ? 1 : 0.3 + 0.6 * THREE.MathUtils.smoothstep(camera.position.distanceTo(controls.target), 1.5, 6);
    let nationsPlaced = !territoriesOn;
    // How many pixels a km takes in the middle of the view: a land that
    // fills a good part of it is named before the lesser towns ("lead").
    const far = camera.position.distanceTo(controls.target);
    const pxPerKm = h / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * Math.max(far, 0.01)) / 10;
    const fills = (km: number, wide: number) => km * pxPerKm > wide * 1.3 && km * pxPerKm < h * 1.5;
    const led = new Set<object>();
    /** The lands that are places too (Egipto), in view. */
    const regions: Marker[] = [];
    /** Lets a land's name stand here: off the first places and what a story tells of; `clear`, off every dot. */
    const mayCover = (box: readonly [number, number, number, number], clear: boolean) =>
      !someDot(...box, (o) => !o.covered && (clear || o.keeper || (RANK[o.state] ?? 0) > (storyOpen ? RANK.idle : RANK.past)));
    const coverDots = (box: readonly [number, number, number, number]) => {
      someDot(...box, (o) => {
        o.covered = true;
        return false;
      });
    };
    /** Moves a land's name to the first of its points that is free now: where it is if it can stay, its map's own point last. */
    const chooseSpot = (f: (typeof borderLabels)[number]) => {
      const { spots } = f;
      const sprite = labels.sprite(`n|${f.name}`, () => textSpec(f.name, spanLook(styles.feature, "nation")));
      if (!spots || !sprite) return;
      const last = spots.length - 1;
      const half = sprite.w / 2;
      for (const i of f.spot >= 0 && f.spot < last ? [f.spot, ...spots.keys()] : spots.keys()) {
        const [lat, lon] = spots[i];
        const p = project(lat, lon);
        screenOf(anchor.set(p.x, Math.max(0, groundY(lat, lon)) + labelLift, p.y));
        const box = [sx - half + 2, sy - 11 * u, sx + half - 2, sy + 11 * u] as const;
        const free = sz < 1 && box[0] > 0 && box[2] < w && box[1] > 0 && box[3] < h && grid.free([...box]) && mayCover(box, true);
        if (!free && i < last) continue;
        if (f.spot !== i) {
          f.spot = i;
          f.at = [lat, lon];
          f.object.position.copy(anchor);
          nationShifts.delete(f);
        }
        return;
      }
    };
    const placeOthers = (pass: "strong" | "lead" | "rest") => {
      if (pass === "strong") nationsPlaced = true;
      for (const { f, modern: isModern, kind, key } of otherOrder) {
        const id = (f as { id?: string | null }).id;
        const strong = territoriesOn && !isModern && !!id;
        if (strong !== (pass === "strong") || led.has(f)) continue;
        const lead = pass === "lead";
        if (lead && (isModern || territoriesOn)) continue;
        if (!isModern && (f as (typeof borderLabels)[number]).spots) chooseSpot(f as (typeof borderLabels)[number]);
        screenOf(f.object.position);
        const x = sx;
        const y = sy;
        const sprite = isModern ? labels.sprite(key, () => modernSpec(f.name, kind)) : labels.sprite(key, () => textSpec(f.name, spanLook(styles.feature, "nation")));
        const k = strong ? TERRITORY_SCALE : 1;
        const half = sprite ? (sprite.w / 2) * k : 0;
        let show = sz < 1 && x > 0 && x < w && y > 0 && y < h && !hiddenByHill(f.object, now);
        if (lead && !fills((f as { km: number }).km, half * 2)) continue;
        let dx = 0;
        let dy = 0;
        // Not twice: the parts of a land with the whole, or Egipto the kingdom by Egipto the place.
        if (show && !strong && !isModern && ((!territoriesOn && (f as { whole?: boolean }).whole) || namedLands.has(f.name))) show = false;
        // A land that is a place too (Egipto): that name comes, with its pill.
        // A people the maps write at two spots (los heveos): once is enough.
        if (show && !strong && !isModern && named.has(f.name)) show = false;
        if (show && lead && regions.some((o) => o.name === f.name)) show = false;
        if (show && sprite && !isModern) {
          // Where it was last first, so it doesn't jump about as the view moves.
          const was = nationShifts.get(f) ?? SHIFTS[0];
          show = false;
          // Off the towns' dots if it can (it has no pill: over a dot its
          // letters are lost); else over them, and they leave.
          // Moved, only over its own land: elsewhere it names another's. (A
          // people with no borders, or a whole named beside its parts, has
          // no ground to ask about.)
          let own: boolean | undefined;
          const drawn = () => (own ??= groundIs(f.name, x, y, w, h));
          // Only a name with no shape at all is held by the water; one with
          // a shape moves aside over its own land only, as ever.
          const loose = !id && !drawn();
          const spot = (d: { right: number; down: number }, clear: boolean) => {
            const at = d.down * u;
            const cx = x + d.right * u;
            const tall = 11 * k * u;
            // Whole or not at all: cut by the edge, it can't be read.
            if (cx < half - 6 || cx > w - half + 6 || y + at < tall || y + at > h - tall) return false;
            const box: [number, number, number, number] = [cx - half + 2, y + at - tall, cx + half - 2, y + at + tall];
            // What lies on the ground there costs the most to ask: last.
            if (!grid.free(box) || (lead ? !mayCover(box, clear) : clear && strong && !mayCover(box, true))) return false;
            if (loose ? (clear || lead) && overWater(cx, y + at, half, w, h) : (d.right || (d.down && drawn())) && !groundIs(f.name, cx, y + at, w, h)) return false;
            if (!takeName(...box)) return false;
            if (strong || lead) coverDots(box);
            return true;
          };
          // With no borders, back to its own point as soon as that is dry.
          const tries = !loose ? [was, ...SHIFTS] : [...(was.right ? [] : [was]), ...SHIFTS, ...(was.right ? [was] : []), ...OFF_WATER.map((k) => ({ right: (half * k) / u, down: 0 }))];
          const aside = loose ? [] : ASIDE;
          const d =
            (strong || lead || loose ? tries.find((t) => spot(t, true)) : undefined) ??
            // A lead land rather over a lesser dot than far from its middle.
            (lead ? tries.find((t) => spot(t, false)) : undefined) ??
            (strong || lead ? aside.find((t) => spot(t, true)) : undefined) ??
            (!loose || lead ? tries : SHIFTS).find((t) => spot(t, false));
          // Later then, where the towns leave it room.
          if (lead && !d) continue;
          show = d !== undefined;
          nationShifts.set(f, d ?? was);
          dx = (d ?? was).right * u;
          dy = (d ?? was).down * u;
          if (show) named.add(f.name);
        } else if (show && sprite) show = x > half - 6 && x < w - half + 6 && takeName(x - half + 2, y - 11 * u, x + half - 2, y + 11 * u);
        if (lead && !show) continue;
        if (lead) led.add(f);
        f.object.setNamed(show);
        f.alpha = fade(f.alpha, show ? 1 : 0, 0.2);
        if (sprite && f.alpha > 0) {
          queue(f.object.position, sprite, dx, dy, f.alpha * (isModern ? 1 : nation), k);
          if (strong && f.alpha > 0.5) nextHits.push({ x0: x + dx - half + 6, y0: y + dy - 9 * k * u, x1: x + dx + half - 6, y1: y + dy + 9 * k * u, kind: "territory", id, title: f.name });
        }
      }
    };
    // Whose line each is: outside a story nothing said it. Last of all, on a
    // free stretch of the line away from the others, and only a few.
    const placeRoutes = () => {
      const most = Math.max(3, Math.min(10, Math.round((w * h) / (u * u) / 120000)));
      let shown = 0;
      const on = far > REGION_NEAR && !storyOpen;
      // Every fourth end of each line's segments, on the screen: x, y (NaN
      // out of view). All of them only for a name looking for its spot, a
      // few times a second at most; one that has it asks for that alone.
      const pathOf = (r: RouteLabel) => {
        const e = r.ends();
        const out: number[] = [];
        for (let i = 0; i + 2 < e.length; i += 24) {
          screenOf(projected.set(e[i], e[i + 1], e[i + 2]));
          if (sz < 1 && sx > 0 && sx < w && sy > 0 && sy < h) out.push(sx, sy);
          else out.push(NaN, NaN);
        }
        return out;
      };
      let paths: number[][] | null = null;
      routeNames.forEach((r, n) => {
        const sprite = on && shown < most ? labels.sprite(`r|${r.name}|${r.color}`, () => routeSpec(r.name, r.color)) : null;
        r.shown = false;
        if (sprite) {
          const half = sprite.w / 2;
          const tall = sprite.h / 2;
          const free = (x: number, y: number) => x > half + 2 && x < w - half - 2 && y > tall + 2 && y < h - tall - 2 && grid.free([x - half, y - tall, x + half, y + tall]);
          let best = -1;
          let bx = 0;
          let by = 0;
          const e = r.ends();
          if (r.at >= 0 && r.at * 24 + 2 < e.length) {
            screenOf(projected.set(e[r.at * 24], e[r.at * 24 + 1], e[r.at * 24 + 2]));
            if (sz < 1 && free(sx, sy)) {
              best = r.at;
              bx = sx;
              by = sy;
            }
          }
          // The whole line is looked over a few times a second at most, not every frame of a move.
          if (best < 0 && now - r.tried > 300) {
            r.tried = now;
            let score = -1;
            const all = (paths ??= routeNames.map(pathOf));
            const path = all[n];
            for (let i = 0; i * 2 < path.length; i++) {
              if (!free(path[i * 2], path[i * 2 + 1])) continue;
              let near = ROUTE_APART * u;
              all.forEach((o, k) => {
                if (k !== n) for (let j = 0; j < o.length; j += 2) near = Math.min(near, Math.hypot(o[j] - path[i * 2], o[j + 1] - path[i * 2 + 1]) || near);
              });
              if (near > score) {
                score = near;
                best = i;
                bx = path[i * 2];
                by = path[i * 2 + 1];
              }
            }
            // On a stretch several share it would say nothing.
            if (score < 14 * u) best = -1;
          }
          if (best >= 0) {
            const [x, y] = [bx, by];
            if (takeName(x - half, y - tall, x + half, y + tall)) {
              r.shown = true;
              shown++;
              r.at = best;
              nextHits.push({ x0: x - half, y0: y - tall, x1: x + half, y1: y + tall, kind: "route", id: r.id, title: `Historia: ${r.name}` });
            }
          }
          if (r.at >= 0) r.anchor.set(e[r.at * 24], e[r.at * 24 + 1], e[r.at * 24 + 2]);
        }
        r.alpha = fade(r.alpha, r.shown ? 1 : 0, 0.2);
        if (sprite && r.alpha > 0 && r.at >= 0) queue(r.anchor, sprite, 0, 0, r.alpha);
      });
    };
    clearDots(w, h);
    let first = firstPlaces(w);
    for (let i = 0; i < markerOrder.length; i++) {
      const m = markerOrder[i][1];
      screenOf(m.object.position);
      m.rank = i;
      m.x = sx;
      m.y = sy;
      m.covered = false;
      m.onScreen = sz < 1 && sx > 0 && sx < w && sy > 0 && sy < h + 10 && !hiddenByHill(m.object, now);
      m.keeper = m.onScreen && first-- > 0;
      if (!m.onScreen) continue;
      dotCells[Math.floor(sy / DOT_CELL) * dotCols + Math.floor(sx / DOT_CELL)].push(m);
      if (m.region) regions.push(m);
    }
    // Seas, lakes, rivers, deserts and lands. "lead": the lands and rivers
    // that fill the view, before the lesser towns; a land's name may cover a
    // few of their dots then, a river's may not (its own line is there).
    const seasNamed = new Set<string>();
    const placeFeatures = (lead: boolean) => {
      for (const { f, key } of featureOrder) {
        if (led.has(f)) continue;
        const kind = f.feature.kind;
        if (lead && kind !== "river" && (kind !== "region" || territoriesOn)) continue;
        const sprite = labels.sprite(key, () => textSpec(f.feature.name, spanLook(styles.feature, kind)));
        if (lead && !(sprite && fills(FEATURE_KM[f.feature.id] ?? 0, sprite.w))) continue;
        // Not twice: Galilea the land under Galilea the territory.
        const free = !named.has(f.feature.name) && !seasNamed.has(SAME_SEA[f.feature.id]);
        const was = shifts.get(f) ?? 0;
        let dy: number | undefined;
        if (free && sprite)
          for (const i of [f.spot, ...f.spots.keys()]) {
            screenOf(f.spots[i]);
            const x = sx;
            const y = sy;
            // Whole or not at all: cut by the edge of the screen, it can't be read.
            if (!(sz < 1 && y > 0 && y < h && x > sprite.w / 2 - 6 && x < w - sprite.w / 2 + 6) || hiddenByHill(f.object, now)) continue;
            const fits = (d: number, clear: boolean) => {
              const box = [x - sprite.w / 2 + 2, y + (d - 11) * u, x + sprite.w / 2 - 2, y + (d + 11) * u] as const;
              if (lead && !mayCover(box, clear || kind === "river")) return false;
              if (!takeName(...box)) return false;
              if (lead) coverDots(box);
              return true;
            };
            const at = lead ? [was, ...FEATURE_SHIFTS, 40, -40] : [was, ...FEATURE_SHIFTS];
            dy = (lead ? at.find((d) => fits(d, true)) : undefined) ?? at.find((d) => fits(d, false));
            if (dy === undefined) continue;
            f.spot = i;
            shifts.set(f, dy);
            break;
          }
        const show = dy !== undefined;
        if (show) seasNamed.add(f.feature.id);
        if (lead && !show) continue;
        if (lead) {
          led.add(f);
          named.add(f.feature.name);
        }
        f.object.setNamed(show);
        f.alpha = fade(f.alpha, show ? 1 : 0, 0.2);
        const a = f.alpha * 0.9;
        if (sprite && a > 0) queue(f.spots[f.spot], sprite, 0, (dy ?? was) * u, a);
      }
    };
    let leadPlaced = false;
    const placeLead = () => {
      leadPlaced = true;
      placeOthers("lead");
      placeFeatures(true);
    };
    let crowdPlaced = false;
    for (let rank = 0; rank < markerOrder.length; rank++) {
      const [id, m] = markerOrder[rank];
      if (!crowdPlaced && (RANK[m.state] ?? 0) < RANK.active) {
        crowdPlaced = true;
        for (let i = 0; i < crowd.length; i += 4) grid.block([crowd[i], crowd[i + 1], crowd[i + 2], crowd[i + 3]]);
      }
      if (!nationsPlaced && (RANK[m.state] ?? 0) < (storyOpen ? RANK.past : RANK.active)) placeOthers("strong");
      if (!leadPlaced && (RANK[m.state] ?? 0) < (storyOpen ? RANK.past : RANK.active) && !m.keeper && m.onScreen) placeLead();
      const { x, y, onScreen } = m;
      const pill = onScreen ? labels.sprite(keysOf(m).pill, () => pillSpec(m.name, m.state)) : null;
      let show = false;
      let tall = 0;
      if (pill && !m.covered) {
        const wide = pill.w / 2 + 1;
        const [airX, airY] = [AIR[0] * u, AIR[1] * u];
        tall = pill.h - 4;
        // Near the edge of the screen the name moves in to be read whole, its dot still under it.
        const reach = Math.max(0, wide - 12 * dotU);
        const dx = Math.max(-reach, Math.min(reach, Math.max(wide + 3 - x, Math.min(0, w - 3 - wide - x))));
        // Over its dot, as every name if it can: under it only where that
        // hides fewer of the other dots. Where it was last weighs too, so it
        // doesn't jump about as the view moves. Never over the dot of a place
        // that comes before it, and a place nothing has happened in yet
        // covers a few at most. In a story the name goes under: the people stand
        // there, and their tags go up from them.
        const upper = storyOpen && m.state === "active";
        const idle = m.state === "idle";
        const most = idle ? 4 : Infinity;
        let best: number = most;
        for (const below of [m.below, !m.below]) {
          const [y0, y1] = nameRows(y, tall, below);
          if (y0 < 2 || y1 > h) continue;
          const x0 = x + dx - wide;
          const x1 = x + dx + wide;
          if (x0 < 0 || x1 > w || !grid.free([x0 - airX, y0 - airY, x1 + airX, y1 + airY])) continue;
          let over = (below === upper ? 0 : upper ? 4 : 1) + (below === m.below ? 0 : 0.5);
          someDot(x0, y0, x1, y1, (o) => {
            if (o !== m && !o.covered) over += o.rank < rank ? Infinity : 1;
            return over >= best;
          });
          if (over >= best) continue;
          best = over;
          m.below = below;
          m.dx = dx;
        }
        if (best < most) {
          const [y0, y1] = nameRows(y, tall, m.below);
          const x0 = x + m.dx - wide;
          const x1 = x + m.dx + wide;
          show = grid.free([x - 1, y - 3, x + 1, y - 2]) && takeName(x0, y0 - 1, x1, y1 + 1);
          if (show)
            someDot(x0, y0, x1, y1, (o) => {
              if (o !== m) o.covered = true;
              return false;
            });
        }
      }
      if (show) {
        grid.take(dotBox(x, y));
        if (m.region) namedLands.add(m.name);
      }
      m.object.setNamed(show);
      m.alpha = fade(m.alpha, show || hoverId === id ? 1 : 0, 0.15);
      if (!pill || m.alpha <= 0) continue;
      // Queued pill first: drawn in reverse, and every dot under every name.
      const [y0, y1] = nameRows(y, tall, m.below);
      queue(m.object.position, pill, m.dx, (y0 + y1) / 2 - y, m.alpha);
      if (m.alpha > 0.5) nextHits.push({ x0: x + m.dx - pill.w / 2, y0, x1: x + m.dx + pill.w / 2, y1, kind: "place", id, title: m.object.element.title });
    }
    if (!leadPlaced) placeLead();
    // From afar the dots with no name crowd round the towns that have one
    // and say nothing: the least important go, and come back on the way
    // down, with their names. (A few pixels less apart for one already out:
    // it doesn't blink as the view moves.)
    if (far > THIN_FAR) {
      const kept: Marker[] = [];
      for (const [, m] of markerOrder) {
        if (!m.onScreen || m.covered) continue;
        const least = m.object.named || (storyOpen && m.state === "past") ? 0 : (APART[m.state] ?? 0) * dotU * (m.thin ? 1 : 0.85);
        m.thin = least > 0 && kept.some((o) => Math.hypot(o.x - m.x, o.y - m.y) < least);
        if (m.thin) m.covered = true;
        else kept.push(m);
      }
    }
    // The dots a name covers are gone from the map for now: half a dot
    // beside a name says nothing. The rest stay, and the names after this
    // keep off them (they have no pill: over a dot their letters are lost).
    for (const [, m] of markerOrder) {
      m.dotAlpha = fade(m.dotAlpha, m.onScreen && !m.covered ? 1 : 0, 0.15);
      if (!m.onScreen) continue;
      const { x, y } = m;
      const dot = m.dotAlpha > 0 ? labels.sprite(keysOf(m).dot, () => dotSpec(m.state)) : null;
      if (dot) queue(m.object.position, dot, 0, -3, m.dotAlpha, DOT_SCALE[m.state] ?? 1, true);
      if (m.covered) continue;
      if (!m.object.named) {
        bareDots.push(x, y);
        grid.take(dotBox(x, y));
      }
      nextHits.push({ x0: x - 7 * dotU, y0: y - 3 - 7 * dotU, x1: x + 7 * dotU, y1: y - 3 + 7 * dotU, kind: "place", id: m.id, title: m.object.element.title });
    }
    // With no place left to give way, the territories' names still go here.
    if (!nationsPlaced) placeOthers("strong");
    // Close down, the name's own spot is often out of view: the territory in
    // the middle of the view is named there, just over or under what is
    // being looked at, where the ground is still its own.
    if (territoriesOn) {
      const here = deps.territoryAt(controls.target.x, controls.target.z);
      const name = here && here.replace(/ \(.*\)$/, "");
      if (name && !named.has(name) && !nearBorder(here)) {
        const sprite = labels.sprite(`n|${name}`, () => textSpec(name, spanLook(styles.feature, "nation")));
        screenOf(controls.target);
        const half = sprite ? (sprite.w / 2) * TERRITORY_SCALE : 0;
        const fits = (d: number, dry: boolean) => groundIs(here, sx, sy + d * u, w, h) && !(dry && overWater(sx, sy + d * u, half, w, h)) && takeName(sx - half, sy + (d - 15) * u, sx + half, sy + (d + 15) * u);
        // On dry land if it can. An empire's name not at all otherwise: by
        // Troas, «Imperio romano» lay across the sea with its middle on an islet.
        const dy = sprite ? HERE_AT.find((d) => fits(d, true)) ?? (EMPIRES.has(here) ? undefined : HERE_AT.find((d) => fits(d, false))) : undefined;
        if (sprite && dy !== undefined) queue(controls.target, sprite, 0, dy * u, 1, TERRITORY_SCALE);
      }
    }
    placeOthers("rest");
    placeFeatures(false);
    placeRoutes();
    // The least important first, so the important ones lie on top; the dots
    // under all the names, or a dot without a name would cut another's letters.
    for (const dots of [true, false])
      for (let i = quadCount - 1; i >= 0; i--) {
        const q = quads[i];
        if (q.dot === dots) labels.push(q.at, q.s, q.dx, q.dy, q.a, q.k);
      }
    labels.end();
    // The atlas filled up and was started again on the way: what was taken
    // from it before that is placed once more.
    if (labels.generation !== painted && !repainted) {
      repainted = labelsDirty = true;
      requestRender();
    } else repainted = false;
    hits = labels.mesh.visible ? nextHits : [];
    labelsFading = fading;
    if (fading) requestRender();
  };
  // Hover and clicks on the names, picked against last frame's rectangles,
  // before the map's own picking (inspect.ts) sees them.
  const hitAt = (cx: number, cy: number) => {
    const r = canvas.getBoundingClientRect();
    const x = cx - r.left;
    const y = cy - r.top;
    let best: Hit | null = null;
    for (const hit of hits) if (x >= hit.x0 && x <= hit.x1 && y >= hit.y0 && y <= hit.y1 && (!best || (best.kind !== "place" && hit.kind === "place"))) best = hit;
    return best;
  };
  /**
   * What a finger's tap chooses: a name or dot right under it, or the nearest
   * place whose dot or name is within reach. A dot is 14 px wide, and nothing
   * opened 8 px off it. Where places crowd together their reaches overlap and
   * the nearest wins.
   */
  const touchAt = (cx: number, cy: number): Hit | null => {
    const exact = hitAt(cx, cy);
    if (exact && exact.kind !== "place") return exact;
    const r = canvas.getBoundingClientRect();
    const x = cx - r.left;
    const y = cy - r.top;
    let best: Hit | null = null;
    let bestD = Infinity;
    let bestMiddle = Infinity;
    for (const hit of hits) {
      if (hit.kind !== "place") continue;
      const d = Math.hypot(Math.max(hit.x0 - x, 0, x - hit.x1), Math.max(hit.y0 - y, 0, y - hit.y1));
      if (d > Math.max(0, FINGER / 2 - Math.min(hit.x1 - hit.x0, hit.y1 - hit.y0) / 2)) continue;
      // Inside two of them (dots a few pixels apart): the nearer middle.
      const middle = Math.hypot(x - (hit.x0 + hit.x1) / 2, y - (hit.y0 + hit.y1) / 2);
      if (d > bestD || (d === bestD && middle >= bestMiddle)) continue;
      best = hit;
      bestD = d;
      bestMiddle = middle;
    }
    return best && bestD > 0 && deps.standsAt(cx, cy) ? null : best;
  };
  const hitFor = (e: PointerEvent) => (e.pointerType === "touch" ? touchAt(e.clientX, e.clientY) : hitAt(e.clientX, e.clientY));
  let overName = false;
  // When a name took the last tap: inspect.ts leaves it alone (the event goes
  // on, so the controls see the button go up too).
  let nameTap: PointerEvent | null = null;
  let downAt: { x: number; y: number; t: number; hit?: Hit | null } | null = null;
  const onNameMove = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || e.buttons) return;
    const hit = hitAt(e.clientX, e.clientY);
    const id = hit?.kind === "place" ? hit.id : null;
    if (id !== hoverId) {
      hoverId = id;
      labelsDirty = true;
      requestRender();
    }
    if (hit) {
      overName = true;
      canvas.style.cursor = "pointer";
      canvas.title = hit.title;
      e.stopImmediatePropagation();
    } else if (overName) {
      overName = false;
      canvas.style.cursor = "";
      canvas.title = "";
    }
  };
  const onNameDown = (e: PointerEvent) => {
    downAt = e.isPrimary ? { x: e.clientX, y: e.clientY, t: performance.now() } : null;
    // The camera is flying off: what the finger touched, not the name that has
    // come under it by the time it lifts (inspect.ts does the same).
    if (downAt && deps.cameraTaken()) downAt.hit = hitFor(e);
  };
  const onNameUp = (e: PointerEvent) => {
    if (!downAt || !e.isPrimary) return;
    const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y);
    const long = performance.now() - downAt.t > 600;
    const pressed = downAt.hit;
    downAt = null;
    if (moved > 6 || long) return;
    const hit = pressed === undefined ? hitFor(e) : pressed;
    if (!hit) return;
    nameTap = e;
    if (hit.kind === "place") deps.pick(hit.id);
    else if (hit.kind === "route") deps.selectRoute(hit.id);
    else deps.selectTerritory(hit.id);
  };
  const onNameLeave = () => {
    if (hoverId) {
      hoverId = null;
      labelsDirty = true;
      requestRender();
    }
  };
  canvas.addEventListener("pointermove", onNameMove);
  canvas.addEventListener("pointerdown", onNameDown);
  canvas.addEventListener("pointerup", onNameUp);
  canvas.addEventListener("pointerleave", onNameLeave);
  return {
    placePosition,
    placeLabels,
    setMarkers(states: ReadonlyMap<string, MarkerState>) {
      for (const [id, m] of markers) {
        const state = states.get(id) ?? "idle";
        m.object.element.dataset.state = m.state = state;
        m.object.visible = state !== "hidden";
      }
      labelsDirty = true;
    },
    setEra(year: number, today: boolean, creation: boolean) {
      for (const b of borderLabels) b.object.visible = !today && shownAt(b, year);
      for (const m of modernLabels) m.object.visible = today;
      for (const f of featureLabels) f.object.visible = !today && !creation && existsAt(f.feature, year);
      labelsDirty = true;
    },
    /** Sound of the closest town visible in this era. */
    proximity(x: number, z: number, radius: number) {
      let nearest = 0;
      for (const [id, m] of markers) {
        if (!m.object.visible) continue;
        const p = placePosition.get(id)!;
        nearest = Math.max(nearest, 1 - Math.hypot(p.x - x, p.z - z) / radius);
      }
      return nearest;
    },
    /**
     * The names over the towns as drawn: a town stands on the nearest rise,
     * up to 400 m from its place's own point (Belén, Nazaret, Hebrón, Lakís),
     * and its name stood by itself in the fields. Only the name and its dot
     * move; the place stays where the journeys and the stories count from.
     */
    standOver(middleOf: (id: string, x: number, z: number) => [number, number] | null) {
      for (const [id, m] of markers) {
        const p = placePosition.get(id)!;
        const at = middleOf(id, p.x, p.z);
        const was = besides.get(id);
        if (at ? was && was[0] === at[0] && was[1] === at[1] : !was) continue;
        if (at) besides.set(id, at);
        else besides.delete(id);
        if (at) m.object.position.set(at[0], groundXZ(...at) + labelLift, at[1]);
        else m.object.position.set(p.x, p.y + labelLift, p.z);
        labelsDirty = true;
      }
    },
    /** True when the journey arcs must also be raised or lowered. */
    reground() {
      let moved = false;
      for (const place of places) {
        const position = placePosition.get(place.id)!;
        const y = groundY(place.lat, place.lon);
        if (y === position.y) continue;
        moved = true;
        position.y = y;
        if (!besides.has(place.id)) markers.get(place.id)?.object.position.setY(y + labelLift);
      }
      for (const [id, [x, z]] of besides) markers.get(id)?.object.position.setY(groundXZ(x, z) + labelLift);
      for (const f of featureLabels) f.object.position.setY(Math.max(0, groundY(f.feature.lat, f.feature.lon)) + labelLift);
      for (const l of [...modernLabels, ...borderLabels]) l.object.position.setY(Math.max(0, groundY(l.at[0], l.at[1])) + labelLift);
      labelsDirty = true;
      return moved;
    },
    updateLift(distance: number) {
      const lift = THREE.MathUtils.clamp(distance * 0.012, 0.0003, 0.05);
      if (Math.abs(lift - labelLift) > labelLift * 0.1) {
        const dy = lift - labelLift;
        labelLift = lift;
        labelsDirty = true;
        for (const m of markers.values()) m.object.position.y += dy;
        for (const f of featureLabels) f.object.position.y += dy;
        for (const m of modernLabels) m.object.position.y += dy;
        for (const b of borderLabels) b.object.position.y += dy;
      }
    },
    /** The top of the highest shown name that a box of the screen touches, or null (inspect.ts keeps its tags off them). */
    nameOver(x0: number, y0: number, x1: number, y1: number): number | null {
      if (!labels.mesh.visible) return null;
      let top: number | null = null;
      for (let i = 0; i < nameBoxes.length; i += 4)
        if (x0 < nameBoxes[i + 2] && x1 > nameBoxes[i] && y0 < nameBoxes[i + 3] && y1 > nameBoxes[i + 1]) top = top === null ? nameBoxes[i + 1] : Math.min(top, nameBoxes[i + 1]);
      // And off the dots of the places with no name shown: nothing else says they are there.
      for (let i = 0; i < bareDots.length; i += 2) {
        const [a, b, c, d] = dotBox(bareDots[i], bareDots[i + 1]);
        if (x0 < c && x1 > a && y0 < d && y1 > b) top = top === null ? b : Math.min(top, b);
      }
      return top;
    },
    /** Where a story's people have their tags (inspect.ts), told every frame. */
    makeRoom(boxes: number[]) {
      if (boxes.length === crowd.length && boxes.every((v, i) => Math.abs(v - crowd[i]) < 4)) return;
      crowd = boxes.slice();
      labelsDirty = true;
    },
    /** Whether a panel of the page lies over a box of the screen. */
    underPanel: (x0: number, y0: number, x1: number, y1: number) => covers.some((c) => x0 < c[2] && x1 > c[0] && y0 < c[3] && y1 > c[1]),
    /** Something the names show changed: placed again at the next frame. */
    get dirty() {
      return labelsDirty;
    },
    set dirty(on: boolean) {
      labelsDirty = on;
    },
    /** "Territorios": the territories' names open their cards. */
    get territoriesOn() {
      return territoriesOn;
    },
    set territoriesOn(on: boolean) {
      territoriesOn = on;
      labelsDirty = true;
      for (const b of borderLabels) if (b.id) b.object.element.dataset.active = on ? "1" : "0";
    },
    /** The journeys' lines to name (none: a story or a person is followed). */
    setRoutes(list: RouteName[]) {
      const was = new Map(routeNames.map((r) => [r.id, r]));
      // The latest first: the one the year tells of.
      routeNames = [...list].sort((a, b) => b.recent - a.recent).map((r) => ({ alpha: 0, at: -1, tried: 0, anchor: new THREE.Vector3(), shown: false, ...was.get(r.id), ...r }));
      labelsDirty = true;
    },
    set storyOpen(on: boolean) {
      storyOpen = on;
      labelsDirty = true;
    },
    /** A fade still running. */
    get fading() {
      return labelsFading;
    },
    /** The tap a name took last (inspect.ts leaves it alone). */
    get nameTap() {
      return nameTap;
    },
    /** What is on the map now: the names shown, by kind, the dots and the atlas (?depurar). */
    debug() {
      const on = (list: { object: LabelAnchor }[]) => list.filter((l) => l.object.visible && l.object.named).map((l) => l.object.element.textContent ?? "");
      return {
        places: on([...markers.values()]),
        features: on(featureLabels),
        lands: on([...modernLabels, ...borderLabels]),
        routes: routeNames.filter((r) => r.shown).map((r) => r.name),
        bareDots: bareDots.length / 2,
        // Where a tap opens what, in the canvas's pixels.
        hits: hits.map(({ kind, id, x0, y0, x1, y1 }) => ({ kind, id, x0, y0, x1, y1 })),
        atlas: labels.stats(),
      };
    },
    /** Takes the names' buttons out of the page. */
    removeElements() {
      for (const m of markers.values()) m.object.element.remove();
      for (const f of featureLabels) f.object.element.remove();
      for (const m of modernLabels) m.object.element.remove();
      for (const b of borderLabels) b.object.element.remove();
    },
    removeListeners() {
      canvas.removeEventListener("pointermove", onNameMove);
      canvas.removeEventListener("pointerdown", onNameDown);
      canvas.removeEventListener("pointerup", onNameUp);
      canvas.removeEventListener("pointerleave", onNameLeave);
    },
  };
}
