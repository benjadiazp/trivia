import Link from "next/link";
import { useEffect, useMemo, useRef } from "react";
import { motion } from "motion/react";
import { BookOpenIcon, XMarkIcon } from "@heroicons/react/24/solid";
import { springPop } from "../../ui/motion";
import { formatYear } from "../years.mjs";
import { events, isApprox, whenNote, whenText, type AtlasEvent, type Place } from "./atlas.mjs";
import { isCreation } from "./atlasLayers";
import { storiesAt } from "./stories";
import { cardSmall, personChip } from "./mapUi";
import styles from "./map.module.css";

type Props = {
  place: Place;
  playedId: string | null;
  year: number;
  onSelect: (event: AtlasEvent) => void;
  onClose: () => void;
  openStories: (place: Pick<Place, "id" | "name">) => void;
  clearOf: (id: string, card: HTMLElement) => void;
  personName: (id: string, year: number, eventId: string) => string;
};

export default function PlaceCard({ place, playedId, year, onSelect, onClose, openStories, clearOf, personName }: Props) {
  const placeEvents = useMemo(() => events.filter((e) => e.place === place.id && !isCreation(e.when)), [place.id]);
  const placeStories = useMemo(() => storiesAt(place.id), [place.id]);
  const placeCard = useRef<HTMLElement>(null);
  const placeBody = useRef<HTMLDivElement>(null);
  // The three Ararat events even share the same place card. Keep the
  // current row in view without scrolling the page or hiding its title.
  useEffect(() => {
    if (!playedId) return;
    const body = placeBody.current;
    const row = body?.querySelector<HTMLElement>('[aria-current="step"]');
    if (!row || !body) return;
    const offset = row.getBoundingClientRect().top - body.getBoundingClientRect().top;
    if (offset < 0 || offset + row.offsetHeight > body.clientHeight) body.scrollTop += offset;
  }, [playedId, place.id]);
  useEffect(() => {
    if (placeCard.current) clearOf(place.id, placeCard.current);
  }, [place.id, clearOf]);

  return (
    <motion.aside
      ref={placeCard}
      data-map-cover
      initial={{ opacity: 0, y: 30 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 30 }}
      transition={springPop}
      className="pointer-events-auto mt-auto w-full min-h-0 max-[639px]:max-h-[45dvh] card p-4 flex flex-col gap-2"
    >
      <div className="flex items-start gap-2">
        <div className="flex-1">
          <h2 className="font-display font-extrabold text-2xl text-ink leading-tight">{place.name}</h2>
          {!place.certain && <p className={`${cardSmall} font-bold text-amber-700`}>Ubicación probable</p>}
          {place.from != null && (
            <p className={`${cardSmall} font-semibold text-ink-soft`} title={place.whenSource}>
              {place.fromApprox ? "Existe desde hacia " : "Existe desde "}
              {formatYear(place.from)}
              {place.until != null && ` hasta ${formatYear(place.until)}`}
            </p>
          )}
        </div>
        <button onClick={onClose} title="Cerrar (Esc)" aria-label="Cerrar" className="grid place-items-center w-11 h-11 -m-2 rounded-full text-violet-500 hover:bg-violet-50">
          <XMarkIcon className="w-6 h-6" />
        </button>
      </div>
      <div ref={placeBody} className={`${styles.cardBody} min-h-0 overflow-y-auto overscroll-contain flex flex-col gap-2`}>
        <p className="text-ink">{place.about}</p>
        {placeStories.length > 0 && (
          <button
            onClick={() => openStories({ id: place.id, name: place.name })}
            className="self-start min-h-11 flex items-center gap-1.5 px-3.5 rounded-full bg-violet-50 border border-violet-200 font-display font-bold text-sm text-violet-700 hover:bg-violet-100"
          >
            <BookOpenIcon className="w-5 h-5" />
            {placeStories.length === 1 ? "1 historia pasa por aquí" : `${placeStories.length} historias pasan por aquí`}
          </button>
        )}
        <ol className="flex flex-col gap-2">
          {placeEvents.map((e) => (
            <li key={e.id} aria-current={playedId === e.id && e.when === year ? "step" : undefined} className={`${styles.row} rounded-2xl px-3 py-2 aria-[current=step]:ring-2 aria-[current=step]:ring-inset aria-[current=step]:ring-violet-500 ${e.when <= year ? "bg-violet-50" : "bg-white border border-violet-100"}`}>
              <button onClick={() => onSelect(e)} className="text-left w-full">
                <span className={`block ${cardSmall} font-bold text-violet-600`}>
                  {whenText(e)}
                  {isApprox(e) && <span className="font-semibold text-ink-soft"> · año aproximado</span>}
                </span>
                <span className="block font-display font-bold text-lg text-ink">{e.title}</span>
              </button>
              <span className="block text-ink">{e.text}</span>
              {e.people.length > 0 && (
                <span className="mt-1 flex flex-wrap gap-1">
                  {e.people.map((id) => (
                    <Link
                      key={id}
                      href={`/estudio/genealogia?persona=${id}`}
                      className={personChip}
                      title="Ver en la genealogía"
                    >
                      {personName(id, e.when, e.id)}
                    </Link>
                  ))}
                </span>
              )}
              {/* After the people: their buttons are in reach without scrolling past it. */}
              {whenNote(e) && <span className={`block mt-1.5 pl-2 border-l-2 border-violet-200 ${cardSmall} text-ink-soft`}>{whenNote(e)}</span>}
              <span className={`block mt-1 ${cardSmall} text-ink-soft`}>{e.refs.join("; ")}</span>
            </li>
          ))}
        </ol>
        <p className={`${cardSmall} text-ink-soft`}>{place.refs.join("; ")}</p>
      </div>
    </motion.aside>
  );
}
