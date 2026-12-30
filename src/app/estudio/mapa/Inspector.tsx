"use client";

// The "what is this, who is that" side of the map: the card for a building,
// gate, person or kind of thing that was tapped (inspect.ts picks it), and
// the legend of the "¿Qué es esto?" helper, which labels everything notable
// in view. BibleMap owns what is chosen and whether the helper is on (Capas,
// the context menu, Q), so one Esc closes one thing.
import Link from "next/link";
import { useEffect, useRef, useState, type RefObject } from "react";
import { AnimatePresence, motion } from "motion/react";
import { MapIcon, XMarkIcon } from "@heroicons/react/24/solid";
import { springPop } from "../../ui/motion";
import { formatYear } from "../years.mjs";
import { events, eventsOf, placeById, whenText } from "./atlas.mjs";
import type { AtlasEvent } from "./atlas.mjs";
import type { MapScene } from "./sceneApi";
import type { LegendGroup, Picked } from "./inspect";
import { GATES, GROUPS, LANDMARKS, gateEras, kindOf, shortName, standing } from "./landmarks";
import { loadPeople, peopleNow, personNameOf } from "./people";
import { usePeople } from "./usePeople";
import { cardSmall } from "./mapUi";
import styles from "./map.module.css";

// The territories (territories.json and three.js) come with the scene's
// chunk, not the page's: a territory's card is picked on the map, so they
// are there by then.
let territoryById: (typeof import("./territories"))["territoryById"] | null = null;
const loadTerritories = () =>
  import("./territories").then((m) => {
    territoryById = m.territoryById;
  });
