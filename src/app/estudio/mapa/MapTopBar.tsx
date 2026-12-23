"use client";
// The slim bar at the top left: home, the title, the place search (an icon
// that opens into a field), «Historias», and a menu with the way to the
// genealogy. The games' own bar (GameNav) stays off this page.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { BookOpenIcon, EllipsisVerticalIcon, HomeIcon, MagnifyingGlassIcon, XMarkIcon } from "@heroicons/react/24/solid";
import { springPop } from "../../ui/motion";
import { places } from "./atlas.mjs";
import { fold } from "./stories";
import { glass, iconButton } from "./mapUi";

/**
 * The places a search finds: by their name first, then by another name they
 * had (`aka`: Tanis finds Zoan), which is shown beside it to say why.
 */
function findPlaces(query: string) {
  const q = fold(query.trim());
  if (!q) return [];
  const byName = places.filter((p) => fold(p.name).includes(q)).map((place) => ({ place, aka: undefined as string | undefined }));
  const byAka = places.flatMap((place) => {
    const aka = fold(place.name).includes(q) ? undefined : place.aka?.find((a) => fold(a).includes(q));
    return aka ? [{ place, aka }] : [];
  });
  return [...byName, ...byAka].slice(0, 8);
}

type Props = { onChoosePlace: (id: string) => void; storiesOpen: boolean; onToggleStories: () => void };

export default function MapTopBar({ onChoosePlace, storiesOpen, onToggleStories }: Props) {
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");
  const [more, setMore] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  const matches = findPlaces(query);

  // A tap elsewhere closes the search (when empty) and the menu.
  useEffect(() => {
    if (!searching && !more) return;
    const down = (e: PointerEvent) => {
      if (bar.current?.contains(e.target as Node)) return;
      setMore(false);
      if (!query) setSearching(false);
    };
    document.addEventListener("pointerdown", down, true);
    return () => document.removeEventListener("pointerdown", down, true);
  }, [searching, more, query]);

  const choose = (id: string) => {
    setQuery("");
    setSearching(false);
    onChoosePlace(id);
  };

  return (
    <div ref={bar} data-map-cover className={`relative pointer-events-auto flex items-center gap-0.5 p-1 rounded-2xl max-w-full ${glass}`}>
      <Link href="/" className={iconButton} title="Inicio" aria-label="Inicio">
        <HomeIcon className="w-5 h-5" />
      </Link>
      {/* The search takes the title's room: beside it, the field pushed the last buttons off the bar */}
      <h1 className={`title text-xl md:text-2xl leading-none px-1.5 whitespace-nowrap max-[480px]:sr-only ${searching ? "sr-only" : ""}`}>Mapa bíblico</h1>
      <AnimatePresence initial={false} mode="popLayout">
        {searching ? (
          <motion.div key="field" className="relative" initial={{ width: 44, opacity: 0 }} animate={{ width: "auto", opacity: 1 }} exit={{ width: 44, opacity: 0 }} transition={springPop}>
            <MagnifyingGlassIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-violet-400" aria-hidden />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && matches[0]) choose(matches[0].place.id);
                // The map's keys skip text fields: Esc is handled here.
                if (e.key === "Escape") {
                  setQuery("");
                  setSearching(false);
                }
              }}
              placeholder="Buscar lugar"
              aria-label="Buscar lugar"
              className="w-44 md:w-56 h-11 pl-9 pr-9 rounded-xl bg-white border border-violet-100 font-semibold text-sm text-ink outline-none focus:border-violet-300 focus:ring-2 focus:ring-violet-200"
            />
            <button
              onClick={() => {
                setQuery("");
                setSearching(false);
              }}
              className="absolute right-0 top-0 grid place-items-center w-11 h-11 text-violet-400 hover:text-violet-700"
              aria-label="Cerrar la búsqueda"
            >
              <XMarkIcon className="w-4 h-4" />
            </button>
          </motion.div>
        ) : (
          <motion.button key="icon" onClick={() => setSearching(true)} className={iconButton} title="Buscar lugar" aria-label="Buscar lugar" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <MagnifyingGlassIcon className="w-5 h-5" />
          </motion.button>
        )}
      </AnimatePresence>
      <button
        onClick={onToggleStories}
        aria-pressed={storiesOpen}
        className={`min-h-11 flex items-center gap-1.5 px-3 rounded-xl font-display font-bold transition-colors ${storiesOpen ? "bg-violet-600 text-white" : "text-violet-700 hover:bg-violet-100"}`}
        title="Historias: los viajes y relatos del mapa (H)"
      >
        <BookOpenIcon className="w-5 h-5" />
        <span className={searching ? "sr-only" : "max-[480px]:sr-only"}>Historias</span>
      </button>
      <button onClick={() => setMore((v) => !v)} aria-expanded={more} aria-haspopup="menu" className={iconButton} title="Más" aria-label="Más">
        <EllipsisVerticalIcon className="w-5 h-5" />
      </button>

      {matches.length > 0 && searching && (
        <ul data-map-cover className="absolute left-0 top-full mt-1.5 w-72 card p-1 z-30">
          {matches.map(({ place: p, aka }) => (
            <li key={p.id}>
              <button onClick={() => choose(p.id)} className="w-full min-h-11 text-left px-3 rounded-xl font-semibold text-ink hover:bg-violet-50">
                {p.name}
                {aka && <span className="ml-1.5 text-sm font-normal text-ink-soft">{aka}</span>}
                {!p.certain && <span className="ml-1 text-xs text-amber-700">(probable)</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      <AnimatePresence>
        {more && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={springPop}
            className="absolute right-0 top-full mt-1.5 min-w-56 p-1 rounded-2xl bg-white/95 backdrop-blur-md border border-violet-100 shadow-card z-30"
            onKeyDown={(e) => e.key === "Escape" && setMore(false)}
          >
            <Link role="menuitem" href="/estudio/genealogia" className="min-h-11 flex items-center gap-3 px-3 rounded-xl font-semibold text-ink hover:bg-violet-50">
              <span aria-hidden>🌳</span> Genealogía
            </Link>
            <Link role="menuitem" href="/" className="min-h-11 flex items-center gap-3 px-3 rounded-xl font-semibold text-ink hover:bg-violet-50">
              <HomeIcon className="w-5 h-5 text-violet-600" /> Inicio: juegos y estudio
            </Link>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
