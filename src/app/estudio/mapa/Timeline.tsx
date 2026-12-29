"use client";
// The timeline, compact: one line (previous, play, next, the year, the
// slider, Hoy), with the eras in a row over it where there is room. What happens in these years, a tick for every event and
// the scale's years open above and below it while it is hovered, focused,
// dragged or tapped, and close again after. In full screen it slides away
// when nobody touches anything for a while.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { BackwardIcon, ForwardIcon, PauseIcon, PlayIcon } from "@heroicons/react/24/solid";
import { springSoft } from "../../ui/motion";
import { TIMELINE, TIMELINE_END, TIMELINE_STEPS, formatYear, knotPos, posToYear, yearToPos } from "../years.mjs";
import { events, isApprox } from "./atlas.mjs";
import { glass } from "./mapUi";
import styles from "./map.module.css";

export type Era = { label: string; year: number };

type Props = {
  year: number;
  today: boolean;
  /** No era is "current" while a story is open. */
  inStory: boolean;
  updatingTowns: boolean;
  eras: Era[];
  /** What happens around this year (or "Hoy"'s line). */
  happening: string;
  playing: boolean;
  onPlay: () => void;
  onMove: (direction: 1 | -1) => void;
  /** The slider moved: the year it points at. */
  onSeek: (year: number) => void;
  goToEra: (year: number) => void;
  goToToday: () => void;
  /** Full screen and nobody touching anything: slide away. */
  idle: boolean;
};

const STEPS = TIMELINE_STEPS;
const pct = (year: number) => `${(yearToPos(year) / STEPS) * 100}%`;