const list = (items: string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} y ${items[items.length - 1]}`);

type Card = {
  title: string;
  what: string;
  uncertain?: boolean;
  /** When it stood, or when the person lived. */
  time?: string;
  timeSource?: string;
  about: string;
  refs: string[];
  sources?: string[];
  events: AtlasEvent[];
  person?: string;
  /** A territory's middle and how far to stand to see it whole: from close up its borders are out of view. */
  extent?: { lat: number; lon: number; distance: number };
  /** Shown in amber under the title (a territory's approximate borders). */
  caution?: string;
  /** Short notes with a link to another card (the tribes: Leví; Judá: Simeón). */
  see?: { text: string; label: string; picked: Picked }[];
};

const TERRITORY_KIND: Record<string, string> = {
  tribe: "Territorio de una tribu",
  kingdom: "Reino",
  empire: "Imperio",
  province: "Provincia o región romana",
  people: "Pueblo",
};

/** The view that holds a territory whole; none for one without a shape (Simeón, Leví). */
function extentOf(polygons: number[][][]) {
  const points = polygons.flat();
  if (!points.length) return undefined;
  const lats = points.map((p) => p[0]);
  const lons = points.map((p) => p[1]);
  const [s, n, w, e] = [Math.min(...lats), Math.max(...lats), Math.min(...lons), Math.max(...lons)];
  // World units: 10 km. An upright screen shows less to the sides.
  const wide = ((e - w) * 11.132 * Math.cos((((s + n) / 2) * Math.PI) / 180)) / Math.min(1.4, window.innerWidth / window.innerHeight);
  return { lat: (s + n) / 2, lon: (w + e) / 2, distance: Math.min(380, Math.max(6, Math.max((n - s) * 11.132, wide) * 1.6)) };
}

/** What the card says about what was picked, all from the data. */
function cardOf(picked: Picked): Card | null {
  if (picked.type === "landmark") {
    const info = LANDMARKS[picked.id];
    const s = standing(picked.id);
    const own = [s.own.from != null ? `desde ${formatYear(s.own.from)}` : "", s.own.until != null ? `hasta ${formatYear(s.own.until)}` : ""].filter(Boolean).join(" ");
    return {
      title: info?.tag ?? shortName(picked.name),
      what: info?.what ?? "Edificio",
      uncertain: info?.uncertain ?? picked.name.includes("(?)"),
      // Its own years if known; otherwise only the periods in which the map shows it.
      time: info?.stood ?? (own ? `En pie ${own}` : s.eras.length ? `En el mapa: ${list(s.eras)}` : undefined),
      timeSource: info?.stoodSource,
      about: info?.summary ?? "",
      refs: info?.refs ?? [],
      sources: info?.sources,
      events: (info?.events ?? []).map((t) => events.find((e) => e.title === t)).filter((e): e is AtlasEvent => !!e),
    };
  }
  if (picked.type === "gate") {
    const info = GATES[picked.key];
    const eras = gateEras(picked.key);
    return {
      title: info?.tag ?? "Puerta",
      what: "Puerta de la ciudad",
      uncertain: picked.name.includes("(?)"),
      time: eras.length ? `En el mapa: ${list(eras)}` : undefined,
      about: info?.summary ?? kindOf("city-gate")?.about ?? "",
      refs: info?.refs ?? kindOf("city-gate")?.refs ?? [],
      sources: info?.sources,
      events: [],
    };
  }
  if (picked.type === "person") {
    const p = peopleNow()?.get(picked.id);
    if (!p) return null;
    const born = p.birthYear != null ? `${p.birthExact ? "" : "hacia "}${formatYear(p.birthYear)}` : "";
    const died = p.deathYear != null ? `${p.deathExact ? "" : "hacia "}${formatYear(p.deathYear)}` : "";
    return {
      title: p.name,
      what: p.note ? p.note.charAt(0).toUpperCase() + p.note.slice(1) : "Personaje bíblico",
      time: born || died ? `${born ? `Nació ${born}` : ""}${born && died ? " · " : ""}${died ? `murió ${died}` : ""}` : undefined,
      about: p.about ?? "",
      refs: p.refs ?? [],
      events: eventsOf(picked.id),
      person: picked.id,
    };
  }
  if (picked.type === "territory") {
    const t = territoryById?.get(picked.id);
    if (!t) return null;
    const cautions = [t.approx ? `Límites aproximados: ${t.approxNote}` : "", "noShape" in t && t.noShape ? t.noShape : "", "beyondMap" in t && t.beyondMap ? "Se extiende más allá del mapa." : ""].filter(Boolean);
    return {
      title: t.name,
      what: TERRITORY_KIND[t.kind] ?? "Territorio",
      // `until` is the year it stops being shown: the first of the next era.
      time: `De ${formatYear(t.from)} a ${formatYear(t.until)}`,
      about: t.about,
      refs: t.refs,
      sources: t.sources,
      events: [],
      person: "persona" in t ? (t.persona as string) : undefined,
      extent: extentOf(t.polygons as number[][][]),
      caution: cautions.join(" ") || undefined,
      see: [
        // Simeón has no shape to tap: its cities were inside Judá.
        ...(t.id === "tribu-juda" ? [{ text: "Dentro de Judá estaban las ciudades de Simeón.", label: "Simeón", picked: { type: "territory", id: "tribu-simeon" } as Picked }] : []),
        ...(t.kind === "tribe" && t.id !== "tribu-levi" ? [{ text: "Leví no recibió territorio: tuvo 48 ciudades en las demás tribus.", label: "Leví", picked: { type: "territory", id: "tribu-levi" } as Picked }] : []),
      ],
    };
  }
  const kind = kindOf(picked.model);
  if (!kind) return null;
  return { title: kind.name, what: GROUPS[kind.group] ?? "", about: kind.about, refs: kind.refs, events: [] };
}

type Props = {
  sceneRef: RefObject<MapScene | null>;
  ready: boolean;
  hidden: boolean;
  picked: Picked | null;
  setPicked: (picked: Picked | null) => void;
  helper: boolean;
  setHelper: (on: boolean) => void;
  /** The card came up: the map moves if it lies over what it tells of. */
  onCard: (card: HTMLElement) => void;
  /** Where it sits: BibleMap keeps it clear of the other panels. */
  className: string;
};

/** The person a picked thing leads to in the genealogy, if any (the context menu). */
export const personOf = (picked: Picked | null): string | undefined => (picked ? cardOf(picked)?.person : undefined);

export default function Inspector({ sceneRef, ready, hidden, picked, setPicked, helper, setHelper, onCard, className }: Props) {
  const [legend, setLegend] = useState<LegendGroup[]>([]);
  // Re-rendered when the people and the territories arrive (loaded apart from the page).
  const people = usePeople();
  const [, setTerritories] = useState(false);

  useEffect(() => {
    const inspect = sceneRef.current?.inspect;
    if (!ready || !inspect) return;
    void loadTerritories().then(() => setTerritories(true));
    inspect.onSelect(setPicked);
    inspect.onLegend(setLegend);
  }, [ready, sceneRef, setPicked]);

  // Given again when the people arrive. The tags remember who each model is,
  // and a story opened before that had its people remembered as nobody: their
  // tags never showed (Pablo and Bernabé, on a page just opened).
  useEffect(() => {
    if (ready) sceneRef.current?.inspect.setPeople(personNameOf);
  }, [ready, sceneRef, people]);

  useEffect(() => {
    if (ready) sceneRef.current?.inspect.setHelper(helper);
  }, [ready, helper, sceneRef]);

  // The cinematic mode shows the film alone.
  useEffect(() => {
    if (ready) sceneRef.current?.inspect.setHidden(hidden);
  }, [ready, hidden, sceneRef]);

  const close = () => {
    setPicked(null);
    sceneRef.current?.inspect.clear();
  };

  // A person picked before the people were loaded: their card shows once they are.
  useEffect(() => {
    if (picked?.type === "person" && !peopleNow()) void loadPeople();
  }, [picked]);

  const card = picked && !hidden ? cardOf(picked) : null;
  const cardRef = useRef<HTMLElement>(null);
  const shown = card ? JSON.stringify(picked) : null;
  useEffect(() => {
    if (shown && cardRef.current) onCard(cardRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per card, not again when the page draws
  }, [shown]);
  if (!ready || hidden) return null;
  return (
    <div className={`pointer-events-none flex flex-col-reverse items-start gap-2 ${className}`}>
      <AnimatePresence>
        {helper && !card && legend.length > 0 && (
          <motion.div
            key="legend"
            data-map-cover
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={springPop}
            className="pointer-events-auto w-full max-h-[40dvh] overflow-y-auto rounded-2xl px-3 py-2 bg-white/80 backdrop-blur-md border border-white/70 shadow-soft text-sm"
          >
            <p className="flex items-center justify-between font-display font-bold text-ink mb-1">
              En esta vista
              <button onClick={() => setHelper(false)} className="min-h-9 px-3 -mr-1 rounded-full text-sm text-violet-700 hover:bg-violet-50" title="Quitar los nombres (Q)">
                Quitar nombres
              </button>
            </p>
            {legend.map((g) => (
              <div key={g.group} className="mb-1.5">
                <p className="text-xs font-bold uppercase tracking-wider text-ink-soft">{g.name}</p>
                <p className="flex flex-wrap gap-1 mt-0.5">
                  {g.kinds.map((k) => (
                    <button
                      key={k.name}
                      onClick={() => sceneRef.current?.inspect.select({ type: "kind", model: k.model })}
                      className="px-2 py-0.5 rounded-full bg-slate-800/80 text-white font-semibold hover:bg-slate-900"
                    >
                      {k.name}
                      {k.count > 1 && <span className="ml-1 text-slate-300 tabular-nums">{k.count}</span>}
                    </button>
                  ))}
                </p>
              </div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {card && picked && (
          <motion.aside
            key={JSON.stringify(picked)}
            ref={cardRef}
            data-map-cover
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={springPop}
            className="pointer-events-auto w-full max-h-full max-[639px]:max-h-[45dvh] card p-4 flex flex-col gap-2 border-l-8 border-amber-400"
          >
            <div className="flex items-start gap-2">
              <div className="flex-1">
                <p className={`${cardSmall} font-bold text-amber-700`}>{card.what}</p>
                <h2 className="font-display font-extrabold text-2xl text-ink leading-tight">{card.title}</h2>
                {card.uncertain && <p className={`${cardSmall} font-bold text-amber-700`}>Ubicación probable</p>}
                {card.caution && <p className={`${cardSmall} font-semibold text-amber-700`}>{card.caution}</p>}
                {card.time && (
                  <p className={`${cardSmall} font-semibold text-ink-soft`} title={card.timeSource}>
                    {card.time}
                  </p>
                )}
              </div>
              <button onClick={close} title="Cerrar (Esc)" aria-label="Cerrar" className="grid place-items-center w-11 h-11 -m-2 rounded-full text-violet-500 hover:bg-violet-50">
                <XMarkIcon className="w-6 h-6" />
              </button>
            </div>
            <div className={`${styles.cardBody} min-h-0 overflow-y-auto overscroll-contain flex flex-col gap-2`}>
              {card.about && <p className="text-ink">{card.about}</p>}
              {card.extent && (
                <button
                  onClick={() => card.extent && sceneRef.current?.frameAt(card.extent.lat, card.extent.lon, card.extent.distance, 0, 0.9)}
                  className="self-start min-h-11 flex items-center gap-1.5 px-3.5 rounded-full bg-violet-50 border border-violet-200 font-display font-bold text-sm text-violet-700 hover:bg-violet-100"
                >
                  <MapIcon className="w-5 h-5" /> Ver todo el territorio
                </button>
              )}
              {card.person && (
                <Link
                  href={`/estudio/genealogia?persona=${card.person}`}
                  className="self-start px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 font-display font-bold text-sm text-emerald-800 hover:bg-emerald-100"
                >
                  🌳 Ver en la genealogía
                </Link>
              )}
              {card.see?.map((see) => (
                <p key={see.label} className={`${cardSmall} text-ink-soft`}>
                  {see.text}{" "}
                  <button
                    onClick={() => sceneRef.current?.inspect.select(see.picked)}
                    className="px-2 py-0.5 rounded-full bg-white border border-violet-200 text-sm font-bold text-violet-700 hover:bg-violet-100"
                  >
                    {see.label}
                  </button>
                </p>
              ))}
              {card.events.length > 0 && (
                <ol className="flex flex-col gap-1.5">
                  {card.events.map((e) => (
                    <li key={e.id} className="rounded-2xl px-3 py-1.5 bg-violet-50">
                      <span className={`block ${cardSmall} font-bold text-violet-600`}>
                        {[whenText(e), placeById.get(e.place)?.name].filter(Boolean).join(" · ")}
                      </span>
                      <span className="block font-display font-bold text-ink">{e.title}</span>
                    </li>
                  ))}
                </ol>
              )}
              {card.refs.length > 0 && <p className={`${cardSmall} text-ink-soft`}>{card.refs.join("; ")}</p>}
              {card.sources && card.sources.length > 0 && <p className={`${cardSmall} text-ink-soft`}>Fuentes: {card.sources.join("; ")}</p>}
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </div>
  );
}
