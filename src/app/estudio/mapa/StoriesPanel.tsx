"use client";
// «Historias»: every story of the map in one place, grouped by period, as
// cards (colour, title, steps, how long they play, a short line), with a search.
// A drawer on the left on wide screens, ending above the timeline; a sheet from the bottom on narrow
// ones (an iPad held upright, a phone). Opened from a place, it shows only the
// stories that pass through there.
import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { BookOpenIcon, MagnifyingGlassIcon, XMarkIcon } from "@heroicons/react/24/solid";
import { springSoft } from "../../ui/motion";
import styles from "./map.module.css";
import { PERIODS, STORIES, fold } from "./stories";

type Props = {
  onClose: () => void;
  onChoose: (id: string) => void;
  current: string | null;
  /** Only the stories through this place («Historias de este lugar»). */
  place: { id: string; name: string } | null;
  clearPlace: () => void;
  /** The narrator is on: a story lasts as long as its reading. */
  narrated: boolean;
};

/** "3:25 min"; under a minute, "45 s". To the nearest 5 seconds. */
const lasts = (seconds: number) => {
  const s = Math.round(seconds / 5) * 5;
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} min`;
};

export default function StoriesPanel({ onClose, onChoose, current, place, clearPlace, narrated }: Props) {
  const [query, setQuery] = useState("");
  const shown = useMemo(() => {
    const q = fold(query.trim());
    return STORIES.filter((s) => (!place || s.places.has(place.id)) && (!q || s.haystack.includes(q)));
  }, [query, place]);

  return (
    <motion.aside
      role="dialog"
      aria-label="Historias"
      initial={{ opacity: 0, x: -24 }}
      animate={{ opacity: 1, x: 0, y: 0 }}
      exit={{ opacity: 0, x: -24 }}
      transition={springSoft}
      className="pointer-events-auto absolute z-20 left-3 top-3 bottom-[var(--dock)] w-[min(26rem,calc(100%-1.5rem))] card flex flex-col overflow-hidden
        max-[899px]:left-0 max-[899px]:right-0 max-[899px]:top-auto max-[899px]:bottom-0 max-[899px]:w-full max-[899px]:max-h-[78dvh] max-[899px]:rounded-b-none"
    >
      <header className="flex flex-col gap-2 px-4 pt-3 pb-2 border-b border-violet-50">
        {/* A grip, so the sheet reads as one on a tablet */}
        <span className="min-[900px]:hidden self-center w-10 h-1.5 -mt-1 rounded-full bg-violet-100" aria-hidden />
        <div className="flex items-center gap-2">
          <BookOpenIcon className="w-6 h-6 text-violet-500" aria-hidden />
          <h2 className="flex-1 font-display font-extrabold text-2xl text-ink leading-none">Historias</h2>
          <button onClick={onClose} className="grid place-items-center w-11 h-11 -mr-2 rounded-full text-violet-500 hover:bg-violet-50" title="Cerrar (Esc)" aria-label="Cerrar">
            <XMarkIcon className="w-6 h-6" />
          </button>
        </div>
        <div className="relative">
          <MagnifyingGlassIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-violet-400" aria-hidden />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              // The map's keys skip text fields: Esc is handled here.
              if (e.key === "Escape") {
                if (query) setQuery("");
                else onClose();
              }
              if (e.key === "Enter" && shown[0]) onChoose(shown[0].id);
            }}
            placeholder="Buscar historia, persona o lugar"
            aria-label="Buscar historia"
            className="w-full h-11 pl-9 pr-3 rounded-full bg-white border border-violet-100 font-semibold text-sm text-ink outline-none focus:border-violet-300 focus:ring-2 focus:ring-violet-200"
          />
        </div>
        {place && (
          <p className="flex items-center gap-1 text-sm font-semibold text-ink-soft">
            Pasan por <span className="font-bold text-violet-700">{place.name}</span>
            <button onClick={clearPlace} className="ml-auto min-h-9 px-3 rounded-full bg-violet-50 font-bold text-violet-700 hover:bg-violet-100">
              Ver todas
            </button>
          </p>
        )}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-2">
        {shown.length === 0 && <p className="px-1 py-6 text-center font-semibold text-ink-soft">{place ? `Ninguna historia pasa todavía por ${place.name}.` : "No hay historias con ese nombre."}</p>}
        {PERIODS.map((period) => {
          const list = shown.filter((s) => s.period === period.id);
          // A period with no story yet (Reyes, for now) isn't listed.
          if (!list.length) return null;
          return (
            <section key={period.id} className="mb-2">
              <h3 className="sticky top-0 z-10 -mx-3 px-4 py-1 bg-white/95 backdrop-blur text-xs font-bold uppercase tracking-wider text-ink-soft">{period.label}</h3>
              <ul className="flex flex-col gap-1.5 mt-1">
                {list.map((s) => (
                  <li key={s.id} className={styles.row}>
                    <button
                      onClick={() => onChoose(s.id)}
                      aria-current={s.id === current ? "true" : undefined}
                      className={`w-full min-h-14 flex items-stretch gap-3 text-left rounded-2xl border transition-colors ${s.id === current ? "border-violet-300 bg-violet-50" : "border-violet-100 bg-white hover:bg-violet-50"}`}
                    >
                      <span className="w-2 shrink-0 rounded-l-2xl" style={{ backgroundColor: s.color }} aria-hidden />
                      <span className="flex-1 min-w-0 py-2 pr-3">
                        <span className="flex items-baseline gap-2">
                          <span className="flex-1 min-w-0 truncate font-display font-bold text-lg text-ink leading-tight">{s.title}</span>
                          <span className="shrink-0 text-xs font-bold text-violet-600 tabular-nums">
                            {s.steps.length} pasos · {narrated && !s.recorded && "≈ "}
                            {lasts(narrated ? s.seconds.narrated : s.seconds.silent)}
                          </span>
                        </span>
                        <span className="block truncate text-sm text-ink-soft">{s.line}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </motion.aside>
  );
}
