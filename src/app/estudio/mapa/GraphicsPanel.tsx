"use client";
// "Gráficos": the map's graphics settings (graphics.ts), to try the
// renderer, shadows, AO and sharpness without editing the URL. What the scene
// can change live it does (scene.setGraphics); the rest (the renderer, or a
// shadow quality its materials weren't made with) reloads the page. Saved in
// localStorage under one key; the URL's ?webgpu, ?webgl, ?sombras, ?nitidez,
// ?clima, ?lluvia, ?depurar and the post-processing's switches (graphics.ts)
// still win, for testing. It lives in the «Ajustes» popover.
import { useEffect, useState } from "react";
import { GRAPHICS_DEFAULTS, GRAPHICS_PARAMS, currentGraphics, saveGraphics, savedGraphics, urlGraphics, type Graphics } from "./graphics";
import type { MapScene } from "./scene";

type Props = { getScene: () => MapScene | null };

export default function GraphicsPanel({ getScene }: Props) {
  const [g, setG] = useState<Graphics>(() => currentGraphics());
  const [built, setBuilt] = useState<MapScene["graphicsBuilt"] | null>(null);
  useEffect(() => {
    // Read once the panel is open: the scene is made by then.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the scene lives in a ref, outside React
    setBuilt(getScene()?.graphicsBuilt ?? null);
  }, [getScene]);
  const gpu = built?.renderer === "webgpu";
  const [fps, setFps] = useState<string | null>(null);

  // The cost, cheaply: the profiler's own reading when it is on.
  useEffect(() => {
    if (!g.stats) return;
    const id = window.setInterval(() => {
      const line = document.querySelector("pre")?.textContent?.split("\n")[0]?.trim() ?? null;
      setFps(line && /fps/.test(line) ? line : null);
    }, 1000);
    return () => window.clearInterval(id);
  }, [g.stats]);

  const apply = (next: Graphics) => {
    setG(next);
    // The URL's overrides stay out of what is saved.
    const url = urlGraphics();
    const saved = savedGraphics();
    const keep: Graphics = { ...next };
    for (const k of Object.keys(url) as (keyof Graphics)[]) if (next[k] === url[k]) (keep as Record<string, unknown>)[k] = saved[k];
    saveGraphics(keep);
    const scene = getScene();
    if (!scene || !built) return;
    const reload =
      next.renderer !== built.renderer ||
      (next.renderer === "webgpu" && next.shadows > 0 && next.shadows !== built.shadows) ||
      (next.stats && !built.stats) ||
      // The light of the land, when the page was built without it (the phones' default).
      (next.renderer === "webgpu" && (next.skyLight || next.bounce) && built.gi === false) ||
      // The probes are compiled in only when «Luz rebotada» was on as the page loaded.
      (next.renderer === "webgpu" && next.bounce && built.probes === false) ||
      (next.renderer === "webgpu" && next.reflections && built.reflections === false);
    if (reload) {
      // The URL's own switches would undo the choice: they go.
      const u = new URL(window.location.href);
      for (const p of GRAPHICS_PARAMS) u.searchParams.delete(p);
      window.location.replace(u.toString());
      return;
    }
    scene.setGraphics(next);
  };
  const set = <K extends keyof Graphics>(k: K, v: Graphics[K]) => apply({ ...g, [k]: v });

  const row = "flex flex-col gap-1.5";
  const label = "font-semibold text-ink";
  const choice = (on: boolean, disabled = false) =>
    `min-h-9 px-3 rounded-full font-bold transition-colors ${on ? "bg-violet-600 text-white" : "bg-violet-50 text-violet-700 hover:bg-violet-100"} ${disabled ? "opacity-40 pointer-events-none" : ""}`;
  const options = <K extends keyof Graphics>(k: K, list: [string, Graphics[K]][], disabled = false) => (
    <div className="flex flex-wrap gap-1.5" aria-disabled={disabled}>
      {list.map(([text, v]) => (
        <button key={text} onClick={() => set(k, v)} className={choice(g[k] === v, disabled)} aria-pressed={g[k] === v} disabled={disabled}>
          {text}
        </button>
      ))}
    </div>
  );

  return (
    <section className="flex flex-col gap-3" aria-label="Gráficos">
      <p className="font-display font-bold text-ink flex items-baseline justify-between">
        Gráficos
        {fps && <span className="text-xs font-mono text-violet-700">{fps}</span>}
      </p>
      <div className={row}>
        <span className={label}>Renderizador</span>
        {options("renderer", [
          ["WebGPU", "webgpu"],
          ["WebGL", "webgl"],
        ])}
        {g.renderer === "webgpu" && built?.renderer === "webgl" && <span className="text-xs">Este navegador no tiene WebGPU: se usa WebGL.</span>}
        <span className="text-xs">Cambiarlo recarga la página.</span>
      </div>
      <div className={row}>
        <span className={label}>Sombras {gpu ? "" : "(solo WebGPU)"}</span>
        {options(
          "shadows",
          [
            ["Apagadas", 0],
            ["Normales", 1],
            ["Altas", 2],
          ],
          !gpu
        )}
      </div>
      <div className={row}>
        <span className={label}>Oclusión ambiental {gpu ? "(con las sombras)" : "(solo WebGPU)"}</span>
        {options(
          "ao",
          [
            ["Sí", true],
            ["No", false],
          ],
          !gpu || g.shadows === 0
        )}
      </div>
      <div className={row}>
        <span className={label}>Nitidez</span>
        {options("sharpness", [
          ["Automática", 0],
          ["1×", 1],
          ["1,5×", 1.5],
          ["2×", 2],
        ])}
      </div>
      <div className={row}>
        <span className={label}>Clima</span>
        {options("weather", [
          ["Sí", true],
          ["No", false],
        ])}
      </div>
      <div className={row}>
        <span className={label}>Lluvia y nieve {gpu ? "" : "(solo WebGPU)"}</span>
        {options(
          "precip",
          [
            ["No", 0],
            ["Media", 1],
            ["Toda", 2],
          ],
          !gpu || !g.weather
        )}
      </div>
      <p className="font-display font-bold text-ink mt-1">Postproceso {gpu ? "" : "(solo WebGPU)"}</p>
      <div className={row}>
        <span className={label}>Brillo</span>
        {options("bloom", [["Sí", true], ["No", false]], !gpu)}
        <span className="text-xs">Fuego, lámparas, relámpagos y el sol.</span>
      </div>
      <div className={row}>
        <span className={label}>Suavizado</span>
        {options("aa", [["Temporal", "traa"], ["SMAA", "smaa"], ["FXAA", "fxaa"], ["No", "off"]], !gpu)}
      </div>
      <div className={row}>
        <span className={label}>Reescalado</span>
        {options("renderScale", [["No", 1], ["Automático", 0], ["75 %", 0.75]], !gpu || g.aa !== "traa")}
        <span className="text-xs">Dibuja la escena más pequeña y la reconstruye con el suavizado temporal.</span>
      </div>
      <div className={row}>
        <span className={label}>Color</span>
        {options("grade", [["Sí", true], ["No", false]], !gpu)}
        <span className="text-xs">Según la hora y el clima.</span>
      </div>
      <div className={row}>
        <span className={label}>Efectos de cine</span>
        {options("cineFx", [["Sí", true], ["No", false]], !gpu)}
        <span className="text-xs">Desenfoque, grano y viñeta en Cine y en las historias.</span>
      </div>
      <div className={row}>
        <span className={label}>Rayos de luz</span>
        {options("rays", [["Sí", true], ["No", false]], !gpu)}
      </div>
      <div className={row}>
        <span className={label}>Calima</span>
        {options("shimmer", [["Sí", true], ["No", false]], !gpu)}
        <span className="text-xs">El aire caliente que tiembla sobre el desierto a mediodía.</span>
      </div>
      <p className="font-display font-bold text-ink mt-1">Luz y reflejos {gpu ? "" : "(solo WebGPU)"}</p>
      <div className={row}>
        <span className={label}>Luz del cielo</span>
        {options("skyLight", [["Sí", true], ["No", false]], !gpu)}
        <span className="text-xs">Los valles y los barrancos ven menos cielo.</span>
      </div>
      <div className={row}>
        <span className={label}>Luz rebotada</span>
        {options("bounce", [["Sí", true], ["No", false]], !gpu)}
        <span className="text-xs">La luz del cielo y de las laderas al sol según la forma del terreno.</span>
      </div>
      <div className={row}>
        <span className={label}>Reflejos</span>
        {options("reflections", [["Sí", true], ["No", false]], !gpu)}
        <span className="text-xs">El agua refleja el terreno y los edificios.</span>
      </div>
      <div className={row}>
        <span className={label}>Rendimiento en pantalla</span>
        {options("stats", [
          ["No", false],
          ["Sí", true],
        ])}
      </div>
      <button onClick={() => apply({ ...GRAPHICS_DEFAULTS })} className="self-start min-h-11 px-4 rounded-full border border-violet-200 font-bold text-violet-700 hover:bg-violet-50">
        Restablecer
      </button>
    </section>
  );
}
