// The map's graphics settings (the "Gráficos" panel, BibleMap.tsx): kept in
// localStorage under one key, and overridden by the URL for testing
// (?sombras=0|1|2, ?nitidez=1.5, ?depurar, ?clima=0,
// ?lluvia=0|1|2, and the post-processing's ?brillo, ?suavizado, ?color,
// ?efectos, ?rayos, ?calima, ?escala, ?post=0 for all of it off; the light of
// the land's ?cielo, ?sondas and the water's ?reflejos), so a test never
// has to touch what the owner saved.

import { MEMORY_TIER } from "./memory";

// The map draws with WebGPU only (owner, 2026-12-11: browsers without it get
// a message instead of the map, BibleMap.tsx), so there is no renderer to choose.
export type Graphics = {
  /** Shadow maps from the sun: 0 off, 1 normal, 2 high. */
  shadows: 0 | 1 | 2;
  /** Screen-space ambient occlusion near the ground, with the shadows. */
  ao: boolean;
  /** Pixels per point: 0 follows the GPU (dynamic resolution), else held still. */
  sharpness: number;
  /** The profiler panel (frame time, GPU time, draws). */
  stats: boolean;
  /** The weather (weather.ts): off keeps the sky fair. */
  weather: boolean;
  /** Rain, snow and dust falling: 0 none, 1 half, 2 all. */
  precip: 0 | 1 | 2;
  // Post-processing (webgpu/post.ts; «Postproceso» in the panel).
  /** «Brillo»: a glow round fire, lamps, lightning and the sun. */
  bloom: boolean;
  /** «Suavizado»: temporal (TRAA), SMAA, FXAA or none. */
  aa: Antialias;
  /** «Color»: a grade by the hour and the weather. */
  grade: boolean;
  /** «Efectos de cine»: depth of field, grain, vignette and motion blur, only while filming (Cine and the stories' shots). */
  cineFx: boolean;
  /** «Rayos de luz»: light shafts toward a low sun, through dust and mist. */
  rays: boolean;
  /** «Calima»: hot air shimmering over the land at midday. */
  shimmer: boolean;
  /**
   * «Reescalado» (with «Temporal» only): the scene drawn at this share of the
   * canvas and rebuilt at full size by TAAU (webgpu/post.ts). 1 = off (native),
   * 0 = automatic (dynamic resolution lowers the scene, not the canvas: the
   * names and the picture stay sharp), 0.5-0.99 held.
   */
  renderScale: number;
  // The light of the land and the reflections (row 48; webgpu/gi.ts, webgpu/reflections.ts).
  /** «Luz del cielo»: valleys and gorges see less of the sky (sky visibility from the heights). */
  skyLight: boolean;
  /** «Luz rebotada»: irradiance probes (the sky and the sunlit land round each point) instead of one hemisphere light. */
  bounce: boolean;
  /** «Reflejos»: the water reflects the land and the buildings (screen-space, and the land's horizon past the screen). */
  reflections: boolean;
};

export type Antialias = "traa" | "smaa" | "fxaa" | "off";
const AA: Record<string, Antialias> = { traa: "traa", smaa: "smaa", fxaa: "fxaa", no: "off", off: "off", "0": "off" };

export const GRAPHICS_KEY = "mapa-graficos";
// «Reescalado» automático by default (owner, 2026-12-18): on a Retina or 4K
// screen the map drew every device pixel, and dynamic resolution could only
// come down to one pixel per point; now, when frames come slow, the scene
// pass goes down to half the canvas and TAAU rebuilds it (names and edges
// stay sharp). At rest on a GPU with room it stays at full size. Screens
// at 1× don't upscale (webgpu/post.ts upscaleWanted).
// Shadow maps on by default (owner, 2026-12-30), at the normal quality.
const BASE_DEFAULTS: Graphics = { shadows: 1, ao: true, sharpness: 0, stats: false, weather: true, precip: 2, bloom: true, aa: "traa", grade: true, cineFx: true, rays: true, shimmer: true, renderScale: 0, skyLight: true, bounce: true, reflections: true };
/**
 * Phones (memory.ts's low budget, the iPhone the owner saw freeze on) start
 * lighter, where they differ: no shadow maps (the shade worked out from the
 * buildings' shapes instead), SMAA instead of TRAA (no history pictures or
 * motion vectors to keep and draw: at 3× those are full-size half-float
 * targets on a small memory budget), and no midday shimmer (a distortion
 * pass over the whole screen), and none of row 48's light of the land and
 * water's mirror (compiled out of their materials, no worker: the phone
 * draws exactly as before; see plans/estudio.md "Light of the land and
 * reflections"). The Macs and iPads keep the full look; anyone
 * can turn them on. The cost of each effect on the phone proxy: plans/estudio.md,
 * "Post-processing".
 */
export const LOW_TIER_DEFAULTS: Partial<Graphics> = { shadows: 0, aa: "smaa", shimmer: false, skyLight: false, bounce: false, reflections: false, renderScale: 1 };
export const GRAPHICS_DEFAULTS: Graphics = MEMORY_TIER === "low" ? { ...BASE_DEFAULTS, ...LOW_TIER_DEFAULTS } : BASE_DEFAULTS;

