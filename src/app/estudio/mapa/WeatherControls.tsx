"use client";
// The month and «Clima» choices (weather.ts), self-contained so the map's
// panels can place it anywhere: `WeatherControls` takes its state as props;
// `ConnectedWeatherControls` reads and writes it through weather.ts.
import { useSyncExternalStore } from "react";
import { MONTHS, WEATHER_MODES, setWeatherMode, setWeatherMonth, subscribeWeather, weatherSnapshot, type WeatherMode } from "./weather";

type Props = {
  /** 0 Nisán ... 11 Adar. */
  month: number;
  mode: WeatherMode;
  /** The weather now, in words ("Lluvia · unos 12 °C · viento del oeste"). */
  now: string;
  /** False when the Gráficos switch «Clima» is off. */
  enabled: boolean;
  onMonth: (month: number) => void;
  onMode: (mode: WeatherMode) => void;
};

export default function WeatherControls({ month, mode, now, enabled, onMonth, onMode }: Props) {
  const m = MONTHS[month];
  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-1.5">
        <span className="font-display font-bold text-ink flex items-baseline justify-between">
          Mes
          <span className="text-xs font-semibold text-ink-soft">{m.when}</span>
        </span>
        <select value={month} onChange={(e) => onMonth(Number(e.target.value))} className="rounded-xl border border-violet-200 bg-white px-2 py-1.5 font-semibold text-ink" aria-label="Mes del calendario judío">
          {MONTHS.map((x, i) => (
            <option key={x.name} value={i}>
              {x.name}
              {x.old ? ` (${x.old})` : ""}
            </option>
          ))}
        </select>
        <span className="text-xs">{m.note}</span>
      </label>
      <div className="flex flex-col gap-1.5">
        <span className="font-display font-bold text-ink">Clima</span>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Clima">
          {WEATHER_MODES.map(([value, label]) => (
            <button
              key={value}
              role="radio"
              aria-checked={mode === value}
              onClick={() => onMode(value)}
              disabled={!enabled}
              className={`px-2.5 py-1 rounded-full font-bold transition-colors ${mode === value ? "bg-violet-600 text-white" : "bg-violet-50 text-violet-700 hover:bg-violet-100"} ${enabled ? "" : "opacity-40"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="text-xs" aria-live="polite">
          {enabled ? now : "El clima está apagado en Gráficos."}
        </span>
      </div>
    </div>
  );
}

/** WeatherControls on weather.ts's own state. */
export function ConnectedWeatherControls() {
  const s = useSyncExternalStore(subscribeWeather, weatherSnapshot, weatherSnapshot);
  return <WeatherControls month={s.month} mode={s.mode} now={s.label} enabled={s.enabled} onMonth={setWeatherMonth} onMode={setWeatherMode} />;
}
