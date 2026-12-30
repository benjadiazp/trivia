"use client";
// "Gráficos": the map's graphics settings (graphics.ts), to try the
// shadows, AO and sharpness without editing the URL. What the scene can
// change live it does (scene.setGraphics); the rest (a shadow quality its
// materials weren't made with, what row 48 compiles in) reloads the page.
// Saved in localStorage under one key; the URL's ?sombras, ?nitidez,
// ?clima, ?lluvia, ?depurar and the post-processing's switches (graphics.ts)
// still win, for testing. It lives in the «Ajustes» popover.
import { useEffect, useState } from "react";
import useInterval from "../../useInterval";
import { GRAPHICS_DEFAULTS, GRAPHICS_PARAMS, currentGraphics, saveGraphics, savedGraphics, urlGraphics, type Graphics } from "./graphics";
import { ChoiceButtons, type Choices } from "./mapUi";
import type { MapScene } from "./sceneApi";

type Props = { getScene: () => MapScene | null };

const YES_NO = [[true, "Sí"], [false, "No"]] as const;

// Updating the reading should not redraw all the settings.
function PerformanceReading({ getScene }: Props) {
  const [label, setLabel] = useState<string | null>(null);
  const { start } = useInterval(() => setLabel(getScene()?.performanceLabel() ?? null), 1000);
  useEffect(() => {
    start();
  }, [start]);
  return label && <span className="text-xs font-mono text-violet-700">{label}</span>;
}

function needsReload(next: Graphics, built: MapScene["graphicsBuilt"]) {
  return (
    // Off too: the shade drawn without shadow maps is made as the page loads.
    next.shadows !== built.shadows ||
    (next.stats && !built.stats) ||
    // The light of the land, when the page was built without it (the phones' default).
    ((next.skyLight || next.bounce) && built.gi === false) ||
    // The probes are compiled in only when «Luz rebotada» was on as the page loaded.
    (next.bounce && built.probes === false) ||
    (next.reflections && built.reflections === false)
  );
}

export default function GraphicsPanel({ getScene }: Props) {
  const [g, setG] = useState<Graphics>(() => currentGraphics());
  const apply = (next: Graphics) => {
    setG(next);
    // The URL's overrides stay out of what is saved.
    const url = urlGraphics();
    const saved = savedGraphics();
    const keep: Graphics = { ...next };
    const preserveSavedValue = <K extends keyof Graphics>(key: K) => {
      if (next[key] === url[key]) keep[key] = saved[key];
    };
    (Object.keys(url) as (keyof Graphics)[]).forEach(preserveSavedValue);
    saveGraphics(keep);
    const scene = getScene();
    if (!scene) return;
    if (needsReload(next, scene.graphicsBuilt)) {
      // The URL's own switches would undo the choice: they go.
      const u = new URL(window.location.href);
      for (const p of GRAPHICS_PARAMS) u.searchParams.delete(p);
      window.location.replace(u.toString());
      return;
    }
    scene.setGraphics(next);
  };

  const setting = <K extends keyof Graphics>(
    key: K,
    label: string,
    choices: Choices<Graphics[K]>,
    { hint, disabled }: { hint?: string; disabled?: boolean } = {}
  ) => (
    <div className="flex flex-col gap-1.5">
      <span className="font-semibold text-ink">{label}</span>
      <ChoiceButtons label={label} choices={choices} value={g[key]} onChange={(value) => apply({ ...g, [key]: value })} disabled={disabled} />
      {hint && <span className="text-xs">{hint}</span>}
    </div>
  );

  return (
    <section className="flex flex-col gap-3" aria-label="Gráficos">
      <p className="font-display font-bold text-ink flex items-baseline justify-between">
        Gráficos
        {g.stats && <PerformanceReading getScene={getScene} />}
      </p>
      {setting("shadows", "Sombras", [[0, "Apagadas"], [1, "Normales"], [2, "Altas"]])}
      {setting("ao", "Oclusión ambiental (con las sombras)", YES_NO, { disabled: g.shadows === 0 })}
      {setting("sharpness", "Nitidez", [[0, "Automática"], [1, "1×"], [1.5, "1,5×"], [2, "2×"]])}
      {setting("weather", "Clima", YES_NO)}
      {setting("precip", "Lluvia y nieve", [[0, "No"], [1, "Media"], [2, "Toda"]], { disabled: !g.weather })}

      <p className="font-display font-bold text-ink mt-1">Postproceso</p>
      {setting("bloom", "Brillo", YES_NO, { hint: "Fuego, lámparas, relámpagos y el sol." })}
      {setting("aa", "Suavizado", [["traa", "Temporal"], ["smaa", "SMAA"], ["fxaa", "FXAA"], ["off", "No"]])}
      {setting("renderScale", "Reescalado", [[1, "No"], [0, "Automático"], [0.75, "75 %"]], {
        disabled: g.aa !== "traa",
        hint: "Dibuja la escena más pequeña y la reconstruye con el suavizado temporal.",
      })}
      {setting("grade", "Color", YES_NO, { hint: "Según la hora y el clima." })}
      {setting("cineFx", "Efectos de cine", YES_NO, { hint: "Desenfoque, grano y viñeta en Cine y en las historias." })}
      {setting("rays", "Rayos de luz", YES_NO)}
      {setting("shimmer", "Calima", YES_NO, { hint: "El aire caliente que tiembla sobre el desierto a mediodía." })}

      <p className="font-display font-bold text-ink mt-1">Luz y reflejos</p>
      {setting("skyLight", "Luz del cielo", YES_NO, { hint: "Los valles y los barrancos ven menos cielo." })}
      {setting("bounce", "Luz rebotada", YES_NO, { hint: "La luz del cielo y de las laderas al sol según la forma del terreno." })}
      {setting("reflections", "Reflejos", YES_NO, { hint: "El agua refleja el terreno y los edificios." })}
      {setting("stats", "Rendimiento en pantalla", [[false, "No"], [true, "Sí"]])}
      <button onClick={() => apply({ ...GRAPHICS_DEFAULTS })} className="self-start min-h-11 px-4 rounded-full border border-violet-200 font-bold text-violet-700 hover:bg-violet-50">
        Restablecer
      </button>
    </section>
  );
}