/** Every post-processing switch off (?post=0). */
export const POST_OFF: Pick<Graphics, "bloom" | "aa" | "grade" | "cineFx" | "rays" | "shimmer"> = { bloom: false, aa: "off", grade: false, cineFx: false, rays: false, shimmer: false };
/**
 * The URL parameters of graphics.ts, dropped when the panel reloads the page
 * (with ?webgpu and ?webgl, which chose the renderer until 2026-12-11 and are
 * now ignored: old links and the benchmarks' URLs still carry them).
 */
export const GRAPHICS_PARAMS = ["webgpu", "webgl", "sombras", "nitidez", "clima", "lluvia", "post", "brillo", "suavizado", "color", "efectos", "rayos", "calima", "escala", "cielo", "sondas", "reflejos"];

/** Bumped when a default changes in a way old saved settings must not hide. */
const SAVED_VERSION = 4;
/**
 * Version 2 saved every setting, chosen or not, so a default changed later
 * (the phones' lighter ones) stayed hidden behind it: what equals version 2's
 * defaults is dropped as not chosen. From version 3 only the settings that
 * differ from the defaults are saved.
 */
const V2_DEFAULTS: Partial<Graphics> = { shadows: 0, ao: true, sharpness: 0, stats: false, weather: true, precip: 2, bloom: true, aa: "traa", grade: true, cineFx: true, rays: true, shimmer: true };

/** What was saved, or the defaults (no URL overrides). */
export function savedGraphics(): Graphics {
  try {
    const raw = window.localStorage.getItem(GRAPHICS_KEY);
    if (!raw) return { ...GRAPHICS_DEFAULTS };
    const saved = JSON.parse(raw) as Partial<Graphics> & { v?: number; renderer?: unknown };
    // Version 4 (2026-12-11): the renderer is no longer a setting (WebGPU
    // only); what older versions saved of it is dropped.
    delete saved.renderer;
    if ((saved.v ?? 0) < 3) for (const k of Object.keys(V2_DEFAULTS) as (keyof Graphics)[]) if (saved[k] === V2_DEFAULTS[k]) delete saved[k];
    delete saved.v;
    return { ...GRAPHICS_DEFAULTS, ...saved };
  } catch {
    return { ...GRAPHICS_DEFAULTS };
  }
}

export function saveGraphics(g: Graphics) {
  try {
    const chosen: Partial<Graphics> = {};
    for (const k of Object.keys(g) as (keyof Graphics)[]) if (g[k] !== GRAPHICS_DEFAULTS[k]) (chosen as Record<string, unknown>)[k] = g[k];
    window.localStorage.setItem(GRAPHICS_KEY, JSON.stringify({ ...chosen, v: SAVED_VERSION }));
  } catch {
    // Private mode or full storage: the settings last this visit only.
  }
}

/** The URL's overrides, as a part of the settings. */
export function urlGraphics(params = new URLSearchParams(window.location.search)): Partial<Graphics> {
  const out: Partial<Graphics> = {};
  if (params.has("sombras")) {
    const v = Number(params.get("sombras"));
    out.shadows = v <= 0 ? 0 : v === 1 ? 1 : 2;
  }
  if (params.has("nitidez")) out.sharpness = Number(params.get("nitidez")) || 0;
  if (params.has("depurar")) out.stats = true;
  // ?clima=0 turns the weather off; ?lluvia=0|1|2 the falling rain's quality.
  if (params.has("clima")) out.weather = params.get("clima") !== "0";
  if (params.has("lluvia")) {
    const v = Number(params.get("lluvia"));
    out.precip = v <= 0 ? 0 : v === 1 ? 1 : 2;
  }
  // Post-processing: ?post=0 all off, then each switch (0 or 1;
  // ?suavizado=traa|smaa|fxaa|no).
  if (params.get("post") === "0") Object.assign(out, POST_OFF);
  const on = (name: string) => params.get(name) !== "0";
  if (params.has("brillo")) out.bloom = on("brillo");
  if (params.has("suavizado")) out.aa = AA[params.get("suavizado") ?? ""] ?? "traa";
  if (params.has("color")) out.grade = on("color");
  if (params.has("efectos")) out.cineFx = on("efectos");
  if (params.has("rayos")) out.rays = on("rayos");
  if (params.has("calima")) out.shimmer = on("calima");
  // ?escala=0.67 (held), ?escala=auto (dynamic), ?escala=1 (off).
  if (params.has("escala")) {
    const v = params.get("escala");
    out.renderScale = v === "auto" ? 0 : Math.min(1, Math.max(0.5, Number(v) || 1));
  }
  // The light of the land and the reflections (row 48): ?cielo=0|1, ?sondas=0|1, ?reflejos=0|1.
  if (params.has("cielo")) out.skyLight = on("cielo");
  if (params.has("sondas")) out.bounce = on("sondas");
  if (params.has("reflejos")) out.reflections = on("reflejos");
  return out;
}

/** The settings in force: saved, then the URL on top. */
export function currentGraphics(): Graphics {
  return { ...savedGraphics(), ...urlGraphics() };
}
