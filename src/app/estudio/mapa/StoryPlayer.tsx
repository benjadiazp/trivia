"use client";
// A story open on the map: only its card, with the step's title and text,
// back and next, a dot per step, play and pause, Cine, and the way out (Esc).
// The timeline, the toolbar and the search step aside; «Más» brings them back.
import Link from "next/link";
import { motion } from "motion/react";
import { ChevronLeftIcon, ChevronRightIcon, EllipsisHorizontalIcon, FilmIcon, PauseIcon, PlayIcon, XMarkIcon } from "@heroicons/react/24/solid";
import { springPop } from "../../ui/motion";
import { ADAN_YEAR } from "../years.mjs";
import { placeById, whenNote, whenText } from "./atlas.mjs";
import type { AtlasEvent } from "./atlas.mjs";
import { cardSmall, personChip } from "./mapUi";
import type { Story } from "./stories";

const isCreation = (year: number) => year < ADAN_YEAR;

type Props = {
  story: Story;
  step: number;
  current: AtlasEvent;
  playing: boolean;
  setPlaying: (on: boolean) => void;
  goToStep: (i: number) => void;
  onExit: () => void;
  cine: boolean;
  setCine: (on: boolean) => void;
  /** The map's own controls shown too («Más»). */
  chrome: boolean;
  setChrome: (on: boolean) => void;
  personName: (id: string, year?: number, eventId?: string) => string;
  /** The creative days name their people as links. */
  showPeople: boolean;
};

export default function StoryPlayer(p: Props) {
  const { story, step, current } = p;
  const n = story.steps.length;
  const round = "grid place-items-center w-11 h-11 shrink-0 rounded-full transition-colors";
  return (
    <motion.section
      key={story.id}
      data-map-cover
      initial={{ opacity: 0, x: -30 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -30 }}
      transition={springPop}
      aria-label={`Historia: ${story.title}`}
      className="pointer-events-auto w-full min-h-0 flex flex-col card border-l-8 overflow-hidden max-[899px]:rounded-b-none"
      style={{ borderLeftColor: story.color }}
    >
      <header className="flex items-center gap-1 pl-4 pr-1 pt-1">
        <p className="flex-1 min-w-0 truncate font-display font-bold text-sm min-[1400px]:text-base" style={{ color: story.color }}>
          {story.title} · paso {step + 1} de {n}
        </p>
        <button onClick={() => p.setChrome(!p.chrome)} aria-pressed={p.chrome} className={`${round} ${p.chrome ? "bg-violet-100 text-violet-700" : "text-violet-500 hover:bg-violet-50"}`} title={p.chrome ? "Ocultar los controles del mapa" : "Más: la línea del tiempo y los controles del mapa"} aria-label="Más controles">
          <EllipsisHorizontalIcon className="w-6 h-6" />
        </button>
        <button onClick={p.onExit} className={`${round} text-violet-500 hover:bg-violet-50`} title="Salir de la historia (Esc)" aria-label="Salir de la historia">
          <XMarkIcon className="w-6 h-6" />
        </button>
      </header>

      <div className="min-h-0 overflow-y-auto overscroll-contain px-4 pb-2 flex flex-col gap-1.5">
        <h2 className="font-display font-extrabold text-2xl text-ink leading-tight">{current.title}</h2>
        <p className="text-ink-soft font-semibold">
          {/* The creative days happen over the whole earth, at no place in particular; nor does the Bible say where the ark was built. */}
          {[!isCreation(current.when) && placeById.get(current.place)?.name, whenText(current)].filter(Boolean).join(" · ")}
        </p>
        <p className="text-lg text-ink">{current.text}</p>
        {p.showPeople && current.people.length > 0 && (
          <span className="flex flex-wrap gap-1">
            {current.people.map((id) => (
              <Link key={id} href={`/estudio/genealogia?persona=${id}`} className={personChip}>
                {p.personName(id, current.when, current.id)}
              </Link>
            ))}
          </span>
        )}
        {/* What an approximate date rests on. */}
        {whenNote(current) && <p className={`pl-2 border-l-2 border-violet-200 ${cardSmall} text-ink-soft`}>{whenNote(current)}</p>}
        <p className={`${cardSmall} text-ink-soft`}>{current.refs.join("; ")}</p>
      </div>

      <footer className="flex flex-col gap-1.5 px-3 pb-3 pt-1 border-t border-violet-50">
        {/* A dot per step: where we are, and a way to jump */}
        <ol className="flex flex-wrap justify-center gap-0.5" aria-label="Pasos">
          {story.steps.map((s, i) => (
            <li key={s.id}>
              <button onClick={() => p.goToStep(i)} className="grid place-items-center w-6 h-7" title={`${i + 1}. ${s.title}`} aria-label={`Paso ${i + 1}: ${s.title}`} aria-current={i === step ? "step" : undefined}>
                <span className={`block rounded-full transition-all ${i === step ? "w-3 h-3" : "w-2 h-2 opacity-40"}`} style={{ backgroundColor: i <= step ? story.color : "#c4b5fd" }} />
              </button>
            </li>
          ))}
        </ol>
        <div className="flex items-center gap-2">
          <button onClick={() => p.goToStep(step - 1)} disabled={step === 0} className={`${round} bg-violet-50 text-violet-600 disabled:opacity-30`} title="Paso anterior (←)" aria-label="Paso anterior">
            <ChevronLeftIcon className="w-6 h-6" />
          </button>
          <button
            onClick={() => p.setPlaying(!p.playing)}
            className={`${round} bg-violet-500 text-white shadow-[0_3px_0_#6d28d9] hover:bg-violet-600 active:translate-y-px`}
            title={p.playing ? "Pausar (espacio)" : "Contar la historia (espacio)"}
            aria-label={p.playing ? "Pausar" : "Reproducir"}
          >
            {p.playing ? <PauseIcon className="w-6 h-6" /> : <PlayIcon className="w-6 h-6 translate-x-px" />}
          </button>
          <button onClick={() => p.goToStep(step + 1)} disabled={step === n - 1} className="flex-1 min-h-11 flex items-center justify-center gap-1 px-4 rounded-xl bg-violet-500 text-white font-display font-bold disabled:opacity-30" title="Paso siguiente (→)">
            Siguiente paso
            <ChevronRightIcon className="w-5 h-5" />
          </button>
          <button
            onClick={() => p.setCine(!p.cine)}
            aria-pressed={p.cine}
            className={`${round} ${p.cine ? "bg-violet-600 text-white" : "bg-violet-50 text-violet-600 hover:bg-violet-100"}`}
            title={p.cine ? "Salir del modo cine (C)" : "Modo cine: la historia a pantalla completa, con tomas de película (C)"}
            aria-label="Modo cine"
          >
            <FilmIcon className="w-5 h-5" />
          </button>
        </div>
      </footer>
    </motion.section>
  );
}
