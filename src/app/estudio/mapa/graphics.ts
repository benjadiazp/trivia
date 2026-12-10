// The map's graphics settings (the "Gráficos" panel, BibleMap.tsx): kept in
// localStorage under one key, and overridden by the URL for testing
// (?webgpu, ?webgl, ?sombras=0|1|2, ?nitidez=1.5, ?depurar), so a test never
// has to touch what the owner saved.

export type Graphics = {
  /** WebGPU (the default) or WebGL (also the fallback where WebGPU is missing). */
  renderer: "webgpu" | "webgl";
  /** Shadow maps from the sun (WebGPU only): 0 off, 1 normal, 2 high. */
  shadows: 0 | 1 | 2;
  /** Screen-space ambient occlusion near the ground, with the shadows (WebGPU only). */
  ao: boolean;
  /** Pixels per point: 0 follows the GPU (dynamic resolution), else held still. */
  sharpness: number;
  /** How much grass, ground cover and flowers are drawn round the camera. */
  vegetation: "low" | "normal" | "high";
  /** The profiler panel (frame time, GPU time, draws). */
  stats: boolean;
};

export const GRAPHICS_KEY = "mapa-graficos";
export const GRAPHICS_DEFAULTS: Graphics = { renderer: "webgpu", shadows: 0, ao: true, sharpness: 0, vegetation: "normal", stats: false };

/** What was saved, or the defaults (no URL overrides). */
export function savedGraphics(): Graphics {
  try {
    const raw = window.localStorage.getItem(GRAPHICS_KEY);
    if (!raw) return { ...GRAPHICS_DEFAULTS };
    return { ...GRAPHICS_DEFAULTS, ...(JSON.parse(raw) as Partial<Graphics>) };
  } catch {
    return { ...GRAPHICS_DEFAULTS };
  }
}

export function saveGraphics(g: Graphics) {
  try {
    window.localStorage.setItem(GRAPHICS_KEY, JSON.stringify(g));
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
  return out;
}

/** The settings in force: saved, then the URL on top. */
export function currentGraphics(): Graphics {
  return { ...savedGraphics(), ...urlGraphics() };
}
