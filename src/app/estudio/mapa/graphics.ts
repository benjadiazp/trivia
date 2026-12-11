// The map's graphics settings (the "Gráficos" panel, BibleMap.tsx): kept in
// localStorage under one key, and overridden by the URL for testing
// (?webgpu, ?webgl, ?sombras=0|1|2, ?nitidez=1.5, ?depurar, ?clima=0,
// ?lluvia=0|1|2, and the post-processing's ?brillo, ?suavizado, ?color,
// ?efectos, ?rayos, ?calima, ?escala, ?post=0 for all of it off), so a test never
// has to touch what the owner saved.

export type Graphics = {
  /** WebGPU or WebGL (also the fallback where WebGPU is missing). */
  renderer: "webgpu" | "webgl";
  /** Shadow maps from the sun (WebGPU only): 0 off, 1 normal, 2 high. */
  shadows: 0 | 1 | 2;
  /** Screen-space ambient occlusion near the ground, with the shadows (WebGPU only). */
  ao: boolean;
  /** Pixels per point: 0 follows the GPU (dynamic resolution), else held still. */
  sharpness: number;
  /** The profiler panel (frame time, GPU time, draws). */
  stats: boolean;
  /** The weather (weather.ts): off keeps the sky fair. */
  weather: boolean;
  /** Rain, snow and dust falling (WebGPU only): 0 none, 1 half, 2 all. */
  precip: 0 | 1 | 2;
  // Post-processing (WebGPU only, webgpu/post.ts; «Postproceso» in the panel).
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
};

export type Antialias = "traa" | "smaa" | "fxaa" | "off";
const AA: Record<string, Antialias> = { traa: "traa", smaa: "smaa", fxaa: "fxaa", no: "off", off: "off", "0": "off" };

export const GRAPHICS_KEY = "mapa-graficos";
// WebGPU is the default (owner, 2026-12-10: the map targets 60 Hz). At 60 fps
// both renderers hold every benchmark scene, WebGPU on a quarter of the GPU
// time and half the CPU; uncapped, WebGL still draws more frames (three's
// WebGPU renderer spends more CPU per draw). WebGL stays the fallback when the
// browser has no WebGPU adapter, and ?webgl or Gráficos choose it.
export const GRAPHICS_DEFAULTS: Graphics = { renderer: "webgpu", shadows: 0, ao: true, sharpness: 0, stats: false, weather: true, precip: 2, bloom: true, aa: "traa", grade: true, cineFx: true, rays: true, shimmer: true, renderScale: 1 };

/** Every post-processing switch off (?post=0). */
export const POST_OFF: Pick<Graphics, "bloom" | "aa" | "grade" | "cineFx" | "rays" | "shimmer"> = { bloom: false, aa: "off", grade: false, cineFx: false, rays: false, shimmer: false };
/** The URL parameters of graphics.ts, dropped when the panel reloads the page. */
export const GRAPHICS_PARAMS = ["webgpu", "webgl", "sombras", "nitidez", "clima", "lluvia", "post", "brillo", "suavizado", "color", "efectos", "rayos", "calima", "escala"];

/** Bumped when a default changes in a way old saved settings must not hide. */
const SAVED_VERSION = 2;

/** What was saved, or the defaults (no URL overrides). */
export function savedGraphics(): Graphics {
  try {
    const raw = window.localStorage.getItem(GRAPHICS_KEY);
    if (!raw) return { ...GRAPHICS_DEFAULTS };
    const saved = JSON.parse(raw) as Partial<Graphics> & { v?: number };
    // Settings saved before WebGPU became the default (2026-12-10) always
    // held "webgl", chosen or not: they no longer decide the renderer.
    if (saved.v !== SAVED_VERSION) delete saved.renderer;
    delete saved.v;
    return { ...GRAPHICS_DEFAULTS, ...saved };
  } catch {
    return { ...GRAPHICS_DEFAULTS };
  }
}

export function saveGraphics(g: Graphics) {
  try {
    window.localStorage.setItem(GRAPHICS_KEY, JSON.stringify({ ...g, v: SAVED_VERSION }));
  } catch {
    // Private mode or full storage: the settings last this visit only.
  }
}

/** The URL's overrides, as a part of the settings. */
export function urlGraphics(params = new URLSearchParams(window.location.search)): Partial<Graphics> {
  const out: Partial<Graphics> = {};
  if (params.has("webgl")) out.renderer = "webgl";
  else if (params.has("webgpu")) out.renderer = "webgpu";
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
  return out;
}

/** The settings in force: saved, then the URL on top. */
export function currentGraphics(): Graphics {
  return { ...savedGraphics(), ...urlGraphics() };
}