export default function Timeline(p: Props) {
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [dragging, setDragging] = useState(false);
  // A tap on a touch screen opens it for a while.
  const [tapped, setTapped] = useState(false);
  const tapTimer = useRef(0);
  const leaveTimer = useRef(0);
  const open = hover || focus || dragging || tapped;
  // The scale's years, only as many as fit under the slider without touching.
  const track = useRef<HTMLDivElement>(null);
  const [marks, setMarks] = useState<number[]>([]);
  useLayoutEffect(() => {
    const width = track.current?.clientWidth ?? 0;
    if (!open || !width) return;
    const gap = ((3.875 * parseFloat(getComputedStyle(document.documentElement).fontSize)) / width) * STEPS;
    const shown: number[] = [];
    let last = -Infinity;
    for (let i = 0; i < TIMELINE.length - 1; i++) {
      if (knotPos(i) - last < gap) continue;
      shown.push(i);
      // "Creación" starts at the edge (not centred on it), so it needs more room.
      last = knotPos(i) + (i === 0 ? gap * 0.6 : 0);
    }
    setMarks(shown);
  }, [open]);

  useEffect(() => {
    if (!dragging) return;
    const up = () => setDragging(false);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [dragging]);
  useEffect(
    () => () => {
      clearTimeout(tapTimer.current);
      clearTimeout(leaveTimer.current);
    },
    []
  );

  const currentEra = (i: number) => {
    const next = p.eras[i + 1]?.year ?? TIMELINE_END + 1;
    return !p.inStory && !p.today && p.year >= p.eras[i].year && p.year < next;
  };
  // The row of eras is wider than a phone: the one of now is brought into view.
  const eraRow = useRef<HTMLDivElement>(null);
  const eraNow = p.eras.findIndex((_, i) => currentEra(i));
  useEffect(() => {
    const row = eraRow.current;
    const chip = row?.children[eraNow] as HTMLElement | undefined;
    if (open && row && chip) row.scrollTo({ left: chip.offsetLeft - row.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2 });
  }, [open, eraNow]);
  const eraChip = (era: Era, i: number, look: string) => (
    <button
      key={era.label}
      onClick={() => p.goToEra(era.year)}
      className={`shrink-0 ${look} rounded-full font-bold whitespace-nowrap transition-colors ${currentEra(i) ? "bg-violet-500 text-white" : "text-violet-600 hover:bg-violet-100"}`}
    >
      {era.label}
    </button>
  );

  return (
    <motion.div
      // Over «Historias» where that is a drawer: opened, the timeline grows up past the drawer's end.
      className="absolute inset-x-0 bottom-0 p-2 md:p-3 pointer-events-none min-[900px]:z-30"
      animate={p.idle && !open ? { y: "110%", opacity: 0 } : { y: 0, opacity: 1 }}
      transition={springSoft}
      data-map-timeline
    >
      {p.updatingTowns && !p.today && !p.inStory && (
        <div role="status" className={`absolute bottom-full left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full px-3 py-1 text-sm font-semibold text-violet-950 ${glass}`}>
          Actualizando ciudades…
        </div>
      )}
      <div
        data-map-cover
        className={`pointer-events-auto rounded-3xl px-2 md:px-3 py-1.5 flex flex-col ${glass}`}
        onPointerEnter={(e) => {
          if (e.pointerType !== "mouse") return;
          clearTimeout(leaveTimer.current);
          setHover(true);
        }}
        onPointerLeave={(e) => {
          if (e.pointerType !== "mouse") return;
          leaveTimer.current = window.setTimeout(() => setHover(false), 350);
        }}
        onPointerDown={(e) => {
          if (e.pointerType === "mouse") return;
          setTapped(true);
          clearTimeout(tapTimer.current);
          tapTimer.current = window.setTimeout(() => setTapped(false), 5000);
        }}
        // Keyboard focus only: a click leaves the focus on Play or an era,
        // and the timeline would stay open (and never slide away) after it.
        onFocus={(e) => e.target.matches(":focus-visible") && setFocus(true)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocus(false);
        }}
      >
        {/* Above the line, while open: what happens now, and on a phone the eras (a tablet has them always) */}
        <AnimatePresence initial={false}>
          {open && (
            <motion.div key="above" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.18 }} className="overflow-hidden">
              <p className="px-2 pt-1 pb-1 text-sm font-semibold text-ink-soft truncate">{p.happening}</p>
              <div ref={eraRow} className={`${styles.eraOpen} flex gap-1 overflow-x-auto [scrollbar-width:none] pb-1`}>{p.eras.map((era, i) => eraChip(era, i, "min-h-11 px-3 text-sm"))}</div>
            </motion.div>
          )}
        </AnimatePresence>
        <div className={`${styles.eraRow} justify-between gap-1 overflow-x-auto [scrollbar-width:none]`}>{p.eras.map((era, i) => eraChip(era, i, "min-h-11 px-3 text-sm min-[1400px]:min-h-9 min-[1400px]:text-lg"))}</div>

        {/* On a phone the slider has a line of its own: beside the buttons it had no room, and pushed «Hoy» off the screen */}
        <div className="flex max-sm:flex-wrap items-center gap-1 md:gap-2">
          <button onClick={() => p.onMove(-1)} className="grid place-items-center w-11 h-11 shrink-0 rounded-full text-violet-600 hover:bg-violet-100" title={p.inStory ? "Paso anterior (←)" : "Suceso anterior (←)"} aria-label={p.inStory ? "Paso anterior" : "Suceso anterior"}>
            <BackwardIcon className="w-5 h-5" />
          </button>
          <button
            onClick={p.onPlay}
            className="grid place-items-center w-11 h-11 shrink-0 rounded-full bg-violet-500 text-white shadow-[0_3px_0_#6d28d9] hover:bg-violet-600 active:translate-y-px"
            title={p.playing ? "Pausar (espacio)" : "Reproducir (espacio)"}
            aria-label={p.playing ? "Pausar" : "Reproducir"}
          >
            {p.playing ? <PauseIcon className="w-6 h-6" /> : <PlayIcon className="w-6 h-6 translate-x-px" />}
          </button>
          <button onClick={() => p.onMove(1)} className="grid place-items-center w-11 h-11 shrink-0 rounded-full text-violet-600 hover:bg-violet-100" title={p.inStory ? "Paso siguiente (→)" : "Suceso siguiente (→)"} aria-label={p.inStory ? "Paso siguiente" : "Suceso siguiente"}>
            <ForwardIcon className="w-5 h-5" />
          </button>
          <p className="mx-1 font-display font-extrabold text-xl md:text-2xl text-violet-700 tabular-nums whitespace-nowrap min-w-[6.5ch] max-sm:flex-1 max-sm:min-w-0 max-sm:truncate max-sm:text-center" aria-live="polite">
            {p.today ? "Hoy" : formatYear(p.year)}
          </p>
          <div ref={track} className={`relative flex-1 min-w-24 mx-1 max-sm:order-last max-sm:basis-full max-sm:mx-2 transition-opacity ${p.today ? "opacity-40" : ""}`}>
            <input
              type="range"
              min={0}
              max={STEPS}
              value={yearToPos(p.year)}
              onPointerDown={() => setDragging(true)}
              onChange={(e) => {
                // There is no year 0: 1 a.E.C. is followed by 1 E.C.
                const value = posToYear(Number(e.target.value));
                p.onSeek(value === 0 ? (p.year < 0 ? 1 : -1) : value);
              }}
              aria-label="Año"
              aria-valuetext={p.today ? "Hoy" : formatYear(p.year)}
              className="w-full h-11 max-sm:h-9 accent-violet-500 cursor-pointer"
            />
            {/* While open: a tick for every event (a short, pale one when its year is
                approximate, with a line over the years it may have happened in), and under the slider where each stretch of the scale starts (it isn't linear) */}
            {open && (
              <>
                <div className="pointer-events-none absolute inset-x-0 bottom-1 h-2">
                  {events.map((e) =>
                    e.span ? (
                      <span key={`${e.id}-span`} className="absolute bottom-0 h-0.5 rounded bg-violet-300/60" style={{ left: pct(e.span[0]), right: `calc(100% - ${pct(e.span[1])})` }} />
                    ) : null
                  )}
                  {events.map((e) => (
                    <span key={e.id} className={`absolute bottom-0 w-0.5 rounded ${isApprox(e) ? "h-1 bg-violet-300" : "h-2 bg-violet-400"}`} style={{ left: pct(e.when) }} />
                  ))}
                </div>
                <div className="pointer-events-none absolute inset-x-0 top-full h-4 text-[0.625rem] font-semibold text-ink-soft/70" aria-hidden>
                  {marks.map((i) => (
                    <span key={i} className={`absolute whitespace-nowrap ${i === 0 ? "" : "-translate-x-1/2"}`} style={{ left: `${(knotPos(i) / STEPS) * 100}%` }}>
                      {i === 0 ? "Creación" : formatYear(TIMELINE[i].from)}
                    </span>
                  ))}
                </div>
              </>
            )}
          </div>
          <button
            onClick={p.goToToday}
            aria-pressed={p.today}
            className={`shrink-0 min-h-11 px-3 rounded-full font-display font-bold text-sm border-2 transition-colors ${p.today ? "bg-slate-700 border-slate-700 text-white" : "border-slate-300 text-slate-700 hover:bg-white"}`}
            title="Ver los países y ciudades de hoy"
          >
            Hoy
          </button>
        </div>

        {/* Room under the line for the scale's years */}
        <AnimatePresence initial={false}>
          {open && <motion.div key="below" initial={{ height: 0 }} animate={{ height: "1rem" }} exit={{ height: 0 }} transition={{ duration: 0.18 }} />}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}
