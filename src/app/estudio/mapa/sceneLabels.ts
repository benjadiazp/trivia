// The names on the map (scene.ts): places, seas and lands, today's names and
// the territories', drawn by the GPU in one layer (labels.ts). Which to show
// is chosen after each frame, the most important first where they don't
// overlap; their buttons stay in the page out of sight, for screen readers.
// Hover and taps on them are picked here before the map's own picking.
import * as THREE from "three";
import { LabelAnchor, createScreenGrid, type Sprite, type createLabelLayer } from "./labels";
import { features, type Place } from "./atlas.mjs";
import styles from "./map.module.css";
import modern from "@/data/modern.json";
import { TERRITORIES, TERRITORY_LABELS } from "./territories";
import { createLabelLooks } from "./labelLooks";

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
  frame: { x0: number; z0: number; perLat: number; perLon: number };
  isDisposed: () => boolean;
  requestRender: () => void;
  /** A place's name or dot was tapped. */
  pick: (id: string) => void;
  /** A territory's name was tapped (with "Territorios" on). */
  selectTerritory: (id: string) => void;
  /** The name of the territory at a point of the scene, if one is drawn there. */
  territoryAt: (x: number, z: number) => string | null;
};

export function createSceneLabels(deps: SceneLabelsDeps) {
  const { container, canvas, camera, controls, labels, labelList, places, importance, project, groundY, requestRender } = deps;
  const { x0, z0, perLat, perLon } = deps.frame;
  const { pillSpec, dotSpec, textSpec, modernSpec, spanLook, DOT_SCALE, ...looks } = createLabelLooks(container);
  // --- Places ------------------------------------------------------------------
  // Places are kept on the ground, so the camera frames the town itself.
  // Their names float above it by an amount that follows the zoom: high
  // enough to clear the hills from afar, only metres up close (a fixed
  // 500 m left the camera circling a point in the air above the town).
  const placePosition = new Map<string, THREE.Vector3>();
  let labelLift = 0.05;
  type Marker = { object: LabelAnchor; alpha: number; label: HTMLElement; width: number; name: string; importance: number; state: string; region: boolean };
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
    markers.set(place.id, { object, label, alpha: 0, width: 0, name: place.name, importance: importance.get(place.id) ?? 0, state: "idle", region: place.kind === "region" });
  }

  // Seas, rivers, deserts and lands: quieter names, no marker, and only where
  // no city's name already is.
  type FeatureLabel = { object: LabelAnchor; alpha: number; width: number; feature: (typeof features)[number] };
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
    return { object, alpha: 0, width: 0, feature };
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
    return { object, alpha: 0, width: 0, name: l.name, rank, from: l.from, until: l.until, at: [l.at[0], l.at[1]] as [number, number], id, whole };
  });

  // Seas first, then lands, deserts, lakes and rivers.
  const FEATURE_RANK = { sea: 4, region: 3, desert: 2, lake: 1, river: 0 };

  // Painted again once the page's fonts are in (the first pictures may have
  // been drawn with a fallback).
  void document.fonts?.ready.then(() => {
    if (deps.isDisposed()) return;
    looks.clear();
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
  const SHIFTS = [0, -30, 30, -60, 60];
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
  const groundIs = (name: string | null, px: number, py: number, w: number, h: number) => {
    projected.set((px / w) * 2 - 1, 1 - (py / h) * 2, 0.5).unproject(camera).sub(camera.position);
    if (projected.y > -1e-5) return false;
    const t = (controls.target.y - camera.position.y) / projected.y;
    return deps.territoryAt(camera.position.x + projected.x * t, camera.position.z + projected.z * t) === name;
  };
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
  // The names shown by the last placing, as x0, y0, x1, y1: the tags of
  // buildings and people (inspect.ts) keep clear of them.
  const nameBoxes: number[] = [];
  // The dots shown without a name, as x, y.
  const bareDots: number[] = [];
  /** How far a sea's or a land's name may move to stay clear of them: a little, or it would name something else. */
  const FEATURE_SHIFTS = [0, 13, -13, 24, -24];
  const takeName = (x0: number, y0: number, x1: number, y1: number) => {
    if (!grid.take([x0, y0, x1, y1])) return false;
    nameBoxes.push(x0, y0, x1, y1);
    return true;
  };
  const RANK: Record<string, number> = { selected: 4, active: 3, past: 1, idle: 0, hidden: -1 };
  const projected = new THREE.Vector3();
  const grid = createScreenGrid();
  let lastLabels = 0;
  let hoverId: string | null = null;
  type Hit = { x0: number; y0: number; x1: number; y1: number; kind: "place" | "territory"; id: string; title: string };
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
  let sx = 0;
  let sy = 0;
  let sz = 0;
  const placeLabels = () => {
    const now = performance.now();
    const w = container.clientWidth;
    const h = container.clientHeight;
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
    const placeOthers = (first: boolean) => {
      if (first) nationsPlaced = true;
      for (const { f, modern: isModern, kind, key } of otherOrder) {
        const id = (f as { id?: string | null }).id;
        const strong = territoriesOn && !isModern && !!id;
        if (strong !== first) continue;
        screenOf(f.object.position);
        const x = sx;
        const y = sy;
        const sprite = isModern ? labels.sprite(key, () => modernSpec(f.name, kind)) : labels.sprite(key, () => textSpec(f.name, spanLook(styles.feature, "nation")));
        const k = strong ? TERRITORY_SCALE : 1;
        const half = sprite ? (sprite.w / 2) * k : 0;
        let show = sz < 1 && x > 0 && x < w && y > 0 && y < h && !hiddenByHill(f.object, now);
        let dy = 0;
        // Not twice: the parts of a land with the whole, or Egipto the kingdom by Egipto the place.
        if (show && !strong && !isModern && ((!territoriesOn && (f as { whole?: boolean }).whole) || namedLands.has(f.name))) show = false;
        if (show && sprite && !isModern) {
          // Where it was last first, so it doesn't jump about as the view moves.
          const was = shifts.get(f) ?? 0;
          show = false;
          for (const d of [was, ...SHIFTS]) {
            // Whole or not at all: cut by the edge, it can't be read.
            if (strong && (x < half || x > w - half || y + d < 14 || y + d > h - 14)) continue;
            if (!takeName(x - half + 2, y + d - 11 * k, x + half - 2, y + d + 11 * k)) continue;
            show = true;
            dy = d;
            break;
          }
          if (show) {
            shifts.set(f, dy);
            named.add(f.name);
          } else dy = was;
        } else if (show && sprite) show = takeName(x - half + 2, y - 11, x + half - 2, y + 11);
        const value = show ? "1" : "0";
        if (f.object.element.dataset.label !== value) f.object.element.dataset.label = value;
        f.alpha = fade(f.alpha, show ? 1 : 0, 0.2);
        if (sprite && f.alpha > 0) {
          queue(f.object.position, sprite, 0, dy, f.alpha * (isModern ? 1 : nation), k);
          if (strong && f.alpha > 0.5) nextHits.push({ x0: x - half + 6, y0: y + dy - 9 * k, x1: x + half - 6, y1: y + dy + 9 * k, kind: "territory", id, title: f.name });
        }
      }
    };
    for (const [id, m] of markerOrder) {
      if (!nationsPlaced && (RANK[m.state] ?? 0) < RANK.past) placeOthers(true);
      screenOf(m.object.position);
      const x = sx;
      const y = sy;
      const state = m.state;
      const keys = keysOf(m);
      const onScreen = sz < 1 && x > -50 && x < w + 50 && y > -20 && y < h + 20 && !hiddenByHill(m.object, now);
      const pill = labels.sprite(keys.pill, () => pillSpec(m.name, state));
      let show = onScreen;
      // Its dot too: a name over it would leave this one naming nothing. The
      // dot's middle must be clear, and once named no lesser name covers it.
      if (show && pill) show = grid.free([x - 1, y - 3, x + 1, y - 2]) && takeName(x - pill.w / 2 - 1, y - 34, x + pill.w / 2 + 1, y - 10);
      if (show) {
        grid.take([x - 5, y - 8, x + 5, y + 2]);
        if (m.region) namedLands.add(m.name);
      } else if (onScreen) bareDots.push(x, y);
      const value = show ? "1" : "0";
      if (m.object.element.dataset.label !== value) m.object.element.dataset.label = value;
      m.alpha = fade(m.alpha, show || hoverId === id ? 1 : 0, 0.15);
      if (!onScreen) continue;
      const dot = labels.sprite(keys.dot, () => dotSpec(state));
      const ds = DOT_SCALE[state] ?? 1;
      const at = m.object.position;
      // As the CSS had it: the element's bottom at the point, moved 2 px
      // down; the 10 px dot at the bottom, the name 2 px above it. Queued
      // pill first: drawn in reverse, and every dot under every name.
      if (pill && m.alpha > 0) queue(at, pill, 0, -10 - (pill.h - 4) / 2 - 1, m.alpha);
      if (dot) queue(at, dot, 0, -3, 1, ds, true);
      const title = m.object.element.title;
      nextHits.push({ x0: x - 7, y0: y - 10, x1: x + 7, y1: y + 4, kind: "place", id, title });
      if (pill && m.alpha > 0.5) nextHits.push({ x0: x - pill.w / 2, y0: y - 10 - (pill.h - 4), x1: x + pill.w / 2, y1: y - 10, kind: "place", id, title });
    }
    // The names after this have no pill: over a dot their letters are lost.
    for (let i = 0; i < bareDots.length; i += 2) grid.take([bareDots[i] - 5, bareDots[i + 1] - 8, bareDots[i] + 5, bareDots[i + 1] + 2]);
    // With no place left to give way, the territories' names still go here.
    if (!nationsPlaced) placeOthers(true);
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
        const dy = sprite ? HERE_AT.find((d) => groundIs(here, sx, sy + d, w, h) && takeName(sx - half, sy + d - 15, sx + half, sy + d + 15)) : undefined;
        if (sprite && dy !== undefined) queue(controls.target, sprite, 0, dy, 1, TERRITORY_SCALE);
      }
    }
    placeOthers(false);
    for (const { f, key } of featureOrder) {
      screenOf(f.object.position);
      const x = sx;
      const y = sy;
      const kind = f.feature.kind;
      const sprite = labels.sprite(key, () => textSpec(f.feature.name, spanLook(styles.feature, kind)));
      // Not twice: Galilea the land under Galilea the territory.
      let show = sz < 1 && x > 0 && x < w && y > 0 && y < h && !named.has(f.feature.name) && !hiddenByHill(f.object, now);
      const was = shifts.get(f) ?? 0;
      let dy: number | undefined = was;
      if (show && sprite) {
        const fits = (d: number) => takeName(x - sprite.w / 2 + 2, y + d - 11, x + sprite.w / 2 - 2, y + d + 11);
        dy = fits(was) ? was : FEATURE_SHIFTS.find(fits);
        show = dy !== undefined;
        if (show) shifts.set(f, dy!);
      }
      const value = show ? "1" : "0";
      if (f.object.element.dataset.label !== value) f.object.element.dataset.label = value;
      f.alpha = fade(f.alpha, show ? 1 : 0, 0.2);
      const a = f.alpha * 0.9;
      if (sprite && a > 0) queue(f.object.position, sprite, 0, dy ?? was, a);
    }
    // The least important first, so the important ones lie on top; the dots
    // under all the names, or a dot without a name would cut another's letters.
    for (const dots of [true, false])
      for (let i = quadCount - 1; i >= 0; i--) {
        const q = quads[i];
        if (q.dot === dots) labels.push(q.at, q.s, q.dx, q.dy, q.a, q.k);
      }
    labels.end();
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
    for (const hit of hits) if (x >= hit.x0 && x <= hit.x1 && y >= hit.y0 && y <= hit.y1 && (!best || (best.kind === "territory" && hit.kind === "place"))) best = hit;
    return best;
  };
  let overName = false;
  // When a name took the last tap: inspect.ts leaves it alone (the event goes
  // on, so the controls see the button go up too).
  let nameTap: PointerEvent | null = null;
  let downAt: { x: number; y: number; t: number } | null = null;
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
  };
  const onNameUp = (e: PointerEvent) => {
    if (!downAt || !e.isPrimary) return;
    const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y);
    const long = performance.now() - downAt.t > 600;
    downAt = null;
    if (moved > 6 || long) return;
    const hit = hitAt(e.clientX, e.clientY);
    if (!hit) return;
    nameTap = e;
    if (hit.kind === "place") deps.pick(hit.id);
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
    markers,
    featureLabels,
    modernLabels,
    borderLabels,
    placeLabels,
    /** The top of the highest shown name that a box of the screen touches, or null (inspect.ts keeps its tags off them). */
    nameOver(x0: number, y0: number, x1: number, y1: number): number | null {
      if (!labels.mesh.visible) return null;
      let top: number | null = null;
      for (let i = 0; i < nameBoxes.length; i += 4)
        if (x0 < nameBoxes[i + 2] && x1 > nameBoxes[i] && y0 < nameBoxes[i + 3] && y1 > nameBoxes[i + 1]) top = top === null ? nameBoxes[i + 1] : Math.min(top, nameBoxes[i + 1]);
      return top;
    },
    /** Something the names show changed: placed again at the next frame. */
    get dirty() {
      return labelsDirty;
    },
    set dirty(on: boolean) {
      labelsDirty = on;
    },
    /** How high the names float over their places (follows the zoom). */
    get lift() {
      return labelLift;
    },
    set lift(v: number) {
      labelLift = v;
    },
    /** "Territorios": the territories' names open their cards. */
    get territoriesOn() {
      return territoriesOn;
    },
    set territoriesOn(on: boolean) {
      territoriesOn = on;
    },
    /** A fade still running. */
    get fading() {
      return labelsFading;
    },
    /** The tap a name took last (inspect.ts leaves it alone). */
    get nameTap() {
      return nameTap;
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
